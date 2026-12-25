// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// journal-accounts.js — which in-year journal lines of a Company book post
// to the trial balance, and the accounts a journal may not post to.
//
// An in-year journal line posts its own debit or credit to its own account.
// Some accounts take their year's figure from a register instead, and a
// journal on one of them would be counted twice or read by nothing: the
// fixed asset accounts and the fixed asset purchases and sales accounts
// (the asset schedule), intangible assets (the intangible asset register), stock (the stock count), the bank accounts (each
// closes from its own bank workbook), corporation tax (the tax computation)
// and share capital (the share register). A journal line on one of those is
// listed apart, naming the register, and so is every other line of its entry
// (the journal lines sharing its document reference), so that what posts
// still balances.

import { isOpeningBalanceLine, LTD_PURCHASE_CODE_MAP, LTD_SALES_CODE_MAP } from "./scenario-extractor.js";
import { isPosted } from "./posting-status.js";
import { tagEntry } from "./entry-attribution.js";
import { LOAN_JOURNAL_REFERENCE_PREFIX } from "./loans.js";
import { accountOfLongCode } from "./account-codes.js";

const company = (longCode) => accountOfLongCode("ltd", longCode);

const FIXED_ASSET_SCHEDULE = "the fixed asset schedule";

/** The accounts a register owns, each with the register that owns it. */
export const REGISTER_OWNED_ACCOUNTS = {
  [company("land-and-buildings")]: FIXED_ASSET_SCHEDULE,
  [company("plant-and-machinery")]: FIXED_ASSET_SCHEDULE,
  [company("fixtures-and-fittings")]: FIXED_ASSET_SCHEDULE,
  [company("computer-equipment")]: FIXED_ASSET_SCHEDULE,
  [company("motor-vehicles")]: FIXED_ASSET_SCHEDULE,
  [company("fixed-asset-purchases")]: FIXED_ASSET_SCHEDULE,
  [company("fixed-asset-sales")]: FIXED_ASSET_SCHEDULE,
  [company("intangible-assets")]: "the intangible asset register",
  [company("stock")]: "the stock count",
  [company("current-account")]: "the bank workbook",
  [company("savings-account")]: "the bank workbook",
  [company("cash-account")]: "the bank workbook",
  [company("credit-card-account")]: "the bank workbook",
  [company("corporation-tax-liability")]: "the corporation tax computation",
  [company("deferred-tax")]: "the corporation tax computation",
  [company("finance-lease-liabilities")]: "the lease register",
  [company("share-capital")]: "the share register",
  [company("share-capital-not-paid")]: "the share register",
};

/**
 * Whether a line is a journal line dated in the year rather than one of the
 * opening journal's lines.
 * @param {Object} line
 * @returns {boolean}
 */
export function isInYearJournalLine(line) {
  return line.sourceJournalID === "journal" && !isOpeningBalanceLine(line);
}

/**
 * Whether a journal line is a prior period adjustment: an in-year journal
 * line that corrects a material error in an earlier period's filed accounts
 * by restating the opening balances this book's accounts compare against.
 * @param {Object} line
 * @returns {boolean}
 */
export function isPriorPeriodAdjustment(line) {
  return isInYearJournalLine(line) && line["diya-gl:priorPeriodAdjustment"] === true;
}

/**
 * The register that owns the account of an in-year journal line, or of
 * another line of its entry, with that account; undefined when the line is
 * not an in-year journal line, is one of the loan register's own year-end
 * journals, or every account of its entry takes journals.
 * @param {Object} line
 * @param {Array} lines - every line of the book, for the line's entry
 * @returns {{account: string, register: string}|undefined}
 */
export function journalEntryRegister(line, lines) {
  if (!isInYearJournalLine(line)) return undefined;
  if (String(line.documentReference ?? "").startsWith(LOAN_JOURNAL_REFERENCE_PREFIX)) return undefined;
  const own = String(line.accountMainID);
  if (REGISTER_OWNED_ACCOUNTS[own]) return { account: own, register: REGISTER_OWNED_ACCOUNTS[own] };
  const reference = line.documentReference;
  if (reference === undefined || reference === null || reference === "") return undefined;
  for (const other of lines) {
    if (!isInYearJournalLine(other) || other.documentReference !== reference) continue;
    const account = String(other.accountMainID);
    if (REGISTER_OWNED_ACCOUNTS[account]) return { account, register: REGISTER_OWNED_ACCOUNTS[account] };
  }
  return undefined;
}

/**
 * Whether an in-year journal line posts to the trial balance: it is posted
 * and every account of its entry takes journals.
 * @param {Object} line
 * @param {Array} lines - every line of the book, for the line's entry
 * @returns {boolean}
 */
export function postsAsInYearJournal(line, lines) {
  return isInYearJournalLine(line) && isPosted(line) && journalEntryRegister(line, lines) === undefined;
}

/**
 * The in-year journal lines that post, as the rows the Journals sheet of the
 * Company workbook takes: date, reference, account, debit, credit, reason and
 * the date the line reverses on. Each row is tagged with its line's entry.
 * @param {Array} lines - every line of the book
 * @returns {Array<{date: string, reference?: string, account: string, debit: number, credit: number, reason?: string, reverse_on?: string}>}
 */
export function inYearJournalRows(lines) {
  return lines
    .filter((line) => postsAsInYearJournal(line, lines))
    .map((line) => {
      if (line.debitCreditCode !== "D" && line.debitCreditCode !== "C") {
        throw new Error(`Line ${line.entryNumber} is a journal line with neither D nor C`);
      }
      const row = {
        date: line.postingDate,
        account: String(line.accountMainID),
        debit: line.debitCreditCode === "D" ? line.amount : 0,
        credit: line.debitCreditCode === "C" ? line.amount : 0,
      };
      if (line.documentReference) row.reference = line.documentReference;
      const reason = line.detailComment || line.lineItemComment;
      if (reason) row.reason = reason;
      if (line["diya-gl:reverseOn"]) row.reverse_on = line["diya-gl:reverseOn"];
      return tagEntry(row, line.entryNumber);
    });
}

/**
 * Each Journals sheet row on an account the Sales or Purchases workbook
 * analyses, with that workbook's code letter and its amount on the side the
 * workbook counts: credit less debit for a sales account, debit less credit
 * for a purchases account. Rows on balance sheet accounts are left out.
 * @param {Array} journals - inYearJournalRows
 * @returns {Array<{date: string, ledger: "sales"|"purchases", code: string, amount: number}>}
 */
export function journalAnalysisAmounts(journals) {
  const amounts = [];
  for (const row of journals || []) {
    const salesCode = LTD_SALES_CODE_MAP[row.account];
    const purchasesCode = LTD_PURCHASE_CODE_MAP[row.account];
    if (salesCode !== undefined) amounts.push({ date: row.date, ledger: "sales", code: salesCode, amount: row.credit - row.debit });
    else if (purchasesCode !== undefined) {
      amounts.push({ date: row.date, ledger: "purchases", code: purchasesCode, amount: row.debit - row.credit });
    }
  }
  return amounts;
}
