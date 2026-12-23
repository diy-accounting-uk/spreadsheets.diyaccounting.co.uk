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
import { runMultiFileSpreadsheet, hasLibreOffice } from "../lib/spreadsheet-runner.js";
import { generateSpreadsheet } from "../lib/generator.js";
import { REVERSE_CHARGE_VAT_COLUMNS } from "../lib/product-sheets/vat-rate.js";
import { calculateExpectedTax } from "../lib/tax/income-tax.js";
import { extractLines } from "../lib/xlsx-exporter.js";
import { workbookSetFromDirectory } from "../lib/workbook-set.js";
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

// Writes a book to its product's templates and recalculates the package.
async function recalculated(product, { book, lines }) {
  const { module, rateFile, startYear, options } = PRODUCTS[product];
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
  const savedDir = mkdtempSync(join(tmpdir(), `vat-flat-rate-${product}-`));
  const results = await runMultiFileSpreadsheet(
    fileBuffers,
    module.cellWrites(diyaGlToScenario(book, lines, product), startYear(taxData)),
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
