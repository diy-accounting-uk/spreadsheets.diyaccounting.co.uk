// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// statement-ties.test.js — accountsFacts reads the filed accounts' lines off
// the published statements with the filing's presentation rules, and the
// statement ties hold each balance sheet line, the profit and the closing
// reserve to the trial balance built from the lines: on every Company
// example (one with an accrual and a prepayment among them), on a book
// whose directors' loan account is overdrawn, and with each check flipping
// alone when the one input it reads is corrupted.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData, diyaGlToScenario, extractTaxDataFromBook } from "../lib/diya-gl-loader.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { accountsFacts } from "../lib/accounts-facts.js";
import { accountClasses } from "../lib/account-classes.js";
import { addBankLine } from "../lib/diya-gl-edits.js";
import { changePayrollLine } from "../lib/diya-gl-edits-ltd.js";
import { calculateExpectedTax } from "../lib/tax/income-tax.js";
import * as engine from "../lib/diya-gl-engine.js";
import { checkCompliance } from "../products/ltd.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const COMPANY_EXAMPLES = [
  "precision-code-ltd",
  "precision-code-ltd/full",
  "brickwork-pro/ltd-vat",
  "brickwork-pro/ltd-nonvat",
  "brickwork-pro-accruals/ltd",
  "brickwork-pro-payroll/ltd",
];
const TIES = "Statement ties: ";

function calculated(book, lines) {
  const taxData = extractTaxDataFromBook(book, "ltd");
  const scenario = diyaGlToScenario(book, lines, "ltd");
  return { taxData, scenario, results: calculateFromDiyaGl(book, lines, "ltd", taxData, scenario) };
}

function example(name) {
  const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", name));
  return { book, lines, ...calculated(book, lines) };
}

function ties({ book, lines, taxData, scenario, results }) {
  return checkCompliance(structuredClone(results), { ...scenario, ...scenario.expected }, taxData, calculateExpectedTax, null, {
    book,
    lines,
  }).filter((check) => check.name.startsWith(TIES));
}

// Each failing tie by its label, the words before its " = ".
const failing = (checks) => checks.filter((check) => !check.pass).map((check) => check.name.slice(TIES.length).split(" = ")[0]);

function withCell(results, sheet, cell, delta) {
  const copy = structuredClone(results);
  copy[sheet][cell] = (copy[sheet][cell] ?? 0) + delta;
  return copy;
}

describe("accountsFacts", () => {
  const precision = example("precision-code-ltd/full");

  it("is an engine export", () => {
    expect(engine.accountsFacts).toBe(accountsFacts);
  });

  it("reads each FRS 105 line off the published balance sheet and profit and loss account, with its concept", () => {
    const sheet = precision.results.PubBalSht;
    const { frs105 } = accountsFacts(precision.results);
    expect(Object.fromEntries(Object.entries(frs105).map(([line, fact]) => [line, fact.value]))).toEqual({
      calledUpShareCapitalNotPaid: 0,
      fixedAssets: sheet.F6,
      currentAssets: sheet.E13,
      prepaymentsAccruedIncome: 0,
      creditorsWithinOneYear: sheet.E20 + sheet.E29,
      creditorsAfterOneYear: sheet.F31 - sheet.E29,
      provisionsForLiabilities: 0,
      accrualsDeferredIncome: 0,
      amountsOwedByDirectors: 0,
      calledUpShareCapital: sheet.F36,
      profitAndLossAccount: sheet.F39 - sheet.F36,
      capitalAndReserves: sheet.F39,
      turnover: precision.results["PubP&L"].F9,
      profit: precision.results["PubP&L"].F51,
    });
    expect(frs105.creditorsAfterOneYear).toMatchObject({ concept: "Creditors", member: "AfterOneYear" });
    expect(frs105.calledUpShareCapital).toMatchObject({ concept: "Equity", member: "ShareCapital" });
  });

  it("reads the FRS 102 Section 1A sub-lines and the Format 1 profit and loss account, each subtotal from the lines above it", () => {
    const sheet = precision.results.PubBalSht;
    const published = precision.results["PubP&L"];
    const { frs102 } = accountsFacts(precision.results);
    const value = (line) => frs102[line].value;
    expect([value("stocks"), value("tradeDebtors"), value("cashAtBank"), value("tradeCreditors")]).toEqual([
      sheet.E10,
      sheet.E11,
      sheet.E12,
      sheet.E16,
    ]);
    expect([value("corporationTax"), value("taxationSocialSecurity")]).toEqual([sheet.E17, sheet.E18]);
    expect(value("amountsOwedToDirectors")).toBe(sheet.E29);
    expect(value("grossProfit")).toBe(published.F9 - published.F16);
    expect(value("operatingProfit")).toBe(value("grossProfit") - published.F44);
    expect(value("interestReceivable")).toBe(published.F49 - value("operatingProfit"));
    expect(value("profit")).toBe(published.F49 - published.F50);
    expect(frs102.tradeCreditors).toMatchObject({ concept: "TradeCreditorsTradePayables", member: "WithinOneYear" });
  });

  it("files the hire purchase and finance leases due within one year as other creditors, and the bank loans and overdrafts without them", () => {
    const sheet = precision.results.PubBalSht;
    const withinOneYear = -precision.results.TrialBalance.EJ41;
    const { frs102 } = accountsFacts(precision.results);
    expect(withinOneYear).toBeCloseTo(11350, 2);
    expect(frs102.otherCreditors).toMatchObject({ value: withinOneYear, concept: "OtherCreditors", member: "WithinOneYear" });
    expect(frs102.bankLoansOverdrafts.value).toBeCloseTo(sheet.E19 - withinOneYear, 2);
    expect(frs102.bankLoansOverdrafts.value).toBeCloseTo(0, 2);
    expect(accountClasses("ltd").get("loans-due-within-one-year").frs102).toMatchObject({
      concept: "OtherCreditors",
      member: "WithinOneYear",
    });
  });

  it("files what the company owes the directors as due within one year, where the workbook has it after one year", () => {
    const sheet = precision.results.PubBalSht;
    const owed = sheet.E29;
    expect(owed).toBe(13000);
    const { frs105, frs102 } = accountsFacts(precision.results);
    expect(frs105.creditorsWithinOneYear.value).toBeCloseTo(sheet.E20 + owed, 6);
    expect(frs102.amountsOwedToDirectors).toMatchObject({ value: owed, concept: "AmountsOwedToDirectors", member: "WithinOneYear" });
    for (const facts of [frs105, frs102]) expect(facts.creditorsAfterOneYear.value).toBeCloseTo(sheet.E30, 6);
    expect(accountClasses("ltd").get("directors-loan-account")).toMatchObject({
      frs102: { concept: "AmountsOwedToDirectors", member: "WithinOneYear" },
      frs105: { line: "creditorsWithinOneYear" },
    });
  });

  it("shows an overdrawn directors' loan account as a current asset and a debtor, not a negative creditor", () => {
    const overdrawn = withCell(precision.results, "PubBalSht", "E29", -precision.results.PubBalSht.E29 - 7000);
    const { frs105, frs102 } = accountsFacts(overdrawn);
    expect(frs105.amountsOwedByDirectors.value).toBe(7000);
    expect(frs105.currentAssets.value).toBe(overdrawn.PubBalSht.E13 + 7000);
    expect(frs105.creditorsAfterOneYear.value).toBe(overdrawn.PubBalSht.F31 + 7000);
    expect(frs102.debtors.value).toBe(overdrawn.PubBalSht.E11 + 7000);
    expect(frs102.amountsOwedToDirectors.value).toBe(0);
  });

  it("refuses results that carry no published statements", () => {
    expect(() => accountsFacts({ TrialBalance: {} })).toThrow(/Only a Company \(ltd\) book/);
  });
});

describe("the statement ties", () => {
  for (const name of COMPANY_EXAMPLES) {
    it(`hold every balance sheet line, the profit and the closing reserve of ${name}`, () => {
      const checks = ties(example(name));
      expect(checks).toHaveLength(10);
      expect(failing(checks)).toEqual([]);
    });
  }

  it("hold on a book whose directors' loan account is overdrawn, with the loan in current assets", () => {
    const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd/full"));
    const advanced = addBankLine(book, lines, {
      line: {
        "entryNumber": "TXN-ADVANCE",
        "sourceJournalID": "bank",
        "postingDate": "2026-03-30",
        "accountMainID": "current-account",
        "debitCreditCode": "C",
        "amount": 20000,
        "documentType": "bank-statement",
        "documentReference": "BNK-DL-ADVANCE",
        "detailComment": "Director",
        "lineItemComment": "Advance to the director",
        "taxCode": "OS",
        "taxRate": 0,
        "diya-gl:bankCode": "DL",
        "diya-gl:bankAccountID": "current-account",
      },
    });
    const run = { book, lines: advanced, ...calculated(book, advanced) };
    expect(accountsFacts(run.results).frs105.amountsOwedByDirectors.value).toBeCloseTo(7000, 2);
    expect(failing(ties(run))).toEqual([]);
  });

  it("fail one named check, and tie nothing, when a line has no postings", () => {
    const precision = example("precision-code-ltd/full");
    const sideless = precision.lines.map((line) =>
      line.entryNumber === "TXN-0027" ? Object.fromEntries(Object.entries(line).filter(([key]) => key !== "debitCreditCode")) : line,
    );
    const checks = ties({ ...precision, lines: sideless });
    expect(checks.map((check) => [check.name, check.pass, check.actual])).toEqual([
      ["Statement ties: the trial balance builds from the lines", false, "Line TXN-0027 is a bank line with neither D nor C"],
    ]);
  });

  it("hold when a payroll line's net pay moves and its bank payment does not: both carry the difference as net wages due", () => {
    const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd/full"));
    const gross = lines.find((line) => line.entryNumber === "TXN-0074")["diya-gl:grossPay"];
    const edited = changePayrollLine(book, lines, { entryNumber: "TXN-0074", grossPay: gross + 300 });
    const run = { book, lines: edited, ...calculated(book, edited) };
    expect(run.results.TrialBalance.EJ29).toBeCloseTo(-300, 2);
    expect(failing(ties(run))).toEqual([]);
  });

  describe("each flip alone when the one input it reads is corrupted", () => {
    const precision = example("precision-code-ltd/full");
    const corrupted = (sheet, cell) => failing(ties({ ...precision, results: withCell(precision.results, sheet, cell, 1) }));

    it("fixed assets", () => expect(corrupted("PubBalSht", "F6")).toEqual(["fixed assets"]));
    it("current assets", () => expect(corrupted("PubBalSht", "E13")).toEqual(["current assets"]));
    it("prepayments and accrued income", () => expect(corrupted("PubBalSht", "E14")).toEqual(["prepayments and accrued income"]));
    it("creditors due within one year", () => expect(corrupted("PubBalSht", "E20")).toEqual(["creditors due within one year"]));
    it("creditors due after more than one year", () =>
      expect(corrupted("PubBalSht", "F31")).toEqual(["creditors due after more than one year"]));
    it("accruals and deferred income", () => expect(corrupted("PubBalSht", "F32")).toEqual(["accruals and deferred income"]));
    it("the profit for the year", () => expect(corrupted("PubP&L", "F51")).toEqual(["profit for the year"]));
    it("the closing reserve", () => expect(corrupted("PubBalSht", "F39")).toEqual(["closing profit and loss reserve"]));
    it("share capital, which the reserve also reads", () =>
      expect(corrupted("PubBalSht", "F36")).toEqual(["called up share capital", "closing profit and loss reserve"]));

    // The register also feeds the trial balance's dividends creditor, so the
    // creditors line parts from the statements with the reserve.
    it("the closing reserve and the creditors, when the dividends register parts from what the statements took", () => {
      const book = {
        ...precision.book,
        dividends: precision.book.dividends.map((dividend) => ({ ...dividend, amount: dividend.amount + 1 })),
      };
      expect(failing(ties({ ...precision, book }))).toEqual(["creditors due within one year", "closing profit and loss reserve"]);
    });
  });
});
