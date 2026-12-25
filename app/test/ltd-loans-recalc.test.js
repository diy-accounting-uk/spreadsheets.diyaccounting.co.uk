// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// ltd-loans-recalc.test.js — Precision Code Ltd with a two-year bank loan
// at 6% and a 300.00 arrangement fee exempt from VAT, written to a package and recalculated
// in LibreOffice. The loan register's year-end journals land on the Journals
// sheet, whose lookup sends loans due within one year to TrialBalance row 41 and interest payable
// to row 82; the published balance sheet splits the loan between E19 and
// E30. The calculator matches the workbook on every cell it works out, and a
// corrupted cached figure flips exactly the checks that read it.
//
// Requires: LibreOffice installed (brew install --cask libreoffice).

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { readFileSync, mkdtempSync, rmSync } from "fs";
import { resolve, dirname, join } from "path";
import { tmpdir } from "os";
import { fileURLToPath } from "url";
import JSZip from "jszip";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { resolveInputs } from "../lib/product-workbook.js";
import { runMultiFileSpreadsheet, hasLibreOffice, buildSheetMap, readCellValue, loadSharedStrings } from "../lib/spreadsheet-runner.js";
import { generateSpreadsheet } from "../lib/generator.js";
import { calculateExpectedTax } from "../lib/tax/income-tax.js";
import { checkAgainstBook } from "../bin/reconcile.js";
import { standardReads, multiFileOptions, checkCompliance } from "../products/ltd.js";

const describeCalc = hasLibreOffice() ? describe : describe.skip;

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..", "..");
const LTD_DIR = resolve(ROOT, "app", "templates", "ltd");
const BOOK_DIR = resolve(ROOT, "examples", "precision-code-ltd", "full");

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
const DUE_WITHIN_ONE_YEAR = 5151.79;
// The part due after one year, 291.00, less the 0.04 the eleven instalments,
// rounded to the penny, pay over the schedule.
const AFTER_ONE_YEAR = 290.96;

function bankLine(entryNumber, postingDate, side, amount) {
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

const failing = (checks) => checks.filter((check) => !check.pass).map((check) => check.name);
const failingErrors = (checks) => checks.filter((check) => !check.pass && check.severity !== "warning").map((check) => check.name);

async function corruptedCachedValue(dir, fileName, sheetName, cellRef, value) {
  const zip = await JSZip.loadAsync(readFileSync(resolve(dir, fileName)));
  const sheetPath = (await buildSheetMap(zip)).get(sheetName);
  const xml = await zip.file(sheetPath).async("string");
  const pattern = new RegExp(`(<c r="${cellRef}"[^>]*>(?:(?!</c>).)*?<v>)([^<]*)(</v>)`, "s");
  if (!pattern.test(xml)) throw new Error(`no cached value at ${sheetName}!${cellRef}`);
  zip.file(
    sheetPath,
    xml.replace(pattern, (_m, pre, _old, post) => `${pre}${value}${post}`),
  );
  const reloaded = await JSZip.loadAsync(await zip.generateAsync({ type: "nodebuffer" }));
  return readCellValue(await reloaded.file(sheetPath).async("string"), cellRef, await loadSharedStrings(reloaded));
}

describeCalc(
  "a Company book with a bank loan at amortised cost, recalculated by LibreOffice",
  () => {
    const example = loadDiyaGlData(BOOK_DIR);
    const book = { ...example.book, loans: [LOAN] };
    const lines = [...example.lines, ...loanLines()];
    let inputs;
    let engine;
    let workbook;
    let dir;
    let base;

    beforeAll(async () => {
      const recalculate = async (bookIn, linesIn, saveTo) => {
        const resolved = await resolveInputs(bookIn, linesIn, {});
        const fileBuffers = {};
        for (const templateFile of resolved.templateFiles) {
          const templateBuffer = readFileSync(resolve(LTD_DIR, templateFile));
          const sheetsConfig = resolved.productMeta.sheets?.[templateFile.replace(/\.(xlsx|docx)$/, "").toLowerCase()];
          fileBuffers[templateFile] =
            sheetsConfig && Object.keys(sheetsConfig).length > 0
              ? await generateSpreadsheet(templateBuffer, resolved.taxData, sheetsConfig)
              : templateBuffer;
        }
        const result = await runMultiFileSpreadsheet(fileBuffers, resolved.writes, standardReads(), "Financialaccounts.xlsx", {
          ...multiFileOptions(resolved.yearEndMonth),
          ...(saveTo ? { saveRecalculatedTo: saveTo } : {}),
        });
        return { resolved, result };
      };
      dir = mkdtempSync(join(tmpdir(), "ltd-loans-recalc-"));
      const loaned = await recalculate(book, lines, dir);
      inputs = loaned.resolved;
      workbook = loaned.result;
      base = (await recalculate(example.book, example.lines)).result;
      engine = calculateFromDiyaGl(book, lines, "ltd", inputs.taxData, inputs.scenario);
    }, 900000);

    afterAll(() => {
      if (dir) rmSync(dir, { recursive: true, force: true });
    });

    it("takes the loan's journals from the Journals sheet to row 41 and the balance sheet", () => {
      expect(workbook.TrialBalance.EJ41 - base.TrialBalance.EJ41).toBeCloseTo(-DUE_WITHIN_ONE_YEAR, 2);
      expect(workbook.PubBalSht.E19 - base.PubBalSht.E19).toBeCloseTo(DUE_WITHIN_ONE_YEAR, 2);
      expect(workbook.PubBalSht.E30 - base.PubBalSht.E30).toBeCloseTo(AFTER_ONE_YEAR, 1);
      expect(workbook.PubBalSht.F33).toBeCloseTo(workbook.PubBalSht.F39, 2);
      expect(Math.abs(workbook.TrialBalance.EJ91)).toBeLessThanOrEqual(0.01);
    });

    it("takes the exempt arrangement fee gross on the Purchases sheet, with no input VAT", () => {
      const april = workbook["Purchases.xlsx!Apr"];
      const baseApril = base["Purchases.xlsx!Apr"];
      expect(april.G1 - baseApril.G1).toBeCloseTo(0, 6);
      expect(april.H1 - baseApril.H1).toBeCloseTo(LOAN.arrangementFees, 6);
    });

    it("matches the calculator on every cell it works out", () => {
      expect(failing(checkAgainstBook(workbook, engine))).toEqual([]);
    });

    it("passes every package check on the intact workbook", () => {
      expect(failingErrors(checkCompliance(workbook, inputs.scenario, inputs.taxData, calculateExpectedTax))).toEqual([]);
    });

    it("fails the bank loans and overdraft check when the cached balance sheet line is corrupted via JSZip", async () => {
      const value = await corruptedCachedValue(dir, "Financialaccounts.xlsx", "PubBalSht", "E19", 99999);
      expect(value).toBe(99999);
      const corrupted = { ...workbook, PubBalSht: { ...workbook.PubBalSht, E19: value } };
      expect(failingErrors(checkCompliance(corrupted, inputs.scenario, inputs.taxData, calculateExpectedTax))).toEqual([
        "Published balance sheet: bank loans and overdraft = overdrawn statement accounts plus loans and finance leases due within one year",
      ]);
    });
  },
  900000,
);
