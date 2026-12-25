// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, it, expect } from "vitest";
import JSZip from "jszip";
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join, resolve, dirname } from "path";
import { fileURLToPath } from "url";
import {
  ACCOUNT_ID_COLUMN,
  analysisHeadings,
  buildReverseCodeMap,
  extractBstTransactions,
  extractTaxiTransactions,
  extractBankTransactions,
  extractJournalEntries,
  extractPayrollTransactions,
  extractBook,
  extractMultiFileTransactions,
  extractLines,
  extractMetadata,
  normaliseLine,
  AdminSheetMissingError,
  bstExtractionMap,
  taxiBookFieldCells,
} from "../lib/xlsx-exporter.js";
import { isTaxiInputCell } from "../lib/anchors/taxi.js";
import { buildSheetMap } from "../lib/spreadsheet-runner.js";
import { workbookSetFromDirectory } from "../lib/workbook-set.js";
import { saveWorkbookFiles } from "../lib/product-workbook.js";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { BANK_ACCOUNT_FILES, BANK_LAYOUTS } from "../lib/ltd-layout.js";
import { parse as parseTOML } from "smol-toml";
import { findXlsx } from "../lib/xlsx-reader.js";
import { lineScopeBlock } from "../bin/verify-roundtrip.js";
import { validateBook, validateLines } from "../lib/diya-gl-schema.js";
import { BST_PURCHASE_CODE_MAP, LTD_PURCHASE_CODE_MAP, LTD_SALES_CODE_MAP, splitStraddlingLines } from "../lib/scenario-extractor.js";
import { CELL_MAP } from "../products/bst.js";
import { CELL_MAP as TAXI_CELL_MAP } from "../products/taxi.js";
import { CELL_MAP as LTD_CELL_MAP } from "../products/ltd.js";
import { cellWrites as seCellWrites } from "../products/se.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..", "..");
const BST_LATEST = resolve(ROOT, "examples", "bst-latest");

// ── A workbook built cell by cell ──────────────────────────────────────────
//
// The exporter reads xlsx XML, so a test can hand it a workbook assembled
// here rather than one LibreOffice took a minute to produce. Values are
// written as literals: a number as <v>, a string inline, the same shape
// spreadsheet-runner's own writer produces.

function cellXml(reference, value) {
  // A cell the sheet works out for itself, carrying its formula and the
  // result cached beside it, which is what the exporter has to tell apart
  // from a figure somebody entered.
  if (value && typeof value === "object") return `<c r="${reference}"><f>${value.formula}</f><v>${value.value}</v></c>`;
  if (typeof value === "number") return `<c r="${reference}"><v>${value}</v></c>`;
  const escaped = String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `<c r="${reference}" t="inlineStr"><is><t>${escaped}</t></is></c>`;
}

function sheetXml(cells) {
  const byRow = new Map();
  for (const [reference, value] of Object.entries(cells)) {
    const row = Number(/\d+$/.exec(reference)[0]);
    if (!byRow.has(row)) byRow.set(row, []);
    byRow.get(row).push(cellXml(reference, value));
  }
  const rows = [...byRow.entries()].sort((a, b) => a[0] - b[0]).map(([row, xml]) => `<row r="${row}">${xml.join("")}</row>`);
  return `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows.join("")}</sheetData></worksheet>`;
}

async function buildWorkbook(sheets) {
  const names = Object.keys(sheets);
  const zip = new JSZip();
  zip.file(
    "xl/workbook.xml",
    `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names
      .map((name, index) => `<sheet name="${name}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`)
      .join("")}</sheets></workbook>`,
  );
  zip.file(
    "xl/_rels/workbook.xml.rels",
    `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${names
      .map((_, index) => `<Relationship Id="rId${index + 1}" Type="worksheet" Target="worksheets/sheet${index + 1}.xml"/>`)
      .join("")}</Relationships>`,
  );
  names.forEach((name, index) => zip.file(`xl/worksheets/sheet${index + 1}.xml`, sheetXml(sheets[name])));
  return zip.generateAsync({ type: "nodebuffer" });
}

// 2025-04-07 as an Excel serial, the date every row below is posted on.
const APRIL_SEVENTH = 45754;

// The analysis block a BST purchases tab carries: one code letter a column in
// row 4, that column's heading in row 2.
const BST_PURCHASE_ANALYSIS = { J2: "Stock Purchases", K2: "Direct other costs", V2: "Other Expenses", J4: "S", K4: "D", V4: "O" };

function bstSheets({ purchaseRows = {}, salesRows = {} } = {}) {
  return {
    "Business Details": { C5: "BrickWork Pro", C8: "Bricklaying", C17: "DE45 1AA" },
    // B23 is the tax year label the generator writes as literal text
    // (buildCellEdits in generator.js); the export reads it back to find
    // which app/data/se-YYYY-YYYY.toml the tax tables below come from.
    // "2023-24" names app/data/se-2023-2024.toml, whose personal_allowance,
    // basic_rate and class2_weekly_rate feed the expectations below.
    "Admin": { B23: "2023-24" },
    "SalesApr": { A4: APRIL_SEVENTH, B4: "Beta Systems", F4: 1200, ...salesRows },
    "PurchasesApr": { ...BST_PURCHASE_ANALYSIS, A5: APRIL_SEVENTH, B5: "Acme Supplies", E5: "o", G5: 240, ...purchaseRows },
    "PurchasesStock": { D5: 10000, D30: 6000 },
  };
}

// ── Code maps ──────────────────────────────────────────────────────────────

describe("buildReverseCodeMap", () => {
  it("inverts BST purchase code map", () => {
    const reverse = buildReverseCodeMap(BST_PURCHASE_CODE_MAP);
    expect(reverse.s).toBe("stock-and-materials");
    expect(reverse.d).toBe("direct-costs");
    expect(reverse.f).toBe("fixed-asset-purchases");
  });

  it("uses first account for ambiguous codes", () => {
    const reverse = buildReverseCodeMap(BST_PURCHASE_CODE_MAP);
    // "o" maps from multiple accounts; should use the first one found
    expect(reverse.o).toBeDefined();
  });

  it("inverts Ltd sales code map", () => {
    const reverse = buildReverseCodeMap(LTD_SALES_CODE_MAP);
    expect(reverse.a).toBe("sales-product-a");
    expect(reverse.fs).toBe("fixed-asset-sales");
  });

  it("inverts Ltd purchase code map", () => {
    const reverse = buildReverseCodeMap(LTD_PURCHASE_CODE_MAP);
    expect(reverse.s).toBe("stock-and-materials");
    expect(reverse.fa).toBe("fixed-asset-purchases");
  });
});

describe("normaliseLine", () => {
  it("normalises a line for comparison", () => {
    const line = {
      sourceJournalID: "sales",
      postingDate: "2025-04-01",
      accountMainID: 4000,
      amount: 1234.567,
      detailComment: "Test",
      extra: "ignored",
    };
    const normalised = normaliseLine(line);
    expect(normalised.accountMainID).toBe("4000"); // string
    expect(normalised.amount).toBe(1234.57); // rounded to 2dp
    expect(normalised.extra).toBeUndefined(); // stripped
  });
});

// ── Account identity ───────────────────────────────────────────────────────

describe("account identity through the workbook", () => {
  it("keeps the account a row was written with, not the first its code letter names", async () => {
    // These three accounts all reach BST as the code letter "o". Without the
    // carrier column each row comes back as whichever account the reverse map
    // met first, and the three become one.
    const buffer = await buildWorkbook(
      bstSheets({
        purchaseRows: {
          [`${ACCOUNT_ID_COLUMN}5`]: "equipment-hire",
          A6: APRIL_SEVENTH,
          B6: "Bell Hire",
          E6: "o",
          G6: 90,
          [`${ACCOUNT_ID_COLUMN}6`]: "distribution-and-transport",
          A7: APRIL_SEVENTH,
          B7: "Cove Ltd",
          E7: "o",
          G7: 60,
        },
      }),
    );
    const purchases = (await extractBstTransactions(buffer)).filter((line) => line.sourceJournalID === "purchases");
    expect(purchases.map((line) => line.accountMainID)).toEqual(["equipment-hire", "distribution-and-transport", "other-expenses"]);
  });

  // 5300 is a cost on each chart, and the other row says which chart the workbook is on.
  it.each([
    ["its own chart", ["5300", "5501"], ["distribution-and-transport", "general-admin"]],
    ["the Taxi Driver chart", ["5300", "6200"], ["repairs-and-maintenance", "other-expenses"]],
  ])("gives the account numbers of an earlier workbook the long codes of %s", async (_, [first, second], longCodes) => {
    const buffer = await buildWorkbook(
      bstSheets({
        purchaseRows: {
          [`${ACCOUNT_ID_COLUMN}5`]: first,
          [`${ACCOUNT_ID_COLUMN}6`]: second,
          A6: APRIL_SEVENTH,
          B6: "Bell Hire",
          E6: "o",
          G6: 90,
        },
      }),
    );
    const purchases = (await extractBstTransactions(buffer)).filter((line) => line.sourceJournalID === "purchases");
    expect(purchases.map((line) => line.accountMainID)).toEqual(longCodes);
  });

  it("falls back to the code letter for a book filled in by hand", async () => {
    const buffer = await buildWorkbook(bstSheets());
    const purchases = (await extractBstTransactions(buffer)).filter((line) => line.sourceJournalID === "purchases");
    expect(purchases[0].accountMainID).toBe(buildReverseCodeMap(BST_PURCHASE_CODE_MAP).o);
  });

  it("keeps a sales row's own income account", async () => {
    const buffer = await buildWorkbook(bstSheets({ salesRows: { [`${ACCOUNT_ID_COLUMN}4`]: "other-income" } }));
    const sales = (await extractBstTransactions(buffer)).filter((line) => line.sourceJournalID === "sales");
    expect(sales[0].accountMainID).toBe("other-income");
  });
});

describe("fields the sheets carry", () => {
  it("reads back the invoice reference both journals have a column for", async () => {
    const buffer = await buildWorkbook(bstSheets({ purchaseRows: { C5: "INV-4471" }, salesRows: { C4: "SI-0012" } }));
    const lines = await extractBstTransactions(buffer);
    expect(lines.find((line) => line.sourceJournalID === "sales").documentReference).toBe("SI-0012");
    expect(lines.find((line) => line.sourceJournalID === "purchases").documentReference).toBe("INV-4471");
  });

  it("leaves a field the sheet holds nothing for off the line rather than writing it empty", async () => {
    const buffer = await buildWorkbook(bstSheets());
    const line = (await extractBstTransactions(buffer))[0];
    expect(line).not.toHaveProperty("documentReference");
    expect(Object.values(line).every((value) => value !== null)).toBe(true);
  });
});

// ── The settlement column (D) ──────────────────────────────────────────────
//
// Sales!D and Purchases!D are the free-text "Receipt record Cash, Bank
// deposit, Dr Cr Card" column the outstanding formula (Sales!H4 = IF(D4>0,
// " ", F4) shaped) only ever tests for blank-or-not. The writer puts one of
// two words there (paymentLabel() in scenario-extractor.js), and the export
// reads the same two-way split back into a diya-gl:paymentMethod rather than
// guessing a finer value from whatever word a hand-filled book carries.
describe("the settlement column (Sales/Purchases D)", () => {
  it("reads the writer's own Bank label back as bank-transfer", async () => {
    const buffer = await buildWorkbook(bstSheets({ salesRows: { D4: "Bank" }, purchaseRows: { D5: "Bank" } }));
    const lines = await extractBstTransactions(buffer);
    expect(lines.find((line) => line.sourceJournalID === "sales").paymentMethod).toBe("bank-transfer");
    expect(lines.find((line) => line.sourceJournalID === "purchases").paymentMethod).toBe("bank-transfer");
  });

  it("reads the writer's own Cash label back as cash", async () => {
    const buffer = await buildWorkbook(bstSheets({ salesRows: { D4: "Cash" }, purchaseRows: { D5: "Cash" } }));
    const lines = await extractBstTransactions(buffer);
    expect(lines.find((line) => line.sourceJournalID === "sales").paymentMethod).toBe("cash");
    expect(lines.find((line) => line.sourceJournalID === "purchases").paymentMethod).toBe("cash");
  });

  it("leaves paymentMethod off a row still outstanding, whose D cell is blank", async () => {
    const buffer = await buildWorkbook(bstSheets());
    const lines = await extractBstTransactions(buffer);
    expect(lines.find((line) => line.sourceJournalID === "sales")).not.toHaveProperty("paymentMethod");
    expect(lines.find((line) => line.sourceJournalID === "purchases")).not.toHaveProperty("paymentMethod");
  });

  it("coarse-maps a hand-typed finer word to bank-transfer rather than guessing a finer diya-gl:paymentMethod", async () => {
    const buffer = await buildWorkbook(bstSheets({ salesRows: { D4: "Dr Cr Card" }, purchaseRows: { D5: "Cheque" } }));
    const lines = await extractBstTransactions(buffer);
    expect(lines.find((line) => line.sourceJournalID === "sales").paymentMethod).toBe("bank-transfer");
    expect(lines.find((line) => line.sourceJournalID === "purchases").paymentMethod).toBe("bank-transfer");
  });

  it("is driven by D alone: breaking only that cell moves only paymentMethod on that one line", async () => {
    const unpaid = await extractBstTransactions(await buildWorkbook(bstSheets()));
    const paid = await extractBstTransactions(await buildWorkbook(bstSheets({ salesRows: { D4: "Bank" } })));
    const [unpaidSale] = unpaid.filter((line) => line.sourceJournalID === "sales");
    const [paidSale] = paid.filter((line) => line.sourceJournalID === "sales");
    const changedKeys = new Set([...Object.keys(unpaidSale), ...Object.keys(paidSale)].filter((key) => unpaidSale[key] !== paidSale[key]));
    expect(changedKeys).toEqual(new Set(["paymentMethod"]));
    // Every other line on the workbook -- the purchase row D5 was never
    // touched -- is untouched too.
    expect(unpaid.filter((line) => line.sourceJournalID === "purchases")).toEqual(
      paid.filter((line) => line.sourceJournalID === "purchases"),
    );
  });
});

// ── The chart of accounts ──────────────────────────────────────────────────

describe("analysisHeadings", () => {
  it("reads each code letter's own column heading off the sheet", () => {
    const xml = sheetXml({ J2: "Stock Purchases", K3: "Direct Materials", J4: "S", K4: "D", A4: 45754 });
    expect(analysisHeadings(xml, [])).toEqual({
      s: { column: "J", heading: "Stock Purchases" },
      d: { column: "K", heading: "Direct Materials" },
    });
  });

  it("prefers the more specific heading row where the sheet carries both", () => {
    const xml = sheetXml({ T2: "Premises ", T3: "Rent & Rates", T4: "R" });
    expect(analysisHeadings(xml, []).r).toEqual({ column: "T", heading: "Rent & Rates" });
  });

  it("takes the row 2 heading where row 3 holds the month's figure", () => {
    const xml = sheetXml({ P2: "Motor Expenses", P3: 46.75, P4: "M" });
    expect(analysisHeadings(xml, []).m).toEqual({ column: "P", heading: "Motor Expenses" });
  });
});

// ── The exported book ──────────────────────────────────────────────────────

describe("extractBook", () => {
  async function exportedBook() {
    const dir = mkdtempSync(join(tmpdir(), "xlsx-exporter-book-"));
    const buffer = await buildWorkbook(bstSheets({ purchaseRows: { [`${ACCOUNT_ID_COLUMN}5`]: "equipment-hire" } }));
    writeFileSync(join(dir, "book.xlsx"), buffer);
    const lines = await extractBstTransactions(buffer);
    return { book: await extractBook(await workbookSetFromDirectory(dir), "bst", lines, CELL_MAP), lines };
  }

  it("conforms to the published v2 book schema", async () => {
    const { book } = await exportedBook();
    const result = validateBook(book);
    expect(result.errors).toEqual([]);
    expect(result.valid).toBe(true);
  });

  it("declares every account the exported lines name", async () => {
    const { book, lines } = await exportedBook();
    expect(validateLines(lines, book).errors).toEqual([]);
    expect(book.accounts.purchases["equipment-hire"]).toBeDefined();
    expect(book.accounts.sales["sales-product-a"]).toBeDefined();
  });

  it("names each account from the sheet's own analysis column heading", async () => {
    const { book } = await exportedBook();
    expect(book.accounts.purchases["equipment-hire"]).toEqual({
      "accountMainDescription": "Other Expenses",
      "diya-gl:column": "V",
      "diya-gl:accountClass": "expense",
    });
  });

  it("names a sale the Sales tab gives no column of its own by the product's chart, and by its code where that chart has no such account", async () => {
    const { book } = await exportedBook();
    expect(book.accounts.sales["sales-product-a"].accountMainDescription).toBe("Sales");

    const dir = mkdtempSync(join(tmpdir(), "xlsx-exporter-book-"));
    const buffer = await buildWorkbook(bstSheets({ salesRows: { [`${ACCOUNT_ID_COLUMN}4`]: "other-income" } }));
    writeFileSync(join(dir, "book.xlsx"), buffer);
    const otherIncome = await extractBook(await workbookSetFromDirectory(dir), "bst", await extractBstTransactions(buffer), CELL_MAP);
    expect(otherIncome.accounts.sales["other-income"].accountMainDescription).toBe("Account other-income");
  });

  it("carries the business's own details off the boxes of the form: the description from C8, the postcode from C17", async () => {
    const { book } = await exportedBook();
    expect(book.entityInformation).toMatchObject({
      organizationIdentifier: "BrickWork Pro",
      organizationDescription: "Bricklaying",
      organizationPostcode: "DE45 1AA",
    });
    expect(book.entityInformation.organizationAddressLine).toBeUndefined();
  });

  it("reads the year's tax data back off the Admin sheet", async () => {
    const { book } = await exportedBook();
    expect(book.tax.incomeTax.basicRate).toBe(0.2);
    expect(book.tax.incomeTax.personalAllowance).toBe(12570);
  });

  it("carries the National Insurance rates under the book schema's own names", async () => {
    // app/data/se-2023-2024.toml's national_insurance fields land under the
    // book schema's own names (class2WeeklyRate, class4MainRate, ...), so
    // the exported book states them and still validates.
    const { book } = await exportedBook();
    expect(book.tax.nationalInsurance).toMatchObject({ class2WeeklyRate: 3.45 });
    expect(validateBook(book).valid).toBe(true);
  });

  it("carries the stock the sheet was filled in with", async () => {
    const { book } = await exportedBook();
    expect(book.stock).toEqual({ openingValue: 10000, closingValue: 6000 });
  });

  it("states the accounting period the postings fall in", async () => {
    const { book } = await exportedBook();
    expect(book.documentInfo.periodCoveredStart).toBe("2025-04-01");
    expect(book.documentInfo.periodCoveredEnd).toBe("2026-03-31");
  });
});

// ── The figures the sheets carry undated ───────────────────────────────────
//
// An opening balance and a year-end stock count are entered as bare amounts,
// with no date cell beside either one. Both are dated by the period the
// package covers, so a workbook that banks nothing in its first month, or
// banks late, still brings its opening balance back on the day it was
// brought forward.

const LTD_PERIOD = { start: "2025-04-01", end: "2026-03-31" };
// 2025-04-22 as an Excel serial: a receipt three weeks into the first month.
const APRIL_TWENTY_SECOND = 45769;

async function writePackage(workbooks) {
  const dir = mkdtempSync(join(tmpdir(), "xlsx-exporter-period-"));
  for (const [name, sheets] of Object.entries(workbooks)) {
    writeFileSync(join(dir, name), await buildWorkbook(sheets));
  }
  return dir;
}

describe("extractBankTransactions — the opening balance in A1", () => {
  it("dates the balance by the period, not by the first row the account banks", async () => {
    const dir = await writePackage({
      "Currentaccount.xlsx": {
        Apr: { A1: 25000, A6: APRIL_TWENTY_SECOND, B6: "Acme Corp", E6: "DR", F6: 8000 },
        May: { A1: { formula: "Apr!A1+Apr!F1", value: 33000 } },
      },
    });
    const lines = await extractBankTransactions(await workbookSetFromDirectory(dir), "ltd", LTD_PERIOD);

    const opening = lines.filter((line) => line["diya-gl:bankCode"] === "BC");
    expect(opening).toHaveLength(1);
    expect(opening[0]).toMatchObject({ postingDate: "2025-04-01", accountMainID: "current-account", amount: 25000, debitCreditCode: "D" });
    expect(lines.find((line) => line["diya-gl:bankCode"] === "DR").postingDate).toBe("2025-04-22");
  });

  it("brings back the balance of an account that banks nothing in the period's first month", async () => {
    const dir = await writePackage({
      "Savingaccount.xlsx": { Apr: { A1: 5000 }, May: { A1: { formula: "Apr!A1", value: 5000 } } },
      "Cashaccount.xlsx": { Apr: { A1: 500 }, May: { A1: { formula: "Apr!A1", value: 500 } } },
    });
    const lines = await extractBankTransactions(await workbookSetFromDirectory(dir), "ltd", LTD_PERIOD);

    expect(lines.map((line) => [line.accountMainID, line.amount, line.postingDate])).toEqual([
      ["savings-account", 5000, "2025-04-01"],
      ["cash-account", 500, "2025-04-01"],
    ]);
  });

  it("reads receipts and payments listed side by side in statement order, past the gaps on each side", async () => {
    const dir = await writePackage({
      "Currentaccount.xlsx": {
        Apr: {
          A1: 1000,
          S6: APRIL_TWENTY_SECOND,
          T6: "Dividend",
          W6: "DV",
          X6: 165,
          A7: APRIL_TWENTY_SECOND,
          B7: "STRIPE PAYMENTS UK",
          E7: "BD",
          F7: 147.11,
          S8: APRIL_TWENTY_SECOND,
          T8: "HISCOX",
          W8: "CR",
          X8: 9.17,
          A9: APRIL_TWENTY_SECOND,
          B9: "PAYPAL",
          E9: "BC",
          F9: 39.51,
          F10: { formula: "SUM(F11:F12)", value: 0 },
          X10: { formula: "SUM(X11:X12)", value: 0 },
        },
        May: { A1: { formula: "Apr!A2", value: 1000 } },
      },
    });
    const lines = await extractBankTransactions(await workbookSetFromDirectory(dir), "ltd", LTD_PERIOD);

    expect(
      lines
        .filter((line) => line["diya-gl:bankCode"] !== "BC" || line.detailComment === "PAYPAL")
        .map((line) => [line["diya-gl:bankCode"], line.amount]),
    ).toEqual([
      ["BD", 147.11],
      ["BC", 39.51],
      ["DV", 165],
      ["CR", 9.17],
    ]);
  });

  it("takes no balance from a tab that only carries the one before it forward", async () => {
    const dir = await writePackage({
      "Creditcardaccount.xlsx": { Apr: {}, May: { A1: { formula: "Apr!A1", value: 500 } } },
    });
    expect(await extractBankTransactions(await workbookSetFromDirectory(dir), "ltd", LTD_PERIOD)).toEqual([]);
  });
});

describe("extractBankTransactions — every analysed bank code, side by side", () => {
  const SPREAD = Object.entries(BANK_ACCOUNT_FILES).map(([accountID, file]) => ({ accountID, file, layout: BANK_LAYOUTS[file] }));
  const OPENING = 1000;

  // One row per analysed code on each side, receipts on even rows and
  // payments on odd rows so each side has a gap wherever the other has a row.
  function sideBySideSheet(layout) {
    const tab = { A1: OPENING };
    const cell = (column, row) => `${column}${row}`;
    layout.receiptCodes.forEach((code, index) => {
      const row = 6 + index * 2;
      tab[cell(layout.receipt.date, row)] = APRIL_TWENTY_SECOND;
      tab[cell(layout.receipt.source, row)] = `in ${code}`;
      tab[cell(layout.receipt.code, row)] = code;
      tab[cell(layout.receipt.amount, row)] = 10 + index;
    });
    layout.paymentCodes.forEach((code, index) => {
      const row = 7 + index * 2;
      tab[cell(layout.payment.date, row)] = APRIL_TWENTY_SECOND;
      tab[cell(layout.payment.source, row)] = `out ${code}`;
      tab[cell(layout.payment.code, row)] = code;
      tab[cell(layout.payment.amount, row)] = 3 + index;
    });
    const totalsRow = 6 + Math.max(layout.receiptCodes.length, layout.paymentCodes.length) * 2 + 2;
    tab[cell(layout.receipt.amount, totalsRow)] = { formula: `SUM(F6:F${totalsRow - 1})`, value: 0 };
    tab[cell(layout.payment.amount, totalsRow)] = {
      formula: `SUM(${layout.payment.amount}6:${layout.payment.amount}${totalsRow - 1})`,
      value: 0,
    };
    return tab;
  }

  const signed = (line) => (line.debitCreditCode === "D" ? line.amount : -line.amount);

  for (const { accountID, file, layout } of SPREAD) {
    it(`${file}: every receipt code and every payment code comes back, and the account closes where the sheet's own rows put it`, async () => {
      const dir = await writePackage({ [file]: { Apr: sideBySideSheet(layout), May: { A1: { formula: "Apr!A2", value: 0 } } } });
      const lines = await extractBankTransactions(await workbookSetFromDirectory(dir), "ltd", LTD_PERIOD);
      const statementRows = lines.filter((line) => line.detailComment !== "Opening balance");

      for (const [index, code] of layout.receiptCodes.entries()) {
        const row = statementRows.find((line) => line.detailComment === `in ${code}`);
        expect(row, `receipt ${code}`).toMatchObject({
          "accountMainID": accountID,
          "diya-gl:bankCode": code,
          "debitCreditCode": "D",
          "amount": 10 + index,
        });
      }
      for (const [index, code] of layout.paymentCodes.entries()) {
        const row = statementRows.find((line) => line.detailComment === `out ${code}`);
        expect(row, `payment ${code}`).toMatchObject({
          "accountMainID": accountID,
          "diya-gl:bankCode": code,
          "debitCreditCode": "C",
          "amount": 3 + index,
        });
      }
      expect(statementRows).toHaveLength(layout.receiptCodes.length + layout.paymentCodes.length);

      const receipts = layout.receiptCodes.reduce((total, _code, index) => total + 10 + index, 0);
      const payments = layout.paymentCodes.reduce((total, _code, index) => total + 3 + index, 0);
      const closing = lines.reduce((total, line) => total + signed(line), 0);
      expect(closing).toBeCloseTo(OPENING + receipts - payments, 9);
    });
  }
});

describe("extractJournalEntries — the Ltd year-end stock count", () => {
  const openAccounts = { E15: 10000, E33: 100 };

  for (const count of [6000, 14000, 10000]) {
    it(`reads no journal from a Stock sheet count of ${count} against an opening figure of 10000`, async () => {
      const dir = await writePackage({
        "Financialaccounts.xlsx": { OpenAccounts: openAccounts, Stock: { AB30: count } },
      });
      const lines = await extractJournalEntries(await workbookSetFromDirectory(dir), "ltd", LTD_PERIOD);

      expect(lines.map((line) => [line.accountMainID, line.documentReference, line.postingDate])).toEqual([
        ["stock", "OB-001", "2025-04-01"],
        ["share-capital", "OB-001", "2025-04-01"],
      ]);
    });
  }

  it("keeps a Journals sheet row's own reference beside a stock count", async () => {
    const dir = await writePackage({
      "Financialaccounts.xlsx": {
        OpenAccounts: openAccounts,
        Stock: { AB30: 6000 },
        Journals: {
          A4: "Date",
          A5: 46112,
          B5: "JNL-001",
          C5: "legal-and-professional",
          D5: 1500,
          A6: 46112,
          B6: "JNL-001",
          C6: "accruals-and-deferred-income",
          E6: 1500,
        },
      },
    });
    const lines = await extractJournalEntries(await workbookSetFromDirectory(dir), "ltd", LTD_PERIOD);
    const byReference = (reference) => lines.filter((line) => line.documentReference === reference).map((line) => line.accountMainID);

    expect(byReference("JNL-001")).toEqual(["legal-and-professional", "accruals-and-deferred-income"]);
    expect(lines.some((line) => line.documentReference?.startsWith("JNL-001-"))).toBe(false);
  });
});

describe("extractJournalEntries — the Ltd opening balance sheet's land and buildings", () => {
  it("carries both the cost and the accumulated depreciation leg", async () => {
    const dir = await writePackage({
      "Financialaccounts.xlsx": { OpenAccounts: { G13: 200000, M13: 40000 } },
    });
    const lines = await extractJournalEntries(await workbookSetFromDirectory(dir), "ltd", LTD_PERIOD);

    expect(lines.map((line) => [line.accountMainID, line.debitCreditCode, line.amount])).toEqual([
      ["land-and-buildings", "D", 200000],
      ["land-and-buildings", "C", 40000],
    ]);
  });

  it("drops the accumulated depreciation leg alone when the account holds nothing but cost", async () => {
    const dir = await writePackage({
      "Financialaccounts.xlsx": { OpenAccounts: { G13: 200000 } },
    });
    const lines = await extractJournalEntries(await workbookSetFromDirectory(dir), "ltd", LTD_PERIOD);

    expect(lines.map((line) => [line.accountMainID, line.debitCreditCode, line.amount])).toEqual([["land-and-buildings", "D", 200000]]);
  });
});

// ── recordLine coverage: every extracted line names the cell it came from ──
//
// Before this change, extractJournalEntries never called recordLine at all
// -- its own docstring said the opening-balance lines "have no source cell
// of their own to record", which was true of an earlier OA_JOURNAL_MAP shape
// but not the current one, where every entry keys its own distinct cell --
// and extractBankTransactions' own opening-balance ("BC") line skipped it
// too. Reverting either of those two recordLine calls below reproduces the
// old gap: lineForCell("Financialaccounts.xlsx", "OpenAccounts", "G13")
// (or the bank account's own "A1") goes back to returning undefined, and
// extractionMap.lines().length drops below the sum of what the extractors
// return.
describe("extractionMap records the opening-balance lines", () => {
  it("resolves a Ltd opening-balance cell and a bank opening balance by lineForCell", async () => {
    const dir = await writePackage({
      "Financialaccounts.xlsx": { OpenAccounts: { G13: 200000, E15: 10000 }, Stock: { AB30: 6000 } },
      "Currentaccount.xlsx": { Apr: { A1: 25000 } },
    });
    const extractionMap = bstExtractionMap("ltd");
    const set = await workbookSetFromDirectory(dir);
    const journalLines = await extractJournalEntries(set, "ltd", LTD_PERIOD, extractionMap);
    const bankLines = await extractBankTransactions(set, "ltd", LTD_PERIOD, extractionMap);

    // A recordLine record carries where a line came from (file, sheet, row,
    // cells) and which entryNumber it produced -- not the line's own
    // accounting fields -- so each lookup below is cross-checked against the
    // actual returned line by that entryNumber.
    const landAndBuildings = extractionMap.lineForCell("Financialaccounts.xlsx", "OpenAccounts", "G13");
    expect(landAndBuildings).toMatchObject({ file: "Financialaccounts.xlsx", sheet: "OpenAccounts", cells: { amount: "G13" } });
    expect(journalLines.find((line) => line.entryNumber === landAndBuildings.entryNumber)).toMatchObject({
      accountMainID: "land-and-buildings",
    });

    const bankOpening = extractionMap.lineForCell("Currentaccount.xlsx", "Apr", "A1");
    expect(bankOpening).toMatchObject({ file: "Currentaccount.xlsx", sheet: "Apr", cells: { amount: "A1" } });
    expect(bankLines.find((line) => line.entryNumber === bankOpening.entryNumber)).toMatchObject({ accountMainID: "current-account" });

    expect(extractionMap.lines().length).toBe(journalLines.length + bankLines.length);
  });
});

describe("extractionMap over the shipped examples records every recordable line, keyed file!sheet!cell and unique", () => {
  it("Ltd: every one of the 724 extracted lines", async () => {
    const dir = resolve(ROOT, "examples", "ltd-latest");
    const set = await workbookSetFromDirectory(dir);
    const period = { start: "2025-11-01", end: "2026-10-31" };
    const extractionMap = bstExtractionMap("ltd");

    const journal = await extractMultiFileTransactions(set, "ltd", extractionMap);
    const bank = await extractBankTransactions(set, "ltd", period, extractionMap);
    const payroll = await extractPayrollTransactions(set, "ltd", extractionMap);
    const opening = await extractJournalEntries(set, "ltd", period, extractionMap);
    const total = journal.length + bank.length + payroll.length + opening.length;

    expect(total).toBe(724);
    expect(extractionMap.lines().length).toBe(724);

    // A record's own cells (e.g. a journal row's postingDate, amount and
    // accountMainID columns) legitimately share a row, so the "unique" claim
    // is about the whole package's set of cell addresses, not one row of
    // fields against itself.
    const keys = extractionMap
      .lines()
      .flatMap((record) => Object.values(record.cells).map((cell) => `${record.file}!${record.sheet}!${cell}`));
    expect(keys.length).toBeGreaterThan(0);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("SE: the opening fixed-asset journal already records every line it returns", async () => {
    const dir = resolve(ROOT, "examples", "se-latest");
    const set = await workbookSetFromDirectory(dir);
    const period = { start: "2025-04-01", end: "2026-03-31" };
    const extractionMap = bstExtractionMap("se");

    const lines = await extractJournalEntries(set, "se", period, extractionMap);
    expect(lines.length).toBeGreaterThan(0);
    expect(extractionMap.lines().length).toBe(lines.length);

    const keys = extractionMap
      .lines()
      .flatMap((record) => Object.values(record.cells).map((cell) => `${record.file}!${record.sheet}!${cell}`));
    expect(new Set(keys).size).toBe(keys.length);
  });
});

// ── The shipped example ────────────────────────────────────────────────────

const hasBstLatest = existsSync(BST_LATEST) && findXlsx(BST_LATEST) !== null;

describe.skipIf(!hasBstLatest)("extractBstTransactions — BST latest example", () => {
  it("extracts sales and purchase lines from populated xlsx", async () => {
    const xlsxBuffer = readFileSync(resolve(BST_LATEST, findXlsx(BST_LATEST)));
    const lines = await extractBstTransactions(xlsxBuffer);

    expect(lines.length).toBeGreaterThan(0);
    expect(lines.filter((line) => line.sourceJournalID === "sales").length).toBeGreaterThan(0);
    expect(lines.filter((line) => line.sourceJournalID === "purchases").length).toBeGreaterThan(0);
  });

  it("extracts valid dates and amounts", async () => {
    const xlsxBuffer = readFileSync(resolve(BST_LATEST, findXlsx(BST_LATEST)));
    const lines = await extractBstTransactions(xlsxBuffer);

    for (const line of lines.slice(0, 5)) {
      expect(line.postingDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(typeof line.amount).toBe("number");
      expect(line.amount).toBeGreaterThan(0);
    }
  });
});

// ── Taxi Driver transactions ───────────────────────────────────────────────

// 2025-04-06, the first day of the tax year the Taxi Sales tabs are laid out
// against, and the day the week below opens on.
const TAXI_FIRST_DAY = 45753;
// 2026-04-05, the date the Taxi books are made up to (Business Details!N25).
const TAXI_LAST_DAY = 46117;

// The approved mileage rates the generator injects into the Taxi Admin sheet:
// the first ten thousand business miles at 45p, the rest at 25p.
const TAXI_MILEAGE_RATES = { F21: 10000, G21: 0.45, F22: 10000, G22: 0.25 };

// The analysis block a Taxi purchases tab carries: one code letter a column
// in row 4, that column's heading in row 2 or 3.
const TAXI_PURCHASE_ANALYSIS = { G3: "Fuel & Oil Expenses", S2: "Fixed Assets Motor Vehicles", G4: "D", S4: "F" };

// One week of a Taxi Sales tab: two days of trade, then the rental and
// other-income rows the week is summed with, then the subtotal row. The
// subtotal's date cells carry a formula the sheet works out, which is what
// stops it reading as a third day.
function taxiSheets({ salesRows = {}, purchaseRows = {} } = {}) {
  const carried = { formula: "SUM(E5:E8)", value: TAXI_FIRST_DAY };
  return {
    "Business Details": {
      C5: "SP Sixty Driving",
      C8: "Private hire and taxi driving services",
      C17: "DE1 2GH",
      O5: "5566778899",
      N25: { formula: "Admin!B17", value: TAXI_LAST_DAY },
    },
    "Admin": { ...TAXI_MILEAGE_RATES, B17: TAXI_LAST_DAY },
    "SalesApr": {
      A5: TAXI_FIRST_DAY,
      B5: TAXI_FIRST_DAY,
      D5: 94,
      E5: 174,
      A6: TAXI_FIRST_DAY + 1,
      B6: TAXI_FIRST_DAY + 1,
      C6: "Daily fares; Grant",
      D6: 112,
      E6: 198,
      F6: 25,
      A7: TAXI_FIRST_DAY + 1,
      B7: "Rental due",
      E7: 300,
      A8: TAXI_FIRST_DAY + 1,
      B8: "Any other income",
      F8: 50,
      A9: carried,
      B9: carried,
      E9: { formula: "SUM(E5:E8)", value: 722 },
      ...salesRows,
    },
    "PurchasesApr": {
      ...TAXI_PURCHASE_ANALYSIS,
      A5: TAXI_FIRST_DAY,
      B5: "Shell",
      D5: "d",
      F5: 52,
      ...purchaseRows,
    },
  };
}

const taxiJournal = async (sheets, journal) =>
  (await extractTaxiTransactions(await buildWorkbook(sheets))).filter((line) => line.sourceJournalID === journal);

describe("extractTaxiTransactions — the Sales week", () => {
  it("takes a day's takings and the miles driven to earn them", async () => {
    const sales = await taxiJournal(taxiSheets(), "sales");
    const fares = sales.filter((line) => line.measurableQuantity !== undefined);
    expect(fares.map((line) => [line.postingDate, line.amount, line.measurableQuantity, line.measurableUnitOfMeasure])).toEqual([
      ["2025-04-06", 174, 94, "miles"],
      ["2025-04-07", 198, 112, "miles"],
    ]);
  });

  it("leaves the subtotal row to the week's own arithmetic", async () => {
    const sales = await taxiJournal(taxiSheets(), "sales");
    expect(sales.map((line) => line.amount)).not.toContain(722);
  });

  it("counts a day driven with no fare as a posting carrying its miles", async () => {
    const sheets = taxiSheets();
    delete sheets.SalesApr.E6;
    const sales = await taxiJournal(sheets, "sales");
    expect(sales[1]).toMatchObject({ amount: 0, measurableQuantity: 112 });
  });

  it("posts a fare or rental line to the one income account the taxi chart keeps", async () => {
    const sales = await taxiJournal(taxiSheets(), "sales");
    const income = sales.filter((line) => line.accountMainID !== "other-business-income");
    expect(income).toHaveLength(3);
    expect(income.every((line) => line.accountMainID === "fares")).toBe(true);
  });

  it("keeps a row's own income account where the sheet carries one", async () => {
    const sales = await taxiJournal(taxiSheets({ salesRows: { [`${ACCOUNT_ID_COLUMN}5`]: "other-business-income" } }), "sales");
    expect(sales[0].accountMainID).toBe("other-business-income");
  });

  it("reads the rental row as a fare dated the week's last day, named Rental due", async () => {
    const sales = await taxiJournal(taxiSheets(), "sales");
    const rental = sales.find((line) => line.detailComment === "Rental due");
    expect(rental).toMatchObject({ postingDate: "2025-04-07", amount: 300, accountMainID: "fares" });
    expect(rental.measurableQuantity).toBeUndefined();
  });

  it("reads the other-income row as a other-business-income line named Any other income", async () => {
    const sales = await taxiJournal(taxiSheets(), "sales");
    const otherIncome = sales.find((line) => line.detailComment === "Any other income");
    expect(otherIncome).toMatchObject({ amount: 50, accountMainID: "other-business-income" });
  });

  it("reads column F on a day row as a other-business-income line sharing the day's name", async () => {
    const sales = await taxiJournal(taxiSheets(), "sales");
    const grant = sales.find((line) => line.detailComment === "Daily fares; Grant" && line.accountMainID === "other-business-income");
    expect(grant).toMatchObject({ postingDate: "2025-04-07", amount: 25, accountMainID: "other-business-income" });
  });

  it("numbers the fare before the other income on a shared row", async () => {
    const sales = await taxiJournal(taxiSheets(), "sales");
    const fare = sales.find((line) => line.detailComment === "Daily fares; Grant" && line.measurableQuantity !== undefined);
    const otherIncome = sales.find((line) => line.detailComment === "Daily fares; Grant" && line.accountMainID === "other-business-income");
    expect(fare.entryNumber < otherIncome.entryNumber).toBe(true);
  });

  it("a rental row with nothing in E produces nothing", async () => {
    const sheets = taxiSheets();
    delete sheets.SalesApr.E7;
    const sales = await taxiJournal(sheets, "sales");
    expect(sales.find((line) => line.detailComment === "Rental due")).toBeUndefined();
  });

  it("BZ names the fare's account and never the other income's", async () => {
    const sales = await taxiJournal(taxiSheets({ salesRows: { [`${ACCOUNT_ID_COLUMN}6`]: "bad-debts-written-off" } }), "sales");
    const fare = sales.find((line) => line.measurableQuantity === 112);
    const grant = sales.find((line) => line.detailComment === "Daily fares; Grant" && line.accountMainID === "other-business-income");
    expect(fare.accountMainID).toBe("bad-debts-written-off");
    expect(grant.accountMainID).toBe("other-business-income");
  });
});

describe("extractTaxiTransactions — the Purchases block", () => {
  it("reads the date, supplier, code letter and amount off the row", async () => {
    const purchases = await taxiJournal(taxiSheets(), "purchases");
    expect(purchases).toEqual([
      {
        sourceJournalID: "purchases",
        postingDate: "2025-04-06",
        accountMainID: "fuel",
        amount: 52,
        detailComment: "Shell",
        entryNumber: "PUR-0001",
      },
    ]);
  });

  it("reads back the invoice reference the purchases tab has a column for", async () => {
    const purchases = await taxiJournal(taxiSheets({ purchaseRows: { C5: "AMZ-0510" } }), "purchases");
    expect(purchases[0].documentReference).toBe("AMZ-0510");
  });

  it("falls to other expenses for a code letter the chart does not name", async () => {
    const purchases = await taxiJournal(taxiSheets({ purchaseRows: { D5: "z" } }), "purchases");
    expect(purchases[0].accountMainID).toBe("other-expenses");
  });

  it("prices a mileage claim against every mile claimed ahead of it, the Sales tab's included", async () => {
    // 206 miles come off the Sales tab first, so 9,900 more cross the
    // higher-rate limit at 10,000: 9,794 at 45p and 106 at 25p. Priced on
    // the purchase journal alone the same row would claim 9,900 at 45p.
    const purchases = await taxiJournal(
      taxiSheets({ purchaseRows: { A6: TAXI_FIRST_DAY + 2, B6: "Mileage claim", D6: "d", E6: 9900 } }),
      "purchases",
    );
    expect(purchases[1]).toMatchObject({
      amount: 4433.8,
      documentType: "mileage-log",
      measurableQuantity: 9900,
      measurableUnitOfMeasure: "miles",
    });
  });

  it("claims a later mileage row wholly at the lower rate once the limit is passed", async () => {
    const purchases = await taxiJournal(
      taxiSheets({
        purchaseRows: {
          A6: TAXI_FIRST_DAY + 2,
          B6: "Mileage claim",
          D6: "d",
          E6: 9900,
          A7: TAXI_FIRST_DAY + 3,
          B7: "Mileage claim",
          D7: "d",
          E7: 100,
        },
      }),
      "purchases",
    );
    expect(purchases[2].amount).toBe(25);
  });

  it("leaves the sheet's own analysis total out of the journal", async () => {
    // The analysis columns restate a row's amount under its code letter, and
    // a mileage claim is priced in a column of its own. Neither is an entry.
    const purchases = await taxiJournal(taxiSheets({ purchaseRows: { F5: { formula: 'IF(D5="d",F5," ")', value: 52 } } }), "purchases");
    expect(purchases).toEqual([]);
  });
});

describe("extractTaxiTransactions — the exported book", () => {
  async function exportedTaxiBook(sheets = taxiSheets()) {
    const dir = mkdtempSync(join(tmpdir(), "xlsx-exporter-taxi-"));
    const buffer = await buildWorkbook(sheets);
    writeFileSync(join(dir, "book.xlsx"), buffer);
    const lines = await extractTaxiTransactions(buffer);
    return { book: await extractBook(await workbookSetFromDirectory(dir), "taxi", lines, TAXI_CELL_MAP), lines };
  }

  it("conforms to the published v2 book schema and declares every account its lines name", async () => {
    const { book, lines } = await exportedTaxiBook();
    expect(validateBook(book).errors).toEqual([]);
    expect(validateLines(lines, book).errors).toEqual([]);
  });

  it("keeps the taxi chart's fixed assets among the purchases, not the assets", async () => {
    const { book } = await exportedTaxiBook(taxiSheets({ purchaseRows: { A6: TAXI_FIRST_DAY + 2, B6: "Amazon", D6: "f", F6: 200 } }));
    expect(book.accounts.purchases["fixed-asset-purchases"]).toEqual({
      "accountMainDescription": "Fixed Assets Motor Vehicles",
      "diya-gl:column": "S",
      "diya-gl:accountClass": "asset",
    });
    expect(book.accounts.assets).toBeUndefined();
  });

  it("carries the trade, postcode and UTR off the cells the form reads", async () => {
    const { book } = await exportedTaxiBook();
    expect(book.entityInformation.organizationIdentifier).toBe("SP Sixty Driving");
    expect(book.entityInformation.organizationDescription).toBe("Private hire and taxi driving services");
    expect(book.entityInformation.organizationPostcode).toBe("DE1 2GH");
    expect(book.entityInformation.taxRegistrationNumber).toBe("5566778899");
    expect(book.entityInformation.organizationAddressLine).toBeUndefined();
    expect(book.entityInformation.organizationTown).toBeUndefined();
  });
});

describe("extractTaxiTransactions — the extraction map", () => {
  it("records every Sales and Purchases line it exports on the synthesised week", async () => {
    const map = bstExtractionMap("taxi");
    const lines = await extractTaxiTransactions(await buildWorkbook(taxiSheets()), map);
    expect(lines.length).toBe(6);
    expect(map.lines().length).toBe(6);

    // Row 6 carries both a fare and its own other income, recorded as two
    // regions against the same row; lineForCell answers whichever region's
    // own columns actually hold the cell asked for, not just the last one
    // recorded.
    const otherIncomeLine = lines.find((line) => line.accountMainID === "other-business-income");
    const found = map.lineForCell(null, "SalesApr", "F6");
    expect(found.readAs).toBe("amount");
    expect(found.entryNumber).toBe(otherIncomeLine.entryNumber);
  });
});

describe("isTaxiInputCell", () => {
  it("counts every taxiBookFieldCells() cell as an input cell", () => {
    for (const { sheet, cell } of taxiBookFieldCells()) {
      expect(isTaxiInputCell(sheet, cell), `${sheet}!${cell}`).toBe(true);
    }
  });

  it("counts a Sales day row's customer and mileage columns as input, and its takings/other-income columns as not", () => {
    expect(isTaxiInputCell("SalesApr", "C5")).toBe(true);
    expect(isTaxiInputCell("SalesApr", "D5")).toBe(true);
    expect(isTaxiInputCell("SalesApr", "E5")).toBe(false);
    expect(isTaxiInputCell("SalesApr", "F5")).toBe(false);
  });

  it("counts a Purchases row's expense-code prompt and account carrier as input to row 204, past it as not", () => {
    expect(isTaxiInputCell("PurchasesApr", "D5")).toBe(true);
    expect(isTaxiInputCell("PurchasesApr", `${ACCOUNT_ID_COLUMN}5`)).toBe(true);
    expect(isTaxiInputCell("PurchasesApr", "D204")).toBe(true);
    expect(isTaxiInputCell("PurchasesApr", "D205")).toBe(false);
  });

  it("counts the Fixed Assets cost, personal-use and marker columns of the blocks the writer fills as input, their header rows as not", () => {
    expect(isTaxiInputCell("Fixed Assets", "D47")).toBe(true);
    expect(isTaxiInputCell("Fixed Assets", "F47")).toBe(true);
    expect(isTaxiInputCell("Fixed Assets", "R47")).toBe(true);
    expect(isTaxiInputCell("Fixed Assets", "D36")).toBe(true);
    expect(isTaxiInputCell("Fixed Assets", "F36")).toBe(true);
    expect(isTaxiInputCell("Fixed Assets", "R36")).toBe(true);
    expect(isTaxiInputCell("Fixed Assets", "D46")).toBe(false);
    expect(isTaxiInputCell("Fixed Assets", "I36")).toBe(false);
  });
});

describe("extractMetadata — Taxi reads its description off C8, not C7", () => {
  it("reads the name and description the writer puts on the Business Details sheet", async () => {
    const buffer = await buildWorkbook(taxiSheets());
    const metadata = await extractMetadata(buffer, "taxi");
    expect(metadata.organizationIdentifier).toBe("SP Sixty Driving");
    expect(metadata.organizationDescription).toBe("Private hire and taxi driving services");
  });
});

// ── The payslip block a month tab puts under its weekly blocks ─────────────
//
// A month tab stacks one ten-row block per tax week from row 8, then the
// monthly payroll block below them, so the block starts at row 48 in a
// four-week month, 58 in a five-week one and 68 in the six-week last month.
// The exporter has to follow the month's own layout: a fixed-row read brings
// back the four-week months and silently loses the rest.

const PAYSLIP_MONTH_TABS = ["Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar"];

// One employee's line on a month's block, plus the wages-paid date above it.
function payslipBlock(blockRow, { paidOn, name, grossPay, incomeTax, employeeNI, netPay, employerNI, reference }) {
  return {
    [`M${blockRow + 1}`]: paidOn,
    [`F${blockRow + 3}`]: name,
    [`M${blockRow + 3}`]: grossPay,
    [`N${blockRow + 3}`]: incomeTax,
    [`O${blockRow + 3}`]: employeeNI,
    [`R${blockRow + 3}`]: netPay,
    [`S${blockRow + 3}`]: reference,
    [`T${blockRow + 3}`]: employerNI,
  };
}

async function exportedPayroll(blocksByTab) {
  const dir = mkdtempSync(join(tmpdir(), "xlsx-exporter-payslips-"));
  const sheets = { Employee: {} };
  for (const tab of PAYSLIP_MONTH_TABS) sheets[tab] = blocksByTab[tab] || {};
  writeFileSync(join(dir, "Payslips.xlsx"), await buildWorkbook(sheets));
  return extractPayrollTransactions(await workbookSetFromDirectory(dir), "ltd");
}

describe("extractPayrollTransactions — the month's own block row", () => {
  const employee = {
    name: "Alice Johnson",
    grossPay: 3500,
    incomeTax: 530,
    employeeNI: 200,
    netPay: 2770,
    employerNI: 382.5,
    reference: "PAY-EMP001",
  };

  it("reads a four-week month's block from row 48", async () => {
    const lines = await exportedPayroll({ Apr: payslipBlock(48, { paidOn: 45777, ...employee }) });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({
      "sourceJournalID": "payroll",
      "postingDate": "2025-04-30",
      "amount": 3500,
      "detailComment": "Alice Johnson",
      "documentReference": "PAY-EMP001",
      "diya-gl:employerNI": 382.5,
      "diya-gl:netPay": 2770,
    });
  });

  it("reads a five-week month's block from row 58, where a fixed-row read finds nothing", async () => {
    const lines = await exportedPayroll({ Jun: payslipBlock(58, { paidOn: 45838, ...employee }) });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ postingDate: "2025-06-30", amount: 3500, detailComment: "Alice Johnson" });
  });

  it("reads the six-week last month's block from row 68", async () => {
    const lines = await exportedPayroll({ Mar: payslipBlock(68, { paidOn: 46112, ...employee }) });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ postingDate: "2026-03-31", amount: 3500 });
  });

  it("brings every month back whatever the weeks each one holds", async () => {
    const blocksByTab = {};
    // 4, 4 and 5 weeks a quarter, with a sixth on the last month.
    const weeks = [4, 4, 5, 4, 4, 5, 4, 4, 5, 4, 4, 6];
    PAYSLIP_MONTH_TABS.forEach((tab, index) => {
      blocksByTab[tab] = payslipBlock(8 + 10 * weeks[index], { paidOn: 45777 + index * 30, ...employee, reference: `PAY-${tab}` });
    });
    const lines = await exportedPayroll(blocksByTab);
    expect(lines).toHaveLength(12);
    expect(lines.map((line) => line.documentReference)).toEqual(PAYSLIP_MONTH_TABS.map((tab) => `PAY-${tab}`));
  });

  it("takes no line from a block row the sheet holds no pay on", async () => {
    const lines = await exportedPayroll({ Jun: { M59: 45838, N61: 0, O61: 0, T61: 0 } });
    expect(lines).toEqual([]);
  });
});

// ── The Ltd company registers and payroll: members, directors, employees ──
//
// RegisterofMembers, Directors&Secretary and the Payslips Employee sheet each
// carry one of the book's registers. A director who also holds shares is
// dated and counted from the register of members, the same link the writer
// draws when it fills DirectorsInterests.

const LTD_APRIL_THIRTIETH = 45777; // 2025-04-30
const LTD_MAY_THIRTY_FIRST = 45808; // 2025-05-31
const CAROL_ACQUIRED = 43831; // 2020-01-01
const DAVID_ACQUIRED = 44362; // 2021-06-15
const BOB_JOINED = 45809; // 2025-06-01, after the payroll year opens on 2025-04-06

// periodCovered() takes the accounting period from a posting; a register
// test that carries no transaction of its own still needs one to date the
// package by.
const DUMMY_POSTING = { sourceJournalID: "sales", postingDate: "2025-04-01", accountMainID: "sales-product-a", amount: 1 };

function employeeSheetBlock(base, { surname, forenames, startDateSerial, weekly = false, niCategory = "A" }) {
  const cells = {
    [`D${base + 2}`]: surname,
    [`D${base + 3}`]: forenames,
    [`D${base + 15}`]: weekly ? "W" : "M",
    [`D${base + 16}`]: 1,
    [`D${base + 17}`]: niCategory,
  };
  if (startDateSerial !== undefined) cells[`D${base + 11}`] = startDateSerial;
  return cells;
}

async function ltdRegistersPackage({
  registerofMembers = {},
  directorsAndSecretary = {},
  payslipsApril = {},
  payslipsMay = {},
  employee = {},
} = {}) {
  return writePackage({
    "Financialaccounts.xlsx": { OpenAccounts: { E2: "Precision Code Ltd" } },
    "Sales.xlsx": { Apr: { G2: 20 } },
    "Purchases.xlsx": { Apr: {} },
    "Payslips.xlsx": { Employee: employee, Apr: payslipsApril, May: payslipsMay },
    "Companysecretary.xlsx": { "RegisterofMembers": registerofMembers, "Directors&Secretary": directorsAndSecretary },
  });
}

describe("extractBook — the Ltd registers of members and directors", () => {
  const registerofMembers = {
    A3: "Carol Smith",
    C3: CAROL_ACQUIRED,
    F3: 1,
    G3: 60,
    A4: "David Brown",
    C4: DAVID_ACQUIRED,
    F4: 1,
    G4: 25,
  };
  const directorsAndSecretary = {
    A2: "Carol Smith",
    D2: "Managing Director",
    // Row 3 is the template's own secretary placeholder: a capacity with no
    // name, exactly the shape the shipped Directors&Secretary sheet carries
    // for an officer the generator never wrote.
    D3: "Company Secretary",
  };

  async function exportedRegisters() {
    const dir = await ltdRegistersPackage({ registerofMembers, directorsAndSecretary, employee: {} });
    return extractBook(await workbookSetFromDirectory(dir), "ltd", [DUMMY_POSTING], LTD_CELL_MAP);
  }

  it("reads the register of members back with the shares and the date each holding was acquired", async () => {
    const book = await exportedRegisters();
    expect(book.members).toEqual([
      { memberID: "M1", name: "Carol Smith", shares: 60, nominalValue: 1, acquiredDate: "2020-01-01" },
      { memberID: "M2", name: "David Brown", shares: 25, nominalValue: 1, acquiredDate: "2021-06-15" },
    ]);
  });

  it("reads a nominal value of 20p off column F onto every member", async () => {
    const dir = await ltdRegistersPackage({
      registerofMembers: { ...registerofMembers, F3: 0.2, F4: 0.2 },
      directorsAndSecretary,
      employee: {},
    });
    const book = await extractBook(await workbookSetFromDirectory(dir), "ltd", [DUMMY_POSTING], LTD_CELL_MAP);
    expect(book.members.map((member) => member.nominalValue)).toEqual([0.2, 0.2]);
  });

  it("refuses a member who holds shares on a row with no nominal value", async () => {
    const { F4, ...withoutNominal } = registerofMembers;
    const dir = await ltdRegistersPackage({ registerofMembers: withoutNominal, directorsAndSecretary, employee: {} });
    await expect(extractBook(await workbookSetFromDirectory(dir), "ltd", [DUMMY_POSTING], LTD_CELL_MAP)).rejects.toThrow(
      /David Brown.*no nominal value/,
    );
  });

  it("names a director from Directors&Secretary and dates and counts their holding off the register of members", async () => {
    const book = await exportedRegisters();
    expect(book.directors).toEqual([{ name: "Carol Smith", role: "Managing Director", shares: 60, appointed: "2020-01-01" }]);
  });

  it("takes no director from a capacity-only row the writer never put a name on", async () => {
    const book = await exportedRegisters();
    expect(book.directors.find((director) => director.role === "Company Secretary")).toBeUndefined();
  });

  it("leaves shares and appointed off a director who holds no shares", async () => {
    const dir = await ltdRegistersPackage({
      registerofMembers: {},
      directorsAndSecretary: { A2: "Priya Patel", D2: "Finance Director" },
    });
    const book = await extractBook(await workbookSetFromDirectory(dir), "ltd", [DUMMY_POSTING], LTD_CELL_MAP);
    expect(book.directors).toEqual([{ name: "Priya Patel", role: "Finance Director" }]);
  });

  it("breaks only the shares a corrupted RegisterofMembers cell carries, on both the member and the director it names", async () => {
    const dir = await ltdRegistersPackage({ registerofMembers, directorsAndSecretary, employee: {} });
    const before = await extractBook(await workbookSetFromDirectory(dir), "ltd", [DUMMY_POSTING], LTD_CELL_MAP);

    const path = resolve(dir, "Companysecretary.xlsx");
    const zip = await JSZip.loadAsync(readFileSync(path));
    const sheetPath = "xl/worksheets/sheet1.xml";
    const xml = await zip.file(sheetPath).async("string");
    zip.file(sheetPath, xml.replace(`<c r="G3"><v>60</v></c>`, `<c r="G3"><v>99</v></c>`));
    writeFileSync(path, await zip.generateAsync({ type: "nodebuffer" }));

    const after = await extractBook(await workbookSetFromDirectory(dir), "ltd", [DUMMY_POSTING], LTD_CELL_MAP);
    expect(after.members[0].shares).toBe(99);
    expect(after.directors[0].shares).toBe(99);
    expect(after.members[1]).toEqual(before.members[1]);
    expect(after.directors[0].name).toBe(before.directors[0].name);
    expect(after.directors[0].appointed).toBe(before.directors[0].appointed);
  });
});

describe("extractBook — the Ltd payroll register", () => {
  async function payrollLinesFor(dir) {
    return extractPayrollTransactions(await workbookSetFromDirectory(dir), "ltd");
  }

  it("recovers the book's own employee id from the payslip reference, not the sheet's payroll number", async () => {
    const dir = await ltdRegistersPackage({
      employee: employeeSheetBlock(13, { surname: "Johnson", forenames: "Alice", startDateSerial: BOB_JOINED }),
      payslipsApril: payslipBlock(48, {
        paidOn: LTD_APRIL_THIRTIETH,
        name: "Alice Johnson",
        grossPay: 3500,
        incomeTax: 530,
        employeeNI: 200,
        netPay: 2770,
        employerNI: 382.5,
        reference: "PAY-EMP007-2025-04",
      }),
    });
    const lines = await payrollLinesFor(dir);
    const book = await extractBook(await workbookSetFromDirectory(dir), "ltd", lines, LTD_CELL_MAP);
    expect(book.employees[0].employeeID).toBe("EMP007");
  });

  it("falls back to the sheet's own payroll number when no payslip names the employee", async () => {
    const dir = await ltdRegistersPackage({
      employee: employeeSheetBlock(13, { surname: "Johnson", forenames: "Alice", startDateSerial: BOB_JOINED }),
      payslipsApril: {},
    });
    const lines = [...(await payrollLinesFor(dir)), DUMMY_POSTING];
    const book = await extractBook(await workbookSetFromDirectory(dir), "ltd", lines, LTD_CELL_MAP);
    expect(book.employees[0].employeeID).toBe("1");
  });

  it("takes the first month's gross pay as the book's per-period figure, not the year's running total", async () => {
    const dir = await ltdRegistersPackage({
      employee: employeeSheetBlock(13, { surname: "Johnson", forenames: "Alice", startDateSerial: BOB_JOINED }),
      payslipsApril: payslipBlock(48, {
        paidOn: LTD_APRIL_THIRTIETH,
        name: "Alice Johnson",
        grossPay: 3500,
        incomeTax: 530,
        employeeNI: 200,
        netPay: 2770,
        employerNI: 382.5,
        reference: "PAY-EMP001-2025-04",
      }),
      payslipsMay: payslipBlock(48, {
        paidOn: LTD_MAY_THIRTY_FIRST,
        name: "Alice Johnson",
        grossPay: 4000,
        incomeTax: 600,
        employeeNI: 220,
        netPay: 3180,
        employerNI: 430,
        reference: "PAY-EMP001-2025-05",
      }),
    });
    const lines = await payrollLinesFor(dir);
    const book = await extractBook(await workbookSetFromDirectory(dir), "ltd", lines, LTD_CELL_MAP);
    expect(book.employees[0].grossPay).toBe(3500);
  });

  it("reads an employee's start date off the Employee sheet's own cell", async () => {
    const dir = await ltdRegistersPackage({
      employee: employeeSheetBlock(13, { surname: "Johnson", forenames: "Alice", startDateSerial: BOB_JOINED }),
      payslipsApril: payslipBlock(48, {
        paidOn: LTD_APRIL_THIRTIETH,
        name: "Alice Johnson",
        grossPay: 3500,
        incomeTax: 530,
        employeeNI: 200,
        netPay: 2770,
        employerNI: 382.5,
        reference: "PAY-EMP001-2025-04",
      }),
    });
    const lines = await payrollLinesFor(dir);
    const book = await extractBook(await workbookSetFromDirectory(dir), "ltd", lines, LTD_CELL_MAP);
    expect(book.employees[0].startDate).toBe("2025-06-01");
  });

  it("recovers isDirector but not a real NI category from the sheet's shared director-flag cell", async () => {
    const dir = await ltdRegistersPackage({
      employee: employeeSheetBlock(39, { surname: "Smith", forenames: "Carol", startDateSerial: CAROL_ACQUIRED, niCategory: "D" }),
      payslipsApril: payslipBlock(48, {
        paidOn: LTD_APRIL_THIRTIETH,
        name: "Carol Smith",
        grossPay: 1048,
        incomeTax: 0,
        employeeNI: 0,
        netPay: 1048,
        employerNI: 7.2,
        reference: "PAY-EMP003-2025-04",
      }),
    });
    const lines = await payrollLinesFor(dir);
    const book = await extractBook(await workbookSetFromDirectory(dir), "ltd", lines, LTD_CELL_MAP);
    expect(book.employees[0]).toMatchObject({ isDirector: true });
    expect(book.employees[0].niCategory).toBeUndefined();
  });

  it("breaks only the employee id a corrupted payslip reference carries", async () => {
    const dir = await ltdRegistersPackage({
      employee: employeeSheetBlock(13, { surname: "Johnson", forenames: "Alice", startDateSerial: BOB_JOINED }),
      payslipsApril: payslipBlock(48, {
        paidOn: LTD_APRIL_THIRTIETH,
        name: "Alice Johnson",
        grossPay: 3500,
        incomeTax: 530,
        employeeNI: 200,
        netPay: 2770,
        employerNI: 382.5,
        reference: "PAY-EMP007-2025-04",
      }),
    });
    const before = await extractBook(await workbookSetFromDirectory(dir), "ltd", await payrollLinesFor(dir), LTD_CELL_MAP);
    expect(before.employees[0].employeeID).toBe("EMP007");

    const path = resolve(dir, "Payslips.xlsx");
    const zip = await JSZip.loadAsync(readFileSync(path));
    const sheetMap = await buildSheetMap(zip);
    const sheetPath = sheetMap.get("Apr");
    const xml = await zip.file(sheetPath).async("string");
    zip.file(
      sheetPath,
      xml.replace(`t="inlineStr"><is><t>PAY-EMP007-2025-04</t></is>`, `t="inlineStr"><is><t>not a payslip reference</t></is>`),
    );
    writeFileSync(path, await zip.generateAsync({ type: "nodebuffer" }));

    const lines = await payrollLinesFor(dir);
    const after = await extractBook(await workbookSetFromDirectory(dir), "ltd", lines, LTD_CELL_MAP);
    expect(after.employees[0].employeeID).toBe("1");
    expect(after.employees[0].name).toBe(before.employees[0].name);
    expect(after.employees[0].grossPay).toBe(before.employees[0].grossPay);
  });
});

// ── The registers the Fixed Assets workbook carries ────────────────────────
//
// A single-file package records an in-year asset purchase on its own Fixed
// Assets sheet, and the multi-file packages keep their hire purchase
// agreements on Fixedassets.xlsx's HPfinance sheet. Both are registers the
// book declares, so both have to survive the export.

const HP_JUNE_FIRST = 45809; // 2025-06-01
const HP_SEPTEMBER_FIRST = 45901; // 2025-09-01

function hpAgreementRow(row, { started, financeCompany, reference, financed, admin, interest, months, supplier }) {
  return {
    [`B${row}`]: started,
    [`C${row}`]: financeCompany,
    [`D${row}`]: reference,
    [`E${row}`]: financed,
    [`F${row}`]: admin,
    [`G${row}`]: interest,
    [`H${row}`]: months,
    // The sheet works the monthly payment out for itself, so a cached
    // formula result sits beside the entered figures.
    [`I${row}`]: { formula: `IF(E${row}>0,(E${row}+F${row}+G${row})/H${row}," ")`, value: 750 },
    [`L${row}`]: supplier,
  };
}

const HP_FINANCE_SHEET = {
  ...hpAgreementRow(8, {
    started: HP_JUNE_FIRST,
    financeCompany: "Close Brothers Asset Finance",
    reference: "HP-2025-01",
    financed: 13000,
    admin: 200,
    interest: 1800,
    months: 20,
    supplier: "Precision Tooling Supplies",
  }),
  ...hpAgreementRow(10, {
    started: HP_SEPTEMBER_FIRST,
    financeCompany: "Close Brothers Asset Finance",
    reference: "HP-2025-02",
    financed: 7000,
    admin: 100,
    interest: 1000,
    months: 20,
    supplier: "Precision Tooling Supplies",
  }),
};

async function ltdPackageWithFixedAssets(fixedAssetsSheets) {
  return writePackage({
    "Financialaccounts.xlsx": { OpenAccounts: { E2: "Precision Code Ltd" } },
    "Sales.xlsx": { Apr: { G2: 20 } },
    "Purchases.xlsx": { Apr: {} },
    "Fixedassets.xlsx": fixedAssetsSheets,
  });
}

describe("extractBook — the hire purchase agreements", () => {
  it("reads every agreement the HPfinance block names", async () => {
    const dir = await ltdPackageWithFixedAssets({ Schedule: {}, HPfinance: HP_FINANCE_SHEET });
    const book = await extractBook(await workbookSetFromDirectory(dir), "ltd", [DUMMY_POSTING], LTD_CELL_MAP);
    expect(book.hpAgreements).toEqual([
      {
        agreementID: "HP-2025-01",
        amountFinanced: 13000,
        adminCharges: 200,
        totalInterest: 1800,
        termMonths: 20,
        startDate: "2025-06-01",
        financeCompany: "Close Brothers Asset Finance",
        supplier: "Precision Tooling Supplies",
      },
      {
        agreementID: "HP-2025-02",
        amountFinanced: 7000,
        adminCharges: 100,
        totalInterest: 1000,
        termMonths: 20,
        startDate: "2025-09-01",
        financeCompany: "Close Brothers Asset Finance",
        supplier: "Precision Tooling Supplies",
      },
    ]);
  });

  it("breaks only the agreement whose amount financed a corrupted cell carries", async () => {
    const dir = await ltdPackageWithFixedAssets({ Schedule: {}, HPfinance: HP_FINANCE_SHEET });
    const before = await extractBook(await workbookSetFromDirectory(dir), "ltd", [DUMMY_POSTING], LTD_CELL_MAP);

    const path = resolve(dir, "Fixedassets.xlsx");
    const zip = await JSZip.loadAsync(readFileSync(path));
    const sheetPath = (await buildSheetMap(zip)).get("HPfinance");
    const xml = await zip.file(sheetPath).async("string");
    zip.file(sheetPath, xml.replace(`<c r="E8"><v>13000</v></c>`, `<c r="E8"><v>99</v></c>`));
    writeFileSync(path, await zip.generateAsync({ type: "nodebuffer" }));

    const after = await extractBook(await workbookSetFromDirectory(dir), "ltd", [DUMMY_POSTING], LTD_CELL_MAP);
    expect(after.hpAgreements[0].amountFinanced).toBe(99);
    expect({ ...after.hpAgreements[0], amountFinanced: 13000 }).toEqual(before.hpAgreements[0]);
    expect(after.hpAgreements[1]).toEqual(before.hpAgreements[1]);
  });

  it("leaves a row with no amount financed out of the register", async () => {
    const dir = await ltdPackageWithFixedAssets({
      Schedule: {},
      HPfinance: { ...HP_FINANCE_SHEET, E10: 0 },
    });
    const book = await extractBook(await workbookSetFromDirectory(dir), "ltd", [DUMMY_POSTING], LTD_CELL_MAP);
    expect(book.hpAgreements.map((agreement) => agreement.agreementID)).toEqual(["HP-2025-01"]);
  });
});

describe("extractBook — the single-file fixed asset register", () => {
  const LAPTOP_BOUGHT = 45792; // 2025-05-15
  const VAN_BOUGHT = 45955; // 2025-10-25

  async function bstAssetPackage(fixedAssets) {
    const dir = mkdtempSync(join(tmpdir(), "xlsx-exporter-assets-"));
    writeFileSync(join(dir, "Financialaccounts.xlsx"), await buildWorkbook({ ...bstSheets(), "Fixed Assets": fixedAssets }));
    return dir;
  }

  it("reads the Basic Sole Trader addition block back as the book's asset register", async () => {
    const dir = await bstAssetPackage({
      B67: LAPTOP_BOUGHT,
      C67: "New laptop for development",
      D67: "PUR-FA-001",
      E67: 1800,
      B69: VAN_BOUGHT,
      C69: "Ford Transit Custom van",
      D69: "PUR-FA-002",
      E69: 36000,
    });
    const book = await extractBook(await workbookSetFromDirectory(dir), "bst", [DUMMY_POSTING], CELL_MAP);
    expect(book.fixedAssets).toEqual([
      { assetID: "FA-0001", cost: 1800, description: "New laptop for development", acquiredDate: "2025-05-15" },
      { assetID: "FA-0002", cost: 36000, description: "Ford Transit Custom van", acquiredDate: "2025-10-25" },
    ]);
  });

  it("breaks only the asset whose cost a corrupted cell carries", async () => {
    const dir = await bstAssetPackage({
      B67: LAPTOP_BOUGHT,
      C67: "New laptop for development",
      E67: 1800,
      B68: VAN_BOUGHT,
      C68: "Ford Transit Custom van",
      E68: 36000,
    });
    const before = await extractBook(await workbookSetFromDirectory(dir), "bst", [DUMMY_POSTING], CELL_MAP);

    const path = resolve(dir, findXlsx(dir));
    const zip = await JSZip.loadAsync(readFileSync(path));
    const sheetPath = (await buildSheetMap(zip)).get("Fixed Assets");
    const xml = await zip.file(sheetPath).async("string");
    zip.file(sheetPath, xml.replace(`<c r="E67"><v>1800</v></c>`, `<c r="E67"><v>7</v></c>`));
    writeFileSync(path, await zip.generateAsync({ type: "nodebuffer" }));

    const after = await extractBook(await workbookSetFromDirectory(dir), "bst", [DUMMY_POSTING], CELL_MAP);
    expect(after.fixedAssets[0].cost).toBe(7);
    expect(after.fixedAssets[0].description).toBe(before.fixedAssets[0].description);
    expect(after.fixedAssets[1]).toEqual(before.fixedAssets[1]);
  });
});

// ── The named debtor and creditor ledgers ──────────────────────────────────

describe("extractBook — the named ledgers", () => {
  it("reads the Ltd opening and closing sheets back in that order", async () => {
    const dir = await writePackage({
      "Financialaccounts.xlsx": { OpenAccounts: { E2: "Precision Code Ltd" } },
      "Sales.xlsx": {
        Apr: { G2: 20 },
        OpeningDebtors: { B5: "Acme Corp", C5: "INV-0901", F5: 7200 },
        ClosingDebtors: { B5: "WidgetWorks", C5: "INV-2104", F5: 1440 },
      },
      "Purchases.xlsx": {
        Apr: {},
        OpeningCreditors: { B5: "WorkSpace Ltd", C5: "WS-2403", F5: 1200 },
        ClosingCreditors: { B5: "BT Business", C5: "BT-2603", F5: 60 },
      },
    });
    const book = await extractBook(await workbookSetFromDirectory(dir), "ltd", [DUMMY_POSTING], LTD_CELL_MAP);
    expect(book.debtors).toEqual([
      { counterparty: "Acme Corp", invoice: "INV-0901", amount: 7200, timing: "opening" },
      { counterparty: "WidgetWorks", invoice: "INV-2104", amount: 1440, timing: "closing" },
    ]);
    expect(book.creditors).toEqual([
      { counterparty: "WorkSpace Ltd", invoice: "WS-2403", amount: 1200, timing: "opening" },
      { counterparty: "BT Business", invoice: "BT-2603", amount: 60, timing: "closing" },
    ]);
  });

  // The Basic Sole Trader sheet names nobody. It takes one figure a side --
  // what was owed when the year opened -- and computes every month row off
  // the Sales and Purchases tabs, so a book read back from it carries the two
  // opening balances and no named ledger at all.
  it("reads the two Owed start year figures off the single-file Debtors & Creditors sheet", async () => {
    const dir = mkdtempSync(join(tmpdir(), "xlsx-exporter-ledger-"));
    writeFileSync(
      join(dir, "Financialaccounts.xlsx"),
      await buildWorkbook({ ...bstSheets(), "Debtors & Creditors": { C3: 10800, F3: 2220 } }),
    );
    const book = await extractBook(await workbookSetFromDirectory(dir), "bst", [DUMMY_POSTING], CELL_MAP);
    expect(book.openingBalances).toEqual({ tradeDebtors: 10800, tradeCreditors: 2220 });
    expect(book.debtors).toBeUndefined();
    expect(book.creditors).toBeUndefined();
  });

  it("leaves the opening balances off a sheet that states neither figure", async () => {
    const dir = mkdtempSync(join(tmpdir(), "xlsx-exporter-ledger-"));
    writeFileSync(join(dir, "Financialaccounts.xlsx"), await buildWorkbook({ ...bstSheets(), "Debtors & Creditors": {} }));
    const book = await extractBook(await workbookSetFromDirectory(dir), "bst", [DUMMY_POSTING], CELL_MAP);
    expect(book.openingBalances).toBeUndefined();
  });

  it("breaks only the side whose Owed start year cell is corrupted", async () => {
    const dir = mkdtempSync(join(tmpdir(), "xlsx-exporter-ledger-"));
    writeFileSync(
      join(dir, "Financialaccounts.xlsx"),
      await buildWorkbook({ ...bstSheets(), "Debtors & Creditors": { C3: 10800, F3: 2220 } }),
    );
    const before = await extractBook(await workbookSetFromDirectory(dir), "bst", [DUMMY_POSTING], CELL_MAP);

    const path = resolve(dir, findXlsx(dir));
    const zip = await JSZip.loadAsync(readFileSync(path));
    const sheetPath = (await buildSheetMap(zip)).get("Debtors & Creditors");
    const xml = await zip.file(sheetPath).async("string");
    zip.file(sheetPath, xml.replace(`<c r="C3"><v>10800</v></c>`, `<c r="C3"><v>1</v></c>`));
    writeFileSync(path, await zip.generateAsync({ type: "nodebuffer" }));

    const after = await extractBook(await workbookSetFromDirectory(dir), "bst", [DUMMY_POSTING], CELL_MAP);
    expect(after.openingBalances.tradeDebtors).toBe(1);
    expect(after.openingBalances.tradeCreditors).toBe(before.openingBalances.tradeCreditors);
  });
});

// The Admin sheet prices every mileage-log row. A workbook without it used to
// export a book whose mileage claims were all nil and say nothing about why.
describe("the Admin sheet the mileage rates are priced from", () => {
  it("throws by name rather than pricing the claims at zero", async () => {
    const sheets = bstSheets({ purchaseRows: { A6: APRIL_SEVENTH, B6: "Shell", E6: "m", F6: 120 } });
    delete sheets.Admin;
    const buffer = await buildWorkbook(sheets);

    await expect(extractBstTransactions(buffer)).rejects.toThrow(AdminSheetMissingError);
    await expect(extractBstTransactions(buffer)).rejects.toThrow(/sheet "Admin" not found/);
  });

  it("prices them from the sheet when it is there", async () => {
    const buffer = await buildWorkbook(bstSheets({ purchaseRows: { A6: APRIL_SEVENTH, B6: "Shell", E6: "m", F6: 120 } }));
    const lines = await extractBstTransactions(buffer);
    const mileageLine = lines.find((line) => line.measurableUnitOfMeasure === "miles");
    expect(mileageLine.measurableQuantity).toBe(120);
  });
});

describe("extractBook — the Schedule's asset attributes and disposals", () => {
  const VAN_BOUGHT = 44562; // 2022-01-01
  const VAN_SOLD = 45777; // 2025-04-30
  const MOTOR_EXISTING_ROW = 50;

  function scheduleWithVan(overrides = {}) {
    return {
      // The class block's own rate cell, which every asset row in the block
      // reads (H50 = H$43 on the shipped template).
      H43: 0.25,
      B50: VAN_BOUGHT,
      C50: "Van (2.5 years old)",
      E50: 30000,
      F50: 9828,
      H50: { formula: "H$43", value: 0.25 },
      O50: 24000,
      U50: VAN_SOLD,
      V50: 12500,
      ...overrides,
    };
  }

  it("reads an asset's purchase date and disposal back off its own row, and no rate of its own where H reads the class rate", async () => {
    const dir = await ltdPackageWithFixedAssets({ Schedule: scheduleWithVan() });
    const book = await extractBook(await workbookSetFromDirectory(dir), "ltd", [DUMMY_POSTING], LTD_CELL_MAP);
    expect(book.fixedAssets).toEqual([
      {
        assetID: "FA-0001",
        class: "motorVehicles",
        van: true,
        cost: 30000,
        description: "Van (2.5 years old)",
        accumulatedDepreciation: 9828,
        taxWrittenDownValue: 24000,
        acquiredDate: "2022-01-01",
        disposedDate: "2025-04-30",
        disposalProceeds: 12500,
      },
    ]);
  });

  it("reads the rate an asset states in column AH as its own depreciation rate", async () => {
    const dir = await ltdPackageWithFixedAssets({
      Schedule: scheduleWithVan({ AH50: 0.4, H50: { formula: "IF(ISNUMBER(AH50),AH50,H$43)", value: 0.4 } }),
    });
    const book = await extractBook(await workbookSetFromDirectory(dir), "ltd", [DUMMY_POSTING], LTD_CELL_MAP);
    expect(book.fixedAssets[0].depreciationRate).toBe(0.4);
  });

  it("leaves the rate off a leased asset whose H takes the lease term's rate", async () => {
    const dir = await ltdPackageWithFixedAssets({
      Schedule: scheduleWithVan({ AG50: 24, H50: { formula: "IF(N(AG50)>0,MAX(H$43,12/AG50),H$43)", value: 0.5 } }),
    });
    const book = await extractBook(await workbookSetFromDirectory(dir), "ltd", [DUMMY_POSTING], LTD_CELL_MAP);
    expect("depreciationRate" in book.fixedAssets[0]).toBe(false);
  });

  it("breaks only the disposal proceeds a corrupted cell carries", async () => {
    const dir = await ltdPackageWithFixedAssets({ Schedule: scheduleWithVan() });
    const before = await extractBook(await workbookSetFromDirectory(dir), "ltd", [DUMMY_POSTING], LTD_CELL_MAP);

    const path = resolve(dir, "Fixedassets.xlsx");
    const zip = await JSZip.loadAsync(readFileSync(path));
    const sheetPath = (await buildSheetMap(zip)).get("Schedule");
    const xml = await zip.file(sheetPath).async("string");
    zip.file(sheetPath, xml.replace(`<c r="V${MOTOR_EXISTING_ROW}"><v>12500</v></c>`, `<c r="V${MOTOR_EXISTING_ROW}"><v>3</v></c>`));
    writeFileSync(path, await zip.generateAsync({ type: "nodebuffer" }));

    const after = await extractBook(await workbookSetFromDirectory(dir), "ltd", [DUMMY_POSTING], LTD_CELL_MAP);
    expect(after.fixedAssets[0].disposalProceeds).toBe(3);
    expect({ ...after.fixedAssets[0], disposalProceeds: 12500 }).toEqual(before.fixedAssets[0]);
  });

  it("leaves the disposal fields off an asset the year did not sell", async () => {
    const dir = await ltdPackageWithFixedAssets({ Schedule: scheduleWithVan({ U50: undefined, V50: undefined }) });
    const book = await extractBook(await workbookSetFromDirectory(dir), "ltd", [DUMMY_POSTING], LTD_CELL_MAP);
    expect("disposedDate" in book.fixedAssets[0]).toBe(false);
    expect("disposalProceeds" in book.fixedAssets[0]).toBe(false);
  });
});

// ── CIS both ways on the SE journals ───────────────────────────────────────
//
// A construction business sits on both sides of the Construction Industry
// Scheme: it withholds tax from the sub-contractors it buys labour from, and
// its own contractor customers withhold tax from it. The SE package keeps a
// column for each -- Purchases AD "CIS Certificates / Tax Paid" and Sales W
// "Sub contractors only / CIS Tax Deducted" -- and the writer and the export
// have to meet on both. The Company package keeps the same pair one and two
// columns over, at AK and V.

describe("CIS both ways on the SE journals", () => {
  const seCisScenario = {
    sales: { apr: [{ date: "2025-04-10", customer: "Northgate Contracts", code: "a", amount: 1250, cis_deduction: 250 }] },
    purchases: { apr: [{ date: "2025-04-15", supplier: "JB Plastering", code: "g", amount: 1500, cis_deduction: 300 }] },
    metadata: { vat_registered: true },
  };

  it("writes each side of the scheme to the column its own journal keeps for it", () => {
    const writes = seCellWrites(seCisScenario, 2025);
    expect(writes["Sales.xlsx"].Apr.W5).toBe(250);
    expect(writes["Purchases.xlsx"].Apr.AD5).toBe(300);
  });

  it("writes nothing to either column for a journal line carrying no deduction", () => {
    const writes = seCellWrites(
      { sales: { apr: [{ date: "2025-04-10", customer: "HomeStyle Renovations", code: "a", amount: 1250 }] }, metadata: {} },
      2025,
    );
    expect(writes["Sales.xlsx"].Apr).not.toHaveProperty("W5");
  });

  // The whole way round: a diya-gl book through the writer into a package,
  // and the package back out through the export.
  async function seBrickworkPackage() {
    const source = resolve(ROOT, "examples", "brickwork-pro", "se-nonvat");
    const book = parseTOML(readFileSync(resolve(source, "book.toml"), "utf8"));
    const lines = readFileSync(resolve(source, "lines.jsonl"), "utf8")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    const { files } = await saveWorkbookFiles(book, lines);
    const dir = mkdtempSync(join(tmpdir(), "se-cis-both-ways-"));
    for (const file of files) writeFileSync(join(dir, file.name), file.bytes);
    return dir;
  }

  const cisOf = (lines) =>
    lines
      .filter((line) => line["diya-gl:cisDeduction"] !== undefined)
      .map((line) => [line.sourceJournalID, line.postingDate, line.detailComment, line["diya-gl:cisDeduction"]]);

  it("brings both sides back off the package the writer produced", async () => {
    const dir = await seBrickworkPackage();
    const lines = await extractMultiFileTransactions(await workbookSetFromDirectory(dir), "se");
    expect(cisOf(lines)).toEqual([
      ["sales", "2025-05-14", "Northgate Contracts", 200],
      ["purchases", "2025-05-15", "JB Plastering", 1200],
      ["purchases", "2025-08-15", "JB Plastering", 1000],
      ["purchases", "2025-11-15", "Smith Bricklaying", 1000],
      ["purchases", "2026-02-15", "Smith Bricklaying", 800],
    ]);
  }, 60000);

  it("takes the sales figure from column W alone: blanking that one cell drops that one field", async () => {
    const dir = await seBrickworkPackage();
    const before = await extractMultiFileTransactions(await workbookSetFromDirectory(dir), "se");

    const path = resolve(dir, "Sales.xlsx");
    const zip = await JSZip.loadAsync(readFileSync(path));
    const sheetPath = (await buildSheetMap(zip)).get("May");
    const xml = await zip.file(sheetPath).async("string");
    const taxDeducted = /<c r="W6"[^>]*><v>200<\/v><\/c>/;
    expect(xml).toMatch(taxDeducted);
    zip.file(sheetPath, xml.replace(taxDeducted, ""));
    writeFileSync(path, await zip.generateAsync({ type: "nodebuffer" }));

    const after = await extractMultiFileTransactions(await workbookSetFromDirectory(dir), "se");
    expect(cisOf(after)).toEqual(cisOf(before).filter((entry) => entry[0] !== "sales"));
    const changed = after.filter((line, index) => JSON.stringify(line) !== JSON.stringify(before[index]));
    expect(changed.map((line) => line.detailComment)).toEqual(["Northgate Contracts"]);
  }, 60000);

  it("reads a Company sales journal's own CIS column, which sits at V and not at W", async () => {
    const dir = await writePackage({
      "Sales.xlsx": { Apr: { A5: APRIL_SEVENTH, B5: "Northgate Contracts", E5: "a", F5: 1250, V5: 250, W5: 999 } },
      "Purchases.xlsx": { Apr: { A5: APRIL_SEVENTH, B5: "JB Plastering", E5: "g", F5: 1500, AK5: 300 } },
    });
    const lines = await extractMultiFileTransactions(await workbookSetFromDirectory(dir), "ltd");
    expect(cisOf(lines)).toEqual([
      ["sales", "2025-04-07", "Northgate Contracts", 250],
      ["purchases", "2025-04-07", "JB Plastering", 300],
    ]);
  });
});

// LT-T25's cash top-up counter leg (TXN-0918 in the master) is a "BC"-coded
// bank line dated after the period's first day -- a real transfer, not an
// opening balance. cellWrites() used to take any "BC" line as an opening
// balance regardless of date, so this line would land nowhere a
// row-scanning reader looks: not the opening-balance check (which reads
// only the first tab's own literal value, once) and not the payment rows
// (the writer never reaches them for a "BC" line). The round trip through
// the writer and the export is the proof that it does now, on both the
// Company's own book and the SE subset the leg reaches remapped to "X".
describe("the counter leg's round trip through the writer and the export", () => {
  const COUNTER_LEG_FIELDS = [
    "sourceJournalID",
    "postingDate",
    "accountMainID",
    "amount",
    "detailComment",
    "lineItemComment",
    "documentReference",
    "diya-gl:bankCode",
    "debitCreditCode",
    "diya-gl:bankAccountID",
  ];

  function pick(line, fields) {
    return Object.fromEntries(fields.map((field) => [field, line[field]]));
  }

  async function exportedLinesOf(dir, product) {
    const { book, lines } = loadDiyaGlData(resolve(ROOT, dir));
    const { files } = await saveWorkbookFiles(book, lines);
    const stageDir = mkdtempSync(join(tmpdir(), "counter-leg-rt-"));
    try {
      for (const file of files) writeFileSync(join(stageDir, file.name), file.bytes);
      const set = await workbookSetFromDirectory(stageDir);
      return { originalLines: lines, exportedLines: await extractLines(set, product) };
    } finally {
      rmSync(stageDir, { recursive: true, force: true });
    }
  }

  const findCounterLeg = (lines) =>
    lines.find(
      (line) =>
        line.sourceJournalID === "bank" &&
        line.accountMainID === "current-account" &&
        line.amount === 100 &&
        String(line.postingDate).slice(0, 10) === "2025-06-10",
    );

  for (const [product, dir] of [
    ["ltd", "examples/precision-code-ltd/full"],
    ["se", "examples/precision-code-ltd/advanced"],
  ]) {
    it(`brings the ${product} package's counter leg back as the transfer it is, not dropped`, async () => {
      const { originalLines, exportedLines } = await exportedLinesOf(dir, product);
      // The straddling lines are returned on VAT periods either side of the
      // year and reach the workbook's out-of-year entry sheets, which the
      // export does not read, and the stock movement journal comes back as
      // the stock register the Stock sheet's count is, so the journals hold
      // the rest.
      const journalLines = splitStraddlingLines(originalLines).yearLines.filter((line) => lineScopeBlock(line) !== "stock-count-journal");
      expect(exportedLines.length).toBe(journalLines.length);

      const originalLeg = findCounterLeg(originalLines);
      expect(originalLeg, "the master's own counter leg").toBeDefined();

      const exportedLeg = findCounterLeg(exportedLines);
      expect(exportedLeg, "the counter leg comes back as a statement line, not silently dropped").toBeDefined();
      expect(pick(exportedLeg, COUNTER_LEG_FIELDS)).toEqual(pick(originalLeg, COUNTER_LEG_FIELDS));
    }, 60000);
  }
});
