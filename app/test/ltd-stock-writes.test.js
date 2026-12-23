// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// The cells of a Company package's Stock sheet that the book's stock table reaches: the materials
// percentage and the counted closing stock, each written whether or not the book states the other.

import { describe, it, expect } from "vitest";
import { buildNewBook } from "../lib/diya-gl-new-book.js";
import { diyaGlToScenario } from "../lib/diya-gl-loader.js";
import { cellWrites } from "../products/ltd.js";

function stockWrites(stock) {
  const book = buildNewBook({ product: "ltd", businessName: "Alder Trading Ltd", yearEnd: "2026-03-31" });
  if (stock) book.stock = stock;
  return cellWrites(diyaGlToScenario(book, [], "ltd"), 2025)["Financialaccounts.xlsx"]?.Stock;
}

describe("a Company package's Stock sheet", () => {
  it("takes the counted closing stock in AB30", () => {
    expect(stockWrites({ closingValue: 300 })).toEqual({ AB30: 300 });
  });

  it("takes the materials percentage in H4 with no count, and leaves the count to the sheet's formula", () => {
    expect(stockWrites({ materialsPercent: 0.3 })).toEqual({ H4: 0.3 });
  });

  it("takes both", () => {
    expect(stockWrites({ materialsPercent: 0.3, closingValue: 300 })).toEqual({ H4: 0.3, AB30: 300 });
  });

  it("is left alone by a book with no stock table", () => {
    expect(stockWrites()).toBeUndefined();
  });
});
