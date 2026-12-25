// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// taxi-chart-sa103-fields.test.js — one line on each account of the Taxi
// Driver chart, in a Basic Sole Trader book and in a Taxi Driver book. A
// cost reaches one field of HMRC's quarterly update, and it is the same field
// in both products. The rows of the workbook's Profit & Loss Acc are what the
// boxes of its SE Short sheet add up.
//
// The field of each cost is the box HMRC's notes on the SA103F name for it:
// box 20 has a vehicle's insurance, repairs, servicing, hire and licence, and
// box 26 has a bank's charges. Box 12 and box 17 of the SA103S take the same.

import { beforeAll, describe, expect, test } from "vitest";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ACCOUNT_CODES } from "../lib/account-codes.js";
import { calculatedResultsFor } from "../bin/export.js";
import { deriveItsaAnnualSubmission, deriveItsaQuarterlyUpdate } from "../lib/derivations/itsa.js";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { loadTaxDataForBook } from "../lib/product-workbook.js";
import { propertyAccount } from "../lib/property-accounts.js";

const EXAMPLES = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "examples", "sp-sixty-driving");
const AMOUNT = 1000;
const FARES = 120000;

const CHART = ACCOUNT_CODES.taxi.filter(
  ({ chartTable, longCode }) => ["sales", "purchases"].includes(chartTable) && !propertyAccount(longCode),
);

// The field of the update for each cost of the chart.
const COSTS = {
  "fuel": "periodExpenses.carVanTravelExpenses",
  "car-hire": "periodExpenses.carVanTravelExpenses",
  "repairs-and-maintenance": "periodExpenses.carVanTravelExpenses",
  "road-tax-and-insurance": "periodExpenses.carVanTravelExpenses",
  "employee-costs": "periodExpenses.wagesAndStaffCosts",
  "business-entertainment": "periodExpenses.advertisingCosts",
  "premises-costs": "periodExpenses.premisesRunningCosts",
  "general-admin": "periodExpenses.adminCosts",
  "advertising": "periodExpenses.advertisingCosts",
  "legal-and-professional": "periodExpenses.professionalFees",
  "interest-payable": "periodExpenses.interestOnBankOtherLoans",
  "bank-charges": "periodExpenses.financeCharges",
  "other-expenses": "periodExpenses.otherExpenses",
};
// The Profit & Loss Acc row that each cost is printed on.
const PRINTED = {
  bst: {
    "fuel": "C15",
    "car-hire": "C15",
    "repairs-and-maintenance": "C15",
    "road-tax-and-insurance": "C15",
    "employee-costs": "C11",
    "premises-costs": "C12",
    "general-admin": "C14",
    "advertising": "C17",
    "legal-and-professional": "C18",
    "interest-payable": "C20",
    "bank-charges": "C20",
    "other-expenses": "C21",
  },
  taxi: {
    "fuel": "B6",
    "car-hire": "B7",
    "repairs-and-maintenance": "B8",
    "road-tax-and-insurance": "B9",
    "employee-costs": "B14",
    "premises-costs": "B15",
    "general-admin": "B16",
    "advertising": "B17",
    "legal-and-professional": "B18",
    "interest-payable": "B19",
    "bank-charges": "B20",
    "other-expenses": "B21",
  },
};
const ROWS = { bst: /^C(1[1-9]|2[01])$/, taxi: /^B([6-9]|1[4-9]|2[01])$/ };

const expensesOf = (period) =>
  Object.fromEntries(Object.entries(period.periodExpenses).map(([name, value]) => [`periodExpenses.${name}`, value]));
const moved = (before, after) => Object.keys({ ...before, ...after }).filter((key) => (before[key] || 0) !== (after[key] || 0));

describe.each(["bst", "taxi"])("a %s book on the taxi chart", (product) => {
  let book;
  let before;
  const fares = { entryNumber: "TXN-0001", sourceJournalID: "sales", postingDate: "2025-06-10", accountMainID: "fares", amount: FARES };
  const answersFor = async (lines) => {
    const { periods } = await deriveItsaQuarterlyUpdate(book, lines);
    const results = calculatedResultsFor(book, lines, await loadTaxDataForBook(book));
    return {
      quarter: periods[0],
      year: periods[3],
      annual: await deriveItsaAnnualSubmission(book, lines),
      profitAndLoss: results["Profit & Loss Acc"],
      seShort: results["SE Short"],
    };
  };
  const withLineOn = (accountMainID, sourceJournalID = "purchases") =>
    answersFor([fares, { entryNumber: "TXN-0002", sourceJournalID, postingDate: "2025-06-11", accountMainID, amount: AMOUNT }]);

  beforeAll(async () => {
    const accounts = { sales: {}, purchases: {} };
    for (const { longCode, chartTable, name } of CHART) accounts[chartTable][longCode] = { accountMainDescription: name };
    book = { ...loadDiyaGlData(resolve(EXAMPLES, product)).book, accounts, fixedAssets: [], debtors: [], creditors: [] };
    before = await answersFor([fares]);
  });

  test("the table here has every cost of the chart", () => {
    const costs = CHART.filter(({ chartTable, longCode }) => chartTable === "purchases" && longCode !== "fixed-asset-purchases");
    expect(Object.keys(COSTS).sort()).toEqual(costs.map(({ longCode }) => longCode).sort());
  });

  test.each(Object.entries(COSTS))("%s reaches its one field in the quarter and in the year", async (account, field) => {
    const after = await withLineOn(account);
    for (const period of ["quarter", "year"]) {
      expect(moved(expensesOf(before[period]), expensesOf(after[period])), period).toEqual([field]);
      expect(expensesOf(after[period])[field], period).toBe(AMOUNT);
      expect(after[period].leftOut, period).toBeUndefined();
    }
    expect(after.annual).toEqual(before.annual);
  });

  test.each(Object.entries(PRINTED[product]))("%s is on row %s of the Profit & Loss Acc", async (account, cell) => {
    const after = await withLineOn(account);
    const rows = moved(before.profitAndLoss, after.profitAndLoss).filter((key) => ROWS[product].test(key));
    expect(rows).toEqual([cell]);
    expect(after.seShort.D71).toBe(before.seShort.D71 - AMOUNT);
  });

  test("the fares are the turnover, and an asset is in the annual submission alone", async () => {
    expect(before.year.periodIncome).toEqual({ turnover: FARES });
    const after = await withLineOn("fixed-asset-purchases");
    expect(expensesOf(after.year)).toEqual(expensesOf(before.year));
    expect(moved(before.annual.allowances, after.annual.allowances)).toHaveLength(1);
  });
});

describe("the bank charges of a Basic Sole Trader book on the taxi chart", () => {
  const { book, lines } = loadDiyaGlData(resolve(EXAMPLES, "bst"));
  const withCosts = [
    ...lines,
    ...["interest-payable", "bank-charges"].map((accountMainID, index) => ({
      entryNumber: `TXN-900${index}`,
      sourceJournalID: "purchases",
      postingDate: "2025-06-11",
      accountMainID,
      amount: 30.25 + index * 10,
      detailComment: "Bank",
    })),
  ];

  test("share the workbook's interest column, and the update says so", async () => {
    const before = (await deriveItsaQuarterlyUpdate(book, lines)).periods[0];
    const [quarter] = (await deriveItsaQuarterlyUpdate(book, withCosts)).periods;
    expect(quarter.periodExpenses.interestOnBankOtherLoans - before.periodExpenses.interestOnBankOtherLoans).toBeCloseTo(30.25, 2);
    expect(quarter.periodExpenses.financeCharges - before.periodExpenses.financeCharges).toBeCloseTo(40.25, 2);
    const parted = quarter.workbookDifferences.filter(({ field }) => /interest|financeCharges/.test(field));
    expect(parted.map(({ field }) => field)).toEqual(["periodExpenses.financeCharges", "periodExpenses.interestOnBankOtherLoans"]);
    expect(parted[0].figure + parted[1].figure).toBeCloseTo(parted[0].workbookFigure + parted[1].workbookFigure, 2);
    for (const { causes } of parted) {
      expect(causes).toHaveLength(1);
      expect(causes[0].reason).toContain("one column for bank interest and bank charges");
      expect(causes[0].entries).toContain("TXN-9001");
    }
  });
});

describe("a Basic Sole Trader book on its own chart", () => {
  test("keeps its repairs with the property and equipment, and has no field for bank charges", async () => {
    const { book, lines } = loadDiyaGlData(resolve(EXAMPLES, "..", "brickwork-pro", "bst-nonvat"));
    const [before] = (await deriveItsaQuarterlyUpdate(book, lines)).periods;
    const repair = {
      entryNumber: "TXN-9001",
      sourceJournalID: "purchases",
      postingDate: "2025-06-11",
      accountMainID: "repairs-and-maintenance",
      amount: AMOUNT,
    };
    const [after] = (await deriveItsaQuarterlyUpdate(book, [...lines, repair])).periods;
    expect(moved(expensesOf(before), expensesOf(after))).toEqual(["periodExpenses.maintenanceCosts"]);
    expect(after.omitted).toContain("periodExpenses.financeCharges");
  });
});
