// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// posting-status.js — which lines the totals take. A line with no
// postingStatus, or one marked posted, is totalled; a proposed, cancelled
// or provisional line is kept in the book and left out of every figure, and
// the provisional lines' own total is given apart.

import { accountOrderOfChart } from "./account-codes.js";

/**
 * @param {Object} line
 * @returns {boolean} whether the line is totalled
 */
export function isPosted(line) {
  return line.postingStatus === undefined || line.postingStatus === null || line.postingStatus === "posted";
}

/**
 * The lines the totals take.
 * @param {Array} lines
 * @returns {Array}
 */
export function postedLines(lines) {
  return lines.every(isPosted) ? lines : lines.filter(isPosted);
}

const PROVISIONAL = "provisional";
const pence = (amount) => Math.round(Number(amount) * 100);

/**
 * The total of the provisional lines (bank lines expected after the last
 * statement), which no figure takes: how many, the money in and out and the
 * net, in all and by bank account. Null when the range holds none.
 * @param {Array} lines
 * @param {{from?: string, to?: string}} [range] - YYYY-MM-DD, inclusive
 * @returns {{count: number, moneyIn: number, moneyOut: number, net: number, entryNumbers: string[],
 *   byBankAccount: Array<{bankAccountID: string, count: number, moneyIn: number, moneyOut: number, net: number}>}|null}
 */
export function provisionalTotal(lines, { from, to } = {}) {
  const day = (line) => String(line.postingDate ?? "").slice(0, 10);
  const held = lines.filter((line) => line.postingStatus === PROVISIONAL && (!from || day(line) >= from) && (!to || day(line) <= to));
  if (held.length === 0) return null;
  const sum = (some) => {
    const moneyIn = some.filter((line) => line.debitCreditCode === "D").reduce((total, line) => total + pence(line.amount), 0);
    const moneyOut = some.filter((line) => line.debitCreditCode !== "D").reduce((total, line) => total + pence(line.amount), 0);
    return { count: some.length, moneyIn: moneyIn / 100, moneyOut: moneyOut / 100, net: (moneyIn - moneyOut) / 100 };
  };
  const accounts = [...new Set(held.map((line) => line["diya-gl:bankAccountID"] ?? line.accountMainID))].sort(accountOrderOfChart("ltd"));
  return {
    ...sum(held),
    entryNumbers: held.map((line) => line.entryNumber),
    byBankAccount: accounts.map((bankAccountID) => ({
      bankAccountID,
      ...sum(held.filter((line) => (line["diya-gl:bankAccountID"] ?? line.accountMainID) === bankAccountID)),
    })),
  };
}
