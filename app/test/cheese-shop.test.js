// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// cheese-shop.test.js — the worked example ladder's sole trader steps under
// examples/cheese-shop/: the ladder's files are what build-cheese-shop.js writes, each
// book validates and opens in the diya-gl MCP server with every check
// passing, each step opens on the closing figures of the step before, the
// first step holds what a Basic Sole Trader reader needs to start, and the VAT
// steps' quarters each answer through deriveVatReturn.

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join, resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { ladderFiles, LADDER_DIR } from "../bin/build-cheese-shop.js";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { validateBook, validateLines } from "../lib/diya-gl-schema.js";
import { savePackageZip } from "../lib/product-workbook.js";
import { writeDiyaGlZip } from "../lib/diya-gl-interchange.js";
import { createSession, TOOLS } from "../lib/mcp/diya-gl-tools.js";
import { bankBalancesByMonth } from "../lib/book-checks/se.js";
import { deriveVatReturn } from "../lib/derivations/vat-return.js";
import { VAT_QUARTER_ENDS } from "../lib/cheese-shop.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const STEPS = ["l1", "l2", "l3", "l4"];
const stepOf = (step) => loadDiyaGlData(resolve(ROOT, LADDER_DIR, step));
const figure = (report, key) => Number(report.values.find((entry) => entry.key === key)?.value);
const isoDay = (value) => (value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10));

let scratch;
beforeAll(() => {
  scratch = mkdtempSync(join(tmpdir(), "cheese-shop-"));
});
afterAll(() => {
  rmSync(scratch, { recursive: true, force: true });
});

describe("the cheese shop ladder files", () => {
  it("are exactly what build-cheese-shop.js writes", async () => {
    const files = await ladderFiles();
    expect(Object.keys(files)).toHaveLength(8 * 3);
    for (const [path, text] of Object.entries(files)) expect(readFileSync(resolve(ROOT, path), "utf8"), path).toBe(text);
  }, 120000);
});

describe.each(STEPS)("cheese shop step %s", (step) => {
  it("validates against the book and lines schemas", () => {
    const { book, lines } = stepOf(step);
    expect(validateBook(book).errors).toEqual([]);
    expect(validateLines(lines, book).errors).toEqual([]);
  });

  it("opens in the MCP server from its DIYA-GL file with every book check and report check passing", async () => {
    const { book, lines } = stepOf(step);
    const path = join(scratch, `${step}-diya-gl.zip`);
    writeFileSync(path, await writeDiyaGlZip({ book, lines }));
    const session = createSession();
    const opened = await TOOLS.extract_book.handler(session, { path });
    expect(opened.lines).toHaveLength(lines.length);
    expect(opened.bookChecks.summary).toMatchObject({ warn: 0, fail: 0 });
    const failing = opened.report.values.filter((entry) => entry.key.startsWith("check/") && entry.value !== "pass");
    expect(failing).toEqual([]);
  }, 120000);

  it("opens in the MCP server from the workbook written from it, with the same profit and no failing book check", async () => {
    const { book, lines } = stepOf(step);
    const { zip, filename } = await savePackageZip(book, lines);
    const path = join(scratch, `${step}-${filename}`);
    writeFileSync(path, zip);
    const direct = await TOOLS.extract_book.handler(createSession(), { path: join(scratch, `${step}-diya-gl.zip`) });
    const fromWorkbook = await TOOLS.extract_book.handler(createSession(), { path });
    expect(fromWorkbook.bookChecks.summary.fail).toBe(0);
    for (const key of ["section/profit-loss-account/sales-turnover", "section/profit-loss-account/gross-profit"]) {
      expect(figure(fromWorkbook.report, key), key).toBe(figure(direct.report, key));
    }
  }, 120000);
});

describe("each step after the first opens on the closing figures of the step before", () => {
  const pairs = [
    ["l1", "l2"],
    ["l2", "l3"],
    ["l3", "l4"],
  ];

  it.each(pairs)("%s closes on the stock, debtors and creditors %s opens on", (before, after) => {
    const previous = stepOf(before).book;
    const next = stepOf(after).book;
    expect(next.stock.openingValue).toBe(previous.stock.closingValue);
    const invoices = (register, timing) =>
      (register || [])
        .filter((entry) => entry.timing === timing)
        .map(({ counterparty, invoice, amount }) => ({ counterparty, invoice, amount }));
    expect(invoices(next.debtors, "opening")).toEqual(invoices(previous.debtors, "closing"));
    expect(invoices(next.creditors, "opening")).toEqual(invoices(previous.creditors, "closing"));
  });

  it.each(pairs)("every fixed asset %s holds is brought into %s, bought before its year", (before, after) => {
    const previous = stepOf(before).book;
    const next = stepOf(after).book;
    const start = isoDay(next.documentInfo.periodCoveredStart);
    for (const asset of previous.fixedAssets) {
      const carried = next.fixedAssets.find((entry) => entry.assetID === asset.assetID);
      expect(carried, asset.assetID).toBeDefined();
      expect(carried.cost).toBe(asset.cost);
      expect(isoDay(carried.acquiredDate) < start).toBe(true);
    }
  });

  it.each([
    ["l2", "l3"],
    ["l3", "l4"],
  ])("%s closes its current account and till on the balances %s opens on", (before, after) => {
    const previous = stepOf(before);
    const next = stepOf(after).book;
    const period = {
      start: isoDay(previous.book.documentInfo.periodCoveredStart),
      end: isoDay(previous.book.documentInfo.periodCoveredEnd),
    };
    for (const account of ["current-account", "cash-account"]) {
      const months = bankBalancesByMonth(previous.lines, account, period);
      expect(next.openingBalances.bankAccounts[account], account).toBeCloseTo(months[months.length - 1].closing, 2);
    }
  });
});

describe("cheese shop step l1 on the Basic Sole Trader workbook", () => {
  const { book, lines } = stepOf("l1");

  it("opens with stock, money owed by customers and money owed to suppliers", () => {
    expect(book.stock.openingValue).toBeGreaterThan(0);
    expect(book.openingBalances.tradeDebtors).toBeGreaterThan(0);
    expect(book.openingBalances.tradeCreditors).toBeGreaterThan(0);
  });

  it("holds one credit sale and one credit purchase, unpaid at the year end", () => {
    const unpaid = (journal) => lines.filter((line) => line.sourceJournalID === journal && !line.paymentMethod);
    expect(unpaid("sales")).toHaveLength(1);
    expect(unpaid("purchases")).toHaveLength(1);
  });

  it("buys a van and claims one journey's mileage", () => {
    const van = book.fixedAssets.find((asset) => asset.van === true);
    expect(van).toBeDefined();
    expect(lines.some((line) => line["diya-gl:assetID"] === van.assetID)).toBe(true);
    expect(lines.filter((line) => line.documentType === "mileage-log")).toHaveLength(1);
  });

  it("closes with a stock count, a taxable profit for SE Short and an Income Tax bill", async () => {
    const session = createSession();
    const path = join(scratch, "l1-year-end-diya-gl.zip");
    writeFileSync(path, await writeDiyaGlZip({ book, lines }));
    const { report } = await TOOLS.extract_book.handler(session, { path });
    expect(book.stock.closingValue).toBeGreaterThan(0);
    expect(figure(report, "cell/PurchasesStock!D30")).toBe(book.stock.closingValue);
    expect(figure(report, "section/self-assessment-sa103s/net-business-profit-box-28")).toBeGreaterThan(0);
    expect(figure(report, "section/income-tax-calculation/total-tax-ni")).toBeGreaterThan(1000);
  }, 120000);
});

describe.each(["l3", "l4"])("cheese shop step %s, registered for VAT", (step) => {
  it("answers each VAT quarter through deriveVatReturn, the boxes agreeing with the workbook's", async () => {
    const { book, lines } = stepOf(step);
    for (const periodEnd of VAT_QUARTER_ENDS) {
      const answer = await deriveVatReturn(book, lines, { periodEnd });
      expect(answer.periodEnd).toBe(periodEnd);
      expect(answer.followsTaxCodes).toBe(true);
      expect(answer.workbookDifference).toBeNull();
      expect(answer.boxes.box6).toBeGreaterThan(0);
    }
  }, 120000);

  it("sells zero-rated cheese and standard-rated wine and kitchenware", () => {
    const { lines } = stepOf(step);
    const codes = (account) =>
      new Set(lines.filter((line) => line.sourceJournalID === "sales" && line.accountMainID === account).map((line) => line.taxCode));
    expect([...codes("sales-product-a")]).toEqual(["Z"]);
    expect([...codes("sales-product-b")]).toEqual(["S"]);
    expect([...codes("sales-product-c")]).toEqual(["S"]);
  });
});
