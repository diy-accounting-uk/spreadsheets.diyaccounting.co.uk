// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// workbook-integrity-books.js — the books the written-workbook tests write
// from, one per product, and the workbooks saveWorkbookFiles writes from each.
//
// The Company book is Precision Code Ltd with an opening retained profit of
// £181,062, two directors in [[directors]] and no employee who is a director,
// 100 ordinary shares of £1 held by two members, and two sales and two
// purchases paid on the day (documentType "receipt"). Its rolled-forward book
// carries this year as its prior year.

import JSZip from "jszip";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";
import { loadDiyaGlData } from "../../lib/diya-gl-loader.js";
import { rollForward } from "../../lib/diya-gl-roll-forward.js";
import { saveWorkbookFiles } from "../../lib/product-workbook.js";
import { buildSheetMap, loadSharedStrings, readCellValue } from "../../lib/xlsx-parts.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

export const COMPANY_DIRECTORS = [
  { name: "Carol Smith", role: "Managing Director", shares: 60, appointed: "2020-01-01" },
  { name: "David Brown", role: "Director", shares: 40, appointed: "2021-06-15" },
];
export const COMPANY_MEMBERS = [
  { memberID: "MEM-1", name: "Carol Smith", shares: 60, nominalValue: 1, acquiredDate: "2020-01-01" },
  { memberID: "MEM-2", name: "David Brown", shares: 40, nominalValue: 1, acquiredDate: "2021-06-15" },
];
export const OPENING_RETAINED_PROFIT = 181062;
// The employee who was a director becomes one who is not, so no director
// name can reach the accounts through the payroll.
const RENAMED_EMPLOYEE = { employeeID: "EMP003", name: "Frank Green", role: "Analyst" };
export const RECEIPT_ENTRIES = { sales: ["TXN-0016", "TXN-0029"], purchases: ["TXN-0020", "TXN-0017"] };

function load(dir) {
  return loadDiyaGlData(resolve(ROOT, "examples", ...dir.split("/")));
}

/** The Company book with an opening reserve, two directors, 100 shares and four lines paid on the day. */
export function companyBook() {
  const { book, lines } = load("precision-code-ltd/full");
  const receipts = new Set([...RECEIPT_ENTRIES.sales, ...RECEIPT_ENTRIES.purchases]);
  return {
    book: {
      ...book,
      directors: COMPANY_DIRECTORS.map((director) => ({ ...director })),
      members: COMPANY_MEMBERS.map((member) => ({ ...member })),
      employees: book.employees.map((employee) =>
        employee.employeeID === RENAMED_EMPLOYEE.employeeID
          ? { ...employee, name: RENAMED_EMPLOYEE.name, role: RENAMED_EMPLOYEE.role }
          : employee,
      ),
    },
    lines: lines.map((line) => {
      if (line["diya-gl:employeeID"] === RENAMED_EMPLOYEE.employeeID) return { ...line, detailComment: RENAMED_EMPLOYEE.name };
      if (receipts.has(line.entryNumber)) return { ...line, documentType: "receipt" };
      return line;
    }),
  };
}

/** The Company book's next year, which carries this year's profit and loss as its prior year. */
export function rolledCompanyBook() {
  const { book, lines } = companyBook();
  const rateData = parseTOML(readFileSync(resolve(ROOT, "app", "data", "ltd-2027.toml"), "utf8"));
  return rollForward(book, lines, rateData);
}

/** One book of each other product, each with lines paid on the day where its product records them. */
export const OTHER_PRODUCT_BOOKS = {
  se: "brickwork-pro/se-vat",
  bst: "brickwork-pro/bst-nonvat",
  taxi: "autumn-start-cabs/taxi",
};

export function productBook(product) {
  if (product === "ltd") return companyBook();
  return load(OTHER_PRODUCT_BOOKS[product]);
}

/** The workbooks saveWorkbookFiles writes from a book, by file name. */
export async function writtenWorkbooks(book, lines) {
  const { files } = await saveWorkbookFiles(book, lines);
  return new Map(files.map((file) => [file.name, file.bytes]));
}

/**
 * A reader over one written workbook: read(sheet, cell) gives the stored
 * value, formula(sheet, cell) the formula text or null.
 */
export async function workbookReader(bytes) {
  const zip = await JSZip.loadAsync(bytes);
  const sheets = await buildSheetMap(zip);
  const sharedStrings = await loadSharedStrings(zip);
  const xmlOf = new Map();
  const xml = async (sheet) => {
    if (!sheets.has(sheet)) throw new Error(`The workbook has no sheet "${sheet}"`);
    if (!xmlOf.has(sheet)) xmlOf.set(sheet, await zip.file(sheets.get(sheet)).async("string"));
    return xmlOf.get(sheet);
  };
  return {
    sheetNames: [...sheets.keys()],
    read: async (sheet, cell) => readCellValue(await xml(sheet), cell, sharedStrings),
    formula: async (sheet, cell) => {
      const match = (await xml(sheet)).match(new RegExp(`<c r="${cell}"[^>]*?(?:/>|>(.*?)</c>)`));
      const inner = match && match[1] ? match[1].match(/<f[^>]*>(.*?)<\/f>/) : null;
      return inner ? inner[1] : null;
    },
  };
}
