// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-audit.test.js — an edit stamps the lines it adds or changes with who
// entered them and when; a journal entry balances and carries its reason;
// and a reversal adds mirror lines that take every trial balance account and
// report figure back to its value before the reversed entry.

import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { addJournalEntry, reverseEntry, enteredEdit, changeLineAmount, addSaleLine } from "../lib/diya-gl-edits.js";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { trialBalance } from "../lib/book-queries.js";
import { buildFileReportDocument } from "../bin/export.js";
import { productModule } from "../lib/products.js";
import { buildBooksFromPlan, companyBookPlans } from "./support/book-generators.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd", "full"));
const lineOf = (predicate) => lines.find(predicate);

// Each account's net balance in pence, leaving out the accounts that net to
// nothing, so an account a reversal brings back to zero compares equal to
// one the entry never touched.
function balancesOf(someBook, someLines) {
  const balances = {};
  for (const row of trialBalance(someBook, someLines).accounts) {
    const pence = Math.round((row.debit - row.credit) * 100);
    if (pence !== 0) balances[row.account] = pence;
  }
  return balances;
}

// Each report figure, to the penny: the sheets sum in floating point, so the
// same figure reached by a different order of additions can differ in its
// sixteenth decimal place. A book check is not a figure, and some checks run
// only when the book has a line of their kind, so checks are left out.
// A figure the report writes as a number or as numeric text, in whole pence.
function toPence(value) {
  const number = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : NaN;
  return Number.isFinite(number) ? Math.round(number * 100) + 0 : value;
}

function figuresOf(someBook, someLines) {
  const figures = {};
  for (const entry of buildFileReportDocument(someBook, someLines, "ltd", productModule("ltd")).values) {
    if (entry.key.startsWith("check/")) continue;
    figures[entry.key] = toPence(entry.value);
  }
  return figures;
}

// The figures of two books side by side, a figure one book reports and the
// other does not read as nothing in the other. A tolerance in pence lets a
// numeric figure part by that much; every other figure is exact.
function expectSameFigures(actual, expected, tolerance = 0) {
  for (const key of new Set([...Object.keys(actual), ...Object.keys(expected)])) {
    const blank = (value) => (value === undefined || value === "" || value === 0 ? 0 : value);
    const [a, b] = [blank(actual[key]), blank(expected[key])];
    if (tolerance > 0 && typeof a === "number" && typeof b === "number") {
      expect(Math.abs(a - b), key).toBeLessThanOrEqual(tolerance);
    } else {
      expect(a, key).toEqual(b);
    }
  }
}

// The workbook takes VAT out of every sales and purchases gross at the
// standard rate, a sixth of it, whatever the line's own code.
const WORKBOOK_VAT_RATE = 0.2;

// A sales or purchases line whose VAT, at its own rate or at the workbook's,
// is a whole number of pence and exactly half a penny more. Its figure rounds
// to the penny either way the floating point sum lands: on its own it rounds
// up, and with an invoice and the credit note that cancels it added around it
// the sum can fall a hair short of the half and round down.
function splitsOnHalfPenny(line) {
  if (line.sourceJournalID !== "sales" && line.sourceJournalID !== "purchases") return false;
  const rates = [WORKBOOK_VAT_RATE, ...(line.taxRate > 0 ? [line.taxRate] : [])];
  return rates.some((rate) => {
    const vatInPence = (Math.round(line.amount * 100) * rate) / (1 + rate);
    return Math.abs(vatInPence - Math.floor(vatInPence) - 0.5) < 1e-9;
  });
}

// One penny where a line of the book splits its VAT on a half penny, and none
// otherwise.
function reversalTolerance(bookLines) {
  return bookLines.some(splitsOnHalfPenny) ? 1 : 0;
}

// The reversal property for one generated plan, one pick of entry and the reason given.
async function reversalRestores(plan, pick, reason) {
  for (const { book: written, lines: writtenLines } of await buildBooksFromPlan(plan)) {
    const candidates = [...new Set(writtenLines.map((line) => line.entryNumber))];
    if (candidates.length === 0) continue;
    const entryNumber = candidates[pick % candidates.length];
    let reversed;
    try {
      reversed = reverseEntry(written, writtenLines, { entryNumber, reason });
    } catch (refusal) {
      // A removed line is reversed, so the plan can hand back an entry already reversed.
      expect(refusal.message).toMatch(/refuses|no opposite form|already reversed/);
      continue;
    }
    const without = writtenLines.filter((line) => line.entryNumber !== entryNumber);
    expect(balancesOf(written, reversed)).toEqual(balancesOf(written, without));
    expectSameFigures(figuresOf(written, reversed), figuresOf(written, without), reversalTolerance(writtenLines));
  }
}

describe("enteredEdit", () => {
  const sale = lineOf((line) => line.sourceJournalID === "sales" && line.documentType === "invoice");

  it("stamps the line an edit changes with today and its author, and no other", () => {
    const edited = enteredEdit(
      changeLineAmount,
      book,
      lines,
      { entryNumber: sale.entryNumber, newAmount: 99 },
      { author: "Carol Smith", today: "2026-11-30" },
    );
    const changed = edited.filter((line) => line.enteredBy !== undefined);
    expect(changed).toEqual([{ ...sale, amount: 99, enteredDate: "2026-11-30", enteredBy: "Carol Smith" }]);
  });

  it("stamps the line an edit adds", () => {
    const added = { ...sale, entryNumber: "TXN-9001", amount: 10 };
    const edited = enteredEdit(addSaleLine, book, lines, { line: added }, { author: "books page", today: "2026-11-30" });
    expect(edited.at(-1)).toEqual({ ...added, enteredDate: "2026-11-30", enteredBy: "books page" });
    expect(edited.slice(0, -1)).toEqual(lines);
  });

  it("refuses an edit with no author", () => {
    expect(() => enteredEdit(changeLineAmount, book, lines, { entryNumber: sale.entryNumber, newAmount: 99 }, { author: " " })).toThrow(
      /author/,
    );
  });
});

describe("addJournalEntry", () => {
  const entry = {
    documentReference: "JNL-002",
    reason: "Accrue the year's accountancy fee",
    entryType: "adjusting",
    lines: [
      { entryNumber: "TXN-9101", postingDate: "2026-03-31", accountMainID: "travel-and-hotels", debitCreditCode: "D", amount: 1200 },
      { entryNumber: "TXN-9102", postingDate: "2026-03-31", accountMainID: "trade-creditors", debitCreditCode: "C", amount: 1200 },
    ],
  };

  it("appends a balanced entry, each line in the journal with the reason and the entry type", () => {
    const added = addJournalEntry(book, lines, entry).slice(lines.length);
    expect(added).toEqual(
      entry.lines.map((line) => ({
        ...line,
        sourceJournalID: "journal",
        documentType: "journal",
        documentReference: "JNL-002",
        detailComment: "Accrue the year's accountancy fee",
        entryType: "adjusting",
      })),
    );
  });

  it("refuses an entry whose debits and credits differ by a penny", () => {
    const unbalanced = { ...entry, lines: [entry.lines[0], { ...entry.lines[1], amount: 1199.99 }] };
    expect(() => addJournalEntry(book, lines, unbalanced)).toThrow(/does not balance: debits 1200, credits 1199.99/);
  });

  it("refuses an entry with no reason", () => {
    expect(() => addJournalEntry(book, lines, { ...entry, reason: "" })).toThrow(/needs a reason/);
  });

  it("refuses an entry type the format has no word for, an opening reference and an account the chart does not declare", () => {
    expect(() => addJournalEntry(book, lines, { ...entry, entryType: "correction" })).toThrow(/entryType/);
    expect(() => addJournalEntry(book, lines, { ...entry, documentReference: "OB-002" })).toThrow(/opening journal/);
    const undeclared = { ...entry, lines: [{ ...entry.lines[0], accountMainID: "9999" }, entry.lines[1]] };
    expect(() => addJournalEntry(book, lines, undeclared)).toThrow(/9999/);
  });
});

describe("reverseEntry", () => {
  const reason = "Entered twice";

  it("reverses a sale as a credit note linked to the sale, with the reason", () => {
    const sale = lineOf(
      (line) => line.sourceJournalID === "sales" && line.documentType === "invoice" && line.accountMainID !== "bad-debts-written-off",
    );
    const [mirror] = reverseEntry(book, lines, { entryNumber: sale.entryNumber, reason }).slice(lines.length);
    const { lineNumber: _dropped, ...rest } = sale;
    expect(mirror).toEqual({
      ...rest,
      "entryNumber": `${sale.entryNumber}-R1`,
      "documentType": "credit-note",
      "diya-gl:reversesEntry": sale.entryNumber,
      "detailComment": reason,
    });
  });

  it("reverses every leg of a journal entry and a bank receipt coded DR with the other debit or credit code", () => {
    const leg = { sourceJournalID: "journal", postingDate: "2026-03-31", amount: 50, documentReference: "JNL-9" };
    const journal = [
      { ...leg, entryNumber: "TXN-9201", accountMainID: "travel-and-hotels", debitCreditCode: "D" },
      { ...leg, entryNumber: "TXN-9202", accountMainID: "trade-creditors", debitCreditCode: "C" },
    ];
    const journalMirrors = reverseEntry(book, [...lines, ...journal], { entryNumber: "TXN-9201", reason }).slice(lines.length + 2);
    expect(journalMirrors.map((mirror) => [mirror.entryNumber, mirror.debitCreditCode, mirror["diya-gl:reversesEntry"]])).toEqual([
      ["TXN-9201-R1", "C", "TXN-9201"],
      ["TXN-9202-R1", "D", "TXN-9202"],
    ]);
    const receipt = lineOf((line) => line.sourceJournalID === "bank" && line["diya-gl:bankCode"] === "DR");
    const [bankMirror] = reverseEntry(book, lines, { entryNumber: receipt.entryNumber, reason }).slice(lines.length);
    expect(bankMirror.debitCreditCode).toBe(receipt.debitCreditCode === "D" ? "C" : "D");
  });

  it("refuses an opening line, a sale on bad-debts-written-off, a bank code the opposite block does not analyse, a payroll line, a reversal and a second reversal", () => {
    const opening = lineOf((line) => String(line.documentReference).startsWith("OB-"));
    expect(() => reverseEntry(book, lines, { entryNumber: opening.entryNumber, reason })).toThrow(/opening journal line/);
    const writtenOff = lineOf((line) => line.sourceJournalID === "sales" && line.accountMainID === "bad-debts-written-off");
    expect(() => reverseEntry(book, lines, { entryNumber: writtenOff.entryNumber, reason })).toThrow(
      /a sale on Bad debts written off is a debt written off/,
    );
    const unanalysed = lineOf((line) => line.sourceJournalID === "bank" && !["DR", "CR", "BC"].includes(line["diya-gl:bankCode"]));
    expect(() => reverseEntry(book, lines, { entryNumber: unanalysed.entryNumber, reason })).toThrow(/only DR and CR/);
    const payroll = lineOf((line) => line.sourceJournalID === "payroll");
    expect(() => reverseEntry(book, lines, { entryNumber: payroll.entryNumber, reason })).toThrow(/payroll line has no opposite form/);
    const sale = lineOf(
      (line) => line.sourceJournalID === "sales" && line.documentType === "invoice" && line.accountMainID !== "bad-debts-written-off",
    );
    const once = reverseEntry(book, lines, { entryNumber: sale.entryNumber, reason });
    expect(() => reverseEntry(book, once, { entryNumber: sale.entryNumber, reason })).toThrow(/already reversed/);
    expect(() => reverseEntry(book, once, { entryNumber: `${sale.entryNumber}-R1`, reason })).toThrow(/itself a reversal/);
  });

  it("refuses a purchase of a fixed asset, which the asset schedule capitalises", () => {
    const asset = {
      entryNumber: "TXN-9301",
      sourceJournalID: "purchases",
      postingDate: "2025-06-01",
      accountMainID: "fixed-asset-purchases",
      amount: 900,
      documentType: "invoice",
    };
    expect(() => reverseEntry(book, [...lines, asset], { entryNumber: "TXN-9301", reason })).toThrow(
      /a purchase on Fixed asset purchases is a fixed asset the asset schedule capitalises/,
    );
  });

  it("refuses a reversal with no reason", () => {
    const sale = lineOf((line) => line.sourceJournalID === "sales");
    expect(() => reverseEntry(book, lines, { entryNumber: sale.entryNumber, reason: "" })).toThrow(/needs a reason/);
  });

  it("returns every trial balance account and report figure to its value before the entry, for any entry it does not refuse in any book the engine writes", async () => {
    await fc.assert(
      fc.asyncProperty(companyBookPlans, fc.nat(), (plan, pick) => reversalRestores(plan, pick, reason)),
      { numRuns: 25 },
    );
  }, 120000);

  // A VAT-registered company book with two untaxed sales on one account, 0.01
  // and 610.19, the first changed to 113.67, and the other reversed: a sixth
  // of 113.67 is 18.945, so the sales category's netted VAT reads one penny
  // apart from the book with the reversed sale removed.
  it("returns each figure to within a penny when a sale's VAT splits on a half penny", async () => {
    await fc.assert(
      fc.asyncProperty(companyBookPlans, fc.nat(), (plan, pick) => reversalRestores(plan, pick, reason)),
      {
        numRuns: 1,
        seed: -467225192,
        path: "19:0:3:3:13:12:12:12:12:12:22:21:21:28:23:23:22:22:22:22:22:22:23:23:28:20:20:22:21:22:20:20:21:20:20:33:33:31:31:31:46:1:29:29:31:30:29:29:29:30:30",
        endOnFailure: true,
      },
    );
  }, 120000);

  // A company book with one 0.01 purchase that is then removed: removing a
  // posted line reverses its entry, so reversing that entry again is refused
  // as already reversed, and the property skips it.
  it("skips an entry that removing a line has already reversed", async () => {
    await fc.assert(
      fc.asyncProperty(companyBookPlans, fc.nat(), (plan, pick) => reversalRestores(plan, pick, reason)),
      {
        numRuns: 1,
        seed: 919011513,
        path: "11:0:0:0:3:2:2:2:2:5:5:5:5:5:8:10:10:10:10:10:10:10:7:7:7:1:3",
        endOnFailure: true,
      },
    );
  }, 120000);

  // A company book to 31 March 2022, not VAT registered, with purchases of
  // 2,089.95 and 1,824.95 on one day, the first reversed and then the second:
  // the profit is nothing, and the four amounts sum to 2.3e-13, which must not
  // read as a profit in the deferred tax rate (CorporationTax!K42).
  it("returns the deferred tax rate when the reversal leaves a year with no profit", async () => {
    await fc.assert(
      fc.asyncProperty(companyBookPlans, fc.nat(), (plan, pick) => reversalRestores(plan, pick, reason)),
      {
        numRuns: 1,
        seed: -167943260,
        path: "7:0:10:7:7:8:7:7:7:7:0:17:17:15:15:16:16:18:19:9:14:7:6:7:6:10:6:7:12:6:8:6:7:7:6:15:23:23:22:22:22:22:24:24:25:28:28:28:28:36:28:34:31:28:28",
        endOnFailure: true,
      },
    );
  }, 120000);

  it("allows the penny only for a VAT split on a half penny, and never two pence", () => {
    expect(splitsOnHalfPenny({ sourceJournalID: "sales", amount: 113.67, taxRate: 0 })).toBe(true);
    expect(splitsOnHalfPenny({ sourceJournalID: "sales", amount: 113.68, taxRate: 0 })).toBe(false);
    expect(splitsOnHalfPenny({ sourceJournalID: "purchases", amount: 0.03, taxRate: 0.2 })).toBe(true);
    expect(splitsOnHalfPenny({ sourceJournalID: "purchases", amount: 0.22, taxRate: 0.05 })).toBe(false);
    expect(
      reversalTolerance([
        { sourceJournalID: "sales", amount: 120, taxRate: 0.2 },
        { sourceJournalID: "bank", amount: 0.03 },
      ]),
    ).toBe(0);
    expect(() => expectSameFigures({ "section/vat": 1894 }, { "section/vat": 1895 }, 0)).toThrow();
    expect(() => expectSameFigures({ "section/vat": 1894 }, { "section/vat": 1895 }, 1)).not.toThrow();
    expect(() => expectSameFigures({ "section/vat": 1893 }, { "section/vat": 1895 }, 1)).toThrow();
    expect(() => expectSameFigures({ "section/name": "A" }, { "section/name": "B" }, 1)).toThrow();
  });
});
