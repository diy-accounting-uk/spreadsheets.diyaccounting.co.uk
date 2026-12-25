// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// se-asset-disposal-recalc.test.js — a Self Employed disposal sits on the row
// of the asset it sells. The advanced book brings a van and two cars forward
// on the motor rows, and gains a lathe on the plant rows whose sale line
// names it. Written to a package and recalculated in LibreOffice: the lathe's
// own row carries the sale and works its balancing allowance out on the
// lathe's cost, no car row shows a sale, the engine agrees on the Schedule's
// totals, and the package reads back as a book that puts the sale on the
// lathe's row again. Where two assets are sold on one day, the read-back sale
// lines name their assets.
//
// Requires: LibreOffice installed (brew install --cask libreoffice).

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "fs";
import { resolve, dirname, join } from "path";
import { tmpdir } from "os";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";
import { runMultiFileSpreadsheet, hasLibreOffice } from "../lib/spreadsheet-runner.js";
import { generateSpreadsheet } from "../lib/generator.js";
import { loadDiyaGlData, diyaGlToScenario } from "../lib/diya-gl-loader.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { workbookSetFromDirectory } from "../lib/workbook-set.js";
import { saveWorkbookFiles } from "../lib/product-workbook.js";
import { extractLines, extractBook } from "../lib/xlsx-exporter.js";
import {
  cellWrites as seCellWrites,
  writerSkips,
  standardReads as seReads,
  multiFileOptions as seOptions,
  CELL_MAP as SE_CELL_MAP,
} from "../products/se.js";

const describeCalc = hasLibreOffice() ? describe : describe.skip;

const __dirname = dirname(fileURLToPath(import.meta.url));
const APP_DIR = resolve(__dirname, "..");
const SE_DIR = resolve(APP_DIR, "templates", "se");
const ADVANCED_DIR = resolve(APP_DIR, "..", "examples", "precision-code-ltd", "advanced");

const PLANT_ROW = 14;
const VAN_ROW = 38;
const CAR_ROWS = [39, 40];
const LATHE = {
  assetID: "SE-FA-LATHE",
  class: "plantMachinery",
  description: "Lathe",
  cost: 5000,
  accumulatedDepreciation: 400,
  taxWrittenDownValue: 3000,
};
const LATHE_SALE = {
  "entryNumber": "TXN-9100",
  "sourceJournalID": "sales",
  "postingDate": "2025-11-14",
  "accountMainID": "fixed-asset-sales",
  "amount": 2400,
  "documentType": "invoice",
  "documentReference": "INV-9100",
  "detailComment": "Private buyer",
  "lineItemComment": "Sale of the lathe",
  "taxCode": "S",
  "taxRate": 0.2,
  "diya-gl:assetID": LATHE.assetID,
};
const LATHE_PROCEEDS = 2000;

const SCHEDULE = "Schedule";
const ROW_COLUMNS = ["S", "U", "V", "W", "X", "Y", "Z"];
const TOTAL_CELLS = ["E1", "F1", "G1", "I1", "J1", "K1", "V1", "W1", "X1", "Y1", "Z1", "AC1", "AE1", "AG1"];

describeCalc("a Self Employed plant disposal beside motor assets, recalculated by LibreOffice", () => {
  let book;
  let lines;
  let scenario;
  let schedule;
  let engine;
  let writingDownRate;
  let savedDir;

  beforeAll(async () => {
    const taxData = parseTOML(readFileSync(resolve(APP_DIR, "data", "se-2025-2026.toml"), "utf8"));
    const targetStartYear = new Date(taxData.tax_year.start).getUTCFullYear();
    writingDownRate = taxData.capital_allowances.writing_down_allowance;
    const advanced = loadDiyaGlData(ADVANCED_DIR);
    book = { ...advanced.book, fixedAssets: [...advanced.book.fixedAssets, LATHE] };
    lines = [...advanced.lines, LATHE_SALE];
    scenario = diyaGlToScenario(book, lines, "se");

    const productMeta = parseTOML(readFileSync(resolve(SE_DIR, "meta.toml"), "utf8"));
    const fileBuffers = {};
    for (const templateFile of productMeta.template.files) {
      const templateBuffer = readFileSync(resolve(SE_DIR, templateFile));
      const sheetsConfig = productMeta.sheets?.[templateFile.replace(".xlsx", "").toLowerCase()];
      fileBuffers[templateFile] =
        sheetsConfig && Object.keys(sheetsConfig).length > 0
          ? await generateSpreadsheet(templateBuffer, taxData, sheetsConfig)
          : templateBuffer;
    }

    savedDir = mkdtempSync(join(tmpdir(), "se-asset-disposal-recalc-"));
    const reads = seReads();
    const scheduleCells = [
      ...TOTAL_CELLS,
      ...[PLANT_ROW, VAN_ROW, ...CAR_ROWS].flatMap((row) => ROW_COLUMNS.map((column) => `${column}${row}`)),
    ];
    const options = seOptions();
    const fixedAssetsReads = options.additionalReads["Fixedassets.xlsx"] || {};
    const additionalReads = {
      ...options.additionalReads,
      "Fixedassets.xlsx": { ...fixedAssetsReads, [SCHEDULE]: [...new Set([...(fixedAssetsReads[SCHEDULE] || []), ...scheduleCells])] },
    };
    const results = await runMultiFileSpreadsheet(fileBuffers, seCellWrites(scenario, targetStartYear), reads, "Financialaccounts.xlsx", {
      ...options,
      additionalReads,
      saveRecalculatedTo: savedDir,
    });
    schedule = results[`Fixedassets.xlsx!${SCHEDULE}`];
    engine = calculateFromDiyaGl(book, lines, "se", taxData, scenario)["Fixedassets.xlsx!Schedule"];
  }, 300000);

  afterAll(() => {
    if (savedDir) rmSync(savedDir, { recursive: true, force: true });
  });

  it("seats every disposal", () => {
    expect(writerSkips(scenario)).toEqual([]);
  });

  it("puts the lathe's sale on the lathe's own row", () => {
    expect(schedule[`V${PLANT_ROW}`]).toBeCloseTo(LATHE_PROCEEDS, 2);
    expect(schedule[`W${PLANT_ROW}`]).toBeCloseTo(LATHE.cost, 2);
    // A balancing allowance on the lathe's own pool value: the Schedule
    // takes the year's writing-down allowance off the value brought forward
    // (S = O - R) before it sets the proceeds against what is left.
    const poolLeft = LATHE.taxWrittenDownValue * (1 - writingDownRate);
    expect(schedule[`S${PLANT_ROW}`]).toBeCloseTo(poolLeft, 2);
    expect(schedule[`Y${PLANT_ROW}`]).toBeCloseTo(poolLeft - LATHE_PROCEEDS, 2);
  });

  it("leaves the van's own sale on the van's row and no sale on either car's", () => {
    expect(schedule[`V${VAN_ROW}`]).toBeCloseTo(12500, 2);
    for (const row of CAR_ROWS) {
      expect(Number(schedule[`V${row}`]) || 0, `V${row}`).toBe(0);
      expect(Number(schedule[`W${row}`]) || 0, `W${row}`).toBe(0);
    }
  });

  it.each(TOTAL_CELLS)("agrees with the engine on Schedule!%s", (cell) => {
    expect(engine[cell]).toBeCloseTo(Number(schedule[cell]) || 0, 2);
  });

  it("reads back as a book that puts the sale on the lathe's row again", async () => {
    const set = await workbookSetFromDirectory(savedDir);
    const exportedLines = await extractLines(set, "se");
    const exportedBook = await extractBook(set, "se", exportedLines, SE_CELL_MAP);
    const sold = exportedBook.fixedAssets.find((asset) => asset.description === LATHE.description);
    expect(sold).toMatchObject({ class: "plantMachinery", disposedDate: LATHE_SALE.postingDate, disposalProceeds: LATHE_PROCEEDS });

    const rewritten = seCellWrites(diyaGlToScenario(exportedBook, exportedLines, "se"))["Fixedassets.xlsx"][SCHEDULE];
    expect(rewritten[`V${PLANT_ROW}`]).toBe(LATHE_PROCEEDS);
    for (const row of CAR_ROWS) expect(rewritten[`V${row}`], `V${row}`).toBeUndefined();
  });

  it("names the asset of each sale when two assets are sold on one day", async () => {
    const van = lines.find((line) => line.accountMainID === "fixed-asset-sales" && line.entryNumber !== LATHE_SALE.entryNumber);
    // The lathe's sale comes first in the book, so taken by date alone it
    // would land on the first motor row sold that day, the van's.
    const lathesSale = { ...LATHE_SALE, postingDate: van.postingDate };
    const sameDay = [lathesSale, ...lines.filter((line) => line !== LATHE_SALE)];
    const dir = mkdtempSync(join(tmpdir(), "se-asset-disposal-same-day-"));
    try {
      const { files } = await saveWorkbookFiles(book, sameDay);
      for (const file of files) writeFileSync(join(dir, file.name), Buffer.from(file.bytes));
      const set = await workbookSetFromDirectory(dir);
      const exportedLines = await extractLines(set, "se");
      const exportedBook = await extractBook(set, "se", exportedLines, SE_CELL_MAP);
      const assetOfSale = (net) => {
        const sale = exportedLines.find(
          (line) => line.accountMainID === "fixed-asset-sales" && Math.abs(line.amount / (1 + line.taxRate) - net) < 0.005,
        );
        return exportedBook.fixedAssets.find((asset) => asset.assetID === sale["diya-gl:assetID"]);
      };
      expect(assetOfSale(LATHE_PROCEEDS)).toMatchObject({ class: "plantMachinery", description: LATHE.description });
      expect(assetOfSale(12500)).toMatchObject({ class: "motorVehicles", description: "Van (2.5 years old)" });

      const rewritten = seCellWrites(diyaGlToScenario(exportedBook, exportedLines, "se"))["Fixedassets.xlsx"][SCHEDULE];
      expect(rewritten[`V${PLANT_ROW}`]).toBe(LATHE_PROCEEDS);
      expect(rewritten[`V${VAN_ROW}`]).toBe(12500);
      for (const row of CAR_ROWS) expect(rewritten[`V${row}`], `V${row}`).toBeUndefined();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 120000);
});
