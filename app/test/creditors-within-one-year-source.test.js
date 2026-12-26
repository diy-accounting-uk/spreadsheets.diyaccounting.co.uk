// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// creditors-within-one-year-source.test.js — TrialBalance row 41 (PubBalSht
// E19) holds three things at once: the hire purchase part due within one year
// (HPfinance M2), the finance lease part (Leases AC15) and the loan part
// (the register's year-end journal on loans due within one year). A small company files the loan
// part as bank loans and overdrafts and the hire purchase and lease parts as
// other creditors. Precision Code Ltd with its two hire purchase agreements,
// a printer lease and a bank loan holds all three.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData, diyaGlToScenario, extractTaxDataFromBook } from "../lib/diya-gl-loader.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { accountsFacts } from "../lib/accounts-facts.js";
import { loanYears } from "../lib/loans.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const example = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd", "full"));

const PRINTER = {
  leaseID: "LS-PRINTER",
  description: "Office printer",
  assetClass: "computerTechnology",
  commencementDate: "2025-04-10",
  termMonths: 36,
  payment: 150,
  paymentFrequency: "quarterly",
  paymentTiming: "advance",
  discountRate: 0.08,
  classification: "finance",
};
const LOAN = {
  loanID: "LN-BANK",
  lender: "High street bank",
  principal: 10000,
  arrangementFees: 300,
  startDate: "2025-04-01",
  termMonths: 24,
  annualRate: 0.06,
  repayment: "amortising",
  paymentFrequency: "monthly",
};

function loanBankLine(entryNumber, postingDate, side, amount) {
  return {
    entryNumber,
    "sourceJournalID": "bank",
    postingDate,
    "accountMainID": "current-account",
    "debitCreditCode": side,
    amount,
    "documentType": "bank-statement",
    "documentReference": entryNumber,
    "detailComment": LOAN.lender,
    "taxCode": "OS",
    "taxRate": 0,
    "diya-gl:bankCode": "LCR",
    "diya-gl:bankAccountID": "current-account",
    "diya-gl:loanID": LOAN.loanID,
  };
}

const loanLines = [
  loanBankLine("TXN-9100", "2025-04-01", "D", LOAN.principal),
  {
    "entryNumber": "TXN-9101",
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
  ...Array.from({ length: 11 }, (_, index) => {
    const day = new Date(Date.UTC(2025, 4 + index, 1)).toISOString().slice(0, 10);
    return loanBankLine(`TXN-91${index + 11}`, day, "C", 443.21);
  }),
];

function figuresOf(book, lines) {
  const taxData = extractTaxDataFromBook(book, "ltd");
  const results = calculateFromDiyaGl(book, lines, "ltd", taxData, diyaGlToScenario(book, lines, "ltd"));
  return { results, facts: accountsFacts(results) };
}

const leaseLines = example.lines.map((line) =>
  String(line.accountMainID) === "leasing-charges" ? { ...line, "diya-gl:leaseID": PRINTER.leaseID } : line,
);

describe("the part of creditors due within one year, by its source", () => {
  const holdingAll = figuresOf({ ...example.book, leases: [PRINTER], loans: [LOAN] }, [...leaseLines, ...loanLines]);
  const hirePurchaseAndLease = figuresOf({ ...example.book, leases: [PRINTER] }, leaseLines);
  const [loan] = loanYears({ ...example.book, loans: [LOAN] }, [...example.lines, ...loanLines]);

  it("holds the hire purchase, the lease and the loan on row 41 together", () => {
    const { results } = holdingAll;
    const leasePart = results["Fixedassets.xlsx!Leases"].AC15;
    expect(results["Fixedassets.xlsx!HPfinance"].M2).toBeCloseTo(11350, 2);
    expect(leasePart).toBeGreaterThan(0);
    expect(loan.dueWithinOneYear).toBeGreaterThan(0);
    expect(-results.TrialBalance.EJ41).toBeCloseTo(11350 + leasePart + loan.dueWithinOneYear, 2);
  });

  it("files the loan's part as bank loans and overdrafts, and the hire purchase and lease parts as other creditors", () => {
    const { results, facts } = holdingAll;
    expect(facts.frs102.bankLoansOverdrafts.value).toBeCloseTo(loan.dueWithinOneYear, 2);
    expect(facts.frs102.otherCreditors.value).toBeCloseTo(11350 + results["Fixedassets.xlsx!Leases"].AC15, 2);
  });

  it("files the hire purchase and the lease as other creditors when the book holds no loan", () => {
    const { results, facts } = hirePurchaseAndLease;
    expect(facts.frs102.bankLoansOverdrafts.value).toBe(0);
    expect(facts.frs102.otherCreditors.value).toBeCloseTo(11350 + results["Fixedassets.xlsx!Leases"].AC15, 2);
  });

  it("leaves the creditors due within one year on the micro-entity line whole", () => {
    const { facts } = holdingAll;
    const parts = [
      "bankLoansOverdrafts",
      "tradeCreditors",
      "corporationTax",
      "taxationSocialSecurity",
      "otherCreditors",
      "amountsOwedToDirectors",
    ];
    const total = parts.reduce((sum, line) => sum + facts.frs102[line].value, 0);
    expect(total).toBeCloseTo(facts.frs105.creditorsWithinOneYear.value, 2);
  });
});
