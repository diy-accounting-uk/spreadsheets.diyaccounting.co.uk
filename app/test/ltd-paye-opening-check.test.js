// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// ltd-paye-opening-check.test.js — the PAYE creditor check counts the PAYE
// the company owed at the year start. A book whose opening journal owes HMRC
// £1,000 of PAYE carries it to the year end on trial balance row 34, and the
// check expects it there; the same book with the opening balance dropped from
// the expectation fails the check by exactly that £1,000.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData, diyaGlToScenario, extractTaxDataFromBook } from "../lib/diya-gl-loader.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { calculateExpectedTax } from "../lib/tax/income-tax.js";
import { checkCompliance } from "../products/ltd.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const PAYE_CHECK = "Trial Balance: PAYE creditor = the year's payroll deductions less the payments coded RP";
const OWED = 1000;

function openingLine(entryNumber, accountMainID, debitCreditCode, lineItemComment) {
  return {
    entryNumber,
    sourceJournalID: "journal",
    postingDate: "2025-04-01",
    accountMainID,
    debitCreditCode,
    amount: OWED,
    documentType: "journal",
    documentReference: "OB-001",
    detailComment: "Opening balances",
    lineItemComment,
    taxCode: "OS",
    taxRate: 0,
  };
}

const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd", "full"));
const owing = [
  ...lines,
  openingLine("TXN-OB-PAYE", "paye-and-ni-liability", "C", "PAYE owed at the year start"),
  openingLine("TXN-OB-PAYE-RESERVE", "retained-earnings", "D", "Profit brought forward, less the PAYE owed"),
];

function checksOf(expectation) {
  const taxData = extractTaxDataFromBook(book, "ltd");
  const scenario = diyaGlToScenario(book, owing, "ltd");
  const results = calculateFromDiyaGl(book, owing, "ltd", taxData, scenario);
  return {
    scenario,
    results,
    checks: checkCompliance(results, expectation(scenario), taxData, calculateExpectedTax, null, { book, lines: owing }),
  };
}

describe("the PAYE creditor check", () => {
  it("counts the PAYE owed at the year start, and every check passes", () => {
    const { scenario, checks } = checksOf((s) => ({ ...s, ...s.expected }));
    expect(scenario.opening_balance.paye_due).toBe(OWED);
    expect(checks.find((check) => check.name === PAYE_CHECK).pass).toBe(true);
    expect(checks.filter((check) => !check.pass).map((check) => check.name)).toEqual([]);
  });

  it("fails by the opening balance when the expectation leaves it out", () => {
    const { checks } = checksOf((s) => ({ ...s, ...s.expected, opening_balance: { ...s.opening_balance, paye_due: 0 } }));
    const check = checks.find((entry) => entry.name === PAYE_CHECK);
    expect(check.pass).toBe(false);
    expect(check.actual - check.expected).toBeCloseTo(OWED, 2);
  });
});
