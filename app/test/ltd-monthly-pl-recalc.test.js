// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// The month columns the engine gives the management profit and loss's
// computed rows equal what the written workbooks compute for them once
// LibreOffice recalculates across their links: cost of sales (row 14), the
// overheads (row 41) and the operating profit (row 43), month by month, on
// the BrickWork Pro VAT book.
//
// Requires: LibreOffice installed (brew install --cask libreoffice).

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { mkdtempSync, rmSync } from "fs";
import { join, resolve, dirname } from "path";
import { tmpdir } from "os";
import { fileURLToPath } from "url";
import { writtenWorkbooks } from "./helpers/workbook-integrity-books.js";
import { runMultiFileSpreadsheet, hasLibreOffice } from "../lib/spreadsheet-runner.js";
import { multiFileOptions } from "../products/ltd.js";
import { loadDiyaGlData, diyaGlToScenario, extractTaxDataFromBook } from "../lib/diya-gl-loader.js";
import { calculateLinkCells } from "../lib/diya-gl-calculator.js";

const describeCalc = hasLibreOffice() ? describe : describe.skip;

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const MONTH_COLUMNS = "CDEFGHIJKLMN".split("");
const ROWS = [14, 41, 43];

describeCalc(
  "the Company management profit and loss's computed months against the recalculated workbook",
  () => {
    const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "brickwork-pro", "ltd-vat"));
    const engine = calculateLinkCells(book, lines, "ltd", extractTaxDataFromBook(book, "ltd"), diyaGlToScenario(book, lines, "ltd"))[
      "MnthP&L"
    ];
    let workbook;
    let dir;

    beforeAll(async () => {
      const written = await writtenWorkbooks(book, lines);
      const buffers = Object.fromEntries([...written].filter(([name]) => name.endsWith(".xlsx")));
      const cells = ROWS.flatMap((row) => MONTH_COLUMNS.map((column) => `${column}${row}`));
      dir = mkdtempSync(join(tmpdir(), "ltd-monthly-pl-recalc-"));
      const yearEndMonth = Number(new Date(book.documentInfo.periodCoveredEnd).toISOString().slice(5, 7));
      const result = await runMultiFileSpreadsheet(buffers, {}, { "MnthP&L": cells }, "Financialaccounts.xlsx", {
        ...multiFileOptions(yearEndMonth),
        saveRecalculatedTo: dir,
      });
      workbook = result["MnthP&L"];
    }, 600000);

    afterAll(() => {
      if (dir) rmSync(dir, { recursive: true, force: true });
    });

    for (const row of ROWS) {
      it(`row ${row}: each month as the workbook computes it`, () => {
        const differ = MONTH_COLUMNS.filter(
          (column) => Math.abs((workbook[`${column}${row}`] ?? 0) - engine[`${column}${row}`]) >= 0.005,
        ).map((column) => `${column}${row}: workbook ${workbook[`${column}${row}`]}, engine ${engine[`${column}${row}`]}`);
        expect(differ).toEqual([]);
      });
    }

    it("has a month the operating profit moves in", () => {
      expect(MONTH_COLUMNS.some((column) => Math.abs(workbook[`${column}43`] ?? 0) >= 0.005)).toBe(true);
    });
  },
  900000,
);
