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
//
// Accounts and a Company Tax Return can be filed again for the same period:
// revised accounts, an amended return. A revision names the filing it
// revises (its filed date and reference); the register keeps both, and the
// lock and every reader of the current filings read the latest of a period.
//
// Revised accounts take their figures from the book. A correcting journal
// line dated in a filed accounts period names that filing in
// diya-gl:revisesFiling, and the filing it names does not lock it: the period
// is open for revision while such lines name the current accounts filing.
// Recording the revised accounts makes the revision the current filing, and
// the revision locks every line of the period again, the corrections with
// them.

import { validateBook } from "./diya-gl-schema.js";

export const FILING_KINDS = ["vat", "accounts", "ct600", "selfAssessment", "partnershipReturn", "confirmationStatement"];

// The kinds a later filing can revise.
export const REVISABLE_KINDS = ["accounts", "ct600"];

const KIND_NAMES = {
  vat: "VAT return",
  accounts: "accounts",
  ct600: "Company Tax Return",
  selfAssessment: "Self Assessment return",
  partnershipReturn: "partnership return",
  confirmationStatement: "confirmation statement",
  close: "period close",
};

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

function withIsoDays(filing) {
  const read = {
    ...filing,
    periodStart: isoDay(filing.periodStart),
    periodEnd: isoDay(filing.periodEnd),
    filedDate: isoDay(filing.filedDate),
  };
  if (filing.revises) read.revises = { ...filing.revises, filedDate: isoDay(filing.revises.filedDate) };
  return read;
}

// Whether a revision's `revises` names this filing: the same filed date, and
// the same reference when the revision gives one.
function isRevisedBy(filing, revision) {
  const named = revision.revises;
  if (!named || filing.kind !== revision.kind) return false;
  if (filing.periodStart !== revision.periodStart || filing.periodEnd !== revision.periodEnd) return false;
  if (named.filedDate !== filing.filedDate) return false;
  return named.reference === undefined || named.reference === filing.reference;
}

/**
 * Every filing in the book's register, revised ones included, each with its
 * dates as YYYY-MM-DD.
 * @param {Object} book
 * @returns {Array<{kind: string, periodStart: string, periodEnd: string, filedDate: string, reference?: string, figures?: Object, revises?: {filedDate: string, reference?: string}}>}
 */
export function filingHistoryOf(book) {
  return (book?.["diya-gl:filings"] || []).map(withIsoDays);
}

/**
 * The book's current filings: each period's latest, with a filing a later
 * one revises left out. Dates as YYYY-MM-DD.
 * @param {Object} book
 * @returns {Array<{kind: string, periodStart: string, periodEnd: string, filedDate: string, reference?: string, figures?: Object, revises?: {filedDate: string, reference?: string}}>}
 */
export function filingsOf(book) {
  const history = filingHistoryOf(book);
  return history.filter((filing) => !history.some((later) => isRevisedBy(filing, later)));
}

/** How a message names a filing: what, for which period, when, its reference, and the filing it revises. */
export function describeFiling(filing) {
  if (filing.kind === "close")
    return `the period close for ${filing.periodStart} to ${filing.periodEnd} made ${filing.closedDate} (${filing.reason})`;
  const reference = filing.reference ? `, reference ${filing.reference}` : "";
  const revised = filing.revises
    ? `, revising the one filed ${isoDay(filing.revises.filedDate)}${filing.revises.reference ? `, reference ${filing.revises.reference}` : ""}`
    : "";
  const what = filing.revises ? `revised ${KIND_NAMES[filing.kind]}` : KIND_NAMES[filing.kind];
  return `the ${what} for ${filing.periodStart} to ${filing.periodEnd} filed ${filing.filedDate}${reference}${revised}`;
}

/**
 * The figures an accounts filing keeps: the lines of one regime of
 * accountsFacts (frs105 or frs102), each by its line name with its value, as
 * a VAT filing keeps its nine boxes.
 * @param {{frs105: Object, frs102: Object}} facts - accountsFacts(results)
 * @param {"frs105"|"frs102"} regime - the regime the accounts were filed under
 * @returns {Object<string, number>}
 */
export function accountsFilingFigures(facts, regime) {
  const lines = facts?.[regime];
  if (!lines) throw new Error(`accountsFilingFigures expects regime frs105 or frs102, got "${regime}"`);
  return Object.fromEntries(Object.entries(lines).map(([line, fact]) => [line, fact.value]));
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

const COVERS = { vat: vatPeriodCovers, accounts: accountsPeriodCovers, close: accountsPeriodCovers };

/**
 * The book's current period closes, dates as YYYY-MM-DD.
 * @param {Object} book
 * @returns {Array<{periodStart: string, periodEnd: string, closedDate: string, reason: string}>}
 */
export function periodClosesOf(book) {
  return (book?.["diya-gl:periodCloses"] || []).map((close) => ({
    ...close,
    periodStart: isoDay(close.periodStart),
    periodEnd: isoDay(close.periodEnd),
    closedDate: isoDay(close.closedDate),
  }));
}

/**
 * Everything that locks lines: the current filings, and the period closes as
 * kind close.
 * @param {Object} book
 * @returns {Array<Object>}
 */
export function locksOf(book) {
  return [...filingsOf(book), ...periodClosesOf(book).map((close) => ({ kind: "close", ...close }))];
}

// The filing a correcting journal line names in diya-gl:revisesFiling: an
// accounts filing of the same filed date, and of the same reference when the
// line gives one.
function isNamedByCorrection(filing, line) {
  const named = line?.["diya-gl:revisesFiling"];
  if (!named || line.sourceJournalID !== "journal" || filing.kind !== "accounts") return false;
  if (isoDay(named.filedDate) !== filing.filedDate) return false;
  return named.reference === undefined || named.reference === filing.reference;
}

/**
 * The filing that locks a line, or undefined when no filing does. An
 * accounts filing a correcting journal line names in diya-gl:revisesFiling
 * does not lock that line.
 * @param {Object} book
 * @param {Object} line
 * @returns {Object|undefined}
 */
export function lockingFiling(book, line) {
  return locksOf(book).find((filing) => COVERS[filing.kind]?.(filing, line) && !isNamedByCorrection(filing, line));
}

/**
 * The current accounts filing a correcting journal line would revise, or the
 * reason it cannot: the filing must be in the register, must be current (no
 * revision recorded against it yet), and the line must be dated in its
 * period.
 * @param {Object} book
 * @param {Object} line - a journal line carrying diya-gl:revisesFiling
 * @returns {{filing?: Object, reason?: string}}
 */
export function revisedFilingOf(book, line) {
  const named = line["diya-gl:revisesFiling"];
  const reference = named?.reference ? `, reference ${named.reference}` : "";
  const what = `the accounts filed ${isoDay(named?.filedDate)}${reference}`;
  const namesIt = (filing) => isNamedByCorrection(filing, line);
  const filing = filingsOf(book).find(namesIt);
  if (!filing) {
    return {
      reason: filingHistoryOf(book).some(namesIt)
        ? `${what} have been revised since; a further correction names the current filing`
        : `the book holds no record of ${what}`,
    };
  }
  if (!accountsPeriodCovers(filing, line)) {
    return { reason: `${isoDay(line.postingDate)} is outside the period of ${describeFiling(filing)}` };
  }
  return { filing };
}

/**
 * The accounts filings open for revision: each current accounts filing that
 * a correcting journal line names, with the lines that name it. Recording
 * the revised accounts closes it.
 * @param {Object} book
 * @param {Array} lines
 * @returns {Array<{filing: Object, entryNumbers: Array<string>}>}
 */
export function openRevisionsOf(book, lines) {
  return filingsOf(book)
    .filter((filing) => filing.kind === "accounts")
    .map((filing) => ({
      filing,
      entryNumbers: (lines || []).filter((line) => isNamedByCorrection(filing, line)).map((line) => line.entryNumber),
    }))
    .filter((open) => open.entryNumbers.length > 0);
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
  for (const filing of locksOf(book)) {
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
 * already recorded, unless it is accounts or a Company Tax Return for the
 * same period that names, in `revises`, the current filing it revises; and
 * refuses a VAT filing whose figures are not the nine boxes.
 * @param {Object} book
 * @param {Array} lines - unused; a book edit takes (book, lines, params) like a line edit
 * @param {{kind: string, periodStart: string, periodEnd: string, filedDate: string, reference?: string, figures?: Object, revises?: {filedDate: string, reference?: string}}} params
 * @returns {Object} the book with the filing appended to diya-gl:filings
 */
export function recordFiling(book, lines, params) {
  const { kind, periodStart, periodEnd, filedDate, reference, figures, revises } = params;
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
  const current = filingsOf(book);
  const overlapping = current.find((filing) => filing.kind === kind && filing.periodStart <= periodEnd && periodStart <= filing.periodEnd);
  let named;
  if (revises !== undefined) {
    if (!REVISABLE_KINDS.includes(kind)) {
      throw new Error(
        `recordFiling records a revision of ${REVISABLE_KINDS.map((k) => KIND_NAMES[k]).join(" or ")} only, not of a ${KIND_NAMES[kind]}`,
      );
    }
    if (!isIsoDay(revises?.filedDate)) throw new Error(`recordFiling expects revises.filedDate as YYYY-MM-DD, got "${revises?.filedDate}"`);
    named = { filedDate: revises.filedDate };
    if (revises.reference !== undefined && revises.reference !== "") named.reference = String(revises.reference);
    const revision = { kind, periodStart, periodEnd, revises: named };
    const revised = current.find((filing) => isRevisedBy(filing, revision));
    if (!revised) {
      const reference = named.reference ? `, reference ${named.reference}` : "";
      throw new Error(
        `recordFiling refuses a revision of the ${KIND_NAMES[kind]} for ${periodStart} to ${periodEnd} filed ${named.filedDate}${reference}: the book holds no such current filing`,
      );
    }
    const other = current.find(
      (filing) => filing !== revised && filing.kind === kind && filing.periodStart <= periodEnd && periodStart <= filing.periodEnd,
    );
    if (other) throw new Error(`recordFiling refuses a revision that overlaps ${describeFiling(other)}`);
    if (filedDate < revised.filedDate) {
      throw new Error(`recordFiling refuses a revision dated ${filedDate}, before ${describeFiling(revised)}`);
    }
  } else if (overlapping) {
    const revisable = REVISABLE_KINDS.includes(kind) ? "; a revision names the filing it revises in revises" : "";
    throw new Error(`recordFiling refuses a filing that overlaps ${describeFiling(overlapping)}${revisable}`);
  }
  const filing = { kind, periodStart, periodEnd, filedDate };
  if (reference !== undefined && reference !== "") filing.reference = String(reference);
  if (figures !== undefined) filing.figures = { ...figures };
  if (named) filing.revises = named;
  const recorded = { ...book, "diya-gl:filings": [...(book["diya-gl:filings"] || []), filing] };
  const { valid, errors } = validateBook(recorded);
  if (!valid) throw new Error(`recordFiling would make the book invalid: ${errors.join("; ")}`);
  return recorded;
}

function refuseCloseDates(edit, { periodStart, periodEnd }) {
  for (const [name, value] of Object.entries({ periodStart, periodEnd })) {
    if (!isIsoDay(value)) throw new Error(`${edit} expects ${name} as YYYY-MM-DD, got "${value}"`);
  }
  if (periodEnd < periodStart) throw new Error(`${edit} refuses a period that ends (${periodEnd}) before it starts (${periodStart})`);
}

function refuseNoReason(edit, reason) {
  if (typeof reason !== "string" || reason.trim() === "") throw new Error(`${edit} needs a reason`);
}

/**
 * Close a period of the book: a book edit, returning the new book. Every
 * line dated in the period is then locked, as a filing locks its period,
 * until the period is reopened. The period lies inside the book's own and
 * overlaps no current close.
 * @param {Object} book
 * @param {Array} lines - unused; a book edit takes (book, lines, params) like a line edit
 * @param {{periodStart: string, periodEnd: string, closedDate: string, reason: string}} params
 * @returns {Object} the book with the close appended to diya-gl:periodCloses
 */
export function closePeriod(book, lines, params) {
  const { periodStart, periodEnd, closedDate, reason } = params;
  refuseNoReason("closePeriod", reason);
  refuseCloseDates("closePeriod", { periodStart, periodEnd });
  if (!isIsoDay(closedDate)) throw new Error(`closePeriod expects closedDate as YYYY-MM-DD, got "${closedDate}"`);
  const bookStart = isoDay(book?.documentInfo?.periodCoveredStart);
  const bookEnd = isoDay(book?.documentInfo?.periodCoveredEnd);
  if ((bookStart && periodStart < bookStart) || (bookEnd && periodEnd > bookEnd)) {
    throw new Error(`closePeriod refuses ${periodStart} to ${periodEnd}: it reaches outside the book's period, ${bookStart} to ${bookEnd}`);
  }
  const overlapping = periodClosesOf(book).find((close) => close.periodStart <= periodEnd && periodStart <= close.periodEnd);
  if (overlapping)
    throw new Error(`closePeriod refuses ${periodStart} to ${periodEnd}: it overlaps ${describeFiling({ kind: "close", ...overlapping })}`);
  const close = { periodStart, periodEnd, closedDate, reason: reason.trim() };
  const next = { ...book, "diya-gl:periodCloses": [...(book?.["diya-gl:periodCloses"] || []), close] };
  const { valid, errors } = validateBook(next);
  if (!valid) throw new Error(`closePeriod would leave the book invalid: ${errors.join("; ")}`);
  return next;
}

/**
 * Reopen a closed period: a book edit, returning the new book with the
 * close removed. The history keeps the close and the reopen.
 * @param {Object} book
 * @param {Array} lines - unused
 * @param {{periodStart: string, periodEnd: string, reason: string}} params
 * @returns {Object}
 */
export function reopenPeriod(book, lines, params) {
  const { periodStart, periodEnd, reason } = params;
  refuseNoReason("reopenPeriod", reason);
  refuseCloseDates("reopenPeriod", { periodStart, periodEnd });
  const closes = book?.["diya-gl:periodCloses"] || [];
  const index = closes.findIndex((close) => isoDay(close.periodStart) === periodStart && isoDay(close.periodEnd) === periodEnd);
  if (index < 0) throw new Error(`reopenPeriod refuses ${periodStart} to ${periodEnd}: the book holds no close for that period`);
  const remaining = closes.filter((_, i) => i !== index);
  const next = { ...book };
  if (remaining.length > 0) next["diya-gl:periodCloses"] = remaining;
  else delete next["diya-gl:periodCloses"];
  return next;
}
