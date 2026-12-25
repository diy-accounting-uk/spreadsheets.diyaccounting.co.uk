// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-owed.test.js — who owes the business and what it owes, with due
// dates. Precision Code Ltd's book, as diya-gl/5: TechStart Ltd's invoice
// INV-1101 (TXN-0053, £2,400.00 on 18 April 2025) is open until a confirmed
// bank match settles it, due 30 days after it unless the line or the book's
// payment terms say otherwise.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { migrateToV5 } from "../lib/diya-gl-v5.js";
import { validateLines } from "../lib/diya-gl-schema.js";
import { setMatch, setLineDueDate, setPaymentTerms } from "../lib/diya-gl-edits.js";
import { whoOwesYou, whatYouOwe, dueDateOf } from "../lib/diya-gl-owed.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const ltd = migrateToV5(...Object.values(loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd", "full"))));
const bst = migrateToV5(...Object.values(loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd", "bst"))));

const INVOICE = "TXN-0053";
const RECEIPT = "TXN-0064";
const itemOf = (list, entryNumber) => list.items.find((item) => item.entryNumber === entryNumber);

describe("who owes a Company", () => {
  it("lists a sale with its due date 30 days on, what is open and the days overdue", () => {
    const owed = whoOwesYou(ltd.book, ltd.lines, { asOf: "2025-06-01" });
    expect(itemOf(owed, INVOICE)).toEqual({
      entryNumber: INVOICE,
      postingDate: "2025-04-18",
      dueDate: "2025-05-18",
      name: "TechStart Ltd",
      reference: "INV-1101",
      amount: 2400,
      open: 2400,
      daysOverdue: 14,
    });
  });

  it("leaves out a sale a confirmed bank match settles, and keeps one a suggested match names", () => {
    const entries = [{ entryNumber: INVOICE, amount: 2400 }];
    const suggested = setMatch(ltd.book, ltd.lines, { entryNumber: RECEIPT, entries, state: "suggested" });
    const confirmed = setMatch(ltd.book, ltd.lines, { entryNumber: RECEIPT, entries, state: "confirmed" });
    expect(itemOf(whoOwesYou(ltd.book, suggested, { asOf: "2025-06-01" }), INVOICE)).toBeDefined();
    expect(itemOf(whoOwesYou(ltd.book, confirmed, { asOf: "2025-06-01" }), INVOICE)).toBeUndefined();
  });

  it("keeps a sale open at a day before the bank line that settles it", () => {
    const entries = [{ entryNumber: INVOICE, amount: 2400 }];
    const confirmed = setMatch(ltd.book, ltd.lines, { entryNumber: RECEIPT, entries, state: "confirmed" });
    expect(itemOf(whoOwesYou(ltd.book, confirmed, { asOf: "2025-04-24" }), INVOICE)).toMatchObject({ open: 2400 });
    expect(itemOf(whoOwesYou(ltd.book, confirmed, { asOf: "2025-04-25" }), INVOICE)).toBeUndefined();
  });

  it("leaves out a sale dated after the day the list is drawn up at", () => {
    expect(itemOf(whoOwesYou(ltd.book, ltd.lines, { asOf: "2025-04-17" }), INVOICE)).toBeUndefined();
  });

  it("puts the soonest due first and totals what is open and overdue", () => {
    const owed = whoOwesYou(ltd.book, ltd.lines, { asOf: "2025-06-01" });
    const dues = owed.items.map((item) => item.dueDate);
    expect([...dues].sort()).toEqual(dues);
    const total = (list) => Math.round(list.reduce((sum, item) => sum + item.open * 100, 0)) / 100;
    expect(owed.open).toBe(total(owed.items));
    expect(owed.overdue).toBe(total(owed.items.filter((item) => item.daysOverdue > 0)));
    expect(owed.overdue).toBeLessThan(owed.open);
  });

  it("takes a credit note off what the customer owes, never as overdue", () => {
    const owed = whoOwesYou(ltd.book, ltd.lines);
    expect(itemOf(owed, "TXN-0705")).toMatchObject({ name: "Zeta Corp", reference: "CN-1801", open: -360, daysOverdue: 0 });
    const withoutCreditNote = whoOwesYou(
      ltd.book,
      ltd.lines.filter((line) => line.entryNumber !== "TXN-0705"),
    );
    expect(Math.round((withoutCreditNote.open - owed.open) * 100)).toBe(36000);
    expect(owed.overdue).toBe(withoutCreditNote.overdue);
  });

  it("leaves out a credit note a confirmed refund to the customer settles", () => {
    const refund = {
      "entryNumber": "TXN-9950",
      "sourceJournalID": "bank",
      "postingDate": "2026-03-31",
      "accountMainID": "current-account",
      "debitCreditCode": "C",
      "amount": 360,
      "documentType": "bank-statement",
      "detailComment": "Zeta Corp",
      "taxCode": "OS",
      "taxRate": 0,
      "diya-gl:bankCode": "DR",
      "diya-gl:bankAccountID": "current-account",
    };
    const refunded = setMatch(ltd.book, [...ltd.lines, refund], {
      entryNumber: "TXN-9950",
      entries: [{ entryNumber: "TXN-0705", amount: 360 }],
      state: "confirmed",
    });
    const owed = whoOwesYou(ltd.book, ltd.lines);
    const after = whoOwesYou(ltd.book, refunded);
    expect(itemOf(after, "TXN-0705")).toBeUndefined();
    expect(Math.round((after.open - owed.open) * 100)).toBe(36000);
  });

  it("draws the list up at the period end when no day is given", () => {
    expect(whatYouOwe(ltd.book, ltd.lines).asOf).toBe("2026-03-31");
  });
});

describe("a due date", () => {
  it("is the line's own when it carries one", () => {
    const lines = setLineDueDate(ltd.book, ltd.lines, { entryNumber: INVOICE, dueDate: "2025-04-25" });
    expect(itemOf(whoOwesYou(ltd.book, lines, { asOf: "2025-06-01" }), INVOICE)).toMatchObject({ dueDate: "2025-04-25", daysOverdue: 37 });
    expect(validateLines(lines, ltd.book).errors).toEqual([]);
    const cleared = setLineDueDate(ltd.book, lines, { entryNumber: INVOICE, dueDate: null });
    expect(cleared.find((line) => line.entryNumber === INVOICE)["diya-gl:dueDate"]).toBeUndefined();
  });

  it("follows the book's payment terms otherwise", () => {
    const book = setPaymentTerms(ltd.book, ltd.lines, { salesDays: 14 });
    const invoice = ltd.lines.find((line) => line.entryNumber === INVOICE);
    expect(dueDateOf(book, invoice)).toBe("2025-05-02");
    const purchase = ltd.lines.find((line) => line.sourceJournalID === "purchases");
    expect(dueDateOf(book, purchase)).toBe(dueDateOf(ltd.book, purchase));
  });

  it("is refused before the day of the sale, by the edit and by the validator", () => {
    expect(() => setLineDueDate(ltd.book, ltd.lines, { entryNumber: INVOICE, dueDate: "2025-04-01" })).toThrow(
      /before its postingDate 2025-04-18/,
    );
    const marked = ltd.lines.map((line) => (line.entryNumber === INVOICE ? { ...line, "diya-gl:dueDate": "2025-04-01" } : line));
    expect(validateLines(marked, ltd.book).errors).toEqual([
      "line 61 (TXN-0053): diya-gl:dueDate 2025-04-01 is before its postingDate 2025-04-18",
    ]);
  });

  it("is refused on a line that is not a sale or purchase, by the edit and by the schema", () => {
    expect(() => setLineDueDate(ltd.book, ltd.lines, { entryNumber: RECEIPT, dueDate: "2025-05-01" })).toThrow(/only a sale or purchase/);
    const marked = ltd.lines.map((line) => (line.entryNumber === RECEIPT ? { ...line, "diya-gl:dueDate": "2025-05-01" } : line));
    expect(validateLines(marked, ltd.book).valid).toBe(false);
  });

  it("refuses payment terms that are not whole days", () => {
    expect(() => setPaymentTerms(ltd.book, ltd.lines, { salesDays: 7.5 })).toThrow(/whole number of days/);
  });
});

describe("who owes a sole trader", () => {
  it("lists only the sales carrying a due date, since the others were recorded as banked", () => {
    expect(whoOwesYou(bst.book, bst.lines).items).toEqual([]);
    const sale = bst.lines.find((line) => line.sourceJournalID === "sales");
    const lines = setLineDueDate(bst.book, bst.lines, { entryNumber: sale.entryNumber, dueDate: sale.postingDate });
    expect(whoOwesYou(bst.book, lines).items.map((item) => item.entryNumber)).toEqual([sale.entryNumber]);
  });
});
