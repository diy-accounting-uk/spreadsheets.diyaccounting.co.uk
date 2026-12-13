// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// The Company management profit and loss gives every row the template fills
// by month its twelve month columns: the turnover and expense lines the
// trial balance moves month by month, and the rows computed from them (cost
// of sales, gross profit, the overheads, the operating profit, the interest
// and the profit before tax).

import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync, existsSync } from "fs";
import { resolve, dirname, join, relative } from "path";
import { fileURLToPath } from "url";
import JSZip from "jszip";
import { parse as parseTOML } from "smol-toml";
import { buildSheetMap } from "../lib/spreadsheet-runner.js";
import { loadDiyaGlData, diyaGlToScenario, extractTaxDataFromBook } from "../lib/diya-gl-loader.js";
import { calculateLinkCells } from "../lib/diya-gl-calculator.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const MONTH_COLUMNS = "CDEFGHIJKLMN".split("");
// The month headings sit above the first turnover line on row 4.
const FIRST_FIGURE_ROW = 4;

function companyExampleDirs(dir = resolve(ROOT, "examples")) {
  const found = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (!statSync(path).isDirectory()) continue;
    const bookFile = join(path, "book.toml");
    if (existsSync(bookFile) && parseTOML(readFileSync(bookFile, "utf8")).entityInformation?.["diya-gl:product"] === "Company")
      found.push(path);
    found.push(...companyExampleDirs(path));
  }
  return found;
}

// The rows whose January-to-December cells the template computes: each one
// whose first month cell, column C, carries a formula.
async function templateMonthRows() {
  const zip = await JSZip.loadAsync(readFileSync(resolve(ROOT, "app", "templates", "ltd", "Financialaccounts.xlsx")));
  const xml = await zip.file((await buildSheetMap(zip)).get("MnthP&L")).async("string");
  return [...xml.matchAll(/<c r="C(\d+)"[^>]*>(?:(?!<\/c>).)*?<f/gs)]
    .map((match) => Number(match[1]))
    .filter((row) => row >= FIRST_FIGURE_ROW);
}

const rows = await templateMonthRows();
const examples = companyExampleDirs();

describe("the Company management profit and loss", () => {
  it("finds the Company examples and the template's month rows", () => {
    expect(examples.length).toBeGreaterThanOrEqual(5);
    expect(rows).toEqual(expect.arrayContaining([11, 14, 16, 18, 19, 20, 35, 36, 41, 43, 44, 45]));
  });

  for (const dir of examples) {
    it(`gives every month row twelve numeric month cells: ${relative(ROOT, dir)}`, () => {
      const { book, lines } = loadDiyaGlData(dir);
      const pl = calculateLinkCells(book, lines, "ltd", extractTaxDataFromBook(book, "ltd"), diyaGlToScenario(book, lines, "ltd"))[
        "MnthP&L"
      ];
      const missing = rows.flatMap((row) =>
        MONTH_COLUMNS.filter((column) => typeof pl[`${column}${row}`] !== "number" || !Number.isFinite(pl[`${column}${row}`])).map(
          (column) => `${column}${row}`,
        ),
      );
      expect(missing).toEqual([]);
    });
  }

  it("computes rows 14, 16, 41, 43 and 45 from the same month's rows above them", () => {
    const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "brickwork-pro", "ltd-vat"));
    const pl = calculateLinkCells(book, lines, "ltd", extractTaxDataFromBook(book, "ltd"), diyaGlToScenario(book, lines, "ltd"))["MnthP&L"];
    for (const column of MONTH_COLUMNS) {
      const at = (row) => pl[`${column}${row}`] || 0;
      expect(at(14)).toBeCloseTo(at(11) + at(12) + at(13), 2);
      expect(at(16)).toBeCloseTo(at(9) - at(14), 2);
      expect(at(41)).toBeCloseTo(
        Array.from({ length: 23 }, (_, index) => at(18 + index)).reduce((a, b) => a + b, 0),
        2,
      );
      expect(at(43)).toBeCloseTo(at(16) - at(41), 2);
      expect(at(45)).toBeCloseTo(at(43) + at(44), 2);
    }
    expect(pl.C14).not.toBe(0);
    expect(pl.C41).not.toBe(0);
    expect(pl.C43).not.toBe(0);
  });
});
