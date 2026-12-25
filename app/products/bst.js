// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// bst.js — Basic Sole Trader product definition.
// Owns column mappings, cell references, compliance checks.
// Calls shared tools from app/lib/.

import { toExcelSerial } from "../lib/spreadsheet-runner.js";
import { accountOfLongCode } from "../lib/account-codes.js";
import { ACCOUNT_ID_COLUMN } from "../lib/xlsx-exporter.js";
import { parseDate, MONTH_SHEETS, fixedAssetAdditions, isLand } from "../lib/scenario-loader.js";
import { shiftMonths, periodShiftMonths } from "../lib/period-shift.js";
import { MONTH_ORDER } from "../lib/scenario-extractor.js";
import { buildProfitBridge, PROFIT_BRIDGE_CHECK } from "../lib/report-generator.js";
import { calculateMileageAllowance, mileageClaimChangeFromFixture } from "../lib/tax/mileage.js";
import { canonicalForUnit } from "../lib/canonical-report-value.js";

export const PRODUCT = {
  id: "bst",
  dir: "bst",
  name: "Basic Sole Trader",
  taxRegime: "se",
  prefix: "GB Accounts Basic Sole Trader",
};

// The Debtors & Creditors sheet's month rows, in the template's own order:
// row 5 is the first month of the period and row 27 the last, two rows apart.
// C reads that month's Sales tab, F that month's Purchases tab.
const LEDGER_MONTH_ROWS = Object.fromEntries(MONTH_ORDER.map((month, index) => [month, 5 + index * 2]));

// The one figure each side of the sheet takes as input, under the "Owed start
// year" labels at B3 and E3, and the scenario key each is stated on.
const LEDGER_OPENING_CELLS = { debtors: "C3", creditors: "F3" };
const LEDGER_OPENING_KEYS = { debtors: "trade_debtors", creditors: "trade_creditors" };

// Where each side's column total lands: "Amount owed by customers" and
// "Amount owed    to suppliers", both =SUM(row 3 down to row 28).
const LEDGER_TOTAL_CELLS = { debtors: "C29", creditors: "F29" };

const LEDGER_SHEET = "Debtors & Creditors";

// The Fixed Assets sheet's rows for an asset bought in the year: Plant &
// Machinery, Motor Vehicles - Cars (the block under the "costing under"
// heading, as on the Company and Self Employed Schedules), and Motor Vehicles
// - Vans & Lorries. Verified against the template: K67 =
// IF(E67>0,E67*J67," ") claims the AIA, L97 = IF(E97>0,E97*L$4*(1-G97)," ")
// claims the main rate with no AIA, where G97 is the private use share and
// L4 = Admin!G5, and K103 = IF(E103>0,E103*J103," ") claims the AIA as the
// plant rows do.
const FIXED_ASSET_LAND_ROWS = [61, 62, 63];
const FIXED_ASSET_PLANT_ROWS = [67, 68, 69, 70, 71];
const FIXED_ASSET_CAR_ROWS = [97, 98, 99, 100, 101];
const FIXED_ASSET_VAN_ROWS = [103, 104, 105, 106, 107];

// The sheet's EXISTING FIXED ASSETS section, one block for each kind of
// asset, for what the business held when the year began. Column I takes the
// written down value and every block but Land & Property claims the main rate
// on it (L50 = IF(I50>0,I50*L$4," ")). The cars have two blocks, headed for
// the cost limit an older year set.
const EXISTING_ASSET_ROWS = {
  land: [8, 9, 10],
  plant: [14, 15, 16, 17, 18],
  fixtures: [22, 23, 24, 25, 26],
  computer: [30, 31, 32, 33, 34],
  car: [44, 45, 46, 47, 48, 38, 39, 40, 41, 42],
  van: [50, 51, 52, 53, 54],
};

// A motor vehicle the book does not call a car goes with the vans, whose rows
// claim as the plant row it was bought on did.
function existingAssetBlock(asset) {
  if (asset.car) return "car";
  if (asset.van || asset.category === "motor") return "van";
  return asset.category;
}

// What a transaction contributes to its month's outstanding figure. The sheet
// carries a row's value into the outstanding column only while nothing is
// recorded against it in the payment column (Sales H4 = IF(F4<>0, IF(D4>0,
// " ", F4), " "), and the same shape on Purchases against G). A mileage-log
// purchase writes miles rather than a value, so its outstanding cell reads
// blank whatever the payment column says.
function outstandingAmount(transaction) {
  if (transaction.payment) return 0;
  if (transaction.mileage) return 0;
  return transaction.amount || 0;
}

// ── Scenario cell writes ───────────────────────────────────────────────────

// A Basic Sole Trader year always opens 6 April and closes 5 April, the same
// month-tab shape a Company keeps for a March year end -- so a scenario's
// dates shift onto the package's period by whole years only, and the month a
// date falls in, and the tab it lands on, never move. The interactive save
// path (product-workbook.js) passes no target year at all -- the book's own
// period is already the grid its dates belong on -- so a missing target
// year leaves every date exactly where the scenario put it.
const BST_YEAR_END_MONTH = 3;

export function cellWrites(scenario, targetStartYear) {
  const writes = {};
  const monthOffset = targetStartYear ? periodShiftMonths(scenario, targetStartYear, BST_YEAR_END_MONTH) : 0;
  const shiftDate = (d) => shiftMonths(d, monthOffset);

  // Business Details. 'SE Short'!C13 reads C8 back as box 1, C22/F22 read
  // C17 for box 2, and O8 reads O5 for the UTR box. C7 and C15 are the boxes'
  // labels, and the sheet has no address cell, so the address and town stay
  // in the book.
  if (scenario.business || scenario.metadata) {
    writes["Business Details"] = {};
    const bd = writes["Business Details"];
    const biz = scenario.business || {};
    bd.C5 = biz.name || scenario.metadata?.name || "";
    if (biz.description) bd.C8 = biz.description;
    if (biz.postcode) bd.C17 = biz.postcode;
    if (biz.utr) bd.O5 = biz.utr;
  }

  if (scenario.sales) {
    for (const [monthKey, transactions] of Object.entries(scenario.sales)) {
      const sheetName = `Sales${MONTH_SHEETS[monthKey]}`;
      if (!writes[sheetName]) writes[sheetName] = {};
      const sheet = writes[sheetName];

      let row = 4;
      for (const tx of transactions) {
        const d = shiftDate(parseDate(tx.date));
        sheet[`A${row}`] = toExcelSerial(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
        if (tx.customer) sheet[`B${row}`] = tx.customer;
        if (tx.reference) sheet[`C${row}`] = tx.reference;
        if (tx.payment) sheet[`D${row}`] = tx.payment;
        sheet[`F${row}`] = tx.amount;
        if (tx.other_income) sheet[`G${row}`] = tx.other_income;
        // J is the sheet's own "Sub contractors only / CIS Tax Deducted"
        // column (verified against the template: SalesMar!K1 = J1 +
        // SalesFeb!K1, a running year-to-date total, and Income Tax!E12 =
        // -SalesMar!$K$1). Leaving it unwritten is why a CIS-bearing sale
        // reached the Income Tax sheet as if no tax had been suffered.
        if (tx.cis_deduction) sheet[`J${row}`] = tx.cis_deduction;
        if (tx.account) sheet[`${ACCOUNT_ID_COLUMN}${row}`] = tx.account;
        row++;
      }
    }
  }

  if (scenario.purchases) {
    for (const [monthKey, transactions] of Object.entries(scenario.purchases)) {
      const sheetName = `Purchases${MONTH_SHEETS[monthKey]}`;
      if (!writes[sheetName]) writes[sheetName] = {};
      const sheet = writes[sheetName];

      let row = 5;
      for (const tx of transactions) {
        const d = shiftDate(parseDate(tx.date));
        sheet[`A${row}`] = toExcelSerial(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
        if (tx.supplier) sheet[`B${row}`] = tx.supplier;
        if (tx.reference) sheet[`C${row}`] = tx.reference;
        if (tx.payment) sheet[`D${row}`] = tx.payment;
        sheet[`E${row}`] = tx.code;
        // A mileage-log entry buys nothing: its whole expense is the claim the
        // approved rate makes of the miles, and the sheet makes that claim
        // itself. Column F takes the miles (PurchasesApr!F1 = SUM(F5:F300),
        // read into the running mileage total at C1, priced at G4 and analysed
        // into Motor Expenses through P3 = IF(E$4="m",G$4," ")), so writing the
        // amount in column G as well would charge the same journey twice.
        if (tx.mileage) sheet[`F${row}`] = tx.mileage;
        else sheet[`G${row}`] = tx.amount;
        if (tx.account) sheet[`${ACCOUNT_ID_COLUMN}${row}`] = tx.account;
        row++;
      }
    }
  }

  if (scenario.stock) {
    writes.PurchasesStock = {};
    if (scenario.stock.opening !== undefined) writes.PurchasesStock.D5 = scenario.stock.opening;
    if (scenario.stock.closing !== undefined) writes.PurchasesStock.D30 = scenario.stock.closing;
  }

  // Debtors and creditors. The sheet is a monthly outstanding table: the only
  // cells it takes are the two "Owed start year" figures, and every month row
  // is the template's own formula reading that month's Sales or Purchases tab.
  // Writing a name or an amount over one of those rows destroys the formula
  // and publishes the figure under a heading it does not belong to, which is
  // what this writer used to do.
  const openingLedger = scenario.opening_balance;
  if (openingLedger) {
    const sheet = {};
    for (const ledger of ["debtors", "creditors"]) {
      const owed = openingLedger[LEDGER_OPENING_KEYS[ledger]];
      if (owed !== undefined) sheet[LEDGER_OPENING_CELLS[ledger]] = owed;
    }
    if (Object.keys(sheet).length > 0) writes[LEDGER_SHEET] = sheet;
  }

  // Fixed asset additions go on the "Fixed Assets" sheet's Plant & Machinery
  // "NEW FIXED ASSETS Bought AFTER" block (rows 67-71, 5 slots), where K
  // (First Year Allowance / AIA claimed) is formula-driven from the cost in E.
  // An addition the book states is a car goes on the Motor Vehicles - Cars
  // rows (97-101) instead, which claim the main writing down rate in L and no
  // AIA. The private use share in G reduces the claim on every row. A stated van goes on the Motor
  // Vehicles - Vans & Lorries rows (103-107), which claim the AIA as the plant
  // rows do. Land goes on the Land & Property rows (61-63), which claim nothing.
  const assetAdditions = fixedAssetAdditions(scenario, "f");
  if (assetAdditions.length > 0) {
    if (!writes["Fixed Assets"]) writes["Fixed Assets"] = {};
    const fa = writes["Fixed Assets"];
    const landRows = [...FIXED_ASSET_LAND_ROWS];
    let plantRow = FIXED_ASSET_PLANT_ROWS[0];
    let carRow = FIXED_ASSET_CAR_ROWS[0];
    let vanRow = FIXED_ASSET_VAN_ROWS[0];
    for (const asset of assetAdditions) {
      const row = isLand(asset) ? landRows.shift() : asset.car ? carRow++ : asset.van ? vanRow++ : plantRow++;
      if (row === undefined) {
        throw new Error(
          `The Fixed Assets sheet holds ${FIXED_ASSET_LAND_ROWS.length} lots of land and property bought in the year, and the book holds more`,
        );
      }
      const d = shiftDate(parseDate(asset.date));
      fa[`B${row}`] = toExcelSerial(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
      if (asset.description) fa[`C${row}`] = asset.description;
      if (asset.reference) fa[`D${row}`] = asset.reference;
      fa[`E${row}`] = asset.cost;
      if (asset.private_use !== undefined) fa[`G${row}`] = asset.private_use;
    }
  }

  if (scenario.opening_fixed_assets) {
    if (!writes["Fixed Assets"]) writes["Fixed Assets"] = {};
    const fa = writes["Fixed Assets"];
    const seated = {};
    for (const asset of scenario.opening_fixed_assets) {
      const block = existingAssetBlock(asset);
      seated[block] = (seated[block] || 0) + 1;
      const row = EXISTING_ASSET_ROWS[block][seated[block] - 1];
      if (row === undefined) {
        throw new Error(
          `The Fixed Assets sheet's existing ${block} block holds ${EXISTING_ASSET_ROWS[block].length} assets, and the book holds more`,
        );
      }
      if (asset.date) {
        const d = parseDate(asset.date);
        fa[`B${row}`] = toExcelSerial(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
      }
      if (asset.description) fa[`C${row}`] = asset.description;
      fa[`E${row}`] = asset.cost;
      if (block !== "land" && asset.private_use !== undefined) fa[`G${row}`] = asset.private_use;
      if (asset.tax_wdv !== undefined) fa[`I${row}`] = asset.tax_wdv;
    }
  }

  return writes;
}

// ── Cell map: single source of truth for reads, reports, and labels ────────
// Each entry: [sheet, cell, DIY label, diya-gl property, report section, indent, unit]
//
// The diya-gl property names under tax.nationalInsurance and tax.incomeTax
// name the v2 book schema's own fields (class2WeeklyRate, class4MainRate,
// class4LowerProfits, class4UpperProfits, basicRateLimit,
// higherRateThreshold), not the Admin sheet's own row labels, which the DIY
// label column already carries.

export const TAX_SHEET = "Income Tax";

// prettier-ignore
export const CELL_MAP = [
  // ── Business Details ──
  ["Business Details", "C5",  "Business Name",       "entityInformation.organizationIdentifier",  "Business Details", 0, "text"],
  ["Business Details", "C8",  "Description of business", "entityInformation.organizationDescription", "Business Details", 0, "text"],
  ["Business Details", "C17", "Postcode",            "entityInformation.organizationPostcode",     "Business Details", 0, "text"],
  ["Business Details", "O5",  "UTR",                 "entityInformation.taxRegistrationNumber",   "Business Details", 0, "identifier"],
  // ── Profit & Loss Account ──
  ["Profit & Loss Acc", "C4",  "Sales Turnover",                   "gl-cor:amount (salesTurnover)",     "Profit & Loss Account", 0, "money"],
  ["Profit & Loss Acc", "C6",  "Cost of Sales (stock + direct)",   "gl-cor:amount (costOfSales)",       "Profit & Loss Account", 1, "money"],
  ["Profit & Loss Acc", "C7",  "Direct Costs",                     "gl-cor:amount (directCosts)",       "Profit & Loss Account", 1, "money"],
  ["Profit & Loss Acc", "C9",  "**Gross Profit**",                 "gl-cor:amount (grossProfit)",       "Profit & Loss Account", 0, "money"],
  ["Profit & Loss Acc", "C11", "Employee Costs",                   `accounts.purchases.${accountOfLongCode("bst", "employee-costs")}`, "Profit & Loss Account", 1, "money"],
  ["Profit & Loss Acc", "C12", "Premises Costs",                   `accounts.purchases.${accountOfLongCode("bst", "premises-costs")}`, "Profit & Loss Account", 1, "money"],
  ["Profit & Loss Acc", "C13", "Repairs & Maintenance",            `accounts.purchases.${accountOfLongCode("bst", "repairs-and-maintenance")}`, "Profit & Loss Account", 1, "money"],
  ["Profit & Loss Acc", "C14", "General Admin",                    `accounts.purchases.${accountOfLongCode("bst", "general-admin")}`, "Profit & Loss Account", 1, "money"],
  ["Profit & Loss Acc", "C15", "Motor Expenses",                   `accounts.purchases.${accountOfLongCode("bst", "motor-expenses")}`, "Profit & Loss Account", 1, "money"],
  ["Profit & Loss Acc", "C16", "Travel & Subsistence",             `accounts.purchases.${accountOfLongCode("bst", "travel-and-hotels")}`, "Profit & Loss Account", 1, "money"],
  ["Profit & Loss Acc", "C17", "Advertising",                      `accounts.purchases.${accountOfLongCode("bst", "advertising")}`, "Profit & Loss Account", 1, "money"],
  ["Profit & Loss Acc", "C18", "Legal & Professional",             `accounts.purchases.${accountOfLongCode("bst", "legal-and-professional")}`, "Profit & Loss Account", 1, "money"],
  ["Profit & Loss Acc", "C19", "Bad Debts",                        `accounts.purchases.${accountOfLongCode("bst", "bad-debts-expense")} (badDebts)`, "Profit & Loss Account", 1, "money"],
  ["Profit & Loss Acc", "C20", "Interest & Finance",               `accounts.purchases.${accountOfLongCode("bst", "interest-payable")}`, "Profit & Loss Account", 1, "money"],
  ["Profit & Loss Acc", "C21", "Other Expenses",                   "accounts.purchases (other)",        "Profit & Loss Account", 1, "money"],
  ["Profit & Loss Acc", "C22", "Total Expenses",                   "gl-cor:amount (totalExpenses)",     "Profit & Loss Account", 0, "money"],
  ["Profit & Loss Acc", "C24", "**Net Profit**",                   "gl-cor:amount (netProfit)",         "Profit & Loss Account", 0, "money"],
  ["Profit & Loss Acc", "C26", "Capital Allowances",               "tax.capitalAllowances",             "Profit & Loss Account", 1, "money"],
  ["Profit & Loss Acc", "C28", "Taxable Profit",                   "gl-cor:amount (taxableProfit)",     "Profit & Loss Account", 0, "money"],
  ["Profit & Loss Acc", "C30", "Other Income received",            "gl-cor:amount (otherIncomeReceived)", "Profit & Loss Account", 1, "money"],
  ["Profit & Loss Acc", "C32", "Income Tax less CIS deducted",     "tax.incomeTax (net of CIS)",        "Profit & Loss Account", 1, "money"],
  ["Profit & Loss Acc", "C33", "NI Class 4",                       "tax.nationalInsurance.class4",      "Profit & Loss Account", 1, "money"],
  ["Profit & Loss Acc", "C35", "Net Income After Tax",             "gl-cor:amount (netIncome)",         "Profit & Loss Account", 0, "money"],
  // Monthly sales
  ["Profit & Loss Acc", "D4",  "Apr", "gl-cor:amount (monthlySales.apr)", "Monthly Sales", 0, "money"],
  ["Profit & Loss Acc", "E4",  "May", "gl-cor:amount (monthlySales.may)", "Monthly Sales", 0, "money"],
  ["Profit & Loss Acc", "F4",  "Jun", "gl-cor:amount (monthlySales.jun)", "Monthly Sales", 0, "money"],
  ["Profit & Loss Acc", "G4",  "Jul", "gl-cor:amount (monthlySales.jul)", "Monthly Sales", 0, "money"],
  ["Profit & Loss Acc", "H4",  "Aug", "gl-cor:amount (monthlySales.aug)", "Monthly Sales", 0, "money"],
  ["Profit & Loss Acc", "I4",  "Sep", "gl-cor:amount (monthlySales.sep)", "Monthly Sales", 0, "money"],
  ["Profit & Loss Acc", "J4",  "Oct", "gl-cor:amount (monthlySales.oct)", "Monthly Sales", 0, "money"],
  ["Profit & Loss Acc", "K4",  "Nov", "gl-cor:amount (monthlySales.nov)", "Monthly Sales", 0, "money"],
  ["Profit & Loss Acc", "L4",  "Dec", "gl-cor:amount (monthlySales.dec)", "Monthly Sales", 0, "money"],
  ["Profit & Loss Acc", "M4",  "Jan", "gl-cor:amount (monthlySales.jan)", "Monthly Sales", 0, "money"],
  ["Profit & Loss Acc", "N4",  "Feb", "gl-cor:amount (monthlySales.feb)", "Monthly Sales", 0, "money"],
  ["Profit & Loss Acc", "O4",  "Mar", "gl-cor:amount (monthlySales.mar)", "Monthly Sales", 0, "money"],
  // ── Income Tax ──
  [TAX_SHEET, "E5",  "Profit from Self Employment",  "gl-cor:amount (profitSE)",             "Income Tax Calculation", 0, "money"],
  [TAX_SHEET, "E6",  "Less: Personal Allowance",     "tax.incomeTax.personalAllowance",      "Income Tax Calculation", 1, "money"],
  [TAX_SHEET, "E7",  "Taxable Income",               "gl-cor:amount (taxableIncome)",        "Income Tax Calculation", 0, "money"],
  [TAX_SHEET, "D8",  "Basic rate the sheet applies", "tax.incomeTax.basicRate (applied)",    "Income Tax Calculation", 1, "rate"],
  [TAX_SHEET, "C9",  "Basic band ceiling the sheet applies", "tax.incomeTax.basicRateLimit (applied)", "Income Tax Calculation", 1, "money"],
  [TAX_SHEET, "D9",  "Higher rate the sheet applies", "tax.incomeTax.higherRate (applied)",  "Income Tax Calculation", 1, "rate"],
  [TAX_SHEET, "E8",  "Tax at Basic Rate",            "tax.incomeTax.basicRate",              "Income Tax Calculation", 1, "money"],
  [TAX_SHEET, "E9",  "Tax at Higher Rate",           "tax.incomeTax.higherRate",             "Income Tax Calculation", 1, "money"],
  [TAX_SHEET, "C10", "Additional rate threshold the sheet applies", "tax.incomeTax.higherRateThreshold (applied)", "Income Tax Calculation", 1, "money"],
  [TAX_SHEET, "D10", "Additional rate the sheet applies",           "tax.incomeTax.additionalRate (applied)", "Income Tax Calculation", 1, "rate"],
  [TAX_SHEET, "E10", "Tax at Additional Rate",       "tax.incomeTax.additionalRate",         "Income Tax Calculation", 1, "money"],
  [TAX_SHEET, "E11", "**Total Income Tax**",         "tax.incomeTax (total)",                "Income Tax Calculation", 0, "money"],
  [TAX_SHEET, "E12", "Less: CIS Deducted",           "diya-gl:cisDeduction (total)",         "Income Tax Calculation", 1, "money"],
  [TAX_SHEET, "E15", "NI Class 4 (lower band)",      "tax.nationalInsurance.class4MainRate", "Income Tax Calculation", 1, "money"],
  [TAX_SHEET, "E16", "NI Class 4 (upper band)",      "tax.nationalInsurance.class4UpperRate","Income Tax Calculation", 1, "money"],
  [TAX_SHEET, "E18", "**Total Tax + NI**",           "gl-cor:taxAmount (totalTaxNI)",        "Income Tax Calculation", 0, "money"],
  // ── SE Short (SA103S) — formula cells only ──
  ["SE Short", "D38",  "Turnover",                       "gl-cor:amount (sa103s.turnover)",           "Self Assessment (SA103S)", 0, "money"],
  ["SE Short", "D46",  "Cost of goods",                  "gl-cor:amount (sa103s.costOfGoods)",        "Self Assessment (SA103S)", 1, "money"],
  ["SE Short", "D51",  "Motor & travel expenses",        "gl-cor:amount (sa103s.motorAndTravel)",     "Self Assessment (SA103S)", 1, "money"],
  ["SE Short", "D55",  "Employee costs",                 "gl-cor:amount (sa103s.employeeCosts)",      "Self Assessment (SA103S)", 1, "money"],
  ["SE Short", "D60",  "Premises costs",                 "gl-cor:amount (sa103s.premises)",           "Self Assessment (SA103S)", 1, "money"],
  ["SE Short", "D64",  "Repairs & maintenance",          "gl-cor:amount (sa103s.repairs)",            "Self Assessment (SA103S)", 1, "money"],
  ["SE Short", "O38",  "Other business income (box 10)", "gl-cor:amount (sa103s.otherIncome)",        "Self Assessment (SA103S)", 1, "money"],
  ["SE Short", "D71",  "**Net profit/loss**",            "gl-cor:amount (sa103s.netProfit)",          "Self Assessment (SA103S)", 0, "money"],
  ["SE Short", "O71",  "Net loss (box 22)",              "gl-cor:amount (sa103s.netLoss)",            "Self Assessment (SA103S)", 1, "money"],
  ["SE Short", "D80",  "Capital allowances",             "tax.capitalAllowances (sa103s)",            "Self Assessment (SA103S)", 1, "money"],
  ["SE Short", "D85",  "AIA / WDA claimed",              "tax.capitalAllowances.aia (sa103s)",        "Self Assessment (SA103S)", 1, "money"],
  ["SE Short", "O80",  "WDA + Capital Allowance claimed", "tax.capitalAllowances.wda (sa103s)",       "Self Assessment (SA103S)", 1, "money"],
  ["SE Short", "O85",  "Balancing Charge",               "tax.capitalAllowances.balancingCharge (sa103s)", "Self Assessment (SA103S)", 1, "money"],
  ["SE Short", "D94",  "Other tax adjustments",          "gl-cor:amount (sa103s.otherAdjust)",        "Self Assessment (SA103S)", 1, "money"],
  ["SE Short", "D99",  "**Net business profit (box 28)**", "gl-cor:amount (sa103s.taxableProfit)",    "Self Assessment (SA103S)", 0, "money"],
  ["SE Short", "O94",  "Loss brought forward (box 29)",  "gl-cor:amount (sa103s.lossBroughtForward)", "Self Assessment (SA103S)", 1, "money"],
  ["SE Short", "O99",  "Other business income (box 30)", "gl-cor:amount (sa103s.otherBusinessIncome)","Self Assessment (SA103S)", 1, "money"],
  ["SE Short", "D106", "**Net profit for tax calc (box 31)**", "gl-cor:amount (sa103s.profitForTax)", "Self Assessment (SA103S)", 0, "money"],
  ["SE Short", "O106", "Net business loss for tax purposes (box 32)", "gl-cor:amount (sa103s.lossForTax)", "Self Assessment (SA103S)", 1, "money"],
  // ── Stock ──
  ["PurchasesStock", "D5",  "Opening Stock",  "stock.openingValue", "Stock", 0, "money"],
  ["PurchasesStock", "D7",  "Stock at Cost",  "stock.openingValue (carried)", "Stock", 0, "money"],
  ["PurchasesStock", "D30", "Closing Stock",  "stock.closingValue", "Stock", 0, "money"],
  // ── Debtors & Creditors ──
  // A monthly outstanding table. C3 and F3 are the year's opening figures,
  // the only two cells entered; the month rows and the two totals are the
  // template's own formulas over the Sales and Purchases tabs.
  ["Debtors & Creditors", "C3",  "Owed by customers at start of year",  "openingBalances.tradeDebtors",   "Debtors & Creditors", 0, "money"],
  ["Debtors & Creditors", "C5",  "Apr sales not yet received",  "gl-cor:amount (sales unreceived, apr)", "Debtors & Creditors", 1, "money"],
  ["Debtors & Creditors", "C7",  "May sales not yet received",  "gl-cor:amount (sales unreceived, may)", "Debtors & Creditors", 1, "money"],
  ["Debtors & Creditors", "C9",  "Jun sales not yet received",  "gl-cor:amount (sales unreceived, jun)", "Debtors & Creditors", 1, "money"],
  ["Debtors & Creditors", "C11", "Jul sales not yet received",  "gl-cor:amount (sales unreceived, jul)", "Debtors & Creditors", 1, "money"],
  ["Debtors & Creditors", "C13", "Aug sales not yet received",  "gl-cor:amount (sales unreceived, aug)", "Debtors & Creditors", 1, "money"],
  ["Debtors & Creditors", "C15", "Sep sales not yet received",  "gl-cor:amount (sales unreceived, sep)", "Debtors & Creditors", 1, "money"],
  ["Debtors & Creditors", "C17", "Oct sales not yet received",  "gl-cor:amount (sales unreceived, oct)", "Debtors & Creditors", 1, "money"],
  ["Debtors & Creditors", "C19", "Nov sales not yet received",  "gl-cor:amount (sales unreceived, nov)", "Debtors & Creditors", 1, "money"],
  ["Debtors & Creditors", "C21", "Dec sales not yet received",  "gl-cor:amount (sales unreceived, dec)", "Debtors & Creditors", 1, "money"],
  ["Debtors & Creditors", "C23", "Jan sales not yet received",  "gl-cor:amount (sales unreceived, jan)", "Debtors & Creditors", 1, "money"],
  ["Debtors & Creditors", "C25", "Feb sales not yet received",  "gl-cor:amount (sales unreceived, feb)", "Debtors & Creditors", 1, "money"],
  ["Debtors & Creditors", "C27", "Mar sales not yet received",  "gl-cor:amount (sales unreceived, mar)", "Debtors & Creditors", 1, "money"],
  ["Debtors & Creditors", "C29", "**Amount owed by customers**", "gl-cor:amount (debtors, year end)",   "Debtors & Creditors", 0, "money"],
  ["Debtors & Creditors", "F3",  "Owed to suppliers at start of year",  "openingBalances.tradeCreditors", "Debtors & Creditors", 0, "money"],
  ["Debtors & Creditors", "F5",  "Apr purchases still to be paid",  "gl-cor:amount (purchases unpaid, apr)", "Debtors & Creditors", 1, "money"],
  ["Debtors & Creditors", "F7",  "May purchases still to be paid",  "gl-cor:amount (purchases unpaid, may)", "Debtors & Creditors", 1, "money"],
  ["Debtors & Creditors", "F9",  "Jun purchases still to be paid",  "gl-cor:amount (purchases unpaid, jun)", "Debtors & Creditors", 1, "money"],
  ["Debtors & Creditors", "F11", "Jul purchases still to be paid",  "gl-cor:amount (purchases unpaid, jul)", "Debtors & Creditors", 1, "money"],
  ["Debtors & Creditors", "F13", "Aug purchases still to be paid",  "gl-cor:amount (purchases unpaid, aug)", "Debtors & Creditors", 1, "money"],
  ["Debtors & Creditors", "F15", "Sep purchases still to be paid",  "gl-cor:amount (purchases unpaid, sep)", "Debtors & Creditors", 1, "money"],
  ["Debtors & Creditors", "F17", "Oct purchases still to be paid",  "gl-cor:amount (purchases unpaid, oct)", "Debtors & Creditors", 1, "money"],
  ["Debtors & Creditors", "F19", "Nov purchases still to be paid",  "gl-cor:amount (purchases unpaid, nov)", "Debtors & Creditors", 1, "money"],
  ["Debtors & Creditors", "F21", "Dec purchases still to be paid",  "gl-cor:amount (purchases unpaid, dec)", "Debtors & Creditors", 1, "money"],
  ["Debtors & Creditors", "F23", "Jan purchases still to be paid",  "gl-cor:amount (purchases unpaid, jan)", "Debtors & Creditors", 1, "money"],
  ["Debtors & Creditors", "F25", "Feb purchases still to be paid",  "gl-cor:amount (purchases unpaid, feb)", "Debtors & Creditors", 1, "money"],
  ["Debtors & Creditors", "F27", "Mar purchases still to be paid",  "gl-cor:amount (purchases unpaid, mar)", "Debtors & Creditors", 1, "money"],
  ["Debtors & Creditors", "F29", "**Amount owed to suppliers**", "gl-cor:amount (creditors, year end)",   "Debtors & Creditors", 0, "money"],
  // ── Purchase analysis (year-to-date columns on the last month's sheet) ──
  ["PurchasesMar", "X1", "Purchases capitalised as fixed assets", "fixedAssets (purchased, year total)", "Purchase Analysis", 0, "money"],
  ["PurchasesMar", "C1", "Business miles for the year",           "gl-bus:measurableQuantity (miles)",   "Purchase Analysis", 0, "count"],
  ["PurchasesMar", "A1", "Mileage claimed for the year",          "tax.mileage (claim)",                 "Purchase Analysis", 0, "money"],
  // ── Fixed Assets schedule ──
  ["Fixed Assets", "E67",  "New Asset Cost (Plant & Machinery)",     "fixedAssets[0].cost",             "Fixed Assets", 1, "money"],
  ["Fixed Assets", "E103", "New Van Cost (Vans & Lorries)",          "fixedAssets[van].cost",           "Fixed Assets", 1, "money"],
  ...FIXED_ASSET_VAN_ROWS.slice(1).map((row, index) => [
    "Fixed Assets", `E${row}`, `Van ${index + 2} Cost (Vans & Lorries)`, `fixedAssets[van ${index + 2}].cost`, "Fixed Assets", 1, "money",
  ]),
  ...FIXED_ASSET_CAR_ROWS.flatMap((row, index) => [
    ["Fixed Assets", `E${row}`, `Car ${index + 1} Cost (Motor Vehicles - Cars)`, `fixedAssets[car ${index + 1}].cost`, "Fixed Assets", 1, "money"],
    ["Fixed Assets", `L${row}`, `Car ${index + 1} Writing Down Allowance`, `tax.capitalAllowances.wda (car ${index + 1})`, "Fixed Assets", 1, "money"],
    ["Fixed Assets", `M${row}`, `Car ${index + 1} Written Down Tax Value`, `tax.capitalAllowances.writtenDownValue (car ${index + 1})`, "Fixed Assets", 1, "money"],
  ]),
  ["Fixed Assets", "E1",   "Total Original Cost",                   "fixedAssets (totalCost)",          "Fixed Assets", 0, "money"],
  ["Fixed Assets", "K1",   "Total First Year Allowance / AIA",      "tax.capitalAllowances.aia (schedule)",           "Fixed Assets", 1, "money"],
  ["Fixed Assets", "L1",   "Total Writing Down Allowance",          "tax.capitalAllowances.wda (schedule)",           "Fixed Assets", 1, "money"],
  ["Fixed Assets", "M1",   "Total Written Down Tax Value",          "tax.capitalAllowances.writtenDownValue (schedule)", "Fixed Assets", 1, "money"],
  ["Fixed Assets", "Q1",   "Total Capital Allowance on Disposal",   "tax.capitalAllowances.disposals (schedule)",     "Fixed Assets", 1, "money"],
  ["Fixed Assets", "R1",   "Total Balancing Charge",                "tax.capitalAllowances.balancingCharge (schedule)", "Fixed Assets", 1, "money"],
  // ── Admin (generator-injected tax data) ──
  ["Admin", "N4",  "Personal Allowance",                 "tax.incomeTax.personalAllowance",         "Admin (Generator Injected)", 0, "money"],
  ["Admin", "N5",  "Personal Allowance Taper Threshold",  "tax.incomeTax.personalAllowanceTaperThreshold", "Admin (Generator Injected)", 0, "money"],
  ["Admin", "N7",  "Basic Rate",                          "tax.incomeTax.basicRate",                 "Admin (Generator Injected)", 0, "rate"],
  ["Admin", "N8",  "Higher Rate",                         "tax.incomeTax.higherRate",                "Admin (Generator Injected)", 0, "rate"],
  ["Admin", "N9",  "Additional Rate",                     "tax.incomeTax.additionalRate",            "Admin (Generator Injected)", 0, "rate"],
  ["Admin", "M12", "Basic Band End",                      "tax.incomeTax.basicRateLimit",             "Admin (Generator Injected)", 0, "money"],
  ["Admin", "N13", "Higher Band Start",                   "tax.incomeTax.basicRateLimit (+1)",        "Admin (Generator Injected)", 0, "money"],
  ["Admin", "N14", "Higher Band End",                     "tax.incomeTax.additionalRateThreshold",    "Admin (Generator Injected)", 0, "money"],
  ["Admin", "L17", "NI Class 2 Rate",                     "tax.nationalInsurance.class2WeeklyRate",   "Admin (Generator Injected)", 0, "money"],
  ["Admin", "N17", "NI Class 2 Small Profits Threshold",   "tax.nationalInsurance.class2SmallProfitsThreshold", "Admin (Generator Injected)", 0, "money"],
  ["Admin", "L20", "NI Class 4 Lower Rate",                "tax.nationalInsurance.class4MainRate",     "Admin (Generator Injected)", 0, "rate"],
  ["Admin", "N20", "NI Class 4 Lower Limit",               "tax.nationalInsurance.class4LowerProfits", "Admin (Generator Injected)", 0, "money"],
  ["Admin", "L23", "NI Class 4 Upper Rate",                "tax.nationalInsurance.class4UpperRate",    "Admin (Generator Injected)", 0, "rate"],
  ["Admin", "N23", "NI Class 4 Upper Limit",               "tax.nationalInsurance.class4UpperProfits", "Admin (Generator Injected)", 0, "money"],
  ["Admin", "G4",  "Annual Investment Allowance Rate",     "tax.capitalAllowances.annualInvestmentAllowance", "Admin (Generator Injected)", 0, "rate"],
  ["Admin", "G5",  "Writing Down Allowance Rate",          "tax.capitalAllowances.mainRateWDA",       "Admin (Generator Injected)", 0, "rate"],
  ["Admin", "F21", "Mileage Higher Rate Limit",            "tax.mileage.higherRateLimit",             "Admin (Generator Injected)", 0, "count"],
  ["Admin", "G21", "Mileage Higher Rate Pence",             "tax.mileage.carFirst10000",               "Admin (Generator Injected)", 0, "rate"],
  ["Admin", "F22", "Mileage Lower Rate Start",              "tax.mileage.lowerRateStart",              "Admin (Generator Injected)", 0, "count"],
  ["Admin", "G22", "Mileage Lower Rate Pence",              "tax.mileage.carOver10000",                "Admin (Generator Injected)", 0, "rate"],
  ["Admin", "F26", "VAT Registration Threshold",           "tax.vat.registrationThreshold",           "Admin (Generator Injected)", 0, "money"],
];

// The year-at-a-glance strip's tiles and pies, declared as data rather than
// read as literal cell keys inside headlines.js (see headlinesFromReport()
// there for how a declaration like this one is reduced against R).
export const HEADLINES = {
  turnover: { key: "cell/Profit & Loss Acc!C4" },
  costOfSales: { keys: ["cell/Profit & Loss Acc!C6", "cell/Profit & Loss Acc!C7"] },
  runningCosts: { key: "cell/Profit & Loss Acc!C22" },
  tax: { key: "cell/Income Tax!E18", subtitle: "income tax and Class 4 NI, less CIS" },
  assets: {
    writtenDown: { key: "cell/Fixed Assets!M1", optional: true },
    stock: { key: "cell/PurchasesStock!D30", optional: true },
    debtors: { key: "cell/Debtors & Creditors!C29", optional: true },
  },
  expenseLines: [
    ["cell/Profit & Loss Acc!C11", "Employee Costs"],
    ["cell/Profit & Loss Acc!C12", "Premises Costs"],
    ["cell/Profit & Loss Acc!C13", "Repairs & Maintenance"],
    ["cell/Profit & Loss Acc!C14", "General Admin"],
    ["cell/Profit & Loss Acc!C15", "Motor Expenses"],
    ["cell/Profit & Loss Acc!C16", "Travel & Subsistence"],
    ["cell/Profit & Loss Acc!C17", "Advertising"],
    ["cell/Profit & Loss Acc!C18", "Legal & Professional"],
    ["cell/Profit & Loss Acc!C19", "Bad Debts"],
    ["cell/Profit & Loss Acc!C20", "Interest & Finance"],
    ["cell/Profit & Loss Acc!C21", "Other Expenses"],
  ],
};

export function standardReads() {
  const reads = {};
  for (const [sheet, cell] of CELL_MAP) {
    if (!reads[sheet]) reads[sheet] = [];
    if (!reads[sheet].includes(cell)) reads[sheet].push(cell);
  }
  return reads;
}

export function reportSections(results) {
  const sectionMap = new Map();
  for (const [sheet, cell, label, , section, indent, unit] of CELL_MAP) {
    if (!sectionMap.has(section)) sectionMap.set(section, []);
    const val = results[sheet]?.[cell];
    sectionMap.get(section).push({ label, value: fmt(val, unit), indent });
  }
  return [...sectionMap.entries()].map(([title, rows]) => ({ title, rows }));
}

export function cellLabels() {
  const labels = {};
  for (const [sheet, cell, diyLabel, glMapping, , , unit] of CELL_MAP) {
    const key = `${sheet}!${cell}`;
    labels[key] = { diyLabel, glMapping, unit };
  }
  return labels;
}

export function fmt(v, unit) {
  if (v === null || v === undefined || v === "" || v === " ") return "—";
  if (typeof v === "number")
    return Number(canonicalForUnit(v, unit)).toLocaleString("en-GB", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  return String(v);
}

const num = (v) => (typeof v === "number" ? v : 0);

// ── Accounting profit to tax profit bridge ─────────────────────────────────

// This P&L keeps capital allowances out of its net profit line (C24) and
// shows them below it, so the return's box 20 is that same profit plus
// whatever other business income was entered on the form. Boxes 22 to 26
// then adjust it to the taxable profit, and boxes 28 and 29 to the figure
// the Income Tax sheet charges.
export function profitBridge(results) {
  const pl = results["Profit & Loss Acc"];
  const seShort = results["SE Short"];
  const tax = results[TAX_SHEET];
  if (!pl || !seShort || !tax) return null;

  const rows = [
    { label: "Net profit per the profit and loss account", cell: "Profit & Loss Acc!C24", value: num(pl.C24) },
    { label: "Add other business income (box 10)", cell: "SE Short!O38", value: num(seShort.O38) },
    { label: "Less annual investment allowance (box 23)", cell: "SE Short!D80", value: -num(seShort.D80) },
    { label: "Less small-balance allowance (box 24)", cell: "SE Short!D85", value: -num(seShort.D85) },
    { label: "Less other capital allowances (box 25)", cell: "SE Short!O80", value: -num(seShort.O80) },
    { label: "Add balancing charges (box 26)", cell: "SE Short!O85", value: num(seShort.O85) },
    { label: "Add goods and services for own use (box 27)", cell: "SE Short!D94", value: num(seShort.D94) },
    { label: "Add back the year's loss, carried forward (box 32)", cell: "SE Short!O106", value: num(seShort.O106) },
    { label: "Add other business income (box 30)", cell: "SE Short!O99", value: num(seShort.O99) },
    { label: "Less loss brought forward (box 29)", cell: "SE Short!O94", value: -num(seShort.O94) },
  ];

  return buildProfitBridge(rows, `${TAX_SHEET}!E5`, num(tax.E5));
}

// ── Compliance checks ──────────────────────────────────────────────────────

export function checkCompliance(results, expected, taxData, calculateExpectedTax) {
  const checks = [];

  function check(name, actual, expectedVal, tolerance = 1) {
    const pass = Math.abs(actual - expectedVal) <= tolerance;
    checks.push({ name, actual, expected: expectedVal, pass, diff: actual - expectedVal, tolerance });
  }

  const pl = results["Profit & Loss Acc"];
  if (expected.total_sales !== undefined) check("Total Sales", pl.C4, expected.total_sales);
  if (expected.gross_profit !== undefined) check("Gross Profit", pl.C9, expected.gross_profit);
  if (expected.net_profit !== undefined) {
    const mileageChange = taxData && expected.total_mileage ? mileageClaimChangeFromFixture(expected.total_mileage, taxData.mileage) : 0;
    check("Net Profit", pl.C24, expected.net_profit - mileageChange);
  }
  if (expected.total_premises !== undefined) check("Premises Costs", pl.C12, expected.total_premises);
  if (expected.total_gen_admin !== undefined) check("Gen Admin", pl.C14, expected.total_gen_admin);
  if (expected.total_legal !== undefined) check("Legal & Professional", pl.C18, expected.total_legal);

  // P&L internal consistency (6a)
  check("P&L: Gross = Sales - CoS - Direct", pl.C9, pl.C4 - (pl.C6 || 0) - (pl.C7 || 0));
  check("P&L: Net = Gross - Expenses", pl.C24, pl.C9 - (pl.C22 || 0));

  // Whole-book closure: no dedicated audit-accuracy cell exists in this
  // single-file workbook (unlike Ltd's TrialBalance!EJ91), so the annual
  // Total Sales figure tying back to the twelve monthly Sales sheet totals
  // is the closest whole-book check available -- it catches a month
  // dropping out of the SUM(D4:O4) range or reading the wrong Sales tab.
  const monthlySalesSum = [pl.D4, pl.E4, pl.F4, pl.G4, pl.H4, pl.I4, pl.J4, pl.K4, pl.L4, pl.M4, pl.N4, pl.O4].reduce(
    (s, v) => s + (v || 0),
    0,
  );
  check("P&L: Total Sales = sum of monthly Sales sheets", pl.C4, monthlySalesSum);

  // Total expenses cross-check (6b)
  const bstExpenseSum = [pl.C11, pl.C12, pl.C13, pl.C14, pl.C15, pl.C16, pl.C17, pl.C18, pl.C19, pl.C20, pl.C21].reduce(
    (s, v) => s + (v || 0),
    0,
  );
  check("P&L: Expense lines sum = Total", pl.C22, bstExpenseSum);

  // Every coded purchase must reach an account. Eleven codes land in the P&L
  // expense lines, "d" in direct costs, "s" in cost of sales alongside the
  // stock movement, and "f" capitalises into the Purchases sheets' year-to-date
  // fixed-asset column instead of the P&L. Anything the workbook drops shows up
  // as a shortfall here even though every total on its own still adds up.
  const purchases = results.PurchasesMar;
  if (expected.purchases && purchases && results.PurchasesStock) {
    // A mileage-log entry buys nothing, so it is not among the purchases that
    // have to reach a money column: the sheet is given its miles and prices the
    // claim itself, into Motor Expenses. Both sides leave it out -- the claim
    // is checked on its own terms below.
    const journalTotal = Object.values(expected.purchases)
      .flat()
      .filter((tx) => !tx.mileage)
      .reduce((s, tx) => s + tx.amount, 0);
    const stockMovement = (results.PurchasesStock.D5 || 0) - (results.PurchasesStock.D30 || 0);
    const stockPurchases = (pl.C6 || 0) - stockMovement;
    const accountedFor = (pl.C22 || 0) + (pl.C7 || 0) + stockPurchases + (purchases.X1 || 0) - (purchases.A1 || 0);
    check("Purchases: cash journal total = expenses + direct costs + stock purchases + capitalised assets", accountedFor, journalTotal);
  }

  // The mileage claim. This P&L has no choice to make between the two ways of
  // charging a vehicle -- the claim simply adds to Motor Expenses beside any
  // motoring the trade paid cash for (verified against the template:
  // PurchasesApr!G4 bands the running mileage total at C1, P3 =
  // IF(E$4="m",G$4," ") files it under the motor code, and P&L!D15 reads that
  // month's P1). Both sides are recomputed from the scenario's own miles and
  // the tax year's rates, so a package that drops the miles cannot pass.
  const businessMiles = expected.total_mileage || 0;
  if (taxData && businessMiles && purchases) {
    const mileageClaim = calculateMileageAllowance(businessMiles, taxData.mileage);
    const cashMotor = Object.values(expected.purchases || {})
      .flat()
      .filter((tx) => tx.code === "m" && !tx.mileage)
      .reduce((s, tx) => s + tx.amount, 0);
    check("Purchases: business miles carried = the journals' miles", purchases.C1 || 0, businessMiles, 0);
    check("Purchases: mileage claimed = those miles at the tax year's approved rates", purchases.A1 || 0, mileageClaim, 0.01);
    check("P&L: Motor Expenses = motoring paid for + the mileage claimed", pl.C15 || 0, cashMotor + mileageClaim);
  }

  // Stock. A fixture states it either as its own table or among the totals it
  // declares, so both spellings are read here -- a fixture that says it one
  // way and a check that only reads the other leaves the stock untested.
  const openingStock = expected.stock?.opening ?? expected.opening_stock;
  const closingStock = expected.stock?.closing ?? expected.closing_stock;
  if (openingStock !== undefined && results.PurchasesStock) {
    check("Opening Stock", results.PurchasesStock.D5 || 0, openingStock);
  }
  if (closingStock !== undefined && results.PurchasesStock) {
    check("Closing Stock", results.PurchasesStock.D30 || 0, closingStock);
  }
  // Cost of sales is the stock bought in the year plus the fall in stock
  // across it. Both parts come from the scenario, so the identity is exact.
  // It used to be stated as cost of sales against the stock movement alone,
  // with a tolerance as wide as cost of sales itself, which nothing could
  // fail and which put a difference the size of the year's stock purchases
  // on the face of the report.
  if (openingStock !== undefined && closingStock !== undefined && expected.purchases) {
    const stockMovement = openingStock - closingStock;
    const stockPurchases = Object.values(expected.purchases)
      .flat()
      .filter((tx) => tx.code === "s")
      .reduce((s, tx) => s + tx.amount, 0);
    check("Stock: cost of sales = stock purchases + stock movement", pl.C6 || 0, stockPurchases + stockMovement);
  }

  // Debtors & Creditors. Both sides of the sheet are the same shape: an
  // entered opening figure, twelve month rows the template computes off the
  // Sales or Purchases tabs, and a column total over the two. Each month is
  // checked against the journal it reads, so a formula written over -- which
  // is how the whole table used to be filled -- fails on the month it hit.
  const dc = results[LEDGER_SHEET];
  if (dc) {
    const sides = [
      {
        ledger: "debtors",
        column: "C",
        journal: expected.sales,
        openingName: "owed by customers at the start of the year = the opening balance declared",
        monthName: (month) => `${month} sales not yet received = that month's sales with no receipt recorded`,
        totalName: "amount owed by customers = the opening figure plus every month not yet received",
      },
      {
        ledger: "creditors",
        column: "F",
        journal: expected.purchases,
        openingName: "owed to suppliers at the start of the year = the opening balance declared",
        monthName: (month) => `${month} purchases still to be paid = that month's purchases with no payment recorded`,
        totalName: "amount owed to suppliers = the opening figure plus every month still to be paid",
      },
    ];

    for (const side of sides) {
      const opening = expected.opening_balance?.[LEDGER_OPENING_KEYS[side.ledger]];
      if (opening !== undefined) {
        check(`Debtors & Creditors: ${side.openingName}`, num(dc[LEDGER_OPENING_CELLS[side.ledger]]), opening);
      }
      if (!side.journal) continue;

      let outstandingForYear = 0;
      for (const [month, row] of Object.entries(LEDGER_MONTH_ROWS)) {
        const outstanding = (side.journal[month] || []).reduce((sum, tx) => sum + outstandingAmount(tx), 0);
        outstandingForYear += outstanding;
        check(`Debtors & Creditors: ${side.monthName(MONTH_SHEETS[month])}`, num(dc[`${side.column}${row}`]), outstanding);
      }
      // The column total sums the entered opening figure and all twelve
      // months, both sides anchored in the scenario rather than in the cells
      // above, so a month the sheet dropped out of the SUM range fails here.
      check(`Debtors & Creditors: ${side.totalName}`, num(dc[LEDGER_TOTAL_CELLS[side.ledger]]), (opening || 0) + outstandingForYear);
    }
  }

  // Fixed asset chain: Fixed Assets sheet -> P&L capital allowances ->
  // taxable profit. The schedule's own AIA formula (cost x Admin!G4 rate) is
  // recomputed independently here from the read-back Admin rate, so this
  // check also stands in as the Admin-echo check for the AIA rate cell.
  const expectedAdditions = fixedAssetAdditions(expected, "f");
  const heldAssets = expected.opening_fixed_assets || [];
  if ((expectedAdditions.length > 0 || heldAssets.length > 0) && results["Fixed Assets"]) {
    const fa = results["Fixed Assets"];
    const costOf = (assets) => assets.reduce((s, a) => s + a.cost, 0);
    const additionsCost = expected.fixed_asset_cost ?? costOf(expectedAdditions);
    check(
      heldAssets.length > 0
        ? "Fixed Assets: schedule total cost = asset additions plus the assets held when the year began"
        : "Fixed Assets: schedule total cost = asset additions",
      fa.E1 || 0,
      additionsCost + costOf(heldAssets),
    );
    // A car goes on the Cars rows and claims no AIA, so the cost the AIA is
    // claimed on is the whole cost less the cars'. A van claims the AIA too,
    // on the Vans & Lorries rows, so the plant block's first row holds the
    // first addition that is neither.
    const plantAdditions = expectedAdditions.filter((asset) => !asset.car && !isLand(asset));
    const plantRowAdditions = plantAdditions.filter((asset) => !asset.van);
    const vanAdditions = plantAdditions.filter((asset) => asset.van);
    if (plantRowAdditions.length > 0) check("Fixed Assets: first addition recorded", fa.E67 || 0, plantRowAdditions[0].cost);
    if (vanAdditions.length > 0)
      check(`Fixed Assets: first van recorded (E${FIXED_ASSET_VAN_ROWS[0]})`, fa[`E${FIXED_ASSET_VAN_ROWS[0]}`] || 0, vanAdditions[0].cost);

    if (results.Admin) {
      const aiaRate = results.Admin.G4;
      const businessShare = (asset) => 1 - (asset.private_use || 0);
      const plantCost = plantAdditions.reduce((s, a) => s + a.cost * businessShare(a), 0);
      check("Fixed Assets: AIA claimed = schedule cost x Admin AIA rate", fa.K1 || 0, plantCost * aiaRate);
      const cars = expectedAdditions.filter((asset) => asset.car);
      const wdaRate = results.Admin.G5;
      const carAllowance = cars.reduce((s, a) => s + a.cost * wdaRate * businessShare(a), 0);
      if (cars.length > 0 && heldAssets.length === 0) {
        check("Fixed Assets: writing down allowance claimed = car cost x Admin main rate x business share", fa.L1 || 0, carAllowance);
      }
      // An asset held when the year began claims the main rate on its value
      // brought forward, on its business share alone, and land not at all. The
      // value falls by the whole allowance, whatever the private use.
      if (heldAssets.length > 0) {
        const claiming = heldAssets.filter((asset) => existingAssetBlock(asset) !== "land");
        const heldAllowance = claiming.reduce((s, a) => s + (a.tax_wdv || 0) * wdaRate * businessShare(a), 0);
        const costLeft = costOf(cars) * (1 - wdaRate) + costOf(plantAdditions) * (1 - aiaRate);
        const heldLeft = claiming.reduce((s, a) => s + (a.tax_wdv || 0) * (1 - wdaRate), 0);
        check(
          "Fixed Assets: writing down allowance claimed = (car cost + value brought forward) x Admin main rate x business share",
          fa.L1 || 0,
          carAllowance + heldAllowance,
          0.01,
        );
        check(
          "Fixed Assets: written down value = cost and value brought forward less the allowances",
          fa.M1 || 0,
          costLeft + heldLeft,
          0.01,
        );
      }
    }

    // Mirrors the SE Short D80/D85/O80/O85 formulas (see the SE-Short-chain
    // check below) but computed directly from the schedule's own totals, so
    // a break in either the schedule or the SE Short link is caught.
    const d80 = (fa.K1 || 0) > 0 ? fa.K1 : 0;
    const o80 = (fa.L1 || 0) + (fa.Q1 || 0) > 0 ? (fa.L1 || 0) + (fa.Q1 || 0) : 0;
    // The small pools write-off leaves out an asset with a private use share,
    // which is a pool of its own.
    const wda = taxData?.capital_allowances.writing_down_allowance ?? 0;
    const aia = taxData?.capital_allowances.annual_investment_allowance ?? 0;
    const ownPools = [
      ...expectedAdditions.map((asset) => ({ asset, value: asset.cost, rate: asset.car ? wda : aia, writingDown: Boolean(asset.car) })),
      ...heldAssets.map((asset) => ({ asset, value: asset.tax_wdv || 0, rate: wda, writingDown: true })),
    ].filter(({ asset }) => asset.private_use > 0 && !isLand(asset));
    const pooledWrittenDown = (fa.M1 || 0) - ownPools.reduce((sum, { value, rate }) => sum + value * (1 - rate), 0);
    const pooledAllowance =
      (fa.L1 || 0) -
      ownPools
        .filter(({ writingDown }) => writingDown)
        .reduce((sum, { asset, value, rate }) => sum + value * rate * (1 - asset.private_use), 0);
    const d85 = pooledWrittenDown + pooledAllowance < 1000 ? pooledWrittenDown : 0;
    const o85 = (fa.R1 || 0) > 0 ? fa.R1 : 0;
    check("Fixed Assets: Schedule capital allowance total = P&L Capital Allowances", pl.C26 || 0, -o85 + d80 + d85 + o80);
  }
  check("P&L: Taxable Profit = Net Profit - Capital Allowances", pl.C28, (pl.C24 || 0) - (pl.C26 || 0));

  // Admin echo: the generator injects the tax year's rates, bands and
  // thresholds from the TOML into the Admin sheet, and the whole tax
  // calculation reads from there. Nothing else asserts the injected values
  // equal what the run was generated from -- a wrong rate here is
  // arithmetically invisible to every downstream check.
  if (taxData && results.Admin) {
    const admin = results.Admin;
    const it = taxData.income_tax;
    const ni = taxData.national_insurance;
    const ca = taxData.capital_allowances;
    const mil = taxData.mileage;
    check("Admin: Personal Allowance = tax data", admin.N4, it.personal_allowance);
    check("Admin: Personal Allowance Taper Threshold = tax data", admin.N5, it.personal_allowance_taper_threshold);
    check("Admin: Basic Rate = tax data", admin.N7, it.basic_rate, 0.0001);
    check("Admin: Higher Rate = tax data", admin.N8, it.higher_rate, 0.0001);
    check("Admin: Additional Rate = tax data", admin.N9, it.additional_rate, 0.0001);
    check("Admin: Basic Band End = tax data", admin.M12, it.basic_band_end);
    check("Admin: Higher Band Start = tax data", admin.N13, it.higher_band_start);
    check("Admin: Higher Band End = tax data", admin.N14, it.higher_band_end);
    check("Admin: NI Class 2 Rate = tax data", admin.L17, ni.class2_rate, 0.0001);
    check("Admin: NI Class 2 Small Profits Threshold = tax data", admin.N17, ni.class2_small_profits_threshold);
    check("Admin: NI Class 4 Lower Rate = tax data", admin.L20, ni.class4_lower_rate, 0.0001);
    check("Admin: NI Class 4 Lower Limit = tax data", admin.N20, ni.class4_lower_limit);
    check("Admin: NI Class 4 Upper Rate = tax data", admin.L23, ni.class4_upper_rate, 0.0001);
    check("Admin: NI Class 4 Upper Limit = tax data", admin.N23, ni.class4_upper_limit);
    check("Admin: AIA Rate = tax data", admin.G4, ca.annual_investment_allowance, 0.0001);
    check("Admin: WDA Rate = tax data", admin.G5, ca.writing_down_allowance, 0.0001);
    check("Admin: Mileage Higher Rate Limit = tax data", admin.F21, mil.higher_rate_limit);
    check("Admin: Mileage Higher Rate Pence = tax data", admin.G21, mil.higher_rate_pence, 0.0001);
    check("Admin: Mileage Lower Rate Start = tax data", admin.F22, mil.lower_rate_start);
    check("Admin: Mileage Lower Rate Pence = tax data", admin.G22, mil.lower_rate_pence, 0.0001);
    check("Admin: VAT Registration Threshold = tax data", admin.F26, taxData.vat.registration_threshold);
  }

  if (taxData) {
    const tax = results[TAX_SHEET];
    const profit = tax.E5 || 0;
    const expectedTax = calculateExpectedTax(profit, taxData);

    check("Income Tax", tax.E11 || 0, expectedTax.income_tax, 0.01);
    check("NI Class 4 (lower)", tax.E15 || 0, expectedTax.ni_class4_lower, 0.01);
    // E18 is the sheet's own SUM(E11:E17), and E12 (the CIS already suffered
    // on the trader's own sales, carried negative) sits inside that range, so
    // the sheet's total is the computed tax and NI less what the trader's
    // contractors have already deducted at source.
    const cisSuffered = Object.values(expected.sales || {})
      .flat()
      .reduce((total, tx) => total + (tx.cis_deduction || 0), 0);
    check("Total Tax + NI, less the CIS already deducted", tax.E18 || 0, expectedTax.total_tax_and_ni - cisSuffered, 0.01);

    // The allowance the sheet hands out, not the headline one. Above 100,000
    // of profit it falls by a pound for every two, and reaches nil at 125,140.
    check("Tax: Personal allowance after taper", tax.E6 || 0, (tax.E5 || 0) <= 0 ? 0 : expectedTax.personal_allowance);

    // The rate and band the sheet actually applies, not the ones it is
    // captioned with. A total that happens to be right because the whole
    // taxable income sits in one band hides a wrong rate in the others.
    check("Tax: sheet applies the basic rate to the lower band", tax.D8 || 0, taxData.income_tax.basic_rate, 0.0001);
    check("Tax: sheet applies the higher rate above the band", tax.D9 || 0, taxData.income_tax.higher_rate, 0.0001);
    check("Tax: sheet applies the additional rate above the higher band", tax.D10 || 0, taxData.income_tax.additional_rate, 0.0001);
    check("Tax: sheet splits the basic and higher bands at the basic band end", tax.C9 || 0, taxData.income_tax.basic_band_end);
    check("Tax: sheet splits the higher and additional bands at the higher band end", tax.C10 || 0, taxData.income_tax.higher_band_end);
    check("Tax at basic rate", tax.E8 || 0, expectedTax.income_tax_basic);
    // The profit and loss account's own tax line. It carries the whole income
    // tax charge less the CIS already suffered on the trader's own sales, not
    // the basic-rate band alone, and the row above it is other income rather
    // than a second tax line. E12 already holds the CIS negated, so the two
    // rows add.
    check("P&L: tax charged = Income Tax sheet total less CIS deducted", pl.C32 || 0, (tax.E11 || 0) + (tax.E12 || 0));
    check("Tax at higher rate", tax.E9 || 0, expectedTax.income_tax_higher);
    check("Tax at additional rate", tax.E10 || 0, expectedTax.income_tax_additional);

    // Tax calculation chain (6c)
    // The sheet has no negative taxable income: a profit under the personal
    // allowance leaves it nil (verified against the template: E7 =
    // IF(E5>E6,E5-E6,0)), and the tax bands below it fall to nil with it.
    check("Tax: Taxable = Profit - Allowance", tax.E7, Math.max(0, (tax.E5 || 0) - (tax.E6 || 0)));
    check("Tax: IT = Basic + Higher + Additional", tax.E11, (tax.E8 || 0) + (tax.E9 || 0) + (tax.E10 || 0));
    // E12 already holds the contractor deductions negated (=-SalesMar!$K$1),
    // so reading it straight off the sheet and adding it reconstructs E18's
    // own SUM(E11:E17) whether or not the year carried any CIS.
    check("Tax: Total = IT + CIS deduction line + NI", tax.E18, (tax.E11 || 0) + (tax.E12 || 0) + (tax.E15 || 0) + (tax.E16 || 0));

    // SA103S cross-check (6g)
    const seShort = results["SE Short"];
    if (seShort) {
      if (seShort.D38) check("SA103S: Turnover = P&L Sales", seShort.D38, pl.C4);
      // Now that the Fixed Assets schedule feeds a real capital allowance
      // chain, D71 (turnover less total expenses) and C24 (gross profit less
      // total expenses) are the same subtraction from the same figures, so
      // this is an exact identity rather than a window sized to the profit.
      check("SA103S: Net profit close to P&L Net", num(seShort.D71) - num(seShort.O71), pl.C24, 0);
      if (seShort.D106) check("SA103S: Profit for tax = Income Tax E5", seShort.D106, tax.E5);

      // P&L capital allowances (C26) is fed entirely from the SE Short
      // capital allowances chain, which in turn reads Fixed Assets. This
      // ties the two independently-computed figures together.
      const seShortCapitalAllowances = -(seShort.O85 || 0) + (seShort.D80 || 0) + (seShort.D85 || 0) + (seShort.O80 || 0);
      check("P&L: Capital Allowances = SE Short chain", pl.C26 || 0, seShortCapitalAllowances);
    }
  }

  // The whole distance from the accounting profit to the profit tax is
  // charged on, adjustment by adjustment, with nothing left over.
  const bridge = profitBridge(results);
  if (bridge) check(PROFIT_BRIDGE_CHECK, bridge.residue, 0, 0.01);

  return checks;
}
