// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// ltd-pay-run-recalc.test.js — a Company pay run with a student loan, both
// pensions, Statutory Maternity Pay, Class 1A NI, an Employment Allowance
// claim and a pension payment coded PN, written to a package and
// recalculated in LibreOffice. The Payslips columns, WagesInterface and the
// trial balance carry each figure, every cell the calculator works out
// matches the recalculated workbook's, and the compliance checks pass.
//
// Requires: LibreOffice installed (brew install --cask libreoffice).

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { readFileSync, mkdtempSync, rmSync } from "fs";
import { resolve, dirname, join } from "path";
import { tmpdir } from "os";
import { fileURLToPath } from "url";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { resolveInputs } from "../lib/product-workbook.js";
import { runMultiFileSpreadsheet, hasLibreOffice } from "../lib/spreadsheet-runner.js";
import { generateSpreadsheet } from "../lib/generator.js";
import { calculateExpectedTax } from "../lib/tax/income-tax.js";
import { checkAgainstBook } from "../bin/reconcile.js";
import { standardReads, multiFileOptions, checkCompliance } from "../products/ltd.js";
import { payRunBook, PAY_RUN, SMP_RECOVERED } from "./helpers/ltd-pay-run.js";

const describeCalc = hasLibreOffice() ? describe : describe.skip;

const __dirname = dirname(fileURLToPath(import.meta.url));
const LTD_DIR = resolve(__dirname, "..", "templates", "ltd");

const failing = (checks) => checks.filter((check) => !check.pass).map((check) => `${check.name}: ${check.actual} != ${check.expected}`);

describeCalc(
  "a Company pay run with loans, pensions, statutory pay and Class 1A, recalculated by LibreOffice",
  () => {
    const { book, lines } = payRunBook();
    let inputs;
    let engine;
    let workbook;
    let dir;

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
      dir = mkdtempSync(join(tmpdir(), "ltd-pay-run-recalc-"));
      workbook = await runMultiFileSpreadsheet(fileBuffers, inputs.writes, standardReads(), "Financialaccounts.xlsx", {
        ...multiFileOptions(inputs.yearEndMonth),
        saveRecalculatedTo: dir,
      });
      engine = calculateFromDiyaGl(book, lines, "ltd", inputs.taxData, inputs.scenario);
    }, 600000);

    afterAll(() => {
      if (dir) rmSync(dir, { recursive: true, force: true });
    });

    it("carries the April figures into WagesInterface", () => {
      const wages = workbook.WagesInterface;
      expect(wages.M4 + wages.M17).toBeCloseTo(PAY_RUN.studentLoan, 2);
      expect(wages.F4 + wages.F17).toBeCloseTo(PAY_RUN.pensionEmployee, 2);
      expect(wages.N4 + wages.N17).toBeCloseTo(PAY_RUN.pensionEmployer, 2);
      expect(wages.O4).toBeCloseTo(PAY_RUN.class1ANI, 2);
      expect(wages.I4).toBeCloseTo(SMP_RECOVERED, 2);
      expect(wages.P4).toBeGreaterThan(0);
    });

    it("pays the pension contributions due on row 30 and balances the trial balance", () => {
      expect(workbook.TrialBalance.EJ30).toBeCloseTo(PAY_RUN.pensionPaid - PAY_RUN.pensionEmployee - PAY_RUN.pensionEmployer, 2);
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
