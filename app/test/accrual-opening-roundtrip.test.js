// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// accrual-opening-roundtrip.test.js — the year after BrickWork Pro's year-end
// accruals (1,500.00 and 600.00 holiday pay on accruals and deferred income)
// and prepayment (900.00 on prepayments and accrued income) open in its package: the writer enters them on OpenAccounts E17 and E27, and the
// package read back states them in openingBalances and as opening journal
// lines, with the reversals of the prior year's entries on the Journals sheet.

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import JSZip from "jszip";
import { parse as parseTOML } from "smol-toml";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { rollForward } from "../lib/diya-gl-roll-forward.js";
import { addPurchaseLine } from "../lib/diya-gl-edits.js";
import { savePackageZip } from "../lib/product-workbook.js";
import { readBookSource } from "../lib/diya-gl-interchange.js";
import { PRODUCTS } from "../lib/products.js";
import { buildSheetMap, readCellValue, loadSharedStrings } from "../lib/spreadsheet-runner.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "brickwork-pro-accruals", "ltd"));
const rateData = parseTOML(readFileSync(resolve(ROOT, "app", "data", "ltd-2027.toml"), "utf8"));
const rolled = rollForward(book, lines, rateData);
// The next year's accountancy invoice: a package read back takes its year from
// the sales and purchases it holds, and a freshly rolled book holds none.
const nextYearLines = addPurchaseLine(rolled.book, rolled.lines, {
  line: {
    entryNumber: "TXN-NY-0001",
    sourceJournalID: "purchases",
    postingDate: "2026-05-15",
    accountMainID: "legal-and-professional",
    amount: 1920,
    documentType: "invoice",
    documentReference: "PUR-ACC-2026",
    detailComment: "Accountant",
    taxCode: "S",
    taxRate: 0.2,
  },
});

const openingOn = (someLines, account) =>
  someLines
    .filter((line) => String(line.documentReference).startsWith("OB-") && String(line.accountMainID) === account)
    .map((line) => [line.debitCreditCode, line.amount]);

describe("a rolled-forward book with an accrual and a prepayment, through its package", async () => {
  const { zip, filename } = await savePackageZip(rolled.book, nextYearLines);
  const source = await readBookSource(zip, filename, { products: PRODUCTS });

  it("enters both openings on OpenAccounts E17 and E27", async () => {
    const outer = await JSZip.loadAsync(zip);
    const name = Object.keys(outer.files).find((path) => path.endsWith("Financialaccounts.xlsx"));
    const workbook = await JSZip.loadAsync(await outer.file(name).async("nodebuffer"));
    const sheets = await buildSheetMap(workbook);
    const sharedStrings = await loadSharedStrings(workbook);
    const xml = await workbook.file(sheets.get("OpenAccounts")).async("string");
    expect(Number(readCellValue(xml, "E17", sharedStrings))).toBe(900);
    expect(Number(readCellValue(xml, "E27", sharedStrings))).toBe(2100);
  }, 60000);

  it("reads both back in openingBalances and as opening journal lines", () => {
    expect(rolled.book.openingBalances).toMatchObject({ prepaymentsAccruedIncome: 900, accrualsDeferredIncome: 2100 });
    expect(source.book.openingBalances).toMatchObject({ prepaymentsAccruedIncome: 900, accrualsDeferredIncome: 2100 });
    expect(openingOn(source.lines, "prepayments-and-accrued-income")).toEqual([["D", 900]]);
    expect(openingOn(source.lines, "accruals-and-deferred-income")).toEqual([["C", 2100]]);
  });

  it("carries the prior year's reversals on the Journals sheet", () => {
    const reversals = (someLines) =>
      someLines
        .filter((line) => line.sourceJournalID === "journal" && !String(line.documentReference).startsWith("OB-"))
        .map((line) => [line.postingDate, String(line.accountMainID), line.debitCreditCode, line.amount])
        .sort();
    expect(reversals(source.lines)).toEqual(reversals(nextYearLines));
    expect(reversals(rolled.lines)).toHaveLength(6);
  });
});
