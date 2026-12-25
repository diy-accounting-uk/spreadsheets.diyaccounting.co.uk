// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// directors-loan.test.js — the directors' loan account statement of a Company
// book, the s455 charge on the loans still owed at the year end, the 30-day
// repayment and new loan match, the beneficial loan above £10,000, and each
// dividend set against the distributable reserves on the day it was declared.
// Precision Code Ltd owes its director £20,000 at the start of the year and
// repays it in instalments; the overdrawn cases replace its director's loan
// lines with ones whose figures are worked by hand below.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData, extractTaxDataFromBook } from "../lib/diya-gl-loader.js";
import { trialBalance } from "../lib/book-queries.js";
import { calculatedResultsFor } from "../bin/export.js";
import { runBookChecks } from "../lib/book-checks.js";
import { setDividend } from "../lib/diya-gl-edits-ltd.js";
import { TOOLS, createSession } from "../lib/mcp/diya-gl-tools.js";
import {
  directorsLoanStatement,
  dividendsAgainstReserves,
  distributableReservesOn,
  rateOn,
  S455_RATES,
  OFFICIAL_RATES,
} from "../lib/directors-loan.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

function precision() {
  const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd", "full"));
  return { book, lines, taxData: extractTaxDataFromBook(book, "ltd") };
}

const touchesLoanAccount = (line) => String(line.accountMainID) === "directors-loan-account" || line["diya-gl:bankCode"] === "DL";

// A payment from the current account to the director (the bank is credited)
// or a receipt from the director (the bank is debited).
function directorBankLine(entryNumber, postingDate, side, amount) {
  return {
    entryNumber,
    "sourceJournalID": "bank",
    postingDate,
    "accountMainID": "current-account",
    "debitCreditCode": side,
    amount,
    "documentType": "bank-statement",
    "documentReference": entryNumber,
    "detailComment": "Director",
    "lineItemComment": side === "C" ? "Loan to director" : "Director repays loan",
    "taxCode": "OS",
    "taxRate": 0,
    "diya-gl:bankCode": "DL",
    "diya-gl:bankAccountID": "current-account",
  };
}

// No director's loan brought forward: £12,000 lent on 10 April 2025 and
// repaid on 10 October 2025, then £6,000 lent again on 20 October 2025 and
// still owed at the 31 March 2026 year end.
function overdrawn() {
  const { book, lines, taxData } = precision();
  const kept = lines.filter((line) => !touchesLoanAccount(line));
  return {
    book,
    taxData,
    lines: [
      ...kept,
      directorBankLine("DLA-1", "2025-04-10", "C", 12000),
      directorBankLine("DLA-2", "2025-10-10", "D", 12000),
      directorBankLine("DLA-3", "2025-10-20", "C", 6000),
    ],
  };
}

const warningOf = (checks, id) => checks.results.find((result) => result.id === id);

describe("the directors' loan account statement", () => {
  it("runs from the opening balance to the account's trial balance closing balance", () => {
    const { book, lines, taxData } = precision();
    const statement = directorsLoanStatement(book, lines, taxData);
    const closing = trialBalance(book, lines, {}).accounts.find((row) => row.account === "directors-loan-account");
    expect(statement.broughtForward).toBe(20000);
    expect(statement.carriedForward).toBeCloseTo(closing.credit - closing.debit, 2);
    let balance = statement.broughtForward;
    for (const row of statement.rows) {
      balance += row.credit - row.debit;
      expect(row.balance).toBeCloseTo(balance, 2);
    }
    expect(statement.owedBy).toBe("company");
    expect(statement.s455.exposed).toBe(false);
    expect(statement.beneficialLoan.every((year) => !year.beneficial)).toBe(true);
  });

  it("charges s455 on the loan still owed at the year end, at the rate for the day it was made", () => {
    const { book, lines, taxData } = overdrawn();
    const statement = directorsLoanStatement(book, lines, taxData);
    expect(statement.carriedForward).toBe(-6000);
    expect(statement.owedBy).toBe("directors");
    expect(statement.s455).toMatchObject({
      overdrawnAtYearEnd: 6000,
      loansInYearOutstanding: 6000,
      broughtForwardOutstanding: 0,
      tax: 2025,
      repayBy: "2026-12-31",
      taxDue: "2027-01-01",
      exposed: true,
    });
    expect(statement.s455.outstanding).toEqual([
      { postingDate: "2025-10-20", entryNumber: "DLA-3", amount: 6000, rate: 0.3375, tax: 2025, repaidByRepayBy: 0, taxStillDue: 2025 },
    ]);
    expect(statement.s455).toMatchObject({ charge: 2025, relief: 0, repaidByRepayBy: 0, linesHeldTo: "2026-06-16" });
  });

  it("relieves the s455 charge by the part repaid after the year end up to the repay-by day", () => {
    const { book, lines, taxData } = overdrawn();
    // 6,000 owed at 31 March 2026 at 33.75% is a 2,025 charge; 4,000 repaid on
    // 30 June 2026 relieves 4,000 x 33.75% = 1,350 and leaves 2,000 x 33.75% = 675.
    const repaid = [...lines, directorBankLine("DLA-4", "2026-06-30", "D", 4000)];
    const { s455 } = directorsLoanStatement(book, repaid, taxData);
    expect(s455).toMatchObject({
      charge: 2025,
      repaidByRepayBy: 4000,
      matchedToNewLoans: 0,
      relief: 1350,
      tax: 675,
      linesHeldTo: "2026-06-30",
      exposed: true,
    });
    expect(s455.outstanding[0]).toMatchObject({ repaidByRepayBy: 4000, taxStillDue: 675 });
    expect(s455.repaymentsAfterYearEnd).toEqual([
      { postingDate: "2026-06-30", entryNumber: "DLA-4", repaid: 4000, matchedToNewLoans: 0, relieves: 4000 },
    ]);
  });

  it("gives no relief for a repayment made after the repay-by day", () => {
    const { book, lines, taxData } = overdrawn();
    const late = [...lines, directorBankLine("DLA-4", "2027-01-01", "D", 6000)];
    expect(directorsLoanStatement(book, late, taxData).s455).toMatchObject({
      charge: 2025,
      relief: 0,
      tax: 2025,
      linesHeldTo: "2026-12-31",
    });
  });

  it("gives no relief for a repayment after the year end that new loans within 30 days match", () => {
    const { book, lines, taxData } = overdrawn();
    const redrawn = [...lines, directorBankLine("DLA-4", "2026-06-30", "D", 6000), directorBankLine("DLA-5", "2026-07-15", "C", 6000)];
    const { s455 } = directorsLoanStatement(book, redrawn, taxData);
    expect(s455).toMatchObject({ charge: 2025, repaidByRepayBy: 0, matchedToNewLoans: 6000, relief: 0, tax: 2025 });
    const laterLoan = redrawn.map((line) => (line.entryNumber === "DLA-5" ? { ...line, postingDate: "2026-08-15" } : line));
    expect(directorsLoanStatement(book, laterLoan, taxData).s455).toMatchObject({
      matchedToNewLoans: 0,
      relief: 2025,
      tax: 0,
      exposed: false,
    });
  });

  it("flags a repayment of £5,000 or more followed within 30 days by a new loan of £5,000 or more", () => {
    const { book, lines, taxData } = overdrawn();
    expect(directorsLoanStatement(book, lines, taxData).bedAndBreakfast).toEqual([
      { postingDate: "2025-10-10", entryNumber: "DLA-2", repaid: 12000, borrowedWithin30Days: 6000, advances: ["DLA-3"] },
    ]);
    const later = lines.map((line) => (line.entryNumber === "DLA-3" ? { ...line, postingDate: "2025-11-10" } : line));
    expect(directorsLoanStatement(book, later, taxData).bedAndBreakfast).toEqual([]);
  });

  it("flags a repayment of £5,000 or more made while £15,000 or more is owed and followed more than 30 days later by new loans", () => {
    const { book, lines } = precision();
    const kept = lines.filter((line) => !touchesLoanAccount(line));
    // 20,000 owed when 6,000 is repaid on 1 June; 6,000 lent again 61 days
    // later on 1 August, outside the 30 days but with no limit under s464ZA(3).
    const repaidWhileOwed = (owed) => [
      ...kept,
      directorBankLine("DLA-1", "2025-04-10", "C", owed),
      directorBankLine("DLA-2", "2025-06-01", "D", 6000),
      directorBankLine("DLA-3", "2025-08-01", "C", 6000),
    ];
    const statement = directorsLoanStatement(book, repaidWhileOwed(20000));
    expect(statement.bedAndBreakfast).toEqual([]);
    expect(statement.repaidWhile15000Owed).toEqual([
      { postingDate: "2025-06-01", entryNumber: "DLA-2", repaid: 6000, owedBefore: 20000, borrowedAfter30Days: 6000, advances: ["DLA-3"] },
    ]);
    expect(statement.s455.charge).toBe(6750);
    expect(directorsLoanStatement(book, repaidWhileOwed(14999)).repaidWhile15000Owed).toEqual([]);
    const smallLoan = repaidWhileOwed(20000).map((line) => (line.entryNumber === "DLA-3" ? { ...line, amount: 4999 } : line));
    expect(directorsLoanStatement(book, smallLoan).repaidWhile15000Owed).toEqual([]);
  });

  it("counts the 9 months to the repay-by day from a month-end year end to the last day of the ninth month", () => {
    const { book, lines } = overdrawn();
    const lentOnce = lines.filter((line) => line.entryNumber !== "DLA-1" && line.entryNumber !== "DLA-2");
    const juneYearEnd = {
      ...book,
      documentInfo: { ...book.documentInfo, periodCoveredStart: "2025-07-01", periodCoveredEnd: "2026-06-30" },
    };
    const { s455 } = directorsLoanStatement(juneYearEnd, lentOnce);
    expect(s455).toMatchObject({ loansInYearOutstanding: 6000, repayBy: "2027-03-31", taxDue: "2027-04-01" });
  });

  it("flags repayments that total £5,000 or more within 30 days and are followed by new loans of £5,000 or more", () => {
    const { book, lines, taxData } = overdrawn();
    const split = [
      ...lines.filter((line) => line.entryNumber !== "DLA-2"),
      directorBankLine("DLA-2a", "2025-10-01", "D", 4000),
      directorBankLine("DLA-2b", "2025-10-10", "D", 4000),
    ];
    expect(directorsLoanStatement(book, split, taxData).bedAndBreakfast).toEqual([
      { postingDate: "2025-10-10", entryNumber: "DLA-2b", repaid: 8000, borrowedWithin30Days: 6000, advances: ["DLA-3"] },
    ]);
  });

  it("works the beneficial loan benefit from each day's balance at the official rate", () => {
    const { book, lines, taxData } = overdrawn();
    const [before, year] = directorsLoanStatement(book, lines, taxData).beneficialLoan;
    expect(before).toMatchObject({ taxYear: "2024-25", largestOwedByDirectors: 0, beneficial: false });
    // 12,000 owed for the 183 days 10 April to 9 October, 6,000 for the 163
    // days 20 October to 31 March, at 3.75% over a 365-day tax year.
    const benefit = ((12000 * 183 + 6000 * 163) * 0.0375) / 365;
    expect(year).toMatchObject({ taxYear: "2025-26", largestOwedByDirectors: 12000, firstOverThreshold: "2025-04-10", beneficial: true });
    expect(year.benefit).toBeCloseTo(benefit, 2);
    expect(year.class1A).toBeCloseTo(benefit * 0.15, 1);
  });

  it("tests each director named on the lines against £10,000 on their own", () => {
    const { book, lines, taxData } = precision();
    const kept = lines.filter((line) => !touchesLoanAccount(line));
    const named = (entryNumber, postingDate, amount, name) => ({
      ...directorBankLine(entryNumber, postingDate, "C", amount),
      detailComment: name,
    });
    const twoOwing6000 = [...kept, named("DLA-1", "2025-04-10", 6000, "Carol Smith"), named("DLA-2", "2025-04-10", 6000, "david  brown")];
    const statement = directorsLoanStatement(book, twoOwing6000, taxData);
    expect(statement.carriedForward).toBe(-12000);
    expect(statement.rows.map((row) => row.director)).toEqual(["Carol Smith", "David Brown"]);
    const year2526 = statement.beneficialLoan.filter((year) => year.taxYear === "2025-26");
    expect(year2526.map((year) => [year.director, year.largestOwedByDirectors, year.beneficial])).toEqual([
      ["Carol Smith", 6000, false],
      ["David Brown", 6000, false],
    ]);
    expect(warningOf(runBookChecks({ book, lines: twoOwing6000, taxData }), "book-ltd-directors-loan-beneficial").result).toBe("pass");

    // Carol owes 12,000 from 10 April 2025 to the 31 March 2026 year end, 356
    // days: 12,000 x 356 x 3.75% / 365 = 438.90. David's 6,000 adds nothing to it.
    const carolOver = [...kept, named("DLA-1", "2025-04-10", 12000, "Carol Smith"), named("DLA-2", "2025-05-01", 6000, "David Brown")];
    const years = directorsLoanStatement(book, carolOver, taxData).beneficialLoan.filter((year) => year.taxYear === "2025-26");
    expect(years[0]).toMatchObject({ director: "Carol Smith", largestOwedByDirectors: 12000, beneficial: true, benefit: 438.9 });
    expect(years[0].class1A).toBeCloseTo(438.9 * 0.15, 1);
    expect(years[1]).toMatchObject({ director: "David Brown", largestOwedByDirectors: 6000, beneficial: false, benefit: 0 });
    const warning = warningOf(runBookChecks({ book, lines: carolOver, taxData }), "book-ltd-directors-loan-beneficial");
    expect(warning.result).toBe("warn");
    expect(warning.actual).toBe(12000);
    expect(warning.consequence).toContain("In tax year 2025-26 Carol Smith owed up to £12,000.00, first above £10,000 on 2025-04-10");
    expect(warning.consequence).toContain("benefit on the days the book holds is about £438.90");
    expect(warning.consequence).not.toContain("David Brown");
  });

  it("gives every line to the one director of a book with one director", () => {
    const { book, lines, taxData } = overdrawn();
    const oneDirector = { ...book, directors: [book.directors[0]] };
    const statement = directorsLoanStatement(oneDirector, lines, taxData);
    expect(new Set(statement.rows.map((row) => row.director))).toEqual(new Set(["Carol Smith"]));
    expect(statement.beneficialLoan.map((year) => year.director)).toEqual(["Carol Smith", "Carol Smith"]);
    expect(statement.beneficialLoan[1]).toMatchObject({ largestOwedByDirectors: 12000, beneficial: true });
  });

  it("holds no benefit while the balance owed stays at £10,000", () => {
    const { book, lines, taxData } = overdrawn();
    const smaller = lines.map((line) => (line.entryNumber === "DLA-1" || line.entryNumber === "DLA-2" ? { ...line, amount: 10000 } : line));
    const year = directorsLoanStatement(book, smaller, taxData).beneficialLoan[1];
    expect(year).toMatchObject({ largestOwedByDirectors: 10000, beneficial: false, benefit: 0 });
  });

  it("takes the s455 and official rates for the day", () => {
    expect(rateOn(S455_RATES, "2022-04-05")).toBe(0.325);
    expect(rateOn(S455_RATES, "2026-04-05")).toBe(0.3375);
    expect(rateOn(S455_RATES, "2026-04-06")).toBe(0.3575);
    expect(rateOn(OFFICIAL_RATES, "2024-04-06")).toBe(0.0225);
    expect(rateOn(OFFICIAL_RATES, "2025-04-06")).toBe(0.0375);
  });
});

describe("the directors' loan warnings", () => {
  it("pass on a book whose directors' loan account stays in credit", () => {
    const checks = runBookChecks(precision());
    for (const id of ["book-ltd-directors-loan-s455", "book-ltd-directors-loan-repaid-and-redrawn", "book-ltd-directors-loan-beneficial"]) {
      expect(warningOf(checks, id).result).toBe("pass");
    }
  });

  it("warn on the loan still owed, the repayment matched against a new loan, and the beneficial loan", () => {
    const checks = runBookChecks(overdrawn());
    const s455 = warningOf(checks, "book-ltd-directors-loan-s455");
    expect(s455.result).toBe("warn");
    expect(s455.actual).toBe(2025);
    expect(s455.consequence).toContain("charges £2,025.00 under CTA 2010 s455 at 33.75%");
    expect(s455.offenders.map((offender) => offender.entryNumber)).toEqual(["DLA-3"]);
    const redrawn = warningOf(checks, "book-ltd-directors-loan-repaid-and-redrawn");
    expect(redrawn.result).toBe("warn");
    expect(redrawn.offenders.map((offender) => offender.entryNumber)).toEqual(["DLA-2", "DLA-3"]);
    const beneficial = warningOf(checks, "book-ltd-directors-loan-beneficial");
    expect(beneficial.result).toBe("warn");
    expect(beneficial.actual).toBe(12000);
  });

  it("warn on a repayment made while £15,000 or more is owed and followed later by new loans, naming s464ZA(3)", () => {
    const { book, lines, taxData } = overdrawn();
    const owed = [
      ...lines.filter((line) => !line.entryNumber.startsWith("DLA-")),
      directorBankLine("DLA-1", "2025-04-10", "C", 20000),
      directorBankLine("DLA-2", "2025-06-01", "D", 6000),
      directorBankLine("DLA-3", "2025-08-01", "C", 6000),
    ];
    const warning = warningOf(runBookChecks({ book, lines: owed, taxData }), "book-ltd-directors-loan-repaid-while-15000-owed");
    expect(warning.result).toBe("warn");
    expect(warning.actual).toBe(1);
    expect(warning.consequence).toContain("The repayment of £6,000.00 on 2025-06-01, made while the directors owed £20,000.00");
    expect(warning.consequence).toContain("CTA 2010 s464ZA(3)");
    expect(warning.offenders.map((offender) => offender.entryNumber)).toEqual(["DLA-2", "DLA-3"]);
    expect(warningOf(runBookChecks(precision()), "book-ltd-directors-loan-repaid-while-15000-owed").result).toBe("pass");
  });

  it("warn on the s455 tax still due after the part repaid by the repay-by day, and pass once it is all repaid", () => {
    const { book, lines, taxData } = overdrawn();
    const part = warningOf(
      runBookChecks({ book, taxData, lines: [...lines, directorBankLine("DLA-4", "2026-06-30", "D", 4000)] }),
      "book-ltd-directors-loan-s455",
    );
    expect(part.result).toBe("warn");
    expect(part.actual).toBe(675);
    expect(part.consequence).toContain("£4,000.00 of it was repaid by 2026-12-31, which relieves £1,350.00 (s458)");
    expect(part.consequence).toContain("£675.00 is due on 2027-01-01");
    const all = warningOf(
      runBookChecks({ book, taxData, lines: [...lines, directorBankLine("DLA-4", "2026-06-30", "D", 6000)] }),
      "book-ltd-directors-loan-s455",
    );
    expect(all.result).toBe("pass");
    expect(all.label).toBe(
      "The loans made to the directors in the year and still owed at the year end were repaid by 2026-12-31, so no s455 tax is due",
    );
  });
});

describe("dividends against the distributable reserves on the day they were declared", () => {
  it("are on the year end the retained profit brought forward plus the year's profit after tax the accounts print", () => {
    const { book, lines, taxData } = precision();
    const results = calculatedResultsFor(book, lines, taxData);
    const [row] = dividendsAgainstReserves(book, lines, taxData);
    expect(row.declaredDate).toBe("2026-03-31");
    expect(row.amount).toBe(15000);
    expect(row.reserves.retainedProfitBroughtForward).toBeCloseTo(results.OpenAccounts.E34, 2);
    expect(row.reserves.available).toBeCloseTo(results.OpenAccounts.E34 + results["PubP&L"].F51, 1);
    expect(row.within).toBe(true);
  });

  it("count a dividend declared earlier as already paid out of the reserves", () => {
    const { book, lines, taxData } = precision();
    const atYearEnd = distributableReservesOn(book, lines, taxData, "2026-03-31");
    const dayAfter = distributableReservesOn(book, lines, taxData, "2026-04-01");
    expect(atYearEnd.dividendsAlreadyDeclared).toBe(0);
    expect(dayAfter.dividendsAlreadyDeclared).toBe(15000);
    expect(dayAfter.available).toBeCloseTo(atYearEnd.available - 15000, 2);
  });

  it("warn on a dividend declared early in the year above the reserves on that day", () => {
    const { book, lines, taxData } = precision();
    const early = setDividend(book, lines, { boardMeetingDate: "2025-04-02", amount: 500000 });
    const [row] = dividendsAgainstReserves(early, lines, taxData);
    expect(row.reserves.taxBasis).toContain("scaled to a whole year");
    expect(row.within).toBe(false);
    expect(row.shortfall).toBeCloseTo(500000 - row.reserves.available, 2);
    const warning = warningOf(runBookChecks({ book: early, lines, taxData }), "book-ltd-dividend-within-reserves-on-declaration");
    expect(warning.result).toBe("warn");
    expect(warning.consequence).toContain("CA 2006 s830");
    const lawful = warningOf(runBookChecks({ book, lines, taxData }), "book-ltd-dividend-within-reserves-on-declaration");
    expect(lawful.result).toBe("pass");
  });

  it("are worked on the members' declaredDate when the dividend names one", () => {
    const { book, lines, taxData } = precision();
    const final = setDividend(book, lines, { boardMeetingDate: "2025-04-02", declaredDate: "2026-03-31", amount: 15000 });
    expect(final.dividends).toEqual([{ declaredDate: "2026-03-31", boardMeetingDate: "2025-04-02", amount: 15000 }]);
    expect(dividendsAgainstReserves(final, lines, taxData)[0].declaredDate).toBe("2026-03-31");
    expect(() => setDividend(book, lines, { boardMeetingDate: "2025-04-02", declaredDate: "2025-04-01", amount: 15000 })).toThrow(
      "on or after the board meeting",
    );
  });
});

describe("the directors_loan and dividend_reserves MCP tools", () => {
  it("answer the statement and the dividends for a Company book and refuse another product's", async () => {
    const { book, lines } = overdrawn();
    const session = createSession();
    const statement = await TOOLS.directors_loan.handler(session, { book, lines });
    expect(statement.s455.tax).toBe(2025);
    const { dividends } = await TOOLS.dividend_reserves.handler(session, { book, lines });
    expect(dividends).toHaveLength(1);
    const taxi = loadDiyaGlData(resolve(ROOT, "examples", "autumn-start-cabs", "taxi"));
    await expect(TOOLS.directors_loan.handler(session, taxi)).rejects.toThrow(
      "directors_loan reads a Company book; the loaded book is taxi",
    );
  });
});
