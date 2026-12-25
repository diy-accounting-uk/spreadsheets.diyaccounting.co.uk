// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// Interest a company receives is paid gross, so the Corporation Tax
// computation charges it as recorded and deducts no tax from it
// (https://www.gov.uk/hmrc-internal-manuals/savings-and-investment-manual/saim9020).
// The Company workbook grosses it up only when OpenAccounts!P8 says it arrived
// net of tax. Beside it: business entertainment (code E) in the Purchases
// drop-down, the Admin capital allowance label naming each financial year the
// period touches, and a Dividend Voucher with a date paid and no tax credit.
//
// The recalculation case requires LibreOffice (https://www.libreoffice.org/download/)

import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync, readdirSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import JSZip from "jszip";
import { parseDiyaGlData, diyaGlToScenario, extractTaxDataFromBook } from "../lib/diya-gl-loader.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { buildSheetMap, loadSharedStrings, runSpreadsheet, hasLibreOffice } from "../lib/spreadsheet-runner.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const LTD = resolve(ROOT, "app", "templates", "ltd");
const MONTHS = ["Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar"];
const describeCalc = hasLibreOffice() ? describe : describe.skip;

const BOOK_DIR = resolve(ROOT, "examples", "precision-code-ltd", "full");
const bookText = readFileSync(resolve(BOOK_DIR, "book.toml"), "utf8");
const linesText = readFileSync(resolve(BOOK_DIR, "lines.jsonl"), "utf8");

// A sale large enough to put the year's profits above the upper limit, where
// every further pound is taxed at the main rate of 25%.
const LARGE_SALE = {
  entryNumber: "TXN-9000",
  sourceJournalID: "sales",
  postingDate: "2025-11-14",
  accountMainID: "sales-product-a",
  amount: 240000,
  documentType: "invoice",
  documentReference: "INV-9000",
  detailComment: "Acme Corp",
  lineItemComment: "Consultancy",
  taxCode: "S",
  taxRate: 0.2,
};
const INTEREST = {
  "entryNumber": "TXN-9001",
  "sourceJournalID": "bank",
  "postingDate": "2025-11-30",
  "accountMainID": "savings-account",
  "debitCreditCode": "D",
  "amount": 100,
  "documentType": "bank-statement",
  "documentReference": "BNK-SAV-900",
  "detailComment": "HSBC Savings",
  "lineItemComment": "Savings interest",
  "taxCode": "OS",
  "taxRate": 0,
  "diya-gl:bankCode": "K",
  "diya-gl:bankAccountID": "savings-account",
};

function corporationTax(extraLines) {
  const text = [linesText.trimEnd(), ...extraLines.map((line) => JSON.stringify(line))].join("\n") + "\n";
  const { book, lines } = parseDiyaGlData(bookText, text);
  const taxData = extractTaxDataFromBook(book, "ltd");
  const scenario = diyaGlToScenario(book, lines, "ltd");
  return calculateFromDiyaGl(book, lines, "ltd", taxData, { ...scenario, ...scenario.expected });
}

describe("£100 of interest received by a company paying the main rate", () => {
  const without = corporationTax([LARGE_SALE]);
  const withInterest = corporationTax([LARGE_SALE, INTEREST]);

  it("bears £25 of Corporation Tax", () => {
    expect(withInterest.CorporationTax.K39 - without.CorporationTax.K39).toBeCloseTo(25, 2);
  });

  it("is not grossed up and has no tax deducted from it", () => {
    expect(withInterest.CorporationTax.K37).toBe(0);
    expect(withInterest.CorporationTax.K24 - without.CorporationTax.K24).toBeCloseTo(100, 2);
  });
});

async function open(path) {
  const zip = await JSZip.loadAsync(readFileSync(path));
  const sheetMap = await buildSheetMap(zip);
  const strings = await loadSharedStrings(zip);
  const xml = async (sheet) => zip.file(sheetMap.get(sheet)).async("string");
  const cell = async (sheet, ref) => (await xml(sheet)).match(new RegExp(`<c r="${ref}"([^>]*?)(?:/>|>([\\s\\S]*?)</c>)`));
  return {
    xml,
    async text(sheet, ref) {
      const found = await cell(sheet, ref);
      const value = found?.[2]?.match(/<v>([^<]*)<\/v>/)?.[1];
      return /t="s"/.test(found?.[1] || "") ? strings[Number(value)] : value;
    },
    async formula(sheet, ref) {
      return (await cell(sheet, ref))?.[2]?.match(/<f>([^<]*)<\/f>/)?.[1];
    },
  };
}

describe("the Company Financialaccounts template", () => {
  let workbook;
  beforeAll(async () => {
    workbook = await open(resolve(LTD, "Financialaccounts.xlsx"));
  });

  it("asks for an X only when bank interest arrived net of tax", async () => {
    expect(await workbook.text("OpenAccounts", "K8")).toBe("If bank interest was received net of tax Enter X");
    expect(await workbook.text("OpenAccounts", "P8")).toBeUndefined();
    expect(await workbook.formula("TrialBalance", "EH58")).toBe('ROUND(IF(OpenAccounts!P8="X",EF58/((100-Admin!P7)/100)-EF58,0),2)');
  });
});

describe("the Company Purchases months", () => {
  it("offer business entertainment, code E, in the code drop-down", async () => {
    const workbook = await open(resolve(LTD, "Purchases.xlsx"));
    for (const month of MONTHS) {
      expect(await workbook.text(month, "AJ4"), month).toBe("E");
      expect(await workbook.xml(month), month).toContain("<formula1>$O$4:$AJ$4</formula1>");
    }
  });
});

describe("the Dividend Voucher", () => {
  it("has a date paid line and no dividend tax credit", async () => {
    const zip = await JSZip.loadAsync(readFileSync(resolve(LTD, "Dividend Voucher.docx")));
    const xml = await zip.file("word/document.xml").async("string");
    const text = [...xml.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)].map((match) => match[1]).join("");
    expect(text).toContain("Date Paid");
    expect(text).not.toMatch(/Tax Credit/i);
  });
});

function packageWorkbook(yearEnd) {
  const dir = readdirSync(resolve(ROOT, "packages")).find((name) => name.startsWith(`GB Accounts Company ${yearEnd} `));
  return readFileSync(resolve(ROOT, "packages", dir, "Financialaccounts.xlsx"));
}

describeCalc("the Admin capital allowance label", () => {
  it("names each financial year the period touches", async () => {
    for (const [yearEnd, label] of [
      ["2026-03-31", "2025-26"],
      ["2026-12-31", "2025-26 & 2026-27"],
    ]) {
      const sheets = await runSpreadsheet(packageWorkbook(yearEnd), {}, { Admin: ["G3"] });
      expect(sheets.Admin.G3, yearEnd).toBe(label);
    }
  }, 600000);
});
