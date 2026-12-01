// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// pay-run-workbook.test.js — a pay run's loans, pensions, statutory pay and
// Class 1A reach the Payslips and WagesInterface cells the package writer
// fills, the package reader gives the loans and the statutory pay back, the
// PAYE schedule's total payable takes the student loan and the statutory pay
// recovered, and the payroll checks that tie it hold on a Company and a
// Self Employed book.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData, diyaGlToScenario, extractTaxDataFromBook } from "../lib/diya-gl-loader.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { changePayrollLine } from "../lib/diya-gl-edits-ltd.js";
import { calculateExpectedTax } from "../lib/tax/income-tax.js";
import { savePackageZip } from "../lib/product-workbook.js";
import { readBookSource } from "../lib/diya-gl-interchange.js";
import { PRODUCTS } from "../lib/products.js";
import { ltdBankPlacement } from "../lib/ltd-layout.js";
import { cellWrites as ltdCellWrites, checkCompliance as ltdChecks } from "../products/ltd.js";
import { checkCompliance as seChecks } from "../products/se.js";
import { payRunBook, PAY_RUN, SMP_RECOVERED } from "./helpers/ltd-pay-run.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

function run(book, lines, product, checkCompliance) {
  const taxData = extractTaxDataFromBook(book, product);
  const scenario = diyaGlToScenario(book, lines, product);
  const results = calculateFromDiyaGl(book, lines, product, taxData, scenario);
  const checks = checkCompliance(structuredClone(results), { ...scenario, ...scenario.expected }, taxData, calculateExpectedTax, null, {
    book,
    lines,
  });
  return { scenario, results, checks };
}

const named = (checks, pattern) => checks.filter((check) => pattern.test(check.name));

describe("a Company pay run with loans, pensions, statutory pay and Class 1A", () => {
  const { book, lines } = payRunBook();
  const { scenario, results, checks } = run(book, lines, "ltd", ltdChecks);
  const writes = ltdCellWrites(scenario, 2025, 3);

  it("writes the loan, the other deductions and the statutory pay on the April payslip row", () => {
    const april = writes["Payslips.xlsx"].Apr;
    const row = Object.keys(april).find((ref) => april[ref] === PAY_RUN.studentLoan && ref.startsWith("P"));
    expect(row).toBeDefined();
    const n = row.slice(1);
    expect([april[`Q${n}`], april[`G${n}`], april[`H${n}`]]).toEqual([PAY_RUN.pensionEmployee, "SMP", PAY_RUN.statutoryMaternityPay]);
  });

  it("writes the employer's pension, Class 1A, the Employment Allowance and the relief flag", () => {
    const wages = writes["Financialaccounts.xlsx"].WagesInterface;
    expect((wages.N4 || 0) + (wages.N17 || 0)).toBe(PAY_RUN.pensionEmployer);
    expect(wages.O4).toBe(PAY_RUN.class1ANI);
    expect(wages.P4).toBeGreaterThan(0);
    expect(writes["Payslips.xlsx"].Employee.M11).toBe("N");
  });

  it("takes a PN payment in the payments block of every bank workbook", () => {
    for (const fileName of ["Currentaccount.xlsx", "Savingaccount.xlsx", "Creditcardaccount.xlsx", "Cashaccount.xlsx"]) {
      expect(ltdBankPlacement(fileName, false, "PN", 100)).toEqual({ receipt: false, amount: 100, analysed: true });
    }
  });

  it("adds the student loan and takes off the statutory pay recovered in the PAYE schedule's total payable", () => {
    const payment = results["Payslips.xlsx!Payment"];
    const april = scenario.payroll.apr;
    const niAndTax = april.reduce((total, entry) => total + entry.employerNI + entry.employeeNI + entry.incomeTax, 0);
    expect(payment.I4).toBeCloseTo(niAndTax + PAY_RUN.studentLoan - SMP_RECOVERED, 6);
    const [total] = named(checks, /^Payslips!Payment apr I4 total amount payable|^Payslips!Payment Apr I4 total amount payable/);
    expect(total.pass).toBe(true);
    expect(total.expected).not.toBeCloseTo(niAndTax, 2);
  });

  it("passes every compliance check", () => {
    expect(checks.filter((check) => !check.pass).map((check) => check.name)).toEqual([]);
  });

  it("is read back from its package with the loan and the statutory pay", async () => {
    const { zip, filename } = await savePackageZip(book, lines);
    const source = await readBookSource(zip, filename, { products: PRODUCTS });
    const payslips = source.lines.filter((line) => line.sourceJournalID === "payroll");
    expect(payslips.some((line) => line["diya-gl:studentLoan"] === PAY_RUN.studentLoan)).toBe(true);
    expect(payslips.some((line) => line["diya-gl:statutoryMaternityPay"] === PAY_RUN.statutoryMaternityPay)).toBe(true);
  }, 60000);
});

describe("a Self Employed pay run with a student loan", () => {
  const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd", "advanced"));
  const first = lines.find((line) => line.sourceJournalID === "payroll");
  const edited = changePayrollLine(book, lines, { entryNumber: first.entryNumber, studentLoan: 37 });
  const { checks } = run(book, edited, "se", seChecks);
  const failingNames = (list) => list.filter((check) => !check.pass).map((check) => check.name);

  it("expects the student loan in the PAYE schedule's total payable, and fails no check the book without it passes", () => {
    const totals = named(checks, /total amount payable/);
    expect(totals.length).toBe(12);
    expect(totals.every((check) => check.pass)).toBe(true);
    expect(failingNames(checks)).toEqual(failingNames(run(book, lines, "se", seChecks).checks));
  });
});
