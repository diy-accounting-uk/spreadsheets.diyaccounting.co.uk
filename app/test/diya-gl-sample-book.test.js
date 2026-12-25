// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-sample-book.test.js — the sample books for tutorials, tests and
// demos: each scenario's book on a day of its year is a valid DIYA-GL book
// with no failing check, holds its lines up to that day and no later, is the
// same book every time, and carries the diya-gl:sample marker through
// book.toml and a roll forward.

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { dirname, resolve } from "path";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";

import { sampleBook, SAMPLE_FIELD, SAMPLE_SCENARIOS } from "../lib/diya-gl-sample-book.js";
import * as engine from "../lib/diya-gl-engine.js";
import { validateBook, validateLines } from "../lib/diya-gl-schema.js";
import { canonicalBookToml } from "../lib/diya-gl-canonical.js";
import { stampV5 } from "../lib/diya-gl-v5.js";
import { runBookChecks } from "../lib/book-checks.js";
import { loadTaxDataForBook } from "../lib/product-workbook.js";
import { rollForward } from "../lib/diya-gl-roll-forward.js";
import { calculatedResultsFor } from "../bin/export.js";
import { taxTablesForProduct, productIdOf } from "../lib/xlsx-exporter.js";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { ladderScenarios, moduleText } from "../../scripts/build-sample-ladder.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const rateData = (name) => parseTOML(readFileSync(resolve(ROOT, "app", "data", `${name}.toml`), "utf8"));

const SCENARIOS = [
  {
    scenario: "marlow-joinery",
    product: "Company",
    start: "2026-04-01",
    end: "2027-03-31",
    nextRates: "ltd-2027",
    days: ["2026-04-01", "2026-04-22", "2026-06-30", "2026-09-30", "2026-12-31", "2027-03-31"],
  },
  {
    scenario: "priya-shah-photography",
    product: "SelfEmployed",
    start: "2026-04-06",
    end: "2027-04-05",
    nextRates: "se-2027-2028",
    days: ["2026-04-06", "2026-04-22", "2026-07-05", "2026-10-05", "2027-01-05", "2027-04-05"],
  },
];

async function checksOf(book, lines) {
  const taxData = await loadTaxDataForBook(book);
  return runBookChecks({ book, lines, taxData, results: calculatedResultsFor(book, lines, taxData) });
}

describe("sampleBook", () => {
  it("names the two made-up businesses and the cheese shop's ladder steps, and the engine exports it", () => {
    expect(Object.keys(SAMPLE_SCENARIOS)).toEqual([
      "marlow-joinery",
      "priya-shah-photography",
      "cheese-shop-l1",
      "cheese-shop-l2",
      "cheese-shop-l3",
      "cheese-shop-l4",
      "cheese-shop-l5",
      "cheese-shop-l6",
      "cheese-shop-l7",
      "cheese-shop-l8",
      "cheese-shop-l2-partnership",
    ]);
    expect(engine.sampleBook).toBe(sampleBook);
    expect(engine.SAMPLE_FIELD).toBe("diya-gl:sample");
  });

  for (const { scenario, product, start, end, days } of SCENARIOS) {
    const { rates } = SAMPLE_SCENARIOS[scenario];
    describe(scenario, () => {
      for (const asOf of days) {
        it(`on ${asOf} is a valid book whose checks pass, holding its lines to that day`, async () => {
          const { book, lines } = sampleBook(scenario, asOf, rateData(rates));
          expect(book[SAMPLE_FIELD]).toEqual({ scenario, asOf });
          expect(book.entityInformation["diya-gl:product"]).toBe(product);
          expect(book.documentInfo.periodCoveredStart).toBe(start);
          expect(book.documentInfo.periodCoveredEnd).toBe(end);
          expect(validateBook(book).errors).toEqual([]);
          expect(validateLines(lines, book).errors).toEqual([]);
          expect(lines.length).toBeGreaterThan(0);
          expect(lines.every((line) => line.postingDate >= start && line.postingDate <= asOf)).toBe(true);
          const checks = await checksOf(book, lines);
          expect(checks.results.filter((check) => check.result !== "pass").map((check) => check.id)).toEqual([]);
        });
      }

      it("keeps an earlier day's lines, with their entry numbers, as the start of a later day's", () => {
        const earlier = sampleBook(scenario, days[1]).lines;
        const later = sampleBook(scenario, days[3]).lines;
        expect(later.length).toBeGreaterThan(earlier.length);
        expect(later.slice(0, earlier.length)).toEqual(earlier);
        expect(later.map((line) => line.entryNumber)).toEqual(later.map((_, index) => `TXN-${String(index + 1).padStart(4, "0")}`));
      });

      it("is the same book and lines every time", () => {
        expect(sampleBook(scenario, days[2], rateData(rates))).toEqual(sampleBook(scenario, days[2], rateData(rates)));
      });

      it("carries no tax tables from two arguments, and its year's tables from the rate file it names", () => {
        const bare = sampleBook(scenario, days[1]).book;
        expect(bare.tax).toBeUndefined();
        expect(validateBook(bare).errors).toEqual([]);
        const rated = sampleBook(scenario, days[1], rateData(rates)).book;
        expect(rated.tax).toEqual(taxTablesForProduct(rateData(rates), productIdOf(product)));
      });

      it("refuses a day outside its year", () => {
        expect(() => sampleBook(scenario, "2026-03-31")).toThrow(
          `asOf 2026-03-31 is outside ${SAMPLE_SCENARIOS[scenario].business}'s year`,
        );
        expect(() => sampleBook(scenario, "2027-04-06")).toThrow(/is outside/);
      });
    });
  }

  it("records the sale and its receipt with VAT for the company, and on the day the money moves for the sole trader", () => {
    const marlow = sampleBook("marlow-joinery", "2026-04-30").lines;
    const invoice = marlow.find((line) => line.documentReference === "MJ-0106");
    expect(invoice).toMatchObject({ sourceJournalID: "sales", postingDate: "2026-04-06", amount: 4250, taxCode: "S", taxRate: 0.2 });
    expect(
      marlow.find((line) => line.sourceJournalID === "bank" && line.postingDate === "2026-04-27" && line["diya-gl:bankCode"] === "DR"),
    ).toMatchObject({
      amount: 5100,
      debitCreditCode: "D",
      detailComment: "Thames Valley Homes",
    });

    const priya = sampleBook("priya-shah-photography", "2026-05-31").lines;
    const wedding = priya.find((line) => line.documentReference === "PS-02W1");
    expect(wedding).toMatchObject({ postingDate: "2026-05-13", amount: 1650, taxCode: "NA" });
    expect(priya.filter((line) => line.sourceJournalID === "bank" && line.postingDate === "2026-05-13")).toEqual([
      expect.objectContaining({ "diya-gl:bankCode": "DR", "amount": 1650, "detailComment": "Hollis and Grant" }),
    ]);
  });

  it("pays every line from the current account by a method that leaves the current account", () => {
    for (const { scenario, end } of SCENARIOS) {
      const { lines } = sampleBook(scenario, end);
      const paid = lines.filter((line) => line.sourceJournalID !== "bank");
      expect(paid.filter((line) => line.paymentMethod === "credit-card").map((line) => line.entryNumber)).toEqual([]);
      expect(
        lines.filter((line) => line.sourceJournalID === "bank").every((line) => line["diya-gl:bankAccountID"] === "current-account"),
      ).toBe(true);
    }
  });

  it("refuses an unknown scenario and a day that is not a date", () => {
    expect(() => sampleBook("cheese-shop", "2026-04-22")).toThrow('Unknown sample scenario "cheese-shop"');
    expect(() => sampleBook("marlow-joinery", "2026-02-30")).toThrow('asOf "2026-02-30" is not a YYYY-MM-DD date');
    expect(() => sampleBook("marlow-joinery", "22 April 2026")).toThrow(/is not a YYYY-MM-DD date/);
  });

  it("writes the marker into book.toml, which reads back as a valid book", () => {
    const { book } = sampleBook("marlow-joinery", "2026-04-22", rateData("ltd-2026"));
    const toml = canonicalBookToml(stampV5(book));
    expect(toml).toContain('["diya-gl:sample"]\nscenario = "marlow-joinery"\nasOf = 2026-04-22');
    const read = parseTOML(toml);
    expect(validateBook(read).errors).toEqual([]);
    expect(new Date(read[SAMPLE_FIELD].asOf).toISOString().slice(0, 10)).toBe("2026-04-22");
  });

  it("refuses a marker without its day or with a scenario name that is not a slug", () => {
    const { book } = sampleBook("priya-shah-photography", "2026-04-22");
    expect(validateBook({ ...book, [SAMPLE_FIELD]: { scenario: "priya-shah-photography" } }).valid).toBe(false);
    expect(validateBook({ ...book, [SAMPLE_FIELD]: { scenario: "Priya Shah", asOf: "2026-04-22" } }).valid).toBe(false);
  });

  for (const { scenario, end, nextRates } of SCENARIOS) {
    const { rates } = SAMPLE_SCENARIOS[scenario];
    it(`keeps the marker when ${scenario}'s year is rolled forward`, () => {
      const { book, lines } = sampleBook(scenario, end, rateData(rates));
      const rolled = rollForward(book, lines, rateData(nextRates));
      expect(rolled.book[SAMPLE_FIELD]).toEqual({ scenario, asOf: end });
    });
  }
});

describe("the cheese shop's ladder as sample books", () => {
  const LADDER = ["l1", "l2", "l3", "l4", "l5", "l6", "l7", "l8"];

  it("is the module the build writes from the books in examples/cheese-shop", () => {
    expect(readFileSync(resolve(ROOT, "app", "lib", "diya-gl-sample-ladder.js"), "utf8")).toBe(moduleText(ladderScenarios()));
  });

  for (const step of LADDER) {
    it(`step ${step.toUpperCase()} on its last day is the ladder book, marked as sample records, with no failing check`, async () => {
      const example = loadDiyaGlData(resolve(ROOT, "examples", "cheese-shop", step));
      const end = JSON.parse(JSON.stringify(example.book.documentInfo)).periodCoveredEnd;
      const { book, lines } = sampleBook(`cheese-shop-${step}`, end);
      expect(lines).toEqual(JSON.parse(JSON.stringify(example.lines)));
      expect(book[SAMPLE_FIELD]).toEqual({ scenario: `cheese-shop-${step}`, asOf: end });
      expect(book.entityInformation.organizationIdentifier).toBe(example.book.entityInformation.organizationIdentifier);
      expect(validateBook(stampV5(book)).errors ?? []).toEqual([]);
      expect(validateLines(lines, book).errors).toEqual([]);
      expect((await checksOf(book, lines)).summary.fail).toBe(0);
    });
  }

  it("keeps the lines up to the day asked for and no later, and a new copy each time", () => {
    const early = sampleBook("cheese-shop-l7", "2026-04-30");
    expect(early.lines.length).toBeGreaterThan(0);
    expect(early.lines.every((line) => line.postingDate <= "2026-04-30")).toBe(true);
    early.lines[0].amount = -1;
    expect(sampleBook("cheese-shop-l7", "2026-04-30").lines[0].amount).not.toBe(-1);
    expect(() => sampleBook("cheese-shop-l8", "2026-04-01")).toThrow("outside Okafor Courier, ladder step L8's year");
  });

  it("copies L2 as a partnership of two whose drawings each name a partner, with no failing check", async () => {
    const { book, lines } = sampleBook("cheese-shop-l2-partnership", "2027-03-31");
    expect(book.entityInformation["diya-gl:businessStructure"]).toBe("partnership");
    expect(book.partners.map(({ name, profitShare }) => [name, profitShare])).toEqual([
      ["Rosa Curdwell", 50],
      ["Tomas Ashdown", 50],
    ]);
    const drawings = lines.filter((line) => line["diya-gl:bankCode"] === "DL");
    expect(drawings.length).toBeGreaterThan(0);
    expect(drawings.every((line) => ["RC", "TA"].includes(line["diya-gl:partnerID"]))).toBe(true);
    expect(validateBook(stampV5(book)).errors ?? []).toEqual([]);
    expect((await checksOf(book, lines)).summary.fail).toBe(0);
    expect(sampleBook("cheese-shop-l2", "2027-03-31").book.entityInformation["diya-gl:businessStructure"]).toBeUndefined();
  });
});
