// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// A workbook names the folder it was last saved in twice over: each external
// link's alternate URL (xxl21:alternateUrls, with a relationship to the
// absolute path) and the workbook's own x15ac:absPath. Neither resolves on
// the machine that opens a written file, and an external link's relative
// target is the one that finds its sibling. The Company templates carry
// neither, and the writer removes both from whatever template it is given.

import { describe, it, expect, beforeAll } from "vitest";
import JSZip from "jszip";
import { readdirSync, readFileSync } from "fs";
import { dirname, join, resolve } from "path";
import { fileURLToPath } from "url";

import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { removeAbsolutePaths } from "../lib/link-caches.js";
import { savePackageZip, saveWorkbookFiles } from "../lib/product-workbook.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const LTD_TEMPLATES = join(ROOT, "app", "templates", "ltd");
const SE_TEMPLATES = join(ROOT, "app", "templates", "se");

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

describe("the Company templates", () => {
  for (const name of readdirSync(LTD_TEMPLATES)
    .filter((file) => file.endsWith(".xlsx"))
    .sort()) {
    it(`${name} carries no absolute path`, async () => {
      expect(await absolutePathsIn(await JSZip.loadAsync(readFileSync(join(LTD_TEMPLATES, name))))).toEqual([]);
    });
  }
});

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

describe("a Self Employed package, whose templates still carry their authors' paths", () => {
  it("is written without them", async () => {
    const template = await JSZip.loadAsync(readFileSync(join(SE_TEMPLATES, "Bank.xlsx")));
    expect(await absolutePathsIn(template)).not.toEqual([]);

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
    const zip = await JSZip.loadAsync(readFileSync(join(SE_TEMPLATES, "Bank.xlsx")));
    const relsPath = "xl/externalLinks/_rels/externalLink1.xml.rels";
    const before = await zip.file(relsPath).async("string");
    expect(before).toMatch(/Id="rId2"[^>]*TargetMode="External"/);

    expect(await removeAbsolutePaths(zip)).toBeGreaterThan(1);
    expect(await absolutePathsIn(zip)).toEqual([]);
    const after = await zip.file(relsPath).async("string");
    expect(after).not.toContain('Id="rId2"');
    expect(after).toMatch(/Id="rId1"[^>]*Target="[A-Za-z]+\.xlsx"/);
    expect(await zip.file("xl/externalLinks/externalLink1.xml").async("string")).toContain('r:id="rId1"');
  });

  it("leaves a workbook without absolute paths unchanged", async () => {
    const zip = await JSZip.loadAsync(readFileSync(join(LTD_TEMPLATES, "Sales.xlsx")));
    expect(await removeAbsolutePaths(zip)).toBe(0);
  });
});
