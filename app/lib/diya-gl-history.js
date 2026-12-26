// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-history.js — The book's audit history: one event in book.toml's
// diya-gl:history for each change to the book or its lines, with when, who,
// through what, the edit, its reason and the fields before and after.
// recordChange compares two states of a book and appends the event;
// recordedEdit runs an engine edit and records it. Every path that changes a
// book (the books page, the MCP edit tool, the CLI, the hosted connector)
// writes its event through these two. Nothing here reads or writes a file.

import { refuseIfItWouldNotOpen } from "./book-opens.js";
import { enteredEdit } from "./diya-gl-edits.js";
import { refuseUnlistedInLines } from "./closed-lists.js";
import { withRegisterInStep } from "./register-in-step.js";
import { refuseUndeclaredAccounts } from "./unknown-account.js";

export const HISTORY_FIELD = "diya-gl:history";

// The ops the engine refuses without a reason: a reversal, a removed line, a
// period close and a reopen.
export const REASON_REQUIRED_OPS = ["reverseEntry", "removeLine", "closePeriod", "reopenPeriod"];

// Ops that keep an approval mark on the lines they touch: the approval
// itself, and an undo (a saved version restored, or the last change put
// back from the history), which puts back the lines as they were.
const KEEPS_APPROVAL_OPS = new Set(["approveEntry", "restore", "undoLastChange"]);

// Ops that put a book back as it was, its register with its lines.
const PUTS_BACK_OPS = new Set(["restore", "undoLastChange"]);

const APPROVAL_FIELDS = ["diya-gl:approvedBy", "diya-gl:approvedDate"];

// The fields that carry a line's figures: a change to any of them removes
// the line's approval.
const FIGURE_FIELDS = [
  "amount",
  "debitCreditCode",
  "accountMainID",
  "postingDate",
  "taxCode",
  "taxRate",
  "taxAmount",
  "postingStatus",
  "sourceJournalID",
  "quantity",
  "diya-gl:bankAccountID",
  "diya-gl:bankCode",
];

// Line fields the history leaves out: at and by record them.
const LINE_STAMP_FIELDS = new Set(["enteredBy", "enteredDate"]);

// The provenance stamps stampBook writes on every save; not a change anyone made.
const STAMP_FIELDS = new Set([
  "diya-gl:formatVersion",
  "diya-gl:engineVersion",
  "diya-gl:taxDataHash",
  "diya-gl:templateHash",
  "diya-gl:templateScorecard",
  "diya-gl:reconciledCommit",
]);

const isPlainObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value) && !(value instanceof Date);

// A value in a comparable form: a Date as its ISO text, object keys sorted.
function comparable(value) {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(comparable);
  if (isPlainObject(value)) {
    return Object.fromEntries(
      Object.keys(value)
        .filter((key) => value[key] !== undefined)
        .sort()
        .map((key) => [key, comparable(value[key])]),
    );
  }
  return value;
}
const same = (a, b) => JSON.stringify(comparable(a)) === JSON.stringify(comparable(b));

const pointerPart = (key) => String(key).replace(/~/g, "~0").replace(/\//g, "~1");

// The book's changed keys as JSON Pointers: objects compare key by key,
// arrays and scalars whole, an absent value left out.
function bookDiff(before, after, path = "", topLevel = true) {
  const changes = [];
  const keys = [...new Set([...Object.keys(before || {}), ...Object.keys(after || {})])];
  for (const key of keys) {
    if (topLevel && key === HISTORY_FIELD) continue;
    if (path === "/documentInfo" && STAMP_FIELDS.has(key)) continue;
    const a = before?.[key];
    const b = after?.[key];
    if (same(a, b)) continue;
    const at = `${path}/${pointerPart(key)}`;
    if (isPlainObject(a) && isPlainObject(b)) {
      changes.push(...bookDiff(a, b, at, false));
      continue;
    }
    changes.push({ path: at, ...(a !== undefined && { before: a }), ...(b !== undefined && { after: b }) });
  }
  return changes;
}

function linesDiff(before, after) {
  const beforeBy = new Map(before.map((line) => [line.entryNumber, line]));
  const afterBy = new Map(after.map((line) => [line.entryNumber, line]));
  const changes = [];
  before.forEach((line, index) => {
    if (!afterBy.has(line.entryNumber)) {
      changes.push({ entryNumber: line.entryNumber, change: "removed", index, before: line });
    }
  });
  for (const line of after) {
    const old = beforeBy.get(line.entryNumber);
    if (!old) {
      changes.push({ entryNumber: line.entryNumber, change: "added" });
      continue;
    }
    const was = {};
    const now = {};
    for (const key of new Set([...Object.keys(old), ...Object.keys(line)])) {
      if (LINE_STAMP_FIELDS.has(key) || same(old[key], line[key])) continue;
      if (old[key] !== undefined) was[key] = old[key];
      if (line[key] !== undefined) now[key] = line[key];
    }
    if (Object.keys(was).length + Object.keys(now).length === 0) continue;
    // A changed line that was restamped keeps its old stamps in the change, so Undo can put them back.
    for (const key of LINE_STAMP_FIELDS) {
      if (same(old[key], line[key])) continue;
      if (old[key] !== undefined) was[key] = old[key];
      if (line[key] !== undefined) now[key] = line[key];
    }
    changes.push({
      entryNumber: line.entryNumber,
      change: "changed",
      ...(Object.keys(was).length > 0 && { before: was }),
      ...(Object.keys(now).length > 0 && { after: now }),
    });
  }
  return changes;
}

function withoutApproval(line) {
  if (!APPROVAL_FIELDS.some((field) => line[field] !== undefined)) return line;
  const copy = { ...line };
  for (const field of APPROVAL_FIELDS) delete copy[field];
  return copy;
}

// The approval mark comes off a line that is added or whose figures changed.
function clearApprovals(beforeLines, afterLines) {
  const beforeBy = new Map(beforeLines.map((line) => [line.entryNumber, line]));
  return afterLines.map((line) => {
    const old = beforeBy.get(line.entryNumber);
    if (!old || FIGURE_FIELDS.some((field) => !same(old[field], line[field]))) return withoutApproval(line);
    return line;
  });
}

const nowUtc = () => new Date().toISOString().replace(/\.\d{3}Z$/, "Z");

/**
 * Record a change to a book: compare two states and append one event to the
 * history of the state before. The approval mark comes off a line that is
 * added or whose figures changed, except for an approval or an undo. No
 * event is written when nothing changed. The fixed asset register follows the
 * purchases that name its entries (withRegisterInStep). A change after which the saved book
 * would not open is refused.
 * @param {{before: {book: Object, lines: Array}, after: {book: Object, lines: Array},
 *   op: string, by: string, via: string, reason?: string, tool?: string, at?: string,
 *   restoredVersion?: number, undoes?: number}} change
 * @returns {{book: Object, lines: Array}} the state after, its book carrying the history
 */
export function recordChange({ before, after: changed, op, by, via, reason, tool, at, restoredVersion, undoes }) {
  for (const [name, value] of Object.entries({ op, by, via })) {
    if (typeof value !== "string" || value.trim() === "") throw new Error(`recordChange needs ${name}`);
  }
  const hasReason = typeof reason === "string" && reason.trim() !== "";
  if (REASON_REQUIRED_OPS.includes(op) && !hasReason) throw new Error(`${op} needs a reason`);
  if (restoredVersion !== undefined && !(Number.isInteger(restoredVersion) && restoredVersion >= 1)) {
    throw new Error(`recordChange expects restoredVersion as a whole number from 1, got "${restoredVersion}"`);
  }
  const after = PUTS_BACK_OPS.has(op) ? changed : withRegisterInStep(before, changed);
  const history = before.book?.[HISTORY_FIELD] || [];
  const lines = KEEPS_APPROVAL_OPS.has(op) ? after.lines : clearApprovals(before.lines, after.lines);
  const lineChanges = linesDiff(before.lines, lines);
  const bookChanges = bookDiff(before.book, after.book);
  const book = { ...after.book };
  delete book[HISTORY_FIELD];
  if (lineChanges.length === 0 && bookChanges.length === 0) {
    if (history.length > 0) book[HISTORY_FIELD] = history;
    return { book, lines };
  }
  const event = {
    seq: (history[history.length - 1]?.seq ?? 0) + 1,
    at: at ?? nowUtc(),
    by: by.trim(),
    via: via.trim(),
    op,
    ...(tool !== undefined && { tool }),
    ...(hasReason && { reason: reason.trim() }),
    ...(lineChanges.length > 0 && { lines: lineChanges }),
    ...(bookChanges.length > 0 && { book: bookChanges }),
    ...(restoredVersion !== undefined && { restoredVersion }),
    ...(undoes !== undefined && { undoes }),
  };
  book[HISTORY_FIELD] = [...history, event];
  refuseIfItWouldNotOpen(before, { book, lines }, op);
  return { book, lines };
}

/**
 * Run an engine edit and record it. A line edit (one that returns the new
 * lines) has its new lines stamped with enteredBy and enteredDate; a book
 * edit (one that returns the new book) leaves the lines as they are. The
 * event's op is the edit's name and its reason the option's, else the
 * edit's own params.reason.
 * @param {Function} edit - an engine edit taking (book, lines, params)
 * @param {Object} book
 * @param {Array} lines
 * @param {Object} params
 * @param {{by: string, via: string, reason?: string, tool?: string, at?: string}} options
 * @returns {{book: Object, lines: Array}}
 */
export function recordedEdit(edit, book, lines, params, { by, via, reason, tool, at } = {}) {
  const when = at ?? nowUtc();
  const result = edit(book, lines, params);
  let after;
  if (Array.isArray(result)) {
    if (typeof by !== "string" || by.trim() === "") throw new Error("recordChange needs by");
    const stamped = enteredEdit(() => result, book, lines, params, { author: by, today: when.slice(0, 10) });
    after = { book, lines: stamped };
  } else {
    after = { book: result, lines };
  }
  refuseUndeclaredAccounts({ book, lines }, after);
  refuseUnlistedInLines(after.book, lines, after.lines, edit.name);
  return recordChange({
    before: { book, lines },
    after,
    op: edit.name,
    by,
    via,
    reason: reason ?? params?.reason,
    tool,
    at: when,
  });
}

/**
 * The book's history events, oldest first, filtered by the day they were
 * made (from and to inclusive, YYYY-MM-DD), the line they touched, or the
 * edit.
 * @param {Object} book
 * @param {{from?: string, to?: string, entryNumber?: string, op?: string}} [filter]
 * @returns {Array<Object>}
 */
export function historyOf(book, { from, to, entryNumber, op } = {}) {
  return (book?.[HISTORY_FIELD] || []).filter((event) => {
    const day = String(event.at).slice(0, 10);
    if (from !== undefined && day < from) return false;
    if (to !== undefined && day > to) return false;
    if (op !== undefined && event.op !== op) return false;
    if (entryNumber !== undefined && !(event.lines || []).some((line) => line.entryNumber === entryNumber)) return false;
    return true;
  });
}

/**
 * The last change Undo would put back: the newest event that is not an undo
 * from the history and that no such undo has already put back. Undefined
 * when there is none.
 * @param {Object} book
 * @returns {Object|undefined} the event
 */
export function lastChange(book) {
  const undone = new Set();
  const history = book?.[HISTORY_FIELD] || [];
  for (let at = history.length - 1; at >= 0; at -= 1) {
    const event = history[at];
    if (event.undoes !== undefined) {
      undone.add(event.undoes);
      continue;
    }
    if (!undone.has(event.seq)) return event;
  }
  return undefined;
}

// A value read back from book.toml: a date the TOML parser turned into a
// Date reads as its day again.
const asWritten = (value) => (value instanceof Date ? value.toISOString().slice(0, 10) : value);
const sameAsWritten = (a, b) => same(asWritten(a), asWritten(b));

function pointerParts(path) {
  return path
    .split("/")
    .slice(1)
    .map((part) => part.replace(/~1/g, "/").replace(/~0/g, "~"));
}

function bookWithValueAt(book, parts, value) {
  const [key, ...rest] = parts;
  const copy = { ...(book || {}) };
  if (rest.length > 0) copy[key] = bookWithValueAt(copy[key], rest, value);
  else if (value === undefined) delete copy[key];
  else copy[key] = value;
  return copy;
}

function valueAt(book, parts) {
  return parts.reduce((node, key) => node?.[key], book);
}

/**
 * Undo: put back the last change (lastChange) from the history alone, and
 * record the undo as an event that names the change it put back. Refuses
 * when there is no change to put back, or when the book no longer reads as
 * that change left it.
 * @param {Object} book
 * @param {Array} lines
 * @param {{by: string, via: string, reason?: string, tool?: string, at?: string}} options
 * @returns {{book: Object, lines: Array}}
 */
export function undoLastChange(book, lines, { by, via, reason, tool, at } = {}) {
  const event = lastChange(book);
  if (!event) throw new Error("undoLastChange: the history holds no change to undo");
  const changed = `undoLastChange refuses event ${event.seq} (${event.op})`;
  if (event.op === "closePeriod") throw new Error(`${changed}: a close is taken off with reopenPeriod, which records the reason`);
  if (event.op === "reopenPeriod")
    throw new Error(`${changed}: a reopened period is closed again with closePeriod, which records the reason`);
  const restoredLines = [...lines];
  const lineChanges = event.lines || [];
  for (const change of [...lineChanges].reverse()) {
    const at = restoredLines.findIndex((line) => line.entryNumber === change.entryNumber);
    if (change.change === "added") {
      if (at < 0) throw new Error(`${changed}: ${change.entryNumber} is no longer in the book`);
      restoredLines.splice(at, 1);
    } else if (change.change === "changed") {
      const line = restoredLines[at];
      if (!line) throw new Error(`${changed}: ${change.entryNumber} is no longer in the book`);
      const now = change.after || {};
      const was = change.before || {};
      const moved = Object.keys(now).find((key) => !sameAsWritten(line[key], now[key]));
      if (moved) throw new Error(`${changed}: ${change.entryNumber}'s ${moved} has changed since`);
      const restored = { ...line };
      for (const key of Object.keys(now)) delete restored[key];
      for (const [key, value] of Object.entries(was)) restored[key] = asWritten(value);
      restoredLines[at] = restored;
    }
  }
  // Removed lines go back at the place they held, lowest place first, so each
  // place is the one the line held among the lines before the change.
  const removed = lineChanges.filter((change) => change.change === "removed").sort((a, b) => (a.index ?? Infinity) - (b.index ?? Infinity));
  for (const change of removed) {
    if (restoredLines.some((line) => line.entryNumber === change.entryNumber)) {
      throw new Error(`${changed}: ${change.entryNumber} is back in the book already`);
    }
    const line = Object.fromEntries(Object.entries(change.before).map(([key, value]) => [key, asWritten(value)]));
    restoredLines.splice(Math.min(change.index ?? restoredLines.length, restoredLines.length), 0, line);
  }
  let restoredBook = book;
  for (const change of [...(event.book || [])].reverse()) {
    const parts = pointerParts(change.path);
    if (!sameAsWritten(valueAt(restoredBook, parts), change.after)) {
      throw new Error(`${changed}: the book's ${change.path} has changed since`);
    }
    restoredBook = bookWithValueAt(restoredBook, parts, change.before);
  }
  return recordChange({
    before: { book, lines },
    after: { book: restoredBook, lines: restoredLines },
    op: "undoLastChange",
    by,
    via,
    reason,
    tool,
    at,
    undoes: event.seq,
  });
}

const dayOf = (value) => (value instanceof Date ? value.toISOString().slice(0, 10) : String(value ?? "").slice(0, 10));
const penceOf = (amount) => Math.round(Number(amount) * 100);

/**
 * The year-end adjustments: each journal entry that is adjusting or reverses
 * on a later day, with its date, reason, accounts, amount (its debits),
 * workings, reverse date and approval. A reversal the engine wrote for an
 * entry is not an adjustment of its own.
 * @param {Object} book
 * @param {Array} lines
 * @returns {Array<{documentReference: string, date: string, reason: string, accounts: Array, amount: number,
 *   workings?: string, reverseOn?: string, approvedBy?: string, approvedDate?: string}>}
 */
export function yearEndAdjustments(book, lines) {
  const entries = new Map();
  for (const line of lines) {
    if (line.sourceJournalID !== "journal" || line.postingStatus === "cancelled" || line["diya-gl:reversesEntry"] !== undefined) continue;
    const key = line.documentReference;
    if (!entries.has(key)) entries.set(key, []);
    entries.get(key).push(line);
  }
  const adjustments = [];
  for (const [documentReference, entry] of entries) {
    const adjusting = entry.some((line) => line.entryType === "adjusting");
    const reverseOn = entry.find((line) => line["diya-gl:reverseOn"] !== undefined)?.["diya-gl:reverseOn"];
    if (!adjusting && reverseOn === undefined) continue;
    const first = entry[0];
    const approved = entry.every((line) => line["diya-gl:approvedBy"] !== undefined);
    adjustments.push({
      documentReference,
      date: dayOf(first.postingDate),
      reason: first.detailComment ?? "",
      accounts: entry.map((line) => ({
        accountMainID: line.accountMainID,
        debitCreditCode: line.debitCreditCode,
        amount: Number(line.amount),
      })),
      amount: entry.filter((line) => line.debitCreditCode === "D").reduce((sum, line) => sum + penceOf(line.amount), 0) / 100,
      ...(first["diya-gl:workings"] !== undefined && { workings: first["diya-gl:workings"] }),
      ...(reverseOn !== undefined && { reverseOn: dayOf(reverseOn) }),
      ...(approved && { approvedBy: first["diya-gl:approvedBy"], approvedDate: dayOf(first["diya-gl:approvedDate"]) }),
    });
  }
  return adjustments.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.documentReference.localeCompare(b.documentReference)));
}
