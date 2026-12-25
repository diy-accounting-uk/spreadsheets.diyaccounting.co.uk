// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// ltd-long-term-debtors-recalc.test.js — BrickWork Pro Ltd lends 2,500.00 to a
// connected company under bank code LDR, written to a package and
// recalculated in LibreOffice. The workbook's published balance sheet carries
// the loan on its debtors due after more than one year line (PubBalSht F24)
// and in total assets less current liabilities (F26), net assets equal
// shareholders' funds, the calculator matches the workbook on every cell it
// works out, and the filed accounts carry the line inside debtors and
// current assets.
//
// Requires: LibreOffice installed (brew install --cask libreoffice).

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { readFileSync, mkdtempSync, rmSync } from "fs";
import { resolve, dirname, join } from "path";
import { tmpdir } from "os";
import { fileURLToPath } from "url";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { resolveInputs } from "../lib/product-workbook.js";
import { runMultiFileSpreadsheet, hasLibreOffice } from "../lib/spreadsheet-runner.js";
import { generateSpreadsheet } from "../lib/generator.js";
import { accountsFacts } from "../lib/accounts-facts.js";
import { checkAgainstBook } from "../bin/reconcile.js";
import { standardReads, multiFileOptions } from "../products/ltd.js";

const describeCalc = hasLibreOffice() ? describe : describe.skip;

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..", "..");
const LTD_DIR = resolve(ROOT, "app", "templates", "ltd");
const BOOK_DIR = resolve(ROOT, "examples", "brickwork-pro", "ltd-vat");
const LENT = 2500;

const failing = (checks) => checks.filter((check) => !check.pass).map((check) => check.name);

describeCalc(
  "a Company book with a long-term debtor, recalculated by LibreOffice",
  () => {
    const { book, lines: bookLines } = loadDiyaGlData(BOOK_DIR);
    const lines = [
      ...bookLines,
      {
        "entryNumber": "TXN-LDR-0001",
        "sourceJournalID": "bank",
        "postingDate": "2025-09-30",
        "accountMainID": "current-account",
        "debitCreditCode": "C",
        "amount": LENT,
        "documentType": "bank-statement",
        "documentReference": "BNK-LDR-001",
        "detailComment": "Loan to a connected company, repayable over four years",
        "taxCode": "OS",
        "taxRate": 0,
        "diya-gl:bankCode": "LDR",
        "diya-gl:bankAccountID": "current-account",
      },
    ];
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
      const dir = mkdtempSync(join(tmpdir(), "ltd-long-term-debtors-recalc-"));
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

    it("carries the loan on the debtors after one year line and in total assets less current liabilities", () => {
      expect(workbook.PubBalSht.F24).toBeCloseTo(LENT, 2);
      expect(workbook.PubBalSht.F26).toBeCloseTo(workbook.PubBalSht.F6 + workbook.PubBalSht.F22 + LENT, 2);
      expect(workbook.PubBalSht.F33).toBeCloseTo(workbook.PubBalSht.F39, 2);
      expect(engine.PubBalSht.F24).toBeCloseTo(workbook.PubBalSht.F24, 2);
      expect(engine.PubBalSht.F26).toBeCloseTo(workbook.PubBalSht.F26, 2);
    });

    it("matches the calculator on every cell it works out", () => {
      expect(failing(checkAgainstBook(workbook, engine))).toEqual([]);
    });

    it("files the loan inside debtors and current assets, shown apart as due after more than one year", () => {
      const facts = accountsFacts(engine);
      expect(facts.frs102.debtorsAfterOneYear.value).toBeCloseTo(LENT, 2);
      expect(facts.frs102.debtors.value).toBeCloseTo(
        engine.PubBalSht.E11 + facts.frs102.amountsOwedByDirectors.value + facts.frs102.prepayments.value + LENT,
        2,
      );
      expect(facts.frs105.currentAssets.value).toBeCloseTo(engine.PubBalSht.E13 + facts.frs105.amountsOwedByDirectors.value + LENT, 2);
    });
  },
  600000,
);
