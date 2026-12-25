// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// ltd-company-tax-recalc.test.js — small Company books whose tax turns on one
// case each, written to a package and recalculated in LibreOffice: an asset
// sold below and above its tax value, and above the whole pool, and
// assets in the special rate pool. The workbook charges the tax that deriveCompanyTax
// gives, every cell matches the calculator, and the package reads back with
// each asset in its pool.
//
// Requires: LibreOffice installed (brew install --cask libreoffice).

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { mkdtempSync, rmSync } from "fs";
import { join } from "path";
import { tmpdir } from "os";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { readBookSource } from "../lib/diya-gl-interchange.js";
import { deriveCompanyTax } from "../lib/derivations/index.js";
import { resolveInputs, savePackageZip } from "../lib/product-workbook.js";
import { PRODUCTS } from "../lib/products.js";
import { hasLibreOffice, runMultiFileSpreadsheet } from "../lib/spreadsheet-runner.js";
import { calculateExpectedTax } from "../lib/tax/income-tax.js";
import { checkAgainstBook } from "../bin/reconcile.js";
import { checkCompliance, multiFileOptions, standardReads } from "../products/ltd.js";
import { buy, company, sale, sell } from "./helpers/company-book.js";
import { workbookReader, writtenWorkbooks } from "./helpers/workbook-integrity-books.js";

const describeCalc = hasLibreOffice() ? describe : describe.skip;
const HUB = "Financialaccounts.xlsx";
const VAN = {
  assetID: "A-1",
  class: "motorVehicles",
  description: "Van",
  cost: 5000,
  accumulatedDepreciation: 1000,
  taxWrittenDownValue: 3000,
};
const PRESS = {
  assetID: "A-2",
  class: "plantMachinery",
  description: "Press",
  cost: 9000,
  accumulatedDepreciation: 2000,
  taxWrittenDownValue: 4000,
};
const CAR = { assetID: "A-3", class: "motorVehicles", description: "Car", car: true, cost: 10000, acquiredDate: "2025-07-01" };
const TURNOVER = sale("2025-05-01", 100000);

const CASES = [
  {
    name: "an asset sold for less than its tax value",
    assets: [VAN],
    lines: [TURNOVER, sell("2025-09-01", 1000, "A-1")],
    // Pool 2,000 at 18% is 360; the loss of 1,750 is added back.
    figures: { I6: 1750, I17: 360, I18: 0, K41: -1640, K35: 22654.6 },
  },
  {
    name: "an asset sold for more than the whole pool",
    assets: [VAN],
    lines: [TURNOVER, sell("2025-09-01", 3500, "A-1")],
    figures: { I6: -750, I17: 0, I18: -500, K41: 0, K35: 22882.5 },
  },
  {
    name: "a sale above its asset's tax value that the rest of the pool holds",
    assets: [VAN, PRESS],
    lines: [TURNOVER, sell("2025-09-01", 3500, "A-1")],
    // 3,000 + 4,000 - 3,500 = 3,500 at 18%.
    figures: { I17: 630, I18: 0 },
  },
  {
    name: "an asset bought and sold in the year",
    assets: [PRESS, { assetID: "A-4", class: "plantMachinery", description: "Saw", cost: 2000, acquiredDate: "2025-06-01" }],
    lines: [TURNOVER, buy("2025-06-01", 2000, "A-4"), sell("2025-10-01", 1500, "A-4")],
    // The cost is all relieved, and the 1,500 comes off the press's 4,000.
    figures: { I15: 2000, I17: 450, I18: 0 },
  },
  {
    name: "assets held and bought in the special rate pool",
    assets: [
      { ...PRESS, capitalAllowancePool: "special" },
      { ...CAR, capitalAllowancePool: "special" },
    ],
    lines: [TURNOVER, buy("2025-07-01", 10000, "A-3")],
    figures: { I16: 600, I17: 240, I18: 0 },
  },
  {
    name: "a charge on the special rate pool beside an allowance on the main pool",
    assets: [{ ...VAN, capitalAllowancePool: "special" }, PRESS, CAR],
    lines: [TURNOVER, buy("2025-07-01", 10000, "A-3"), sell("2025-09-01", 3500, "A-1")],
    figures: { I16: 1800, I17: 720, I18: -500 },
  },
];

const failing = (checks) => checks.filter((check) => !check.pass && check.severity !== "warning").map((check) => check.name);

describeCalc.each(CASES)(
  "$name, recalculated by LibreOffice",
  ({ assets, lines, figures }) => {
    const book = company({ assets });
    let dir;
    let inputs;
    let workbook;
    let stored;

    beforeAll(async () => {
      inputs = await resolveInputs(book, lines, {});
      const files = await writtenWorkbooks(book, lines);
      stored = await workbookReader(files.get(HUB));
      const buffers = Object.fromEntries([...files].filter(([name]) => name.endsWith(".xlsx")));
      dir = mkdtempSync(join(tmpdir(), "ltd-company-tax-recalc-"));
      workbook = await runMultiFileSpreadsheet(
        buffers,
        {},
        { ...standardReads(), CorporationTax: [...standardReads().CorporationTax, ...Object.keys(figures)] },
        HUB,
        { ...multiFileOptions(inputs.yearEndMonth), saveRecalculatedTo: dir },
      );
    }, 600000);

    afterAll(() => {
      if (dir) rmSync(dir, { recursive: true, force: true });
    });

    it("charges the tax that deriveCompanyTax gives", async () => {
      const answer = await deriveCompanyTax(book, lines);
      expect(answer.workbookDifferences).toEqual([]);
      expect(workbook.CorporationTax.K35).toBeCloseTo(answer.tax, 2);
      for (const [cell, figure] of Object.entries(figures)) expect(Number(workbook.CorporationTax[cell]) || 0, cell).toBeCloseTo(figure, 2);
    });

    it("stores the same tax in the package before anything recalculates it", async () => {
      expect(await stored.read("CorporationTax", "K35")).toBeCloseTo(workbook.CorporationTax.K35, 2);
      expect(Number(await stored.read("CorporationTax", "I18")) || 0).toBeCloseTo(workbook.CorporationTax.I18, 2);
    });

    it("matches the calculator on every cell it works out", () => {
      const engine = calculateFromDiyaGl(book, lines, "ltd", inputs.taxData, inputs.scenario);
      expect(failing(checkAgainstBook(workbook, engine))).toEqual([]);
    });

    it("passes every compliance check on the tax", () => {
      const checks = checkCompliance(workbook, { ...inputs.scenario, ...inputs.scenario.expected }, inputs.taxData, calculateExpectedTax);
      expect(failing(checks).filter((name) => /^(CT|Schedule)/.test(name))).toEqual([]);
    });

    it("reads back with each asset in its pool", async () => {
      const { zip, filename } = await savePackageZip(book, lines);
      const read = await readBookSource(zip, filename, { products: PRODUCTS });
      const pools = (book) =>
        (book.fixedAssets ?? []).map(({ cost, capitalAllowancePool }) => `${cost} ${capitalAllowancePool ?? "main"}`).sort();
      expect(pools(read.book).filter((pool) => pool.endsWith("special"))).toEqual(pools(book).filter((pool) => pool.endsWith("special")));
    });
  },
  600000,
);
