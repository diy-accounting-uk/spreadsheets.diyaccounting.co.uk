// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// year-lines.test.js — a line dated outside a book's year is in no figure of
// the year and is named, in each of the four products; a workbook that holds
// one keeps its own figures and the line is a warning.

import { beforeAll, describe, expect, it } from "vitest";
import JSZip from "jszip";
import { buildNewBook } from "../lib/diya-gl-new-book.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { diyaGlToScenario } from "../lib/diya-gl-loader.js";
import { loadTaxDataForBook, savePackageZip, saveWorkbook } from "../lib/product-workbook.js";
import { readBookSource, writeBookJson } from "../lib/diya-gl-interchange.js";
import { accountsFacts } from "../lib/accounts-facts.js";
import { trialBalance, trialBalanceReport } from "../lib/book-queries.js";
import { deriveVatReturn, linesOutsideYear } from "../lib/derivations/index.js";
import { asReadFromWorkbook, isReadFromWorkbook } from "../lib/year-lines.js";
import * as bst from "../products/bst.js";
import * as taxi from "../products/taxi.js";
import * as se from "../products/se.js";
import * as ltd from "../products/ltd.js";

const PRODUCTS = { bst, taxi, se, ltd };
const YEAR_ENDS = { bst: "2026-04-05", taxi: "2026-04-05", se: "2026-04-05", ltd: "2026-03-31" };
const SALES_ACCOUNTS = { bst: "sales-product-a", taxi: "fares", se: "sales-product-a", ltd: "sales-product-a" };
const PURCHASE_ACCOUNTS = { bst: "premises-costs", taxi: "road-tax-and-insurance", se: "rent-and-rates", ltd: "rent-and-rates" };

let entry = 0;
const line = (sourceJournalID, postingDate, accountMainID, amount, more = {}) => ({
  entryNumber: `T-${++entry}`,
  sourceJournalID,
  postingDate,
  accountMainID,
  amount,
  documentType: "invoice",
  documentReference: `R-${entry}`,
  detailComment: "Example",
  taxCode: "OS",
  taxRate: 0,
  ...more,
});
const bookOf = (product, options = {}) => buildNewBook({ product, businessName: "Alder Trading", yearEnd: YEAR_ENDS[product], ...options });
async function figuresOf(book, lines, product) {
  const taxData = await loadTaxDataForBook(book);
  return calculateFromDiyaGl(book, lines, product, taxData, diyaGlToScenario(book, lines, product));
}

describe.each(["bst", "taxi", "se", "ltd"])("a %s book", (product) => {
  const book = bookOf(product);
  const inYear = [
    line("sales", "2025-05-01", SALES_ACCOUNTS[product], 10000),
    line("purchases", "2025-08-04", PURCHASE_ACCOUNTS[product], 400),
  ];
  const bank = (day, amount) =>
    line("bank", day, "current-account", amount, {
      "debitCreditCode": "D",
      "documentType": "bank-statement",
      "diya-gl:bankCode": "DR",
      "diya-gl:bankAccountID": "current-account",
    });
  const outside = [
    line("sales", "2024-08-01", SALES_ACCOUNTS[product], 300),
    line("purchases", "2026-04-20", PURCHASE_ACCOUNTS[product], 70, { documentType: "credit-note" }),
    ...(product === "se" || product === "ltd" ? [bank("2026-04-21", 55)] : []),
  ];

  it("gives the figures of its own year's lines, and names each line left out", async () => {
    expect(await figuresOf(book, [...inYear, ...outside], product)).toEqual(await figuresOf(book, inYear, product));
    const { leftOut, warnings } = linesOutsideYear(book, [...inYear, ...outside]);
    expect(warnings).toEqual([]);
    expect(leftOut.map(({ entryNumber, date, amount }) => [entryNumber, date, amount])).toEqual(
      outside.map((one) => [one.entryNumber, one.postingDate, one.documentType === "credit-note" ? -one.amount : one.amount]),
    );
    expect(leftOut[0]).toEqual({
      entryNumber: outside[0].entryNumber,
      date: "2024-08-01",
      account: SALES_ACCOUNTS[product],
      counterparty: "Example",
      amount: 300,
      reason: "its date is outside the book's year, so it is in no figure of this year.",
    });
  });

  it("counts a line on the year's first and last day", async () => {
    const start = new Date(book.documentInfo.periodCoveredStart).toISOString().slice(0, 10);
    const edges = [line("sales", start, SALES_ACCOUNTS[product], 1), line("sales", YEAR_ENDS[product], SALES_ACCOUNTS[product], 2)];
    expect(linesOutsideYear(book, edges).leftOut).toEqual([]);
    expect(await figuresOf(book, edges, product)).not.toEqual(await figuresOf(book, [], product));
  });

  it("keeps every line of a workbook, and warns of the ones outside its year", async () => {
    const asRead = asReadFromWorkbook(book);
    const lines = [...inYear, ...outside];
    const { leftOut, warnings } = linesOutsideYear(asRead, lines);
    expect(leftOut).toEqual([]);
    expect(warnings).toHaveLength(outside.length);
    expect(warnings[0].reason).toBe("its date is outside the workbook's year, and the workbook counts it in the month of its tab.");
    expect(await figuresOf(asRead, lines, product)).not.toEqual(await figuresOf(book, lines, product));
  });

  it("is marked as read from a workbook only when it is, and a saved book carries no mark", async () => {
    const written = product === "bst" || product === "taxi" ? await saveWorkbook(book, inYear) : await savePackageZip(book, inYear);
    const source = await readBookSource(written.workbook ?? written.zip, written.filename, { products: PRODUCTS });
    expect(isReadFromWorkbook(source.book)).toBe(true);
    expect(isReadFromWorkbook({ ...source.book })).toBe(true);
    const saved = await readBookSource(Buffer.from(writeBookJson(source.book, source.lines)), "book.json", { products: PRODUCTS });
    expect(isReadFromWorkbook(saved.book)).toBe(false);
  }, 60_000);
});

describe("a company's accounts, return and trial balance", () => {
  const book = bookOf("ltd");
  const inYear = [line("sales", "2025-05-01", "sales-product-a", 10000)];
  const lines = [...inYear, line("sales", "2024-08-01", "sales-product-a", 300), line("sales", "2026-04-20", "sales-product-a", 700)];
  let results;
  beforeAll(async () => {
    results = await figuresOf(book, lines, "ltd");
  });

  it("puts only the year's sale in the accounts for both kinds of company", () => {
    const { frs105, frs102 } = accountsFacts(results);
    expect(frs102.turnover.value).toBe(10000);
    expect(frs105.currentAssets.value).toBe(10000);
    expect(frs105.capitalAndReserves.value).toBe(8100);
  });

  it("charges Corporation Tax on the year's sale alone", () => {
    expect(results.CT600.box145 ?? Object.values(results.CT600).includes(10000)).toBeTruthy();
    expect(Object.values(results.CT600)).not.toContain(11000);
    expect(Object.values(results.CT600)).toContain(1900);
  });

  it("leaves the lines out of the year's trial balance, and gives each its reason", async () => {
    const year = trialBalance(book, lines);
    expect(year.accounts).toEqual(trialBalance(book, inYear).accounts);
    expect(year.apart.map(({ postingDate, reason }) => [postingDate, reason])).toEqual([
      ["2024-08-01", "Dated outside the book's year"],
      ["2026-04-20", "Dated outside the book's year"],
    ]);
    const taxData = await loadTaxDataForBook(book);
    expect(trialBalanceReport(book, lines, taxData).accounts).toEqual(trialBalanceReport(book, inYear, taxData).accounts);
  });

  it("keeps an opening balance whatever its date", () => {
    const opening = ["D", "C"].map((debitCreditCode) =>
      line("journal", "2025-03-31", debitCreditCode === "D" ? "current-account" : "share-capital", 100, {
        debitCreditCode,
        documentType: "journal",
        documentReference: "OB-001",
      }),
    );
    expect(linesOutsideYear(book, opening).leftOut).toEqual([]);
    const journal = opening.map((one) => ({ ...one, documentReference: "JNL-1" }));
    expect(linesOutsideYear(book, journal).leftOut).toHaveLength(2);
  });
});

describe("a VAT return", () => {
  const VAT = { taxCode: "S", taxRate: 0.2 };
  const book = bookOf("ltd", { vatRegistered: true });
  const march = line("sales", "2026-03-10", "sales-product-a", 1200, VAT);
  const april = line("sales", "2026-04-20", "sales-product-a", 600, VAT);

  it("leaves out a line after the year that names no VAT period, and names it", async () => {
    const answer = await deriveVatReturn(book, [march, april], { periodEnd: "2026-04-30" });
    expect([answer.boxes.box1, answer.boxes.box6]).toEqual([200, 1000]);
    expect(answer.leftOut.map(({ date, amount }) => [date, amount])).toEqual([["2026-04-20", 600]]);
    expect(answer.warnings).toBeUndefined();
  });

  it("counts a line that names its VAT period end", async () => {
    const straddling = { ...april, "diya-gl:vatPeriodEnd": "2026-04-30" };
    const answer = await deriveVatReturn(book, [march, straddling], { periodEnd: "2026-04-30" });
    expect([answer.boxes.box1, answer.boxes.box6]).toEqual([300, 1500]);
    expect(answer.leftOut).toEqual([]);
    expect(linesOutsideYear(book, [march, straddling]).leftOut).toEqual([]);
  });

  it("counts a line dated after the year whose tax point is in it", async () => {
    const answer = await deriveVatReturn(book, [march, { ...april, taxPointDate: "2026-03-28" }], { periodEnd: "2026-03-31" });
    expect([answer.boxes.box1, answer.boxes.box6]).toEqual([300, 1500]);
    expect(answer.leftOut).toEqual([]);
  });

  it("answers a workbook's own quarter with the line on its month tab, and warns of it", async () => {
    const answer = await deriveVatReturn(asReadFromWorkbook(book), [march, april], { periodEnd: "2025-06-30" });
    expect([answer.boxes.box1, answer.boxes.box6]).toEqual([100, 500]);
    expect(answer.boxes).toEqual(answer.workbookBoxes);
    expect(answer.warnings.map(({ date, amount }) => [date, amount])).toEqual([["2026-04-20", 600]]);
  });
});

describe("a workbook written from a book with a line outside its year", () => {
  it("does not hold the line, and the answer names it", async () => {
    const book = bookOf("bst");
    const lines = [line("sales", "2025-05-01", "sales-product-a", 10000), line("sales", "2024-08-01", "sales-product-a", 300)];
    const { workbook, filename, leftOut } = await saveWorkbook(book, lines);
    expect(leftOut.map(({ date, amount }) => [date, amount])).toEqual([["2024-08-01", 300]]);
    const read = await readBookSource(workbook, filename, { products: PRODUCTS });
    expect(read.lines.map(({ postingDate, amount }) => [postingDate, amount])).toEqual([["2025-05-01", 10000]]);
    expect(await saveWorkbook(book, lines.slice(0, 1))).not.toHaveProperty("leftOut");
  });
});

describe("a workbook whose tab holds a line of another year", () => {
  it("reads back at the workbook's own turnover, with the line as a warning", async () => {
    const book = bookOf("bst");
    const lines = [
      line("sales", "2025-05-01", "sales-product-a", 9000),
      line("sales", "2025-06-02", "sales-product-a", 1000),
      line("sales", "2025-08-01", "sales-product-a", 300),
    ];
    const { workbook, filename } = await saveWorkbook(book, lines);
    const zip = await JSZip.loadAsync(workbook);
    const serial = (iso) => String(Date.parse(iso) / 86400000 + 25569);
    for (const name of Object.keys(zip.files).filter((one) => one.startsWith("xl/worksheets/sheet"))) {
      const xml = await zip.file(name).async("string");
      zip.file(name, xml.replaceAll(`<v>${serial("2025-08-01")}</v>`, `<v>${serial("2024-08-01")}</v>`));
    }
    const read = await readBookSource(await zip.generateAsync({ type: "nodebuffer" }), filename, { products: PRODUCTS });
    expect(linesOutsideYear(read.book, read.lines).warnings.map(({ date, amount }) => [date, amount])).toEqual([["2024-08-01", 300]]);
    expect((await figuresOf(read.book, read.lines, "bst"))["Profit & Loss Acc"].C4).toBe(10300);
  });
});
