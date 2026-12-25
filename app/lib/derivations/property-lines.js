// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// property-lines.js — what the UK and the foreign property answers both ask of
// a line: how much of it is the rent or the cost, and how much is VAT;
// whether it stands where its account and its property say; and whether an
// HMRC field takes it.

import { VAT_RATE } from "../calculators/ltd.js";
import { flatRateSchemeOf } from "../flat-rate-scheme.js";
import { postedLines } from "../posting-status.js";
import {
  FOREIGN_PROPERTY_ACCOUNT_FIELD,
  PROPERTIES_FIELD,
  PROPERTY_CHARTS,
  PROPERTY_REF_FIELD,
  UK_PROPERTY_ACCOUNT_FIELD,
  propertyAccount,
} from "../property-accounts.js";
import { flatRateOf, isStraddlingLine, lineVatMarks, signedAmount } from "../scenario-extractor.js";
import { accountNameOf } from "../book-checks/account-names.js";

const REDUCED_VAT_RATE = 0.05;
const CODES_WITH_VAT = ["S", "R"];

/**
 * The amount of a line that Income Tax counts, for the lines of one book. It
 * follows the trade's lines: a business that is not VAT registered counts the
 * whole amount, because it reclaims no VAT. A registered one counts the amount
 * without the VAT that the line states, or that its code and rate give, and a
 * line with no code is standard rated, as on the VAT return.
 * @param {Object} book - parsed book.toml
 * @returns {(line: Object) => number} unrounded, and negative for a credit note
 */
export function netAmountIn(book) {
  if (book.entityInformation?.["diya-gl:vatRegistered"] !== true) return signedAmount;
  const scheme = flatRateSchemeOf(book);
  return (line) => {
    const gross = signedAmount(line);
    const marks = lineVatMarks(line, flatRateOf(line, scheme, { straddling: isStraddlingLine(line) }));
    if (marks.vat_exempt || marks.flat_rate_purchase) return gross;
    if (marks.stated_vat !== undefined) return gross - marks.stated_vat;
    if (marks.flat_rate_percent !== undefined) return gross * (1 - marks.flat_rate_percent / 100);
    const code = line.taxCode ?? "S";
    if (!CODES_WITH_VAT.includes(code)) return gross;
    const rate = typeof line.taxRate === "number" ? line.taxRate : code === "R" ? REDUCED_VAT_RATE : VAT_RATE;
    return gross / (1 + rate);
  };
}

const TAG_OF_LOCATION = { uk: UK_PROPERTY_ACCOUNT_FIELD, foreign: FOREIGN_PROPERTY_ACCOUNT_FIELD };
const JOURNALS = ["sales", "purchases"];
const OPENING_BALANCE_PREFIX = "OB-";

/** Whether a field goes with the annual submission, and not with the quarterly updates. */
export function isAnnualField(field) {
  return field.startsWith("adjustments.") || field.startsWith("allowances.");
}

/** The items under each key, in the order the keys come. */
export function groupedBy(items, keyOf) {
  const groups = new Map();
  for (const item of items) {
    const key = keyOf(item);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return groups;
}

const entriesOf = (lines) => lines.map(({ entryNumber }) => entryNumber).join(", ");

function pounds(value) {
  const amount = Math.abs(value).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${value < 0 ? "-" : ""}£${amount}`;
}

function linesOnAccounts(lines, location, start, end) {
  return postedLines(lines).filter(
    (line) =>
      JOURNALS.includes(line.sourceJournalID) &&
      propertyAccount(line.accountMainID)?.location === location &&
      !String(line.documentReference || "").startsWith(OPENING_BALANCE_PREFIX) &&
      line.postingDate >= start &&
      line.postingDate <= end,
  );
}

/**
 * The property the register gives a line, when it is on the other side of the
 * line's account: a foreign property on a UK account, or the reverse.
 * @param {Object} book - parsed book.toml
 * @param {Object} line - a lines.jsonl entry
 * @returns {Object|undefined}
 */
export function propertyOnOtherSide(book, line) {
  const account = propertyAccount(line.accountMainID);
  const property = (book[PROPERTIES_FIELD] ?? []).find(({ propertyRef }) => propertyRef === line[PROPERTY_REF_FIELD]);
  return account && property && property.location !== account.location ? property : undefined;
}

/**
 * Refuses a line that would put a wrong amount in the property figures: one
 * in the journal its account does not belong to, and one that names a property
 * on the other side.
 * @param {Object} book - parsed book.toml
 * @param {Array} lines - parsed lines.jsonl entries
 * @param {"uk"|"foreign"} location
 * @param {string} start - YYYY-MM-DD, inclusive
 * @param {string} end - YYYY-MM-DD, inclusive
 */
export function refuseMisplacedLines(book, lines, location, start, end) {
  const mine = linesOnAccounts(lines, location, start, end);
  const misfiled = mine.filter((line) => propertyAccount(line.accountMainID).table !== line.sourceJournalID);
  if (misfiled.length > 0) {
    throw new Error(
      `property entries are in the wrong journal: ${entriesOf(misfiled)}. Rents go in the sales journal and costs in the purchases journal. ` +
        "Record money given back as a credit note in the journal of the rent or the cost it takes from",
    );
  }
  const across = mine.filter((line) => propertyOnOtherSide(book, line));
  if (across.length > 0) {
    throw new Error(
      location === "uk"
        ? `UK property entries name a foreign property: ${entriesOf(across)}. ` +
            "Post them to the foreign property accounts, or name the UK property they belong to"
        : `foreign property entries name a UK property: ${entriesOf(across)}. ` +
            "Post them to the UK property accounts, or name the foreign property they belong to",
    );
  }
}

/**
 * The property accounts of a book's chart that name no HMRC field, so no
 * answer takes the lines on them.
 * @param {Object} book - parsed book.toml
 * @param {string|number} code
 * @returns {boolean}
 */
export function namesNoField(book, code) {
  const account = propertyAccount(code);
  return account !== undefined && book.accounts?.[account.table]?.[code]?.[TAG_OF_LOCATION[account.location]] === undefined;
}

/**
 * One warning for each property account that holds lines and names no HMRC
 * field, with the amount that no figure takes.
 * @param {Object} book - parsed book.toml
 * @param {Array} lines - parsed lines.jsonl entries
 * @param {"uk"|"foreign"} location
 * @param {{start: string, end: string, annual: boolean}} answer - its days, and whether it is the annual submission
 * @returns {string[]}
 */
export function amountsWithNoField(book, lines, location, { start, end, annual }) {
  const netAmount = netAmountIn(book);
  const byAccount = groupedBy(
    linesOnAccounts(lines, location, start, end).filter((line) => namesNoField(book, line.accountMainID)),
    (line) => String(line.accountMainID),
  );
  return [...byAccount]
    .filter(([code]) => {
      const { table } = propertyAccount(code);
      return isAnnualField(PROPERTY_CHARTS[location][table][code][TAG_OF_LOCATION[location]]) === annual;
    })
    .map(([code, on]) => {
      const total = Math.round(on.reduce((sum, line) => sum + netAmount(line), 0) * 100) / 100;
      return `${pounds(total)} on account ${accountNameOf(book, code)} is in no figure, because the account names no HMRC field: ${entriesOf(on)}`;
    });
}

const RESIDENTIAL_COST = "expenses.residentialFinancialCost";
const FIRST_YEAR_OF_NEGATIVE_EXPENSES = 2024;

/**
 * Refuses a total under nil in a field where HMRC takes none. Its Property
 * Business API takes an expense down to -99,999,999,999.99 from 2024-25, and
 * nothing under 0 in an income, a residential finance cost, an adjustment, an
 * allowance or an earlier year's expense.
 * @param {Array<{name: string, field: string, total: number, lines: Array<{entryNumber: string}>}>} totals
 * @param {number} startYear - the year the tax year starts in
 */
export function refuseTotalsUnderNil(totals, startYear) {
  const takesNegative = (field) =>
    field.startsWith("expenses.") && field !== RESIDENTIAL_COST && startYear >= FIRST_YEAR_OF_NEGATIVE_EXPENSES;
  const under = totals.filter(({ field, total }) => total < 0 && !takesNegative(field));
  if (under.length === 0) return;
  const named = under.map(({ name, total, lines }) => `${name} comes to ${pounds(total)} (${entriesOf(lines)})`);
  throw new Error(`${named.join("; ")}. HMRC takes no amount under nil there. Check these entries and the year each one belongs to`);
}
