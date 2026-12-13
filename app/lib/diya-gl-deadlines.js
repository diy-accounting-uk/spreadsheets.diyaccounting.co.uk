// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-deadlines.js — every deadline of a business for its book's year
// and the year before and after, each with its official dates and one
// status, and the register of tax payments made (diya-gl:payments) that the
// list reads as Paid.
//
// The list is worked out from the book alone and what the caller passes in:
// the Companies House dates arrive as the answer of Submit's
// company_filing_deadlines tool, so nothing here calls a network.

import { validateBook } from "./diya-gl-schema.js";
import { filingsOf, isoDay } from "./diya-gl-filings.js";

export const PAYMENT_KINDS = ["vat", "corporationTax", "selfAssessment", "paymentOnAccount1", "paymentOnAccount2"];

export const STATUSES = ["Overdue", "Due soon", "Not due yet", "Filed", "Filed late", "Paid", "Waiting for you"];

export const VAT_FILED_LATE_NOTE = "A late filing penalty point is added. Late payment interest and penalties may follow.";

const DEFAULT_DUE_SOON_DAYS = 30;

// No payments on account are due when the year before's figure is under this.
const PAYMENTS_ON_ACCOUNT_THRESHOLD_PENCE = 100000;

const NAMES = {
  vatReturn: "VAT return",
  vat: "VAT payment",
  accounts: "Accounts",
  ct600: "Company Tax Return",
  corporationTax: "Corporation Tax payment",
  confirmationStatement: "Confirmation statement",
  selfAssessmentReturn: "Self Assessment return",
  selfAssessment: "Self Assessment balancing payment",
  paymentOnAccount1: "First payment on account",
  paymentOnAccount2: "Second payment on account",
  partnershipReturn: "Partnership return",
};

// The order deadlines on the same day are listed in.
const KIND_ORDER = Object.keys(NAMES);

// The filing kind in diya-gl:filings each file deadline reads.
const FILING_KIND_OF = {
  vatReturn: "vat",
  accounts: "accounts",
  ct600: "ct600",
  confirmationStatement: "confirmationStatement",
  selfAssessmentReturn: "selfAssessment",
  partnershipReturn: "partnershipReturn",
};

const DAY_MS = 24 * 60 * 60 * 1000;

function isIsoDay(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function partsOf(iso) {
  return iso.split("-").map(Number);
}

function isoOf(year, month, day) {
  return new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10);
}

function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function addDays(iso, days) {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

function daysBetween(from, to) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

function monthEndOf(year, month) {
  const normalised = new Date(Date.UTC(year, month - 1, 1));
  return isoOf(
    normalised.getUTCFullYear(),
    normalised.getUTCMonth() + 1,
    daysInMonth(normalised.getUTCFullYear(), normalised.getUTCMonth() + 1),
  );
}

/**
 * The day a number of months after another. A month's last day moves to the
 * last day of the month it lands in; another day keeps its number, or the
 * month's last day when that month is shorter.
 * @param {string} iso - YYYY-MM-DD
 * @param {number} months
 * @returns {string}
 */
export function addMonths(iso, months) {
  const [year, month, day] = partsOf(iso);
  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  const targetYear = target.getUTCFullYear();
  const targetMonth = target.getUTCMonth() + 1;
  const last = daysInMonth(targetYear, targetMonth);
  const isMonthEnd = day === daysInMonth(year, month);
  return isoOf(targetYear, targetMonth, isMonthEnd ? last : Math.min(day, last));
}

/**
 * The day a VAT return and its payment are due: one calendar month and seven
 * days after the period ends.
 * @param {string} periodEnd - YYYY-MM-DD
 * @returns {string}
 */
export function vatDueDate(periodEnd) {
  const [year, month] = partsOf(periodEnd);
  return addDays(monthEndOf(year, month + 1), 7);
}

/**
 * The tax year a day falls in, from 6 April to 5 April.
 * @param {string} iso - YYYY-MM-DD
 * @returns {{taxYear: string, start: string, end: string}}
 */
export function taxYearOf(iso) {
  const [year, month, day] = partsOf(iso);
  const startYear = month > 4 || (month === 4 && day >= 6) ? year : year - 1;
  return {
    taxYear: `${startYear}-${String((startYear + 1) % 100).padStart(2, "0")}`,
    start: isoOf(startYear, 4, 6),
    end: isoOf(startYear + 1, 4, 5),
  };
}

function shiftTaxYear(taxYear, years) {
  const startYear = Number(taxYear.slice(0, 4)) + years;
  return `${startYear}-${String((startYear + 1) % 100).padStart(2, "0")}`;
}

const pence = (amount) => Math.round(amount * 100);
const pounds = (amountPence) => amountPence / 100;

/**
 * The book's payments register, dates as YYYY-MM-DD.
 * @param {Object} book
 * @returns {Array<{kind: string, periodEnd: string, paidDate: string, amount: number, reference?: string}>}
 */
export function paymentsOf(book) {
  return (book?.["diya-gl:payments"] || []).map((payment) => ({
    ...payment,
    periodEnd: isoDay(payment.periodEnd),
    paidDate: isoDay(payment.paidDate),
  }));
}

/**
 * Record a tax payment in the book's register: a book edit, returning the
 * new book. Part payments of one deadline are recorded one by one and add
 * up.
 * @param {Object} book
 * @param {Array} lines - unused; a book edit takes (book, lines, params) like a line edit
 * @param {{kind: string, periodEnd: string, paidDate: string, amount: number, reference?: string}} params
 * @returns {Object} the book with the payment appended to diya-gl:payments
 */
export function recordPayment(book, lines, params) {
  const { kind, periodEnd, paidDate, amount, reference } = params || {};
  if (!PAYMENT_KINDS.includes(kind)) throw new Error(`recordPayment expects kind one of ${PAYMENT_KINDS.join(", ")}, got "${kind}"`);
  for (const [name, value] of Object.entries({ periodEnd, paidDate })) {
    if (!isIsoDay(value)) throw new Error(`recordPayment expects ${name} as YYYY-MM-DD, got "${value}"`);
  }
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) {
    throw new Error(`recordPayment expects amount as a number above zero, got "${amount}"`);
  }
  const payment = { kind, periodEnd, paidDate, amount: pounds(pence(amount)) };
  if (reference !== undefined && reference !== "") payment.reference = String(reference);
  const recorded = { ...book, "diya-gl:payments": [...(book?.["diya-gl:payments"] || []), payment] };
  const { valid, errors } = validateBook(recorded);
  if (!valid) throw new Error(`recordPayment would make the book invalid: ${errors.join("; ")}`);
  return recorded;
}

function businessOf(book) {
  const entity = book?.entityInformation || {};
  if (entity["diya-gl:product"] === "Company") return "company";
  const structure = entity["diya-gl:businessStructure"];
  if (structure === "partnership" || structure === "llp") return "partnership";
  return "soleTrader";
}

// The month of each VAT quarter's end, modulo 3, or null when the book does
// not say.
function vatQuarterEndMonth(book) {
  const group = book?.documentInfo?.["diya-gl:vatStaggerGroup"] ?? book?.tax?.vat?.staggerGroup;
  if (group) return (group - 1) % 3;
  const firstPeriodEnd = isoDay(book?.tax?.vat?.firstPeriodEnd);
  if (firstPeriodEnd) return partsOf(firstPeriodEnd)[1] % 3;
  return null;
}

function vatQuartersEndingIn(start, end, quarterEndMonth) {
  const quarters = [];
  const [startYear, startMonth] = partsOf(start);
  for (let offset = 0; ; offset += 1) {
    const periodEnd = monthEndOf(startYear, startMonth + offset);
    if (periodEnd > end) break;
    if (periodEnd < start || partsOf(periodEnd)[1] % 3 !== quarterEndMonth) continue;
    const [year, month] = partsOf(periodEnd);
    quarters.push({ periodStart: isoOf(year, month - 2, 1), periodEnd });
  }
  return quarters;
}

function vatDeadlines(book, period) {
  if (book?.entityInformation?.["diya-gl:vatRegistered"] !== true) return [];
  const quarterEndMonth = vatQuarterEndMonth(book);
  if (quarterEndMonth === null) return [];
  return vatQuartersEndingIn(period.start, period.end, quarterEndMonth).flatMap((quarter) => {
    const deadline = vatDueDate(quarter.periodEnd);
    return [
      { kind: "vatReturn", action: "file", ...quarter, deadline, readyFrom: addDays(quarter.periodEnd, 1) },
      { kind: "vat", action: "pay", ...quarter, deadline, readyFrom: addDays(quarter.periodEnd, 1) },
    ];
  });
}

function companyDeadlines(period, { corporationTax = {}, companiesHouse = {} }) {
  const readyFrom = addDays(period.end, 1);
  const chPeriodEnd = isoDay(companiesHouse.accountsNextPeriodEnd);
  const chDue = isoDay(companiesHouse.accountsNextDue);
  const accounts = {
    kind: "accounts",
    action: "file",
    periodStart: period.start,
    periodEnd: period.end,
    deadline: chPeriodEnd === period.end && chDue ? chDue : addMonths(period.end, 9),
    readyFrom,
  };
  if (chPeriodEnd === period.end && chDue) accounts.source = "companiesHouse";
  const tax = {
    kind: "corporationTax",
    action: "pay",
    periodStart: period.start,
    periodEnd: period.end,
    deadline: addDays(addMonths(period.end, 9), 1),
    readyFrom,
  };
  if (typeof corporationTax[period.end] === "number") tax.amount = corporationTax[period.end];
  return [
    accounts,
    { kind: "ct600", action: "file", periodStart: period.start, periodEnd: period.end, deadline: addMonths(period.end, 12), readyFrom },
    tax,
  ];
}

function confirmationStatementDeadline(companiesHouse = {}) {
  const deadline = isoDay(companiesHouse.confirmationStatementNextDue);
  if (!deadline) return [];
  const madeUpTo = addDays(deadline, -14);
  return [
    {
      kind: "confirmationStatement",
      action: "file",
      periodStart: addDays(addMonths(madeUpTo, -12), 1),
      periodEnd: madeUpTo,
      deadline,
      readyFrom: addDays(addMonths(madeUpTo, -12), 1),
      source: "companiesHouse",
    },
  ];
}

// The Self Assessment figure of a tax year in pence, or undefined.
function incomeTaxPence(incomeTax, taxYear) {
  return typeof incomeTax[taxYear] === "number" ? pence(incomeTax[taxYear]) : undefined;
}

// Each payment on account of a tax year in pence: half the year before's
// figure rounded down to the penny, 0 when that is under the threshold, or
// undefined when the year before is not known.
function paymentOnAccountPence(incomeTax, taxYear) {
  const before = incomeTaxPence(incomeTax, shiftTaxYear(taxYear, -1));
  if (before === undefined) return undefined;
  return before < PAYMENTS_ON_ACCOUNT_THRESHOLD_PENCE ? 0 : Math.floor(before / 2);
}

function soleTraderDeadlines(period, { incomeTax = {} }) {
  const year = taxYearOf(period.end);
  const endYear = Number(year.end.slice(0, 4));
  const filingDay = isoOf(endYear + 1, 1, 31);
  const taxYearPeriod = { periodStart: year.start, periodEnd: year.end, taxYear: year.taxYear };
  const deadlines = [
    { kind: "selfAssessmentReturn", action: "file", ...taxYearPeriod, deadline: filingDay, readyFrom: addDays(year.end, 1) },
  ];
  const onAccount = paymentOnAccountPence(incomeTax, year.taxYear);
  const tax = incomeTaxPence(incomeTax, year.taxYear);
  if (onAccount) {
    for (const [kind, deadline] of [
      ["paymentOnAccount1", isoOf(endYear, 1, 31)],
      ["paymentOnAccount2", isoOf(endYear, 7, 31)],
    ]) {
      deadlines.push({ kind, action: "pay", ...taxYearPeriod, deadline, readyFrom: null, amount: pounds(onAccount) });
    }
  }
  const balancing = { kind: "selfAssessment", action: "pay", ...taxYearPeriod, deadline: filingDay, readyFrom: addDays(year.end, 1) };
  if (tax !== undefined && onAccount !== undefined) balancing.amount = pounds(Math.max(0, tax - 2 * onAccount));
  if (balancing.amount !== 0) deadlines.push(balancing);
  return deadlines;
}

function partnershipDeadlines(period) {
  const year = taxYearOf(period.end);
  const endYear = Number(year.end.slice(0, 4));
  return [
    {
      kind: "partnershipReturn",
      action: "file",
      periodStart: year.start,
      periodEnd: year.end,
      taxYear: year.taxYear,
      deadline: isoOf(endYear + 1, 1, 31),
      readyFrom: addDays(year.end, 1),
    },
  ];
}

// The status of a deadline not yet filed or paid.
function openStatus(item, today, dueSoonDays) {
  if (today > item.deadline) return "Overdue";
  if (daysBetween(today, item.deadline) <= dueSoonDays) return "Due soon";
  if (item.readyFrom && today >= item.readyFrom) return "Waiting for you";
  return "Not due yet";
}

function fileStatus(item, filings, companiesHouse, today, dueSoonDays) {
  const filingKind = FILING_KIND_OF[item.kind];
  const filing = filings.find((f) => f.kind === filingKind && f.periodEnd === item.periodEnd);
  if (filing) {
    const late = filing.filedDate > item.deadline;
    const read = { ...item, status: late ? "Filed late" : "Filed", filedDate: filing.filedDate };
    if (late) read.daysLate = daysBetween(item.deadline, filing.filedDate);
    if (late && item.kind === "vatReturn") read.note = VAT_FILED_LATE_NOTE;
    return read;
  }
  const chLastAccounts = isoDay(companiesHouse.accountsLastPeriodEnd);
  if (item.kind === "accounts" && chLastAccounts && item.periodEnd <= chLastAccounts) {
    return { ...item, status: "Filed", source: "companiesHouse" };
  }
  return withLateness({ ...item, status: openStatus(item, today, dueSoonDays) }, today);
}

function payStatus(item, payments, today, dueSoonDays) {
  const made = payments.filter((p) => p.kind === item.kind && p.periodEnd === item.periodEnd);
  const paidPence = made.reduce((total, p) => total + pence(p.amount), 0);
  const read = { ...item };
  if (made.length > 0) read.paid = pounds(paidPence);
  const settled = made.length > 0 && (item.amount === undefined || paidPence >= pence(item.amount));
  if (settled) {
    const paidDate = made
      .map((p) => p.paidDate)
      .sort()
      .at(-1);
    read.status = "Paid";
    read.paidDate = paidDate;
    if (paidDate > item.deadline) read.daysLate = daysBetween(item.deadline, paidDate);
    return read;
  }
  read.status = openStatus(item, today, dueSoonDays);
  return withLateness(read, today);
}

function withLateness(item, today) {
  if (item.status !== "Overdue") return item;
  const late = { ...item, daysLate: daysBetween(item.deadline, today) };
  if (item.action === "pay") late.interestFrom = addDays(item.deadline, 1);
  return late;
}

function bookPeriodShifted(book, years) {
  const start = isoDay(book?.documentInfo?.periodCoveredStart);
  const end = isoDay(book?.documentInfo?.periodCoveredEnd);
  if (!start || !end) throw new Error("deadlinesOf needs the book's documentInfo.periodCoveredStart and periodCoveredEnd");
  return { start: addMonths(start, 12 * years), end: addMonths(end, 12 * years) };
}

// The VAT payment of a filed return is its box 5; a repayment (box 5 at or
// below zero) is no payment at all.
function withVatAmounts(items, filings) {
  return items.flatMap((item) => {
    if (item.kind !== "vat") return [item];
    const filed = filings.find((f) => f.kind === "vat" && f.periodEnd === item.periodEnd);
    const box5 = filed?.figures?.box5;
    if (typeof box5 !== "number") return [item];
    if (box5 <= 0) return [];
    return [{ ...item, amount: box5 }];
  });
}

/**
 * Every deadline of the business for the book's year and the years around
 * it, sorted by deadline. Each gives what to do (file or pay), its period,
 * its deadline, its amount where known, and one status from STATUSES; a
 * filing made late is Filed late and a payment made late is Paid with
 * daysLate, so filed, filed late and paid stay apart.
 * @param {Object} book
 * @param {Object} [options]
 * @param {string} [options.today] - YYYY-MM-DD, today's date when absent
 * @param {number} [options.dueSoonDays] - how close a deadline is Due soon, 30 when absent
 * @param {number[]} [options.years] - the years to list, relative to the book's, [-1, 0, 1] when absent
 * @param {Object} [options.companiesHouse] - the answer of Submit's company_filing_deadlines tool
 * @param {Object<string, number>} [options.incomeTax] - a sole trader's Self Assessment figure (tax and Class 4) by tax year, e.g. {"2025-26": 4344.6}
 * @param {Object<string, number>} [options.corporationTax] - a company's Corporation Tax by accounting period end
 * @param {Object[]} [options.otherBooks] - the books of the years around this one, whose filings and payments count too
 * @returns {Array<Object>}
 */
export function deadlinesOf(book, options = {}) {
  const {
    today = new Date().toISOString().slice(0, 10),
    dueSoonDays = DEFAULT_DUE_SOON_DAYS,
    years = [-1, 0, 1],
    companiesHouse = {},
    incomeTax = {},
    corporationTax = {},
    otherBooks = [],
  } = options;
  if (!isIsoDay(today)) throw new Error(`deadlinesOf expects today as YYYY-MM-DD, got "${today}"`);
  const books = [book, ...otherBooks];
  const filings = books.flatMap((b) => filingsOf(b));
  const payments = books.flatMap((b) => paymentsOf(b));
  const business = businessOf(book);

  let items = [];
  for (const offset of [...years].sort((a, b) => a - b)) {
    const period = bookPeriodShifted(book, offset);
    items.push(...vatDeadlines(book, period));
    if (business === "company") items.push(...companyDeadlines(period, { corporationTax, companiesHouse }));
    if (business === "soleTrader") items.push(...soleTraderDeadlines(period, { incomeTax }));
    if (business === "partnership") items.push(...partnershipDeadlines(period));
  }
  if (business === "company") items.push(...confirmationStatementDeadline(companiesHouse));
  items = withVatAmounts(items, filings);

  const seen = new Set();
  return items
    .filter((item) => {
      const key = `${item.kind} ${item.periodEnd}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map((item) => {
      const read =
        item.action === "file"
          ? fileStatus(item, filings, companiesHouse, today, dueSoonDays)
          : payStatus(item, payments, today, dueSoonDays);
      const { readyFrom, ...rest } = read;
      return { name: NAMES[item.kind], ...rest, source: rest.source || "book" };
    })
    .sort((a, b) => a.deadline.localeCompare(b.deadline) || KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind));
}

/**
 * What is left to pay on one day: the deadlines due that day that are not
 * Paid, less what part payments have already met. A deadline whose amount is
 * not known adds nothing.
 * @param {Array<Object>} deadlines - deadlinesOf's answer
 * @param {string} day - YYYY-MM-DD
 * @returns {number}
 */
export function amountDueOn(deadlines, day) {
  const owed = deadlines
    .filter((item) => item.action === "pay" && item.deadline === day && item.status !== "Paid" && typeof item.amount === "number")
    .reduce((total, item) => total + pence(item.amount) - pence(item.paid || 0), 0);
  return pounds(owed);
}
