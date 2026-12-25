// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// closed-lists.js — the fields of a line that take one of a few values, such
// as measurableUnitOfMeasure, as the lines schema lists them. A line with any
// other value there is saved, and the saved book is then refused.

import { fieldsOfLines } from "./diya-gl-canonical.js";

/**
 * The values that a field of a line takes.
 * @param {Object} book - for the version of its schema
 * @param {string} field
 * @returns {Array|undefined} undefined for a field that takes any value
 */
function listOf(book, field) {
  return fieldsOfLines(book)[field]?.enum;
}

/**
 * Refuse a value that a field of a line does not take.
 * @param {Object} book
 * @param {string} field - the line's field, by its name in the schema
 * @param {*} value - undefined for a line without the field
 * @param {string} edit - the edit that would write it
 * @throws {Error} naming the values that the field takes
 */
export function refuseUnlisted(book, field, value, edit) {
  const list = listOf(book, field);
  if (!list || value === undefined || list.includes(value)) return;
  throw new Error(`${edit} refuses ${field} "${value}". It takes one of: ${list.join(", ")}`);
}

/**
 * Refuse an edit whose new or changed lines have such a value. A value that
 * the line had before the edit is left for the book's checks.
 * @param {Object} book
 * @param {Array} before - the lines before the edit
 * @param {Array} after - the lines after it
 * @param {string} edit
 * @throws {Error}
 */
export function refuseUnlistedInLines(book, before, after, edit) {
  if (before === after) return;
  const held = new Set(before);
  const wasOf = new Map(before.map((line) => [line.entryNumber, line]));
  for (const line of after) {
    if (held.has(line)) continue;
    const was = wasOf.get(line.entryNumber) ?? {};
    for (const [field, value] of Object.entries(line)) if (value !== was[field]) refuseUnlisted(book, field, value, edit);
  }
}
