// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// unknown-account.js — the refusal of an account that a book does not have:
// of a question on it, whose answer of no lines and no balance would read as
// an account with nothing on it, and of an edit that would write it, after
// which the saved book would not open.

import { chartOfBook, longCodeOf } from "./account-codes.js";
import { withAccountsRenamed } from "./diya-gl-v5.js";
import { BANK_ACCOUNT_FILES } from "./ltd-layout.js";
import { COMPANY_ACCOUNT_NAMES, POSTING_ACCOUNTS } from "./posting-rules.js";

const IN_THE_BOOK = "The accounts table of the book lists the accounts it has.";

function noSuchAccounts(accounts) {
  const names = accounts.map((account) => `"${account}"`);
  return names.length === 1
    ? `The book has no account ${names[0]}.`
    : `The book has no accounts ${names.slice(0, -1).join(", ")} or ${names.at(-1)}.`;
}

/** An account that the book does not have. */
export class UnknownAccountError extends Error {
  /**
   * @param {Object} book
   * @param {Array<string>} accounts - the accounts it does not have
   * @param {Object} [words]
   * @param {string} [words.lead] - the first sentence, for an edit that says what it expects
   * @param {string} [words.whereTheListIs] - the sentence that says where the accounts are listed
   */
  constructor(book, accounts, { lead = noSuchAccounts(accounts), whereTheListIs = IN_THE_BOOK } = {}) {
    const chart = chartOfBook(book);
    const renamed = accounts.flatMap((account) => {
      const longCode = chart && longCodeOf(chart, account);
      return longCode && longCode !== account ? [`${account} is ${longCode} now.`] : [];
    });
    super([lead, ...renamed, whereTheListIs].join(" "));
    this.name = "UnknownAccountError";
    this.saidWith = (whereItIs) => new UnknownAccountError(book, accounts, { lead, whereTheListIs: whereItIs });
  }
}

// The accounts that a Company's figures can reach without a word in its
// chart, such as the Corporation Tax charge. A bank account is one only when
// the book has it.
const isWorkedOut = (account) =>
  (Object.hasOwn(COMPANY_ACCOUNT_NAMES, account) || Object.hasOwn(POSTING_ACCOUNTS, account)) &&
  !Object.hasOwn(BANK_ACCOUNT_FILES, account);

const declaredIn = (book) => new Set(Object.values(book?.accounts || {}).flatMap((declared) => Object.keys(declared || {})));

function refuse(book, asked, isKnown) {
  const unknown = asked.map(String).filter((account) => !isKnown(account));
  if (unknown.length > 0) throw new UnknownAccountError(book, unknown);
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
  const has = declaredIn(book);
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

// A book with no bank accounts keeps its one statement and reconciliation on "bank".
const THE_BANK = "bank";

// Every account that the fields of a book, its chart apart, or its lines name.
function accountsNamed(book, lines) {
  const named = new Set();
  withAccountsRenamed(book, lines, (id) => {
    named.add(String(id));
    return id;
  });
  return named;
}

function newlyNamed(before, after) {
  return [...after].filter((account) => !before.has(account));
}

/**
 * Refuse an edit that writes an account which the book after it does not
 * declare, or that declares an account by its old number. A budget may also
 * be for an account that a Company's figures work out, such as the wages paid
 * through PAYE.
 * @param {{book: Object, lines: Array}} before
 * @param {{book: Object, lines: Array}} after
 * @throws {UnknownAccountError}
 */
export function refuseUndeclaredAccounts(before, after) {
  const fieldsOf = ({ "accounts": _accounts, "diya-gl:history": _history, ...fields }) => fields;
  const { book } = after;
  const declared = declaredIn(book);
  const chart = chartOfBook(book);
  const isBankOfBook = (account) => account === THE_BANK && Object.keys(book.accounts?.bank || {}).length === 0;
  const isBudgeted = (account) =>
    chart === "ltd" && isWorkedOut(account) && (book.budget || []).some((row) => row.accountMainID === account);

  const inLines = after.lines === before.lines ? [] : newlyNamed(accountsNamed({}, before.lines), accountsNamed({}, after.lines));
  const inFields =
    book === before.book
      ? []
      : newlyNamed(accountsNamed(fieldsOf(before.book), []), accountsNamed(fieldsOf(book), [])).filter(
          (account) => !isBankOfBook(account) && !isBudgeted(account),
        );
  const byNumber = newlyNamed(declaredIn(before.book), declared).filter((account) => {
    const longCode = chart && longCodeOf(chart, account);
    return longCode && longCode !== account;
  });
  const unknown = new Set([...inLines, ...inFields].filter((account) => !declared.has(account)).concat(byNumber));
  if (unknown.size > 0) throw new UnknownAccountError(book, [...unknown]);
}
