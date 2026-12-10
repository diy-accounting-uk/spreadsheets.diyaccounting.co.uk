// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-edits-receipt.js — A purchase read from a receipt photo. The
// reader (the assistant, or the device) fills the line's own fields and says
// how sure it is of each one; the line stays proposed, so no total counts
// it, until the person confirms it, correcting any field on the way. What
// was read and how sure the reader was stay on the line as
// diya-gl:receiptRead.

import { refuseLockedAddition, refuseLockedLine } from "./diya-gl-filings.js";
import { COST_KINDS, costKindAccount } from "./diya-gl-cost-kinds.js";

export const RECEIPT_FIELD = "diya-gl:receiptRead";

/** The fields a reader fills from a receipt, each with its own confidence. */
export const RECEIPT_READ_FIELDS = ["postingDate", "amount", "taxAmount", "detailComment", "documentReference", "costKind"];

// The line fields a confirmation may correct: the read fields on the line,
// and the account.
const CORRECTABLE_LINE_FIELDS = ["postingDate", "amount", "taxAmount", "detailComment", "documentReference", "accountMainID"];

function checkConfidence(confidence) {
  if (confidence === null || typeof confidence !== "object" || Array.isArray(confidence)) {
    throw new Error("addReceiptLine expects confidence as { field: a number from 0 to 1 }");
  }
  for (const [field, value] of Object.entries(confidence)) {
    if (!RECEIPT_READ_FIELDS.includes(field)) {
      throw new Error(`addReceiptLine: "${field}" is not a read field. The read fields are: ${RECEIPT_READ_FIELDS.join(", ")}`);
    }
    if (typeof value !== "number" || !(value >= 0 && value <= 1)) {
      throw new Error(`addReceiptLine expects the confidence in ${field} as a number from 0 to 1, got ${JSON.stringify(value)}`);
    }
  }
}

function checkCostKind(costKind, edit) {
  if (!COST_KINDS.includes(costKind)) {
    throw new Error(`${edit}: "${costKind}" is not a cost kind. The cost kinds are: ${COST_KINDS.join(", ")}`);
  }
}

/**
 * Append a purchase line read from a receipt, unconfirmed: postingStatus
 * proposed, so every total leaves it out until confirmReceiptLine. The line
 * takes its account from the cost kind when it names none.
 * @param {Object} book - parsed book.toml, for its chart
 * @param {Array} lines - the book's current lines.jsonl entries
 * @param {{line: Object, costKind: string, confidence: Object, readBy?: string}} params
 *   - line: the purchase line as read; confidence: how sure the reader is of
 *   each read field, from 0 to 1; readBy: who or what read the receipt
 * @returns {Array} a new lines array with the line appended
 */
export function addReceiptLine(book, lines, params) {
  const { line, costKind, confidence, readBy } = params;
  if (line?.sourceJournalID !== "purchases") {
    throw new Error(`addReceiptLine expects a line with sourceJournalID "purchases", got "${line?.sourceJournalID}"`);
  }
  if (line.postingStatus !== undefined && line.postingStatus !== "proposed") {
    throw new Error(`addReceiptLine refuses a line marked "${line.postingStatus}": a read receipt stays proposed until it is confirmed`);
  }
  checkCostKind(costKind, "addReceiptLine");
  checkConfidence(confidence);
  if (readBy !== undefined && (typeof readBy !== "string" || readBy.trim() === "")) {
    throw new Error("addReceiptLine expects readBy as the name of who or what read the receipt");
  }
  if (lines.some((one) => one.entryNumber === line.entryNumber)) {
    throw new Error(`addReceiptLine refuses ${line.entryNumber}: another line already carries that entryNumber`);
  }
  const accountMainID = line.accountMainID ?? costKindAccount(book, costKind);
  if (accountMainID === undefined) {
    throw new Error(`addReceiptLine: the book's chart has no account for "${costKind}"; name the line's accountMainID`);
  }
  const read = { ...line, accountMainID, postingStatus: "proposed" };
  refuseLockedAddition(book, read, "addReceiptLine");
  return [...lines, { ...read, [RECEIPT_FIELD]: { costKind, confidence, ...(readBy !== undefined && { readBy: readBy.trim() }) } }];
}

/**
 * Confirm a receipt line: the person agrees what was read, with any
 * corrections, and the line is posted, so it reaches the totals. A
 * corrected cost kind moves the line to that kind's account unless the
 * corrections name the account. The fields corrected are listed in the
 * line's diya-gl:receiptRead.corrected; the confidence stays as read.
 * @param {Object} book - parsed book.toml, for its chart and its locks
 * @param {Array} lines - the book's current lines.jsonl entries
 * @param {{entryNumber: string, corrections?: Object}} params - corrections:
 *   new values for postingDate, amount, taxAmount, detailComment,
 *   documentReference, accountMainID or costKind
 * @returns {Array} a new lines array with the line posted
 */
export function confirmReceiptLine(book, lines, params) {
  const { entryNumber, corrections = {} } = params;
  const line = lines.find((one) => one.entryNumber === entryNumber);
  if (!line) throw new Error(`No line carries entryNumber ${entryNumber}`);
  const read = line[RECEIPT_FIELD];
  if (!read) throw new Error(`confirmReceiptLine refuses ${entryNumber}: it was not read from a receipt`);
  if (line.postingStatus !== "proposed") {
    throw new Error(`confirmReceiptLine refuses ${entryNumber}: it is ${line.postingStatus ?? "posted"}, not waiting to be confirmed`);
  }
  const unknown = Object.keys(corrections).filter((field) => field !== "costKind" && !CORRECTABLE_LINE_FIELDS.includes(field));
  if (unknown.length > 0) {
    throw new Error(
      `confirmReceiptLine cannot correct ${unknown.join(", ")}. It corrects: ${[...CORRECTABLE_LINE_FIELDS, "costKind"].join(", ")}`,
    );
  }
  const { costKind = read.costKind, ...lineCorrections } = corrections;
  checkCostKind(costKind, "confirmReceiptLine");
  if (costKind !== read.costKind && lineCorrections.accountMainID === undefined) {
    const accountMainID = costKindAccount(book, costKind);
    if (accountMainID === undefined) {
      throw new Error(`confirmReceiptLine: the book's chart has no account for "${costKind}"; name the accountMainID too`);
    }
    lineCorrections.accountMainID = accountMainID;
  }
  const corrected = [
    ...Object.keys(lineCorrections).filter((field) => lineCorrections[field] !== line[field]),
    ...(costKind !== read.costKind ? ["costKind"] : []),
  ];
  const confirmed = {
    ...line,
    ...lineCorrections,
    postingStatus: "posted",
    [RECEIPT_FIELD]: { ...read, costKind, ...(corrected.length > 0 && { corrected }) },
  };
  refuseLockedLine(book, confirmed, "confirmReceiptLine");
  return lines.map((one) => (one === line ? confirmed : one));
}

export const RECEIPT_LINE_EDITS = { addReceiptLine, confirmReceiptLine };
