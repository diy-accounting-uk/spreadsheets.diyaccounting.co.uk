// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-audit.test.js — an edit stamps the lines it adds or changes with who
// entered them and when; a journal entry balances and carries its reason;
// and a reversal adds mirror lines that take every trial balance account and
// report figure back to its value before the reversed entry.

import { describe, it, expect } from "vitest";
import fc from "fast-check";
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
// other does not read as nothing in the other.
function expectSameFigures(actual, expected) {
  for (const key of new Set([...Object.keys(actual), ...Object.keys(expected)])) {
    const blank = (value) => (value === undefined || value === "" || value === 0 ? 0 : value);
    expect(blank(actual[key]), key).toEqual(blank(expected[key]));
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
    documentReference: "JNL-001",
    reason: "Accrue the year's accountancy fee",
    entryType: "adjusting",
    lines: [
      { entryNumber: "TXN-9101", postingDate: "2026-03-31", accountMainID: "5600", debitCreditCode: "D", amount: 1200 },
      { entryNumber: "TXN-9102", postingDate: "2026-03-31", accountMainID: "2100", debitCreditCode: "C", amount: 1200 },
    ],
  };

  it("appends a balanced entry, each line in the journal with the reason and the entry type", () => {
    const added = addJournalEntry(book, lines, entry).slice(lines.length);
    expect(added).toEqual(
      entry.lines.map((line) => ({
        ...line,
        sourceJournalID: "journal",
        documentType: "journal",
        documentReference: "JNL-001",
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
    const sale = lineOf((line) => line.sourceJournalID === "sales" && line.documentType === "invoice" && line.accountMainID !== "4005");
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
      { ...leg, entryNumber: "TXN-9201", accountMainID: "5600", debitCreditCode: "D" },
      { ...leg, entryNumber: "TXN-9202", accountMainID: "2100", debitCreditCode: "C" },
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

  it("refuses an opening line, a sale on 4005, a bank code the opposite block does not analyse, a payroll line, a reversal and a second reversal", () => {
    const opening = lineOf((line) => String(line.documentReference).startsWith("OB-"));
    expect(() => reverseEntry(book, lines, { entryNumber: opening.entryNumber, reason })).toThrow(/opening journal line/);
    const writtenOff = lineOf((line) => line.sourceJournalID === "sales" && line.accountMainID === "4005");
    expect(() => reverseEntry(book, lines, { entryNumber: writtenOff.entryNumber, reason })).toThrow(/4005/);
    const unanalysed = lineOf((line) => line.sourceJournalID === "bank" && !["DR", "CR", "BC"].includes(line["diya-gl:bankCode"]));
    expect(() => reverseEntry(book, lines, { entryNumber: unanalysed.entryNumber, reason })).toThrow(/only DR and CR/);
    const payroll = lineOf((line) => line.sourceJournalID === "payroll");
    expect(() => reverseEntry(book, lines, { entryNumber: payroll.entryNumber, reason })).toThrow(/payroll line has no opposite form/);
    const sale = lineOf((line) => line.sourceJournalID === "sales" && line.documentType === "invoice" && line.accountMainID !== "4005");
    const once = reverseEntry(book, lines, { entryNumber: sale.entryNumber, reason });
    expect(() => reverseEntry(book, once, { entryNumber: sale.entryNumber, reason })).toThrow(/already reversed/);
    expect(() => reverseEntry(book, once, { entryNumber: `${sale.entryNumber}-R1`, reason })).toThrow(/itself a reversal/);
  });

  it("refuses a purchase of a fixed asset, which the asset schedule capitalises", () => {
    const asset = {
      entryNumber: "TXN-9301",
      sourceJournalID: "purchases",
      postingDate: "2025-06-01",
      accountMainID: "5900",
      amount: 900,
      documentType: "invoice",
    };
    expect(() => reverseEntry(book, [...lines, asset], { entryNumber: "TXN-9301", reason })).toThrow(
      /5900 is a fixed asset the asset schedule capitalises/,
    );
  });

  it("refuses a reversal with no reason", () => {
    const sale = lineOf((line) => line.sourceJournalID === "sales");
    expect(() => reverseEntry(book, lines, { entryNumber: sale.entryNumber, reason: "" })).toThrow(/needs a reason/);
  });

  it("returns every trial balance account and report figure to its value before the entry, for any entry it does not refuse in any book the engine writes", async () => {
    await fc.assert(
      fc.asyncProperty(companyBookPlans, fc.nat(), async (plan, pick) => {
        for (const { book: written, lines: writtenLines } of await buildBooksFromPlan(plan)) {
          const candidates = [...new Set(writtenLines.map((line) => line.entryNumber))];
          if (candidates.length === 0) continue;
          const entryNumber = candidates[pick % candidates.length];
          let reversed;
          try {
            reversed = reverseEntry(written, writtenLines, { entryNumber, reason });
          } catch (refusal) {
            expect(refusal.message).toMatch(/refuses|no opposite form/);
            continue;
          }
          const without = writtenLines.filter((line) => line.entryNumber !== entryNumber);
          expect(balancesOf(written, reversed)).toEqual(balancesOf(written, without));
          expectSameFigures(figuresOf(written, reversed), figuresOf(written, without));
        }
      }),
      { numRuns: 25 },
    );
  }, 120000);
});
