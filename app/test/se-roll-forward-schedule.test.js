// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// se-roll-forward-schedule.test.js — a Self Employed book rolled forward
// brings every asset the year held onto the next year's Fixed Assets
// Schedule, each on its own class's block. The advanced Precision Code book
// buys five assets in the year, which the roll registers as plant and
// machinery; they open the next year on the Plant & Machinery rows (14 to
// 18) beside the laptop and the two cars brought forward, so the Schedule's
// existing assets (E57) open on what the year closed on. Its employees roll
// forward with no payslip yet, so the Payslips workbook keeps its own
// shipped print page and names each employee on the month tabs from their
// start date alone.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData, diyaGlToScenario } from "../lib/diya-gl-loader.js";
import { TOOLS, createSession } from "../lib/mcp/diya-gl-tools.js";
import { saveWorkbookFiles, resolveInputs } from "../lib/product-workbook.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { runMultiFileSpreadsheet, hasLibreOffice } from "../lib/spreadsheet-runner.js";
import { cellWrites, writerSkips, standardReads, multiFileOptions } from "../products/se.js";

const describeCalc = hasLibreOffice() ? describe : describe.skip;

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const prior = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd", "advanced"));
const rolled = await TOOLS.roll_forward.handler(createSession(), prior);

// The year's closing cost from the book alone: the assets it brought forward,
// the ones it bought (net of VAT at 20%) and less the van it sold. An asset a
// purchase line names was bought in the year, so it counts once, as bought.
const VAT_RATE = 0.2;
const boughtAssetIDs = new Set(prior.lines.map((line) => line["diya-gl:assetID"]).filter(Boolean));
const broughtForward = prior.book.fixedAssets
  .filter((asset) => !boughtAssetIDs.has(asset.assetID))
  .reduce((total, asset) => total + asset.cost, 0);
const bought = prior.lines
  .filter((line) => line.accountMainID === "fixed-asset-purchases")
  .reduce((total, line) => total + line.amount / (1 + VAT_RATE), 0);
const sold = prior.book.fixedAssets.find((asset) => asset.assetID === "LTD-FA-1").cost;
const CLOSING_COST = Math.round((broughtForward + bought - sold) * 100) / 100;

const SCHEDULE = "cell/Fixedassets.xlsx!Schedule!";
const inputs = await resolveInputs(rolled.book, rolled.lines);
const engine = calculateFromDiyaGl(rolled.book, rolled.lines, "se", inputs.taxData, inputs.scenario);
const computed = (cell) => {
  const [tab, address] = cell.split("!");
  return engine[`Payslips.xlsx!${tab}`]?.[address];
};
const surnames = prior.book.employees.map((employee) => employee.name.split(" ").slice(-1)[0]);
const PAYSLIP_CELLS = ["Jul!F51", "Jul!F52", "Jul!F53", "Aug!F51", "Aug!F52", "Aug!F53", "Payslips!H3", "Payslips!H4", "Payslips!L7"];
const checkOf = (key) => rolled.rollChecks.find((check) => check.key === key);

describe("a Self Employed book rolled forward, on the next year's Schedule", () => {
  it("costs 84,000.00 at the year end on the book's own figures", () => {
    expect(CLOSING_COST).toBe(84000);
  });

  it("seats every asset the year carried, the year's purchases on the Plant & Machinery block", () => {
    const scenario = diyaGlToScenario(rolled.book, rolled.lines, "se");
    expect(writerSkips(scenario)).toEqual([]);
    const schedule = cellWrites(scenario)["Fixedassets.xlsx"].Schedule;
    const registered = rolled.book.fixedAssets.filter((asset) => asset.class === "plantMachinery");
    const plantRows = registered.map((_, index) => 14 + index);
    const plantCosts = plantRows.map((row) => schedule[`E${row}`]);
    expect(plantCosts.every((cost) => cost > 0)).toBe(true);
    expect(plantCosts.reduce((a, b) => a + b, 0)).toBe(registered.reduce((total, asset) => total + asset.cost, 0));
    expect(rolled.bookChecks.results.find((result) => result.id === "book-fixed-asset-rows-fit").result).toBe("pass");
  });

  it("opens the Schedule's cost, depreciation and net book value on what the year closed on", () => {
    expect(checkOf(`${SCHEDULE}E57`)).toEqual({ key: `${SCHEDULE}E57`, expected: CLOSING_COST, actual: CLOSING_COST, result: "pass" });
    expect(checkOf(`${SCHEDULE}F1`).result).toBe("pass");
    expect(checkOf(`${SCHEDULE}G1`).result).toBe("pass");
    expect(rolled.rollChecks.filter((check) => check.result === "fail")).toEqual([]);
  });
});

describe("a Self Employed book rolled forward, on the next year's Payslips", () => {
  it("has no payslip yet, and keeps every employee", () => {
    expect(rolled.lines.filter((line) => line.sourceJournalID === "payroll")).toEqual([]);
    expect(rolled.book.employees.map((employee) => employee.name)).toEqual(prior.book.employees.map((employee) => employee.name));
  });

  it("names each employee on the monthly blocks the month tabs read from their start dates", () => {
    for (const tab of ["Jul", "Aug"]) {
      expect([51, 52, 53].map((row) => computed(`${tab}!F${row}`))).toEqual(surnames);
    }
  });

  it("leaves the print page on the sheet's own shipped weekly period 1", () => {
    expect([computed("Payslips!H3"), computed("Payslips!H4"), computed("Payslips!L7")]).toEqual(["Apr", 8, "WEEKLY PAYROLL"]);
  });
});

describeCalc("the rolled Self Employed package, recalculated", () => {
  it("opens the recalculated Schedule on the year's closing cost, depreciation and net book value", async () => {
    const files = (await saveWorkbookFiles(rolled.book, rolled.lines)).files;
    const buffers = Object.fromEntries(files.map((file) => [file.name, Buffer.from(file.bytes)]));
    const options = multiFileOptions();
    options.additionalReads["Fixedassets.xlsx"].Schedule = [
      ...new Set([...(options.additionalReads["Fixedassets.xlsx"].Schedule || []), "E1", "F1", "G1", "E19", "E57"]),
    ];
    const workbook = await runMultiFileSpreadsheet(buffers, {}, standardReads(), "Financialaccounts.xlsx", options);
    const sheet = workbook["Fixedassets.xlsx!Schedule"];
    expect(sheet.E57).toBeCloseTo(CLOSING_COST, 2);
    expect(sheet.E19).toBeCloseTo(
      rolled.book.fixedAssets.filter((asset) => asset.class === "plantMachinery").reduce((total, asset) => total + asset.cost, 0),
      2,
    );
    expect(sheet.F1).toBeCloseTo(checkOf(`${SCHEDULE}F1`).expected, 2);
    expect(sheet.G1).toBeCloseTo(checkOf(`${SCHEDULE}G1`).expected, 2);
    for (const cell of PAYSLIP_CELLS) {
      const [tab, address] = cell.split("!");
      expect(workbook[`Payslips.xlsx!${tab}`][address], cell).toBe(computed(cell));
    }
  }, 600000);
});
