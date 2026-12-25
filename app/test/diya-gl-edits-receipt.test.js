// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-edits-receipt.test.js — a purchase read from a receipt photo: it
// is added proposed with its cost kind and a confidence for each read field,
// no total counts it, and confirming it (with corrections) posts it.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { validateLines } from "../lib/diya-gl-schema.js";
import { addReceiptLine, confirmReceiptLine, RECEIPT_FIELD } from "../lib/diya-gl-edits-receipt.js";
import { createMethods } from "../lib/mcp/server.js";
import { createSession, loadIntoSession } from "../lib/mcp/diya-gl-tools.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "brickwork-pro", "se-nonvat"));

const read = {
  entryNumber: "RCP-0001",
  sourceJournalID: "purchases",
  postingDate: "2025-06-14",
  amount: 48.2,
  documentType: "receipt",
  documentReference: "SHELL-7781",
  detailComment: "Shell",
  lineItemComment: "Diesel",
  taxCode: "NA",
  taxRate: 0,
};
const confidence = { postingDate: 0.97, amount: 0.91, detailComment: 0.99, documentReference: 0.62, costKind: 0.88 };
const receipt = { line: read, costKind: "Travel and fuel", confidence, readBy: "assistant" };

describe("addReceiptLine", () => {
  it("adds the line proposed, on the cost kind's account, with what was read and how sure the reader was", () => {
    const after = addReceiptLine(book, lines, receipt);
    const line = after.at(-1);
    expect(after).toHaveLength(lines.length + 1);
    expect(line).toMatchObject({ ...read, accountMainID: "motor-expenses", postingStatus: "proposed" });
    expect(line[RECEIPT_FIELD]).toEqual({ costKind: "Travel and fuel", confidence, readBy: "assistant" });
    expect(validateLines(after, book)).toEqual(expect.objectContaining({ valid: true }));
  });

  it("keeps an account the line names", () => {
    const line = addReceiptLine(book, lines, { ...receipt, line: { ...read, accountMainID: "fixed-asset-purchases" } }).at(-1);
    expect(line.accountMainID).toBe("fixed-asset-purchases");
  });

  it("refuses a kind the book's chart has no account for, a word outside the list, and a confidence outside 0 to 1", () => {
    expect(() => addReceiptLine(book, lines, { ...receipt, costKind: "Something else" })).toThrow(
      /the book's chart has no account for "Something else"; name the line's accountMainID/,
    );
    expect(() => addReceiptLine(book, lines, { ...receipt, costKind: "Fuel" })).toThrow(/"Fuel" is not a cost kind/);
    expect(() => addReceiptLine(book, lines, { ...receipt, confidence: { amount: 1.2 } })).toThrow(
      /the confidence in amount as a number from 0 to 1, got 1\.2/,
    );
    expect(() => addReceiptLine(book, lines, { ...receipt, confidence: { lineItemComment: 0.5 } })).toThrow(
      /"lineItemComment" is not a read field/,
    );
  });

  it("refuses a line already posted, a sale, and an entryNumber in use", () => {
    expect(() => addReceiptLine(book, lines, { ...receipt, line: { ...read, postingStatus: "posted" } })).toThrow(
      /refuses a line marked "posted": a read receipt stays proposed/,
    );
    expect(() => addReceiptLine(book, lines, { ...receipt, line: { ...read, sourceJournalID: "sales" } })).toThrow(
      /expects a line with sourceJournalID "purchases", got "sales"/,
    );
    expect(() => addReceiptLine(book, lines, { ...receipt, line: { ...read, entryNumber: "TXN-0009" } })).toThrow(
      /refuses TXN-0009: another line already carries that entryNumber/,
    );
  });
});

describe("confirmReceiptLine", () => {
  const added = addReceiptLine(book, lines, receipt);

  it("posts the line as read when there is nothing to correct", () => {
    const line = confirmReceiptLine(book, added, { entryNumber: "RCP-0001" }).at(-1);
    expect(line.postingStatus).toBe("posted");
    expect(line[RECEIPT_FIELD]).toEqual({ costKind: "Travel and fuel", confidence, readBy: "assistant" });
  });

  it("takes the person's corrections, moves a corrected kind to its account, and lists what was corrected", () => {
    const line = confirmReceiptLine(book, added, {
      entryNumber: "RCP-0001",
      corrections: { amount: 42.8, documentReference: "SHELL-7787", costKind: "Tools and equipment" },
    }).at(-1);
    expect(line).toMatchObject({
      amount: 42.8,
      documentReference: "SHELL-7787",
      accountMainID: "fixed-asset-purchases",
      postingStatus: "posted",
    });
    expect(line[RECEIPT_FIELD]).toEqual({
      costKind: "Tools and equipment",
      confidence,
      readBy: "assistant",
      corrected: ["amount", "documentReference", "accountMainID", "costKind"],
    });
  });

  it("refuses a line not read from a receipt, one already confirmed, and a field it cannot correct", () => {
    expect(() => confirmReceiptLine(book, added, { entryNumber: "TXN-0009" })).toThrow(/refuses TXN-0009: it was not read from a receipt/);
    const confirmed = confirmReceiptLine(book, added, { entryNumber: "RCP-0001" });
    expect(() => confirmReceiptLine(book, confirmed, { entryNumber: "RCP-0001" })).toThrow(
      /refuses RCP-0001: it is posted, not waiting to be confirmed/,
    );
    expect(() => confirmReceiptLine(book, added, { entryNumber: "RCP-0001", corrections: { taxCode: "S" } })).toThrow(
      /cannot correct taxCode/,
    );
  });
});

describe("the MCP server over a receipt line", () => {
  it("moves no figure while the line is unconfirmed, and the purchase's figures once it is confirmed", async () => {
    const session = createSession();
    loadIntoSession(session, book, lines);
    const methods = createMethods(session);
    const call = async (edits) =>
      (await methods["tools/call"]({ name: "edit_lines", arguments: { edits, author: "Ada Mason" } })).structuredContent;

    const unconfirmed = await call([{ edit: "addReceiptLine", params: receipt }]);
    expect(unconfirmed.movedFigures).toEqual([]);
    expect(unconfirmed.book["diya-gl:history"].at(-1)).toMatchObject({ op: "addReceiptLine", by: "Ada Mason" });

    const confirmed = await call([{ edit: "confirmReceiptLine", params: { entryNumber: "RCP-0001" } }]);
    expect(confirmed.movedFigures.length).toBeGreaterThan(0);
    expect(confirmed.movedFigures.some((figure) => Math.abs(figure.delta) === 48.2)).toBe(true);
    expect(confirmed.book["diya-gl:history"].at(-1)).toMatchObject({
      op: "confirmReceiptLine",
      lines: [{ entryNumber: "RCP-0001", change: "changed", before: { postingStatus: "proposed" }, after: { postingStatus: "posted" } }],
    });
  });
});
