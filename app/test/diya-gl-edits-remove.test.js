// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-edits-remove.test.js — removeLine keeps the record: a posted line
// that has an opposite form is reversed and stays; a proposed line, or one
// with no opposite form, is taken out, and its history event carries the
// whole line; a line a close or filing locks is refused; and every removal
// needs a reason.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { removeLine, changeLineAmount, changeLinePostingDate, changeLineAccount, setLineReference } from "../lib/diya-gl-edits.js";
import { closePeriod } from "../lib/diya-gl-filings.js";
import { recordedEdit, HISTORY_FIELD } from "../lib/diya-gl-history.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "brickwork-pro", "ltd-vat"));
const who = { by: "Sam Ledger", via: "test", at: "2026-05-01T09:30:00Z" };
const reason = "Invoice raised twice";

describe("removeLine on a posted line", () => {
  const after = removeLine(book, lines, { entryNumber: "TXN-0014", reason });

  it("keeps the line and adds its reversal, a credit note carrying the reason", () => {
    expect(after).toHaveLength(lines.length + 1);
    expect(after.find((line) => line.entryNumber === "TXN-0014")).toEqual(lines.find((line) => line.entryNumber === "TXN-0014"));
    const mirror = after.at(-1);
    expect(mirror).toMatchObject({
      "entryNumber": "TXN-0014-R1",
      "sourceJournalID": "sales",
      "documentType": "credit-note",
      "amount": 8190,
      "diya-gl:reversesEntry": "TXN-0014",
    });
  });

  it("records the reversal as an added line under removeLine with its reason", () => {
    const recorded = recordedEdit(removeLine, book, lines, { entryNumber: "TXN-0014", reason }, who);
    expect(recorded.book[HISTORY_FIELD]).toEqual([
      { seq: 1, at: who.at, by: who.by, via: who.via, op: "removeLine", reason, lines: [{ entryNumber: "TXN-0014-R1", change: "added" }] },
    ]);
  });

  it("refuses a line already reversed", () => {
    expect(() => removeLine(book, after, { entryNumber: "TXN-0014", reason })).toThrow("TXN-0014 is already reversed");
  });

  it("refuses a change to the removed line or its reversal, which would leave the pair not netting to nothing", () => {
    const changes = [
      [changeLineAmount, { newAmount: 100 }],
      [changeLinePostingDate, { newPostingDate: "2025-05-01" }],
      [changeLineAccount, { newAccountMainID: "other-income" }],
      [setLineReference, { documentReference: "INV-999" }],
    ];
    for (const [edit, params] of changes) {
      expect(() => edit(book, after, { entryNumber: "TXN-0014", ...params })).toThrow(/refuses TXN-0014: it is reversed by TXN-0014-R1/);
      expect(() => edit(book, after, { entryNumber: "TXN-0014-R1", ...params })).toThrow(
        /refuses TXN-0014-R1: it is the reversal of TXN-0014/,
      );
    }
    expect(changeLineAmount(book, after, { entryNumber: "TXN-0015", newAmount: 100 })).toHaveLength(after.length);
  });
});

describe("removeLine on a line it cannot reverse", () => {
  it("takes out a proposed line, and the history keeps it whole", () => {
    const proposed = lines.map((line) => (line.entryNumber === "TXN-0014" ? { ...line, postingStatus: "proposed" } : line));
    const recorded = recordedEdit(removeLine, book, proposed, { entryNumber: "TXN-0014", reason }, who);
    expect(recorded.lines.some((line) => line.entryNumber === "TXN-0014")).toBe(false);
    expect(recorded.lines).toHaveLength(lines.length - 1);
    expect(recorded.book[HISTORY_FIELD][0].lines).toEqual([
      {
        entryNumber: "TXN-0014",
        change: "removed",
        index: proposed.findIndex((line) => line.entryNumber === "TXN-0014"),
        before: proposed.find((line) => line.entryNumber === "TXN-0014"),
      },
    ]);
  });

  it("takes out a posted line with no opposite form, such as a payroll line", () => {
    const recorded = recordedEdit(removeLine, book, lines, { entryNumber: "TXN-0020", reason }, who);
    expect(recorded.lines.some((line) => line.entryNumber === "TXN-0020")).toBe(false);
    const [change] = recorded.book[HISTORY_FIELD][0].lines;
    expect(change).toEqual({
      entryNumber: "TXN-0020",
      change: "removed",
      index: lines.findIndex((line) => line.entryNumber === "TXN-0020"),
      before: lines.find((line) => line.entryNumber === "TXN-0020"),
    });
  });
});

describe("removeLine refusals", () => {
  it("refuses a line in a closed period and names the close", () => {
    const closed = closePeriod(book, lines, {
      periodStart: "2025-04-01",
      periodEnd: "2025-06-30",
      closedDate: "2025-07-20",
      reason: "Quarter reviewed",
    });
    expect(() => removeLine(closed, lines, { entryNumber: "TXN-0014", reason })).toThrow(/period close/);
    expect(() => removeLine(closed, lines, { entryNumber: "TXN-0020", reason })).toThrow(/period close/);
  });

  it("refuses with no reason", () => {
    expect(() => removeLine(book, lines, { entryNumber: "TXN-0014" })).toThrow("removeLine needs a reason");
    expect(() => removeLine(book, lines, { entryNumber: "TXN-0014", reason: "  " })).toThrow("removeLine needs a reason");
  });

  it("refuses an entryNumber no line carries", () => {
    expect(() => removeLine(book, lines, { entryNumber: "TXN-9999", reason })).toThrow("No line carries entryNumber TXN-9999");
  });
});
