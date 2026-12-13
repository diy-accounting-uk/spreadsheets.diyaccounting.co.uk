// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// taxi-asset-rules-recalc.test.js — two Taxi Driver books written to the
// workbook and recalculated by LibreOffice: a car in the special pool with
// private use, which claims 6% of its business share, and a purpose-built
// taxi in a year whose mileage claim beats the running costs, which stays on
// the actual costs. The workbook agrees with the calculator on each cell the
// rules move, every check passes, and corrupting the one cell a rule reads
// fails that rule's checks and nothing else.
//
// Requires: LibreOffice installed (https://www.libreoffice.org/download/)

import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync, mkdtempSync } from "fs";
import { tmpdir } from "os";
import { join, resolve, dirname } from "path";
import { fileURLToPath } from "url";
import JSZip from "jszip";
import { parse as parseTOML } from "smol-toml";
import { runSpreadsheet, hasLibreOffice, buildSheetMap, readCellValue, loadSharedStrings } from "../lib/spreadsheet-runner.js";
import { generateSpreadsheet } from "../lib/generator.js";
import { loadDiyaGlData, diyaGlToScenario, extractTaxDataFromBook } from "../lib/diya-gl-loader.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { cellWrites, standardReads, checkCompliance } from "../products/taxi.js";
import { calculateExpectedTax } from "../lib/tax/income-tax.js";

const describeCalc = hasLibreOffice() ? describe : describe.skip;

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const TAXI_DIR = resolve(ROOT, "app", "templates", "taxi");

function book(example, assetChanges) {
  const { book: base, lines } = loadDiyaGlData(resolve(ROOT, "examples", example));
  const changed = { ...base, fixedAssets: base.fixedAssets.map((asset) => ({ ...asset, ...assetChanges })) };
  const taxData = extractTaxDataFromBook(changed, "taxi");
  const scenario = diyaGlToScenario(changed, lines, "taxi");
  return { scenario, taxData, engine: calculateFromDiyaGl(changed, lines, "taxi", taxData, scenario) };
}

async function recalculate(scenario) {
  const taxData = parseTOML(readFileSync(resolve(ROOT, "app", "data", "se-2025-2026.toml"), "utf8"));
  const meta = parseTOML(readFileSync(resolve(TAXI_DIR, "meta.toml"), "utf8"));
  const template = await generateSpreadsheet(readFileSync(resolve(TAXI_DIR, "taxi-excel.xlsx")), taxData, meta.sheets);
  const saved = join(mkdtempSync(join(tmpdir(), "taxi-asset-rules-")), "populated.xlsx");
  const results = await runSpreadsheet(template, cellWrites(scenario), standardReads(), { saveRecalculatedTo: saved });
  return { results, saved };
}

// The saved workbook's reads with one cell's cached value replaced.
async function readsWithCorruption(saved, sheet, cell, value) {
  const zip = await JSZip.loadAsync(readFileSync(saved));
  const sheetMap = await buildSheetMap(zip);
  const sharedStrings = await loadSharedStrings(zip);
  const results = {};
  for (const [name, cells] of Object.entries(standardReads())) {
    let xml = await zip.file(sheetMap.get(name)).async("string");
    if (name === sheet) {
      const match = xml.match(new RegExp(`<c r="${cell}"[^>]*?(?:/>|>[\\s\\S]*?</c>)`));
      xml = xml.replace(match[0], `<c r="${cell}" t="inlineStr"><is><t>${value}</t></is></c>`);
    }
    results[name] = Object.fromEntries(cells.map((one) => [one, readCellValue(xml, one, sharedStrings)]));
  }
  return results;
}

const failing = (checks) => checks.filter((check) => !check.pass).map((check) => check.name);

describeCalc("Taxi Driver asset rules, recalculated by LibreOffice", () => {
  const special = book("basic-taxi-driver", { car: true, capitalAllowancePool: "special", privateUseProportion: 0.25 });
  const hackney = book("sp-sixty-driving", { description: "Hackney carriage", purposeBuiltTaxi: true });
  const expectedOf = ({ scenario }) => ({ ...scenario, ...scenario.expected });
  let specialRun;
  let hackneyRun;

  beforeAll(async () => {
    [specialRun, hackneyRun] = await Promise.all([recalculate(special.scenario), recalculate(hackney.scenario)]);
  }, 300000);

  it("claims 6% of the business share of a car in the special pool", () => {
    const fa = specialRun.results["Fixed Assets"];
    expect(specialRun.results.Admin.G6).toBe(0.06);
    expect(fa.J1).toBeCloseTo(8000 * 0.06 * 0.75, 6);
    for (const cell of ["J1", "K1", "D47"]) expect(fa[cell], cell).toBeCloseTo(special.engine["Fixed Assets"][cell], 6);
    for (const cell of ["B10", "B11", "J1", "B23"]) {
      expect(specialRun.results["Profit & Loss Acc"][cell], cell).toBeCloseTo(special.engine["Profit & Loss Acc"][cell], 6);
    }
    expect(failing(checkCompliance(specialRun.results, expectedOf(special), special.taxData, calculateExpectedTax))).toEqual([]);
  });

  it("never takes the mileage route with a purpose-built taxi on the schedule", () => {
    const pl = hackneyRun.results["Profit & Loss Acc"];
    expect(hackneyRun.results.PurchasesMar.A2).toBeGreaterThan(pl.J1);
    expect(String(pl.C1 ?? "").trim()).toBe("");
    expect(pl.B11).toBe(0);
    expect(pl.B10).toBe(200);
    for (const cell of ["B10", "B11", "J1", "B23"]) expect(pl[cell], cell).toBeCloseTo(hackney.engine["Profit & Loss Acc"][cell], 6);
    expect(hackneyRun.results["Fixed Assets"].I44).toBeCloseTo(hackney.engine["Fixed Assets"].I44, 6);
    expect(failing(checkCompliance(hackneyRun.results, expectedOf(hackney), hackney.taxData, calculateExpectedTax))).toEqual([]);
  });

  // 1,080 is the main rate's 18% of the car's business share: the claim a
  // workbook that ignored the special pool would make.
  it("fails the checks that read the schedule's WDA when it claims the main rate on the special-pool car", async () => {
    const results = await readsWithCorruption(specialRun.saved, "Fixed Assets", "J1", "1080");
    expect(failing(checkCompliance(results, expectedOf(special), special.taxData, calculateExpectedTax))).toEqual([
      "P&L: the comparison figure = running costs plus the schedule's allowances less the commercial blocks'",
      "Fixed Assets: WDA claimed = cost x Admin WDA rate",
      "Fixed Assets: Schedule capital allowance total = P&L Capital Allowances",
    ]);
  });

  it("fails the route check when the purpose-built taxi marker is lost", async () => {
    const results = await readsWithCorruption(hackneyRun.saved, "Fixed Assets", "R36", "");
    expect(failing(checkCompliance(results, expectedOf(hackney), hackney.taxData, calculateExpectedTax))).toEqual([
      "P&L: the route follows the comparison",
    ]);
  });
});
