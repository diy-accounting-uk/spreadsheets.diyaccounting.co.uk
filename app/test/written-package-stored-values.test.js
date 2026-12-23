// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// The values a written workbook stores are what a preview, a caption or a drop
// box reads before a spreadsheet program recalculates. For every example book
// each formula's stored value is worked out, a Company's trial balance adds up
// to nothing, and its profit and tax are the calculator's.

import { describe, it, expect } from "vitest";
import { existsSync, readdirSync } from "fs";
import { join, relative, resolve, dirname } from "path";
import { fileURLToPath } from "url";
import JSZip from "jszip";

import { analyseCachedValues } from "../lib/cached-values.js";
import { loadDiyaGlData, diyaGlToScenario } from "../lib/diya-gl-loader.js";
import { calculateLinkCells } from "../lib/diya-gl-calculator.js";
import { productOf, resolveInputs, saveWorkbookFiles } from "../lib/product-workbook.js";
import { buildSheetMap, loadSharedStrings, readCellValue } from "../lib/xlsx-parts.js";

const EXAMPLES = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "examples");
const TODAY = 46400;

function bookDirs(dir) {
  const found = existsSync(join(dir, "lines.jsonl")) && existsSync(join(dir, "book.toml")) ? [dir] : [];
  const inner = readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory());
  return [...found, ...inner.flatMap((entry) => bookDirs(join(dir, entry.name)))];
}

const BOOKS = bookDirs(EXAMPLES).map((dir) => ({ name: relative(EXAMPLES, dir), ...loadDiyaGlData(dir) }));
const COMPANY_BOOKS = BOOKS.filter(({ book }) => productOf(book) === "ltd");

async function storedValue(files, fileName, sheetName, cellRef) {
  const zip = await JSZip.loadAsync(files.find(({ name }) => name === fileName).bytes);
  const xml = await zip.file((await buildSheetMap(zip)).get(sheetName)).async("string");
  return readCellValue(xml, cellRef, await loadSharedStrings(zip));
}

describe("the values a written package stores", () => {
  it("covers a Company book whose journals move its profit", () => {
    const { lines } = COMPANY_BOOKS.find(({ name }) => name === join("cheese-shop", "l7"));
    expect(lines.filter((line) => line.sourceJournalID === "journal").length).toBeGreaterThan(0);
  });

  it.each(BOOKS)(
    "$name: every formula has a worked-out value, and a Company's trial balance, profit and tax agree",
    async ({ book, lines }) => {
      const { files } = await saveWorkbookFiles(book, lines, { today: TODAY });
      const left = [];
      for (const { name, bytes } of files) {
        if (!name.endsWith(".xlsx")) continue;
        const { unevaluated } = await analyseCachedValues(null, bytes, { today: TODAY });
        left.push(...unevaluated.map(({ sheet, cell, reason }) => `${name} ${sheet}!${cell}: ${reason}`));
      }
      expect(left).toEqual([]);
      if (productOf(book) !== "ltd") return;

      const { taxData } = await resolveInputs(book, lines);
      const results = calculateLinkCells(book, lines, "ltd", taxData, diyaGlToScenario(book, lines, "ltd"));
      const stored = (sheetName, cellRef) => storedValue(files, "Financialaccounts.xlsx", sheetName, cellRef);
      expect(await stored("TrialBalance", "EJ91")).toBe(0);
      expect(await stored("MnthP&L", "B45")).toBeCloseTo(results["MnthP&L"].B45, 2);
      expect(await stored("CT600", "AJ166")).toBeCloseTo(results.CT600.AJ166, 2);
    },
    120000,
  );
});
