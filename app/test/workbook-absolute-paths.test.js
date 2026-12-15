// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// A workbook names the folder it was last saved in twice over: each external
// link's alternate URL (xxl21:alternateUrls, with a relationship to the
// absolute path) and the workbook's own x15ac:absPath. Neither resolves on
// the machine that opens a written file, and an external link's relative
// target is the one that finds its sibling. No product's template carries
// either, and the writer removes both from whatever template it is given.

import { describe, it, expect, beforeAll } from "vitest";
import JSZip from "jszip";
import { readdirSync, readFileSync } from "fs";
import { dirname, join, resolve } from "path";
import { fileURLToPath } from "url";

import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { removeAbsolutePaths } from "../lib/link-caches.js";
import { savePackageZip, saveWorkbookFiles } from "../lib/product-workbook.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const TEMPLATES = join(ROOT, "app", "templates");
const PRODUCTS = ["bst", "ltd", "se", "taxi"];
const AUTHORS_FOLDER = "/Users/author/Accounts/Self Employed/";

// What an absolute path looks like in a part: an alternate URL element, an
// absPath, or an external relationship whose target is rooted.
async function absolutePathsIn(zip) {
  const found = [];
  for (const [path, entry] of Object.entries(zip.files)) {
    if (entry.dir || !/\.(xml|rels)$/.test(path)) continue;
    const xml = await entry.async("string");
    if (xml.includes("alternateUrls")) found.push(`${path}: alternateUrls`);
    if (xml.includes("absPath")) found.push(`${path}: absPath`);
    for (const [rel] of xml.matchAll(/<Relationship\s[^>]*TargetMode="External"[^>]*\/>/g)) {
      const target = rel.match(/\sTarget="([^"]*)"/)[1];
      if (/^(?:file:|\/|[A-Za-z]:|\\\\)/.test(target)) found.push(`${path}: ${target}`);
    }
  }
  return found;
}

async function externalTargets(zip) {
  const targets = [];
  for (const path of Object.keys(zip.files).filter((p) => /^xl\/externalLinks\/_rels\/.*\.rels$/.test(p))) {
    const xml = await zip.file(path).async("string");
    targets.push(...[...xml.matchAll(/\sTarget="([^"]*)"/g)].map((m) => m[1]));
  }
  return targets;
}

function bookAt(dir) {
  return loadDiyaGlData(resolve(ROOT, dir));
}

describe("the templates of every product", () => {
  it("are the products' template folders, the folders that hold a workbook", () => {
    expect(
      readdirSync(TEMPLATES, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && readdirSync(join(TEMPLATES, entry.name)).some((file) => file.endsWith(".xlsx")))
        .map((entry) => entry.name)
        .sort(),
    ).toEqual(PRODUCTS);
  });

  for (const product of PRODUCTS) {
    for (const name of readdirSync(join(TEMPLATES, product))
      .filter((file) => file.endsWith(".xlsx"))
      .sort()) {
      it(`${product}/${name} carries no absolute path`, async () => {
        const zip = await JSZip.loadAsync(readFileSync(join(TEMPLATES, product, name)));
        expect(await absolutePathsIn(zip)).toEqual([]);
      });
    }
  }
});

// The Self Employed Bank template with the two forms its author's Excel wrote
// when it saved: the alternate URL of its link to Financialaccounts, with the
// relationship to the absolute path, and the workbook's absPath.
async function bankWithAuthorsPaths() {
  const zip = await JSZip.loadAsync(readFileSync(join(TEMPLATES, "se", "Bank.xlsx")));
  const linkPath = "xl/externalLinks/externalLink1.xml";
  const relsPath = "xl/externalLinks/_rels/externalLink1.xml.rels";
  const link = await zip.file(linkPath).async("string");
  zip.file(
    linkPath,
    link
      .replace("<externalLink ", '<externalLink xmlns:xxl21="http://schemas.microsoft.com/office/spreadsheetml/2021/extlinks2021" ')
      .replace(/(<externalBook\b[^>]*>)/, '$1<xxl21:alternateUrls><xxl21:absoluteUrl r:id="rId2"/></xxl21:alternateUrls>'),
  );
  const rels = await zip.file(relsPath).async("string");
  zip.file(
    relsPath,
    rels.replace(
      "<Relationship ",
      `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/externalLinkPath" Target="${encodeURI(AUTHORS_FOLDER)}Financialaccounts.xlsx" TargetMode="External"/><Relationship `,
    ),
  );
  const workbook = await zip.file("xl/workbook.xml").async("string");
  zip.file(
    "xl/workbook.xml",
    workbook.replace(
      /(<workbookPr\b[^>]*\/>)/,
      `$1<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"><mc:Choice Requires="x15"><x15ac:absPath url="${AUTHORS_FOLDER}" xmlns:x15ac="http://schemas.microsoft.com/office/spreadsheetml/2010/11/ac"/></mc:Choice></mc:AlternateContent>`,
    ),
  );
  return zip;
}

describe("a Company package written from a book", () => {
  let zip;
  beforeAll(async () => {
    const { book, lines } = bookAt("examples/precision-code-ltd/full");
    zip = await JSZip.loadAsync((await savePackageZip(book, lines)).zip);
  }, 300000);

  it("holds no workbook part with an absolute path, and every external link keeps its relative target", async () => {
    const workbooks = Object.keys(zip.files).filter((path) => path.endsWith(".xlsx"));
    expect(workbooks.length).toBeGreaterThan(0);
    const found = [];
    const targets = [];
    for (const path of workbooks) {
      const workbook = await JSZip.loadAsync(await zip.file(path).async("uint8array"));
      found.push(...(await absolutePathsIn(workbook)).map((problem) => `${path}: ${problem}`));
      targets.push(...(await externalTargets(workbook)));
    }
    expect(found).toEqual([]);
    expect(targets.length).toBeGreaterThan(0);
    expect(targets.every((target) => /^[A-Za-z]+\.xlsx$/.test(target))).toBe(true);
  });
});

describe("a Self Employed package written from a book", () => {
  it("holds no workbook part with an absolute path", async () => {
    const { book, lines } = bookAt("examples/brickwork-pro/se-vat");
    const found = [];
    for (const { name, bytes } of (await saveWorkbookFiles(book, lines)).files) {
      found.push(...(await absolutePathsIn(await JSZip.loadAsync(bytes))).map((problem) => `${name}: ${problem}`));
    }
    expect(found).toEqual([]);
  }, 300000);
});

describe("removeAbsolutePaths", () => {
  it("removes an alternate URL with its relationship and the absPath, and keeps the relative target", async () => {
    const zip = await bankWithAuthorsPaths();
    expect(await absolutePathsIn(zip)).toEqual([
      "xl/workbook.xml: absPath",
      "xl/externalLinks/externalLink1.xml: alternateUrls",
      `xl/externalLinks/_rels/externalLink1.xml.rels: ${encodeURI(AUTHORS_FOLDER)}Financialaccounts.xlsx`,
    ]);
    const relsPath = "xl/externalLinks/_rels/externalLink1.xml.rels";
    const before = await zip.file(relsPath).async("string");
    expect(before).toMatch(/Id="rId2"[^>]*TargetMode="External"/);

    expect(await removeAbsolutePaths(zip)).toBe(2);
    expect(await absolutePathsIn(zip)).toEqual([]);
    const after = await zip.file(relsPath).async("string");
    expect(after).not.toContain('Id="rId2"');
    expect(after).toMatch(/Id="rId1"[^>]*Target="[A-Za-z]+\.xlsx"/);
    expect(await zip.file("xl/externalLinks/externalLink1.xml").async("string")).toContain('r:id="rId1"');
  });

  it("leaves a workbook without absolute paths unchanged", async () => {
    const zip = await JSZip.loadAsync(readFileSync(join(TEMPLATES, "ltd", "Sales.xlsx")));
    expect(await removeAbsolutePaths(zip)).toBe(0);
  });
});
