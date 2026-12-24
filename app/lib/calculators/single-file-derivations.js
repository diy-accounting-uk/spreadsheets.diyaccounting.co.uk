// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// single-file-derivations.js — the quarterly updates and the annual
// submission of HMRC's Self Employment Business API for a Basic Sole Trader
// or a Taxi Driver book. sa103-single-file-mapping.json names, field by
// field, the purchase codes or sales accounts a quarter sums and the Profit &
// Loss Acc cells the year comes to; the product's own calculator gives those
// cells. Each quarter is the dated lines of its codes, rounded to the penny,
// and the fourth carries the rest of the annual cell, so the four always sum
// to the figure the workbook prints: a year-end stock movement and the
// template's whole-pound rounding land there. The annual answer reads the
// SE Short (SA103S) cells the mapping names.

import singleFileMapping from "../../data/hmrc/sa103-single-file-mapping.json" with { type: "json" };
import { calculateFromDiyaGl } from "../diya-gl-calculator.js";
import { diyaGlToScenario } from "../diya-gl-loader.js";
import { postedLines } from "../posting-status.js";
import { periodShiftMonths, shiftMonths } from "../period-shift.js";
import { parseDate } from "../scenario-loader.js";
import { TAXI_PURCHASE_CODE_MAP, resolveBstPurchaseCodeMap, signedAmount } from "../scenario-extractor.js";
import { calculateMileageAllowance } from "../tax/mileage.js";
import { taxiSpecialRateAllowance } from "./taxi.js";
import {
  CONSOLIDATED_EXPENSES_FIELD,
  ONE_TOTAL_NOT_ASKED_FOR,
  asksForOneTotalOfExpenses,
  calendarQuarterBoundaries,
  isoDate,
  quarterIndexFor,
  quartersWithResidue,
  refuseOneTotalFromThreshold,
  round2,
  setPath,
  standardQuarterBoundaries,
  taxYearLabel,
  widenOuterEdges,
} from "./se-derivations.js";

const PROFIT_AND_LOSS = "Profit & Loss Acc";
const SE_SHORT = "SE Short";
const YEAR_END_MONTH = 3;

export const SINGLE_FILE_PRODUCTS = Object.keys(singleFileMapping.products);

/**
 * The mapping of one single-file product.
 * @param {string} product - "bst" or "taxi"
 * @returns {{quarterly: Array, annual: Array}}
 */
export function singleFileMappingOf(product) {
  const mapping = singleFileMapping.products[product];
  if (!mapping) throw new Error(`sa103-single-file-mapping.json carries no product "${product}"`);
  return mapping;
}

function purchaseCodeMapOf(book, product) {
  return product === "taxi" ? TAXI_PURCHASE_CODE_MAP : resolveBstPurchaseCodeMap(book);
}

function carriesBusinessMiles(line) {
  return line.measurableUnitOfMeasure === "miles" && typeof line.measurableQuantity === "number";
}

function sumCells(sheet, cells) {
  return cells.reduce((total, cell) => total + (typeof sheet[cell] === "number" ? sheet[cell] : 0), 0);
}

// Everything the two answers share: the posted lines, the scenario the
// calculator reads, and the calculator's cells for the whole year.
function yearOf(book, lines, taxData, product) {
  const posted = postedLines(lines);
  const scenario = diyaGlToScenario(book, posted, product);
  const results = calculateFromDiyaGl(book, posted, product, taxData, scenario);
  return { posted, scenario, results };
}

/**
 * The four quarterly period summaries of a Basic Sole Trader or Taxi Driver
 * book.
 * @param {Object} book - parsed book.toml
 * @param {Array} lines - parsed lines.jsonl entries
 * @param {Object} taxData - the tax year file the package is generated against
 * @param {"bst"|"taxi"} product
 * @param {{quarterlyPeriodType?: "standard"|"calendar"}} [options] - defaults to standard
 * @returns {{taxYear: string, quarterlyPeriodType: string, periods: Array, warnings: Array}}
 */
export function buildSingleFileQuarterlyUpdates(book, lines, taxData, product, options = {}) {
  const mapping = singleFileMappingOf(product);
  const { posted, scenario, results } = yearOf(book, lines, taxData, product);
  const pl = results[PROFIT_AND_LOSS];

  const startYear = new Date(taxData.tax_year.start).getUTCFullYear();
  const quarterlyPeriodType = options.quarterlyPeriodType || "standard";
  const nominal = quarterlyPeriodType === "calendar" ? calendarQuarterBoundaries(startYear) : standardQuarterBoundaries(startYear);
  const boundaries = widenOuterEdges(nominal);
  const monthOffset = periodShiftMonths(scenario, startYear, YEAR_END_MONTH);
  const quarterOf = (postingDate) => {
    const shifted = shiftMonths(parseDate(postingDate), monthOffset);
    return quarterIndexFor(isoDate(shifted.getUTCFullYear(), shifted.getUTCMonth() + 1, shifted.getUTCDate()), boundaries);
  };

  const codeMap = purchaseCodeMapOf(book, product);
  const byCode = {};
  const bySalesAccount = {};
  const milesByQuarter = [0, 0, 0, 0];
  for (const line of posted) {
    if (carriesBusinessMiles(line) && (line.sourceJournalID === "purchases" || line.sourceJournalID === "sales")) {
      milesByQuarter[quarterOf(line.postingDate)] += line.measurableQuantity;
      if (line.sourceJournalID === "purchases") continue;
    }
    if (line.sourceJournalID === "purchases") {
      const code = codeMap[line.accountMainID];
      if (!code) continue;
      (byCode[code] ??= [0, 0, 0, 0])[quarterOf(line.postingDate)] += signedAmount(line);
    } else if (line.sourceJournalID === "sales") {
      const account = String(line.accountMainID);
      (bySalesAccount[account] ??= [0, 0, 0, 0])[quarterOf(line.postingDate)] += signedAmount(line);
    }
  }

  // The mileage claim banded off the running total of miles, as the sheet
  // bands it: each quarter claims the total to date less what the quarters
  // before it claimed.
  const mileageByQuarter = [];
  let milesToDate = 0;
  let claimed = 0;
  for (const miles of milesByQuarter) {
    milesToDate += miles;
    const claim = calculateMileageAllowance(milesToDate, taxData.mileage);
    mileageByQuarter.push(claim - claimed);
    claimed = claim;
  }

  const quarters = {};
  let turnover = 0;
  for (const entry of mapping.quarterly) {
    const values = [0, 0, 0, 0];
    const mileageRoute = entry.mileage === "instead" && sumCells(pl, [entry.mileageCell]) > 0;
    const codesCount = entry.mileage !== "instead" || !mileageRoute;
    const mileageCounts = entry.mileage === "added" || mileageRoute;
    for (let quarter = 0; quarter < 4; quarter++) {
      for (const account of entry.sales || []) values[quarter] += bySalesAccount[account]?.[quarter] || 0;
      if (codesCount) for (const code of entry.codes || []) values[quarter] += byCode[code]?.[quarter] || 0;
      if (mileageCounts) values[quarter] += mileageByQuarter[quarter];
    }
    if (entry.field === "periodIncome.turnover") turnover = values.reduce((sum, value) => sum + value, 0);
    quarters[entry.field] = quartersWithResidue(values, sumCells(pl, entry.cells));
  }

  const oneTotal = asksForOneTotalOfExpenses(book);
  // The records' own turnover decides: the Profit & Loss Acc prints whole
  // pounds, which can put £89,999.99 on the threshold.
  if (oneTotal) refuseOneTotalFromThreshold(turnover, taxData);

  const periods = nominal.map((boundary, index) => {
    const period = { periodDates: { periodStartDate: boundary.start, periodEndDate: boundary.end } };
    let expenses = 0;
    for (const { field } of mapping.quarterly) {
      if (oneTotal && field.startsWith("periodExpenses.")) expenses += quarters[field][index];
      else setPath(period, field, quarters[field][index]);
    }
    if (oneTotal) setPath(period, CONSOLIDATED_EXPENSES_FIELD, round2(expenses));
    return period;
  });

  const warnings = oneTotal ? [] : [ONE_TOTAL_NOT_ASKED_FOR];
  if (product === "taxi") {
    warnings.push({
      field: oneTotal ? CONSOLIDATED_EXPENSES_FIELD : "periodExpenses.carVanTravelExpenses",
      reason:
        sumCells(pl, ["B11"]) > 0
          ? "the Profit & Loss Acc takes the mileage allowance (B11) in place of the vehicle running costs and capital allowances, as the sheet decides for the whole year."
          : "the Profit & Loss Acc takes the vehicle running costs (B6:B9) in place of the mileage allowance, as the sheet decides for the whole year.",
    });
  }

  return { taxYear: taxYearLabel(taxData, book), quarterlyPeriodType, periods, warnings };
}

/**
 * The year's allowances and adjustments of a Basic Sole Trader or Taxi
 * Driver book, from the SE Short (SA103S) cells.
 * @param {Object} book - parsed book.toml
 * @param {Array} lines - parsed lines.jsonl entries
 * @param {Object} taxData - the tax year file the package is generated against
 * @param {"bst"|"taxi"} product
 * @returns {{taxYear: string, allowances?: Object, adjustments?: Object, warnings: Array}}
 */
export function buildSingleFileAnnualSubmission(book, lines, taxData, product) {
  const mapping = singleFileMappingOf(product);
  const { scenario, results } = yearOf(book, lines, taxData, product);
  const seShort = results[SE_SHORT];
  const specialRatePool = product === "taxi" ? taxiSpecialRateAllowance(scenario, taxData) : 0;

  const root = {};
  for (const entry of mapping.annual) {
    let value;
    if (entry.specialRatePool) value = specialRatePool;
    else value = sumCells(seShort, [entry.cell]) - (entry.lessSpecialRatePool ? specialRatePool : 0);
    setPath(root, entry.field, round2(value));
  }

  const warnings = [
    {
      field: "allowances.enhancedCapitalAllowance",
      reason:
        "SA103S box 24 (SE Short!D85) is the allowance for a small balance of unrelieved expenditure; HMRC's mapping files the small pools write-off under this field.",
    },
    {
      field: "adjustments.goodsAndServicesOwnUse",
      reason: "SA103S box 27 reads a Business Details cell the book has no field for; the box stays blank.",
    },
  ];

  const result = { taxYear: taxYearLabel(taxData, book) };
  if (root.allowances) result.allowances = root.allowances;
  if (root.adjustments) result.adjustments = root.adjustments;
  result.warnings = warnings;
  return result;
}
