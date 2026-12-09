// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// p11d-report.js — the P11D figures for each employee's benefits in kind and
// the P11D(b) Class 1A figures, from the benefits the book's employees
// register holds (employees[].benefitsInKind).
//
// A benefit's cash equivalent is the figure its section's rules give where
// the book states one (a car's list price times its percentage, say), or
// else its cost to the employer less what the employee made good. The
// P11D(b) totals the cash equivalents liable to Class 1A and charges them at
// the Class 1A rate, which is the secondary Class 1 percentage (Social
// Security Contributions and Benefits Act 1992, s.10). The P11D and P11D(b)
// are due by 6 July after the tax year, and the Class 1A by 22 July when paid
// electronically.
//
// From 6 April 2027 benefits in kind are reported and taxed through payroll,
// so 2026-27 is the last tax year a P11D is filed for.

const LAST_P11D_TAX_YEAR = "2026-27";
const P11D_DUE = { month: 7, day: 6 };
const CLASS_1A_DUE = { month: 7, day: 22 };

// The P11D's sections, with whether a benefit in each is liable to Class 1A
// unless the book says otherwise for that benefit: payments made on the
// employee's behalf, vouchers and credit cards, mileage allowance payments
// and expenses payments go through Class 1 or nowhere instead.
export const P11D_SECTIONS = {
  A: { title: "Assets transferred", class1A: true },
  B: { title: "Payments made on behalf of employee", class1A: false },
  C: { title: "Vouchers and credit cards", class1A: false },
  D: { title: "Living accommodation", class1A: true },
  E: { title: "Mileage allowance and passenger payments", class1A: false },
  F: { title: "Cars and car fuel", class1A: true },
  G: { title: "Vans and van fuel", class1A: true },
  H: { title: "Interest-free and low interest loans", class1A: true },
  I: { title: "Private medical treatment or insurance", class1A: true },
  J: { title: "Qualifying relocation expenses payments and benefits", class1A: true },
  K: { title: "Services supplied", class1A: true },
  L: { title: "Assets placed at the employee's disposal", class1A: true },
  M: { title: "Other items", class1A: true },
  N: { title: "Expenses payments made to, or on behalf of, the employee", class1A: false },
};

const pence = (pounds) => Math.round(pounds * 100);
const pounds = (amount) => amount / 100;
const isoDay = (value) => (value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10));

/**
 * The tax year a day falls in, as "2026-27" for 6 April 2026 to 5 April 2027.
 * @param {string|Date} day
 * @returns {string}
 */
export function taxYearOf(day) {
  const [year, month, date] = isoDay(day).split("-").map(Number);
  const starts = month > 4 || (month === 4 && date >= 6) ? year : year - 1;
  return `${starts}-${String((starts + 1) % 100).padStart(2, "0")}`;
}

function dayAfterTaxYear(taxYear, { month, day }) {
  const ends = Number(taxYear.slice(0, 4)) + 1;
  return new Date(Date.UTC(ends, month - 1, day)).toISOString().slice(0, 10);
}

function cashEquivalentOf(benefit) {
  if (benefit.cashEquivalent !== undefined) return pence(benefit.cashEquivalent);
  return Math.max(0, pence(benefit.cost || 0) - pence(benefit.amountMadeGood || 0));
}

/**
 * The P11D figures for one tax year: each employee's benefits by section, and
 * the P11D(b) Class 1A totals. Figures are in pounds.
 * @param {Object} book
 * @param {{taxYear?: string}} [options] - the tax year, by default the one the
 *   book's period ends in
 * @returns {Object}
 */
export function p11dReport(book, { taxYear } = {}) {
  const periodEnd = book.documentInfo?.periodCoveredEnd;
  const year = taxYear ?? (periodEnd === undefined ? LAST_P11D_TAX_YEAR : taxYearOf(periodEnd));
  if (!/^[0-9]{4}-[0-9]{2}$/.test(year)) throw new Error(`The tax year "${year}" is not of the form 2026-27`);
  if (year > LAST_P11D_TAX_YEAR) {
    return {
      taxYear: year,
      reportedThroughPayroll: true,
      message: `Benefits in kind for ${year} are reported and taxed through payroll; ${LAST_P11D_TAX_YEAR} is the last tax year a P11D is filed for.`,
      employees: [],
      p11db: null,
      gaps: [],
    };
  }

  const class1ARate = book.tax?.nationalInsurance?.class1EmployerRate;
  const employees = [];
  for (const employee of book.employees || []) {
    const benefits = (employee.benefitsInKind || []).filter((benefit) => benefit.taxYear === year);
    if (benefits.length === 0) continue;
    const sections = new Map();
    for (const benefit of benefits) {
      const section = P11D_SECTIONS[benefit.section];
      if (!section)
        throw new Error(
          `Employee ${employee.employeeID} has a benefit in P11D section "${benefit.section}", which the P11D has no section for`,
        );
      if (!sections.has(benefit.section)) sections.set(benefit.section, { section: benefit.section, title: section.title, items: [] });
      const class1A = benefit.class1A ?? section.class1A;
      sections.get(benefit.section).items.push({
        description: benefit.description,
        cost: benefit.cost ?? null,
        amountMadeGood: benefit.amountMadeGood ?? 0,
        cashEquivalent: pounds(cashEquivalentOf(benefit)),
        class1A,
      });
    }
    const ordered = [...sections.values()].sort((a, b) => (a.section < b.section ? -1 : 1));
    const sum = (items) => items.reduce((total, item) => total + pence(item.cashEquivalent), 0);
    const all = ordered.flatMap((section) => section.items);
    employees.push({
      employeeID: employee.employeeID,
      name: employee.name,
      nationalInsuranceNumber: employee.nationalInsuranceNumber ?? null,
      isDirector: employee.isDirector === true,
      sections: ordered.map((section) => ({ ...section, cashEquivalent: pounds(sum(section.items)) })),
      cashEquivalent: pounds(sum(all)),
      liableToClass1A: pounds(sum(all.filter((item) => item.class1A))),
    });
  }

  const liable = employees.reduce((total, employee) => total + pence(employee.liableToClass1A), 0);
  const gaps = [];
  if (employees.length > 0) {
    gaps.push("employer PAYE reference");
    if (typeof class1ARate !== "number") gaps.push("Class 1A rate (tax.nationalInsurance.class1EmployerRate)");
    const unidentified = employees.filter((employee) => !employee.nationalInsuranceNumber);
    if (unidentified.length > 0) gaps.push(`National Insurance number of ${unidentified.map((employee) => employee.name).join(", ")}`);
  }
  return {
    taxYear: year,
    reportedThroughPayroll: false,
    employees,
    p11db: {
      liableToClass1A: pounds(liable),
      class1ARate: typeof class1ARate === "number" ? class1ARate : null,
      class1ADue: typeof class1ARate === "number" ? pounds(Math.floor(liable * class1ARate)) : null,
      formsDueDay: dayAfterTaxYear(year, P11D_DUE),
      class1APaymentDueDay: dayAfterTaxYear(year, CLASS_1A_DUE),
    },
    gaps,
  };
}
