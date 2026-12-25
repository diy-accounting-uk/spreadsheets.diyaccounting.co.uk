// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// roll-forward-company-tax.test.js — a Company's next year opens on the tax,
// the deferred tax, the reserves and the capital allowance pools that
// deriveCompanyTax gives the year before, and not on the workbook's own.

import { readFileSync } from "fs";
import { dirname, resolve } from "path";
import { fileURLToPath } from "url";
import JSZip from "jszip";
import { parse as parseTOML } from "smol-toml";
import { describe, expect, it } from "vitest";

import { accountOfLongCode } from "../lib/account-codes.js";
import { nodeResourceLoader } from "../lib/app-resources.js";
import { deriveCompanyTax } from "../lib/derivations/index.js";
import { accountingPeriodEnds } from "../lib/derivations/company-tax.js";
import { loadDiyaGlData, loadTaxYearFilesFor } from "../lib/diya-gl-loader.js";
import { buildNewBook } from "../lib/diya-gl-new-book.js";
import { rollForward, rollForwardChecks } from "../lib/diya-gl-roll-forward.js";
import { validateBook, validateLines } from "../lib/diya-gl-schema.js";
import { createMethods } from "../lib/mcp/server.js";
import { saveWorkbookFiles } from "../lib/product-workbook.js";
import { productModule } from "../lib/products.js";
import { workbookSetFromZipBytes } from "../lib/workbook-set.js";
import { extractBook, extractLines } from "../lib/xlsx-exporter.js";
import { pageOf } from "./helpers/recalculated-book.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const account = (longCode) => accountOfLongCode("ltd", longCode);
const ratesOf = (year) => parseTOML(readFileSync(resolve(ROOT, "app", "data", `ltd-${year}.toml`), "utf8"));
const example = (name) => loadDiyaGlData(resolve(ROOT, "examples", name));
const pence = (value) => Math.round(value * 100) / 100;

async function report(book, lines) {
  const response = await createMethods()["tools/call"]({ name: "report", arguments: { book, lines } });
  return response.structuredContent.report;
}

async function failedRollChecks(prior, rolled) {
  const checks = rollForwardChecks({
    priorBook: prior.book,
    priorLines: prior.lines,
    priorReport: await report(prior.book, prior.lines),
    rolledBook: rolled.book,
    rolledReport: await report(rolled.book, rolled.lines),
    rolledLines: rolled.lines,
  });
  expect(checks.length).toBeGreaterThan(0);
  return checks.filter((check) => check.result === "fail");
}

// An account's opening balance, a credit above nil.
const openingCredit = (lines, account) =>
  pence(
    lines
      .filter((line) => String(line.documentReference).startsWith("OB-") && line.accountMainID === account)
      .reduce((sum, line) => sum + (line.debitCreditCode === "C" ? line.amount : -line.amount), 0),
  );

const isSpecial = (asset) => asset.capitalAllowancePool === "special";
const poolsOf = (book) => {
  const total = (assets) => pence(assets.reduce((sum, asset) => sum + (asset.taxWrittenDownValue || 0), 0));
  return {
    mainPool: total((book.fixedAssets ?? []).filter((asset) => !isSpecial(asset))),
    specialRatePool: total((book.fixedAssets ?? []).filter(isSpecial)),
  };
};
const inPence = (pools) => ({ mainPool: pence(pools.mainPool), specialRatePool: pence(pools.specialRatePool) });

const PRESS = { class: "plantMachinery", description: "Press", cost: 5000, accumulatedDepreciation: 1000, taxWrittenDownValue: 3000 };
const LATHE = { class: "plantMachinery", description: "Lathe", cost: 9000, accumulatedDepreciation: 2000, taxWrittenDownValue: 6000 };

let entry = 0;
const line = (sourceJournalID, postingDate, accountMainID, amount, more) => ({
  entryNumber: `E-${++entry}`,
  sourceJournalID,
  postingDate,
  accountMainID,
  amount,
  documentType: "invoice",
  documentReference: `R-${entry}`,
  detailComment: "Example",
  taxCode: "NA",
  taxRate: 0,
  ...more,
});
const sell = (assetID, amount) => line("sales", "2025-12-01", account("fixed-asset-sales"), amount, { "diya-gl:assetID": assetID });

function company(fixedAssets, lines, { start } = {}) {
  const book = buildNewBook({ product: "ltd", businessName: "Turner Ltd", yearEnd: "2026-03-31", vatRegistered: false }, ratesOf(2025));
  if (start) book.documentInfo.periodCoveredStart = start;
  book.fixedAssets = fixedAssets;
  book.accounts.sales[account("fixed-asset-sales")] ??= { accountMainDescription: "Fixed asset disposals" };
  book.accounts.assets = {
    [account("plant-and-machinery")]: { "accountMainDescription": "Plant and machinery", "diya-gl:accountClass": "asset" },
  };
  book.accounts.capital = {
    [account("retained-earnings")]: { "accountMainDescription": "Retained earnings", "diya-gl:accountClass": "equity" },
  };
  const day = start ?? "2025-04-01";
  const opening = (account, side, amount) =>
    line("journal", day, account, amount, { debitCreditCode: side, documentType: "journal", documentReference: "OB-001" });
  const sumOf = (field) => fixedAssets.filter((asset) => !asset.acquiredDate).reduce((sum, asset) => sum + asset[field], 0);
  const [cost, depreciation] = [sumOf("cost"), sumOf("accumulatedDepreciation")];
  return {
    book,
    lines: [
      opening(account("plant-and-machinery"), "D", cost),
      opening(account("plant-and-machinery"), "C", depreciation),
      opening(account("retained-earnings"), "C", cost - depreciation),
      line("sales", "2025-05-01", account("sales-product-a"), 100000),
      ...lines,
    ],
  };
}

const roll = ({ book, lines }, year = 2026) => rollForward(book, lines, ratesOf(year));

describe("the tax a Company's next year opens on", () => {
  it.each(["precision-code-ltd/full", "cheese-shop/l7", "brickwork-pro/ltd-vat"])("%s: is the tax its accounts have", async (name) => {
    const prior = example(name);
    const { accounts } = await deriveCompanyTax(prior.book, prior.lines);
    const year = Number(
      prior.book.documentInfo.periodCoveredEnd.toISOString?.().slice(0, 4) ?? prior.book.documentInfo.periodCoveredEnd.slice(0, 4),
    );
    const rolled = roll(prior, year);
    expect(openingCredit(rolled.lines, account("corporation-tax-liability"))).toBe(accounts.corporationTaxCreditor.amount);
    expect(openingCredit(rolled.lines, account("deferred-tax"))).toBe(accounts.deferredTaxProvision.amount);
    expect(openingCredit(rolled.lines, account("retained-earnings"))).toBe(accounts.reserves.amount);
    expect(rolled.book["diya-gl:priorYear"].profitAndLoss.corporationTax).toBe(accounts.taxOnProfit.amount);
    expect(await failedRollChecks(prior, rolled)).toEqual([]);
  });

  it("opens a year over twelve months away from the workbook's tax and reserves, because the workbook works one period", async () => {
    const prior = company([{ ...PRESS, assetID: "A-1" }], [sell("A-1", 500)], { start: "2025-01-01" });
    const { accounts } = await deriveCompanyTax(prior.book, prior.lines);
    expect(accounts.corporationTaxCreditor.difference).not.toBe(0);
    expect(accounts.reserves.difference).toBe(-accounts.corporationTaxCreditor.difference);
    const rolled = roll(prior);
    expect(openingCredit(rolled.lines, account("corporation-tax-liability"))).toBe(accounts.corporationTaxCreditor.amount);
    expect(openingCredit(rolled.lines, account("retained-earnings"))).toBe(accounts.reserves.amount);
  });

  it("opens Precision Code on the workbook's own tax, which is the tax of its accounts", async () => {
    const { accounts } = await deriveCompanyTax(...Object.values(example("precision-code-ltd/full")));
    expect(accounts.corporationTaxCreditor.difference).toBe(0);
    expect(accounts.reserves.difference).toBe(0);
  });

  it("opens on the tax and the reserves of the accounts where a sale above cost parts them from the workbook's", async () => {
    const prior = company([{ ...PRESS, assetID: "A-1" }], [sell("A-1", 6000)]);
    const { accounts } = await deriveCompanyTax(prior.book, prior.lines);
    expect(accounts.corporationTaxCreditor.difference).not.toBe(0);
    const rolled = roll(prior);
    expect(openingCredit(rolled.lines, account("corporation-tax-liability"))).toBe(accounts.corporationTaxCreditor.amount);
    expect(openingCredit(rolled.lines, account("retained-earnings"))).toBe(accounts.reserves.amount);
    expect(await failedRollChecks(prior, rolled)).toEqual([]);
  });

  it("opens the deferred tax on the accounts' provision under FRS 102 Section 1A", async () => {
    const prior = company(
      [
        { ...PRESS, assetID: "A-1" },
        { ...LATHE, assetID: "A-2", taxWrittenDownValue: 1000 },
      ],
      [sell("A-1", 500)],
      { start: "2025-01-01" },
    );
    prior.book.entityInformation["diya-gl:accountsFramework"] = "frs102-section-1a";
    const { accounts } = await deriveCompanyTax(prior.book, prior.lines);
    expect(accounts.deferredTaxProvision.difference).not.toBe(0);
    const rolled = roll(prior);
    expect(openingCredit(rolled.lines, account("deferred-tax"))).toBe(accounts.deferredTaxProvision.amount);
    expect(openingCredit(rolled.lines, account("retained-earnings"))).toBe(accounts.reserves.amount);
    expect(await failedRollChecks(prior, rolled)).toEqual([]);
  });

  it("works a year over twelve months as its two accounting periods, from the year files it is given or the ones on disk", async () => {
    const prior = company([{ ...PRESS, assetID: "A-1" }], [], { start: "2025-01-01" });
    expect(accountingPeriodEnds(prior.book)).toEqual(["2025-12-31", "2026-03-31"]);
    const { accounts } = await deriveCompanyTax(prior.book, prior.lines);
    const rolled = roll(prior);
    expect(openingCredit(rolled.lines, account("corporation-tax-liability"))).toBe(accounts.corporationTaxCreditor.amount);

    const resources = nodeResourceLoader();
    const yearFiles = await loadTaxYearFilesFor(prior.book, "ltd", resources);
    const [firstEnd] = accountingPeriodEnds(prior.book);
    const firstPeriod = { ...prior.book, documentInfo: { ...prior.book.documentInfo, periodCoveredEnd: firstEnd } };
    const firstPeriodYearFiles = await loadTaxYearFilesFor(firstPeriod, "ltd", resources);
    expect(rollForward(prior.book, prior.lines, ratesOf(2026), { yearFiles, firstPeriodYearFiles }).lines).toEqual(rolled.lines);
  });

  it("keeps the tax that filed accounts state", async () => {
    const { book, lines } = company([{ ...PRESS, assetID: "A-1" }], [sell("A-1", 500)], { start: "2025-01-01" });
    const { accounts } = await deriveCompanyTax(book, lines);
    expect(accounts.corporationTaxCreditor.difference).not.toBe(0);
    const rolled = rollForward(book, lines, ratesOf(2026), { isFiled: true });
    expect(openingCredit(rolled.lines, account("corporation-tax-liability"))).toBe(accounts.corporationTaxCreditor.workbook);
  });
});

describe("the capital allowance pools a Company's next year opens on", () => {
  const SOLD = [
    [
      "one asset sold and one kept",
      [
        { ...PRESS, assetID: "A-1" },
        { ...LATHE, assetID: "A-2" },
      ],
      [sell("A-1", 500)],
      1,
    ],
    ["the only asset sold", [{ ...PRESS, assetID: "A-1" }], [sell("A-1", 500)], 1],
    [
      "an asset of each pool sold",
      [
        { ...PRESS, assetID: "A-1" },
        { ...LATHE, assetID: "A-2", capitalAllowancePool: "special" },
      ],
      [sell("A-1", 500), sell("A-2", 700)],
      2,
    ],
    [
      "an asset sold for more than its own part of the pool",
      [
        { ...PRESS, assetID: "A-1" },
        { ...LATHE, assetID: "A-2" },
      ],
      [sell("A-1", 4500)],
      0,
    ],
    ["an asset sold for more than the whole pool", [{ ...PRESS, assetID: "A-1" }], [sell("A-1", 4500)], 0],
    [
      "nothing sold",
      [
        { ...PRESS, assetID: "A-1" },
        { ...LATHE, assetID: "A-2" },
      ],
      [],
      0,
    ],
  ];

  it.each(SOLD)("%s: each pool opens at what the year carried forward", async (_, assets, sales, entriesOfNoCost) => {
    const prior = company(assets, sales);
    const { poolsCarriedForward } = await deriveCompanyTax(prior.book, prior.lines);
    const rolled = roll(prior);
    expect(poolsOf(rolled.book)).toEqual(inPence(poolsCarriedForward));
    expect((rolled.book.fixedAssets ?? []).filter((asset) => asset.cost === 0)).toHaveLength(entriesOfNoCost);
    expect(validateBook(rolled.book).errors).toEqual([]);
    expect(validateLines(rolled.lines, rolled.book).valid).toBe(true);
    expect(await failedRollChecks(prior, rolled)).toEqual([]);

    const [next] = (await deriveCompanyTax(rolled.book, rolled.lines)).accountingPeriods;
    expect(pence(next.capitalAllowances.mainPool.broughtForward)).toBe(pence(poolsCarriedForward.mainPool));
    expect(pence(next.capitalAllowances.specialRatePool.broughtForward)).toBe(pence(poolsCarriedForward.specialRatePool));
  });

  it("carries what is left of a sold asset into the year after next, in one entry", async () => {
    const first = roll(
      company(
        [
          { ...PRESS, assetID: "A-1" },
          { ...LATHE, assetID: "A-2" },
        ],
        [sell("A-1", 500)],
      ),
    );
    const { poolsCarriedForward } = await deriveCompanyTax(first.book, first.lines);
    const second = roll(first, 2027);
    expect(second.book.fixedAssets.map((asset) => asset.assetID)).toEqual(first.book.fixedAssets.map((asset) => asset.assetID));
    expect(poolsOf(second.book)).toEqual(inPence(poolsCarriedForward));
  });

  it("writes the main pool of a sold asset on a Schedule row of its own", async () => {
    const prior = company([{ ...PRESS, assetID: "A-1" }], [sell("A-1", 500)]);
    const { poolsCarriedForward } = await deriveCompanyTax(prior.book, prior.lines);
    const { Schedule } = (await pageOf(roll(prior))).inputs.writes["Fixedassets.xlsx"];
    const [cell] = Object.entries(Schedule).find(([, value]) => value === "Main pool, from assets sold");
    expect(Schedule[cell.replace("C", "O")]).toBe(pence(poolsCarriedForward.mainPool));
  });

  it("reads the pools of sold assets back from the workbook, each in its own pool", async () => {
    const prior = company(
      [
        { ...PRESS, assetID: "A-1" },
        { ...LATHE, assetID: "A-2", capitalAllowancePool: "special" },
      ],
      [sell("A-1", 500), sell("A-2", 700)],
    );
    const { poolsCarriedForward } = await deriveCompanyTax(prior.book, prior.lines);
    const rolled = roll(prior);
    const { files } = await saveWorkbookFiles(rolled.book, rolled.lines);
    const zip = new JSZip();
    for (const { name, bytes } of files) zip.file(name, bytes);
    const set = await workbookSetFromZipBytes(await zip.generateAsync({ type: "uint8array" }));
    const read = await extractBook(set, "ltd", await extractLines(set, "ltd"), productModule("ltd").CELL_MAP);
    expect(poolsOf(read)).toEqual(inPence(poolsCarriedForward));
    expect(read.fixedAssets.map((asset) => [asset.cost, asset.capitalAllowancePool])).toEqual([
      [0, undefined],
      [0, "special"],
    ]);
  }, 60_000);

  it.each([
    ["on any day", {}],
    ["on the day a pool entry says it was sold", { disposedDate: "2026-12-01" }],
  ])("sells the asset that is owned, and not what a pool holds, when the sale names none: %s", async (_, stated) => {
    const { book, lines } = roll(
      company(
        [
          { ...PRESS, assetID: "A-1" },
          { ...LATHE, assetID: "A-2" },
        ],
        [sell("A-1", 500)],
      ),
    );
    const [lathe, pool] = book.fixedAssets;
    expect([lathe.assetID, pool.cost]).toEqual(["A-2", 0]);
    book.fixedAssets = [{ ...pool, ...stated }, lathe];
    book.accounts.sales[account("fixed-asset-sales")] ??= { accountMainDescription: "Fixed asset disposals" };
    const { "diya-gl:assetID": named, ...unnamed } = { ...sell("A-2", 700), postingDate: "2026-12-01" };
    const { Schedule } = (await pageOf({ book, lines: [...lines, unnamed] })).inputs.writes["Fixedassets.xlsx"];
    const rowOf = (column, value) =>
      Object.keys(Schedule)
        .find((cell) => cell.startsWith(column) && Schedule[cell] === value)
        ?.slice(1);
    expect(rowOf("V", 700)).toBeDefined();
    expect(rowOf("V", 700)).toBe(rowOf("C", "Lathe"));
    const [year] = (await deriveCompanyTax(book, [...lines, unnamed])).accountingPeriods;
    expect(year.capitalAllowances.mainPool.disposalReceipts).toBe(700);
  });

  it("refuses a sale that names no asset when a pool entry is all that the register holds", async () => {
    const { book, lines } = roll(company([{ ...PRESS, assetID: "A-1" }], [sell("A-1", 500)]));
    book.accounts.sales[account("fixed-asset-sales")] ??= { accountMainDescription: "Fixed asset disposals" };
    const { "diya-gl:assetID": named, ...unnamed } = { ...sell("A-1", 700), postingDate: "2026-12-01" };
    await expect(pageOf({ book, lines: [...lines, unnamed] })).rejects.toThrow('1 "fs" disposals');
  });
});
