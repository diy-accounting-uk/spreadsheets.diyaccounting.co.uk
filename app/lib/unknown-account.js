// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// unknown-account.js — the refusal of a question on an account that a book
// does not have. An answer of no lines and no balance would read as an
// account with nothing on it.

import { chartOfBook, longCodeOf } from "./account-codes.js";
import { BANK_ACCOUNT_FILES } from "./ltd-layout.js";
import { COMPANY_ACCOUNT_NAMES, POSTING_ACCOUNTS } from "./posting-rules.js";

const IN_THE_BOOK = "The accounts table of the book lists the accounts it has.";

/** A question on an account that the book does not have. */
export class UnknownAccountError extends Error {
  /**
   * @param {Array<{account: string, longCode?: string}>} unknown - each account, with its long code when it is an old number
   * @param {string} [whereTheListIs] - the sentence that says where the accounts are listed
   */
  constructor(unknown, whereTheListIs = IN_THE_BOOK) {
    const names = unknown.map(({ account }) => `"${account}"`);
    const renamed = unknown.filter(({ longCode }) => longCode).map(({ account, longCode }) => `${account} is ${longCode} now.`);
    const subject = names.length === 1 ? `no account ${names[0]}` : `no accounts ${names.slice(0, -1).join(", ")} or ${names.at(-1)}`;
    super([`The book has ${subject}.`, ...renamed, whereTheListIs].join(" "));
    this.name = "UnknownAccountError";
    this.unknown = unknown;
  }
}

// The accounts that a Company's figures can reach without a word in its
// chart, such as the Corporation Tax charge. A bank account is one only when
// the book has it.
const isWorkedOut = (account) =>
  (Object.hasOwn(COMPANY_ACCOUNT_NAMES, account) || Object.hasOwn(POSTING_ACCOUNTS, account)) &&
  !Object.hasOwn(BANK_ACCOUNT_FILES, account);

function refuse(book, asked, isKnown) {
  const unknown = asked.map(String).filter((account) => !isKnown(account));
  if (unknown.length === 0) return;
  const chart = chartOfBook(book);
  throw new UnknownAccountError(
    unknown.map((account) => {
      const longCode = chart && longCodeOf(chart, account);
      return { account, ...(longCode && longCode !== account && { longCode }) };
    }),
  );
}

/**
 * Refuse the accounts that the book does not have: it declares them in no
 * table, no line of it is on them, and its figures do not work them out.
 * @param {Object} book
 * @param {Array} lines - every line of the book
 * @param {Array<string|number>} asked
 * @throws {UnknownAccountError}
 */
export function refuseUnknownAccounts(book, lines, asked) {
  const has = new Set(Object.values(book?.accounts || {}).flatMap((declared) => Object.keys(declared || {})));
  for (const line of lines) has.add(String(line.accountMainID));
  const isCompany = chartOfBook(book) === "ltd";
  refuse(book, asked, (account) => has.has(account) || (isCompany && isWorkedOut(account)));
}

/**
 * Refuse a bank account that the book neither declares nor has a bank line on.
 * @param {Object} book
 * @param {Array} lines - every line of the book
 * @param {string|number} asked
 * @throws {UnknownAccountError}
 */
export function refuseUnknownBankAccount(book, lines, asked) {
  const has = new Set(Object.keys(book?.accounts?.bank || {}));
  for (const line of lines) if (line.sourceJournalID === "bank") has.add(String(line["diya-gl:bankAccountID"] ?? line.accountMainID));
  refuse(book, [asked], (account) => has.has(account));
}
