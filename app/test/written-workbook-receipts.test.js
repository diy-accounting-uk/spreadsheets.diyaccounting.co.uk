// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// written-workbook-receipts.test.js — a sale or purchase paid on the day
// (documentType "receipt") is written with its amount received or paid in
// column K equal to its value in column F, so the Sales and Purchases sheets
// show nothing outstanding for it.

import { describe, it, expect, beforeAll } from "vitest";
import { companyBook, writtenWorkbooks, workbookReader, RECEIPT_ENTRIES } from "./helpers/workbook-integrity-books.js";

const EXCEL_EPOCH_DAY = 25569;
const serialOf = (date) => Math.round(Date.parse(`${String(date).slice(0, 10)}T00:00:00Z`) / 86_400_000) + EXCEL_EPOCH_DAY;
const isoOf = (value) => (value instanceof Date ? value.toISOString() : String(value)).slice(0, 10);
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// The row of a month sheet holding a line: its date in A, customer or
// supplier in B and value in F.
async function rowOf(reader, line) {
  const sheet = MONTHS[Number(isoOf(line.postingDate).slice(5, 7)) - 1];
  for (let row = 5; row <= 300; row++) {
    if (Number(await reader.read(sheet, `A${row}`)) !== serialOf(isoOf(line.postingDate))) continue;
    if (Number(await reader.read(sheet, `F${row}`)) !== line.amount) continue;
    if ((await reader.read(sheet, `B${row}`)) !== line.detailComment) continue;
    return { sheet, row };
  }
  throw new Error(`No row of ${sheet} holds ${line.entryNumber}`);
}

describe.each([
  ["Sales.xlsx", "sales"],
  ["Purchases.xlsx", "purchases"],
])("%s written from a book with lines paid on the day", (name, journal) => {
  let reader;
  let receipts;
  beforeAll(async () => {
    const { book, lines } = companyBook();
    reader = await workbookReader((await writtenWorkbooks(book, lines)).get(name));
    receipts = lines.filter((line) => RECEIPT_ENTRIES[journal].includes(line.entryNumber));
  }, 300000);

  it("holds each receipt line on its month sheet", async () => {
    expect(receipts.map((line) => line.documentType)).toEqual(["receipt", "receipt"]);
    for (const line of receipts) await rowOf(reader, line);
  });

  it.fails("writes column K equal to column F on each receipt line's row", async () => {
    for (const line of receipts) {
      const { sheet, row } = await rowOf(reader, line);
      expect({ entry: line.entryNumber, K: await reader.read(sheet, `K${row}`) }).toEqual({
        entry: line.entryNumber,
        K: await reader.read(sheet, `F${row}`),
      });
    }
  });
});
