// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// leases.js — the lease arithmetic the Company engine and the package writer
// share: the spreadsheet PV function, and a lease's liability and asset cost
// at commencement.

/**
 * The spreadsheet PV function: the present value of a run of equal payments.
 * @param {number} rate - the rate a payment period
 * @param {number} periods - the number of payments
 * @param {number} payment - each payment, negative for money paid out
 * @param {number} [type] - 0 when each payment falls at its period's end, 1 at its start
 * @returns {number}
 */
export function presentValue(rate, periods, payment, type = 0) {
  if (periods <= 0) return 0;
  if (rate === 0) return -payment * periods;
  return (-payment * (1 + rate * type) * (1 - Math.pow(1 + rate, -periods))) / rate;
}

/**
 * A lease's liability at commencement and the cost of its asset, as the
 * Leases sheet works them out (columns O and P): the present value of the
 * payments at the lease's own rate, and that plus the initial direct costs.
 * Both are nil for a lease off the balance sheet.
 * @param {Object} lease - one of diyaGlToScenario's scenario.leases
 * @returns {{ liability: number, assetCost: number }}
 */
export function leaseAtCommencement(lease) {
  const perYear = lease.payments_a_year || 0;
  const payment = lease.payment || 0;
  const rate = perYear > 0 ? (lease.rate || 0) / perYear : 0;
  const payments = perYear > 0 ? ((lease.term_months || 0) * perYear) / 12 : 0;
  const liability =
    lease.on_balance_sheet && payments > 0 && payment > 0 ? presentValue(rate, payments, -payment, lease.advance ? 1 : 0) : 0;
  return { liability, assetCost: liability > 0 ? liability + (lease.initial_direct_costs || 0) : 0 };
}

// FRS 102 Section 20 as amended in 2024 puts every lease on the lessee's
// balance sheet for accounting periods beginning on or after 1 January 2026;
// an earlier period keeps the finance and operating split.
const FRS_102_LEASES_ON_BALANCE_SHEET_FROM = "2026-01-01";

/**
 * Whether a Company book's leases follow the amended FRS 102 Section 20, which
 * puts every lease on the balance sheet unless the company takes the
 * short-term or low-value exemption for it (20.45, 20.5).
 * @param {Object} book - a Company book, for its accounts framework and period start
 * @returns {boolean}
 */
export function everyLeaseOnBalanceSheet(book) {
  if (book?.entityInformation?.["diya-gl:accountsFramework"] !== "frs102-section-1a") return false;
  const start = book?.documentInfo?.periodCoveredStart;
  const day = start instanceof Date ? start.toISOString().slice(0, 10) : String(start ?? "").slice(0, 10);
  return day >= FRS_102_LEASES_ON_BALANCE_SHEET_FROM;
}

/**
 * Whether a book's lease is on the balance sheet. Under FRS 105, and under
 * FRS 102 for a period beginning before 1 January 2026, a finance lease is
 * (FRS 105 15.6, 15.10); under the amended FRS 102 every lease is, unless
 * the company takes the short-term or low-value exemption for it.
 * @param {Object} book - a Company book, for its accounts framework and period start
 * @param {Object} lease - one of book.leases
 * @returns {boolean}
 */
export function leaseOnBalanceSheet(book, lease) {
  return everyLeaseOnBalanceSheet(book) ? !lease.exemption : lease.classification === "finance";
}

/**
 * The whole months from one date to another, a month counting only once its
 * day of the month is reached.
 * @param {Date} from
 * @param {Date} to
 * @returns {number}
 */
export function wholeMonthsBetween(from, to) {
  return (
    (to.getUTCFullYear() - from.getUTCFullYear()) * 12 +
    to.getUTCMonth() -
    from.getUTCMonth() -
    (to.getUTCDate() < from.getUTCDate() ? 1 : 0)
  );
}

/**
 * The calendar months from a start date to a date, for counting the payments
 * due by that date: a month counts once the date reaches the start's day of
 * the month, or the last day of its own month, so a payment due on the 31st
 * falls due on the 28th in February. Negative before the start.
 * @param {Date} from
 * @param {Date} to
 * @returns {number}
 */
export function paymentMonthsBetween(from, to) {
  const lastDayOfMonth = new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth() + 1, 0)).getUTCDate() === to.getUTCDate();
  return (
    (to.getUTCFullYear() - from.getUTCFullYear()) * 12 +
    to.getUTCMonth() -
    from.getUTCMonth() -
    (to.getUTCDate() < from.getUTCDate() && !lastDayOfMonth ? 1 : 0)
  );
}

/**
 * A lease's payments made and liability, as the Leases sheet works them out
 * (columns S to X). The payments made are those due on or before the date:
 * in advance one at commencement and one each payment interval after, in
 * arrears one each interval after commencement, counted by
 * paymentMonthsBetween. The liability is the payments left discounted at the
 * rate a payment interval, grown by the whole months from the last payment
 * (or commencement) to the day after the date at the same rate (FRS 102 20.62
 * and 20.63, FRS 105 15.12). Nil for a lease off the balance sheet or not yet
 * begun.
 * @param {Object} lease - one of diyaGlToScenario's scenario.leases
 * @param {number} accrualMonths - whole months from commencement to the day after the date
 * @param {number} paymentMonths - paymentMonthsBetween(commencement, date)
 * @returns {{ paymentsMade: number, liability: number }}
 */
export function leaseAfterMonths(lease, accrualMonths, paymentMonths) {
  const perYear = lease.payments_a_year || 0;
  const { liability: atCommencement } = leaseAtCommencement(lease);
  if (atCommencement === 0 || paymentMonths < 0) return { paymentsMade: 0, liability: 0 };
  const advance = lease.advance ? 1 : 0;
  const rate = (lease.rate || 0) / perYear;
  const payments = ((lease.term_months || 0) * perYear) / 12;
  const interval = 12 / perYear;
  const paymentsMade = Math.min(payments, Math.floor(paymentMonths / interval) + advance);
  const liability =
    presentValue(rate, payments - paymentsMade, -(lease.payment || 0)) *
    (1 + (rate * (accrualMonths - (paymentsMade - advance) * interval)) / interval);
  return { paymentsMade, liability };
}

/**
 * A lease's payments made and liability at the end of a day.
 * @param {Object} lease - one of diyaGlToScenario's scenario.leases
 * @param {Date} commencement
 * @param {Date} date
 * @returns {{ paymentsMade: number, liability: number }}
 */
export function leaseAt(lease, commencement, date) {
  const dayAfter = new Date(date.getTime() + 86400000);
  return leaseAfterMonths(lease, wholeMonthsBetween(commencement, dayAfter), paymentMonthsBetween(commencement, date));
}
