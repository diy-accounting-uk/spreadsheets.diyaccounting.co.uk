// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// A month tab of a bank workbook adds up 195 receipts and 195 payments. The writers of the two
// products that keep bank workbooks refuse a package with more, because the lines past the last
// row that the totals read would be on the sheet and in no figure.

import { describe, it, expect } from "vitest";
import { buildNewBook } from "../lib/diya-gl-new-book.js";
import { diyaGlToScenario } from "../lib/diya-gl-loader.js";
import * as se from "../products/se.js";
import * as ltd from "../products/ltd.js";

const PRODUCTS = {
  se: { module: se, yearEnd: "2026-04-05", file: "Bank.xlsx" },
  ltd: { module: ltd, yearEnd: "2026-03-31", file: "Currentaccount.xlsx" },
};

function writesWith(product, count, side) {
  const { module, yearEnd } = PRODUCTS[product];
  const book = buildNewBook({ product, businessName: "Alder Trading", yearEnd });
  const lines = Array.from({ length: count }, (_, index) => ({
    "entryNumber": `B-${index}`,
    "sourceJournalID": "bank",
    "postingDate": `2025-06-${String((index % 28) + 1).padStart(2, "0")}`,
    "accountMainID": "current-account",
    "debitCreditCode": side,
    "amount": 10,
    "documentType": "bank-statement",
    "detailComment": `Line ${index}`,
    "diya-gl:bankCode": side === "D" ? "DR" : "CR",
    "diya-gl:bankAccountID": "current-account",
  }));
  return module.cellWrites(diyaGlToScenario(book, lines, product), 2025);
}

describe.each(Object.keys(PRODUCTS))("a %s month's bank sheet", (product) => {
  const { file } = PRODUCTS[product];

  it.each([
    ["D", "receipts"],
    ["C", "payments"],
  ])("takes 195 lines and refuses a package with 196, with the month and the count (%s)", (side, kind) => {
    expect(Object.keys(writesWith(product, 195, side)[file].Jun).some((cell) => cell.endsWith("200"))).toBe(true);
    expect(() => writesWith(product, 196, side)).toThrow(`The book has 196 ${kind} in Jun for ${file}; the month's sheet takes 195`);
  });
});
