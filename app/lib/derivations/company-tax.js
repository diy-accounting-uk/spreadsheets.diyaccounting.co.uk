// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// company-tax.js — the Corporation Tax computation of a Company book, for the
// company tax return and the accounts to share. The profit, the add-backs and
// the asset schedule are the calculator's own; the capital allowances, the
// charge and the reliefs are worked here by the statute, and every figure that
// parts from the Company workbook's own computation is named with both amounts.
//
// Four things differ from the workbook, which works on a trade that goes on
// for one period with a full year's allowances, takes the whole of a sale off
// the pool, and nets a loss off interest:
//   - what is left in the pools is given in full when the trade ends (CAA 2001
//     s.55, s.65), and the annual investment allowance has a limit (s.51A);
//   - a sale takes no more off a pool than the asset cost (CAA 2001 s.62);
//   - an accounting period is twelve months at most, and a shorter one has its
//     allowances reduced (CTA 2009 s.10, CAA 2001 s.51A, s.56);
//   - a trading loss meets other profits only on a claim (CTA 2010 s.37), and
//     a donation comes off total profits and not off the trade (CTA 2010 s.189).

import { calculateFromDiyaGl } from "../diya-gl-calculator.js";
import { bookAssetOf, diyaGlToScenario } from "../diya-gl-loader.js";
import { loadTaxDataForBook, productOf } from "../product-workbook.js";
import { postedLines } from "../posting-status.js";
import { linesTheYearCounts } from "../year-lines.js";
import { taxYearFileName } from "../tax-year.js";
import { linesWithUnclearSide } from "../calculators/itsa-records.js";
import { parseDate } from "../scenario-loader.js";
import { dateFromExcelSerial } from "../calculators/shared.js";
import { accountsFrameworkIsFrs102, ltdDonations, ltdScheduleRows } from "../calculators/ltd.js";
import { mainWritingDownPercent } from "../tax/capital-allowances.js";
import { apportionCorporationTax, financialYearNumber, financialYearRatesFor, financialYearsInPeriod } from "../tax/corporation-tax.js";

const DAY = 24 * 60 * 60 * 1000;
const HALF_PENNY = 0.005;
// CAA 2001 s.51A(5).
const ANNUAL_INVESTMENT_ALLOWANCE_LIMIT = 1000000;

const pence = (value) => Math.round(value * 100) / 100 + 0;
const isoDay = (date) => date.toISOString().slice(0, 10);
const sumOf = (items, value) => items.reduce((total, item) => total + value(item), 0);
const daysFrom = (start, end) => Math.round((end - start) / DAY) + 1;

// The last day of the twelve months that open on a day.
function twelveMonthsEnd(start) {
  const nextYear = new Date(Date.UTC(start.getUTCFullYear() + 1, start.getUTCMonth(), start.getUTCDate()));
  return new Date(nextYear - DAY);
}

// The accounting periods of the book's period of account: twelve months, then
// what is left (CTA 2009 s.10(1)(a)). ofYear is the part of twelve months a
// period covers, which its limits and allowances are reduced by.
function accountingPeriodsOf(book) {
  const { periodCoveredStart, periodCoveredEnd } = book.documentInfo ?? {};
  if (!periodCoveredEnd) throw new Error("The book states no year end (documentInfo periodCoveredEnd), so it has no accounting period");
  const lastDay = parseDate(periodCoveredEnd);
  const firstDay = periodCoveredStart
    ? parseDate(periodCoveredStart)
    : new Date(Date.UTC(lastDay.getUTCFullYear() - 1, lastDay.getUTCMonth(), lastDay.getUTCDate()) + DAY);
  if (firstDay > lastDay) throw new Error(`The book's year starts on ${isoDay(firstDay)}, after it ends on ${isoDay(lastDay)}`);
  const accountDays = daysFrom(firstDay, lastDay);
  const periods = [];
  for (let start = firstDay; start <= lastDay;) {
    const yearEnd = twelveMonthsEnd(start);
    const end = yearEnd < lastDay ? yearEnd : lastDay;
    const days = daysFrom(start, end);
    periods.push({ start, end, days, ofYear: days / daysFrom(start, yearEnd), ofAccount: days / accountDays });
    start = new Date(end.getTime() + DAY);
  }
  return periods;
}

// The schedule rows whose cost is relieved by capital allowances, each with
// its pool: the book marks an asset for the special rate pool, whether it was
// held when the year began or a line of the year bought it.
function pooledRows(book, lines, rows) {
  const assetsByID = new Map((book.fixedAssets ?? []).map((asset) => [asset.assetID, asset]));
  const assetIDOfLine = new Map(lines.map((line) => [line.entryNumber, line["diya-gl:assetID"]]));
  return rows
    .filter((row) => row.claimsAllowances)
    .map((row) => {
      const assetID = assetIDOfLine.get(row.entryNumber);
      const asset = row.openingAsset ? bookAssetOf(row.openingAsset) : assetsByID.get(assetID);
      return {
        ...row,
        pool: asset?.capitalAllowancePool === "special" ? "specialRatePool" : "mainPool",
        assetID: asset?.assetID ?? row.leaseID ?? assetID ?? row.entryNumber,
        description: asset?.description ?? row.description,
      };
    });
}

// The assets the company still owns when the trade ends. Each comes off its
// pool at its market value then (CAA 2001 s.61(1)(f) and the Table, item 7), up
// to what it cost (s.62), and value is undefined until the caller gives it.
function ownedWhenTheTradeEnds(rows, values) {
  const owned = new Map();
  for (const row of rows.filter((candidate) => !candidate.disposed && candidate.cost > 0)) {
    const held = owned.get(row.assetID) ?? { assetID: row.assetID, description: row.description, pool: row.pool, cost: 0 };
    owned.set(row.assetID, { ...held, cost: held.cost + row.cost, value: values[row.assetID] });
  }
  const unknown = Object.keys(values).filter((assetID) => !owned.has(assetID));
  if (unknown.length > 0) throw new Error(`marketValues names ${unknown.join(", ")}, which the company does not own when the trade ends`);
  return [...owned.values()];
}

// A sale of an asset whose result is capital (CTA 2009 s.53). A leased asset
// with no allowances keeps its result, because its relief follows the
// accounts.
const isTangibleSale = (row) => row.disposed && !row.noCapitalAllowance;

const inPeriod = (day, period, { isFirst, isLast }) => (isFirst || day >= period.start) && (isLast || day <= period.end);

// One pool's year (CAA 2001 s.55 and s.56): what the disposal receipts leave
// of the pool writes down, or is a balancing allowance when the trade ends and
// every asset of the pool has come off it, and receipts above the pool are a
// balancing charge.
function poolMovement({ broughtForward, additions, disposalReceipts, writingDownPercent, ofYear, isFinal, isSettled }) {
  const left = broughtForward + additions - disposalReceipts;
  const balancingCharge = left < 0 ? -left : 0;
  const balancingAllowance = left > 0 && isFinal && isSettled ? left : 0;
  const writingDownAllowance = left > 0 && !isFinal ? (left * writingDownPercent * ofYear) / 100 : 0;
  return {
    broughtForward,
    additions,
    disposalReceipts,
    writingDownPercent,
    writingDownAllowance,
    balancingAllowance,
    balancingCharge,
    carriedForward: left > 0 ? left - writingDownAllowance - balancingAllowance : 0,
  };
}

// The allowances of one accounting period. The annual investment allowance
// takes the special rate assets first, because what it leaves in that pool
// writes down the more slowly.
function capitalAllowancesOf(rows, period, rates, broughtForward, position) {
  const { isFinal, stillOwned } = position;
  const bought = rows.filter((row) => row.acquiredInYear && inPeriod(dateFromExcelSerial(row.purchasedOn), period, position));
  const sold = rows.filter((row) => row.disposed && inPeriod(dateFromExcelSerial(row.disposedOn), period, position));
  let limitLeft = isFinal ? 0 : ANNUAL_INVESTMENT_ALLOWANCE_LIMIT * period.ofYear;
  let annualInvestmentAllowance = 0;
  const pools = {};
  for (const pool of ["specialRatePool", "mainPool"]) {
    const additions = bought.filter((row) => row.pool === pool);
    const qualifying = sumOf(
      additions.filter((row) => !row.car),
      (row) => row.cost,
    );
    const allowance = Math.min(qualifying, limitLeft);
    limitLeft -= allowance;
    annualInvestmentAllowance += allowance;
    const ownedInPool = isFinal ? stillOwned.filter((asset) => asset.pool === pool) : [];
    const valued = ownedInPool.filter((asset) => asset.value !== undefined);
    const movement = poolMovement({
      broughtForward: broughtForward[pool],
      additions: sumOf(additions, (row) => row.cost) - allowance,
      disposalReceipts:
        sumOf(
          sold.filter((row) => row.pool === pool),
          (row) => Math.min(row.disposalProceeds, row.cost),
        ) + sumOf(valued, (asset) => Math.min(asset.value, asset.cost)),
      writingDownPercent: rates[pool],
      ofYear: period.ofYear,
      isFinal,
      isSettled: valued.length === ownedInPool.length,
    });
    pools[pool] = { annualInvestmentAllowance: allowance, ...movement };
  }
  const allowanceOf = (pool) => pools[pool].writingDownAllowance + pools[pool].balancingAllowance;
  const allowances = annualInvestmentAllowance + allowanceOf("mainPool") + allowanceOf("specialRatePool");
  const balancingCharges = pools.mainPool.balancingCharge + pools.specialRatePool.balancingCharge;
  return { annualInvestmentAllowance, ...pools, allowances, balancingCharges, net: allowances - balancingCharges };
}

// A financial year runs from 1 April, so it has 366 days when the calendar year it ends in is a leap year.
const daysOfFinancialYear = (year) => daysFrom(new Date(Date.UTC(year, 3, 1)), new Date(Date.UTC(year + 1, 2, 31)));

// The charge for one accounting period, financial year by financial year. The
// limits are a year's, so a shorter period takes its part of them (CTA 2010
// s.18D(4)). Where the limits change inside the period, as they did on 1 April
// 2023, HMRC takes each side of the change as a period of its own, with its
// days' part of its own financial year's limits (Company Taxation Manual
// CTM03955). Where they do not, a year of twelve months keeps them whole,
// whichever financial years it touches (CTM03957).
function chargeOf(taxableTotalProfits, frankedInvestmentIncome, period, taxData, associatedCompanies) {
  const { years, totalDays } = financialYearsInPeriod(period.start, period.end);
  const fileYear = financialYearNumber(period.end);
  const ratesOfYears = years.map((year) => financialYearRatesFor(taxData, year.year, fileYear, year.days));
  const [first, second] = ratesOfYears;
  const limitsChange = years[1].days > 0 && (first.lowerLimit !== second.lowerLimit || first.upperLimit !== second.upperLimit);
  const perYear = ratesOfYears.map((rates, index) => {
    // apportionCorporationTax gives each year its days' share of the limits it is handed.
    const part = limitsChange ? totalDays / daysOfFinancialYear(years[index].year) : period.ofYear;
    return { ...rates, lowerLimit: rates.lowerLimit * part, upperLimit: rates.upperLimit * part };
  });
  const charge = apportionCorporationTax(taxableTotalProfits, years, totalDays, { perYear, associatedCompanies, frankedInvestmentIncome });
  const taxBeforeRelief = pence(charge.taxBeforeRelief);
  const tax = pence(charge.tax);
  const financialYears = charge.rows
    .filter((row) => row.days > 0)
    .map((row) => ({ year: row.year, profit: row.profitShare, ratePercent: row.ratePercent, tax: pence(row.taxBeforeRelief) }));
  // The last year takes the penny that rounding each year alone would lose, so that the years add up to the tax.
  const last = financialYears[financialYears.length - 1];
  last.tax = pence(taxBeforeRelief - sumOf(financialYears.slice(0, -1), (year) => year.tax));
  return { financialYears, limitsChange, taxBeforeRelief, marginalRelief: pence(taxBeforeRelief - tax), tax };
}

// All that a pool allows, for its box: HMRC's guide to the return puts the annual
// investment allowance in the pool's box as well as in box 690.
const allowancesOfPool = (pool) => pool.annualInvestmentAllowance + pool.writingDownAllowance + pool.balancingAllowance;

// The CT600 boxes a period answers, by number, to the penny. A box with
// nothing to say is left out, and the return's own whole-pound rounding is the
// caller's.
function boxesOf(period) {
  const { profits, losses, charge, capitalAllowances: allowances } = period;
  const [first, second] = charge.financialYears;
  const boxes = {
    155: Math.max(profits.tradingProfit, 0),
    160: losses.broughtForwardUsed,
    165: profits.netTradingProfit,
    170: Math.max(profits.interestReceived, 0),
    235: Math.max(profits.totalProfits, 0),
    275: losses.setAgainstTotalProfits,
    295: losses.setAgainstTotalProfits,
    300: Math.max(profits.totalProfits - losses.setAgainstTotalProfits, 0),
    305: profits.qualifyingDonations,
    315: profits.taxableTotalProfits,
    330: first.year,
    335: first.profit,
    340: first.ratePercent,
    345: first.tax,
    430: charge.taxBeforeRelief,
    435: charge.marginalRelief,
    440: charge.tax,
    620: profits.frankedInvestmentIncome,
    690: allowances.annualInvestmentAllowance,
    695: allowancesOfPool(allowances.specialRatePool),
    700: allowances.specialRatePool.balancingCharge,
    705: allowancesOfPool(allowances.mainPool),
    710: allowances.mainPool.balancingCharge,
    780: losses.lossOfThePeriod,
  };
  // Boxes 327 and 328 take the place of 326 where the limits changed inside the period, by HMRC's guide to the return.
  if (charge.limitsChange) Object.assign(boxes, { 327: period.associatedCompanies, 328: period.associatedCompanies });
  else boxes[326] = period.associatedCompanies;
  if (second) Object.assign(boxes, { 380: second.year, 385: second.profit, 390: second.ratePercent, 395: second.tax });
  const optional = new Set([160, 170, 275, 295, 305, 435, 620, 690, 695, 700, 705, 710, 780]);
  return Object.fromEntries(
    Object.entries(boxes)
      .map(([box, value]) => [box, pence(value)])
      .filter(([box, value]) => value !== 0 || !optional.has(Number(box))),
  );
}

function periodAnswer(accounts, rows, period, carried, options) {
  const { taxData, associatedCompanies, lossClaimed, position } = options;
  const share = (value) => value * period.ofAccount;
  const adjustments = {
    amortisationOfGoodwill: share(accounts.amortisationOfGoodwill),
    depreciation: share(accounts.depreciation),
    entertaining: share(accounts.entertaining),
    lossOnAssetsSold: share(accounts.lossOnAssetsSold),
    qualifyingDonations: share(accounts.qualifyingDonations),
  };
  const operatingProfit = share(accounts.operatingProfit);
  const adjustedProfit = operatingProfit + sumOf(Object.values(adjustments), (value) => value);
  const rates = {
    mainPool: mainWritingDownPercent(taxData, period.start, period.end),
    specialRatePool: Math.round(taxData.capital_allowances.writing_down_allowance_special * 10000) / 100,
  };
  const capitalAllowances = capitalAllowancesOf(rows, period, rates, carried.pools, position);

  const tradingProfit = adjustedProfit - capitalAllowances.net;
  const broughtForwardUsed = Math.min(carried.losses, Math.max(tradingProfit, 0));
  const netTradingProfit = Math.max(tradingProfit, 0) - broughtForwardUsed;
  const lossOfThePeriod = Math.max(-tradingProfit, 0);
  const interestReceived = share(accounts.interestReceived);
  const totalProfits = netTradingProfit + interestReceived;
  const setAgainstTotalProfits = Math.min(lossClaimed, lossOfThePeriod, Math.max(totalProfits, 0));
  const beforeDonations = Math.max(totalProfits - setAgainstTotalProfits, 0);
  // A donation comes off the period it is made in (CTA 2010 s.189(4)), whatever share of the year's profit held it.
  const donationsMade = sumOf(
    accounts.donations.filter((donation) => inPeriod(donation.date, period, position)),
    (donation) => donation.amount,
  );
  const qualifyingDonations = Math.min(Math.max(donationsMade, 0), beforeDonations);
  const taxableTotalProfits = beforeDonations - qualifyingDonations;
  const frankedInvestmentIncome = share(accounts.frankedInvestmentIncome);
  // A loss goes on only to a period in which the company still carries on the trade (CTA 2010 s.45A(1)(c), s.45B(1)(c)).
  const unrelieved = carried.losses - broughtForwardUsed + lossOfThePeriod - setAgainstTotalProfits;

  const answer = {
    start: isoDay(period.start),
    end: isoDay(period.end),
    days: period.days,
    associatedCompanies,
    profitInTheAccounts: operatingProfit + interestReceived,
    operatingProfit,
    adjustments,
    adjustedProfit,
    capitalAllowances,
    profits: {
      tradingProfit,
      netTradingProfit,
      interestReceived,
      totalProfits,
      qualifyingDonations,
      taxableTotalProfits,
      frankedInvestmentIncome,
    },
    losses: {
      broughtForward: carried.losses,
      broughtForwardUsed,
      lossOfThePeriod,
      setAgainstTotalProfits,
      carriedForward: position.isFinal ? 0 : unrelieved,
      endedWithTheTrade: position.isFinal ? unrelieved : 0,
    },
    charge: chargeOf(taxableTotalProfits, frankedInvestmentIncome, period, taxData, associatedCompanies),
  };
  return { ...answer, boxes: boxesOf(answer) };
}

// ── The accounts ───────────────────────────────────────────────────────────

// The figures of the accounts that hold the tax, as the workbook has them and
// as this computation's tax makes them. The deferred tax provision follows the
// pools and the year's rate, by the rule the workbook's own provision takes
// (FRS 102 29.6 to 29.13), under FRS 102 Section 1A alone.
function accountsFigures(book, results, rows, periods, tax, smallProfitsRate) {
  const { "CorporationTax": sheet, "PubP&L": profitAndLoss, "PubBalSht": balanceSheet } = results;
  const taxable = sumOf(periods, (period) => period.profits.taxableTotalProfits);
  const last = periods[periods.length - 1].capitalAllowances;
  const timingDifference =
    sheet.K41 + sumOf(rows, (row) => row.poolCarriedForward) - last.mainPool.carriedForward - last.specialRatePool.carriedForward;
  const averageRate = Math.round(taxable * 100) > 0 ? tax / taxable : smallProfitsRate;
  const deferredTax = accountsFrameworkIsFrs102(book) ? Math.max(0, pence(timingDifference * averageRate)) : 0;

  const taxMore = pence(tax - sheet.K35);
  const deferredMore = pence(deferredTax - sheet.K43);
  const chargeMore = pence(taxMore + deferredMore);
  const figure = (workbook, more) => ({ workbook: pence(workbook), amount: pence(workbook + more), difference: pence(more) });
  return {
    corporationTaxCharge: figure(sheet.K35, taxMore),
    taxOnProfit: figure(profitAndLoss.F50, chargeMore),
    profitAfterTax: figure(profitAndLoss.F51, -chargeMore),
    retainedProfitForTheYear: figure(profitAndLoss.F54, -chargeMore),
    corporationTaxCreditor: figure(balanceSheet.E17, taxMore),
    creditorsWithinOneYear: figure(balanceSheet.E20, taxMore),
    netCurrentAssets: figure(balanceSheet.F22, -taxMore),
    totalAssetsLessCurrentLiabilities: figure(balanceSheet.F26, -taxMore),
    deferredTaxProvision: figure(sheet.K43, deferredMore),
    provisionsForLiabilities: figure(balanceSheet.F27, deferredMore),
    netAssets: figure(balanceSheet.F33, -chargeMore),
    reserves: figure(balanceSheet.F39 - balanceSheet.F36, -chargeMore),
    shareholdersFunds: figure(balanceSheet.F39, -chargeMore),
  };
}

// ── What parts from the workbook ───────────────────────────────────────────

const money = (value) =>
  `${value < 0 ? "-" : ""}£${Math.abs(value).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function listed(words) {
  return words.length > 1 ? `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}` : words[0];
}

const NEW_PLANT_CAN_TAKE_MORE =
  "If what you bought was new and not second-hand, your company can claim more: full expensing gives 100% of new plant, and 50% of new plant in the special rate pool. Your records do not say what was new, so neither is claimed here.";
// CAA 2001 s.62.
const SOLD_ABOVE_COST =
  "The workbook takes all that a sale brought off your pool, but the law takes off no more than the asset cost, and what a sale brings above that can be a chargeable gain.";
const LIMITS_BEGAN_IN_THE_YEAR =
  "The limits for the lower rate began on 1 April 2023, inside your year. HMRC takes your days from then as a part of the 366 days to 31 March 2024, and the workbook takes them as a part of 365.";
const NEW_CAR_CAN_TAKE_MORE =
  "If a car you bought was new and gives off no emissions, your company can claim 100% of what it cost. Your records do not say so, so that is not claimed here.";
// CAA 2001 s.45S, and s.45D(1B) for a company.
const FULL_EXPENSING_FROM = Date.UTC(2023, 3, 1);
const ZERO_EMISSION_CARS_UNTIL = Date.UTC(2027, 2, 31);

function periodInWords(periods) {
  if (periods.length > 1) return "your accounts cover more than twelve months, so they make more than one accounting period";
  return `your accounting period is ${periods[0].days} days, and a period under twelve months takes only its part of a year's figures`;
}

// Whether a period's relief takes the limits by a financial year of 366 days where the workbook takes them by 365.
function limitsPartFromTheWorkbook({ start, charge }) {
  if (!charge.limitsChange || charge.marginalRelief === 0) return false;
  const firstDay = parseDate(start);
  return daysFrom(firstDay, twelveMonthsEnd(firstDay)) !== daysOfFinancialYear(charge.financialYears.at(-1).year);
}

function workbookDifferencesOf(results, accounts, periods, figures, wholeYear, tradeCeased) {
  const sheet = results.CorporationTax;
  const total = (value) => sumOf(periods, value);
  const allowancesOf = (value) => total((period) => value(period.capitalAllowances));
  const differences = [];
  const causes = [];
  const compare = (figure, workbook, amount, reason, cause) => {
    if (Math.abs(workbook - amount) < HALF_PENNY) return;
    differences.push({ figure, workbook: pence(workbook), amount: pence(amount), reason });
    if (cause && !causes.includes(cause)) causes.push(cause);
  };
  const givenOn = (pool) => allowancesOf((allowances) => allowances[pool].writingDownAllowance + allowances[pool].balancingAllowance);
  const mainPoolGiven = givenOn("mainPool");
  const investmentGiven = allowancesOf((allowances) => allowances.annualInvestmentAllowance);
  // What a single period under twelve months takes off a full year's writing-down allowance.
  const forTheDays = (given) => (periods.length === 1 && !wholeYear && !tradeCeased ? pence(given / accounts.ofYear) - pence(given) : 0);
  const poolReason = (pool) => {
    const reasons = [];
    if (accounts.poolsWaitingForValue.has(pool)) {
      reasons.push(
        "You say that the trade has ended while your company still owns assets in this pool, and each comes off it at what it was worth then, so nothing is given until you say what that was.",
      );
    } else if (tradeCeased) {
      reasons.push("You say that the trade has ended, so what is left in the pool is given in full in this period.");
    }
    if (accounts.soldAboveCost) reasons.push(SOLD_ABOVE_COST);
    if (accounts.aboveInvestmentLimit) {
      reasons.push("What you spent above the annual investment allowance goes in the pool and writes down there.");
      if (accounts.newPlantCanTakeMore) reasons.push(NEW_PLANT_CAN_TAKE_MORE);
    }
    if (!wholeYear && !tradeCeased) {
      const less = forTheDays(givenOn(pool));
      const part = reasons.length > 0 && less > 0 ? `, which is ${money(less)} of the difference` : "";
      reasons.push(`The workbook works out a full year's allowance, but ${periodInWords(periods)}${part}.`);
    }
    return reasons.join(" ");
  };
  const investmentReason = () => {
    if (tradeCeased) return "No annual investment allowance is given for the period in which the trade ends.";
    const reasons = [];
    if (accounts.costOfLongFundingLeases > 0) {
      reasons.push(
        `The workbook gives no annual investment allowance on an asset that you lease, but a long funding lease gives your company the allowances as its owner, on ${money(accounts.costOfLongFundingLeases)}.`,
      );
    }
    if (accounts.aboveInvestmentLimit) {
      reasons.push(
        `The workbook gives the annual investment allowance on everything you bought, but it stops at £1,000,000 for a year${wholeYear ? "" : ", or the part of a year that a shorter period covers"}.`,
      );
      if (accounts.newPlantCanTakeMore) reasons.push(NEW_PLANT_CAN_TAKE_MORE);
    }
    return reasons.join(" ");
  };

  compare(
    "qualifyingDonations",
    0,
    accounts.qualifyingDonations,
    "The workbook takes donations to charity off your trading profit, and the tax return takes them off your total profits, in a box of their own.",
    "your donations to charity",
  );
  compare("annualInvestmentAllowance", sheet.I15, investmentGiven, investmentReason(), "your capital allowances");
  compare(
    "mainPoolAllowance",
    sheet.I16 + sheet.I17 - accounts.workbookSpecialRateAllowance,
    mainPoolGiven,
    poolReason("mainPool"),
    "your capital allowances",
  );
  compare(
    "specialRatePoolAllowance",
    accounts.workbookSpecialRateAllowance,
    givenOn("specialRatePool"),
    poolReason("specialRatePool"),
    "your capital allowances",
  );
  compare(
    "balancingCharges",
    // The sheet takes a charge off the allowances, so it stands there below nil.
    -sheet.I18 + 0,
    allowancesOf((allowances) => allowances.balancingCharges),
    tradeCeased
      ? "You say that the trade has ended, so each asset your company still owns comes off its pool at what it was worth then, and more than the pool held is charged."
      : accounts.soldAboveCost
        ? SOLD_ABOVE_COST
        : "What is left in a pool to take a sale off is not the same here as in the workbook, for the reasons its allowance gives.",
    "your capital allowances",
  );
  compare(
    "tradingProfit",
    sheet.K22,
    total((period) => period.profits.tradingProfit),
    `The trading profit follows ${listed(causes)}.`,
  );
  const profitCauses = [...causes];
  const lossSet = total((period) => period.losses.setAgainstTotalProfits);
  // A return claims whole pounds, so a claim that leaves pence behind is for the whole loss.
  const leavesAPound = ({ losses, profits }) =>
    Math.min(losses.lossOfThePeriod, Math.max(profits.totalProfits, 0)) - losses.setAgainstTotalProfits >= 1;
  const partOfLossClaimed = lossSet > 0 && periods.some(leavesAPound);
  const workbookLossSet = results.CT600.Z98 ?? 0;
  const partsByPenceAlone = lossSet > 0 && Math.abs(workbookLossSet - lossSet) < 1;
  compare(
    "lossesBroughtForwardUsed",
    sheet.K26,
    total((period) => period.losses.broughtForwardUsed),
    "The workbook has no place for losses of earlier years, and you say that you have some to set against this year's trading profit.",
    "your losses of earlier years",
  );
  if (!partsByPenceAlone)
    compare(
      "lossSetAgainstTotalProfits",
      workbookLossSet,
      lossSet,
      partOfLossClaimed
        ? "You claim a part of your trading loss against your other profits, and the workbook sets as much of it as they can take."
        : lossSet > 0
          ? `The loss set against your other profits follows ${listed(profitCauses.length ? profitCauses : ["the length of your accounting period"])}.`
          : "The workbook sets this year's trading loss against your interest, but that is a choice your company makes by a claim, and no claim is made here.",
      "the use of your trading loss",
    );
  compare(
    "taxableTotalProfits",
    Math.max(sheet.K28, 0),
    total((period) => period.profits.taxableTotalProfits),
    `The profit that is taxed follows ${listed(causes.length ? causes : ["the length of your accounting period"])}.`,
    "the profit that is taxed",
  );
  const taxReasons = [];
  const limitsPart = periods.some(limitsPartFromTheWorkbook);
  if (!wholeYear) taxReasons.push(`The workbook charges one period with a full year's allowances, but ${periodInWords(periods)}.`);
  if (accounts.associatedCompaniesDiffer) {
    taxReasons.push(
      "The limits for the lower rate are shared with associated companies, and you give another number of them than your records do.",
    );
  } else if (wholeYear && (causes.length > 0 || !limitsPart)) taxReasons.push("The tax follows the profit that is taxed.");
  if (limitsPart) taxReasons.push(LIMITS_BEGAN_IN_THE_YEAR);
  const taxReason = taxReasons.join(" ");
  const relief = total((period) => period.charge.marginalRelief);
  // The relief is the tax before it less the tax after it, each to the penny, so it can part by one from the sheet's own.
  if (Math.abs(results.CT600.Y133 - relief) > 0.015) compare("marginalRelief", results.CT600.Y133, relief, taxReason);
  const tax = total((period) => period.charge.tax);
  compare("corporationTax", sheet.K35, tax, taxReason);
  const { deferredTaxProvision } = figures;
  compare(
    "deferredTaxProvision",
    deferredTaxProvision.workbook,
    deferredTaxProvision.amount,
    "Deferred tax is worked out from what is left in the pools for tax and from the year's rate of tax, and those differ here.",
  );
  return differences;
}

// The first-year allowances that new plant and new cars can take. No book says
// "new", so the computation claims neither and says that a person can.
function allowancesNotClaimed(bought, newPlantCanTakeMore) {
  const isInTime = (row) => dateFromExcelSerial(row.purchasedOn).getTime() <= ZERO_EMISSION_CARS_UNTIL;
  return [
    ...(newPlantCanTakeMore ? [NEW_PLANT_CAN_TAKE_MORE] : []),
    ...(bought.some((row) => row.car && isInTime(row)) ? [NEW_CAR_CAN_TAKE_MORE] : []),
  ];
}

// ── The answer ─────────────────────────────────────────────────────────────

/**
 * The Corporation Tax computation of a Company book.
 * @param {Object} book - parsed book.toml
 * @param {Array} lines - parsed lines.jsonl entries
 * @param {{lossesBroughtForward?: number, claimLossAgainstTotalProfits?: number[], tradeCeased?: boolean, marketValues?: Object<string, number>,
 *   associatedCompanies?: number[], resources?: Object}} [params] - what a person answers and no book holds:
 *   lossesBroughtForward, the trading losses of earlier years, set against the trading profit;
 *   claimLossAgainstTotalProfits, how much of each accounting period's trading loss is claimed against its other
 *   profits (CTA 2010 s.37), up to the loss and up to those profits; tradeCeased, the trade ended in the last
 *   period; marketValues, what each asset still owned was worth when it did, by assetID; associatedCompanies,
 *   the count in each accounting period, in place of the book's own. The two lists have one entry for each of
 *   accountingPeriodEnds(book), in order. resources is the loader the tax data reads through (defaults to reading app/)
 * @returns {Promise<Object>} { periodStart, periodEnd, accountingPeriods, tax, lossesCarriedForward, poolsCarriedForward,
 *   accounts, soldAboveCost, workbookDifferences, sideUnclear }; diya-gl/README.md describes each
 */
export async function deriveCompanyTax(book, lines, params = {}) {
  if (!book || !lines) throw new Error("deriveCompanyTax requires a book and its lines");
  refuseOtherProducts(book);
  const taxData = await loadTaxDataForBook(book, { resources: params.resources });
  const results = calculateFromDiyaGl(book, lines, "ltd", taxData, diyaGlToScenario(book, lines, "ltd"));
  return companyTaxFromResults(book, lines, taxData, results, params);
}

function refuseOtherProducts(book) {
  if (productOf(book) !== "ltd") throw new Error("Only a Company book has a Corporation Tax computation");
}

function lossesParam(value = 0) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new Error("lossesBroughtForward is the trading losses of earlier years, as an amount of nil or more");
  }
  return value;
}

function marketValuesParam(values = {}, tradeCeased) {
  if (Object.keys(values).length > 0 && !tradeCeased)
    throw new Error("marketValues is for a trade that has ended, so tradeCeased goes with it");
  for (const [assetID, value] of Object.entries(values)) {
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
      throw new Error(`marketValues gives ${assetID} what is no amount of nil or more`);
    }
  }
  return values;
}

// An answer that a person gives for each accounting period, because each has a tax return of its own.
function checkPerPeriod(name, values, periods, isValid, what) {
  if (!Array.isArray(values) || values.length !== periods.length) {
    throw new Error(
      `${name} is a list with one entry for each accounting period, and the book's year has ${periods.length}: to ${listed(periods.map((period) => isoDay(period.end)))}`,
    );
  }
  if (!values.every(isValid)) throw new Error(`${name} gives for each accounting period ${what}, nil or more`);
}

const isCount = (value) => Number.isInteger(value) && value >= 0;
const isAmount = (value) => typeof value === "number" && Number.isFinite(value) && value >= 0;

/**
 * deriveCompanyTax's answer from results the caller already holds.
 * @param {Object} book - parsed book.toml
 * @param {Array} lines - parsed lines.jsonl entries
 * @param {Object} taxData - the book's tax year data
 * @param {Object} results - calculateFromDiyaGl output for the book and lines
 * @param {Object} [params] - as deriveCompanyTax takes them
 * @returns {Promise<Object>} what deriveCompanyTax resolves to
 */
export async function companyTaxFromResults(book, lines, taxData, results, params = {}) {
  refuseOtherProducts(book);
  const { resources, ...answers } = params;
  const names = accountingPeriodEnds(book).map((end) => taxYearFileName(parseDate(end), "ltd"));
  const periodTaxData = await Promise.all(
    names.map((taxYearName) => (taxYearName === names.at(-1) ? taxData : loadTaxDataForBook(book, { resources, taxYearName }))),
  );
  return companyTaxOfPeriods(book, lines, periodTaxData, results, answers);
}

/**
 * The last day of each accounting period of the book's year: one for a year
 * of twelve months or less, and two for a longer one.
 * @param {Object} book - parsed book.toml
 * @returns {string[]} YYYY-MM-DD, in order
 */
export function accountingPeriodEnds(book) {
  return accountingPeriodsOf(book).map((period) => isoDay(period.end));
}

/**
 * companyTaxFromResults for a caller that holds the tax data of every
 * accounting period, and so has nothing to load.
 * @param {Object} book - parsed book.toml
 * @param {Array} lines - parsed lines.jsonl entries
 * @param {Object[]} periodTaxData - the tax year data of each of accountingPeriodEnds(book); the last is the book's own
 * @param {Object} results - calculateFromDiyaGl output for the book and lines
 * @param {Object} [params] - as deriveCompanyTax takes them, without resources
 * @returns {Object} what deriveCompanyTax resolves to
 */
export function companyTaxOfPeriods(book, lines, periodTaxData, results, params = {}) {
  refuseOtherProducts(book);
  const taxData = periodTaxData.at(-1);
  const { tradeCeased = false } = params;
  const spans = accountingPeriodsOf(book);
  const lossesBroughtForward = lossesParam(params.lossesBroughtForward);
  const bookAssociates = results.CT600.Y118 ?? 0;
  const { associatedCompanies = spans.map(() => bookAssociates), claimLossAgainstTotalProfits = spans.map(() => 0) } = params;
  checkPerPeriod("associatedCompanies", associatedCompanies, spans, isCount, "a count of companies");
  checkPerPeriod(
    "claimLossAgainstTotalProfits",
    claimLossAgainstTotalProfits,
    spans,
    isAmount,
    "the amount of its trading loss that is claimed",
  );
  const sheet = results.CorporationTax;
  const scenario = diyaGlToScenario(book, lines, "ltd");
  const allRows = ltdScheduleRows(book, taxData, scenario);
  const rows = pooledRows(book, lines, allRows);
  const marketValues = marketValuesParam(params.marketValues, tradeCeased);
  const stillOwned = tradeCeased ? ownedWhenTheTradeEnds(rows, marketValues) : [];
  const toValue = stillOwned.filter((asset) => asset.value === undefined);

  const accounts = {
    // The sheet turns a credit round, so a nil can read as one below nil.
    operatingProfit: sheet.K5 + 0,
    interestReceived: sheet.K24 + 0,
    amortisationOfGoodwill: sheet.I7 ?? 0,
    depreciation: sheet.I8 ?? 0,
    entertaining: sheet.I9 ?? 0,
    lossOnAssetsSold: pence(sheet.I6 ?? 0),
    qualifyingDonations: results["MnthP&L"].B37 ?? 0,
    donations: ltdDonations(postedLines(linesTheYearCounts(book, lines)), scenario),
    frankedInvestmentIncome: sheet.K29 ?? 0,
    workbookSpecialRateAllowance: sumOf(
      allRows.filter((row) => row.specialRate),
      (row) => row.writingDownAllowance,
    ),
    soldAboveCost: rows.some((row) => row.disposed && row.disposalProceeds - row.cost >= HALF_PENNY),
    associatedCompaniesDiffer: associatedCompanies.some((count) => count !== bookAssociates),
    poolsWaitingForValue: new Set(toValue.map((asset) => asset.pool)),
    costOfLongFundingLeases: sumOf(
      rows.filter((row) => row.acquiredInYear && row.leaseID !== undefined),
      (row) => row.cost,
    ),
  };

  const heldFromLastYear = (pool) =>
    sumOf(
      rows.filter((row) => row.pool === pool && !row.acquiredInYear),
      (row) => row.taxWrittenDownValue,
    );
  let carried = {
    losses: lossesBroughtForward,
    pools: { mainPool: heldFromLastYear("mainPool"), specialRatePool: heldFromLastYear("specialRatePool") },
  };
  accounts.ofYear = spans[0].ofYear;
  const accountingPeriods = [];
  for (const [index, period] of spans.entries()) {
    const isLast = index === spans.length - 1;
    const answer = periodAnswer(accounts, rows, period, carried, {
      taxData: periodTaxData[index],
      associatedCompanies: associatedCompanies[index],
      lossClaimed: claimLossAgainstTotalProfits[index],
      position: { isFirst: index === 0, isLast, isFinal: isLast && tradeCeased, stillOwned },
    });
    accountingPeriods.push(answer);
    carried = {
      losses: answer.losses.carriedForward,
      pools: {
        mainPool: answer.capitalAllowances.mainPool.carriedForward,
        specialRatePool: answer.capitalAllowances.specialRatePool.carriedForward,
      },
    };
  }

  const tax = pence(sumOf(accountingPeriods, (period) => period.charge.tax));
  const smallProfitsRate = taxData.corporation_tax.small_profits_rate;
  const figures = accountsFigures(book, results, allRows, accountingPeriods, tax, smallProfitsRate);
  const wholeYear = spans.length === 1 && spans[0].ofYear === 1;
  const bought = rows.filter((row) => row.acquiredInYear);
  const investmentGiven = sumOf(accountingPeriods, (period) => period.capitalAllowances.annualInvestmentAllowance);
  const plantBought = sumOf(
    bought.filter((row) => !row.car),
    (row) => row.cost,
  );
  accounts.aboveInvestmentLimit = !tradeCeased && plantBought - investmentGiven >= HALF_PENNY;
  accounts.newPlantCanTakeMore =
    accounts.aboveInvestmentLimit &&
    bought.some((row) => !row.car && dateFromExcelSerial(row.purchasedOn).getTime() >= FULL_EXPENSING_FROM);
  return {
    periodStart: accountingPeriods[0].start,
    periodEnd: accountingPeriods[accountingPeriods.length - 1].end,
    accountingPeriods,
    tax,
    lossesCarriedForward: pence(carried.losses),
    poolsCarriedForward: { mainPool: pence(carried.pools.mainPool), specialRatePool: pence(carried.pools.specialRatePool) },
    accounts: figures,
    assetsToValue: toValue.map(({ assetID, description, cost }) => ({ assetID, description, cost: pence(cost) })),
    couldClaimMore: allowancesNotClaimed(bought, accounts.newPlantCanTakeMore),
    soldAboveCost: allRows
      .filter((row) => isTangibleSale(row) && row.disposalProceeds - row.cost >= HALF_PENNY)
      .map((row) => ({
        description: row.openingAsset?.description ?? row.description,
        cost: pence(row.cost),
        proceeds: pence(row.disposalProceeds),
      })),
    workbookDifferences: workbookDifferencesOf(results, accounts, accountingPeriods, figures, wholeYear, tradeCeased),
    sideUnclear: linesWithUnclearSide(linesTheYearCounts(book, postedLines(lines))),
  };
}
