// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// partnership-calculator.test.js — a partnership or LLP book's Self Employed
// results carry the SA800 trading boxes, the partnership statement, the
// partners' accounts and, for an LLP, the members' interests. The fixture is
// a partnership of three: Alex all year at 60 with a salary and interest on
// capital, Bea at 40 until 30 September, Cal at 40 from 1 October with
// capital introduced, drawings for each, a grant and a CIS deduction.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData, diyaGlToScenario } from "../lib/diya-gl-loader.js";
import { calculateSeResults } from "../lib/calculators/se.js";
import { loadTaxDataForBook } from "../lib/product-workbook.js";
import {
  allocateProfit,
  notionalShares,
  partnershipParts,
  sa800TaxYear,
  SA800_TRADING,
  PARTNERSHIP_STATEMENT,
  PARTNERS_ACCOUNTS,
  MEMBERS_INTERESTS,
} from "../lib/calculators/partnership.js";
import { reportSections } from "../products/se/report.js";
import mapping from "../data/hmrc/sa103-mtd-mapping.json" with { type: "json" };
import sa800 from "../data/hmrc/sa800-boxes.json" with { type: "json" };

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, "..", "..");
const FIXTURE = resolve(__dirname, "fixtures", "partnership");

async function resultsOf({ book, lines }) {
  const taxData = await loadTaxDataForBook(book);
  return calculateSeResults(book, lines, taxData, diyaGlToScenario(book, lines, "se"));
}

function fixture() {
  return loadDiyaGlData(FIXTURE);
}

function asLlp({ book, lines }) {
  return {
    book: {
      ...book,
      entityInformation: { ...book.entityInformation, "diya-gl:businessStructure": "llp", "diya-gl:basisOfAccounting": "accrual" },
      partners: book.partners.map((partner) => ({
        ...partner,
        designatedMember: partner.partnerID !== "P2",
        capitalClass: partner.partnerID === "P3" ? "equity" : "debt",
      })),
    },
    lines,
  };
}

const sum = (values) => Math.round(values.reduce((total, value) => total + value * 100, 0)) / 100;

function sa103fCell(results, box) {
  const cell = mapping.boxes.find((entry) => entry.form === "SA103F" && entry.box === box).cell;
  const [sheet, ref] = cell.split("!");
  return Number(results[sheet][ref] ?? 0);
}

describe("SA800 trading boxes", () => {
  it("follow the box map: each mapped box is its SA103F box, the disallowable boxes read column O", async () => {
    const results = await resultsOf(fixture());
    const trading = results[SA800_TRADING];
    const boxes = sa800.taxYears["2025-26"].boxes;
    for (const [id, box] of Object.entries(boxes)) {
      if (!box.sa103f) continue;
      const expected = sum(
        box.sa103f.map((sa) => {
          const number = Number(sa);
          if (number >= 32 && number <= 45 && number !== 44) {
            const allowable = mapping.boxes.find((entry) => entry.form === "SA103F" && entry.box === String(number - 15)).cell;
            return Number(results["SE Full"][allowable.split("!")[1].replace("D", "O")] ?? 0);
          }
          return sa103fCell(results, sa);
        }),
      );
      expect(trading[id], id).toBe(expected);
    }
    expect(trading["3.29"]).toBe(75000);
    expect(trading["3.50"]).toBe(2000);
    expect(trading["3.44"]).toBe(1200);
    expect(trading["3.48"]).toBe(0);
  });

  it("label the nil boxes as the SA800 form does", () => {
    const boxes = sa800.taxYears["2025-26"].boxes;
    expect([boxes["3.32"].label, boxes["3.38"].label, boxes["3.48"].label, boxes["3.56"].label]).toEqual([
      "Disallowable: other direct costs",
      "Disallowable: travel and subsistence",
      "Other direct costs",
      "Travel and subsistence",
    ]);
  });

  it("3.65 equals the accounting profit, 3.26 equals 3.73 and 3.83 carries the profit", async () => {
    const results = await resultsOf(fixture());
    const trading = results[SA800_TRADING];
    expect(results["Profit & Loss Account"].B39).toBe(16330);
    expect(trading["3.65"]).toBe(16330);
    expect(trading["3.73"]).toBe(5530);
    expect(trading["3.26"]).toBe(trading["3.73"]);
    expect(trading["3.83"]).toBe(5530);
    expect(trading["3.84"]).toBe(0);
    expect(trading["3.49"]).toBe(trading["3.29"] - trading["3.46"] - trading["3.47"] - trading["3.48"]);
  });

  it("3.97 is the CIS deducted on the sales lines dated in the tax year the period ends in", async () => {
    const results = await resultsOf(fixture());
    expect(results[SA800_TRADING]["3.97"]).toBe(200);
  });

  it("3.111 to 3.115 total the partners' accounts", async () => {
    const results = await resultsOf(fixture());
    const trading = results[SA800_TRADING];
    expect([trading["3.111"], trading["3.112"], trading["3.113"], trading["3.114"]]).toEqual([16500, 16330, 5000, 14400]);
    expect(trading["3.115"]).toBe(23430);
    const accounts = results[PARTNERS_ACCOUNTS];
    const closings = ["P1", "P2", "P3"].flatMap((id) => [accounts[`${id}:closingCapital`], accounts[`${id}:closingCurrent`]]);
    expect(sum(closings)).toBe(trading["3.115"]);
  });

  it("names the tax year from the period end: 6 April to 5 April", () => {
    expect(sa800TaxYear("2026-03-31")).toBe("2025-26");
    expect(sa800TaxYear("2026-04-05")).toBe("2025-26");
    expect(sa800TaxYear("2026-04-06")).toBe("2026-27");
  });
});

describe("allocation under s850", () => {
  it("splits the period at a joining date and the day after a leaving date", () => {
    const { book } = fixture();
    const parts = partnershipParts(book.partners, { start: "2025-04-01", end: "2026-03-31" });
    expect(parts.map((part) => [part.start, part.end, part.days, part.partners.map((partner) => partner.partnerID)])).toEqual([
      ["2025-04-01", "2025-09-30", 183, ["P1", "P2"]],
      ["2025-10-01", "2026-03-31", 182, ["P1", "P3"]],
    ]);
  });

  it("gives the salary and interest first, the rest in the ratios by days, and the partners' accounts that profit", async () => {
    const results = await resultsOf(fixture());
    const accounts = results[PARTNERS_ACCOUNTS];
    expect(accounts["P1:salary"]).toBe(6000);
    expect(accounts["P1:interest"]).toBe(500);
    expect([accounts["P1:profit"], accounts["P2:profit"], accounts["P3:profit"]]).toEqual([12398, 1971.39, 1960.61]);
    expect(sum([accounts["P1:profit"], accounts["P2:profit"], accounts["P3:profit"]])).toBe(16330);
    expect(accounts["P3:introduced"]).toBe(5000);
    expect(accounts["P1:closingCurrent"]).toBe(2000 + 12398 - 7200);
  });

  it("gives a year's interest on capital for a twelve-month period that holds a 29 February", () => {
    const partners = [
      { partnerID: "A", profitShare: 50, capitalOpening: 10000, interestOnCapitalRate: 5 },
      { partnerID: "B", profitShare: 50 },
    ];
    const leap = allocateProfit(partners, { start: "2027-04-01", end: "2028-03-31" }, 20000);
    expect([leap.A.interest, leap.A.total, leap.B.total]).toEqual([500, 10250, 9750]);
    const half = allocateProfit(partners, { start: "2025-04-01", end: "2025-09-30" }, 0);
    expect(half.A.interest).toBe(250);
  });

  it("rounds to the penny and gives the difference to the first partner with the largest share", () => {
    const partners = [
      { partnerID: "A", profitShare: 1 },
      { partnerID: "B", profitShare: 1 },
      { partnerID: "C", profitShare: 1 },
    ];
    const shares = allocateProfit(partners, { start: "2025-04-01", end: "2026-03-31" }, 100);
    expect([shares.A.total, shares.B.total, shares.C.total]).toEqual([33.34, 33.33, 33.33]);
  });

  it("shares the profit of days with no partner by the ratio in force, not to the rounding partner", () => {
    const partners = [
      { partnerID: "A", profitShare: 60, ceasedDate: "2026-01-05" },
      { partnerID: "B", profitShare: 40, ceasedDate: "2026-01-05" },
    ];
    const shares = allocateProfit(partners, { start: "2025-04-06", end: "2026-04-05" }, 36500);
    expect([shares.A.total, shares.B.total]).toEqual([21900, 14600]);
    const late = [
      { partnerID: "A", profitShare: 3, appointedDate: "2025-07-06" },
      { partnerID: "B", profitShare: 1, appointedDate: "2025-07-06" },
    ];
    const opening = allocateProfit(late, { start: "2025-04-06", end: "2026-04-05" }, 1000);
    expect([opening.A.total, opening.B.total]).toEqual([750, 250]);
  });

  it("gives the rounding difference only to a partner present in the period", () => {
    const partners = [
      { partnerID: "GONE", profitShare: 50, ceasedDate: "2025-03-31" },
      { partnerID: "A", profitShare: 1 },
      { partnerID: "B", profitShare: 1 },
      { partnerID: "C", profitShare: 1 },
    ];
    const shares = allocateProfit(partners, { start: "2025-04-01", end: "2026-03-31" }, 100);
    expect([shares.GONE.total, shares.A.total, shares.B.total, shares.C.total]).toEqual([0, 33.34, 33.33, 33.33]);
  });

  it("s850A: a partner whose share is a loss takes nil on the statement and the others' profits go down in proportion", async () => {
    const results = await resultsOf(fixture());
    const statement = results[PARTNERSHIP_STATEMENT];
    expect(statement["11"]).toBe(5530);
    expect([statement["P1:11"], statement["P2:11"], statement["P3:11"]]).toEqual([5530, 0, 0]);
    expect([statement["P1:12"], statement["P2:12"], statement["P3:12"]]).toEqual([0, 0, 0]);
    expect(sum([statement["P1:11"], statement["P2:11"], statement["P3:11"]])).toBe(statement["11"]);
    expect(notionalShares({ A: 120, B: -20, C: 0 }, [{ partnerID: "A" }, { partnerID: "B" }, { partnerID: "C" }])).toEqual({
      A: 100,
      B: 0,
      C: 0,
    });
    expect(notionalShares({ A: -120, B: 20 }, [{ partnerID: "A" }, { partnerID: "B" }])).toEqual({ A: -100, B: 0 });
  });

  it("box 24 divides the CIS deductions in the box 11 ratios; the partner details fill boxes 6 to 10", async () => {
    const results = await resultsOf(fixture());
    const statement = results[PARTNERSHIP_STATEMENT];
    expect([statement["24"], statement["P1:24"], statement["P2:24"], statement["P3:24"]]).toEqual([200, 200, 0, 0]);
    expect(statement["P2:6"]).toBe("Bea Shah, 2 Mill Lane, Sheffield, S2 3CE");
    expect([statement["P2:7"], statement["P2:9"], statement["P3:7"], statement["P3:9"]]).toEqual(["", "2025-09-30", "2025-10-01", ""]);
    expect([statement["P1:8"], statement["P1:10"]]).toEqual(["1111122222", "AB123456C"]);
  });

  it("box 7 gives a date appointed in the tax year before the period ends, not only one inside the period", async () => {
    const { book, lines } = fixture();
    const partners = book.partners.map((partner) =>
      partner.partnerID === "P1"
        ? { ...partner, appointedDate: "2024-06-01" }
        : partner.partnerID === "P2"
          ? { ...partner, appointedDate: "2024-04-05" }
          : partner,
    );
    const statement = (await resultsOf({ book: { ...book, partners }, lines }))[PARTNERSHIP_STATEMENT];
    expect([statement["P1:7"], statement["P2:7"]]).toEqual(["2024-06-01", ""]);
  });
});

describe("LLP members' interests", () => {
  it("charges the whole profit as remuneration and totals the members' interests", async () => {
    const results = await resultsOf(asLlp(fixture()));
    const members = results[MEMBERS_INTERESTS];
    expect([members.profitBeforeRemuneration, members.remunerationCharged, members.profitForDivision]).toEqual([16330, 16330, 0]);
    expect(members.designatedMembers).toBe("P1, P3");
    // Alex: debt capital 10000 plus a current account of 7198 in credit.
    expect([members["P1:loans"], members["P1:otherInterests"], members["P1:dueFromMembers"]]).toEqual([17198, 0, 0]);
    // Cal: equity capital 5000 and a current account 1639.39 in debit.
    expect([members["P3:loans"], members["P3:otherInterests"], members["P3:dueFromMembers"]]).toEqual([0, 5000, 1639.39]);
    expect(members.closing).toBe(sum([members.loans, members.otherInterests, -members.dueFromMembers]));
    expect(members.closing).toBe(results[SA800_TRADING]["3.115"]);
    expect(results[SA800_TRADING]["3.9"]).toBe("X");
  });
});

describe("a sole trader's results", () => {
  it("keep their shape: no partnership sheet", async () => {
    const results = await resultsOf(loadDiyaGlData(resolve(REPO_ROOT, "examples", "brickwork-pro", "se-nonvat")));
    for (const sheet of [SA800_TRADING, PARTNERSHIP_STATEMENT, PARTNERS_ACCOUNTS, MEMBERS_INTERESTS])
      expect(results[sheet]).toBeUndefined();
  });
});

describe("the report", () => {
  it("drops the sole trader's return pages and adds the SA800, the statement and the partners' accounts", async () => {
    const titles = reportSections(await resultsOf(fixture())).map((section) => section.title);
    expect(titles).not.toContain("Self Assessment (SA103S)");
    expect(titles).not.toContain("Self Assessment (SA103F)");
    expect(titles).not.toContain("Income Tax Calculation");
    expect(titles).toContain("Partnership Tax Return (SA800), trading");
    expect(titles).toContain("Partnership Statement (SA800 pages 6 and 7)");
    expect(titles).toContain("Partners' Accounts");
    expect(titles).not.toContain("Members' Interests");
  });

  it("adds the members' interests for an LLP", async () => {
    const titles = reportSections(await resultsOf(asLlp(fixture()))).map((section) => section.title);
    expect(titles).toContain("Members' Interests");
  });

  it("leaves a sole trader's sections as they were", async () => {
    const results = await resultsOf(loadDiyaGlData(resolve(REPO_ROOT, "examples", "brickwork-pro", "se-nonvat")));
    const titles = reportSections(results).map((section) => section.title);
    expect(titles).toContain("Self Assessment (SA103F)");
    expect(titles).toContain("Income Tax Calculation");
    expect(titles.some((title) => /Partner/.test(title))).toBe(false);
  });
});
