// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// land-bought.test.js — land bought in the year on a Self Employed and a
// Company book goes on the Schedule's Land & Property rows, which claim no
// capital allowance and take no depreciation, on the page and in the
// recalculated workbook, and is still land when the workbook is read back.
//
// Requires: LibreOffice installed (https://www.libreoffice.org/download/)

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { dirname, resolve } from "path";
import { fileURLToPath } from "url";
import JSZip from "jszip";
import { buildSheetMap, hasLibreOffice } from "../lib/spreadsheet-runner.js";
import { SCHEDULE_ASSET_CLASSES } from "../products/ltd/layout.js";
import { runBookChecks } from "../lib/book-checks.js";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { savePackageZip } from "../lib/product-workbook.js";
import { readBookSource } from "../lib/diya-gl-interchange.js";
import { PRODUCTS } from "../lib/products.js";
import { differences, failing, pageOf, workbookOf } from "./helpers/recalculated-book.js";

const describeCalc = hasLibreOffice() ? describe : describe.skip;
const FIXTURES = resolve(dirname(fileURLToPath(import.meta.url)), "fixtures", "loss-year");
const COST = 30000;

// A year with a profit whose one asset is of the given class.
function bookBuying(product, assetClass) {
  const { book, lines } = loadDiyaGlData(resolve(FIXTURES, product));
  const fixedAssets = book.fixedAssets.map((asset) => ({ ...asset, class: assetClass, cost: COST }));
  const amounts = { "TXN-0001": 90000, "TXN-0003": COST };
  return { book: { ...book, fixedAssets }, lines: lines.map((line) => ({ ...line, amount: amounts[line.entryNumber] ?? line.amount })) };
}

const PRODUCT = {
  se: {
    rowsFit: "book-fixed-asset-rows-fit",
    row: 61,
    claimed: (cells) => cells["SE Full"].O154,
    depreciation: (cells) => cells["SE Full"].O114,
  },
  ltd: {
    rowsFit: "book-ltd-fixed-asset-rows-fit-schedule",
    row: 61,
    claimed: (cells) => cells.CorporationTax.K20,
    depreciation: (cells) => cells.CorporationTax.I8,
  },
};
const number = (value) => (typeof value === "number" ? value : 0);

describe.each(Object.entries(PRODUCT))("%s", (product, { rowsFit, row, claimed, depreciation }) => {
  it("writes land on the land rows, and a machine on the plant rows", async () => {
    const scheduleOf = async (assetClass) => (await pageOf(bookBuying(product, assetClass))).inputs.writes["Fixedassets.xlsx"].Schedule;
    expect(await scheduleOf("landBuildings")).toMatchObject({ [`E${row}`]: COST });
    expect(await scheduleOf("landBuildings")).not.toHaveProperty("E67");
    expect(await scheduleOf("plantMachinery")).toMatchObject({ E67: COST });
  });

  it("claims nothing on land and depreciates none of it, where a machine claims its whole cost", async () => {
    const land = await pageOf(bookBuying(product, "landBuildings"));
    expect([number(claimed(land.cells)), number(depreciation(land.cells))]).toEqual([0, 0]);
    expect(failing(land.cells, land.inputs)).toEqual([]);
    const machine = await pageOf(bookBuying(product, "plantMachinery"));
    expect(number(claimed(machine.cells))).toBe(COST);
  });

  it("refuses a fourth lot of land, and the page names it", async () => {
    const { book, lines } = bookBuying(product, "landBuildings");
    const lots = [1, 2, 3, 4].map((lot) => ({ ...book.fixedAssets[0], assetID: `LOT-${lot}` }));
    const bought = lines.find((line) => line.entryNumber === "TXN-0003");
    const buying = (count) => ({
      book: { ...book, fixedAssets: lots.slice(0, count) },
      lines: [
        ...lines.filter((line) => line !== bought),
        ...lots.slice(0, count).map(({ assetID }) => ({ ...bought, "entryNumber": `TXN-${assetID}`, "diya-gl:assetID": assetID })),
      ],
    });
    const unseated = (bought) =>
      runBookChecks(bought)
        .results.find((check) => check.id === rowsFit)
        .offenders.map((line) => line.entryNumber);
    const { inputs, cells } = await pageOf(buying(3));
    expect(inputs.writes["Fixedassets.xlsx"].Schedule).toMatchObject({ E61: COST, E62: COST, E63: COST });
    expect(number(cells["Fixedassets.xlsx!Schedule"].E1)).toBe(3 * COST);
    expect(unseated(buying(3))).toEqual([]);
    await expect(pageOf(buying(4))).rejects.toThrow("exceed the Schedule's 3 new-asset rows");
    expect(unseated(buying(4))).toEqual(["TXN-LOT-4"]);
  });

  it("is still land when the workbook is read back", async () => {
    const { book, lines } = bookBuying(product, "landBuildings");
    const { zip, filename } = await savePackageZip(book, lines);
    const read = await readBookSource(zip, filename, { products: PRODUCTS });
    expect(read.book.fixedAssets).toEqual([expect.objectContaining({ class: "landBuildings", cost: COST })]);
    expect(number(claimed((await pageOf(read)).cells))).toBe(0);
  }, 120_000);
});

// The Company's land rows also take a property lease that starts in the year.
describe("the Company Schedule's new asset rows", () => {
  it("are the rows that each class's own total adds up", async () => {
    const zip = await JSZip.loadAsync(readFileSync(resolve(FIXTURES, "..", "..", "..", "templates", "ltd", "Fixedassets.xlsx")));
    const xml = await zip.file((await buildSheetMap(zip)).get("Schedule")).async("string");
    for (const [name, { newRows, newTotalRow }] of Object.entries(SCHEDULE_ASSET_CLASSES)) {
      const [, first, last] = xml.match(new RegExp(`<c r="E${newTotalRow}"[^>]*><f>SUM\\(E(\\d+):E(\\d+)\\)</f>`));
      for (const row of newRows)
        expect(row >= Number(first) && row <= Number(last), `${name} row ${row}, total E${first}:E${last}`).toBe(true);
    }
  });
});

describeCalc.each(Object.entries(PRODUCT))("%s in the workbook", (product, { claimed, depreciation }) => {
  it("shows the page's figures, claims nothing on land, and passes every check", async () => {
    const { inputs, cells } = await pageOf(bookBuying(product, "landBuildings"));
    const workbook = await workbookOf(inputs);
    expect([number(claimed(workbook)), number(depreciation(workbook))]).toEqual([0, 0]);
    expect(differences(cells, workbook)).toEqual([]);
    expect(failing(workbook, inputs)).toEqual([]);
  }, 600_000);
});
