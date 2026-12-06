// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// ltd-older-package-pn.test.js — a Company package made before the bank
// workbooks had a pension (PN) column still reads: the reader takes the
// missing column as no pension payments and gives back the same book. A
// header that is there but says something else is still refused.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import JSZip from "jszip";
import { savePackageZip } from "../lib/product-workbook.js";
import { readBookSource } from "../lib/diya-gl-interchange.js";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { PRODUCTS } from "../lib/products.js";
import { BANK_LAYOUTS } from "../lib/ltd-layout.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

// Every bank workbook in a package zip, rewritten sheet by sheet.
async function rewriteBankSheets(zipBytes, rewrite) {
  const outer = await JSZip.loadAsync(zipBytes);
  for (const name of Object.keys(outer.files)) {
    const fileName = name.split("/").pop();
    const layout = BANK_LAYOUTS[fileName];
    if (!layout) continue;
    const column = Object.fromEntries(layout.paymentColumns).PN;
    const inner = await JSZip.loadAsync(await outer.file(name).async("uint8array"));
    for (const sheet of Object.keys(inner.files).filter((path) => /^xl\/worksheets\/sheet\d+\.xml$/.test(path))) {
      inner.file(sheet, rewrite(await inner.file(sheet).async("string"), column));
    }
    outer.file(name, await inner.generateAsync({ type: "uint8array", compression: "DEFLATE" }));
  }
  return outer.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}

// The package as a template without the PN column wrote it: no cell in that
// column on any month tab.
const withoutPensionColumn = (xml, column) =>
  xml.replace(new RegExp(`<c r="${column}\\d+"(?:[^>]*?/>|[^>]*>(?:(?!</c>).)*</c>)`, "gs"), "");

// The PN header cell holding some other text.
const withWrongHeader = (xml, column) =>
  xml.replace(new RegExp(`<c r="${column}5"[^>]*>(?:(?!</c>).)*</c>`, "s"), `<c r="${column}5" t="inlineStr"><is><t>ZZ</t></is></c>`);

describe("a Company package made before the PN column", () => {
  const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "brickwork-pro", "ltd-vat"));

  it("reads as the same book, with no pension payments", async () => {
    const { zip, filename } = await savePackageZip(book, lines);
    const current = await readBookSource(zip, filename, { products: PRODUCTS });
    const older = await readBookSource(await rewriteBankSheets(zip, withoutPensionColumn), filename, { products: PRODUCTS });
    expect(older.lines.filter((line) => line["diya-gl:bankCode"] === "PN")).toEqual([]);
    expect(older.lines.length).toBe(current.lines.length);
    expect(older.lines.map((line) => [line.postingDate, line.amount, line.accountMainID])).toEqual(
      current.lines.map((line) => [line.postingDate, line.amount, line.accountMainID]),
    );
  }, 60000);

  it("is refused when the PN header holds something else", async () => {
    const { zip, filename } = await savePackageZip(book, lines);
    await expect(readBookSource(await rewriteBankSheets(zip, withWrongHeader), filename, { products: PRODUCTS })).rejects.toThrow(
      /expected header "PN", found "ZZ"/,
    );
  }, 60000);
});
