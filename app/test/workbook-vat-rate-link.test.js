// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// The first Sales month reads the book's VAT rate from Financialaccounts
// Admin!M19 through its external link, and every later month and the
// Purchases months follow it. A Company package written from a book keeps
// that formula, and a book that is not registered for VAT sets the rate to 0
// in the hub's Admin sheet, so the link, its cache and the Sales cell all
// carry 0.

import { describe, it, expect, beforeAll } from "vitest";
import JSZip from "jszip";
import { dirname, resolve } from "path";
import { fileURLToPath } from "url";

import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { saveWorkbookFiles } from "../lib/product-workbook.js";
import { buildSheetMap } from "../lib/xlsx-parts.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

const RATE_LINK = "[1]Admin!$M$19";

async function written(dir) {
  const { book, lines } = loadDiyaGlData(resolve(ROOT, dir));
  const { files } = await saveWorkbookFiles(book, lines);
  const zipOf = (name) => JSZip.loadAsync(files.find((file) => file.name === name).bytes);
  return { sales: await zipOf("Sales.xlsx"), hub: await zipOf("Financialaccounts.xlsx") };
}

async function cell(zip, sheetName, ref) {
  const xml = await zip.file((await buildSheetMap(zip)).get(sheetName)).async("string");
  const match = xml.match(new RegExp(`<c r="${ref}"[^>]*?(?:/>|>([\\s\\S]*?)</c>)`));
  const body = match?.[1] ?? "";
  return {
    formula: body.match(/<f>([^<]*)<\/f>/)?.[1].replace(/&amp;/g, "&") ?? null,
    value: body.match(/<v>([^<]*)<\/v>/) ? Number(body.match(/<v>([^<]*)<\/v>/)[1]) : null,
  };
}

// The cached copy of Admin!M19 the Sales workbook holds for its hub link.
async function linkCacheOfRate(sales) {
  const xml = await sales.file("xl/externalLinks/externalLink1.xml").async("string");
  const sheetNames = [...xml.matchAll(/<sheetName val="([^"]*)"\/>/g)].map((m) => m[1]);
  const adminId = sheetNames.indexOf("Admin");
  const block = xml.match(new RegExp(`<sheetData sheetId="${adminId}"[^>]*>([\\s\\S]*?)</sheetData>`))?.[1] ?? "";
  const value = block.match(/<cell r="M19"[^>]*>\s*<v>([^<]*)<\/v>/)?.[1];
  return value === undefined ? null : Number(value);
}

for (const { label, dir, rate } of [
  { label: "a book that is registered for VAT", dir: "examples/brickwork-pro/ltd-vat", rate: 20 },
  { label: "a book that is not registered for VAT", dir: "examples/brickwork-pro/ltd-nonvat", rate: 0 },
]) {
  describe(`the Sales VAT rate written from ${label}`, () => {
    let sales;
    let hub;
    beforeAll(async () => {
      ({ sales, hub } = await written(dir));
    }, 300000);

    it("keeps the first month's link to Financialaccounts Admin", async () => {
      expect(await cell(sales, "Apr", "G2")).toEqual({ formula: RATE_LINK, value: rate });
    });

    it(`holds ${rate} in both of the hub's Admin VAT rate cells`, async () => {
      expect((await cell(hub, "Admin", "M19")).value).toBe(rate);
      expect((await cell(hub, "Admin", "M21")).value).toBe(rate);
    });

    it(`gives the Sales workbook's cached copy of Admin!M19 as ${rate}`, async () => {
      expect(await linkCacheOfRate(sales)).toBe(rate);
    });
  });
}
