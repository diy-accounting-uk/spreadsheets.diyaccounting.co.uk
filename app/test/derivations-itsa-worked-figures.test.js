// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// derivations-itsa-worked-figures.test.js — the quarterly update's figures
// from small books, each worked out by hand: the part of an expense that is
// not allowable, one total of expenses, miles, the days between two calendar
// years, and pennies.

import { describe, expect, test } from "vitest";
import { buildNewBook } from "../lib/diya-gl-new-book.js";
import { deriveItsaQuarterlyUpdate } from "../lib/derivations/itsa.js";

const QUARTER_DAYS = ["2025-04-10", "2025-07-10", "2025-10-10", "2026-01-10"];
const TURNOVER = "periodIncome.turnover";
const expense = (key) => `periodExpenses.${key}`;
const notAllowable = (key) => `periodDisallowableExpenses.${key}Disallowable`;
const ONE_TOTAL = expense("consolidatedExpenses");

const bookOf = (product, { yearEnd = "2026-04-05", shares, ...more } = {}) => {
  const book = { ...buildNewBook({ product, businessName: "Alder Trading", yearEnd }), ...more };
  return shares ? { ...book, tax: { ...book.tax, selfEmployment: { ...book.tax?.selfEmployment, ...shares } } } : book;
};
const posting = (sourceJournalID, postingDate, accountMainID, amount, more = {}) => ({
  sourceJournalID,
  postingDate,
  accountMainID,
  amount,
  documentType: "invoice",
  taxCode: "NA",
  taxRate: 0,
  paymentMethod: "bank-transfer",
  detailComment: "Somebody",
  ...more,
});
const salesAccountOf = (product) => (product === "taxi" ? "fares" : "sales-product-a");
const sale = (date, amount, account = "sales-product-a", more) => posting("sales", date, account, amount, more);
const cost = (date, amount, account, more) => posting("purchases", date, account, amount, more);

const update = (book, lines, params) =>
  deriveItsaQuarterlyUpdate(
    book,
    lines.map((line, index) => ({ entryNumber: `T-${index + 1}`, ...line })),
    params,
  );
const figureOf = (period, field) => field.split(".").reduce((node, key) => node?.[key], period);
const across = (answer, field) => answer.periods.map((period) => figureOf(period, field));
const differenceIn = (period, field) => period.workbookDifferences?.find((difference) => difference.field === field);

describe("business entertainment beside a share of advertising", () => {
  const lines = [cost("2025-04-10", 100, "advertising"), cost("2025-04-10", 50, "business-entertainment")];
  const answerWith = (shares, params) => update(bookOf("se", { shares }), lines, params);

  test.each([
    [0, 50],
    [0.2, 70],
    [1, 150],
  ])("a share of %d of the 100 and the whole of the 50 are not allowable: %d", async (share, right) => {
    for (const quarterlyPeriodType of ["standard", "calendar"]) {
      const answer = await answerWith({ advertisingCosts: share }, { quarterlyPeriodType });
      expect(across(answer, notAllowable("advertisingCosts"))).toEqual([right, right, right, right]);
      expect(across(answer, expense("advertisingCosts"))).toEqual([150, 150, 150, 150]);
    }
  });

  test("the answer says how the workbook parts from it, and names the entry", async () => {
    const [period] = (await answerWith({ advertisingCosts: 0.2 })).periods;
    expect(differenceIn(period, notAllowable("advertisingCosts"))).toEqual({
      field: notAllowable("advertisingCosts"),
      figure: 70,
      workbookFigure: 80,
      causes: [{ reason: expect.stringMatching(/business entertainment/), entries: ["T-2"] }],
    });
    expect((await answerWith({ advertisingCosts: 0 })).periods[0]).not.toHaveProperty("workbookDifferences");
  });

  test("one total of expenses that are all not allowable is nil", async () => {
    expect(across(await answerWith({ advertisingCosts: 1, consolidatedExpenses: true }), ONE_TOTAL)).toEqual([0, 0, 0, 0]);
  });
});

describe("one total of expenses and an asset sold in the year", () => {
  // Bought for 1,000 with 200 written off, and 100 more in the year.
  const asset = {
    assetID: "A-1",
    class: "plantMachinery",
    description: "Saw",
    cost: 1000,
    accumulatedDepreciation: 200,
    taxWrittenDownValue: 500,
    acquiredDate: "2023-05-01",
  };
  const answerFor = (proceeds) =>
    update(bookOf("se", { shares: { consolidatedExpenses: true }, fixedAssets: [asset] }), [
      cost("2025-04-10", 40, "other-expenses"),
      sale("2025-07-10", proceeds, "fixed-asset-sales", { "diya-gl:assetID": "A-1" }),
    ]);

  test.each([
    ["a loss", 100, 600],
    ["a profit", 900, -200],
  ])("leaves %s out of every period, and says so", async (_name, proceeds, outcome) => {
    const answer = await answerFor(proceeds);
    expect(across(answer, ONE_TOTAL)).toEqual([40, 40, 40, 40]);
    expect(answer.warnings).toContainEqual({
      field: ONE_TOTAL,
      reason: expect.stringMatching(/leaves out the loss or profit on disposal/),
      handComputed: outcome,
    });
  });
});

describe("miles", () => {
  const trip = (product, date, measurableQuantity) =>
    cost(date, 0.01, product === "taxi" ? "fuel" : "motor-expenses", {
      documentType: "mileage-log",
      measurableQuantity,
      measurableUnitOfMeasure: "miles",
    });
  const claimed = async (product, lines, params) => across(await update(bookOf(product), lines, params), expense("carVanTravelExpenses"));
  const PRODUCTS = [["se"], ["bst"], ["taxi"]];

  test.each(PRODUCTS)("%s: a trip is in the quarter of its own day", async (product) => {
    expect(await claimed(product, [trip(product, "2025-07-03", 100)])).toEqual([45, 45, 45, 45]);
    expect(await claimed(product, [trip(product, "2025-07-06", 100)])).toEqual([0, 45, 45, 45]);
    expect(await claimed(product, [trip(product, "2026-04-03", 100)])).toEqual([0, 0, 0, 45]);
    const calendar = { quarterlyPeriodType: "calendar" };
    expect(await claimed(product, [trip(product, "2025-07-03", 100)], calendar)).toEqual([0, 45, 45, 45]);
  });

  test.each(PRODUCTS)("%s: the lower rate starts when the year's miles so far pass 10,000", async (product) => {
    // 9,000 at 45p to 5 July; then 1,000 at 45p and 1,000 at 25p.
    const lines = [trip(product, "2025-07-03", 9000), trip(product, "2025-07-08", 2000)];
    expect(await claimed(product, lines)).toEqual([4050, 4750, 4750, 4750]);
  });

  test.each([
    ["se", [0, 0, 0, 0]],
    ["bst", [0, 0, 0, 0]],
    ["taxi", [45, 45, 45, 45]],
  ])("%s: the miles of a sale are claimed by the Taxi Driver alone", async (product, right) => {
    const lines = [sale("2025-04-10", 500, salesAccountOf(product), { measurableQuantity: 100, measurableUnitOfMeasure: "miles" })];
    expect(await claimed(product, lines)).toEqual(right);
  });
});

describe("the days between two calendar years", () => {
  const CALENDAR = { quarterlyPeriodType: "calendar" };
  const daysNamed = async (product, yearEnd, params) =>
    (await update(bookOf(product, { yearEnd }), [], params)).warnings.filter(({ field }) => field === "periodDates");

  test.each([["se"], ["bst"], ["taxi"]])("a %s book that opens on 6 April 2026 names 1 to 5 April", async (product) => {
    const [warning, ...others] = await daysNamed(product, "2027-04-05", CALENDAR);
    expect(warning.reason).toBe(
      "the first update covers 1 April 2026 on, and the book starts on 6 April 2026. No update of this book takes your records of " +
        "1 April 2026 to 5 April 2026, and the calendar updates of the year before end on 31 March.",
    );
    expect(others).toEqual([]);
  });

  test("a book that opens on 1 April, a standard year, and a year that opened on 6 April name none", async () => {
    expect(await daysNamed("se", "2027-03-31", CALENDAR)).toEqual([]);
    expect(await daysNamed("se", "2027-04-05")).toEqual([]);
    expect(await daysNamed("se", "2026-04-05", CALENDAR)).toEqual([]);
  });
});

describe("the part of an expense that is not allowable, in a Basic Sole Trader or a Taxi Driver book", () => {
  // Travel, or fuel, with a fifth of it private.
  const CASES = [
    ["bst", "travel-and-hotels", "advertising", "fixed-asset-purchases"],
    ["taxi", "fuel", "advertising", "legal-and-professional"],
  ];

  test.each(CASES)("%s: is each quarter's expense times the share, and one total leaves it out", async (product, travel, advertising) => {
    const lines = [cost("2025-04-10", 100, travel), cost("2025-07-10", 50, travel), cost("2025-04-11", 10, advertising)];
    const shares = { carVanTravelExpenses: 0.2, advertisingCosts: 0 };
    const answer = await update(bookOf(product, { shares }), lines);
    expect(across(answer, expense("carVanTravelExpenses"))).toEqual([100, 150, 150, 150]);
    expect(across(answer, notAllowable("carVanTravelExpenses"))).toEqual([20, 30, 30, 30]);
    expect(across(answer, notAllowable("advertisingCosts"))).toEqual([0, 0, 0, 0]);
    expect(across(answer, notAllowable("professionalFees"))[0]).toBeUndefined();
    const oneTotal = await update(bookOf(product, { shares: { ...shares, consolidatedExpenses: true } }), lines);
    expect(across(oneTotal, ONE_TOTAL)).toEqual([90, 130, 130, 130]);
  });

  test.each(CASES)("%s: entertainment is whole and the share is of the rest of advertising", async (product, _travel, advertising) => {
    const lines = [cost("2025-04-10", 100, advertising), cost("2025-04-10", 50, "business-entertainment")];
    const answer = await update(bookOf(product, { shares: { advertisingCosts: 0.2 } }), lines);
    expect(across(answer, expense("advertisingCosts"))[0]).toBe(150);
    expect(across(answer, notAllowable("advertisingCosts"))[0]).toBe(70);
  });

  test.each(CASES)("%s: the answer names the workbook's missing column and each entry", async (product, travel, _advertising, other) => {
    const lines = [cost("2025-04-10", 100, travel), cost("2025-04-11", 30, other)];
    const { periods } = await update(bookOf(product, { shares: { carVanTravelExpenses: 0.2 } }), lines);
    expect(periods[0].workbookDifferences).toEqual([
      {
        field: notAllowable("carVanTravelExpenses"),
        figure: 20,
        workbookFigure: 0,
        causes: [{ reason: expect.stringMatching(/has no column for/), entries: ["T-1"] }],
      },
    ]);
  });
});

describe("pennies in the last update of a Basic Sole Trader or a Taxi Driver", () => {
  // The sheets round the year to whole pounds: up for one, down for the other.
  test.each([
    ["bst", 101],
    ["taxi", 100],
  ])("%s: the year's turnover is the sale's, and the answer names the workbook's", async (product, printed) => {
    const answer = await update(bookOf(product), [sale("2025-04-10", 100.6, salesAccountOf(product))]);
    expect(across(answer, TURNOVER)).toEqual([100.6, 100.6, 100.6, 100.6]);
    expect(answer.periods[2]).not.toHaveProperty("workbookDifferences");
    expect(differenceIn(answer.periods[3], TURNOVER)).toEqual({
      field: TURNOVER,
      figure: 100.6,
      workbookFigure: printed,
      causes: [{ reason: "the workbook prints the year in whole pounds", entries: [] }],
    });
  });

  test("a year of whole pounds names no difference", async () => {
    const answer = await update(bookOf("bst"), [sale("2025-04-10", 100), cost("2025-04-10", 40, "advertising")]);
    expect(answer.periods.filter((period) => period.workbookDifferences)).toEqual([]);
  });

  test("a turnover under £90,000 goes to HMRC as it is, beside one total of expenses", async () => {
    const answer = await update(bookOf("bst", { shares: { consolidatedExpenses: true } }), [sale("2025-04-10", 89999.99)]);
    expect(across(answer, TURNOVER)).toEqual([89999.99, 89999.99, 89999.99, 89999.99]);
  });

  test("stock is counted to the penny in the quarter that holds the year end", async () => {
    const lines = QUARTER_DAYS.map((day) => cost(day, 100, "stock-and-materials"));
    const answer = await update(bookOf("bst", { stock: { openingValue: 500.5, closingValue: 300.25 } }), lines);
    expect(across(answer, expense("costOfGoods"))).toEqual([100, 200, 300, 600.25]);
  });
});

describe("the turnover that decides one total, in a year that crosses two tax years", () => {
  // The year to 31 December 2025 has February in 2024-25 and May in 2025-26.
  const answerFor = (product, amount) =>
    update(bookOf(product, { yearEnd: "2025-12-31", shares: { consolidatedExpenses: true } }), [
      sale("2025-02-01", 50000, salesAccountOf(product)),
      sale("2025-05-01", amount, salesAccountOf(product)),
      cost("2025-05-02", 100, product === "taxi" ? "fuel" : "travel-and-hotels"),
    ]);

  test.each([["se"], ["bst"], ["taxi"]])("%s: is that of the tax year's lines", async (product) => {
    const answer = await answerFor(product, 50000);
    expect(across(answer, TURNOVER)).toEqual([50000, 50000]);
    expect(across(answer, ONE_TOTAL)).toEqual([100, 100]);
    await expect(answerFor(product, 90000)).rejects.toThrow(/turnover of £90,000/);
  });
});

describe("pennies in a running total", () => {
  // A fifth of 1.67 is 0.334, and of 6.68 is 1.336.
  test.each([
    ["se", "travel-and-hotels"],
    ["bst", "travel-and-hotels"],
    ["taxi", "fuel"],
  ])("%s: the total is rounded once", async (product, account) => {
    const lines = QUARTER_DAYS.map((day) => cost(day, 1.67, account));
    const shares = { carVanTravelExpenses: 0.2 };
    const answer = await update(bookOf(product, { shares }), lines);
    expect(across(answer, notAllowable("carVanTravelExpenses"))).toEqual([0.33, 0.67, 1, 1.34]);
    const oneTotal = await update(bookOf(product, { shares: { ...shares, consolidatedExpenses: true } }), lines);
    expect(across(oneTotal, ONE_TOTAL)).toEqual([1.34, 2.67, 4.01, 5.34]);
  });

  test("a year of separate quarters gives each in pennies, and the four come to the year", async () => {
    const days = ["2024-04-10", "2024-07-10", "2024-10-10", "2025-01-10"];
    const book = bookOf("se", { yearEnd: "2025-04-05", shares: { carVanTravelExpenses: 0.2 } });
    const answer = await update(book, days.map((day) => cost(day, 1.67, "travel-and-hotels"))); // prettier-ignore
    expect(across(answer, notAllowable("carVanTravelExpenses"))).toEqual([0.33, 0.33, 0.33, 0.35]);
  });
});
