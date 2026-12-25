// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// loans.js — the Company loan register at amortised cost. Each loan's
// contractual payments, its carrying amount at any whole month, the year's
// interest charge, and the pounds journals the year end writes to the
// Journals sheet: the arrangement fee off its expense line onto the loan, the
// interest charge less the interest paid onto the loan, and the part due
// within one year to loans due within one year.

import { accountOfLongCode } from "./account-codes.js";
import { isPosted } from "./posting-status.js";
import { isOpeningBalanceLine } from "./scenario-extractor.js";
import { takesOff } from "./line-direction.js";

const LONG_TERM_CREDITORS = accountOfLongCode("ltd", "long-term-creditors");
const LOANS_WITHIN_ONE_YEAR = accountOfLongCode("ltd", "loans-due-within-one-year");
const INTEREST_PAYABLE = "bank-interest-paid";

/** The accounts the loan register's year-end journals post to, besides the fee's purchase account. */
export const LOAN_JOURNAL_ACCOUNTS = [LONG_TERM_CREDITORS, LOANS_WITHIN_ONE_YEAR, INTEREST_PAYABLE];
const PAYMENTS_A_YEAR = { monthly: 12, quarterly: 4, annually: 1 };
const PENNY = 0.005;
// The name the year-end journal that returns the opening loans' part to long
// term creditors goes by, in place of a loan's own id.
const OPENING_PART_ID = "OPENING";

/**
 * Whether a line is a loan's arrangement fee: a purchase line naming a loan.
 * The fee is exempt from VAT (VATA 1994 Sch 9 Group 5) whatever code the line
 * carries, so the Purchases sheet takes it gross and the VAT return treats it
 * as exempt.
 * @param {Object} line
 * @returns {boolean}
 */
export function isLoanFeeLine(line) {
  return line.sourceJournalID === "purchases" && line["diya-gl:loanID"] !== undefined;
}

/** The reference the year end's loan journals carry, which marks them as the engine's own. */
export const LOAN_JOURNAL_REFERENCE_PREFIX = "YE-LOAN-";

const isoDay = (value) => (value instanceof Date ? value.toISOString().slice(0, 10) : String(value ?? "").slice(0, 10));
const dayOf = (value) => new Date(`${isoDay(value)}T00:00:00Z`);

function wholeMonthsBetween(from, to) {
  return (
    (to.getUTCFullYear() - from.getUTCFullYear()) * 12 +
    to.getUTCMonth() -
    from.getUTCMonth() -
    (to.getUTCDate() < from.getUTCDate() ? 1 : 0)
  );
}

/**
 * A loan's contractual payments, one a payment interval, in arrears from the
 * start date. An amortising loan pays a level instalment of capital and
 * interest; an interest-only loan pays the interest and the principal with
 * the last; a bullet loan pays nothing until the end, then the principal and
 * the interest compounded on it.
 * @param {Object} loan - one of book.loans
 * @returns {{ interval: number, rate: number, payments: number[] }}
 */
export function contractualPayments(loan) {
  const perYear = PAYMENTS_A_YEAR[loan.paymentFrequency] ?? 12;
  const interval = 12 / perYear;
  const count = Math.max(0, Math.round(((loan.termMonths || 0) * perYear) / 12));
  const rate = (loan.annualRate || 0) / perYear;
  const principal = loan.principal || 0;
  const payments = new Array(count).fill(0);
  if (count === 0) return { interval, rate, payments };
  if (loan.repayment === "interest-only") {
    payments.fill(principal * rate);
    payments[count - 1] += principal;
  } else if (loan.repayment === "bullet") {
    payments[count - 1] = principal * Math.pow(1 + rate, count);
  } else {
    payments.fill(rate === 0 ? principal / count : (principal * rate) / (1 - Math.pow(1 + rate, -count)));
  }
  return { interval, rate, payments };
}

/**
 * The rate a payment interval that discounts the payments to what the
 * company received, the principal less the arrangement fees (FRS 102 11.16).
 * @param {number[]} payments
 * @param {number} received
 * @returns {number}
 */
export function effectiveRate(payments, received) {
  if (!(received > 0) || payments.length === 0) return 0;
  const presentValue = (rate) => payments.reduce((total, payment, index) => total + payment / Math.pow(1 + rate, index + 1), 0);
  let low = -0.99;
  let high = 1;
  for (let step = 0; step < 200; step++) {
    const middle = (low + high) / 2;
    if (presentValue(middle) > received) low = middle;
    else high = middle;
  }
  return (low + high) / 2;
}

// The day a number of months after another, on the same day of the month or
// the month's last day where it has fewer.
function monthsAfter(day, months) {
  const year = day.getUTCFullYear();
  const month = day.getUTCMonth() + months;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(day.getUTCDate(), lastDay)));
}

/**
 * A loan's carrying amount at the start of a day, and the contractual
 * payments dated before it. Under FRS 102 Section 1A the amount received
 * grows at the effective rate and falls by each payment (11.15, 11.16);
 * under FRS 105 the principal grows at the contractual rate and falls by
 * each payment, less the part of the fees not yet spread on a straight line
 * over the term (9.14(b), 9.15). Since the last payment the interval's
 * interest accrues by the whole months elapsed.
 * @param {Object} loan - one of book.loans
 * @param {string} framework - "frs105" or "frs102-section-1a"
 * @param {Date} day - the day, at its start
 * @returns {{ carryingAmount: number, paymentsMade: number, paid: number }}
 */
export function loanAt(loan, framework, day) {
  const drawn = dayOf(loan.startDate);
  if (!(day > drawn)) return { carryingAmount: 0, paymentsMade: 0, paid: 0 };
  const { interval, rate, payments } = contractualPayments(loan);
  const fees = loan.arrangementFees || 0;
  const frs102 = framework === "frs102-section-1a";
  const periodRate = frs102 ? effectiveRate(payments, (loan.principal || 0) - fees) : rate;
  const months = wholeMonthsBetween(drawn, day);
  let made = 0;
  while (made < payments.length && monthsAfter(drawn, (made + 1) * interval) < day) made++;
  let balance = frs102 ? (loan.principal || 0) - fees : loan.principal || 0;
  let paid = 0;
  for (let index = 0; index < made; index++) {
    balance = balance * (1 + periodRate) - payments[index];
    paid += payments[index];
  }
  if (made >= payments.length) balance = 0;
  else balance *= 1 + (periodRate * Math.max(0, months - made * interval)) / interval;
  const unspreadFees = frs102 || made >= payments.length ? 0 : fees * Math.max(0, 1 - months / (loan.termMonths || 1));
  return { carryingAmount: balance - unspreadFees, paymentsMade: made, paid };
}

/**
 * A loan's contractual balance at the start of a day: the principal grown at
 * the contractual rate and reduced by each payment dated before the day,
 * with no fees and no effective-interest adjustment. `owed` carries the
 * interest accrued since the last payment, by whole months; `afterPayments`
 * is the balance just after that payment.
 * @param {Object} loan - one of book.loans
 * @param {Date} day - the day, at its start
 * @returns {{ owed: number, afterPayments: number }}
 */
export function contractualBalanceAt(loan, day) {
  const drawn = dayOf(loan.startDate);
  if (!(day > drawn)) return { owed: 0, afterPayments: 0 };
  const { interval, rate, payments } = contractualPayments(loan);
  let made = 0;
  while (made < payments.length && monthsAfter(drawn, (made + 1) * interval) < day) made++;
  if (made >= payments.length) return { owed: 0, afterPayments: 0 };
  let balance = loan.principal || 0;
  for (let index = 0; index < made; index++) balance = balance * (1 + rate) - payments[index];
  const accrued = (balance * rate * Math.max(0, wholeMonthsBetween(drawn, day) - made * interval)) / interval;
  return { owed: balance + accrued, afterPayments: balance };
}

/**
 * The part of a loan the lender can require within twelve months of the
 * balance sheet date (Companies Act 2006 small companies regulations,
 * Schedule 1 paragraph 85): the principal the payments due in those twelve
 * months repay, with the interest accrued at the date that the first of
 * them pays. It is the contractual balance owed the day after the year end
 * less the balance just after the last payment due within the twelve
 * months, never below nil nor above the carrying amount. The fee not yet
 * spread (FRS 105) and the effective-interest adjustment (FRS 102 Section
 * 1A) stay with the part due after one year.
 * @param {Object} loan - one of book.loans
 * @param {Date} dayAfterEnd - the day after the balance sheet date
 * @param {number} carryingAmount - the loan's carrying amount at that day
 * @returns {number}
 */
export function dueWithinOneYear(loan, dayAfterEnd, carryingAmount) {
  const { owed } = contractualBalanceAt(loan, dayAfterEnd);
  const { afterPayments } = contractualBalanceAt(loan, monthsAfter(dayAfterEnd, 12));
  return Math.min(Math.max(0, carryingAmount), Math.max(0, owed - afterPayments));
}

/**
 * Each loan's figures for the year: the carrying amount at the year start
 * and end (opening, closing), what was drawn net of fees, the contractual
 * payments due, the interest charge, the part due within one year, and the
 * lines naming the loan: drawn (receipts on LCR), repaid (payments on LCR
 * and J), interest paid (J), fees (purchase lines) and what those fees post
 * to their expense accounts.
 * @param {Object} book - a Company book
 * @param {Array} lines
 * @returns {Array<Object>}
 */
export function loanYears(book, lines) {
  const loans = book?.loans || [];
  if (loans.length === 0) return [];
  const framework = book.entityInformation?.["diya-gl:accountsFramework"] === "frs102-section-1a" ? "frs102-section-1a" : "frs105";
  const start = dayOf(book.documentInfo.periodCoveredStart);
  const end = dayOf(book.documentInfo.periodCoveredEnd);
  const dayAfterEnd = new Date(end.getTime() + 86400000);
  const startDay = isoDay(start);
  const endDay = isoDay(end);
  return loans.map((loan) => {
    const drawn = dayOf(loan.startDate);
    const opening = loanAt(loan, framework, start);
    const closing = loanAt(loan, framework, dayAfterEnd);
    const drawnInYear = drawn >= start && drawn <= end;
    const fees = drawnInYear ? loan.arrangementFees || 0 : 0;
    const receivedInYear = drawnInYear ? (loan.principal || 0) - fees : 0;
    const due = closing.paid - opening.paid;
    const interest = closing.carryingAmount - opening.carryingAmount - receivedInYear + due;

    const named = lines.filter((line) => {
      const day = isoDay(line.postingDate);
      return line["diya-gl:loanID"] === loan.loanID && isPosted(line) && day >= startDay && day <= endDay;
    });
    const bank = (code, side) =>
      named
        .filter((line) => line.sourceJournalID === "bank" && line["diya-gl:bankCode"] === code && line.debitCreditCode === side)
        .reduce((total, line) => total + line.amount, 0);
    const feeLines = named.filter((line) => line.sourceJournalID === "purchases");
    return {
      loan,
      framework,
      opening: opening.carryingAmount,
      closing: closing.carryingAmount,
      receivedInYear,
      principalDrawn: drawnInYear ? loan.principal || 0 : 0,
      fees,
      due,
      interest,
      dueWithinOneYear: dueWithinOneYear(loan, dayAfterEnd, closing.carryingAmount),
      linesDrawn: bank("LCR", "D"),
      linesRepaid: bank("LCR", "C") + bank("J", "C"),
      interestPaid: bank("J", "C") - bank("J", "D"),
      feeLines,
      feesOnLines: feeLines.reduce((total, line) => total + feeAmount(line), 0),
    };
  });
}

// What a fee's purchase line posts to its expense account: the whole of it,
// as the fee is exempt from VAT.
function feeAmount(line) {
  return takesOff(line) ? -line.amount : line.amount;
}

function journalLine(loanID, index, date, account, side, amount, reason) {
  return {
    entryNumber: `${LOAN_JOURNAL_REFERENCE_PREFIX}${loanID}-${index}`,
    sourceJournalID: "journal",
    postingDate: date,
    accountMainID: account,
    debitCreditCode: side,
    amount: Math.round(amount * 100) / 100,
    documentType: "journal",
    documentReference: `${LOAN_JOURNAL_REFERENCE_PREFIX}${loanID}`,
    detailComment: reason,
    taxCode: "OS",
    taxRate: 0,
  };
}

/**
 * The pounds journals the year end writes for each loan, dated the last day
 * of the year: a purchase line's arrangement fee moved from its expense
 * account onto long term creditors; the interest charge less the interest paid
 * on bank code J, debited to interest payable (TrialBalance row 82) and
 * credited to long term creditors; and the part the lender can require within
 * twelve months (dueWithinOneYear) moved from there to loans due within one
 * year. The part the opening journal carried on that account goes back first,
 * so it closes on the year's own parts. Each pair balances.
 * @param {Object} book - a Company book
 * @param {Array} lines
 * @returns {Array<Object>} journal lines
 */
export function loanYearEndLines(book, lines) {
  const date = isoDay(book?.documentInfo?.periodCoveredEnd);
  const journals = [];
  const openedWithinOneYear = lines
    .filter((line) => isOpeningBalanceLine(line) && isPosted(line) && String(line.accountMainID) === LOANS_WITHIN_ONE_YEAR)
    .reduce((total, line) => total + (line.debitCreditCode === "C" ? line.amount : -line.amount), 0);
  const opened = Math.round(openedWithinOneYear * 100) / 100;
  if (Math.abs(opened) >= PENNY) {
    const [debit, credit] = opened > 0 ? [LOANS_WITHIN_ONE_YEAR, LONG_TERM_CREDITORS] : [LONG_TERM_CREDITORS, LOANS_WITHIN_ONE_YEAR];
    const reason = "Loans due within one year at the year start back to the loans";
    journals.push(journalLine(OPENING_PART_ID, 1, date, debit, "D", Math.abs(opened), reason));
    journals.push(journalLine(OPENING_PART_ID, 2, date, credit, "C", Math.abs(opened), reason));
  }
  for (const year of loanYears(book, lines)) {
    const id = year.loan.loanID;
    let index = 0;
    const pair = (debitAccount, creditAccount, amount, reason) => {
      const rounded = Math.round(amount * 100) / 100;
      if (Math.abs(rounded) < PENNY) return;
      const [debit, credit] = rounded > 0 ? [debitAccount, creditAccount] : [creditAccount, debitAccount];
      journals.push(journalLine(id, ++index, date, debit, "D", Math.abs(rounded), reason));
      journals.push(journalLine(id, ++index, date, credit, "C", Math.abs(rounded), reason));
    };
    for (const fee of year.feeLines) {
      // The fee is exempt from VAT (VATA 1994 Sch 9 Group 5), so the
      // Purchases sheet posts it gross.
      pair(LONG_TERM_CREDITORS, String(fee.accountMainID), feeAmount(fee), `${id}: arrangement fee to the loan's carrying amount`);
    }
    pair(INTEREST_PAYABLE, LONG_TERM_CREDITORS, year.interest - year.interestPaid, `${id}: interest charge less interest paid`);
    pair(LONG_TERM_CREDITORS, LOANS_WITHIN_ONE_YEAR, year.dueWithinOneYear, `${id}: due within one year`);
  }
  return journals;
}

/**
 * The lines with the year end's loan journals added, once.
 * @param {Object} book
 * @param {Array} lines
 * @returns {Array}
 */
export function withLoanYearEndLines(book, lines) {
  if (!book?.loans?.length) return lines;
  if (lines.some((line) => String(line.documentReference ?? "").startsWith(LOAN_JOURNAL_REFERENCE_PREFIX))) return lines;
  return [...lines, ...loanYearEndLines(book, lines)];
}
