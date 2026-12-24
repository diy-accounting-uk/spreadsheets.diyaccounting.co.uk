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
import { propertyAccount } from "../property-accounts.js";
import { TAXI_PURCHASE_CODE_MAP, resolveBstPurchaseCodeMap, signedAmount } from "../scenario-extractor.js";
import { taxiSpecialRateAllowance } from "./taxi.js";
import {
  CONSOLIDATED_EXPENSES_FIELD,
  NO_ACCOUNT,
  ONE_TOTAL_NOT_ASKED_FOR,
  annualRecords,
  anotherYearWarning,
  asksForOneTotalOfExpenses,
  calendarQuarterBoundaries,
  loadMapping,
  mileageClaims,
  outsideTheYear,
  quarterFinder,
  quartersWithResidue,
  refuseOneTotalFromThreshold,
  round2,
  setPath,
  standardQuarterBoundaries,
  startsLateWarning,
  taxYearLabel,
  uncoveredReason,
} from "./se-derivations.js";
import { ENTERTAINMENT_ACCOUNT, bookYearOnTaxYear, leftOutLine, linesOfTheYear } from "./itsa-records.js";

const PROFIT_AND_LOSS = "Profit & Loss Acc";
const SE_SHORT = "SE Short";
const ADVERTISING_FIELD = "periodExpenses.advertisingCosts";
const ADVERTISING_NOT_ALLOWABLE_FIELD = "periodDisallowableExpenses.advertisingCostsDisallowable";

// Income beside the takings, on the account each chart keeps for it. The
// Basic Sole Trader package counts every sales account as turnover.
const OTHER_INCOME_ACCOUNTS = { taxi: "4001" };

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

// Miles in a mileage log are claimed. The miles a day's fares carry are
// claimed too, by the Taxi Driver alone, whose sheet weighs the year's claim
// against the running costs; the Basic Sole Trader's adds the claim to them.
function carriesBusinessMiles(line) {
  return line.measurableUnitOfMeasure === "miles" && typeof line.measurableQuantity === "number";
}

function sumCells(sheet, cells) {
  return cells.reduce((total, cell) => total + (typeof sheet[cell] === "number" ? sheet[cell] : 0), 0);
}

// Everything the two answers share: the scenario the calculator reads, and
// the calculator's cells for the lines counted.
function yearOf(book, counted, taxData, product) {
  const scenario = diyaGlToScenario(book, counted, product);
  return { scenario, results: calculateFromDiyaGl(book, counted, product, taxData, scenario) };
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
  const startYear = new Date(taxData.tax_year.start).getUTCFullYear();
  const quarterlyPeriodType = options.quarterlyPeriodType || "standard";
  const nominal = quarterlyPeriodType === "calendar" ? calendarQuarterBoundaries(startYear) : standardQuarterBoundaries(startYear);
  const year = bookYearOnTaxYear(book, startYear, quarterlyPeriodType);
  const { counted, outside } = linesOfTheYear(lines, year);
  const pl = yearOf(book, counted, taxData, product).results[PROFIT_AND_LOSS];
  const quarterOf = quarterFinder(year, year.yearsMoved * 12, nominal);

  const codeMap = purchaseCodeMapOf(book, product);
  const byCode = {};
  const bySalesAccount = {};
  const milesByQuarter = [0, 0, 0, 0];
  const entertainment = [0, 0, 0, 0];
  const causes = [];
  const leftOut = outsideTheYear(outside, year);
  const salesAccounts = new Set(mapping.quarterly.flatMap((entry) => entry.sales || []));
  const otherIncome = mapping.annual.find((entry) => entry.field === "adjustments.outstandingBusinessIncome");
  // A year that crosses two tax years holds lines of both. The whole book's
  // cost of goods still says how much of the year's figure is stock.
  const boughtInTheBook = {};
  for (const line of counted) {
    if (line.sourceJournalID !== "purchases" && line.sourceJournalID !== "sales") continue;
    const quarter = quarterOf(line.postingDate);
    if (carriesBusinessMiles(line)) {
      const isClaimed = line.sourceJournalID === "purchases" || product === "taxi";
      if (quarter !== null && isClaimed) milesByQuarter[quarter] += line.measurableQuantity;
      if (line.sourceJournalID === "purchases") continue;
    }
    const account = String(line.accountMainID);
    const amount = signedAmount(line);
    const code = line.sourceJournalID === "purchases" ? codeMap[account] : undefined;
    if (code) boughtInTheBook[code] = (boughtInTheBook[code] ?? 0) + amount;
    if (quarter === null) continue;
    if (code) (byCode[code] ??= [0, 0, 0, 0])[quarter] += amount;
    else if (line.sourceJournalID === "purchases" && account === ENTERTAINMENT_ACCOUNT) {
      entertainment[quarter] += amount;
      causes.push({
        entry: line.entryNumber ?? null,
        field: ADVERTISING_FIELD,
        quarter,
        reason: "business entertainment, which the workbook has no column for; none of it is allowable",
      });
    } else if (line.sourceJournalID === "sales" && salesAccounts.has(account)) {
      (bySalesAccount[account] ??= [0, 0, 0, 0])[quarter] += amount;
    } else if (!propertyAccount(account)) {
      const isOtherIncome = line.sourceJournalID === "sales" && account === OTHER_INCOME_ACCOUNTS[product];
      const reason = isOtherIncome
        ? `it is other business income, which goes to HMRC once a year in the annual submission (${otherIncome.field}).`
        : NO_ACCOUNT;
      leftOut.push({ ...leftOutLine(line, amount, reason), quarter });
    }
  }
  const mileageByQuarter = mileageClaims(milesByQuarter, taxData.mileage);
  const hasEntertainment = causes.length > 0;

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
    const printed = sumCells(pl, entry.cells);
    if (year.isTaxYear) quarters[entry.field] = quartersWithResidue(values, printed);
    else {
      const closing = entry.field === "periodExpenses.costOfGoods" ? quarterOf(year.bookEnd) : null;
      if (closing !== null) values[closing] += printed - entry.codes.reduce((sum, code) => sum + (boughtInTheBook[code] ?? 0), 0);
      quarters[entry.field] = values.map(round2);
    }
  }

  const oneTotal = asksForOneTotalOfExpenses(book);
  // The records' own turnover decides: the Profit & Loss Acc prints whole
  // pounds, which can put £89,999.99 on the threshold.
  if (oneTotal) refuseOneTotalFromThreshold(turnover, taxData);

  const isRunningTotal = loadMapping().api.years[taxYearLabel(taxData, book)]?.quarterly === "cumulative-period-summary";
  const periodsOf = (entertained) =>
    nominal.map((boundary, index) => {
      const period = { periodDates: { periodStartDate: boundary.start, periodEndDate: boundary.end } };
      const notCovered = uncoveredReason(year, boundary, isRunningTotal ? nominal[0].start : boundary.start);
      if (notCovered) return { ...period, notCovered };
      let expenses = 0;
      for (const { field } of mapping.quarterly) {
        const figure = quarters[field][index] + (field === ADVERTISING_FIELD && entertained && !oneTotal ? entertainment[index] : 0);
        if (oneTotal && field.startsWith("periodExpenses.")) expenses += figure;
        else setPath(period, field, round2(figure));
      }
      if (oneTotal) setPath(period, CONSOLIDATED_EXPENSES_FIELD, round2(expenses));
      else if (entertained) setPath(period, ADVERTISING_NOT_ALLOWABLE_FIELD, round2(entertainment[index]));
      return period;
    });
  const periods = periodsOf(hasEntertainment);

  const warnings = [...startsLateWarning(year, nominal[0].start), ...(oneTotal ? [] : [ONE_TOTAL_NOT_ASKED_FOR])];
  if (product === "taxi") {
    warnings.push({
      field: oneTotal ? CONSOLIDATED_EXPENSES_FIELD : "periodExpenses.carVanTravelExpenses",
      reason:
        sumCells(pl, ["B11"]) > 0
          ? "the Profit & Loss Acc takes the mileage allowance (B11) in place of the vehicle running costs and capital allowances, as the sheet decides for the whole year."
          : "the Profit & Loss Acc takes the vehicle running costs (B6:B9) in place of the mileage allowance, as the sheet decides for the whole year.",
    });
  }

  return {
    taxYear: taxYearLabel(taxData, book),
    quarterlyPeriodType,
    periods,
    warnings,
    leftOut,
    workbook: hasEntertainment ? periodsOf(false) : null,
    causes,
  };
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
  const { year, counted, leftOut } = annualRecords(book, lines, taxData);
  const { scenario, results } = yearOf(book, counted, taxData, product);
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
    ...anotherYearWarning(year),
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
  result.leftOut = leftOut;
  return result;
}
