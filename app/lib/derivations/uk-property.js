// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// uk-property.js — the two UK property answers HMRC's Property Business API
// takes from a sole trader's book. deriveUkPropertyPeriod answers one
// period's income and expenses; deriveUkPropertyAnnual answers the year's
// adjustments and allowances the book can show.
//
// A book names the HMRC field a UK property account feeds with the account's
// diya-gl:ukPropertyField, in HMRC's own dotted names (income.periodAmount,
// expenses.repairsAndMaintenance, allowances.costOfReplacingDomesticItems).
// Lines posted through the sales and purchases journals to a named account
// are summed net of VAT, and each field is rounded once, on its total. A
// proposed or cancelled line is left out. A field with no posting is omitted,
// never sent as a zero. Elections and facts about the landlord (the property income
// allowance, non-resident landlord, rent a room jointly let) are not in a
// ledger; they are listed under leftToPage. The residential finance cost
// brought forward is last year's figure, so the caller gives it.

import { postedLines } from "../posting-status.js";
import { productOf } from "../product-workbook.js";
import { PROPERTIES_FIELD, PROPERTY_REF_FIELD, UK_PROPERTY_ACCOUNT_FIELD, propertyAccount } from "../property-accounts.js";
import { signedAmount } from "../scenario-extractor.js";

export const PERIOD_INCOME_FIELDS = [
  "periodAmount",
  "premiumsOfLeaseGrant",
  "reversePremiums",
  "otherIncome",
  "taxDeducted",
  "rentARoom.rentsReceived",
].map((name) => `income.${name}`);

export const PERIOD_EXPENSE_FIELDS = [
  "premisesRunningCosts",
  "repairsAndMaintenance",
  "financialCosts",
  "professionalFees",
  "costOfServices",
  "other",
  "residentialFinancialCost",
  "travelCosts",
  "consolidatedExpenses",
].map((name) => `expenses.${name}`);

export const ANNUAL_ADJUSTMENT_FIELDS = [
  "balancingCharge",
  "privateUseAdjustment",
  "businessPremisesRenovationAllowanceBalancingCharges",
].map((name) => `adjustments.${name}`);

export const ANNUAL_ALLOWANCE_FIELDS = [
  "annualInvestmentAllowance",
  "businessPremisesRenovationAllowance",
  "otherCapitalAllowance",
  "costOfReplacingDomesticItems",
  "zeroEmissionsCarAllowance",
].map((name) => `allowances.${name}`);

export const PERIOD_FIELDS = [...PERIOD_INCOME_FIELDS, ...PERIOD_EXPENSE_FIELDS];
export const ANNUAL_FIELDS = [...ANNUAL_ADJUSTMENT_FIELDS, ...ANNUAL_ALLOWANCE_FIELDS];
export const UK_PROPERTY_FIELDS = [...PERIOD_FIELDS, ...ANNUAL_FIELDS];

// What the annual submission asks that no posting can answer.
export const ANNUAL_LEFT_TO_PAGE = [
  {
    field: "allowances.propertyIncomeAllowance",
    reason: "an election between the property income allowance and itemised expenses, made by the landlord.",
  },
  { field: "adjustments.nonResidentLandlord", reason: "a fact about the landlord's residence, not a ledger figure." },
  { field: "adjustments.rentARoom.jointlyLet", reason: "a fact about how the room is let, not a ledger figure." },
];

const ONE_TOTAL = "expenses.consolidatedExpenses";
const COST_BROUGHT_FORWARD = "expenses.residentialFinancialCostsCarriedForward";

// HMRC takes one total of expenses beside these two, because their tax relief
// is worked out apart from the profit, and beside no other expense.
const TAKEN_BESIDE_ONE_TOTAL = ["expenses.residentialFinancialCost", COST_BROUGHT_FORWARD];

// HMRC's service guide gives the one total to a landlord whose UK property
// income for the year is under this; its API does not check it.
export const ONE_TOTAL_INCOME_LIMIT = 90000;

// What the landlord receives for letting. Tax taken off the rent is no income.
const RECEIPT_FIELDS = PERIOD_INCOME_FIELDS.filter((field) => field !== "income.taxDeducted");

const PERIOD_FIELD_SLOTS = [...PERIOD_FIELDS, COST_BROUGHT_FORWARD];

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const TAX_YEAR_LABEL = /^(\d{4})-(\d{2})$/;
const OPENING_BALANCE_PREFIX = "OB-";

function round2(value) {
  return Math.round(value * 100) / 100;
}

function setPath(target, path, value) {
  const parts = path.split(".");
  let node = target;
  for (const part of parts.slice(0, -1)) node = node[part] ??= {};
  node[parts.at(-1)] = value;
}

function requirePropertyBook(book, lines, caller) {
  if (!book || !lines) throw new Error(`${caller} requires a book and its lines`);
  const product = productOf(book);
  if (product === "ltd") {
    throw new Error(`The book is a "ltd" book; UK property income is an individual's, so ${caller} reads a sole trader book`);
  }
}

// Account id -> HMRC field, from the book's own chart. The trade figures count
// every line on a trade account, so a property field on one is refused.
function accountFields(book) {
  const fields = new Map();
  for (const journal of ["sales", "purchases"]) {
    for (const [id, account] of Object.entries(book.accounts?.[journal] || {})) {
      const field = account[UK_PROPERTY_ACCOUNT_FIELD];
      if (field === undefined) continue;
      if (propertyAccount(id)?.location !== "uk") {
        throw new Error(
          `account ${id} names ${UK_PROPERTY_ACCOUNT_FIELD} "${field}", and it is not a UK property account, ` +
            "so its lines are counted elsewhere too; post them to the property accounts",
        );
      }
      if (!UK_PROPERTY_FIELDS.includes(field)) {
        throw new Error(`account ${id} names ${UK_PROPERTY_ACCOUNT_FIELD} "${field}", which is not a UK property field`);
      }
      fields.set(id, field);
    }
  }
  return fields;
}

function netAmount(line) {
  return signedAmount(line) / (1 + (line.taxRate || 0));
}

// Each posting on an account that feeds one of the fields, inside [start, end].
// Its net amount is unrounded.
function contributionsBetween(book, lines, fieldsWanted, start, end) {
  const fields = accountFields(book);
  const contributions = [];
  for (const line of postedLines(lines)) {
    if (line.sourceJournalID !== "sales" && line.sourceJournalID !== "purchases") continue;
    if (String(line.documentReference || "").startsWith(OPENING_BALANCE_PREFIX)) continue;
    const field = fields.get(String(line.accountMainID));
    if (!field || !fieldsWanted.includes(field)) continue;
    if (line.postingDate < start || line.postingDate > end) continue;
    contributions.push({
      entryNumber: line.entryNumber,
      date: line.postingDate,
      account: String(line.accountMainID),
      field,
      propertyRef: line[PROPERTY_REF_FIELD] ?? null,
      reference: line.documentReference ?? null,
      counterparty: line.detailComment ?? null,
      net: netAmount(line),
    });
  }
  return contributions;
}

function sumOf(contributions) {
  return round2(contributions.reduce((total, { net }) => total + net, 0));
}

// The lines an answer lists, each with its amount to the penny.
function listed(contributions) {
  return contributions.map(({ net, ...entry }) => ({ ...entry, amount: round2(net) }));
}

function figuresOf(contributions, fieldsWanted) {
  const present = fieldsWanted.filter((field) => contributions.some((entry) => entry.field === field));
  const figures = {};
  for (const field of present) setPath(figures, field, sumOf(contributions.filter((entry) => entry.field === field)));
  return { figures, present };
}

// The first day of the year whose fourth quarterly update ends on a day:
// 5 April for the standard periods, 31 March for the calendar ones. Undefined
// for a day that ends an earlier update.
function firstDayOfYearEndingOn(isoDay) {
  const year = Number(isoDay.slice(0, 4)) - 1;
  if (isoDay.endsWith("-04-05")) return `${year}-04-06`;
  if (isoDay.endsWith("-03-31")) return `${year}-04-01`;
  return undefined;
}

// The jointly let properties whose expenses the register keeps for the fourth
// update, by reference.
function propertiesWithExpensesAtYearEnd(book) {
  return new Map(
    (book[PROPERTIES_FIELD] ?? [])
      .filter((property) => property.jointlyLet === true && property.expensesAtYearEnd === true)
      .map((property) => [property.propertyRef, property]),
  );
}

function pounds(value) {
  return `£${value.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/**
 * One period of HMRC's UK property income and expenses from a sole trader
 * book whose chart names the property accounts. The answer is the period's
 * own figures; a cumulative year's running total is the same call with the
 * period starting on 6 April.
 *
 * The expenses of a jointly let property that the register marks
 * expensesAtYearEnd stay out of every period but the one that ends on the
 * year's last day (5 April, or 31 March for calendar periods). That period
 * takes the whole year's, whichever day it starts on.
 * @param {Object} book - parsed book.toml
 * @param {Array} lines - parsed lines.jsonl entries
 * @param {{periodStartDate: string, periodEndDate: string, residentialFinancialCostsCarriedForward?: number}} params -
 *   the period, both ends inclusive, as YYYY-MM-DD, and the residential finance costs brought forward from last year
 * @returns {Object} { periodDates, income, expenses, fieldSlots, omitted, lines, heldToYearEnd, oneTotal, warnings }:
 *   heldToYearEnd is the period's expense lines that wait for the fourth update; oneTotal is
 *   { offered, incomeForYear, incomeLimit }, whether the year's income lets the landlord send one total of expenses
 */
export function deriveUkPropertyPeriod(
  book,
  lines,
  { periodStartDate, periodEndDate, residentialFinancialCostsCarriedForward: costBroughtForward } = {},
) {
  requirePropertyBook(book, lines, "deriveUkPropertyPeriod");
  if (!ISO_DAY.test(periodStartDate ?? "") || !ISO_DAY.test(periodEndDate ?? "")) {
    throw new Error("periodStartDate and periodEndDate must be YYYY-MM-DD days");
  }
  if (periodStartDate > periodEndDate) throw new Error(`the period starts ${periodStartDate}, after it ends ${periodEndDate}`);

  if (costBroughtForward !== undefined && !(Number.isFinite(costBroughtForward) && costBroughtForward >= 0)) {
    throw new Error(`residentialFinancialCostsCarriedForward must be an amount of nil or more, not "${costBroughtForward}"`);
  }

  const atYearEnd = propertiesWithExpensesAtYearEnd(book);
  const waits = ({ field, propertyRef }) => field.startsWith("expenses.") && atYearEnd.has(propertyRef);
  const inPeriod = contributionsBetween(book, lines, PERIOD_FIELDS, periodStartDate, periodEndDate);
  const yearStart = firstDayOfYearEndingOn(periodEndDate);
  const heldToYearEnd = yearStart ? [] : inPeriod.filter(waits);
  const contributions = yearStart
    ? contributionsBetween(book, lines, PERIOD_FIELDS, yearStart < periodStartDate ? yearStart : periodStartDate, periodEndDate).filter(
        (entry) => entry.date >= periodStartDate || waits(entry),
      )
    : inPeriod.filter((entry) => !waits(entry));

  const { figures, present } = figuresOf(contributions, PERIOD_FIELDS);
  if (costBroughtForward !== undefined) {
    setPath(figures, COST_BROUGHT_FORWARD, round2(costBroughtForward));
    present.push(COST_BROUGHT_FORWARD);
  }
  const single = present.filter((field) => field.startsWith("expenses.") && field !== ONE_TOTAL && !TAKEN_BESIDE_ONE_TOTAL.includes(field));
  if (present.includes(ONE_TOTAL) && single.length > 0) {
    throw new Error(
      `the period carries one total of expenses (${ONE_TOTAL}) and single expenses (${single.join(", ")}); ` +
        "HMRC takes the total beside the residential finance costs alone",
    );
  }

  const taxYear = taxYearLabelOf(periodEndDate);
  const { start, end } = taxYearBounds(taxYear);
  const incomeForYear = sumOf(contributionsBetween(book, lines, RECEIPT_FIELDS, start, end));
  const offered = incomeForYear < ONE_TOTAL_INCOME_LIMIT;

  const warnings = [];
  if (contributions.length === 0 && heldToYearEnd.length === 0) warnings.push("no posting on a UK property account falls in the period");
  for (const [propertyRef, { name }] of atYearEnd) {
    const held = heldToYearEnd.filter((entry) => entry.propertyRef === propertyRef);
    if (held.length > 0) warnings.push(`${pounds(sumOf(held))} of expenses on ${name} waits for the year's fourth update`);
  }
  if (!offered && contributionsBetween(book, lines, [ONE_TOTAL], start, end).length > 0) {
    warnings.push(
      `UK property income for ${taxYear} is ${pounds(incomeForYear)}, and one total of expenses is for income under ` +
        `${pounds(ONE_TOTAL_INCOME_LIMIT)}; post each expense to its own account`,
    );
  }

  return {
    periodDates: { periodStartDate, periodEndDate },
    income: figures.income ?? {},
    expenses: figures.expenses ?? {},
    fieldSlots: PERIOD_FIELD_SLOTS,
    omitted: PERIOD_FIELD_SLOTS.filter((field) => !present.includes(field)),
    lines: listed(contributions),
    heldToYearEnd: listed(heldToYearEnd),
    oneTotal: { offered, incomeForYear, incomeLimit: ONE_TOTAL_INCOME_LIMIT },
    warnings,
  };
}

function taxYearBounds(label) {
  const match = TAX_YEAR_LABEL.exec(label ?? "");
  if (!match) throw new Error(`taxYear must look like 2025-26, not "${label}"`);
  const start = Number(match[1]);
  if (String(start + 1).slice(-2) !== match[2]) throw new Error(`taxYear "${label}" does not name two consecutive years`);
  return { start: `${start}-04-06`, end: `${start + 1}-04-05` };
}

// The tax year (6 April to 5 April) a day falls in.
function taxYearLabelOf(isoDay) {
  const [year, month, day] = isoDay.split("-").map(Number);
  const start = month > 4 || (month === 4 && day >= 6) ? year : year - 1;
  return `${start}-${String(start + 1).slice(-2)}`;
}

/**
 * The year's adjustments and allowances for HMRC's UK property annual
 * submission, from a sole trader book whose chart names the accounts. The
 * year defaults to the one the book's period end falls in.
 * @param {Object} book - parsed book.toml
 * @param {Array} lines - parsed lines.jsonl entries
 * @param {{taxYear?: string}} [params] - taxYear as 2025-26
 * @returns {Object} { taxYear, adjustments, allowances, fieldSlots, omitted, leftToPage, lines, warnings }
 */
export function deriveUkPropertyAnnual(book, lines, { taxYear } = {}) {
  requirePropertyBook(book, lines, "deriveUkPropertyAnnual");
  const label =
    taxYear ?? (book.documentInfo?.periodCoveredEnd ? taxYearLabelOf(String(book.documentInfo.periodCoveredEnd).slice(0, 10)) : undefined);
  if (!label) throw new Error("the book declares no period end, so taxYear is required");
  const { start, end } = taxYearBounds(label);

  const contributions = contributionsBetween(book, lines, ANNUAL_FIELDS, start, end);
  const { figures, present } = figuresOf(contributions, ANNUAL_FIELDS);
  return {
    taxYear: label,
    adjustments: figures.adjustments ?? {},
    allowances: figures.allowances ?? {},
    fieldSlots: ANNUAL_FIELDS,
    omitted: ANNUAL_FIELDS.filter((field) => !present.includes(field)),
    leftToPage: ANNUAL_LEFT_TO_PAGE,
    lines: listed(contributions),
    warnings: contributions.length === 0 ? ["no posting on a UK property account falls in the tax year"] : [],
  };
}
