// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// ltd-loan-opening-recalc.test.js — Precision Code Ltd borrows 10,000.00 at 6%
// over 24 months from 1 April 2025 and makes eleven monthly payments of 443.21
// in the year; at 31 March 2026 the payments due within twelve months repay
// 5,151.79. The book is rolled into the next year, written to a package and
// recalculated in LibreOffice. The rolled workbook opens that part on
// OpenAccounts G31, its trial balance's opening column carries it within one
// year (row 41) beside the hire purchase part and not on row 40, the
// calculator matches the workbook on every cell it works out, and the filed
// accounts' previous year shows it as a bank loan.
//
// Requires: LibreOffice installed (brew install --cask libreoffice).

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { readFileSync, mkdtempSync, rmSync } from "fs";
import { resolve, dirname, join } from "path";
import { tmpdir } from "os";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { resolveInputs } from "../lib/product-workbook.js";
import { runMultiFileSpreadsheet, hasLibreOffice } from "../lib/spreadsheet-runner.js";
import { generateSpreadsheet } from "../lib/generator.js";
import { accountsFacts } from "../lib/accounts-facts.js";
import { rollForward } from "../lib/diya-gl-roll-forward.js";
import { checkAgainstBook } from "../bin/reconcile.js";
import { standardReads, multiFileOptions } from "../products/ltd.js";

const describeCalc = hasLibreOffice() ? describe : describe.skip;

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..", "..");
const LTD_DIR = resolve(ROOT, "app", "templates", "ltd");
const BOOK_DIR = resolve(ROOT, "examples", "precision-code-ltd", "full");
const rateData = parseTOML(readFileSync(resolve(ROOT, "app", "data", "ltd-2027.toml"), "utf8"));
const LOAN_PART = 5151.79;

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

function loanLine(entryNumber, postingDate, side, amount) {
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

const failing = (checks) => checks.filter((check) => !check.pass).map((check) => check.name);

describeCalc(
  "a rolled Company book holding a loan, recalculated by LibreOffice",
  () => {
    const example = loadDiyaGlData(BOOK_DIR);
    const oldBook = { ...example.book, loans: [LOAN] };
    const oldLines = [
      ...example.lines,
      loanLine("TXN-9100", "2025-04-01", "D", LOAN.principal),
      ...Array.from({ length: 11 }, (_, index) =>
        loanLine(`TXN-91${index + 11}`, new Date(Date.UTC(2025, 4 + index, 1)).toISOString().slice(0, 10), "C", 443.21),
      ),
    ];
    const { book, lines } = rollForward(oldBook, oldLines, rateData);
    let inputs;
    let engine;
    let workbook;
    const dirs = [];

    beforeAll(async () => {
      inputs = await resolveInputs(book, lines, {});
      const fileBuffers = {};
      for (const templateFile of inputs.templateFiles) {
        const templateBuffer = readFileSync(resolve(LTD_DIR, templateFile));
        const sheetsConfig = inputs.productMeta.sheets?.[templateFile.replace(/\.(xlsx|docx)$/, "").toLowerCase()];
        fileBuffers[templateFile] =
          sheetsConfig && Object.keys(sheetsConfig).length > 0
            ? await generateSpreadsheet(templateBuffer, inputs.taxData, sheetsConfig)
            : templateBuffer;
      }
      const dir = mkdtempSync(join(tmpdir(), "ltd-loan-opening-recalc-"));
      dirs.push(dir);
      workbook = await runMultiFileSpreadsheet(fileBuffers, inputs.writes, standardReads(), "Financialaccounts.xlsx", {
        ...multiFileOptions(inputs.yearEndMonth),
        saveRecalculatedTo: dir,
      });
      engine = calculateFromDiyaGl(book, lines, "ltd", inputs.taxData, inputs.scenario);
    }, 600000);

    afterAll(() => {
      for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
    });

    it("opens the loan's part due within one year on OpenAccounts G31", () => {
      expect(inputs.writes["Financialaccounts.xlsx"].OpenAccounts.G31).toBeCloseTo(LOAN_PART, 2);
      expect(workbook.OpenAccounts.G31).toBeCloseTo(LOAN_PART, 2);
    });

    it("opens the trial balance with the loan's part within one year, beside the hire purchase part", () => {
      const hirePurchase = workbook["Fixedassets.xlsx!HPfinance"].N2;
      const leases = workbook["Fixedassets.xlsx!Leases"]?.AH15 ?? 0;
      expect(workbook.TrialBalance.D41).toBeCloseTo(-(hirePurchase + leases + LOAN_PART), 2);
      expect(engine.TrialBalance.D41).toBeCloseTo(workbook.TrialBalance.D41, 2);
      expect(engine.TrialBalance.D40).toBeCloseTo(workbook.TrialBalance.D40, 2);
    });

    it("matches the calculator on every cell it works out", () => {
      expect(failing(checkAgainstBook(workbook, engine))).toEqual([]);
    });

    it("files the previous year's loan part as bank loans, from the workbook's own figures", () => {
      const facts = accountsFacts(workbook);
      expect(facts.priorYear.frs102.bankLoansOverdrafts.value).toBeCloseTo(LOAN_PART, 2);
      expect(facts.priorYear.frs105.creditorsAfterOneYear.value).toBeCloseTo(47090.95, 2);
    });
  },
  600000,
);
