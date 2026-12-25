// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// ltd-leases-recalc.test.js — Precision Code Ltd with its quarterly printer
// lease declared a finance lease, written to a package and recalculated in
// LibreOffice. The Leases sheet works out the liability, interest, capital and
// the part due within one year; the HPfinance sheet the hire purchase due
// within one year; the trial balance's rows 16, 40, 41, 79 and 82 take them
// across the cross-file link, and the published balance sheet splits them
// between E19 and E30. The calculator matches the workbook on every cell it
// works out, and a corrupted cached figure flips exactly the checks that read
// it. Rolled forward a year, the published balance sheet's previous year's
// column splits the lease and hire purchase as the calculator closed the
// first year, which the first case ties to the workbook.
//
// Requires: LibreOffice installed (brew install --cask libreoffice).

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { readFileSync, mkdtempSync, rmSync } from "fs";
import { resolve, dirname, join } from "path";
import { tmpdir } from "os";
import { fileURLToPath } from "url";
import JSZip from "jszip";
import { parse as parseTOML } from "smol-toml";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { rollForward } from "../lib/diya-gl-roll-forward.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { resolveInputs } from "../lib/product-workbook.js";
import { runMultiFileSpreadsheet, hasLibreOffice, buildSheetMap, readCellValue, loadSharedStrings } from "../lib/spreadsheet-runner.js";
import { generateSpreadsheet } from "../lib/generator.js";
import { calculateExpectedTax } from "../lib/tax/income-tax.js";
import { checkAgainstBook } from "../bin/reconcile.js";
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

async function recalculate(book, lines, extraReads = {}) {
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
  const reads = standardReads();
  for (const [sheet, cells] of Object.entries(extraReads)) reads[sheet] = [...new Set([...(reads[sheet] || []), ...cells])];
  const dir = mkdtempSync(join(tmpdir(), "ltd-leases-recalc-"));
  const workbook = await runMultiFileSpreadsheet(fileBuffers, inputs.writes, reads, "Financialaccounts.xlsx", {
    ...multiFileOptions(inputs.yearEndMonth),
    saveRecalculatedTo: dir,
  });
  const engine = calculateFromDiyaGl(book, lines, "ltd", inputs.taxData, inputs.scenario);
  return { inputs, workbook, engine, dir };
}

const example = loadDiyaGlData(BOOK_DIR);
const leasedBook = { ...example.book, leases: [PRINTER] };
const leasedLines = example.lines.map((line) =>
  String(line.accountMainID) === "leasing-charges" ? { ...line, "diya-gl:leaseID": PRINTER.leaseID } : line,
);

describeCalc(
  "a Company book with a finance lease, recalculated by LibreOffice",
  () => {
    let inputs;
    let engine;
    let workbook;
    let dir;

    beforeAll(async () => {
      ({ inputs, workbook, engine, dir } = await recalculate(leasedBook, leasedLines));
    }, 600000);

    afterAll(() => {
      if (dir) rmSync(dir, { recursive: true, force: true });
    });

    it("works out the lease on the Leases sheet and carries it to the trial balance and the balance sheet", () => {
      const leases = workbook["Fixedassets.xlsx!Leases"];
      expect(leases.Y15).toBeCloseTo(1618.03, 2);
      expect(leases.W15).toBeCloseTo(1113.47, 2);
      expect(leases.AA15).toBeCloseTo(95.45, 2);
      expect(leases.AC15).toBeCloseTo(534.7, 2);
      expect(workbook["Fixedassets.xlsx!HPfinance"].M2).toBeCloseTo(11350, 2);
      expect(workbook.TrialBalance.EJ41).toBeCloseTo(-(11350 + 534.7), 2);
      expect(workbook.PubBalSht.E19).toBeCloseTo(11350 + 534.7, 2);
      expect(workbook.PubBalSht.E30).toBeCloseTo(33650 + 1113.47 - 534.7, 2);
      expect(workbook.PubBalSht.F33).toBeCloseTo(workbook.PubBalSht.F39, 2);
      expect(Math.abs(workbook.TrialBalance.EJ91)).toBeLessThanOrEqual(0.01);
    });

    it("matches the calculator on every cell it works out", () => {
      expect(failing(checkAgainstBook(workbook, engine))).toEqual([]);
    });

    it("passes every package check on the intact workbook", () => {
      expect(failingErrors(checkCompliance(workbook, inputs.scenario, inputs.taxData, calculateExpectedTax))).toEqual([]);
    });

    it("fails the balance sheet's two creditor lines when the cached part due within one year is corrupted via JSZip", async () => {
      const value = await corruptedCachedValue(dir, "Fixedassets.xlsx", "Leases", "AC15", 9999);
      expect(value).toBe(9999);
      const corrupted = { ...workbook, "Fixedassets.xlsx!Leases": { ...workbook["Fixedassets.xlsx!Leases"], AC15: value } };
      expect(failingErrors(checkCompliance(corrupted, inputs.scenario, inputs.taxData, calculateExpectedTax))).toEqual([
        "Published balance sheet: creditors due after more than one year = the secured loan, hire purchase and leases, less the parts due within one year",
        "Published balance sheet: bank loans and overdraft = overdrawn statement accounts plus loans and finance leases due within one year",
      ]);
    });
  },
  600000,
);

describeCalc(
  "the same book rolled forward a year, recalculated by LibreOffice",
  () => {
    const rateData = parseTOML(readFileSync(resolve(ROOT, "app", "data", "ltd-2027.toml"), "utf8"));
    const rolled = rollForward(leasedBook, leasedLines, rateData);
    let first;
    let second;

    beforeAll(async () => {
      const inputs = await resolveInputs(leasedBook, leasedLines, {});
      first = calculateFromDiyaGl(leasedBook, leasedLines, "ltd", inputs.taxData, inputs.scenario);
      second = await recalculate(rolled.book, rolled.lines, { PubBalSht: ["A19", "A30"] });
    }, 600000);

    afterAll(() => {
      if (second?.dir) rmSync(second.dir, { recursive: true, force: true });
    });

    it("opens with the first year's part of the lease and hire purchase due within one year", () => {
      expect(second.workbook["Fixedassets.xlsx!HPfinance"].N2).toBeCloseTo(first["Fixedassets.xlsx!HPfinance"].M2, 2);
      expect(second.workbook["Fixedassets.xlsx!Leases"].AH15).toBeCloseTo(first["Fixedassets.xlsx!Leases"].AC15, 2);
      expect(second.workbook["Fixedassets.xlsx!HPfinance"].E2).toBe(0);
    });

    it("prints the first year's creditor lines in the previous year's column of the balance sheet", () => {
      expect(second.workbook.PubBalSht.A19).toBeCloseTo(first.PubBalSht.E19, 2);
      expect(second.workbook.PubBalSht.A30).toBeCloseTo(first.PubBalSht.E30, 2);
    });

    it("matches the calculator on every cell it works out", () => {
      expect(failing(checkAgainstBook(second.workbook, second.engine))).toEqual([]);
      expect(Math.abs(second.workbook.TrialBalance.EJ91)).toBeLessThanOrEqual(0.01);
    });
  },
  600000,
);
