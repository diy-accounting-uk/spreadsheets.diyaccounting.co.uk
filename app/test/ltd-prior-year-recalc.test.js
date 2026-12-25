// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// ltd-prior-year-recalc.test.js — Precision Code Ltd rolled forward a year,
// so its book states the year rolled as the previous year, written to a
// package and recalculated in LibreOffice. OpenAccounts holds the previous
// year's profit and loss account in rows 43 to 84, its closing stock (E48)
// takes the year's opening stock, the published profit and loss account
// prints it in columns A and B, and the calculator matches the workbook on
// every cell it works out.
//
// Requires: LibreOffice installed (brew install --cask libreoffice).

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { readFileSync, mkdtempSync, rmSync } from "fs";
import { resolve, dirname, join } from "path";
import { tmpdir } from "os";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";
import { loadDiyaGlData, diyaGlToScenario, extractTaxDataFromBook } from "../lib/diya-gl-loader.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { rollForward } from "../lib/diya-gl-roll-forward.js";
import { deriveCompanyTax } from "../lib/derivations/index.js";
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

const failing = (checks) => checks.filter((check) => !check.pass).map((check) => check.name);

// Column A's lines and column B's own entries, on top of the subtotals the
// standard reads take, each with the line of the book's previous year it
// prints: A21 to A43 read OpenAccounts E54 to E76.
const LINE_OF_CELL = {
  B7: "salesTurnover",
  B8: "investmentGrants",
  A12: "openingStock",
  A13: "purchases",
  B15: "subcontractors",
  B48: "otherIncome",
};
const ADMIN_LINES = [
  "wagesAndSalaries",
  "directorsWages",
  "nationalInsurance",
  "premisesRentRates",
  "premisesLightHeating",
  "distributionTransportCosts",
  "equipmentToolsPlantHire",
  "repairsMaintenance",
  "consumableMaterials",
  "advertisingPromotion",
  "telephonePostageStationery",
  "travelHotelExpenses",
  "motorVehicleExpenses",
  "insuranceCosts",
  "leasingCharges",
  "legalProfessionalFees",
  "badDebtsWrittenOff",
  "bankInterestPaid",
  "bankCharges",
  "charitableDonations",
  "goodwillWrittenOff",
  "lossOnDisposalOfAssets",
  "depreciation",
];
ADMIN_LINES.forEach((line, index) => (LINE_OF_CELL[`A${21 + index}`] = line));
const PRIOR_YEAR_CELLS = [...Object.keys(LINE_OF_CELL), "A14"];

describeCalc(
  "a Company book with the previous year's profit and loss account, recalculated by LibreOffice",
  () => {
    const example = loadDiyaGlData(BOOK_DIR);
    const rateData = parseTOML(readFileSync(resolve(ROOT, "app", "data", "ltd-2027.toml"), "utf8"));
    const { book, lines } = rollForward(example.book, example.lines, rateData);
    let inputs;
    let engine;
    let workbook;
    let prior;
    const dirs = [];

    beforeAll(async () => {
      prior = calculateFromDiyaGl(
        example.book,
        example.lines,
        "ltd",
        extractTaxDataFromBook(example.book, "ltd"),
        diyaGlToScenario(example.book, example.lines, "ltd"),
      );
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
      const reads = standardReads();
      reads["PubP&L"] = [...new Set([...(reads["PubP&L"] || []), ...PRIOR_YEAR_CELLS])];
      const dir = mkdtempSync(join(tmpdir(), "ltd-prior-year-recalc-"));
      dirs.push(dir);
      workbook = await runMultiFileSpreadsheet(fileBuffers, inputs.writes, reads, "Financialaccounts.xlsx", {
        ...multiFileOptions(inputs.yearEndMonth),
        saveRecalculatedTo: dir,
      });
      engine = calculateFromDiyaGl(book, lines, "ltd", inputs.taxData, inputs.scenario);
    }, 600000);

    afterAll(() => {
      for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
    });

    it("prints the year rolled in column B: turnover, cost of sales, expenses, tax, dividends and the retained profit", async () => {
      const published = workbook["PubP&L"];
      const old = prior["PubP&L"];
      // The accounts take their tax from the derivation, so the lines from the tax down follow it.
      const { accounts } = await deriveCompanyTax(example.book, example.lines);
      const difference = { F50: accounts.taxOnProfit.difference, F54: accounts.retainedProfitForTheYear.difference };
      for (const [cell, oldCell] of [
        ["B9", "F9"],
        ["B16", "F16"],
        ["B44", "F44"],
        ["B49", "F49"],
        ["B50", "F50"],
        ["B52", "F52"],
        ["B54", "F54"],
      ]) {
        expect(published[cell], cell).toBeCloseTo(old[oldCell] + (difference[oldCell] ?? 0), 2);
      }
      expect(workbook.OpenAccounts.E48).toBeCloseTo(prior.PubBalSht.E10, 2);
      expect(published.A14).toBeCloseTo(workbook.OpenAccounts.E48, 6);
    });

    it("prints each line of the book's previous year in column A or B", () => {
      const profitAndLoss = book["diya-gl:priorYear"].profitAndLoss;
      for (const [cell, line] of Object.entries(LINE_OF_CELL)) expect(workbook["PubP&L"][cell], cell).toBeCloseTo(profitAndLoss[line], 6);
    });

    it("matches the calculator on every cell it works out", () => {
      expect(failing(checkAgainstBook(workbook, engine))).toEqual([]);
    });
  },
  600000,
);
