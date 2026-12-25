// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// itsa-records.js — which of a sole trader's records an Income Tax update or
// annual submission counts. The workbook puts every line on a month tab
// whatever its year, and HMRC's figures are for days, so the lines are settled
// here before any figure is worked out.

import { accountOfLongCode } from "../account-codes.js";
import { hasUnclearSide } from "../line-direction.js";
import { postedLines } from "../posting-status.js";
import { propertyAccount } from "../property-accounts.js";
import { parseDate } from "../scenario-loader.js";

const VAT_PERIOD_FIELD = "diya-gl:vatPeriodEnd";

/** The account that business entertainment is posted to in the Self Employed and Basic Sole Trader charts. */
export const ENTERTAINMENT_ACCOUNT = accountOfLongCode("se", "business-entertainment");

const isoDay = (value) => parseDate(value).toISOString().slice(0, 10);
const later = (a, b) => (a > b ? a : b);
const earlier = (a, b) => (a < b ? a : b);

/**
 * How a book's own year sits on a tax year.
 *
 * A year that ends on 31 March to 5 April is the tax year (s.7C ITTOIA 2005
 * treats the two as the same), so the book's year is the tax year whole: from
 * its first day when that is 1 to 5 April, to its last. Asked for another tax
 * year, its dates move by whole years. Any other year crosses two tax years,
 * so its days stand as they are, and it answers the quarters that it covers.
 * @param {Object} book - parsed book.toml
 * @param {number} startYear - the calendar year the tax year asked for opens in
 * @param {"standard"|"calendar"} quarterlyPeriodType
 * @returns {{isTaxYear: boolean, yearsMoved: number, from: string, to: string, bookStart: string, bookEnd: string}}
 */
export function bookYearOnTaxYear(book, startYear, quarterlyPeriodType) {
  const bookStart = isoDay(book.documentInfo.periodCoveredStart);
  const bookEnd = isoDay(book.documentInfo.periodCoveredEnd);
  const endDay = bookEnd.slice(5);
  const isTaxYear = endDay >= "03-31" && endDay <= "04-05";
  if (!isTaxYear) return { isTaxYear, yearsMoved: 0, from: bookStart, to: bookEnd, bookStart, bookEnd };
  const ownStartYear = Number(bookEnd.slice(0, 4)) - 1;
  const opens = later(bookStart, `${ownStartYear}-04-01`);
  return {
    isTaxYear,
    yearsMoved: startYear - ownStartYear,
    from: earlier(opens, `${ownStartYear}-04-06`),
    to: quarterlyPeriodType === "calendar" ? earlier(bookEnd, `${ownStartYear + 1}-03-31`) : bookEnd,
    bookStart,
    bookEnd,
  };
}

/**
 * A line that no figure of the answer holds.
 * @param {Object} line
 * @param {number} amount
 * @param {string} reason
 */
export function leftOutLine(line, amount, reason) {
  return {
    entryNumber: line.entryNumber ?? null,
    date: isoDay(line.postingDate),
    account: String(line.accountMainID),
    counterparty: line.detailComment ?? null,
    amount: Math.round(amount * 100) / 100,
    reason,
  };
}

/**
 * The posted lines whose day is in the year, and the ones that are not. A
 * line of a VAT return either side of the year is in no journal, so it is in
 * neither.
 * @param {Array} lines - parsed lines.jsonl entries
 * @param {{from: string, to: string}} year - from bookYearOnTaxYear
 * @returns {{counted: Array, outside: Array}}
 */
export function linesOfTheYear(lines, { from, to }) {
  const counted = [];
  const outside = [];
  for (const line of postedLines(lines)) {
    const day = line[VAT_PERIOD_FIELD] === undefined && line.postingDate !== undefined ? isoDay(line.postingDate) : null;
    if (day === null || (day >= from && day <= to)) counted.push(line);
    else if (!propertyAccount(String(line.accountMainID))) outside.push(line);
  }
  return { counted, outside };
}

const UNCLEAR_SIDE = {
  sales:
    "it is entered as a debit, and a sale is a credit. It is counted as a sale. If it is a refund, make it a credit note; if it is a sale, take the side off.",
  purchases:
    "it is entered as a credit, and a purchase is a debit. It is counted as a purchase. If it is a refund, make it a credit note; if it is a purchase, take the side off.",
};

/**
 * linesWithUnclearSide, each with the quarter its day falls in; one of a day
 * in no quarter of the year is left out.
 * @param {Array} lines
 * @param {function} quarterOf - a posting date's quarter, or null
 * @returns {Array}
 */
export function unclearSidesByQuarter(lines, quarterOf) {
  return lines
    .filter((line) => hasUnclearSide(line) && quarterOf(line.postingDate) !== null)
    .map((line) => ({ ...linesWithUnclearSide([line])[0], quarter: quarterOf(line.postingDate) }));
}

/**
 * The sales entered as a debit and the purchases entered as a credit, for an
 * answer to name before anything is sent.
 * @param {Array} lines - the lines that the answer counts
 * @returns {Array} each in the shape of leftOutLine
 */
export function linesWithUnclearSide(lines) {
  return lines.filter(hasUnclearSide).map((line) => leftOutLine(line, line.amount, UNCLEAR_SIDE[line.sourceJournalID]));
}
