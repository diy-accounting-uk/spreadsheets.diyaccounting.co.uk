// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// foreign-property.js — the two foreign property answers HMRC's Property
// Business API takes from a sole trader's book. deriveForeignPropertyPeriod
// answers one period's income and expenses; deriveForeignPropertyAnnual
// answers the year's allowances the book can show.
//
// HMRC takes a list of entries: one for each country up to 2025-26, one for
// each property from 2026-27. The book names the HMRC field an account feeds
// with diya-gl:foreignPropertyField, and the property a line belongs to with
// diya-gl:propertyRef, which its register (diya-gl:properties) ties to a
// country and to the id HMRC gave the property. A line that cannot reach an
// entry is refused, because leaving it out would understate the return. A
// field with no posting is omitted, never sent as a zero.

import { postedLines } from "../posting-status.js";
import { productOf } from "../product-workbook.js";
import {
  FOREIGN_PROPERTY_ACCOUNT_FIELD,
  FOREIGN_PROPERTY_FIELDS,
  PROPERTIES_FIELD,
  PROPERTY_REF_FIELD,
  propertyAccount,
} from "../property-accounts.js";
import { amountsWithNoField, groupedBy, isAnnualField, netAmountIn, refuseMisplacedLines, refuseTotalsUnderNil } from "./property-lines.js";
import { linesBetweenYearEnds, propertyUpdate, propertyYear } from "./property-year.js";

const ONE_TOTAL = "expenses.consolidatedExpenses";
const RESIDENTIAL_COST = "expenses.residentialFinancialCost";
const RESIDENTIAL_COST_BROUGHT_FORWARD = "expenses.broughtFwdResidentialFinancialCost";

// The foreign tax and the UK tax taken off are not income.
const INCOME_FIELDS = ["income.rentIncome.rentAmount", "income.premiumsOfLeaseGrant", "income.otherPropertyIncome"];

export const FOREIGN_PERIOD_FIELDS = [
  ...FOREIGN_PROPERTY_FIELDS.filter((field) => !isAnnualField(field)),
  RESIDENTIAL_COST_BROUGHT_FORWARD,
];
export const FOREIGN_ANNUAL_FIELDS = FOREIGN_PROPERTY_FIELDS.filter(isAnnualField);

export const FOREIGN_PERIOD_LEFT_TO_PAGE = [
  {
    field: "income.foreignTaxCreditRelief",
    reason: "whether the landlord claims relief for the foreign tax, a choice and not a ledger figure.",
  },
];

// What the annual submission asks that no foreign property account holds.
export const FOREIGN_ANNUAL_LEFT_TO_PAGE = [
  {
    field: "allowances.propertyIncomeAllowance",
    reason: "an election between the property income allowance and expenses, made by the landlord.",
  },
  ...["adjustments.privateUseAdjustment", "adjustments.balancingCharge"].map((field) => ({
    field,
    reason: "the foreign property accounts hold no adjustment.",
  })),
  ...["annualInvestmentAllowance", "otherCapitalAllowance", "zeroEmissionsCarAllowance", "structuredBuildingAllowance"].map((name) => ({
    field: `allowances.${name}`,
    reason: "the foreign property accounts hold no capital allowance.",
  })),
];

const OPENING_BALANCE_PREFIX = "OB-";
const FIRST_YEAR_BY_PROPERTY = 2026;

function round2(value) {
  return Math.round(value * 100) / 100;
}

function setPath(target, path, value) {
  const parts = path.split(".");
  let node = target;
  for (const part of parts.slice(0, -1)) node = node[part] ??= {};
  node[parts.at(-1)] = value;
}

function listed(values) {
  return [...new Set(values)].join(", ");
}

function requirePropertyBook(book, lines, caller) {
  if (!book || !lines) throw new Error(`${caller} requires a book and its lines`);
  if (productOf(book) === "ltd") {
    throw new Error(`The book is a "ltd" book; foreign property income is an individual's, so ${caller} reads a sole trader book`);
  }
}

const entryKeyOf = (taxYearStart) => (taxYearStart >= FIRST_YEAR_BY_PROPERTY ? "propertyId" : "countryCode");

// Account id -> HMRC field, from the book's own chart.
function accountFields(book) {
  const fields = new Map();
  for (const table of ["sales", "purchases"]) {
    for (const [id, account] of Object.entries(book.accounts?.[table] || {})) {
      const field = account[FOREIGN_PROPERTY_ACCOUNT_FIELD];
      if (field === undefined) continue;
      if (!FOREIGN_PROPERTY_FIELDS.includes(field)) {
        throw new Error(`account ${id} names ${FOREIGN_PROPERTY_ACCOUNT_FIELD} "${field}", which is not a foreign property field`);
      }
      if (propertyAccount(id)?.location !== "foreign") {
        throw new Error(
          `account ${id} names ${FOREIGN_PROPERTY_ACCOUNT_FIELD} "${field}" and is not a foreign property account. ` +
            "Post foreign rents and costs to the foreign property accounts, and take the field off this one",
        );
      }
      fields.set(id, field);
    }
  }
  return fields;
}

// Every posted line on a foreign property account between two days, with its
// field and the amount that Income Tax counts, unrounded.
function postingsBetween(book, lines, start, end) {
  const fields = accountFields(book);
  const netAmount = netAmountIn(book);
  return postedLines(lines)
    .filter(
      (line) =>
        (line.sourceJournalID === "sales" || line.sourceJournalID === "purchases") &&
        fields.has(String(line.accountMainID)) &&
        !String(line.documentReference || "").startsWith(OPENING_BALANCE_PREFIX) &&
        line.postingDate >= start &&
        line.postingDate <= end,
    )
    .map((line) => ({
      line,
      field: fields.get(String(line.accountMainID)),
      amount: netAmount(line),
    }));
}

function foreignRegister(book) {
  return (book[PROPERTIES_FIELD] || []).filter((property) => property.location === "foreign");
}

// Each posting with its property from the register. Every line that names no
// foreign property is refused at once, so a person mends them in one pass.
function withProperties(book, postings) {
  const register = new Map((book[PROPERTIES_FIELD] || []).map((property) => [property.propertyRef, property]));
  const entriesOf = (wrong) => listed(wrong.map(({ line }) => line.entryNumber));

  const unnamed = postings.filter(({ line }) => !line[PROPERTY_REF_FIELD]);
  if (unnamed.length > 0) {
    throw new Error(
      `foreign property entries name no property: ${entriesOf(unnamed)}. ` +
        `Add the property to the book's list (${PROPERTIES_FIELD}) and name it on each entry (${PROPERTY_REF_FIELD})`,
    );
  }
  const unknown = postings.filter(({ line }) => !register.has(line[PROPERTY_REF_FIELD]));
  if (unknown.length > 0) {
    throw new Error(
      `foreign property entries name a property that the book does not list: ${entriesOf(unknown)} ` +
        `(${listed(unknown.map(({ line }) => line[PROPERTY_REF_FIELD]))}). Add it to ${PROPERTIES_FIELD}, or name a property that is there`,
    );
  }
  return postings.map((posting) => ({ ...posting, property: register.get(posting.line[PROPERTY_REF_FIELD]) }));
}

// What HMRC calls a property's entry in the tax year.
function entryIdOf(property, entryKey, taxYear) {
  if (entryKey === "countryCode") {
    if (property.countryCode) return property.countryCode;
    throw new Error(`property "${property.propertyRef}" (${property.name}) has no country. Add its three-letter countryCode, such as FRA`);
  }
  if (property.hmrcPropertyId) return property.hmrcPropertyId;
  throw new Error(
    `property "${property.propertyRef}" (${property.name}) has no HMRC property ID, and HMRC takes foreign property by property for ${taxYear}. ` +
      "Send the property's details to HMRC, then put the ID that HMRC gives it in hmrcPropertyId",
  );
}

// Two properties under one id would reach HMRC as one, so the figures of one would be lost to sight.
function requireDistinctIds(properties) {
  const byId = new Map();
  for (const property of properties) {
    if (property.hmrcPropertyId === undefined) continue;
    const other = byId.get(property.hmrcPropertyId);
    if (other) {
      throw new Error(
        `properties "${other.propertyRef}" and "${property.propertyRef}" have the same HMRC property ID ${property.hmrcPropertyId}. ` +
          "Give each property the ID that HMRC gave it",
      );
    }
    byId.set(property.hmrcPropertyId, property);
  }
}

// The entry each property of the book reports under, for the properties the answer uses.
function entryResolver(book, taxYearStart, taxYear) {
  const entryKey = entryKeyOf(taxYearStart);
  const properties = foreignRegister(book);
  if (entryKey === "propertyId") requireDistinctIds(properties);
  return { entryKey, properties, entryIdOf: (property) => entryIdOf(property, entryKey, taxYear) };
}

// The figures of each entry, in the order the book lists its properties.
function entriesFrom(figures, { entryKey, properties }, fieldsWanted) {
  const position = (id) =>
    properties.findIndex((property) => (entryKey === "countryCode" ? property.countryCode : property.hmrcPropertyId) === id);
  return [...figures.keys()]
    .sort((a, b) => position(a) - position(b))
    .map((id) => {
      const entry = { [entryKey]: id };
      const totals = figures.get(id);
      for (const field of fieldsWanted) if (totals.has(field)) setPath(entry, field, round2(totals.get(field)));
      return entry;
    });
}

// The lines an answer lists, each with its amount to the penny.
const listedLines = (contributions) => contributions.map((entry) => ({ ...entry, amount: round2(entry.amount) }));

// Refuses an entry's total that HMRC would refuse, before any reaches the answer.
function refuseEntriesUnderNil(contributions, entryKey, startYear) {
  const byTotal = groupedBy(contributions, (entry) => `${entry[entryKey]} ${entry.field}`);
  refuseTotalsUnderNil(
    [...byTotal].map(([field, lines]) => ({
      name: field,
      field: lines[0].field,
      total: round2(lines.reduce((sum, { amount }) => sum + amount, 0)),
      lines,
    })),
    startYear,
  );
}

function addTo(figures, id, field, amount) {
  if (!figures.has(id)) figures.set(id, new Map());
  const totals = figures.get(id);
  totals.set(field, (totals.get(field) ?? 0) + amount);
}

const omittedFrom = (figures, fieldsWanted) => fieldsWanted.filter((field) => ![...figures.values()].some((totals) => totals.has(field)));

const contributionOf = ({ line, field, amount, property }, entryKey, id) => ({
  entryNumber: line.entryNumber,
  date: line.postingDate,
  account: String(line.accountMainID),
  field,
  propertyRef: property.propertyRef,
  [entryKey]: id,
  reference: line.documentReference ?? null,
  counterparty: line.detailComment ?? null,
  amount,
});

const isExpense = (field) => field.startsWith("expenses.");
const isSingleExpense = (field) => isExpense(field) && field !== ONE_TOTAL && field !== RESIDENTIAL_COST;

// Whether every entry sends its expenses as one total. Any foreign income
// allows it: "The turnover threshold does not apply to foreign property income"
// (https://www.gov.uk/guidance/use-making-tax-digital-for-income-tax/create-digital-records). HMRC takes one kind
// across all the entries, and either residential cost beside the total. The
// single expenses add up to a total; a total cannot be split into them, so a
// mix is answered only when the caller asks for the one total.
function sendsOneTotal(postings, oneTotalOfExpenses) {
  const totals = postings.filter(({ field }) => field === ONE_TOTAL);
  const singles = postings.filter(({ field }) => isSingleExpense(field));
  if (oneTotalOfExpenses) return true;
  if (totals.length > 0 && singles.length > 0) {
    throw new Error(
      `the period holds one total of expenses (${listed(totals.map(({ line }) => line.entryNumber))}) and single expenses ` +
        `(${listed(singles.map(({ line }) => line.entryNumber))}). HMRC takes one kind for all foreign property: ` +
        "ask for one total of expenses, or post the total to the account of each kind of expense",
    );
  }
  return totals.length > 0;
}

function broughtForwardCosts(given, { entryKey, properties }) {
  const known = new Set(properties.map((property) => (entryKey === "countryCode" ? property.countryCode : property.hmrcPropertyId)));
  return Object.entries(given ?? {})
    .map(([id, amount]) => {
      if (!known.has(id)) {
        const what = entryKey === "countryCode" ? "the country" : "the HMRC property ID";
        throw new Error(`residentialFinancialCostsBroughtForward names "${id}", which is not ${what} of a foreign property in the book`);
      }
      if (typeof amount !== "number" || !Number.isFinite(amount) || amount < 0) {
        throw new Error(`residentialFinancialCostsBroughtForward for ${id} must be an amount of 0 or more, not ${JSON.stringify(amount)}`);
      }
      return [id, round2(amount)];
    })
    .filter(([, amount]) => amount > 0);
}

/**
 * One period of HMRC's foreign property income and expenses from a sole
 * trader book whose chart names the foreign property accounts. The answer is
 * the period's own figures; a cumulative year's running total is the same
 * call with the period starting on the first day of the tax year.
 * @param {Object} book - parsed book.toml
 * @param {Array} lines - parsed lines.jsonl entries
 * @param {Object} params
 * @param {string} params.periodStartDate - YYYY-MM-DD, inclusive
 * @param {string} params.periodEndDate - YYYY-MM-DD, inclusive; its tax year decides the kind of entry
 * @param {boolean} [params.oneTotalOfExpenses] - add the single expenses up to one total for each entry
 * @param {Object<string, number>} [params.residentialFinancialCostsBroughtForward] - last year's unused residential
 *   finance costs, by country code up to 2025-26 and by HMRC property ID from 2026-27
 * @returns {Object} { taxYear, periodDates, entryKey, entries, oneTotal, fieldSlots, omitted, leftToPage, lines, warnings }
 */
export function deriveForeignPropertyPeriod(
  book,
  lines,
  { periodStartDate, periodEndDate, oneTotalOfExpenses = false, residentialFinancialCostsBroughtForward } = {},
) {
  requirePropertyBook(book, lines, "deriveForeignPropertyPeriod");
  const update = propertyUpdate(book, { periodStartDate, periodEndDate });
  const { taxYear, year } = update;
  refuseMisplacedLines(book, lines, "foreign", update.closesYear ? update.yearOpened : update.start, update.end);

  const resolver = entryResolver(book, update.startYear, taxYear);
  const { entryKey } = resolver;
  const yearIncome = round2(
    postingsBetween(book, lines, year.start, year.end)
      .filter(({ field }) => INCOME_FIELDS.includes(field))
      .reduce((sum, { amount }) => sum + amount, 0),
  );
  const postingsFrom = (start) =>
    withProperties(
      book,
      postingsBetween(book, lines, start, update.end).filter(({ field }) => FOREIGN_PERIOD_FIELDS.includes(field)),
    );
  // A joint let can leave its expenses to the update that closes the year,
  // which takes the whole year's, whichever day it starts on.
  const waits = ({ field, property }) => isExpense(field) && property.expensesAtYearEnd === true;
  const inPeriod = postingsFrom(update.start);
  const heldBack = update.closesYear ? [] : inPeriod.filter(waits);
  const postings = update.closesYear
    ? postingsFrom(update.yearOpened).filter((posting) => posting.line.postingDate >= update.start || waits(posting))
    : inPeriod.filter((posting) => !waits(posting));

  const sendOneTotal = sendsOneTotal(postings, oneTotalOfExpenses);
  const figures = new Map();
  const contributions = postings.map((posting) => {
    const id = resolver.entryIdOf(posting.property);
    const field = sendOneTotal && isSingleExpense(posting.field) ? ONE_TOTAL : posting.field;
    addTo(figures, id, field, posting.amount);
    return contributionOf({ ...posting, field }, entryKey, id);
  });
  refuseEntriesUnderNil(contributions, entryKey, update.startYear);
  for (const [id, amount] of broughtForwardCosts(residentialFinancialCostsBroughtForward, resolver)) {
    addTo(figures, id, RESIDENTIAL_COST_BROUGHT_FORWARD, amount);
  }

  const warnings = [
    ...amountsWithNoField(book, lines, "foreign", { start: update.start, end: update.end, annual: false }),
    ...linesBetweenYearEnds(
      postings
        .filter((posting) => !(waits(posting) && posting.line.postingDate < periodStartDate))
        .map(({ line }) => ({ entryNumber: line.entryNumber, date: line.postingDate })),
      update,
      { periodStartDate, periodEndDate },
    ),
  ];
  if (postings.length === 0 && heldBack.length === 0) warnings.push("no posting on a foreign property account falls in the period");
  if (heldBack.length > 0) {
    warnings.push(
      `the expenses of ${listed(heldBack.map(({ property }) => property.name))} go with the update that ends the year, ` +
        `so this one leaves out ${listed(heldBack.map(({ line }) => line.entryNumber))}`,
    );
  }

  return {
    taxYear,
    periodDates: { periodStartDate, periodEndDate },
    entryKey,
    entries: entriesFrom(figures, resolver, FOREIGN_PERIOD_FIELDS),
    oneTotal: { offered: true, incomeForYear: yearIncome, incomeLimit: null },
    fieldSlots: FOREIGN_PERIOD_FIELDS,
    omitted: omittedFrom(figures, FOREIGN_PERIOD_FIELDS),
    leftToPage: FOREIGN_PERIOD_LEFT_TO_PAGE,
    lines: listedLines(contributions),
    warnings,
  };
}

/**
 * The year's allowances for HMRC's foreign property annual submission, from a
 * sole trader book whose chart names the accounts. The year defaults to the
 * one the book's period end falls in.
 * @param {Object} book - parsed book.toml
 * @param {Array} lines - parsed lines.jsonl entries
 * @param {{taxYear?: string}} [params] - taxYear as 2025-26
 * @returns {Object} { taxYear, entryKey, entries, fieldSlots, omitted, leftToPage, lines, warnings }
 */
export function deriveForeignPropertyAnnual(book, lines, { taxYear } = {}) {
  requirePropertyBook(book, lines, "deriveForeignPropertyAnnual");
  const year = propertyYear(book, taxYear);
  refuseMisplacedLines(book, lines, "foreign", year.start, year.end);

  const resolver = entryResolver(book, year.startYear, year.taxYear);
  const { entryKey } = resolver;
  const postings = withProperties(
    book,
    postingsBetween(book, lines, year.start, year.end).filter(({ field }) => FOREIGN_ANNUAL_FIELDS.includes(field)),
  );
  const figures = new Map();
  const contributions = postings.map((posting) => {
    const id = resolver.entryIdOf(posting.property);
    addTo(figures, id, posting.field, posting.amount);
    return contributionOf(posting, entryKey, id);
  });
  refuseEntriesUnderNil(contributions, entryKey, year.startYear);

  return {
    taxYear: year.taxYear,
    entryKey,
    entries: entriesFrom(figures, resolver, FOREIGN_ANNUAL_FIELDS),
    fieldSlots: FOREIGN_ANNUAL_FIELDS,
    omitted: omittedFrom(figures, FOREIGN_ANNUAL_FIELDS),
    leftToPage: FOREIGN_ANNUAL_LEFT_TO_PAGE,
    lines: listedLines(contributions),
    warnings: [
      ...amountsWithNoField(book, lines, "foreign", { start: year.start, end: year.end, annual: true }),
      ...(contributions.length === 0 ? ["no posting on a foreign property allowance account falls in the tax year"] : []),
    ],
  };
}
