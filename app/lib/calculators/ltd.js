// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// ltd.js — JS calculation engine for the Limited Company product.
//
// This module answers the question the Excel package answers: given the same
// book, journal and tax year, what does every cell the reconciliation reads
// hold? So it follows the workbook's own arithmetic rather than a tidier
// route to the same statement. Two consequences run through the file.
//
// A journal row takes its own VAT off its own gross and rounds nothing
// (Sales and Purchases column G = F * rate / (100 + rate), column H = F - G),
// and every analysis total is a sum of those row figures. Netting a month's
// gross instead leaves pennies behind, so sheetNet() is used wherever a
// statement line comes off a journal. The writer, by contrast, rounds a
// figure it puts on the Fixed Assets schedule to the penny, so a capital
// purchase or a disposal goes through writerNet().
//
// The workbook only holds what the writer put in it. cellWrites() fills the
// Fixed Assets schedule, the share register, the board minute and the stock
// count from the scenario, so where the scenario carries none of those the
// sheet keeps its own empty layout and every figure downstream follows. This
// engine reads the same scenario and lands in the same place, which is what
// makes the two comparable.

import { toExcelSerial } from "../spreadsheet-runner.js";
import { vatDueDateSerial } from "../generator.js";
import { transactionVatRate, vatFlatRateFor, vatFlatRates } from "../product-sheets/vat-rate.js";
import {
  BANK_ACCOUNT_FILES,
  BANK_LAYOUTS,
  OPENING_FIXED_ASSET_COLUMNS,
  PRIOR_YEAR_PROFIT_AND_LOSS_ROWS,
  isLtdOpeningBankLine,
  ltdBankPlacement,
} from "../ltd-layout.js";
import { apportionCorporationTax, financialYearsInPeriod, financialYearNumber, financialYearRatesFor } from "../tax/corporation-tax.js";
import { assetCapitalAllowance, mainWritingDownPercent } from "../tax/capital-allowances.js";
import {
  monthlyPayrollBlockRow,
  PAYE_SCHEDULE_FIRST_ROW,
  PAYE_SCHEDULE_MONTH_TAB_CELLS,
  PAYE_SCHEDULE_MONTH_TABS,
  payeTaxMonthDates,
  PAYROLL_WEEKS_PER_MONTH,
  PAYSLIP_PRINT_CELLS,
  PAYSLIP_PRINT_DEFAULT_BLOCK_ROW,
  PAYSLIP_PRINT_DEFAULT_HEADING,
  PAYSLIP_PRINT_DEFAULT_PERIOD,
  PAYSLIP_PRINT_DEFAULT_TAB,
  PAYSLIP_PRINT_FIRST_PAYROLL_NUMBER,
  PAYSLIP_PRINT_MONTHLY_HEADING,
  PAYSLIP_PRINT_PERIOD_CELLS,
  PAYSLIP_PRINT_SHEET,
  PAYSLIP_PRINT_PERIOD,
  PAYSLIP_PRINT_TO_DATE_CELLS,
  PAYSLIPS_DIRECTLY_READ_MONTH_INDEXES,
  PAYSLIPS_ENTRY_COLUMNS,
  PAYSLIPS_ZERO_FILLED_COLUMNS,
  payslipsMonthEntryRows,
  payslipsMonthPeriod,
  payslipsPeriodStartCell,
  payslipsWagesPaidCell,
  payrollYearStart,
} from "../payslips-layout.js";
import { payrollYear, statutoryPayRecoveryRate } from "../payroll-year.js";
import { addMonths, endOfMonth, SHEET_BLANK } from "./shared.js";
import { registerOfficers } from "../scenario-loader.js";
import { pairDisposalsWithAssets } from "../asset-disposals.js";
import { isDirectorsPayslip, payslipLines } from "../product-sheets/payslips.js";
import { registerNominalValue } from "../share-nominal.js";
import { inYearJournalRows, isPriorPeriodAdjustment, postsAsInYearJournal } from "../journal-accounts.js";
import { accountOfLongCode } from "../account-codes.js";
import { JOURNAL_CODES } from "../journal-codes.js";
import { journalCodeColumns } from "../../products/ltd/journal-columns.js";
import {
  JOURNALS_CHECK_ROW,
  JOURNALS_DEBIT_LESS_CREDIT_COLUMN,
  JOURNALS_SHEET,
  JOURNALS_YEAR_TOTAL_ROW,
} from "../../products/ltd/layout.js";
import { leaseAt, leaseAtCommencement, paymentMonthsBetween } from "../leases.js";
import { withLoanYearEndLines } from "../loans.js";
import { attributionWriter, entriesOf, entryOf, fieldEntriesOf, unionOf } from "../entry-attribution.js";

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH_COLS = ["C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M", "N"];
export const VAT_RATE = 0.2;

// Sales and Purchases analysis columns, code letter by column letter, in the
// order row 5 of each month tab tests them. Column AK of a Purchases month
// tab is the CIS certificates column, which the writer fills from a
// sub-contractor purchase rather than from a code letter. Column AJ, business
// entertainment, sits after the fixed asset column: it is the one expense the
// working sheet adds back in full, so it has to be analysed apart from the
// advertising it shares a profit and loss line with.
export const SALES_ANALYSIS_COLUMNS = { a: "O", b: "P", c: "Q", d: "R", g: "S", o: "T", fs: "U" };
export const PURCHASE_ANALYSIS_COLUMNS = {
  s: "O",
  c: "P",
  o: "Q",
  d: "R",
  w: "S",
  r: "T",
  p: "U",
  t: "V",
  q: "W",
  m: "X",
  u: "Y",
  a: "Z",
  g: "AA",
  h: "AB",
  v: "AC",
  n: "AD",
  f: "AE",
  l: "AF",
  y: "AG",
  z: "AH",
  fa: "AI",
  e: "AJ",
};
const SALES_CIS_COLUMN = "V";
const PURCHASES_CIS_COLUMN = "AK";

// The trial balance row of each account an in-year journal can post to.
const CURRENT_ACCOUNT = accountOfLongCode("ltd", "current-account");
const JOURNAL_ROWS = new Map(JOURNAL_CODES.map(({ account, trialBalanceRow }) => [account, trialBalanceRow]));

// The last balance sheet row of the trial balance; the profit and loss rows
// follow it.
const LAST_BALANCE_SHEET_ROW = 44;

/**
 * The trial balance row an in-year journal on a Company account posts to, or
 * undefined for an account no journal row takes.
 * @param {string} account
 * @returns {number|undefined}
 */
export function journalTrialBalanceRow(account) {
  return JOURNAL_ROWS.get(String(account));
}

// The two ledgers each journal workbook keeps beside its twelve month tabs,
// for the amounts owed at the year start and the year end.

// The Admin B column is a chain of dates anchored at B32, the year end. It
// runs from thirteen months before the year end to four months after it.
const ADMIN_DATE_CHAIN_FIRST_ROW = 6;
const ADMIN_DATE_CHAIN_LAST_ROW = 40;

// The management P&L's five turnover rows, and the gap between each and the
// trial balance income row it reads. The trial balance holds income as a
// credit, so the P&L negates it back to a positive turnover.
const SALES_PL_ROWS = [4, 5, 6, 7, 8];
const SALES_ROW_OFFSET = 49;
const SALES_BAD_DEBT_ROW = 34;

// The management P&L's expense rows and the trial balance row each reads.
// Row 27 also reads the entertainment row, TRIAL_BALANCE_ENTERTAINMENT_ROW.
const EXPENSE_PL_ROWS = { 21: 68, 22: 69, 23: 70, 24: 71, 25: 72, 26: 73, 27: 74, 28: 75, 29: 76, 30: 77, 31: 78, 32: 79, 33: 80 };
const ADVERTISING_PL_ROW = 27;

// The trial balance row business entertainment lands on. The profit and loss
// account shows it with advertising; the Corporation Tax working sheet reads
// it back out of the trial balance as a third add-back beside goodwill and
// depreciation, the way HMRC disallows client entertaining in full.
const TRIAL_BALANCE_ENTERTAINMENT_ROW = 90;
const DONATIONS_CODE = "y";
const TRIAL_BALANCE_DONATIONS_ROW = 84;

// WagesInterface holds a month a row in two blocks, employees above
// directors, twelve rows each.
const WAGES_INTERFACE_EMPLOYEE_FIRST_ROW = 4;
const WAGES_INTERFACE_DIRECTOR_FIRST_ROW = 17;

// Fixed Assets schedule blocks. Each class has a block of rows for assets
// already owned with a totals row, and a second block for assets bought in
// the year with a totals row of its own. The published note reads one column
// per class.
const SCHEDULE_CLASSES = {
  land: {
    existingRows: [8, 9, 10],
    existingTotalRow: 11,
    newRows: [61, 62, 63],
    newTotalRow: 64,
    noteColumn: "B",
    rateCell: "H7",
    openingKey: "land_buildings",
    label: "Land & Property",
  },
  plant: {
    existingRows: [14, 15, 16, 17, 18, 19, 20, 21],
    existingTotalRow: 22,
    newRows: [67, 68, 69, 70, 71, 72, 73, 74],
    newTotalRow: 75,
    noteColumn: "C",
    rateCell: "H13",
    openingKey: "plant_machinery",
    label: "Plant & Machinery",
  },
  fixtures: {
    existingRows: [25, 26, 27, 28, 29],
    existingTotalRow: 30,
    newRows: [78, 79, 80, 81, 82],
    newTotalRow: 83,
    noteColumn: "D",
    rateCell: "H24",
    openingKey: "fixtures_fittings",
    label: "Fixtures & Fittings",
  },
  computer: {
    existingRows: [33, 34, 35, 36, 37, 38, 39, 40],
    existingTotalRow: 41,
    newRows: [86, 87, 88, 89, 90, 91, 92, 93],
    newTotalRow: 94,
    noteColumn: "E",
    rateCell: "H32",
    openingKey: "computer_technology",
    label: "Computers",
  },
  motor: {
    existingRows: [50, 51, 52, 53, 54],
    existingTotalRow: 55,
    newRows: [103, 104, 105, 106, 107],
    newTotalRow: 108,
    noteColumn: "F",
    rateCell: "H43",
    openingKey: "motor_vehicles",
    label: "Motor Vehicles",
  },
};

// The trial balance's own fixed asset rows, class by class.
const SCHEDULE_COST_ROWS = { land: 6, plant: 7, fixtures: 8, computer: 9, motor: 10 };
const SCHEDULE_DEPRECIATION_ROWS = { land: 11, plant: 12, fixtures: 13, computer: 14, motor: 15 };

// An asset bought in the year lands on the New Plant & Machinery rows, matching
// the writer, unless the purchase is a car, which lands on the Cars rows, or
// its fixedAssets entry states a rate of its own, which puts it on its own
// class's new-asset rows at that rate.
const SCHEDULE_NEW_ASSET_CLASS = "plant";

// The classes whose new-asset rows carry a capital allowance formula, and
// their existing-block writing down allowance totals. Land claims none.
const SCHEDULE_ALLOWANCE_CLASSES = ["plant", "fixtures", "computer", "motor"];

// The cars sub-block of the motor class, for assets already owned and for
// assets bought in the year. Its rows carry a writing down allowance formula
// rather than an investment allowance one: an owned car claims it on the tax
// written-down value, a car bought in the year on its cost. A car row with no
// asset on it stays on the sheet's own blank branch.
const SCHEDULE_CAR_EXISTING_ROWS = [44, 45, 46, 47, 48];
const SCHEDULE_CAR_ROWS = [97, 98, 99, 100, 101];

// The special rate pool's writing down allowance, a constant of the Schedule
// (AJ4): Admin carries the main rate alone.
const SPECIAL_RATE_WRITING_DOWN_PERCENT = 6;

// A class totals row states whether the schedule and the opening balance
// sheet agree about that class. The computer block's warning carries a
// spelling slip the template has always had, and the reconciliation reads the
// cell as it stands.
const SCHEDULE_DISAGREEMENT_TEXT = "Check Opening Balance Sheet figures agree";
const SCHEDULE_COMPUTER_DISAGREEMENT_TEXT = "Check Opening Balkance Sheet figures agree";

// Vatinterface rows: two VAT periods before the accounting year, its own
// twelve months, then three after. Each row carries one period's figures, and
// columns E, G, I and K carry the rolling three-row sums the return boxes
// read. Row 4 reads the Admin month end two rows above the period start, and
// every row after it is two Admin rows further on.
const VATINTERFACE_FIRST_ROW = 4;
const VATINTERFACE_LAST_ROW = 20;
const VATINTERFACE_FIRST_MONTH_ROW = 6;
const VATINTERFACE_FIRST_ADMIN_ROW = 6;

// A VAT period either side of the accounting year is entered on its own pair
// of sheets rather than reached through a month tab.
const STRADDLING_PERIOD_ROWS = { "02Y1": 4, "03Y1": 5, "04Y2": 18, "05Y2": 19, "06Y2": 20 };

// The payroll calendar: tax week 1 is the five days from 6 April, every week
// after it is seven days, and the payroll months take the weeks the shared
// layout names.
const PAYROLL_FIRST_WEEK_DAYS = 5;
const PAYSLIPS_CALENDAR_FIRST_ROW = 2;

const REGISTER_MEMBER_ROWS = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19];
// The register of directors and secretary runs one officer a row from row 2,
// and the register of directors' interests one a row from row 2 as well.
const DIRECTOR_SECRETARY_OFFICER_ROWS = [2, 3, 4, 5, 6, 7, 8];
const DIRECTORS_INTERESTS_ROWS = [2, 3, 4, 5, 6];
// The template's own fully-paid ordinary share placeholder row.
const PLACEHOLDER_SHARE_NOMINAL_VALUE = 1;
const CHARGE_REGISTER_ROWS = [2, 3, 4, 5, 6];
const HP_AGREEMENT_ROWS = [8, 10];
const EXPENSES_FORM_MONTHS = Array.from({ length: 12 }, (_, index) => `Month ${String(index + 1).padStart(2, "0")}`);

// The trial balance cells the reconciliation reads. The sheet carries a row
// for every account in the chart and the statements read it whole, so the
// engine builds the whole column and publishes this much of it.
const TRIAL_BALANCE_READS = [
  "D4",
  "D5",
  "D6",
  "D7",
  "D8",
  "D9",
  "D10",
  "D11",
  "D12",
  "D13",
  "D14",
  "D15",
  "D19",
  "D20",
  "D21",
  "D22",
  "D23",
  "D24",
  "D25",
  "D27",
  "D28",
  "D29",
  "D30",
  "D31",
  "D32",
  "D33",
  "D34",
  "D35",
  "D36",
  "D38",
  "D39",
  "D40",
  "D41",
  "D42",
  "D43",
  "D45",
  "D91",
  "EH35",
  "EJ4",
  "EJ5",
  "EJ20",
  "EJ21",
  "EJ22",
  "EJ23",
  "EJ24",
  "EJ25",
  "EJ26",
  "EJ27",
  "EJ28",
  "EJ29",
  "EJ30",
  "EJ31",
  "EJ32",
  "EJ33",
  "EJ34",
  "EJ35",
  "EJ36",
  "EJ38",
  "EJ39",
  "EJ40",
  "EJ41",
  "EJ45",
  "EJ48",
  "EJ50",
  "EJ66",
  "EJ90",
  "EJ91",
  "L34",
];

// Every trial balance row EJ91 adds up: the balance sheet down to the profit
// distribution, then the income and expense rows.
const AUDIT_ROWS = [
  4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40,
  41, 42, 43, 44, 45, 47, 48, 49, 50, 53, 54, 55, 56, 57, 58, 60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71, 72, 73, 74, 75, 76, 77, 78,
  79, 80, 81, 82, 83, 84, 85, 86, 87, 88, 89, 90,
];

// ── Small helpers ──────────────────────────────────────────────────────────

function sheetVat(gross, rate) {
  return (gross * rate) / (1 + rate);
}

function sheetNet(gross, rate) {
  return gross - sheetVat(gross, rate);
}

// The net figure the writer puts on a schedule row, rounded to the penny.
function writerNet(gross, rate) {
  return Math.round((gross / (1 + rate)) * 100) / 100;
}

function sum(values) {
  return values.reduce((total, value) => total + value, 0);
}

function sumValuesOf(object) {
  return object ? sum(Object.values(object)) : 0;
}

function parseDate(value) {
  if (value instanceof Date) return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));
  const [year, month, day] = String(value).slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

function serialOf(date) {
  return toExcelSerial(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

function fromSerial(serial) {
  return new Date(Date.UTC(1899, 11, 30) + Math.round(serial) * 24 * 60 * 60 * 1000);
}

function zeroMonths() {
  return Array.from({ length: 12 }, () => 0);
}

// The cells of a month's totals the report does not already carry. Those are
// the ones a sibling workbook's link reads and nothing else does.
function linkOnlyCells(all, reported) {
  return Object.fromEntries(Object.entries(all).filter(([cell]) => !(cell in reported)));
}

// ── The accounting period ──────────────────────────────────────────────────

// The twelve month tabs in accounting-period order, and the Admin sheet's own
// B-column month ends. B32 is the year end and every other B entry is two
// rows per month away from it, so a row number alone names a month end either
// side of the year.
function periodFrom(book) {
  const yearEnd = parseDate(book.documentInfo?.periodCoveredEnd);
  const start = addMonths(new Date(Date.UTC(yearEnd.getUTCFullYear(), yearEnd.getUTCMonth(), 1)), -11);
  const tabs = Array.from({ length: 12 }, (_, index) => SHORT_MONTHS[(start.getUTCMonth() + index) % 12]);
  const adminMonthEnd = (row) => endOfMonth(yearEnd, (row - 32) / 2);
  // The first day the accounts cover, which is later than the sheets' own
  // first month when the company's period is shorter than twelve months.
  const stated = book.documentInfo.periodCoveredStart && parseDate(book.documentInfo.periodCoveredStart);
  const coveredStart = stated > start ? stated : start;
  return { yearEnd, start, coveredStart, tabs, adminMonthEnd };
}

// Every journal entry bucketed onto the month tab it lands on. The scenario's
// month keys already sit in the book's own period, and the writer moves each
// entry by the gap between that period and the package's, which is nil when
// both are this book's.
function bucketByTab(journal, tabs) {
  const buckets = Object.fromEntries(tabs.map((tab) => [tab, []]));
  for (const transactions of Object.values(journal || {})) {
    for (const transaction of transactions) {
      const tab = SHORT_MONTHS[parseDate(transaction.date).getUTCMonth()];
      if (buckets[tab]) buckets[tab].push(transaction);
    }
  }
  return buckets;
}

// ── Sales and Purchases month tabs ─────────────────────────────────────────

// Add the entryNumber behind a record to one cell's set in an entry sink.
// A fold given no sink records nothing.
function addEntry(entries, cell, record) {
  if (!entries) return;
  const entry = entryOf(record);
  if (entry !== undefined) (entries[cell] ??= new Set()).add(entry);
}

// Row 1 of a month tab totals every analysis column, and an analysis column
// takes a row's net figure when the row's code letter matches. An entry sink,
// where given, is filled with the transactions behind each of those cells.
function journalMonthTotals(transactions, rate, analysisColumns, defaultCode, cisColumn, entries) {
  const totals = { F1: 0, G1: 0, H1: 0, G2: rate * 100, [`${cisColumn}1`]: 0 };
  for (const column of Object.values(analysisColumns)) totals[`${column}1`] = 0;
  if (entries) for (const cell of Object.keys(totals)) entries[cell] = new Set();
  for (const transaction of transactions) {
    const vat = sheetVat(transaction.amount, transactionVatRate(transaction, rate));
    const net = transaction.amount - vat;
    totals.F1 += transaction.amount;
    totals.G1 += vat;
    totals.H1 += net;
    for (const cell of ["F1", "G1", "H1"]) addEntry(entries, cell, transaction);
    const column = analysisColumns[(transaction.code || defaultCode).toLowerCase()];
    if (column) {
      totals[`${column}1`] += net;
      addEntry(entries, `${column}1`, transaction);
    }
    if (transaction.cis_deduction) {
      totals[`${cisColumn}1`] += transaction.cis_deduction;
      addEntry(entries, `${cisColumn}1`, transaction);
    }
  }
  return totals;
}

// The net of a Purchases month tab's rows that carry VAT (the tab's I1): on the
// Flat Rate Scheme only the capital goods do, and box 7 takes them alone.
function vatBearingNet(transactions, rate, entries) {
  if (entries) entries.I1 = new Set();
  let total = 0;
  for (const transaction of transactions) {
    const vat = sheetVat(transaction.amount, transactionVatRate(transaction, rate));
    if (vat === 0) continue;
    total += transaction.amount - vat;
    addEntry(entries, "I1", transaction);
  }
  return total;
}

// ── In-year journals ───────────────────────────────────────────────────────

// Each in-year journal line's debit less credit, by the trial balance row its
// account takes and the month tab its posting date lands on. An entry sink,
// where given, is filled in the same shape with the lines behind each figure.
function journalMonthsByRow(lines, tabs, entries) {
  const months = {};
  for (const line of lines || []) {
    if (!postsAsInYearJournal(line, lines) || isPriorPeriodAdjustment(line)) continue;
    const row = journalTrialBalanceRow(line.accountMainID);
    if (row === undefined) {
      throw new Error(`Line ${line.entryNumber} is a journal on account ${line.accountMainID}, which no trial balance row takes`);
    }
    const side = line.debitCreditCode;
    if (side !== "D" && side !== "C") throw new Error(`Line ${line.entryNumber} is a journal line with neither D nor C`);
    const index = tabs.indexOf(SHORT_MONTHS[parseDate(line.postingDate).getUTCMonth()]);
    months[row] ??= zeroMonths();
    months[row][index] += side === "D" ? line.amount : -line.amount;
    if (entries) {
      entries[row] ??= tabs.map(() => new Set());
      if (line.entryNumber !== undefined) entries[row][index].add(line.entryNumber);
    }
  }
  return months;
}

// Each prior period adjustment line's debit less credit, by the balance
// sheet row its account takes. A prior period adjustment restates the
// opening balances, which are the comparatives the accounts show (FRS 102
// 10.21, FRS 105 8.16), so it lands in the opening column and reaches the
// closing balances from there, with no movement in the year. An entry sink,
// where given, is filled with the lines behind each figure.
function priorPeriodAdjustmentsByRow(lines, entries) {
  const rows = {};
  for (const line of lines || []) {
    if (!isPriorPeriodAdjustment(line) || !postsAsInYearJournal(line, lines)) continue;
    const row = journalTrialBalanceRow(line.accountMainID);
    if (row === undefined || row > LAST_BALANCE_SHEET_ROW) {
      throw new Error(
        `Line ${line.entryNumber} is a prior period adjustment on account ${line.accountMainID}, which no opening balance sheet row takes`,
      );
    }
    const side = line.debitCreditCode;
    if (side !== "D" && side !== "C") throw new Error(`Line ${line.entryNumber} is a journal line with neither D nor C`);
    rows[row] = (rows[row] || 0) + (side === "D" ? line.amount : -line.amount);
    if (entries && line.entryNumber !== undefined) (entries[row] ??= new Set()).add(line.entryNumber);
  }
  return rows;
}

// The Journals sheet's year total of each code (row 15), its check against the
// trial balance (row 16) and the amounts under no code (J16). The sheet takes
// every journal line that posts, prior period adjustments too, so its total is
// held against the movements and the opening adjustments together.
function buildJournals(rows, movements, priorPeriodAdjustments) {
  const sheet = {};
  const columns = journalCodeColumns();
  const totalWhere = (keep, amount) => sum(rows.filter(keep).map(amount));
  const net = (row) => row.debit - row.credit;
  const gross = (row) => Math.abs(net(row));
  const toPenny = (amount) => Math.round(amount * 100) / 100;
  const coded = new Set(columns.map(({ account }) => account));
  sheet[`${JOURNALS_DEBIT_LESS_CREDIT_COLUMN}${JOURNALS_CHECK_ROW}`] = toPenny(
    totalWhere(() => true, gross) - totalWhere((row) => coded.has(row.account), gross),
  );
  for (const { account, trialBalanceRow, column } of columns) {
    sheet[`${column}${JOURNALS_YEAR_TOTAL_ROW}`] = totalWhere((row) => row.account === account, net);
    const rowTotal = totalWhere((row) => journalTrialBalanceRow(row.account) === trialBalanceRow, net);
    const posted = sum(movements[trialBalanceRow] || []) + (priorPeriodAdjustments[trialBalanceRow] || 0);
    sheet[`${column}${JOURNALS_CHECK_ROW}`] = toPenny(Math.abs(rowTotal - posted));
  }
  return sheet;
}

// ── Bank workbooks ─────────────────────────────────────────────────────────

// Each workbook's month tabs: the receipts and payments totals and each code
// letter's own total. A "BC"-coded entry dated the period's own opening day
// is the account's opening balance, which the workbook takes in A1 rather
// than as a statement line; a "BC"-coded entry any other day is an ordinary
// transfer statement line, the same as any other code (BC also names the
// sibling a Cashaccount.xlsx transfer points at, on every other workbook's
// own tabs -- see BANK_TRANSFER_CODES).
//
// An entry sink, where given, is filled in the same shape with the
// transactions behind each figure.
function bankMonthTotals(scenario, tabs, periodStart, entries) {
  const files = {};
  const emptyMonth = () => ({ receipts: 0, payments: 0, receiptCodes: {}, paymentCodes: {} });
  for (const fileName of Object.values(BANK_ACCOUNT_FILES)) {
    files[fileName] = { opening: 0, months: Object.fromEntries(tabs.map((tab) => [tab, emptyMonth()])) };
    const emptyEntryMonth = () => ({ receipts: new Set(), payments: new Set(), receiptCodes: {}, paymentCodes: {} });
    if (entries) entries[fileName] = { opening: new Set(), months: Object.fromEntries(tabs.map((tab) => [tab, emptyEntryMonth()])) };
  }
  for (const transactions of Object.values(scenario.bank || {})) {
    for (const transaction of transactions) {
      const fileName = BANK_ACCOUNT_FILES[transaction.account || CURRENT_ACCOUNT];
      if (!fileName) continue;
      const file = files[fileName];
      if (isLtdOpeningBankLine(transaction.code, parseDate(transaction.date), periodStart)) {
        file.opening = transaction.amount;
        if (entries) entries[fileName].opening = entriesOf([transaction]);
        continue;
      }
      const tab = SHORT_MONTHS[parseDate(transaction.date).getUTCMonth()];
      const month = file.months[tab];
      if (!month) continue;
      const placement = ltdBankPlacement(fileName, transaction.direction === "in", transaction.code, transaction.amount);
      const receipt = placement.receipt;
      month[receipt ? "receipts" : "payments"] += placement.amount;
      const codes = receipt ? month.receiptCodes : month.paymentCodes;
      codes[transaction.code] = (codes[transaction.code] || 0) + placement.amount;
      if (entries) {
        const monthEntries = entries[fileName].months[tab];
        addEntry(monthEntries, receipt ? "receipts" : "payments", transaction);
        addEntry(receipt ? monthEntries.receiptCodes : monthEntries.paymentCodes, transaction.code, transaction);
      }
    }
  }
  return files;
}

// One bank code's own total for each month of the year, across all four
// workbooks.
function bankCodeMonths(banks, code, side, tabs) {
  return tabs.map((tab) =>
    sum(
      Object.values(banks).map((file) => {
        const month = file.months[tab];
        const codes = side === "receipt" ? month.receiptCodes : month.paymentCodes;
        return codes[code] || 0;
      }),
    ),
  );
}

// ── Fixed Assets schedule ──────────────────────────────────────────────────

// One schedule row per asset, computed the way the sheet's own formulas
// compute it. An asset's depreciation charge is its cost at the class rate,
// capped at the net book value it carries; a disposal drops its net book
// value to nil and pulls its cost and accumulated depreciation into the
// disposal columns.
//
// A row-entry sink, where given, maps each row to the transactions behind it:
// `asset`, the purchase that put a new asset on it, and `disposal`, the sale
// that disposed of it.
function buildSchedule(scenario, rate, depreciationRates, admin, period, rowEntries) {
  const rows = [];
  const entriesFor = (row) => {
    if (rowEntries && !rowEntries.has(row)) rowEntries.set(row, { asset: new Set(), disposal: new Set() });
    return rowEntries?.get(row);
  };
  const usedByClass = {};
  for (const asset of scenario.opening_fixed_assets || []) {
    const layout = SCHEDULE_CLASSES[asset.category];
    if (!layout) continue;
    const car = asset.car === true;
    const blockKey = car ? "car" : asset.category;
    const index = (usedByClass[blockKey] = (usedByClass[blockKey] || 0) + 1) - 1;
    const row = (car ? SCHEDULE_CAR_EXISTING_ROWS : layout.existingRows)[index];
    if (row === undefined) continue;
    rows.push({
      assetClass: asset.category,
      car,
      row,
      acquiredInYear: false,
      openingAsset: asset,
      depreciationRate: asset.depreciation_rate,
      cost: asset.cost,
      depreciationBroughtForward: asset.acc_dep || 0,
      taxWrittenDownValue: asset.tax_wdv || 0,
      specialRate: asset.pool === "special",
      impairment: asset.impairment || 0,
      ...leasedAssetTreatment(scenario, asset.lease_id),
    });
  }

  const usedNewByClass = {};
  let newCarIndex = 0;
  for (const transactions of Object.values(scenario.purchases || {})) {
    for (const transaction of transactions) {
      if (transaction.code !== "fa") continue;
      const car = transaction.asset_class === "car";
      const assetClass = car ? "motor" : (transaction.asset_category ?? SCHEDULE_NEW_ASSET_CLASS);
      const newIndex = (usedNewByClass[assetClass] = (usedNewByClass[assetClass] || 0) + 1) - 1;
      const row = car ? SCHEDULE_CAR_ROWS[newCarIndex++] : SCHEDULE_CLASSES[assetClass].newRows[newIndex];
      if (row === undefined) continue;
      const scheduleRow = {
        assetClass,
        car,
        row,
        acquiredInYear: true,
        depreciationRate: transaction.depreciation_rate,
        specialRate: transaction.pool === "special",
        entryNumber: entryOf(transaction),
        asset_id: transaction.asset_id,
        purchasedOn: serialOf(parseDate(transaction.date)),
        description: transaction.supplier,
        cost: transaction.vat_exempt ? transaction.amount : writerNet(transaction.amount, transactionVatRate(transaction, rate)),
        depreciationBroughtForward: 0,
        taxWrittenDownValue: 0,
      };
      rows.push(scheduleRow);
      addEntry(entriesFor(scheduleRow), "asset", transaction);
    }
  }

  // A lease that starts in the year puts its asset on a new-asset row of its
  // class, after the purchases, with no capital allowance: the lessee claims
  // none on a leased asset. No purchase line brings it, so it carries no entry.
  for (const leaseRow of buildLeases(scenario, period).rows) {
    if (!(leaseRow.AD > 0)) continue;
    const { assetClass } = leaseRow;
    const newIndex = (usedNewByClass[assetClass] = (usedNewByClass[assetClass] || 0) + 1) - 1;
    const row = SCHEDULE_CLASSES[assetClass].newRows[newIndex];
    if (row === undefined) continue;
    rows.push({
      assetClass,
      car: false,
      row,
      acquiredInYear: true,
      leaseID: leaseRow.lease.id,
      ...leasedAssetTreatment(scenario, leaseRow.lease.id),
      purchasedOn: serialOf(parseDate(leaseRow.lease.commencement)),
      description: leaseRow.lease.description,
      cost: leaseRow.AD,
      depreciationBroughtForward: 0,
      taxWrittenDownValue: 0,
    });
  }

  // A disposal attaches to an asset already on the schedule, assets brought
  // forward first, so the sheet's own disposal formulas resolve that row's
  // cost and accumulated depreciation.
  // A sale that names its asset takes that asset's row (pairDisposalsWithAssets).
  const disposalOrder = rows.filter((row) => !row.acquiredInYear).concat(rows.filter((row) => row.acquiredInYear));
  const seated = disposalOrder.map((row) => row.openingAsset ?? row);
  const disposals = [];
  for (const transactions of Object.values(scenario.sales || {})) {
    for (const transaction of transactions) {
      if (transaction.code === "fs" && !transaction.intangible_disposal) disposals.push(transaction);
    }
  }
  const { assetOf } = pairDisposalsWithAssets(disposals, seated);
  for (const transaction of disposals) {
    const asset = assetOf.get(transaction);
    if (!asset) continue;
    const target = disposalOrder[seated.indexOf(asset)];
    target.disposalProceeds = transaction.vat_exempt
      ? transaction.amount
      : writerNet(transaction.amount, transactionVatRate(transaction, rate));
    target.disposedOn = serialOf(parseDate(transaction.date));
    addEntry(entriesFor(target), "disposal", transaction);
  }

  for (const row of rows) {
    // An asset that states its own rate depreciates at it; any other takes its class's rate.
    const statedRate = row.depreciationRate ?? depreciationRates[row.assetClass];
    // A leased asset whose ownership does not pass depreciates over the
    // shorter of the lease term and its useful life (FRS 102 20.53, FRS 105
    // 15.13): column AG holds the term, and H takes the larger rate.
    const ratePercent = row.leaseTermMonths > 0 ? Math.max(statedRate, 12 / row.leaseTermMonths) : statedRate;
    // An impairment (column AB) comes off the carrying amount first, and the
    // year's depreciation is capped at what is left (I = MIN(E*H, G-AB));
    // accumulated depreciation takes both (J = F+I+AB).
    const impairment = row.impairment || 0;
    const netBookValue = row.cost - row.depreciationBroughtForward;
    row.depreciationCharge = row.cost > 0 ? Math.min(row.cost * ratePercent, netBookValue - impairment) : 0;
    row.depreciationCarriedForward = row.cost > 0 ? row.depreciationBroughtForward + row.depreciationCharge + impairment : 0;
    row.disposed = (row.disposalProceeds || 0) > 0;
    row.netBookValueCarriedForward = row.cost > 0 && !row.disposed ? row.cost - row.depreciationCarriedForward : 0;
    row.disposalCost = row.disposed ? row.cost : 0;
    row.disposalDepreciation = row.disposed ? row.depreciationCarriedForward : 0;

    // Land and buildings claim no allowances (their rows carry no allowance
    // formula), and neither does a leased asset the lessee claims none on.
    row.claimsAllowances = row.assetClass !== "land" && !row.noCapitalAllowance;
    const claimRates = {
      investmentAllowancePercent: row.acquiredInYear && row.leaseID === undefined ? admin.G5 : 0,
      writingDownPercent: row.specialRate ? SPECIAL_RATE_WRITING_DOWN_PERCENT : admin.G6,
    };
    const claim = row.claimsAllowances
      ? assetCapitalAllowance(
          {
            acquiredInYear: row.acquiredInYear,
            car: row.car,
            cost: row.cost,
            taxWrittenDownValue: row.taxWrittenDownValue,
            disposalProceeds: row.disposalProceeds || 0,
          },
          claimRates,
        )
      : { investmentAllowance: 0, writingDownAllowance: 0, poolCarriedForward: 0, balancingAllowance: 0, balancingCharge: 0 };
    row.investmentAllowance = claim.investmentAllowance;
    row.leftInPoolBySale = claim.balancingAllowance;
    row.saleAboveTaxValue = claim.balancingCharge;
    // What a sale leaves stays in its pool while the trade goes on, and writes
    // down there (CAA 2001 s.55, s.65).
    row.inPool = row.disposed ? row.leftInPoolBySale : claim.writingDownAllowance + claim.poolCarriedForward;
    row.writingDownPercent = claimRates.writingDownPercent;
  }

  // What the sales of a pool take above their own assets' tax value comes off
  // every asset of the pool by its part, so the rows add up to the one pool.
  for (const specialRate of [true, false]) {
    const pool = rows.filter((row) => (row.specialRate === true) === specialRate);
    const share = Math.max(0, 1 - sum(pool.map((row) => row.saleAboveTaxValue)) / sum(pool.map((row) => row.inPool)));
    for (const row of pool) {
      const left = row.inPool > 0 ? row.inPool * share : 0;
      const claims = !row.acquiredInYear || row.car;
      row.writingDownAllowance = claims ? (left * row.writingDownPercent) / 100 : 0;
      row.poolCarriedForward = claims ? left - row.writingDownAllowance : row.disposed ? 0 : row.inPool;
    }
  }

  return rows;
}

// A block's own totals row: E cost, F depreciation brought forward, G net
// book value brought forward, I the charge for the year, J depreciation
// carried forward, K net book value carried forward, O the tax written-down
// value brought forward, Q the investment allowance, R the writing down
// allowance, S the pool carried forward, V disposal proceeds, W disposal
// cost, X disposal depreciation, Y what the sales leave in the pool, Z what
// they take above the tax value, AI the net book value of the assets that
// claim no allowances.
function scheduleTotals(rows) {
  return {
    E: sum(rows.map((row) => row.cost)),
    F: sum(rows.map((row) => row.depreciationBroughtForward)),
    G: sum(rows.map((row) => row.cost - row.depreciationBroughtForward)),
    I: sum(rows.map((row) => row.depreciationCharge)),
    J: sum(rows.map((row) => row.depreciationCarriedForward)),
    K: sum(rows.map((row) => row.netBookValueCarriedForward)),
    O: sum(rows.map((row) => row.taxWrittenDownValue)),
    Q: sum(rows.map((row) => row.investmentAllowance)),
    R: sum(rows.map((row) => row.writingDownAllowance)),
    S: sum(rows.map((row) => row.poolCarriedForward)),
    V: sum(rows.map((row) => row.disposalProceeds || 0)),
    W: sum(rows.map((row) => row.disposalCost)),
    X: sum(rows.map((row) => row.disposalDepreciation)),
    Y: sum(rows.map((row) => row.leftInPoolBySale)),
    Z: sum(rows.map((row) => row.saleAboveTaxValue)),
    AB: sum(rows.map((row) => row.impairment || 0)),
    // A leased asset the lessee claims no allowances on: its depreciation
    // (AF1) and net book value (AG1).
    AF: sum(rows.filter((row) => row.noCapitalAllowance).map((row) => row.depreciationCharge)),
    AG: sum(rows.filter((row) => row.noCapitalAllowance).map((row) => row.netBookValueCarriedForward)),
    // Every asset that claims no allowances, land and buildings included:
    // the net book value the deferred tax timing difference leaves out (AI1).
    AI: sum(rows.filter((row) => !row.claimsAllowances).map((row) => row.netBookValueCarriedForward)),
  };
}

// A leased asset's treatment on the Schedule. A finance lease that is not a
// long funding lease gets no capital allowances; the lessee's relief follows
// the accounts, so the depreciation is allowable and not added back (SP3/91,
// BLM00010). A long funding lease is the exception: the lessee claims the
// allowances (CAA 2001 s.70A, BLM20000). Unless ownership passes at the end,
// the asset depreciates over the lease term where that is shorter than its
// useful life.
function leasedAssetTreatment(scenario, leaseID) {
  if (leaseID === undefined) return {};
  const lease = (scenario.leases || []).find((entry) => entry.id === leaseID);
  return {
    leaseID,
    noCapitalAllowance: !lease?.long_funding,
    leaseTermMonths: lease && !lease.ownership_passes ? lease.term_months : undefined,
  };
}

function scheduleBlocks(rows) {
  const blocks = {};
  for (const [className, layout] of Object.entries(SCHEDULE_CLASSES)) {
    blocks[className] = {
      layout,
      existing: scheduleTotals(rows.filter((row) => row.assetClass === className && !row.acquiredInYear)),
      newAssets: scheduleTotals(rows.filter((row) => row.assetClass === className && row.acquiredInYear)),
    };
  }
  blocks.allExisting = scheduleTotals(rows.filter((row) => !row.acquiredInYear));
  blocks.allNew = scheduleTotals(rows.filter((row) => row.acquiredInYear));
  blocks.claimed = scheduleTotals(rows.filter((row) => row.claimsAllowances));
  blocks.claimedNew = scheduleTotals(rows.filter((row) => row.claimsAllowances && row.acquiredInYear));
  blocks.leasedWithoutAllowances = scheduleTotals(rows.filter((row) => row.noCapitalAllowance && row.disposed));
  blocks.whole = scheduleTotals(rows);
  return blocks;
}

// ── Intangible assets ──────────────────────────────────────────────────────

// Fixedassets.xlsx Intangibles: one register asset a row, rows 4 to 13, and
// the totals on row 15. Each asset amortises straight line over its useful
// life, ten years when the register states none, from the month it was
// acquired, with a nil residual value and the charge capped at the carrying
// amount. A disposal takes the asset's cost and amortisation out in the year
// and stops the charge at the end of the month before it.
const INTANGIBLE_ROWS = [4, 5, 6, 7, 8, 9, 10, 11, 12, 13];
const INTANGIBLE_TOTAL_ROW = 15;
const INTANGIBLE_DEFAULT_LIFE_YEARS = 10;
const INTANGIBLE_TOTAL_COLUMNS = ["G", "H", "J", "K", "L", "N", "O", "P", "Q", "R", "S", "T"];

function monthIndexOf(date) {
  return date.getUTCFullYear() * 12 + date.getUTCMonth();
}

function buildIntangibles(scenario, period) {
  const assets = scenario.intangible_assets || [];
  if (assets.length > INTANGIBLE_ROWS.length) {
    throw new Error(
      `The book's register holds ${assets.length} intangible assets; the Intangibles sheet has ${INTANGIBLE_ROWS.length} rows`,
    );
  }
  const rows = assets.map((asset, index) => {
    const cost = asset.cost || 0;
    const broughtForward = asset.acc_amort || 0;
    const acquired = parseDate(asset.acquired);
    const disposed = asset.disposed ? parseDate(asset.disposed) : null;
    const life = asset.life > 0 ? asset.life : INTANGIBLE_DEFAULT_LIFE_YEARS;
    const acquiredInYear = acquired.getTime() >= period.start.getTime();
    // The sheet's own month count: MAX(start, first of the acquisition month)
    // to the year end, or to the last day of the month before a disposal.
    const firstMonth = Math.max(monthIndexOf(period.start), monthIndexOf(acquired));
    const lastMonth = disposed ? monthIndexOf(disposed) - 1 : monthIndexOf(period.yearEnd);
    const months = cost > 0 ? Math.max(0, lastMonth - firstMonth + 1) : 0;
    const charge = cost > 0 ? Math.min((cost / life / 12) * months, cost - broughtForward) : 0;
    const isDisposed = cost > 0 && Boolean(disposed);
    const disposalCost = isDisposed ? cost : 0;
    const amortisationOnDisposal = isDisposed ? broughtForward + charge : 0;
    const carriedForward = broughtForward + charge - amortisationOnDisposal;
    return {
      row: INTANGIBLE_ROWS[index],
      asset,
      G: cost,
      H: broughtForward,
      J: asset.proceeds || 0,
      K: cost > 0 && !acquiredInYear ? cost : 0,
      L: cost > 0 && acquiredInYear ? cost : 0,
      M: months,
      N: charge,
      O: disposalCost,
      P: amortisationOnDisposal,
      Q: carriedForward,
      R: cost - disposalCost - carriedForward,
      S: isDisposed ? cost - broughtForward - charge - (asset.proceeds || 0) : 0,
      // Amortisation of an intangible other than goodwill is relieved as it is
      // debited (CTA 2009 Part 8), so the tax computation does not add it
      // back. An asset whose kind is not marked is taken as goodwill.
      T: asset.kind === "other" ? charge : 0,
    };
  });
  const totals = Object.fromEntries(INTANGIBLE_TOTAL_COLUMNS.map((column) => [column, sum(rows.map((row) => row[column]))]));
  const sheet = { E1: serialOf(period.start), G1: serialOf(period.yearEnd) };
  for (const column of INTANGIBLE_TOTAL_COLUMNS) sheet[`${column}${INTANGIBLE_TOTAL_ROW}`] = totals[column];
  return { rows, totals, sheet };
}

/**
 * Each intangible asset's figures for the year, beside the register entry it
 * holds: cost (G), amortisation brought forward (H), the charge (N), the cost
 * and amortisation taken out on a disposal (O, P), amortisation carried
 * forward (Q), net book value (R) and the loss on disposal (S).
 * @param {Object} book
 * @param {Object} scenario - diyaGlToScenario's output
 * @returns {Array<Object>}
 */
export function ltdIntangibleRows(book, scenario) {
  return buildIntangibles(scenario, periodFrom(book)).rows;
}

// ── Payroll ────────────────────────────────────────────────────────────────

// One month tab's payslip entries, in the order the writer fills the block.
function payrollEntriesByTab(scenario, tabs) {
  const buckets = Object.fromEntries(tabs.map((tab) => [tab, []]));
  for (const [monthKey, entries] of Object.entries(scenario.payroll || {})) {
    const tab = SHORT_MONTHS.find((month) => month.toLowerCase() === monthKey);
    if (tab === undefined || buckets[tab] === undefined) continue;
    buckets[tab].push(...entries);
  }
  return buckets;
}

// A month's payslips summed. `keep` picks the payslips a bucket counts, which
// is how the employees' and directors' halves of the month are told apart.
function payrollByTab(entriesByTab, keep = () => true) {
  const buckets = {};
  for (const [tab, allEntries] of Object.entries(entriesByTab)) {
    const entries = allEntries.filter((entry) => keep(entry));
    buckets[tab] = entries.reduce(
      (sums, entry) => ({
        grossPay: sums.grossPay + (entry.grossPay || 0),
        incomeTax: sums.incomeTax + (entry.incomeTax || 0),
        employeeNI: sums.employeeNI + (entry.employeeNI || 0),
        employerNI: sums.employerNI + (entry.employerNI || 0),
        studentLoan: sums.studentLoan + (entry.studentLoan || 0),
        otherDeductions: sums.otherDeductions + (entry.otherDeductions || 0),
        pensionEmployer: sums.pensionEmployer + (entry.pensionEmployer || 0),
        class1ANI: sums.class1ANI + (entry.class1ANI || 0),
        recoverableStatutoryPay:
          sums.recoverableStatutoryPay + (entry.statutoryPayKind && entry.statutoryPayKind !== "SSP" ? entry.statutoryPay : 0),
      }),
      {
        grossPay: 0,
        incomeTax: 0,
        employeeNI: 0,
        employerNI: 0,
        studentLoan: 0,
        otherDeductions: 0,
        pensionEmployer: 0,
        class1ANI: 0,
        recoverableStatutoryPay: 0,
      },
    );
  }
  return buckets;
}

// The row each payroll month opens on, with the tax week and the days from
// 6 April that put it there.
function payrollMonthStarts() {
  const starts = [];
  let weeksBefore = 0;
  for (let month = 1; month <= 12; month++) {
    const daysBefore = weeksBefore === 0 ? 0 : PAYROLL_FIRST_WEEK_DAYS + (weeksBefore - 1) * 7;
    starts.push({ month, row: PAYSLIPS_CALENDAR_FIRST_ROW + daysBefore, daysBefore, week: weeksBefore + 1 });
    weeksBefore += PAYROLL_WEEKS_PER_MONTH[month - 1];
  }
  return starts;
}

// ── The engine ─────────────────────────────────────────────────────────────

// Every figure the package holds, in two parts: `results`, the cells the
// reconciliation reads, and `linkCells`, the leaf cells a sibling workbook's
// external link addresses and nothing else does. Both come off the same run,
// so a cell in each carries the same value.
function computeLtd(book, bookLines, taxData, scenario, attribution) {
  const lines = withLoanYearEndLines(book, bookLines);
  const rate = scenario?.metadata?.vat_registered === false ? 0 : VAT_RATE;
  // The Flat Rate Scheme marker on each Sales month tab (nil off the scheme);
  // where it is set the month's Purchases rate cell G2 reads nil.
  const flatRateMarkers = vatFlatRates(scenario);
  const linkCells = {};
  const link = (key, cells) => Object.assign((linkCells[key] ||= {}), cells);
  const period = periodFrom(book);
  const tabs = period.tabs;
  const results = {};

  const admin = buildAdmin(taxData, period, scenario.business?.associated_companies ?? 0, rate);
  results.Admin = admin;
  link("Admin", { ...linkOnlyCells(adminDateChain(period), admin), N11: admin.B32 });

  const salesByTab = bucketByTab(scenario.sales, tabs);
  const purchasesByTab = bucketByTab(scenario.purchases, tabs);
  const salesMonths = {};
  const purchaseMonths = {};
  const salesEntries = attribution ? {} : null;
  const purchaseEntries = attribution ? {} : null;
  for (const [index, tab] of tabs.entries()) {
    const purchasesRate = flatRateMarkers[index] > 0 ? 0 : rate;
    if (attribution) {
      salesEntries[tab] = {};
      purchaseEntries[tab] = {};
    }
    salesMonths[tab] = journalMonthTotals(salesByTab[tab], rate, SALES_ANALYSIS_COLUMNS, "a", SALES_CIS_COLUMN, salesEntries?.[tab]);
    purchaseMonths[tab] = journalMonthTotals(
      purchasesByTab[tab],
      purchasesRate,
      PURCHASE_ANALYSIS_COLUMNS,
      "g",
      PURCHASES_CIS_COLUMN,
      purchaseEntries?.[tab],
    );
    purchaseMonths[tab].I1 = vatBearingNet(purchasesByTab[tab], purchasesRate, purchaseEntries?.[tab]);
    results[`Sales.xlsx!${tab}`] = {
      G1: salesMonths[tab].G1,
      G2: salesMonths[tab].G2,
      H1: salesMonths[tab].H1,
      T1: salesMonths[tab].T1,
      U1: salesMonths[tab].U1,
    };
    results[`Purchases.xlsx!${tab}`] = {
      G1: purchaseMonths[tab].G1,
      G2: purchaseMonths[tab].G2,
      H1: purchaseMonths[tab].H1,
      I1: purchaseMonths[tab].I1,
      O1: purchaseMonths[tab].O1,
      R1: purchaseMonths[tab].R1,
      S1: purchaseMonths[tab].S1,
      AI1: purchaseMonths[tab].AI1,
    };
    link(`Sales.xlsx!${tab}`, linkOnlyCells(salesMonths[tab], results[`Sales.xlsx!${tab}`]));
    link(`Purchases.xlsx!${tab}`, linkOnlyCells(purchaseMonths[tab], results[`Purchases.xlsx!${tab}`]));
  }
  // A Sales tab's flat-rate cell holds the book's flat rate on the first tab
  // (empty off the scheme) and reads the tab before it after that, until a tab
  // where the percentage changes. The opening ledgers echo the first tab, the
  // closing debtors the last and the closing creditors the one before it.
  if (flatRateMarkers[0] > 0) link(`Sales.xlsx!${tabs[0]}`, { G4: flatRateMarkers[0] });
  for (const [index, tab] of tabs.entries()) if (index > 0) link(`Sales.xlsx!${tab}`, { G4: flatRateMarkers[index] });
  for (const [ledger, index] of [
    ["OpeningDebtors", 0],
    ["ClosingDebtors", 11],
  ]) {
    link(`Sales.xlsx!${ledger}`, { G2: salesMonths[tabs[index]].G2, G4: flatRateMarkers[index] });
  }
  for (const [ledger, index] of [
    ["OpeningCreditors", 0],
    ["ClosingCreditors", 10],
  ]) {
    link(`Purchases.xlsx!${ledger}`, { G2: purchaseMonths[tabs[index]].G2 });
  }
  const salesMonthly = (column) => tabs.map((tab) => salesMonths[tab][`${column}1`] || 0);
  const purchasesMonthly = (column) => tabs.map((tab) => purchaseMonths[tab][`${column}1`] || 0);

  const bankEntries = attribution ? {} : null;
  const banks = bankMonthTotals(scenario, tabs, period.start, bankEntries);
  for (const [fileName, file] of Object.entries(banks)) {
    let balance = file.opening;
    let openingOfLastMonth = balance;
    for (const tab of tabs) {
      openingOfLastMonth = balance;
      const month = file.months[tab];
      balance = balance + month.receipts - month.payments;
      const layout = BANK_LAYOUTS[fileName];
      link(`${fileName}!${tab}`, {
        [`${layout.receipt.amount}1`]: month.receipts,
        [`${layout.payment.amount}1`]: month.payments,
        ...Object.fromEntries(layout.receiptColumns.map(([code, column]) => [`${column}1`, month.receiptCodes[code] || 0])),
        ...Object.fromEntries(layout.paymentColumns.map(([code, column]) => [`${column}1`, month.paymentCodes[code] || 0])),
      });
    }
    results[`${fileName}!${tabs[11]}`] = { A1: openingOfLastMonth, A2: balance };
  }

  const depreciationRates = depreciationRatesOf(taxData);
  const openingBalance = scenario.opening_balance || {};
  const scheduleRowEntries = attribution ? new Map() : null;
  const scheduleRows = buildSchedule(scenario, rate, depreciationRates, admin, period, scheduleRowEntries);
  const blocks = scheduleBlocks(scheduleRows);
  const scheduleSheet = buildScheduleSheet(blocks, openingBalance, depreciationRates);
  // The reconciliation checks pin a disposal's WDA and what the sale
  // leaves in the pool against the first existing motor row directly, not just the class
  // total, so that row's own O/R/S/V/Y cells need a value here too.
  const firstMotorRow = SCHEDULE_CLASSES.motor.existingRows[0];
  const motorRow = scheduleRows.find((row) => row.row === firstMotorRow && !row.acquiredInYear);
  if (motorRow) {
    scheduleSheet[`O${firstMotorRow}`] = motorRow.taxWrittenDownValue;
    scheduleSheet[`R${firstMotorRow}`] = motorRow.writingDownAllowance;
    scheduleSheet[`S${firstMotorRow}`] = motorRow.poolCarriedForward;
    if (motorRow.disposalProceeds !== undefined) scheduleSheet[`V${firstMotorRow}`] = motorRow.disposalProceeds;
    if (motorRow.disposed) scheduleSheet[`Y${firstMotorRow}`] = motorRow.leftInPoolBySale;
  }
  results["Fixedassets.xlsx!Schedule"] = scheduleSheet;
  link("Fixedassets.xlsx!Schedule", scheduleLinkCells(blocks, scheduleRows));
  // The workbook's own tie-out between the schedule and the two ledgers. E11
  // re-sums the schedule's New-asset cost totals (E6:E10 = Schedule E64, E75,
  // E83, E94, E108) and K11 the disposal proceeds on both halves of each
  // class (K6:K10 = Schedule V11+V64 and so on down). E13 and K13 read the
  // ledgers' own annual fixed asset totals across a leaf-to-leaf link
  // ([2]Mar!AI2 and [3]Mar!U2), and E15/K15 are the differences the sheet
  // prints. Each side has to come off its own source: deriving both from the
  // ledger leaves the difference nil whatever the schedule holds.
  const purchasesFixedAssetTotal = sum(purchasesMonthly("AI"));
  const salesFixedAssetTotal = sum(salesMonthly("U"));
  link(`Purchases.xlsx!${tabs[11]}`, { AI2: purchasesFixedAssetTotal });
  link(`Sales.xlsx!${tabs[11]}`, { U2: salesFixedAssetTotal });
  // The lease assets on the new-asset rows came from no purchase, so E11
  // leaves them out (E11 = SUM(E6:E10) - Leases AD15).
  const leases = buildLeases(scenario, period);
  results["Fixedassets.xlsx!Leases"] = leases.sheet;
  const purchasedNewAssets = blocks.allNew.E - leases.totals.AD;
  results["Fixedassets.xlsx!FAreconciliation"] = {
    E11: purchasedNewAssets,
    E13: purchasesFixedAssetTotal,
    E15: purchasesFixedAssetTotal - purchasedNewAssets,
    K11: blocks.whole.V,
    K13: salesFixedAssetTotal,
    K15: salesFixedAssetTotal - blocks.whole.V,
  };
  const hp = buildHirePurchase(scenario, period);
  results["Fixedassets.xlsx!HPfinance"] = hp.sheet;
  const intangibles = buildIntangibles(scenario, period);
  results["Fixedassets.xlsx!Intangibles"] = intangibles.sheet;

  const payrollEntries = payrollEntriesByTab(scenario, tabs);
  const payslipLinesByTab = Object.fromEntries(tabs.map((tab) => [tab, payslipLines(scenario.employees || [], payrollEntries[tab] || [])]));
  const isDirectorsLine = (entry) => isDirectorsPayslip(scenario.employees || [], entry);
  const payroll = payrollByTab(payrollEntries);
  const employeePayroll = payrollByTab(payrollEntries, (entry) => !isDirectorsLine(entry));
  const directorPayroll = payrollByTab(payrollEntries, isDirectorsLine);
  // Each month tab recovers its statutory pay but SSP from HMRC (G1), at the
  // payroll year's rate with or without Small Employers' Relief; the Employer
  // Payment Summaries set the Employment Allowance used and the CIS
  // deductions suffered off against PAYE.
  for (const tab of tabs) {
    const setOffs = (scenario.payroll_set_offs || {})[tab.toLowerCase()] || {};
    const recoverable = payroll[tab].recoverableStatutoryPay;
    payroll[tab].recovered =
      recoverable === 0
        ? 0
        : recoverable * statutoryPayRecoveryRate(payrollYearOf(taxData, period), scenario.small_employers_relief === true);
    payroll[tab].employmentAllowance = setOffs.employmentAllowance || 0;
    payroll[tab].cisSetOff = setOffs.cisSetOff || 0;
  }
  results.WagesInterface = buildWagesInterface(payroll, employeePayroll, directorPayroll, tabs);
  const yearStart = payrollYearStart(payrollYearOf(taxData, period));
  results["Payslips.xlsx!Payment"] = buildPayslipsPayment(payroll, yearStart);
  results["Payslips.xlsx!Admin"] = buildPayslipsCalendar(taxData, period, tabs);
  for (const monthIndex of PAYSLIPS_DIRECTLY_READ_MONTH_INDEXES) {
    const monthTab = buildPayslipsMonthTab(monthIndex, payslipLinesByTab[tabs[monthIndex]], payrollEntries[tabs[monthIndex]] || []);
    addPayslipsWeeklyRemnants(monthTab, monthIndex);
    results[`Payslips.xlsx!${tabs[monthIndex]}`] = monthTab;
  }
  // Every month tab opens its monthly payroll block with the day the month it
  // is named for begins, and carries its own whole-month totals on row 1 for
  // the PAYE schedule to read, so all twelve carry those cells whether the
  // reconciliation reads the rest of the tab or not.
  for (let monthIndex = 0; monthIndex < 12; monthIndex++) {
    const tab = tabs[monthIndex];
    const key = `Payslips.xlsx!${tab}`;
    if (!results[key]) results[key] = {};
    results[key][payslipsPeriodStartCell(monthIndex)] = serialOf(payslipsMonthPeriod(period.start, monthIndex, yearStart).first);
    results[key][PAYE_SCHEDULE_MONTH_TAB_CELLS.employerNI] = payroll[tab].employerNI;
    results[key][PAYE_SCHEDULE_MONTH_TAB_CELLS.employeeNI] = payroll[tab].employeeNI;
    results[key][PAYE_SCHEDULE_MONTH_TAB_CELLS.incomeTax] = payroll[tab].incomeTax;
    results[key][PAYE_SCHEDULE_MONTH_TAB_CELLS.studentLoan] = payroll[tab].studentLoan;
    // Row 1 also totals the month's gross pay, its statutory pay and its
    // other deductions, and row 2 is the directors' block below it.
    link(key, {
      G1: payroll[tab].recovered,
      M1: payroll[tab].grossPay,
      Q1: payroll[tab].otherDeductions,
      M2: directorPayroll[tab].grossPay,
      N2: directorPayroll[tab].incomeTax,
      O2: directorPayroll[tab].employeeNI,
      P2: directorPayroll[tab].studentLoan,
      Q2: directorPayroll[tab].otherDeductions,
      T2: directorPayroll[tab].employerNI,
    });
  }
  // The writer only points F3 and F4 at a real month when the book has
  // payroll to print (app/products/ltd.js's cellWrites), so a book with none
  // leaves the sheet's own shipped default in place rather than the period
  // this function otherwise asks for.
  results[`Payslips.xlsx!${PAYSLIP_PRINT_SHEET}`] = scenario.payroll
    ? buildPayslipsPrintPage(PAYSLIP_PRINT_PERIOD, tabs, payrollEntries)
    : {
        [PAYSLIP_PRINT_CELLS.tab]: PAYSLIP_PRINT_DEFAULT_TAB,
        [PAYSLIP_PRINT_CELLS.blockRow]: PAYSLIP_PRINT_DEFAULT_BLOCK_ROW,
        [PAYSLIP_PRINT_CELLS.heading]: PAYSLIP_PRINT_DEFAULT_HEADING,
        [PAYSLIP_PRINT_CELLS.periodNumber]: PAYSLIP_PRINT_DEFAULT_PERIOD,
      };

  const companySecretary = buildCompanySecretary(scenario);
  Object.assign(results, companySecretary);
  const boardMeeting = companySecretary["Companysecretary.xlsx!Boardmeeting"] || {};
  const dividendDeclared = boardMeeting.E4 || 0;
  const shareIssue = boardMeeting.E6 || 0;
  const register = companySecretary["Companysecretary.xlsx!RegisterofMembers"] || {};
  const shareCapitalNotPaid = register.H1 || 0;

  const stock = buildStock(scenario, openingBalance, rate, salesMonthly("O"), purchasesMonthly("O"));
  results.Stock = stock.sheet;
  results.OpenAccounts = buildOpenAccounts(book, scenario, openingBalance);
  link("OpenAccounts", openingFixedAssetCells(openingBalance));

  const journalEntries = attribution ? {} : null;
  const journals = journalMonthsByRow(lines, tabs, journalEntries);
  const priorPeriodAdjustmentEntries = attribution ? {} : null;
  const priorPeriodAdjustments = priorPeriodAdjustmentsByRow(lines, priorPeriodAdjustmentEntries);
  const journalRows = inYearJournalRows(lines);
  results[JOURNALS_SHEET] = buildJournals(journalRows, journals, priorPeriodAdjustments);

  const trialBalance = buildTrialBalance({
    journals,
    priorPeriodAdjustments,
    openingBalance,
    salesMonthly,
    purchasesMonthly,
    banks,
    payroll,
    employeePayroll,
    directorPayroll,
    blocks,
    intangibles: intangibles.totals,
    leases: leases.totals,
    stock,
    tabs,
    hp,
    dividendDeclared,
    shareIssue,
    shareCapitalNotPaid,
  });

  const monthlyPl = buildMonthlyProfitAndLoss(trialBalance, tabs);
  const publishedPl = buildPublishedProfitAndLoss(
    trialBalance,
    monthlyPl,
    admin,
    scenario.prior_year_profit_and_loss || {},
    results.OpenAccounts.E48,
  );
  const corporationTax = buildCorporationTax({
    admin,
    trialBalance,
    blocks,
    publishedPl,
    openAccounts: results.OpenAccounts,
    accountsFramework: accountsFrameworkLabel(book),
    intangibles: intangibles.totals,
  });

  // The tax charge closes the books: the trial balance's corporation tax rows
  // read it, the published P&L reads those rows back, and the retained profit
  // that leaves is the reserve movement. That is the order the workbook's own
  // recalculation takes.
  trialBalance.EJ35 = trialBalance.corporationTaxCreditorBeforeCharge - corporationTax.K35 + trialBalance.EH35;
  trialBalance.EJ47 = corporationTax.K35;
  // Deferred tax (FRS 102 section 29): the provision CorporationTax K43
  // closes row 45, and the charge is the provision less the opening (row 50).
  trialBalance.EH45 = -corporationTax.K43 - trialBalance.D45;
  trialBalance.EJ45 = trialBalance.D45 + trialBalance.EH45;
  trialBalance.EH50 = corporationTax.K43 + trialBalance.D45;
  trialBalance.EJ50 = trialBalance.EH50;
  publishedPl.F50 = trialBalance.EJ47 + trialBalance.EJ50;
  publishedPl.F51 = publishedPl.F49 - publishedPl.F50;
  publishedPl.F52 = trialBalance.EJ48;
  publishedPl.F54 = publishedPl.F51 - publishedPl.F52;
  trialBalance.EJ43 = trialBalance.retainedEarningsBroughtForward - publishedPl.F54;
  trialBalance.EJ49 = publishedPl.F54;
  trialBalance.EJ91 = sum(AUDIT_ROWS.map((row) => trialBalance[`EJ${row}`] || 0));

  results["MnthP&L"] = monthlyPl;
  results.TrialBalance = trialBalanceReads(trialBalance);
  results.CorporationTax = corporationTaxReads(corporationTax);
  results.CT600 = buildCt600(corporationTax, monthlyPl, admin);
  results["PubP&L"] = publishedPl;
  results.PubBalSht = buildPublishedBalanceSheet(trialBalance, admin);
  results.PubNotes = buildPublishedNotes(blocks, trialBalance, corporationTax, admin, depreciationRates, intangibles.totals);
  results.Report = buildDirectorsReport(publishedPl, results.PubBalSht, companySecretary);

  Object.assign(results, buildVatReturns(salesMonths, purchaseMonths, period, scenario, rate));

  const mileageRate = taxData.mileage?.higher_rate_pence ?? 0;
  for (const sheet of EXPENSES_FORM_MONTHS) results[`expensesform.xlsx!${sheet}`] = { C30: mileageRate };

  Object.assign(results, buildSalesInvoice(scenario, rate, taxData));

  if (attribution) {
    attributeLtdResults(attribution, {
      results,
      scenario,
      rate,
      tabs,
      trialBalance,
      salesEntries,
      purchaseEntries,
      bankEntries,
      payrollEntries,
      isDirectorsLine,
      payslipLinesByTab,
      scheduleRows,
      scheduleRowEntries,
      openingBalance,
      journalRows,
      journalEntries,
      priorPeriodAdjustmentEntries,
    });
  }

  const workings = {
    blocks,
    intangibles: intangibles.totals,
    leases: { rows: leases.rows, totals: leases.totals },
    stock,
    hp,
    dividendDeclared,
    corporationTaxCharge: corporationTax.K35,
  };
  return { results, linkCells, trialBalance, workings };
}

/**
 * The cells the reconciliation reads.
 * @param {Object} book
 * @param {Array} lines
 * @param {Object} taxData
 * @param {Object} scenario
 * @param {Object} [attribution] - filled in place with the entryNumbers behind each cell (entry-attribution.js)
 * @returns {Object} { "SheetName": { "CellRef": value } }
 */
function depreciationRatesOf(taxData) {
  return {
    land: taxData.depreciation?.land_and_property ?? 0,
    plant: taxData.depreciation?.plant_and_machinery ?? 0,
    fixtures: taxData.depreciation?.fixtures_and_fittings ?? 0,
    computer: taxData.depreciation?.computer_equipment ?? 0,
    motor: taxData.depreciation?.motor_vehicles ?? 0,
  };
}

/**
 * Each Schedule row's own figures, beside the asset it holds: an asset
 * brought forward (openingAsset, one of scenario.opening_fixed_assets) or the
 * purchase line that bought it in the year (entryNumber). Rolling a book
 * forward reads its carried forward cost, depreciation and tax written-down
 * value from here.
 * @param {Object} book
 * @param {Object} taxData
 * @param {Object} scenario - diyaGlToScenario's output
 * @returns {Array<Object>} the rows buildSchedule computes
 */
export function ltdScheduleRows(book, taxData, scenario) {
  const rate = scenario?.metadata?.vat_registered === false ? 0 : VAT_RATE;
  const admin = buildAdmin(taxData, periodFrom(book), scenario.business?.associated_companies ?? 0, rate);
  return buildSchedule(scenario, rate, depreciationRatesOf(taxData), admin, periodFrom(book));
}

/**
 * Each donation to charity of the year with its own day: the purchases the
 * donations column takes, net of VAT as the sheet takes them, and the journal
 * lines on the account. They add up to the year's figure, MnthP&L B37.
 * @param {Array} lines - the posted lines the year counts
 * @param {Object} scenario - diyaGlToScenario's output
 * @returns {Array<{ date: Date, amount: number }>}
 */
export function ltdDonations(lines, scenario) {
  const rate = scenario?.metadata?.vat_registered === false ? 0 : VAT_RATE;
  const bought = Object.values(scenario.purchases ?? {})
    .flat()
    .filter((transaction) => transaction.code?.toLowerCase() === DONATIONS_CODE)
    .map((transaction) => ({
      date: parseDate(transaction.date),
      amount: sheetNet(transaction.amount, transactionVatRate(transaction, rate)),
    }));
  const journalled = lines
    .filter((line) => postsAsInYearJournal(line, lines) && !isPriorPeriodAdjustment(line))
    .filter((line) => journalTrialBalanceRow(line.accountMainID) === TRIAL_BALANCE_DONATIONS_ROW)
    .map((line) => ({ date: parseDate(line.postingDate), amount: line.debitCreditCode === "D" ? line.amount : -line.amount }));
  return [...bought, ...journalled];
}

export function calculateLtdResults(book, lines, taxData, scenario, attribution) {
  return computeLtd(book, lines, taxData, scenario, attribution).results;
}

/**
 * The whole trial balance after the tax charge and the close, every row and
 * not only the cells the reconciliation reads, with the register figures it
 * took in: the asset schedule's blocks, the stock sheet, the hire purchase
 * sheet, the dividend the board declared and the corporation tax charge.
 * @param {Object} book
 * @param {Array} lines
 * @param {Object} taxData
 * @param {Object} scenario - diyaGlToScenario's output
 * @returns {{trialBalance: Object, workings: Object}}
 */
export function calculateLtdTrialBalance(book, lines, taxData, scenario) {
  const { trialBalance, workings } = computeLtd(book, lines, taxData, scenario);
  return { trialBalance, workings };
}

// Every cell a sibling workbook's link addresses, on top of the report's
// cells. The link-cache refresh reads its figures from here.
export function calculateLtdCells(book, lines, taxData, scenario) {
  const { results, linkCells } = computeLtd(book, lines, taxData, scenario);
  const cells = Object.fromEntries(Object.entries(results).map(([key, sheet]) => [key, { ...sheet }]));
  for (const [key, sheet] of Object.entries(linkCells)) Object.assign((cells[key] ||= {}), sheet);
  return cells;
}

// ── Admin ──────────────────────────────────────────────────────────────────

// Everything the generator injects from the tax-year data, plus the period
// dates the whole book hangs off. The corporation tax rows split the period
// at 31 March: L6 is the period start, N6 the earlier of the first financial
// year's end and the period end, L7 the day after and N7 the period end.
function buildAdmin(taxData, period, associatedCompanies, vatRate) {
  const capitalAllowances = taxData.capital_allowances || {};
  const depreciation = taxData.depreciation || {};
  const mileage = taxData.mileage || {};
  const vat = taxData.vat || {};

  const yearEndSerial = serialOf(period.yearEnd);
  const periodStartSerial = serialOf(period.start);
  const financialYears = financialYearsInPeriod(period.coveredStart, period.yearEnd);
  const fileFinancialYear = financialYearNumber(period.yearEnd);

  // What each tax row's own financial year charges by. The two rows differ
  // whenever the period reaches back over 1 April into a year that charged
  // differently.
  const rowRates = financialYears.years.map((financialYear) =>
    financialYearRatesFor(taxData, financialYear.year, fileFinancialYear, financialYear.days),
  );

  return {
    B9: periodStartSerial,
    B32: yearEndSerial,
    F21: yearEndSerial,
    P6: rowRates[0].smallProfitsRatePercent,
    R6: rowRates[0].mainRatePercent,
    S6: rowRates[0].marginalReliefFraction,
    T6: rowRates[0].lowerLimit,
    U6: rowRates[0].upperLimit,
    P7: rowRates[1].smallProfitsRatePercent,
    R7: rowRates[1].mainRatePercent,
    S7: rowRates[1].marginalReliefFraction,
    T7: rowRates[1].lowerLimit,
    U7: rowRates[1].upperLimit,
    P14: associatedCompanies,
    G5: Math.round(capitalAllowances.annual_investment_allowance * 100),
    G6: mainWritingDownPercent(taxData, period.start, period.yearEnd),
    G7: Math.round(capitalAllowances.annual_investment_allowance * 100),
    G8: mainWritingDownPercent(taxData, period.start, period.yearEnd),
    G15: depreciation.land_and_property,
    G16: depreciation.plant_and_machinery,
    G17: depreciation.fixtures_and_fittings,
    G18: depreciation.computer_equipment,
    G19: depreciation.motor_vehicles,
    N16: mileage.higher_rate_limit,
    O16: mileage.higher_rate_pence,
    N17: mileage.lower_rate_start,
    O17: mileage.lower_rate_pence,
    M19: vatRate === 0 ? 0 : Math.round(vat.standard_rate * 100),
    M21: vatRate === 0 ? 0 : Math.round(vat.standard_rate * 100),
    K6: financialYears.years[0].year,
    K7: financialYears.years[1].year,
    L6: serialOf(period.coveredStart),
    L7: serialOf(financialYears.years[1].start),
    N6: serialOf(financialYears.years[0].end),
    N7: yearEndSerial,
  };
}

// Every row of the chain: an even row is a month end and the odd row under
// it the day the next month opens.
function adminDateChain(period) {
  const chain = {};
  for (let row = ADMIN_DATE_CHAIN_FIRST_ROW; row <= ADMIN_DATE_CHAIN_LAST_ROW; row++) {
    chain[`B${row}`] = row % 2 === 0 ? serialOf(period.adminMonthEnd(row)) : chain[`B${row - 1}`] + 1;
  }
  return chain;
}

// The opening cost and depreciation the opening balance sheet splits across
// row 13, one column a class, for the classes the book carries a figure for.
function openingFixedAssetCells(openingBalance) {
  const cells = {};
  const cost = openingBalance.fixed_asset_cost || {};
  const depreciation = openingBalance.fixed_asset_depreciation || {};
  for (const [assetClass, columns] of Object.entries(OPENING_FIXED_ASSET_COLUMNS)) {
    if (cost[assetClass] !== undefined) cells[`${columns.cost}13`] = cost[assetClass];
    if (depreciation[assetClass] !== undefined) cells[`${columns.depreciation}13`] = depreciation[assetClass];
  }
  return cells;
}

// ── Fixed Assets schedule sheet ────────────────────────────────────────────

// The schedule cells only the Financialaccounts corporation tax page reads:
// each class's writing down allowance on the existing block, the investment
// allowance an asset bought in the year claims, and the date, description and
// cost the writer put on that asset's row. A new-asset row with no asset on
// it stays on the sheet's own blank branch. The page also adds up the disposals
// of the leased assets with no allowances, over every row the marker (AF) can
// stand on: V the proceeds, W the cost and X the depreciation.
function scheduleLinkCells(blocks, rows) {
  const cells = {};
  for (const className of SCHEDULE_ALLOWANCE_CLASSES) {
    const layout = SCHEDULE_CLASSES[className];
    cells[`R${layout.existingTotalRow}`] = blocks[className].existing.R;
    for (const row of layout.newRows) {
      cells[`Q${row}`] = rows.find((asset) => asset.row === row)?.investmentAllowance ?? SHEET_BLANK;
    }
  }
  for (const row of SCHEDULE_CAR_ROWS) cells[`R${row}`] = rows.find((asset) => asset.row === row)?.writingDownAllowance ?? SHEET_BLANK;
  for (const asset of rows) {
    if (!asset.acquiredInYear) continue;
    cells[`B${asset.row}`] = asset.purchasedOn;
    cells[`E${asset.row}`] = asset.cost;
    if (asset.description !== undefined) cells[`C${asset.row}`] = asset.description;
  }
  const assetRows = [
    ...Object.values(SCHEDULE_CLASSES).flatMap(({ existingRows, newRows }) => [...existingRows, ...newRows]),
    ...SCHEDULE_CAR_EXISTING_ROWS,
    ...SCHEDULE_CAR_ROWS,
  ];
  for (const row of assetRows) {
    const asset = rows.find((candidate) => candidate.row === row);
    cells[`W${row}`] = asset?.disposed ? asset.disposalCost : SHEET_BLANK;
    cells[`X${row}`] = asset?.disposed ? asset.disposalDepreciation : SHEET_BLANK;
    if (asset?.disposed) cells[`V${row}`] = asset.disposalProceeds;
    if (asset?.noCapitalAllowance) cells[`AF${row}`] = 1;
  }
  for (const [className, layout] of Object.entries(SCHEDULE_CLASSES)) {
    cells[`V${layout.existingTotalRow}`] = blocks[className].existing.V;
    cells[`V${layout.newTotalRow}`] = blocks[className].newAssets.V;
  }
  for (const column of ["V", "W", "X"]) cells[`${column}57`] = blocks.allExisting[column];
  cells.O1 = blocks.whole.O;
  cells.O11 = blocks.land.existing.O;
  return cells;
}

function buildScheduleSheet(blocks, openingBalance, depreciationRates) {
  const sheet = {};
  for (const [className, layout] of Object.entries(SCHEDULE_CLASSES)) {
    const block = blocks[className];
    for (const column of ["E", "F", "I", "W", "X"]) {
      sheet[`${column}${layout.existingTotalRow}`] = block.existing[column];
      sheet[`${column}${layout.newTotalRow}`] = block.newAssets[column];
    }
    // The impairment column runs on the assets brought forward only.
    sheet[`AB${layout.existingTotalRow}`] = block.existing.AB;
    sheet[layout.rateCell] = depreciationRates[className];

    const openingCost = openingBalance.fixed_asset_cost?.[layout.openingKey] || 0;
    const openingDepreciation = openingBalance.fixed_asset_depreciation?.[layout.openingKey] || 0;
    const agrees = block.existing.E - block.existing.F === openingCost - openingDepreciation;
    sheet[`B${layout.existingTotalRow}`] = agrees
      ? `Existing ${layout.label}`
      : className === "computer"
        ? SCHEDULE_COMPUTER_DISAGREEMENT_TEXT
        : SCHEDULE_DISAGREEMENT_TEXT;
  }
  sheet.E57 = blocks.allExisting.E;
  sheet.E110 = blocks.allNew.E;
  for (const column of ["E", "F", "I", "J", "K", "Q", "R", "S", "V", "W", "X", "Y", "Z", "AB", "AF", "AG", "AI"]) {
    sheet[`${column}1`] = blocks.whole[column];
  }
  // Net book value brought forward is stated for an asset already owned and
  // left blank for one bought in the year, so the whole-schedule total is the
  // existing blocks alone.
  sheet.G1 = blocks.allExisting.G;
  return sheet;
}

// ── Hire purchase ──────────────────────────────────────────────────────────

// The "New Hire Purchase Agreements" block totals what the agreements
// financed in E2, and each agreement's row splits its monthly payment into
// the capital that repays the amount financed and the finance charge. The
// admin charges are a finance cost spread over the term with the interest
// (FRS 102 11.15 to 11.20, the effective interest method), so the capital
// repaid over the term is the amount financed the creditor holds.
function buildHirePurchase(scenario, period) {
  const agreements = (scenario.hp_agreements || []).slice(0, HP_AGREEMENT_ROWS.length);
  const dayBeforeYearStart = new Date(period.start.getTime() - DAY);
  const inYear = (agreement) => {
    const date = parseDate(agreement.date).getTime();
    return date >= period.start.getTime() && date <= period.yearEnd.getTime();
  };
  // E2: the amount financed by the agreements made in the year; an agreement
  // brought forward is already on the long-term creditors.
  const sheet = { E2: sum(agreements.filter(inYear).map((agreement) => agreement.amount_financed || 0)) };
  agreements.forEach((agreement, index) => {
    const row = HP_AGREEMENT_ROWS[index];
    const months = agreement.months || 0;
    const financed = agreement.amount_financed || 0;
    if (months <= 0 || financed <= 0) return;
    const interest = agreement.total_interest || 0;
    const adminCharges = agreement.admin_charges || 0;
    // The whole monthly payment, the finance charge inside it, and the
    // capital that is left: I = (E + F + G) / H, K = (F + G) / H, J = I - K.
    sheet[`I${row}`] = (financed + adminCharges + interest) / months;
    sheet[`K${row}`] = (adminCharges + interest) / months;
    sheet[`J${row}`] = sheet[`I${row}`] - sheet[`K${row}`];
  });
  // M and N: each agreement's capital due within the twelve months after the
  // year end (M) and after the year start (N), the monthly capital (J) times
  // the payments still to come, at most twelve. The payments are monthly in
  // arrears from the agreement date, counted by paymentMonthsBetween as the
  // Leases sheet counts them. N counts only an agreement made before the
  // year. M2 and N2 total them.
  sheet.M2 = 0;
  sheet.N2 = 0;
  agreements.forEach((agreement, index) => {
    const row = HP_AGREEMENT_ROWS[index];
    const months = agreement.months || 0;
    const financed = agreement.amount_financed || 0;
    if (months <= 0 || financed <= 0) return;
    const date = parseDate(agreement.date);
    const dueWithinAYear = (to) => sheet[`J${row}`] * Math.min(12, Math.max(0, months - Math.max(0, paymentMonthsBetween(date, to))));
    sheet[`M${row}`] = dueWithinAYear(period.yearEnd);
    sheet[`N${row}`] = date.getTime() < period.start.getTime() ? dueWithinAYear(dayBeforeYearStart) : 0;
    sheet.M2 += sheet[`M${row}`];
    sheet.N2 += sheet[`N${row}`];
  });
  return { sheet, longTermCreditor: sheet.E2, currentPortion: sheet.M2, openingCurrentPortion: sheet.N2 };
}

// ── Leases ─────────────────────────────────────────────────────────────────

// Fixedassets.xlsx Leases: one lease a row, rows 4 to 13, totals on row 15.
// A lease on the balance sheet is a liability at commencement of the present
// value of its payments at the lease's own discount rate (FRS 102 20.49, FRS
// 105 15.10 and 15.11), and an asset of that amount plus the initial direct
// costs. The liability grows by interest at the constant rate a payment
// interval and falls by each payment (FRS 102 20.62 and 20.63, FRS 105
// 15.12); between two payments the interval's interest accrues by the whole
// months elapsed. The figures at a date count the payments due before the day
// after it.
const LEASE_ROWS = [4, 5, 6, 7, 8, 9, 10, 11, 12, 13];
const LEASE_TOTAL_ROW = 15;
const LEASE_MONTH_COLUMNS = ["AI", "AJ", "AK", "AL", "AM", "AN", "AO", "AP", "AQ", "AR", "AS", "AT"];
const LEASE_TOTAL_COLUMNS = ["O", "P", "V", "W", "X", "Y", "Z", "AA", "AB", "AC", "AD", "AE", "AH", ...LEASE_MONTH_COLUMNS];
const DAY = 86400000;

function buildLeases(scenario, period) {
  const leases = scenario.leases || [];
  if (leases.length > LEASE_ROWS.length) {
    throw new Error(`The book's register holds ${leases.length} leases; the Leases sheet has ${LEASE_ROWS.length} rows`);
  }
  const yearStart = period.start;
  const dayBeforeYearStart = new Date(yearStart.getTime() - DAY);
  const yearEnd = period.yearEnd;
  const aYearAfterYearEnd = new Date(Date.UTC(yearEnd.getUTCFullYear() + 1, yearEnd.getUTCMonth() + 1, 0));
  const monthEnds = [
    dayBeforeYearStart,
    ...LEASE_MONTH_COLUMNS.map((_, k) => new Date(Date.UTC(yearStart.getUTCFullYear(), yearStart.getUTCMonth() + k + 1, 0))),
  ];
  const rows = leases.map((lease, index) => {
    const payment = lease.payment || 0;
    const { liability: O, assetCost: P } = leaseAtCommencement(lease);
    const commencement = parseDate(lease.commencement);
    const at = (date) => leaseAt(lease, commencement, date);
    const atStart = at(dayBeforeYearStart);
    const atEnd = at(yearEnd);
    const aYearLater = commencement.getTime() > yearEnd.getTime() ? { paymentsMade: 0, liability: 0 } : at(aYearAfterYearEnd);
    const [S, T] = [atStart.paymentsMade, atEnd.paymentsMade];
    const [V, W, X] = [atStart.liability, atEnd.liability, aYearLater.liability];
    const inYear = O > 0 && commencement.getTime() >= yearStart.getTime() && commencement.getTime() <= yearEnd.getTime();
    const Y = inYear ? O : 0;
    const Z = O > 0 ? payment * (T - S) : 0;
    const AA = W - V - Y + Z;
    const AE = Y > 0 ? lease.initial_direct_costs || 0 : 0;
    // The payments falling due in each month of the year, and the initial
    // direct costs in the month the lease commences.
    const paidByMonthEnd = monthEnds.map((date) => (O > 0 ? at(date).paymentsMade : 0));
    const months = Object.fromEntries(
      LEASE_MONTH_COLUMNS.map((column, k) => {
        const commencesInMonth = commencement.getTime() > monthEnds[k].getTime() && commencement.getTime() <= monthEnds[k + 1].getTime();
        return [column, payment * (paidByMonthEnd[k + 1] - paidByMonthEnd[k]) + (AE > 0 && commencesInMonth ? AE : 0)];
      }),
    );
    return {
      row: LEASE_ROWS[index],
      lease,
      assetClass: SCHEDULE_CLASSES[lease.asset_class] ? lease.asset_class : SCHEDULE_NEW_ASSET_CLASS,
      O,
      P,
      V,
      W,
      X,
      Y,
      Z,
      AA,
      AB: Z - AA,
      AC: W - X,
      AD: Y > 0 ? P : 0,
      AE,
      AH: O > 0 && commencement.getTime() < yearStart.getTime() ? V - W : 0,
      ...months,
    };
  });
  const totals = Object.fromEntries(LEASE_TOTAL_COLUMNS.map((column) => [column, sum(rows.map((row) => row[column]))]));
  const sheet = { E1: serialOf(period.start), G1: serialOf(period.yearEnd) };
  for (const column of LEASE_TOTAL_COLUMNS) sheet[`${column}${LEASE_TOTAL_ROW}`] = totals[column];
  return { rows, totals, sheet };
}

/**
 * Each lease's figures for the year, beside the register entry it holds: the
 * liability at commencement (O), the asset's cost (P), the liability at the
 * year start, the year end and a year later (V, W, X), the amount recognised
 * in the year (Y), the payments (Z), the interest (AA), the capital repaid
 * (AB), the part due within one year (AC), and the asset and initial direct
 * costs the year adds (AD, AE). A lease off the balance sheet is all nil.
 * @param {Object} book
 * @param {Object} scenario - diyaGlToScenario's output
 * @returns {Array<Object>}
 */
export function ltdLeaseRows(book, scenario) {
  return buildLeases(scenario, periodFrom(book)).rows;
}

// ── Payroll sheets ─────────────────────────────────────────────────────────

// One month a row in each of two blocks, employees from row 4 and directors
// from row 17. The sheet works the employees' side out as the month's whole
// payroll less the month tab's own directors sub-total, so what reaches the
// P&L's two wages lines depends on which lines belong to a director.
// WagesInterface: C gross, D income tax, E employee NI, F other deductions,
// G net pay, H employer NI and M the loans, from the month tabs; I the
// statutory pay recovered (the employees' row carries the whole tab's); N
// the employer's pension; and in the employees' row O the Class 1A NI, P
// the Employment Allowance used and Q the CIS deductions set off.
function buildWagesInterface(payroll, employeePayroll, directorPayroll, tabs) {
  const sheet = {};
  const block = (firstRow, blockPayroll) =>
    tabs.forEach((tab, index) => {
      const row = firstRow + index;
      const month = blockPayroll[tab];
      sheet[`C${row}`] = month.grossPay;
      sheet[`D${row}`] = month.incomeTax;
      sheet[`E${row}`] = month.employeeNI;
      sheet[`F${row}`] = month.otherDeductions;
      sheet[`M${row}`] = month.studentLoan;
      sheet[`G${row}`] = month.grossPay - month.incomeTax - month.employeeNI - month.otherDeductions - month.studentLoan;
      sheet[`H${row}`] = month.employerNI;
      sheet[`N${row}`] = month.pensionEmployer;
    });
  block(WAGES_INTERFACE_EMPLOYEE_FIRST_ROW, employeePayroll);
  block(WAGES_INTERFACE_DIRECTOR_FIRST_ROW, directorPayroll);
  tabs.forEach((tab, index) => {
    const row = WAGES_INTERFACE_EMPLOYEE_FIRST_ROW + index;
    sheet[`I${row}`] = payroll[tab].recovered;
    sheet[`O${row}`] = payroll[tab].class1ANI;
    sheet[`P${row}`] = payroll[tab].employmentAllowance;
    sheet[`Q${row}`] = payroll[tab].cisSetOff;
  });
  return sheet;
}

// The PAYE remittance schedule, one row per tax month from row 4. B is the
// month end and C the day the payment falls due, both counted off the payroll
// year's first day. D is the National Insurance due, employer and employee, E
// the income tax and I the whole amount payable: less the statutory pay
// recovered (F and G, the tab's recovery and compensation) and plus the
// student loan column (H, the tab's P1). A row takes the month tab
// named for the calendar month its tax month ends in, so row 4 is April
// whatever the package's year end.
function buildPayslipsPayment(payroll, payrollYearOpens) {
  const sheet = {};
  PAYE_SCHEDULE_MONTH_TABS.forEach((tab, taxMonth) => {
    const row = PAYE_SCHEDULE_FIRST_ROW + taxMonth;
    const { ends, due } = payeTaxMonthDates(payrollYearOpens, taxMonth, payrollYear(payrollYearOpens.getUTCFullYear()).paye.due_day);
    sheet[`B${row}`] = serialOf(ends);
    sheet[`C${row}`] = serialOf(due);
    const nationalInsurance = payroll[tab].employerNI + payroll[tab].employeeNI;
    sheet[`D${row}`] = nationalInsurance;
    sheet[`E${row}`] = payroll[tab].incomeTax;
    sheet[`I${row}`] = nationalInsurance + payroll[tab].incomeTax - payroll[tab].recovered + payroll[tab].studentLoan;
  });
  return sheet;
}

// The rows a month tab's weekly blocks keep for an employee paid weekly, and
// the row the last of them totals into. Every fixture pays monthly, so the
// weekly gate never reads true and these resolve to the sheet's own
// not-carried-forward branch: nil where the template holds a figure, blank
// where it holds text.
const PAYSLIPS_WEEKLY_ROWS = [11, 12, 13, 14, 15];
const PAYSLIPS_WEEKLY_PERIOD_TOTAL_CELL = "T41";
// The columns the following month's block brings a part-finished weekly cycle
// forward in. K starts a row lower than the rest, and M -- the payslip total
// -- brings its blank forward rather than a nil, so neither engine carries it.
const PAYSLIPS_BROUGHT_FORWARD_COLUMNS = ["H", "I", "J", "L"];
const PAYSLIPS_BROUGHT_FORWARD_LATE_COLUMN = { column: "K", firstRow: 12 };

// One month tab's monthly payroll block: an employee a row from block row +
// 3, with the wages-paid date above them. A row the scenario has no employee
// for keeps the three columns the template ships as a literal zero and stays
// blank in the other five, which is what the workbook itself carries there.
// lines: the month's payslips on the tab's employee lines (payslipLines);
// entries: the month's payslips as the book lists them.
function buildPayslipsMonthTab(monthIndex, lines, entries) {
  const sheet = {};
  const columns = PAYSLIPS_ENTRY_COLUMNS;
  payslipsMonthEntryRows(monthIndex).forEach((row, index) => {
    const entry = lines[index]?.entry;
    if (!entry) {
      for (const column of PAYSLIPS_ZERO_FILLED_COLUMNS) sheet[`${column}${row}`] = 0;
      return;
    }
    if (entry.name) sheet[`${columns.name}${row}`] = entry.name;
    if (entry.taxCode) sheet[`${columns.taxCode}${row}`] = entry.taxCode;
    sheet[`${columns.grossPay}${row}`] = entry.grossPay || 0;
    sheet[`${columns.incomeTax}${row}`] = entry.incomeTax || 0;
    sheet[`${columns.employeeNI}${row}`] = entry.employeeNI || 0;
    sheet[`${columns.netPay}${row}`] = entry.netPay || 0;
    sheet[`${columns.employerNI}${row}`] = entry.employerNI || 0;
    if (entry.reference) sheet[`${columns.reference}${row}`] = entry.reference;
  });
  if (entries.length > 0) sheet[payslipsWagesPaidCell(monthIndex)] = serialOf(parseDate(entries[0].date));
  return sheet;
}

// Template position 3 keeps its weekly employee lines and its period total;
// position 4 keeps the cells that would bring an unfinished weekly cycle in
// from the month before it.
function addPayslipsWeeklyRemnants(sheet, monthIndex) {
  if (monthIndex === PAYSLIPS_DIRECTLY_READ_MONTH_INDEXES[0]) {
    sheet[PAYSLIPS_WEEKLY_PERIOD_TOTAL_CELL] = 0;
    return;
  }
  if (monthIndex !== PAYSLIPS_DIRECTLY_READ_MONTH_INDEXES[1]) return;
  for (const row of PAYSLIPS_WEEKLY_ROWS) {
    for (const column of PAYSLIPS_BROUGHT_FORWARD_COLUMNS) sheet[`${column}${row}`] = 0;
    if (row >= PAYSLIPS_BROUGHT_FORWARD_LATE_COLUMN.firstRow) sheet[`${PAYSLIPS_BROUGHT_FORWARD_LATE_COLUMN.column}${row}`] = 0;
  }
}

// The page the employer prints. H3 and H4 are the join -- the tab the chosen
// period lands on and the row its block starts at -- and I9, I10 and L7 the
// heading it prints above the figures. Everything below the heading is the
// first employee's own line on that month tab, gated on M8, the payroll
// number their Employee-sheet block gives them once their starting date has
// arrived. The year-to-date row runs from the payroll year's first month, so
// it adds that employee's line over every month up to the one printed.
function buildPayslipsPrintPage(period, tabs, entriesByTab) {
  const monthIndex = period - 1;
  const sheet = {
    [PAYSLIP_PRINT_CELLS.tab]: tabs[monthIndex],
    [PAYSLIP_PRINT_CELLS.blockRow]: monthlyPayrollBlockRow(monthIndex),
    [PAYSLIP_PRINT_CELLS.heading]: PAYSLIP_PRINT_MONTHLY_HEADING,
    [PAYSLIP_PRINT_CELLS.periodNumber]: period,
  };
  const entries = entriesByTab[tabs[monthIndex]] || [];
  if (entries.length === 0) return sheet;

  const entry = entries[0];
  sheet[PAYSLIP_PRINT_CELLS.periodEnd] = serialOf(parseDate(entry.date));
  sheet.M8 = PAYSLIP_PRINT_FIRST_PAYROLL_NUMBER;
  for (const [cell, field] of Object.entries(PAYSLIP_PRINT_PERIOD_CELLS)) sheet[cell] = entry[field] || 0;

  const toDate = tabs.slice(0, period).flatMap((tab) => (entriesByTab[tab] || []).slice(0, 1));
  for (const [cell, field] of Object.entries(PAYSLIP_PRINT_TO_DATE_CELLS)) {
    sheet[cell] = toDate.reduce((total, line) => total + (line[field] || 0), 0);
  }
  // M18's ADDRESS now points at the same cell I9 does -- the wages-paid date.
  sheet.M18 = sheet[PAYSLIP_PRINT_CELLS.periodEnd];
  return sheet;
}

// The year the package's payroll runs in, which is the year its tax data
// opens in. A book that carries no tax data derives it the way cellWrites
// does: the year before the year end's own calendar year, unless the year
// end falls in January to March, when the payroll year already opened the
// April before that year.
function payrollYearOf(taxData, period) {
  const financialYearStart = taxData.financial_year?.start;
  if (financialYearStart) return new Date(financialYearStart).getUTCFullYear();
  const targetStartYear = period.yearEnd.getUTCFullYear() - 1;
  const yearEndMonth = period.yearEnd.getUTCMonth() + 1;
  return yearEndMonth <= 3 ? targetStartYear : targetStartYear + 1;
}

// The calendar every payslip dates from. B2 carries the payroll year's first
// day and every date under it is the row above plus one, so naming the row a
// month opens on names its date, its tax week and its week within the month.
// The payroll year is the tax year the package was generated for, not the
// accounting period, so a company with a June year end still runs its payroll
// from the 6 April the rates start on. Column A is headed "Month Sheet" and
// is the printed payslip's join, so it names the package's own month tabs in
// order rather than the calendar months the dates beside it fall in.
function buildPayslipsCalendar(taxData, period, tabs) {
  const anchor = serialOf(payrollYearStart(payrollYearOf(taxData, period)));
  const sheet = { B2: anchor };
  for (const { month, row, daysBefore, week } of payrollMonthStarts()) {
    sheet[`A${row}`] = tabs[month - 1];
    sheet[`B${row}`] = anchor + daysBefore;
    sheet[`C${row}`] = week;
    sheet[`D${row}`] = month;
    sheet[`F${row}`] = 1;
  }
  return sheet;
}

// ── Company secretary ──────────────────────────────────────────────────────

// The share register, the board minute and the register of charges. Row 3 of
// the members register carries the template's own fully-paid ordinary share
// placeholder, which is where F1 takes the nominal value from whether or not
// a scenario names any members.
function buildCompanySecretary(scenario) {
  const members = scenario.members || [];
  const register = { F1: registerNominalValue(members.map((member) => member.nominal_value)) ?? PLACEHOLDER_SHARE_NOMINAL_VALUE };
  members.forEach((member, index) => {
    const row = REGISTER_MEMBER_ROWS[index];
    if (row === undefined) return;
    register[`A${row}`] = member.name;
    register[`F${row}`] = member.nominal_value;
    register[`G${row}`] = member.shares;
  });
  // The directors' report prints the first two members a line each, so those
  // two share cells read back as nil rather than as nothing even when the
  // register is empty.
  for (const row of REGISTER_MEMBER_ROWS.slice(0, 2)) if (register[`G${row}`] === undefined) register[`G${row}`] = 0;
  register.G1 = sum(REGISTER_MEMBER_ROWS.map((row) => register[`G${row}`] || 0));
  // H1 sums the amounts still to be paid on the members' shares (H3:H19).
  register.H1 = sum(members.slice(0, REGISTER_MEMBER_ROWS.length).map((member) => member.amount_unpaid || 0));

  // The minute and the charges register are read whether or not a scenario
  // fills them: a company that minuted no dividend still has a sheet, and the
  // checks that read it are the ones that would catch a dividend appearing
  // from nowhere.
  const boardMeeting = {};
  if (scenario.dividend) {
    boardMeeting.E4 = scenario.dividend.declared || 0;
    if (scenario.dividend.board_meeting) boardMeeting.F2 = serialOf(parseDate(scenario.dividend.board_meeting));
  }

  const charges = {};
  (scenario.charges || []).forEach((charge, index) => {
    const row = CHARGE_REGISTER_ROWS[index];
    if (row === undefined) return;
    charges[`C${row}`] = charge.valuation;
  });

  // The register of directors and secretary, and the register of directors'
  // interests: every officer the book declares, in the order it declares
  // them, with the business's own address and the capacity each was
  // appointed in. A director's interest is dated from the day the register of
  // members says they acquired their shares.
  const officers = {};
  const interests = {};
  const directors = registerOfficers(scenario);
  const business = scenario.business || {};
  const officerAddress = [business.address, business.town, business.postcode].filter(Boolean).join(", ") || undefined;
  directors.forEach((director, index) => {
    const officerRow = DIRECTOR_SECRETARY_OFFICER_ROWS[index];
    if (officerRow !== undefined) {
      officers[`A${officerRow}`] = director.name;
      if (officerAddress) officers[`B${officerRow}`] = officerAddress;
      if (director.appointed) officers[`C${officerRow}`] = serialOf(parseDate(director.appointed));
      officers[`D${officerRow}`] = director.role || "Director";
    }
    const interestRow = DIRECTORS_INTERESTS_ROWS[index];
    if (interestRow === undefined) return;
    interests[`A${interestRow}`] = director.name;
    if (officerAddress) interests[`B${interestRow}`] = officerAddress;
    const holding = members.find((member) => member.name === director.name);
    if (holding?.acquired) interests[`C${interestRow}`] = serialOf(parseDate(holding.acquired));
  });

  return {
    "Companysecretary.xlsx!RegisterofMembers": register,
    "Companysecretary.xlsx!Boardmeeting": boardMeeting,
    "Companysecretary.xlsx!Charges&Debentures": charges,
    "Companysecretary.xlsx!Directors&Secretary": officers,
    "Companysecretary.xlsx!DirectorsInterests": interests,
  };
}

// ── The customer-facing invoice ────────────────────────────────────────────

// The sample carriage charge cellWrites puts on the invoice's Invoice
// Database!E2 for a VAT-registered scenario (app/products/ltd.js).
const SALESINVOICE_SAMPLE_CARRIAGE_CHARGE = 37.5;

// Salesinvoice.xlsx links to nothing else in the book. The generator writes
// the tax year's standard rate down Product Details column D, and the invoice
// page looks its one sample line up from there.
//
// cellWrites only raises the sample invoice line for a VAT-registered
// business with a first sale to anchor it on (rate > 0, a VAT number, and a
// sale) -- the same condition checkCompliance's carriage checks gate on
// (app/products/ltd.js). A recalculated package proves the two states: with
// the line raised, Invoice Template!N27 through P64 resolve to real figures
// off the sample line and its carriage charge; without it, N27 stays blank
// and every cell downstream of it follows -- P58, P62 and P64 land on their
// formulas' own zero branch, while C38, J38, L38, P38 and the carriage cell
// P60 land on their formulas' own blank-string branch. This mirrors both
// states rather than assuming one.
function buildSalesInvoice(scenario, rate, taxData) {
  const standardRatePercent = Math.round((taxData?.vat?.standard_rate ?? 0) * 100);
  const productDetails = { D2: standardRatePercent };
  const firstInvoiceSale = Object.values(scenario.sales || {}).flat()[0];
  if (!(rate > 0 && scenario.business?.vat_number && firstInvoiceSale)) {
    return {
      "Salesinvoice.xlsx!Product Details": productDetails,
      "Salesinvoice.xlsx!Invoice Template": {
        J38: SHEET_BLANK,
        L38: SHEET_BLANK,
        P38: SHEET_BLANK,
        V38: 0,
        P58: 0,
        P60: SHEET_BLANK,
        P62: 0,
        P64: 0,
      },
    };
  }
  const lineNet = firstInvoiceSale.amount;
  const lineVat = (lineNet * standardRatePercent) / 100;
  const carriageVat = (SALESINVOICE_SAMPLE_CARRIAGE_CHARGE * standardRatePercent) / 100;
  const vatTotal = lineVat + carriageVat;
  return {
    "Salesinvoice.xlsx!Product Details": productDetails,
    "Salesinvoice.xlsx!Invoice Template": {
      J38: lineNet,
      L38: 1,
      P38: lineNet,
      V38: lineVat,
      P58: lineNet,
      P60: SALESINVOICE_SAMPLE_CARRIAGE_CHARGE,
      P62: vatTotal,
      P64: lineNet + SALESINVOICE_SAMPLE_CARRIAGE_CHARGE + vatTotal,
    },
  };
}

// ── Stock ──────────────────────────────────────────────────────────────────

// The sheet runs a row per month end, carrying the opening figure forward,
// adding the materials bought and taking out the materials its own percentage
// reckons went into the product sales. With no percentage the materials
// column stays switched off and the calculated value is the opening figure
// all the way down. Only the final row takes a physical count, and the
// difference between count and calculation is the year's stock adjustment.
function buildStock(scenario, openingBalance, rate, productASalesMonthly, materialsBoughtMonthly) {
  const opening = openingBalance.stock || 0;
  const materialsPercent = scenario.stock?.materials_percent;
  const active = materialsPercent !== undefined;

  const movements = materialsBoughtMonthly.map((bought, index) => (active ? bought - materialsPercent * productASalesMonthly[index] : 0));
  const calculated = opening + sum(movements);
  const count = scenario.stock?.closing ?? calculated;
  // Stock stands at the lower of cost and estimated selling price less costs
  // to complete and sell (Schedule 1 paragraphs 23 and 24, FRS 105 10.3,
  // FRS 102 13.4): a price below the count writes it down (Z32), and the
  // write-down joins the year-end adjustment (Z30).
  const sellingPrice = scenario.stock?.closing_selling_price;
  const writeDown = sellingPrice !== undefined && sellingPrice < count ? count - sellingPrice : 0;
  const adjustment = (count === calculated ? 0 : count - calculated) - writeDown;
  movements[movements.length - 1] += adjustment;

  return {
    sheet: { D6: opening, D30: calculated, AB30: count, Z30: adjustment, Z32: writeDown },
    opening,
    closing: opening + sum(movements),
    movements,
  };
}

// ── Opening balance sheet ──────────────────────────────────────────────────

function buildOpenAccounts(book, scenario, openingBalance) {
  const entity = book.entityInformation || {};
  const business = scenario.business || {};
  const directors = (scenario.employees || []).filter((employee) => employee.isDirector);

  const cost = sumValuesOf(openingBalance.fixed_asset_cost);
  const depreciation = sumValuesOf(openingBalance.fixed_asset_depreciation);
  const bank =
    (openingBalance.current_account || 0) +
    (openingBalance.savings_account || 0) +
    (openingBalance.credit_card || 0) +
    (openingBalance.cash || 0);
  const taxAndSocial = (openingBalance.paye_due || 0) + (openingBalance.vat_due || 0) + (openingBalance.cis_due || 0);

  // E37, the sheet's accuracy check, nets every row the opening sheet holds:
  // =E13+E15+E16+E17+E18-E20-E21-E22-E23-E24-E25-E26-E27+E28-E30-E31-E33
  //  -E34-E35+E39-E36-E38-E40+L13-R13.
  const assets =
    cost -
    depreciation +
    (openingBalance.intangible_cost || 0) -
    (openingBalance.intangible_amortisation || 0) +
    (openingBalance.stock || 0) +
    (openingBalance.trade_debtors || 0) +
    (openingBalance.prepayments_accrued_income || 0) +
    bank +
    (openingBalance.long_term_debtors || 0) +
    (openingBalance.share_capital_not_paid || 0);
  const liabilities =
    (openingBalance.trade_creditors || 0) +
    (openingBalance.net_wages_due || 0) +
    (openingBalance.wage_deductions_due || 0) +
    (openingBalance.pension_contributions_due || 0) +
    (openingBalance.dividends_due || 0) +
    (openingBalance.corporation_tax || 0) +
    taxAndSocial +
    (openingBalance.accruals_deferred_income || 0) +
    (openingBalance.directors_loan || 0) +
    (openingBalance.long_term_creditors || 0) +
    (openingBalance.finance_lease_liabilities || 0) +
    (openingBalance.loans_due_within_one_year || 0) +
    (openingBalance.share_capital || 0) +
    (openingBalance.retained_earnings || 0) +
    (openingBalance.capital_reserves || 0) +
    (openingBalance.provisions_for_liabilities || 0) +
    (openingBalance.deferred_tax || 0) +
    (openingBalance.doubtful_debts_provision || 0);

  const sheet = {
    E2: business.name || entity.organizationIdentifier || "",
    E13: cost - depreciation,
    E15: openingBalance.stock || 0,
    E16: openingBalance.trade_debtors || 0,
    E18: bank,
    E20: openingBalance.trade_creditors || 0,
    E24: openingBalance.corporation_tax || 0,
    E26: taxAndSocial,
    E30: openingBalance.directors_loan || 0,
    E33: openingBalance.share_capital || 0,
    E34: openingBalance.retained_earnings || 0,
    E37: assets - liabilities,
    // The exempt distributions the company received. The accounts carry no
    // account for them -- they are not income the company is taxed on -- so
    // the figure is entered here, beside the loss brought forward, and the
    // corporation tax computation reads it for augmented profits and for the
    // return's own box.
    Q6: business.franked_investment_income ?? 0,
  };
  // The writer enters G31 only for a book that opens a loans' part.
  if (openingBalance.loans_due_within_one_year !== undefined) sheet.G31 = openingBalance.loans_due_within_one_year;
  if (business.company_number) sheet.E3 = business.company_number;
  if (business.phone) sheet.E4 = business.phone;
  const description = business.description || entity.organizationDescription;
  if (description) sheet.E8 = description;
  if (business.address) sheet.J3 = business.address;
  if (business.town) sheet.J4 = business.town;
  if (business.postcode) sheet.N6 = business.postcode;
  if (business.utr) sheet.O3 = business.utr;
  if (directors[0]?.name) sheet.E5 = directors[0].name;
  // The previous year's profit and loss account (E43 to E84) is the
  // writer's to enter. Its closing stock (E48) is this year's opening stock
  // once any line of the block holds a figure (E48 =
  // IF(COUNT(E43:E47,E49:E76,E80:E85)=0,0,E15)).
  const priorYear = scenario.prior_year_profit_and_loss || {};
  const stated = Object.keys(PRIOR_YEAR_PROFIT_AND_LOSS_ROWS).some((key) => typeof priorYear[key] === "number");
  sheet.E48 = stated ? sheet.E15 : 0;
  return sheet;
}

// ── Trial balance ──────────────────────────────────────────────────────────

// Every closing balance the statements read. The workbook builds each one as
// the opening figure plus twelve months of movement plus a year-end
// adjustment, so that is the order here: the opening column first, then the
// journals, the banks and the payroll, then the schedule and the board
// minute. Each income and expense row keeps its twelve monthly figures beside
// its total, because the management P&L reads the months and the published
// statements read the year.
function buildTrialBalance(input) {
  const {
    journals,
    priorPeriodAdjustments,
    openingBalance,
    salesMonthly,
    purchasesMonthly,
    banks,
    payroll,
    employeePayroll,
    directorPayroll,
    blocks,
    intangibles,
    leases,
    stock,
    tabs,
    hp,
    dividendDeclared,
    shareIssue,
    shareCapitalNotPaid,
  } = input;
  const openingCost = openingBalance.fixed_asset_cost || {};
  const openingDepreciation = openingBalance.fixed_asset_depreciation || {};
  const receipts = (code) => bankCodeMonths(banks, code, "receipt", tabs);
  const payments = (code) => bankCodeMonths(banks, code, "payment", tabs);
  const negated = (values) => values.map((value) => -value);
  const added = (...series) => series[0].map((_, index) => sum(series.map((values) => values[index])));
  const journal = (row) => sum(journals[row] || []);

  const tb = { monthly: {} };

  // The opening column, cell by cell from the opening balance sheet.
  tb.D4 = openingBalance.intangible_cost || 0;
  tb.D5 = -(openingBalance.intangible_amortisation || 0);
  tb.D6 = openingCost.land_buildings || 0;
  tb.D7 = openingCost.plant_machinery || 0;
  tb.D8 = openingCost.fixtures_fittings || 0;
  tb.D9 = openingCost.computer_technology || 0;
  tb.D10 = openingCost.motor_vehicles || 0;
  tb.D11 = -(openingDepreciation.land_buildings || 0);
  tb.D12 = -(openingDepreciation.plant_machinery || 0);
  tb.D13 = -(openingDepreciation.fixtures_fittings || 0);
  tb.D14 = -(openingDepreciation.computer_technology || 0);
  tb.D15 = -(openingDepreciation.motor_vehicles || 0);
  tb.D19 = openingBalance.stock || 0;
  // Trade debtors open net of the doubtful debts provision, which
  // shares row 20 (D20 = OpenAccounts E16 - E40).
  tb.D20 = (openingBalance.trade_debtors || 0) - (openingBalance.doubtful_debts_provision || 0);
  tb.D21 = openingBalance.prepayments_accrued_income || 0;
  tb.D22 = openingBalance.current_account || 0;
  tb.D23 = openingBalance.savings_account || 0;
  tb.D24 = openingBalance.credit_card || 0;
  tb.D25 = openingBalance.cash || 0;
  tb.D27 = -(openingBalance.accruals_deferred_income || 0);
  tb.D28 = -(openingBalance.trade_creditors || 0);
  tb.D29 = -(openingBalance.net_wages_due || 0);
  tb.D30 = -((openingBalance.wage_deductions_due || 0) + (openingBalance.pension_contributions_due || 0));
  tb.D31 = -(openingBalance.dividends_due || 0);
  tb.D32 = -(openingBalance.cis_due || 0);
  tb.D33 = -(openingBalance.vat_due || 0);
  tb.D34 = -(openingBalance.paye_due || 0);
  tb.D35 = -(openingBalance.corporation_tax || 0);
  tb.D36 = openingBalance.share_capital_not_paid || 0;
  tb.D37 = openingBalance.long_term_debtors || 0;
  tb.D38 = -(openingBalance.provisions_for_liabilities || 0);
  tb.D39 = -(openingBalance.directors_loan || 0);
  // Long-term creditors, finance lease liabilities and the loans' part due
  // within one year share row 40 (OpenAccounts E31), less the hire purchase,
  // leases and loans due within one year at the year start (the loans' part
  // is OpenAccounts G31), which open on row 41.
  // The year-end journals of the loan register move only the change in the
  // loans' part, so row 41's year-end column reverses the hire purchase and
  // lease parts alone (openingDueWithinOneYear).
  const openingDueWithinOneYear = hp.openingCurrentPortion + leases.AH;
  const openingLoansDueWithinOneYear = openingBalance.loans_due_within_one_year || 0;
  tb.D40 =
    -((openingBalance.long_term_creditors || 0) + (openingBalance.finance_lease_liabilities || 0) + openingLoansDueWithinOneYear) +
    openingDueWithinOneYear +
    openingLoansDueWithinOneYear;
  tb.D41 = -openingDueWithinOneYear - openingLoansDueWithinOneYear;
  tb.D42 = -(openingBalance.share_capital || 0);
  tb.D43 = -(openingBalance.retained_earnings || 0);
  tb.D44 = -(openingBalance.capital_reserves || 0);
  tb.D45 = -(openingBalance.deferred_tax || 0);
  for (const [row, adjustment] of Object.entries(priorPeriodAdjustments)) tb[`D${row}`] = (tb[`D${row}`] || 0) + adjustment;
  tb.D91 = sum(
    Object.entries(tb)
      .filter(([key]) => /^D\d+$/.test(key))
      .map(([, value]) => value),
  );

  // Income and expense rows, month by month. The sales analysis columns are
  // held as credits, which is why the management P&L negates them back.
  const monthly = tb.monthly;
  monthly[53] = negated(salesMonthly("O"));
  monthly[54] = negated(salesMonthly("P"));
  monthly[55] = negated(salesMonthly("Q"));
  monthly[56] = negated(salesMonthly("R"));
  monthly[57] = negated(salesMonthly("S"));
  monthly[58] = negated(receipts("K"));
  monthly[60] = added(purchasesMonthly("O"), negated(stock.movements));
  monthly[61] = purchasesMonthly("P");
  monthly[62] = purchasesMonthly("Q");
  // Exchange gains and losses reach the trial balance by journal alone.
  monthly[63] = zeroMonths();
  // The wages rows take the employer's pension, the employees' row less the
  // statutory pay recovered; the employer NI row takes Class 1A less the
  // Employment Allowance used.
  monthly[64] = tabs.map((tab) => employeePayroll[tab].grossPay - payroll[tab].recovered + employeePayroll[tab].pensionEmployer);
  monthly[65] = purchasesMonthly("S");
  monthly[66] = added(
    purchasesMonthly("R"),
    tabs.map((tab) => directorPayroll[tab].grossPay + directorPayroll[tab].pensionEmployer),
  );
  monthly[67] = tabs.map((tab) => payroll[tab].employerNI + payroll[tab].class1ANI - payroll[tab].employmentAllowance);
  for (const [row, column] of Object.entries({
    68: "T",
    69: "U",
    70: "V",
    71: "W",
    72: "X",
    73: "Y",
    74: "Z",
    75: "AA",
    76: "AB",
    77: "AC",
    78: "AD",
    79: "AE",
    80: "AF",
  })) {
    monthly[row] = purchasesMonthly(column);
  }
  monthly[81] = negated(salesMonthly("T"));
  // Each lease payment and the initial direct costs leave leasing charges
  // (row 79) in the month they fall due (Leases AI to AT), and the interest
  // in the year's payments reaches interest payable (row 82) a twelfth a
  // month.
  monthly[79] = monthly[79].map((value, month) => value - leases[LEASE_MONTH_COLUMNS[month]]);
  monthly[82] = payments("J").map((value) => value + leases.AA / 12);
  monthly[83] = payments("B");
  monthly[TRIAL_BALANCE_DONATIONS_ROW] = purchasesMonthly(PURCHASE_ANALYSIS_COLUMNS[DONATIONS_CODE]);
  // Goodwill written off, with the year's amortisation of the intangible
  // register a twelfth a month, less the register's additions, which the
  // purchases on goodwill-written-off bought and row 4 now carries at cost.
  monthly[85] = purchasesMonthly("AH").map((value) => value + (intangibles.N - intangibles.L) / 12);
  // Depreciation and the loss on disposal reach the books a twelfth a month.
  const lossOnDisposal = blocks.whole.W - blocks.whole.X - blocks.whole.V + intangibles.S;
  monthly[86] = zeroMonths().map(() => lossOnDisposal / 12);
  monthly[87] = zeroMonths().map(() => (blocks.whole.I + blocks.whole.AB) / 12);
  monthly[88] = negated(receipts("X"));
  monthly[89] = payments("X");
  monthly[TRIAL_BALANCE_ENTERTAINMENT_ROW] = purchasesMonthly(PURCHASE_ANALYSIS_COLUMNS.e);
  monthly[19] = stock.movements;
  // An in-year journal on an income or expense account lands in its month.
  for (const [row, values] of Object.entries(journals)) if (monthly[row]) monthly[row] = added(monthly[row], values);
  for (const [row, values] of Object.entries(monthly)) tb[`EJ${row}`] = sum(values) + (tb[`D${row}`] || 0);

  // Banks have paid interest gross since 6 April 2016, so the computation
  // charges interest received as it is recorded. EH58 grosses it up, and EH35
  // gives the tax back against the charge, only when OpenAccounts!P8 says it
  // arrived net of tax, which a book never states.
  tb.EH58 = 0;
  tb.EH35 = 0;

  // The fixed asset rows. Cost carries the additions and drops the disposals,
  // accumulated depreciation carries the year's charge and drops the
  // disposals' own, and the two accrual rows take the additions and the
  // disposal proceeds back out so the year's movement lands once.
  for (const [className, row] of Object.entries(SCHEDULE_COST_ROWS)) {
    const block = blocks[className];
    tb[`EJ${row}`] = (tb[`D${row}`] || 0) + block.newAssets.E - (block.existing.W + block.newAssets.W);
  }
  for (const [className, row] of Object.entries(SCHEDULE_DEPRECIATION_ROWS)) {
    const block = blocks[className];
    tb[`EJ${row}`] =
      (tb[`D${row}`] || 0) - (block.existing.I + block.newAssets.I + block.existing.AB) + (block.existing.X + block.newAssets.X);
  }
  tb.EJ16 = sum(purchasesMonthly("AI")) - (blocks.allNew.E - leases.AD);
  tb.EJ17 = -sum(salesMonthly("U")) - lossOnDisposal + (blocks.whole.W - blocks.whole.X) + (intangibles.O - intangibles.P);
  // The intangible register: cost takes the additions and drops the
  // disposals; amortisation takes the charge and drops the disposals' own.
  tb.EH4 = intangibles.L - intangibles.O;
  tb.EJ4 = tb.D4 + tb.EH4;
  tb.EH5 = -intangibles.N + intangibles.P;
  tb.EJ5 = tb.D5 + tb.EH5;

  // Debtors, creditors and the bank.
  // Every balance sheet row below adds the year's in-year journals on it.
  tb.EJ20 = tb.D20 + sum(salesMonthly("F")) - sum(salesMonthly(SALES_CIS_COLUMN)) - sum(receipts("DR")) + journal(20);
  tb.EJ21 = tb.D21 + journal(21);
  tb.EJ22 = tb.D22 + bankNet(banks["Currentaccount.xlsx"]);
  tb.EJ23 = tb.D23 + bankNet(banks["Savingaccount.xlsx"]);
  tb.EJ24 = tb.D24 + bankNet(banks["Creditcardaccount.xlsx"]);
  // Called up share capital not paid closes on the register's unpaid total
  // (EH36 = RegisterofMembers H1 - D36); the cash a share issue brings
  // falls by the increase (EH25 = Boardmeeting E6 - EH36).
  tb.EH36 = shareCapitalNotPaid - tb.D36;
  tb.EJ36 = tb.D36 + tb.EH36;
  tb.EJ25 = tb.D25 + bankNet(banks["Cashaccount.xlsx"]) + shareIssue - tb.EH36;
  tb.EJ26 = intraTransfers(banks);
  tb.EJ27 = tb.D27 + journal(27);
  tb.EJ28 =
    tb.D28 -
    sum(purchasesMonthly("F")) +
    sum(purchasesMonthly(PURCHASES_CIS_COLUMN)) +
    sum(payments("CR")) +
    hp.longTermCreditor +
    journal(28);
  // Net wages: credited with each month's net pay (WagesInterface G) and
  // paid by the bank lines coded W.
  tb.EJ29 =
    tb.D29 -
    sum(
      tabs.map(
        (tab) =>
          payroll[tab].grossPay -
          payroll[tab].incomeTax -
          payroll[tab].employeeNI -
          payroll[tab].otherDeductions -
          payroll[tab].studentLoan,
      ),
    ) +
    sum(payments("W")) +
    journal(29);
  // Row 30 takes the other deductions (WagesInterface F) and the employer's
  // pension (N) and is paid by the bank lines coded PN.
  tb.EJ30 =
    tb.D30 - sum(tabs.map((tab) => payroll[tab].otherDeductions + payroll[tab].pensionEmployer)) + sum(payments("PN")) + journal(30);
  tb.EJ31 = tb.D31 + sum(payments("DV")) - dividendDeclared + journal(31);
  tb.EJ32 =
    tb.D32 +
    sum(salesMonthly(SALES_CIS_COLUMN)) -
    sum(purchasesMonthly(PURCHASES_CIS_COLUMN)) -
    sum(receipts("RC")) +
    sum(payments("RC")) -
    sum(tabs.map((tab) => payroll[tab].cisSetOff)) +
    journal(32);
  tb.EJ33 = tb.D33 - sum(salesMonthly("G")) + sum(purchasesMonthly("G")) - sum(receipts("RV")) + sum(payments("RV")) + journal(33);
  // What a month owes HMRC under PAYE: income tax, both NIs, the loans and
  // Class 1A, less the statutory pay recovered, the Employment Allowance and
  // the CIS deductions set off.
  const payeDue = (tab) =>
    payroll[tab].incomeTax +
    payroll[tab].employeeNI +
    payroll[tab].employerNI +
    payroll[tab].studentLoan +
    payroll[tab].class1ANI -
    payroll[tab].recovered -
    payroll[tab].employmentAllowance -
    payroll[tab].cisSetOff;
  tb.L34 = -payeDue(tabs[0]);
  tb.EJ34 = tb.D34 + sum(payments("RP")) - sum(tabs.map(payeDue)) + journal(34);
  tb.EJ37 = tb.D37 - sum(receipts("LDR")) + sum(payments("LDR")) + journal(37);
  tb.EJ38 = tb.D38 + journal(38);
  tb.EJ39 = tb.D39 - sum(receipts("DL")) + sum(payments("DL")) + journal(39);
  // Row 40 takes the lease liability recognised in the year less the capital
  // the year's payments repaid; the parts due within one year at the year
  // start come back from row 41 and those at the year end move to it.
  const dueWithinOneYear = hp.currentPortion + leases.AC;
  tb.EH40 = -hp.longTermCreditor - leases.Y + leases.AB + dueWithinOneYear - openingDueWithinOneYear;
  tb.EJ40 = tb.D40 - sum(receipts("LCR")) + sum(payments("LCR")) + tb.EH40 + journal(40);
  tb.EH41 = openingDueWithinOneYear - dueWithinOneYear;
  tb.EJ41 = tb.D41 + tb.EH41 + journal(41);
  tb.EJ42 = tb.D42 - shareIssue;
  tb.EJ44 = tb.D44 + journal(44);
  tb.EJ48 = dividendDeclared;

  tb.corporationTaxCreditorBeforeCharge = tb.D35 + sum(payments("RT"));
  tb.retainedEarningsBroughtForward = tb.D43 + journal(43);
  return tb;
}

function bankNet(file) {
  if (!file) return 0;
  return sum(Object.values(file.months).map((month) => month.receipts - month.payments));
}

// The transfer legs each workbook carries, so a movement between two accounts
// nets to nil across the pair.
function intraTransfers(banks) {
  let total = 0;
  for (const [fileName, file] of Object.entries(banks)) {
    for (const month of Object.values(file.months)) {
      for (const code of BANK_LAYOUTS[fileName].transfers) {
        total += -(month.receiptCodes[code] || 0) + (month.paymentCodes[code] || 0);
      }
    }
  }
  return total;
}

// The cells the reconciliation reads off the trial balance.
function trialBalanceReads(tb) {
  return Object.fromEntries(TRIAL_BALANCE_READS.map((cell) => [cell, tb[cell] || 0]));
}

// ── Management profit and loss ─────────────────────────────────────────────

// Column B is the year and columns C to N the twelve months. A month column
// is that month's own movement on the trial balance row the line reads. Where
// column B takes a year-end figure no month saw (row 11 the closing stock),
// the months leave it out.
function buildMonthlyProfitAndLoss(tb, tabs) {
  const pl = {};
  const setMonths = (row, values) => {
    tabs.forEach((tab, index) => {
      pl[`${MONTH_COLS[index]}${row}`] = values[index];
    });
  };
  const setRow = (row, values) => {
    setMonths(row, values);
    pl[`B${row}`] = sum(values);
  };
  const monthsOf = (row) => tabs.map((tab, index) => pl[`${MONTH_COLS[index]}${row}`] || 0);
  const byMonth = (combine) => tabs.map((tab, index) => combine(index));
  const negated = (values) => values.map((value) => -value);

  // The five turnover lines sit 49 rows above their trial balance rows, and
  // the trial balance holds income as a credit, which is why they come back
  // negated.
  for (const row of SALES_PL_ROWS) setRow(row, negated(tb.monthly[row + SALES_ROW_OFFSET]));
  setRow(
    9,
    tabs.map((_, index) => sum(SALES_PL_ROWS.map((row) => pl[`${MONTH_COLS[index]}${row}`]))),
  );

  setMonths(11, tb.monthly[60]);
  pl.B11 = tb.EJ60;
  setRow(12, tb.monthly[61]);
  setRow(13, tb.monthly[62]);
  setMonths(
    14,
    byMonth((index) => monthsOf(11)[index] + monthsOf(12)[index] + monthsOf(13)[index]),
  );
  pl.B14 = pl.B11 + pl.B12 + pl.B13;
  setMonths(
    16,
    byMonth((index) => monthsOf(9)[index] - monthsOf(14)[index]),
  );
  pl.B16 = pl.B9 - pl.B14;

  setMonths(
    18,
    byMonth((index) => tb.monthly[64][index] + tb.monthly[65][index]),
  );
  pl.B18 = tb.EJ64 + tb.EJ65;
  setMonths(19, tb.monthly[66]);
  pl.B19 = tb.EJ66;
  setMonths(20, tb.monthly[67]);
  pl.B20 = tb.EJ67;
  for (const [row, source] of Object.entries(EXPENSE_PL_ROWS)) {
    const values =
      Number(row) === ADVERTISING_PL_ROW
        ? tb.monthly[source].map((value, index) => value + tb.monthly[TRIAL_BALANCE_ENTERTAINMENT_ROW][index])
        : tb.monthly[source];
    setRow(row, values);
  }
  setRow(SALES_BAD_DEBT_ROW, tb.monthly[81]);
  setMonths(35, tb.monthly[82]);
  pl.B35 = tb.EJ82;
  setMonths(
    36,
    byMonth((index) => tb.monthly[83][index] + tb.monthly[88][index] + tb.monthly[89][index] + tb.monthly[63][index]),
  );
  pl.B36 = tb.EJ83 + tb.EJ88 + tb.EJ89 + tb.EJ63;
  setRow(37, tb.monthly[84]);
  setRow(38, tb.monthly[85]);
  setRow(39, tb.monthly[86]);
  setRow(40, tb.monthly[87]);

  const overheadRows = Array.from({ length: 23 }, (_, index) => 18 + index);
  setMonths(
    41,
    byMonth((index) => sum(overheadRows.map((row) => monthsOf(row)[index]))),
  );
  pl.B41 = sum(overheadRows.map((row) => pl[`B${row}`] || 0));
  setMonths(
    43,
    byMonth((index) => monthsOf(16)[index] - monthsOf(41)[index]),
  );
  pl.B43 = pl.B16 - pl.B41;
  // The month columns carry the interest as the accounts received it. The
  // grossing-up for tax deducted at source is a year-end adjustment the
  // working sheet reads, not a movement any month saw.
  setMonths(44, negated(tb.monthly[58]));
  pl.B44 = -sum(tb.monthly[58]);
  setMonths(
    45,
    byMonth((index) => monthsOf(43)[index] + monthsOf(44)[index]),
  );
  pl.B45 = pl.B43 + pl.B44;
  return pl;
}

// ── Published statements ───────────────────────────────────────────────────

// The administrative expense lines, row by row: the trial balance rows
// column E sums for the year, and the OpenAccounts row column A reads for the
// year before.
const PUBLISHED_ADMIN_EXPENSE_ROWS = [
  [21, [64, 65], 54],
  [22, [66], 55],
  [23, [67], 56],
  [24, [68], 57],
  [25, [69], 58],
  [26, [70], 59],
  [27, [71], 60],
  [28, [72], 61],
  [29, [73], 62],
  [30, [74, 90], 63],
  [31, [75], 64],
  [32, [76], 65],
  [33, [77], 66],
  [34, [78], 67],
  [35, [79], 68],
  [36, [80], 69],
  [37, [81], 70],
  [38, [82], 71],
  [39, [83, 88, 89, 63], 72],
  [40, [84], 73],
  [41, [85], 74],
  [42, [86], 75],
  [43, [87], 76],
];

/**
 * The year's published profit and loss account line by line, keyed as the
 * next year's diya-gl:priorYear.profitAndLoss names them: PubP&L F7, F8,
 * E12, E13, F15, the administrative expense lines E21 to E43, F48, F50 and
 * F52, from the closed trial balance.
 * @param {Object} tb - calculateLtdTrialBalance's trialBalance
 * @returns {Object<string, number>}
 */
export function ltdProfitAndLossLines(tb) {
  const at = (cell) => tb[cell] || 0;
  const openingStock = at("D19");
  const purchases = at("EJ60") + at("EJ62") - openingStock + at("EJ19");
  const lines = {
    salesTurnover: -(at("EJ53") + at("EJ54") + at("EJ55") + at("EJ56")),
    investmentGrants: -at("EJ57"),
    openingStock,
    purchases,
    subcontractors: at("EJ61"),
  };
  const keyOfOpenAccountsRow = Object.fromEntries(Object.entries(PRIOR_YEAR_PROFIT_AND_LOSS_ROWS).map(([key, row]) => [row, key]));
  for (const [, trialBalanceRows, openAccountsRow] of PUBLISHED_ADMIN_EXPENSE_ROWS) {
    lines[keyOfOpenAccountsRow[openAccountsRow]] = sum(trialBalanceRows.map((row) => at(`EJ${row}`)));
  }
  lines.otherIncome = -at("EJ58");
  lines.corporationTax = at("EJ47") + at("EJ50");
  lines.dividends = at("EJ48");
  for (const key of Object.keys(lines)) lines[key] += 0;
  return lines;
}

function buildPublishedProfitAndLoss(tb, pl, admin, priorYear, priorClosingStock) {
  const turnover = -(tb.EJ53 + tb.EJ54 + tb.EJ55 + tb.EJ56);
  const grants = -tb.EJ57;
  const keyOfRow = Object.fromEntries(Object.entries(PRIOR_YEAR_PROFIT_AND_LOSS_ROWS).map(([key, row]) => [row, key]));
  const prior = (row) => priorYear[keyOfRow[row]] || 0;
  const sheet = {
    D3: admin.B32,
    E5: admin.B32,
    F7: turnover,
    F8: grants,
    F9: turnover + grants,
    F16: pl.B14,
    F44: pl.B41,
  };
  sheet.F18 = sheet.F9 - sheet.F16;
  sheet.F46 = sheet.F18 - sheet.F44;
  sheet.F49 = sheet.F46 - tb.EJ58;

  // The year before, column B's subtotals, from the previous year's block on
  // OpenAccounts that column A and column B read line by line.
  sheet.B9 = prior(43) + prior(44);
  sheet.B14 = prior(46) + prior(47) - (priorClosingStock || 0);
  sheet.B16 = sheet.B14 + prior(49);
  sheet.B18 = sheet.B9 - sheet.B16;
  sheet.B44 = sum(PUBLISHED_ADMIN_EXPENSE_ROWS.map(([, , openAccountsRow]) => prior(openAccountsRow)));
  sheet.B46 = sheet.B18 - sheet.B44;
  sheet.B49 = sheet.B46 + prior(80);
  sheet.B50 = prior(82);
  sheet.B51 = sheet.B49 - sheet.B50;
  sheet.B52 = prior(84);
  sheet.B54 = sheet.B51 - sheet.B52;
  return sheet;
}

function buildPublishedBalanceSheet(tb, admin) {
  const fixedAssets = sum([6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17].map((row) => tb[`EJ${row}`] || 0));
  const statementAccounts = tb.EJ22 + tb.EJ23 + tb.EJ24;
  const sheet = {
    D2: admin.B32,
    F6: fixedAssets,
    F8: tb.EJ4 + tb.EJ5,
    E10: tb.EJ19,
    E11: tb.EJ20,
    // Cash and the intra transfers row stand in cash at bank whatever the
    // statement accounts do; only an overdrawn set of statement accounts
    // leaves it, for E19.
    E12: (statementAccounts > 0 ? statementAccounts : 0) + tb.EJ25 + tb.EJ26,
    E16: -(tb.EJ28 + tb.EJ29 + tb.EJ30 + tb.EJ31),
    E17: -tb.EJ35,
    E18: -(tb.EJ32 + tb.EJ33 + tb.EJ34),
    // An overdrawn set of statement accounts stands as a creditor instead
    // (E19 = IF(SUM(EJ22:EJ24)<0, -SUM(EJ22:EJ24), 0)), mirroring E12's own
    // test.
    // Row 41's loans and finance leases due within one year join it.
    E19: (statementAccounts < 0 ? -statementAccounts : 0) - (tb.EJ41 || 0),
    E29: -tb.EJ39,
    E30: -tb.EJ40,
    F36: -tb.EJ42,
  };
  // The reserves rows sit under the share capital and roll into the
  // shareholders' funds total, which is the only one of the three the
  // statements quote.
  const revenueReserve = -tb.EJ43;
  const capitalReserve = -tb.EJ44;
  // Prepayments and accrued income (E14) stand after the current assets and
  // accruals and deferred income (F32) after the creditors due after more
  // than one year, as the micro-entity formats place them (Format 1 items D
  // and J): net current assets take the prepayments in and net assets take
  // the accruals out.
  sheet.E14 = tb.EJ21;
  sheet.F32 = -tb.EJ27 + 0;
  sheet.E13 = sheet.E10 + sheet.E11 + sheet.E12;
  sheet.E20 = sheet.E16 + sheet.E17 + sheet.E18 + sheet.E19;
  sheet.F22 = sheet.E13 + sheet.E14 - sheet.E20;
  // Long-term debtors stand after net current assets (F24 = EJ37) and the
  // total takes them in (F26 = SUM(F6:F25)).
  sheet.F24 = tb.EJ37;
  // Called up share capital not paid stands first (F5 = EJ36, Format 1 item
  // A) and provisions for liabilities after the total (F27 = -EJ38); the
  // total takes F5 in (F26 = SUM(F5:F25)) and net assets take F27 out.
  sheet.F5 = tb.EJ36;
  sheet.F27 = -(tb.EJ38 + (tb.EJ45 || 0)) + 0;
  sheet.F26 = sheet.F5 + sheet.F6 + sheet.F8 + sheet.F22 + sheet.F24;
  sheet.F31 = sheet.E29 + sheet.E30;
  sheet.F33 = sheet.F26 - sheet.F27 - sheet.F31 - sheet.F32;
  sheet.F39 = sheet.F36 + revenueReserve + capitalReserve;
  return sheet;
}

// The fixed asset note reads the schedule class by class, and the emoluments
// and tax notes read the trial balance and the working sheet.
function buildPublishedNotes(blocks, tb, corporationTax, admin, depreciationRates, intangibles) {
  const sheet = { A11: admin.B32 };
  const columns = [];
  for (const [className, layout] of Object.entries(SCHEDULE_CLASSES)) {
    const { existing, newAssets } = blocks[className];
    const column = layout.noteColumn;
    columns.push(column);
    sheet[`${column}8`] = Math.max(existing.E, 0);
    sheet[`${column}9`] = Math.max(newAssets.E, 0);
    sheet[`${column}10`] = Math.max(existing.W + newAssets.W, 0);
    sheet[`${column}11`] = sheet[`${column}8`] + sheet[`${column}9`] - sheet[`${column}10`];
    sheet[`${column}14`] = Math.max(existing.F, 0);
    sheet[`${column}15`] = Math.max(existing.I + newAssets.I + existing.AB, 0);
    sheet[`${column}16`] = Math.max(existing.X + newAssets.X, 0);
    sheet[`${column}17`] = sheet[`${column}14`] - sheet[`${column}16`] + sheet[`${column}15`];
    sheet[`${column}20`] = sheet[`${column}11`] - sheet[`${column}17`];
  }
  for (const row of [8, 9, 10, 11, 14, 15, 16, 17, 20]) {
    sheet[`G${row}`] = sum(columns.map((column) => sheet[`${column}${row}`]));
  }
  sheet.B27 = depreciationRates.land;
  sheet.B28 = depreciationRates.plant;
  sheet.B29 = depreciationRates.fixtures;
  sheet.B30 = depreciationRates.computer;
  sheet.B31 = depreciationRates.motor;
  sheet.D35 = tb.EJ66;
  sheet.D41 = corporationTax.K35;
  // Note 6: provisions for liabilities, deferred tax among them.
  sheet.D56 = -tb.EJ38 + 0;
  sheet.D57 = -(tb.EJ45 || 0) + 0;
  sheet.D58 = sheet.D56 + sheet.D57;
  // Note 5: the intangible register's movements (Fixedassets Intangibles row 15).
  sheet.D44 = intangibles.K;
  sheet.D45 = intangibles.L;
  sheet.D46 = intangibles.O;
  sheet.D47 = sheet.D44 + sheet.D45 - sheet.D46;
  sheet.D48 = intangibles.H;
  sheet.D49 = intangibles.N;
  sheet.D50 = intangibles.P;
  sheet.D51 = sheet.D48 + sheet.D49 - sheet.D50;
  sheet.D52 = sheet.D47 - sheet.D51;
  return sheet;
}

function buildDirectorsReport(publishedPl, publishedBalanceSheet, companySecretary) {
  const register = companySecretary["Companysecretary.xlsx!RegisterofMembers"];
  const boardMeeting = companySecretary["Companysecretary.xlsx!Boardmeeting"] || {};
  const sheet = {
    F22: publishedBalanceSheet.D2,
    E87: publishedPl.F9,
    H87: publishedPl.B9,
    D94: boardMeeting.E4 || 0,
    I95: register.G1,
    F97: register.G3 ?? 0,
    F98: register.G4 ?? 0,
  };
  if (publishedPl.F9 > 0) sheet.D89 = publishedPl.F18 / publishedPl.F9;
  if (publishedPl.B9 > 0) sheet.I89 = publishedPl.B18 / publishedPl.B9;
  if (register.A3) sheet.A97 = register.A3;
  if (register.A4) sheet.A98 = register.A4;
  return sheet;
}

// ── Corporation tax working sheet and CT600 ────────────────────────────────

function buildCorporationTax({ admin, trialBalance, blocks, publishedPl, openAccounts, accountsFramework, intangibles }) {
  // Row 85 carries all intangible amortisation; only goodwill's is added
  // back (Intangibles T15 holds the rest).
  const goodwillCharge = trialBalance.EJ85 - intangibles.T;
  const goodwill = goodwillCharge > 0 ? goodwillCharge : 0;
  // The depreciation of a leased asset with no allowances is allowable, so
  // only the rest is added back.
  const depreciableCharge = trialBalance.EJ87 - blocks.whole.AF;
  const depreciation = depreciableCharge > 0 ? depreciableCharge : 0;
  const entertainment = trialBalance[`EJ${TRIAL_BALANCE_ENTERTAINMENT_ROW}`] > 0 ? trialBalance[`EJ${TRIAL_BALANCE_ENTERTAINMENT_ROW}`] : 0;
  // The result of a sale is capital, so it leaves the trading profit, apart
  // from an intangible asset's and a leased asset's with no allowances.
  const { W, X, V } = blocks.leasedWithoutAllowances;
  const disposalResult = trialBalance.EJ86 - intangibles.S - (W - X - V);
  const lossOnDisposal = Math.round(disposalResult * 100) !== 0 ? disposalResult : 0;
  // A sale above its pool is charged: what the pools held, less the sales, is
  // under what the allowances and the pools carried forward add up to.
  const { O, E, Q } = { O: blocks.allExisting.O - blocks.land.existing.O, E: blocks.claimedNew.E, Q: blocks.whole.Q };
  const poolsLessSales = O + E - Q - blocks.claimed.V;
  const balancingCharge = blocks.whole.W > 0 ? Math.max(0, Math.round((blocks.whole.R + blocks.whole.S - poolsLessSales) * 100) / 100) : 0;

  const sheet = {
    E5: admin.L6,
    H5: admin.N7,
    K5: publishedPl.F46,
    I15: Math.max(blocks.allNew.Q, 0),
    I16: Math.max(blocks.allNew.R, 0),
    I17: Math.max(blocks.allExisting.R, 0),
    I18: balancingCharge !== 0 ? -balancingCharge : 0,
  };
  if (lossOnDisposal !== 0) sheet.I6 = lossOnDisposal;
  if (goodwill > 0) sheet.I7 = goodwill;
  if (depreciation > 0) sheet.I8 = depreciation;
  if (entertainment > 0) sheet.I9 = entertainment;
  sheet.K10 = lossOnDisposal + goodwill + depreciation + entertainment;
  sheet.K12 = sheet.K5 + sheet.K10;
  sheet.K20 = sheet.I15 + sheet.I16 + sheet.I17 + sheet.I18;
  sheet.K22 = sheet.K12 - sheet.K20;
  sheet.K24 = -trialBalance.EJ58;
  sheet.K26 = 0;
  sheet.K28 = sheet.K22 + sheet.K24 - sheet.K26;
  sheet.K29 = openAccounts.Q6;
  sheet.K30 = sheet.K28 + sheet.K29;

  const start = fromSerial(admin.L6);
  const financialYears = financialYearsInPeriod(start, fromSerial(admin.N7));
  // The relief limits are a year's, so a shorter period takes its part of them (CTA 2010 s.18D(4)).
  const partOfYear = financialYears.totalDays / (serialOf(addMonths(start, 12)) - admin.L6);
  const charge = apportionCorporationTax(sheet.K28, financialYears.years, financialYears.totalDays, {
    perYear: [6, 7].map((adminRow) => ({
      smallProfitsRatePercent: admin[`P${adminRow}`],
      mainRatePercent: admin[`R${adminRow}`],
      marginalReliefFraction: admin[`S${adminRow}`],
      lowerLimit: admin[`T${adminRow}`] * partOfYear,
      upperLimit: admin[`U${adminRow}`] * partOfYear,
    })),
    associatedCompanies: admin.P14,
    frankedInvestmentIncome: sheet.K29,
  });

  sheet.A33 = financialYears.years[0].days;
  sheet.A34 = financialYears.years[1].days;
  sheet.A35 = financialYears.totalDays;
  sheet.E33 = admin.K6;
  sheet.E34 = admin.K7;
  charge.rows.forEach((row, index) => {
    const sheetRow = 33 + index;
    sheet[`F${sheetRow}`] = row.profitShare;
    sheet[`G${sheetRow}`] = row.ratePercent;
    sheet[`J${sheetRow}`] = row.taxBeforeRelief;
    sheet[`L${sheetRow}`] = row.marginalRelief;
    sheet[`I${sheetRow}`] = row.tax;
  });
  sheet.K35 = Math.round(charge.tax * 100) / 100;
  sheet.K37 = trialBalance.EH35;
  sheet.K39 = sheet.K35 - sheet.K37;
  sheet.marginalRelief = charge.marginalRelief;
  // Deferred tax: the timing difference is the net book value carried
  // forward of the assets that claim allowances less their pool carried
  // forward (Schedule K1 - AI1 - S1). An asset that claims none, such as
  // office premises, never reverses through the tax computation, so its net
  // book value is a permanent difference (FRS 102 29.6, 29.9); it goes in at
  // the year's average rate (K35 / K28), or the small profits rate when
  // there is no taxable profit to average over (FRS 102 29.12, 29.13). The
  // provision is recognised under FRS 102 Section 1A only, and never as an
  // asset (29.7).
  sheet.K41 = blocks.whole.K - blocks.whole.AI - blocks.whole.S;
  // An invoice and its credit note leave a floating point remainder in K28,
  // which is no profit: the test is in whole pence.
  sheet.K42 = Math.round(sheet.K28 * 100) > 0 ? sheet.K35 / sheet.K28 : admin.P7 / 100;
  sheet.K43 = accountsFramework === FRS_102_SECTION_1A_LABEL ? Math.max(0, Math.round(sheet.K41 * sheet.K42 * 100) / 100) : 0;
  return sheet;
}

// The framework Admin!F23 names (the writer enters it), which the deferred
// tax provision reads.
const FRS_102_SECTION_1A_LABEL = "FRS 102 Section 1A";
const FRS_105_LABEL = "FRS 105";
export function accountsFrameworkLabel(book) {
  return accountsFrameworkIsFrs102(book) ? FRS_102_SECTION_1A_LABEL : FRS_105_LABEL;
}

/** Whether the book's accounts follow FRS 102 Section 1A; FRS 105 is the other framework. */
export function accountsFrameworkIsFrs102(book) {
  return book?.entityInformation?.["diya-gl:accountsFramework"] === "frs102-section-1a";
}

function corporationTaxReads(sheet) {
  const reads = {};
  for (const [key, value] of Object.entries(sheet)) if (/^[A-Z]+\d+$/.test(key)) reads[key] = value;
  return reads;
}

// The filed form, box by box, from the working sheet beside it. A form states
// a figure only when there is one to state: a box the sheet leaves blank
// rather than nil is left out here too, and a year that made a loss files
// nothing in the trading profit and chargeable profit boxes.
function buildCt600(corporationTax, pl, admin) {
  const sheet = {
    B33: admin.L6,
    M33: admin.N7,
    AK66: pl.B9,
    C126: corporationTax.E33,
    N126: corporationTax.F33,
    AA126: corporationTax.G33,
    AJ126: corporationTax.J33,
    AJ128: corporationTax.J34,
    Y118: admin.P14,
    Z114: corporationTax.K29,
  };
  // The second financial year's row is stated only when the period reaches
  // into it.
  if (corporationTax.A34 > 0) {
    sheet.C128 = corporationTax.E34;
    sheet.N128 = corporationTax.F34;
    sheet.AA128 = corporationTax.G34;
    sheet.Y120 = admin.P14;
  }
  if (corporationTax.K22 > 0) sheet.Z70 = corporationTax.K22;
  // Box 160 takes the losses that the profit in box 155 can use.
  const lossesUsed = Math.min(corporationTax.K22, corporationTax.K26);
  if (lossesUsed > 0) sheet.Z72 = lossesUsed;
  if (corporationTax.K22 < 0) sheet.Q206 = -corporationTax.K22;
  if (corporationTax.K24 > 0) sheet.AJ76 = corporationTax.K24;
  sheet.AJ74 = (sheet.Z70 || 0) - (sheet.Z72 || 0);
  sheet.AJ92 = Math.max(sheet.AJ74, 0) + (sheet.AJ76 || 0);
  // A trading loss of the year meets the interest it can reach, as the working
  // sheet's chargeable profit nets them, so box 30 carries what was set off.
  if (corporationTax.K22 < 0 && corporationTax.K24 > 0) sheet.Z98 = Math.min(-corporationTax.K22, corporationTax.K24);
  sheet.AJ110 = sheet.AJ92 - (sheet.Z98 || 0);
  sheet.AJ131 = sheet.AJ126 + sheet.AJ128;
  sheet.Y133 = corporationTax.marginalRelief;
  sheet.Y135 = corporationTax.K35;
  sheet.AJ145 = sheet.Y135;
  sheet.AJ154 = corporationTax.K37 > 0 ? corporationTax.K37 : 0;
  sheet.AJ159 = sheet.AJ145 > 0 ? sheet.AJ145 - sheet.AJ154 : 0;
  sheet.AJ166 = sheet.AJ159 > 0 ? sheet.AJ159 : 0;
  if (sheet.Y135 > 0 && sheet.AJ110 !== 0) sheet.W137 = (sheet.Y135 * 100) / sheet.AJ110;
  return sheet;
}

// ── VAT interface and returns ──────────────────────────────────────────────

// One interface row per VAT period, in date order: the two periods before the
// accounting year, its own twelve months, then the three after. Columns E, G,
// I and K carry the rolling three-row sums a quarterly return reads, and each
// return looks its own quarter end up in column B.
function buildVatReturns(salesMonths, purchaseMonths, period, scenario, rate) {
  // Column M carries the first Sales tab's flat-rate marker on every row, and a
  // return on the scheme puts the gross turnover in box 6.
  const flatRateMarker = vatFlatRateFor(scenario);
  const rows = [];
  for (let row = VATINTERFACE_FIRST_ROW; row <= VATINTERFACE_LAST_ROW; row++) {
    const adminRow = VATINTERFACE_FIRST_ADMIN_ROW + (row - VATINTERFACE_FIRST_ROW) * 2;
    const monthIndex = row - VATINTERFACE_FIRST_MONTH_ROW;
    const tab = monthIndex >= 0 && monthIndex < 12 ? period.tabs[monthIndex] : null;
    const straddling = straddlingTotals(scenario, row, rate);
    const end = serialOf(period.adminMonthEnd(adminRow));
    rows.push({
      row,
      end,
      due: vatDueDateSerial(end),
      salesNet: tab ? salesMonths[tab].H1 : straddling.salesNet,
      salesVat: tab ? salesMonths[tab].G1 : straddling.salesVat,
      purchasesNet: tab ? purchaseMonths[tab].H1 : straddling.purchasesNet,
      purchasesVat: tab ? purchaseMonths[tab].G1 : straddling.purchasesVat,
      purchasesVatBearingNet: tab ? purchaseMonths[tab].I1 : straddling.purchasesVatBearingNet,
    });
  }

  const byRow = Object.fromEntries(rows.map((entry) => [entry.row, entry]));
  const rolling = (row, field) => sum([row - 2, row - 1, row].map((index) => (byRow[index] ? byRow[index][field] : 0)));

  const sheet = {};
  for (const entry of rows) {
    sheet[`B${entry.row}`] = entry.end;
    sheet[`C${entry.row}`] = entry.due;
    sheet[`D${entry.row}`] = entry.salesNet;
    sheet[`F${entry.row}`] = entry.salesVat;
    sheet[`H${entry.row}`] = entry.purchasesNet;
    sheet[`J${entry.row}`] = entry.purchasesVat;
    sheet[`M${entry.row}`] = flatRateMarker;
    sheet[`N${entry.row}`] = entry.purchasesVatBearingNet;
    if (entry.row < VATINTERFACE_FIRST_MONTH_ROW) continue;
    sheet[`E${entry.row}`] = rolling(entry.row, "salesNet");
    sheet[`G${entry.row}`] = rolling(entry.row, "salesVat");
    sheet[`I${entry.row}`] = rolling(entry.row, "purchasesNet");
    sheet[`K${entry.row}`] = rolling(entry.row, "purchasesVat");
    sheet[`O${entry.row}`] = rolling(entry.row, "purchasesVatBearingNet");
  }

  const results = { "Vatreturns.xlsx!Vatinterface": sheet };
  for (let quarter = 1; quarter <= 5; quarter++) {
    const row = VATINTERFACE_FIRST_MONTH_ROW - 1 + quarter * 3;
    const outputVat = sheet[`G${row}`] || 0;
    const inputVat = sheet[`K${row}`] || 0;
    results[`Vatreturns.xlsx!VATQtr${quarter}`] = {
      G5: byRow[row].end,
      G7: byRow[row].due,
      G9: outputVat,
      G13: outputVat,
      G15: inputVat,
      G17: outputVat - inputVat,
      G21: (sheet[`E${row}`] || 0) + (flatRateMarker > 0 ? outputVat : 0),
      // On the scheme box 7 holds only the purchases that carry VAT, the capital goods (VAT Notice 700/12 section 4.1).
      G23: sheet[`${flatRateMarker > 0 ? "O" : "I"}${row}`] || 0,
    };
  }
  return results;
}

function straddlingTotals(scenario, row, rate) {
  const totals = { salesNet: 0, salesVat: 0, purchasesNet: 0, purchasesVat: 0, purchasesVatBearingNet: 0 };
  const period = Object.entries(STRADDLING_PERIOD_ROWS).find(([, entryRow]) => entryRow === row)?.[0];
  if (!period) return totals;
  for (const entry of scenario.vat_straddling_sales || []) {
    if (entry.period !== period) continue;
    const entryRate = transactionVatRate(entry, rate);
    totals.salesVat += sheetVat(entry.amount, entryRate);
    totals.salesNet += sheetNet(entry.amount, entryRate);
  }
  for (const entry of scenario.vat_straddling_purchases || []) {
    if (entry.period !== period) continue;
    const entryRate = transactionVatRate(entry, rate);
    const vat = sheetVat(entry.amount, entryRate);
    totals.purchasesVat += vat;
    totals.purchasesNet += sheetNet(entry.amount, entryRate);
    if (vat !== 0) totals.purchasesVatBearingNet += sheetNet(entry.amount, entryRate);
  }
  return totals;
}

// ── Attribution ────────────────────────────────────────────────────────────

// The schedule columns a disposal moves. Cost, depreciation and the tax
// written-down value brought forward follow the asset alone; net book value
// carried forward, the disposal columns and every capital allowance column
// also follow the sale that disposed of it.
const SCHEDULE_ASSET_ONLY_COLUMNS = new Set(["E", "F", "G", "I", "J", "O"]);
const SCHEDULE_DISPOSAL_ONLY_COLUMNS = new Set(["V"]);
const SCHEDULE_TOTAL_COLUMNS = ["E", "F", "G", "I", "J", "K", "O", "Q", "R", "S", "V", "W", "X", "Y", "Z", "AB", "AF", "AG", "AI"];
// Columns that total only some of the assets, each with the column it totals:
// the leased assets with no allowances (AF, AG) and every asset that claims
// none (AI).
const SCHEDULE_PART_COLUMNS = {
  AF: { source: "I", takes: (row) => row.noCapitalAllowance },
  AG: { source: "K", takes: (row) => row.noCapitalAllowance },
  AI: { source: "K", takes: (row) => !row.claimsAllowances },
};

function rowColumnEntries(rowEntries, row, column) {
  const entries = rowEntries.get(row);
  if (!entries) return new Set();
  if (SCHEDULE_ASSET_ONLY_COLUMNS.has(column)) return entries.asset;
  if (SCHEDULE_DISPOSAL_ONLY_COLUMNS.has(column)) return entries.disposal;
  return unionOf(entries.asset, entries.disposal);
}

// scheduleTotals() and scheduleBlocks(), column by column, over entry sets.
function scheduleTotalEntries(rows, rowEntries) {
  return Object.fromEntries(
    SCHEDULE_TOTAL_COLUMNS.map((column) => {
      const part = SCHEDULE_PART_COLUMNS[column];
      const totalled = part ? rows.filter(part.takes) : rows;
      return [column, unionOf(...totalled.map((row) => rowColumnEntries(rowEntries, row, part?.source ?? column)))];
    }),
  );
}

function scheduleBlockEntries(rows, rowEntries) {
  const blocks = {};
  for (const className of Object.keys(SCHEDULE_CLASSES)) {
    blocks[className] = {
      existing: scheduleTotalEntries(
        rows.filter((row) => row.assetClass === className && !row.acquiredInYear),
        rowEntries,
      ),
      newAssets: scheduleTotalEntries(
        rows.filter((row) => row.assetClass === className && row.acquiredInYear),
        rowEntries,
      ),
    };
  }
  blocks.allExisting = scheduleTotalEntries(
    rows.filter((row) => !row.acquiredInYear),
    rowEntries,
  );
  blocks.allNew = scheduleTotalEntries(
    rows.filter((row) => row.acquiredInYear),
    rowEntries,
  );
  blocks.whole = scheduleTotalEntries(rows, rowEntries);
  return blocks;
}

// The entries behind each cell computeLtd() writes, cell for cell beside the
// arithmetic above: a journal, bank or payroll cell takes the transactions it
// folds, a trial balance row every line that posts to its account, and a
// derived cell the union of the cells it is computed from. A figure the book
// states outside its lines (a tax rate, a register, the board minute, a hire
// purchase agreement, an asset already owned) has none.
function attributeLtdResults(attribution, context) {
  const { results, scenario, rate, tabs, trialBalance, salesEntries, purchaseEntries, bankEntries } = context;
  const {
    payrollEntries,
    isDirectorsLine,
    payslipLinesByTab,
    scheduleRows,
    scheduleRowEntries,
    openingBalance,
    journalRows,
    journalEntries,
    priorPeriodAdjustmentEntries,
  } = context;
  const a = attributionWriter(attribution);
  const none = () => new Set();
  const all = (months) => unionOf(...months);

  for (const [sheet, cells] of Object.entries(results)) for (const cell of Object.keys(cells)) a.set(sheet, cell);

  // ── The folds ──
  const salesMonthly = (column) => tabs.map((tab) => salesEntries[tab][`${column}1`] ?? none());
  const purchasesMonthly = (column) => tabs.map((tab) => purchaseEntries[tab][`${column}1`] ?? none());
  const bankCodeMonthEntries = (code, side) =>
    tabs.map((tab) =>
      unionOf(...Object.values(bankEntries).map((file) => file.months[tab][side === "receipt" ? "receiptCodes" : "paymentCodes"][code])),
    );
  const receipts = (code) => bankCodeMonthEntries(code, "receipt");
  const payments = (code) => bankCodeMonthEntries(code, "payment");
  const bankFileMonths = (file) => Object.values(file.months).map((month) => unionOf(month.receipts, month.payments));

  const payrollTab = (keep = () => true) =>
    Object.fromEntries(tabs.map((tab) => [tab, entriesOf((payrollEntries[tab] || []).filter((entry) => keep(entry)))]));
  const payroll = payrollTab();
  const employeePayroll = payrollTab((entry) => !isDirectorsLine(entry));
  const directorPayroll = payrollTab(isDirectorsLine);
  const studentLoanEntries = Object.fromEntries(
    tabs.map((tab) => [tab, entriesOf((payrollEntries[tab] || []).filter((entry) => entry.studentLoan))]),
  );

  const blocks = scheduleBlockEntries(scheduleRows, scheduleRowEntries);

  const opening = fieldEntriesOf(openingBalance);
  const openingField = (key) => opening[key] ?? none();
  const openingCost = (key) => opening.fixed_asset_cost?.[key] ?? none();
  const openingDepreciation = (key) => opening.fixed_asset_depreciation?.[key] ?? none();

  // ── Journal and bank tabs ──
  for (const tab of tabs) {
    for (const cell of Object.keys(results[`Sales.xlsx!${tab}`])) a.set(`Sales.xlsx!${tab}`, cell, salesEntries[tab][cell]);
    for (const cell of Object.keys(results[`Purchases.xlsx!${tab}`])) a.set(`Purchases.xlsx!${tab}`, cell, purchaseEntries[tab][cell]);
  }
  for (const [fileName, file] of Object.entries(bankEntries)) {
    const months = bankFileMonths(file);
    a.set(`${fileName}!${tabs[11]}`, "A1", file.opening, ...months.slice(0, 11));
    a.set(`${fileName}!${tabs[11]}`, "A2", file.opening, ...months);
  }

  // ── In-year journals ──
  a.set(JOURNALS_SHEET, `${JOURNALS_DEBIT_LESS_CREDIT_COLUMN}${JOURNALS_CHECK_ROW}`, entriesOf(journalRows));
  for (const { account, trialBalanceRow, column } of journalCodeColumns()) {
    const rowsWhere = (keep) => entriesOf(journalRows.filter(keep));
    a.set(
      JOURNALS_SHEET,
      `${column}${JOURNALS_YEAR_TOTAL_ROW}`,
      rowsWhere((row) => row.account === account),
    );
    a.set(
      JOURNALS_SHEET,
      `${column}${JOURNALS_CHECK_ROW}`,
      rowsWhere((row) => journalTrialBalanceRow(row.account) === trialBalanceRow),
    );
  }

  // ── Fixed assets ──
  const SCHEDULE = "Fixedassets.xlsx!Schedule";
  for (const [className, layout] of Object.entries(SCHEDULE_CLASSES)) {
    const block = blocks[className];
    for (const column of ["E", "F", "I", "W", "X"]) {
      a.set(SCHEDULE, `${column}${layout.existingTotalRow}`, block.existing[column]);
      a.set(SCHEDULE, `${column}${layout.newTotalRow}`, block.newAssets[column]);
    }
    a.set(SCHEDULE, `AB${layout.existingTotalRow}`, block.existing.AB);
    a.set(
      SCHEDULE,
      `B${layout.existingTotalRow}`,
      block.existing.E,
      block.existing.F,
      openingCost(layout.openingKey),
      openingDepreciation(layout.openingKey),
    );
  }
  a.set(SCHEDULE, "E57", blocks.allExisting.E);
  a.set(SCHEDULE, "E110", blocks.allNew.E);
  for (const column of ["E", "F", "I", "J", "K", "Q", "R", "S", "V", "W", "X", "Y", "Z", "AB", "AF", "AG", "AI"])
    a.set(SCHEDULE, `${column}1`, blocks.whole[column]);
  a.set(SCHEDULE, "G1", blocks.allExisting.G);
  const firstMotorRow = SCHEDULE_CLASSES.motor.existingRows[0];
  const motorRow = scheduleRows.find((row) => row.row === firstMotorRow && !row.acquiredInYear);
  if (motorRow) {
    for (const column of ["O", "R", "S", "V", "Y"]) {
      a.set(SCHEDULE, `${column}${firstMotorRow}`, rowColumnEntries(scheduleRowEntries, motorRow, column));
    }
  }
  const FAR = "Fixedassets.xlsx!FAreconciliation";
  a.set(FAR, "E11", blocks.allNew.E);
  a.set(FAR, "E13", ...purchasesMonthly("AI"));
  a.set(FAR, "E15", a.cells(FAR, "E11", "E13"));
  a.set(FAR, "K11", blocks.whole.V);
  a.set(FAR, "K13", ...salesMonthly("U"));
  a.set(FAR, "K15", a.cells(FAR, "K11", "K13"));

  // ── Payroll ──
  tabs.forEach((tab, index) => {
    for (const [firstRow, sets] of [
      [WAGES_INTERFACE_EMPLOYEE_FIRST_ROW, employeePayroll],
      [WAGES_INTERFACE_DIRECTOR_FIRST_ROW, directorPayroll],
    ]) {
      for (const column of ["C", "D", "E", "F", "G", "H", "M", "N"]) a.set("WagesInterface", `${column}${firstRow + index}`, sets[tab]);
    }
    for (const column of ["I", "O", "P", "Q"])
      a.set("WagesInterface", `${column}${WAGES_INTERFACE_EMPLOYEE_FIRST_ROW + index}`, payroll[tab]);
  });
  PAYE_SCHEDULE_MONTH_TABS.forEach((tab, taxMonth) => {
    const row = PAYE_SCHEDULE_FIRST_ROW + taxMonth;
    for (const column of ["D", "E", "I"]) a.set("Payslips.xlsx!Payment", `${column}${row}`, payroll[tab]);
  });
  tabs.forEach((tab, monthIndex) => {
    const key = `Payslips.xlsx!${tab}`;
    const entries = payrollEntries[tab] || [];
    if (PAYSLIPS_DIRECTLY_READ_MONTH_INDEXES.includes(monthIndex)) {
      const lines = payslipLinesByTab[tab];
      payslipsMonthEntryRows(monthIndex).forEach((row, index) => {
        if (!lines[index]) return;
        for (const column of Object.values(PAYSLIPS_ENTRY_COLUMNS)) {
          if (results[key][`${column}${row}`] !== undefined) a.set(key, `${column}${row}`, lines[index].entries);
        }
      });
      if (entries.length > 0) a.set(key, payslipsWagesPaidCell(monthIndex), [entries[0]]);
    }
    for (const field of ["employerNI", "employeeNI", "incomeTax"]) a.set(key, PAYE_SCHEDULE_MONTH_TAB_CELLS[field], payroll[tab]);
    a.set(key, PAYE_SCHEDULE_MONTH_TAB_CELLS.studentLoan, studentLoanEntries[tab]);
  });
  if (scenario.payroll) {
    const PRINT = `Payslips.xlsx!${PAYSLIP_PRINT_SHEET}`;
    const printed = (payrollEntries[tabs[PAYSLIP_PRINT_PERIOD - 1]] || []).slice(0, 1);
    if (printed.length > 0) {
      a.set(PRINT, PAYSLIP_PRINT_CELLS.periodEnd, printed);
      for (const cell of Object.keys(PAYSLIP_PRINT_PERIOD_CELLS)) a.set(PRINT, cell, printed);
      const toDate = tabs.slice(0, PAYSLIP_PRINT_PERIOD).flatMap((tab) => (payrollEntries[tab] || []).slice(0, 1));
      for (const cell of Object.keys(PAYSLIP_PRINT_TO_DATE_CELLS)) a.set(PRINT, cell, toDate);
      a.set(PRINT, "M18", printed);
    }
  }

  // ── Stock ──
  const STOCK = "Stock";
  const materialsActive = scenario.stock?.materials_percent !== undefined;
  const productASales = salesMonthly("O");
  const materialsBought = purchasesMonthly("O");
  const stockMovements = tabs.map((_, index) => (materialsActive ? unionOf(materialsBought[index], productASales[index]) : none()));
  a.set(STOCK, "D6", openingField("stock"));
  a.set(STOCK, "D30", a.get(STOCK, "D6"), ...stockMovements);
  a.set(STOCK, "AB30", scenario.stock?.closing === undefined ? a.get(STOCK, "D30") : none());
  a.set(STOCK, "Z30", a.cells(STOCK, "AB30", "D30"));
  stockMovements[11] = unionOf(stockMovements[11], a.get(STOCK, "Z30"));

  // ── Opening balance sheet ──
  const OA = "OpenAccounts";
  const costKeys = Object.keys(opening.fixed_asset_cost || {});
  const depreciationKeys = Object.keys(opening.fixed_asset_depreciation || {});
  a.set(OA, "E13", ...costKeys.map(openingCost), ...depreciationKeys.map(openingDepreciation));
  a.set(OA, "E15", openingField("stock"));
  a.set(OA, "E16", openingField("trade_debtors"));
  a.set(OA, "E18", ...["current_account", "savings_account", "credit_card", "cash"].map(openingField));
  a.set(OA, "E20", openingField("trade_creditors"));
  a.set(OA, "E24", openingField("corporation_tax"));
  a.set(OA, "E26", ...["paye_due", "vat_due", "cis_due"].map(openingField));
  a.set(OA, "E30", openingField("directors_loan"));
  a.set(OA, "E33", openingField("share_capital"));
  a.set(OA, "E34", openingField("retained_earnings"));
  a.set(
    OA,
    "E37",
    a.get(OA, "E13"),
    ...Object.entries(opening)
      .filter(([key]) => !key.startsWith("fixed_asset_"))
      .map(([, entries]) => entries),
  );

  // ── Trial balance ──
  // Held apart from the published reads, so every row the statements read is
  // to hand whether the reconciliation reads it or not.
  const tb = {};
  const tbMonthly = {};
  const openingRows = {
    D6: openingCost("land_buildings"),
    D7: openingCost("plant_machinery"),
    D8: openingCost("fixtures_fittings"),
    D9: openingCost("computer_technology"),
    D10: openingCost("motor_vehicles"),
    D11: openingDepreciation("land_buildings"),
    D12: openingDepreciation("plant_machinery"),
    D13: openingDepreciation("fixtures_fittings"),
    D14: openingDepreciation("computer_technology"),
    D15: openingDepreciation("motor_vehicles"),
    D19: openingField("stock"),
    D20: unionOf(openingField("trade_debtors"), openingField("doubtful_debts_provision")),
    D21: openingField("prepayments_accrued_income"),
    D22: openingField("current_account"),
    D23: openingField("savings_account"),
    D24: openingField("credit_card"),
    D25: openingField("cash"),
    D27: openingField("accruals_deferred_income"),
    D28: openingField("trade_creditors"),
    D29: openingField("net_wages_due"),
    D30: unionOf(openingField("wage_deductions_due"), openingField("pension_contributions_due")),
    D31: openingField("dividends_due"),
    D32: openingField("cis_due"),
    D33: openingField("vat_due"),
    D34: openingField("paye_due"),
    D35: openingField("corporation_tax"),
    D36: openingField("share_capital_not_paid"),
    D37: openingField("long_term_debtors"),
    D38: openingField("provisions_for_liabilities"),
    D39: openingField("directors_loan"),
    D40: unionOf(openingField("long_term_creditors"), openingField("finance_lease_liabilities"), openingField("loans_due_within_one_year")),
    D41: openingField("loans_due_within_one_year"),
    D42: openingField("share_capital"),
    D43: openingField("retained_earnings"),
    D44: openingField("capital_reserves"),
    D45: openingField("deferred_tax"),
  };
  for (const [row, entries] of Object.entries(priorPeriodAdjustmentEntries)) {
    openingRows[`D${row}`] = unionOf(openingRows[`D${row}`] ?? new Set(), entries);
  }
  openingRows.D4 = openingField("intangible_cost");
  openingRows.D5 = openingField("intangible_amortisation");
  Object.assign(tb, openingRows);
  tb.D91 = unionOf(...Object.values(openingRows));
  const D = (row) => tb[`D${row}`] ?? none();
  tb.EJ4 = D(4);
  tb.EJ5 = D(5);

  tbMonthly[53] = salesMonthly("O");
  tbMonthly[54] = salesMonthly("P");
  tbMonthly[55] = salesMonthly("Q");
  tbMonthly[56] = salesMonthly("R");
  tbMonthly[57] = salesMonthly("S");
  tbMonthly[58] = receipts("K");
  tbMonthly[60] = purchasesMonthly("O").map((entries, index) => unionOf(entries, stockMovements[index]));
  tbMonthly[61] = purchasesMonthly("P");
  tbMonthly[62] = purchasesMonthly("Q");
  tbMonthly[63] = tabs.map(() => none());
  tbMonthly[64] = tabs.map((tab) => employeePayroll[tab]);
  tbMonthly[65] = purchasesMonthly("S");
  tbMonthly[66] = purchasesMonthly("R").map((entries, index) => unionOf(entries, directorPayroll[tabs[index]]));
  tbMonthly[67] = tabs.map((tab) => payroll[tab]);
  const expenseColumns = { 68: "T", 69: "U", 70: "V", 71: "W", 72: "X", 73: "Y", 74: "Z", 75: "AA", 76: "AB", 77: "AC", 78: "AD" };
  Object.assign(expenseColumns, { 79: "AE", 80: "AF" });
  for (const [row, column] of Object.entries(expenseColumns)) tbMonthly[row] = purchasesMonthly(column);
  tbMonthly[81] = salesMonthly("T");
  tbMonthly[82] = payments("J");
  tbMonthly[83] = payments("B");
  tbMonthly[TRIAL_BALANCE_DONATIONS_ROW] = purchasesMonthly(PURCHASE_ANALYSIS_COLUMNS[DONATIONS_CODE]);
  tbMonthly[85] = purchasesMonthly("AH");
  const lossOnDisposal = unionOf(blocks.whole.W, blocks.whole.X, blocks.whole.V);
  tbMonthly[86] = tabs.map(() => lossOnDisposal);
  tbMonthly[87] = tabs.map(() => unionOf(blocks.whole.I, blocks.whole.AB));
  tbMonthly[88] = receipts("X");
  tbMonthly[89] = payments("X");
  tbMonthly[TRIAL_BALANCE_ENTERTAINMENT_ROW] = purchasesMonthly(PURCHASE_ANALYSIS_COLUMNS.e);
  tbMonthly[19] = stockMovements;
  for (const [row, months] of Object.entries(journalEntries)) {
    if (tbMonthly[row]) tbMonthly[row] = tbMonthly[row].map((entries, index) => unionOf(entries, months[index]));
  }
  for (const [row, months] of Object.entries(tbMonthly)) tb[`EJ${row}`] = unionOf(all(months), D(row));
  const journal = (row) => all(journalEntries[row] || []);
  tb.EH58 = unionOf();
  tb.EH35 = unionOf();

  for (const [className, row] of Object.entries(SCHEDULE_COST_ROWS)) {
    const block = blocks[className];
    tb[`EJ${row}`] = unionOf(D(row), block.newAssets.E, block.existing.W, block.newAssets.W);
  }
  for (const [className, row] of Object.entries(SCHEDULE_DEPRECIATION_ROWS)) {
    const block = blocks[className];
    tb[`EJ${row}`] = unionOf(D(row), block.existing.I, block.newAssets.I, block.existing.AB, block.existing.X, block.newAssets.X);
  }
  tb.EJ16 = unionOf(all(purchasesMonthly("AI")), blocks.allNew.E);
  tb.EJ17 = unionOf(all(salesMonthly("U")), lossOnDisposal);

  const bankFile = (fileName) => all(bankFileMonths(bankEntries[fileName]));
  tb.EJ20 = unionOf(D(20), all(salesMonthly("F")), all(salesMonthly(SALES_CIS_COLUMN)), all(receipts("DR")), journal(20));
  tb.EJ21 = unionOf(D(21), journal(21));
  tb.EJ22 = unionOf(D(22), bankFile("Currentaccount.xlsx"));
  tb.EJ23 = unionOf(D(23), bankFile("Savingaccount.xlsx"));
  tb.EJ24 = unionOf(D(24), bankFile("Creditcardaccount.xlsx"));
  tb.EJ25 = unionOf(D(25), bankFile("Cashaccount.xlsx"));
  tb.EJ26 = unionOf(
    ...Object.entries(bankEntries).flatMap(([fileName, file]) =>
      Object.values(file.months).flatMap((month) =>
        BANK_LAYOUTS[fileName].transfers.flatMap((code) => [month.receiptCodes[code], month.paymentCodes[code]]),
      ),
    ),
  );
  tb.EJ27 = unionOf(D(27), journal(27));
  tb.EJ28 = unionOf(D(28), all(purchasesMonthly("F")), all(purchasesMonthly(PURCHASES_CIS_COLUMN)), all(payments("CR")), journal(28));
  tb.EJ29 = unionOf(D(29), ...tabs.map((tab) => payroll[tab]), all(payments("W")), journal(29));
  const deductionEntries = tabs.map((tab) =>
    entriesOf((payrollEntries[tab] || []).filter((entry) => entry.otherDeductions || entry.pensionEmployer)),
  );
  tb.EJ30 = unionOf(D(30), ...deductionEntries, all(payments("PN")), journal(30));
  tb.EJ31 = unionOf(D(31), all(payments("DV")), journal(31));
  const bothSides = (code) => unionOf(all(receipts(code)), all(payments(code)));
  tb.EJ32 = unionOf(D(32), all(salesMonthly(SALES_CIS_COLUMN)), all(purchasesMonthly(PURCHASES_CIS_COLUMN)), bothSides("RC"), journal(32));
  tb.EJ33 = unionOf(D(33), all(salesMonthly("G")), all(purchasesMonthly("G")), bothSides("RV"), journal(33));
  tb.L34 = payroll[tabs[0]];
  tb.EJ34 = unionOf(D(34), all(payments("RP")), ...tabs.map((tab) => payroll[tab]), journal(34));
  tb.EJ37 = unionOf(D(37), bothSides("LDR"), journal(37));
  tb.EJ36 = D(36);
  tb.EJ38 = unionOf(D(38), journal(38));
  tb.EJ39 = unionOf(D(39), bothSides("DL"), journal(39));
  tb.EJ40 = unionOf(D(40), bothSides("LCR"), journal(40));
  tb.EJ41 = unionOf(D(41), journal(41));
  tb.EJ42 = D(42);
  tb.EJ44 = unionOf(D(44), journal(44));
  tb.EJ48 = none();
  const corporationTaxCreditorBeforeCharge = unionOf(D(35), all(payments("RT")));
  const EJ = (row) => tb[`EJ${row}`] ?? none();

  // ── Management profit and loss ──
  const PL = "MnthP&L";
  const setMonths = (row, months) => tabs.forEach((_, index) => a.set(PL, `${MONTH_COLS[index]}${row}`, months[index]));
  const setRow = (row, months) => {
    setMonths(row, months);
    a.set(PL, `B${row}`, ...months);
  };
  // A computed month cell is computed from the same month's cells of the rows it reads.
  const setMonthsFrom = (row, rows) =>
    setMonths(
      row,
      tabs.map((_, index) => a.cells(PL, ...rows.map((source) => `${MONTH_COLS[index]}${source}`))),
    );
  const monthsOfRows = (...rows) => tabs.map((_, index) => unionOf(...rows.map((source) => tbMonthly[source][index])));
  for (const row of SALES_PL_ROWS) setRow(row, tbMonthly[row + SALES_ROW_OFFSET]);
  setRow(
    9,
    tabs.map((_, index) => unionOf(...SALES_PL_ROWS.map((row) => a.get(PL, `${MONTH_COLS[index]}${row}`)))),
  );
  setMonths(11, tbMonthly[60]);
  a.set(PL, "B11", EJ(60));
  setRow(12, tbMonthly[61]);
  setRow(13, tbMonthly[62]);
  setMonthsFrom(14, [11, 12, 13]);
  a.set(PL, "B14", a.cells(PL, "B11", "B12", "B13"));
  setMonthsFrom(16, [9, 14]);
  a.set(PL, "B16", a.cells(PL, "B9", "B14"));
  setMonths(18, monthsOfRows(64, 65));
  a.set(PL, "B18", EJ(64), EJ(65));
  setMonths(19, tbMonthly[66]);
  a.set(PL, "B19", EJ(66));
  setMonths(20, tbMonthly[67]);
  a.set(PL, "B20", EJ(67));
  for (const [row, source] of Object.entries(EXPENSE_PL_ROWS)) {
    const months =
      Number(row) === ADVERTISING_PL_ROW
        ? tbMonthly[source].map((entries, index) => unionOf(entries, tbMonthly[TRIAL_BALANCE_ENTERTAINMENT_ROW][index]))
        : tbMonthly[source];
    setRow(row, months);
  }
  setRow(SALES_BAD_DEBT_ROW, tbMonthly[81]);
  setMonths(35, tbMonthly[82]);
  a.set(PL, "B35", EJ(82));
  setMonths(36, monthsOfRows(83, 88, 89, 63));
  a.set(PL, "B36", EJ(83), EJ(88), EJ(89), EJ(63));
  setRow(37, tbMonthly[84]);
  setRow(38, tbMonthly[85]);
  setRow(39, tbMonthly[86]);
  setRow(40, tbMonthly[87]);
  const overheadRows = Array.from({ length: 23 }, (_, index) => 18 + index);
  setMonthsFrom(41, overheadRows);
  a.set(PL, "B41", a.cells(PL, ...overheadRows.map((row) => `B${row}`)));
  setMonthsFrom(43, [16, 41]);
  a.set(PL, "B43", a.cells(PL, "B16", "B41"));
  setMonths(44, tbMonthly[58]);
  a.set(PL, "B44", ...tbMonthly[58]);
  setMonthsFrom(45, [43, 44]);
  a.set(PL, "B45", a.cells(PL, "B43", "B44"));

  // ── Published profit and loss, the tax charge, and the closing rows ──
  const PPL = "PubP&L";
  a.set(PPL, "F7", EJ(53), EJ(54), EJ(55), EJ(56));
  a.set(PPL, "F8", EJ(57));
  a.set(PPL, "F9", a.cells(PPL, "F7", "F8"));
  a.set(PPL, "F16", a.get(PL, "B14"));
  a.set(PPL, "F44", a.get(PL, "B41"));
  a.set(PPL, "F18", a.cells(PPL, "F9", "F16"));
  a.set(PPL, "F46", a.cells(PPL, "F18", "F44"));
  a.set(PPL, "F49", a.get(PPL, "F46"), EJ(58));

  const CT = "CorporationTax";
  a.set(CT, "K5", a.get(PPL, "F46"));
  a.set(CT, "I15", blocks.allNew.Q);
  a.set(CT, "I16", blocks.allNew.R);
  a.set(CT, "I17", blocks.allExisting.R);
  a.set(CT, "I18", blocks.whole.W, blocks.whole.Z, blocks.whole.Y);
  a.set(CT, "I6", EJ(86));
  a.set(CT, "I7", EJ(85));
  a.set(CT, "I8", EJ(87), blocks.whole.AF);
  a.set(CT, "I9", EJ(TRIAL_BALANCE_ENTERTAINMENT_ROW));
  a.set(CT, "K10", a.cells(CT, "I6", "I7", "I8", "I9"));
  a.set(CT, "K12", a.cells(CT, "K5", "K10"));
  a.set(CT, "K20", a.cells(CT, "I15", "I16", "I17", "I18"));
  a.set(CT, "K22", a.cells(CT, "K12", "K20"));
  a.set(CT, "K24", EJ(58));
  a.set(CT, "K26");
  a.set(CT, "K28", a.cells(CT, "K22", "K24", "K26"));
  a.set(CT, "K29");
  a.set(CT, "K30", a.cells(CT, "K28", "K29"));
  const charged = a.cells(CT, "K28", "K29");
  for (const row of [33, 34]) for (const column of ["F", "J", "L", "I"]) a.set(CT, `${column}${row}`, charged);
  a.set(CT, "K35", charged);
  a.set(CT, "K37", tb.EH35);
  a.set(CT, "K39", a.cells(CT, "K35", "K37"));
  a.set(CT, "K41", blocks.whole.K, blocks.whole.AI, blocks.whole.S);
  a.set(CT, "K42", a.cells(CT, "K35", "K28"));
  a.set(CT, "K43", a.cells(CT, "K41", "K42"));

  tb.EJ35 = unionOf(corporationTaxCreditorBeforeCharge, a.get(CT, "K35"), tb.EH35);
  tb.EJ47 = a.get(CT, "K35");
  tb.EJ45 = unionOf(D(45), a.get(CT, "K43"));
  tb.EJ50 = unionOf(D(45), a.get(CT, "K43"));
  a.set(PPL, "F50", tb.EJ47, tb.EJ50);
  a.set(PPL, "F51", a.cells(PPL, "F49", "F50"));
  a.set(PPL, "F52", tb.EJ48);
  a.set(PPL, "F54", a.cells(PPL, "F51", "F52"));
  tb.EJ43 = unionOf(D(43), journal(43), a.get(PPL, "F54"));
  tb.EJ49 = a.get(PPL, "F54");
  tb.EJ91 = unionOf(...AUDIT_ROWS.map(EJ));
  for (const cell of TRIAL_BALANCE_READS) a.set("TrialBalance", cell, tb[cell]);

  // ── CT600 ──
  const CT600 = "CT600";
  a.set(CT600, "AK66", a.get(PL, "B9"));
  a.set(CT600, "N126", a.get(CT, "F33"));
  a.set(CT600, "AJ126", a.get(CT, "J33"));
  a.set(CT600, "AJ128", a.get(CT, "J34"));
  a.set(CT600, "Z114", a.get(CT, "K29"));
  a.set(CT600, "N128", a.get(CT, "F34"));
  a.set(CT600, "Z70", a.get(CT, "K22"));
  a.set(CT600, "Z72", a.get(CT, "K26"));
  a.set(CT600, "Q206", a.get(CT, "K22"));
  a.set(CT600, "AJ76", a.get(CT, "K24"));
  a.set(CT600, "AJ74", a.cells(CT600, "Z70", "Z72"));
  a.set(CT600, "AJ92", a.cells(CT600, "AJ74", "AJ76"));
  a.set(CT600, "Z98", unionOf(a.get(CT, "K22"), a.get(CT, "K24")));
  a.set(CT600, "AJ110", a.cells(CT600, "AJ92", "Z98"));
  a.set(CT600, "AJ131", a.cells(CT600, "AJ126", "AJ128"));
  a.set(CT600, "Y133", charged);
  a.set(CT600, "Y135", a.get(CT, "K35"));
  a.set(CT600, "AJ145", a.get(CT600, "Y135"));
  a.set(CT600, "AJ154", a.get(CT, "K37"));
  a.set(CT600, "AJ159", a.cells(CT600, "AJ145", "AJ154"));
  a.set(CT600, "AJ166", a.get(CT600, "AJ159"));
  a.set(CT600, "W137", a.cells(CT600, "Y135", "AJ110"));

  // ── Published balance sheet ──
  const BS = "PubBalSht";
  a.set(BS, "F6", ...[6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17].map(EJ));
  a.set(BS, "E10", EJ(19));
  a.set(BS, "E11", EJ(20));
  const statementAccounts = trialBalance.EJ22 + trialBalance.EJ23 + trialBalance.EJ24;
  a.set(BS, "E12", ...(statementAccounts > 0 ? [22, 23, 24, 25, 26] : [25, 26]).map(EJ));
  a.set(BS, "E16", EJ(28), EJ(29), EJ(30), EJ(31));
  a.set(BS, "E17", EJ(35));
  a.set(BS, "E18", EJ(32), EJ(33), EJ(34));
  a.set(BS, "E19", ...(statementAccounts < 0 ? [22, 23, 24] : []).map(EJ), EJ(41));
  a.set(BS, "E29", EJ(39));
  a.set(BS, "E30", EJ(40));
  a.set(BS, "F36", EJ(42));
  a.set(BS, "E13", a.cells(BS, "E10", "E11", "E12"));
  a.set(BS, "E20", a.cells(BS, "E16", "E17", "E18", "E19"));
  a.set(BS, "E14", EJ(21));
  a.set(BS, "F32", EJ(27));
  a.set(BS, "F22", a.cells(BS, "E13", "E14", "E20"));
  a.set(BS, "F24", EJ(37));
  a.set(BS, "F5", EJ(36));
  a.set(BS, "F27", EJ(38), EJ(45));
  a.set(BS, "F8", EJ(4), EJ(5));
  a.set(BS, "F26", a.cells(BS, "F5", "F6", "F8", "F22", "F24"));
  a.set(BS, "F31", a.cells(BS, "E29", "E30"));
  a.set(BS, "F33", a.cells(BS, "F26", "F27", "F31", "F32"));
  a.set(BS, "F39", a.get(BS, "F36"), EJ(43), EJ(44));

  // ── Notes and the directors' report ──
  const NOTES = "PubNotes";
  const noteColumns = [];
  for (const [className, layout] of Object.entries(SCHEDULE_CLASSES)) {
    const { existing, newAssets } = blocks[className];
    const column = layout.noteColumn;
    noteColumns.push(column);
    a.set(NOTES, `${column}8`, existing.E);
    a.set(NOTES, `${column}9`, newAssets.E);
    a.set(NOTES, `${column}10`, existing.W, newAssets.W);
    a.set(NOTES, `${column}11`, a.cells(NOTES, `${column}8`, `${column}9`, `${column}10`));
    a.set(NOTES, `${column}14`, existing.F);
    a.set(NOTES, `${column}15`, existing.I, newAssets.I, existing.AB);
    a.set(NOTES, `${column}16`, existing.X, newAssets.X);
    a.set(NOTES, `${column}17`, a.cells(NOTES, `${column}14`, `${column}16`, `${column}15`));
    a.set(NOTES, `${column}20`, a.cells(NOTES, `${column}11`, `${column}17`));
  }
  for (const row of [8, 9, 10, 11, 14, 15, 16, 17, 20])
    a.set(NOTES, `G${row}`, a.cells(NOTES, ...noteColumns.map((column) => `${column}${row}`)));
  a.set(NOTES, "D35", EJ(66));
  a.set(NOTES, "D41", a.get(CT, "K35"));
  a.set(NOTES, "D56", EJ(38));
  a.set(NOTES, "D57", EJ(45));
  a.set(NOTES, "D58", a.cells(NOTES, "D56", "D57"));

  a.set("Report", "E87", a.get(PPL, "F9"));
  a.set("Report", "D89", a.get(PPL, "F18"), a.get(PPL, "F9"));

  // ── VAT ──
  const VI = "Vatreturns.xlsx!Vatinterface";
  const straddlingEntries = (journal, row) => {
    const label = Object.entries(STRADDLING_PERIOD_ROWS).find(([, entryRow]) => entryRow === row)?.[0];
    return label ? entriesOf((journal || []).filter((entry) => entry.period === label)) : none();
  };
  const vatRows = {};
  for (let row = VATINTERFACE_FIRST_ROW; row <= VATINTERFACE_LAST_ROW; row++) {
    const monthIndex = row - VATINTERFACE_FIRST_MONTH_ROW;
    const tab = monthIndex >= 0 && monthIndex < 12 ? tabs[monthIndex] : null;
    const sales = tab ? null : straddlingEntries(scenario.vat_straddling_sales, row);
    const purchases = tab ? null : straddlingEntries(scenario.vat_straddling_purchases, row);
    vatRows[row] = {
      D: tab ? salesEntries[tab].H1 : sales,
      F: tab ? salesEntries[tab].G1 : sales,
      H: tab ? purchaseEntries[tab].H1 : purchases,
      J: tab ? purchaseEntries[tab].G1 : purchases,
      N: tab
        ? purchaseEntries[tab].I1
        : straddlingEntries(
            (scenario.vat_straddling_purchases || []).filter((entry) => sheetVat(entry.amount, transactionVatRate(entry, rate)) !== 0),
            row,
          ),
    };
    for (const column of ["D", "F", "H", "J", "N"]) a.set(VI, `${column}${row}`, vatRows[row][column]);
  }
  const rollingColumns = { E: "D", G: "F", I: "H", K: "J", O: "N" };
  for (let row = VATINTERFACE_FIRST_MONTH_ROW; row <= VATINTERFACE_LAST_ROW; row++) {
    for (const [column, from] of Object.entries(rollingColumns)) {
      a.set(VI, `${column}${row}`, ...[row - 2, row - 1, row].map((index) => vatRows[index]?.[from]));
    }
  }
  for (let quarter = 1; quarter <= 5; quarter++) {
    const row = VATINTERFACE_FIRST_MONTH_ROW - 1 + quarter * 3;
    const QTR = `Vatreturns.xlsx!VATQtr${quarter}`;
    a.set(QTR, "G9", a.get(VI, `G${row}`));
    a.set(QTR, "G13", a.get(VI, `G${row}`));
    a.set(QTR, "G15", a.get(VI, `K${row}`));
    a.set(QTR, "G17", a.cells(VI, `G${row}`, `K${row}`));
    a.set(QTR, "G21", a.get(VI, `E${row}`), vatFlatRateFor(scenario) > 0 ? a.get(VI, `G${row}`) : none());
    a.set(QTR, "G23", a.get(VI, `${vatFlatRateFor(scenario) > 0 ? "O" : "I"}${row}`));
  }

  // ── The sample invoice ──
  const INVOICE = "Salesinvoice.xlsx!Invoice Template";
  const firstInvoiceSale = Object.values(scenario.sales || {}).flat()[0];
  if (firstInvoiceSale && results[INVOICE].L38 === 1) {
    for (const cell of ["J38", "P38", "V38", "P58", "P62", "P64"]) a.set(INVOICE, cell, [firstInvoiceSale]);
  }
}
