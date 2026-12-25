// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-reconcile.js — The reconciliations: a bank account against its
// statement, with the open items that explain the difference and a monthly
// sign-off that closes the month; a Company's VAT control account against
// the VAT returns filed; and a Company's control accounts, with the
// clearing accounts and suspense that should stand at zero.
//
// The bank account a line moves depends on the product. A book that declares
// bank accounts (Self Employed, Company) keeps a bank journal: a bank line
// moves the account it names in diya-gl:bankAccountID. A Basic Sole Trader
// or Taxi Driver book has no bank journal: each sale or purchase is the
// money as banked, so every one not paid in cash moves the one account
// BOOK_BANK_ACCOUNT. Nothing here reads or writes a file.

import { accountOfLongCode } from "./account-codes.js";
import { isPosted } from "./posting-status.js";
import { takesOff } from "./line-direction.js";
import { trialBalance, trialBalanceAccountLines } from "./book-queries.js";
import { closePeriod, periodClosesOf, isoDay, filingsOf } from "./diya-gl-filings.js";
import { validateBook } from "./diya-gl-schema.js";
import { accountNameOf } from "./book-checks/account-names.js";
import { UnknownAccountError } from "./unknown-account.js";

export const CLEARED_FIELD = "diya-gl:clearedDate";
export const RECONCILIATIONS_FIELD = "diya-gl:bankReconciliations";

/** The account a book without a bank journal reconciles: its sales and purchases not paid in cash. */
export const BOOK_BANK_ACCOUNT = "bank";

const COMPANY_PRODUCT = "Company";
const OPENING_BANK_CODE = "BC";
const pence = (amount) => Math.round((Number(amount) || 0) * 100);
const pounds = (p) => p / 100;
const dayOf = (value) => isoDay(value) ?? "";

const isCompany = (book) => book?.entityInformation?.["diya-gl:product"] === COMPANY_PRODUCT;
const declaresBankAccounts = (book) => Object.keys(book?.accounts?.bank || {}).length > 0;

/**
 * The bank accounts a book reconciles: those its chart declares, or
 * BOOK_BANK_ACCOUNT for a book with no bank journal.
 * @param {Object} book
 * @returns {string[]}
 */
export function reconcilableAccounts(book) {
  return declaresBankAccounts(book) ? Object.keys(book.accounts.bank) : [BOOK_BANK_ACCOUNT];
}

function refuseUnknownAccount(book, account, name) {
  if (!reconcilableAccounts(book).includes(account)) {
    throw new UnknownAccountError(book, [account], {
      lead: `${name}: the book reconciles ${reconcilableAccounts(book).join(", ")}, not "${account}".`,
    });
  }
}

// The money a posted line moves through the account, in pence: in positive,
// out negative; 0 for a line that does not move it.
function movementPence(book, line, account) {
  if (!isPosted(line)) return 0;
  if (declaresBankAccounts(book)) {
    if (line.sourceJournalID !== "bank" || String(line["diya-gl:bankAccountID"]) !== account) return 0;
    return line.debitCreditCode === "C" ? -pence(line.amount) : pence(line.amount);
  }
  if (line.paymentMethod === "cash") return 0;
  const creditNote = takesOff(line);
  if (line.sourceJournalID === "sales") return creditNote ? -pence(line.amount) : pence(line.amount);
  if (line.sourceJournalID === "purchases") return creditNote ? pence(line.amount) : -pence(line.amount);
  return 0;
}

const isOpeningLine = (line) => line["diya-gl:bankCode"] === OPENING_BANK_CODE;

/**
 * The lines that move a bank account, each with its movement, oldest first.
 * @param {Object} book
 * @param {Array} lines
 * @param {string} account
 * @returns {Array<{line: Object, movement: number}>} movement in pounds
 */
export function bankMovements(book, lines, account) {
  return lines
    .map((line) => ({ line, p: movementPence(book, line, account) }))
    .filter(({ p }) => p !== 0)
    .sort((a, b) =>
      dayOf(a.line.postingDate) < dayOf(b.line.postingDate) ? -1 : dayOf(a.line.postingDate) > dayOf(b.line.postingDate) ? 1 : 0,
    )
    .map(({ line, p }) => ({ line, movement: pounds(p) }));
}

// The latest statement balance recorded for the account on or before a day.
function statementOn(book, account, day) {
  return (book?.["diya-gl:statementBalances"]?.[account] || [])
    .map((entry) => ({ date: dayOf(entry.date), balance: entry.balance }))
    .filter((entry) => entry.date <= day)
    .sort((a, b) => (a.date < b.date ? -1 : 1))
    .at(-1);
}

/**
 * The book's balance of a bank account at the end of a day. A book with no
 * bank journal starts from the statement balance recorded before its
 * period, since it carries no opening bank balance of its own.
 * @param {Object} book
 * @param {Array} lines
 * @param {string} account
 * @param {string} day - YYYY-MM-DD
 * @returns {number} in pounds
 */
export function bankLedgerBalance(book, lines, account, day) {
  refuseUnknownAccount(book, account, "bankLedgerBalance");
  let total = 0;
  if (!declaresBankAccounts(book)) {
    const before = statementOn(book, account, previousDay(dayOf(book?.documentInfo?.periodCoveredStart)));
    total = pence(before?.balance ?? 0);
  }
  for (const { line, movement } of bankMovements(book, lines, account)) {
    if (dayOf(line.postingDate) <= day) total += pence(movement);
  }
  return pounds(total);
}

function previousDay(day) {
  if (!day) return "";
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

/**
 * The bank reconciliation of an account at a day: the book's balance, the
 * open items (lines dated on or before the day that the statement has not
 * cleared by then), the balance the statement should show, the statement's
 * own balance, and the difference left unexplained.
 * @param {Object} book
 * @param {Array} lines
 * @param {{account: string, date: string, statementBalance?: number}} params
 *   - statementBalance defaults to the one recorded for that day in diya-gl:statementBalances
 * @returns {{account: string, date: string, ledgerBalance: number, openItems: Array<{entryNumber: string,
 *   postingDate: string, detailComment?: string, amount: number}>, openTotal: number, expectedStatement: number,
 *   statementBalance: number|null, difference: number|null, reconciled: boolean}}
 */
export function bankReconciliation(book, lines, { account, date, statementBalance }) {
  refuseUnknownAccount(book, account, "bankReconciliation");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date))) throw new Error(`bankReconciliation expects date as YYYY-MM-DD, got "${date}"`);
  const ledgerBalance = bankLedgerBalance(book, lines, account, date);
  const openItems = bankMovements(book, lines, account)
    .filter(({ line }) => !isOpeningLine(line) && dayOf(line.postingDate) <= date)
    .filter(({ line }) => {
      const cleared = dayOf(line[CLEARED_FIELD]);
      return cleared === "" || cleared > date;
    })
    .map(({ line, movement }) => ({
      entryNumber: line.entryNumber,
      postingDate: dayOf(line.postingDate),
      ...(line.detailComment !== undefined && { detailComment: line.detailComment }),
      amount: movement,
    }));
  const openPence = openItems.reduce((total, item) => total + pence(item.amount), 0);
  const expectedPence = pence(ledgerBalance) - openPence;
  const recorded = statementOn(book, account, date);
  const statement = statementBalance ?? (recorded?.date === date ? recorded.balance : null);
  const difference = statement === null ? null : pounds(pence(statement) - expectedPence);
  return {
    account,
    date,
    ledgerBalance,
    openItems,
    openTotal: pounds(openPence),
    expectedStatement: pounds(expectedPence),
    statementBalance: statement,
    difference,
    reconciled: difference === 0,
  };
}

/**
 * Mark lines as cleared by the bank statement on a day: a line edit that
 * sets diya-gl:clearedDate. It moves no figure, so a filed or closed period
 * does not refuse it, but a bank reconciliation signed off on or after the
 * cleared date, under a close that still covers it, does: the mark would
 * change the open items that sign-off recorded.
 * @param {Object} book
 * @param {Array} lines
 * @param {{entryNumbers: string[], clearedDate: string}} params
 * @returns {Array}
 */
export function markCleared(book, lines, params) {
  const { entryNumbers, clearedDate } = params;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(clearedDate)))
    throw new Error(`markCleared expects clearedDate as YYYY-MM-DD, got "${clearedDate}"`);
  const wanted = checkEntryNumbers(lines, entryNumbers, "markCleared");
  for (const line of lines) {
    if (!wanted.has(line.entryNumber)) continue;
    if (!reconcilableAccounts(book).some((account) => movementPence(book, line, account) !== 0)) {
      throw new Error(`markCleared refuses ${line.entryNumber}: it moves no bank account`);
    }
    if (dayOf(line.postingDate) > clearedDate) {
      throw new Error(`markCleared refuses ${line.entryNumber}: it is dated ${dayOf(line.postingDate)}, after ${clearedDate}`);
    }
    refuseSignedOffClearing(book, line, clearedDate, "markCleared");
    if (line[CLEARED_FIELD] !== undefined) refuseSignedOffClearing(book, line, dayOf(line[CLEARED_FIELD]), "markCleared");
  }
  return lines.map((line) => (wanted.has(line.entryNumber) ? { ...line, [CLEARED_FIELD]: clearedDate } : line));
}

// The signed-off bank reconciliations a period close still covers.
function signOffsInForce(book) {
  const closes = periodClosesOf(book);
  return (book?.[RECONCILIATIONS_FIELD] || [])
    .map((record) => ({ account: String(record.account), date: dayOf(record.date), signedOffBy: record.signedOffBy }))
    .filter((record) => closes.some((close) => close.periodStart <= record.date && record.date <= close.periodEnd));
}

// Throw when setting or taking off a cleared mark on day would change the
// open items of a reconciliation signed off on that day or later.
function refuseSignedOffClearing(book, line, day, name) {
  for (const signOff of signOffsInForce(book)) {
    if (day > signOff.date || movementPence(book, line, signOff.account) === 0) continue;
    throw new Error(
      `${name} refuses ${line.entryNumber}: it changes the open items of the reconciliation of ${accountNameOf(book, signOff.account)} at ${signOff.date} signed off by ${signOff.signedOffBy}; reopen the period with reopenPeriod and sign it off again`,
    );
  }
}

/**
 * Take the cleared mark off lines: they are open items again. Refused, as
 * markCleared is, where it would change a signed-off reconciliation.
 * @param {Object} book
 * @param {Array} lines
 * @param {{entryNumbers: string[]}} params
 * @returns {Array}
 */
export function markUncleared(book, lines, params) {
  const wanted = checkEntryNumbers(lines, params.entryNumbers, "markUncleared");
  for (const line of lines) {
    if (wanted.has(line.entryNumber) && line[CLEARED_FIELD] !== undefined) {
      refuseSignedOffClearing(book, line, dayOf(line[CLEARED_FIELD]), "markUncleared");
    }
  }
  return lines.map((line) => {
    if (!wanted.has(line.entryNumber)) return line;
    const { [CLEARED_FIELD]: _cleared, ...rest } = line;
    return rest;
  });
}

function checkEntryNumbers(lines, entryNumbers, name) {
  if (!Array.isArray(entryNumbers) || entryNumbers.length === 0) throw new Error(`${name} expects entryNumbers, a list of one or more`);
  const known = new Set(lines.map((line) => line.entryNumber));
  const missing = entryNumbers.filter((entryNumber) => !known.has(entryNumber));
  if (missing.length > 0) throw new Error(`${name}: no line carries ${missing.join(", ")}`);
  return new Set(entryNumbers);
}

const monthEnd = (month) => {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number, 0)).toISOString().slice(0, 10);
};

/**
 * Sign off a month's bank reconciliation: a book edit that records the
 * reconciliation at the month's last day in diya-gl:bankReconciliations
 * and closes the month, so its lines are locked as a filing locks them.
 * A month the book's period cuts short (a tax year running 6 April to
 * 5 April) is reconciled and closed for the days the period holds.
 * Refuses a reconciliation with a difference left unexplained, or without
 * a statement balance. A month already closed stays closed.
 * @param {Object} book
 * @param {Array} lines
 * @param {{account: string, month: string, signedOffBy: string, signedOffDate: string, statementBalance?: number}} params
 *   - month YYYY-MM
 * @returns {Object} the new book
 */
export function signOffBankReconciliation(book, lines, params) {
  const { account, month, signedOffBy, signedOffDate, statementBalance } = params;
  if (!/^\d{4}-\d{2}$/.test(String(month))) throw new Error(`signOffBankReconciliation expects month as YYYY-MM, got "${month}"`);
  if (typeof signedOffBy !== "string" || signedOffBy.trim() === "") throw new Error("signOffBankReconciliation needs who signs it off");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(signedOffDate))) {
    throw new Error(`signOffBankReconciliation expects signedOffDate as YYYY-MM-DD, got "${signedOffDate}"`);
  }
  const start = [`${month}-01`, dayOf(book?.documentInfo?.periodCoveredStart)].filter(Boolean).sort().at(-1);
  const date = [monthEnd(month), dayOf(book?.documentInfo?.periodCoveredEnd)].filter(Boolean).sort()[0];
  if (start > date) throw new Error(`signOffBankReconciliation refuses ${month}: it falls outside the book's period`);
  const reconciliation = bankReconciliation(book, lines, { account, date, statementBalance });
  if (reconciliation.statementBalance === null) {
    throw new Error(
      `signOffBankReconciliation refuses ${accountNameOf(book, account)} at ${date}: no statement balance is recorded for that day`,
    );
  }
  if (!reconciliation.reconciled) {
    throw new Error(
      `signOffBankReconciliation refuses ${accountNameOf(book, account)} at ${date}: the statement shows ${reconciliation.statementBalance} and the book with its open items ${reconciliation.expectedStatement}, a difference of ${reconciliation.difference}`,
    );
  }
  const recorded = (book[RECONCILIATIONS_FIELD] || []).filter((one) => !(one.account === account && dayOf(one.date) === date));
  const record = {
    account,
    date,
    statementBalance: reconciliation.statementBalance,
    ledgerBalance: reconciliation.ledgerBalance,
    openItems: reconciliation.openItems.map(({ entryNumber, amount }) => ({ entryNumber, amount })),
    signedOffBy: signedOffBy.trim(),
    signedOffDate,
  };
  let next = { ...book, [RECONCILIATIONS_FIELD]: [...recorded, record] };
  const closed = periodClosesOf(book).some((close) => close.periodStart <= start && date <= close.periodEnd);
  if (!closed) {
    next = closePeriod(next, lines, {
      periodStart: start,
      periodEnd: date,
      closedDate: signedOffDate,
      reason: `Bank reconciliation of ${accountNameOf(book, account)} signed off by ${signedOffBy.trim()}`,
    });
  }
  const { valid, errors } = validateBook(next);
  if (!valid) throw new Error(`signOffBankReconciliation would leave the book invalid: ${errors.join("; ")}`);
  return next;
}

// ── A Company's VAT control account and control accounts ──────────────────

const VAT_ACCOUNT = accountOfLongCode("ltd", "vat-liability");

function refuseNotCompany(book, name) {
  if (!isCompany(book))
    throw new Error(
      `${name} reads a Company book's ledger accounts; this book is a ${book?.entityInformation?.["diya-gl:product"] ?? "book of no product"}`,
    );
}

/**
 * A Company's VAT control account for each VAT return the book's
 * filings register holds: the output VAT the sales credit to it, the input
 * VAT the purchases debit, their net against the return's box 5, the
 * payments to or from HMRC through the bank, and the balance at the
 * return's last day. Without a filing, one period: the book's own.
 * @param {Object} book - a Company book
 * @param {Array} lines
 * @returns {Array<{periodStart: string, periodEnd: string, outputVat: number, inputVat: number, netVat: number,
 *   box5: number|null, difference: number|null, bankPayments: number, otherPostings: number, closingBalance: number}>}
 *   amounts in pounds; netVat and closingBalance are owed to HMRC when positive
 */
export function vatControlAccount(book, lines) {
  refuseNotCompany(book, "vatControlAccount");
  const returns = filingsOf(book).filter((filing) => filing.kind === "vat");
  const periods =
    returns.length > 0
      ? returns.map((filing) => ({ periodStart: filing.periodStart, periodEnd: filing.periodEnd, box5: filing.figures?.box5 ?? null }))
      : [{ periodStart: dayOf(book.documentInfo.periodCoveredStart), periodEnd: dayOf(book.documentInfo.periodCoveredEnd), box5: null }];
  return periods
    .sort((a, b) => (a.periodStart < b.periodStart ? -1 : 1))
    .map(({ periodStart, periodEnd, box5 }) => {
      const { rows } = trialBalanceAccountLines(book, lines, VAT_ACCOUNT, { from: periodStart, to: periodEnd });
      let output = 0;
      let input = 0;
      let bank = 0;
      let other = 0;
      for (const row of rows) {
        const net = pence(row.credit) - pence(row.debit);
        if (row.journal === "sales") output += net;
        else if (row.journal === "purchases") input -= net;
        else if (row.journal === "bank") bank += net;
        else other += net;
      }
      const balanceRow = trialBalance(book, lines, { to: periodEnd }).accounts.find((row) => row.account === VAT_ACCOUNT);
      const closing = balanceRow ? pence(balanceRow.credit) - pence(balanceRow.debit) : 0;
      const netPence = output - input;
      return {
        periodStart,
        periodEnd,
        outputVat: pounds(output),
        inputVat: pounds(input),
        netVat: pounds(netPence),
        box5,
        difference: box5 === null ? null : pounds(netPence - pence(box5)),
        bankPayments: pounds(-bank),
        otherPostings: pounds(other),
        closingBalance: pounds(closing),
      };
    });
}

/** A Company's control accounts, each with what its balance should be at a period's end. */
export const CONTROL_ACCOUNTS = [
  { account: accountOfLongCode("ltd", "trade-debtors"), role: "trade debtors", target: "open sales" },
  { account: accountOfLongCode("ltd", "trade-creditors"), role: "trade creditors", target: "open purchases" },
  { account: VAT_ACCOUNT, role: "VAT", target: "the last VAT return not yet paid" },
  {
    account: accountOfLongCode("ltd", "paye-and-ni-liability"),
    role: "PAYE and National Insurance",
    target: "the last month's PAYE not yet paid",
  },
  { account: accountOfLongCode("ltd", "cis-liability"), role: "CIS deductions", target: "the last month's CIS not yet paid" },
  { account: accountOfLongCode("ltd", "net-wages-due"), role: "net wages", target: "zero" },
  { account: accountOfLongCode("ltd", "wage-deductions-due"), role: "wage deductions", target: "zero" },
  {
    account: accountOfLongCode("ltd", "pension-contributions-due"),
    role: "pension contributions",
    target: "the last month's contributions not yet paid",
  },
];

const SUSPENSE_ACCOUNT = accountOfLongCode("ltd", "suspense-account");
const SUSPENSE_PATTERN = /suspense/i;

/**
 * A Company's control accounts and suspense at a day: each one's balance
 * (debit positive) and what it should be. The clearing accounts (net wages
 * and wage deductions) and any suspense account the chart declares should
 * stand at zero; atZero lists those that do not.
 * @param {Object} book - a Company book
 * @param {Array} lines
 * @param {{to?: string}} [range] - default the book's last day
 * @returns {{to: string, accounts: Array<{account: string, name: string|null, role: string, target: string, balance: number}>,
 *   atZero: Array<{account: string, role: string, balance: number}>}}
 */
export function controlAccounts(book, lines, { to } = {}) {
  refuseNotCompany(book, "controlAccounts");
  const day = to ?? dayOf(book.documentInfo.periodCoveredEnd);
  const rows = trialBalance(book, lines, { to: day }).accounts;
  const balanceOf = (account) => {
    const row = rows.find((one) => one.account === account);
    return row ? pounds(pence(row.debit) - pence(row.credit)) : 0;
  };
  const nameOf = (account) => rows.find((one) => one.account === account)?.name ?? null;
  const suspense = Object.values(book.accounts || {})
    .flatMap((group) => Object.entries(group || {}))
    .filter(([account, declared]) => account === SUSPENSE_ACCOUNT || SUSPENSE_PATTERN.test(declared?.accountMainDescription ?? ""))
    .map(([account]) => ({ account, role: "suspense", target: "zero" }));
  const accounts = [...CONTROL_ACCOUNTS, ...suspense].map(({ account, role, target }) => ({
    account,
    name: nameOf(account),
    role,
    target,
    balance: balanceOf(account),
  }));
  return {
    to: day,
    accounts,
    atZero: accounts
      .filter((row) => row.target === "zero" && row.balance !== 0)
      .map(({ account, role, balance }) => ({ account, role, balance })),
  };
}

export const RECONCILE_LINE_EDITS = { markCleared, markUncleared };
export const RECONCILE_BOOK_EDITS = { signOffBankReconciliation };
