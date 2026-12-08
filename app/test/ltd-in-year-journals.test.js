// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// ltd-in-year-journals.test.js — a Company book's in-year journals post to the
// trial balance and the statements. The example book carries a year-end
// accrual of the accountancy fee (5800 to 2350) and a prepayment of a van
// insurance policy (1350 from 5700). Each figure is anchored to the book's own
// journal lines: the same book without those lines is the baseline, and the
// difference is the journal amount. A journal on an account a register owns
// is listed apart and refused; diya-gl/4 adds diya-gl:reverseOn, which v3
// refuses, and a v3 book read as v4 keeps its figures.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData, diyaGlToScenario, extractTaxDataFromBook } from "../lib/diya-gl-loader.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { calculateLtdTrialBalance } from "../lib/calculators/ltd.js";
import { accountsFacts } from "../lib/accounts-facts.js";
import { trialBalance } from "../lib/book-queries.js";
import { runBookChecks } from "../lib/book-checks.js";
import { addJournalEntry } from "../lib/diya-gl-edits.js";
import { validateBook, validateLines } from "../lib/diya-gl-schema.js";
import { schemaVersionOf } from "../lib/app-resources.js";
import { bookAsV3 } from "../lib/diya-gl-v3.js";
import { migrateToV4 } from "../lib/diya-gl-v4.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const EXAMPLE_DIR = resolve(ROOT, "examples", "brickwork-pro-accruals", "ltd");
const V3_SOURCE_DIR = resolve(ROOT, "examples", "brickwork-pro", "ltd-vat");

const ACCRUAL = "JNL-ACC-001";
const PREPAYMENT = "JNL-PRE-001";
const HOLIDAY = "JNL-HOL-001";

function figures(book, lines) {
  const taxData = extractTaxDataFromBook(book, "ltd");
  const scenario = diyaGlToScenario(book, lines, "ltd");
  const results = calculateFromDiyaGl(book, lines, "ltd", taxData, scenario);
  const { trialBalance: tb } = calculateLtdTrialBalance(book, lines, taxData, scenario);
  return { results, tb, facts: accountsFacts(results), taxData };
}

const { book, lines } = loadDiyaGlData(EXAMPLE_DIR);
const entryLines = (reference) => lines.filter((line) => line.documentReference === reference);
const legOn = (reference, account) => entryLines(reference).find((line) => line.accountMainID === account);
const accrued = legOn(ACCRUAL, "2350").amount;
const prepaid = legOn(PREPAYMENT, "1350").amount;
const holiday = legOn(HOLIDAY, "2350").amount;
const withJournals = figures(book, lines);
const withoutJournals = figures(
  book,
  lines.filter((line) => ![ACCRUAL, PREPAYMENT, HOLIDAY].includes(line.documentReference)),
);

describe("the example book's journals", () => {
  it("are the accrual and the prepayment, each balanced and marked to reverse the day after the year end", () => {
    expect(entryLines(ACCRUAL).map((line) => [line.accountMainID, line.debitCreditCode])).toEqual(
      expect.arrayContaining([
        ["5800", "D"],
        ["2350", "C"],
      ]),
    );
    expect(entryLines(PREPAYMENT).map((line) => [line.accountMainID, line.debitCreditCode])).toEqual(
      expect.arrayContaining([
        ["1350", "D"],
        ["5700", "C"],
      ]),
    );
    for (const line of [...entryLines(ACCRUAL), ...entryLines(PREPAYMENT)]) expect(line["diya-gl:reverseOn"]).toBe("2026-04-01");
    expect(accrued).toBeGreaterThan(0);
    expect(prepaid).toBeGreaterThan(0);
    expect(schemaVersionOf(book)).toBe("v4");
  });
});

describe("the trial balance of a book with in-year journals", () => {
  it("balances, in the book's trial balance and in the calculator's audit row", () => {
    const { totals, apart } = trialBalance(book, lines);
    expect(Math.abs(totals.debit - totals.credit)).toBeLessThan(0.005);
    expect(apart.filter((entry) => entry.sourceJournalID === "journal")).toEqual([]);
    expect(Math.abs(withJournals.tb.EJ91)).toBeLessThan(0.005);
    expect(withJournals.results.PubBalSht.F33).toBeCloseTo(withJournals.results.PubBalSht.F39, 6);
  });

  it("carries both new accounts on rows 21 and 27", () => {
    expect(withJournals.tb.EJ21).toBeCloseTo(prepaid, 6);
    expect(withJournals.tb.EJ27).toBeCloseTo(-(accrued + holiday), 6);
    expect(withoutJournals.tb.EJ21).toBe(0);
    expect(withoutJournals.tb.EJ27).toBe(0);
    const accounts = Object.fromEntries(trialBalance(book, lines).accounts.map((row) => [row.account, row]));
    expect(accounts["1350"]).toMatchObject({ debit: prepaid, credit: 0 });
    expect(accounts["2350"]).toMatchObject({ debit: 0, credit: accrued + holiday });
  });
});

describe("the accrual", () => {
  it("reaches the legal and professional expense in the month of its date", () => {
    expect(withJournals.tb.EJ80 - withoutJournals.tb.EJ80).toBeCloseTo(accrued, 6);
    const pl = withJournals.results["MnthP&L"];
    const before = withoutJournals.results["MnthP&L"];
    expect(pl.N33 - before.N33).toBeCloseTo(accrued, 6);
    expect(pl.M33).toBe(before.M33);
  });

  it("reaches the accruals line: its own line under FRS 105, within one year under FRS 102", () => {
    expect(withJournals.facts.frs105.accrualsDeferredIncome).toMatchObject({
      value: accrued + holiday,
      concept: "AccruedLiabilitiesNotExpressedWithinCreditorsSubtotal",
    });
    expect(withJournals.facts.frs102.accruals).toMatchObject({
      value: accrued + holiday,
      concept: "AccruedLiabilities",
      member: "WithinOneYear",
    });
    expect(withoutJournals.facts.frs105.accrualsDeferredIncome.value).toBe(0);
  });
});

describe("the holiday pay accrual", () => {
  it("charges the year's wages and reaches the accruals line, marked to reverse the day after the year end", () => {
    expect(withJournals.tb.EJ65 - withoutJournals.tb.EJ65).toBeCloseTo(holiday, 6);
    expect(entryLines(HOLIDAY).map((line) => [line.accountMainID, line.debitCreditCode, line["diya-gl:reverseOn"]])).toEqual([
      ["5101", "D", "2026-04-01"],
      ["2350", "C", "2026-04-01"],
    ]);
  });
});

describe("the prepayment", () => {
  it("reduces the insurance expense", () => {
    expect(withoutJournals.tb.EJ78 - withJournals.tb.EJ78).toBeCloseTo(prepaid, 6);
    expect(withoutJournals.results["MnthP&L"].N31 - withJournals.results["MnthP&L"].N31).toBeCloseTo(prepaid, 6);
  });

  it("reaches the prepayments line: outside current assets under FRS 105, inside debtors under FRS 102", () => {
    const { frs105, frs102 } = withJournals.facts;
    expect(frs105.prepaymentsAccruedIncome).toMatchObject({
      value: prepaid,
      concept: "PrepaymentsAccruedIncomeNotExpressedWithinCurrentAssetSubtotal",
    });
    expect(frs105.currentAssets.value).toBeCloseTo(withoutJournals.facts.frs105.currentAssets.value, 6);
    expect(frs102.prepayments).toMatchObject({ value: prepaid, concept: "PrepaymentsAccruedIncome" });
    expect(frs102.debtors.value).toBeCloseTo(frs102.tradeDebtors.value + frs102.amountsOwedByDirectors.value + prepaid, 6);
  });

  it("enters net current assets, and the accruals leave net assets", () => {
    const sheet = withJournals.results.PubBalSht;
    expect(sheet.F22).toBeCloseTo(sheet.E13 + prepaid - sheet.E20, 6);
    expect(sheet.F33).toBeCloseTo(sheet.F26 - sheet.F31 - (accrued + holiday), 6);
  });
});

describe("a journal on an account a register owns", () => {
  const stockEntry = [
    { entryNumber: "TXN-9101", postingDate: "2026-03-31", accountMainID: "5000", debitCreditCode: "D", amount: 250 },
    { entryNumber: "TXN-9102", postingDate: "2026-03-31", accountMainID: "1100", debitCreditCode: "C", amount: 250 },
  ];

  it("is listed apart, both legs, naming the register, and changes no figure", () => {
    const journal = stockEntry.map((line) => ({
      ...line,
      sourceJournalID: "journal",
      documentType: "journal",
      documentReference: "JNL-STK-001",
      detailComment: "Stock written down",
    }));
    const withStockJournal = [...lines, ...journal];
    const { apart } = trialBalance(book, withStockJournal);
    const listed = apart.filter((entry) => entry.entryNumber === "TXN-9101" || entry.entryNumber === "TXN-9102");
    expect(listed.map((entry) => entry.entryNumber).sort()).toEqual(["TXN-9101", "TXN-9102"]);
    for (const entry of listed) expect(entry.reason).toContain("the stock count");
    expect(figures(book, withStockJournal).results).toEqual(withJournals.results);
    const warning = runBookChecks({
      book,
      lines: withStockJournal,
      taxData: withJournals.taxData,
      results: withJournals.results,
    }).results.find((result) => result.id === "book-journal-account-takes-journals");
    expect(warning.result).toBe("warn");
    expect(warning.offenders.map((offender) => offender.entryNumber)).toEqual(["TXN-9101", "TXN-9102"]);
  });

  it("is refused by addJournalEntry, and the same entry on trade creditors is written", () => {
    const params = { documentReference: "JNL-STK-001", reason: "Stock written down", entryType: "adjusting", lines: stockEntry };
    expect(() => addJournalEntry(book, lines, params)).toThrow(/account 1100: the stock count/);
    const onCreditors = stockEntry.map((line) => (line.accountMainID === "1100" ? { ...line, accountMainID: "2100" } : line));
    expect(addJournalEntry(book, lines, { ...params, lines: onCreditors })).toHaveLength(lines.length + 2);
  });

  it("refuses a reversal date on or before the entry's own date, and writes one after it on every line", () => {
    const accrual = entryLines(ACCRUAL).map(({ entryNumber, postingDate, accountMainID, debitCreditCode, amount }) => ({
      entryNumber: `${entryNumber}-B`,
      postingDate,
      accountMainID,
      debitCreditCode,
      amount,
    }));
    const params = { documentReference: "JNL-ACC-002", reason: "Accrual", entryType: "adjusting", lines: accrual };
    expect(() => addJournalEntry(book, lines, { ...params, reverseOn: "2026-03-31" })).toThrow(/has to fall after/);
    const written = addJournalEntry(book, lines, { ...params, reverseOn: "2026-04-01" }).slice(lines.length);
    expect(written.map((line) => line["diya-gl:reverseOn"])).toEqual(["2026-04-01", "2026-04-01"]);
  });
});

describe("diya-gl/4", () => {
  const entry = entryLines(ACCRUAL);

  it("accepts diya-gl:reverseOn, and the v3 schema refuses it", () => {
    expect(validateLines(entry, book).errors).toEqual([]);
    const asV3 = { ...book, documentInfo: { ...book.documentInfo, "diya-gl:formatVersion": "diya-gl/3" } };
    expect(validateBook(asV3).errors).toEqual([]);
    expect(validateLines(entry, asV3).errors).toEqual(
      entry.map((line, index) => `line ${index + 1} (${line.entryNumber}): / must NOT have additional properties`),
    );
    const withoutReverseOn = entry.map(({ "diya-gl:reverseOn": _dropped, ...line }) => line);
    expect(validateLines(withoutReverseOn, asV3).errors).toEqual([]);
  });

  it("refuses a reverseOn that is not a date", () => {
    const corrupted = entry.map((line, index) => (index === 0 ? { ...line, "diya-gl:reverseOn": "next year" } : line));
    expect(validateLines(corrupted, book).errors).toEqual([
      `line 1 (${entry[0].entryNumber}): /diya-gl:reverseOn must match format "date"`,
    ]);
  });

  it("reads a v3 book as v4 with the same figures", () => {
    const source = loadDiyaGlData(V3_SOURCE_DIR);
    const v3Book = bookAsV3(source.book);
    expect(schemaVersionOf(v3Book)).toBe("v3");
    expect(validateBook(v3Book).errors).toEqual([]);
    expect(validateLines(source.lines, v3Book).errors).toEqual([]);
    const migrated = migrateToV4(v3Book, source.lines);
    expect(migrated.book.documentInfo["diya-gl:formatVersion"]).toBe("diya-gl/4");
    expect(migrated.lines).toBe(source.lines);
    expect(validateBook(migrated.book).errors).toEqual([]);
    expect(figures(migrated.book, migrated.lines).results).toEqual(figures(v3Book, source.lines).results);
  });
});
