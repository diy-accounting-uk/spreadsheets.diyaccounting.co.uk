// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// derivations-property-year.test.js — the days each property update and annual
// submission takes, in the UK and abroad: a rent on each boundary day, a book
// whose year ends on 31 March, calendar periods on a book whose year ends on
// 5 April, and a joint let's expenses that wait for the update that closes the
// year.

import { describe, expect, it } from "vitest";

import { deriveForeignPropertyAnnual, deriveForeignPropertyPeriod } from "../lib/derivations/foreign-property.js";
import { deriveUkPropertyAnnual, deriveUkPropertyPeriod } from "../lib/derivations/uk-property.js";
import { bookFor, bookToEndOfMarch, FRANCE, LEEDS, purchase, sale, SPAIN } from "./support/property-books.js";

const period = (periodStartDate, periodEndDate) => ({ periodStartDate, periodEndDate });

const SIDES = [
  {
    side: "UK",
    ref: "leeds",
    accounts: {
      rent: "uk-property-total-rent",
      repairs: "uk-property-repairs-and-maintenance",
      fees: "uk-property-legal-management-and-other-professional-fees",
      domesticItems: "uk-property-replacing-domestic-items",
    },
    derive: deriveUkPropertyPeriod,
    rentOf: ({ income }) => income.periodAmount,
    expensesOf: ({ expenses }) => expenses,
    itemsIn: (book, lines, params) => deriveUkPropertyAnnual(book, lines, params).allowances.costOfReplacingDomesticItems,
  },
  {
    side: "foreign",
    ref: "gite",
    accounts: {
      rent: "foreign-property-rents-and-other-receipts",
      repairs: "foreign-property-repairs-and-maintenance",
      fees: "foreign-property-legal-management-and-other-professional-fees",
      domesticItems: "foreign-property-replacing-domestic-items",
    },
    derive: deriveForeignPropertyPeriod,
    rentOf: ({ entries }) => entries[0]?.income?.rentIncome?.rentAmount,
    expensesOf: ({ entries }) => entries[0]?.expenses ?? {},
    itemsIn: (book, lines, params) => deriveForeignPropertyAnnual(book, lines, params).entries[0]?.allowances.costOfReplacingDomesticItems,
  },
];

// Each day's rent is a power of two, so a total names the days it holds.
const BOUNDARY_DAYS = [
  "2025-03-31",
  "2025-04-01",
  "2025-04-05",
  "2025-04-06",
  "2025-07-05",
  "2025-07-06",
  "2026-03-31",
  "2026-04-01",
  "2026-04-05",
  "2026-04-06",
];
const poundsOn = (days) => days.reduce((sum, day) => sum + 2 ** BOUNDARY_DAYS.indexOf(day), 0);

describe.each(SIDES)("$side property", ({ ref, accounts, derive, rentOf, expensesOf, itemsIn }) => {
  const rents = BOUNDARY_DAYS.map((day) => sale(day, accounts.rent, poundsOn([day]), ref));

  it.each([
    ["2025-04-06", "2025-07-05", ["2025-04-06", "2025-07-05"]],
    ["2025-07-06", "2025-10-05", ["2025-07-06"]],
    ["2025-04-06", "2025-10-05", ["2025-04-06", "2025-07-05", "2025-07-06"]],
    ["2025-04-06", "2026-04-05", ["2025-04-06", "2025-07-05", "2025-07-06", "2026-03-31", "2026-04-01", "2026-04-05"]],
  ])("a book to 5 April, %s to %s, takes the rents of those days", (start, end, days) => {
    const answer = derive(bookFor(2025), rents, period(start, end));
    expect(rentOf(answer)).toBe(poundsOn(days));
    expect(answer.warnings).toEqual([]);
  });

  it.each([
    ["2025-04-01", "2025-06-30", ["2025-04-01", "2025-04-05", "2025-04-06"]],
    ["2025-07-01", "2025-09-30", ["2025-07-05", "2025-07-06"]],
    ["2025-04-01", "2026-03-31", ["2025-04-01", "2025-04-05", "2025-04-06", "2025-07-05", "2025-07-06", "2026-03-31"]],
  ])("a book to 31 March, %s to %s, takes the rents of those days", (start, end, days) => {
    const answer = derive(bookToEndOfMarch(2025), rents, period(start, end));
    expect(rentOf(answer)).toBe(poundsOn(days));
    expect(answer.warnings).toEqual([]);
  });

  it.each([
    ["2025-04-01", "2026-03-31"],
    ["2026-01-01", "2026-03-31"],
  ])("a book to 5 April asked for %s to %s takes its rent of 1 April, and names it", (start, end) => {
    const march = sale("2026-03-01", accounts.rent, 1000, ref);
    const april = sale("2026-04-01", accounts.rent, 1000, ref);
    const answer = derive(bookFor(2025), [march, april], period(start, end));
    expect(rentOf(answer)).toBe(2000);
    expect(answer.warnings).toEqual([
      `the book's year runs from 2025-04-06 to 2026-04-05, so this update also takes ${april.entryNumber} (2026-04-01)`,
    ]);
  });

  it("calendar periods on a book to 5 April take each rent of its year once", () => {
    const monthly = ["2025-05", "2025-08", "2025-11", "2026-02", "2026-04"].map((month) => sale(`${month}-01`, accounts.rent, 1000, ref));
    const quarters = [
      period("2025-04-01", "2025-06-30"),
      period("2025-07-01", "2025-09-30"),
      period("2025-10-01", "2025-12-31"),
      period("2026-01-01", "2026-03-31"),
    ];
    expect(quarters.map((quarter) => rentOf(derive(bookFor(2025), monthly, quarter)))).toEqual([1000, 1000, 1000, 2000]);
  });

  it("a book to 31 March asked for the standard first quarter takes its rent of 1 April, and names it", () => {
    const april = sale("2025-04-01", accounts.rent, 1000, ref);
    const answer = derive(bookToEndOfMarch(2025), [april], period("2025-04-06", "2025-07-05"));
    expect(rentOf(answer)).toBe(1000);
    expect(answer.warnings[0]).toContain(`${april.entryNumber} (2025-04-01)`);
  });

  it("a period that runs over two tax years is refused", () => {
    expect(() => derive(bookFor(2025), rents, period("2025-04-06", "2026-07-05"))).toThrow(
      /starts 2025-04-06, before the tax year 2026-27 that it ends in/,
    );
  });

  it("the annual submission of a book to 31 March takes the days of its year", () => {
    const items = BOUNDARY_DAYS.map((day) => purchase(day, accounts.domesticItems, poundsOn([day]), ref));
    expect(itemsIn(bookToEndOfMarch(2025), items)).toBe(
      poundsOn(["2025-04-01", "2025-04-05", "2025-04-06", "2025-07-05", "2025-07-06", "2026-03-31"]),
    );
    expect(itemsIn(bookFor(2025), items)).toBe(
      poundsOn(["2025-04-06", "2025-07-05", "2025-07-06", "2026-03-31", "2026-04-01", "2026-04-05"]),
    );
  });

  describe("a joint let whose expenses wait for the update that closes the year", () => {
    const joint = { jointlyLet: true, expensesAtYearEnd: true };
    const properties = [
      { ...FRANCE, ...joint },
      { ...LEEDS, ...joint },
    ];

    it.each([
      ["to 5 April", "2024-05-02", period("2025-01-06", "2025-04-05")],
      ["to 31 March", "2024-04-02", period("2025-01-01", "2025-03-31")],
    ])("the last quarter alone, %s, takes the whole year's", (_name, firstCost, lastQuarter) => {
      const lines = [purchase(firstCost, accounts.repairs, 100, ref), purchase("2025-02-01", accounts.repairs, 7, ref)];
      expect(expensesOf(derive(bookFor(2024, { properties }), lines, lastQuarter))).toEqual({ repairsAndMaintenance: 107 });
    });

    it("sold in October, keeps them back until then and loses none", () => {
      const lines = [
        sale("2025-05-01", accounts.rent, 900, ref),
        purchase("2025-05-02", accounts.repairs, 100, ref),
        purchase("2025-10-20", accounts.fees, 250, ref),
      ];
      const third = derive(bookFor(2025, { properties }), lines, period("2025-04-06", "2026-01-05"));
      expect([rentOf(third), expensesOf(third)]).toEqual([900, {}]);
      const fourth = derive(bookFor(2025, { properties }), lines, period("2025-04-06", "2026-04-05"));
      expect([rentOf(fourth), expensesOf(fourth)]).toEqual([900, { repairsAndMaintenance: 100, professionalFees: 250 }]);
      expect(fourth.warnings).toEqual([]);
    });
  });
});

describe("the income that decides whether UK property can send one total", () => {
  it("is the income of the book's year, and the same in every quarter", () => {
    const lines = [sale("2025-04-02", "uk-property-total-rent", 89000), sale("2025-08-01", "uk-property-total-rent", 1000)];
    for (const quarter of [period("2025-04-01", "2025-06-30"), period("2025-07-01", "2025-09-30"), period("2025-04-01", "2026-03-31")]) {
      expect(deriveUkPropertyPeriod(bookToEndOfMarch(2025), lines, quarter).oneTotal).toEqual({
        offered: false,
        incomeForYear: 90000,
        incomeLimit: 90000,
      });
    }
  });
});

describe("a property abroad", () => {
  it("beside one that waits for the year's end, sends its own expenses in each update", () => {
    const properties = [{ ...FRANCE, jointlyLet: true, expensesAtYearEnd: true }, SPAIN];
    const lines = [
      purchase("2025-05-02", "foreign-property-repairs-and-maintenance", 60, "gite"),
      purchase("2025-05-03", "foreign-property-repairs-and-maintenance", 5, "flat"),
    ];
    expect(deriveForeignPropertyPeriod(bookFor(2025, { properties }), lines, period("2025-04-06", "2025-07-05")).entries).toEqual([
      { countryCode: "ESP", expenses: { repairsAndMaintenance: 5 } },
    ]);
  });
});
