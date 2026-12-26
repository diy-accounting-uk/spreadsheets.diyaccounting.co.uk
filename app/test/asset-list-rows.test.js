// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// asset-list-rows.test.js — the asset lists of the Basic Sole Trader and Taxi
// Driver pages. Each row is what the Fixed Assets sheet of a workbook with that
// asset alone comes to, and the rows add up to the sheet of the whole book.

import { readFileSync } from "fs";
import { dirname, resolve } from "path";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";
import { describe, expect, it } from "vitest";

import { calculateBstResults } from "../lib/calculators/bst.js";
import { calculateTaxiResults } from "../lib/calculators/taxi.js";
import * as engine from "../lib/diya-gl-engine.js";
import { diyaGlToScenario, loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { buildNewBook } from "../lib/diya-gl-new-book.js";
import { rollForward } from "../lib/diya-gl-roll-forward.js";
import * as bst from "../products/bst.js";
import * as taxi from "../products/taxi.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const page = (name) => import(resolve(ROOT, "web", "diya-gl.co.uk", "public", name));
for (const script of ["words.js", "entry-forms.js", "products/bst.js", "products/taxi.js"]) await page(script);

const ratesOf = (year) => parseTOML(readFileSync(resolve(ROOT, "app", "data", `se-${year}-${year + 1}.toml`), "utf8"));
const day = (value) => (value instanceof Date ? value.toISOString() : String(value)).slice(0, 10);

const PRODUCTS = {
  bst: {
    productMod: bst,
    calculate: calculateBstResults,
    // E1 is the cost, K1 and L1 the two allowances and M1 what they leave.
    cells: { aia: "K1", wda: "L1", left: "M1" },
    rowsOf: (snapshot) =>
      snapshot.fixedAssets.register.map(({ description, aia, wda, writtenDownValue }) => ({
        description,
        aia,
        wda,
        left: writtenDownValue,
      })),
  },
  taxi: {
    productMod: taxi,
    calculate: calculateTaxiResults,
    cells: { aia: "I1", wda: "J1", left: "K1" },
    rowsOf: (snapshot) =>
      snapshot.register.assets.map(({ description, aia, wda, writtenDown }) => ({ description, aia, wda, left: writtenDown })),
  },
};

const purchaseCodes = (product, book) => (product === "bst" ? engine.bstPurchaseCodeMapOf(book) : engine.TAXI_PURCHASE_CODE_MAP);

function calculated(product, book, lines) {
  const taxData = ratesOf(Number(day(book.documentInfo.periodCoveredStart).slice(0, 4)));
  const scenario = diyaGlToScenario(book, lines, product);
  return { taxData, results: PRODUCTS[product].calculate(book, lines, taxData, { ...scenario, ...scenario.expected }) };
}

// The Fixed Assets sheet's figures, a cell with nothing to add up being nil.
function sheetOf(product, book, lines) {
  const sheet = calculated(product, book, lines).results["Fixed Assets"] ?? {};
  return Object.fromEntries(Object.entries(PRODUCTS[product].cells).map(([name, cell]) => [name, sheet[cell] || 0]));
}

function snapshotOf(product, book, lines) {
  const { productMod } = PRODUCTS[product];
  const manifest = globalThis.DiyaGlProducts[product];
  const ctx = { engine, productMod, manifest, taxYearName: "", book, lines, ...calculated(product, book, lines) };
  if (product === "taxi") ctx.months = manifest.months.build(book);
  return manifest.snapshot(ctx);
}

function expectRowsAreTheSheets({ product, book, lines }) {
  const isAssetPurchase = (line) => line.sourceJournalID === "purchases" && purchaseCodes(product, book)[line.accountMainID] === "f";
  const rows = PRODUCTS[product].rowsOf(snapshotOf(product, book, lines));
  expect(rows).toHaveLength(book.fixedAssets.length);
  book.fixedAssets.forEach((asset, index) => {
    const row = rows[index];
    const alone = lines.filter(
      (line) =>
        !isAssetPurchase(line) ||
        line["diya-gl:assetID"] === asset.assetID ||
        (!line["diya-gl:assetID"] && line.postingDate === day(asset.acquiredDate) && line.amount === asset.cost),
    );
    const sheet = sheetOf(product, { ...book, fixedAssets: [asset] }, alone);
    expect(row.description).toBe(asset.description);
    for (const name of ["aia", "wda", "left"]) expect(row[name] ?? 0, `${asset.description}: ${name}`).toBeCloseTo(sheet[name], 2);
  });
  const whole = sheetOf(product, book, lines);
  for (const name of ["aia", "wda", "left"]) {
    const added = rows.reduce((sum, row) => sum + (row[name] ?? 0), 0);
    expect(added, `the rows' ${name}`).toBeCloseTo(whole[name], 2);
  }
  return rows;
}

const example = (dir) => loadDiyaGlData(resolve(ROOT, dir));
function rolled(dir) {
  const { book, lines } = example(dir);
  return rollForward(book, lines, ratesOf(Number(day(book.documentInfo.periodCoveredEnd).slice(0, 4))));
}

const ASSETS = [
  { kind: "van held", cost: 9000, taxWrittenDownValue: 4000, van: true, class: "motorVehicles" },
  { kind: "car held", cost: 12000, taxWrittenDownValue: 7000, car: true, class: "motorVehicles", privateUseProportion: 0.25 },
  { kind: "tools held, sold in the year", cost: 800, taxWrittenDownValue: 500, disposedDate: "2025-08-01", disposalProceeds: 100 },
  { kind: "van held, nothing left", cost: 11400, taxWrittenDownValue: 0, van: true, class: "motorVehicles" },
  { kind: "land held", cost: 50000, taxWrittenDownValue: 50000, class: "landBuildings" },
  { kind: "car bought", bought: true, cost: 10000, car: true, class: "motorVehicles", privateUseProportion: 0.4 },
  { kind: "van bought", bought: true, cost: 15000, van: true, class: "motorVehicles", privateUseProportion: 0.1 },
  { kind: "equipment bought", bought: true, cost: 600 },
  { kind: "equipment bought, sold in the year", bought: true, cost: 700, disposedDate: "2025-12-01", disposalProceeds: 300 },
  { kind: "land bought", bought: true, cost: 40000, class: "landBuildings" },
  { kind: "van bought that no purchase names", bought: true, unnamed: true, cost: 3000, van: true, class: "motorVehicles" },
];

function bookWith(product, assets) {
  const book = buildNewBook({ product, businessName: "Morgan Reed", yearEnd: "2026-04-05" }, ratesOf(2025));
  const lines = [];
  book.fixedAssets = assets.map(({ kind, bought, unnamed, ...asset }, index) => {
    const entry = { assetID: `FA-${index + 1}`, description: kind, ...asset };
    if (!bought) return entry;
    const postingDate = `2025-07-${String(index + 1).padStart(2, "0")}`;
    lines.push({
      entryNumber: `E-${index}`,
      sourceJournalID: "purchases",
      postingDate,
      accountMainID: engine.accountOfLongCode(product, "fixed-asset-purchases"),
      amount: asset.cost,
      documentType: "invoice",
      detailComment: kind,
      paymentMethod: "bank-transfer",
      ...(unnamed ? {} : { "diya-gl:assetID": entry.assetID }),
    });
    return { ...entry, acquiredDate: postingDate };
  });
  return { product, book, lines };
}

describe("a row of the asset list", () => {
  it.each([
    ["bst", "app/test/fixtures/bst-car-two-vans"],
    ["bst", "examples/precision-code-ltd/bst"],
    ["taxi", "examples/basic-taxi-driver/taxi"],
    ["taxi", "examples/cheese-shop/l8"],
  ])("%s: is the sheet's own in %s, and in the year after it", (product, dir) => {
    expectRowsAreTheSheets({ product, ...example(dir) });
    expectRowsAreTheSheets({ product, ...rolled(dir) });
  });

  it.each(["bst", "taxi"])("%s: is the sheet's own for each way an asset is held, bought, sold and used", (product) => {
    const rows = expectRowsAreTheSheets(bookWith(product, ASSETS));
    const claimed = rows.filter((row) => row.aia + row.wda > 0).map((row) => row.description);
    expect(claimed).toHaveLength(ASSETS.length - 3);
    expect(rows.filter((row) => row.left === null).map((row) => row.description)).toEqual(["land held", "land bought"]);
  });

  it("taxi: takes a car in the special rate pool and a purpose-built taxi as the sheet does", () => {
    const rows = expectRowsAreTheSheets(
      bookWith("taxi", [
        { kind: "special rate car held", cost: 9000, taxWrittenDownValue: 5000, capitalAllowancePool: "special" },
        { kind: "special rate car bought", bought: true, cost: 8000, capitalAllowancePool: "special" },
        { kind: "purpose-built taxi held", cost: 40000, taxWrittenDownValue: 10000, purposeBuiltTaxi: true },
        { kind: "purpose-built taxi bought", bought: true, cost: 42000, purposeBuiltTaxi: true },
      ]),
    );
    expect(rows.map(({ aia, wda }) => [aia, wda])).toEqual([
      [0, 300],
      [0, 480],
      [0, 1800],
      [42000, 0],
    ]);
  });

  it.each(["bst", "taxi"])("%s: follows the purchase when its amount changes", (product) => {
    const { book, lines } = bookWith(product, [{ kind: "van bought", bought: true, cost: 15000, van: true, class: "motorVehicles" }]);
    const [row] = expectRowsAreTheSheets({ product, book, lines: [{ ...lines[0], amount: 12000 }] });
    expect(row).toMatchObject({ aia: 12000, left: 0 });
  });
});
