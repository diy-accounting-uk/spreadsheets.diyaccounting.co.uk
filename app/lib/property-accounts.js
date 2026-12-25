// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// property-accounts.js — the accounts a landlord's rents and costs post to,
// in a sole trader's book. The codes are a block of their own, outside every
// trade chart's code map, so a property line never reaches the trade's
// profit. Each account names the HMRC field it feeds with a tag:
// diya-gl:ukPropertyField for UK property, diya-gl:foreignPropertyField for
// property abroad. The names are HMRC's own category labels, so a person
// sees the words of the return.

import { accountOfLongCode } from "./account-codes.js";

export const UK_PROPERTY_ACCOUNT_FIELD = "diya-gl:ukPropertyField";
export const FOREIGN_PROPERTY_ACCOUNT_FIELD = "diya-gl:foreignPropertyField";
export const PROPERTIES_FIELD = "diya-gl:properties";
export const PROPERTY_REF_FIELD = "diya-gl:propertyRef";

// The property accounts are the same on every sole trader's chart.
const account = (longCode) => accountOfLongCode("se", longCode);
const abroad = (ukAccount) => account(ukAccount.replace(/^uk-/, "foreign-"));

// Each account as [English name, Welsh name, HMRC field].
const UK = {
  sales: {
    [account("uk-property-total-rent")]: ["Total rent", "Cyfanswm rhent", "income.periodAmount"],
    [account("uk-property-premiums-for-the-grant-of-a-lease")]: [
      "Premiums for the grant of a lease",
      "Premiymau am roi les",
      "income.premiumsOfLeaseGrant",
    ],
    [account("uk-property-reverse-premiums-and-inducements")]: [
      "Reverse premiums and inducements",
      "Premiymau gwrthdro a chymhellion",
      "income.reversePremiums",
    ],
    [account("uk-property-other-income")]: ["Other income from property", "Incwm arall o eiddo", "income.otherIncome"],
    [account("uk-property-tax-taken-off-rent")]: ["Tax taken off rent", "Treth a dynnwyd o rent", "income.taxDeducted"],
    [account("uk-property-rent-a-room")]: [
      "Rent a room: rents received",
      "Rhentu ystafell: rhenti a dderbyniwyd",
      "income.rentARoom.rentsReceived",
    ],
    [account("uk-property-private-use-adjustment")]: [
      "Private use adjustment",
      "Addasiad defnydd preifat",
      "adjustments.privateUseAdjustment",
    ],
    [account("uk-property-balancing-charge")]: ["Balancing charge", "Tâl mantoli", "adjustments.balancingCharge"],
  },
  purchases: {
    [account("uk-property-rent-rates-insurance-and-ground-rents")]: [
      "Rent, rates, insurance and ground rents",
      "Rhent, ardrethi, yswiriant a rhenti tir",
      "expenses.premisesRunningCosts",
    ],
    [account("uk-property-repairs-and-maintenance")]: [
      "Property repairs and maintenance",
      "Atgyweirio a chynnal a chadw eiddo",
      "expenses.repairsAndMaintenance",
    ],
    [account("uk-property-non-residential-finance-costs")]: [
      "Non-residential property finance costs",
      "Costau cyllid eiddo dibreswyl",
      "expenses.financialCosts",
    ],
    [account("uk-property-residential-finance-costs")]: [
      "Residential property finance costs",
      "Costau cyllid eiddo preswyl",
      "expenses.residentialFinancialCost",
    ],
    [account("uk-property-legal-management-and-other-professional-fees")]: [
      "Legal, management and other professional fees",
      "Ffioedd cyfreithiol, rheoli a phroffesiynol eraill",
      "expenses.professionalFees",
    ],
    [account("uk-property-costs-of-services")]: [
      "Costs of services provided, including wages",
      "Costau gwasanaethau a ddarparwyd, gan gynnwys cyflogau",
      "expenses.costOfServices",
    ],
    [account("uk-property-travel-expenses")]: ["Travel expenses", "Costau teithio", "expenses.travelCosts"],
    [account("uk-property-other-allowable-expenses")]: [
      "Other allowable property expenses",
      "Treuliau eiddo caniataol eraill",
      "expenses.other",
    ],
    [account("uk-property-expenses-as-one-total")]: [
      "Property expenses (one total, under £90,000)",
      "Treuliau eiddo (un cyfanswm, o dan £90,000)",
      "expenses.consolidatedExpenses",
    ],
    [account("uk-property-replacing-domestic-items")]: [
      "Replacing domestic items",
      "Amnewid eitemau domestig",
      "allowances.costOfReplacingDomesticItems",
    ],
    [account("uk-property-plant-and-machinery")]: [
      "Property plant and machinery",
      "Offer a pheiriannau eiddo",
      "allowances.annualInvestmentAllowance",
    ],
    [account("uk-property-zero-emission-cars")]: [
      "Zero-emission cars for the property business",
      "Ceir di-allyriadau ar gyfer y busnes eiddo",
      "allowances.zeroEmissionsCarAllowance",
    ],
  },
};

const FOREIGN = {
  sales: {
    [account("foreign-property-rents-and-other-receipts")]: [
      "Foreign rents and other receipts",
      "Rhenti tramor a derbyniadau eraill",
      "income.rentIncome.rentAmount",
    ],
    [account("foreign-property-premiums-for-the-grant-of-a-lease")]: [
      "Foreign premiums for the grant of a lease",
      "Premiymau tramor am roi les",
      "income.premiumsOfLeaseGrant",
    ],
    [account("foreign-property-other-income")]: [
      "Other foreign property income",
      "Incwm arall o eiddo tramor",
      "income.otherPropertyIncome",
    ],
    [account("foreign-property-foreign-tax-taken-off-or-paid")]: [
      "Foreign tax taken off or paid",
      "Treth dramor a dynnwyd neu a dalwyd",
      "income.foreignTaxPaidOrDeducted",
    ],
    [account("foreign-property-uk-tax-taken-off-rent")]: [
      "UK tax taken off foreign rent",
      "Treth y DU a dynnwyd o rent tramor",
      "income.specialWithholdingTaxOrUkTaxPaid",
    ],
  },
  purchases: {
    // Each expense of UK property has its own account for property abroad.
    ...Object.fromEntries(
      Object.entries(UK.purchases)
        .filter(([, [, , field]]) => field.startsWith("expenses."))
        .map(([code, [name, welsh, field]]) => [abroad(code), [`${name}, foreign property`, `${welsh}, eiddo tramor`, field]]),
    ),
    // The income limit on one total is for UK property alone.
    [account("foreign-property-expenses-as-one-total")]: [
      "Property expenses (one total), foreign property",
      "Treuliau eiddo (un cyfanswm), eiddo tramor",
      "expenses.consolidatedExpenses",
    ],
    [account("foreign-property-replacing-domestic-items")]: [
      "Replacing domestic items, foreign property",
      "Amnewid eitemau domestig, eiddo tramor",
      "allowances.costOfReplacingDomesticItems",
    ],
  },
};

function chartOf(block, tag) {
  const table = (accounts) =>
    Object.fromEntries(Object.entries(accounts).map(([code, [name, , field]]) => [code, { accountMainDescription: name, [tag]: field }]));
  return { sales: table(block.sales), purchases: table(block.purchases) };
}

/** Each location's accounts, as the tables of a book's chart of accounts. */
export const PROPERTY_CHARTS = {
  uk: chartOf(UK, UK_PROPERTY_ACCOUNT_FIELD),
  foreign: chartOf(FOREIGN, FOREIGN_PROPERTY_ACCOUNT_FIELD),
};

/** The Welsh name of each property account, by account id. */
export const PROPERTY_ACCOUNT_WELSH_NAMES = Object.fromEntries(
  [UK.sales, UK.purchases, FOREIGN.sales, FOREIGN.purchases].flatMap((accounts) =>
    Object.entries(accounts).map(([code, [, welsh]]) => [code, welsh]),
  ),
);

const TABLE_OF_ACCOUNT = new Map(
  Object.entries(PROPERTY_CHARTS).flatMap(([location, chart]) =>
    Object.entries(chart).flatMap(([table, accounts]) => Object.keys(accounts).map((code) => [code, { location, table }])),
  ),
);

/**
 * Where a property account belongs.
 * @param {string|number} code
 * @returns {{location: "uk"|"foreign", table: "sales"|"purchases"}|undefined} undefined for an account that is not a property account
 */
export function propertyAccount(code) {
  return TABLE_OF_ACCOUNT.get(String(code));
}

// Tax that a tenant or a country took off the rent, and the annual
// adjustments of the Income Tax return: no sale or purchase for VAT.
const ACCOUNTS_WITH_NO_SUPPLY = new Set([
  account("uk-property-tax-taken-off-rent"),
  account("uk-property-private-use-adjustment"),
  account("uk-property-balancing-charge"),
  account("foreign-property-foreign-tax-taken-off-or-paid"),
  account("foreign-property-uk-tax-taken-off-rent"),
]);

/**
 * Whether a line is a sale or purchase of the property business, which VAT
 * counts by the line's tax code.
 * @param {Object} line - a lines.jsonl entry
 * @returns {boolean}
 */
export function isPropertySupply(line) {
  const account = String(line.accountMainID);
  return propertyAccount(account)?.table === line.sourceJournalID && !ACCOUNTS_WITH_NO_SUPPLY.has(account);
}

/** Every field a foreign property account can feed. */
export const FOREIGN_PROPERTY_FIELDS = Object.values(PROPERTY_CHARTS.foreign).flatMap((accounts) =>
  Object.values(accounts).map((account) => account[FOREIGN_PROPERTY_ACCOUNT_FIELD]),
);
