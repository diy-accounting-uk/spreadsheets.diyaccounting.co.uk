// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// se-e2e.test.js — End-to-end tests for the Self Employed multi-file package.
// Loads the se-scenario-advanced.toml fixture, injects via the product module,
// and validates P&L, tax, stock, and debtors/creditors.
//
// Requires: LibreOffice installed (https://www.libreoffice.org/download/)

import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { runMultiFileSpreadsheet, hasLibreOffice } from "../lib/spreadsheet-runner.js";
import { generateSpreadsheet } from "../lib/generator.js";
import { loadScenario } from "../lib/scenario-loader.js";
import { cellWrites as seCellWrites, standardReads as seReads, multiFileOptions as seOptions } from "../products/se.js";
import { parse as parseTOML } from "smol-toml";

const SKIP = !hasLibreOffice();
const describeCalc = SKIP ? describe.skip : describe;

const __dirname = dirname(fileURLToPath(import.meta.url));
const APP_DIR = resolve(__dirname, "..");
const SE_DIR = resolve(APP_DIR, "templates", "se");
const DATA_DIR = resolve(APP_DIR, "data");
const FIXTURES_DIR = resolve(APP_DIR, "test", "fixtures");

// The year the tax year a package was built for opens in, which is the payroll
// year the Employee sheet's start dates are read against.
const seTaxYearStart = (taxData) => new Date(taxData.tax_year.start).getUTCFullYear();

describeCalc(
  "Self Employed end-to-end: Precision Code advanced scenario",
  () => {
    let results;
    let scenario;
    let taxData;

    beforeAll(async () => {
      taxData = parseTOML(readFileSync(resolve(DATA_DIR, "se-2025-2026.toml"), "utf8"));
      const productMeta = parseTOML(readFileSync(resolve(SE_DIR, "meta.toml"), "utf8"));

      // Generate all xlsx files
      const fileBuffers = {};
      for (const templateFile of productMeta.template.files) {
        const templateBuffer = readFileSync(resolve(SE_DIR, templateFile));
        const fileKey = templateFile.replace(".xlsx", "").toLowerCase();
        const sheetsConfig = productMeta.sheets?.[fileKey];

        if (sheetsConfig && Object.keys(sheetsConfig).length > 0) {
          fileBuffers[templateFile] = await generateSpreadsheet(templateBuffer, taxData, sheetsConfig);
        } else {
          fileBuffers[templateFile] = templateBuffer;
        }
      }

      // Load scenario and build cell writes
      scenario = loadScenario(resolve(FIXTURES_DIR, "se-scenario-advanced.toml"));
      const writes = seCellWrites(scenario, seTaxYearStart(taxData));
      const reads = seReads();

      results = await runMultiFileSpreadsheet(fileBuffers, writes, reads, "Financialaccounts.xlsx", seOptions());
    }, 300000);

    // ── P&L assertions ───────────────────────────────────────────────────

    it("P&L: total sales matches expected", () => {
      expect(results["Profit & Loss Account"].B9).toBe(scenario.expected.total_sales);
    });

    it("P&L: sales Product A > 0", () => {
      expect(results["Profit & Loss Account"].B5).toBeGreaterThan(0);
    });

    it("P&L: admin expenses > 0", () => {
      expect(results["Profit & Loss Account"].B35).toBeGreaterThan(0);
    });

    it("P&L: gross profit = turnover - cost of sales", () => {
      const pl = results["Profit & Loss Account"];
      // B19 may include grants (B11) in gross profit
      expect(pl.B19).toBeCloseTo(pl.B9 + (pl.B11 || 0) - (pl.B17 || 0), 0);
    });

    it("P&L: operating profit = gross profit - admin expenses", () => {
      const pl = results["Profit & Loss Account"];
      expect(pl.B37).toBeCloseTo(pl.B19 - pl.B35, 0);
    });

    it("P&L: profit before tax = operating profit", () => {
      const pl = results["Profit & Loss Account"];
      expect(pl.B39).toBe(pl.B37);
    });

    // ── Income Tax assertions ─────────────────────────────────────────────

    it("Income Tax: profit = SE Full tax-basis profit, which the short return restates less its own missing boxes", () => {
      // Income Tax!E5 reads 'SE Full'!O210, the tax-basis profit -- P&L!B39
      // is the accounting profit, which is not the same figure once real
      // capital allowances and depreciation are in play (accounting
      // depreciation is added back and replaced by capital allowances for
      // income tax purposes). SE Short!D106 derives the same figure through
      // the SA103S boxes, except that the short return has no box for the
      // zero-emission car allowance (2,500), the Structures and Buildings
      // Allowance (1,800 standard, box 53, plus 20,000 x 10% x 187/365 =
      // 1,024.6575342466 Freeport, box 53.1), the non-taxable income
      // adjustment (350) or the adjustment for change of accounting
      // practice (90, added) the book states on SE Full alone.
      expect(results["Income Tax"].E5).toBe(results["SE Full"].O210);
      expect(results["SE Short"].D106 - results["Income Tax"].E5).toBeCloseTo(2500 + 1800 + (20000 * 0.1 * 187) / 365 + 350 - 90, 6);
    });

    it("Income Tax: the taper takes all but 937.42 of the allowance, half the excess over 100,000 being 11,632.58", () => {
      // 123,265.15 is 23,265.15 over the 100,000 threshold. Half of that is
      // 11,632.58, so 937.42 of the 12,570 allowance survives.
      expect(results["Income Tax"].E6).toBeCloseTo(937.4245, 4);
    });

    it("Income Tax: taxable income = profit - allowance", () => {
      const tax = results["Income Tax"];
      expect(tax.E7).toBeCloseTo(tax.E5 - tax.E6, 6);
    });

    it("Income Tax: total income tax > 0", () => {
      expect(results["Income Tax"].E11).toBeGreaterThan(0);
    });

    it("Income Tax: NI Class 4 > 0", () => {
      expect(results["Income Tax"].E15).toBeGreaterThan(0);
    });

    it("Income Tax: total tax + NI > 0", () => {
      expect(results["Income Tax"].E18).toBeGreaterThan(0);
    });

    it("Income Tax: total = income tax + transition profit tax + NI", () => {
      const tax = results["Income Tax"];
      expect(tax.E18).toBeCloseTo(tax.E11 + (tax.E14 || 0) + (tax.E15 || 0) + (tax.E16 || 0), 0);
    });

    // The statutory charge on this fixture's profit, worked out by hand from
    // the 2025-26 rates rather than from anything the sheet computes.
    it("charges the statutory 2025-26 tax on the advanced fixture profit", () => {
      const tax = results["Income Tax"];
      // 130,291.81 before the book's own SA103F statements: plus 640 goods
      // for own use (box 60), less 2,500 of allowances (box 52.1), 350 of
      // non-taxable income (box 62), the estate car's 540 special rate
      // allowance (box 51, 9,000 at 6%), the hatchback's 1,008 single asset
      // pool allowance (box 50, 8,000 at 18% on its 70% business share) and
      // the Schedule's own Structures and Buildings Allowance (1,800
      // standard, box 53, plus 20,000 x 10% x 187/365 = 1,024.657534
      // Freeport, box 53.1), plus the 90 adjustment for change of
      // accounting practice (box 71) that box 73 adds. The two cars' 4,000
      // and 3,125 depreciation leaves the net profit and comes back as
      // box 44.
      // The book also states a basis period record: box 69's overlap
      // profit is used up on the 2023-24 return only, so nothing carries
      // here; box 73.3's spread is the fixture's 6,000 transition balance
      // divided by the 3 years left in 2025-26 (2,000), plus the 1,000
      // election. Class 4 NIC runs over profit plus that spread (para
      // 72(3)); the income tax on it is a separate top-slice component
      // over taxable income plus the spread, run through the bands again
      // and taxed less what E11 already charges on taxable income alone.
      //   profit                  123,265.150966
      //   allowance                   937.424517   (12,570 - 11,632.575483)
      //   taxable                 122,327.726449
      //   basic      37,700.000000 x 0.20 =  7,540.000000
      //   higher     84,627.726449 x 0.40 = 33,851.090579
      //   income tax                      = 41,391.090579
      //   box 73.3 spread (2,000 + 1,000 election)        =  3,000.000000
      //   taxable + spread                                = 125,327.726449
      //   basic      37,700.000000 x 0.20 =   7,540.000000
      //   higher     87,440.000000 x 0.40 =  34,976.000000
      //   additional    187.726449 x 0.45 =      84.476902
      //   less income tax on taxable alone       -41,391.090579
      //   income tax on transition profit                 =  1,209.386322
      //   NI         37,700 x 0.06 = 2,262.00, 75,995.150966 x 0.02 = 1,519.903019
      //   tax and NI (income tax + transition profit tax + NI) = 46,382.379921
      expect(tax.E5).toBeCloseTo(123265.150966, 4);
      expect(tax.E6).toBeCloseTo(937.424517, 4);
      expect(tax.E7).toBeCloseTo(122327.726449, 4);
      expect(tax.E8).toBeCloseTo(7540, 2);
      expect(tax.E9).toBeCloseTo(33851.090579, 2);
      expect(tax.E10).toBe(0);
      expect(tax.E11).toBeCloseTo(41391.090579, 2);
      expect(results["SE Full"].D201).toBeCloseTo(3000, 2);
      expect(tax.E14).toBeCloseTo(1209.386322, 2);
      expect(tax.E15).toBeCloseTo(2262, 2);
      expect(tax.E16).toBeCloseTo(1519.903019, 2);
      expect(tax.E18).toBeCloseTo(46382.379921, 2);
    });

    // The two hire purchase agreements charge 2,000 and 1,100 of admin fees
    // and interest, paid out of the current account under bank code "B".
    // That is the code the P&L's own HP interest, lease and bank charges
    // line reads, so the line has to carry them alongside the 800 of
    // ordinary bank charges the year also paid.
    it("carries the hire purchase agreements' charges on the P&L finance line", () => {
      const agreementCharges = scenario.hp_agreements.reduce((total, a) => total + a.admin_charges + a.total_interest, 0);
      expect(agreementCharges).toBe(3100);
      expect(results["Profit & Loss Account"].B31).toBeCloseTo(3900, 6);
    });

    // ── Fixed assets: the Schedule nets the sold van out of the closing
    // book value instead of carrying its cost and depreciation forever.
    it("Schedule: closing NBV nets the van sold in the year off cost and depreciation", () => {
      const sched = results["Fixedassets.xlsx!Schedule"];
      // The van (30,000), the estate car (16,000), the hatchback (12,500)
      // and the laptop (3,000) brought forward, plus 36,500 bought in the
      // year; depreciation carried forward adds the two cars' 4,000 and
      // 5,000 brought forward and their 4,000 and 3,125 charges.
      expect(sched.E1).toBe(114000);
      expect(sched.J1).toBe(39963);
      expect(sched.W1).toBe(30000);
      expect(sched.X1).toBe(17328);
      expect(sched.K1).toBe(61365);
    });

    // ── Bank closing balance (6k) ────────────────────────────────────────

    it("Bank: Mar sheet has closing balance", () => {
      const bank = results["Bank.xlsx!Mar"];
      expect(bank).toBeDefined();
      // A2 = closing balance formula
      expect(bank.A2).toBeDefined();
    });

    // ── VAT quarterly (6j) ───────────────────────────────────────────────

    it("VAT Q1: has output VAT", () => {
      const q1 = results["Vat.xlsx!VATQtr1"];
      expect(q1).toBeDefined();
      expect(q1.G7).toBeDefined();
    });

    it("VAT Q5: declares the quarter after the year end on its own boxes", () => {
      const q5 = results["Vat.xlsx!VATQtr5"];
      expect(q5).toBeDefined();
      // The fifth return ends three months past the year end, on 30 June.
      const end = new Date(Date.UTC(1899, 11, 30) + q5.G5 * 24 * 60 * 60 * 1000);
      expect(end.getUTCMonth()).toBe(5);
      expect(end.getUTCDate()).toBe(30);
      // 6600 gross sales and 1080 gross purchases on the three straddling
      // sheet pairs dated April, May and June after the year end.
      expect(q5.G9).toBeCloseTo(1100, 6);
      expect(q5.G15).toBeCloseTo(180, 6);
      expect(q5.G23).toBeCloseTo(900, 6);
    });
  },
  300000,
);
