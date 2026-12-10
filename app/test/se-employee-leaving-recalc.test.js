// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// se-employee-leaving-recalc.test.js — an employee who leaves mid-year drops
// off the Self Employed payslips. The advanced book's third employee leaves
// on 30 June and is paid no more after it. Written to a package and
// recalculated in LibreOffice: the Employee sheet holds the leaving date and
// reads it back as the last payroll month, the July and August tabs print no
// name for the leaver, and the engine agrees on each of those cells.
//
// Requires: LibreOffice installed (brew install --cask libreoffice).

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { readFileSync, mkdtempSync, rmSync } from "fs";
import { resolve, dirname, join } from "path";
import { tmpdir } from "os";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";
import { runMultiFileSpreadsheet, hasLibreOffice, toExcelSerial } from "../lib/spreadsheet-runner.js";
import { generateSpreadsheet } from "../lib/generator.js";
import { loadDiyaGlData, diyaGlToScenario } from "../lib/diya-gl-loader.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { workbookSetFromDirectory } from "../lib/workbook-set.js";
import { extractLines, extractBook } from "../lib/xlsx-exporter.js";
import {
  PAYSLIPS_EMPLOYEE_BASE_ROWS,
  PAYSLIPS_EMPLOYEE_LEAVING_DATE_OFFSET,
  PAYSLIPS_ENTRY_COLUMNS,
  payslipsMonthEntryRows,
} from "../lib/payslips-layout.js";
import {
  cellWrites as seCellWrites,
  standardReads as seReads,
  multiFileOptions as seOptions,
  CELL_MAP as SE_CELL_MAP,
} from "../products/se.js";

const describeCalc = hasLibreOffice() ? describe : describe.skip;

const __dirname = dirname(fileURLToPath(import.meta.url));
const APP_DIR = resolve(__dirname, "..");
const SE_DIR = resolve(APP_DIR, "templates", "se");
const ADVANCED_DIR = resolve(APP_DIR, "..", "examples", "precision-code-ltd", "advanced");

const LEAVER_ID = "EMP003";
const LEAVER_SURNAME = "Smith";
const LEAVING_DATE = "2025-06-30";
// 30 June falls in tax month 3 (6 June to 5 July).
const LAST_PAYROLL_MONTH = 3;
const LEAVER_BLOCK = PAYSLIPS_EMPLOYEE_BASE_ROWS[2];
const LEAVING_DATE_CELL = `D${LEAVER_BLOCK + PAYSLIPS_EMPLOYEE_LEAVING_DATE_OFFSET}`;
const LAST_MONTH_CELL = `F${LEAVER_BLOCK + PAYSLIPS_EMPLOYEE_LEAVING_DATE_OFFSET}`;
// The July and August tabs, the two the engine reads a month tab at directly.
const MONTH_TABS = [
  ["Jul", 3],
  ["Aug", 4],
];
const NAME_CELLS = MONTH_TABS.map(([tab, monthIndex]) => [
  tab,
  payslipsMonthEntryRows(monthIndex).map((row) => `${PAYSLIPS_ENTRY_COLUMNS.name}${row}`),
]);

describeCalc("an employee who leaves mid-year on the Self Employed payslips, recalculated by LibreOffice", () => {
  let results;
  let engine;
  let savedDir;

  beforeAll(async () => {
    const taxData = parseTOML(readFileSync(resolve(APP_DIR, "data", "se-2025-2026.toml"), "utf8"));
    const targetStartYear = new Date(taxData.tax_year.start).getUTCFullYear();
    const advanced = loadDiyaGlData(ADVANCED_DIR);
    const book = {
      ...advanced.book,
      employees: advanced.book.employees.map((employee) =>
        employee.employeeID === LEAVER_ID ? { ...employee, leavingDate: LEAVING_DATE } : employee,
      ),
    };
    const lines = advanced.lines.filter(
      (line) => !(line["diya-gl:employeeID"] === LEAVER_ID && String(line.postingDate).slice(0, 10) > LEAVING_DATE),
    );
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

    savedDir = mkdtempSync(join(tmpdir(), "se-employee-leaving-recalc-"));
    const options = seOptions();
    const payslipsReads = { ...(options.additionalReads["Payslips.xlsx"] || {}) };
    payslipsReads.Employee = [...new Set([...(payslipsReads.Employee || []), LEAVING_DATE_CELL, LAST_MONTH_CELL])];
    for (const [tab, cells] of NAME_CELLS) payslipsReads[tab] = [...new Set([...(payslipsReads[tab] || []), ...cells])];
    results = await runMultiFileSpreadsheet(fileBuffers, seCellWrites(scenario, targetStartYear), seReads(), "Financialaccounts.xlsx", {
      ...options,
      additionalReads: { ...options.additionalReads, "Payslips.xlsx": payslipsReads },
      saveRecalculatedTo: savedDir,
    });
    engine = calculateFromDiyaGl(book, lines, "se", taxData, scenario);
  }, 300000);

  afterAll(() => {
    if (savedDir) rmSync(savedDir, { recursive: true, force: true });
  });

  it("puts the leaving date on the leaver's Employee block", () => {
    expect(results["Payslips.xlsx!Employee"][LEAVING_DATE_CELL]).toBe(toExcelSerial(2025, 6, 30));
  });

  it("reads the leaving date back as the leaver's last payroll month", () => {
    expect(Number(results["Payslips.xlsx!Employee"][LAST_MONTH_CELL])).toBe(LAST_PAYROLL_MONTH);
  });

  it.each(NAME_CELLS)("prints no name for the leaver on the %s tab", (tab, cells) => {
    const names = cells.map((cell) => results[`Payslips.xlsx!${tab}`][cell]);
    expect(names).not.toContain(LEAVER_SURNAME);
  });

  it.each(NAME_CELLS.flatMap(([tab, cells]) => cells.map((cell) => [tab, cell])))(
    "agrees with the engine on Payslips %s!%s",
    (tab, cell) => {
      const sheet = String(results[`Payslips.xlsx!${tab}`][cell] ?? "").trim();
      const computed = String(engine[`Payslips.xlsx!${tab}`][cell] ?? "").trim();
      expect(computed).toBe(sheet);
    },
  );

  it("reads back as a book whose leaver keeps the leaving date and the others carry none", async () => {
    const set = await workbookSetFromDirectory(savedDir);
    const exportedLines = await extractLines(set, "se");
    const exportedBook = await extractBook(set, "se", exportedLines, SE_CELL_MAP);
    const leaver = exportedBook.employees.find((employee) => employee.name.endsWith(LEAVER_SURNAME));
    expect(leaver.leavingDate).toBe(LEAVING_DATE);
    const stayers = exportedBook.employees.filter((employee) => employee !== leaver);
    expect(stayers.length).toBeGreaterThan(0);
    for (const employee of stayers) expect(employee.leavingDate, employee.name).toBeUndefined();
  });
});
