// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// single-file-derivations.js — the quarterly updates and the annual
// submission of HMRC's Self Employment Business API for a Basic Sole Trader
// or a Taxi Driver book. sa103-single-file-mapping.json names, field by
// field, the purchase codes or sales accounts a quarter sums and the Profit &
// Loss Acc cells the year comes to; the product's own calculator gives those
// cells. Each quarter is the dated lines of its codes, and the quarter that
// holds the year end carries the stock movement. The workbook prints the year
// in whole pounds, so the answer names the pennies between the two. The
// annual answer reads the
// SE Short (SA103S) cells the mapping names.

import singleFileMapping from "../../data/hmrc/sa103-single-file-mapping.json" with { type: "json" };
import { accountOfLongCode, chartOfBook } from "../account-codes.js";
import { calculateFromDiyaGl } from "../diya-gl-calculator.js";
import { diyaGlToScenario } from "../diya-gl-loader.js";
import { propertyAccount } from "../property-accounts.js";
import { TAXI_PURCHASE_CODE_MAP, bstPurchaseCodeMapOf, signedAmount } from "../scenario-extractor.js";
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
  refuseOneTotalFromThreshold,
  round2,
  setPath,
  settledQuarters,
  standardQuarterBoundaries,
  startsLateWarning,
  taxYearLabel,
  uncoveredReason,
} from "./se-derivations.js";
import { ENTERTAINMENT_ACCOUNT, bookYearOnTaxYear, leftOutLine, linesOfTheYear, unclearSidesByQuarter } from "./itsa-records.js";

const PROFIT_AND_LOSS = "Profit & Loss Acc";
const SE_SHORT = "SE Short";
const ADVERTISING_FIELD = "periodExpenses.advertisingCosts";
const EXPENSE = "periodExpenses.";
const notAllowableFieldOf = (field) => `${field.replace(EXPENSE, "periodDisallowableExpenses.")}Disallowable`;

const ONE_COLUMN_FOR_BOTH =
  "the workbook has one column for bank interest and bank charges, as box 17 of the SA103S has, and HMRC's update has a field for each";

// Income beside the takings, on the account each chart keeps for it. The
// Basic Sole Trader package counts every sales account as turnover.
const OTHER_INCOME_ACCOUNTS = { taxi: accountOfLongCode("taxi", "other-business-income") };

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

const salesAccountsOf = (entry) => entry.sales || [];

// The fields of one book: an entry with a chart is for a book kept on it.
const quarterlyEntriesOf = (book, mapping) => mapping.quarterly.filter(({ chart }) => !chart || chart === chartOfBook(book));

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
  const entries = quarterlyEntriesOf(book, mapping);
  const startYear = new Date(taxData.tax_year.start).getUTCFullYear();
  const quarterlyPeriodType = options.quarterlyPeriodType || "standard";
  const nominal = quarterlyPeriodType === "calendar" ? calendarQuarterBoundaries(startYear) : standardQuarterBoundaries(startYear);
  const year = bookYearOnTaxYear(book, startYear, quarterlyPeriodType);
  const { counted, outside } = linesOfTheYear(lines, year);
  const { scenario, results } = yearOf(book, counted, taxData, product);
  const pl = results[PROFIT_AND_LOSS];
  // The share of each expense that the book says is not allowable
  // (tax.selfEmployment). The workbook has no column for it.
  const shareOf = (field) => scenario.disallowable?.[field.replace(EXPENSE, "")];
  const expenseFieldOfCode = Object.fromEntries(
    entries.flatMap(({ field, codes }) => (field.startsWith(EXPENSE) ? (codes || []).map((code) => [code, field]) : [])),
  );
  const quarterOf = quarterFinder(year, year.yearsMoved * 12, nominal);

  const codeMap = product === "taxi" ? TAXI_PURCHASE_CODE_MAP : bstPurchaseCodeMapOf(book);
  const entryOfAccount = new Map(entries.flatMap((entry) => (entry.accounts || []).map((account) => [account, entry])));
  const byCode = {};
  const byAccount = {};
  const bySalesAccount = {};
  const milesByQuarter = [0, 0, 0, 0];
  const entertainment = [0, 0, 0, 0];
  const causes = [];
  // Each line of an expense, for the ones whose share the workbook leaves out.
  const spent = [];
  const mileageField = entries.find((entry) => entry.mileage)?.field;
  const leftOut = outsideTheYear(outside, year);
  const salesAccounts = new Set(entries.flatMap((entry) => salesAccountsOf(entry)));
  const otherIncome = mapping.annual.find((entry) => entry.field === "adjustments.outstandingBusinessIncome");
  for (const line of counted) {
    if (line.sourceJournalID !== "purchases" && line.sourceJournalID !== "sales") continue;
    const quarter = quarterOf(line.postingDate);
    if (carriesBusinessMiles(line)) {
      const isClaimed = line.sourceJournalID === "purchases" || product === "taxi";
      if (quarter !== null && isClaimed) {
        milesByQuarter[quarter] += line.measurableQuantity;
        spent.push({ entry: line.entryNumber ?? null, field: mileageField, quarter, isMiles: true });
      }
      if (line.sourceJournalID === "purchases") continue;
    }
    const account = String(line.accountMainID);
    const amount = signedAmount(line);
    const code = line.sourceJournalID === "purchases" ? codeMap[account] : undefined;
    if (quarter === null) continue;
    const ownField = code && entryOfAccount.get(account);
    if (ownField) {
      (byAccount[account] ??= [0, 0, 0, 0])[quarter] += amount;
      const { field, printedIn } = ownField;
      spent.push({ entry: line.entryNumber ?? null, field, quarter, isMiles: false });
      for (const parted of [field, printedIn])
        causes.push({ entry: line.entryNumber ?? null, field: parted, quarter, reason: ONE_COLUMN_FOR_BOTH });
    } else if (code) {
      (byCode[code] ??= [0, 0, 0, 0])[quarter] += amount;
      spent.push({ entry: line.entryNumber ?? null, field: expenseFieldOfCode[code], quarter, isMiles: false });
    } else if (line.sourceJournalID === "purchases" && account === ENTERTAINMENT_ACCOUNT) {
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
  const hasEntertainment = entertainment.some((amount) => amount !== 0);

  const stockUsed = (scenario.stock?.opening ?? 0) - (scenario.stock?.closing ?? 0);
  const quarters = {};
  const asPrinted = {};
  let turnover = 0;
  for (const entry of entries) {
    const values = [0, 0, 0, 0];
    const mileageRoute = entry.mileage === "instead" && sumCells(pl, [entry.mileageCell]) > 0;
    const codesCount = entry.mileage !== "instead" || !mileageRoute;
    const mileageCounts = entry.mileage === "added" || mileageRoute;
    if (shareOf(entry.field) > 0) {
      for (const { entry: entryNumber, quarter } of spent.filter(
        ({ field, isMiles }) => field === entry.field && (isMiles ? mileageCounts : codesCount),
      )) {
        causes.push({
          entry: entryNumber,
          field: notAllowableFieldOf(entry.field),
          quarter,
          reason: "the share of the expense that the book says is not allowable, which the workbook has no column for",
        });
      }
    }
    for (let quarter = 0; quarter < 4; quarter++) {
      for (const account of salesAccountsOf(entry)) values[quarter] += bySalesAccount[account]?.[quarter] || 0;
      if (codesCount) for (const code of entry.codes || []) values[quarter] += byCode[code]?.[quarter] || 0;
      if (mileageCounts) values[quarter] += mileageByQuarter[quarter];
      for (const account of entry.accounts || []) values[quarter] += byAccount[account]?.[quarter] || 0;
    }
    if (entry.field === "periodIncome.turnover") turnover = values.reduce((sum, value) => sum + value, 0);
    if (entry.printedIn) {
      quarters[entry.field] = settledQuarters(values, year.isTaxYear ? values.reduce((sum, value) => sum + value, 0) : null);
      asPrinted[entry.field] = settledQuarters([0, 0, 0, 0], null);
      continue;
    }
    const inTheColumn = entries.filter(({ printedIn }) => printedIn === entry.field).flatMap(({ accounts }) => accounts);
    const beside = [0, 1, 2, 3].map((quarter) => inTheColumn.reduce((sum, account) => sum + (byAccount[account]?.[quarter] || 0), 0));
    const columnValues = values.map((value, quarter) => value + beside[quarter]);
    // A year that crosses two tax years prints no figure of this one.
    asPrinted[entry.field] = year.isTaxYear ? settledQuarters(columnValues, sumCells(pl, entry.cells)) : null;
    const closing = entry.field === "periodExpenses.costOfGoods" ? quarterOf(year.bookEnd) : null;
    if (closing !== null) values[closing] += stockUsed;
    const total = values.reduce((sum, value) => sum + value, 0);
    quarters[entry.field] = settledQuarters(values, year.isTaxYear ? total : null);
    asPrinted[entry.field] ??= settledQuarters(columnValues, null);
    if (round2(quarters[entry.field].pennies[3] + round2(beside[3]) - asPrinted[entry.field].pennies[3]) !== 0) {
      causes.push({ field: entry.field, quarter: 3, reason: "the workbook prints the year in whole pounds" });
    }
  }

  const oneTotal = asksForOneTotalOfExpenses(book);
  // The records' own turnover decides: the Profit & Loss Acc prints whole
  // pounds, which can put £89,999.99 on the threshold.
  if (oneTotal) refuseOneTotalFromThreshold(turnover, taxData);

  const isRunningTotal = loadMapping().api.years[taxYearLabel(taxData, book)]?.quarterly === "cumulative-period-summary";
  // As the update answers it, or as the workbook counts the same lines: with
  // no entertainment and no share, and the year in whole pounds.
  const periodsOf = (asTheWorkbook, kind) =>
    nominal.map((boundary, index) => {
      const period = { periodDates: { periodStartDate: boundary.start, periodEndDate: boundary.end } };
      const notCovered = uncoveredReason(year, boundary, isRunningTotal ? nominal[0].start : boundary.start);
      if (notCovered) return { ...period, notCovered };
      const settled = (value) => (kind === "pennies" ? round2(value) : value);
      let allowable = 0;
      for (const { field } of entries) {
        const figure = (asTheWorkbook ? asPrinted : quarters)[field][kind][index];
        if (!field.startsWith(EXPENSE)) {
          setPath(period, field, figure);
          continue;
        }
        const wholly = field === ADVERTISING_FIELD && !asTheWorkbook ? entertainment[index] : 0;
        const share = asTheWorkbook ? undefined : shareOf(field);
        const notAllowable = figure * (share ?? 0) + wholly;
        allowable += figure + wholly - notAllowable;
        if (oneTotal) continue;
        setPath(period, field, settled(figure + wholly));
        if (share !== undefined || (field === ADVERTISING_FIELD && !asTheWorkbook && hasEntertainment)) {
          setPath(period, notAllowableFieldOf(field), settled(notAllowable));
        }
      }
      if (oneTotal) setPath(period, CONSOLIDATED_EXPENSES_FIELD, settled(allowable));
      return period;
    });
  const answeredOf = (asTheWorkbook) => ({ periods: periodsOf(asTheWorkbook, "pennies"), exactPeriods: periodsOf(asTheWorkbook, "exact") });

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
    ...answeredOf(false),
    warnings,
    leftOut,
    sideUnclear: unclearSidesByQuarter(counted, quarterOf),
    workbook: causes.length > 0 ? answeredOf(true) : null,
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
