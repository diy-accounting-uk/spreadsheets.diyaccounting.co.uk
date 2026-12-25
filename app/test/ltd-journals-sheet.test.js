// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// ltd-journals-sheet.test.js — the Company workbook's Journals sheet. Its
// column headings give every journal code a column, each month's journal
// column of the trial balance looks its row's code up there, the package
// writer puts each in-year journal line of a book on a row of its own, and
// the package reader gives the lines back.

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import JSZip from "jszip";
import { buildSheetMap, readCellValue, loadSharedStrings } from "../lib/spreadsheet-runner.js";
import { asReadFromWorkbook, linesOutsideYear } from "../lib/year-lines.js";
import { loadDiyaGlData, diyaGlToScenario, extractTaxDataFromBook } from "../lib/diya-gl-loader.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { calculateExpectedTax } from "../lib/tax/income-tax.js";
import { ACCOUNT_CODES } from "../lib/account-codes.js";
import { JOURNAL_CODES, accountOfJournalCell } from "../lib/journal-codes.js";
import { inYearJournalRows } from "../lib/journal-accounts.js";
import { analyseCachedValues } from "../lib/cached-values.js";
import { savePackageZip, saveWorkbookFiles } from "../lib/product-workbook.js";
import { readBookSource } from "../lib/diya-gl-interchange.js";
import { PRODUCTS } from "../lib/products.js";
import { everyCodeBook } from "./helpers/every-journal-code-book.js";
import {
  cellWrites,
  JOURNALS_SHEET,
  JOURNALS_FIRST_ROW,
  JOURNALS_LAST_ROW,
  JOURNALS_COLUMNS,
  JOURNALS_YEAR_COLUMN,
  checkCompliance,
} from "../products/ltd.js";
import { JOURNALS_IN_PERIOD_CHECK } from "../products/ltd/checks/index.js";
import { JOURNALS_CHECK_ROW, JOURNALS_CODE_ROW, JOURNALS_FIRST_MONTH_ROW, JOURNALS_YEAR_TOTAL_ROW } from "../products/ltd/layout.js";
import { journalCodeColumns } from "../products/ltd/journal-columns.js";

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
  return {
    sharedStrings,
    journals: await xmlOf(JOURNALS_SHEET),
    trialBalance: await xmlOf("TrialBalance"),
    monthlyProfitAndLoss: await xmlOf("MnthP&L"),
    publishedProfitAndLoss: await xmlOf("PubP&L"),
  };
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

const LAST_MONTH_ROW = JOURNALS_FIRST_MONTH_ROW + 11;
const columns = journalCodeColumns();
const lastColumn = columns.at(-1).column;
const codesByRow = Map.groupBy(columns, ({ trialBalanceRow }) => trialBalanceRow);

describe("the Journals sheet of Financialaccounts.xlsx", () => {
  it("heads one column with each journal code and its name", async () => {
    const { journals, sharedStrings } = await templateSheets();
    const at = (column, row) => readCellValue(journals, `${column}${row}`, sharedStrings);
    expect(columns).toHaveLength(49);
    for (const { code, name, column } of columns) {
      expect([at(column, JOURNALS_CODE_ROW), at(column, JOURNALS_CODE_ROW - 1)]).toEqual([code, name]);
    }
    expect(journals).not.toMatch(/<c r="H\d+"/);
  });

  it("checks both sides of every line against the columns, so that a balanced journal cannot cancel itself", async () => {
    const { journals } = await templateSheets();
    const sides = (range) => [`SUMIF(${range},">0")`, `SUMIF(${range},"<0")`];
    const [debits, credits] = sides(`J${JOURNALS_FIRST_ROW}:J${JOURNALS_LAST_ROW}`);
    const [posted, postedBelowNil] = sides(`L${JOURNALS_FIRST_ROW}:${lastColumn}${JOURNALS_LAST_ROW}`);
    expect(formulaAt(journals, `J${JOURNALS_CHECK_ROW}`)).toBe(`ROUND(${debits}-${credits}-${posted}+${postedBelowNil},2)`);
  });

  it("offers the codes as a list in every entry's code cell", async () => {
    const { journals } = await templateSheets();
    const validation = journals.match(/<dataValidation [^>]*type="list"[^>]*sqref="([^"]*)"[^>]*><formula1>([^<]*)<\/formula1>/);
    expect(validation.slice(1)).toEqual([
      `C${JOURNALS_FIRST_ROW}:C${JOURNALS_LAST_ROW}`,
      `$L$${JOURNALS_CODE_ROW}:$${lastColumn}$${JOURNALS_CODE_ROW}`,
    ]);
  });

  it("works out each row's month and debit less credit, and puts it under the row's code", async () => {
    const { journals } = await templateSheets();
    for (const row of [JOURNALS_FIRST_ROW, JOURNALS_LAST_ROW]) {
      expect(formulaAt(journals, `I${row}`)).toBe(`IF(A${row}="","",MOD(MONTH(A${row})-MONTH(Admin!$B$9),12)+1)`);
      expect(formulaAt(journals, `J${row}`)).toBe(`N(D${row})-N(E${row})`);
      for (const { column } of columns) {
        expect(formulaAt(journals, `${column}${row}`)).toBe(`IF($C${row}=${column}$${JOURNALS_CODE_ROW},$J${row}," ")`);
      }
    }
  });

  it("totals each column by month and for the year, in a closed group of rows above the entries", async () => {
    const { journals } = await templateSheets();
    const entries = (column) => `${column}$${JOURNALS_FIRST_ROW}:${column}$${JOURNALS_LAST_ROW}`;
    for (const { column } of columns) {
      for (const row of [JOURNALS_FIRST_MONTH_ROW, LAST_MONTH_ROW]) {
        expect(formulaAt(journals, `${column}${row}`)).toBe(
          `SUMIFS(${entries(column)},$I$${JOURNALS_FIRST_ROW}:$I$${JOURNALS_LAST_ROW},$I${row})`,
        );
      }
      expect(formulaAt(journals, `${column}${JOURNALS_YEAR_TOTAL_ROW}`)).toBe(
        `SUM(${column}${JOURNALS_FIRST_ROW}:${column}${JOURNALS_LAST_ROW})`,
      );
      expect(formulaAt(journals, `${column}${JOURNALS_CHECK_ROW}`)).toContain(
        `SUM(${column}${JOURNALS_FIRST_MONTH_ROW}:${column}${LAST_MONTH_ROW})`,
      );
    }
    for (let row = JOURNALS_FIRST_MONTH_ROW; row <= LAST_MONTH_ROW; row++) {
      expect(journals).toContain(`<row r="${row}" hidden="1" outlineLevel="1">`);
    }
  });

  it("feeds every journal row of the trial balance in each month's journal column, by the code in column A", async () => {
    const { trialBalance, sharedStrings } = await templateSheets();
    const totals = `Journals!$L$${JOURNALS_FIRST_MONTH_ROW}:$${lastColumn}$${LAST_MONTH_ROW}`;
    const codes = `Journals!$L$${JOURNALS_CODE_ROW}:$${lastColumn}$${JOURNALS_CODE_ROW}`;
    for (const [row, [first, ...rest]] of codesByRow) {
      expect(readCellValue(trialBalance, `A${row}`, sharedStrings)).toBe(first.code);
      MONTH_CLOSINGS.forEach((closing, index) => {
        const lookup = (key) => `INDEX(${totals},${index + 1},MATCH(${key},${codes},0))`;
        expect(formulaAt(trialBalance, `${columnBefore(closing)}${row}`)).toBe(
          [lookup(`$A${row}`), ...rest.map(({ code }) => lookup(`"${code}"`))].join("+"),
        );
      });
    }
    expect([...codesByRow.values()].filter((codes) => codes.length > 1).map((codes) => codes.map(({ code }) => code))).toEqual([
      ["DR", "DDP"],
      ["WD", "PN"],
      ["LP", "INT"],
    ]);
  });

  it("carries exchange gains and losses from their journals to the profit and loss accounts", async () => {
    const { trialBalance, monthlyProfitAndLoss, publishedProfitAndLoss } = await templateSheets();
    expect(formulaAt(trialBalance, "O63")).toBe("SUM(D63:N63)");
    expect(formulaAt(trialBalance, "EF63")).toBe("SUM(DU63:EE63)");
    expect(formulaAt(trialBalance, "EJ63")).toBe("SUM(EF63:EH63)");
    expect(formulaAt(monthlyProfitAndLoss, "C36")).toBe("TrialBalance!O83+TrialBalance!O88+TrialBalance!O89+TrialBalance!O63-0");
    expect(formulaAt(publishedProfitAndLoss, "E39")).toBe("TrialBalance!EJ83+TrialBalance!EJ88+TrialBalance!EJ89+TrialBalance!EJ63");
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
      ["prepayments-and-accrued-income", 900, 0],
      ["accruals-and-deferred-income", 0, 1500],
      ["insurance", 0, 900],
      ["legal-and-professional", 1500, 0],
      ["casual-wages", 600, 0],
      ["accruals-and-deferred-income", 0, 600],
    ]);
  });

  it("writes each on a row of its own, dated on the package's period", () => {
    const sheet = cellWrites(scenario, 2025, 3)["Financialaccounts.xlsx"][JOURNALS_SHEET];
    const at = (column, index) => sheet[`${JOURNALS_COLUMNS[column]}${JOURNALS_FIRST_ROW + index}`];
    // 31 March 2026 and 1 April 2026 as Excel serials.
    expect([at("date", 0), at("reverseOn", 0)]).toEqual([46112, 46113]);
    expect([at("account", 1), at("debit", 1), at("credit", 1), at("reference", 1)]).toEqual(["AC", undefined, 1500, "JNL-ACC-001"]);
    expect(at("reason", 3)).toBe("Accountancy fee for the year, invoiced after the year end");
    expect(Object.keys(sheet).some((ref) => ref.endsWith(String(JOURNALS_FIRST_ROW + 6)))).toBe(false);
  });

  it("refuses a journal on an account that has no code", () => {
    const uncoded = { ...scenario.journals[0], account: "fixed-asset-purchases" };
    expect(() => cellWrites({ ...scenario, journals: [uncoded] }, 2025, 3)).toThrow("Account fixed-asset-purchases has no journal code");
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

// An account's number, or its id where it never had a number.
function earlierCell(ref, longCode) {
  const { account } = ACCOUNT_CODES.ltd.find((entry) => entry.longCode === longCode);
  return /^\d+$/.test(account) ? `<c r="${ref}"><v>${account}</v></c>` : `<c r="${ref}" t="inlineStr"><is><t>${account}</t></is></c>`;
}

// The sheet as packages wrote it before it had a column for each code: the
// headings on row 4, the entries under them and the account numbers in C.
async function withAccountNumbers(packageZip) {
  const outer = await JSZip.loadAsync(packageZip);
  const path = Object.keys(outer.files).find((name) => name.endsWith("Financialaccounts.xlsx"));
  const zip = await JSZip.loadAsync(await outer.file(path).async("uint8array"));
  const sheet = (await buildSheetMap(zip)).get(JOURNALS_SHEET);
  const up = (row) => Number(row) - 14;
  const xml = (await zip.file(sheet).async("string"))
    .replace(/<row r="([3-9]|1[0-7])".*?<\/row>/gs, "")
    .replace(/<c r="C(\d+)"[^>]*? t="inlineStr"[^>]*><is><t[^>]*>([A-Z]+)<\/t><\/is><\/c>/g, (_, row, code) =>
      earlierCell(`C${row}`, accountOfJournalCell(code)),
    )
    .replace(/<row r="(\d{2,})"/g, (_, row) => `<row r="${up(row)}"`)
    .replace(/<c r="([A-Z]+)(\d{2,})"/g, (_, column, row) => `<c r="${column}${up(row)}"`);
  zip.file(sheet, xml);
  outer.file(path, await zip.generateAsync({ type: "uint8array" }));
  return { zip: await outer.generateAsync({ type: "uint8array" }), xml };
}

describe("a book with a journal on every code, read back by the package reader", () => {
  it("gives the same lines from the codes and from the account numbers of an earlier package", async () => {
    const { book, lines } = everyCodeBook();
    const { zip, filename } = await savePackageZip(book, lines);
    const read = await readBookSource(zip, filename, { products: PRODUCTS });
    const journalsOf = (of) => {
      const { journals } = diyaGlToScenario(of.book, of.lines, "ltd");
      return journals.map(({ date, reference, account, debit, credit, reason }) => ({ date, reference, account, debit, credit, reason }));
    };
    const written = journalsOf({ book, lines });
    expect(journalsOf(read)).toEqual(written);
    expect(new Set(written.map(({ account }) => account))).toEqual(new Set(JOURNAL_CODES.map(({ account }) => account)));
    const earlier = await withAccountNumbers(zip);
    expect(earlier.xml).toContain('<c r="C5"><v>1350</v></c>');
    expect((await readBookSource(earlier.zip, filename, { products: PRODUCTS })).lines).toEqual(read.lines);
  }, 60000);

  it("gives back a journal on J, bank interest paid, on the account it was entered on", async () => {
    const { book, lines } = loadDiyaGlData(ACCRUALS_DIR);
    const interest = (entryNumber, accountMainID, debitCreditCode) => ({
      entryNumber,
      sourceJournalID: "journal",
      postingDate: "2026-03-31",
      accountMainID,
      debitCreditCode,
      amount: 42.5,
      documentType: "journal",
      documentReference: "JNL-INT-001",
      detailComment: "Overdraft interest not yet charged",
      taxCode: "OS",
      taxRate: 0,
    });
    const accounts = {
      ...book.accounts,
      purchases: { ...book.accounts.purchases, "bank-interest-paid": { accountMainDescription: "Bank interest paid" } },
    };
    const withInterest = [...lines, interest("INT-1", "bank-interest-paid", "D"), interest("INT-2", "accruals-and-deferred-income", "C")];
    const { zip, filename } = await savePackageZip({ ...book, accounts }, withInterest);
    const read = await readBookSource(zip, filename, { products: PRODUCTS });
    const entry = read.lines.filter((line) => line.documentReference === "JNL-INT-001");
    expect(entry.map((line) => [line.accountMainID, line.debitCreditCode, line.amount])).toEqual([
      ["bank-interest-paid", "D", 42.5],
      ["accruals-and-deferred-income", "C", 42.5],
    ]);
  }, 60000);

  it("is refused by the row for a text that is no journal code", async () => {
    const { book, lines } = loadDiyaGlData(ACCRUALS_DIR);
    const { zip, filename } = await savePackageZip(book, lines);
    const outer = await JSZip.loadAsync(zip);
    const path = Object.keys(outer.files).find((name) => name.endsWith("Financialaccounts.xlsx"));
    const inner = await JSZip.loadAsync(await outer.file(path).async("uint8array"));
    const sheet = (await buildSheetMap(inner)).get(JOURNALS_SHEET);
    const xml = await inner.file(sheet).async("string");
    const cell = `C${JOURNALS_FIRST_ROW}`;
    const pasted = xml.replace(new RegExp(`<c r="${cell}"[^>]*?>.*?</c>`), `<c r="${cell}" t="inlineStr"><is><t>ZZ</t></is></c>`);
    expect(pasted).not.toBe(xml);
    inner.file(sheet, pasted);
    outer.file(path, await inner.generateAsync({ type: "uint8array" }));
    const bytes = await outer.generateAsync({ type: "uint8array" });
    await expect(readBookSource(bytes, filename, { products: PRODUCTS })).rejects.toThrow(
      `Journals row ${JOURNALS_FIRST_ROW} names "ZZ", which is not a journal code`,
    );
  }, 60000);
});

describe("the figures a written package stores for its Journals sheet", () => {
  const { book, lines } = loadDiyaGlData(ACCRUALS_DIR);
  const storedCheck = async (codes) => {
    const { files } = await saveWorkbookFiles(book, lines);
    const zip = await JSZip.loadAsync(files.find(({ name }) => name === "Financialaccounts.xlsx").bytes);
    const path = (await buildSheetMap(zip)).get(JOURNALS_SHEET);
    let xml = await zip.file(path).async("string");
    for (const [ref, code] of Object.entries(codes)) {
      const cell = new RegExp(`<c r="${ref}"[^>]*?>.*?</c>`);
      expect(xml).toMatch(cell);
      xml = xml.replace(cell, code);
    }
    zip.file(path, xml);
    const { bytes } = await analyseCachedValues(null, await zip.generateAsync({ type: "uint8array" }), { today: 46400 });
    const stored = await JSZip.loadAsync(bytes);
    return readCellValue(await stored.file(path).async("string"), `J${JOURNALS_CHECK_ROW}`, await loadSharedStrings(stored));
  };
  const text = (ref, code) => `<c r="${ref}" t="inlineStr"><is><t>${code}</t></is></c>`;

  it("are nil in the check of the lines for a book's own journals", async () => {
    expect(await storedCheck({})).toBe(0);
  }, 60000);

  // The prepayment: 900 on row 19 against 900 on row 21.
  it.each([
    ["under codes outside the list", { C19: text("C19", "ZZ"), C21: text("C21", "YY") }],
    ["under account numbers", { C19: '<c r="C19"><v>1350</v></c>', C21: '<c r="C21"><v>5700</v></c>' }],
    ["with no code", { C19: '<c r="C19"/>', C21: '<c r="C21"/>' }],
  ])(
    "show both sides of a balanced journal %s",
    async (_name, codes) => {
      expect(await storedCheck(codes)).toBe(1800);
    },
    60000,
  );
});

describe("a journal dated outside the accounting period", () => {
  const { book: accrualsBook, lines } = loadDiyaGlData(ACCRUALS_DIR);
  const checkOf = (bookLines, book = accrualsBook) => {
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

  it("fails the in-period check in a workbook that holds it, and is in no figure of a DIYA-GL book", () => {
    const moved = lines.map((line) => (line.documentReference === "JNL-ACC-001" ? { ...line, postingDate: "2026-04-15" } : line));
    expect(checkOf(lines)).toMatchObject({ pass: true, actual: 0 });
    expect(checkOf(moved, asReadFromWorkbook(accrualsBook))).toMatchObject({ pass: false, actual: 2 });
    expect(checkOf(moved)).toMatchObject({ pass: true, actual: 0 });
    expect(linesOutsideYear(accrualsBook, moved).leftOut.map((line) => line.date)).toEqual(["2026-04-15", "2026-04-15"]);
  });
});
