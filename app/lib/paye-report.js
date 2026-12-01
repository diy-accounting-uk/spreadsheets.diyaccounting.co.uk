// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// paye-report.js — the PAYE a book's payroll owes HMRC, tax month by tax
// month, against the payments the bank lines make to HMRC PAYE.
//
// A tax month runs from the 6th of one month to the 5th of the next, and its
// PAYE (income tax, employee's NI and employer's NI) is due by the 22nd of
// the month it ends in, the day an electronic payment reaches HMRC. A
// payment coded RP pays the oldest tax month still owing, so a month is paid
// in time when the payments allocated to it by its due day cover what it
// owes. A month whose due day falls after the book's last day is not yet
// judged.

import { trialBalance } from "./book-queries.js";
import { isPosted } from "./posting-status.js";

const PAYE_ACCOUNT = "2400";
const PAYE_BANK_CODE = "RP";
const DUE_DAY = 22;
const COMPANY_PRODUCT = "Company";

// What a Full Payment Submission sends for each employee that a book either
// has no place for, or holds in the employees register when every employee
// states it. Year-to-date figures come from the year's payroll lines.
const NOT_IN_A_BOOK = [
  "National Insurance number",
  "date of birth",
  "address",
  "gender",
  "student loan deduction",
  "pension contributions",
];
const IN_THE_REGISTER = [
  ["tax code", "taxCode"],
  ["NI category letter", "niCategory"],
  ["pay frequency", "payFrequency"],
];

const pence = (pounds) => Math.round(pounds * 100);
const pounds = (amount) => amount / 100;
const isoDay = (value) => (value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10));

/**
 * The tax month a day falls in, named by the first day of the month it
 * starts in ("2025-04" runs from 6 April to 5 May).
 * @param {string} day - YYYY-MM-DD
 * @returns {string} YYYY-MM
 */
export function taxMonthOf(day) {
  const [year, month, date] = isoDay(day).split("-").map(Number);
  const start = date >= 6 ? new Date(Date.UTC(year, month - 1, 1)) : new Date(Date.UTC(year, month - 2, 1));
  return start.toISOString().slice(0, 7);
}

/**
 * The day a tax month's PAYE is due: the 22nd of the month it ends in.
 * @param {string} taxMonth - YYYY-MM
 * @returns {string} YYYY-MM-DD
 */
export function payeDueDay(taxMonth) {
  const [year, month] = taxMonth.split("-").map(Number);
  return new Date(Date.UTC(year, month, DUE_DAY)).toISOString().slice(0, 10);
}

function employeeNameOf(book, line) {
  const employee = (book.employees || []).find((entry) => entry.employeeID === line["diya-gl:employeeID"]);
  return employee?.name ?? line.detailComment ?? line["diya-gl:employeeID"];
}

function fullPaymentSubmissionGaps(book) {
  const employees = book.employees || [];
  const unstated = IN_THE_REGISTER.filter(([, key]) => employees.length === 0 || employees.some((employee) => employee[key] === undefined));
  return [...NOT_IN_A_BOOK, ...unstated.map(([field]) => field)];
}

/**
 * The PAYE a book's payroll lines owe for each tax month, by employee and in
 * total, and the payments coded to HMRC PAYE allocated oldest month first.
 * Figures are in pounds.
 * @param {Object} book
 * @param {Array} lines
 * @returns {{months: Array, payments: Array, unallocated: number}}
 */
export function payeByTaxMonth(book, lines) {
  const posted = lines.filter(isPosted);
  const months = new Map();
  const monthOf = (taxMonth) => {
    if (!months.has(taxMonth)) {
      months.set(taxMonth, {
        taxMonth,
        dueDay: payeDueDay(taxMonth),
        employees: new Map(),
        due: 0,
        paid: 0,
        paidByDueDay: 0,
        payments: [],
      });
    }
    return months.get(taxMonth);
  };

  for (const line of posted.filter((entry) => entry.sourceJournalID === "payroll")) {
    const month = monthOf(taxMonthOf(line.postingDate));
    const id = line["diya-gl:employeeID"] ?? employeeNameOf(book, line);
    const employee = month.employees.get(id) ?? {
      employeeID: id,
      name: employeeNameOf(book, line),
      incomeTax: 0,
      employeeNI: 0,
      employerNI: 0,
    };
    employee.incomeTax += pence(line["diya-gl:incomeTax"] || 0);
    employee.employeeNI += pence(line["diya-gl:employeeNI"] || 0);
    employee.employerNI += pence(line["diya-gl:employerNI"] || 0);
    month.employees.set(id, employee);
  }
  for (const month of months.values()) {
    for (const employee of month.employees.values()) month.due += employee.incomeTax + employee.employeeNI + employee.employerNI;
  }

  const ordered = [...months.values()].sort((a, b) => (a.taxMonth < b.taxMonth ? -1 : 1));
  const payments = posted
    .filter((line) => line.sourceJournalID === "bank" && line["diya-gl:bankCode"] === PAYE_BANK_CODE)
    .map((line) => ({
      entryNumber: line.entryNumber,
      date: isoDay(line.postingDate),
      amount: pence(line.debitCreditCode === "D" ? -line.amount : line.amount),
    }))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  let unallocated = 0;
  for (const payment of payments) {
    let left = payment.amount;
    for (const month of ordered) {
      if (left <= 0) break;
      const owing = month.due - month.paid;
      if (owing <= 0) continue;
      const share = Math.min(owing, left);
      month.paid += share;
      if (payment.date <= month.dueDay) month.paidByDueDay += share;
      month.payments.push({ entryNumber: payment.entryNumber, date: payment.date, amount: pounds(share) });
      left -= share;
    }
    unallocated += left;
  }

  const periodEnd = book.documentInfo?.periodCoveredEnd;
  const lastDay = periodEnd === undefined ? "" : isoDay(periodEnd);

  return {
    months: ordered.map((month) => {
      const judged = month.dueDay <= lastDay;
      return {
        taxMonth: month.taxMonth,
        dueDay: month.dueDay,
        employees: [...month.employees.values()].map((employee) => ({
          employeeID: employee.employeeID,
          name: employee.name,
          incomeTax: pounds(employee.incomeTax),
          employeeNI: pounds(employee.employeeNI),
          employerNI: pounds(employee.employerNI),
        })),
        due: pounds(month.due),
        paid: pounds(month.paid),
        paidByDueDay: pounds(month.paidByDueDay),
        payments: month.payments,
        judged,
        differenceAtDueDay: judged ? pounds(month.due - month.paidByDueDay) : null,
      };
    }),
    payments: payments.map((payment) => ({ ...payment, amount: pounds(payment.amount) })),
    unallocated: pounds(unallocated),
  };
}

/**
 * payeByTaxMonth, with the PAYE account's balance at the end of the year
 * (a Company book, from the trial balance the lines build) and what a Full
 * Payment Submission needs that the book does not hold.
 * @param {Object} book
 * @param {Array} lines
 * @returns {Object} payeByTaxMonth's result, and payeAccount and fullPaymentSubmissionGaps
 */
export function payeReport(book, lines) {
  const isCompany = book.entityInformation?.["diya-gl:product"] === COMPANY_PRODUCT;
  const payeRow = isCompany ? trialBalance(book, lines).accounts.find((row) => row.account === PAYE_ACCOUNT) : undefined;
  return {
    ...payeByTaxMonth(book, lines),
    payeAccount: isCompany ? (payeRow ? payeRow.credit - payeRow.debit : 0) : null,
    fullPaymentSubmissionGaps: fullPaymentSubmissionGaps(book),
  };
}
