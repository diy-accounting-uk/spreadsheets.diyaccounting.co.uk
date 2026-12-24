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
import { diyaGlToScenario } from "../diya-gl-loader.js";
import { calculateSeCells } from "./se.js";
import { SE_YEAR_END_MONTH, SBA_CLAIM_ROWS } from "../../products/se.js";
import { extractTaxYearStart, parseDate } from "../scenario-loader.js";
import { shiftMonths, periodShiftMonths } from "../period-shift.js";
import { splitVat } from "../tax/vat.js";
import { transactionVatRate } from "../product-sheets/vat-rate.js";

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

// The calendar election's exact dates are understood but not confirmed
// against a live filing (no spec in this repository states them). Isolated
// here so a confirmed change is a one-line edit. They only affect the dates
// reported back to the caller -- the calendar quarters are computed as three
// whole P&L month columns regardless of the exact day either boundary falls
// on, so a correction here changes no figure.
export function calendarQuarterBoundaries(startYear) {
  return [
    { start: isoDate(startYear, 4, 6), end: isoDate(startYear, 6, 30) },
    { start: isoDate(startYear, 7, 1), end: isoDate(startYear, 9, 30) },
    { start: isoDate(startYear, 10, 1), end: isoDate(startYear, 12, 31) },
    { start: isoDate(startYear + 1, 1, 1), end: isoDate(startYear + 1, 4, 5) },
  ];
}

// A book's own first and last postings can fall a few days either side of
// the nominal 6 April / 5 April boundary (the fixtures carry lines dated 1
// to 5 April). The first quarter's lower edge and the last quarter's upper
// edge are widened to unbounded so those postings always land inside the
// year rather than being dropped as before-the-period or after-it; the two
// boundaries in between stay exactly as given.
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
// so VitalTax takes the whole row into box 39 beside advertising's share.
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

const MONTH_KEYS = ["apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec", "jan", "feb", "mar"];
const MONTH_SHEET_NAMES = {
  apr: "Apr",
  may: "May",
  jun: "Jun",
  jul: "Jul",
  aug: "Aug",
  sep: "Sep",
  oct: "Oct",
  nov: "Nov",
  dec: "Dec",
  jan: "Jan",
  feb: "Feb",
  mar: "Mar",
};

// HMRC's standard periods cut three month tabs mid-month, so no cell in the
// package holds either half of a cut month and the quarterly figures come
// off the dated lines instead: each line goes through the same code-to-row
// map the engine uses, splits VAT at the book's own rate, and lands in
// whichever quarter its (period-shifted) posting date falls in. Two things
// the lines cannot carry are added separately: the depreciation pair, which
// the schedule spreads evenly across the year regardless of period type, and
// the stock movement, which sits wholly in the quarter holding the
// accounting period end. The mileage claim is banded monthly rather than
// per line, so its month's whole claim is bucketed by the calendar quarter
// its month falls in either way, the same routing the calendar election uses.
function quarterlyFromLines(scenario, rawResults, rate, monthOffset, boundaries) {
  const rows = {};
  for (const row of [5, 6, 7, 8, 14, 15, 16, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 38, ENTERTAINMENT_ROW]) {
    rows[row] = [0, 0, 0, 0];
  }

  const shiftedIso = (dateValue) => {
    const shifted = shiftMonths(parseDate(dateValue), monthOffset);
    return isoDate(shifted.getUTCFullYear(), shifted.getUTCMonth() + 1, shifted.getUTCDate());
  };

  for (const tx of flatten(scenario.sales)) {
    if (tx.mileage) continue;
    const net = splitVat(tx.amount, transactionVatRate(tx, rate)).net;
    const quarter = quarterIndexFor(shiftedIso(tx.date), boundaries);
    if (tx.code in SALES_QUARTERLY_ROW) rows[SALES_QUARTERLY_ROW[tx.code]][quarter] += net;
    else if (tx.code === "o") rows[29][quarter] -= net;
  }
  for (const tx of flatten(scenario.purchases)) {
    if (tx.mileage) continue;
    const row = PURCHASES_QUARTERLY_ROW[tx.code];
    if (!row) continue;
    const net = splitVat(tx.amount, transactionVatRate(tx, rate)).net;
    const quarter = quarterIndexFor(shiftedIso(tx.date), boundaries);
    rows[row][quarter] += net;
    if (tx.code === "e") rows[ENTERTAINMENT_ROW][quarter] += net;
  }
  for (const entry of flatten(scenario.payroll)) {
    const quarter = quarterIndexFor(shiftedIso(entry.date), boundaries);
    rows[21][quarter] += (entry.grossPay || 0) + (entry.employerNI || 0);
  }
  for (const tx of flatten(scenario.bank)) {
    if (tx.code === "BC") continue;
    const quarter = quarterIndexFor(shiftedIso(tx.date), boundaries);
    const isCash = tx.account === "1220";
    if (!isCash && tx.direction === "out" && tx.code === "J") rows[30][quarter] += tx.amount;
    if (!isCash && tx.direction === "out" && tx.code === "B") rows[31][quarter] += tx.amount;
    if (isCash && tx.direction === "out" && tx.code === "J") rows[31][quarter] += tx.amount;
    if (!isCash && tx.direction === "in" && tx.code === "K") rows[38][quarter] += tx.amount;
  }

  const mileageByQuarter = [0, 0, 0, 0];
  MONTH_KEYS.forEach((key, index) => {
    const claim = rawResults[`Purchases.xlsx!${MONTH_SHEET_NAMES[key]}`]?.G2 || 0;
    mileageByQuarter[Math.floor(index / 3)] += claim;
  });

  // The stock movement sits only in the closing month's own cell, which
  // carries no code of its own to bucket by line. Isolating it as the gap
  // between the engine's own annual row 14 and this quarter table's own
  // code-s total keeps it out of the per-line loop above and lets it land
  // wholly on the quarter that holds the accounting period end.
  const annualCodeSNet = rows[14].reduce((total, value) => total + value, 0);
  const stockMovement = rawResults["Profit & Loss Account"].B14 - annualCodeSNet;
  rows[14][3] += stockMovement;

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
function disallowableQuarters(quarterly, seFull, shares) {
  const parts = {};
  for (const [key, { cell }] of Object.entries(DISALLOWABLE_BOXES)) {
    const wholly = key === "advertisingCosts" && quarterly.entertainment.some((value) => value !== 0) ? quarterly.entertainment : null;
    if (shares[key] === undefined && !wholly) continue;
    const values = quarterly[key].map((value, quarter) => value * (shares[key] ?? 0) + (wholly?.[quarter] ?? 0));
    parts[key] = quartersWithResidue(values, seFull[cell]);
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
  const scenario = options.scenario || diyaGlToScenario(book, lines, "se");
  const rate = vatRateFor(scenario);
  const startYear = taxData?.tax_year?.start ? new Date(taxData.tax_year.start).getUTCFullYear() : extractTaxYearStart(scenario);
  if (!startYear) throw new Error("buildSelfEmploymentQuarterlyUpdates: no tax year could be read from taxData or scenario");
  const monthOffset = periodShiftMonths(scenario, startYear, SE_YEAR_END_MONTH);

  const rawResults = calculateSeCells(book, lines, taxData, scenario);
  const pl = rawResults["Profit & Loss Account"];
  const seFull = rawResults["SE Full"];
  const boxes = sa103fBoxes();

  const explicitPeriods = options.periods ? options.periods.map((p) => ({ start: p.periodStartDate, end: p.periodEndDate })) : null;
  const quarterlyPeriodType = options.quarterlyPeriodType || "calendar";
  const nominalBoundaries =
    explicitPeriods || (quarterlyPeriodType === "standard" ? standardQuarterBoundaries(startYear) : calendarQuarterBoundaries(startYear));

  const usesMonthlyGrid = !explicitPeriods && quarterlyPeriodType === "calendar";
  const quarterly = usesMonthlyGrid
    ? quarterlyFromMonthlyGrid(pl)
    : quarterlyFromLines(scenario, rawResults, rate, monthOffset, widenOuterEdges(nominalBoundaries));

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

  const quarters = {};
  for (const key of Object.keys(annualAnchor)) quarters[key] = quartersWithResidue(quarterly[key], annualAnchor[key]);

  const incomeField = { turnover: primaryField(boxes, "15"), other: primaryField(boxes, "16") };
  const expenseField = {
    costOfGoods: primaryField(boxes, "17"),
    paymentsToSubcontractors: primaryField(boxes, "18"),
    wagesAndStaffCosts: primaryField(boxes, "19"),
    carVanTravelExpenses: primaryField(boxes, "20"),
    premisesRunningCosts: primaryField(boxes, "21"),
    maintenanceCosts: primaryField(boxes, "22"),
    adminCosts: primaryField(boxes, "23"),
    advertisingCosts: primaryField(boxes, "24"),
    interestOnBankOtherLoans: primaryField(boxes, "25"),
    financeCharges: primaryField(boxes, "26"),
    irrecoverableDebts: primaryField(boxes, "27"),
    professionalFees: primaryField(boxes, "28"),
    depreciation: primaryField(boxes, "29"),
    otherExpenses: primaryField(boxes, "30"),
  };
  const disallowableField = primaryField(boxes, "44");

  const disallowable = disallowableQuarters(quarterly, seFull, scenario.disallowable || {});
  const oneTotal = asksForOneTotalOfExpenses(book);
  if (oneTotal) refuseOneTotalFromThreshold(seFull.D55, taxData);
  // One total is of allowable expenses, as SA103S box 20 is: HMRC takes no
  // field with it for the part that is not allowable, depreciation included.
  const allowableTotal = [0, 1, 2, 3].map((quarter) =>
    round2(
      Object.keys(expenseField).reduce((total, key) => total + quarters[key][quarter] - (disallowable[key]?.[quarter] ?? 0), 0) -
        quarters.depreciationDisallowable[quarter],
    ),
  );

  const periods = nominalBoundaries.map((boundary, index) => {
    // Each mapping field name already carries its own top-level branch
    // ("periodIncome.turnover", "periodExpenses.costOfGoods", ...), so every
    // field for this quarter lands on one shared root and the three
    // branches fall out of that root rather than being built separately and
    // then walked into again.
    const period = { periodDates: { periodStartDate: boundary.start, periodEndDate: boundary.end } };
    setPath(period, incomeField.turnover, quarters.turnover[index]);
    setPath(period, incomeField.other, quarters.other[index]);
    if (oneTotal) {
      setPath(period, CONSOLIDATED_EXPENSES_FIELD, allowableTotal[index]);
      return period;
    }
    for (const [key, field] of Object.entries(expenseField)) setPath(period, field, quarters[key][index]);
    for (const [key, values] of Object.entries(disallowable)) {
      setPath(period, primaryField(boxes, DISALLOWABLE_BOXES[key].box), values[index]);
    }
    setPath(period, disallowableField, quarters.depreciationDisallowable[index]);
    return period;
  });

  const resultWith = (warnings) => ({
    taxYear: taxYearLabel(taxData, book),
    quarterlyPeriodType: explicitPeriods ? options.quarterlyPeriodType : quarterlyPeriodType,
    periods,
    warnings,
  });
  const warnings = [];
  if (oneTotal) {
    if (pl.B33) {
      warnings.push({
        field: CONSOLIDATED_EXPENSES_FIELD,
        reason:
          "the one total of expenses includes a loss on disposal (Profit & Loss Account row 33), which is not an allowable deduction.",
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
