// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// The Payslips Employee blocks of a written Company workbook: each
// employee's National Insurance number beside the name, and the pay
// frequency the book states.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import JSZip from "jszip";

import { TOOLS, createSession, loadIntoSession } from "../lib/mcp/diya-gl-tools.js";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { buildSheetMap, loadSharedStrings, readCellValue } from "../lib/xlsx-parts.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const EMPLOYEE_BASE_ROWS = [13, 39, 65];
const NINO_FORMAT = /^[A-CEGHJ-PR-TW-Z][A-CEGHJ-NPR-TW-Z]\d{6}[A-D]$/;

describe("the Payslips Employee blocks of the written l7 workbook", () => {
  it("each employee's NI number in M, beside the name, and monthly pay as M in D", async () => {
    const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "cheese-shop", "l7"));
    const session = createSession();
    loadIntoSession(session, book, lines);
    const saved = await TOOLS.save_workbook.handler(session, { format: "zip" });
    const outer = await JSZip.loadAsync(Buffer.from(saved.base64, "base64"));
    const payslipsName = Object.keys(outer.files).find((name) => name.endsWith("Payslips.xlsx"));
    const zip = await JSZip.loadAsync(await outer.file(payslipsName).async("nodebuffer"));
    const sharedStrings = await loadSharedStrings(zip);
    const xml = await zip.file((await buildSheetMap(zip)).get("Employee")).async("string");
    const read = (cell) => readCellValue(xml, cell, sharedStrings);

    expect(book.employees.map((employee) => employee.name)).toEqual(["Rosa Curdwell", "Owen Garsdale", "Megan Lowther"]);
    book.employees.forEach((employee, index) => {
      const base = EMPLOYEE_BASE_ROWS[index];
      expect(employee.nationalInsuranceNumber).toMatch(NINO_FORMAT);
      expect(read(`D${base + 2}`)).toBe(employee.name.split(" ").at(-1));
      expect(read(`M${base + 2}`)).toBe(employee.nationalInsuranceNumber);
      expect(employee.payFrequency).toBe("monthly");
      expect(read(`D${base + 15}`)).toBe("M");
    });
  }, 120000);
});
