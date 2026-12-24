// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-v4.js — a book in the diya-gl/4 format: diya-gl/3 with a line
// field, diya-gl:reverseOn, naming the day an accrual or prepayment reverses.
//
// A book written as diya-gl/3 or earlier is validated against the schema of
// the version it was saved in, then becomes diya-gl/4 in memory, so every
// edit, report and writer sees one format. No figure changes: a book of an
// earlier version holds no reverseOn line, and v3's own migration
// (diya-gl-v3.js) changes none either.

import { schemaVersionOf } from "./app-resources.js";
import { bookAsV3, migrateToV3, withAccountClasses } from "./diya-gl-v3.js";
import { withAccountNumbers } from "./diya-gl-v5.js";
import { stampBook } from "./provenance.js";

export const FORMAT_VERSION_V4 = "diya-gl/4";

function markedV4(book) {
  return { ...book, documentInfo: { ...book.documentInfo, "diya-gl:formatVersion": FORMAT_VERSION_V4 } };
}

/**
 * The book and lines as diya-gl/4. A book already marked diya-gl/4 is
 * returned as it is. A diya-gl/5 book takes the account numbers in place of
 * its long codes. Any other book takes v3's migration. A format later than
 * the engine reads is refused.
 * @param {Object} book
 * @param {Array} lines
 * @returns {{ book: Object, lines: Array }}
 */
export function migrateToV4(book, lines) {
  if (book?.documentInfo?.["diya-gl:formatVersion"] === FORMAT_VERSION_V4) return { book, lines };
  if (schemaVersionOf(book) === "v5") {
    const v5 = withAccountNumbers(book, lines);
    return { book: markedV4(v5.book), lines: v5.lines };
  }
  const v3 = migrateToV3(book, lines);
  return { book: markedV4(v3.book), lines: v3.lines };
}

/**
 * A book a writer builds, as diya-gl/4: marked with the format, each
 * declared account stating its class and concept.
 * @param {Object} book
 * @returns {Object}
 */
export function bookAsV4(book) {
  return markedV4(bookAsV3(book));
}

/**
 * The book as every writer writes it: stamped with this build's provenance,
 * the diya-gl/4 marker among them, and each declared account stating its
 * class and concept.
 * @param {Object} book
 * @returns {Object}
 */
export function stampV4(book) {
  return withAccountClasses(stampBook(book));
}
