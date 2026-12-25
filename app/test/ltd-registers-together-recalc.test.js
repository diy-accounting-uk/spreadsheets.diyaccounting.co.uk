// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// ltd-registers-together-recalc.test.js — Precision Code Ltd with every
// register at once: closing stock valued below cost, an impaired laptop, a
// goodwill purchase and a trademark carried forward, a printer on a finance
// lease, the book's two HP agreements and a two-year bank loan. Written to a
// package and recalculated in LibreOffice, the workbook matches the calculator
// on every cell, files each register to its own line, and the tax computation
// adds back goodwill's amortisation, leaves out the trademark's, and allows
// the lease's depreciation as SP3/91 relief.
//
// Requires: LibreOffice installed (brew install --cask libreoffice).

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { readFileSync, mkdtempSync, rmSync } from "fs";
import { resolve, dirname, join } from "path";
import { tmpdir } from "os";
import { fileURLToPath } from "url";
import JSZip from "jszip";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { resolveInputs } from "../lib/product-workbook.js";
import { runMultiFileSpreadsheet, hasLibreOffice, buildSheetMap, readCellValue, loadSharedStrings } from "../lib/spreadsheet-runner.js";
import { generateSpreadsheet } from "../lib/generator.js";
import { calculateExpectedTax } from "../lib/tax/income-tax.js";
import { checkAgainstBook } from "../bin/reconcile.js";
import { standardReads, multiFileOptions, checkCompliance } from "../products/ltd.js";
import {
  CLOSING_SELLING_PRICE,
  GOODWILL_AMORTISATION,
  IMPAIRMENT,
  INTANGIBLES_CARRIED,
  LOAN,
  TRADEMARK_AMORTISATION,
  YEAR_AMORTISATION,
  withRegisters,
} from "./helpers/ltd-every-register.js";

const describeCalc = hasLibreOffice() ? describe : describe.skip;

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..", "..");
const LTD_DIR = resolve(ROOT, "app", "templates", "ltd");
const BOOK_DIR = resolve(ROOT, "examples", "precision-code-ltd", "full");

const failing = (checks) => checks.filter((check) => !check.pass).map((check) => check.name);
const failingErrors = (checks) => checks.filter((check) => !check.pass && check.severity !== "warning").map((check) => check.name);

async function corruptedCachedValue(dir, fileName, sheetName, cellRef, value) {
  const zip = await JSZip.loadAsync(readFileSync(resolve(dir, fileName)));
  const sheetPath = (await buildSheetMap(zip)).get(sheetName);
  const xml = await zip.file(sheetPath).async("string");
  const pattern = new RegExp(`(<c r="${cellRef}"[^>]*>(?:(?!</c>).)*?<v>)([^<]*)(</v>)`, "s");
  if (!pattern.test(xml)) throw new Error(`no cached value at ${sheetName}!${cellRef}`);
  zip.file(
    sheetPath,
    xml.replace(pattern, (_m, pre, _old, post) => `${pre}${value}${post}`),
  );
  const reloaded = await JSZip.loadAsync(await zip.generateAsync({ type: "nodebuffer" }));
  return readCellValue(await reloaded.file(sheetPath).async("string"), cellRef, await loadSharedStrings(reloaded));
}

describeCalc(
  "a Company book with every register at once, recalculated by LibreOffice",
  () => {
    const example = loadDiyaGlData(BOOK_DIR);
    const { book, lines } = withRegisters(example);
    let inputs;
    let engine;
    let workbook;
    let dir;
    let base;

    beforeAll(async () => {
      const recalculate = async (bookIn, linesIn, saveTo) => {
        const resolved = await resolveInputs(bookIn, linesIn, {});
        const fileBuffers = {};
        for (const templateFile of resolved.templateFiles) {
          const templateBuffer = readFileSync(resolve(LTD_DIR, templateFile));
          const sheetsConfig = resolved.productMeta.sheets?.[templateFile.replace(/\.(xlsx|docx)$/, "").toLowerCase()];
          fileBuffers[templateFile] =
            sheetsConfig && Object.keys(sheetsConfig).length > 0
              ? await generateSpreadsheet(templateBuffer, resolved.taxData, sheetsConfig)
              : templateBuffer;
        }
        const result = await runMultiFileSpreadsheet(fileBuffers, resolved.writes, standardReads(), "Financialaccounts.xlsx", {
          ...multiFileOptions(resolved.yearEndMonth),
          ...(saveTo ? { saveRecalculatedTo: saveTo } : {}),
        });
        return { resolved, result };
      };
      dir = mkdtempSync(join(tmpdir(), "ltd-registers-together-recalc-"));
      const together = await recalculate(book, lines, dir);
      inputs = together.resolved;
      workbook = together.result;
      base = (await recalculate(example.book, example.lines)).result;
      engine = calculateFromDiyaGl(book, lines, "ltd", inputs.taxData, inputs.scenario);
    }, 900000);

    afterAll(() => {
      if (dir) rmSync(dir, { recursive: true, force: true });
    });

    it("matches the calculator on every cell it works out", () => {
      expect(failing(checkAgainstBook(workbook, engine))).toEqual([]);
    });

    it("passes every package check on the intact workbook", () => {
      expect(failingErrors(checkCompliance(workbook, inputs.scenario, inputs.taxData, calculateExpectedTax))).toEqual([]);
    });

    it("balances the trial balance and the published balance sheet", () => {
      expect(Math.abs(workbook.TrialBalance.EJ91)).toBeLessThanOrEqual(0.01);
      expect(workbook.PubBalSht.F33).toBeCloseTo(workbook.PubBalSht.F39, 2);
    });

    it("files closing stock at its selling price, which is below cost", () => {
      expect(base.PubBalSht.E10).toBeCloseTo(example.book.stock.closingValue, 2);
      expect(workbook.PubBalSht.E10).toBeCloseTo(CLOSING_SELLING_PRICE, 2);
    });

    it("files the intangible assets at cost less amortisation", () => {
      expect(base.PubBalSht.F8).toBeCloseTo(0, 2);
      expect(workbook.PubBalSht.F8).toBeCloseTo(INTANGIBLES_CARRIED, 2);
      expect(workbook["Fixedassets.xlsx!Intangibles"].N15).toBeCloseTo(YEAR_AMORTISATION, 2);
    });

    it("adds back goodwill's amortisation and leaves out the trademark's, which is relieved as debited", () => {
      expect(workbook["MnthP&L"].B38).toBeCloseTo(YEAR_AMORTISATION, 2);
      expect(workbook["Fixedassets.xlsx!Intangibles"].T15).toBeCloseTo(TRADEMARK_AMORTISATION, 2);
      expect(workbook.CorporationTax.I7).toBeCloseTo(GOODWILL_AMORTISATION, 2);
    });

    it("adds back depreciation less the lease's SP3/91 relief, and totals the add-backs", () => {
      const ct = workbook.CorporationTax;
      const pl = workbook["MnthP&L"];
      expect(ct.I7).toBeCloseTo(pl.B38 - workbook["Fixedassets.xlsx!Intangibles"].T15, 2);
      expect(ct.I8).toBeCloseTo(pl.B40 - workbook["Fixedassets.xlsx!Schedule"].AF1, 2);
      // The van is sold for 172 less than its book value.
      expect(ct.I6).toBeCloseTo(172, 2);
      expect(ct.K10).toBeCloseTo(ct.I6 + ct.I7 + ct.I8 + ct.I9, 2);
    });

    it("adds the impairment to the depreciation added back", () => {
      const leaseDepreciation = workbook["Fixedassets.xlsx!Schedule"].AF1 - base["Fixedassets.xlsx!Schedule"].AF1;
      expect(leaseDepreciation).toBeGreaterThan(0);
      expect(workbook["MnthP&L"].B40 - base["MnthP&L"].B40).toBeCloseTo(IMPAIRMENT + leaseDepreciation, 2);
      expect(workbook.CorporationTax.I8 - base.CorporationTax.I8).toBeCloseTo(IMPAIRMENT, 2);
    });

    it("takes the exempt arrangement fee gross on the Purchases sheet, with no input VAT", () => {
      const april = workbook["Purchases.xlsx!Apr"];
      const baseApril = base["Purchases.xlsx!Apr"];
      expect(april.G1 - baseApril.G1).toBeCloseTo(0, 6);
      expect(april.H1 - baseApril.H1).toBeCloseTo(LOAN.arrangementFees, 6);
    });

    it("fails the corporation tax add-back check when the cached depreciation add-back is corrupted via JSZip", async () => {
      const value = await corruptedCachedValue(dir, "Financialaccounts.xlsx", "CorporationTax", "I8", 99999);
      expect(value).toBe(99999);
      const corrupted = { ...workbook, CorporationTax: { ...workbook.CorporationTax, I8: value } };
      expect(failing(checkAgainstBook(corrupted, engine))).toEqual(["CorporationTax!I8"]);
    });

    it("fails the goodwill add-back checks when the cached goodwill add-back is corrupted via JSZip", async () => {
      const value = await corruptedCachedValue(dir, "Financialaccounts.xlsx", "CorporationTax", "I7", YEAR_AMORTISATION);
      expect(value).toBe(YEAR_AMORTISATION);
      const corrupted = { ...workbook, CorporationTax: { ...workbook.CorporationTax, I7: value } };
      expect(failing(checkAgainstBook(corrupted, engine))).toEqual(["CorporationTax!I7"]);
      expect(failingErrors(checkCompliance(corrupted, inputs.scenario, inputs.taxData, calculateExpectedTax))).toEqual([
        "CT: goodwill add-back = P&L goodwill written off less the amortisation of other intangibles",
        "CT: add-backs = result of disposals + depreciation + goodwill + entertainment",
        "Accounting profit to tax profit bridge closes to zero",
      ]);
    });
  },
  900000,
);
