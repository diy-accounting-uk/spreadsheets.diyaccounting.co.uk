// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-edits-partnership.js — The named edit only a partnership or LLP
// book carries: the partners register book.toml holds. A book edit, taking
// (book, lines, params) like every edit and returning a new book; it mutates
// neither input.

import { validateBook, validateLines } from "./diya-gl-schema.js";

const PARTNERSHIP_STRUCTURES = new Set(["partnership", "llp"]);

/**
 * Replace the partners register of a partnership or LLP book. A partner a
 * line names by diya-gl:partnerID has to stay on the register, so the lines
 * are checked against the new book as well as the book itself.
 * @param {Object} book - parsed book.toml
 * @param {Array} lines - the book's current lines.jsonl entries (unchanged)
 * @param {{partners: Array<{partnerID: string, name: string, profitShare: number, salary?: number,
 *   interestOnCapitalRate?: number, capitalOpening?: number, currentOpening?: number, appointedDate?: string,
 *   ceasedDate?: string, utr?: string, nino?: string, addressLine?: string, postcode?: string,
 *   designatedMember?: boolean, capitalClass?: string}>}} params
 * @returns {Object} a new book carrying the register
 */
export function setPartners(book, lines, params) {
  const { partners } = params;
  if (!Array.isArray(partners)) throw new Error(`setPartners expects partners as an array, got "${partners}"`);
  const structure = book?.entityInformation?.["diya-gl:businessStructure"];
  if (!PARTNERSHIP_STRUCTURES.has(structure)) {
    throw new Error(
      `setPartners refuses a sole trader's book: set entityInformation diya-gl:businessStructure to "partnership" or "llp" first`,
    );
  }
  const seen = new Set();
  for (const partner of partners) {
    if (seen.has(partner?.partnerID)) throw new Error(`setPartners refuses partnerID "${partner.partnerID}" given twice`);
    seen.add(partner?.partnerID);
  }

  const changed = { ...book, partners };
  const bookCheck = validateBook(changed);
  if (!bookCheck.valid) throw new Error(`setPartners would make the book invalid: ${bookCheck.errors.join("; ")}`);
  const lineCheck = validateLines(lines, changed);
  if (!lineCheck.valid) throw new Error(`setPartners would leave the lines invalid: ${lineCheck.errors.join("; ")}`);
  return changed;
}

export const PARTNERSHIP_BOOK_EDITS = { setPartners };
