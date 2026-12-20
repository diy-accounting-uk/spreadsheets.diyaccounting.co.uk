#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// build-workbook-screenshots.js — Render one sheet of each product's example workbook to the image
// the product cards on the spreadsheets home page show, and the nine VAT boxes of each VAT quarter
// tab to the images Submit's VAT form shows beside its load button.
//
// Usage:
//   node app/bin/build-workbook-screenshots.js
//   node app/bin/build-workbook-screenshots.js --product taxi
//   node app/bin/build-workbook-screenshots.js --product vat-se --out docs-out/nmk7-webp
//
// Each sheet is rendered by LibreOffice to PDF and rasterised by pdftoppm, then ImageMagick trims
// the page margin, crops where a sheet runs past one page and scales the image down to MAX_WIDTH.
// A VAT shot prints the box rows alone, is framed, and is written as WebP at each of VAT_WIDTHS,
// with a JSON file that names each box's cell and each shot's VAT period.
// The figures are those of the example workbooks in examples/, never a customer's.

import { execFileSync } from "child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { dirname, join, resolve } from "path";
import { fileURLToPath } from "url";
import JSZip from "jszip";
import { format, resolveConfig } from "prettier";
import { renderSheetScreenshot } from "./build-reconciliation-pages.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..", "..");
const EXAMPLES_DIR = resolve(ROOT, "examples");
const OUT_DIR = resolve(ROOT, "web", "spreadsheets.diyaccounting.co.uk", "public", "images", "spreadsheets");

const MAX_WIDTH = 980;
const PALETTE_COLOURS = 128;

const VAT_QUARTER_SHEETS = ["VATQtr1", "VATQtr2", "VATQtr3", "VATQtr4", "VATQtr5"];
// The card on Submit's VAT form is 480 CSS pixels wide; 980 serves a high-density screen.
const VAT_WIDTHS = [480, 980];
// Rendered at 250 dpi, the box rows come out about this wide, so every width is a reduction.
const VAT_RENDER_WIDTH = 1600;
// The frame sits on a white margin round the boxes; its blue stands apart from the black cell
// borders, at 10:1 against white (a graphic needs 3:1).
const VAT_FRAME_COLOUR = "#0b3d91";
// The render copy narrows two columns, which sets the boxes about a fifth larger at each width:
// column G holds a figure of at most twelve characters, and the merged label cells B:E keep room
// for the longest label, "VAT due on purchases from other EU states".
const VAT_COLUMN_WIDTHS = { 5: 7, 7: 11 };
const EXCEL_EPOCH_MS = Date.UTC(1899, 11, 30);
const DAY_MS = 86400000;

export const WORKBOOK_SHOTS = {
  "bst": { examples: "bst-latest", file: "GB_Accounts_Basic_Sole_Trader.xlsx", sheet: "Profit & Loss Acc" },
  "se": { examples: "se-latest", file: "Financialaccounts.xlsx", sheet: "Profit & Loss Account" },
  "taxi": { examples: "taxi-latest", file: "GB_Accounts_Taxi_Driver.xlsx", sheet: "Profit & Loss Acc" },
  "ltd": { examples: "ltd-latest", file: "Financialaccounts.xlsx", sheet: "MnthP&L" },
  "payslips": { examples: "se-latest", file: "Payslips.xlsx", sheet: "Payslips", crop: "1169x440+0+50" },
  "vat-se": {
    examples: "se-latest",
    file: "Vat.xlsx",
    name: "Self Employed",
    sheets: VAT_QUARTER_SHEETS,
    printArea: "$B$9:$G$23",
    hiddenRows: [],
    boxes: { 1: "G9", 2: "G11", 3: "G13", 4: "G15", 5: "G17", 6: "G21", 7: "G23" },
  },
  "vat-ltd": {
    examples: "ltd-latest",
    file: "Vatreturns.xlsx",
    name: "Company",
    sheets: VAT_QUARTER_SHEETS,
    printArea: "$B$9:$G$36",
    hiddenRows: [24, 25, 26, 27, 28, 29, 30, 31, 32],
    boxes: { 1: "G9", 2: "G11", 3: "G13", 4: "G15", 5: "G17", 6: "G21", 7: "G23", 8: "G34", 9: "G36" },
  },
};

export function outputName(product) {
  return `diyaccounting-spreadsheets-workbook-${product}.png`;
}

function finishImage(rawPath, outPath, crop) {
  const args = [rawPath];
  if (crop) args.push("-crop", crop, "+repage");
  args.push(
    "-trim",
    "+repage",
    "-bordercolor",
    "white",
    "-border",
    "8",
    "-resize",
    `${MAX_WIDTH}x>`,
    "-colors",
    String(PALETTE_COLOURS),
    outPath,
  );
  execFileSync("magick", args, { stdio: "pipe", timeout: 60000 });
}

async function buildOne(product, outDir) {
  const shot = WORKBOOK_SHOTS[product];
  const workDir = mkdtempSync(join(tmpdir(), "workbook-shot-"));
  try {
    const rawPath = join(workDir, "raw.png");
    await renderSheetScreenshot(join(EXAMPLES_DIR, shot.examples, shot.file), shot.sheet, rawPath);
    const outPath = join(outDir, outputName(product));
    finishImage(rawPath, outPath, shot.crop);
    console.log(`  ${product}: ${shot.file} ${shot.sheet} -> ${outputName(product)}`);
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
}

export function vatShotName(product, sheet, width) {
  return `diyaccounting-spreadsheets-${product}-${sheet.toLowerCase()}-${width}.webp`;
}

function sheetPathOf(workbookXml, relsXml, sheet) {
  const tag = [...workbookXml.matchAll(/<sheet\b[^>]*\/>/g)].map((m) => m[0]).find((t) => t.includes(`name="${sheet}"`));
  if (!tag) throw new Error(`No sheet ${sheet}`);
  const rid = /r:id="([^"]+)"/.exec(tag)[1];
  const target = new RegExp(`<Relationship\\b[^>]*Id="${rid}"[^>]*Target="([^"]+)"`).exec(relsXml)[1];
  return `xl/${target.replace(/^\/?xl\//, "")}`;
}

// The quarter end the tab's G5 holds, from its cached value.
export function vatPeriodEnd(sheetXml) {
  const value = /<c r="G5"[^>]*>(?:<f[^>]*>[\s\S]*?<\/f>|<f[^>]*\/>)?<v>([0-9.]+)<\/v>/.exec(sheetXml);
  if (!value) throw new Error("No cached date in G5");
  return new Date(EXCEL_EPOCH_MS + Math.round(Number(value[1])) * DAY_MS);
}

export function vatCaption(name, sheet, periodEnd, boxCount) {
  const date = periodEnd.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  return `${name} VAT return, quarter to ${date} (tab ${sheet}): boxes 1 to ${boxCount}`;
}

// A copy of the workbook that prints the tab's box rows alone.
async function boxesOnlyCopy(sourcePath, sheet, shot, targetPath) {
  const zip = await JSZip.loadAsync(readFileSync(sourcePath));
  let workbookXml = await zip.file("xl/workbook.xml").async("string");
  const relsXml = await zip.file("xl/_rels/workbook.xml.rels").async("string");
  const sheetPath = sheetPathOf(workbookXml, relsXml, sheet);
  const index = [...workbookXml.matchAll(/<sheet\b[^>]*\/>/g)].findIndex((m) => m[0].includes(`name="${sheet}"`));
  const printArea = new RegExp(
    `(<definedName\\b[^>]*Print_Area[^>]*localSheetId="${index}"[^>]*>|<definedName\\b[^>]*localSheetId="${index}"[^>]*Print_Area[^>]*>)[^<]*`,
  );
  if (!printArea.test(workbookXml)) throw new Error(`No print area on ${sheet}`);
  workbookXml = workbookXml.replace(printArea, `$1${sheet}!${shot.printArea}`);
  zip.file("xl/workbook.xml", workbookXml);
  let sheetXml = await zip.file(sheetPath).async("string");
  const periodEnd = vatPeriodEnd(sheetXml);
  for (const row of shot.hiddenRows) {
    sheetXml = sheetXml.replace(new RegExp(`<row r="${row}"([^>]*?)(/?)>`), (_, attrs, close) => {
      return `<row r="${row}"${attrs.replace(/\s*hidden="[^"]*"/, "")} hidden="true"${close}>`;
    });
  }
  for (const [column, width] of Object.entries(VAT_COLUMN_WIDTHS)) {
    sheetXml = sheetXml.replace(new RegExp(`<col\\b[^>]*\\bmin="${column}"[^>]*\\/>`), (col) =>
      col.replace(/\bwidth="[0-9.]+"/, `width="${width}"`),
    );
  }
  zip.file(sheetPath, sheetXml);
  writeFileSync(targetPath, await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }));
  return periodEnd;
}

function frameAndWrite(rawPath, outPath, width) {
  const frame = Math.round(width / 120);
  execFileSync(
    "convert",
    [
      rawPath,
      "-resize",
      `${width - 4 * frame}x`,
      "-bordercolor",
      "white",
      "-border",
      String(frame),
      "-bordercolor",
      VAT_FRAME_COLOUR,
      "-border",
      String(frame),
      "-strip",
      "-define",
      "webp:lossless=true",
      outPath,
    ],
    { stdio: "pipe", timeout: 60000 },
  );
}

async function buildVatShots(product, outDir) {
  const shot = WORKBOOK_SHOTS[product];
  mkdirSync(outDir, { recursive: true });
  const workDir = mkdtempSync(join(tmpdir(), "vat-shot-"));
  const shots = [];
  try {
    for (const sheet of shot.sheets) {
      const copyPath = join(workDir, shot.file);
      const periodEnd = await boxesOnlyCopy(join(EXAMPLES_DIR, shot.examples, shot.file), sheet, shot, copyPath);
      const rawPath = join(workDir, `${sheet}.png`);
      await renderSheetScreenshot(copyPath, sheet, rawPath, { crop: true, widths: [VAT_RENDER_WIDTH] });
      const files = VAT_WIDTHS.map((width) => {
        const name = vatShotName(product, sheet, width);
        frameAndWrite(rawPath, join(outDir, name), width);
        return name;
      });
      const caption = vatCaption(shot.name, sheet, periodEnd, Object.keys(shot.boxes).length);
      shots.push({ sheet, periodEnd: periodEnd.toISOString().slice(0, 10), caption, files });
      console.log(`  ${product}: ${shot.file} ${sheet} -> ${files.join(", ")}`);
    }
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
  const manifest = { product, workbook: shot.file, boxes: shot.boxes, shots };
  const manifestPath = join(outDir, `${product}.json`);
  const style = await resolveConfig(manifestPath);
  writeFileSync(manifestPath, await format(JSON.stringify(manifest), { ...style, parser: "json" }));
}

async function main() {
  const flag = process.argv.indexOf("--product");
  const outFlag = process.argv.indexOf("--out");
  const outDir = outFlag > 0 ? resolve(process.argv[outFlag + 1]) : OUT_DIR;
  const products = flag > 0 ? [process.argv[flag + 1]] : Object.keys(WORKBOOK_SHOTS);
  for (const product of products) {
    if (!WORKBOOK_SHOTS[product]) throw new Error(`Unknown product ${product}`);
    if (WORKBOOK_SHOTS[product].sheets) await buildVatShots(product, outDir);
    else await buildOne(product, outDir);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
