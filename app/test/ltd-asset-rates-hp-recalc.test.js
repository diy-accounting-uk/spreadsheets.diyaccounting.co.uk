// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// ltd-asset-rates-hp-recalc.test.js — Precision Code Ltd with a laptop brought
// forward at a depreciation rate of its own, and the test rig its first hire
// purchase agreement pays for declared a fixture with a rate of its own,
// written to a package and recalculated in LibreOffice. The Schedule
// depreciates each asset at its own rate, on its own class block; the package
// reads the laptop back unchanged. The hire purchase rows split each monthly
// payment into the capital the amount financed repays and the finance charge,
// interest and admin charges together. The calculator matches the workbook on
// every cell it works out, and a corrupted cached capital repayment flips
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
import { extractBook, extractLines } from "../lib/xlsx-exporter.js";
import { workbookSetFromDirectory } from "../lib/workbook-set.js";
import { standardReads, multiFileOptions, checkCompliance, CELL_MAP } from "../products/ltd.js";

const describeCalc = hasLibreOffice() ? describe : describe.skip;

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..", "..");
const LTD_DIR = resolve(ROOT, "app", "templates", "ltd");
const BOOK_DIR = resolve(ROOT, "examples", "precision-code-ltd", "full");

const LAPTOP_RATE = 0.5;
const RIG = { assetID: "LTD-FA-5", class: "fixturesFittings", description: "Test rig", cost: 13000, depreciationRate: 0.2 };
const RIG_ENTRY = "TXN-0904";
const CAPITAL_REPAYMENT = [
  "HP: first agreement capital and interest split sums to the monthly payment",
  "HP: first agreement capital repayments over its term = the amount financed",
];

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

async function recalculated() {
  const example = loadDiyaGlData(BOOK_DIR);
  const fixedAssets = example.book.fixedAssets.map((asset) =>
    asset.class === "computerTechnology" ? { ...asset, depreciationRate: LAPTOP_RATE } : asset,
  );
  const book = { ...example.book, fixedAssets: [...fixedAssets, RIG] };
  const lines = example.lines.map((line) => (line.entryNumber === RIG_ENTRY ? { ...line, "diya-gl:assetID": RIG.assetID } : line));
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
  const dir = mkdtempSync(join(tmpdir(), "ltd-asset-rates-hp-recalc-"));
  const workbook = await runMultiFileSpreadsheet(fileBuffers, inputs.writes, standardReads(), "Financialaccounts.xlsx", {
    ...multiFileOptions(inputs.yearEndMonth),
    saveRecalculatedTo: dir,
  });
  const engine = calculateFromDiyaGl(book, lines, "ltd", inputs.taxData, inputs.scenario);
  return { book, inputs, workbook, engine, dir };
}

const complianceOf = (run, workbook = run.workbook) =>
  failingErrors(checkCompliance(workbook, run.inputs.scenario, run.inputs.taxData, calculateExpectedTax));

describeCalc(
  "an asset's own depreciation rate and class, and the hire purchase finance charge, recalculated by LibreOffice",
  () => {
    let run;

    beforeAll(async () => {
      run = await recalculated();
    }, 900000);

    afterAll(() => {
      if (run?.dir) rmSync(run.dir, { recursive: true, force: true });
    });

    it("depreciates the laptop at its own rate and the rig at its own rate on the fixtures block", () => {
      const schedule = run.workbook["Fixedassets.xlsx!Schedule"];
      // The laptop: 3,000 at 50%, inside the 2,730 it has left to depreciate.
      expect(schedule.I41).toBeCloseTo(3000 * LAPTOP_RATE, 2);
      // The rig: 13,000 net of VAT at 20%, on the New Fixtures & Fittings rows.
      expect(schedule.E83).toBeCloseTo(RIG.cost, 2);
      expect(schedule.I83).toBeCloseTo(RIG.cost * RIG.depreciationRate, 2);
    });

    it("splits each hire purchase payment into the amount financed and the interest and admin charges", () => {
      const hp = run.workbook["Fixedassets.xlsx!HPfinance"];
      const [first, second] = run.inputs.scenario.hp_agreements;
      expect(hp.J8 * first.months).toBeCloseTo(first.amount_financed, 6);
      expect(hp.K8 * first.months).toBeCloseTo(first.admin_charges + first.total_interest, 6);
      expect(hp.J10 * second.months).toBeCloseTo(second.amount_financed, 6);
      expect(hp.K10 * second.months).toBeCloseTo(second.admin_charges + second.total_interest, 6);
    });

    it("matches the calculator on every cell it works out", () => {
      expect(failing(checkAgainstBook(run.workbook, run.engine))).toEqual([]);
    });

    it("passes every package check on the intact workbook", () => {
      expect(complianceOf(run)).toEqual([]);
    });

    it("reads the laptop and the test rig bought in the year back with their own rates, and no rate on an asset that states none", async () => {
      const set = await workbookSetFromDirectory(run.dir);
      const exported = await extractBook(set, "ltd", await extractLines(set, "ltd"), CELL_MAP);
      const strip = ({ assetID: _id, ...asset }) => asset;
      const laptop = run.book.fixedAssets.find((asset) => asset.class === "computerTechnology");
      expect(exported.fixedAssets.map(strip)).toContainEqual(strip(laptop));
      const { class: rigClass, cost, depreciationRate } = RIG;
      expect(exported.fixedAssets).toContainEqual(expect.objectContaining({ class: rigClass, cost, depreciationRate }));
      const unrated = exported.fixedAssets.filter((asset) => !["computerTechnology", rigClass].includes(asset.class));
      expect(unrated.length).toBeGreaterThan(0);
      for (const asset of unrated) expect("depreciationRate" in asset).toBe(false);
    });

    it("fails the capital repayment checks when the first agreement's cached capital repayment is corrupted via JSZip", async () => {
      const value = await corruptedCachedValue(run.dir, "Fixedassets.xlsx", "HPfinance", "J8", 760);
      expect(value).toBe(760);
      const corrupted = {
        ...run.workbook,
        "Fixedassets.xlsx!HPfinance": { ...run.workbook["Fixedassets.xlsx!HPfinance"], J8: value },
      };
      expect(complianceOf(run, corrupted)).toEqual(CAPITAL_REPAYMENT);
    });
  },
  900000,
);
