// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// cis-report.js — the Construction Industry Scheme deductions a contractor's
// book makes from its subcontractors, tax month by tax month: the figures of
// the monthly return (CIS300) and of the payment and deduction statement each
// subcontractor is given.
//
// A purchase line carrying diya-gl:cisDeduction is a payment to a
// subcontractor, named by its detailComment. The return reports, for each
// subcontractor paid in the tax month, the total payment excluding VAT, the
// cost of materials in it and the tax deducted (Income Tax (Construction
// Industry Scheme) Regulations 2005, SI 2005/2045, reg 4). The return is due
// by the 19th of the month the tax month ends in, and a statement goes to
// each subcontractor paid under deduction within 14 days of the tax month's
// end (reg 4(7)). The deductions are paid to HMRC with PAYE, by the 22nd
// when paid electronically.
//
// The book records no cost of materials, no subcontractor UTR, no
// verification number and no employer reference, so the report takes
// materials as nil and names each of the others as a gap.

import { signedAmount } from "./scenario-extractor.js";
import { isPosted } from "./posting-status.js";
import { taxMonthOf, payeDueDay } from "./paye-report.js";

const RETURN_DUE_DAY = 19;
const STATEMENT_DAYS_AFTER_TAX_MONTH = 14;
const HIGHER_RATE = 0.3;
const VAT_INCLUSIVE_CODES = new Set(["S", "R"]);

const pence = (pounds) => Math.round(pounds * 100);
const pounds = (amount) => amount / 100;
const isoDay = (value) => (value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10));

/**
 * The day a tax month ends: the 5th of the month after the one it starts in.
 * @param {string} taxMonth - YYYY-MM, named by the month it starts in
 * @returns {string} YYYY-MM-DD
 */
export function taxMonthEndDay(taxMonth) {
  const [year, month] = taxMonth.split("-").map(Number);
  return new Date(Date.UTC(year, month, 5)).toISOString().slice(0, 10);
}

/**
 * The day a tax month's CIS return is due: the 19th of the month it ends in.
 * @param {string} taxMonth - YYYY-MM
 * @returns {string} YYYY-MM-DD
 */
export function cisReturnDueDay(taxMonth) {
  const [year, month] = taxMonth.split("-").map(Number);
  return new Date(Date.UTC(year, month, RETURN_DUE_DAY)).toISOString().slice(0, 10);
}

function statementDueDay(taxMonth) {
  const end = new Date(`${taxMonthEndDay(taxMonth)}T00:00:00Z`);
  end.setUTCDate(end.getUTCDate() + STATEMENT_DAYS_AFTER_TAX_MONTH);
  return end.toISOString().slice(0, 10);
}

// The payment excluding VAT: a standard or reduced rated purchase line holds
// its VAT, and any other code (the domestic reverse charge among them) holds
// the payment alone.
function paymentExcludingVat(line) {
  const amount = signedAmount(line);
  const code = String(line.taxCode || "").toUpperCase();
  return VAT_INCLUSIVE_CODES.has(code) && line.taxRate > 0 ? amount / (1 + line.taxRate) : amount;
}

/**
 * The CIS deductions the book's purchase lines make, by tax month and by
 * subcontractor, with the statement each subcontractor is due. Figures are
 * in pounds.
 * @param {Object} book
 * @param {Array} lines
 * @returns {{months: Array, statements: Array, total: Object, gaps: Array<string>}}
 */
export function cisDeductedByTaxMonth(book, lines) {
  const months = new Map();
  for (const line of lines.filter(isPosted)) {
    if (line.sourceJournalID !== "purchases" || line["diya-gl:cisDeduction"] === undefined) continue;
    const taxMonth = taxMonthOf(line.postingDate);
    if (!months.has(taxMonth)) months.set(taxMonth, new Map());
    const subcontractors = months.get(taxMonth);
    const name = line.detailComment || line.entryNumber;
    const entry = subcontractors.get(name) ?? { name, payment: 0, materials: 0, deducted: 0, rates: new Set(), entryNumbers: [] };
    const sign = signedAmount(line) < 0 ? -1 : 1;
    entry.payment += pence(paymentExcludingVat(line));
    entry.deducted += sign * pence(line["diya-gl:cisDeduction"]);
    if (line["diya-gl:cisRate"] !== undefined) entry.rates.add(line["diya-gl:cisRate"]);
    entry.entryNumbers.push(line.entryNumber);
    subcontractors.set(name, entry);
  }

  const contractor = {
    name: book.entityInformation?.organizationIdentifier ?? null,
    utr: book.entityInformation?.taxRegistrationNumber ?? null,
  };
  const ordered = [...months.keys()].sort();
  const monthRows = ordered.map((taxMonth) => {
    const subcontractors = [...months.get(taxMonth).values()].map((entry) => ({
      name: entry.name,
      payment: pounds(entry.payment),
      materials: pounds(entry.materials),
      liableToDeduction: pounds(entry.payment - entry.materials),
      deducted: pounds(entry.deducted),
      rates: [...entry.rates].sort(),
      entryNumbers: entry.entryNumbers,
    }));
    const sum = (field) => pounds(subcontractors.reduce((total, row) => total + pence(row[field]), 0));
    return {
      taxMonth,
      taxMonthEnd: taxMonthEndDay(taxMonth),
      returnDueDay: cisReturnDueDay(taxMonth),
      paymentDueDay: payeDueDay(taxMonth),
      subcontractors,
      payment: sum("payment"),
      materials: sum("materials"),
      deducted: sum("deducted"),
    };
  });

  const statements = monthRows.flatMap((month) =>
    month.subcontractors.map((row) => ({
      contractor,
      taxMonthEnd: month.taxMonthEnd,
      dueBy: statementDueDay(month.taxMonth),
      subcontractor: row.name,
      grossPayment: row.payment,
      materials: row.materials,
      deducted: row.deducted,
      verificationNumberNeeded: row.rates.includes(HIGHER_RATE),
    })),
  );

  const total = (field) => pounds(monthRows.reduce((sum, month) => sum + pence(month[field]), 0));
  const gaps = [];
  if (monthRows.length > 0) {
    gaps.push("cost of materials (taken as nil)", "subcontractor UTR", "employer reference (accounts office reference)");
    if (statements.some((statement) => statement.verificationNumberNeeded)) gaps.push("verification number");
    if (!contractor.utr) gaps.push("contractor UTR");
  }
  return {
    months: monthRows,
    statements,
    total: { payment: total("payment"), materials: total("materials"), deducted: total("deducted") },
    gaps,
  };
}

/**
 * cisDeductedByTaxMonth with the day the book's period ends, so a reader
 * knows which months' returns fall due inside it.
 * @param {Object} book
 * @param {Array} lines
 * @returns {Object}
 */
export function cisReport(book, lines) {
  const periodEnd = book.documentInfo?.periodCoveredEnd;
  const lastDay = periodEnd === undefined ? null : isoDay(periodEnd);
  const report = cisDeductedByTaxMonth(book, lines);
  return {
    cisRegistered: book.entityInformation?.["diya-gl:cisRegistered"] === true,
    periodEnd: lastDay,
    ...report,
    months: report.months.map((month) => ({ ...month, dueInPeriod: lastDay !== null && month.returnDueDay <= lastDay })),
  };
}
