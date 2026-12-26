// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// sheet-vat.js — the VAT that a product's workbook takes in each sale and
// purchase line.

import { PURCHASE_CODE_MAPS } from "./diya-gl-loader.js";
import { flatRateSchemeOf } from "./flat-rate-scheme.js";
import { VAT_RATE, transactionVatRate } from "./product-sheets/vat-rate.js";
import { flatRateOf, isStraddlingLine, lineMileage, lineVatMarks, signedAmount } from "./scenario-extractor.js";

/** Whether a line is a purchase that claims miles. */
export const isMileageLog = (line) => line.sourceJournalID === "purchases" && lineMileage(line) !== undefined;

// The VAT the sheet takes in a line, by the marks the writers follow
// (lineVatMarks), which take the Flat Rate Scheme's percentage on the line's
// own day for a business on it.
export function vatInSheetOf(book, product) {
  // The two single-file products enter every sale and purchase with its VAT in it.
  if (product === "bst" || product === "taxi" || book.entityInformation?.["diya-gl:vatRegistered"] !== true) return () => 0;
  const scheme = flatRateSchemeOf(book);
  const purchaseCodeMap = PURCHASE_CODE_MAPS[product];
  return (line) => {
    if (line.sourceJournalID !== "sales" && line.sourceJournalID !== "purchases") return 0;
    // The Company's Purchases sheet takes VAT off a mileage claim; Self Employed's does not.
    if (isMileageLog(line) && product !== "ltd") return 0;
    const marks = lineVatMarks(line, flatRateOf(line, scheme, { purchaseCodeMap, straddling: isStraddlingLine(line) }));
    if (line["diya-gl:loanID"] !== undefined) return 0;
    const rate = transactionVatRate({ ...marks, amount: signedAmount(line) }, VAT_RATE);
    return (signedAmount(line) * rate) / (1 + rate);
  };
}
