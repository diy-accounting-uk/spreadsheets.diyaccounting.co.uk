// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// stock-selling-price.test.js — BrickWork Pro Ltd counts its closing stock at
// 2,500.00 cost, and it would fetch 2,000.00 less the costs to complete and
// sell it. Stock stands at the lower of the two (Schedule 1 paragraphs 23
// and 24, FRS 105 10.3, FRS 102 13.4): the 500.00 write-down joins the
// year-end stock adjustment and reaches cost of sales, the balance sheet
// shows 2,000.00, and the next year opens there with no price of its own.

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";
import { loadDiyaGlData, diyaGlToScenario, extractTaxDataFromBook } from "../lib/diya-gl-loader.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { calculateLtdTrialBalance } from "../lib/calculators/ltd.js";
import { runBookChecks } from "../lib/book-checks.js";
import { rollForward } from "../lib/diya-gl-roll-forward.js";
import { validateBook } from "../lib/diya-gl-schema.js";
import { savePackageZip } from "../lib/product-workbook.js";
import { readBookSource } from "../lib/diya-gl-interchange.js";
import { PRODUCTS } from "../lib/products.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const example = loadDiyaGlData(resolve(ROOT, "examples", "brickwork-pro", "ltd-vat"));
const rateData = parseTOML(readFileSync(resolve(ROOT, "app", "data", "ltd-2027.toml"), "utf8"));

const COUNTED = example.book.stock.closingValue;
const PRICE = 2000;
const withPrice = (price) => ({ ...example.book, stock: { ...example.book.stock, closingSellingPrice: price } });

function figures(book) {
  const taxData = extractTaxDataFromBook(book, "ltd");
  const scenario = diyaGlToScenario(book, example.lines, "ltd");
  const results = calculateFromDiyaGl(book, example.lines, "ltd", taxData, scenario);
  const { trialBalance: tb } = calculateLtdTrialBalance(book, example.lines, taxData, scenario);
  return { results, tb };
}
const checkOf = (book, id) => runBookChecks({ book, lines: example.lines }).results.find((result) => result.id === id);

describe("closing stock below its estimated selling price", () => {
  const base = figures(example.book);
  const written = figures(withPrice(PRICE));

  it("validates, and the count is 2,500.00", () => {
    expect(COUNTED).toBe(2500);
    expect(validateBook(withPrice(PRICE)).errors).toEqual([]);
  });

  it("writes the stock down to the price, the write-down joining the year-end adjustment", () => {
    expect(written.results.Stock.Z32).toBe(COUNTED - PRICE);
    expect(written.results.Stock.Z30).toBeCloseTo(base.results.Stock.Z30 - (COUNTED - PRICE), 6);
    expect(written.tb.EJ19).toBeCloseTo(PRICE, 6);
    expect(written.results.PubBalSht.E10).toBeCloseTo(PRICE, 6);
    expect(written.tb.EJ60 - base.tb.EJ60).toBeCloseTo(COUNTED - PRICE, 6);
    expect(written.results.PubBalSht.F33).toBeCloseTo(written.results.PubBalSht.F39, 6);
    expect(Math.abs(written.tb.EJ91)).toBeLessThan(0.005);
  });

  it("leaves stock at cost when the price is above the count", () => {
    const above = figures(withPrice(3000));
    expect(above.results.Stock.Z32).toBe(0);
    expect(above.results.PubBalSht.E10).toBe(base.results.PubBalSht.E10);
  });

  it("opens the next year at the written-down figure, with no price carried", () => {
    const rolled = rollForward(withPrice(PRICE), example.lines, rateData);
    expect(rolled.book.stock.openingValue).toBe(PRICE);
    expect(rolled.book.stock.closingSellingPrice).toBeUndefined();
    expect(rolled.book.openingBalances.stock).toBe(PRICE);
  });

  it("writes the price to the package's Stock sheet and reads it back", async () => {
    const { zip, filename } = await savePackageZip(withPrice(PRICE), example.lines);
    const source = await readBookSource(zip, filename, { products: PRODUCTS });
    expect(source.book.stock.closingSellingPrice).toBe(PRICE);
  }, 60000);
});

describe("book-stock-selling-price-without-count", () => {
  it("warns on a selling price with no closing count or value, and passes one with a value", () => {
    expect(checkOf(withPrice(PRICE), "book-stock-selling-price-without-count").result).toBe("pass");
    const { closingValue: _closingValue, ...withoutValue } = withPrice(PRICE).stock;
    const check = checkOf({ ...example.book, stock: withoutValue }, "book-stock-selling-price-without-count");
    expect(check.result).toBe("warn");
    expect(check.actual).toBe(PRICE);
  });
});
