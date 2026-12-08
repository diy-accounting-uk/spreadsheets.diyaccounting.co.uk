// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// ltd-stock-selling-price-recalc.test.js — BrickWork Pro Ltd's closing stock,
// counted at 2,500.00 cost and worth 2,000.00 net of the costs to sell it,
// written to a package and recalculated in LibreOffice. The Stock sheet takes
// the price in AB32 and the write-down in Z32, the year-end adjustment (Z30)
// takes the write-down, the balance sheet shows 2,000.00, and the calculator
// matches the workbook on every cell it works out.
//
// Requires: LibreOffice installed (brew install --cask libreoffice).

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { readFileSync, mkdtempSync, rmSync } from "fs";
import { resolve, dirname, join } from "path";
import { tmpdir } from "os";
import { fileURLToPath } from "url";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { resolveInputs } from "../lib/product-workbook.js";
import { runMultiFileSpreadsheet, hasLibreOffice } from "../lib/spreadsheet-runner.js";
import { generateSpreadsheet } from "../lib/generator.js";
import { checkAgainstBook } from "../bin/reconcile.js";
import { standardReads, multiFileOptions } from "../products/ltd.js";

const describeCalc = hasLibreOffice() ? describe : describe.skip;

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..", "..");
const LTD_DIR = resolve(ROOT, "app", "templates", "ltd");
const BOOK_DIR = resolve(ROOT, "examples", "brickwork-pro", "ltd-vat");
const PRICE = 2000;

const failing = (checks) => checks.filter((check) => !check.pass).map((check) => check.name);

describeCalc(
  "a Company book whose closing stock is written down to its selling price, recalculated by LibreOffice",
  () => {
    const example = loadDiyaGlData(BOOK_DIR);
    const book = { ...example.book, stock: { ...example.book.stock, closingSellingPrice: PRICE } };
    const lines = example.lines;
    let inputs;
    let engine;
    let workbook;
    const dirs = [];

    beforeAll(async () => {
      inputs = await resolveInputs(book, lines, {});
      const fileBuffers = {};
      for (const templateFile of inputs.templateFiles) {
        const templateBuffer = readFileSync(resolve(LTD_DIR, templateFile));
        const sheetsConfig = inputs.productMeta.sheets?.[templateFile.replace(/\.(xlsx|docx)$/, "").toLowerCase()];
        fileBuffers[templateFile] =
          sheetsConfig && Object.keys(sheetsConfig).length > 0
            ? await generateSpreadsheet(templateBuffer, inputs.taxData, sheetsConfig)
            : templateBuffer;
      }
      const dir = mkdtempSync(join(tmpdir(), "ltd-stock-selling-price-recalc-"));
      dirs.push(dir);
      workbook = await runMultiFileSpreadsheet(fileBuffers, inputs.writes, standardReads(), "Financialaccounts.xlsx", {
        ...multiFileOptions(inputs.yearEndMonth),
        saveRecalculatedTo: dir,
      });
      engine = calculateFromDiyaGl(book, lines, "ltd", inputs.taxData, inputs.scenario);
    }, 600000);

    afterAll(() => {
      for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
    });

    it("writes the stock down to the price, and the accounts still balance", () => {
      expect(workbook.Stock.Z32).toBeCloseTo(book.stock.closingValue - PRICE, 2);
      expect(workbook.PubBalSht.E10).toBeCloseTo(PRICE, 2);
      expect(workbook.PubBalSht.F33).toBeCloseTo(workbook.PubBalSht.F39, 2);
      expect(Math.abs(workbook.TrialBalance.EJ91)).toBeLessThanOrEqual(0.01);
    });

    it("matches the calculator on every cell it works out", () => {
      expect(failing(checkAgainstBook(workbook, engine))).toEqual([]);
    });
  },
  600000,
);
