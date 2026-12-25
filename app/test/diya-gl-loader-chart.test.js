// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-loader-chart.test.js — a Basic Sole Trader book kept on the Taxi
// Driver chart, sp-sixty-driving/bst: each purchase account has a code
// letter, and its legal fees and its fixed asset land where the fixture's own
// lines say.

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";
import { loadDiyaGlData, diyaGlToScenario } from "../lib/diya-gl-loader.js";
import { calculateBstResults } from "../lib/calculators/bst.js";
import { BST_PURCHASE_CODE_MAP, assertPurchaseCodesCoverChart } from "../lib/scenario-extractor.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..", "..");
const APP_DIR = resolve(__dirname, "..");
const taxData = parseTOML(readFileSync(resolve(APP_DIR, "data", "se-2025-2026.toml"), "utf8"));
const DIR = resolve(ROOT, "examples", "sp-sixty-driving", "bst");

function runFixture(book, lines) {
  const scenario = diyaGlToScenario(book, lines, "bst");
  const merged = { ...scenario, ...scenario.expected };
  const results = calculateBstResults(book, lines, taxData, merged);
  return { scenario, results };
}

function purchaseLinesFor(lines, accountMainID) {
  return lines.filter((l) => l.sourceJournalID === "purchases" && l.accountMainID === accountMainID);
}

describe("a Basic Sole Trader book on the Taxi Driver chart", () => {
  it.each([
    ["the Taxi Driver chart", DIR],
    ["its own chart", resolve(ROOT, "examples", "precision-code-ltd", "bst")],
  ])("has a code letter for each purchase account of a book on %s", (_, dir) => {
    const { book } = loadDiyaGlData(dir);
    expect(() => assertPurchaseCodesCoverChart(book, BST_PURCHASE_CODE_MAP, "BST_PURCHASE_CODE_MAP")).not.toThrow();
  });

  it("puts legal and professional fees in their own column", () => {
    const { book, lines } = loadDiyaGlData(DIR);
    const legalTotal = purchaseLinesFor(lines, "legal-and-professional").reduce((sum, l) => sum + l.amount, 0);
    expect(legalTotal).toBe(750);

    const { scenario, results } = runFixture(book, lines);

    // Legal & professional, not capitalised as a fixed asset.
    expect(results["Profit & Loss Acc"].C18).toBe(750);
    expect((scenario.fixed_asset_additions || []).map((a) => a.cost)).not.toContain(400);
    expect((scenario.fixed_asset_additions || []).map((a) => a.cost)).not.toContain(350);
  });

  it("capitalises a fixed asset purchase, which feeds the capital allowances", () => {
    const { book, lines } = loadDiyaGlData(DIR);
    const assetLines = purchaseLinesFor(lines, "fixed-asset-purchases");
    expect(assetLines).toHaveLength(1);
    expect(assetLines[0].amount).toBe(200);

    const { scenario, results } = runFixture(book, lines);

    expect(scenario.fixed_asset_additions.map((a) => a.cost)).toContain(200);
    expect(scenario.expected.fixed_asset_cost).toBe(200);
    expect(results["Fixed Assets"].E1).toBe(200);
    expect(results.PurchasesMar.X1).toBe(200);
  });
});
