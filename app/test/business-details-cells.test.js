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
});
