// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// ltd-intangibles-recalc.test.js — Precision Code Ltd with three intangible
// assets, written to a package and recalculated in LibreOffice: the goodwill
// it bought in July (ten years by default), a trademark brought forward over
// a stated eight years, and a software licence brought forward and sold in
// October for 500.00 of fixed asset sales. The Intangibles sheet works out each charge,
// the trial balance's rows 4, 5, 17, 85 and 86 take the totals across the
// cross-file link, the balance sheet and note 5 show them, and the
// calculator matches the workbook on every cell it works out.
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
import { checkAgainstBook } from "../bin/reconcile.js";
import { standardReads, multiFileOptions } from "../products/ltd.js";

const describeCalc = hasLibreOffice() ? describe : describe.skip;

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..", "..");
const LTD_DIR = resolve(ROOT, "app", "templates", "ltd");
const BOOK_DIR = resolve(ROOT, "examples", "precision-code-ltd", "full");

const GOODWILL = {
  assetID: "IA-GW-1",
  description: "Goodwill of the J. Smith practice",
  kind: "goodwill",
  cost: 3000,
  acquiredDate: "2025-07-01",
};
const TRADEMARK = {
  assetID: "IA-TM-1",
  description: "Registered trademark",
  kind: "other",
  cost: 2400,
  accumulatedAmortisation: 300,
  acquiredDate: "2024-04-01",
  usefulLifeYears: 8,
};
const LICENCE = {
  assetID: "IA-SW-1",
  description: "Design software licence",
  kind: "other",
  cost: 1200,
  accumulatedAmortisation: 600,
  acquiredDate: "2023-04-01",
  usefulLifeYears: 3,
  disposedDate: "2025-10-15",
  disposalProceeds: 500,
};

const failing = (checks) => checks.filter((check) => !check.pass).map((check) => check.name);

function journalLine(entryNumber, accountMainID, debitCreditCode, amount, lineItemComment) {
  return {
    entryNumber,
    sourceJournalID: "journal",
    postingDate: "2025-04-01",
    accountMainID,
    debitCreditCode,
    amount,
    documentType: "journal",
    documentReference: "OB-001",
    detailComment: "Opening balances",
    lineItemComment,
    taxCode: "OS",
    taxRate: 0,
  };
}

describeCalc(
  "a Company book with an intangible asset register, recalculated by LibreOffice",
  () => {
    const example = loadDiyaGlData(BOOK_DIR);
    const book = { ...example.book, intangibleAssets: [GOODWILL, TRADEMARK, LICENCE] };
    const lines = [
      ...example.lines.map((line) => (line.entryNumber === "TXN-0197" ? { ...line, "diya-gl:assetID": GOODWILL.assetID } : line)),
      journalLine("TXN-IA-OB-1", "intangible-assets", "D", 3600, "Intangible assets cost"),
      journalLine("TXN-IA-OB-2", "intangible-assets", "C", 900, "Intangible assets accumulated amortisation"),
      journalLine("TXN-IA-OB-3", "retained-earnings", "C", 2700, "Retained earnings"),
      {
        "entryNumber": "TXN-IA-SALE",
        "sourceJournalID": "sales",
        "postingDate": "2025-10-15",
        "accountMainID": "fixed-asset-sales",
        "amount": 500,
        "documentType": "invoice",
        "documentReference": "INV-IA-1",
        "detailComment": "Licence buyer",
        "lineItemComment": "Disposal of the design software licence",
        "taxCode": "OS",
        "taxRate": 0,
        "diya-gl:assetID": LICENCE.assetID,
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
      const dir = mkdtempSync(join(tmpdir(), "ltd-intangibles-recalc-"));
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

    it("works out the charges on the Intangibles sheet and carries them to the trial balance and the balance sheet", () => {
      const sheet = workbook["Fixedassets.xlsx!Intangibles"];
      // Goodwill 3,000 / 10 x 9/12 = 225; trademark 2,400 / 8 = 300; licence
      // 1,200 / 3 x 6/12 = 200 to the end of September.
      expect(sheet.N15).toBeCloseTo(725, 2);
      expect(sheet.L15).toBeCloseTo(3000, 2);
      expect(sheet.O15).toBeCloseTo(1200, 2);
      expect(sheet.P15).toBeCloseTo(800, 2);
      expect(sheet.S15).toBeCloseTo(-100, 2);
      expect(workbook.TrialBalance.EJ4).toBeCloseTo(5400, 2);
      expect(workbook.TrialBalance.EJ5).toBeCloseTo(-(300 + 225 + 300), 2);
      expect(workbook.PubBalSht.F8).toBeCloseTo(5400 - 825, 2);
      expect(workbook.PubNotes.D52).toBeCloseTo(workbook.PubBalSht.F8, 2);
      expect(workbook.PubBalSht.F33).toBeCloseTo(workbook.PubBalSht.F39, 2);
      expect(Math.abs(workbook.TrialBalance.EJ91)).toBeLessThanOrEqual(0.01);
    });

    it("matches the calculator on every cell it works out", () => {
      expect(failing(checkAgainstBook(workbook, engine))).toEqual([]);
    });
  },
  600000,
);
