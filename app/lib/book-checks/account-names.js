// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// account-names.js — the words by which a check names an account to a person:
// the name that the book gives it, or the name that its chart does.

import { ACCOUNT_CODES, chartOfBook } from "../account-codes.js";

function namesInBook(book) {
  const names = new Map();
  for (const table of Object.values(book?.accounts || {})) {
    for (const [account, declared] of Object.entries(table || {})) {
      if (declared?.accountMainDescription) names.set(account, declared.accountMainDescription);
    }
  }
  return names;
}

// A long code means one thing on every chart, so an account off the book's own
// chart still has a name. A number means what the book's chart says it means.
function nameOnCharts(book, id) {
  const byNumber = (ACCOUNT_CODES[chartOfBook(book)] || []).find((entry) => entry.account === id);
  const entry =
    byNumber ??
    Object.values(ACCOUNT_CODES)
      .flat()
      .find((one) => one.longCode === id);
  return entry?.name;
}

/**
 * An account's name, with its code in brackets where another account of the
 * book has the same name. An account with no name goes by its code.
 * @param {Object} book - parsed book.toml
 * @param {string|number} account
 * @returns {string}
 */
export function accountNameOf(book, account) {
  const id = String(account);
  const names = namesInBook(book);
  const own = names.get(id);
  if (own === undefined) return nameOnCharts(book, id) ?? id;
  const isShared = [...names].some(([other, name]) => other !== id && name === own);
  return isShared ? `${own} (${id})` : own;
}
