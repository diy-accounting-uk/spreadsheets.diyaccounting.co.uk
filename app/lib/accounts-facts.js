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
// statement accounts is already a creditor on the sheet (PubBalSht E19).
// E19 also carries the loans, finance leases and hire purchase due within one
// year (TrialBalance row 41). The filed accounts show the loans' part as bank
// loans and the finance leases and hire purchase as other creditors, so the
// bank loans and overdrafts keep E19 less the lease and hire purchase part.
//
// The sheet shows the directors' loan account as due after more than one year
// (E29), in credit or overdrawn. The filed accounts show what the company owes
// the directors as due within one year: a book states no term for the loan, so
// it is repayable on demand and the company has no unconditional right to defer
// its settlement for twelve months (FRS 102 4.7, FRS 105 4.4). They show an
// overdrawn account as a current asset (FRS 105) or a debtor (FRS 102). So the
// creditors due after more than one year keep only the long-term creditors.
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
  amountsOwedToDirectors: concept("AmountsOwedToDirectors", CREDITORS_WITHIN.dimension, CREDITORS_WITHIN.member),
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
 * book's register carries any intangible asset in the year. The previous
 * year's profit and loss lines come as `priorYear` ({frs105, frs102}, from
 * the published profit and loss account's column B) when column B holds a
 * figure, which a book stating the previous year's profit and loss fills; the
 * creditors due within and after one year the previous year closed on come
 * beside them, from the trial balance's opening column.
 * @returns {{frs105: Object<string, {value: number, concept: string, dimension?: string, member?: string}>, frs102: Object<string, {value: number, concept: string, dimension?: string, member?: string}>, intangibleAssetNote?: Object<string, number>}}
 */
export function accountsFacts(results) {
  const sheet = results?.PubBalSht;
  const published = results?.["PubP&L"];
  if (!sheet || !published) throw new Error("Only a Company (ltd) book's results carry the published statements accountsFacts reads");
  const at = (cells, cell) => cells[cell] ?? 0;
  const shareholdersFunds = at(sheet, "F39");
  const shareCapital = at(sheet, "F36");
  const owedToDirectors = Math.max(0, at(sheet, "E29"));
  const owedByDirectors = Math.max(0, -at(sheet, "E29"));
  const creditorsAfterOneYear = at(sheet, "F31") + owedByDirectors - owedToDirectors;
  const profitAndLossAccount = shareholdersFunds - shareCapital;
  const prepayments = at(sheet, "E14");
  const accruals = at(sheet, "F32");
  // Debtors due after more than one year stay inside current assets and
  // debtors, shown apart (Schedule 1 Section B note (5)).
  const debtorsAfterOneYear = at(sheet, "F24");
  const calledUpShareCapitalNotPaid = at(sheet, "F5");
  const provisionsForLiabilities = at(sheet, "F27");
  const deferredTax = -at(results?.TrialBalance || {}, "EJ45") + 0;
  // TrialBalance row 41 holds the hire purchase part due within one year
  // (HPfinance M2), the finance lease part (Leases AC15) and the loans' part
  // (the loan register's year-end journal on loans-due-within-one-year). The first two are other
  // creditors; the loans' part is a bank loan.
  const dueWithinOneYear = -at(results?.TrialBalance || {}, "EJ41") + 0;
  const leasesAndHirePurchaseWithinOneYear =
    at(results?.["Fixedassets.xlsx!HPfinance"] || {}, "M2") + at(results?.["Fixedassets.xlsx!Leases"] || {}, "AC15");
  const loansWithinOneYear =
    Math.abs(dueWithinOneYear - leasesAndHirePurchaseWithinOneYear) < 0.005 ? 0 : dueWithinOneYear - leasesAndHirePurchaseWithinOneYear;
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
        creditorsWithinOneYear: at(sheet, "E20") + owedToDirectors,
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
        bankLoansOverdrafts: at(sheet, "E19") - dueWithinOneYear + loansWithinOneYear,
        tradeCreditors: at(sheet, "E16"),
        corporationTax: at(sheet, "E17"),
        taxationSocialSecurity: at(sheet, "E18"),
        otherCreditors: leasesAndHirePurchaseWithinOneYear,
        accruals,
        creditorsAfterOneYear,
        provisionsForLiabilities,
        deferredTax,
        amountsOwedToDirectors: owedToDirectors,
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
    ...priorYearOf(published, results?.TrialBalance || {}, results?.OpenAccounts || {}),
  };
}

// The creditors the previous year closed with, from the opening column (D) of
// the trial balance, which holds the position the year opened on. The
// hire purchase, lease and loan parts due within one year open on row 41, so
// the split between creditors due within and after one year is the one the
// year before closed on. The loans' part is OpenAccounts G31, a bank loan;
// the rest of row 41 is other creditors. The lines are the ones accountsFacts
// gives the year's own creditors, by the same rules but one: what the company
// owed the directors stays due after more than one year, where the previous
// year's accounts were filed with it.
function priorYearCreditorsOf(trialBalance, openAccounts) {
  const at = (row) => trialBalance[`D${row}`] ?? 0;
  const statementAccounts = at(22) + at(23) + at(24);
  const loansWithinOneYear = openAccounts.G31 ?? 0;
  const bankLoansOverdrafts = (statementAccounts < 0 ? -statementAccounts : 0) + loansWithinOneYear;
  const leasesAndHirePurchaseWithinOneYear = -at(41) - loansWithinOneYear + 0;
  const owedToDirectors = -at(39);
  const owedByDirectors = Math.max(0, -owedToDirectors);
  const tradeCreditors = -(at(28) + at(29) + at(30) + at(31));
  const corporationTax = -at(35);
  const taxationSocialSecurity = -(at(32) + at(33) + at(34));
  const creditorsAfterOneYear = owedToDirectors + -at(40) + owedByDirectors;
  return {
    frs105: facts(
      {
        creditorsWithinOneYear:
          tradeCreditors + corporationTax + taxationSocialSecurity + bankLoansOverdrafts + leasesAndHirePurchaseWithinOneYear,
        creditorsAfterOneYear,
      },
      FRS_105_CONCEPTS,
    ),
    frs102: facts(
      {
        bankLoansOverdrafts,
        tradeCreditors,
        corporationTax,
        taxationSocialSecurity,
        otherCreditors: leasesAndHirePurchaseWithinOneYear,
        creditorsAfterOneYear,
      },
      FRS_102_CONCEPTS,
    ),
  };
}

// The previous year's lines: the profit and loss from PubP&L column B, which
// reads the previous year's block on OpenAccounts, and the creditors from
// the trial balance's opening column. A book that states no previous year
// leaves column B nil, and has none.
function priorYearOf(published, trialBalance, openAccounts) {
  const at = (cell) => published[cell] ?? 0;
  if (["B9", "B16", "B44", "B49", "B50", "B52"].every((cell) => Math.abs(at(cell)) < 0.005)) return {};
  const turnover = at("B9");
  const costOfSales = at("B16");
  const administrativeExpenses = at("B44");
  const profitBeforeTax = at("B49");
  const tax = at("B50");
  const grossProfit = turnover - costOfSales;
  const operatingProfit = grossProfit - administrativeExpenses;
  const creditors = priorYearCreditorsOf(trialBalance, openAccounts);
  return {
    priorYear: {
      frs105: {
        ...facts({ turnover, profit: profitBeforeTax - tax }, FRS_105_CONCEPTS),
        ...creditors.frs105,
      },
      frs102: {
        ...facts(
          {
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
        ...creditors.frs102,
      },
    },
  };
}

/**
 * The average number of people the company employed in the book's year: for
 * each month of the period, the employees and directors with a payroll line
 * dated in that month, averaged over the months, to two decimal places.
 * @param {Object} book - a diya-gl book
 * @param {Array<Object>} lines - its lines
 * @returns {number}
 */
export function averageEmployees(book, lines) {
  const isoDay = (value) => (value instanceof Date ? value.toISOString() : String(value)).slice(0, 10);
  const start = isoDay(book.documentInfo.periodCoveredStart);
  const end = isoDay(book.documentInfo.periodCoveredEnd);
  const months = [];
  const [startYear, startMonth] = start.split("-").map(Number);
  for (let index = 0; ; index++) {
    const month = new Date(Date.UTC(startYear, startMonth - 1 + index, 1)).toISOString().slice(0, 7);
    if (month > end.slice(0, 7)) break;
    months.push(month);
  }
  const people = new Map(months.map((month) => [month, new Set()]));
  for (const line of lines) {
    if (line.sourceJournalID !== "payroll") continue;
    const date = isoDay(line.postingDate);
    if (date < start || date > end) continue;
    people.get(date.slice(0, 7))?.add(line["diya-gl:employeeID"] || line.detailComment || "");
  }
  if (months.length === 0) return 0;
  const total = [...people.values()].reduce((count, set) => count + set.size, 0);
  return Math.round((total / months.length) * 100) / 100;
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
