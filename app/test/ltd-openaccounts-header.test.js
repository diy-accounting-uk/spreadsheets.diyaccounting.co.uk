// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// ltd-openaccounts-header.test.js — the OpenAccounts header of a Company
// package generated from the register, as the download page makes it, against
// the shipped package of the same year end: the intangible assets columns L
// and R are as wide as the fixed asset columns beside them, so their header
// reads on two lines in row 11's own height and their figures have an input
// box; the sheet still prints one page wide; and the company number in E3 is
// text in a text format, so it keeps its leading zero and Excel marks nothing.

import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import JSZip from "jszip";
import * as engine from "../lib/diya-gl-engine.js";
import { buildSheetMap, readCellValue, loadSharedStrings } from "../lib/xlsx-parts.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SHIPPED = resolve(ROOT, "packages", "GB Accounts Company 2027-02-28 (Feb27) Excel 2007", "Financialaccounts.xlsx");

const profile = {
  companyNumber: "06846849",
  companyName: "FEBRUARY YEAR END LIMITED",
  dateOfCreation: "2009-03-13",
  accountsNextPeriodStart: "2026-03-01",
  accountsNextPeriodEnd: "2027-02-28",
  accountsLastPeriodStart: "2025-03-01",
  accountsLastPeriodEnd: "2026-02-28",
};

async function openAccounts(workbook) {
  const sheetPath = (await buildSheetMap(workbook)).get("OpenAccounts");
  const xml = await workbook.file(sheetPath).async("string");
  const styles = await workbook.file("xl/styles.xml").async("string");
  const xfs = styles.match(/<cellXfs count="\d+">([\s\S]*?)<\/cellXfs>/)[1].match(/<xf\b[^>]*?(?:\/>|>[\s\S]*?<\/xf>)/g);
  const cellXml = (ref) => xml.match(new RegExp(`<c r="${ref}"[^>]*?(?:/>|>[\\s\\S]*?</c>)`))[0];
  const xfOf = (ref) => xfs[Number(cellXml(ref).match(/ s="(\d+)"/)[1])];
  const column = (index) =>
    xml.match(new RegExp(`<col min="(\\d+)" max="(\\d+)"[^>]*>`, "g")).find((col) => {
      const [, min, max] = col.match(/min="(\d+)" max="(\d+)"/);
      return Number(min) <= index && index <= Number(max);
    });
  const widthOf = (index) => Number(column(index).match(/width="([\d.]+)"/)[1]);
  const row = (number) => xml.match(new RegExp(`<row r="${number}"[^>]*>`))[0];
  const sharedStrings = await loadSharedStrings(workbook);
  return { xml, xfOf, widthOf, row, value: (ref) => readCellValue(xml, ref, sharedStrings) };
}

const alignment = (xf) => xf.match(/<alignment[^>]*\/>/)?.[0] ?? "";
const numberFormat = (xf) => Number(xf.match(/numFmtId="(\d+)"/)[1]);
const withoutNumberFormat = (xf) => xf.replace(/ numFmtId="\d+"/, "").replace(/ applyNumberFormat="1"/, "");

describe("the OpenAccounts header of a generated Company package", () => {
  let generated;
  let shipped;

  beforeAll(async () => {
    const built = await engine.buildBookFromRegister({ profile, officers: [], periodEnd: "2027-02-28" });
    const { zip } = await engine.savePackageZip(built.book, built.lines);
    const pack = await JSZip.loadAsync(zip);
    const entry = Object.keys(pack.files).find((name) => name.endsWith("/Financialaccounts.xlsx"));
    generated = await openAccounts(await JSZip.loadAsync(await pack.file(entry).async("uint8array")));
    shipped = await openAccounts(await JSZip.loadAsync(readFileSync(SHIPPED)));
  }, 120000);

  it("keeps the shipped alignment of the intangible assets headers in L11 and R11, and the shipped height of row 11", () => {
    expect(generated.value("L11")).toBe("Intangible Assets");
    expect(generated.value("R11")).toBe("Intangible Assets");
    expect(alignment(generated.xfOf("L11"))).toBe(alignment(shipped.xfOf("L11")));
    expect(alignment(generated.xfOf("R11"))).toBe(alignment(shipped.xfOf("R11")));
    expect(generated.row(11).match(/ ht="([\d.]+)"/)[1]).toBe(shipped.row(11).match(/ ht="([\d.]+)"/)[1]);
  });

  it("gives the intangible assets columns L and R the width of the fixed asset columns, so the header reads in that height", () => {
    const fixedAssetColumn = generated.widthOf(7);
    expect(generated.widthOf(12)).toBe(fixedAssetColumn);
    expect(generated.widthOf(18)).toBe(fixedAssetColumn);
    expect(alignment(generated.xfOf("L11"))).toBe(alignment(generated.xfOf("K11")));
  });

  it("boxes the intangible assets cost in L13 and amortisation in R13 as the fixed asset figures beside them", () => {
    expect(generated.xfOf("L13")).toBe(generated.xfOf("K13"));
    expect(generated.xfOf("R13")).toBe(generated.xfOf("Q13"));
  });

  it("scales the sheet to print one page wide with the two wider columns", () => {
    expect(generated.xml.match(/<pageSetup [^>]*scale="(\d+)"/)[1]).toBe("92");
  });

  it("keeps the company number as text in a text format, with its leading zero, and tells Excel it is meant as text", () => {
    expect(generated.value("E3")).toBe("06846849");
    expect(generated.xml).toMatch(/<c r="E3" s="\d+" t="inlineStr"><is><t>06846849<\/t><\/is><\/c>/);
    expect(numberFormat(generated.xfOf("E3"))).toBe(49);
    expect(withoutNumberFormat(generated.xfOf("E3"))).toBe(withoutNumberFormat(shipped.xfOf("E3")));
    expect(generated.xml).toContain('<ignoredErrors><ignoredError sqref="E3" numberStoredAsText="1"/></ignoredErrors>');
  });
});
