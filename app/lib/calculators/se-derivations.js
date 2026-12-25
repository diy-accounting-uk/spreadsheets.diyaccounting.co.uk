// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// se-derivations.js — the two named ITSA derivations for the Self Employed
// product: the quarterly update HMRC's Self Employment Business API expects
// four times a year, and the annual submission that closes the year. Both
// sit beside the Ltd derivations in this directory and follow the same
// shape: read the engine's own cells, add no arithmetic beyond summing and
// picking boxes, and let a caller with only a book and lines get an answer.
//
// Every HMRC field name comes from app/data/hmrc/sa103-mtd-mapping.json --
// this module never restates a box's API field name in code, so a mapping
// correction there reaches both derivations with no code change.

import mapping from "../../data/hmrc/sa103-mtd-mapping.json" with { type: "json" };
import { accountOfLongCode } from "../account-codes.js";
import { diyaGlToScenario } from "../diya-gl-loader.js";
import { calculateSeCells } from "./se.js";
import { SE_YEAR_END_MONTH, SBA_CLAIM_ROWS } from "../../products/se.js";
import { extractTaxYearStart, parseDate } from "../scenario-loader.js";
import { shiftMonths, periodShiftMonths } from "../period-shift.js";
import { splitVat } from "../tax/vat.js";
import { transactionVatRate } from "../product-sheets/vat-rate.js";
import { calculateMileageAllowance } from "../tax/mileage.js";
import { LTD_SALES_CODE_MAP, SE_PURCHASE_CODE_MAP, signedAmount } from "../scenario-extractor.js";
import { propertyAccount } from "../property-accounts.js";
import { entryOf } from "../entry-attribution.js";
import { bookYearOnTaxYear, leftOutLine, linesOfTheYear, unclearSidesByQuarter } from "./itsa-records.js";

export function loadMapping() {
  return mapping;
}

function sa103fBoxes() {
  return loadMapping().boxes.filter((entry) => entry.form === "SA103F");
}

function boxEntry(boxes, boxNumber) {
  const entry = boxes.find((candidate) => candidate.box === boxNumber);
  if (!entry) throw new Error(`sa103-mtd-mapping.json carries no SA103F box ${boxNumber}`);
  if (!entry.field) throw new Error(`SA103F box ${boxNumber} carries no API field in sa103-mtd-mapping.json`);
  return entry;
}

// A box HMRC's own mapping shares between two fields lists them "a | b". The
// first is the one this template's cell actually answers -- section 8 of the
// design records which, box by box -- so a caller asking for "the field this
// box answers" gets that one unless told to reach past it.
export function fieldsOf(entry) {
  return entry.field.split("|").map((field) => field.trim());
}

function primaryField(boxes, boxNumber) {
  return fieldsOf(boxEntry(boxes, boxNumber))[0];
}

// "__proto__", "constructor" and "prototype" are not field names, they are
// the prototype chain -- a path carrying one would write onto Object.prototype
// rather than the object this call meant to build. Every path here comes from
// sa103-mtd-mapping.json's own "field" column, so a segment like this is a
// defect in that mapping file and must fail loudly rather than land quietly
// on some other object. The whole path is refused before anything is
// written, so a refused path leaves the target untouched. The check is
// repeated inside the walk, as literal comparisons, and each intermediate
// node is only reused when it is the object's own property: the shape static
// analysis recognises as guarded.
export function setPath(target, path, value) {
  const parts = path.split(".");
  const refused = parts.find((part) => part === "__proto__" || part === "constructor" || part === "prototype");
  if (refused !== undefined) throw new Error(`setPath: "${refused}" is not a field name, in path "${path}"`);
  let node = target;
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (part === "__proto__" || part === "constructor" || part === "prototype") {
      throw new Error(`setPath: "${part}" is not a field name, in path "${path}"`);
    }
    if (i === parts.length - 1) {
      node[part] = value;
      return;
    }
    if (!Object.hasOwn(node, part) || node[part] === null || typeof node[part] !== "object") node[part] = {};
    node = node[part];
  }
}

export function round2(value) {
  return Math.round(value * 100) / 100;
}

// Every quarter is rounded to the penny and the fourth carries whatever the
// first three left behind, so the four always sum to the annual box exactly
// -- the invariant the reconciliation tests below hold the derivation to.
export function quartersWithResidue(values, annual) {
  const q1 = round2(values[0]);
  const q2 = round2(values[1]);
  const q3 = round2(values[2]);
  const q4 = round2(round2(annual) - q1 - q2 - q3);
  return [q1, q2, q3, q4];
}

/**
 * The quarters of one figure: in pennies, for an update that covers a quarter,
 * and exact, for a running total to add up and round once. The fourth takes
 * what the other three leave of the year, in both.
 * @param {number[]} values
 * @param {number|null} annual - the year's figure, or null for quarters that come to no whole year
 * @returns {{pennies: number[], exact: number[]}}
 */
export function settledQuarters(values, annual) {
  if (annual === null) return { pennies: values.map(round2), exact: values };
  const [q1, q2, q3] = values;
  return { pennies: quartersWithResidue(values, annual), exact: [q1, q2, q3, annual - q1 - q2 - q3] };
}

const total = (values) => values.reduce((sum, value) => sum + value, 0);

function vatRateFor(scenario) {
  return scenario?.metadata?.vat_registered === false ? 0 : 0.2;
}

export function isoDate(year, month, day) {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

// HMRC's standard quarterly periods, published guidance (the phase 2 plan
// names these). Confirmed.
export function standardQuarterBoundaries(startYear) {
  return [
    { start: isoDate(startYear, 4, 6), end: isoDate(startYear, 7, 5) },
    { start: isoDate(startYear, 7, 6), end: isoDate(startYear, 10, 5) },
    { start: isoDate(startYear, 10, 6), end: isoDate(startYear + 1, 1, 5) },
    { start: isoDate(startYear + 1, 1, 6), end: isoDate(startYear + 1, 4, 5) },
  ];
}

// The first tax year whose calendar quarters open on 1 April. HMRC's service
// guide has the first one of 2025-26 open on 6 April, for the businesses that
// took part from April 2025; the days before it still count in it.
const FIRST_YEAR_FROM_1_APRIL = 2026;

const CASH_ACCOUNT = accountOfLongCode("se", "cash-account");

// HMRC's calendar quarterly periods: whole months, to 31 March.
export function calendarQuarterBoundaries(startYear) {
  return [
    { start: isoDate(startYear, 4, startYear >= FIRST_YEAR_FROM_1_APRIL ? 1 : 6), end: isoDate(startYear, 6, 30) },
    { start: isoDate(startYear, 7, 1), end: isoDate(startYear, 9, 30) },
    { start: isoDate(startYear, 10, 1), end: isoDate(startYear, 12, 31) },
    { start: isoDate(startYear + 1, 1, 1), end: isoDate(startYear + 1, 3, 31) },
  ];
}

// A book's own first and last postings can fall a few days either side of
// the nominal 6 April / 5 April boundary (the fixtures carry lines dated 1
// to 5 April). The first quarter's lower edge and the last quarter's upper
// edge are widened to unbounded so those postings always land inside the
// year rather than being dropped as before-the-period or after-it; the two
// boundaries in between stay exactly as given. A line of another year is
// taken out before this (itsa-records.js).
export function widenOuterEdges(boundaries) {
  return boundaries.map((boundary, index) => ({
    start: index === 0 ? null : boundary.start,
    end: index === boundaries.length - 1 ? null : boundary.end,
  }));
}

function withinBoundary(dateIso, boundary) {
  if (boundary.start !== null && dateIso < boundary.start) return false;
  if (boundary.end !== null && dateIso > boundary.end) return false;
  return true;
}

export function quarterIndexFor(dateIso, boundaries) {
  const index = boundaries.findIndex((boundary) => withinBoundary(dateIso, boundary));
  if (index === -1) throw new Error(`no quarter boundary covers ${dateIso}`);
  return index;
}

/**
 * Whether the book asks for one total of expenses in the quarterly update
 * (tax.selfEmployment.consolidatedExpenses).
 * @param {Object} book - parsed book.toml
 * @returns {boolean}
 */
export function asksForOneTotalOfExpenses(book) {
  return book?.tax?.selfEmployment?.consolidatedExpenses === true;
}

const wholePounds = (value) => `£${Math.round(value).toLocaleString("en-GB")}`;

/**
 * Refuses one total of expenses for a year whose turnover reaches the VAT
 * registration threshold, because HMRC then takes each expense by itself.
 * @param {number} turnover - the year's turnover in the book
 * @param {Object} taxData - the tax year file the package is generated against
 */
export function refuseOneTotalFromThreshold(turnover, taxData) {
  const threshold = taxData.vat.registration_threshold;
  if (round2(turnover) < threshold) return;
  throw new Error(
    `Your records have turnover of ${wholePounds(turnover)}, and HMRC takes one total of expenses only when turnover is under ${wholePounds(threshold)}. ` +
      "Set tax.selfEmployment.consolidatedExpenses to false in your DIYA-GL book, and the update gives each expense by itself.",
  );
}

export const CONSOLIDATED_EXPENSES_FIELD = "periodExpenses.consolidatedExpenses";

export const ONE_TOTAL_NOT_ASKED_FOR = {
  field: CONSOLIDATED_EXPENSES_FIELD,
  reason:
    "the book does not ask for one total of expenses (tax.selfEmployment.consolidatedExpenses), so each expense is given by itself. " +
    "HMRC takes one total when the year's turnover is under the VAT registration threshold.",
};

const dayInWords = (iso) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/**
 * Why the update that ends with a quarter cannot be answered from the book,
 * or null when the book covers it. A running total opens on the first day of
 * the tax year, whichever quarter it ends with.
 * @param {Object} year - from bookYearOnTaxYear
 * @param {{start: string, end: string}} boundary
 * @param {string} opens - the first day that the update covers
 * @returns {string|null}
 */
export function uncoveredReason(year, boundary, opens) {
  if (year.isTaxYear || (year.bookStart <= opens && year.bookEnd >= boundary.end)) return null;
  return (
    `The update covers ${dayInWords(opens)} to ${dayInWords(boundary.end)}, and the book covers ` +
    `${dayInWords(year.bookStart)} to ${dayInWords(year.bookEnd)}. The rest of the update's records are in another book, so it is not answered from a part of them.`
  );
}

/**
 * The words for days that open the first update and are before the book. A
 * year that starts after 6 April is a new business, or has records kept
 * elsewhere before it. A calendar year from 2026-27 opens on 1 April, so a
 * book that opens on 6 April cannot hold its first days, and the calendar
 * year before it ended on 31 March.
 * @param {Object} year - from bookYearOnTaxYear
 * @param {string} opens - the first day of the year's first update
 */
export function startsLateWarning(year, opens) {
  const opensOn = year.bookStart.slice(5);
  if (year.isTaxYear && opensOn > opens.slice(5) && opensOn <= "04-06") {
    const lastMissed = isoDate(Number(opens.slice(0, 4)), 4, Number(opensOn.slice(3)) - 1);
    return [
      {
        field: "periodDates",
        reason:
          `the first update covers ${dayInWords(opens)} on, and the book starts on ${dayInWords(opens.slice(0, 5) + opensOn)}. ` +
          `No update of this book takes your records of ${lastMissed === opens ? "" : `${dayInWords(opens)} to `}${dayInWords(lastMissed)}, and the calendar updates of the year before end on 31 March.`,
      },
    ];
  }
  if (!year.isTaxYear || (opensOn <= "04-06" && opensOn >= "04-01")) return [];
  if (year.bookStart < year.from) return [];
  return [
    {
      field: "periodDates",
      reason: `the book starts on ${dayInWords(year.bookStart)}. Records from before that day, when there are any, are in no figure.`,
    },
  ];
}

/** Why a line on an account that no figure reads is left out. */
export const NO_ACCOUNT = "no figure of the update reads its account.";

/**
 * The lines whose day is outside the year, for an answer to name. A line that
 * marks an account's opening balance is no income and no expense.
 * @param {Array} outside - from linesOfTheYear
 * @param {Object} year - from bookYearOnTaxYear
 */
export function outsideTheYear(outside, year) {
  return outside
    .filter((line) => ["sales", "purchases", "bank", "payroll"].includes(line.sourceJournalID) && line["diya-gl:bankCode"] !== "BC")
    .map((line) => {
      const day = isoDate(...datePartsOf(line.postingDate));
      const isInTheBook = day >= year.bookStart && day <= year.bookEnd;
      const reason = isInTheBook
        ? `its date is outside ${dayInWords(year.from)} to ${dayInWords(year.to)}, the days that the update's year covers.`
        : "its date is outside the book's year, so it is in no figure of this year.";
      return leftOutLine(line, signedAmount(line), reason);
    });
}

function datePartsOf(dateValue) {
  const date = parseDate(dateValue);
  return [date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()];
}

function flatten(journal) {
  return Object.values(journal || {}).flat();
}

export function taxYearLabel(taxData, book) {
  if (taxData?.tax_year?.label) return taxData.tax_year.label;
  const periodEnd = book?.documentInfo?.periodCoveredEnd;
  if (!periodEnd) throw new Error("no tax year: taxData.tax_year.label is absent and book.documentInfo.periodCoveredEnd is missing");
  const year = parseDate(periodEnd).getUTCFullYear();
  return `${year - 1}-${String(year).slice(-2)}`;
}

const MONTH_COLS = ["C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M", "N"];

function quarterSumOverRows(pl, rows, quarterIndex) {
  const columns = MONTH_COLS.slice(quarterIndex * 3, quarterIndex * 3 + 3);
  let total = 0;
  for (const column of columns) for (const row of rows) total += pl[`${column}${row}`] || 0;
  return total;
}

// The Profit & Loss Account rows each quarterly field sums, a quarter being
// three of MONTH_COLS.
export const QUARTERLY_PROFIT_AND_LOSS_ROWS = {
  turnover: [5, 6, 7, 8],
  other: [38],
  costOfGoods: [14, 16],
  paymentsToSubcontractors: [15],
  wagesAndStaffCosts: [21],
  carVanTravelExpenses: [25, 26],
  premisesRunningCosts: [22],
  maintenanceCosts: [23],
  adminCosts: [24],
  advertisingCosts: [27],
  interestOnBankOtherLoans: [30],
  financeCharges: [31],
  irrecoverableDebts: [29],
  professionalFees: [28],
  depreciation: [33, 34],
  otherExpenses: [32],
  depreciationDisallowable: [34],
};

// The memo of business entertainment inside row 27. None of it is allowable,
// so it goes into box 39 whole, beside advertising's share of the rest of the
// row. VitalTax takes the share of the whole row and the memo as well.
const ENTERTAINMENT_ROW = 49;

// The month columns of each quarter of the Profit & Loss Account.
export const QUARTER_MONTH_COLUMNS = [0, 1, 2, 3].map((quarter) => MONTH_COLS.slice(quarter * 3, quarter * 3 + 3));

// The calendar election is three whole P&L month columns a quarter, so the
// quarterly figures come straight off the monthly grid the engine already
// computes -- the same grid app/test/se-anchors.test.js and the committed
// reports check against the Excel package. This path carries every mixed
// row's own addback (the payroll addition to row 21, the mileage claim in
// row 25, the stock movement in row 14's March cell) automatically, because
// the engine already folded each into the month it belongs to.
function quarterlyFromMonthlyGrid(pl) {
  return Object.fromEntries(
    Object.entries({ ...QUARTERLY_PROFIT_AND_LOSS_ROWS, entertainment: [ENTERTAINMENT_ROW] }).map(([field, rows]) => [
      field,
      [0, 1, 2, 3].map((quarter) => quarterSumOverRows(pl, rows, quarter)),
    ]),
  );
}

// Sales and purchases code letters that feed a P&L row with no other
// adjustment mixed in, read off app/lib/scenario-extractor.js's own account
// maps by way of the code letters scenario transactions already carry.
const SALES_QUARTERLY_ROW = { a: 5, b: 6, c: 7, d: 8 };
// Codes a (advertising) and e (business entertainment) both feed row 27 --
// box 24's own combined figure -- so both land on it here too.
const PURCHASES_QUARTERLY_ROW = { s: 14, c: 15, o: 16, w: 21, p: 22, m: 23, g: 24, v: 25, h: 26, a: 27, e: 27, l: 28, y: 32 };

// The quarter that a day falls in, once it is moved into the tax year asked
// for; null for a day of a book whose year crosses two tax years, when the
// day is in the other one.
export function quarterFinder(year, monthOffset, nominalBoundaries) {
  const boundaries = widenOuterEdges(nominalBoundaries);
  return (dateValue) => {
    const shifted = shiftMonths(parseDate(dateValue), monthOffset);
    const iso = isoDate(shifted.getUTCFullYear(), shifted.getUTCMonth() + 1, shifted.getUTCDate());
    if (year && !year.isTaxYear && (iso < nominalBoundaries[0].start || iso > nominalBoundaries[3].end)) return null;
    return quarterIndexFor(iso, boundaries);
  };
}

// HMRC's standard periods cut three month tabs mid-month, so no cell in the
// package holds either half of a cut month and the quarterly figures come
// off the dated lines instead: each line goes through the same code-to-row
// map the engine uses, splits VAT at the book's own rate, and lands in
// whichever quarter its (period-shifted) posting date falls in. Two things
// the lines cannot carry are added separately: the depreciation pair, which
// the schedule spreads evenly across the year regardless of period type, and
// the stock movement, which sits wholly in the quarter holding the
// accounting period end.
function quarterlyFromLines(scenario, rawResults, rate, quarterOf, { year, mileageRates }) {
  const rows = {};
  for (const row of [5, 6, 7, 8, 14, 15, 16, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 38, ENTERTAINMENT_ROW]) {
    rows[row] = [0, 0, 0, 0];
  }

  let materialsBought = 0;

  for (const tx of flatten(scenario.sales)) {
    if (tx.mileage) continue;
    const quarter = quarterOf(tx.date);
    if (quarter === null) continue;
    const net = splitVat(tx.amount, transactionVatRate(tx, rate)).net;
    if (tx.code in SALES_QUARTERLY_ROW) rows[SALES_QUARTERLY_ROW[tx.code]][quarter] += net;
    else if (tx.code === "o") rows[29][quarter] -= net;
  }
  const milesByQuarter = [0, 0, 0, 0];
  for (const tx of flatten(scenario.purchases)) {
    const quarter = quarterOf(tx.date);
    if (tx.mileage) {
      if (quarter !== null) milesByQuarter[quarter] += tx.mileage;
      continue;
    }
    const row = PURCHASES_QUARTERLY_ROW[tx.code];
    if (!row) continue;
    const net = splitVat(tx.amount, transactionVatRate(tx, rate)).net;
    if (tx.code === "s") materialsBought += net;
    if (quarter === null) continue;
    rows[row][quarter] += net;
    if (tx.code === "e") rows[ENTERTAINMENT_ROW][quarter] += net;
  }
  for (const entry of flatten(scenario.payroll)) {
    const quarter = quarterOf(entry.date);
    if (quarter !== null) rows[21][quarter] += (entry.grossPay || 0) + (entry.employerNI || 0);
  }
  for (const tx of flatten(scenario.bank)) {
    if (tx.code === "BC") continue;
    const quarter = quarterOf(tx.date);
    if (quarter === null) continue;
    const isCash = tx.account === CASH_ACCOUNT;
    if (!isCash && tx.direction === "out" && tx.code === "J") rows[30][quarter] += tx.amount;
    if (!isCash && tx.direction === "out" && tx.code === "B") rows[31][quarter] += tx.amount;
    if (isCash && tx.direction === "out" && tx.code === "J") rows[31][quarter] += tx.amount;
    if (!isCash && tx.direction === "in" && tx.code === "K") rows[38][quarter] += tx.amount;
  }

  // The month tabs claim a month's miles at once, and a standard quarter cuts
  // three of the months, so the miles are banded off the lines' own days.
  const mileageByQuarter = mileageClaims(milesByQuarter, mileageRates);

  // The stock movement sits only in the closing month's own cell, which
  // carries no code of its own to bucket by line. Isolating it as the gap
  // between the engine's own annual row 14 and the year's own code-s total
  // keeps it out of the per-line loop above and lets it land wholly on the
  // quarter that holds the accounting period end.
  const stockMovement = rawResults["Profit & Loss Account"].B14 - materialsBought;
  const closing = year && !year.isTaxYear ? quarterOf(year.bookEnd) : 3;
  if (closing !== null) rows[14][closing] += stockMovement;

  const depreciationQuarter = rawResults["SE Full"].D114 / 4;
  const depreciationDisallowableQuarter = rawResults["SE Full"].O114 / 4;

  return {
    turnover: [0, 1, 2, 3].map((q) => rows[5][q] + rows[6][q] + rows[7][q] + rows[8][q]),
    other: rows[38],
    costOfGoods: [0, 1, 2, 3].map((q) => rows[14][q] + rows[16][q]),
    paymentsToSubcontractors: rows[15],
    wagesAndStaffCosts: rows[21],
    carVanTravelExpenses: [0, 1, 2, 3].map((q) => rows[25][q] + rows[26][q] + mileageByQuarter[q]),
    premisesRunningCosts: rows[22],
    maintenanceCosts: rows[23],
    adminCosts: rows[24],
    advertisingCosts: rows[27],
    entertainment: rows[ENTERTAINMENT_ROW],
    interestOnBankOtherLoans: rows[30],
    financeCharges: rows[31],
    irrecoverableDebts: rows[29],
    professionalFees: rows[28],
    depreciation: [depreciationQuarter, depreciationQuarter, depreciationQuarter, depreciationQuarter],
    otherExpenses: rows[32],
    depreciationDisallowable: [
      depreciationDisallowableQuarter,
      depreciationDisallowableQuarter,
      depreciationDisallowableQuarter,
      depreciationDisallowableQuarter,
    ],
  };
}

/**
 * The mileage claim of each quarter, banded off the running total of miles as
 * the sheet bands it: each quarter claims the total to date less what the
 * quarters before it claimed.
 */
export function mileageClaims(milesByQuarter, rates) {
  let miles = 0;
  let claimed = 0;
  return milesByQuarter.map((quarterMiles) => {
    miles += quarterMiles;
    const claim = calculateMileageAllowance(miles, rates);
    const own = claim - claimed;
    claimed = claim;
    return own;
  });
}

const LOAN_INTEREST_ACCOUNT = accountOfLongCode("se", "interest-payable");
// What the workbook leaves out of an expense or puts in another one, as the
// amount that each entry adds to a quarter's figure: money paid back, a charge
// on the cash account, and loan interest posted to its own account.
function correctionsOf(scenario, rate, quarterOf, shares) {
  const corrections = [];
  const correct = (tx, key, amount, reason) => {
    const quarter = quarterOf(tx.date);
    if (quarter !== null) corrections.push({ entry: entryOf(tx) ?? null, key, quarter, amount, reason });
  };
  for (const tx of flatten(scenario.bank)) {
    const isCash = tx.account === CASH_ACCOUNT;
    if (tx.code !== "B" && tx.code !== "J") continue;
    const key = tx.code === "J" && !isCash ? "interestOnBankOtherLoans" : "financeCharges";
    if (tx.direction === "in") {
      correct(tx, key, -tx.amount, "interest or a charge paid back, which the workbook takes off no expense");
    } else if (tx.code === "B" && isCash) correct(tx, key, tx.amount, "a charge on the cash account, which the workbook does not count");
  }
  for (const tx of flatten(scenario.purchases)) {
    if (tx.account !== LOAN_INTEREST_ACCOUNT) continue;
    const net = splitVat(tx.amount, transactionVatRate(tx, rate)).net;
    const reason = "loan interest, which the workbook counts with professional fees";
    correct(tx, "professionalFees", -net, reason);
    correct(tx, "interestOnBankOtherLoans", net, reason);
  }
  if (shares.advertisingCosts > 0) {
    for (const tx of flatten(scenario.purchases)) {
      if (tx.code !== "e") continue;
      correct(
        tx,
        "advertisingCosts",
        0,
        "business entertainment, which the workbook counts whole and then takes advertising's share of as well",
      );
    }
  }
  return corrections;
}

const GRANTS_ACCOUNT = accountOfLongCode("se", "investment-grants-received");
const GRANTS_GO_ONCE_A_YEAR =
  "it is other business income, which goes to HMRC once a year in the annual submission (adjustments.outstandingBusinessIncome).";

// Boxes 32 to 45 less box 44: the part of each expense that is not allowable,
// with the SE Full cell that carries the year's figure. The share is the
// book's own (tax.selfEmployment), which the package keeps in VitalTax column I.
const DISALLOWABLE_BOXES = {
  costOfGoods: { box: "32", cell: "O66" },
  paymentsToSubcontractors: { box: "33", cell: "O70" },
  wagesAndStaffCosts: { box: "34", cell: "O74" },
  carVanTravelExpenses: { box: "35", cell: "O78" },
  premisesRunningCosts: { box: "36", cell: "O82" },
  maintenanceCosts: { box: "37", cell: "O86" },
  adminCosts: { box: "38", cell: "O90" },
  advertisingCosts: { box: "39", cell: "O94" },
  interestOnBankOtherLoans: { box: "40", cell: "O98" },
  financeCharges: { box: "41", cell: "O102" },
  irrecoverableDebts: { box: "42", cell: "O106" },
  professionalFees: { box: "43", cell: "O110" },
  otherExpenses: { box: "45", cell: "O118" },
};

// The four quarters of each expense's part that is not allowable: the
// quarter's expense times the book's share, as VitalTax multiplies it. An
// expense with no share in the book has no entry.
function disallowableQuarters(quarterly, annualOf, shares, asTheWorkbook) {
  const parts = {};
  for (const [key, { cell }] of Object.entries(DISALLOWABLE_BOXES)) {
    const wholly = key === "advertisingCosts" && quarterly.entertainment.some((value) => value !== 0) ? quarterly.entertainment : null;
    if (shares[key] === undefined && !wholly) continue;
    const share = shares[key] ?? 0;
    const takenTwice = [0, 1, 2, 3].map((quarter) => (wholly && !asTheWorkbook ? wholly[quarter] * share : 0));
    const values = quarterly[key].map((value, quarter) => value * share + (wholly?.[quarter] ?? 0) - takenTwice[quarter]);
    parts[key] = annualOf(cell, key, values, -total(takenTwice));
  }
  return parts;
}

/**
 * The four quarterly period summaries HMRC's Self Employment Business API
 * expects, built off the same engine the reconciliation runs.
 *
 * @param {Object} book - parsed book.toml
 * @param {Array} lines - parsed lines.jsonl entries
 * @param {Object} taxData - the tax year file (or extractTaxDataFromBook's
 *   result) the package is generated against
 * @param {Object} [options]
 * @param {Object} [options.scenario] - a scenario already built by
 *   diyaGlToScenario; built from book and lines when absent
 * @param {"calendar"|"standard"} [options.quarterlyPeriodType] - which
 *   quarter boundaries to fall back to when options.periods is absent.
 *   Defaults to "calendar".
 * @param {Array<{periodStartDate: string, periodEndDate: string}>} [options.periods] -
 *   the four periods HMRC's own obligations response named. Overrides
 *   quarterlyPeriodType.
 */
export function buildSelfEmploymentQuarterlyUpdates(book, lines, taxData, options = {}) {
  // A scenario handed in is its own record, with no lines behind it to settle.
  if (options.scenario) return selfEmploymentQuarters(book, lines, taxData, options, null);
  const startYear = new Date(taxData.tax_year.start).getUTCFullYear();
  const year = bookYearOnTaxYear(book, startYear, options.quarterlyPeriodType || "calendar");
  const { counted, outside } = linesOfTheYear(lines, year);
  const answer = selfEmploymentQuarters(book, counted, taxData, options, year);
  const { quarterOf, corrections } = answer;
  const expenseFieldOf = (key) => primaryField(sa103fBoxes(), EXPENSE_BOXES[key] ?? INCOME_BOXES[key]);

  const causes = corrections.map(({ entry, key, quarter, reason }) => ({ entry, field: expenseFieldOf(key), quarter, reason }));
  const workbook = causes.length > 0 ? selfEmploymentQuarters(book, counted, taxData, { ...options, asTheWorkbook: true }, year) : null;

  const leftOut = outsideTheYear(outside, year);
  for (const line of counted) {
    const account = String(line.accountMainID);
    const map = { sales: LTD_SALES_CODE_MAP, purchases: SE_PURCHASE_CODE_MAP }[line.sourceJournalID];
    if (!map || propertyAccount(account)) continue;
    const reason =
      account === GRANTS_ACCOUNT && line.sourceJournalID === "sales" ? GRANTS_GO_ONCE_A_YEAR : map[account] ? null : NO_ACCOUNT;
    const quarter = reason && quarterOf(line.postingDate);
    if (reason && quarter !== null) leftOut.push({ ...leftOutLine(line, signedAmount(line), reason), quarter });
  }

  const { quarterOf: _finder, corrections: _corrections, ...figures } = answer;
  return {
    ...figures,
    warnings: [...startsLateWarning(year, answer.periods[0].periodDates.periodStartDate), ...answer.warnings],
    leftOut,
    sideUnclear: unclearSidesByQuarter(counted, quarterOf),
    workbook,
    causes,
  };
}

const INCOME_BOXES = { turnover: "15", other: "16" };
const EXPENSE_BOXES = {
  costOfGoods: "17",
  paymentsToSubcontractors: "18",
  wagesAndStaffCosts: "19",
  carVanTravelExpenses: "20",
  premisesRunningCosts: "21",
  maintenanceCosts: "22",
  adminCosts: "23",
  advertisingCosts: "24",
  interestOnBankOtherLoans: "25",
  financeCharges: "26",
  irrecoverableDebts: "27",
  professionalFees: "28",
  depreciation: "29",
  otherExpenses: "30",
};

// The four quarters from one set of lines: with the corrections, or as the
// workbook counts the same lines.
function selfEmploymentQuarters(book, lines, taxData, options, year) {
  const scenario = options.scenario || diyaGlToScenario(book, lines, "se");
  const rate = vatRateFor(scenario);
  const startYear = taxData?.tax_year?.start ? new Date(taxData.tax_year.start).getUTCFullYear() : extractTaxYearStart(scenario);
  if (!startYear) throw new Error("buildSelfEmploymentQuarterlyUpdates: no tax year could be read from taxData or scenario");
  // The month tabs hold the lines on the right quarter's columns only for a
  // year that opens in April.
  const tabsMoved = periodShiftMonths(scenario, startYear, SE_YEAR_END_MONTH);
  const monthOffset = year ? year.yearsMoved * 12 : tabsMoved;
  const tabsFit = !year || (year.isTaxYear && tabsMoved === monthOffset);

  const rawResults = calculateSeCells(book, lines, taxData, scenario);
  const pl = rawResults["Profit & Loss Account"];
  const seFull = rawResults["SE Full"];
  const boxes = sa103fBoxes();

  const explicitPeriods = options.periods ? options.periods.map((p) => ({ start: p.periodStartDate, end: p.periodEndDate })) : null;
  const quarterlyPeriodType = options.quarterlyPeriodType || "calendar";
  const nominalBoundaries =
    explicitPeriods || (quarterlyPeriodType === "standard" ? standardQuarterBoundaries(startYear) : calendarQuarterBoundaries(startYear));

  const quarterOf = quarterFinder(year, monthOffset, nominalBoundaries);
  const usesMonthlyGrid = !explicitPeriods && quarterlyPeriodType === "calendar" && tabsFit;
  const quarterly = usesMonthlyGrid
    ? quarterlyFromMonthlyGrid(pl)
    : quarterlyFromLines(scenario, rawResults, rate, quarterOf, { year, mileageRates: taxData.mileage });

  const annualAnchor = {
    turnover: seFull.D55,
    other: seFull.O55,
    costOfGoods: seFull.D66,
    paymentsToSubcontractors: seFull.D70,
    wagesAndStaffCosts: seFull.D74,
    carVanTravelExpenses: seFull.D78,
    premisesRunningCosts: seFull.D82,
    maintenanceCosts: seFull.D86,
    adminCosts: seFull.D90,
    advertisingCosts: seFull.D94,
    interestOnBankOtherLoans: seFull.D98,
    financeCharges: seFull.D102,
    irrecoverableDebts: seFull.D106,
    professionalFees: seFull.D110,
    depreciation: seFull.D114,
    otherExpenses: seFull.D118,
    depreciationDisallowable: seFull.O114,
  };

  const shares = scenario.disallowable || {};
  const corrections = year && !options.asTheWorkbook ? correctionsOf(scenario, rate, quarterOf, shares) : [];
  const corrected = {};
  for (const { key, quarter, amount } of corrections) {
    quarterly[key] = quarterly[key].map((value, index) => (index === quarter ? value + amount : value));
    corrected[key] = (corrected[key] ?? 0) + amount;
  }
  // A book whose year crosses two tax years prints no figure of this one, so
  // its quarters are their own days' and carry no year's remainder.
  const isWholeYear = !year || year.isTaxYear;
  const settle = (values, annual) => settledQuarters(values, isWholeYear ? annual : null);

  const quarters = {};
  for (const key of Object.keys(annualAnchor)) quarters[key] = settle(quarterly[key], annualAnchor[key] + (corrected[key] ?? 0));

  const fieldsOfBoxes = (named) => Object.fromEntries(Object.entries(named).map(([key, box]) => [key, primaryField(boxes, box)]));
  const incomeField = fieldsOfBoxes(INCOME_BOXES);
  const expenseField = fieldsOfBoxes(EXPENSE_BOXES);
  const disallowableField = primaryField(boxes, "44");

  const disallowable = disallowableQuarters(
    quarterly,
    (cell, key, values, less) => settle(values, seFull[cell] + (corrected[key] ?? 0) * (shares[key] ?? 0) + less),
    shares,
    options.asTheWorkbook === true,
  );
  const oneTotal = asksForOneTotalOfExpenses(book);
  // The turnover of the tax year's own lines decides. A book whose year
  // crosses two tax years prints one that holds the other year's too.
  if (oneTotal) {
    refuseOneTotalFromThreshold(total(quarterly.turnover), taxData);
  }
  // One total is of allowable expenses, as SA103S box 20 is: HMRC takes no
  // field with it for the part that is not allowable. Depreciation and a loss
  // or profit on disposal are in no part of it; capital allowances and
  // balancing charges take their place in the annual submission.
  const allowableKeys = Object.keys(expenseField).filter((key) => key !== "depreciation");
  const allowable = [0, 1, 2, 3].map((quarter) =>
    total(allowableKeys.map((key) => quarters[key].exact[quarter] - (disallowable[key]?.exact[quarter] ?? 0))),
  );
  const allowableTotal = settle(allowable, total(allowable));

  const isRunningTotal = loadMapping().api.years[taxYearLabel(taxData, book)]?.quarterly === "cumulative-period-summary";
  const periodsIn = (kind) =>
    nominalBoundaries.map((boundary, index) => {
      // Each mapping field name already carries its own top-level branch
      // ("periodIncome.turnover", "periodExpenses.costOfGoods", ...), so every
      // field for this quarter lands on one shared root and the three
      // branches fall out of that root rather than being built separately and
      // then walked into again.
      const period = { periodDates: { periodStartDate: boundary.start, periodEndDate: boundary.end } };
      const notCovered = year && uncoveredReason(year, boundary, isRunningTotal ? nominalBoundaries[0].start : boundary.start);
      if (notCovered) return { ...period, notCovered };
      setPath(period, incomeField.turnover, quarters.turnover[kind][index]);
      setPath(period, incomeField.other, quarters.other[kind][index]);
      if (oneTotal) {
        setPath(period, CONSOLIDATED_EXPENSES_FIELD, allowableTotal[kind][index]);
        return period;
      }
      for (const [key, field] of Object.entries(expenseField)) setPath(period, field, quarters[key][kind][index]);
      for (const [key, values] of Object.entries(disallowable)) {
        setPath(period, primaryField(boxes, DISALLOWABLE_BOXES[key].box), values[kind][index]);
      }
      setPath(period, disallowableField, quarters.depreciationDisallowable[kind][index]);
      return period;
    });

  const resultWith = (warnings) => ({
    taxYear: taxYearLabel(taxData, book),
    quarterlyPeriodType: explicitPeriods ? options.quarterlyPeriodType : quarterlyPeriodType,
    periods: periodsIn("pennies"),
    exactPeriods: periodsIn("exact"),
    warnings,
    ...(year && { quarterOf, corrections }),
  });
  const warnings = [];
  if (oneTotal) {
    if (pl.B33) {
      warnings.push({
        field: CONSOLIDATED_EXPENSES_FIELD,
        reason:
          "the one total of expenses leaves out the loss or profit on disposal (Profit & Loss Account row 33), because capital allowances and balancing charges take its place.",
        handComputed: round2(pl.B33),
      });
    }
    return resultWith(warnings);
  }
  const box24 = boxEntry(boxes, "24");
  warnings.push({
    field: fieldsOf(box24)[1],
    reason:
      "SA103F box 24 combines advertising and business entertainment in one Profit & Loss Account row; the template cannot separate them.",
  });
  warnings.push(ONE_TOTAL_NOT_ASKED_FOR);
  warnings.push({
    field: disallowableField,
    reason:
      "SA103F box 44 is Profit & Loss Account row 34 alone; a loss on disposal (row 33) stays inside box 29's allowable total, " +
      "which is not an allowable deduction, with nothing moved to a disallowable box.",
    handComputed: round2(pl.B33 || 0),
  });
  for (const [key, { box }] of Object.entries(DISALLOWABLE_BOXES)) {
    if (disallowable[key]) continue;
    warnings.push({
      field: primaryField(boxes, box),
      reason: `the book states no tax.selfEmployment.${key}, so SA103F box ${box} is left out and the whole of the expense counts as allowable.`,
    });
  }
  warnings.push({
    field: fieldsOf(boxEntry(boxes, "39"))[1],
    reason:
      "SA103F box 39 is one figure, as box 24 is: business entertainment, none of it allowable, is inside advertisingCostsDisallowable with advertising's own share.",
  });

  return resultWith(warnings);
}

// The annual boxes with no formula behind them that the book can state
// (tax.selfEmployment.allowances / .adjustments, keyed by the API field
// name): the writer puts each figure on its SE Full cell and the derivation
// reads it back from there, so the payload carries what the return prints.
// A box the book does not state stays blank and warns.
const BOOK_STATED_ANNUAL_BOXES = [
  { box: "52", cell: "D150", table: "allowances" }, // zeroEmissionsGoodsVehicleAllowance -- gone from 2025-26
  { box: "52.1", cell: "D152", table: "allowances" }, // zeroEmissionsCarAllowance
  { box: "62", cell: "D179", table: "adjustments" }, // includedNonTaxableProfits
  { box: "71", cell: "D210", table: "adjustments" }, // accountingAdjustment
];

// Every annual field no cell and no book field can source, and a warning
// naming the box for each -- section 8 of the design records why each is
// out of reach today: no cell in the template, or a figure the book has no
// record for. Boxes 53 and 53.1 are not here: the Schedule's SBA block
// computes them, and they are filed as arrays below, one item per claim.
// Boxes 68, 69 and 73.3 are not here either: the basis period record below
// computes and files them.
const NO_SOURCE_ANNUAL_BOXES = [
  { box: "55", pick: 1 }, // allowances.businessPremisesRenovationAllowance (shared with enhancedCapitalAllowance)
  { box: "59", pick: 1 }, // adjustments.balancingChargeBpra (shared with balancingChargeOther)
];

// api.years in sa103-mtd-mapping.json is the source of which annual fields
// HMRC's schema accepts in a given tax year: a field named in an earlier
// year's own fieldsAdded is not yet live before that year, and a field
// named in that year's or an earlier year's fieldsGone is no longer live
// from that year on. A fieldsAdded entry that carries a "status" (the two
// 2026-27 additions, gated behind HMRC test flags) is not treated as a
// live field here -- neither has a cell in this template regardless, so
// the payload does not change, only whether the gap is worth warning about.
export function annualFieldsUnavailableForYear(taxYear) {
  const years = loadMapping().api.years;
  const order = Object.keys(years);
  const index = order.indexOf(taxYear);
  if (index === -1) throw new Error(`sa103-mtd-mapping.json's api.years carries no entry for tax year "${taxYear}"`);
  const unavailable = new Set();
  for (let i = index + 1; i < order.length; i++) {
    for (const added of years[order[i]].fieldsAdded || []) {
      if (typeof added === "string") unavailable.add(added);
    }
  }
  for (let i = 0; i <= index; i++) {
    for (const gone of years[order[i]].fieldsGone || []) unavailable.add(gone);
  }
  return unavailable;
}

/**
 * The annual submission that closes the year, built off the same engine the
 * reconciliation runs.
 *
 * @param {Object} book - parsed book.toml
 * @param {Array} lines - parsed lines.jsonl entries
 * @param {Object} taxData - the tax year file (or extractTaxDataFromBook's
 *   result) the package is generated against
 * @param {Object} [options]
 * @param {Object} [options.scenario] - a scenario already built by
 *   diyaGlToScenario; built from book and lines when absent
 */
export function buildSelfEmploymentAnnualSubmission(book, lines, taxData, options = {}) {
  if (options.scenario) return selfEmploymentYear(book, lines, taxData, options);
  const { year, counted, leftOut } = annualRecords(book, lines, taxData);
  const answer = selfEmploymentYear(book, counted, taxData);
  return { ...answer, warnings: [...anotherYearWarning(year), ...answer.warnings], leftOut };
}

/** The lines that a year's annual submission counts: those of the book's own year. */
export function annualRecords(book, lines, taxData) {
  const year = bookYearOnTaxYear(book, new Date(taxData.tax_year.start).getUTCFullYear(), "standard");
  const { counted, outside } = linesOfTheYear(lines, year);
  return { year, counted, leftOut: outsideTheYear(outside, year) };
}

/** The words for an annual answer from a book whose year crosses two tax years. */
export function anotherYearWarning(year) {
  if (year.isTaxYear) return [];
  return [
    {
      field: "allowances",
      reason: `the figures are for the book's own year, ${dayInWords(year.bookStart)} to ${dayInWords(year.bookEnd)}, and HMRC's are for the tax year to 5 April.`,
    },
  ];
}

function selfEmploymentYear(book, lines, taxData, options = {}) {
  const scenario = options.scenario || diyaGlToScenario(book, lines, "se");
  const rawResults = calculateSeCells(book, lines, taxData, scenario);
  const seFull = rawResults["SE Full"];
  const boxes = sa103fBoxes();
  const taxYear = taxYearLabel(taxData, book);
  const unavailableFields = annualFieldsUnavailableForYear(taxYear);

  // Each mapping field name already carries its own top-level branch
  // ("allowances.annualInvestmentAllowance", "adjustments.balancingChargeOther",
  // ...), so both branches land on one shared root and fall out of it rather
  // than being built separately and then walked into again.
  const root = {};
  const cellNumber = (cell) => (typeof seFull[cell] === "number" ? seFull[cell] : 0);
  setPath(root, primaryField(boxes, "49"), round2(seFull.D139));
  // The printed boxes 50 and 51 hold every writing down allowance by rate,
  // single asset pools included; the API files the single asset pools
  // (Schedule AE and AF, the rows marked P) under their own field and the
  // pooled balance under each rate's field.
  const schedule = rawResults["Fixedassets.xlsx!Schedule"];
  const singleAssetMain = typeof schedule?.AE1 === "number" ? schedule.AE1 : 0;
  const singleAssetSpecial = typeof schedule?.AF1 === "number" ? schedule.AF1 : 0;
  setPath(root, primaryField(boxes, "50"), round2(seFull.D144 - singleAssetMain));
  // Box 51 is the schedule's special rate pool (column AC, the rows marked S).
  setPath(root, primaryField(boxes, "51"), round2(seFull.D147 - singleAssetSpecial));
  if (singleAssetMain + singleAssetSpecial !== 0) {
    setPath(root, fieldsOf(boxEntry(boxes, "50"))[1], round2(singleAssetMain + singleAssetSpecial));
  }
  // HMRC's mapping files box 54 and box 55 under one field: the small pools
  // write-off the sheet computes at O144 and the charge-point figure the book
  // states at O139 both reach it.
  const enhancedCapitalAllowanceField = primaryField(boxes, "55");
  setPath(root, enhancedCapitalAllowanceField, round2(seFull.O144 + cellNumber("O139")));
  setPath(root, primaryField(boxes, "56"), round2(seFull.O149));

  setPath(root, primaryField(boxes, "59"), round2(seFull.O160));
  const ownUseField = primaryField(boxes, "60");
  setPath(root, ownUseField, round2(seFull.D169));
  setPath(root, primaryField(boxes, "75"), round2(seFull.O204));

  const warnings = [
    {
      field: enhancedCapitalAllowanceField,
      reason:
        "SA103F box 55 is the small pools write-off (Schedule S1, once the pool balance and the writing down allowance together are under £1,000), not a genuine 100% or enhanced capital allowance; HMRC's own field mapping still files it here.",
    },
  ];
  if (typeof rawResults["Business Details"]?.O50 !== "number") {
    warnings.push({
      field: ownUseField,
      reason: "the book states no tax.selfEmployment.adjustments.goodsAndServicesOwnUse, so Business Details!O50 and box 60 carry nil.",
    });
  }
  for (const { box: boxNumber, cell, table } of BOOK_STATED_ANNUAL_BOXES) {
    const field = primaryField(boxes, boxNumber);
    const leaf = field.split(".").pop();
    if (unavailableFields.has(field)) {
      if (cellNumber(cell) !== 0) {
        warnings.push({
          field,
          reason: `the book states ${cellNumber(cell)} for SA103F box ${boxNumber}, which the sheet totals, but HMRC's schema for ${taxYear} no longer accepts the field; nothing is filed for it.`,
          handComputed: round2(cellNumber(cell)),
        });
      }
      continue;
    }
    if (typeof seFull[cell] === "number") {
      setPath(root, field, round2(seFull[cell]));
      continue;
    }
    warnings.push({
      field,
      reason: `SA103F box ${boxNumber} has no formula behind it and the book states no tax.selfEmployment.${table}.${leaf}; the box stays blank.`,
    });
  }
  const electricChargePointField = fieldsOf(boxEntry(boxes, "54"))[1];
  if (cellNumber("O139") !== 0) {
    warnings.push({
      field: electricChargePointField,
      reason: `SA103F box 54 (SE Full!O139) is filed under ${enhancedCapitalAllowanceField}, HMRC's primary field for the box, together with box 55.`,
      handComputed: round2(cellNumber("O139")),
    });
  } else if (!unavailableFields.has(electricChargePointField)) {
    warnings.push({
      field: electricChargePointField,
      reason:
        "SA103F box 54 has no formula behind it and the book states no tax.selfEmployment.allowances.electricChargePointAllowance; the box stays blank.",
    });
  }
  for (const { box: boxNumber, pick } of NO_SOURCE_ANNUAL_BOXES) {
    const entry = boxEntry(boxes, boxNumber);
    const field = fieldsOf(entry)[pick];
    if (unavailableFields.has(field)) continue;
    warnings.push({
      field,
      reason: `SA103F box ${boxNumber} has no cell the template computes; the customer fills it in by hand.`,
    });
  }

  // The basis period record (boxes 68, 69 and 73.3): the sheet computes
  // every one of these from the book's stated basis period figures, so each
  // files only when it carries a genuine adjustment -- box 68 is nil for
  // almost every trader (s.7C, an accounting date of 31 March to 5 April),
  // and a trader who has already used all of their overlap or transition
  // profit states nothing further for it.
  const businessDetails = rawResults["Business Details"] || {};
  const businessDetailsNumber = (cell) => (typeof businessDetails[cell] === "number" ? businessDetails[cell] : 0);
  const basisAdjustmentField = primaryField(boxes, "68");
  if (!unavailableFields.has(basisAdjustmentField) && cellNumber("D197") !== 0) {
    setPath(root, basisAdjustmentField, round2(cellNumber("D197")));
  }
  const overlapReliefField = primaryField(boxes, "69");
  const overlapReliefUsed = businessDetailsNumber("D64");
  if (!unavailableFields.has(overlapReliefField) && overlapReliefUsed > 0) {
    setPath(root, overlapReliefField, round2(overlapReliefUsed));
  }
  const transitionProfitField = fieldsOf(boxEntry(boxes, "73.3"))[0];
  const transitionAccelerationField = fieldsOf(boxEntry(boxes, "73.3"))[1];
  const transitionProfitArising = businessDetailsNumber("O64");
  const transitionAcceleration = businessDetailsNumber("O69");
  if (!unavailableFields.has(transitionProfitField) && transitionProfitArising > 0) {
    setPath(root, transitionProfitField, round2(transitionProfitArising));
  }
  if (!unavailableFields.has(transitionAccelerationField) && transitionAcceleration > 0) {
    setPath(root, transitionAccelerationField, round2(transitionAcceleration));
  }
  // FA 2022 Sch 1 para 73(3): an election cannot exceed the untaxed balance
  // left once this year's automatic slice (O64) is taken out of it.
  const transitionUntaxedBalance = businessDetailsNumber("O59") - transitionProfitArising;
  if (transitionAcceleration > transitionUntaxedBalance) {
    warnings.push({
      field: transitionAccelerationField,
      reason: `the elected transition profit acceleration (${round2(transitionAcceleration)}) exceeds the untaxed balance (${round2(transitionUntaxedBalance)}); an election cannot exceed it (FA 2022 Sch 1 para 73(3)).`,
    });
  }

  // Structures and Buildings Allowance (boxes 53 and 53.1): the Schedule's
  // SBA block computes each claim's year allowance from the book's own
  // inputs, so the claim files as one item per row, not a stated scalar. A
  // claim whose allowance is nil this year (ceased before the period, or
  // past the 33 1/3 year limit) carries nothing to file. firstYear is the
  // API's first-year details, filed once, on the claim's own qualifying
  // date -- a claim already running before this package's period does not
  // repeat them.
  const admin = rawResults["Admin"] || {};
  const structuredBuildingAllowance = [];
  const enhancedStructuredBuildingAllowance = [];
  SBA_CLAIM_ROWS.forEach((row, index) => {
    const claim = (scenario.sba_claims || [])[index];
    if (!claim) return;
    const amount = schedule?.[`K${row}`];
    if (typeof amount !== "number" || amount === 0) return;
    const item = { amount: round2(amount), building: { ...claim.building } };
    const qualifyingSerial = schedule[`B${row}`];
    if (typeof qualifyingSerial === "number" && typeof admin.B4 === "number" && qualifyingSerial >= admin.B4) {
      // A book's own TOML date parses as a Date instance; the API payload
      // states a date the same way every time, regardless of how the
      // caller's scenario happened to carry it.
      item.firstYear = {
        qualifyingDate: parseDate(claim.qualifyingDate).toISOString().slice(0, 10),
        qualifyingAmountExpenditure: claim.qualifyingAmountExpenditure,
      };
    }
    (claim.enhanced ? enhancedStructuredBuildingAllowance : structuredBuildingAllowance).push(item);
  });
  const structuredBuildingField = primaryField(boxes, "53");
  const enhancedStructuredBuildingField = primaryField(boxes, "53.1");
  if (structuredBuildingAllowance.length > 0 && !unavailableFields.has(structuredBuildingField)) {
    setPath(root, structuredBuildingField, structuredBuildingAllowance);
  }
  if (enhancedStructuredBuildingAllowance.length > 0 && !unavailableFields.has(enhancedStructuredBuildingField)) {
    setPath(root, enhancedStructuredBuildingField, enhancedStructuredBuildingAllowance);
  }

  const allowances = root.allowances || {};
  const adjustments = root.adjustments || {};

  const result = { taxYear };
  if (Object.keys(allowances).length > 0) result.allowances = allowances;
  if (Object.keys(adjustments).length > 0) result.adjustments = adjustments;
  result.warnings = warnings;
  return result;
}
