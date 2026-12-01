// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// payroll-checks.test.js — the six payroll warnings, proved on the Company
// example book run through RTI: a pay run that passes all six, then one
// corrupted input at a time, each flipping exactly the warning that reads it.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData, extractTaxDataFromBook } from "../lib/diya-gl-loader.js";
import { validateBook, validateLines } from "../lib/diya-gl-schema.js";
import { runBookChecks } from "../lib/book-checks.js";
import { taxPeriodOf } from "../lib/tax-calendar.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const example = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd", "full"));
const taxData = extractTaxDataFromBook(example.book, "ltd");

const PAYROLL_IDS = [
  "book-payroll-line-balances",
  "book-payroll-statutory-within-gross",
  "book-payroll-tax-period",
  "book-payroll-year-to-date-agrees",
  "book-payroll-register-complete",
  "book-payroll-eps-matches",
];

const ALICE_APRIL = "TXN-0074";
const ALICE_MAY = "TXN-0131";
const BOB_APRIL = "TXN-0075";
const BOB_MAY = "TXN-0132";
const CAROL_APRIL = "TXN-0076";

// Alice (monthly, gross 3,500, income tax 530, employee NI 200, employer NI
// 382.50) repays a plan 2 student loan and pays into a net pay pension; Bob
// (gross 2,200) is paid 500 statutory maternity pay in April and May; Carol,
// a director, is paid through RTI. The summary for tax month 2 reclaims 92%
// of Bob's 1,000 and claims the Employment Allowance.
const PAY_RUN = {
  [ALICE_APRIL]: {
    "diya-gl:taxMonth": 1,
    "diya-gl:studentLoan": 50,
    "diya-gl:pensionEmployee": 100,
    "diya-gl:netPay": 2620,
    "diya-gl:yearToDate": {
      taxablePay: 3400,
      incomeTax: 530,
      employeeNI: 200,
      employerNI: 382.5,
      studentLoan: 50,
      pensionNetPay: 100,
      pensionNotNetPay: 0,
    },
  },
  [ALICE_MAY]: {
    "diya-gl:taxMonth": 2,
    "diya-gl:studentLoan": 50,
    "diya-gl:pensionEmployee": 100,
    "diya-gl:netPay": 2620,
    "diya-gl:yearToDate": { taxablePay: 6800, incomeTax: 1060, employeeNI: 400, employerNI: 765, studentLoan: 100, pensionNetPay: 200 },
  },
  [BOB_APRIL]: { "diya-gl:taxMonth": 1, "diya-gl:statutoryMaternityPay": 500 },
  [BOB_MAY]: { "diya-gl:taxMonth": 2, "diya-gl:statutoryMaternityPay": 500 },
  [CAROL_APRIL]: { "diya-gl:taxMonth": 1 },
};

const REGISTER = {
  EMP001: { studentLoanPlan: "2", pension: { scheme: "Test Workplace Pension", basis: "net-pay" } },
  EMP003: { directorNIMethod: "AN" },
};

const SUMMARY = {
  taxYear: "2025-26",
  taxMonth: 2,
  statutoryPayRecovered: { smp: { reclaimed: 920 } },
  employmentAllowance: true,
  cisDeductionsSuffered: 0,
};

function baseline() {
  return {
    book: {
      ...example.book,
      employees: example.book.employees.map((employee) => ({ ...employee, ...(REGISTER[employee.employeeID] || {}) })),
      employerPaymentSummaries: [SUMMARY],
    },
    lines: example.lines.map((line) => ({ ...line, ...(PAY_RUN[line.entryNumber] || {}) })),
  };
}

const withLine = ({ book, lines }, entryNumber, fields) => ({
  book,
  lines: lines.map((line) => (line.entryNumber === entryNumber ? { ...line, ...fields } : line)),
});
const withoutLineField = ({ book, lines }, entryNumber, name) => ({
  book,
  lines: lines.map((line) => {
    if (line.entryNumber !== entryNumber) return line;
    const { [name]: _dropped, ...rest } = line;
    return rest;
  }),
});
const withEmployee = ({ book, lines }, employeeID, change) => ({
  book: { ...book, employees: book.employees.map((employee) => (employee.employeeID === employeeID ? change(employee) : employee)) },
  lines,
});
const withSummary = ({ book, lines }, fields) => ({
  book: { ...book, employerPaymentSummaries: [{ ...book.employerPaymentSummaries[0], ...fields }] },
  lines,
});

const resultsOf = ({ book, lines }) => runBookChecks({ book, lines, taxData }).results;
const resultFor = (results, id) => results.find((result) => result.id === id);

// The ids whose result differs between two books.
function flipped(before, after) {
  const was = resultsOf(before);
  return resultsOf(after)
    .filter((result) => result.result !== resultFor(was, result.id).result)
    .map((result) => result.id);
}

describe("the tax calendar", () => {
  it("starts tax month 1 and tax week 1 on 6 April, and runs each tax month from the 6th to the 5th", () => {
    expect(taxPeriodOf("2025-04-06")).toEqual({ taxYear: "2025-26", taxMonth: 1, taxWeek: 1 });
    expect(taxPeriodOf("2025-04-12")).toEqual({ taxYear: "2025-26", taxMonth: 1, taxWeek: 1 });
    expect(taxPeriodOf("2025-04-13")).toEqual({ taxYear: "2025-26", taxMonth: 1, taxWeek: 2 });
    expect(taxPeriodOf("2025-05-05")).toEqual({ taxYear: "2025-26", taxMonth: 1, taxWeek: 5 });
    expect(taxPeriodOf("2025-05-06").taxMonth).toBe(2);
    expect(taxPeriodOf("2026-01-05").taxMonth).toBe(9);
    expect(taxPeriodOf("2026-04-05")).toEqual({ taxYear: "2025-26", taxMonth: 12, taxWeek: 53 });
  });
});

describe("the pay run baseline", () => {
  it("validates against both schemas", () => {
    const { book, lines } = baseline();
    expect(validateBook(book)).toEqual({ valid: true, errors: [] });
    expect(validateLines(lines, book)).toEqual({ valid: true, errors: [] });
  });

  it("passes all six payroll warnings", () => {
    const results = resultsOf(baseline());
    for (const id of PAYROLL_IDS) expect(resultFor(results, id).result, id).toBe("pass");
  });

  it("leaves every example book's payslips passing all six", () => {
    const results = resultsOf(example);
    for (const id of PAYROLL_IDS) expect(resultFor(results, id).result, id).toBe("pass");
  });
});

describe("each payroll warning flips on one corrupted input, and nothing else does", () => {
  it("a net pay a penny out of gross less every deduction warns that the pay run does not balance", () => {
    const corrupted = withLine(baseline(), ALICE_APRIL, { "diya-gl:netPay": 2620.01 });
    expect(flipped(baseline(), corrupted)).toEqual(["book-payroll-line-balances"]);
    expect(resultFor(resultsOf(corrupted), "book-payroll-line-balances").offenders.map((o) => o.entryNumber)).toEqual([ALICE_APRIL]);
  });

  it("statutory pay above gross pay warns", () => {
    const corrupted = withLine(baseline(), BOB_APRIL, { "diya-gl:statutorySickPay": 2200.01 });
    expect(flipped(baseline(), corrupted)).toEqual(["book-payroll-statutory-within-gross"]);
  });

  it("a tax month other than the one the payment date falls in warns", () => {
    const corrupted = withLine(baseline(), ALICE_APRIL, { "diya-gl:taxMonth": 2 });
    expect(flipped(baseline(), corrupted)).toEqual(["book-payroll-tax-period"]);
    expect(resultFor(resultsOf(corrupted), "book-payroll-tax-period").offenders[0].reason).toBe(
      "Paid on 2025-04-30, in tax month 1, not 2.",
    );
  });

  it("a tax week on a payslip for a monthly-paid employee warns", () => {
    const corrupted = withLine(withoutLineField(baseline(), CAROL_APRIL, "diya-gl:taxMonth"), CAROL_APRIL, { "diya-gl:taxWeek": 4 });
    expect(flipped(baseline(), corrupted)).toEqual(["book-payroll-tax-period"]);
  });

  it("a tax month for an employee the register pays weekly warns", () => {
    const corrupted = withEmployee(baseline(), "EMP002", (employee) => ({ ...employee, payFrequency: "weekly" }));
    expect(flipped(baseline(), corrupted)).toEqual(["book-payroll-tax-period"]);
  });

  it("a pay-run field on a payslip that names no tax period warns", () => {
    const before = withoutLineField(baseline(), CAROL_APRIL, "diya-gl:taxMonth");
    const corrupted = withLine(before, CAROL_APRIL, { "diya-gl:niCategory": "A" });
    expect(flipped(before, corrupted)).toEqual(["book-payroll-tax-period"]);
    expect(resultFor(resultsOf(corrupted), "book-payroll-tax-period").offenders[0].reason).toBe(
      "The payslip carries niCategory and names no tax month or tax week.",
    );
  });

  it("a filed year-to-date figure a penny away from the tax year's payslips warns", () => {
    const corrupted = withLine(baseline(), ALICE_MAY, {
      "diya-gl:yearToDate": { ...PAY_RUN[ALICE_MAY]["diya-gl:yearToDate"], incomeTax: 1060.01 },
    });
    expect(flipped(baseline(), corrupted)).toEqual(["book-payroll-year-to-date-agrees"]);
    expect(resultFor(resultsOf(corrupted), "book-payroll-year-to-date-agrees").offenders[0].reason).toBe(
      "The year to date as filed differs from the tax year's payslips: incomeTax 1060.01 against 1060.00.",
    );
  });

  it("filed taxable pay that leaves the net pay pension in warns", () => {
    const corrupted = withLine(baseline(), ALICE_APRIL, {
      "diya-gl:yearToDate": { ...PAY_RUN[ALICE_APRIL]["diya-gl:yearToDate"], taxablePay: 3500 },
    });
    expect(flipped(baseline(), corrupted)).toEqual(["book-payroll-year-to-date-agrees"]);
  });

  it("the register's tax year to date counts in the filed figures", () => {
    const corrupted = withEmployee(baseline(), "EMP001", (employee) => ({
      ...employee,
      taxYearToDate: { taxYear: "2025-26", incomeTax: 10 },
    }));
    expect(flipped(baseline(), corrupted)).toEqual(["book-payroll-year-to-date-agrees"]);
    const otherYear = withEmployee(baseline(), "EMP001", (employee) => ({
      ...employee,
      taxYearToDate: { taxYear: "2024-25", incomeTax: 10 },
    }));
    expect(flipped(baseline(), otherYear)).toEqual([]);
  });

  it("a student loan repaid by an employee with no plan in the register warns", () => {
    const corrupted = withEmployee(baseline(), "EMP001", ({ studentLoanPlan: _plan, ...employee }) => employee);
    expect(flipped(baseline(), corrupted)).toEqual(["book-payroll-register-complete"]);
    expect(resultFor(resultsOf(corrupted), "book-payroll-register-complete").offenders.map((o) => o.entryNumber)).toEqual([
      ALICE_APRIL,
      ALICE_MAY,
    ]);
  });

  it("a pension contribution by an employee with no pension in the register warns", () => {
    const corrupted = withEmployee(baseline(), "EMP001", ({ pension: _pension, ...employee }) => employee);
    expect(flipped(baseline(), corrupted)).toEqual(["book-payroll-register-complete"]);
  });

  it("a director paid through RTI with no NI method warns", () => {
    const corrupted = withEmployee(baseline(), "EMP003", ({ directorNIMethod: _method, ...employee }) => employee);
    expect(flipped(baseline(), corrupted)).toEqual(["book-payroll-register-complete"]);
  });

  it("a payslip dated after the employee's leaving date warns", () => {
    const corrupted = withEmployee(baseline(), "EMP002", (employee) => ({ ...employee, leavingDate: "2025-05-30" }));
    expect(flipped(baseline(), corrupted)).toEqual(["book-payroll-register-complete"]);
    expect(resultFor(resultsOf(corrupted), "book-payroll-register-complete").offenders.map((o) => o.entryNumber)).toContain(BOB_MAY);
  });

  it("statutory pay reclaimed at other than 92% of the pay paid to date warns", () => {
    const corrupted = withSummary(baseline(), { statutoryPayRecovered: { smp: { reclaimed: 920.01 } } });
    expect(flipped(baseline(), corrupted)).toEqual(["book-payroll-eps-matches"]);
  });

  it("Small Employers' Relief reclaims 100% and 9% compensation, and warns without the compensation", () => {
    const relief = withSummary(baseline(), {
      smallEmployersRelief: true,
      statutoryPayRecovered: { smp: { reclaimed: 1000, compensation: 90 } },
    });
    expect(resultFor(resultsOf(relief), "book-payroll-eps-matches").result).toBe("pass");
    const corrupted = withSummary(relief, { statutoryPayRecovered: { smp: { reclaimed: 1000 } } });
    expect(flipped(relief, corrupted)).toEqual(["book-payroll-eps-matches"]);
  });

  it("CIS deductions suffered above the CIS withheld on the year's sales warns", () => {
    const corrupted = withSummary(baseline(), { cisDeductionsSuffered: 0.01 });
    expect(flipped(baseline(), corrupted)).toEqual(["book-payroll-eps-matches"]);
  });

  it("an Employment Allowance used before the book opened above the allowance warns", () => {
    const corrupted = withSummary(baseline(), { employmentAllowanceUsedBroughtForward: 5000.01 });
    expect(flipped(baseline(), corrupted)).toEqual(["book-payroll-eps-matches"]);
    expect(resultFor(resultsOf(corrupted), "book-payroll-eps-matches").offenders[0].reason).toBe(
      "Tax month 2 of 2025-26: The Employment Allowance used, 5000.01, is more than the allowance of 5000.00.",
    );
  });

  it("a Company book claiming the Employment Allowance with no allowance stated runs the checks and warns of the gap", () => {
    const { book, lines } = baseline();
    const { employmentAllowance, ...nationalInsurance } = book.tax.nationalInsurance;
    expect(employmentAllowance).toBe(5000);
    const corrupted = { book: { ...book, tax: { ...book.tax, nationalInsurance } }, lines };
    expect(() => resultsOf(corrupted)).not.toThrow();
    expect(flipped(baseline(), corrupted)).toEqual(["book-payroll-eps-matches"]);
    expect(resultFor(resultsOf(corrupted), "book-payroll-eps-matches").offenders.map((o) => o.reason)).toEqual([
      "Tax month 2 of 2025-26: The summary claims the Employment Allowance and the book states no tax.nationalInsurance.employmentAllowance.",
    ]);
  });

  it("the Employment Allowance claimed when the only employee paid with employer NI is a director warns", () => {
    // Alice and Bob paid below the secondary threshold, so Carol alone pays
    // employer NI, and no summary claims the allowance.
    let directorOnly = withSummary(baseline(), { employmentAllowance: false });
    directorOnly = {
      ...directorOnly,
      lines: directorOnly.lines.map((line) => {
        const id = line["diya-gl:employeeID"];
        if (line.sourceJournalID !== "payroll" || (id !== "EMP001" && id !== "EMP002")) return line;
        const { "diya-gl:yearToDate": _filed, ...rest } = line;
        return { ...rest, "diya-gl:employerNI": 0 };
      }),
    };
    expect(resultFor(resultsOf(directorOnly), "book-payroll-eps-matches").result).toBe("pass");
    const corrupted = withSummary(directorOnly, { employmentAllowance: true });
    expect(flipped(directorOnly, corrupted)).toEqual(["book-payroll-eps-matches"]);
    expect(resultFor(resultsOf(corrupted), "book-payroll-eps-matches").offenders.map((o) => o.reason)).toEqual([
      "Tax month 2 of 2025-26: The Employment Allowance is claimed while Carol Smith, a director, is the only employee paid with employer NI.",
    ]);
  });
});
