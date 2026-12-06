// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// se-vat-localisation.test.js — Proves the Self Employed VAT checks name the
// place a break happened, not just that one happened. Each corruption is
// applied to a copy of a real recalculated package via JSZip (the cached
// value overwritten, the formula left in place), and the resulting failure
// set is asserted exactly: a month link fails on its own month and side, a
// quarter column fails on its own row, a VAT box fails on its own box.
//
// Also covers the straddling VAT periods, whose entry sheets reach the VAT
// return without ever touching the books, and the fifth return, whose whole
// quarter falls past the year end on those sheets.
//
// Requires: LibreOffice installed (https://www.libreoffice.org/download/)

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { readFileSync, mkdtempSync, rmSync } from "fs";
import { resolve, dirname, join } from "path";
import { tmpdir } from "os";
import { fileURLToPath } from "url";
import JSZip from "jszip";
import { runMultiFileSpreadsheet, hasLibreOffice, buildSheetMap, readCellValue, loadSharedStrings } from "../lib/spreadsheet-runner.js";
import { generateSpreadsheet } from "../lib/generator.js";
import { loadScenario } from "../lib/scenario-loader.js";
import { calculateExpectedTax } from "../lib/tax/income-tax.js";
import {
  cellWrites as seCellWrites,
  standardReads as seReads,
  multiFileOptions as seOptions,
  checkCompliance as seCheckCompliance,
} from "../products/se.js";
import { parse as parseTOML } from "smol-toml";

const describeCalc = hasLibreOffice() ? describe : describe.skip;

const __dirname = dirname(fileURLToPath(import.meta.url));
const APP_DIR = resolve(__dirname, "..");
const SE_DIR = resolve(APP_DIR, "templates", "se");
const DATA_DIR = resolve(APP_DIR, "data");
const FIXTURES_DIR = resolve(APP_DIR, "test", "fixtures");

// The year the tax year a package was built for opens in, which is the payroll
// year the Employee sheet's start dates are read against.
const seTaxYearStart = (taxData) => new Date(taxData.tax_year.start).getUTCFullYear();

function corruptCellValue(xml, cellRef, newValue) {
  const pattern = new RegExp(`(<c r="${cellRef}"[^>]*>(?:(?!</c>).)*?<v>)([^<]*)(</v>)`, "s");
  if (!pattern.test(xml)) throw new Error(`corruptCellValue: cell ${cellRef} not found in sheet XML`);
  return xml.replace(pattern, (_match, pre, _old, post) => `${pre}${newValue}${post}`);
}

async function readCorruptedCell(savedDir, fileName, sheetName, cellRef, newValue) {
  const zip = await JSZip.loadAsync(readFileSync(resolve(savedDir, fileName)));
  const sheetMap = await buildSheetMap(zip);
  const sheetPath = sheetMap.get(sheetName);
  if (!sheetPath) throw new Error(`readCorruptedCell: sheet ${sheetName} not found in ${fileName}`);
  const xml = await zip.file(sheetPath).async("string");
  zip.file(sheetPath, corruptCellValue(xml, cellRef, newValue));

  const corruptedBuffer = await zip.generateAsync({ type: "nodebuffer" });
  const reloadedZip = await JSZip.loadAsync(corruptedBuffer);
  const sharedStrings = await loadSharedStrings(reloadedZip);
  const reloadedXml = await reloadedZip.file(sheetPath).async("string");
  return readCellValue(reloadedXml, cellRef, sharedStrings);
}

function failureNames(checks) {
  return checks.filter((c) => !c.pass && c.severity !== "warning").map((c) => c.name);
}

// Dating the fifth form on the fourth's own period moves its window back onto
// the year's own last three months while its boxes still carry the straddling
// quarter, leaves the five forms naming four periods, breaks the quarterly
// step into the fifth, takes it off the last period the interface carries,
// leaves its own boxes reading the row it used to name, and puts the fourth's
// three periods on two returns at once.
const SE_FIFTH_ON_FOURTH_FAILURES = [
  "VAT Q5: box 1/3 output VAT (G9) = scenario sales VAT for the quarter",
  "VAT Q5: box 4 input VAT (G15) = scenario purchases VAT for the quarter",
  "VAT Q5: box 7 net purchases (G23) = scenario purchases net for the quarter",
  "VAT Q5: box 1 (G9) = Vatinterface quarter VAT due (G17)",
  "VAT Q5: box 4 (G15) = Vatinterface quarter VAT reclaimed (K17)",
  "VAT Q5: box 7 (G23) = Vatinterface quarter purchases net (I17)",
  "VAT Q5: box 6 (G21) = Vatinterface quarter sales net of VAT",
  "VAT Q5: payment due date (G7) = Vatinterface final date for payment (C17)",
  "VAT: the five returns end on five different periods",
  "VAT: Q5 ends a quarter after Q4",
  "VAT: Q5 ends on the last period the Vatinterface carries",
  "VAT: periods more than one of the five returns declares",
  "VAT: output VAT declared on more than one of the five returns",
];

// Moving the second form one month late breaks the quarterly step on both
// sides of it, leaves two accounting months no quarterly return reaches, and
// puts two more on both the first and the second return.
const SE_SECOND_OFF_QUARTER_FAILURES = [
  "VAT Q2: box 1/3 output VAT (G9) = scenario sales VAT for the quarter",
  "VAT Q2: box 4 input VAT (G15) = scenario purchases VAT for the quarter",
  "VAT Q2: box 7 net purchases (G23) = scenario purchases net for the quarter",
  "VAT Q2: box 1 (G9) = Vatinterface quarter VAT due (G9)",
  "VAT Q2: box 4 (G15) = Vatinterface quarter VAT reclaimed (K9)",
  "VAT Q2: box 7 (G23) = Vatinterface quarter purchases net (I9)",
  "VAT Q2: box 6 (G21) = Vatinterface quarter sales net of VAT",
  "VAT Q2: payment due date (G7) = Vatinterface final date for payment (C9)",
  "VAT: Q2 ends a quarter after Q1",
  "VAT: Q3 ends a quarter after Q2",
  "VAT: Q1-Q4 cover every month of the accounting year",
  "VAT: periods more than one of the five returns declares",
  "VAT: output VAT declared on more than one of the five returns",
];

describeCalc(
  "Self Employed: the VAT chain names where it broke",
  () => {
    let results;
    let taxData;
    let expected;
    let savedDir;

    function checksWithCorruptedCell(resultKey, cellRef, value) {
      const corrupted = { ...results, [resultKey]: { ...results[resultKey], [cellRef]: value } };
      return seCheckCompliance(corrupted, expected, taxData, calculateExpectedTax);
    }

    beforeAll(async () => {
      taxData = parseTOML(readFileSync(resolve(DATA_DIR, "se-2025-2026.toml"), "utf8"));
      const productMeta = parseTOML(readFileSync(resolve(SE_DIR, "meta.toml"), "utf8"));

      const fileBuffers = {};
      for (const templateFile of productMeta.template.files) {
        const templateBuffer = readFileSync(resolve(SE_DIR, templateFile));
        const fileKey = templateFile.replace(".xlsx", "").toLowerCase();
        const sheetsConfig = productMeta.sheets?.[fileKey];
        fileBuffers[templateFile] =
          sheetsConfig && Object.keys(sheetsConfig).length > 0
            ? await generateSpreadsheet(templateBuffer, taxData, sheetsConfig)
            : templateBuffer;
      }

      const scenario = loadScenario(resolve(FIXTURES_DIR, "se-scenario-advanced.toml"));
      expected = { ...scenario, ...scenario.expected };

      savedDir = mkdtempSync(join(tmpdir(), "se-vat-localisation-"));
      results = await runMultiFileSpreadsheet(
        fileBuffers,
        seCellWrites(scenario, seTaxYearStart(taxData)),
        seReads(),
        "Financialaccounts.xlsx",
        {
          ...seOptions(),
          saveRecalculatedTo: savedDir,
        },
      );
    }, 900000);

    afterAll(() => {
      if (savedDir) rmSync(savedDir, { recursive: true, force: true });
    });

    it("carries each month's own sales and purchases VAT onto its interface row", () => {
      const vatinterface = results["Vat.xlsx!Vatinterface"];
      expect(vatinterface.F9).toBeCloseTo(results["Sales.xlsx!Jul"].H1, 6);
      expect(vatinterface.D9).toBeCloseTo(results["Sales.xlsx!Jul"].I1, 6);
      expect(vatinterface.J17).toBeCloseTo(results["Purchases.xlsx!Mar"].H1, 6);
      expect(vatinterface.H17).toBeCloseTo(results["Purchases.xlsx!Mar"].I1, 6);
      expect(vatinterface.F9).toBeGreaterThan(0);
    });

    it("puts the straddling periods on the rows either side of the year", () => {
      const vatinterface = results["Vat.xlsx!Vatinterface"];
      // 4800 gross before the year, then 3600, 1800 and 1200 gross after it,
      // all at 20%.
      expect(vatinterface.D4).toBeCloseTo(4000, 6);
      expect(vatinterface.F4).toBeCloseTo(800, 6);
      expect(vatinterface.D18).toBeCloseTo(3000, 6);
      expect(vatinterface.F18).toBeCloseTo(600, 6);
      expect(vatinterface.H18).toBeCloseTo(200, 6);
      expect(vatinterface.J18).toBeCloseTo(40, 6);
      expect(vatinterface.D19).toBeCloseTo(1500, 6);
      expect(vatinterface.F19).toBeCloseTo(300, 6);
      expect(vatinterface.H19).toBeCloseTo(300, 6);
      expect(vatinterface.J19).toBeCloseTo(60, 6);
      // The third period after the year end, on the entry sheets the fifth
      // quarter needed: 1200 gross sales and 480 gross purchases.
      expect(vatinterface.D20).toBeCloseTo(1000, 6);
      expect(vatinterface.F20).toBeCloseTo(200, 6);
      expect(vatinterface.H20).toBeCloseTo(400, 6);
      expect(vatinterface.J20).toBeCloseTo(80, 6);
    });

    it("reaches the fifth return's boxes without reaching the books", () => {
      const vatinterface = results["Vat.xlsx!Vatinterface"];
      // The fourth return closes the accounting year on the year's own last
      // three months. The fifth is the quarter after it, on the three
      // straddling entry sheet pairs past the year end.
      expect(results["Vat.xlsx!VATQtr4"].G9).toBeCloseTo(vatinterface.G17, 6);
      expect(vatinterface.G17).toBeCloseTo(vatinterface.F15 + vatinterface.F16 + vatinterface.F17, 6);
      expect(results["Vat.xlsx!VATQtr5"].G9).toBeCloseTo(vatinterface.G20, 6);
      expect(vatinterface.G20).toBeCloseTo(vatinterface.F18 + vatinterface.F19 + vatinterface.F20, 6);
      expect(results["Vat.xlsx!VATQtr5"].G9).toBeCloseTo(1100, 6);
      expect(results["Vat.xlsx!VATQtr5"].G15).toBeCloseTo(180, 6);
      expect(results["Profit & Loss Account"].B9).toBeCloseTo(expected.total_sales, 0);
    });

    it("checks the fifth return's boxes against the straddling entries dated in its own window", () => {
      const checks = seCheckCompliance(results, expected, taxData, calculateExpectedTax);
      const boxes = {
        "VAT Q5: box 1/3 output VAT (G9) = scenario sales VAT for the quarter": 1100,
        "VAT Q5: box 4 input VAT (G15) = scenario purchases VAT for the quarter": 180,
        "VAT Q5: box 7 net purchases (G23) = scenario purchases net for the quarter": 900,
      };
      // 6600 gross sales and 1080 gross purchases, entered on the three
      // straddling sheet pairs dated April, May and June after the year end.
      for (const [name, figure] of Object.entries(boxes)) {
        const check = checks.find((c) => c.name === name);
        expect(check, name).toBeDefined();
        expect(check.expected).toBeCloseTo(figure, 6);
        expect(check.actual).toBeCloseTo(figure, 6);
        expect(check.pass).toBe(true);
      }
    });

    it("fails the fifth return's own boxes when its output VAT is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Vat.xlsx", "VATQtr5", "G9", 0);
      expect(value).toBe(0);
      const corrupted = checksWithCorruptedCell("Vat.xlsx!VATQtr5", "G9", value);
      expect(failureNames(corrupted)).toEqual([
        "VAT Q5: box 3 total (G13) = box 1 (G9) + EU acquisitions (G11)",
        "VAT Q5: box 1/3 output VAT (G9) = scenario sales VAT for the quarter",
        "VAT Q5: box 1 (G9) = Vatinterface quarter VAT due (G20)",
      ]);
    });

    it("fails the last straddling row and the quarter it sums when that row is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Vat.xlsx", "Vatinterface", "F20", 0);
      expect(value).toBe(0);
      const corrupted = checksWithCorruptedCell("Vat.xlsx!Vatinterface", "F20", value);
      // The last period the interface carries falls inside the fifth return's
      // window alone, so only that quarter column moves with it.
      expect(failureNames(corrupted)).toEqual([
        "Vatinterface F20: 06Y2 output VAT = the straddling sales entered for that period",
        "Vatinterface G20: quarter output VAT = its three period rows",
      ]);
    });

    it("fails one month and one side when an interface month cell is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Vat.xlsx", "Vatinterface", "F9", 0);
      expect(value).toBe(0);
      const corrupted = checksWithCorruptedCell("Vat.xlsx!Vatinterface", "F9", value);
      expect(failureNames(corrupted)).toEqual([
        "Vatinterface F9: Jul output VAT = Sales.xlsx Jul",
        "Vatinterface G11: quarter output VAT = its three period rows",
      ]);
    });

    it("fails the quarter column and the box it feeds when the interface sum is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Vat.xlsx", "Vatinterface", "G8", 0);
      expect(value).toBe(0);
      const corrupted = checksWithCorruptedCell("Vat.xlsx!Vatinterface", "G8", value);
      expect(failureNames(corrupted)).toEqual([
        "Vatinterface G8: quarter output VAT = its three period rows",
        "VAT Q1: box 1 (G9) = Vatinterface quarter VAT due (G8)",
      ]);
    });

    it("fails the straddling period's own row when it is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Vat.xlsx", "Vatinterface", "D18", 0);
      expect(value).toBe(0);
      const corrupted = checksWithCorruptedCell("Vat.xlsx!Vatinterface", "D18", value);
      // The first straddling row after the year end falls inside the fifth
      // return's window alone, so only that quarter column moves with it.
      expect(failureNames(corrupted)).toEqual([
        "Vatinterface D18: 04Y2 sales net = the straddling sales entered for that period",
        "Vatinterface E20: quarter sales net = its three period rows",
      ]);
    });

    it("fails the cycle when the fifth return is dated on the fourth's period", async () => {
      const fourthEnd = results["Vat.xlsx!VATQtr4"].G5;
      const value = await readCorruptedCell(savedDir, "Vat.xlsx", "VATQtr5", "G5", fourthEnd);
      expect(value).toBe(fourthEnd);
      const corrupted = checksWithCorruptedCell("Vat.xlsx!VATQtr5", "G5", value);
      expect(failureNames(corrupted)).toEqual(SE_FIFTH_ON_FOURTH_FAILURES);
    });

    it("fails the cycle when a middle return is dated a month off its quarter", async () => {
      const oneMonthLate = results["Vat.xlsx!Vatinterface"].B9;
      const value = await readCorruptedCell(savedDir, "Vat.xlsx", "VATQtr2", "G5", oneMonthLate);
      expect(value).toBe(oneMonthLate);
      const corrupted = checksWithCorruptedCell("Vat.xlsx!VATQtr2", "G5", value);
      expect(failureNames(corrupted)).toEqual(SE_SECOND_OFF_QUARTER_FAILURES);
    });
  },
  900000,
);
