// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// sheet-rounding.test.js — the page rounds to a whole pound as the workbook
// does: on the figures a workbook keeps, and a net refund by its size. A Basic
// Sole Trader and a Taxi Driver book whose amounts add to a half pound or a
// whole one, but not in binary, are recalculated by LibreOffice beside it.
//
// Requires: LibreOffice installed (https://www.libreoffice.org/download/)

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { dirname, resolve } from "path";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";
import JSZip from "jszip";
import {
  applyCellWrites,
  buildSheetMap,
  hasLibreOffice,
  loadSharedStrings,
  readCellValue,
  runSpreadsheet,
} from "../lib/spreadsheet-runner.js";
import { generateSpreadsheet } from "../lib/generator.js";
import { loadDiyaGlData, diyaGlToScenario, extractTaxDataFromBook } from "../lib/diya-gl-loader.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { productModule } from "../lib/products.js";
import { sheetRound, sheetRoundUp, sheetRoundDown } from "../lib/sheet-rounding.js";

const describeCalc = hasLibreOffice() ? describe : describe.skip;
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const sum = (amounts) => amounts.reduce((total, amount) => total + amount, 0);

// Each adds to the figure beside it, and the first three hold a binary tail beside it.
const HALF_POUND = [16.33, 192.32, 28.85]; // 237.50
const JUST_BELOW = [54.44, 70.75, 75.64, 0.17]; // 201, held as 200.99999999999997
const JUST_ABOVE = [0.02, 53.58, 18.86, 0.54]; // 73, held as 73.00000000000001
const NET_REFUND = [20, -30.5]; // -10.50

describe("whole pounds as a workbook rounds them", () => {
  it("starts from sums that plain rounding gets wrong", () => {
    expect(Math.round(sum(HALF_POUND))).toBe(237);
    expect(Math.floor(sum(JUST_BELOW))).toBe(200);
    expect(Math.ceil(sum(JUST_ABOVE))).toBe(74);
  });

  it("rounds on the 15 figures a workbook keeps", () => {
    expect(sheetRound(sum(HALF_POUND))).toBe(238);
    expect(sheetRoundDown(sum(JUST_BELOW))).toBe(201);
    expect(sheetRoundUp(sum(JUST_ABOVE))).toBe(73);
    expect(sheetRound(1.005, 2)).toBe(1.01);
  });

  it("rounds a negative number by its size", () => {
    expect([sheetRound(-2.5), sheetRoundUp(-10.5), sheetRoundDown(-10.5)]).toEqual([-3, -11, -10]);
  });

  it("gives 0 for what is left when amounts cancel out", () => {
    const left = 0.1 + 0.2 - 0.3;
    expect(left).not.toBe(0);
    expect([sheetRound(left), sheetRoundUp(left), sheetRoundDown(-left)]).toEqual([0, 0, 0]);
  });
});

// The example with its purchases replaced: the given amounts on each account, from a line of its own.
function bookWith(example, product, takings, purchases) {
  const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", example));
  const sale = lines.find((line) => line.sourceJournalID === "sales");
  const purchase = lines.find(
    (line) => line.sourceJournalID === "purchases" && line.measurableQuantity === undefined && !line["diya-gl:assetID"],
  );
  const { measurableQuantity, measurableUnitOfMeasure, ...fare } = sale;
  const entries = Object.entries(purchases).flatMap(([account, amounts]) =>
    amounts.map((amount, index) => ({
      ...purchase,
      entryNumber: `P-${account}-${index}`,
      accountMainID: account,
      amount: Math.abs(amount),
      ...(amount < 0 ? { documentType: "credit-note" } : {}),
    })),
  );
  const sales = takings.map((amount, index) => ({ ...fare, entryNumber: `S-${index}`, amount }));
  const { fixedAssets, ...bare } = book;
  const all = [...sales, ...entries];
  const taxData = extractTaxDataFromBook(bare, product);
  const scenario = diyaGlToScenario(bare, all, product);
  return { scenario, engine: calculateFromDiyaGl(bare, all, product, taxData, scenario) };
}

async function templateOf(product) {
  const dir = resolve(ROOT, "app", "templates", product);
  const { sheets } = parseTOML(readFileSync(resolve(dir, "meta.toml"), "utf8"));
  const rates = parseTOML(readFileSync(resolve(ROOT, "app", "data", "se-2025-2026.toml"), "utf8"));
  return generateSpreadsheet(readFileSync(resolve(dir, `${product}-excel.xlsx`)), rates, sheets);
}

async function recalculate(scenario, product) {
  const { cellWrites, standardReads } = productModule(product);
  return runSpreadsheet(await templateOf(product), cellWrites(scenario, 2025), standardReads());
}

// LibreOffice adds a column of formulas without correcting its last binary
// digit, and its ROUND takes the sum as it stands: 237.50 there gives 237.
// Excel rounds on 15 figures (ROUND(1.005,2) is 1.01), and so does the
// evaluator that fills the results a downloaded workbook opens with.
describe("a half pound on an expense row", () => {
  it("rounds up on the page as it does in the workbook that is downloaded", async () => {
    const { scenario, engine } = bookWith("precision-code-ltd/bst", "bst", HALF_POUND, {
      "employee-costs": HALF_POUND,
      "travel-and-hotels": HALF_POUND,
    });
    const written = await applyCellWrites(await templateOf("bst"), productModule("bst").cellWrites(scenario, 2025));
    const zip = await JSZip.loadAsync(written);
    const xml = await zip.file((await buildSheetMap(zip)).get("Profit & Loss Acc")).async("string");
    const sharedStrings = await loadSharedStrings(zip);
    for (const cell of ["C4", "C11", "C16"]) {
      expect(readCellValue(xml, cell, sharedStrings), cell).toBe(238);
      expect(engine["Profit & Loss Acc"][cell], cell).toBe(238);
    }
  });
});

describeCalc("the page beside the recalculated workbook", () => {
  const cases = {
    bst: {
      example: "precision-code-ltd/bst",
      takings: HALF_POUND,
      accounts: {
        "employee-costs": JUST_ABOVE,
        "premises-costs": JUST_BELOW,
        "repairs-and-maintenance": JUST_ABOVE,
        "advertising": NET_REFUND,
        "travel-and-hotels": JUST_BELOW,
      },
      column: "C",
    },
    taxi: {
      example: "basic-taxi-driver/taxi",
      takings: JUST_BELOW,
      accounts: {
        "fuel": JUST_ABOVE,
        "repairs-and-maintenance": HALF_POUND,
        "employee-costs": JUST_ABOVE,
        "premises-costs": JUST_BELOW,
        "advertising": NET_REFUND,
      },
      column: "B",
    },
  };

  it.each(Object.entries(cases))(
    "%s agrees on every whole pound of the profit and loss account",
    async (product, { example, takings, accounts, column }) => {
      const { scenario, engine } = bookWith(example, product, takings, accounts);
      const workbook = await recalculate(scenario, product);
      const PL = "Profit & Loss Acc";
      const cells = Object.keys(engine[PL]).filter((cell) => new RegExp(`^${column}\\d+$`).test(cell));
      expect(cells.length).toBeGreaterThan(15);
      const differ = cells.filter((cell) => Math.abs((Number(engine[PL][cell]) || 0) - (Number(workbook[PL][cell]) || 0)) > 0.001);
      expect(differ.map((cell) => `${cell}: page ${engine[PL][cell]}, workbook ${workbook[PL][cell]}`)).toEqual([]);
    },
    300_000,
  );
});
