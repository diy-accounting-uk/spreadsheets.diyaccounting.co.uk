// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-owed.js — Who owes the business and what it owes, with due dates.
// A sale or purchase is open for what confirmed bank matches have not yet
// settled (diya-gl-match.js) by the day the list is drawn up at. Its due date is its own diya-gl:dueDate, or its
// postingDate plus the book's payment terms (diya-gl:paymentTerms), 30 days
// when the book states none. A Company book records every sale and purchase
// as an invoice; a sole trader's book records a sale or purchase as banked,
// so there only a line carrying a due date is an invoice still to be paid.
// Nothing here reads or writes a file.

import { openEntries, MATCH_FIELD } from "./diya-gl-match.js";

export const DUE_DATE_FIELD = "diya-gl:dueDate";
export const PAYMENT_TERMS_FIELD = "diya-gl:paymentTerms";

// The days after an invoice that it falls due when neither the line nor the
// book says otherwise: the Late Payment of Commercial Debts (Interest) Act
// 1998's period where none is agreed.
export const DEFAULT_PAYMENT_DAYS = 30;

const COMPANY_PRODUCT = "Company";
const DAY_MS = 86400000;
const TERMS_KEY = { sales: "salesDays", purchases: "purchasesDays" };

const dayOf = (iso) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
const isoOf = (ms) => new Date(ms).toISOString().slice(0, 10);

/**
 * The day a sale or purchase is due to be paid.
 * @param {Object} book - parsed book.toml, for its payment terms
 * @param {Object} line - a sales or purchase line
 * @returns {string} ISO 8601 date
 */
export function dueDateOf(book, line) {
  if (line[DUE_DATE_FIELD] !== undefined) return line[DUE_DATE_FIELD];
  const days = book?.[PAYMENT_TERMS_FIELD]?.[TERMS_KEY[line.sourceJournalID]] ?? DEFAULT_PAYMENT_DAYS;
  return isoOf(dayOf(line.postingDate) + days * DAY_MS);
}

// Whether a line is an invoice still to be paid when nothing has settled it.
export function isInvoice(book, line) {
  return book?.entityInformation?.["diya-gl:product"] === COMPANY_PRODUCT || line[DUE_DATE_FIELD] !== undefined;
}

/**
 * The open sales (journal "sales": who owes you) or purchases ("purchases":
 * what you owe) at a day, soonest due first, each with what is left to pay
 * and the days it is overdue. A credit note is listed as a negative amount,
 * less what confirmed refunds have settled, and is never overdue.
 * @param {Object} book - parsed book.toml
 * @param {Array} lines - the book's lines.jsonl entries
 * @param {{journal: "sales"|"purchases", asOf?: string}} options - asOf is
 *   the day the list is drawn up at (ISO 8601), the book's period end when absent
 * @returns {{journal: string, asOf: string, items: Array<{entryNumber: string, postingDate: string, dueDate: string, name?: string, reference?: string, amount: number, open: number, daysOverdue: number}>, open: number, overdue: number}}
 */
export function openInvoices(book, lines, { journal, asOf } = {}) {
  if (journal !== "sales" && journal !== "purchases")
    throw new Error(`openInvoices expects journal "sales" or "purchases", got "${journal}"`);
  const day = asOf ?? isoDay(book?.documentInfo?.periodCoveredEnd);
  if (!day) throw new Error("openInvoices needs a day to draw the list up at: asOf, or the book's periodCoveredEnd");
  const banked = lines.filter((line) => line[MATCH_FIELD] === undefined || line.postingDate <= day);
  const open = openEntries(banked);
  const invoices = open.filter((entry) => entry.kind === "sale" || entry.kind === "purchase");
  const creditNotes = open.filter((entry) => entry.kind === "refund").map((entry) => ({ line: entry.line, openPence: -entry.openPence }));
  const items = [...invoices, ...creditNotes]
    .filter(({ line }) => line.sourceJournalID === journal && line.postingDate && line.postingDate <= day && isInvoice(book, line))
    .map(({ line, openPence }) => {
      const dueDate = dueDateOf(book, line);
      return {
        entryNumber: line.entryNumber,
        postingDate: line.postingDate,
        dueDate,
        ...(line.detailComment !== undefined && { name: line.detailComment }),
        ...(line.documentReference !== undefined && { reference: line.documentReference }),
        amount: line.amount,
        open: openPence / 100,
        daysOverdue: openPence < 0 ? 0 : Math.max(0, Math.round((dayOf(day) - dayOf(dueDate)) / DAY_MS)),
      };
    })
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.entryNumber.localeCompare(b.entryNumber));
  const sum = (list) => Math.round(list.reduce((total, item) => total + Math.round(item.open * 100), 0)) / 100;
  return { journal, asOf: day, items, open: sum(items), overdue: sum(items.filter((item) => item.daysOverdue > 0)) };
}

/**
 * Who owes the business: its open sales.
 * @param {Object} book
 * @param {Array} lines
 * @param {{asOf?: string}} [options]
 */
export function whoOwesYou(book, lines, options = {}) {
  return openInvoices(book, lines, { ...options, journal: "sales" });
}

/**
 * What the business owes: its open purchases.
 * @param {Object} book
 * @param {Array} lines
 * @param {{asOf?: string}} [options]
 */
export function whatYouOwe(book, lines, options = {}) {
  return openInvoices(book, lines, { ...options, journal: "purchases" });
}

function isoDay(value) {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return typeof value === "string" ? value.slice(0, 10) : undefined;
}
