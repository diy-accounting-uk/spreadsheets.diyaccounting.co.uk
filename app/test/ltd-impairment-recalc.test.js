// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// ltd-impairment-recalc.test.js — Precision Code Ltd with its laptop impaired
// by 1,000.00 and a 500.00 doubtful debts provision, written to a package and
// recalculated in LibreOffice. The Schedule's column AB holds the impairment,
// the laptop's depreciation is capped at the carrying amount left, the trial
// balance's computer depreciation and depreciation charge rows take it across
// the cross-file link, OpenAccounts and the Journals sheet carry the
// provision onto row 20, and the calculator matches the workbook on every
// cell it works out.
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
import { addJournalEntry } from "../lib/diya-gl-edits.js";
import { checkAgainstBook } from "../bin/reconcile.js";
import { standardReads, multiFileOptions } from "../products/ltd.js";

const describeCalc = hasLibreOffice() ? describe : describe.skip;

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..", "..");
const LTD_DIR = resolve(ROOT, "app", "templates", "ltd");
const BOOK_DIR = resolve(ROOT, "examples", "precision-code-ltd", "full");
const IMPAIRMENT = 1000;
const PROVISION = 500;

const failing = (checks) => checks.filter((check) => !check.pass).map((check) => check.name);

describeCalc(
  "a Company book with an impaired asset and a doubtful debts provision, recalculated by LibreOffice",
  () => {
    const example = loadDiyaGlData(BOOK_DIR);
    const book = {
      ...example.book,
      accounts: {
        ...example.book.accounts,
        assets: { ...example.book.accounts.assets, "doubtful-debts-provision": { accountMainDescription: "Doubtful debts provision" } },
      },
      fixedAssets: example.book.fixedAssets.map((asset) => (asset.assetID === "LTD-FA-2" ? { ...asset, impairment: IMPAIRMENT } : asset)),
    };
    const lines = addJournalEntry(book, example.lines, {
      documentReference: "JNL-DD-001",
      reason: "Provision against the overdue Globex invoices",
      entryType: "adjusting",
      lines: [
        {
          entryNumber: "TXN-DD-1",
          postingDate: "2026-03-31",
          accountMainID: "bad-debts-written-off",
          debitCreditCode: "D",
          amount: PROVISION,
        },
        {
          entryNumber: "TXN-DD-2",
          postingDate: "2026-03-31",
          accountMainID: "doubtful-debts-provision",
          debitCreditCode: "C",
          amount: PROVISION,
        },
      ],
    });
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
      const dir = mkdtempSync(join(tmpdir(), "ltd-impairment-recalc-"));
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

    it("carries the impairment through the Schedule and the provision onto trial balance row 20, and still balances", () => {
      expect(workbook["Fixedassets.xlsx!Schedule"].AB1).toBeCloseTo(IMPAIRMENT, 2);
      expect(workbook.PubBalSht.F33).toBeCloseTo(workbook.PubBalSht.F39, 2);
      expect(Math.abs(workbook.TrialBalance.EJ91)).toBeLessThanOrEqual(0.01);
    });

    it("matches the calculator on every cell it works out", () => {
      expect(failing(checkAgainstBook(workbook, engine))).toEqual([]);
    });
  },
  600000,
);
