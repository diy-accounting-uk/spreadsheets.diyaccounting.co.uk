// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// se.js — JS calculation engine for the Self Employed product.
//
// The package is nine workbooks joined by external links, and this module
// computes every cell the reconciliation reads, the way those workbooks compute
// it. Each formula here was read out of the template XML: the journal month
// tabs' analysis columns, the profit and loss account's monthly grid, the fixed
// asset schedule, the payroll interface and calendar, the VAT interface and its
// five return forms, and the two self assessment returns.
//
// It works from the scenario, which is what the writer puts into the workbooks,
// so both engines start from the same figures and only the arithmetic between
// them is under test.

import { accountOfLongCode } from "../account-codes.js";
import { MONTH_SHEETS, extractTaxYearStart, parseDate } from "../scenario-loader.js";
import { shiftMonths, periodShiftMonths } from "../period-shift.js";
import { taxYearFileName } from "../tax-year.js";
import {
  standardReads,
  multiFileOptions,
  SE_YEAR_END_MONTH,
  SBA_CLAIM_ROWS,
  NEW_CAR_ROWS,
  NEW_LAND_ROWS,
  EXISTING_ASSET_ROWS,
  existingAssetBlock,
  NO_CAPITAL_ALLOWANCE_CATEGORY,
  DISPOSAL_CATEGORY_ORDER,
} from "../../products/se.js";
import { generateAdminDates, seVatPaymentDueDate, generatePayslipsCalendar } from "../generator.js";
import { pairDisposalsWithAssets } from "../asset-disposals.js";
import { calculateIncomeTax } from "../tax/income-tax.js";
import { calculateMileageAllowance } from "../tax/mileage.js";
import {
  buildVatinterface,
  splitVat,
  straddlingPeriodTotals,
  vatReturnBoxes,
  vatReturnPeriodEnds,
  vatinterfaceRowFor,
  STRADDLING_PERIOD_ROWS,
  VATINTERFACE_FIRST_MONTH_ROW,
  VATINTERFACE_FIRST_ROW,
  VATINTERFACE_LAST_ROW,
} from "../tax/vat.js";
import { transactionVatRate, vatFlatRates } from "../product-sheets/vat-rate.js";
import {
  monthlyPayrollBlockRow,
  PAYE_SCHEDULE_MONTH_TAB_CELLS,
  payeTaxMonthDates,
  payrollYearStart,
  PAYSLIP_PRINT_CELLS,
  PAYSLIP_PRINT_DEFAULT_BLOCK_ROW,
  PAYSLIP_PRINT_DEFAULT_HEADING,
  PAYSLIP_PRINT_DEFAULT_PERIOD,
  PAYSLIP_PRINT_DEFAULT_TAB,
  PAYSLIP_PRINT_FIRST_PAYROLL_NUMBER,
  PAYSLIP_PRINT_MONTHLY_HEADING,
  PAYSLIP_PRINT_PERIOD,
  PAYSLIP_PRINT_PERIOD_CELLS,
  PAYSLIP_PRINT_SHEET,
  PAYSLIP_PRINT_TO_DATE_CELLS,
  PAYSLIPS_DIRECTLY_READ_MONTH_INDEXES,
  PAYSLIPS_ENTRY_COLUMNS,
  PAYSLIPS_ZERO_FILLED_COLUMNS,
  payslipsMonthEntryRows,
  payslipsStartDate,
  payrollMonthOf,
  payrollRecordOpened,
  payslipsWagesPaidCell,
} from "../payslips-layout.js";
import { payrollYear, statutoryPayRecoveryRate } from "../payroll-year.js";
import { SHEET_BLANK, sheetNumber, sheetSum, excelSerial, dateFromExcelSerial } from "./shared.js";
import { attributionWriter, entriesOf, entryOf, unionOf } from "../entry-attribution.js";
import { partnershipSheets } from "./partnership.js";

// The twelve month tabs, in the order the package lays them out, and the profit
// and loss account column each one feeds.
const MONTH_KEYS = ["apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec", "jan", "feb", "mar"];
const MONTH_COLS = ["C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M", "N"];

// Wagesinterface and Payslips!Payment both hold one row per month, April at row
// 4 through March at row 15.
const WAGES_MONTH_ROWS = [4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];

// The rate a Sales month tab charges, held in H2 as a percentage. A business
// that is not registered writes nil there and the whole book follows.
const VAT_RATE = 0.2;

// Each Sales month tab's analysis column, by the code letter its own row 4
// carries. Every column holds the row's net figure.
export const SALES_ANALYSIS_COLUMNS = { a: "P", b: "Q", c: "R", d: "S", g: "T", o: "U", fs: "V" };

// The same on a Purchases month tab. AD is the CIS certificates column, which
// takes the tax withheld rather than a net figure and sits outside the sheet's
// own analysis check total.
export const PURCHASES_ANALYSIS_COLUMNS = {
  s: "P",
  c: "Q",
  o: "R",
  w: "S",
  p: "T",
  m: "U",
  g: "V",
  v: "W",
  h: "X",
  a: "Y",
  l: "Z",
  y: "AA",
  fa: "AB",
  e: "AC",
};

// Bank.xlsx and Cash.xlsx analyse a receipt and a payment under different code
// letters, and the same letter means opposite things on the two sides, so each
// block carries its own map. Read out of each sheet's own row 5.
const BANK_LAYOUTS = {
  "Bank.xlsx": {
    receiptColumns: { BC: "G", DR: "H", CR: "I", K: "J", RV: "K", DL: "L", X: "M" },
    paymentColumns: { BC: "U", CR: "V", DR: "W", W: "X", B: "Y", J: "Z", RP: "AA", DL: "AB", X: "AC" },
  },
  "Cash.xlsx": {
    receiptColumns: { BB: "G", DR: "H", CR: "I", DL: "J" },
    paymentColumns: { BB: "R", CR: "S", DR: "T", W: "U", J: "V", RP: "W", DL: "X" },
  },
};

// Both Self Employed bank books carry one HMRC payments column, so a payment
// coded for VAT, CIS or corporation tax lands in it beside the PAYE payments.
const CURRENT_ACCOUNT = accountOfLongCode("se", "current-account");
const CASH_ACCOUNT = accountOfLongCode("se", "cash-account");
const SE_HMRC_PAYMENT_CODE = "RP";
const COMPANY_TAX_PAYMENT_CODES = new Set(["RV", "RC", "RT"]);

// The Schedule rows each kind of asset lands on, and the Admin depreciation
// rate the block's own header cell reads.
const DEPRECIATION_RATE_KEY = {
  land: "land_and_property",
  plant: "plant_and_machinery",
  fixtures: "fixtures_and_fittings",
  computer: "computer_equipment",
  motor: "motor_vehicles",
  van: "motor_vehicles",
};
const EXISTING_ASSET_BLOCKS = Object.fromEntries(
  Object.entries(EXISTING_ASSET_ROWS).map(([category, rows]) => [category, { rows, rateKey: DEPRECIATION_RATE_KEY[category] }]),
);
const NEW_PLANT_ROW_COUNT = 5;

// The sample carriage charge cellWrites puts on the invoice's Invoice
// Database!E2 for a VAT-registered scenario (app/products/se.js).
const SALESINVOICE_SAMPLE_CARRIAGE_CHARGE = 37.5;

// The Payslips calendar rows the reconciliation samples, and the month names
// the sheet's own TEXT(DATE(...)) formula produces.
const PAYROLL_CALENDAR_SAMPLE_ROWS = [2, 33, 64, 95, 126, 157, 188, 219, 250, 281, 312, 343, 366, 381];
const SHORT_MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// The StockControl physical-count cells for the two ends of the year.
const STOCK_OPENING_COUNT_CELL = "AB6";
const STOCK_CLOSING_COUNT_CELL = "AB30";

// The two HPfinance rows a scenario's agreements land on.
const HP_AGREEMENT_ROWS = [8, 10];

/**
 * A scenario says whether the business is registered in its own metadata.
 * Anything that does not say is registered.
 */
function vatRateFor(scenario) {
  return scenario?.metadata?.vat_registered === false ? 0 : VAT_RATE;
}

function paymentCodeFor(code) {
  return COMPANY_TAX_PAYMENT_CODES.has(code) ? SE_HMRC_PAYMENT_CODE : code;
}

function businessName(scenario) {
  return scenario.business?.name || scenario.metadata?.name || "";
}

function ledgerTotal(entries) {
  return (entries || []).reduce((total, entry) => total + entry.amount, 0);
}

// The schedule holds a cost rounded to the penny, so the writer rounds a gross
// figure to the penny on its way onto a row.
function roundedNetOfVat(gross, rate) {
  return Math.round((gross / (1 + rate)) * 100) / 100;
}

// ── The journal month tabs ─────────────────────────────────────────────────

// Add the entryNumber behind a record to one key's set in an entry sink. A
// fold given no sink records nothing.
function addEntry(entries, key, record) {
  if (!entries) return;
  const entry = entryOf(record);
  if (entry !== undefined) (entries[key] ??= new Set()).add(entry);
}

/**
 * One month tab of a sales or purchase journal: the gross, VAT and net totals
 * its row 1 holds, each analysis column's own total, and the CIS tax withheld.
 * An entry sink, where given, is filled with the transactions behind them:
 * `gross` for the three row totals, `byCode` and `cis`.
 */
function journalMonth(transactions, rate, analysisColumns, defaultCode, entries) {
  const totals = { gross: 0, vat: 0, net: 0, vatBearingNet: 0, byCode: {}, cis: 0 };
  if (entries) Object.assign(entries, { gross: new Set(), vatBearing: new Set(), byCode: {}, cis: new Set() });
  for (const tx of transactions || []) {
    // A mileage-log row states miles where a bought purchase states an
    // amount, and the sheet prices those miles itself. Its own figure never
    // reaches a cell, so it is left out here and the claim added below.
    if (tx.mileage) continue;
    const { vat, net } = splitVat(tx.amount, transactionVatRate(tx, rate));
    totals.gross += tx.amount;
    totals.vat += vat;
    totals.net += net;
    if (vat !== 0) {
      totals.vatBearingNet += net;
      addEntry(entries, "vatBearing", tx);
    }
    addEntry(entries, "gross", tx);
    const code = tx.code || defaultCode;
    if (analysisColumns[code] !== undefined) {
      totals.byCode[code] = (totals.byCode[code] || 0) + net;
      addEntry(entries?.byCode, code, tx);
    }
    if (tx.cis_deduction) {
      totals.cis += tx.cis_deduction;
      addEntry(entries, "cis", tx);
    }
  }
  return totals;
}

function journalMonths(journal, rate, analysisColumns, defaultCode, entries) {
  return MONTH_KEYS.map((month, index) => {
    if (entries) entries[index] = {};
    return journalMonth(journal?.[month], rate, analysisColumns, defaultCode, entries?.[index]);
  });
}

// The business miles one month's transactions carry.
function monthMiles(transactions) {
  return (transactions || []).reduce((miles, tx) => miles + (typeof tx.mileage === "number" ? tx.mileage : 0), 0);
}

/**
 * The mileage cells row 2 of each Purchases month tab holds: C2 the running
 * business miles, which pools the month's own D column with the Sales month's
 * D1 (C2 = <the month before>!C2 + D1 + [1]<month>!$D$1); G2 the claim that
 * month adds, banded at the Admin rates; and A2 the claim to date
 * (A2 = G2 + <the month before>!A2).
 *
 * I2 = G2 puts the claim in the month's net column, W2 = IF(F2="v",I2," ")
 * files it under Motor Expenses, and G1/I1 carry it into the month's own
 * totals, so the claim reaches the profit and loss account with no VAT
 * stripped off it.
 */
function mileageMonths(scenario, mileageRates) {
  let milesToDate = 0;
  let claimedToDate = 0;
  return MONTH_KEYS.map((month) => {
    const miles = monthMiles(scenario.sales?.[month]) + monthMiles(scenario.purchases?.[month]);
    milesToDate += miles;
    const claimToDate = mileageRates ? calculateMileageAllowance(milesToDate, mileageRates) : 0;
    const claim = claimToDate - claimedToDate;
    claimedToDate = claimToDate;
    return { miles: milesToDate, claim, claimToDate };
  });
}

// The year's net total for one code, as the last month tab's own running cell
// holds it.
function journalCodeTotal(journal, code, rate) {
  let total = 0;
  for (const transactions of Object.values(journal || {})) {
    for (const tx of transactions) {
      if (tx.code !== code) continue;
      total += splitVat(tx.amount, transactionVatRate(tx, rate)).net;
    }
  }
  return total;
}

// Row 1 of a journal month tab's analysis block: one net total per code column.
function analysisTotals(month, analysisColumns) {
  const cells = {};
  for (const [code, column] of Object.entries(analysisColumns)) cells[`${column}1`] = month.byCode[code] || 0;
  return cells;
}

// One analysis column's running total, tab by tab: April's is its own figure
// and every later tab adds the month before it.
function runningTotals(months, code) {
  let total = 0;
  return months.map((month) => (total += month.byCode[code] || 0));
}

// ── Bank and cash ──────────────────────────────────────────────────────────

/**
 * One bank workbook's twelve month tabs: the receipts and payments each code
 * column carries, and the running balance A1 and A2 hold.
 *
 * An opening balance entry is written straight into its month's A1, replacing
 * the formula that would otherwise carry the month before it forward.
 *
 * An entry sink, where given, is filled with one object a month holding the
 * transactions behind its receipts, payments, code columns and written
 * opening balance.
 */
function bankBook(bankJournal, fileName, entries) {
  const layout = BANK_LAYOUTS[fileName];
  const months = MONTH_KEYS.map(() => ({
    receipts: 0,
    payments: 0,
    receiptsByCode: {},
    paymentsByCode: {},
    openingWritten: null,
  }));
  if (entries) {
    MONTH_KEYS.forEach((_, index) => {
      entries[index] = { receipts: new Set(), payments: new Set(), receiptsByCode: {}, paymentsByCode: {}, openingWritten: null };
    });
  }

  for (const [monthKey, transactions] of Object.entries(bankJournal || {})) {
    const index = MONTH_KEYS.indexOf(monthKey);
    if (index === -1) continue;
    for (const tx of transactions) {
      const file = (tx.account || CURRENT_ACCOUNT) === CASH_ACCOUNT ? "Cash.xlsx" : "Bank.xlsx";
      if (file !== fileName) continue;
      const month = months[index];
      const monthEntries = entries?.[index];
      if (tx.code === "BC") {
        month.openingWritten = (month.openingWritten || 0) + tx.amount;
        if (monthEntries) monthEntries.openingWritten = unionOf(monthEntries.openingWritten, [tx]);
        continue;
      }
      if (tx.direction === "in") {
        month.receipts += tx.amount;
        addEntry(monthEntries, "receipts", tx);
        if (layout.receiptColumns[tx.code]) {
          month.receiptsByCode[tx.code] = (month.receiptsByCode[tx.code] || 0) + tx.amount;
          addEntry(monthEntries?.receiptsByCode, tx.code, tx);
        }
      } else if (tx.direction === "out") {
        const code = paymentCodeFor(tx.code);
        month.payments += tx.amount;
        addEntry(monthEntries, "payments", tx);
        if (layout.paymentColumns[code]) {
          month.paymentsByCode[code] = (month.paymentsByCode[code] || 0) + tx.amount;
          addEntry(monthEntries?.paymentsByCode, code, tx);
        }
      }
    }
  }

  let carried = 0;
  for (const month of months) {
    month.opening = month.openingWritten === null ? carried : month.openingWritten;
    month.closing = month.opening + month.receipts - month.payments;
    carried = month.closing;
  }
  return months;
}

// Every month tab of a bank workbook: the running balance in A1 and A2 and, on
// row 1, each analysis column's own total.
function bankMonthTabs(fileName, months) {
  const layout = BANK_LAYOUTS[fileName];
  const tabs = {};
  months.forEach((month, index) => {
    const cells = { A1: month.opening, A2: month.closing };
    for (const [code, column] of Object.entries(layout.receiptColumns)) cells[`${column}1`] = month.receiptsByCode[code] || 0;
    for (const [code, column] of Object.entries(layout.paymentColumns)) cells[`${column}1`] = month.paymentsByCode[code] || 0;
    tabs[`${fileName}!${MONTH_SHEETS[MONTH_KEYS[index]]}`] = cells;
  });
  return tabs;
}

const bankPayments = (months, index, code) => months[index].paymentsByCode[code] || 0;
const bankReceipts = (months, index, code) => months[index].receiptsByCode[code] || 0;

// ── Payroll ────────────────────────────────────────────────────────────────

// The rows a month tab's weekly blocks keep for an employee paid weekly, and
// the row the last of them totals into. Every fixture pays monthly, so the
// weekly gate never reads true and these resolve to the sheet's own
// not-carried-forward branch: nil where the template holds a figure, blank
// where it holds text, which is why neither engine carries the M column.
const PAYSLIPS_WEEKLY_ROWS = [11, 12, 13, 14, 15];
const PAYSLIPS_WEEKLY_PERIOD_TOTAL_CELL = "T41";
const PAYSLIPS_BROUGHT_FORWARD_COLUMNS = ["H", "I", "J", "L"];
const PAYSLIPS_BROUGHT_FORWARD_LATE_COLUMN = { column: "K", firstRow: 12 };
// The weekly employee line each row of position 3 keeps, and the payslip
// total position 4 would bring forward: text cells, so the sheet's own
// unfilled branch leaves a blank rather than a nil.
const PAYSLIPS_WEEKLY_TEXT_COLUMN = { 3: PAYSLIPS_ENTRY_COLUMNS.name, 4: PAYSLIPS_ENTRY_COLUMNS.grossPay };
// The five columns of a monthly block row the template ships empty, against
// the three it ships as a literal zero.
const PAYSLIPS_BLANK_COLUMNS = [
  PAYSLIPS_ENTRY_COLUMNS.name,
  PAYSLIPS_ENTRY_COLUMNS.taxCode,
  PAYSLIPS_ENTRY_COLUMNS.grossPay,
  PAYSLIPS_ENTRY_COLUMNS.netPay,
  PAYSLIPS_ENTRY_COLUMNS.reference,
];
// The printed page's figures, all gated on a pay number no scenario gives.
const PAYSLIP_PRINT_BLANK_CELLS = ["M8", "G14", "H14", "I14", "M14", "G16", "H16", "I16", "M16", "M18"];

// One month tab's monthly payroll block: an employee a row from block row +
// 3, with the wages-paid date above them. A row the scenario has no employee
// for keeps the three columns the template ships as a literal zero and stays
// blank in the other five, which is what the workbook itself carries there.
// A row the writer leaves unwritten keeps the template's own name formula,
// =IF(E51=" "," ",IF(Employee!F$24>E$49," ",IF(Employee!F$26<E$49," ",
// Employee!D$15))): the employee in that block's surname from their first
// payroll month (F24, from the start date the writer puts on the Employee
// sheet) to their last (F26, from the leaving date, " " for an employee who
// has not left); a weekly employee's E is blank on a monthly block.
function rosteredNames(monthIndex, rostered) {
  const month = monthIndex + 1;
  return rostered.map((employee) =>
    employee && employee.firstMonth <= month && !(employee.lastMonth < month) ? employee.surname : SHEET_BLANK,
  );
}

function buildPayslipsMonthTab(monthIndex, entries, paidOn, rostered = []) {
  const sheet = {};
  const columns = PAYSLIPS_ENTRY_COLUMNS;
  const names = rosteredNames(monthIndex, rostered);
  payslipsMonthEntryRows(monthIndex).forEach((row, index) => {
    const entry = entries[index];
    if (!entry) {
      for (const column of PAYSLIPS_ZERO_FILLED_COLUMNS) sheet[`${column}${row}`] = 0;
      for (const column of PAYSLIPS_BLANK_COLUMNS) sheet[`${column}${row}`] = SHEET_BLANK;
      sheet[`${columns.name}${row}`] = names[index] ?? SHEET_BLANK;
      return;
    }
    sheet[`${columns.name}${row}`] = entry.name || SHEET_BLANK;
    sheet[`${columns.taxCode}${row}`] = entry.taxCode || SHEET_BLANK;
    sheet[`${columns.grossPay}${row}`] = entry.grossPay || 0;
    sheet[`${columns.incomeTax}${row}`] = entry.incomeTax || 0;
    sheet[`${columns.employeeNI}${row}`] = entry.employeeNI || 0;
    sheet[`${columns.netPay}${row}`] = entry.netPay || 0;
    sheet[`${columns.employerNI}${row}`] = entry.employerNI || 0;
    sheet[`${columns.reference}${row}`] = entry.reference || SHEET_BLANK;
  });
  if (entries.length > 0) sheet[payslipsWagesPaidCell(monthIndex)] = paidOn(entries[0]);

  // Template position 3 keeps its weekly employee lines and its period total;
  // position 4 keeps the cells that would bring an unfinished weekly cycle in
  // from the month before it.
  if (monthIndex === PAYSLIPS_DIRECTLY_READ_MONTH_INDEXES[0]) sheet[PAYSLIPS_WEEKLY_PERIOD_TOTAL_CELL] = 0;
  if (monthIndex === PAYSLIPS_DIRECTLY_READ_MONTH_INDEXES[1]) {
    for (const row of PAYSLIPS_WEEKLY_ROWS) {
      for (const column of PAYSLIPS_BROUGHT_FORWARD_COLUMNS) sheet[`${column}${row}`] = 0;
      if (row >= PAYSLIPS_BROUGHT_FORWARD_LATE_COLUMN.firstRow) sheet[`${PAYSLIPS_BROUGHT_FORWARD_LATE_COLUMN.column}${row}`] = 0;
    }
  }
  const weeklyTextColumn = PAYSLIPS_WEEKLY_TEXT_COLUMN[monthIndex];
  if (weeklyTextColumn) for (const row of PAYSLIPS_WEEKLY_ROWS) sheet[`${weeklyTextColumn}${row}`] = SHEET_BLANK;
  return sheet;
}

// The page the employer prints. H3 and H4 are the join -- the tab the chosen
// period lands on and the row its block starts at -- and I9, I10 and L7 the
// heading above the figures. Every figure below the heading is gated on the
// employee's line carrying a pay number, which a month tab gives an employee
// once their starting date has arrived. M8 is that number, and the
// year-to-date row adds the same employee's line over every month up to the
// one printed. A month with no payroll leaves the page blank below the
// heading, which is the sheet's own gated branch.
function buildPayslipsPrintPage(period, payroll, paidOn) {
  const monthIndex = period - 1;
  const sheet = {
    [PAYSLIP_PRINT_CELLS.tab]: MONTH_SHEETS[MONTH_KEYS[monthIndex]],
    [PAYSLIP_PRINT_CELLS.blockRow]: monthlyPayrollBlockRow(monthIndex),
    [PAYSLIP_PRINT_CELLS.heading]: PAYSLIP_PRINT_MONTHLY_HEADING,
    [PAYSLIP_PRINT_CELLS.periodNumber]: period,
  };
  const entries = payroll[MONTH_KEYS[monthIndex]] || [];
  if (entries.length === 0) {
    for (const cell of PAYSLIP_PRINT_BLANK_CELLS) sheet[cell] = SHEET_BLANK;
    return sheet;
  }

  const entry = entries[0];
  sheet[PAYSLIP_PRINT_CELLS.periodEnd] = paidOn(entry);
  sheet.M8 = PAYSLIP_PRINT_FIRST_PAYROLL_NUMBER;
  for (const [cell, field] of Object.entries(PAYSLIP_PRINT_PERIOD_CELLS)) sheet[cell] = entry[field] || 0;

  const toDate = MONTH_KEYS.slice(0, period).flatMap((key) => (payroll[key] || []).slice(0, 1));
  for (const [cell, field] of Object.entries(PAYSLIP_PRINT_TO_DATE_CELLS)) {
    sheet[cell] = toDate.reduce((total, line) => total + (line[field] || 0), 0);
  }
  // M18's ADDRESS now points at the same cell I9 does -- the wages-paid date.
  sheet.M18 = sheet[PAYSLIP_PRINT_CELLS.periodEnd];
  return sheet;
}

function payrollMonths(payroll) {
  return MONTH_KEYS.map((month) =>
    (payroll?.[month] || []).reduce(
      (totals, entry) => ({
        grossPay: totals.grossPay + (entry.grossPay || 0),
        incomeTax: totals.incomeTax + (entry.incomeTax || 0),
        employeeNI: totals.employeeNI + (entry.employeeNI || 0),
        employerNI: totals.employerNI + (entry.employerNI || 0),
        studentLoan: totals.studentLoan + (entry.studentLoan || 0),
        otherDeductions: totals.otherDeductions + (entry.otherDeductions || 0),
        pensionEmployer: totals.pensionEmployer + (entry.pensionEmployer || 0),
        recoverableStatutoryPay:
          totals.recoverableStatutoryPay + (entry.statutoryPayKind && entry.statutoryPayKind !== "SSP" ? entry.statutoryPay : 0),
      }),
      {
        grossPay: 0,
        incomeTax: 0,
        employeeNI: 0,
        employerNI: 0,
        studentLoan: 0,
        otherDeductions: 0,
        pensionEmployer: 0,
        recoverableStatutoryPay: 0,
      },
    ),
  );
}

// ── The fixed asset schedule ───────────────────────────────────────────────

/**
 * One Schedule row's computed columns.
 *
 * An existing asset's opening net book value is a formula, so its depreciation
 * charge is capped at what is still left to write off. A new asset's is an
 * empty cell, and MIN skips an empty cell, so the charge is the whole year's
 * rate on the cost.
 *
 * The blanks matter downstream. A row whose tax written down value is the blank
 * the formula leaves compares as text, so a disposal against it takes the
 * balancing allowance branch and subtracting text puts the schedule in error.
 * That is what the sheet reports for a disposal with no tax value entered, so
 * it is what this reports too.
 */
function scheduleRow({
  cost,
  accDep = 0,
  taxWdv,
  depRate,
  aiaRate,
  wdaRate,
  specialRate = 0,
  pool,
  singleAssetPool = false,
  privateUse = 0,
  disposal,
  newCar = false,
  newLand = false,
  capitalAllowances = true,
}) {
  const written = cost > 0;
  const isNewAsset = aiaRate !== undefined || newCar || newLand;
  // Every row multiplies the allowance it claims by (1-M), the business share,
  // and its written-down value falls by the whole allowance (CAA 2001 s.205,
  // s.207). A share also makes the asset a pool of its own (s.206).
  const ownPool = singleAssetPool || privateUse > 0;
  const businessShare = 1 - privateUse;
  const row = { E: cost, F: accDep, H: depRate };
  // A New asset block has no opening net book value column at all, so the row
  // shows nothing there and the depreciation charge below is not capped.
  row.G = isNewAsset || !written ? SHEET_BLANK : cost - accDep;
  row.I = written ? (isNewAsset ? cost * depRate : Math.min(cost * depRate, sheetNumber(row.G))) : SHEET_BLANK;
  row.J = written ? accDep + sheetNumber(row.I) : SHEET_BLANK;
  row.K = written ? (disposal ? 0 : cost - sheetNumber(row.J)) : SHEET_BLANK;

  // Column AB marks a row "S" for the special rate pool: its writing down
  // allowance then lands in AC at the special rate and R stays blank, and S
  // nets whichever of the two the row claimed.
  const specialPool = pool === "special";
  if (!isNewAsset) {
    row.O = taxWdv === undefined ? SHEET_BLANK : taxWdv;
    row.Q = SHEET_BLANK;
    const claimsWritingDown = typeof row.O === "number" && row.O > 0;
    row.R = claimsWritingDown && !specialPool ? row.O * wdaRate * businessShare : SHEET_BLANK;
    row.AC = claimsWritingDown && specialPool ? row.O * specialRate * businessShare : SHEET_BLANK;
    row.S = claimsWritingDown ? row.O - row.O * (specialPool ? specialRate : wdaRate) : SHEET_BLANK;
  } else if (newLand) {
    // The Land & Property rows hold no capital allowance formula at all.
    for (const column of ["O", "Q", "R", "AC", "S"]) row[column] = SHEET_BLANK;
  } else if (newCar) {
    // A car bought in the year claims the main writing down rate on its cost
    // and no annual investment allowance: the Cars rows hold no formula in Q.
    row.O = SHEET_BLANK;
    row.Q = SHEET_BLANK;
    row.R = written && !specialPool ? cost * wdaRate * businessShare : SHEET_BLANK;
    row.AC = written && specialPool ? cost * specialRate * businessShare : SHEET_BLANK;
    row.S = written ? cost - cost * (specialPool ? specialRate : wdaRate) : SHEET_BLANK;
  } else {
    row.O = SHEET_BLANK;
    row.P = aiaRate;
    row.Q = written ? cost * aiaRate * businessShare : SHEET_BLANK;
    row.R = SHEET_BLANK;
    row.AC = SHEET_BLANK;
    row.S = written ? cost - cost * aiaRate : SHEET_BLANK;
  }
  // Column AD marks a row "P" for a single asset pool, and a private use share
  // makes it one: AE and AF repeat its
  // allowance by rate and AG its written-down value, so the small pools
  // test can leave the row out. The row's own R, AC and S do not change.
  row.AE = ownPool && !specialPool ? sheetNumber(row.R) : SHEET_BLANK;
  row.AF = ownPool && specialPool ? sheetNumber(row.AC) : SHEET_BLANK;
  row.AG = ownPool ? sheetNumber(row.S) : SHEET_BLANK;
  // AH and AI split the pooled written-down value by rate pool, single asset
  // pool rows left out, so the small pools test can run on each pool alone.
  row.AH = !ownPool && !specialPool ? sheetNumber(row.S) : SHEET_BLANK;
  row.AI = !ownPool && specialPool ? sheetNumber(row.S) : SHEET_BLANK;

  row.V = disposal ? disposal.proceeds : SHEET_BLANK;
  row.W = disposal ? cost : SHEET_BLANK;
  row.X = disposal ? sheetNumber(row.J) : SHEET_BLANK;
  if (!disposal) {
    row.Y = SHEET_BLANK;
    row.Z = SHEET_BLANK;
  } else if (typeof row.S !== "number") {
    row.Y = SHEET_ERROR;
    row.Z = SHEET_BLANK;
  } else {
    row.Y = disposal.proceeds < row.S ? (row.S - disposal.proceeds) * businessShare : SHEET_BLANK;
    row.Z = disposal.proceeds > row.S ? (disposal.proceeds - row.S) * businessShare : SHEET_BLANK;
  }
  // The Land & Property rows hold no capital allowance formula at all.
  if (!capitalAllowances)
    for (const column of ["O", "Q", "R", "S", "Y", "Z", "AC", "AE", "AF", "AG", "AH", "AI"]) row[column] = SHEET_BLANK;
  return row;
}

// What a cell reads back as once its own arithmetic has failed. It carries
// through every cell that reads it.
const SHEET_ERROR = "#VALUE!";

/**
 * A cell's value, or the error a cell it reads is already in.
 * @param {Array} inputs - the cells the formula reads
 * @param {function(): *} compute - the formula, run only when all of them hold a value
 */
function carry(inputs, compute) {
  return inputs.some((value) => value === SHEET_ERROR) ? SHEET_ERROR : compute();
}

const SCHEDULE_TOTAL_COLUMNS = [
  "E",
  "F",
  "G",
  "I",
  "J",
  "K",
  "O",
  "Q",
  "R",
  "S",
  "V",
  "W",
  "X",
  "Y",
  "Z",
  "AC",
  "AE",
  "AF",
  "AG",
  "AH",
  "AI",
];

function scheduleTotals(rows) {
  const totals = {};
  for (const column of SCHEDULE_TOTAL_COLUMNS) {
    totals[column] = rows.some((row) => row[column] === SHEET_ERROR) ? SHEET_ERROR : sheetSum(rows.map((row) => row[column]));
  }
  return totals;
}

// The columns a disposal moves: net book value carried forward and the
// disposal columns. Every other column follows the asset alone.
const SCHEDULE_DISPOSAL_COLUMNS = new Set(["K", "V", "W", "X", "Y", "Z"]);

// scheduleTotals() over the transactions behind each row.
function scheduleTotalEntries(rowEntries) {
  return Object.fromEntries(
    SCHEDULE_TOTAL_COLUMNS.map((column) => [
      column,
      unionOf(...rowEntries.map((row) => (SCHEDULE_DISPOSAL_COLUMNS.has(column) ? unionOf(row.asset, row.disposal) : row.asset))),
    ]),
  );
}

function addScheduleTotals(left, right) {
  const totals = {};
  for (const column of SCHEDULE_TOTAL_COLUMNS) {
    totals[column] = left[column] === SHEET_ERROR || right[column] === SHEET_ERROR ? SHEET_ERROR : left[column] + right[column];
  }
  return totals;
}

// An entry sink, where given, is filled with the transactions behind each
// block's totals, column by column (`existing`, `additions`, `totals`).
function buildSchedule(scenario, taxData, rate, entries) {
  const depreciation = taxData?.depreciation || {};
  const wdaRate = taxData?.capital_allowances?.writing_down_allowance ?? 0;
  const specialRate = taxData?.capital_allowances?.writing_down_allowance_special ?? 0;
  const aiaRate = taxData?.capital_allowances?.annual_investment_allowance ?? 0;

  const capitalPurchases = [];
  for (const transactions of Object.values(scenario.purchases || {})) {
    for (const tx of transactions) if (tx.code === "fa") capitalPurchases.push(tx);
  }
  const disposalOfSale = new Map();
  const disposalEntries = new Map();
  for (const transactions of Object.values(scenario.sales || {})) {
    for (const tx of transactions) {
      if (tx.code !== "fs") continue;
      const disposal = { proceeds: roundedNetOfVat(tx.amount, transactionVatRate(tx, rate)) };
      disposalOfSale.set(tx, disposal);
      disposalEntries.set(disposal, entriesOf([tx]));
    }
  }

  // A purchase the book states is a car lands on the Cars rows, land on the
  // Land & Property rows, which claim nothing, and any other on the New Plant &
  // Machinery rows.
  const landPurchases = capitalPurchases.filter((tx) => tx.asset_class === "land").slice(0, NEW_LAND_ROWS.length);
  const plantPurchases = capitalPurchases
    .filter((tx) => tx.asset_class !== "car" && tx.asset_class !== "land")
    .slice(0, NEW_PLANT_ROW_COUNT);
  const carPurchases = capitalPurchases.filter((tx) => tx.asset_class === "car").slice(0, NEW_CAR_ROWS.length);
  const newPurchases = [...landPurchases, ...plantPurchases, ...carPurchases];

  // The writer fills each category's rows in declaration order and puts a
  // disposal on the row of the asset it sells (pairDisposalsWithAssets).
  const assetsByCategory = Object.fromEntries(Object.keys(EXISTING_ASSET_BLOCKS).map((category) => [category, []]));
  for (const asset of scenario.opening_fixed_assets || []) {
    const block = existingAssetBlock(asset);
    if (assetsByCategory[block]) assetsByCategory[block].push(asset);
  }
  const seatedByCategory = Object.fromEntries(
    Object.entries(assetsByCategory).map(([category, assets]) => [category, assets.slice(0, EXISTING_ASSET_BLOCKS[category].rows.length)]),
  );
  // A purchase that a sale of the year names is seated after them, so that no
  // other sale takes its row.
  const seated = [
    ...DISPOSAL_CATEGORY_ORDER.flatMap((category) => seatedByCategory[category]),
    ...newPurchases.filter((tx) => tx.asset_id !== undefined),
  ];
  const { assetOf } = pairDisposalsWithAssets([...disposalOfSale.keys()], seated);
  const disposalByAsset = new Map();
  for (const [sale, asset] of assetOf) disposalByAsset.set(asset, disposalOfSale.get(sale));

  const existingRows = [];
  const existingAssets = [];
  const existingRowEntries = [];
  // The motor rows' own single asset pool cells, keyed by cell reference:
  // the private use share the writer puts in M, the marker in AD, and the
  // row's AE and AG, so a reconciliation that reads the marked row finds
  // the same figures here.
  const motorRowCells = {};
  for (const [category, block] of Object.entries(EXISTING_ASSET_BLOCKS)) {
    seatedByCategory[category].forEach((asset, index) => {
      const row = scheduleRow({
        cost: asset.cost,
        accDep: asset.acc_dep || 0,
        taxWdv: asset.tax_wdv,
        capitalAllowances: category !== NO_CAPITAL_ALLOWANCE_CATEGORY,
        depRate: depreciation[block.rateKey] ?? 0,
        wdaRate,
        specialRate,
        pool: asset.pool,
        singleAssetPool: asset.single_asset_pool === true,
        privateUse: asset.private_use || 0,
        disposal: disposalByAsset.get(asset),
      });
      existingRows.push(row);
      existingAssets.push(asset);
      existingRowEntries.push({ asset: new Set(), disposal: disposalEntries.get(disposalByAsset.get(asset)) ?? new Set() });
      if (category === "motor") {
        const rowNumber = block.rows[index];
        motorRowCells[`M${rowNumber}`] = asset.private_use || 0;
        motorRowCells[`AD${rowNumber}`] = asset.single_asset_pool ? "P" : SHEET_BLANK;
        motorRowCells[`AE${rowNumber}`] = row.AE;
        motorRowCells[`AG${rowNumber}`] = row.AG;
      }
    });
  }

  const newRows = [
    ...landPurchases.map((tx) =>
      scheduleRow({
        cost: roundedNetOfVat(tx.amount, transactionVatRate(tx, rate)),
        depRate: depreciation[EXISTING_ASSET_BLOCKS.land.rateKey] ?? 0,
        newLand: true,
        disposal: disposalByAsset.get(tx),
        capitalAllowances: false,
      }),
    ),
    ...plantPurchases.map((tx) =>
      scheduleRow({
        cost: roundedNetOfVat(tx.amount, transactionVatRate(tx, rate)),
        depRate: depreciation.plant_and_machinery ?? 0,
        aiaRate,
        privateUse: tx.private_use || 0,
        disposal: disposalByAsset.get(tx),
      }),
    ),
    ...carPurchases.map((tx) =>
      scheduleRow({
        cost: roundedNetOfVat(tx.amount, transactionVatRate(tx, rate)),
        depRate: depreciation.motor_vehicles ?? 0,
        wdaRate,
        specialRate,
        pool: tx.pool,
        newCar: true,
        disposal: disposalByAsset.get(tx),
        singleAssetPool: tx.single_asset_pool === true,
        privateUse: tx.private_use || 0,
      }),
    ),
  ];

  const existing = scheduleTotals(existingRows);
  const additions = scheduleTotals(newRows);
  if (entries) {
    const newRowEntries = newPurchases.map((tx) => ({
      asset: entriesOf([tx]),
      disposal: disposalEntries.get(disposalByAsset.get(tx)) ?? new Set(),
    }));
    entries.existing = scheduleTotalEntries(existingRowEntries);
    entries.additions = scheduleTotalEntries(newRowEntries);
    entries.totals = Object.fromEntries(
      SCHEDULE_TOTAL_COLUMNS.map((column) => [column, unionOf(entries.existing[column], entries.additions[column])]),
    );
  }
  const register = [
    ...existingRows.map((row, index) => ({ openingAsset: existingAssets[index], row })),
    ...newRows.map((row, index) => ({ entryNumber: entryOf(newPurchases[index]), row })),
  ];
  // The private use share and single asset pool marker the writer puts on a
  // new car's row, with that row's AE and AG.
  carPurchases.forEach((tx, index) => {
    const rowNumber = NEW_CAR_ROWS[index];
    const row = newRows[landPurchases.length + plantPurchases.length + index];
    motorRowCells[`E${rowNumber}`] = row.E;
    motorRowCells[`R${rowNumber}`] = row.R;
    motorRowCells[`S${rowNumber}`] = row.S;
    motorRowCells[`M${rowNumber}`] = tx.private_use || 0;
    motorRowCells[`AD${rowNumber}`] = tx.single_asset_pool ? "P" : SHEET_BLANK;
    motorRowCells[`AE${rowNumber}`] = row.AE;
    motorRowCells[`AG${rowNumber}`] = row.AG;
  });
  return { existing, additions, totals: addScheduleTotals(existing, additions), motorRowCells, register };
}

/**
 * Each Schedule row's own figures, beside the asset it holds: an asset
 * brought forward (one of scenario.opening_fixed_assets) or the purchase line
 * that bought it in the year. Rolling a book forward reads its carried
 * forward cost, depreciation and tax written-down value from here.
 * @param {Object} scenario - diyaGlToScenario's output
 * @param {Object} taxData
 * @returns {Array<{openingAsset?: Object, entryNumber?: string, row: Object}>}
 */
export function seScheduleRegister(scenario, taxData) {
  return buildSchedule(scenario, taxData, vatRateFor(scenario)).register;
}

// ── Structures and Buildings Allowance (SA103F boxes 53 and 53.1) ──────────
//
// Fixedassets.xlsx!Schedule rows 115 to 119, below the fixed asset register.
// The book states each claim's inputs; the sheet computes the year's
// allowance from the year file's rate over the days of the chargeable
// period the claim covers. Verified against the template:
//   H115 = IF(E115>0,IF(G115="F",[1]Admin!$G$10,[1]Admin!$G$9)," ")
//   J115 = IF(E115>0,MAX(0,MIN($S$4,IF(N(I115)>0,I115,$S$4),
//            EDATE(B115,IF(G115="F",120,400))-1)-MAX($D$6,B115)+1)," ")
//   K115 = IF(E115>0,E115*H115*J115/($S$4-$D$6+1)," ")
// $D$6 = [1]Admin!$B$4 (period start) and $S$4 = [1]Admin!$B$17 (period
// end); 400 and 120 months are the 33 1/3 and 10 year limits. K120 =
// SUMIF(G115:G119,"<>F",K115:K119) (box 53), K121 the same with "F"
// (box 53.1). A claim's dates shift by the same whole-year offset as every
// other scenario date, so every package year sees the same day counts.
function buildStructuresAndBuildings(scenario, admin, monthOffset) {
  const periodStart = admin.B4;
  const periodEnd = admin.B17;
  const claims = scenario.sba_claims || [];
  const cells = {};
  let standardTotal = 0;
  let enhancedTotal = 0;

  SBA_CLAIM_ROWS.forEach((row, index) => {
    const claim = claims[index];
    if (!claim) return;
    const enhanced = claim.enhanced === true;
    const qualifyingDate = excelSerial(shiftMonths(new Date(claim.qualifyingDate), monthOffset));
    cells[`B${row}`] = qualifyingDate;
    if (claim.building?.name) cells[`C${row}`] = claim.building.name;
    if (claim.building?.number) cells[`D${row}`] = claim.building.number;
    cells[`E${row}`] = claim.qualifyingAmountExpenditure;
    cells[`F${row}`] = claim.building.postcode;
    if (enhanced) cells[`G${row}`] = "F";
    let ceasedDate;
    if (claim.ceasedDate) {
      ceasedDate = excelSerial(shiftMonths(new Date(claim.ceasedDate), monthOffset));
      cells[`I${row}`] = ceasedDate;
    }
    const rate = enhanced ? admin.G10 : admin.G9;
    cells[`H${row}`] = rate;
    const limitMonths = enhanced ? 120 : 400;
    const limitEndSerial = excelSerial(shiftMonths(dateFromExcelSerial(qualifyingDate), limitMonths)) - 1;
    const upperBound = Math.min(periodEnd, ceasedDate !== undefined ? ceasedDate : periodEnd, limitEndSerial);
    const lowerBound = Math.max(periodStart, qualifyingDate);
    const days = Math.max(0, upperBound - lowerBound + 1);
    cells[`J${row}`] = days;
    const allowance = (claim.qualifyingAmountExpenditure * rate * days) / (periodEnd - periodStart + 1);
    cells[`K${row}`] = allowance;
    if (enhanced) enhancedTotal += allowance;
    else standardTotal += allowance;
  });

  return { cells, K120: standardTotal, K121: enhancedTotal };
}

// ── Hire purchase ──────────────────────────────────────────────────────────

function buildHpFinance(scenario) {
  const cells = { E2: 0 };
  const agreements = scenario.hp_agreements || [];
  HP_AGREEMENT_ROWS.forEach((row, index) => {
    const agreement = agreements[index];
    if (!agreement) {
      cells[`I${row}`] = SHEET_BLANK;
      cells[`J${row}`] = SHEET_BLANK;
      cells[`K${row}`] = SHEET_BLANK;
      return;
    }
    const monthly = (agreement.amount_financed + agreement.admin_charges + agreement.total_interest) / agreement.months;
    const interest = agreement.total_interest / agreement.months;
    cells[`I${row}`] = monthly;
    cells[`K${row}`] = interest;
    cells[`J${row}`] = monthly - interest;
    cells.E2 += agreement.amount_financed;
  });
  return cells;
}

// Salesinvoice.xlsx links to nothing else in the book. The generator writes
// the tax year's standard rate down Product Details column D, and the
// invoice page looks its one sample line up from there.
//
// cellWrites only raises the sample invoice line for a VAT-registered
// business with a first sale to anchor it on (rate > 0, a VAT number, and a
// sale) -- the same condition checkCompliance's carriage checks gate on
// (app/products/se.js). A recalculated package proves the two states: with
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

// ── The Admin sheet ────────────────────────────────────────────────────────

function adminDateSerials(startYear) {
  const serials = {};
  for (const [cell, date] of Object.entries({ ...generateAdminDates(startYear), ...seVatPaymentDueDate(startYear) })) {
    serials[parseInt(cell.slice(1), 10)] = excelSerial(date);
  }
  return serials;
}

function buildAdmin(taxData, dateSerials) {
  const it = taxData.income_tax;
  const ni = taxData.national_insurance;
  const ca = taxData.capital_allowances;
  const dep = taxData.depreciation || {};
  const mil = taxData.mileage;
  const cells = {};
  for (const [row, serial] of Object.entries(dateSerials)) cells[`B${row}`] = serial;
  if (taxData.tax_year?.label) cells.B23 = taxData.tax_year.label;
  if (taxData.tax_year?.next_label) cells.B24 = taxData.tax_year.next_label;
  cells.N4 = it.personal_allowance;
  cells.N5 = it.personal_allowance_taper_threshold;
  cells.N6 = it.basic_rate;
  cells.N7 = it.higher_rate;
  cells.N8 = it.additional_rate;
  cells.K11 = it.basic_rate;
  cells.N11 = it.starter_band_end;
  cells.M11 = it.basic_band_end;
  cells.K12 = it.higher_rate;
  cells.L12 = it.higher_band_start;
  cells.N12 = it.higher_band_start;
  cells.K13 = it.additional_rate;
  cells.L13 = it.higher_band_end + 1;
  cells.N13 = it.higher_band_end;
  cells.L16 = ni.class2_weekly_rate;
  cells.N16 = ni.class2_small_profits_threshold;
  cells.L20 = ni.class4_lower_rate;
  cells.N20 = ni.class4_lower_limit;
  cells.L23 = ni.class4_upper_rate;
  cells.N23 = ni.class4_upper_limit;
  cells.G4 = ca.annual_investment_allowance;
  cells.G5 = ca.writing_down_allowance;
  cells.G6 = ca.writing_down_allowance_special;
  cells.G9 = ca.structures_and_buildings_allowance;
  cells.G10 = ca.structures_and_buildings_allowance_enhanced;
  cells.G13 = dep.land_and_property;
  cells.G14 = dep.plant_and_machinery;
  cells.G15 = dep.fixtures_and_fittings;
  cells.G16 = dep.computer_equipment;
  cells.G17 = dep.motor_vehicles;
  cells.F21 = mil.higher_rate_limit;
  cells.G21 = mil.higher_rate_pence;
  cells.F22 = mil.lower_rate_start;
  cells.G22 = mil.lower_rate_pence;
  cells.F26 = taxData.vat.registration_threshold;
  cells.F27 = taxData.vat.standard_rate;
  return cells;
}

// Each Employee sheet block the writer fills, as the month tabs see it: the
// surname it writes in D15 and the first payroll month the sheet's F24 looks
// up for the start date it writes in D24, the tax month that date falls in
// (6th to 5th, counted from the payroll year's 6 April), and the last month
// F26 looks up for the leaving date in D26. A block with no start date, or a
// weekly employee, never shows on a monthly block.
function rosteredEmployees(scenario, startYear, monthOffset) {
  if (!startYear) return [];
  const yearStart = payrollYearStart(startYear);
  const opened = payrollRecordOpened(scenario.payroll, parseDate);
  return (scenario.employees || []).slice(0, PAYSLIP_EMPLOYEE_BLOCKS).map((employee) => {
    if (!employee.startDate || !employee.name || employee.payFrequency === "weekly") return undefined;
    const joined = parseDate(employee.startDate);
    const onSheet = payslipsStartDate(joined, opened, shiftMonths(joined, monthOffset), yearStart);
    const rostered = { surname: employee.name.split(" ").slice(-1)[0], firstMonth: payrollMonthOf(onSheet, yearStart) };
    if (employee.leavingDate) rostered.lastMonth = payrollMonthOf(shiftMonths(parseDate(employee.leavingDate), monthOffset), yearStart);
    return rostered;
  });
}
const PAYSLIP_EMPLOYEE_BLOCKS = 5;

// ── The payroll calendar ───────────────────────────────────────────────────

function buildPayrollCalendar(startYear, taxYearStartSerial) {
  const calendar = generatePayslipsCalendar(startYear);
  const yearStart = dateFromExcelSerial(taxYearStartSerial);
  const yearEndSerial =
    excelSerial(new Date(Date.UTC(yearStart.getUTCFullYear() + 1, yearStart.getUTCMonth(), yearStart.getUTCDate()))) - 1;
  const yearEnd = dateFromExcelSerial(yearEndSerial);
  const cells = {
    B2: taxYearStartSerial,
    I1: yearEndSerial,
    N1: `${yearEnd.getUTCFullYear() - 1}-${yearEnd.getUTCFullYear() - 2000}`,
  };
  for (const row of PAYROLL_CALENDAR_SAMPLE_ROWS) {
    const monthNumber = calendar[`D${row}`];
    if (monthNumber === undefined) continue;
    cells[`B${row}`] = taxYearStartSerial + row - 2;
    cells[`C${row}`] = calendar[`C${row}`];
    cells[`D${row}`] = monthNumber;
    cells[`A${row}`] = SHORT_MONTH_NAMES[(yearStart.getUTCMonth() + monthNumber - 1) % 12];
  }
  return cells;
}

// ── The whole book ─────────────────────────────────────────────────────────

/**
 * Every cell the engine computes for a Self Employed book, unscoped: the
 * report's cells and every leaf cell a sibling workbook's link addresses,
 * hub sheets under their bare names and leaf sheets as "File.xlsx!Sheet".
 */
export function calculateSeCells(book, lines, taxData, scenario = {}, attribution) {
  const rate = vatRateFor(scenario);
  // The Flat Rate Scheme marker on each Sales month tab (nil off the scheme),
  // and the rate the Purchases tab of the month reads off it: nil once it is set.
  const flatRateMarkers = vatFlatRates(scenario);
  const flatRateMarker = flatRateMarkers[0];
  const purchasesRatePercents = flatRateMarkers.map((marker) => (marker > 0 ? 0 : rate * 100));
  const startYear = taxData?.tax_year?.start ? new Date(taxData.tax_year.start).getUTCFullYear() : extractTaxYearStart(scenario);
  const dateSerials = adminDateSerials(startYear);
  // The writer dates a posting onto the tax year it is writing into, whole
  // years past the scenario's own where the two differ (period-shift.js), and
  // the wages-paid date is the one posting date the sheets carry as a value.
  // Landing it in the same year keeps a package generated for another year
  // equal to the engine asked for that year; a book in its own year moves
  // by nothing.
  const monthOffset = startYear ? periodShiftMonths(scenario, startYear, SE_YEAR_END_MONTH) : 0;
  const paidOn = (entry) => excelSerial(shiftMonths(new Date(entry.date), monthOffset));
  const admin = buildAdmin(taxData, dateSerials);

  // Business Details boxes 8, 9, and the basis period record (boxes 68, 69,
  // 73.3): the writer's own whole-year shift, never the month-level one
  // postings move by, and the sheet's own D64/O64/D69/O74 formulas.
  const basisPeriodInput = (value) => (value === undefined ? SHEET_BLANK : value);
  const basisPeriod = scenario.basis_period || {};
  const businessDetails = {
    D59: basisPeriodInput(basisPeriod.overlapProfitBroughtForward),
    O59: basisPeriodInput(basisPeriod.transitionProfitBroughtForward),
    O69: basisPeriodInput(basisPeriod.transitionProfitAccelerationAmount),
    D74: basisPeriodInput(basisPeriod.followingPeriodProfit),
  };
  if (scenario.period_covered_start && scenario.period_covered_end) {
    const naturalStartYear = parseInt(taxYearFileName(new Date(scenario.period_covered_end), "se").split("-")[1], 10);
    const yearShift = startYear - naturalStartYear;
    const shiftYears = (d) => shiftMonths(new Date(d), yearShift * 12);
    businessDetails.N27 = excelSerial(shiftYears(scenario.period_covered_start));
    businessDetails.N32 = excelSerial(shiftYears(scenario.period_covered_end));
  } else {
    // A flat scenario TOML (not a diya-gl book) carries no documentInfo, so
    // the printed boxes stay the blank the template itself would show.
    businessDetails.N27 = SHEET_BLANK;
    businessDetails.N32 = SHEET_BLANK;
  }
  const b17Year = dateFromExcelSerial(admin.B17).getUTCFullYear();
  businessDetails.D64 = b17Year === 2024 ? sheetNumber(businessDetails.D59) : 0;
  businessDetails.O64 = b17Year < 2024 ? 0 : sheetNumber(businessDetails.O59) / Math.max(1, 2029 - b17Year);
  businessDetails.D69 = sheetNumber(businessDetails.D59) - businessDetails.D64;
  businessDetails.O74 = sheetNumber(businessDetails.O59) - businessDetails.O64 - sheetNumber(businessDetails.O69);

  const salesEntries = attribution ? [] : null;
  const purchasesEntries = attribution ? [] : null;
  const salesMonths = journalMonths(scenario.sales, rate, SALES_ANALYSIS_COLUMNS, "a", salesEntries);
  const purchasesMonths = journalMonths(scenario.purchases, rate, PURCHASES_ANALYSIS_COLUMNS, undefined, purchasesEntries);
  const mileage = mileageMonths(scenario, taxData?.mileage);
  purchasesMonths.forEach((month, index) => {
    const claim = mileage[index].claim;
    if (!claim) return;
    month.gross += claim;
    month.net += claim;
    month.byCode.v = (month.byCode.v || 0) + claim;
  });
  const bankEntries = attribution ? [] : null;
  const cashEntries = attribution ? [] : null;
  const bank = bankBook(scenario.bank, "Bank.xlsx", bankEntries);
  const cash = bankBook(scenario.bank, "Cash.xlsx", cashEntries);
  const payroll = payrollMonths(scenario.payroll);
  // Each month tab recovers its statutory pay but SSP from HMRC (G1), at the
  // payroll year's rate with or without Small Employers' Relief.
  for (const month of payroll) {
    month.recovered =
      month.recoverableStatutoryPay === 0
        ? 0
        : month.recoverableStatutoryPay * statutoryPayRecoveryRate(startYear, scenario.small_employers_relief === true);
  }
  const scheduleEntries = attribution ? {} : null;
  const schedule = buildSchedule(scenario, taxData, rate, scheduleEntries);
  const scheduleNumber = (column) => sheetNumber(schedule.totals[column]);
  const sba = buildStructuresAndBuildings(scenario, admin, monthOffset);

  // The twelve monthly stock cells telescope, so whatever is counted between
  // them the year's movement is the difference between its two ends. A count at
  // only one end leaves the closing cell's own formula carrying the same figure
  // forward, so the movement is nil.
  const stockOpeningCount = scenario.stock?.opening ?? 0;
  const stockClosingCount = scenario.stock?.closing ?? stockOpeningCount;

  const salesCode = (index, code) => salesMonths[index].byCode[code] || 0;
  const purchasesCode = (index, code) => purchasesMonths[index].byCode[code] || 0;

  // ── Wagesinterface ──
  const wagesinterface = {};
  payroll.forEach((month, index) => {
    const row = WAGES_MONTH_ROWS[index];
    wagesinterface[`B${row}`] = dateSerials[index + 5];
    wagesinterface[`C${row}`] = month.grossPay;
    wagesinterface[`D${row}`] = month.incomeTax;
    wagesinterface[`E${row}`] = month.employeeNI;
    // F reads the month tab's student loan and other deductions columns, and
    // I its statutory pay recovered.
    wagesinterface[`F${row}`] = month.studentLoan + month.otherDeductions;
    wagesinterface[`G${row}`] = month.grossPay - month.incomeTax - month.employeeNI - month.studentLoan - month.otherDeductions;
    wagesinterface[`H${row}`] = month.employerNI;
    wagesinterface[`I${row}`] = month.recovered;
    // J is the employer's pension, which the wages line adds.
    wagesinterface[`J${row}`] = month.pensionEmployer;
  });

  // ── Profit and loss account ──
  const scheduleDepreciation = scheduleNumber("I");
  const disposalLoss = -(scheduleNumber("V") - scheduleNumber("W") + scheduleNumber("X"));
  const pl = {};
  MONTH_COLS.forEach((col, index) => {
    const closesTheYear = index === MONTH_COLS.length - 1;
    const wagesRow = WAGES_MONTH_ROWS[index];
    pl[`${col}5`] = salesCode(index, "a");
    pl[`${col}6`] = salesCode(index, "b");
    pl[`${col}7`] = salesCode(index, "c");
    pl[`${col}8`] = salesCode(index, "d");
    pl[`${col}9`] = pl[`${col}5`] + pl[`${col}6`] + pl[`${col}7`] + pl[`${col}8`];
    pl[`${col}11`] = salesCode(index, "g");
    pl[`${col}14`] = purchasesCode(index, "s") + (closesTheYear ? stockOpeningCount - stockClosingCount : 0);
    pl[`${col}15`] = purchasesCode(index, "c");
    pl[`${col}16`] = purchasesCode(index, "o");
    pl[`${col}17`] = pl[`${col}14`] + pl[`${col}15`] + pl[`${col}16`];
    pl[`${col}19`] = pl[`${col}9`] + pl[`${col}11`] - pl[`${col}17`];
    pl[`${col}21`] =
      purchasesCode(index, "w") +
      wagesinterface[`C${wagesRow}`] +
      wagesinterface[`H${wagesRow}`] +
      wagesinterface[`J${wagesRow}`] -
      wagesinterface[`I${wagesRow}`];
    pl[`${col}22`] = purchasesCode(index, "p");
    pl[`${col}23`] = purchasesCode(index, "m");
    pl[`${col}24`] = purchasesCode(index, "g");
    pl[`${col}25`] = purchasesCode(index, "v");
    pl[`${col}26`] = purchasesCode(index, "h");
    // Advertising and business entertainment share one Purchases analysis
    // column each, but the same Purchases row: box 24 is the combined figure.
    pl[`${col}27`] = purchasesCode(index, "a") + purchasesCode(index, "e");
    pl[`${col}28`] = purchasesCode(index, "l");
    pl[`${col}29`] = -salesCode(index, "o");
    pl[`${col}30`] = bankPayments(bank, index, "J");
    pl[`${col}31`] = bankPayments(cash, index, "J") + bankPayments(bank, index, "B");
    pl[`${col}32`] = purchasesCode(index, "y");
    pl[`${col}33`] = disposalLoss / 12;
    pl[`${col}34`] = scheduleDepreciation / 12;
    pl[`${col}35`] = sheetSum([21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34].map((row) => pl[`${col}${row}`]));
    pl[`${col}37`] = pl[`${col}19`] - pl[`${col}35`];
    pl[`${col}38`] = bankReceipts(bank, index, "K");
    pl[`${col}39`] = pl[`${col}37`] + pl[`${col}38`];
    // Row 49: a memo of the entertainment share of row 27, outside the B35
    // administrative-expenses total the way the template's own row 49 is.
    pl[`${col}49`] = purchasesCode(index, "e");
  });
  const yearTotal = (row) => sheetSum(MONTH_COLS.map((col) => pl[`${col}${row}`]));
  for (const row of [5, 6, 7, 8, 11, 14, 15, 16, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 38, 49]) {
    pl[`B${row}`] = yearTotal(row);
  }
  pl.B9 = pl.B5 + pl.B6 + pl.B7 + pl.B8;
  pl.B17 = pl.B14 + pl.B15 + pl.B16;
  pl.B19 = pl.B9 + pl.B11 - pl.B17;
  pl.B35 = sheetSum([21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34].map((row) => pl[`B${row}`]));
  pl.B37 = pl.B19 - pl.B35;
  pl.B39 = pl.B37 + pl.B38;

  // ── VitalTax ──
  // The summary quotes the three product sales rows and the two direct cost
  // rows, then a quarterly grid of fifteen expense categories: an allowable
  // row read straight off the P&L beside a disallowable row that is a
  // customer-set percentage of that same allowable row -- the source boxes
  // 32 to 45 (SE Full's O66 to O118) read. Built ahead of the two self
  // assessment returns because both read it.
  const quarterSum = (row, quarter) => sheetSum(MONTH_COLS.slice(quarter * 3, quarter * 3 + 3).map((col) => pl[`${col}${row}`]));
  const quarterSumRows = (rows, quarter) => sheetSum(rows.map((row) => quarterSum(row, quarter)));
  const productSales = (quarter) => quarterSum(5, quarter) + quarterSum(6, quarter) + quarterSum(7, quarter);
  const directCosts = (quarter) => quarterSum(14, quarter) + quarterSum(16, quarter);
  const vitalTax = {
    C5: productSales(0),
    D5: productSales(1),
    E5: productSales(2),
    F5: productSales(3),
    C7: directCosts(0),
    D7: directCosts(1),
    E7: directCosts(2),
    F7: directCosts(3),
  };
  vitalTax.G5 = vitalTax.C5 + vitalTax.D5 + vitalTax.E5 + vitalTax.F5;
  vitalTax.G7 = vitalTax.C7 + vitalTax.D7 + vitalTax.E7 + vitalTax.F7;

  const QUARTER_COLS = [
    ["C", 0],
    ["D", 1],
    ["E", 2],
    ["F", 3],
  ];

  // Every allowable row the disallowable percentages multiply, keyed by its
  // own row number, reading the P&L row (or rows) its caption names.
  const ALLOWABLE_PL_ROWS = {
    12: [21], // Wages and staff costs
    13: [22], // Premises running costs
    14: [23], // Repairs and renewals
    15: [24], // General administrative expenses
    16: [31], // Finance charges (HP interest, lease, bank charges)
    17: [25, 26], // Car, van and travel expenses
    18: [27], // Advertising (now the combined advertising + entertainment row)
    19: [28], // Professional fees
    20: [29], // Bad debts
    21: [30], // Interest on bank and other loans
    22: [32], // Other expenses
    24: [15], // Payments to subcontractors
    25: [49], // Business entertainment (the memo row)
    26: [33, 34], // Loss on disposal + depreciation
  };
  for (const [row, plRows] of Object.entries(ALLOWABLE_PL_ROWS)) {
    for (const [col, quarter] of QUARTER_COLS) vitalTax[`${col}${row}`] = quarterSumRows(plRows, quarter);
    vitalTax[`G${row}`] = vitalTax[`C${row}`] + vitalTax[`D${row}`] + vitalTax[`E${row}`] + vitalTax[`F${row}`];
  }

  // The fifteen disallowable rows behind boxes 32 to 45. Thirteen are a
  // customer-set percentage of the allowable row beside them; business
  // entertainment (row 44) is wholly disallowable, so it echoes row 25
  // outright, and depreciation (row 49) already has its own source on SE
  // Full (O114 = P&L row 34), so it echoes that P&L row rather than taking a
  // percentage of anything.
  const DISALLOWABLE_ROWS = {
    36: { allowableRow: 7, key: "costOfGoods" },
    37: { allowableRow: 24, key: "paymentsToSubcontractors" },
    38: { allowableRow: 12, key: "wagesAndStaffCosts" },
    39: { allowableRow: 17, key: "carVanTravelExpenses" },
    40: { allowableRow: 13, key: "premisesRunningCosts" },
    41: { allowableRow: 14, key: "maintenanceCosts" },
    42: { allowableRow: 15, key: "adminCosts" },
    43: { allowableRow: 18, key: "advertisingCosts" },
    45: { allowableRow: 21, key: "interestOnBankOtherLoans" },
    46: { allowableRow: 16, key: "financeCharges" },
    47: { allowableRow: 20, key: "irrecoverableDebts" },
    48: { allowableRow: 19, key: "professionalFees" },
    50: { allowableRow: 22, key: "otherExpenses" },
  };
  const disallowablePercent = scenario.disallowable || {};
  for (const [row, { allowableRow, key }] of Object.entries(DISALLOWABLE_ROWS)) {
    const percent = disallowablePercent[key] || 0;
    for (const [col] of QUARTER_COLS) vitalTax[`${col}${row}`] = vitalTax[`${col}${allowableRow}`] * percent;
    vitalTax[`G${row}`] = vitalTax[`C${row}`] + vitalTax[`D${row}`] + vitalTax[`E${row}`] + vitalTax[`F${row}`];
    // Column I is the input itself (VitalTax!I36-I50): the trader's own
    // percentage, read back rather than only spent on the row it multiplies.
    vitalTax[`I${row}`] = percent;
  }
  for (const [col] of QUARTER_COLS) vitalTax[`${col}44`] = vitalTax[`${col}25`];
  vitalTax.G44 = vitalTax.C44 + vitalTax.D44 + vitalTax.E44 + vitalTax.F44;
  for (const [col, quarter] of QUARTER_COLS) vitalTax[`${col}49`] = quarterSum(34, quarter);
  vitalTax.G49 = vitalTax.C49 + vitalTax.D49 + vitalTax.E49 + vitalTax.F49;

  // Row 29: the grand total of allowable expenses. Entertainment (row 25) is
  // left out -- it is already inside row 18's P&L!C27:E27 read, which now
  // carries the combined advertising-and-entertainment figure.
  const ROW29_ROWS = [7, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 24, 26];
  for (const [col] of QUARTER_COLS) vitalTax[`${col}29`] = sheetSum(ROW29_ROWS.map((row) => vitalTax[`${col}${row}`]));
  vitalTax.G29 = sheetSum(ROW29_ROWS.map((row) => vitalTax[`G${row}`]));

  // The thirteen SE Full disallowable boxes (32 to 45 minus 44, which shares
  // box 39 with advertising) read straight off VitalTax's annual column.
  const seFullDisallowable = {
    O66: vitalTax.G36,
    O70: vitalTax.G37,
    O74: vitalTax.G38,
    O78: vitalTax.G39,
    O82: vitalTax.G40,
    O86: vitalTax.G41,
    O90: vitalTax.G42,
    O94: vitalTax.G43 + vitalTax.G44,
    O98: vitalTax.G45,
    O102: vitalTax.G46,
    O106: vitalTax.G47,
    O110: vitalTax.G48,
    O118: vitalTax.G50,
  };
  // Box 46, boxes 32 to 45 summed. seShort.O64 (box 20) reads the same total.
  const boxes32to45Total = sheetSum(Object.values(seFullDisallowable)) + pl.B34;

  // ── The fixed asset workbook ──
  const scheduleCells = {
    E57: schedule.existing.E,
    E110: schedule.additions.E,
    AC4: admin.G6,
    ...schedule.motorRowCells,
    ...sba.cells,
    K120: sba.K120,
    K121: sba.K121,
  };
  for (const column of SCHEDULE_TOTAL_COLUMNS) scheduleCells[`${column}1`] = schedule.totals[column];
  const faReconciliation = {
    E11: schedule.additions.E,
    E13: journalCodeTotal(scenario.purchases, "fa", rate),
    K11: schedule.totals.V,
    K13: journalCodeTotal(scenario.sales, "fs", rate),
  };
  faReconciliation.E15 = faReconciliation.E13 - faReconciliation.E11;
  faReconciliation.K15 = faReconciliation.K13 - sheetNumber(faReconciliation.K11);

  // ── VAT ──
  const vatinterface = buildVatinterface({
    salesMonths,
    purchasesMonths,
    straddlingSales: straddlingPeriodTotals(scenario.vat_straddling_sales, rate),
    straddlingPurchases: straddlingPeriodTotals(scenario.vat_straddling_purchases, rate),
    adminDateSerials: dateSerials,
    flatRateFlag: flatRateMarker,
  });
  const firstMonthEnd = dateFromExcelSerial(dateSerials[5]);
  const returnPeriodEnds = vatReturnPeriodEnds(
    new Date(Date.UTC(firstMonthEnd.getUTCFullYear(), firstMonthEnd.getUTCMonth(), 1)),
    excelSerial,
  );

  // ── Payslips ──
  // The PAYE remittance schedule: B the tax month end and C the day the
  // payment falls due, both counted off the payroll year's first day; D the
  // National Insurance due, E the income tax and I the whole amount payable,
  // which adds the student loan column (H, the tab's P1).
  const payment = {};
  payroll.forEach((month, index) => {
    const row = WAGES_MONTH_ROWS[index];
    // A book that states no tax year has no payroll year to date the schedule by.
    if (startYear) {
      const taxMonth = payeTaxMonthDates(payrollYearStart(startYear), index, payrollYear(startYear).paye.due_day);
      payment[`B${row}`] = excelSerial(taxMonth.ends);
      payment[`C${row}`] = excelSerial(taxMonth.due);
    }
    payment[`D${row}`] = month.employerNI + month.employeeNI;
    payment[`E${row}`] = month.incomeTax;
    payment[`I${row}`] = payment[`D${row}`] + payment[`E${row}`] - month.recovered + month.studentLoan;
  });

  // ── The two self assessment returns ──
  // Short return boxes 29 and 35 have no formula behind them and nothing the
  // scenario carries reaches them. Goods and services for own use is the one
  // hand-entered figure both returns read (Business Details!O50), so it
  // comes from the book's own statement.
  const annualAllowances = scenario.annual_allowances || {};
  const annualAdjustments = scenario.annual_adjustments || {};
  const stated = (value) => (value === undefined ? SHEET_BLANK : value);
  // D169 and D94 reference O50 directly, and a reference to an empty cell
  // reads as 0, not as the blank the cell itself shows.
  const goodsForOwnUse = annualAdjustments.goodsAndServicesOwnUse ?? 0;
  const lossesBroughtForward = scenario.losses_brought_forward ?? 0;
  // Turnover at or below the VAT threshold lets the short return state one
  // total and leave the expense analysis blank, which is what the sheet's own
  // nine expense cells gate on.
  const analysesExpenses = pl.B9 > admin.F26;
  const analysed = (value) => (analysesExpenses ? value : SHEET_BLANK);
  const contractorDeductions = sheetSum(salesMonths.map((month) => month.cis));

  const scheduleQ = schedule.totals.Q;
  const scheduleR = schedule.totals.R;
  const scheduleAC = schedule.totals.AC;
  // The small pools write-off runs per rate pool over the pooled balance
  // before this year's allowance, the single asset pool rows (AE, AF) left
  // out: the main pool's is R1-AE1+AH1 and the special rate pool's
  // AC1-AF1+AI1, and each pool under £1,000 writes off its own written-down
  // value. The sheet reads
  // IF((R1-AE1+AH1)<1000,AH1,0)+IF((AC1-AF1+AI1)<1000,AI1,0) on
  // SE Full!O144 and SE Short!D85.
  const scheduleAE = schedule.totals.AE;
  const scheduleAF = schedule.totals.AF;
  const scheduleAH = schedule.totals.AH;
  const scheduleAI = schedule.totals.AI;
  const smallPoolsWriteOff = carry(
    [scheduleR, scheduleAC, scheduleAE, scheduleAF, scheduleAH, scheduleAI],
    () => (scheduleR - scheduleAE + scheduleAH < 1000 ? scheduleAH : 0) + (scheduleAC - scheduleAF + scheduleAI < 1000 ? scheduleAI : 0),
  );
  const scheduleY = schedule.totals.Y;
  const scheduleZ = schedule.totals.Z;

  const seShort = {};
  seShort.Q2 = dateSerials[4];
  seShort.V2 = dateSerials[17];
  // The return prints its business name at C8, its accounting date at S17 and
  // its turnover note at A33. The left-column equivalents (A7, D8, A32) are the
  // empty boxes beside the print locations.
  seShort.A7 = SHEET_BLANK;
  seShort.D8 = SHEET_BLANK;
  seShort.A32 = SHEET_BLANK;
  seShort.C8 = scenario.business?.name || " ";
  seShort.S17 = seShort.Q2;
  seShort.D38 = pl.B9;
  seShort.O38 = pl.B38;
  // Turnover note: conditional message about VAT threshold
  seShort.A33 =
    seShort.D38 > admin.F26
      ? `SELF-EMPLOYMENT FULL RETURN REQUIRED AS TURNOVER EXCEEDS £${admin.F26} VAT threshold`
      : `Business income - if your annual turnover was below £${admin.F26} VAT threshold`;
  // Boxes 11 to 19 go net of their own share of boxes 32 to 45: SA103S has no
  // disallowable column of its own, so each allowable figure drops the
  // matching SE Full box before it reaches the short return. Box 33
  // (subcontractor payments) has no short-return box of its own -- SA103S
  // folds it into box 11 -- so D46 drops both box 32's and box 33's shares.
  seShort.D46 = analysed(pl.B17 - seFullDisallowable.O66 - seFullDisallowable.O70);
  seShort.O46 = analysed(pl.B28 - seFullDisallowable.O110);
  seShort.D51 = analysed(pl.B25 + pl.B26 - seFullDisallowable.O78);
  seShort.O51 = analysed(pl.B30 + pl.B31 - seFullDisallowable.O98 - seFullDisallowable.O102);
  seShort.D55 = analysed(pl.B21 - seFullDisallowable.O74);
  seShort.O55 = analysed(pl.B24 - seFullDisallowable.O90);
  seShort.D60 = analysed(pl.B22 - seFullDisallowable.O82);
  // Box 19's base (B27+B29+B32+B33) never includes depreciation (P&L row 34
  // sits outside it, in row 33's disposal loss instead), so nothing here
  // reads box 44's O114 -- box 20 (O64) is where depreciation's disallowable
  // share leaves the total. O94 already carries the whole of box 39's
  // entertainment share (VitalTax row 44 echoes row 25, the entertainment
  // memo's own annual total), so box 19 does not also subtract P&L!B49.
  seShort.O60 = analysed(pl.B27 + pl.B29 + pl.B32 + pl.B33 - seFullDisallowable.O94 - seFullDisallowable.O106 - seFullDisallowable.O118);
  seShort.D64 = analysed(pl.B23 - seFullDisallowable.O86);
  seShort.O64 = pl.B17 + pl.B35 - boxes32to45Total;
  const shortNetProfit = seShort.D38 + seShort.O38 - seShort.O64;
  seShort.D71 = shortNetProfit >= 0 ? shortNetProfit : 0;
  seShort.O71 = shortNetProfit < 0 ? -shortNetProfit : 0;
  seShort.D80 = carry([scheduleQ], () => (scheduleQ > 0 ? scheduleQ : 0));
  seShort.O80 = carry([scheduleR, scheduleY, scheduleAC], () =>
    scheduleR + scheduleY + scheduleAC > 0 ? scheduleR + scheduleY + scheduleAC : 0,
  );
  seShort.D85 = smallPoolsWriteOff;
  seShort.O85 = carry([scheduleZ], () => (scheduleZ > 0 ? scheduleZ : 0));
  seShort.D94 = goodsForOwnUse;
  const shortAllowances = [seShort.D71, seShort.O85, seShort.D94, seShort.O71, seShort.D80, seShort.D85, seShort.O80];
  seShort.D99 = carry(shortAllowances, () => {
    const profit = seShort.D71 + seShort.O85 + seShort.D94 - seShort.O71 - seShort.D80 - seShort.D85 - seShort.O80;
    return profit > 0 ? profit : 0;
  });
  seShort.O99 = pl.B11;
  seShort.O106 = carry(shortAllowances, () => {
    const loss = seShort.O71 + seShort.D80 + seShort.D85 + seShort.O80 - seShort.D71 - seShort.O85 - seShort.D94;
    return loss >= 0 ? loss : 0;
  });
  seShort.O94 = carry([seShort.O106, seShort.D99], () =>
    seShort.O106 > 0 || lossesBroughtForward === 0 ? 0 : Math.min(seShort.D99, lossesBroughtForward),
  );
  seShort.D106 = carry([seShort.D99, seShort.O94], () =>
    seShort.D99 + seShort.O99 - seShort.O94 > 0 ? seShort.D99 + seShort.O99 - seShort.O94 : 0,
  );
  // Business Details!D55 (=SE Short!O94) is the loss used this year, and O55
  // (=D50-D55+SE Short!O106) the loss carried forward, box 80.
  const lossUsed = seShort.O94;
  const lossToCarryForward = carry([seShort.O94, seShort.O106], () => lossesBroughtForward - seShort.O94 + seShort.O106);
  seShort.D124 = lossToCarryForward;
  seShort.O124 = contractorDeductions;

  const seFull = {};
  // ="COPY DETAILS TO HMRC FORM ... by 31st January "&TEXT(Admin!B21,"yyyy")
  seFull.G1 =
    `COPY DETAILS TO HMRC FORM          Submit HMRC RETURN ONLINE                   by 31st January ` +
    dateFromExcelSerial(admin.B21).getUTCFullYear();
  seFull.Q2 = dateSerials[4];
  seFull.V2 = dateSerials[17];
  seFull.D55 = pl.B9;
  seFull.O55 = pl.B38;
  seFull.D66 = pl.B14 + pl.B16;
  seFull.D70 = pl.B15;
  seFull.D74 = pl.B21;
  seFull.D78 = pl.B25 + pl.B26;
  seFull.D82 = pl.B22;
  seFull.D86 = pl.B23;
  seFull.D90 = pl.B24;
  seFull.D94 = pl.B27;
  seFull.D98 = pl.B30;
  seFull.D102 = pl.B31;
  seFull.D106 = pl.B29;
  seFull.D110 = pl.B28;
  seFull.D114 = pl.B33 + pl.B34;
  seFull.D118 = pl.B32;
  seFull.D122 = pl.B17 + pl.B35;
  seFull.O114 = pl.B34;
  // Boxes 32 to 45, the disallowable side of each expense category, sourced
  // from the VitalTax percentages built earlier.
  seFull.O66 = seFullDisallowable.O66;
  seFull.O70 = seFullDisallowable.O70;
  seFull.O74 = seFullDisallowable.O74;
  seFull.O78 = seFullDisallowable.O78;
  seFull.O82 = seFullDisallowable.O82;
  seFull.O86 = seFullDisallowable.O86;
  seFull.O90 = seFullDisallowable.O90;
  seFull.O94 = seFullDisallowable.O94;
  seFull.O98 = seFullDisallowable.O98;
  seFull.O102 = seFullDisallowable.O102;
  seFull.O106 = seFullDisallowable.O106;
  seFull.O110 = seFullDisallowable.O110;
  seFull.O118 = seFullDisallowable.O118;
  // Box 46's own caption calls it the total of boxes 32 to 45.
  seFull.O122 = carry([seFull.O114], () => boxes32to45Total);
  const fullNetProfit = seFull.D55 + seFull.O55 - seFull.D122;
  seFull.D129 = fullNetProfit >= 0 ? fullNetProfit : 0;
  seFull.O129 = fullNetProfit < 0 ? -fullNetProfit : 0;
  seFull.G141 = admin.G5;
  seFull.D139 = carry([scheduleQ], () => (scheduleQ > 0 ? scheduleQ : 0));
  // Box 51 is the special rate pool's writing down allowance, the
  // schedule's AC column (Admin!G6 on the rows marked S in column AB).
  seFull.D147 = carry([scheduleAC], () => scheduleAC);
  // Boxes with no formula behind them, carrying whatever figure the book
  // states and blank otherwise.
  seFull.D150 = stated(annualAllowances.zeroEmissionsGoodsVehicleAllowance);
  seFull.D152 = stated(annualAllowances.zeroEmissionsCarAllowance);
  seFull.O139 = stated(annualAllowances.electricChargePointAllowance);
  seFull.D179 = stated(annualAdjustments.includedNonTaxableProfits);
  seFull.D210 = stated(annualAdjustments.accountingAdjustment);
  // Boxes 53 and 53.1: the Schedule's SBA block computes them, not the book.
  seFull.D156 = sba.K120;
  seFull.D160 = sba.K121;
  // Box 50 carries the whole writing down allowance the schedule claims.
  seFull.D144 = carry([scheduleR], () => scheduleR);
  seFull.O144 = smallPoolsWriteOff;
  seFull.O149 = scheduleY;
  seFull.O154 = carry([seFull.D139, seFull.D144, seFull.O144, seFull.O149], () =>
    sheetSum([
      seFull.D139,
      seFull.D144,
      seFull.D147,
      seFull.D150,
      seFull.D152,
      seFull.D156,
      seFull.D160,
      seFull.O139,
      seFull.O144,
      seFull.O149,
    ]),
  );
  seFull.O160 = scheduleZ;
  seFull.D169 = goodsForOwnUse;
  seFull.O169 = carry([seFull.O154], () => sheetNumber(seFull.O154) + sheetNumber(seFull.D179));
  seFull.D174 = carry([seFull.O160], () => sheetNumber(seFull.O122) + sheetNumber(seFull.O160) + sheetNumber(seFull.D169));
  seFull.O174 = carry([seFull.D129, seFull.D174, seFull.O169, seFull.O129], () => {
    return Math.max(0, seFull.D129 - seFull.O129 + seFull.D174 - seFull.O169);
  });
  seFull.O179 = carry([seFull.D129, seFull.D174, seFull.O169, seFull.O129], () => {
    return Math.max(0, seFull.O129 - seFull.D129 + seFull.O169 - seFull.D174);
  });
  // Box 68 (D197), s.7A(2)-(3): nil under s.7C(1)(c), an accounting date of
  // 31 March to 5 April; otherwise this period's profit (box 64 less box
  // 65) times the share of its days that fall in the tax year, plus the
  // following period's profit (Business Details!D74) times the share of
  // the tax year its own twelve months (EDATE) cover, less this period's
  // whole profit.
  const periodProfit = seFull.O174 - seFull.O179;
  seFull.D197 = carry([seFull.O174, seFull.O179], () => {
    const periodEnd = businessDetails.N32;
    if (typeof periodEnd !== "number") return 0;
    const marchThirtyFirst = excelSerial(new Date(Date.UTC(b17Year, 2, 31)));
    if (periodEnd >= marchThirtyFirst) return 0;
    const periodStart = businessDetails.N27;
    const followingPeriodEnd = excelSerial(shiftMonths(dateFromExcelSerial(periodEnd), 12));
    const thisPeriodShare = (periodEnd - Math.max(periodStart, admin.B4) + 1) / (periodEnd - periodStart + 1);
    const nextPeriodShare = (admin.B17 - periodEnd) / (followingPeriodEnd - periodEnd);
    return thisPeriodShare * periodProfit + nextPeriodShare * sheetNumber(businessDetails.D74) - periodProfit;
  });
  // HMRC's SA103F working sheet for boxes 73 and 77 (SA103F Notes 2026, page
  // SEFN 13) takes box 64 less box 65 plus box 68. A loss there goes to box
  // 77 whole, and box 73 is then boxes 71 and 72 alone; a profit adds them.
  // Box 72 has no input cell on this template, so its printed dash cell
  // (O190) contributes nil.
  const profitAfterBasisAdjustment = carry(
    [seFull.O174, seFull.O179, seFull.D197],
    () => seFull.O174 - seFull.O179 + sheetNumber(seFull.D197),
  );
  seFull.O194 = carry([profitAfterBasisAdjustment], () => Math.max(0, Math.max(0, profitAfterBasisAdjustment) + sheetNumber(seFull.D210)));
  seFull.O204 = pl.B11;
  seFull.O199 = carry([seFull.O194], () => Math.min(seFull.O194, lossesBroughtForward));
  seFull.O210 = carry([seFull.O194, seFull.O199], () => seFull.O194 - seFull.O199 + seFull.O204);
  seFull.D219 = carry([profitAfterBasisAdjustment], () => Math.max(0, -profitAfterBasisAdjustment));
  // Box 80 counts the losses brought forward that box 74 did not use.
  seFull.O224 = carry([seFull.D219, seFull.O199], () => seFull.D219 + lossesBroughtForward - seFull.O199);
  // Box 73.3 (D201), para 73(1)-(4): the transition profit treated as
  // arising this year, before election (O64) plus the elected addition
  // (O69).
  seFull.D201 = sheetNumber(businessDetails.O64) + sheetNumber(businessDetails.O69);
  seFull.D231 = contractorDeductions;
  seFull.J280 = admin.N20;

  // ── Income tax ──
  // The sheet charges tax on the full return's own taxable profit, not on the
  // profit and loss account's profit before tax.
  const taxableProfit = seFull.O210;
  const charged = carry([taxableProfit], () => calculateIncomeTax(taxableProfit, taxData.income_tax));
  const chargedOn = (field) => carry([charged], () => charged[field]);
  // The deduction line already holds the contractor deductions negated, and the
  // total below it adds every line up.
  const contractorDeductionLine = -contractorDeductions;
  // Class 4 NIC follows the income tax charge (para 72(3) makes the spread
  // chargeable under ITTOIA Ch 2 Pt 2; SSCBA 1992 s.15(1)), so both bands
  // run over the taxable profit plus box 73.3's own spread (D201), even
  // though box 73.3 sits outside net income and box 76 for income tax.
  const transitionProfitSpread = sheetNumber(seFull.D201);
  const profitWithSpread = taxableProfit + transitionProfitSpread;
  const niLower = carry([taxableProfit, seFull.D201], () =>
    profitWithSpread > admin.N20 ? (Math.min(profitWithSpread, admin.N23) - admin.N20) * admin.L20 : 0,
  );
  const niUpper = carry([taxableProfit, seFull.D201], () =>
    profitWithSpread > admin.N23 ? (profitWithSpread - admin.N23) * admin.L23 : 0,
  );
  const taxableIncome = chargedOn("taxableIncome");
  const totalIncomeTax = chargedOn("totalIncomeTax");
  // Box 73.3's own top-slice charge (para 75(2)-(3)): the personal
  // allowance taper is left alone (the spread joins after E7, not before
  // E6), and the three bands run again over taxable income plus the
  // spread, less the tax E11 already charges on taxable income alone.
  const transitionProfitTax = carry([charged, seFull.D201], () => {
    if (transitionProfitSpread <= 0) return 0;
    const spread = taxableIncome + transitionProfitSpread;
    const basic = spread < admin.M11 ? spread * admin.N6 : admin.M11 * admin.N6;
    const higher = spread > admin.M11 ? (Math.min(spread, admin.N13) - admin.M11) * admin.N7 : 0;
    const additional = spread > admin.N13 ? (spread - admin.N13) * admin.N8 : 0;
    return basic + higher + additional - totalIncomeTax;
  });
  const incomeTax = {
    E5: taxableProfit,
    // E6 = IF(E5<=0,0,MAX(0,Admin!N$4-MAX(0,E5-Admin!N$5)/2)): a loss year
    // has no taxable profit to set an allowance against, so the sheet floors
    // this at nil rather than showing the allowance unused -- the same floor
    // Profit Forecast!C40 already applies below.
    E6: carry([taxableProfit, charged], () => (taxableProfit <= 0 ? 0 : charged.personalAllowance)),
    E7: taxableIncome,
    C8: admin.N11,
    D8: admin.N6,
    E8: chargedOn("basicRateTax"),
    C9: admin.M11,
    D9: admin.N7,
    E9: chargedOn("higherRateTax"),
    C10: admin.N13,
    D10: admin.N8,
    E10: chargedOn("additionalRateTax"),
    E11: totalIncomeTax,
    E12: contractorDeductionLine,
    C13: dateSerials[21],
    E14: transitionProfitTax,
    D15: admin.L20,
    E15: niLower,
    D16: admin.L23,
    E16: niUpper,
    E18: carry(
      [charged, niLower, niUpper, transitionProfitTax],
      () => totalIncomeTax + contractorDeductionLine + transitionProfitTax + niLower + niUpper,
    ),
  };

  // ── Profit forecast ──
  // The forecast repeats a month that traded and spreads the year's total
  // across the months that did not.
  const monthsTraded = MONTH_COLS.filter((col) => pl[`${col}9`] > 0).length;
  const projected = (row) =>
    sheetSum(MONTH_COLS.map((col) => (pl.B9 <= 0 ? 0 : pl[`${col}9`] > 0 ? pl[`${col}${row}`] : pl[`B${row}`] / monthsTraded)));
  const forecast = {};
  forecast.C21 = monthsTraded;
  forecast.C22 = projected(9);
  forecast.C24 = yearTotal(11);
  forecast.C26 = projected(17);
  forecast.C28 = forecast.C22 + forecast.C24 - forecast.C26;
  forecast.C30 = projected(35);
  forecast.C32 = forecast.C28 - forecast.C30;
  forecast.C33 = yearTotal(38);
  forecast.C34 = forecast.C32 + forecast.C33;
  forecast.C37 = pl.B33 + pl.B34;
  forecast.C38 = carry(
    [scheduleQ, scheduleR, scheduleAC, scheduleY, scheduleZ],
    () => scheduleQ + scheduleR + scheduleAC + scheduleY - scheduleZ,
  );
  forecast.C39 = carry([forecast.C38], () => forecast.C34 + forecast.C37 - forecast.C38);
  forecast.C40 = carry([forecast.C39], () => (forecast.C39 <= 0 ? 0 : Math.max(0, admin.N4 - Math.max(0, forecast.C39 - admin.N5) / 2)));
  forecast.C41 = carry([forecast.C39, forecast.C40], () => (forecast.C39 > forecast.C40 ? forecast.C39 - forecast.C40 : 0));
  forecast.C42 = carry([forecast.C41], () => (forecast.C41 > 0 ? Math.min(forecast.C41, admin.M11) * admin.N6 : 0));
  forecast.C43 = carry([forecast.C41], () => (forecast.C41 > admin.M11 ? (Math.min(forecast.C41, admin.N13) - admin.M11) * admin.N7 : 0));
  forecast.C44 = carry([forecast.C41], () => (forecast.C41 > admin.N13 ? (forecast.C41 - admin.N13) * admin.N8 : 0));
  forecast.C45 = carry(
    [forecast.C39],
    () =>
      (forecast.C39 > admin.N20 ? (Math.min(forecast.C39, admin.N23) - admin.N20) * admin.L20 : 0) +
      (forecast.C39 > admin.N23 ? (forecast.C39 - admin.N23) * admin.L23 : 0),
  );
  forecast.C46 = carry([forecast.C42, forecast.C43, forecast.C44, forecast.C45], () =>
    sheetSum([forecast.C42, forecast.C43, forecast.C44, forecast.C45]),
  );

  // ── The results, keyed the way the reconciliation reads them ──
  const results = {
    "Business Details": {
      C5: businessName(scenario),
      O50: stated(annualAdjustments.goodsAndServicesOwnUse),
      D50: lossesBroughtForward,
      D55: lossUsed,
      O55: lossToCarryForward,
      ...businessDetails,
    },
    "Profit & Loss Account": pl,
    "Income Tax": incomeTax,
    "Profit Forecast": forecast,
    "SE Short": seShort,
    "SE Full": seFull,
    "Wagesinterface": wagesinterface,
    "VitalTax": vitalTax,
    "StockControl": {
      [STOCK_OPENING_COUNT_CELL]: scenario.stock?.opening === undefined ? SHEET_BLANK : scenario.stock.opening,
      [STOCK_CLOSING_COUNT_CELL]: stockClosingCount,
    },
    "Admin": admin,
    "Fixedassets.xlsx!Schedule": scheduleCells,
    "Fixedassets.xlsx!FAreconciliation": faReconciliation,
    "Fixedassets.xlsx!HPfinance": buildHpFinance(scenario),
    ...buildSalesInvoice(scenario, rate, taxData),
    "Payslips.xlsx!Payment": payment,
    "Payslips.xlsx!Admin": buildPayrollCalendar(startYear, dateSerials[4]),
    // The writer points F3 and F4 at a real month only when the book has
    // payroll to print, so a book with none keeps the sheet's shipped default.
    [`Payslips.xlsx!${PAYSLIP_PRINT_SHEET}`]: scenario.payroll
      ? buildPayslipsPrintPage(PAYSLIP_PRINT_PERIOD, scenario.payroll, paidOn)
      : {
          [PAYSLIP_PRINT_CELLS.tab]: PAYSLIP_PRINT_DEFAULT_TAB,
          [PAYSLIP_PRINT_CELLS.blockRow]: PAYSLIP_PRINT_DEFAULT_BLOCK_ROW,
          [PAYSLIP_PRINT_CELLS.heading]: PAYSLIP_PRINT_DEFAULT_HEADING,
          [PAYSLIP_PRINT_CELLS.periodNumber]: PAYSLIP_PRINT_DEFAULT_PERIOD,
        },
    ...bankMonthTabs("Bank.xlsx", bank),
    ...bankMonthTabs("Cash.xlsx", cash),
    "Sales.xlsx!OpeningDebtors": { G1: ledgerTotal(scenario.opening_debtors), H2: rate * 100 },
    // H4 quotes Mar!H4, the flat-rate marker, which reads nil off the scheme.
    "Sales.xlsx!ClosingDebtors": { G1: ledgerTotal(scenario.closing_debtors), H2: rate * 100, H4: flatRateMarkers.at(-1) },
    "Purchases.xlsx!OpeningCreditors": { G1: ledgerTotal(scenario.opening_creditors), H2: purchasesRatePercents[0] },
    "Purchases.xlsx!ClosingCreditors": { G1: ledgerTotal(scenario.closing_creditors), H2: purchasesRatePercents.at(-1) },
  };

  const rostered = rosteredEmployees(scenario, startYear, monthOffset);
  for (const monthIndex of PAYSLIPS_DIRECTLY_READ_MONTH_INDEXES) {
    const tab = MONTH_SHEETS[MONTH_KEYS[monthIndex]];
    results[`Payslips.xlsx!${tab}`] = buildPayslipsMonthTab(monthIndex, scenario.payroll?.[MONTH_KEYS[monthIndex]] || [], paidOn, rostered);
  }

  // Every month tab carries its own whole-month totals on row 1, which is
  // what the PAYE schedule row for that month reads it through.
  payroll.forEach((month, index) => {
    const key = `Payslips.xlsx!${MONTH_SHEETS[MONTH_KEYS[index]]}`;
    if (!results[key]) results[key] = {};
    results[key][PAYE_SCHEDULE_MONTH_TAB_CELLS.employerNI] = month.employerNI;
    results[key][PAYE_SCHEDULE_MONTH_TAB_CELLS.employeeNI] = month.employeeNI;
    results[key][PAYE_SCHEDULE_MONTH_TAB_CELLS.incomeTax] = month.incomeTax;
    results[key][PAYE_SCHEDULE_MONTH_TAB_CELLS.studentLoan] = month.studentLoan;
    results[key].M1 = month.grossPay;
    results[key].G1 = month.recovered;
    results[key].Q1 = month.otherDeductions;
  });

  let cisSufferedToDate = 0;
  const salesFixedAssetsToDate = runningTotals(salesMonths, "fs");
  const purchasesFixedAssetsToDate = runningTotals(purchasesMonths, "fa");
  MONTH_KEYS.forEach((month, index) => {
    const tab = MONTH_SHEETS[month];
    const sales = salesMonths[index];
    const purchases = purchasesMonths[index];
    // W1 is the month's own CIS suffered and X1 the year to date: April's X1
    // is its W1 and every later tab adds the month before it, so the March X1
    // is the figure both returns take off the tax bill.
    cisSufferedToDate += sales.cis;
    results[`Sales.xlsx!${tab}`] = {
      G1: sales.gross,
      H1: sales.vat,
      I1: sales.net,
      H2: rate * 100,
      W1: sales.cis,
      X1: cisSufferedToDate,
      D1: monthMiles(scenario.sales?.[month]),
      V2: salesFixedAssetsToDate[index],
      ...analysisTotals(sales, SALES_ANALYSIS_COLUMNS),
    };
    // H4, the flat-rate marker, is the book's flat rate on the April tab (blank
    // off the scheme) and every later tab quotes the one before it, until a
    // tab where the percentage changes.
    if (index > 0 || flatRateMarker > 0) results[`Sales.xlsx!${tab}`].H4 = flatRateMarkers[index];
    results[`Purchases.xlsx!${tab}`] = {
      G1: purchases.gross,
      H1: purchases.vat,
      I1: purchases.net,
      J1: purchases.vatBearingNet,
      H2: purchasesRatePercents[index],
      AD1: purchases.cis,
      C2: mileage[index].miles,
      G2: mileage[index].claim,
      A2: mileage[index].claimToDate,
      AB2: purchasesFixedAssetsToDate[index],
      // The month's own check total. Every analysed column is accounted for, so
      // the sheet balances whatever the CIS column carries beside it.
      A1: purchases.gross - purchases.vat - sheetSum(Object.values(purchases.byCode)),
      ...analysisTotals(purchases, PURCHASES_ANALYSIS_COLUMNS),
    };
  });

  const vatinterfaceCells = {};
  for (let row = VATINTERFACE_FIRST_ROW; row <= VATINTERFACE_LAST_ROW; row++) {
    for (const [column, value] of Object.entries(vatinterface[row])) vatinterfaceCells[`${column}${row}`] = value;
  }
  results["Vat.xlsx!Vatinterface"] = vatinterfaceCells;
  returnPeriodEnds.forEach((periodEnd, index) => {
    results[`Vat.xlsx!VATQtr${index + 1}`] = vatReturnBoxes(vatinterface, periodEnd);
  });

  if (attribution) {
    attributeSeResults(attribution, {
      results,
      scenario,
      mileage,
      salesEntries,
      purchasesEntries,
      bankEntries,
      cashEntries,
      scheduleEntries,
      vatinterface,
      returnPeriodEnds,
      rate,
    });
  }

  return results;
}

/**
 * The cells the reconciliation reads, and for a partnership or an LLP book
 * the sheets partnership.js adds.
 * @param {Object} book
 * @param {Array} lines
 * @param {Object} taxData
 * @param {Object} [scenario]
 * @param {Object} [attribution] - filled in place with the entryNumbers behind each cell (entry-attribution.js)
 * @returns {Object} { "SheetName": { "CellRef": value } }
 */
export function calculateSeResults(book, lines, taxData, scenario = {}, attribution) {
  const cells = calculateSeCells(book, lines, taxData, scenario, attribution);
  return { ...withinReadScope(cells), ...partnershipSheets(book, lines, cells) };
}

// The report scores one value per cell the reconciliation reads, so a cell
// computed on the way to another one is working, not a reading. Handing back
// only the read scope keeps the two engines' documents the same shape.
function withinReadScope(results) {
  const scope = { ...standardReads() };
  for (const [file, sheets] of Object.entries(multiFileOptions().additionalReads)) {
    for (const [sheet, cells] of Object.entries(sheets)) scope[`${file}!${sheet}`] = cells;
  }
  const scoped = {};
  for (const [sheet, cells] of Object.entries(scope)) {
    const computed = results[sheet];
    if (!computed) continue;
    scoped[sheet] = {};
    for (const cell of cells) if (computed[cell] !== undefined) scoped[sheet][cell] = computed[cell];
  }
  return scoped;
}

// ── Attribution ────────────────────────────────────────────────────────────

// The entries behind each cell calculateSeCells() writes, cell for cell beside
// the arithmetic above: a journal, bank or payroll cell takes the transactions
// it folds, and a derived cell the union of the cells it is computed from. A
// figure the book states outside its lines (a tax rate, a basis period
// figure, a disallowable percentage, a stock count, an asset already owned, a
// Structures and Buildings Allowance claim) has none.
function attributeSeResults(attribution, context) {
  const { results, scenario, mileage, salesEntries, purchasesEntries, bankEntries, cashEntries, scheduleEntries } = context;
  const { vatinterface, returnPeriodEnds, rate } = context;
  const a = attributionWriter(attribution);
  const none = () => new Set();

  for (const [sheet, cells] of Object.entries(results)) for (const cell of Object.keys(cells)) a.set(sheet, cell);

  // ── The folds ──
  // A month's business miles price the claim to date, so every claim cell
  // reads every mileage transaction up to its month.
  const mileageTransactions = MONTH_KEYS.map((month) =>
    [...(scenario.sales?.[month] || []), ...(scenario.purchases?.[month] || [])].filter((tx) => typeof tx.mileage === "number"),
  );
  const milesToDate = MONTH_KEYS.map((_, index) => entriesOf(mileageTransactions.slice(0, index + 1).flat()));
  const claimEntries = MONTH_KEYS.map((_, index) => (mileage[index].claim ? milesToDate[index] : none()));
  purchasesEntries.forEach((month, index) => {
    month.gross = unionOf(month.gross, claimEntries[index]);
    if (mileage[index].claim) month.byCode.v = unionOf(month.byCode.v, claimEntries[index]);
  });
  const salesCode = (index, code) => salesEntries[index].byCode[code] ?? none();
  const purchasesCode = (index, code) => purchasesEntries[index].byCode[code] ?? none();
  const bankPaymentEntries = (book, index, code) => book[index].paymentsByCode[code] ?? none();
  const bankReceiptEntries = (book, index, code) => book[index].receiptsByCode[code] ?? none();
  const payroll = MONTH_KEYS.map((month) => entriesOf(scenario.payroll?.[month]));
  const studentLoans = MONTH_KEYS.map((month) => entriesOf((scenario.payroll?.[month] || []).filter((entry) => entry.studentLoan)));
  const schedule = scheduleEntries;
  const contractorDeductions = unionOf(...salesEntries.map((month) => month.cis));

  // ── Wagesinterface ──
  payroll.forEach((entries, index) => {
    for (const column of ["C", "D", "E", "G", "H", "J"]) a.set("Wagesinterface", `${column}${WAGES_MONTH_ROWS[index]}`, entries);
    a.set("Wagesinterface", `F${WAGES_MONTH_ROWS[index]}`, studentLoans[index]);
  });

  // ── Profit and loss account ──
  const PL = "Profit & Loss Account";
  const disposalLoss = unionOf(schedule.totals.V, schedule.totals.W, schedule.totals.X);
  const cellsOf = (col, rows) => a.cells(PL, ...rows.map((row) => `${col}${row}`));
  MONTH_COLS.forEach((col, index) => {
    a.set(PL, `${col}5`, salesCode(index, "a"));
    a.set(PL, `${col}6`, salesCode(index, "b"));
    a.set(PL, `${col}7`, salesCode(index, "c"));
    a.set(PL, `${col}8`, salesCode(index, "d"));
    a.set(PL, `${col}9`, cellsOf(col, [5, 6, 7, 8]));
    a.set(PL, `${col}11`, salesCode(index, "g"));
    a.set(PL, `${col}14`, purchasesCode(index, "s"));
    a.set(PL, `${col}15`, purchasesCode(index, "c"));
    a.set(PL, `${col}16`, purchasesCode(index, "o"));
    a.set(PL, `${col}17`, cellsOf(col, [14, 15, 16]));
    a.set(PL, `${col}19`, cellsOf(col, [9, 11, 17]));
    a.set(PL, `${col}21`, purchasesCode(index, "w"), payroll[index]);
    a.set(PL, `${col}22`, purchasesCode(index, "p"));
    a.set(PL, `${col}23`, purchasesCode(index, "m"));
    a.set(PL, `${col}24`, purchasesCode(index, "g"));
    a.set(PL, `${col}25`, purchasesCode(index, "v"));
    a.set(PL, `${col}26`, purchasesCode(index, "h"));
    a.set(PL, `${col}27`, purchasesCode(index, "a"), purchasesCode(index, "e"));
    a.set(PL, `${col}28`, purchasesCode(index, "l"));
    a.set(PL, `${col}29`, salesCode(index, "o"));
    a.set(PL, `${col}30`, bankPaymentEntries(bankEntries, index, "J"));
    a.set(PL, `${col}31`, bankPaymentEntries(cashEntries, index, "J"), bankPaymentEntries(bankEntries, index, "B"));
    a.set(PL, `${col}32`, purchasesCode(index, "y"));
    a.set(PL, `${col}33`, disposalLoss);
    a.set(PL, `${col}34`, schedule.totals.I);
    a.set(PL, `${col}35`, cellsOf(col, [21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34]));
    a.set(PL, `${col}37`, cellsOf(col, [19, 35]));
    a.set(PL, `${col}38`, bankReceiptEntries(bankEntries, index, "K"));
    a.set(PL, `${col}39`, cellsOf(col, [37, 38]));
    a.set(PL, `${col}49`, purchasesCode(index, "e"));
  });
  const yearTotal = (row) => a.cells(PL, ...MONTH_COLS.map((col) => `${col}${row}`));
  for (const row of [5, 6, 7, 8, 11, 14, 15, 16, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 38, 49]) {
    a.set(PL, `B${row}`, yearTotal(row));
  }
  a.set(PL, "B9", cellsOf("B", [5, 6, 7, 8]));
  a.set(PL, "B17", cellsOf("B", [14, 15, 16]));
  a.set(PL, "B19", cellsOf("B", [9, 11, 17]));
  a.set(PL, "B35", cellsOf("B", [21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34]));
  a.set(PL, "B37", cellsOf("B", [19, 35]));
  a.set(PL, "B39", cellsOf("B", [37, 38]));
  const B = (row) => a.get(PL, `B${row}`);

  // ── VitalTax ──
  const VT = "VitalTax";
  const QUARTERS = ["C", "D", "E", "F"];
  const quarterOf = (rows, quarter) =>
    unionOf(...rows.flatMap((row) => MONTH_COLS.slice(quarter * 3, quarter * 3 + 3).map((col) => a.get(PL, `${col}${row}`))));
  const yearOf = (row) => a.cells(VT, ...QUARTERS.map((col) => `${col}${row}`));
  QUARTERS.forEach((col, quarter) => {
    a.set(VT, `${col}5`, quarterOf([5, 6, 7], quarter));
    a.set(VT, `${col}7`, quarterOf([14, 16], quarter));
  });
  a.set(VT, "G5", yearOf(5));
  a.set(VT, "G7", yearOf(7));
  const ALLOWABLE_PL_ROWS = { 12: [21], 13: [22], 14: [23], 15: [24], 16: [31], 17: [25, 26], 18: [27], 19: [28], 20: [29] };
  Object.assign(ALLOWABLE_PL_ROWS, { 21: [30], 22: [32], 24: [15], 25: [49], 26: [33, 34] });
  for (const [row, plRows] of Object.entries(ALLOWABLE_PL_ROWS)) {
    QUARTERS.forEach((col, quarter) => a.set(VT, `${col}${row}`, quarterOf(plRows, quarter)));
    a.set(VT, `G${row}`, yearOf(row));
  }
  const DISALLOWABLE_ALLOWABLE_ROWS = {
    36: 7,
    37: 24,
    38: 12,
    39: 17,
    40: 13,
    41: 14,
    42: 15,
    43: 18,
    45: 21,
    46: 16,
    47: 20,
    48: 19,
    50: 22,
  };
  for (const [row, allowableRow] of Object.entries(DISALLOWABLE_ALLOWABLE_ROWS)) {
    for (const col of QUARTERS) a.set(VT, `${col}${row}`, a.get(VT, `${col}${allowableRow}`));
    a.set(VT, `G${row}`, yearOf(row));
  }
  for (const col of QUARTERS) a.set(VT, `${col}44`, a.get(VT, `${col}25`));
  a.set(VT, "G44", yearOf(44));
  QUARTERS.forEach((col, quarter) => a.set(VT, `${col}49`, quarterOf([34], quarter)));
  a.set(VT, "G49", yearOf(49));
  const ROW29_ROWS = [7, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 24, 26];
  for (const col of [...QUARTERS, "G"]) a.set(VT, `${col}29`, a.cells(VT, ...ROW29_ROWS.map((row) => `${col}${row}`)));
  const disallowable = {
    O66: a.get(VT, "G36"),
    O70: a.get(VT, "G37"),
    O74: a.get(VT, "G38"),
    O78: a.get(VT, "G39"),
    O82: a.get(VT, "G40"),
    O86: a.get(VT, "G41"),
    O90: a.get(VT, "G42"),
    O94: a.cells(VT, "G43", "G44"),
    O98: a.get(VT, "G45"),
    O102: a.get(VT, "G46"),
    O106: a.get(VT, "G47"),
    O110: a.get(VT, "G48"),
    O118: a.get(VT, "G50"),
  };
  const boxes32to45 = unionOf(...Object.values(disallowable), B(34));

  // ── Fixed assets ──
  const SCHEDULE = "Fixedassets.xlsx!Schedule";
  a.set(SCHEDULE, "E57", schedule.existing.E);
  a.set(SCHEDULE, "E110", schedule.additions.E);
  for (const column of SCHEDULE_TOTAL_COLUMNS) a.set(SCHEDULE, `${column}1`, schedule.totals[column]);
  const journalCode = (journal, code) =>
    entriesOf(Object.values(journal || {}).flatMap((transactions) => transactions.filter((tx) => tx.code === code)));
  const FAR = "Fixedassets.xlsx!FAreconciliation";
  a.set(FAR, "E11", schedule.additions.E);
  a.set(FAR, "E13", journalCode(scenario.purchases, "fa"));
  a.set(FAR, "K11", schedule.totals.V);
  a.set(FAR, "K13", journalCode(scenario.sales, "fs"));
  a.set(FAR, "E15", a.cells(FAR, "E13", "E11"));
  a.set(FAR, "K15", a.cells(FAR, "K13", "K11"));

  // ── Payslips ──
  payroll.forEach((entries, index) => {
    for (const column of ["D", "E", "I"]) a.set("Payslips.xlsx!Payment", `${column}${WAGES_MONTH_ROWS[index]}`, entries);
  });
  const printedEntries = (scenario.payroll?.[MONTH_KEYS[PAYSLIP_PRINT_PERIOD - 1]] || []).slice(0, 1);
  if (printedEntries.length > 0) {
    const PRINT = `Payslips.xlsx!${PAYSLIP_PRINT_SHEET}`;
    a.set(PRINT, PAYSLIP_PRINT_CELLS.periodEnd, printedEntries);
    for (const cell of Object.keys(PAYSLIP_PRINT_PERIOD_CELLS)) a.set(PRINT, cell, printedEntries);
    const toDate = MONTH_KEYS.slice(0, PAYSLIP_PRINT_PERIOD).flatMap((key) => (scenario.payroll?.[key] || []).slice(0, 1));
    for (const cell of Object.keys(PAYSLIP_PRINT_TO_DATE_CELLS)) a.set(PRINT, cell, toDate);
    a.set(PRINT, "M18", printedEntries);
  }
  for (const monthIndex of PAYSLIPS_DIRECTLY_READ_MONTH_INDEXES) {
    const key = `Payslips.xlsx!${MONTH_SHEETS[MONTH_KEYS[monthIndex]]}`;
    const entries = scenario.payroll?.[MONTH_KEYS[monthIndex]] || [];
    payslipsMonthEntryRows(monthIndex).forEach((row, index) => {
      if (!entries[index]) return;
      for (const column of Object.values(PAYSLIPS_ENTRY_COLUMNS)) a.set(key, `${column}${row}`, [entries[index]]);
    });
    if (entries.length > 0) a.set(key, payslipsWagesPaidCell(monthIndex), [entries[0]]);
  }
  payroll.forEach((entries, index) => {
    const key = `Payslips.xlsx!${MONTH_SHEETS[MONTH_KEYS[index]]}`;
    for (const field of ["employerNI", "employeeNI", "incomeTax"]) a.set(key, PAYE_SCHEDULE_MONTH_TAB_CELLS[field], entries);
    a.set(key, PAYE_SCHEDULE_MONTH_TAB_CELLS.studentLoan, studentLoans[index]);
    a.set(key, "M1", entries);
  });

  // ── Bank and cash ──
  for (const [fileName, book] of [
    ["Bank.xlsx", bankEntries],
    ["Cash.xlsx", cashEntries],
  ]) {
    const layout = BANK_LAYOUTS[fileName];
    let carried = none();
    book.forEach((month, index) => {
      const key = `${fileName}!${MONTH_SHEETS[MONTH_KEYS[index]]}`;
      const opening = month.openingWritten === null ? carried : month.openingWritten;
      const closing = unionOf(opening, month.receipts, month.payments);
      carried = closing;
      a.set(key, "A1", opening);
      a.set(key, "A2", closing);
      for (const [code, column] of Object.entries(layout.receiptColumns)) a.set(key, `${column}1`, month.receiptsByCode[code]);
      for (const [code, column] of Object.entries(layout.paymentColumns)) a.set(key, `${column}1`, month.paymentsByCode[code]);
    });
  }

  // ── Journal month tabs ──
  let cisToDate = none();
  let salesFixedAssetsToDate = none();
  let purchasesFixedAssetsToDate = none();
  MONTH_KEYS.forEach((month, index) => {
    const tab = MONTH_SHEETS[month];
    const sales = salesEntries[index];
    const purchases = purchasesEntries[index];
    cisToDate = unionOf(cisToDate, sales.cis);
    salesFixedAssetsToDate = unionOf(salesFixedAssetsToDate, sales.byCode.fs);
    purchasesFixedAssetsToDate = unionOf(purchasesFixedAssetsToDate, purchases.byCode.fa);
    const SALES = `Sales.xlsx!${tab}`;
    for (const cell of ["G1", "H1", "I1"]) a.set(SALES, cell, sales.gross);
    a.set(SALES, "W1", sales.cis);
    a.set(SALES, "X1", cisToDate);
    a.set(
      SALES,
      "D1",
      (scenario.sales?.[month] || []).filter((tx) => typeof tx.mileage === "number"),
    );
    a.set(SALES, "V2", salesFixedAssetsToDate);
    for (const [code, column] of Object.entries(SALES_ANALYSIS_COLUMNS)) a.set(SALES, `${column}1`, sales.byCode[code]);
    const PURCHASES = `Purchases.xlsx!${tab}`;
    for (const cell of ["G1", "H1", "I1"]) a.set(PURCHASES, cell, purchases.gross);
    a.set(PURCHASES, "J1", purchases.vatBearing);
    a.set(PURCHASES, "AD1", purchases.cis);
    a.set(PURCHASES, "C2", milesToDate[index]);
    a.set(PURCHASES, "G2", claimEntries[index]);
    a.set(PURCHASES, "A2", milesToDate[index]);
    a.set(PURCHASES, "AB2", purchasesFixedAssetsToDate);
    a.set(PURCHASES, "A1", purchases.gross, ...Object.values(purchases.byCode));
    for (const [code, column] of Object.entries(PURCHASES_ANALYSIS_COLUMNS)) a.set(PURCHASES, `${column}1`, purchases.byCode[code]);
  });

  // ── VAT ──
  const VI = "Vat.xlsx!Vatinterface";
  const periodByRow = Object.fromEntries(Object.entries(STRADDLING_PERIOD_ROWS).map(([period, row]) => [row, period]));
  const straddling = (journal, period) => entriesOf((journal || []).filter((entry) => entry.period === period));
  for (let row = VATINTERFACE_FIRST_ROW; row <= VATINTERFACE_LAST_ROW; row++) {
    const period = periodByRow[row];
    const monthIndex = row - VATINTERFACE_FIRST_MONTH_ROW;
    const sales = period ? straddling(scenario.vat_straddling_sales, period) : salesEntries[monthIndex]?.gross;
    const purchases = period ? straddling(scenario.vat_straddling_purchases, period) : purchasesEntries[monthIndex]?.gross;
    for (const column of ["D", "F"]) a.set(VI, `${column}${row}`, sales);
    for (const column of ["H", "J"]) a.set(VI, `${column}${row}`, purchases);
    const vatBearing = period
      ? straddling(
          (scenario.vat_straddling_purchases || []).filter((entry) => splitVat(entry.amount, transactionVatRate(entry, rate)).vat !== 0),
          period,
        )
      : purchasesEntries[monthIndex]?.vatBearing;
    a.set(VI, `N${row}`, vatBearing);
  }
  for (let row = VATINTERFACE_FIRST_MONTH_ROW; row <= VATINTERFACE_LAST_ROW; row++) {
    for (const [column, from] of Object.entries({ E: "D", G: "F", I: "H", K: "J", O: "N" })) {
      a.set(VI, `${column}${row}`, a.cells(VI, `${from}${row - 2}`, `${from}${row - 1}`, `${from}${row}`));
    }
  }
  returnPeriodEnds.forEach((periodEnd, index) => {
    const QTR = `Vat.xlsx!VATQtr${index + 1}`;
    const row = vatinterfaceRowFor(vatinterface, periodEnd);
    if (row === null) return;
    a.set(QTR, "G9", a.get(VI, `G${row}`));
    a.set(QTR, "G13", a.get(VI, `G${row}`));
    a.set(QTR, "G15", a.get(VI, `K${row}`));
    a.set(QTR, "G17", a.cells(VI, `G${row}`, `K${row}`));
    a.set(QTR, "G21", a.get(VI, `E${row}`), (vatinterface[row].M || 0) > 0 ? a.get(VI, `G${row}`) : none());
    a.set(QTR, "G23", a.get(VI, `${(vatinterface[row].M || 0) > 0 ? "O" : "I"}${row}`));
  });

  // ── Self assessment, short return ──
  const S = "SE Short";
  const short = (cell, ...sources) => a.set(S, cell, ...sources);
  short("D38", B(9));
  short("O38", B(38));
  short("A33", a.get(S, "D38"));
  short("D46", B(17), disallowable.O66, disallowable.O70);
  short("O46", B(28), disallowable.O110);
  short("D51", B(25), B(26), disallowable.O78);
  short("O51", B(30), B(31), disallowable.O98, disallowable.O102);
  short("D55", B(21), disallowable.O74);
  short("O55", B(24), disallowable.O90);
  short("D60", B(22), disallowable.O82);
  short("O60", B(27), B(29), B(32), B(33), disallowable.O94, disallowable.O106, disallowable.O118);
  short("D64", B(23), disallowable.O86);
  short("O64", B(17), B(35), boxes32to45);
  short("D71", a.cells(S, "D38", "O38", "O64"));
  short("O71", a.get(S, "D71"));
  short("D80", schedule.totals.Q);
  short("O80", schedule.totals.R, schedule.totals.Y, schedule.totals.AC);
  const smallPools = unionOf(...["R", "AC", "AE", "AF", "AH", "AI"].map((column) => schedule.totals[column]));
  short("D85", smallPools);
  short("O85", schedule.totals.Z);
  short("D99", a.cells(S, "D71", "O85", "D94", "O71", "D80", "D85", "O80"));
  short("O99", B(11));
  short("O106", a.get(S, "D99"));
  short("O94", a.cells(S, "O106", "D99"));
  short("D106", a.cells(S, "D99", "O99", "O94"));
  short("D124", a.cells(S, "O94", "O106"));
  short("O124", contractorDeductions);

  // ── Self assessment, full return ──
  const F = "SE Full";
  const full = (cell, ...sources) => a.set(F, cell, ...sources);
  full("D55", B(9));
  full("O55", B(38));
  full("D66", B(14), B(16));
  full("D70", B(15));
  full("D74", B(21));
  full("D78", B(25), B(26));
  full("D82", B(22));
  full("D86", B(23));
  full("D90", B(24));
  full("D94", B(27));
  full("D98", B(30));
  full("D102", B(31));
  full("D106", B(29));
  full("D110", B(28));
  full("D114", B(33), B(34));
  full("D118", B(32));
  full("D122", B(17), B(35));
  full("O114", B(34));
  for (const [cell, entries] of Object.entries(disallowable)) full(cell, entries);
  full("O122", boxes32to45, a.get(F, "O114"));
  full("D129", a.cells(F, "D55", "O55", "D122"));
  full("O129", a.get(F, "D129"));
  full("D139", schedule.totals.Q);
  full("D147", schedule.totals.AC);
  full("D144", schedule.totals.R);
  full("O144", smallPools);
  full("O149", schedule.totals.Y);
  full("O154", a.cells(F, "D139", "D144", "D147", "D150", "D152", "D156", "D160", "O139", "O144", "O149"));
  full("O160", schedule.totals.Z);
  full("O169", a.cells(F, "O154", "D179"));
  full("D174", a.cells(F, "O122", "O160", "D169"));
  full("O174", a.cells(F, "D129", "D174", "O169", "O129"));
  full("O179", a.cells(F, "D129", "D174", "O169", "O129"));
  full("D197", a.cells(F, "O174", "O179"));
  full("O194", a.cells(F, "O174", "O179", "D197", "D210"));
  full("O204", B(11));
  full("O199", a.cells(F, "O194"));
  full("O210", a.cells(F, "O194", "O199", "O204"));
  full("D219", a.cells(F, "O174", "O179", "D197"));
  full("O224", a.cells(F, "D219", "O199"));
  full("D231", contractorDeductions);

  // ── Income tax ──
  const IT = "Income Tax";
  const taxable = a.get(F, "O210");
  for (const cell of ["E5", "E6", "E7", "E8", "E9", "E10", "E11"]) a.set(IT, cell, taxable);
  a.set(IT, "E12", contractorDeductions);
  for (const cell of ["E14", "E15", "E16"]) a.set(IT, cell, taxable, a.get(F, "D201"));
  a.set(IT, "E18", a.cells(IT, "E11", "E12", "E14", "E15", "E16"));

  // ── Profit forecast ──
  const PF = "Profit Forecast";
  const projected = (row) => unionOf(B(row), B(9));
  a.set(PF, "C21", B(9));
  a.set(PF, "C22", projected(9));
  a.set(PF, "C24", B(11));
  a.set(PF, "C26", projected(17));
  a.set(PF, "C28", a.cells(PF, "C22", "C24", "C26"));
  a.set(PF, "C30", projected(35));
  a.set(PF, "C32", a.cells(PF, "C28", "C30"));
  a.set(PF, "C33", B(38));
  a.set(PF, "C34", a.cells(PF, "C32", "C33"));
  a.set(PF, "C37", B(33), B(34));
  a.set(PF, "C38", ...["Q", "R", "AC", "Y", "Z"].map((column) => schedule.totals[column]));
  a.set(PF, "C39", a.cells(PF, "C34", "C37", "C38"));
  for (const cell of ["C40", "C41", "C42", "C43", "C44", "C45", "C46"]) a.set(PF, cell, a.get(PF, "C39"));

  // ── The sample invoice ──
  const INVOICE = "Salesinvoice.xlsx!Invoice Template";
  const firstInvoiceSale = Object.values(scenario.sales || {}).flat()[0];
  if (firstInvoiceSale && results[INVOICE].L38 === 1) {
    for (const cell of ["J38", "P38", "V38", "P58", "P62", "P64"]) a.set(INVOICE, cell, [firstInvoiceSale]);
  }
}
