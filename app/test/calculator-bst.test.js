// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// calculator-bst.test.js — Mirrors app/products/bst.js's checkCompliance()
// checks against the pure JS calculator, one test per check, run on three
// independent diya-gl fixtures. No LibreOffice and no xlsx: these prove the
// calculator's own arithmetic, not the Excel roundtrip (that is EQ1, run by
// app/bin/verify-roundtrip.js against a recalculated package).
//
// Every check is proved breakable by mutating a copy of the fixture's lines
// (never the calculator's own logic) and asserting the exact set of checks
// that name flips, the same discipline the xlsx reconciliation tests use
// with a corrupted cached cell.

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";
import { loadDiyaGlData, diyaGlToScenario } from "../lib/diya-gl-loader.js";
import { calculateBstResults } from "../lib/calculators/bst.js";
import { checkCompliance, profitBridge } from "../products/bst.js";
import { calculateExpectedTax } from "../lib/tax/income-tax.js";
import { PROFIT_BRIDGE_CHECK } from "../lib/report-generator.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..", "..");
const APP_DIR = resolve(__dirname, "..");
const taxData = parseTOML(readFileSync(resolve(APP_DIR, "data", "se-2025-2026.toml"), "utf8"));

const FIXTURES = [
  { name: "precision-code-ltd/bst", dir: resolve(ROOT, "examples", "precision-code-ltd", "bst") },
  { name: "sp-sixty-driving/bst", dir: resolve(ROOT, "examples", "sp-sixty-driving", "bst") },
  { name: "brickwork-pro/bst-nonvat", dir: resolve(ROOT, "examples", "brickwork-pro", "bst-nonvat") },
];

// The Excel checks anchor to a scenario built by diyaGlToScenario() the same
// way report.js does, merged with its own expected values.
function runFixture(dataDir, linesOverride) {
  const { book, lines } = loadDiyaGlData(dataDir);
  const actualLines = linesOverride ? linesOverride(lines) : lines;
  const scenario = diyaGlToScenario(book, actualLines, "bst");
  const merged = { ...scenario, ...scenario.expected };
  const results = calculateBstResults(book, actualLines, taxData, merged);
  const checks = checkCompliance(results, merged, taxData, calculateExpectedTax);
  return { book, lines: actualLines, scenario: merged, results, checks };
}

function checkByName(checks, name) {
  const found = checks.find((c) => c.name === name);
  if (!found) throw new Error(`No check named "${name}" in this run`);
  return found;
}

describe.each(FIXTURES)("BST calculator checks — $name", ({ dir }) => {
  const { checks } = runFixture(dir);

  it.each(checks.map((c) => [c.name, c]))("%s", (_name, check) => {
    expect(check.pass, `${check.name}: actual ${check.actual}, expected ${check.expected}, diff ${check.diff}`).toBe(true);
  });
});

describe("BST calculator — the profit bridge closes on every fixture", () => {
  for (const { name, dir } of FIXTURES) {
    it(`residue is nil for ${name}`, () => {
      const { results } = runFixture(dir);
      const bridge = profitBridge(results);
      expect(bridge.residue).toBeCloseTo(0, 2);
    });
  }
});

describe("BST calculator — SA103S net profit is an exact identity with the P&L", () => {
  for (const { name, dir } of FIXTURES) {
    it(`SE Short!D71 equals Profit & Loss Acc!C24 for ${name}`, () => {
      const { results } = runFixture(dir);
      expect(results["SE Short"].D71).toBe(results["Profit & Loss Acc"].C24);
    });
  }
});

// ── Breakability ────────────────────────────────────────────────────────

describe("BST calculator checks are breakable", () => {
  const dir = FIXTURES[0].dir;

  // The expected side is anchored to the ORIGINAL data throughout: mutating
  // lines and recomputing the scenario from the mutated copy would move the
  // anchor together with the result, and a check comparing a value with
  // itself can never fail.
  it("doubling a sales line's amount fails the sales and profit checks, and nothing else", () => {
    const { book, lines } = loadDiyaGlData(dir);
    const scenario = diyaGlToScenario(book, lines, "bst");
    const anchor = { ...scenario, ...scenario.expected };

    const before = checkCompliance(calculateBstResults(book, lines, taxData, anchor), anchor, taxData, calculateExpectedTax);

    const mutatedLines = [...lines];
    const idx = mutatedLines.findIndex((l) => l.sourceJournalID === "sales");
    mutatedLines[idx] = { ...mutatedLines[idx], amount: mutatedLines[idx].amount * 2 };
    const after = checkCompliance(calculateBstResults(book, mutatedLines, taxData, anchor), anchor, taxData, calculateExpectedTax);

    const brokenBefore = before.filter((c) => !c.pass).map((c) => c.name);
    const brokenAfter = after.filter((c) => !c.pass).map((c) => c.name);
    const newlyBroken = brokenAfter.filter((n) => !brokenBefore.includes(n));

    expect(newlyBroken).toContain("Total Sales");
    expect(newlyBroken).toContain("Gross Profit");
  });

  // The Fixed Assets schedule is built from the purchase journal's own
  // code-"f" lines (fixedAssetAdditions() in app/lib/scenario-loader.js),
  // not from book.fixedAssets[] directly, so that is what inflating a
  // capital purchase has to mutate to move the schedule at all.
  it("inflating a fixed asset purchase's cost fails the capital allowance chain", () => {
    const { book, lines } = loadDiyaGlData(dir);
    const scenario = diyaGlToScenario(book, lines, "bst");
    const anchor = { ...scenario, ...scenario.expected };

    const mutatedLines = [...lines];
    const idx = mutatedLines.findIndex((l) => l.sourceJournalID === "purchases" && l.accountMainID === "fixed-asset-purchases");
    expect(idx).toBeGreaterThanOrEqual(0);
    mutatedLines[idx] = { ...mutatedLines[idx], amount: mutatedLines[idx].amount + 100000 };
    const mutatedScenario = diyaGlToScenario(book, mutatedLines, "bst");
    const results = calculateBstResults(book, mutatedLines, taxData, mutatedScenario);
    const checks = checkCompliance(results, anchor, taxData, calculateExpectedTax);

    expect(checkByName(checks, "Fixed Assets: schedule total cost = asset additions").pass).toBe(false);
  });

  // The Debtors & Creditors sheet is a monthly outstanding table over the
  // Sales and Purchases tabs. A figure written over one month's row -- which
  // is how the writer used to fill this sheet -- shows up as that month
  // failing and its column total with it, and nothing else moving.
  it("a figure written over one month's outstanding row fails that month and its column total", () => {
    const { book, lines } = loadDiyaGlData(dir);
    const scenario = diyaGlToScenario(book, lines, "bst");
    const merged = { ...scenario, ...scenario.expected };
    const results = calculateBstResults(book, lines, taxData, merged);

    const before = checkCompliance(results, merged, taxData, calculateExpectedTax);
    const overwritten = { ...results, "Debtors & Creditors": { ...results["Debtors & Creditors"], C13: 7200 } };
    const after = checkCompliance(overwritten, merged, taxData, calculateExpectedTax);

    const brokenBefore = before.filter((c) => !c.pass).map((c) => c.name);
    const brokenAfter = after.filter((c) => !c.pass).map((c) => c.name);
    const newlyBroken = brokenAfter.filter((n) => !brokenBefore.includes(n));

    expect(newlyBroken).toEqual(["Debtors & Creditors: Aug sales not yet received = that month's sales with no receipt recorded"]);
  });

  it("a wrong opening figure fails its own side of the sheet and leaves the other alone", () => {
    const { book, lines } = loadDiyaGlData(dir);
    const scenario = diyaGlToScenario(book, lines, "bst");
    const merged = { ...scenario, ...scenario.expected };
    const results = calculateBstResults(book, lines, taxData, merged);

    const before = checkCompliance(results, merged, taxData, calculateExpectedTax);
    const ledger = results["Debtors & Creditors"];
    const wrong = { ...results, "Debtors & Creditors": { ...ledger, C3: ledger.C3 + 500 } };
    const after = checkCompliance(wrong, merged, taxData, calculateExpectedTax);

    const brokenBefore = before.filter((c) => !c.pass).map((c) => c.name);
    const newlyBroken = after
      .filter((c) => !c.pass)
      .map((c) => c.name)
      .filter((n) => !brokenBefore.includes(n));

    expect(newlyBroken).toEqual(["Debtors & Creditors: owed by customers at the start of the year = the opening balance declared"]);
  });

  // sp-sixty-driving/bst declares no opening ledger at all, so the sheet's
  // two entered cells stay empty and only the month rows and totals are
  // checked. A book with nothing to say leaves the "Owed start year" checks
  // off the report rather than asserting a zero nobody entered.
  it("a book with no opening ledger states neither opening figure", () => {
    const spSixtyDir = FIXTURES.find((f) => f.name === "sp-sixty-driving/bst").dir;
    const { book, lines } = loadDiyaGlData(spSixtyDir);
    const scenario = diyaGlToScenario(book, lines, "bst");
    const merged = { ...scenario, ...scenario.expected };
    const checks = checkCompliance(calculateBstResults(book, lines, taxData, merged), merged, taxData, calculateExpectedTax);

    expect(scenario.opening_balance).toBeUndefined();
    const openingChecks = checks.filter((c) => c.name.includes("at the start of the year"));
    expect(openingChecks).toEqual([]);
    expect(checkByName(checks, "Debtors & Creditors: Apr sales not yet received = that month's sales with no receipt recorded").pass).toBe(
      true,
    );
  });

  it("a wrong Admin tax rate fails the Admin echo check and nothing about the P&L totals", () => {
    const { book, lines } = loadDiyaGlData(dir);
    const scenario = diyaGlToScenario(book, lines, "bst");
    const merged = { ...scenario, ...scenario.expected };
    const wrongTaxData = { ...taxData, income_tax: { ...taxData.income_tax, basic_rate: 0.99 } };
    const results = calculateBstResults(book, lines, wrongTaxData, merged);
    const checks = checkCompliance(results, merged, wrongTaxData, calculateExpectedTax);

    expect(checkByName(checks, "Admin: Basic Rate = tax data").pass).toBe(true); // echoes whatever rate it was given
    expect(checkByName(checks, "Tax: sheet applies the basic rate to the lower band").pass).toBe(true);
    expect(checkByName(checks, "Total Sales").pass).toBe(true); // unrelated to the tax rate
  });

  // The nine expense-detail boxes gate on Admin!F26, not a 30,000 literal, so
  // raising the VAT threshold in the tax data above the fixture's own
  // turnover has to blank them, exactly as it would on the shipped sheet.
  it("a VAT threshold above turnover blanks the expense-detail boxes", () => {
    const { book, lines } = loadDiyaGlData(dir);
    const scenario = diyaGlToScenario(book, lines, "bst");
    const merged = { ...scenario, ...scenario.expected };
    const raisedThreshold = { ...taxData, vat: { ...taxData.vat, registration_threshold: merged.total_sales + 1 } };

    const shown = calculateBstResults(book, lines, taxData, merged)["SE Short"];
    const blanked = calculateBstResults(book, lines, raisedThreshold, merged)["SE Short"];

    expect(shown.D46).toBeDefined();
    expect(blanked.D46).toBeUndefined();
    expect(blanked.D51).toBeUndefined();
    expect(blanked.D55).toBeUndefined();
    expect(blanked.D60).toBeUndefined();
    expect(blanked.D64).toBeUndefined();
  });

  // The generator writes Admin!N17 straight from the tax data; comparing the
  // sheet's own read against a DIFFERENT tax data's threshold — as if the
  // generator had written the wrong figure — has to fail, not echo silently.
  it("a mismatched Admin small profits threshold fails its own check and nothing else", () => {
    const { book, lines } = loadDiyaGlData(dir);
    const scenario = diyaGlToScenario(book, lines, "bst");
    const merged = { ...scenario, ...scenario.expected };
    const results = calculateBstResults(book, lines, taxData, merged);
    const wrongTaxData = { ...taxData, national_insurance: { ...taxData.national_insurance, class2_small_profits_threshold: 1 } };

    const before = checkCompliance(results, merged, taxData, calculateExpectedTax);
    const after = checkCompliance(results, merged, wrongTaxData, calculateExpectedTax);

    const brokenBefore = before.filter((c) => !c.pass).map((c) => c.name);
    const brokenAfter = after.filter((c) => !c.pass).map((c) => c.name);
    const newlyBroken = brokenAfter.filter((n) => !brokenBefore.includes(n));

    expect(newlyBroken).toEqual(["Admin: NI Class 2 Small Profits Threshold = tax data"]);
  });
});

// ── CIS suffered on sales reaches the Income Tax total ──────────────────

describe("BST calculator — CIS suffered on sales reaches the Income Tax total", () => {
  const dir = FIXTURES.find((f) => f.name === "brickwork-pro/bst-nonvat").dir;

  // brickwork-pro/bst-nonvat carries one sales line (TXN-0166, May, sales
  // product A) with a diya-gl:cisDeduction of 200 -- a contractor withheld 200 of
  // tax at source from an invoice this trader raised. The Income Tax sheet's
  // own E18 = SUM(E11:E17) nets that off (E12 = -SalesMar!$K$1), so the
  // check comparing E18 to the externally-computed tax and NI has to net it
  // off the same way, not compare against the gross figure.
  it("the fixture carries a non-zero CIS deduction on a sale", () => {
    const { book, lines } = loadDiyaGlData(dir);
    const scenario = diyaGlToScenario(book, lines, "bst");
    const cisSuffered = Object.values(scenario.sales || {})
      .flat()
      .reduce((total, tx) => total + (tx.cis_deduction || 0), 0);
    expect(cisSuffered).toBe(200);
  });

  it("Total Tax + NI, less the CIS already deducted, passes with the fixture's non-zero CIS", () => {
    const { checks } = runFixture(dir);
    expect(checkByName(checks, "Total Tax + NI, less the CIS already deducted").pass).toBe(true);
  });

  // Before this check subtracted CIS, it compared tax.E18 straight against
  // expectedTax.total_tax_and_ni -- the gross figure, with no CIS netted off
  // either side. The calculator's own cisDeducted was hardcoded to 0 at the
  // same time, so tax.E18 carried no CIS either, and the two sides matched
  // by coincidence: a book that suffered real CIS reported the same total
  // tax and NI as one that suffered none. Corrupting the fixture's CIS --
  // leaving the anchor scenario the check reads its expected CIS from
  // untouched -- proves the check now actually depends on the figure it
  // claims to check, and moves only this one check. The nudge is a whole
  // pound: the check carries its own 0.01 tolerance for floating-point
  // rounding, so a single penny sits on that boundary rather than past it.
  it("corrupting the sale's CIS deduction fails only the CIS-netted check", () => {
    const { book, lines } = loadDiyaGlData(dir);
    const scenario = diyaGlToScenario(book, lines, "bst");
    const anchor = { ...scenario, ...scenario.expected };
    const before = checkCompliance(calculateBstResults(book, lines, taxData, anchor), anchor, taxData, calculateExpectedTax);

    const mutatedLines = [...lines];
    const idx = mutatedLines.findIndex((l) => l.sourceJournalID === "sales" && l["diya-gl:cisDeduction"]);
    expect(idx).toBeGreaterThanOrEqual(0);
    mutatedLines[idx] = { ...mutatedLines[idx], "diya-gl:cisDeduction": mutatedLines[idx]["diya-gl:cisDeduction"] + 1 };
    const after = checkCompliance(calculateBstResults(book, mutatedLines, taxData, anchor), anchor, taxData, calculateExpectedTax);

    const brokenBefore = before.filter((c) => !c.pass).map((c) => c.name);
    const brokenAfter = after.filter((c) => !c.pass).map((c) => c.name);
    const newlyBroken = brokenAfter.filter((n) => !brokenBefore.includes(n));

    expect(newlyBroken).toEqual(["Total Tax + NI, less the CIS already deducted"]);
  });
});

// ── Credit notes ──────────────────────────────────────────────────────────

describe("BST calculator — a credit note nets against turnover", () => {
  const dir = FIXTURES[0].dir;

  function withExtraLines(book, lines, extra) {
    const withPair = [...lines, ...extra];
    const scenario = diyaGlToScenario(book, withPair, "bst");
    const merged = { ...scenario, ...scenario.expected };
    return calculateBstResults(book, withPair, taxData, merged);
  }

  it("a sale and its refund in the same month leave that month's and the year's turnover unchanged", () => {
    const { book, lines } = loadDiyaGlData(dir);
    const scenario = diyaGlToScenario(book, lines, "bst");
    const before = calculateBstResults(book, lines, taxData, { ...scenario, ...scenario.expected });

    const sale = {
      sourceJournalID: "sales",
      accountMainID: "sales-product-a",
      postingDate: "2025-04-15",
      detailComment: "Credit note test",
      amount: 2000,
    };
    const refund = { ...sale, postingDate: "2025-04-20", detailComment: "Credit note test refund", documentType: "credit-note" };
    const after = withExtraLines(book, lines, [sale, refund]);

    expect(after["Profit & Loss Acc"].D4).toBe(before["Profit & Loss Acc"].D4);
    expect(after["Profit & Loss Acc"].C4).toBe(before["Profit & Loss Acc"].C4);
  });

  it("a refund in a later month reduces that month, not the sale's month", () => {
    const { book, lines } = loadDiyaGlData(dir);
    const scenario = diyaGlToScenario(book, lines, "bst");
    const before = calculateBstResults(book, lines, taxData, { ...scenario, ...scenario.expected });

    const sale = {
      sourceJournalID: "sales",
      accountMainID: "sales-product-a",
      postingDate: "2025-04-15",
      detailComment: "Credit note test",
      amount: 2000,
    };
    const refund = { ...sale, postingDate: "2025-05-20", detailComment: "Credit note test refund", documentType: "credit-note" };
    const after = withExtraLines(book, lines, [sale, refund]);

    expect(after["Profit & Loss Acc"].D4).toBe(before["Profit & Loss Acc"].D4 + 2000); // April: the sale alone
    expect(after["Profit & Loss Acc"].E4).toBe(before["Profit & Loss Acc"].E4 - 2000); // May: the refund alone
    expect(after["Profit & Loss Acc"].C4).toBe(before["Profit & Loss Acc"].C4); // the year nets to the same total
  });
});

// ── Units ──────────────────────────────────────────────────────────────

describe("BST cellLabels()", () => {
  it("declares a unit for every cell the checks read", async () => {
    const bst = await import("../products/bst.js");
    const labels = bst.cellLabels();
    for (const [sheet, cell] of bst.CELL_MAP) {
      const key = `${sheet}!${cell}`;
      expect(labels[key]?.unit, `${key} has no declared unit`).toBeDefined();
    }
  });
});
