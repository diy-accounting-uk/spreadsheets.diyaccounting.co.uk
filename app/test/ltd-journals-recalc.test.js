// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// ltd-journals-recalc.test.js — the Company book with a year-end accrual and
// a prepayment, written to a package and recalculated in LibreOffice. The
// workbook's Journals sheet carries the four journal lines into the trial
// balance, every cell the calculator works out for the book matches the
// recalculated workbook's, the compliance checks pass, and the package
// written without its journal lines parts from the calculator exactly where
// the journals post.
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
import { calculateExpectedTax } from "../lib/tax/income-tax.js";
import { checkAgainstBook } from "../bin/reconcile.js";
import { standardReads, multiFileOptions, checkCompliance, JOURNALS_SHEET } from "../products/ltd.js";

const describeCalc = hasLibreOffice() ? describe : describe.skip;

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..", "..");
const LTD_DIR = resolve(ROOT, "app", "templates", "ltd");
const ACCRUALS_DIR = resolve(ROOT, "examples", "brickwork-pro-accruals", "ltd");

const failing = (checks) => checks.filter((check) => !check.pass).map((check) => check.name);

describeCalc(
  "a Company book with an accrual and a prepayment, recalculated by LibreOffice",
  () => {
    const { book, lines } = loadDiyaGlData(ACCRUALS_DIR);
    let inputs;
    let engine;
    let workbook;
    let withoutJournals;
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
      const run = (writes) => {
        const dir = mkdtempSync(join(tmpdir(), "ltd-journals-recalc-"));
        dirs.push(dir);
        return runMultiFileSpreadsheet(fileBuffers, writes, standardReads(), "Financialaccounts.xlsx", {
          ...multiFileOptions(inputs.yearEndMonth),
          saveRecalculatedTo: dir,
        });
      };
      const hub = { ...inputs.writes["Financialaccounts.xlsx"] };
      delete hub[JOURNALS_SHEET];
      [workbook, withoutJournals] = await Promise.all([run(inputs.writes), run({ ...inputs.writes, "Financialaccounts.xlsx": hub })]);
      engine = calculateFromDiyaGl(book, lines, "ltd", inputs.taxData, inputs.scenario);
    }, 600000);

    afterAll(() => {
      for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
    });

    it("posts the prepayment and the accrual to trial balance rows 21 and 27 and the published balance sheet", () => {
      expect(workbook.TrialBalance.EJ21).toBeCloseTo(900, 2);
      // The accountancy fee accrual (1,500.00) and the holiday pay accrual (600.00).
      expect(workbook.TrialBalance.EJ27).toBeCloseTo(-2100, 2);
      expect(workbook.PubBalSht.E14).toBeCloseTo(900, 2);
      expect(workbook.PubBalSht.F32).toBeCloseTo(2100, 2);
      expect(workbook.PubBalSht.F22).toBeCloseTo(workbook.PubBalSht.E13 + 900 - workbook.PubBalSht.E20, 2);
      expect(workbook.PubBalSht.F33).toBeCloseTo(workbook.PubBalSht.F39, 2);
      expect(Math.abs(workbook.TrialBalance.EJ91)).toBeLessThanOrEqual(0.01);
    });

    it("matches the calculator on every cell it works out", () => {
      expect(failing(checkAgainstBook(workbook, engine))).toEqual([]);
    });

    it("passes every compliance check", () => {
      const checks = checkCompliance(workbook, { ...inputs.scenario, ...inputs.scenario.expected }, inputs.taxData, calculateExpectedTax);
      expect(failing(checks)).toEqual([]);
    });

    it("parts from the calculator where the journals post when the package carries none of them", () => {
      const parted = failing(checkAgainstBook(withoutJournals, engine));
      for (const cell of ["TrialBalance!EJ21", "TrialBalance!EJ27", "PubBalSht!E14", "PubBalSht!F32", "MnthP&L!B31", "MnthP&L!B33"]) {
        expect(parted).toContain(cell);
      }
      expect(Math.abs(withoutJournals.TrialBalance.EJ91)).toBeLessThanOrEqual(0.01);
    });
  },
  600000,
);
