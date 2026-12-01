// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// leases.js — a Company lessee's leases and hire purchase agreements, worked
// the way Fixedassets.xlsx's Leases and HPfinance sheets work them.
//
// A lease on the balance sheet (FRS 105 15.6 and 15.10 for a finance lease,
// FRS 102 20.45 for every lease without a short-term or low-value exemption)
// is a liability at the present value of its payments at the yearly discount
// rate spread over the payment periods (FRS 105 15.11, FRS 102 20.49), and an
// asset at that amount plus the initial direct costs. Each period's interest
// is the constant periodic rate on the liability (FRS 105 15.12, FRS 102
// 20.63). A period ends the day before the next one starts; a payment in
// advance falls on the first day of its period and one in arrears on the
// last. The year takes the periods that end in it and the payments that fall
// in it, and the current portion is the liability less what is left twelve
// months on.
//
// Every date is a YYYY-MM-DD day in UTC; the month counts are the
// spreadsheet's DATEDIF(start, end, "m").

const FRS_102_SECTION_1A = "frs102-section-1a";

const MONTHS_PER_PAYMENT = { monthly: 1, quarterly: 3, annually: 12 };

function day(value) {
  if (value instanceof Date) return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));
  const [year, month, date] = String(value).slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, date));
}

function nextDay(date) {
  return new Date(date.getTime() + 86400000);
}

function round2(value) {
  return Math.round(value * 100) / 100 + 0;
}

/**
 * Whole months from one day to another, DATEDIF(start, end, "m").
 * @param {Date} start
 * @param {Date} end
 * @returns {number}
 */
export function wholeMonthsBetween(start, end) {
  const months = (end.getUTCFullYear() - start.getUTCFullYear()) * 12 + (end.getUTCMonth() - start.getUTCMonth());
  return end.getUTCDate() < start.getUTCDate() ? months - 1 : months;
}

/**
 * The same day a year on, DATE(YEAR(d) + 1, MONTH(d), DAY(d)), which rolls
 * 29 February over to 1 March as the spreadsheet does.
 * @param {Date} date
 * @returns {Date}
 */
export function yearOn(date) {
  return new Date(Date.UTC(date.getUTCFullYear() + 1, date.getUTCMonth(), date.getUTCDate()));
}

/**
 * Whether a lease is on the balance sheet under the book's framework: under
 * FRS 105 a finance lease (15.6, 15.10); under FRS 102 Section 1A every lease
 * without an exemption (20.45, 20.5).
 * @param {Object} lease - a book.leases entry
 * @param {string} [framework] - entityInformation diya-gl:accountsFramework
 * @returns {boolean}
 */
export function leaseOnBalanceSheet(lease, framework) {
  if (framework === FRS_102_SECTION_1A) return !lease.exemption;
  return lease.classification === "finance";
}

function terms(lease) {
  const monthsPerPayment = MONTHS_PER_PAYMENT[lease.paymentFrequency] ?? 1;
  const periodicRate = ((lease.discountRate || 0) * monthsPerPayment) / 12;
  const periods = Math.trunc((lease.termMonths || 0) / monthsPerPayment);
  const advance = lease.paymentTiming === "advance" ? 1 : 0;
  const payment = lease.payment || 0;
  return { monthsPerPayment, periodicRate, periods, advance, payment, commencement: day(lease.commencementDate) };
}

/**
 * The lease liability at commencement: the present value of the payments,
 * rounded to the penny (the sheet's ROUND(PV(...), 2)).
 * @param {Object} lease
 * @returns {number}
 */
export function leaseLiabilityAtCommencement(lease) {
  const { periodicRate: r, periods: n, advance, payment } = terms(lease);
  if (r === 0) return round2(payment * n);
  return round2(payment * (1 + r * advance) * ((1 - Math.pow(1 + r, -n)) / r));
}

// The liability after `ended` periods and `paid` payments, -FV(r, ended,
// -payment, liability, type), less the payment for a period under way that
// has already been paid in advance.
function balanceAfter(liability, { periodicRate: r, advance, payment }, ended, paid) {
  const growth = Math.pow(1 + r, ended);
  const annuity = r === 0 ? ended : (growth - 1) / r;
  const balance = liability * growth - payment * (1 + r * advance) * annuity;
  return round2(balance - (paid > ended ? payment : 0));
}

/**
 * The lease liability at the end of a day: the periods ended by then and the
 * payments made by then.
 * @param {Object} lease
 * @param {Date} date
 * @returns {{ended: number, paid: number, balance: number}}
 */
export function leaseBalanceAt(lease, date) {
  const t = terms(lease);
  if (date < t.commencement) return { ended: 0, paid: 0, balance: 0 };
  const ended = Math.min(t.periods, Math.trunc(wholeMonthsBetween(t.commencement, nextDay(date)) / t.monthsPerPayment));
  const paid = t.advance ? Math.min(t.periods, Math.trunc(wholeMonthsBetween(t.commencement, date) / t.monthsPerPayment) + 1) : ended;
  return { ended, paid, balance: balanceAfter(leaseLiabilityAtCommencement(lease), t, ended, paid) };
}

/**
 * One lease's figures for the year from the day after `previousYearEnd` to
 * `yearEnd`, the Leases sheet's row: the liability brought forward, the
 * liability added at commencement, the payments, the interest, the liability
 * carried forward and its part due within one year, and the initial direct
 * costs paid at commencement. A lease off the balance sheet is all nil.
 * @param {Object} lease
 * @param {string} framework
 * @param {string|Date} previousYearEnd
 * @param {string|Date} yearEnd
 */
export function leaseYear(lease, framework, previousYearEnd, yearEnd) {
  const onBalanceSheet = leaseOnBalanceSheet(lease, framework);
  const zero = {
    onBalanceSheet,
    liability: 0,
    cost: 0,
    opening: 0,
    additions: 0,
    payments: 0,
    interest: 0,
    closing: 0,
    current: 0,
    initialDirectCosts: 0,
  };
  if (!onBalanceSheet) return zero;
  const before = day(previousYearEnd);
  const end = day(yearEnd);
  const t = terms(lease);
  const liability = leaseLiabilityAtCommencement(lease);
  const opening = leaseBalanceAt(lease, before);
  const closing = leaseBalanceAt(lease, end);
  const later = leaseBalanceAt(lease, yearOn(end));
  const commencesInYear = t.commencement > before && t.commencement <= end;
  const additions = commencesInYear ? liability : 0;
  const payments = t.payment * (closing.paid - opening.paid);
  return {
    onBalanceSheet,
    liability,
    cost: liability + (lease.initialDirectCosts || 0),
    opening: opening.balance,
    additions,
    payments,
    interest: closing.balance - opening.balance - additions + payments,
    closing: closing.balance,
    current: closing.balance - later.balance,
    initialDirectCosts: commencesInYear ? lease.initialDirectCosts || 0 : 0,
  };
}

/**
 * The rate a leased asset depreciates at: its class's rate, or over the lease
 * term where that is shorter (FRS 102 20.57 and section 17, FRS 105 15.13),
 * the Schedule's MAX(class rate, 12 / term).
 * @param {number} classRate
 * @param {number} termMonths
 * @returns {number}
 */
export function leaseDepreciationRate(classRate, termMonths) {
  return termMonths > 0 ? Math.max(classRate, 12 / termMonths) : classRate;
}

/**
 * A hire purchase agreement's amount financed due within one year of the
 * year end (HPfinance column M): what is not repaid in the months that follow
 * the next twelve, at the agreement's monthly capital (column J), capped at
 * the amount financed.
 * @param {{date: string, amount_financed: number, admin_charges: number, total_interest: number, months: number}} agreement
 * @param {string|Date} yearEnd
 * @returns {number}
 */
export function hirePurchaseCurrentPortion(agreement, yearEnd) {
  const financed = agreement.amount_financed || 0;
  const months = agreement.months || 0;
  if (!(financed > 0) || !(months > 0)) return 0;
  const end = day(yearEnd);
  const start = agreement.date ? day(agreement.date) : new Date(Date.UTC(1899, 11, 30));
  const elapsed = wholeMonthsBetween(start < end ? start : end, nextDay(end));
  const monthlyCapital = (financed + (agreement.admin_charges || 0)) / months;
  return financed - Math.min(financed, monthlyCapital * Math.max(0, months - elapsed - 12));
}

// The year a scenario's period opens in from the earliest date its journals
// post, as period-shift.js reads it for a scenario that does not name one.
function postingPeriodStartYear(scenario, startMonth) {
  let earliest = null;
  for (const journal of ["sales", "purchases", "bank", "payroll"]) {
    for (const entries of Object.values(scenario[journal] || {})) {
      for (const entry of entries) {
        const date = day(entry.date);
        if (earliest === null || date < earliest) earliest = date;
      }
    }
  }
  if (earliest === null) return null;
  return earliest.getUTCFullYear() - (earliest.getUTCMonth() < startMonth ? 1 : 0);
}

/**
 * The day before a scenario's accounting year and its year end, from the
 * period the loader records (period_start_year and period_start_month), or
 * null for a scenario with no period and no postings.
 * @param {Object} scenario
 * @returns {{previousYearEnd: Date, yearEnd: Date}|null}
 */
export function scenarioYear(scenario) {
  const startMonth = (scenario.period_start_month || 4) - 1;
  const startYear = scenario.period_start_year || postingPeriodStartYear(scenario, startMonth);
  if (!startYear) return null;
  const start = new Date(Date.UTC(startYear, startMonth, 1));
  return {
    previousYearEnd: new Date(start.getTime() - 86400000),
    yearEnd: new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 12, 0)),
  };
}

/**
 * A scenario's finance for the year from its own registers: the hire
 * purchase agreements' amount financed due within one year, and the leases'
 * figures summed.
 * @param {Object} scenario
 * @returns {{hirePurchaseCurrent: number, leases: {opening: number, additions: number, payments: number, interest: number, closing: number, current: number, initialDirectCosts: number}}}
 */
export function scenarioFinance(scenario) {
  const leases = { opening: 0, additions: 0, payments: 0, interest: 0, closing: 0, current: 0, initialDirectCosts: 0 };
  const year = scenarioYear(scenario);
  if (!year) return { hirePurchaseCurrent: 0, leases };
  const { previousYearEnd, yearEnd } = year;
  const hirePurchaseCurrent = (scenario.hp_agreements || []).reduce(
    (total, agreement) => total + hirePurchaseCurrentPortion(agreement, yearEnd),
    0,
  );
  for (const lease of scenario.leases || []) {
    const year = leaseYear(lease, scenario.business?.accounts_framework, previousYearEnd, yearEnd);
    for (const key of Object.keys(leases)) leases[key] += year[key];
  }
  return { hirePurchaseCurrent, leases };
}
