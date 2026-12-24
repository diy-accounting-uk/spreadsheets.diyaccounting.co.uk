// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// workbook-screenshots-vat.test.js — the VAT shots of build-workbook-screenshots.js: one per VAT
// quarter tab, each box mapped to the cell the template labels with that box's number, and each
// caption naming the quarter end its tab's G5 holds. And the Income Tax shots: the profit and loss tab
// of each sole trader product, with the cells its quarterly and annual figures come from.

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import JSZip from "jszip";
import { buildSheetMap, loadSharedStrings, readCellValue } from "../lib/xlsx-parts.js";
import {
  WORKBOOK_SHOTS,
  incomeTaxCells,
  indentCellStyle,
  vatCaption,
  vatPeriodEnd,
  vatRowLayout,
  vatShortLabel,
  vatShotName,
  withColumnWidths,
} from "../bin/build-workbook-screenshots.js";
import { QUARTERLY_PROFIT_AND_LOSS_ROWS } from "../lib/calculators/se-derivations.js";

const TEMPLATES = resolve(dirname(fileURLToPath(import.meta.url)), "..", "templates");
const EXAMPLES = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "examples");
const VAT_SHOTS = [
  ["vat-se", "se/Vat.xlsx", 7],
  ["vat-ltd", "ltd/Vatreturns.xlsx", 9],
];

describe("the VAT shots", () => {
  for (const [product, template, boxCount] of VAT_SHOTS) {
    it(`${product} takes one shot of each VAT quarter tab`, () => {
      expect(WORKBOOK_SHOTS[product].sheets).toEqual(["VATQtr1", "VATQtr2", "VATQtr3", "VATQtr4", "VATQtr5"]);
    });

    it(`${product} maps each box to the cell beside its number, a number in box 1's style, on every VAT quarter tab of ${template}`, async () => {
      const zip = await JSZip.loadAsync(readFileSync(resolve(TEMPLATES, template)));
      const sheetMap = await buildSheetMap(zip);
      const sharedStrings = await loadSharedStrings(zip);
      const boxes = WORKBOOK_SHOTS[product].boxes;
      expect(Object.keys(boxes)).toHaveLength(boxCount);
      const styleOf = (sheet, ref) => / s="(\d+)"/.exec(new RegExp(`<c r="${ref}"[^>]*>`).exec(sheet)?.[0] ?? "")?.[1];
      for (const sheetName of WORKBOOK_SHOTS[product].sheets) {
        const sheet = await zip.file(sheetMap.get(sheetName)).async("string");
        const boxOneStyle = styleOf(sheet, `F${boxes[1].slice(1)}`);
        for (const [box, cell] of Object.entries(boxes)) {
          const numberCell = `F${cell.slice(1)}`;
          const where = `${sheetName} box ${box} at ${cell}`;
          expect(readCellValue(sheet, numberCell, sharedStrings), where).toBe(Number(box));
          expect(styleOf(sheet, numberCell), where).toBe(boxOneStyle);
        }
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
          const short = vatShortLabel(label);
          expect(short, `${sheetName} box ${box}`).toMatch(/VAT|EU/);
          expect(short.length, `${sheetName} box ${box}: "${short}" fits its cell`).toBeLessThanOrEqual(26);
        }
      }
    });
  }

  it("names box 5 by which way the money goes, and refuses a label it does not know", () => {
    expect(vatShortLabel("Net VAT to be PAID to HMRC")).toBe("Net VAT to pay");
    expect(vatShortLabel("Net VAT to be RECLAIMED from HMRC")).toBe("Net VAT to reclaim");
    expect(() => vatShortLabel("Total value of something else")).toThrow('No short label for "Total value of something else"');
  });

  it("sets a label's cell style in from the border, leaves the others, and refuses a style with no alignment", () => {
    const flush = '<xf fontId="4"><alignment horizontal="general" vertical="center" indent="0"/></xf>';
    const styles = `<cellStyleXfs count="1">${flush}</cellStyleXfs><cellXfs count="3"><xf fontId="0"/>${flush}${flush}</cellXfs>`;
    const indented = '<xf fontId="4"><alignment horizontal="left" vertical="center" indent="1"/></xf>';
    expect(indentCellStyle(styles, "1")).toBe(
      `<cellStyleXfs count="1">${flush}</cellStyleXfs><cellXfs count="3"><xf fontId="0"/>${indented}${flush}</cellXfs>`,
    );
    expect(() => indentCellStyle(styles, "0")).toThrow("No indent on cell style 0");
  });

  it("shows the box rows at one height with a gap above each, and hides the rest", () => {
    expect([...vatRowLayout({ 7: "G23", 8: "G27", 9: "G29" })]).toEqual([
      [23, 15],
      [24, 0],
      [25, 0],
      [26, 4],
      [27, 15],
      [28, 4],
      [29, 15],
    ]);
  });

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

const INCOME_TAX_SHOTS = [
  ["itsa-se", "se", "se/Financialaccounts.xlsx"],
  ["itsa-bst", "bst", "bst/bst-excel.xlsx"],
  ["itsa-taxi", "taxi", "taxi/taxi-excel.xlsx"],
];

describe("the Income Tax shots", () => {
  for (const [product, income, template] of INCOME_TAX_SHOTS) {
    it(`${product} shoots a profit and loss tab that ${template} carries`, async () => {
      const zip = await JSZip.loadAsync(readFileSync(resolve(TEMPLATES, template)));
      const sheets = await buildSheetMap(zip);
      expect(WORKBOOK_SHOTS[product].income).toBe(income);
      for (const sheet of WORKBOOK_SHOTS[product].sheets) expect(sheets.has(sheet), sheet).toBe(true);
      expect(sheets.has(incomeTaxCells(income).quarterly.sheet)).toBe(true);
    });

    it(`${product} names each annual figure's cell on a sheet ${template} carries`, async () => {
      const sheets = await buildSheetMap(await JSZip.loadAsync(readFileSync(resolve(TEMPLATES, template))));
      const { annual } = incomeTaxCells(income);
      expect(annual.length).toBeGreaterThan(0);
      for (const { field, cell, part } of annual) {
        if (cell === null) {
          expect(part, field).toMatch(/SE Short!O80/);
          continue;
        }
        const [, sheet, ref] = /^(.+)!([A-Z]+\d+)$/.exec(cell);
        expect(sheets.has(sheet), `${field} at ${cell}`).toBe(true);
        expect(ref).toMatch(/^[A-Z]+\d+$/);
      }
    });
  }

  for (const [product, income] of INCOME_TAX_SHOTS) {
    it(`${product} prints the total and the first quarter alone, with every row a quarterly figure comes from`, async () => {
      const { examples, file, sheets, printArea, columnWidths } = WORKBOOK_SHOTS[product];
      const [, firstRow, lastColumn, lastRow] = /^\$A\$(\d+):\$([A-Z])\$(\d+)$/.exec(printArea);
      const { quarterly } = incomeTaxCells(income);
      const rows = quarterly.rows
        ? Object.values(quarterly.rows).flat()
        : quarterly.fields.flatMap(({ cells }) => cells.map((cell) => Number(cell.slice(1))));
      expect(Math.min(...rows)).toBeGreaterThan(Number(firstRow));
      expect(Math.max(...rows)).toBeLessThanOrEqual(Number(lastRow));

      const zip = await JSZip.loadAsync(readFileSync(resolve(EXAMPLES, examples, file)));
      const sheet = await zip.file((await buildSheetMap(zip)).get(sheets[0])).async("string");
      const headingRow = income === "bst" ? 1 : 2;
      const monthOf = (column) => {
        const serial = readCellValue(sheet, `${column}${headingRow}`, []);
        return new Date(Date.UTC(1899, 11, 30) + serial * 86400000).getUTCMonth();
      };
      const letter = lastColumn.charCodeAt(0);
      expect([letter - 2, letter - 1, letter].map((code) => monthOf(String.fromCharCode(code)))).toEqual([3, 4, 5]);
      expect(() => withColumnWidths(sheet, columnWidths)).not.toThrow();
    });
  }

  it("sets the width of the column range that starts at the column named, and refuses a column that starts none", () => {
    const cols = '<cols><col max="1" min="1" width="30.82"/><col max="14" min="3" width="8.49"/></cols>';
    expect(withColumnWidths(cols, { 3: 7 })).toBe('<cols><col max="1" min="1" width="30.82"/><col max="14" min="3" width="7"/></cols>');
    expect(() => withColumnWidths(cols, { 4: 7 })).toThrow("No column range starts at column 4");
  });

  it("reads a Self Employed quarter off the profit and loss rows the derivation sums", () => {
    const { quarterly } = incomeTaxCells("se");
    expect(quarterly.rows).toBe(QUARTERLY_PROFIT_AND_LOSS_ROWS);
    expect(quarterly.quarterColumns).toEqual([
      ["C", "D", "E"],
      ["F", "G", "H"],
      ["I", "J", "K"],
      ["L", "M", "N"],
    ]);
  });

  it("names an Income Tax file by product, tab and width", () => {
    expect(vatShotName("itsa-bst", "Profit & Loss Acc", 980)).toBe("diyaccounting-spreadsheets-itsa-bst-profit-and-loss-acc-980.webp");
  });
});
