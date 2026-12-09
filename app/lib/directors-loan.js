// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// directors-loan.js — a Company book's directors' loan account (2500) as a
// statement with a running balance, the tax it exposes the company and the
// directors to, and each dividend the board declared set against the
// distributable reserves on the day it was declared.
//
// The loan account is credit when the company owes the directors and debit
// (overdrawn) when the directors owe the company. An overdrawn account is a
// loan to a participator: the part lent in the year and still out at the year
// end is charged under CTA 2010 s455 unless repaid within nine months, and a
// balance above £10,000 at any time in a tax year is a beneficial loan
// (ITEPA 2003 s175, s180), taxed on the director as a benefit with Class 1A
// National Insurance on the company.

import { trialBalance, trialBalanceAccountLines } from "./book-queries.js";
import { yearEndPostings } from "./posting-rules.js";
import { accountClassesOfBook } from "./account-classes.js";
import { calculateCorporationTax } from "./tax/corporation-tax.js";
import { isOpeningBalanceLine } from "./scenario-extractor.js";

export const DIRECTORS_LOAN_ACCOUNT = "2500";
const RETAINED_EARNINGS = "3100";
const DIVIDENDS_DECLARED = "dividends-declared";

// CTA 2010 s455(3): the rate follows the dividend upper rate in force when
// the loan is made.
export const S455_RATES = [
  { from: "2016-04-06", rate: 0.325 },
  { from: "2022-04-06", rate: 0.3375 },
  { from: "2026-04-06", rate: 0.3575 },
];

// ITEPA 2003 s181: the official rate of interest for each tax year.
export const OFFICIAL_RATES = [
  { from: "2017-04-06", rate: 0.025 },
  { from: "2020-04-06", rate: 0.0225 },
  { from: "2021-04-06", rate: 0.02 },
  { from: "2023-04-06", rate: 0.0225 },
  { from: "2025-04-06", rate: 0.0375 },
];

// SSCBA 1992 s10: Class 1A National Insurance on a benefit.
export const CLASS_1A_RATES = [
  { from: "2022-11-06", rate: 0.138 },
  { from: "2025-04-06", rate: 0.15 },
];

// ITEPA 2003 s180: no benefit while every loan stays at £10,000 or less.
export const BENEFICIAL_LOAN_THRESHOLD = 10000;
// CTA 2010 s464C(1): repayments of £5,000 or more followed within 30 days by
// new loans of £5,000 or more are matched against those new loans.
export const BED_AND_BREAKFAST_AMOUNT = 5000;
export const BED_AND_BREAKFAST_DAYS = 30;

const PENNY = 0.005;
const toPenny = (pounds) => (Math.sign(pounds) * Math.round(Math.abs(pounds) * 100)) / 100;
const isoDay = (value) => (value instanceof Date ? value.toISOString().slice(0, 10) : String(value ?? "").slice(0, 10));
const dayNumber = (iso) => Math.round(Date.parse(`${iso}T00:00:00Z`) / 86_400_000);
const isoOfDay = (number) => new Date(number * 86_400_000).toISOString().slice(0, 10);

/**
 * The rate in force on a day from a table of { from, rate } in date order.
 * @param {Array<{from: string, rate: number}>} table
 * @param {string} date - YYYY-MM-DD
 * @returns {number|null} null before the table's first date
 */
export function rateOn(table, date) {
  let found = null;
  for (const row of table) if (row.from <= date) found = row.rate;
  return found;
}

/**
 * The day `months` whole months after `iso`, clamped to the month's last day.
 * A month's last day maps to the target month's last day, as HMRC counts a
 * period ending 30 June to a payment due 1 April.
 */
function addMonths(iso, months) {
  const [year, month, day] = iso.split("-").map(Number);
  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  const sourceLastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  target.setUTCDate(day === sourceLastDay ? lastDay : Math.min(day, lastDay));
  return target.toISOString().slice(0, 10);
}

/** The tax years (6 April to 5 April) that touch the days from `from` to `to`. */
function taxYearsBetween(from, to) {
  const years = [];
  let startYear = Number(from.slice(0, 4)) - (from.slice(5) < "04-06" ? 1 : 0);
  for (;;) {
    const start = `${startYear}-04-06`;
    if (start > to) break;
    years.push({ taxYear: `${startYear}-${String((startYear + 1) % 100).padStart(2, "0")}`, from: start, to: `${startYear + 1}-04-05` });
    startYear++;
  }
  return years;
}

function periodOf(book) {
  const from = isoDay(book?.documentInfo?.periodCoveredStart);
  const to = isoDay(book?.documentInfo?.periodCoveredEnd);
  if (!from || !to) throw new Error("The book states no period, so it has no directors' loan account statement");
  return { from, to };
}

/**
 * The directors' loan account statement for the book's year: every posting to
 * 2500 in date order with the balance after it, the balance brought forward and
 * carried forward, the s455 exposure on the loans made in the year that are
 * still out at the year end, the repayments that s464C may match against new
 * loans, and each tax year in which the balance owed by the directors passed
 * £10,000. A balance is positive when the company owes the directors and
 * negative when the account is overdrawn.
 * @param {Object} book - a Company book
 * @param {Array} lines
 * @param {Object} [taxData] - the book's tax year data; given, the registers' year-end postings to 2500 are included
 * @returns {Object}
 */
export function directorsLoanStatement(book, lines, taxData) {
  const period = periodOf(book);
  const yearEnd = taxData ? yearEndPostings(book, lines, taxData) : [];
  const { rows: postings } = trialBalanceAccountLines(book, lines, DIRECTORS_LOAN_ACCOUNT, { ...period, yearEndPostings: yearEnd });
  const byEntry = new Map(lines.map((line) => [line.entryNumber, line]));
  const opening = (row) => {
    const line = row.entryNumber ? byEntry.get(row.entryNumber) : null;
    return Boolean(line && isOpeningBalanceLine(line));
  };

  let broughtForward = 0;
  for (const row of postings) if (opening(row)) broughtForward += row.credit - row.debit;
  let exact = broughtForward;
  const rows = [];
  for (const row of postings) {
    if (opening(row)) continue;
    const owedBefore = Math.max(0, -exact);
    exact += row.credit - row.debit;
    const owedAfter = Math.max(0, -exact);
    rows.push({
      postingDate: row.postingDate,
      entryNumber: row.entryNumber,
      source: row.source,
      description: row.description,
      debit: toPenny(row.debit),
      credit: toPenny(row.credit),
      balance: toPenny(exact),
      lentToDirectors: toPenny(Math.max(0, owedAfter - owedBefore)),
      repaidByDirectors: toPenny(Math.max(0, owedBefore - owedAfter)),
    });
  }
  const carriedForward = toPenny(exact);

  return {
    account: DIRECTORS_LOAN_ACCOUNT,
    from: period.from,
    to: period.to,
    broughtForward: toPenny(broughtForward),
    rows,
    carriedForward,
    owedBy: carriedForward < -PENNY ? "directors" : carriedForward > PENNY ? "company" : null,
    s455: s455Exposure(period, rows, carriedForward),
    bedAndBreakfast: bedAndBreakfastRepayments(rows),
    beneficialLoan: beneficialLoanYears(period, broughtForward, rows),
  };
}

// The loans made in the year that the year-end overdrawn balance still holds.
// A repayment clears the oldest debt first, so what is still out at the year
// end is the latest of the year's advances, up to the overdrawn balance.
function s455Exposure(period, rows, carriedForward) {
  const overdrawn = Math.max(0, -carriedForward);
  const advances = rows.filter((row) => row.lentToDirectors > 0);
  let left = overdrawn;
  const outstanding = [];
  for (const row of advances.slice().reverse()) {
    if (left < PENNY) break;
    const amount = Math.min(left, row.lentToDirectors);
    left -= amount;
    const rate = rateOn(S455_RATES, row.postingDate);
    outstanding.unshift({
      postingDate: row.postingDate,
      entryNumber: row.entryNumber,
      amount: toPenny(amount),
      rate,
      tax: toPenny(amount * rate),
    });
  }
  const loansInYear = toPenny(outstanding.reduce((total, row) => total + row.amount, 0));
  const tax = toPenny(outstanding.reduce((total, row) => total + row.tax, 0));
  return {
    overdrawnAtYearEnd: toPenny(overdrawn),
    loansInYearOutstanding: loansInYear,
    broughtForwardOutstanding: toPenny(overdrawn - loansInYear),
    outstanding,
    tax,
    repayBy: addMonths(period.to, 9),
    taxDue: isoOfDay(dayNumber(addMonths(period.to, 9)) + 1),
    exposed: tax >= PENNY,
  };
}

function bedAndBreakfastRepayments(rows) {
  const flagged = [];
  for (const repayment of rows) {
    if (repayment.repaidByDirectors < PENNY) continue;
    const first = dayNumber(repayment.postingDate) - BED_AND_BREAKFAST_DAYS + 1;
    const repaid = rows
      .filter((row) => row.postingDate <= repayment.postingDate && dayNumber(row.postingDate) >= first)
      .reduce((total, row) => total + row.repaidByDirectors, 0);
    if (repaid < BED_AND_BREAKFAST_AMOUNT - PENNY) continue;
    const last = dayNumber(repayment.postingDate) + BED_AND_BREAKFAST_DAYS;
    const followedBy = rows.filter(
      (row) => row.lentToDirectors > 0 && row.postingDate > repayment.postingDate && dayNumber(row.postingDate) <= last,
    );
    const borrowed = followedBy.reduce((total, row) => total + row.lentToDirectors, 0);
    if (borrowed < BED_AND_BREAKFAST_AMOUNT - PENNY) continue;
    flagged.push({
      postingDate: repayment.postingDate,
      entryNumber: repayment.entryNumber,
      repaid: toPenny(repaid),
      borrowedWithin30Days: toPenny(borrowed),
      advances: followedBy.map((row) => row.entryNumber ?? row.source),
    });
  }
  return flagged;
}

// Each tax year the book's days touch: the largest balance the directors owed
// on any day of it, and, when that passed £10,000, the benefit on the days the
// book holds by the daily balance at the official rate, with the Class 1A
// National Insurance on it. Interest the directors paid the company reduces
// the benefit and is not taken off here.
function beneficialLoanYears(period, broughtForward, rows) {
  let balance = broughtForward;
  const changes = new Map();
  for (const row of rows) changes.set(row.postingDate, row.balance);
  const years = [];
  for (const year of taxYearsBetween(period.from, period.to)) {
    const from = year.from > period.from ? year.from : period.from;
    const to = year.to < period.to ? year.to : period.to;
    let largest = 0;
    let firstOver = null;
    let overdrawnDays = 0;
    for (let day = dayNumber(period.from); day <= dayNumber(to); day++) {
      const iso = isoOfDay(day);
      if (changes.has(iso)) balance = changes.get(iso);
      if (iso < from) continue;
      const owed = Math.max(0, -balance);
      overdrawnDays += owed;
      if (owed > largest) largest = owed;
      if (owed > BENEFICIAL_LOAN_THRESHOLD + PENNY && !firstOver) firstOver = iso;
    }
    balance = broughtForward;
    const officialRate = rateOn(OFFICIAL_RATES, year.from);
    const class1ARate = rateOn(CLASS_1A_RATES, year.from);
    const beneficial = largest > BENEFICIAL_LOAN_THRESHOLD + PENNY;
    const daysInYear = dayNumber(year.to) - dayNumber(year.from) + 1;
    const benefit = beneficial ? toPenny((overdrawnDays * officialRate) / daysInYear) : 0;
    years.push({
      taxYear: year.taxYear,
      from,
      to,
      largestOwedByDirectors: toPenny(largest),
      firstOverThreshold: firstOver,
      beneficial,
      officialRate,
      benefit,
      class1ARate,
      class1A: toPenny(benefit * class1ARate),
    });
  }
  return years;
}

/**
 * The distributable reserves on one day, worked from the book's own lines as
 * interim accounts would show them (CA 2006 s830, s836, s838): the retained
 * profit brought forward on 3100, the profit of the year to that day less the
 * corporation tax on it, less the dividends already declared. Capital reserves
 * (3300) are not realised profit and are not counted. On the year end itself
 * the registers' year-end postings (depreciation, stock, the corporation tax
 * charge) are counted and the tax is the book's own charge; before it the
 * tax is the year's rates on the profit to that day, scaled to a whole year.
 * @param {Object} book - a Company book
 * @param {Array} lines
 * @param {Object} taxData - the book's tax year data
 * @param {string} date - YYYY-MM-DD
 * @param {Object} [options]
 * @param {Array} [options.yearEnd] - yearEndPostings(book, lines, taxData), when already worked
 * @returns {{date: string, retainedProfitBroughtForward: number, profitBeforeTax: number, tax: number, taxBasis: string, dividendsAlreadyDeclared: number, available: number}}
 */
export function distributableReservesOn(book, lines, taxData, date, { yearEnd } = {}) {
  const period = periodOf(book);
  const atYearEnd = date >= period.to;
  const registerPostings = atYearEnd
    ? (yearEnd ?? yearEndPostings(book, lines, taxData)).filter((entry) => entry.register !== "dividends")
    : [];
  const balance = trialBalance(book, lines, { from: period.from, to: date, yearEndPostings: registerPostings });
  const classes = accountClassesOfBook(book, "ltd");
  const corporationTaxCharge = new Set(
    registerPostings.filter((entry) => entry.register === "tax.corporationTax").flatMap((entry) => entry.postings.map((p) => p.account)),
  );
  let retained = 0;
  let declared = 0;
  let profit = 0;
  let bookedTax = 0;
  for (const row of balance.accounts) {
    const signed = row.credit - row.debit;
    if (row.account === RETAINED_EARNINGS) retained += signed;
    else if (row.account === DIVIDENDS_DECLARED) declared -= signed;
    else {
      const accountClass = classes.get(row.account)?.accountClass;
      if (accountClass !== "income" && accountClass !== "expense") continue;
      if (atYearEnd && corporationTaxCharge.has(row.account)) bookedTax -= signed;
      else profit += signed;
    }
  }
  for (const dividend of book.dividends ?? []) {
    const declaredOn = isoDay(dividend.declaredDate ?? dividend.boardMeetingDate);
    if (declaredOn < date) declared += dividend.amount ?? 0;
  }
  let tax = bookedTax;
  let taxBasis = "the corporation tax charge the book works out for the year";
  if (!atYearEnd) {
    const days = dayNumber(date) - dayNumber(period.from) + 1;
    const rates = taxData?.corporation_tax;
    tax = rates && profit > 0 ? (calculateCorporationTax((profit * 365) / days, rates).corporationTax * days) / 365 : 0;
    taxBasis = "the year's corporation tax rates on the profit to the day, scaled to a whole year";
  }
  return {
    date,
    retainedProfitBroughtForward: toPenny(retained),
    profitBeforeTax: toPenny(profit),
    tax: toPenny(tax),
    taxBasis,
    dividendsAlreadyDeclared: toPenny(declared),
    available: toPenny(retained + profit - tax - declared),
  };
}

/**
 * Each dividend in the book's register set against the distributable reserves
 * on the day it was declared (declaredDate, or the board meeting's date).
 * @param {Object} book - a Company book
 * @param {Array} lines
 * @param {Object} taxData
 * @returns {Array<Object>} one row per dividend, with `within` false where the dividend is more than the reserves
 */
export function dividendsAgainstReserves(book, lines, taxData) {
  const dividends = book.dividends ?? [];
  if (dividends.length === 0) return [];
  const period = periodOf(book);
  const yearEnd = dividends.some((dividend) => isoDay(dividend.declaredDate ?? dividend.boardMeetingDate) >= period.to)
    ? yearEndPostings(book, lines, taxData)
    : undefined;
  return dividends.map((dividend) => {
    const date = isoDay(dividend.declaredDate ?? dividend.boardMeetingDate);
    const reserves = distributableReservesOn(book, lines, taxData, date, { yearEnd });
    return {
      declaredDate: date,
      amount: toPenny(dividend.amount ?? 0),
      reserves,
      within: (dividend.amount ?? 0) <= reserves.available + PENNY,
      shortfall: toPenny(Math.max(0, (dividend.amount ?? 0) - reserves.available)),
    };
  });
}
