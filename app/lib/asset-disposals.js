// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// Which asset an in-year disposal sells, for the Self Employed and Company
// Schedules, where a disposal's date and proceeds sit on the row of
// the asset it disposes of. The writer and the engine both pair through here,
// so the cells the writer fills and the figures the engine computes describe
// the same sale of the same asset.

import { bookAssetOf } from "./diya-gl-loader.js";

const day = (date) => (date instanceof Date ? date.toISOString().slice(0, 10) : String(date ?? "").slice(0, 10));

// The identifier an asset goes by: its own asset_id, which a purchase of the
// year that is sold in it carries, otherwise the book's fixedAssets entry an
// asset brought forward was read from.
function assetIdOf(opening) {
  return opening.asset_id ?? bookAssetOf(opening)?.assetID;
}

// The day the book's fixedAssets entry says the asset was sold, if it says.
function declaredDisposalDayOf(opening) {
  const disposed = bookAssetOf(opening)?.disposedDate;
  return disposed ? day(disposed) : undefined;
}

/**
 * Pair each in-year disposal with the asset it sells.
 *
 * A disposal whose sale line names an asset (tx.asset_id) takes that asset.
 * One that names none takes an asset whose book entry declares a disposal on
 * the sale's own date, then the next asset still free in the order given.
 * It never takes one of no cost, which is what a pool still holds of assets
 * sold before: there is nothing there to sell.
 * A disposal naming an asset that has no row is left unpaired: putting it on
 * another asset's row would work that asset's balancing allowance out on the
 * wrong cost.
 *
 * @param {Object[]} disposals - the "fs" sale transactions, in book order
 * @param {Object[]} seated - the assets that have a Schedule row, in the order
 *   an unnamed disposal takes them
 * @returns {{ assetOf: Map<Object, Object>, unpaired: Array<{ disposal: Object, reason: "unknownAsset"|"noRow" }> }}
 */
export function pairDisposalsWithAssets(disposals, seated) {
  const assetOf = new Map();
  const claimed = new Set();
  const unpaired = [];
  const claim = (disposal, asset) => {
    assetOf.set(disposal, asset);
    claimed.add(asset);
  };

  const unnamed = [];
  for (const disposal of disposals) {
    if (disposal.asset_id === undefined) {
      unnamed.push(disposal);
      continue;
    }
    const asset = seated.find((candidate) => !claimed.has(candidate) && assetIdOf(candidate) === disposal.asset_id);
    if (asset) claim(disposal, asset);
    else unpaired.push({ disposal, reason: "unknownAsset" });
  }

  const isFree = (candidate) => !claimed.has(candidate) && candidate.cost !== 0;
  const undated = [];
  for (const disposal of unnamed) {
    const asset = seated.find((candidate) => isFree(candidate) && declaredDisposalDayOf(candidate) === day(disposal.date));
    if (asset) claim(disposal, asset);
    else undated.push(disposal);
  }

  for (const disposal of undated) {
    const asset = seated.find(isFree);
    if (asset) claim(disposal, asset);
    else unpaired.push({ disposal, reason: "noRow" });
  }

  // Unpaired disposals keep the order the book gave them.
  unpaired.sort((a, b) => disposals.indexOf(a.disposal) - disposals.indexOf(b.disposal));
  return { assetOf, unpaired };
}
