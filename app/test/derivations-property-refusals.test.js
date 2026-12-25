// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// derivations-property-refusals.test.js — the property lines that no figure
// may take or leave out in silence, in the UK and the foreign answers and in
// the book's checks: an account with no HMRC field, a line in the wrong
// journal, a property on the other side, and a total under nil.

import { describe, expect, it } from "vitest";

import { runBookChecks } from "../lib/book-checks.js";
import { deriveForeignPropertyAnnual, deriveForeignPropertyPeriod } from "../lib/derivations/foreign-property.js";
import { deriveUkPropertyAnnual, deriveUkPropertyPeriod } from "../lib/derivations/uk-property.js";
import { bookFor, purchase, sale } from "./support/property-books.js";

const Q1 = { periodStartDate: "2025-04-06", periodEndDate: "2025-07-05" };
const checkOf = (book, lines, id) => runBookChecks({ book, lines }).results.find((result) => result.id === id);
const failing = (book, lines) =>
  runBookChecks({ book, lines })
    .results.filter((result) => result.result === "fail")
    .map((result) => result.id);

const SIDES = [
  {
    side: "UK",
    tag: "diya-gl:ukPropertyField",
    accounts: {
      rent: "uk-property-total-rent",
      other: "uk-property-other-income",
      repairs: "uk-property-repairs-and-maintenance",
      finance: "uk-property-residential-finance-costs",
      items: "uk-property-replacing-domestic-items",
    },
    names: { rent: "Total rent", items: "Replacing domestic items" },
    ref: "leeds",
    otherRef: "gite",
    derive: deriveUkPropertyPeriod,
    annual: deriveUkPropertyAnnual,
    figuresOf: ({ income, expenses }) => ({ income, expenses }),
  },
  {
    side: "foreign",
    tag: "diya-gl:foreignPropertyField",
    accounts: {
      rent: "foreign-property-rents-and-other-receipts",
      other: "foreign-property-other-income",
      repairs: "foreign-property-repairs-and-maintenance",
      finance: "foreign-property-residential-finance-costs",
      items: "foreign-property-replacing-domestic-items",
    },
    names: { rent: "Foreign rents and other receipts", items: "Replacing domestic items, foreign property" },
    ref: "gite",
    otherRef: "leeds",
    derive: deriveForeignPropertyPeriod,
    annual: deriveForeignPropertyAnnual,
    figuresOf: ({ entries }) => ({ income: entries[0]?.income ?? {}, expenses: entries[0]?.expenses ?? {} }),
  },
];

describe.each(SIDES)("$side property", ({ tag, accounts, names, ref, otherRef, derive, annual, figuresOf }) => {
  describe("an account that names no HMRC field", () => {
    const book = bookFor(2025);
    delete book.accounts.sales[accounts.rent][tag];
    delete book.accounts.purchases[accounts.items][tag];
    const rents = [sale("2025-05-01", accounts.rent, 700, ref), sale("2025-06-01", accounts.rent, 50.5, ref)];
    const other = sale("2025-05-02", accounts.other, 1, ref);
    const item = purchase("2025-05-03", accounts.items, 400, ref);

    it("is named with its amount in the answer it belongs to", () => {
      const lines = [...rents, other, item];
      expect(derive(book, lines, Q1).warnings).toEqual([
        `£750.50 on account ${names.rent} is in no figure, because the account names no HMRC field: ${rents[0].entryNumber}, ${rents[1].entryNumber}`,
      ]);
      expect(annual(book, lines).warnings[0]).toBe(
        `£400.00 on account ${names.items} is in no figure, because the account names no HMRC field: ${item.entryNumber}`,
      );
    });

    it("fails its check alone, with the entries and the amount", () => {
      expect(failing(book, rents)).toEqual(["book-property-field-missing"]);
      const check = checkOf(book, rents, "book-property-field-missing");
      expect(check.offenders.map(({ entryNumber }) => entryNumber).sort()).toEqual(rents.map(({ entryNumber }) => entryNumber).sort());
      expect(check.consequence).toContain(`£750.50 on account ${names.rent} reaches no property return`);
      expect(checkOf(bookFor(2025), rents, "book-property-field-missing").result).toBe("pass");
    });
  });

  it.each([
    ["a rent in the purchases journal", () => purchase("2025-05-01", accounts.rent, 100, ref)],
    ["a cost in the sales journal", () => sale("2025-05-01", accounts.repairs, 30, ref)],
  ])("%s is refused with its entry, and fails a check", (_name, misfiled) => {
    const line = misfiled();
    const lines = [line, sale("2025-05-02", accounts.rent, 900, ref)];
    expect(() => derive(bookFor(2025), lines, Q1)).toThrow(`property entries are in the wrong journal: ${line.entryNumber}. `);
    expect(() => annual(bookFor(2025), lines)).toThrow(/wrong journal/);
    expect(failing(bookFor(2025), lines)).toEqual(["book-accounts-in-chart"]);
  });

  it("an entry that names a property on the other side is refused, and fails its check alone", () => {
    const line = sale("2025-05-01", accounts.rent, 100, otherRef);
    expect(() => derive(bookFor(2025), [line], Q1)).toThrow(new RegExp(`name a (foreign|UK) property: ${line.entryNumber}\\.`));
    expect(failing(bookFor(2025), [line])).toEqual(["book-property-on-other-side"]);
    expect(checkOf(bookFor(2025), [line], "book-property-on-other-side").offenders[0].entryNumber).toBe(line.entryNumber);
  });

  it("a misplaced entry of another period, or one that is not posted, stops nothing", () => {
    const lines = [
      sale("2025-05-01", accounts.rent, 100, ref),
      purchase("2025-08-01", accounts.rent, 100, ref),
      purchase("2025-05-01", accounts.rent, 100, ref, { postingStatus: "cancelled" }),
    ];
    expect(derive(bookFor(2025), lines, Q1).warnings).toEqual([]);
  });

  describe("a total under nil", () => {
    const credit = (journal, account) => journal("2025-05-02", account, 150, ref, { documentType: "credit-note" });

    it.each([
      ["a rent", () => sale("2025-05-01", accounts.rent, 100, ref), () => credit(sale, accounts.rent)],
      ["a residential finance cost", () => purchase("2025-05-01", accounts.finance, 100, ref), () => credit(purchase, accounts.finance)],
    ])("of %s is refused with its entries", (_name, first, second) => {
      const lines = [first(), second()];
      expect(() => derive(bookFor(2025), lines, Q1)).toThrow(
        new RegExp(`comes to -£50\\.00 \\(${lines[0].entryNumber}, ${lines[1].entryNumber}\\)\\. HMRC takes no amount under nil there`),
      );
    });

    it("of an allowance is refused in the annual submission", () => {
      const lines = [purchase("2025-05-01", accounts.items, 100, ref), credit(purchase, accounts.items)];
      expect(() => annual(bookFor(2025), lines)).toThrow(/costOfReplacingDomesticItems comes to -£50\.00/);
    });

    it("of any other expense is answered from 2024-25, and refused in an earlier year", () => {
      const lines = [purchase("2025-05-01", accounts.repairs, 100, ref), credit(purchase, accounts.repairs)];
      expect(figuresOf(derive(bookFor(2025), lines, Q1)).expenses).toEqual({ repairsAndMaintenance: -50 });
      const earlier = lines.map((line) => ({ ...line, postingDate: line.postingDate.replace("2025", "2023") }));
      const quarter = { periodStartDate: "2023-04-06", periodEndDate: "2023-07-05" };
      expect(() => derive(bookFor(2023), earlier, quarter)).toThrow(/repairsAndMaintenance comes to -£50\.00/);
    });

    it("is nil when its credit takes the whole of it", () => {
      const lines = [sale("2025-05-01", accounts.rent, 150, ref), credit(sale, accounts.rent)];
      expect(JSON.stringify(figuresOf(derive(bookFor(2025), lines, Q1)).income)).toMatch(/:0}+$/);
    });
  });
});
