// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-schema-history.test.js — the audit fields in the diya-gl/4 format:
// a book written before them loads with an empty history and the same
// figures; a book carrying a history, closes, controls and approved lines
// validates; the canonical writer round trips a history exactly, a reason
// with a newline, a rate and a date included; and the schema refuses an
// event with no author or a close with no reason.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData, parseDiyaGlData, diyaGlToScenario, extractTaxDataFromBook } from "../lib/diya-gl-loader.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { canonicalBookToml, canonicalLinesJsonl } from "../lib/diya-gl-canonical.js";
import { validateBook, validateLines } from "../lib/diya-gl-schema.js";
import { recordedEdit, historyOf, HISTORY_FIELD } from "../lib/diya-gl-history.js";
import { approveEntry, changeLineAmount, removeLine } from "../lib/diya-gl-edits.js";
import { closePeriod, periodClosesOf } from "../lib/diya-gl-filings.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "brickwork-pro", "ltd-vat"));
const who = { by: "Sam Ledger", via: "test", at: "2026-05-01T09:30:00Z" };

const figures = (someBook, someLines) => {
  const taxData = extractTaxDataFromBook(someBook, "ltd");
  return calculateFromDiyaGl(someBook, someLines, "ltd", taxData, diyaGlToScenario(someBook, someLines, "ltd"));
};

// A book with one of each audit field: a removal whose event carries the
// whole proposed line (its date and tax rate among the fields), a reason across two
// lines, an approval, a close and the approval threshold.
function audited() {
  let state = {
    book: { ...book, "diya-gl:controls": { approvalThreshold: 5000 } },
    lines: lines.map((line) => (line.entryNumber === "TXN-0018" ? { ...line, postingStatus: "proposed" } : line)),
  };
  state = recordedEdit(
    removeLine,
    state.book,
    state.lines,
    { entryNumber: "TXN-0018", reason: "Quote entered as an invoice\nThe customer has not accepted it" },
    who,
  );
  state = recordedEdit(changeLineAmount, state.book, state.lines, { entryNumber: "TXN-0009", newAmount: 120 }, who);
  state = recordedEdit(
    approveEntry,
    state.book,
    state.lines,
    { entryNumber: "TXN-0014", approver: "Jo Director", approvedDate: "2025-04-11" },
    who,
  );
  state = recordedEdit(
    closePeriod,
    state.book,
    state.lines,
    { periodStart: "2025-04-01", periodEnd: "2025-06-30", closedDate: "2025-07-20", reason: "Quarter reviewed" },
    who,
  );
  return state;
}

describe("a diya-gl/4 book written before the audit fields", () => {
  it("loads with an empty history, no closes and the same figures", () => {
    expect(book[HISTORY_FIELD]).toBeUndefined();
    expect(historyOf(book)).toEqual([]);
    expect(validateBook(book).valid).toBe(true);
    const withEmpty = { ...book, [HISTORY_FIELD]: [] };
    expect(validateBook(withEmpty).valid).toBe(true);
    expect(JSON.stringify(figures(withEmpty, lines))).toBe(JSON.stringify(figures(book, lines)));
  });
});

describe("a book carrying the audit fields", () => {
  const state = audited();

  it("validates, book and lines", () => {
    expect(validateBook(state.book)).toMatchObject({ valid: true });
    expect(validateLines(state.lines, state.book).errors).toEqual([]);
    expect(state.book[HISTORY_FIELD].map((event) => event.op)).toEqual(["removeLine", "changeLineAmount", "approveEntry", "closePeriod"]);
  });

  it("gives the same figures as the same lines with no history", () => {
    const bare = { ...state.book };
    delete bare[HISTORY_FIELD];
    delete bare["diya-gl:periodCloses"];
    delete bare["diya-gl:controls"];
    expect(JSON.stringify(figures(state.book, state.lines))).toBe(JSON.stringify(figures(bare, state.lines)));
  });

  it("round trips through the canonical files exactly", () => {
    const bookToml = canonicalBookToml(state.book);
    const reread = parseDiyaGlData(bookToml, canonicalLinesJsonl(state.lines, state.book));
    expect(reread.book[HISTORY_FIELD]).toEqual(state.book[HISTORY_FIELD]);
    expect(periodClosesOf(reread.book)).toEqual(state.book["diya-gl:periodCloses"]);
    expect(reread.book["diya-gl:controls"]).toEqual({ approvalThreshold: 5000 });
    expect(reread.lines.find((line) => line.entryNumber === "TXN-0014")).toMatchObject({
      "diya-gl:approvedBy": "Jo Director",
      "diya-gl:approvedDate": "2025-04-11",
    });
    expect(canonicalBookToml(reread.book)).toBe(bookToml);
    const [removal] = reread.book[HISTORY_FIELD];
    expect(removal.reason).toBe("Quote entered as an invoice\nThe customer has not accepted it");
    expect(removal.lines[0].before).toMatchObject({ postingDate: "2025-04-20", taxRate: 0.2, postingStatus: "proposed" });
  });

  it("writes the history after the tax table, the last table of the book", () => {
    const bookToml = canonicalBookToml(state.book);
    expect(bookToml.lastIndexOf('[["diya-gl:history"]]')).toBeGreaterThan(bookToml.indexOf("[tax"));
    expect(bookToml.indexOf('[["diya-gl:periodCloses"]]')).toBeGreaterThan(bookToml.indexOf("[tax"));
  });
});

describe("the schema", () => {
  const state = audited();
  const [first] = state.book[HISTORY_FIELD];

  it("refuses an event with no author, an unknown change and a time that is not a time", () => {
    const { by, ...noAuthor } = first;
    for (const event of [noAuthor, { ...first, lines: [{ entryNumber: "TXN-0018", change: "moved" }] }, { ...first, at: "yesterday" }]) {
      expect(validateBook({ ...state.book, [HISTORY_FIELD]: [event] }).valid).toBe(false);
    }
  });

  it("refuses a close with no reason and a negative approval threshold", () => {
    const [close] = state.book["diya-gl:periodCloses"];
    expect(validateBook({ ...state.book, "diya-gl:periodCloses": [{ ...close, reason: "" }] }).valid).toBe(false);
    expect(validateBook({ ...state.book, "diya-gl:controls": { approvalThreshold: -1 } }).valid).toBe(false);
  });

  it("refuses an approval with no approver's name", () => {
    const line = { ...lines.find((one) => one.entryNumber === "TXN-0014"), "diya-gl:approvedBy": "" };
    expect(validateLines([line], book).valid).toBe(false);
  });
});
