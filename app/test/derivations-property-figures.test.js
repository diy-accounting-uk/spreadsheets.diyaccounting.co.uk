// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// derivations-property-figures.test.js — property figures worked out by hand
// from small books, in the UK and abroad, and the figures of a trade that
// shares its book with property: each example book gives the same accounts,
// Income Tax update and check outcomes with property lines as without, and a
// book rolled forward keeps its register and none of the old year's figures.

import { readFileSync } from "fs";
import { parse as parseTOML } from "smol-toml";
import { expect, it } from "vitest";

import { runBookChecks } from "../lib/book-checks.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { diyaGlToScenario, loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { rollForward } from "../lib/diya-gl-roll-forward.js";
import { validateBook } from "../lib/diya-gl-schema.js";
import { deriveForeignPropertyAnnual, deriveForeignPropertyPeriod } from "../lib/derivations/foreign-property.js";
import { deriveItsaAnnualSubmission, deriveItsaQuarterlyUpdate } from "../lib/derivations/itsa.js";
import { deriveUkPropertyAnnual, deriveUkPropertyPeriod } from "../lib/derivations/uk-property.js";
import { deriveVatReturn } from "../lib/derivations/vat-return.js";
import { loadTaxDataForBook, productOf } from "../lib/product-workbook.js";
import { PROPERTY_CHARTS } from "../lib/property-accounts.js";
import { bookFor, CHALET, FRANCE, LEEDS, purchase, sale, SPAIN } from "./support/property-books.js";

const period = (periodStartDate, periodEndDate, extra = {}) => ({ periodStartDate, periodEndDate, ...extra });
const Q1 = period("2025-04-06", "2025-07-05");
const rent = (entry) => entry.income?.rentIncome?.rentAmount;

it("each UK account feeds its own field, in the period or in the year", () => {
  const sales = [
    "uk-property-total-rent",
    "uk-property-premiums-for-the-grant-of-a-lease",
    "uk-property-reverse-premiums-and-inducements",
    "uk-property-other-income",
    "uk-property-tax-taken-off-rent",
    "uk-property-rent-a-room",
    "uk-property-private-use-adjustment",
    "uk-property-balancing-charge",
  ].map((account, i) => sale("2025-05-01", account, i + 1));
  const costs = [
    "uk-property-rent-rates-insurance-and-ground-rents",
    "uk-property-repairs-and-maintenance",
    "uk-property-non-residential-finance-costs",
    "uk-property-residential-finance-costs",
    "uk-property-legal-management-and-other-professional-fees",
    "uk-property-costs-of-services",
    "uk-property-travel-expenses",
    "uk-property-other-allowable-expenses",
    "uk-property-replacing-domestic-items",
    "uk-property-plant-and-machinery",
    "uk-property-zero-emission-cars",
  ].map((account, i) => purchase("2025-05-01", account, i + 11));
  const { income, expenses } = deriveUkPropertyPeriod(bookFor(2025), [...sales, ...costs], Q1);
  expect(income).toEqual({
    periodAmount: 1,
    premiumsOfLeaseGrant: 2,
    reversePremiums: 3,
    otherIncome: 4,
    taxDeducted: 5,
    rentARoom: { rentsReceived: 6 },
  });
  expect(expenses).toEqual({
    premisesRunningCosts: 11,
    repairsAndMaintenance: 12,
    financialCosts: 13,
    residentialFinancialCost: 14,
    professionalFees: 15,
    costOfServices: 16,
    travelCosts: 17,
    other: 18,
  });
  const annual = deriveUkPropertyAnnual(bookFor(2025), [...sales, ...costs]);
  expect(annual.adjustments).toEqual({ privateUseAdjustment: 7, balancingCharge: 8 });
  expect(annual.allowances).toEqual({ costOfReplacingDomesticItems: 19, annualInvestmentAllowance: 20, zeroEmissionsCarAllowance: 21 });
});

for (const [income, offered] of [
  [89999.99, true],
  [90000, false],
]) {
  it(`one total at £${income}, beside both residential finance costs`, () => {
    const uk = deriveUkPropertyPeriod(
      bookFor(2025),
      [
        sale("2025-05-01", "uk-property-total-rent", income),
        purchase("2025-05-02", "uk-property-expenses-as-one-total", 400),
        purchase("2025-05-02", "uk-property-residential-finance-costs", 80),
      ],
      { ...Q1, residentialFinancialCostsCarriedForward: 55 },
    );
    expect(uk.expenses).toEqual({
      consolidatedExpenses: 400,
      residentialFinancialCost: 80,
      residentialFinancialCostsCarriedForward: 55,
    });
    const abroad = deriveForeignPropertyPeriod(
      bookFor(2025),
      [
        sale("2025-05-01", "foreign-property-rents-and-other-receipts", income, "gite"),
        purchase("2025-05-02", "foreign-property-expenses-as-one-total", 400, "gite"),
        purchase("2025-05-02", "foreign-property-residential-finance-costs", 80, "gite"),
      ],
      { ...Q1, residentialFinancialCostsBroughtForward: { FRA: 55 } },
    );
    expect(abroad.entries[0].expenses).toEqual({
      consolidatedExpenses: 400,
      residentialFinancialCost: 80,
      broughtFwdResidentialFinancialCost: 55,
    });
    expect(uk.oneTotal).toEqual({ offered, incomeForYear: income, incomeLimit: 90000 });
    expect(uk.warnings).toHaveLength(offered ? 0 : 1);
    expect(abroad.oneTotal).toEqual({ offered: true, incomeForYear: income, incomeLimit: null });
    expect(abroad.warnings).toEqual([]);
  });
}

it("by country for 2025-26: two properties in one country are one entry", () => {
  const lines = [
    sale("2025-05-01", "foreign-property-rents-and-other-receipts", 100, "gite"),
    sale("2025-05-01", "foreign-property-rents-and-other-receipts", 10, "chalet"),
    sale("2025-05-01", "foreign-property-rents-and-other-receipts", 1, "flat"),
  ];
  const { entryKey, entries } = deriveForeignPropertyPeriod(bookFor(2025), lines, Q1);
  expect(entryKey).toEqual("countryCode");
  expect(entries.map((entry) => [entry.countryCode, rent(entry)])).toEqual([
    ["FRA", 110],
    ["ESP", 1],
  ]);
});

it("a property moved to another country takes its whole running total there", () => {
  const book = bookFor(2025, { properties: [{ ...FRANCE, countryCode: "ESP" }, CHALET, SPAIN] });
  const lines = [
    sale("2025-05-01", "foreign-property-rents-and-other-receipts", 100, "gite"),
    sale("2025-05-01", "foreign-property-rents-and-other-receipts", 1, "flat"),
  ];
  expect(deriveForeignPropertyPeriod(book, lines, Q1).entries.map((entry) => [entry.countryCode, rent(entry)])).toEqual([["ESP", 101]]);
});

it("by property from 2026-27, in the period and in the year, and a property with no HMRC ID is refused", () => {
  const lines = [
    sale("2026-05-01", "foreign-property-rents-and-other-receipts", 100, "gite"),
    sale("2026-05-01", "foreign-property-rents-and-other-receipts", 10, "chalet"),
    purchase("2026-05-02", "foreign-property-replacing-domestic-items", 9, "chalet"),
  ];
  const quarter = period("2026-04-06", "2026-07-05");
  expect(deriveForeignPropertyPeriod(bookFor(2026), lines, quarter).entries.map((entry) => [entry.propertyId, rent(entry)])).toEqual([
    ["ID-GITE", 100],
    ["ID-CHALET", 10],
  ]);
  expect(deriveForeignPropertyAnnual(bookFor(2026), lines).entries).toEqual([
    { propertyId: "ID-CHALET", allowances: { costOfReplacingDomesticItems: 9 } },
  ]);
  const { hmrcPropertyId, ...unknownToHmrc } = CHALET;
  const book = bookFor(2026, { properties: [FRANCE, unknownToHmrc] });
  expect(() => deriveForeignPropertyPeriod(book, lines, quarter)).toThrow(/"chalet" .* has no HMRC property ID/);
});

it("credit notes and negative lines take from their field, to the penny, with the VAT at the line's own rate taken out", () => {
  const costs = (account, ref) => [
    purchase("2025-05-01", account, 120.6, ref, { taxCode: "S", taxRate: 0.2 }),
    purchase("2025-05-01", account, 10.33, ref, { documentType: "credit-note" }),
    purchase("2025-05-01", account, -20.17, ref),
  ];
  const book = bookFor(2025, { vatRegistered: true });
  expect(deriveUkPropertyPeriod(book, costs("uk-property-repairs-and-maintenance"), Q1).expenses.repairsAndMaintenance).toEqual(70);
  expect(
    deriveForeignPropertyPeriod(book, costs("foreign-property-repairs-and-maintenance", "gite"), Q1).entries[0].expenses
      .repairsAndMaintenance,
  ).toEqual(70);
});

for (const example of [
  "brickwork-pro/se-vat",
  "brickwork-pro/se-nonvat",
  "brickwork-pro/bst-nonvat",
  "precision-code-ltd/advanced",
  "basic-taxi-driver",
]) {
  it(`${example}: no figure of the trade, its tax or its VAT changes when the book also holds property`, async () => {
    const { book, lines } = loadDiyaGlData(new URL(`../../examples/${example}`, import.meta.url).pathname);
    const product = productOf(book);
    const landlord = structuredClone(book);
    for (const chart of Object.values(PROPERTY_CHARTS)) {
      for (const table of ["sales", "purchases"]) Object.assign(landlord.accounts[table], structuredClone(chart[table]));
    }
    landlord["diya-gl:properties"] = [FRANCE, LEEDS];
    const year = new Date(book.documentInfo.periodCoveredStart).getUTCFullYear();
    const property = [
      sale(`${year}-06-01`, "uk-property-total-rent", 50000, null, { taxCode: "E" }),
      purchase(`${year}-06-02`, "uk-property-plant-and-machinery", 3000, null, { taxCode: "E" }),
      sale(`${year}-06-03`, "foreign-property-rents-and-other-receipts", 900, "gite"),
      purchase(`${year}-06-04`, "foreign-property-repairs-and-maintenance", 80, "gite"),
    ];
    const taxData = await loadTaxDataForBook(book);
    const figures = (of, its) => calculateFromDiyaGl(of, its, product, taxData, diyaGlToScenario(of, its, product));
    const mixed = [...lines, ...property];
    expect(figures(landlord, mixed)).toEqual(figures(book, lines));
    expect(await deriveItsaQuarterlyUpdate(landlord, mixed)).toEqual(await deriveItsaQuarterlyUpdate(book, lines));
    expect(await deriveItsaAnnualSubmission(landlord, mixed)).toEqual(await deriveItsaAnnualSubmission(book, lines));
    const outcomes = (its) =>
      runBookChecks({ book: landlord, lines: its, taxData, results: figures(landlord, its) }).results.map(({ id, result, actual }) => ({
        id,
        result,
        actual,
      }));
    expect(outcomes(mixed)).toEqual(outcomes(lines));
  });
}

it("the VAT boxes are the trade's and the property's added together", async () => {
  const book = bookFor(2025, { vatRegistered: true });
  const standard = { taxCode: "S", taxRate: 0.2 };
  const trade = [
    sale("2025-05-10", "sales-product-a", 1200, null, standard),
    purchase("2025-05-12", "wages-and-salaries", 240, null, standard),
  ];
  const property = [
    sale("2025-06-01", "uk-property-total-rent", 120, null, standard),
    sale("2025-06-01", "uk-property-total-rent", 900, null, { taxCode: "E" }),
    purchase("2025-06-01", "uk-property-repairs-and-maintenance", 60, null, standard),
    sale("2025-06-01", "foreign-property-rents-and-other-receipts", 70, "gite"),
    purchase("2025-06-01", "foreign-property-repairs-and-maintenance", 30, "gite"),
  ];
  const { boxes } = await deriveVatReturn(book, [...trade, ...property], { periodEnd: "2025-07-31" });
  expect(boxes).toEqual({ box1: 220, box2: 0, box3: 220, box4: 50, box5: 170, box6: 2070, box7: 250, box8: 0, box9: 0 });
});

it("the VAT threshold check counts taxable rent and leaves out exempt rent", () => {
  const taxData = { vat: { registration_threshold: 90000, standard_rate: 0.2 } };
  const check = (rents) =>
    runBookChecks({
      book: bookFor(2025),
      lines: [sale("2025-05-01", "sales-product-a", 60000, null, { taxCode: "NA" }), ...rents],
      taxData,
    }).results.find(({ id }) => id === "book-vat-threshold");
  const exempt = check([sale("2025-05-01", "uk-property-total-rent", 95000, null, { taxCode: "E" })]);
  expect([exempt.result, exempt.actual]).toEqual(["pass", 60000]);
  const holidayLet = check([sale("2025-05-01", "uk-property-total-rent", 30000, null, { taxCode: "S" })]);
  expect([holidayLet.result, holidayLet.actual]).toEqual(["warn", 90000]);
});

for (const product of ["se", "bst", "taxi"]) {
  it(`a ${product} book rolled forward keeps its property accounts and register, and no figure of the old year`, async () => {
    const rates = parseTOML(readFileSync(new URL("../data/se-2026-2027.toml", import.meta.url), "utf8"));
    const book = bookFor(2025, { product, properties: [{ ...FRANCE, jointlyLet: true, expensesAtYearEnd: true, share: 0.5 }, LEEDS] });
    const lines = [
      sale("2025-06-01", product === "taxi" ? "fares" : "sales-product-a", 1000),
      sale("2026-04-05", "uk-property-total-rent", 500),
      purchase("2025-06-02", "uk-property-plant-and-machinery", 900),
      sale("2026-04-05", "foreign-property-rents-and-other-receipts", 70, "gite"),
      purchase("2026-04-05", "foreign-property-repairs-and-maintenance", 30, "gite"),
    ];
    const next = await rollForward(book, lines, rates);
    expect(validateBook(next.book).valid).toEqual(true);
    expect(next.book["diya-gl:properties"]).toEqual(book["diya-gl:properties"]);
    expect(next.book.accounts).toEqual(book.accounts);
    expect(next.book.fixedAssets).toEqual(undefined);
    const quarter = period("2026-04-06", "2026-07-05");
    expect(deriveUkPropertyPeriod(next.book, next.lines, quarter).income).toEqual({});
    expect(deriveForeignPropertyPeriod(next.book, next.lines, quarter).entries).toEqual([]);
    expect(deriveUkPropertyAnnual(next.book, next.lines).taxYear).toEqual("2026-27");
  });
}
