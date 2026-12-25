// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// derivations-property-vat.test.js — how much of a rent or a cost is VAT, in
// the UK and the foreign property answers: none in a book that is not VAT
// registered, and by the line's own code, rate and stated VAT in one that is.

import { describe, expect, it } from "vitest";

import { deriveForeignPropertyPeriod } from "../lib/derivations/foreign-property.js";
import { deriveUkPropertyPeriod } from "../lib/derivations/uk-property.js";
import { bookFor, purchase, sale } from "./support/property-books.js";

const Q1 = { periodStartDate: "2025-04-06", periodEndDate: "2025-07-05" };

const SIDES = [
  {
    side: "UK",
    rentOf: (book, extra) =>
      deriveUkPropertyPeriod(book, [sale("2025-05-01", "uk-property-total-rent", 120, null, extra)], Q1).income.periodAmount,
    costOf: (book, extra) =>
      deriveUkPropertyPeriod(book, [purchase("2025-05-01", "uk-property-repairs-and-maintenance", 120, null, extra)], Q1).expenses
        .repairsAndMaintenance,
  },
  {
    side: "foreign",
    rentOf: (book, extra) =>
      deriveForeignPropertyPeriod(book, [sale("2025-05-01", "foreign-property-rents-and-other-receipts", 120, "gite", extra)], Q1)
        .entries[0].income.rentIncome.rentAmount,
    costOf: (book, extra) =>
      deriveForeignPropertyPeriod(book, [purchase("2025-05-01", "foreign-property-repairs-and-maintenance", 120, "gite", extra)], Q1)
        .entries[0].expenses.repairsAndMaintenance,
  },
];

describe.each(SIDES)("$side property", ({ rentOf, costOf }) => {
  it.each([
    ["S at a stated 20%", { taxCode: "S", taxRate: 0.2 }, 100],
    ["S with no rate", { taxCode: "S", taxRate: undefined }, 100],
    ["no code and no rate", { taxCode: undefined, taxRate: undefined }, 100],
    ["no code at a stated nil", { taxCode: undefined, taxRate: 0 }, 120],
    ["R at a stated 5%", { taxCode: "R", taxRate: 0.05 }, 114.29],
    ["R with no rate", { taxCode: "R", taxRate: undefined }, 114.29],
    ["a stated VAT of £15", { taxCode: "S", taxRate: 0.2, taxAmount: 15 }, 105],
    ["Z", { taxCode: "Z", taxRate: undefined }, 120],
    ["E", { taxCode: "E", taxRate: undefined }, 120],
    ["OS", { taxCode: "OS", taxRate: undefined }, 120],
    ["NA", { taxCode: "NA", taxRate: undefined }, 120],
    ["RC", { taxCode: "RC", taxRate: undefined }, 120],
  ])("in a VAT-registered book, £120 coded %s counts for its net amount", (_name, extra, net) => {
    const book = bookFor(2025, { vatRegistered: true });
    expect(rentOf(book, extra)).toBe(net);
    expect(costOf(book, extra)).toBe(net);
  });

  it("in a book that is not VAT registered, the whole of a cost counts, with the VAT the supplier charged", () => {
    for (const extra of [{ taxCode: "S", taxRate: 0.2 }, { taxCode: "S", taxRate: 0.2, taxAmount: 20 }, { taxCode: undefined }]) {
      expect(costOf(bookFor(2025), extra)).toBe(120);
      expect(rentOf(bookFor(2025), extra)).toBe(120);
    }
  });

  it("on the VAT Flat Rate Scheme, a rent counts without the flat rate of it, and a cost counts whole", () => {
    const book = bookFor(2025, { vatRegistered: true });
    Object.assign(book.entityInformation, { "diya-gl:vatFlatRateScheme": true, "diya-gl:vatFlatRatePercent": 10 });
    expect(rentOf(book, { taxCode: "S", taxRate: 0.2 })).toBe(108);
    expect(costOf(book, { taxCode: "S", taxRate: 0.2 })).toBe(120);
  });
});
