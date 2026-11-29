// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// template-printed-text.test.js — text the templates print reads whole: a
// label is not cut by the next column, an empty address line prints nothing,
// a threshold of nothing is not printed as "£ 0", and the short pages carry
// no typo.

import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import JSZip from "jszip";
import { buildSheetMap, loadSharedStrings } from "../lib/spreadsheet-runner.js";

const TEMPLATES = resolve(dirname(fileURLToPath(import.meta.url)), "..", "templates");

async function openTemplate(path) {
  const zip = await JSZip.loadAsync(readFileSync(resolve(TEMPLATES, path)));
  const sheetMap = await buildSheetMap(zip);
  return {
    zip,
    sheet: async (name) => zip.file(sheetMap.get(name)).async("string"),
    styles: () => zip.file("xl/styles.xml").async("string"),
  };
}

const cellXml = (xml, ref) => xml.match(new RegExp(`<c r="${ref}"[^>]*?(?:/>|>[\\s\\S]*?</c>)`))[0];
const formulaOf = (xml, ref) => cellXml(xml, ref).match(/<f>([^<]*)<\/f>/)?.[1];
const columnWidth = (xml, column) => Number(xml.match(new RegExp(`<col min="${column}" max="${column}" width="([\\d.]+)"`))[1]);

describe("the Taxi Driver workbook", () => {
  let book;
  beforeAll(async () => {
    book = await openTemplate("taxi/taxi-excel.xlsx");
  });

  it("asks whether the business started after the tax year began", async () => {
    const strings = await loadSharedStrings(book.zip);
    expect(strings.filter((text) => /sifter/.test(text))).toEqual([]);
    expect(strings).toContain("If your business started after ");
  });

  it("wraps the description of the business on the short pages in a row two lines high", async () => {
    const seShort = await book.sheet("SE Short");
    const style = Number(cellXml(seShort, "C13").match(/ s="(\d+)"/)[1]);
    const xfs = (await book.styles()).match(/<cellXfs[^>]*>([\s\S]*?)<\/cellXfs>/)[1].match(/<xf [^>]*\/>|<xf [^>]*>[\s\S]*?<\/xf>/g);
    expect(xfs[style]).toMatch(/wrapText="1"/);
    expect(Number(seShort.match(/<row r="13"[^>]* ht="([\d.]+)"/)[1])).toBeGreaterThanOrEqual(24);
  });
});

describe("the Basic Sole Trader workbook", () => {
  let book;
  beforeAll(async () => {
    book = await openTemplate("bst/bst-excel.xlsx");
  });

  it("asks whether the business started after the tax year began", async () => {
    const strings = await loadSharedStrings(book.zip);
    expect(strings.filter((text) => /sifter/.test(text))).toEqual([]);
    expect(strings).toContain("If your business started after ");
  });

  it.each([
    ["B37", "D37", "over"],
    ["B43", "D43", "under"],
  ])("labels the %s car block by its threshold only when there is one", async (label, value, word) => {
    const fixedAssets = await book.sheet("Fixed Assets");
    expect(formulaOf(fixedAssets, label)).toBe(`IF(N(${value})&gt;0,"Motor Vehicles - costing ${word} £","Motor Vehicles - Cars")`);
    expect(formulaOf(fixedAssets, value)).toBe('IF(N(Admin!E8)&gt;0,Admin!E8,"")');
  });
});

describe("the Company Financialaccounts workbook", () => {
  let book;
  beforeAll(async () => {
    book = await openTemplate("ltd/Financialaccounts.xlsx");
  });

  it.each(["C60", "C61", "C62", "C63"])("prints nothing on the balance sheet for an empty registered office line in %s", async (ref) => {
    const source = { C60: "J3", C61: "J4", C62: "J5", C63: "J6" }[ref];
    expect(formulaOf(await book.sheet("PubBalSht"), ref)).toBe(`IF(OpenAccounts!${source}="","",OpenAccounts!${source})`);
  });

  it("gives the monthly profit and loss labels a column wide enough for the longest", async () => {
    expect(columnWidth(await book.sheet("MnthP&L"), 1)).toBeGreaterThanOrEqual(29);
  });

  it("spans the add-back total's label across the columns up to its box", async () => {
    expect(await book.sheet("CorporationTax")).toContain('<mergeCell ref="C10:I10"/>');
  });
});

describe("the Self Employed workbooks", () => {
  it("gives the profit and loss labels a column wide enough for the longest", async () => {
    const book = await openTemplate("se/Financialaccounts.xlsx");
    expect(columnWidth(await book.sheet("Profit & Loss Account"), 1)).toBeGreaterThanOrEqual(30);
  });

  it.each([
    ["B37", "D37", "over"],
    ["B43", "D43", "under"],
  ])("labels the %s car block by its threshold only when there is one", async (label, value, word) => {
    const schedule = await (await openTemplate("se/Fixedassets.xlsx")).sheet("Schedule");
    expect(formulaOf(schedule, label)).toBe(`IF(N(${value})&gt;0,"Motor Vehicles - costing ${word} £","Motor Vehicles - Cars")`);
    expect(formulaOf(schedule, value)).toBe('IF(N([1]Admin!$E$8)&gt;0,[1]Admin!$E$8,"")');
  });
});
