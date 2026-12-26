// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// register-in-step.js — the fixed asset register entry of an asset bought in
// the year follows the purchase line that names it. An entry that no purchase
// names is read as an asset held when the year began, so one that its
// purchase leaves behind puts a cost and a year's depreciation in the
// accounts that nobody paid for.

import { accountOfLongCode } from "./account-codes.js";
import { signedAmount } from "./scenario-extractor.js";
import { vatInSheetOf } from "./sheet-vat.js";

const PRODUCT_IDS = { SelfEmployed: "se", Company: "ltd", BasicSoleTrader: "bst", TaxiDriver: "taxi" };
const ASSET_FIELD = "diya-gl:assetID";

const dayOf = (value) => (value instanceof Date ? value.toISOString() : String(value ?? "")).slice(0, 10);
const penceOf = (amount) => Math.round((Number(amount) || 0) * 100);

const productIdOf = (book) => PRODUCT_IDS[book?.entityInformation?.["diya-gl:product"]];

/**
 * The purchases of fixed assets in a book, a cancelled one left out.
 * @param {{book: Object, lines: Array}} state
 * @returns {Array}
 */
export function assetPurchases({ book, lines }) {
  const product = productIdOf(book);
  if (!product) return [];
  const account = accountOfLongCode(product, "fixed-asset-purchases");
  return lines.filter(
    (line) => line.sourceJournalID === "purchases" && String(line.accountMainID) === account && line.postingStatus !== "cancelled",
  );
}

// What the purchases that name each asset say of it: the first day, the cost
// with its VAT, and the cost less the VAT that the business takes back.
function boughtByAsset(state) {
  const bought = new Map();
  const product = productIdOf(state.book);
  if (!product) return bought;
  const vatIn = vatInSheetOf(state.book, product);
  for (const line of assetPurchases(state)) {
    const assetID = line[ASSET_FIELD];
    if (assetID === undefined) continue;
    const sum = bought.get(assetID) ?? { day: line.postingDate, gross: 0, net: 0 };
    const amount = signedAmount(line);
    bought.set(assetID, {
      day: line.postingDate < sum.day ? line.postingDate : sum.day,
      gross: sum.gross + amount,
      net: sum.net + amount - vatIn(line),
    });
  }
  return bought;
}

// The entry with the day and the cost of its purchases now, where it had
// theirs before and the change did not set its own.
function followed(asset, was, before, now) {
  const next = { ...asset };
  if (dayOf(was.acquiredDate) === before.day && dayOf(asset.acquiredDate) === before.day) next.acquiredDate = now.day;
  if (penceOf(asset.cost) === penceOf(was.cost)) {
    const basis = ["net", "gross"].find((one) => penceOf(before[one]) === penceOf(was.cost));
    if (basis) next.cost = penceOf(now[basis]) / 100;
  }
  return penceOf(next.cost) === penceOf(asset.cost) && dayOf(next.acquiredDate) === dayOf(asset.acquiredDate) ? asset : next;
}

/**
 * The state after a change to a book's lines, with its fixed asset register
 * in step with its purchases. An entry goes when the last purchase that names
 * it is deleted or leaves the fixed asset account, and every line that names
 * it stops doing so. An entry that has its purchases' own cost and day takes
 * the new ones. An entry that no purchase named before the change stays as
 * the change left it.
 * @param {{book: Object, lines: Array}} before
 * @param {{book: Object, lines: Array}} after
 * @returns {{book: Object, lines: Array}} after itself when nothing follows
 */
export function withRegisterInStep(before, after) {
  const register = after.book?.fixedAssets;
  if (before.lines === after.lines || !register?.length || !before.book?.fixedAssets?.length) return after;
  const boughtBefore = boughtByAsset(before);
  if (boughtBefore.size === 0) return after;
  const boughtNow = boughtByAsset(after);
  const entryBefore = new Map(before.book.fixedAssets.map((asset) => [asset.assetID, asset]));

  const gone = new Set();
  const fixedAssets = register.flatMap((asset) => {
    const was = entryBefore.get(asset.assetID);
    const bought = boughtBefore.get(asset.assetID);
    if (!was || !bought) return [asset];
    const now = boughtNow.get(asset.assetID);
    if (now) return [followed(asset, was, bought, now)];
    gone.add(asset.assetID);
    return [];
  });
  if (gone.size === 0 && fixedAssets.every((asset, index) => asset === register[index])) return after;
  return {
    book: { ...after.book, fixedAssets },
    lines: after.lines.map((line) => {
      if (!gone.has(line[ASSET_FIELD])) return line;
      const { [ASSET_FIELD]: _gone, ...rest } = line;
      return rest;
    }),
  };
}
