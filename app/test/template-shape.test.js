// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// template-shape.test.js — a correction changes what a cell of a template says,
// and adds nothing for a person to fill in: no template has a sheet, a cell, a
// column or a defined name that fixtures/template-shapes.json does not list.
// The list is the shape of the published templates.

import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "fs";
import { dirname, join, resolve } from "path";
import { fileURLToPath } from "url";
import JSZip from "jszip";

import { additionsTo, shapeOf } from "./helpers/template-shape.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const TEMPLATES = resolve(HERE, "..", "templates");
const published = JSON.parse(readFileSync(join(HERE, "fixtures", "template-shapes.json"), "utf8"));
const templates = readdirSync(TEMPLATES, { recursive: true })
  .map((file) => file.replaceAll("\\", "/"))
  .filter((file) => file.endsWith(".xlsx"))
  .sort();

describe("the templates' shape", () => {
  it("is listed for every template, and for no other", () => {
    expect(templates).toEqual(Object.keys(published).sort());
  });

  it.each(templates)("%s adds no sheet, cell, column or defined name", async (file) => {
    expect(additionsTo(published[file], await shapeOf(readFileSync(join(TEMPLATES, file))))).toEqual([]);
  });

  it("names a cell, a column and a defined name that were added", async () => {
    const file = "taxi/taxi-excel.xlsx";
    const zip = await JSZip.loadAsync(readFileSync(join(TEMPLATES, file)));
    const change = async (path, edit) => zip.file(path, edit(await zip.file(path).async("string")));
    await change("xl/worksheets/sheet1.xml", (xml) =>
      xml
        .replace("</sheetData>", '<row r="900"><c r="ZZ900"/></row></sheetData>')
        .replace("</cols>", '<col min="700" max="700" width="9"/></cols>'),
    );
    await change("xl/workbook.xml", (xml) =>
      xml.replace("</sheets>", '</sheets><definedNames><definedName name="Added">Home!$A$1</definedName></definedNames>'),
    );
    const bytes = await zip.generateAsync({ type: "uint8array" });
    expect(additionsTo(published[file], await shapeOf(bytes))).toEqual(["defined name Added", "Home column 700-700", "Home!ZZ900"]);
  });
});
