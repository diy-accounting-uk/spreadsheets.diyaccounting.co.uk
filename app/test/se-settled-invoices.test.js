// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// The Self Employed Sales and Purchases tabs count the days an entry stays
// unpaid: today less its date in A, while G less L is not nil. So a ledger entry
// carries a date, and an entry the bank settled carries the amount in L.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import JSZip from "jszip";
import { readFileSync } from "fs";

import { loadDiyaGlData, diyaGlToScenario } from "../lib/diya-gl-loader.js";
import { cellWrites } from "../products/se.js";
import { toExcelSerial } from "../lib/spreadsheet-runner.js";
import { buildSheetMap } from "../lib/xlsx-parts.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const writesOf = (step) => {
  const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "cheese-shop", step));
  return cellWrites(diyaGlToScenario(book, lines, "se"), 2026);
};

describe("what the bank settled of a Self Employed book's invoices", () => {
  const { "Sales.xlsx": sales, "Purchases.xlsx": purchases } = writesOf("l3");

  it("dates the opening ledgers the day before the year, and the closing ledgers its last day", () => {
    for (const [sheet, day] of [
      [sales.OpeningDebtors, toExcelSerial(2026, 4, 5)],
      [purchases.OpeningCreditors, toExcelSerial(2026, 4, 5)],
      [sales.ClosingDebtors, toExcelSerial(2027, 4, 5)],
      [purchases.ClosingCreditors, toExcelSerial(2027, 4, 5)],
    ]) {
      expect(sheet.A5).toBe(day);
    }
  });

  it("states what the year's bank settled of an entry brought forward, and nothing for one carried forward", () => {
    expect(sales.OpeningDebtors.L5).toBe(sales.OpeningDebtors.G5);
    expect(purchases.OpeningCreditors.L5).toBe(purchases.OpeningCreditors.G5);
    expect(sales.ClosingDebtors.L5).toBeUndefined();
    expect(purchases.ClosingCreditors.L5).toBeUndefined();
  });

  it("states a paid sale and purchase on its month tab, and leaves the one unpaid at the year end", () => {
    expect(sales.Apr.L5).toBe(sales.Apr.G5);
    expect(purchases.Apr.L5).toBe(purchases.Apr.G5);
    const unpaid = Object.keys(sales.Mar).filter((ref) => /^G\d+$/.test(ref) && sales.Mar[`L${ref.slice(1)}`] === undefined);
    expect(unpaid.map((ref) => sales.Mar[`C${ref.slice(1)}`])).toEqual([sales.ClosingDebtors.C5]);
  });

  it("counts the days of the first April purchase from its own date", async () => {
    const zip = await JSZip.loadAsync(readFileSync(resolve(ROOT, "app", "templates", "se", "Purchases.xlsx")));
    const xml = await zip.file((await buildSheetMap(zip)).get("Apr")).async("string");
    expect(xml).toMatch(/<c r="N5"[^>]*><f>IF\(\(G5-L5\)&lt;&gt;0,N\$1-A5," "\)<\/f>/);
  });
});
