// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-new-book.js — an empty book for a new business: the product's
// starting chart of accounts, the twelve months to the year end, and that
// year's tax tables. The books pages' New book form and the MCP server's
// new_book tool both build from the charts here.

import { accountOfLongCode } from "./account-codes.js";
import { SCHEMA_PRODUCT_NAMES, taxTablesForProduct } from "./xlsx-exporter.js";
import { bookAsV5 } from "./diya-gl-v5.js";
import { PROPERTY_CHARTS } from "./property-accounts.js";

const bst = (longCode) => accountOfLongCode("bst", longCode);
const taxi = (longCode) => accountOfLongCode("taxi", longCode);
const se = (longCode) => accountOfLongCode("se", longCode);
const ltd = (longCode) => accountOfLongCode("ltd", longCode);

// One chart per product. Each gives every profit and loss row the sales and
// purchase journals feed an account to post to, worded as the statement's own
// captions or the example books word them, plus the bank books the package
// carries. Ltd's business entertainment names its Purchases column, AJ,
// because it is the one purchase account the profit and loss row it lands on
// (advertising) does not tell apart, and the corporation tax computation adds
// it back.
export const NEW_BOOK_CHARTS = {
  bst: {
    sales: {
      [bst("sales-product-a")]: { accountMainDescription: "Sales" },
    },
    purchases: {
      [bst("stock-and-materials")]: { accountMainDescription: "Cost of sales" },
      [bst("direct-costs")]: { accountMainDescription: "Direct costs" },
      [bst("employee-costs")]: { accountMainDescription: "Employee costs" },
      [bst("premises-costs")]: { accountMainDescription: "Premises costs" },
      [bst("repairs-and-maintenance")]: { accountMainDescription: "Repairs and maintenance" },
      [bst("general-admin")]: { accountMainDescription: "General admin" },
      [bst("motor-expenses")]: { accountMainDescription: "Motor expenses" },
      [bst("travel-and-hotels")]: { accountMainDescription: "Travel and subsistence" },
      [bst("advertising")]: { accountMainDescription: "Advertising" },
      [bst("legal-and-professional")]: { accountMainDescription: "Legal and professional fees" },
      [bst("interest-payable")]: { accountMainDescription: "Interest and finance charges" },
      [bst("bad-debts-expense")]: { accountMainDescription: "Bad debts written off" },
      [bst("other-expenses")]: { accountMainDescription: "Other expenses" },
      [bst("fixed-asset-purchases")]: { accountMainDescription: "Fixed asset purchases" },
    },
  },
  taxi: {
    sales: {
      [taxi("fares")]: { accountMainDescription: "Fares income" },
      [taxi("other-business-income")]: { accountMainDescription: "Other business income" },
    },
    purchases: {
      [taxi("fuel")]: { accountMainDescription: "Fuel" },
      [taxi("car-hire")]: { accountMainDescription: "Car hire" },
      [taxi("repairs-and-maintenance")]: { accountMainDescription: "Repairs and maintenance" },
      [taxi("road-tax-and-insurance")]: { accountMainDescription: "Road tax and insurance" },
      [taxi("employee-costs")]: { accountMainDescription: "Employee costs" },
      [taxi("premises-costs")]: { accountMainDescription: "Premises costs" },
      [taxi("general-admin")]: { accountMainDescription: "General admin" },
      [taxi("advertising")]: { accountMainDescription: "Advertising" },
      [taxi("legal-and-professional")]: { accountMainDescription: "Legal and professional" },
      [taxi("interest-payable")]: { accountMainDescription: "Interest" },
      [taxi("bank-charges")]: { accountMainDescription: "Bank charges" },
      [taxi("other-expenses")]: { accountMainDescription: "Other expenses" },
      [taxi("fixed-asset-purchases")]: { accountMainDescription: "Fixed assets" },
    },
  },
  se: {
    sales: {
      [se("sales-product-a")]: { accountMainDescription: "Sales Product A" },
      [se("sales-product-b")]: { accountMainDescription: "Sales Product B" },
      [se("sales-product-c")]: { accountMainDescription: "Sales Product C" },
      [se("other-income")]: { accountMainDescription: "Other Income" },
      [se("investment-grants-received")]: { accountMainDescription: "Investment Grants received" },
      [se("bad-debts-written-off")]: { accountMainDescription: "Bad Debts written off" },
    },
    purchases: {
      [se("stock-and-materials")]: { accountMainDescription: "Purchases after stock adjustment" },
      [se("subcontractors")]: { accountMainDescription: "Sub contractors" },
      [se("other-direct-costs")]: { accountMainDescription: "Other Direct Cost of Sales" },
      [se("wages-and-salaries")]: { accountMainDescription: "Wages and Salaries" },
      [se("premises-costs")]: { accountMainDescription: "Premises Rent Rates Power" },
      [se("repairs-and-maintenance")]: { accountMainDescription: "Repairs & Maintenance" },
      [se("general-admin")]: { accountMainDescription: "General Administrative Expenses" },
      [se("motor-expenses")]: { accountMainDescription: "Motor Expenses" },
      [se("travel-and-hotels")]: { accountMainDescription: "Travel Hotel & Subsistence" },
      [se("advertising")]: { accountMainDescription: "Advertising & Promotion" },
      [se("legal-and-professional")]: { accountMainDescription: "Legal & Professional Fees" },
      [se("other-expenses")]: { accountMainDescription: "Other Expenses" },
      [se("fixed-asset-purchases")]: { accountMainDescription: "Fixed asset purchases" },
    },
    bank: {
      [se("current-account")]: { accountMainDescription: "Current account", accountType: "bank" },
      [se("cash-account")]: { accountMainDescription: "Cash account", accountType: "bank" },
    },
  },
  ltd: {
    sales: {
      [ltd("sales-product-a")]: { accountMainDescription: "Sales Product A" },
      [ltd("sales-product-b")]: { accountMainDescription: "Sales Product B" },
      [ltd("sales-product-c")]: { accountMainDescription: "Sales Product C" },
      [ltd("other-income")]: { accountMainDescription: "Other Direct Income" },
      [ltd("investment-grants-received")]: { accountMainDescription: "Grants Received" },
      [ltd("bad-debts-written-off")]: { accountMainDescription: "Bad Debts written off" },
    },
    purchases: {
      [ltd("stock-and-materials")]: { accountMainDescription: "Materials / Stock" },
      [ltd("subcontractors")]: { accountMainDescription: "Sub-Contractors" },
      [ltd("other-direct-costs")]: { accountMainDescription: "Other Direct Costs" },
      [ltd("directors-wages")]: { accountMainDescription: "Directors Wages" },
      [ltd("casual-wages")]: { accountMainDescription: "Employee Wages" },
      [ltd("rent-and-rates")]: { accountMainDescription: "Premises" },
      [ltd("light-and-heat")]: { accountMainDescription: "Light, Heat, Power" },
      [ltd("distribution-and-transport")]: { accountMainDescription: "Distribution" },
      [ltd("equipment-hire")]: { accountMainDescription: "Equipment Hire" },
      [ltd("repairs-and-maintenance")]: { accountMainDescription: "Repairs & Maintenance" },
      [ltd("consumable-materials")]: { accountMainDescription: "Consumables" },
      [ltd("advertising")]: { accountMainDescription: "Advertising" },
      [ltd("telephone-postage-and-stationery")]: { accountMainDescription: "General Admin (Telephone, Postage & Stationery)" },
      [ltd("business-entertainment")]: { "accountMainDescription": "Business entertainment", "diya-gl:column": "AJ" },
      [ltd("travel-and-hotels")]: { accountMainDescription: "Travel & Hotel" },
      [ltd("motor-expenses")]: { accountMainDescription: "Motor Vehicle" },
      [ltd("insurance")]: { accountMainDescription: "Insurance" },
      [ltd("leasing-charges")]: { accountMainDescription: "Leasing" },
      [ltd("legal-and-professional")]: { accountMainDescription: "Legal & Professional" },
      [ltd("charitable-donations")]: { accountMainDescription: "Charitable Donations" },
      [ltd("goodwill-written-off")]: { accountMainDescription: "Goodwill written off" },
      [ltd("fixed-asset-purchases")]: { accountMainDescription: "Fixed asset purchases" },
    },
    bank: {
      [ltd("current-account")]: { accountMainDescription: "Current account", accountType: "bank" },
      [ltd("savings-account")]: { accountMainDescription: "Savings account", accountType: "bank" },
      [ltd("cash-account")]: { accountMainDescription: "Cash account", accountType: "bank" },
      [ltd("credit-card-account")]: { accountMainDescription: "Credit card account", accountType: "bank" },
    },
  },
};

// The products whose package carries a VAT return: a Basic Sole Trader or a
// Taxi Driver book has no VAT cells to register against.
const VAT_PRODUCTS = new Set(["se", "ltd"]);
const NON_VAT_PRODUCT_NAMES = { bst: "Basic Sole Trader", taxi: "Taxi Driver" };

// A Company keeps accruals accounts; the sole trader products start on the
// cash basis the books pages start them on.
const CASH_BASIS_PRODUCTS = new Set(["bst", "taxi", "se"]);
const BUSINESS_STRUCTURES = new Set(["soleTrader", "partnership", "llp"]);
const PARTNERSHIP_STRUCTURES = new Set(["partnership", "llp"]);

// Rent is an individual's own income, so a Company book has no property accounts.
const PROPERTY_PRODUCTS = new Set(["bst", "taxi", "se"]);

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The twelve months to a year end: from the day after the same calendar date
 * a year earlier, to the year end itself. A year that ends with its month
 * starts with one, so a leap day is in the year whose February holds it.
 * @param {string} yearEnd - YYYY-MM-DD
 * @returns {{start: string, end: string}}
 */
export function periodFromYearEnd(yearEnd) {
  if (typeof yearEnd !== "string" || !ISO_DATE.test(yearEnd)) throw new Error(`yearEnd "${yearEnd}" is not a YYYY-MM-DD date`);
  const [year, month, day] = yearEnd.split("-").map(Number);
  const end = new Date(Date.UTC(year, month - 1, day));
  if (end.getUTCMonth() !== month - 1 || end.getUTCDate() !== day) throw new Error(`yearEnd "${yearEnd}" is not a real date`);
  const endsWithItsMonth = new Date(Date.UTC(year, month, 0)).getUTCDate() === day;
  const start = new Date(endsWithItsMonth ? Date.UTC(year - 1, month, 1) : Date.UTC(year - 1, month - 1, day + 1));
  return { start: start.toISOString().slice(0, 10), end: yearEnd };
}

/**
 * The product's starting chart of accounts, as a fresh copy.
 * @param {string} product - bst, taxi, se or ltd
 * @returns {Object}
 */
export function newBookChart(product) {
  const chart = NEW_BOOK_CHARTS[product];
  if (!chart) throw new Error(`Unknown product "${product}"; a new book is one of ${Object.keys(NEW_BOOK_CHARTS).join(", ")}`);
  return structuredClone(chart);
}

function addPropertyAccounts(accounts, { product, property }) {
  const unknown = property.filter((location) => !PROPERTY_CHARTS[location]);
  if (unknown.length > 0) throw new Error(`property is a list of ${Object.keys(PROPERTY_CHARTS).join(", ")}; got "${unknown.join(", ")}"`);
  if (property.length === 0) return;
  if (!PROPERTY_PRODUCTS.has(product)) throw new Error("A Company book takes no property accounts: rent is an individual's own income");
  for (const location of Object.keys(PROPERTY_CHARTS).filter((key) => property.includes(key))) {
    for (const [table, declared] of Object.entries(PROPERTY_CHARTS[location])) Object.assign(accounts[table], structuredClone(declared));
  }
}

/**
 * An empty book: the product's chart, the twelve months to the year end, the
 * business's name and, given that year's rate data, its tax tables.
 * @param {Object} params
 * @param {string} params.product - bst, taxi, se or ltd
 * @param {string} params.businessName
 * @param {string} params.yearEnd - YYYY-MM-DD
 * @param {boolean} [params.vatRegistered] - Self Employed and Company only
 * @param {string} [params.businessStructure] - Self Employed only: soleTrader (the default), partnership or llp
 * @param {string[]} [params.property] - the property accounts the chart adds: "uk", "foreign" or both; a sole trader's book only
 * @param {Object} [rateData] - the parsed app/data/<year>.toml the year end falls in
 * @returns {Object} the book
 */
export function buildNewBook({ product, businessName, yearEnd, vatRegistered = false, businessStructure, property = [] }, rateData) {
  const accounts = newBookChart(product);
  addPropertyAccounts(accounts, { product, property });
  if (typeof businessName !== "string" || businessName.trim() === "") throw new Error("A new book needs a businessName");
  if (vatRegistered && !VAT_PRODUCTS.has(product)) {
    throw new Error(`A ${NON_VAT_PRODUCT_NAMES[product]} book carries no VAT return, so it cannot be VAT registered`);
  }
  if (businessStructure !== undefined && !BUSINESS_STRUCTURES.has(businessStructure)) {
    throw new Error(`businessStructure is one of ${[...BUSINESS_STRUCTURES].join(", ")}, got "${businessStructure}"`);
  }
  if (businessStructure !== undefined && product !== "se") {
    throw new Error(`Only a Self Employed book takes a businessStructure; a ${product} book cannot be a partnership or an LLP`);
  }
  const period = periodFromYearEnd(yearEnd);
  const entityInformation = {
    "organizationIdentifier": businessName.trim(),
    "diya-gl:product": SCHEMA_PRODUCT_NAMES[product],
    "diya-gl:vatRegistered": Boolean(vatRegistered),
  };
  if (businessStructure) entityInformation["diya-gl:businessStructure"] = businessStructure;
  // An LLP's trade is excluded from the cash basis (ITTOIA 2005 s25B).
  if (businessStructure === "llp") entityInformation["diya-gl:basisOfAccounting"] = "accrual";
  else if (CASH_BASIS_PRODUCTS.has(product)) entityInformation["diya-gl:basisOfAccounting"] = "cash";
  const book = {
    documentInfo: {
      entriesType: "journal",
      language: "en",
      periodCoveredStart: period.start,
      periodCoveredEnd: period.end,
      defaultCurrency: "GBP",
      entriesComment: `New book for ${businessName.trim()}`,
    },
    entityInformation,
    accounts,
  };
  if (PARTNERSHIP_STRUCTURES.has(businessStructure)) book.partners = [];
  if (rateData) book.tax = taxTablesForProduct(rateData, product);
  return bookAsV5(book);
}
