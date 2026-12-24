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

export const UK_PROPERTY_ACCOUNT_FIELD = "diya-gl:ukPropertyField";
export const FOREIGN_PROPERTY_ACCOUNT_FIELD = "diya-gl:foreignPropertyField";
export const PROPERTIES_FIELD = "diya-gl:properties";
export const PROPERTY_REF_FIELD = "diya-gl:propertyRef";

// Each account as [English name, Welsh name, HMRC field].
const UK = {
  sales: {
    4100: ["Total rent", "Cyfanswm rhent", "income.periodAmount"],
    4101: ["Premiums for the grant of a lease", "Premiymau am roi les", "income.premiumsOfLeaseGrant"],
    4102: ["Reverse premiums and inducements", "Premiymau gwrthdro a chymhellion", "income.reversePremiums"],
    4103: ["Other income from property", "Incwm arall o eiddo", "income.otherIncome"],
    4104: ["Tax taken off rent", "Treth a dynnwyd o rent", "income.taxDeducted"],
    4105: ["Rent a room: rents received", "Rhentu ystafell: rhenti a dderbyniwyd", "income.rentARoom.rentsReceived"],
    4106: ["Private use adjustment", "Addasiad defnydd preifat", "adjustments.privateUseAdjustment"],
    4107: ["Balancing charge", "Tâl mantoli", "adjustments.balancingCharge"],
  },
  purchases: {
    6500: ["Rent, rates, insurance and ground rents", "Rhent, ardrethi, yswiriant a rhenti tir", "expenses.premisesRunningCosts"],
    6501: ["Property repairs and maintenance", "Atgyweirio a chynnal a chadw eiddo", "expenses.repairsAndMaintenance"],
    6502: ["Non-residential property finance costs", "Costau cyllid eiddo dibreswyl", "expenses.financialCosts"],
    6503: ["Residential property finance costs", "Costau cyllid eiddo preswyl", "expenses.residentialFinancialCost"],
    6504: [
      "Legal, management and other professional fees",
      "Ffioedd cyfreithiol, rheoli a phroffesiynol eraill",
      "expenses.professionalFees",
    ],
    6505: [
      "Costs of services provided, including wages",
      "Costau gwasanaethau a ddarparwyd, gan gynnwys cyflogau",
      "expenses.costOfServices",
    ],
    6506: ["Travel expenses", "Costau teithio", "expenses.travelCosts"],
    6507: ["Other allowable property expenses", "Treuliau eiddo caniataol eraill", "expenses.other"],
    6508: ["Property expenses (one total, under £90,000)", "Treuliau eiddo (un cyfanswm, o dan £90,000)", "expenses.consolidatedExpenses"],
    6510: ["Replacing domestic items", "Amnewid eitemau domestig", "allowances.costOfReplacingDomesticItems"],
    6511: ["Property plant and machinery", "Offer a pheiriannau eiddo", "allowances.annualInvestmentAllowance"],
    6512: [
      "Zero-emission cars for the property business",
      "Ceir di-allyriadau ar gyfer y busnes eiddo",
      "allowances.zeroEmissionsCarAllowance",
    ],
  },
};

const FOREIGN = {
  sales: {
    4150: ["Foreign rents and other receipts", "Rhenti tramor a derbyniadau eraill", "income.rentIncome.rentAmount"],
    4151: ["Foreign premiums for the grant of a lease", "Premiymau tramor am roi les", "income.premiumsOfLeaseGrant"],
    4152: ["Other foreign property income", "Incwm arall o eiddo tramor", "income.otherPropertyIncome"],
    4153: ["Foreign tax taken off or paid", "Treth dramor a dynnwyd neu a dalwyd", "income.foreignTaxPaidOrDeducted"],
    4154: ["UK tax taken off foreign rent", "Treth y DU a dynnwyd o rent tramor", "income.specialWithholdingTaxOrUkTaxPaid"],
  },
  purchases: {
    // 6550 to 6558 are the expenses of 6500 to 6508, for property abroad.
    ...Object.fromEntries(
      Object.entries(UK.purchases)
        .filter(([, [, , field]]) => field.startsWith("expenses."))
        .map(([code, [name, welsh, field]]) => [Number(code) + 50, [`${name}, foreign property`, `${welsh}, eiddo tramor`, field]]),
    ),
    // The income limit on one total is for UK property alone.
    6558: [
      "Property expenses (one total), foreign property",
      "Treuliau eiddo (un cyfanswm), eiddo tramor",
      "expenses.consolidatedExpenses",
    ],
    6560: [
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
const ACCOUNTS_WITH_NO_SUPPLY = new Set(["4104", "4106", "4107", "4153", "4154"]);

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
