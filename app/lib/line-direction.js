// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// line-direction.js — which way a sales or purchases line points. A line's
// amount is never below nil, and its document says whether it adds to its
// journal or takes off it: a credit note alone takes off. Every total of the
// two journals reads the direction here.
//
// A line can state a side as well (debitCreditCode). A sale is a credit and a
// purchase is a debit, so that side says nothing new. The other one can mean a
// refund, or an ordinary sale marked with the side of the bank account it was
// paid into. No figure guesses between them: the line counts as its document
// says, and hasUnclearSide() names it for the person to settle.

const ADDING_SIDE = { sales: "C", purchases: "D" };

/**
 * Whether a sales or purchases line takes off its journal.
 * @param {Object} line - a lines.jsonl entry
 * @returns {boolean}
 */
export function takesOff(line) {
  return line.documentType === "credit-note";
}

/**
 * Whether a sales or purchases line states the side that does not add to its
 * journal, and no credit note says why.
 * @param {Object} line - a lines.jsonl entry
 * @returns {boolean}
 */
export function hasUnclearSide(line) {
  const adding = ADDING_SIDE[line.sourceJournalID];
  return adding !== undefined && line.debitCreditCode !== undefined && line.debitCreditCode !== adding && !takesOff(line);
}
