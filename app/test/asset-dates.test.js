// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// asset-dates.test.js — a package made for another year than its book's dates
// an asset bought in the year as it dates the purchase that bought it, and
// leaves an asset held before the year its own date.

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { dirname, resolve } from "path";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";
import { applyCellWrites } from "../lib/spreadsheet-runner.js";
import { generateSpreadsheet } from "../lib/generator.js";
import { loadDiyaGlData, diyaGlToScenario } from "../lib/diya-gl-loader.js";
import { readBookSource } from "../lib/diya-gl-interchange.js";
import { PRODUCTS, productModule } from "../lib/products.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const isoOf = (serial) => new Date(Date.UTC(1899, 11, 30) + serial * 86400000).toISOString().slice(0, 10);
const scenarioOf = (example, product) => {
  const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", example));
  return diyaGlToScenario(book, lines, product);
};
const HELD = { category: "motor", description: "Older car", date: "2022-02-28", cost: 9000, tax_wdv: 3000, car: true };

const SINGLE_FILE = {
  taxi: { example: "basic-taxi-driver/taxi", date: "A", bought: 47, held: 18, purchase: ["PurchasesJun", "A", "D"] },
  bst: { example: "precision-code-ltd/bst", date: "B", bought: 67, held: 44, purchase: ["PurchasesMay", "A", "E"] },
};

describe.each(Object.entries(SINGLE_FILE))("%s", (product, { example, date, bought, held, purchase }) => {
  const scenario = scenarioOf(example, product);
  const { cellWrites } = productModule(product);
  const [sheet, purchaseDate, purchaseCode] = purchase;

  it.each([2023, 2025, 2026, 2027])("dates the year's asset with its purchase in the package that opens in %i", (startYear) => {
    const writes = cellWrites({ ...scenario, opening_fixed_assets: [HELD] }, startYear);
    const row = Object.keys(writes[sheet]).find((cell) => cell.startsWith(purchaseCode) && writes[sheet][cell] === "f");
    const boughtOn = writes["Fixed Assets"][`${date}${bought}`];
    expect(boughtOn).toBe(writes[sheet][`${purchaseDate}${row.slice(1)}`]);
    expect(isoOf(boughtOn) > `${startYear}-04-01` && isoOf(boughtOn) < `${startYear + 1}-04-06`, isoOf(boughtOn)).toBe(true);
    expect(isoOf(writes["Fixed Assets"][`${date}${held}`])).toBe("2022-02-28");
  });

  it("changes no figure on the Fixed Assets sheet with the date", () => {
    const figures = (startYear) =>
      Object.entries(cellWrites({ ...scenario, opening_fixed_assets: [HELD] }, startYear)["Fixed Assets"]).filter(
        ([cell]) => !cell.startsWith(date),
      );
    expect(figures(2026)).toEqual(figures(2025));
  });
});

describe.each([
  ["se", "brickwork-pro/se-nonvat"],
  ["ltd", "precision-code-ltd"],
])("%s", (product, example) => {
  it("dates each asset bought in the year inside the package's year, and writes no date for one held before it", () => {
    const { cellWrites } = productModule(product);
    const scenario = scenarioOf(example, product);
    const datesIn = (startYear) => {
      const schedule = cellWrites(scenario, startYear, 3)["Fixedassets.xlsx"].Schedule;
      return Object.fromEntries(Object.entries(schedule).filter(([cell]) => /^B\d+$/.test(cell)));
    };
    const [own, next] = [datesIn(2025), datesIn(2026)];
    expect(Object.keys(own).length).toBeGreaterThan(0);
    expect(Object.keys(next)).toEqual(Object.keys(own));
    for (const cell of Object.keys(own)) {
      expect(isoOf(next[cell]) >= "2026-04-01" && isoOf(next[cell]) <= "2027-03-31", `${cell} ${isoOf(next[cell])}`).toBe(true);
    }
    expect(Object.keys(own).every((cell) => Number(cell.slice(1)) > 55)).toBe(true);
  });
});

describe("a Taxi Driver package made for the next year and read back", () => {
  it("holds the car as bought in the year, not as one held before it", async () => {
    const dir = resolve(ROOT, "app", "templates", "taxi");
    const { sheets } = parseTOML(readFileSync(resolve(dir, "meta.toml"), "utf8"));
    const rates = parseTOML(readFileSync(resolve(ROOT, "app", "data", "se-2026-2027.toml"), "utf8"));
    const template = await generateSpreadsheet(readFileSync(resolve(dir, "taxi-excel.xlsx")), rates, sheets);
    const written = await applyCellWrites(template, productModule("taxi").cellWrites(scenarioOf("basic-taxi-driver/taxi", "taxi"), 2026));
    const { book, lines } = await readBookSource(written, "taxi.xlsx", { products: PRODUCTS });
    expect(book.fixedAssets.map((asset) => String(asset.acquiredDate).slice(0, 10))).toEqual(["2026-06-01"]);
    expect(diyaGlToScenario(book, lines, "taxi").opening_fixed_assets).toBeUndefined();
  });
});
