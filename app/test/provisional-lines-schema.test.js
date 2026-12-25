// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// provisional-lines-schema.test.js — the provisional line state: a bank
// line expected after the last statement, kept in the book with what it was
// made from, and left out of every figure. Precision Code Ltd's year to
// 31 March 2026, as a diya-gl/5 book.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { migrateToV5 } from "../lib/diya-gl-v5.js";
import { validateLines } from "../lib/diya-gl-schema.js";
import { canonicalLinesJsonl } from "../lib/diya-gl-canonical.js";
import { isPosted } from "../lib/posting-status.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const example = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd", "full"));
const { book, lines } = migrateToV5(example.book, example.lines);

const RENT = {
  "entryNumber": "TXN-0920",
  "sourceJournalID": "bank",
  "postingDate": "2026-02-01",
  "accountMainID": "current-account",
  "debitCreditCode": "C",
  "amount": 1200,
  "documentType": "other",
  "documentReference": "PRV-2026-02-01-1",
  "detailComment": "WorkSpace Ltd",
  "taxCode": "OS",
  "taxRate": 0,
  "postingStatus": "provisional",
  "diya-gl:bankCode": "CR",
  "diya-gl:bankAccountID": "current-account",
  "diya-gl:provisional": {
    kind: "recurring",
    basis: "WorkSpace Ltd is paid £1,200.00 on the 1st of each month: the last on 2026-01-01.",
    fromEntries: ["TXN-0520", "TXN-0580"],
  },
};
const errorsOf = (line) => validateLines([...lines, line], book).errors;

describe("a provisional line", () => {
  it("is a bank line the v5 schema accepts, with what it was made from", () => {
    expect(errorsOf(RENT)).toEqual([]);
  });

  it("is left out of every figure", () => {
    expect(isPosted(RENT)).toBe(false);
  });

  it("needs the record of what it was made from", () => {
    const { "diya-gl:provisional": made, ...bare } = RENT;
    expect(made.kind).toBe("recurring");
    expect(errorsOf(bare).join("\n")).toMatch(/must have required property 'diya-gl:provisional'/);
  });

  it("is a bank line only", () => {
    expect(errorsOf({ ...RENT, sourceJournalID: "purchases" }).length).toBeGreaterThan(0);
  });

  it("names one of the three kinds", () => {
    expect(errorsOf({ ...RENT, "diya-gl:provisional": { ...RENT["diya-gl:provisional"], kind: "hunch" } }).length).toBeGreaterThan(0);
  });

  it("keeps the record off a line that is not provisional", () => {
    expect(errorsOf({ ...RENT, postingStatus: "posted" }).join("\n")).toMatch(/diya-gl:provisional/);
    expect(errorsOf({ ...RENT, postingStatus: "proposed" }).join("\n")).toMatch(/diya-gl:provisional/);
  });

  it("writes to lines.jsonl with its record as an object", () => {
    const text = canonicalLinesJsonl([RENT], book);
    expect(JSON.parse(text.trim())).toEqual(RENT);
  });
});
