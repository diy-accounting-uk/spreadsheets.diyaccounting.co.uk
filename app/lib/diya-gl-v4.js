// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-v4.js — a book in the diya-gl/4 format: diya-gl/3 with a line
// field, diya-gl:reverseOn, naming the day an accrual or prepayment reverses.
//
// A book written as diya-gl/3 or earlier is validated against the schema of
// the version it was saved in, then becomes diya-gl/4 on its way to
// diya-gl/5 (diya-gl-v5.js). No figure changes: a book of an
// earlier version holds no reverseOn line, and v3's own migration
// (diya-gl-v3.js) changes none either.

import { migrateToV3 } from "./diya-gl-v3.js";

export const FORMAT_VERSION_V4 = "diya-gl/4";

function markedV4(book) {
  return { ...book, documentInfo: { ...book.documentInfo, "diya-gl:formatVersion": FORMAT_VERSION_V4 } };
}

/**
 * The book and lines as diya-gl/4. A book already marked diya-gl/4 is
 * returned as it is. A book of an earlier format takes v3's migration.
 * @param {Object} book
 * @param {Array} lines
 * @returns {{ book: Object, lines: Array }}
 */
export function migrateToV4(book, lines) {
  if (book?.documentInfo?.["diya-gl:formatVersion"] === FORMAT_VERSION_V4) return { book, lines };
  const v3 = migrateToV3(book, lines);
  return { book: markedV4(v3.book), lines: v3.lines };
}
