// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// accounts-facts.js — the lines of a Company's filed accounts, each with the
// FRC taxonomy concept it is filed under, read from the engine's published
// statements: the FRS 105 micro-entity lines and the FRS 102 Section 1A
// lines a small company files.
//
// The figures are the published sheets' own, unrounded, with the
// presentation rules a filing applies on top of them. An overdrawn set of
// statement accounts is already a creditor on the sheet (PubBalSht E19). An
// overdrawn directors' loan account is not: the sheet leaves it a negative
// creditor due after more than one year (E29), and the filed accounts show
// it as a current asset (FRS 105) or a debtor (FRS 102), so the creditors
// due after more than one year keep only the long-term creditors.
//
// Prepayments and accrued income (E14) and accruals and deferred income
// (F32) stand on lines of their own. A micro-entity files each as a line of
// its own (FRS 105, Format 1 items D and J); a small company files
// prepayments inside debtors and accruals inside the creditors due within
// one year (Schedule 1 Section B notes (6) and (7)).
//
// Each fact is { value, concept } with the dimension and member where the
// concept takes one. Whole pounds, and the check that the sheet balances,
// are the filing's to apply.

import { FRS_105_LINES } from "./account-classes.js";

function concept(name, dimension, member) {
  return dimension ? { concept: name, dimension, member } : { concept: name };
}

const CREDITORS_WITHIN = FRS_105_LINES.creditorsWithinOneYear;
const CREDITORS_AFTER = FRS_105_LINES.creditorsAfterOneYear;
const SHARE_CAPITAL = FRS_105_LINES.calledUpShareCapital;
const RETAINED_EARNINGS = FRS_105_LINES.profitAndLossAccount;
const OWED_BY_DIRECTORS = concept("AmountsOwedByDirectors");

const FRS_102_CONCEPTS = {
  fixedAssets: FRS_105_LINES.fixedAssets,
  stocks: concept("TotalInventories"),
  debtors: concept("Debtors"),
  tradeDebtors: concept("TradeDebtorsTradeReceivables"),
  debtorsAfterOneYear: concept("Debtors", CREDITORS_AFTER.dimension, CREDITORS_AFTER.member),
  calledUpShareCapitalNotPaid: FRS_105_LINES.calledUpShareCapitalNotPaid,
  provisionsForLiabilities: FRS_105_LINES.provisionsForLiabilities,
  deferredTax: concept("DeferredTaxLiabilities"),
  intangibleAssets: concept("IntangibleAssets"),
  prepayments: concept("PrepaymentsAccruedIncome"),
  otherDebtors: concept("OtherDebtors"),
  amountsOwedByDirectors: OWED_BY_DIRECTORS,
  cashAtBank: concept("CashBankOnHand"),
  bankLoansOverdrafts: concept("BankBorrowingsOverdrafts", CREDITORS_WITHIN.dimension, CREDITORS_WITHIN.member),
  tradeCreditors: concept("TradeCreditorsTradePayables", CREDITORS_WITHIN.dimension, CREDITORS_WITHIN.member),
  corporationTax: concept("CorporationTaxPayable", CREDITORS_WITHIN.dimension, CREDITORS_WITHIN.member),
  taxationSocialSecurity: concept("TaxationSocialSecurityPayable", CREDITORS_WITHIN.dimension, CREDITORS_WITHIN.member),
  otherCreditors: concept("OtherCreditors", CREDITORS_WITHIN.dimension, CREDITORS_WITHIN.member),
  accruals: concept("AccruedLiabilities", CREDITORS_WITHIN.dimension, CREDITORS_WITHIN.member),
  creditorsAfterOneYear: CREDITORS_AFTER,
  amountsOwedToDirectors: concept("AmountsOwedToDirectors", CREDITORS_AFTER.dimension, CREDITORS_AFTER.member),
  calledUpShareCapital: SHARE_CAPITAL,
  profitAndLossAccount: RETAINED_EARNINGS,
  capitalAndReserves: concept("Equity"),
  turnover: concept("TurnoverRevenue"),
  costOfSales: concept("CostSales"),
  grossProfit: concept("GrossProfitLoss"),
  administrativeExpenses: concept("AdministrativeExpenses"),
  operatingProfit: concept("OperatingProfitLoss"),
  interestReceivable: concept("OtherInterestReceivableSimilarIncomeFinanceIncome"),
  profitBeforeTax: concept("ProfitLossOnOrdinaryActivitiesBeforeTax"),
  tax: concept("TaxTaxCreditOnProfitOrLossOnOrdinaryActivities"),
  profit: concept("ProfitLoss"),
};

const FRS_105_CONCEPTS = {
  calledUpShareCapitalNotPaid: FRS_105_LINES.calledUpShareCapitalNotPaid,
  fixedAssets: FRS_105_LINES.fixedAssets,
  currentAssets: FRS_105_LINES.currentAssets,
  prepaymentsAccruedIncome: FRS_105_LINES.prepaymentsAccruedIncome,
  creditorsWithinOneYear: CREDITORS_WITHIN,
  creditorsAfterOneYear: CREDITORS_AFTER,
  provisionsForLiabilities: FRS_105_LINES.provisionsForLiabilities,
  accrualsDeferredIncome: FRS_105_LINES.accrualsDeferredIncome,
  amountsOwedByDirectors: OWED_BY_DIRECTORS,
  calledUpShareCapital: SHARE_CAPITAL,
  profitAndLossAccount: RETAINED_EARNINGS,
  capitalAndReserves: concept("Equity"),
  turnover: FRS_105_LINES.turnover,
  profit: concept("ProfitLoss"),
};

function facts(values, concepts) {
  return Object.fromEntries(Object.entries(values).map(([line, value]) => [line, { value, ...concepts[line] }]));
}

/**
 * The FRS 105 and FRS 102 Section 1A lines of a Company book's accounts for
 * the year, by line, each with the concept it is filed under, from the
 * engine's published balance sheet and profit and loss account.
 * @param {Object} results - calculateFromDiyaGl output for a Company book
 * The intangible assets note's movements come beside them, as
 * `intangibleAssetNote` (costAtStart, additions, disposals,
 * amortisationAtStart, amortisationCharge, amortisationOnDisposals), when the
 * book's register carries any intangible asset in the year.
 * @returns {{frs105: Object<string, {value: number, concept: string, dimension?: string, member?: string}>, frs102: Object<string, {value: number, concept: string, dimension?: string, member?: string}>, intangibleAssetNote?: Object<string, number>}}
 */
export function accountsFacts(results) {
  const sheet = results?.PubBalSht;
  const published = results?.["PubP&L"];
  if (!sheet || !published) throw new Error("Only a Company (ltd) book's results carry the published statements accountsFacts reads");
  const at = (cells, cell) => cells[cell] ?? 0;
  const shareholdersFunds = at(sheet, "F39");
  const shareCapital = at(sheet, "F36");
  const owedByDirectors = Math.max(0, -at(sheet, "E29"));
  const creditorsAfterOneYear = at(sheet, "F31") + owedByDirectors;
  const profitAndLossAccount = shareholdersFunds - shareCapital;
  const prepayments = at(sheet, "E14");
  const accruals = at(sheet, "F32");
  // Debtors due after more than one year stay inside current assets and
  // debtors, shown apart (Schedule 1 Section B note (5)).
  const debtorsAfterOneYear = at(sheet, "F24");
  const calledUpShareCapitalNotPaid = at(sheet, "F5");
  const provisionsForLiabilities = at(sheet, "F27");
  const deferredTax = -at(results?.TrialBalance || {}, "EJ45") + 0;
  // Intangible assets (PubBalSht F8) stand beside the tangible (F6) inside
  // fixed assets.
  const intangibleAssets = at(sheet, "F8");
  const fixedAssets = at(sheet, "F6") + intangibleAssets;

  const turnover = at(published, "F9");
  const costOfSales = at(published, "F16");
  const administrativeExpenses = at(published, "F44");
  const profitBeforeTax = at(published, "F49");
  const tax = at(published, "F50");
  const grossProfit = turnover - costOfSales;
  const operatingProfit = grossProfit - administrativeExpenses;

  return {
    frs105: facts(
      {
        calledUpShareCapitalNotPaid,
        fixedAssets,
        currentAssets: at(sheet, "E13") + owedByDirectors + debtorsAfterOneYear,
        prepaymentsAccruedIncome: prepayments,
        creditorsWithinOneYear: at(sheet, "E20"),
        creditorsAfterOneYear,
        provisionsForLiabilities,
        accrualsDeferredIncome: accruals,
        amountsOwedByDirectors: owedByDirectors,
        calledUpShareCapital: shareCapital,
        profitAndLossAccount,
        capitalAndReserves: shareholdersFunds,
        turnover,
        profit: at(published, "F51"),
      },
      FRS_105_CONCEPTS,
    ),
    frs102: facts(
      {
        calledUpShareCapitalNotPaid,
        fixedAssets,
        intangibleAssets,
        stocks: at(sheet, "E10"),
        debtors: at(sheet, "E11") + owedByDirectors + prepayments + debtorsAfterOneYear,
        tradeDebtors: at(sheet, "E11"),
        debtorsAfterOneYear,
        prepayments,
        otherDebtors: 0,
        amountsOwedByDirectors: owedByDirectors,
        cashAtBank: at(sheet, "E12"),
        bankLoansOverdrafts: at(sheet, "E19"),
        tradeCreditors: at(sheet, "E16"),
        corporationTax: at(sheet, "E17"),
        taxationSocialSecurity: at(sheet, "E18"),
        otherCreditors: 0,
        accruals,
        creditorsAfterOneYear,
        provisionsForLiabilities,
        deferredTax,
        amountsOwedToDirectors: Math.max(0, at(sheet, "E29")),
        calledUpShareCapital: shareCapital,
        profitAndLossAccount,
        capitalAndReserves: shareholdersFunds,
        turnover,
        costOfSales,
        grossProfit,
        administrativeExpenses,
        operatingProfit,
        interestReceivable: profitBeforeTax - operatingProfit,
        profitBeforeTax,
        tax,
        profit: profitBeforeTax - tax,
      },
      FRS_102_CONCEPTS,
    ),
    ...intangibleAssetNoteOf(results?.PubNotes || {}),
  };
}

// PubNotes note 5, rows 44 to 50: the movements Submit's intangible assets
// note takes (INTANGIBLE_ASSET_FIELDS), when any is not nil.
function intangibleAssetNoteOf(notes) {
  const note = {
    costAtStart: notes.D44 ?? 0,
    additions: notes.D45 ?? 0,
    disposals: notes.D46 ?? 0,
    amortisationAtStart: notes.D48 ?? 0,
    amortisationCharge: notes.D49 ?? 0,
    amortisationOnDisposals: notes.D50 ?? 0,
  };
  return Object.values(note).some((value) => Math.abs(value) >= 0.005) ? { intangibleAssetNote: note } : {};
}
