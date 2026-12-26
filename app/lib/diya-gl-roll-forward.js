// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-roll-forward.js — the next year of a book: the year end moves on a
// year, the closing balances become the opening ones, and the lines hold only
// the opening entries the product reads.
//
// The roll reads the closing position from the lines through the engine, not
// from the report: the report states tax and social security as one figure,
// where the next year needs VAT, PAYE and CIS apart; it gives cost and
// depreciation per asset class, where the register needs them per asset; and
// it nets the bank accounts and their transfers into one cash figure, where
// each bank sheet needs its own opening balance.

import { extractTaxDataFromBook, diyaGlToScenario, bookAssetOf } from "./diya-gl-loader.js";
import { isLand } from "./scenario-loader.js";
import { calculateFromDiyaGl } from "./diya-gl-calculator.js";
import { PARTNERS_ACCOUNTS, isPartnershipBook } from "./calculators/partnership.js";
import { ltdScheduleRows, ltdIntangibleRows, calculateLtdTrialBalance, ltdProfitAndLossLines } from "./calculators/ltd.js";
import { seScheduleRegister } from "./calculators/se.js";
import { bstAssetsWrittenDown } from "./calculators/bst.js";
import { taxiAssetsWrittenDown } from "./calculators/taxi.js";
import { BANK_ACCOUNT_FILES, BANK_TRANSFER_CODES, PRIOR_YEAR_PROFIT_AND_LOSS_ROWS, isLtdOpeningBankLine } from "./ltd-layout.js";
import { averageEmployees } from "./accounts-facts.js";
import { accountingPeriodEnds, companyTaxOfPeriods } from "./derivations/company-tax.js";
import { SCHEDULE_ASSET_CLASSES } from "../products/ltd/layout.js";
import { buildOpeningBalance, toV2OpeningBalances, isOpeningBalanceLine, OPENING_BALANCE_LINES } from "./scenario-extractor.js";
import { taxTablesForProduct, productIdOf } from "./xlsx-exporter.js";
import { accountClasses } from "./account-classes.js";
import { accountOfLongCode, accountOrderOf, withAccountsInKeyOrder } from "./account-codes.js";
import { migrateToV5 } from "./diya-gl-v5.js";
import { trialBalance } from "./book-queries.js";
import { COMPANY_ACCOUNT_NAMES } from "./posting-rules.js";
import { reverseEntry } from "./diya-gl-edits.js";
import { isInYearJournalLine } from "./journal-accounts.js";
import { KEEP_UNTIL_FIELD } from "./diya-gl-retention.js";
import { IMPORT_LOG_FIELD } from "./diya-gl-import-log.js";
import { CHECK_ANSWERS_FIELD } from "./check-answers.js";

const company = (longCode) => accountOfLongCode("ltd", longCode);
const selfEmployed = (longCode) => accountOfLongCode("se", longCode);

const OPENING_DOCUMENT_REFERENCE = "OB-001";
const OPENING_BANK_REFERENCE = "BNK-BC-001";
const PENNY = 0.005;

function isoDay(value) {
  if (typeof value === "string") return value.slice(0, 10);
  return new Date(value).toISOString().slice(0, 10);
}

// Every date the book carries as YYYY-MM-DD. A book parsed from TOML holds
// its dates (a director's appointment, a member's shares, an asset's
// purchase) as Date objects, which reach JSON as date-times; the book
// schema and the next read want the day.
function withDayDates(value) {
  if (value instanceof Date) return isoDay(value);
  if (Array.isArray(value)) return value.map(withDayDates);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, withDayDates(item)]));
  return value;
}

function roundPence(value) {
  return Math.round(value * 100) / 100;
}

const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * The year end a year after a book's own, on the same day of the same month
 * (the last day of February where the book's falls on the 29th).
 * @param {Object} book
 * @returns {string} YYYY-MM-DD
 */
export function rolledYearEnd(book) {
  const [year, month, day] = isoDay(book.documentInfo.periodCoveredEnd).split("-").map(Number);
  const end = new Date(Date.UTC(year + 1, month - 1, day));
  if (end.getUTCMonth() !== month - 1) end.setUTCDate(0);
  return end.toISOString().slice(0, 10);
}

// The next year opens on the flat rate percentage this one ends on, or off the
// scheme when the business has left it.
function closingFlatRate(entity) {
  const last = entity["diya-gl:vatFlatRatePeriods"]?.at(-1);
  if (!last) return {};
  return last.percent > 0 ? { "diya-gl:vatFlatRatePercent": last.percent } : { "diya-gl:vatFlatRateScheme": false };
}

function productOfBook(book) {
  const product = productIdOf(book.entityInformation?.["diya-gl:product"]);
  if (!product)
    throw new Error(
      `The book declares no product: entityInformation."diya-gl:product" is ${JSON.stringify(book.entityInformation?.["diya-gl:product"])}`,
    );
  return product;
}

// The year's calculated cells, through the same D -> R loop the report runs,
// so the closing figures read here are the figures the report printed.
function closingPosition(book, lines, product, yearFiles) {
  const taxData = extractTaxDataFromBook(book, product, yearFiles);
  const scenario = diyaGlToScenario(book, lines, product);
  const results = calculateFromDiyaGl(book, lines, product, taxData, scenario);
  return { taxData, scenario, results };
}

// Accounts already filed state their own tax, which the book was made to
// close on, so none of its figures moves.
const NO_DIFFERENCE = { difference: 0 };
const AS_CALCULATED = {
  accounts: {
    corporationTaxCreditor: NO_DIFFERENCE,
    deferredTaxProvision: NO_DIFFERENCE,
    taxOnProfit: NO_DIFFERENCE,
  },
};

// The company tax the year's accounts charge. A year over twelve months is two
// accounting periods, and the first can fall in an earlier tax year, whose own
// file then gives its rates.
function companyTaxOf(book, lines, { taxData, results }, { firstPeriodYearFiles, isFiled } = {}) {
  if (isFiled) return AS_CALCULATED;
  const periodTaxData = accountingPeriodEnds(book).map((end, index, ends) =>
    index === ends.length - 1 ? taxData : earlierPeriodTaxData(book, end, firstPeriodYearFiles),
  );
  return companyTaxOfPeriods(book, lines, periodTaxData, results);
}

// The book states its own year's rates, so an earlier period's come off the file alone.
function earlierPeriodTaxData(book, periodCoveredEnd, yearFiles) {
  const { tax, ...rest } = book;
  return extractTaxDataFromBook({ ...rest, documentInfo: { ...book.documentInfo, periodCoveredEnd } }, "ltd", yearFiles);
}

// ── The fixed asset register ───────────────────────────────────────────────

const ASSET_CLASS_OF_SCHEDULE_CATEGORY = {
  land: "landBuildings",
  plant: "plantMachinery",
  fixtures: "fixturesFittings",
  computer: "computerTechnology",
  motor: "motorVehicles",
};

// The register entry for an asset the year bought: the book's own entry when
// the purchase line names one by diya-gl:assetID, or when the register holds
// one of the same cost bought the same day that no line names, otherwise one
// made from the purchase line itself. taken holds the ids already matched, so
// two alike bought together keep an entry each.
function assetBoughtBy(entryNumber, book, linesByEntry, scheduleCategory, taken = new Set()) {
  const line = linesByEntry.get(entryNumber);
  if (!line) throw new Error(`The fixed asset schedule names entry ${entryNumber}, which the lines do not carry`);
  const assetID = line["diya-gl:assetID"];
  const declared = assetID ? (book.fixedAssets || []).find((asset) => asset.assetID === assetID) : undefined;
  if (declared) return { ...declared };
  const named = new Set([...linesByEntry.values()].map((entry) => entry["diya-gl:assetID"]).filter(Boolean));
  const alike = (book.fixedAssets || []).find(
    (asset) =>
      !assetID &&
      !named.has(asset.assetID) &&
      !taken.has(asset.assetID) &&
      asset.acquiredDate !== undefined &&
      isoDay(asset.acquiredDate) === isoDay(line.postingDate) &&
      Math.abs(asset.cost - line.amount) < PENNY,
  );
  if (alike) return { ...alike };
  const asset = {
    assetID: assetID || `FA-${line.entryNumber}`,
    class: ASSET_CLASS_OF_SCHEDULE_CATEGORY[scheduleCategory] || "plantMachinery",
    description: line.lineItemComment || line.detailComment || line.entryNumber,
    acquiredDate: isoDay(line.postingDate),
  };
  return asset;
}

function carriedAsset(asset, { cost, accumulatedDepreciation, taxWrittenDownValue }) {
  // The year's impairment is in the accumulated depreciation carried.
  const { disposedDate, disposalProceeds, impairment, ...kept } = asset;
  const carried = { ...kept, cost: roundPence(cost) };
  if (accumulatedDepreciation !== undefined) carried.accumulatedDepreciation = roundPence(accumulatedDepreciation);
  else delete carried.accumulatedDepreciation;
  if (taxWrittenDownValue !== undefined) carried.taxWrittenDownValue = roundPence(Math.max(0, taxWrittenDownValue));
  else delete carried.taxWrittenDownValue;
  return carried;
}

// Ltd: one register entry per Schedule row still held at the year end, with
// that row's cost, its depreciation carried forward and its share of the pool
// that the tax computation carries forward, then one for what each pool holds
// of assets no longer owned.
function ltdFixedAssets(book, linesByEntry, taxData, scenario, companyTax) {
  const rows = ltdScheduleRows(book, taxData, scenario).map((row) => ({ ...row, source: assetOnRow(row, book, linesByEntry) }));
  const shares = companyTax.poolsCarriedForward ? POOLS.map((pool) => ({ pool, ...poolShares(rows, pool, companyTax) })) : [];
  const assets = rows.filter(isStillOwned).map((row) =>
    carriedAsset(row.source, {
      cost: row.cost,
      accumulatedDepreciation: row.depreciationCarriedForward,
      taxWrittenDownValue: shares.find(({ valueOf }) => valueOf.has(row))?.valueOf.get(row) ?? row.poolCarriedForward,
    }),
  );
  for (const { pool, ofAssetsSold } of shares) {
    if (ofAssetsSold < PENNY) continue;
    const { figure, ...entry } = pool;
    assets.push({ ...entry, class: classWithFreeRow(assets), cost: 0, accumulatedDepreciation: 0, taxWrittenDownValue: ofAssetsSold });
  }
  return assets;
}

const isStillOwned = (row) => !row.disposed && row.cost > 0;

function assetOnRow(row, book, linesByEntry) {
  if (row.leaseID !== undefined) return leasedAsset(row, book);
  return row.acquiredInYear ? assetBoughtBy(row.entryNumber, book, linesByEntry, row.assetClass) : bookAssetOf(row.openingAsset);
}

// What a pool holds of the assets sold has no asset to stand on, so it is an
// entry of no cost: the accounts have nothing of it and the pool has it all.
const POOLS = [
  { figure: "mainPool", assetID: "FA-MAIN-POOL", description: "Main pool, from assets sold" },
  {
    figure: "specialRatePool",
    assetID: "FA-SPECIAL-RATE-POOL",
    description: "Special rate pool, from assets sold",
    capitalAllowancePool: "special",
  },
];

// How the pool that the tax computation carries forward divides between the
// assets still owned and the ones that are not. A pool is one sum (CAA 2001
// s.55), so each part is in proportion to what went into it: an asset held
// when the year began its written-down value, one bought in the year what the
// annual investment allowance left of its cost, and the assets sold what their
// proceeds left. Proceeds above that come off the assets still owned.
function poolShares(rows, pool, { accountingPeriods, poolsCarriedForward }) {
  const inPool = rows.filter((row) => row.claimsAllowances && isInPool(row.source, pool));
  const movements = accountingPeriods.map((period) => period.capitalAllowances[pool.figure]);
  const sumOf = (items, value) => items.reduce((total, item) => total + value(item), 0);
  const qualifying = sumOf(
    inPool.filter((row) => row.acquiredInYear && !row.car),
    (row) => row.cost,
  );
  const claimed = qualifying > 0 ? sumOf(movements, (movement) => movement.annualInvestmentAllowance) / qualifying : 0;
  const putIn = (row) => (row.acquiredInYear ? row.cost * (row.car ? 1 : 1 - claimed) : row.taxWrittenDownValue);

  const owned = inPool.filter(isStillOwned);
  const ofOwned = sumOf(owned, putIn);
  const leftIn = movements[0].broughtForward + sumOf(movements, (movement) => movement.additions - movement.disposalReceipts);
  const carriedForward = poolsCarriedForward[pool.figure];
  const divided = Math.max(leftIn, ofOwned);
  const valueOf = new Map(owned.map((row) => [row, divided > 0 ? roundPence((putIn(row) * carriedForward) / divided) : 0]));
  const rest = roundPence(carriedForward - sumOf([...valueOf.values()], (value) => value));
  if (leftIn - ofOwned >= PENNY) return { valueOf, ofAssetsSold: rest };
  // Rounding each share can leave a penny or two of the pool, and the largest takes it.
  const largest = owned.toSorted((a, b) => putIn(b) - putIn(a))[0];
  if (largest && rest !== 0) valueOf.set(largest, roundPence(valueOf.get(largest) + rest));
  return { valueOf, ofAssetsSold: 0 };
}

const isInPool = (asset, pool) => (asset.capitalAllowancePool === "special") === (pool.capitalAllowancePool === "special");

// The class whose block of the Schedule has a row left for it, plant first.
function classWithFreeRow(assets) {
  const used = (assetClass) => assets.filter((asset) => asset.class === assetClass && !asset.car).length;
  const blocks = Object.entries(ASSET_CLASS_OF_SCHEDULE_CATEGORY).filter(([category]) => category !== "land");
  const free = blocks.find(([category, assetClass]) => used(assetClass) < SCHEDULE_ASSET_CLASSES[category].existingRows.length);
  return (free ?? blocks[0])[1];
}

// The register entry for the asset a lease brought onto the balance sheet in
// the year: the book's own entry when one names the lease, otherwise one made
// from the lease.
function leasedAsset(row, book) {
  const declared = (book.fixedAssets || []).find((asset) => asset.leaseID === row.leaseID);
  if (declared) return { ...declared };
  const lease = (book.leases || []).find((entry) => entry.leaseID === row.leaseID) || {};
  return {
    assetID: `FA-${row.leaseID}`,
    class: ASSET_CLASS_OF_SCHEDULE_CATEGORY[row.assetClass] || "plantMachinery",
    description: row.description || lease.description || row.leaseID,
    acquiredDate: isoDay(lease.commencementDate),
    leaseID: row.leaseID,
  };
}

// SE: the same from the Self Employed Schedule's own rows. A row whose
// disposal moved its net book value off the register is left behind.
function seFixedAssets(book, linesByEntry, taxData, scenario) {
  const number = (value) => (typeof value === "number" ? value : 0);
  const assets = [];
  for (const { openingAsset, entryNumber, row } of seScheduleRegister(scenario, taxData)) {
    if (!(number(row.E) > 0) || typeof row.V === "number") continue;
    const source = openingAsset ? bookAssetOf(openingAsset) : assetBoughtBy(entryNumber, book, linesByEntry, "plant");
    assets.push(
      carriedAsset(source, {
        cost: number(row.E),
        accumulatedDepreciation: number(row.J),
        taxWrittenDownValue: number(row.S),
      }),
    );
  }
  return assets;
}

const SOLE_TRADER_ASSETS_WRITTEN_DOWN = { bst: bstAssetsWrittenDown, taxi: taxiAssetsWrittenDown };

// BST and Taxi: the sheet keeps no depreciation, only the tax pool, so the
// register carries each asset's written-down value after the year's allowance,
// whether the year bought the asset or began with it. An asset whose value the
// register does not state stays unstated.
function soleTraderFixedAssets(book, linesByEntry, { additions, held: heldInYear }) {
  const bought = new Set();
  const assets = additions.map(({ entryNumber, cost, writtenDownValue }) => {
    const source = assetBoughtBy(entryNumber, book, linesByEntry, "plant", bought);
    bought.add(source.assetID);
    return carriedAsset(source, { cost, taxWrittenDownValue: writtenDownValue });
  });
  const valueLeft = new Map(heldInYear.map(({ asset, writtenDownValue }) => [bookAssetOf(asset).assetID, writtenDownValue]));
  const held = (book.fixedAssets || [])
    .filter((asset) => !bought.has(asset.assetID) && !asset.disposedDate)
    .map((asset) =>
      asset.taxWrittenDownValue !== undefined && valueLeft.has(asset.assetID)
        ? { ...asset, taxWrittenDownValue: roundPence(valueLeft.get(asset.assetID)) }
        : { ...asset },
    );
  return [...held, ...assets];
}

// The Company intangible asset register carried into the next year: each
// asset held at the year end with the amortisation the year's charge brings
// it to. An asset disposed of in the year drops out.
function rolledIntangibleAssets(book, scenario) {
  return ltdIntangibleRows(book, scenario)
    .filter((row) => !row.asset.disposed)
    .map((row) => {
      const source = (book.intangibleAssets || []).find((asset) => asset.assetID === row.asset.id) || {};
      const { disposedDate, disposalProceeds, ...kept } = source;
      const carried = { ...kept, accumulatedAmortisation: roundPence(row.Q) };
      if (carried.accumulatedAmortisation === 0) delete carried.accumulatedAmortisation;
      return carried;
    });
}

// ── Company bank balances ──────────────────────────────────────────────────

const FILE_OF_TRANSFER_CODE = Object.fromEntries(Object.entries(BANK_TRANSFER_CODES).map(([file, code]) => [code, file]));

// The transfer legs the year's bank lines carry, as what each sheet says it
// sent to each other sheet: a payment coded with another sheet's letter is
// money sent there, a receipt so coded money that came back.
function transfersSent(lines, periodStart) {
  const sent = {};
  for (const line of lines) {
    if (line.sourceJournalID !== "bank") continue;
    const code = line["diya-gl:bankCode"];
    const target = FILE_OF_TRANSFER_CODE[code];
    if (!target) continue;
    if (isLtdOpeningBankLine(code, new Date(line.postingDate), periodStart)) continue;
    const file = BANK_ACCOUNT_FILES[line["diya-gl:bankAccountID"] || line.accountMainID];
    if (!file || file === target) continue;
    const amount = line.debitCreditCode === "C" ? line.amount : -line.amount;
    sent[file] ??= {};
    sent[file][target] = (sent[file][target] || 0) + amount;
  }
  return sent;
}

// Each Company bank sheet's closing balance: the trial balance's own echo of
// the sheet, plus whatever transfer the sheet at the other end recorded and
// this one did not. The trial balance keeps that unmatched part on its intra
// transfers row; the next year has no such row to open, so it lands on the
// sheet that missed its leg.
function ltdBankClosings(tb, lines, periodStart) {
  const closings = {
    "Currentaccount.xlsx": tb.EJ22 || 0,
    "Savingaccount.xlsx": tb.EJ23 || 0,
    "Creditcardaccount.xlsx": tb.EJ24 || 0,
    "Cashaccount.xlsx": tb.EJ25 || 0,
  };
  const sent = transfersSent(lines, periodStart);
  const files = Object.keys(closings);
  let allocated = 0;
  for (let i = 0; i < files.length; i++) {
    for (let j = i + 1; j < files.length; j++) {
      const [a, b] = [files[i], files[j]];
      const aToB = sent[a]?.[b] || 0;
      const bToA = sent[b]?.[a] || 0;
      const unmatched = aToB + bToA;
      if (Math.abs(unmatched) < PENNY) continue;
      closings[Math.abs(aToB) >= Math.abs(bToA) ? b : a] += unmatched;
      allocated += unmatched;
    }
  }
  if (Math.abs(allocated - (tb.EJ26 || 0)) >= PENNY) {
    throw new Error(
      `The bank transfers leave ${roundPence(tb.EJ26 || 0)} on the intra transfers row, of which the lines account for ${roundPence(allocated)}`,
    );
  }
  return Object.fromEntries(Object.entries(BANK_ACCOUNT_FILES).map(([account, file]) => [account, roundPence(closings[file])]));
}

// ── Opening entries ────────────────────────────────────────────────────────

const ACCOUNT_OF_OPENING_KEY = Object.fromEntries(Object.entries(OPENING_BALANCE_LINES).map(([account, { key }]) => [key, account]));
const COMPANY_ACCOUNTS = accountClasses("ltd");

const FIXED_ASSET_ACCOUNT_OF_CLASS = {
  landBuildings: company("land-and-buildings"),
  plantMachinery: company("plant-and-machinery"),
  fixturesFittings: company("fixtures-and-fittings"),
  computerTechnology: company("computer-equipment"),
  motorVehicles: company("motor-vehicles"),
};

// One line of the opening journal: the account's balance on its natural
// side, or on the other side where the balance has turned (an overdrawn
// bank, a director who owes the company).
function journalLine(account, balance, normalSide, comment) {
  const onNaturalSide = balance >= 0;
  const side = onNaturalSide ? normalSide : normalSide === "D" ? "C" : "D";
  return { account, side, amount: roundPence(Math.abs(balance)), comment };
}

function linesFrom(entries, startDate) {
  return entries.map((entry, index) => {
    const line = {
      entryNumber: `OB-${String(index + 1).padStart(4, "0")}`,
      sourceJournalID: entry.journal,
      postingDate: startDate,
      accountMainID: entry.account,
      debitCreditCode: entry.side,
      amount: entry.amount,
      documentType: entry.journal === "bank" ? "bank-statement" : "journal",
      documentReference: entry.journal === "bank" ? OPENING_BANK_REFERENCE : OPENING_DOCUMENT_REFERENCE,
      detailComment: entry.journal === "bank" ? "Balance brought forward" : "Opening balances",
      lineItemComment: entry.comment,
      taxCode: "OS",
      taxRate: 0,
    };
    if (entry.journal === "journal") line.lineNumber = index + 1;
    if (entry.journal === "bank") {
      line["diya-gl:bankCode"] = "BC";
      line["diya-gl:bankAccountID"] = entry.account;
    }
    return line;
  });
}

function bankEntries(bankBalances) {
  return Object.entries(bankBalances)
    .filter(([, balance]) => Math.abs(balance) >= PENNY)
    .map(([account, balance]) => ({
      journal: "bank",
      ...journalLine(account, balance, "D", `${COMPANY_ACCOUNT_NAMES[account] || account} brought forward`),
    }));
}

// The Company's opening journal: every balance sheet account the trial
// balance closes with, the fixed assets per class from the register, and the
// retained profit as the figure that balances it.
// The closing balance of an account from the book's postings alone, debit
// less credit: for the two accrual accounts, which no published read carries,
// and for an account that shares its trial balance row with another.
function postedClosing(book, lines, account) {
  const row = trialBalance(book, lines).accounts.find((entry) => entry.account === account);
  return row ? row.debit - row.credit : 0;
}

function ltdOpeningEntries({ book, results, lines, fixedAssets, periodStart, priorOpening, companyTax }) {
  const tb = results.TrialBalance || {};
  const pub = results.PubBalSht || {};
  const balances = {};
  const set = (key, value) => {
    if (Math.abs(value) >= PENNY) balances[key] = roundPence(value);
  };
  set("stock", pub.E10 || 0);
  // Row 20 carries trade debtors net of the doubtful debts provision,
  // so the provision comes from its own account's balance and the debtors
  // are the row plus it.
  const doubtfulDebts = -postedClosing(book, lines, company("doubtful-debts-provision"));
  set("trade_debtors", (tb.EJ20 || 0) + doubtfulDebts);
  set("prepayments_accrued_income", postedClosing(book, lines, company("prepayments-and-accrued-income")));
  set("doubtful_debts_provision", doubtfulDebts);
  const bankBalances = ltdBankClosings(tb, lines, periodStart);
  for (const [account, balance] of Object.entries(bankBalances)) set(OPENING_BALANCE_LINES[account].key, balance);
  set("long_term_debtors", longTermDebtorsClosing(lines, periodStart, priorOpening));
  set("trade_creditors", -(tb.EJ28 || 0));
  set("accruals_deferred_income", -postedClosing(book, lines, company("accruals-and-deferred-income")));
  set("net_wages_due", -(tb.EJ29 || 0));
  const pensionContributionsDue = pensionContributionsClosing(lines, priorOpening);
  set("wage_deductions_due", -(tb.EJ30 || 0) - pensionContributionsDue);
  set("pension_contributions_due", pensionContributionsDue);
  set("dividends_due", -(tb.EJ31 || 0));
  set("cis_due", -(tb.EJ32 || 0));
  set("vat_due", -(tb.EJ33 || 0));
  set("paye_due", -(tb.EJ34 || 0));
  set("corporation_tax", -(tb.EJ35 || 0) + companyTax.accounts.corporationTaxCreditor.difference);
  set("directors_loan", -(tb.EJ39 || 0));
  // Row 40 holds the long term creditors and the lease liabilities after the
  // year's move of the parts due within one year to row 41; the next year
  // opens with each whole, the leases at the Leases sheet's closing liability.
  // Row 41 less the hire purchase (HPfinance M2) and lease (Leases AC15) parts
  // is the loans' part due within one year, which opens on loans-due-within-one-year so the next
  // year's previous-year column keeps it within one year.
  const leaseLiability = results["Fixedassets.xlsx!Leases"]?.W15 || 0;
  const loansDueWithinOneYear =
    -(tb.EJ41 || 0) - (results["Fixedassets.xlsx!HPfinance"]?.M2 || 0) - (results["Fixedassets.xlsx!Leases"]?.AC15 || 0);
  set("finance_lease_liabilities", leaseLiability);
  set("loans_due_within_one_year", loansDueWithinOneYear);
  set(
    "long_term_creditors",
    -((tb.EJ40 || 0) + (tb.EJ41 || 0)) - leaseLiability - (Math.abs(loansDueWithinOneYear) >= PENNY ? loansDueWithinOneYear : 0),
  );
  set("share_capital_not_paid", tb.EJ36 || 0);
  set("provisions_for_liabilities", -(tb.EJ38 || 0));
  set("deferred_tax", -(tb.EJ45 || 0) + companyTax.accounts.deferredTaxProvision.difference);
  set("share_capital", pub.F36 || 0);
  set("capital_reserves", priorOpening.capital_reserves || 0);

  const entries = [];
  const costByClass = {};
  const depreciationByClass = {};
  for (const asset of fixedAssets) {
    const account = FIXED_ASSET_ACCOUNT_OF_CLASS[asset.class];
    costByClass[account] = (costByClass[account] || 0) + asset.cost;
    depreciationByClass[account] = (depreciationByClass[account] || 0) + (asset.accumulatedDepreciation || 0);
  }
  for (const account of Object.keys(costByClass).sort(accountOrderOf(book))) {
    // An entry for a pool alone has no cost, and an account with no balance opens on nothing.
    if (Math.abs(costByClass[account]) < PENNY) continue;
    entries.push({ journal: "journal", ...journalLine(account, costByClass[account], "D", `${COMPANY_ACCOUNT_NAMES[account]} cost`) });
    if (Math.abs(depreciationByClass[account]) >= PENNY) {
      entries.push({
        journal: "journal",
        ...journalLine(account, depreciationByClass[account], "C", `${COMPANY_ACCOUNT_NAMES[account]} accumulated depreciation`),
      });
    }
  }
  // The intangible assets open on their own account: the cost the year closes on
  // as a debit, its accumulated amortisation as a credit. They come from the
  // trial balance, not the register, so an asset the book opens on intangible-assets
  // without a register entry carries too.
  const intangibleCost = tb.EJ4 || 0;
  const intangibleAmortisation = -(tb.EJ5 || 0);
  if (Math.abs(intangibleCost) >= PENNY) {
    entries.push({ journal: "journal", ...journalLine(company("intangible-assets"), intangibleCost, "D", "Intangible assets cost") });
  }
  if (Math.abs(intangibleAmortisation) >= PENNY) {
    entries.push({
      journal: "journal",
      ...journalLine(company("intangible-assets"), intangibleAmortisation, "C", "Intangible assets accumulated amortisation"),
    });
  }
  for (const [key, balance] of Object.entries(balances)) {
    const account = ACCOUNT_OF_OPENING_KEY[key];
    entries.push({
      journal: "journal",
      ...journalLine(account, balance, COMPANY_ACCOUNTS.get(account).normalSide, COMPANY_ACCOUNT_NAMES[account]),
    });
  }
  const debits = entries.reduce((sum, entry) => sum + (entry.side === "D" ? entry.amount : -entry.amount), 0);
  entries.push({ journal: "journal", ...journalLine(company("retained-earnings"), debits, "C", "Retained earnings brought forward") });
  return { entries: [...entries, ...bankEntries(bankBalances)], bankBalances };
}

// Long term debtors close on the opening figure plus what the bank lent out
// under LDR less what came back under it; the trial balance row is not among
// the cells the year reports.
export function longTermDebtorsClosing(lines, periodStart, priorOpening) {
  let balance = priorOpening.long_term_debtors || 0;
  for (const line of lines) {
    if (line.sourceJournalID !== "bank" || line["diya-gl:bankCode"] !== "LDR") continue;
    balance += line.debitCreditCode === "C" ? line.amount : -line.amount;
  }
  return balance;
}

// TrialBalance row 30 holds the deductions from wages and the pension
// contributions due together. The pension share closes on the opening figure
// plus both pension contributions the payslips take, less what the bank paid
// the scheme under PN.
export function pensionContributionsClosing(lines, priorOpening) {
  let balance = priorOpening.pension_contributions_due || 0;
  for (const line of lines) {
    if (line.sourceJournalID === "payroll") {
      balance += (line["diya-gl:pensionEmployee"] || 0) + (line["diya-gl:pensionEmployer"] || 0);
    } else if (line.sourceJournalID === "bank" && line["diya-gl:bankCode"] === "PN") {
      balance += line.debitCreditCode === "D" ? line.amount : -line.amount;
    }
  }
  return roundPence(balance);
}

// The Self Employed bank sheets' closing balances, each sheet's own last
// month's A2.
function seBankClosings(results) {
  const closings = {};
  for (const [account, file] of [
    [selfEmployed("current-account"), "Bank.xlsx"],
    [selfEmployed("cash-account"), "Cash.xlsx"],
  ]) {
    const key = Object.keys(results).find((name) => name.startsWith(`${file}!`) && typeof results[name]?.A2 === "number");
    if (key) closings[account] = roundPence(results[key].A2);
  }
  return closings;
}

// ── The book ───────────────────────────────────────────────────────────────

// What the next year keeps of the book's tax tables beside the new year's
// rates: the facts about the business (associated companies, the
// disallowable shares and the choice of one total of expenses, the
// Structures and Buildings Allowance claims that run for years, the basis
// period record with its transition profit moved on, the loss carried
// forward as the next year's losses brought forward), and nothing the year
// itself stated by hand.
// The end of the first VAT period of the next year: whole quarters after the
// end of this year's first one.
function nextFirstPeriodEnd(firstPeriodEnd, opens) {
  const [year, month] = isoDay(firstPeriodEnd).split("-").map(Number);
  for (let months = 0; ; months += 3) {
    const end = new Date(Date.UTC(year, month + months, 0)).toISOString().slice(0, 10);
    if (end >= opens) return end;
  }
}

function rolledTax(book, rateData, product, results, opens) {
  const tax = taxTablesForProduct(rateData, product);
  const associated = book.tax?.corporationTax?.associatedCompanies;
  if (associated !== undefined) tax.corporationTax = { ...(tax.corporationTax || {}), associatedCompanies: associated };
  // The year's rates say nothing of the Flat Rate Scheme or of the VAT periods, which are the business's own.
  for (const field of ["flatRateScheme", "flatRatePercentage", "staggerGroup"]) {
    if (book.tax?.vat?.[field] !== undefined) tax.vat = { ...tax.vat, [field]: book.tax.vat[field] };
  }
  if (book.tax?.vat?.firstPeriodEnd !== undefined) {
    tax.vat = { ...tax.vat, firstPeriodEnd: nextFirstPeriodEnd(book.tax.vat.firstPeriodEnd, opens) };
  }
  // A book that states nothing of its own there can still close on a loss.
  const selfEmployment = book.tax?.selfEmployment ?? {};
  if (product === "se" || book.tax?.selfEmployment) {
    const { allowances, adjustments, basisPeriod, lossesBroughtForward, ...settings } = selfEmployment;
    const kept = { ...settings };
    const claims = {};
    if (allowances?.structuredBuildingAllowance) claims.structuredBuildingAllowance = allowances.structuredBuildingAllowance;
    if (allowances?.enhancedStructuredBuildingAllowance)
      claims.enhancedStructuredBuildingAllowance = allowances.enhancedStructuredBuildingAllowance;
    if (Object.keys(claims).length > 0) kept.allowances = claims;
    if (basisPeriod) {
      const { transitionProfitAccelerationAmount, ...period } = basisPeriod;
      const carried = results["Business Details"]?.O74;
      if (typeof carried === "number") {
        if (carried > PENNY) period.transitionProfitBroughtForward = roundPence(carried);
        else delete period.transitionProfitBroughtForward;
      }
      if (Object.keys(period).length > 0) kept.basisPeriod = period;
    }
    // The full return's box 80 is the next year's losses brought forward. The
    // short return's own figure (Business Details!O55) leaves out the boxes it
    // does not have.
    const lossCarried = results["SE Full"]?.O224;
    if (typeof lossCarried === "number" && lossCarried > PENNY) kept.lossesBroughtForward = roundPence(lossCarried);
    if (Object.keys(kept).length > 0) tax.selfEmployment = kept;
  }
  return tax;
}

// What a Basic Sole Trader's customers and suppliers are owed at the year
// end. The book's own closing debtors and creditors say so where it lists
// them, and the rolled book opens on that list. Otherwise it is what the year
// left unpaid: the sheet's year-end total (C29, F29) less the opening figure
// (C3, F3), which the sheet holds for the whole year and never takes off as
// the money comes in.
function bstLedgerClosing(book, ledger) {
  const owed = (entries, total, opening) => {
    const closing = (entries || []).filter((entry) => entry.timing === "closing");
    if (closing.length > 0) return roundPence(closing.reduce((sum, entry) => sum + entry.amount, 0));
    return roundPence((total || 0) - (opening || 0));
  };
  return {
    tradeDebtors: owed(book.debtors, ledger.C29, ledger.C3),
    tradeCreditors: owed(book.creditors, ledger.F29, ledger.F3),
  };
}

function rolledLedger(entries) {
  if (!entries) return undefined;
  const carried = entries.filter((entry) => entry.timing === "closing").map((entry) => ({ ...entry, timing: "opening" }));
  return carried.length > 0 ? carried : undefined;
}

// The hire purchase agreements still running into the next year. A Company
// book's HPfinance sheet takes the amount financed onto the long-term
// creditors only for an agreement made in the year, so one brought forward
// adds its parts due within one year and nothing more.
function rolledHireAgreements(book, startDate) {
  if (!book.hpAgreements) return undefined;
  const running = book.hpAgreements.filter((agreement) => {
    const [year, month, day] = isoDay(agreement.startDate).split("-").map(Number);
    const ends = new Date(Date.UTC(year, month - 1 + agreement.termMonths, day));
    return ends.toISOString().slice(0, 10) > startDate;
  });
  return running.length > 0 ? running : undefined;
}

// The chart with every account the opening entries post to declared, each
// in the chart table its class entry names.
// The reversals of the year's accrual and prepayment journal entries whose
// diya-gl:reverseOn falls in the next year: the mirror reverseEntry writes,
// dated that day and naming the prior year's entry. The opening journal
// carries the accrual's balance, so the reversal nets it against the
// expense and the next year's invoice lands in full. An entry the year
// already reversed is skipped.
function reversalsFallingIn(book, lines, period) {
  const reversed = new Set(lines.map((line) => line["diya-gl:reversesEntry"]).filter((entryNumber) => entryNumber !== undefined));
  const firstLegs = new Map();
  for (const line of lines) {
    if (line["diya-gl:reverseOn"] === undefined || !isInYearJournalLine(line)) continue;
    const reverseOn = isoDay(line["diya-gl:reverseOn"]);
    if (reverseOn < period.start || reverseOn > period.end) continue;
    if (reversed.has(line.entryNumber)) continue;
    const key = `${line.documentReference ?? ""}|${reverseOn}`;
    if (!firstLegs.has(key)) firstLegs.set(key, { entryNumber: line.entryNumber, reference: line.documentReference, reverseOn });
  }
  const reversals = [];
  for (const { entryNumber, reference, reverseOn } of firstLegs.values()) {
    // The entry's own journal lines alone: an entry number can repeat on
    // another journal's line.
    const entryLines = lines.filter((line) => isInYearJournalLine(line) && line.documentReference === reference);
    const mirrors = reverseEntry(book, entryLines, {
      entryNumber,
      reason: `Reversal of ${reference ?? entryNumber}, brought forward from the year to ${isoDay(book.documentInfo.periodCoveredEnd)}`,
      postingDate: reverseOn,
    }).slice(entryLines.length);
    reversals.push(...mirrors);
  }
  return reversals;
}

function ensureAccounts(accounts, codes, product) {
  const classes = accountClasses(product);
  const chart = structuredClone(accounts || {});
  for (const code of codes) {
    const declared = Object.values(chart).some((table) => table && Object.hasOwn(table, code));
    if (declared) continue;
    const table = classes.get(code)?.chartTable;
    if (!table) throw new Error(`The opening entries post to account ${code}, which no chart table of the ${product} chart takes`);
    chart[table] ??= {};
    chart[table][code] = { accountMainDescription: COMPANY_ACCOUNT_NAMES[code] || code };
    if (table === "bank") chart[table][code].accountType = "bank";
  }
  return chart;
}

// ── The previous year ──────────────────────────────────────────────────────

// The year rolled from, as the next year's previous year: its published
// profit and loss lines and its average number of employees, which is the
// figure filed with its accounts when the book records that filing, and
// otherwise the average of the people on its payroll month by month.
function rolledPriorYear(book, lines, { taxData, scenario }, companyTax, periodStart, periodEnd) {
  const { trialBalance: closed } = calculateLtdTrialBalance(book, lines, taxData, scenario);
  const published = ltdProfitAndLossLines(closed);
  published.corporationTax += companyTax.accounts.taxOnProfit.difference;
  const profitAndLoss = {};
  for (const key of Object.keys(PRIOR_YEAR_PROFIT_AND_LOSS_ROWS)) {
    profitAndLoss[key] = Math.round((published[key] || 0) * 1e6) / 1e6 + 0;
  }
  const filed = (book["diya-gl:filings"] || [])
    .filter(
      (filing) =>
        filing.kind === "accounts" && isoDay(filing.periodEnd) === periodEnd && typeof filing.figures?.averageEmployees === "number",
    )
    .sort((a, b) => (isoDay(a.filedDate) < isoDay(b.filedDate) ? 1 : -1))[0];
  return {
    periodStart,
    periodEnd,
    source: "rolled",
    averageEmployees: filed ? filed.figures.averageEmployees : averageEmployees(book, lines),
    profitAndLoss,
  };
}

function setOrDelete(target, key, value) {
  if (value === undefined) delete target[key];
  else target[key] = value;
}

/**
 * The next year of a book.
 * @param {Object} book - the year's book
 * @param {Array} lines - the year's lines
 * @param {Object} rateData - the parsed app/data/<year>.toml the next year end falls in
 * @param {Object} [deps]
 * @param {Object} [deps.yearFiles] - the book's own year's tax-year files from loadTaxYearFilesFor; absent, they are read from app/data
 * @param {Object} [deps.firstPeriodYearFiles] - for a Company year over twelve months, the same for the year that its first accounting
 *   period ends in (accountingPeriodEnds); absent, they are read from app/data
 * @param {boolean} [deps.isFiled] - the book stands for a Company's filed accounts, and opens the next year on the tax they state
 * @returns {{book: Object, lines: Array}}
 */
export function rollForward(book, lines, rateData, deps = {}) {
  const product = productOfBook(book);
  const position = closingPosition(book, lines, product, deps.yearFiles);
  const { taxData, scenario, results } = position;
  const companyTax = product === "ltd" ? companyTaxOf(book, lines, position, deps) : undefined;
  const priorStart = new Date(isoDay(book.documentInfo.periodCoveredStart));
  const priorEnd = isoDay(book.documentInfo.periodCoveredEnd);
  // The next year opens on the day after this one ends, so that no day is in neither.
  const dayAfter = new Date(new Date(priorEnd).getTime() + MILLISECONDS_PER_DAY);
  const period = { start: isoDay(dayAfter), end: rolledYearEnd(book) };
  const linesByEntry = new Map(lines.filter((line) => line.entryNumber !== undefined).map((line) => [line.entryNumber, line]));

  const rolled = structuredClone(book);
  Object.assign(rolled.entityInformation, closingFlatRate(rolled.entityInformation));
  delete rolled.entityInformation["diya-gl:vatFlatRatePeriods"];
  const { creationDate, ...documentInfo } = rolled.documentInfo;
  documentInfo.periodCoveredStart = period.start;
  documentInfo.periodCoveredEnd = period.end;
  documentInfo.entriesComment = `Rolled forward from the year to ${priorEnd}`;
  if (documentInfo["diya-gl:payrollYearStart"] !== undefined) {
    const [year, month, day] = isoDay(documentInfo["diya-gl:payrollYearStart"]).split("-").map(Number);
    documentInfo["diya-gl:payrollYearStart"] = new Date(Date.UTC(year + 1, month - 1, day)).toISOString().slice(0, 10);
  }
  rolled.documentInfo = documentInfo;
  rolled.tax = rolledTax(book, rateData, product, results, period.start);
  delete rolled.dividends;
  delete rolled.budget;
  delete rolled[CHECK_ANSWERS_FIELD];
  delete rolled[KEEP_UNTIL_FIELD];
  delete rolled[IMPORT_LOG_FIELD];
  setOrDelete(rolled, "debtors", rolledLedger(book.debtors));
  setOrDelete(rolled, "creditors", rolledLedger(book.creditors));
  setOrDelete(rolled, "hpAgreements", rolledHireAgreements(book, period.start));
  if (isPartnershipBook(book)) rolled.partners = rolledPartners(book, results);

  let fixedAssets;
  if (product === "ltd") fixedAssets = ltdFixedAssets(book, linesByEntry, taxData, scenario, companyTax);
  else if (product === "se") fixedAssets = seFixedAssets(book, linesByEntry, taxData, scenario);
  else fixedAssets = soleTraderFixedAssets(book, linesByEntry, SOLE_TRADER_ASSETS_WRITTEN_DOWN[product](scenario, taxData));
  setOrDelete(rolled, "fixedAssets", fixedAssets.length > 0 ? fixedAssets : undefined);
  const intangibleAssets = product === "ltd" ? rolledIntangibleAssets(book, scenario) : [];
  setOrDelete(rolled, "intangibleAssets", intangibleAssets.length > 0 ? intangibleAssets : undefined);
  setOrDelete(
    rolled,
    "diya-gl:priorYear",
    product === "ltd"
      ? rolledPriorYear(book, lines, position, companyTax, isoDay(book.documentInfo.periodCoveredStart), priorEnd)
      : undefined,
  );

  let closingStock;
  if (product === "ltd") closingStock = results.PubBalSht?.E10;
  else if (book.stock) closingStock = book.stock.closingValue ?? 0;
  if (book.stock) {
    const stock = { ...book.stock, openingValue: roundPence(closingStock ?? book.stock.closingValue ?? 0) };
    stock.closingValue = stock.openingValue;
    if (book.stock.closingCount !== undefined) stock.openingCount = book.stock.closingCount;
    // The price tested the year's closing count; the next year's count has its own.
    delete stock.closingSellingPrice;
    rolled.stock = stock;
  }

  let rolledLines = [];
  if (product === "ltd") {
    const priorOpening = buildOpeningBalance(lines.filter(isOpeningBalanceLine));
    const { entries, bankBalances } = ltdOpeningEntries({
      book,
      results,
      lines,
      fixedAssets,
      periodStart: priorStart,
      priorOpening,
      companyTax,
    });
    const reversals = reversalsFallingIn(book, lines, period);
    rolledLines = [...linesFrom(entries, period.start), ...reversals];
    rolled.accounts = ensureAccounts(
      rolled.accounts,
      [...new Set([...entries.map((entry) => entry.account), ...reversals.map((line) => String(line.accountMainID))])],
      product,
    );
    rolled.openingBalances = toV2OpeningBalances(buildOpeningBalance(rolledLines.filter(isOpeningBalanceLine)));
    if (Object.keys(bankBalances).length === 0) delete rolled.openingBalances.bankAccounts;
  } else if (product === "se") {
    const bankBalances = seBankClosings(results);
    const entries = bankEntries(bankBalances);
    rolledLines = linesFrom(entries, period.start);
    rolled.accounts = ensureAccounts(
      rolled.accounts,
      entries.map((entry) => entry.account),
      product,
    );
    const openingBalances = {};
    if (entries.length > 0)
      openingBalances.bankAccounts = Object.fromEntries(entries.map((entry) => [entry.account, bankBalances[entry.account]]));
    if (rolled.stock) openingBalances.stock = rolled.stock.openingValue;
    setOrDelete(rolled, "openingBalances", Object.keys(openingBalances).length > 0 ? openingBalances : undefined);
  } else if (product === "bst") {
    const openingBalances = bstLedgerClosing(book, results["Debtors & Creditors"] || {});
    if (rolled.stock) openingBalances.stock = rolled.stock.openingValue;
    rolled.openingBalances = openingBalances;
  } else {
    delete rolled.openingBalances;
  }

  return migrateToV5(withAccountsInKeyOrder(withDayDates(rolled)), rolledLines);
}

// Each partner still in the business at the year end opens the next year on
// their closing capital and current accounts; a partner who left is dropped.
function rolledPartners(book, results) {
  const priorEnd = isoDay(book.documentInfo.periodCoveredEnd);
  const accounts = results[PARTNERS_ACCOUNTS] || {};
  return (book.partners || [])
    .filter((partner) => !partner.ceasedDate || isoDay(partner.ceasedDate) > priorEnd)
    .map((partner) => ({
      ...partner,
      capitalOpening: roundPence(accounts[`${partner.partnerID}:closingCapital`] ?? partner.capitalOpening ?? 0),
      currentOpening: roundPence(accounts[`${partner.partnerID}:closingCurrent`] ?? partner.currentOpening ?? 0),
    }));
}

// ── The roll's own check ───────────────────────────────────────────────────

function valuesOf(report) {
  return new Map(report.values.map((entry) => [entry.key, Number(entry.value)]));
}

const OBS = "section/opening-balance-sheet/";
const PBS = "section/published-balance-sheet/";
const TB = "section/trial-balance/";

// Each opening figure the next year prints, against the figure the year
// printed for the same balance. The published trade creditors also carry
// the wages and dividends still owed, which the opening sheet keeps on rows
// of their own outside its printed figures, and the published shareholders'
// funds carry the capital reserves.
function ltdPairs(prior, rolled, priorLines, { accounts }) {
  const at = (map, key) => map.get(key) ?? 0;
  const reserves = buildOpeningBalance(priorLines.filter(isOpeningBalanceLine)).capital_reserves || 0;
  return [
    [`${OBS}tangible-assets-net-book-value`, at(prior, `${PBS}fixed-assets-nbv`)],
    [`${OBS}stock-at-cost`, at(prior, `${PBS}stock`)],
    [`${OBS}trade-debtors`, at(prior, `${PBS}trade-debtors`)],
    // The published overdraft line (E19) also carries the loans and finance
    // leases due within one year (TrialBalance row 41, in credit).
    [
      `${OBS}cash-and-bank-balances`,
      at(prior, `${PBS}cash-at-bank-and-in-hand`) -
        at(prior, `${PBS}bank-overdraft`) -
        at(prior, `${TB}final-loans-and-finance-leases-within-one-year`),
    ],
    [
      `${OBS}trade-creditors`,
      at(prior, `${PBS}trade-creditors`) +
        at(prior, `${TB}final-net-wages-creditor`) +
        at(prior, `${TB}final-other-deductions-from-wages`) +
        at(prior, `${TB}final-dividends-creditor`),
    ],
    [`${OBS}corporation-tax`, at(prior, `${PBS}corporation-tax`) + accounts.corporationTaxCreditor.difference],
    [`${OBS}taxation-and-social-security`, at(prior, `${PBS}taxation-and-social-security`)],
    [`${OBS}directors-loan-account`, at(prior, `${PBS}directors-loan`)],
    [`${OBS}called-up-share-capital`, at(prior, `${PBS}called-up-share-capital`)],
    [
      `${OBS}retained-profit-and-loss-account`,
      at(prior, `${PBS}shareholders-funds`) + accounts.shareholdersFunds.difference - at(prior, `${PBS}called-up-share-capital`) - reserves,
    ],
    [`${OBS}accuracy-check`, 0],
  ].map(([key, expected]) => [key, expected, at(rolled, key)]);
}

const PPL = "section/published-p-l/";

// The retained earnings the opening journal brings forward on 3100, the
// account the roll balances the journal on, against the year's closing
// profit and loss reserve: the reserve it opened on, the profit after tax
// and the dividends the board declared, none of them read off the closing
// balance sheet.
function retainedEarningsPair(prior, priorBook, priorLines, rolledLines, { accounts }) {
  const opening = buildOpeningBalance(priorLines.filter(isOpeningBalanceLine)).retained_earnings || 0;
  const declared = (priorBook.dividends || []).reduce((total, dividend) => total + (dividend.amount || 0), 0);
  const broughtForward = rolledLines
    .filter((line) => isOpeningBalanceLine(line) && line.accountMainID === company("retained-earnings"))
    .reduce((total, line) => total + (line.debitCreditCode === "D" ? -line.amount : line.amount), 0);
  const profitAfterTax = (prior.get(`${PPL}profit-after-tax`) ?? 0) + accounts.profitAfterTax.difference;
  return [`openingJournal.${company("retained-earnings")}`, opening + profitAfterTax - declared, broughtForward];
}

// The opening balances of called up share capital not paid (1500, trial
// balance row 36), provisions for liabilities (2700, row 38), deferred tax
// (row 45) and intangible assets (rows 4 and 5, cost less
// amortisation) against the year's closing rows, debit less credit, for each
// that either side holds.
function registerAccountPairs(prior, rolledLines, { accounts }) {
  return [
    [company("share-capital-not-paid"), ["EJ36"], 0],
    [company("provisions-for-liabilities"), ["EJ38"], 0],
    [company("deferred-tax"), ["EJ45"], -accounts.deferredTaxProvision.difference],
    [company("intangible-assets"), ["EJ4", "EJ5"], 0],
  ]
    .map(([account, cells, difference]) => [
      `openingJournal.${account}`,
      cells.reduce((total, cell) => total + (prior.get(`cell/Financialaccounts.xlsx!TrialBalance!${cell}`) ?? 0), difference),
      openingOn(rolledLines, account),
    ])
    .filter(([, expected, actual]) => Math.abs(expected) >= PENNY || Math.abs(actual) >= PENNY);
}

// The opening balances of prepayments and accrued income and accruals
// and deferred income against the year's closing ones, for each that
// either side holds.
function accrualPairs(priorBook, priorLines, rolledLines) {
  return [company("prepayments-and-accrued-income"), company("accruals-and-deferred-income")]
    .map((account) => [`openingJournal.${account}`, postedClosing(priorBook, priorLines, account), openingOn(rolledLines, account)])
    .filter(([, expected, actual]) => Math.abs(expected) >= PENNY || Math.abs(actual) >= PENNY);
}

// An account's opening journal balance in the rolled lines, debit less credit.
function openingOn(rolledLines, account) {
  return rolledLines
    .filter((line) => isOpeningBalanceLine(line) && String(line.accountMainID) === account)
    .reduce((total, line) => total + (line.debitCreditCode === "D" ? line.amount : -line.amount), 0);
}

// The Self Employed sheets have no balance sheet of their own; what carries
// is each bank sheet's balance, the stock, and the fixed asset schedule's
// cost, depreciation and net book value. A freshly rolled book has no
// movement, so its last month opens on the balance the year closed on.
function sePairs(prior, rolled) {
  const pairs = [];
  for (const file of ["Bank.xlsx", "Cash.xlsx"]) {
    const closing = [...prior.keys()].find((key) => key.startsWith(`cell/${file}!`) && key.endsWith("!A2"));
    const opening = [...rolled.keys()].find((key) => key.startsWith(`cell/${file}!`) && key.endsWith("!A1"));
    if (closing && opening) pairs.push([opening, prior.get(closing), rolled.get(opening)]);
  }
  const stock = "cell/Financialaccounts.xlsx!StockControl!";
  const schedule = "cell/Fixedassets.xlsx!Schedule!";
  const at = (map, key) => map.get(key) ?? 0;
  pairs.push([`${stock}AB6`, at(prior, `${stock}AB30`), at(rolled, `${stock}AB6`)]);
  pairs.push([`${schedule}E57`, at(prior, `${schedule}E1`) - at(prior, `${schedule}W1`), at(rolled, `${schedule}E57`)]);
  pairs.push([`${schedule}F1`, at(prior, `${schedule}J1`) - at(prior, `${schedule}X1`), at(rolled, `${schedule}F1`)]);
  pairs.push([`${schedule}G1`, at(prior, `${schedule}K1`), at(rolled, `${schedule}G1`)]);
  return pairs;
}

// Each continuing partner's opening accounts in the rolled book, against
// the closing accounts the year's report printed for them.
function partnerPairs(prior, rolledBook) {
  const keys = [...prior.keys()];
  const at = (key) => {
    const found = keys.find((name) => name.startsWith("cell/") && name.endsWith(`${PARTNERS_ACCOUNTS}!${key}`));
    return found ? prior.get(found) : 0;
  };
  return (rolledBook.partners || []).flatMap((partner) => [
    [`partners/${partner.partnerID}/capitalOpening`, at(`${partner.partnerID}:closingCapital`), Number(partner.capitalOpening ?? 0)],
    [`partners/${partner.partnerID}/currentOpening`, at(`${partner.partnerID}:closingCurrent`), Number(partner.currentOpening ?? 0)],
  ]);
}

function bstPairs(prior, rolled, priorBook) {
  const dc = "section/debtors-creditors/";
  const at = (map, key) => map.get(key) ?? 0;
  const closing = bstLedgerClosing(priorBook, {
    C3: at(prior, `${dc}owed-by-customers-at-start-of-year`),
    C29: at(prior, `${dc}amount-owed-by-customers`),
    F3: at(prior, `${dc}owed-to-suppliers-at-start-of-year`),
    F29: at(prior, `${dc}amount-owed-to-suppliers`),
  });
  return [
    [`${dc}owed-by-customers-at-start-of-year`, closing.tradeDebtors, at(rolled, `${dc}owed-by-customers-at-start-of-year`)],
    [`${dc}owed-to-suppliers-at-start-of-year`, closing.tradeCreditors, at(rolled, `${dc}owed-to-suppliers-at-start-of-year`)],
    ["section/stock/opening-stock", at(prior, "section/stock/closing-stock"), at(rolled, "section/stock/opening-stock")],
  ];
}

const POOL_CARRIED_FORWARD = {
  bst: "section/fixed-assets/total-written-down-tax-value",
  taxi: "section/fixed-assets/written-down-value-carried-forward",
};
const SMALL_BALANCE_CLAIMED = "cell/SE Short!D85";

// The register's written-down values against what the year's Fixed Assets
// sheet leaves unclaimed: its written-down total less the small balance SE
// Short claims of it. The sheet's total leaves out land, which the register
// keeps, and holds an asset disposed of in the
// year, which the register drops.
function poolPair(product, prior, priorBook, priorLines, rolledBook) {
  const { taxData, scenario } = closingPosition(priorBook, priorLines, product);
  const { additions, held } = SOLE_TRADER_ASSETS_WRITTEN_DOWN[product](scenario, taxData);
  const disposed = ({ asset }) => Boolean(bookAssetOf(asset).disposedDate);
  const sum = (entries) => entries.reduce((total, entry) => total + (entry.writtenDownValue || 0), 0);
  const landKept = sum([...additions.filter((entry) => entry.land), ...held.filter((entry) => isLand(entry.asset) && !disposed(entry))]);
  const disposedOf = sum(held.filter((entry) => !isLand(entry.asset) && disposed(entry)));
  return [
    "fixedAssets.taxWrittenDownValue",
    (prior.get(POOL_CARRIED_FORWARD[product]) ?? 0) - (prior.get(SMALL_BALANCE_CLAIMED) ?? 0) + landKept - disposedOf,
    (rolledBook.fixedAssets || []).reduce((total, asset) => total + (asset.taxWrittenDownValue || 0), 0),
  ];
}

/**
 * The roll's own check: each opening figure the next year's report prints
 * against the closing figure the year's report printed for the same balance,
 * and for the two products that keep only a tax pool, the register's tax
 * written-down value against what the year left unclaimed. The year's published figures carry fractions of a penny the
 * opening journal rounds away, so a figure passes within a penny.
 * @param {Object} params
 * @param {Object} params.priorBook - the year's book
 * @param {Array} params.priorLines - the year's lines
 * @param {Object} params.priorReport - the year's R
 * @param {Object} params.rolledBook - the next year's book
 * @param {Object} params.rolledReport - the next year's R
 * @param {Array} [params.rolledLines] - the next year's lines; a Company roll given them also checks the retained earnings its opening journal brings forward
 * @returns {Array<{key: string, expected: number, actual: number, result: "pass"|"fail"}>}
 */
// The previous year's profit and loss account the next year prints in column
// B, line by line, against the figures the year printed in column F.
const PRIOR_YEAR_COLUMNS = [
  ["B9", "F9"],
  ["B16", "F16"],
  ["B18", "F18"],
  ["B44", "F44"],
  ["B46", "F46"],
  ["B49", "F49"],
  ["B50", "F50"],
  ["B51", "F51"],
  ["B52", "F52"],
  ["B54", "F54"],
];

function priorYearPairs(prior, rolled, { accounts }) {
  const cell = (address) => `cell/Financialaccounts.xlsx!PubP&L!${address}`;
  const difference = {
    F50: accounts.taxOnProfit.difference,
    F51: accounts.profitAfterTax.difference,
    F54: accounts.retainedProfitForTheYear.difference,
  };
  return PRIOR_YEAR_COLUMNS.map(([rolledCell, priorCell]) => [
    cell(rolledCell),
    (prior.get(cell(priorCell)) ?? 0) + (difference[priorCell] ?? 0),
    rolled.get(cell(rolledCell)) ?? 0,
  ]);
}

export function rollForwardChecks({ priorBook, priorLines, priorReport, rolledBook, rolledReport, rolledLines }) {
  const product = productOfBook(priorBook);
  const prior = valuesOf(priorReport);
  const rolled = valuesOf(rolledReport);
  let pairs = [];
  if (product === "ltd") {
    const companyTax = companyTaxOf(priorBook, priorLines, closingPosition(priorBook, priorLines, product));
    pairs = ltdPairs(prior, rolled, priorLines, companyTax);
    if (rolledLines) pairs.push(retainedEarningsPair(prior, priorBook, priorLines, rolledLines, companyTax));
    if (rolledLines) pairs.push(...registerAccountPairs(prior, rolledLines, companyTax));
    if (rolledLines) pairs.push(...accrualPairs(priorBook, priorLines, rolledLines));
    if (rolledBook?.["diya-gl:priorYear"]?.profitAndLoss) pairs.push(...priorYearPairs(prior, rolled, companyTax));
  } else if (product === "se") {
    pairs = sePairs(prior, rolled);
    if (rolledBook && isPartnershipBook(priorBook)) pairs.push(...partnerPairs(prior, rolledBook));
  } else if (product === "bst")
    pairs = [...bstPairs(prior, rolled, priorBook), poolPair(product, prior, priorBook, priorLines, rolledBook)];
  else pairs = [poolPair(product, prior, priorBook, priorLines, rolledBook)];
  return pairs.map(([key, expected, actual]) => ({
    key,
    expected: roundPence(expected) + 0,
    actual: roundPence(actual) + 0,
    result: Math.abs(expected - actual) < 2 * PENNY ? "pass" : "fail",
  }));
}
