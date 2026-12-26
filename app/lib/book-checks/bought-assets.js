// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// book-checks/bought-assets.js -- the warning on an asset bought in the year
// with no entry on the fixed asset register. The entry is what says that the
// asset is a car, which claims a writing down allowance a year (CAA 2001
// s.104AA and s.38B). A purchase with no entry goes on the equipment rows,
// which claim the annual investment allowance on the whole cost. The Self
// Employed, Company and Basic Sole Trader books run it; the Taxi Driver book
// has a warning of its own, because its purchases claim as cars.
//
// Pure functions only, so the page, the CLI and the MCP server run the same
// rules. A warning never blocks a save.

import { accountOfLongCode } from "../account-codes.js";
import { takesOff } from "../line-direction.js";
import { assetPurchases } from "../register-in-step.js";
import { vatInSheetOf } from "../sheet-vat.js";

const PURCHASES_OF = {
  SelfEmployed: accountOfLongCode("se", "fixed-asset-purchases"),
  Company: accountOfLongCode("ltd", "fixed-asset-purchases"),
  BasicSoleTrader: accountOfLongCode("bst", "fixed-asset-purchases"),
};

const dayOf = (value) => (value instanceof Date ? value.toISOString() : String(value ?? "")).slice(0, 10);
const penceOf = (amount) => Math.round((Number(amount) || 0) * 100);

// Whether the register describes a purchase: an entry that its line names, or
// one with its date and cost. The kind of a car reaches the workbook through
// the name alone, so an entry for a car has to be named.
function describes(asset, line) {
  if (asset.assetID === line["diya-gl:assetID"]) return true;
  return !asset.car && dayOf(asset.acquiredDate) === line.postingDate && penceOf(asset.cost) === penceOf(line.amount);
}

function unregisteredPurchases({ book, lines }) {
  const account = PURCHASES_OF[book?.entityInformation?.["diya-gl:product"]];
  if (account === undefined) return [];
  const reversed = new Set(lines.map((line) => line["diya-gl:reversesEntry"]).filter(Boolean));
  return lines
    .filter(
      (line) =>
        line.sourceJournalID === "purchases" &&
        String(line.accountMainID) === account &&
        !takesOff(line) &&
        !line["diya-gl:reversesEntry"] &&
        !reversed.has(line.entryNumber) &&
        !(book.fixedAssets || []).some((asset) => describes(asset, line)),
    )
    .sort((a, b) => (a.entryNumber < b.entryNumber ? -1 : a.entryNumber > b.entryNumber ? 1 : 0));
}

function boughtAssetWarning(ctx) {
  const offenders = unregisteredPurchases(ctx);
  const warn = offenders.length > 0;
  return {
    id: "book-bought-asset-register",
    tier: "warning",
    label: "Your records say what each asset you bought is",
    result: warn ? "warn" : "pass",
    actual: offenders.length,
    consequence: warn
      ? "Each asset here claims its whole cost this year, as equipment does. A car claims only part of its cost a year, so if one of these is a car, your tax is too low."
      : null,
    offenders: offenders.map((line) => ({
      entryNumber: line.entryNumber,
      postingDate: line.postingDate,
      accountMainID: line.accountMainID,
      detail: line.lineItemComment || line.detailComment || "",
      amount: line.amount,
    })),
    ...(warn && { helper: { id: "book-bought-asset-register", label: "Say what you bought", kind: "asset" } }),
  };
}

// The register's entries that are dated in the year with no purchase behind
// them: none names the entry, and none has its date and cost. An asset under
// a lease has no purchase.
function assetsWithoutPurchase(ctx) {
  const purchases = assetPurchases(ctx);
  const named = new Set(purchases.map((line) => line["diya-gl:assetID"]));
  const { periodCoveredStart, periodCoveredEnd } = ctx.book?.documentInfo ?? {};
  return (ctx.book?.fixedAssets || []).filter((asset) => {
    const day = dayOf(asset.acquiredDate);
    if (!day || day < dayOf(periodCoveredStart) || day > dayOf(periodCoveredEnd)) return false;
    if (asset.leaseID !== undefined || named.has(asset.assetID)) return false;
    return !purchases.some((line) => line.postingDate === day && penceOf(line.amount) === penceOf(asset.cost));
  });
}

function assetWithoutPurchaseWarning(ctx) {
  const offenders = assetsWithoutPurchase(ctx);
  const warn = offenders.length > 0;
  return {
    id: "book-asset-without-purchase",
    tier: "warning",
    label: "Your records have the purchase of each asset that is dated in the year",
    result: warn ? "warn" : "pass",
    actual: offenders.length,
    consequence: warn
      ? "Your records have no purchase for these assets, so the figures can count them as assets that you owned when the year began. That changes your profit and your tax."
      : null,
    offenders: offenders.map((asset) => ({
      entryNumber: asset.assetID,
      postingDate: dayOf(asset.acquiredDate),
      accountMainID: "",
      detail: asset.description || "",
      amount: asset.cost,
    })),
    ...(warn && { helper: { id: "book-asset-without-purchase", label: "Take these assets off", kind: "book" } }),
  };
}

const PRODUCTS_THAT_TAKE_VAT_BACK = { SelfEmployed: "se", Company: "ltd" };

// The purchases of a car, by its register entry, with VAT that the business
// takes back (VAT (Input Tax) Order 1992, article 7).
function carsWithVatTakenBack(ctx) {
  const product = PRODUCTS_THAT_TAKE_VAT_BACK[ctx.book?.entityInformation?.["diya-gl:product"]];
  const cars = new Set((ctx.book?.fixedAssets || []).filter((asset) => asset.car).map((asset) => asset.assetID));
  if (!product || cars.size === 0) return [];
  const vatIn = vatInSheetOf(ctx.book, product);
  return assetPurchases(ctx).filter((line) => cars.has(line["diya-gl:assetID"]) && penceOf(vatIn(line)) > 0);
}

function carVatWarning(ctx) {
  const offenders = carsWithVatTakenBack(ctx);
  const warn = offenders.length > 0;
  return {
    id: "book-car-vat-taken-back",
    tier: "warning",
    label: "Your records take back no VAT on a car",
    result: warn ? "warn" : "pass",
    actual: offenders.length,
    consequence: warn
      ? "You cannot usually take back the VAT on a car. You might be able to when you use the car only for the business and can show that nobody uses it privately, which includes travel between home and work. You might also be able to when it is mainly used as a taxi, for driving instruction or for self-drive hire. If none of these is so, change the line to a VAT code that takes no VAT back."
      : null,
    offenders: offenders.map((line) => ({
      entryNumber: line.entryNumber,
      postingDate: line.postingDate,
      accountMainID: line.accountMainID,
      detail: line.lineItemComment || line.detailComment || "",
      amount: line.amount,
    })),
    ...(warn && { helper: { id: "book-car-vat-taken-back", label: "Check the VAT code", kind: "focus", field: "vat-code" } }),
  };
}

export const BOUGHT_ASSET_WARNINGS = [boughtAssetWarning];
export const CAR_VAT_WARNINGS = [carVatWarning];
export const REGISTER_WARNINGS = [assetWithoutPurchaseWarning];

export const REGISTER_BOOK_HELPERS = {
  "book-asset-without-purchase": {
    offenders: assetsWithoutPurchase,
    buildHelper: (_ctx, offenders) => ({
      title: "Take these assets off",
      summary: "This will take these assets off the fixed asset register. Nothing else moves.",
      changes: offenders.map((asset) => ({
        entryNumber: asset.assetID,
        what: "asset",
        was: `${asset.description || "Asset"} £${asset.cost.toFixed(2)}`,
        becomes: "",
      })),
    }),
    apply: (ctx, offenders) => ({ ...ctx.book, fixedAssets: ctx.book.fixedAssets.filter((asset) => !offenders.includes(asset)) }),
  },
};
