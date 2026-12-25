// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// number-form-book.js — a book as an older engine saved it: its accounts by
// number, with no format marker and no account class or concept.

import { ACCOUNT_CODES, chartOfBook } from "../../lib/account-codes.js";
import { withAccountsRenamed } from "../../lib/diya-gl-v5.js";

export function asSavedInV2(book, lines) {
  const numbers = new Map(ACCOUNT_CODES[chartOfBook(book)].map(({ account, longCode }) => [longCode, account]));
  const numbered = withAccountsRenamed(book, lines, (id) => numbers.get(id) ?? id);
  const { "diya-gl:formatVersion": _marker, ...documentInfo } = book.documentInfo;
  const accounts = Object.fromEntries(
    Object.entries(numbered.book.accounts).map(([table, declared]) => [
      table,
      Object.fromEntries(
        Object.entries(declared).map(([account, stated]) => {
          const { "diya-gl:accountClass": _class, "diya-gl:summaryConcept": _concept, ...rest } = stated;
          return [account, rest];
        }),
      ),
    ]),
  );
  return { book: { ...numbered.book, documentInfo, accounts }, lines: numbered.lines };
}
