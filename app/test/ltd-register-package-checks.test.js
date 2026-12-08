// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// ltd-register-package-checks.test.js — the Company package checks read the
// stock write-down, a fixed asset's impairment and the intangible register's
// monthly move off goodwill written off. Each register on its own, and all of
// them together, leaves no package check failing on the figures the workbook
// recalculates to; moving one of those figures fails exactly the check that
// reads it.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { resolveInputs } from "../lib/product-workbook.js";
import { calculateExpectedTax } from "../lib/tax/income-tax.js";
import { checkCompliance } from "../products/ltd.js";
import { REGISTERS, withRegisters } from "./helpers/ltd-every-register.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const example = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd", "full"));

async function figures(names) {
  const { book, lines } = withRegisters(example, names);
  const inputs = await resolveInputs(book, lines, {});
  return { inputs, results: calculateFromDiyaGl(book, lines, "ltd", inputs.taxData, inputs.scenario) };
}

const failingErrors = ({ inputs, results }) =>
  checkCompliance(results, inputs.scenario, inputs.taxData, calculateExpectedTax)
    .filter((check) => !check.pass && check.severity !== "warning")
    .map((check) => check.name);

const moved = (results, sheet, cell, by) => ({ ...results, [sheet]: { ...results[sheet], [cell]: results[sheet][cell] + by } });

describe("the Company package checks with the registers", () => {
  for (const name of Object.keys(REGISTERS)) {
    it(`leave no check failing with the ${name} register`, async () => {
      expect(failingErrors(await figures([name]))).toEqual([]);
    });
  }

  it("leave no check failing with every register together", async () => {
    expect(failingErrors(await figures(Object.keys(REGISTERS)))).toEqual([]);
  });

  it("fail the published stock check when the balance sheet keeps stock at cost", async () => {
    const { inputs, results } = await figures(["stock"]);
    const atCost = moved(results, "PubBalSht", "E10", results.Stock.Z32);
    expect(results.Stock.Z32).toBeCloseTo(2000, 2);
    expect(failingErrors({ inputs, results: atCost })).toEqual(["Published balance sheet: stock = year-end stock"]);
  });

  it("fail the fixed asset note's charge checks when the note leaves out the impairment", async () => {
    const { inputs, results } = await figures(["impairment"]);
    const withoutImpairment = moved(moved(results, "PubNotes", "E15", -1000), "PubNotes", "G15", -1000);
    expect(failingErrors({ inputs, results: withoutImpairment })).toEqual([
      "Fixed asset note (computer): charge for the year = Schedule",
      "Fixed asset note (computer): depreciation carried forward",
      "Fixed asset note: total charge for the year = Schedule",
      "P&L: depreciation = fixed asset note charge for the year",
    ]);
  });

  it("fail the July goodwill checks when the month keeps the intangible purchase", async () => {
    const { inputs, results } = await figures(["intangibles"]);
    const keptInJuly = moved(results, "MnthP&L", "F38", 3000);
    expect(failingErrors({ inputs, results: keptInJuly })).toEqual([
      'P&L Jul F38 = Purchases.xlsx "z" net',
      "P&L Jul expense lines = Purchases.xlsx Jul net less materials, wages and asset purchases",
    ]);
  });
});
