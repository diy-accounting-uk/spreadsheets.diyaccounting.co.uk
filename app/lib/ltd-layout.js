// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// ltd-layout.js — where the Limited Company package keeps things: which file
// each bank account is kept in, which columns a bank month tab analyses, and
// which columns the opening balance sheet splits fixed assets across.
//
// The writer (app/products/ltd.js) and the calculation engine
// (app/lib/calculators/ltd.js) both need this layout, and the engine runs in
// the browser bundle, so the layout cannot live in the writer: that module
// reaches the filesystem through spreadsheet-runner.js and xlsx-exporter.js.
// Nothing here touches the filesystem.

import { accountOfLongCode } from "./account-codes.js";

const company = (longCode) => accountOfLongCode("ltd", longCode);

// The twelve month tab names in the order a package prints them, starting
// from the month after year end (yearEndMonth 1-indexed, Jan=1). A March
// year end (3) gives Apr..Mar, the template's own order; an October year end
// (10) gives Nov..Oct, the order examples/ltd-latest and every non-March
// packages/ directory ships tabs in. app/lib/generator.js's own
// getMonthTabSequence computes the same sequence for the writer that renames
// the tabs; this copy serves readers (the anchor table) that never touch a
// file on disk.
const MONTH_TAB_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function monthTabOrder(yearEndMonth) {
  return Array.from({ length: 12 }, (_, i) => MONTH_TAB_NAMES[(yearEndMonth + i) % 12]);
}

const BANK_ACCOUNT_FILES = {
  [company("current-account")]: "Currentaccount.xlsx",
  [company("savings-account")]: "Savingaccount.xlsx",
  [company("cash-account")]: "Cashaccount.xlsx",
  [company("credit-card-account")]: "Creditcardaccount.xlsx",
};

// Transfer code letter each bank workbook stands for. A workbook analyses
// transfers under the other three letters; it never transfers to itself.
const BANK_TRANSFER_CODES = {
  "Currentaccount.xlsx": "BB",
  "Savingaccount.xlsx": "BS",
  "Cashaccount.xlsx": "BC",
  "Creditcardaccount.xlsx": "BD",
};

// A "BC"-coded bank line is the account's opening balance only on the
// period's first day, which the workbook takes in A1 rather than as a
// statement line; a "BC"-coded line any other day is an ordinary transfer
// to or from the Cash account, the same as any other code (see
// BANK_TRANSFER_CODES). Shared by the writer (app/products/ltd.js) and the
// calculation engine (app/lib/calculators/ltd.js) -- the two places that
// read a "BC" line's own date to tell the two apart -- so the rule is one
// predicate, not a copy that can drift from app/lib/book-checks/ltd.js's
// own isOpeningBankBalance.
export function isLtdOpeningBankLine(code, date, periodStart) {
  return code === "BC" && date.getTime() === periodStart.getTime();
}

/**
 * Whether a bank line of a book is that account's opening balance line, by
 * the same test against the first day of the twelve month tabs the
 * calculation engine runs (the month eleven months before the year end's).
 * @param {Object} book - its documentInfo.periodCoveredEnd sets the month tabs
 * @param {Object} line - a bank line
 * @returns {boolean}
 */
export function isLtdBookOpeningBankLine(book, line) {
  if (line.sourceJournalID !== "bank") return false;
  const day = (value) => (value instanceof Date ? value.toISOString() : String(value ?? "")).slice(0, 10);
  const end = new Date(`${day(book?.documentInfo?.periodCoveredEnd)}T00:00:00Z`);
  const periodStart = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - 11, 1));
  return isLtdOpeningBankLine(line["diya-gl:bankCode"], new Date(`${day(line.postingDate)}T00:00:00Z`), periodStart);
}

// The order the four transfer codes take across row 5 of every bank month
// tab, which is not the order BANK_TRANSFER_CODES declares them in. A book
// keeps this order with its own code dropped out.
const BANK_TRANSFER_COLUMN_ORDER = ["BB", "BS", "BD", "BC"];

export function nextColumn(column) {
  const letters = column.split("");
  let index = letters.length - 1;
  while (index >= 0) {
    if (letters[index] !== "Z") {
      letters[index] = String.fromCharCode(letters[index].charCodeAt(0) + 1);
      return letters.join("");
    }
    letters[index] = "A";
    index -= 1;
  }
  return `A${letters.join("")}`;
}

// The analysis columns a block runs across, one per code, starting at the
// column after the block's amount column.
function analysisColumns(amountColumn, codes) {
  let column = amountColumn;
  return codes.map((code) => {
    column = nextColumn(column);
    return [code, column];
  });
}

// Column layout of the receipts and payments blocks in each bank workbook's
// month tabs, and the code letters each block has an analysis column for.
// Cashaccount analyses fewer receipt codes than the three statement books,
// which shifts its payments block four columns to the left.
//
// reference and comment are two columns every one of the four workbooks
// keeps beside its receipts and payments that the writer never used to fill.
// reference is the invoice number column -- "Sales Invoice" on receipts (C),
// "Enter Purchase Invoice No." on payments. comment is the column beside it
// -- "Deposit Bank Reference" on receipts (D), "Cheque number Direct Debit"
// on Cashaccount's and the statement books' payments -- which the sheet
// keeps for the payer's own reference rather than a description, but is a
// real, otherwise-empty cell all the same, so a line's own free-text comment
// goes there.
//
// receiptCodes and paymentCodes are the codes a block analyses; receiptColumns
// and paymentColumns pair each with the column row 1 totals it in.
function bankLayout(fileName) {
  const transfers = BANK_TRANSFER_COLUMN_ORDER.filter((code) => code !== BANK_TRANSFER_CODES[fileName]);
  const cash = fileName === "Cashaccount.xlsx";
  const receipt = { date: "A", source: "B", reference: "C", comment: "D", code: "E", amount: "F" };
  const payment = cash
    ? { date: "P", source: "Q", reference: "R", comment: "S", code: "T", amount: "U" }
    : { date: "S", source: "T", reference: "U", comment: "V", code: "W", amount: "X" };
  const receiptCodes = cash
    ? [...transfers, "DR", "K", "LDR", "LCR", "DL"]
    : [...transfers, "DR", "K", "LDR", "LCR", "RV", "RC", "DL", "X"];
  const paymentCodes = cash
    ? [...transfers, "CR", "W", "B", "J", "LDR", "LCR", "RP", "RV", "RC", "RT", "DV", "DL", "PN"]
    : [...transfers, "CR", "W", "B", "J", "LDR", "LCR", "RP", "RV", "RC", "RT", "DV", "DL", "X", "PN"];
  return {
    receipt,
    payment,
    transfers,
    receiptCodes,
    paymentCodes,
    receiptColumns: analysisColumns(receipt.amount, receiptCodes),
    paymentColumns: analysisColumns(payment.amount, paymentCodes),
  };
}

const BANK_LAYOUTS = Object.fromEntries(Object.values(BANK_ACCOUNT_FILES).map((fileName) => [fileName, bankLayout(fileName)]));

// A refund runs the opposite way to the code's own trade: a payment coded DR
// refunds a customer, a receipt coded CR is a refund from a supplier. All
// four workbooks analyse DR on receipts only and CR on payments only, so a
// refund lands in the opposite block under its own code with its amount
// negated. A negative DR receipt debits trade debtors and credits the bank,
// the same double entry as the refund itself.
const REFUND_CODES = new Set(["DR", "CR"]);

/**
 * Where a bank entry lands in its workbook's month tab.
 * @param {string} fileName - one of BANK_ACCOUNT_FILES' workbooks
 * @param {boolean} isReceipt - money in (debitCreditCode "D", direction "in")
 * @param {string} code - the entry's bank code letter
 * @param {number} amount - the entry's own amount, positive
 * @returns {{receipt: boolean, amount: number, analysed: boolean}} the block
 *   it lands in, the signed amount it lands with, and whether that block has
 *   a column for its code
 */
export function ltdBankPlacement(fileName, isReceipt, code, amount) {
  const layout = BANK_LAYOUTS[fileName];
  const own = isReceipt ? layout.receiptCodes : layout.paymentCodes;
  const opposite = isReceipt ? layout.paymentCodes : layout.receiptCodes;
  if (!own.includes(code) && REFUND_CODES.has(code) && opposite.includes(code)) {
    return { receipt: !isReceipt, amount: -amount, analysed: true };
  }
  return { receipt: isReceipt, amount, analysed: own.includes(code) };
}

/**
 * The entry a workbook row stands for: the inverse of ltdBankPlacement. A
 * negative DR receipt or CR payment row reads back as the refund it records.
 * @param {boolean} inReceiptBlock - the row sits in the receipts block
 * @param {string} code - the row's bank code letter
 * @param {number} amount - the row's amount as the sheet holds it
 * @returns {{debitCreditCode: string, amount: number}}
 */
export function ltdBankEntryOfRow(inReceiptBlock, code, amount) {
  if (amount < 0 && ((inReceiptBlock && code === "DR") || (!inReceiptBlock && code === "CR"))) {
    return { debitCreditCode: inReceiptBlock ? "C" : "D", amount: -amount };
  }
  return { debitCreditCode: inReceiptBlock ? "D" : "C", amount };
}

// OpenAccounts row 13 splits opening fixed assets across cost (G:K) and
// depreciation (M:Q), one column per asset class.
const OPENING_FIXED_ASSET_COLUMNS = {
  land_buildings: { cost: "G", depreciation: "M" },
  plant_machinery: { cost: "H", depreciation: "N" },
  fixtures_fittings: { cost: "I", depreciation: "O" },
  computer_technology: { cost: "J", depreciation: "P" },
  motor_vehicles: { cost: "K", depreciation: "Q" },
};

// The previous year's profit and loss account on OpenAccounts, column E, one
// entry per labelled row of the block at rows 41 to 85, keyed as the book's
// diya-gl:priorYear.profitAndLoss names them. PubP&L columns A and B read
// these cells. The block's closing stock (E48) is a formula: it takes this
// year's opening stock (E15) once any cell of the block holds a figure.
export const PRIOR_YEAR_PROFIT_AND_LOSS_ROWS = {
  salesTurnover: 43,
  investmentGrants: 44,
  openingStock: 46,
  purchases: 47,
  subcontractors: 49,
  wagesAndSalaries: 54,
  directorsWages: 55,
  nationalInsurance: 56,
  premisesRentRates: 57,
  premisesLightHeating: 58,
  distributionTransportCosts: 59,
  equipmentToolsPlantHire: 60,
  repairsMaintenance: 61,
  consumableMaterials: 62,
  advertisingPromotion: 63,
  telephonePostageStationery: 64,
  travelHotelExpenses: 65,
  motorVehicleExpenses: 66,
  insuranceCosts: 67,
  leasingCharges: 68,
  legalProfessionalFees: 69,
  badDebtsWrittenOff: 70,
  bankInterestPaid: 71,
  bankCharges: 72,
  charitableDonations: 73,
  goodwillWrittenOff: 74,
  lossOnDisposalOfAssets: 75,
  depreciation: 76,
  otherIncome: 80,
  corporationTax: 82,
  dividends: 84,
};

// A month tab of a bank workbook adds up rows 6 to 200, in the Self Employed
// package as in this one. A line under row 200 is on the sheet and in no total.
export const BANK_SHEET_FIRST_ROW = 6;
const BANK_SHEET_LAST_ROW = 200;
/** The receipts, and the payments, that one month tab of a bank workbook takes. */
export const BANK_SHEET_LINES = BANK_SHEET_LAST_ROW - BANK_SHEET_FIRST_ROW + 1;

/**
 * Refuse a package whose bank sheets would lose lines from their totals.
 * @param {Object<string, number>} nextRows - the next free row, by "<file>:<month tab>"
 * @param {string} kind - "receipts" or "payments"
 */
export function refuseFullBankSheets(nextRows, kind) {
  for (const [key, nextRow] of Object.entries(nextRows)) {
    const count = nextRow - BANK_SHEET_FIRST_ROW;
    if (count <= BANK_SHEET_LINES) continue;
    const [file, tab] = key.split(":");
    throw new Error(`The book has ${count} ${kind} in ${tab} for ${file}; the month's sheet takes ${BANK_SHEET_LINES}`);
  }
}

export { BANK_ACCOUNT_FILES, BANK_LAYOUTS, BANK_TRANSFER_CODES, BANK_TRANSFER_COLUMN_ORDER, bankLayout, OPENING_FIXED_ASSET_COLUMNS };
