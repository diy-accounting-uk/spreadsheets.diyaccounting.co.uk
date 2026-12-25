// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// ixbrl-accounts.js — turns the facts ixbrl-reader.js reads into the accounts
// figures a form and the accounts builders take: balance sheet and profit and
// loss for the current and prior year, the fixed asset note, the micro-entity
// lines, and the facts about the company the file states about itself.
//
// Every concept is matched by its FRC local name and, where it needs one, a
// dimension and member (also by local name), never by prefix or by the suite's
// date, so a file on the 2022 suite and one on the 2026 suite read the same.
// MAPPING_TABLE is the one list of what is mapped and where it lands in the
// summary book (ixbrl-summary-book.js); a fact the table does not name goes
// to the unmapped list, marked with whether the suite the file declares
// defines its name, when the caller passes the lists (frc-suite-concepts-node.js).

import { accountOfLongCode } from "./account-codes.js";
import { readIxbrl, IxbrlError } from "./ixbrl-reader.js";

export { IxbrlError };

const MATURITY = "MaturitiesOrExpirationPeriodsDimension";
const CURRENT_INSTRUMENT = "FinancialInstrumentCurrentNon-currentDimension";
const EQUITY_CLASS = "EquityClassesDimension";
const PPE_CLASS = "PropertyPlantEquipmentClassesDimension";

// The spellings of a balance due within one year and after one year: the maturity member, the
// financial instrument member the FRC suite gives current and non-current items, or both together.
const WITHIN_ONE_YEAR = [
  { [MATURITY]: "WithinOneYear" },
  { [CURRENT_INSTRUMENT]: "CurrentFinancialInstruments", [MATURITY]: "WithinOneYear" },
  { [CURRENT_INSTRUMENT]: "CurrentFinancialInstruments" },
];
const AFTER_ONE_YEAR = [
  { [MATURITY]: "AfterOneYear" },
  { [CURRENT_INSTRUMENT]: "Non-currentFinancialInstruments", [MATURITY]: "AfterOneYear" },
  { [CURRENT_INSTRUMENT]: "Non-currentFinancialInstruments" },
];
const NO_MATURITY = {};

// The headings that make up the fixed assets on the balance sheet.
const FIXED_ASSET_HEADINGS = ["IntangibleAssets", "PropertyPlantEquipment", "InvestmentProperty", "InvestmentsFixedAssets"];

export const FIXED_ASSET_CLASSES = ["landBuildings", "plantMachinery", "furnitureFittings", "computerEquipment", "motorVehicles"];

const PPE_MEMBER = {
  LandBuildings: "landBuildings",
  PlantMachinery: "plantMachinery",
  FurnitureFittings: "furnitureFittings",
  ComputerEquipment: "computerEquipment",
  MotorVehicles: "motorVehicles",
};

// The diya-gl account each fixed asset class posts to.
export const FIXED_ASSET_ACCOUNTS = {
  landBuildings: accountOfLongCode("ltd", "land-and-buildings"),
  plantMachinery: accountOfLongCode("ltd", "plant-and-machinery"),
  furnitureFittings: accountOfLongCode("ltd", "fixtures-and-fittings"),
  computerEquipment: accountOfLongCode("ltd", "computer-equipment"),
  motorVehicles: accountOfLongCode("ltd", "motor-vehicles"),
};

const FIXED_ASSET_ACCOUNT_RANGE = `${FIXED_ASSET_ACCOUNTS.landBuildings}-${FIXED_ASSET_ACCOUNTS.motorVehicles}`;

const NATURE_NOTE = "micro-entity and Format 2 profit and loss";

/**
 * The mapping, one row per concept and member the reader maps. `figure` is
 * the name the forms and builders use; `account` is where the summary book
 * posts it ("-" where the figure is a check or is not posted).
 */
export const MAPPING_TABLE = [
  {
    concept: "FixedAssets",
    figure: "fixedAssets",
    account: FIXED_ASSET_ACCOUNT_RANGE,
    note: `by class from the note; ${FIXED_ASSET_ACCOUNTS.plantMachinery} when the file has no note`,
  },
  ...FIXED_ASSET_HEADINGS.map((concept) => ({
    concept,
    figure: "fixedAssets",
    account: FIXED_ASSET_ACCOUNT_RANGE,
    note: "added with the other fixed asset headings when the file states no fixed assets total",
  })),
  {
    concept: "PropertyPlantEquipmentGrossCost",
    dimension: PPE_CLASS,
    figure: "fixedAssetNote.costAtStart",
    account: FIXED_ASSET_ACCOUNT_RANGE,
  },
  {
    concept: "AdditionsOtherThanThroughBusinessCombinationsPropertyPlantEquipment",
    dimension: PPE_CLASS,
    figure: "fixedAssetNote.additions",
    account: accountOfLongCode("ltd", "fixed-asset-purchases"),
  },
  { concept: "DisposalsPropertyPlantEquipment", dimension: PPE_CLASS, figure: "fixedAssetNote.disposals", account: "-" },
  {
    concept: "AccumulatedDepreciationImpairmentPropertyPlantEquipment",
    dimension: PPE_CLASS,
    figure: "fixedAssetNote.depreciationAtStart",
    account: FIXED_ASSET_ACCOUNT_RANGE,
  },
  {
    concept: "IncreaseFromDepreciationChargeForYearPropertyPlantEquipment",
    dimension: PPE_CLASS,
    figure: "fixedAssetNote.depreciationCharge",
    account: "depreciationRate",
  },
  {
    concept: "DisposalsDecreaseInDepreciationImpairmentPropertyPlantEquipment",
    dimension: PPE_CLASS,
    figure: "fixedAssetNote.depreciationOnDisposals",
    account: "-",
  },
  { concept: "TotalInventories", figure: "stocks", account: accountOfLongCode("ltd", "stock") },
  { concept: "Debtors", figure: "debtors", account: accountOfLongCode("ltd", "trade-debtors"), note: "within one year, or on no maturity" },
  {
    concept: "PrepaymentsAccruedIncomeNotExpressedWithinCurrentAssetSubtotal",
    figure: "prepaymentsAccruedIncome",
    account: accountOfLongCode("ltd", "trade-debtors"),
    note: "a heading outside current assets, which net current assets take in",
  },
  {
    concept: "CalledUpShareCapitalNotPaidNotExpressedAsCurrentAsset",
    figure: "calledUpShareCapitalNotPaid",
    account: accountOfLongCode("ltd", "trade-debtors"),
    note: "a heading outside current assets, which total assets less current liabilities take in",
  },
  { concept: "CashBankOnHand", figure: "cashAtBank", account: accountOfLongCode("ltd", "current-account") },
  {
    concept: "CurrentAssets",
    figure: "currentAssets",
    account: "-",
    note: `a check; the part no line explains posts to ${accountOfLongCode("ltd", "current-account")}`,
  },
  {
    concept: "TradeCreditorsTradePayables",
    figure: "tradeCreditors",
    account: accountOfLongCode("ltd", "trade-creditors"),
    note: "within one year",
  },
  { concept: "CorporationTaxPayable", figure: "corporationTax", account: accountOfLongCode("ltd", "corporation-tax-liability") },
  {
    concept: "OtherCreditors",
    figure: "otherCreditors",
    account: accountOfLongCode("ltd", "trade-creditors"),
    note: "within one year; posts as a trade creditor, which the balance sheet shows within one year",
  },
  {
    concept: "AccruedLiabilitiesNotExpressedWithinCreditorsSubtotal",
    figure: "accrualsDeferredIncome",
    account: accountOfLongCode("ltd", "trade-creditors"),
    note: "a heading outside the creditors, which net assets take off; posts as a trade creditor",
  },
  {
    concept: "TaxationSocialSecurityPayable",
    figure: "taxationSocialSecurity",
    account: accountOfLongCode("ltd", "trade-creditors"),
    note: "within one year; less the corporation tax when the creditors within one year count it as the total that includes the corporation tax",
  },
  {
    concept: "OtherTaxationSocialSecurityPayable",
    figure: "taxationSocialSecurity",
    account: accountOfLongCode("ltd", "trade-creditors"),
    note: "within one year; read when TaxationSocialSecurityPayable is absent",
  },
  {
    concept: "AccruedLiabilities",
    dimension: CURRENT_INSTRUMENT,
    member: "CurrentFinancialInstruments",
    figure: "accruals",
    account: accountOfLongCode("ltd", "trade-creditors"),
    note: "within one year: CurrentFinancialInstruments, WithinOneYear (a UK GAAP file's accruals within one year), or both",
  },
  {
    concept: "AccruedLiabilitiesDeferredIncome",
    dimension: MATURITY,
    member: "WithinOneYear",
    figure: "accruals",
    account: accountOfLongCode("ltd", "trade-creditors"),
    note: "within one year; read when AccruedLiabilities is absent",
  },
  {
    concept: "AccruedLiabilitiesDeferredIncome",
    dimension: MATURITY,
    member: "AfterOneYear",
    figure: "creditorsAfterOneYear",
    account: accountOfLongCode("ltd", "long-term-creditors"),
    note: "added with the bank loans after one year when the file states no creditors after one year",
  },
  {
    concept: "AccruedLiabilitiesDeferredIncome",
    figure: "accrualsDeferredIncome",
    account: accountOfLongCode("ltd", "trade-creditors"),
    note: "on no maturity, the heading outside the creditors when the stated net assets take it off; otherwise unmapped",
  },
  {
    concept: "BankBorrowingsOverdrafts",
    dimension: MATURITY,
    member: "WithinOneYear",
    figure: "bankLoansOverdrafts",
    account: accountOfLongCode("ltd", "trade-creditors"),
    note: "within one year, or on no maturity",
  },
  {
    concept: "BankBorrowingsOverdrafts",
    dimension: MATURITY,
    member: "AfterOneYear",
    figure: "bankLoansAfterOneYear",
    account: accountOfLongCode("ltd", "long-term-creditors"),
    note: "a part of creditorsAfterOneYear, which states it",
  },
  {
    concept: "Creditors",
    dimension: MATURITY,
    member: "WithinOneYear",
    figure: "creditorsWithinOneYear",
    account: "-",
    note: `a check; within one year: WithinOneYear, CurrentFinancialInstruments or both, or no maturity when the stated net current assets (or total assets less current liabilities) agree; the part no line explains posts to ${accountOfLongCode("ltd", "trade-creditors")}`,
  },
  {
    concept: "Creditors",
    dimension: MATURITY,
    member: "AfterOneYear",
    figure: "creditorsAfterOneYear",
    account: accountOfLongCode("ltd", "long-term-creditors"),
    note: "after one year: AfterOneYear, Non-currentFinancialInstruments or both",
  },
  {
    concept: "ProvisionsForLiabilitiesBalanceSheetSubtotal",
    figure: "provisionsForLiabilities",
    account: accountOfLongCode("ltd", "long-term-creditors"),
    note: "a line of its own, which net assets take off; posts with the creditors after one year",
  },
  {
    concept: "Equity",
    dimension: EQUITY_CLASS,
    member: "ShareCapital",
    figure: "calledUpShareCapital",
    account: accountOfLongCode("ltd", "share-capital"),
  },
  {
    concept: "Equity",
    dimension: EQUITY_CLASS,
    member: "RetainedEarningsAccumulatedLosses",
    figure: "profitAndLossAccount",
    account: accountOfLongCode("ltd", "retained-earnings"),
  },
  {
    concept: "Equity",
    dimension: EQUITY_CLASS,
    member: "*",
    figure: "profitAndLossAccount",
    account: accountOfLongCode("ltd", "capital-reserves"),
    note: "other reserves, added and named",
  },
  { concept: "Equity", figure: "capitalAndReserves", account: "-", note: "a check" },
  { concept: "NetAssetsLiabilities", figure: "netAssets", account: "-", note: "a check" },
  { concept: "NetCurrentAssetsLiabilities", figure: "netCurrentAssets", account: "-", note: "a check" },
  { concept: "TotalAssetsLessCurrentLiabilities", figure: "totalAssetsLessCurrentLiabilities", account: "-", note: "a check" },
  { concept: "TurnoverRevenue", figure: "turnover", account: accountOfLongCode("ltd", "sales-product-a") },
  { concept: "CostSales", figure: "costOfSales", account: accountOfLongCode("ltd", "stock-and-materials") },
  {
    concept: "AdministrativeExpenses",
    figure: "administrativeExpenses",
    account: accountOfLongCode("ltd", "telephone-postage-and-stationery"),
  },
  {
    concept: "DistributionCosts",
    figure: "distributionCosts",
    account: accountOfLongCode("ltd", "telephone-postage-and-stationery"),
    note: "Format 1 profit and loss; the ltd chart has no distribution heading, so it posts with the administrative expenses",
  },
  {
    concept: "OtherOperatingIncomeFormat1",
    figure: "otherOperatingIncomeFormat1",
    account: accountOfLongCode("ltd", "other-income"),
    note: "Format 1 profit and loss, below the gross profit",
  },
  {
    concept: "OtherInterestReceivableSimilarIncomeFinanceIncome",
    figure: "interestReceivable",
    account: accountOfLongCode("ltd", "current-account"),
    note: "a receipt coded K",
  },
  {
    concept: "InterestPayableSimilarChargesFinanceCosts",
    figure: "interestPayable",
    account: accountOfLongCode("ltd", "interest-payable"),
    note: "the ltd book's loan interest account",
  },
  { concept: "TaxTaxCreditOnProfitOrLossOnOrdinaryActivities", figure: "tax", account: "-", note: "not posted; diya-gl works the tax" },
  { concept: "GrossProfitLoss", figure: "grossProfit", account: "-", note: "a check" },
  { concept: "OperatingProfitLoss", figure: "operatingProfit", account: "-", note: "a check" },
  { concept: "ProfitLossOnOrdinaryActivitiesBeforeTax", figure: "profitBeforeTax", account: "-", note: "a check" },
  { concept: "ProfitLoss", figure: "profit", account: "-", note: "a check" },
  {
    concept: "OtherOperatingIncomeFormat2",
    figure: "otherOperatingIncome",
    account: accountOfLongCode("ltd", "other-income"),
    note: NATURE_NOTE,
  },
  {
    concept: "OtherOperatingIncome",
    figure: "otherOperatingIncome",
    account: accountOfLongCode("ltd", "other-income"),
    note: `${NATURE_NOTE}; read when the Format 2 name is absent`,
  },
  {
    concept: "IncreaseDecreaseInStocksInventoriesFinishedGoodsWorkInProgress",
    figure: "changeInStocks",
    account: "-",
    note: `Format 2 profit and loss; not posted, the stock movement of the balance sheets already moves ${accountOfLongCode("ltd", "stock")} and ${accountOfLongCode("ltd", "stock-and-materials")}, and a difference is listed`,
  },
  {
    concept: "OwnWorkCapitalised",
    figure: "ownWorkCapitalised",
    account: accountOfLongCode("ltd", "other-income"),
    note: "Format 2 profit and loss",
  },
  {
    concept: "RawMaterialsConsumablesUsed",
    figure: "rawMaterialsConsumables",
    account: accountOfLongCode("ltd", "stock-and-materials"),
    note: NATURE_NOTE,
  },
  {
    concept: "OtherExternalCharges",
    figure: "otherExternalCharges",
    account: accountOfLongCode("ltd", "subcontractors"),
    note: "Format 2 profit and loss; the sub-contractors account",
  },
  {
    concept: "StaffCostsEmployeeBenefitsExpense",
    figure: "staffCosts",
    account: accountOfLongCode("ltd", "casual-wages"),
    note: `${NATURE_NOTE}; the sum of the three lines below when absent`,
  },
  { concept: "WagesSalaries", figure: "wagesSalaries", account: accountOfLongCode("ltd", "casual-wages"), note: "part of staffCosts" },
  {
    concept: "SocialSecurityCosts",
    figure: "socialSecurityCosts",
    account: accountOfLongCode("ltd", "casual-wages"),
    note: "part of staffCosts",
  },
  {
    concept: "PensionOtherPost-employmentBenefitCostsOtherPensionCosts",
    figure: "pensionCosts",
    account: accountOfLongCode("ltd", "casual-wages"),
    note: "part of staffCosts",
  },
  {
    concept: "DepreciationAmortisationImpairmentExpense",
    figure: "depreciation",
    account: "depreciationRate",
    note: NATURE_NOTE,
  },
  {
    concept: "DepreciationAmortisationExpense",
    figure: "depreciation",
    account: "depreciationRate",
    note: `${NATURE_NOTE}; read when the impairment name is absent`,
  },
  {
    concept: "OtherOperatingExpensesFormat2",
    figure: "otherOperatingExpenses",
    account: accountOfLongCode("ltd", "telephone-postage-and-stationery"),
    note: NATURE_NOTE,
  },
  {
    concept: "OtherOperatingExpensesByNature",
    figure: "otherOperatingExpenses",
    account: accountOfLongCode("ltd", "telephone-postage-and-stationery"),
    note: `${NATURE_NOTE}; read when the Format 2 name is absent`,
  },
  {
    concept: "ProfitLossBeforeTax",
    figure: "profitBeforeTax",
    account: "-",
    note: "a check; read when ProfitLossOnOrdinaryActivitiesBeforeTax is absent",
  },
  {
    concept: "GainLossOnDisposalsPropertyPlantEquipment",
    figure: "gainOnDisposal",
    account: accountOfLongCode("ltd", "fixed-asset-sales"),
    note: "the gain (loss when negative) on the disposals in the fixed asset note",
  },
  { concept: "ProfitLossOnOrdinaryActivitiesAfterTax", figure: "profit", account: "-", note: "a check; read when ProfitLoss is absent" },
  {
    concept: "TotalAdditionsIncludingFromBusinessCombinationsPropertyPlantEquipment",
    dimension: PPE_CLASS,
    figure: "fixedAssetNote.additions",
    account: accountOfLongCode("ltd", "fixed-asset-purchases"),
    note: "read when the other additions concept is absent",
  },
  { concept: "StartDateForPriorPeriod", figure: "priorPeriod.start", account: "-" },
  {
    concept: "AverageNumberEmployeesDuringPeriod",
    figure: "averageEmployees",
    account: "-",
    note: "the prior period's number goes to priorAverageEmployees",
  },
  { concept: "DescriptionPrincipalActivities", figure: "principalActivity", account: "-" },
  { concept: "NameEntityOfficer", dimension: "EntityOfficersDimension", figure: "directors", account: "-" },
  { concept: "DirectorSigningFinancialStatements", figure: "signer", account: "-" },
  { concept: "DateAuthorisationFinancialStatementsForIssue", figure: "approvalDate", account: "-" },
  { concept: "NumberSharesIssuedFullyPaid", figure: "shareNote.shares", account: "-" },
  { concept: "NominalValueAllottedShareCapital", figure: "shareNote.nominalValue", account: "-" },
];

// ============================================================================
// Reading figures
// ============================================================================

const local = (key) => key.slice(key.indexOf("#") + 1);

function dimensionMap(fact) {
  return Object.fromEntries(Object.entries(fact.dimensions).map(([dimension, member]) => [local(dimension), local(member)]));
}

function sameDimensions(fact, want) {
  const have = dimensionMap(fact);
  const wanted = Object.entries(want);
  if (Object.keys(have).length !== wanted.length) return false;
  return wanted.every(([dimension, member]) => have[dimension] === member);
}

const dayBefore = (isoDay) => {
  const date = new Date(`${isoDay}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
};

const addYears = (isoDay, years) => {
  const date = new Date(`${isoDay}T00:00:00Z`);
  date.setUTCFullYear(date.getUTCFullYear() + years);
  return date.toISOString().slice(0, 10);
};

const addDays = (isoDay, days) => {
  const date = new Date(`${isoDay}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

const sumOf = (values) => values.reduce((total, value) => total + value, 0);

// A set of facts of one company, with the lookups the mapping makes.
class FactSet {
  constructor(facts, entityIdentifier) {
    this.facts = facts.filter((fact) => entityIdentifier === null || fact.entity.identifier === entityIdentifier);
    this.consumed = new Set();
  }

  find(localName, want, predicate) {
    return this.facts.filter(
      (fact) =>
        fact.localName === localName && (want === null || sameDimensions(fact, want ?? {})) && (predicate === undefined || predicate(fact)),
    );
  }

  // The one value of a concept at a year's instant or over its duration, or undefined.
  instant(localName, endDay, want) {
    const [fact] = this.find(localName, want, (f) => f.period.instant === endDay);
    if (fact) this.consumed.add(fact);
    return fact?.value;
  }

  duration(localName, endDay, want) {
    const [fact] = this.find(localName, want, (f) => f.period.endDate === endDay);
    if (fact) this.consumed.add(fact);
    return fact?.value;
  }

  // The first stated of several maturity spellings of one line.
  maturity(localName, endDay, spellings) {
    for (const want of spellings) {
      const value = this.instant(localName, endDay, want);
      if (value !== undefined) return value;
    }
    return undefined;
  }
}

function sumDefined(values) {
  const stated = values.filter((value) => value !== undefined);
  return stated.length === 0 ? undefined : sumOf(stated);
}

function pick(object) {
  return Object.fromEntries(Object.entries(object).filter(([, value]) => value !== undefined));
}

function balanceSheetAt(set, endDay, notes, label) {
  const debtors = set.maturity("Debtors", endDay, [...WITHIN_ONE_YEAR, NO_MATURITY]);
  const provisions = set.instant("ProvisionsForLiabilitiesBalanceSheetSubtotal", endDay);
  const bankLoansAfterOneYear = set.maturity("BankBorrowingsOverdrafts", endDay, AFTER_ONE_YEAR);
  const accrualsDeferredIncomeAfterOneYear = set.maturity("AccruedLiabilitiesDeferredIncome", endDay, AFTER_ONE_YEAR);
  const afterOneYear =
    set.maturity("Creditors", endDay, AFTER_ONE_YEAR) ?? sumDefined([bankLoansAfterOneYear, accrualsDeferredIncomeAfterOneYear]);

  const equityClasses = set.find("Equity", null, (fact) => fact.period.instant === endDay && Object.keys(fact.dimensions).length === 1);
  const classMembers = equityClasses.filter((fact) => local(Object.keys(fact.dimensions)[0]) === EQUITY_CLASS);
  let calledUpShareCapital;
  let retained;
  const otherReserves = [];
  for (const fact of classMembers) {
    set.consumed.add(fact);
    const member = local(Object.values(fact.dimensions)[0]);
    if (member === "ShareCapital") calledUpShareCapital = fact.value;
    else if (member === "RetainedEarningsAccumulatedLosses") retained = fact.value;
    else otherReserves.push([member, fact.value]);
  }
  if (otherReserves.length > 0) {
    notes.push(
      `${label}: ${otherReserves.map(([member, value]) => `${member} ${value}`).join(", ")} are added to the profit and loss account.`,
    );
    retained = (retained ?? 0) + sumOf(otherReserves.map(([, value]) => value));
  }

  const taxationSocialSecurityTotal = set.maturity("TaxationSocialSecurityPayable", endDay, [...WITHIN_ONE_YEAR, NO_MATURITY]);
  const year = pick({
    fixedAssets: set.instant("FixedAssets", endDay) ?? sumDefined(FIXED_ASSET_HEADINGS.map((heading) => set.instant(heading, endDay))),
    stocks: set.instant("TotalInventories", endDay),
    debtors,
    prepaymentsAccruedIncome: set.instant("PrepaymentsAccruedIncomeNotExpressedWithinCurrentAssetSubtotal", endDay),
    calledUpShareCapitalNotPaid: set.instant("CalledUpShareCapitalNotPaidNotExpressedAsCurrentAsset", endDay),
    cashAtBank: set.instant("CashBankOnHand", endDay),
    currentAssets: set.instant("CurrentAssets", endDay),
    tradeCreditors: set.maturity("TradeCreditorsTradePayables", endDay, [...WITHIN_ONE_YEAR, NO_MATURITY]),
    corporationTax: set.maturity("CorporationTaxPayable", endDay, [...WITHIN_ONE_YEAR, NO_MATURITY]),
    otherCreditors: set.maturity("OtherCreditors", endDay, [...WITHIN_ONE_YEAR, NO_MATURITY]),
    accrualsDeferredIncome: set.maturity("AccruedLiabilitiesNotExpressedWithinCreditorsSubtotal", endDay, [
      { [MATURITY]: "WithinOneYear" },
      NO_MATURITY,
    ]),
    taxationSocialSecurity:
      taxationSocialSecurityTotal ?? set.maturity("OtherTaxationSocialSecurityPayable", endDay, [...WITHIN_ONE_YEAR, NO_MATURITY]),
    accruals:
      set.maturity("AccruedLiabilities", endDay, WITHIN_ONE_YEAR) ??
      set.maturity("AccruedLiabilitiesDeferredIncome", endDay, WITHIN_ONE_YEAR),
    bankLoansOverdrafts: set.maturity("BankBorrowingsOverdrafts", endDay, [...WITHIN_ONE_YEAR, NO_MATURITY]),
    bankLoansAfterOneYear,
    creditorsWithinOneYear: set.maturity("Creditors", endDay, WITHIN_ONE_YEAR),
    creditorsAfterOneYear: afterOneYear,
    provisionsForLiabilities: provisions,
    netAssets: set.instant("NetAssetsLiabilities", endDay),
    netCurrentAssets: set.instant("NetCurrentAssetsLiabilities", endDay),
    totalAssetsLessCurrentLiabilities: set.instant("TotalAssetsLessCurrentLiabilities", endDay),
    calledUpShareCapital,
    profitAndLossAccount: retained,
    capitalAndReserves: set.instant("Equity", endDay),
  });
  const [creditorsOnNoMaturity] = set.find("Creditors", NO_MATURITY, (fact) => fact.period.instant === endDay);
  if (creditorsOnNoMaturity && year.creditorsWithinOneYear === undefined && year.creditorsAfterOneYear === undefined) {
    year.creditorsWithinOneYear = creditorsOnNoMaturityWithinOneYearByStatedTotals(year, creditorsOnNoMaturity.value, label);
    set.consumed.add(creditorsOnNoMaturity);
  }
  const [accrualsDeferredIncomeOnNoMaturity] = set.find(
    "AccruedLiabilitiesDeferredIncome",
    NO_MATURITY,
    (f) => f.period.instant === endDay,
  );
  if (
    accrualsDeferredIncomeOnNoMaturity &&
    year.accrualsDeferredIncome === undefined &&
    statedNetAssetsTakeOffAccrualsDeferredIncome(year, accrualsDeferredIncomeOnNoMaturity.value)
  ) {
    year.accrualsDeferredIncome = accrualsDeferredIncomeOnNoMaturity.value;
    set.consumed.add(accrualsDeferredIncomeOnNoMaturity);
  }
  if (taxationSocialSecurityTotal !== undefined && creditorsTotalCountsTaxationSocialSecurityOnce(year)) {
    year.taxationSocialSecurity = taxationSocialSecurityTotal - year.corporationTax;
    notes.push(
      `${label}: the taxation and social security of ${taxationSocialSecurityTotal} include the corporation tax of ${year.corporationTax}, as the creditors within one year state; the other taxation and social security is ${year.taxationSocialSecurity}.`,
    );
  }
  return year;
}

// TaxationSocialSecurityPayable is a total that includes CorporationTaxPayable, but some software tags
// it as the line beside the corporation tax. The stated creditors within one year settle which: the
// total is counted once only when they agree with the lines counted that way and not with both added.
function creditorsTotalCountsTaxationSocialSecurityOnce(year) {
  if (year.creditorsWithinOneYear === undefined || !year.corporationTax) return false;
  const bothAdded = sumOf(WITHIN_LINES.map((line) => year[line] ?? 0));
  return close(bothAdded - year.corporationTax, year.creditorsWithinOneYear) && !close(bothAdded, year.creditorsWithinOneYear);
}

const currentAssetsOf = (year) => year.currentAssets ?? sumOf([year.stocks, year.debtors, year.cashAtBank].map((v) => v ?? 0));
const netCurrentAssetsOf = (year, within) => currentAssetsOf(year) + (year.prepaymentsAccruedIncome ?? 0) - within;
const totalAssetsLessCurrentLiabilitiesOf = (year, within) =>
  (year.calledUpShareCapitalNotPaid ?? 0) + (year.fixedAssets ?? 0) + netCurrentAssetsOf(year, within);
const creditorsWithinOneYearOf = (year) => year.creditorsWithinOneYear ?? sumOf(WITHIN_LINES.map((line) => year[line] ?? 0));
const netAssetsOf = (year, within, accrualsDeferredIncome) =>
  totalAssetsLessCurrentLiabilitiesOf(year, within) -
  (year.creditorsAfterOneYear ?? 0) -
  (year.provisionsForLiabilities ?? 0) -
  (accrualsDeferredIncome ?? 0);

// Accruals and deferred income the file states on no maturity are the heading outside the creditors
// (the micro-entity balance sheet's line after the provisions) when the file's stated net assets, or
// its capital and reserves, take them off. Otherwise they are left unmapped, as a line the totals do
// not place.
function statedNetAssetsTakeOffAccrualsDeferredIncome(year, accrualsDeferredIncome) {
  const stated = year.netAssets ?? year.capitalAndReserves;
  return stated !== undefined && close(netAssetsOf(year, creditorsWithinOneYearOf(year), accrualsDeferredIncome), stated);
}

// Creditors the file states on no maturity are due within one year when its own net current assets,
// or its total assets less current liabilities where it states no net current assets, agree with
// that reading. When neither total is stated, or the stated one disagrees, the file is refused.
function creditorsOnNoMaturityWithinOneYearByStatedTotals(year, creditors, label) {
  const agrees =
    year.netCurrentAssets !== undefined
      ? close(netCurrentAssetsOf(year, creditors), year.netCurrentAssets)
      : year.totalAssetsLessCurrentLiabilities !== undefined &&
        close(totalAssetsLessCurrentLiabilitiesOf(year, creditors), year.totalAssetsLessCurrentLiabilities);
  if (!agrees) {
    throw problem(
      `${label}: the Creditors fact of ${creditors} states no maturity, and the file's net current assets and total assets less current liabilities do not place it within one year.`,
    );
  }
  return creditors;
}

// The concepts that say which format the profit and loss account takes. Format 1 analyses costs by
// function; Format 2 by nature. A Format 2 concept in a Format 1 file belongs to a note.
const FORMAT_1_CONCEPTS = new Set([
  "CostSales",
  "GrossProfitLoss",
  "DistributionCosts",
  "AdministrativeExpenses",
  "OtherOperatingIncomeFormat1",
  "OtherOperatingExpensesFormat1",
]);
const FORMAT_2_CONCEPTS = new Set([
  "IncreaseDecreaseInStocksInventoriesFinishedGoodsWorkInProgress",
  "OwnWorkCapitalised",
  "OtherOperatingIncomeFormat2",
  "RawMaterialsConsumablesUsed",
  "OtherExternalCharges",
  "StaffCostsEmployeeBenefitsExpense",
  "WagesSalaries",
  "SocialSecurityCosts",
  "PensionOtherPost-employmentBenefitCostsOtherPensionCosts",
  "DepreciationAmortisationImpairmentExpense",
  "DepreciationAmortisationExpense",
  "OtherOperatingExpensesFormat2",
  "OtherOperatingExpensesByNature",
]);

// 1 or 2: the format of the profit and loss account the facts ending on one of the days state.
function profitAndLossFormat(set, endDays) {
  for (const endDay of endDays) {
    const names = set.facts.filter((fact) => fact.period.endDate === endDay).map((fact) => fact.localName);
    if (names.some((name) => FORMAT_1_CONCEPTS.has(name))) return 1;
    if (names.some((name) => FORMAT_2_CONCEPTS.has(name))) return 2;
  }
  return 1;
}

function profitAndLossAt(set, endDay, byNature) {
  const staffCosts = byNature ? (set.duration("StaffCostsEmployeeBenefitsExpense", endDay) ?? undefined) : undefined;
  const wagesSalaries = byNature ? set.duration("WagesSalaries", endDay) : undefined;
  const socialSecurityCosts = byNature ? set.duration("SocialSecurityCosts", endDay) : undefined;
  const pensionCosts = byNature ? set.duration("PensionOtherPost-employmentBenefitCostsOtherPensionCosts", endDay) : undefined;
  const nature = byNature
    ? {
        changeInStocks: set.duration("IncreaseDecreaseInStocksInventoriesFinishedGoodsWorkInProgress", endDay),
        ownWorkCapitalised: set.duration("OwnWorkCapitalised", endDay),
        otherOperatingIncome: set.duration("OtherOperatingIncomeFormat2", endDay) ?? set.duration("OtherOperatingIncome", endDay),
        rawMaterialsConsumables: set.duration("RawMaterialsConsumablesUsed", endDay),
        otherExternalCharges: set.duration("OtherExternalCharges", endDay),
        staffCosts: staffCosts ?? sumDefined([wagesSalaries, socialSecurityCosts, pensionCosts]),
        wagesSalaries,
        socialSecurityCosts,
        pensionCosts,
        depreciation:
          set.duration("DepreciationAmortisationImpairmentExpense", endDay) ?? set.duration("DepreciationAmortisationExpense", endDay),
        otherOperatingExpenses:
          set.duration("OtherOperatingExpensesFormat2", endDay) ?? set.duration("OtherOperatingExpensesByNature", endDay),
      }
    : {};
  return pick({
    ...nature,
    turnover: set.duration("TurnoverRevenue", endDay),
    costOfSales: set.duration("CostSales", endDay),
    grossProfit: set.duration("GrossProfitLoss", endDay),
    distributionCosts: byNature ? undefined : set.duration("DistributionCosts", endDay),
    administrativeExpenses: set.duration("AdministrativeExpenses", endDay),
    otherOperatingIncomeFormat1: byNature ? undefined : set.duration("OtherOperatingIncomeFormat1", endDay),
    operatingProfit: set.duration("OperatingProfitLoss", endDay),
    interestReceivable: set.duration("OtherInterestReceivableSimilarIncomeFinanceIncome", endDay),
    interestPayable: set.duration("InterestPayableSimilarChargesFinanceCosts", endDay),
    profitBeforeTax: set.duration("ProfitLossOnOrdinaryActivitiesBeforeTax", endDay) ?? set.duration("ProfitLossBeforeTax", endDay),
    tax: set.duration("TaxTaxCreditOnProfitOrLossOnOrdinaryActivities", endDay),
    profit: set.duration("ProfitLoss", endDay) ?? set.duration("ProfitLossOnOrdinaryActivitiesAfterTax", endDay),
    gainOnDisposal: set.duration("GainLossOnDisposalsPropertyPlantEquipment", endDay),
  });
}

const FIXED_ASSET_NOTE_CONCEPTS = new Set([
  "PropertyPlantEquipment",
  "PropertyPlantEquipmentGrossCost",
  "AccumulatedDepreciationImpairmentPropertyPlantEquipment",
  "AdditionsOtherThanThroughBusinessCombinationsPropertyPlantEquipment",
  "TotalAdditionsIncludingFromBusinessCombinationsPropertyPlantEquipment",
  "DisposalsPropertyPlantEquipment",
  "IncreaseFromDepreciationChargeForYearPropertyPlantEquipment",
  "DisposalsDecreaseInDepreciationImpairmentPropertyPlantEquipment",
]);

function fixedAssetNoteAt(set, endDay, startBalanceDay) {
  const note = {};
  for (const [member, className] of Object.entries(PPE_MEMBER)) {
    const want = { [PPE_CLASS]: member };
    const closingCost = set.instant("PropertyPlantEquipmentGrossCost", endDay, want);
    const costAtStart = set.instant("PropertyPlantEquipmentGrossCost", startBalanceDay, want);
    const additions =
      set.duration("AdditionsOtherThanThroughBusinessCombinationsPropertyPlantEquipment", endDay, want) ??
      set.duration("TotalAdditionsIncludingFromBusinessCombinationsPropertyPlantEquipment", endDay, want);
    const disposals = set.duration("DisposalsPropertyPlantEquipment", endDay, want);
    const closingDepreciation = set.instant("AccumulatedDepreciationImpairmentPropertyPlantEquipment", endDay, want);
    const depreciationAtStart = set.instant("AccumulatedDepreciationImpairmentPropertyPlantEquipment", startBalanceDay, want);
    const depreciationCharge = set.duration("IncreaseFromDepreciationChargeForYearPropertyPlantEquipment", endDay, want);
    const depreciationOnDisposals = set.duration("DisposalsDecreaseInDepreciationImpairmentPropertyPlantEquipment", endDay, want);
    const stated = [
      closingCost,
      costAtStart,
      additions,
      disposals,
      closingDepreciation,
      depreciationAtStart,
      depreciationCharge,
      depreciationOnDisposals,
    ];
    if (stated.every((value) => value === undefined)) continue;
    note[className] = {
      costAtStart: costAtStart ?? Math.max((closingCost ?? 0) - (additions ?? 0) + (disposals ?? 0), 0),
      additions: additions ?? 0,
      disposals: disposals ?? 0,
      depreciationAtStart:
        depreciationAtStart ?? Math.max((closingDepreciation ?? 0) - (depreciationCharge ?? 0) + (depreciationOnDisposals ?? 0), 0),
      depreciationCharge: depreciationCharge ?? 0,
      depreciationOnDisposals: depreciationOnDisposals ?? 0,
    };
  }
  return Object.keys(note).length > 0 ? note : null;
}

// ============================================================================
// What the file says about itself
// ============================================================================

function textFact(set, localName, endDay, want) {
  const [fact] = set.find(localName, want, (f) => endDay === undefined || (f.period.endDate ?? f.period.instant) === endDay);
  if (fact) set.consumed.add(fact);
  return fact?.value;
}

function periodOf(set) {
  const startFact = set.find("StartDateForPeriodCoveredByReport")[0];
  const endFact = set.find("EndDateForPeriodCoveredByReport")[0];
  const balanceSheetDate = set.find("BalanceSheetDate")[0];
  for (const fact of [startFact, endFact, balanceSheetDate]) if (fact) set.consumed.add(fact);
  let end = endFact?.value ?? balanceSheetDate?.value;
  let start = startFact?.value;
  if (!end) {
    // No stated period: the latest date any fact ends on.
    end = set.facts
      .map((fact) => fact.period.endDate ?? fact.period.instant)
      .filter(Boolean)
      .sort()
      .pop();
    start = set.facts.find((fact) => fact.period.endDate === end && fact.period.startDate)?.period.startDate;
  }
  if (!end) throw new IxbrlError("This file states no accounting period.");
  if (!start) {
    const duration = set.facts.find((fact) => fact.period.endDate === end && fact.period.startDate);
    start = duration?.period.startDate ?? addDays(addYears(end, -1), 1);
  }
  return { start, end };
}

function regimeOf(set) {
  const [fact] = set.find("AccountingStandardsApplied", null, (f) => Object.keys(f.dimensions).length === 1);
  const member = fact ? local(Object.values(fact.dimensions)[0]) : "";
  if (fact) set.consumed.add(fact);
  if (/micro/i.test(member)) return "micro";
  return "small";
}

// ============================================================================
// Checks
// ============================================================================

const WITHIN = 1;
const close = (a, b) => Math.abs(a - b) <= WITHIN;

function problem(message) {
  return new IxbrlError(message);
}

// The lines that add up to the creditors falling due within one year.
const WITHIN_LINES = ["bankLoansOverdrafts", "tradeCreditors", "corporationTax", "taxationSocialSecurity", "otherCreditors", "accruals"];

// The headings outside the totals: prepayments and accrued income count in the
// net current assets, called up share capital not paid in the total assets less
// current liabilities, and the provisions and accruals and deferred income come
// off the net assets.
function checkBalance(year, label) {
  const s = year;
  const within = creditorsWithinOneYearOf(s);
  const netCurrent = netCurrentAssetsOf(s, within);
  const totalLessCurrent = totalAssetsLessCurrentLiabilitiesOf(s, within);
  const net = netAssetsOf(s, within, s.accrualsDeferredIncome);
  const equity = s.capitalAndReserves ?? s.netAssets;
  if (s.netCurrentAssets !== undefined && !close(netCurrent, s.netCurrentAssets)) {
    throw problem(
      `The ${label} net current assets are stated as ${s.netCurrentAssets}; current assets less creditors within one year give ${netCurrent}.`,
    );
  }
  if (s.totalAssetsLessCurrentLiabilities !== undefined && !close(totalLessCurrent, s.totalAssetsLessCurrentLiabilities)) {
    throw problem(
      `The ${label} total assets less current liabilities are stated as ${s.totalAssetsLessCurrentLiabilities}; the lines give ${totalLessCurrent}.`,
    );
  }
  if (s.netAssets !== undefined && !close(net, s.netAssets)) {
    throw problem(
      `The ${label} balance sheet does not balance: fixed assets plus current assets less creditors is ${net}, the file states net assets of ${s.netAssets}.`,
    );
  }
  if (equity !== undefined && !close(net, equity)) {
    throw problem(
      `The ${label} balance sheet does not balance: fixed assets plus current assets less creditors is ${net}, the file states capital and reserves of ${equity}.`,
    );
  }
  if (s.capitalAndReserves !== undefined && s.netAssets !== undefined && !close(s.capitalAndReserves, s.netAssets)) {
    throw problem(`The ${label} net assets (${s.netAssets}) differ from capital and reserves (${s.capitalAndReserves}).`);
  }
}

// A stated total above its tagged lines leaves a line untagged; the summary book posts the part no
// line explains to the account it belongs to. A small company's total is taken so only when a total
// the document states is worked from it: checkBalance has then held the total to that stated total.
// Lines above their total are refused.
const statesATotalWorkedFromItsTotals = (s) =>
  [s.netCurrentAssets, s.totalAssetsLessCurrentLiabilities, s.netAssets, s.capitalAndReserves].some((total) => total !== undefined);

function checkTotals(year, label, regime) {
  const s = year;
  const untaggedLinesAllowed = regime !== "small" || statesATotalWorkedFromItsTotals(s);
  const lines = sumDefined([s.stocks, s.debtors, s.cashAtBank]);
  if (s.currentAssets !== undefined && lines !== undefined) {
    const over = lines - s.currentAssets > WITHIN;
    const under = s.currentAssets - lines > WITHIN && !untaggedLinesAllowed;
    if (over || under)
      throw problem(`The ${label} current assets of ${s.currentAssets} differ from the lines under it, which add up to ${lines}.`);
  }
  const creditors = sumDefined(WITHIN_LINES.map((line) => s[line]));
  if (s.creditorsWithinOneYear !== undefined && creditors !== undefined) {
    const over = creditors - s.creditorsWithinOneYear > WITHIN;
    const under = s.creditorsWithinOneYear - creditors > WITHIN && !untaggedLinesAllowed;
    if (over || under) {
      throw problem(
        `The ${label} creditors within one year of ${s.creditorsWithinOneYear} differ from the lines under it, which add up to ${creditors}.`,
      );
    }
  }
  const reserves = sumDefined([s.calledUpShareCapital, s.profitAndLossAccount]);
  // checkBalance has held the capital and reserves to the balance sheet's other side.
  if (s.capitalAndReserves !== undefined && reserves !== undefined && reserves - s.capitalAndReserves > WITHIN) {
    throw problem(
      `The ${label} capital and reserves of ${s.capitalAndReserves} differ from the lines under it, which add up to ${reserves}.`,
    );
  }
}

// The balance sheet lines that are amounts and never below nothing, and the totals a file states that
// the checks hold them to.
const UNSIGNED_LINES = [
  "fixedAssets",
  "stocks",
  "debtors",
  "prepaymentsAccruedIncome",
  "calledUpShareCapitalNotPaid",
  "cashAtBank",
  "currentAssets",
  ...WITHIN_LINES,
  "creditorsWithinOneYear",
  "bankLoansAfterOneYear",
  "creditorsAfterOneYear",
  "provisionsForLiabilities",
  "accrualsDeferredIncome",
];
const STATED_TOTALS = [
  "currentAssets",
  "creditorsWithinOneYear",
  "netCurrentAssets",
  "totalAssetsLessCurrentLiabilities",
  "netAssets",
  "capitalAndReserves",
];

function agreesWithItsTotals(year, label, regime) {
  try {
    checkBalance(year, label);
    checkTotals(year, label, regime);
    return true;
  } catch (error) {
    if (error instanceof IxbrlError) return false;
    throw error;
  }
}

// Some software tags a line the balance sheet takes off with a minus sign. A negative line is read as
// positive only when the file's stated totals disagree with the tagged value and agree with the
// reversed one, and no other single line's reversal would also make them agree. Otherwise the year
// stays as tagged and the checks refuse it. The note names the line so that no figure changes unseen.
function reverseTheSignItsTotalsContradict(year, label, regime, notes, noteLabel) {
  if (!STATED_TOTALS.some((total) => year[total] !== undefined)) return;
  if (agreesWithItsTotals(year, label, regime)) return;
  const reversible = UNSIGNED_LINES.filter(
    (line) => year[line] < 0 && agreesWithItsTotals({ ...year, [line]: -year[line] }, label, regime),
  );
  if (reversible.length !== 1) return;
  const [line] = reversible;
  notes.push(`${noteLabel}: ${line} is tagged as ${year[line]}, which the file's own totals contradict; it is read as ${-year[line]}.`);
  year[line] = -year[line];
}

function checkProfitAndLoss(pl, label) {
  const n = (value) => value ?? 0;
  const mismatch = (what, expected, stated) => {
    throw problem(`The ${label} ${what} of ${stated} differs from the lines that make it, which give ${expected}.`);
  };
  if (pl.grossProfit !== undefined && pl.turnover !== undefined && !close(pl.turnover - n(pl.costOfSales), pl.grossProfit)) {
    mismatch("gross profit", pl.turnover - n(pl.costOfSales), pl.grossProfit);
  }
  const byFunction = [pl.distributionCosts, pl.administrativeExpenses, pl.otherOperatingIncomeFormat1];
  if (
    pl.operatingProfit !== undefined &&
    pl.grossProfit !== undefined &&
    byFunction.some((line) => line !== undefined) &&
    pl.otherOperatingIncome === undefined
  ) {
    const operatingProfit = pl.grossProfit - n(pl.distributionCosts) - n(pl.administrativeExpenses) + n(pl.otherOperatingIncomeFormat1);
    if (!close(operatingProfit, pl.operatingProfit)) mismatch("operating profit", operatingProfit, pl.operatingProfit);
  }
  if (
    pl.profitBeforeTax !== undefined &&
    pl.operatingProfit !== undefined &&
    !close(pl.operatingProfit + n(pl.interestReceivable) - n(pl.interestPayable), pl.profitBeforeTax)
  ) {
    mismatch("profit before tax", pl.operatingProfit + n(pl.interestReceivable) - n(pl.interestPayable), pl.profitBeforeTax);
  }
  if (pl.profit !== undefined && pl.profitBeforeTax !== undefined && !close(pl.profitBeforeTax - n(pl.tax), pl.profit)) {
    mismatch("profit for the year", pl.profitBeforeTax - n(pl.tax), pl.profit);
  }
  const byNature = natureProfitBeforeTax(pl);
  if (byNature !== undefined && pl.operatingProfit !== undefined && !close(byNature, pl.operatingProfit)) {
    mismatch("operating profit", byNature, pl.operatingProfit);
  }
  if (
    byNature !== undefined &&
    pl.profit !== undefined &&
    !close(byNature + n(pl.interestReceivable) - n(pl.interestPayable) - n(pl.tax), pl.profit)
  ) {
    mismatch("profit for the year", byNature + n(pl.interestReceivable) - n(pl.interestPayable) - n(pl.tax), pl.profit);
  }
}

// The profit and loss account by nature (micro-entity lines and Format 2): turnover, the change in
// stocks, own work capitalised and other income, less raw materials, external charges, staff costs,
// depreciation and other expenses. Before interest, so a micro-entity's figure is its profit before tax.
export function natureProfitBeforeTax(pl) {
  const hasNatureLine = [
    "changeInStocks",
    "ownWorkCapitalised",
    "otherOperatingIncome",
    "rawMaterialsConsumables",
    "otherExternalCharges",
    "staffCosts",
    "depreciation",
    "otherOperatingExpenses",
  ].some((key) => pl[key] !== undefined);
  if (!hasNatureLine || pl.turnover === undefined) return undefined;
  const n = (value) => value ?? 0;
  return (
    pl.turnover +
    n(pl.changeInStocks) +
    n(pl.ownWorkCapitalised) +
    n(pl.otherOperatingIncome) -
    n(pl.rawMaterialsConsumables) -
    n(pl.otherExternalCharges) -
    n(pl.staffCosts) -
    n(pl.depreciation) -
    n(pl.otherOperatingExpenses)
  );
}

const hasBalanceSheet = (year) =>
  Object.keys(year).some((key) => ["fixedAssets", "currentAssets", "netAssets", "capitalAndReserves"].includes(key));

// ============================================================================
// The mapping
// ============================================================================

/**
 * Map a read document (or its bytes) to the accounts figures.
 * @param {Uint8Array|string|Object} source - bytes, text or readIxbrl's result
 * @param {Object} [expect] - what the page expects of the file; each given key refuses a mismatch
 * @param {string} [expect.companyNumber]
 * @param {string} [expect.periodStart]
 * @param {string} [expect.periodEnd]
 * @param {"micro"|"small"|"any"} [expect.regime]
 * @param {boolean} [expect.dormant] - whether the page is the dormant case
 * @param {boolean} [expect.firstAccounts] - the company was incorporated inside the period; a file that states its formation date at the start of its period is first accounts without it
 * @param {Object} [options]
 * @param {(suiteDate: string) => Set<string>|undefined} [options.suiteConcepts] - the concept names the FRC suite of that date defines
 * @returns {Object} the accounts
 * @throws {IxbrlError}
 */
export function mapIxbrlAccounts(source, expect = {}, { suiteConcepts } = {}) {
  const read = source && typeof source === "object" && Array.isArray(source.facts) ? source : readIxbrl(source);
  const numberFact = read.facts.find((fact) => fact.localName === "UKCompaniesHouseRegisteredNumber");
  const entityIdentifier = numberFact?.entity.identifier ?? read.facts[0]?.entity.identifier ?? null;
  const set = new FactSet(read.facts, entityIdentifier);

  const statedCompanyNumber = String(numberFact?.value ?? entityIdentifier ?? "").trim();
  // Some software drops the leading zeros of a number; Companies House numbers are eight characters.
  const companyNumber = /^\d{1,7}$/.test(statedCompanyNumber) ? statedCompanyNumber.padStart(8, "0") : statedCompanyNumber;
  const companyName = textFact(set, "EntityCurrentLegalOrRegisteredName");
  if (numberFact) set.consumed.add(numberFact);
  const period = periodOf(set);
  const regime = regimeOf(set);
  const [dormantFact] = set.find("EntityDormantTruefalse");
  if (dormantFact) set.consumed.add(dormantFact);
  const dormant = dormantFact?.value === "true";
  const [statusFact] = set.find("EntityTradingStatus", null, (f) => Object.keys(f.dimensions).length <= 1);
  if (statusFact) set.consumed.add(statusFact);
  const tradingStatus =
    statusFact && Object.keys(statusFact.dimensions).length === 1 ? local(Object.values(statusFact.dimensions)[0]) : "Trading";

  // Checks that need only the document's own statements.
  if (expect.companyNumber !== undefined && expect.companyNumber !== null) {
    const pad = (value) =>
      String(value)
        .trim()
        .toUpperCase()
        .replace(/^0+(?=\d)/, "");
    if (pad(expect.companyNumber) !== pad(companyNumber)) {
      throw problem(`This file is for company ${companyNumber}; the company looked up is ${expect.companyNumber}.`);
    }
  }
  if (expect.periodEnd && expect.periodEnd !== period.end) {
    throw problem(`This file's accounts end on ${period.end}; the form's period ends on ${expect.periodEnd}.`);
  }
  if (expect.periodStart && period.start && expect.periodStart !== period.start) {
    throw problem(`This file's accounts start on ${period.start}; the form's period starts on ${expect.periodStart}.`);
  }
  if (expect.regime && expect.regime !== "any" && expect.regime !== regime) {
    const label = { micro: "a micro-entity", small: "a small company" };
    throw problem(`This file is ${label[regime]}'s accounts; this page takes ${label[expect.regime]}'s accounts.`);
  }
  if (dormant && expect.dormant === false) throw problem("This file is for a dormant company; use the dormant accounts page.");
  if (!dormant && expect.dormant === true)
    throw problem("This file is not for a dormant company; the dormant accounts page takes a dormant company's file.");

  const priorEnd = period.start ? dayBefore(period.start) : null;
  const notes = [];
  const currentYear = balanceSheetAt(set, period.end, notes, "Current year");
  const priorYear = priorEnd ? balanceSheetAt(set, priorEnd, notes, "Prior year") : {};
  const profitAndLossFormatNumber = profitAndLossFormat(set, priorEnd ? [period.end, priorEnd] : [period.end]);
  // A micro-entity file's lines read as the micro lines; a Format 2 small company file reads the same lines and more.
  const byNature = regime === "micro" || profitAndLossFormatNumber === 2;
  const currentPl = profitAndLossAt(set, period.end, byNature);
  const priorPl = priorEnd ? profitAndLossAt(set, priorEnd, byNature) : {};
  const fixedAssetNote = priorEnd ? fixedAssetNoteAt(set, period.end, priorEnd) : null;
  // The note's totals and net book values restate what its classes and the balance sheet already say.
  for (const fact of set.facts) {
    if (FIXED_ASSET_NOTE_CONCEPTS.has(fact.localName) && [period.end, priorEnd].includes(fact.period.instant ?? fact.period.endDate))
      set.consumed.add(fact);
  }

  const priorDuration = priorEnd ? set.facts.find((fact) => fact.period.endDate === priorEnd && fact.period.startDate) : null;
  const statedPriorStart = textFact(set, "StartDateForPriorPeriod");
  textFact(set, "EndDateForPriorPeriod");
  const priorPeriod = priorEnd
    ? { start: priorDuration?.period.startDate ?? statedPriorStart ?? addYears(period.start, -1), end: priorEnd }
    : null;

  const currentHasProfitAndLoss = Object.keys(currentPl).length > 0;
  const hasProfitAndLoss = currentHasProfitAndLoss || Object.keys(priorPl).length > 0;
  const [notDelivered] = set.find("StatementThatDirectorsHaveElectedNotToDeliverProfitLossAccountUnderSection4445ACompaniesAct2006");
  const filleted = regime === "small" && (Boolean(notDelivered) || !hasProfitAndLoss);
  if (notDelivered) set.consumed.add(notDelivered);

  // The company marks its first accounts by stating its formation date at the start of the period.
  const formationFacts = set.find("DateFormationOrIncorporation");
  for (const fact of formationFacts) set.consumed.add(fact);
  const markedFirstAccounts =
    Boolean(period.start) && formationFacts.some((f) => f.period.instant === period.start && f.value === period.start);
  const firstAccounts = Boolean(expect.firstAccounts) || markedFirstAccounts;

  // Both years.
  if (!firstAccounts) {
    if (!hasBalanceSheet(currentYear)) throw problem("This file has no balance sheet for its own year.");
    if (!hasBalanceSheet(priorYear))
      throw problem("This file has no prior-year balance sheet; both years are needed unless the company is new.");
    if (currentHasProfitAndLoss !== Object.keys(priorPl).length > 0) {
      throw problem(
        "This file has a profit and loss account for one year but not the other; both years are needed unless the company is new.",
      );
    }
  }

  // Balance and totals.
  if (hasBalanceSheet(currentYear)) {
    reverseTheSignItsTotalsContradict(currentYear, "current-year", regime, notes, "Current year");
    checkBalance(currentYear, "current-year");
    checkTotals(currentYear, "current-year", regime);
  }
  if (hasBalanceSheet(priorYear)) {
    reverseTheSignItsTotalsContradict(priorYear, "prior-year", regime, notes, "Prior year");
    checkBalance(priorYear, "prior-year");
    checkTotals(priorYear, "prior-year", regime);
  }
  if (currentHasProfitAndLoss) checkProfitAndLoss(currentPl, "current-year");
  if (Object.keys(priorPl).length > 0) checkProfitAndLoss(priorPl, "prior-year");

  // The company's other statements.
  const officerFacts = set.find("NameEntityOfficer", null, (f) => Object.keys(f.dimensions).length <= 1);
  const directors = [];
  const officerByMember = new Map();
  for (const fact of officerFacts) {
    set.consumed.add(fact);
    const name = fact.value;
    if (!directors.includes(name)) directors.push(name);
    const member = Object.keys(fact.dimensions).length === 1 ? local(Object.values(fact.dimensions)[0]) : "";
    officerByMember.set(member, name);
  }
  const signerFact = set.find("DirectorSigningFinancialStatements", null)[0];
  if (signerFact) set.consumed.add(signerFact);
  const signerMember = signerFact && Object.keys(signerFact.dimensions).length === 1 ? local(Object.values(signerFact.dimensions)[0]) : "";
  const signer = officerByMember.get(signerMember) ?? null;

  const averageEmployeesAt = (day) =>
    set.find(
      "AverageNumberEmployeesDuringPeriod",
      null,
      (fact) => Object.keys(fact.dimensions).length === 0 && (fact.period.endDate ?? fact.period.instant) === day,
    )[0]?.value ?? null;
  const averageEmployees = averageEmployeesAt(period.end);
  const priorAverageEmployees = priorEnd ? averageEmployeesAt(priorEnd) : null;
  for (const fact of set.find("AverageNumberEmployeesDuringPeriod", null, (f) =>
    [period.end, priorEnd].includes(f.period.endDate ?? f.period.instant),
  )) {
    set.consumed.add(fact);
  }
  const shares = set.find("NumberSharesIssuedFullyPaid", null, (f) => f.period.instant === period.end)[0];
  const nominal = set.find("NominalValueAllottedShareCapital", null)[0];
  for (const fact of [shares, nominal]) if (fact) set.consumed.add(fact);
  const shareClassMember = (fact) => (fact && Object.keys(fact.dimensions).length === 1 ? local(Object.values(fact.dimensions)[0]) : null);

  const principalActivity = textFact(set, "DescriptionPrincipalActivities") ?? null;
  const approvalDate = textFact(set, "DateAuthorisationFinancialStatementsForIssue") ?? null;
  const definedBySuite = read.suite.date && read.suite.family !== "UK-GAAP" ? suiteConcepts?.(read.suite.date) : undefined;
  const sourceConcepts = {};
  // A name stated both on its own and on a dimension (Equity) takes the UK GAAP name of the fact on its own.
  const translated = set.facts.filter((fact) => fact.sourceConcept);
  for (const fact of [...translated.filter((f) => Object.keys(f.dimensions).length === 0), ...translated]) {
    sourceConcepts[fact.localName] ??= fact.sourceConcept;
  }
  const unmapped = set.facts
    .filter((fact) => !set.consumed.has(fact) && fact.value !== "" && !isBoilerplate(fact))
    .map((fact) => ({
      concept: fact.localName,
      dimensions: dimensionMap(fact),
      period: fact.period,
      value: fact.value,
      inSuite: definedBySuite ? definedBySuite.has(fact.localName) : null,
    }));

  return {
    suite: read.suite,
    company: { number: companyNumber, name: companyName ?? null },
    period,
    priorPeriod,
    regime,
    dormant,
    tradingStatus,
    filleted,
    hasProfitAndLoss,
    balanceSheet: { currentYear, priorYear },
    profitAndLoss: hasProfitAndLoss ? { format: profitAndLossFormatNumber, currentYear: currentPl, priorYear: priorPl } : null,
    fixedAssetNote,
    averageEmployees,
    priorAverageEmployees,
    principalActivity,
    directors,
    signer,
    approvalDate,
    shareNote:
      shares || nominal
        ? {
            shares: shares?.value ?? null,
            nominalValue: nominal?.value ?? null,
            shareClass: shareClassMember(shares) ?? shareClassMember(nominal),
          }
        : null,
    firstAccounts,
    notes,
    sourceConcepts,
    unmapped,
  };
}

// Facts about the document itself and the address, which no figure uses.
const BOILERPLATE = new Set([
  "VersionProductionSoftware",
  "NameProductionSoftware",
  "CountryFormationOrIncorporation",
  "PrincipalCurrencyUsedInBusinessReport",
  "DescriptionBodyAuthorisingFinancialStatements",
  "LegalFormEntity",
  "AccountsStatusAuditedOrUnaudited",
  "AccountsType",
  "ReportTitle",
  "ApplicableLegislation",
  "DirectorSigningDirectorsReport",
  "AddressLine1",
  "AddressLine2",
  "AddressLine3",
  "PrincipalLocation-CityOrTown",
  "CountyRegion",
  "PostalCodeZip",
  "AccountingStandardsApplied",
]);

function isBoilerplate(fact) {
  return BOILERPLATE.has(fact.localName) || fact.localName.startsWith("StatementThat");
}
