// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// ltd-trial-balance-recalc.test.js — the Company fixture book's written
// workbooks, recalculated by LibreOffice across their links, hold a
// TrialBalance equal to the book's own balances: the opening column D equals
// the opening journal, each month's closing column equals the lines to that
// month end, and the final column EJ equals the lines with the year-end
// postings. The workbook spreads four registers over the months (depreciation,
// disposals, the stock movement and the corporation tax charge), where the
// book posts them once at the year end; at a month end each of those
// registers' rows is compared as one sum, in which its own movement nets.
//
// Requires: LibreOffice installed (brew install --cask libreoffice).

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { mkdtempSync, rmSync } from "fs";
import { join } from "path";
import { tmpdir } from "os";
import { companyBook, writtenWorkbooks } from "./helpers/workbook-integrity-books.js";
import { CLOSE_ROWS, RETAINED_EARNINGS, ROW_OF_ACCOUNT } from "./helpers/trial-balance-rows.js";
import { runMultiFileSpreadsheet, hasLibreOffice } from "../lib/spreadsheet-runner.js";
import { multiFileOptions } from "../products/ltd.js";
import { trialBalance } from "../lib/book-queries.js";
import { yearEndPostings } from "../lib/posting-rules.js";
import { extractTaxDataFromBook } from "../lib/diya-gl-loader.js";
import { isOpeningBalanceLine } from "../lib/scenario-extractor.js";

const describeCalc = hasLibreOffice() ? describe : describe.skip;

const FIRST_ROW = 4;
const LAST_ROW = 90;
const BALANCE_ROW = 91;
const OPENING_COLUMN = "D";
const FINAL_COLUMN = "EJ";
// Each month block is eleven columns wide and closes on its last: O, Z, AK and on to EF.
const FIRST_CLOSING_COLUMN = "O";
const MONTH_BLOCK_WIDTH = 11;

// The rows on which the workbook posts a register's figure month by month,
// both legs of it, where the book posts it at the year end.
const MONTHLY_REGISTER_ROWS = {
  "depreciation": [11, 12, 13, 14, 15, 87],
  "disposals": [17, 86],
  "stock": [19, 60],
  "corporation tax": [35, 47],
};

const columnIndex = (column) => [...column].reduce((total, letter) => total * 26 + letter.charCodeAt(0) - 64, 0) - 1;
const columnOf = (index) => {
  let column = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) column = String.fromCharCode(65 + ((n - 1) % 26)) + column;
  return column;
};
const CLOSING_COLUMNS = Array.from({ length: 12 }, (_, month) => columnOf(columnIndex(FIRST_CLOSING_COLUMN) + MONTH_BLOCK_WIDTH * month));

const toThePenny = (a, b) => Math.abs(a - b) < 0.005;
const isoOf = (date) => (date instanceof Date ? date.toISOString() : String(date)).slice(0, 10);
const monthEnds = (periodStart) => {
  const year = Number(periodStart.slice(0, 4));
  const month = Number(periodStart.slice(5, 7)) - 1;
  return CLOSING_COLUMNS.map((_, offset) => new Date(Date.UTC(year, month + offset + 1, 0)).toISOString().slice(0, 10));
};

/** The book's balances summed onto TrialBalance rows; retained earnings goes to the close rows together. */
function bookRows(balances) {
  const rows = new Map();
  const unmapped = [];
  for (const { account, debit, credit } of balances.accounts) {
    const key = account === RETAINED_EARNINGS ? CLOSE_ROWS.join("+") : ROW_OF_ACCOUNT[account];
    if (key === undefined) unmapped.push(account);
    else rows.set(key, (rows.get(key) ?? 0) + debit - credit);
  }
  return { rows, unmapped };
}

/** Every row of one TrialBalance column against the book's balances, with some rows compared only as sums. */
function differences(workbook, column, balances, groups = {}) {
  const { rows, unmapped } = bookRows(balances);
  const comparisons = new Map();
  const grouped = new Set();
  for (const [name, members] of Object.entries({ ...groups, [CLOSE_ROWS.join("+")]: CLOSE_ROWS })) {
    comparisons.set(name, members);
    for (const row of members) grouped.add(row);
  }
  for (let row = FIRST_ROW; row <= LAST_ROW; row++) if (!grouped.has(row)) comparisons.set(row, [row]);
  const bookFigure = (key, members) =>
    members.length === 1
      ? (rows.get(members[0]) ?? 0)
      : rows.has(key)
        ? rows.get(key)
        : members.reduce((total, row) => total + (rows.get(row) ?? 0), 0);
  const found = [];
  for (const [key, members] of comparisons) {
    const workbookFigure = members.reduce((total, row) => total + (workbook[`${column}${row}`] ?? 0), 0);
    const book = bookFigure(key, members);
    if (!toThePenny(workbookFigure, book)) found.push(`${column} ${key}: workbook ${workbookFigure.toFixed(2)}, book ${book.toFixed(2)}`);
  }
  return { found, unmapped };
}

describeCalc(
  "the Company fixture book's recalculated TrialBalance equals the book's balances",
  () => {
    const { book, lines } = companyBook();
    const taxData = extractTaxDataFromBook(book, "ltd");
    const periodStart = isoOf(book.documentInfo.periodCoveredStart);
    const ends = monthEnds(periodStart);
    let trial;
    let dir;

    beforeAll(async () => {
      const written = await writtenWorkbooks(book, lines);
      const buffers = Object.fromEntries([...written].filter(([name]) => name.endsWith(".xlsx")));
      const cells = [];
      for (let row = FIRST_ROW; row <= BALANCE_ROW; row++) {
        for (const column of [OPENING_COLUMN, ...CLOSING_COLUMNS, FINAL_COLUMN]) cells.push(`${column}${row}`);
      }
      dir = mkdtempSync(join(tmpdir(), "ltd-trial-balance-recalc-"));
      const yearEndMonth = Number(isoOf(book.documentInfo.periodCoveredEnd).slice(5, 7));
      const result = await runMultiFileSpreadsheet(buffers, {}, { TrialBalance: cells }, "Financialaccounts.xlsx", {
        ...multiFileOptions(yearEndMonth),
        saveRecalculatedTo: dir,
      });
      trial = result.TrialBalance;
    }, 600000);

    afterAll(() => {
      if (dir) rmSync(dir, { recursive: true, force: true });
    });

    it("balances in every column", () => {
      for (const column of [OPENING_COLUMN, ...CLOSING_COLUMNS, FINAL_COLUMN]) {
        expect(toThePenny(trial[`${column}${BALANCE_ROW}`], 0), column).toBe(true);
      }
    });

    it("holds the opening journal in column D, row by row", () => {
      const { found, unmapped } = differences(trial, OPENING_COLUMN, trialBalance(book, lines.filter(isOpeningBalanceLine)));
      expect(unmapped).toEqual([]);
      expect(found).toEqual([]);
    });

    it("holds the lines to each month end in that month's closing column, the monthly registers as sums", () => {
      const found = [];
      CLOSING_COLUMNS.forEach((column, month) => {
        const outcome = differences(trial, column, trialBalance(book, lines, { to: ends[month] }), MONTHLY_REGISTER_ROWS);
        expect(outcome.unmapped, column).toEqual([]);
        found.push(...outcome.found);
      });
      expect(found).toEqual([]);
    });

    it("holds the lines and the year-end postings in column EJ, row by row", () => {
      const balances = trialBalance(book, lines, { yearEndPostings: yearEndPostings(book, lines, taxData) });
      const { found, unmapped } = differences(trial, FINAL_COLUMN, balances);
      expect(unmapped).toEqual([]);
      expect(found).toEqual([]);
      const nonNil = [];
      for (let row = FIRST_ROW; row <= LAST_ROW; row++) if (!toThePenny(trial[`${FINAL_COLUMN}${row}`] ?? 0, 0)) nonNil.push(row);
      expect(nonNil.length).toBeGreaterThan(30);
    });

    it("spreads each monthly register over the months, so its rows part from the book's one by one", () => {
      const lastMonth = CLOSING_COLUMNS.length - 1;
      const { found } = differences(trial, CLOSING_COLUMNS[lastMonth], trialBalance(book, lines, { to: ends[lastMonth] }));
      const parted = new Set(found.map((entry) => entry.split(":")[0].split(" ")[1]));
      for (const [register, rows] of Object.entries(MONTHLY_REGISTER_ROWS)) {
        expect(
          rows.some((row) => parted.has(String(row))),
          register,
        ).toBe(true);
      }
    });

    it("names the one cell of the recalculated workbook that parts from the book", () => {
      const rentRow = ROW_OF_ACCOUNT["rent-and-rates"];
      const column = CLOSING_COLUMNS[2];
      const broken = { ...trial, [`${column}${rentRow}`]: trial[`${column}${rentRow}`] + 1 };
      const found = [];
      CLOSING_COLUMNS.forEach((closing, month) => {
        found.push(...differences(broken, closing, trialBalance(book, lines, { to: ends[month] }), MONTHLY_REGISTER_ROWS).found);
      });
      expect(found.map((entry) => entry.split(":")[0])).toEqual([`${column} ${rentRow}`]);
    });

    it("names the rows and months a changed line moves, and no other", () => {
      const purchase = lines.find(
        (line) => line.sourceJournalID === "purchases" && line.accountMainID === "rent-and-rates" && !line["diya-gl:vatPeriodEnd"],
      );
      const changed = lines.map((line) => (line === purchase ? { ...line, amount: line.amount + 120 } : line));
      const month = ends.findIndex((end) => isoOf(purchase.postingDate) <= end);
      const found = [];
      CLOSING_COLUMNS.forEach((column, index) => {
        found.push(...differences(trial, column, trialBalance(book, changed, { to: ends[index] }), MONTHLY_REGISTER_ROWS).found);
      });
      const moved = new Set(found.map((entry) => entry.split(":")[0]));
      const expected = new Set();
      // The rent row takes the net, trade creditors the gross and VAT the tax.
      for (const column of CLOSING_COLUMNS.slice(month))
        for (const row of [ROW_OF_ACCOUNT["rent-and-rates"], ROW_OF_ACCOUNT["trade-creditors"], ROW_OF_ACCOUNT["vat-liability"]])
          expected.add(`${column} ${row}`);
      expect(moved).toEqual(expected);
    });
  },
  900000,
);
