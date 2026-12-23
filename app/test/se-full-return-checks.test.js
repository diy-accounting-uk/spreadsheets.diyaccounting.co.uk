// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// Proves the SA103F checks catch a broken workbook. SE Full is a live HMRC
// return sharing Financialaccounts.xlsx with SE Short: every box is
// formula-fed from the profit and loss account, the fixed asset schedule or
// the Admin sheet, and nothing read any of it back, so the full return could
// carry a different figure from the short return beside it and no check
// would notice.
//
// Each check runs against a real LibreOffice-recalculated multi-file package,
// then again after corrupting one SE Full cell's cached value in a copy of
// Financialaccounts.xlsx via JSZip. Every corruption names the exact set of
// checks it is expected to flip, so a check that fires on the wrong cell
// fails here too.
//
// The short return's own box numbers, gates and captions are read straight
// out of the shipped template's XML at the foot of this file, with no
// LibreOffice: they are printed text, not computed figures.
//
// Requires: LibreOffice installed (https://www.libreoffice.org/download/) for the
// recalculated half.

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { readFileSync, mkdtempSync, rmSync } from "fs";
import { resolve, dirname, join } from "path";
import { tmpdir } from "os";
import { fileURLToPath } from "url";
import JSZip from "jszip";
import { runMultiFileSpreadsheet, hasLibreOffice, buildSheetMap, readCellValue, loadSharedStrings } from "../lib/spreadsheet-runner.js";
import { generateSpreadsheet } from "../lib/generator.js";
import { loadScenario } from "../lib/scenario-loader.js";
import { calculateExpectedTax } from "../lib/tax/income-tax.js";
import {
  cellWrites as seCellWrites,
  standardReads as seReads,
  multiFileOptions as seOptions,
  checkCompliance as seCheckCompliance,
} from "../products/se.js";
import { parse as parseTOML } from "smol-toml";

const SKIP = !hasLibreOffice();
const describeCalc = SKIP ? describe.skip : describe;

const __dirname = dirname(fileURLToPath(import.meta.url));
const APP_DIR = resolve(__dirname, "..");
const SE_DIR = resolve(APP_DIR, "templates", "se");
const DATA_DIR = resolve(APP_DIR, "data");
const FIXTURES_DIR = resolve(APP_DIR, "test", "fixtures");

// The year the tax year a package was built for opens in, which is the payroll
// year the Employee sheet's start dates are read against.
const seTaxYearStart = (taxData) => new Date(taxData.tax_year.start).getUTCFullYear();

// Overwrites a cell's cached <v> content in place, leaving any <f> formula
// tag untouched -- the way a stale or corrupted cached value would reach a
// reader that only ever sees the last-saved cell. A box the return leaves
// empty holds no cached value to overwrite, so it gets one: the same
// corruption from the other side, a figure appearing in a box that should
// carry nothing.
function corruptCellValue(xml, cellRef, newValue) {
  // The empty form is matched first: an empty cell closes itself, so a search
  // for its cached value runs on past it and lands on the next cell that has
  // one.
  const empty = new RegExp(`<c r="${cellRef}"([^>]*?)\\s*/>`, "s");
  if (empty.test(xml))
    return xml.replace(empty, (_match, attrs) => `<c r="${cellRef}"${attrs.replace(/\s+t="[^"]*"/, "")}><v>${newValue}</v></c>`);
  const cached = new RegExp(`(<c r="${cellRef}"[^>]*>(?:(?!</c>).)*?<v>)([^<]*)(</v>)`, "s");
  if (cached.test(xml)) return xml.replace(cached, (_match, pre, _old, post) => `${pre}${newValue}${post}`);
  throw new Error(`corruptCellValue: cell ${cellRef} not found in sheet XML`);
}

// Loads a recalculated package file via JSZip, overwrites one cell's cached
// value, round-trips the archive and reads the cell back -- a real mutation
// of a copy of the workbook, not a string edit on the in-memory results.
async function readCorruptedCell(savedDir, fileName, sheetName, cellRef, newValue) {
  const zip = await JSZip.loadAsync(readFileSync(resolve(savedDir, fileName)));
  const sheetMap = await buildSheetMap(zip);
  const sheetPath = sheetMap.get(sheetName);
  if (!sheetPath) throw new Error(`readCorruptedCell: sheet ${sheetName} not found in ${fileName}`);
  const xml = await zip.file(sheetPath).async("string");
  zip.file(sheetPath, corruptCellValue(xml, cellRef, newValue));

  const corruptedBuffer = await zip.generateAsync({ type: "nodebuffer" });
  const reloadedZip = await JSZip.loadAsync(corruptedBuffer);
  const sharedStrings = await loadSharedStrings(reloadedZip);
  const reloadedXml = await reloadedZip.file(sheetPath).async("string");
  return readCellValue(reloadedXml, cellRef, sharedStrings);
}

function failureNames(checks) {
  return checks.filter((c) => !c.pass && c.severity !== "warning").map((c) => c.name);
}

// The boxes carrying a figure on this scenario. The rest of the return's
// boxes are nil here -- a trader with no loss, no own-use adjustment and no
// contractor deductions -- so their checks are proved by the corruption
// table below rather than by the value they hold.
const SA103F_BOXES_WITH_A_FIGURE = [
  "D55",
  "D66",
  "D70",
  "D74",
  "D78",
  "D82",
  "D86",
  "D90",
  "D94",
  "D102",
  "D106",
  "D110",
  "D114",
  "D118",
  "D122",
  "O114",
  "O122",
  "D129",
  "D139",
  "D144",
  "D147",
  "O149",
  "O154",
  "D152",
  "D156",
  "D160",
  "D169",
  "D174",
  "D179",
  "O169",
  "O174",
  "O194",
  "O204",
  "O210",
  "D210",
  "D201",
];

const TOTAL_CAPITAL_ALLOWANCES = "SA103F box 57 total capital allowances (O154) = boxes 49 to 56";
const NET_PROFIT = "SA103F box 47 net profit (D129) = boxes 15 and 16 less box 31";
const TOTAL_ADDITIONS = "SA103F box 61 total additions to net profit (D174) = boxes 46, 59 and 60";
const TOTAL_DEDUCTIONS = "SA103F box 63 total deductions from net profit (O169) = boxes 57 and 62";
const TAXABLE_PROFIT = "SA103F box 64 net business profit for tax purposes (O174) = box 47 or box 48, plus box 61, less box 63";
const ADJUSTED_PROFIT = "SA103F box 73 adjusted profit (O194) = box 64 less box 65 plus box 68, floored at nil, plus box 71";
const ADJUSTED_PROFIT_STATED =
  "SA103F box 73 adjusted profit (O194) = box 64 less box 65 plus the box 68 the book states, floored at nil, plus the box 71 it states";
const TOTAL_TAXABLE_PROFITS = "SA103F box 76 total taxable profits (O210) = box 73 less box 74 plus box 75";
const STATED_ALLOWANCES =
  "SA103F box 57 total capital allowances (O154) less the schedule-fed boxes 49, 50, 51, 53, 53.1, 55 and 56 = the allowances the book states (boxes 52, 52.1 and 54)";
const STATED_BOX_62 = "SA103F box 63 total deductions from net profit (O169) less box 57 = the box 62 figure the book states";
const STATED_BOX_60 = "SA103F box 61 total additions to net profit (D174) less boxes 46 and 59 = the box 60 figure the book states";
const ADJUSTED_LOSS = "SA103F box 77 adjusted loss (D219) = box 65 less boxes 64 and 68, floored at nil";
const ADJUSTED_LOSS_STATED = "SA103F box 77 adjusted loss (D219) = box 65 less box 64 and the box 68 the book states, floored at nil";
const BASIS_ADJUSTMENT = "SA103F box 68 adjustment where the accounting period was not 12 months long (D197) = the s.7A apportionment";
const TRANSITION_PROFIT_SPREAD = "SA103F box 73.3 spread of the transition profit treated as arising (D201) = box O64 plus box O69";
const TRANSITION_PROFIT_TAX = "Income Tax on transition profit (box 73.3)";
const NI_CLASS4_UPPER = "NI Class 4 (upper)";
const TOTAL_TAX_AND_NI = "Total Tax + NI, less the CIS already deducted";
const SHORT_TAXABLE_PROFIT =
  "SA103F box 64 net business profit for tax purposes: full return (O174) = short return (D99) less the SE Full-only boxes 52, 52.1, 53, 53.1, 54 and 62";
const SHORT_TOTAL_TAXABLE_PROFITS =
  "SA103F box 76 total taxable profits: full return (O210) = short return (D106) less the SE Full-only boxes 52, 52.1, 53, 53.1, 54 and 62 plus boxes 68 and 71, with each return's own loss set-off";
const SHORT_CAPITAL_ALLOWANCES =
  "SA103F box 57 total capital allowances (O154) = the short return's allowance boxes 23, 24 and 25 plus the SE Full-only boxes 52, 52.1, 53, 53.1 and 54";
const SHORT_PROFIT_FOR_TAX =
  "SA103S: Profit for tax (D106) less the SE Full-only boxes 52, 52.1, 53, 53.1, 54 and 62 plus boxes 68 and 71 = Income Tax E5";
const BRIDGE = "Accounting profit to tax profit bridge closes to zero";
const SMALL_POOLS_RULE =
  "SA103F box 55 100% and other enhanced capital allowances (O144) = each pool's Schedule written-down value (AH1, AI1) while that pool's balance is under £1,000";
const SMALL_POOLS_FIXTURE =
  "SA103F box 55 100% and other enhanced capital allowances (O144) = the small pools write-off computed per pool from the scenario's own pooled assets";
const SINGLE_ASSET_MAIN =
  "Fixed assets: Schedule single asset pool main rate allowance (AE1) = the scenario's single asset pool main rate assets at the year's rate, less private use";
const SINGLE_ASSET_SPECIAL =
  "Fixed assets: Schedule single asset pool special rate allowance (AF1) = the scenario's single asset pool special rate assets at the year's special rate, less private use";
const SINGLE_ASSET_WRITTEN_DOWN =
  "Fixed assets: Schedule single asset pool written down value (AG1) = the scenario's single asset pool assets' tax written-down values less this year's allowance";
const MAIN_POOL_WRITTEN_DOWN =
  "Fixed assets: Schedule main pool written down value (AH1) = the scenario's pooled main rate assets' tax written-down values less this year's allowance, plus additions less their annual investment allowance";
const SPECIAL_POOL_WRITTEN_DOWN =
  "Fixed assets: Schedule special rate pool written down value (AI1) = the scenario's pooled special rate assets' tax written-down values less this year's allowance";
const MAIN_POOL_BALANCE =
  "Fixed assets: main pool balance before this year's allowance (R1 - AE1 + AH1) = the scenario's pooled main rate assets' tax written-down values plus additions less their annual investment allowance";
const SPECIAL_POOL_BALANCE =
  "Fixed assets: special rate pool balance before this year's allowance (AC1 - AF1 + AI1) = the scenario's pooled special rate assets' tax written-down values";
// A cell the trader states on SE Full alone reaches the full return's
// totals, the short-return relations that subtract it, the tax profit the
// Income Tax sheet reads and the bridge onto it.
const FULL_RETURN_ONLY_ALLOWANCE_FAILURES = (ownCheck) => [
  SHORT_PROFIT_FOR_TAX,
  TOTAL_CAPITAL_ALLOWANCES,
  ownCheck,
  SHORT_TAXABLE_PROFIT,
  SHORT_TOTAL_TAXABLE_PROFITS,
  SHORT_CAPITAL_ALLOWANCES,
  BRIDGE,
];
// Box 53 and 53.1 are full-return-only like the stated boxes above, but
// they are also schedule-fed (like boxes 50 and 51): a link check against
// the Schedule's own total, a fixture anchor, and STATED_ALLOWANCES, whose
// own left side subtracts them, join the same short-return bridge.
const FULL_RETURN_ONLY_SBA_FAILURES = (linkCheck, fixtureAnchor) => [
  SHORT_PROFIT_FOR_TAX,
  TOTAL_CAPITAL_ALLOWANCES,
  linkCheck,
  fixtureAnchor,
  STATED_ALLOWANCES,
  SHORT_TAXABLE_PROFIT,
  SHORT_TOTAL_TAXABLE_PROFITS,
  SHORT_CAPITAL_ALLOWANCES,
  BRIDGE,
];
const SHORT_TOTAL_EXPENSES =
  "SA103F box 31 total expenses (D122) = the short return's total expenses with box 46 disallowable depreciation added back";
const SHORT_NET_PROFIT =
  "SA103F box 47 net profit less box 48 net loss (D129, O129) = the short return's own, less box 46 disallowable depreciation";
const LOSS_CARRIED_FORWARD = "SA103F box 80 loss to carry forward (O224) = box 77 plus the losses brought forward that box 74 does not use";
const NET_LOSS = "SA103F box 48 net loss (O129) = box 31 less boxes 15 and 16";
const TAXABLE_LOSS = "SA103F box 65 net business loss for tax purposes (O179) = box 48 or box 47, plus box 63, less box 61";
const SHORT_TAXABLE_LOSS =
  "SA103F box 65 net business loss for tax purposes: full return (O179) = short return (O106) plus the SE Full-only boxes 52, 52.1, 53, 53.1, 54 and 62";
const SHORT_ALLOWABLE_EXPENSES = "SA103S: total expenses = cost of sales + admin expenses less depreciation";

// Each corruption and the exact set of checks it must flip.
const SA103F_CORRUPTIONS = [
  [
    "D55",
    340200,
    [
      "SA103F box 15 turnover (D55) = the profit and loss account",
      NET_PROFIT,
      "SA103F box 15 turnover: full return (D55) = short return (D38)",
    ],
  ],
  [
    "O55",
    1000,
    [
      "SA103F box 16 other business income (O55) = the profit and loss account",
      NET_PROFIT,
      "SA103F box 16 other business income: full return (O55) = short return (O38)",
    ],
  ],
  ["D66", 14470, ["SA103F box 17 goods bought for resale (D66) = the profit and loss account"]],
  ["D70", 7666.66666666667, ["SA103F box 18 subcontractor payments (D70) = the profit and loss account"]],
  [
    "D74",
    93735.7333333333,
    [
      "SA103F box 19 wages, salaries and staff costs (D74) = the profit and loss account",
      "SA103F box 19 wages, salaries and staff costs: short return (D55) = full return (D74) less its own disallowable share (O74)",
    ],
  ],
  [
    "D78",
    8881.875,
    [
      "SA103F box 20 car, van and travel expenses (D78) = the profit and loss account",
      "SA103F box 20 car, van and travel expenses: short return (D51) = full return (D78) less its own disallowable share (O78)",
    ],
  ],
  [
    "D82",
    14200,
    [
      "SA103F box 21 rent, rates, power and insurance (D82) = the profit and loss account",
      "SA103F box 21 rent, rates, power and insurance: short return (D60) = full return (D82) less its own disallowable share (O82)",
    ],
  ],
  [
    "D86",
    1950,
    [
      "SA103F box 22 repairs and maintenance (D86) = the profit and loss account",
      "SA103F box 22 repairs and maintenance: short return (D64) = full return (D86) less its own disallowable share (O86)",
    ],
  ],
  [
    "D90",
    4035,
    [
      "SA103F box 23 phone, stationery and office costs (D90) = the profit and loss account",
      "SA103F box 23 phone, stationery and office costs: short return (O55) = full return (D90) less its own disallowable share (O90)",
    ],
  ],
  ["D94", 4800, ["SA103F box 24 advertising and entertainment (D94) = the profit and loss account"]],
  ["D98", 1000, ["SA103F box 25 interest on bank and other loans (D98) = the profit and loss account"]],
  ["D102", 1800, ["SA103F box 26 bank, credit card and finance charges (D102) = the profit and loss account"]],
  ["D106", 700, ["SA103F box 27 irrecoverable debts written off (D106) = the profit and loss account"]],
  [
    "D110",
    7925,
    [
      "SA103F box 28 accountancy, legal and professional fees (D110) = the profit and loss account",
      "SA103F box 28 accountancy, legal and professional fees: short return (O46) = full return (D110) less its own disallowable share (O110)",
    ],
  ],
  ["D114", 12912, ["SA103F box 29 depreciation and loss on sale of assets (D114) = the profit and loss account"]],
  ["D118", 4231.666666666661, ["SA103F box 30 other business expenses (D118) = the profit and loss account"]],
  ["D122", 165307.941666667, ["SA103F box 31 total expenses (D122) = the profit and loss account", NET_PROFIT, SHORT_TOTAL_EXPENSES]],
  [
    "O114",
    12740,
    [
      "SA103F box 44 disallowable depreciation (O114) = the profit and loss account",
      "SA103F box 46 total disallowable expenses (O122) = boxes 32 to 45",
    ],
  ],
  // The short return's box 20 now reads box 46 too, so its own total and the
  // bridge that ends on it move with this cell as well.
  [
    "O122",
    12740,
    [
      SHORT_ALLOWABLE_EXPENSES,
      "SA103F box 46 total disallowable expenses (O122) = boxes 32 to 45",
      TOTAL_ADDITIONS,
      STATED_BOX_60,
      SHORT_TOTAL_EXPENSES,
      SHORT_NET_PROFIT,
      BRIDGE,
    ],
  ],
  // Boxes 32 to 45 carry no figure of their own on this scenario -- a
  // corruption gives one of them a value, proving box 46's total moves
  // with a term that today sits at nil rather than only with box 44.
  ["O66", 500, ["SA103F box 46 total disallowable expenses (O122) = boxes 32 to 45"]],
  [
    "O204",
    3083.33333333333,
    [
      "SA103F box 75 other business income (O204) = the profit and loss account",
      TOTAL_TAXABLE_PROFITS,
      "SA103F box 75 other business income: full return (O204) = short return (O99)",
    ],
  ],
  ["D129", 175892.058333333, [NET_PROFIT, TAXABLE_PROFIT, SHORT_NET_PROFIT]],
  ["O129", 1000, [NET_LOSS, TAXABLE_PROFIT, SHORT_NET_PROFIT]],
  [
    "D139",
    33500,
    [
      TOTAL_CAPITAL_ALLOWANCES,
      "SA103F box 49 annual investment allowance (D139) = Schedule Q1",
      STATED_ALLOWANCES,
      "SA103F box 49 annual investment allowance: full return (D139) = short return (D80)",
    ],
  ],
  [
    "D144",
    1000,
    [
      TOTAL_CAPITAL_ALLOWANCES,
      "SA103F box 50 capital allowances at 18% (D144) = Schedule R1",
      "SA103F box 50 capital allowances at 18% (D144) = the scenario's opening tax written-down values at the year's writing down rate, less private use",
      STATED_ALLOWANCES,
    ],
  ],
  [
    "D147",
    4000,
    [
      TOTAL_CAPITAL_ALLOWANCES,
      "SA103F box 51 capital allowances at 6% (D147) = Schedule AC1",
      "SA103F box 51 capital allowances at 6% (D147) = the scenario's special rate pool tax written-down values at the year's special rate, less private use",
      STATED_ALLOWANCES,
    ],
  ],
  [
    "D150",
    4000,
    FULL_RETURN_ONLY_ALLOWANCE_FAILURES("SA103F box 52 zero-emission goods vehicle allowance (D150) = the figure the book states"),
  ],
  ["D152", 4000, FULL_RETURN_ONLY_ALLOWANCE_FAILURES("SA103F box 52.1 zero-emission car allowance (D152) = the figure the book states")],
  [
    "D156",
    4000,
    FULL_RETURN_ONLY_SBA_FAILURES(
      "SA103F box 53 Structures and Buildings Allowance (D156) = Schedule K120",
      "SA103F box 53 Structures and Buildings Allowance (D156) = the fixture's own claims at the year's rate",
    ),
  ],
  [
    "D160",
    4000,
    FULL_RETURN_ONLY_SBA_FAILURES(
      "SA103F box 53.1 Freeport and Investment Zone Structures and Buildings Allowance (D160) = Schedule K121",
      "SA103F box 53.1 Freeport and Investment Zone Structures and Buildings Allowance (D160) = the fixture's own claims at the year's enhanced rate",
    ),
  ],
  ["O139", 4000, FULL_RETURN_ONLY_ALLOWANCE_FAILURES("SA103F box 54 electric charge-point allowance (O139) = the figure the book states")],
  [
    "D179",
    4000,
    [
      SHORT_PROFIT_FOR_TAX,
      TOTAL_DEDUCTIONS,
      "SA103F box 62 income included but not taxable as business profits (D179) = the figure the book states",
      SHORT_TAXABLE_PROFIT,
      SHORT_TOTAL_TAXABLE_PROFITS,
      BRIDGE,
    ],
  ],
  // Box 71 reaches box 73 and, through boxes 76 and Income Tax!E5, every
  // relation that ends on the tax profit; box 77 stays floored at nil on a
  // profit year whatever box 71 holds.
  [
    "D210",
    4000,
    [
      SHORT_PROFIT_FOR_TAX,
      ADJUSTED_PROFIT,
      "SA103F box 71 adjustment for change of accounting practice (D210) = the figure the book states",
      SHORT_TOTAL_TAXABLE_PROFITS,
      BRIDGE,
    ],
  ],
  ["D219", 4000, [ADJUSTED_LOSS, LOSS_CARRIED_FORWARD, ADJUSTED_LOSS_STATED, BRIDGE]],
  // Box 68 reaches box 73's own self-referential form (box 64 less box 65
  // plus boxes 68 and 71) but not box 77: this fixture's a profit year, so
  // box 77 is already floored at nil and stays there whatever box 68 holds
  // -- the same reason box 71's own corruption above leaves it out. Neither
  // book-stated pair moves: those anchor on the fixture's own s.7A figure
  // (nil on this fixture's 31 March accounting date), not on this cell.
  ["D197", 4000, [SHORT_PROFIT_FOR_TAX, ADJUSTED_PROFIT, BASIS_ADJUSTMENT, SHORT_TOTAL_TAXABLE_PROFITS, BRIDGE]],
  // Box 73.3 reaches the top-slice income tax charge and the upper Class 4
  // NIC band, both recomputed independently from this cell and raised
  // earlier in the check order than box 73.3's own anchor. The lower band
  // is already saturated by this fixture's own large profit alone -- the
  // spread only ever lands above the upper limit, so it never moves. Not
  // Income Tax!E18's own arithmetic check, which reads E14/E15/E16 off the
  // sheet rather than recomputing the spread.
  ["D201", 4000, [TRANSITION_PROFIT_TAX, NI_CLASS4_UPPER, TOTAL_TAX_AND_NI, TRANSITION_PROFIT_SPREAD]],
  [
    "O144",
    1000,
    [
      TOTAL_CAPITAL_ALLOWANCES,
      SMALL_POOLS_RULE,
      SMALL_POOLS_FIXTURE,
      STATED_ALLOWANCES,
      "SA103F box 55 100% and other enhanced capital allowances: full return (O144) = short return (D85)",
    ],
  ],
  ["O149", 9500, [TOTAL_CAPITAL_ALLOWANCES, "SA103F box 56 allowances on sale or cessation (O149) = Schedule Y1", STATED_ALLOWANCES]],
  ["O154", 45000, [TOTAL_CAPITAL_ALLOWANCES, TOTAL_DEDUCTIONS, STATED_ALLOWANCES, STATED_BOX_62, SHORT_CAPITAL_ALLOWANCES]],
  [
    "O160",
    1000,
    [
      TOTAL_ADDITIONS,
      "SA103F box 59 balancing charge (O160) = Schedule Z1",
      STATED_BOX_60,
      "SA103F box 59 balancing charge: full return (O160) = short return (O85)",
    ],
  ],
  [
    "D169",
    1000,
    [
      TOTAL_ADDITIONS,
      "SA103F box 60 goods and services for own use (D169) = the figure the book states on Business Details!O50",
      "SA103F box 60 goods and services for own use: full return (D169) = short return (D94)",
    ],
  ],
  ["D174", 12740, [TOTAL_ADDITIONS, TAXABLE_PROFIT, STATED_BOX_60]],
  ["O169", 45000, [TOTAL_DEDUCTIONS, TAXABLE_PROFIT, STATED_BOX_62]],
  ["O174", 143632.058333333, [TAXABLE_PROFIT, ADJUSTED_PROFIT, ADJUSTED_PROFIT_STATED, SHORT_TAXABLE_PROFIT]],
  // A box 65 figure smaller than box 64 leaves the working sheet's figure
  // positive, so box 73 moves and box 77 stays at nil.
  ["O179", 1000, [TAXABLE_LOSS, ADJUSTED_PROFIT, ADJUSTED_PROFIT_STATED, SHORT_TAXABLE_LOSS]],
  ["O194", 143632.058333333, [ADJUSTED_PROFIT, TOTAL_TAXABLE_PROFITS, ADJUSTED_PROFIT_STATED]],
  [
    "O199",
    1000,
    [
      SHORT_PROFIT_FOR_TAX,
      "SA103F box 74 loss brought forward set against this year (O199) = the losses the book states, up to box 73",
      LOSS_CARRIED_FORWARD,
      TOTAL_TAXABLE_PROFITS,
      SHORT_TOTAL_TAXABLE_PROFITS,
      BRIDGE,
    ],
  ],
  ["O210", 145715.391666666, [TOTAL_TAXABLE_PROFITS, SHORT_TOTAL_TAXABLE_PROFITS]],
  [
    "D231",
    1000,
    [
      "SA103F box 81 contractor deductions taken off: full return (D231) = short return (O124)",
      "SA103F box 81 contractor deductions taken off (D231) = the year's CIS suffered on the sales journal",
    ],
  ],
  [
    "Q2",
    46753,
    [
      "SA103F box 53 Structures and Buildings Allowance (D156) = the fixture's own claims at the year's rate",
      "SA103F box 53.1 Freeport and Investment Zone Structures and Buildings Allowance (D160) = the fixture's own claims at the year's enhanced rate",
      "SA103F: the period the return covers starts on the Admin tax year start (Q2 = B4)",
    ],
  ],
  [
    "V2",
    47117,
    [
      "SA103F box 53.1 Freeport and Investment Zone Structures and Buildings Allowance (D160) = the fixture's own claims at the year's enhanced rate",
      "SA103F: the period the return covers ends on the Admin tax year end (V2 = B17)",
    ],
  ],
  ["G141", 1000.18, ["SA103F: the writing down allowance rate the return prints (G141) = the Admin rate (G5)"]],
  ["J280", 13570, ["SA103F: the Class 4 threshold the return prints (J280) = the Admin Class 4 lower limit (N20)"]],
  [
    "G1",
    "COPY DETAILS TO HMRC FORM          Submit HMRC RETURN ONLINE                   by 31st January 1900",
    ["SA103F: the online filing deadline banner (G1) names 31 January the year after the tax year ends"],
  ],
];

describeCalc("SA103F checks catch a broken full return", () => {
  let results;
  let checks;
  let taxData;
  let expected;
  let savedDir;

  function checksWithCorruptedCell(resultKey, cellRef, value) {
    const corrupted = { ...results, [resultKey]: { ...results[resultKey], [cellRef]: value } };
    return seCheckCompliance(corrupted, expected, taxData, calculateExpectedTax);
  }

  beforeAll(async () => {
    taxData = parseTOML(readFileSync(resolve(DATA_DIR, "se-2025-2026.toml"), "utf8"));
    const productMeta = parseTOML(readFileSync(resolve(SE_DIR, "meta.toml"), "utf8"));

    const fileBuffers = {};
    for (const templateFile of productMeta.template.files) {
      const templateBuffer = readFileSync(resolve(SE_DIR, templateFile));
      const fileKey = templateFile.replace(".xlsx", "").toLowerCase();
      const sheetsConfig = productMeta.sheets?.[fileKey];
      fileBuffers[templateFile] =
        sheetsConfig && Object.keys(sheetsConfig).length > 0
          ? await generateSpreadsheet(templateBuffer, taxData, sheetsConfig)
          : templateBuffer;
    }

    const scenario = loadScenario(resolve(FIXTURES_DIR, "se-scenario-advanced.toml"));
    expected = { ...scenario, ...scenario.expected };

    savedDir = mkdtempSync(join(tmpdir(), "se-full-return-checks-"));
    results = await runMultiFileSpreadsheet(
      fileBuffers,
      seCellWrites(scenario, seTaxYearStart(taxData)),
      seReads(),
      "Financialaccounts.xlsx",
      {
        ...seOptions(),
        saveRecalculatedTo: savedDir,
      },
    );
    checks = seCheckCompliance(results, expected, taxData, calculateExpectedTax);
  }, 300000);

  afterAll(() => {
    if (savedDir) rmSync(savedDir, { recursive: true, force: true });
  });

  it("reads the SE Full sheet at all -- a prerequisite every check below depends on", () => {
    expect(results["SE Full"]).toBeDefined();
    expect(results["SE Full"].D55).toBeGreaterThan(0);
  });

  it("passes every SA103F check on the intact book", () => {
    const sa103f = checks.filter((c) => c.name.startsWith("SA103F") && c.severity !== "warning");
    expect(sa103f.length).toBeGreaterThan(0);
    for (const check of sa103f) {
      expect(check.pass, `${check.name}: expected ${check.expected}, actual ${check.actual}`).toBe(true);
    }
  });

  it("raises only the SA103F warnings the shipped template cannot resolve", () => {
    const raised = checks.filter((c) => c.name.startsWith("SA103F") && c.severity === "warning" && !c.pass).map((c) => c.name);
    expect(raised).toEqual([
      "SA103F box 44 disallowable depreciation (O114) leaves the loss on disposal (row 33) out of the disallowable total that box 29 (D114) carries",
    ]);
  });

  it("carries a figure on every box the scenario reaches, so those checks are not a nil against a nil", () => {
    for (const cell of SA103F_BOXES_WITH_A_FIGURE) {
      expect(Math.abs(results["SE Full"][cell]), `SE Full!${cell} was nil`).toBeGreaterThan(0);
    }
  });

  it("covers every SA103F check with at least one corruption", () => {
    const asserted = new Set(SA103F_CORRUPTIONS.flatMap(([, , failures]) => failures));
    const missing = checks
      .filter((c) => c.name.startsWith("SA103F") && c.severity !== "warning" && !asserted.has(c.name))
      .map((c) => c.name);
    expect(missing).toEqual([]);
  });

  it("corrupting Business Details!O50 via JSZip fails the box 60 anchor and the boxes that read it", async () => {
    const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "Business Details", "O50", 4000);
    expect(value).toBe(4000);
    // D169 and SE Short!D94 are already-recalculated echoes of O50, so only
    // O50's own anchor moves when the cached input is corrupted in place.
    expect(failureNames(checksWithCorruptedCell("Business Details", "O50", value))).toEqual([
      "Business Details!O50 goods and services for own use = the figure the book states",
    ]);
  });

  // The basis period record: each stated cell anchors on the fixture alone
  // and each computed cell anchors on the s.7A/para 72 rule recomputed
  // independently of the other Business Details cells, so none of these
  // corruptions reaches another one's check -- proved here one cell at a
  // time. O69's second corruption also pushes the election past the
  // untaxed balance (para 73(3)), so it fails its own bound check too.
  const BUSINESS_DETAILS_BASIS_PERIOD_CORRUPTIONS = [
    ["D59", 9000, ["Business Details!D59 overlap profit brought forward = the fixture's own figure"]],
    ["O59", 9000, ["Business Details!O59 transition profit not yet treated as arising = the fixture's own figure"]],
    [
      "O69",
      5000,
      [
        "Business Details!O69 additional transition profit elected this year = the fixture's own figure",
        "Business Details!O69 election does not exceed the untaxed transition balance (para 73(3))",
      ],
    ],
    ["D74", 5000, ["Business Details!D74 following period's profit = the fixture's own figure"]],
    ["D64", 500, ["Business Details!D64 overlap relief used this year = the 2023-24 return uses it in full, else nil"]],
    [
      "O64",
      2500,
      [
        "Business Details!O64 transition profit treated as arising this year, before election = the fixture's balance divided by the years left",
      ],
    ],
    ["D69", 100, ["Business Details!D69 overlap profit carried forward = box 69's input less box 69's relief used"]],
    [
      "O74",
      100,
      ["Business Details!O74 transition profit carried forward = the fixture's balance less what this year and the election take"],
    ],
  ];

  it.each(BUSINESS_DETAILS_BASIS_PERIOD_CORRUPTIONS)(
    "corrupting Business Details!%s via JSZip fails exactly the checks that read it",
    async (cellRef, corruptedValue, expectedFailures) => {
      for (const name of expectedFailures) {
        expect(checks.find((c) => c.name === name)?.pass, `${name} was already failing`).toBe(true);
      }
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "Business Details", cellRef, corruptedValue);
      expect(value).toBe(corruptedValue);
      expect(failureNames(checksWithCorruptedCell("Business Details", cellRef, value))).toEqual(expectedFailures);
    },
  );

  // The pool columns on the fixed asset schedule, corrupted in
  // Fixedassets.xlsx itself. A single asset pool total large enough, or a
  // pool's written-down value negative enough, to pull that pool's balance
  // under £1,000 flips the small pools rule as well as its own anchors; the
  // marked row's own cells flip their own anchors alone, because box 50 on
  // the hub is already recalculated from them.
  const SCHEDULE_CORRUPTIONS = [
    ["AE1", 100000, [SMALL_POOLS_RULE, MAIN_POOL_BALANCE, SINGLE_ASSET_MAIN]],
    ["AF1", 100000, [SMALL_POOLS_RULE, SPECIAL_POOL_BALANCE, SINGLE_ASSET_SPECIAL]],
    ["AG1", 100000, [SINGLE_ASSET_WRITTEN_DOWN]],
    ["AH1", -25000, [SMALL_POOLS_RULE, MAIN_POOL_WRITTEN_DOWN, MAIN_POOL_BALANCE]],
    ["AI1", -9000, [SMALL_POOLS_RULE, SPECIAL_POOL_WRITTEN_DOWN, SPECIAL_POOL_BALANCE]],
    ["M40", 0.5, ["Fixed assets: Schedule private use share (M40) = the scenario's motor asset 3 private use"]],
    ["AD40", "S", ["Fixed assets: Schedule single asset pool marker (AD40) = P for the scenario's motor asset 3"]],
  ];

  it("carries the single asset pool car on Schedule row 40: marked P, 30% private use, 1,008 allowance and 6,560 written down", () => {
    const schedule = results["Fixedassets.xlsx!Schedule"];
    expect(schedule.AD40.trim()).toBe("P");
    expect(schedule.M40).toBe(0.3);
    expect(schedule.AE40).toBeCloseTo(1008, 6);
    expect(schedule.AG40).toBeCloseTo(6560, 6);
    expect(schedule.AE1).toBeCloseTo(1008, 6);
    expect(schedule.AF1).toBe(0);
    expect(schedule.AG1).toBeCloseTo(6560, 6);
    // The van's 24,000 less its 4,320 main pool allowance; the estate car's
    // 9,000 less its 540 special rate allowance, each pool over the £1,000
    // test on its own.
    expect(schedule.AH1).toBeCloseTo(19680, 6);
    expect(schedule.AI1).toBeCloseTo(8460, 6);
    expect(results["SE Full"].O144).toBe(0);
  });

  it.each(SCHEDULE_CORRUPTIONS)(
    "corrupting Fixedassets.xlsx!Schedule!%s via JSZip fails exactly the checks that read it",
    async (cellRef, corruptedValue, expectedFailures) => {
      for (const name of expectedFailures) {
        expect(checks.find((c) => c.name === name)?.pass, `${name} was already failing`).toBe(true);
      }
      const value = await readCorruptedCell(savedDir, "Fixedassets.xlsx", "Schedule", cellRef, corruptedValue);
      expect(value).toBe(corruptedValue);
      expect(failureNames(checksWithCorruptedCell("Fixedassets.xlsx!Schedule", cellRef, value))).toEqual(expectedFailures);
    },
  );

  it.each(SA103F_CORRUPTIONS)(
    "corrupting SE Full!%s via JSZip fails exactly the checks that read it",
    async (cellRef, corruptedValue, expectedFailures) => {
      for (const name of expectedFailures) {
        expect(checks.find((c) => c.name === name)?.pass, `${name} was already failing`).toBe(true);
      }

      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "SE Full", cellRef, corruptedValue);
      expect(value).toBe(corruptedValue);
      expect(failureNames(checksWithCorruptedCell("SE Full", cellRef, value))).toEqual(expectedFailures);
    },
  );
});

// ── The shipped SE Short sheet ──────────────────────────────────────────────
//
// The SA103S look-alike prints its box numbers as literals in columns A and L
// and gates its expense analysis on the VAT threshold. Both are in the
// template as saved, so this half reads the file rather than recalculating it.

// The 2026 form's numbering, cell by cell. Boxes 1 to 7 are the business
// details; box 8 is the traditional-accounting tick the sheet has no cell
// for, so the sheet jumps from 7 to 9.
const SE_SHORT_BOX_CELLS = {
  A12: 1,
  A20: 2,
  A24: 3,
  L12: 4,
  L17: 5,
  L23: 6,
  L28: 7,
  A35: 9,
  L35: 10,
  A44: 11,
  A48: 12,
  A53: 13,
  A57: 14,
  A62: 15,
  L44: 16,
  L48: 17,
  L53: 18,
  L57: 19,
  L62: 20,
  A68: 21,
  L68: 22,
  A78: 23,
  A82: 24,
  L78: 25,
  L82: 26,
  A91: 27,
  A96: 28,
  L91: 29,
  L96: 30,
  A103: 31,
  L103: 32,
  A111: 33,
  A116: 34,
  A121: 35,
  L111: 36,
  L116: 37,
  L121: 38,
};

// The nine expense cells, and the note above them, each gated on the
// threshold rather than on a figure of its own.
const SE_SHORT_GATED_CELLS = ["D46", "O46", "D51", "O51", "D55", "O55", "D60", "O60", "D64", "A33"];

// Every caption on the sheet that names a box number.
const SE_SHORT_CAPTIONS = {
  N35: "Any other business income not included in box 9",
  A42: "you may just put your total expenses in box 20, rather than filling in the whole section.",
  N62: "Total allowable expenses - total of boxes 11 to 19",
  C69: "expenses (box 9 + box 10 minus box 20)",
  N69: "income (box 9 + box 10 minus box 20 is negative)",
  N92: "this year's profits - up to the amount in box 28",
  C96: "Net business profit for tax purposes (if box 21 + box 26 +",
  C97: "box 27 minus boxes 22 to 25) is positive)",
  N96: "Any other business income not included in boxes 9 or 10",
  N103: "Net business loss for tax purposes (if boxes 22 to 25",
  C104: "if box 28 + box 30 minus box 29 is positive",
  N104: "minus (box 21 + box 26 + box 27) is positive)",
  A109: "If you have made a loss for tax purposes (box 32), read page SESN 7 of the notes and fill in boxes 33 to 35 as appropriate.",
  N111: "If your total profits for 2025-26 are less than £6,845 and you",
  N112: "choose to pay Class 2 NICs voluntarily, put 'X' in the box",
  N116: "If you are exempt from paying Class 4 NICs, put 'X' in the",
  N117: "box - read page SESN 10 of the notes",
};

function formulaAt(xml, cellRef) {
  const cell = xml.match(new RegExp(`<c\\s+r="${cellRef}"(?=[\\s/>])[^>]*>.*?</c>`, "s"));
  if (!cell) throw new Error(`SE Short!${cellRef} not found`);
  const formula = cell[0].match(/<f[^>]*>(.*?)<\/f>/s);
  if (!formula) throw new Error(`SE Short!${cellRef} carries no formula`);
  return formula[1].replace(/&gt;/g, ">").replace(/&lt;/g, "<").replace(/&amp;/g, "&");
}

describe("the shipped SE Short sheet", () => {
  let xml;
  let adminXml;
  let sharedStrings;

  beforeAll(async () => {
    const zip = await JSZip.loadAsync(readFileSync(resolve(SE_DIR, "Financialaccounts.xlsx")));
    const sheetMap = await buildSheetMap(zip);
    sharedStrings = await loadSharedStrings(zip);
    xml = await zip.file(sheetMap.get("SE Short")).async("string");
    adminXml = await zip.file(sheetMap.get("Admin")).async("string");
  });

  it("prints the 2026 SA103S box numbers", () => {
    for (const [cell, box] of Object.entries(SE_SHORT_BOX_CELLS)) {
      expect(readCellValue(xml, cell, sharedStrings), `SE Short!${cell}`).toBe(box);
    }
  });

  it("numbers its boxes once each, 1 to 7 and 9 to 38", () => {
    const printed = Object.values(SE_SHORT_BOX_CELLS).sort((a, b) => a - b);
    const expected = [1, 2, 3, 4, 5, 6, 7];
    for (let box = 9; box <= 38; box++) expected.push(box);
    expect(printed).toEqual(expected);
  });

  it("gates the expense analysis and the turnover note on Admin!F26", () => {
    for (const cell of SE_SHORT_GATED_CELLS) {
      expect(formulaAt(xml, cell), `SE Short!${cell}`).toContain("Admin!F26");
    }
    expect(xml).not.toContain("30000");
    expect(xml).not.toContain("67000");
  });

  it("prints captions that name the boxes beside them", () => {
    for (const [cell, caption] of Object.entries(SE_SHORT_CAPTIONS)) {
      expect(readCellValue(xml, cell, sharedStrings), `SE Short!${cell}`).toBe(caption);
    }
  });

  it("box 36's caption reads the Class 2 small profits threshold live from Admin", () => {
    const formula = formulaAt(xml, "N111");
    expect(formula).toContain("Admin!G2");
    expect(formula).toContain("Admin!N16");
    expect(readCellValue(adminXml, "N16", sharedStrings), "Admin!N16").toBe(6845);
  });

  it("drops the deleted Class 4 deferment certificate box", () => {
    expect(xml).not.toContain("deferment certificate");
  });
});
