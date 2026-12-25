#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// build-workbook-screenshots.js — Render one sheet of each product's example workbook to the image
// the product cards on the spreadsheets home page show, and the nine VAT boxes of each VAT quarter
// tab and the profit and loss tab of each sole trader product to the images Submit's VAT and Income
// Tax forms show beside their load buttons.
//
// Usage:
//   node app/bin/build-workbook-screenshots.js
//   node app/bin/build-workbook-screenshots.js --product taxi
//   node app/bin/build-workbook-screenshots.js --product vat-se --out docs-out/nmk7-webp
//   node app/bin/build-workbook-screenshots.js --product itsa-se --out docs-out/nmk7-webp
//
// Each sheet is rendered by LibreOffice to PDF and rasterised by pdftoppm, then ImageMagick trims
// the page margin, crops where a sheet runs past one page and scales the image down to MAX_WIDTH.
// A VAT shot prints the box rows alone, each with a short label, is framed, and is written as WebP at each of VAT_WIDTHS,
// with a JSON file that names each box's cell and each shot's VAT period. An Income Tax shot is
// framed and written the same way, with a JSON file that names the cells its figures come from.
// The figures are those of the example workbooks in examples/, never a customer's.

import { execFileSync } from "child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { dirname, join, resolve } from "path";
import { fileURLToPath } from "url";
import JSZip from "jszip";
import { format, resolveConfig } from "prettier";
import { renderSheetScreenshot } from "./build-reconciliation-pages.js";
import { loadSharedStrings, readCellValue } from "../lib/xlsx-parts.js";
import { QUARTER_MONTH_COLUMNS, QUARTERLY_PROFIT_AND_LOSS_ROWS } from "../lib/calculators/se-derivations.js";
import sa103Mapping from "../data/hmrc/sa103-mtd-mapping.json" with { type: "json" };
import singleFileMapping from "../data/hmrc/sa103-single-file-mapping.json" with { type: "json" };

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
// The picture is scaled to a set width, so the narrower the columns, the larger its words. In the
// render copy the merged label cells B:E hold the longest of the short labels and column G a
// figure of at most ten characters, which sets the words at 20 pixels in the 480 picture.
const VAT_COLUMN_WIDTHS = { 2: 8, 3: 5, 5: 6, 7: 10.5 };
// The space in points between one box's row and the next.
const VAT_ROW_GAP = 4;
const VAT_ROW_HEIGHT = 15;
// The tab's label for each box, in the fewest words that still name the figure.
const VAT_SHORT_LABELS = {
  "VAT due on sales": "VAT due on sales",
  "VAT due on purchases from other EU states": "VAT due on EU purchases",
  "Total VAT due": "Total VAT due",
  "VAT reclaimed on purchases": "VAT reclaimed on purchases",
  "Net VAT to be PAID to HMRC": "Net VAT to pay",
  "Net VAT to be RECLAIMED from HMRC": "Net VAT to reclaim",
  "Total value of sales excluding VAT": "Sales excluding VAT",
  "Total value of sales including VAT": "Sales including VAT",
  "Total value of purchases excluding VAT": "Purchases excluding VAT",
  "Goods supplied to EU states excluding VAT": "Goods supplied to the EU",
  "Goods acquired from EU states excluding VAT": "Goods acquired from the EU",
};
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
    boxes: { 1: "G9", 2: "G11", 3: "G13", 4: "G15", 5: "G17", 6: "G21", 7: "G23" },
  },
  "vat-ltd": {
    examples: "ltd-latest",
    file: "Vatreturns.xlsx",
    name: "Company",
    sheets: VAT_QUARTER_SHEETS,
    printArea: "$B$9:$G$36",
    boxes: { 1: "G9", 2: "G11", 3: "G13", 4: "G15", 5: "G17", 6: "G21", 7: "G23", 8: "G34", 9: "G36" },
  },
  // Each print area holds the labels, the year's total and the three months of the first quarter, from
  // the headings to the profit. It leaves out the later months, the forecast under the profit, the
  // VitalTax summary on the Basic Sole Trader tab and the vehicle cost notice on the Taxi Driver tab.
  "itsa-se": {
    examples: "se-latest",
    file: "Financialaccounts.xlsx",
    income: "se",
    sheets: ["Profit & Loss Account"],
    printArea: "$A$2:$E$39",
    columnWidths: { 1: 27.5, 2: 8, 3: 6.8 },
  },
  "itsa-bst": {
    examples: "bst-latest",
    file: "GB_Accounts_Basic_Sole_Trader.xlsx",
    income: "bst",
    sheets: ["Profit & Loss Acc"],
    printArea: "$A$1:$F$24",
    columnWidths: { 1: 19.5, 3: 8.5, 4: 8 },
  },
  "itsa-taxi": {
    examples: "taxi-latest",
    file: "GB_Accounts_Taxi_Driver.xlsx",
    income: "taxi",
    sheets: ["Profit & Loss Acc"],
    printArea: "$A$2:$E$23",
    columnWidths: { 1: 21, 2: 8, 3: 6.8, 4: 6.8 },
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
  const sheetSlug = sheet
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-");
  return `diyaccounting-spreadsheets-${product}-${sheetSlug}-${width}.webp`;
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

export function vatShortLabel(label) {
  const short = VAT_SHORT_LABELS[label.replace(/\s+/g, " ").trim()];
  if (!short) throw new Error(`No short label for "${label}"`);
  return short;
}

// The box rows of a VAT tab at one height, a narrow gap above each but the first, and every other
// row hidden.
export function vatRowLayout(boxes) {
  const boxRows = Object.values(boxes).map((cell) => Number(cell.slice(1)));
  const layout = new Map();
  for (let row = Math.min(...boxRows); row <= Math.max(...boxRows); row++) {
    if (boxRows.includes(row)) layout.set(row, VAT_ROW_HEIGHT);
    else layout.set(row, boxRows.includes(row + 1) ? VAT_ROW_GAP : 0);
  }
  return layout;
}

function setRowHeight(sheetXml, row, height) {
  const size = height === 0 ? 'hidden="true"' : `ht="${height}" customHeight="true"`;
  const existing = new RegExp(`<row r="${row}"([^>]*?)(/?)>`);
  if (existing.test(sheetXml)) {
    return sheetXml.replace(existing, (_, attrs, close) => {
      return `<row r="${row}"${attrs.replace(/\s*\b(?:hidden|ht|customHeight)="[^"]*"/g, "")} ${size}${close}>`;
    });
  }
  const next = [...sheetXml.matchAll(/<row r="(\d+)"/g)].find((match) => Number(match[1]) > row);
  if (!next) throw new Error(`No row after row ${row}`);
  return `${sheetXml.slice(0, next.index)}<row r="${row}" ${size}/>${sheetXml.slice(next.index)}`;
}

function cellPattern(cell) {
  return new RegExp(`<c r="${cell}"([^>]*?)(?:/>|>[\\s\\S]*?</c>)`);
}

function styleOf(sheetXml, cell) {
  return / s="(\d+)"/.exec(cellPattern(cell).exec(sheetXml)[1])[1];
}

// The stylesheet with one cell style's text set one step in from the cell's left border.
export function indentCellStyle(stylesXml, style) {
  let index = -1;
  return stylesXml.replace(/<cellXfs\b[\s\S]*?<\/cellXfs>/, (block) =>
    block.replace(/<xf\b[^>]*?(?:\/>|>[\s\S]*?<\/xf>)/g, (xf) => {
      index += 1;
      if (index !== Number(style)) return xf;
      if (!/<alignment\b[^>]*\bhorizontal="[^"]*"[^>]*\bindent="\d+"/.test(xf)) throw new Error(`No indent on cell style ${style}`);
      return xf.replace(/\bhorizontal="[^"]*"/, 'horizontal="left"').replace(/\bindent="\d+"/, 'indent="1"');
    }),
  );
}

// The sheet with new widths, each named by the first column of the <col> range that it sets.
export function withColumnWidths(sheetXml, widths) {
  return Object.entries(widths).reduce((xml, [column, width]) => {
    const range = new RegExp(`<col\\b[^>]*\\bmin="${column}"[^>]*\\/>`);
    if (!range.test(xml)) throw new Error(`No column range starts at column ${column}`);
    return xml.replace(range, (col) => col.replace(/\bwidth="[0-9.]+"/, `width="${width}"`));
  }, sheetXml);
}

// A copy of the workbook that prints the tab's box rows alone, each with its short label. Boxes 8
// and 9 have no border round their figure on the tab, so they take box 1's.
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
  const sharedStrings = await loadSharedStrings(zip);
  const figureStyle = styleOf(sheetXml, shot.boxes[1]);
  let stylesXml = await zip.file("xl/styles.xml").async("string");
  for (const [box, cell] of Object.entries(shot.boxes)) {
    const labelCell = `B${cell.slice(1)}`;
    const label = vatShortLabel(String(readCellValue(sheetXml, labelCell, sharedStrings)));
    const labelStyle = styleOf(sheetXml, labelCell);
    stylesXml = indentCellStyle(stylesXml, labelStyle);
    sheetXml = sheetXml.replace(cellPattern(labelCell), `<c r="${labelCell}" s="${labelStyle}" t="inlineStr"><is><t>${label}</t></is></c>`);
    if (box === "8" || box === "9") {
      sheetXml = sheetXml.replace(new RegExp(`(<c r="${cell}"[^>]*? s=")\\d+"`), `$1${figureStyle}"`);
    }
  }
  for (const [row, height] of vatRowLayout(shot.boxes)) sheetXml = setRowHeight(sheetXml, row, height);
  sheetXml = withColumnWidths(sheetXml, VAT_COLUMN_WIDTHS);
  zip.file(sheetPath, sheetXml);
  zip.file("xl/styles.xml", stylesXml);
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

// A copy of the workbook whose tab prints shot.printArea, added when the tab has none, at shot.columnWidths.
async function printAreaCopy(sourcePath, sheet, { printArea, columnWidths }, targetPath) {
  const zip = await JSZip.loadAsync(readFileSync(sourcePath));
  let workbookXml = await zip.file("xl/workbook.xml").async("string");
  const index = [...workbookXml.matchAll(/<sheet\b[^>]*\/>/g)].findIndex((m) => m[0].includes(`name="${sheet.replace(/&/g, "&amp;")}"`));
  if (index < 0) throw new Error(`No sheet ${sheet}`);
  const quoted = `&apos;${sheet.replace(/&/g, "&amp;")}&apos;!${printArea}`;
  const existing = new RegExp(
    `(<definedName\\b[^>]*name="_xlnm\\.Print_Area"[^>]*localSheetId="${index}"[^>]*>|<definedName\\b[^>]*localSheetId="${index}"[^>]*name="_xlnm\\.Print_Area"[^>]*>)[^<]*`,
  );
  if (existing.test(workbookXml)) workbookXml = workbookXml.replace(existing, `$1${quoted}`);
  else if (workbookXml.includes("<definedNames>")) {
    workbookXml = workbookXml.replace(
      "<definedNames>",
      `<definedNames><definedName name="_xlnm.Print_Area" localSheetId="${index}">${quoted}</definedName>`,
    );
  } else {
    workbookXml = workbookXml.replace(
      "</sheets>",
      `</sheets><definedNames><definedName name="_xlnm.Print_Area" localSheetId="${index}">${quoted}</definedName></definedNames>`,
    );
  }
  zip.file("xl/workbook.xml", workbookXml);
  const relsXml = await zip.file("xl/_rels/workbook.xml.rels").async("string");
  const sheetPath = sheetPathOf(workbookXml, relsXml, sheet.replace(/&/g, "&amp;"));
  zip.file(sheetPath, withColumnWidths(await zip.file(sheetPath).async("string"), columnWidths));
  writeFileSync(targetPath, await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }));
}

// The cells the Income Tax figures come from: the quarterly update's and the annual submission's.
export function incomeTaxCells(income) {
  if (income === "se") {
    return {
      quarterly: {
        sheet: "Profit & Loss Account",
        quarterColumns: QUARTER_MONTH_COLUMNS,
        rows: QUARTERLY_PROFIT_AND_LOSS_ROWS,
      },
      annual: sa103Mapping.boxes
        .filter((entry) => entry.form === "SA103F" && entry.route === "annual" && entry.field && entry.cell)
        .map(({ box, field, cell }) => ({ box, field, cell })),
    };
  }
  const mapping = singleFileMapping.products[income];
  if (!mapping) throw new Error(`No Income Tax mapping for ${income}`);
  return {
    quarterly: {
      sheet: "Profit & Loss Acc",
      fields: mapping.quarterly.filter(({ chart }) => !chart).map(({ field, cells }) => ({ field, cells })),
    },
    // A car bought in the year at the special rate splits SE Short!O80: its own allowance comes off
    // the Fixed Assets sheet's cars block, and the main pool is the rest.
    annual: mapping.annual.map(({ box, field, cell, specialRatePool, lessSpecialRatePool }) => {
      if (specialRatePool) return { box, field, cell: null, part: "the special rate part of SE Short!O80" };
      if (lessSpecialRatePool) return { box, field, cell: `SE Short!${cell}`, part: "less its special rate part" };
      return { box, field, cell: `SE Short!${cell}` };
    }),
  };
}

async function buildIncomeTaxShot(product, outDir) {
  const shot = WORKBOOK_SHOTS[product];
  const [sheet] = shot.sheets;
  mkdirSync(outDir, { recursive: true });
  const workDir = mkdtempSync(join(tmpdir(), "itsa-shot-"));
  let files;
  try {
    const sourcePath = join(EXAMPLES_DIR, shot.examples, shot.file);
    const copyPath = join(workDir, shot.file);
    await printAreaCopy(sourcePath, sheet, shot, copyPath);
    const rawPath = join(workDir, "page.png");
    await renderSheetScreenshot(copyPath, sheet, rawPath, { crop: true, widths: [VAT_RENDER_WIDTH] });
    files = VAT_WIDTHS.map((width) => {
      const name = vatShotName(product, sheet, width);
      frameAndWrite(rawPath, join(outDir, name), width);
      return name;
    });
    console.log(`  ${product}: ${shot.file} ${sheet} -> ${files.join(", ")}`);
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
  const manifest = { product, workbook: shot.file, sheet, files, ...incomeTaxCells(shot.income) };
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
    if (WORKBOOK_SHOTS[product].income) await buildIncomeTaxShot(product, outDir);
    else if (WORKBOOK_SHOTS[product].sheets) await buildVatShots(product, outDir);
    else await buildOne(product, outDir);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
