// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// vat-flat-rate-package.test.js — a Self Employed and a Company book on the
// VAT Flat Rate Scheme, written to a package. The writers put the book's flat
// rate percentage in the templates' flat-rate marker (Self Employed Sales
// Apr!H4, Company the first Sales tab's G4), so each sales VAT cell takes
// gross x marker / 100 and the purchase VAT cells take nothing but a capital
// good's stated VAT. Recalculated in LibreOffice, the package's VAT tab
// carries every box deriveVatReturn answers: box 7 takes the capital goods,
// excluding VAT, and the reverse charge purchases (VAT Notice 700/12 section
// 4.1). The writers put a reverse charge purchase's VAT in the Purchases tab's
// own column, which adds it to boxes 1 and 4 (VAT Notice 733 paragraph 6.4).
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
import { REVERSE_CHARGE_VAT_COLUMNS } from "../lib/product-sheets/vat-rate.js";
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

function flatRateBook(product, { flat = true, reverseCharge = false } = {}) {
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
    taxRate: taxCode === "S" || taxCode === "RC" ? 0.2 : 0,
  });
  const reverseCharged = [
    trade("purchases", "2025-08-05", "5600", 1000, "RC"),
    { ...trade("purchases", "2026-05-14", "5600", 300, "RC"), "diya-gl:vatPeriodEnd": "2026-05-31" },
  ];
  let lines = [];
  for (const line of [
    trade("sales", "2025-07-10", "4000", 1200, "S"),
    trade("sales", "2025-08-12", "4000", 600, "Z"),
    trade("purchases", "2025-07-20", "5000", 240, "S"),
    trade("purchases", "2025-09-01", "5000", 300, "E"),
    trade("purchases", "2025-08-20", "5900", 2400, "S"),
  ]) {
    lines = line.sourceJournalID === "sales" ? addSaleLine(book, lines, { line }) : addPurchaseLine(book, lines, { line });
  }
  if (reverseCharge) lines = [...lines, ...reverseCharged];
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

describe.each(Object.keys(PRODUCTS))("the %s writer on a flat-rate book's reverse charge purchase", (product) => {
  const { module, rateFile, startYear, vatFile } = PRODUCTS[product];
  const { journal, straddling } = REVERSE_CHARGE_VAT_COLUMNS[product];
  const writesOf = (flat) => {
    const { book, lines } = flatRateBook(product, { flat, reverseCharge: true });
    return module.cellWrites(diyaGlToScenario(book, lines, product), startYear(rateData(rateFile)));
  };
  const cellsOf = (sheet, column) => Object.entries(sheet ?? {}).filter(([cell]) => new RegExp(`^${column}\\d+$`).test(cell));

  it("writes its VAT in the month tab's column and in the entry sheet of a period after the year, and no other row's", () => {
    const writes = writesOf(true);
    expect(cellsOf(writes["Purchases.xlsx"].Aug, journal).map(([, vat]) => vat)).toEqual([200]);
    for (const tab of ["Jul", "Sep"]) expect(cellsOf(writes["Purchases.xlsx"][tab], journal)).toEqual([]);
    expect(cellsOf(writes[vatFile].P05Y2, straddling).map(([, vat]) => vat)).toEqual([60]);
  });

  it("writes nothing there for a book on standard accounting", () => {
    expect(cellsOf(writesOf(false)["Purchases.xlsx"].Aug, journal)).toEqual([]);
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
  const { vatFile } = PRODUCTS[product];
  let derived;
  let fromPackage;
  let qtr;
  let savedDir;

  beforeAll(async () => {
    const { book, lines } = flatRateBook(product);
    const run = await recalculated(product, { book, lines });
    savedDir = run.savedDir;
    derived = await deriveVatReturn(book, lines, { periodEnd: PERIOD_END });
    fromPackage = vatReturnFromResults(book, lines, run.taxData, run.results, { periodEnd: PERIOD_END });
    qtr = quarterEnding(run.results, vatFile, PERIOD_END);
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

describeCalc.each(Object.keys(PRODUCTS))("a %s flat-rate book with a reverse charge purchase, recalculated by LibreOffice", (product) => {
  const { vatFile } = PRODUCTS[product];
  const { book, lines } = flatRateBook(product, { reverseCharge: true });
  let run;

  beforeAll(async () => {
    run = await recalculated(product, { book, lines });
  }, 600000);

  afterAll(() => {
    if (run) rmSync(run.savedDir, { recursive: true, force: true });
  });

  it.each([
    [PERIOD_END, { box1: 425, box2: 0, box3: 425, box4: 600, box5: -175, box6: 1800, box7: 3000, box8: 0, box9: 0 }],
    ["2026-06-30", { box1: 60, box2: 0, box3: 60, box4: 60, box5: 0, box6: 0, box7: 300, box8: 0, box9: 0 }],
  ])("the quarter ending %s has the same nine boxes in the workbook and in the derivation", async (periodEnd, boxes) => {
    const derived = await deriveVatReturn(book, lines, { periodEnd });
    const fromPackage = vatReturnFromResults(book, lines, run.taxData, run.results, { periodEnd });
    expect(derived.boxes).toEqual(boxes);
    expect(derived.workbookBoxes).toEqual(boxes);
    expect(derived.workbookDifference).toBeNull();
    expect(fromPackage.workbookBoxes).toEqual(boxes);
    const qtr = quarterEnding(run.results, vatFile, periodEnd);
    const printed = { box1: qtr.G9, box3: qtr.G13, box4: qtr.G15, box5: qtr.G17, box6: qtr.G21, box7: qtr.G23 };
    for (const [box, value] of Object.entries(printed)) expect(value, box).toBeCloseTo(boxes[box], 2);
  });

  it("passes the workbook's own VAT checks, and a wrong quarter of reverse charge VAT fails the boxes that take it", () => {
    const scenario = diyaGlToScenario(book, lines, product);
    const failing = (results) =>
      PRODUCTS[product].module
        .checkCompliance({ ...results }, { ...scenario, ...scenario.expected }, run.taxData, calculateExpectedTax, "2026-03-31")
        .filter((check) => !check.pass && /VAT|Vatinterface/.test(check.name))
        .map((check) => check.name);
    expect(failing(run.results)).toEqual([]);
    const sheet = `${vatFile}!Vatinterface`;
    const wrong = { ...run.results, [sheet]: { ...run.results[sheet], Q11: run.results[sheet].Q11 + 5 } };
    expect(failing(wrong)).toEqual([
      "Vatinterface Q11: quarter reverse charge VAT = its three period rows",
      "VAT Q2: box 1 (G9) = Vatinterface quarter VAT due (G11) and reverse charge VAT (Q11)",
      "VAT Q2: box 4 (G15) = Vatinterface quarter VAT reclaimed (K11) and reverse charge VAT (Q11)",
    ]);
  });

  it("reads the purchase back from the recalculated package as a reverse charge with its VAT", async () => {
    const set = await workbookSetFromDirectory(run.savedDir);
    const read = (await extractLines(set, product)).filter((line) => line.taxCode === "RC");
    expect(read).toHaveLength(1);
    expect(read[0]).toMatchObject({ sourceJournalID: "purchases", amount: 1000, taxRate: 0.2, taxAmount: 200 });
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

describe.each(Object.keys(PRODUCTS))("the flat rate marker of a %s workbook, read back", (product) => {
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

  it("written by the writer, with a reverse charge purchase and a capital good", async () => {
    const content = flatRateBook(product, { reverseCharge: true });
    const { read, sheet, derived } = await bothSides(content, PERIOD_END);
    expect(schemeOf(read.book)).toMatchObject({ scheme: true, percent: FLAT_RATE });
    expect(derived.boxes).toEqual({ box1: 425, box2: 0, box3: 425, box4: 600, box5: -175, box6: 1800, box7: 3000, box8: 0, box9: 0 });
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
