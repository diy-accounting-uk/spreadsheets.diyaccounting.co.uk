// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// settlement-helpers.test.js -- the four settlement suggestions: a bank
// receipt that carries more than its customer owed, a bank payment that
// carries more than the supplier was owed, and a sale or a purchase still
// unpaid at the end. The rule is proved over every example book and over
// small crafted ones; each suggestion is then applied to the Self Employed
// BrickWork Pro book through a named edit, and the effect is read off the
// recalculated report rather than off the suggestion that asked for it.
//
// No LibreOffice: this is the JS engine's own D-to-R loop, the same one
// export.js --file runs.

import { describe, it, expect } from "vitest";
import { readdirSync, statSync } from "fs";
import { resolve, dirname, relative } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData, extractTaxDataFromBook } from "../lib/diya-gl-loader.js";
import { settlementSuggestions, applySettlement, runBookChecks } from "../lib/book-checks.js";
import { addBankLine, addPurchaseLine, addSaleLine, changeLineAmount } from "../lib/diya-gl-edits.js";
import { trialBalance } from "../lib/book-queries.js";
import { isStraddlingLine, signedAmount } from "../lib/scenario-extractor.js";
import { buildFileReportDocument } from "../bin/export.js";
import { productModule } from "../lib/products.js";
import { createMethods } from "../lib/mcp/server.js";
import { createSession, loadIntoSession } from "../lib/mcp/diya-gl-tools.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, "..", "..");
const SE = productModule("se");

const TURNOVER = "cell/Financialaccounts.xlsx!Profit & Loss Account!B9";
const MATERIALS = "cell/Financialaccounts.xlsx!Profit & Loss Account!B14";
const PROFIT_BEFORE_TAX = "cell/Financialaccounts.xlsx!Profit & Loss Account!B39";
const BANK_CLOSING = "cell/Bank.xlsx!Mar!A2";

function brickworkNonVat() {
  const { book, lines } = loadDiyaGlData(resolve(REPO_ROOT, "examples", "brickwork-pro", "se-nonvat"));
  return { book, lines, taxData: extractTaxDataFromBook(book, "se") };
}

function brickworkAcmePaidUp() {
  const { book, lines, taxData } = brickworkNonVat();
  return { book, lines: withAcmePaidUp(book, lines), taxData };
}

function reportOf(book, lines) {
  return buildFileReportDocument(book, lines, "se", SE);
}

function valueAt(document, key) {
  const entry = document.values.find((value) => value.key === key);
  if (!entry) throw new Error(`R carries no value for ${key}`);
  return Number(entry.value);
}

// Every key whose value the edit moved, and by how much.
function movementsBetween(before, after) {
  const was = new Map(before.values.map((value) => [value.key, value.value]));
  const moved = new Map();
  for (const value of after.values) {
    if (was.get(value.key) === value.value) continue;
    moved.set(value.key, Number(value.value) - Number(was.get(value.key)));
  }
  return moved;
}

function countByKind(suggestions) {
  const counts = {};
  for (const suggestion of suggestions) counts[suggestion.kind] = (counts[suggestion.kind] || 0) + 1;
  return counts;
}

function journalCount(lines, journal) {
  return lines.filter((line) => line.sourceJournalID === journal).length;
}

function verdictsOf(results) {
  return results.map((result) => [result.id, result.result]);
}

// Acme Builders is a customer that owes nothing: one invoice, paid in full.
// So is it a supplier the business owes nothing. Money that then moves
// under that name is money no invoice accounts for.
function withAcmePaidUp(book, lines) {
  const invoice = {
    postingDate: "2025-05-01",
    documentType: "invoice",
    detailComment: "Acme Builders",
    taxCode: "NA",
    taxRate: 0,
    amount: 300,
  };
  const steps = [
    (all) =>
      addSaleLine(book, all, {
        line: { ...invoice, entryNumber: "TEST-SALE-0", sourceJournalID: "sales", accountMainID: "sales-product-a" },
      }),
    (all) =>
      addBankLine(book, all, { line: unexplainedReceipt({ entryNumber: "TEST-RECEIPT-0", postingDate: "2025-05-20", amount: 300 }) }),
    (all) =>
      addPurchaseLine(book, all, {
        line: { ...invoice, entryNumber: "TEST-PURCHASE-0", sourceJournalID: "purchases", accountMainID: "stock-and-materials" },
      }),
    (all) =>
      addBankLine(book, all, { line: unexplainedPayment({ entryNumber: "TEST-PAYMENT-0", postingDate: "2025-05-20", amount: 300 }) }),
  ];
  return steps.reduce((all, step) => step(all), lines);
}

// A bank receipt from Acme Builders, which owes nothing.
function unexplainedReceipt(overrides = {}) {
  return {
    "entryNumber": "TEST-RECEIPT-1",
    "sourceJournalID": "bank",
    "postingDate": "2025-06-15",
    "accountMainID": "current-account",
    "amount": 480,
    "debitCreditCode": "D",
    "documentType": "bank-statement",
    "documentReference": "BNK-TEST-1",
    "detailComment": "Acme Builders",
    "lineItemComment": "Money in with no invoice behind it",
    "taxCode": "OS",
    "taxRate": 0,
    "diya-gl:bankCode": "DR",
    "diya-gl:bankAccountID": "current-account",
    ...overrides,
  };
}

function unexplainedPayment(overrides = {}) {
  return {
    "entryNumber": "TEST-PAYMENT-1",
    "sourceJournalID": "bank",
    "postingDate": "2025-06-16",
    "accountMainID": "current-account",
    "amount": 480,
    "debitCreditCode": "C",
    "documentType": "bank-statement",
    "documentReference": "BNK-TEST-2",
    "detailComment": "Acme Builders",
    "lineItemComment": "Money out with no invoice behind it",
    "taxCode": "OS",
    "taxRate": 0,
    "diya-gl:bankCode": "CR",
    "diya-gl:bankAccountID": "current-account",
    ...overrides,
  };
}

// ============================== every example book ==============================

const EXAMPLES_DIR = resolve(REPO_ROOT, "examples");

function bookDirs(dir) {
  const names = readdirSync(dir);
  const below = names.map((name) => resolve(dir, name)).filter((path) => statSync(path).isDirectory());
  return (names.includes("book.toml") ? [dir] : []).concat(below.flatMap(bookDirs));
}

const pence = (value) => Math.round(value * 100);
const sumPence = (items, amountOf) => items.reduce((total, item) => total + pence(amountOf(item)), 0);
const listed = (register, timing) =>
  sumPence(
    (register || []).filter((entry) => entry.timing === timing),
    (entry) => entry.amount,
  );

// What customers owe at the end by the book's own account of it: the
// opening debtors and the year's sales, less the tax contractors deducted
// and what the bank received.
function debtorsByControlAccount(book, lines) {
  const sales = lines.filter((line) => line.sourceJournalID === "sales" && !isStraddlingLine(line));
  const banked = lines.filter((line) => line.sourceJournalID === "bank" && line["diya-gl:bankCode"] === "DR");
  return (
    listed(book.debtors, "opening") +
    sumPence(sales, (line) => signedAmount(line) - (line["diya-gl:cisDeduction"] || 0)) -
    sumPence(banked, (line) => (line.debitCreditCode === "D" ? line.amount : -line.amount))
  );
}

const bankedExamples = bookDirs(EXAMPLES_DIR)
  .map((dir) => ({ name: relative(EXAMPLES_DIR, dir), ...loadDiyaGlData(dir) }))
  .filter(({ lines }) => lines.some((line) => line.sourceJournalID === "bank" && line["diya-gl:bankCode"] === "DR"));

describe("the example books, whose sales and purchases are all in the book", () => {
  it("covers the books that bank their receipts, sole traders and companies", () => {
    expect(bankedExamples.length).toBeGreaterThanOrEqual(16);
    expect(new Set(bankedExamples.map(({ book }) => book.entityInformation["diya-gl:product"]))).toEqual(
      new Set(["SelfEmployed", "Company"]),
    );
  });

  it.each(bankedExamples.map((example) => [example.name, example]))(
    "%s is offered no new sale and no new purchase",
    (_name, { book, lines }) => {
      // The premise: the closing debtors the book lists are the debtors its
      // entries leave, so no receipt is without its sale.
      expect(debtorsByControlAccount(book, lines)).toBe(listed(book.debtors, "closing"));
      if (book.entityInformation["diya-gl:product"] === "Company") {
        const row = trialBalance(book, lines).accounts.find((account) => account.account === "trade-debtors");
        expect(pence(row.debit - row.credit)).toBe(listed(book.debtors, "closing"));
      }

      const counts = countByKind(settlementSuggestions({ book, lines }));
      expect(counts["sale-from-receipt"]).toBeUndefined();
      expect(counts["purchase-from-payment"]).toBeUndefined();
    },
  );

  it.each(bankedExamples.map((example) => [example.name, example]))(
    "%s is left with the unpaid sales its closing debtors total",
    (_name, { book, lines }) => {
      const unpaid = settlementSuggestions({ book, lines }).filter((suggestion) => suggestion.kind === "receipt-for-sale");
      expect(sumPence(unpaid, (suggestion) => suggestion.changes[0].amount)).toBe(listed(book.debtors, "closing"));
    },
  );

  it("names BrickWork Pro's unpaid sales and purchases as the book's own closing lists do", () => {
    const { book, lines } = brickworkNonVat();
    const suggestions = settlementSuggestions({ book, lines });
    const unpaid = (kind) =>
      suggestions
        .filter((suggestion) => suggestion.kind === kind)
        .map(({ changes: [change] }) => [change.counterparty, change.amount])
        .sort();
    const closing = (register) =>
      register
        .filter((entry) => entry.timing === "closing")
        .map((entry) => [entry.counterparty, entry.amount])
        .sort();

    expect(unpaid("receipt-for-sale")).toEqual(closing(book.debtors));
    expect(unpaid("payment-for-purchase")).toEqual(closing(book.creditors));
  });
});

// ============================== what a receipt can pay ==============================

// A book with one bank account and nothing in it but what a case gives.
function smallBook({ debtors = [], creditors = [], openingBalances } = {}) {
  return {
    entityInformation: { "diya-gl:product": "SelfEmployed" },
    documentInfo: { periodCoveredStart: "2025-04-06", periodCoveredEnd: "2026-04-05" },
    accounts: {
      sales: { "sales-product-a": { accountMainDescription: "Sales" } },
      purchases: { "other-direct-costs": { accountMainDescription: "Other costs" } },
      bank: { "current-account": { accountMainDescription: "Current account" } },
    },
    debtors,
    creditors,
    ...(openingBalances ? { openingBalances } : {}),
  };
}

let nextEntry = 0;
function trade(journal, postingDate, detailComment, amount, overrides = {}) {
  nextEntry += 1;
  return {
    entryNumber: `T-${nextEntry}`,
    sourceJournalID: journal,
    postingDate,
    accountMainID: journal === "sales" ? "sales-product-a" : "other-direct-costs",
    amount,
    documentType: "invoice",
    detailComment,
    taxCode: "OS",
    taxRate: 0,
    ...overrides,
  };
}
const receipt = (postingDate, detailComment, amount, overrides) =>
  unexplainedReceipt({ entryNumber: `R-${(nextEntry += 1)}`, postingDate, detailComment, amount, ...overrides });
const payment = (postingDate, detailComment, amount, overrides) =>
  unexplainedPayment({ entryNumber: `P-${(nextEntry += 1)}`, postingDate, detailComment, amount, ...overrides });

const offers = (book, lines) =>
  settlementSuggestions({ book, lines }).map(({ kind, changes: [change] }) => [kind, change.counterparty, change.amount]);

describe("what a receipt can pay before it needs a sale", () => {
  it("pays two invoices of one customer", () => {
    const lines = [
      trade("sales", "2025-05-01", "Hill", 700),
      trade("sales", "2025-05-08", "Hill", 500),
      receipt("2025-05-20", "Hill", 1200),
    ];
    expect(offers(smallBook(), lines)).toEqual([]);
  });

  it("pays part of an invoice, which stays unpaid by the rest", () => {
    const lines = [trade("sales", "2025-05-01", "Hill", 700), receipt("2025-05-20", "Hill", 200)];
    expect(offers(smallBook(), lines)).toEqual([["receipt-for-sale", "Hill", 500]]);
  });

  it("pays what the customer owed before the year began", () => {
    const book = smallBook({ debtors: [{ counterparty: "Hill", amount: 350, timing: "opening" }] });
    expect(offers(book, [receipt("2025-04-20", "Hill", 350)])).toEqual([]);
    expect(offers(book, [receipt("2025-04-20", "Hill", 400)])).toEqual([["sale-from-receipt", "Hill", 50]]);
  });

  it("pays an opening balance the book gives as one figure and lists by nobody", () => {
    const book = smallBook({ openingBalances: { tradeDebtors: 900 } });
    expect(offers(book, [receipt("2025-04-20", "Hill", 900)])).toEqual([]);
    expect(offers(book, [receipt("2025-04-20", "Hill", 1000)])).toEqual([["sale-from-receipt", "Hill", 100]]);
  });

  it("offers a sale for the part over, when the customer owed less", () => {
    const lines = [trade("sales", "2025-05-01", "Hill", 700), receipt("2025-05-20", "Hill", 1000)];
    const [suggestion] = settlementSuggestions({ book: smallBook(), lines });
    expect(suggestion).toMatchObject({ kind: "sale-from-receipt", changes: [{ amount: 300, of: 1000 }] });
  });

  it("does not let one customer's debt explain another customer's money", () => {
    const lines = [
      trade("sales", "2025-05-01", "Hill", 700),
      trade("sales", "2025-05-01", "Dale", 60),
      receipt("2025-05-02", "Dale", 60),
      receipt("2025-05-20", "Dale", 400),
    ];
    expect(offers(smallBook(), lines)).toEqual([
      ["sale-from-receipt", "Dale", 400],
      ["receipt-for-sale", "Hill", 700],
    ]);
  });

  it("sets a receipt that names no customer against what everybody owed", () => {
    const lines = [
      trade("sales", "2025-05-01", "Hill", 700),
      trade("sales", "2025-05-02", "Dale", 300),
      receipt("2025-05-20", "Various customers", 1100),
    ];
    expect(offers(smallBook(), lines)).toEqual([["sale-from-receipt", "Various customers", 100]]);
  });

  it("offers a sale for one receipt from a name the book does not know, whoever is invoiced later", () => {
    const lines = [receipt("2025-05-20", "Glen", 480), trade("sales", "2025-05-22", "Hill", 900)];
    expect(offers(smallBook(), lines)).toEqual([
      ["sale-from-receipt", "Glen", 480],
      ["receipt-for-sale", "Hill", 900],
    ]);
  });

  it("holds a month's batch banked before the month ends against the month's last sales", () => {
    const lines = [
      trade("sales", "2025-05-10", "Shop takings", 800),
      receipt("2025-05-28", "Customers", 1000),
      trade("sales", "2025-05-31", "Shop takings", 200),
      trade("sales", "2025-06-10", "Shop takings", 900),
      receipt("2025-06-28", "Customers", 800),
    ];
    expect(offers(smallBook(), lines)).toEqual([["receipt-for-sale", "Shop takings", 100]]);
  });

  it("pays the nearest of several equal invoices, so the one still unpaid is the one nobody paid", () => {
    const lines = [
      trade("sales", "2025-05-01", "Hill", 300),
      trade("sales", "2025-06-01", "Hill", 300),
      trade("sales", "2025-07-01", "Hill", 300),
      receipt("2025-05-03", "Hill", 300),
      receipt("2025-07-03", "Hill", 300),
    ];
    const suggestions = settlementSuggestions({ book: smallBook(), lines });
    expect(suggestions.map((suggestion) => [suggestion.kind, suggestion.changes[0].postingDate])).toEqual([
      ["receipt-for-sale", "2025-06-01"],
    ]);
  });

  it("holds a deposit against the same customer's later invoice", () => {
    const lines = [receipt("2025-05-20", "Hill", 250), trade("sales", "2025-06-20", "Hill", 1000), receipt("2025-07-01", "Hill", 750)];
    expect(offers(smallBook(), lines)).toEqual([]);
  });

  it("takes a credit note off what the customer owes, and puts a refund back", () => {
    const credited = [
      trade("sales", "2025-05-01", "Hill", 700),
      trade("sales", "2025-05-10", "Hill", 100, { documentType: "credit-note" }),
      receipt("2025-05-20", "Hill", 700),
    ];
    expect(offers(smallBook(), credited.slice(0, 1).concat(credited.slice(2)))).toEqual([]);
    expect(offers(smallBook(), credited.slice(0, 2).concat(receipt("2025-05-20", "Hill", 650)))).toEqual([
      ["sale-from-receipt", "Hill", 50],
    ]);
    const refund = receipt("2025-05-25", "Hill", 100, { debitCreditCode: "C" });
    expect(offers(smallBook(), credited.concat(refund))).toEqual([]);
  });

  it("asks for no more of an invoice than the contractor pays after deducting tax", () => {
    const lines = [trade("sales", "2025-05-01", "Hill", 1000, { "diya-gl:cisDeduction": 200 }), receipt("2025-05-20", "Hill", 800)];
    expect(offers(smallBook(), lines)).toEqual([]);
  });

  it("leaves a proposed bank line out until somebody accepts it", () => {
    expect(offers(smallBook(), [receipt("2025-05-20", "Hill", 480, { postingStatus: "proposed" })])).toEqual([]);
  });

  it("runs the same way over payments and purchases", () => {
    const book = smallBook({ creditors: [{ counterparty: "Quarry", amount: 90, timing: "opening" }] });
    const lines = [
      trade("purchases", "2025-05-01", "Quarry", 700),
      trade("purchases", "2025-05-08", "Quarry", 500),
      payment("2025-05-20", "Quarry", 1290),
    ];
    expect(offers(book, lines)).toEqual([]);
    expect(offers(book, lines.concat(payment("2025-06-20", "Quarry", 75)))).toEqual([["purchase-from-payment", "Quarry", 75]]);
  });
});

describe("applying a suggestion for part of a receipt", () => {
  it("adds a sale of the part over, once, whoever the receipt names", () => {
    for (const payer of ["Hill", "Various customers"]) {
      const book = smallBook();
      const lines = [
        trade("sales", "2025-05-01", "Hill", 700),
        receipt("2025-05-20", payer, 1000),
        trade("sales", "2025-06-01", "Dale", 500),
        receipt("2025-06-20", payer === "Hill" ? "Dale" : payer, 500),
      ];
      const [suggestion] = settlementSuggestions({ book, lines });
      expect(suggestion.changes[0].amount, payer).toBe(300);
      const settled = applySettlement({ book, lines }, suggestion.id);
      expect(settled.at(-1)).toMatchObject({ sourceJournalID: "sales", amount: 300, detailComment: payer });
      expect(offers(book, settled), payer).toEqual([]);
    }
  });
});

describe("applying each suggestion an example book makes", () => {
  it.each(bankedExamples.map((example) => [example.name, example]))(
    "%s: takes that suggestion away and asks for nothing new",
    (_name, { book, lines }) => {
      const before = settlementSuggestions({ book, lines });
      const total = (kind, suggestions) =>
        sumPence(
          suggestions.filter((suggestion) => suggestion.kind === kind),
          (suggestion) => suggestion.changes[0].amount,
        );
      for (const suggestion of before.slice(0, 4).concat(before.slice(-4))) {
        const after = settlementSuggestions({ book, lines: applySettlement({ book, lines }, suggestion.id) });
        expect(after.map((other) => other.id)).not.toContain(suggestion.id);
        expect(total(suggestion.kind, after)).toBe(total(suggestion.kind, before) - pence(suggestion.changes[0].amount));
        expect(after.filter((other) => /^(sale|purchase)-from-/.test(other.kind))).toEqual([]);
      }
    },
  );
});

describe("the ids and the accounts", () => {
  it("gives every suggestion an id its own kind and entry number make stable", () => {
    const { book, lines } = brickworkNonVat();
    const suggestions = settlementSuggestions({ book, lines });

    for (const suggestion of suggestions) {
      expect(suggestion.id).toBe(`${suggestion.kind}:${suggestion.entryNumber}`);
      expect(suggestion.changes).toHaveLength(1);
    }
    expect(new Set(suggestions.map((suggestion) => suggestion.id)).size).toBe(suggestions.length);
  });

  it("lists each kind in date order, whatever order the lines came in", () => {
    const lines = [receipt("2025-07-01", "Glen", 20), receipt("2025-05-01", "Moor", 10), receipt("2025-06-01", "Fell", 30)];
    expect(offers(smallBook(), lines).map(([, payer]) => payer)).toEqual(["Moor", "Fell", "Glen"]);
  });

  it("offers a book with no bank account in its chart nothing to bank through", () => {
    const { book, lines } = loadDiyaGlData(resolve(REPO_ROOT, "examples", "brickwork-pro", "bst-nonvat"));

    expect(settlementSuggestions({ book, lines })).toEqual([]);
  });
});

// ============================== a receipt with no sale ==============================

describe("making a sale from a receipt", () => {
  it("suggests exactly one sale, naming the receipt that has none", () => {
    const { book, lines } = brickworkAcmePaidUp();
    const before = settlementSuggestions({ book, lines });
    const withReceipt = addBankLine(book, lines, { line: unexplainedReceipt() });

    const after = settlementSuggestions({ book, lines: withReceipt });
    const added = after.filter((suggestion) => !before.some((existing) => existing.id === suggestion.id));

    expect(added).toHaveLength(1);
    expect(added[0]).toEqual({
      id: "sale-from-receipt:TEST-RECEIPT-1",
      kind: "sale-from-receipt",
      entryNumber: "TEST-RECEIPT-1",
      title: "Create a sale",
      actionLabel: "Add the sale",
      changes: [
        {
          what: "sale",
          becomes: "Building work",
          amount: 480,
          of: 480,
          postingDate: "2025-06-15",
          counterparty: "Acme Builders",
        },
      ],
    });
  });

  it("applying it adds one sales line, takes the suggestion away, and leaves every book check where it was", () => {
    const { book, lines, taxData } = brickworkAcmePaidUp();
    const withReceipt = addBankLine(book, lines, { line: unexplainedReceipt() });
    const wereFailing = verdictsOf(runBookChecks({ book, lines: withReceipt, taxData }).results);

    const settled = applySettlement({ book, lines: withReceipt }, "sale-from-receipt:TEST-RECEIPT-1");

    expect(settled).toHaveLength(withReceipt.length + 1);
    expect(journalCount(settled, "sales")).toBe(journalCount(withReceipt, "sales") + 1);
    expect(settled[settled.length - 1]).toMatchObject({
      entryNumber: "SET-0001",
      sourceJournalID: "sales",
      postingDate: "2025-06-15",
      accountMainID: "sales-product-a",
      amount: 480,
      detailComment: "Acme Builders",
      taxCode: "NA",
      taxRate: 0,
    });

    const stillSuggested = settlementSuggestions({ book, lines: settled }).map((suggestion) => suggestion.id);
    expect(stillSuggested).not.toContain("sale-from-receipt:TEST-RECEIPT-1");
    expect(stillSuggested).not.toContain("receipt-for-sale:SET-0001");
    expect(verdictsOf(runBookChecks({ book, lines: settled, taxData }).results)).toEqual(wereFailing);
  });

  it("offers only the penny over once the receipt is a penny more than the sale", () => {
    const { book, lines } = brickworkAcmePaidUp();
    const withReceipt = addBankLine(book, lines, { line: unexplainedReceipt() });
    const settled = applySettlement({ book, lines: withReceipt }, "sale-from-receipt:TEST-RECEIPT-1");

    const shifted = changeLineAmount(book, settled, { entryNumber: "TEST-RECEIPT-1", newAmount: 480.01 });

    const suggestions = settlementSuggestions({ book, lines: shifted });
    const again = suggestions.find((suggestion) => suggestion.id === "sale-from-receipt:TEST-RECEIPT-1");
    expect(again.changes[0]).toMatchObject({ amount: 0.01, of: 480.01 });
    expect(suggestions.map((suggestion) => suggestion.id)).not.toContain("receipt-for-sale:SET-0001");
  });

  it("moves turnover and profit by the receipt's amount and leaves the bank alone", () => {
    const { book, lines } = brickworkAcmePaidUp();
    const withReceipt = addBankLine(book, lines, { line: unexplainedReceipt() });
    const before = reportOf(book, withReceipt);

    const settled = applySettlement({ book, lines: withReceipt }, "sale-from-receipt:TEST-RECEIPT-1");
    const moved = movementsBetween(before, reportOf(book, settled));

    expect(moved.get(TURNOVER)).toBe(480);
    expect(moved.get(PROFIT_BEFORE_TAX)).toBe(480);
    expect(moved.has(BANK_CLOSING)).toBe(false);
  });
});

// ============================== a payment with no purchase ==============================

describe("making a purchase from a payment", () => {
  it("suggests exactly one purchase, naming the payment that has none", () => {
    const { book, lines } = brickworkAcmePaidUp();
    const before = settlementSuggestions({ book, lines });
    const withPayment = addBankLine(book, lines, { line: unexplainedPayment() });

    const after = settlementSuggestions({ book, lines: withPayment });
    const added = after.filter((suggestion) => !before.some((existing) => existing.id === suggestion.id));

    expect(added).toHaveLength(1);
    expect(added[0]).toEqual({
      id: "purchase-from-payment:TEST-PAYMENT-1",
      kind: "purchase-from-payment",
      entryNumber: "TEST-PAYMENT-1",
      title: "Create a purchase",
      actionLabel: "Add the purchase",
      changes: [
        {
          what: "purchase",
          becomes: "Building materials",
          amount: 480,
          of: 480,
          postingDate: "2025-06-16",
          counterparty: "Acme Builders",
        },
      ],
    });
  });

  it("applying it adds one purchases line and takes the suggestion away", () => {
    const { book, lines, taxData } = brickworkAcmePaidUp();
    const withPayment = addBankLine(book, lines, { line: unexplainedPayment() });
    const wereFailing = verdictsOf(runBookChecks({ book, lines: withPayment, taxData }).results);

    const settled = applySettlement({ book, lines: withPayment }, "purchase-from-payment:TEST-PAYMENT-1");

    expect(journalCount(settled, "purchases")).toBe(journalCount(withPayment, "purchases") + 1);
    expect(settled[settled.length - 1]).toMatchObject({
      entryNumber: "SET-0001",
      sourceJournalID: "purchases",
      accountMainID: "stock-and-materials",
      amount: 480,
      detailComment: "Acme Builders",
    });
    expect(settlementSuggestions({ book, lines: settled }).map((suggestion) => suggestion.id)).not.toContain(
      "purchase-from-payment:TEST-PAYMENT-1",
    );
    expect(verdictsOf(runBookChecks({ book, lines: settled, taxData }).results)).toEqual(wereFailing);
  });

  it("moves materials up and profit down by the payment's amount, leaving turnover alone", () => {
    const { book, lines } = brickworkAcmePaidUp();
    const withPayment = addBankLine(book, lines, { line: unexplainedPayment() });
    const before = reportOf(book, withPayment);

    const settled = applySettlement({ book, lines: withPayment }, "purchase-from-payment:TEST-PAYMENT-1");
    const moved = movementsBetween(before, reportOf(book, settled));

    expect(moved.get(MATERIALS)).toBe(480);
    expect(moved.get(PROFIT_BEFORE_TAX)).toBe(-480);
    expect(moved.has(TURNOVER)).toBe(false);
    expect(moved.has(BANK_CLOSING)).toBe(false);
  });
});

// ============================== the repost account follows the book's product ==============================

describe("the purchase-from-payment repost account on the SE advanced book", () => {
  function advancedBook() {
    const { book, lines } = loadDiyaGlData(resolve(REPO_ROOT, "examples", "precision-code-ltd", "advanced"));
    return { book, lines: withAcmePaidUp(book, lines) };
  }

  it("prefers other-direct-costs for a payment with no invoice behind it", () => {
    const { book, lines } = advancedBook();
    const withPayment = addBankLine(book, lines, {
      line: unexplainedPayment({ entryNumber: "TEST-PAYMENT-SE-1", amount: 333.03 }),
    });

    const suggestion = settlementSuggestions({ book, lines: withPayment }).find(
      (candidate) => candidate.id === "purchase-from-payment:TEST-PAYMENT-SE-1",
    );

    expect(suggestion.changes[0].becomes).toBe(book.accounts.purchases["other-direct-costs"].accountMainDescription);
  });

  it("falls back to the chart's first account once other-direct-costs is gone", () => {
    const { book, lines } = advancedBook();
    delete book.accounts.purchases["other-direct-costs"];
    const withPayment = addBankLine(book, lines, {
      line: unexplainedPayment({ entryNumber: "TEST-PAYMENT-SE-2", amount: 244.02 }),
    });

    const suggestion = settlementSuggestions({ book, lines: withPayment }).find(
      (candidate) => candidate.id === "purchase-from-payment:TEST-PAYMENT-SE-2",
    );

    expect(suggestion.changes[0].becomes).toBe(book.accounts.purchases["stock-and-materials"].accountMainDescription);
  });
});

// ============================== an invoice still unpaid ==============================

describe("recording the money that pays an unpaid invoice", () => {
  it("suggests the receipt for a sale, and banking it moves the closing balance and nothing on the profit and loss", () => {
    const { book, lines } = brickworkNonVat();
    const sale = lines.find((line) => line.entryNumber === "TXN-0157");
    const before = reportOf(book, lines);

    const suggestion = settlementSuggestions({ book, lines }).find((candidate) => candidate.id === "receipt-for-sale:TXN-0157");
    expect(suggestion.title).toBe("Record the receipt for this sale");
    expect(suggestion.changes[0]).toEqual({
      what: "receipt",
      becomes: "Current account",
      amount: sale.amount,
      of: sale.amount,
      postingDate: sale.postingDate,
      counterparty: sale.detailComment,
    });

    const settled = applySettlement({ book, lines }, suggestion.id);
    expect(settled[settled.length - 1]).toMatchObject({
      "sourceJournalID": "bank",
      "debitCreditCode": "D",
      "diya-gl:bankCode": "DR",
      "diya-gl:bankAccountID": "current-account",
      "amount": sale.amount,
      "postingDate": sale.postingDate,
    });

    const moved = movementsBetween(before, reportOf(book, settled));
    expect(moved.get(BANK_CLOSING)).toBeCloseTo(sale.amount, 6);
    expect([...moved.keys()].filter((key) => key.includes("Profit & Loss Account"))).toEqual([]);
  });

  it("suggests the payment for a purchase, and paying it takes the closing balance down", () => {
    const { book, lines } = brickworkNonVat();
    const purchase = lines.find((line) => line.entryNumber === "TXN-0155");
    const before = reportOf(book, lines);

    const suggestion = settlementSuggestions({ book, lines }).find((candidate) => candidate.id === "payment-for-purchase:TXN-0155");
    expect(suggestion.title).toBe("Record the payment for this purchase");
    expect(suggestion.changes[0].what).toBe("payment");

    const settled = applySettlement({ book, lines }, suggestion.id);
    expect(settled[settled.length - 1]).toMatchObject({
      "sourceJournalID": "bank",
      "debitCreditCode": "C",
      "diya-gl:bankCode": "CR",
      "amount": purchase.amount,
    });

    const moved = movementsBetween(before, reportOf(book, settled));
    expect(moved.get(BANK_CLOSING)).toBeCloseTo(-purchase.amount, 6);
    expect([...moved.keys()].filter((key) => key.includes("Profit & Loss Account"))).toEqual([]);
  });

  it("numbers a second settlement one past the first", () => {
    const { book, lines } = brickworkNonVat();
    const once = applySettlement({ book, lines }, "receipt-for-sale:TXN-0157");
    const twice = applySettlement({ book, lines: once }, "payment-for-purchase:TXN-0155");

    expect(once[once.length - 1].entryNumber).toBe("SET-0001");
    expect(twice[twice.length - 1].entryNumber).toBe("SET-0002");
  });

  it("refuses an id no suggestion carries", () => {
    const { book, lines } = brickworkNonVat();

    expect(() => applySettlement({ book, lines }, "receipt-for-sale:NOPE")).toThrow('No settlement called "receipt-for-sale:NOPE"');
  });
});

// ============================== addBankLine's own guards ==============================

describe("addBankLine", () => {
  it("names the field that fails", () => {
    const { book, lines } = brickworkNonVat();

    expect(() => addBankLine(book, lines, { line: unexplainedReceipt({ sourceJournalID: "purchases" }) })).toThrow(
      'addBankLine expects a line with sourceJournalID "bank", got "purchases"',
    );
    expect(() => addBankLine(book, lines, { line: unexplainedReceipt({ debitCreditCode: undefined }) })).toThrow(
      'addBankLine expects debitCreditCode "D" or "C", got "undefined"',
    );
    expect(() => addBankLine(book, lines, { line: unexplainedReceipt({ "diya-gl:bankAccountID": "cash-account" }) })).toThrow(
      'addBankLine expects a diya-gl:bankAccountID declared in the book\'s own chart, got "cash-account"',
    );
    expect(() => addBankLine(book, lines, { line: unexplainedReceipt({ "diya-gl:bankCode": "" }) })).toThrow(
      "addBankLine expects a diya-gl:bankCode naming the column the entry is analysed under",
    );
    expect(() => addBankLine(book, lines, { line: unexplainedReceipt({ amount: "480" }) })).toThrow(
      'addBankLine expects amount to be a number, got "480"',
    );
  });

  it("appends the line and leaves the book's own lines untouched", () => {
    const { book, lines } = brickworkNonVat();
    const withReceipt = addBankLine(book, lines, { line: unexplainedReceipt() });

    expect(withReceipt).toHaveLength(lines.length + 1);
    expect(withReceipt.slice(0, lines.length)).toEqual(lines);
  });
});

// ============================== through the MCP tool layer ==============================

function toolLayer(book, lines) {
  const session = createSession();
  loadIntoSession(session, book, lines);
  const methods = createMethods(session);
  return async function call(name, args) {
    const response = await methods["tools/call"]({ name, arguments: args });
    return response.structuredContent;
  };
}

describe("edit_lines carrying addBankLine", () => {
  it("is among the edits the tool declares, beside the six it joined", async () => {
    const { book, lines } = brickworkNonVat();
    const session = createSession();
    loadIntoSession(session, book, lines);
    const listed = await createMethods(session)["tools/list"]({});
    const editLines = listed.tools.find((tool) => tool.name === "edit_lines");

    expect(editLines.inputSchema.properties.edits.items.properties.edit.enum).toEqual(
      expect.arrayContaining([
        "addSaleLine",
        "addPurchaseLine",
        "addBankLine",
        "changeLineAmount",
        "removeLine",
        "changeLinePostingDate",
        "changeLineAccount",
      ]),
    );
  });

  it("banks 500 into the current account: the closing balance moves by 500 and the profit and loss does not", async () => {
    const { book, lines } = brickworkNonVat();
    const call = toolLayer(book, lines);

    const result = await call("edit_lines", {
      edits: [
        {
          edit: "addBankLine",
          params: { line: unexplainedReceipt({ entryNumber: "TEST-BANK-500", amount: 500 }) },
        },
      ],
    });

    const moved = result.movedFigures.find((entry) => entry.key === BANK_CLOSING);
    expect(moved.delta).toBe(500);
    expect(result.movedFigures.filter((entry) => entry.key.includes("Profit & Loss Account"))).toEqual([]);
    expect(valueAt(result.report, TURNOVER)).toBe(valueAt(reportOf(book, lines), TURNOVER));
  });

  it("refuses a bank account the book's chart does not declare, by name", async () => {
    const { book, lines } = brickworkNonVat();
    const call = toolLayer(book, lines);

    await expect(
      call("edit_lines", {
        edits: [{ edit: "addBankLine", params: { line: unexplainedReceipt({ "diya-gl:bankAccountID": "cash-account" }) } }],
      }),
    ).rejects.toThrow('addBankLine expects a diya-gl:bankAccountID declared in the book\'s own chart, got "cash-account"');
  });
});
