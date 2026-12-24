// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-v5.js — reads a book in the diya-gl/5 format, which names each
// account by its long code (account-codes.js) in place of its number:
// "trade-debtors" for 1300. In memory the book has the numbers of diya-gl/4,
// so every edit, report and writer sees the one form. A diya-gl/5 book can
// still hold a number; it stays as it is.

import { accountOfLongCode, chartOfBook } from "./account-codes.js";

export const FORMAT_VERSION_V5 = "diya-gl/5";

const ANY = "*";

// The tables whose keys are accounts, and the fields whose value is one.
const KEYED_BY_ACCOUNT = [["accounts", ANY], ["openingBalances", "bankAccounts"], ["diya-gl:statementBalances"]];
const HOLDS_ACCOUNT = [
  ["diya-gl:importLog", ANY, "bankAccountID"],
  ["diya-gl:matchRules", ANY, "accountMainID"],
  ["diya-gl:bankReconciliations", ANY, "account"],
  ["budget", ANY, "accountMainID"],
];
const LINE_ACCOUNT_FIELDS = ["accountMainID", "diya-gl:bankAccountID"];

const HISTORY = "diya-gl:history";
const NUMBER = /^\d+$/;

// A book with no bank accounts keys its one statement and reconciliation "bank".
const THE_BANK = "bank";

function matches(path, patterns) {
  return patterns.some(
    (pattern) => pattern.length === path.length && pattern.every((segment, index) => segment === ANY || segment === path[index]),
  );
}

function isTable(value) {
  return value !== null && typeof value === "object" && !(value instanceof Date);
}

// The value at a path of the book, with every account in it as a number.
function numbered(value, path, numberOf) {
  if (Array.isArray(value)) return value.map((entry, index) => numbered(entry, [...path, String(index)], numberOf));
  if (!isTable(value)) return typeof value === "string" && matches(path, HOLDS_ACCOUNT) ? numberOf(value) : value;
  const isKeyed = matches(path, KEYED_BY_ACCOUNT);
  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => {
      const name = isKeyed ? numberOf(key) : key;
      return [name, numbered(entry, [...path, name], numberOf)];
    }),
  );
}

function numberedLine(line, numberOf) {
  const changed = { ...line };
  for (const field of LINE_ACCOUNT_FIELDS) if (changed[field] !== undefined) changed[field] = numberOf(changed[field]);
  return changed;
}

// A book change of the history: the JSON Pointer that names the field, and
// the values it had.
function numberedChange(change, numberOf) {
  const path = change.path.split("/").slice(1);
  const named = path.map((segment, index) => (matches(path.slice(0, index), KEYED_BY_ACCOUNT) ? numberOf(segment) : segment));
  const result = { ...change, path: ["", ...named].join("/") };
  for (const side of ["before", "after"]) if (change[side] !== undefined) result[side] = numbered(change[side], named, numberOf);
  return result;
}

function numberedEvent(event, numberOf) {
  const result = { ...event };
  if (event.lines) {
    result.lines = event.lines.map((entry) => ({
      ...entry,
      ...(entry.before && { before: numberedLine(entry.before, numberOf) }),
      ...(entry.after && { after: numberedLine(entry.after, numberOf) }),
    }));
  }
  if (event.book) result.book = event.book.map((change) => numberedChange(change, numberOf));
  return result;
}

/**
 * What stops a diya-gl/5 book's accounts from being read: a long code its
 * chart does not have, or two ids that are one account.
 * @param {Object} book - parsed book.toml
 * @returns {string[]}
 */
export function longCodeFaults(book) {
  const chart = chartOfBook(book);
  const faults = [];
  for (const [table, declared] of Object.entries(book?.accounts || {})) {
    const idOfAccount = new Map();
    for (const id of Object.keys(declared)) {
      const account = NUMBER.test(id) ? id : chart && accountOfLongCode(chart, id);
      if (account === undefined) faults.push(`book/accounts/${table}: "${id}" is not an account of the book's chart`);
      else if (idOfAccount.has(account)) {
        faults.push(`book/accounts/${table}: "${idOfAccount.get(account)}" and "${id}" are the same account`);
      } else idOfAccount.set(account, id);
    }
  }
  return faults;
}

/**
 * The book and lines of a diya-gl/5 book with each account's number in place
 * of its long code. The book's format marker is left for the caller.
 * @param {Object} book
 * @param {Array} lines
 * @returns {{ book: Object, lines: Array }}
 */
export function withAccountNumbers(book, lines) {
  const faults = longCodeFaults(book);
  if (faults.length > 0) throw new Error(`This DIYA-GL book names accounts that cannot be read: ${faults.join("; ")}`);
  const chart = chartOfBook(book);
  const numberOf = (id) => {
    if (NUMBER.test(id) || id === THE_BANK) return id;
    const account = accountOfLongCode(chart, id);
    if (account === undefined) throw new Error(`"${id}" is not an account of this DIYA-GL book's chart`);
    return account;
  };
  const { [HISTORY]: history, ...rest } = book;
  return {
    book: {
      ...numbered(rest, [], numberOf),
      ...(history && { [HISTORY]: history.map((event) => numberedEvent(event, numberOf)) }),
    },
    lines: lines.map((line) => numberedLine(line, numberOf)),
  };
}
