// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// packs.test.js — the packs a business hands to others, each a view over the
// book's report, ledger, history and documents: the compliance check pack
// (each VAT return box and CT600 figure traced to its accounts, entries and
// documents), the accountant's year-end handover by structure, and the
// lender, insurer and due diligence packs.

import { describe, it, expect, beforeAll } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { migrateToV5 } from "../lib/diya-gl-v5.js";
import { DOCUMENTS_FIELD } from "../lib/diya-gl-documents.js";
import { whoOwesYou } from "../lib/diya-gl-owed.js";
import { packContext, buildPack, compliancePack, accountantPack, lenderPack, insurerPack, dueDiligencePack, PACKS } from "../lib/packs.js";
import { createSession, loadIntoSession, TOOLS } from "../lib/mcp/diya-gl-tools.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const loadV5 = (...parts) => {
  const example = loadDiyaGlData(resolve(ROOT, "examples", ...parts));
  return migrateToV5(example.book, example.lines);
};
const { book, lines } = loadV5("precision-code-ltd", "full");
const sole = loadV5("brickwork-pro", "se-vat");
const penny = (value) => Math.round(value * 100);
const sumPence = (list, field) => list.reduce((total, one) => total + penny(one[field]), 0);

let context;
let compliance;
beforeAll(async () => {
  context = await packContext(book, lines);
  compliance = compliancePack(book, lines, context);
}, 120000);

describe("the compliance check pack: each VAT return box to its accounts, entries and documents", () => {
  it("covers each return the book's VAT return forms are filled in for", () => {
    expect(compliance.vat.returns.map((one) => one.periodEnd)).toEqual([
      "2025-06-30",
      "2025-09-30",
      "2025-12-31",
      "2026-03-31",
      "2026-06-30",
    ]);
    expect(compliance.vat.notAnswered).toEqual([]);
  });

  it("traces box 1 to entries whose VAT sums to the box, and to the accounts they post to", () => {
    const box1 = compliance.vat.returns[0].boxes.box1;
    expect(box1.figure).toBe(16920);
    expect(sumPence(box1.entries, "contributes")).toBe(penny(16920.01));
    expect(box1.total).toBe(16920.01);
    expect(box1.rounding).toBe(-0.01);
    expect(sumPence(box1.accounts, "contributes")).toBe(sumPence(box1.entries, "contributes"));
    expect(box1.accounts.reduce((total, account) => total + account.entries, 0)).toBe(box1.entries.length);
    const byEntry = new Map(lines.map((line) => [line.entryNumber, line]));
    for (const entry of box1.entries) {
      expect(byEntry.get(entry.entryNumber).accountMainID).toBe(entry.account);
      expect(byEntry.get(entry.entryNumber).sourceJournalID).toBe("sales");
    }
    expect(box1.agrees).toBe(true);
  });

  it("traces box 4 to purchase entries, and gives boxes 3 and 5 from the boxes they are made of", () => {
    const { boxes } = compliance.vat.returns[0];
    expect(boxes.box4.figure).toBe(5711.83);
    expect(sumPence(boxes.box4.entries, "contributes")).toBe(penny(5711.83));
    expect(boxes.box4.rounding).toBe(0);
    expect(boxes.box4.agrees).toBe(true);
    expect(boxes.box3).toEqual({ figure: 16920, from: "box1 + box2" });
    expect(boxes.box5).toEqual({ figure: 11208.17, from: "box3 - box4" });
    expect(compliance.vat.returns[0].workbookBoxes.box4).toBe(5711.83);
    for (const box of ["box6", "box7"]) expect(boxes[box].agrees).toBe(true);
  });

  it("allows a whole-pound box half a pound beyond its entries' own penny rounding", () => {
    const box7 = compliance.vat.returns.find((one) => one.periodEnd === "2025-12-31").boxes.box7;
    expect(box7.figure).toBe(44673);
    expect(box7.total).toBe(44672.5);
    expect(box7.rounding).toBe(0.5);
    expect(box7.entries.length * 0.005).toBeLessThan(0.5);
    expect(box7.agrees).toBe(true);
  });

  it("names each traced entry's documents and counts the entries that have none", async () => {
    const box1 = compliance.vat.returns[0].boxes.box1;
    expect(box1.withoutDocuments).toBe(box1.entries.length);
    const first = box1.entries[0].entryNumber;
    const document = {
      file: "documents/0123456789ab-inv.pdf",
      sha256: "0123456789ab".padEnd(64, "0"),
      size: 1,
      mediaType: "application/pdf",
      name: "inv.pdf",
    };
    const documented = lines.map((line) => (line.entryNumber === first ? { ...line, [DOCUMENTS_FIELD]: [document] } : line));
    const pack = compliancePack(book, documented, context);
    const traced = pack.vat.returns[0].boxes.box1;
    expect(traced.entries[0].documents).toEqual(["documents/0123456789ab-inv.pdf"]);
    expect(traced.withoutDocuments).toBe(box1.entries.length - 1);
  });

  it("sets a filed return's boxes against the book's and names each box that differs", () => {
    const filed = {
      ...book,
      "diya-gl:filings": [
        {
          kind: "vat",
          periodStart: "2025-04-01",
          periodEnd: "2025-06-30",
          filedDate: "2025-08-01",
          reference: "VAT-Q1",
          figures: { box1: 16900, box2: 0, box3: 16900, box4: 5711.83, box5: 11188.17, box6: 84600, box7: 30119, box8: 0, box9: 0 },
        },
      ],
    };
    const pack = compliancePack(filed, lines, context);
    expect(pack.vat.returns[0].filed).toMatchObject({ filedDate: "2025-08-01", reference: "VAT-Q1" });
    expect(pack.vat.returns[0].filed.differs).toEqual(expect.arrayContaining(["box1", "box3", "box5"]));
    expect(pack.vat.returns[0].filed.differs).not.toContain("box4");
    expect(compliance.vat.returns[0].filed).toBeNull();
  });
});

describe("the compliance check pack: each CT600 figure to the working sheet, accounts and entries", () => {
  it("gives each CT600 box the return carries, with its figure and the entries behind it", () => {
    const box440 = compliance.ct600.boxes.find((box) => box.label.startsWith("Box 440"));
    expect(box440.figure).toBe(31774.9);
    expect(box440.entries).toBeGreaterThan(0);
    const box335 = compliance.ct600.boxes.find((box) => box.label.startsWith("Box 335"));
    expect(penny(box335.figure)).toBe(penny(132196.683333333));
  });

  it("builds the profit chargeable from the working sheet's rows, which close to box 335", () => {
    const row = (label) => compliance.ct600.bridge.find((one) => one.label === label).figure;
    expect(row("Profit Chargeable to CT")).toBeCloseTo(132196.6833, 3);
    expect(row("Profit after capital allowances") + row("Add: gross bank interest") - row("Less: losses brought forward")).toBeCloseTo(
      row("Profit Chargeable to CT"),
      2,
    );
  });

  it("traces the turnover to the sales accounts, with a grant that carries no VAT counted whole", () => {
    const { turnover } = compliance.ct600;
    expect(penny(turnover.figure)).toBe(penny(341700));
    expect(turnover.accounts.map((account) => account.account).sort()).toEqual([
      "investment-grants-received",
      "other-income",
      "sales-product-a",
      "sales-product-b",
      "sales-product-c",
    ]);
    expect(turnover.accounts.find((account) => account.account === "sales-product-a").net).toBe(311600);
    const grant = lines.find((line) => line.entryNumber === "TXN-0252");
    expect([grant.accountMainID, grant.taxCode, grant.amount]).toEqual(["investment-grants-received", "NA", 2500]);
    expect(turnover.accounts.find((account) => account.account === "investment-grants-received").net).toBe(2500);
    expect(turnover.accountsNet).toBe(341700);
    expect(turnover.difference).toBe(0);
    expect(turnover.agrees).toBe(true);
  });
});

describe("the accountant's year-end handover, by structure", () => {
  it("lists for a company every item each structure needs and the company's own, each found in the book or named as not in it", () => {
    const pack = accountantPack(book, lines, context);
    expect(pack.structure).toBe("limitedCompany");
    const item = (name) => pack.items.find((one) => one.item === name);
    expect(item("Who owes the business and whom it owes at the year end")).toMatchObject({ status: "inBook" });
    expect(item("Who owes the business and whom it owes at the year end").detail.owedToYou).toBe(
      whoOwesYou(book, lines, { asOf: "2026-03-31" }).open,
    );
    expect(item("Director's loan movements")).toMatchObject({ status: "inBook" });
    expect(item("Director's loan movements").detail.carriedForward).toBeTypeOf("number");
    expect(item("The engagement letter")).toMatchObject({ status: "notInBook" });
    expect(item("Drawings")).toBeUndefined();
    expect(pack.items.map((one) => one.status).every((status) => status === "inBook" || status === "notInBook")).toBe(true);
  });

  it("counts the statement balances recorded on each bank account as statements for the period", () => {
    const recorded = {
      ...book,
      "diya-gl:importLog": [],
      "diya-gl:statementBalances": {
        "current-account": [
          { date: "2025-12-31", balance: 1000 },
          { date: "2026-03-31", balance: 2000 },
        ],
        "savings-account": [{ date: "2026-03-31", balance: 500 }],
      },
    };
    const item = accountantPack(recorded, lines, context).items.find((one) => one.item === "Every statement for the period");
    expect(item).toMatchObject({ status: "inBook", detail: { imports: 0, statementBalances: 3 } });
  });

  it("leaves a provisional or cancelled bank line out of the Corporation Tax paid", () => {
    const paid = (some) => accountantPack(book, some, context).items.find((one) => one.item === "Corporation Tax paid");
    const before = paid(lines);
    const expected = {
      "sourceJournalID": "bank",
      "postingDate": "2026-03-30",
      "accountMainID": "current-account",
      "debitCreditCode": "C",
      "amount": 4321,
      "diya-gl:bankCode": "RT",
      "diya-gl:bankAccountID": "current-account",
    };
    const after = paid([
      ...lines,
      { ...expected, entryNumber: "TXN-9001", postingStatus: "provisional" },
      { ...expected, entryNumber: "TXN-9002", postingStatus: "cancelled" },
    ]);
    expect(after).toEqual(before);
  });

  it("lists a sole trader's own items in place of a company's", async () => {
    const soleContext = await packContext(sole.book, sole.lines);
    const pack = accountantPack(sole.book, sole.lines, soleContext);
    expect(pack.structure).toBe("soleTrader");
    expect(pack.items.find((one) => one.item === "Drawings")).toBeDefined();
    expect(pack.items.find((one) => one.item === "Director's loan movements")).toBeUndefined();
  }, 120000);

  it("lists a partnership's and an LLP's partners with the drawings and capital on their DL bank lines", async () => {
    const soleContext = await packContext(sole.book, sole.lines);
    const dl = (entryNumber, partnerID, debitCreditCode, amount, extra = {}) => ({
      entryNumber,
      "sourceJournalID": "bank",
      "postingDate": "2026-02-27",
      "accountMainID": "current-account",
      debitCreditCode,
      amount,
      "diya-gl:bankCode": "DL",
      "diya-gl:bankAccountID": "current-account",
      "diya-gl:partnerID": partnerID,
      ...extra,
    });
    const partnerLines = [
      ...sole.lines,
      dl("TXN-9101", "P1", "C", 1500),
      dl("TXN-9102", "P1", "C", 250.5),
      dl("TXN-9103", "P1", "D", 2000),
      dl("TXN-9104", "P2", "C", 900),
      dl("TXN-9105", "P2", "C", 700, { postingStatus: "provisional" }),
      { ...dl("TXN-9106", "P2", "D", 999), "sourceJournalID": "sales", "diya-gl:bankCode": undefined },
    ];
    const partners = [
      { partnerID: "P1", name: "Ann Brick", profitShare: 0.6 },
      { partnerID: "P2", name: "Bob Brick", profitShare: 0.4 },
    ];
    for (const structure of ["partnership", "llp"]) {
      const partnerBook = {
        ...sole.book,
        entityInformation: { ...sole.book.entityInformation, "diya-gl:businessStructure": structure },
        partners,
      };
      const pack = accountantPack(partnerBook, partnerLines, soleContext);
      expect(pack.structure).toBe(structure);
      expect(pack.items.find((one) => one.item === "Drawings")).toBeUndefined();
      const accounts = pack.items.find((one) => one.item === "Each partner's capital, current account and drawings");
      expect(accounts.detail).toEqual([
        { partnerID: "P1", name: "Ann Brick", profitShare: 0.6, drawings: 1750.5, capitalIntroduced: 2000 },
        { partnerID: "P2", name: "Bob Brick", profitShare: 0.4, drawings: 900, capitalIntroduced: 0 },
      ]);
      expect(pack.items.some((one) => one.item === "Designated members and Companies House details")).toBe(structure === "llp");
    }
  }, 120000);
});

describe("the lender, insurer and due diligence packs", () => {
  it("lender: the accounts, the management profit and loss, who owes the business, and the tax overviews", () => {
    const pack = lenderPack(book, lines, context);
    expect(pack.parts.map((part) => part.id)).toEqual(["accounts", "managementAccounts", "debtors", "cashFlow", "taxOverview"]);
    const accounts = pack.parts.find((part) => part.id === "accounts");
    expect(accounts.sections.map((section) => section.section)).toContain("published-balance-sheet");
    expect(pack.parts.find((part) => part.id === "debtors").open).toBe(whoOwesYou(book, lines, { asOf: "2026-03-31" }).open);
    expect(pack.parts.find((part) => part.id === "cashFlow").status).toBe("notInBook");
    expect(pack.parts.find((part) => part.id === "taxOverview").vat.map((one) => one.periodEnd)).toHaveLength(5);
  });

  it("insurer: the turnover, the wage roll from the payroll lines, and the asset values", () => {
    const pack = insurerPack(book, lines, context);
    expect(penny(pack.turnover)).toBe(penny(341700));
    const payroll = lines.filter((line) => line.sourceJournalID === "payroll");
    expect(pack.wageRoll.gross).toBe(sumPence(payroll, "amount") / 100);
    expect(pack.wageRoll.people).toBe(new Set(payroll.map((line) => line.detailComment)).size);
    expect(pack.assets.find((one) => one.label === "Fixed Assets (NBV)").value).toBe(208990);
  });

  it("due diligence: the accounts, the filings, the history, the checks and the documents behind the entries", () => {
    const pack = dueDiligencePack(book, lines, context);
    const checks = context.report.values.filter((value) => value.key.startsWith("check/"));
    expect(pack.checks.total).toBe(checks.length);
    expect(pack.checks.pass).toBe(checks.filter((value) => value.value === "pass").length);
    expect(pack.documents.entries).toBe(
      new Set(lines.filter((line) => ["sales", "purchases"].includes(line.sourceJournalID)).map((line) => line.entryNumber)).size,
    );
    expect(pack.documents.withDocuments).toBe(0);
    const [first] = checks;
    const failing = {
      ...context,
      report: { ...context.report, values: context.report.values.map((value) => (value === first ? { ...value, value: "fail" } : value)) },
    };
    const flagged = dueDiligencePack(book, lines, failing);
    expect(flagged.checks.pass).toBe(pack.checks.pass - 1);
    expect(flagged.checks.failing).toEqual([{ check: first.key.slice("check/".length), value: "fail" }]);
    expect(pack.history.events).toBe((book["diya-gl:history"] || []).length);
    expect(pack.directorsLoan.carriedForward).toBeTypeOf("number");
  });

  it("builds each pack by name and refuses an unknown one", () => {
    expect(PACKS).toEqual(["accountant", "compliance", "lender", "insurer", "dueDiligence"]);
    expect(buildPack("insurer", book, lines, context).pack).toBe("insurer");
    expect(() => buildPack("auditor", book, lines, context)).toThrow(/accountant, compliance, lender, insurer, dueDiligence/);
  });
});

describe("the packs through the MCP server", () => {
  it("pack gives the named pack of the loaded book", async () => {
    const session = createSession();
    loadIntoSession(session, book, lines);
    const pack = await TOOLS.pack.handler(session, { name: "compliance" });
    expect(pack.vat.returns[0].boxes.box1.figure).toBe(16920);
  }, 120000);
});
