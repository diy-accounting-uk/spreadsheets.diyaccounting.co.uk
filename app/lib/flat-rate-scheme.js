// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// flat-rate-scheme.js — the VAT Flat Rate Scheme percentage of a book on any
// day. One percentage serves a business that is on the scheme all year. A
// business that joins or leaves during the year, or whose first-year discount
// ends in it, lists the days its percentage changes (diya-gl:vatFlatRatePeriods)
// in place of the one percentage, so a reader that does not know the list finds
// no percentage and refuses the return.

// The lowest percentage HMRC sets is 4%, less the first-year 1% discount, and
// the highest is a limited cost trader's 16.5% (VAT Notice 733 paragraphs 4.4
// and 4.7).
const LOWEST_PERCENT = 3;
const HIGHEST_PERCENT = 16.5;

/** Whether a number is a percentage that HMRC sets for the scheme. */
export function isFlatRatePercent(value) {
  return typeof value === "number" && value >= LOWEST_PERCENT && value <= HIGHEST_PERCENT;
}

const isoOf = (value) => (value instanceof Date ? value.toISOString() : String(value)).slice(0, 10);

/**
 * The scheme a book declares, or null for a book that declares none.
 * @param {Object} book
 * @returns {null|{stated: boolean, percentOn: (date: string|Date) => number}} stated is false for a
 *   scheme with no percentage; percentOn gives 0 on a day the business is not on the scheme
 */
export function flatRateSchemeOf(book) {
  const entity = book?.entityInformation ?? {};
  if (entity["diya-gl:vatFlatRateScheme"] !== true) return null;
  const periods = entity["diya-gl:vatFlatRatePeriods"];
  if (Array.isArray(periods) && periods.length > 0) {
    const dated = periods.map(({ from, percent }) => ({ from: isoOf(from), percent })).sort((a, b) => (a.from < b.from ? -1 : 1));
    return {
      stated: true,
      percentOn: (date) => (dated.findLast((period) => period.from <= isoOf(date)) ?? dated[0]).percent,
    };
  }
  const percent = entity["diya-gl:vatFlatRatePercent"];
  if (typeof percent !== "number" || !(percent > 0)) return { stated: false, percentOn: () => 0 };
  return { stated: true, percentOn: () => percent };
}

/**
 * Whether a month tab's flat rate marker puts the month on the scheme. The
 * sheet compares the marker with 0, and any words count as more than 0.
 */
export function isMarkerSet(marker) {
  if (typeof marker === "number") return marker > 0;
  return marker !== null && marker !== undefined && String(marker).trim() !== "";
}

/**
 * What the flat rate marker of each month tab says of the scheme.
 * @param {Array<{from: string, marker: number|string|null}>} months - each month's first day and the
 *   marker its Sales tab holds, in period order
 * @returns {Object} the entityInformation fields; empty for a business not on the scheme. A marker that is
 *   no percentage HMRC sets declares the scheme and states no percentage, so no VAT return is worked out.
 */
export function flatRateFieldsOfMarkers(months) {
  const read = months.map(({ from, marker }) => ({ from, percent: isMarkerSet(marker) ? Number(marker) : 0 }));
  const set = read.filter(({ percent }) => percent !== 0);
  if (set.length === 0) return {};
  if (!set.every(({ percent }) => isFlatRatePercent(percent))) return { "diya-gl:vatFlatRateScheme": true };
  const changes = read.filter(({ percent }, index) => index === 0 || percent !== read[index - 1].percent);
  return {
    "diya-gl:vatFlatRateScheme": true,
    ...(changes.length > 1 ? { "diya-gl:vatFlatRatePeriods": changes } : { "diya-gl:vatFlatRatePercent": set[0].percent }),
  };
}
