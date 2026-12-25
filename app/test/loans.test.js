// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// loans.test.js — the Company loan register at amortised cost. Precision Code
// Ltd draws a 10,000.00 bank loan on 1 April 2025 at 6% a year over two
// years, repaid by 24 level monthly instalments in arrears, and pays a 300.00
// arrangement fee, exempt from VAT. The figures below are worked by hand:
// the instalment is 10,000 x 0.005 / (1 - 1.005^-24) = 443.21; the
// contractual balance after eleven instalments is 5,564.96, and the twelfth,
// due on 1 April 2026, is still owed at 31 March 2026 with its month's
// interest, 5,592.79. Under FRS 105 the fee is spread over 24 months, so the
// loan stands at 5,592.79 - 150.00 = 5,442.79 and the year's interest is the
// contractual 468.05 plus 150.00 of fee; under FRS 102 Section 1A the 9,700.00
// received grows at the effective rate, 9.0144% a year, to 5,510.84 with
// 686.11 of interest. Either way the lender can require 5,151.79 within
// twelve months: the 5,592.79 owed less the 441.00 left after the
// twenty-third instalment, due on 1 March 2027. The rest of the carrying
// amount, 291.00 under FRS 105 (441.00 less the 150.00 of fee not yet
// spread) and 359.06 under FRS 102 Section 1A, falls due after more than a
// year.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";
import { loadDiyaGlData, diyaGlToScenario, extractTaxDataFromBook } from "../lib/diya-gl-loader.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { calculateLtdTrialBalance } from "../lib/calculators/ltd.js";
import { trialBalance } from "../lib/book-queries.js";
import { yearEndPostings } from "../lib/posting-rules.js";
import { runBookChecks } from "../lib/book-checks.js";
import { validateLines } from "../lib/diya-gl-schema.js";
import { rollForward } from "../lib/diya-gl-roll-forward.js";
import { REGISTER_OWNED_ACCOUNTS, journalEntryRegister } from "../lib/journal-accounts.js";
import { addJournalEntry } from "../lib/diya-gl-edits.js";
import { vatReturnFromResults } from "../lib/derivations/vat-return.js";
import { savePackageZip } from "../lib/product-workbook.js";
import { readBookSource } from "../lib/diya-gl-interchange.js";
import { PRODUCTS } from "../lib/products.js";
import {
  contractualPayments,
  dueWithinOneYear,
  effectiveRate,
  loanAt,
  loanYears,
  loanYearEndLines,
  withLoanYearEndLines,
} from "../lib/loans.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const example = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd", "full"));
const rateData = parseTOML(readFileSync(resolve(ROOT, "app", "data", "ltd-2027.toml"), "utf8"));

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
const INSTALMENT = 443.21;
const CONTRACTUAL_INTEREST = 468.05;
const FRS105 = { interest: 618.05, closing: 5442.79, dueWithinOneYear: 5151.79, afterOneYear: 291.0 };
// The eleven instalments, rounded to the penny, pay 0.04 more than the
// schedule, which leaves the part due after one year that much lower.
const OVERPAID = 0.04;
const FRS102 = { interest: 686.11, closing: 5510.84, dueWithinOneYear: 5151.79, afterOneYear: 359.06 };

function bankLine(entryNumber, postingDate, side, amount, code = "LCR") {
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
    "diya-gl:bankCode": code,
    "diya-gl:bankAccountID": "current-account",
    "diya-gl:loanID": LOAN.loanID,
  };
}

function loanLines() {
  const lines = [
    bankLine("TXN-9100", "2025-04-01", "D", LOAN.principal),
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
  ];
  for (let month = 1; month <= 11; month++) {
    const day = new Date(Date.UTC(2025, 3 + month, 1)).toISOString().slice(0, 10);
    lines.push(bankLine(`TXN-91${String(month + 10)}`, day, "C", INSTALMENT));
  }
  return lines;
}

function bookWith(framework) {
  const book = { ...example.book, loans: [LOAN] };
  if (framework) book.entityInformation = { ...book.entityInformation, "diya-gl:accountsFramework": framework };
  return book;
}

const lines = [...example.lines, ...loanLines()];

function figures(book, bookLines) {
  const taxData = extractTaxDataFromBook(book, "ltd");
  const scenario = diyaGlToScenario(book, bookLines, "ltd");
  const results = calculateFromDiyaGl(book, bookLines, "ltd", taxData, scenario);
  const { trialBalance: tb } = calculateLtdTrialBalance(book, bookLines, taxData, scenario);
  return { results, tb, taxData, scenario };
}

const checkOf = (book, bookLines, id) => runBookChecks({ book, lines: bookLines }).results.find((result) => result.id === id);

describe("the loan arithmetic", () => {
  it("pays a level instalment of 443.21 a month, and the effective rate discounts them to the amount received", () => {
    const { payments, rate } = contractualPayments(LOAN);
    expect(payments).toHaveLength(24);
    expect(rate).toBeCloseTo(0.005, 10);
    expect(payments[0]).toBeCloseTo(INSTALMENT, 2);
    expect(effectiveRate(payments, 9700) * 12).toBeCloseTo(0.090144, 5);
  });

  it("pays the interest each time and the principal with the last on an interest-only loan, and everything at the end on a bullet", () => {
    const interestOnly = contractualPayments({ ...LOAN, repayment: "interest-only", paymentFrequency: "quarterly" }).payments;
    expect(interestOnly).toHaveLength(8);
    expect(interestOnly[0]).toBeCloseTo(150, 6);
    expect(interestOnly[7]).toBeCloseTo(10150, 6);
    const bullet = contractualPayments({ ...LOAN, repayment: "bullet", paymentFrequency: "annually" }).payments;
    expect(bullet.slice(0, 1)).toEqual([0]);
    expect(bullet[1]).toBeCloseTo(11236, 6);
  });

  it("stands at amortised cost under FRS 105: the contractual balance less the fee not yet spread", () => {
    const [year] = loanYears(bookWith(), lines);
    expect(year.opening).toBe(0);
    expect(year.closing).toBeCloseTo(FRS105.closing, 2);
    expect(year.interest).toBeCloseTo(FRS105.interest, 2);
    expect(year.interest - 150).toBeCloseTo(CONTRACTUAL_INTEREST, 2);
    expect(year.dueWithinOneYear).toBeCloseTo(FRS105.dueWithinOneYear, 2);
    expect(year.closing - year.dueWithinOneYear).toBeCloseTo(FRS105.afterOneYear, 2);
  });

  it("stands at amortised cost under FRS 102 Section 1A: the amount received grown at the effective rate", () => {
    const [year] = loanYears(bookWith("frs102-section-1a"), lines);
    expect(year.closing).toBeCloseTo(FRS102.closing, 2);
    expect(year.interest).toBeCloseTo(FRS102.interest, 2);
    expect(year.dueWithinOneYear).toBeCloseTo(FRS102.dueWithinOneYear, 2);
    expect(year.closing - year.dueWithinOneYear).toBeCloseTo(FRS102.afterOneYear, 2);
  });

  it("charges the whole of the interest and the fee over the two years under either framework", () => {
    const total = 24 * contractualPayments(LOAN).payments[0] - LOAN.principal;
    for (const framework of [undefined, "frs102-section-1a"]) {
      const book = bookWith(framework);
      const first = loanYears(book, lines)[0];
      const rolled = { ...book, documentInfo: { ...book.documentInfo, periodCoveredStart: "2026-04-01", periodCoveredEnd: "2027-03-31" } };
      const second = loanYears(rolled, lines)[0];
      expect(second.opening).toBeCloseTo(first.closing, 6);
      expect(first.interest + second.interest).toBeCloseTo(total + LOAN.arrangementFees, 6);
      expect(second.dueWithinOneYear).toBeCloseTo(second.closing, 6);
    }
  });

  it("writes three balanced journals dated the year end: the fee onto the loan, the interest, and the part due within one year", () => {
    const journals = loanYearEndLines(bookWith(), lines);
    expect(journals.map((line) => [line.accountMainID, line.debitCreditCode, line.amount])).toEqual([
      ["long-term-creditors", "D", 300],
      ["interest-payable", "C", 300],
      ["bank-interest-paid", "D", FRS105.interest],
      ["long-term-creditors", "C", FRS105.interest],
      ["long-term-creditors", "D", FRS105.dueWithinOneYear],
      ["loans-due-within-one-year", "C", FRS105.dueWithinOneYear],
    ]);
    expect(new Set(journals.map((line) => line.postingDate))).toEqual(new Set(["2026-03-31"]));
    expect(new Set(journals.map((line) => line.documentReference))).toEqual(new Set(["YE-LOAN-LN-BANK"]));
    expect(journals.every((line) => journalEntryRegister(line, journals) === undefined)).toBe(true);
  });

  it("adds the journals once, and none to a book with no loans", () => {
    const once = withLoanYearEndLines(bookWith(), lines);
    expect(once.length - lines.length).toBe(6);
    expect(withLoanYearEndLines(bookWith(), once)).toBe(once);
    expect(withLoanYearEndLines(example.book, lines)).toBe(lines);
  });

  it("takes off the interest the J lines paid", () => {
    const withInterestPaid = [...lines, bankLine("TXN-9200", "2025-12-01", "C", 100, "J")];
    const interest = loanYearEndLines(bookWith(), withInterestPaid).find((line) => line.accountMainID === "bank-interest-paid");
    expect(interest.amount).toBeCloseTo(FRS105.interest - 100, 2);
  });
});

// One loan of each repayment, carried at the start of 1 April 2026, worked
// by hand from an explicit schedule. Amortising: 12,000.00 at 5% over 36
// monthly instalments from 1 July 2025, 600.00 of fees; eight instalments
// paid and the ninth's month accrued. Interest-only: 20,000.00 at 8% paid
// quarterly over five years from 1 October 2024, 400.00 of fees; under
// FRS 105 the principal with the quarter's 400.00 accrued, less the fees
// not spread after 18 of 60 months, 280.00, is 20,120.00. Bullet: 5,000.00
// at 10% compounded annually over three years from 1 January 2025, 150.00
// of fees; 5,500.00 after the first year, 5,637.50 with three months more,
// less 87.50 of fees not spread, is 5,550.00. Under FRS 102 Section 1A each
// effective rate is the one that discounts the payments to the principal
// less the fees.
describe("carrying amounts worked by hand", () => {
  const day = new Date("2026-04-01T00:00:00Z");
  for (const [loan, frs105, frs102] of [
    [
      {
        loanID: "AM",
        principal: 12000,
        arrangementFees: 600,
        startDate: "2025-07-01",
        termMonths: 36,
        annualRate: 0.05,
        repayment: "amortising",
        paymentFrequency: "monthly",
      },
      9075.89,
      9173.95,
    ],
    [
      {
        loanID: "IO",
        principal: 20000,
        arrangementFees: 400,
        startDate: "2024-10-01",
        termMonths: 60,
        annualRate: 0.08,
        repayment: "interest-only",
        paymentFrequency: "quarterly",
      },
      20120.0,
      20102.89,
    ],
    [
      {
        loanID: "BU",
        principal: 5000,
        arrangementFees: 150,
        startDate: "2025-01-01",
        termMonths: 36,
        annualRate: 0.1,
        repayment: "bullet",
        paymentFrequency: "annually",
      },
      5550.0,
      5539.3,
    ],
  ]) {
    it(`carries the ${loan.repayment} loan at ${frs105.toFixed(2)} under FRS 105 and ${frs102.toFixed(2)} under FRS 102 Section 1A`, () => {
      expect(loanAt(loan, "frs105", day).carryingAmount).toBeCloseTo(frs105, 2);
      expect(loanAt(loan, "frs102-section-1a", day).carryingAmount).toBeCloseTo(frs102, 2);
    });
  }
});

// The part of each loan the lender can require within twelve months of 31
// March 2026, worked by hand from the contractual schedule; it is the same
// under either framework, as the fee not yet spread and the
// effective-interest adjustment stay with the part due after one year.
// Amortising: the instalments of April 2026 to March 2027 repay 9,486.37 -
// 5,555.61 = 3,930.76 of principal, and the first pays the 39.53 of interest
// accrued at the year end: 3,970.29. Interest-only: no principal falls due,
// and the quarter's interest accrued at the year end, paid on 1 April 2026,
// is 400.00. Bullet: nothing falls due before January 2028. The same bullet
// drawn a year earlier falls due on 1 January 2027, so all of it does.
describe("the part due within one year worked by hand", () => {
  const day = new Date("2026-04-01T00:00:00Z");
  for (const [loan, due] of [
    [
      {
        loanID: "AM",
        principal: 12000,
        arrangementFees: 600,
        startDate: "2025-07-01",
        termMonths: 36,
        annualRate: 0.05,
        repayment: "amortising",
        paymentFrequency: "monthly",
      },
      3970.29,
    ],
    [
      {
        loanID: "IO",
        principal: 20000,
        arrangementFees: 400,
        startDate: "2024-10-01",
        termMonths: 60,
        annualRate: 0.08,
        repayment: "interest-only",
        paymentFrequency: "quarterly",
      },
      400.0,
    ],
    [
      {
        loanID: "BU",
        principal: 5000,
        arrangementFees: 150,
        startDate: "2025-01-01",
        termMonths: 36,
        annualRate: 0.1,
        repayment: "bullet",
        paymentFrequency: "annually",
      },
      0,
    ],
    [
      {
        loanID: "BU-LAST",
        principal: 5000,
        arrangementFees: 150,
        startDate: "2024-01-01",
        termMonths: 36,
        annualRate: 0.1,
        repayment: "bullet",
        paymentFrequency: "annually",
      },
      "carrying",
    ],
  ]) {
    for (const framework of ["frs105", "frs102-section-1a"]) {
      it(`${loan.loanID} under ${framework}: ${due === "carrying" ? "the whole carrying amount" : due.toFixed(2)}`, () => {
        const carrying = loanAt(loan, framework, day).carryingAmount;
        expect(dueWithinOneYear(loan, day, carrying)).toBeCloseTo(due === "carrying" ? carrying : due, 2);
      });
    }
  }
});

describe("Precision Code Ltd with the bank loan", () => {
  const base = figures(example.book, example.lines);
  const loaned = figures(bookWith(), lines);
  const book = bookWith();

  it("charges the interest on row 82 and takes the fee off legal and professional", () => {
    expect(loaned.tb.EJ82 - base.tb.EJ82).toBeCloseTo(FRS105.interest, 2);
    expect(loaned.tb.EJ80 - base.tb.EJ80).toBeCloseTo(0, 2);
  });

  it("puts the part due within one year on row 41 and the rest on row 40, and the trial balance still balances", () => {
    expect(loaned.tb.EJ41 - base.tb.EJ41).toBeCloseTo(-FRS105.dueWithinOneYear, 2);
    expect(loaned.tb.EJ40 - base.tb.EJ40).toBeCloseTo(-(FRS105.afterOneYear - OVERPAID), 1);
    expect(Math.abs(loaned.tb.EJ91)).toBeLessThanOrEqual(0.01);
  });

  it("shows the loan within one year on E19 and after one year on E30", () => {
    expect(loaned.results.PubBalSht.E19 - base.results.PubBalSht.E19).toBeCloseTo(FRS105.dueWithinOneYear, 2);
    expect(loaned.results.PubBalSht.E30 - base.results.PubBalSht.E30).toBeCloseTo(FRS105.afterOneYear - OVERPAID, 1);
    expect(loaned.results.PubBalSht.F33).toBeCloseTo(loaned.results.PubBalSht.F39, 2);
  });

  it("writes the journals to the Journals sheet rows", () => {
    const rows = loaned.scenario.journals.filter((row) => String(row.reference).startsWith("YE-LOAN-"));
    expect(rows.map((row) => row.account)).toEqual([
      "long-term-creditors",
      "interest-payable",
      "bank-interest-paid",
      "long-term-creditors",
      "long-term-creditors",
      "loans-due-within-one-year",
    ]);
  });

  it("posts the year end so the book's own trial balance agrees", () => {
    const postings = yearEndPostings(book, lines, loaned.taxData);
    expect(postings.filter((entry) => entry.register === "loans")).toHaveLength(1);
    const balances = trialBalance(book, lines, { yearEndPostings: postings });
    const baseBalances = trialBalance(example.book, example.lines, {
      yearEndPostings: yearEndPostings(example.book, example.lines, base.taxData),
    });
    const balanceOf = (tb, account) => {
      const found = tb.accounts.find((a) => String(a.account) === account);
      return found ? found.debit - found.credit : 0;
    };
    expect(balanceOf(balances, "loans-due-within-one-year") - balanceOf(baseBalances, "loans-due-within-one-year")).toBeCloseTo(
      -FRS105.dueWithinOneYear,
      2,
    );
    expect(balanceOf(balances, "long-term-creditors") - balanceOf(baseBalances, "long-term-creditors")).toBeCloseTo(
      -(FRS105.afterOneYear - OVERPAID),
      1,
    );
    expect(balanceOf(balances, "bank-interest-paid") - balanceOf(baseBalances, "bank-interest-paid")).toBeCloseTo(FRS105.interest, 2);
    expect(balanceOf(balances, "interest-payable") - balanceOf(baseBalances, "interest-payable")).toBeCloseTo(0, 2);
  });

  it("passes every book check, and its lines name a declared loan", () => {
    const { results } = runBookChecks({ book, lines });
    expect(results.filter((r) => r.result === "fail").map((r) => r.id)).toEqual([]);
    expect(checkOf(book, lines, "book-ltd-loan-movements-named").result).toBe("pass");
    const v5 = { ...book, documentInfo: { ...book.documentInfo, "diya-gl:formatVersion": "diya-gl/5" } };
    expect(validateLines(loanLines(), v5).errors).toEqual([]);
    expect(validateLines([{ ...loanLines()[0], "diya-gl:loanID": "LN-NONE" }], v5).errors.join(" ")).toMatch(
      /diya-gl:loanID "LN-NONE" does not match any loans\[\]\.loanID/,
    );
  });

  it("counts none of the arrangement fee as loan interest in administrative expenses", () => {
    const id = "book-ltd-loan-interest-in-administrative-expenses";
    expect(checkOf(book, lines, id).actual).toBeCloseTo(checkOf(example.book, example.lines, id).actual, 2);
    expect(checkOf(book, lines, id).offenders.map((offender) => offender.entryNumber)).not.toContain("TXN-9101");
  });

  it("carries the loan into the next year, whose interest starts from the year's closing amount", () => {
    const rolled = rollForward(book, lines, rateData);
    expect(rolled.book.loans).toEqual([LOAN]);
    const [second] = loanYears(rolled.book, rolled.lines);
    expect(second.opening).toBeCloseTo(FRS105.closing, 2);
    expect(second.interest).toBeCloseTo(318.89, 2);
  });
});

describe("book-ltd-vat-code-not-applied on a loan's fee", () => {
  const book = bookWith();

  it("leaves out the fee, which the package takes as exempt whatever its code", () => {
    const id = "book-ltd-vat-code-not-applied";
    const offenders = (bookLines) => checkOf(book, bookLines, id).offenders.map((offender) => offender.entryNumber);
    expect(offenders(lines)).not.toContain("TXN-9101");
    expect(offenders(lines)).toEqual(offenders(example.lines));
  });
});

describe("a journal on loans due within one year", () => {
  const moved = (account) =>
    [
      [account, "D"],
      ["long-term-creditors", "C"],
    ].map(([accountMainID, debitCreditCode]) => ({
      entryNumber: `OWN-${accountMainID}-${debitCreditCode}`,
      sourceJournalID: "journal",
      postingDate: "2025-08-20",
      accountMainID,
      debitCreditCode,
      amount: 640,
      documentType: "journal",
      documentReference: "JNL-OWN",
      detailComment: "Loan repayments put back beyond one year",
      taxCode: "OS",
      taxRate: 0,
    }));
  const takesJournals = "book-journal-account-takes-journals";

  it.each([
    ["with no loan in the register", example.book, example.lines],
    ["beside a loan in the register", bookWith(), lines],
  ])("moves row 41 and the published creditors, %s", (_, book, bookLines) => {
    const before = figures(book, bookLines);
    const after = figures(book, [...bookLines, ...moved("loans-due-within-one-year")]);
    expect(after.tb.EJ41 - before.tb.EJ41).toBeCloseTo(640, 2);
    expect(after.tb.EJ40 - before.tb.EJ40).toBeCloseTo(-640, 2);
    expect(after.tb.EJ91).toBeCloseTo(before.tb.EJ91, 2);
    expect(after.results.PubBalSht.E19 - before.results.PubBalSht.E19).toBeCloseTo(-640, 2);
    expect(after.results.PubBalSht.F33).toBeCloseTo(after.results.PubBalSht.F39, 2);
    const postings = trialBalance(book, [...bookLines, ...moved("loans-due-within-one-year")]).accounts.find(
      (row) => String(row.account) === "loans-due-within-one-year",
    );
    const posted = trialBalance(book, bookLines).accounts.find((row) => String(row.account) === "loans-due-within-one-year");
    expect(postings.debit - postings.credit - (posted ? posted.debit - posted.credit : 0)).toBeCloseTo(640, 2);
  });

  it("names the journal behind row 41 and the published creditors", () => {
    const withJournal = [...example.lines, ...moved("loans-due-within-one-year")];
    const attribution = {};
    const taxData = extractTaxDataFromBook(example.book, "ltd");
    const scenario = diyaGlToScenario(example.book, withJournal, "ltd");
    calculateFromDiyaGl(example.book, withJournal, "ltd", taxData, scenario, { attribution });
    expect([...attribution.TrialBalance.EJ41]).toContain("OWN-loans-due-within-one-year-D");
    expect([...attribution.PubBalSht.E19]).toContain("OWN-loans-due-within-one-year-D");
  });

  it("raises no warning, and one on each account that a register alone gives its figure still does", () => {
    const warnedOf = (account) =>
      checkOf(example.book, [...example.lines, ...moved(account)], takesJournals)
        .offenders.map((offender) => offender.entryNumber)
        .filter((entryNumber) => entryNumber.startsWith("OWN-"));
    expect(warnedOf("loans-due-within-one-year")).toEqual([]);
    for (const account of Object.keys(REGISTER_OWNED_ACCOUNTS)) {
      expect(warnedOf(account).sort(), account).toEqual([`OWN-${account}-D`, "OWN-long-term-creditors-C"].sort());
    }
  });

  it("is taken as a journal entry in a book that declares the account", () => {
    const { capital, ...accounts } = example.book.accounts;
    const liabilities = { ...accounts.liabilities, "loans-due-within-one-year": { accountMainDescription: "Loans due within one year" } };
    const book = { ...example.book, accounts: { ...accounts, capital, liabilities } };
    const entry = moved("loans-due-within-one-year").map(
      ({ sourceJournalID, documentType, documentReference, detailComment, ...line }) => line,
    );
    const added = addJournalEntry(book, example.lines, {
      lines: entry,
      documentReference: "JNL-OWN",
      reason: "Repayments put back",
      entryType: "adjusting",
    });
    expect(added.filter((line) => line.documentReference === "JNL-OWN").map((line) => line.accountMainID)).toEqual([
      "loans-due-within-one-year",
      "long-term-creditors",
    ]);
  });
});

describe("book-ltd-loan-movements-named", () => {
  const book = bookWith();

  it("warns when an instalment is missing from the bank lines", () => {
    const missing = lines.filter((line) => line.entryNumber !== "TXN-9115");
    const result = checkOf(book, missing, "book-ltd-loan-movements-named");
    expect(result.result).toBe("warn");
    expect(result.consequence).toMatch(/LN-BANK paid 4432\.10 on LCR and J lines where its terms ask 4875\.27/);
  });

  it("warns when the principal is drawn short", () => {
    const short = lines.map((line) => (line.entryNumber === "TXN-9100" ? { ...line, amount: 9000 } : line));
    const result = checkOf(book, short, "book-ltd-loan-movements-named");
    expect(result.result).toBe("warn");
    expect(result.consequence).toMatch(/drawn 9000\.00 on LCR lines where its terms draw 10000\.00/);
  });

  it("warns when the purchase lines charge a fee its terms do not", () => {
    const dearer = lines.map((line) => (line.entryNumber === "TXN-9101" ? { ...line, amount: 400 } : line));
    const result = checkOf(book, dearer, "book-ltd-loan-movements-named");
    expect(result.result).toBe("warn");
    expect(result.consequence).toMatch(/charged 400\.00 in fees on purchase lines where its terms charge 300\.00/);
  });

  it("passes a book with no loans", () => {
    expect(checkOf(example.book, example.lines, "book-ltd-loan-movements-named").result).toBe("pass");
  });
});

describe("the arrangement fee is exempt from VAT", () => {
  const book = bookWith();
  const withVat = lines.map((line) => (line.entryNumber === "TXN-9101" ? { ...line, taxCode: "S", taxRate: 0.2 } : line));

  it("book-ltd-loan-fee-vat passes an exempt fee and warns on a fee posted with VAT", () => {
    expect(checkOf(book, lines, "book-ltd-loan-fee-vat").result).toBe("pass");
    const result = checkOf(book, withVat, "book-ltd-loan-fee-vat");
    expect(result.result).toBe("warn");
    expect(result.offenders.map((o) => o.entryNumber)).toEqual(["TXN-9101"]);
    expect(checkOf(example.book, example.lines, "book-ltd-loan-fee-vat").result).toBe("pass");
  });

  it("takes the fee gross on the Purchases sheet with no input VAT, even when its line says standard rated", () => {
    for (const feeLines of [lines, withVat]) {
      const scenario = diyaGlToScenario(book, feeLines, "ltd");
      const fee = Object.values(scenario.purchases)
        .flat()
        .find((tx) => tx.reference === "PUR-LOAN-FEE");
      expect(fee).toMatchObject({ amount: 300, vat_exempt: true });
      const taxData = extractTaxDataFromBook(book, "ltd");
      const results = calculateFromDiyaGl(book, feeLines, "ltd", taxData, scenario);
      const april = results["Purchases.xlsx!Apr"];
      const base = calculateFromDiyaGl(example.book, example.lines, "ltd", taxData, diyaGlToScenario(example.book, example.lines, "ltd"))[
        "Purchases.xlsx!Apr"
      ];
      expect(april.G1 - base.G1).toBeCloseTo(0, 6);
      expect(april.H1 - base.H1).toBeCloseTo(300, 6);
    }
  });

  it("keeps the fee out of VAT box 4 and puts it in box 7 at its whole amount", () => {
    const taxData = extractTaxDataFromBook(book, "ltd");
    const quarter = (bookIn, feeLines) =>
      vatReturnFromResults(
        bookIn,
        feeLines,
        taxData,
        calculateFromDiyaGl(bookIn, feeLines, "ltd", taxData, diyaGlToScenario(bookIn, feeLines, "ltd")),
        {
          periodEnd: "2025-06-30",
        },
      );
    const { boxes: base, workbookBoxes: baseWorkbook } = quarter(example.book, example.lines);
    for (const feeLines of [lines, withVat]) {
      const { boxes, workbookBoxes } = quarter(book, feeLines);
      expect(boxes.box4 - base.box4).toBeCloseTo(0, 2);
      expect(boxes.box7 - base.box7).toBe(300);
      expect(workbookBoxes.box4 - baseWorkbook.box4).toBeCloseTo(0, 2);
      expect(workbookBoxes.box7 - baseWorkbook.box7).toBe(300);
    }
  });
});

describe("the loan register in the package", () => {
  it("is written to the Loans sheet and read back, and the year-end journals are rebuilt from it", async () => {
    const book = bookWith();
    const { zip, filename } = await savePackageZip(book, lines);
    const source = await readBookSource(zip, filename, { products: PRODUCTS });
    expect(source.book.loans).toEqual([LOAN]);
    expect(source.lines.filter((line) => String(line.documentReference ?? "").startsWith("YE-LOAN-"))).toEqual([]);
    const rebuilt = loanYearEndLines(source.book, source.lines).map((line) => [line.accountMainID, line.debitCreditCode, line.amount]);
    const original = loanYearEndLines(book, lines).map((line) => [line.accountMainID, line.debitCreditCode, line.amount]);
    expect(rebuilt).toEqual(original);
  }, 180000);
});
