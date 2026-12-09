// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-retention.js — How long the law asks a business to keep the
// records a book holds, and a warning before a book is deleted early.
// Each record kind carries its period and its source, and whether the book
// holds it (its entries and registers) or it is kept beside the book (the
// statements, minutes and workings themselves). A book's keep-until date is
// the latest of the kinds it holds, or the later date the
// book states in diya-gl:keepUntil (an HMRC enquiry still open, a grant's
// conditions). Nothing here reads or writes a file.

export const KEEP_UNTIL_FIELD = "diya-gl:keepUntil";

const SOLE_TRADER_PRODUCTS = ["BasicSoleTrader", "SelfEmployed", "TaxiDriver"];
const PAYSLIP_PRODUCTS = ["Payslip05", "Payslip10", "Payslip20"];

const isoOf = (value) =>
  value instanceof Date ? value.toISOString().slice(0, 10) : typeof value === "string" ? value.slice(0, 10) : undefined;

// The same day `years` later; 29 February falls back to the 28th.
function addYears(iso, years) {
  const year = Number(iso.slice(0, 4)) + years;
  const monthDay = iso.slice(5);
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  return `${year}-${monthDay === "02-29" && !leap ? "02-28" : monthDay}`;
}

// The last day (5 April) of the UK tax year a day falls in.
function taxYearEnd(iso) {
  const year = Number(iso.slice(0, 4));
  return `${iso.slice(5) <= "04-05" ? year : year + 1}-04-05`;
}

// 31 January after the tax year a day falls in: the Self Assessment online
// filing deadline for that year.
function selfAssessmentDeadline(iso) {
  return `${Number(taxYearEnd(iso).slice(0, 4)) + 1}-01-31`;
}

const later = (a, b) => (a > b ? a : b);

// The period each business keeps its sales and purchase records for, which
// RR21 to RR24 follow. A VAT-registered business keeps them 6 years for VAT.
function businessRecordsRule(profile) {
  if (profile.company)
    return {
      years: 6,
      from: "the end of the accounting period",
      source: "HMRC: company records, 6 years from the end of the accounting period",
    };
  return { selfAssessment: true, source: "HMRC: Self Assessment records, 5 years after the 31 January filing deadline" };
}

function keepBusinessRecords(profile, periodEnd) {
  const rule = businessRecordsRule(profile);
  const base = rule.selfAssessment ? addYears(selfAssessmentDeadline(periodEnd), 5) : addYears(periodEnd, rule.years);
  return profile.vatRegistered ? later(base, addYears(periodEnd, 6)) : base;
}

function businessRecordsSource(profile) {
  const { source } = businessRecordsRule(profile);
  return profile.vatRegistered ? `${source}; VAT Regulations 1995 regulation 31, 6 years` : source;
}

// The record kinds the law names, each with who it applies to, whether the
// book holds it, and the day to keep it until. keepUntil null means for as
// long as the company exists.
const RECORD_KINDS = [
  {
    kind: "sales-and-purchases",
    inBook: true,
    label: "Sales and purchase records with invoices and receipts",
    applies: (profile) => profile.trading,
    keepUntil: keepBusinessRecords,
    source: businessRecordsSource,
  },
  {
    kind: "vat-account",
    inBook: true,
    label: "VAT account and digital links",
    applies: (profile) => profile.vatRegistered,
    keepUntil: (profile, periodEnd) => addYears(periodEnd, 6),
    source: () => "VAT Regulations 1995 regulation 32; Making Tax Digital for VAT: 6 years",
  },
  {
    kind: "bank-statements",
    inBook: false,
    label: "Bank, card and loan statements",
    applies: (profile) => profile.trading,
    keepUntil: keepBusinessRecords,
    source: businessRecordsSource,
  },
  {
    kind: "payroll",
    inBook: true,
    label: "Payroll records: pay, deductions, statutory sick and maternity pay",
    applies: (profile) => profile.employer,
    keepUntil: (profile, periodEnd) => addYears(taxYearEnd(periodEnd), 3),
    source: () => "Income Tax (Pay As You Earn) Regulations 2003 regulation 97: 3 years after the tax year",
  },
  {
    kind: "minimum-wage",
    inBook: false,
    label: "National Minimum Wage records",
    applies: (profile) => profile.employer,
    keepUntil: (profile, periodEnd) => addYears(periodEnd, 6),
    source: () => "National Minimum Wage Regulations 2015 regulation 59: 6 years",
  },
  {
    kind: "auto-enrolment",
    inBook: false,
    label: "Workplace pension auto-enrolment records (opt-out notices 4 years)",
    applies: (profile) => profile.employer,
    keepUntil: (profile, periodEnd) => addYears(periodEnd, 6),
    source: () => "The Pensions Regulator: 6 years, opt-out notices 4 years",
  },
  {
    kind: "cis",
    inBook: true,
    label: "Construction Industry Scheme records: verifications and deductions",
    applies: (profile) => profile.cisRegistered,
    keepUntil: (profile, periodEnd) => addYears(taxYearEnd(periodEnd), 3),
    source: () => "Income Tax (Construction Industry Scheme) Regulations 2005 regulation 51: 3 years after the tax year",
  },
  {
    kind: "statutory-registers",
    inBook: true,
    label: "Statutory registers: members, directors, people with significant control, charges",
    applies: (profile) => profile.company,
    keepUntil: () => null,
    source: () => "Companies Act 2006: for as long as the company exists",
  },
  {
    kind: "minutes",
    inBook: false,
    label: "Board and members' minutes and resolutions",
    applies: (profile) => profile.company,
    keepUntil: (profile, periodEnd) => addYears(periodEnd, 10),
    source: () => "Companies Act 2006 sections 248 and 355: 10 years",
  },
  {
    kind: "dividends",
    inBook: true,
    label: "Dividend vouchers and the reserves they came from",
    applies: (profile) => profile.company,
    keepUntil: keepBusinessRecords,
    source: businessRecordsSource,
  },
  {
    kind: "capital-allowance-assets",
    inBook: true,
    label: "Asset records for capital allowances (and for as long as the allowances are claimed)",
    applies: (profile) => profile.trading,
    keepUntil: keepBusinessRecords,
    source: businessRecordsSource,
  },
  {
    kind: "private-use-workings",
    inBook: false,
    label: "Mileage, use of home and private use workings",
    applies: (profile) => profile.trading,
    keepUntil: keepBusinessRecords,
    source: businessRecordsSource,
  },
  {
    kind: "cash-takings",
    inBook: false,
    label: "Cash takings: Z readings and till rolls",
    applies: (profile) => profile.trading,
    keepUntil: keepBusinessRecords,
    source: businessRecordsSource,
  },
  {
    kind: "import-vat",
    inBook: false,
    label: "Import VAT: C79 certificates and postponed VAT accounting statements",
    applies: (profile) => profile.vatRegistered,
    keepUntil: (profile, periodEnd) => addYears(periodEnd, 6),
    source: () => "HMRC VAT Notice 702: 6 years",
  },
];

function profileOf(book) {
  const entity = book?.entityInformation ?? {};
  const product = entity["diya-gl:product"];
  const company = product === "Company";
  return {
    company,
    trading: company || SOLE_TRADER_PRODUCTS.includes(product),
    vatRegistered: entity["diya-gl:vatRegistered"] === true,
    cisRegistered: entity["diya-gl:cisRegistered"] === true,
    employer: PAYSLIP_PRODUCTS.includes(product) || (Array.isArray(book?.employees) && book.employees.length > 0),
  };
}

/**
 * The day the law asks the business to keep the book until, and each record
 * kind behind it.
 * @param {Object} book - parsed book.toml
 * @returns {{periodEnd: string, keepUntil: string, lawKeepUntil: string, stated?: {date: string, reason: string}, whileCompanyExists: boolean, kinds: Array<{kind: string, label: string, inBook: boolean, keepUntil: string|null, source: string}>}}
 */
export function retention(book) {
  const periodEnd = isoOf(book?.documentInfo?.periodCoveredEnd);
  if (!periodEnd) throw new Error("retention needs the book's documentInfo.periodCoveredEnd");
  const profile = profileOf(book);
  const kinds = RECORD_KINDS.filter((kind) => kind.applies(profile)).map((kind) => ({
    kind: kind.kind,
    label: kind.label,
    inBook: kind.inBook,
    keepUntil: kind.keepUntil(profile, periodEnd),
    source: kind.source(profile),
  }));
  const lawKeepUntil = kinds.reduce((latest, kind) => (kind.inBook && kind.keepUntil ? later(latest, kind.keepUntil) : latest), periodEnd);
  const statedField = book?.[KEEP_UNTIL_FIELD];
  const stated = statedField ? { date: isoOf(statedField.date), reason: statedField.reason } : undefined;
  return {
    periodEnd,
    keepUntil: stated ? later(lawKeepUntil, stated.date) : lawKeepUntil,
    lawKeepUntil,
    ...(stated && { stated }),
    whileCompanyExists: kinds.some((kind) => kind.inBook && kind.keepUntil === null),
    kinds,
  };
}

const LONG_DATE = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const longDate = (iso) => LONG_DATE.format(new Date(`${iso}T00:00:00Z`));

/**
 * What to tell the person before they delete a book: null when nothing the
 * law asks them to keep would go with it.
 * @param {Object} book - parsed book.toml
 * @param {{today: string}} options - the day of the deletion (ISO 8601)
 * @returns {{early: boolean, keepUntil: string, message: string}|null}
 */
export function deletionWarning(book, { today } = {}) {
  if (!today) throw new Error("deletionWarning needs today's date");
  const kept = retention(book);
  const registers =
    "The registers of members, directors and charges in this book are kept for as long as the company exists (Companies Act 2006), so keep a copy of them.";
  if (today <= kept.keepUntil) {
    const longest =
      kept.stated && kept.stated.date > kept.lawKeepUntil
        ? kept.stated.reason
        : kept.kinds.find((kind) => kind.inBook && kind.keepUntil === kept.keepUntil)?.source;
    const message = `Keep this book until ${longDate(kept.keepUntil)} (${longest}). Deleting it now deletes records you must keep.`;
    return { early: true, keepUntil: kept.keepUntil, message: kept.whileCompanyExists ? `${message} ${registers}` : message };
  }
  if (kept.whileCompanyExists) return { early: false, keepUntil: kept.keepUntil, message: registers };
  return null;
}
