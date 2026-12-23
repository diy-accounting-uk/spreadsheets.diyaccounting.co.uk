// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// The opening and closing ledgers of a written Company package: save_workbook
// writes each debtor and creditor with its date in A and its amount including
// VAT in F, the column C1 is checked against, and leaves the VAT and the net
// amount to the sheet's own formulas in G and H.

import { describe, it, expect, beforeAll } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import JSZip from "jszip";

import { TOOLS, createSession, loadIntoSession } from "../lib/mcp/diya-gl-tools.js";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { buildSheetMap, loadSharedStrings, readCellValue } from "../lib/xlsx-parts.js";
import { toExcelSerial } from "../lib/spreadsheet-runner.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

describe("the ledgers of a written Company package", () => {
  let book;
  let workbooks;

  beforeAll(async () => {
    ({ book } = loadDiyaGlData(resolve(ROOT, "examples", "cheese-shop", "l5")));
    const { lines } = loadDiyaGlData(resolve(ROOT, "examples", "cheese-shop", "l5"));
    const session = createSession();
    loadIntoSession(session, book, lines);
    const saved = await TOOLS.save_workbook.handler(session, { format: "zip" });
    const zip = await JSZip.loadAsync(Buffer.from(saved.base64, "base64"));
    workbooks = new Map();
    for (const name of Object.keys(zip.files)) {
      const file = name.split("/").pop();
      if (file === "Sales.xlsx" || file === "Purchases.xlsx")
        workbooks.set(file, await JSZip.loadAsync(await zip.file(name).async("uint8array")));
    }
  }, 180000);

  async function sheet(file, sheetName) {
    const zip = workbooks.get(file);
    const sharedStrings = await loadSharedStrings(zip);
    const xml = await zip.file((await buildSheetMap(zip)).get(sheetName)).async("string");
    return (cell) => readCellValue(xml, cell, sharedStrings);
  }

  it.each([
    ["Sales.xlsx", "OpeningDebtors", "debtors", "opening", [2026, 3, 31]],
    ["Sales.xlsx", "ClosingDebtors", "debtors", "closing", [2027, 3, 31]],
    ["Purchases.xlsx", "OpeningCreditors", "creditors", "opening", [2026, 3, 31]],
    ["Purchases.xlsx", "ClosingCreditors", "creditors", "closing", [2027, 3, 31]],
  ])(
    "%s %s: the date in A, the counterparty in B, the amount including VAT in F, and H left to its formula",
    async (file, sheetName, ledger, timing, date) => {
      const entry = book[ledger].find((one) => one.timing === timing);
      const read = await sheet(file, sheetName);
      expect(Number(read("A5"))).toBe(toExcelSerial(...date));
      expect(read("B5")).toBe(entry.counterparty);
      expect(read("C5")).toBe(entry.invoice);
      expect(Number(read("F5"))).toBe(entry.amount);
      expect(read("H5")).not.toBe(String(entry.amount));
    },
  );

  it.each([
    ["Sales.xlsx", "OpeningDebtors", "debtors"],
    ["Purchases.xlsx", "OpeningCreditors", "creditors"],
  ])(
    "%s %s: an invoice the bank settles in the year states the amount in K, so no days outstanding count",
    async (file, sheetName, ledger) => {
      const entry = book[ledger].find((one) => one.timing === "opening");
      expect(Number((await sheet(file, sheetName))("K5"))).toBe(entry.amount);
    },
  );

  it.each([
    ["Sales.xlsx", "ClosingDebtors"],
    ["Purchases.xlsx", "ClosingCreditors"],
  ])("%s %s: an invoice unpaid at the year end leaves K empty", async (file, sheetName) => {
    expect((await sheet(file, sheetName))("K5")).toBeNull();
  });
});
