// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-calculator.js — Pure JS calculation engine that computes financial
// reports from diya-gl data, producing output identical to what Excel formulas compute.
//
// The output shape matches runSpreadsheet results: { "SheetName": { "CellRef": value } }
// so product modules' reportSections() and checkCompliance() work unchanged.
//
// Each product's calculation lives in its own module under app/lib/calculators/,
// so a track working on one product's arithmetic touches only its own file.

import { calculateBstResults } from "./calculators/bst.js";
import { calculateTaxiResults } from "./calculators/taxi.js";
import { calculateSeCells, calculateSeResults } from "./calculators/se.js";
import { calculateLtdCells, calculateLtdResults } from "./calculators/ltd.js";
import { postedLines } from "./posting-status.js";
import { linesTheYearCounts } from "./year-lines.js";

export { aggregateByAccountAndMonth, annualTotal, sumValues, aggregateByCode } from "./calculators/shared.js";
export { buildSelfEmploymentQuarterlyUpdates, buildSelfEmploymentAnnualSubmission } from "./calculators/se-derivations.js";

/**
 * Main entry point. Calculate financial reports from diya-gl data.
 * @param {Object} book - parsed book.toml
 * @param {Array} lines - parsed lines.jsonl entries
 * @param {string} product - 'bst' | 'taxi' | 'se' | 'ltd'
 * @param {Object} taxData - tax rates from app/data/*.toml format
 * @param {Object} [scenario] - optional scenario with stock/debtors/creditors
 * @param {Object} [options]
 * @param {Object} [options.attribution] - filled in place with { "SheetName": { "CellRef": Set<entryNumber> } },
 *   the ledger entries behind each cell the product's calculator attributes (entry-attribution.js)
 * @returns {Object} { "SheetName": { "CellRef": value, ... }, ... }
 */
export function calculateFromDiyaGl(book, allLines, product, taxData, scenario = {}, { attribution } = {}) {
  const lines = postedLines(linesTheYearCounts(book, allLines));
  if (product === "bst") return calculateBstResults(book, lines, taxData, scenario, attribution);
  if (product === "taxi") return calculateTaxiResults(book, lines, taxData, scenario, attribution);
  if (product === "se") return calculateSeResults(book, lines, taxData, scenario, attribution);
  if (product === "ltd") return calculateLtdResults(book, lines, taxData, scenario, attribution);
  throw new Error(`Product "${product}" not yet supported by JS calculator`);
}

/**
 * Every cell a sibling workbook's external link addresses, for the products
 * whose packages are more than one file. A single-file product has no links,
 * so asking for its link cells is a bug rather than an empty answer.
 * @param {Object} book - parsed book.toml
 * @param {Array} lines - parsed lines.jsonl entries
 * @param {string} product - 'se' | 'ltd'
 * @param {Object} taxData - tax rates from app/data/*.toml format
 * @param {Object} [scenario] - optional scenario with stock/debtors/creditors
 * @returns {Object} { "SheetName": { "CellRef": value, ... }, ... }
 */
export function calculateLinkCells(book, allLines, product, taxData, scenario = {}) {
  const lines = postedLines(linesTheYearCounts(book, allLines));
  if (product === "se") return calculateSeCells(book, lines, taxData, scenario);
  if (product === "ltd") return calculateLtdCells(book, lines, taxData, scenario);
  throw new Error(`Product "${product}" has no external link cells`);
}
