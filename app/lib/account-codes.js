// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// account-codes.js — the accounts of each product's chart. An account's id is
// its long code, such as "trade-debtors", in memory and in files. A long code
// means one thing on every chart. The code names the account; the book's
// accountMainDescription keeps the person's own name for it.
//
// The numbers here are for the two readers of older files: a book before
// diya-gl/5, and a workbook. A number means what its own chart says it means:
// 5100 is fuel on the Taxi Driver chart and the directors' wages on the
// Company's. The numbers also give the accounts their order.
//
// A Basic Sole Trader book kept on the Taxi Driver chart takes the taxi
// chart's codes, so that chart also holds the sales accounts 4002 to 4005
// that only such a book declares.

// What each long code means, on every chart.
const NAME_OF_LONG_CODE = {
  "land-and-buildings": "Land and buildings",
  "plant-and-machinery": "Plant and machinery",
  "fixtures-and-fittings": "Fixtures and fittings",
  "computer-equipment": "Computer equipment",
  "motor-vehicles": "Motor vehicles",
  "land-and-buildings-depreciation": "Accumulated depreciation, land and buildings",
  "plant-and-machinery-depreciation": "Accumulated depreciation, plant and machinery",
  "fixtures-and-fittings-depreciation": "Accumulated depreciation, fixtures and fittings",
  "computer-equipment-depreciation": "Accumulated depreciation, computer equipment",
  "motor-vehicles-depreciation": "Accumulated depreciation, motor vehicles",
  "intangible-assets": "Intangible assets",
  "intangible-assets-amortisation": "Accumulated amortisation, intangible assets",
  "stock": "Stock",
  "trade-debtors": "Trade debtors",
  "doubtful-debts-provision": "Doubtful debts provision",
  "prepayments-and-accrued-income": "Prepayments and accrued income",
  "long-term-debtors": "Long term debtors",
  "share-capital-not-paid": "Share capital not paid",
  "current-account": "Current account",
  "savings-account": "Savings account",
  "cash-account": "Cash account",
  "credit-card-account": "Credit card account",
  "trade-creditors": "Trade creditors",
  "net-wages-due": "Net wages due",
  "wage-deductions-due": "Deductions from wages due",
  "pension-contributions-due": "Pension contributions due",
  "vat-liability": "VAT liability",
  "corporation-tax-liability": "Corporation tax liability",
  "accruals-and-deferred-income": "Accruals and deferred income",
  "paye-and-ni-liability": "PAYE and NI liability",
  "cis-liability": "CIS liability",
  "directors-loan-account": "Directors loan account",
  "long-term-creditors": "Long term creditors",
  "loans-due-within-one-year": "Loans due within one year",
  "finance-lease-liabilities": "Finance lease liabilities",
  "provisions-for-liabilities": "Provisions for liabilities",
  "deferred-tax": "Deferred tax",
  "suspense-account": "Suspense account",
  "share-capital": "Share capital",
  "retained-earnings": "Retained earnings",
  "dividends": "Dividends",
  "capital-reserves": "Capital reserves",
  "sales-product-a": "Sales product A",
  "sales-product-b": "Sales product B",
  "sales-product-c": "Sales product C",
  "other-income": "Other income",
  "investment-grants-received": "Investment grants received",
  "bad-debts-written-off": "Bad debts written off",
  "fixed-asset-sales": "Fixed asset sales",
  "exchange-differences": "Exchange gains and losses",
  "fares": "Fares",
  "other-business-income": "Other business income",
  "stock-and-materials": "Purchases of stock and materials",
  "subcontractors": "Subcontractors",
  "direct-costs": "Direct costs",
  "other-direct-costs": "Other direct costs",
  "directors-wages": "Directors wages",
  "casual-wages": "Casual wages (non-PAYE)",
  "wages-and-salaries": "Wages and salaries",
  "employee-costs": "Employee costs",
  "rent-and-rates": "Rent and rates",
  "light-and-heat": "Light and heat",
  "premises-costs": "Premises costs",
  "distribution-and-transport": "Distribution and transport",
  "equipment-hire": "Equipment, tools and plant hire",
  "repairs-and-maintenance": "Repairs and maintenance",
  "consumable-materials": "Consumable materials",
  "advertising": "Advertising and promotion",
  "telephone-postage-and-stationery": "Telephone, postage and stationery",
  "general-admin": "General admin",
  "business-entertainment": "Business entertainment",
  "travel-and-hotels": "Travel and hotels",
  "motor-expenses": "Motor vehicle expenses",
  "insurance": "Insurance",
  "leasing-charges": "Leasing charges",
  "legal-and-professional": "Legal and professional fees",
  "charitable-donations": "Charitable donations",
  "goodwill-written-off": "Goodwill written off",
  "interest-payable": "Interest payable",
  "bad-debts-expense": "Bad debts expense",
  "other-expenses": "Other expenses",
  "fixed-asset-purchases": "Fixed asset purchases",
  "fuel": "Fuel",
  "car-hire": "Car hire",
  "road-tax-and-insurance": "Road tax and insurance",
  "bank-charges": "Bank charges",
  "bank-transfers": "Transfers between the bank accounts",
  "interest-received": "Interest received",
  "bank-interest-paid": "Bank interest paid",
  "bank-contra-received": "Bank contra items received",
  "bank-contra-paid": "Bank contra items paid",
  "paye-wages": "Employees' wages through PAYE",
  "directors-paye-wages": "Directors' wages through PAYE",
  "employers-ni": "Employer's National Insurance",
  "employers-pension": "Employer's pension contributions for employees",
  "directors-employers-pension": "Employer's pension contributions for directors",
  "statutory-pay-recovered": "Statutory pay recovered",
  "stock-movement": "Stock movement",
  "depreciation": "Depreciation",
  "amortisation": "Amortisation of intangible assets",
  "loss-on-disposal": "Loss on disposal of fixed assets",
  "corporation-tax-charge": "Corporation tax charge",
  "deferred-tax-charge": "Deferred tax charge",
  "dividends-declared": "Dividends declared",
  "uk-property-total-rent": "Total rent, UK property",
  "uk-property-premiums-for-the-grant-of-a-lease": "Premiums for the grant of a lease, UK property",
  "uk-property-reverse-premiums-and-inducements": "Reverse premiums and inducements, UK property",
  "uk-property-other-income": "Other income, UK property",
  "uk-property-tax-taken-off-rent": "Tax taken off rent, UK property",
  "uk-property-rent-a-room": "Rent a room: rents received, UK property",
  "uk-property-private-use-adjustment": "Private use adjustment, UK property",
  "uk-property-balancing-charge": "Balancing charge, UK property",
  "uk-property-rent-rates-insurance-and-ground-rents": "Rent, rates, insurance and ground rents, UK property",
  "uk-property-repairs-and-maintenance": "Repairs and maintenance, UK property",
  "uk-property-non-residential-finance-costs": "Non-residential finance costs, UK property",
  "uk-property-residential-finance-costs": "Residential finance costs, UK property",
  "uk-property-legal-management-and-other-professional-fees": "Legal, management and other professional fees, UK property",
  "uk-property-costs-of-services": "Costs of services provided, including wages, UK property",
  "uk-property-travel-expenses": "Travel expenses, UK property",
  "uk-property-other-allowable-expenses": "Other allowable expenses, UK property",
  "uk-property-expenses-as-one-total": "Expenses as one total, UK property",
  "uk-property-replacing-domestic-items": "Replacing domestic items, UK property",
  "uk-property-plant-and-machinery": "Plant and machinery, UK property",
  "uk-property-zero-emission-cars": "Zero-emission cars, UK property",
  "foreign-property-rents-and-other-receipts": "Rents and other receipts, foreign property",
  "foreign-property-premiums-for-the-grant-of-a-lease": "Premiums for the grant of a lease, foreign property",
  "foreign-property-other-income": "Other income, foreign property",
  "foreign-property-foreign-tax-taken-off-or-paid": "Foreign tax taken off or paid, foreign property",
  "foreign-property-uk-tax-taken-off-rent": "UK tax taken off rent, foreign property",
  "foreign-property-rent-rates-insurance-and-ground-rents": "Rent, rates, insurance and ground rents, foreign property",
  "foreign-property-repairs-and-maintenance": "Repairs and maintenance, foreign property",
  "foreign-property-non-residential-finance-costs": "Non-residential finance costs, foreign property",
  "foreign-property-residential-finance-costs": "Residential finance costs, foreign property",
  "foreign-property-legal-management-and-other-professional-fees": "Legal, management and other professional fees, foreign property",
  "foreign-property-costs-of-services": "Costs of services provided, including wages, foreign property",
  "foreign-property-travel-expenses": "Travel expenses, foreign property",
  "foreign-property-other-allowable-expenses": "Other allowable expenses, foreign property",
  "foreign-property-expenses-as-one-total": "Expenses as one total, foreign property",
  "foreign-property-replacing-domestic-items": "Replacing domestic items, foreign property",
};

const PROPERTY_ACCOUNTS = {
  sales: {
    4100: "uk-property-total-rent",
    4101: "uk-property-premiums-for-the-grant-of-a-lease",
    4102: "uk-property-reverse-premiums-and-inducements",
    4103: "uk-property-other-income",
    4104: "uk-property-tax-taken-off-rent",
    4105: "uk-property-rent-a-room",
    4106: "uk-property-private-use-adjustment",
    4107: "uk-property-balancing-charge",
    4150: "foreign-property-rents-and-other-receipts",
    4151: "foreign-property-premiums-for-the-grant-of-a-lease",
    4152: "foreign-property-other-income",
    4153: "foreign-property-foreign-tax-taken-off-or-paid",
    4154: "foreign-property-uk-tax-taken-off-rent",
  },
  purchases: {
    6500: "uk-property-rent-rates-insurance-and-ground-rents",
    6501: "uk-property-repairs-and-maintenance",
    6502: "uk-property-non-residential-finance-costs",
    6503: "uk-property-residential-finance-costs",
    6504: "uk-property-legal-management-and-other-professional-fees",
    6505: "uk-property-costs-of-services",
    6506: "uk-property-travel-expenses",
    6507: "uk-property-other-allowable-expenses",
    6508: "uk-property-expenses-as-one-total",
    6510: "uk-property-replacing-domestic-items",
    6511: "uk-property-plant-and-machinery",
    6512: "uk-property-zero-emission-cars",
    6550: "foreign-property-rent-rates-insurance-and-ground-rents",
    6551: "foreign-property-repairs-and-maintenance",
    6552: "foreign-property-non-residential-finance-costs",
    6553: "foreign-property-residential-finance-costs",
    6554: "foreign-property-legal-management-and-other-professional-fees",
    6555: "foreign-property-costs-of-services",
    6556: "foreign-property-travel-expenses",
    6557: "foreign-property-other-allowable-expenses",
    6558: "foreign-property-expenses-as-one-total",
    6560: "foreign-property-replacing-domestic-items",
  },
};

const FIXED_ASSETS = {
  "0000": "land-and-buildings",
  "0010": "plant-and-machinery",
  "0020": "fixtures-and-fittings",
  "0030": "computer-equipment",
  "0040": "motor-vehicles",
};

// The Company's sales and purchase accounts: the Self Employed and Basic Sole
// Trader charts start from the same numbers.
const COMPANY_SALES = {
  4000: "sales-product-a",
  4001: "sales-product-b",
  4002: "sales-product-c",
  4003: "other-income",
  4004: "investment-grants-received",
  4005: "bad-debts-written-off",
};

const COMPANY_PURCHASES = {
  5000: "stock-and-materials",
  5001: "subcontractors",
  5002: "other-direct-costs",
  5100: "directors-wages",
  5101: "casual-wages",
  5200: "rent-and-rates",
  5201: "light-and-heat",
  5300: "distribution-and-transport",
  5301: "equipment-hire",
  5400: "repairs-and-maintenance",
  5401: "consumable-materials",
  5500: "advertising",
  5501: "telephone-postage-and-stationery",
  5502: "business-entertainment",
  5600: "travel-and-hotels",
  5601: "motor-expenses",
  5700: "insurance",
  5701: "leasing-charges",
  5800: "legal-and-professional",
  5801: "charitable-donations",
  5802: "goodwill-written-off",
  5803: "interest-payable",
  5900: "fixed-asset-purchases",
};

// The accounts the posting rules add to the Company's chart have no number:
// they go by their long code already.
const POSTING_ACCOUNTS = [
  "bank-transfers",
  "interest-received",
  "bank-interest-paid",
  "bank-charges",
  "bank-contra-received",
  "bank-contra-paid",
  "paye-wages",
  "directors-paye-wages",
  "employers-ni",
  "employers-pension",
  "directors-employers-pension",
  "statutory-pay-recovered",
  "stock-movement",
  "depreciation",
  "amortisation",
  "loss-on-disposal",
  "corporation-tax-charge",
  "deferred-tax-charge",
  "dividends-declared",
];

// Each chart's accounts by the table a book declares them in, null for the
// accounts no book declares.
const CHARTS = {
  ltd: [
    [
      "assets",
      {
        ...FIXED_ASSETS,
        "0050": "intangible-assets",
        "1100": "stock",
        "1300": "trade-debtors",
        "1310": "doubtful-debts-provision",
        "1350": "prepayments-and-accrued-income",
        "1400": "long-term-debtors",
        "1500": "share-capital-not-paid",
      },
    ],
    [
      "liabilities",
      {
        2100: "trade-creditors",
        2150: "net-wages-due",
        2160: "wage-deductions-due",
        2170: "pension-contributions-due",
        2200: "vat-liability",
        2300: "corporation-tax-liability",
        2350: "accruals-and-deferred-income",
        2400: "paye-and-ni-liability",
        2410: "cis-liability",
        2500: "directors-loan-account",
        2600: "long-term-creditors",
        2610: "loans-due-within-one-year",
        2620: "finance-lease-liabilities",
        2700: "provisions-for-liabilities",
        2710: "deferred-tax",
        9999: "suspense-account",
      },
    ],
    ["bank", { 1200: "current-account", 1210: "savings-account", 1220: "cash-account", 1230: "credit-card-account" }],
    ["capital", { 3000: "share-capital", 3100: "retained-earnings", 3200: "dividends", 3300: "capital-reserves" }],
    ["sales", { ...COMPANY_SALES, 4006: "fixed-asset-sales", 4900: "exchange-differences" }],
    ["purchases", COMPANY_PURCHASES],
    [
      null,
      {
        ...Object.fromEntries(Object.entries(FIXED_ASSETS).map(([number, code]) => [`${number}-depreciation`, `${code}-depreciation`])),
        "0050-amortisation": "intangible-assets-amortisation",
        ...Object.fromEntries(POSTING_ACCOUNTS.map((account) => [account, account])),
      },
    ],
  ],
  se: [
    ["assets", FIXED_ASSETS],
    ["bank", { 1200: "current-account", 1220: "cash-account" }],
    ["sales", { ...COMPANY_SALES, 4006: "fixed-asset-sales", ...PROPERTY_ACCOUNTS.sales }],
    [
      "purchases",
      {
        ...COMPANY_PURCHASES,
        5101: "wages-and-salaries",
        5201: "premises-costs",
        5501: "general-admin",
        5801: "other-expenses",
        ...PROPERTY_ACCOUNTS.purchases,
      },
    ],
  ],
  bst: [
    ["sales", { ...COMPANY_SALES, ...PROPERTY_ACCOUNTS.sales }],
    [
      "purchases",
      {
        ...COMPANY_PURCHASES,
        5001: "direct-costs",
        5002: "other-expenses",
        5101: "employee-costs",
        5200: "premises-costs",
        5501: "general-admin",
        5801: "bad-debts-expense",
        ...PROPERTY_ACCOUNTS.purchases,
      },
    ],
  ],
  taxi: [
    ["sales", { ...COMPANY_SALES, 4000: "fares", 4001: "other-business-income", ...PROPERTY_ACCOUNTS.sales }],
    [
      "purchases",
      {
        5100: "fuel",
        5200: "car-hire",
        5300: "repairs-and-maintenance",
        5400: "road-tax-and-insurance",
        5500: "employee-costs",
        5502: "business-entertainment",
        5600: "premises-costs",
        5700: "general-admin",
        5800: "advertising",
        5900: "legal-and-professional",
        6000: "interest-payable",
        6100: "bank-charges",
        6200: "other-expenses",
        7000: "fixed-asset-purchases",
        ...PROPERTY_ACCOUNTS.purchases,
      },
    ],
  ],
};

/**
 * Each chart's accounts: the number an older file names it by (its long code
 * where it never had one), its long code, what the account is, and the chart
 * table a book declares it in.
 * @type {Object<string, Array<{account: string, longCode: string, name: string, chartTable: string|null}>>}
 */
export const ACCOUNT_CODES = Object.fromEntries(
  Object.entries(CHARTS).map(([chart, tables]) => [
    chart,
    tables.flatMap(([chartTable, accounts]) =>
      Object.entries(accounts).map(([account, longCode]) => ({ account, longCode, name: NAME_OF_LONG_CODE[longCode], chartTable })),
    ),
  ]),
);

const BY_ACCOUNT = Object.fromEntries(
  Object.entries(ACCOUNT_CODES).map(([chart, entries]) => [chart, new Map(entries.map((entry) => [entry.account, entry]))]),
);
const BY_LONG_CODE = Object.fromEntries(
  Object.entries(ACCOUNT_CODES).map(([chart, entries]) => [chart, new Map(entries.map((entry) => [entry.longCode, entry]))]),
);

/**
 * The long code of an account that an older file names by its number.
 * @param {string} chart - ltd, se, bst or taxi
 * @param {string|number} account - the account's number
 * @returns {string|undefined} undefined for an account the chart does not have
 */
export function longCodeOf(chart, account) {
  return BY_ACCOUNT[chart].get(String(account))?.longCode;
}

/**
 * What an older file names an account by: its number, or its long code where
 * it never had a number.
 * @param {string} chart - ltd, se, bst or taxi
 * @param {string} longCode
 * @returns {string|undefined} undefined for a long code the chart does not have
 */
export function numberOf(chart, longCode) {
  return BY_LONG_CODE[chart].get(longCode)?.account;
}

/**
 * The id of an account the chart has: its long code.
 * @param {string} chart - ltd, se, bst or taxi
 * @param {string} longCode
 * @returns {string}
 * @throws {Error} for a long code the chart does not have
 */
export function accountOfLongCode(chart, longCode) {
  if (!isOnChart(chart, longCode)) throw new Error(`"${longCode}" is not an account of the ${chart} chart`);
  return longCode;
}

/**
 * Whether a chart has an account, by its long code.
 * @param {string} chart - ltd, se, bst or taxi
 * @param {string} longCode
 * @returns {boolean}
 */
export function isOnChart(chart, longCode) {
  return BY_LONG_CODE[chart].has(longCode);
}

/**
 * The account that stands on another chart where an account stands on its
 * own: the Company's "casual-wages" is the Self Employed "wages-and-salaries".
 * It is for a book of one product drawn from the book of another.
 * @param {string} from - the account's own chart
 * @param {string} to - the other chart
 * @param {string} longCode
 * @returns {string|undefined} undefined for an account the other chart does not have
 */
export function accountOnChart(from, to, longCode) {
  return longCodeOf(to, numberOf(from, longCode));
}

const CHART_OF_PRODUCT = { Company: "ltd", SelfEmployed: "se", BasicSoleTrader: "bst", TaxiDriver: "taxi" };

// The words that people use for an account beside those of its own name, for
// the accounts whose number means another account on the other sole trader
// chart.
const USUAL_WORDS = {
  "sales-product-a": "sale turnover invoice customer",
  "sales-product-b": "sale turnover invoice customer",
  "fares": "fare taking cab taxi passenger",
  "other-business-income": "",
  "directors-wages": "director wage salary",
  "fuel": "fuel petrol diesel",
  "premises-costs": "premise rent rate office shop workshop studio",
  "car-hire": "car cab taxi vehicle hire rental",
  "distribution-and-transport": "distribution transport delivery carriage courier",
  "repairs-and-maintenance": "repair maintenance servicing mot tyre",
  "road-tax-and-insurance": "road tax insurance",
  "advertising": "advertising advert promotion marketing website",
  "employee-costs": "employee staff wage salary",
  "travel-and-hotels": "travel hotel subsistence train",
  "insurance": "",
  "general-admin": "admin administration telephone phone stationery postage",
  "legal-and-professional": "legal professional accountant accountancy solicitor",
  "fixed-asset-purchases": "asset equipment machinery",
};

// Words that stand in the names of accounts on both charts.
const WORDS_OF_ANY_ACCOUNT = new Set(["and", "of", "the", "other", "general", "business", "income", "cost", "expense", "fee", "purchase"]);

const wordsOf = (text) =>
  (
    String(text ?? "")
      .toLowerCase()
      .match(/[a-z]+/g) ?? []
  ).map((word) => word.replace(/s$/, ""));

const WORDS_OF_LONG_CODE = Object.fromEntries(
  Object.entries(USUAL_WORDS).map(([longCode, usual]) => [
    longCode,
    new Set([...wordsOf(NAME_OF_LONG_CODE[longCode]), ...wordsOf(usual)].filter((word) => !WORDS_OF_ANY_ACCOUNT.has(word))),
  ]),
);

// The sole trader chart that most of the texts fit, each one written for an
// account number: undefined when none tells, or as many tell the one chart as
// the other. A text tells a chart when more of its words are of that chart's
// account of the number.
function chartOfTexts(texts) {
  let lean = 0;
  for (const [number, text] of texts) {
    const [onBst, onTaxi] = [longCodeOf("bst", number), longCodeOf("taxi", number)];
    if (!onBst || !onTaxi || onBst === onTaxi) continue;
    const words = new Set(wordsOf(text));
    const shared = (longCode) => [...words].filter((word) => WORDS_OF_LONG_CODE[longCode].has(word)).length;
    lean += Math.sign(shared(onTaxi) - shared(onBst));
  }
  return lean > 0 ? "taxi" : lean < 0 ? "bst" : undefined;
}

// The one sole trader chart that has every account declared, of those on
// either: undefined when both have them, and the Basic Sole Trader's when
// neither does.
function chartOfAccountsDeclared(accounts) {
  const has = (name, account) => BY_ACCOUNT[name].has(account) || BY_LONG_CODE[name].has(account);
  const known = accounts.filter((account) => has("bst", account) || has("taxi", account));
  const isOn = (name) => known.every((account) => has(name, account));
  if (isOn("bst") && isOn("taxi")) return undefined;
  return isOn("taxi") ? "taxi" : "bst";
}

/**
 * The chart a book's accounts are on, whether it names them by number or by
 * long code: its product's. A Basic Sole Trader book may be kept on the Taxi
 * Driver chart, and a number can mean a different account on each. The
 * evidence, in order, each used when the ones before it tell nothing:
 * 1. the chart that the book's workbook names;
 * 2. the accounts it declares, when only one chart has them all. An account
 *    on neither chart says nothing about which one it is;
 * 3. the expense letters beside the numbers of its workbook;
 * 4. the names it gives the accounts whose number the charts read apart;
 * 5. the words of its lines on those accounts;
 * 6. the Basic Sole Trader's own chart, when nothing tells.
 * @param {Object} book - parsed book.toml
 * @param {Object} [evidence]
 * @param {string} [evidence.named] - the chart that the book's workbook names
 * @param {string} [evidence.lettered] - the chart that the workbook's expense letters fit
 * @param {Array} [evidence.lines] - the book's lines
 * @returns {string|undefined} undefined for a book that declares no product with a chart
 */
export function chartOfBook(book, { named, lettered, lines = [] } = {}) {
  const chart = CHART_OF_PRODUCT[book?.entityInformation?.["diya-gl:product"]];
  if (chart !== "bst") return chart;
  const declared = ["sales", "purchases"].flatMap((table) => Object.entries(book.accounts?.[table] || {}));
  return (
    named ??
    chartOfAccountsDeclared(declared.map(([account]) => account)) ??
    lettered ??
    chartOfTexts(declared.map(([account, { accountMainDescription } = {}]) => [account, accountMainDescription])) ??
    chartOfTexts(lines.map((line) => [line.accountMainID, `${line.detailComment ?? ""} ${line.lineItemComment ?? ""}`])) ??
    chart
  );
}

// Where an account stands: numbers in order, then the ids the posting rules
// use, then any other id. A long code stands where its number does, and a
// number of the book's own stands between the chart's numbers.
function placeOf(chart, account) {
  const id = String(account);
  const entry = chart && (BY_ACCOUNT[chart].get(id) ?? BY_LONG_CODE[chart].get(id));
  const place = entry?.account ?? id;
  return { isOutside: !entry && id !== "" && !/^\d/.test(id), place };
}

/**
 * The order of a book's accounts, for a sort: that of its chart, whether an
 * account goes by its number or by its long code.
 * @param {Object} [book] - parsed book.toml; without one, the order of the ids themselves
 * @returns {(a: string|number, b: string|number) => number}
 */
export function accountOrderOf(book) {
  return accountOrderOfChart(chartOfBook(book));
}

/**
 * The order of a chart's accounts, for a sort where no book is at hand.
 * @param {string} [chart] - ltd, se, bst or taxi
 * @returns {(a: string|number, b: string|number) => number}
 */
export function accountOrderOfChart(chart) {
  return (a, b) => {
    const left = placeOf(chart, a);
    const right = placeOf(chart, b);
    if (left.isOutside !== right.isOutside) return left.isOutside ? 1 : -1;
    return left.place < right.place ? -1 : left.place > right.place ? 1 : 0;
  };
}

const ANY = "*";
/** The places of a book's tables that are keyed by account; "*" is any key. */
export const KEYED_BY_ACCOUNT = [["accounts", ANY], ["openingBalances", "bankAccounts"], ["diya-gl:statementBalances"]];

/**
 * Whether the keys of a book's table are accounts.
 * @param {string[]} path - the table's place in the book, such as ["accounts", "sales"]
 * @returns {boolean}
 */
export function isKeyedByAccount(path) {
  return KEYED_BY_ACCOUNT.some(
    (pattern) => pattern.length === path.length && pattern.every((segment, index) => segment === ANY || segment === path[index]),
  );
}

// JavaScript lists an object's whole-number keys first, in number order, and
// the rest ("0010" among them) as they were added.
const WHOLE_NUMBER = /^(0|[1-9]\d*)$/;

function entriesInKeyOrder(chart, table) {
  const keyNumberOf = (key) => {
    const { place } = placeOf(chart, key);
    return WHOLE_NUMBER.test(place) ? Number(place) : Infinity;
  };
  return Object.entries(table).sort(([a], [b]) => (keyNumberOf(a) === keyNumberOf(b) ? 0 : keyNumberOf(a) - keyNumberOf(b)));
}

/**
 * The entries of a table keyed by account, in the order that the accounts'
 * numbers give its keys. A number of the book's own keeps its place among
 * long codes here, which it cannot do as the key of an object.
 * @param {Object} book - parsed book.toml
 * @param {Object} [table] - one of the book's tables, keyed by account
 * @returns {Array<[string, *]>}
 */
export function accountEntriesOf(book, table) {
  return entriesInKeyOrder(chartOfBook(book), table || {});
}

/**
 * The book with each table that is keyed by account built in the order that
 * the accounts' numbers give its keys, so that a reader of long codes lists
 * the same accounts in the same order.
 * @param {Object} book - parsed book.toml
 * @returns {Object}
 */
export function withAccountsInKeyOrder(book) {
  const chart = chartOfBook(book);
  const ordered = (value, path) => {
    if (value === null || typeof value !== "object" || Array.isArray(value)) return value;
    if (isKeyedByAccount(path)) return Object.fromEntries(entriesInKeyOrder(chart, value));
    if (!KEYED_BY_ACCOUNT.some((pattern) => path.length < pattern.length && path.every((segment, index) => segment === pattern[index]))) {
      return value;
    }
    return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, ordered(inner, [...path, key])]));
  };
  return ordered(book, []);
}
