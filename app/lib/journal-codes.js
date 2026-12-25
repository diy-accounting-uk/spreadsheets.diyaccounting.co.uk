// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// journal-codes.js — the short code a person types for each account that
// takes a journal on the Company workbook's Journals sheet: the account, the
// trial balance row its journals post to, and its name. A short code is
// unique within Journals. Where the bank workbooks have a code for the same
// account, Journals has that code too, apart from net wages due (NW here, W
// there).

const ROWS = [
  ["DR", "1300", 20, "Trade debtors"],
  ["DDP", "1310", 20, "Doubtful debts provision"],
  ["PA", "1350", 21, "Prepayments and accrued income"],
  ["AC", "2350", 27, "Accruals and deferred income"],
  ["CR", "2100", 28, "Trade creditors"],
  ["NW", "2150", 29, "Net wages due"],
  ["WD", "2160", 30, "Deductions from wages due"],
  ["PN", "2170", 30, "Pension contributions due"],
  ["DV", "3200", 31, "Dividends"],
  ["RC", "2410", 32, "CIS liability"],
  ["RV", "2200", 33, "VAT liability"],
  ["RP", "2400", 34, "PAYE and NI liability"],
  ["LDR", "1400", 37, "Long term debtors"],
  ["PRV", "2700", 38, "Provisions for liabilities"],
  ["DL", "2500", 39, "Directors loan account"],
  ["LCR", "2600", 40, "Long term creditors"],
  ["LN", "2610", 41, "Loans due within one year"],
  ["RE", "3100", 43, "Retained earnings"],
  ["CAP", "3300", 44, "Capital reserves"],
  ["SA", "4000", 53, "Sales product A"],
  ["SB", "4001", 54, "Sales product B"],
  ["SC", "4002", 55, "Sales product C"],
  ["OI", "4003", 56, "Other income"],
  ["IG", "4004", 57, "Investment grants received"],
  ["STK", "5000", 60, "Purchases of stock and materials"],
  ["SUB", "5001", 61, "Subcontractors"],
  ["ODC", "5002", 62, "Other direct costs"],
  ["FX", "4900", 63, "Exchange gains and losses"],
  ["CW", "5101", 65, "Casual wages (non-PAYE)"],
  ["DW", "5100", 66, "Directors wages"],
  ["RR", "5200", 68, "Rent and rates"],
  ["LH", "5201", 69, "Light and heat"],
  ["TR", "5300", 70, "Distribution and transport"],
  ["EH", "5301", 71, "Equipment, tools and plant hire"],
  ["RM", "5400", 72, "Repairs and maintenance"],
  ["CM", "5401", 73, "Consumable materials"],
  ["AD", "5500", 74, "Advertising and promotion"],
  ["TPS", "5501", 75, "Telephone, postage and stationery"],
  ["TH", "5600", 76, "Travel and hotels"],
  ["MV", "5601", 77, "Motor vehicle expenses"],
  ["IN", "5700", 78, "Insurance"],
  ["LE", "5701", 79, "Leasing charges"],
  ["LP", "5800", 80, "Legal and professional fees"],
  ["INT", "5803", 80, "Interest payable"],
  ["BW", "4005", 81, "Bad debts written off"],
  ["J", "bank-interest-paid", 82, "Bank interest paid"],
  ["DON", "5801", 84, "Charitable donations"],
  ["GW", "5802", 85, "Goodwill written off"],
  ["ENT", "5502", 90, "Business entertainment"],
];

/** Every journal code, in trial balance order. */
export const JOURNAL_CODES = ROWS.map(([code, account, trialBalanceRow, name]) => ({ code, account, trialBalanceRow, name }));

const ACCOUNT_OF_CODE = new Map(JOURNAL_CODES.map(({ code, account }) => [code, account]));
const TEXT_ACCOUNTS = new Set(JOURNAL_CODES.map(({ account }) => account).filter((account) => !/^\d+$/.test(account)));

const CODE_OF_ACCOUNT = new Map(JOURNAL_CODES.map(({ code, account }) => [account, code]));

/**
 * The short code the Journals sheet takes for an account.
 * @param {string} account
 * @returns {string|undefined} undefined for an account that takes no journal
 */
export function journalCodeOf(account) {
  return CODE_OF_ACCOUNT.get(String(account));
}

/**
 * The Company account a cell of the Journals sheet names. A number is the
 * account's own number. A text is a short code, or the id of an account that
 * has no number.
 * @param {string|number} value - the cell's value
 * @returns {string|undefined} undefined for a text that is neither
 */
export function accountOfJournalCell(value) {
  const text = String(value).trim();
  if (typeof value === "number" || /^\d+$/.test(text) || TEXT_ACCOUNTS.has(text)) return text;
  return ACCOUNT_OF_CODE.get(text.toUpperCase());
}
