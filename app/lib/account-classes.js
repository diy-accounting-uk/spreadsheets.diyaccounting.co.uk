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
// are the workbook's formulas, which the engine reproduces. The directors'
// loan account is the exception: it has the placement of the filed accounts,
// and its note names the workbook's.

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
} from "./scenario-extractor.js";
import { BANK_ACCOUNT_FILES } from "./ltd-layout.js";
import { MAPPING_TABLE } from "./ixbrl-accounts.js";
import { POSTING_ACCOUNTS } from "./posting-rules.js";
import { PROPERTY_ACCOUNT_WELSH_NAMES, PROPERTY_CHARTS } from "./property-accounts.js";
import { accountOfLongCode } from "./account-codes.js";

const company = (longCode) => accountOfLongCode("ltd", longCode);
const selfEmployed = (longCode) => accountOfLongCode("se", longCode);
const basicSoleTrader = (longCode) => accountOfLongCode("bst", longCode);
const taxiDriver = (longCode) => accountOfLongCode("taxi", longCode);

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
const OWED_TO_DIRECTORS = concept("AmountsOwedToDirectors", "WithinOneYear");
const CREDITORS_AFTER_ONE_YEAR = concept("Creditors", "AfterOneYear");
const OTHER_CREDITORS_WITHIN_ONE_YEAR = concept("OtherCreditors", "WithinOneYear");
const LOANS_WITHIN_ONE_YEAR = company("loans-due-within-one-year");
const SHARE_CAPITAL = concept("Equity", "ShareCapital");
const RETAINED_EARNINGS = concept("Equity", "RetainedEarningsAccumulatedLosses");
const TURNOVER = concept("TurnoverRevenue");
const COST_OF_SALES = concept("CostSales");
const ADMINISTRATIVE_EXPENSES = concept("AdministrativeExpenses");
const INTEREST_RECEIVABLE = concept("OtherInterestReceivableSimilarIncomeFinanceIncome");
const TAX_CHARGE = concept("TaxTaxCreditOnProfitOrLossOnOrdinaryActivities");
const DEFERRED_TAX = concept("DeferredTaxLiabilities");
const INTANGIBLE_ASSETS = concept("IntangibleAssets");

const DIRECTORS_LOAN_REPAYABLE_ON_DEMAND =
  "The directors' loan account has no term, so it is repayable on demand and the filed accounts show it in creditors due within one year (FRS 102 4.7, FRS 105 4.4); the workbook shows it in creditors due after more than one year (PubBalSht E29)";
const CAPITAL_RESERVES_IN_PROFIT_AND_LOSS =
  "The published shareholders' funds carry the capital reserves with no line of their own, and the filed profit and loss account reserve is shareholders' funds less share capital";
const WAGES_AND_DIVIDENDS_IN_TRADE_CREDITORS = "The published trade creditors carry the wages and dividends still owed";

// Each Company account: the FRS 102 concept and the FRS 105 line it feeds,
// and for a balance sheet account the chart table a book declares it in. An
// account the posting rules add, which no chart declares, states its class
// and side. `asFound` names where a filed concept of the same name would land
// in a book instead.
const COMPANY_PLACEMENTS = {
  [company("land-and-buildings")]: { chartTable: "assets", frs102: PPE, frs105: "fixedAssets" },
  [company("plant-and-machinery")]: { chartTable: "assets", frs102: PPE, frs105: "fixedAssets" },
  [company("fixtures-and-fittings")]: { chartTable: "assets", frs102: PPE, frs105: "fixedAssets" },
  [company("computer-equipment")]: { chartTable: "assets", frs102: PPE, frs105: "fixedAssets" },
  [company("motor-vehicles")]: { chartTable: "assets", frs102: PPE, frs105: "fixedAssets" },
  [company("land-and-buildings-depreciation")]: { accountClass: "asset", normalSide: "C", frs102: PPE, frs105: "fixedAssets" },
  [company("plant-and-machinery-depreciation")]: { accountClass: "asset", normalSide: "C", frs102: PPE, frs105: "fixedAssets" },
  [company("fixtures-and-fittings-depreciation")]: { accountClass: "asset", normalSide: "C", frs102: PPE, frs105: "fixedAssets" },
  [company("computer-equipment-depreciation")]: { accountClass: "asset", normalSide: "C", frs102: PPE, frs105: "fixedAssets" },
  [company("motor-vehicles-depreciation")]: { accountClass: "asset", normalSide: "C", frs102: PPE, frs105: "fixedAssets" },
  [company("intangible-assets")]: { chartTable: "assets", frs102: INTANGIBLE_ASSETS, frs105: "fixedAssets" },
  [company("intangible-assets-amortisation")]: { accountClass: "asset", normalSide: "C", frs102: INTANGIBLE_ASSETS, frs105: "fixedAssets" },
  [company("stock")]: { chartTable: "assets", frs102: STOCK, frs105: "currentAssets" },
  [company("trade-debtors")]: { chartTable: "assets", frs102: DEBTORS, frs105: "currentAssets" },
  [company("doubtful-debts-provision")]: {
    chartTable: "assets",
    frs102: DEBTORS,
    frs105: "currentAssets",
    note: "The doubtful debts provision nets against trade debtors on TrialBalance row 20 (PubBalSht E11)",
  },
  [company("prepayments-and-accrued-income")]: {
    chartTable: "assets",
    frs102: PREPAYMENTS_ACCRUED_INCOME,
    frs105: "prepaymentsAccruedIncome",
  },
  [company("long-term-debtors")]: { chartTable: "assets", frs102: DEBTORS_AFTER_ONE_YEAR, frs105: "currentAssets" },
  [company("share-capital-not-paid")]: {
    chartTable: "assets",
    frs102: FRS_105_LINES.calledUpShareCapitalNotPaid,
    frs105: "calledUpShareCapitalNotPaid",
  },
  [company("current-account")]: { chartTable: "bank", frs102: CASH, frs105: "currentAssets" },
  [company("savings-account")]: { chartTable: "bank", frs102: CASH, frs105: "currentAssets" },
  [company("cash-account")]: { chartTable: "bank", frs102: CASH, frs105: "currentAssets" },
  [company("credit-card-account")]: { chartTable: "bank", frs102: CASH, frs105: "currentAssets" },
  "bank-transfers": { accountClass: "asset", normalSide: "D", frs102: CASH, frs105: "currentAssets" },
  [company("trade-creditors")]: { chartTable: "liabilities", frs102: TRADE_CREDITORS, frs105: "creditorsWithinOneYear" },
  [company("net-wages-due")]: {
    chartTable: "liabilities",
    frs102: TRADE_CREDITORS,
    frs105: "creditorsWithinOneYear",
    note: WAGES_AND_DIVIDENDS_IN_TRADE_CREDITORS,
  },
  [company("wage-deductions-due")]: {
    chartTable: "liabilities",
    frs102: TRADE_CREDITORS,
    frs105: "creditorsWithinOneYear",
    note: WAGES_AND_DIVIDENDS_IN_TRADE_CREDITORS,
  },
  [company("pension-contributions-due")]: {
    chartTable: "liabilities",
    frs102: TRADE_CREDITORS,
    frs105: "creditorsWithinOneYear",
    note: WAGES_AND_DIVIDENDS_IN_TRADE_CREDITORS,
  },
  [company("dividends")]: {
    chartTable: "capital",
    frs102: TRADE_CREDITORS,
    frs105: "creditorsWithinOneYear",
    note: WAGES_AND_DIVIDENDS_IN_TRADE_CREDITORS,
  },
  [company("vat-liability")]: { chartTable: "liabilities", frs102: TAXATION_SOCIAL_SECURITY, frs105: "creditorsWithinOneYear" },
  [company("paye-and-ni-liability")]: { chartTable: "liabilities", frs102: TAXATION_SOCIAL_SECURITY, frs105: "creditorsWithinOneYear" },
  [company("cis-liability")]: { chartTable: "liabilities", frs102: TAXATION_SOCIAL_SECURITY, frs105: "creditorsWithinOneYear" },
  [company("corporation-tax-liability")]: { chartTable: "liabilities", frs102: CORPORATION_TAX, frs105: "creditorsWithinOneYear" },
  [company("accruals-and-deferred-income")]: { chartTable: "liabilities", frs102: ACCRUED_LIABILITIES, frs105: "accrualsDeferredIncome" },
  [company("provisions-for-liabilities")]: {
    chartTable: "liabilities",
    frs102: FRS_105_LINES.provisionsForLiabilities,
    frs105: "provisionsForLiabilities",
  },
  [company("deferred-tax")]: {
    chartTable: "liabilities",
    frs102: DEFERRED_TAX,
    frs105: "provisionsForLiabilities",
    note: `A micro-entity does not recognise deferred tax (FRS 105 24.7), so ${company("deferred-tax")} is nil in FRS 105 accounts`,
  },
  [company("directors-loan-account")]: {
    chartTable: "liabilities",
    frs102: OWED_TO_DIRECTORS,
    frs105: "creditorsWithinOneYear",
    note: DIRECTORS_LOAN_REPAYABLE_ON_DEMAND,
  },
  [company("long-term-creditors")]: { chartTable: "liabilities", frs102: CREDITORS_AFTER_ONE_YEAR, frs105: "creditorsAfterOneYear" },
  [company("loans-due-within-one-year")]: {
    chartTable: "liabilities",
    frs102: OTHER_CREDITORS_WITHIN_ONE_YEAR,
    frs105: "creditorsWithinOneYear",
  },
  [company("finance-lease-liabilities")]: { chartTable: "liabilities", frs102: CREDITORS_AFTER_ONE_YEAR, frs105: "creditorsAfterOneYear" },
  [company("share-capital")]: { chartTable: "capital", frs102: SHARE_CAPITAL, frs105: "calledUpShareCapital" },
  [company("retained-earnings")]: { chartTable: "capital", frs102: RETAINED_EARNINGS, frs105: "profitAndLossAccount" },
  [company("capital-reserves")]: {
    chartTable: "capital",
    frs102: RETAINED_EARNINGS,
    frs105: "profitAndLossAccount",
    note: CAPITAL_RESERVES_IN_PROFIT_AND_LOSS,
  },
  "dividends-declared": { accountClass: "equity", normalSide: "D", frs102: RETAINED_EARNINGS, frs105: "profitAndLossAccount" },

  [company("sales-product-a")]: { frs102: TURNOVER, frs105: "turnover" },
  [company("sales-product-b")]: { frs102: TURNOVER, frs105: "turnover" },
  [company("sales-product-c")]: { frs102: TURNOVER, frs105: "turnover" },
  [company("other-income")]: {
    frs102: TURNOVER,
    frs105: "turnover",
    asFound: `A filed other operating income posts to ${company("other-income")}; the published turnover (TrialBalance row 56) takes ${company("other-income")}`,
  },
  [company("investment-grants-received")]: {
    frs102: TURNOVER,
    frs105: "turnover",
    note: "The published turnover adds the grants received (PubP&L F8 into F9)",
  },
  [company("bad-debts-written-off")]: { frs102: ADMINISTRATIVE_EXPENSES, frs105: "otherCharges" },
  [company("fixed-asset-sales")]: {
    frs102: ADMINISTRATIVE_EXPENSES,
    frs105: "otherCharges",
    asFound: `A filed gain on disposal posts to ${company("fixed-asset-sales")}; the asset schedule sets the proceeds against the loss on disposal, which the published profit and loss shows within administrative expenses`,
    note: "Proceeds the asset schedule does not take stay on TrialBalance row 17, inside fixed assets",
  },
  [company("exchange-differences")]: {
    chartTable: "sales",
    frs102: ADMINISTRATIVE_EXPENSES,
    frs105: "otherCharges",
    note: "Exchange gains and losses reach the trial balance by journal alone (TrialBalance row 63), and the published profit and loss shows them with bank charges",
  },
  "interest-received": { accountClass: "income", normalSide: "C", frs102: INTEREST_RECEIVABLE, frs105: "otherIncome" },
  [company("stock-and-materials")]: { frs102: COST_OF_SALES, frs105: "rawMaterials" },
  "stock-movement": { accountClass: "expense", normalSide: "D", frs102: COST_OF_SALES, frs105: "rawMaterials" },
  [company("subcontractors")]: {
    frs102: COST_OF_SALES,
    frs105: "otherCharges",
    asFound: `A filed other external charges posts to ${company("subcontractors")}; the published cost of sales (TrialBalance row 61) takes ${company("subcontractors")}, and the micro-entity format has no line for it`,
  },
  [company("other-direct-costs")]: { frs102: COST_OF_SALES, frs105: "otherCharges" },
  [company("directors-wages")]: { frs102: ADMINISTRATIVE_EXPENSES, frs105: "staffCosts" },
  [company("casual-wages")]: { frs102: ADMINISTRATIVE_EXPENSES, frs105: "staffCosts" },
  "paye-wages": { accountClass: "expense", normalSide: "D", frs102: ADMINISTRATIVE_EXPENSES, frs105: "staffCosts" },
  "directors-paye-wages": { accountClass: "expense", normalSide: "D", frs102: ADMINISTRATIVE_EXPENSES, frs105: "staffCosts" },
  "employers-ni": { accountClass: "expense", normalSide: "D", frs102: ADMINISTRATIVE_EXPENSES, frs105: "staffCosts" },
  "employers-pension": { accountClass: "expense", normalSide: "D", frs102: ADMINISTRATIVE_EXPENSES, frs105: "staffCosts" },
  "directors-employers-pension": { accountClass: "expense", normalSide: "D", frs102: ADMINISTRATIVE_EXPENSES, frs105: "staffCosts" },
  "statutory-pay-recovered": { accountClass: "expense", normalSide: "C", frs102: ADMINISTRATIVE_EXPENSES, frs105: "staffCosts" },
  [company("rent-and-rates")]: { frs102: ADMINISTRATIVE_EXPENSES, frs105: "otherCharges" },
  [company("light-and-heat")]: { frs102: ADMINISTRATIVE_EXPENSES, frs105: "otherCharges" },
  [company("distribution-and-transport")]: { frs102: ADMINISTRATIVE_EXPENSES, frs105: "otherCharges" },
  [company("equipment-hire")]: { frs102: ADMINISTRATIVE_EXPENSES, frs105: "otherCharges" },
  [company("repairs-and-maintenance")]: { frs102: ADMINISTRATIVE_EXPENSES, frs105: "otherCharges" },
  [company("consumable-materials")]: { frs102: ADMINISTRATIVE_EXPENSES, frs105: "otherCharges" },
  [company("advertising")]: { frs102: ADMINISTRATIVE_EXPENSES, frs105: "otherCharges" },
  [company("telephone-postage-and-stationery")]: { frs102: ADMINISTRATIVE_EXPENSES, frs105: "otherCharges" },
  [company("business-entertainment")]: { frs102: ADMINISTRATIVE_EXPENSES, frs105: "otherCharges" },
  [company("travel-and-hotels")]: { frs102: ADMINISTRATIVE_EXPENSES, frs105: "otherCharges" },
  [company("motor-expenses")]: { frs102: ADMINISTRATIVE_EXPENSES, frs105: "otherCharges" },
  [company("insurance")]: { frs102: ADMINISTRATIVE_EXPENSES, frs105: "otherCharges" },
  [company("leasing-charges")]: { frs102: ADMINISTRATIVE_EXPENSES, frs105: "otherCharges" },
  [company("legal-and-professional")]: { frs102: ADMINISTRATIVE_EXPENSES, frs105: "otherCharges" },
  [company("charitable-donations")]: { frs102: ADMINISTRATIVE_EXPENSES, frs105: "otherCharges" },
  [company("goodwill-written-off")]: { frs102: ADMINISTRATIVE_EXPENSES, frs105: "depreciation" },
  [company("interest-payable")]: {
    frs102: ADMINISTRATIVE_EXPENSES,
    frs105: "otherCharges",
    asFound: `A filed interest payable posts to ${company("interest-payable")}; the Company chart codes ${company("interest-payable")} to the legal and professional column, so the published profit and loss shows loan interest within administrative expenses and not as interest payable`,
  },
  [company("fixed-asset-purchases")]: { frs102: PPE_ADDITIONS, frs105: "fixedAssets" },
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

// A sale on bad-debts-written-off is a debt written off: every product books it as a credit
// note on that sales account, and the expense it raises is a bad debt.
const BAD_DEBTS_WRITTEN_OFF = company("bad-debts-written-off");

// The Company's income account no sales column takes: exchange gains and
// losses, which only a journal posts to.
const EXCHANGE_DIFFERENCES = company("exchange-differences");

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

function build(product) {
  const purchaseCodeMap = tablesOf().purchaseCodeMap[product];
  const entries = new Map();
  const add = (entry) => entries.set(entry.account, entry);
  if (FIXED_ASSET_PRODUCTS.has(product)) {
    for (const account of Object.keys(OPENING_FIXED_ASSET_CLASSES)) add(balanceSheetEntry(account, "D", "assets"));
  }
  if (product === "ltd") {
    add(balanceSheetEntry(OPENING_INTANGIBLE_ACCOUNT, "D", "assets"));
    // Loans and finance leases due within one year take only the year end's
    // move; the next year opens them back on long-term-creditors and finance-lease-liabilities.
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
  built ??= new Map(Object.keys(tablesOf().purchaseCodeMap).map((product) => [product, build(product)]));
  return built;
}

// The Welsh name of each account of the starting charts a new book is built
// from (NEW_BOOK_CHARTS in diya-gl-new-book.js), by product and account id.
// The English name stays the chart's accountMainDescription. Where an FRC
// taxonomy concept carries the same English caption, its Welsh label is used.
export const STANDARD_CHART_WELSH_NAMES = {
  bst: {
    [basicSoleTrader("sales-product-a")]: "Gwerthiannau",
    [basicSoleTrader("stock-and-materials")]: "Cost gwerthiannau",
    [basicSoleTrader("direct-costs")]: "Costau uniongyrchol",
    [basicSoleTrader("employee-costs")]: "Costau gweithwyr",
    [basicSoleTrader("premises-costs")]: "Costau safle",
    [basicSoleTrader("repairs-and-maintenance")]: "Atgyweirio a chynnal a chadw",
    [basicSoleTrader("general-admin")]: "Gweinyddu cyffredinol",
    [basicSoleTrader("motor-expenses")]: "Treuliau cerbydau modur",
    [basicSoleTrader("travel-and-hotels")]: "Teithio a chynhaliaeth",
    [basicSoleTrader("advertising")]: "Hysbysebu",
    [basicSoleTrader("legal-and-professional")]: "Ffioedd cyfreithiol a phroffesiynol",
    [basicSoleTrader("interest-payable")]: "Llog a chostau cyllid",
    [basicSoleTrader("bad-debts-expense")]: "Dyledion drwg a ddilëwyd",
    [basicSoleTrader("other-expenses")]: "Treuliau eraill",
    [basicSoleTrader("fixed-asset-purchases")]: "Prynu asedau sefydlog",
  },
  taxi: {
    [taxiDriver("fares")]: "Incwm o docynnau teithio",
    [taxiDriver("other-business-income")]: "Incwm busnes arall",
    [taxiDriver("fuel")]: "Tanwydd",
    [taxiDriver("car-hire")]: "Llogi car",
    [taxiDriver("repairs-and-maintenance")]: "Atgyweirio a chynnal a chadw",
    [taxiDriver("road-tax-and-insurance")]: "Treth ffordd ac yswiriant",
    [taxiDriver("employee-costs")]: "Costau gweithwyr",
    [taxiDriver("premises-costs")]: "Costau safle",
    [taxiDriver("general-admin")]: "Gweinyddu cyffredinol",
    [taxiDriver("advertising")]: "Hysbysebu",
    [taxiDriver("legal-and-professional")]: "Cyfreithiol a phroffesiynol",
    [taxiDriver("interest-payable")]: "Llog",
    [taxiDriver("bank-charges")]: "Costau banc",
    [taxiDriver("other-expenses")]: "Treuliau eraill",
    [taxiDriver("fixed-asset-purchases")]: "Asedau sefydlog",
  },
  se: {
    [selfEmployed("sales-product-a")]: "Gwerthiannau Cynnyrch A",
    [selfEmployed("sales-product-b")]: "Gwerthiannau Cynnyrch B",
    [selfEmployed("sales-product-c")]: "Gwerthiannau Cynnyrch C",
    [selfEmployed("other-income")]: "Incwm arall",
    [selfEmployed("investment-grants-received")]: "Grantiau buddsoddi a dderbyniwyd",
    [selfEmployed("bad-debts-written-off")]: "Dyledion drwg a ddilëwyd",
    [selfEmployed("stock-and-materials")]: "Pryniannau ar ôl addasu stoc",
    [selfEmployed("subcontractors")]: "Isgontractwyr",
    [selfEmployed("other-direct-costs")]: "Costau gwerthiannau uniongyrchol eraill",
    [selfEmployed("wages-and-salaries")]: "Cyflogau a thâl",
    [selfEmployed("premises-costs")]: "Rhent, ardrethi a phŵer y safle",
    [selfEmployed("repairs-and-maintenance")]: "Atgyweirio a chynnal a chadw",
    [selfEmployed("general-admin")]: "Treuliau gweinyddu cyffredinol",
    [selfEmployed("motor-expenses")]: "Treuliau cerbydau modur",
    [selfEmployed("travel-and-hotels")]: "Teithio, gwestai a chynhaliaeth",
    [selfEmployed("advertising")]: "Hysbysebu a hyrwyddo",
    [selfEmployed("legal-and-professional")]: "Ffioedd cyfreithiol a phroffesiynol",
    [selfEmployed("other-expenses")]: "Treuliau eraill",
    [selfEmployed("fixed-asset-purchases")]: "Prynu asedau sefydlog",
    [selfEmployed("current-account")]: "Cyfrif cyfredol",
    [selfEmployed("cash-account")]: "Cyfrif arian parod",
  },
  ltd: {
    [company("sales-product-a")]: "Gwerthiannau Cynnyrch A",
    [company("sales-product-b")]: "Gwerthiannau Cynnyrch B",
    [company("sales-product-c")]: "Gwerthiannau Cynnyrch C",
    [company("other-income")]: "Incwm uniongyrchol arall",
    [company("investment-grants-received")]: "Grantiau a dderbyniwyd",
    [company("bad-debts-written-off")]: "Dyledion drwg a ddilëwyd",
    [company("stock-and-materials")]: "Deunyddiau / Stoc",
    [company("subcontractors")]: "Isgontractwyr",
    [company("other-direct-costs")]: "Costau uniongyrchol eraill",
    [company("directors-wages")]: "Cyflogau cyfarwyddwyr",
    [company("casual-wages")]: "Cyflogau gweithwyr",
    [company("rent-and-rates")]: "Safle",
    [company("light-and-heat")]: "Golau, gwres a phŵer",
    [company("distribution-and-transport")]: "Dosbarthu",
    [company("equipment-hire")]: "Llogi offer",
    [company("repairs-and-maintenance")]: "Atgyweirio a chynnal a chadw",
    [company("consumable-materials")]: "Nwyddau traul",
    [company("advertising")]: "Hysbysebu",
    [company("telephone-postage-and-stationery")]: "Gweinyddu cyffredinol (ffôn, post a deunydd ysgrifennu)",
    [company("business-entertainment")]: "Adloniant busnes",
    [company("travel-and-hotels")]: "Teithio a gwestai",
    [company("motor-expenses")]: "Cerbydau modur",
    [company("insurance")]: "Yswiriant",
    [company("leasing-charges")]: "Prydlesu",
    [company("legal-and-professional")]: "Cyfreithiol a phroffesiynol",
    [company("charitable-donations")]: "Rhoddion elusennol",
    [company("goodwill-written-off")]: "Ewyllys da a ddilëwyd",
    [company("fixed-asset-purchases")]: "Prynu asedau sefydlog",
    [company("current-account")]: "Cyfrif cyfredol",
    [company("savings-account")]: "Cyfrif cynilo",
    [company("cash-account")]: "Cyfrif arian parod",
    [company("credit-card-account")]: "Cyfrif cerdyn credyd",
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
  return (
    STANDARD_CHART_WELSH_NAMES[product][account] ??
    (product === "bst" ? STANDARD_CHART_WELSH_NAMES.taxi[account] : undefined) ??
    (product === "ltd" ? undefined : PROPERTY_ACCOUNT_WELSH_NAMES[account])
  );
}

/**
 * Every account a product's chart can declare, by account id: its class, its
 * normal side, the chart table a book declares it in (null for the accounts
 * the posting rules add), and for a Company account `frs102` (the FRS 102
 * concept it feeds) and `frs105` (the FRS 105 line it feeds), each null for an
 * account the published statements leave out.
 * @param {string} product - bst, taxi, se or ltd
 * @returns {Map<string, Object>}
 */
export function accountClasses(product) {
  const tables = builtTables();
  if (!tables.has(product)) throw new Error(`Unknown product "${product}"; account classes cover ${[...tables.keys()].join(", ")}`);
  return tables.get(product);
}
