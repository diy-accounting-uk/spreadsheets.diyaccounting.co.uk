// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// A sample book stays a sample book through every way it is saved and opened
// again: the diya-gl JSON and zip keep the diya-gl:sample table, and a written
// workbook carries it in its custom document properties for the reader.

import { describe, it, expect } from "vitest";
import { mkdtempSync, readFileSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join, resolve, dirname } from "path";
import { fileURLToPath } from "url";
import JSZip from "jszip";
import { parse as parseTOML } from "smol-toml";

import { sampleBook } from "../lib/diya-gl-sample-book.js";
import { readBookSource, writeBookJson, writeDiyaGlZip } from "../lib/diya-gl-interchange.js";
import { TOOLS, createSession, loadIntoSession } from "../lib/mcp/diya-gl-tools.js";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { sampleMarkerOf, withSampleMarker } from "../lib/workbook-sample-marker.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const rateData = (name) => parseTOML(readFileSync(join(ROOT, "app", "data", `${name}.toml`), "utf8"));

async function viaWorkbook(book, lines, name) {
  const session = createSession();
  loadIntoSession(session, book, lines);
  const saved = await TOOLS.save_workbook.handler(session, { format: "zip" });
  const zipPath = join(mkdtempSync(join(tmpdir(), "sample-marker-")), `${name}.zip`);
  writeFileSync(zipPath, Buffer.from(saved.base64, "base64"));
  const reopened = createSession();
  await TOOLS.extract_book.handler(reopened, { path: zipPath });
  return reopened.book;
}

describe("a sample book saved and opened again", () => {
  const marlow = sampleBook("marlow-joinery", "2026-09-30", rateData("ltd-2026"));
  const marker = { scenario: "marlow-joinery", asOf: "2026-09-30" };

  it("keeps diya-gl:sample through the diya-gl JSON file", async () => {
    const text = writeBookJson(marlow.book, marlow.lines);
    const read = await readBookSource(new TextEncoder().encode(text), "marlow-joinery-diya-gl.json");
    expect(read.book["diya-gl:sample"]).toEqual(marker);
  });

  it("keeps diya-gl:sample through the diya-gl zip", async () => {
    const bytes = await writeDiyaGlZip({ book: marlow.book, lines: marlow.lines, report: {} });
    const read = await readBookSource(bytes, "marlow-joinery-diya-gl.zip");
    // book.toml gives asOf back as a TOML date; the hand-off sends the table as JSON.
    expect(JSON.parse(JSON.stringify(read.book["diya-gl:sample"]))).toEqual(marker);
  });

  it.each([
    ["marlow-joinery", "2026-09-30", "ltd-2026"],
    ["priya-shah-photography", "2026-12-31", "se-2026-2027"],
    ["cheese-shop-l1", "2026-09-30", null],
    ["cheese-shop-l8", "2026-09-30", null],
  ])(
    "keeps diya-gl:sample through the %s workbook package",
    async (scenario, asOf, rates) => {
      const { book, lines } = sampleBook(scenario, asOf, rates ? rateData(rates) : undefined);
      expect((await viaWorkbook(book, lines, scenario))["diya-gl:sample"]).toEqual({ scenario, asOf });
    },
    240000,
  );

  it("an ordinary book's workbook reads back with no diya-gl:sample", async () => {
    const { book, lines } = loadDiyaGlData(join(ROOT, "examples", "cheese-shop", "l1"));
    expect((await viaWorkbook(book, lines, "l1"))["diya-gl:sample"]).toBeUndefined();
  }, 240000);
});

describe("the workbook's custom property", () => {
  it("replaces an earlier marker and keeps the part declared once", async () => {
    const zip = new JSZip();
    zip.file("[Content_Types].xml", '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"></Types>');
    zip.file("_rels/.rels", '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>');
    const bare = await zip.generateAsync({ type: "uint8array" });
    const once = await withSampleMarker(bare, { scenario: "marlow-joinery", asOf: "2026-09-30" });
    const twice = await withSampleMarker(once, { scenario: "marlow-joinery", asOf: "2026-10-31" });
    const read = await JSZip.loadAsync(twice);
    expect(await sampleMarkerOf(read)).toEqual({ scenario: "marlow-joinery", asOf: "2026-10-31" });
    const custom = await read.file("docProps/custom.xml").async("string");
    expect(custom.match(/name="diya-gl:sample"/g)).toHaveLength(1);
    expect((await read.file("[Content_Types].xml").async("string")).match(/docProps\/custom\.xml/g)).toHaveLength(1);
    expect((await read.file("_rels/.rels").async("string")).match(/custom-properties/g)).toHaveLength(1);
  });

  it("reads no marker from a workbook without one", async () => {
    expect(await sampleMarkerOf(new JSZip())).toBeNull();
  });
});
