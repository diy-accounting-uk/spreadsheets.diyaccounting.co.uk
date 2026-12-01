// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// ltd-leases-recalc.test.js — BrickWork Pro Ltd with a finance lease on an
// excavator, written to a package and recalculated in LibreOffice. The
// Leases sheet of Fixedassets.xlsx works the liability at commencement, the
// year's interest, the liability carried forward and its part due within one
// year; the Schedule carries the asset on a new plant row marked Lease,
// depreciated over the lease term and claiming no allowance; the trial
// balance moves the rentals off leasing charges into the liability and the
// interest, and the current part to row 41; the published balance sheet
// shows it in E19; and the calculator matches the workbook on every cell it
// works out.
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
import { checkAgainstBook } from "../bin/reconcile.js";
import { standardReads, multiFileOptions } from "../products/ltd.js";
import { leaseBook } from "./fixtures/lease-book.js";

const describeCalc = hasLibreOffice() ? describe : describe.skip;

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..", "..");
const LTD_DIR = resolve(ROOT, "app", "templates", "ltd");

const failing = (checks) => checks.filter((check) => !check.pass).map((check) => check.name);

describeCalc(
  "a Company book with a finance lease, recalculated by LibreOffice",
  () => {
    const { book, lines } = leaseBook();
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
      const dir = mkdtempSync(join(tmpdir(), "ltd-leases-recalc-"));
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

    it("works the lease's liability, interest and current part on the Leases sheet", () => {
      const leases = workbook["Fixedassets.xlsx!Leases"];
      // 36 payments of 500 in arrears at 0.5% a month.
      expect(leases.S8).toBeCloseTo(16435.51, 2);
      expect(leases.T8).toBeCloseTo(16735.51, 2);
      // Nine months run to 31 March 2026: the liability grows by its interest
      // and falls by the 4,500 paid.
      expect(leases.AD19).toBeCloseTo(leases.S19 + leases.AE19 - 4500, 2);
      expect(leases.AC19).toBe(4500);
      expect(leases.AH19).toBe(300);
      expect(leases.AG19).toBeGreaterThan(0);
      expect(leases.AG19).toBeLessThan(leases.AD19);
    });

    it("puts the asset on the Schedule over the lease term, with no allowance", () => {
      const schedule = workbook["Fixedassets.xlsx!Schedule"];
      expect(schedule.T1).toBeCloseTo(16735.51 / 3, 2);
      expect(schedule.N1).toBeCloseTo(16735.51 - 16735.51 / 3, 2);
      expect(engine["Fixedassets.xlsx!Schedule"].Q1).toBeCloseTo(schedule.Q1, 2);
    });

    it("moves the rentals and the current part through the trial balance, which still balances", () => {
      const tb = workbook.TrialBalance;
      const leases = workbook["Fixedassets.xlsx!Leases"];
      expect(tb.EJ41).toBeCloseTo(-leases.AG19, 2);
      expect(workbook.PubBalSht.E19).toBeCloseTo(leases.AG19, 2);
      expect(workbook.PubBalSht.E30).toBeCloseTo(leases.AD19 - leases.AG19, 2);
      expect(workbook.PubBalSht.F33).toBeCloseTo(workbook.PubBalSht.F39, 2);
      expect(Math.abs(tb.EJ91)).toBeLessThanOrEqual(0.01);
    });

    it("matches the calculator on every cell it works out", () => {
      expect(failing(checkAgainstBook(workbook, engine))).toEqual([]);
    });
  },
  600000,
);
