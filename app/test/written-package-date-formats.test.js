// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// A date is written into a workbook as a serial number, which the sheet shows
// as a number unless the cell carries a date format. For every example book,
// each typed whole number that falls inside the years the book touches sits in
// a cell with a date format, whether or not the template holds that cell.

import { describe, it, expect } from "vitest";
import { existsSync, readdirSync } from "fs";
import { join, relative, resolve, dirname } from "path";
import { fileURLToPath } from "url";
import JSZip from "jszip";

import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { saveWorkbookFiles } from "../lib/product-workbook.js";
import { applyCellWrites, toExcelSerial } from "../lib/spreadsheet-runner.js";
import { buildSheetMap } from "../lib/xlsx-parts.js";

const EXAMPLES = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "examples");
// The Company's register of charges has no date format in its board meeting
// column, so the date written there shows as a number.
const COLUMN_WITHOUT_DATE_FORMAT = "Companysecretary.xlsx Charges&Debentures!F";
const FIRST_SERIAL = toExcelSerial(2020, 1, 1);
const LAST_SERIAL = toExcelSerial(2030, 12, 31);

function bookDirs(dir) {
  const found = existsSync(join(dir, "lines.jsonl")) && existsSync(join(dir, "book.toml")) ? [dir] : [];
  const inner = readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory());
  return [...found, ...inner.flatMap((entry) => bookDirs(join(dir, entry.name)))];
}

async function dateStyles(zip) {
  const xml = await zip.file("xl/styles.xml").async("string");
  const codes = new Map([...xml.matchAll(/<numFmt numFmtId="(\d+)" formatCode="([^"]*)"/g)].map(([, id, code]) => [id, code]));
  const formats = [...xml.match(/<cellXfs[\s\S]*?<\/cellXfs>/)[0].matchAll(/<xf\b[^>]*numFmtId="(\d+)"/g)].map(([, id]) => id);
  const isDate = (id) =>
    (Number(id) >= 14 && Number(id) <= 22) || /[dmy]/i.test((codes.get(id) ?? "").replace(/&quot;.*?&quot;|\[.*?\]/g, ""));
  return new Set(formats.flatMap((id, style) => (isDate(id) ? [String(style)] : [])));
}

async function datesWithoutFormat(files) {
  const found = [];
  let dates = 0;
  for (const { name, bytes } of files) {
    if (!name.endsWith(".xlsx")) continue;
    const zip = await JSZip.loadAsync(bytes);
    const styles = await dateStyles(zip);
    for (const [sheetName, path] of await buildSheetMap(zip)) {
      const xml = await zip.file(path).async("string");
      for (const [, cellRef, attributes, value] of xml.matchAll(/<c r="([A-Z]+\d+)"([^>]*?)><v>(\d{5})<\/v>/g)) {
        if (/\bt="/.test(attributes) || Number(value) < FIRST_SERIAL || Number(value) > LAST_SERIAL) continue;
        dates++;
        if (!styles.has(attributes.match(/\bs="(\d+)"/)?.[1] ?? "0")) found.push(`${name} ${sheetName}!${cellRef}`);
      }
    }
  }
  return { found, dates };
}

describe("the dates in a written package", () => {
  it.each(bookDirs(EXAMPLES).map((dir) => [relative(EXAMPLES, dir), dir]))(
    "%s writes no date without a date format",
    async (_name, dir) => {
      const { book, lines } = loadDiyaGlData(dir);
      const { found, dates } = await datesWithoutFormat((await saveWorkbookFiles(book, lines)).files);
      expect(found.filter((cell) => !cell.startsWith(COLUMN_WITHOUT_DATE_FORMAT))).toEqual([]);
      expect(dates).toBeGreaterThan(0);
    },
    60000,
  );
});

describe("a value written where the sheet holds no cell", () => {
  const RELS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  async function written(sheetXml, writes) {
    const zip = new JSZip();
    zip.file("xl/workbook.xml", `<workbook xmlns:r="${RELS}"><sheets><sheet name="Apr" sheetId="1" r:id="rId1"/></sheets></workbook>`);
    zip.file(
      "xl/_rels/workbook.xml.rels",
      `<Relationships><Relationship Id="rId1" Type="${RELS}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
    );
    zip.file("xl/worksheets/sheet1.xml", `<worksheet>${sheetXml}</worksheet>`);
    const bytes = await applyCellWrites(await zip.generateAsync({ type: "uint8array" }), { Apr: writes }, { refreshFormulaResults: false });
    const xml = await (await JSZip.loadAsync(bytes)).file("xl/worksheets/sheet1.xml").async("string");
    return (cellRef) => xml.match(new RegExp(`<c r="${cellRef}"([^>]*)>`))[1].trim();
  }

  it("takes the style of the entry rows it heads before its column's", async () => {
    const cols = '<cols><col min="1" max="1" width="9" style="7"/></cols>';
    const rows =
      '<row r="5"/><row r="6"><c r="A6" s="4"/></row><row r="7"><c r="A7" s="4"/></row><row r="9"/><row r="10"><c r="A10" s="5"/></row>';
    const attributes = await written(`${cols}<sheetData>${rows}</sheetData>`, { A5: 46116, A9: 46116 });
    expect(attributes("A5")).toBe('s="4"');
    expect(attributes("A9")).toBe('s="7"');
  });

  it("takes the column's style, then the row's own, then the nearest cell's above", async () => {
    const cols = '<cols><col min="1" max="2" width="9" style="7"/></cols>';
    const rows =
      '<row r="1"><c r="C1" s="3"/></row><row r="2"><c r="C2" s="4"/></row><row r="5" s="9" customFormat="1"/><row r="6" s="9"/>';
    const attributes = await written(`${cols}<sheetData>${rows}</sheetData>`, { A5: 46116, C5: 1, B6: "text", C6: 1, D6: 1 });
    expect(attributes("A5")).toBe('s="7"');
    expect(attributes("C5")).toBe('s="9"');
    expect(attributes("B6")).toBe('s="7" t="inlineStr"');
    expect(attributes("C6")).toBe('s="9"');
    expect(attributes("D6")).toBe("");
  });

  it("leaves the style of a cell the sheet holds", async () => {
    const attributes = await written(
      '<cols><col min="1" max="1" style="7"/></cols><sheetData><row r="1"><c r="A1" s="2"/></row></sheetData>',
      { A1: 46116 },
    );
    expect(attributes("A1")).toBe('s="2"');
  });
});
