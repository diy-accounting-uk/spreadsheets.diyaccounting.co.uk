// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// prior-year.test.js — a Company book states the previous year in
// diya-gl:priorYear: its period, where the figures came from, its average
// number of employees and its profit and loss account line by line as the
// previous year's block on OpenAccounts holds it (rows 43 to 84). The
// published profit and loss account prints it in column B beside the year's
// own (Companies Act 2006 Schedule 1 paragraph 7, FRS 105 3.7, FRS 102
// 1A.10). Rolling Precision Code Ltd forward writes it from the year rolled;
// a book started from the register takes the filed figures; the package
// carries it; the roll forward's own check and the period warning each flip
// on one input.

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";
import { loadDiyaGlData, diyaGlToScenario, extractTaxDataFromBook } from "../lib/diya-gl-loader.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { runBookChecks } from "../lib/book-checks.js";
import { rollForward, rollForwardChecks } from "../lib/diya-gl-roll-forward.js";
import { deriveCompanyTax } from "../lib/derivations/index.js";
import { loanYears, withLoanYearEndLines } from "../lib/loans.js";
import { validateBook } from "../lib/diya-gl-schema.js";
import { savePackageZip } from "../lib/product-workbook.js";
import { readBookSource } from "../lib/diya-gl-interchange.js";
import { PRODUCTS } from "../lib/products.js";
import { accountsFacts, averageEmployees } from "../lib/accounts-facts.js";
import { buildBookFromRegister } from "../lib/diya-gl-register-book.js";
import { mapIxbrlAccounts } from "../lib/ixbrl-accounts.js";
import { createMethods } from "../lib/mcp/server.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..", "..");
const example = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd", "full"));
const rateData = parseTOML(readFileSync(resolve(ROOT, "app", "data", "ltd-2027.toml"), "utf8"));
const fixture = (name) => readFileSync(resolve(HERE, "fixtures", "ixbrl", name));

function results(book, lines) {
  const taxData = extractTaxDataFromBook(book, "ltd");
  return calculateFromDiyaGl(book, lines, "ltd", taxData, diyaGlToScenario(book, lines, "ltd"));
}

async function report(book, lines) {
  const response = await createMethods()["tools/call"]({ name: "report", arguments: { book, lines } });
  return response.structuredContent.report;
}

const checkOf = (book, lines, id) => runBookChecks({ book, lines }).results.find((result) => result.id === id);
// The previous year's column keeps what the company owed the directors as due
// after more than one year; the year's own accounts have it within one year.
const directorsLoanDifference = (old) => {
  const owed = old.frs102.amountsOwedToDirectors.value;
  return { creditorsWithinOneYear: -owed, creditorsAfterOneYear: owed };
};
const values = (facts) => Object.fromEntries(Object.entries(facts).map(([line, fact]) => [line, fact.value]));

const CREDITOR_LINES = {
  frs105: ["creditorsWithinOneYear", "creditorsAfterOneYear"],
  frs102: ["bankLoansOverdrafts", "tradeCreditors", "corporationTax", "taxationSocialSecurity", "otherCreditors", "creditorsAfterOneYear"],
};

// What the accounts to file take the tax lines of the workbook by, on each published line.
async function taxDifferences(book, lines) {
  const { accounts } = await deriveCompanyTax(book, lines);
  const owed = accounts.corporationTaxCreditor.difference;
  const profit = accounts.profitAfterTax.difference;
  return {
    accounts,
    frs105: { creditorsWithinOneYear: owed, profit },
    frs102: { corporationTax: owed, tax: accounts.taxOnProfit.difference, profit },
  };
}

const tax = await taxDifferences(example.book, example.lines);
const rolled = rollForward(example.book, example.lines, rateData);
const before = results(example.book, example.lines);
const after = results(rolled.book, rolled.lines);

describe("rolling Precision Code Ltd forward", () => {
  it("states the year rolled as the previous year, with its average of three employees", () => {
    const priorYear = rolled.book["diya-gl:priorYear"];
    expect(priorYear).toMatchObject({ periodStart: "2025-04-01", periodEnd: "2026-03-31", source: "rolled", averageEmployees: 3 });
    expect(priorYear.profitAndLoss).toMatchObject({ salesTurnover: 339200, dividends: 15000, corporationTax: 31774.9 });
    expect(priorYear.profitAndLoss.corporationTax).toBeCloseTo(tax.accounts.taxOnProfit.amount, 2);
    expect(tax.accounts.taxOnProfit.difference).toBeCloseTo(0, 2);
    expect(validateBook(rolled.book).valid).toBe(true);
  });

  it("prints the year rolled in column B: each subtotal equals the old year's column F, on the tax its accounts have", () => {
    const old = before["PubP&L"];
    const next = after["PubP&L"];
    const difference = {
      F50: tax.accounts.taxOnProfit.difference,
      F51: tax.accounts.profitAfterTax.difference,
      F54: tax.accounts.retainedProfitForTheYear.difference,
    };
    for (const [rolledCell, priorCell] of [
      ["B9", "F9"],
      ["B16", "F16"],
      ["B18", "F18"],
      ["B44", "F44"],
      ["B46", "F46"],
      ["B49", "F49"],
      ["B50", "F50"],
      ["B51", "F51"],
      ["B52", "F52"],
      ["B54", "F54"],
    ]) {
      expect(next[rolledCell], rolledCell).toBeCloseTo(old[priorCell] + (difference[priorCell] ?? 0), 2);
    }
  });

  it("takes the previous year's closing stock from the year's opening stock", () => {
    expect(after.OpenAccounts.E48).toBe(after.OpenAccounts.E15);
    expect(after.OpenAccounts.E48).toBeCloseTo(before.PubBalSht.E10, 2);
  });

  it("gives the rolled book's previous year the old book's own profit and loss lines, both standards", () => {
    const old = accountsFacts(before);
    const next = accountsFacts(after);
    expect(Object.keys(next.priorYear.frs105).filter((line) => !CREDITOR_LINES.frs105.includes(line))).toEqual(["turnover", "profit"]);
    for (const standard of ["frs105", "frs102"]) {
      for (const [line, fact] of Object.entries(next.priorYear[standard])) {
        if (CREDITOR_LINES[standard].includes(line)) continue;
        expect(fact.value, `${standard} ${line}`).toBeCloseTo(old[standard][line].value + (tax[standard][line] ?? 0), 2);
        expect(fact.concept).toBe(old[standard][line].concept);
      }
    }
  });

  it("gives the rolled book's previous year the creditors split the old year closed on, in both columns", () => {
    const old = accountsFacts(before);
    const next = accountsFacts(after);
    // The 11,350 of hire purchase due within one year: it closes within one year, so it opens within one year.
    expect(old.frs102.otherCreditors.value).toBe(11350);
    expect(rolled.book.openingBalances.longTermCreditors).toBe(45000);
    for (const standard of ["frs105", "frs102"]) {
      for (const line of CREDITOR_LINES[standard]) {
        const fact = next.priorYear[standard][line];
        expect(fact, `${standard} ${line}`).toBeDefined();
        expect(fact.value, `${standard} ${line}`).toBeCloseTo(
          old[standard][line].value + (tax[standard][line] ?? 0) + (directorsLoanDifference(old)[line] ?? 0),
          1,
        );
        expect(fact.concept).toBe(old[standard][line].concept);
        expect(fact.dimension).toBe(old[standard][line].dimension);
        expect(fact.member).toBe(old[standard][line].member);
      }
    }
    expect(next.priorYear.frs105.creditorsAfterOneYear.value).toBeCloseTo(46650, 2);
    expect(next.priorYear.frs102.otherCreditors.value).toBeCloseTo(11350, 2);
  });

  describe("with a bank loan", () => {
    // 10,000.00 at 6% over 24 months from 1 April 2025, eleven monthly
    // payments of 443.21 made in the year. At 31 March 2026 the twelve
    // payments due by 31 March 2027 repay 5,151.79 of the balance.
    const LOAN = {
      loanID: "LN-BANK",
      lender: "High street bank",
      principal: 10000,
      arrangementFees: 0,
      startDate: "2025-04-01",
      termMonths: 24,
      annualRate: 0.06,
      repayment: "amortising",
      paymentFrequency: "monthly",
    };
    const loanLine = (entryNumber, postingDate, side, amount) => ({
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
    });
    const book = { ...example.book, loans: [LOAN] };
    const lines = [
      ...example.lines,
      loanLine("TXN-9100", "2025-04-01", "D", LOAN.principal),
      ...Array.from({ length: 11 }, (_, index) =>
        loanLine(`TXN-91${index + 11}`, new Date(Date.UTC(2025, 4 + index, 1)).toISOString().slice(0, 10), "C", 443.21),
      ),
    ];
    const rolledWithLoan = rollForward(book, lines, rateData);
    const old = accountsFacts(results(book, lines));
    const next = accountsFacts(results(rolledWithLoan.book, rolledWithLoan.lines));

    it("files the old year's 5,151.79 loan part as bank loans in both years", () => {
      expect(old.frs102.bankLoansOverdrafts.value).toBeCloseTo(5151.79, 2);
      expect(next.priorYear.frs102.bankLoansOverdrafts.value).toBeCloseTo(5151.79, 2);
      expect(rolledWithLoan.book.openingBalances.loansDueWithinOneYear).toBeCloseTo(5151.79, 2);
    });

    it("gives the rolled book's previous year the creditors split the old year closed on, in both columns", async () => {
      const loanTax = await taxDifferences(book, lines);
      for (const standard of ["frs105", "frs102"]) {
        for (const line of CREDITOR_LINES[standard]) {
          expect(next.priorYear[standard][line].value, `${standard} ${line}`).toBeCloseTo(
            old[standard][line].value + (loanTax[standard][line] ?? 0) + (directorsLoanDifference(old)[line] ?? 0),
            1,
          );
        }
      }
      expect(next.priorYear.frs105.creditorsWithinOneYear.value).toBeCloseTo(
        69954.59 + loanTax.accounts.corporationTaxCreditor.difference,
        1,
      );
      expect(next.priorYear.frs105.creditorsAfterOneYear.value).toBeCloseTo(47090.95, 2);
    });

    it("closes the rolled year's loan part on its own year's figure, the opening part returned to the loan", () => {
      const closing = accountsFacts(results(rolledWithLoan.book, withLoanYearEndLines(rolledWithLoan.book, rolledWithLoan.lines)));
      const [year] = loanYears(rolledWithLoan.book, rolledWithLoan.lines);
      expect(closing.frs102.bankLoansOverdrafts.value).toBeCloseTo(year.dueWithinOneYear, 2);
      // The last payment falls in April 2027, so the whole balance is due within one year.
      expect(year.closing).toBeGreaterThan(0);
      expect(year.dueWithinOneYear).toBeCloseTo(year.closing, 2);
    });
  });

  it("ties column B to the old year's column F in the roll forward's own check", async () => {
    const checks = rollForwardChecks({
      priorBook: example.book,
      priorLines: example.lines,
      priorReport: await report(example.book, example.lines),
      rolledBook: rolled.book,
      rolledReport: await report(rolled.book, rolled.lines),
      rolledLines: rolled.lines,
    });
    const priorYearChecks = checks.filter((check) => check.key.startsWith("cell/Financialaccounts.xlsx!PubP&L!B"));
    expect(priorYearChecks).toHaveLength(10);
    expect(priorYearChecks.filter((check) => check.result !== "pass")).toEqual([]);
  }, 120000);

  it("fails exactly the subtotals a corrupted turnover line moves", async () => {
    const corrupted = structuredClone(rolled.book);
    corrupted["diya-gl:priorYear"].profitAndLoss.salesTurnover += 100;
    const checks = rollForwardChecks({
      priorBook: example.book,
      priorLines: example.lines,
      priorReport: await report(example.book, example.lines),
      rolledBook: corrupted,
      rolledReport: await report(corrupted, rolled.lines),
      rolledLines: rolled.lines,
    });
    expect(checks.filter((check) => check.result === "fail").map((check) => check.key.split("!").pop())).toEqual([
      "B9",
      "B18",
      "B46",
      "B49",
      "B51",
      "B54",
    ]);
  }, 120000);

  it("takes the average number of employees filed with the year's accounts when the book records the filing", () => {
    const filed = structuredClone(example.book);
    filed["diya-gl:filings"] = [
      {
        kind: "accounts",
        periodStart: "2025-04-01",
        periodEnd: "2026-03-31",
        filedDate: "2026-06-30",
        figures: { turnover: 341283, averageEmployees: 4 },
      },
    ];
    expect(rollForward(filed, example.lines, rateData).book["diya-gl:priorYear"].averageEmployees).toBe(4);
  });

  it("writes the previous year to the package's OpenAccounts block and reads it back", async () => {
    const { zip, filename } = await savePackageZip(rolled.book, rolled.lines);
    const source = await readBookSource(zip, filename, { products: PRODUCTS });
    const read = source.book["diya-gl:priorYear"];
    expect(read).toMatchObject({ periodStart: "2025-04-01", periodEnd: "2026-03-31", source: "entered" });
    for (const [key, value] of Object.entries(rolled.book["diya-gl:priorYear"].profitAndLoss)) {
      expect(read.profitAndLoss[key], key).toBeCloseTo(value, 6);
    }
  }, 120000);
});

describe("a book with no previous year", () => {
  it("has no previous year's lines and prints nil in column B", () => {
    expect(example.book["diya-gl:priorYear"]).toBeUndefined();
    expect(accountsFacts(before).priorYear).toBeUndefined();
    expect(before.OpenAccounts.E48).toBe(0);
    for (const cell of ["B9", "B16", "B44", "B49", "B54"]) expect(before["PubP&L"][cell], cell).toBe(0);
  });

  it("validates as every existing book does, and the schema refuses a line the block does not hold", () => {
    for (const path of ["precision-code-ltd/full", "brickwork-pro/ltd-vat", "brickwork-pro/ltd-nonvat"]) {
      expect(validateBook(loadDiyaGlData(resolve(ROOT, "examples", path)).book).valid, path).toBe(true);
    }
    const unknown = structuredClone(rolled.book);
    unknown["diya-gl:priorYear"].profitAndLoss.closingStock = 1;
    expect(validateBook(unknown).valid).toBe(false);
  });
});

describe("averageEmployees", () => {
  const payroll = (month, person) => ({
    "sourceJournalID": "payroll",
    "postingDate": `${month}-28`,
    "accountMainID": "fixed-asset-purchases",
    "debitCreditCode": "D",
    "amount": 1000,
    "detailComment": person,
    "diya-gl:employeeID": person,
  });

  it("averages the people with a payroll line month by month over the period", () => {
    const months = [
      "2025-04",
      "2025-05",
      "2025-06",
      "2025-07",
      "2025-08",
      "2025-09",
      "2025-10",
      "2025-11",
      "2025-12",
      "2026-01",
      "2026-02",
      "2026-03",
    ];
    const lines = [
      ...months.flatMap((month) => [payroll(month, "EMP001"), payroll(month, "EMP002")]),
      ...months.slice(0, 6).map((month) => payroll(month, "EMP003")),
      payroll("2025-04", "EMP001"),
    ];
    expect(averageEmployees(example.book, lines)).toBe(2.5);
  });

  it("is nil for a book with no payroll", () => {
    expect(averageEmployees(example.book, [])).toBe(0);
  });
});

describe("a book started from the register", () => {
  it("takes the filed profit and loss account and the filed average number of employees", async () => {
    const lastAccounts = mapIxbrlAccounts(fixture("diya-2025-accounts.xhtml"), { companyNumber: "06846849", periodEnd: "2025-03-31" });
    const { book } = await buildBookFromRegister({
      profile: {
        companyNumber: "06846849",
        companyName: "DIY ACCOUNTING LIMITED",
        dateOfCreation: "2009-03-13",
        accountsNextPeriodStart: "2025-04-01",
        accountsNextPeriodEnd: "2026-03-31",
        accountsLastPeriodEnd: "2025-03-31",
      },
      lastAccounts,
    });
    expect(book["diya-gl:priorYear"]).toMatchObject({
      periodEnd: "2025-03-31",
      source: "filed",
      averageEmployees: lastAccounts.averageEmployees,
    });
    // The filed set's other operating income stands inside the book's sales.
    const filed = lastAccounts.profitAndLoss.currentYear;
    expect(book["diya-gl:priorYear"].profitAndLoss.salesTurnover).toBe(filed.turnover + filed.otherOperatingIncome);
    expect(book["diya-gl:priorYear"].profitAndLoss.telephonePostageStationery).toBe(filed.otherOperatingExpenses);
  });

  it("leaves the profit and loss account to be entered when the filing has none", async () => {
    const lastAccounts = mapIxbrlAccounts(fixture("builder-micro.xhtml"), { companyNumber: "03176906", periodEnd: "2025-12-31" });
    const { book } = await buildBookFromRegister({
      profile: {
        companyNumber: "03176906",
        companyName: "MILLENNIUM STADIUM PLC",
        dateOfCreation: "1996-03-20",
        accountsNextPeriodStart: "2026-01-01",
        accountsNextPeriodEnd: "2026-12-31",
        accountsLastPeriodEnd: "2025-12-31",
      },
      lastAccounts,
    });
    expect(lastAccounts.profitAndLoss).toBeNull();
    expect(book["diya-gl:priorYear"]).toEqual({
      periodStart: "2025-01-01",
      periodEnd: "2025-12-31",
      source: "entered",
      averageEmployees: 2,
    });
  });
});

describe("book-ltd-prior-year-period", () => {
  it("passes a previous year that ends the day before the book's period starts, and a book with none", () => {
    expect(checkOf(rolled.book, rolled.lines, "book-ltd-prior-year-period").result).toBe("pass");
    expect(checkOf(example.book, example.lines, "book-ltd-prior-year-period").result).toBe("pass");
  });

  it("warns on a previous year that ends on any other day", () => {
    const shifted = structuredClone(rolled.book);
    shifted["diya-gl:priorYear"].periodEnd = "2026-02-28";
    const check = checkOf(shifted, rolled.lines, "book-ltd-prior-year-period");
    expect(check.result).toBe("warn");
    expect(check.actual).toBe("2026-02-28");
    expect(check.consequence).toContain("should end 2026-03-31");
  });
});
