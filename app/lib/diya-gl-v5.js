// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-v5.js — a book in the diya-gl/5 format, which names each account by
// its long code (account-codes.js) in place of its number: "trade-debtors"
// for 1300. A book in an earlier format becomes diya-gl/5 in memory, so every
// edit, report and writer sees the one form.

import { chartOfBook, isKeyedByAccount, isOnChart, longCodeOf, withAccountsInKeyOrder } from "./account-codes.js";
import { schemaVersionOf } from "./app-resources.js";
import { bookAsV3, withAccountClasses } from "./diya-gl-v3.js";
import { migrateToV4 } from "./diya-gl-v4.js";
import { stampBook } from "./provenance.js";

export const FORMAT_VERSION_V5 = "diya-gl/5";

const ANY = "*";

// The fields whose value is an account.
const HOLDS_ACCOUNT = [
  ["diya-gl:importLog", ANY, "bankAccountID"],
  ["diya-gl:matchRules", ANY, "accountMainID"],
  ["diya-gl:bankReconciliations", ANY, "account"],
  ["budget", ANY, "accountMainID"],
];
const LINE_ACCOUNT_FIELDS = ["accountMainID", "diya-gl:bankAccountID"];

const HISTORY = "diya-gl:history";
const NUMBER = /^\d+$/;

function holdsAccount(path) {
  return HOLDS_ACCOUNT.some(
    (pattern) => pattern.length === path.length && pattern.every((segment, index) => segment === ANY || segment === path[index]),
  );
}

function isTable(value) {
  return value !== null && typeof value === "object" && !(value instanceof Date);
}

// The value at a path of the book, with every account in it renamed.
function renamed(value, path, nameOf) {
  if (Array.isArray(value)) return value.map((entry, index) => renamed(entry, [...path, String(index)], nameOf));
  if (!isTable(value)) return typeof value === "string" && holdsAccount(path) ? nameOf(value) : value;
  const isKeyed = isKeyedByAccount(path);
  const idOfName = new Map();
  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => {
      const name = isKeyed ? nameOf(key) : key;
      if (idOfName.has(name)) throw new Error(`"${idOfName.get(name)}" and "${key}" are the same account of this DIYA-GL book`);
      idOfName.set(name, key);
      return [name, renamed(entry, [...path, name], nameOf)];
    }),
  );
}

function renamedLine(line, nameOf) {
  const changed = { ...line };
  for (const field of LINE_ACCOUNT_FIELDS) if (changed[field] !== undefined) changed[field] = nameOf(changed[field]);
  return changed;
}

// A book change of the history: the JSON Pointer that names the field, and
// the values it had.
function renamedChange(change, nameOf) {
  const path = change.path.split("/").slice(1);
  const named = path.map((segment, index) => (isKeyedByAccount(path.slice(0, index)) ? nameOf(segment) : segment));
  const result = { ...change, path: ["", ...named].join("/") };
  for (const side of ["before", "after"]) if (change[side] !== undefined) result[side] = renamed(change[side], named, nameOf);
  return result;
}

function renamedEvent(event, nameOf) {
  const result = { ...event };
  if (event.lines) {
    result.lines = event.lines.map((entry) => ({
      ...entry,
      ...(entry.before && { before: renamedLine(entry.before, nameOf) }),
      ...(entry.after && { after: renamedLine(entry.after, nameOf) }),
    }));
  }
  if (event.book) result.book = event.book.map((change) => renamedChange(change, nameOf));
  return result;
}

/**
 * The book and lines with every account named by nameOf, in the lines, the
 * book and the history.
 * @param {Object} book
 * @param {Array} lines
 * @param {(id: string) => string} nameOf
 * @returns {{ book: Object, lines: Array }}
 * @throws {Error} when two accounts of one table take one name
 */
export function withAccountsRenamed(book, lines, nameOf) {
  const { [HISTORY]: history, ...rest } = book;
  return {
    book: {
      ...renamed(rest, [], nameOf),
      ...(history && { [HISTORY]: history.map((event) => renamedEvent(event, nameOf)) }),
    },
    lines: lines.map((line) => renamedLine(line, nameOf)),
  };
}

// The charts whose accounts a book can hold: a Basic Sole Trader's workbook
// takes the accounts of the taxi chart too.
const chartsOf = (chart) => (chart === "bst" || chart === "taxi" ? ["bst", "taxi"] : [chart]);

/**
 * What is wrong with the accounts a diya-gl/5 book declares: a long code its
 * chart does not have, two ids that are one account, or no product to say
 * which chart they are on.
 * @param {Object} book - parsed book.toml
 * @returns {string[]}
 */
export function longCodeFaults(book) {
  const chart = chartOfBook(book);
  if (chart === undefined) {
    const isNamedByCode = Object.values(book?.accounts || {}).some((declared) => Object.keys(declared).some((id) => !NUMBER.test(id)));
    return isNamedByCode && book.entityInformation?.["diya-gl:product"] === undefined
      ? ["book/entityInformation: diya-gl:product is missing, and it says which chart the book's accounts are on"]
      : [];
  }
  const faults = [];
  for (const [table, declared] of Object.entries(book?.accounts || {})) {
    const idOfAccount = new Map();
    for (const id of Object.keys(declared)) {
      const account = longCodeOf(chart, id) ?? id;
      if (!NUMBER.test(id) && !chartsOf(chart).some((name) => isOnChart(name, account))) {
        faults.push(`book/accounts/${table}: "${id}" is not an account of the book's chart`);
      } else if (idOfAccount.has(account)) {
        faults.push(`book/accounts/${table}: "${idOfAccount.get(account)}" and "${id}" are the same account`);
      } else idOfAccount.set(account, id);
    }
  }
  return faults;
}

/**
 * The book and lines with each account that they name by its number named by
 * its long code, and its accounts in the order of its chart. The format
 * marker is left for the caller.
 * @param {Object} book
 * @param {Array} lines
 * @returns {{ book: Object, lines: Array }}
 */
export function withLongCodes(book, lines) {
  const chart = chartOfBook(book, { lines });
  const named = withAccountsRenamed(book, lines, (id) => (chart && longCodeOf(chart, id)) ?? id);
  return { book: withAccountsInKeyOrder(named.book), lines: named.lines };
}

function namesAnAccountByNumber(book, lines) {
  const chart = chartOfBook(book, { lines });
  if (!chart) return false;
  let isFound = false;
  withAccountsRenamed(book, lines, (id) => {
    const longCode = longCodeOf(chart, id);
    if (longCode && longCode !== id) isFound = true;
    return id;
  });
  return isFound;
}

function markedV5(book) {
  return { ...book, documentInfo: { ...book.documentInfo, "diya-gl:formatVersion": FORMAT_VERSION_V5 } };
}

/**
 * The book and lines as diya-gl/5: each account by its long code, in the
 * lines, the book and the history, so the last change can still be undone.
 * An account outside the book's chart stays as it is, for the book's checks
 * to name. A diya-gl/5 book has any number it still holds changed too, and
 * is returned as it is when it holds none. A format later than the engine
 * reads is refused.
 * @param {Object} book
 * @param {Array} lines
 * @returns {{ book: Object, lines: Array }}
 */
export function migrateToV5(book, lines) {
  const isV5 = schemaVersionOf(book) === "v5";
  if (isV5 && !namesAnAccountByNumber(book, lines)) return { book, lines };
  const named = withLongCodes(book, lines);
  if (isV5) return named;
  // The migrations to diya-gl/4 state each account's class, which they look
  // up by its long code.
  const v4 = migrateToV4(named.book, named.lines);
  return { book: markedV5(v4.book), lines: v4.lines };
}

/**
 * A book a writer builds, as diya-gl/5: marked with the format, each
 * declared account stating its class and concept, in the order of its chart.
 * @param {Object} book
 * @returns {Object}
 */
export function bookAsV5(book) {
  return withAccountsInKeyOrder(markedV5(bookAsV3(book)));
}

/**
 * The book as every writer writes it: stamped with this build's provenance,
 * the diya-gl/5 marker among them, and each declared account stating its
 * class and concept.
 * @param {Object} book
 * @returns {Object}
 */
export function stampV5(book) {
  return withAccountClasses(stampBook(book));
}
