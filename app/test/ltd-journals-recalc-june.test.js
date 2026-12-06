// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// ltd-journals-recalc-june.test.js — the Company book with a year-end accrual
// and a prepayment, moved three months to a June year end, written onto the
// committed June package and recalculated in LibreOffice. The Journals sheet
// counts its months from that package's own period start, so the year-end
// journals land on the June column of the trial balance, every cell the
// calculator works out matches the recalculated workbook's, and the
// compliance checks pass.
//
// Requires: LibreOffice installed (brew install --cask libreoffice).

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { readFileSync, readdirSync, mkdtempSync, rmSync } from "fs";
import { resolve, dirname, join } from "path";
import { tmpdir } from "os";
import { fileURLToPath } from "url";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { resolveInputs } from "../lib/product-workbook.js";
import { runMultiFileSpreadsheet, hasLibreOffice } from "../lib/spreadsheet-runner.js";
import { calculateExpectedTax } from "../lib/tax/income-tax.js";
import { checkAgainstBook } from "../bin/reconcile.js";
import { standardReads, multiFileOptions, checkCompliance } from "../products/ltd.js";

const describeCalc = hasLibreOffice() ? describe : describe.skip;

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..", "..");
const ACCRUALS_DIR = resolve(ROOT, "examples", "brickwork-pro-accruals", "ltd");

const failing = (checks) => checks.filter((check) => !check.pass).map((check) => `${check.name}: ${check.actual} != ${check.expected}`);

describeCalc(
  "a Company book with journals and a June year end, recalculated by LibreOffice",
  () => {
    const { book, lines } = loadDiyaGlData(ACCRUALS_DIR, "+P3M");
    let inputs;
    let engine;
    let workbook;
    let dir;

    beforeAll(async () => {
      inputs = await resolveInputs(book, lines, {});
      const packageDir = resolve(ROOT, "packages", inputs.dirName);
      const fileBuffers = {};
      for (const name of readdirSync(packageDir).filter((entry) => entry.endsWith(".xlsx"))) {
        fileBuffers[name] = readFileSync(resolve(packageDir, name));
      }
      dir = mkdtempSync(join(tmpdir(), "ltd-journals-recalc-june-"));
      workbook = await runMultiFileSpreadsheet(fileBuffers, inputs.writes, standardReads(), "Financialaccounts.xlsx", {
        ...multiFileOptions(inputs.yearEndMonth),
        saveRecalculatedTo: dir,
      });
      engine = calculateFromDiyaGl(book, lines, "ltd", inputs.taxData, inputs.scenario);
    }, 600000);

    afterAll(() => {
      if (dir) rmSync(dir, { recursive: true, force: true });
    });

    it("is a June package", () => {
      expect(inputs.yearEndMonth).toBe(6);
      expect(inputs.dirName).toContain("2026-06-30");
    });

    it("posts the prepayment and the accrual to rows 21 and 27 and the published balance sheet", () => {
      expect(workbook.TrialBalance.EJ21).toBeCloseTo(900, 2);
      // The accountancy fee accrual (1,500.00) and the holiday pay accrual (600.00).
      expect(workbook.TrialBalance.EJ27).toBeCloseTo(-2100, 2);
      expect(workbook.PubBalSht.E14).toBeCloseTo(900, 2);
      expect(workbook.PubBalSht.F32).toBeCloseTo(2100, 2);
      expect(Math.abs(workbook.TrialBalance.EJ91)).toBeLessThanOrEqual(0.01);
    });

    it("matches the calculator on every cell it works out", () => {
      expect(failing(checkAgainstBook(workbook, engine))).toEqual([]);
    });

    it("passes every compliance check", () => {
      const checks = checkCompliance(workbook, { ...inputs.scenario, ...inputs.scenario.expected }, inputs.taxData, calculateExpectedTax);
      expect(failing(checks)).toEqual([]);
    });
  },
  600000,
);
