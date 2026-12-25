// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// payroll-ledger.test.js — the pay-run fields of a payroll line, the
// employees and Employer Payment Summary register fields, the payroll
// accounts and their postings, and the student loan column of both
// products' Payslips workbook, each proved on an example book with one of
// its own payroll lines carrying the new figures.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData, diyaGlToScenario, extractTaxDataFromBook } from "../lib/diya-gl-loader.js";
import { validateBook, validateLines } from "../lib/diya-gl-schema.js";
import { postingsOf, yearEndPostings, employerPaymentSummaryPostings } from "../lib/posting-rules.js";
import { trialBalance } from "../lib/book-queries.js";
import { accountClasses } from "../lib/account-classes.js";
import { changePayrollLine } from "../lib/diya-gl-edits-ltd.js";
import { addPayrollLine } from "../lib/diya-gl-edits.js";
import { calculateLtdResults, calculateLtdTrialBalance } from "../lib/calculators/ltd.js";
import { calculateSeCells, calculateSeResults } from "../lib/calculators/se.js";
import { canonicalLinesJsonl } from "../lib/diya-gl-canonical.js";
import * as ltdWrites from "../products/ltd/writes.js";
import * as seWrites from "../products/se/writes.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

const pence = (pounds) => Math.round(pounds * 100);
const sumOf = (postings, side) => postings.reduce((total, posting) => total + posting[side], 0);
const byAccount = (postings) => Object.fromEntries(postings.map((posting) => [posting.account, pence(posting.debit - posting.credit)]));

const company = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd"));
const selfEmployed = loadDiyaGlData(resolve(ROOT, "examples", "brickwork-pro", "se-vat"));

// Alice Johnson's April salary: gross 3,500, income tax 530, employee NI 200,
// employer NI 382.50, paid 30 April 2025, in the April tab.
const COMPANY_LINE = "TXN-0074";
// Tom Davies's April salary on the self-employed book: gross 1,500.
const SELF_EMPLOYED_LINE = "TXN-0021";

// The pay run every case below starts from: a student loan, a postgraduate
// loan, both pension contributions, statutory sick pay inside gross pay,
// Class 1A on a payrolled benefit and an attachment of earnings.
const PAY_RUN = {
  taxMonth: 1,
  taxCode: "1257L",
  taxCodeBasis: "cumulative",
  niCategory: "A",
  studentLoan: 45,
  postgraduateLoan: 20,
  pensionEmployee: 140,
  pensionEmployer: 105,
  statutorySickPay: 118.75,
  payrolledBenefits: 250,
  class1ANI: 37.5,
  otherDeductions: 25,
};

function withPayRun(book, lines, entryNumber, fields = PAY_RUN) {
  return changePayrollLine(book, lines, { entryNumber, ...fields });
}

describe("the pay-run fields of a payroll line", () => {
  const { book, lines } = company;
  const changed = withPayRun(book, lines, COMPANY_LINE);
  const line = changed.find((entry) => entry.entryNumber === COMPANY_LINE);

  it("changePayrollLine writes each named field and takes every deduction off net pay", () => {
    expect(line["diya-gl:studentLoan"]).toBe(45);
    expect(line["diya-gl:postgraduateLoan"]).toBe(20);
    expect(line["diya-gl:pensionEmployee"]).toBe(140);
    expect(line["diya-gl:pensionEmployer"]).toBe(105);
    expect(line["diya-gl:statutorySickPay"]).toBe(118.75);
    expect(line["diya-gl:taxCodeBasis"]).toBe("cumulative");
    expect(line["diya-gl:taxMonth"]).toBe(1);
    expect(pence(line["diya-gl:netPay"])).toBe(pence(3500 - 530 - 200 - 45 - 20 - 140 - 25));
    expect(line.amount).toBe(3500);
  });

  it("changePayrollLine takes a field named as null off the line, and net pay back up", () => {
    const cleared = changePayrollLine(book, changed, { entryNumber: COMPANY_LINE, studentLoan: null, otherDeductions: null });
    const back = cleared.find((entry) => entry.entryNumber === COMPANY_LINE);
    expect("diya-gl:studentLoan" in back).toBe(false);
    expect("diya-gl:otherDeductions" in back).toBe(false);
    expect(pence(back["diya-gl:netPay"])).toBe(pence(3500 - 530 - 200 - 20 - 140));
  });

  it("changePayrollLine refuses a malformed field, naming it", () => {
    expect(() => changePayrollLine(book, lines, { entryNumber: COMPANY_LINE, taxCodeBasis: "monthly" })).toThrow(/taxCodeBasis/);
    expect(() => changePayrollLine(book, lines, { entryNumber: COMPANY_LINE, taxMonth: 13 })).toThrow(/taxMonth/);
    expect(() => changePayrollLine(book, lines, { entryNumber: COMPANY_LINE, studentLoan: -1 })).toThrow(/studentLoan/);
  });

  it("addPayrollLine keeps the pay-run fields and derives net pay from them", () => {
    const { entryNumber, ...rest } = lines.find((entry) => entry.entryNumber === COMPANY_LINE);
    const fresh = { ...rest, "entryNumber": "TEST-PAY-RUN-1", "diya-gl:studentLoan": 30, "diya-gl:pensionEmployee": 70 };
    expect(entryNumber).toBe(COMPANY_LINE);
    const added = addPayrollLine(book, lines, { line: fresh }).find((entry) => entry.entryNumber === "TEST-PAY-RUN-1");
    expect(pence(added["diya-gl:netPay"])).toBe(pence(3500 - 530 - 200 - 30 - 70));
  });

  it("validates a line with every field, the year to date as filed among them", () => {
    const filed = {
      ...line,
      "diya-gl:earningsPeriods": 1,
      "diya-gl:salarySacrifice": 50,
      "diya-gl:statutoryMaternityPay": 0,
      "diya-gl:statutoryPaternityPay": 0,
      "diya-gl:statutorySharedParentalPay": 0,
      "diya-gl:statutoryAdoptionPay": 0,
      "diya-gl:statutoryParentalBereavementPay": 0,
      "diya-gl:statutoryNeonatalCarePay": 0,
      "diya-gl:yearToDate": { taxablePay: 3610, incomeTax: 530, employeeNI: 200, studentLoan: 45, pensionNetPay: 140 },
    };
    expect(validateLines([filed], book)).toEqual({ valid: true, errors: [] });
    expect(canonicalLinesJsonl([filed], book)).toContain(
      '"diya-gl:yearToDate":{"taxablePay":3610.00,"incomeTax":530.00,"employeeNI":200.00,"studentLoan":45.00,"pensionNetPay":140.00}',
    );
  });

  it("refuses a pay-run field on a line that is not payroll", () => {
    const sale = lines.find((entry) => entry.sourceJournalID === "sales");
    expect(validateLines([sale], book).valid).toBe(true);
    expect(validateLines([{ ...sale, "diya-gl:studentLoan": 10 }], book).valid).toBe(false);
  });

  it("refuses a malformed value", () => {
    const refused = (fields) => validateLines([{ ...line, ...fields }], book).valid;
    expect(refused({ "diya-gl:taxWeek": 57 })).toBe(false);
    expect(refused({ "diya-gl:niCategory": "a" })).toBe(false);
    expect(refused({ "diya-gl:pensionEmployer": -5 })).toBe(false);
    expect(refused({ "diya-gl:yearToDate": { taxablePay: 1, overtime: 2 } })).toBe(false);
  });
});

describe("the employees and Employer Payment Summary register fields", () => {
  const { book } = company;
  const registered = {
    ...book,
    employees: book.employees.map((employee, index) =>
      index === 0
        ? {
            ...employee,
            leavingDate: "2026-02-27",
            studentLoanPlan: "2",
            postgraduateLoan: true,
            pension: { scheme: "Workplace Pension Trust", reference: "WPT-001", basis: "net-pay", joined: "2024-02-15" },
            hoursBand: "C",
            irregularPayment: false,
            starterDeclaration: "A",
            taxYearToDate: { taxYear: "2025-26", taxablePay: 0, incomeTax: 0 },
          }
        : employee,
    ),
    employerPaymentSummaries: [
      {
        taxYear: "2025-26",
        taxMonth: 1,
        statutoryPayRecovered: { smp: { reclaimed: 920, compensation: 0 } },
        smallEmployersRelief: false,
        employmentAllowance: true,
        employmentAllowanceUsedBroughtForward: 0,
        cisDeductionsSuffered: 0,
      },
    ],
  };

  it("validates a register with every field", () => {
    expect(validateBook(registered)).toEqual({ valid: true, errors: [] });
  });

  it("refuses a malformed register value", () => {
    const withFirst = (fields) => ({
      ...registered,
      employees: [{ ...registered.employees[0], ...fields }, ...registered.employees.slice(1)],
    });
    expect(validateBook(withFirst({ studentLoanPlan: "3" })).valid).toBe(false);
    expect(validateBook(withFirst({ directorNIMethod: "AX" })).valid).toBe(false);
    expect(validateBook(withFirst({ pension: { scheme: "Workplace Pension Trust", basis: "salary" } })).valid).toBe(false);
    expect(validateBook({ ...registered, employerPaymentSummaries: [{ taxYear: "2025-26", taxMonth: 0 }] }).valid).toBe(false);
    expect(validateBook({ ...registered, employerPaymentSummaries: [{ taxYear: "2025", taxMonth: 1 }] }).valid).toBe(false);
  });
});

describe("the payroll accounts", () => {
  it("declares pension contributions due in the Company chart's creditors within one year", () => {
    const entry = accountClasses("ltd").get("pension-contributions-due");
    expect(entry).toMatchObject({ accountClass: "liability", normalSide: "C", chartTable: "liabilities" });
    expect(entry.frs105.line).toBe("creditorsWithinOneYear");
  });

  it("places the employer's pension and statutory pay recovered in staff costs", () => {
    const classes = accountClasses("ltd");
    expect(classes.get("employers-pension")).toMatchObject({ accountClass: "expense", normalSide: "D", chartTable: null });
    expect(classes.get("statutory-pay-recovered")).toMatchObject({ accountClass: "expense", normalSide: "C", chartTable: null });
    expect(classes.get("employers-pension").frs105.line).toBe("staffCosts");
    expect(classes.get("statutory-pay-recovered").frs105.line).toBe("staffCosts");
  });
});

describe("a pay run with a student loan, a pension and statutory sick pay", () => {
  const { book, lines } = company;
  const changed = withPayRun(book, lines, COMPANY_LINE);
  const line = changed.find((entry) => entry.entryNumber === COMPANY_LINE);

  it("posts each figure to its account and balances", () => {
    const postings = postingsOf(book, line, changed);
    expect(byAccount(postings)).toEqual({
      "paye-wages": pence(3500),
      "employers-ni": pence(382.5 + 37.5),
      "employers-pension": pence(105),
      "paye-and-ni-liability": -pence(530 + 200 + 45 + 20 + 382.5 + 37.5),
      "pension-contributions-due": -pence(140 + 105),
      "wage-deductions-due": -pence(25),
      "net-wages-due": -pence(3500 - 530 - 200 - 45 - 20 - 140 - 25),
    });
    expect(pence(sumOf(postings, "debit"))).toBe(pence(sumOf(postings, "credit")));
    expect(pence(sumOf(postings, "debit"))).toBe(pence(3500 + 382.5 + 37.5 + 105));
  });

  it("posts the same as before for a payroll line with none of the new fields", () => {
    const plain = lines.find((entry) => entry.entryNumber === COMPANY_LINE);
    expect(byAccount(postingsOf(book, plain, lines))).toEqual({
      "paye-wages": pence(3500),
      "employers-ni": pence(382.5),
      "paye-and-ni-liability": -pence(530 + 200 + 382.5),
      "net-wages-due": -pence(2770),
    });
  });

  it("posts a director's employer pension apart from the employees', as the trial balance keeps directors' pay on its own row", () => {
    const payroll = loadDiyaGlData(resolve(ROOT, "examples", "brickwork-pro-payroll", "ltd"));
    const director = payroll.book.employees.find((employee) => employee.isDirector);
    const salary = payroll.lines.find(
      (entry) => entry.sourceJournalID === "payroll" && entry["diya-gl:employeeID"] === director.employeeID,
    );
    const pensioned = withPayRun(payroll.book, payroll.lines, salary.entryNumber, { pensionEmployer: 50 });
    const postings = byAccount(
      postingsOf(
        payroll.book,
        pensioned.find((entry) => entry.entryNumber === salary.entryNumber),
        pensioned,
      ),
    );
    expect(postings["directors-employers-pension"]).toBe(pence(50));
    expect(postings["employers-pension"]).toBeUndefined();
    expect(postings["pension-contributions-due"]).toBe(-pence(50));
  });

  it("keeps the year's trial balance in balance with the year-end postings", () => {
    const taxData = extractTaxDataFromBook(book, "ltd");
    const { totals, accounts } = trialBalance(book, changed, { yearEndPostings: yearEndPostings(book, changed, taxData) });
    expect(pence(totals.debit)).toBe(pence(totals.credit));
    expect(accounts.find((row) => row.account === "pension-contributions-due")).toMatchObject({ debit: 0, credit: 245 });
  });
});

describe("the Employer Payment Summaries' set-offs against PAYE", () => {
  const { book, lines } = company;
  const summaries = (items) => ({ ...book, employerPaymentSummaries: items });

  it("posts each summary's increase in statutory pay recovered and CIS deductions over the one before it", () => {
    const entries = employerPaymentSummaryPostings(
      summaries([
        { taxYear: "2025-26", taxMonth: 2, statutoryPayRecovered: { smp: { reclaimed: 900, compensation: 0 } }, cisDeductionsSuffered: 60 },
        {
          taxYear: "2025-26",
          taxMonth: 3,
          statutoryPayRecovered: { smp: { reclaimed: 1500 }, spp: { reclaimed: 100 } },
          cisDeductionsSuffered: 60,
        },
      ]),
      lines,
    );
    expect(entries.map((entry) => [entry.date, byAccount(entry.postings)])).toEqual([
      ["2025-06-05", { "paye-and-ni-liability": pence(900), "statutory-pay-recovered": -pence(900) }],
      ["2025-06-05", { "paye-and-ni-liability": pence(60), "cis-liability": -pence(60) }],
      ["2025-07-05", { "paye-and-ni-liability": pence(700), "statutory-pay-recovered": -pence(700) }],
    ]);
    for (const entry of entries) expect(pence(sumOf(entry.postings, "debit"))).toBe(pence(sumOf(entry.postings, "credit")));
  });

  it("sets each tax month's employer NI from the claim on against PAYE until the allowance is spent", () => {
    const broughtForward = book.tax.nationalInsurance.employmentAllowance - 1000;
    const claimed = summaries([
      { taxYear: "2025-26", taxMonth: 1, employmentAllowance: true, employmentAllowanceUsedBroughtForward: broughtForward },
    ]);
    const entries = employerPaymentSummaryPostings(claimed, lines);
    const used = entries.map((entry) => byAccount(entry.postings));
    expect(used.reduce((total, amounts) => total + amounts["paye-and-ni-liability"], 0)).toBe(pence(1000));
    expect(used.every((amounts) => amounts["employers-ni"] === -amounts["paye-and-ni-liability"])).toBe(true);
    expect(entries.length).toBeGreaterThan(1);
    expect(entries[0].date).toBe("2025-05-05");
  });

  it("refuses a claim when the book states no allowance", () => {
    const noAllowance = {
      ...summaries([{ taxYear: "2025-26", taxMonth: 1, employmentAllowance: true }]),
      tax: { ...book.tax, nationalInsurance: { ...book.tax.nationalInsurance, employmentAllowance: undefined } },
    };
    expect(() => employerPaymentSummaryPostings(noAllowance, lines)).toThrow(/employmentAllowance/);
  });

  it("posts nothing for a summary whose tax month starts before the book's period, which serves as the baseline", () => {
    const entries = employerPaymentSummaryPostings(
      summaries([
        { taxYear: "2024-25", taxMonth: 12, statutoryPayRecovered: { sap: { reclaimed: 400 } } },
        { taxYear: "2025-26", taxMonth: 1, statutoryPayRecovered: { sap: { reclaimed: 400 } } },
      ]),
      lines,
    );
    expect(entries.map((entry) => byAccount(entry.postings))).toEqual([
      { "paye-and-ni-liability": pence(400), "statutory-pay-recovered": -pence(400) },
    ]);
  });

  it("reaches the trial balance through the year-end postings", () => {
    const book2 = summaries([{ taxYear: "2025-26", taxMonth: 1, statutoryPayRecovered: { smp: { reclaimed: 300 } } }]);
    const taxData = extractTaxDataFromBook(book2, "ltd");
    const entries = yearEndPostings(book2, lines, taxData).filter((entry) => entry.register === "employerPaymentSummaries");
    expect(entries.map((entry) => byAccount(entry.postings))).toEqual([
      { "paye-and-ni-liability": pence(300), "statutory-pay-recovered": -pence(300) },
    ]);
  });
});

describe("the student loan column of the Payslips workbook", () => {
  it("carries the Company book's student and postgraduate loans on the month's row 1, the PAYE schedule and the trial balance", () => {
    const { book, lines } = company;
    const changed = withPayRun(book, lines, COMPANY_LINE);
    const taxData = extractTaxDataFromBook(book, "ltd");
    const before = calculateLtdResults(book, lines, taxData, diyaGlToScenario(book, lines, "ltd"));
    const after = calculateLtdResults(book, changed, taxData, diyaGlToScenario(book, changed, "ltd"));
    expect(before["Payslips.xlsx!Apr"].P1).toBe(0);
    expect(after["Payslips.xlsx!Apr"].P1).toBe(65);
    expect(pence(after["Payslips.xlsx!Payment"].I4 - before["Payslips.xlsx!Payment"].I4)).toBe(pence(65));
    const tbBefore = calculateLtdTrialBalance(book, lines, taxData, diyaGlToScenario(book, lines, "ltd")).trialBalance;
    const tbAfter = calculateLtdTrialBalance(book, changed, taxData, diyaGlToScenario(book, changed, "ltd")).trialBalance;
    // The loans and Class 1A are owed to HMRC with PAYE (row 34); both
    // pensions and the other deductions are owed on row 30.
    expect(pence(tbAfter.EJ34 - tbBefore.EJ34)).toBe(-pence(65 + PAY_RUN.class1ANI));
    expect(pence(tbAfter.EJ30 - tbBefore.EJ30)).toBe(-pence(PAY_RUN.pensionEmployee + PAY_RUN.otherDeductions + PAY_RUN.pensionEmployer));
  });

  it("carries the self-employed book's loans on the month's row 1, the PAYE schedule and Wagesinterface", () => {
    const { book, lines } = selfEmployed;
    const changed = withPayRun(book, lines, SELF_EMPLOYED_LINE, { studentLoan: 30, postgraduateLoan: 12 });
    const taxData = extractTaxDataFromBook(book, "se");
    const before = calculateSeResults(book, lines, taxData, diyaGlToScenario(book, lines, "se"));
    const after = calculateSeResults(book, changed, taxData, diyaGlToScenario(book, changed, "se"));
    expect(before["Payslips.xlsx!Apr"].P1).toBe(0);
    expect(after["Payslips.xlsx!Apr"].P1).toBe(42);
    expect(pence(after["Payslips.xlsx!Payment"].I4 - before["Payslips.xlsx!Payment"].I4)).toBe(pence(42));
    const cells = calculateSeCells(book, changed, taxData, diyaGlToScenario(book, changed, "se"));
    const row = Object.keys(cells.Wagesinterface).find((cell) => /^F\d+$/.test(cell) && cells.Wagesinterface[cell] === 42);
    expect(row).toBeDefined();
  });

  it("is written on the employee's own row of both workbooks", () => {
    const companyChanged = withPayRun(company.book, company.lines, COMPANY_LINE);
    const companyWrites = ltdWrites.cellWrites(diyaGlToScenario(company.book, companyChanged, "ltd"), 2025, 3);
    expect(companyWrites["Payslips.xlsx"].Apr.P51).toBe(65);
    const seChanged = withPayRun(selfEmployed.book, selfEmployed.lines, SELF_EMPLOYED_LINE, { studentLoan: 30 });
    const seCells = seWrites.cellWrites(diyaGlToScenario(selfEmployed.book, seChanged, "se"), 2025);
    expect(seCells["Payslips.xlsx"].Apr.P51).toBe(30);
    const untouched = ltdWrites.cellWrites(diyaGlToScenario(company.book, company.lines, "ltd"), 2025, 3);
    expect(untouched["Payslips.xlsx"].Apr.P51).toBeUndefined();
  });
});
