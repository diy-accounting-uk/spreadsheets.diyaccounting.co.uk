// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// line-own-vat.test.js — a line of a VAT-registered business that states no VAT
// goes in the accounts net of the VAT of its own code and rate: in the figures,
// in the workbook's VAT cell, in the postings, and in the book read back.

import { describe, expect, it } from "vitest";
import { buildNewBook } from "../lib/diya-gl-new-book.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { diyaGlToScenario } from "../lib/diya-gl-loader.js";
import { loadTaxDataForBook, savePackageZip } from "../lib/product-workbook.js";
import { readBookSource } from "../lib/diya-gl-interchange.js";
import { accountsFacts } from "../lib/accounts-facts.js";
import { postingsOf } from "../lib/posting-rules.js";
import { vatInSheetOf } from "../lib/figure-lines.js";
import { lineVatMarks, lineVatRate } from "../lib/scenario-extractor.js";
import { deriveVatReturn } from "../lib/derivations/vat-return.js";
import { cellWrites as seCellWrites } from "../products/se/writes.js";
import { cellWrites as ltdCellWrites } from "../products/ltd/writes.js";
import * as se from "../products/se.js";
import * as ltd from "../products/ltd.js";

const PRODUCTS = { se, ltd };
const YEAR_ENDS = { se: "2026-04-05", ltd: "2026-03-31" };
const bookOf = (product, options = { vatRegistered: true }) =>
  buildNewBook({ product, businessName: "Alder Trading", yearEnd: YEAR_ENDS[product], ...options });
const line = (sourceJournalID, postingDate, accountMainID, amount, more) => ({
  entryNumber: `T-${postingDate}-${accountMainID}`,
  sourceJournalID,
  postingDate,
  accountMainID,
  amount,
  documentType: "invoice",
  documentReference: "R-1",
  detailComment: "Example",
  ...more,
});
const sale = line("sales", "2025-05-01", "sales-product-a", 12000, { taxCode: "S", taxRate: 0.2 });
async function figuresOf(book, lines, product) {
  const taxData = await loadTaxDataForBook(book);
  return calculateFromDiyaGl(book, lines, product, taxData, diyaGlToScenario(book, lines, product));
}

// Each cost of £600, and what it takes off the profit.
const COSTS = [
  ["outside the scope", { taxCode: "OS", taxRate: 0 }, 600],
  ["no supply", { taxCode: "NA", taxRate: 0 }, 600],
  ["under the reverse charge", { taxCode: "RC", taxRate: 0.2 }, 600],
  ["zero rated", { taxCode: "Z", taxRate: 0 }, 600],
  ["at the reduced rate", { taxCode: "R", taxRate: 0.05 }, 600 / 1.05],
  ["coded reduced with no rate", { taxCode: "R" }, 600 / 1.05],
  ["at the reduced rate, with its VAT stated", { taxCode: "R", taxRate: 0.05, taxAmount: 28.57 }, 571.43],
  ["at the standard rate", { taxCode: "S", taxRate: 0.2 }, 500],
  ["with no code", {}, 500],
];

describe.each(["se", "ltd"])("a VAT-registered %s book", (product) => {
  const book = bookOf(product);
  const profitOf = (results) => {
    if (product === "ltd") return accountsFacts(results).frs102.profitBeforeTax.value;
    return results["Profit & Loss Account"].B39;
  };

  it.each(COSTS)("takes a cost %s off the profit net of its own VAT", async (_, vat, net) => {
    const cost = line("purchases", "2025-05-02", "rent-and-rates", 600, vat);
    expect(profitOf(await figuresOf(book, [sale, cost], product))).toBeCloseTo(10000 - net, 2);
  });

  it.each(COSTS)("takes a credit note %s the other way", async (_, vat, net) => {
    const credit = line("purchases", "2025-05-02", "rent-and-rates", 600, { ...vat, documentType: "credit-note" });
    expect(profitOf(await figuresOf(book, [sale, credit], product))).toBeCloseTo(10000 + net, 2);
  });

  it.each(COSTS)(
    "puts the VAT of a cost %s in the workbook's cell, and reads the same money back",
    async (_, vat, net) => {
      const cost = line("purchases", "2025-05-02", "rent-and-rates", 600, vat);
      const scenario = diyaGlToScenario(book, [sale, cost], product);
      const writes = product === "se" ? seCellWrites(scenario, 2025, 0) : ltdCellWrites(scenario, 2025, 3);
      const cell = writes["Purchases.xlsx"].May[product === "se" ? "H5" : "G5"];
      if (net === 500) expect(cell).toBeUndefined();
      else expect(cell).toBeCloseTo(600 - net, 6);

      const { zip, filename } = await savePackageZip(book, [sale, cost]);
      const read = await readBookSource(zip, filename, { products: PRODUCTS });
      const back = read.lines.find((one) => one.sourceJournalID === "purchases");
      expect(back.amount).toBe(600);
      expect(600 / (1 + lineVatRate(back, 0.2))).toBeCloseTo(net, 2);
      if (vat.taxCode === "R" && vat.taxAmount === undefined) expect(back).toMatchObject({ taxCode: "R", taxRate: 0.05 });
      expect(profitOf(await figuresOf(read.book, read.lines, product))).toBeCloseTo(10000 - net, 2);
    },
    60_000,
  );

  it("gives a figure's lines the same VAT as the sheets", () => {
    const vatIn = vatInSheetOf(book, product);
    for (const [, vat, net] of COSTS) expect(vatIn(line("purchases", "2025-05-02", "rent-and-rates", 600, vat))).toBeCloseTo(600 - net, 6);
  });

  it("agrees with the VAT return on a line at the reduced rate, and names the box that a line outside the scope moves", async () => {
    const reduced = line("purchases", "2025-05-02", "rent-and-rates", 600, { taxCode: "R", taxRate: 0.05 });
    const first = await deriveVatReturn(book, [sale, reduced], { periodEnd: "2025-06-30" });
    expect([first.boxes.box4, first.boxes.box7]).toEqual([28.57, 571]);
    expect(first.boxes).toEqual(first.workbookBoxes);
    expect(first.workbookDifference).toBeNull();
    const rent = line("purchases", "2025-05-02", "rent-and-rates", 600, { taxCode: "OS", taxRate: 0 });
    const second = await deriveVatReturn(book, [sale, rent], { periodEnd: "2025-06-30" });
    expect([second.boxes.box4, second.boxes.box7, second.workbookBoxes.box4, second.workbookBoxes.box7]).toEqual([0, 0, 0, 600]);
    expect(second.workbookDifference).toContain("box 7 £0 (workbook £600)");
  });

  it("holds an asset at its cost net of its own VAT", async () => {
    for (const [vat, net] of [
      [{ taxCode: "OS", taxRate: 0 }, 6000],
      [{ taxCode: "S", taxRate: 0.2 }, 5000],
    ]) {
      const results = await figuresOf(book, [sale, line("purchases", "2025-05-02", "fixed-asset-purchases", 6000, vat)], product);
      const { E11, E13 } = results["Fixedassets.xlsx!FAreconciliation"];
      expect([E11, E13]).toEqual([net, net]);
    }
  });

  it("takes nothing off a line of a business that is not registered, whatever its rate", async () => {
    const plain = bookOf(product, {});
    const lines = [line("sales", "2025-05-01", "sales-product-a", 10000, { taxCode: "NA", taxRate: 0 })];
    const cost = line("purchases", "2025-05-02", "rent-and-rates", 600, { taxCode: "R", taxRate: 0.05 });
    expect(profitOf(await figuresOf(plain, [...lines, cost], product))).toBe(9400);
  });
});

describe("the postings of a Company line", () => {
  it.each(COSTS)("post a cost %s net, with its VAT on vat-liability", (_, vat, net) => {
    const cost = line("purchases", "2025-05-02", "rent-and-rates", 600, vat);
    const postings = postingsOf(bookOf("ltd"), cost, [cost]);
    expect(postings.find(({ account }) => account === "rent-and-rates").debit).toBeCloseTo(net, 6);
    expect(postings.find(({ account }) => account === "vat-liability")?.debit ?? 0).toBeCloseTo(600 - net, 6);
  });
});

describe("under the Flat Rate Scheme", () => {
  const flat = { percent: 12.5, purchaseCodeMap: { "fixed-asset-purchases": "fa" } };
  const capital = (more) => line("purchases", "2025-05-02", "fixed-asset-purchases", 6000, more);
  it("keeps a capital purchase's own VAT, and leaves the other marks as they were", () => {
    expect(lineVatMarks(capital({ taxCode: "OS", taxRate: 0 }), flat)).toEqual({ vat_exempt: true });
    expect(lineVatMarks(capital({ taxCode: "S", taxRate: 0.2 }), flat).stated_vat).toBeCloseTo(1000, 6);
    expect(lineVatMarks(capital({ taxCode: "R", taxRate: 0.05 }), flat).stated_vat).toBeCloseTo(6000 / 21, 6);
    expect(lineVatMarks(line("purchases", "2025-05-02", "rent-and-rates", 600, { taxCode: "OS" }), flat)).toEqual({
      flat_rate_purchase: true,
    });
    expect(lineVatMarks(sale, flat)).toEqual({ flat_rate_percent: 12.5 });
  });
});
