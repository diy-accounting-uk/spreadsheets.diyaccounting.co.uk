// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// A workbook written from a book carries no calc chain entry for a cell the
// writer turned from a template formula into a value: Excel repairs a
// workbook whose chain names a cell without a formula. Each case writes the
// workbooks with the save functions from a fixture book, and the template's
// own chain, put back into the written workbook, shows the writes did land
// on chained formula cells.

import { describe, it, expect, beforeAll } from "vitest";
import JSZip from "jszip";
import { readFileSync } from "fs";
import { dirname, resolve } from "path";
import { fileURLToPath } from "url";

import { CALC_CHAIN_PART, calcChainProblems } from "../lib/calc-chain.js";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { saveWorkbook, saveWorkbookFiles } from "../lib/product-workbook.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

const COMPANY_BOOK = "examples/precision-code-ltd/full";
const COMPANY_WORKBOOKS = [
  "Sales.xlsx",
  "Purchases.xlsx",
  "Currentaccount.xlsx",
  "Savingaccount.xlsx",
  "Cashaccount.xlsx",
  "Creditcardaccount.xlsx",
];

function bookAt(dir) {
  return loadDiyaGlData(resolve(ROOT, dir));
}

async function chainEntries(zip) {
  const part = zip.file(CALC_CHAIN_PART);
  return part ? [...(await part.async("string")).matchAll(/<c\s[^>]*\/>/g)].length : 0;
}

// The written workbook judged against the template's chain, as the writer
// passed it on before it dropped the stale entries.
async function problemsUnderTemplateChain(writtenBytes, templatePath) {
  const zip = await JSZip.loadAsync(writtenBytes);
  const template = await JSZip.loadAsync(readFileSync(templatePath));
  zip.file(CALC_CHAIN_PART, await template.file(CALC_CHAIN_PART).async("string"));
  return calcChainProblems(zip);
}

describe("a Company package written from a book", () => {
  let files;
  beforeAll(async () => {
    const { book, lines } = bookAt(COMPANY_BOOK);
    files = (await saveWorkbookFiles(book, lines)).files;
  }, 300000);

  const written = (name) => files.find((file) => file.name === name).bytes;

  for (const name of COMPANY_WORKBOOKS) {
    it(`${name} keeps a calc chain that names only formula cells`, async () => {
      const zip = await JSZip.loadAsync(written(name));
      expect(await calcChainProblems(zip)).toEqual([]);
      expect(await chainEntries(zip)).toBeGreaterThan(0);
    });

    it(`${name} drops the template's chain entries for the cells the book's figures replaced`, async () => {
      const problems = await problemsUnderTemplateChain(written(name), resolve(ROOT, "app/templates/ltd", name));
      expect(problems.length).toBeGreaterThan(0);
      expect(problems.every((problem) => problem.endsWith("names a cell with no formula"))).toBe(true);
    });
  }

  it("holds no workbook whose calc chain names a cell without a formula", async () => {
    const problems = [];
    for (const { name, bytes } of files.filter((file) => file.name.endsWith(".xlsx"))) {
      for (const problem of await calcChainProblems(await JSZip.loadAsync(bytes))) problems.push(`${name}: ${problem}`);
    }
    expect(problems).toEqual([]);
  }, 60000);
});

describe("a single workbook written from a book", () => {
  for (const [product, dir] of [
    ["Basic Sole Trader", "examples/brickwork-pro/bst-nonvat"],
    ["Taxi Driver", "examples/basic-taxi-driver/taxi"],
  ]) {
    it(`${product}: the calc chain names only formula cells`, async () => {
      const { book, lines } = bookAt(dir);
      const { workbook } = await saveWorkbook(book, lines);
      expect(await calcChainProblems(await JSZip.loadAsync(workbook))).toEqual([]);
    }, 120000);
  }
});
