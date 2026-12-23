// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// vat-boxes.js — the nine boxes of the VAT return: the words each screen
// prints beside a box's number, and the form its figure takes. Submit holds
// its own list to this one.

import { canonicalForUnit, roundHalfUp } from "../canonical-report-value.js";

/**
 * @typedef {Object} VatReturnBox
 * @property {number} box - the box number, 1 to 9
 * @property {string} name - the box's key in a return's figures, box1 to box9
 * @property {string} label - the words beside the number, without the number
 * @property {boolean} wholePounds - whether the box takes whole pounds
 */

/** @type {ReadonlyArray<Readonly<VatReturnBox>>} */
export const VAT_RETURN_BOXES = Object.freeze(
  [
    "VAT due in the period on sales and other outputs",
    "VAT due in the period on acquisitions of goods made in Northern Ireland from EU member states",
    "Total VAT due",
    "VAT reclaimed in the period on purchases and other inputs (including acquisitions from the EU)",
    "Net VAT to pay to HMRC or reclaim",
    "Total value of sales and all other outputs excluding any VAT",
    "Total value of purchases and all other inputs excluding any VAT",
    "Total value of all supplies of goods and related costs, excluding any VAT, to EU member states",
    "Total value of all acquisitions of goods and related costs, excluding any VAT, from EU member states",
  ].map((label, index) => Object.freeze({ box: index + 1, name: `box${index + 1}`, label, wholePounds: index >= 5 })),
);

/**
 * The box of a number or a key.
 * @param {number|string} box - 1 to 9, "1" to "9" or "box1" to "box9"
 * @returns {Readonly<VatReturnBox>}
 */
export function vatReturnBox(box) {
  const found = VAT_RETURN_BOXES.find((one) => one.name === box || String(one.box) === String(box));
  if (!found) throw new Error(`The VAT return has no box "${box}"`);
  return found;
}

/**
 * A box's figure as a screen prints it: a pound sign and commas, with pence
 * for boxes 1 to 5 and whole pounds for boxes 6 to 9.
 * @param {number|string} box - as vatReturnBox takes it
 * @param {number} value
 * @returns {string} such as "£3,690.00" or "£21,092"
 */
export function formatVatBox(box, value) {
  const { wholePounds } = vatReturnBox(box);
  if (typeof value !== "number" || !Number.isFinite(value)) throw new Error(`Box ${box} has no figure: ${value}`);
  const pence = canonicalForUnit(value.toFixed(10), "money");
  const text = wholePounds ? roundHalfUp(pence, 0) : pence;
  const [, sign, pounds, fraction] = /^(-?)(\d+)(\.\d+)?$/.exec(text);
  return `${sign}£${pounds.replace(/\B(?=(\d{3})+$)/g, ",")}${fraction || ""}`;
}
