// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// A Company pay run that carries every figure the Payslips and
// WagesInterface columns take: Precision Code's first April payslip with a
// student loan, the employee's and the employer's pension, Statutory
// Maternity Pay and Class 1A NI, an Employer Payment Summary register that
// recovers the SMP and claims the Employment Allowance, and a bank payment
// to the pension scheme coded PN. The bank's net wages payment stays as it
// was, so net wages due carries the loan and the employee's pension.

import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData } from "../../lib/diya-gl-loader.js";
import { changePayrollLine } from "../../lib/diya-gl-edits-ltd.js";
import { addBankLine } from "../../lib/diya-gl-edits.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

export const PAY_RUN = {
  studentLoan: 45,
  pensionEmployee: 40,
  pensionEmployer: 60,
  statutoryMaternityPay: 300,
  class1ANI: 20,
  employmentAllowance: 10500,
  pensionPaid: 100,
};

// SMP is recovered at 92% without Small Employers' Relief.
export const SMP_RECOVERED = PAY_RUN.statutoryMaternityPay * 0.92;

export function payRunBook() {
  const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd", "full"));
  const first = lines.find((line) => line.sourceJournalID === "payroll");
  const paid = changePayrollLine(book, lines, {
    entryNumber: first.entryNumber,
    studentLoan: PAY_RUN.studentLoan,
    pensionEmployee: PAY_RUN.pensionEmployee,
    pensionEmployer: PAY_RUN.pensionEmployer,
    statutoryMaternityPay: PAY_RUN.statutoryMaternityPay,
    class1ANI: PAY_RUN.class1ANI,
  });
  const withPension = addBankLine(book, paid, {
    line: {
      "entryNumber": "TXN-PENSION-1",
      "sourceJournalID": "bank",
      "postingDate": "2025-05-20",
      "accountMainID": "current-account",
      "debitCreditCode": "C",
      "amount": PAY_RUN.pensionPaid,
      "documentType": "bank-statement",
      "documentReference": "BNK-PN-1",
      "detailComment": "Pension scheme",
      "lineItemComment": "April contributions",
      "taxCode": "OS",
      "taxRate": 0,
      "diya-gl:bankCode": "PN",
      "diya-gl:bankAccountID": "current-account",
    },
  });
  const withRegister = {
    ...book,
    tax: { ...book.tax, nationalInsurance: { ...book.tax.nationalInsurance, employmentAllowance: PAY_RUN.employmentAllowance } },
    employerPaymentSummaries: [
      {
        taxYear: "2025-26",
        taxMonth: 1,
        smallEmployersRelief: false,
        employmentAllowance: true,
        statutoryPayRecovered: { smp: { reclaimed: SMP_RECOVERED, compensation: 0 } },
      },
    ],
  };
  return { book: withRegister, lines: withPension };
}
