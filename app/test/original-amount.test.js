// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// original-amount.test.js — a line in another currency keeps its amount in
// pounds and states its original amount, currency and the rate and day it
// was translated at. The book refuses a line that states only some of them;
// two book checks warn when the pounds amount is not the original amount at
// its rate, and when a rate names no source. The workbooks read only the
// pounds amount.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData, extractTaxDataFromBook } from "../lib/diya-gl-loader.js";
import { validateLines } from "../lib/diya-gl-schema.js";
import { runBookChecks } from "../lib/book-checks.js";
import { saveWorkbook } from "../lib/product-workbook.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const clone = (value) => JSON.parse(JSON.stringify(value));

const EURO_INVOICE = {
  amountOriginalAmount: 1000,
  amountOriginalCurrency: "EUR",
  amountOriginalExchangeRate: 0.8512,
  amountOriginalExchangeRateDate: "2025-05-31",
  amountOriginalExchangeRateSource: "HMRC monthly exchange rates, May 2025",
};

function withEuroSale(dir, overrides = {}) {
  const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", ...dir));
  const changed = clone(lines);
  const sale = changed.find((line) => line.sourceJournalID === "sales" && line.documentType === "invoice");
  Object.assign(sale, EURO_INVOICE, { amount: 851.2 }, overrides);
  return { book, lines: changed, original: lines, sale };
}

const resultsOf = (book, lines) => runBookChecks({ book, lines, taxData: extractTaxDataFromBook(book, "ltd") }).results;
const resultFor = (results, id) => results.find((result) => result.id === id);

describe("a line in another currency", () => {
  it("validates with its amount in pounds at the stated rate, and both checks pass", () => {
    const { book, lines } = withEuroSale(["brickwork-pro", "ltd-vat"]);
    expect(validateLines(lines, book).errors).toEqual([]);
    const results = resultsOf(book, lines);
    expect(resultFor(results, "book-original-amount-translates").result).toBe("pass");
    expect(resultFor(results, "book-exchange-rate-has-source").result).toBe("pass");
  });

  it("is refused when it states some of the original fields and not the rest", () => {
    const { book, lines, sale } = withEuroSale(["brickwork-pro", "ltd-vat"]);
    delete sale.amountOriginalExchangeRateDate;
    expect(validateLines(lines, book).errors).toEqual([
      expect.stringMatching(new RegExp(`\\(${sale.entryNumber}\\): states .* but not amountOriginalExchangeRateDate`)),
    ]);
  });

  it("is refused when its amount is stated in another currency", () => {
    const { book, lines, sale } = withEuroSale(["brickwork-pro", "ltd-vat"], { amountCurrency: "EUR" });
    expect(validateLines(lines, book).errors).toEqual([
      expect.stringMatching(new RegExp(`\\(${sale.entryNumber}\\): amountCurrency is "EUR"`)),
    ]);
  });

  it("warns, alone, when its pounds amount is a penny off the original amount at its rate", () => {
    const { book, lines, sale } = withEuroSale(["brickwork-pro", "ltd-vat"], { amount: 851.21 });
    const before = resultsOf(book, withEuroSale(["brickwork-pro", "ltd-vat"]).lines);
    const after = resultsOf(book, lines);
    expect(resultFor(after, "book-original-amount-translates").offenders.map((o) => o.entryNumber)).toEqual([sale.entryNumber]);
    const flipped = after.filter((result) => result.result !== resultFor(before, result.id).result).map((result) => result.id);
    expect(flipped).toEqual(["book-original-amount-translates"]);
  });

  it("warns, alone, when its rate names no source", () => {
    const { book, lines, sale } = withEuroSale(["brickwork-pro", "ltd-vat"], { amountOriginalExchangeRateSource: undefined });
    delete sale.amountOriginalExchangeRateSource;
    const before = resultsOf(book, withEuroSale(["brickwork-pro", "ltd-vat"]).lines);
    const after = resultsOf(book, lines);
    expect(resultFor(after, "book-exchange-rate-has-source").offenders.map((o) => o.entryNumber)).toEqual([sale.entryNumber]);
    const flipped = after.filter((result) => result.result !== resultFor(before, result.id).result).map((result) => result.id);
    expect(flipped).toEqual(["book-exchange-rate-has-source"]);
  });
});

describe("a package written from a book with a line in another currency", () => {
  it("is the package of the same book with the line's pounds amount alone", async () => {
    const { book, lines, sale } = withEuroSale(["precision-code-ltd", "bst"]);
    const poundsOnly = lines.map((line) => {
      if (line !== sale) return line;
      const {
        amountOriginalAmount,
        amountOriginalCurrency,
        amountOriginalExchangeRate,
        amountOriginalExchangeRateDate,
        amountOriginalExchangeRateSource,
        ...rest
      } = line;
      return rest;
    });
    const withCurrency = await saveWorkbook(book, lines);
    const withoutCurrency = await saveWorkbook(book, poundsOnly);
    expect(Buffer.from(withCurrency.workbook).equals(Buffer.from(withoutCurrency.workbook))).toBe(true);
  }, 120000);
});
