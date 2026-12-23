// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// What a person sees on the templates' sheets: headings that name what the
// column takes, notes that stay closed until opened, columns wide enough for
// their figures, and a check row that shows nil as 0.00. A pinned or freshly
// recalculated workbook also holds no name Excel refuses to open it for.

import { describe, it, expect } from "vitest";
import JSZip from "jszip";
import { mkdtempSync, readFileSync, rmSync } from "fs";
import { dirname, join, resolve } from "path";
import { tmpdir } from "os";
import { fileURLToPath } from "url";

import { buildSheetMap, loadSharedStrings, readCellValue } from "../lib/xlsx-parts.js";
import { hasLibreOffice, runSpreadsheet } from "../lib/spreadsheet-runner.js";
import { workbookProblems } from "../lib/workbook-integrity.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const TEMPLATES = join(ROOT, "app", "templates");
const describeCalc = hasLibreOffice() ? describe : describe.skip;

async function openSheet(file, sheetName) {
  const zip = await JSZip.loadAsync(readFileSync(join(TEMPLATES, file)));
  const xml = await zip.file((await buildSheetMap(zip)).get(sheetName)).async("string");
  const sharedStrings = await loadSharedStrings(zip);
  return {
    zip,
    xml,
    text: (ref) => readCellValue(xml, ref, sharedStrings),
    cell: (ref) => xml.match(new RegExp(`<c r="${ref}"[^>]*?(?:/>|>[\\s\\S]*?</c>)`))[0],
  };
}

function columnWidth(xml, number) {
  const columns = [...xml.matchAll(/<col [^>]*>/g)].map(([tag]) => ({
    min: Number(tag.match(/min="(\d+)"/)[1]),
    max: Number(tag.match(/max="(\d+)"/)[1]),
    width: Number(tag.match(/width="([\d.]+)"/)[1]),
  }));
  return columns.find(({ min, max }) => min <= number && number <= max).width;
}

describe("the Company templates", () => {
  it("head the Sales code column with income codes on every month", async () => {
    for (const month of ["Apr", "Oct", "Mar"]) {
      expect((await openSheet("ltd/Sales.xlsx", month)).text("E2").trim()).toBe("Enter Income Code Letter");
    }
  });

  it("name the CT600 sheet's layout as the 2008 paper form's, and point to today's box numbers", async () => {
    const ct600 = await openSheet("ltd/Financialaccounts.xlsx", "CT600");
    expect(ct600.text("X4")).toBe("Figures for the Company Tax Return");
    expect(ct600.text("X6")).toBe("Laid out as the 2008 paper form CT600 (Short)");
    expect(ct600.text("X7")).toBe("The user guide gives the box numbers of today's form");
  });

  it("round the trial balance's check row to the penny, so a floating point remainder shows as 0.00", async () => {
    const { xml } = await openSheet("ltd/Financialaccounts.xlsx", "TrialBalance");
    const row = xml.match(/<row r="91"[\s\S]*?<\/row>/)[0];
    const formulas = [...row.matchAll(/<f[^>]*>([^<]+)<\/f>/g)].map((match) => match[1]);
    expect(formulas).toHaveLength(27);
    for (const formula of formulas) expect(formula).toMatch(/^ROUND\(SUM\([A-Z]+4:[A-Z]+90\),2\)$/);
  });
});

describe("the Basic Sole Trader template", () => {
  it("prints the tax year's last day beside the date a business ceased before", async () => {
    const seShort = await openSheet("bst/bst-excel.xlsx", "SE Short");
    expect(seShort.text("N23")).toBe("If your business ceased before");
    expect(seShort.cell("S23")).toContain("<f>Admin!B17</f>");
    expect(seShort.cell("S17")).toContain("<f>Admin!B4</f>");
  });
});

describe("the pinned Company workbooks", () => {
  it.each(["Financialaccounts.xlsx", "Fixedassets.xlsx"])("%s holds no defined name without a formula", async (file) => {
    const zip = await JSZip.loadAsync(readFileSync(join(ROOT, "examples", "ltd-latest", file)));
    expect(await workbookProblems(zip, { rules: ["definedNames"] })).toEqual([]);
  });
});

describeCalc("a workbook with SUMIFS, saved after a recalculation", () => {
  it("holds no defined name without a formula", async () => {
    const dir = mkdtempSync(join(tmpdir(), "recalculated-names-"));
    try {
      const saved = join(dir, "Fixedassets.xlsx");
      const template = readFileSync(join(TEMPLATES, "ltd", "Fixedassets.xlsx"));
      await runSpreadsheet(template, {}, { HPfinance: ["M2"] }, { saveRecalculatedTo: saved });
      const zip = await JSZip.loadAsync(readFileSync(saved));
      expect(await zip.file("xl/workbook.xml").async("string")).toContain("<definedName");
      expect(await workbookProblems(zip, { rules: ["definedNames"] })).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 300000);
});
