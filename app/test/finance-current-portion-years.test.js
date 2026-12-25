// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// finance-current-portion-years.test.js — the hire purchase and lease parts
// due within one year across two years. Precision Code Ltd holds two hire
// purchase agreements (June and September 2025, twenty monthly payments in
// arrears) and, here, its printer lease of 150.00 a quarter in advance from
// 10 April 2025 as a finance lease. Rolled forward, the second year opens with
// the first year's split between rows 40 and 41, carries the agreements, and
// works out their part due within one year again. Each lease payment leaves
// leasing charges in the month it falls due. A payment is made by a date
// when it falls due on or before it.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";
import { loadDiyaGlData, diyaGlToScenario, extractTaxDataFromBook } from "../lib/diya-gl-loader.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { calculateLtdTrialBalance, ltdLeaseRows } from "../lib/calculators/ltd.js";
import { rollForward } from "../lib/diya-gl-roll-forward.js";
import { leaseAt, paymentMonthsBetween } from "../lib/leases.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const example = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd", "full"));
const rateData = parseTOML(readFileSync(resolve(ROOT, "app", "data", "ltd-2027.toml"), "utf8"));

const PRINTER = {
  leaseID: "LS-PRINTER",
  description: "Office printer",
  assetClass: "computerTechnology",
  commencementDate: "2025-04-10",
  termMonths: 36,
  payment: 150,
  paymentFrequency: "quarterly",
  paymentTiming: "advance",
  discountRate: 0.08,
  classification: "finance",
};
const book = { ...example.book, leases: [PRINTER] };
const lines = example.lines.map((line) =>
  String(line.accountMainID) === "leasing-charges" ? { ...line, "diya-gl:leaseID": PRINTER.leaseID } : line,
);

function figures(forBook, forLines) {
  const taxData = extractTaxDataFromBook(forBook, "ltd");
  const scenario = diyaGlToScenario(forBook, forLines, "ltd");
  const results = calculateFromDiyaGl(forBook, forLines, "ltd", taxData, scenario);
  const { trialBalance } = calculateLtdTrialBalance(forBook, forLines, taxData, scenario);
  return { results, tb: trialBalance, scenario };
}

const day = (iso) => new Date(`${iso}T00:00:00Z`);
const first = figures(book, lines);
const rolled = rollForward(book, lines, rateData);
const second = figures(rolled.book, rolled.lines);

describe("the payments made by a date", () => {
  it("count a payment due on the 31st as due on the last day of a shorter month", () => {
    expect(paymentMonthsBetween(day("2025-01-31"), day("2025-02-28"))).toBe(1);
    expect(paymentMonthsBetween(day("2025-01-31"), day("2025-02-27"))).toBe(0);
    expect(paymentMonthsBetween(day("2025-06-15"), day("2025-06-14"))).toBe(-1);
  });

  it("count the payment due in the last month of the year when the year ends after its day", () => {
    const monthly = { payment: 100, payments_a_year: 12, term_months: 24, rate: 0.06, on_balance_sheet: true };
    expect(leaseAt({ ...monthly, advance: true }, day("2025-06-15"), day("2026-03-31")).paymentsMade).toBe(10);
    expect(leaseAt({ ...monthly, advance: false }, day("2025-06-15"), day("2026-03-31")).paymentsMade).toBe(9);
    expect(leaseAt({ ...monthly, advance: false }, day("2025-06-15"), day("2026-03-14")).paymentsMade).toBe(8);
  });
});

describe("the second year, rolled forward", () => {
  it("carries the hire purchase agreements still running", () => {
    expect(rolled.book.hpAgreements.map((agreement) => agreement.agreementID)).toEqual(["HP-2025-01", "HP-2025-02"]);
  });

  it("takes no amount financed onto long-term creditors for an agreement brought forward", () => {
    expect(first.results["Fixedassets.xlsx!HPfinance"].E2).toBe(20000);
    expect(second.results["Fixedassets.xlsx!HPfinance"].E2).toBe(0);
  });

  it("works out the hire purchase due within one year of each year end and of the year start", () => {
    const hp = second.results["Fixedassets.xlsx!HPfinance"];
    // HP-2025-02 has two payments of 350.00 capital left after 31 March 2027
    // (April and May 2027): the admin charges are in the finance charge, so the
    // capital is the 7,000.00 financed over twenty payments. HP-2025-01 ends in
    // February 2027.
    expect(hp.M2).toBeCloseTo(700, 2);
    expect(hp.N2).toBeCloseTo(first.results["Fixedassets.xlsx!HPfinance"].M2, 2);
    expect(hp.N2).toBeCloseTo(11350, 2);
  });

  it("opens rows 40 and 41 with the first year's closing split, so the previous year's column shows it", () => {
    expect(second.tb.D41).toBeCloseTo(first.tb.EJ41, 2);
    expect(second.tb.D40).toBeCloseTo(first.tb.EJ40, 2);
    expect(second.results["Fixedassets.xlsx!Leases"].AH15).toBeCloseTo(first.results["Fixedassets.xlsx!Leases"].AC15, 2);
  });

  it("closes row 41 with the second year's parts due within one year, and the trial balance still balances", () => {
    const leases = second.results["Fixedassets.xlsx!Leases"];
    expect(second.tb.EJ41).toBeCloseTo(-(700 + leases.AC15), 2);
    expect(second.results.PubBalSht.E19).toBeCloseTo(700 + leases.AC15, 2);
    expect(Math.abs(second.tb.EJ91)).toBeLessThanOrEqual(0.01);
  });
});

describe("the lease payments month by month", () => {
  const MONTHS = ["AI", "AJ", "AK", "AL", "AM", "AN", "AO", "AP", "AQ", "AR", "AS", "AT"];

  it("fall in April, July, October and January", () => {
    const [row] = ltdLeaseRows(book, first.scenario);
    expect(MONTHS.map((column) => row[column])).toEqual([150, 0, 0, 150, 0, 0, 150, 0, 0, 150, 0, 0]);
    expect(MONTHS.reduce((total, column) => total + row[column], 0)).toBeCloseTo(row.Z, 6);
  });

  it("leave leasing charges in the month each is paid, so no month of the management profit and loss goes negative", () => {
    const plain = figures(example.book, example.lines);
    const monthColumns = ["C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M", "N"];
    const moved = monthColumns.map((column) => first.results["MnthP&L"][`${column}32`] - plain.results["MnthP&L"][`${column}32`]);
    expect(moved.map((value) => Math.round(value * 100) / 100)).toEqual([-150, 0, 0, -150, 0, 0, -150, 0, 0, -150, 0, 0]);
    expect(monthColumns.every((column) => first.results["MnthP&L"][`${column}32`] >= 0)).toBe(true);
  });
});
