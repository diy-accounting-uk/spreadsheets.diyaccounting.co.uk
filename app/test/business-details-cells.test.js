// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// The Business Details boxes a written workbook fills: save_workbook writes
// the description, the postcode and the UTR into the boxes the tax return
// reads, and leaves every label of the sheet as the template prints it.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import JSZip from "jszip";

import { TOOLS, createSession, loadIntoSession } from "../lib/mcp/diya-gl-tools.js";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { saveWorkbook, saveWorkbookFiles } from "../lib/product-workbook.js";
import { applyCellWrites } from "../lib/spreadsheet-runner.js";
import { workbookSetFromWorkbook } from "../lib/workbook-set.js";
import { extractBook } from "../lib/xlsx-exporter.js";
import { CELL_MAP } from "../products/bst.js";
import { buildSheetMap, loadSharedStrings, readCellValue } from "../lib/xlsx-parts.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

async function writtenSheet(step, sheetName) {
  const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "cheese-shop", step));
  const session = createSession();
  loadIntoSession(session, book, lines);
  const saved = await TOOLS.save_workbook.handler(session, { format: "xlsx" });
  const zip = await JSZip.loadAsync(Buffer.from(saved.base64, "base64"));
  const sharedStrings = await loadSharedStrings(zip);
  const xml = await zip.file((await buildSheetMap(zip)).get(sheetName)).async("string");
  return { book, read: (cell) => readCellValue(xml, cell, sharedStrings) };
}

describe("the Business Details boxes of a written workbook", () => {
  it.each([
    ["l1", "Basic Sole Trader"],
    ["l8", "Taxi Driver"],
  ])(
    "%s (%s): the description in box 1, the postcode in box 2, the UTR beside the name, and the labels as printed",
    async (step) => {
      const { book, read } = await writtenSheet(step, "Business Details");
      const entity = book.entityInformation;
      expect(read("C5")).toBe(entity.organizationIdentifier);
      expect(read("C7")).toBe("Description of business");
      expect(read("C8")).toBe(entity.organizationDescription);
      expect(read("C10") ?? "").not.toBe(entity.organizationAddressLine);
      expect(read("C12") ?? "").not.toBe(entity.organizationPostcode);
      expect(read("C15")).toBe("Postcode of your business");
      expect(read("C17")).toBe(entity.organizationPostcode);
      expect(read("N3")).toBe("Your unique taxpayer reference (UTR)");
      expect(read("O5")).toBe(entity.taxRegistrationNumber);
    },
    120000,
  );

  it("l3 (Self Employed): the description, the address, the postcode and the UTR on the boxes the return reads", async () => {
    const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "cheese-shop", "l3"));
    const { files } = await saveWorkbookFiles(book, lines);
    const zip = await JSZip.loadAsync(files.find(({ name }) => name === "Financialaccounts.xlsx").bytes);
    const sheets = await buildSheetMap(zip);
    const sharedStrings = await loadSharedStrings(zip);
    const readFrom = async (sheetName) => {
      const xml = await zip.file(sheets.get(sheetName)).async("string");
      return (cell) => readCellValue(xml, cell, sharedStrings);
    };
    const read = await readFrom("Business Details");
    const entity = book.entityInformation;
    expect(read("C17")).toBe(entity.organizationDescription);
    expect(read("C30")).toBe(entity.organizationPostcode);
    expect(read("N3")).toBe("Your unique taxpayer reference (UTR)");
    expect(read("O5")).toBe(entity.taxRegistrationNumber);
    expect((await readFrom("SE Short"))("O8")).toBe(entity.taxRegistrationNumber);
  }, 120000);

  it("a reference split over both boxes is not read back as one", async () => {
    const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "cheese-shop", "l1"));
    const { workbook } = await saveWorkbook(book, lines);
    const readBack = async (writes) => {
      const bytes = await applyCellWrites(workbook, { "Business Details": writes });
      const set = await workbookSetFromWorkbook("book.xlsx", bytes);
      return (await extractBook(set, "bst", lines, CELL_MAP)).entityInformation.taxRegistrationNumber;
    };
    expect(await readBack({})).toBe(book.entityInformation.taxRegistrationNumber);
    expect(await readBack({ O5: "12345", R5: "67890" })).toBeUndefined();
  }, 120000);
});
