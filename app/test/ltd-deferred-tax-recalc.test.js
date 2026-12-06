// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// ltd-deferred-tax-recalc.test.js — BrickWork Pro Ltd under FRS 102 Section
// 1A, written to a package and recalculated in LibreOffice. Admin!F23 names
// the framework; CorporationTax K41 to K43 work the timing difference off the
// asset schedule across the cross-file link, its rate and the provision;
// trial balance rows 45 and 50 carry the provision and the charge, PubP&L
// F50 the tax with it, PubBalSht F27 and PubNotes note 6 the provision; and
// the calculator matches the workbook on every cell it works out.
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
import { accountsFacts } from "../lib/accounts-facts.js";
import { checkAgainstBook } from "../bin/reconcile.js";
import { standardReads, multiFileOptions } from "../products/ltd.js";

const describeCalc = hasLibreOffice() ? describe : describe.skip;

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..", "..");
const LTD_DIR = resolve(ROOT, "app", "templates", "ltd");
const BOOK_DIR = resolve(ROOT, "examples", "brickwork-pro", "ltd-vat");

const failing = (checks) => checks.filter((check) => !check.pass).map((check) => check.name);

describeCalc(
  "a Company book under FRS 102 Section 1A with a deferred tax liability, recalculated by LibreOffice",
  () => {
    const example = loadDiyaGlData(BOOK_DIR);
    const book = {
      ...example.book,
      entityInformation: { ...example.book.entityInformation, "diya-gl:accountsFramework": "frs102-section-1a" },
    };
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
      const dir = mkdtempSync(join(tmpdir(), "ltd-deferred-tax-recalc-"));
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

    it("provides the deferred tax the timing difference gives, and the accounts still balance", () => {
      const ct = workbook.CorporationTax;
      expect(ct.K41).toBeGreaterThan(0);
      expect(ct.K43).toBeCloseTo(Math.round(ct.K41 * ct.K42 * 100) / 100, 2);
      expect(workbook.TrialBalance.EJ45).toBeCloseTo(-ct.K43, 2);
      expect(workbook.TrialBalance.EJ50).toBeCloseTo(ct.K43, 2);
      expect(workbook["PubP&L"].F50).toBeCloseTo(ct.K35 + ct.K43, 2);
      expect(workbook.PubBalSht.F27).toBeCloseTo(ct.K43, 2);
      expect(workbook.PubNotes.D57).toBeCloseTo(ct.K43, 2);
      expect(workbook.PubBalSht.F33).toBeCloseTo(workbook.PubBalSht.F39, 2);
      expect(Math.abs(workbook.TrialBalance.EJ91)).toBeLessThanOrEqual(0.01);
    });

    it("matches the calculator on every cell it works out", () => {
      expect(failing(checkAgainstBook(workbook, engine))).toEqual([]);
    });

    it("files the provision as deferred tax", () => {
      expect(accountsFacts(engine).frs102.deferredTax.value).toBeCloseTo(workbook.CorporationTax.K43, 2);
    });
  },
  600000,
);
