// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// workbook-screenshots-vat.test.js — the VAT shots of build-workbook-screenshots.js: one per VAT
// quarter tab, each box mapped to the cell the template labels with that box's number, and each
// caption naming the quarter end its tab's G5 holds.

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import JSZip from "jszip";
import { buildSheetMap, loadSharedStrings, readCellValue } from "../lib/xlsx-parts.js";
import { WORKBOOK_SHOTS, vatCaption, vatPeriodEnd, vatShotName } from "../bin/build-workbook-screenshots.js";

const TEMPLATES = resolve(dirname(fileURLToPath(import.meta.url)), "..", "templates");
const VAT_SHOTS = [
  ["vat-se", "se/Vat.xlsx", 7],
  ["vat-ltd", "ltd/Vatreturns.xlsx", 9],
];

describe("the VAT shots", () => {
  for (const [product, template, boxCount] of VAT_SHOTS) {
    it(`${product} takes one shot of each VAT quarter tab`, () => {
      expect(WORKBOOK_SHOTS[product].sheets).toEqual(["VATQtr1", "VATQtr2", "VATQtr3", "VATQtr4", "VATQtr5"]);
    });

    it(`${product} maps each box to the cell beside its number in ${template}`, async () => {
      const zip = await JSZip.loadAsync(readFileSync(resolve(TEMPLATES, template)));
      const sheet = await zip.file((await buildSheetMap(zip)).get("VATQtr1")).async("string");
      const sharedStrings = await loadSharedStrings(zip);
      const boxes = WORKBOOK_SHOTS[product].boxes;
      expect(Object.keys(boxes)).toHaveLength(boxCount);
      for (const [box, cell] of Object.entries(boxes)) {
        const row = cell.slice(1);
        const number = String(readCellValue(sheet, `F${row}`, sharedStrings));
        expect(number.replace(/^box/, ""), `box ${box} at ${cell}`).toBe(box);
      }
    });

    it(`${product} prints every box: each VAT quarter tab's print area holds every box cell`, async () => {
      const zip = await JSZip.loadAsync(readFileSync(resolve(TEMPLATES, template)));
      const workbookXml = await zip.file("xl/workbook.xml").async("string");
      const sheetNames = [...workbookXml.matchAll(/<sheet\b[^>]*name="([^"]+)"/g)].map((match) => match[1]);
      for (const sheetName of WORKBOOK_SHOTS[product].sheets) {
        const index = sheetNames.indexOf(sheetName);
        const area = [...workbookXml.matchAll(/<definedName\b([^>]*)>([^<]*)<\/definedName>/g)].find(
          ([, attrs]) => attrs.includes("_xlnm.Print_Area") && attrs.includes(`localSheetId="${index}"`),
        );
        expect(area, `${sheetName} print area`).toBeDefined();
        const [, firstColumn, firstRow, lastColumn, lastRow] = /\$([A-Z]+)\$(\d+):\$([A-Z]+)\$(\d+)$/.exec(area[2]);
        for (const [box, cell] of Object.entries(WORKBOOK_SHOTS[product].boxes)) {
          const [, column, row] = /^([A-Z]+)(\d+)$/.exec(cell);
          const where = `${sheetName} box ${box} at ${cell} against ${area[2]}`;
          expect(Number(row) >= Number(firstRow) && Number(row) <= Number(lastRow), where).toBe(true);
          expect(column >= firstColumn && column <= lastColumn, where).toBe(true);
        }
      }
    });

    it(`${product} has a label in column B beside every box on every VAT quarter tab`, async () => {
      const zip = await JSZip.loadAsync(readFileSync(resolve(TEMPLATES, template)));
      const sheetMap = await buildSheetMap(zip);
      const sharedStrings = await loadSharedStrings(zip);
      for (const sheetName of WORKBOOK_SHOTS[product].sheets) {
        const sheet = await zip.file(sheetMap.get(sheetName)).async("string");
        for (const [box, cell] of Object.entries(WORKBOOK_SHOTS[product].boxes)) {
          const label = String(readCellValue(sheet, `B${cell.slice(1)}`, sharedStrings) ?? "");
          expect(label, `${sheetName} box ${box}`).toMatch(/VAT/);
        }
      }
    });
  }

  it("captions a shot with the quarter end its tab's G5 holds", () => {
    const end = vatPeriodEnd('<c r="G5" s="12"><v>46203</v></c>');
    expect(end.toISOString().slice(0, 10)).toBe("2026-06-30");
    expect(vatCaption("Self Employed", "VATQtr1", end, 7)).toBe(
      "Self Employed VAT return, quarter to 30 June 2026 (tab VATQtr1): boxes 1 to 7",
    );
  });

  it("names a WebP file by product, tab and width", () => {
    expect(vatShotName("vat-ltd", "VATQtr3", 480)).toBe("diyaccounting-spreadsheets-vat-ltd-vatqtr3-480.webp");
  });
});
