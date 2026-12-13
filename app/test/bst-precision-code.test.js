// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// bst-e2e.test.js — End-to-end tests for the BST template.
// Loads the bst-scenario-basic.toml fixture, injects via the product module,
// and validates P&L, tax, stock, and debtors/creditors.
//
// Requires: LibreOffice installed (https://www.libreoffice.org/download/)

import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { runSpreadsheet, hasLibreOffice } from "../lib/spreadsheet-runner.js";
import { generateSpreadsheet } from "../lib/generator.js";
import { loadScenario } from "../lib/scenario-loader.js";
import { cellWrites as bstCellWrites, standardReads as bstStandardReads, checkCompliance as bstCheckCompliance } from "../products/bst.js";
import { parse as parseTOML } from "smol-toml";
import { calculateExpectedTax } from "../lib/tax/income-tax.js";

const SKIP = !hasLibreOffice();
const describeCalc = SKIP ? describe.skip : describe;

const __dirname = dirname(fileURLToPath(import.meta.url));
const APP_DIR = resolve(__dirname, "..");
const BST_DIR = resolve(APP_DIR, "templates", "bst");
const DATA_DIR = resolve(APP_DIR, "data");
const FIXTURES_DIR = resolve(APP_DIR, "test", "fixtures");

let generatedXlsx;
let taxData;
let scenario;

beforeAll(async () => {
  if (SKIP) return;
  const templateBuffer = readFileSync(resolve(BST_DIR, "bst-excel.xlsx"));
  taxData = parseTOML(readFileSync(resolve(DATA_DIR, "se-2025-2026.toml"), "utf8"));
  const productMeta = parseTOML(readFileSync(resolve(BST_DIR, "meta.toml"), "utf8"));
  generatedXlsx = await generateSpreadsheet(templateBuffer, taxData, productMeta.sheets);
  scenario = loadScenario(resolve(FIXTURES_DIR, "bst-scenario-basic.toml"));
}, 30000);

describeCalc("BST end-to-end: Precision Code basic scenario", () => {
  let results;
  let checks;

  beforeAll(async () => {
    const writes = bstCellWrites(scenario);
    const reads = bstStandardReads();
    results = await runSpreadsheet(generatedXlsx, writes, reads);
    checks = bstCheckCompliance(results, scenario.expected, taxData, calculateExpectedTax);
  }, 120000);

  // ── P&L assertions ───────────────────────────────────────────────────

  it("P&L: turnover matches expected total_sales", () => {
    expect(results["Profit & Loss Acc"].C4).toBe(scenario.expected.total_sales);
  });

  it("P&L: gross profit matches expected", () => {
    expect(results["Profit & Loss Acc"].C9).toBe(scenario.expected.gross_profit);
  });

  it("P&L: premises costs match expected", () => {
    expect(results["Profit & Loss Acc"].C12).toBe(scenario.expected.total_premises);
  });

  it("P&L: general admin matches expected", () => {
    expect(results["Profit & Loss Acc"].C14).toBe(scenario.expected.total_gen_admin);
  });

  it("P&L: legal & professional matches expected", () => {
    expect(results["Profit & Loss Acc"].C18).toBe(scenario.expected.total_legal);
  });

  it("P&L: net profit matches expected", () => {
    expect(results["Profit & Loss Acc"].C24).toBe(scenario.expected.net_profit);
  });

  // ── Income Tax assertions ─────────────────────────────────────────────

  it("Income Tax: profit from self employment > 0", () => {
    expect(results["Income Tax"].E5).toBeGreaterThan(0);
  });

  it("Income Tax: the taper leaves this profit no personal allowance", () => {
    // 226,508 is more than twice the taper threshold above it, so the whole
    // 12,570 allowance is withdrawn.
    expect(results["Income Tax"].E6).toBe(0);
  });

  it("Income Tax: taxable income = profit - personal allowance", () => {
    const tax = results["Income Tax"];
    expect(tax.E7).toBe(tax.E5 - tax.E6);
  });

  it("Income Tax: basic rate tax calculated correctly", () => {
    const taxableIncome = results["Income Tax"].E7;
    const basicBand = taxData.income_tax.basic_band_end;
    const expectedTax = Math.min(taxableIncome, basicBand) * taxData.income_tax.basic_rate;
    expect(results["Income Tax"].E8).toBeCloseTo(expectedTax, 0);
  });

  it("Income Tax: total liability = income tax + NI", () => {
    const total = results["Income Tax"].E18;
    const incomeTax = results["Income Tax"].E11;
    const ni15 = results["Income Tax"].E15 || 0;
    const ni16 = results["Income Tax"].E16 || 0;
    expect(total).toBeCloseTo(incomeTax + ni15 + ni16, 0);
  });

  // The statutory charge on this fixture's profit, worked out by hand from the
  // 2025-26 rates rather than from anything the sheet computes:
  //   profit                    225,788
  //   allowance                       0  (12,570 - (225,788 - 100,000) / 2, floored)
  //   basic      37,700 x 0.20 =  7,540.00
  //   higher     87,440 x 0.40 = 34,976.00   (125,140 - 37,700)
  //   additional 100,648 x 0.45 = 45,291.60  (225,788 - 125,140)
  //   income tax               = 87,807.60
  //   NI         37,700 x 0.06 =  2,262.00, 175,518 x 0.02 = 3,510.36
  //   tax and NI               = 93,579.96
  it("charges the statutory 2025-26 tax on the basic fixture profit", () => {
    const tax = results["Income Tax"];
    expect(tax.E5).toBe(225788);
    expect(tax.E6).toBe(0);
    expect(tax.E8).toBeCloseTo(7540, 2);
    expect(tax.E9).toBeCloseTo(34976, 2);
    expect(tax.E10).toBeCloseTo(45291.6, 2);
    expect(tax.E11).toBeCloseTo(87807.6, 2);
    expect(tax.E15).toBeCloseTo(2262, 2);
    expect(tax.E16).toBeCloseTo(3510.36, 2);
    expect(tax.E18).toBeCloseTo(93579.96, 2);
  });

  // ── Compliance check assertions ────────────────────────────────────────
  // checkCompliance() derives its own expected figures from taxData and
  // scenario.expected rather than reading the sheet's own cells, so these
  // prove the check function agrees with the recalculated workbook on top
  // of the hand-worked cell assertions above.

  it("Income Tax check passes", () => {
    const taxCheck = checks.find((c) => c.name === "Income Tax");
    expect(taxCheck).toBeDefined();
    expect(taxCheck.pass).toBe(true);
  });

  it("NI Class 4 check passes", () => {
    const niCheck = checks.find((c) => c.name === "NI Class 4 (lower)");
    expect(niCheck).toBeDefined();
    expect(niCheck.pass).toBe(true);
  });

  it("total tax + NI check passes", () => {
    const totalCheck = checks.find((c) => c.name === "Total Tax + NI, less the CIS already deducted");
    expect(totalCheck).toBeDefined();
    expect(totalCheck.pass).toBe(true);
  });

  // ── Stock assertions ──────────────────────────────────────────────────

  it("Stock: opening value stored", () => {
    expect(results.PurchasesStock.D5).toBe(scenario.stock.opening);
  });

  it("Stock: closing value stored", () => {
    expect(results.PurchasesStock.D30).toBe(scenario.stock.closing);
  });

  // ── Debtors & Creditors assertions ────────────────────────────────────

  it("Debtors: what was owed by customers when the year opened", () => {
    expect(results["Debtors & Creditors"].C3).toBe(scenario.opening_balance.trade_debtors);
  });

  it("Creditors: what was owed to suppliers when the year opened", () => {
    expect(results["Debtors & Creditors"].F3).toBe(scenario.opening_balance.trade_creditors);
  });

  // Every sale and purchase is paid by bank except the last month's, so a
  // paid month's row holds the sheet's blank -- IF(F<>0, IF(D>0, " ", F), " ")
  // with the payment in D switching each row off -- and March's row carries
  // that month's unpaid sales.
  const unpaid = (transactions) => transactions.filter((tx) => !tx.payment && !tx.mileage).reduce((s, tx) => s + tx.amount, 0);

  it("Debtors: a paid month's row is blank and the last month's carries its unreceived sales", () => {
    const dc = results["Debtors & Creditors"];
    expect(scenario.sales.apr.every((tx) => tx.payment)).toBe(true);
    expect(dc.C5).toBe("");
    expect(unpaid(scenario.sales.mar)).toBeGreaterThan(0);
    expect(dc.C27).toBe(unpaid(scenario.sales.mar));
  });

  // A mileage-log purchase writes miles rather than a value, so its row
  // leaves the outstanding column blank however it was settled.
  it("Creditors: a paid month's row is blank and the last month's carries its unpaid purchases, mileage aside", () => {
    const dc = results["Debtors & Creditors"];
    expect(dc.F5).toBe("");
    expect(dc.F27).toBe(unpaid(scenario.purchases.mar));
  });

  it("Debtors & Creditors: the column totals are the opening figure plus every month still owed", () => {
    const dc = results["Debtors & Creditors"];
    const months = Object.keys(scenario.sales);
    const salesOutstanding = months.reduce((s, m) => s + unpaid(scenario.sales[m]), 0);
    const purchasesOutstanding = months.reduce((s, m) => s + unpaid(scenario.purchases[m]), 0);
    expect(dc.C29).toBe(scenario.opening_balance.trade_debtors + salesOutstanding);
    expect(dc.F29).toBe(scenario.opening_balance.trade_creditors + purchasesOutstanding);
    expect(dc.C29).toBe(41800);
  });
});
