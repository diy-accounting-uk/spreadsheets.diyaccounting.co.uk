#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// extract-scenarios.js — Write every reconciliation fixture, and the diya-gl
// subset behind it, from the master books under examples/.
//
// Usage:
//   node app/bin/extract-scenarios.js
//
// One master a business, one subset a product the business is kept on. A
// fixture states no figure of its own: the transactions come from the
// master's journals, the ledgers and registers from its book, and every
// [expected] figure is worked out here from the two.
//
// Reads:  examples/precision-code-ltd/{book.toml,lines.jsonl}
//         examples/brickwork-pro/{book.toml,lines.jsonl}
//         examples/sp-sixty-driving/{book.toml,lines.jsonl}
//         examples/kestrel-executive-cars/{book.toml,lines.jsonl}
//         examples/basic-taxi-driver/{book.toml,lines.jsonl}
//         examples/autumn-start-cabs/{book.toml,lines.jsonl}
//
// Writes: a book.toml and lines.jsonl subset directory under each master,
//         and the twelve fixtures under app/test/fixtures/.

import { parse as parseTOML } from "smol-toml";
import { readFileSync, writeFileSync, mkdirSync } from "fs";
import { join, resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { accountOfLongCode, accountOnChart } from "../lib/account-codes.js";
import { bookAsV5, withAccountsRenamed, withLongCodes } from "../lib/diya-gl-v5.js";
import { canonicalBookToml, canonicalLinesJsonl } from "../lib/diya-gl-canonical.js";
import { memberNominalValue, registerNominalValue } from "../lib/share-nominal.js";
import {
  buildClosingDebtors,
  HP_AGREEMENT_FIELD,
  CIS_DEDUCTION_FIELD,
  LTD_PURCHASE_CODE_MAP,
  BST_PURCHASE_CODE_MAP,
  bstPurchaseCodeMapOf,
  SE_PURCHASE_CODE_MAP,
  TAXI_PURCHASE_CODE_MAP,
  assertPurchaseCodesCoverChart,
  filterBst,
  bstStaffWagesAsPurchases,
  filterAdvanced,
  filterFull,
  buildGrouped,
  buildPayroll,
  seDrawingsFromDividends,
  withoutDirectorPayroll,
  monthlySalesTotals,
  takingsOnlySales,
  fixedAssetAdditions,
  buildOpeningBalance,
  toV2OpeningBalances,
  formatScenarioToml,
  buildSubsetBook,
  bstAccountFilter,
  seAccountFilter,
  fullAccountFilter,
  getMonthKey,
  taxiExpectedFigures,
  totalsByCode,
  bstExpectedFigures,
  computeNetSales,
  computeSpreadsheetNetSales,
  netOfLineVat,
  writtenOffBadDebtsNet,
  splitStraddlingLines,
  deriveStraddlingEntries,
} from "../lib/scenario-extractor.js";
import { totalBusinessMiles, calculateMileageAllowance, FIXTURE_CAR_MILEAGE_RATES } from "../lib/tax/mileage.js";

const FIXTURE_HEADER =
  "# SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0\n# Copyright (C) 2006-2026 DIY Accounting Limited\n";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..", "..");
const FIXTURES_DIR = join(ROOT, "app", "test", "fixtures");

// ============================================================================
// Masters in, fixtures out
// ============================================================================

function readMaster(name) {
  const dir = join(ROOT, "examples", name);
  const book = parseTOML(readFileSync(join(dir, "book.toml"), "utf-8"));
  const lines = readFileSync(join(dir, "lines.jsonl"), "utf-8")
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line));
  return { dir, ...withLongCodes(book, lines) };
}

// A Company master also gives the subsets of the two sole trader products,
// whose charts have accounts of their own where the Company's stand.
const CHART_OF_SUBSET = { SelfEmployed: "se", BasicSoleTrader: "bst" };

function drawnOnto(chart, book, lines) {
  if (book.entityInformation["diya-gl:product"] !== "Company") return { book, lines };
  return withAccountsRenamed(book, lines, (id) => accountOnChart("ltd", chart, id) ?? id);
}

// One product's slice of a master, written where the master keeps it. The
// canonical writer owns the field order and the money formatting, so a
// subset and an export of the same book are text-identical.
const extracted = [];

function writeSubset(masterDir, subsetName, book, subsetSpec, lines) {
  const dir = join(masterDir, subsetName);
  mkdirSync(dir, { recursive: true });
  const chart = CHART_OF_SUBSET[subsetSpec.entity["diya-gl:product"]];
  const source = chart ? drawnOnto(chart, book, lines) : { book, lines };
  const subsetBook = bookAsV5(buildSubsetBook(source.book, { subsetName, ...subsetSpec }));
  writeFileSync(join(dir, "book.toml"), FIXTURE_HEADER + canonicalBookToml(subsetBook));
  writeFileSync(join(dir, "lines.jsonl"), canonicalLinesJsonl(source.lines, subsetBook));
  return { dataLines: lines.length };
}

function writeFixture(name, toml) {
  writeFileSync(join(FIXTURES_DIR, `${name}.toml`), FIXTURE_HEADER + toml);
  const rows = (table) => (toml.match(new RegExp(`^\\[\\[${table}[.\\]]`, "gm")) || []).length;
  extracted.push({ name, sales: rows("sales"), purchases: rows("purchases"), bank: rows("bank"), payroll: rows("payroll") });
}

// The [business] block every product's Admin sheet takes, from the book's
// own entity information.
function businessBlock(entity, extra = {}) {
  const business = { name: entity.organizationIdentifier, description: extra.description || entity.organizationDescription };
  if (extra.company_number) business.company_number = extra.company_number;
  if (entity.organizationAddressLine) business.address = entity.organizationAddressLine;
  if (entity.organizationTown) business.town = entity.organizationTown;
  if (entity.organizationPostcode) business.postcode = entity.organizationPostcode;
  if (extra.omitContact !== true) {
    if (entity.organizationTelephone) business.phone = entity.organizationTelephone;
    if (entity.taxRegistrationNumber) business.utr = entity.taxRegistrationNumber;
  }
  if (extra.vat_number) business.vat_number = extra.vat_number;
  if (extra.nino) business.nino = extra.nino;
  if (extra.associated_companies) business.associated_companies = extra.associated_companies;
  return business;
}

// The debtor and creditor ledgers the master book publishes. Each listing
// names its counterparty and the invoice still open, timed opening or
// closing, and every scenario takes the same two ledgers -- one business, one
// year end.
function ledgerListing(entries, nameField, timing) {
  return (entries || [])
    .filter((entry) => entry.timing === timing)
    .map((entry) => ({ [nameField]: entry.counterparty, invoice: entry.invoice, amount: entry.amount }));
}

const dateOnly = (value) => (value instanceof Date ? value.toISOString().slice(0, 10) : value);

const VAT_ON = (gross, rate) => Math.round(((gross * rate) / (1 + rate)) * 100) / 100;

// The Company keeps four bank accounts, each with its own letter for a
// transfer to or from it (ltd-layout.js's BANK_TRANSFER_CODES: BB/BS/BD/BC
// for Current/Savings/CreditCard/Cash), and app/products/ltd.js writes any
// "BC"-coded line straight to the account's own opening-balance cell,
// whatever the date. SE keeps only two of those four accounts, and its own
// template already spends "BC" the same way -- se.js's BANK_ACCOUNT_FILES
// treats every "BC" line as an opening balance too -- so a genuine transfer
// that happens to carry the Company's "BC" letter would land in SE as a
// second opening balance instead of a statement line. Only a "BC" line
// dated the period's first day is really an opening balance (see T20's
// bankMonthTotals); every other line coded with one of the four transfer
// letters is a real transfer, and reaches SE under SE's own letter for the
// account it lands on instead: Bank.xlsx (1200) analyses a transfer under
// "X", the same letter every other uncoded intra-company movement uses;
// Cash.xlsx (1220) already analyses one under "BB", the letter the Company
// gives it. Savings and CreditCard have no SE equivalent, so a transfer
// naming either drops out with the rest of that account's lines once
// filterAdvanced runs.
const LTD_BANK_TRANSFER_CODES = new Set(["BB", "BS", "BD", "BC"]);
const SE_BANK_TRANSFER_CODE = { [accountOfLongCode("se", "current-account")]: "X", [accountOfLongCode("se", "cash-account")]: "BB" };

function isLtdOpeningBankLine(line, periodStart) {
  return line["diya-gl:bankCode"] === "BC" && line.postingDate === periodStart;
}

function mapLtdBankCodeForSe(line, periodStart) {
  const code = line["diya-gl:bankCode"];
  if (!LTD_BANK_TRANSFER_CODES.has(code) || isLtdOpeningBankLine(line, periodStart)) return line;
  const seCode = SE_BANK_TRANSFER_CODE[line["diya-gl:bankAccountID"]];
  return seCode ? { ...line, "diya-gl:bankCode": seCode } : line;
}

function mapLtdBankCodesForSe(lines, book) {
  const periodStart = dateOnly(book.documentInfo.periodCoveredStart);
  return lines.map((line) => (line.sourceJournalID === "bank" ? mapLtdBankCodeForSe(line, periodStart) : line));
}

// The master's year starts on 1 April and a self employed tax year on 6 April.
// A sale, purchase or payment the master dates 1 to 5 April would sit on the
// April tab before the tax year begins, so the subset dates it 6 April. The
// opening balances stay where they are: the sheets read them as the year's
// opening figures, not as transactions.
function datedInSeTaxYear(lines, book) {
  const periodStart = dateOnly(book.documentInfo.periodCoveredStart);
  const taxYearStart = `${periodStart.slice(0, 4)}-04-06`;
  return lines.map((line) => {
    const day = dateOnly(line.postingDate);
    if (day >= taxYearStart || line.sourceJournalID === "journal") return line;
    if (line.sourceJournalID === "bank" && isLtdOpeningBankLine(line, periodStart)) return line;
    return { ...line, postingDate: taxYearStart };
  });
}

// ============================================================================
// Precision Code Ltd — an IT consultancy kept as a company, a self employed
// trader and a basic sole trader
// ============================================================================

const { dir: PRECISION_DIR, book, lines: precisionLines } = readMaster("precision-code-ltd");

// The straddling lines carry diya-gl:vatPeriodEnd, dated before the book
// opens or after it closes; every function below that builds the accounting
// year's own figures has to see only the year's own lines.
const { yearLines: allLines, straddlingLines } = splitStraddlingLines(precisionLines);

// The one dividend the master book declares for the year. book.dividends is
// an array (a book could in principle declare more than one), but this
// scenario only ever has the single board resolution.
const masterDividend = book.dividends[0];

const precisionEntity = book.entityInformation;
const precisionAddress = {
  organizationAddressLine: precisionEntity.organizationAddressLine,
  organizationTown: precisionEntity.organizationTown,
  organizationPostcode: precisionEntity.organizationPostcode,
  organizationTelephone: precisionEntity.organizationTelephone,
};

// The name the company's book reads under when the same year is kept as a
// sole trader's. The trade itself doesn't change between the company and its
// sole-trader telling of the same year, so the description carries over from
// the master entity rather than a second, separately worded copy of it.
const PRECISION_SOLE_TRADER = {
  organizationIdentifier: "Precision Code Trading",
};

function precisionSubsetEntity(product, { vatRegistered }) {
  const entity = {
    ...PRECISION_SOLE_TRADER,
    "organizationDescription": precisionEntity.organizationDescription,
    ...precisionAddress,
    "taxRegistrationNumber": precisionEntity.taxRegistrationNumber,
    "taxAuthorityIdentifier": "HMRC",
    "diya-gl:product": product,
    "diya-gl:vatRegistered": vatRegistered,
    "diya-gl:basisOfAccounting": "cash",
  };
  if (vatRegistered) entity["diya-gl:vatNumber"] = precisionEntity["diya-gl:vatNumber"];
  return entity;
}

// ============================================================================
// Precision Code ledgers, registers and agreements
// ============================================================================

// The Basic Sole Trader package has one cell a side for what was owed when
// the year opened -- the "Owed start year" figures at C3 and F3 on its
// Debtors & Creditors sheet -- and no room anywhere for the names behind
// them. Its book states the two totals on openingBalances, which is where
// both the writer and the export read them.
function bstOpeningBalances(openingDebtorEntries, openingCreditorEntries) {
  const total = (entries) => Math.round(entries.reduce((sum, entry) => sum + entry.amount, 0) * 100) / 100;
  return { tradeDebtors: total(openingDebtorEntries), tradeCreditors: total(openingCreditorEntries) };
}

function bstOpeningBalanceBlock(openingBalances) {
  return { opening_balance: { trade_debtors: openingBalances.tradeDebtors, trade_creditors: openingBalances.tradeCreditors } };
}

const openingDebtors = ledgerListing(book.debtors, "customer", "opening");
const publishedClosingDebtors = ledgerListing(book.debtors, "customer", "closing");
const openingCreditors = ledgerListing(book.creditors, "supplier", "opening");
const closingCreditors = ledgerListing(book.creditors, "supplier", "closing");

// What the bank journal leaves unsettled has to be the ledger the book
// publishes. Working it out from the invoices raised and the money banked
// keeps the two tied together, so master data that moves one without the
// other stops the extract.
const closingDebtors = buildClosingDebtors(allLines, openingDebtors);
const asDebtorKey = (debtor) => `${debtor.invoice} ${debtor.customer} ${debtor.amount}`;
const workedOut = closingDebtors.map(asDebtorKey).sort().join(", ");
const published = publishedClosingDebtors.map(asDebtorKey).sort().join(", ");
if (workedOut !== published) {
  throw new Error(`The bank journal leaves ${workedOut} owing, against a published closing debtor ledger of ${published}`);
}

// Sales and purchases in the VAT periods either side of the accounting year,
// derived from the master's own straddling lines (sales/purchases lines
// carrying diya-gl:vatPeriodEnd). The VAT workbook keeps a pair of entry
// sheets per straddling period and the figures reach the VAT return without
// ever touching the books, so these are the only transactions in the fixture
// that move a VAT box and leave the trial balance where it was.
const { periodCoveredStart, periodCoveredEnd } = book.documentInfo;
const straddlingSales = deriveStraddlingEntries(straddlingLines, "sales", "customer", periodCoveredStart, periodCoveredEnd);
const straddlingPurchases = deriveStraddlingEntries(straddlingLines, "purchases", "supplier", periodCoveredStart, periodCoveredEnd);

// A subset book keeps those same lines beside the accounting year's own, so
// a book read from lines carries the VAT return the scenario TOML above
// states. diyaGlToScenario splits them straight back out, exactly as this
// file does, and derives the same entries from them, so the year's figures
// never see them. A subset whose business is not registered for VAT files no
// return at all, so a line dated by a VAT period has nothing there to reach.
function withStraddling(lines, { vatRegistered }) {
  return vatRegistered ? [...lines, ...straddlingLines] : lines;
}

// The hire purchase agreements the master book declares, in the scenario's
// own field names. Each one finances one purchase; the HPfinance sheet works
// the monthly payment and the capital and interest split out for itself.
const hpAgreements = book.hpAgreements.map((agreement) => ({
  date: dateOnly(agreement.startDate),
  finance_company: agreement.financeCompany,
  reference: agreement.agreementID,
  amount_financed: agreement.amountFinanced,
  admin_charges: agreement.adminCharges,
  total_interest: agreement.totalInterest,
  months: agreement.termMonths,
  supplier: agreement.supplier,
}));

// The fixed assets the book holds at the opening balance sheet date, on the
// Schedule's own terms. tax_wdv is the written down value the capital
// allowances working brings forward, which is not the accounting
// depreciation and is the register's own figure.
const OPENING_ASSET_CATEGORIES = { motorVehicles: "motor", computerTechnology: "computer", landBuildings: "land" };

// An asset a purchase line names by diya-gl:assetID is bought in the year, so
// it reaches the Schedule through that line and is not held at the opening date.
const purchasedAssetIDs = new Set(precisionLines.map((line) => line["diya-gl:assetID"]).filter(Boolean));
// A van the master book states is a Basic Sole Trader fact: its Fixed Assets
// sheet has the Vans & Lorries rows. The Self Employed and Company Schedules
// take an in-year addition from its purchase line alone and keep no cell that
// says what the vehicle is, so those subsets hold neither the van nor the
// purchase line's reference to it.
const statedVanIDs = new Set(book.fixedAssets.filter((asset) => asset.van).map((asset) => asset.assetID));
const withoutStatedVans = (assets) => assets.filter((asset) => !statedVanIDs.has(asset.assetID));
const withoutStatedVanReferences = (lines) =>
  lines.map((line) => {
    if (!statedVanIDs.has(line["diya-gl:assetID"])) return line;
    const { "diya-gl:assetID": _vanID, ...rest } = line;
    return rest;
  });
const openingFixedAssets = book.fixedAssets
  .filter((asset) => !purchasedAssetIDs.has(asset.assetID))
  .map((asset) => {
    const opening = {
      category: OPENING_ASSET_CATEGORIES[asset.class],
      description: asset.description,
      cost: asset.cost,
      acc_dep: asset.accumulatedDepreciation,
    };
    if (asset.taxWrittenDownValue !== undefined) opening.tax_wdv = asset.taxWrittenDownValue;
    if (asset.capitalAllowancePool === "special") opening.pool = "special";
    if (asset.singleAssetPool) opening.single_asset_pool = true;
    if (asset.privateUseProportion > 0) opening.private_use = asset.privateUseProportion;
    return opening;
  });

// SE's Schedule has no land block (se.js EXISTING_ASSET_ROWS only carries
// motor and computer), the same restriction filterAdvanced already applies
// to the rest of the opening journal (only accounts 0030/0040 pass). Ltd's
// Schedule and OpenAccounts both take land, so the full set stands there.
// The self-employed subset also holds a car in the special rate pool, so
// SA103F box 51 and the Schedule's AC column carry a figure the main pool
// (the van, box 50) does not. A fact about the subset: the Company package
// keeps one pool and does not carry this asset.
const SE_SPECIAL_RATE_CAR = {
  assetID: "SE-FA-1",
  class: "motorVehicles",
  capitalAllowancePool: "special",
  description: "Estate car (CO2 over 50g/km, 1.5 years old)",
  cost: 16000,
  accumulatedDepreciation: 4000,
  taxWrittenDownValue: 9000,
};
// A third car with private use sits in a single asset pool (CAA 2001
// s.206): its main rate allowance prints in box 50 with the van's, reduced
// by the private use share, and the API files it apart as
// capitalAllowanceSingleAssetPool. Another fact about the subset the Company
// package does not carry.
const SE_SINGLE_ASSET_POOL_CAR = {
  assetID: "SE-FA-2",
  class: "motorVehicles",
  singleAssetPool: true,
  privateUseProportion: 0.3,
  description: "Hatchback (30% private use, 2 years old)",
  cost: 12500,
  accumulatedDepreciation: 5000,
  taxWrittenDownValue: 8000,
};
const seOpeningFixedAssets = [
  ...openingFixedAssets.filter((asset) => asset.category !== "land"),
  {
    category: OPENING_ASSET_CATEGORIES[SE_SPECIAL_RATE_CAR.class],
    description: SE_SPECIAL_RATE_CAR.description,
    cost: SE_SPECIAL_RATE_CAR.cost,
    acc_dep: SE_SPECIAL_RATE_CAR.accumulatedDepreciation,
    tax_wdv: SE_SPECIAL_RATE_CAR.taxWrittenDownValue,
    pool: "special",
  },
  {
    category: OPENING_ASSET_CATEGORIES[SE_SINGLE_ASSET_POOL_CAR.class],
    description: SE_SINGLE_ASSET_POOL_CAR.description,
    cost: SE_SINGLE_ASSET_POOL_CAR.cost,
    acc_dep: SE_SINGLE_ASSET_POOL_CAR.accumulatedDepreciation,
    tax_wdv: SE_SINGLE_ASSET_POOL_CAR.taxWrittenDownValue,
    single_asset_pool: true,
    private_use: SE_SINGLE_ASSET_POOL_CAR.privateUseProportion,
  },
];

// The charges registered over the company's assets, from the book's own
// register. Each one secures a creditor falling due after more than one year.
const chargesRegister = book.charges.map((charge) => ({
  date: dateOnly(charge.chargeDate),
  asset: charge.description,
  valuation: charge.valuation,
  holder: charge.holder,
  terms: charge.terms,
  board_meeting: dateOnly(charge.boardMeetingDate),
}));

// ============================================================================
// Extract BST (basic)
// ============================================================================

// The Basic Sole Trader subset has no bank lines to match a sale or purchase
// to, so it states how each was paid: by bank transfer, except those of the
// year's last month, which stay unpaid as the year-end debtors and creditors
// the Debtors & Creditors sheet lists.
function withBstPaymentMethods(lines, yearEnd) {
  const lastMonth = dateOnly(yearEnd).slice(0, 7);
  return lines.map((line) =>
    (line.sourceJournalID === "sales" || line.sourceJournalID === "purchases") && dateOnly(line.postingDate).slice(0, 7) !== lastMonth
      ? { ...line, paymentMethod: "bank-transfer" }
      : line,
  );
}

const bstLines = withBstPaymentMethods(filterBst(bstStaffWagesAsPurchases(drawnOnto("bst", book, allLines).lines)), periodCoveredEnd);
const bstGrouped = buildGrouped(bstLines, BST_PURCHASE_CODE_MAP, {
  carriesCisDeductions: false,
  carriesPaymentLabels: true,
  carriesSourceFields: true,
  carriesMileage: "claims",
});
const bstFigures = bstExpectedFigures(bstLines, book.stock);
const bstEntity = precisionSubsetEntity("BasicSoleTrader", { vatRegistered: false });

// Purchases coded f capitalise out of the profit and loss account. The Fixed
// Assets schedule is where they earn their capital allowance, so the same
// purchases are registered there. A schedule short of the journal strands the
// spend in neither statement.
const bstFixedAssetAdditions = fixedAssetAdditions(bstLines, BST_PURCHASE_CODE_MAP, "f", book.fixedAssets);
const bstOpeningLedger = bstOpeningBalances(openingDebtors, openingCreditors);

const bstToml = formatScenarioToml(
  {
    name: "Precision Code - basic sole trader",
    description: "BST-scoped extract from Precision Code Ltd master data. Sales + purchases, 14 BST expense codes, no VAT/bank/payroll.",
    product: "bst",
    tax_regime: "se",
    vat_registered: false,
    business: businessBlock(bstEntity),
  },
  bstGrouped,
  {
    ...bstFigures,
    ...bstOpeningBalanceBlock(bstOpeningLedger),
    // In-year additions go in the "Bought AFTER" block on the Fixed Assets
    // schedule. 100% Annual Investment Allowance applies, so the full cost is
    // claimed in the year.
    fixed_asset_additions: bstFixedAssetAdditions,
  },
);

const bstV2 = {
  stock: { openingValue: 10000, closingValue: 6000 },
  openingBalances: bstOpeningLedger,
  // The named ledgers the trade actually kept. The Basic Sole Trader sheets
  // have no counterparty column to hold them, so the round trip declares them
  // structurally absent rather than dropping them out of the book and leaving
  // the absence unmeasured.
  debtors: book.debtors,
  creditors: book.creditors,
  fixedAssets: bstFixedAssetAdditions.map((asset, index) => ({
    assetID: asset.assetID ?? `BST-FA-${index + 1}`,
    ...(asset.van ? { class: "motorVehicles", van: true } : {}),
    description: asset.description,
    cost: asset.cost,
    acquiredDate: asset.date,
  })),
};

writeFixture("bst-scenario-basic", bstToml);
const bstDiya = writeSubset(
  PRECISION_DIR,
  "bst",
  book,
  {
    entity: bstEntity,
    taxSections: ["incomeTax", "nationalInsurance", "capitalAllowances", "mileage"],
    accountFilter: bstAccountFilter,
    tables: bstV2,
  },
  withStraddling(bstLines, { vatRegistered: false }),
);

// ============================================================================
// Extract SE (advanced)
// ============================================================================

// A different percentage per category, so a disallowable formula wired to the
// wrong row fails. The scenario writes them to VitalTax and the book subset
// states them under tax.selfEmployment, from this one source, so the sheet and
// the JS engine cannot drift apart on what is disallowable.
const SE_ADVANCED_DISALLOWABLE = {
  costOfGoods: 0.02,
  paymentsToSubcontractors: 0.03,
  wagesAndStaffCosts: 0.04,
  carVanTravelExpenses: 0.25,
  premisesRunningCosts: 0.05,
  maintenanceCosts: 0.06,
  adminCosts: 0.07,
  advertisingCosts: 0.08,
  interestOnBankOtherLoans: 0.09,
  financeCharges: 0.1,
  irrecoverableDebts: 0.11,
  professionalFees: 0.12,
  otherExpenses: 0.13,
};

// The SA103F boxes the trader states by hand, each a different figure so a
// writer or a check wired to the wrong cell fails. Boxes 52 and 54 stay
// unstated: HMRC's schema dropped their fields from 2025-26 and the featured
// package files a later year.
const SE_ADVANCED_ANNUAL = {
  allowances: {
    zeroEmissionsCarAllowance: 2500,
  },
  adjustments: {
    goodsAndServicesOwnUse: 640,
    includedNonTaxableProfits: 350,
    accountingAdjustment: 90,
  },
};

// The basis period record (SA103F boxes 68, 69 and 73.3): the book's
// accounting date is 31 March, so box 68 stays nil on every package year
// (s.7C), and these figures only drive boxes 69 and 73.3. 2023-24 uses all
// 2,400 of the overlap profit; the transition balance of 6,000 splits by
// 1/(years left, this one included) plus the 1,000 election each year.
const SE_ADVANCED_BASIS_PERIOD = {
  overlapProfitBroughtForward: 2400,
  transitionProfitBroughtForward: 6000,
  transitionProfitAccelerationAmount: 1000,
};

// 2027-28 is the last transition year: the whole balance arises in it, so it
// carries no election. A package for a later tax year carries neither a
// balance nor an election. The overlap figure stays throughout.
const SE_ADVANCED_BASIS_PERIOD_CHANGES = [
  { firstTaxYearEnd: 2028, overlapProfitBroughtForward: 2400, transitionProfitBroughtForward: 6000, transitionProfitAccelerationAmount: 0 },
  { firstTaxYearEnd: 2029, overlapProfitBroughtForward: 2400 },
];

// Structures and Buildings Allowance claims (SA103F boxes 53 and 53.1): a
// standard-rate claim running the whole year (60,000 x 3% = 1,800, box 53
// exactly, whatever package year the fixture runs against) and a Freeport
// claim in its first year (20,000 x 10% pro-rated over the days from
// qualifying use to the year end, box 53.1). The book keeps the two arrays
// apart (allowances.structuredBuildingAllowance and
// .enhancedStructuredBuildingAllowance); diyaGlToScenario merges them into
// scenario.sba_claims with an enhanced flag, so the fixture keeps them
// apart the same way and merges them the same way for its own scenario TOML.
const SE_ADVANCED_SBA_STANDARD = [
  { qualifyingDate: "2023-10-01", qualifyingAmountExpenditure: 60000, building: { name: "Unit 4 Trafford Park", postcode: "M17 1AA" } },
];
const SE_ADVANCED_SBA_ENHANCED = [
  { qualifyingDate: "2025-10-01", qualifyingAmountExpenditure: 20000, building: { number: "7", postcode: "L24 9AA" } },
];
const SE_ADVANCED_SBA_CLAIMS = [
  ...SE_ADVANCED_SBA_STANDARD.map((claim) => ({ ...claim, enhanced: false })),
  ...SE_ADVANCED_SBA_ENHANCED.map((claim) => ({ ...claim, enhanced: true })),
];

// The book-shaped allowances table (taxOverrides.selfEmployment.allowances),
// the two SBA arrays kept apart the way the schema declares them.
const SE_ADVANCED_BOOK_ALLOWANCES = {
  ...SE_ADVANCED_ANNUAL.allowances,
  structuredBuildingAllowance: SE_ADVANCED_SBA_STANDARD,
  enhancedStructuredBuildingAllowance: SE_ADVANCED_SBA_ENHANCED,
};

// The special rate car's own opening balance lines, after the van's (TXN-0004
// and TXN-0005), so the subset's journal states the asset the register does.
const SE_SPECIAL_RATE_CAR_LINES = [
  {
    entryNumber: "TXN-0004S",
    lineNumber: 4,
    sourceJournalID: "journal",
    postingDate: "2025-04-01",
    accountMainID: accountOfLongCode("se", "motor-vehicles"),
    debitCreditCode: "D",
    amount: SE_SPECIAL_RATE_CAR.cost,
    documentType: "journal",
    documentReference: "OB-001",
    detailComment: "Opening balances",
    lineItemComment: "Estate car cost (special rate pool)",
    taxCode: "OS",
    taxRate: 0,
  },
  {
    entryNumber: "TXN-0005S",
    lineNumber: 5,
    sourceJournalID: "journal",
    postingDate: "2025-04-01",
    accountMainID: accountOfLongCode("se", "motor-vehicles"),
    debitCreditCode: "C",
    amount: SE_SPECIAL_RATE_CAR.accumulatedDepreciation,
    documentType: "journal",
    documentReference: "OB-001",
    detailComment: "Opening balances",
    lineItemComment: "Estate car accumulated depreciation",
    taxCode: "OS",
    taxRate: 0,
  },
];
// The single asset pool car's opening lines follow the estate car's.
const SE_SINGLE_ASSET_POOL_CAR_LINES = [
  {
    entryNumber: "TXN-0004P",
    lineNumber: 4,
    sourceJournalID: "journal",
    postingDate: "2025-04-01",
    accountMainID: accountOfLongCode("se", "motor-vehicles"),
    debitCreditCode: "D",
    amount: SE_SINGLE_ASSET_POOL_CAR.cost,
    documentType: "journal",
    documentReference: "OB-001",
    detailComment: "Opening balances",
    lineItemComment: "Hatchback cost (single asset pool, 30% private use)",
    taxCode: "OS",
    taxRate: 0,
  },
  {
    entryNumber: "TXN-0005P",
    lineNumber: 5,
    sourceJournalID: "journal",
    postingDate: "2025-04-01",
    accountMainID: accountOfLongCode("se", "motor-vehicles"),
    debitCreditCode: "C",
    amount: SE_SINGLE_ASSET_POOL_CAR.accumulatedDepreciation,
    documentType: "journal",
    documentReference: "OB-001",
    detailComment: "Opening balances",
    lineItemComment: "Hatchback accumulated depreciation",
    taxCode: "OS",
    taxRate: 0,
  },
];
const advLines = seDrawingsFromDividends(
  filterAdvanced(drawnOnto("se", book, datedInSeTaxYear(mapLtdBankCodesForSe(allLines, book), book)).lines),
).flatMap((line) => (line.entryNumber === "TXN-0005" ? [line, ...SE_SPECIAL_RATE_CAR_LINES, ...SE_SINGLE_ASSET_POOL_CAR_LINES] : [line]));
const advSalesLines = advLines.filter((l) => l.sourceJournalID === "sales");
const SE_TURNOVER_ACCOUNTS = new Set(
  ["sales-product-a", "sales-product-b", "sales-product-c", "other-income"].map((longCode) => accountOfLongCode("se", longCode)),
);
const advTurnoverLines = advSalesLines.filter((l) => SE_TURNOVER_ACCOUNTS.has(l.accountMainID));
const advTotalSales = computeSpreadsheetNetSales(advTurnoverLines);
const advGrouped = buildGrouped(advLines, SE_PURCHASE_CODE_MAP, {
  carriesSourceFields: true,
  carriesMileage: "claims",
  marksLineVat: true,
});
advGrouped.payroll = buildPayroll(advLines, { carriesSourceFields: true, employees: book.employees });
const advPurchLines = advLines.filter((l) => l.sourceJournalID === "purchases");
const advNetByCode = {};
advPurchLines.forEach((l) => {
  const c = SE_PURCHASE_CODE_MAP[l.accountMainID];
  if (c) advNetByCode[c] = (advNetByCode[c] || 0) + netOfLineVat(l, 0.2);
});
// A mileage-log line buys nothing: the Purchases sheet prices the year's
// business miles itself and files the claim under Motor Expenses with no VAT
// on it, so the motoring total leaves the line's own amount out and takes the
// claim instead. Trusting the amount the master states would tie the figure
// to whichever package that line was priced for.
const advBusinessMiles = totalBusinessMiles(advPurchLines);
const advCashMotor = advPurchLines
  .filter((l) => !(l.measurableUnitOfMeasure === "miles" && typeof l.measurableQuantity === "number"))
  .filter((l) => SE_PURCHASE_CODE_MAP[l.accountMainID] === "v")
  .reduce((sum, l) => sum + netOfLineVat(l, 0.2), 0);
const advToml = formatScenarioToml(
  {
    name: "Precision Code - advanced self employed",
    description: "SE-scoped extract from Precision Code Ltd master data. Sales + purchases + bank + payroll, with VAT.",
    product: "se",
    tax_regime: "se",
    vat_registered: true,
    business: {
      name: "Precision Code Trading",
      description: "IT consultancy and software development",
      address: "123 High Street",
      town: "Manchester",
      postcode: "M1 1AA",
      phone: "0161 555 0100",
      utr: "1234567890",
      vat_number: "123456789",
      nino: "AB123456C",
    },
    employees: book.employees || [],
  },
  advGrouped,
  {
    total_sales: advTotalSales,
    total_mileage: advBusinessMiles,
    total_motor_net: Math.round((advCashMotor + calculateMileageAllowance(advBusinessMiles, FIXTURE_CAR_MILEAGE_RATES)) * 100) / 100,
    total_legal_net: Math.round(advNetByCode.l || 0),
    total_bad_debts_net: writtenOffBadDebtsNet(advSalesLines, 0.2),
    disallowable: SE_ADVANCED_DISALLOWABLE,
    annual_allowances: SE_ADVANCED_ANNUAL.allowances,
    annual_adjustments: SE_ADVANCED_ANNUAL.adjustments,
    basis_period: SE_ADVANCED_BASIS_PERIOD,
    basis_period_changes: SE_ADVANCED_BASIS_PERIOD_CHANGES,
    sba_claims: SE_ADVANCED_SBA_CLAIMS,
    opening_stock: 10000,
    closing_stock: 6000,
    opening_fixed_assets: seOpeningFixedAssets,
    opening_debtors: openingDebtors,
    closing_debtors: closingDebtors,
    opening_creditors: openingCreditors,
    closing_creditors: closingCreditors,
    vat_straddling_sales: straddlingSales,
    vat_straddling_purchases: straddlingPurchases,
    hp_agreements: hpAgreements,
  },
);

const advV2 = {
  stock: { openingValue: 10000, closingValue: 6000 },
  debtors: book.debtors,
  creditors: book.creditors,
  // Same restriction as seOpeningFixedAssets above: SE's Schedule has no
  // land block, so a land & buildings asset the master book holds is a Ltd
  // fact, not one this subset can carry.
  fixedAssets: [
    ...withoutStatedVans(book.fixedAssets).filter((asset) => asset.class !== "landBuildings"),
    SE_SPECIAL_RATE_CAR,
    SE_SINGLE_ASSET_POOL_CAR,
  ],
  hpAgreements: book.hpAgreements,
};

writeFixture("se-scenario-advanced", advToml);
const advDiya = writeSubset(
  PRECISION_DIR,
  "advanced",
  book,
  {
    entity: precisionSubsetEntity("SelfEmployed", { vatRegistered: true }),
    taxSections: ["incomeTax", "nationalInsurance", "vat", "capitalAllowances", "mileage", "selfEmployment"],
    taxOverrides: {
      selfEmployment: {
        ...SE_ADVANCED_DISALLOWABLE,
        ...SE_ADVANCED_ANNUAL,
        allowances: SE_ADVANCED_BOOK_ALLOWANCES,
        basisPeriod: SE_ADVANCED_BASIS_PERIOD,
      },
    },
    accountFilter: seAccountFilter,
    employees: book.employees,
    tables: advV2,
  },
  withStraddling(withoutStatedVanReferences(advLines), { vatRegistered: true }),
);

// ============================================================================
// Extract Ltd (full)
// ============================================================================

const fullLines = filterFull(allLines);
const fullSalesLines = fullLines.filter((l) => l.sourceJournalID === "sales");
const LTD_TURNOVER_ACCOUNTS = new Set(
  ["sales-product-a", "sales-product-b", "sales-product-c", "other-income", "investment-grants-received"].map((longCode) =>
    accountOfLongCode("ltd", longCode),
  ),
);
const fullTurnoverLines = fullSalesLines.filter((l) => LTD_TURNOVER_ACCOUNTS.has(l.accountMainID));
const fullTotalSales = computeSpreadsheetNetSales(fullTurnoverLines);
const fullGrouped = buildGrouped(fullLines, LTD_PURCHASE_CODE_MAP, { carriesSourceFields: true, marksLineVat: true });
fullGrouped.payroll = buildPayroll(fullLines, { carriesSourceFields: true, employees: book.employees });
const fullPurchLines = fullLines.filter((l) => l.sourceJournalID === "purchases");
const fullNetByCode = {};
fullPurchLines.forEach((l) => {
  const c = LTD_PURCHASE_CODE_MAP[l.accountMainID];
  if (c) fullNetByCode[c] = (fullNetByCode[c] || 0) + netOfLineVat(l, 0.2);
});
// The share register and the board minute, both from the master book. The
// register is the directors who hold shares; the minute is the dividend they
// declared for the year. Each is tied back to the ledger it has to agree
// with, so master data that moves without the other moving stops the extract
// rather than publishing a book that does not add up.
const fullMembers = book.members.map((member) => ({
  name: member.name,
  shares: member.shares,
  nominal_value: memberNominalValue(member, book),
  acquired: dateOnly(member.acquiredDate),
}));
const fullNominalValue = registerNominalValue(fullMembers.map((member) => member.nominal_value));
const fullOpeningBalance = buildOpeningBalance(fullLines);
const fullSharesIssued = fullMembers.reduce((total, m) => total + m.shares, 0);
if (Math.round(fullSharesIssued * fullNominalValue * 100) / 100 !== fullOpeningBalance.share_capital) {
  throw new Error(
    `Register of members holds ${fullSharesIssued} shares at ${fullNominalValue} each, ` +
      `against share capital of ${fullOpeningBalance.share_capital} on the opening balance sheet`,
  );
}

const fullDividendsPaid = fullLines
  .filter((l) => l["diya-gl:bankCode"] === "DV")
  .reduce((total, l) => total + (l.debitCreditCode === "C" ? l.amount : -l.amount), 0);
if (masterDividend.amount !== fullDividendsPaid) {
  throw new Error(`The board minuted a dividend of ${masterDividend.amount}, against ${fullDividendsPaid} paid out of the bank`);
}

// Each hire purchase agreement pays for one purchase, at the purchase's cost
// net of VAT -- the VAT is the buyer's to settle, not the finance company's.
// The purchase reaches the books as an ordinary trade creditor and the
// year-end journal then moves the amount financed onto creditors falling due
// after more than one year. HPfinance!E2 totals the amounts financed and the
// trial balance reads it on both rows, so an agreement whose purchase is
// missing leaves the asset off the schedule and the reclassification with
// nothing to move.
const hpFinanced = hpAgreements.reduce((total, agreement) => total + agreement.amount_financed, 0);
const hpPurchasedNet = fullPurchLines
  .filter((l) => l[HP_AGREEMENT_FIELD])
  .reduce((total, l) => total + l.amount / (1 + (l.taxRate || 0)), 0);
if (hpFinanced !== hpPurchasedNet) {
  throw new Error(`Hire purchase agreements finance ${hpFinanced}, against ${hpPurchasedNet} of purchases net of VAT bought under them`);
}

// Precision Code holds shares in a supplier and takes a dividend from it.
// The distribution is exempt, so it is never taxed and reaches no journal,
// but it raises augmented profits, which is what the marginal relief limits
// are tested against. The year's chargeable profit sits inside the band, so
// the scenario charges relief scaled by taxable profits over augmented.
const PRECISION_FRANKED_INVESTMENT_INCOME = 20000;

const fullToml = formatScenarioToml(
  {
    name: "Precision Code Ltd - full",
    description: "Full Ltd-scoped extract from Precision Code Ltd master data. All journals, all accounts.",
    product: "ltd",
    tax_regime: "ltd",
    vat_registered: true,
    business: {
      name: "Precision Code Ltd",
      description: "IT consultancy and software development",
      company_number: "12345678",
      address: "123 High Street",
      town: "Manchester",
      postcode: "M1 1AA",
      phone: "0161 555 0100",
      utr: "1234567890",
      vat_number: "123456789",
      franked_investment_income: PRECISION_FRANKED_INVESTMENT_INCOME,
    },
    employees: book.employees || [],
    members: fullMembers,
  },
  fullGrouped,
  {
    total_sales: fullTotalSales,
    total_premises_net: Math.round(fullNetByCode.r || 0),
    total_legal_net: Math.round(fullNetByCode.l || 0),
    total_bad_debts_net: writtenOffBadDebtsNet(fullSalesLines, 0.2),
    opening_balance: fullOpeningBalance,
    opening_stock: 10000,
    closing_stock: 6000,
    // Three per cent of the consultancy's net sales is direct materials.
    // Without it the Stock sheet's bought and sold columns stay switched off
    // and the calculated stock never leaves the opening figure.
    stock_materials_percent: 0.03,
    charges: chargesRegister,
    dividend: {
      board_meeting: masterDividend.boardMeetingDate.toISOString().slice(0, 10),
      declared: masterDividend.amount,
    },
    opening_fixed_assets: openingFixedAssets,
    opening_debtors: openingDebtors,
    closing_debtors: closingDebtors,
    opening_creditors: openingCreditors,
    closing_creditors: closingCreditors,
    vat_straddling_sales: straddlingSales,
    vat_straddling_purchases: straddlingPurchases,
    hp_agreements: hpAgreements,
  },
);

const fullV2 = {
  openingBalances: toV2OpeningBalances(fullOpeningBalance),
  stock: { openingValue: 10000, closingValue: 6000, materialsPercent: 0.03 },
  debtors: book.debtors,
  creditors: book.creditors,
  fixedAssets: withoutStatedVans(book.fixedAssets),
  hpAgreements: book.hpAgreements,
  dividends: book.dividends,
  members: book.members,
  charges: book.charges,
};

writeFixture("ltd-scenario-full", fullToml);
const fullDiya = writeSubset(
  PRECISION_DIR,
  "full",
  book,
  {
    entity: precisionEntity,
    taxSections: ["corporationTax", "capitalAllowances", "vat", "nationalInsurance", "dividends", "mileage", "incomeTax"],
    taxOverrides: { corporationTax: { frankedInvestmentIncome: PRECISION_FRANKED_INVESTMENT_INCOME } },
    accountFilter: fullAccountFilter,
    directors: book.directors,
    employees: book.employees,
    tables: fullV2,
  },
  withStraddling(withoutStatedVanReferences(fullLines), { vatRegistered: true }),
);

// ============================================================================
// BrickWork Pro — a builder kept as a company, a self employed trader and a
// basic sole trader, each in two sizes: the trade the master books, and the
// registered twin trading half as much again
// ============================================================================

const { dir: BRICKWORK_DIR, book: brickBook, lines: brickMasterLines } = readMaster("brickwork-pro");

assertPurchaseCodesCoverChart(brickBook, LTD_PURCHASE_CODE_MAP, "LTD_PURCHASE_CODE_MAP");
assertPurchaseCodesCoverChart(drawnOnto("se", brickBook, []).book, SE_PURCHASE_CODE_MAP, "SE_PURCHASE_CODE_MAP");
assertPurchaseCodesCoverChart(drawnOnto("bst", brickBook, []).book, BST_PURCHASE_CODE_MAP, "BST_PURCHASE_CODE_MAP");

const brickEntity = brickBook.entityInformation;
const brickAddress = {
  organizationAddressLine: brickEntity.organizationAddressLine,
  organizationTown: brickEntity.organizationTown,
  organizationPostcode: brickEntity.organizationPostcode,
  organizationTelephone: brickEntity.organizationTelephone,
};

// The payslip identifiers the two employees carry. A diya-gl book's employee
// table has no field for a National Insurance number, so the Payslips
// workbook takes them from here.
const BRICKWORK_NI_NUMBERS = { EMP001: "AB123456C", EMP002: "CD654321A" };

function brickworkEmployees(employees) {
  return employees.map((employee) => ({ ...employee, niNumber: BRICKWORK_NI_NUMBERS[employee.employeeID] }));
}

// ---------------------------------------------------------------------------
// The registered twin
// ---------------------------------------------------------------------------

// The same firm trading half as much again, which is what puts it over the
// registration threshold, with VAT at 20% on top of every trade amount. The
// van is the same vehicle at the same net cost, so it carries the VAT and not
// the change in size. Money banked against a scaled invoice scales with it;
// wages, PAYE and corporation tax do not.
const TWIN_TRADE_SCALE = 1.5;
const TWIN_VAT_RATE = 0.2;
const TWIN_VAT_NUMBER = "376543219";
const TWIN_SCALED_OPENING_ACCOUNTS = new Set(["trade-debtors", "trade-creditors"].map((longCode) => accountOfLongCode("ltd", longCode)));
const TWIN_VAT_ACCOUNT = accountOfLongCode("ltd", "vat-liability");
const TWIN_RETAINED_EARNINGS_ACCOUNT = accountOfLongCode("ltd", "retained-earnings");

// What the twin owes HMRC at the year start, and the three quarterly
// settlements that fall inside the year. The fourth quarter is still owed at
// the year end, which is what leaves the VAT return with a closing balance to
// carry.
const TWIN_OPENING_VAT_DUE = { date: "2025-04-07", amount: 1000 };
const TWIN_VAT_SETTLEMENTS = [
  { date: "2025-08-07", amount: 1900 },
  { date: "2025-11-07", amount: 1900 },
  { date: "2026-02-07", amount: 1900 },
];

const round2 = (value) => Math.round(value * 100) / 100;

function twinBankLine(date, amount, comment, reference, entryNumber) {
  return {
    "sourceJournalID": "bank",
    "postingDate": date,
    "accountMainID": accountOfLongCode("ltd", "current-account"),
    amount,
    "detailComment": "HMRC",
    "lineItemComment": comment,
    "documentType": "bank-statement",
    "documentReference": reference,
    "taxCode": "OS",
    "taxRate": 0,
    "diya-gl:bankCode": "RV",
    "debitCreditCode": "C",
    "diya-gl:bankAccountID": accountOfLongCode("ltd", "current-account"),
    "entryNumber": entryNumber,
  };
}

// What a month's invoices come to on one journal. A supplier payment settles
// the purchases month less the tax withheld from the sub-contractors among
// them, and a customer receipt settles the sales month less the tax a
// contractor customer withheld from this business.
function invoicedByMonth(lines, journal) {
  const invoiced = {};
  for (const line of lines) {
    if (line.sourceJournalID !== journal) continue;
    const month = line.postingDate.slice(0, 7);
    invoiced[month] = round2((invoiced[month] || 0) + line.amount);
  }
  return invoiced;
}

// The month's tax under the Construction Industry Scheme on one journal. On
// purchases that is what the company withheld from its own sub-contractors
// and owes over to HMRC; on sales it is the other side of the scheme, the tax
// a contractor customer withheld from this business, which is never part of
// what the business remits.
function cisByMonth(lines, journal) {
  const deducted = {};
  for (const line of lines) {
    if (line.sourceJournalID !== journal) continue;
    if (!line[CIS_DEDUCTION_FIELD]) continue;
    const month = line.postingDate.slice(0, 7);
    deducted[month] = round2((deducted[month] || 0) + line[CIS_DEDUCTION_FIELD]);
  }
  return deducted;
}

function monthsBefore(month, count) {
  const [year, index] = month.split("-").map(Number);
  const shifted = index - count;
  return `${year + Math.floor((shifted - 1) / 12)}-${String(((((shifted - 1) % 12) + 12) % 12) + 1).padStart(2, "0")}`;
}

function registeredTwin(lines, book) {
  const twinTrade = lines.map((line) => {
    if (line.sourceJournalID !== "sales" && line.sourceJournalID !== "purchases") return line;
    // A capital purchase buys the same asset either way, so only the VAT is
    // added to it. The tax withheld from a sub-contractor is worked out on
    // the amount net of VAT, so it follows the trade and not the invoice.
    const scale = line["diya-gl:assetID"] ? 1 : TWIN_TRADE_SCALE;
    const traded = { ...line, amount: round2(line.amount * scale * (1 + TWIN_VAT_RATE)), taxCode: "S", taxRate: TWIN_VAT_RATE };
    if (line[CIS_DEDUCTION_FIELD]) traded[CIS_DEDUCTION_FIELD] = round2(line[CIS_DEDUCTION_FIELD] * TWIN_TRADE_SCALE);
    return traded;
  });

  const invoiced = invoicedByMonth(twinTrade, "purchases");
  const withheld = cisByMonth(twinTrade, "purchases");
  const sold = invoicedByMonth(twinTrade, "sales");
  const suffered = cisByMonth(twinTrade, "sales");
  const openingMonth = dateOnly(book.documentInfo.periodCoveredStart).slice(0, 7);

  const scaled = twinTrade.map((line) => {
    if (line.sourceJournalID === "bank" && line["diya-gl:bankCode"] === "DR") {
      // The receipt in the year's first month settles the debtors brought
      // forward, which scale with the ledger. Every later one settles the
      // month before it, net of the tax a contractor customer withheld from
      // those invoices -- worked out on the amount before VAT, so it does not
      // scale with the invoice the way the trade does.
      const month = line.postingDate.slice(0, 7);
      if (month === openingMonth) return { ...line, amount: round2(line.amount * TWIN_TRADE_SCALE * (1 + TWIN_VAT_RATE)) };
      const settles = monthsBefore(month, 1);
      return { ...line, amount: round2((sold[settles] || 0) - (suffered[settles] || 0)) };
    }
    if (line.sourceJournalID === "bank" && line["diya-gl:bankCode"] === "CR") {
      // The payment in the year's first month settles the creditors brought
      // forward, which scale with the ledger. Every later one settles the
      // month before it, net of the tax withheld from the sub-contractors
      // among those invoices.
      const month = line.postingDate.slice(0, 7);
      if (month === openingMonth) return { ...line, amount: round2(line.amount * TWIN_TRADE_SCALE * (1 + TWIN_VAT_RATE)) };
      const settles = monthsBefore(month, 1);
      return { ...line, amount: round2((invoiced[settles] || 0) - (withheld[settles] || 0)) };
    }
    if (line.sourceJournalID === "bank" && line["diya-gl:bankCode"] === "RC") {
      return { ...line, amount: withheld[monthsBefore(line.postingDate.slice(0, 7), 2)] || 0 };
    }
    if (line.sourceJournalID === "journal" && TWIN_SCALED_OPENING_ACCOUNTS.has(line.accountMainID)) {
      return { ...line, amount: round2(line.amount * TWIN_TRADE_SCALE * (1 + TWIN_VAT_RATE)) };
    }
    return line;
  });

  // vatBroughtForward and the four settlement bank lines below are new lines
  // the twin invents, not lines the master already numbers -- each needs a
  // number of its own, one past the highest the master hands out, or an
  // edit naming one of them can never tell it apart from openingJournal[0]
  // (vatBroughtForward otherwise inherits its entryNumber by spreading it)
  // or from any other unnumbered bank line.
  const twinEntryNumbers = nextEntryNumbers(lines, 1 + 1 + TWIN_VAT_SETTLEMENTS.length);

  const openingJournal = scaled.filter((line) => line.sourceJournalID === "journal");
  const vatBroughtForward = {
    ...openingJournal[0],
    accountMainID: TWIN_VAT_ACCOUNT,
    amount: TWIN_OPENING_VAT_DUE.amount,
    lineItemComment: "VAT outstanding at the year start",
    debitCreditCode: "C",
    lineNumber: openingJournal.length + 1,
    entryNumber: twinEntryNumbers[0],
  };
  const withVatDue = [...openingJournal, vatBroughtForward];
  const sideTotal = (side) =>
    withVatDue
      .filter((line) => line.debitCreditCode === side && line.accountMainID !== TWIN_RETAINED_EARNINGS_ACCOUNT)
      .reduce((total, line) => total + line.amount, 0);
  const retainedEarnings = round2(sideTotal("D") - sideTotal("C"));

  const twinLines = scaled.map((line) => {
    if (line.sourceJournalID === "journal" && line.accountMainID === TWIN_RETAINED_EARNINGS_ACCOUNT) {
      return { ...line, amount: retainedEarnings };
    }
    return line;
  });

  const settlements = [TWIN_OPENING_VAT_DUE, ...TWIN_VAT_SETTLEMENTS].map((settlement, index) =>
    twinBankLine(
      settlement.date,
      settlement.amount,
      index === 0 ? "VAT outstanding at the year start" : "Quarterly VAT payment",
      `BNK-RV-${String(index + 1).padStart(3, "0")}`,
      twinEntryNumbers[index + 1],
    ),
  );

  return [...twinLines, vatBroughtForward, ...settlements].sort((a, b) =>
    a.postingDate < b.postingDate ? -1 : a.postingDate > b.postingDate ? 1 : 0,
  );
}

// ---------------------------------------------------------------------------
// The sole trader adaptation
// ---------------------------------------------------------------------------

// A sole trader is not his own employee and pays no corporation tax, so the
// director's payslip becomes monthly drawings and the corporation tax
// payment leaves the bank statement. The Self Employed package analyses every
// HMRC payment under one code, so the company's VAT and Construction Industry
// Scheme payments join its PAYE payments there.
const SOLE_TRADER_OPENING_BANK = 15000;
const SOLE_TRADER_MONTHLY_DRAWINGS = 1200;
const SOLE_TRADER_DRAWINGS_DAY = 25;
const SOLE_TRADER_NINO = "EF112233B";

// The next entry numbers in the master's own scheme, one past the highest it
// hands out. A line the adaptation invents still has to be addressable: an
// edit and a fix-it helper both name the line they change by its entry
// number, so a line without one can never be changed or removed.
function nextEntryNumbers(lines, count) {
  let highest = 0;
  for (const line of lines) {
    const digits = String(line.entryNumber || "").match(/^TXN-(\d+)$/);
    if (digits) highest = Math.max(highest, Number(digits[1]));
  }
  return Array.from({ length: count }, (unused, index) => `TXN-${String(highest + 1 + index).padStart(4, "0")}`);
}

function soleTraderAdaptation(lines, book) {
  const staffOnly = withoutDirectorPayroll(lines, book);
  const periodStart = dateOnly(book.documentInfo.periodCoveredStart);
  const netWagesByMonth = {};
  for (const line of staffOnly.filter((l) => l.sourceJournalID === "payroll")) {
    const month = line.postingDate.slice(0, 7);
    netWagesByMonth[month] = round2((netWagesByMonth[month] || 0) + line["diya-gl:netPay"]);
  }

  const adapted = [];
  for (const line of staffOnly) {
    if (line.sourceJournalID === "journal") continue;
    if (line.sourceJournalID !== "bank") {
      adapted.push(line);
      continue;
    }
    const code = line["diya-gl:bankCode"];
    if (code === "RT") continue;
    if (isLtdOpeningBankLine(line, periodStart)) {
      adapted.push({ ...line, amount: SOLE_TRADER_OPENING_BANK, lineItemComment: "Bank account opening balance" });
      continue;
    }
    if (LTD_BANK_TRANSFER_CODES.has(code)) {
      adapted.push(mapLtdBankCodeForSe(line, periodStart));
      continue;
    }
    if (code === "RV" || code === "RC") {
      adapted.push({ ...line, "diya-gl:bankCode": "RP" });
      continue;
    }
    if (code === "W") {
      adapted.push({ ...line, amount: netWagesByMonth[line.postingDate.slice(0, 7)] });
      continue;
    }
    adapted.push(line);
  }

  const drawingsMonths = Object.keys(netWagesByMonth).sort();
  const drawingsEntryNumbers = nextEntryNumbers(adapted, drawingsMonths.length);
  const drawings = drawingsMonths.map((month, index) => ({
    "entryNumber": drawingsEntryNumbers[index],
    "sourceJournalID": "bank",
    "postingDate": `${month}-${SOLE_TRADER_DRAWINGS_DAY}`,
    "accountMainID": accountOfLongCode("se", "current-account"),
    "amount": SOLE_TRADER_MONTHLY_DRAWINGS,
    "detailComment": "Proprietor",
    "lineItemComment": "Drawings",
    "documentType": "bank-statement",
    "documentReference": `BNK-DL-${String(index + 1).padStart(3, "0")}`,
    "taxCode": "OS",
    "taxRate": 0,
    "diya-gl:bankCode": "DL",
    "debitCreditCode": "C",
    "diya-gl:bankAccountID": accountOfLongCode("se", "current-account"),
  }));

  return [...adapted, ...drawings].sort((a, b) => (a.postingDate < b.postingDate ? -1 : a.postingDate > b.postingDate ? 1 : 0));
}

// ---------------------------------------------------------------------------
// The five fixtures
// ---------------------------------------------------------------------------

const BRICKWORK_TWIN_NOTE =
  "The trade scales 1.5 times against the non-VAT twin of this scenario, but both buy the same van at the same £12,000 net cost, " +
  "so the £14,400 here is that same asset with VAT on it and net purchases across the pair do not scale by 1.5.";
const BRICKWORK_PLAIN_NOTE =
  "The VAT twin of this scenario scales the trade 1.5 times but buys the same van at the same £12,000 net cost, " +
  "so net purchases across the pair do not scale by 1.5.";
const BRICKWORK_ALLOWANCE_NOTE = "The Employment Allowance covers the employer's National Insurance, so that line is nil.";

function brickworkLedgers(vatRegistered) {
  const scale = vatRegistered ? TWIN_TRADE_SCALE * (1 + TWIN_VAT_RATE) : 1;
  const scaled = (entries, nameField, timing) =>
    ledgerListing(entries, nameField, timing).map((entry) => ({ ...entry, amount: round2(entry.amount * scale) }));
  return {
    opening_debtors: scaled(brickBook.debtors, "customer", "opening"),
    closing_debtors: scaled(brickBook.debtors, "customer", "closing"),
    opening_creditors: scaled(brickBook.creditors, "supplier", "opening"),
    closing_creditors: scaled(brickBook.creditors, "supplier", "closing"),
  };
}

function brickworkLedgerTables(vatRegistered) {
  const scale = vatRegistered ? TWIN_TRADE_SCALE * (1 + TWIN_VAT_RATE) : 1;
  const scaled = (entries) => entries.map((entry) => ({ ...entry, amount: round2(entry.amount * scale) }));
  return { debtors: scaled(brickBook.debtors), creditors: scaled(brickBook.creditors) };
}

function brickworkEntity(product, { vatRegistered, soleTrader }) {
  const entity = {
    "organizationIdentifier": soleTrader ? "BrickWork Pro Trading" : brickEntity.organizationIdentifier,
    "organizationDescription": brickEntity.organizationDescription,
    ...brickAddress,
    "taxRegistrationNumber": brickEntity.taxRegistrationNumber,
    "taxAuthorityIdentifier": "HMRC",
    "diya-gl:product": product,
    "diya-gl:vatRegistered": vatRegistered,
    "diya-gl:basisOfAccounting": soleTrader ? "cash" : "accrual",
  };
  if (soleTrader) entity["diya-gl:nino"] = SOLE_TRADER_NINO;
  else entity["diya-gl:companyNumber"] = brickEntity["diya-gl:companyNumber"];
  if (vatRegistered) entity["diya-gl:vatNumber"] = TWIN_VAT_NUMBER;
  entity["diya-gl:cisRegistered"] = brickEntity["diya-gl:cisRegistered"];
  return entity;
}

// --- Basic Sole Trader, the trade the master books ---------------------------

const brickBstLines = filterBst(
  bstStaffWagesAsPurchases(drawnOnto("bst", brickBook, withoutDirectorPayroll(brickMasterLines, brickBook)).lines),
);
const brickBstFigures = bstExpectedFigures(brickBstLines, brickBook.stock);
const brickBstAdditions = fixedAssetAdditions(brickBstLines, BST_PURCHASE_CODE_MAP, "f");
const brickBstEntity = brickworkEntity("BasicSoleTrader", { vatRegistered: false, soleTrader: true });
const brickBstLedgers = brickworkLedgers(false);
const brickBstOpeningLedger = bstOpeningBalances(brickBstLedgers.opening_debtors, brickBstLedgers.opening_creditors);

const brickBstToml = formatScenarioToml(
  {
    name: "BrickWork Pro BST",
    description:
      "Construction sole trader under the VAT registration threshold, on the Basic Sole Trader package. Sub-contract labour is bought in as a direct cost, the labourer's wage is an employee cost, and there is no bank journal. " +
      BRICKWORK_PLAIN_NOTE,
    product: "bst",
    tax_regime: "se",
    vat_registered: false,
    business: businessBlock(brickBstEntity),
  },
  buildGrouped(brickBstLines, BST_PURCHASE_CODE_MAP, {
    carriesCisDeductions: false,
    carriesPaymentLabels: true,
    carriesSourceFields: true,
    carriesMileage: "claims",
  }),
  {
    ...brickBstFigures,
    ...bstOpeningBalanceBlock(brickBstOpeningLedger),
    fixed_asset_additions: brickBstAdditions,
  },
);

writeFixture("bst-brickwork-pro-nonvat", brickBstToml);
const brickBstDiya = writeSubset(
  BRICKWORK_DIR,
  "bst-nonvat",
  brickBook,
  {
    entity: brickBstEntity,
    taxSections: ["incomeTax", "nationalInsurance", "capitalAllowances", "mileage"],
    accountFilter: bstAccountFilter,
    tables: {
      stock: brickBook.stock,
      openingBalances: brickBstOpeningLedger,
      ...brickworkLedgerTables(false),
      fixedAssets: brickBook.fixedAssets,
    },
  },
  brickBstLines,
);

// --- Self Employed, both sizes ----------------------------------------------

function writeBrickworkSe(vatRegistered) {
  const masterLines = vatRegistered ? registeredTwin(brickMasterLines, brickBook) : brickMasterLines;
  const lines = filterAdvanced(drawnOnto("se", brickBook, soleTraderAdaptation(masterLines, brickBook)).lines);
  const salesLines = lines.filter((line) => line.sourceJournalID === "sales");
  const byCode = totalsByCode(lines, SE_PURCHASE_CODE_MAP);
  const vatDivisor = 1 + (vatRegistered ? TWIN_VAT_RATE : 0);
  const grouped = buildGrouped(lines, SE_PURCHASE_CODE_MAP, {
    carriesSourceFields: true,
    carriesMileage: "claims",
    marksLineVat: true,
    vatRegistered,
  });
  grouped.payroll = buildPayroll(lines, { carriesSourceFields: true, employees: brickBook.employees });
  const entity = brickworkEntity("SelfEmployed", { vatRegistered, soleTrader: true });
  const employees = brickworkEmployees(brickBook.employees.filter((employee) => !employee.isDirector));

  const expected = {
    total_sales: computeNetSales(salesLines),
    ...brickworkLedgers(vatRegistered),
    opening_stock: brickBook.stock.openingValue,
    closing_stock: brickBook.stock.closingValue,
    // A real sole trader with a van has a private-use motor percentage and
    // nothing else disallowable.
    disallowable: { carVanTravelExpenses: vatRegistered ? 0.15 : 0.2 },
  };
  if (byCode.v) expected.total_motor_net = Math.round(byCode.v / vatDivisor);
  if (byCode.l) expected.total_legal_net = Math.round(byCode.l / vatDivisor);

  const toml = formatScenarioToml(
    {
      name: `BrickWork Pro SE ${vatRegistered ? "VAT" : "non-VAT"}`,
      description:
        "Construction sole trader, CIS sub-contractors, one labourer on the payroll. " +
        (vatRegistered
          ? `Turnover is over the VAT registration threshold, which is why the business is registered. Journal amounts include VAT at 20%. ${BRICKWORK_TWIN_NOTE}`
          : `Turnover is under the VAT registration threshold. Journal amounts carry no VAT. ${BRICKWORK_PLAIN_NOTE}`) +
        ` ${BRICKWORK_ALLOWANCE_NOTE}`,
      product: "se",
      tax_regime: "se",
      vat_registered: vatRegistered,
      business: businessBlock(entity, { vat_number: entity["diya-gl:vatNumber"], nino: SOLE_TRADER_NINO }),
      employees,
    },
    grouped,
    expected,
  );

  writeFixture(`se-brickwork-pro-${vatRegistered ? "vat" : "nonvat"}`, toml);
  return writeSubset(
    BRICKWORK_DIR,
    `se-${vatRegistered ? "vat" : "nonvat"}`,
    brickBook,
    {
      entity,
      taxSections: ["incomeTax", "nationalInsurance", "vat", "capitalAllowances", "mileage"],
      accountFilter: seAccountFilter,
      employees,
      tables: {
        stock: brickBook.stock,
        ...brickworkLedgerTables(vatRegistered),
        fixedAssets: brickBook.fixedAssets,
      },
    },
    lines,
  );
}

const brickSeNonVatDiya = writeBrickworkSe(false);
const brickSeVatDiya = writeBrickworkSe(true);

// --- Company, both sizes ----------------------------------------------------

// The non-VAT company sweeps more than the current account holds into the
// savings account on the year's last day, and only the current account's
// statement is entered. The current account closes overdrawn, and the
// savings account's missing leg leaves the swept amount on the trial
// balance's intra transfers row. The published balance sheet has to carry
// the overdraft among the creditors and the swept money in cash at bank.
const BRICKWORK_LTD_SWEEP = { date: "2026-03-31", amount: 15000, code: "BS", account: accountOfLongCode("ltd", "current-account") };
const BRICKWORK_LTD_SWEEP_NOTE =
  "On the year's last day the company sweeps £15,000 from the current account to the savings account, more than the current account holds, " +
  "and the savings account's side of the transfer is not entered, so the current account closes overdrawn.";

function withYearEndSweep(lines) {
  const [entryNumber] = nextEntryNumbers(lines, 1);
  const sweep = {
    entryNumber,
    "sourceJournalID": "bank",
    "postingDate": BRICKWORK_LTD_SWEEP.date,
    "accountMainID": BRICKWORK_LTD_SWEEP.account,
    "debitCreditCode": "C",
    "amount": BRICKWORK_LTD_SWEEP.amount,
    "documentType": "bank-statement",
    "documentReference": "BNK-BS-001",
    "detailComment": "Savings account",
    "lineItemComment": "Year-end sweep to the savings account",
    "taxCode": "OS",
    "taxRate": 0,
    "diya-gl:bankCode": BRICKWORK_LTD_SWEEP.code,
    "diya-gl:bankAccountID": BRICKWORK_LTD_SWEEP.account,
  };
  return [...lines, sweep];
}

// The VAT twin carries two associated companies and the non-VAT twin none,
// so the pair proves both the marginal relief divisor and its absence. The
// subset book and the scenario fixture take the count from the same constant,
// so the book path and the fixture path charge the same tax.
function writeBrickworkLtd(vatRegistered) {
  const associatedCompanies = vatRegistered ? 2 : 0;
  const lines = filterFull(vatRegistered ? registeredTwin(brickMasterLines, brickBook) : withYearEndSweep(brickMasterLines));
  const salesLines = lines.filter((line) => line.sourceJournalID === "sales");
  const purchaseLines = lines.filter((line) => line.sourceJournalID === "purchases");
  const byCode = totalsByCode(lines, LTD_PURCHASE_CODE_MAP);
  const vatRate = vatRegistered ? TWIN_VAT_RATE : 0;
  const vatDivisor = 1 + vatRate;
  const grouped = buildGrouped(lines, LTD_PURCHASE_CODE_MAP, { carriesSourceFields: true, marksLineVat: true, vatRegistered });
  grouped.payroll = buildPayroll(lines, { carriesSourceFields: true, employees: brickBook.employees });
  const openingBalance = buildOpeningBalance(lines);
  const entity = brickworkEntity("Company", { vatRegistered, soleTrader: false });
  const employees = brickworkEmployees(brickBook.employees);
  const members = brickBook.members.map((member) => ({
    name: member.name,
    shares: member.shares,
    nominal_value: memberNominalValue(member, brickBook),
    acquired: dateOnly(member.acquiredDate),
  }));

  const sharesIssued = members.reduce((total, member) => total + member.shares, 0);
  const brickNominalValue = registerNominalValue(members.map((member) => member.nominal_value));
  if (Math.round(sharesIssued * brickNominalValue * 100) / 100 !== openingBalance.share_capital) {
    throw new Error(
      `Register of members holds ${sharesIssued} shares at ${brickNominalValue} each, against share capital of ${openingBalance.share_capital} on the opening balance sheet`,
    );
  }

  const expected = {
    total_sales: computeNetSales(salesLines),
    opening_balance: openingBalance,
    ...brickworkLedgers(vatRegistered),
    opening_stock: brickBook.stock.openingValue,
    closing_stock: brickBook.stock.closingValue,
    // Nothing in this book's VAT periods falls outside the accounting year,
    // so the return's boxes are the year's own journals and nothing else.
    vat_output_total: Math.round(salesLines.reduce((total, line) => total + VAT_ON(line.amount, line.taxRate || 0), 0)),
    vat_input_total: Math.round(purchaseLines.reduce((total, line) => total + VAT_ON(line.amount, line.taxRate || 0), 0)),
  };
  if (byCode.r) expected.total_premises_net = Math.round(byCode.r / vatDivisor);
  if (byCode.l) expected.total_legal_net = Math.round(byCode.l / vatDivisor);

  const toml = formatScenarioToml(
    {
      name: `BrickWork Pro Ltd ${vatRegistered ? "VAT" : "non-VAT"}`,
      description:
        "Construction company, CIS sub-contractors, a director and one labourer on the payroll. " +
        (vatRegistered
          ? `Turnover is over the VAT registration threshold, which is why the business is registered. Journal amounts include VAT at 20%. ${BRICKWORK_TWIN_NOTE}`
          : `Turnover is under the VAT registration threshold. Journal amounts carry no VAT. ${BRICKWORK_PLAIN_NOTE} ${BRICKWORK_LTD_SWEEP_NOTE}`) +
        ` ${BRICKWORK_ALLOWANCE_NOTE}`,
      product: "ltd",
      tax_regime: "ltd",
      vat_registered: vatRegistered,
      business: businessBlock(entity, {
        company_number: entity["diya-gl:companyNumber"],
        vat_number: entity["diya-gl:vatNumber"],
        associated_companies: associatedCompanies,
      }),
      employees,
      members,
    },
    grouped,
    expected,
  );

  writeFixture(`ltd-brickwork-pro-${vatRegistered ? "vat" : "nonvat"}`, toml);
  return writeSubset(
    BRICKWORK_DIR,
    `ltd-${vatRegistered ? "vat" : "nonvat"}`,
    brickBook,
    {
      entity,
      taxSections: ["corporationTax", "capitalAllowances", "vat", "nationalInsurance", "mileage", "incomeTax"],
      taxOverrides: { corporationTax: { associatedCompanies } },
      accountFilter: fullAccountFilter,
      directors: brickBook.directors,
      employees,
      tables: {
        openingBalances: toV2OpeningBalances(openingBalance),
        stock: brickBook.stock,
        ...brickworkLedgerTables(vatRegistered),
        fixedAssets: brickBook.fixedAssets,
        members: brickBook.members,
      },
    },
    lines,
  );
}

const brickLtdNonVatDiya = writeBrickworkLtd(false);
const brickLtdVatDiya = writeBrickworkLtd(true);

// ============================================================================
// The Taxi Driver books — SP Sixty Driving, Kestrel Executive Cars and the
// basic owner-driver
// ============================================================================

const TAXI_TAX_SECTIONS = ["incomeTax", "nationalInsurance", "capitalAllowances", "mileage"];

// A taxi book is all takings and running costs, so the whole master reaches
// the fixture. The Sales sheet takes the day's gross takings against a
// pre-filled date, and a purchase coded to the capital column is registered
// on the Fixed Assets schedule as well, which is where it earns its
// allowance.
function writeTaxiScenario(master, { fixtureName, subsetName, name, description }) {
  const { dir, book, lines } = master;
  assertPurchaseCodesCoverChart(book, TAXI_PURCHASE_CODE_MAP, "TAXI_PURCHASE_CODE_MAP");

  const grouped = takingsOnlySales(
    buildGrouped(lines, TAXI_PURCHASE_CODE_MAP, { carriesCisDeductions: false, carriesSourceFields: true, carriesMileage: "all" }),
  );
  const additions = fixedAssetAdditions(lines, TAXI_PURCHASE_CODE_MAP, "f");
  const entity = book.entityInformation;

  const toml = formatScenarioToml(
    {
      name,
      description,
      product: "taxi",
      tax_regime: "se",
      vat_registered: entity["diya-gl:vatRegistered"],
      business: businessBlock(entity),
    },
    grouped,
    {
      ...taxiExpectedFigures(lines, book.documentInfo.periodCoveredStart),
      fixed_asset_additions: additions,
    },
  );

  writeFixture(fixtureName, toml);
  return writeSubset(
    dir,
    subsetName,
    book,
    { entity, taxSections: TAXI_TAX_SECTIONS, accountFilter: fullAccountFilter, tables: { fixedAssets: book.fixedAssets } },
    lines,
  );
}

const spSixty = readMaster("sp-sixty-driving");
const kestrel = readMaster("kestrel-executive-cars");
const basicTaxi = readMaster("basic-taxi-driver");
const autumnStart = readMaster("autumn-start-cabs");

const spSixtyTaxiDiya = writeTaxiScenario(spSixty, {
  fixtureName: "taxi-scenario-sp-sixty",
  subsetName: "taxi",
  name: "SP Sixty Driving",
  description: "Private hire driver with varying daily fares, fuel, insurance, repairs, admin, licence, accountant, dashcam, and signage",
});

const kestrelDiya = writeTaxiScenario(kestrel, {
  fixtureName: "taxi-scenario-kestrel",
  subsetName: "taxi",
  name: "Kestrel Executive Cars",
  description:
    "Executive chauffeur operator banking weekly settlements, with employed drivers, a leased yard and a profit into the additional rate band",
});

const basicTaxiDiya = writeTaxiScenario(basicTaxi, {
  fixtureName: "taxi-scenario-basic",
  subsetName: "taxi",
  name: "Basic taxi driver",
  description:
    "Owner-driver taxi with steady daily fares, fuel, road tax and insurance, and a vehicle purchase. Owns the vehicle, so no car hire or rental.",
});

const autumnStartDiya = writeTaxiScenario(autumnStart, {
  fixtureName: "taxi-scenario-autumn-start",
  subsetName: "taxi",
  name: "Autumn Start Cabs",
  description: "Owner-driver who started trading in October, so the year's takings and costs sit in the last six month tabs",
});

// ---------------------------------------------------------------------------
// SP Sixty Driving on the Basic Sole Trader package
// ---------------------------------------------------------------------------

// The Basic Sole Trader sales sheet keeps one row a line, which a year of
// daily fares does not fit, so the takings reach it as the monthly banking
// the driver actually pays in. The purchase columns are the sole trader's
// fourteen, not the taxi trade's, so the same accounts read under a chart of
// their own.
const spSixtyBstEntity = { ...spSixty.book.entityInformation, "diya-gl:product": "BasicSoleTrader" };
const spSixtyBstCodeMap = bstPurchaseCodeMapOf({ ...spSixty.book, entityInformation: spSixtyBstEntity });
assertPurchaseCodesCoverChart(spSixty.book, spSixtyBstCodeMap, "bstPurchaseCodeMapOf");

const spSixtyBstGrouped = buildGrouped(spSixty.lines, spSixtyBstCodeMap, {
  carriesCisDeductions: false,
  carriesPaymentLabels: true,
  carriesSourceFields: true,
  carriesMileage: "claims",
});
const spSixtySalesLines = spSixty.lines.filter((line) => line.sourceJournalID === "sales");
spSixtyBstGrouped.sales = {};
for (const banking of monthlySalesTotals(spSixtySalesLines)) {
  const month = getMonthKey(banking.date);
  spSixtyBstGrouped.sales[month] = [
    { date: banking.date, customer: spSixtySalesLines[0].detailComment, payment: "Bank", amount: banking.amount },
  ];
}

const spSixtyBstAdditions = fixedAssetAdditions(spSixty.lines, spSixtyBstCodeMap, "f");

const spSixtyBstToml = formatScenarioToml(
  {
    name: "SP Sixty Driving BST",
    description: "Private hire driver adapted for BST package. Motoring as actual costs, bar the March month claimed on mileage.",
    product: "bst",
    tax_regime: "se",
    vat_registered: false,
    business: businessBlock(spSixtyBstEntity),
  },
  spSixtyBstGrouped,
  {
    ...bstExpectedFigures(spSixty.lines, spSixty.book.stock, spSixtyBstCodeMap),
    fixed_asset_additions: spSixtyBstAdditions,
  },
);

writeFixture("bst-sp-sixty", spSixtyBstToml);
const spSixtyBstDiya = writeSubset(
  spSixty.dir,
  "bst",
  spSixty.book,
  {
    entity: spSixtyBstEntity,
    taxSections: TAXI_TAX_SECTIONS,
    accountFilter: fullAccountFilter,
    tables: { fixedAssets: spSixty.book.fixedAssets },
  },
  spSixty.lines,
);

// ============================================================================
// Summary
// ============================================================================

const subsetLines = [
  ["precision-code-ltd/bst", bstDiya],
  ["precision-code-ltd/advanced", advDiya],
  ["precision-code-ltd/full", fullDiya],
  ["brickwork-pro/bst-nonvat", brickBstDiya],
  ["brickwork-pro/se-nonvat", brickSeNonVatDiya],
  ["brickwork-pro/se-vat", brickSeVatDiya],
  ["brickwork-pro/ltd-nonvat", brickLtdNonVatDiya],
  ["brickwork-pro/ltd-vat", brickLtdVatDiya],
  ["sp-sixty-driving/bst", spSixtyBstDiya],
  ["sp-sixty-driving/taxi", spSixtyTaxiDiya],
  ["kestrel-executive-cars/taxi", kestrelDiya],
  ["basic-taxi-driver/taxi", basicTaxiDiya],
  ["autumn-start-cabs/taxi", autumnStartDiya],
];

console.log(`Extracted ${extracted.length} fixtures and ${subsetLines.length} diya-gl subsets`);
console.log("");
for (const fixture of extracted) {
  const journals = [
    `${fixture.sales} sales`,
    `${fixture.purchases} purchases`,
    fixture.bank ? `${fixture.bank} bank` : null,
    fixture.payroll ? `${fixture.payroll} payroll` : null,
  ].filter(Boolean);
  console.log(`  ${fixture.name.padEnd(30)} ${journals.join(", ")}`);
}
console.log("");
for (const [subset, counts] of subsetLines) {
  console.log(`  ${subset.padEnd(30)} ${counts.dataLines} lines`);
}
