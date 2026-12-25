// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// ltd-lessee-relief-recalc.test.js — Precision Code Ltd with its quarterly
// printer lease on the balance sheet, written to a package and recalculated
// in LibreOffice twice. As a finance lease that is not a long funding lease,
// the lessee claims no capital allowances and its depreciation is allowable
// (SP3/91): the Schedule marks the asset in column AF, keeps it out of the
// pool, and the Corporation Tax working sheet adds back only the rest of the
// depreciation. Ownership does not pass, so the asset depreciates over the
// three-year term. As a long funding lease (CAA 2001 s.70G), the asset joins
// the pool and its depreciation is added back. The calculator matches the
// workbook on every cell it works out, and a corrupted cached figure flips
// exactly the checks that read it.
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
import { leaseAtCommencement } from "../lib/leases.js";
import { standardReads, multiFileOptions, checkCompliance } from "../products/ltd.js";

const describeCalc = hasLibreOffice() ? describe : describe.skip;

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..", "..");
const LTD_DIR = resolve(ROOT, "app", "templates", "ltd");
const BOOK_DIR = resolve(ROOT, "examples", "precision-code-ltd", "full");

const PRINTER = {
  leaseID: "LS-PRINTER",
  description: "Office printer",
  assetClass: "computerTechnology",
  commencementDate: "2025-04-10",
  termMonths: 36,
  payment: 150,
  paymentFrequency: "quarterly",
  paymentTiming: "advance",
  discountRate: 0.08,
  classification: "finance",
};
const ASSET_COST = 1618.03;
const ADD_BACK = [
  "CT: depreciation add-back = P&L depreciation less that of leased assets without allowances",
  "CT: add-backs = result of disposals + depreciation + goodwill + entertainment",
  "Accounting profit to tax profit bridge closes to zero",
];
const NO_LEASED_ASSET = "Fixed assets: no leased asset without allowances, so the Schedule's AF1 and AG1 are nil";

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

async function recalculated(lease) {
  const example = loadDiyaGlData(BOOK_DIR);
  const book = { ...example.book, leases: [lease] };
  const lines = example.lines.map((line) =>
    String(line.accountMainID) === "leasing-charges" ? { ...line, "diya-gl:leaseID": lease.leaseID } : line,
  );
  const inputs = await resolveInputs(book, lines, {});
  const fileBuffers = {};
  for (const templateFile of inputs.templateFiles) {
    const templateBuffer = readFileSync(resolve(LTD_DIR, templateFile));
    const sheetsConfig = inputs.productMeta.sheets?.[templateFile.replace(/\.(xlsx|docx)$/, "").toLowerCase()];
    fileBuffers[templateFile] =
      sheetsConfig && Object.keys(sheetsConfig).length > 0
        ? await generateSpreadsheet(templateBuffer, inputs.taxData, sheetsConfig)
        : templateBuffer;
  }
  const dir = mkdtempSync(join(tmpdir(), "ltd-lessee-relief-recalc-"));
  const workbook = await runMultiFileSpreadsheet(fileBuffers, inputs.writes, standardReads(), "Financialaccounts.xlsx", {
    ...multiFileOptions(inputs.yearEndMonth),
    saveRecalculatedTo: dir,
  });
  const engine = calculateFromDiyaGl(book, lines, "ltd", inputs.taxData, inputs.scenario);
  return { inputs, workbook, engine, dir };
}

const complianceOf = (run, workbook = run.workbook) =>
  failingErrors(checkCompliance(workbook, run.inputs.scenario, run.inputs.taxData, calculateExpectedTax));

describeCalc(
  "a lessee's relief on a leased asset, recalculated by LibreOffice",
  () => {
    let plain;
    let funded;

    beforeAll(async () => {
      [plain, funded] = await Promise.all([recalculated(PRINTER), recalculated({ ...PRINTER, termMonths: 96, longFunding: true })]);
    }, 900000);

    afterAll(() => {
      for (const run of [plain, funded]) if (run?.dir) rmSync(run.dir, { recursive: true, force: true });
    });

    it("depreciates the asset over the three-year term, keeps it out of the pool and adds none of its depreciation back", () => {
      const schedule = plain.workbook["Fixedassets.xlsx!Schedule"];
      const ct = plain.workbook.CorporationTax;
      expect(schedule.AF1).toBeCloseTo(ASSET_COST / 3, 1);
      expect(schedule.AG1).toBeCloseTo(ASSET_COST - ASSET_COST / 3, 1);
      expect(ct.I8).toBeCloseTo(plain.workbook["MnthP&L"].B40 - schedule.AF1, 2);
      expect(schedule.AI1).toBeGreaterThanOrEqual(schedule.AG1 - 0.005);
      expect(ct.K41).toBeCloseTo(schedule.K1 - schedule.AI1 - schedule.S1, 2);
    });

    it("puts a long funding lease's asset in the pool and adds its depreciation back", () => {
      const schedule = funded.workbook["Fixedassets.xlsx!Schedule"];
      const plainSchedule = plain.workbook["Fixedassets.xlsx!Schedule"];
      expect(schedule.AF1).toBe(0);
      expect(schedule.S1 - plainSchedule.S1).toBeCloseTo(leaseAtCommencement(funded.inputs.scenario.leases[0]).assetCost, 1);
      expect(funded.workbook.CorporationTax.I8).toBeCloseTo(funded.workbook["MnthP&L"].B40, 2);
    });

    it("matches the calculator on every cell it works out", () => {
      expect(failing(checkAgainstBook(plain.workbook, plain.engine))).toEqual([]);
      expect(failing(checkAgainstBook(funded.workbook, funded.engine))).toEqual([]);
    });

    it("passes every package check on both intact workbooks", () => {
      expect(complianceOf(plain)).toEqual([]);
      expect(complianceOf(funded)).toEqual([]);
    });

    it("fails the add-back checks and the profit bridge when the cached add-back is corrupted via JSZip", async () => {
      const value = await corruptedCachedValue(plain.dir, "Financialaccounts.xlsx", "CorporationTax", "I8", 99999);
      expect(value).toBe(99999);
      const corrupted = { ...plain.workbook, CorporationTax: { ...plain.workbook.CorporationTax, I8: value } };
      expect(complianceOf(plain, corrupted)).toEqual(ADD_BACK);
    });

    it("fails the nil check and the add-back check when a long funding book's cached AF1 is corrupted via JSZip", async () => {
      const value = await corruptedCachedValue(funded.dir, "Fixedassets.xlsx", "Schedule", "AF1", 500);
      expect(value).toBe(500);
      const corrupted = {
        ...funded.workbook,
        "Fixedassets.xlsx!Schedule": { ...funded.workbook["Fixedassets.xlsx!Schedule"], AF1: value },
      };
      expect(complianceOf(funded, corrupted)).toEqual([NO_LEASED_ASSET, ADD_BACK[0]]);
    });
  },
  900000,
);
