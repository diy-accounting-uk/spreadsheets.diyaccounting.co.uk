// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// A Basic Sole Trader book kept on the Taxi Driver chart comes back from its
// workbook on that chart, whichever of its accounts the year's lines are on.

import { describe, expect, it } from "vitest";
import JSZip from "jszip";

import { chartOfBook, longCodeOf, ACCOUNT_CODES } from "../lib/account-codes.js";
import { readBookSource } from "../lib/diya-gl-interchange.js";
import { buildNewBook } from "../lib/diya-gl-new-book.js";
import { createSession, TOOLS } from "../lib/mcp/diya-gl-tools.js";
import { saveWorkbook } from "../lib/product-workbook.js";
import { ACCOUNT_ID_COLUMN } from "../lib/xlsx-exporter.js";

const request = { businessName: "Swift Row Driving", yearEnd: "2026-04-05" };
const bstBook = buildNewBook({ ...request, product: "bst" });
const taxiChartBook = { ...bstBook, accounts: buildNewBook({ ...request, product: "taxi" }).accounts };

const lineOn = (sourceJournalID, accountMainID, index) => ({
  entryNumber: `${sourceJournalID === "sales" ? "S" : "P"}-${index}`,
  sourceJournalID,
  postingDate: "2025-06-01",
  accountMainID,
  amount: 100 + index + 0.37,
  documentType: "invoice",
  detailComment: "Someone",
  taxCode: "NA",
});
const linesOn = ({ sales = [], purchases = [] }) => [
  ...sales.map((account, index) => lineOn("sales", account, index)),
  ...purchases.map((account, index) => lineOn("purchases", account, index)),
];
const placesOf = (lines) => lines.map((line) => [line.sourceJournalID, line.accountMainID, line.amount]).sort();

async function netProfitOf({ book, lines }) {
  const { report } = await TOOLS.report.handler(createSession(), { book, lines });
  return report.values.find(({ key }) => /profit-loss-account\/net-profit/.test(key)).value;
}
const read = (bytes) => readBookSource(bytes, "book.xlsx");

// The workbook as an engine before long codes wrote it: each row's account as accountOf gives it, a repair under its
// own letter, and no custom property.
async function rewritten(bytes, accountOf) {
  const zip = await JSZip.loadAsync(bytes);
  zip.remove("docProps/custom.xml");
  const account = new RegExp(`(<c r="${ACCOUNT_ID_COLUMN}\\d+"[^>]*><is><t>)([^<]+)(</t></is></c>)`);
  const letter = /(<c r="E\d+"[^>]*><is><t>)[^<]+(<\/t><\/is><\/c>)/;
  const olderRow = (row) => {
    const longCode = row.match(account)?.[2];
    if (!longCode) return row;
    const lettered = longCode === "repairs-and-maintenance" ? row.replace(letter, "$1r$2") : row;
    return lettered.replace(account, (whole, open, id, close) => open + accountOf(id) + close);
  };
  for (const name of Object.keys(zip.files).filter((file) => /worksheets\/sheet\d+\.xml$/.test(file))) {
    const xml = await zip.file(name).async("string");
    zip.file(name, xml.replace(/<row .*?<\/row>/gs, olderRow));
  }
  return zip.generateAsync({ type: "uint8array" });
}
const numberOnTaxiChart = (longCode) => ACCOUNT_CODES.taxi.find((entry) => entry.longCode === longCode).account;

const codesOf = (chart) => new Set(ACCOUNT_CODES[chart].map(({ longCode }) => longCode));
const [onBst, onTaxi] = [codesOf("bst"), codesOf("taxi")];
const purchaseAccounts = Object.keys(taxiChartBook.accounts.purchases);
const shared = purchaseAccounts.filter((account) => onBst.has(account) && onTaxi.has(account));

describe("a Basic Sole Trader book on the taxi chart, saved as a workbook and opened", () => {
  it.each([
    ["one line on each account", { sales: Object.keys(taxiChartBook.accounts.sales), purchases: purchaseAccounts }],
    ["lines on the accounts that both charts have, alone", { purchases: shared }],
    ["a line on one account that both charts have", { purchases: ["legal-and-professional"] }],
  ])("keeps its chart, its lines and its net profit with %s", async (_, accounts) => {
    const lines = linesOn(accounts);
    expect(chartOfBook(taxiChartBook)).toBe("taxi");
    const { workbook } = await saveWorkbook(taxiChartBook, lines);
    const back = await read(workbook);
    expect(chartOfBook(back.book)).toBe("taxi");
    expect(placesOf(back.lines)).toEqual(placesOf(lines));
    expect(await netProfitOf(back)).toBe(await netProfitOf({ book: taxiChartBook, lines }));
  });

  it("puts a row typed with no account on an account of its chart", async () => {
    const lines = linesOn({ sales: ["fares"], purchases: ["fuel", "premises-costs", "interest-payable"] });
    const { workbook } = await saveWorkbook(taxiChartBook, lines);
    const zip = await JSZip.loadAsync(workbook);
    const custom = await zip.file("docProps/custom.xml").async("string");
    for (const name of Object.keys(zip.files).filter((file) => /worksheets\/sheet\d+\.xml$/.test(file))) {
      const xml = await zip.file(name).async("string");
      zip.file(name, xml.replace(new RegExp(`<c r="${ACCOUNT_ID_COLUMN}\\d+"[^>]*><is>.*?</is></c>`, "g"), ""));
    }
    expect(custom).toContain('name="diya-gl:chart"');
    const back = await read(await zip.generateAsync({ type: "uint8array" }));
    expect(placesOf(back.lines)).toEqual(placesOf(lines));
  });

  it("puts a cost typed with a letter that its chart has no account for in the other expenses", async () => {
    const { workbook } = await saveWorkbook(taxiChartBook, linesOn({ purchases: ["repairs-and-maintenance", "legal-and-professional"] }));
    const zip = await JSZip.loadAsync(workbook);
    for (const name of Object.keys(zip.files).filter((file) => /worksheets\/sheet\d+\.xml$/.test(file))) {
      const xml = await zip.file(name).async("string");
      const typed = (row) =>
        row.includes(">legal-and-professional<")
          ? row.replace(/(<c r="E\d+"[^>]*><is><t>)[^<]+/, "$1s").replace(new RegExp(`<c r="${ACCOUNT_ID_COLUMN}\\d+".*?</c>`), "")
          : row;
      zip.file(name, xml.replace(/<row .*?<\/row>/gs, typed));
    }
    const back = await read(await zip.generateAsync({ type: "uint8array" }));
    expect(back.lines.map(({ accountMainID }) => accountMainID)).toEqual(["repairs-and-maintenance", "other-expenses"]);
    expect(chartOfBook(back.book)).toBe("taxi");
  });

  it("takes the first fare when it held costs alone", async () => {
    const { workbook } = await saveWorkbook(taxiChartBook, linesOn({ purchases: ["legal-and-professional"] }));
    expect(Object.keys((await read(workbook)).book.accounts.sales)).toContain("fares");
  });
});

describe("a workbook that names each account by its number and names no chart", () => {
  it("is on the taxi chart when the expense letters are that chart's", async () => {
    const lines = linesOn({ sales: ["fares"], purchases: shared.filter((account) => longCodeOf("bst", numberOnTaxiChart(account))) });
    expect(lines.length).toBeGreaterThan(5);
    const { workbook } = await saveWorkbook(taxiChartBook, lines);
    const back = await read(await rewritten(workbook, numberOnTaxiChart));
    expect(placesOf(back.lines)).toEqual(placesOf(lines));
    expect(chartOfBook(back.book)).toBe("taxi");
    expect(await netProfitOf(back)).toBe(await netProfitOf({ book: taxiChartBook, lines }));
  });

  it("is on the Basic Sole Trader chart when the letters are that chart's", async () => {
    const accounts = ACCOUNT_CODES.bst.filter(({ longCode }) => bstBook.accounts.purchases[longCode]);
    const lines = linesOn({ sales: ["sales-product-a"], purchases: accounts.map(({ longCode }) => longCode) });
    const { workbook } = await saveWorkbook(bstBook, lines);
    const numberOf = (code) => ACCOUNT_CODES.bst.find(({ longCode }) => longCode === code).account;
    const back = await read(await rewritten(workbook, numberOf));
    expect(placesOf(back.lines)).toEqual(placesOf(lines));
  });
});

describe("a workbook of a book on its product's own chart", () => {
  it("names no chart", async () => {
    const { workbook } = await saveWorkbook(bstBook, linesOn({ sales: ["sales-product-a"], purchases: ["premises-costs"] }));
    const custom = (await JSZip.loadAsync(workbook)).file("docProps/custom.xml");
    expect(custom ? await custom.async("string") : "").not.toContain("diya-gl:chart");
  });
});
