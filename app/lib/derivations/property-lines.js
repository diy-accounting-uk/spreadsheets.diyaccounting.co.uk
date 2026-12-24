// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// property-lines.js — what the UK and the foreign property answers both ask of
// a line: how much of it is the rent or the cost, and how much is VAT.

import { VAT_RATE } from "../calculators/ltd.js";
import { flatRateSchemeOf } from "../flat-rate-scheme.js";
import { flatRateOf, isStraddlingLine, lineVatMarks, signedAmount } from "../scenario-extractor.js";

const REDUCED_VAT_RATE = 0.05;
const CODES_WITH_VAT = ["S", "R"];

/**
 * The amount of a line that Income Tax counts, for the lines of one book. It
 * follows the trade's lines: a business that is not VAT registered counts the
 * whole amount, because it reclaims no VAT. A registered one counts the amount
 * without the VAT that the line states, or that its code and rate give, and a
 * line with no code is standard rated, as on the VAT return.
 * @param {Object} book - parsed book.toml
 * @returns {(line: Object) => number} unrounded, and negative for a credit note
 */
export function netAmountIn(book) {
  if (book.entityInformation?.["diya-gl:vatRegistered"] !== true) return signedAmount;
  const scheme = flatRateSchemeOf(book);
  return (line) => {
    const gross = signedAmount(line);
    const marks = lineVatMarks(line, flatRateOf(line, scheme, { straddling: isStraddlingLine(line) }));
    if (marks.vat_exempt || marks.flat_rate_purchase) return gross;
    if (marks.stated_vat !== undefined) return gross - marks.stated_vat;
    if (marks.flat_rate_percent !== undefined) return gross * (1 - marks.flat_rate_percent / 100);
    const code = line.taxCode ?? "S";
    if (!CODES_WITH_VAT.includes(code)) return gross;
    const rate = typeof line.taxRate === "number" ? line.taxRate : code === "R" ? REDUCED_VAT_RATE : VAT_RATE;
    return gross / (1 + rate);
  };
}
