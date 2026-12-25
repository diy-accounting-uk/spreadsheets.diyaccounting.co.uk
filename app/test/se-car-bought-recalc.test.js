// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// se-car-bought-recalc.test.js — a Self Employed book that buys a car beside a
// press from last year: the car is written down on its cost, at the main rate
// or, marked for the special rate pool, at 6%, and one used privately is in a
// pool of its own. The page and the workbook, which LibreOffice recalculates,
// pass every check, kept or sold, and each check of a pool fails when one
// cached value of the workbook is wrong. The special rate mark lasts through a
// saved workbook and into the next year.

import { mkdtempSync, readFileSync, rmSync } from "fs";
import { tmpdir } from "os";
import { dirname, join, resolve } from "path";
import { fileURLToPath } from "url";
import JSZip from "jszip";
import { parse as parseTOML } from "smol-toml";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { accountOfLongCode } from "../lib/account-codes.js";
import { deriveItsaAnnualSubmission } from "../lib/derivations/index.js";
import { buildNewBook } from "../lib/diya-gl-new-book.js";
import { rollForward } from "../lib/diya-gl-roll-forward.js";
import { saveWorkbookFiles } from "../lib/product-workbook.js";
import { productModule } from "../lib/products.js";
import { hasLibreOffice } from "../lib/spreadsheet-runner.js";
import { workbookSetFromZipBytes } from "../lib/workbook-set.js";
import { extractBook, extractLines } from "../lib/xlsx-exporter.js";
import { buildSheetMap, readCellValue } from "../lib/xlsx-parts.js";
import { differences, failing, pageOf, workbookOf } from "./helpers/recalculated-book.js";

const account = (longCode) => accountOfLongCode("se", longCode);
const describeCalc = hasLibreOffice() ? describe : describe.skip;
const ratesOf = (taxYear) =>
  parseTOML(readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "..", "data", `se-${taxYear}.toml`), "utf8"));
const SCHEDULE = "Fixedassets.xlsx!Schedule";

const PRESS = {
  assetID: "A-1",
  class: "plantMachinery",
  description: "Press",
  cost: 5000,
  accumulatedDepreciation: 1000,
  taxWrittenDownValue: 3000,
};
const CAR = { assetID: "A-2", class: "motorVehicles", car: true, description: "Car", cost: 10000, acquiredDate: "2025-06-01" };
const PRIVATE = { privateUseProportion: 0.25, singleAssetPool: true };
const SPECIAL = { capitalAllowancePool: "special" };

const line = (sourceJournalID, postingDate, accountMainID, amount, more) => ({
  sourceJournalID,
  postingDate,
  accountMainID,
  amount,
  documentType: "invoice",
  detailComment: "Example",
  taxCode: "NA",
  taxRate: 0,
  ...more,
});
const OF_CAR = { "diya-gl:assetID": "A-2" };

function bookOf({ kind = {}, paid = [10000], proceeds, held = [PRESS] }) {
  const book = buildNewBook(
    { product: "se", businessName: "Turner and Sons", yearEnd: "2026-03-31", vatRegistered: false },
    ratesOf("2025-2026"),
  );
  book.fixedAssets = [...held, { ...CAR, ...kind }];
  book.accounts.sales[account("fixed-asset-sales")] ??= { accountMainDescription: "Fixed asset disposals" };
  const lines = [
    line("sales", "2025-05-01", account("sales-product-a"), 100000),
    ...paid.map((amount) => line("purchases", "2025-06-01", account("fixed-asset-purchases"), amount, OF_CAR)),
    ...(proceeds ? [line("sales", "2025-12-01", account("fixed-asset-sales"), proceeds, OF_CAR)] : []),
  ];
  return { book, lines: lines.map((one, index) => ({ entryNumber: `E-${index + 1}`, documentReference: `R-${index + 1}`, ...one })) };
}

async function withCachedValue(dir, file, sheet, cell, value) {
  const zip = await JSZip.loadAsync(readFileSync(join(dir, file)));
  const path = (await buildSheetMap(zip)).get(sheet);
  const xml = await zip.file(path).async("string");
  const cached = new RegExp(`(<c r="${cell}"[^>]*>(?:(?!</c>).)*?<v>)[^<]*(</v>)`, "s");
  expect(xml).toMatch(cached);
  zip.file(path, xml.replace(cached, `$1${value}$2`));
  const copy = await JSZip.loadAsync(await zip.generateAsync({ type: "nodebuffer" }));
  return readCellValue(await copy.file(path).async("string"), cell);
}

const MAIN_POOL_VALUE = "Schedule main pool written down value (AH1)";
const MAIN_POOL_BALANCE = "main pool balance before this year's allowance (R1 - AE1 + AH1)";
const OWN_POOL_ALLOWANCE = "Schedule single asset pool main rate allowance (AE1)";
const OWN_POOL_VALUE = "Schedule single asset pool written down value (AG1)";
const BOX_50_OF_THE_SCHEDULE = "(D144) = Schedule R1";
const BOX_50_OF_THE_ASSETS = "(D144) = the scenario's";
const BOX_57 = "box 57 total capital allowances (O154) = boxes 49 to 56";
const BOX_57_OF_THE_ASSETS = "box 57 total capital allowances (O154) less the schedule-fed boxes";

const SPECIAL_POOL_ALLOWANCE = "Schedule special rate pool allowance (AC1)";
const SPECIAL_POOL_VALUE = "Schedule special rate pool written down value (AI1)";
const SPECIAL_POOL_BALANCE = "special rate pool balance before this year's allowance (AC1 - AF1 + AI1)";
const OWN_POOL_SPECIAL_ALLOWANCE = "Schedule single asset pool special rate allowance (AF1)";
const BOX_51_OF_THE_SCHEDULE = "(D147) = Schedule AC1";
const BOX_51_OF_THE_ASSETS = "(D147) = the scenario's";
const FORECAST = "Forecast: capital allowances = the fixed asset schedule";

describeCalc("a car bought in the year, in a Self Employed book", () => {
  const saved = [];
  afterAll(() => {
    for (const dir of saved) rmSync(dir, { recursive: true, force: true });
  });

  // The press writes down by 3,000 x 18% = 540 and the car by 10,000 x 18% =
  // 1,800, of which a quarter is private in a car's own pool.
  const pooled = { R1: 2340, AE1: 0, AG1: 0, AH1: 2460 + 8200 };
  const ownPool = { R1: 540 + 1350, AE1: 1350, AG1: 8200, AH1: 2460 };
  describe.each([
    ["kept", {}, pooled],
    ["sold", { proceeds: 6000 }, { ...pooled, V1: 6000, Y1: 2200 }],
    ["used privately", { kind: PRIVATE }, ownPool],
    ["used privately and sold", { kind: PRIVATE, proceeds: 6000 }, { ...ownPool, V1: 6000, Y1: 1650 }],
    // Two rows of 7,000 and 3,000: the sale is a charge of 260 on the first.
    ["bought on two lines and sold", { paid: [7000, 3000], proceeds: 6000 }, { ...pooled, V1: 6000, Z1: 260 }],
  ])("%s", (_, options, figures) => {
    let page;
    let workbook;
    let dir;
    beforeAll(async () => {
      dir = mkdtempSync(join(tmpdir(), "se-car-bought-"));
      saved.push(dir);
      page = await pageOf(bookOf(options));
      workbook = await workbookOf(page.inputs, dir);
    }, 600000);

    it("is written down at the main rate on its cost", () => {
      for (const [cell, figure] of Object.entries(figures)) {
        expect(Number(workbook[SCHEDULE][cell]) || 0, cell).toBeCloseTo(figure, 2);
      }
      expect(differences(page.cells, workbook)).toEqual([]);
    });

    it("fails no check", () => {
      expect(failing(page.cells, page.inputs)).toEqual([]);
      expect(failing(workbook, page.inputs)).toEqual([]);
    });

    it.each([
      ["Fixedassets.xlsx", "Schedule", "AH1", [MAIN_POOL_VALUE, MAIN_POOL_BALANCE]],
      ["Fixedassets.xlsx", "Schedule", "AE1", [MAIN_POOL_BALANCE, OWN_POOL_ALLOWANCE]],
      ["Fixedassets.xlsx", "Schedule", "AG1", [OWN_POOL_VALUE]],
      ["Fixedassets.xlsx", "Schedule", "R1", [FORECAST, BOX_50_OF_THE_SCHEDULE, MAIN_POOL_BALANCE]],
      ["Financialaccounts.xlsx", "SE Full", "D144", [BOX_57, BOX_50_OF_THE_SCHEDULE, BOX_50_OF_THE_ASSETS, BOX_57_OF_THE_ASSETS]],
    ])("%s %s %s: a wrong cached value fails its checks and no other", async (file, sheet, cell, checks) => {
      const key = file === "Financialaccounts.xlsx" ? sheet : `${file}!${sheet}`;
      const wrong = await withCachedValue(dir, file, sheet, cell, (Number(workbook[key][cell]) || 0) + 500);
      const failed = failing({ ...workbook, [key]: { ...workbook[key], [cell]: wrong } }, page.inputs);
      expect(failed).toEqual(checks.map((words) => expect.stringContaining(words)));
    });
  });

  // At the special rate the car writes down by 10,000 x 6% = 600.
  const specialPooled = { R1: 540, AC1: 600, AF1: 0, AG1: 0, AH1: 2460, AI1: 9400 };
  const specialOwnPool = { R1: 540, AC1: 450, AF1: 450, AG1: 9400, AH1: 2460, AI1: 0 };
  describe.each([
    ["kept", SPECIAL, undefined, specialPooled],
    ["sold", SPECIAL, 6000, { ...specialPooled, V1: 6000, Y1: 3400 }],
    ["used privately", { ...SPECIAL, ...PRIVATE }, undefined, specialOwnPool],
    ["used privately and sold", { ...SPECIAL, ...PRIVATE }, 6000, { ...specialOwnPool, V1: 6000, Y1: 2550 }],
  ])("marked for the special rate pool, %s", (_, kind, proceeds, figures) => {
    let page;
    let workbook;
    let dir;
    beforeAll(async () => {
      dir = mkdtempSync(join(tmpdir(), "se-car-special-"));
      saved.push(dir);
      page = await pageOf(bookOf({ kind, proceeds }));
      workbook = await workbookOf(page.inputs, dir);
    }, 600000);

    it("is written down at 6% on its cost, in box 51", () => {
      for (const [cell, figure] of Object.entries(figures)) {
        expect(Number(workbook[SCHEDULE][cell]) || 0, cell).toBeCloseTo(figure, 2);
      }
      expect([workbook["SE Full"].D144, workbook["SE Full"].D147]).toEqual([figures.R1, figures.AC1]);
      expect(differences(page.cells, workbook)).toEqual([]);
    });

    it("fails no check", () => {
      expect(failing(page.cells, page.inputs)).toEqual([]);
      expect(failing(workbook, page.inputs)).toEqual([]);
    });

    it.each([
      ["Fixedassets.xlsx", "Schedule", "AC1", [FORECAST, BOX_51_OF_THE_SCHEDULE, SPECIAL_POOL_ALLOWANCE, SPECIAL_POOL_BALANCE]],
      ["Fixedassets.xlsx", "Schedule", "AI1", [SPECIAL_POOL_VALUE, SPECIAL_POOL_BALANCE]],
      ["Fixedassets.xlsx", "Schedule", "AF1", [SPECIAL_POOL_BALANCE, OWN_POOL_SPECIAL_ALLOWANCE]],
      ["Fixedassets.xlsx", "Schedule", "AG1", [OWN_POOL_VALUE]],
      ["Financialaccounts.xlsx", "SE Full", "D147", [BOX_57, BOX_51_OF_THE_SCHEDULE, BOX_51_OF_THE_ASSETS, BOX_57_OF_THE_ASSETS]],
    ])("%s %s %s: a wrong cached value fails its checks and no other", async (file, sheet, cell, checks) => {
      const key = file === "Financialaccounts.xlsx" ? sheet : `${file}!${sheet}`;
      const wrong = await withCachedValue(dir, file, sheet, cell, (Number(workbook[key][cell]) || 0) + 1500);
      const failed = failing({ ...workbook, [key]: { ...workbook[key], [cell]: wrong } }, page.inputs);
      expect(failed).toEqual(checks.map((words) => expect.stringContaining(words)));
    });
  });

  // The sale is of the 8,836 left after next year's 9,400 x 6% = 564.
  it.each([
    ["in the pool", SPECIAL, { AC1: 564, AI1: 8836, Y1: 2836 }],
    ["used privately", { ...SPECIAL, ...PRIVATE }, { AC1: 423, AG1: 8836, Y1: 2127 }],
  ])(
    "marked for the special rate pool and sold in the next year, %s",
    async (_, kind, figures) => {
      const { book, lines } = bookOf({ kind });
      const next = rollForward(book, lines, ratesOf("2026-2027"));
      const sale = {
        entryNumber: "S-1",
        documentReference: "R-1",
        ...line("sales", "2026-12-01", account("fixed-asset-sales"), 6000, OF_CAR),
      };
      const page = await pageOf({ book: next.book, lines: [...next.lines, sale] });
      const workbook = await workbookOf(page.inputs);
      for (const [cell, figure] of Object.entries(figures)) {
        expect(Number(workbook[SCHEDULE][cell]) || 0, cell).toBeCloseTo(figure, 2);
      }
      expect(differences(page.cells, workbook)).toEqual([]);
      expect([failing(page.cells, page.inputs), failing(workbook, page.inputs)]).toEqual([[], []]);
    },
    600000,
  );

  // Sales of 100,000 less depreciation, which the return adds back, and the
  // 600 leave 99,400: 7,540 + 19,652 of Income Tax and 3,244.60 of Class 4.
  it("marked for the special rate pool, with nothing else bought or held, is taxed on a claim of 600", async () => {
    const page = await pageOf(bookOf({ kind: SPECIAL, held: [] }));
    const workbook = await workbookOf(page.inputs);
    for (const cells of [page.cells, workbook]) {
      expect(cells["SE Full"]).toMatchObject({ D144: 0, D147: 600, O210: 99400 });
      expect(cells["Income Tax"].E18).toBeCloseTo(30436.6, 2);
    }
    expect(differences(page.cells, workbook)).toEqual([]);
  }, 600000);
});

describe("a car bought in the year and marked for the special rate pool, in a Self Employed book", () => {
  it.each([
    ["pooled", SPECIAL, { capitalAllowanceMainPool: 540, capitalAllowanceSpecialRatePool: 600 }],
    [
      "used privately",
      { ...SPECIAL, ...PRIVATE },
      { capitalAllowanceMainPool: 540, capitalAllowanceSpecialRatePool: 0, capitalAllowanceSingleAssetPool: 450 },
    ],
    ["left unmarked", {}, { capitalAllowanceMainPool: 2340, capitalAllowanceSpecialRatePool: 0 }],
  ])("%s: is filed in the annual submission's own box", async (_, kind, allowances) => {
    const { book, lines } = bookOf({ kind });
    expect((await deriveItsaAnnualSubmission(book, lines)).allowances).toMatchObject(allowances);
  });

  it.each([
    ["pooled", SPECIAL],
    ["used privately", { ...SPECIAL, ...PRIVATE }],
  ])(
    "%s: keeps its mark when its workbook is saved and opened again",
    async (_, kind) => {
      const { book, lines } = bookOf({ kind });
      const { files } = await saveWorkbookFiles(book, lines);
      const zip = new JSZip();
      for (const { name, bytes } of files) zip.file(name, bytes);
      const set = await workbookSetFromZipBytes(await zip.generateAsync({ type: "uint8array" }));
      const readLines = await extractLines(set, "se");
      const read = await extractBook(set, "se", readLines, productModule("se").CELL_MAP);
      expect(read.fixedAssets.find((asset) => asset.car)).toMatchObject({ cost: 10000, ...kind });
      const [reopened, first] = [await pageOf({ book: read, lines: readLines }), await pageOf({ book, lines })];
      expect(differences(reopened.cells, first.cells)).toEqual([]);
    },
    60000,
  );

  it("starts the next year in the special rate pool, at what 6% leaves", async () => {
    const { book, lines } = bookOf({ kind: SPECIAL });
    const next = rollForward(book, lines, ratesOf("2026-2027"));
    expect(next.book.fixedAssets.find((asset) => asset.car)).toMatchObject({ ...SPECIAL, taxWrittenDownValue: 9400 });
    const { cells } = await pageOf(next);
    expect(cells["SE Full"].D147).toBeCloseTo(564, 2);
  });
});
