// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { JOURNALS_CHECK_ROW, JOURNALS_DEBIT_LESS_CREDIT_COLUMN, JOURNALS_SHEET, JOURNALS_YEAR_TOTAL_ROW } from "../layout.js";
import { journalCodeColumns } from "../journal-columns.js";

export const JOURNAL_COLUMNS_AGREE_CHECK =
  "Journals: each code's year total agrees with its months and with the trial balance (row 16, from column L)";
export const JOURNAL_LINES_HAVE_COLUMN_CHECK = "Journals: every line's code has a column (J16)";
export const JOURNAL_TOTALS_CHECK = "Journals: each code's year total (row 15) = the book's journals on that account";

export function checkJournals({ check, expected, journalDebit, num, results }) {
  const sheet = results[JOURNALS_SHEET];
  if (!sheet) return;
  const columns = journalCodeColumns();
  const apart = columns.reduce((total, { column }) => total + Math.abs(num(sheet[`${column}${JOURNALS_CHECK_ROW}`])), 0);
  check(JOURNAL_COLUMNS_AGREE_CHECK, apart, 0, 0.005);
  check(JOURNAL_LINES_HAVE_COLUMN_CHECK, num(sheet[`${JOURNALS_DEBIT_LESS_CREDIT_COLUMN}${JOURNALS_CHECK_ROW}`]), 0, 0.005);
  if (!expected.journals) return;
  const differing = columns.reduce(
    (total, { account, column }) => total + Math.abs(num(sheet[`${column}${JOURNALS_YEAR_TOTAL_ROW}`]) - journalDebit(account)),
    0,
  );
  check(JOURNAL_TOTALS_CHECK, differing, 0, 0.005);
}
