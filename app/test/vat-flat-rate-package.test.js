// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// vat-flat-rate-package.test.js — a Self Employed and a Company book on the
// VAT Flat Rate Scheme, written to a package. The writers put the book's flat
// rate percentage in the templates' flat-rate marker (Self Employed Sales
// Apr!H4, Company the first Sales tab's G4), so each sales VAT cell takes
// gross x marker / 100 and the purchase VAT cells take nothing but a capital
// good's stated VAT. Recalculated in LibreOffice, the package's VAT tab
// carries every box deriveVatReturn answers: box 7 takes the capital goods
// alone, excluding VAT (VAT Notice 700/12 section 4.1).
//
// The LibreOffice block requires LibreOffice installed (https://www.libreoffice.org/download/).

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { readFileSync, mkdtempSync, rmSync } from "fs";
import { resolve, dirname, join } from "path";
import { tmpdir } from "os";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";
import { buildNewBook } from "../lib/diya-gl-new-book.js";
import { addPurchaseLine, addSaleLine } from "../lib/diya-gl-edits.js";
import { diyaGlToScenario } from "../lib/diya-gl-loader.js";
import { deriveVatReturn, vatReturnFromResults, isoFromSerial } from "../lib/derivations/vat-return.js";
import { applyCellWrites, runMultiFileSpreadsheet, hasLibreOffice } from "../lib/spreadsheet-runner.js";
import { generateSpreadsheet } from "../lib/generator.js";
import { calculateExpectedTax } from "../lib/tax/income-tax.js";
import { validateBook } from "../lib/diya-gl-schema.js";
import { extractBook, extractLines } from "../lib/xlsx-exporter.js";
import { workbookSetFromDirectory, workbookSetFromZipBytes } from "../lib/workbook-set.js";
import JSZip from "jszip";
import * as se from "../products/se.js";
import * as ltd from "../products/ltd.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const APP_DIR = resolve(__dirname, "..");
const FLAT_RATE = 12.5;
const PERIOD_END = "2025-09-30";

const PRODUCTS = {
  se: {
    module: se,
    rateFile: "se-2025-2026.toml",
    startYear: (taxData) => new Date(taxData.tax_year.start).getUTCFullYear(),
    vatFile: "Vat.xlsx",
    salesTab: "Apr",
    markerCell: "H4",
    options: () => se.multiFileOptions(),
  },
  ltd: {
    module: ltd,
    rateFile: "ltd-2025.toml",
    startYear: (taxData) => new Date(taxData.financial_year.start).getUTCFullYear(),
    vatFile: "Vatreturns.xlsx",
    salesTab: "Apr",
    markerCell: "G4",
    options: () => ltd.multiFileOptions(3),
  },
};

const rateData = (file) => parseTOML(readFileSync(resolve(APP_DIR, "data", file), "utf8"));

function flatRateBook(product, { flat = true } = {}) {
  const book = buildNewBook(
    { product, businessName: "Flat Rate Trading", yearEnd: "2026-03-31", vatRegistered: true },
    rateData(PRODUCTS[product].rateFile),
  );
  if (flat) {
    book.entityInformation["diya-gl:vatFlatRateScheme"] = true;
    book.entityInformation["diya-gl:vatFlatRatePercent"] = FLAT_RATE;
  }
  let sequence = 0;
  const trade = (journal, postingDate, accountMainID, amount, taxCode) => ({
    entryNumber: `FLAT-${++sequence}`,
    sourceJournalID: journal,
    postingDate,
    accountMainID,
    amount,
    documentType: "invoice",
    documentReference: `INV-${sequence}`,
    detailComment: journal === "sales" ? "Customer" : "Supplier",
    taxCode,
    taxRate: taxCode === "S" ? 0.2 : 0,
  });
  let lines = [];
  for (const line of [
    trade("sales", "2025-07-10", "sales-product-a", 1200, "S"),
    trade("sales", "2025-08-12", "sales-product-a", 600, "Z"),
    trade("purchases", "2025-07-20", "stock-and-materials", 240, "S"),
    trade("purchases", "2025-09-01", "stock-and-materials", 300, "E"),
    trade("purchases", "2025-08-20", "fixed-asset-purchases", 2400, "S"),
  ]) {
    lines = line.sourceJournalID === "sales" ? addSaleLine(book, lines, { line }) : addPurchaseLine(book, lines, { line });
  }
  return { book, lines };
}

describe.each(Object.keys(PRODUCTS))("the %s writer on a flat-rate book", (product) => {
  const { module, rateFile, startYear, salesTab, markerCell } = PRODUCTS[product];
  const writesOf = (flat) => {
    const { book, lines } = flatRateBook(product, { flat });
    return module.cellWrites(diyaGlToScenario(book, lines, product), startYear(rateData(rateFile)))["Sales.xlsx"][salesTab];
  };

  it("writes the flat rate percentage into the first sales tab's marker", () => {
    expect(writesOf(true)[markerCell]).toBe(FLAT_RATE);
  });

  it("writes no marker for a book on standard accounting", () => {
    expect(writesOf(false)?.[markerCell]).toBeUndefined();
  });
});

const describeCalc = hasLibreOffice() ? describe : describe.skip;

// The product's templates with the year's rates in them.
async function templatesFor(product) {
  const { rateFile } = PRODUCTS[product];
  const PRODUCT_DIR = resolve(APP_DIR, "templates", product);
  const taxData = rateData(rateFile);
  const productMeta = parseTOML(readFileSync(resolve(PRODUCT_DIR, "meta.toml"), "utf8"));
  const fileBuffers = {};
  for (const templateFile of productMeta.template.files) {
    const templateBuffer = readFileSync(resolve(PRODUCT_DIR, templateFile));
    const sheetsConfig = productMeta.sheets?.[templateFile.replace(".xlsx", "").replace(".docx", "").toLowerCase()];
    fileBuffers[templateFile] =
      sheetsConfig && Object.keys(sheetsConfig).length > 0
        ? await generateSpreadsheet(templateBuffer, taxData, sheetsConfig)
        : templateBuffer;
  }
  return { fileBuffers, taxData };
}

const writesFor = (product, { book, lines }) =>
  PRODUCTS[product].module.cellWrites(
    diyaGlToScenario(book, lines, product),
    PRODUCTS[product].startYear(rateData(PRODUCTS[product].rateFile)),
  );

// Writes a book to its product's templates and recalculates the package.
// byHand changes the writes to what a person types.
async function recalculated(product, { book, lines, byHand = (writes) => writes }) {
  const { module, options } = PRODUCTS[product];
  const { fileBuffers, taxData } = await templatesFor(product);
  const savedDir = mkdtempSync(join(tmpdir(), `vat-flat-rate-${product}-`));
  const results = await runMultiFileSpreadsheet(
    fileBuffers,
    byHand(writesFor(product, { book, lines })),
    module.standardReads(),
    "Financialaccounts.xlsx",
    { ...options(), saveRecalculatedTo: savedDir },
  );
  return { taxData, results, savedDir };
}

const quarterEnding = (results, vatFile, periodEnd) =>
  [1, 2, 3, 4, 5].map((q) => results[`${vatFile}!VATQtr${q}`]).find((s) => s && isoFromSerial(s.G5) === periodEnd);

describeCalc.each(Object.keys(PRODUCTS))("a %s flat-rate book recalculated by LibreOffice", (product) => {
  const { module, rateFile, startYear, vatFile, options } = PRODUCTS[product];
  const PRODUCT_DIR = resolve(APP_DIR, "templates", product);
  let derived;
  let fromPackage;
  let qtr;
  let savedDir;

  beforeAll(async () => {
    const taxData = rateData(rateFile);
    const { book, lines } = flatRateBook(product);
    const productMeta = parseTOML(readFileSync(resolve(PRODUCT_DIR, "meta.toml"), "utf8"));
    const fileBuffers = {};
    for (const templateFile of productMeta.template.files) {
      const templateBuffer = readFileSync(resolve(PRODUCT_DIR, templateFile));
      const sheetsConfig = productMeta.sheets?.[templateFile.replace(".xlsx", "").replace(".docx", "").toLowerCase()];
      fileBuffers[templateFile] =
        sheetsConfig && Object.keys(sheetsConfig).length > 0
          ? await generateSpreadsheet(templateBuffer, taxData, sheetsConfig)
          : templateBuffer;
    }
    savedDir = mkdtempSync(join(tmpdir(), `vat-flat-rate-${product}-`));
    const scenario = diyaGlToScenario(book, lines, product);
    const results = await runMultiFileSpreadsheet(
      fileBuffers,
      module.cellWrites(scenario, startYear(taxData)),
      module.standardReads(),
      "Financialaccounts.xlsx",
      { ...options(), saveRecalculatedTo: savedDir },
    );
    derived = await deriveVatReturn(book, lines, { periodEnd: PERIOD_END });
    fromPackage = vatReturnFromResults(book, lines, taxData, results, { periodEnd: PERIOD_END });
    qtr = [1, 2, 3, 4, 5].map((q) => results[`${vatFile}!VATQtr${q}`]).find((s) => s && isoFromSerial(s.G5) === PERIOD_END);
  }, 600000);

  afterAll(() => {
    if (savedDir) rmSync(savedDir, { recursive: true, force: true });
  });

  it("files every box the derivation files, and the derivation names no difference", () => {
    expect(fromPackage.workbookBoxes).toEqual(derived.workbookBoxes);
    expect(derived.boxes).toEqual(derived.workbookBoxes);
    expect(derived.workbookDifference).toBeNull();
  });

  it("files box 1 as the flat rate of the VAT-inclusive turnover", () => {
    expect(derived.boxes.box1).toBeCloseTo(((1200 + 600) * FLAT_RATE) / 100, 2);
    expect(qtr.G9).toBeCloseTo(derived.boxes.box1, 2);
  });

  it("reclaims the capital good's VAT in box 4", () => {
    expect(derived.boxes.box4).toBeCloseTo(400, 2);
    expect(qtr.G15).toBeCloseTo(derived.boxes.box4, 2);
    expect(qtr.G17).toBeCloseTo(derived.boxes.box5, 2);
  });

  it("files box 6 as the VAT-inclusive turnover", () => {
    expect(Math.round(qtr.G21)).toBe(derived.boxes.box6);
  });

  it("files box 7 as the capital good alone, excluding VAT", () => {
    expect(derived.boxes.box7).toBe(2000);
    expect(Math.round(qtr.G23)).toBe(2000);
  });
});

// ── Reading a workbook back ──────────────────────────────────────────────

async function bookFrom(set, product) {
  const lines = await extractLines(set, product);
  return { book: await extractBook(set, product, lines, PRODUCTS[product].module.CELL_MAP), lines };
}

// The package as the writer leaves it, before any program opens and
// recalculates it: every later tab's marker still holds the template's nil.
async function asWritten(product, content, markers = {}) {
  const { fileBuffers } = await templatesFor(product);
  const writes = writesFor(product, content);
  for (const [tab, marker] of Object.entries(markers)) {
    writes["Sales.xlsx"][tab] = { ...writes["Sales.xlsx"][tab], [PRODUCTS[product].markerCell]: marker };
  }
  const zip = new JSZip();
  for (const [file, bytes] of Object.entries(fileBuffers)) {
    if (file.endsWith(".xlsx")) zip.file(file, writes[file] ? await applyCellWrites(bytes, writes[file]) : bytes);
  }
  return workbookSetFromZipBytes(await zip.generateAsync({ type: "uint8array" }));
}

const schemeOf = ({ entityInformation }) => ({
  registered: entityInformation["diya-gl:vatRegistered"],
  scheme: entityInformation["diya-gl:vatFlatRateScheme"],
  percent: entityInformation["diya-gl:vatFlatRatePercent"],
  periods: entityInformation["diya-gl:vatFlatRatePeriods"],
});

describe.each(Object.keys(PRODUCTS))("the flat rate marker of a %s workbook, read back", { timeout: 60000 }, (product) => {
  const read = async (content, markers) => bookFrom(await asWritten(product, content, markers), product);

  it("gives the scheme and its percentage, from a workbook no program has recalculated", async () => {
    const { book } = await read(flatRateBook(product));
    expect(schemeOf(book)).toEqual({ registered: true, scheme: true, percent: FLAT_RATE, periods: undefined });
  });

  it("gives no scheme for a business on standard accounting", async () => {
    const { book } = await read(flatRateBook(product, { flat: false }));
    expect(schemeOf(book)).toEqual({ registered: true, scheme: undefined, percent: undefined, periods: undefined });
  });

  it.each([
    ["the first-year discount ends", { Apr: 11.5, Oct: 12.5 }, [["2025-04-01", 11.5], ["2025-10-01", 12.5]]], // prettier-ignore
    ["the business joins", { Jul: 9 }, [["2025-04-01", 0], ["2025-07-01", 9]]], // prettier-ignore
    ["the business leaves", { Apr: 9, Jan: 0 }, [["2025-04-01", 9], ["2026-01-01", 0]]], // prettier-ignore
  ])("dates the change when %s", async (_, markers, periods) => {
    const { book } = await read(flatRateBook(product, { flat: false }), markers);
    expect(schemeOf(book)).toEqual({
      registered: true,
      scheme: true,
      percent: undefined,
      periods: periods.map(([from, rate]) => ({ from, percent: rate })),
    });
    expect(validateBook(book)).toEqual({ valid: true, errors: [] });
  });

  it.each([
    ["words", "yes"],
    ["a percent sign's fraction", 0.125],
    ["more than HMRC's highest", 20],
  ])("refuses the return when the marker holds %s", async (_, marker) => {
    const { book, lines } = await read(flatRateBook(product, { flat: false }), { Apr: marker });
    expect(schemeOf(book)).toEqual({ registered: true, scheme: true, percent: undefined, periods: undefined });
    await expect(deriveVatReturn(book, lines, { periodEnd: PERIOD_END })).rejects.toThrow("states no flat rate percentage");
  });
});

describeCalc.each(Object.keys(PRODUCTS))("a %s flat-rate workbook and the book read from it file the same return", (product) => {
  const { vatFile, markerCell } = PRODUCTS[product];
  const dirs = [];
  afterAll(() => dirs.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

  // Every box the VAT tab prints, beside the return the read-back book gives.
  async function bothSides(content, periodEnd) {
    const run = await recalculated(product, content);
    dirs.push(run.savedDir);
    const read = await bookFrom(await workbookSetFromDirectory(run.savedDir), product);
    const qtr = quarterEnding(run.results, vatFile, periodEnd);
    const sheet = { box1: qtr.G9, box3: qtr.G13, box4: qtr.G15, box5: qtr.G17, box6: Math.round(qtr.G21), box7: Math.round(qtr.G23) };
    return { read, sheet, derived: await deriveVatReturn(read.book, read.lines, { periodEnd }) };
  }

  it("written by the writer, with a capital good", async () => {
    const content = flatRateBook(product);
    const { read, sheet, derived } = await bothSides(content, PERIOD_END);
    expect(schemeOf(read.book)).toMatchObject({ scheme: true, percent: FLAT_RATE });
    expect(derived.boxes).toEqual({ box1: 225, box2: 0, box3: 225, box4: 400, box5: -175, box6: 1800, box7: 2000, box8: 0, box9: 0 });
    expect(derived.boxes).toEqual((await deriveVatReturn(content.book, content.lines, { periodEnd: PERIOD_END })).boxes);
    for (const [box, value] of Object.entries(sheet)) expect(value, box).toBeCloseTo(derived.boxes[box], 2);
    expect(derived.scheme).toBe("flat-rate");
  }, 600000);

  it("filled in by hand, with the first-year discount ending inside the quarter", async () => {
    const content = flatRateBook(product, { flat: false });
    // A person types the marker, and has no account code column to fill.
    const byHand = (writes) => {
      for (const file of ["Sales.xlsx", "Purchases.xlsx"]) {
        for (const cells of Object.values(writes[file])) {
          for (const cell of Object.keys(cells)) if (/^BZ\d+$/.test(cell)) delete cells[cell];
        }
      }
      // A zero-rated sale and an exempt purchase keep the sheet's formula on the scheme.
      const sales = writes["Sales.xlsx"];
      const vatColumn = markerCell[0];
      for (const file of ["Sales.xlsx", "Purchases.xlsx"]) {
        for (const cells of Object.values(writes[file])) delete cells[`${vatColumn}5`];
      }
      sales.Apr = { ...sales.Apr, [markerCell]: 11.5 };
      sales.Aug = { ...sales.Aug, [markerCell]: 12.5 };
      return writes;
    };
    const { read, sheet, derived } = await bothSides({ ...content, byHand }, PERIOD_END);
    expect(schemeOf(read.book).periods).toEqual([
      { from: "2025-04-01", percent: 11.5 },
      { from: "2025-08-01", percent: 12.5 },
    ]);
    // 1,200 in July at 11.5% and 600 in August at 12.5%.
    expect(sheet.box1).toBeCloseTo(213, 2);
    expect(derived.boxes.box1).toBe(213);
    expect(derived.boxes.box6).toBe(1800);
    expect(sheet.box6).toBe(1800);
    expect(derived.notes[0]).toContain("at 11.5% and then 12.5%");
  }, 600000);

  it("written from a book whose percentage changes, and read back as that book", async () => {
    const content = flatRateBook(product);
    const periods = [
      { from: "2025-04-01", percent: 11.5 },
      { from: "2025-08-01", percent: 12.5 },
    ];
    delete content.book.entityInformation["diya-gl:vatFlatRatePercent"];
    content.book.entityInformation["diya-gl:vatFlatRatePeriods"] = periods;
    const { read, sheet, derived } = await bothSides(content, PERIOD_END);
    expect(schemeOf(read.book)).toEqual({ registered: true, scheme: true, percent: undefined, periods });
    const fromBook = await deriveVatReturn(content.book, content.lines, { periodEnd: PERIOD_END });
    expect(fromBook.boxes).toMatchObject({ box1: 213, box4: 400, box6: 1800, box7: 2000 });
    expect(fromBook.workbookDifference).toBeNull();
    expect(derived.boxes).toEqual(fromBook.boxes);
    for (const [box, value] of Object.entries(sheet)) expect(value, box).toBeCloseTo(fromBook.boxes[box], 2);
  }, 600000);

  it("joining inside the year: a quarter before it is standard, and one after it is on the scheme", async () => {
    const content = flatRateBook(product);
    delete content.book.entityInformation["diya-gl:vatFlatRatePercent"];
    content.book.entityInformation["diya-gl:vatFlatRatePeriods"] = [
      { from: "2025-04-01", percent: 0 },
      { from: "2025-10-01", percent: FLAT_RATE },
    ];
    content.lines = [
      ...content.lines,
      { ...content.lines[0], entryNumber: "FLAT-LATE", postingDate: "2025-11-03", amount: 2400, documentReference: "INV-LATE" },
    ];
    const { read, sheet, derived } = await bothSides(content, PERIOD_END);
    expect(derived.scheme).toBe("standard");
    expect(sheet.box1).toBeCloseTo(derived.boxes.box1, 2);
    const after = await deriveVatReturn(read.book, read.lines, { periodEnd: "2025-12-31" });
    expect(after.scheme).toBe("flat-rate");
    expect(after.boxes).toMatchObject({ box1: 300, box4: 0, box6: 2400, box7: 0 });
  }, 600000);
});
