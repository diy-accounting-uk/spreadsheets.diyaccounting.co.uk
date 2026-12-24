// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// property-year.js — the days that a property update and the annual
// submission take, for UK and for foreign property.
//
// A landlord's accounts can end on 31 March. HMRC's UK property notes
// (https://www.gov.uk/government/publications/self-assessment-uk-property-sa105):
// "if your accounting year ends on or between 31 March to 4 April, you can
// treat your accounting year as if it ends on 5 April". Its guide to quarterly
// updates gives such a landlord the calendar update periods, 1 April to 30
// June, 30 September, 31 December and 31 March
// (https://www.gov.uk/guidance/use-making-tax-digital-for-income-tax/send-quarterly-updates).
// So a book's own year stands for the tax year, and a line in the first five
// days of April is in the year whose book holds it, once.

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const TAX_YEAR_LABEL = /^(\d{4})-(\d{2})$/;

const isoDay = (value) => (value instanceof Date ? value.toISOString() : String(value)).slice(0, 10);

function dayAfter(day) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return isoDay(date);
}

const taxYearLabel = (startYear) => `${startYear}-${String(startYear + 1).slice(-2)}`;

// The year a tax year starts in, for the tax year (6 April to 5 April) a day falls in.
function taxYearStartOf(day) {
  const year = Number(day.slice(0, 4));
  return day.slice(5) >= "04-06" ? year : year - 1;
}

function taxYearStartFromLabel(label) {
  const match = TAX_YEAR_LABEL.exec(label ?? "");
  if (!match) throw new Error(`taxYear must look like 2025-26, not "${label}"`);
  const startYear = Number(match[1]);
  if (taxYearLabel(startYear) !== label) throw new Error(`taxYear "${label}" does not name two consecutive years`);
  return startYear;
}

// The book's year that stands for the tax year, first and last day.
function yearOfBook(book, startYear) {
  const end = book.documentInfo?.periodCoveredEnd;
  const endDay = end === undefined ? "04-05" : isoDay(end).slice(5);
  const lastDay = endDay >= "03-31" && endDay <= "04-04" ? endDay : "04-05";
  return { start: dayAfter(`${startYear}-${lastDay}`), end: `${startYear + 1}-${lastDay}` };
}

/**
 * The days of the annual submission for a tax year.
 * @param {Object} book - parsed book.toml
 * @param {string} [taxYear] - as 2025-26; the default is the year the book's period end falls in
 * @returns {{taxYear: string, startYear: number, start: string, end: string}}
 */
export function propertyYear(book, taxYear) {
  const periodEnd = book.documentInfo?.periodCoveredEnd;
  if (!taxYear && !periodEnd) throw new Error("the book declares no period end, so taxYear is required");
  const startYear = taxYear ? taxYearStartFromLabel(taxYear) : taxYearStartOf(isoDay(periodEnd));
  return { taxYear: taxYearLabel(startYear), startYear, ...yearOfBook(book, startYear) };
}

/**
 * The days a quarterly update takes. An update that opens the year reaches
 * back to the first day of the book's year, and one that closes it reaches on
 * to the last, so that no line of the book falls between 31 March and 5 April.
 * @param {Object} book - parsed book.toml
 * @param {{periodStartDate: string, periodEndDate: string}} period - YYYY-MM-DD, both ends inclusive
 * @returns {{taxYear: string, startYear: number, year: {start: string, end: string}, start: string, end: string,
 *   closesYear: boolean, yearOpened: string}} year is the book's year; start and end are the days to take; yearOpened is
 *   the first day of the updates that this one follows
 */
export function propertyUpdate(book, { periodStartDate, periodEndDate }) {
  if (!ISO_DAY.test(periodStartDate ?? "") || !ISO_DAY.test(periodEndDate ?? "")) {
    throw new Error("periodStartDate and periodEndDate must be YYYY-MM-DD days");
  }
  if (periodStartDate > periodEndDate) throw new Error(`the period starts ${periodStartDate}, after it ends ${periodEndDate}`);
  const startYear = taxYearStartOf(periodEndDate);
  const taxYear = taxYearLabel(startYear);
  const calendarStart = `${startYear}-04-01`;
  if (periodStartDate < calendarStart) {
    throw new Error(`the period starts ${periodStartDate}, before the tax year ${taxYear} that it ends in`);
  }

  const year = yearOfBook(book, startYear);
  const calendarEnd = `${startYear + 1}-03-31`;
  const opensYear = periodStartDate <= `${startYear}-04-06`;
  const closesYear = periodEndDate >= calendarEnd && [calendarEnd, year.end, `${startYear + 1}-04-05`].includes(periodEndDate);
  const earliest = (...days) => days.sort()[0];
  return {
    taxYear,
    startYear,
    year,
    start: opensYear ? earliest(periodStartDate, year.start) : periodStartDate,
    end: closesYear && year.end > periodEndDate ? year.end : periodEndDate,
    closesYear,
    yearOpened: opensYear ? earliest(periodStartDate, year.start) : periodEndDate === calendarEnd ? calendarStart : year.start,
  };
}

/**
 * The words that name each line an update takes from outside the dates asked for.
 * @param {Array<{entryNumber: string, date: string}>} lines - the lines of the answer
 * @param {Object} update - what propertyUpdate gave
 * @param {{periodStartDate: string, periodEndDate: string}} period - the dates asked for
 * @returns {string[]} one warning, or none
 */
export function linesBetweenYearEnds(lines, update, { periodStartDate, periodEndDate }) {
  const reached = lines.filter(
    ({ date }) =>
      (date > periodEndDate && date <= update.end) || (update.start < periodStartDate && date >= update.start && date < periodStartDate),
  );
  if (reached.length === 0) return [];
  const named = reached.map(({ entryNumber, date }) => `${entryNumber} (${date})`).join(", ");
  return [`the book's year runs from ${update.year.start} to ${update.year.end}, so this update also takes ${named}`];
}
