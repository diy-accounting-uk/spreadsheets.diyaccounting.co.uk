// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// loans.test.js — the Company loan register at amortised cost. Precision Code
// Ltd draws a 10,000.00 bank loan on 1 April 2025 at 6% a year over two
// years, repaid by 24 level monthly instalments in arrears, and pays a 300.00
// arrangement fee, exempt from VAT. The figures below are worked by hand:
// the instalment is 10,000 x 0.005 / (1 - 1.005^-24) = 443.21; the
// contractual balance after eleven instalments is 5,149.58, and the twelfth,
// due on 1 April 2026, is still owed at 31 March 2026 with its month's
// interest, 5,592.79. Under FRS 105 the fee is spread over 24 months, so the
// loan stands at 5,592.79 - 150.00 = 5,442.79 and the year's interest is the
// contractual 468.05 plus 150.00 of fee; under FRS 102 Section 1A the 9,700.00
// received grows at the effective rate, 9.0144% a year, to 5,510.84 with
// 686.11 of interest. Either way the last instalment, 443.21, is all that
// falls due after more than a year.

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
import { journalEntryRegister } from "../lib/journal-accounts.js";
import { vatReturnFromResults } from "../lib/derivations/vat-return.js";
import { savePackageZip } from "../lib/product-workbook.js";
import { readBookSource } from "../lib/diya-gl-interchange.js";
import { PRODUCTS } from "../lib/products.js";
import { contractualPayments, effectiveRate, loanYears, loanYearEndLines, withLoanYearEndLines } from "../lib/loans.js";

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
const FRS105 = { interest: 618.05, closing: 5442.79, dueWithinOneYear: 4999.58 };
const FRS102 = { interest: 686.11, closing: 5510.84, dueWithinOneYear: 5067.64 };

function bankLine(entryNumber, postingDate, side, amount, code = "LCR") {
  return {
    entryNumber,
    "sourceJournalID": "bank",
    postingDate,
    "accountMainID": "1200",
    "debitCreditCode": side,
    amount,
    "documentType": "bank-statement",
    "documentReference": entryNumber,
    "detailComment": LOAN.lender,
    "taxCode": "OS",
    "taxRate": 0,
    "diya-gl:bankCode": code,
    "diya-gl:bankAccountID": "1200",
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
      "accountMainID": "5803",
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
    expect(year.closing - year.dueWithinOneYear).toBeCloseTo(INSTALMENT, 2);
  });

  it("stands at amortised cost under FRS 102 Section 1A: the amount received grown at the effective rate", () => {
    const [year] = loanYears(bookWith("frs102-section-1a"), lines);
    expect(year.closing).toBeCloseTo(FRS102.closing, 2);
    expect(year.interest).toBeCloseTo(FRS102.interest, 2);
    expect(year.dueWithinOneYear).toBeCloseTo(FRS102.dueWithinOneYear, 2);
    expect(year.closing - year.dueWithinOneYear).toBeCloseTo(INSTALMENT, 2);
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
      ["2600", "D", 300],
      ["5803", "C", 300],
      ["bank-interest-paid", "D", FRS105.interest],
      ["2600", "C", FRS105.interest],
      ["2600", "D", FRS105.dueWithinOneYear],
      ["2610", "C", FRS105.dueWithinOneYear],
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
    // The instalments were rounded to the penny: eleven of them overpay the
    // schedule by 0.04, and the journals round to the penny.
    expect(loaned.tb.EJ40 - base.tb.EJ40).toBeCloseTo(-INSTALMENT, 1);
    expect(Math.abs(loaned.tb.EJ91)).toBeLessThanOrEqual(0.01);
  });

  it("shows the loan within one year on E19 and after one year on E30", () => {
    expect(loaned.results.PubBalSht.E19 - base.results.PubBalSht.E19).toBeCloseTo(FRS105.dueWithinOneYear, 2);
    expect(loaned.results.PubBalSht.E30 - base.results.PubBalSht.E30).toBeCloseTo(INSTALMENT, 1);
    expect(loaned.results.PubBalSht.F33).toBeCloseTo(loaned.results.PubBalSht.F39, 2);
  });

  it("writes the journals to the Journals sheet rows", () => {
    const rows = loaned.scenario.journals.filter((row) => String(row.reference).startsWith("YE-LOAN-"));
    expect(rows.map((row) => row.account)).toEqual(["2600", "5803", "bank-interest-paid", "2600", "2600", "2610"]);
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
    expect(balanceOf(balances, "2610") - balanceOf(baseBalances, "2610")).toBeCloseTo(-FRS105.dueWithinOneYear, 2);
    expect(balanceOf(balances, "2600") - balanceOf(baseBalances, "2600")).toBeCloseTo(-INSTALMENT, 1);
    expect(balanceOf(balances, "bank-interest-paid") - balanceOf(baseBalances, "bank-interest-paid")).toBeCloseTo(FRS105.interest, 2);
    expect(balanceOf(balances, "5803") - balanceOf(baseBalances, "5803")).toBeCloseTo(0, 2);
  });

  it("passes every book check, and its lines name a declared loan", () => {
    const { results } = runBookChecks({ book, lines });
    expect(results.filter((r) => r.result === "fail").map((r) => r.id)).toEqual([]);
    expect(checkOf(book, lines, "book-ltd-loan-movements-named").result).toBe("pass");
    const v4 = { ...book, documentInfo: { ...book.documentInfo, "diya-gl:formatVersion": "diya-gl/4" } };
    expect(validateLines(loanLines(), v4).errors).toEqual([]);
    expect(validateLines([{ ...loanLines()[0], "diya-gl:loanID": "LN-NONE" }], v4).errors.join(" ")).toMatch(
      /diya-gl:loanID "LN-NONE" does not match any loans\[\]\.loanID/,
    );
  });

  it("carries the loan into the next year, whose interest starts from the year's closing amount", () => {
    const rolled = rollForward(book, lines, rateData);
    expect(rolled.book.loans).toEqual([LOAN]);
    const [second] = loanYears(rolled.book, rolled.lines);
    expect(second.opening).toBeCloseTo(FRS105.closing, 2);
    expect(second.interest).toBeCloseTo(318.89, 2);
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
