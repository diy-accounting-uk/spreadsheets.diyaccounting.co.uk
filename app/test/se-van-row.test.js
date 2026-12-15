// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// A van brought forward sits on the Schedule's Vans & Lorries rows (B49),
// and the car rows stay empty.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import JSZip from "jszip";

import { TOOLS, createSession, loadIntoSession } from "../lib/mcp/diya-gl-tools.js";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { buildSheetMap, loadSharedStrings, readCellValue } from "../lib/xlsx-parts.js";
import { existingAssetBlock } from "../products/se/layout.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

describe("a van brought forward on the Self Employed Schedule", () => {
  it("l4: the used delivery van is on the Vans & Lorries row, not a Cars row", async () => {
    const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "cheese-shop", "l4"));
    const session = createSession();
    loadIntoSession(session, book, lines);
    const saved = await TOOLS.save_workbook.handler(session, { format: "zip" });
    const outer = await JSZip.loadAsync(Buffer.from(saved.base64, "base64"));
    const fixedAssetsName = Object.keys(outer.files).find((name) => /Fixed/i.test(name) && name.endsWith(".xlsx"));
    const zip = await JSZip.loadAsync(await outer.file(fixedAssetsName).async("nodebuffer"));
    const sharedStrings = await loadSharedStrings(zip);
    const xml = await zip.file((await buildSheetMap(zip)).get("Schedule")).async("string");
    const read = (cell) => readCellValue(xml, cell, sharedStrings);

    expect(read("B49")).toBe("Motor Vehicles - Vans & Lorries");
    expect(read("C50")).toBe("Used delivery van");
    expect(read("E50")).toBe(7500);
    expect(read("F50")).toBe(5625);
    for (const row of [38, 39, 40, 41, 42, 44, 45, 46, 47, 48]) expect(read(`C${row}`) ?? null).toBeNull();
  }, 120000);

  it.each([
    [{ category: "motor", van: true }, "van"],
    [{ category: "motor", van: true, private_use: 0.2 }, "motor"],
    [{ category: "motor", car: true }, "motor"],
    [{ category: "plant", van: true }, "plant"],
  ])("existingAssetBlock(%o) is %s", (asset, block) => {
    expect(existingAssetBlock(asset)).toBe(block);
  });
});
