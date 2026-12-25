// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-history-undo.test.js — Undo from the book's history: lastChange
// names the change Undo would put back, undoLastChange puts back a line
// added, changed or removed and a book field changed, records the undo as an
// event naming the change, walks back one change at a time, and refuses
// when the book no longer reads as the change left it.

import { describe, it, expect } from "vitest";
import { mkdtempSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join, resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { canonicalBookToml, canonicalLinesJsonl } from "../lib/diya-gl-canonical.js";
import { recordedEdit, lastChange, undoLastChange, HISTORY_FIELD } from "../lib/diya-gl-history.js";
import { addSaleLine, changeLineAmount, changeLinePostingDate, setMatchRule, approveEntry } from "../lib/diya-gl-edits.js";
import { validateBook } from "../lib/diya-gl-schema.js";
import { closePeriod, reopenPeriod } from "../lib/diya-gl-filings.js";
import { createMethods } from "../lib/mcp/server.js";
import { createSession, loadIntoSession } from "../lib/mcp/diya-gl-tools.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "brickwork-pro", "se-nonvat"));
const who = { by: "Sam Ledger", via: "test", at: "2026-05-01T09:30:00Z" };
const undoBy = { by: "Sam Ledger", via: "test", at: "2026-05-01T09:31:00Z" };

const sale = {
  entryNumber: "TXN-9001",
  sourceJournalID: "sales",
  postingDate: "2025-05-02",
  accountMainID: "sales-product-a",
  amount: 120,
  documentType: "invoice",
  documentReference: "INV-9001",
  detailComment: "Hill Farm",
  taxCode: "NA",
  taxRate: 0,
};
const rule = { ruleID: "R1", contains: "SHELL", costKind: "Travel and fuel", direction: "out", accountMainID: "motor-expenses" };

const withoutHistory = (state) => {
  const { [HISTORY_FIELD]: _history, ...rest } = state.book;
  return { book: rest, lines: state.lines };
};
const plain = withoutHistory({ book, lines });

// Write the book and lines out and read them back, so dates in the history
// come back the way book.toml holds them.
function savedAndReloaded(state) {
  const dir = mkdtempSync(join(tmpdir(), "diya-gl-undo-"));
  writeFileSync(join(dir, "book.toml"), canonicalBookToml(state.book));
  writeFileSync(join(dir, "lines.jsonl"), canonicalLinesJsonl(state.lines, state.book));
  return loadDiyaGlData(dir);
}

describe("lastChange", () => {
  it("is undefined for a book with no history", () => {
    expect(lastChange(book)).toBeUndefined();
  });

  it("is the newest event, skipping the undos and the changes they put back", () => {
    let state = recordedEdit(addSaleLine, book, lines, { line: sale }, who);
    state = recordedEdit(changeLineAmount, state.book, state.lines, { entryNumber: "TXN-9001", newAmount: 150 }, who);
    expect(lastChange(state.book)).toMatchObject({ seq: 2, op: "changeLineAmount" });
    state = undoLastChange(state.book, state.lines, undoBy);
    expect(lastChange(state.book)).toMatchObject({ seq: 1, op: "addSaleLine" });
    state = undoLastChange(state.book, state.lines, undoBy);
    expect(lastChange(state.book)).toBeUndefined();
  });
});

describe("undoLastChange", () => {
  it("takes out a line the change added, and records the undo naming the change", () => {
    const added = recordedEdit(addSaleLine, book, lines, { line: sale }, who);
    const undone = undoLastChange(added.book, added.lines, { ...undoBy, reason: "entered twice" });
    expect(withoutHistory(undone)).toEqual(plain);
    expect(undone.book[HISTORY_FIELD].at(-1)).toEqual({
      seq: 2,
      at: undoBy.at,
      by: "Sam Ledger",
      via: "test",
      op: "undoLastChange",
      reason: "entered twice",
      lines: [
        {
          entryNumber: "TXN-9001",
          change: "removed",
          index: lines.length,
          before: { ...sale, enteredBy: "Sam Ledger", enteredDate: expect.any(String) },
        },
      ],
      undoes: 1,
    });
    expect(validateBook(undone.book).valid).toBe(true);
  });

  it("puts back a changed field, and a line the change removed", () => {
    const changed = recordedEdit(changeLinePostingDate, book, lines, { entryNumber: "TXN-0009", newPostingDate: "2025-04-03" }, who);
    expect(withoutHistory(undoLastChange(changed.book, changed.lines, undoBy))).toEqual(plain);

    const dropLine = (_book, current, { entryNumber }) => current.filter((line) => line.entryNumber !== entryNumber);
    const dropped = recordedEdit(dropLine, book, lines, { entryNumber: "TXN-0009" }, who);
    expect(dropped.lines.some((line) => line.entryNumber === "TXN-0009")).toBe(false);
    const putBack = undoLastChange(dropped.book, dropped.lines, undoBy);
    expect(putBack.lines.find((line) => line.entryNumber === "TXN-0009")).toEqual(lines.find((line) => line.entryNumber === "TXN-0009"));
  });

  it("puts a removed line back with the stamps it was entered with", () => {
    const stamped = lines.map((line) =>
      line.entryNumber === "TXN-0009" ? { ...line, enteredBy: "Ada Mason", enteredDate: "2025-04-02" } : line,
    );
    const dropLine = (_book, current, { entryNumber }) => current.filter((line) => line.entryNumber !== entryNumber);
    const dropped = recordedEdit(dropLine, book, stamped, { entryNumber: "TXN-0009" }, who);
    const putBack = undoLastChange(dropped.book, dropped.lines, undoBy);
    expect(putBack.lines.find((line) => line.entryNumber === "TXN-0009")).toMatchObject({
      enteredBy: "Ada Mason",
      enteredDate: "2025-04-02",
    });
  });

  it("puts a changed line back with the stamps it was entered with", () => {
    const stamped = lines.map((line) =>
      line.entryNumber === "TXN-0009" ? { ...line, enteredBy: "Ada Mason", enteredDate: "2025-04-02" } : line,
    );
    const changed = recordedEdit(changeLineAmount, book, stamped, { entryNumber: "TXN-0009", newAmount: 61 }, who);
    expect(changed.lines.find((line) => line.entryNumber === "TXN-0009")).toMatchObject({ enteredBy: "Sam Ledger" });
    const undone = undoLastChange(changed.book, changed.lines, undoBy);
    expect(undone.lines.find((line) => line.entryNumber === "TXN-0009")).toEqual(stamped.find((line) => line.entryNumber === "TXN-0009"));
  });

  it("puts a removed line back at the place it held, and two removed lines in their original order", () => {
    const dropTwo = (_book, current, { entryNumbers }) => current.filter((line) => !entryNumbers.includes(line.entryNumber));
    const entryNumbers = [lines[2].entryNumber, lines[5].entryNumber];
    const dropped = recordedEdit(dropTwo, book, lines, { entryNumbers }, who);
    const putBack = undoLastChange(dropped.book, dropped.lines, undoBy);
    expect(putBack.lines.map((line) => line.entryNumber)).toEqual(lines.map((line) => line.entryNumber));
  });

  it("walks back one change at a time, oldest last, and an undo is not itself undone", () => {
    let state = recordedEdit(addSaleLine, book, lines, { line: sale }, who);
    state = recordedEdit(changeLineAmount, state.book, state.lines, { entryNumber: "TXN-9001", newAmount: 150 }, who);
    state = undoLastChange(state.book, state.lines, undoBy);
    expect(state.lines.find((line) => line.entryNumber === "TXN-9001").amount).toBe(120);
    state = undoLastChange(state.book, state.lines, undoBy);
    expect(withoutHistory(state)).toEqual(plain);
    expect(state.book[HISTORY_FIELD].map((event) => [event.op, event.undoes])).toEqual([
      ["addSaleLine", undefined],
      ["changeLineAmount", undefined],
      ["undoLastChange", 2],
      ["undoLastChange", 1],
    ]);
    expect(() => undoLastChange(state.book, state.lines, undoBy)).toThrow(/the history holds no change to undo/);
  });

  it("refuses to undo a period close or a reopen, naming the edit that records a reason", () => {
    const close = { periodStart: "2025-04-01", periodEnd: "2025-06-30", closedDate: "2025-07-20", reason: "Quarter reviewed" };
    const closed = recordedEdit(closePeriod, book, lines, close, who);
    expect(() => undoLastChange(closed.book, closed.lines, undoBy)).toThrow(/event 1 \(closePeriod\).*reopenPeriod/);
    const reopened = recordedEdit(reopenPeriod, closed.book, closed.lines, { ...close, reason: "Late invoice found" }, who);
    expect(() => undoLastChange(reopened.book, reopened.lines, undoBy)).toThrow(/event 2 \(reopenPeriod\).*closePeriod/);
  });

  it("puts back a book field, and an approval the change took off", () => {
    const ruled = recordedEdit(setMatchRule, book, lines, { rule }, who);
    expect(withoutHistory(undoLastChange(ruled.book, ruled.lines, undoBy))).toEqual(plain);

    const approved = recordedEdit(approveEntry, book, lines, { entryNumber: "TXN-0009", approver: "Ada", approvedDate: "2026-04-30" }, who);
    const moved = recordedEdit(changeLineAmount, approved.book, approved.lines, { entryNumber: "TXN-0009", newAmount: 61 }, who);
    expect(moved.lines.find((line) => line.entryNumber === "TXN-0009")["diya-gl:approvedBy"]).toBeUndefined();
    const undone = undoLastChange(moved.book, moved.lines, undoBy);
    expect(undone.lines.find((line) => line.entryNumber === "TXN-0009")).toMatchObject({ "amount": 60, "diya-gl:approvedBy": "Ada" });
  });

  it("works from a book saved and read back", () => {
    const changed = recordedEdit(changeLinePostingDate, book, lines, { entryNumber: "TXN-0009", newPostingDate: "2025-04-03" }, who);
    const reloaded = savedAndReloaded(changed);
    const undone = undoLastChange(reloaded.book, reloaded.lines, undoBy);
    expect(undone.lines.find((line) => line.entryNumber === "TXN-0009").postingDate).toBe("2025-04-01");
  });

  it("refuses with no change to put back, and when the line has changed since", () => {
    expect(() => undoLastChange(book, lines, undoBy)).toThrow(/the history holds no change to undo/);
    const changed = recordedEdit(changeLineAmount, book, lines, { entryNumber: "TXN-0009", newAmount: 61 }, who);
    const touched = changed.lines.map((line) => (line.entryNumber === "TXN-0009" ? { ...line, amount: 62 } : line));
    expect(() => undoLastChange(changed.book, touched, undoBy)).toThrow(
      /undoLastChange refuses event 1 \(changeLineAmount\): TXN-0009's amount has changed since/,
    );
  });
});

describe("Undo through the MCP server", () => {
  it("edit_lines runs undoLastChange, and the history tool names what Undo would put back", async () => {
    const session = createSession();
    loadIntoSession(session, book, lines);
    const methods = createMethods(session);
    const call = async (name, args) => (await methods["tools/call"]({ name, arguments: args })).structuredContent;

    await call("edit_lines", { edits: [{ edit: "addSaleLine", params: { line: sale } }] });
    expect((await call("history", { kind: "last" })).event).toMatchObject({ seq: 1, op: "addSaleLine" });
    const undone = await call("edit_lines", { edits: [{ edit: "undoLastChange", params: {} }] });
    expect(undone.lines.some((line) => line.entryNumber === "TXN-9001")).toBe(false);
    expect(undone.book[HISTORY_FIELD].at(-1)).toMatchObject({ op: "undoLastChange", undoes: 1, via: "mcp" });
    expect(await call("history", { kind: "last" })).toEqual({ kind: "last", event: null });
  });
});
