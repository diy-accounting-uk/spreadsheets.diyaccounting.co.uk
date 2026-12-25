// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// month-end-checks.js — Whether a book is ready to close a month. For each
// bank account it asks three things: is there a statement that reaches the
// month's last day (a cash account takes none), does the book agree with
// the latest statement balance up to then, and do the provisional lines
// still stand for what the book expects after its last statement. The same function runs on the person's
// computer and on the server's schedule, which sends an alert when a month
// is not ready. Nothing here reads or writes a file.

import { reconcilableAccounts, bankReconciliation, RECONCILIATIONS_FIELD } from "./diya-gl-reconcile.js";
import { provisionalLines, PROVISIONAL } from "./provisional-lines.js";
import { accountNameOf } from "./book-checks/account-names.js";

export const MONTH_END_KINDS = ["statement-missing", "reconciliation-difference", "provisional-stale", "provisional-refresh"];

const IMPORT_LOG_FIELD = "diya-gl:importLog";
const STATEMENT_BALANCES_FIELD = "diya-gl:statementBalances";

const day = (value) => (value instanceof Date ? value.toISOString() : String(value ?? "")).slice(0, 10);
const pence = (amount) => Math.round((Number(amount) || 0) * 100);
const pounds = (p) => `£${(Math.abs(p) / 100).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
// A balance keeps its sign, so an overdrawn account reads as one.
const signedPounds = (p) => `${p < 0 ? "-" : ""}${pounds(p)}`;

function monthEndOf(month) {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number, 0)).toISOString().slice(0, 10);
}

function previousMonth(today) {
  const [year, number] = today.split("-").map(Number);
  const index = year * 12 + (number - 1) - 1;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

export const NO_STATEMENT_FIELD = "diya-gl:noStatement";
const CASH_NAME = /\bcash\b/i;

/**
 * Whether the account takes a statement: false when the book marks it
 * diya-gl:noStatement, true when the book marks it false, and otherwise
 * false only for an account named as cash.
 * @param {Object} book
 * @param {string} account
 * @returns {boolean}
 */
export function takesStatement(book, account) {
  const declared = book?.accounts?.bank?.[account];
  if (typeof declared?.[NO_STATEMENT_FIELD] === "boolean") return !declared[NO_STATEMENT_FIELD];
  return !CASH_NAME.test(declared?.accountMainDescription ?? "");
}

const declaresBankAccounts = (book) => Object.keys(book?.accounts?.bank || {}).length > 0;
const isProvisionalOn = (line, account) =>
  line.postingStatus === PROVISIONAL && line.sourceJournalID === "bank" && line["diya-gl:bankAccountID"] === account;

/**
 * The last day a statement of the account reaches: the latest statement
 * balance the book records for it, or the last day of a statement the
 * import log holds for it. Lines the book holds are not a statement.
 * @param {Object} book
 * @param {string} account
 * @returns {string|null} YYYY-MM-DD
 */
export function statementReach(book, account) {
  const days = [
    ...(book?.[STATEMENT_BALANCES_FIELD]?.[account] || []).map((entry) => day(entry.date)),
    ...(book?.[IMPORT_LOG_FIELD] || [])
      .filter((entry) => entry.bankAccountID === account && entry.accepted)
      .map((entry) => day(entry.toDate)),
  ].filter(Boolean);
  return days.length ? days.sort().at(-1) : null;
}

// The latest statement balance recorded for the account on or before a day.
function latestBalanceDay(book, account, through) {
  const days = (book?.[STATEMENT_BALANCES_FIELD]?.[account] || []).map((entry) => day(entry.date)).filter((one) => one && one <= through);
  return days.length ? days.sort().at(-1) : null;
}

const provisionalKey = (line) => `${day(line.postingDate)}|${line.debitCreditCode}|${pence(line.amount)}|${line.detailComment ?? ""}`;

// The provisional lines the account holds against the ones provisionalLines
// would make now: stale ones dated on or before the statement's reach, and
// whether the set wants refreshing.
function provisionalState(book, lines, account, reach, options) {
  const held = lines.filter((line) => isProvisionalOn(line, account));
  const stale = held.filter((line) => reach !== null && day(line.postingDate) <= reach).map((line) => line.entryNumber);
  if (!declaresBankAccounts(book) || reach === null)
    return { held: held.length, expected: null, stale, refresh: false, missing: [], extra: [] };
  const expected = provisionalLines(book, lines, {
    bankAccountID: account,
    after: reach,
    ...(options.through && { through: options.through }),
    ...(options.taxData && { taxData: options.taxData }),
    ...(options.results && { results: options.results }),
  }).lines;
  const heldKeys = new Map(held.filter((line) => day(line.postingDate) > reach).map((line) => [provisionalKey(line), line]));
  const expectedKeys = new Map(expected.map((line) => [provisionalKey(line), line]));
  const missing = [...expectedKeys].filter(([key]) => !heldKeys.has(key)).map(([, line]) => line);
  const extra = [...heldKeys].filter(([key]) => !expectedKeys.has(key)).map(([, line]) => line.entryNumber);
  return {
    held: held.length,
    expected: expected.length,
    stale,
    refresh: missing.length > 0 || extra.length > 0,
    missing: missing.map((line) => ({
      postingDate: day(line.postingDate),
      amount: line.amount,
      debitCreditCode: line.debitCreditCode,
      detailComment: line.detailComment,
    })),
    extra,
  };
}

/**
 * Whether the book is ready to close a month, account by account, and the
 * items in the way, each with a plain sentence:
 * - statement-missing: no statement of the account reaches the month's last
 *   day; an account that takes no statement (takesStatement) never has one;
 * - reconciliation-difference: at the latest statement balance on or before
 *   the month's last day, the book with its open items differs from it;
 * - provisional-stale: provisional lines dated on or before the statement's
 *   reach, which the statement should have replaced;
 * - provisional-refresh: the provisional lines after the statement differ
 *   from the ones the book's history expects now.
 * A month whose reconciliation is signed off for an account says so.
 *
 * @param {Object} book
 * @param {Array} lines
 * @param {{month?: string, today?: string, through?: string, taxData?: Object, results?: Object}} [options]
 *   month YYYY-MM defaults to the month before today; today YYYY-MM-DD defaults to the UTC day
 * @returns {{month: string, monthEnd: string, ready: boolean, accounts: Array, items: Array<{kind: string, account: string, message: string}>}}
 */
export function monthEndStatus(book, lines, options = {}) {
  const today = options.today || new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) throw new Error(`monthEndStatus expects today as YYYY-MM-DD, got "${today}"`);
  const month = options.month || previousMonth(today);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(month))) throw new Error(`monthEndStatus expects month as YYYY-MM, got "${month}"`);
  const monthEnd = monthEndOf(month);
  const accounts = [];
  const items = [];
  for (const account of reconcilableAccounts(book)) {
    const name = declaresBankAccounts(book) ? accountNameOf(book, account) : "the bank";
    const reach = statementReach(book, account);
    const statement = takesStatement(book, account);
    const statementMissing = statement && (reach === null || reach < monthEnd);
    if (statementMissing) {
      items.push({
        kind: "statement-missing",
        account,
        message:
          reach === null
            ? `No statement of ${name} is recorded: import one, or record its balance at ${monthEnd}.`
            : `The last statement of ${name} reaches ${reach}, before the month ends on ${monthEnd}: import the rest, or record its balance at ${monthEnd}.`,
      });
    }

    const balanceDay = latestBalanceDay(book, account, monthEnd);
    let reconciliation = null;
    if (balanceDay !== null) {
      const { date, ledgerBalance, openTotal, expectedStatement, statementBalance, difference, reconciled } = bankReconciliation(
        book,
        lines,
        {
          account,
          date: balanceDay,
        },
      );
      reconciliation = { date, ledgerBalance, openTotal, expectedStatement, statementBalance, difference, reconciled };
      if (!reconciled) {
        items.push({
          kind: "reconciliation-difference",
          account,
          message: `At ${date} the statement of ${name} shows ${signedPounds(pence(statementBalance))} and the book with its open items ${signedPounds(pence(expectedStatement))}: ${pounds(pence(difference))} unexplained.`,
        });
      }
    }

    const provisional = provisionalState(book, lines, account, reach, options);
    if (provisional.stale.length > 0) {
      items.push({
        kind: "provisional-stale",
        account,
        message: `${provisional.stale.length} provisional line${provisional.stale.length === 1 ? "" : "s"} on ${name} ${provisional.stale.length === 1 ? "is" : "are"} dated on or before the statement's last day ${reach} (${provisional.stale.join(", ")}): the statement line should have replaced ${provisional.stale.length === 1 ? "it" : "them"}.`,
      });
    }
    if (provisional.refresh) {
      items.push({
        kind: "provisional-refresh",
        account,
        message: `The provisional lines on ${name} after ${reach} differ from what the book now expects (${provisional.missing.length} to add, ${provisional.extra.length} to drop): make them again.`,
      });
    }

    const signedOff = (book?.[RECONCILIATIONS_FIELD] || []).some((one) => one.account === account && day(one.date) === monthEnd);
    accounts.push({
      account,
      name,
      takesStatement: statement,
      statementReach: reach,
      statementMissing,
      reconciliation,
      provisional,
      signedOff,
    });
  }
  return { month, monthEnd, ready: items.length === 0, accounts, items };
}
