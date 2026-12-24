// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// year-lines.js — which of a book's lines the figures of its year count. The
// sheets put a line on the month tab its date names, whatever the year, so a
// line dated outside the book's year would land in the same month of this
// one. A DIYA-GL book's figures leave such a line out. The figures read from
// a workbook or a package are the workbook's own, which counts it.

import { leftOutLine, linesOfTheYear } from "./calculators/itsa-records.js";
import { postedLines } from "./posting-status.js";
import { isOpeningBalanceLine, signedAmount } from "./scenario-extractor.js";

// A symbol, so that a copy of the book made in memory keeps the mark and no
// saved file carries it: once saved, the book is a DIYA-GL book.
const READ_FROM_WORKBOOK = Symbol.for("diya-gl:readFromWorkbook");

/** The book, marked as read from a workbook's own sheets. */
export function asReadFromWorkbook(book) {
  return { ...book, [READ_FROM_WORKBOOK]: true };
}

export function isReadFromWorkbook(book) {
  return book?.[READ_FROM_WORKBOOK] === true;
}

const JOURNALS_HELD_TO_THE_YEAR = new Set(["sales", "purchases", "bank", "journal"]);

// The posted sales, purchases, bank and journal lines dated outside the
// book's year. An opening balance stands whatever its date, and a line that
// names its VAT period end is outside the year on purpose (linesOfTheYear).
function datedOutside(book, lines) {
  const { periodCoveredStart: from, periodCoveredEnd: to } = book?.documentInfo ?? {};
  if (!from || !to) return [];
  const counted = new Set(linesOfTheYear(lines, { from: isoDay(from), to: isoDay(to) }).counted);
  return postedLines(lines).filter(
    (line) => !counted.has(line) && JOURNALS_HELD_TO_THE_YEAR.has(line.sourceJournalID) && !isOpeningBalanceLine(line),
  );
}

function isoDay(value) {
  return new Date(value).toISOString().slice(0, 10);
}

/**
 * The lines that the figures of the book's year take: every line of a book
 * read from a workbook, and all but the ones dated outside the year of any
 * other.
 * @param {Object} book
 * @param {Array} lines
 * @returns {Array}
 */
export function linesTheYearCounts(book, lines) {
  if (isReadFromWorkbook(book)) return lines;
  const outside = new Set(datedOutside(book, lines));
  return outside.size === 0 ? lines : lines.filter((line) => !outside.has(line));
}

/**
 * The lines dated outside the book's year, for a form or a report to name.
 * @param {Object} book
 * @param {Array} lines
 * @returns {{leftOut: Array<{entryNumber: string|null, date: string, account: string, counterparty: string|null, amount: number, reason: string}>, warnings: Array}}
 *   leftOut holds the lines that no figure of the year counts; warnings holds
 *   the same shape for a book read from a workbook, whose figures count them
 */
export function linesOutsideYear(book, lines) {
  const outside = datedOutside(book, lines);
  if (isReadFromWorkbook(book)) return { leftOut: [], warnings: outside.map((line) => leftOutLine(line, signedAmount(line), COUNTED)) };
  return { leftOut: outside.map((line) => leftOutLine(line, signedAmount(line), LEFT_OUT)), warnings: [] };
}

const LEFT_OUT = "its date is outside the book's year, so it is in no figure of this year.";
const COUNTED = "its date is outside the workbook's year, and the workbook counts it in the month of its tab.";
