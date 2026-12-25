// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// derivations-uk-property.test.js — deriveUkPropertyPeriod and
// deriveUkPropertyAnnual over a small landlord book: each figure sums the
// postings on the accounts the chart names, net of VAT, inside the period; a
// field with no posting is omitted; a joint let's expenses wait for the fourth
// update; one total of expenses goes beside the residential finance costs
// alone; the refusals name what is wrong.

import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { describe, expect, test } from "vitest";

import { deriveUkPropertyAnnual, deriveUkPropertyPeriod, UK_PROPERTY_FIELDS } from "../lib/derivations/uk-property.js";
import {
  FOREIGN_PROPERTY_ACCOUNT_FIELD,
  FOREIGN_PROPERTY_FIELDS,
  PROPERTY_CHARTS,
  UK_PROPERTY_ACCOUNT_FIELD,
} from "../lib/property-accounts.js";

const SCHEMA = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "web",
  "spreadsheets.diyaccounting.co.uk",
  "public",
  "schema",
  "diya-gl-book-v4.schema.json",
);

function account(description, field) {
  return field ? { accountMainDescription: description, [UK_PROPERTY_ACCOUNT_FIELD]: field } : { accountMainDescription: description };
}

function landlordBook(extraPurchases = {}) {
  return {
    documentInfo: { periodCoveredStart: "2025-04-06", periodCoveredEnd: "2026-04-05" },
    entityInformation: { "diya-gl:product": "SelfEmployed", "diya-gl:vatRegistered": true },
    accounts: {
      sales: {
        "uk-property-total-rent": account("Rent received", "income.periodAmount"),
        "uk-property-premiums-for-the-grant-of-a-lease": account("Lease premium", "income.premiumsOfLeaseGrant"),
        "uk-property-reverse-premiums-and-inducements": account("Reverse premium", "income.reversePremiums"),
        "uk-property-other-income": account("Other property income", "income.otherIncome"),
        "uk-property-rent-a-room": account("Rent a room", "income.rentARoom.rentsReceived"),
        "uk-property-private-use-adjustment": account("Private use", "adjustments.privateUseAdjustment"),
        "sales-product-a": account("Not property income"),
      },
      purchases: {
        "uk-property-rent-rates-insurance-and-ground-rents": account("Utilities and ground rent", "expenses.premisesRunningCosts"),
        "uk-property-repairs-and-maintenance": account("Repairs", "expenses.repairsAndMaintenance"),
        "uk-property-non-residential-finance-costs": account("Mortgage interest", "expenses.financialCosts"),
        "uk-property-legal-management-and-other-professional-fees": account("Letting agent", "expenses.professionalFees"),
        "uk-property-costs-of-services": account("Cleaning", "expenses.costOfServices"),
        "uk-property-other-allowable-expenses": account("Sundries", "expenses.other"),
        "uk-property-residential-finance-costs": account("Residential finance", "expenses.residentialFinancialCost"),
        "uk-property-replacing-domestic-items": account("New appliances", "allowances.costOfReplacingDomesticItems"),
        "uk-property-plant-and-machinery": account("Boiler", "allowances.annualInvestmentAllowance"),
        "wages-and-salaries": account("Not property"),
        ...extraPurchases,
      },
    },
  };
}

const sale = (n, date, id, amount, extra = {}) => ({
  entryNumber: `S-${n}`,
  sourceJournalID: "sales",
  postingDate: date,
  accountMainID: id,
  amount,
  taxRate: 0,
  ...extra,
});
const purchase = (n, date, id, amount, extra = {}) => ({
  entryNumber: `P-${n}`,
  sourceJournalID: "purchases",
  postingDate: date,
  accountMainID: id,
  amount,
  taxRate: 0,
  ...extra,
});

const LINES = [
  sale(1, "2025-04-06", "uk-property-total-rent", 1000),
  sale(2, "2025-05-06", "uk-property-total-rent", 1000),
  sale(3, "2025-07-10", "uk-property-total-rent", 1000),
  sale(4, "2025-05-20", "uk-property-premiums-for-the-grant-of-a-lease", 500),
  sale(5, "2025-05-21", "uk-property-reverse-premiums-and-inducements", 250),
  sale(6, "2025-05-22", "uk-property-other-income", 75.5),
  sale(7, "2025-05-23", "sales-product-a", 9999),
  sale(8, "2025-05-30", "uk-property-private-use-adjustment", 120),
  purchase(1, "2025-05-02", "uk-property-rent-rates-insurance-and-ground-rents", 300),
  purchase(2, "2025-05-03", "uk-property-repairs-and-maintenance", 450.25),
  purchase(3, "2025-05-04", "uk-property-repairs-and-maintenance", 100, { documentType: "credit-note" }),
  purchase(4, "2025-05-05", "uk-property-non-residential-finance-costs", 210),
  purchase(5, "2025-05-06", "uk-property-legal-management-and-other-professional-fees", 120, { taxRate: 0.2 }),
  purchase(6, "2025-05-07", "uk-property-costs-of-services", 60),
  purchase(7, "2025-05-08", "uk-property-other-allowable-expenses", 15),
  purchase(8, "2025-05-09", "uk-property-residential-finance-costs", 80),
  purchase(9, "2025-05-10", "wages-and-salaries", 7777),
  purchase(10, "2025-05-11", "uk-property-replacing-domestic-items", 640),
  purchase(11, "2025-05-12", "uk-property-plant-and-machinery", 1800),
  purchase(12, "2025-07-12", "uk-property-repairs-and-maintenance", 33),
  purchase(13, "2026-06-01", "uk-property-repairs-and-maintenance", 11),
];

describe("the field names", () => {
  const { properties } = JSON.parse(readFileSync(SCHEMA, "utf8")).$defs.accountDefinition;

  test("the book schema's ukPropertyField enum lists exactly the derivation's fields", () => {
    expect(properties[UK_PROPERTY_ACCOUNT_FIELD].enum).toEqual(UK_PROPERTY_FIELDS);
  });

  test("the book schema's foreignPropertyField enum lists exactly the fields the foreign accounts feed", () => {
    expect([...properties[FOREIGN_PROPERTY_ACCOUNT_FIELD].enum].sort()).toEqual([...FOREIGN_PROPERTY_FIELDS].sort());
  });

  test("each UK property account feeds a field of its own that the derivations read", () => {
    const fields = Object.values(PROPERTY_CHARTS.uk).flatMap((accounts) =>
      Object.values(accounts).map((entry) => entry[UK_PROPERTY_ACCOUNT_FIELD]),
    );
    expect(fields).toHaveLength(20);
    expect(new Set(fields).size).toBe(20);
    expect(fields.filter((field) => !UK_PROPERTY_FIELDS.includes(field))).toEqual([]);
  });
});

describe("deriveUkPropertyPeriod", () => {
  test("income sums the postings on the named accounts inside the period", () => {
    const answer = deriveUkPropertyPeriod(landlordBook(), LINES, { periodStartDate: "2025-04-06", periodEndDate: "2025-07-05" });
    expect(answer.periodDates).toEqual({ periodStartDate: "2025-04-06", periodEndDate: "2025-07-05" });
    expect(answer.income).toEqual({ periodAmount: 2000, premiumsOfLeaseGrant: 500, reversePremiums: 250, otherIncome: 75.5 });
  });

  test("expenses sum by field, a credit note takes from its field and VAT is taken out", () => {
    const { expenses } = deriveUkPropertyPeriod(landlordBook(), LINES, { periodStartDate: "2025-04-06", periodEndDate: "2025-07-05" });
    expect(expenses).toEqual({
      premisesRunningCosts: 300,
      repairsAndMaintenance: 350.25,
      financialCosts: 210,
      professionalFees: 100,
      costOfServices: 60,
      other: 15,
      residentialFinancialCost: 80,
    });
  });

  test.each(["proposed", "cancelled", "provisional"])(
    "a %s line is left out of the figures, the lines and the year's income",
    (postingStatus) => {
      const lines = [
        sale(1, "2025-05-06", "uk-property-total-rent", 1000),
        sale(2, "2025-05-07", "uk-property-total-rent", 400, { postingStatus }),
        purchase(1, "2025-05-08", "uk-property-repairs-and-maintenance", 50, { postingStatus }),
      ];
      const answer = deriveUkPropertyPeriod(landlordBook(), lines, { periodStartDate: "2025-04-06", periodEndDate: "2025-07-05" });
      expect(answer.income).toEqual({ periodAmount: 1000 });
      expect(answer.expenses).toEqual({});
      expect(answer.oneTotal.incomeForYear).toBe(1000);
      expect(answer.lines.map((line) => line.entryNumber)).toEqual(["S-1"]);
    },
  );

  test("a line marked posted counts", () => {
    const lines = [sale(1, "2025-05-06", "uk-property-total-rent", 1000, { postingStatus: "posted" })];
    const { income } = deriveUkPropertyPeriod(landlordBook(), lines, { periodStartDate: "2025-04-06", periodEndDate: "2025-07-05" });
    expect(income).toEqual({ periodAmount: 1000 });
  });

  test("a field is rounded once, on its total, after the VAT is taken out", () => {
    const lines = [1, 2, 3].map((n) => sale(n, "2025-05-06", "uk-property-total-rent", 200.01 - (n === 3 ? 0.03 : 0), { taxRate: 0.2 }));
    const costs = [1, 2, 3].map((n) => purchase(n, "2025-05-06", "uk-property-repairs-and-maintenance", 0.1, { taxRate: 0.2 }));
    const answer = deriveUkPropertyPeriod(landlordBook(), [...lines, ...costs], {
      periodStartDate: "2025-04-06",
      periodEndDate: "2025-07-05",
    });
    expect(answer.income).toEqual({ periodAmount: 500 });
    expect(answer.expenses).toEqual({ repairsAndMaintenance: 0.25 });
    expect(answer.oneTotal.incomeForYear).toBe(500);
    expect(answer.lines.map((line) => line.amount)).toEqual([166.68, 166.68, 166.65, 0.08, 0.08, 0.08]);
  });

  test("the rents of a room in the person's own home go under rent a room", () => {
    const lines = [sale(1, "2025-05-06", "uk-property-total-rent", 900), sale(2, "2025-05-07", "uk-property-rent-a-room", 300)];
    const { income } = deriveUkPropertyPeriod(landlordBook(), lines, { periodStartDate: "2025-04-06", periodEndDate: "2025-07-05" });
    expect(income).toEqual({ periodAmount: 900, rentARoom: { rentsReceived: 300 } });
  });

  test("a posting outside the period is left out, both ends inclusive", () => {
    const first = deriveUkPropertyPeriod(landlordBook(), LINES, { periodStartDate: "2025-07-10", periodEndDate: "2025-07-12" });
    expect(first.income).toEqual({ periodAmount: 1000 });
    expect(first.expenses).toEqual({ repairsAndMaintenance: 33 });
    expect(first.lines.map((line) => line.date)).toEqual(["2025-07-10", "2025-07-12"]);
  });

  test("an account with no property field, and an annual field, never reach the period", () => {
    const answer = deriveUkPropertyPeriod(landlordBook(), LINES, { periodStartDate: "2025-04-06", periodEndDate: "2026-04-05" });
    expect(
      answer.lines.some((line) =>
        [
          "sales-product-a",
          "wages-and-salaries",
          "uk-property-private-use-adjustment",
          "uk-property-replacing-domestic-items",
          "uk-property-plant-and-machinery",
        ].includes(line.account),
      ),
    ).toBe(false);
    expect(answer.omitted).toContain("income.taxDeducted");
    expect(answer.omitted).toContain("expenses.consolidatedExpenses");
    expect(answer.omitted).not.toContain("income.periodAmount");
  });

  test("a field with no posting is omitted, never sent as zero", () => {
    const answer = deriveUkPropertyPeriod(landlordBook(), LINES, { periodStartDate: "2025-07-10", periodEndDate: "2025-07-12" });
    expect(answer.income).not.toHaveProperty("otherIncome");
    expect(answer.omitted).toContain("income.otherIncome");
    expect(answer.omitted.length + Object.keys(answer.income).length + Object.keys(answer.expenses).length).toBe(answer.fieldSlots.length);
  });

  test("a period with no posting answers empty figures and a warning", () => {
    const answer = deriveUkPropertyPeriod(landlordBook(), LINES, { periodStartDate: "2024-04-06", periodEndDate: "2024-07-05" });
    expect(answer.income).toEqual({});
    expect(answer.expenses).toEqual({});
    expect(answer.warnings).toHaveLength(1);
  });

  test("a book with no split of expenses answers the consolidated figure", () => {
    const book = landlordBook({ "uk-property-expenses-as-one-total": account("All costs", "expenses.consolidatedExpenses") });
    const lines = [
      sale(1, "2025-05-06", "uk-property-total-rent", 900),
      purchase(1, "2025-05-07", "uk-property-expenses-as-one-total", 400),
    ];
    const answer = deriveUkPropertyPeriod(book, lines, { periodStartDate: "2025-04-06", periodEndDate: "2025-07-05" });
    expect(answer.expenses).toEqual({ consolidatedExpenses: 400 });
  });

  test("consolidated expenses beside itemised expenses are refused", () => {
    const book = landlordBook({ "uk-property-expenses-as-one-total": account("All costs", "expenses.consolidatedExpenses") });
    const lines = [
      purchase(1, "2025-05-07", "uk-property-expenses-as-one-total", 400),
      purchase(2, "2025-05-08", "uk-property-repairs-and-maintenance", 50),
    ];
    expect(() => deriveUkPropertyPeriod(book, lines, { periodStartDate: "2025-04-06", periodEndDate: "2025-07-05" })).toThrow(
      /one total of expenses .* and single expenses \(expenses\.repairsAndMaintenance\)/,
    );
  });

  describe("one total of expenses beside the residential finance costs", () => {
    const book = landlordBook({ "uk-property-expenses-as-one-total": account("All costs", "expenses.consolidatedExpenses") });
    const total = purchase(1, "2025-05-07", "uk-property-expenses-as-one-total", 400);
    const financeCost = purchase(2, "2025-05-08", "uk-property-residential-finance-costs", 80);
    const period = { periodStartDate: "2025-04-06", periodEndDate: "2025-07-05" };

    test.each([
      ["this year's", [total, financeCost], {}, { consolidatedExpenses: 400, residentialFinancialCost: 80 }],
      [
        "the ones brought forward",
        [total],
        { residentialFinancialCostsCarriedForward: 55.5 },
        { consolidatedExpenses: 400, residentialFinancialCostsCarriedForward: 55.5 },
      ],
      [
        "both",
        [total, financeCost],
        { residentialFinancialCostsCarriedForward: 55.5 },
        { consolidatedExpenses: 400, residentialFinancialCost: 80, residentialFinancialCostsCarriedForward: 55.5 },
      ],
    ])("%s", (_name, lines, given, expenses) => {
      expect(deriveUkPropertyPeriod(book, lines, { ...period, ...given }).expenses).toEqual(expenses);
    });

    test.each([
      "uk-property-rent-rates-insurance-and-ground-rents",
      "uk-property-repairs-and-maintenance",
      "uk-property-non-residential-finance-costs",
      "uk-property-legal-management-and-other-professional-fees",
      "uk-property-costs-of-services",
      "uk-property-travel-expenses",
      "uk-property-other-allowable-expenses",
    ])("is refused beside account %s, with or without them", (code) => {
      const withTravel = landlordBook({
        "uk-property-travel-expenses": account("Travel", "expenses.travelCosts"),
        "uk-property-expenses-as-one-total": account("All costs", "expenses.consolidatedExpenses"),
      });
      const lines = [total, financeCost, purchase(3, "2025-05-09", code, 5)];
      expect(() => deriveUkPropertyPeriod(withTravel, lines, period)).toThrow(/one total of expenses/);
      expect(() =>
        deriveUkPropertyPeriod(withTravel, [lines[0], lines[2]], { ...period, residentialFinancialCostsCarriedForward: 1 }),
      ).toThrow(/one total of expenses/);
    });
  });

  test("the finance costs brought forward come from the caller, and are left out when none are given", () => {
    const period = { periodStartDate: "2025-07-10", periodEndDate: "2025-07-12" };
    const without = deriveUkPropertyPeriod(landlordBook(), LINES, period);
    expect(without.omitted).toContain("expenses.residentialFinancialCostsCarriedForward");
    const given = deriveUkPropertyPeriod(landlordBook(), LINES, { ...period, residentialFinancialCostsCarriedForward: 120.456 });
    expect(given.expenses).toEqual({ repairsAndMaintenance: 33, residentialFinancialCostsCarriedForward: 120.46 });
    expect(given.omitted).not.toContain("expenses.residentialFinancialCostsCarriedForward");
    expect(given.lines).toEqual(without.lines);
    for (const wrong of [-1, "120", NaN, null]) {
      expect(() => deriveUkPropertyPeriod(landlordBook(), LINES, { ...period, residentialFinancialCostsCarriedForward: wrong })).toThrow(
        /an amount of nil or more/,
      );
    }
    const tagged = landlordBook({
      "uk-property-expenses-as-one-total": account("Brought forward", "expenses.residentialFinancialCostsCarriedForward"),
    });
    expect(() => deriveUkPropertyPeriod(tagged, LINES, period)).toThrow(/not a UK property field/);
  });

  describe("the £90,000 limit on one total of expenses", () => {
    const book = landlordBook({
      "uk-property-expenses-as-one-total": account("All costs", "expenses.consolidatedExpenses"),
    });
    book.accounts.sales["uk-property-tax-taken-off-rent"] = account("Tax taken off", "income.taxDeducted");
    const period = { periodStartDate: "2025-04-06", periodEndDate: "2025-07-05" };
    const total = purchase(1, "2025-05-07", "uk-property-expenses-as-one-total", 400);

    test("offers the total a penny under the limit, on the income of the whole tax year", () => {
      const lines = [
        sale(1, "2025-05-06", "uk-property-total-rent", 40000),
        sale(2, "2026-04-05", "uk-property-total-rent", 49999.99),
        total,
      ];
      const answer = deriveUkPropertyPeriod(book, lines, period);
      expect(answer.oneTotal).toEqual({ offered: true, incomeForYear: 89999.99, incomeLimit: 90000 });
      expect(answer.warnings).toEqual([]);
    });

    test("does not offer it at the limit, and warns when a line sits on it", () => {
      const lines = [sale(1, "2025-05-06", "uk-property-total-rent", 40000), sale(2, "2025-12-05", "uk-property-rent-a-room", 50000)];
      const without = deriveUkPropertyPeriod(book, lines, period);
      expect(without.oneTotal).toEqual({ offered: false, incomeForYear: 90000, incomeLimit: 90000 });
      expect(without.warnings).toEqual([]);
      const { warnings, expenses } = deriveUkPropertyPeriod(book, [...lines, total], period);
      expect(warnings).toEqual([
        "UK property income for 2025-26 is £90,000.00, and one total of expenses is for income under £90,000.00; " +
          "post each expense to its own account",
      ]);
      expect(expenses).toEqual({ consolidatedExpenses: 400 });
    });

    test("counts no tax taken off the rent, no annual adjustment and no income of another tax year", () => {
      const lines = [
        sale(1, "2025-05-06", "uk-property-total-rent", 1000),
        sale(2, "2025-05-06", "uk-property-tax-taken-off-rent", 90000),
        sale(3, "2025-05-06", "uk-property-private-use-adjustment", 90000),
        sale(4, "2025-04-05", "uk-property-total-rent", 90000),
        sale(5, "2026-04-06", "uk-property-total-rent", 90000),
        total,
      ];
      expect(deriveUkPropertyPeriod(book, lines, period).oneTotal).toMatchObject({ offered: true, incomeForYear: 1000 });
    });
  });

  describe("a jointly let property whose expenses go with the fourth update", () => {
    const flat = { propertyRef: "flat", name: "Flat 2", location: "uk", jointlyLet: true, expensesAtYearEnd: true, share: 0.5 };
    const house = { propertyRef: "house", name: "House", location: "uk", jointlyLet: true };
    const on = (propertyRef) => ({ "diya-gl:propertyRef": propertyRef });
    const book = { ...landlordBook(), "diya-gl:properties": [flat, house] };
    const lines = [
      sale(1, "2025-05-06", "uk-property-total-rent", 900, on("flat")),
      purchase(1, "2025-04-03", "uk-property-repairs-and-maintenance", 7, on("flat")),
      purchase(2, "2025-04-06", "uk-property-repairs-and-maintenance", 100, on("flat")),
      purchase(3, "2025-05-07", "uk-property-residential-finance-costs", 40.5, on("flat")),
      purchase(4, "2025-05-07", "uk-property-repairs-and-maintenance", 30, on("house")),
      purchase(5, "2025-05-08", "uk-property-repairs-and-maintenance", 20),
      purchase(6, "2026-02-01", "uk-property-repairs-and-maintenance", 5, on("flat")),
    ];
    const derive = (periodStartDate, periodEndDate) => deriveUkPropertyPeriod(book, lines, { periodStartDate, periodEndDate });

    test.each(["2025-07-05", "2025-10-05", "2026-01-05", "2025-06-30", "2026-04-04"])(
      "the period from 6 April to %s keeps them back and takes the income and every other expense",
      (periodEndDate) => {
        const answer = derive("2025-04-06", periodEndDate);
        expect(answer.income).toEqual({ periodAmount: 900 });
        expect(answer.expenses).toEqual({ repairsAndMaintenance: 50 });
        expect(answer.heldToYearEnd.map((line) => line.entryNumber).slice(0, 2)).toEqual(["P-2", "P-3"]);
        expect(answer.lines.map((line) => line.entryNumber)).toEqual(["S-1", "P-4", "P-5"]);
      },
    );

    test("a warning names the property and the amount that waits", () => {
      expect(derive("2025-04-06", "2025-07-05").warnings).toEqual(["£140.50 of expenses on Flat 2 waits for the year's fourth update"]);
      expect(derive("2025-07-06", "2025-10-05").warnings).toEqual(["no posting on a UK property account falls in the period"]);
    });

    test("the fourth update takes them, whether it runs from 6 April or carries its own quarter", () => {
      const cumulative = derive("2025-04-06", "2026-04-05");
      expect(cumulative.expenses).toEqual({ repairsAndMaintenance: 155, residentialFinancialCost: 40.5 });
      expect(cumulative.heldToYearEnd).toEqual([]);
      expect(cumulative.warnings).toEqual([]);
      const quarter = derive("2026-01-06", "2026-04-05");
      expect(quarter.income).toEqual({});
      expect(quarter.expenses).toEqual({ repairsAndMaintenance: 105, residentialFinancialCost: 40.5 });
    });

    test("the calendar year's fourth update runs from 1 April to 31 March", () => {
      expect(derive("2025-04-01", "2026-03-31").expenses).toEqual({ repairsAndMaintenance: 162, residentialFinancialCost: 40.5 });
      expect(derive("2026-01-01", "2026-03-31").expenses).toEqual({ repairsAndMaintenance: 112, residentialFinancialCost: 40.5 });
    });
  });

  test.each([
    ["sales", "sales-product-a"],
    ["purchases", "wages-and-salaries"],
    ["sales", "foreign-property-rents-and-other-receipts"],
  ])("a property field on the %s account %s, which is no UK property account, is refused", (table, code) => {
    const book = landlordBook();
    book.accounts[table][code] = account("Rent", table === "sales" ? "income.periodAmount" : "expenses.other");
    expect(() => deriveUkPropertyPeriod(book, LINES, { periodStartDate: "2025-04-06", periodEndDate: "2025-07-05" })).toThrow(
      new RegExp(`account ${code} .* not a UK property account`),
    );
    expect(() => deriveUkPropertyAnnual(book, LINES, { taxYear: "2025-26" })).toThrow(/not a UK property account/);
  });

  test("the refusals name what is wrong", () => {
    const period = { periodStartDate: "2025-04-06", periodEndDate: "2025-07-05" };
    expect(() => deriveUkPropertyPeriod(undefined, LINES, period)).toThrow(/requires a book and its lines/);
    expect(() => deriveUkPropertyPeriod(landlordBook(), LINES, { periodStartDate: "2025-04-06" })).toThrow(/YYYY-MM-DD/);
    expect(() => deriveUkPropertyPeriod(landlordBook(), LINES, { periodStartDate: "2025-08-01", periodEndDate: "2025-07-05" })).toThrow(
      /after it ends/,
    );
    const ltd = landlordBook();
    ltd.entityInformation["diya-gl:product"] = "Company";
    expect(() => deriveUkPropertyPeriod(ltd, LINES, period)).toThrow(/ltd/);
    const wrong = landlordBook({ "uk-property-expenses-as-one-total": account("Typo", "expenses.rentt") });
    expect(() => deriveUkPropertyPeriod(wrong, LINES, period)).toThrow(/not a UK property field/);
  });
});

describe("deriveUkPropertyAnnual", () => {
  test("the year's adjustments and allowances sum the named accounts", () => {
    const answer = deriveUkPropertyAnnual(landlordBook(), LINES, { taxYear: "2025-26" });
    expect(answer.taxYear).toBe("2025-26");
    expect(answer.adjustments).toEqual({ privateUseAdjustment: 120 });
    expect(answer.allowances).toEqual({ costOfReplacingDomesticItems: 640, annualInvestmentAllowance: 1800 });
  });

  test("each annual account of the property chart feeds its own field", () => {
    const book = { ...landlordBook(), accounts: PROPERTY_CHARTS.uk };
    const lines = [
      sale(1, "2025-05-30", "uk-property-private-use-adjustment", 1),
      sale(2, "2025-05-30", "uk-property-balancing-charge", 2),
      purchase(1, "2025-05-30", "uk-property-replacing-domestic-items", 3),
      purchase(2, "2025-05-30", "uk-property-plant-and-machinery", 4),
      purchase(3, "2025-05-30", "uk-property-zero-emission-cars", 5),
      sale(3, "2025-05-30", "uk-property-total-rent", 6),
      purchase(4, "2025-05-30", "uk-property-repairs-and-maintenance", 7),
    ];
    const answer = deriveUkPropertyAnnual(book, lines, { taxYear: "2025-26" });
    expect(answer.adjustments).toEqual({ privateUseAdjustment: 1, balancingCharge: 2 });
    expect(answer.allowances).toEqual({ costOfReplacingDomesticItems: 3, annualInvestmentAllowance: 4, zeroEmissionsCarAllowance: 5 });
  });

  test.each(["proposed", "cancelled", "provisional"])("a %s line is left out", (postingStatus) => {
    const lines = [
      purchase(1, "2025-05-12", "uk-property-plant-and-machinery", 1000),
      purchase(2, "2025-05-13", "uk-property-plant-and-machinery", 400, { postingStatus }),
    ];
    const answer = deriveUkPropertyAnnual(landlordBook(), lines, { taxYear: "2025-26" });
    expect(answer.allowances).toEqual({ annualInvestmentAllowance: 1000 });
    expect(answer.lines).toHaveLength(1);
  });

  test("a field is rounded once, on its total, after the VAT is taken out", () => {
    const lines = [1, 2, 3].map((n) => purchase(n, "2025-05-12", "uk-property-replacing-domestic-items", 0.1, { taxRate: 0.2 }));
    expect(deriveUkPropertyAnnual(landlordBook(), lines, { taxYear: "2025-26" }).allowances).toEqual({
      costOfReplacingDomesticItems: 0.25,
    });
  });

  test("the year defaults to the one the book's period end falls in", () => {
    expect(deriveUkPropertyAnnual(landlordBook(), LINES).taxYear).toBe("2025-26");
  });

  test("a posting in another tax year is left out", () => {
    const lines = [
      ...LINES,
      purchase(20, "2026-04-06", "uk-property-plant-and-machinery", 5000),
      purchase(21, "2025-04-05", "uk-property-plant-and-machinery", 4000),
    ];
    expect(deriveUkPropertyAnnual(landlordBook(), lines, { taxYear: "2025-26" }).allowances.annualInvestmentAllowance).toBe(1800);
    expect(deriveUkPropertyAnnual(landlordBook(), lines, { taxYear: "2026-27" }).allowances).toEqual({ annualInvestmentAllowance: 5000 });
  });

  test("the fields it cannot source are omitted and the elections are left to the page", () => {
    const answer = deriveUkPropertyAnnual(landlordBook(), LINES, { taxYear: "2025-26" });
    expect(answer.omitted).toContain("adjustments.balancingCharge");
    expect(answer.omitted).toContain("allowances.zeroEmissionsCarAllowance");
    expect(answer.omitted).not.toContain("allowances.annualInvestmentAllowance");
    expect(answer.leftToPage.map((entry) => entry.field)).toEqual([
      "allowances.propertyIncomeAllowance",
      "adjustments.nonResidentLandlord",
      "adjustments.rentARoom.jointlyLet",
    ]);
  });

  test("the refusals name what is wrong", () => {
    expect(() => deriveUkPropertyAnnual(landlordBook(), LINES, { taxYear: "2025/26" })).toThrow(/look like 2025-26/);
    expect(() => deriveUkPropertyAnnual(landlordBook(), LINES, { taxYear: "2025-27" })).toThrow(/consecutive years/);
    const noDates = landlordBook();
    delete noDates.documentInfo;
    expect(() => deriveUkPropertyAnnual(noDates, LINES)).toThrow(/taxYear is required/);
  });
});
