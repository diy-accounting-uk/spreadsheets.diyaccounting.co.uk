// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// ltd-journals-sheet.test.js — the Company workbook's Journals sheet. Its
// lookup table gives every account the trial balance row the calculator
// posts that account's journals to, each month's journal column of the trial
// balance sums the sheet for its own row and month, the package writer puts
// each in-year journal line of a book on a row of its own, and the package
// reader gives the lines back.

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import JSZip from "jszip";
import { buildSheetMap, readCellValue, loadSharedStrings } from "../lib/spreadsheet-runner.js";
import { loadDiyaGlData, diyaGlToScenario, extractTaxDataFromBook } from "../lib/diya-gl-loader.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { calculateExpectedTax } from "../lib/tax/income-tax.js";
import { journalTrialBalanceRow } from "../lib/calculators/ltd.js";
import { REGISTER_OWNED_ACCOUNTS, inYearJournalRows } from "../lib/journal-accounts.js";
import { LOAN_JOURNAL_ACCOUNTS } from "../lib/loans.js";
import { LTD_PURCHASE_CODE_MAP, LTD_SALES_CODE_MAP } from "../lib/scenario-extractor.js";
import { savePackageZip } from "../lib/product-workbook.js";
import { readBookSource } from "../lib/diya-gl-interchange.js";
import { PRODUCTS } from "../lib/products.js";
import {
  cellWrites,
  JOURNALS_SHEET,
  JOURNALS_FIRST_ROW,
  JOURNALS_LAST_ROW,
  JOURNALS_COLUMNS,
  JOURNALS_TABLE_COLUMNS,
  JOURNALS_YEAR_COLUMN,
  checkCompliance,
} from "../products/ltd.js";
import { JOURNALS_IN_PERIOD_CHECK } from "../products/ltd/checks/index.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const TEMPLATE = resolve(ROOT, "app", "templates", "ltd", "Financialaccounts.xlsx");
const ACCRUALS_DIR = resolve(ROOT, "examples", "brickwork-pro-accruals", "ltd");

// The month closing columns of the trial balance; the column before each is
// that month's journal column.
const MONTH_CLOSINGS = ["O", "Z", "AK", "AV", "BG", "BR", "CC", "CN", "CY", "DJ", "DU", "EF"];
const columnBefore = (column) => {
  let n = [...column].reduce((total, letter) => total * 26 + letter.charCodeAt(0) - 64, 0) - 1;
  let name = "";
  while (n > 0) {
    name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
    n = Math.floor((n - 1) / 26);
  }
  return name;
};

async function templateSheets() {
  const zip = await JSZip.loadAsync(readFileSync(TEMPLATE));
  const sheetMap = await buildSheetMap(zip);
  const sharedStrings = await loadSharedStrings(zip);
  const xmlOf = async (name) => zip.file(sheetMap.get(name)).async("string");
  return { sharedStrings, journals: await xmlOf(JOURNALS_SHEET), trialBalance: await xmlOf("TrialBalance") };
}

const formulaAt = (xml, ref) => {
  const match = xml.match(new RegExp(`<c r="${ref}"[^>]*>(?:(?!</c>).)*?<f>([^<]*)</f>`, "s"));
  return match
    ? match[1]
        .replace(/&quot;/g, '"')
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&amp;/g, "&")
    : undefined;
};

// Every account an in-year journal can post to: the balance sheet accounts
// the calculator gives a journal row and the analysed income and expense
// accounts, less those a register owns, and the accounts the loan register's
// own year-end journals post to.
function journalAccounts() {
  const candidates = [
    "1300",
    "1310",
    "1350",
    "1400",
    "2100",
    "2150",
    "2160",
    "2200",
    "2350",
    "2400",
    "2410",
    "2500",
    "2600",
    "2700",
    "3100",
    "3200",
    "3300",
  ];
  const open = [...candidates, ...Object.keys(LTD_SALES_CODE_MAP), ...Object.keys(LTD_PURCHASE_CODE_MAP)].filter(
    (account) => REGISTER_OWNED_ACCOUNTS[account] === undefined,
  );
  return [...new Set([...open, ...LOAN_JOURNAL_ACCOUNTS])];
}

describe("the Journals sheet of Financialaccounts.xlsx", () => {
  it("looks each account up to the trial balance row the calculator posts its journals to", async () => {
    const { journals, sharedStrings } = await templateSheets();
    const table = {};
    for (let row = JOURNALS_FIRST_ROW; ; row++) {
      const account = readCellValue(journals, `${JOURNALS_TABLE_COLUMNS.account}${row}`, sharedStrings);
      if (account === null) break;
      table[String(account)] = readCellValue(journals, `${JOURNALS_TABLE_COLUMNS.row}${row}`, sharedStrings);
    }
    const expected = Object.fromEntries(journalAccounts().map((account) => [account, journalTrialBalanceRow(account)]));
    expect(table).toEqual(expected);
  });

  it("works out each row's trial balance row, month and debit less credit", async () => {
    const { journals } = await templateSheets();
    for (const row of [JOURNALS_FIRST_ROW, JOURNALS_LAST_ROW]) {
      expect(formulaAt(journals, `H${row}`)).toMatch(new RegExp(`^IF\\(C${row}="","",VLOOKUP\\(C${row},`));
      expect(formulaAt(journals, `I${row}`)).toBe(`IF(A${row}="","",MOD(MONTH(A${row})-MONTH(Admin!$B$9),12)+1)`);
      expect(formulaAt(journals, `J${row}`)).toBe(`N(D${row})-N(E${row})`);
    }
  });

  it("feeds every journal row of the trial balance in each month's journal column", async () => {
    const { trialBalance } = await templateSheets();
    const rows = [...new Set(journalAccounts().map(journalTrialBalanceRow))];
    const range = (column) => `Journals!$${column}$${JOURNALS_FIRST_ROW}:$${column}$${JOURNALS_LAST_ROW}`;
    for (const row of rows) {
      MONTH_CLOSINGS.forEach((closing, index) => {
        expect(formulaAt(trialBalance, `${columnBefore(closing)}${row}`)).toBe(
          `SUMIFS(${range("J")},${range("H")},${row},${range("I")},${index + 1})`,
        );
      });
    }
  });

  it("carries rows 21 and 27 from the opening balances to the year end", async () => {
    const { trialBalance } = await templateSheets();
    expect(formulaAt(trialBalance, "D21")).toBe("OpenAccounts!E17");
    expect(formulaAt(trialBalance, "D27")).toBe("-OpenAccounts!E27");
    expect(formulaAt(trialBalance, "O21")).toBe("SUM(D21:N21)");
    expect(formulaAt(trialBalance, "EF27")).toBe("SUM(DU27:EE27)");
    expect(formulaAt(trialBalance, "EJ21")).toBe("SUM(EF21:EH21)");
  });
});

describe("the package writer", () => {
  const { book, lines } = loadDiyaGlData(ACCRUALS_DIR);
  const scenario = diyaGlToScenario(book, lines, "ltd");

  it("takes the accrual, the prepayment and the holiday pay accrual as six journal rows", () => {
    expect(scenario.journals).toEqual(inYearJournalRows(lines));
    expect(scenario.journals.map((row) => [row.account, row.debit, row.credit])).toEqual([
      ["1350", 900, 0],
      ["2350", 0, 1500],
      ["5700", 0, 900],
      ["5800", 1500, 0],
      ["5101", 600, 0],
      ["2350", 0, 600],
    ]);
  });

  it("writes each on a row of its own, dated on the package's period", () => {
    const sheet = cellWrites(scenario, 2025, 3)["Financialaccounts.xlsx"][JOURNALS_SHEET];
    const at = (column, index) => sheet[`${JOURNALS_COLUMNS[column]}${JOURNALS_FIRST_ROW + index}`];
    // 31 March 2026 and 1 April 2026 as Excel serials.
    expect([at("date", 0), at("reverseOn", 0)]).toEqual([46112, 46113]);
    expect([at("account", 1), at("debit", 1), at("credit", 1), at("reference", 1)]).toEqual([2350, undefined, 1500, "JNL-ACC-001"]);
    expect(at("reason", 3)).toBe("Accountancy fee for the year, invoiced after the year end");
    expect(Object.keys(sheet).some((ref) => ref.endsWith(String(JOURNALS_FIRST_ROW + 6)))).toBe(false);
  });

  it("moves the dates with the period of a package whose year ends in another month", () => {
    const sheet = cellWrites(scenario, 2025, 6)["Financialaccounts.xlsx"][JOURNALS_SHEET];
    // The period's twelfth month is June, so 31 March 2026 lands on 30 June 2026.
    expect(sheet[`${JOURNALS_COLUMNS.date}${JOURNALS_FIRST_ROW}`]).toBe(46203);
  });

  it("refuses more journal lines than the sheet has rows for", () => {
    const many = Array.from({ length: JOURNALS_LAST_ROW - JOURNALS_FIRST_ROW + 2 }, () => scenario.journals[0]);
    expect(() => cellWrites({ ...scenario, journals: many }, 2025, 3)).toThrow(/the Journals sheet takes 300/);
  });
});

describe("a package with journals, read back by the package reader", () => {
  it("gives back each journal line with its date, account, side, amount, reference, reason and reversal date", async () => {
    const { book, lines } = loadDiyaGlData(ACCRUALS_DIR);
    const { zip, filename } = await savePackageZip(book, lines);
    const source = await readBookSource(zip, filename, { products: PRODUCTS });
    const shape = (row) => [row.date, row.account, row.debit, row.credit, row.reference, row.reason, row.reverse_on];
    expect(inYearJournalRows(source.lines).map(shape)).toEqual(inYearJournalRows(lines).map(shape));
  }, 60000);
});

describe("a journal dated outside the accounting period", () => {
  const { book, lines } = loadDiyaGlData(ACCRUALS_DIR);
  const checkOf = (bookLines) => {
    const taxData = extractTaxDataFromBook(book, "ltd");
    const scenario = diyaGlToScenario(book, bookLines, "ltd");
    const results = calculateFromDiyaGl(book, bookLines, "ltd", taxData, scenario);
    return checkCompliance(results, { ...scenario, ...scenario.expected }, taxData, calculateExpectedTax, null, {
      book,
      lines: bookLines,
    }).find((check) => check.name === JOURNALS_IN_PERIOD_CHECK);
  };

  it("is marked on the Journals sheet's Year column", async () => {
    const { journals } = await templateSheets();
    expect(formulaAt(journals, `${JOURNALS_YEAR_COLUMN}${JOURNALS_FIRST_ROW}`)).toBe(
      `IF(A${JOURNALS_FIRST_ROW}="","",IF(OR(A${JOURNALS_FIRST_ROW}<Admin!$B$9,A${JOURNALS_FIRST_ROW}>Admin!$B$32),"Outside the year",""))`,
    );
  });

  it("fails the in-period check, which the book with its journals in the year passes", () => {
    const moved = lines.map((line) => (line.documentReference === "JNL-ACC-001" ? { ...line, postingDate: "2026-04-15" } : line));
    expect(checkOf(lines)).toMatchObject({ pass: true, actual: 0 });
    expect(checkOf(moved)).toMatchObject({ pass: false, actual: 2 });
  });
});
