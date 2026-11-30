// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-v3.js — a book in the diya-gl/3 format: each declared account
// states its class and, for a Company account, the FRC concept of the filed
// accounts it feeds, and each line's posting status uses the GL words.
//
// A book written by an older engine reads as diya-gl/2 or earlier and is
// validated against v2 as it was saved. It then becomes v3 in memory, so
// every edit, report and writer sees one format: its classes and concepts
// come from the account classes table, and v2's draft and voided read as
// proposed and cancelled. No figure changes, because neither field enters a
// calculation.

import { accountClassesOfBook } from "./account-classes.js";
import { stampBook } from "./provenance.js";
import { memberNominalValue } from "./share-nominal.js";

export const FORMAT_VERSION_V3 = "diya-gl/3";

const PRODUCT_ID_BY_SCHEMA_NAME = { BasicSoleTrader: "bst", TaxiDriver: "taxi", SelfEmployed: "se", Company: "ltd" };

const V3_POSTING_STATUS = { draft: "proposed", voided: "cancelled" };

/**
 * A copy of book whose declared accounts state their class, and for a
 * Company account the concept it feeds, where the account classes table
 * knows the account. A class or concept the book already states is kept.
 * A book that declares no product the engine knows is returned unchanged.
 * @param {Object} book
 * @returns {Object}
 */
export function withAccountClasses(book) {
  const product = PRODUCT_ID_BY_SCHEMA_NAME[book?.entityInformation?.["diya-gl:product"]];
  if (!product || !book.accounts) return book;
  const classes = accountClassesOfBook(book, product);
  const accounts = {};
  for (const [table, declared] of Object.entries(book.accounts)) {
    accounts[table] = {};
    for (const [id, account] of Object.entries(declared)) {
      const entry = classes.get(id);
      const stated = { ...account };
      if (entry && stated["diya-gl:accountClass"] === undefined) stated["diya-gl:accountClass"] = entry.accountClass;
      if (entry?.frs102 && stated["diya-gl:summaryConcept"] === undefined) stated["diya-gl:summaryConcept"] = entry.frs102.concept;
      accounts[table][id] = stated;
    }
  }
  return { ...book, accounts };
}

/**
 * The line with its posting status in the GL words v3 uses.
 * @param {Object} line
 * @returns {Object}
 */
export function lineAsV3(line) {
  const status = V3_POSTING_STATUS[line.postingStatus];
  return status ? { ...line, postingStatus: status } : line;
}

/**
 * The book and lines as diya-gl/3. A book already marked diya-gl/3 is
 * returned as it is; any other book is marked diya-gl/3, its accounts state
 * their classes and concepts, and its lines use the v3 posting status words.
 * @param {Object} book
 * @param {Array} lines
 * @returns {{ book: Object, lines: Array }}
 */
export function migrateToV3(book, lines) {
  if (book?.documentInfo?.["diya-gl:formatVersion"] === FORMAT_VERSION_V3) return { book, lines };
  return { book: bookAsV3(book), lines: lines.map(lineAsV3) };
}

/**
 * A book a writer builds, as diya-gl/3: marked with the format, each
 * declared account stating its class and concept.
 * @param {Object} book
 * @returns {Object}
 */
export function bookAsV3(book) {
  const marked = { ...book, documentInfo: { ...book.documentInfo, "diya-gl:formatVersion": FORMAT_VERSION_V3 } };
  // A book that predates diya-gl/2 states no nominal value, and v3 states one
  // on every member: state the £1 it was read as.
  if (book.members) marked.members = book.members.map((member) => ({ ...member, nominalValue: memberNominalValue(member, book) }));
  return withAccountClasses(marked);
}

/**
 * The book as every writer writes it: stamped with this build's provenance,
 * the diya-gl/3 marker among them, and each declared account stating its
 * class and concept.
 * @param {Object} book
 * @returns {Object}
 */
export function stampV3(book) {
  return withAccountClasses(stampBook(book));
}
