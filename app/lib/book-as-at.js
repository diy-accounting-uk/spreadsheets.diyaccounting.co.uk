// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// book-as-at.js — a book as it stands on a day: the lines up to that day,
// with the provisional lines among them (bank lines expected after the last
// statement) counted as if posted and marked, so the report, the trial
// balance and the exported book show the position on that day before the
// statement for it arrives.

import { provisionalTotal } from "./posting-status.js";
import { trialBalance } from "./book-queries.js";

const PROVISIONAL = "provisional";
const PROVISIONAL_FIELD = "diya-gl:provisional";
const MARK = "Provisional: ";

const day = (value) => (value instanceof Date ? value.toISOString().slice(0, 10) : String(value ?? "").slice(0, 10));

function counted(line) {
  const { [PROVISIONAL_FIELD]: record, ...rest } = line;
  const said = [record?.basis, line.lineItemComment].filter(Boolean).join(" ");
  return { ...rest, postingStatus: "posted", lineItemComment: `${MARK}${said}`.trim() };
}

/**
 * The book and its lines as at a day: every line dated on or before it, each
 * provisional line among them counted (postingStatus posted) and marked (its
 * lineItemComment starts "Provisional: " with why it was expected), and the
 * book's entriesComment saying so.
 * @param {Object} book
 * @param {Array} lines
 * @param {string} asAt - YYYY-MM-DD, on or after the book's first day
 * @returns {{asAt: string, book: Object, lines: Array, heldLines: Array, provisional: Object|null}} heldLines
 *   are the lines up to the day as the book holds them, the provisional ones still provisional, for the
 *   book's own files; provisional is provisionalTotal of the provisional lines counted
 */
export function bookAsAt(book, lines, asAt) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(asAt ?? ""))) throw new Error(`asAt is a day as YYYY-MM-DD, got "${asAt}"`);
  const first = day(book?.documentInfo?.periodCoveredStart);
  if (first && asAt < first) throw new Error(`asAt ${asAt} is before the book's first day, ${first}`);
  const upTo = lines.filter((line) => day(line.postingDate) <= asAt);
  const provisional = provisionalTotal(upTo);
  const count = provisional?.count ?? 0;
  const said = `As at ${asAt}, with ${count} provisional ${count === 1 ? "line" : "lines"} counted and marked.`;
  const comment = book.documentInfo?.entriesComment;
  return {
    asAt,
    book: { ...book, documentInfo: { ...book.documentInfo, entriesComment: comment ? `${comment} ${said}` : said } },
    lines: upTo.map((line) => (line.postingStatus === PROVISIONAL ? counted(line) : line)),
    heldLines: upTo,
    provisional,
  };
}

/**
 * What the counted provisional lines put on each account of a Company
 * book's trial balance, as at the day: account to {debit, credit} in pounds.
 * @param {Object} asAtBook - bookAsAt's result
 * @returns {Map<string, {debit: number, credit: number}>}
 */
export function provisionalByAccount(asAtBook) {
  const marked = new Set(asAtBook.provisional?.entryNumbers ?? []);
  const only = asAtBook.lines.filter((line) => marked.has(line.entryNumber));
  const byAccount = new Map();
  if (only.length === 0) return byAccount;
  for (const row of trialBalance(asAtBook.book, only, { to: asAtBook.asAt }).accounts) {
    byAccount.set(row.account, { debit: row.debit, credit: row.credit });
  }
  return byAccount;
}

/**
 * Mark each report figure the counted provisional lines reach: a value whose
 * attributed entryNumbers hold one of them gets `provisional: true`.
 * @param {Object} document - a report document built with attribution
 * @param {Object} asAtBook - bookAsAt's result
 * @param {boolean} keepEntryNumbers - false drops the attribution afterwards
 * @returns {Object} the document, with `asAt` {date, provisional}
 */
export function markProvisionalFigures(document, asAtBook, keepEntryNumbers) {
  const marked = new Set(asAtBook.provisional?.entryNumbers ?? []);
  const values = document.values.map((entry) => {
    const reached = (entry.entryNumbers || []).some((entryNumber) => marked.has(entryNumber));
    const { entryNumbers, ...rest } = entry;
    return { ...(keepEntryNumbers && entryNumbers ? entry : rest), ...(reached && { provisional: true }) };
  });
  return { ...document, values, asAt: { date: asAtBook.asAt, provisional: asAtBook.provisional } };
}
