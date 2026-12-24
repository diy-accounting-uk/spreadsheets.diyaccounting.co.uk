// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// itsa.js — the two ITSA answers HMRC's Self Employment Business API takes
// from a sole trader's book: a Self Employed (se), Basic Sole Trader (bst) or
// Taxi Driver (taxi) book. deriveItsaQuarterlyUpdate answers one
// period: the period's own figures in a tax year filed as dated period
// summaries, a running total from 6 April in a year filed as cumulative
// period summaries. deriveItsaAnnualSubmission answers the year's allowances
// and adjustments. Both call calculators/se-derivations.js for a Self
// Employed book and calculators/single-file-derivations.js for the other
// two, and add no arithmetic beyond summing quarters.
//
// The field set HMRC accepts changes by tax year (sa103-mtd-mapping.json's
// api.years: allowances gone from 2025-26, an adjustment gone from 2026-27,
// two test-only additions), and every answer here is filtered to the year's
// live fields. A field the template cannot source is omitted, never sent as
// a zero.

import {
  CONSOLIDATED_EXPENSES_FIELD,
  annualFieldsUnavailableForYear,
  buildSelfEmploymentAnnualSubmission,
  buildSelfEmploymentQuarterlyUpdates,
  fieldsOf,
  loadMapping,
  setPath,
} from "../calculators/se-derivations.js";
import {
  SINGLE_FILE_PRODUCTS,
  buildSingleFileAnnualSubmission,
  buildSingleFileQuarterlyUpdates,
} from "../calculators/single-file-derivations.js";
import { businessStructureOf } from "../calculators/partnership.js";
import { loadTaxDataForBook, productOf } from "../product-workbook.js";
import { postedLines } from "../posting-status.js";
import { signedAmount } from "../scenario-extractor.js";

export const QUARTERLY_PERIOD_TYPES = ["standard", "calendar"];

const TAX_YEAR_LABEL = /^(\d{4})-(\d{2})$/;

const SOLE_TRADER_PRODUCTS = ["se", ...SINGLE_FILE_PRODUCTS];

const FIRMS = { partnership: "a partnership", llp: "a limited liability partnership" };

function requireSoleTraderBook(book, lines, caller) {
  if (!book || !lines) throw new Error(`${caller} requires a book and its lines`);
  const product = productOf(book);
  const firm = FIRMS[businessStructureOf(book)];
  if (firm) {
    throw new Error(
      `The book is ${firm}'s, and an Income Tax update is for one person's own trade. ` +
        "The partnership sends its own tax return, and each partner puts their share of the profit on their own.",
    );
  }
  if (!SOLE_TRADER_PRODUCTS.includes(product)) {
    throw new Error(`The book is a "${product}" book; the ITSA derivations read a sole trader's book (${SOLE_TRADER_PRODUCTS.join(", ")})`);
  }
  return product;
}

// "2025-26" names the package's se-2025-2026.toml; a label the mapping's
// api.years does not carry is refused before any figure is derived, because
// the field set for that year is unknown.
function taxYearFileNameFor(label) {
  const match = TAX_YEAR_LABEL.exec(label ?? "");
  if (!match) throw new Error(`taxYear must look like 2025-26, not "${label}"`);
  const start = Number(match[1]);
  const end = start + 1;
  if (String(end).slice(-2) !== match[2]) throw new Error(`taxYear "${label}" does not name two consecutive years`);
  return `se-${start}-${end}`;
}

async function taxDataFor(book, taxYear, resources) {
  const options = taxYear ? { taxYearName: taxYearFileNameFor(taxYear), resources } : { resources };
  const taxData = await loadTaxDataForBook(book, options);
  const label = taxData?.tax_year?.label;
  if (!label) throw new Error("the tax year file declares no tax_year.label");
  if (!loadMapping().api.years[label]) {
    throw new Error(`sa103-mtd-mapping.json's api.years carries no entry for tax year "${label}"`);
  }
  return taxData;
}

/**
 * The tax years whose quarterly field set the mapping carries, the first one first.
 * @returns {string[]} labels such as "2025-26"
 */
export function quarterlyUpdateTaxYears() {
  return Object.keys(loadMapping().api.years);
}

function boxesOnRoute(route) {
  return loadMapping().boxes.filter((entry) => entry.form === "SA103F" && entry.route === route && entry.field);
}

/**
 * The quarterly field slots HMRC's period summary carries, from the mapping:
 * every quarterly-route field (a box shared by two fields counts both) plus
 * the one total of expenses the box 31 caveat names, which a book asks for
 * with tax.selfEmployment.consolidatedExpenses. The mapping
 * varies none of these by tax year; the year decides the shape, not the set.
 * @returns {string[]}
 */
export function quarterlyFieldSlots() {
  const slots = new Set();
  for (const entry of boxesOnRoute("quarterly")) for (const field of fieldsOf(entry)) slots.add(field);
  slots.add(CONSOLIDATED_EXPENSES_FIELD);
  return [...slots].sort();
}

/**
 * The annual field slots HMRC's schema accepts for one tax year: every
 * annual-route field in the mapping, less those api.years says are gone by
 * that year, less those added only in a later year, less the test-only
 * additions (a fieldsAdded entry carrying a status).
 * @param {string} taxYear - a label such as "2025-26"
 * @returns {string[]}
 */
export function annualFieldSlotsForTaxYear(taxYear) {
  const unavailable = annualFieldsUnavailableForYear(taxYear);
  for (const year of Object.values(loadMapping().api.years)) {
    for (const added of year.fieldsAdded || []) {
      if (typeof added !== "string") unavailable.add(added.field);
    }
  }
  const slots = new Set();
  for (const entry of boxesOnRoute("annual")) for (const field of fieldsOf(entry)) slots.add(field);
  return [...slots].filter((field) => !unavailable.has(field)).sort();
}

function readPath(target, path) {
  let node = target;
  for (const part of path.split(".")) {
    if (node === null || typeof node !== "object" || !Object.hasOwn(node, part)) return undefined;
    node = node[part];
  }
  return node;
}

function round2(value) {
  return Math.round(value * 100) / 100;
}

// Adds up exact figures and rounds once, so that no running total carries the
// roundings of the periods before it.
function sumPeriods(periods, slots) {
  const total = {};
  for (const slot of slots) {
    let sum = null;
    for (const period of periods) {
      const value = readPath(period, slot);
      if (typeof value === "number") sum = (sum ?? 0) + value;
    }
    if (sum !== null) setPath(total, slot, round2(sum));
  }
  return total;
}

// Rebuilds a payload from the slots the year accepts, in the mapping's own
// order, so a field the derivation never set stays absent and a field the
// year no longer accepts is dropped. Answers the payload and the slots left
// out of it.
function restrictToSlots(payload, slots) {
  const kept = {};
  const omitted = [];
  for (const slot of slots) {
    const value = readPath(payload, slot);
    if (value === undefined) omitted.push(slot);
    else setPath(kept, slot, value);
  }
  return { kept, omitted };
}

function periodLabel(period) {
  return `${period.periodDates.periodStartDate} to ${period.periodDates.periodEndDate}`;
}

/**
 * One period of the Self Employment Business API from a sole trader's book.
 * In a tax year HMRC files as dated period summaries (2023-24, 2024-25) the
 * answer is that period's own figures; in a year filed as cumulative period
 * summaries (2025-26 on) it is the running total from the year's first
 * period through the one named. The period is picked by periodEndDate among
 * the year's four; with no periodEndDate every period is answered.
 *
 * A book with tax.selfEmployment.consolidatedExpenses true answers one total
 * of its allowable expenses and no single expense, and is refused when its
 * turnover reaches the VAT registration threshold. Any other book answers
 * each expense, and the part of each that is not allowable, from the shares
 * it states in tax.selfEmployment.
 * @param {Object} book - parsed book.toml
 * @param {Array} lines - parsed lines.jsonl entries
 * @param {{periodEndDate?: string, quarterlyPeriodType?: "standard"|"calendar", taxYear?: string}} [params] -
 *   resources is the loader the tax data reads through (defaults to reading app/); quarterlyPeriodType defaults to standard (6 April quarters); taxYear (as 2025-26) overrides the year the
 *   book's dates imply
 * @returns {Promise<Object>} { taxYear, shape, quarterlyPeriodType, fieldSlots, periods, notAnswered, warnings }. A
 *   period can carry leftOut (each line that no figure holds, with its amount and the reason), sideUnclear (each sale
 *   entered as a debit and each purchase entered as a credit, which the figures count) and workbookDifferences
 *   (each figure that parts from the workbook's, with the entries and the reason). notAnswered holds the periods that
 *   the book cannot answer, with the reason, which a call that names the period throws instead
 */
export async function deriveItsaQuarterlyUpdate(book, lines, { periodEndDate, quarterlyPeriodType, taxYear, resources } = {}) {
  const product = requireSoleTraderBook(book, lines, "deriveItsaQuarterlyUpdate");
  const taxData = await taxDataFor(book, taxYear, resources);
  const label = taxData.tax_year.label;
  const shape = loadMapping().api.years[label].quarterly;
  const periodType = quarterlyPeriodType || "standard";
  if (!QUARTERLY_PERIOD_TYPES.includes(periodType)) {
    throw new Error(`quarterlyPeriodType must be one of ${QUARTERLY_PERIOD_TYPES.join(", ")}, not "${periodType}"`);
  }

  const derived =
    product === "se"
      ? buildSelfEmploymentQuarterlyUpdates(book, lines, taxData, { quarterlyPeriodType: periodType })
      : buildSingleFileQuarterlyUpdates(book, lines, taxData, product, { quarterlyPeriodType: periodType });
  const slots = quarterlyFieldSlots();
  const periods = derived.periods;

  let wanted = periods;
  if (periodEndDate) {
    const index = periods.findIndex((period) => period.periodDates.periodEndDate === periodEndDate);
    if (index === -1) {
      throw new Error(
        `No ${periodType} period of ${label} ends on ${periodEndDate}; the periods end on ${periods.map((p) => p.periodDates.periodEndDate).join(", ")}`,
      );
    }
    wanted = [periods[index]];
  }

  const isRunningTotal = shape === "cumulative-period-summary";
  const answers = [];
  const notAnswered = [];
  for (const period of wanted) {
    const index = periods.indexOf(period);
    const from = isRunningTotal ? 0 : index;
    const covered = periods.slice(from, index + 1);
    const periodDates = { periodStartDate: covered[0].periodDates.periodStartDate, periodEndDate: period.periodDates.periodEndDate };
    const figures = isRunningTotal ? sumPeriods(derived.exactPeriods.slice(0, index + 1), slots) : period;
    const reason = period.notCovered ?? belowNil(figures, book, lines, periodDates);
    if (reason) {
      if (periodEndDate) throw new Error(reason);
      notAnswered.push({ periodDates, reason });
      continue;
    }
    const { kept, omitted } = restrictToSlots(figures, slots);
    const isInPeriod = ({ quarter }) => quarter === undefined || (quarter >= from && quarter <= index);
    answers.push({
      periodDates,
      ...kept,
      omitted,
      covers: covered.map(periodLabel),
      ...(derived.sideUnclear.some(isInPeriod) && { sideUnclear: named(derived.sideUnclear.filter(isInPeriod)) }),
      ...(derived.leftOut.some(isInPeriod) && {
        leftOut: named(derived.leftOut.filter(isInPeriod)),
      }),
      ...workbookDifferences(kept, derived, slots, isInPeriod, from, index),
    });
  }

  return {
    taxYear: label,
    shape,
    quarterlyPeriodType: periodType,
    fieldSlots: slots,
    periods: answers,
    notAnswered,
    warnings: derived.warnings,
  };
}

const named = (lines) => lines.map(({ quarter: _quarter, ...line }) => line);

// HMRC takes no turnover and no other income below nil, and takes every
// expense either way (its schemas for the updates of 2023-24 on).
const FIELDS_FROM_NIL_UP = ["periodIncome.turnover", "periodIncome.other"];

function belowNil(figures, book, lines, { periodStartDate, periodEndDate }) {
  const field = FIELDS_FROM_NIL_UP.find((slot) => readPath(figures, slot) < 0);
  if (!field) return null;
  const given = postedLines(lines).filter((line) => line.sourceJournalID === "sales" && signedAmount(line) < 0);
  const inPeriod = given.filter((line) => {
    const day = String(line.postingDate).slice(0, 10);
    return day >= periodStartDate && day <= periodEndDate;
  });
  const entries = (inPeriod.length > 0 ? inPeriod : given).map((line) => line.entryNumber).join(", ");
  return (
    `The ${field === "periodIncome.turnover" ? "turnover" : "other income"} from ${periodStartDate} to ${periodEndDate} is ` +
    `-£${Math.abs(readPath(figures, field)).toFixed(2)}, because money given back is more than the income, and HMRC takes no amount below nil. ` +
    `Look at ${entries}.`
  );
}

const expenseFieldOf = (slot) => slot.replace("periodDisallowableExpenses.", "periodExpenses.").replace(/Disallowable$/, "");

// Each figure that parts from the one the workbook works out from the same
// lines, with the entries that part them and why.
function workbookDifferences(kept, { workbook, causes }, slots, isInPeriod, from, to) {
  if (!workbook) return {};
  const theirs = from === to ? workbook.periods[to] : sumPeriods(workbook.exactPeriods.slice(from, to + 1), slots);
  const inPeriod = causes.filter(isInPeriod);
  const differences = differencesBetween(kept, theirs, slots, (slot) =>
    slot === CONSOLIDATED_EXPENSES_FIELD
      ? inPeriod.filter(({ field }) => /^period(Disallowable)?Expenses\./.test(field))
      : inPeriod.filter(({ field }) => field === slot || field === expenseFieldOf(slot)),
  );
  return differences.length > 0 ? { workbookDifferences: differences } : {};
}

function differencesBetween(ours, theirs, slots, causesOf) {
  const differences = [];
  for (const slot of slots) {
    const [figure, workbookFigure] = [readPath(ours, slot), readPath(theirs, slot)].map((value) => (typeof value === "number" ? value : 0));
    if (round2(figure - workbookFigure) === 0) continue;
    const byReason = new Map();
    for (const { reason, entry } of causesOf(slot))
      byReason.set(reason, [...(byReason.get(reason) ?? []), ...(entry === undefined ? [] : [entry])]);
    differences.push({ field: slot, figure, workbookFigure, causes: [...byReason].map(([reason, entries]) => ({ reason, entries })) });
  }
  return differences;
}

/**
 * The year's allowances and adjustments for the Self Employment Business
 * API's annual submission, from a sole trader's book, restricted to the
 * fields HMRC's schema accepts for that tax year.
 * @param {Object} book - parsed book.toml
 * @param {Array} lines - parsed lines.jsonl entries
 * @param {{taxYear?: string}} [params] - taxYear (as 2025-26) overrides the year the book's dates imply
 * @returns {Promise<Object>} { taxYear, fieldSlots, allowances, adjustments, omitted, leftOut?, warnings }
 */
export async function deriveItsaAnnualSubmission(book, lines, { taxYear, resources } = {}) {
  const product = requireSoleTraderBook(book, lines, "deriveItsaAnnualSubmission");
  const taxData = await taxDataFor(book, taxYear, resources);
  const label = taxData.tax_year.label;
  const slots = annualFieldSlotsForTaxYear(label);

  const derived =
    product === "se"
      ? buildSelfEmploymentAnnualSubmission(book, lines, taxData)
      : buildSingleFileAnnualSubmission(book, lines, taxData, product);
  const { kept, omitted } = restrictToSlots(derived, slots);

  return {
    taxYear: label,
    fieldSlots: slots,
    ...kept,
    omitted,
    ...(derived.leftOut.length > 0 && { leftOut: derived.leftOut }),
    warnings: derived.warnings,
  };
}
