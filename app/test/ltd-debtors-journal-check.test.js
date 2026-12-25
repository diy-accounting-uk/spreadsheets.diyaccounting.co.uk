// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// ltd-debtors-journal-check.test.js — the "trade debtors = closing debtors"
// check takes an in-year journal on trade debtors. The BrickWork Pro
// accruals book with £600 of income accrued to trade debtors by journal
// passes it, and fails it by exactly £600 when the expectation carries no
// journals. The journal's other leg, on a turnover account, reaches the
// Total Sales expectation the same way.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData, diyaGlToScenario, extractTaxDataFromBook } from "../lib/diya-gl-loader.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { calculateExpectedTax } from "../lib/tax/income-tax.js";
import { checkCompliance } from "../products/ltd.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const DEBTORS_CHECK = "Published balance sheet: trade debtors = closing debtors";
const ACCRUED = 600;

function journalLine(entryNumber, lineNumber, accountMainID, debitCreditCode) {
  return {
    entryNumber,
    lineNumber,
    sourceJournalID: "journal",
    entryType: "adjusting",
    postingDate: "2026-02-28",
    accountMainID,
    debitCreditCode,
    amount: ACCRUED,
    documentType: "journal",
    documentReference: "JNL-DR-001",
    detailComment: "Work done in February, invoiced in April",
  };
}

const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "brickwork-pro-accruals", "ltd"));
const accrued = [...lines, journalLine("TXN-JNL-DR-1", 1, "trade-debtors", "D"), journalLine("TXN-JNL-DR-2", 2, "sales-product-a", "C")];

function debtorsCheck(withJournals) {
  const taxData = extractTaxDataFromBook(book, "ltd");
  const scenario = diyaGlToScenario(book, accrued, "ltd");
  const results = calculateFromDiyaGl(book, accrued, "ltd", taxData, scenario);
  const expected = { ...scenario, ...scenario.expected };
  if (!withJournals) delete expected.journals;
  const checks = checkCompliance(results, expected, taxData, calculateExpectedTax, null, { book, lines: accrued });
  return { checks, check: checks.find((entry) => entry.name === DEBTORS_CHECK) };
}

describe("the closing debtors check", () => {
  it("takes the journal on trade debtors, and every check passes", () => {
    const { checks, check } = debtorsCheck(true);
    expect(check).toBeDefined();
    expect(check.pass).toBe(true);
    expect(checks.filter((entry) => !entry.pass).map((entry) => entry.name)).toEqual([]);
  });

  it("fails by the journal when the expectation carries no journals", () => {
    const { check } = debtorsCheck(false);
    expect(check.pass).toBe(false);
    expect(check.actual - check.expected).toBeCloseTo(ACCRUED, 2);
  });

  it("goes with a Total Sales expectation that takes the journal on the turnover account", () => {
    const sales = (bookLines) => diyaGlToScenario(book, bookLines, "ltd").expected.total_sales;
    expect(sales(accrued) - sales(lines)).toBe(ACCRUED);
  });
});
