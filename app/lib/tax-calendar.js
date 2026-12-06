// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// tax-calendar.js — the PAYE tax year, tax month and tax week a day falls
// in, and the days a tax month spans. Tax month 1 and tax week 1 both start
// on 6 April; tax month n runs from the 6th of one month to the 5th of the
// next.

function isoDay(value) {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value ?? "").slice(0, 10);
}

/**
 * The tax year ("2026-27"), tax month and tax week a day falls in.
 * @param {string|Date} day
 * @returns {{taxYear: string, taxMonth: number, taxWeek: number}}
 */
export function taxPeriodOf(day) {
  const [year, month, date] = isoDay(day).split("-").map(Number);
  const startYear = month > 4 || (month === 4 && date >= 6) ? year : year - 1;
  const startMonth = date >= 6 ? month : month - 1;
  const taxMonth = ((((startMonth - 4) % 12) + 12) % 12) + 1;
  const daysIn = (Date.UTC(year, month - 1, date) - Date.UTC(startYear, 3, 6)) / 86400000;
  return {
    taxYear: `${startYear}-${String((startYear + 1) % 100).padStart(2, "0")}`,
    taxMonth,
    taxWeek: Math.floor(daysIn / 7) + 1,
  };
}

/**
 * The first and last day of a tax month: tax month 1 of 2026-27 runs from
 * 6 April to 5 May 2026.
 * @param {string} taxYear - such as "2026-27"
 * @param {number} taxMonth - 1 to 12
 * @returns {{first: string, last: string}}
 */
export function taxMonthDays(taxYear, taxMonth) {
  const year = Number(String(taxYear).slice(0, 4));
  return {
    first: new Date(Date.UTC(year, 2 + taxMonth, 6)).toISOString().slice(0, 10),
    last: new Date(Date.UTC(year, 3 + taxMonth, 5)).toISOString().slice(0, 10),
  };
}
