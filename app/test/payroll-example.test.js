// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// payroll-example.test.js — the Company example whose pay run carries a plan 2
// student loan, an employee's and an employer's pension contribution, the tax
// period of each payslip and a week of statutory sick pay. The book is
// BrickWork Pro Ltd's non-VAT year with those figures added, so the same year
// without them is the baseline: every book check and engine check that passes
// there passes here, the PAYE schedule's total payable takes the student loan
// in, and the pension scheme is paid each month what the month before owed.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData, diyaGlToScenario, extractTaxDataFromBook } from "../lib/diya-gl-loader.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { calculateExpectedTax } from "../lib/tax/income-tax.js";
import { runBookChecks } from "../lib/book-checks.js";
import { validateBook, validateLines } from "../lib/diya-gl-schema.js";
import { derivePayrollNetAndAmount } from "../lib/diya-gl-edits.js";
import { productModule } from "../lib/products.js";
import { trialBalance } from "../lib/book-queries.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const EXAMPLE_DIR = resolve(ROOT, "examples", "brickwork-pro-payroll", "ltd");
const BASELINE_DIR = resolve(ROOT, "examples", "brickwork-pro", "ltd-nonvat");

async function run(dir) {
  const { book, lines } = loadDiyaGlData(dir);
  const taxData = extractTaxDataFromBook(book, "ltd");
  const scenario = diyaGlToScenario(book, lines, "ltd");
  const results = calculateFromDiyaGl(book, lines, "ltd", taxData, scenario);
  const productMod = await productModule("ltd");
  const yearEnd = new Date(book.documentInfo.periodCoveredEnd).toISOString().slice(0, 10);
  const engineChecks = productMod.checkCompliance(
    { ...results },
    { ...scenario, ...scenario.expected },
    taxData,
    calculateExpectedTax,
    yearEnd,
    {
      book,
      lines,
    },
  );
  return { book, lines, results, bookChecks: runBookChecks({ book, lines, taxData, results }).results, engineChecks };
}

const example = await run(EXAMPLE_DIR);
const baseline = await run(BASELINE_DIR);
const payslips = example.lines.filter((line) => line.sourceJournalID === "payroll");

describe("the Company example with a pay run", () => {
  it("is a valid book whose payslips carry the tax period, the student loan and statutory sick pay", () => {
    expect(validateBook(example.book).valid).toBe(true);
    expect(validateLines(example.lines, example.book).valid).toBe(true);
    for (const line of payslips) {
      expect(line["diya-gl:taxMonth"]).toBeGreaterThanOrEqual(1);
      expect(line["diya-gl:taxCode"]).toBe("1257L");
      expect(line["diya-gl:niCategory"]).toBe("A");
    }
    const loans = payslips.filter((line) => line["diya-gl:studentLoan"] > 0);
    expect(loans.length).toBe(12);
    expect(payslips.filter((line) => line["diya-gl:statutorySickPay"] > 0).length).toBe(1);
    const borrower = example.book.employees.find((employee) => employee.employeeID === loans[0]["diya-gl:employeeID"]);
    expect(borrower.studentLoanPlan).toBe("2");
  });

  it("numbers every line once", () => {
    const numbers = example.lines.map((line) => line.entryNumber);
    expect(new Set(numbers).size).toBe(numbers.length);
  });

  it("carries the employee's and the employer's pension on every payslip of the scheme member the register names", () => {
    const pensioned = payslips.filter((line) => line["diya-gl:pensionEmployee"] > 0);
    expect(pensioned.length).toBe(12);
    for (const line of pensioned) expect(line["diya-gl:pensionEmployer"]).toBeGreaterThan(0);
    expect(payslips.filter((line) => line["diya-gl:pensionEmployer"] > 0).length).toBe(12);
    const member = example.book.employees.find((employee) => employee.employeeID === pensioned[0]["diya-gl:employeeID"]);
    expect(member.pension).toMatchObject({ scheme: "NEST", basis: "relief-at-source" });
    expect(new Set(pensioned.map((line) => line["diya-gl:employeeID"]))).toEqual(new Set([member.employeeID]));
  });

  it("pays the scheme under PN each month what the month before took, leaving March's contributions owed at the year end", () => {
    const owedIn = (month) =>
      payslips
        .filter((line) => line["diya-gl:taxMonth"] === month)
        .reduce((sum, line) => sum + (line["diya-gl:pensionEmployee"] || 0) + (line["diya-gl:pensionEmployer"] || 0), 0);
    const paid = example.lines.filter((line) => line.sourceJournalID === "bank" && line["diya-gl:bankCode"] === "PN");
    expect(paid.length).toBe(11);
    paid.forEach((line, index) => {
      expect(line.debitCreditCode).toBe("C");
      expect(line.amount).toBeCloseTo(owedIn(index + 1), 2);
    });
    const due = trialBalance(example.book, example.lines).accounts.find((row) => row.account === "pension-contributions-due");
    expect(due.credit - due.debit).toBeCloseTo(owedIn(12), 2);
    expect(example.results.TrialBalance.EJ30).toBeCloseTo(-owedIn(12), 2);
    for (let month = 1; month <= 12; month++) {
      const employer = payslips
        .filter((line) => line["diya-gl:taxMonth"] === month)
        .reduce((sum, line) => sum + (line["diya-gl:pensionEmployer"] || 0), 0);
      expect(example.results.WagesInterface[`N${month + 3}`]).toBeCloseTo(employer, 2);
    }
  });

  it("states every payslip's net pay as gross less tax, NI, the student loan and the employee's pension", () => {
    for (const line of payslips) expect(line["diya-gl:netPay"]).toBeCloseTo(derivePayrollNetAndAmount(line)["diya-gl:netPay"], 2);
  });

  it("passes every book check the same year without the pay-run figures passes, the RTI identity check included", () => {
    const passingInBaseline = baseline.bookChecks.filter((check) => check.result === "pass").map((check) => check.id);
    const notPassing = example.bookChecks.filter((check) => passingInBaseline.includes(check.id) && check.result !== "pass");
    expect(notPassing.map((check) => check.id)).toEqual([]);
    expect(example.bookChecks.find((check) => check.id === "book-employee-identity-for-rti").result).toBe("pass");
    expect(example.bookChecks.find((check) => check.id === "book-paye-paid-as-due").result).toBe("pass");
    expect(example.bookChecks.filter((check) => check.result === "fail").map((check) => check.id)).toEqual([]);
  });

  it("passes every engine check, with the PAYE schedule's total payable taking the student loan in", () => {
    expect(example.engineChecks.filter((check) => !check.pass).map((check) => check.name)).toEqual([]);
    const payment = example.results["Payslips.xlsx!Payment"];
    const april = payslips.filter((line) => line["diya-gl:taxMonth"] === 1);
    const owed = april.reduce(
      (sum, line) =>
        sum + line["diya-gl:incomeTax"] + line["diya-gl:employeeNI"] + line["diya-gl:employerNI"] + (line["diya-gl:studentLoan"] || 0),
      0,
    );
    expect(payment.I4).toBeCloseTo(owed, 2);
    expect(april.some((line) => line["diya-gl:studentLoan"] > 0)).toBe(true);
  });
});
