// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/test/check-units.test.js
//
// Each engine check says what its two figures count, so that the page never
// prints a date, a number of days or a rate as pounds. The checks come from
// every example book, so a new check that is not in money has to be named here.

import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { unitOfCheck } from "../lib/check-units.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { diyaGlToScenario, extractTaxDataFromBook, loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { productOf } from "../lib/product-workbook.js";
import { calculateExpectedTax } from "../lib/tax/income-tax.js";
import * as bst from "../products/bst.js";
import * as ltd from "../products/ltd.js";
import * as se from "../products/se.js";
import * as taxi from "../products/taxi.js";

const PRODUCTS = { bst, ltd, se, taxi };

function bookFolders(folder) {
  return readdirSync(folder, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap((entry) => {
      const path = join(folder, entry.name);
      return [...(existsSync(join(path, "lines.jsonl")) && existsSync(join(path, "book.toml")) ? [path] : []), ...bookFolders(path)];
    });
}

function checksOf(folder) {
  const { book, lines } = loadDiyaGlData(folder);
  const product = productOf(book);
  const taxData = extractTaxDataFromBook(book, product);
  const scenario = diyaGlToScenario(book, lines, product);
  const results = calculateFromDiyaGl(book, lines, product, taxData, scenario, {});
  const yearEnd = new Date(book.documentInfo.periodCoveredEnd).toISOString().slice(0, 10);
  return PRODUCTS[product].checkCompliance(results, { ...scenario, ...scenario.expected }, taxData, calculateExpectedTax, yearEnd, {
    book,
    lines,
  });
}

const FOLDERS = bookFolders(join(process.cwd(), "examples"));
const CHECKS = FOLDERS.flatMap(checksOf);
const numeric = CHECKS.filter((check) => typeof check.actual === "number" && typeof check.expected === "number");
const namesOf = (checks) => [...new Set(checks.map((check) => check.name))].sort();

// The checks held to an exact or near-exact match that are in money all the same.
const EXACT_MONEY = [
  /^Board minute: dividend declared/,
  /^Directors' report: dividend declared/,
  /marginal relief (lower|upper) limit/,
  /brought forward( from \w+)? \(no weekly cycle/,
  /period total \(no weekly employer NI/,
  /while no comparatives are entered$/,
  /^Register of members: row \d+ prices /,
  /^P&L: the comparison figure = /,
  /^SA103S: Net profit close to P&L Net/,
  /^VAT: output VAT declared on more than one/,
  /^Journals: /,
];

describe("the unit of an engine check", () => {
  it("reads checks from books of all four products", () => {
    expect(new Set(FOLDERS.map((folder) => productOf(loadDiyaGlData(folder).book)))).toEqual(new Set(["bst", "ltd", "se", "taxi"]));
    expect(numeric.length).toBeGreaterThan(1000);
  });

  it("no check of a day count, a month count or miles is in money", () => {
    const counts = CHECKS.filter((check) => /\b(days it|twelve months|months of|miles carried|miles pooled|span the)\b/.test(check.name));
    expect(namesOf(counts).length).toBeGreaterThan(4);
    expect(namesOf(counts.filter((check) => unitOfCheck(check.name) === "money"))).toEqual([]);
  });

  it("every check that compares two date serials exactly is a date, and no other check is", () => {
    const isSerial = (value) => Number.isInteger(value) && value > 43000 && value < 48500;
    const dated = numeric.filter((check) => unitOfCheck(check.name) === "date");
    expect(namesOf(dated.filter((check) => !isSerial(check.actual) || !isSerial(check.expected)))).toEqual([]);
    const exact = numeric.filter((check) => check.tolerance === 0 && isSerial(check.actual) && isSerial(check.expected));
    expect(namesOf(exact.filter((check) => unitOfCheck(check.name) !== "date"))).toEqual([]);
  });

  it("every check held to an exact match has a unit of its own, or is one of the money ones named here", () => {
    const unnamed = numeric.filter(
      (check) => check.tolerance < 0.01 && unitOfCheck(check.name) === "money" && !EXACT_MONEY.some((pattern) => pattern.test(check.name)),
    );
    expect(namesOf(unnamed)).toEqual([]);
  });

  it("a rate is a fraction, a per cent is not, and Class 2 is an amount a week", () => {
    const rates = numeric.filter((check) => unitOfCheck(check.name) === "rate");
    expect(namesOf(rates.filter((check) => Math.abs(check.expected) > 1))).toEqual([]);
    const percents = numeric.filter((check) => unitOfCheck(check.name) === "percent");
    expect(namesOf(percents.filter((check) => check.expected > 0 && check.expected < 1))).toEqual([]);
    expect(unitOfCheck("Admin: NI Class 2 Rate = tax data")).toBe("weekly");
    expect(unitOfCheck("Admin: NI Class 2 Weekly Rate = tax data")).toBe("weekly");
    expect(unitOfCheck("Admin: NI Class 4 Lower Rate = tax data")).toBe("rate");
  });

  it("a check on an amount stays in money", () => {
    for (const name of [
      "Total Sales",
      "Tax at basic rate",
      "Forecast: tax at higher rate",
      "CT: first tax row profit = chargeable profit by its share of those days",
      "CT600: marginal rate relief = the working sheet's relief",
      "Purchases: mileage claimed = those miles at the tax year's approved rates",
      "Fixed Assets: AIA claimed = schedule cost x Admin AIA rate",
      "Category netting: Premises Rent & Rates (purchases r) net reaches MnthP&L!B22 with no residue",
      "Published balance sheet: stock = year-end stock",
    ])
      expect(unitOfCheck(name), name).toBe("money");
  });
});
