// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// taxi.js — JS calculation engine for the Taxi Driver product.

import {
  TAXI_SALES_ACCOUNT,
  TAXI_OTHER_INCOME_ACCOUNT,
  TAXI_PURCHASE_CODE_MAP,
  MONTH_ORDER,
  getMonthKey,
  buildTaxMonthByDate,
  signedAmount,
} from "../scenario-extractor.js";
import { fixedAssetAdditions, isLand, onCommercialBlock } from "../scenario-loader.js";
import { calculateIncomeTax } from "../tax/income-tax.js";
import { calculateNIClass4 } from "../tax/national-insurance.js";
import { calculateMileageAllowance } from "../tax/mileage.js";
import { sheetRound, sheetRoundUp, sheetRoundDown } from "../sheet-rounding.js";
import { aggregateByCode } from "./shared.js";
import { attributionWriter, entriesOf, entryOf } from "../entry-attribution.js";

// P&L monthly columns, Apr through Mar (matches app/products/taxi.js's own
// MONTH_COLS, verified against the template: 'Profit & Loss Acc'!C2:N2 read
// the Admin month-end dates in that order).
const MONTH_COLS = {
  apr: "C",
  may: "D",
  jun: "E",
  jul: "F",
  aug: "G",
  sep: "H",
  oct: "I",
  nov: "J",
  dec: "K",
  jan: "L",
  feb: "M",
  mar: "N",
};

// Business miles a line records: the distance a fare day was driven, or the
// distance a mileage-log entry claims at the approved rate. cellWrites gives
// the sheet the miles, and on a purchase gives them instead of the amount --
// a mileage-log entry buys nothing, its whole expense is the claim.
function carriesBusinessMiles(line) {
  return line.measurableUnitOfMeasure === "miles" && typeof line.measurableQuantity === "number";
}

// The Fixed Assets schedule. A capital addition lands in the "Cars bought in
// the year" block, which claims a Writing Down Allowance and never Annual
// Investment Allowance (verified against the template: Fixed Assets!J47 =
// IF(D47>0,D47*IF(R47="S",R$4,J$4)*(1-F47)," "), K47 =
// IF(D47>0,D47-D47*IF(R47="S",R$4,J$4)," "),
// where J4 = Admin!G5 and R4 = Admin!G6): the main rate, or the special rate
// for a car the book puts in the special pool. That is right for a car. An
// addition the book states is a purpose-built taxi or a van is not a car, so
// it lands in the "Fixed Assets incl Commercial vehicles bought after" block above
// (rows 36 to 43), which claims the Annual Investment Allowance (I36 =
// IF((D36>0),D36*I$4*(1-F36)," "), K36 = IF(D36>0,D36-D36*I$4," ") where I4
// = Admin!G4). On either block the private use share in column F reduces
// the allowance claimed. commercial is the allowance the commercial block
// claims, which the mileage comparison leaves out.
//
// A vehicle held when the year began claims on the value it was written down
// to. The commercial rows claim the main rate (J7 = IF((H7>0),
// H7*J$4*(1-F7)," "), K7 = IF(H7>0,H7-H7*J$4," ")). The car rows claim as a car
// bought in the year does (J18 = IF(H18>0,H18*IF(R18="S",R$4,J$4)*(1-F18)," "),
// K18 = IF(H18>0,H18-H18*IF(R18="S",R$4,J$4)," ")). Every row writes the value
// down by the whole allowance, whatever the private use (CAA 2001 s.205, s.207).
// heldCommercial is the commercial rows' claim, the sheet's J15. The sheet has no row for land, which claims nothing here.
function calculateFixedAssetSchedule(additions, held, taxData) {
  const wdaRate = taxData.capital_allowances.writing_down_allowance;
  const specialRate = taxData.capital_allowances.writing_down_allowance_special;
  const aiaRate = taxData.capital_allowances.annual_investment_allowance;
  const schedule = { D36: 0, D47: 0, I1: 0, J1: 0, K1: 0, P1: 0, Q1: 0, commercial: 0, heldCommercial: 0, pooledJ: 0, pooledK: 0 };
  const carRate = (asset) => {
    if (asset.special_rate && specialRate === undefined) {
      throw new Error("A car in the special pool needs the tax year's capital_allowances.writing_down_allowance_special");
    }
    return asset.special_rate ? specialRate : wdaRate;
  };
  let vehicleCount = 0;
  let plantCount = 0;
  for (const asset of additions.filter((one) => !isLand(one))) {
    const businessShare = 1 - (asset.private_use || 0);
    if (onCommercialBlock(asset)) {
      const aia = asset.cost * aiaRate;
      schedule.I1 += aia * businessShare;
      schedule.commercial += aia * businessShare;
      schedule.K1 += asset.cost - aia;
      if (businessShare === 1) schedule.pooledK += asset.cost - aia;
      if (plantCount++ === 0) schedule.D36 = asset.cost;
    } else {
      const wda = asset.cost * carRate(asset);
      schedule.J1 += wda * businessShare;
      schedule.K1 += asset.cost - wda;
      if (businessShare === 1) {
        schedule.pooledJ += wda;
        schedule.pooledK += asset.cost - wda;
      }
      if (vehicleCount++ === 0) schedule.D47 = asset.cost;
    }
  }
  for (const asset of held.filter((one) => !isLand(one))) {
    const value = asset.tax_wdv || 0;
    const businessShare = 1 - (asset.private_use || 0);
    const wda = value * (onCommercialBlock(asset) ? wdaRate : carRate(asset));
    schedule.J1 += wda * businessShare;
    if (onCommercialBlock(asset)) schedule.heldCommercial += wda * businessShare;
    schedule.K1 += value - wda;
    if (businessShare === 1) {
      schedule.pooledJ += wda;
      schedule.pooledK += value - wda;
    }
  }
  return schedule;
}

// The rows cellWrites fills: the "Cars bought in the year" block, the
// commercial block bought in the year, and the commercial block held before it.
const FIXED_ASSET_CAR_ROWS = [47, 48, 49, 50, 51];
const FIXED_ASSET_COMMERCIAL_ROWS = [36, 37, 38, 39, 40, 41, 42, 43];
const HELD_COMMERCIAL_ROWS = [7, 8, 9, 10, 11, 12, 13, 14];

// The SE Short capital allowance chain (verified against the template: 'SE
// Short'!D80 = IF(I1>0,I1,0), O80 = IF((J1+P1)>0,J1+P1,0), D85 =
// the small pools write-off, IF((K1+J1)<1000,K1,0) over the rows with no
// private use share, each of which is a pool of its own (CAA 2001 s.56A,
// s.206), O85 = IF(Q1>0,Q1,0)), and the Profit & Loss
// account's own Capital Allowances line (B10 = FixedAssets!I1+J1+P1-Q1,
// when the mileage allowance is not the route taken).
function seShortCapitalAllowances(fa) {
  const d80 = fa.I1 > 0 ? fa.I1 : 0;
  const o80 = fa.J1 + fa.P1 > 0 ? fa.J1 + fa.P1 : 0;
  const d85 = fa.pooledK + fa.pooledJ < 1000 ? fa.pooledK : 0;
  const o85 = fa.Q1 > 0 ? fa.Q1 : 0;
  return { d80, o80, d85, o85 };
}

// Group purchase amounts by code letter and month, for the Purchases
// sheets' own year-to-date-by-month structure that the P&L's monthly
// columns and VitalTax's quarterly re-sum both read from. cellWrites writes
// a purchase to the sheet named after its plain calendar month (it groups
// by the same getMonthKey() the scenario's own purchases table uses), not
// the week-based tab sales use, so a purchase dated just before the tax
// year's own 6 April start still lands somewhere.
// entriesByMonth, where given, is filled in place with { month: { code:
// Set<entryNumber> } }, the lines behind each month's total.
function aggregateByCodeAndMonth(lines, codeMap, entriesByMonth) {
  const byMonth = {};
  for (const month of MONTH_ORDER) byMonth[month] = {};
  for (const line of lines) {
    const code = codeMap[line.accountMainID];
    if (!code) continue;
    const month = getMonthKey(line.postingDate);
    byMonth[month][code] = (byMonth[month][code] || 0) + signedAmount(line);
    if (entriesByMonth && entryOf(line) !== undefined) ((entriesByMonth[month] ??= {})[code] ??= new Set()).add(entryOf(line));
  }
  return byMonth;
}

/**
 * @param {Object} book - parsed book.toml
 * @param {Array} lines - parsed lines.jsonl entries
 * @param {Object} taxData
 * @param {Object} scenario
 * @param {Object} [attribution] - filled in place with the entryNumbers behind each cell (entry-attribution.js)
 * @returns {Object} { "SheetName": { "CellRef": value } }
 */
/**
 * The writing down allowance the car blocks claim at the special rate: the part of SE Short!O80 that belongs to the special rate
 * pool, the rest being the main pool's.
 * @param {Object} scenario - diyaGlToScenario's output
 * @param {Object} taxData
 * @returns {number}
 */
export function taxiSpecialRateAllowance(scenario, taxData) {
  const specialRateCars = (assets) => assets.filter((asset) => asset.special_rate && !onCommercialBlock(asset));
  const bought = specialRateCars(fixedAssetAdditions(scenario, "f"));
  return calculateFixedAssetSchedule(bought, specialRateCars(scenario.opening_fixed_assets || []), taxData).J1;
}

/**
 * Each fixed asset the year ends with beside the tax written-down value it
 * takes into the next year: those bought in the year, and those held when it
 * began. The value is what the asset's row of the Fixed Assets sheet leaves
 * in column K, or nothing when SE Short!D85 claims all that column K leaves.
 * D85 leaves out an asset with a private use share, which keeps its value.
 * Land keeps the value it came with, or its cost.
 * @param {Object} scenario - diyaGlToScenario's output
 * @param {Object} taxData
 * @returns {{additions: Array<{entryNumber: string, cost: number, land: boolean, writtenDownValue: number}>, held: Array<{asset: Object, writtenDownValue: number}>}}
 */
export function taxiAssetsWrittenDown(scenario, taxData) {
  const additions = fixedAssetAdditions(scenario, "f");
  const held = scenario.opening_fixed_assets || [];
  const claimsWhatIsLeft = seShortCapitalAllowances(calculateFixedAssetSchedule(additions, held, taxData)).d85 > 0;
  const left = (asset, bought, heldAsset) =>
    claimsWhatIsLeft && !(asset.private_use > 0) ? 0 : calculateFixedAssetSchedule(bought, heldAsset, taxData).K1;
  return {
    additions: additions.map((asset) => ({
      entryNumber: entryOf(asset),
      cost: asset.cost,
      land: isLand(asset),
      writtenDownValue: isLand(asset) ? asset.cost : left(asset, [asset], []),
    })),
    held: held.map((asset) => ({ asset, writtenDownValue: isLand(asset) ? asset.tax_wdv || 0 : left(asset, [], [asset]) })),
  };
}

export function calculateTaxiResults(book, lines, taxData, scenario, attribution) {
  const salesLines = lines.filter((l) => l.sourceJournalID === "sales" && String(l.accountMainID) === TAXI_SALES_ACCOUNT);
  // A 4001 line is other business income, never a fare: the P&L keeps it off
  // turnover (B5) and on its own row (B24), so it is gathered separately
  // rather than folded into salesLines the way a second fare account would
  // be on a package with more than one turnover account.
  const otherIncomeLines = lines.filter((l) => l.sourceJournalID === "sales" && String(l.accountMainID) === TAXI_OTHER_INCOME_ACCOUNT);
  const purchaseLines = lines.filter((l) => l.sourceJournalID === "purchases" && TAXI_PURCHASE_CODE_MAP[l.accountMainID] !== undefined);

  const entity = book.entityInformation || {};
  const biz = scenario.business || {};

  // The book's own accounting period always opens on 6 April, so its year
  // is the tax year every posting's week-based month tab is drawn from.
  const startYear = new Date(book.documentInfo.periodCoveredStart).getUTCFullYear();
  const byDate = buildTaxMonthByDate(startYear);

  // A mileage-log entry buys nothing: cellWrites gives the sheet its miles
  // rather than its amount, so it never reaches a running-cost column.
  const cashPurchaseLines = purchaseLines.filter((l) => !carriesBusinessMiles(l));
  const purchaseEntries = {};
  const purchaseEntriesByMonth = {};
  const byCode = aggregateByCode(cashPurchaseLines, TAXI_PURCHASE_CODE_MAP, purchaseEntries);
  const byCodeAndMonth = aggregateByCodeAndMonth(cashPurchaseLines, TAXI_PURCHASE_CODE_MAP, purchaseEntriesByMonth);

  const totalSales = sheetRoundDown(salesLines.reduce((s, l) => s + signedAmount(l), 0));
  const monthlySales = {};
  for (const month of MONTH_ORDER) monthlySales[month] = 0;
  for (const line of salesLines) monthlySales[byDate.get(line.postingDate)] += signedAmount(line);

  // Other business income, month by month on the same week-based tab a
  // fare's date falls in -- the Sales tab's rental and other-income rows
  // belong to a week exactly as a fare day does.
  const monthlyOther = {};
  for (const month of MONTH_ORDER) monthlyOther[month] = 0;
  for (const line of otherIncomeLines) monthlyOther[byDate.get(line.postingDate)] += signedAmount(line);

  // Capital allowances, from the fixed asset register cellWrites registers
  // (the same additions cellWrites itself derives via fixedAssetAdditions(),
  // and the assets held when the year began).
  const assetAdditions = fixedAssetAdditions(scenario, "f");
  const heldAssets = scenario.opening_fixed_assets || [];
  const fa = calculateFixedAssetSchedule(assetAdditions, heldAssets, taxData);
  const seShortCA = seShortCapitalAllowances(fa);
  const capitalAllowances = fa.I1 + fa.J1 + fa.P1 - fa.Q1;

  // Business miles, month by month, on the tabs cellWrites lays the entries
  // out on: a fare day's miles beside its takings on the week-based Sales tab
  // its date falls in, a mileage-log purchase's on the plain calendar month.
  const milesByMonth = {};
  for (const month of MONTH_ORDER) milesByMonth[month] = 0;
  for (const line of salesLines) {
    if (carriesBusinessMiles(line)) milesByMonth[byDate.get(line.postingDate)] += line.measurableQuantity;
  }
  for (const line of purchaseLines) {
    if (carriesBusinessMiles(line)) milesByMonth[getMonthKey(line.postingDate)] += line.measurableQuantity;
  }
  const businessMiles = MONTH_ORDER.reduce((sum, month) => sum + milesByMonth[month], 0);
  const mileageClaim = calculateMileageAllowance(businessMiles, taxData.mileage);

  // Each month's share of that claim, as the sheet bands it off the running
  // mileage total: the claim to date less the claim the months before it
  // already made (verified against the template: PurchasesMay!U4 =
  // IF(A1<Admin!$F$22,(A1-PurchasesApr!A1)*Admin!$G$21, A1*G21-(A1-F21)*(G21-G22)-PurchasesApr!A2)).
  const monthlyMileageClaim = {};
  let milesToDate = 0;
  let claimToDate = 0;
  for (const month of MONTH_ORDER) {
    milesToDate += milesByMonth[month];
    const claim = calculateMileageAllowance(milesToDate, taxData.mileage);
    monthlyMileageClaim[month] = claim - claimToDate;
    claimToDate = claim;
  }

  // The sheet weighs the mileage claim against what the vehicle actually cost
  // to run and charges one of them, never both (verified against the template:
  // 'Profit & Loss Acc'!B1 = ROUND(PurchasesMar!$A$2,0), the year's claim;
  // J1 = ROUND(PurchasesMar!$I$2 + the Fixed Assets allowances less the
  // commercial blocks',0); C1 = IF(AND(B1>J1, no T in Fixed Assets column R
  // of the commercial rows),"MILEAGE ALLOWANCE"," "), which every running-cost
  // line reads as IF(C1="mileage allowance",0,...) and the mileage line reads
  // the other way). Simplified expenses exclude a hackney carriage, and a van
  // that claims capital allowances, so either on the schedule keeps the
  // actual costs.
  const vehicleRunningCosts = (byCode.d || 0) + (byCode.h || 0) + (byCode.r || 0) + (byCode.t || 0);
  const comparisonFigure = sheetRound(vehicleRunningCosts + capitalAllowances - fa.commercial - fa.heldCommercial);
  const keepsActualCosts = [...assetAdditions, ...heldAssets].some(onCommercialBlock);
  const takesMileageRoute = !keepsActualCosts && sheetRound(mileageClaim) > comparisonFigure;

  // Vehicle running costs: fuel, car hire, repairs and servicing, road tax
  // and insurance (verified against the template: Profit & Loss Acc!B6:B9,
  // each ROUNDUP(SUM(...month columns...),0)).
  const fuel = takesMileageRoute ? 0 : sheetRoundUp(byCode.d || 0);
  const carHire = takesMileageRoute ? 0 : sheetRoundUp(byCode.h || 0);
  const repairsServicing = takesMileageRoute ? 0 : sheetRoundUp(byCode.r || 0);
  const roadTaxInsurance = takesMileageRoute ? 0 : sheetRoundUp(byCode.t || 0);
  const capitalAllowancesCharged = takesMileageRoute ? 0 : capitalAllowances;
  const mileageAllowance = takesMileageRoute ? sheetRoundUp(mileageClaim) : 0;

  const totalVehicleCosts = fuel + carHire + repairsServicing + roadTaxInsurance;
  const costOfSales = sheetRoundUp(totalVehicleCosts + capitalAllowancesCharged + mileageAllowance);
  const grossProfit = sheetRoundDown(totalSales - costOfSales);

  // General expenses
  const employee = sheetRoundUp(byCode.e || 0);
  const premises = sheetRoundUp(byCode.p || 0);
  const genAdmin = sheetRoundUp(byCode.g || 0);
  const advertising = sheetRoundUp(byCode.a || 0);
  const legal = sheetRoundUp(byCode.l || 0);
  const interest = sheetRoundUp(byCode.i || 0);
  const bankCharges = sheetRoundUp(byCode.b || 0);
  const otherExpenses = sheetRoundUp(byCode.o || 0);
  const totalGenExpenses = sheetRoundUp(employee + premises + genAdmin + advertising + legal + interest + bankCharges + otherExpenses);
  const netProfit = sheetRoundDown(grossProfit - totalGenExpenses);
  // "Any other business income" (B24), verified against the template:
  // 'Profit & Loss Acc'!B24 = ROUNDDOWN(SUM(C24:N24),0), the same floor the
  // turnover total (B5) takes over its own monthly row.
  const otherBusinessIncome = sheetRoundDown(MONTH_ORDER.reduce((sum, month) => sum + monthlyOther[month], 0));

  // SE Short (SA103S), computed ahead of the Draft Tax calculation sheet
  // because that sheet's own profit input reads this form's box 28
  // (verified against the template: 'Draft Tax calculation'!E5 = 'SE
  // Short'!D106). D71 (box 21, HMRC's pre-capital-allowance profit) adds
  // the capital allowances the P&L already charged inside cost of sales
  // back in (verified: 'SE Short'!O64 = P&L!B12+B22-B10). O38 (box 10) is a
  // manual entry with no formula at all and no cached value on the sheet in
  // any fixture, unlike O99 (box 30), which does carry a real formula
  // reading P&L!B24.
  const o64 = costOfSales + totalGenExpenses - capitalAllowancesCharged;
  const seShortOtherIncomeBox10 = 0;
  const seShortNetProfitRaw = totalSales + seShortOtherIncomeBox10 - o64;
  const seShortNetProfit = Math.max(0, seShortNetProfitRaw);
  const seShortNetLoss = Math.max(0, -seShortNetProfitRaw);
  const seShortD99Raw = seShortNetProfit + seShortCA.o85 + 0 /* box 27 */ - seShortNetLoss - seShortCA.d80 - seShortCA.d85 - seShortCA.o80;
  const seShortD99 = Math.max(0, seShortD99Raw);
  const seShortO106 = Math.max(0, -seShortD99Raw);
  const seShortOtherIncomeBox30 = otherBusinessIncome; // O99 = P&L!B24
  const seShortD106 = Math.max(0, seShortD99 + seShortOtherIncomeBox30 - 0 /* loss brought forward */);

  // Draft Tax calculation
  const { personalAllowance, taxableIncome, basicRateTax, higherRateTax, additionalRateTax, totalIncomeTax } = calculateIncomeTax(
    seShortD106,
    taxData.income_tax,
  );
  const { lowerBand: niLower, upperBand: niUpper } = calculateNIClass4(seShortD106, taxData.national_insurance);
  const totalTaxAndNI = totalIncomeTax + niLower + niUpper;

  const results = {
    "Business Details": {
      C5: biz.name || entity.organizationIdentifier || "",
      C8: biz.description || entity.organizationDescription || "",
      // C17 and O5 are set below, once they are known. D29 and O29 have no
      // book field and stay unset: cellWrites never writes them, so the
      // sheet's own cells are blank rather than nil.
    },
    "Profit & Loss Acc": {
      B5: totalSales,
      B6: fuel,
      B7: carHire,
      B8: repairsServicing,
      B9: roadTaxInsurance,
      B10: Math.round(capitalAllowancesCharged * 100) / 100,
      B11: mileageAllowance,
      B12: costOfSales,
      B13: grossProfit,
      B14: employee,
      B15: premises,
      B16: genAdmin,
      B17: advertising,
      B18: legal,
      B19: interest,
      B20: bankCharges,
      B21: otherExpenses,
      B22: totalGenExpenses,
      B23: netProfit,
      B24: otherBusinessIncome,
      // The sheet's own comparison figure (J1), always present whichever
      // route the sheet takes -- it is what C1 below is decided against.
      J1: comparisonFigure,
    },
    "VitalTax": {},
    "SE Short": {
      D38: totalSales,
      // O38 (box 10) is a permanently blank manual entry — left unset.
      D71: seShortNetProfit,
      O71: seShortNetLoss,
      D80: Math.round(seShortCA.d80 * 100) / 100,
      O80: Math.round(seShortCA.o80 * 100) / 100,
      D85: Math.round(seShortCA.d85 * 100) / 100,
      O85: Math.round(seShortCA.o85 * 100) / 100,
      // D94 reads 'Business Details'!O29 (goods and services for own use)
      // and O94 reads 'Business Details'!D29 (losses brought forward); the
      // book has no field for either, cellWrites never writes them, and the
      // sheet's own values stay nil, same as here.
      D94: 0,
      D99: seShortD99,
      O94: 0,
      O99: seShortOtherIncomeBox30,
      D106: seShortD106,
      O106: Math.round(seShortO106 * 100) / 100,
    },
    "Draft Tax calculation": {
      E5: seShortD106,
      // Nil with no profit to set it against (E6 = IF(E5<=0,0,...)).
      E6: seShortD106 > 0 ? personalAllowance : 0,
      E7: taxableIncome,
      D8: taxData.income_tax.basic_rate,
      C9: taxData.income_tax.basic_band_end,
      E8: basicRateTax,
      D9: taxData.income_tax.higher_rate,
      E9: higherRateTax,
      C10: taxData.income_tax.higher_band_end,
      D10: taxData.income_tax.additional_rate,
      E10: additionalRateTax,
      E11: totalIncomeTax,
      E14: niLower,
      E15: niUpper,
      E17: totalTaxAndNI,
      E25: totalTaxAndNI / 2,
      E26: totalTaxAndNI / 2,
    },
    // The commercial blocks' totals: the vehicles held when the year began
    // claim a writing down allowance (row 15), and the in-year block (row 44)
    // claims the annual investment allowance and nothing else.
    "Fixed Assets": {
      I15: 0,
      J15: Math.round(fa.heldCommercial * 100) / 100,
      P15: 0,
      Q15: 0,
      I44: Math.round(fa.commercial * 100) / 100,
      J44: 0,
      P44: 0,
      Q44: 0,
    },
    "PurchasesMar": {
      // The running mileage total the comparison is made on, and the claim
      // banded out of it (verified against the template: PurchasesMar!A1 =
      // E1+SalesMar!$D$1+PurchasesFeb!A1, A2 = U1+PurchasesFeb!A2).
      A1: businessMiles,
      A2: Math.round(mileageClaim * 100) / 100,
      I2: vehicleRunningCosts,
      T1: Math.round(assetAdditions.reduce((sum, asset) => sum + asset.cost, 0) * 100) / 100,
    },
    "Admin": {
      N4: taxData.income_tax.personal_allowance,
      N5: taxData.income_tax.personal_allowance_taper_threshold,
      N6: taxData.income_tax.basic_rate,
      N7: taxData.income_tax.higher_rate,
      N8: taxData.income_tax.additional_rate,
      M11: taxData.income_tax.basic_band_end,
      N12: taxData.income_tax.higher_band_start,
      N13: taxData.income_tax.higher_band_end,
      L16: taxData.national_insurance.class2_weekly_rate,
      N16: taxData.national_insurance.class2_small_profits_threshold,
      L20: taxData.national_insurance.class4_lower_rate,
      N20: taxData.national_insurance.class4_lower_limit,
      L23: taxData.national_insurance.class4_upper_rate,
      N23: taxData.national_insurance.class4_upper_limit,
      G4: taxData.capital_allowances.annual_investment_allowance,
      G5: taxData.capital_allowances.writing_down_allowance,
      ...(taxData.capital_allowances.writing_down_allowance_special !== undefined && {
        G6: taxData.capital_allowances.writing_down_allowance_special,
      }),
      F21: taxData.mileage.higher_rate_limit,
      G21: taxData.mileage.higher_rate_pence,
      F22: taxData.mileage.lower_rate_start,
      G22: taxData.mileage.lower_rate_pence,
      F26: taxData.vat.registration_threshold,
    },
  };

  if (biz.postcode) results["Business Details"].C17 = biz.postcode;
  if (biz.utr) results["Business Details"].O5 = biz.utr;

  // The sheet's own " " reads as nothing once trimmed, so the route cell is
  // left unset rather than carrying that space across.
  if (takesMileageRoute) results["Profit & Loss Acc"].C1 = "MILEAGE ALLOWANCE";

  heldAssets.filter(onCommercialBlock).forEach((_, index) => {
    results["Fixed Assets"][`R${HELD_COMMERCIAL_ROWS[index]}`] = "T";
  });
  if (assetAdditions.length > 0) {
    results["Fixed Assets"].D47 = fa.D47;
    if (assetAdditions.some(onCommercialBlock)) {
      results["Fixed Assets"].D36 = fa.D36;
    }
    // Column R as cellWrites fills it, row for row: T on a purpose-built
    // taxi, S on a car in the special pool.
    let carRow = FIXED_ASSET_CAR_ROWS[0];
    let commercialRow = FIXED_ASSET_COMMERCIAL_ROWS[0];
    for (const asset of assetAdditions) {
      const row = onCommercialBlock(asset) ? commercialRow++ : carRow++;
      if (onCommercialBlock(asset)) results["Fixed Assets"][`R${row}`] = "T";
      else if (asset.special_rate) results["Fixed Assets"][`R${row}`] = "S";
    }
  }
  if (assetAdditions.length > 0 || heldAssets.length > 0) {
    results["Fixed Assets"].I1 = Math.round(fa.I1 * 100) / 100;
    results["Fixed Assets"].J1 = Math.round(fa.J1 * 100) / 100;
    results["Fixed Assets"].K1 = Math.round(fa.K1 * 100) / 100;
    results["Fixed Assets"].P1 = Math.round(fa.P1 * 100) / 100;
    results["Fixed Assets"].Q1 = Math.round(fa.Q1 * 100) / 100;
  }

  // P&L monthly columns (rows 5, 12, 22 and 24 — the four rows VitalTax's
  // quarterly re-sum and the Wages Forecast both read a month at a time).
  // The sheet rounds the year's column B and not the months: 'Profit & Loss
  // Acc'!C5 = SalesApr!$E$1 and C22 = SUM(C14:C21).
  const monthlyCapitalAllowance = capitalAllowancesCharged / 12;
  for (const month of MONTH_ORDER) {
    const col = MONTH_COLS[month];
    const codes = byCodeAndMonth[month];
    const monthVehicleCosts = (codes.d || 0) + (codes.h || 0) + (codes.r || 0) + (codes.t || 0);
    const monthGenExpenses =
      (codes.e || 0) + (codes.p || 0) + (codes.g || 0) + (codes.a || 0) + (codes.l || 0) + (codes.i || 0) + (codes.b || 0) + (codes.o || 0);
    results["Profit & Loss Acc"][`${col}5`] = monthlySales[month];
    const monthCostOfSales = takesMileageRoute ? monthlyMileageClaim[month] : monthVehicleCosts + monthlyCapitalAllowance;
    results["Profit & Loss Acc"][`${col}12`] = Math.round(monthCostOfSales * 100) / 100;
    results["Profit & Loss Acc"][`${col}22`] = monthGenExpenses;
    // The sheet's own monthly other-income cell reads SalesXxx!$F$1 straight
    // through with no ROUND wrapping it, unlike B24's own floor -- verified
    // against the template: 'Profit & Loss Acc'!C24 = SalesApr!$F$1.
    results["Profit & Loss Acc"][`${col}24`] = Math.round(monthlyOther[month] * 100) / 100;
  }

  // VitalTax's quarterly re-sum (verified against the template: VitalTax!C5
  // = SUM('Profit & Loss Acc'!C5:E5) through F5 = SUM(L5:N5), G5 =
  // SUM(C5:F5); row 29 reduces, over its own internal per-line copies, to
  // the same quarter's Cost of Sales plus Total Expenses).
  const quarterGroups = [
    ["apr", "may", "jun"],
    ["jul", "aug", "sep"],
    ["oct", "nov", "dec"],
    ["jan", "feb", "mar"],
  ];
  const vtCols = ["C", "D", "E", "F"];
  const pl = results["Profit & Loss Acc"];
  let annualTurnover = 0;
  let annualOther = 0;
  let annualExpenses = 0;
  quarterGroups.forEach((months, q) => {
    const turnover = months.reduce((s, m) => s + (pl[`${MONTH_COLS[m]}5`] || 0), 0);
    const other = months.reduce((s, m) => s + (pl[`${MONTH_COLS[m]}24`] || 0), 0);
    const expenses = months.reduce((s, m) => s + (pl[`${MONTH_COLS[m]}12`] || 0) + (pl[`${MONTH_COLS[m]}22`] || 0), 0);
    results.VitalTax[`${vtCols[q]}5`] = turnover;
    results.VitalTax[`${vtCols[q]}6`] = Math.round(other * 100) / 100;
    results.VitalTax[`${vtCols[q]}29`] = Math.round(expenses * 100) / 100;
    annualTurnover += turnover;
    annualOther += other;
    annualExpenses += expenses;
  });
  results.VitalTax.G5 = annualTurnover;
  results.VitalTax.G6 = Math.round(annualOther * 100) / 100;
  results.VitalTax.G29 = Math.round(annualExpenses * 100) / 100;

  // Wages Forecast — the projected year the customer plans drawings
  // against. The sheet repeats a month that traded and spreads the year's
  // own totals across the months that did not, so a driver who traded all
  // twelve months forecasts the year just gone and one who started in
  // October forecasts twice what he took (verified against the template:
  // 'Wages Forecast'!C19 = SUM(D19:O19) over D19 = IF(D5>0,1," "); D20 =
  // IF(C5>0,IF(D5>0,D5,C5/C19),0); D22 = D7; D24 = IF($C5>0,IF(D5>0,D9,
  // ($C9-'Profit & Loss Acc'!$B10)/$C19+'Profit & Loss Acc'!$B10/12),0);
  // D28 = IF($C5>0,IF(D5>0,D13,$C13/$C19),0); D26 = D20+D22-D24; D30 =
  // D26-D28; C20 to C30 each sum their own row).
  const monthTotal = (row) => MONTH_ORDER.reduce((sum, month) => sum + (pl[`${MONTH_COLS[month]}${row}`] || 0), 0);
  const monthsTraded = MONTH_ORDER.filter((month) => (pl[`${MONTH_COLS[month]}5`] || 0) > 0).length;
  results["Wages Forecast"] = { C19: monthsTraded };
  if (monthsTraded > 0) {
    const forecast = results["Wages Forecast"];
    const yearTurnover = monthTotal(5);
    const yearOtherIncome = monthTotal(24);
    const yearCostOfSales = monthTotal(12);
    const yearGenExpenses = monthTotal(22);
    // Capital allowances are the one cost the spread leaves alone. The
    // year claims them once however few months it traded, so the sheet
    // lifts them out of the year's cost of sales, spreads what is left
    // over the months that traded, and gives every month of the projected
    // year a twelfth of the allowance back.
    const spreadCostOfSales = (yearCostOfSales - (pl.B10 || 0)) / monthsTraded + (pl.B10 || 0) / 12;
    let projectedTurnover = 0;
    let projectedCostOfSales = 0;
    let projectedGenExpenses = 0;
    for (const month of MONTH_ORDER) {
      const col = MONTH_COLS[month];
      const traded = (pl[`${col}5`] || 0) > 0;
      projectedTurnover += traded ? pl[`${col}5`] : yearTurnover / monthsTraded;
      projectedCostOfSales += traded ? pl[`${col}12`] : spreadCostOfSales;
      projectedGenExpenses += traded ? pl[`${col}22`] : yearGenExpenses / monthsTraded;
    }
    // Other income is the one row with no spread of its own: the forecast
    // month reads the actual month straight through, so a year that traded
    // six months forecasts the same other income it took.
    forecast.C20 = Math.round(projectedTurnover * 100) / 100;
    forecast.C22 = Math.round(yearOtherIncome * 100) / 100;
    forecast.C24 = Math.round(projectedCostOfSales * 100) / 100;
    forecast.C28 = Math.round(projectedGenExpenses * 100) / 100;
    forecast.C30 = Math.round((projectedTurnover + yearOtherIncome - projectedCostOfSales - projectedGenExpenses) * 100) / 100;
    forecast.C34 = forecast.C30; // C33, the financial-health check's own manual cell, is nil in every fixture
    const forecastIncomeTax = calculateIncomeTax(forecast.C34, taxData.income_tax);
    const forecastNI = calculateNIClass4(forecast.C34, taxData.national_insurance);
    forecast.C35 = forecast.C34 > 0 ? forecastIncomeTax.personalAllowance : 0;
    forecast.C36 = forecastIncomeTax.taxableIncome;
    forecast.C37 = forecastIncomeTax.basicRateTax;
    forecast.C38 = forecastIncomeTax.higherRateTax;
    forecast.C39 = forecastIncomeTax.additionalRateTax;
    forecast.C40 = forecastNI.total;
    forecast.C41 = forecastIncomeTax.totalIncomeTax + forecastNI.total;
  }

  if (attribution) {
    attributeTaxiResults(attribution, {
      results,
      salesLines,
      otherIncomeLines,
      purchaseLines,
      purchaseEntries,
      purchaseEntriesByMonth,
      assetAdditions,
      takesMileageRoute,
      byDate,
    });
  }
  return results;
}

const VEHICLE_CODES = ["d", "h", "r", "t"];
const GENERAL_EXPENSE_CODES = ["e", "p", "g", "a", "l", "i", "b", "o"];

// The entries behind each cell calculateTaxiResults() writes, cell for cell
// beside the arithmetic above: a line-fed cell takes its own lines, and a
// derived cell the union of the cells it is computed from. On the mileage
// route the running-cost lines contribute nothing to the figures (the sheet
// charges the mileage claim instead), and off it the miles contribute
// nothing, so each side takes only the lines its figure is built from; the
// route cell itself is decided by both.
function attributeTaxiResults(attribution, context) {
  const { results, salesLines, otherIncomeLines, purchaseLines, purchaseEntries, purchaseEntriesByMonth, assetAdditions } = context;
  const { takesMileageRoute, byDate } = context;
  const a = attributionWriter(attribution);
  const PL = "Profit & Loss Acc";
  const codes = (letters) => letters.map((letter) => purchaseEntries[letter]);
  const monthCodes = (month, letters) => letters.map((letter) => purchaseEntriesByMonth[month]?.[letter]);
  const assets = entriesOf(assetAdditions);
  const milesLines = [...salesLines, ...purchaseLines].filter(carriesBusinessMiles);
  const milesMonth = (line) => (line.sourceJournalID === "sales" ? byDate.get(line.postingDate) : getMonthKey(line.postingDate));
  const mileage = entriesOf(milesLines);

  for (const sheet of ["Admin", "Business Details"]) {
    for (const cell of Object.keys(results[sheet])) a.set(sheet, cell);
  }

  a.set(PL, "B5", salesLines);
  a.set(PL, "B24", otherIncomeLines);
  const runningCosts = ["B6", "B7", "B8", "B9"];
  runningCosts.forEach((cell, index) => a.set(PL, cell, ...(takesMileageRoute ? [] : codes([VEHICLE_CODES[index]]))));
  a.set(PL, "B10", ...(takesMileageRoute ? [] : [assets]));
  a.set(PL, "B11", ...(takesMileageRoute ? [mileage] : []));
  a.set(PL, "B12", a.cells(PL, ...runningCosts, "B10", "B11"));
  a.set(PL, "B13", a.cells(PL, "B5", "B12"));
  const generalCells = ["B14", "B15", "B16", "B17", "B18", "B19", "B20", "B21"];
  generalCells.forEach((cell, index) => a.set(PL, cell, ...codes([GENERAL_EXPENSE_CODES[index]])));
  a.set(PL, "B22", a.cells(PL, ...generalCells));
  a.set(PL, "B23", a.cells(PL, "B13", "B22"));
  a.set("PurchasesMar", "I2", ...codes(VEHICLE_CODES));
  a.set(PL, "J1", a.get("PurchasesMar", "I2"), assets);
  if (results[PL].C1 !== undefined) a.set(PL, "C1", a.get(PL, "J1"), mileage);

  a.set("PurchasesMar", "A1", mileage);
  a.set("PurchasesMar", "A2", mileage);
  a.set("PurchasesMar", "T1", assets);
  for (const cell of Object.keys(results["Fixed Assets"])) a.set("Fixed Assets", cell, assets);

  const SE = "SE Short";
  a.set(SE, "D38", a.get(PL, "B5"));
  a.set(SE, "D71", a.cells(PL, "B5", "B12", "B22"));
  a.set(SE, "O71", a.get(SE, "D71"));
  for (const cell of ["D80", "O80", "D85", "O85"]) a.set(SE, cell, assets);
  a.set(SE, "D94");
  a.set(SE, "O94");
  a.set(SE, "D99", a.cells(SE, "D71", "O71", "D80", "D85", "O80", "O85"));
  a.set(SE, "O106", a.get(SE, "D99"));
  a.set(SE, "O99", a.get(PL, "B24"));
  a.set(SE, "D106", a.cells(SE, "D99", "O99"));

  const TAX = "Draft Tax calculation";
  const profit = a.get(SE, "D106");
  for (const cell of ["E5", "E6", "E7", "E8", "E9", "E10", "E11", "E14", "E15", "E17", "E25", "E26"]) a.set(TAX, cell, profit);
  for (const cell of ["D8", "C9", "D9", "C10", "D10"]) a.set(TAX, cell);

  // The month columns. A month's mileage claim is banded off the running
  // total, so it rests on the miles of every month up to and including it.
  const milesToDate = [];
  for (const month of MONTH_ORDER) {
    const col = MONTH_COLS[month];
    milesToDate.push(...milesLines.filter((line) => milesMonth(line) === month));
    a.set(
      PL,
      `${col}5`,
      salesLines.filter((line) => byDate.get(line.postingDate) === month),
    );
    a.set(
      PL,
      `${col}24`,
      otherIncomeLines.filter((line) => byDate.get(line.postingDate) === month),
    );
    a.set(PL, `${col}12`, ...(takesMileageRoute ? [entriesOf(milesToDate)] : [...monthCodes(month, VEHICLE_CODES), a.get(PL, "B10")]));
    a.set(PL, `${col}22`, ...monthCodes(month, GENERAL_EXPENSE_CODES));
  }

  const quarters = [
    ["apr", "may", "jun"],
    ["jul", "aug", "sep"],
    ["oct", "nov", "dec"],
    ["jan", "feb", "mar"],
  ];
  const monthCells = (months, ...rows) => months.flatMap((month) => rows.map((row) => `${MONTH_COLS[month]}${row}`));
  ["C", "D", "E", "F"].forEach((col, q) => {
    a.set("VitalTax", `${col}5`, a.cells(PL, ...monthCells(quarters[q], 5)));
    a.set("VitalTax", `${col}6`, a.cells(PL, ...monthCells(quarters[q], 24)));
    a.set("VitalTax", `${col}29`, a.cells(PL, ...monthCells(quarters[q], 12, 22)));
  });
  a.set("VitalTax", "G5", a.cells(PL, ...monthCells(MONTH_ORDER, 5)));
  a.set("VitalTax", "G6", a.cells(PL, ...monthCells(MONTH_ORDER, 24)));
  a.set("VitalTax", "G29", a.cells(PL, ...monthCells(MONTH_ORDER, 12, 22)));

  // The forecast spreads the year's own totals over the months that did not
  // trade, so each projected figure rests on the whole year's row.
  const WF = "Wages Forecast";
  a.set(WF, "C19", a.cells(PL, ...monthCells(MONTH_ORDER, 5)));
  if (results[WF].C20 !== undefined) {
    a.set(WF, "C20", a.cells(PL, ...monthCells(MONTH_ORDER, 5)));
    a.set(WF, "C22", a.cells(PL, ...monthCells(MONTH_ORDER, 24)));
    a.set(WF, "C24", a.cells(PL, ...monthCells(MONTH_ORDER, 5, 12), "B10"));
    a.set(WF, "C28", a.cells(PL, ...monthCells(MONTH_ORDER, 5, 22)));
    a.set(WF, "C30", a.cells(WF, "C20", "C22", "C24", "C28"));
    for (const cell of ["C34", "C35", "C36", "C37", "C38", "C39", "C40", "C41"]) a.set(WF, cell, a.get(WF, "C30"));
  }
}
