// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// ltd-corporation-tax-cases-recalc.test.js — four Company books whose tax
// turns on one rule: the result of a disposal, a sale out of a pool, the
// special rate pool, and a period under twelve months. Each tax is worked by hand below from HMRC's rules,
// deriveCompanyTax gives it, and the book's own workbook, recalculated by
// LibreOffice, is held to it.
//
// Requires: LibreOffice installed (https://www.libreoffice.org/download/)

import { mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import { dirname, join, resolve } from "path";
import { fileURLToPath } from "url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { deriveCompanyTax } from "../lib/derivations/index.js";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { isTwelveWholeMonths, saveWorkbookFiles } from "../lib/product-workbook.js";
import { productModule } from "../lib/products.js";
import { hasLibreOffice, runMultiFileSpreadsheet, toExcelSerial } from "../lib/spreadsheet-runner.js";

const BOOKS = resolve(dirname(fileURLToPath(import.meta.url)), "fixtures", "company-tax");
const describeCalc = hasLibreOffice() ? describe : describe.skip;

// Corporation Tax for the years from 1 April 2023: 19% up to £50,000 of
// profit, 25% from £250,000, and between the two 25% less marginal relief of
// 3/200 of what the profit falls short of £250,000. Both limits are for twelve
// months. Written down allowances: 18% a year on the main pool and 6% on the
// special rate pool. Depreciation is never allowed, so it is added back.
const CASES = [
  {
    name: "disposal-gain-and-loss",
    // Sales £95,000 less rent £15,000 is £80,000. The press stands at £12,000 and depreciates by 10% of its cost,
    // £2,000, so £14,000 for it is a gain of £4,000. The van stands at £12,000 and depreciates by 25%, £4,000, so
    // £6,500 for it is a loss of £1,500.
    operatingProfit: 80000 - 2000 - 4000 + 4000 - 1500,
    // What a sale makes in the accounts is capital: the gain of £4,000 comes out and the loss of £1,500 goes back.
    // The pool of £12,500 and £8,000 takes off sales of £14,000 and £6,500, neither above cost, which leaves nil:
    // no allowance and no charge. Taxed on £80,000: £20,000 less 3/200 of £170,000, £2,550.
    tax: 17450,
  },
  {
    name: "sold-asset-in-a-pool",
    // Sales £95,000 less rent £15,000 is £80,000. The van stands at £12,000 less £4,000 of depreciation and sells for
    // the £8,000 that is left, so the accounts make nothing on it. The lift depreciates by £2,000.
    operatingProfit: 80000 - 4000 - 2000,
    // The pool of £11,000 and £9,000 takes off the sale of £8,000. The trade goes on, so the £12,000 left writes down
    // at 18%, £2,160, and £9,840 goes to next year. The £3,000 that the sale did not bring back stays in the pool.
    // Taxed on £77,840: £19,460 less 3/200 of £172,160, £2,582.40.
    tax: 16877.6,
    poolsCarriedForward: 9840,
  },
  {
    name: "special-rate-pool",
    // Sales £105,000 less rent £15,000 is £90,000. The cars depreciate by 25% of £24,000 and of £30,000, and the lift
    // by £2,000.
    operatingProfit: 90000 - 6000 - 7500 - 2000,
    // Special rate pool: £20,000 held and £30,000 bought, a car taking no annual investment allowance, at 6%, £3,000,
    // and £47,000 goes to next year. Main pool: the lift's £9,000 at 18%, £1,620, and £7,380 goes to next year.
    // Taxed on £85,380: £21,345 less 3/200 of £164,620, £2,469.30.
    tax: 18875.7,
    poolsCarriedForward: 54380,
  },
  {
    name: "period-under-twelve-months",
    // Sales £57,000 less rent £12,000.
    operatingProfit: 45000,
    // 1 December 2025 to 30 June 2026 is 31 + 31 + 28 + 31 + 30 + 31 + 30 = 212 days. The limits take 212 parts in 365:
    // £29,041.10 and £145,205.48, the same in both financial years. £45,000 is between them: £11,250 less 3/200 of
    // £100,205.48, £1,503.08.
    tax: 9746.92,
    days: 212,
  },
];

const taxOf = (one) => deriveCompanyTax(one.book, one.lines);
const loaded = CASES.map((one) => ({ days: 365, ...one, ...loadDiyaGlData(join(BOOKS, one.name)) }));

describe("the tax of each book by HMRC's rules", () => {
  it.each(loaded)("$name", async (one) => {
    const answer = await taxOf(one);
    expect(answer.accountingPeriods).toHaveLength(1);
    expect(answer.accountingPeriods[0].days).toBe(one.days);
    expect(answer.accountingPeriods[0].operatingProfit).toBeCloseTo(one.operatingProfit, 2);
    expect(answer.tax).toBe(one.tax);
    const { mainPool, specialRatePool } = answer.poolsCarriedForward;
    expect(mainPool + specialRatePool).toBeCloseTo(one.poolsCarriedForward ?? 0, 2);
  });
});

// A package is written for twelve whole months and no other period, and its
// first day is a formula. A shorter period is in the workbook only where a
// person types its first day over that formula, so the book is written for the
// twelve months to the same day and its own first day is typed here.
async function workbookOf({ book, lines }, saveRecalculatedTo) {
  const { periodCoveredStart, periodCoveredEnd } = book.documentInfo;
  const [first, last] = [new Date(periodCoveredStart), new Date(periodCoveredEnd)];
  const typed = {};
  let written = book;
  if (!isTwelveWholeMonths(first, last)) {
    const yearStart = new Date(Date.UTC(last.getUTCFullYear() - 1, last.getUTCMonth() + 1, 1));
    written = { ...book, documentInfo: { ...book.documentInfo, periodCoveredStart: yearStart } };
    typed["Financialaccounts.xlsx"] = {
      Admin: { L6: toExcelSerial(first.getUTCFullYear(), first.getUTCMonth() + 1, first.getUTCDate()) },
    };
  }
  const { files } = await saveWorkbookFiles(written, lines);
  const workbooks = files.filter(({ name }) => name.endsWith(".xlsx")).map(({ name, bytes }) => [name, Buffer.from(bytes)]);
  const { standardReads, multiFileOptions } = productModule("ltd");
  const options = { ...multiFileOptions(last.getUTCMonth() + 1), saveRecalculatedTo };
  return runMultiFileSpreadsheet(Object.fromEntries(workbooks), typed, standardReads(), "Financialaccounts.xlsx", options);
}

describeCalc.each(loaded)("the workbook of $name, recalculated by LibreOffice", (one) => {
  let workbook;
  let dir;
  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), "ltd-corporation-tax-cases-"));
    workbook = await workbookOf(one, dir);
  }, 600000);
  afterAll(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  it("holds the book's profit and its days, and balances", () => {
    expect(workbook.CorporationTax.K5).toBeCloseTo(one.operatingProfit, 2);
    expect(workbook.CorporationTax.A35).toBe(one.days);
    expect(workbook.CorporationTax.K35).toBeGreaterThan(0);
    expect(Math.abs(workbook.TrialBalance.EJ91)).toBeLessThanOrEqual(0.01);
  });

  it("charges the tax that HMRC's rules give", async () => {
    expect(workbook.CorporationTax.K35).toBeCloseTo((await taxOf(one)).tax, 2);
  });

  if (one.poolsCarriedForward) {
    it("carries the pools forward that HMRC's rules leave", () => {
      expect(workbook["Fixedassets.xlsx!Schedule"].S1).toBeCloseTo(one.poolsCarriedForward, 2);
    });
  }
});
