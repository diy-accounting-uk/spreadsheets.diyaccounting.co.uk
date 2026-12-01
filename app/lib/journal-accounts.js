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
// (the asset schedule), stock (the stock count), the bank accounts (each
// closes from its own bank workbook), corporation tax (the tax computation)
// and share capital (the share register). A journal line on one of those is
// listed apart, naming the register, and so is every other line of its entry
// (the journal lines sharing its document reference), so that what posts
// still balances.

import { isOpeningBalanceLine } from "./scenario-extractor.js";
import { isPosted } from "./posting-status.js";

const FIXED_ASSET_SCHEDULE = "the fixed asset schedule";

/** The accounts a register owns, each with the register that owns it. */
export const REGISTER_OWNED_ACCOUNTS = {
  "0000": FIXED_ASSET_SCHEDULE,
  "0010": FIXED_ASSET_SCHEDULE,
  "0020": FIXED_ASSET_SCHEDULE,
  "0030": FIXED_ASSET_SCHEDULE,
  "0040": FIXED_ASSET_SCHEDULE,
  "5900": FIXED_ASSET_SCHEDULE,
  "4006": FIXED_ASSET_SCHEDULE,
  "1100": "the stock count",
  "1200": "the bank workbook",
  "1210": "the bank workbook",
  "1220": "the bank workbook",
  "1230": "the bank workbook",
  "2300": "the corporation tax computation",
  "3000": "the share register",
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
 * not an in-year journal line or every account of its entry takes journals.
 * @param {Object} line
 * @param {Array} lines - every line of the book, for the line's entry
 * @returns {{account: string, register: string}|undefined}
 */
export function journalEntryRegister(line, lines) {
  if (!isInYearJournalLine(line)) return undefined;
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
