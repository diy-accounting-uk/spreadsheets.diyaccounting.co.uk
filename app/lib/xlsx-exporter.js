// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// xlsx-exporter.js — Extract diya-gl data from populated xlsx packages.
// Reverse of cellWrites: reads transaction rows from Sales/Purchases sheets,
// maps code letters back to accountMainIDs, extracts metadata.

import JSZip from "jszip";
import { buildSheetMap, readCellValue, loadSharedStrings } from "./spreadsheet-runner.js";
import { textAt } from "./anchors/run.js";
import {
  BST_PURCHASE_CODE_MAP,
  bstPurchaseCodeMapOn,
  TAXI_PURCHASE_CODE_MAP,
  SE_PURCHASE_CODE_MAP,
  LTD_PURCHASE_CODE_MAP,
  LTD_SALES_CODE_MAP,
  SALES_CODE_MAP,
  PAYSLIPS_STATUTORY_PAY_KINDS,
} from "./scenario-extractor.js";
import { calculateMileageAllowance } from "./tax/mileage.js";
import { REDUCED_VAT_RATE } from "./product-sheets/vat-rate.js";
import { flatRateFieldsOfMarkers, isMarkerSet } from "./flat-rate-scheme.js";
import { accountClasses } from "./account-classes.js";
import { accountOfLongCode, chartOfBook, isOnChart, longCodeOf, withAccountsInKeyOrder } from "./account-codes.js";
import { accountOfJournalCell } from "./journal-codes.js";
import { everyLeaseOnBalanceSheet, leaseAt } from "./leases.js";
import { LOAN_JOURNAL_REFERENCE_PREFIX } from "./loans.js";
import { bookAsV5 } from "./diya-gl-v5.js";
import { asReadFromWorkbook } from "./year-lines.js";
import { NoEntriesError } from "./no-entries-error.js";
import { PRIOR_YEAR_PROFIT_AND_LOSS_ROWS, ltdBankEntryOfRow } from "./ltd-layout.js";
import {
  JOURNALS_COLUMNS,
  JOURNALS_FIRST_ROW,
  JOURNALS_LAST_ROW,
  JOURNALS_SHEET,
  OPENING_LOANS_WITHIN_ONE_YEAR_CELL,
} from "../products/ltd/layout.js";
import {
  PAYSLIPS_ENTRY_COLUMNS,
  PAYSLIPS_DEDUCTION_COLUMNS,
  PAYSLIPS_EMPLOYEE_START_DATE_OFFSET,
  PAYSLIPS_EMPLOYEE_LEAVING_DATE_OFFSET,
  payslipsMonthEntryRows,
  payslipsWagesPaidCell,
} from "./payslips-layout.js";
import { parseCellRef } from "./template-formula-map.js";
import { readFileSync as readSchemaFile, existsSync as fileExists } from "fs";
import { resolve as resolvePath, dirname as directoryOf } from "path";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";
import unrepresentable from "../data/roundtrip-unrepresentable.json" with { type: "json" };
import { SAMPLE_PROPERTY, sampleMarkerOf } from "./workbook-sample-marker.js";
import { chartNamedBy, chartOfLetters } from "./workbook-chart.js";
import { NEW_BOOK_CHARTS } from "./diya-gl-new-book.js";
import { POSTING_ACCOUNTS } from "./posting-rules.js";

const company = (longCode) => accountOfLongCode("ltd", longCode);
const selfEmployed = (longCode) => accountOfLongCode("se", longCode);
const basicSoleTrader = (longCode) => accountOfLongCode("bst", longCode);
const taxiDriver = (longCode) => accountOfLongCode("taxi", longCode);

// The column the writer parks a row's own accountMainID in and the exporter
// reads back. Several accounts share one code letter -- SE sends general-admin, equipment-hire,
// light-and-heat, interest-payable, leasing-charges and insurance all to "g", "o" or "y" -- so the letter the
// analysis columns key on cannot say which account a row came from. The
// column sits clear of every transaction sheet's own layout and inside the
// 256-column limit the xls recalculation roundtrip imposes, and no formula
// reads it. A book filled in by hand carries no such code, so a row without
// one falls back to the first account its code letter names.
export const ACCOUNT_ID_COLUMN = "BZ";

// Where each multi-file product's writer turns VAT on: a percentage on the
// first Sales month tab, which every sheet downstream reads.
const VAT_RATE_CELLS = { se: "H2", ltd: "G2" };

// The VAT Flat Rate Scheme marker of each Sales month tab: the percentage a
// person or the writer types on the first month of the scheme. Every later tab
// quotes the tab before it, until one is typed over: a new percentage when the
// first-year discount ends, or 0 when the business leaves.
const FLAT_RATE_MARKER_CELLS = { se: "H4", ltd: "G4" };
const QUOTES_A_CELL_ALONE = /<f[^>]*>\s*'?[A-Za-z]+'?!\$?[A-Z]+\$?\d+\s*<\/f>/;

/**
 * Build reverse code map: { code → accountMainID }.
 * For codes that map from multiple accounts, uses the first (primary) account.
 */
// A sales or purchases row entered as a negative amount is a credit note: a
// refund, a supplier's credit, or a bad debt written off, which the writer
// puts on the sheet as a negative sale. The schema keeps a line's amount at
// zero or more and says which way it points through documentType.
function asCreditNoteWhenNegative(line) {
  if (line.amount < 0) {
    line.amount = -line.amount;
    line.documentType = "credit-note";
  }
  return line;
}

export function buildReverseCodeMap(forwardMap) {
  const reverse = {};
  for (const [acctId, code] of Object.entries(forwardMap)) {
    if (!reverse[code]) reverse[code] = String(acctId);
  }
  return reverse;
}

// Reverse sales map: code → accountMainID
const REVERSE_SALES = buildReverseCodeMap(LTD_SALES_CODE_MAP);

/**
 * Check if a cell contains a formula (has <f> tag).
 */
// The rows between first and last, inclusive, on which the column holds a cell with content:
// a typed value or a formula. A bank book's receipt and payment lists sit side by side and each
// has gaps where the other side has a row, so a reader walks the rows its own column fills
// rather than stopping at the first gap or testing every row of the sheet.
function rowsWithContent(xml, column, first, last) {
  const rows = new Set();
  const cellPattern = new RegExp(`<c\\s+r="${column}(\\d+)"[^>]*>`, "g");
  for (const match of xml.matchAll(cellPattern)) {
    const row = Number(match[1]);
    if (row >= first && row <= last && !match[0].endsWith("/>")) rows.add(row);
  }
  return [...rows].sort((a, b) => a - b);
}

function hasCellFormula(xml, cellRef) {
  const cellPattern = new RegExp(`<c\\s+r="${cellRef}"[^>]*(?:/>|>([\\s\\S]*?)</c>)`, "s");
  const match = xml.match(cellPattern);
  if (!match) return false;
  const cellContent = match[1] || "";
  return /<f[> ]/.test(cellContent);
}

/**
 * What the flat rate marker of each Sales month tab holds, in period order. A
 * tab that quotes the tab before it takes that tab's marker, because a workbook
 * that was written and not opened since keeps the template's nil there.
 * @returns {Promise<Array<number|string|null>>} a string for a marker typed as words
 */
async function flatRateMarkersOf(salesZip, product) {
  const cell = FLAT_RATE_MARKER_CELLS[product];
  const sheetMap = await buildSheetMap(salesZip);
  const strings = await loadSharedStrings(salesZip);
  const markers = [];
  for (const tab of monthSheetsInPeriodOrder(sheetMap)) {
    const xml = await salesZip.file(sheetMap.get(tab)).async("string");
    const content = new RegExp(`<c\\s+r="${cell}"[^>]*>([\\s\\S]*?)</c>`).exec(xml)?.[1] ?? "";
    const quotes = markers.length > 0 && (QUOTES_A_CELL_ALONE.test(content) || /<f[^>]*\/>/.test(content));
    markers.push(quotes ? markers.at(-1) : readCellValue(xml, cell, strings));
  }
  return markers;
}

// The first day of each month tab, the period's own first day for the first.
function monthStarts(periodStart) {
  const [year, month] = periodStart.split("-").map(Number);
  return Array.from({ length: 12 }, (_, index) =>
    index === 0 ? periodStart : new Date(Date.UTC(year, month - 1 + index, 1)).toISOString().slice(0, 10),
  );
}

/**
 * Convert Excel serial number to YYYY-MM-DD date string.
 */
function excelSerialToDate(serial) {
  // Excel epoch: 1900-01-01 = serial 1 (with the 1900 leap year bug: serial 60 = Feb 29 1900)
  const msPerDay = 86400000;
  const excelEpoch = new Date(Date.UTC(1899, 11, 30)); // Dec 30, 1899
  const date = new Date(excelEpoch.getTime() + serial * msPerDay);
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

// Every entry number is unique across a whole package. A multi-file product
// runs four extractors -- sales and purchases, bank, payroll, journal -- and
// each numbers only its own journal, so the prefix keeps the four apart
// while the count runs in sheet order within each. A row therefore keeps its
// number when a different journal gains or loses a row, and the same package
// extracted twice numbers every line the same way.
const JOURNAL_ENTRY_PREFIX = { sales: "SAL", purchases: "PUR", bank: "BNK", payroll: "PAY", journal: "JNL" };

function entryNumbering() {
  const counts = new Map();
  return (sourceJournalID) => {
    const prefix = JOURNAL_ENTRY_PREFIX[sourceJournalID];
    if (!prefix) throw new Error(`No entry-number prefix for source journal ${sourceJournalID}`);
    const next = (counts.get(prefix) ?? 0) + 1;
    counts.set(prefix, next);
    return `${prefix}-${String(next).padStart(4, "0")}`;
  };
}

export const BST_SALES_SHEETS = [
  "SalesApr",
  "SalesMay",
  "SalesJun",
  "SalesJul",
  "SalesAug",
  "SalesSep",
  "SalesOct",
  "SalesNov",
  "SalesDec",
  "SalesJan",
  "SalesFeb",
  "SalesMar",
];
export const BST_PURCHASE_SHEETS = [
  "PurchasesApr",
  "PurchasesMay",
  "PurchasesJun",
  "PurchasesJul",
  "PurchasesAug",
  "PurchasesSep",
  "PurchasesOct",
  "PurchasesNov",
  "PurchasesDec",
  "PurchasesJan",
  "PurchasesFeb",
  "PurchasesMar",
];
const MONTH_SHEETS = ["Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar"];
const CALENDAR_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// The Basic Sole Trader Debtors & Creditors sheet, read off its own XML. It
// is a monthly outstanding table, not a per-contact ledger: no column on it
// takes a counterparty or an invoice reference.
//
//   B1/C1  "Sales         Month" / "Sales not yet received"   — the sales side
//   E1/F1  "Purchase    Month" / "Purchases still   to be paid" — the purchases side
//   B3/E3  "Owed start year", labelling C3 and F3
//   rows 5, 7, 9 … 27, one per month of the period:
//          B = Admin!B$5 … Admin!B$16, the month end
//          C = IF(Sales<Mon>!$H$1>0, Sales<Mon>!$H$1, " ")
//          F = IF(Purchases<Mon>!$H$1>0, Purchases<Mon>!$H$1, " ")
//   B29/C29  "Amount owed by customers" / =SUM(C3:C28)
//   E29/F29  "Amount owed    to suppliers" / =SUM(F3:F28)
//
// Only C3 and F3 are entered. Every other amount is the template's own
// formula, and Sales<Mon>!H1 = SUM(H4:H300) over H4 = IF(F4<>0, IF(D4>0, " ",
// F4), " ") — a sale counts as outstanding while column D records no receipt
// against it, and a purchase likewise against its own payment column. So the
// month figures restate the transaction rows, and the two entered cells are
// the only thing on the sheet a book has to carry: the year's opening trade
// debtors and trade creditors.
export const BST_LEDGER_SHEET = "Debtors & Creditors";
const BST_OPENING_LEDGER_CELLS = { sheet: BST_LEDGER_SHEET, tradeDebtors: "C3", tradeCreditors: "F3" };

// A BST Sales tab, read off its own header rows: A the sale date, B the
// customer, C the invoice reference, D the receipt record ("Receipt record
// Cash, Bank deposit, Dr Cr Card", the settlement column settlementMethod()
// below coarse-maps back to a diya-gl paymentMethod), F the gross value and
// J the "Sub contractors only / CIS Tax Deducted" column (SalesMar!K1 =
// J1 + SalesFeb!K1, a running year-to-date total Income Tax!E12 reads
// negated), with the writer's account carrier column beside them. Rows 4
// down are the tab's own entries.
const BST_SALES_COLUMNS = {
  postingDate: "A",
  detailComment: "B",
  documentReference: "C",
  settlement: "D",
  amount: "F",
  cisDeduction: "J",
  accountMainID: ACCOUNT_ID_COLUMN,
};
const BST_SALES_FIRST_ROW = 4;

// A BST Purchases tab: A the purchase date, B the supplier, C the invoice
// reference, D the same free-text receipt record the Sales tab keeps, E the
// expense code letter the analysis columns key on, F the miles a
// mileage-log row claims and G the gross value a bought purchase carries.
// Rows 5 down are the entries.
const BST_PURCHASE_COLUMNS = {
  postingDate: "A",
  detailComment: "B",
  documentReference: "C",
  settlement: "D",
  expenseCode: "E",
  measurableQuantity: "F",
  amount: "G",
  accountMainID: ACCOUNT_ID_COLUMN,
};
const BST_PURCHASE_FIRST_ROW = 5;

// The Sales and Purchases tabs' D column takes free text ("Cash", "Bank
// deposit", "Dr Cr Card", ...): the outstanding formula (Sales!H4 = IF(D4>0,
// " ", F4) shaped) only tells whether it is blank, comparing text greater
// than zero being true for any non-blank text in Excel. The writer puts only
// two words there (paymentLabel() in scenario-extractor.js: "Cash" for a
// diya-gl:paymentMethod of "cash", "Bank" for every other value), and the
// export reads the same two-way split back rather than guessing a finer
// diya-gl:paymentMethod from a hand-typed word the column was never limited
// to. A blank cell means the row is still outstanding and carries no
// paymentMethod at all, not a "how" for a settlement that has not happened.
function settlementMethod(text) {
  if (!text) return undefined;
  return text.trim().toLowerCase() === "cash" ? "cash" : "bank-transfer";
}

// Past this row the tabs hold their own totals, not entries.
const BST_TRANSACTION_LAST_ROW = 200;

/**
 * Every block of rows a BST workbook's transaction lines come out of, and the
 * column each field of a line is read from. extractBstTransactions() reads
 * through this table, and bstExtractionMap() hands the same table back, so a
 * caller can say which cell fed which line without restating the layout.
 */
export const BST_TRANSACTION_REGIONS = [
  ...BST_SALES_SHEETS.map((sheet) => ({
    sheet,
    sourceJournalID: "sales",
    firstRow: BST_SALES_FIRST_ROW,
    lastRow: BST_TRANSACTION_LAST_ROW,
    columns: BST_SALES_COLUMNS,
  })),
  ...BST_PURCHASE_SHEETS.map((sheet) => ({
    sheet,
    sourceJournalID: "purchases",
    firstRow: BST_PURCHASE_FIRST_ROW,
    lastRow: BST_TRANSACTION_LAST_ROW,
    columns: BST_PURCHASE_COLUMNS,
  })),
];

/**
 * Month tabs in accounting-period order.
 *
 * A non-March year end renames the twelve month tabs in place, so the
 * workbook's own sheet order is the period's month order — Jun…May for a May
 * year end. Reading the tabs in that order keeps exported postings in period
 * order instead of the template's Apr…Mar order.
 */
function monthSheetsInPeriodOrder(sheetMap) {
  return [...sheetMap.keys()].filter((name) => MONTH_SHEETS.includes(name));
}

// A cell's text, or undefined where the sheet holds nothing there. An absent
// field is left off the exported line rather than written as an empty string,
// which is what makes a dropped field countable. Lives in anchors/run.js,
// which the anchor guard also reads cells through, and is imported back here
// so every extractor below keeps calling it the same way.

// The account a row belongs to. The carrier column names it outright where a
// writer filled the sheet; a book filled in by hand carries no such code, so
// the code letter's first account stands in.
function accountAt(xml, row, sharedStrings, reverseMap, codeStr, fallback) {
  return textAt(xml, `${ACCOUNT_ID_COLUMN}${row}`, sharedStrings) || reverseMap[codeStr] || fallback;
}

// The carrier column of a workbook written before accounts went by their long
// codes holds the account's number, which the chart of its product turns into
// the long code. A Basic Sole Trader workbook may be kept on the Taxi Driver
// chart, which chartOfBook tells from the workbook's evidence and the rows.
function namedByLongCode(lines, product, evidence) {
  const accounts = { sales: {}, purchases: {} };
  for (const { sourceJournalID, accountMainID } of lines) {
    if (accounts[sourceJournalID] && /^\d+$/.test(accountMainID)) accounts[sourceJournalID][accountMainID] = {};
  }
  const book = { entityInformation: { "diya-gl:product": SCHEMA_PRODUCT_NAMES[product] }, accounts };
  const chart = chartOfBook(book, { ...evidence, lines });
  for (const line of lines) line.accountMainID = longCodeOf(chart, line.accountMainID) ?? line.accountMainID;
  return lines;
}

// The anchor guard (which sheets and header cells a BST file must still
// carry before any extractor reads it) lives in app/lib/anchors/bst.js and
// app/lib/anchors/run.js: BST_ANCHORS is the table, validateAnchors() is the
// runner that reads it, AnchorError is the one error class every product's
// table throws, and the guard's own BST entry point is a two-line wrapper so
// every existing BST caller and test keeps calling it by the same name.

/**
 * Extract transaction lines from a single-file BST product.
 *
 * @param {Buffer} xlsxBuffer
 * @param {Object} [extractionMap] - a bstExtractionMap(), recorded into as
 *   each row is read so a caller can trace an exported line back to the sheet
 *   row it came from. Omitting it changes nothing about the lines returned.
 */
export async function extractBstTransactions(xlsxBuffer, extractionMap) {
  const zip = await JSZip.loadAsync(xlsxBuffer);
  const sheetMap = await buildSheetMap(zip);
  const sharedStrings = await loadSharedStrings(zip);
  const lines = [];
  const nextEntryNumber = entryNumbering();
  const namedChart = await chartNamedBy(zip);
  const accountsOnNamedChart = Object.entries(BST_PURCHASE_CODE_MAP).filter(([account]) => isOnChart(namedChart ?? "bst", account));

  const regionsFor = (journal) => BST_TRANSACTION_REGIONS.filter((region) => region.sourceJournalID === journal);
  const push = (line, region, row) => {
    lines.push(asCreditNoteWhenNegative(line));
    if (extractionMap) extractionMap.recordLine(line, region, row, lines.length - 1);
  };

  for (const region of regionsFor("sales")) {
    const sheetPath = sheetMap.get(region.sheet);
    if (!sheetPath) continue;
    const xml = await zip.file(sheetPath).async("string");
    const column = region.columns;

    for (let row = region.firstRow; row <= region.lastRow; row++) {
      const dateVal = readCellValue(xml, `${column.postingDate}${row}`, sharedStrings);
      const amount = readCellValue(xml, `${column.amount}${row}`, sharedStrings);
      if (dateVal === null || amount === null || typeof amount !== "number") break;
      if (hasCellFormula(xml, `${column.amount}${row}`)) continue;

      const customer = readCellValue(xml, `${column.detailComment}${row}`, sharedStrings) || "";
      const line = {
        sourceJournalID: "sales",
        postingDate: excelSerialToDate(dateVal),
        accountMainID:
          textAt(xml, `${column.accountMainID}${row}`, sharedStrings) ||
          (namedChart === "taxi" ? taxiDriver("fares") : basicSoleTrader("sales-product-a")),
        amount,
        detailComment: typeof customer === "string" ? customer : "",
        entryNumber: nextEntryNumber("sales"),
      };
      const reference = textAt(xml, `${column.documentReference}${row}`, sharedStrings);
      if (reference) line.documentReference = reference;
      const settlement = settlementMethod(textAt(xml, `${column.settlement}${row}`, sharedStrings));
      if (settlement) line.paymentMethod = settlement;
      const cisSuffered = numberAt(xml, `${column.cisDeduction}${row}`, sharedStrings);
      if (cisSuffered) line["diya-gl:cisDeduction"] = cisSuffered;
      push(line, region, row);
    }
  }

  // A mileage-log row carries miles where a bought purchase carries an
  // amount: the workbook prices the miles itself, so the export prices them
  // back the same way, banding each row against the miles the rows before it
  // already claimed (the running total the sheet keeps at C1 and bands at G4).
  const reversePurchase = buildReverseCodeMap(Object.fromEntries(accountsOnNamedChart));
  const numberedPurchases = [];
  const mileageRates = await adminMileageRates(sheetMap, zip, sharedStrings);
  let milesToDate = 0;
  for (const region of regionsFor("purchases")) {
    const sheetPath = sheetMap.get(region.sheet);
    if (!sheetPath) continue;
    const xml = await zip.file(sheetPath).async("string");
    const column = region.columns;

    for (let row = region.firstRow; row <= region.lastRow; row++) {
      const dateVal = readCellValue(xml, `${column.postingDate}${row}`, sharedStrings);
      if (dateVal === null) break;
      const amount = readCellValue(xml, `${column.amount}${row}`, sharedStrings);
      const miles = readCellValue(xml, `${column.measurableQuantity}${row}`, sharedStrings);
      const claimsMileage = typeof miles === "number" && miles > 0 && !hasCellFormula(xml, `${column.measurableQuantity}${row}`);
      if (!claimsMileage) {
        if (amount === null || typeof amount !== "number") break;
        if (hasCellFormula(xml, `${column.amount}${row}`)) continue;
      }

      const supplier = readCellValue(xml, `${column.detailComment}${row}`, sharedStrings) || "";
      const code = readCellValue(xml, `${column.expenseCode}${row}`, sharedStrings) || "";
      const codeStr = typeof code === "string" ? code.toLowerCase() : String(code).toLowerCase();

      let claimed;
      if (claimsMileage) {
        claimed = calculateMileageAllowance(milesToDate + miles, mileageRates) - calculateMileageAllowance(milesToDate, mileageRates);
        milesToDate += miles;
      }

      const line = {
        sourceJournalID: "purchases",
        postingDate: excelSerialToDate(dateVal),
        accountMainID: accountAt(xml, row, sharedStrings, reversePurchase, codeStr, basicSoleTrader("other-expenses")),
        amount: claimsMileage ? Math.round(claimed * 100) / 100 : amount,
        detailComment: typeof supplier === "string" ? supplier : "",
        entryNumber: nextEntryNumber("purchases"),
      };
      if (claimsMileage) {
        line.documentType = "mileage-log";
        line.measurableQuantity = miles;
        line.measurableUnitOfMeasure = "miles";
      }
      const reference = textAt(xml, `${column.documentReference}${row}`, sharedStrings);
      if (reference) line.documentReference = reference;
      const settlement = settlementMethod(textAt(xml, `${column.settlement}${row}`, sharedStrings));
      if (settlement) line.paymentMethod = settlement;
      if (/^\d+$/.test(line.accountMainID)) numberedPurchases.push({ account: line.accountMainID, letter: codeStr });
      push(line, region, row);
    }
  }

  return namedByLongCode(lines, "bst", { named: namedChart, lettered: chartOfLetters(numberedPurchases) });
}

// The Taxi Driver Sales tabs are laid out a week at a time: a row per day,
// then a rental row and an other-income row, then the week's subtotal. Only
// the day rows carry a day's trade, and a day row is the one holding the date
// in both A and B -- the two named rows caption column B and the subtotal row
// carries no date at all. C names the customer, D takes the day's business
// miles, E the gross takings and F any other income the row also carries.
const TAXI_SALES_COLUMNS = { customer: "C", mileage: "D", takings: "E", otherIncome: "F" };

// The account a Sales tab's other-income column posts to, and the captions
// the rental and other-income rows carry in column B.
const TAXI_OTHER_INCOME_ACCOUNT = taxiDriver("other-business-income");
const TAXI_RENTAL_CAPTION = "Rental due";
const TAXI_OTHER_INCOME_CAPTION = "Any other income";

// A Taxi Driver Purchases tab, read off its own row 2 and 3 headings: A the
// purchase date, B the supplier, C the invoice reference, D the expense code
// letter the analysis columns key on, E the miles a mileage-log entry claims
// and F what a bought purchase cost. Entries run from row 5 to row 204, where
// the sheet's own column sums stop.
const TAXI_PURCHASE_COLUMNS = { date: "A", supplier: "B", reference: "C", code: "D", mileage: "E", amount: "F" };
const TAXI_PURCHASE_LAST_ROW = 204;

// The account a taxi purchase falls to when its row carries a code letter the
// chart does not name. Other expenses is the column the sheet itself keeps
// for a cost with no home of its own.
const TAXI_OTHER_EXPENSES_ACCOUNT = taxiDriver("other-expenses");

// The Taxi Driver chart has one sales account, and the Sales tabs carry no
// analysis code to say otherwise.
const TAXI_SALES_ACCOUNT = taxiDriver("fares");

// Which cell of a Taxi row extractTaxiTransactions() reads each line field
// from, recorded through extractionMap.recordLine() the same way the BST
// regions are, under the field names every product's records carry
// (postingDate, detailComment, amount, ...) rather than TAXI_SALES_COLUMNS'
// and TAXI_PURCHASE_COLUMNS' column-purpose names. A day row shares its row
// with the other-income line its own F column can carry, so the two are
// recorded as separate regions -- see bstExtractionMap()'s lineForCell(),
// which picks whichever of a row's recorded regions actually holds the cell
// asked for.
const TAXI_DAY_ROW_REGION = { postingDate: "A", detailComment: "C", measurableQuantity: "D", amount: "E" };
const TAXI_DAY_ROW_OTHER_INCOME_REGION = { amount: "F", detailComment: "C" };
const TAXI_RENTAL_ROW_REGION = { postingDate: "A", amount: "E" };
const TAXI_OTHER_INCOME_ROW_REGION = { postingDate: "A", amount: "F" };
const TAXI_PURCHASE_ROW_REGION = {
  postingDate: "A",
  detailComment: "B",
  documentReference: "C",
  expenseCode: "D",
  measurableQuantity: "E",
  amount: "F",
  accountMainID: ACCOUNT_ID_COLUMN,
};

// The rows a sheet holds, in the order it holds them. A Taxi Sales tab
// interleaves trade with captions and subtotals, so it is read row by row
// rather than run to the first gap.
function rowNumbers(xml) {
  return [...xml.matchAll(/<row r="(\d+)"/g)].map((match) => Number(match[1]));
}

// A cell's number, where the sheet holds one there and did not compute it.
// A formula result is the sheet's own arithmetic, never an entry someone made.
function enteredNumber(xml, cellRef, sharedStrings) {
  const value = readCellValue(xml, cellRef, sharedStrings);
  if (typeof value !== "number" || hasCellFormula(xml, cellRef)) return undefined;
  return value;
}

/**
 * Extract transaction lines from a single-file Taxi Driver product.
 *
 * Business miles reach the package on two columns -- a fare day's miles on
 * the Sales tab and a mileage-log entry's on the Purchases tab -- and the
 * workbook pools them into one running total a month at a time
 * (PurchasesApr!A1 = E1 + SalesApr!D1, each later month adding the month
 * before it). It prices that total at the approved rates in U4 and claims the
 * step each month adds. The export prices a mileage-log row back the same
 * way, banding it against every mile claimed ahead of it, so a row that
 * crosses the higher-rate limit is claimed at the two rates either side of it
 * exactly as the sheet claims it.
 *
 * @param {Buffer} xlsxBuffer
 * @param {Object} [extractionMap] - a bstExtractionMap(), recorded into as
 *   each row is read so a caller can trace an exported line back to the
 *   sheet cell it came from. Omitting it changes nothing about the lines
 *   returned.
 */
export async function extractTaxiTransactions(xlsxBuffer, extractionMap) {
  const zip = await JSZip.loadAsync(xlsxBuffer);
  const sheetMap = await buildSheetMap(zip);
  const sharedStrings = await loadSharedStrings(zip);
  const mileageRates = await adminMileageRates(sheetMap, zip, sharedStrings);
  const reversePurchase = buildReverseCodeMap(TAXI_PURCHASE_CODE_MAP);
  const lines = [];
  const nextEntryNumber = entryNumbering();
  let milesToDate = 0;
  const record = (line, sheetName, columns, row) => {
    if (extractionMap) extractionMap.recordLine(line, { sheet: sheetName, columns }, row, lines.length - 1);
  };

  for (const month of MONTH_SHEETS) {
    const salesPath = sheetMap.get(`Sales${month}`);
    if (salesPath) {
      const xml = await zip.file(salesPath).async("string");
      for (const row of rowNumbers(xml)) {
        const dateVal = enteredNumber(xml, `A${row}`, sharedStrings);
        if (dateVal === undefined) continue;

        // A day row holds a number in B (the day of month, unread beyond
        // this test); the rental and other-income rows caption B with text
        // instead, and the subtotal row's date cells carry a formula, which
        // enteredNumber never reports as a number entered.
        const day = enteredNumber(xml, `B${row}`, sharedStrings);
        const caption = day === undefined ? textAt(xml, `B${row}`, sharedStrings) : undefined;
        const isDay = day !== undefined;
        const isRental = caption === TAXI_RENTAL_CAPTION;
        const isOtherIncomeRow = caption === TAXI_OTHER_INCOME_CAPTION;
        if (!isDay && !isRental && !isOtherIncomeRow) continue;

        const names = textAt(xml, `${TAXI_SALES_COLUMNS.customer}${row}`, sharedStrings);

        if (isDay) {
          const takings = enteredNumber(xml, `${TAXI_SALES_COLUMNS.takings}${row}`, sharedStrings);
          const miles = enteredNumber(xml, `${TAXI_SALES_COLUMNS.mileage}${row}`, sharedStrings);
          if (takings !== undefined || miles !== undefined) {
            const line = {
              sourceJournalID: "sales",
              postingDate: excelSerialToDate(dateVal),
              accountMainID: textAt(xml, `${ACCOUNT_ID_COLUMN}${row}`, sharedStrings) || TAXI_SALES_ACCOUNT,
              // A day the driver logged miles on but took no fare still counts
              // its miles towards the claim, so it posts at nil rather than not
              // at all.
              amount: takings ?? 0,
              entryNumber: nextEntryNumber("sales"),
            };
            if (names) line.detailComment = names;
            if (miles !== undefined) {
              line.measurableQuantity = miles;
              line.measurableUnitOfMeasure = "miles";
              milesToDate += miles;
            }
            lines.push(line);
            record(line, `Sales${month}`, TAXI_DAY_ROW_REGION, row);
          }
        }

        if (isRental) {
          const rental = enteredNumber(xml, `${TAXI_SALES_COLUMNS.takings}${row}`, sharedStrings);
          if (rental !== undefined) {
            const line = {
              sourceJournalID: "sales",
              postingDate: excelSerialToDate(dateVal),
              accountMainID: TAXI_SALES_ACCOUNT,
              amount: rental,
              detailComment: TAXI_RENTAL_CAPTION,
              entryNumber: nextEntryNumber("sales"),
            };
            lines.push(line);
            record(line, `Sales${month}`, TAXI_RENTAL_ROW_REGION, row);
          }
        }

        const otherIncome = enteredNumber(xml, `${TAXI_SALES_COLUMNS.otherIncome}${row}`, sharedStrings);
        if (otherIncome !== undefined && (isDay || isOtherIncomeRow)) {
          const line = {
            sourceJournalID: "sales",
            postingDate: excelSerialToDate(dateVal),
            accountMainID: TAXI_OTHER_INCOME_ACCOUNT,
            amount: otherIncome,
            detailComment: isDay ? names : TAXI_OTHER_INCOME_CAPTION,
            entryNumber: nextEntryNumber("sales"),
          };
          lines.push(line);
          record(line, `Sales${month}`, isDay ? TAXI_DAY_ROW_OTHER_INCOME_REGION : TAXI_OTHER_INCOME_ROW_REGION, row);
        }
      }
    }

    const purchasesPath = sheetMap.get(`Purchases${month}`);
    if (!purchasesPath) continue;
    const xml = await zip.file(purchasesPath).async("string");
    for (let row = 5; row <= TAXI_PURCHASE_LAST_ROW; row++) {
      const dateVal = enteredNumber(xml, `${TAXI_PURCHASE_COLUMNS.date}${row}`, sharedStrings);
      if (dateVal === undefined) break;

      const miles = enteredNumber(xml, `${TAXI_PURCHASE_COLUMNS.mileage}${row}`, sharedStrings);
      const amount = enteredNumber(xml, `${TAXI_PURCHASE_COLUMNS.amount}${row}`, sharedStrings);
      const claimsMileage = miles !== undefined && miles > 0;
      if (!claimsMileage && amount === undefined) break;

      const code = readCellValue(xml, `${TAXI_PURCHASE_COLUMNS.code}${row}`, sharedStrings) || "";
      const codeStr = String(code).toLowerCase().trim();

      let claimed;
      if (claimsMileage) {
        claimed = calculateMileageAllowance(milesToDate + miles, mileageRates) - calculateMileageAllowance(milesToDate, mileageRates);
        milesToDate += miles;
      }

      const line = {
        sourceJournalID: "purchases",
        postingDate: excelSerialToDate(dateVal),
        accountMainID: accountAt(xml, row, sharedStrings, reversePurchase, codeStr, TAXI_OTHER_EXPENSES_ACCOUNT),
        amount: claimsMileage ? Math.round(claimed * 100) / 100 : amount,
        entryNumber: nextEntryNumber("purchases"),
      };
      const supplier = textAt(xml, `${TAXI_PURCHASE_COLUMNS.supplier}${row}`, sharedStrings);
      if (supplier) line.detailComment = supplier;
      if (claimsMileage) {
        line.documentType = "mileage-log";
        line.measurableQuantity = miles;
        line.measurableUnitOfMeasure = "miles";
      }
      const reference = textAt(xml, `${TAXI_PURCHASE_COLUMNS.reference}${row}`, sharedStrings);
      if (reference) line.documentReference = reference;
      lines.push(line);
      record(line, `Purchases${month}`, TAXI_PURCHASE_ROW_REGION, row);
    }
  }

  return namedByLongCode(lines, "taxi");
}

// The approved mileage rates the generator injected into the Admin sheet, in
// the shape calculateMileageAllowance() takes.
// The Admin sheet's own mileage table: the miles the higher rate runs to and
// the pence per mile either side of it. The same three cells on every
// product's Admin sheet, wherever that sheet lives.
const ADMIN_MILEAGE_RATE_CELLS = { higher_rate_limit: "F21", higher_rate_pence: "G21", lower_rate_pence: "G22" };

/**
 * A workbook the mileage rates were to be read from with no Admin sheet on
 * it. Named the way AnchorError is, because it is the same finding: a file
 * that does not match the template the extractors were written against.
 */
export class AdminSheetMissingError extends Error {
  constructor() {
    super(
      'This file does not match the template: sheet "Admin" not found, so the approved mileage rates a mileage-log row is priced at cannot be read.',
    );
    this.name = "AdminSheetMissingError";
  }
}

async function adminMileageRates(sheetMap, zip, sharedStrings) {
  const adminPath = sheetMap.get("Admin");
  // Returning zeros here priced every mileage claim in the package at nil and
  // said nothing about it: a package short of its Admin sheet exported a
  // silently mileage-free book.
  if (!adminPath) throw new AdminSheetMissingError();
  const xml = await zip.file(adminPath).async("string");
  const rates = {};
  for (const [field, cell] of Object.entries(ADMIN_MILEAGE_RATE_CELLS)) rates[field] = numberAt(xml, cell, sharedStrings) ?? 0;
  return rates;
}

// The same rates for a multi-file package, where the Admin sheet sits in
// Financialaccounts.xlsx -- the workbook the Purchases mileage formulas reach
// through their own external link ([2]Admin!$F$21 and the rest).
async function seAdminMileageRates(set) {
  const zip = await set.zip("Financialaccounts.xlsx");
  const sheetMap = await buildSheetMap(zip);
  const sharedStrings = await loadSharedStrings(zip);
  return adminMileageRates(sheetMap, zip, sharedStrings);
}

/**
 * Extract transaction lines from a multi-file SE/Ltd product.
 * @param {Object} set - the populated package's workbooks
 * @param {string} product - se or ltd
 * @param {Object} [extractionMap] - a bstExtractionMap(), recorded into as
 *   each row is read; the file name is "Sales.xlsx" or "Purchases.xlsx",
 *   whichever the row came from
 */
export async function extractMultiFileTransactions(set, product, extractionMap) {
  const reversePurchase = buildReverseCodeMap(product === "ltd" ? LTD_PURCHASE_CODE_MAP : SE_PURCHASE_CODE_MAP);
  // Ltd: E=code, F=amount; SE: F=code, G=amount. Column C is the invoice
  // reference on both journals in both products. The description column sits
  // at D for Ltd's sales and purchases both; SE's own sales sheet gives D to
  // the day's mileage instead, so SE's sales description sits one column over
  // at E ("Sales Description"), while its purchases description stays at E
  // too (Ltd purchases carries no mileage column, so its own description
  // fits at D like its sales sheet).
  const codeCol = product === "ltd" ? "E" : "F";
  const amountCol = product === "ltd" ? "F" : "G";
  // The book charges VAT at one rate, entered as a percentage on the first
  // Sales month tab. A book that is not registered turns it off there, and
  // every sheet downstream follows that cell, so a hardcoded 20% would put
  // VAT on an unregistered book's every line.
  const salesDescriptionCol = product === "ltd" ? "D" : "E";
  const purchasesDescriptionCol = product === "ltd" ? "D" : "E";
  // Both multi-file purchases journals keep the tax a contractor withheld
  // from a sub-contractor's invoice in their own "CIS Certificates / Tax
  // Paid" column, and both sales journals keep the tax a contractor withheld
  // from this business's own invoice under "Sub contractors only / CIS Tax
  // Deducted". The columns sit at different letters per product: Ltd's are
  // AK and V, SE's are AD and W. On SE the sales column feeds a running
  // year-to-date total in X, which the tax return reads (Income Tax!E12 and
  // SE Full!D231 both read Mar!X1); the Ltd sheet keeps no such running
  // total, and its trial balance reads each month's V1 directly.
  const purchasesCisColumn = product === "ltd" ? "AK" : "AD";
  const salesCisColumn = product === "ltd" ? "V" : "W";
  // SE's Sales sheet gives D to the day's business miles (see the codeCol
  // comment above). A sales row's miles sit beside a real sale rather than
  // pricing it the way a Purchases mileage-log row does, so they carry as an
  // extra measurable quantity rather than replacing the amount. Ltd's Sales
  // sheet has no such column.
  const salesMileageCol = product === "se" ? "D" : null;
  // SE's Purchases sheet keeps its own mileage column at D. A mileage-log row
  // there carries miles where a bought purchase carries an amount, because the
  // sheet prices the miles itself: C2 pools the month's own D column with the
  // Sales month's D1, G2 bands the running total at the Admin rates and I2
  // files the claim under Motor Expenses. The export prices such a row back
  // the same way, banding it against every mile claimed ahead of it.
  const purchasesMileageCol = product === "se" ? "D" : null;
  const mileageRates = purchasesMileageCol ? await seAdminMileageRates(set) : null;
  const salesMilesByMonth = new Map();
  let milesToDate = 0;
  const lines = [];
  const nextEntryNumber = entryNumbering();

  // Sales.xlsx: one sheet per month of the accounting period
  const salesZip = await set.zip("Sales.xlsx");
  const salesSheetMap = await buildSheetMap(salesZip);
  const salesStrings = await loadSharedStrings(salesZip);

  const salesMonths = monthSheetsInPeriodOrder(salesSheetMap);
  const firstSalesXml = salesMonths.length > 0 ? await salesZip.file(salesSheetMap.get(salesMonths[0])).async("string") : null;
  const ratePercent = firstSalesXml === null ? 0 : readCellValue(firstSalesXml, VAT_RATE_CELLS[product], salesStrings);
  const taxRate = typeof ratePercent === "number" ? ratePercent / 100 : 0;
  // Every Company sales and purchases row's VAT cell (G) applies that one
  // rate to the row's gross, so a row of a registered company is standard
  // rated at it, and a company with the rate at zero charges no VAT at all.
  const ltdTaxCode = product === "ltd" ? { taxCode: taxRate > 0 ? "S" : "NA" } : {};
  // A row whose VAT cell holds a nil value in place of the sheet's formula
  // carries no VAT: the writer enters it for a line whose code carries none and
  // for a Company loan's arrangement fee. The sheet does not tell one such code
  // from another and takes the line whole in box 6 or box 7, so it reads as
  // exempt. A row with other VAT typed over the formula carries that VAT: at
  // the reduced rate it reads as reduced rated, and otherwise as a line that
  // states its VAT.
  const vatCol = product === "ltd" ? "G" : "H";
  // How far a VAT cell can stand from the figure it was worked out as.
  const SHEET_NOISE = 1e-6;
  // On the Flat Rate Scheme a zero-rated or exempt sale is turnover and keeps
  // the sheet's formula, so a nil there is a sale outside the scope. A purchase
  // with VAT typed over the formula is the capital goods the business reclaims.
  const flatRateMarkers = await flatRateMarkersOf(salesZip, product);
  const readTypedVat = (line, xml, row, strings, onFlatRate) => {
    if (hasCellFormula(xml, `${vatCol}${row}`)) return;
    const vat = numberAt(xml, `${vatCol}${row}`, strings);
    if (vat === 0) {
      line.taxCode = onFlatRate && line.sourceJournalID === "sales" ? "OS" : "E";
      line.taxRate = 0;
    } else if (vat !== undefined && !(onFlatRate && line.sourceJournalID === "sales")) {
      const vatAt = (rate) => (line.amount * rate) / (1 + rate);
      if (Math.abs(vat - vatAt(REDUCED_VAT_RATE)) < SHEET_NOISE) {
        line.taxCode = "R";
        line.taxRate = REDUCED_VAT_RATE;
      } else if (Math.abs(vat - vatAt(line.taxRate)) >= 0.005) line.taxAmount = Math.abs(Math.round(vat * 100) / 100);
    }
  };

  const salesRegionColumns = {
    "postingDate": "A",
    "detailComment": "B",
    "documentReference": "C",
    "amount": amountCol,
    "accountMainID": ACCOUNT_ID_COLUMN,
    ...(salesDescriptionCol ? { lineItemComment: salesDescriptionCol } : {}),
    ...(salesMileageCol ? { measurableQuantity: salesMileageCol } : {}),
    "diya-gl:cisDeduction": salesCisColumn,
  };

  for (const [monthIndex, sheetName] of salesMonths.entries()) {
    const sheetPath = salesSheetMap.get(sheetName);
    const xml = await salesZip.file(sheetPath).async("string");
    const region = { sheet: sheetName, sourceJournalID: "sales", columns: salesRegionColumns };

    for (let row = 5; row <= 300; row++) {
      const dateVal = readCellValue(xml, `A${row}`, salesStrings);
      const amount = readCellValue(xml, `${amountCol}${row}`, salesStrings);
      if (dateVal === null || amount === null || typeof amount !== "number") break;
      if (hasCellFormula(xml, `${amountCol}${row}`)) continue;

      const customer = readCellValue(xml, `B${row}`, salesStrings) || "";
      const code = readCellValue(xml, `${codeCol}${row}`, salesStrings) || "a";
      const codeStr = typeof code === "string" ? code.toLowerCase() : String(code).toLowerCase();

      const line = {
        sourceJournalID: "sales",
        postingDate: excelSerialToDate(dateVal),
        accountMainID: accountAt(xml, row, salesStrings, REVERSE_SALES, codeStr, accountOfLongCode(product, "sales-product-a")),
        amount,
        detailComment: typeof customer === "string" ? customer : "",
        entryNumber: nextEntryNumber("sales"),
        ...ltdTaxCode,
        taxRate,
      };
      const reference = textAt(xml, `C${row}`, salesStrings);
      if (reference) line.documentReference = reference;
      const description = salesDescriptionCol ? textAt(xml, `${salesDescriptionCol}${row}`, salesStrings) : undefined;
      if (description) line.lineItemComment = description;
      if (salesMileageCol) {
        const miles = enteredNumber(xml, `${salesMileageCol}${row}`, salesStrings);
        if (miles !== undefined) {
          line.measurableQuantity = miles;
          line.measurableUnitOfMeasure = "miles";
          salesMilesByMonth.set(sheetName, (salesMilesByMonth.get(sheetName) || 0) + miles);
        }
      }
      const cisSuffered = numberAt(xml, `${salesCisColumn}${row}`, salesStrings);
      if (cisSuffered) line["diya-gl:cisDeduction"] = cisSuffered;
      readTypedVat(line, xml, row, salesStrings, isMarkerSet(flatRateMarkers[monthIndex]));
      lines.push(asCreditNoteWhenNegative(line));
      if (extractionMap) extractionMap.recordLine(line, region, row, lines.length - 1, "Sales.xlsx");
    }
  }

  // Purchases.xlsx: one sheet per month of the accounting period
  const purchasesZip = await set.zip("Purchases.xlsx");
  const purchasesSheetMap = await buildSheetMap(purchasesZip);
  const purchasesStrings = await loadSharedStrings(purchasesZip);

  const purchasesRegionColumns = {
    "postingDate": "A",
    "detailComment": "B",
    "documentReference": "C",
    "amount": amountCol,
    "accountMainID": ACCOUNT_ID_COLUMN,
    "expenseCode": codeCol,
    ...(purchasesDescriptionCol ? { lineItemComment: purchasesDescriptionCol } : {}),
    ...(purchasesMileageCol ? { measurableQuantity: purchasesMileageCol } : {}),
    "diya-gl:cisDeduction": purchasesCisColumn,
  };

  for (const [monthIndex, sheetName] of monthSheetsInPeriodOrder(purchasesSheetMap).entries()) {
    const sheetPath = purchasesSheetMap.get(sheetName);
    const xml = await purchasesZip.file(sheetPath).async("string");
    const region = { sheet: sheetName, sourceJournalID: "purchases", columns: purchasesRegionColumns };

    // The month's own C2 pools the Sales sheet's miles with the Purchases
    // ones before it bands anything, so the sales side of the month counts
    // towards the claim ahead of every mileage-log row on this tab.
    milesToDate += salesMilesByMonth.get(sheetName) || 0;

    for (let row = 5; row <= 300; row++) {
      const dateVal = readCellValue(xml, `A${row}`, purchasesStrings);
      if (dateVal === null) break;
      const miles = purchasesMileageCol ? enteredNumber(xml, `${purchasesMileageCol}${row}`, purchasesStrings) : undefined;
      const claimsMileage = miles !== undefined && miles > 0;
      const amount = readCellValue(xml, `${amountCol}${row}`, purchasesStrings);
      if (!claimsMileage) {
        if (amount === null || typeof amount !== "number") break;
        if (hasCellFormula(xml, `${amountCol}${row}`)) continue;
      }

      const supplier = readCellValue(xml, `B${row}`, purchasesStrings) || "";
      const code = readCellValue(xml, `${codeCol}${row}`, purchasesStrings) || "";
      const codeStr = typeof code === "string" ? code.toLowerCase() : String(code).toLowerCase();

      let claimed;
      if (claimsMileage) {
        claimed = calculateMileageAllowance(milesToDate + miles, mileageRates) - calculateMileageAllowance(milesToDate, mileageRates);
        milesToDate += miles;
      }

      const line = {
        sourceJournalID: "purchases",
        postingDate: excelSerialToDate(dateVal),
        accountMainID: accountAt(xml, row, purchasesStrings, reversePurchase, codeStr, accountOfLongCode(product, "other-direct-costs")),
        amount: claimsMileage ? Math.round(claimed * 100) / 100 : amount,
        detailComment: typeof supplier === "string" ? supplier : "",
        entryNumber: nextEntryNumber("purchases"),
        ...ltdTaxCode,
        taxRate,
      };
      if (claimsMileage) {
        line.documentType = "mileage-log";
        line.measurableQuantity = miles;
        line.measurableUnitOfMeasure = "miles";
      }
      const reference = textAt(xml, `C${row}`, purchasesStrings);
      if (reference) line.documentReference = reference;
      const description = textAt(xml, `${purchasesDescriptionCol}${row}`, purchasesStrings);
      if (description) line.lineItemComment = description;
      const cisWithheld = numberAt(xml, `${purchasesCisColumn}${row}`, purchasesStrings);
      if (cisWithheld) line["diya-gl:cisDeduction"] = cisWithheld;
      if (!claimsMileage) readTypedVat(line, xml, row, purchasesStrings, isMarkerSet(flatRateMarkers[monthIndex]));
      lines.push(asCreditNoteWhenNegative(line));
      if (extractionMap) extractionMap.recordLine(line, region, row, lines.length - 1, "Purchases.xlsx");
    }
  }

  return namedByLongCode(lines, product);
}

// Bank file → account ID mapping per product, with the payment-block columns
// each file's writer uses. Ltd statement books carry a wider receipts-analysis
// block than Cashaccount, which shifts their payments block right; the SE
// bank and cash books each carry their own narrower payments block.
const SE_BANK_PAYMENT_COLS = { date: "O", supplier: "P", reference: "Q", comment: "R", code: "S", amount: "T" };
const SE_CASH_PAYMENT_COLS = { date: "L", supplier: "M", reference: "N", comment: "O", code: "P", amount: "Q" };
const LTD_STATEMENT_PAYMENT_COLS = { date: "S", supplier: "T", reference: "U", comment: "V", code: "W", amount: "X" };
const LTD_CASH_PAYMENT_COLS = { date: "P", supplier: "Q", reference: "R", comment: "S", code: "T", amount: "U" };
// Every bank and cash book keeps its receipts' invoice reference at the same
// column, C ("Sales Invoice" on the template), and its own reference beside
// it, D ("Deposit Bank/Cash Reference"), whichever file or product.
const BANK_RECEIPT_REFERENCE_COLUMN = "C";
const BANK_RECEIPT_COMMENT_COLUMN = "D";
const BANK_FILES = {
  se: [
    { file: "Bank.xlsx", accountID: selfEmployed("current-account"), payment: SE_BANK_PAYMENT_COLS },
    { file: "Cash.xlsx", accountID: selfEmployed("cash-account"), payment: SE_CASH_PAYMENT_COLS },
  ],
  ltd: [
    { file: "Currentaccount.xlsx", accountID: company("current-account"), payment: LTD_STATEMENT_PAYMENT_COLS },
    { file: "Savingaccount.xlsx", accountID: company("savings-account"), payment: LTD_STATEMENT_PAYMENT_COLS },
    { file: "Cashaccount.xlsx", accountID: company("cash-account"), payment: LTD_CASH_PAYMENT_COLS },
    { file: "Creditcardaccount.xlsx", accountID: company("credit-card-account"), payment: LTD_STATEMENT_PAYMENT_COLS },
  ],
};

// A3 of a bank or cash month tab is the statement balance (or the physical
// cash count) at the month's end; every template ships it empty, so a number
// there is one the book recorded. Tabs run in period order, so the n-th tab
// is the n-th month of the period and its statement is dated that month's
// last day. Returns the book's diya-gl:statementBalances, keyed by account.
async function statementBalancesFrom(set, product, period) {
  const balances = {};
  const [startYear, startMonth] = period.start.split("-").map(Number);
  for (const { file, accountID } of BANK_FILES[product] || []) {
    if (!set.has(file)) continue;
    const zip = await set.zip(file);
    const sheetMap = await buildSheetMap(zip);
    const sharedStrings = await loadSharedStrings(zip);
    const tabs = monthSheetsInPeriodOrder(sheetMap);
    for (const [index, sheetName] of tabs.entries()) {
      const xml = await zip.file(sheetMap.get(sheetName)).async("string");
      const balance = readCellValue(xml, "A3", sharedStrings);
      if (typeof balance !== "number" || hasCellFormula(xml, "A3")) continue;
      const monthEnd = new Date(Date.UTC(startYear, startMonth - 1 + index + 1, 0)).toISOString().slice(0, 10);
      (balances[accountID] ||= []).push({ date: monthEnd, balance });
    }
  }
  return balances;
}

/**
 * Extract bank transactions from multi-file SE/Ltd product.
 * Receipts: rows 6+, A=date, B=source, E=code, F=amount
 * Payments: rows 6+, columns per BANK_FILES[product] payment layout
 * Opening balance: A1 (code "BC")
 *
 * @param {Object} set - the populated package's workbooks
 * @param {string} product - se or ltd
 * @param {{start: string, end: string}} period - the accounting period the package covers
 * @param {Object} [extractionMap] - a bstExtractionMap(), recorded into as
 *   each row is read; the file name is the account's own file (Bank.xlsx,
 *   Cash.xlsx, or one of the Ltd statement files)
 */
export async function extractBankTransactions(set, product, period, extractionMap) {
  const bankFiles = BANK_FILES[product] || BANK_FILES.se;
  const lines = [];
  const nextEntryNumber = entryNumbering();
  const RECEIPT_COLUMNS = {
    "postingDate": "A",
    "detailComment": "B",
    "documentReference": BANK_RECEIPT_REFERENCE_COLUMN,
    "lineItemComment": BANK_RECEIPT_COMMENT_COLUMN,
    "diya-gl:bankCode": "E",
    "amount": "F",
  };

  for (const { file, accountID, payment } of bankFiles) {
    if (!set.has(file)) continue;

    const zip = await set.zip(file);
    const sheetMap = await buildSheetMap(zip);
    const sharedStrings = await loadSharedStrings(zip);
    let obEmitted = false;

    const paymentColumns = {
      "postingDate": payment.date,
      "detailComment": payment.supplier,
      "documentReference": payment.reference,
      "lineItemComment": payment.comment,
      "diya-gl:bankCode": payment.code,
      "amount": payment.amount,
    };

    for (const sheetName of monthSheetsInPeriodOrder(sheetMap)) {
      const sheetPath = sheetMap.get(sheetName);
      const xml = await zip.file(sheetPath).async("string");
      const receiptRegion = { sheet: sheetName, sourceJournalID: "bank", columns: RECEIPT_COLUMNS };
      const paymentRegion = { sheet: sheetName, sourceJournalID: "bank", columns: paymentColumns };

      // The account's opening balance is a bare amount in A1 with no date
      // cell beside it, entered once and carried forward by formula on every
      // tab after it -- so the first tab holding a figure of its own holds
      // the balance, and it is dated the first day of the period. Borrowing
      // the date of a statement row instead loses the balance of an account
      // that banks nothing that month, and misdates one that banks late.
      const obVal = readCellValue(xml, "A1", sharedStrings);
      if (obVal !== null && typeof obVal === "number" && obVal !== 0 && !obEmitted && !hasCellFormula(xml, "A1")) {
        const obLine = {
          "sourceJournalID": "bank",
          "postingDate": period.start,
          "accountMainID": accountID,
          "amount": obVal,
          "detailComment": "Opening balance",
          "diya-gl:bankCode": "BC",
          "debitCreditCode": "D",
          "diya-gl:bankAccountID": accountID,
          "entryNumber": nextEntryNumber("bank"),
        };
        lines.push(obLine);
        if (extractionMap) {
          const obRegion = { sheet: sheetName, sourceJournalID: "bank", columns: { amount: "A" } };
          extractionMap.recordLine(obLine, obRegion, 1, lines.length - 1, file);
        }
        obEmitted = true;
      }

      // Receipts: rows 6+, A=date, B=source, E=code, F=amount. A bank book lists receipts and
      // payments side by side in statement order, so a row with a payment and no receipt is a
      // gap on this side, not the end of the list; only the totals formula ends it.
      for (const row of rowsWithContent(xml, "F", 6, 200)) {
        if (hasCellFormula(xml, `F${row}`)) break;
        const dateVal = readCellValue(xml, `A${row}`, sharedStrings);
        const amount = readCellValue(xml, `F${row}`, sharedStrings);
        if (dateVal === null || amount === null || typeof amount !== "number") continue;

        const source = readCellValue(xml, `B${row}`, sharedStrings) || "";
        const code = readCellValue(xml, `E${row}`, sharedStrings) || "";
        const codeStr = typeof code === "string" ? code : String(code);

        const entry = product === "ltd" ? ltdBankEntryOfRow(true, codeStr, amount) : { debitCreditCode: "D", amount };
        const line = {
          "sourceJournalID": "bank",
          "postingDate": excelSerialToDate(dateVal),
          "accountMainID": accountID,
          "amount": entry.amount,
          "detailComment": typeof source === "string" ? source : "",
          "diya-gl:bankCode": codeStr,
          "debitCreditCode": entry.debitCreditCode,
          "diya-gl:bankAccountID": accountID,
          "entryNumber": nextEntryNumber("bank"),
        };
        const reference = textAt(xml, `${BANK_RECEIPT_REFERENCE_COLUMN}${row}`, sharedStrings);
        if (reference) line.documentReference = reference;
        const comment = textAt(xml, `${BANK_RECEIPT_COMMENT_COLUMN}${row}`, sharedStrings);
        if (comment) line.lineItemComment = comment;
        lines.push(line);
        if (extractionMap) extractionMap.recordLine(line, receiptRegion, row, lines.length - 1, file);
      }

      // Payments: rows 6+, columns per the file's payment layout
      for (const row of rowsWithContent(xml, payment.amount, 6, 200)) {
        if (hasCellFormula(xml, `${payment.amount}${row}`)) break;
        const dateVal = readCellValue(xml, `${payment.date}${row}`, sharedStrings);
        const amount = readCellValue(xml, `${payment.amount}${row}`, sharedStrings);
        if (dateVal === null || amount === null || typeof amount !== "number") continue;

        const supplier = readCellValue(xml, `${payment.supplier}${row}`, sharedStrings) || "";
        const code = readCellValue(xml, `${payment.code}${row}`, sharedStrings) || "";
        const codeStr = typeof code === "string" ? code : String(code);

        const entry = product === "ltd" ? ltdBankEntryOfRow(false, codeStr, amount) : { debitCreditCode: "C", amount };
        const line = {
          "sourceJournalID": "bank",
          "postingDate": excelSerialToDate(dateVal),
          "accountMainID": accountID,
          "amount": entry.amount,
          "detailComment": typeof supplier === "string" ? supplier : "",
          "diya-gl:bankCode": codeStr,
          "debitCreditCode": entry.debitCreditCode,
          "diya-gl:bankAccountID": accountID,
          "entryNumber": nextEntryNumber("bank"),
        };
        const reference = textAt(xml, `${payment.reference}${row}`, sharedStrings);
        if (reference) line.documentReference = reference;
        const comment = textAt(xml, `${payment.comment}${row}`, sharedStrings);
        if (comment) line.lineItemComment = comment;
        lines.push(line);
        if (extractionMap) extractionMap.recordLine(line, paymentRegion, row, lines.length - 1, file);
      }
    }
  }

  return lines;
}

// The account a payslip row posts to when it states none.
const UNNAMED_WAGES_ACCOUNTS = { ltd: company("casual-wages"), se: selfEmployed("wages-and-salaries") };

/**
 * Extract payroll transactions from Payslips.xlsx monthly tabs.
 *
 * A month tab's monthly block sits below one ten-row block per tax week, so
 * the rows move with the weeks that month holds. The rows come from the same
 * layout module the writers fill the block through, keyed by the tab's place
 * in the package's year -- reading fixed rows instead loses every 5- and
 * 6-week month outright.
 * @param {Object} set - the populated package's workbooks
 * @param {string} product - se or ltd
 * @param {Object} [extractionMap] - a bstExtractionMap(), recorded into as
 *   each row is read, file "Payslips.xlsx". The posting date sits one row
 *   above the block (wagesPaidCell) rather than beside the entry row, so it
 *   is not one of the region's own columns and carries no line attribution.
 */
export async function extractPayrollTransactions(set, product, extractionMap) {
  if (!set.has("Payslips.xlsx")) return [];

  const zip = await set.zip("Payslips.xlsx");
  const sheetMap = await buildSheetMap(zip);
  const sharedStrings = await loadSharedStrings(zip);
  const lines = [];
  const nextEntryNumber = entryNumbering();

  const columns = PAYSLIPS_ENTRY_COLUMNS;
  const payrollRegionColumns = {
    "detailComment": columns.name,
    "amount": columns.grossPay,
    "diya-gl:incomeTax": columns.incomeTax,
    "diya-gl:employeeNI": columns.employeeNI,
    "diya-gl:employerNI": columns.employerNI,
    "diya-gl:netPay": columns.netPay,
    "diya-gl:studentLoan": PAYSLIPS_DEDUCTION_COLUMNS.studentLoan,
    "documentReference": columns.reference,
    "accountMainID": ACCOUNT_ID_COLUMN,
  };
  const monthSheets = monthSheetsInPeriodOrder(sheetMap);
  for (const [monthIndex, sheetName] of monthSheets.entries()) {
    const sheetPath = sheetMap.get(sheetName);
    const xml = await zip.file(sheetPath).async("string");
    const wagesPaidCell = payslipsWagesPaidCell(monthIndex);
    const region = { sheet: sheetName, sourceJournalID: "payroll", columns: payrollRegionColumns };

    for (const row of payslipsMonthEntryRows(monthIndex)) {
      const grossPay = readCellValue(xml, `${columns.grossPay}${row}`, sharedStrings);
      if (grossPay === null || typeof grossPay !== "number" || grossPay === 0) continue;

      const name = readCellValue(xml, `${columns.name}${row}`, sharedStrings) || "";
      const incomeTax = readCellValue(xml, `${columns.incomeTax}${row}`, sharedStrings) || 0;
      const employeeNI = readCellValue(xml, `${columns.employeeNI}${row}`, sharedStrings) || 0;
      const netPay = readCellValue(xml, `${columns.netPay}${row}`, sharedStrings) || 0;
      // Column S is a blank spacer on the payslip block, unused by any
      // formula, so the payslip's own reference goes there; column T is the
      // employer-NI entry cell the block's own total row sums.
      const employerNI = readCellValue(xml, `${columns.employerNI}${row}`, sharedStrings) || 0;

      // The row above the block's first employee line holds the date the
      // wages were paid. It is the only date the tab carries, so a payroll
      // row without it has no posting date to export.
      const wageDate = readCellValue(xml, wagesPaidCell, sharedStrings);
      if (typeof wageDate !== "number" || wageDate <= 1) {
        throw new Error(`Payslips.xlsx ${sheetName} row ${row} has pay but no wages-paid date in ${wagesPaidCell}`);
      }
      const postingDate = excelSerialToDate(wageDate);

      const line = {
        "sourceJournalID": "payroll",
        postingDate,
        "accountMainID": textAt(xml, `${ACCOUNT_ID_COLUMN}${row}`, sharedStrings) || UNNAMED_WAGES_ACCOUNTS[product],
        "amount": grossPay,
        "detailComment": typeof name === "string" ? name : "",
        "diya-gl:grossPay": grossPay,
        "diya-gl:incomeTax": typeof incomeTax === "number" ? incomeTax : 0,
        "diya-gl:employeeNI": typeof employeeNI === "number" ? employeeNI : 0,
        "diya-gl:employerNI": typeof employerNI === "number" ? employerNI : 0,
        "diya-gl:netPay": typeof netPay === "number" ? netPay : 0,
        "entryNumber": nextEntryNumber("payroll"),
      };
      // The loans column holds the student and postgraduate loans together,
      // and reads back as the student loan; the statutory pay kind names the
      // field its amount came from.
      const loans = readCellValue(xml, `${PAYSLIPS_DEDUCTION_COLUMNS.studentLoan}${row}`, sharedStrings);
      if (typeof loans === "number" && loans !== 0) line["diya-gl:studentLoan"] = loans;
      const kind = textAt(xml, `${PAYSLIPS_DEDUCTION_COLUMNS.statutoryPayKind}${row}`, sharedStrings);
      const statutoryPay = readCellValue(xml, `${PAYSLIPS_DEDUCTION_COLUMNS.statutoryPay}${row}`, sharedStrings);
      const field = Object.keys(PAYSLIPS_STATUTORY_PAY_KINDS).find((name) => PAYSLIPS_STATUTORY_PAY_KINDS[name] === kind);
      if (field && typeof statutoryPay === "number" && statutoryPay !== 0) line[field] = statutoryPay;
      const reference = textAt(xml, `${columns.reference}${row}`, sharedStrings);
      if (reference) line.documentReference = reference;
      lines.push(line);
      if (extractionMap) extractionMap.recordLine(line, region, row, lines.length - 1, "Payslips.xlsx");
    }
  }

  return namedByLongCode(lines, product);
}

// OpenAccounts cell → journal entry mapping for Ltd. Inverts the cell map
// cellWrites uses: fixed assets as separate cost (row 13, G-K) and
// accumulated depreciation (row 13, M-Q) per class, bank across G18-J18,
// tax creditors across G26-I26, everything else a single figure in column E.
const OA_JOURNAL_MAP = [
  { cell: "G18", accountMainID: company("current-account"), dc: "D", comment: "Current account opening balance" },
  { cell: "H18", accountMainID: company("savings-account"), dc: "D", comment: "Savings account opening balance" },
  { cell: "I18", accountMainID: company("credit-card-account"), dc: "D", comment: "Credit card account opening balance" },
  { cell: "J18", accountMainID: company("cash-account"), dc: "D", comment: "Cash account opening balance" },
  { cell: "G13", accountMainID: company("land-and-buildings"), dc: "D", comment: "Land and buildings cost" },
  { cell: "M13", accountMainID: company("land-and-buildings"), dc: "C", comment: "Land and buildings accumulated depreciation" },
  { cell: "H13", accountMainID: company("plant-and-machinery"), dc: "D", comment: "Plant and machinery cost" },
  { cell: "N13", accountMainID: company("plant-and-machinery"), dc: "C", comment: "Plant and machinery accumulated depreciation" },
  { cell: "I13", accountMainID: company("fixtures-and-fittings"), dc: "D", comment: "Fixtures and fittings cost" },
  { cell: "O13", accountMainID: company("fixtures-and-fittings"), dc: "C", comment: "Fixtures and fittings accumulated depreciation" },
  { cell: "J13", accountMainID: company("computer-equipment"), dc: "D", comment: "Computer equipment cost" },
  { cell: "P13", accountMainID: company("computer-equipment"), dc: "C", comment: "Computer equipment accumulated depreciation" },
  { cell: "K13", accountMainID: company("motor-vehicles"), dc: "D", comment: "Motor vehicle cost" },
  { cell: "Q13", accountMainID: company("motor-vehicles"), dc: "C", comment: "Motor vehicle accumulated depreciation" },
  { cell: "L13", accountMainID: company("intangible-assets"), dc: "D", comment: "Intangible assets cost" },
  { cell: "R13", accountMainID: company("intangible-assets"), dc: "C", comment: "Intangible assets accumulated amortisation" },
  { cell: "E15", accountMainID: company("stock"), dc: "D", comment: "Opening stock" },
  { cell: "E16", accountMainID: company("trade-debtors"), dc: "D", comment: "Trade debtors" },
  { cell: "E40", accountMainID: company("doubtful-debts-provision"), dc: "C", comment: "Doubtful debts provision" },
  { cell: "E17", accountMainID: company("prepayments-and-accrued-income"), dc: "D", comment: "Prepayments and accrued income" },
  { cell: "E28", accountMainID: company("long-term-debtors"), dc: "D", comment: "Long term debtors" },
  { cell: "E39", accountMainID: company("share-capital-not-paid"), dc: "D", comment: "Called up share capital not paid" },
  { cell: "E20", accountMainID: company("trade-creditors"), dc: "C", comment: "Trade creditors" },
  { cell: "E21", accountMainID: company("net-wages-due"), dc: "C", comment: "Net wages due" },
  { cell: "E22", accountMainID: company("wage-deductions-due"), dc: "C", comment: "Wage deductions due" },
  { cell: "E23", accountMainID: company("dividends"), dc: "C", comment: "Dividends due" },
  { cell: "E24", accountMainID: company("corporation-tax-liability"), dc: "C", comment: "Corporation Tax liability" },
  { cell: "E25", accountMainID: company("pension-contributions-due"), dc: "C", comment: "Pension contributions due" },
  { cell: "E27", accountMainID: company("accruals-and-deferred-income"), dc: "C", comment: "Accruals and deferred income" },
  { cell: "G26", accountMainID: company("paye-and-ni-liability"), dc: "C", comment: "PAYE due" },
  { cell: "H26", accountMainID: company("vat-liability"), dc: "C", comment: "VAT liability" },
  { cell: "I26", accountMainID: company("cis-liability"), dc: "C", comment: "CIS due" },
  { cell: "E30", accountMainID: company("directors-loan-account"), dc: "C", comment: "Directors loan" },
  { cell: "E31", accountMainID: company("long-term-creditors"), dc: "C", comment: "Long term creditors" },
  { cell: "E36", accountMainID: company("provisions-for-liabilities"), dc: "C", comment: "Provisions for liabilities" },
  { cell: "E38", accountMainID: company("deferred-tax"), dc: "C", comment: "Deferred tax" },
  { cell: "E33", accountMainID: company("share-capital"), dc: "C", comment: "Share capital" },
  { cell: "E34", accountMainID: company("retained-earnings"), dc: "C", comment: "Retained earnings" },
  { cell: "E35", accountMainID: company("capital-reserves"), dc: "C", comment: "Capital reserves" },
];

// SE existing (opening) fixed asset rows on the Fixedassets.xlsx Schedule:
// C=description, E=cost, F=accumulated depreciation. New-asset rows are not
// exported — they regenerate from the fa-coded purchase transactions.
// The Fixedassets.xlsx Schedule's existing-asset blocks, in the order the
// sheet lays them out: the rows an asset already held at the opening balance
// sheet date is entered on, the class the block stands for, and, for SE, the
// account its opening cost and depreciation post to. C=description, E=cost,
// F=accumulated depreciation brought forward, O=tax written down value
// brought forward, U and V=the date and proceeds of an in-year disposal.
const SCHEDULE_EXISTING_ASSET_ROWS = {
  se: [
    { assetClass: "landBuildings", accountMainID: selfEmployed("land-and-buildings"), rows: [8, 9, 10] },
    { assetClass: "plantMachinery", accountMainID: selfEmployed("plant-and-machinery"), rows: [14, 15, 16, 17, 18] },
    { assetClass: "fixturesFittings", accountMainID: selfEmployed("fixtures-and-fittings"), rows: [22, 23, 24, 25, 26] },
    { assetClass: "computerTechnology", accountMainID: selfEmployed("computer-equipment"), rows: [30, 31, 32, 33, 34] },
    { assetClass: "motorVehicles", accountMainID: selfEmployed("motor-vehicles"), rows: [38, 39, 40, 41, 42, 44, 45, 46, 47, 48] },
    { assetClass: "motorVehicles", accountMainID: selfEmployed("motor-vehicles"), van: true, rows: [50, 51, 52, 53, 54] },
  ],
  ltd: [
    { assetClass: "landBuildings", rows: [8, 9, 10] },
    { assetClass: "plantMachinery", rows: [14, 15, 16, 17, 18, 19, 20, 21] },
    { assetClass: "fixturesFittings", rows: [25, 26, 27, 28, 29] },
    { assetClass: "computerTechnology", rows: [33, 34, 35, 36, 37, 38, 39, 40] },
    { assetClass: "motorVehicles", car: true, rows: [44, 45, 46, 47, 48] },
    { assetClass: "motorVehicles", van: true, rows: [50, 51, 52, 53, 54] },
  ],
};

// The Schedule's blocks for assets bought in the year. A purchase line puts
// its asset back on the New Plant & Machinery rows, so an asset is read from
// here only when its row says more than the line does: another block, a private
// use share, or a depreciation rate of its own.
const SCHEDULE_NEW_ASSET_ROWS = {
  se: [
    { assetClass: "landBuildings", rows: [61, 62, 63] },
    { assetClass: "plantMachinery", rows: [67, 68, 69, 70, 71] },
    { assetClass: "fixturesFittings", rows: [75, 76, 77, 78, 79] },
    { assetClass: "computerTechnology", rows: [83, 84, 85, 86, 87] },
    { assetClass: "motorVehicles", car: true, rows: [91, 92, 93, 94, 95, 97, 98, 99, 100, 101] },
    { assetClass: "motorVehicles", van: true, rows: [103, 104, 105, 106, 107] },
  ],
  ltd: [
    { assetClass: "landBuildings", rows: [61, 62, 63] },
    { assetClass: "plantMachinery", rows: [67, 68, 69, 70, 71, 72, 73, 74] },
    { assetClass: "fixturesFittings", rows: [78, 79, 80, 81, 82] },
    { assetClass: "computerTechnology", rows: [86, 87, 88, 89, 90, 91, 92, 93] },
    { assetClass: "motorVehicles", car: true, rows: [97, 98, 99, 100, 101] },
    { assetClass: "motorVehicles", van: true, rows: [103, 104, 105, 106, 107] },
  ],
};

// The Schedule heads its own columns in rows 1 and 2: B "Date Asset
// Purchased", C "Asset Description", E "Original Cost", F "Accumulated
// Depreciation", O "Written Down TAX Value", U "Date Asset Sold" and V "Sales
// Value Assets Sold". H "Deprn Rate %" is a formula on every asset row, the
// rate the row depreciates at, so it is never read back as the asset's own.
const SCHEDULE_ASSET_COLUMNS = {
  acquiredDate: "B",
  description: "C",
  cost: "E",
  accumulatedDepreciation: "F",
  taxWrittenDownValue: "O",
};
// The Company Schedule's column AH, "Own depreciation rate": the rate an asset
// states for itself, which H takes in place of its class block's rate (and
// against which a lease term's rate still wins when it is the larger).
const LTD_SCHEDULE_OWN_RATE_COLUMN = "AH";
const LTD_SCHEDULE_LEASE_COLUMN = "D";
const SCHEDULE_DISPOSAL_COLUMNS = { disposedDate: "U", disposalProceeds: "V" };
// Column AB, "S" on a row whose tax written-down value sits in the special
// rate pool (the Self Employed Schedule's AC column, SA103F box 51); the
// Company Schedule marks it in AJ.
const SCHEDULE_SPECIAL_RATE_POOL_MARKER = { column: { se: "AB", ltd: "AJ" }, value: "S" };
// The Company Schedule's own column AB: the impairment loss in the year on an
// asset brought forward.
const LTD_SCHEDULE_IMPAIRMENT_COLUMN = "AB";
// The single asset pool marker beside it, and the private use share the car
// rows carry in column M. The Company Schedule has neither column, so its
// register never sets either field.
const SCHEDULE_SINGLE_ASSET_POOL_MARKER = { column: "AD", value: "P" };
const SCHEDULE_PRIVATE_USE_COLUMN = "M";

// The single-file products keep one Fixed Assets sheet inside the workbook
// and their writers fill its existing blocks with the assets held when the
// year began and its in-year addition blocks: BST the Plant &
// Machinery "NEW FIXED ASSETS Bought AFTER" rows, the Cars rows and the Vans & Lorries rows, Taxi the
// "Cars bought in the year" rows and the plant block above them. Taxi's
// column F is the private use share on every row, and column R holds S on a
// car that claims the special rate. Each block's extent is its own sub-total
// formula (BST "Fixed Assets"!E72 = SUM(E67:E71), Taxi D52 = SUM(D47:D51)),
// and each sheet heads its own columns in rows 1 and 2. The reference column
// beside each row (BST D, Taxi C) takes the buying document's reference, not
// an identifier for the asset, so it is not read back as one. Neither block
// heads a depreciation rate: these two schedules run capital allowances
// only, off the rates the Admin sheet carries.
const SINGLE_FILE_ASSET_BLOCKS = {
  bst: {
    sheet: "Fixed Assets",
    rows: [67, 68, 69, 70, 71, 75, 76, 77, 78, 79, 83, 84, 85, 86, 87],
    landRows: [61, 62, 63],
    carRows: [91, 92, 93, 94, 95, 97, 98, 99, 100, 101],
    vanRows: [103, 104, 105, 106, 107],
    existing: [
      { rows: [8, 9, 10], stated: { class: "landBuildings" } },
      { rows: [14, 15, 16, 17, 18], stated: { class: "plantMachinery" } },
      { rows: [22, 23, 24, 25, 26], stated: { class: "fixturesFittings" } },
      { rows: [30, 31, 32, 33, 34], stated: { class: "computerTechnology" } },
      { rows: [44, 45, 46, 47, 48, 38, 39, 40, 41, 42], stated: { car: true } },
      { rows: [50, 51, 52, 53, 54], stated: { class: "motorVehicles", van: true } },
    ],
    writtenDownValue: "I",
    privateUse: "G",
    acquiredDate: "B",
    description: "C",
    cost: "E",
    disposedDate: "O",
    disposalProceeds: "P",
  },
  taxi: {
    sheet: "Fixed Assets",
    rows: [47, 48, 49, 50, 51, 55, 56, 57, 58, 59],
    purposeBuiltTaxiRows: [36, 37, 38, 39, 40, 41, 42, 43],
    existing: [
      { rows: [7, 8, 9, 10, 11, 12, 13, 14], stated: { purposeBuiltTaxi: true } },
      { rows: [18, 19, 20, 21, 22, 26, 27, 28, 29, 30], stated: {} },
    ],
    writtenDownValue: "H",
    privateUseEveryRow: "F",
    specialRateMarker: "R",
    acquiredDate: "A",
    description: "B",
    cost: "D",
    disposedDate: "M",
    disposalProceeds: "N",
  },
};

async function scheduleSheet(set) {
  const zip = await openWorkbook(set, "Fixedassets.xlsx");
  return zip ? openSheet(zip, "Schedule") : null;
}

/**
 * The fixed asset register a single-file product's Fixed Assets sheet
 * carries: one entry per filled row of its existing blocks, with the written
 * down value brought forward, then one per filled row of its in-year addition
 * blocks.
 * @param {Object} set - the populated package's workbooks
 * @param {string} product - bst or taxi
 */
async function singleFileAssetRegisterFrom(set, product) {
  const layout = SINGLE_FILE_ASSET_BLOCKS[product];
  if (!layout) return [];
  const zip = await openWorkbook(set, singleWorkbookName(set));
  const sheet = zip ? await openSheet(zip, layout.sheet) : null;
  if (!sheet) return [];
  const { xml, sharedStrings } = sheet;

  const assets = [];
  const rows = [
    ...layout.existing.flatMap(({ rows: held, stated }) => held.map((row) => ({ row, ...stated, existing: stated }))),
    ...layout.rows.map((row) => ({ row })),
    ...(layout.landRows || []).map((row) => ({ row, land: true })),
    ...(layout.carRows || []).map((row) => ({ row, car: true })),
    ...(layout.vanRows || []).map((row) => ({ row, van: true })),
    ...(layout.purposeBuiltTaxiRows || []).map((row) => ({ row, purposeBuiltTaxi: true })),
  ];
  for (const { row, land, car, van, purposeBuiltTaxi, existing } of rows) {
    const cost = numberAt(xml, `${layout.cost}${row}`, sharedStrings);
    if (cost === undefined || cost === 0) continue;
    const asset = { cost };
    if (existing) {
      if (existing.class) asset.class = existing.class;
      // 0 is a statement: the allowances have taken the whole cost.
      const writtenDownValue = numberAt(xml, `${layout.writtenDownValue}${row}`, sharedStrings);
      if (writtenDownValue !== undefined) asset.taxWrittenDownValue = writtenDownValue;
    }
    if (land) asset.class = "landBuildings";
    if (car) {
      asset.car = true;
      assign(asset, "privateUseProportion", numberAt(xml, `${layout.privateUse}${row}`, sharedStrings));
    } else if (layout.privateUse) {
      const privateUse = numberAt(xml, `${layout.privateUse}${row}`, sharedStrings);
      if (privateUse > 0) asset.privateUseProportion = privateUse;
    }
    if (van) Object.assign(asset, { class: "motorVehicles", van: true });
    if (purposeBuiltTaxi) asset.purposeBuiltTaxi = true;
    if (layout.privateUseEveryRow) {
      const privateUse = numberAt(xml, `${layout.privateUseEveryRow}${row}`, sharedStrings);
      if (privateUse > 0) asset.privateUseProportion = privateUse;
    }
    if (layout.specialRateMarker && !purposeBuiltTaxi) {
      const marker = textAt(xml, `${layout.specialRateMarker}${row}`, sharedStrings);
      if (
        String(marker ?? "")
          .trim()
          .toUpperCase() === "S"
      )
        asset.capitalAllowancePool = "special";
    }
    assign(asset, "description", textAt(xml, `${layout.description}${row}`, sharedStrings));
    assign(asset, "acquiredDate", dateAt(xml, `${layout.acquiredDate}${row}`, sharedStrings));
    assign(asset, "disposedDate", dateAt(xml, `${layout.disposedDate}${row}`, sharedStrings));
    assign(asset, "disposalProceeds", numberAt(xml, `${layout.disposalProceeds}${row}`, sharedStrings));
    assets.push(asset);
  }
  return assets;
}

/**
 * The fixed asset register the Schedule carries: one entry per filled row of
 * the existing-asset blocks, then the assets bought in the year whose row says
 * more than their purchase line (SCHEDULE_NEW_ASSET_ROWS). Each of those is
 * named by its purchase line; one with no such line is left out, because the
 * loader takes an asset no purchase names as one brought forward.
 * @param {Object} set - the populated package's workbooks
 * @param {string} product - bst, taxi, se or ltd
 * @returns {Promise<{held: Array, bought: Array}>}
 */
async function fixedAssetRegisterFrom(set, product) {
  const blocks = SCHEDULE_EXISTING_ASSET_ROWS[product];
  if (!blocks) {
    // The single-file products keep the assets held at the start and the
    // in-year additions on one Fixed Assets sheet, numbered the same way as
    // the Schedule's below.
    const singleFile = await singleFileAssetRegisterFrom(set, product);
    return { held: [], bought: singleFile.map((asset, index) => ({ assetID: `FA-${String(index + 1).padStart(4, "0")}`, ...asset })) };
  }
  const sheet = await scheduleSheet(set);
  if (!sheet) return { held: [], bought: [] };
  const { xml, sharedStrings } = sheet;

  const assets = [];
  const newAssets = [];
  const allBlocks = [...blocks, ...SCHEDULE_NEW_ASSET_ROWS[product].map((block) => ({ ...block, bought: true }))];
  for (const { assetClass, car, van, bought, rows } of allBlocks) {
    for (const row of rows) {
      const cost = numberAt(xml, `${SCHEDULE_ASSET_COLUMNS.cost}${row}`, sharedStrings) ?? 0;
      // A row of no cost with a tax value brought forward is what a pool still holds of assets sold.
      const holdsPool = !bought && numberAt(xml, `${SCHEDULE_ASSET_COLUMNS.taxWrittenDownValue}${row}`, sharedStrings) > 0;
      if (cost === 0 && !holdsPool) continue;
      const asset = { class: assetClass, cost };
      if (car) asset.car = true;
      if (van) asset.van = true;
      if (
        textAt(xml, `${SCHEDULE_SPECIAL_RATE_POOL_MARKER.column[product]}${row}`, sharedStrings) === SCHEDULE_SPECIAL_RATE_POOL_MARKER.value
      ) {
        asset.capitalAllowancePool = "special";
      }
      if (textAt(xml, `${SCHEDULE_SINGLE_ASSET_POOL_MARKER.column}${row}`, sharedStrings) === SCHEDULE_SINGLE_ASSET_POOL_MARKER.value) {
        asset.singleAssetPool = true;
      }
      // A private use share makes the asset a pool of its own, marked or not.
      const privateUse = assetClass === "landBuildings" ? undefined : numberAt(xml, `${SCHEDULE_PRIVATE_USE_COLUMN}${row}`, sharedStrings);
      if (privateUse > 0) Object.assign(asset, { singleAssetPool: true, privateUseProportion: privateUse });
      assign(asset, "description", textAt(xml, `${SCHEDULE_ASSET_COLUMNS.description}${row}`, sharedStrings));
      assign(asset, "accumulatedDepreciation", numberAt(xml, `${SCHEDULE_ASSET_COLUMNS.accumulatedDepreciation}${row}`, sharedStrings));
      assign(asset, "taxWrittenDownValue", numberAt(xml, `${SCHEDULE_ASSET_COLUMNS.taxWrittenDownValue}${row}`, sharedStrings));
      assign(asset, "acquiredDate", dateAt(xml, `${SCHEDULE_ASSET_COLUMNS.acquiredDate}${row}`, sharedStrings));
      assign(asset, "disposedDate", dateAt(xml, `${SCHEDULE_DISPOSAL_COLUMNS.disposedDate}${row}`, sharedStrings));
      assign(asset, "disposalProceeds", numberAt(xml, `${SCHEDULE_DISPOSAL_COLUMNS.disposalProceeds}${row}`, sharedStrings));
      // The Company Schedule's column AB is the impairment in the year.
      if (product === "ltd") {
        const impairment = numberAt(xml, `${LTD_SCHEDULE_IMPAIRMENT_COLUMN}${row}`, sharedStrings);
        if (impairment > 0) asset.impairment = impairment;
        // Column D names the lease a leased asset came from.
        assign(asset, "leaseID", textAt(xml, `${LTD_SCHEDULE_LEASE_COLUMN}${row}`, sharedStrings));
        assign(asset, "depreciationRate", numberAt(xml, `${LTD_SCHEDULE_OWN_RATE_COLUMN}${row}`, sharedStrings));
      }
      if (bought) {
        const saysMore =
          assetClass !== "plantMachinery" ||
          privateUse > 0 ||
          asset.depreciationRate !== undefined ||
          asset.capitalAllowancePool !== undefined ||
          asset.disposedDate !== undefined;
        if (saysMore && asset.leaseID === undefined) newAssets.push(asset);
        continue;
      }
      const disposed = asset.disposedDate !== undefined || asset.disposalProceeds !== undefined;
      assets.push({ asset, disposed });
    }
  }

  // The Company writer pairs an in-year disposal with an asset by declaration
  // order, so an asset the Schedule shows a disposal against has to be
  // declared ahead of one it does not; otherwise the next pass takes
  // the sale off a different asset. (The Self Employed sale
  // writer pairs by the disposal date instead: see nameAssetDisposals.) Inside each group
  // the register keeps the Schedule's own reading order.
  const ordered = [...assets.filter((entry) => entry.disposed), ...assets.filter((entry) => !entry.disposed)];

  // The Schedule has no cell for an asset's own identifier, so the register
  // numbers its entries in the order it declares them. Sorting the book's
  // arrays by id then hands the next pass that same order back.
  const register = [...ordered.map(({ asset }) => asset), ...newAssets].map((asset, index) => ({
    assetID: `FA-${String(index + 1).padStart(4, "0")}`,
    ...asset,
  }));
  return { held: register.slice(0, ordered.length), bought: register.slice(ordered.length) };
}

// Fixedassets.xlsx HPfinance, the "New Hire Purchase Agreements" block: one
// agreement a row, every column labelled on row 5 (B "Agreement Date", C
// "Finance Company", D "Agreement Reference", E "Total Amount Financed
// excluding Admin & Interest", F "Admin Charges", G "Total Interest
// Charged", H "Number of Months") plus L "Enter Supplier Name as entered on
// Purchase Spreadsheet". Columns I to K are the sheet's own monthly
// payment, capital and interest formulas, derived from those, so nothing
// there is read back. The block runs as far as the sheet's own long-term
// creditor total in E2 reaches: SUM(E8:E14) on the SE template and
// SUM(E8:E26) on the Ltd one.
const HP_FINANCE_ROWS = { se: [8, 14], ltd: [8, 26] };
const HP_FINANCE_COLUMNS = {
  startDate: "B",
  financeCompany: "C",
  agreementID: "D",
  amountFinanced: "E",
  adminCharges: "F",
  totalInterest: "G",
  termMonths: "H",
  supplier: "L",
};

/**
 * The hire purchase agreements the HPfinance sheet carries, one entry per
 * row that names an amount financed.
 * @param {Object} set - the populated package's workbooks
 * @param {string} product - se or ltd; the single-file templates have no HP sheet
 */
// Fixedassets.xlsx Intangibles: one intangible asset a row, rows 4 to 13. B id,
// C description, D kind, E acquired, F useful life in years (blank is ten), G
// cost, H amortisation brought forward, I disposed, J proceeds.
const INTANGIBLE_REGISTER_ROWS = [4, 13];

/**
 * The intangible asset register the Company Fixedassets.xlsx Intangibles
 * sheet carries, one entry per row with a cost.
 * @param {Object} set - the populated package's workbooks
 * @param {string} product - the product id; only ltd has the sheet
 */
async function intangibleAssetRegisterFrom(set, product) {
  if (product !== "ltd") return [];
  const zip = await openWorkbook(set, "Fixedassets.xlsx");
  const sheet = zip ? await openSheet(zip, "Intangibles") : null;
  if (!sheet) return [];
  const { xml, sharedStrings } = sheet;
  const assets = [];
  for (let row = INTANGIBLE_REGISTER_ROWS[0]; row <= INTANGIBLE_REGISTER_ROWS[1]; row++) {
    const cost = numberAt(xml, `G${row}`, sharedStrings);
    if (cost === undefined || cost === 0) continue;
    const asset = {};
    asset.assetID = textAt(xml, `B${row}`, sharedStrings) ?? `IA-${String(assets.length + 1).padStart(4, "0")}`;
    assign(asset, "description", textAt(xml, `C${row}`, sharedStrings));
    assign(asset, "kind", textAt(xml, `D${row}`, sharedStrings));
    asset.cost = cost;
    assign(asset, "accumulatedAmortisation", numberAt(xml, `H${row}`, sharedStrings));
    assign(asset, "acquiredDate", dateAt(xml, `E${row}`, sharedStrings));
    assign(asset, "usefulLifeYears", numberAt(xml, `F${row}`, sharedStrings));
    assign(asset, "disposedDate", dateAt(xml, `I${row}`, sharedStrings));
    assign(asset, "disposalProceeds", numberAt(xml, `J${row}`, sharedStrings));
    assets.push(asset);
  }
  return assets;
}

// Fixedassets.xlsx Loans: one loan a row, rows 4 to 13. B id, C lender, D
// principal, E arrangement fees, F start date, G term in months, H annual
// rate, I repayment, J payments a year.
const LOAN_REGISTER_ROWS = [4, 13];
const LOAN_REPAYMENTS = new Set(["amortising", "interest-only", "bullet"]);

/**
 * The loan register the Company Fixedassets.xlsx Loans sheet carries, one
 * entry per row with a principal.
 * @param {Object} set - the populated package's workbooks
 * @param {string} product - the product id; only ltd has the sheet
 */
async function loanRegisterFrom(set, product) {
  if (product !== "ltd") return [];
  const zip = await openWorkbook(set, "Fixedassets.xlsx");
  const sheet = zip ? await openSheet(zip, "Loans") : null;
  if (!sheet) return [];
  const { xml, sharedStrings } = sheet;
  const loans = [];
  for (let row = LOAN_REGISTER_ROWS[0]; row <= LOAN_REGISTER_ROWS[1]; row++) {
    const principal = numberAt(xml, `D${row}`, sharedStrings);
    if (principal === undefined || principal === 0) continue;
    const loan = { loanID: textAt(xml, `B${row}`, sharedStrings) ?? `LN-${String(loans.length + 1).padStart(4, "0")}` };
    assign(loan, "lender", textAt(xml, `C${row}`, sharedStrings));
    loan.principal = principal;
    const fees = numberAt(xml, `E${row}`, sharedStrings);
    if (fees > 0) loan.arrangementFees = fees;
    assign(loan, "startDate", dateAt(xml, `F${row}`, sharedStrings));
    loan.termMonths = numberAt(xml, `G${row}`, sharedStrings) ?? 0;
    loan.annualRate = numberAt(xml, `H${row}`, sharedStrings) ?? 0;
    const repayment = textAt(xml, `I${row}`, sharedStrings);
    if (LOAN_REPAYMENTS.has(repayment)) loan.repayment = repayment;
    const frequency = LEASE_FREQUENCY_OF_PAYMENTS[numberAt(xml, `J${row}`, sharedStrings)];
    if (frequency) loan.paymentFrequency = frequency;
    loans.push(loan);
  }
  return loans;
}

// Fixedassets.xlsx Leases: one lease a row, rows 4 to 13. B id, C
// description, D Schedule class, E commencement, F term in months, G payment,
// H payments a year, I 1 in advance, J yearly rate, K initial direct costs, L
// 1 on the balance sheet.
const LEASE_REGISTER_ROWS = [4, 13];
const LEASE_FREQUENCY_OF_PAYMENTS = { 12: "monthly", 4: "quarterly", 1: "annually" };
const BOOK_CLASS_OF_SCHEDULE_CLASS = {
  land: "landBuildings",
  plant: "plantMachinery",
  fixtures: "fixturesFittings",
  computer: "computerTechnology",
  motor: "motorVehicles",
};

/**
 * The lease register the Company Fixedassets.xlsx Leases sheet carries, one
 * entry per row with a payment. A lease the sheet keeps off the balance sheet
 * reads back as an operating lease, or as a low-value exemption where the
 * amended FRS 102 puts every lease on the balance sheet; either keeps it off.
 * @param {Object} set - the populated package's workbooks
 * @param {string} product - the product id; only ltd has the sheet
 * @param {boolean} everyLeaseOn - whether every lease is on the balance sheet unless exempt (everyLeaseOnBalanceSheet)
 */
async function leaseRegisterFrom(set, product, everyLeaseOn) {
  if (product !== "ltd") return [];
  const zip = await openWorkbook(set, "Fixedassets.xlsx");
  const sheet = zip ? await openSheet(zip, "Leases") : null;
  if (!sheet) return [];
  const { xml, sharedStrings } = sheet;
  const leases = [];
  for (let row = LEASE_REGISTER_ROWS[0]; row <= LEASE_REGISTER_ROWS[1]; row++) {
    const payment = numberAt(xml, `G${row}`, sharedStrings);
    if (payment === undefined || payment === 0) continue;
    const lease = { leaseID: textAt(xml, `B${row}`, sharedStrings) ?? `LS-${String(leases.length + 1).padStart(4, "0")}` };
    assign(lease, "description", textAt(xml, `C${row}`, sharedStrings));
    assign(lease, "assetClass", BOOK_CLASS_OF_SCHEDULE_CLASS[textAt(xml, `D${row}`, sharedStrings)]);
    assign(lease, "commencementDate", dateAt(xml, `E${row}`, sharedStrings));
    lease.termMonths = numberAt(xml, `F${row}`, sharedStrings) ?? 0;
    lease.payment = payment;
    lease.paymentFrequency = LEASE_FREQUENCY_OF_PAYMENTS[numberAt(xml, `H${row}`, sharedStrings)] ?? "monthly";
    lease.paymentTiming = numberAt(xml, `I${row}`, sharedStrings) === 1 ? "advance" : "arrears";
    assign(lease, "discountRate", numberAt(xml, `J${row}`, sharedStrings));
    assign(lease, "initialDirectCosts", numberAt(xml, `K${row}`, sharedStrings));
    const onBalanceSheet = numberAt(xml, `L${row}`, sharedStrings) === 1;
    if (everyLeaseOn) {
      if (!onBalanceSheet) lease.exemption = "low-value";
    } else lease.classification = onBalanceSheet ? "finance" : "operating";
    if (numberAt(xml, `AF${row}`, sharedStrings) === 1) lease.longFunding = true;
    if (numberAt(xml, `AG${row}`, sharedStrings) === 1) lease.ownershipPasses = true;
    leases.push(lease);
  }
  return leases;
}

// The lease liabilities at the year start, the part of OpenAccounts E31 that
// is finance-lease-liabilities rather than long-term-creditors: each lease row's figure the Leases sheet works out
// in V, from its own inputs, so a package saved without a recalculation reads
// the same.
async function openingLeaseLiability(set, periodStart) {
  const zip = await openWorkbook(set, "Fixedassets.xlsx");
  const sheet = zip ? await openSheet(zip, "Leases") : null;
  if (!sheet) return 0;
  const { xml, sharedStrings } = sheet;
  const yearStart = new Date(`${String(periodStart).slice(0, 10)}T00:00:00Z`);
  let total = 0;
  for (let row = LEASE_REGISTER_ROWS[0]; row <= LEASE_REGISTER_ROWS[1]; row++) {
    const commencement = dateAt(xml, `E${row}`, sharedStrings);
    if (!commencement) continue;
    const lease = {
      payment: numberAt(xml, `G${row}`, sharedStrings) || 0,
      payments_a_year: numberAt(xml, `H${row}`, sharedStrings) || 0,
      advance: numberAt(xml, `I${row}`, sharedStrings) === 1,
      rate: numberAt(xml, `J${row}`, sharedStrings) || 0,
      term_months: numberAt(xml, `F${row}`, sharedStrings) || 0,
      on_balance_sheet: numberAt(xml, `L${row}`, sharedStrings) === 1,
    };
    const start = new Date(`${commencement}T00:00:00Z`);
    if (start.getTime() < yearStart.getTime()) total += leaseAt(lease, start, new Date(yearStart.getTime() - 86400000)).liability;
  }
  return Math.round(total * 100) / 100;
}

async function hpAgreementsFrom(set, product) {
  const extent = HP_FINANCE_ROWS[product];
  if (!extent) return [];
  const zip = await openWorkbook(set, "Fixedassets.xlsx");
  const sheet = zip ? await openSheet(zip, "HPfinance") : null;
  if (!sheet) return [];
  const { xml, sharedStrings } = sheet;

  const agreements = [];
  for (let row = extent[0]; row <= extent[1]; row++) {
    const amountFinanced = numberAt(xml, `${HP_FINANCE_COLUMNS.amountFinanced}${row}`, sharedStrings);
    if (amountFinanced === undefined || amountFinanced === 0) continue;
    const agreement = { amountFinanced };
    assign(agreement, "agreementID", textAt(xml, `${HP_FINANCE_COLUMNS.agreementID}${row}`, sharedStrings));
    assign(agreement, "financeCompany", textAt(xml, `${HP_FINANCE_COLUMNS.financeCompany}${row}`, sharedStrings));
    assign(agreement, "supplier", textAt(xml, `${HP_FINANCE_COLUMNS.supplier}${row}`, sharedStrings));
    // The schema requires these three on every agreement, so a cell left at
    // nil is carried as the nil it is rather than dropped the way an
    // optional field would be.
    for (const field of ["adminCharges", "totalInterest", "termMonths"]) {
      const value = numberAt(xml, `${HP_FINANCE_COLUMNS[field]}${row}`, sharedStrings);
      if (value !== undefined) agreement[field] = value;
    }
    assign(agreement, "startDate", dateAt(xml, `${HP_FINANCE_COLUMNS.startDate}${row}`, sharedStrings));
    // The schema keys an agreement by its own reference, which is what a
    // purchase line's diya-gl:hpAgreement names. A row that leaves the
    // reference cell blank is numbered in the order the sheet reads.
    if (agreement.agreementID === undefined) agreement.agreementID = `HP-${String(agreements.length + 1).padStart(4, "0")}`;
    agreements.push(agreement);
  }
  return agreements;
}

const SE_SCHEDULE_COST_COLUMNS = { lineItemComment: "C", amount: "E" };
const SE_SCHEDULE_DEPRECIATION_COLUMNS = { amount: "F" };

async function extractSeOpeningFixedAssets(set, period, extractionMap) {
  const sheet = await scheduleSheet(set);
  if (!sheet) return [];
  const { xml, sharedStrings } = sheet;

  const lines = [];
  const nextEntryNumber = entryNumbering();
  let lineNum = 1;
  const costRegion = { sheet: "Schedule", sourceJournalID: "journal", columns: SE_SCHEDULE_COST_COLUMNS };
  const depreciationRegion = { sheet: "Schedule", sourceJournalID: "journal", columns: SE_SCHEDULE_DEPRECIATION_COLUMNS };
  for (const { rows, accountMainID } of SCHEDULE_EXISTING_ASSET_ROWS.se) {
    for (const row of rows) {
      const cost = readCellValue(xml, `E${row}`, sharedStrings);
      if (cost === null || typeof cost !== "number" || cost === 0) continue;
      const description = readCellValue(xml, `C${row}`, sharedStrings);
      const accDep = readCellValue(xml, `F${row}`, sharedStrings);
      const base = {
        sourceJournalID: "journal",
        postingDate: period.start,
        accountMainID,
        detailComment: "Opening balances",
        documentType: "journal",
        documentReference: "OB-001",
        taxCode: "OS",
        taxRate: 0,
      };
      const costLine = {
        ...base,
        amount: cost,
        lineItemComment: typeof description === "string" && description ? description : "Opening fixed asset cost",
        debitCreditCode: "D",
        lineNumber: lineNum++,
        entryNumber: nextEntryNumber("journal"),
      };
      lines.push(costLine);
      if (extractionMap) extractionMap.recordLine(costLine, costRegion, row, lines.length - 1, "Fixedassets.xlsx");
      if (typeof accDep === "number" && accDep !== 0) {
        const depreciationLine = {
          ...base,
          amount: accDep,
          lineItemComment: "Accumulated depreciation",
          debitCreditCode: "C",
          lineNumber: lineNum++,
          entryNumber: nextEntryNumber("journal"),
        };
        lines.push(depreciationLine);
        if (extractionMap) extractionMap.recordLine(depreciationLine, depreciationRegion, row, lines.length - 1, "Fixedassets.xlsx");
      }
    }
  }
  return lines;
}

// mapping.cell is one cell per OA_JOURNAL_MAP entry, never shared between
// two entries (see the map above), so each line it produces has a real row
// on OpenAccounts to record against.
function splitCellRef(cellRef) {
  const match = /^([A-Z]+)(\d+)$/.exec(cellRef);
  return { col: match[1], row: Number(match[2]) };
}

const JOURNAL_ROWS = JOURNALS_LAST_ROW - JOURNALS_FIRST_ROW + 1;
const JOURNALS_DATE_HEADING = "Date";

// The row of the Journals sheet's column headings, which the entries follow.
function journalHeadingRow({ xml, sharedStrings }) {
  for (let row = 1; row <= JOURNALS_LAST_ROW; row++) {
    if (readCellValue(xml, `${JOURNALS_COLUMNS.date}${row}`, sharedStrings) === JOURNALS_DATE_HEADING) return row;
  }
  throw new Error(
    `The Journals sheet has no "${JOURNALS_DATE_HEADING}" heading in column ${JOURNALS_COLUMNS.date}, so its entries cannot be found`,
  );
}

/**
 * Extract journal entries: the opening balances -- Ltd from the OpenAccounts
 * sheet, SE from the Fixedassets.xlsx Schedule's existing-asset rows -- and,
 * for Ltd, the Journals sheet's rows. The Stock sheet's year-end count is the
 * book's stock register (extractBook reads it as stock.closingValue), not a
 * journal: the trial balance charges the movement from it.
 *
 * @param {Object} set - the populated package's workbooks
 * @param {string} product - se or ltd; the other two keep no journal
 * @param {{start: string, end: string}} period - the accounting period the package covers
 * @param {Object} [extractionMap] - a bstExtractionMap(), recorded into as
 *   each line is produced
 */
export async function extractJournalEntries(set, product, period, extractionMap) {
  if (product === "se") return extractSeOpeningFixedAssets(set, period, extractionMap);
  if (product !== "ltd") return [];

  if (!set.has("Financialaccounts.xlsx")) return [];

  const zip = await set.zip("Financialaccounts.xlsx");
  const sheetMap = await buildSheetMap(zip);
  const sharedStrings = await loadSharedStrings(zip);

  const oaPath = sheetMap.get("OpenAccounts");
  if (!oaPath) return [];
  const xml = await zip.file(oaPath).async("string");

  const lines = [];
  const nextEntryNumber = entryNumbering();
  let lineNum = 1;

  for (const mapping of OA_JOURNAL_MAP) {
    const val = readCellValue(xml, mapping.cell, sharedStrings);
    if (val === null || typeof val !== "number" || val === 0) continue;

    const flip = { D: "C", C: "D" };
    const line = {
      sourceJournalID: "journal",
      postingDate: period.start,
      accountMainID: mapping.accountMainID,
      amount: Math.abs(val),
      detailComment: "Opening balances",
      lineItemComment: mapping.comment,
      documentType: "journal",
      documentReference: "OB-001",
      taxCode: "OS",
      taxRate: 0,
      debitCreditCode: val >= 0 ? mapping.dc : flip[mapping.dc],
      lineNumber: lineNum++,
      entryNumber: nextEntryNumber("journal"),
    };
    lines.push(line);
    if (extractionMap) {
      const { col, row } = splitCellRef(mapping.cell);
      const region = { sheet: "OpenAccounts", sourceJournalID: "journal", columns: { amount: col } };
      extractionMap.recordLine(line, region, row, lines.length - 1, "Financialaccounts.xlsx");
    }
  }

  // OpenAccounts E31 holds the long term creditors and the lease liabilities
  // together; the Leases sheet's liability at the year start is the second one's part.
  const leaseOpening = await openingLeaseLiability(set, period.start);
  const longTerm = lines.find((line) => line.accountMainID === company("long-term-creditors") && line.documentReference === "OB-001");
  if (leaseOpening > 0 && longTerm) {
    const rest = (longTerm.debitCreditCode === "C" ? longTerm.amount : -longTerm.amount) - leaseOpening;
    lines.push({
      ...longTerm,
      accountMainID: company("finance-lease-liabilities"),
      amount: leaseOpening,
      debitCreditCode: "C",
      lineItemComment: "Finance lease liabilities",
      lineNumber: lineNum++,
      entryNumber: nextEntryNumber("journal"),
    });
    if (Math.abs(rest) < 0.005) lines.splice(lines.indexOf(longTerm), 1);
    else Object.assign(longTerm, { amount: Math.abs(rest), debitCreditCode: rest >= 0 ? "C" : "D" });
  }

  // OpenAccounts G31 is the part of E31 the loans owe within one year, the
  // opening.
  const loansWithinOneYear = readCellValue(xml, OPENING_LOANS_WITHIN_ONE_YEAR_CELL, sharedStrings);
  const longTermLeft = lines.find((line) => line.accountMainID === company("long-term-creditors") && line.documentReference === "OB-001");
  if (typeof loansWithinOneYear === "number" && Math.abs(loansWithinOneYear) >= 0.005 && longTermLeft) {
    const rest = (longTermLeft.debitCreditCode === "C" ? longTermLeft.amount : -longTermLeft.amount) - loansWithinOneYear;
    lines.push({
      ...longTermLeft,
      accountMainID: company("loans-due-within-one-year"),
      amount: Math.abs(loansWithinOneYear),
      debitCreditCode: loansWithinOneYear >= 0 ? "C" : "D",
      lineItemComment: "Loans due within one year",
      lineNumber: lineNum++,
      entryNumber: nextEntryNumber("journal"),
    });
    if (Math.abs(rest) < 0.005) lines.splice(lines.indexOf(longTermLeft), 1);
    else Object.assign(longTermLeft, { amount: Math.abs(rest), debitCreditCode: rest >= 0 ? "C" : "D" });
  }

  const journalsSheet = await openSheet(zip, JOURNALS_SHEET);
  if (journalsSheet) {
    const region = { sheet: JOURNALS_SHEET, sourceJournalID: "journal", columns: JOURNALS_COLUMNS };
    // A loan's year-end journals are worked out from the Loans register, so
    // with the register read back they are left for the book to rebuild.
    const rebuildsLoanJournals = (await loanRegisterFrom(set, product)).length > 0;
    const headings = journalHeadingRow(journalsSheet);
    for (let row = headings + 1; row <= headings + JOURNAL_ROWS; row++) {
      const at = (column) => readCellValue(journalsSheet.xml, `${column}${row}`, journalsSheet.sharedStrings);
      const named = at(JOURNALS_COLUMNS.account);
      if (named === null || named === "") continue;
      const account = accountOfJournalCell(named);
      if (account === undefined) throw new Error(`Journals row ${row} names "${named}", which is not a journal code`);
      if (rebuildsLoanJournals && String(at(JOURNALS_COLUMNS.reference) ?? "").startsWith(LOAN_JOURNAL_REFERENCE_PREFIX)) continue;
      const debit = Number(at(JOURNALS_COLUMNS.debit) || 0);
      const credit = Number(at(JOURNALS_COLUMNS.credit) || 0);
      const date = at(JOURNALS_COLUMNS.date);
      if (typeof date !== "number") throw new Error(`Journals row ${row} names account ${account} with no date`);
      const line = {
        sourceJournalID: "journal",
        postingDate: excelSerialToDate(date),
        accountMainID: account,
        debitCreditCode: debit - credit >= 0 ? "D" : "C",
        amount: Math.abs(debit - credit),
        documentType: "journal",
        taxCode: "OS",
        taxRate: 0,
        lineNumber: lineNum++,
        entryNumber: nextEntryNumber("journal"),
      };
      const reference = at(JOURNALS_COLUMNS.reference);
      if (reference !== null && reference !== "") line.documentReference = String(reference);
      const reason = at(JOURNALS_COLUMNS.reason);
      if (reason !== null && reason !== "") line.detailComment = String(reason);
      const reverseOn = at(JOURNALS_COLUMNS.reverseOn);
      if (typeof reverseOn === "number") line["diya-gl:reverseOn"] = excelSerialToDate(reverseOn);
      lines.push(line);
      if (extractionMap) extractionMap.recordLine(line, region, row, lines.length - 1, "Financialaccounts.xlsx");
    }
  }

  return lines;
}

/**
 * The 0-indexed calendar month a package's accounting period starts in.
 *
 * The multi-file month tabs are renamed for the package's year end, so their
 * order names the period. The single-file templates carry one fixed April-March
 * period and never rename their tabs.
 */
export async function extractPeriodStartMonth(set, product) {
  if (product === "bst" || product === "taxi") return CALENDAR_MONTHS.indexOf("Apr");

  const zip = await set.zip("Sales.xlsx");
  const first = monthSheetsInPeriodOrder(await buildSheetMap(zip))[0];
  if (!first) throw new Error("Sales.xlsx has no month tabs, so its accounting period is unknown");
  return CALENDAR_MONTHS.indexOf(first);
}

/**
 * The accounting period the exported postings cover, to the month: the start
 * month comes from the tab order and the year from the postings themselves:
 * the year that most of them are dated in, so that one posting with a wrong
 * year on it moves no other.
 * Opening balances are brought forward from before the period, so they take no
 * part in it. A package with no postings yet, a book just rolled forward,
 * takes the period its own sheet states, where one is given.
 * @param {number} startMonthIndex
 * @param {Array} lines
 * @param {{start: string, end: string}|null} [statedPeriod] - the period the package's own sheet states
 */
export function periodCovered(startMonthIndex, lines, statedPeriod = null) {
  const postings = lines.filter((line) => line.sourceJournalID !== "journal");
  if (postings.length === 0) {
    if (statedPeriod) return statedPeriod;
    throw new NoEntriesError();
  }

  const postingsOfYear = new Map();
  for (const line of postings) {
    const [year, month] = line.postingDate.split("-").map(Number);
    const yearPeriodStarts = month - 1 >= startMonthIndex ? year : year - 1;
    postingsOfYear.set(yearPeriodStarts, (postingsOfYear.get(yearPeriodStarts) || 0) + 1);
  }
  const [[startYear]] = [...postingsOfYear].sort(([yearA, countA], [yearB, countB]) => countB - countA || yearA - yearB);

  const isoDay = (d) => d.toISOString().slice(0, 10);
  return {
    start: isoDay(new Date(Date.UTC(startYear, startMonthIndex, 1))),
    end: isoDay(new Date(Date.UTC(startYear + 1, startMonthIndex, 0))),
  };
}

/**
 * Every transaction line a package carries, whichever product it is. The
 * single-file products read their one workbook; the multi-file ones read the
 * journals first, because the sales and purchases tabs fix the accounting
 * period the bank balances and the opening journal are dated by.
 * @param {Object} set - the package's workbooks
 * @param {"bst"|"taxi"|"se"|"ltd"} product
 * @param {Object} [extractionMap] - which sheet cell produced which line
 * @returns {Promise<Array>}
 */
export async function extractLines(set, product, extractionMap) {
  if (product === "bst" || product === "taxi") {
    const workbook = await set.bytes(singleWorkbookName(set));
    const lines = await (product === "taxi"
      ? extractTaxiTransactions(workbook, extractionMap)
      : extractBstTransactions(workbook, extractionMap));
    nameStatedAssetPurchases(lines, (await fixedAssetRegisterFrom(set, product)).bought);
    return lines;
  }

  const journalLines = await extractMultiFileTransactions(set, product, extractionMap);
  await nameLoanFees(journalLines, await loanRegisterFrom(set, product));
  const { held, bought } = await fixedAssetRegisterFrom(set, product);
  nameStatedAssetPurchases(journalLines, bought);
  nameAssetDisposals(journalLines, product === "se" ? held : [], bought);
  const period = periodCovered(await extractPeriodStartMonth(set, product), journalLines, await statedAccountingPeriod(set, product));
  return journalLines.concat(
    await extractBankTransactions(set, product, period, extractionMap),
    await extractPayrollTransactions(set, product, extractionMap),
    await extractJournalEntries(set, product, period, extractionMap),
  );
}

// The Purchases sheets have no column for the asset a capital purchase buys.
// What an asset's row says of it beyond its cost (its kind, its class, its
// pool, a private use share, a depreciation rate) reaches the loader through the
// purchase line's diya-gl:assetID, so the purchase dated the asset's
// acquiredDate for its cost is named, the earliest such purchase to each
// asset. The Schedule holds the cost net of VAT, the single-file sheets gross.
function nameStatedAssetPurchases(lines, fixedAssets) {
  const stated = fixedAssets.filter(
    (asset) =>
      asset.class ||
      asset.car ||
      asset.van ||
      asset.purposeBuiltTaxi ||
      asset.capitalAllowancePool === "special" ||
      asset.privateUseProportion > 0,
  );
  const costs = (line) => [line.amount, line.amount / (1 + (line.taxRate || 0)), line.amount - (line.taxAmount || 0)];
  for (const asset of stated) {
    const line = lines.find(
      (candidate) =>
        candidate.sourceJournalID === "purchases" &&
        candidate["diya-gl:assetID"] === undefined &&
        String(candidate.postingDate).slice(0, 10) === String(asset.acquiredDate).slice(0, 10) &&
        costs(candidate).some((cost) => Math.abs(cost - asset.cost) < 0.01),
    );
    if (line) line["diya-gl:assetID"] = asset.assetID;
  }
}

// The Sales sheet has no column for the asset a disposal sells. The register
// carries each sold asset's disposal date, and the Self Employed writer pairs
// an unnamed sale with the asset sold on its date, so a sale needs its asset
// named only where two assets were sold on the same day: such a sale on the
// disposals account is matched to the asset whose Schedule row carries its
// date and net proceeds, the earliest such sale to each asset. The sale of an
// asset bought in the same year is always named, because an unnamed one goes
// to an asset brought forward.
function nameAssetDisposals(lines, held, bought) {
  const isSold = (asset) => asset.disposedDate !== undefined && asset.disposalProceeds !== undefined;
  const sold = held.filter(isSold);
  const soldOn = new Map();
  for (const asset of sold) soldOn.set(asset.disposedDate, (soldOn.get(asset.disposedDate) || 0) + 1);
  const shared = [...sold.filter((asset) => soldOn.get(asset.disposedDate) > 1), ...bought.filter(isSold)];
  for (const line of lines) {
    if (line.sourceJournalID !== "sales" || LTD_SALES_CODE_MAP[line.accountMainID] !== "fs") continue;
    const vat = line.taxAmount ?? line.amount - line.amount / (1 + (line.taxRate || 0));
    const net = Math.round((line.amount - vat) * 100) / 100;
    const index = shared.findIndex(
      (asset) => asset.disposedDate === String(line.postingDate).slice(0, 10) && Math.abs(asset.disposalProceeds - net) < 0.005,
    );
    if (index < 0) continue;
    line["diya-gl:assetID"] = shared[index].assetID;
    shared.splice(index, 1);
  }
}

// The Purchases sheet has no column for the loan a fee pays, so an exempt
// purchase is matched to the register's loan whose arrangement fee it equals,
// the earliest such purchase to each loan.
async function nameLoanFees(lines, loans) {
  const unpaid = loans.filter((loan) => loan.arrangementFees > 0);
  for (const line of lines) {
    if (line.sourceJournalID !== "purchases" || line.taxCode !== "E") continue;
    const index = unpaid.findIndex((loan) => Math.abs(loan.arrangementFees - line.amount) < 0.005);
    if (index < 0) continue;
    line["diya-gl:loanID"] = unpaid[index].loanID;
    unpaid.splice(index, 1);
  }
}

/**
 * Extract business metadata from a populated xlsx.
 */
export async function extractMetadata(xlsxBuffer, product) {
  const zip = await JSZip.loadAsync(xlsxBuffer);
  const sheetMap = await buildSheetMap(zip);
  const sharedStrings = await loadSharedStrings(zip);

  const sheet = product === "ltd" ? "OpenAccounts" : "Business Details";
  const path = sheetMap.get(sheet);
  if (!path) return {};

  const xml = await zip.file(path).async("string");

  if (product === "ltd") {
    return {
      organizationIdentifier: readCellValue(xml, "E2", sharedStrings) || "",
      organizationDescription: "",
      companyNumber: readCellValue(xml, "E3", sharedStrings) || "",
    };
  }

  const entityCells = ENTITY_CELLS[product];
  return {
    organizationIdentifier: organizationIdentifierAt(xml, sharedStrings, product) || "",
    organizationDescription: readCellValue(xml, entityCells.organizationDescription, sharedStrings) || "",
  };
}

/**
 * Normalise a line for comparison (sort-stable fields only).
 */
export function normaliseLine(line) {
  return {
    sourceJournalID: line.sourceJournalID,
    postingDate: line.postingDate,
    accountMainID: String(line.accountMainID),
    amount: Math.round(line.amount * 100) / 100,
    detailComment: line.detailComment || "",
  };
}

// ============================================================================
// book.toml
// ============================================================================

// The company's own details, each read from the cell the writer puts it in.
// BST and Taxi keep the trade on their Business Details sheet; SE keeps only
// the name there and the address on the Payslips employer block; Ltd keeps
// everything on OpenAccounts, with the registered office in J3:J6 and the
// postcode in N6.
// The two Corporation Tax figures the company enters. app/products/ltd.js
// writes them from ADMIN_ASSOCIATED_COMPANIES_CELL and
// OPENACCOUNTS_FRANKED_INVESTMENT_INCOME_CELL; they are restated here rather
// than imported, because the writer imports this file.
const LTD_FRANKED_INVESTMENT_INCOME_CELL = "Q6";
const LTD_ASSOCIATED_COMPANIES_CELL = "P14";
const LTD_ACCOUNTS_FRAMEWORK_CELL = "F23";

// VitalTax column I, the same cells app/products/se.js writes from
// DISALLOWABLE_PERCENT_CELLS. Rows 44 and 49 are absent on purpose: business
// entertainment and depreciation are wholly disallowable and take no
// proportion of their own.
const SE_DISALLOWABLE_PERCENT_CELLS = {
  costOfGoods: "I36",
  paymentsToSubcontractors: "I37",
  wagesAndStaffCosts: "I38",
  carVanTravelExpenses: "I39",
  premisesRunningCosts: "I40",
  maintenanceCosts: "I41",
  adminCosts: "I42",
  advertisingCosts: "I43",
  interestOnBankOtherLoans: "I45",
  financeCharges: "I46",
  irrecoverableDebts: "I47",
  professionalFees: "I48",
  otherExpenses: "I50",
};

// The SA103F boxes the trader states by hand, the same cells app/products/
// se.js writes from ANNUAL_ALLOWANCE_CELLS and ANNUAL_ADJUSTMENT_CELLS, and
// the Business Details cell both returns read box 60 from.
const SE_ANNUAL_ALLOWANCE_CELLS = {
  zeroEmissionsGoodsVehicleAllowance: "D150",
  zeroEmissionsCarAllowance: "D152",
  electricChargePointAllowance: "O139",
};
const SE_ANNUAL_ADJUSTMENT_CELLS = {
  includedNonTaxableProfits: "D179",
  accountingAdjustment: "D210",
};
// The basis period record (SA103F boxes 68, 69 and 73.3), the four stated
// cells app/products/se.js writes from BASIS_PERIOD_CELLS, all on
// Business Details.
const SE_BASIS_PERIOD_CELLS = {
  overlapProfitBroughtForward: "D59",
  transitionProfitBroughtForward: "O59",
  transitionProfitAccelerationAmount: "O69",
  followingPeriodProfit: "D74",
};

// Fixedassets.xlsx!Schedule rows 115 to 119, the Structures and Buildings
// Allowance claims below the register (SA103F boxes 53 and 53.1); the same
// rows and columns app/products/se.js writes from SBA_CLAIM_ROWS and
// SBA_CLAIM_COLUMNS. E above nil is a claim; G = "F" puts it in the
// enhanced (Freeport or Investment Zone) array, otherwise the standard one.
const SCHEDULE_SBA_CLAIM_ROWS = [115, 116, 117, 118, 119];
const SCHEDULE_SBA_ENHANCED_MARKER = "F";
const SE_GOODS_FOR_OWN_USE_CELL = "O50";
// Business Details!D50, losses brought forward, the cell app/products/se.js
// writes from LOSSES_BROUGHT_FORWARD_CELL. The template holds 0 there, so
// only a loss above nil is a figure the book states.
const SE_LOSSES_BROUGHT_FORWARD_CELL = "D50";

const ENTITY_CELLS = {
  // 'SE Short'!C13 reads C8 back as box 1 and C22/F22 read C17 for box 2, so
  // those are the cells the form prints; O8 reads O5 for the UTR box. The
  // address and town have no cell of the form's own and stay in the book.
  bst: {
    file: null,
    sheet: "Business Details",
    organizationIdentifier: "C5",
    organizationDescription: "C8",
    organizationPostcode: "C17",
    taxRegistrationNumber: "O5",
  },
  taxi: {
    file: null,
    sheet: "Business Details",
    organizationIdentifier: "C5",
    organizationDescription: "C8",
    organizationPostcode: "C17",
    taxRegistrationNumber: "O5",
  },
  // The SA103F front page runs label then entry down column C: C5 the
  // taxpayer's name, C12 the business name (blank for a trade in the
  // taxpayer's own name), C17 the trade, C25 the first line of the business
  // address, C30 its postcode and O5 the taxpayer's reference.
  se: {
    file: "Financialaccounts.xlsx",
    sheet: "Business Details",
    organizationIdentifier: "C12",
    organizationDescription: "C17",
    organizationAddressLine: "C25",
    organizationPostcode: "C30",
    taxRegistrationNumber: "O5",
  },
  ltd: {
    "file": "Financialaccounts.xlsx",
    "sheet": "OpenAccounts",
    "organizationIdentifier": "E2",
    "diya-gl:companyNumber": "E3",
    "organizationTelephone": "E4",
    "organizationDescription": "E8",
    "organizationAddressLine": "J3",
    "organizationTown": "J4",
    "organizationPostcode": "N6",
    // O3 holds the CT603 tax reference, which the writer takes from the
    // book's taxRegistrationNumber. taxAuthorityIdentifier names the
    // authority itself and has no cell on any sheet.
    "taxRegistrationNumber": "O3",
  },
};

// "Business name - unless it is in your own name": a Self Employed workbook
// with box 1 blank trades under the name in C5.
const SE_TRADER_NAME_CELL = "C5";

// The taxpayer's reference has a second box on the sole trader sheets. A person
// who fills both splits it as they choose, so neither box is the reference.
const UTR_SECOND_BOX_CELL = "R5";

function organizationIdentifierAt(xml, sharedStrings, product) {
  const name = textAt(xml, ENTITY_CELLS[product].organizationIdentifier, sharedStrings);
  return name === undefined && product === "se" ? textAt(xml, SE_TRADER_NAME_CELL, sharedStrings) : name;
}

// The customer-facing invoice's letterhead, on Salesinvoice.xlsx's own
// Business Details sheet: A8 heads the telephone number and A11 the VAT
// registration number, each with its entry cell in column B. The VAT cell
// ships a placeholder the guides tell an unregistered business to overwrite
// with a single space, so it is read back only where the book's own rate
// cell says the business charges VAT.
const SALESINVOICE_ENTITY_CELLS = { organizationTelephone: "B8" };
const SALESINVOICE_VAT_NUMBER_CELL = "B11";

// The employer block the SE and Ltd Payslips workbook carries, which is where
// the address reaches those two products' sheets.
const PAYSLIPS_EMPLOYER_CELLS = {
  organizationIdentifier: "D5",
  organizationAddressLine: "D6",
  organizationTown: "D7",
  organizationPostcode: "D9",
};

// One employee per 26-row block on the Payslips Employee sheet: surname and
// forenames a row apart, the NI number beside them, then the pay frequency,
// the payroll id and the NI category fifteen to seventeen rows down.
const EMPLOYEE_BASE_ROWS = [13, 39, 65, 91, 117];
const EMPLOYEE_OFFSETS = { surname: 2, forenames: 3, niNumber: 2, payFrequency: 15, employeeID: 16, niCategory: 17 };

// Companysecretary.xlsx: the register of members runs a row each from row 3,
// the charges register from row 2, and the board minute is a single
// resolution in F2 and E4.
const MEMBER_ROWS = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19];
const MEMBER_COLUMNS = { name: "A", acquired: "C", nominalValue: "F", shares: "G", amountUnpaid: "H" };
const CHARGE_ROWS = [2, 3, 4, 5, 6];
const CHARGE_COLUMNS = { date: "A", description: "B", valuation: "C", holder: "D", terms: "E", boardMeeting: "F" };
const BOARD_MINUTE_CELLS = { boardMeetingDate: "F2", amount: "E4" };

// Directors&Secretary runs one officer a row from row 2: A the full name, C
// the date of appointment, D the capacity they were appointed in, F a
// resignation date. Shares come from the register of members, which is the
// same link the writer draws when it fills DirectorsInterests' registered
// date.
const DIRECTOR_SECRETARY_ROWS = [2, 3, 4, 5, 6, 7, 8];
const DIRECTOR_SECRETARY_COLUMNS = { name: "A", appointed: "C", capacity: "D", resigned: "F" };

// The OpenAccounts cells the Ltd opening balance sheet is entered in, as the
// book's openingBalances table rather than as the journal OA_JOURNAL_MAP
// turns them into.
const OPENING_ASSET_CLASS_COLUMNS = {
  landBuildings: { cost: "G", depreciation: "M" },
  plantMachinery: { cost: "H", depreciation: "N" },
  fixturesFittings: { cost: "I", depreciation: "O" },
  computerTechnology: { cost: "J", depreciation: "P" },
  motorVehicles: { cost: "K", depreciation: "Q" },
};
const OPENING_BANK_CELLS = {
  [company("current-account")]: "G18",
  [company("savings-account")]: "H18",
  [company("credit-card-account")]: "I18",
  [company("cash-account")]: "J18",
};
const OPENING_SCALAR_CELLS = {
  stock: "E15",
  tradeDebtors: "E16",
  prepaymentsAccruedIncome: "E17",
  doubtfulDebtsProvision: "E40",
  tradeCreditors: "E20",
  accrualsDeferredIncome: "E27",
  netWagesDue: "E21",
  wageDeductionsDue: "E22",
  dividendsDue: "E23",
  corporationTaxDue: "E24",
  longTermDebtors: "E28",
  directorsLoan: "E30",
  longTermCreditors: "E31",
  provisionsForLiabilities: "E36",
  deferredTax: "E38",
  shareCapitalNotPaid: "E39",
  shareCapital: "E33",
  retainedEarnings: "E34",
  capitalReserves: "E35",
  payeDue: "G26",
  vatDue: "H26",
  cisDue: "I26",
  intangibleAssetCost: "L13",
  intangibleAssetAmortisation: "R13",
};

// Where the stock figures are entered. Every cell named here is one the
// writer enters a book value in, so the export reads back what went in. The
// Ltd Stock sheet's D30 is the stock the sheet works out for itself from the
// year's materials, not a figure anyone enters, so reading it back would
// hand the next pass a number the book never stated.
export const STOCK_CELLS = {
  bst: { sheet: "PurchasesStock", openingValue: "D5", closingValue: "D30" },
  taxi: null,
  se: { sheet: "StockControl", openingValue: "AB6", closingValue: "AB30" },
  ltd: { sheet: "Stock", closingValue: "AB30", materialsPercent: "H4", closingSellingPrice: "AB32" },
};

// The book schema's own name for each product, which is not the short name
// the CLI and the directory layout use.
export const SCHEMA_PRODUCT_NAMES = { bst: "BasicSoleTrader", taxi: "TaxiDriver", se: "SelfEmployed", ltd: "Company" };

const PRODUCT_IDS_BY_SCHEMA_NAME = new Map(Object.entries(SCHEMA_PRODUCT_NAMES).map(([id, schemaName]) => [schemaName, id]));

/**
 * The short product id behind a book's own declared product name.
 * @param {string} schemaName
 * @returns {string|undefined} undefined for a name no product here carries
 */
export function productIdOf(schemaName) {
  return PRODUCT_IDS_BY_SCHEMA_NAME.get(schemaName);
}

async function openSheet(zip, sheetName) {
  const sheetMap = await buildSheetMap(zip);
  const path = sheetMap.get(sheetName);
  if (!path) return null;
  return { xml: await zip.file(path).async("string"), sharedStrings: await loadSharedStrings(zip) };
}

async function openWorkbook(set, fileName) {
  return set.has(fileName) ? set.zip(fileName) : null;
}

// The single-file products carry one workbook, whatever it is named.
function singleWorkbookName(set) {
  const [name] = set.names();
  if (!name) throw new Error("No xlsx workbook found in this package");
  return name;
}

// The letters spreadsheet columns run through, far enough right to reach the
// widest analysis block any of the four templates carries.
const COLUMN_LETTERS = [];
for (let first = 0; first <= 1; first++) {
  for (let second = 0; second < 26; second++) {
    COLUMN_LETTERS.push((first === 0 ? "" : "A") + String.fromCharCode(65 + second));
  }
}

/**
 * The analysis column each expense or income code letter is totalled in, and
 * the name that column carries. Row 4 of a month tab holds one code letter
 * per analysis column and rows 2 and 3 hold that column's heading, so the
 * sheet names its own categories and nothing has to be assumed about them.
 * @returns {Object} { code letter in lower case -> { column, heading } }
 */
export function analysisHeadings(xml, sharedStrings) {
  const headings = {};
  for (const column of COLUMN_LETTERS) {
    const code = readCellValue(xml, `${column}4`, sharedStrings);
    if (typeof code !== "string" || !/^[A-Za-z]{1,2}$/.test(code.trim())) continue;
    // Row 3 also holds the month's figure under some headings (the BST
    // Purchases tab totals the mileage claim in P3), and a figure names nothing.
    const subHeading = readCellValue(xml, `${column}3`, sharedStrings);
    const heading =
      (typeof subHeading === "string" ? textAt(xml, `${column}3`, sharedStrings) : undefined) || textAt(xml, `${column}2`, sharedStrings);
    if (heading) headings[code.trim().toLowerCase()] = { column, heading: heading.replace(/\s+/g, " ") };
  }
  return headings;
}

// A bank account's own name, from the workbook it is kept in.
const BANK_ACCOUNT_NAMES = {
  [company("current-account")]: "Current account",
  [company("savings-account")]: "Savings account",
  [company("cash-account")]: "Cash account",
  [company("credit-card-account")]: "Credit card account",
};

// Where a book declares an account that only the posting rules add, such as
// bank interest paid, when a journal names it.
const TABLE_OF_CLASS = { income: "sales", expense: "purchases" };

function chartOfAccounts(lines, salesHeadings, purchaseHeadings, product, namedChart) {
  const entityInformation = { "diya-gl:product": SCHEMA_PRODUCT_NAMES[product] };
  const chart = chartOfBook(
    { entityInformation, accounts: { sales: {}, purchases: Object.fromEntries(lines.map((line) => [String(line.accountMainID), {}])) } },
    { named: namedChart },
  );
  const salesCodes = SALES_CODE_MAP;
  const purchaseCodes =
    product === "ltd"
      ? LTD_PURCHASE_CODE_MAP
      : product === "se"
        ? SE_PURCHASE_CODE_MAP
        : product === "taxi"
          ? TAXI_PURCHASE_CODE_MAP
          : bstPurchaseCodeMapOn(chart);

  const accounts = {};
  const declare = (section, code, account) => {
    if (!accounts[section]) accounts[section] = {};
    accounts[section][code] = account;
  };

  const classes = accountClasses(product);
  for (const code of new Set(lines.map((line) => String(line.accountMainID)))) {
    const section = classes.get(code)?.chartTable ?? TABLE_OF_CLASS[classes.get(code)?.accountClass];
    if (!section) throw new Error(`Account ${code} has no chart table on the ${product} chart`);
    const analysis =
      section === "sales" ? salesHeadings[salesCodes[code]] : section === "purchases" ? purchaseHeadings[purchaseCodes[code]] : null;
    const name =
      analysis?.heading ??
      (section === "bank" ? BANK_ACCOUNT_NAMES[code] : OA_JOURNAL_MAP.find((mapping) => mapping.accountMainID === code)?.comment);
    // The schema requires a description on every account. A sheet that names
    // no analysis column for a code (the Basic Sole Trader Sales tab keeps
    // every sale in one column) leaves the name the product's own chart gives
    // the code, and the code where that chart has no such account.
    const standardName = NEW_BOOK_CHARTS[chart]?.[section]?.[code]?.accountMainDescription ?? POSTING_ACCOUNTS[code];
    const account = { accountMainDescription: name || standardName || `Account ${code}` };
    // A code in the bank range is a bank account because the package keeps a
    // bank workbook for it, which is the same fact that put it in this
    // section.
    if (section === "bank") account.accountType = "bank";
    // The column the sheet totals this account in, which is what makes the
    // account's own place on the transaction sheet part of the book.
    if (analysis) account["diya-gl:column"] = analysis.column;
    declare(section, code, account);
  }

  // The transaction sheets name their own categories whether or not the year
  // put a row in one: a month tab's row 4 holds a code letter per analysis
  // column and rows 2 and 3 its heading. An account with no transaction is
  // still an account the package carries, so the chart takes it from the
  // column that stands for it. Several accounts share one code letter on the
  // BST, SE and Ltd charts, and a column headed with a shared letter says
  // nothing about which of them it stands for, so only a letter one account
  // owns is declared this way.
  for (const [section, codeMap, headings] of [
    ["sales", salesCodes, salesHeadings],
    ["purchases", purchaseCodes, purchaseHeadings],
  ]) {
    const soleAccountForLetter = new Map();
    for (const [code, letter] of Object.entries(codeMap)) {
      if (!isOnChart(chart, code)) continue;
      soleAccountForLetter.set(letter, soleAccountForLetter.has(letter) ? undefined : String(code));
    }
    for (const [letter, analysis] of Object.entries(headings)) {
      const code = soleAccountForLetter.get(letter);
      if (!code || accounts[section]?.[code]) continue;
      declare(section, code, { "accountMainDescription": analysis.heading || `Account ${code}`, "diya-gl:column": analysis.column });
    }
  }

  // The chart that the workbook names is the book's, so a year with lines only
  // on accounts of both charts declares the accounts that its own chart alone has.
  if (namedChart && chartOfBook({ entityInformation, accounts }) !== namedChart) {
    for (const section of ["sales", "purchases"]) {
      for (const [code, { accountMainDescription }] of Object.entries(NEW_BOOK_CHARTS[namedChart][section])) {
        if (isOnChart("bst", code)) continue;
        const column = section === "purchases" ? purchaseHeadings[purchaseCodes[code]]?.column : undefined;
        declare(section, code, { accountMainDescription, ...(column && { "diya-gl:column": column }) });
      }
    }
  }

  return accounts;
}

// ============================================================================
// Tax rate tables -- reconstruction by provenance
// ============================================================================
//
// A package's tax rates and thresholds live on its Admin sheet mostly as
// formula inputs and intermediate cells, not as a set of labelled figures an
// exporter can read straight back into the book schema's tax.* shape -- the
// four products lay income tax and NI bands out at different rows, and Ltd's
// corporation tax cells carry whole-number percentages with no schema field
// of their own. Every one of those figures came from the same place: one
// app/data/<year>.toml the generator applied wholesale. So rather than
// reverse-engineer each Admin layout, the export goes back to that same
// source, keyed by whichever year the package's own Admin sheet says it was
// generated from.

// Resolved on the first read rather than on import, so loading this module
// costs nothing outside Node. A bundle reaches it only through
// taxTablesForPackage() without pre-parsed rate data, and then it fails on the
// file read rather than at import time.
function taxDataDir() {
  return resolvePath(directoryOf(fileURLToPath(import.meta.url)), "..", "data");
}

// Where BST, Taxi and SE print the tax year the generator built them for.
const ADMIN_TAX_YEAR_LABEL_CELL = "B23";

/**
 * The app/data/*.toml file name a package's own Admin sheet declares itself
 * generated from.
 *
 * BST, Taxi and SE carry the tax_year label the generator wrote as literal
 * text (buildCellEdits/buildTaxiCellEdits/buildSeCellEdits in generator.js,
 * stringEdits.B23 = ty.label, e.g. "2024-25"), which names an
 * app/data/se-YYYY-YYYY.toml file directly.
 *
 * Ltd writes no such label -- its stringEdits is empty -- so its declared
 * year is derived from Admin!F21, the one year-end date the generator always
 * sets (buildLtdCellEdits in generator.js). The rule -- a year end in
 * January to March names the financial year that started the calendar year
 * before, any other month names the financial year starting that same
 * calendar year -- is the one the generate-ltd.yml reconciliation matrix
 * itself uses to pick a --years value for a given --year-end (its FYSTART
 * shell arithmetic), so this reproduces the same choice rather than the UK
 * corporation tax financial-year-of-the-period-start rule Admin!K6 computes.
 * The two agree only for a March year end (the template's native case) --
 * K6 answers a different question (which FY(s) a period spanning two of
 * them apportions its profit across) and disagrees with FYSTART for every
 * other year-end month, so it is not a usable proxy here.
 *
 * @param {string} adminXml - the package's Admin sheet
 * @param {Object} adminSharedStrings
 * @param {string} product - bst, taxi, se or ltd
 * @returns {string|undefined} a file name under app/data/, or undefined if the sheet names no year
 */
export function packageTaxDataFile(adminXml, adminSharedStrings, product) {
  if (product === "ltd") {
    const yearEndSerial = numberAt(adminXml, "F21", adminSharedStrings);
    if (yearEndSerial === undefined) return undefined;
    const [year, month] = excelSerialToDate(yearEndSerial).split("-").map(Number);
    const financialYearStart = month <= 3 ? year - 1 : year;
    return `ltd-${financialYearStart}.toml`;
  }
  const label = textAt(adminXml, ADMIN_TAX_YEAR_LABEL_CELL, adminSharedStrings);
  const startYear = label ? Number(label.split("-")[0]) : NaN;
  return Number.isFinite(startYear) ? `se-${startYear}-${startYear + 1}.toml` : undefined;
}

// Every dotted tax.* path the schema declares that an app/data/<year>.toml
// also carries, and the arithmetic each one takes to get there. A field the
// toml has no equivalent for stays absent rather than guessed:
//
// - tax.vat.reducedRate and tax.corporationTax.associatedCompanies: no
//   app/data/*.toml field carries these at all.
// - tax.capitalAllowances.annualInvestmentAllowance: the toml's own
//   `annual_investment_allowance` is the *relief scale* HMRC allows (1.00 =
//   100% relief up to the cap), not the schema's absolute cap in pounds --
//   the cap figure itself has no home in this file, so this field is left
//   unmapped rather than assumed to be today's £1,000,000.
// - Class 1 employee NI (main/upper rate, primary threshold, UEL): no
//   app/data/*.toml carries the employee side, only Ltd's employer_ni block.
// - tax.capitalAllowances.specialRateWDA: only for a product whose schedule
//   keeps a special rate pool (SPECIAL_RATE_POOL_PRODUCTS below).
// - tax.vat.*: only for a product whose sheets carry a VAT rate cell of
//   their own (VAT_RATE_CELLS). BST and Taxi have none -- their book's own
//   entityInformation.diya-gl:vatRegistered stays absent for the same
//   reason -- so restating the year file's VAT rates on their books would
//   carry a rate the package never entered.
// The products whose fixed asset schedule claims a special rate: Ltd's
// two-pool Schedule, the Self Employed Schedule's AC column at Admin!G6, and
// the Taxi Driver car rows marked S, at Admin!G6. The BST sheets keep one
// pool at one rate, so the year file's special rate is not a rate its
// package entered.
const SPECIAL_RATE_POOL_PRODUCTS = new Set(["se", "ltd", "taxi"]);

function taxTablesFromRateData(raw, { includeVat = true, includeSpecialRate = true } = {}) {
  const tax = {};
  const set = (table, field, value) => {
    if (value === undefined) return;
    if (!tax[table]) tax[table] = {};
    tax[table][field] = value;
  };

  const it = raw.income_tax;
  if (it) {
    set("incomeTax", "personalAllowance", it.personal_allowance);
    set("incomeTax", "personalAllowanceTaperThreshold", it.personal_allowance_taper_threshold);
    set("incomeTax", "basicRate", it.basic_rate);
    set("incomeTax", "basicRateLimit", it.basic_band_end);
    set("incomeTax", "higherRate", it.higher_rate);
    // The book's higherRateThreshold is the gross-income point the higher
    // rate starts at -- personal allowance plus the basic band -- not the
    // toml's own band-end, which the additional rate threshold matches
    // instead (both already stated as absolute income, not profit net of
    // the personal allowance).
    if (it.personal_allowance !== undefined && it.basic_band_end !== undefined) {
      set("incomeTax", "higherRateThreshold", it.personal_allowance + it.basic_band_end);
    }
    set("incomeTax", "additionalRate", it.additional_rate);
    set("incomeTax", "additionalRateThreshold", it.higher_band_end);
  }

  const ni = raw.national_insurance;
  if (ni) {
    set("nationalInsurance", "class2WeeklyRate", ni.class2_weekly_rate);
    set("nationalInsurance", "class2SmallProfitsThreshold", ni.class2_small_profits_threshold);
    set("nationalInsurance", "class4MainRate", ni.class4_lower_rate);
    set("nationalInsurance", "class4UpperRate", ni.class4_upper_rate);
    set("nationalInsurance", "class4LowerProfits", ni.class4_lower_limit);
    set("nationalInsurance", "class4UpperProfits", ni.class4_upper_limit);
  }
  // Ltd's own payroll is staff, not the company, so it carries no
  // self-employed Class 2/4 data -- employer_ni fills the same
  // nationalInsurance table with the employer side instead.
  const eni = raw.employer_ni;
  if (eni) {
    set("nationalInsurance", "class1EmployerRate", eni.rate);
    set("nationalInsurance", "class1EmployerSecondaryThreshold", eni.secondary_threshold);
    set("nationalInsurance", "employmentAllowance", eni.employment_allowance);
  }

  const vat = raw.vat;
  if (vat && includeVat) {
    set("vat", "standardRate", vat.standard_rate);
    set("vat", "registrationThreshold", vat.registration_threshold);
  }

  const ct = raw.corporation_tax;
  if (ct) {
    set("corporationTax", "smallProfitsRate", ct.small_profits_rate);
    set("corporationTax", "smallProfitsLimit", ct.small_profits_limit);
    set("corporationTax", "mainRate", ct.main_rate);
    set("corporationTax", "mainRateThreshold", ct.main_rate_limit);
  }

  const ca = raw.capital_allowances;
  if (ca) {
    set("capitalAllowances", "mainRateWDA", ca.writing_down_allowance_main ?? ca.writing_down_allowance);
    if (includeSpecialRate) set("capitalAllowances", "specialRateWDA", ca.writing_down_allowance_special);
    set("capitalAllowances", "firstYearAllowanceRate", ca.full_expensing_rate);
  }

  const mil = raw.mileage;
  if (mil) {
    set("mileage", "carFirst10000", mil.higher_rate_pence);
    set("mileage", "carOver10000", mil.lower_rate_pence);
  }

  const div = raw.dividend_tax;
  if (div) {
    set("dividends", "allowance", div.allowance);
    set("dividends", "basicRate", div.basic_rate);
    set("dividends", "higherRate", div.higher_rate);
    set("dividends", "additionalRate", div.additional_rate);
  }

  return tax;
}

// One app/data/<year>.toml as text, or null where app/data has no such file.
// This is the Node reader; a browser has no file system, so extractBook takes
// a reader of its own and the books page hands one backed by the resource
// loader it reads every other app/ file through.
function rateDataFileText(fileName) {
  const filePath = resolvePath(taxDataDir(), fileName);
  return fileExists(filePath) ? readSchemaFile(filePath, "utf8") : null;
}

/**
 * The book's tax.* tables for a package, reconstructed from the same
 * app/data/<year>.toml the generator drew its rates from. Returns an empty
 * object where the package names no year, or names one the reader has no
 * file for.
 * @param {string} adminXml - the package's Admin sheet
 * @param {Object} adminSharedStrings
 * @param {string} product - bst, taxi, se or ltd
 * @param {Function} [readRateData] - (fileName) => the file's text, or null where it has none
 * @returns {Promise<Object>}
 */
export async function taxTablesForPackage(adminXml, adminSharedStrings, product, readRateData = rateDataFileText) {
  const fileName = packageTaxDataFile(adminXml, adminSharedStrings, product);
  if (!fileName) return {};
  const text = await readRateData(fileName);
  if (text === null) return {};
  return taxTablesForProduct(parseTOML(text), product);
}

/**
 * A book's tax.* tables for one product, from one parsed app/data/<year>.toml:
 * the same tables an extracted package of that product and year carries.
 * @param {Object} rateData - a parsed app/data/<year>.toml
 * @param {string} product - bst, taxi, se or ltd
 * @returns {Object}
 */
export function taxTablesForProduct(rateData, product) {
  return taxTablesFromRateData(rateData, {
    includeVat: Boolean(VAT_RATE_CELLS[product]),
    includeSpecialRate: SPECIAL_RATE_POOL_PRODUCTS.has(product),
  });
}

function numberAt(xml, cellRef, sharedStrings) {
  const value = readCellValue(xml, cellRef, sharedStrings);
  return typeof value === "number" ? value : undefined;
}

function dateAt(xml, cellRef, sharedStrings) {
  const value = readCellValue(xml, cellRef, sharedStrings);
  return typeof value === "number" && value > 1 ? excelSerialToDate(value) : undefined;
}

// The SE package's own accounting period, read straight off the printed
// boxes 8 and 9 (Business Details!N27, N32) rather than guessed from the
// journal's posting dates: periodCovered()'s guess is always the twelve
// whole months the package's own tab grid runs, which is right for every
// other product but wrong for a book whose true accounting date sits
// outside 31 March to 5 April.
async function seAccountingPeriodFromSheet(set) {
  const hubZip = await openWorkbook(set, "Financialaccounts.xlsx");
  if (!hubZip) return null;
  const sheet = await openSheet(hubZip, "Business Details");
  if (!sheet) return null;
  const start = dateAt(sheet.xml, "N27", sheet.sharedStrings);
  const end = dateAt(sheet.xml, "N32", sheet.sharedStrings);
  if (!start || !end) return null;
  return { start, end };
}

// The Company package's own accounting period: the year end the generator
// writes on Admin!F21, and the day after the same date a year earlier.
async function ltdAccountingPeriodFromSheet(set) {
  const hubZip = await openWorkbook(set, "Financialaccounts.xlsx");
  const admin = hubZip && (await openSheet(hubZip, "Admin"));
  const serial = admin ? numberAt(admin.xml, "F21", admin.sharedStrings) : undefined;
  if (serial === undefined) return null;
  const end = excelSerialToDate(serial);
  const [year, month, day] = end.split("-").map(Number);
  const start = new Date(Date.UTC(year - 1, month - 1, day + 1)).toISOString().slice(0, 10);
  return { start, end };
}

// The period a multi-file package's own sheet states, for a package with no
// sales or purchases to take it from.
async function statedAccountingPeriod(set, product) {
  if (product === "se") return seAccountingPeriodFromSheet(set);
  if (product === "ltd") return ltdAccountingPeriodFromSheet(set);
  return null;
}

// The Taxi package's own accounting period. Its end is the box "Date your
// books or accounts are made up to" (Business Details!N25, a formula on
// Admin!B17, the 5 April the writer sets for the package's tax year); the
// period opens the day after the same date a year earlier. periodCovered()'s
// guess would run the period 1 April to 31 March instead.
const TAXI_PERIOD_END_CELL = { sheet: "Business Details", cell: "N25" };

async function taxiAccountingPeriodFromSheet(set) {
  const workbookName = singleWorkbookName(set);
  const sheet = await openSheet(await openWorkbook(set, workbookName), TAXI_PERIOD_END_CELL.sheet);
  const end = sheet ? dateAt(sheet.xml, TAXI_PERIOD_END_CELL.cell, sheet.sharedStrings) : undefined;
  if (!end) {
    throw new Error(
      `${workbookName}: no date in ${TAXI_PERIOD_END_CELL.sheet}!${TAXI_PERIOD_END_CELL.cell}, the date the accounts are made up to`,
    );
  }
  const [year, month, day] = end.split("-").map(Number);
  const start = new Date(Date.UTC(year - 1, month - 1, day + 1)).toISOString().slice(0, 10);
  return { start, end };
}

function assign(target, key, value) {
  if (value !== undefined && value !== "" && value !== 0) target[key] = value;
}

// The previous year's profit and loss account a package holds on
// OpenAccounts (E43 to E84), as the book's diya-gl:priorYear, ending the day
// before the package's period starts. A package states no source for it, so
// the book calls it entered.
async function priorYearFrom(hubZip, periodStart) {
  const sheet = await openSheet(hubZip, "OpenAccounts");
  if (!sheet) return undefined;
  const { xml, sharedStrings } = sheet;
  const profitAndLoss = {};
  for (const [key, row] of Object.entries(PRIOR_YEAR_PROFIT_AND_LOSS_ROWS)) {
    const value = numberAt(xml, `E${row}`, sharedStrings);
    if (value !== undefined) profitAndLoss[key] = value;
  }
  if (Object.keys(profitAndLoss).length === 0) return undefined;
  const [year, month, day] = String(periodStart).slice(0, 10).split("-").map(Number);
  return {
    periodStart: new Date(Date.UTC(year - 1, month - 1, day)).toISOString().slice(0, 10),
    periodEnd: new Date(Date.UTC(year, month - 1, day - 1)).toISOString().slice(0, 10),
    source: "entered",
    profitAndLoss,
  };
}

async function openingBalancesFrom(hubZip, leaseOpening = 0) {
  const sheet = await openSheet(hubZip, "OpenAccounts");
  if (!sheet) return undefined;
  const { xml, sharedStrings } = sheet;
  const balances = {};

  const cost = {};
  const depreciation = {};
  for (const [assetClass, columns] of Object.entries(OPENING_ASSET_CLASS_COLUMNS)) {
    assign(cost, assetClass, numberAt(xml, `${columns.cost}13`, sharedStrings));
    assign(depreciation, assetClass, numberAt(xml, `${columns.depreciation}13`, sharedStrings));
  }
  if (Object.keys(cost).length > 0) balances.fixedAssetCost = cost;
  if (Object.keys(depreciation).length > 0) balances.fixedAssetDepreciation = depreciation;

  const bankAccounts = {};
  for (const [code, cell] of Object.entries(OPENING_BANK_CELLS)) assign(bankAccounts, code, numberAt(xml, cell, sharedStrings));
  if (Object.keys(bankAccounts).length > 0) balances.bankAccounts = bankAccounts;

  for (const [field, cell] of Object.entries(OPENING_SCALAR_CELLS)) assign(balances, field, numberAt(xml, cell, sharedStrings));
  if (leaseOpening > 0) {
    balances.financeLeaseLiabilities = leaseOpening;
    const rest = (balances.longTermCreditors || 0) - leaseOpening;
    if (Math.abs(rest) < 0.005) delete balances.longTermCreditors;
    else balances.longTermCreditors = rest;
  }
  const loansWithinOneYear = numberAt(xml, OPENING_LOANS_WITHIN_ONE_YEAR_CELL, sharedStrings);
  if (loansWithinOneYear !== undefined && Math.abs(loansWithinOneYear) >= 0.005) {
    balances.loansDueWithinOneYear = loansWithinOneYear;
    const rest = (balances.longTermCreditors || 0) - loansWithinOneYear;
    if (Math.abs(rest) < 0.005) delete balances.longTermCreditors;
    else balances.longTermCreditors = rest;
  }

  return Object.keys(balances).length > 0 ? balances : undefined;
}

// A payslip's own reference embeds the employee's diya-gl id before the pay
// month ("PAY-EMP003-2025-04", "PAY-CS-DIR-1-2026-04"), keyed by the name on
// the same row -- the Employee
// sheet's own "Payroll number" cell is a position in the payroll, not that
// id, so it stands in only where no payroll line names the employee.
function employeeIdsByName(payrollLines) {
  const ids = new Map();
  for (const line of payrollLines || []) {
    const match = /^PAY-(.+)-\d{4}-\d{2}$/.exec(line.documentReference || "");
    if (match) ids.set(line.detailComment, match[1]);
  }
  return ids;
}

/**
 * The tax code each employee's payslip rows carry, keyed by the name beside
 * it. The code is a standing fact the book states once, so the first month
 * an employee's row states one settles it.
 * @param {Object} payslipsZip
 * @returns {Promise<Map<string, string>>}
 */
async function taxCodesByEmployeeName(payslipsZip) {
  const sheetMap = await buildSheetMap(payslipsZip);
  const sharedStrings = await loadSharedStrings(payslipsZip);
  const codes = new Map();
  for (const [monthIndex, sheetName] of monthSheetsInPeriodOrder(sheetMap).entries()) {
    const xml = await payslipsZip.file(sheetMap.get(sheetName)).async("string");
    for (const row of payslipsMonthEntryRows(monthIndex)) {
      const name = textAt(xml, `${PAYSLIPS_ENTRY_COLUMNS.name}${row}`, sharedStrings);
      if (!name || codes.has(name)) continue;
      const taxCode = textAt(xml, `${PAYSLIPS_ENTRY_COLUMNS.taxCode}${row}`, sharedStrings);
      if (taxCode) codes.set(name, taxCode);
    }
  }
  return codes;
}

async function employeesFrom(payslipsZip, payrollLines) {
  const sheet = await openSheet(payslipsZip, "Employee");
  if (!sheet) return [];
  const { xml, sharedStrings } = sheet;
  const idsByName = employeeIdsByName(payrollLines);
  const taxCodes = await taxCodesByEmployeeName(payslipsZip);
  const employees = [];
  for (const base of EMPLOYEE_BASE_ROWS) {
    const surname = textAt(xml, `D${base + EMPLOYEE_OFFSETS.surname}`, sharedStrings);
    const forenames = textAt(xml, `D${base + EMPLOYEE_OFFSETS.forenames}`, sharedStrings);
    if (!surname && !forenames) continue;
    const name = [forenames, surname].filter(Boolean).join(" ");
    const payrollNumber = textAt(xml, `D${base + EMPLOYEE_OFFSETS.employeeID}`, sharedStrings);
    const frequency = textAt(xml, `D${base + EMPLOYEE_OFFSETS.payFrequency}`, sharedStrings);
    const category = textAt(xml, `D${base + EMPLOYEE_OFFSETS.niCategory}`, sharedStrings);
    const employee = {
      employeeID: idsByName.get(name) || payrollNumber || String(employees.length + 1),
      name,
      // The sheet keeps the pay a payslip states month by month, not a
      // standing annual figure, so the book's declared per-period gross pay
      // is filled in by the caller from the first month the payroll journal
      // carries it.
      grossPay: 0,
      payFrequency: frequency === "W" ? "weekly" : "monthly",
      // The schema requires a tax code on every employee, so a payslip block
      // that states none leaves the placeholder space the template ships.
      taxCode: taxCodes.get(name) || "",
      isDirector: category === "D",
    };
    assign(employee, "startDate", dateAt(xml, `D${base + PAYSLIPS_EMPLOYEE_START_DATE_OFFSET}`, sharedStrings));
    assign(employee, "leavingDate", dateAt(xml, `D${base + PAYSLIPS_EMPLOYEE_LEAVING_DATE_OFFSET}`, sharedStrings));
    // The sheet's own director flag and NI category share one cell: when the
    // writer marks a director it enters "D" there instead of the category
    // letter, so a director's real NI category is not on the sheet to read
    // back.
    assign(employee, "niCategory", category === "D" ? undefined : category);
    assign(employee, "nationalInsuranceNumber", textAt(xml, `M${base + EMPLOYEE_OFFSETS.niNumber}`, sharedStrings) || undefined);
    employees.push(employee);
  }
  return employees;
}

// The employee fields a Company package's Employee block has no cell for. The
// block (rows 13 to 38 for the first employee) takes a surname (D15),
// forenames (D16), a start date (D24), a leaving date (D26), a pay frequency
// (D28), a payroll number (D29) and one cell (D30) that holds either "D" for
// a director or the NI category letter.
const EMPLOYEE_FIELDS_WITH_NO_CELL = [
  "dateOfBirth",
  "gender",
  "address",
  "studentLoanPlan",
  "postgraduateLoan",
  "pension",
  "directorNIMethod",
  "directorAppointed",
  "hoursBand",
  "irregularPayment",
  "starterDeclaration",
];

// Where a Company account's name comes from when the package is read: the
// template's caption over the analysis column the account is totalled in,
// the bank workbook that keeps it, or the opening balance sheet cell it opens
// from. None of them is a cell the writer puts the book's own name in.
function accountNameSource(table, code, account) {
  const column = account["diya-gl:column"];
  if (column && (table === "sales" || table === "purchases")) {
    const file = table === "sales" ? "Sales.xlsx" : "Purchases.xlsx";
    return `${file} heads column ${column} of every month tab "${account.accountMainDescription}", the template's own caption`;
  }
  const bank = BANK_FILES.ltd.find((entry) => entry.accountID === code);
  if (bank) return `The account is named after the workbook that keeps it, ${bank.file}`;
  const opening = OA_JOURNAL_MAP.find((mapping) => mapping.accountMainID === code);
  if (opening) return `The account is named after the opening balance sheet cell it opens from, OpenAccounts!${opening.cell}`;
  return "No sheet names the account";
}

const NOT_CARRIED_INVENTORY_PRODUCT = "ltd";

// The package-wide declarations of roundtrip-unrepresentable.json for a
// Company package, as report entries: each book path it names, each line
// field (lines[] for every journal, lines[<block>] for one block) and each
// kind of line held outside the journals the reader opens.
function inventoryEntries() {
  const entries = [];
  const forLtd = (entry) => (entry.products || []).includes(NOT_CARRIED_INVENTORY_PRODUCT);
  for (const entry of unrepresentable.bookFields) if (forLtd(entry)) entries.push({ path: entry.path, reason: entry.reason });
  for (const entry of unrepresentable.fields) {
    if (forLtd(entry)) entries.push({ path: `lines[].${entry.field}`, reason: entry.reason });
    for (const scope of entry.blocks || []) {
      if (scope.product === NOT_CARRIED_INVENTORY_PRODUCT)
        entries.push({ path: `lines[${scope.block}].${entry.field}`, reason: entry.reason });
    }
  }
  for (const entry of unrepresentable.lines) if (forLtd(entry)) entries.push({ path: `lines[${entry.block}]`, reason: entry.reason });
  return entries;
}

/**
 * What a Company package read back does not carry of the book it was written
 * from, each as {path, reason}. A path is a book path with "*" for any key
 * and "[]" for any array index; on lines, "[]" is every journal and
 * "[bank]" one journal or block. The reader fills nothing in for any of
 * them: the field is absent, or holds what the sheet itself says (a column's
 * template caption), and the reason names the cell.
 * @param {Object} set - the package's workbooks
 * @param {Object} book - the book extractBook read from it
 * @param {Array<{account: string, name: ?string}>} trialBalanceAccounts - the read book's trial balance rows
 * @returns {Promise<Array<{path: string, reason: string}>>}
 */
export async function ltdNotCarried(set, book, trialBalanceAccounts = []) {
  const entries = inventoryEntries();

  // An account the lines post to through the posting rules (the CIS a
  // purchase withholds, the net wages a payslip owes) has no line, column or
  // opening cell of its own, so the reader declares no account for it and
  // the trial balance row has no name.
  const classes = accountClasses("ltd");
  for (const { account, name } of trialBalanceAccounts) {
    if (name) continue;
    const table = classes.get(account)?.chartTable;
    if (!table) continue;
    entries.push({
      path: `accounts.${table}.${account}.accountMainDescription`,
      reason: `Account ${account} takes only the postings other lines make through the posting rules; no line, analysis column or opening balance sheet cell is its own, so no sheet names it.`,
    });
  }

  for (const [table, accounts] of Object.entries(book.accounts || {})) {
    for (const [code, account] of Object.entries(accounts)) {
      entries.push({
        path: `accounts.${table}.${code}.accountMainDescription`,
        reason: `${accountNameSource(table, code, account)}; no cell takes the book's own name for account ${code}.`,
      });
    }
  }

  for (const field of EMPLOYEE_FIELDS_WITH_NO_CELL) {
    entries.push({ path: `employees[].${field}`, reason: `The Payslips Employee block has no cell for ${field}.` });
  }

  const payslipsZip = await openWorkbook(set, "Payslips.xlsx");
  const employeeSheet = payslipsZip ? await openSheet(payslipsZip, "Employee") : null;
  const taxYearStart = employeeSheet ? dateAt(employeeSheet.xml, "M9", employeeSheet.sharedStrings) : undefined;
  const startedEarlier = (book.employees || []).filter((employee) => taxYearStart && employee.startDate === taxYearStart);
  if (startedEarlier.length > 0) {
    entries.push({
      path: "employees[].startDate",
      reason:
        `The Employee block's start date (D24 on the first block) holds the tax year's first day, ${taxYearStart} (Employee!M9), ` +
        `for an employee who joined before it, so the day ${startedEarlier.map((employee) => employee.name).join(" and ")} joined is not on the sheet.`,
    });
  }

  for (const field of ["taxCode", "taxRate"]) {
    entries.push({
      path: `lines[bank].${field}`,
      reason:
        "The bank, savings, cash and credit card books total each receipt and payment into an analysis column with no VAT column beside it.",
    });
  }

  return entries;
}

async function registersFrom(companySecretaryZip) {
  const registers = {};

  const memberSheet = await openSheet(companySecretaryZip, "RegisterofMembers");
  if (memberSheet) {
    const { xml, sharedStrings } = memberSheet;
    const members = [];
    for (const row of MEMBER_ROWS) {
      const name = textAt(xml, `${MEMBER_COLUMNS.name}${row}`, sharedStrings);
      const shares = numberAt(xml, `${MEMBER_COLUMNS.shares}${row}`, sharedStrings);
      if (!name || !shares) continue;
      const nominalValue = numberAt(xml, `${MEMBER_COLUMNS.nominalValue}${row}`, sharedStrings);
      if (nominalValue === undefined)
        throw new Error(`RegisterofMembers ${MEMBER_COLUMNS.nominalValue}${row}: member "${name}" holds shares with no nominal value`);
      const member = { memberID: `M${members.length + 1}`, name, shares, nominalValue };
      assign(member, "acquiredDate", dateAt(xml, `${MEMBER_COLUMNS.acquired}${row}`, sharedStrings));
      const amountUnpaid = numberAt(xml, `${MEMBER_COLUMNS.amountUnpaid}${row}`, sharedStrings);
      if (amountUnpaid) member.amountUnpaid = amountUnpaid;
      members.push(member);
    }
    if (members.length > 0) registers.members = members;
  }

  const directorSheet = await openSheet(companySecretaryZip, "Directors&Secretary");
  if (directorSheet) {
    const { xml, sharedStrings } = directorSheet;
    const directors = [];
    for (const row of DIRECTOR_SECRETARY_ROWS) {
      const name = textAt(xml, `${DIRECTOR_SECRETARY_COLUMNS.name}${row}`, sharedStrings);
      if (!name) continue;
      const director = { name, role: textAt(xml, `${DIRECTOR_SECRETARY_COLUMNS.capacity}${row}`, sharedStrings) || "Director" };
      assign(director, "appointed", dateAt(xml, `${DIRECTOR_SECRETARY_COLUMNS.appointed}${row}`, sharedStrings));
      // The register of members counts the shares an officer holds, and
      // dates the holding on a sheet that leaves its own appointment cell
      // empty.
      const holding = (registers.members || []).find((member) => member.name === name);
      if (holding) {
        if (director.appointed === undefined) assign(director, "appointed", holding.acquiredDate);
        assign(director, "shares", holding.shares);
      }
      assign(director, "resigned", dateAt(xml, `${DIRECTOR_SECRETARY_COLUMNS.resigned}${row}`, sharedStrings));
      directors.push(director);
    }
    if (directors.length > 0) registers.directors = directors;
  }

  const chargeSheet = await openSheet(companySecretaryZip, "Charges&Debentures");
  if (chargeSheet) {
    const { xml, sharedStrings } = chargeSheet;
    const charges = [];
    for (const row of CHARGE_ROWS) {
      const valuation = numberAt(xml, `${CHARGE_COLUMNS.valuation}${row}`, sharedStrings);
      if (!valuation) continue;
      const charge = { valuation };
      assign(charge, "description", textAt(xml, `${CHARGE_COLUMNS.description}${row}`, sharedStrings));
      assign(charge, "holder", textAt(xml, `${CHARGE_COLUMNS.holder}${row}`, sharedStrings));
      assign(charge, "terms", textAt(xml, `${CHARGE_COLUMNS.terms}${row}`, sharedStrings));
      assign(charge, "chargeDate", dateAt(xml, `${CHARGE_COLUMNS.date}${row}`, sharedStrings));
      assign(charge, "boardMeetingDate", dateAt(xml, `${CHARGE_COLUMNS.boardMeeting}${row}`, sharedStrings));
      charges.push(charge);
    }
    if (charges.length > 0) registers.charges = charges;
  }

  const minuteSheet = await openSheet(companySecretaryZip, "Boardmeeting");
  if (minuteSheet) {
    const { xml, sharedStrings } = minuteSheet;
    const amount = numberAt(xml, BOARD_MINUTE_CELLS.amount, sharedStrings);
    const boardMeetingDate = dateAt(xml, BOARD_MINUTE_CELLS.boardMeetingDate, sharedStrings);
    if (amount && boardMeetingDate) registers.dividends = [{ boardMeetingDate, amount }];
  }

  return registers;
}

// Where a named debtor or creditor balance is entered, per product, ledger
// and timing. SE and Ltd keep a sheet per ledger per timing in the Sales and
// Purchases workbooks, each running one entry a row from row 5 with B the
// counterparty, C the invoice reference and the amount including VAT in the
// column the sheet checks against the balance sheet (SE G1 = SUM(G5:G300),
// Ltd F1 = SUM(F5:F300)). Neither the
// Basic Sole Trader nor the Taxi package names a debtor or a creditor
// anywhere: BST keeps a monthly outstanding table instead (see
// BST_OPENING_LEDGER_CELLS), and Taxi keeps no ledger sheet at all.
const LEDGER_ENTRY_ROWS = Array.from({ length: 50 }, (unused, index) => 5 + index);
const LEDGER_BLOCKS = {
  se: {
    debtors: {
      opening: { file: "Sales.xlsx", sheet: "OpeningDebtors", rows: LEDGER_ENTRY_ROWS, counterparty: "B", invoice: "C", amount: "G" },
      closing: { file: "Sales.xlsx", sheet: "ClosingDebtors", rows: LEDGER_ENTRY_ROWS, counterparty: "B", invoice: "C", amount: "G" },
    },
    creditors: {
      opening: { file: "Purchases.xlsx", sheet: "OpeningCreditors", rows: LEDGER_ENTRY_ROWS, counterparty: "B", invoice: "C", amount: "G" },
      closing: { file: "Purchases.xlsx", sheet: "ClosingCreditors", rows: LEDGER_ENTRY_ROWS, counterparty: "B", invoice: "C", amount: "G" },
    },
  },
  ltd: {
    debtors: {
      opening: { file: "Sales.xlsx", sheet: "OpeningDebtors", rows: LEDGER_ENTRY_ROWS, counterparty: "B", invoice: "C", amount: "F" },
      closing: { file: "Sales.xlsx", sheet: "ClosingDebtors", rows: LEDGER_ENTRY_ROWS, counterparty: "B", invoice: "C", amount: "F" },
    },
    creditors: {
      opening: { file: "Purchases.xlsx", sheet: "OpeningCreditors", rows: LEDGER_ENTRY_ROWS, counterparty: "B", invoice: "C", amount: "F" },
      closing: { file: "Purchases.xlsx", sheet: "ClosingCreditors", rows: LEDGER_ENTRY_ROWS, counterparty: "B", invoice: "C", amount: "F" },
    },
  },
};

/**
 * One named ledger the package carries, in the order the book declares it:
 * every opening entry the sheet names, then every closing one.
 * @param {Object} set - the populated package's workbooks
 * @param {Object} hubZip - the single-file workbook, where the ledger lives on it
 * @param {string} product
 * @param {string} ledger - debtors or creditors
 */
async function ledgerFrom(set, hubZip, product, ledger) {
  const timings = LEDGER_BLOCKS[product]?.[ledger];
  if (!timings) return [];

  const entries = [];
  for (const [timing, block] of Object.entries(timings)) {
    const zip = block.file ? await openWorkbook(set, block.file) : hubZip;
    const sheet = zip ? await openSheet(zip, block.sheet) : null;
    if (!sheet) continue;
    const { xml, sharedStrings } = sheet;
    for (const row of block.rows) {
      const counterparty = textAt(xml, `${block.counterparty}${row}`, sharedStrings);
      if (!counterparty) continue;
      const entry = { counterparty, amount: numberAt(xml, `${block.amount}${row}`, sharedStrings) ?? 0, timing };
      if (block.invoice) assign(entry, "invoice", textAt(xml, `${block.invoice}${row}`, sharedStrings));
      entries.push(entry);
    }
  }
  return entries;
}

/**
 * The two figures the Basic Sole Trader Debtors & Creditors sheet takes as
 * input: what customers owed and what was owed to suppliers when the year
 * opened. Everything else on that sheet is derived — see
 * BST_OPENING_LEDGER_CELLS.
 * @param {Object} hubZip - the single-file workbook
 * @returns {Object|undefined} an openingBalances table, or undefined where
 *   the sheet leaves both cells empty
 */
async function bstOpeningLedgerFrom(hubZip) {
  const sheet = await openSheet(hubZip, BST_OPENING_LEDGER_CELLS.sheet);
  if (!sheet) return undefined;
  const balances = {};
  for (const field of ["tradeDebtors", "tradeCreditors"]) {
    assign(balances, field, numberAt(sheet.xml, BST_OPENING_LEDGER_CELLS[field], sheet.sharedStrings));
  }
  return Object.keys(balances).length > 0 ? balances : undefined;
}

async function stockFrom(hubZip, product) {
  const layout = STOCK_CELLS[product];
  if (!layout) return undefined;
  const sheet = await openSheet(hubZip, layout.sheet);
  if (!sheet) return undefined;
  const stock = {};
  for (const [field, cell] of Object.entries(layout)) {
    if (field === "sheet") continue;
    assign(stock, field, numberAt(sheet.xml, cell, sheet.sharedStrings));
  }
  return Object.keys(stock).length > 0 ? stock : undefined;
}

/**
 * Build the whole book.toml a populated package carries: the accounting
 * period, the company's own details, the chart of accounts the transaction
 * sheets name, the year's tax rate tables reconstructed by provenance off
 * the Admin sheet's declared year (see taxTablesForPackage), and whatever
 * registers the product keeps (stock, opening balances, fixed assets, hire
 * purchase agreements, employees, directors, members, charges, dividends).
 *
 * @param {Object} set - the populated package's workbooks
 * @param {string} product - bst, taxi, se or ltd
 * @param {Array} lines - the transaction lines already exported, for the chart of accounts
 * @param {Array} cellMap - the product module's CELL_MAP, retained for callers; no longer consulted for tax
 * @param {Object} [options]
 * @param {Function} [options.readRateData] - (fileName) => the text of the app/data/<year>.toml the
 *   package declares itself generated from, or null where the caller has no such file; Node reads
 *   app/data itself, a browser hands its own reader
 * @returns {Object} a book that validates against the published v2 book schema
 */
export async function extractBook(set, product, lines, cellMap, options = {}) {
  const multiFile = product === "se" || product === "ltd";
  const hubZip = await openWorkbook(set, multiFile ? "Financialaccounts.xlsx" : singleWorkbookName(set));
  if (!hubZip) throw new Error("This package has no workbook to read a book from");

  const entityCells = ENTITY_CELLS[product];
  const entitySheet = await openSheet(hubZip, entityCells.sheet);
  const entityInformation = { "diya-gl:product": SCHEMA_PRODUCT_NAMES[product] };
  if (entitySheet) {
    for (const [field, cell] of Object.entries(entityCells)) {
      if (field === "file" || field === "sheet") continue;
      assign(entityInformation, field, textAt(entitySheet.xml, cell, entitySheet.sharedStrings));
    }
    if (product !== "ltd" && textAt(entitySheet.xml, UTR_SECOND_BOX_CELL, entitySheet.sharedStrings)) {
      delete entityInformation.taxRegistrationNumber;
    }
    assign(entityInformation, "organizationIdentifier", organizationIdentifierAt(entitySheet.xml, entitySheet.sharedStrings, product));
  }

  const salesZip = multiFile ? await openWorkbook(set, "Sales.xlsx") : hubZip;
  const purchasesZip = multiFile ? await openWorkbook(set, "Purchases.xlsx") : hubZip;
  const salesSheetName = multiFile ? monthSheetsInPeriodOrder(await buildSheetMap(salesZip))[0] : "SalesApr";
  const purchasesSheetName = multiFile ? monthSheetsInPeriodOrder(await buildSheetMap(purchasesZip))[0] : "PurchasesApr";
  const salesSheet = salesSheetName ? await openSheet(salesZip, salesSheetName) : null;
  const purchasesSheet = purchasesSheetName ? await openSheet(purchasesZip, purchasesSheetName) : null;
  const salesHeadings = salesSheet ? analysisHeadings(salesSheet.xml, salesSheet.sharedStrings) : {};
  const purchaseHeadings = purchasesSheet ? analysisHeadings(purchasesSheet.xml, purchasesSheet.sharedStrings) : {};

  // The first Sales month tab's rate cell is the one lever that turns VAT on
  // or off for the whole book, so it is where the export reads the
  // registration back from. A rate of zero is what the guides tell a business
  // that is not registered to enter.
  const vatRateCell = VAT_RATE_CELLS[product];
  if (vatRateCell && salesSheet) {
    entityInformation["diya-gl:vatRegistered"] = numberAt(salesSheet.xml, vatRateCell, salesSheet.sharedStrings) > 0;
  }

  // A flat rate percentage charges VAT whatever the rate cell says.
  const flatRateMarkers = multiFile ? await flatRateMarkersOf(salesZip, product) : [];
  if (flatRateMarkers.some(isMarkerSet)) entityInformation["diya-gl:vatRegistered"] = true;

  if (multiFile) {
    const salesinvoiceZip = await openWorkbook(set, "Salesinvoice.xlsx");
    const letterhead = salesinvoiceZip ? await openSheet(salesinvoiceZip, "Business Details") : null;
    if (letterhead) {
      for (const [field, cell] of Object.entries(SALESINVOICE_ENTITY_CELLS)) {
        if (entityInformation[field] === undefined)
          assign(entityInformation, field, textAt(letterhead.xml, cell, letterhead.sharedStrings));
      }
      if (entityInformation["diya-gl:vatRegistered"]) {
        assign(entityInformation, "diya-gl:vatNumber", textAt(letterhead.xml, SALESINVOICE_VAT_NUMBER_CELL, letterhead.sharedStrings));
      }
    }
  }

  const adminSheet = await openSheet(hubZip, "Admin");
  // The framework Admin!F23 names; FRS 105, the default, is left unstated.
  if (
    product === "ltd" &&
    adminSheet &&
    textAt(adminSheet.xml, LTD_ACCOUNTS_FRAMEWORK_CELL, adminSheet.sharedStrings) === "FRS 102 Section 1A"
  ) {
    entityInformation["diya-gl:accountsFramework"] = "frs102-section-1a";
  }
  const tax = adminSheet ? await taxTablesForPackage(adminSheet.xml, adminSheet.sharedStrings, product, options.readRateData) : {};

  // The trader's own disallowable proportion per expense category, entered on
  // VitalTax and standing behind SA103F boxes 32 to 45. No year file carries
  // them, so only the sheet does, and a package read back without them charges
  // tax on a larger profit than the sheet does: box 46 loses every category's
  // share and keeps only the wholly disallowable pair.
  if (product === "se") {
    const selfEmployment = {};
    const vitalTax = await openSheet(hubZip, "VitalTax");
    if (vitalTax) {
      for (const [field, cell] of Object.entries(SE_DISALLOWABLE_PERCENT_CELLS)) {
        const value = numberAt(vitalTax.xml, cell, vitalTax.sharedStrings);
        if (value !== undefined) selfEmployment[field] = value;
      }
    }
    // The annual SA103F figures the trader stated by hand on SE Full and
    // Business Details. Each cell is empty until a book states it, so only a
    // number counts; a blank is a figure the book never had.
    const seFull = await openSheet(hubZip, "SE Full");
    const readStated = (sheet, cells) => {
      const figures = {};
      for (const [field, cell] of Object.entries(cells)) {
        const value = numberAt(sheet.xml, cell, sheet.sharedStrings);
        if (value !== undefined) figures[field] = value;
      }
      return figures;
    };
    if (seFull) {
      const allowances = readStated(seFull, SE_ANNUAL_ALLOWANCE_CELLS);
      const adjustments = readStated(seFull, SE_ANNUAL_ADJUSTMENT_CELLS);
      if (entitySheet) Object.assign(adjustments, readStated(entitySheet, { goodsAndServicesOwnUse: SE_GOODS_FOR_OWN_USE_CELL }));
      // The Structures and Buildings Allowance claims (boxes 53 and 53.1)
      // are not stated on SE Full: the Schedule's own claim rows carry them.
      const scheduleForSba = await scheduleSheet(set);
      if (scheduleForSba) {
        const { xml: sbaXml, sharedStrings: sbaStrings } = scheduleForSba;
        const structuredBuildingAllowance = [];
        const enhancedStructuredBuildingAllowance = [];
        for (const row of SCHEDULE_SBA_CLAIM_ROWS) {
          const qualifyingAmountExpenditure = numberAt(sbaXml, `E${row}`, sbaStrings);
          if (qualifyingAmountExpenditure === undefined || qualifyingAmountExpenditure === 0) continue;
          const claim = { qualifyingAmountExpenditure };
          assign(claim, "qualifyingDate", dateAt(sbaXml, `B${row}`, sbaStrings));
          assign(claim, "ceasedDate", dateAt(sbaXml, `I${row}`, sbaStrings));
          const building = {};
          assign(building, "name", textAt(sbaXml, `C${row}`, sbaStrings));
          assign(building, "number", textAt(sbaXml, `D${row}`, sbaStrings));
          assign(building, "postcode", textAt(sbaXml, `F${row}`, sbaStrings));
          claim.building = building;
          const enhanced = textAt(sbaXml, `G${row}`, sbaStrings) === SCHEDULE_SBA_ENHANCED_MARKER;
          (enhanced ? enhancedStructuredBuildingAllowance : structuredBuildingAllowance).push(claim);
        }
        if (structuredBuildingAllowance.length > 0) allowances.structuredBuildingAllowance = structuredBuildingAllowance;
        if (enhancedStructuredBuildingAllowance.length > 0)
          allowances.enhancedStructuredBuildingAllowance = enhancedStructuredBuildingAllowance;
      }
      if (Object.keys(allowances).length > 0) selfEmployment.allowances = allowances;
      if (Object.keys(adjustments).length > 0) selfEmployment.adjustments = adjustments;
      if (entitySheet) {
        const basisPeriod = readStated(entitySheet, SE_BASIS_PERIOD_CELLS);
        if (Object.keys(basisPeriod).length > 0) selfEmployment.basisPeriod = basisPeriod;
        const losses = numberAt(entitySheet.xml, SE_LOSSES_BROUGHT_FORWARD_CELL, entitySheet.sharedStrings);
        if (losses !== undefined && losses > 0) selfEmployment.lossesBroughtForward = losses;
      }
    }
    if (Object.keys(selfEmployment).length > 0) tax.selfEmployment = selfEmployment;
  }

  // The two Corporation Tax figures the company enters rather than the year's
  // rate file carrying them, so taxTablesForPackage has no source for either
  // and only the sheet does. Both are written on the way in, and without this
  // a package read back has neither: augmented profits then drop the franked
  // investment income and marginal relief is charged on the wrong profit, and
  // the associated-companies divisor falls back to one company.
  if (product === "ltd") {
    const companyFigures = {
      frankedInvestmentIncome: entitySheet
        ? numberAt(entitySheet.xml, LTD_FRANKED_INVESTMENT_INCOME_CELL, entitySheet.sharedStrings)
        : undefined,
      associatedCompanies: adminSheet ? numberAt(adminSheet.xml, LTD_ASSOCIATED_COMPANIES_CELL, adminSheet.sharedStrings) : undefined,
    };
    // Zero is carried like any other figure, because the writer sets both
    // cells whether or not the book states them: a package always holds both,
    // so reading them back always is the symmetric half.
    for (const [field, value] of Object.entries(companyFigures)) {
      if (value === undefined) continue;
      if (!tax.corporationTax) tax.corporationTax = {};
      tax.corporationTax[field] = value;
    }
  }

  // SE and Taxi read their true accounting period off the printed boxes,
  // since a book whose dates do not run April to March still has every
  // posting written onto the package's own April-March tab grid.
  const period =
    product === "taxi"
      ? await taxiAccountingPeriodFromSheet(set)
      : (product === "se" && (await seAccountingPeriodFromSheet(set))) ||
        periodCovered(await extractPeriodStartMonth(set, product), lines, await statedAccountingPeriod(set, product));
  const starts = monthStarts(period.start);
  Object.assign(entityInformation, flatRateFieldsOfMarkers(flatRateMarkers.map((marker, index) => ({ from: starts[index], marker }))));
  const book = bookAsV5({
    documentInfo: {
      entriesType: "journal",
      language: "en",
      periodCoveredStart: period.start,
      periodCoveredEnd: period.end,
      defaultCurrency: "GBP",
      entriesComment: `Exported from ${product} package`,
    },
    entityInformation,
    accounts: chartOfAccounts(lines, salesHeadings, purchaseHeadings, product, await chartNamedBy(hubZip)),
  });

  const payslipsZip = multiFile ? await openWorkbook(set, "Payslips.xlsx") : null;
  if (payslipsZip) {
    const employerSheet = await openSheet(payslipsZip, "Employee");
    if (employerSheet) {
      for (const [field, cell] of Object.entries(PAYSLIPS_EMPLOYER_CELLS)) {
        if (entityInformation[field] === undefined)
          assign(entityInformation, field, textAt(employerSheet.xml, cell, employerSheet.sharedStrings));
      }
    }
    const payrollLines = lines.filter((l) => l.sourceJournalID === "payroll");
    const employees = await employeesFrom(payslipsZip, payrollLines);
    if (employees.length > 0) {
      // The book declares one gross pay per employee, the per-period rate a
      // constant salary pays every month; the first month the payroll
      // journal carries an employee's name is that rate, not the year's
      // running total.
      const grossByEmployee = new Map();
      for (const line of payrollLines) {
        if (grossByEmployee.has(line.detailComment)) continue;
        grossByEmployee.set(line.detailComment, line["diya-gl:grossPay"] ?? line.amount);
      }
      for (const employee of employees) employee.grossPay = grossByEmployee.get(employee.name) || 0;
      book.employees = employees;
    }
  }

  const stock = await stockFrom(hubZip, product);
  if (stock) book.stock = stock;

  for (const ledger of ["debtors", "creditors"]) {
    const entries = await ledgerFrom(set, hubZip, product, ledger);
    if (entries.length > 0) book[ledger] = entries;
  }

  if (product === "bst") {
    const openingLedger = await bstOpeningLedgerFrom(hubZip);
    if (openingLedger) book.openingBalances = openingLedger;
  }

  // Every asset of a single-file product stays, held or bought in the year; an
  // asset the Schedule shows bought in the year stays when a purchase line
  // names it.
  const { held, bought } = await fixedAssetRegisterFrom(set, product);
  const named = new Set(lines.map((line) => line["diya-gl:assetID"]).filter(Boolean));
  const fixedAssets = [...held, ...bought.filter((asset) => !multiFile || named.has(asset.assetID))];
  if (fixedAssets.length > 0) book.fixedAssets = fixedAssets;

  const intangibleAssets = await intangibleAssetRegisterFrom(set, product);
  if (intangibleAssets.length > 0) book.intangibleAssets = intangibleAssets;

  const hpAgreements = await hpAgreementsFrom(set, product);
  if (hpAgreements.length > 0) book.hpAgreements = hpAgreements;

  const leases = await leaseRegisterFrom(
    set,
    product,
    everyLeaseOnBalanceSheet({ entityInformation, documentInfo: { periodCoveredStart: period.start } }),
  );
  if (leases.length > 0) book.leases = leases;

  const loans = await loanRegisterFrom(set, product);
  if (loans.length > 0) book.loans = loans;

  const statementBalances = await statementBalancesFrom(set, product, period);
  if (Object.keys(statementBalances).length > 0) book["diya-gl:statementBalances"] = statementBalances;

  if (product === "ltd") {
    const openingBalances = await openingBalancesFrom(hubZip, await openingLeaseLiability(set, period.start));
    if (openingBalances) book.openingBalances = openingBalances;
    // The Stock sheet opens on the opening balance sheet's stock (D6 =
    // OpenAccounts!E15), so the stock register's opening value is that cell.
    if (book.stock && openingBalances?.stock !== undefined) book.stock = { openingValue: openingBalances.stock, ...book.stock };

    const priorYear = await priorYearFrom(hubZip, book.documentInfo.periodCoveredStart);
    if (priorYear) book["diya-gl:priorYear"] = priorYear;

    const companySecretaryZip = await openWorkbook(set, "Companysecretary.xlsx");
    if (companySecretaryZip) Object.assign(book, await registersFrom(companySecretaryZip));
  }

  const sample = await sampleMarkerOf(hubZip);
  if (sample) book[SAMPLE_PROPERTY] = sample;

  if (Object.keys(tax).length > 0) book.tax = tax;
  return asReadFromWorkbook(withAccountsInKeyOrder(book));
}

// ─── The extraction map ─────────────────────────────────────────────────
//
// Which sheet cell produced which piece of the export, across however many
// files a product's package carries. Two halves, because the two questions
// are answered at different times:
//
//   - The book fields are fixed by the template. bookFieldCells() reads the
//     same ENTITY_CELLS / STOCK_CELLS / LEDGER_BLOCKS / Admin constants
//     extractBook() reads, so the answer cannot drift from the extraction.
//   - The transaction rows depend on the file. A row only becomes a line if
//     it holds a date and an amount, so each extractor records one into a
//     map as it reads, rather than anything re-deriving it after.
//
// Every cell is keyed by file as well as sheet and cell: a single-file
// product (BST, Taxi) carries file: null throughout, matching the file: null
// already on ENTITY_CELLS.bst and ENTITY_CELLS.taxi above; a multi-file
// product names the workbook each cell actually sits in, since the same
// sheet name (a month tab, say) recurs across more than one of its files.
//
// Internal to the pipeline: the overtype sidecar and this module's tests are
// the readers. Nothing here is a promise to a caller outside the repo.

/**
 * Every cell a product's book field is read from, and the dotted path in
 * the book it lands at. Built from the same constants extractBook() itself
 * reads, so the answer cannot drift from the extraction.
 * @param {string} product - bst, taxi, se or ltd
 * @returns {Array<{file: string|null, sheet: string, cell: string, field: string}>}
 */
export function bookFieldCells(product) {
  const cells = [];

  const entity = ENTITY_CELLS[product];
  for (const [field, cell] of Object.entries(entity)) {
    if (field === "file" || field === "sheet") continue;
    cells.push({ file: entity.file ?? null, sheet: entity.sheet, cell, field: `entityInformation.${field}` });
  }

  const stock = STOCK_CELLS[product];
  if (stock) {
    const stockFile = product === "bst" || product === "taxi" ? null : "Financialaccounts.xlsx";
    for (const [field, cell] of Object.entries(stock)) {
      if (field === "sheet") continue;
      cells.push({ file: stockFile, sheet: stock.sheet, cell, field: `stock.${field}` });
    }
  }

  if (product === "bst") {
    for (const field of ["tradeDebtors", "tradeCreditors"]) {
      cells.push({
        file: null,
        sheet: BST_OPENING_LEDGER_CELLS.sheet,
        cell: BST_OPENING_LEDGER_CELLS[field],
        field: `openingBalances.${field}`,
      });
    }
  }

  if (product === "bst" || product === "taxi") {
    // The Admin sheet names the year whose rates the whole tax block is
    // rebuilt from, and prices the mileage claims the purchase rows carry.
    cells.push({ file: null, sheet: "Admin", cell: ADMIN_TAX_YEAR_LABEL_CELL, field: "tax (the year the rate tables are rebuilt from)" });
    for (const cell of Object.values(ADMIN_MILEAGE_RATE_CELLS)) {
      cells.push({ file: null, sheet: "Admin", cell, field: "the mileage rate a mileage-log line is priced at" });
    }
  }

  if (product === "se") {
    for (const [field, cell] of Object.entries(SALESINVOICE_ENTITY_CELLS)) {
      cells.push({ file: "Salesinvoice.xlsx", sheet: "Business Details", cell, field: `entityInformation.${field}` });
    }
    cells.push({
      file: "Salesinvoice.xlsx",
      sheet: "Business Details",
      cell: SALESINVOICE_VAT_NUMBER_CELL,
      field: `entityInformation.diya-gl:vatNumber`,
    });
    cells.push({
      file: "Sales.xlsx",
      sheet: "Apr",
      cell: FLAT_RATE_MARKER_CELLS.se,
      field: "entityInformation.diya-gl:vatFlatRatePercent",
    });

    for (const [field, cell] of Object.entries(PAYSLIPS_EMPLOYER_CELLS)) {
      cells.push({ file: "Payslips.xlsx", sheet: "Employee", cell, field: `entityInformation.${field}` });
    }

    // One employee per 26-row block: surname and forenames read into the
    // book's own employee name, the rest into the fields employeesFrom()
    // reads. See EMPLOYEE_BASE_ROWS/EMPLOYEE_OFFSETS above.
    const EMPLOYEE_FIELD_NAMES = {
      surname: "employees[].name",
      forenames: "employees[].name",
      employeeID: "employees[].employeeID",
      payFrequency: "employees[].payFrequency",
      niCategory: "employees[].niCategory",
      niNumber: "employees[].nationalInsuranceNumber",
    };
    for (const base of EMPLOYEE_BASE_ROWS) {
      for (const [offsetField, offset] of Object.entries(EMPLOYEE_OFFSETS)) {
        const field = EMPLOYEE_FIELD_NAMES[offsetField];
        const column = offsetField === "niNumber" ? "M" : "D";
        cells.push({ file: "Payslips.xlsx", sheet: "Employee", cell: `${column}${base + offset}`, field });
      }
    }

    for (const [ledger, timings] of Object.entries(LEDGER_BLOCKS.se)) {
      for (const [timing, block] of Object.entries(timings)) {
        for (const row of block.rows) {
          cells.push({
            file: block.file,
            sheet: block.sheet,
            cell: `${block.counterparty}${row}`,
            field: `${ledger}[].counterparty (${timing})`,
          });
          cells.push({ file: block.file, sheet: block.sheet, cell: `${block.invoice}${row}`, field: `${ledger}[].invoice (${timing})` });
          cells.push({ file: block.file, sheet: block.sheet, cell: `${block.amount}${row}`, field: `${ledger}[].amount (${timing})` });
        }
      }
    }
  }

  return cells;
}

// Business Details!D29 and O29: losses brought forward and goods/services
// for own use, entered straight onto the SA103S boxes with no book field of
// their own (see PLAN_DIYA_GL_TAXI_CLI_MCP_WEB.md's horizons). bookFieldCells
// leaves these out because ENTITY_CELLS.taxi does not carry them; the sidecar
// still needs them named as the customer's own cells, not the template's.
const TAXI_BUSINESS_DETAILS_MANUAL_CELLS = [
  { cell: "D29", field: "losses brought forward (no book field)" },
  { cell: "O29", field: "goods and services for own use (no book field)" },
];

/**
 * Every cell a Taxi Driver book field is read from, plus the two Business
 * Details boxes the book carries no field for: bookFieldCells("taxi") (the
 * entity cells, the tax-year label and the three mileage-rate cells) with
 * D29 and O29 joined onto it.
 * @returns {Array<{file: null, sheet: string, cell: string, field: string}>}
 */
export function taxiBookFieldCells() {
  return [
    ...bookFieldCells("taxi"),
    ...TAXI_BUSINESS_DETAILS_MANUAL_CELLS.map(({ cell, field }) => ({ file: null, sheet: "Business Details", cell, field })),
  ];
}

const bookFieldCellIndexByProduct = new Map();

function bookFieldCellIndex(product) {
  if (!bookFieldCellIndexByProduct.has(product)) {
    const index = new Map();
    for (const entry of bookFieldCells(product)) {
      const key = `${entry.file ?? null}!${entry.sheet}!${entry.cell}`;
      if (!index.has(key)) index.set(key, entry);
    }
    bookFieldCellIndexByProduct.set(product, index);
  }
  return bookFieldCellIndexByProduct.get(product);
}

/**
 * True where the cell is one a BST extractor reads its input from -- a
 * transaction row's own columns, or a cell a book field is read from.
 *
 * The template prints a prompt formula in some of these (PurchasesApr!E6's
 * IF((G6<>0),"Enter Letter"," ") is the clearest), so a value sitting where a
 * formula was is the sheet being filled in as designed, not a computation
 * typed over. Callers comparing an upload against the template use this to
 * tell one from the other.
 *
 * @param {string} sheet
 * @param {string} cellRef - e.g. "E12"
 */
export function isBstInputCell(sheet, cellRef) {
  const region = transactionRegionIndex().get(sheet);
  if (region) {
    const { col, row } = parseCellRef(cellRef);
    if (row >= region.firstRow && row <= region.lastRow && region.columnLetters.has(col)) return true;
  }
  return bookFieldCellIndex("bst").has(`null!${sheet}!${cellRef}`);
}

let transactionRegionsBySheet;

function transactionRegionIndex() {
  if (!transactionRegionsBySheet) {
    transactionRegionsBySheet = new Map(
      BST_TRANSACTION_REGIONS.map((region) => [region.sheet, { ...region, columnLetters: new Set(Object.values(region.columns)) }]),
    );
  }
  return transactionRegionsBySheet;
}

/**
 * A recorder a product's extractors write their row-to-line mapping into,
 * and the lookup side that answers what a given cell fed. Keyed by file as
 * well as sheet and cell, so a cell on a sheet name that recurs across more
 * than one workbook (a month tab, say) is not confused with its namesake on
 * another file.
 *
 * bstExtractionMap() is the BST caller's own name for this factory, kept so
 * the books page (which calls it directly, by this name, through
 * diya-gl-engine.js) does not have to change here; the four multi-file
 * extractors below build the same shape for SE and Ltd.
 * @param {string} [bookFieldProduct] - which product's bookFieldCells() the
 *   field-lookup half answers from; defaults to "bst", this factory's first
 *   and, for now, only caller
 */
export function bstExtractionMap(bookFieldProduct = "bst") {
  const byRow = new Map();
  const records = [];
  const fieldCells = bookFieldCellIndex(bookFieldProduct);

  return {
    /**
     * Called by an extractor for each row that produced a line.
     * @param {Object} line
     * @param {Object} region - {sheet, columns}; sheet may be a month tab name
     * @param {number} row
     * @param {number} index
     * @param {string|null} [file] - the workbook this row's sheet sits in;
     *   null for a single-file product
     */
    recordLine(line, region, row, index, file = null) {
      const record = {
        index,
        entryNumber: line.entryNumber,
        sourceJournalID: line.sourceJournalID,
        file,
        sheet: region.sheet,
        row,
        cells: Object.fromEntries(Object.entries(region.columns).map(([field, col]) => [field, `${col}${row}`])),
      };
      records.push(record);
      const key = `${file}!${region.sheet}!${row}`;
      if (!byRow.has(key)) byRow.set(key, []);
      byRow.get(key).push(record);
    },

    /** Every recorded row, in export order. */
    lines() {
      return records;
    },

    /**
     * The exported line the cell's own row produced, or undefined where that
     * row produced none. `readAs` names the line field the cell was read
     * into, and is null for a cell that merely shares the row (the sheet's
     * own analysis columns, say). A row that produced two lines -- a Taxi
     * Sales day carrying both a fare and other income -- recorded one region
     * per line against the same row; the region whose own columns hold the
     * cell asked for is the one answered, not just whichever recorded last.
     * @param {string|null} file
     * @param {string} sheet
     * @param {string} cellRef
     */
    lineForCell(file, sheet, cellRef) {
      const ref = parseCellRef(cellRef);
      if (!ref) return undefined;
      const rowRecords = byRow.get(`${file}!${sheet}!${ref.row}`);
      if (!rowRecords) return undefined;
      const record = rowRecords.find((candidate) => Object.values(candidate.cells).includes(cellRef)) ?? rowRecords[0];
      const readAs = Object.entries(record.cells).find(([, cell]) => cell === cellRef)?.[0] ?? null;
      return { ...record, readAs };
    },

    /**
     * The book field the cell is read into, or undefined.
     * @param {string|null} file
     * @param {string} sheet
     * @param {string} cellRef
     */
    fieldForCell(file, sheet, cellRef) {
      return fieldCells.get(`${file ?? null}!${sheet}!${cellRef}`);
    },
  };
}
// ─── end BST extraction map ─────────────────────────────────────────────
