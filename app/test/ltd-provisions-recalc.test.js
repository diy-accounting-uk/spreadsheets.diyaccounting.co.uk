// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// ltd-provisions-recalc.test.js — BrickWork Pro Ltd with a provision of
// 1,200.00 (by journal) and 40.00 unpaid on its member's
// shares, written to a package and recalculated in LibreOffice. The
// workbook's trial balance takes the provision on row 38 from the Journals
// sheet and the unpaid amount on row 36 from the register of members across
// the cross-file link; the published balance sheet carries both on rows 5 and
// 27; and the calculator matches the workbook on every cell it works out.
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
import { addJournalEntry } from "../lib/diya-gl-edits.js";
import { checkAgainstBook } from "../bin/reconcile.js";
import { standardReads, multiFileOptions } from "../products/ltd.js";

const describeCalc = hasLibreOffice() ? describe : describe.skip;

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..", "..");
const LTD_DIR = resolve(ROOT, "app", "templates", "ltd");
const BOOK_DIR = resolve(ROOT, "examples", "brickwork-pro", "ltd-vat");
const PROVISION = 1200;
const UNPAID = 40;

const failing = (checks) => checks.filter((check) => !check.pass).map((check) => check.name);

describeCalc(
  "a Company book with a provision and share capital not fully paid, recalculated by LibreOffice",
  () => {
    const example = loadDiyaGlData(BOOK_DIR);
    const book = {
      ...example.book,
      accounts: {
        ...example.book.accounts,
        liabilities: {
          ...example.book.accounts.liabilities,
          "provisions-for-liabilities": { accountMainDescription: "Provisions for liabilities" },
        },
      },
      members: example.book.members.map((member) => ({ ...member, amountUnpaid: UNPAID })),
    };
    const lines = addJournalEntry(book, example.lines, {
      documentReference: "JNL-PROV-001",
      reason: "Warranty claim on the Elm Street job, expected to settle next year",
      entryType: "adjusting",
      lines: [
        {
          entryNumber: "TXN-PROV-1",
          postingDate: "2026-03-31",
          accountMainID: "legal-and-professional",
          debitCreditCode: "D",
          amount: PROVISION,
        },
        {
          entryNumber: "TXN-PROV-2",
          postingDate: "2026-03-31",
          accountMainID: "provisions-for-liabilities",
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
      const dir = mkdtempSync(join(tmpdir(), "ltd-provisions-recalc-"));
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

    it("carries both on the trial balance and the published balance sheet, which still balances", () => {
      expect(workbook.TrialBalance.EJ36).toBeCloseTo(UNPAID, 2);
      expect(workbook.TrialBalance.EJ38).toBeCloseTo(-PROVISION, 2);
      expect(Math.abs(workbook.TrialBalance.EJ91)).toBeLessThanOrEqual(0.01);
      expect(workbook.PubBalSht.F5).toBeCloseTo(UNPAID, 2);
      expect(workbook.PubBalSht.F27).toBeCloseTo(PROVISION, 2);
      expect(workbook.PubBalSht.F33).toBeCloseTo(workbook.PubBalSht.F39, 2);
    });

    it("matches the calculator on every cell it works out", () => {
      expect(failing(checkAgainstBook(workbook, engine))).toEqual([]);
    });

    it("files both lines", () => {
      const facts = accountsFacts(engine);
      expect(facts.frs105.calledUpShareCapitalNotPaid.value).toBeCloseTo(UNPAID, 2);
      expect(facts.frs105.provisionsForLiabilities.value).toBeCloseTo(PROVISION, 2);
    });
  },
  600000,
);
