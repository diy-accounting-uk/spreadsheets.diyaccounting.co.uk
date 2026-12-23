// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// recalculated-book.js — one book on the page and in its own workbook,
// recalculated by LibreOffice, with the figures the two do not agree on and
// the checks that fail on either.

import { readFileSync } from "fs";
import { dirname, resolve } from "path";
import { fileURLToPath } from "url";
import { runMultiFileSpreadsheet, runSpreadsheet } from "../../lib/spreadsheet-runner.js";
import { generateSpreadsheet } from "../../lib/generator.js";
import { calculateFromDiyaGl } from "../../lib/diya-gl-calculator.js";
import { resolveInputs } from "../../lib/product-workbook.js";
import { productModule } from "../../lib/products.js";
import { calculateExpectedTax } from "../../lib/tax/income-tax.js";

const TEMPLATES = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "templates");

export async function pageOf({ book, lines }) {
  const inputs = await resolveInputs(book, lines);
  return { inputs, cells: calculateFromDiyaGl(book, lines, inputs.product, inputs.taxData, inputs.scenario) };
}

// editFiles, where given, changes the generated files as a person might before
// the book goes in.
export async function workbookOf(inputs, saveRecalculatedTo, editFiles) {
  const { product, templateFiles, productMeta, taxData, writes, yearEndMonth } = inputs;
  const { standardReads, multiFileOptions } = productModule(product);
  const fileBuffers = {};
  for (const file of templateFiles) {
    const template = readFileSync(resolve(TEMPLATES, product, file));
    const sheets = multiFileOptions ? productMeta.sheets?.[file.replace(/\.(xlsx|docx)$/, "").toLowerCase()] : productMeta.sheets;
    fileBuffers[file] = sheets && Object.keys(sheets).length > 0 ? await generateSpreadsheet(template, taxData, sheets) : template;
  }
  if (editFiles) await editFiles(fileBuffers);
  if (!multiFileOptions) return runSpreadsheet(Object.values(fileBuffers)[0], writes, standardReads());
  const options = { ...multiFileOptions(yearEndMonth), saveRecalculatedTo };
  return runMultiFileSpreadsheet(fileBuffers, writes, standardReads(), "Financialaccounts.xlsx", options);
}

export const failing = (cells, { product, scenario, taxData }) =>
  productModule(product)
    .checkCompliance(cells, { ...scenario, ...scenario.expected }, taxData, calculateExpectedTax)
    .filter((check) => !check.pass && check.severity !== "warning")
    .map((check) => check.name);

export function differences(page, workbook) {
  const found = [];
  for (const [sheet, cells] of Object.entries(workbook)) {
    for (const [cell, value] of Object.entries(cells)) {
      const shown = page[sheet]?.[cell];
      if (typeof value !== "number" || shown === undefined) continue;
      if (Math.abs(value - (Number(shown) || 0)) > 0.011) found.push(`${sheet}!${cell}: page ${shown}, workbook ${value}`);
    }
  }
  return found;
}
