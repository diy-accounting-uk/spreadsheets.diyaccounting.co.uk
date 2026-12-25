// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// se-car-bought-recalc.test.js — a Self Employed book that buys a car beside a
// press from last year: the car is written down at the main rate on its cost,
// in the main pool or, used privately, in a pool of its own. The page and the
// workbook, which LibreOffice recalculates, pass every check, kept or sold, and
// each check of a pool fails when one cached value of the workbook is wrong.

import { mkdtempSync, readFileSync, rmSync } from "fs";
import { tmpdir } from "os";
import { dirname, join, resolve } from "path";
import { fileURLToPath } from "url";
import JSZip from "jszip";
import { parse as parseTOML } from "smol-toml";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { buildNewBook } from "../lib/diya-gl-new-book.js";
import { hasLibreOffice } from "../lib/spreadsheet-runner.js";
import { buildSheetMap, readCellValue } from "../lib/xlsx-parts.js";
import { differences, failing, pageOf, workbookOf } from "./helpers/recalculated-book.js";

const describeCalc = hasLibreOffice() ? describe : describe.skip;
const DATA = resolve(dirname(fileURLToPath(import.meta.url)), "..", "data", "se-2025-2026.toml");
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

function bookOf({ kind = {}, paid = [10000], proceeds }) {
  const book = buildNewBook(
    { product: "se", businessName: "Turner and Sons", yearEnd: "2026-03-31", vatRegistered: false },
    parseTOML(readFileSync(DATA, "utf8")),
  );
  book.fixedAssets = [PRESS, { ...CAR, ...kind }];
  book.accounts.sales["4006"] ??= { accountMainDescription: "Fixed asset disposals" };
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
  const ofCar = { "diya-gl:assetID": "A-2" };
  const lines = [
    line("sales", "2025-05-01", "4000", 100000),
    ...paid.map((amount) => line("purchases", "2025-06-01", "5900", amount, ofCar)),
    ...(proceeds ? [line("sales", "2025-12-01", "4006", proceeds, ofCar)] : []),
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
      [
        "Fixedassets.xlsx",
        "Schedule",
        "R1",
        ["Forecast: capital allowances = the fixed asset schedule", BOX_50_OF_THE_SCHEDULE, MAIN_POOL_BALANCE],
      ],
      ["Financialaccounts.xlsx", "SE Full", "D144", [BOX_57, BOX_50_OF_THE_SCHEDULE, BOX_50_OF_THE_ASSETS, BOX_57_OF_THE_ASSETS]],
    ])("%s %s %s: a wrong cached value fails its checks and no other", async (file, sheet, cell, checks) => {
      const key = file === "Financialaccounts.xlsx" ? sheet : `${file}!${sheet}`;
      const wrong = await withCachedValue(dir, file, sheet, cell, (Number(workbook[key][cell]) || 0) + 500);
      const failed = failing({ ...workbook, [key]: { ...workbook[key], [cell]: wrong } }, page.inputs);
      expect(failed).toEqual(checks.map((words) => expect.stringContaining(words)));
    });
  });
});
