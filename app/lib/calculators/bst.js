// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// bst.js — JS calculation engine for the Basic Sole Trader product.
// Produces the same { "SheetName": { "CellRef": value } } shape a spreadsheet
// read returns, so app/products/bst.js's reportSections() and
// checkCompliance() work unchanged on either source.

import { BST_SALES_ACCOUNTS, CIS_DEDUCTION_FIELD, MONTH_ORDER, getMonthKey, signedAmount } from "../scenario-extractor.js";
import { resolveBstPurchaseCodeMap } from "../scenario-extractor.js";
import { fixedAssetAdditions, isLand } from "../scenario-loader.js";
import { calculateIncomeTax } from "../tax/income-tax.js";
import { calculateNIClass4 } from "../tax/national-insurance.js";
import { calculateMileageAllowance, scenarioBusinessMiles } from "../tax/mileage.js";
import { sheetRound } from "../sheet-rounding.js";
import { aggregateByCode } from "./shared.js";
import { attributionWriter, entriesOf, entryOf } from "../entry-attribution.js";

const BST_MONTH_COLS = {
  apr: "D",
  may: "E",
  jun: "F",
  jul: "G",
  aug: "H",
  sep: "I",
  oct: "J",
  nov: "K",
  dec: "L",
  jan: "M",
  feb: "N",
  mar: "O",
};

// The Fixed Assets schedule, for the additions cellWrites registers there.
// BST's new-assets block claims Annual Investment Allowance on every asset
// (verified against the template: Fixed Assets!K67 =
// IF(E67>0,E67*J67," ") where J67 = J$4 = Admin!G4, the AIA rate; there is
// no Writing Down Allowance formula on this block at all, unlike Taxi's
// vehicle block, so a cost the AIA rate does not fully cover is left as the
// schedule's own written down value and never separately claimed as WDA).
// An addition the book states is a car goes on the Cars rows instead, which
// claim the main writing down rate and no AIA (L97 =
// IF(E97>0,E97*L$4*(1-G97)," "), M97 = IF(E97>0,E97-E97*L$4," ")), where G97
// is the private use share and L4 = Admin!G5. An addition the book states is a
// van goes on the Vans & Lorries rows, which claim the AIA as the plant rows
// do (K103 = IF(E103>0,E103*J103*(1-G103)," "), M103 =
// IF(E103>0,E103-E103*J103," ")). Private use reduces what is claimed, and the
// value carried forward falls by the whole allowance (CAA 2001 s.205, s.207).
// An asset held when the year began sits on the existing rows and claims the
// main writing down rate on the value it was written down to (L14 =
// IF(I14>0,I14*L$4*(1-N(G14))," "), M14 = IF(I14>0,I14-I14*L$4," ")). A land
// row, bought or held, has neither formula, so land claims nothing and its
// value is in no total of column M.
const CAR_ROWS = [97, 98, 99, 100, 101];
const VAN_ROWS = [103, 104, 105, 106, 107];

function calculateFixedAssetSchedule(additions, held, taxData) {
  const aiaRate = taxData.capital_allowances.annual_investment_allowance;
  const wdaRate = taxData.capital_allowances.writing_down_allowance;
  const schedule = { E1: 0, K1: 0, L1: 0, M1: 0, Q1: 0, R1: 0, pooledL: 0, pooledM: 0 };
  let plantCount = 0;
  let carCount = 0;
  let vanCount = 0;
  // One asset's row: its claim in column K or L, and what column M leaves. A
  // share of private use makes the asset a pool of its own, so the small pools
  // write-off leaves its row out.
  const claim = (asset, value, rate, column) => {
    const businessShare = 1 - (asset.private_use || 0);
    const allowance = value * rate;
    const claimed = allowance * businessShare;
    const writtenDown = value - allowance;
    schedule[`${column}1`] += claimed;
    schedule.M1 += writtenDown;
    if (businessShare === 1) {
      schedule.pooledM += writtenDown;
      if (column === "L") schedule.pooledL += claimed;
    }
    return { claimed, writtenDown };
  };
  for (const asset of additions) {
    schedule.E1 += asset.cost;
    if (isLand(asset)) continue;
    const column = asset.car ? "L" : "K";
    const { claimed, writtenDown } = claim(asset, asset.cost, asset.car ? wdaRate : aiaRate, column);
    const row = asset.car ? CAR_ROWS[carCount++] : asset.van ? VAN_ROWS[vanCount++] : undefined;
    if (row !== undefined) Object.assign(schedule, { [`E${row}`]: asset.cost, [`${column}${row}`]: claimed, [`M${row}`]: writtenDown });
    if (!asset.car && !asset.van && plantCount++ === 0) schedule.E67 = asset.cost;
  }
  for (const asset of held) {
    schedule.E1 += asset.cost;
    if (!isLand(asset)) claim(asset, asset.tax_wdv || 0, wdaRate, "L");
  }
  return schedule;
}

// The SE Short capital allowance chain (verified against the template: 'SE
// Short'!D80 = IF(K1>0,K1,0), O80 = IF((L1+Q1)>0,L1+Q1,0), D85 =
// the small pools write-off, IF((M1+L1)<1000,M1,0) over the rows with no
// private use share, each of which is a pool of its own (CAA 2001 s.56A,
// s.206), O85 = IF(R1>0,R1,0)), and the Profit & Loss
// account's own Capital Allowances line (C26 = -O85+D80+D85+O80), which
// this same chain feeds.
function seShortCapitalAllowances(fa) {
  const d80 = fa.K1 > 0 ? fa.K1 : 0;
  const o80 = fa.L1 + fa.Q1 > 0 ? fa.L1 + fa.Q1 : 0;
  const d85 = fa.pooledM + fa.pooledL < 1000 ? fa.pooledM : 0;
  const o85 = fa.R1 > 0 ? fa.R1 : 0;
  return { d80, o80, d85, o85, total: -o85 + d80 + d85 + o80 };
}

// Business miles a line records. On a purchase that makes it a mileage-log
// entry: it buys nothing, its whole expense is the claim the approved rate
// makes of the miles, and cellWrites gives the sheet the miles instead of the
// amount so the sheet can make that claim itself.
function carriesBusinessMiles(line) {
  return line.measurableUnitOfMeasure === "miles" && typeof line.measurableQuantity === "number";
}

// What a month's transactions leave outstanding on the Debtors & Creditors
// sheet: everything with nothing recorded against it in the payment column. A
// mileage-log purchase writes miles rather than a value, so the sheet's own
// outstanding formula reads blank for it whatever else the row says.
function outstandingTotal(transactions) {
  return (transactions || []).reduce((sum, tx) => (tx.payment || tx.mileage ? sum : sum + (tx.amount || 0)), 0);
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
 * Each fixed asset the year ends with beside the tax written-down value it
 * takes into the next year: those bought in the year, and those held when it
 * began. The value is what the asset's row of the Fixed Assets sheet leaves
 * in column M, or nothing when SE Short!D85 claims all that column M leaves.
 * D85 leaves out an asset with a private use share, which keeps its value.
 * Land keeps the value it came with, or its cost, because its row claims nothing.
 * @param {Object} scenario - diyaGlToScenario's output
 * @param {Object} taxData
 * @returns {{additions: Array<{entryNumber: string, cost: number, land: boolean, writtenDownValue: number}>, held: Array<{asset: Object, writtenDownValue: number}>}}
 */
export function bstAssetsWrittenDown(scenario, taxData) {
  const additions = fixedAssetAdditions(scenario, "f");
  const held = scenario.opening_fixed_assets || [];
  const claimsWhatIsLeft = seShortCapitalAllowances(calculateFixedAssetSchedule(additions, held, taxData)).d85 > 0;
  const left = (asset, bought, heldAsset) =>
    claimsWhatIsLeft && !(asset.private_use > 0) ? 0 : calculateFixedAssetSchedule(bought, heldAsset, taxData).M1;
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

export function calculateBstResults(book, lines, taxData, scenario, attribution) {
  // A book's own declared chart can number its purchase accounts under a
  // scheme other than the Basic Sole Trader master's own (see
  // resolveBstPurchaseCodeMap in diya-gl-loader.js); this must resolve to
  // the same map diyaGlToScenario used to build `scenario`, or the two
  // disagree on which account lands under which code.
  const purchaseCodeMap = resolveBstPurchaseCodeMap(book);

  // Filter to BST lines only
  const salesLines = lines.filter((l) => l.sourceJournalID === "sales" && BST_SALES_ACCOUNTS.has(String(l.accountMainID)));
  const purchaseLines = lines.filter((l) => l.sourceJournalID === "purchases" && purchaseCodeMap[l.accountMainID] !== undefined);

  // Total sales (BST: gross, no VAT split)
  const totalSales = sheetRound(salesLines.reduce((s, l) => s + signedAmount(l), 0));

  // Monthly sales
  const monthlySales = {};
  for (const month of MONTH_ORDER) monthlySales[month] = 0;
  for (const line of salesLines) {
    const month = getMonthKey(line.postingDate);
    monthlySales[month] += signedAmount(line);
  }

  // Purchase expenses by code. A mileage-log entry is left out: it buys
  // nothing, and cellWrites gives the sheet its miles rather than its amount
  // so the sheet can price the claim at its own Admin rates.
  const cashPurchaseLines = purchaseLines.filter((l) => !carriesBusinessMiles(l));
  const purchaseEntries = {};
  const byCode = aggregateByCode(cashPurchaseLines, purchaseCodeMap, purchaseEntries);

  // The mileage claim the sheet makes of those miles. It reaches Motor
  // Expenses (verified against the template: PurchasesApr!G4 bands the running
  // mileage total at C1, P3 = IF(E$4="m",G$4," ") files it under the motor
  // code, and P&L!D15 reads that month's P1) -- alongside any motoring the
  // trade did pay cash for, because this P&L has no either/or.
  const businessMiles = scenarioBusinessMiles(scenario);
  const mileageAllowance = calculateMileageAllowance(businessMiles, taxData.mileage);

  // Stock (verified against the template: Profit & Loss Acc!D6:O6 each read
  // PurchasesStock!$D$5-PurchasesStock!$D$7 alongside that month's own
  // purchases, and the sheet's own D7:D30 chain of "=previous cell" copies
  // telescopes the twelve months' worth of that pair back down to a single
  // opening-minus-closing difference).
  const openingStock = scenario.stock?.opening ?? 0;
  const closingStock = scenario.stock?.closing ?? 0;
  const stockPurchases = byCode.s || 0;
  const stockAdjustment = openingStock - closingStock;
  const costOfSales = stockPurchases + stockAdjustment;
  const directCosts = byCode.d || 0;

  // P&L
  const grossProfit = sheetRound(totalSales - costOfSales - directCosts);
  const employee = sheetRound(byCode.e || 0);
  const premises = sheetRound(byCode.p || 0);
  const repairs = sheetRound(byCode.r || 0);
  const genAdmin = sheetRound(byCode.g || 0);
  const motor = sheetRound((byCode.m || 0) + mileageAllowance);
  const travel = sheetRound(byCode.t || 0);
  const advertising = sheetRound(byCode.a || 0);
  const legal = sheetRound(byCode.l || 0);
  const badDebts = sheetRound(byCode.b || 0);
  const interest = sheetRound(byCode.i || 0);
  const other = sheetRound(byCode.o || 0);
  // Fixed assets (code f) flow to Fixed Assets sheet → capital allowances, NOT to P&L expense total
  const totalExpenses = employee + premises + repairs + genAdmin + motor + travel + advertising + legal + badDebts + interest + other;
  const netProfit = sheetRound(grossProfit - totalExpenses);

  // Capital allowances, from the fixed asset register cellWrites registers
  // on the Fixed Assets sheet: the same additions cellWrites itself derives
  // via fixedAssetAdditions(), and the assets held when the year began.
  const assetAdditions = fixedAssetAdditions(scenario, "f");
  const heldAssets = scenario.opening_fixed_assets || [];
  const fa = calculateFixedAssetSchedule(assetAdditions, heldAssets, taxData);
  const seShortCA = seShortCapitalAllowances(fa);
  const capitalAllowances = seShortCA.total;
  const taxableProfit = netProfit - capitalAllowances;

  // SE Short (SA103S), computed ahead of the Income Tax sheet because that
  // sheet's own profit input reads this form's box 31, total taxable profits
  // (verified against the template: Income Tax!E5 = 'SE Short'!D106). O38,
  // D94 and O94 are each a manual entry on Business Details the diya-gl
  // pipeline never sets, so they and the loss/carry-forward boxes they feed
  // are nil in every fixture.
  const otherBusinessIncomeBox10 = 0;
  const seShortNetProfitRaw = totalSales + otherBusinessIncomeBox10 - (sheetRound(costOfSales) + directCosts + totalExpenses);
  const seShortNetProfit = Math.max(0, Math.round(seShortNetProfitRaw * 100) / 100);
  const seShortNetLoss = Math.max(0, Math.round(-seShortNetProfitRaw * 100) / 100);
  const seShortD99Raw = seShortNetProfit + seShortCA.o85 + 0 /* box 27 */ - seShortNetLoss - seShortCA.d80 - seShortCA.d85 - seShortCA.o80;
  const seShortD99 = Math.max(0, Math.round(seShortD99Raw * 100) / 100);
  const seShortO106 = Math.max(0, Math.round(-seShortD99Raw * 100) / 100);
  // Other business income received (verified against the template: Profit &
  // Loss Acc!C30 = ROUND(SUM(D30:O30),0), each month reading that month's own
  // Sales sheet "other income" column G1; the diya-gl pipeline has no
  // transaction that reaches that column, so this is nil for every fixture,
  // but the cell is a real, present zero on the sheet rather than a blank).
  const otherIncomeReceived = 0;
  const seShortD106 = Math.max(0, Math.round((seShortD99 + otherIncomeReceived - 0) /* loss brought forward */ * 100) / 100);

  // Income Tax
  const { personalAllowance, taxableIncome, basicRateTax, higherRateTax, additionalRateTax, totalIncomeTax } = calculateIncomeTax(
    seShortD106,
    taxData.income_tax,
  );
  // The sheet's own CIS Tax Deducted column, run to its year-to-date total
  // (verified against the template: SalesMar!K1 = J1 + SalesFeb!K1, and
  // Income Tax!E12 = -SalesMar!$K$1) -- the CIS the trader's own contractors
  // have already deducted at source, which reduces the tax and NI still owed.
  const cisDeducted = salesLines.reduce((total, line) => total + (line[CIS_DEDUCTION_FIELD] || 0), 0);
  const { lowerBand: niLower, upperBand: niUpper } = calculateNIClass4(seShortD106, taxData.national_insurance);
  const totalTaxAndNI = totalIncomeTax - cisDeducted + niLower + niUpper;
  const niClass4Combined = niLower + niUpper;
  // Neither E11 (SUM(E8:E10)) nor C32 (E11+E12) rounds in the template, so
  // this stays raw: rounding it to the nearest pound is what put the profit
  // bridge's residue and the net-income line a fraction of a pound adrift.
  const incomeTaxLessCis = totalIncomeTax - cisDeducted;
  const niCombinedRounded = Math.round(niClass4Combined * 100) / 100;
  // Net income after tax (verified against the template: Profit & Loss
  // Acc!C35 = C28+C30-C32-C33, the taxable profit and other income received
  // less both tax lines -- not the pre-capital-allowance net profit less tax,
  // which double-counts the capital allowance already taken out of C28).
  const netIncomeAfterTax = taxableProfit + otherIncomeReceived - incomeTaxLessCis - niCombinedRounded;

  const results = {
    "Business Details": {},
    "Profit & Loss Acc": {
      C4: totalSales,
      C6: sheetRound(costOfSales),
      C7: directCosts,
      C9: grossProfit,
      C11: employee,
      C12: premises,
      C13: repairs,
      C14: genAdmin,
      C15: motor,
      C16: travel,
      C17: advertising,
      C18: legal,
      C19: badDebts,
      C20: interest,
      C21: other,
      C22: totalExpenses,
      C24: netProfit,
      C26: Math.round(capitalAllowances * 100) / 100,
      C28: Math.round(taxableProfit * 100) / 100,
      C30: otherIncomeReceived,
      C32: incomeTaxLessCis,
      C33: niCombinedRounded,
      C35: Math.round(netIncomeAfterTax * 100) / 100,
    },
    "Income Tax": {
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
      E12: -cisDeducted,
      E15: niLower,
      E16: niUpper,
      E18: totalTaxAndNI,
    },
    "SE Short": {},
    "PurchasesStock": {},
    "Debtors & Creditors": {},
    "Fixed Assets": {},
    "PurchasesMar": {},
    "Admin": {
      N4: taxData.income_tax.personal_allowance,
      N5: taxData.income_tax.personal_allowance_taper_threshold,
      N7: taxData.income_tax.basic_rate,
      N8: taxData.income_tax.higher_rate,
      N9: taxData.income_tax.additional_rate,
      M12: taxData.income_tax.basic_band_end,
      N13: taxData.income_tax.higher_band_start,
      N14: taxData.income_tax.higher_band_end,
      L17: taxData.national_insurance.class2_rate,
      N17: taxData.national_insurance.class2_small_profits_threshold,
      L20: taxData.national_insurance.class4_lower_rate,
      N20: taxData.national_insurance.class4_lower_limit,
      L23: taxData.national_insurance.class4_upper_rate,
      N23: taxData.national_insurance.class4_upper_limit,
      G4: taxData.capital_allowances.annual_investment_allowance,
      G5: taxData.capital_allowances.writing_down_allowance,
      F21: taxData.mileage.higher_rate_limit,
      G21: taxData.mileage.higher_rate_pence,
      F22: taxData.mileage.lower_rate_start,
      G22: taxData.mileage.lower_rate_pence,
      F26: taxData.vat.registration_threshold,
    },
  };

  // Monthly sales columns: the sheet rounds the year's C4 and not its months.
  for (const month of MONTH_ORDER) {
    const col = BST_MONTH_COLS[month];
    results["Profit & Loss Acc"][`${col}4`] = monthlySales[month];
  }

  // Business details (from book.toml or scenario)
  const entity = book.entityInformation || {};
  const biz = scenario.business || {};
  results["Business Details"].C5 = biz.name || entity.organizationIdentifier || "";
  results["Business Details"].C8 = biz.description || entity.organizationDescription || "";
  if (biz.postcode) results["Business Details"].C17 = biz.postcode;
  if (biz.utr) results["Business Details"].O5 = biz.utr;

  // SE Short (SA103S) — every formula cell the template defines (verified
  // against the template XML). D46, D51, D55, D60 and D64 are the form's own
  // detailed-expenses boxes, and the sheet only fills them once turnover
  // reaches the VAT registration threshold below which HMRC accepts one
  // combined total instead (Profit & Loss Acc!C4<Admin!F26 => " "); D71's net
  // profit is computed from the turnover and total-expenses lines directly
  // and never reads those boxes at all.
  const seShort = results["SE Short"];
  seShort.D38 = totalSales;
  const showExpenseBoxes = totalSales >= results.Admin.F26;
  if (showExpenseBoxes) {
    seShort.D46 = sheetRound(costOfSales) + directCosts; // Box: cost of goods bought
    seShort.D51 = motor + travel; // Box: car, van and travel expenses
    seShort.D55 = employee; // Box: wages, salaries and other staff costs
    seShort.D60 = premises; // Box: rent, rates, power and insurance costs
    seShort.D64 = repairs; // Box: repairs and renewals of property and equipment
  }
  // O38 is a manual entry with no formula at all, and every fixture leaves it
  // genuinely blank on the sheet (no cached value, not a zero) rather than
  // reading back as nil, so it stays unset here to match.
  seShort.D71 = seShortNetProfit;
  seShort.O71 = seShortNetLoss;
  seShort.D80 = Math.round(seShortCA.d80 * 100) / 100;
  seShort.O80 = Math.round(seShortCA.o80 * 100) / 100;
  seShort.D85 = Math.round(seShortCA.d85 * 100) / 100;
  seShort.O85 = Math.round(seShortCA.o85 * 100) / 100;
  seShort.D94 = 0; // Business Details' own "goods and services for own use" cell (box 27), unset in every fixture
  seShort.D99 = seShortD99;
  seShort.O94 = 0; // Loss brought forward — Business Details' own carry-forward cell, unset in every fixture
  seShort.O99 = otherIncomeReceived;
  seShort.D106 = seShortD106;
  seShort.O106 = seShortO106;
  // A7, D8 and A32 are permanently blank in the template: A7 is a spacer row
  // (the business name actually sits at 'Business Details'!C5, not this
  // sheet), D8 is a spacer beside it, and A32 is one row above the caption
  // it looks like it should hold. Left unset here, matching the sheet.

  // Stock — always output (even zeros) to match Excel sections
  results.PurchasesStock.D5 = openingStock;
  results.PurchasesStock.D7 = openingStock;
  results.PurchasesStock.D30 = closingStock;

  // Debtors & Creditors. A monthly outstanding table, not a list of named
  // balances: the sheet takes the two "Owed start year" figures at C3 and F3
  // and computes everything else. Each month row reads its own Sales or
  // Purchases tab's outstanding total (Sales H1 = SUM over H4 = IF(F4<>0,
  // IF(D4>0, " ", F4), " "), so a row counts while its payment column is
  // empty), and the column totals sum the opening figure with all twelve.
  // A month row is IF(H1>0, H1, " "): a month with nothing owed holds a
  // blank, which the column's SUM passes over, so it is left unset here.
  const ledger = results["Debtors & Creditors"];
  ledger.C3 = scenario.opening_balance?.trade_debtors ?? 0;
  ledger.F3 = scenario.opening_balance?.trade_creditors ?? 0;
  let debtorsForYear = 0;
  let creditorsForYear = 0;
  MONTH_ORDER.forEach((month, index) => {
    const row = 5 + index * 2;
    const salesOutstanding = outstandingTotal(scenario.sales?.[month]);
    const purchasesOutstanding = outstandingTotal(scenario.purchases?.[month]);
    if (salesOutstanding > 0) {
      ledger[`C${row}`] = salesOutstanding;
      debtorsForYear += salesOutstanding;
    }
    if (purchasesOutstanding > 0) {
      ledger[`F${row}`] = purchasesOutstanding;
      creditorsForYear += purchasesOutstanding;
    }
  });
  ledger.C29 = ledger.C3 + debtorsForYear;
  ledger.F29 = ledger.F3 + creditorsForYear;

  // Fixed Assets schedule
  if (assetAdditions.length > 0 || heldAssets.length > 0) {
    results["Fixed Assets"].E1 = Math.round(fa.E1 * 100) / 100;
    if (fa.E67 !== undefined) results["Fixed Assets"].E67 = fa.E67;
    for (const row of CAR_ROWS) {
      if (fa[`E${row}`] === undefined) continue;
      results["Fixed Assets"][`E${row}`] = fa[`E${row}`];
      results["Fixed Assets"][`L${row}`] = Math.round(fa[`L${row}`] * 100) / 100;
      results["Fixed Assets"][`M${row}`] = Math.round(fa[`M${row}`] * 100) / 100;
    }
    // Each van's cost: the report reads every van row's input cell, and the
    // van rows' allowances reach K1 and M1.
    for (const row of VAN_ROWS) {
      if (fa[`E${row}`] !== undefined) results["Fixed Assets"][`E${row}`] = fa[`E${row}`];
    }
    results["Fixed Assets"].K1 = Math.round(fa.K1 * 100) / 100;
    results["Fixed Assets"].L1 = Math.round(fa.L1 * 100) / 100;
    results["Fixed Assets"].M1 = Math.round(fa.M1 * 100) / 100;
    results["Fixed Assets"].Q1 = Math.round(fa.Q1 * 100) / 100;
    results["Fixed Assets"].R1 = Math.round(fa.R1 * 100) / 100;
  }

  // Purchase analysis: the fixed-asset-coded purchases' own year-to-date
  // total (verified against the template: PurchasesMar!X1 =
  // W1+PurchasesFeb!X1, a running sum of every month's code-"f" total).
  results.PurchasesMar.X1 = Math.round(assetAdditions.reduce((sum, asset) => sum + asset.cost, 0) * 100) / 100;

  // The year's mileage, as the last month's sheet carries it: the running
  // mileage total (verified against the template: PurchasesMar!C1 =
  // PurchasesFeb!C1+PurchasesMar!F1+SalesMar!$E$1) and the claim made of it
  // (A1 = G4+PurchasesFeb!A1).
  results.PurchasesMar.C1 = businessMiles;
  results.PurchasesMar.A1 = Math.round(mileageAllowance * 100) / 100;

  if (attribution) attributeBstResults(attribution, { results, scenario, salesLines, purchaseEntries, assetAdditions });
  return results;
}

// The scenario transactions a mileage figure is read from: every one that
// records business miles, the same set scenarioBusinessMiles() sums.
function mileageTransactions(scenario) {
  const transactions = [];
  for (const table of [scenario.sales, scenario.purchases]) {
    for (const monthTransactions of Object.values(table || {})) {
      for (const tx of monthTransactions) if (typeof tx.mileage === "number") transactions.push(tx);
    }
  }
  return transactions;
}

// The entries behind each cell calculateBstResults() writes, cell for cell
// beside the arithmetic above: a line-fed cell takes its own lines, and a
// derived cell the union of the cells it is computed from.
function attributeBstResults(attribution, { results, scenario, salesLines, purchaseEntries, assetAdditions }) {
  const a = attributionWriter(attribution);
  const PL = "Profit & Loss Acc";
  const code = (letter) => purchaseEntries[letter];
  const mileage = entriesOf(mileageTransactions(scenario));
  const assets = entriesOf(assetAdditions);

  for (const sheet of ["Admin", "Business Details", "PurchasesStock"]) {
    for (const cell of Object.keys(results[sheet])) a.set(sheet, cell);
  }

  a.set(PL, "C4", salesLines);
  for (const month of MONTH_ORDER) {
    a.set(
      PL,
      `${BST_MONTH_COLS[month]}4`,
      salesLines.filter((line) => getMonthKey(line.postingDate) === month),
    );
  }
  a.set(PL, "C6", code("s"));
  a.set(PL, "C7", code("d"));
  a.set(PL, "C9", a.cells(PL, "C4", "C6", "C7"));
  const expenseCells = { C11: "e", C12: "p", C13: "r", C14: "g", C16: "t", C17: "a", C18: "l", C19: "b", C20: "i", C21: "o" };
  for (const [cell, letter] of Object.entries(expenseCells)) a.set(PL, cell, code(letter));
  a.set(PL, "C15", code("m"), mileage);
  a.set(PL, "C22", a.cells(PL, "C11", "C12", "C13", "C14", "C15", "C16", "C17", "C18", "C19", "C20", "C21"));
  a.set(PL, "C24", a.cells(PL, "C9", "C22"));

  for (const cell of Object.keys(results["Fixed Assets"])) a.set("Fixed Assets", cell, assets);
  a.set("PurchasesMar", "X1", assets);
  a.set("PurchasesMar", "C1", mileage);
  a.set("PurchasesMar", "A1", mileage);

  const SE = "SE Short";
  for (const cell of ["D80", "O80", "D85", "O85"]) a.set(SE, cell, assets);
  a.set(PL, "C26", assets);
  a.set(PL, "C28", a.cells(PL, "C24", "C26"));
  a.set(PL, "C30");

  a.set(SE, "D38", a.get(PL, "C4"));
  if (results[SE].D46 !== undefined) {
    a.set(SE, "D46", a.cells(PL, "C6", "C7"));
    a.set(SE, "D51", a.cells(PL, "C15", "C16"));
    a.set(SE, "D55", a.get(PL, "C11"));
    a.set(SE, "D60", a.get(PL, "C12"));
    a.set(SE, "D64", a.get(PL, "C13"));
  }
  a.set(SE, "D71", a.cells(PL, "C4", "C6", "C7", "C22"));
  a.set(SE, "O71", a.get(SE, "D71"));
  a.set(SE, "D94");
  a.set(SE, "O94");
  a.set(SE, "D99", a.cells(SE, "D71", "O71", "D80", "D85", "O80", "O85"));
  a.set(SE, "O106", a.get(SE, "D99"));
  a.set(SE, "O99", a.get(PL, "C30"));
  a.set(SE, "D106", a.cells(SE, "D99", "O99"));

  const IT = "Income Tax";
  const profit = a.get(SE, "D106");
  for (const cell of ["E5", "E6", "E7", "E8", "E9", "E10", "E11", "E15", "E16"]) a.set(IT, cell, profit);
  for (const cell of ["D8", "C9", "D9", "C10", "D10"]) a.set(IT, cell);
  a.set(
    IT,
    "E12",
    salesLines.filter((line) => line[CIS_DEDUCTION_FIELD]),
  );
  a.set(IT, "E18", a.cells(IT, "E11", "E12", "E15", "E16"));
  a.set(PL, "C32", a.cells(IT, "E11", "E12"));
  a.set(PL, "C33", a.cells(IT, "E15", "E16"));
  a.set(PL, "C35", a.cells(PL, "C28", "C30", "C32", "C33"));

  // Debtors & Creditors: each month row is the month's transactions with
  // nothing recorded in the payment column, the same rows outstandingTotal()
  // sums; the column totals add the opening figure the book states.
  const outstanding = (transactions) => (transactions || []).filter((tx) => !(tx.payment || tx.mileage));
  const DC = "Debtors & Creditors";
  a.set(DC, "C3");
  a.set(DC, "F3");
  MONTH_ORDER.forEach((month, index) => {
    const row = 5 + index * 2;
    a.set(DC, `C${row}`, entriesOf(outstanding(scenario.sales?.[month])));
    a.set(DC, `F${row}`, entriesOf(outstanding(scenario.purchases?.[month])));
  });
  const rows = MONTH_ORDER.map((_, index) => 5 + index * 2);
  a.set(DC, "C29", a.cells(DC, "C3", ...rows.map((row) => `C${row}`)));
  a.set(DC, "F29", a.cells(DC, "F3", ...rows.map((row) => `F${row}`)));
}
