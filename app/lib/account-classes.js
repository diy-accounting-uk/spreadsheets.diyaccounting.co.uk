// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// account-classes.js — what kind of account each account a product's chart
// declares is, and for a Company account the concept of the filed accounts it
// feeds.
//
// Each account has a class in XBRL GL's mainAccountType words (asset,
// liability, equity, income, expense), the side its balance sits on, and the
// book.toml chart table it is declared in. A Company account also names the
// FRS 102 concept of the published statements it feeds (the Format 1 profit
// and loss account and the Section 1A balance sheet the engine publishes) and
// the FRS 105 micro-entity line it feeds, each by its FRC taxonomy local name
// with the dimension member where the concept takes one.
//
// The classes are built from the tables the engine already keeps, not from a
// second copy of them: the opening balance sheet accounts and their sides
// (OPENING_BALANCE_LINES, OPENING_FIXED_ASSET_CLASSES), each product's sales
// and purchase code maps, the bank workbooks, and the accounts the posting
// rules add (POSTING_ACCOUNTS). The dimension of each member comes from the
// inbound iXBRL table (MAPPING_TABLE).
//
// Where the workbook places an account somewhere other than where a filed
// concept of the same name would land in a book, the entry says so in
// `asFound`, and the placement is the workbook's: the published statements
// are the workbook's formulas, which the engine reproduces.

import {
  LTD_SALES_CODE_MAP,
  LTD_PURCHASE_CODE_MAP,
  BST_PURCHASE_CODE_MAP,
  SE_PURCHASE_CODE_MAP,
  TAXI_PURCHASE_CODE_MAP,
  BST_SALES_ACCOUNTS,
  TAXI_SALES_ACCOUNT,
  TAXI_OTHER_INCOME_ACCOUNT,
  SE_BANK_ACCOUNTS,
  OPENING_BALANCE_LINES,
  OPENING_FIXED_ASSET_CLASSES,
  OPENING_INTANGIBLE_ACCOUNT,
  resolveBstPurchaseCodeMap,
} from "./scenario-extractor.js";
import { BANK_ACCOUNT_FILES } from "./ltd-layout.js";
import { MAPPING_TABLE } from "./ixbrl-accounts.js";
import { POSTING_ACCOUNTS } from "./posting-rules.js";
import { PROPERTY_ACCOUNT_WELSH_NAMES, PROPERTY_CHARTS } from "./property-accounts.js";

/** XBRL GL mainAccountType words, the five a trial balance sorts into. */
export const ACCOUNT_CLASSES = ["asset", "liability", "equity", "income", "expense"];

const NORMAL_SIDE_OF_CLASS = { asset: "D", expense: "D", liability: "C", equity: "C", income: "C" };

// The dimension each member belongs to, read off the inbound iXBRL table.
const DIMENSION_OF_MEMBER = Object.fromEntries(
  MAPPING_TABLE.filter((row) => row.dimension && row.member && row.member !== "*").map((row) => [row.member, row.dimension]),
);
const PPE_CLASS_DIMENSION = MAPPING_TABLE.find((row) => row.concept === "PropertyPlantEquipmentGrossCost").dimension;

function concept(name, member) {
  if (member === undefined) return { concept: name };
  const dimension = DIMENSION_OF_MEMBER[member];
  if (!dimension) throw new Error(`No row of the iXBRL mapping table names the member ${member}`);
  return { concept: name, dimension, member };
}

/**
 * The FRS 105 micro-entity lines: the balance sheet the accounts filing takes
 * and the profit and loss account by nature, each with its FRC concept.
 */
export const FRS_105_LINES = {
  fixedAssets: concept("FixedAssets"),
  currentAssets: concept("CurrentAssets"),
  calledUpShareCapitalNotPaid: concept("CalledUpShareCapitalNotPaidNotExpressedAsCurrentAsset"),
  prepaymentsAccruedIncome: concept("PrepaymentsAccruedIncomeNotExpressedWithinCurrentAssetSubtotal"),
  creditorsWithinOneYear: concept("Creditors", "WithinOneYear"),
  creditorsAfterOneYear: concept("Creditors", "AfterOneYear"),
  provisionsForLiabilities: concept("ProvisionsForLiabilitiesBalanceSheetSubtotal"),
  accrualsDeferredIncome: concept("AccruedLiabilitiesNotExpressedWithinCreditorsSubtotal"),
  calledUpShareCapital: concept("Equity", "ShareCapital"),
  profitAndLossAccount: concept("Equity", "RetainedEarningsAccumulatedLosses"),
  turnover: concept("TurnoverRevenue"),
  otherIncome: concept("OtherOperatingIncomeFormat2"),
  rawMaterials: concept("RawMaterialsConsumablesUsed"),
  staffCosts: concept("StaffCostsEmployeeBenefitsExpense"),
  depreciation: concept("DepreciationAmortisationImpairmentExpense"),
  otherCharges: concept("OtherOperatingExpensesFormat2"),
  tax: concept("TaxTaxCreditOnProfitOrLossOnOrdinaryActivities"),
};

// The FRS 102 concepts of the published statements.
const PPE = concept("PropertyPlantEquipment");
const PPE_ADDITIONS = { concept: "AdditionsOtherThanThroughBusinessCombinationsPropertyPlantEquipment", dimension: PPE_CLASS_DIMENSION };
const STOCK = concept("TotalInventories");
const DEBTORS = concept("Debtors");
const DEBTORS_AFTER_ONE_YEAR = concept("Debtors", "AfterOneYear");
const PREPAYMENTS_ACCRUED_INCOME = concept("PrepaymentsAccruedIncome");
const ACCRUED_LIABILITIES = concept("AccruedLiabilities", "WithinOneYear");
const CASH = concept("CashBankOnHand");
const TRADE_CREDITORS = concept("TradeCreditorsTradePayables");
const TAXATION_SOCIAL_SECURITY = concept("TaxationSocialSecurityPayable");
const CORPORATION_TAX = concept("CorporationTaxPayable");
const OWED_TO_DIRECTORS = concept("AmountsOwedToDirectors", "AfterOneYear");
const CREDITORS_AFTER_ONE_YEAR = concept("Creditors", "AfterOneYear");
const OTHER_CREDITORS_WITHIN_ONE_YEAR = concept("OtherCreditors", "WithinOneYear");
const LOANS_WITHIN_ONE_YEAR = "2610";
const SHARE_CAPITAL = concept("Equity", "ShareCapital");
const RETAINED_EARNINGS = concept("Equity", "RetainedEarningsAccumulatedLosses");
const TURNOVER = concept("TurnoverRevenue");
const COST_OF_SALES = concept("CostSales");
const ADMINISTRATIVE_EXPENSES = concept("AdministrativeExpenses");
const INTEREST_RECEIVABLE = concept("OtherInterestReceivableSimilarIncomeFinanceIncome");
const TAX_CHARGE = concept("TaxTaxCreditOnProfitOrLossOnOrdinaryActivities");
const DEFERRED_TAX = concept("DeferredTaxLiabilities");
const INTANGIBLE_ASSETS = concept("IntangibleAssets");

const DIRECTORS_LOAN_ALWAYS_LONG_TERM =
  "The published balance sheet shows the directors' loan account in creditors due after more than one year whatever its terms";
const CAPITAL_RESERVES_IN_PROFIT_AND_LOSS =
  "The published shareholders' funds carry the capital reserves with no line of their own, and the filed profit and loss account reserve is shareholders' funds less share capital";
const WAGES_AND_DIVIDENDS_IN_TRADE_CREDITORS = "The published trade creditors carry the wages and dividends still owed";

// Each Company account: the FRS 102 concept and the FRS 105 line it feeds,
// and for a balance sheet account the chart table a book declares it in. An
// account the posting rules add, which no chart declares, states its class
// and side. `asFound` names where a filed concept of the same name would land
// in a book instead.
const COMPANY_PLACEMENTS = {
  "0000": { chartTable: "assets", frs102: PPE, frs105: "fixedAssets" },
  "0010": { chartTable: "assets", frs102: PPE, frs105: "fixedAssets" },
  "0020": { chartTable: "assets", frs102: PPE, frs105: "fixedAssets" },
  "0030": { chartTable: "assets", frs102: PPE, frs105: "fixedAssets" },
  "0040": { chartTable: "assets", frs102: PPE, frs105: "fixedAssets" },
  "0000-depreciation": { accountClass: "asset", normalSide: "C", frs102: PPE, frs105: "fixedAssets" },
  "0010-depreciation": { accountClass: "asset", normalSide: "C", frs102: PPE, frs105: "fixedAssets" },
  "0020-depreciation": { accountClass: "asset", normalSide: "C", frs102: PPE, frs105: "fixedAssets" },
  "0030-depreciation": { accountClass: "asset", normalSide: "C", frs102: PPE, frs105: "fixedAssets" },
  "0040-depreciation": { accountClass: "asset", normalSide: "C", frs102: PPE, frs105: "fixedAssets" },
  "0050": { chartTable: "assets", frs102: INTANGIBLE_ASSETS, frs105: "fixedAssets" },
  "0050-amortisation": { accountClass: "asset", normalSide: "C", frs102: INTANGIBLE_ASSETS, frs105: "fixedAssets" },
  "1100": { chartTable: "assets", frs102: STOCK, frs105: "currentAssets" },
  "1300": { chartTable: "assets", frs102: DEBTORS, frs105: "currentAssets" },
  "1310": {
    chartTable: "assets",
    frs102: DEBTORS,
    frs105: "currentAssets",
    note: "The doubtful debts provision nets against trade debtors on TrialBalance row 20 (PubBalSht E11)",
  },
  "1350": { chartTable: "assets", frs102: PREPAYMENTS_ACCRUED_INCOME, frs105: "prepaymentsAccruedIncome" },
  "1400": { chartTable: "assets", frs102: DEBTORS_AFTER_ONE_YEAR, frs105: "currentAssets" },
  "1500": { chartTable: "assets", frs102: FRS_105_LINES.calledUpShareCapitalNotPaid, frs105: "calledUpShareCapitalNotPaid" },
  "1200": { chartTable: "bank", frs102: CASH, frs105: "currentAssets" },
  "1210": { chartTable: "bank", frs102: CASH, frs105: "currentAssets" },
  "1220": { chartTable: "bank", frs102: CASH, frs105: "currentAssets" },
  "1230": { chartTable: "bank", frs102: CASH, frs105: "currentAssets" },
  "bank-transfers": { accountClass: "asset", normalSide: "D", frs102: CASH, frs105: "currentAssets" },
  "2100": { chartTable: "liabilities", frs102: TRADE_CREDITORS, frs105: "creditorsWithinOneYear" },
  "2150": {
    chartTable: "liabilities",
    frs102: TRADE_CREDITORS,
    frs105: "creditorsWithinOneYear",
    note: WAGES_AND_DIVIDENDS_IN_TRADE_CREDITORS,
  },
  "2160": {
    chartTable: "liabilities",
    frs102: TRADE_CREDITORS,
    frs105: "creditorsWithinOneYear",
    note: WAGES_AND_DIVIDENDS_IN_TRADE_CREDITORS,
  },
  "2170": {
    chartTable: "liabilities",
    frs102: TRADE_CREDITORS,
    frs105: "creditorsWithinOneYear",
    note: WAGES_AND_DIVIDENDS_IN_TRADE_CREDITORS,
  },
  "3200": {
    chartTable: "capital",
    frs102: TRADE_CREDITORS,
    frs105: "creditorsWithinOneYear",
    note: WAGES_AND_DIVIDENDS_IN_TRADE_CREDITORS,
  },
  "2200": { chartTable: "liabilities", frs102: TAXATION_SOCIAL_SECURITY, frs105: "creditorsWithinOneYear" },
  "2400": { chartTable: "liabilities", frs102: TAXATION_SOCIAL_SECURITY, frs105: "creditorsWithinOneYear" },
  "2410": { chartTable: "liabilities", frs102: TAXATION_SOCIAL_SECURITY, frs105: "creditorsWithinOneYear" },
  "2300": { chartTable: "liabilities", frs102: CORPORATION_TAX, frs105: "creditorsWithinOneYear" },
  "2350": { chartTable: "liabilities", frs102: ACCRUED_LIABILITIES, frs105: "accrualsDeferredIncome" },
  "2700": { chartTable: "liabilities", frs102: FRS_105_LINES.provisionsForLiabilities, frs105: "provisionsForLiabilities" },
  "2710": {
    chartTable: "liabilities",
    frs102: DEFERRED_TAX,
    frs105: "provisionsForLiabilities",
    note: "A micro-entity does not recognise deferred tax (FRS 105 24.7), so 2710 is nil in FRS 105 accounts",
  },
  "2500": { chartTable: "liabilities", frs102: OWED_TO_DIRECTORS, frs105: "creditorsAfterOneYear", note: DIRECTORS_LOAN_ALWAYS_LONG_TERM },
  "2600": { chartTable: "liabilities", frs102: CREDITORS_AFTER_ONE_YEAR, frs105: "creditorsAfterOneYear" },
  "2610": { chartTable: "liabilities", frs102: OTHER_CREDITORS_WITHIN_ONE_YEAR, frs105: "creditorsWithinOneYear" },
  "2620": { chartTable: "liabilities", frs102: CREDITORS_AFTER_ONE_YEAR, frs105: "creditorsAfterOneYear" },
  "3000": { chartTable: "capital", frs102: SHARE_CAPITAL, frs105: "calledUpShareCapital" },
  "3100": { chartTable: "capital", frs102: RETAINED_EARNINGS, frs105: "profitAndLossAccount" },
  "3300": { chartTable: "capital", frs102: RETAINED_EARNINGS, frs105: "profitAndLossAccount", note: CAPITAL_RESERVES_IN_PROFIT_AND_LOSS },
  "dividends-declared": { accountClass: "equity", normalSide: "D", frs102: RETAINED_EARNINGS, frs105: "profitAndLossAccount" },

  "4000": { frs102: TURNOVER, frs105: "turnover" },
  "4001": { frs102: TURNOVER, frs105: "turnover" },
  "4002": { frs102: TURNOVER, frs105: "turnover" },
  "4003": {
    frs102: TURNOVER,
    frs105: "turnover",
    asFound: "A filed other operating income posts to 4003; the published turnover (TrialBalance row 56) takes 4003",
  },
  "4004": { frs102: TURNOVER, frs105: "turnover", note: "The published turnover adds the grants received (PubP&L F8 into F9)" },
  "4005": { frs102: ADMINISTRATIVE_EXPENSES, frs105: "otherCharges" },
  "4006": {
    frs102: ADMINISTRATIVE_EXPENSES,
    frs105: "otherCharges",
    asFound:
      "A filed gain on disposal posts to 4006; the asset schedule sets the proceeds against the loss on disposal, which the published profit and loss shows within administrative expenses",
    note: "Proceeds the asset schedule does not take stay on TrialBalance row 17, inside fixed assets",
  },
  "4900": {
    chartTable: "sales",
    frs102: ADMINISTRATIVE_EXPENSES,
    frs105: "otherCharges",
    note: "Exchange gains and losses reach the trial balance by journal alone (TrialBalance row 63), and the published profit and loss shows them with bank charges",
  },
  "interest-received": { accountClass: "income", normalSide: "C", frs102: INTEREST_RECEIVABLE, frs105: "otherIncome" },
  "5000": { frs102: COST_OF_SALES, frs105: "rawMaterials" },
  "stock-movement": { accountClass: "expense", normalSide: "D", frs102: COST_OF_SALES, frs105: "rawMaterials" },
  "5001": {
    frs102: COST_OF_SALES,
    frs105: "otherCharges",
    asFound:
      "A filed other external charges posts to 5001; the published cost of sales (TrialBalance row 61) takes 5001, and the micro-entity format has no line for it",
  },
  "5002": { frs102: COST_OF_SALES, frs105: "otherCharges" },
  "5100": { frs102: ADMINISTRATIVE_EXPENSES, frs105: "staffCosts" },
  "5101": { frs102: ADMINISTRATIVE_EXPENSES, frs105: "staffCosts" },
  "paye-wages": { accountClass: "expense", normalSide: "D", frs102: ADMINISTRATIVE_EXPENSES, frs105: "staffCosts" },
  "directors-paye-wages": { accountClass: "expense", normalSide: "D", frs102: ADMINISTRATIVE_EXPENSES, frs105: "staffCosts" },
  "employers-ni": { accountClass: "expense", normalSide: "D", frs102: ADMINISTRATIVE_EXPENSES, frs105: "staffCosts" },
  "employers-pension": { accountClass: "expense", normalSide: "D", frs102: ADMINISTRATIVE_EXPENSES, frs105: "staffCosts" },
  "directors-employers-pension": { accountClass: "expense", normalSide: "D", frs102: ADMINISTRATIVE_EXPENSES, frs105: "staffCosts" },
  "statutory-pay-recovered": { accountClass: "expense", normalSide: "C", frs102: ADMINISTRATIVE_EXPENSES, frs105: "staffCosts" },
  "5200": { frs102: ADMINISTRATIVE_EXPENSES, frs105: "otherCharges" },
  "5201": { frs102: ADMINISTRATIVE_EXPENSES, frs105: "otherCharges" },
  "5300": { frs102: ADMINISTRATIVE_EXPENSES, frs105: "otherCharges" },
  "5301": { frs102: ADMINISTRATIVE_EXPENSES, frs105: "otherCharges" },
  "5400": { frs102: ADMINISTRATIVE_EXPENSES, frs105: "otherCharges" },
  "5401": { frs102: ADMINISTRATIVE_EXPENSES, frs105: "otherCharges" },
  "5500": { frs102: ADMINISTRATIVE_EXPENSES, frs105: "otherCharges" },
  "5501": { frs102: ADMINISTRATIVE_EXPENSES, frs105: "otherCharges" },
  "5502": { frs102: ADMINISTRATIVE_EXPENSES, frs105: "otherCharges" },
  "5600": { frs102: ADMINISTRATIVE_EXPENSES, frs105: "otherCharges" },
  "5601": { frs102: ADMINISTRATIVE_EXPENSES, frs105: "otherCharges" },
  "5700": { frs102: ADMINISTRATIVE_EXPENSES, frs105: "otherCharges" },
  "5701": { frs102: ADMINISTRATIVE_EXPENSES, frs105: "otherCharges" },
  "5800": { frs102: ADMINISTRATIVE_EXPENSES, frs105: "otherCharges" },
  "5801": { frs102: ADMINISTRATIVE_EXPENSES, frs105: "otherCharges" },
  "5802": { frs102: ADMINISTRATIVE_EXPENSES, frs105: "depreciation" },
  "5803": {
    frs102: ADMINISTRATIVE_EXPENSES,
    frs105: "otherCharges",
    asFound:
      "A filed interest payable posts to 5803; the Company chart codes 5803 to the legal and professional column, so the published profit and loss shows loan interest within administrative expenses and not as interest payable",
  },
  "5900": { frs102: PPE_ADDITIONS, frs105: "fixedAssets" },
  "bank-interest-paid": { accountClass: "expense", normalSide: "D", frs102: ADMINISTRATIVE_EXPENSES, frs105: "otherCharges" },
  "bank-charges": { accountClass: "expense", normalSide: "D", frs102: ADMINISTRATIVE_EXPENSES, frs105: "otherCharges" },
  "bank-contra-received": { accountClass: "expense", normalSide: "D", frs102: ADMINISTRATIVE_EXPENSES, frs105: "otherCharges" },
  "bank-contra-paid": { accountClass: "expense", normalSide: "D", frs102: ADMINISTRATIVE_EXPENSES, frs105: "otherCharges" },
  "loss-on-disposal": { accountClass: "expense", normalSide: "D", frs102: ADMINISTRATIVE_EXPENSES, frs105: "otherCharges" },
  "depreciation": { accountClass: "expense", normalSide: "D", frs102: ADMINISTRATIVE_EXPENSES, frs105: "depreciation" },
  "amortisation": { accountClass: "expense", normalSide: "D", frs102: ADMINISTRATIVE_EXPENSES, frs105: "depreciation" },
  "corporation-tax-charge": { accountClass: "expense", normalSide: "D", frs102: TAX_CHARGE, frs105: "tax" },
  "deferred-tax-charge": { accountClass: "expense", normalSide: "D", frs102: TAX_CHARGE, frs105: "tax" },
};

// A sale on 4005 is a debt written off: every product books it as a credit
// note on that sales account, and the expense it raises is a bad debt.
const BAD_DEBTS_WRITTEN_OFF = "4005";

// The Company's income account no sales column takes: exchange gains and
// losses, which only a journal posts to.
const EXCHANGE_DIFFERENCES = "4900";

// The code letter each product's purchase map gives fixed asset purchases,
// which the asset schedule capitalises rather than charges.
const FIXED_ASSET_PURCHASE_CODE = { ltd: "fa", se: "fa", bst: "f", taxi: "f" };

// Each product's sales accounts, purchase code map and bank accounts. Built
// on first use, because the loader reaches this module while the code maps
// it reads are still being defined.
let productTables;
function tablesOf() {
  productTables ??= {
    sales: {
      ltd: Object.keys(LTD_SALES_CODE_MAP),
      se: Object.keys(LTD_SALES_CODE_MAP),
      bst: [...BST_SALES_ACCOUNTS],
      taxi: [TAXI_SALES_ACCOUNT, TAXI_OTHER_INCOME_ACCOUNT],
    },
    purchaseCodeMap: { ltd: LTD_PURCHASE_CODE_MAP, se: SE_PURCHASE_CODE_MAP, bst: BST_PURCHASE_CODE_MAP, taxi: TAXI_PURCHASE_CODE_MAP },
    bank: { ltd: Object.keys(BANK_ACCOUNT_FILES), se: [...SE_BANK_ACCOUNTS], bst: [], taxi: [] },
  };
  return productTables;
}

// The products whose charts declare fixed asset accounts: the Company's
// opening journal and the Self Employed asset schedule both read them.
const FIXED_ASSET_PRODUCTS = new Set(["ltd", "se"]);

function salesEntry(account) {
  const accountClass = account === BAD_DEBTS_WRITTEN_OFF ? "expense" : "income";
  return { account, accountClass, normalSide: NORMAL_SIDE_OF_CLASS[accountClass], chartTable: "sales" };
}

function purchaseEntry(product, purchaseCodeMap, account) {
  const accountClass = purchaseCodeMap[account] === FIXED_ASSET_PURCHASE_CODE[product] ? "asset" : "expense";
  return { account, accountClass, normalSide: "D", chartTable: "purchases" };
}

// The property accounts of a sole trader's chart. A purchase on one is an
// expense, plant and cars among them, because no asset schedule reads it.
function propertyEntries() {
  return Object.values(PROPERTY_CHARTS).flatMap(({ sales, purchases }) => [
    ...Object.keys(sales).map(salesEntry),
    ...Object.keys(purchases).map((account) => ({ account, accountClass: "expense", normalSide: "D", chartTable: "purchases" })),
  ]);
}

// A balance sheet account's class from its side and what it feeds: a debit
// balance is an asset, a credit balance a liability, unless it is equity.
function balanceSheetEntry(account, normalSide, chartTable, frs102) {
  const accountClass = frs102?.concept === "Equity" ? "equity" : normalSide === "D" ? "asset" : "liability";
  return { account, accountClass, normalSide, chartTable };
}

function withPlacement(entry, placement) {
  const { frs102, frs105, note, asFound } = placement;
  const placed = { ...entry, frs102, frs105: frs105 ? { line: frs105, ...FRS_105_LINES[frs105] } : null };
  if (note) placed.note = note;
  if (asFound) placed.asFound = asFound;
  return placed;
}

function build(product, purchaseCodeMap) {
  const entries = new Map();
  const add = (entry) => entries.set(entry.account, entry);
  if (FIXED_ASSET_PRODUCTS.has(product)) {
    for (const account of Object.keys(OPENING_FIXED_ASSET_CLASSES)) add(balanceSheetEntry(account, "D", "assets"));
  }
  if (product === "ltd") {
    add(balanceSheetEntry(OPENING_INTANGIBLE_ACCOUNT, "D", "assets"));
    // Loans and finance leases due within one year take only the year end's
    // move; the next year opens them back on 2600 and 2620.
    add(balanceSheetEntry(LOANS_WITHIN_ONE_YEAR, "C", "liabilities", COMPANY_PLACEMENTS[LOANS_WITHIN_ONE_YEAR].frs102));
    for (const [account, { normalSide }] of Object.entries(OPENING_BALANCE_LINES)) {
      const placement = COMPANY_PLACEMENTS[account];
      if (!placement) throw new Error(`Opening balance account ${account} has no Company placement`);
      add(balanceSheetEntry(account, normalSide, placement.chartTable, placement.frs102));
    }
  }
  for (const account of tablesOf().bank[product]) {
    add(balanceSheetEntry(account, OPENING_BALANCE_LINES[account].normalSide, "bank"));
  }
  for (const account of tablesOf().sales[product]) add(salesEntry(account));
  for (const account of Object.keys(purchaseCodeMap)) add(purchaseEntry(product, purchaseCodeMap, account));
  if (product !== "ltd") {
    for (const entry of propertyEntries()) add(entry);
    return entries;
  }

  add(salesEntry(EXCHANGE_DIFFERENCES));
  for (const account of Object.keys(POSTING_ACCOUNTS)) {
    const { accountClass, normalSide } = COMPANY_PLACEMENTS[account] || {};
    if (!accountClass) throw new Error(`Posting account ${account} has no Company placement`);
    add({ account, accountClass, normalSide, chartTable: null });
  }
  for (const [account, entry] of entries) {
    const placement = COMPANY_PLACEMENTS[account];
    if (!placement) throw new Error(`Company account ${account} has no placement`);
    entries.set(account, withPlacement(entry, placement));
  }
  const unused = Object.keys(COMPANY_PLACEMENTS).filter((account) => !entries.has(account));
  if (unused.length > 0) throw new Error(`Company placements name accounts no chart declares: ${unused.join(", ")}`);
  return entries;
}

let built;
function builtTables() {
  const { purchaseCodeMap } = tablesOf();
  built ??= new Map(Object.keys(purchaseCodeMap).map((product) => [product, build(product, purchaseCodeMap[product])]));
  return built;
}

// The Welsh name of each account of the starting charts a new book is built
// from (NEW_BOOK_CHARTS in diya-gl-new-book.js), by product and account id.
// The English name stays the chart's accountMainDescription. Where an FRC
// taxonomy concept carries the same English caption, its Welsh label is used.
export const STANDARD_CHART_WELSH_NAMES = {
  bst: {
    4000: "Gwerthiannau",
    5000: "Cost gwerthiannau",
    5001: "Costau uniongyrchol",
    5101: "Costau gweithwyr",
    5200: "Costau safle",
    5400: "Atgyweirio a chynnal a chadw",
    5501: "Gweinyddu cyffredinol",
    5601: "Treuliau cerbydau modur",
    5600: "Teithio a chynhaliaeth",
    5500: "Hysbysebu",
    5800: "Ffioedd cyfreithiol a phroffesiynol",
    5803: "Llog a chostau cyllid",
    5801: "Dyledion drwg a ddilëwyd",
    5002: "Treuliau eraill",
    5900: "Prynu asedau sefydlog",
  },
  taxi: {
    4000: "Incwm o docynnau teithio",
    4001: "Incwm busnes arall",
    5100: "Tanwydd",
    5200: "Llogi car",
    5300: "Atgyweirio a chynnal a chadw",
    5400: "Treth ffordd ac yswiriant",
    5500: "Costau gweithwyr",
    5600: "Costau safle",
    5700: "Gweinyddu cyffredinol",
    5800: "Hysbysebu",
    5900: "Cyfreithiol a phroffesiynol",
    6000: "Llog",
    6100: "Costau banc",
    6200: "Treuliau eraill",
    7000: "Asedau sefydlog",
  },
  se: {
    4000: "Gwerthiannau Cynnyrch A",
    4001: "Gwerthiannau Cynnyrch B",
    4002: "Gwerthiannau Cynnyrch C",
    4003: "Incwm arall",
    4004: "Grantiau buddsoddi a dderbyniwyd",
    4005: "Dyledion drwg a ddilëwyd",
    5000: "Pryniannau ar ôl addasu stoc",
    5001: "Isgontractwyr",
    5002: "Costau gwerthiannau uniongyrchol eraill",
    5101: "Cyflogau a thâl",
    5201: "Rhent, ardrethi a phŵer y safle",
    5400: "Atgyweirio a chynnal a chadw",
    5501: "Treuliau gweinyddu cyffredinol",
    5601: "Treuliau cerbydau modur",
    5600: "Teithio, gwestai a chynhaliaeth",
    5500: "Hysbysebu a hyrwyddo",
    5800: "Ffioedd cyfreithiol a phroffesiynol",
    5801: "Treuliau eraill",
    5900: "Prynu asedau sefydlog",
    1200: "Cyfrif cyfredol",
    1220: "Cyfrif arian parod",
  },
  ltd: {
    4000: "Gwerthiannau Cynnyrch A",
    4001: "Gwerthiannau Cynnyrch B",
    4002: "Gwerthiannau Cynnyrch C",
    4003: "Incwm uniongyrchol arall",
    4004: "Grantiau a dderbyniwyd",
    4005: "Dyledion drwg a ddilëwyd",
    5000: "Deunyddiau / Stoc",
    5001: "Isgontractwyr",
    5002: "Costau uniongyrchol eraill",
    5100: "Cyflogau cyfarwyddwyr",
    5101: "Cyflogau gweithwyr",
    5200: "Safle",
    5201: "Golau, gwres a phŵer",
    5300: "Dosbarthu",
    5301: "Llogi offer",
    5400: "Atgyweirio a chynnal a chadw",
    5401: "Nwyddau traul",
    5500: "Hysbysebu",
    5501: "Gweinyddu cyffredinol (ffôn, post a deunydd ysgrifennu)",
    5502: "Adloniant busnes",
    5600: "Teithio a gwestai",
    5601: "Cerbydau modur",
    5700: "Yswiriant",
    5701: "Prydlesu",
    5800: "Cyfreithiol a phroffesiynol",
    5801: "Rhoddion elusennol",
    5802: "Ewyllys da a ddilëwyd",
    5900: "Prynu asedau sefydlog",
    1200: "Cyfrif cyfredol",
    1210: "Cyfrif cynilo",
    1220: "Cyfrif arian parod",
    1230: "Cyfrif cerdyn credyd",
  },
};

/**
 * The Welsh name of an account of a product's starting chart, or of a
 * property account, which a sole trader's chart adds.
 * @param {string} product - bst, taxi, se or ltd
 * @param {string} account
 * @returns {string|undefined} undefined for an account the starting chart does not carry
 */
export function standardChartWelshName(product, account) {
  if (!STANDARD_CHART_WELSH_NAMES[product]) {
    throw new Error(`Unknown product "${product}"; Welsh chart names cover ${Object.keys(STANDARD_CHART_WELSH_NAMES).join(", ")}`);
  }
  return STANDARD_CHART_WELSH_NAMES[product][account] ?? (product === "ltd" ? undefined : PROPERTY_ACCOUNT_WELSH_NAMES[account]);
}

/**
 * Every account a product's chart can declare, by account id: its class, its
 * normal side, the chart table a book declares it in (null for the accounts
 * the posting rules add), and for a Company account `frs102` (the FRS 102
 * concept it feeds) and `frs105` (the FRS 105 line it feeds), each null for an
 * account the published statements leave out.
 * @param {string} product - bst, taxi, se or ltd
 * @param {Object} [options]
 * @param {Object} [options.purchaseCodeMap] - the purchase code map a book's own chart resolves to (a Basic Sole Trader book kept on the Taxi Driver chart)
 * @returns {Map<string, Object>}
 */
export function accountClasses(product, { purchaseCodeMap } = {}) {
  const tables = builtTables();
  if (!tables.has(product)) throw new Error(`Unknown product "${product}"; account classes cover ${[...tables.keys()].join(", ")}`);
  if (purchaseCodeMap === undefined || purchaseCodeMap === tablesOf().purchaseCodeMap[product]) return tables.get(product);
  return build(product, purchaseCodeMap);
}

/**
 * The account classes of one book's chart, with the purchase code map its
 * declared chart resolves to.
 * @param {Object} book
 * @param {string} product - bst, taxi, se or ltd
 * @returns {Map<string, Object>}
 */
export function accountClassesOfBook(book, product) {
  if (product === "bst") return accountClasses(product, { purchaseCodeMap: resolveBstPurchaseCodeMap(book) });
  return accountClasses(product);
}
