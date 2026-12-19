// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// ltd-bank-balances.test.js — the month by month bank balances a Company
// book's Bank view prints: each month opens at the close of the month
// before, and the last month closes at the account's trial balance figure.
// A "BC" line is the opening balance only on the period's first day; on any
// other day it is a transfer to or from the Cash account.

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { loadDiyaGlData, extractTaxDataFromBook } from "../lib/diya-gl-loader.js";
import { bankBalancesByMonth } from "../lib/book-checks/se.js";
import { trialBalanceReport } from "../lib/book-queries.js";
import { BANK_ACCOUNT_FILES } from "../lib/ltd-layout.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const COMPANY_EXAMPLES = JSON.parse(readFileSync(resolve(ROOT, "scripts", "example-books.json"), "utf8")).ltd;
const BANK_ACCOUNTS = Object.keys(BANK_ACCOUNT_FILES);
const toThePenny = (value) => Math.round(value * 100) / 100;

describe.each(COMPANY_EXAMPLES.map((example) => [example.key, example]))("the bank balances of %s", (key, example) => {
  const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", example.dir, example.product));
  const period = { start: book.documentInfo.periodCoveredStart, end: book.documentInfo.periodCoveredEnd };
  const trialBalance = trialBalanceReport(book, lines, extractTaxDataFromBook(book, "ltd"));

  it.each(BANK_ACCOUNTS)("account %s opens each month at the last close and closes the year at its trial balance figure", (account) => {
    const months = bankBalancesByMonth(lines, account, period, { product: "ltd" });
    const reopened = months.slice(1).filter((month, index) => toThePenny(month.opening) !== toThePenny(months[index].closing));
    expect(reopened.map((month) => `${month.month} opens at ${month.opening}`)).toEqual([]);
    const row = trialBalance.accounts.find((entry) => entry.account === account);
    const figure = row ? toThePenny((row.debit || 0) - (row.credit || 0)) : 0;
    expect(toThePenny(months.at(-1).closing)).toBe(figure);
  });
});
