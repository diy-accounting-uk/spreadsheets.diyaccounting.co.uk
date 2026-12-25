// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// statement-import-xlsx.test.js — a bank statement downloaded as an Excel
// workbook: its rows read from the sheet (dates as Excel serial numbers or
// as text, amounts as numbers), then the same presets, balance check,
// overlap check and import log entry as a CSV export. The Lloyds rows are
// the CSV test's: Precision Code Ltd's book already holds three of them.

import { describe, it, expect, beforeAll } from "vitest";
import { createHash } from "crypto";
import JSZip from "jszip";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { migrateToV5 } from "../lib/diya-gl-v5.js";
import { validateBook } from "../lib/diya-gl-schema.js";
import {
  detectStatementFormat,
  importStatement,
  parseCsvStatement,
  parseXlsxStatement,
  STATEMENT_FORMATS,
  xlsxStatementRows,
} from "../lib/statement-import.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const example = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd", "full"));
const { book, lines } = migrateToV5(example.book, example.lines);
const ACCOUNT = "current-account";
const AT = "2026-04-02T09:15:00.000Z";
const serial = (iso) => Date.parse(`${iso}T00:00:00Z`) / 86400000 + 25569;

const HEADER = [
  "Transaction Date",
  "Transaction Type",
  "Sort Code",
  "Account Number",
  "Transaction Description",
  "Debit Amount",
  "Credit Amount",
  "Balance",
];
const LLOYDS = [
  ["2026-03-31", "FPO", "'30-00-00", "12345678", "Dividend", 6000, null, 14952.6],
  ["2026-03-31", "FPO", "'30-00-00", "12345678", "Smith & Co", 300, null, 20952.6],
  ["2026-03-31", "DD", "'30-00-00", "12345678", "Directors loan interest", 125, null, 21252.6],
  ["2026-03-29", "DEB", "'30-00-00", "12345678", "SHELL WATFORD", 62.4, null, 21377.6],
  ["2026-03-28", "FPI", "'30-00-00", "12345678", "WIDGETWORKS LTD", null, 1440, 21440],
];

const column = (index) => String.fromCharCode(65 + index);
const escape = (text) => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;");

// A workbook as Excel writes one: text in the shared strings table, numbers
// and dates as numbers, or text inline where `inline` says.
async function workbook(sheets, { inline = false } = {}) {
  const strings = [];
  const shared = (text) => {
    if (!strings.includes(text)) strings.push(text);
    return strings.indexOf(text);
  };
  const sheetXml = (rows) =>
    `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows
      .map(
        (row, r) =>
          `<row r="${r + 1}">${row
            .map((value, c) => {
              const ref = `${column(c)}${r + 1}`;
              if (value === null || value === undefined) return "";
              if (typeof value === "number") return `<c r="${ref}"><v>${value}</v></c>`;
              if (inline) return `<c r="${ref}" t="inlineStr"><is><t>${escape(value)}</t></is></c>`;
              return `<c r="${ref}" t="s"><v>${shared(value)}</v></c>`;
            })
            .join("")}</row>`,
      )
      .join("")}</sheetData></worksheet>`;
  const zip = new JSZip();
  const names = Object.keys(sheets);
  names.forEach((name, i) => zip.file(`xl/worksheets/sheet${i + 1}.xml`, sheetXml(sheets[name])));
  zip.file(
    "xl/workbook.xml",
    `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names
      .map((name, i) => `<sheet name="${escape(name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
      .join("")}</sheets></workbook>`,
  );
  zip.file(
    "xl/_rels/workbook.xml.rels",
    `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${names
      .map(
        (_, i) =>
          `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
      )
      .join("")}</Relationships>`,
  );
  if (strings.length > 0) {
    zip.file(
      "xl/sharedStrings.xml",
      `<?xml version="1.0" encoding="UTF-8"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${strings
        .map((text) => `<si><t>${escape(text)}</t></si>`)
        .join("")}</sst>`,
    );
  }
  return zip.generateAsync({ type: "uint8array" });
}

const withSerialDates = [HEADER, ...LLOYDS.map(([date, ...rest]) => [serial(date), ...rest])];
const withTextDates = [HEADER, ...LLOYDS.map(([date, ...rest]) => [date.split("-").reverse().join("/"), ...rest])];

describe("an Excel statement", () => {
  let bytes;
  let rows;
  let result;
  beforeAll(async () => {
    bytes = await workbook({ Statement: withSerialDates });
    rows = await xlsxStatementRows(bytes);
    result = importStatement(book, lines, { rows, bytes, fileName: "lloyds-march.xlsx" }, { bankAccountID: ACCOUNT, importedAt: AT });
  });

  it("is a format the importer names, told by the file's name", () => {
    expect(STATEMENT_FORMATS).toContain("xlsx");
    expect(detectStatementFormat("", { fileName: "Statement.XLSX" })).toBe("xlsx");
  });

  it("reads the sheet's rows, text from the shared strings and numbers as numbers", () => {
    expect(rows[0]).toEqual(HEADER);
    expect(rows[5]).toEqual([serial("2026-03-28"), "FPI", "'30-00-00", "12345678", "WIDGETWORKS LTD", null, 1440, 21440]);
  });

  it("finds the bank's preset, turns the rows round and agrees the balances", () => {
    expect(result).toMatchObject({ format: "xlsx", preset: "lloyds", accepted: true });
    expect(result.statement.rows.map((row) => row.date)).toEqual(["2026-03-28", "2026-03-29", "2026-03-31", "2026-03-31", "2026-03-31"]);
    expect(result.balanceCheck).toMatchObject({ state: "agrees", openingBalance: 20000, closingBalance: 14952.6 });
  });

  it("adds the same two lines as the CSV export, leaving out the three the book holds", () => {
    expect(result.overlap.alreadyInBook.map((one) => one.entryNumber)).toEqual(["TXN-0708", "TXN-0709", "TXN-0710"]);
    expect(result.lines.map((line) => [line.entryNumber, line.postingDate, line.debitCreditCode, line.amount])).toEqual([
      ["TXN-0920", "2026-03-28", "D", 1440],
      ["TXN-0921", "2026-03-29", "C", 62.4],
    ]);
  });

  it("writes an import log entry naming the workbook by the digest of its bytes", () => {
    expect(result.importLogEntry).toMatchObject({
      importID: "IMP-0001",
      fileName: "lloyds-march.xlsx",
      format: "xlsx",
      preset: "lloyds",
      hash: createHash("sha256").update(bytes).digest("hex"),
      rowCount: 5,
      newRowCount: 2,
      alreadyInBookCount: 3,
      balanceCheck: "agrees",
      accepted: true,
      entryNumbers: ["TXN-0920", "TXN-0921"],
    });
    expect(validateBook(result.book).errors).toEqual([]);
  });

  it("names the rows by their digest when the bytes are not passed", () => {
    const { importLogEntry } = importStatement(book, lines, { rows }, { bankAccountID: ACCOUNT });
    expect(importLogEntry.hash).toBe(createHash("sha256").update(JSON.stringify(rows)).digest("hex"));
  });
});

describe("the sheets and cells a workbook can hold", () => {
  it("reads dates written as text and strings written inline", async () => {
    const bytes = await workbook({ Statement: withTextDates }, { inline: true });
    const result = importStatement(book, lines, { rows: await xlsxStatementRows(bytes) }, { bankAccountID: ACCOUNT });
    expect(result.statement.rows.map((row) => row.date)).toEqual(["2026-03-28", "2026-03-29", "2026-03-31", "2026-03-31", "2026-03-31"]);
    expect(result.accepted).toBe(true);
  });

  it("reads an amount a formula left with floating point noise to the penny", async () => {
    const noisy = withSerialDates.map((row, i) => (i === 4 ? [...row.slice(0, 7), 21377.600000000002] : row));
    const result = importStatement(
      book,
      lines,
      { rows: await xlsxStatementRows(await workbook({ Statement: noisy })) },
      { bankAccountID: ACCOUNT },
    );
    expect(result.statement.rows[1].balance).toBe(21377.6);
    expect(result.accepted).toBe(true);
  });

  it("reads a number in a text column as the CSV export writes it, with no pence added", async () => {
    const rows = await xlsxStatementRows(
      await workbook({
        Statement: [
          ["Date", "Description", "Reference", "Transaction ID", "Amount"],
          [serial("2026-03-19"), 2001, 100234, 98765, -12.5],
        ],
      }),
    );
    const statement = parseXlsxStatement(rows);
    const csv = parseCsvStatement("Date,Description,Reference,Transaction ID,Amount\n19/03/2026,2001,100234,98765,-12.50\n");
    expect(statement.rows).toEqual(csv.rows);
    expect(statement.rows[0]).toMatchObject({ description: "2001", memo: "100234", reference: "98765", amount: -1250 });
  });

  it("reads the first sheet, or the one named", async () => {
    const bytes = await workbook({ Summary: [["Account", "Current"]], Transactions: withSerialDates });
    expect((await xlsxStatementRows(bytes))[0]).toEqual(["Account", "Current"]);
    expect((await xlsxStatementRows(bytes, { sheet: "Transactions" }))[0]).toEqual(HEADER);
    await expect(xlsxStatementRows(bytes, { sheet: "Nope" })).rejects.toThrow(
      'The workbook has no sheet "Nope"; it has Summary, Transactions',
    );
  });

  it("refuses rows with no header naming a date and an amount", () => {
    expect(() =>
      importStatement(
        book,
        lines,
        {
          rows: [
            ["a", "b"],
            [1, 2],
          ],
        },
        { bankAccountID: ACCOUNT },
      ),
    ).toThrow("The sheet has no header row naming a date and an amount (or paid in and paid out)");
  });
});
