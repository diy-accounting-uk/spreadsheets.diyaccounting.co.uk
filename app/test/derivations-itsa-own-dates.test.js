// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// derivations-itsa-own-dates.test.js — which of a sole trader's records an
// Income Tax update counts, and in which field. Small books whose right
// figures are worked out by hand: a year that crosses two tax years, a
// partnership, lines of another year, entertainment, other income, calendar
// quarters, a figure below nil, and money paid back.

import { describe, expect, test } from "vitest";
import { buildNewBook } from "../lib/diya-gl-new-book.js";
import { deriveItsaAnnualSubmission, deriveItsaQuarterlyUpdate } from "../lib/derivations/itsa.js";

const FIRST_QUARTER = { periodEndDate: "2025-07-05" };

function entry(sourceJournalID, postingDate, accountMainID, amount, more = {}) {
  return {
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
  };
}
const salesAccountOf = (product) => (product === "taxi" ? "fares" : "sales-product-a");
const sale = (date, amount, account = "sales-product-a", more) => entry("sales", date, account, amount, more);
const cost = (date, amount, account, more) => entry("purchases", date, account, amount, more);
const bank = (date, code, direction, amount, account = "current-account") => ({
  "sourceJournalID": "bank",
  "postingDate": date,
  "accountMainID": account,
  "debitCreditCode": direction === "in" ? "D" : "C",
  amount,
  "documentType": "bank-statement",
  "detailComment": "The bank",
  "diya-gl:bankCode": code,
  "diya-gl:bankAccountID": account,
});
const numbered = (lines) => lines.map((line, index) => ({ entryNumber: `T-${index + 1}`, ...line }));
const bookOf = (product, yearEnd = "2026-04-05", more = {}) => buildNewBook({ product, businessName: "Alder Trading", yearEnd, ...more });
const update = (book, lines, params) => deriveItsaQuarterlyUpdate(book, numbered(lines), params);
const only = async (...args) => (await update(...args)).periods[0];
const spent = (figures = {}) => Object.fromEntries(Object.entries(figures).filter(([, value]) => value !== 0));

const PRODUCTS = [["se"], ["bst"], ["taxi"]];

describe("a book whose year ends on 31 December", () => {
  const months = Array.from({ length: 12 }, (_, index) => sale(`2025-${String(index + 1).padStart(2, "0")}-15`, 101 + index));

  test.each([["se"], ["bst"]])("a %s book answers each update from the lines of its own days", async (product) => {
    const book = bookOf(product, "2025-12-31");
    expect((await only(book, months, FIRST_QUARTER)).periodIncome.turnover).toBe(104 + 105 + 106);
    const calendar = await update(book, months, { quarterlyPeriodType: "calendar" });
    expect(calendar.periods.map((period) => period.periodIncome.turnover)).toEqual([315, 315 + 324, 315 + 324 + 333]);
  });

  test("answers no update that it covers in part, and says why", async () => {
    const book = bookOf("se", "2025-12-31");
    const answer = await update(book, months);
    expect(answer.periods.map((period) => period.periodDates.periodEndDate)).toEqual(["2025-07-05", "2025-10-05"]);
    expect(answer.notAnswered.map(({ periodDates }) => periodDates.periodEndDate)).toEqual(["2026-01-05", "2026-04-05"]);
    const reason = "The update covers 6 April 2025 to 5 January 2026, and the book covers 1 January 2025 to 31 December 2025.";
    expect(answer.notAnswered[0].reason).toContain(reason);
    await expect(update(book, months, { periodEndDate: "2026-01-05" })).rejects.toThrow(reason);
  });

  test("answers the last quarter of the tax year that it opens in, when that year files each quarter by itself", async () => {
    const answer = await update(bookOf("bst", "2025-12-31"), months, { taxYear: "2024-25" });
    expect(answer.periods.map((period) => [period.periodDates.periodStartDate, period.periodIncome.turnover])).toEqual([
      ["2025-01-06", 101 + 102 + 103],
    ]);
    expect(answer.notAnswered).toHaveLength(3);
  });

  test("bands its miles over its own days, and puts its stock in the quarter that its year ends in", async () => {
    const miles = (date, measurableQuantity) =>
      cost(date, 0.01, "motor-expenses", { measurableQuantity, measurableUnitOfMeasure: "miles" });
    const lines = [
      miles("2025-02-10", 1000),
      miles("2025-05-10", 100),
      miles("2025-08-10", 200),
      cost("2025-02-11", 70, "stock-and-materials"),
      cost("2025-05-11", 50, "stock-and-materials"),
    ];
    for (const product of ["se", "bst"]) {
      const book = { ...bookOf(product, "2025-12-31"), stock: { openingValue: 500, closingValue: 480 } };
      const { periods } = await update(book, lines, { quarterlyPeriodType: "calendar" });
      expect(
        periods.map((period) => period.periodExpenses.carVanTravelExpenses),
        product,
      ).toEqual([45, 135, 135]);
      expect(
        periods.map((period) => period.periodExpenses.costOfGoods),
        product,
      ).toEqual([50, 50, 70]);
    }
  });
});

describe("a first year that starts part of the way through the tax year", () => {
  test.each([["se"], ["bst"]])("a %s book counts each line in its own quarter, and says the day it starts", async (product) => {
    const book = bookOf(product);
    book.documentInfo = { ...book.documentInfo, periodCoveredStart: "2025-09-01" };
    const lines = [sale("2025-09-10", 40), sale("2025-11-10", 60)];
    for (const quarterlyPeriodType of ["standard", "calendar"]) {
      const answer = await update(book, lines, { quarterlyPeriodType });
      expect(answer.periods.map((period) => period.periodIncome.turnover)).toEqual([0, 40, 100, 100]);
      expect(answer.warnings[0].reason).toContain("the book starts on 1 September 2025.");
    }
  });
});

describe("a partnership's or an LLP's book", () => {
  test.each([
    ["partnership", "The book is a partnership's"],
    ["llp", "The book is a limited liability partnership's"],
  ])("is refused for one person's update and annual submission (%s)", async (businessStructure, words) => {
    const book = bookOf("se", undefined, { businessStructure });
    const lines = numbered([sale("2025-05-01", 90000)]);
    await expect(deriveItsaQuarterlyUpdate(book, lines)).rejects.toThrow(
      `${words}, and an Income Tax update is for one person's own trade.`,
    );
    await expect(deriveItsaAnnualSubmission(book, lines)).rejects.toThrow(words);
  });
});

describe("a line dated outside the year", () => {
  test.each(PRODUCTS)("is in no quarterly figure of a %s book, and is named", async (product) => {
    const account = salesAccountOf(product);
    const lines = [sale("2025-05-10", 1000, account), sale("2024-08-10", 30, account), sale("2026-04-20", 7, account)];
    const period = await only(bookOf(product), lines, { periodEndDate: "2026-04-05" });
    expect(period.periodIncome.turnover).toBe(1000);
    expect(period.leftOut.map(({ entryNumber, amount }) => [entryNumber, amount])).toEqual([
      ["T-2", 30],
      ["T-3", 7],
    ]);
  });

  test.each([
    ["se", "fixed-asset-purchases", "annualInvestmentAllowance", 1800],
    ["bst", "fixed-asset-purchases", "annualInvestmentAllowance", 1800],
    ["taxi", "fixed-asset-purchases", "capitalAllowanceMainPool", 1800 * 0.18],
  ])("is in no allowance of a %s book, and is named", async (product, account, allowance, amount) => {
    const lines = numbered([cost("2025-05-10", 1800, account), cost("2026-04-20", 500, account), cost("2024-08-10", 300, account)]);
    const answer = await deriveItsaAnnualSubmission(bookOf(product), lines);
    expect(answer.allowances[allowance]).toBeCloseTo(amount, 2);
    expect(answer.leftOut.map(({ entryNumber }) => entryNumber)).toEqual(["T-2", "T-3"]);
  });

  test("counts 1 to 5 April of a year that opens on 1 April, and not the same days a year later", async () => {
    const lines = [sale("2025-04-02", 10), sale("2026-04-02", 5)];
    const answer = await update(bookOf("se", "2026-03-31"), lines);
    expect(answer.periods.map((period) => period.periodIncome.turnover)).toEqual([10, 10, 10, 10]);
    expect(answer.periods[3].leftOut.map(({ entryNumber }) => entryNumber)).toEqual(["T-2"]);
  });
});

describe("business entertainment", () => {
  test.each(PRODUCTS)("goes with advertising and none of it is allowable (%s)", async (product) => {
    const advertising = "advertising";
    const lines = [cost("2025-05-01", 200, "business-entertainment"), cost("2025-05-02", 30, advertising)];
    const period = await only(bookOf(product), lines, FIRST_QUARTER);
    expect(spent(period.periodExpenses)).toEqual({ advertisingCosts: 230 });
    expect(spent(period.periodDisallowableExpenses)).toEqual({ advertisingCostsDisallowable: 200 });
  });

  test("is named where the workbook has no column for it, and is in no one total", async () => {
    const lines = [cost("2025-05-01", 200, "business-entertainment"), cost("2025-05-02", 30, "advertising")];
    const book = bookOf("bst");
    expect((await only(book, lines, FIRST_QUARTER)).workbookDifferences).toEqual([
      expect.objectContaining({ field: "periodDisallowableExpenses.advertisingCostsDisallowable", figure: 200, workbookFigure: 0 }),
      expect.objectContaining({
        field: "periodExpenses.advertisingCosts",
        figure: 230,
        workbookFigure: 30,
        causes: [{ entries: ["T-1"], reason: expect.stringContaining("business entertainment") }],
      }),
    ]);
    const asking = { ...book, tax: { ...book.tax, selfEmployment: { consolidatedExpenses: true } } };
    expect((await only(asking, lines, FIRST_QUARTER)).periodExpenses).toEqual({ consolidatedExpenses: 30 });
  });
});

describe("other business income", () => {
  test.each([
    ["taxi", "other-business-income"],
    ["se", "investment-grants-received"],
  ])("of a %s book is named as left out of the update, and is in the annual submission", async (product, account) => {
    const lines = [sale("2025-05-01", 120, account), sale("2025-08-01", 5, account)];
    const period = await only(bookOf(product), lines, FIRST_QUARTER);
    expect(period.periodIncome.turnover).toBe(0);
    expect(period.leftOut).toEqual([
      expect.objectContaining({
        entryNumber: "T-1",
        account,
        amount: 120,
        reason: expect.stringContaining("adjustments.outstandingBusinessIncome"),
      }),
    ]);
    const annual = await deriveItsaAnnualSubmission(bookOf(product), numbered(lines));
    expect(annual.adjustments.outstandingBusinessIncome).toBe(125);
  });
});

describe("calendar quarters", () => {
  test.each([
    ["2026-03-31", "2025-04-06"],
    ["2027-03-31", "2026-04-01"],
  ])("run to 31 March (the year to %s opens on %s)", async (yearEnd, opens) => {
    const { periods } = await update(bookOf("se", yearEnd), [], { quarterlyPeriodType: "calendar" });
    const year = Number(yearEnd.slice(0, 4));
    expect(periods.map((period) => period.periodDates.periodEndDate)).toEqual([
      `${year - 1}-06-30`,
      `${year - 1}-09-30`,
      `${year - 1}-12-31`,
      yearEnd,
    ]);
    expect(periods[0].periodDates.periodStartDate).toBe(opens);
  });

  test.each(PRODUCTS)("of a %s book that runs to 5 April leave out the days after 31 March, and name them", async (product) => {
    const account = salesAccountOf(product);
    const lines = [sale("2026-03-30", 20, account), sale("2026-04-03", 9, account)];
    const period = await only(bookOf(product), lines, { quarterlyPeriodType: "calendar", periodEndDate: "2026-03-31" });
    expect(period.periodIncome.turnover).toBe(20);
    expect(period.leftOut).toEqual([
      expect.objectContaining({ entryNumber: "T-2", reason: expect.stringContaining("outside 6 April 2025 to 31 March 2026") }),
    ]);
  });
});

describe("a figure below nil", () => {
  const back = { documentType: "credit-note" };

  test.each(PRODUCTS)("is refused for turnover, with the entries named (%s)", async (product) => {
    const book = bookOf(product);
    const account = salesAccountOf(product);
    const lines = [sale("2025-05-01", 20, account), sale("2025-05-02", 70, account, back), sale("2025-08-01", 80, account)];
    await expect(update(book, lines, FIRST_QUARTER)).rejects.toThrow(/turnover from 2025-04-06 to 2025-07-05 is -£50\.00.*Look at T-2\./);
    const answer = await update(book, lines);
    expect(answer.periods.map((period) => period.periodIncome.turnover)).toEqual([30, 30, 30]);
    expect(answer.notAnswered.map(({ periodDates }) => periodDates.periodEndDate)).toEqual(["2025-07-05"]);
  });

  test("is answered for an expense, which HMRC takes either way", async () => {
    const period = await only(bookOf("se"), [cost("2025-05-01", 50, "advertising", back)], FIRST_QUARTER);
    expect(period.periodExpenses.advertisingCosts).toBe(-50);
  });
});

describe("what the workbook leaves out of an expense or puts in another", () => {
  test("a charge and interest paid back, and a charge on the cash account, are counted", async () => {
    const lines = [
      bank("2025-05-01", "B", "out", 13),
      bank("2025-05-02", "B", "in", 3),
      bank("2025-05-03", "B", "out", 5, "cash-account"),
      bank("2025-05-04", "J", "out", 40),
      bank("2025-05-05", "J", "in", 4),
    ];
    for (const quarterlyPeriodType of ["standard", "calendar"]) {
      const { periods } = await update(bookOf("se"), lines, { quarterlyPeriodType });
      for (const period of periods) expect(spent(period.periodExpenses)).toEqual({ financeCharges: 15, interestOnBankOtherLoans: 36 });
      const [charges] = periods[0].workbookDifferences.filter(({ field }) => field === "periodExpenses.financeCharges");
      expect(charges).toMatchObject({ workbookFigure: 13 });
      expect(charges.causes.flatMap(({ entries }) => entries).sort()).toEqual(["T-2", "T-3"]);
    }
  });

  test("loan interest on its own account goes with interest, and its part that is not allowable goes with it", async () => {
    const book = bookOf("se");
    book.tax = { ...book.tax, selfEmployment: { ...book.tax?.selfEmployment, interestOnBankOtherLoans: 0.5, professionalFees: 0.1 } };
    const period = await only(
      book,
      [cost("2025-05-01", 24, "interest-payable"), cost("2025-05-01", 10, "legal-and-professional")],
      FIRST_QUARTER,
    );
    expect(spent(period.periodExpenses)).toEqual({ interestOnBankOtherLoans: 24, professionalFees: 10 });
    expect(spent(period.periodDisallowableExpenses)).toEqual({ interestOnBankOtherLoansDisallowable: 12, professionalFeesDisallowable: 1 });
  });
});
