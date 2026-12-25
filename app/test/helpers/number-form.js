// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// number-form.js — a book and its lines with each account of the chart named
// by its number, as a book of the formats before diya-gl/5 names it.

import { ACCOUNT_CODES, chartOfBook } from "../../lib/account-codes.js";
import { withAccountsRenamed } from "../../lib/diya-gl-v5.js";

export const numberOf = (chart, id) => ACCOUNT_CODES[chart].find(({ longCode }) => longCode === id)?.account ?? id;

export function inNumbers(book, lines) {
  const chart = chartOfBook(book);
  return withAccountsRenamed(book, lines, (id) => numberOf(chart, id));
}
