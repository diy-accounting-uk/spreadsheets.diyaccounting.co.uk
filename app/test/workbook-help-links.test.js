// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// workbook-help-links.test.js — the links from the workbooks to the web
// manuals, put on a copy of each template: the links are there and open a page
// the site holds, every other cell is as it was, and the file is still sound.

import { describe, it, expect, beforeAll } from "vitest";
import { existsSync, readFileSync } from "fs";
import { dirname, join, resolve } from "path";
import { fileURLToPath } from "url";
import JSZip from "jszip";

import { HELP_LINKS, withHelpLinks } from "../lib/workbook-help-links.js";
import { workbookProblems } from "../lib/workbook-integrity.js";
import { buildSheetMap, loadSharedStrings, readCellValue } from "../lib/spreadsheet-runner.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const TEMPLATES = join(ROOT, "app", "templates");
const PUBLIC_DIR = join(ROOT, "web", "spreadsheets.diyaccounting.co.uk", "public");
const SITE = "https://spreadsheets.diyaccounting.co.uk/";
const FILES = [...new Set(HELP_LINKS.map((link) => `${link.product}/${link.file}`))];
const linksOf = (file) => HELP_LINKS.filter((link) => `${link.product}/${link.file}` === file);
const templateOf = (file) => readFileSync(join(TEMPLATES, file));

async function opened(bytes) {
  const zip = await JSZip.loadAsync(bytes);
  const sheets = await buildSheetMap(zip);
  const strings = await loadSharedStrings(zip);
  const xmlOf = (sheet) => zip.file(sheets.get(sheet)).async("string");
  return {
    zip,
    sheets: [...sheets.keys()],
    xmlOf,
    words: async (sheet, cell) => readCellValue(await xmlOf(sheet), cell, strings),
    addresses: async (sheet) => {
      const rels = zip.file(sheets.get(sheet).replace(/([^/]+)$/, "_rels/$1.rels"));
      const targets = new Map(
        [...(rels ? await rels.async("string") : "").matchAll(/<Relationship\b[^>]*>/g)].map(([tag]) => [
          tag.match(/\sId="([^"]+)"/)[1],
          tag.match(/\sTarget="([^"]+)"/)[1],
        ]),
      );
      return new Map(
        [...(await xmlOf(sheet)).matchAll(/<hyperlink\b[^>]*>/g)].map(([tag]) => [
          tag.match(/\sref="([^"]+)"/)[1],
          targets.get(tag.match(/\sr:id="([^"]+)"/)?.[1]),
        ]),
      );
    },
  };
}

// Every cell of a sheet as its XML, by reference.
const cellsOf = (xml) => new Map([...xml.matchAll(/<c r="([A-Z]+\d+)"[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g)].map(([cell, ref]) => [ref, cell]));

describe.each(FILES)("%s with its help links", (file) => {
  const links = linksOf(file);
  let before;
  let after;
  let bytes;
  beforeAll(async () => {
    const template = templateOf(file);
    before = await opened(template);
    bytes = (await withHelpLinks(template, links)).bytes;
    after = await opened(bytes);
  });

  it("links each cell to its manual, with the words that say so", async () => {
    for (const { sheet, cell, url, words } of links) {
      expect((await after.addresses(sheet)).get(cell), `${sheet}!${cell}`).toBe(url);
      expect(await after.words(sheet, cell), `${sheet}!${cell}`).toBe(words ?? (await before.words(sheet, cell)));
    }
  });

  it("opens pages that the site holds, and none at the old address", async () => {
    for (const { url } of links) {
      expect(url.startsWith(SITE)).toBe(true);
      expect(existsSync(join(PUBLIC_DIR, url.slice(SITE.length))), url).toBe(true);
    }
    for (const sheet of after.sheets)
      expect([...(await after.addresses(sheet)).values()].join(" "), sheet).not.toContain("http://www.diyaccounting");
  });

  it("changes no other cell", async () => {
    for (const sheet of before.sheets) {
      const [old, now] = [cellsOf(await before.xmlOf(sheet)), cellsOf(await after.xmlOf(sheet))];
      const changed = [...new Set([...old.keys(), ...now.keys()])].filter((ref) => old.get(ref) !== now.get(ref));
      const linked = await before.addresses(sheet);
      const worded = links
        .filter((link) => link.sheet === sheet && link.words && linked.get(link.cell) !== link.url)
        .map((link) => link.cell);
      expect(changed.sort(), sheet).toEqual(worded.sort());
    }
  });

  it("is as sound as the template", async () => {
    expect(await workbookProblems(after.zip)).toEqual(await workbookProblems(before.zip));
  });

  it("is left alone by a second run", async () => {
    const again = await withHelpLinks(bytes, links);
    expect(again.written).toEqual([]);
    expect(again.bytes).toBe(bytes);
  });
});

describe("a cell that cannot take its link", () => {
  const home = HELP_LINKS.find((link) => link.product === "bst");

  it("is refused when it holds something else", async () => {
    await expect(withHelpLinks(templateOf("bst/bst-excel.xlsx"), [{ ...home, cell: "E8" }])).rejects.toThrow(
      "bst-excel.xlsx Home!E8: the cell is not empty, so the Help link needs another",
    );
  });

  it("is refused when the old address is not there to replace", async () => {
    await expect(
      withHelpLinks(templateOf("bst/bst-excel.xlsx"), [{ ...home, cell: "E13", replaces: "http://www.diyaccounting.co.uk/" }]),
    ).rejects.toThrow("bst-excel.xlsx Home!E13: expected a link to http://www.diyaccounting.co.uk/, found none");
  });
});
