// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData } from "../../lib/diya-gl-loader.js";
import { JOURNAL_CODES } from "../../lib/journal-codes.js";
import { LTD_SALES_CODE_MAP } from "../../lib/scenario-extractor.js";

const ACCRUALS_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "examples", "brickwork-pro-accruals", "ltd");

// The loan register's year end writes the journals on these two codes.
const LOAN_REGISTER_CODES = ["LN", "J"];

const LOAN = {
  loanID: "LN-EVERY",
  lender: "High street bank",
  principal: 10000,
  arrangementFees: 300,
  startDate: "2025-04-01",
  termMonths: 24,
  annualRate: 0.06,
  repayment: "amortising",
  paymentFrequency: "monthly",
};

const loanLines = [
  {
    "entryNumber": "EVERY-LOAN-1",
    "sourceJournalID": "bank",
    "postingDate": "2025-04-01",
    "accountMainID": "current-account",
    "debitCreditCode": "D",
    "amount": 10000,
    "documentType": "bank-statement",
    "documentReference": "EVERY-LOAN-1",
    "detailComment": LOAN.lender,
    "taxCode": "OS",
    "taxRate": 0,
    "diya-gl:bankCode": "LCR",
    "diya-gl:bankAccountID": "current-account",
    "diya-gl:loanID": LOAN.loanID,
  },
  {
    "entryNumber": "EVERY-LOAN-2",
    "sourceJournalID": "purchases",
    "postingDate": "2025-04-01",
    "accountMainID": "interest-payable",
    "amount": 300,
    "documentType": "invoice",
    "documentReference": "PUR-LOAN-FEE",
    "detailComment": LOAN.lender,
    "lineItemComment": "Loan arrangement fee",
    "taxCode": "E",
    "taxRate": 0,
    "diya-gl:loanID": LOAN.loanID,
  },
];

/** The accruals book with a journal on every code: its own, one more on each account, and a loan's at the year end. */
export function everyCodeBook() {
  const { book, lines } = loadDiyaGlData(ACCRUALS_DIR);
  const accounts = { ...book.accounts, sales: { ...book.accounts.sales }, purchases: { ...book.accounts.purchases } };
  const entries = JOURNAL_CODES.filter(({ code }) => !LOAN_REGISTER_CODES.includes(code)).flatMap(({ account, name }, index) => {
    const table = LTD_SALES_CODE_MAP[account] !== undefined || account === "exchange-differences" ? "sales" : "purchases";
    if (!Object.values(accounts).some((declared) => declared[account])) accounts[table][account] = { accountMainDescription: name };
    const month = String((index % 9) + 4).padStart(2, "0");
    const line = (accountMainID, debitCreditCode) => ({
      entryNumber: `EVERY-${index}`,
      sourceJournalID: "journal",
      postingDate: `2025-${month}-28`,
      accountMainID,
      debitCreditCode,
      amount: 10 + index,
      documentReference: `JNL-EVERY-${index}`,
      detailComment: name,
      documentType: "journal",
      taxCode: "OS",
      taxRate: 0,
    });
    return [
      line(account, "D"),
      line(account === "prepayments-and-accrued-income" ? "accruals-and-deferred-income" : "prepayments-and-accrued-income", "C"),
    ];
  });
  return { book: { ...book, accounts, loans: [LOAN] }, lines: [...lines, ...loanLines, ...entries] };
}
