// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// vat-flat-rate-package.test.js — a Self Employed and a Company book on the
// VAT Flat Rate Scheme, written to a package. The writers put the book's flat
// rate percentage in the templates' flat-rate marker (Self Employed Sales
// Apr!H4, Company the first Sales tab's G4), so each sales VAT cell takes
// gross x marker / 100 and the purchase VAT cells take nothing. Recalculated
// in LibreOffice, the package's VAT tab carries the boxes deriveVatReturn
// answers, except box 7: the template takes every purchase into box 7, and
// VAT Notice 700/12 section 4.1 takes only capital goods and the reverse
// charge.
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
    trade("sales", "2025-07-10", "4000", 1200, "S"),
    trade("sales", "2025-08-12", "4000", 600, "Z"),
    trade("purchases", "2025-07-20", "5000", 240, "S"),
    trade("purchases", "2025-09-01", "5000", 300, "E"),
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

  it("carries the flat rate on the interface row", () => {
    expect(fromPackage.workbookBoxes).toEqual(derived.workbookBoxes);
  });

  it("files box 1 as the flat rate of the VAT-inclusive turnover", () => {
    expect(derived.boxes.box1).toBeCloseTo(((1200 + 600) * FLAT_RATE) / 100, 2);
    expect(qtr.G9).toBeCloseTo(derived.boxes.box1, 2);
  });

  it("reclaims nothing in box 4 and files box 5 as box 1", () => {
    expect(qtr.G15).toBeCloseTo(derived.boxes.box4, 2);
    expect(qtr.G17).toBeCloseTo(derived.boxes.box5, 2);
  });

  it("files box 6 as the VAT-inclusive turnover", () => {
    expect(Math.round(qtr.G21)).toBe(derived.boxes.box6);
  });

  it("differs from the derivation in box 7 only: the template takes every purchase gross", () => {
    expect(Math.round(qtr.G23)).toBe(240 + 300);
    expect(derived.boxes.box7).toBe(0);
    expect({ ...derived.boxes, box7: null }).toEqual({ ...fromPackage.workbookBoxes, box7: null });
    expect(derived.workbookDifference).toBe(
      "The book uses the VAT Flat Rate Scheme at 12.5%, and the workbook's VAT return differs from it: box 7 £0 (workbook £540). The workbook's box 7 takes every purchase, net of any VAT the line states.",
    );
  });
});
