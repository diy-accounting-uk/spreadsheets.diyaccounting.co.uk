// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// book-checks/payroll.js -- the warnings over a book's pay runs and
// Employer Payment Summaries: a payslip balances, its statutory pay sits
// inside its gross pay, it names the tax period its payment date falls in,
// its year-to-date figures as filed agree with the tax year's payslips, its
// employee's register entry holds what the payslip needs, and each Employer
// Payment Summary's figures follow from the book.
//
// Pure functions only, no Node built-ins and no DOM. Every product runs them;
// a book with no payroll passes each one.

import { isPosted } from "../posting-status.js";

const PAYROLL = "payroll";
const PERCENT_RECLAIMED = 0.92;
const PERCENT_COMPENSATION = 0.09;

// Every deduction that comes off gross pay before net pay.
const DEDUCTIONS = ["incomeTax", "employeeNI", "studentLoan", "postgraduateLoan", "pensionEmployee", "otherDeductions"];

const STATUTORY_PAY = [
  "statutorySickPay",
  "statutoryMaternityPay",
  "statutoryPaternityPay",
  "statutorySharedParentalPay",
  "statutoryAdoptionPay",
  "statutoryParentalBereavementPay",
  "statutoryNeonatalCarePay",
];

// The pay-run fields a payslip carries only when it is run through RTI, each
// of which a Full Payment Submission reports in a tax period.
const RTI_PAY_RUN_FIELDS = [
  "earningsPeriods",
  "taxCode",
  "taxCodeBasis",
  "niCategory",
  "studentLoan",
  "postgraduateLoan",
  "pensionEmployee",
  "pensionEmployer",
  "salarySacrifice",
  ...STATUTORY_PAY,
  "payrolledBenefits",
  "class1ANI",
  "otherDeductions",
  "yearToDate",
];

// The year-to-date figures summed straight from the payslips' own fields.
const SUMMED_TO_DATE = [
  "incomeTax",
  "employeeNI",
  "employerNI",
  "studentLoan",
  "postgraduateLoan",
  "payrolledBenefits",
  ...STATUTORY_PAY.filter((field) => field !== "statutorySickPay"),
];

// An Employer Payment Summary's statutory pay kinds, by the payslip field
// that pays each.
const RECLAIMED_KINDS = {
  smp: "statutoryMaternityPay",
  spp: "statutoryPaternityPay",
  shpp: "statutorySharedParentalPay",
  sap: "statutoryAdoptionPay",
  spbp: "statutoryParentalBereavementPay",
  sncp: "statutoryNeonatalCarePay",
};

const WEEKLY_FREQUENCIES = ["weekly", "fortnightly", "four-weekly"];

const pence = (pounds) => Math.round((pounds || 0) * 100);
const pounds = (amount) => amount / 100;
const field = (line, name) => line[`diya-gl:${name}`];
const figure = (line, name) => pence(field(line, name));

function isoDay(value) {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value ?? "").slice(0, 10);
}

/**
 * The tax year, tax month and tax week a day falls in. Tax month 1 and tax
 * week 1 both start on 6 April; tax month n runs from the 6th to the 5th.
 * @param {string} day - YYYY-MM-DD
 * @returns {{taxYear: string, taxMonth: number, taxWeek: number}}
 */
export function taxPeriodOf(day) {
  const iso = isoDay(day);
  const [year, month, date] = iso.split("-").map(Number);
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

// The last day of a tax month: tax month 1 of 2026-27 ends on 5 May 2026.
function taxMonthLastDay(taxYear, taxMonth) {
  const year = Number(String(taxYear).slice(0, 4));
  return new Date(Date.UTC(year, 3 + taxMonth, 5)).toISOString().slice(0, 10);
}

function taxYearFirstDay(taxYear) {
  return `${String(taxYear).slice(0, 4)}-04-06`;
}

function employeeOf(book, line) {
  const employees = (book && book.employees) || [];
  return (
    employees.find((entry) => entry.employeeID !== undefined && entry.employeeID === field(line, "employeeID")) ||
    employees.find((entry) => entry.name === line.detailComment)
  );
}

function byDateThenEntry(a, b) {
  const da = isoDay(a.postingDate);
  const db = isoDay(b.postingDate);
  if (da !== db) return da < db ? -1 : 1;
  const ka = a.entryNumber || "";
  const kb = b.entryNumber || "";
  return ka < kb ? -1 : ka > kb ? 1 : 0;
}

function payrollLinesOf(ctx) {
  return ctx.lines.filter((line) => line.sourceJournalID === PAYROLL && isPosted(line)).sort(byDateThenEntry);
}

function lineOffender(line, reason) {
  return {
    entryNumber: line.entryNumber,
    postingDate: isoDay(line.postingDate),
    employeeID: field(line, "employeeID"),
    detail: line.detailComment || "",
    reason,
  };
}

function result(id, label, offenders, consequence) {
  const warn = offenders.length > 0;
  return {
    id,
    tier: "warning",
    label,
    result: warn ? "warn" : "pass",
    actual: offenders.length,
    consequence: warn
      ? offenders.map((offender) => (offender.entryNumber ? `${offender.entryNumber}: ` : "") + offender.reason).join(" ") +
        " " +
        consequence
      : null,
    offenders,
  };
}

// The tax year to date an employee's register entry brings into the book for
// the given tax year, or nothing when it is for another year.
function registerToDate(employee, taxYear) {
  const toDate = employee && employee.taxYearToDate;
  return toDate && toDate.taxYear === taxYear ? toDate : {};
}

// ================================ the warnings ================================

function lineBalancesWarning(ctx) {
  const offenders = [];
  for (const line of payrollLinesOf(ctx)) {
    if (field(line, "netPay") === undefined) continue;
    const gross = pence(field(line, "grossPay") ?? line.amount);
    const accounted = figure(line, "netPay") + DEDUCTIONS.reduce((total, name) => total + figure(line, name), 0);
    if (gross !== accounted) {
      offenders.push(
        lineOffender(line, `Gross pay ${pounds(gross).toFixed(2)} is not net pay plus every deduction, ${pounds(accounted).toFixed(2)}.`),
      );
    }
  }
  return result(
    "book-payroll-line-balances",
    "Every payslip's gross pay is its net pay plus every deduction",
    offenders,
    "Gross pay must equal net pay plus income tax, employee NI, both loans, the employee's pension and other deductions, to the penny.",
  );
}

function statutoryWithinGrossWarning(ctx) {
  const offenders = [];
  for (const line of payrollLinesOf(ctx)) {
    const statutory = STATUTORY_PAY.reduce((total, name) => total + figure(line, name), 0);
    const gross = pence(field(line, "grossPay") ?? line.amount);
    if (statutory > gross) {
      offenders.push(
        lineOffender(line, `Statutory pay ${pounds(statutory).toFixed(2)} is more than gross pay ${pounds(gross).toFixed(2)}.`),
      );
    }
  }
  return result(
    "book-payroll-statutory-within-gross",
    "Every payslip's statutory pay sits inside its gross pay",
    offenders,
    "Statutory pay is part of gross pay, so it cannot be more than it.",
  );
}

function taxPeriodWarning(ctx) {
  const offenders = [];
  for (const line of payrollLinesOf(ctx)) {
    const month = field(line, "taxMonth");
    const week = field(line, "taxWeek");
    if (month === undefined && week === undefined) {
      const carried = RTI_PAY_RUN_FIELDS.filter((name) => field(line, name) !== undefined);
      if (carried.length > 0) {
        offenders.push(lineOffender(line, `The payslip carries ${carried.join(", ")} and names no tax month or tax week.`));
      }
      continue;
    }
    const period = taxPeriodOf(line.postingDate);
    const employee = employeeOf(ctx.book, line);
    const frequency = employee && employee.payFrequency;
    if (frequency !== undefined) {
      const weekly = WEEKLY_FREQUENCIES.includes(frequency);
      if (weekly && month !== undefined) {
        offenders.push(lineOffender(line, `The employee is paid ${frequency}, so the payslip names a tax week, not a tax month.`));
        continue;
      }
      if (!weekly && week !== undefined) {
        offenders.push(lineOffender(line, `The employee is paid ${frequency}, so the payslip names a tax month, not a tax week.`));
        continue;
      }
    }
    if (month !== undefined && month !== period.taxMonth) {
      offenders.push(lineOffender(line, `Paid on ${isoDay(line.postingDate)}, in tax month ${period.taxMonth}, not ${month}.`));
    } else if (week !== undefined && week !== period.taxWeek) {
      offenders.push(lineOffender(line, `Paid on ${isoDay(line.postingDate)}, in tax week ${period.taxWeek}, not ${week}.`));
    }
  }
  return result(
    "book-payroll-tax-period",
    "Every payslip run through RTI names the tax period its payment date falls in",
    offenders,
    "A Full Payment Submission reports each payment in the tax month or tax week of its payment date, the one the employee's pay frequency uses.",
  );
}

// The year-to-date figure the book derives for one filed field, in pence, or
// undefined when the book holds too little to derive it. Taxable pay is gross
// pay less the employee's pension under a net pay arrangement, plus payrolled
// benefits; a pension contribution counts as net pay or not by the register's
// pension basis.
function derivedToDate(name, employee, base, lines) {
  const basis = employee && employee.pension && employee.pension.basis;
  const pension = lines.reduce((total, line) => total + figure(line, "pensionEmployee"), 0);
  const sum = (lineField) => lines.reduce((total, line) => total + figure(line, lineField), 0);
  const opening = pence(base[name]);
  if (SUMMED_TO_DATE.includes(name)) return opening + sum(name);
  if (name === "pensionNetPay" || name === "pensionNotNetPay") {
    if (pension > 0 && basis === undefined) return undefined;
    const counts = (name === "pensionNetPay") === (basis === "net-pay");
    return opening + (counts ? pension : 0);
  }
  if (name === "taxablePay") {
    if (pension > 0 && basis === undefined) return undefined;
    const gross = lines.reduce((total, line) => total + pence(field(line, "grossPay") ?? line.amount), 0);
    return opening + gross - (basis === "net-pay" ? pension : 0) + sum("payrolledBenefits");
  }
  return undefined;
}

function yearToDateAgreesWarning(ctx) {
  const offenders = [];
  const payroll = payrollLinesOf(ctx);
  payroll.forEach((line, index) => {
    const filed = field(line, "yearToDate");
    if (filed === undefined) return;
    const employee = employeeOf(ctx.book, line);
    const { taxYear } = taxPeriodOf(line.postingDate);
    const sameEmployee = (other) =>
      employee ? employeeOf(ctx.book, other) === employee : field(other, "employeeID") === field(line, "employeeID");
    const toDate = payroll.slice(0, index + 1).filter((other) => taxPeriodOf(other.postingDate).taxYear === taxYear && sameEmployee(other));
    const base = registerToDate(employee, taxYear);
    const differing = [];
    for (const [name, value] of Object.entries(filed)) {
      const derived = derivedToDate(name, employee, base, toDate);
      if (derived !== undefined && derived !== pence(value))
        differing.push(`${name} ${value.toFixed(2)} against ${pounds(derived).toFixed(2)}`);
    }
    if (differing.length > 0) {
      offenders.push(lineOffender(line, `The year to date as filed differs from the tax year's payslips: ${differing.join(", ")}.`));
    }
  });
  return result(
    "book-payroll-year-to-date-agrees",
    "Every payslip's year to date as filed agrees with the tax year's payslips",
    offenders,
    "Each year-to-date figure a Full Payment Submission files is the register's tax year to date plus the employee's payslips of the tax year up to and including that one.",
  );
}

function registerCompleteWarning(ctx) {
  const offenders = [];
  for (const line of payrollLinesOf(ctx)) {
    const employee = employeeOf(ctx.book, line);
    if (!employee) continue;
    const gaps = [];
    if (figure(line, "studentLoan") > 0 && employee.studentLoanPlan === undefined) gaps.push("a student loan with no studentLoanPlan");
    if (figure(line, "postgraduateLoan") > 0 && employee.postgraduateLoan !== true)
      gaps.push("a postgraduate loan with no postgraduateLoan");
    if ((figure(line, "pensionEmployee") > 0 || figure(line, "pensionEmployer") > 0) && employee.pension === undefined) {
      gaps.push("a pension contribution with no pension");
    }
    const throughRti = field(line, "taxMonth") !== undefined || field(line, "taxWeek") !== undefined;
    if (throughRti && employee.isDirector === true && employee.directorNIMethod === undefined) {
      gaps.push("a director paid through RTI with no directorNIMethod");
    }
    if (employee.leavingDate !== undefined && isoDay(line.postingDate) > isoDay(employee.leavingDate)) {
      gaps.push(`a payment after the leavingDate ${isoDay(employee.leavingDate)}`);
    }
    if (gaps.length > 0) offenders.push(lineOffender(line, `${employee.name}'s payslip has ${gaps.join(", ")}.`));
  }
  return result(
    "book-payroll-register-complete",
    "Every payslip's employee has the register fields the payslip needs",
    offenders,
    "A Full Payment Submission reports the student loan plan, postgraduate loan, pension and director's NI method from the employees register, and no payment after the employee leaves.",
  );
}

// The Employment Allowance a tax year's summaries set against employer NI,
// in pence: what was used before the book opened, then each tax month's
// employer NI from the claim on until the allowance is spent, as the posting
// rules set it against PAYE.
function employmentAllowanceUsed(ordered, claim, allowance, payroll) {
  const broughtForward = pence(ordered[0].employmentAllowanceUsedBroughtForward);
  let remaining = allowance - broughtForward;
  let used = broughtForward;
  const byMonth = new Map();
  for (const line of payroll) {
    const period = taxPeriodOf(line.postingDate);
    if (period.taxYear !== claim.taxYear) continue;
    byMonth.set(period.taxMonth, (byMonth.get(period.taxMonth) || 0) + figure(line, "employerNI"));
  }
  for (let taxMonth = claim.taxMonth; taxMonth <= 12 && remaining > 0; taxMonth++) {
    const set = Math.min(byMonth.get(taxMonth) || 0, remaining);
    remaining -= set;
    used += set;
  }
  return used;
}

function epsMatchesWarning(ctx) {
  const book = ctx.book || {};
  const summaries = book.employerPaymentSummaries || [];
  const employees = book.employees || [];
  const payroll = payrollLinesOf(ctx);
  const periodStart = ctx.period.start;
  const periodEnd = ctx.period.end;
  const offenders = [];
  const offend = (summary, reason) => offenders.push({ taxYear: summary.taxYear, taxMonth: summary.taxMonth, reason });

  const byTaxYear = new Map();
  for (const summary of summaries) byTaxYear.set(summary.taxYear, [...(byTaxYear.get(summary.taxYear) || []), summary]);

  for (const [taxYear, yearSummaries] of byTaxYear) {
    const ordered = [...yearSummaries].sort((a, b) => a.taxMonth - b.taxMonth);
    const yearPayroll = payroll.filter((line) => taxPeriodOf(line.postingDate).taxYear === taxYear);

    for (const summary of ordered) {
      // A summary's figures are year to date: the book derives them only
      // when its payslips run to the end of the summary's tax month.
      const lastDay = taxMonthLastDay(taxYear, summary.taxMonth);
      if (lastDay > periodEnd || lastDay < periodStart) continue;
      const toMonth = yearPayroll.filter((line) => taxPeriodOf(line.postingDate).taxMonth <= summary.taxMonth);

      for (const [kind, payField] of Object.entries(RECLAIMED_KINDS)) {
        const claimed = (summary.statutoryPayRecovered || {})[kind];
        if (claimed === undefined) continue;
        const paid =
          employees.reduce((total, employee) => total + pence(registerToDate(employee, taxYear)[payField]), 0) +
          toMonth.reduce((total, line) => total + figure(line, payField), 0);
        const relief = summary.smallEmployersRelief === true;
        const expectedReclaimed = relief ? paid : Math.round(paid * PERCENT_RECLAIMED);
        const expectedCompensation = relief ? Math.round(paid * PERCENT_COMPENSATION) : 0;
        if (pence(claimed.reclaimed) !== expectedReclaimed) {
          offend(
            summary,
            `${kind} reclaimed ${pounds(pence(claimed.reclaimed)).toFixed(2)} is not ${relief ? "100%" : "92%"} of the ${pounds(paid).toFixed(2)} paid to date, ${pounds(expectedReclaimed).toFixed(2)}.`,
          );
        }
        if (pence(claimed.compensation) !== expectedCompensation) {
          offend(
            summary,
            `${kind} compensation ${pounds(pence(claimed.compensation)).toFixed(2)} is not ${relief ? "9% of the " + pounds(paid).toFixed(2) + " paid to date" : "nil without Small Employers' Relief"}, ${pounds(expectedCompensation).toFixed(2)}.`,
          );
        }
      }

      if (summary.cisDeductionsSuffered !== undefined && taxYearFirstDay(taxYear) >= periodStart) {
        const withheld = ctx.lines
          .filter((line) => line.sourceJournalID === "sales" && isPosted(line))
          .filter((line) => {
            const period = taxPeriodOf(line.postingDate);
            return period.taxYear === taxYear && period.taxMonth <= summary.taxMonth;
          })
          .reduce((total, line) => total + figure(line, "cisDeduction"), 0);
        if (pence(summary.cisDeductionsSuffered) > withheld) {
          offend(
            summary,
            `CIS deductions suffered ${summary.cisDeductionsSuffered.toFixed(2)} is more than the ${pounds(withheld).toFixed(2)} withheld on the tax year's sales to date.`,
          );
        }
      }
    }

    const claim = ordered.find((summary) => summary.employmentAllowance === true);
    if (!claim) continue;
    const allowance = book.tax && book.tax.nationalInsurance && book.tax.nationalInsurance.employmentAllowance;
    if (typeof allowance !== "number") {
      offend(claim, "The summary claims the Employment Allowance and the book states no tax.nationalInsurance.employmentAllowance.");
      continue;
    }
    const used = employmentAllowanceUsed(ordered, claim, pence(allowance), payroll);
    const employerNI =
      employees.reduce((total, employee) => total + pence(registerToDate(employee, taxYear).employerNI), 0) +
      yearPayroll.reduce((total, line) => total + figure(line, "employerNI"), 0);
    if (used > pence(allowance)) {
      offend(claim, `The Employment Allowance used, ${pounds(used).toFixed(2)}, is more than the allowance of ${allowance.toFixed(2)}.`);
    }
    if (used > employerNI) {
      offend(
        claim,
        `The Employment Allowance used, ${pounds(used).toFixed(2)}, is more than the year's employer NI of ${pounds(employerNI).toFixed(2)}.`,
      );
    }
    const withEmployerNI = new Set();
    for (const employee of employees) if (pence(registerToDate(employee, taxYear).employerNI) > 0) withEmployerNI.add(employee);
    for (const line of yearPayroll) {
      if (figure(line, "employerNI") > 0) withEmployerNI.add(employeeOf(book, line) || field(line, "employeeID"));
    }
    const [only] = withEmployerNI;
    if (withEmployerNI.size === 1 && typeof only === "object" && only.isDirector === true) {
      offend(claim, `The Employment Allowance is claimed while ${only.name}, a director, is the only employee paid with employer NI.`);
    }
  }
  return result(
    "book-payroll-eps-matches",
    "Every Employer Payment Summary's figures follow from the book",
    offenders.map((offender) => ({ ...offender, reason: `Tax month ${offender.taxMonth} of ${offender.taxYear}: ${offender.reason}` })),
    "An Employer Payment Summary reclaims 92% of statutory pay paid (100% and 9% compensation under Small Employers' Relief), uses no more Employment Allowance than the allowance or the year's employer NI, and claims no more CIS suffered than the sales withheld.",
  );
}

/** The six payroll warnings over one book. */
export function payrollWarnings(ctx) {
  return [
    lineBalancesWarning(ctx),
    statutoryWithinGrossWarning(ctx),
    taxPeriodWarning(ctx),
    yearToDateAgreesWarning(ctx),
    registerCompleteWarning(ctx),
    epsMatchesWarning(ctx),
  ];
}
