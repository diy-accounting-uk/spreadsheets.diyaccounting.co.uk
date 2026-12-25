// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// asset-bought-and-sold-recalc.test.js — an asset bought and sold in one year,
// its sale naming it, in a Company and a Self Employed book that also hold an
// asset from last year: the sale is on the row of the asset it names, in the
// accounts, the tax and the workbook, which LibreOffice recalculates to the
// same figures, and the workbook reads back as the same sale.

import { mkdtempSync, readFileSync, rmSync } from "fs";
import { tmpdir } from "os";
import { dirname, join, resolve } from "path";
import { fileURLToPath } from "url";
import JSZip from "jszip";
import { parse as parseTOML } from "smol-toml";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { accountOfLongCode } from "../lib/account-codes.js";
import { deriveCompanyTax, deriveItsaAnnualSubmission } from "../lib/derivations/index.js";
import { buildNewBook } from "../lib/diya-gl-new-book.js";
import { rollForward } from "../lib/diya-gl-roll-forward.js";
import { saveWorkbookFiles } from "../lib/product-workbook.js";
import { productModule } from "../lib/products.js";
import { hasLibreOffice } from "../lib/spreadsheet-runner.js";
import { workbookSetFromZipBytes } from "../lib/workbook-set.js";
import { extractBook, extractLines } from "../lib/xlsx-exporter.js";
import { differences, failing, pageOf, workbookOf } from "./helpers/recalculated-book.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const describeCalc = hasLibreOffice() ? describe : describe.skip;

const HELD = {
  assetID: "A-1",
  class: "plantMachinery",
  description: "Press",
  cost: 5000,
  accumulatedDepreciation: 1000,
  taxWrittenDownValue: 3000,
};
const BOUGHT = { assetID: "A-2", class: "plantMachinery", description: "Lathe", cost: 10000, acquiredDate: "2025-06-01" };

const ratesOf = (product, year) =>
  parseTOML(readFileSync(resolve(ROOT, "app", "data", product === "ltd" ? `ltd-${year}.toml` : `se-${year}-${year + 1}.toml`), "utf8"));

function booksOf(product, kind = {}, proceeds = 8000) {
  const idOf = (longCode) => accountOfLongCode(product, longCode);
  const book = buildNewBook(
    { product, businessName: "Turner and Sons", yearEnd: "2026-03-31", vatRegistered: false },
    ratesOf(product, 2025),
  );
  book.fixedAssets = [HELD, { ...BOUGHT, ...kind }];
  book.accounts.sales[idOf("fixed-asset-sales")] ??= { accountMainDescription: "Fixed asset disposals" };
  const line = (number, sourceJournalID, postingDate, accountMainID, amount, more) => ({
    entryNumber: `E-${number}`,
    sourceJournalID,
    postingDate,
    accountMainID,
    amount,
    documentType: "invoice",
    documentReference: `R-${number}`,
    detailComment: "Example",
    taxCode: "NA",
    taxRate: 0,
    ...more,
  });
  // The press stands in the Company's opening balances beside the register.
  const opening = (number, account, side, amount) =>
    line(number, "journal", "2025-04-01", account, amount, {
      debitCreditCode: side,
      documentType: "journal",
      documentReference: "OB-001",
    });
  if (product === "ltd") {
    book.accounts.assets = {
      [idOf("plant-and-machinery")]: { "accountMainDescription": "Plant and machinery", "diya-gl:accountClass": "asset" },
    };
    book.accounts.capital = {
      [idOf("retained-earnings")]: { "accountMainDescription": "Retained earnings", "diya-gl:accountClass": "equity" },
    };
  }
  const held = () => [
    opening(4, idOf("plant-and-machinery"), "D", 5000),
    opening(5, idOf("plant-and-machinery"), "C", 1000),
    opening(6, idOf("retained-earnings"), "C", 4000),
  ];
  return {
    book,
    lines: [
      ...(product === "ltd" ? held() : []),
      line(1, "sales", "2025-05-01", idOf("sales-product-a"), 100000),
      line(2, "purchases", "2025-06-01", idOf("fixed-asset-purchases"), 10000, { "diya-gl:assetID": "A-2" }),
      line(3, "sales", "2025-12-01", idOf("fixed-asset-sales"), proceeds, { "diya-gl:assetID": "A-2" }),
    ],
  };
}

describe("an asset bought and sold in one year", () => {
  it("charges the sale against the Company's pool", async () => {
    // Pool £3,000 less the £8,000: a charge of £5,000, beside £10,000 of allowance on the lathe.
    const answer = await deriveCompanyTax(...Object.values(booksOf("ltd")));
    const [period] = answer.accountingPeriods;
    // The lathe stood at £9,000 after a year's depreciation, so the accounts lose £1,000 on it.
    expect(period.adjustments.lossOnAssetsSold).toBe(1000);
    expect(period.boxes).toMatchObject({ 155: 95000, 690: 10000, 710: 5000 });
    expect(answer.poolsCarriedForward).toEqual({ mainPool: 0, specialRatePool: 0 });
  });

  it("reaches the Self Employed annual submission", async () => {
    const { book, lines } = booksOf("se");
    const sold = await deriveItsaAnnualSubmission(book, lines);
    const kept = await deriveItsaAnnualSubmission(book, lines.slice(0, 2));
    // The press writes down by £540 and the lathe by all it cost, sold or kept.
    expect(sold.allowances).toEqual(kept.allowances);
    expect(sold.allowances).toMatchObject({ annualInvestmentAllowance: 10000, capitalAllowanceMainPool: 540 });
    expect([kept, sold].map((answer) => answer.adjustments.balancingChargeOther)).toEqual([0, 8000]);
  });

  it.each(["ltd", "se"])(
    "%s: leaves the asset held from last year where it was, and starts the next year with it alone",
    async (product) => {
      const { book, lines } = booksOf(product);
      const { inputs } = await pageOf({ book, lines });
      const schedule = inputs.writes["Fixedassets.xlsx"].Schedule;
      const sold = Object.keys(schedule).filter((cell) => /^[UV]\d+$/.test(cell));
      expect(sold.sort()).toEqual(["U67", "V67"]);
      expect(schedule.V67).toBe(8000);
      const next = await rollForward(book, lines, ratesOf(product, 2026));
      expect(next.book.fixedAssets.map((asset) => asset.description)).toEqual(["Press"]);
    },
  );

  it.each(["ltd", "se"])(
    "%s: reads back from its workbook as the sale of the same asset",
    async (product) => {
      const { book, lines } = booksOf(product);
      const { files } = await saveWorkbookFiles(book, lines);
      const zip = new JSZip();
      for (const { name, bytes } of files) zip.file(name, bytes);
      const set = await workbookSetFromZipBytes(await zip.generateAsync({ type: "uint8array" }));
      const readLines = await extractLines(set, product);
      const read = await extractBook(set, product, readLines, productModule(product).CELL_MAP);
      const named = Object.fromEntries(read.fixedAssets.map((asset) => [asset.assetID, asset]));
      const [purchase, sale] = ["purchases", "sales"].map((journal) =>
        readLines.find(
          (line) => line.sourceJournalID === journal && ["fixed-asset-purchases", "fixed-asset-sales"].includes(String(line.accountMainID)),
        ),
      );
      expect(sale["diya-gl:assetID"]).toBe(purchase["diya-gl:assetID"]);
      expect(named[sale["diya-gl:assetID"]]).toMatchObject({ cost: 10000, disposalProceeds: 8000, disposedDate: "2025-12-01" });
      const [reread, first] = [await pageOf({ book: read, lines: readLines }), await pageOf({ book, lines })];
      expect(differences(reread.cells, first.cells)).toEqual([]);
    },
    60000,
  );
});

describeCalc("the workbook of an asset bought and sold in one year, recalculated by LibreOffice", () => {
  const saved = [];
  afterAll(() => {
    for (const dir of saved) rmSync(dir, { recursive: true, force: true });
  });

  describe.each([
    ["ltd", "a lathe", {}, 8000],
    ["ltd", "a car", { class: "motorVehicles", car: true }, 11000],
    ["se", "a lathe", {}, 8000],
    ["se", "a car", { class: "motorVehicles", car: true }, 6000],
    ["se", "land", { class: "landBuildings" }, 12000],
  ])("%s: %s", (product, _, kind, proceeds) => {
    let page;
    let workbook;
    beforeAll(async () => {
      const dir = mkdtempSync(join(tmpdir(), "asset-bought-and-sold-"));
      saved.push(dir);
      page = await pageOf(booksOf(product, kind, proceeds));
      workbook = await workbookOf(page.inputs, dir);
    }, 600000);

    it("holds the figures of the page", () => {
      expect(differences(page.cells, workbook)).toEqual([]);
    });

    it("fails no check that the same book fails with the asset kept", async () => {
      const { book, lines } = booksOf(product, kind, proceeds);
      const kept = await pageOf({
        book,
        lines: lines.filter((line) => line.accountMainID !== accountOfLongCode(product, "fixed-asset-sales")),
      });
      const known = failing(kept.cells, kept.inputs);
      if (product === "se") expect(known).toEqual([]);
      expect(failing(page.cells, page.inputs)).toEqual(known);
      expect(failing(workbook, page.inputs)).toEqual(known);
    });
  });
});
