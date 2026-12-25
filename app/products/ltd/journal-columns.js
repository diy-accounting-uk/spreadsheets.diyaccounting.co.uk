// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { JOURNAL_CODES } from "../../lib/journal-codes.js";
import { JOURNALS_FIRST_CODE_COLUMN } from "./layout.js";

const columnNumber = (column) => [...column].reduce((total, letter) => total * 26 + letter.charCodeAt(0) - 64, 0);
const columnName = (number) =>
  number > 26
    ? columnName(Math.floor((number - 1) / 26)) + String.fromCharCode(65 + ((number - 1) % 26))
    : String.fromCharCode(64 + number);

/**
 * The Journals sheet's column for each journal code, in sheet order.
 * @returns {Array<{code: string, account: string, trialBalanceRow: number, name: string, column: string}>}
 */
export function journalCodeColumns() {
  const first = columnNumber(JOURNALS_FIRST_CODE_COLUMN);
  return JOURNAL_CODES.map((entry, index) => ({ ...entry, column: columnName(first + index) }));
}
