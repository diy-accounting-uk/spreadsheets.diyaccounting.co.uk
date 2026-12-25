// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// exchange-differences.test.js — a Company book's foreign sales and purchases
// give rise to exchange differences, posted in pounds to that account by journal. A
// EUR invoice settled at a higher rate than it was recorded at realises a
// gain on the day it is banked; a EUR debtor and a EUR creditor still open at
// the year end retranslate at the closing rate. Each difference is anchored
// to the EUR amounts and rates stated here, and reaches the trial balance,
// the management profit and loss and the profit for the year.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData, diyaGlToScenario, extractTaxDataFromBook } from "../lib/diya-gl-loader.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { calculateLtdTrialBalance } from "../lib/calculators/ltd.js";
import { trialBalance } from "../lib/book-queries.js";
import { addJournalEntry } from "../lib/diya-gl-edits.js";
import { validateLines } from "../lib/diya-gl-schema.js";
import { exchangeDifferenceEntries } from "../lib/posting-rules.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const { book: example, lines: exampleLines } = loadDiyaGlData(resolve(ROOT, "examples", "brickwork-pro-accruals", "ltd"));

const chartEntry = (accountMainDescription) => ({ accountMainDescription });
const book = {
  ...example,
  accounts: {
    ...example.accounts,
    sales: { ...example.accounts.sales, "exchange-differences": chartEntry("Exchange gains and losses") },
    assets: { "trade-debtors": chartEntry("Trade debtors") },
    liabilities: { "trade-creditors": chartEntry("Trade creditors") },
  },
};

const original = (currency, amount, rate, date) => ({
  amount: Math.round(amount * rate * 100) / 100,
  amountOriginalAmount: amount,
  amountOriginalCurrency: currency,
  amountOriginalExchangeRate: rate,
  amountOriginalExchangeRateDate: date,
  amountOriginalExchangeRateSource: "European Central Bank reference rate",
});
const sale = (entryNumber, documentReference, postingDate, amount, rate) => ({
  entryNumber,
  sourceJournalID: "sales",
  postingDate,
  accountMainID: "sales-product-a",
  documentType: "invoice",
  documentReference,
  detailComment: "Bauhaus GmbH",
  taxCode: "Z",
  taxRate: 0,
  ...original("EUR", amount, rate, postingDate),
});
const purchase = (entryNumber, documentReference, postingDate, amount, rate) => ({
  entryNumber,
  sourceJournalID: "purchases",
  postingDate,
  accountMainID: "stock-and-materials",
  documentType: "invoice",
  documentReference,
  detailComment: "Ziegel SA",
  taxCode: "Z",
  taxRate: 0,
  ...original("EUR", amount, rate, postingDate),
});
const banked = (entryNumber, documentReference, postingDate, bankCode, amount, rate) => ({
  "entryNumber": entryNumber,
  "sourceJournalID": "bank",
  postingDate,
  "accountMainID": "current-account",
  "debitCreditCode": bankCode === "DR" ? "D" : "C",
  "documentType": "bank-statement",
  documentReference,
  "detailComment": "Bauhaus GmbH",
  "taxCode": "OS",
  "taxRate": 0,
  "diya-gl:bankCode": bankCode,
  "diya-gl:bankAccountID": "current-account",
  ...original("EUR", amount, rate, postingDate),
});

// EUR 1,000.00 invoiced at 0.85 (850.00) and banked at 0.87 (870.00).
const settledSale = sale("TXN-9501", "INV-EU-1", "2025-06-10", 1000, 0.85);
const settlement = banked("TXN-9502", "INV-EU-1", "2025-07-15", "DR", 1000, 0.87);
// EUR 2,000.00 invoiced at 0.85 (1,700.00), open at the year end.
const openSale = sale("TXN-9503", "INV-EU-2", "2026-02-10", 2000, 0.85);
// EUR 500.00 bought at 0.86 (430.00), open at the year end.
const openPurchase = purchase("TXN-9504", "PUR-EU-1", "2026-03-02", 500, 0.86);
const closingRates = { EUR: { rate: 0.86, date: "2026-03-31", source: "European Central Bank reference rate" } };

const foreign = [settledSale, settlement, openSale, openPurchase];
const lines = [...exampleLines, ...foreign];

function withEntries(someLines, entries) {
  return entries.reduce((current, entry) => addJournalEntry(book, current, entry), someLines);
}

function figures(someLines) {
  const taxData = extractTaxDataFromBook(book, "ltd");
  const scenario = diyaGlToScenario(book, someLines, "ltd");
  const results = calculateFromDiyaGl(book, someLines, "ltd", taxData, scenario);
  const { trialBalance: tb } = calculateLtdTrialBalance(book, someLines, taxData, scenario);
  return { tb, pl: results["MnthP&L"] };
}

const balanceOf = (someLines, account) => {
  const row = trialBalance(book, someLines).accounts.find((entry) => entry.account === account);
  return row ? Math.round((row.debit - row.credit) * 100) / 100 : 0;
};
const legs = (entry) => entry.lines.map((line) => [line.postingDate, line.accountMainID, line.debitCreditCode, line.amount]);

describe("exchangeDifferenceEntries", () => {
  const { entries, apart } = exchangeDifferenceEntries(book, lines, { closingRates });

  it("states every foreign line valid, each in pounds at its own rate", () => {
    expect(validateLines(foreign, book)).toEqual({ valid: true, errors: [] });
  });

  it("realises the gain on a EUR invoice banked at a higher rate, on the day it is banked", () => {
    const realised = entries.find((entry) => entry.reason.includes("INV-EU-1"));
    expect(legs(realised)).toEqual([
      ["2025-07-15", "trade-debtors", "D", 20],
      ["2025-07-15", "exchange-differences", "C", 20],
    ]);
    expect(realised.reason).toBe("Exchange difference realised on INV-EU-1: EUR 1000.00 recorded at 0.85, settled by TXN-9502 at 0.87");
  });

  it("retranslates an open EUR debtor and an open EUR creditor at the closing rate, on the last day of the period", () => {
    const debtor = entries.find((entry) => entry.reason.includes("INV-EU-2"));
    const creditor = entries.find((entry) => entry.reason.includes("PUR-EU-1"));
    // EUR 2,000.00 at 0.86 is 1,720.00 against 1,700.00 recorded.
    expect(legs(debtor)).toEqual([
      ["2026-03-31", "trade-debtors", "D", 20],
      ["2026-03-31", "exchange-differences", "C", 20],
    ]);
    // EUR 500.00 at 0.86 is 430.00, as recorded: no difference.
    expect(creditor).toBeUndefined();
    const lower = exchangeDifferenceEntries(book, lines, { closingRates: { EUR: { ...closingRates.EUR, rate: 0.84 } } }).entries;
    // At 0.84 the creditor falls to 420.00 (a gain of 10.00) and the debtor to 1,680.00 (a loss of 20.00).
    expect(legs(lower.find((entry) => entry.reason.includes("PUR-EU-1")))).toEqual([
      ["2026-03-31", "trade-creditors", "D", 10],
      ["2026-03-31", "exchange-differences", "C", 10],
    ]);
    expect(legs(lower.find((entry) => entry.reason.includes("INV-EU-2")))).toEqual([
      ["2026-03-31", "trade-debtors", "C", 20],
      ["2026-03-31", "exchange-differences", "D", 20],
    ]);
    expect(debtor.reason).toBe(
      "Retranslation of INV-EU-2: EUR 2000.00 open at the year end, at the closing rate 0.86 (European Central Bank reference rate, 2026-03-31)",
    );
    expect(apart).toEqual([]);
  });

  it("realises the difference on each part of an invoice settled in two payments, and retranslates the rest", () => {
    const partLines = [
      ...exampleLines,
      openSale,
      banked("TXN-9601", "INV-EU-2", "2026-03-10", "DR", 500, 0.87),
      banked("TXN-9602", "INV-EU-2", "2026-03-20", "DR", 500, 0.84),
    ];
    const { entries: parts } = exchangeDifferenceEntries(book, partLines, { closingRates });
    // EUR 500.00 recorded at 425.00: banked at 435.00 (gain 10.00), then 420.00 (loss 5.00); EUR 1,000.00 open, 850.00 to 860.00.
    expect(parts.map(legs)).toEqual([
      [
        ["2026-03-10", "trade-debtors", "D", 10],
        ["2026-03-10", "exchange-differences", "C", 10],
      ],
      [
        ["2026-03-20", "trade-debtors", "C", 5],
        ["2026-03-20", "exchange-differences", "D", 5],
      ],
      [
        ["2026-03-31", "trade-debtors", "D", 10],
        ["2026-03-31", "exchange-differences", "C", 10],
      ],
    ]);
    const posted = withEntries(partLines, parts);
    const debtorsWithout = balanceOf(
      partLines.filter((line) => line.documentReference !== "INV-EU-2"),
      "trade-debtors",
    );
    // The debtor stands at EUR 1,000.00 at the closing rate.
    expect(Math.round((balanceOf(posted, "trade-debtors") - debtorsWithout) * 100) / 100).toBe(860);
  });

  it("lists an open item apart when no closing rate is given for its currency, and posts nothing for it", () => {
    const { entries: noRate, apart: listed } = exchangeDifferenceEntries(book, lines);
    expect(noRate.map((entry) => entry.documentReference)).toEqual(["FX-001"]);
    expect(listed).toEqual([
      { entryNumber: "TXN-9503", reason: "EUR 2000.00 is open at the year end and no closing rate for EUR is given" },
      { entryNumber: "TXN-9504", reason: "EUR 500.00 is open at the year end and no closing rate for EUR is given" },
    ]);
  });

  it("lists apart a settlement larger than its invoice", () => {
    const over = [...exampleLines, settledSale, banked("TXN-9701", "INV-EU-1", "2025-07-15", "DR", 1200, 0.87)];
    expect(exchangeDifferenceEntries(book, over, { closingRates }).apart).toEqual([
      { entryNumber: "TXN-9501", reason: "EUR 1200.00 settles an item of EUR 1000.00" },
    ]);
  });

  it("numbers its entries after the highest FX reference the book already holds", () => {
    const once = withEntries(lines, entries);
    const again = exchangeDifferenceEntries(book, once, { closingRates }).entries;
    expect(again[0].documentReference).toBe(`FX-${String(entries.length + 1).padStart(3, "0")}`);
  });

  it("refuses a book that is not a Company book", () => {
    const soleTrader = { ...book, entityInformation: { ...book.entityInformation, "diya-gl:product": "SelfEmployed" } };
    expect(() => exchangeDifferenceEntries(soleTrader, lines)).toThrow();
  });
});

describe("a Company book with its exchange differences posted", () => {
  const { entries } = exchangeDifferenceEntries(book, lines, { closingRates });
  const posted = withEntries(lines, entries);
  const before = figures(lines);
  const after = figures(posted);

  it("credits exchange-differences with the 40.00 of gains and keeps the trial balance balanced", () => {
    expect(balanceOf(posted, "exchange-differences")).toBe(-40);
    expect(Math.round((balanceOf(posted, "trade-debtors") - balanceOf(lines, "trade-debtors")) * 100) / 100).toBe(40);
    const { totals } = trialBalance(book, posted);
    expect(Math.abs(totals.debit - totals.credit)).toBeLessThan(0.005);
  });

  it("lands on trial balance row 63 in the month of each entry, and the audit row stays at nil", () => {
    expect(before.tb.EJ63).toBe(0);
    expect(after.tb.EJ63).toBe(-40);
    expect(Math.abs(after.tb.EJ91)).toBeLessThan(0.005);
    expect(Math.round((after.tb.EJ20 - before.tb.EJ20) * 100) / 100).toBe(40);
  });

  it("reduces the management profit and loss's bank charges row and raises the profit for the year by 40.00", () => {
    expect(Math.round((after.pl.B36 - before.pl.B36) * 100) / 100).toBe(-40);
    expect(Math.round((after.pl.B43 - before.pl.B43) * 100) / 100).toBe(40);
  });
});
