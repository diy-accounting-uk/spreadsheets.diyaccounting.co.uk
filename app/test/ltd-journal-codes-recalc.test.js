// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// ltd-journal-codes-recalc.test.js — a Company book with a journal on every
// code, recalculated in LibreOffice: each code's column feeds its trial
// balance row in the journal's own month, a journal on exchange gains and
// losses reaches the published accounts, every cell matches the calculator,
// and each of the Journals sheet's own checks fails on a corrupted cell. The
// sheet reports a balanced journal under codes that no column has.
//
// Requires: LibreOffice installed (brew install --cask libreoffice).

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { mkdtempSync, readFileSync, rmSync } from "fs";
import { join, resolve } from "path";
import { tmpdir } from "os";
import JSZip from "jszip";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { resolveInputs } from "../lib/product-workbook.js";
import { buildSheetMap, hasLibreOffice, loadSharedStrings, readCellValue, runMultiFileSpreadsheet } from "../lib/spreadsheet-runner.js";
import { calculateExpectedTax } from "../lib/tax/income-tax.js";
import { checkAgainstBook } from "../bin/reconcile.js";
import { JOURNALS_SHEET, checkCompliance, multiFileOptions, standardReads } from "../products/ltd.js";
import { JOURNAL_COLUMNS_AGREE_CHECK, JOURNAL_LINES_HAVE_COLUMN_CHECK, JOURNAL_TOTALS_CHECK } from "../products/ltd/checks/journals.js";
import { journalCodeColumns } from "../products/ltd/journal-columns.js";
import { everyCodeBook } from "./helpers/every-journal-code-book.js";
import { writtenWorkbooks } from "./helpers/workbook-integrity-books.js";

const describeCalc = hasLibreOffice() ? describe : describe.skip;
const HUB = "Financialaccounts.xlsx";
const columnOf = Object.fromEntries(journalCodeColumns().map(({ code, column }) => [code, column]));
const MISCODED_JOURNALS = [
  { name: "under codes outside the list", codes: ["ZZ", "YY"] },
  { name: "under account numbers", codes: [1350, 5700] },
  { name: "with no code", codes: ["", ""] },
];
const failing = (checks) => checks.filter((check) => !check.pass && check.severity !== "warning").map((check) => check.name);

describeCalc(
  "a Company book with a journal on every code, recalculated by LibreOffice",
  () => {
    const { book, lines } = everyCodeBook();
    const dirs = [];
    let inputs;
    let engine;
    let workbook;
    let withoutExchange;
    let miscoded;

    const complianceOf = (results) =>
      failing(checkCompliance(results, { ...inputs.scenario, ...inputs.scenario.expected }, inputs.taxData, calculateExpectedTax));

    beforeAll(async () => {
      inputs = await resolveInputs(book, lines, {});
      const recalculate = async (bookLines, writes) => {
        const dir = mkdtempSync(join(tmpdir(), "ltd-journal-codes-recalc-"));
        dirs.push(dir);
        const written = await writtenWorkbooks(book, bookLines);
        const buffers = Object.fromEntries([...written].filter(([name]) => name.endsWith(".xlsx")));
        return runMultiFileSpreadsheet(buffers, writes, standardReads(), HUB, {
          ...multiFileOptions(inputs.yearEndMonth),
          saveRecalculatedTo: dir,
        });
      };
      const exchange = lines.find((line) => line.sourceJournalID === "journal" && line.accountMainID === "exchange-differences");
      const others = lines.filter((line) => line.entryNumber !== exchange.entryNumber);
      [workbook, withoutExchange, ...miscoded] = await Promise.all([
        recalculate(lines, {}),
        recalculate(others, {}),
        ...MISCODED_JOURNALS.map(({ codes: [debit, credit] }) =>
          recalculate(lines, { [HUB]: { [JOURNALS_SHEET]: { C19: debit, C21: credit } } }),
        ),
      ]);
      engine = calculateFromDiyaGl(book, lines, "ltd", inputs.taxData, inputs.scenario);
    }, 900000);

    afterAll(() => {
      for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
    });

    it("matches the calculator on every cell it works out", () => {
      expect(failing(checkAgainstBook(workbook, engine))).toEqual([]);
      expect(Math.abs(workbook.TrialBalance.EJ91)).toBeLessThanOrEqual(0.01);
    });

    it("puts each code's journals in the code's own column", () => {
      const sheet = workbook[JOURNALS_SHEET];
      const totals = {};
      for (const { account, debit, credit } of inputs.scenario.journals) totals[account] = (totals[account] || 0) + debit - credit;
      for (const { account, column, code } of journalCodeColumns()) expect(sheet[`${column}15`], code).toBeCloseTo(totals[account], 2);
    });

    it("takes a journal on exchange gains and losses to the published profit and loss account", () => {
      const amount = inputs.scenario.journals.find(({ account }) => account === "exchange-differences").debit;
      expect(amount).toBeGreaterThan(0);
      const moved = (sheet, cell) => workbook[sheet][cell] - withoutExchange[sheet][cell];
      expect(moved("MnthP&L", "B36")).toBeCloseTo(amount, 2);
      expect(moved("PubP&L", "F44")).toBeCloseTo(amount, 2);
      expect(moved("PubP&L", "F46")).toBeCloseTo(-amount, 2);
      expect(workbook.PubBalSht.F33).toBeCloseTo(workbook.PubBalSht.F39, 2);
    });

    it("passes the Journals sheet's checks", () => {
      const names = [JOURNAL_COLUMNS_AGREE_CHECK, JOURNAL_LINES_HAVE_COLUMN_CHECK, JOURNAL_TOTALS_CHECK];
      const run = checkCompliance(workbook, { ...inputs.scenario, ...inputs.scenario.expected }, inputs.taxData, calculateExpectedTax);
      expect(run.filter(({ name }) => names.includes(name)).map(({ name, pass }) => [name, pass])).toEqual(
        names.map((name) => [name, true]),
      );
    });

    it.each([
      [`${columnOf.FX}16`, JOURNAL_COLUMNS_AGREE_CHECK],
      ["J16", JOURNAL_LINES_HAVE_COLUMN_CHECK],
      [`${columnOf.LP}15`, JOURNAL_TOTALS_CHECK],
    ])("fails one check when the cached %s is corrupted", async (cell, check) => {
      const zip = await JSZip.loadAsync(readFileSync(resolve(dirs[0], HUB)));
      const path = (await buildSheetMap(zip)).get(JOURNALS_SHEET);
      const xml = await zip.file(path).async("string");
      const corrupted = xml.replace(new RegExp(`(<c r="${cell}"[^>]*>(?:(?!</c>).)*?<v>)([^<]*)(</v>)`, "s"), "$199999$3");
      expect(corrupted).not.toBe(xml);
      const value = readCellValue(corrupted, cell, await loadSharedStrings(zip));
      const before = complianceOf(workbook);
      const after = complianceOf({ ...workbook, [JOURNALS_SHEET]: { ...workbook[JOURNALS_SHEET], [cell]: value } });
      expect(after.filter((name) => !before.includes(name))).toEqual([check]);
    });

    it.each(MISCODED_JOURNALS.map(({ name }, index) => [name, index]))("reports a balanced journal %s", (_name, index) => {
      // The prepayment: 900 on row 19 against 900 on row 21.
      expect(workbook[JOURNALS_SHEET].J16).toBe(0);
      expect(miscoded[index][JOURNALS_SHEET].J16).toBe(1800);
      expect(complianceOf(miscoded[index])).toContain(JOURNAL_LINES_HAVE_COLUMN_CHECK);
    });
  },
  900000,
);
