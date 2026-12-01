// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// Losses brought forward in the Self Employed workbook: the advanced book,
// with losses from earlier years entered, written to a package and
// recalculated in LibreOffice. The workbook's own loss used this year
// (Business Details!D55), loss carried forward (O55, box 80), box 74
// (SE Full!O199) and the short return's set-off (SE Short!O94) agree with
// the engine's.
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
import { cellWrites as seCellWrites, standardReads as seReads, multiFileOptions as seOptions } from "../products/se.js";

const SKIP = !hasLibreOffice();
const describeCalc = SKIP ? describe.skip : describe;

const __dirname = dirname(fileURLToPath(import.meta.url));
const APP_DIR = resolve(__dirname, "..");
const REPO_DIR = resolve(APP_DIR, "..");
const SE_DIR = resolve(APP_DIR, "templates", "se");
const ADVANCED_DIR = resolve(REPO_DIR, "examples", "precision-code-ltd", "advanced");
const LOSSES_BROUGHT_FORWARD = 10000;

const CELLS = [
  ["Business Details", "D50"],
  ["Business Details", "D55"],
  ["Business Details", "O55"],
  ["SE Full", "O199"],
  ["SE Full", "O210"],
  ["SE Short", "O94"],
  ["SE Short", "D124"],
];

describeCalc("losses brought forward: the workbook and the engine agree", () => {
  let workbook;
  let engine;
  let savedDir;

  beforeAll(async () => {
    // The 2025-26 tax year, the advanced book's own 1 April to 31 March
    // year, so cellWrites' whole-year shift is nil. Box 62 is cleared: the
    // sheet's box 74 sets off no loss while box 62 holds anything.
    const taxData = parseTOML(readFileSync(resolve(APP_DIR, "data", "se-2025-2026.toml"), "utf8"));
    const targetStartYear = new Date(taxData.tax_year.start).getUTCFullYear();
    const { book, lines } = loadDiyaGlData(ADVANCED_DIR);
    delete book.tax.selfEmployment.adjustments.includedNonTaxableProfits;
    book.tax.selfEmployment.lossesBroughtForward = LOSSES_BROUGHT_FORWARD;
    const scenario = diyaGlToScenario(book, lines, "se");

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

    savedDir = mkdtempSync(join(tmpdir(), "se-losses-checks-"));
    const reads = seReads();
    for (const [sheet, cell] of CELLS) {
      reads[sheet] = reads[sheet] || [];
      if (!reads[sheet].includes(cell)) reads[sheet].push(cell);
    }
    workbook = await runMultiFileSpreadsheet(fileBuffers, seCellWrites(scenario, targetStartYear), reads, "Financialaccounts.xlsx", {
      ...seOptions(),
      saveRecalculatedTo: savedDir,
    });
    engine = calculateFromDiyaGl(book, lines, "se", taxData, scenario);
  }, 300000);

  afterAll(() => {
    if (savedDir) rmSync(savedDir, { recursive: true, force: true });
  });

  it("takes the losses entered on Business Details!D50", () => {
    expect(workbook["Business Details"].D50).toBe(LOSSES_BROUGHT_FORWARD);
  });

  it("sets the losses off in box 74, against a profit larger than them", () => {
    expect(workbook["SE Full"].O199).toBeCloseTo(LOSSES_BROUGHT_FORWARD, 2);
    expect(workbook["Business Details"].O55).toBeCloseTo(LOSSES_BROUGHT_FORWARD - workbook["Business Details"].D55, 2);
  });

  it.each(CELLS)("agrees with the engine on %s!%s", (sheet, cell) => {
    expect(engine[sheet][cell]).toBeCloseTo(workbook[sheet][cell], 2);
  });
});
