// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// journal-codes.js — the short code a person types for each account that
// takes a journal on the Company workbook's Journals sheet: the account, the
// trial balance row its journals post to, and its name. A short code is
// unique within Journals. Where the bank workbooks have a code for the same
// account, Journals has that code too, apart from net wages due (NW here, W
// there).

import { longCodeOf } from "./account-codes.js";

const ROWS = [
  ["DR", "trade-debtors", 20, "Trade debtors"],
  ["DDP", "doubtful-debts-provision", 20, "Doubtful debts provision"],
  ["PA", "prepayments-and-accrued-income", 21, "Prepayments and accrued income"],
  ["AC", "accruals-and-deferred-income", 27, "Accruals and deferred income"],
  ["CR", "trade-creditors", 28, "Trade creditors"],
  ["NW", "net-wages-due", 29, "Net wages due"],
  ["WD", "wage-deductions-due", 30, "Deductions from wages due"],
  ["PN", "pension-contributions-due", 30, "Pension contributions due"],
  ["DV", "dividends", 31, "Dividends"],
  ["RC", "cis-liability", 32, "CIS liability"],
  ["RV", "vat-liability", 33, "VAT liability"],
  ["RP", "paye-and-ni-liability", 34, "PAYE and NI liability"],
  ["LDR", "long-term-debtors", 37, "Long term debtors"],
  ["PRV", "provisions-for-liabilities", 38, "Provisions for liabilities"],
  ["DL", "directors-loan-account", 39, "Directors loan account"],
  ["LCR", "long-term-creditors", 40, "Long term creditors"],
  ["LN", "loans-due-within-one-year", 41, "Loans due within one year"],
  ["RE", "retained-earnings", 43, "Retained earnings"],
  ["CAP", "capital-reserves", 44, "Capital reserves"],
  ["SA", "sales-product-a", 53, "Sales product A"],
  ["SB", "sales-product-b", 54, "Sales product B"],
  ["SC", "sales-product-c", 55, "Sales product C"],
  ["OI", "other-income", 56, "Other income"],
  ["IG", "investment-grants-received", 57, "Investment grants received"],
  ["STK", "stock-and-materials", 60, "Purchases of stock and materials"],
  ["SUB", "subcontractors", 61, "Subcontractors"],
  ["ODC", "other-direct-costs", 62, "Other direct costs"],
  ["FX", "exchange-differences", 63, "Exchange gains and losses"],
  ["CW", "casual-wages", 65, "Casual wages (non-PAYE)"],
  ["DW", "directors-wages", 66, "Directors wages"],
  ["RR", "rent-and-rates", 68, "Rent and rates"],
  ["LH", "light-and-heat", 69, "Light and heat"],
  ["TR", "distribution-and-transport", 70, "Distribution and transport"],
  ["EH", "equipment-hire", 71, "Equipment, tools and plant hire"],
  ["RM", "repairs-and-maintenance", 72, "Repairs and maintenance"],
  ["CM", "consumable-materials", 73, "Consumable materials"],
  ["AD", "advertising", 74, "Advertising and promotion"],
  ["TPS", "telephone-postage-and-stationery", 75, "Telephone, postage and stationery"],
  ["TH", "travel-and-hotels", 76, "Travel and hotels"],
  ["MV", "motor-expenses", 77, "Motor vehicle expenses"],
  ["IN", "insurance", 78, "Insurance"],
  ["LE", "leasing-charges", 79, "Leasing charges"],
  ["LP", "legal-and-professional", 80, "Legal and professional fees"],
  ["INT", "interest-payable", 80, "Interest payable"],
  ["BW", "bad-debts-written-off", 81, "Bad debts written off"],
  ["J", "bank-interest-paid", 82, "Bank interest paid"],
  ["DON", "charitable-donations", 84, "Charitable donations"],
  ["GW", "goodwill-written-off", 85, "Goodwill written off"],
  ["ENT", "business-entertainment", 90, "Business entertainment"],
];

/** Every journal code, in trial balance order. */
export const JOURNAL_CODES = ROWS.map(([code, account, trialBalanceRow, name]) => ({ code, account, trialBalanceRow, name }));

const ACCOUNT_OF_CODE = new Map(JOURNAL_CODES.map(({ code, account }) => [code, account]));
const NUMBER = /^\d+$/;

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
 * The Company account a cell of the Journals sheet names: a short code, the
 * account's id, or the number that an older workbook names it by. A number
 * the chart does not have stays as it is.
 * @param {string|number} value - the cell's value
 * @returns {string|undefined} undefined for a text that is none of these
 */
export function accountOfJournalCell(value) {
  const text = String(value).trim();
  if (NUMBER.test(text)) return longCodeOf("ltd", text) ?? text;
  return CODE_OF_ACCOUNT.has(text) ? text : ACCOUNT_OF_CODE.get(text.toUpperCase());
}
