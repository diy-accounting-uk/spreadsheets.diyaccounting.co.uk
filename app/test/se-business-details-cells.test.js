// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// The Self Employed Business Details boxes a written workbook fills: the
// business name, the first line of the address and the postcode land in the
// SA103F front-page boxes the return sheets read, and extract_book reads the
// address and postcode back from the same cells.

import { describe, it, expect } from "vitest";
import { mkdtempSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join, resolve, dirname } from "path";
import { fileURLToPath } from "url";
import JSZip from "jszip";

import { TOOLS, createSession, loadIntoSession } from "../lib/mcp/diya-gl-tools.js";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { buildSheetMap, loadSharedStrings, readCellValue } from "../lib/xlsx-parts.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

describe("the Self Employed Business Details boxes of the written l2 workbook", () => {
  it("the business name in box 1, the address in box 3, the postcode in box 4, and the labels as printed", async () => {
    const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "cheese-shop", "l2"));
    const session = createSession();
    loadIntoSession(session, book, lines);
    const saved = await TOOLS.save_workbook.handler(session, { format: "zip" });
    const outer = await JSZip.loadAsync(Buffer.from(saved.base64, "base64"));
    const hubName = Object.keys(outer.files).find((name) => name.endsWith("Financialaccounts.xlsx"));
    const zip = await JSZip.loadAsync(await outer.file(hubName).async("nodebuffer"));
    const sharedStrings = await loadSharedStrings(zip);
    const xml = await zip.file((await buildSheetMap(zip)).get("Business Details")).async("string");
    const read = (cell) => readCellValue(xml, cell, sharedStrings);
    const entity = book.entityInformation;

    expect(read("C11")).toBe("Business name - unless it is in your own name");
    expect(read("C12")).toBe(entity.organizationIdentifier);
    expect(read("C17")).toBe(entity.organizationDescription);
    expect(read("C23")).toBe("First line of your business address - unless you work");
    expect(read("C25")).toBe(entity.organizationAddressLine);
    expect(read("C29")).toBe("Postcode of your business");
    expect(read("C30")).toBe(entity.organizationPostcode);
    expect(read("F30") ?? "").toBe("");

    const zipPath = join(mkdtempSync(join(tmpdir(), "se-business-details-")), "cheese-shop-l2.zip");
    writeFileSync(zipPath, Buffer.from(saved.base64, "base64"));
    const extractSession = createSession();
    await TOOLS.extract_book.handler(extractSession, { path: zipPath });
    const extracted = extractSession.book.entityInformation;
    expect(extracted.organizationAddressLine).toBe(entity.organizationAddressLine);
    expect(extracted.organizationPostcode).toBe(entity.organizationPostcode);
  }, 180000);
});
