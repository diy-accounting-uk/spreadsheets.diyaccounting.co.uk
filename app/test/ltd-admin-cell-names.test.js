// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import JSZip from "jszip";
import {
  ADMIN_NAMES_TEMPLATE,
  ADMIN_NAME_SOURCES,
  ADMIN_CELLS_WITHOUT_LABEL,
  adminCellNamesModule,
  readAdminCellNames,
} from "../lib/ltd-admin-cell-names.js";
import { buildSheetMap } from "../lib/spreadsheet-runner.js";
import { ADMIN_CELL_NAMES } from "../products/ltd/admin-cell-names.js";
import { RATE_CELLS, COUNT_CELLS } from "../products/ltd/report.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const TEMPLATE_BYTES = readFileSync(resolve(ROOT, ADMIN_NAMES_TEMPLATE));

async function withoutAdminCell(bytes, cell) {
  const zip = await JSZip.loadAsync(bytes);
  const sheetPath = (await buildSheetMap(zip)).get("Admin");
  const xml = await zip.file(sheetPath).async("string");
  const cellXml = new RegExp(`<c r="${cell}"[^>]*?(/>|>[\\s\\S]*?</c>)`);
  if (!cellXml.test(xml)) throw new Error(`Admin!${cell} is not in the template`);
  zip.file(sheetPath, xml.replace(cellXml, ""));
  return zip.generateAsync({ type: "nodebuffer" });
}

describe("Company Admin cell names", () => {
  it("the committed module is what the template's label cells build", async () => {
    const names = await readAdminCellNames(TEMPLATE_BYTES);
    const committed = readFileSync(resolve(ROOT, "app", "products", "ltd", "admin-cell-names.js"), "utf8");
    expect(committed).toBe(adminCellNamesModule(names));
  });

  it("names each corporation tax cell from its row label and its column heading", () => {
    expect(ADMIN_CELL_NAMES.P6).toEqual({ name: "Corporation Tax small profits rate", from: ["I6", "P5"], yearCell: "K6" });
    expect(ADMIN_CELL_NAMES.R7.name).toBe("Corporation Tax main rate");
    expect(ADMIN_CELL_NAMES.U6.name).toBe("Corporation Tax relief upper limit");
    expect(ADMIN_CELL_NAMES.G16.name).toBe("Plant & Machinery");
    expect(ADMIN_CELL_NAMES.O16.name).toBe("Higher rate allowance up to (p per mile)");
    expect(ADMIN_CELL_NAMES.M19.name).toBe("Standard Vat Rate");
  });

  it("names every Admin rate and count cell the view shows, except the cells the sheet leaves unlabelled", () => {
    const shown = [...RATE_CELLS.Admin, ...COUNT_CELLS.Admin].filter(
      (cell) => !["M21", "K6", "K7"].includes(cell) && !ADMIN_CELLS_WITHOUT_LABEL.includes(cell),
    );
    expect(shown.filter((cell) => !ADMIN_NAME_SOURCES[cell])).toEqual([]);
    expect(Object.keys(ADMIN_CELL_NAMES).sort()).toEqual(Object.keys(ADMIN_NAME_SOURCES).sort());
  });

  it("refuses a workbook whose label cell is empty", async () => {
    await expect(readAdminCellNames(await withoutAdminCell(TEMPLATE_BYTES, "R5"))).rejects.toThrow("Admin!R5 holds no label for Admin!R6");
  });
});
