// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// settlement-helpers-ltd.test.js -- the four settlement suggestions
// (book-checks.js) proved over the Precision Code Ltd Company book, the
// same functions settlement-helpers.test.js proves over Self Employed's
// BrickWork Pro. The suggestion engine reads only the book's own declared
// chart (book.toml's [accounts.*] and [accounts.bank] tables), so running
// it here exercises Ltd's own account numbers -- 4000-4006 sales,
// 5000-5900 purchases, 1200/1210/1220/1230 bank -- rather than SE's, with
// no product branch anywhere in the helpers themselves.
//
// No LibreOffice: this is the JS engine's own D-to-R loop, the same one
// diya-gl-edits-ltd.test.js runs.

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { loadDiyaGlData, diyaGlToScenario } from "../lib/diya-gl-loader.js";
import { calculateExpectedTax } from "../lib/tax/income-tax.js";
import { settlementSuggestions, applySettlement } from "../lib/book-checks.js";
import { addBankLine, addPurchaseLine, addSaleLine, changeLineAmount } from "../lib/diya-gl-edits.js";
import * as ltd from "../products/ltd.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..", "..");
const APP_DIR = resolve(__dirname, "..");

// The Precision Code full book, on the year and the rates calculator-ltd's
// own first fixture runs -- see diya-gl-edits-ltd.test.js for why the
// dates shift back a year to meet the March 2025 year end.
const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd", "full"), "-P1Y");
const taxData = parseTOML(readFileSync(resolve(APP_DIR, "data", "ltd-2024.toml"), "utf8"));
const VAT_RATE = taxData.vat.standard_rate;

function resultsFor(editedLines) {
  const scenario = diyaGlToScenario(book, editedLines, "ltd");
  return calculateFromDiyaGl(book, editedLines, "ltd", taxData, scenario);
}

function checksFor(editedLines) {
  const scenario = diyaGlToScenario(book, editedLines, "ltd");
  const merged = { ...scenario, ...scenario.expected };
  const results = calculateFromDiyaGl(book, editedLines, "ltd", taxData, scenario);
  const yearEnd = new Date(book.documentInfo.periodCoveredEnd).toISOString().slice(0, 10);
  return ltd.checkCompliance({ ...results }, merged, taxData, calculateExpectedTax, yearEnd);
}

function failingCheckNames(checks) {
  return checks.filter((check) => !check.pass).map((check) => check.name);
}

function suggestionIds(currentLines) {
  return settlementSuggestions({ book, lines: currentLines }).map((suggestion) => suggestion.id);
}

// The VAT a gross figure carries at the book's own standard rate, the same
// arithmetic calculators/ltd.js's sheetVat() applies to every sales and
// purchases line.
function vatOf(gross) {
  return (gross * VAT_RATE) / (1 + VAT_RATE);
}

function netOf(gross) {
  return gross - vatOf(gross);
}

const base = resultsFor(lines);

// Acme Builders, a customer and a supplier with one invoice each way, both
// paid in full: money that moves under its name after that has no invoice.
const trade = { documentType: "invoice", detailComment: "Acme Builders", taxCode: "S", taxRate: VAT_RATE };
const banked = {
  "sourceJournalID": "bank",
  "accountMainID": "current-account",
  "documentType": "bank-statement",
  "detailComment": "Acme Builders",
  "taxCode": "OS",
  "taxRate": 0,
  "diya-gl:bankAccountID": "current-account",
};
const receiptLine = { ...banked, "debitCreditCode": "D", "diya-gl:bankCode": "DR" };
const paymentLine = { ...banked, "debitCreditCode": "C", "diya-gl:bankCode": "CR" };

const paidUp = [
  (all) =>
    addSaleLine(book, all, {
      line: {
        ...trade,
        entryNumber: "TEST-SALE-0",
        sourceJournalID: "sales",
        accountMainID: "sales-product-a",
        postingDate: "2024-04-08",
        amount: 600,
      },
    }),
  (all) => addBankLine(book, all, { line: { ...receiptLine, entryNumber: "TEST-RECEIPT-0", postingDate: "2024-04-09", amount: 600 } }),
  (all) =>
    addPurchaseLine(book, all, {
      line: {
        ...trade,
        entryNumber: "TEST-PURCHASE-0",
        sourceJournalID: "purchases",
        accountMainID: "stock-and-materials",
        postingDate: "2024-04-08",
        amount: 600,
      },
    }),
  (all) => addBankLine(book, all, { line: { ...paymentLine, entryNumber: "TEST-PAYMENT-0", postingDate: "2024-04-09", amount: 600 } }),
].reduce((all, step) => step(all), lines);

const withReceipt = addBankLine(book, paidUp, {
  line: { ...receiptLine, entryNumber: "TEST-RECEIPT-1", postingDate: "2024-04-10", amount: 7200 },
});
// The opening balance sheet owes suppliers 2,400 and the creditors list names
// 2,220 of it. The rest is owed to a supplier the book does not name, so a
// payment nothing else explains is taken to pay it first.
const OPENING_CREDITORS_UNLISTED = 180;

const withPayment = addBankLine(book, paidUp, {
  line: { ...paymentLine, entryNumber: "TEST-PAYMENT-1", postingDate: "2024-04-10", amount: 2200 },
});

describe("the settlements of the Precision Code Ltd book", () => {
  it("offers no new sale and no new purchase, and leaves the closing debtors the book lists unpaid", () => {
    const suggestions = settlementSuggestions({ book, lines });
    expect(suggestions.filter((suggestion) => /^(sale|purchase)-from-/.test(suggestion.kind))).toEqual([]);

    const unpaid = suggestions
      .filter((suggestion) => suggestion.kind === "receipt-for-sale")
      .map(({ changes: [change] }) => [change.counterparty, change.amount]);
    const closing = book.debtors.filter((entry) => entry.timing === "closing").map((entry) => [entry.counterparty, entry.amount]);
    expect(unpaid.sort()).toEqual(closing.sort());
  });

  it("takes Acme Corp's £7,200 on 10 April as the invoice it owed when the year began", () => {
    const opening = book.debtors.find((entry) => entry.timing === "opening" && entry.counterparty === "Acme Corp");
    const receipt = lines.find((line) => line.entryNumber === "TXN-0044");
    expect(receipt.amount).toBe(opening.amount);
    expect(suggestionIds(lines)).not.toContain("sale-from-receipt:TXN-0044");
  });

  it("pairs the credit card's £120 on 18 October with Premier Inn's invoice of that day", () => {
    const ids = suggestionIds(lines);
    expect(ids).not.toContain("purchase-from-payment:TXN-0407");
    expect(ids).not.toContain("payment-for-purchase:TXN-0405");
  });
});

// ============================== a receipt with no sale ==============================

describe("sale-from-receipt: a receipt from a customer that owes nothing", () => {
  const suggestion = settlementSuggestions({ book, lines: withReceipt }).find(
    (candidate) => candidate.id === "sale-from-receipt:TEST-RECEIPT-1",
  );

  it("is found, naming Ltd's own sales account rather than SE's", () => {
    expect(suggestion.changes[0]).toEqual({
      what: "sale",
      becomes: "Product A - Consultancy",
      amount: 7200,
      of: 7200,
      postingDate: "2024-04-10",
      counterparty: "Acme Builders",
    });
  });

  it("commits a sales line coded sales-product-a, carrying the book's own VAT treatment", () => {
    const settled = applySettlement({ book, lines: withReceipt }, suggestion.id);
    const added = settled[settled.length - 1];

    expect(added).toMatchObject({
      entryNumber: "SET-0001",
      sourceJournalID: "sales",
      accountMainID: "sales-product-a",
      amount: suggestion.changes[0].amount,
      taxCode: "S",
      taxRate: VAT_RATE,
    });
  });

  it("moves trade debtors and the output VAT return by the receipt's own amount", () => {
    const settled = applySettlement({ book, lines: withReceipt }, suggestion.id);
    const before = resultsFor(withReceipt);
    const after = resultsFor(settled);
    const amount = suggestion.changes[0].amount;

    expect(after.TrialBalance.EJ20).toBeCloseTo(before.TrialBalance.EJ20 + amount, 6);
    expect(after["Vatreturns.xlsx!VATQtr1"].G9).toBeCloseTo(before["Vatreturns.xlsx!VATQtr1"].G9 + vatOf(amount), 6);
    expect(after["Vatreturns.xlsx!VATQtr1"].G13).toBeCloseTo(before["Vatreturns.xlsx!VATQtr1"].G13 + vatOf(amount), 6);
    expect(after["Vatreturns.xlsx!VATQtr1"].G17).toBeCloseTo(before["Vatreturns.xlsx!VATQtr1"].G17 + vatOf(amount), 6);
    expect(after["Vatreturns.xlsx!VATQtr1"].G21).toBeCloseTo(before["Vatreturns.xlsx!VATQtr1"].G21 + netOf(amount), 6);
  });

  it("agrees the balance sheet with the closing-debtors listing again, which the receipt alone parted", () => {
    // The receipt takes 7,200 off trade debtors that no invoice put there;
    // the sale puts it back.
    expect(failingCheckNames(checksFor(withReceipt))).toContain("Published balance sheet: trade debtors = closing debtors");
    const settled = applySettlement({ book, lines: withReceipt }, suggestion.id);
    expect(failingCheckNames(checksFor(settled))).toEqual([]);
  });

  it("is settled by the new sale, and leaves a penny unpaid once the sale is a penny more", () => {
    const settled = applySettlement({ book, lines: withReceipt }, suggestion.id);
    const added = settled[settled.length - 1];
    const unpaid = (currentLines) =>
      settlementSuggestions({ book, lines: currentLines })
        .filter((item) => item.kind === "receipt-for-sale")
        .reduce((total, item) => total + item.changes[0].amount, 0);

    expect(suggestionIds(settled)).not.toContain("sale-from-receipt:TEST-RECEIPT-1");
    expect(unpaid(settled)).toBeCloseTo(unpaid(lines), 6);

    const shifted = changeLineAmount(book, settled, { entryNumber: added.entryNumber, newAmount: added.amount + 0.01 });
    expect(suggestionIds(shifted)).not.toContain("sale-from-receipt:TEST-RECEIPT-1");
    expect(unpaid(shifted)).toBeCloseTo(unpaid(lines) + 0.01, 6);
  });
});

// ============================== a payment with no purchase ==============================

describe("purchase-from-payment: a payment to a supplier that is owed nothing", () => {
  const suggestion = settlementSuggestions({ book, lines: withPayment }).find(
    (candidate) => candidate.id === "purchase-from-payment:TEST-PAYMENT-1",
  );

  it("is found, naming Ltd's own purchases account rather than SE's", () => {
    expect(suggestion.changes[0]).toEqual({
      what: "purchase",
      becomes: "Direct materials for resale",
      amount: 2200 - OPENING_CREDITORS_UNLISTED,
      of: 2200,
      postingDate: "2024-04-10",
      counterparty: "Acme Builders",
    });
  });

  it("commits a purchases line coded stock-and-materials, carrying the book's own VAT treatment", () => {
    const settled = applySettlement({ book, lines: withPayment }, suggestion.id);
    const added = settled[settled.length - 1];

    expect(added).toMatchObject({
      entryNumber: "SET-0001",
      sourceJournalID: "purchases",
      accountMainID: "stock-and-materials",
      amount: suggestion.changes[0].amount,
      taxCode: "S",
      taxRate: VAT_RATE,
    });
  });

  it("moves trade creditors and the input VAT return by the payment's own amount", () => {
    const settled = applySettlement({ book, lines: withPayment }, suggestion.id);
    const before = resultsFor(withPayment);
    const after = resultsFor(settled);
    const amount = suggestion.changes[0].amount;

    expect(after.TrialBalance.EJ28).toBeCloseTo(before.TrialBalance.EJ28 - amount, 6);
    expect(after["Vatreturns.xlsx!VATQtr1"].G15).toBeCloseTo(before["Vatreturns.xlsx!VATQtr1"].G15 + vatOf(amount), 6);
    expect(after["Vatreturns.xlsx!VATQtr1"].G17).toBeCloseTo(before["Vatreturns.xlsx!VATQtr1"].G17 - vatOf(amount), 6);
    expect(after["Vatreturns.xlsx!VATQtr1"].G23).toBeCloseTo(before["Vatreturns.xlsx!VATQtr1"].G23 + netOf(amount), 6);
  });

  it("keeps every compliance check green -- Ltd carries no closing-creditors listing check to part from the ledger", () => {
    const settled = applySettlement({ book, lines: withPayment }, suggestion.id);
    expect(failingCheckNames(checksFor(settled))).toEqual([]);
  });

  it("is settled by the new purchase, and leaves a penny unpaid once the purchase is a penny more", () => {
    const settled = applySettlement({ book, lines: withPayment }, suggestion.id);
    const added = settled[settled.length - 1];

    expect(suggestionIds(settled)).not.toContain("purchase-from-payment:TEST-PAYMENT-1");

    const shifted = changeLineAmount(book, settled, { entryNumber: added.entryNumber, newAmount: added.amount + 0.01 });
    expect(suggestionIds(shifted)).not.toContain("purchase-from-payment:TEST-PAYMENT-1");
  });
});

// ============================== a sale still unpaid ==============================

describe("receipt-for-sale: the invoice Acme Corp has paid in part", () => {
  const suggestion = settlementSuggestions({ book, lines }).find((candidate) => candidate.id === "receipt-for-sale:TXN-0679");

  it("is found, naming Ltd's own current account rather than SE's", () => {
    expect(suggestion.changes[0]).toEqual({
      what: "receipt",
      becomes: "Current account",
      amount: 6100,
      of: 25000,
      postingDate: "2025-03-15",
      counterparty: "Acme Corp",
    });
  });

  it("commits a bank receipt on current-account, coded DR", () => {
    const settled = applySettlement({ book, lines }, suggestion.id);
    const added = settled[settled.length - 1];

    expect(added).toMatchObject({
      "entryNumber": "SET-0001",
      "sourceJournalID": "bank",
      "debitCreditCode": "D",
      "diya-gl:bankCode": "DR",
      "diya-gl:bankAccountID": "current-account",
      "accountMainID": "current-account",
      "amount": suggestion.changes[0].amount,
    });
  });

  it("moves trade debtors down and the current account up by the part unpaid, reaching no VAT return", () => {
    const settled = applySettlement({ book, lines }, suggestion.id);
    const after = resultsFor(settled);
    const amount = suggestion.changes[0].amount;

    expect(after.TrialBalance.EJ20).toBeCloseTo(base.TrialBalance.EJ20 - amount, 6);
    expect(after.TrialBalance.EJ22).toBeCloseTo(base.TrialBalance.EJ22 + amount, 6);
    expect(after["Vatreturns.xlsx!VATQtr1"].G17).toBeCloseTo(base["Vatreturns.xlsx!VATQtr1"].G17, 6);
  });

  it("parts the balance sheet from the closing-debtors listing", () => {
    const settled = applySettlement({ book, lines }, suggestion.id);
    expect(failingCheckNames(checksFor(settled))).toEqual(["Published balance sheet: trade debtors = closing debtors"]);
  });

  it("takes the suggestion away, and leaves the book's other unpaid sale", () => {
    const settled = applySettlement({ book, lines }, suggestion.id);
    expect(suggestionIds(settled).filter((id) => /^(receipt-for-sale|sale-from-receipt):/.test(id))).toEqual(["receipt-for-sale:TXN-0693"]);
  });
});

// ============================== a purchase still unpaid ==============================

describe("payment-for-purchase: the electricity bill still unpaid", () => {
  const suggestion = settlementSuggestions({ book, lines }).find((candidate) => candidate.id === "payment-for-purchase:TXN-0696");

  it("is found, naming Ltd's own current account rather than SE's", () => {
    expect(suggestion.changes[0]).toEqual({
      what: "payment",
      becomes: "Current account",
      amount: 360,
      of: 360,
      postingDate: "2025-03-25",
      counterparty: "EnergySupply",
    });
  });

  it("commits a bank payment on current-account, coded CR", () => {
    const settled = applySettlement({ book, lines }, suggestion.id);
    const added = settled[settled.length - 1];

    expect(added).toMatchObject({
      "entryNumber": "SET-0001",
      "sourceJournalID": "bank",
      "debitCreditCode": "C",
      "diya-gl:bankCode": "CR",
      "diya-gl:bankAccountID": "current-account",
      "accountMainID": "current-account",
      "amount": suggestion.changes[0].amount,
    });
  });

  it("moves the current account down and trade creditors up by the purchase's own amount, reaching no VAT return", () => {
    const settled = applySettlement({ book, lines }, suggestion.id);
    const after = resultsFor(settled);
    const amount = suggestion.changes[0].amount;

    expect(after.TrialBalance.EJ22).toBeCloseTo(base.TrialBalance.EJ22 - amount, 6);
    expect(after.TrialBalance.EJ28).toBeCloseTo(base.TrialBalance.EJ28 + amount, 6);
    expect(after["Vatreturns.xlsx!VATQtr1"].G17).toBeCloseTo(base["Vatreturns.xlsx!VATQtr1"].G17, 6);
  });

  it("keeps every compliance check green", () => {
    const settled = applySettlement({ book, lines }, suggestion.id);
    expect(failingCheckNames(checksFor(settled))).toEqual([]);
  });

  it("takes the suggestion away, and offers no purchase for the new payment", () => {
    const settled = applySettlement({ book, lines }, suggestion.id);
    const added = settled[settled.length - 1];

    expect(suggestionIds(settled)).not.toContain("payment-for-purchase:TXN-0696");
    expect(suggestionIds(settled)).not.toContain("purchase-from-payment:" + added.entryNumber);
  });
});
