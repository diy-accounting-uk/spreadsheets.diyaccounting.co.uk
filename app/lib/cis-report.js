// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// cis-report.js — the Construction Industry Scheme deductions a contractor's
// book makes from its subcontractors, tax month by tax month: the figures of
// the monthly return (CIS300) and of the payment and deduction statement each
// subcontractor is given.
//
// A purchase line carrying diya-gl:cisDeduction or diya-gl:cisRate is a
// payment to a subcontractor, named by its detailComment. The return reports, for each
// subcontractor paid in the tax month, the total payment excluding VAT, the
// cost of materials in it and the tax deducted (Income Tax (Construction
// Industry Scheme) Regulations 2005, SI 2005/2045, reg 4). The return is due
// by the 19th of the month the tax month ends in, and a statement goes to
// each subcontractor paid under deduction within 14 days of the tax month's
// end (reg 4(7)). The deductions are paid to HMRC with PAYE, by the 22nd
// when paid electronically.
//
// The deduction is the subcontractor's rate (diya-gl:cisRate: 20% registered
// for payment under deduction, 30% unregistered or unverified, nil when
// registered for gross payment) on the labour part of the payment: the
// payment less VAT and less the cost of materials (diya-gl:cisMaterials)
// (Finance Act 2004 s61; HMRC CIS340: deductions are made only from the part
// of the payment that does not represent the cost of materials). A line that
// states no deduction has it worked out; a line that states one is checked
// against it.
//
// The contractor makes the deduction when it pays the subcontractor, and
// reports it for the tax month the payment is made in (HMRC CIS340). The
// payment is the bank line that settles the purchase by a confirmed match
// (diya-gl:settlesEntry), dated by that bank line. A purchase no confirmed
// match settles is on no return yet and is listed as unpaid. A part payment
// carries its share of the purchase's figures, the share being the cash paid
// over the cash the subcontractor is due (the amount less the deduction); the
// payment that completes it carries what is left, and the rest stays unpaid.
// A credit note is not paid, so it goes in the tax month of its own date.
//
// The book records no subcontractor UTR, no verification number and no
// employer reference, so the report names each as a gap, and takes a line's
// materials as nil when the line states none.

import { signedAmount } from "./scenario-extractor.js";
import { isPosted } from "./posting-status.js";
import { taxMonthOf, payeDueDay } from "./paye-report.js";
import { MATCH_FIELD, isCreditNote } from "./diya-gl-match.js";

const RETURN_DUE_DAY = 19;
const STATEMENT_DAYS_AFTER_TAX_MONTH = 14;
const HIGHER_RATE = 0.3;
const CIS_RATES = [0, 0.2, HIGHER_RATE];
const DEDUCTION_FIELD = "diya-gl:cisDeduction";
const RATE_FIELD = "diya-gl:cisRate";
const MATERIALS_FIELD = "diya-gl:cisMaterials";
const VAT_INCLUSIVE_CODES = new Set(["S", "R"]);

const pence = (pounds) => Math.round(pounds * 100);
const pounds = (amount) => amount / 100;
const money = (amount) => `£${(amount / 100).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const percent = (rate) => `${Math.round(rate * 100)}%`;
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

const isSubcontractorPayment = (line) =>
  line.sourceJournalID === "purchases" && (line[DEDUCTION_FIELD] !== undefined || line[RATE_FIELD] !== undefined);

/**
 * One subcontractor payment's figures in pence, signed (a credit note is
 * negative): the payment excluding VAT, the materials in it, the deduction
 * the line states or, when it states none, the deduction its rate gives on
 * the labour part, and what is wrong with the line.
 * @param {Object} line
 * @returns {{payment: number, materials: number, deducted: number, rate?: number, materialsStated: boolean, warnings: string[]}}
 */
export function subcontractorPaymentFigures(line) {
  const sign = signedAmount(line) < 0 ? -1 : 1;
  const payment = pence(paymentExcludingVat(line));
  const materials = sign * pence(line[MATERIALS_FIELD] ?? 0);
  const labour = payment - materials;
  const rate = line[RATE_FIELD];
  const worked = rate === undefined ? undefined : Math.round(labour * rate);
  const stated = line[DEDUCTION_FIELD] === undefined ? undefined : sign * pence(line[DEDUCTION_FIELD]);
  const warnings = [];
  const who = `${line.entryNumber} (${line.detailComment || "no name"})`;
  if (rate !== undefined && !CIS_RATES.includes(rate))
    warnings.push(
      `${who}: ${percent(rate)} is not a CIS rate; the rates are 20% registered, 30% unregistered or unverified, nil for gross payment`,
    );
  if (Math.abs(materials) > Math.abs(payment))
    warnings.push(`${who}: the materials, ${money(materials)}, are more than the payment excluding VAT, ${money(payment)}`);
  if (rate === undefined) warnings.push(`${who}: the line states no diya-gl:cisRate, so its deduction is not checked`);
  else if (stated !== undefined && stated !== worked) {
    const onWhole = materials !== 0 && stated === Math.round(payment * rate);
    warnings.push(
      onWhole
        ? `${who}: the deduction, ${money(stated)}, is ${percent(rate)} of the whole payment excluding VAT, ${money(payment)}, materials included; ${percent(rate)} of the labour part, ${money(labour)}, is ${money(worked)}`
        : `${who}: the deduction, ${money(stated)}, is not ${percent(rate)} of the labour part, ${money(labour)} (the payment excluding VAT, ${money(payment)}, less materials, ${money(materials)}); it is ${money(worked)}`,
    );
  }
  return {
    payment,
    materials,
    deducted: stated ?? worked ?? 0,
    ...(rate !== undefined && { rate }),
    materialsStated: line[MATERIALS_FIELD] !== undefined,
    warnings,
  };
}

// The bank payments that settle each purchase line by a confirmed match,
// keyed by the purchase's entryNumber, oldest first.
function paymentsByEntry(lines) {
  const payments = new Map();
  for (const line of lines.filter(isPosted)) {
    const match = line[MATCH_FIELD];
    if (line.sourceJournalID !== "bank" || match?.state !== "confirmed") continue;
    for (const entry of match.entries) {
      const payment = { paidOn: isoDay(line.postingDate), paidBy: line.entryNumber, cash: pence(entry.amount) };
      payments.set(entry.entryNumber, [...(payments.get(entry.entryNumber) ?? []), payment]);
    }
  }
  for (const list of payments.values()) list.sort((a, b) => a.paidOn.localeCompare(b.paidOn) || a.paidBy.localeCompare(b.paidBy));
  return payments;
}

const FIGURES = ["payment", "materials", "deducted"];

/**
 * A subcontractor invoice split by the bank payments that settle it: each
 * payment's share of the invoice's figures, dated by the payment, and what
 * is still unpaid. Figures are in pence.
 * @param {Object} line - the purchase line
 * @param {{payment: number, materials: number, deducted: number}} figures
 * @param {Array<{paidOn: string, paidBy: string, cash: number}>} payments
 * @returns {{slices: Array<{paidOn: string, paidBy: string, payment: number, materials: number, deducted: number}>, due: number, paid: number, deductedLeft: number}}
 */
function paidSlices(line, figures, payments) {
  const due = pence(line.amount) - figures.deducted;
  const taken = { payment: 0, materials: 0, deducted: 0 };
  const slices = [];
  let paid = 0;
  for (const { paidOn, paidBy, cash } of payments) {
    if (paid >= due) break;
    paid += Math.min(cash, due - paid);
    const slice = { paidOn, paidBy };
    for (const field of FIGURES) {
      const upToHere = paid === due ? figures[field] : Math.round((figures[field] * paid) / due);
      slice[field] = upToHere - taken[field];
      taken[field] = upToHere;
    }
    slices.push(slice);
  }
  return { slices, due, paid, deductedLeft: figures.deducted - taken.deducted };
}

/**
 * The CIS deductions the book's purchase lines make, by tax month and by
 * subcontractor, with the statement each subcontractor is due. Figures are
 * in pounds.
 * @param {Object} book
 * @param {Array} lines
 * @returns {{months: Array, statements: Array, total: Object, gaps: Array<string>, warnings: Array<string>, unpaid: Array}}
 */
export function cisDeductedByTaxMonth(book, lines) {
  const months = new Map();
  const warnings = [];
  const unpaid = [];
  const payments = paymentsByEntry(lines);
  let materialsMissing = false;
  const addToMonth = (line, figures, slice) => {
    const taxMonth = taxMonthOf(slice.paidOn);
    if (!months.has(taxMonth)) months.set(taxMonth, new Map());
    const subcontractors = months.get(taxMonth);
    const name = line.detailComment || line.entryNumber;
    const entry = subcontractors.get(name) ?? {
      name,
      payment: 0,
      materials: 0,
      deducted: 0,
      rates: new Set(),
      entryNumbers: [],
      paidBy: [],
    };
    for (const field of FIGURES) entry[field] += slice[field];
    if (figures.rate !== undefined) entry.rates.add(figures.rate);
    if (!entry.entryNumbers.includes(line.entryNumber)) entry.entryNumbers.push(line.entryNumber);
    if (slice.paidBy && !entry.paidBy.includes(slice.paidBy)) entry.paidBy.push(slice.paidBy);
    subcontractors.set(name, entry);
  };
  for (const line of lines.filter(isPosted)) {
    if (!isSubcontractorPayment(line)) continue;
    const figures = subcontractorPaymentFigures(line);
    warnings.push(...figures.warnings);
    if (!figures.materialsStated) materialsMissing = true;
    if (isCreditNote(line)) {
      addToMonth(line, figures, { paidOn: isoDay(line.postingDate), ...figures });
      continue;
    }
    const { slices, due, paid, deductedLeft } = paidSlices(line, figures, payments.get(line.entryNumber) ?? []);
    for (const slice of slices) addToMonth(line, figures, slice);
    if (paid < due) {
      unpaid.push({
        entryNumber: line.entryNumber,
        name: line.detailComment || line.entryNumber,
        invoiceDate: isoDay(line.postingDate),
        due: pounds(due),
        paid: pounds(paid),
        open: pounds(due - paid),
        deductionToMake: pounds(deductedLeft),
      });
    }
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
      paidBy: entry.paidBy,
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
    if (materialsMissing) gaps.push("cost of materials (taken as nil where a line states none)");
    gaps.push("subcontractor UTR", "employer reference (accounts office reference)");
    if (statements.some((statement) => statement.verificationNumberNeeded)) gaps.push("verification number");
    if (!contractor.utr) gaps.push("contractor UTR");
  }
  return {
    months: monthRows,
    statements,
    total: { payment: total("payment"), materials: total("materials"), deducted: total("deducted") },
    gaps,
    warnings,
    unpaid,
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
