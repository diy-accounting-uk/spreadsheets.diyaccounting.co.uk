// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-loader.js — Load diya-gl book.toml + lines.jsonl and convert
// to the scenario format that product modules' cellWrites() expect.

import { parse as parseTOML } from "smol-toml";
import { readFileSync, existsSync } from "fs";
import { join, resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { taxYearFileName } from "./tax-year.js";
import {
  BST_PURCHASE_CODE_MAP,
  SE_PURCHASE_CODE_MAP,
  LTD_PURCHASE_CODE_MAP,
  LTD_SALES_CODE_MAP,
  TAXI_PURCHASE_CODE_MAP,
  resolveBstPurchaseCodeMap,
  TAXI_SALES_ACCOUNT,
  TAXI_OTHER_INCOME_ACCOUNT,
  BST_SALES_ACCOUNTS,
  SE_BANK_ACCOUNTS,
  MONTH_NAMES,
  filterBst,
  filterAdvanced,
  filterFull,
  buildGrouped,
  seDrawingsFromDividends,
  buildOpeningBalance,
  computeGrossSales,
  computeSpreadsheetNetSales,
  splitStraddlingLines,
  deriveStraddlingEntries,
  signedAmount,
  writtenOffBadDebtsNet,
  studentLoanOf,
  payslipFiguresOf,
  netOfLineVat,
} from "./scenario-extractor.js";
import { propertyAccount } from "./property-accounts.js";
import { flatRateSchemeOf } from "./flat-rate-scheme.js";
import { totalBusinessMiles, calculateMileageAllowance, FIXTURE_CAR_MILEAGE_RATES } from "./tax/mileage.js";
import { compareLines } from "./diya-gl-canonical.js";
import { tagEntry, entryOf } from "./entry-attribution.js";
import { memberNominalValue, registerNominalValue } from "./share-nominal.js";
import { migrateToV4 } from "./diya-gl-v4.js";
import { postedLines } from "./posting-status.js";
import { linesTheYearCounts } from "./year-lines.js";
import { VAT_RATE } from "./product-sheets/vat-rate.js";
import { inYearJournalRows, journalAnalysisAmounts } from "./journal-accounts.js";
import { payrollSetOffsByMonth } from "./posting-rules.js";
import { leaseOnBalanceSheet } from "./leases.js";
import { withLoanYearEndLines } from "./loans.js";
import { MATCH_FIELD, pence, settledPence } from "./diya-gl-match.js";

// The Taxi Driver masters keep their own chart of accounts (fuel at 5100,
// fixed assets at 7000, ...), so filtering by BST_PURCHASE_CODE_MAP -- built
// for the Basic Sole Trader chart -- drops every taxi purchase account
// BST_PURCHASE_CODE_MAP has no entry for, interest, bank charges, other
// expenses and fixed assets among them. This mirrors filterBst() with the
// taxi chart's own map instead.
function filterTaxi(lines) {
  return lines.filter((line) => {
    if (line.sourceJournalID === "sales") return BST_SALES_ACCOUNTS.has(line.accountMainID);
    if (line.sourceJournalID === "purchases") return TAXI_PURCHASE_CODE_MAP[line.accountMainID] !== undefined;
    return false;
  });
}

// filterBst (scenario-extractor.js) is hardcoded to BST_PURCHASE_CODE_MAP --
// the same problem filterTaxi above works around for the Taxi chart, mirrored
// here for a BST book whose own declared chart resolves to a different map.
function filterBstChart(lines, purchaseCodeMap) {
  return lines.filter((line) => {
    if (line.sourceJournalID === "sales") return BST_SALES_ACCOUNTS.has(line.accountMainID);
    if (line.sourceJournalID === "purchases") return purchaseCodeMap[line.accountMainID] !== undefined;
    return false;
  });
}

// Each scenario.opening_fixed_assets entry against the book.fixedAssets entry
// it was read from, kept beside the scenario rather than on it so the
// scenario's own shape stays what the writer and the fixtures expect.
const BOOK_ASSET_OF = new WeakMap();

/**
 * The book.fixedAssets entry a scenario.opening_fixed_assets entry was read
 * from, or undefined for one diyaGlToScenario did not build.
 * @param {Object} opening - one of scenario.opening_fixed_assets
 * @returns {Object|undefined}
 */
export function bookAssetOf(opening) {
  return BOOK_ASSET_OF.get(opening);
}

// A car, a van, or a purpose-built taxi, is a fact the book states on its
// fixedAssets entry, never one read off a description. The purchase line that buys the
// asset names it by diya-gl:assetID, so the transaction made from that line
// carries the statement and the writer and the calculator put the asset on
// the rows the workbook gives it: the Cars rows for a car, which claims the
// main rate and never the annual investment allowance, the Vans & Lorries rows
// for a van on the Basic Sole Trader workbook, and the plant block for a taxi
// on the Taxi Driver workbook.
//
// The Self Employed and Basic Sole Trader workbooks and the Company Schedule
// have Cars rows. The Taxi Driver workbook sends every purchase to its
// vehicles block at the main rate, which is right for a car, and has a plant
// block that a purpose-built taxi (a hackney carriage, which is not a car
// under CAA 2001 s.268A) can claim the annual investment allowance on.
function assertStatedAssetClass(asset, statement, classRequired) {
  const missing = asset.class === undefined && !classRequired;
  if (asset.class !== "motorVehicles" && !missing) {
    throw new Error(`Fixed asset ${asset.assetID} is ${statement}, so its class is motorVehicles, not "${asset.class}"`);
  }
}

function assertStatedAssetKinds(fixedAssets, product) {
  const classRequired = product === "se" || product === "ltd";
  for (const asset of fixedAssets || []) {
    if (asset.car && asset.purposeBuiltTaxi) {
      throw new Error(`Fixed asset ${asset.assetID} is marked both a car and a purpose-built taxi`);
    }
    if (asset.van && (asset.car || asset.purposeBuiltTaxi)) {
      throw new Error(`Fixed asset ${asset.assetID} is marked a van and also a ${asset.car ? "car" : "purpose-built taxi"}`);
    }
    if (asset.car) assertStatedAssetClass(asset, "a car", classRequired);
    if (asset.van) assertStatedAssetClass(asset, "a van", classRequired);
    if (asset.purposeBuiltTaxi) {
      if (product !== "taxi") {
        throw new Error(
          `Fixed asset ${asset.assetID} is marked a purpose-built taxi, which only the Taxi Driver workbook has a plant block for`,
        );
      }
      assertStatedAssetClass(asset, "a purpose-built taxi", classRequired);
    }
  }
}

// The fixedAssets entries a purchase line can state a kind, a pool or a
// private use share for, land among them, by assetID.
function statedAssetsByID(fixedAssets) {
  return new Map(
    (fixedAssets || [])
      .filter(
        (asset) =>
          asset.car ||
          asset.van ||
          asset.purposeBuiltTaxi ||
          asset.class === "landBuildings" ||
          asset.capitalAllowancePool === "special" ||
          asset.privateUseProportion > 0,
      )
      .map((asset) => [asset.assetID, asset]),
  );
}

function markStatedPurchases(purchasesByMonth, lines, fixedAssets, product) {
  const stated = statedAssetsByID(fixedAssets);
  if (stated.size === 0) return;
  const assetIDByEntry = new Map(
    lines.filter((line) => line["diya-gl:assetID"]).map((line) => [line.entryNumber, line["diya-gl:assetID"]]),
  );
  for (const transactions of Object.values(purchasesByMonth)) {
    for (const transaction of transactions) {
      const asset = transaction.code === "fa" ? stated.get(assetIDByEntry.get(entryOf(transaction))) : undefined;
      if (product === "ltd" && asset?.capitalAllowancePool === "special") transaction.pool = "special";
      if (!asset?.car) {
        if (product === "se" && asset?.class === "landBuildings") transaction.asset_class = "land";
        else if (product === "se" && asset?.privateUseProportion > 0) transaction.private_use = asset.privateUseProportion;
        continue;
      }
      transaction.asset_class = "car";
      if (product === "se" && asset.capitalAllowancePool === "special") transaction.pool = "special";
      if (!(asset.privateUseProportion > 0)) continue;
      if (product === "ltd") {
        throw new Error(`Fixed asset ${asset.assetID} is a car with a private use share, which the Company Schedule writer does not carry`);
      }
      if (!asset.singleAssetPool) {
        throw new Error(
          `Fixed asset ${asset.assetID} states privateUseProportion without singleAssetPool; a privately used asset is its own pool`,
        );
      }
      transaction.private_use = asset.privateUseProportion;
      transaction.single_asset_pool = true;
    }
  }
}

// A Company sale on 4006 naming an intangible register asset with
// diya-gl:assetID is that asset's disposal proceeds. The Intangibles sheet
// takes the disposal, so the Schedule pairs the sale with no tangible asset.
function markIntangibleDisposals(salesByMonth, lines, intangibleAssets) {
  const intangible = new Set((intangibleAssets || []).map((asset) => asset.assetID));
  if (intangible.size === 0) return;
  const naming = new Set(lines.filter((line) => intangible.has(line["diya-gl:assetID"])).map((line) => line.entryNumber));
  for (const transactions of Object.values(salesByMonth || {})) {
    for (const transaction of transactions) {
      if (transaction.code === "fs" && naming.has(entryOf(transaction))) transaction.intangible_disposal = true;
    }
  }
}

// A Self Employed or Company sale on 4006 naming a fixedAssets entry with
// diya-gl:assetID is the disposal of that asset, so the Schedule puts its
// date and proceeds on that asset's row. An asset bought in the same year is
// on the row of the purchase that names it, so that purchase carries the name.
function markAssetDisposals(salesByMonth, purchasesByMonth, lines, fixedAssets) {
  const declared = new Set((fixedAssets || []).map((asset) => asset.assetID));
  if (declared.size === 0) return;
  const assetIDByEntry = new Map(
    lines.filter((line) => declared.has(line["diya-gl:assetID"])).map((line) => [line.entryNumber, line["diya-gl:assetID"]]),
  );
  const sold = new Set();
  for (const transactions of Object.values(salesByMonth || {})) {
    for (const transaction of transactions) {
      const assetID = transaction.code === "fs" ? assetIDByEntry.get(entryOf(transaction)) : undefined;
      if (assetID === undefined) continue;
      transaction.asset_id = assetID;
      sold.add(assetID);
    }
  }
  for (const transactions of Object.values(purchasesByMonth || {})) {
    for (const transaction of transactions) {
      const assetID = transaction.code === "fa" ? assetIDByEntry.get(entryOf(transaction)) : undefined;
      if (sold.has(assetID)) transaction.asset_id = assetID;
    }
  }
}

// A Company purchase line whose fixedAssets entry states its own depreciation
// rate depreciates at that rate, on its entry's class block of the Schedule,
// as an asset brought forward with a rate of its own does. Land goes on its own
// block, which claims no capital allowance. Any other purchase whose
// entry states no rate stays on the New Plant & Machinery rows at the plant
// rate, where the writer puts every purchase.
function markRatedPurchases(purchasesByMonth, lines, fixedAssets) {
  const rated = new Map(
    (fixedAssets || [])
      .filter((asset) => asset.depreciationRate !== undefined || asset.class === "landBuildings")
      .map((asset) => [asset.assetID, asset]),
  );
  if (rated.size === 0) return;
  const assetIDByEntry = new Map(
    lines.filter((line) => line["diya-gl:assetID"]).map((line) => [line.entryNumber, line["diya-gl:assetID"]]),
  );
  for (const transactions of Object.values(purchasesByMonth)) {
    for (const transaction of transactions) {
      const asset = transaction.code === "fa" ? rated.get(assetIDByEntry.get(entryOf(transaction))) : undefined;
      if (!asset) continue;
      const category = ASSET_CLASS_TO_CATEGORY[asset.class];
      if (!category) {
        throw new Error(`Fixed asset ${asset.assetID} declares class "${asset.class}", which the Schedule has no category for`);
      }
      transaction.asset_category = category;
      if (asset.depreciationRate !== undefined) transaction.depreciation_rate = asset.depreciationRate;
    }
  }
}

// A loan's arrangement fee is exempt from VAT (VATA 1994 Sch 9 Group 5,
// VATFIN3000), whatever tax code its purchase line carries: the Purchases
// sheet takes it gross with no input VAT.
function markExemptLoanFees(purchasesByMonth, lines) {
  const fees = new Set(lines.filter((line) => line["diya-gl:loanID"] !== undefined).map((line) => line.entryNumber));
  if (fees.size === 0) return;
  for (const transactions of Object.values(purchasesByMonth)) {
    for (const transaction of transactions) if (fees.has(entryOf(transaction))) transaction.vat_exempt = true;
  }
}

// What the bank books as received for a sale or paid for a purchase, which the
// Company and Self Employed month tabs hold beside the invoice: the amount a bank line's
// confirmed match names, and otherwise a bank line that quotes the invoice's own
// reference and name on or after its day. A bank line with a confirmed match
// settles only what the match names.
function markSettledAmounts(journal, lines, { journalID, bankCode, debitCreditCode }) {
  const settled = settledPence(lines);
  const quoted = new Map();
  const quoteKey = (line) => JSON.stringify([line.documentReference, line.detailComment]);
  for (const line of lines) {
    if (line.sourceJournalID !== "bank" || line["diya-gl:bankCode"] !== bankCode || line.debitCreditCode !== debitCreditCode) continue;
    if (!line.documentReference || line[MATCH_FIELD]?.state === "confirmed") continue;
    if (!quoted.has(quoteKey(line))) quoted.set(quoteKey(line), []);
    quoted.get(quoteKey(line)).push({ day: line.postingDate, left: pence(line.amount) });
  }
  const received = new Map();
  for (const line of lines) {
    if (line.sourceJournalID !== journalID || line.documentType !== "invoice") continue;
    const owed = pence(line.amount);
    let paid = Math.min(owed, settled.get(line.entryNumber) || 0);
    for (const quote of quoted.get(quoteKey(line)) || []) {
      if (quote.day < line.postingDate) continue;
      const taken = Math.min(owed - paid, quote.left);
      quote.left -= taken;
      paid += taken;
    }
    if (paid > 0) received.set(line.entryNumber, paid / 100);
  }
  for (const transactions of Object.values(journal)) {
    for (const transaction of transactions) {
      const amount = received.get(entryOf(transaction));
      if (amount !== undefined && transaction.received === undefined) transaction.received = amount;
    }
  }
}

// The Fixed Assets Schedule's asset-class blocks, keyed by the book's own
// class enum. land and plant/fixtures only exist on the Ltd Schedule; SE's
// Schedule carries motor and computer alone and throws on the other three,
// which is a real limit of that sheet, not a gap in this mapping.
const ASSET_CLASS_TO_CATEGORY = {
  landBuildings: "land",
  plantMachinery: "plant",
  fixturesFittings: "fixtures",
  computerTechnology: "computer",
  motorVehicles: "motor",
};

// A named debtor or creditor balance, in cellWrites' own field names.
function ledgerListing(entries, timing, nameField) {
  return (entries || [])
    .filter((entry) => entry.timing === timing)
    .map((entry) => ({ [nameField]: entry.counterparty, invoice: entry.invoice, amount: entry.amount }));
}

/**
 * Parse an ISO 8601 duration offset like "+P3M", "-P1Y", "+P1Y3M".
 * Returns { years, months } (signed).
 */
export function parseOffset(offset) {
  if (!offset) return { years: 0, months: 0 };
  const sign = offset.startsWith("-") ? -1 : 1;
  const body = offset.replace(/^[+-]/, "");
  const match = body.match(/^P(?:(\d+)Y)?(?:(\d+)M)?$/);
  if (!match) throw new Error(`Invalid offset: "${offset}". Use ISO 8601 duration like +P1Y, -P3M, +P1Y3M`);
  return { years: sign * parseInt(match[1] || "0", 10), months: sign * parseInt(match[2] || "0", 10) };
}

/**
 * Shift a YYYY-MM-DD date string by the given year/month offset.
 */
export function shiftDate(dateStr, offset) {
  const [y, m, d] = dateStr.split("-").map(Number);
  let newMonth = m + offset.months;
  let newYear = y + offset.years;
  while (newMonth > 12) {
    newMonth -= 12;
    newYear++;
  }
  while (newMonth < 1) {
    newMonth += 12;
    newYear--;
  }
  const maxDay = new Date(newYear, newMonth, 0).getDate();
  const newDay = Math.min(d, maxDay);
  return `${newYear}-${String(newMonth).padStart(2, "0")}-${String(newDay).padStart(2, "0")}`;
}

/**
 * Apply a date offset to all lines (shifts postingDate, and the VAT period
 * end a straddling line names). The period a return covers is fixed against
 * the posting it holds, so it travels with it; left where it was, a shifted
 * line would name a period the book's own accounting year no longer sits
 * beside.
 */
export function applyOffset(lines, offsetStr) {
  if (!offsetStr) return lines;
  const offset = parseOffset(offsetStr);
  if (offset.years === 0 && offset.months === 0) return lines;
  return lines.map((line) => {
    const shifted = { ...line, postingDate: shiftDate(line.postingDate, offset) };
    if (line["diya-gl:vatPeriodEnd"]) shifted["diya-gl:vatPeriodEnd"] = shiftDate(line["diya-gl:vatPeriodEnd"], offset);
    return shifted;
  });
}

/**
 * Load diya-gl data from a directory.
 * @param {string} dataDir - path to directory containing book.toml and lines.jsonl
 * @param {string} [offset] - ISO 8601 duration offset like "+P3M", "-P1Y"
 * @returns {{ book: Object, lines: Array }}
 */
export function loadDiyaGlData(dataDir, offset) {
  return parseDiyaGlData(readFileSync(join(dataDir, "book.toml"), "utf-8"), readFileSync(join(dataDir, "lines.jsonl"), "utf-8"), offset);
}

/**
 * The same two files as text, for a caller that fetched them rather than read
 * them off a disk.
 * @param {string} bookToml - the contents of book.toml
 * @param {string} linesRaw - the contents of lines.jsonl
 * @param {string} [offset] - ISO 8601 duration offset like "+P3M", "-P1Y"
 * @returns {{ book: Object, lines: Array }}
 */
export function parseDiyaGlData(bookToml, linesRaw, offset) {
  const { book, lines } = readDiyaGlFiles(bookToml, linesRaw, offset);
  return migrateToV4(book, lines);
}

/**
 * The two files as they were saved, in the format they were written as, for
 * a caller that validates a book against its own schema version before it
 * becomes v4.
 * @param {string} bookToml - the contents of book.toml
 * @param {string} linesRaw - the contents of lines.jsonl
 * @param {string} [offset] - ISO 8601 duration offset like "+P3M", "-P1Y"
 * @returns {{ book: Object, lines: Array }}
 */
export function readDiyaGlFiles(bookToml, linesRaw, offset) {
  const book = parseTOML(bookToml);

  let lines = linesRaw
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line));

  if (offset) {
    lines = applyOffset(lines, offset);
    // The period has to travel with the postings, or the book would claim a
    // period its own lines no longer sit in.
    const parsed = parseOffset(offset);
    const info = book.documentInfo || {};
    for (const key of ["periodCoveredStart", "periodCoveredEnd"]) {
      if (info[key]) info[key] = new Date(shiftDate(new Date(info[key]).toISOString().slice(0, 10), parsed));
    }
    // So do the dates the registers count months from.
    const registerDates = { hpAgreements: "startDate", leases: "commencementDate", loans: "startDate" };
    for (const [register, key] of Object.entries(registerDates)) {
      for (const entry of book[register] || []) {
        if (entry[key]) entry[key] = shiftDate(new Date(entry[key]).toISOString().slice(0, 10), parsed);
      }
    }
  }

  return { book, lines };
}

const PRODUCT_FILTERS = {
  bst: filterBst,
  taxi: filterTaxi,
  se: filterAdvanced,
  ltd: filterFull,
};

export const PURCHASE_CODE_MAPS = {
  bst: BST_PURCHASE_CODE_MAP,
  taxi: TAXI_PURCHASE_CODE_MAP,
  se: SE_PURCHASE_CODE_MAP,
  ltd: LTD_PURCHASE_CODE_MAP,
};

/**
 * Convert diya-gl data to a scenario object compatible with product cellWrites().
 * @param {Object} book - parsed book.toml
 * @param {Array} lines - parsed lines.jsonl entries
 * @param {string} product - 'bst' | 'taxi' | 'se' | 'ltd'
 * @returns {Object} scenario object
 */
// The VAT Flat Rate Scheme a VAT-registered Self Employed or Company book
// declares, or null: a book that declares the scheme and states no percentage
// carries the book-vat-flat-rate-percent warning and is written as a standard
// rated business.
function writtenFlatRateScheme(book, product) {
  if (product !== "se" && product !== "ltd") return null;
  if (book.entityInformation?.["diya-gl:vatRegistered"] !== true) return null;
  const scheme = flatRateSchemeOf(book);
  return scheme?.stated ? scheme : null;
}

// The percentage of each month tab, in period order: the marker the tab holds.
function flatRateByMonth(book, scheme) {
  const start = new Date(book.documentInfo.periodCoveredStart);
  return Array.from({ length: 12 }, (_, index) =>
    scheme.percentOn(index === 0 ? start : new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + index, 1))),
  );
}

export function diyaGlToScenario(book, everyLine, product) {
  const bookLines = linesTheYearCounts(book, everyLine);
  // A Company book's loans add the year end's amortised cost journals.
  const allLines = product === "ltd" ? withLoanYearEndLines(book, bookLines) : bookLines;
  // A proposed or cancelled line stays in the book and reaches no figure.
  const lines = postedLines(allLines);
  const filter = PRODUCT_FILTERS[product];
  if (!filter) throw new Error(`Unknown product: ${product}`);

  const purchaseCodeMap = product === "bst" ? resolveBstPurchaseCodeMap(book) : PURCHASE_CODE_MAPS[product];
  const flatRateScheme = writtenFlatRateScheme(book, product);
  // A line carrying diya-gl:vatPeriodEnd belongs to a VAT return period
  // either side of the accounting year. It reaches Vat.xlsx's own entry
  // sheets and no journal, so the year's own figures are built from the rest
  // (the same split extract-scenarios.js makes on the master). Vat.xlsx is the
  // trade's, so a property line stays out of it.
  const { yearLines, straddlingLines: allStraddlingLines } = splitStraddlingLines(lines);
  const straddlingLines = allStraddlingLines.filter((line) => !propertyAccount(line.accountMainID));
  let filteredLines = product === "bst" ? filterBstChart(yearLines, purchaseCodeMap) : filter(yearLines);
  if (product === "se") filteredLines = seDrawingsFromDividends(filteredLines);
  // buildGrouped below writes each month's rows to the sheet in whatever
  // relative order filteredLines carries them in, so a Basic Sole Trader
  // row's position on the tab -- and the entry number extractBstTransactions
  // (xlsx-exporter.js) assigns from that position -- depends on the order
  // the caller happened to hand lines in, not on any fact of the line
  // itself. extractBstTransactions numbers a line from its row on the
  // sheet (sales rows first, then purchases, each in row order), so the
  // entryNumber it wrote already records that native order. Sorting by
  // sourceJournalID then entryNumber before writing puts every line back
  // on the row it started on, so a workbook survives a write-then-re-
  // extract cycle byte for byte. compareLines() only breaks a tie between
  // two lines that share an entryNumber (a book with no workbook history
  // of its own, where entryNumber is absent or repeated).
  //
  // Taxi has no such row-position dependency -- a day's row comes from its
  // date, not from arrival order -- but two lines sharing a day join into
  // one C cell in whatever order taxi.js's cellWrites() meets them, so the
  // same sort keeps a Taxi day's joined names in entry order too.
  if (product === "bst" || product === "taxi") {
    filteredLines = [...filteredLines].sort((a, b) => {
      if (a.sourceJournalID !== b.sourceJournalID) return a.sourceJournalID < b.sourceJournalID ? -1 : 1;
      const aEntry = a.entryNumber;
      const bEntry = b.entryNumber;
      if (aEntry !== bEntry) {
        if (aEntry === undefined) return -1;
        if (bEntry === undefined) return 1;
        return aEntry < bEntry ? -1 : 1;
      }
      return compareLines(a, b);
    });
  }
  // Every product whose cellWrites fills a mileage column takes the miles,
  // and only the Taxi Driver package takes a sales line's (see the note on
  // buildGrouped's carriesMileage setting). Ltd keeps mileage on
  // expensesform.xlsx, which its journal writer does not post to.
  const carriesMileage = product === "taxi" ? "all" : product === "ltd" ? "none" : "claims";
  // Only the Basic Sole Trader Sales and Purchases tabs keep the free-text
  // receipt-record column (bst.js writes tx.payment into it); Taxi's own D
  // column is its expense code letter, and SE/Ltd settle a line through a
  // separate Bank.xlsx/Cash.xlsx journal entry rather than a flag on the
  // sales/purchases row itself.
  const carriesPaymentLabels = product === "bst";
  // Every check that reads scenario.metadata.vat_registered treats an
  // absent value as VAT-registered, so a book that declares itself
  // unregistered has to say so explicitly, not by omission.
  const entity = book.entityInformation || {};
  const vatRegistered = entity["diya-gl:vatRegistered"] === true;
  const grouped = buildGrouped(filteredLines, purchaseCodeMap, {
    carriesSourceFields: true,
    carriesMileage,
    carriesPaymentLabels,
    marksLineVat: product === "ltd" || product === "se",
    vatRegistered,
    flatRateScheme,
  });
  assertStatedAssetKinds(book.fixedAssets, product);
  if (product === "ltd" || product === "se") markStatedPurchases(grouped.purchases, filteredLines, book.fixedAssets, product);
  if (product === "ltd") markRatedPurchases(grouped.purchases, filteredLines, book.fixedAssets);
  if (product === "ltd") markExemptLoanFees(grouped.purchases, filteredLines);
  if (product === "ltd" || product === "se") {
    markSettledAmounts(grouped.sales, filteredLines, { journalID: "sales", bankCode: "DR", debitCreditCode: "D" });
    markSettledAmounts(grouped.purchases, filteredLines, { journalID: "purchases", bankCode: "CR", debitCreditCode: "C" });
  }
  if (product === "ltd") markIntangibleDisposals(grouped.sales, filteredLines, book.intangibleAssets);
  if (product === "se" || product === "ltd") markAssetDisposals(grouped.sales, grouped.purchases, filteredLines, book.fixedAssets);

  // Compute expected values
  const salesLines = filteredLines.filter((l) => l.sourceJournalID === "sales");
  const purchaseLines = filteredLines.filter((l) => l.sourceJournalID === "purchases");

  let totalSales;
  // A Taxi Driver book's 4001 lines are other business income, never a fare:
  // the P&L keeps them on their own row (B24) apart from turnover (B5), so
  // computeGrossSales over every sales line -- which BST's one turnover
  // account can take -- would fold a grant into the fares figure and leave
  // nothing for the other-income checks to anchor against.
  let taxiOtherIncomeLines = [];
  if (product === "bst") {
    totalSales = computeGrossSales(salesLines);
  } else if (product === "taxi") {
    totalSales = computeGrossSales(salesLines.filter((l) => l.accountMainID === TAXI_SALES_ACCOUNT));
    taxiOtherIncomeLines = salesLines.filter((l) => l.accountMainID === TAXI_OTHER_INCOME_ACCOUNT);
  } else {
    // SE/Ltd: net sales for turnover accounts only. The sheet's own analysis
    // columns take each line's VAT off it; a business the book declares
    // unregistered never charged VAT, so its invoiced total is its net.
    const TURNOVER_ACCOUNTS =
      product === "ltd" ? new Set(["4000", "4001", "4002", "4003", "4004"]) : new Set(["4000", "4001", "4002", "4003"]);
    const turnoverLines = salesLines.filter((l) => TURNOVER_ACCOUNTS.has(l.accountMainID));
    totalSales = vatRegistered
      ? computeSpreadsheetNetSales(turnoverLines)
      : Math.round(turnoverLines.reduce((sum, l) => sum + signedAmount(l), 0));
    // A Company's in-year journals on the turnover accounts reach turnover
    // with no VAT in them.
    if (product === "ltd") {
      const journalTurnover = inYearJournalRows(allLines)
        .filter((row) => TURNOVER_ACCOUNTS.has(row.account))
        .reduce((sum, row) => sum + row.credit - row.debit, 0);
      totalSales = Math.round(totalSales + journalTurnover);
    }
  }

  // Compute expense totals by code.
  const byCode = {};
  const netByCode = {};
  const bookRate = vatRegistered ? VAT_RATE : 0;
  const netOf = (l) => netOfLineVat(l, bookRate);
  purchaseLines.forEach((l) => {
    const code = purchaseCodeMap[l.accountMainID];
    if (!code) return;
    byCode[code] = (byCode[code] || 0) + signedAmount(l);
    netByCode[code] = (netByCode[code] || 0) + netOf(l);
  });

  // Build metadata from book.toml
  const metadata = {
    name: entity.organizationIdentifier || "Unknown",
    description: entity.organizationDescription || "",
    product,
    tax_regime: product === "ltd" ? "ltd" : "se",
    vat_registered: vatRegistered,
    ...(flatRateScheme ? { vat_flat_rate_by_month: flatRateByMonth(book, flatRateScheme) } : {}),
  };

  const business = {
    name: entity.organizationIdentifier || "",
    description: entity.organizationDescription || "",
  };
  if (entity.organizationAddressLine) business.address = entity.organizationAddressLine;
  if (entity.organizationTown) business.town = entity.organizationTown;
  if (entity.organizationPostcode) business.postcode = entity.organizationPostcode;
  if (entity.taxRegistrationNumber) business.utr = entity.taxRegistrationNumber;
  if (entity["diya-gl:vatNumber"]) business.vat_number = entity["diya-gl:vatNumber"];
  if (entity["diya-gl:companyNumber"]) business.company_number = entity["diya-gl:companyNumber"];
  if (entity.organizationTelephone) business.phone = entity.organizationTelephone;
  // The number of companies associated with this one divides both marginal
  // relief limits, so a company that has associates and whose book cannot
  // say so is charged too little tax. The book states the count beside the
  // corporation tax rates it divides, which is where the published v2 schema
  // declares it. A count of none is left out of the block here because the
  // extractor leaves it out of its fixtures too, and Admin!P14 carries a
  // missing count as zero either way.
  const associatedCompanies = book.tax?.corporationTax?.associatedCompanies;
  if (associatedCompanies) business.associated_companies = associatedCompanies;
  // The framework the accounts follow; deferred tax is recognised under
  // FRS 102 Section 1A only. Absent means FRS 105.
  const accountsFramework = book.entityInformation?.["diya-gl:accountsFramework"];
  if (accountsFramework) business.accounts_framework = accountsFramework;
  // The exempt distributions the company received. They are never taxed, but
  // they raise augmented profits, which is what the marginal relief limits
  // are tested against, so a book that receives them and cannot say so claims
  // relief it is not due. Left out when there are none, for the same reason.
  const frankedInvestmentIncome = book.tax?.corporationTax?.frankedInvestmentIncome;
  if (frankedInvestmentIncome) business.franked_investment_income = frankedInvestmentIncome;

  // Build expected values
  const expected = { total_sales: totalSales };
  if (taxiOtherIncomeLines.length > 0) expected.total_other_income = computeGrossSales(taxiOtherIncomeLines);
  const mileageLines = carriesMileage === "all" ? filteredLines : filteredLines.filter((l) => l.sourceJournalID === "purchases");
  const businessMiles = carriesMileage === "none" ? 0 : totalBusinessMiles(mileageLines);
  if (businessMiles) expected.total_mileage = businessMiles;

  if (product === "bst") {
    // A mileage-log line buys nothing: BST's own package prices it from the
    // whole year's business miles rather than the amount the book states for
    // one entry, the same way the recalculated sheet and the JS calculator
    // both do, so it is left out of this total and priced here instead. A
    // master line that feeds more than one package can carry a different
    // true price in each -- a taxi package sees the fare days' miles too, and
    // bands the same entry's miles differently -- so trusting the book's own
    // amount here would tie this figure to whichever package the line was
    // priced for.
    const bstByCode = {};
    purchaseLines
      .filter((l) => !(l.measurableUnitOfMeasure === "miles" && typeof l.measurableQuantity === "number"))
      .forEach((l) => {
        const code = purchaseCodeMap[l.accountMainID];
        if (code) bstByCode[code] = (bstByCode[code] || 0) + signedAmount(l);
      });
    if (businessMiles) bstByCode.m = (bstByCode.m || 0) + calculateMileageAllowance(businessMiles, FIXTURE_CAR_MILEAGE_RATES);

    const stockPurchases = bstByCode.s || 0;
    const openingStock = book.stock?.openingValue ?? 0;
    const closingStock = book.stock?.closingValue ?? 0;
    const stockAdj = openingStock - closingStock;
    const coS = stockPurchases + stockAdj;
    const directCosts = bstByCode.d || 0;
    const grossProfit = totalSales - coS - directCosts;
    const expenseCodes = ["e", "p", "r", "g", "m", "t", "a", "l", "b", "i", "o"];
    const totalExpenses = expenseCodes.reduce((s, c) => s + (bstByCode[c] || 0), 0);
    const netProfit = grossProfit - totalExpenses;
    expected.gross_profit = Math.round(grossProfit);
    expected.net_profit = Math.round(netProfit);
    expected.total_premises = Math.round(bstByCode.p || 0);
    expected.total_gen_admin = Math.round(bstByCode.g || 0);
    expected.total_legal = Math.round(bstByCode.l || 0);
  }

  if (product === "se" || product === "ltd") {
    // A mileage-log line buys nothing. The Self Employed Purchases sheet
    // prices the year's business miles itself (C2 pools them, G2 bands them
    // at the Admin rates) and files the claim under Motor Expenses with no
    // VAT to strip, so the line's own amount is left out of the motoring
    // total and the claim goes in instead -- the same swap the Basic Sole
    // Trader figures make above. Ltd's journal writer fills no mileage
    // column, so its motoring total is the cash it spent and nothing else.
    const cashMotor = purchaseLines
      .filter((l) => !(product === "se" && l.measurableUnitOfMeasure === "miles" && typeof l.measurableQuantity === "number"))
      .filter((l) => purchaseCodeMap[l.accountMainID] === "v")
      .reduce((sum, l) => sum + netOf(l), 0);
    const netOfCode = (code) => netByCode[code] || 0;
    const mileageClaim = product === "se" ? calculateMileageAllowance(businessMiles, FIXTURE_CAR_MILEAGE_RATES) : 0;
    // A Company's in-year journals reach the same expense lines, with no VAT
    // in them: a journal on a purchases account adds its debit less credit, and
    // one on the bad debts account its debit less credit.
    const journalByCode = { sales: {}, purchases: {} };
    if (product === "ltd") {
      for (const { ledger, code, amount } of journalAnalysisAmounts(inYearJournalRows(allLines))) {
        journalByCode[ledger][code] = (journalByCode[ledger][code] || 0) + amount;
      }
    }
    expected.total_motor_net = Math.round(cashMotor + mileageClaim + (journalByCode.purchases.v || 0));
    expected.total_legal_net = Math.round(netOfCode("l") + (journalByCode.purchases.l || 0));
    expected.total_bad_debts_net = Math.round(writtenOffBadDebtsNet(salesLines, bookRate) - (journalByCode.sales.o || 0));
    if (product === "ltd") {
      expected.total_premises_net = Math.round(netOfCode("r") + (journalByCode.purchases.r || 0));
    }
  }

  // The accounting period the book's own dates sit in. cellWrites maps that
  // period onto the target package's own, so a book already exported from a
  // package of the same year end is left where it is.
  const periodStart = book.documentInfo?.periodCoveredStart;
  if (!periodStart) throw new Error("book.toml has no documentInfo.periodCoveredStart, so its accounting period is unknown");

  const scenario = {
    metadata,
    business,
    period_start_month: new Date(periodStart).getUTCMonth() + 1,
    period_start_year: new Date(periodStart).getUTCFullYear(),
    // The book's own accounting period, carried through unshifted: cellWrites
    // moves it onto the target package's own year the same way it moves
    // every other date, when it prints boxes 8 and 9 and the box 68 formula
    // reads it back off the printed cells (Business Details!N27, N32).
    period_covered_start: periodStart,
    period_covered_end: book.documentInfo?.periodCoveredEnd,
    sales: grouped.sales,
    purchases: grouped.purchases,
    expected,
  };

  // Stock, and the named debtor and creditor ledgers, straight off the
  // book's own tables -- cellWrites' opening/closing blocks have nowhere
  // else to read them from, and left unset the sheet keeps its own stale
  // monthly analysis figures instead (see BST's Debtors & Creditors sheet).
  if (book.stock) {
    scenario.stock = { opening: book.stock.openingValue, closing: book.stock.closingValue };
    if (book.stock.materialsPercent !== undefined) scenario.stock.materials_percent = book.stock.materialsPercent;
    if (book.stock.closingSellingPrice !== undefined) scenario.stock.closing_selling_price = book.stock.closingSellingPrice;
  }
  // The disallowable proportions the SA103F boxes are computed from. Without
  // them the calculator adds back only the wholly disallowable pair and
  // charges tax on a larger profit than the package's own sheet does.
  if (book.tax?.selfEmployment) {
    const {
      allowances,
      adjustments,
      basisPeriod,
      lossesBroughtForward,
      consolidatedExpenses: _sentToHmrcAlone,
      ...disallowable
    } = book.tax.selfEmployment;
    if (Object.keys(disallowable).length > 0) scenario.disallowable = disallowable;
    // Losses from earlier years, a stated figure the writer puts on
    // Business Details!D50.
    if (lossesBroughtForward !== undefined) scenario.losses_brought_forward = lossesBroughtForward;
    // The basis period record (SA103F boxes 68, 69 and 73.3): copied
    // verbatim, since every figure in it is a stated amount the writer puts
    // straight onto its Business Details cell.
    if (basisPeriod) scenario.basis_period = { ...basisPeriod };
    // The annual SA103F figures the trader states by hand, keyed by HMRC's
    // own field names: the writer puts each on its SE Full box and the
    // derivation files it from there.
    if (allowances) {
      const { structuredBuildingAllowance, enhancedStructuredBuildingAllowance, ...restAllowances } = allowances;
      if (Object.keys(restAllowances).length > 0) scenario.annual_allowances = { ...restAllowances };
      // Structures and Buildings Allowance claims are inputs the Schedule's
      // own SBA block computes the year's allowance from, not a stated
      // figure, so they carry as claims rather than joining annual_allowances.
      const sbaClaims = [
        ...(structuredBuildingAllowance || []).map((claim) => ({ ...claim, enhanced: false })),
        ...(enhancedStructuredBuildingAllowance || []).map((claim) => ({ ...claim, enhanced: true })),
      ];
      if (sbaClaims.length > 0) scenario.sba_claims = sbaClaims;
    }
    if (adjustments) scenario.annual_adjustments = { ...adjustments };
  }
  if (book.debtors) {
    scenario.opening_debtors = ledgerListing(book.debtors, "opening", "customer");
    scenario.closing_debtors = ledgerListing(book.debtors, "closing", "customer");
  }
  if (book.creditors) {
    scenario.opening_creditors = ledgerListing(book.creditors, "opening", "supplier");
    scenario.closing_creditors = ledgerListing(book.creditors, "closing", "supplier");
  }

  // Bank (SE/Ltd only) — flatten from { account: { month: [txs] } } to { month: [txs] }
  // with tx.account field so cellWrites can route to Bank vs Cash sheets
  if (Object.keys(grouped.bank).length > 0) {
    const flatBank = {};
    for (const [acctId, months] of Object.entries(grouped.bank)) {
      for (const [month, txs] of Object.entries(months)) {
        if (!flatBank[month]) flatBank[month] = [];
        for (const tx of txs) {
          flatBank[month].push(tagEntry({ ...tx, account: acctId }, entryOf(tx)));
        }
      }
    }
    scenario.bank = flatBank;
  }

  // Payroll (SE/Ltd only) — group by month
  const payrollLines = filteredLines.filter((l) => l.sourceJournalID === "payroll");
  if (payrollLines.length > 0) {
    // The tax code is a standing fact about the employee, which the book
    // states once on the employees table and the payslip row carries in its
    // own Tax Code column. A payroll line names its employee by id or by
    // name: the Payslips row is keyed by name, so a book exported from a
    // package carries no id on the line to look one up by.
    const taxCodeByEmployee = new Map();
    for (const employee of book.employees || []) {
      if (!employee.taxCode) continue;
      taxCodeByEmployee.set(employee.employeeID, employee.taxCode);
      taxCodeByEmployee.set(employee.name, employee.taxCode);
    }
    // Sorted by entryNumber, the same key buildPayroll (scenario-extractor.js)
    // sorts a month's entries by -- a book read back from a package carries
    // no entryNumber the account-code canonicalisation could have reordered
    // by, so this is a no-op there and only matters reading a diya-gl book
    // straight off disk.
    const sortedPayrollLines = [...payrollLines].sort((a, b) =>
      a.entryNumber < b.entryNumber ? -1 : a.entryNumber > b.entryNumber ? 1 : 0,
    );
    const payrollByMonth = {};
    for (const line of sortedPayrollLines) {
      const month = MONTH_NAMES[new Date(line.postingDate + "T00:00:00Z").getUTCMonth()];
      if (!payrollByMonth[month]) payrollByMonth[month] = [];
      payrollByMonth[month].push(
        tagEntry(
          {
            date: line.postingDate,
            name: line.detailComment,
            grossPay: line["diya-gl:grossPay"] || line.amount,
            incomeTax: line["diya-gl:incomeTax"] || 0,
            employeeNI: line["diya-gl:employeeNI"] || 0,
            employerNI: line["diya-gl:employerNI"] || 0,
            netPay: line["diya-gl:netPay"] || 0,
            ...studentLoanOf(line),
            ...payslipFiguresOf(line),
            employeeID: line["diya-gl:employeeID"] || "",
            taxCode: taxCodeByEmployee.get(line["diya-gl:employeeID"]) || taxCodeByEmployee.get(line.detailComment) || "",
            accountMainID: line.accountMainID,
            reference: line.documentReference,
          },
          line.entryNumber,
        ),
      );
    }
    scenario.payroll = payrollByMonth;
  }

  // Opening journal → scenario.opening_balance for Ltd
  if (product === "ltd" || product === "se") {
    const openingBalance = buildOpeningBalance(filteredLines);
    if (Object.keys(openingBalance).length > 0) scenario.opening_balance = openingBalance;
  }

  // A Company book's in-year journal lines that post, for the workbook's
  // Journals sheet.
  if (product === "ltd") {
    const journals = inYearJournalRows(allLines);
    if (journals.length > 0) scenario.journals = journals;
  }

  // The payroll's Employer Payment Summaries: whether the business recovers
  // statutory pay under Small Employers' Relief and, for a company, what each
  // month sets off against PAYE.
  if ((product === "ltd" || product === "se") && (book.employerPaymentSummaries || []).length > 0) {
    scenario.small_employers_relief = book.employerPaymentSummaries.some((summary) => summary.smallEmployersRelief === true);
    if (product === "ltd") scenario.payroll_set_offs = payrollSetOffsByMonth(book, allLines);
  }

  // The Basic Sole Trader has no opening journal. Its Debtors & Creditors
  // sheet takes the two "Owed start year" figures straight, and the book
  // states them on the same openingBalances table the export reads them back
  // from, so the writer takes them from there rather than re-totalling the
  // named ledgers the sheet has no room for.
  if (product === "bst" && book.openingBalances) {
    const openingBalance = {};
    if (book.openingBalances.tradeDebtors !== undefined) openingBalance.trade_debtors = book.openingBalances.tradeDebtors;
    if (book.openingBalances.tradeCreditors !== undefined) openingBalance.trade_creditors = book.openingBalances.tradeCreditors;
    if (Object.keys(openingBalance).length > 0) scenario.opening_balance = openingBalance;
  }

  // Fixed assets held at the opening balance sheet date (Schedule.xlsx,
  // SE and Ltd both). book.fixedAssets also carries assets bought during
  // the year, which reach the Schedule through their own "fa"-coded
  // purchase line instead (see the "New" rows below), so an asset a
  // purchase line already claims by diya-gl:assetID is excluded here --
  // counting it in both places would enter it on the Schedule twice.
  if (product === "se" || product === "ltd") {
    const purchasedAssetIDs = new Set(purchaseLines.map((l) => l["diya-gl:assetID"]).filter(Boolean));
    const openingFixedAssets = (book.fixedAssets || [])
      .filter((asset) => !purchasedAssetIDs.has(asset.assetID))
      .map((asset) => {
        const category = ASSET_CLASS_TO_CATEGORY[asset.class];
        if (!category) {
          throw new Error(`Fixed asset ${asset.assetID} declares class "${asset.class}", which the Schedule has no category for`);
        }
        const opening = { category, description: asset.description, cost: asset.cost, acc_dep: asset.accumulatedDepreciation };
        // Land claims no capital allowance, and the Self Employed Schedule's
        // Land & Property rows carry no allowance column to hold one.
        if (product === "se" && category === "land" && asset.taxWrittenDownValue > 0) {
          throw new Error(
            `Fixed asset ${asset.assetID} states a tax written-down value on class "landBuildings", which claims no capital allowance`,
          );
        }
        if (asset.taxWrittenDownValue !== undefined) opening.tax_wdv = asset.taxWrittenDownValue;
        if (asset.depreciationRate !== undefined) opening.depreciation_rate = asset.depreciationRate;
        if (asset.impairment !== undefined) opening.impairment = asset.impairment;
        if (asset.leaseID !== undefined) opening.lease_id = asset.leaseID;
        if (asset.capitalAllowancePool === "special") opening.pool = "special";
        if (asset.car) opening.car = true;
        if (asset.van) opening.van = true;
        // A single asset pool is a fact the book states, never one the loader
        // infers: private use puts an asset in its own pool (CAA 2001 s.206),
        // so a private use share without the marker is a contradiction. The
        // Schedule claims nothing on land, so it has no use for either there. The
        // Company Schedule has a private use column (M) on its car rows, and
        // its writer does not fill it, so the loader refuses the share
        // instead of dropping it.
        if (asset.singleAssetPool || asset.privateUseProportion > 0) {
          if (product !== "se") {
            throw new Error(
              `Fixed asset ${asset.assetID} states a single asset pool or private use, which the Company Schedule writer does not carry`,
            );
          }
          if (category === "land") {
            throw new Error(
              `Fixed asset ${asset.assetID} states a single asset pool or private use on class "${asset.class}", on which the Schedule claims no capital allowance`,
            );
          }
          if (!asset.singleAssetPool) {
            throw new Error(
              `Fixed asset ${asset.assetID} states privateUseProportion without singleAssetPool; a privately used asset is its own pool`,
            );
          }
          opening.single_asset_pool = true;
          if (asset.privateUseProportion > 0) opening.private_use = asset.privateUseProportion;
        }
        BOOK_ASSET_OF.set(opening, asset);
        return opening;
      });
    if (openingFixedAssets.length > 0) scenario.opening_fixed_assets = openingFixedAssets;
  }

  // The single-file products' Fixed Assets sheet has a section for the assets
  // held when the year began. Theirs is a register of cost and tax written
  // down value alone, and a class is optional on it.
  if (product === "bst" || product === "taxi") {
    const day = (date) => (date instanceof Date ? date.toISOString().slice(0, 10) : String(date ?? "").slice(0, 10));
    const boughtInYear = new Set(purchaseLines.map((line) => line["diya-gl:assetID"]).filter(Boolean));
    const held = (book.fixedAssets || []).filter(
      (asset) =>
        !boughtInYear.has(asset.assetID) &&
        (asset.acquiredDate
          ? day(asset.acquiredDate) < day(book.documentInfo?.periodCoveredStart)
          : asset.taxWrittenDownValue !== undefined),
    );
    if (held.length > 0) {
      scenario.opening_fixed_assets = held.map((asset) => {
        const opening = { category: ASSET_CLASS_TO_CATEGORY[asset.class] ?? "plant", description: asset.description, cost: asset.cost };
        if (asset.acquiredDate) opening.date = day(asset.acquiredDate);
        if (asset.taxWrittenDownValue !== undefined) opening.tax_wdv = asset.taxWrittenDownValue;
        if (asset.car) opening.car = true;
        if (asset.van) opening.van = true;
        if (asset.purposeBuiltTaxi) opening.purpose_built_taxi = true;
        if (asset.capitalAllowancePool === "special") opening.special_rate = true;
        if (asset.privateUseProportion > 0) opening.private_use = asset.privateUseProportion;
        BOOK_ASSET_OF.set(opening, asset);
        return opening;
      });
    }
  }

  // The lease register (Fixedassets.xlsx Leases, Ltd only), each lease on the
  // balance sheet or off it as leaseOnBalanceSheet decides.
  if (product === "ltd" && book.leases?.length > 0) {
    const paymentsAYear = { monthly: 12, quarterly: 4, annually: 1 };
    const { periodCoveredStart, periodCoveredEnd } = book.documentInfo || {};
    const day = (date) => (date instanceof Date ? date.toISOString().slice(0, 10) : String(date ?? "").slice(0, 10));
    const inYear = (date) => day(date) >= day(periodCoveredStart) && day(date) <= day(periodCoveredEnd);
    scenario.leases = book.leases.map((lease) => ({
      id: lease.leaseID,
      description: lease.description,
      asset_class: ASSET_CLASS_TO_CATEGORY[lease.assetClass] ?? lease.assetClass,
      commencement: day(lease.commencementDate),
      term_months: lease.termMonths,
      payment: lease.payment,
      payments_a_year: paymentsAYear[lease.paymentFrequency] ?? 0,
      advance: lease.paymentTiming === "advance",
      rate: lease.discountRate ?? 0,
      initial_direct_costs: lease.initialDirectCosts ?? 0,
      on_balance_sheet: leaseOnBalanceSheet(book, lease),
      commences_in_year: inYear(lease.commencementDate),
      long_funding: lease.longFunding === true,
      ownership_passes: lease.ownershipPasses === true,
    }));
  }

  // The loan register (Fixedassets.xlsx Loans, Ltd only). Its year-end
  // journals reach the Journals sheet with the book's other journals.
  if (product === "ltd" && book.loans?.length > 0) {
    const day = (date) => (date instanceof Date ? date.toISOString().slice(0, 10) : String(date ?? "").slice(0, 10));
    const paymentsAYear = { monthly: 12, quarterly: 4, annually: 1 };
    scenario.loans = book.loans.map((loan) => ({
      id: loan.loanID,
      lender: loan.lender,
      principal: loan.principal,
      arrangement_fees: loan.arrangementFees ?? 0,
      start: day(loan.startDate),
      term_months: loan.termMonths,
      annual_rate: loan.annualRate,
      repayment: loan.repayment,
      payments_a_year: paymentsAYear[loan.paymentFrequency],
    }));
  }

  // The intangible asset register (Fixedassets.xlsx Intangibles, Ltd only).
  if (product === "ltd" && book.intangibleAssets?.length > 0) {
    scenario.intangible_assets = book.intangibleAssets.map((asset) => {
      const entry = { id: asset.assetID, description: asset.description, kind: asset.kind, acquired: asset.acquiredDate, cost: asset.cost };
      entry.acc_amort = asset.accumulatedAmortisation || 0;
      if (asset.usefulLifeYears !== undefined) entry.life = asset.usefulLifeYears;
      if (asset.disposedDate) entry.disposed = asset.disposedDate;
      if (asset.disposalProceeds !== undefined) entry.proceeds = asset.disposalProceeds;
      return entry;
    });
  }

  // The previous year's profit and loss account (OpenAccounts E43 to E84, Ltd only).
  const priorYearProfitAndLoss = book["diya-gl:priorYear"]?.profitAndLoss;
  if (product === "ltd" && priorYearProfitAndLoss && Object.keys(priorYearProfitAndLoss).length > 0) {
    scenario.prior_year_profit_and_loss = { ...priorYearProfitAndLoss };
  }

  // Hire purchase agreements (Fixedassets.xlsx HPfinance sheet, SE and Ltd).
  if ((product === "se" || product === "ltd") && book.hpAgreements?.length > 0) {
    scenario.hp_agreements = book.hpAgreements.map((agreement) => ({
      date: agreement.startDate,
      finance_company: agreement.financeCompany,
      reference: agreement.agreementID,
      amount_financed: agreement.amountFinanced,
      admin_charges: agreement.adminCharges,
      total_interest: agreement.totalInterest,
      months: agreement.termMonths,
      supplier: agreement.supplier,
    }));
  }

  // The VAT periods either side of the accounting year (Vat.xlsx's S/P entry
  // sheet pairs, SE and Ltd). deriveStraddlingEntries reads the period label
  // off each line's own diya-gl:vatPeriodEnd against the book's accounting
  // period, which is what the scenario TOML states literally, so a book and
  // the TOML extracted from the same master reach buildVatinterface and
  // vatReturnBoxes with the same entries.
  if (product === "se" || product === "ltd") {
    const periodEnd = book.documentInfo?.periodCoveredEnd;
    if (straddlingLines.length > 0 && !periodEnd) {
      throw new Error("book.toml has no documentInfo.periodCoveredEnd, so a straddling VAT period cannot be placed either side of it");
    }
    const from = new Date(periodStart);
    const to = new Date(periodEnd);
    const sales = deriveStraddlingEntries(straddlingLines, "sales", "customer", from, to, flatRateScheme);
    const purchases = deriveStraddlingEntries(straddlingLines, "purchases", "supplier", from, to, flatRateScheme);
    if (sales.length > 0) scenario.vat_straddling_sales = sales;
    if (purchases.length > 0) scenario.vat_straddling_purchases = purchases;
  }

  // The charges register, the register of members and the board's dividend
  // minute (Companysecretary.xlsx, Ltd only).
  if (product === "ltd" && book.charges?.length > 0) {
    scenario.charges = book.charges.map((charge) => ({
      date: charge.chargeDate,
      asset: charge.description,
      valuation: charge.valuation,
      holder: charge.holder,
      terms: charge.terms,
      board_meeting: charge.boardMeetingDate,
    }));
  }
  // The officers Companies House knows about, which is not the payroll: the
  // book's directors table names a secretary and a non-executive director
  // the company never pays through PAYE, and without this they would reach
  // no register at all.
  if (product === "ltd" && book.directors?.length > 0) {
    scenario.directors = book.directors.map((director) => {
      const officer = { name: director.name, role: director.role };
      if (director.appointed !== undefined) officer.appointed = director.appointed;
      if (director.resigned !== undefined) officer.resigned = director.resigned;
      if (director.shares !== undefined) officer.shares = director.shares;
      return officer;
    });
  }
  if (product === "ltd" && book.members?.length > 0) {
    scenario.members = book.members.map((member) => {
      const entry = { name: member.name, shares: member.shares, nominal_value: memberNominalValue(member, book) };
      if (member.acquiredDate !== undefined) entry.acquired = member.acquiredDate;
      if (member.amountUnpaid !== undefined) entry.amount_unpaid = member.amountUnpaid;
      return entry;
    });
    registerNominalValue(scenario.members.map((member) => member.nominal_value));
  }
  // The Board Minute sheet has one meeting date and one declared figure, so
  // a book with more than one dividend voucher still reaches the sheet as
  // one minute: the total across every voucher declared, dated the first
  // voucher's own board meeting. A second or later voucher's own meeting
  // date has nowhere on that one sheet to go.
  if (product === "ltd" && book.dividends?.length > 0) {
    const declared = book.dividends.reduce((total, dividend) => total + dividend.amount, 0);
    scenario.dividend = { board_meeting: book.dividends[0].boardMeetingDate, declared };
  }

  // A purchase coded f capitalises out of the profit and loss account, and
  // earns its capital allowance only once the same asset is registered on the
  // Fixed Assets schedule. The scenario extractor derives the BST and Taxi
  // additions from those purchases, and this path derives them by the same
  // rule, so a package built from exported data claims what a package built
  // from the fixture claims. Without it the two single-file writers fall back
  // to scenario-loader's own derivation, which has only the supplier name to
  // put in both the description and the reference column. The SE and Ltd
  // schedules are written from their own asset journals, so neither derives
  // its additions from the purchase journal.
  if (product === "bst" || product === "taxi") {
    const statedAssets = statedAssetsByID(book.fixedAssets);
    const additions = purchaseLines
      .filter((l) => purchaseCodeMap[l.accountMainID] === "f")
      .map((l) => {
        const addition = {
          date: l.postingDate,
          description: l.lineItemComment || "",
          reference: l.documentReference || "",
          cost: l.amount,
        };
        const stated = statedAssets.get(l["diya-gl:assetID"]);
        if (ASSET_CLASS_TO_CATEGORY[stated?.class] === "land") addition.category = "land";
        if (stated?.car) addition.car = true;
        if (stated?.capitalAllowancePool === "special") addition.special_rate = true;
        if (stated?.van) addition.van = true;
        if (stated?.purposeBuiltTaxi) addition.purpose_built_taxi = true;
        if (stated && stated.privateUseProportion > 0) addition.private_use = stated.privateUseProportion;
        return tagEntry(addition, l.entryNumber);
      });
    if (additions.length > 0) {
      scenario.fixed_asset_additions = additions;
      expected.fixed_asset_cost = additions.reduce((total, asset) => total + asset.cost, 0);
    }
  }

  // Employees from book.toml
  // Bank statement balances, one per account and day.
  if (book["diya-gl:statementBalances"]) {
    scenario.statement_balances = Object.entries(book["diya-gl:statementBalances"]).flatMap(([account, entries]) =>
      entries.map((entry) => ({ account, date: entry.date, balance: entry.balance })),
    );
  }

  // The payroll writers read the scenario's niNumber, the name the scenario
  // TOMLs use; a book carries the number as nationalInsuranceNumber.
  if (book.employees) {
    scenario.employees = book.employees.map((employee) =>
      employee.nationalInsuranceNumber ? { ...employee, niNumber: employee.nationalInsuranceNumber } : employee,
    );
  }

  return scenario;
}

function taxYearNameForBook(book, taxRegime) {
  const periodCoveredEnd = book?.documentInfo?.periodCoveredEnd;
  if (!periodCoveredEnd) {
    throw new Error("book has no documentInfo.periodCoveredEnd, so no tax-year file can be chosen for its depreciation table");
  }
  return taxYearFileName(new Date(periodCoveredEnd), taxRegime);
}

function checkedTaxYearFile(taxYearData, taxYearName) {
  if (!taxYearData.depreciation) {
    throw new Error(`${taxYearName}.toml declares no [depreciation] table`);
  }
  return taxYearData;
}

/**
 * The depreciation table for a book's own accounting period. book.toml
 * carries no depreciation rates at all, so unlike the rest of
 * extractTaxDataFromBook's fields this cannot be bridged from book.tax --
 * it is read from the app/data/<year>.toml file the period falls in, the
 * same file --years names and the page's loadTaxDataForBook resolves via
 * taxYearFileName, so a --data extraction and a --years run agree.
 *
 * With the files supplied by the caller (loadTaxYearFilesFor) nothing is read
 * from disk. Without them the path to app/data is resolved from
 * import.meta.url lazily, on the first call, rather than at module load: this
 * module is bundled into the books page (diya-gl-engine.js re-exports
 * diyaGlToScenario from it), where url and path are stubs that throw when
 * called, and a module-scope call would run for every importer.
 * The previous financial year's small profits rate comes off the same file
 * for the same reason: a book states the rates of its own year, and a period
 * that reaches back over 1 April charges its earlier days at the year
 * before's rate, which no book carries.
 *
 * @param {Object} book - parsed book.toml
 * @param {"se"|"ltd"} taxRegime
 * @param {Object} [yearFiles] - the parsed tax-year files by regime, from loadTaxYearFilesFor
 * @returns {Object} the parsed tax-year file
 */
function taxYearFileForBook(book, taxRegime, yearFiles) {
  const taxYearName = taxYearNameForBook(book, taxRegime);
  if (yearFiles) {
    if (!yearFiles[taxRegime]) throw new Error(`no ${taxRegime} tax-year file was supplied for ${taxYearName}.toml`);
    return checkedTaxYearFile(yearFiles[taxRegime], taxYearName);
  }
  const taxDataDir = resolve(dirname(fileURLToPath(import.meta.url)), "..", "data");
  const taxYearPath = resolve(taxDataDir, `${taxYearName}.toml`);
  if (!existsSync(taxYearPath)) {
    throw new Error(`no tax-year file covers ${book.documentInfo.periodCoveredEnd} (looked for ${taxYearName}.toml)`);
  }
  return checkedTaxYearFile(parseTOML(readFileSync(taxYearPath, "utf8")), taxYearName);
}

/**
 * The tax-year files extractTaxDataFromBook reads for a book, through a resource loader: the
 * product's own regime and, for a company, the self-employed file as well. A caller with no file
 * system reads them here and hands them to extractTaxDataFromBook.
 *
 * @param {Object} book - parsed book.toml
 * @param {string} product - 'bst' | 'taxi' | 'se' | 'ltd'
 * @param {Object} resources - resource loader
 * @returns {Promise<Object>} the parsed files by regime: { ltd?, se }
 */
export async function loadTaxYearFilesFor(book, product, resources) {
  const files = {};
  for (const regime of product === "ltd" ? ["ltd", "se"] : ["se"]) {
    files[regime] = parseTOML(await resources.readText(`data/${taxYearNameForBook(book, regime)}.toml`));
  }
  return files;
}

/**
 * Extract tax data from book.toml tax section into the format matching app/data/*.toml.
 * Bridges diya-gl field names (camelCase) to tax data field names (snake_case).
 * @param {Object} book - parsed book.toml
 * @param {string} [product] - 'bst' | 'taxi' | 'se' | 'ltd' (optional; defaults to SE key shape)
 * @param {Object} [yearFiles] - the parsed tax-year files by regime from loadTaxYearFilesFor; absent, they are read from app/data
 * @returns {Object} tax data in the same format as app/data/se-YYYY-YYYY.toml or app/data/ltd-YYYY.toml
 */
export function extractTaxDataFromBook(book, product, yearFiles) {
  const tax = book.tax || {};
  const it = tax.incomeTax || {};
  const ni = tax.nationalInsurance || {};
  const ca = tax.capitalAllowances || {};
  const mi = tax.mileage || {};
  const ct = tax.corporationTax || {};

  // A figure the book does not state is the figure of the book's own tax
  // year; a year file that lacks it too refuses the book.
  const taxYearFile = taxYearFileForBook(book, product === "ltd" ? "ltd" : "se", yearFiles);
  const selfEmploymentYearFile = product === "ltd" ? taxYearFileForBook(book, "se", yearFiles) : taxYearFile;
  const taxYearLabel = (taxYearFile.tax_year ?? taxYearFile.financial_year)?.label;
  const stated = (bookValue, yearFile, section, key, bookField) => {
    if (bookValue !== undefined && bookValue !== null) return bookValue;
    const yearValue = yearFile[section]?.[key];
    if (yearValue === undefined) {
      throw new Error(`book.toml states no ${bookField} and the tax-year file for ${taxYearLabel} has no [${section}] ${key}`);
    }
    return yearValue;
  };
  const income = (bookValue, key, bookField) => stated(bookValue, selfEmploymentYearFile, "income_tax", key, `tax.incomeTax.${bookField}`);
  const selfEmployedNi = (bookValue, key, bookField) =>
    stated(bookValue, selfEmploymentYearFile, "national_insurance", key, `tax.nationalInsurance.${bookField}`);
  const regimeStated = (bookValue, section, key, bookField) => stated(bookValue, taxYearFile, section, key, bookField);
  const basicRateLimit = income(it.basicRateLimit, "basic_band_end", "basicRateLimit");

  const class2WeeklyRate = selfEmployedNi(ni.class2WeeklyRate, "class2_weekly_rate", "class2WeeklyRate");

  const baseTaxData = {
    income_tax: {
      personal_allowance: income(it.personalAllowance, "personal_allowance", "personalAllowance"),
      starting_rate: 0,
      basic_rate: income(it.basicRate, "basic_rate", "basicRate"),
      higher_rate: income(it.higherRate, "higher_rate", "higherRate"),
      starter_band_end: 0,
      basic_band_end: basicRateLimit,
      higher_band_start: basicRateLimit + 1,
      higher_band_end: income(it.higherRateLimit, "higher_band_end", "higherRateLimit"),
      additional_rate: income(it.additionalRate, "additional_rate", "additionalRate"),
      personal_allowance_taper_threshold: income(
        it.personalAllowanceTaperThreshold,
        "personal_allowance_taper_threshold",
        "personalAllowanceTaperThreshold",
      ),
    },
    national_insurance: {
      // Class 2 and Class 4 are the self-employed rates; a book with no
      // employees at all (a sole trader with no payroll) declares only
      // these and none of the class1* employer/employee fields, so the
      // class1* fields are never a fallback for them.
      class2_rate: class2WeeklyRate,
      class2_weekly_rate: class2WeeklyRate,
      class2_small_profits_threshold: selfEmployedNi(
        ni.class2SmallProfitsThreshold,
        "class2_small_profits_threshold",
        "class2SmallProfitsThreshold",
      ),
      class4_lower_rate: selfEmployedNi(ni.class4MainRate, "class4_lower_rate", "class4MainRate"),
      class4_lower_limit: selfEmployedNi(ni.class4LowerProfits, "class4_lower_limit", "class4LowerProfits"),
      class4_upper_rate: selfEmployedNi(ni.class4UpperRate, "class4_upper_rate", "class4UpperRate"),
      class4_upper_limit: selfEmployedNi(ni.class4UpperProfits, "class4_upper_limit", "class4UpperProfits"),
    },
    mileage: {
      higher_rate_limit: regimeStated(undefined, "mileage", "higher_rate_limit", "mileage.higher_rate_limit"),
      higher_rate_pence: regimeStated(mi.carFirst10000, "mileage", "higher_rate_pence", "tax.mileage.carFirst10000"),
      lower_rate_start: regimeStated(undefined, "mileage", "lower_rate_start", "mileage.lower_rate_start"),
      lower_rate_pence: regimeStated(mi.carOver10000, "mileage", "lower_rate_pence", "tax.mileage.carOver10000"),
    },
    vat: {
      registration_threshold: regimeStated(undefined, "vat", "registration_threshold", "vat.registration_threshold"),
      standard_rate: regimeStated(undefined, "vat", "standard_rate", "vat.standard_rate"),
    },
  };

  const annualInvestmentAllowance = regimeStated(
    ca.annualInvestmentAllowance ? ca.annualInvestmentAllowance / 1000000 : undefined,
    "capital_allowances",
    "annual_investment_allowance",
    "tax.capitalAllowances.annualInvestmentAllowance",
  );
  const capitalAllowance = (bookValue, key, bookField) =>
    regimeStated(bookValue, "capital_allowances", key, `tax.capitalAllowances.${bookField}`);

  // Capital allowances differ by regime: Ltd has main/special rates and full expensing;
  // SE (and other regimes) use a single writing_down_allowance rate.
  if (product === "ltd") {
    baseTaxData.capital_allowances = {
      annual_investment_allowance: annualInvestmentAllowance,
      writing_down_allowance_main: capitalAllowance(ca.mainRateWDA, "writing_down_allowance_main", "mainRateWDA"),
      writing_down_allowance_special: capitalAllowance(ca.specialRateWDA, "writing_down_allowance_special", "specialRateWDA"),
      full_expensing_rate: capitalAllowance(ca.firstYearAllowanceRate, "full_expensing_rate", "firstYearAllowanceRate"),
    };
    baseTaxData.corporation_tax = {
      main_rate: regimeStated(ct.mainRate, "corporation_tax", "main_rate", "tax.corporationTax.mainRate"),
      small_profits_rate: regimeStated(ct.smallProfitsRate, "corporation_tax", "small_profits_rate", "tax.corporationTax.smallProfitsRate"),
      small_profits_limit: regimeStated(
        ct.smallProfitsLimit,
        "corporation_tax",
        "small_profits_limit",
        "tax.corporationTax.smallProfitsLimit",
      ),
      main_rate_limit: regimeStated(ct.mainRateThreshold, "corporation_tax", "main_rate_limit", "tax.corporationTax.mainRateThreshold"),
      marginal_relief_fraction: regimeStated(
        undefined,
        "corporation_tax",
        "marginal_relief_fraction",
        "corporation_tax.marginal_relief_fraction",
      ),
    };
  } else {
    // SE/BST/Taxi use a single writing_down_allowance key; the Self Employed
    // schedule and the Taxi Driver car rows also claim a special rate.
    baseTaxData.capital_allowances = {
      annual_investment_allowance: annualInvestmentAllowance,
      writing_down_allowance: capitalAllowance(ca.mainRateWDA, "writing_down_allowance", "mainRateWDA"),
    };
    if (product === "se" || product === "taxi") {
      baseTaxData.capital_allowances.writing_down_allowance_special = capitalAllowance(
        ca.specialRateWDA,
        "writing_down_allowance_special",
        "specialRateWDA",
      );
    }
    if (product === "se") {
      baseTaxData.capital_allowances.structures_and_buildings_allowance = capitalAllowance(
        ca.structuresAndBuildingsAllowance,
        "structures_and_buildings_allowance",
        "structuresAndBuildingsAllowance",
      );
      baseTaxData.capital_allowances.structures_and_buildings_allowance_enhanced = capitalAllowance(
        ca.structuresAndBuildingsAllowanceEnhanced,
        "structures_and_buildings_allowance_enhanced",
        "structuresAndBuildingsAllowanceEnhanced",
      );
    }
  }
  baseTaxData.depreciation = taxYearFile.depreciation;
  if (product === "ltd") {
    baseTaxData.corporation_tax_previous_financial_year = taxYearFile.corporation_tax_previous_financial_year;
    baseTaxData.capital_allowances_previous_financial_year = taxYearFile.capital_allowances_previous_financial_year;
  }

  return baseTaxData;
}
