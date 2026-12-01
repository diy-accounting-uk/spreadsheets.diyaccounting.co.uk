// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// se-pension-recalc.test.js — the Self Employed wages line takes the
// employer's pension. The advanced book with £75 of employer's pension on
// its April payslip, written to a package and recalculated in LibreOffice:
// Wagesinterface J4 holds it, the P&L wages line (C21, and B21 for the year)
// adds it, and the engine agrees on each of those cells.
//
// Requires: LibreOffice installed (brew install --cask libreoffice).

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { readFileSync, mkdtempSync, rmSync } from "fs";
import { resolve, dirname, join } from "path";
import { tmpdir } from "os";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";
import { runMultiFileSpreadsheet, hasLibreOffice } from "../lib/spreadsheet-runner.js";
import { generateSpreadsheet } from "../lib/generator.js";
import { loadDiyaGlData, diyaGlToScenario } from "../lib/diya-gl-loader.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { changePayrollLine } from "../lib/diya-gl-edits-ltd.js";
import { cellWrites as seCellWrites, standardReads as seReads, multiFileOptions as seOptions } from "../products/se.js";

const describeCalc = hasLibreOffice() ? describe : describe.skip;

const __dirname = dirname(fileURLToPath(import.meta.url));
const APP_DIR = resolve(__dirname, "..");
const SE_DIR = resolve(APP_DIR, "templates", "se");
const ADVANCED_DIR = resolve(APP_DIR, "..", "examples", "precision-code-ltd", "advanced");
const PENSION = 75;

const CELLS = [
  ["Wagesinterface", "C4"],
  ["Wagesinterface", "H4"],
  ["Wagesinterface", "J4"],
  ["Profit & Loss Account", "C21"],
  ["Profit & Loss Account", "B21"],
];

describeCalc("the employer's pension on the Self Employed wages line, recalculated by LibreOffice", () => {
  let workbook;
  let engine;
  let plain;
  let savedDir;

  beforeAll(async () => {
    const taxData = parseTOML(readFileSync(resolve(APP_DIR, "data", "se-2025-2026.toml"), "utf8"));
    const targetStartYear = new Date(taxData.tax_year.start).getUTCFullYear();
    const { book, lines } = loadDiyaGlData(ADVANCED_DIR);
    const first = lines.find((line) => line.sourceJournalID === "payroll");
    const paid = changePayrollLine(book, lines, { entryNumber: first.entryNumber, pensionEmployer: PENSION });
    const scenario = diyaGlToScenario(book, paid, "se");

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

    savedDir = mkdtempSync(join(tmpdir(), "se-pension-recalc-"));
    const reads = seReads();
    for (const [sheet, cell] of CELLS) {
      reads[sheet] = reads[sheet] || [];
      if (!reads[sheet].includes(cell)) reads[sheet].push(cell);
    }
    workbook = await runMultiFileSpreadsheet(fileBuffers, seCellWrites(scenario, targetStartYear), reads, "Financialaccounts.xlsx", {
      ...seOptions(),
      saveRecalculatedTo: savedDir,
    });
    engine = calculateFromDiyaGl(book, paid, "se", taxData, scenario);
    plain = calculateFromDiyaGl(book, lines, "se", taxData, diyaGlToScenario(book, lines, "se"));
  }, 300000);

  afterAll(() => {
    if (savedDir) rmSync(savedDir, { recursive: true, force: true });
  });

  it("holds the employer's pension in Wagesinterface J4", () => {
    expect(workbook.Wagesinterface.J4).toBeCloseTo(PENSION, 2);
  });

  it("adds it to the wages line", () => {
    expect(engine["Profit & Loss Account"].B21 - plain["Profit & Loss Account"].B21).toBeCloseTo(PENSION, 2);
  });

  it.each(CELLS)("agrees with the engine on %s!%s", (sheet, cell) => {
    expect(engine[sheet][cell]).toBeCloseTo(workbook[sheet][cell], 2);
  });
});
