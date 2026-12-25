// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// line-direction.test.js — a credit note takes off sales or purchases, and a
// line that states the other side of its journal is counted as its document
// says and named: in the check, the VAT return, the Income Tax update and the
// company's tax answer.

import { describe, expect, test } from "vitest";
import { buildNewBook } from "../lib/diya-gl-new-book.js";
import { deriveItsaQuarterlyUpdate } from "../lib/derivations/itsa.js";
import { deriveVatReturn } from "../lib/derivations/vat-return.js";
import { deriveCompanyTax } from "../lib/derivations/company-tax.js";
import { applyHelper, previewHelper, runBookChecks } from "../lib/book-checks.js";
import { settleLineSide } from "../lib/diya-gl-edits.js";
import { signedPence } from "../lib/book-queries.js";
import { signedAmount } from "../lib/scenario-extractor.js";
import { hasUnclearSide, takesOff } from "../lib/line-direction.js";

const line = (sourceJournalID, more = {}) => ({ sourceJournalID, amount: 240, ...more });

describe("the direction of a line", () => {
  test.each([
    ["a sale", line("sales"), false, false],
    ["a sale that states its own side", line("sales", { debitCreditCode: "C", documentType: "invoice" }), false, false],
    ["a sale entered as a debit", line("sales", { debitCreditCode: "D", documentType: "receipt" }), false, true],
    ["a purchase that states its own side", line("purchases", { debitCreditCode: "D" }), false, false],
    ["a purchase entered as a credit", line("purchases", { debitCreditCode: "C", documentType: "receipt" }), false, true],
    ["a credit note on the other side", line("sales", { debitCreditCode: "D", documentType: "credit-note" }), true, false],
    ["a credit note on the side that adds", line("purchases", { debitCreditCode: "D", documentType: "credit-note" }), true, false],
  ])("%s", (_, entry, off, unclear) => {
    expect(takesOff(entry)).toBe(off);
    expect(hasUnclearSide(entry)).toBe(unclear);
    expect(signedAmount(entry)).toBe(off ? -240 : 240);
    expect(signedPence(entry)).toBe(off ? -24000 : 24000);
  });

  test("is a bank or journal line's own side", () => {
    for (const journal of ["bank", "journal"]) {
      expect(hasUnclearSide(line(journal, { debitCreditCode: "C" }))).toBe(false);
      expect(signedPence(line(journal, { debitCreditCode: "C" }))).toBe(-24000);
      expect(signedPence(line(journal, { debitCreditCode: "D" }))).toBe(24000);
    }
  });
});

const CHECK = "book-sale-or-purchase-side";
const PRODUCTS = [
  ["bst", "2026-04-05"],
  ["taxi", "2026-04-05"],
  ["se", "2026-04-05"],
  ["ltd", "2026-03-31"],
];
const bookOf = (product, yearEnd) =>
  buildNewBook({ product, businessName: "Alder Trading", yearEnd, vatRegistered: product === "se" || product === "ltd" });
const linesOf = (product) => {
  const income = product === "taxi" ? "fares" : "sales-product-a";
  const cost = product === "ltd" ? "telephone-postage-and-stationery" : "general-admin";
  const entry = (n, sourceJournalID, accountMainID, amount, more) => ({
    entryNumber: `T-${n}`,
    sourceJournalID,
    postingDate: "2025-05-10",
    accountMainID,
    amount,
    documentType: "invoice",
    taxCode: "S",
    taxRate: 0.2,
    detailComment: "Somebody",
    ...more,
  });
  return [
    entry(1, "sales", income, 1200, { debitCreditCode: "C" }),
    entry(2, "sales", income, 240, { debitCreditCode: "D", documentType: "receipt" }),
    entry(3, "purchases", cost, 600),
    entry(4, "purchases", cost, 120, { debitCreditCode: "C" }),
  ];
};

describe.each(PRODUCTS)("a %s book with a sale entered as a debit and a purchase entered as a credit", (product, yearEnd) => {
  const book = bookOf(product, yearEnd);
  const lines = linesOf(product);
  const checkOf = (some) => runBookChecks({ book, lines: some, taxData: null, results: null }).results.find(({ id }) => id === CHECK);

  test("fails the check, which names each entry and offers both answers", () => {
    const check = checkOf(lines);
    expect(check).toMatchObject({ tier: "check", result: "fail", actual: 2 });
    expect(check.offenders.map(({ entryNumber }) => entryNumber)).toEqual(["T-2", "T-4"]);
    expect(check.consequence).toContain(
      "1 sale is entered as a debit, and a sale is a credit. 1 purchase is entered as a credit, and a purchase is a debit.",
    );
    expect(check.consequence).toContain("If it is a refund, make it a credit note; if it is a sale or a purchase, take the side off.");
    expect(check.helpers.map(({ id }) => id)).toEqual([`${CHECK}/refund`, `${CHECK}/sale`]);
    expect(checkOf(lines.filter(({ entryNumber }) => entryNumber === "T-1" || entryNumber === "T-3")).result).toBe("pass");
  });

  test("is settled entry by entry by the two helpers", () => {
    expect(previewHelper({ book, lines }, `${CHECK}/refund`).changes).toEqual([
      expect.objectContaining({ entryNumber: "T-2", was: "a debit", becomes: "a credit note" }),
      expect.objectContaining({ entryNumber: "T-4", was: "a credit", becomes: "a credit note" }),
    ]);
    const refunded = applyHelper({ book, lines }, `${CHECK}/refund`, { entryNumbers: ["T-2"] });
    expect(refunded[1]).toMatchObject({ documentType: "credit-note", amount: 240 });
    expect(refunded[1]).not.toHaveProperty("debitCreditCode");
    expect(checkOf(refunded).offenders.map(({ entryNumber }) => entryNumber)).toEqual(["T-4"]);
    const settled = applyHelper({ book, lines: refunded }, `${CHECK}/sale`, { entryNumbers: ["T-4"] });
    expect(settled[3]).toMatchObject({ documentType: "invoice", amount: 120 });
    expect(settled[3]).not.toHaveProperty("debitCreditCode");
    expect(checkOf(settled).result).toBe("pass");
    expect(settled.map(signedAmount)).toEqual([1200, -240, 600, 120]);
  });

  test("counts both as a sale and a purchase in each answer, and names them", async () => {
    const vat = product === "se" || product === "ltd";
    const named = [
      expect.objectContaining({
        entryNumber: "T-2",
        amount: 240,
        reason: expect.stringContaining("it is entered as a debit, and a sale is a credit"),
      }),
      expect.objectContaining({
        entryNumber: "T-4",
        amount: 120,
        reason: expect.stringContaining("it is entered as a credit, and a purchase is a debit"),
      }),
    ];
    if (product !== "ltd") {
      const { periods } = await deriveItsaQuarterlyUpdate(book, lines);
      expect(periods[0].periodIncome.turnover).toBe(vat ? 1200 : 1440);
      expect(periods[0].periodExpenses.adminCosts).toBe(vat ? 600 : 720);
      expect(periods[0].sideUnclear).toEqual(named);
      expect((await deriveItsaQuarterlyUpdate(book, [lines[0], lines[2]])).periods[0]).not.toHaveProperty("sideUnclear");
    } else expect((await deriveCompanyTax(book, lines)).sideUnclear).toEqual(named);
    if (vat) {
      const answer = await deriveVatReturn(book, lines, { periodEnd: "2025-06-30" });
      expect(answer.boxes).toMatchObject({ box1: 240, box4: 120, box6: 1200, box7: 600 });
      expect(answer.sideUnclear).toEqual(named);
      expect(answer.notes).toContainEqual(expect.stringContaining("A sale is entered as a debit, or a purchase as a credit: T-2, T-4."));
      expect((await deriveVatReturn(book, lines, { periodEnd: "2025-09-30" })).sideUnclear).toEqual([]);
    }
  });
});

test("settling refuses a line whose side is clear, and an answer that is no answer", () => {
  const book = bookOf("se", "2026-04-05");
  const lines = linesOf("se");
  expect(() => settleLineSide(book, lines, { entryNumber: "T-1", isRefund: true })).toThrow("refuses T-1");
  expect(() => settleLineSide(book, lines, { entryNumber: "T-2" })).toThrow("true or false");
  expect(() => settleLineSide(book, lines, { entryNumber: "T-9", isRefund: true })).toThrow("No line carries");
});
