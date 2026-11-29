// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-filings.js — the register of returns and accounts filed from a
// book (diya-gl:filings), and the lock a filing puts on the lines it was
// made from.
//
// A VAT filing locks the sales and purchases lines its return reads: those
// dated in a month of its period, and a line dated outside the year whose
// diya-gl:vatPeriodEnd falls in the period. An accounts filing locks every
// line dated in its period. A locked line cannot be changed or removed, and
// no line can be added in a locked period: the correction is a reversal and
// a replacement entry dated in a period still open, so the figures filed
// stay the figures the book holds for that period.

import { validateBook } from "./diya-gl-schema.js";

export const FILING_KINDS = ["vat", "accounts", "ct600"];

const KIND_NAMES = { vat: "VAT return", accounts: "accounts", ct600: "Company Tax Return" };

// The nine boxes a VAT filing's figures carry.
export const VAT_BOXES = ["box1", "box2", "box3", "box4", "box5", "box6", "box7", "box8", "box9"];

/** YYYY-MM-DD of a TOML date, a Date or a date string. */
export function isoDay(value) {
  if (value === undefined || value === null || value === "") return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

function isIsoDay(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function dayAfter(isoDate) {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

/**
 * The book's filings, each with its dates as YYYY-MM-DD.
 * @param {Object} book
 * @returns {Array<{kind: string, periodStart: string, periodEnd: string, filedDate: string, reference?: string, figures?: Object}>}
 */
export function filingsOf(book) {
  return (book?.["diya-gl:filings"] || []).map((filing) => ({
    ...filing,
    periodStart: isoDay(filing.periodStart),
    periodEnd: isoDay(filing.periodEnd),
    filedDate: isoDay(filing.filedDate),
  }));
}

/** How a message names a filing: what, for which period, when, and its reference. */
export function describeFiling(filing) {
  const reference = filing.reference ? `, reference ${filing.reference}` : "";
  return `the ${KIND_NAMES[filing.kind]} for ${filing.periodStart} to ${filing.periodEnd} filed ${filing.filedDate}${reference}`;
}

const monthOf = (isoDate) => isoDate.slice(0, 7);

function vatPeriodCovers(filing, line) {
  if (line.sourceJournalID !== "sales" && line.sourceJournalID !== "purchases") return false;
  const vatPeriodEnd = isoDay(line["diya-gl:vatPeriodEnd"]);
  if (vatPeriodEnd) return vatPeriodEnd >= filing.periodStart && vatPeriodEnd <= filing.periodEnd;
  const month = monthOf(isoDay(line.postingDate));
  return month >= monthOf(filing.periodStart) && month <= monthOf(filing.periodEnd);
}

function accountsPeriodCovers(filing, line) {
  const date = isoDay(line.postingDate);
  return date >= filing.periodStart && date <= filing.periodEnd;
}

const COVERS = { vat: vatPeriodCovers, accounts: accountsPeriodCovers };

/**
 * The filing that locks a line, or undefined when no filing does.
 * @param {Object} book
 * @param {Object} line
 * @returns {Object|undefined}
 */
export function lockingFiling(book, line) {
  return filingsOf(book).find((filing) => COVERS[filing.kind]?.(filing, line));
}

/**
 * The first day after every filing that locks the line, inside the book's
 * period: the day a reversal of that line can be dated. Null when the
 * filings lock the line to the end of the book's period.
 * @param {Object} book
 * @param {Object} line
 * @returns {string|null}
 */
export function firstOpenDayFor(book, line) {
  const periodEnd = isoDay(book?.documentInfo?.periodCoveredEnd);
  let day = null;
  for (const filing of filingsOf(book)) {
    if (!COVERS[filing.kind]?.(filing, line)) continue;
    const after = dayAfter(filing.periodEnd);
    if (day === null || after > day) day = after;
  }
  if (day === null) return null;
  return periodEnd && day > periodEnd ? null : day;
}

/** An edit refused because a filing locks the line it would change. */
export class LockedPeriodError extends Error {
  constructor(message, { entryNumber, filing, openDay }) {
    super(message);
    this.name = "LockedPeriodError";
    this.entryNumber = entryNumber;
    this.filing = filing;
    this.openDay = openDay;
  }
}

/**
 * Throw when a filing locks a line an edit would change or remove.
 * @param {Object} book
 * @param {Object} line - the line as it stands before the edit
 * @param {string} edit - the edit's name, for the message
 */
export function refuseLockedLine(book, line, edit) {
  const filing = lockingFiling(book, line);
  if (!filing) return;
  const openDay = firstOpenDayFor(book, line);
  const correction = openDay
    ? `reverse it with reverseEntry dated ${openDay} or later and enter the replacement in that period`
    : "the book's whole period is filed, so the correction belongs in the next year's book";
  throw new LockedPeriodError(`${edit} refuses ${line.entryNumber}: it is locked by ${describeFiling(filing)}; ${correction}`, {
    entryNumber: line.entryNumber,
    filing,
    openDay,
  });
}

/**
 * Throw when a filing locks the period a new line would be added in.
 * @param {Object} book
 * @param {Object} line - the line to add
 * @param {string} edit - the edit's name, for the message
 */
export function refuseLockedAddition(book, line, edit) {
  const filing = lockingFiling(book, line);
  if (!filing) return;
  throw new LockedPeriodError(
    `${edit} refuses ${line.entryNumber}: ${isoDay(line.postingDate)} is in a period locked by ${describeFiling(filing)}; date it in a period still open`,
    { entryNumber: line.entryNumber, filing, openDay: firstOpenDayFor(book, line) },
  );
}

/**
 * Record a filing in the book's register: a book edit, returning the new
 * book. Refuses a second filing of the same kind whose period overlaps one
 * already recorded, and a VAT filing whose figures are not the nine boxes.
 * @param {Object} book
 * @param {Array} lines - unused; a book edit takes (book, lines, params) like a line edit
 * @param {{kind: string, periodStart: string, periodEnd: string, filedDate: string, reference?: string, figures?: Object}} params
 * @returns {Object} the book with the filing appended to diya-gl:filings
 */
export function recordFiling(book, lines, params) {
  const { kind, periodStart, periodEnd, filedDate, reference, figures } = params;
  if (!FILING_KINDS.includes(kind)) throw new Error(`recordFiling expects kind one of ${FILING_KINDS.join(", ")}, got "${kind}"`);
  for (const [name, value] of Object.entries({ periodStart, periodEnd, filedDate })) {
    if (!isIsoDay(value)) throw new Error(`recordFiling expects ${name} as YYYY-MM-DD, got "${value}"`);
  }
  if (periodEnd < periodStart) throw new Error(`recordFiling refuses a period that ends (${periodEnd}) before it starts (${periodStart})`);
  if (filedDate < periodEnd) throw new Error(`recordFiling refuses a filing dated ${filedDate}, before its period ends on ${periodEnd}`);
  if (kind === "vat" && figures !== undefined) {
    const missing = VAT_BOXES.filter((box) => typeof figures[box] !== "number");
    const extra = Object.keys(figures).filter((name) => !VAT_BOXES.includes(name));
    if (missing.length > 0 || extra.length > 0) {
      throw new Error(`recordFiling expects a VAT filing's figures to be box1 to box9, each a number`);
    }
  }
  const overlapping = filingsOf(book).find(
    (filing) => filing.kind === kind && filing.periodStart <= periodEnd && periodStart <= filing.periodEnd,
  );
  if (overlapping) throw new Error(`recordFiling refuses a filing that overlaps ${describeFiling(overlapping)}`);
  const filing = { kind, periodStart, periodEnd, filedDate };
  if (reference !== undefined && reference !== "") filing.reference = String(reference);
  if (figures !== undefined) filing.figures = { ...figures };
  const recorded = { ...book, "diya-gl:filings": [...(book["diya-gl:filings"] || []), filing] };
  const { valid, errors } = validateBook(recorded);
  if (!valid) throw new Error(`recordFiling would make the book invalid: ${errors.join("; ")}`);
  return recorded;
}
