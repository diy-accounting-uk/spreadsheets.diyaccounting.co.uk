// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-history.test.js — the book's audit history: recordChange writes one
// event per change with the lines added, changed and removed and the book
// keys changed as JSON Pointers; the sequence counts up; nothing changed
// writes nothing; the ops that need a reason refuse without one; recordedEdit
// takes the reason from the edit's params; a figure change takes the
// approval mark off; and yearEndAdjustments lists the adjusting entries with
// their workings and approval.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { recordChange, recordedEdit, historyOf, yearEndAdjustments, HISTORY_FIELD } from "../lib/diya-gl-history.js";
import {
  addSaleLine,
  addJournalEntry,
  approveEntry,
  changeLineAmount,
  changeLineDetail,
  removeLine,
  setEntryWorkings,
} from "../lib/diya-gl-edits.js";
import { closePeriod } from "../lib/diya-gl-filings.js";
import * as engine from "../lib/diya-gl-engine.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "brickwork-pro", "ltd-vat"));
const who = { by: "Sam Ledger", via: "test", at: "2026-05-01T09:30:00Z" };

const sale = {
  entryNumber: "TXN-9001",
  sourceJournalID: "sales",
  postingDate: "2025-05-02",
  accountMainID: "sales-product-a",
  amount: 120,
  documentType: "invoice",
  documentReference: "INV-9001",
  detailComment: "Acme Developments",
  taxCode: "S",
  taxRate: 0.2,
};

const accrual = {
  documentReference: "JNL-YE-INS",
  reason: "Insurance for March, billed in April",
  entryType: "adjusting",
  reverseOn: "2026-04-01",
  workings: "2,160.00 a year / 12 = 180.00",
  lines: [
    { entryNumber: "TXN-9101", postingDate: "2026-03-31", accountMainID: "insurance", debitCreditCode: "D", amount: 180 },
    { entryNumber: "TXN-9102", postingDate: "2026-03-31", accountMainID: "trade-creditors", debitCreditCode: "C", amount: 180 },
  ],
};

describe("recordChange", () => {
  it("records an added line by its entryNumber, with no copy of the line", () => {
    const after = recordedEdit(addSaleLine, book, lines, { line: sale }, who);
    const [event] = after.book[HISTORY_FIELD];
    expect(event).toEqual({
      seq: 1,
      at: "2026-05-01T09:30:00Z",
      by: "Sam Ledger",
      via: "test",
      op: "addSaleLine",
      lines: [{ entryNumber: "TXN-9001", change: "added" }],
    });
    expect(after.lines.find((line) => line.entryNumber === "TXN-9001")).toMatchObject({
      enteredBy: "Sam Ledger",
      enteredDate: "2026-05-01",
    });
  });

  it("records a changed line's fields before and after, with the entry stamps the change put on it", () => {
    const after = recordedEdit(changeLineAmount, book, lines, { entryNumber: "TXN-0014", newAmount: 8200 }, who);
    expect(after.book[HISTORY_FIELD][0].lines).toEqual([
      {
        entryNumber: "TXN-0014",
        change: "changed",
        before: { amount: 8190 },
        after: { amount: 8200, enteredBy: "Sam Ledger", enteredDate: expect.any(String) },
      },
    ]);
  });

  it("records a removed line whole, so the history alone puts it back", () => {
    const removed = lines.filter((line) => line.entryNumber !== "TXN-0014");
    const after = recordChange({ before: { book, lines }, after: { book, lines: removed }, op: "removeLine", reason: "Duplicate", ...who });
    const [change] = after.book[HISTORY_FIELD][0].lines;
    expect(change.change).toBe("removed");
    expect(change.before).toEqual(lines.find((line) => line.entryNumber === "TXN-0014"));
  });

  it("records a book change as a JSON Pointer with the values before and after", () => {
    const after = recordedEdit(
      closePeriod,
      book,
      lines,
      { periodStart: "2025-04-01", periodEnd: "2025-06-30", closedDate: "2025-07-20", reason: "Quarter reviewed" },
      who,
    );
    const [event] = after.book[HISTORY_FIELD];
    expect(event.op).toBe("closePeriod");
    expect(event.reason).toBe("Quarter reviewed");
    expect(event.book).toEqual([{ path: "/diya-gl:periodCloses", after: after.book["diya-gl:periodCloses"] }]);
    expect(event.lines).toBeUndefined();
  });

  it("counts the sequence up from the last event and keeps the earlier events", () => {
    const first = recordedEdit(addSaleLine, book, lines, { line: sale }, who);
    const second = recordedEdit(
      changeLineDetail,
      first.book,
      first.lines,
      { entryNumber: "TXN-9001", newDetail: "Acme Ltd" },
      { ...who, at: "2026-05-02T10:00:00Z" },
    );
    expect(second.book[HISTORY_FIELD].map((event) => [event.seq, event.op, event.at])).toEqual([
      [1, "addSaleLine", "2026-05-01T09:30:00Z"],
      [2, "changeLineDetail", "2026-05-02T10:00:00Z"],
    ]);
  });

  it("stamps the time in UTC to the second when no time is given", () => {
    const after = recordedEdit(addSaleLine, book, lines, { line: sale }, { by: "Sam Ledger", via: "test" });
    expect(after.book[HISTORY_FIELD][0].at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
  });

  it("writes no event when nothing changed, and keeps the history as it was", () => {
    const first = recordedEdit(addSaleLine, book, lines, { line: sale }, who);
    const after = recordChange({ before: first, after: first, op: "changeLineDetail", ...who });
    expect(after.book[HISTORY_FIELD]).toEqual(first.book[HISTORY_FIELD]);
    const none = recordChange({ before: { book, lines }, after: { book, lines }, op: "changeLineDetail", ...who });
    expect(none.book[HISTORY_FIELD]).toBeUndefined();
  });

  it("refuses a reversal, a removal, a close or a reopen with no reason", () => {
    for (const op of ["reverseEntry", "removeLine", "closePeriod", "reopenPeriod"]) {
      expect(() => recordChange({ before: { book, lines }, after: { book, lines }, op, ...who }), op).toThrow(`${op} needs a reason`);
    }
  });

  it("refuses an event with no author or no route", () => {
    expect(() => recordChange({ before: { book, lines }, after: { book, lines }, op: "addSaleLine", via: "test" })).toThrow("needs by");
    expect(() => recordChange({ before: { book, lines }, after: { book, lines }, op: "addSaleLine", by: "Sam" })).toThrow("needs via");
  });

  it("takes the event's reason from the edit's own params", () => {
    const after = recordedEdit(removeLine, book, lines, { entryNumber: "TXN-0014", reason: "Invoice raised twice" }, who);
    const [event] = after.book[HISTORY_FIELD];
    expect(event.op).toBe("removeLine");
    expect(event.reason).toBe("Invoice raised twice");
  });

  it("takes the approval mark off a line whose figures change, and keeps it on a wording change", () => {
    const approved = recordedEdit(
      approveEntry,
      book,
      lines,
      { entryNumber: "TXN-0014", approver: "Jo Director", approvedDate: "2025-04-11" },
      who,
    );
    expect(approved.lines.find((line) => line.entryNumber === "TXN-0014")).toMatchObject({
      "diya-gl:approvedBy": "Jo Director",
      "diya-gl:approvedDate": "2025-04-11",
    });

    const reworded = recordedEdit(
      changeLineDetail,
      approved.book,
      approved.lines,
      { entryNumber: "TXN-0014", newDetail: "Acme Developments Ltd" },
      who,
    );
    expect(reworded.lines.find((line) => line.entryNumber === "TXN-0014")["diya-gl:approvedBy"]).toBe("Jo Director");

    const refigured = recordedEdit(changeLineAmount, approved.book, approved.lines, { entryNumber: "TXN-0014", newAmount: 8200 }, who);
    const line = refigured.lines.find((one) => one.entryNumber === "TXN-0014");
    expect(line["diya-gl:approvedBy"]).toBeUndefined();
    expect(line["diya-gl:approvedDate"]).toBeUndefined();
    expect(refigured.book[HISTORY_FIELD].at(-1).lines[0].before).toMatchObject({ "amount": 8190, "diya-gl:approvedBy": "Jo Director" });
  });

  it("keeps the approval mark through an undo", () => {
    const approved = recordedEdit(
      approveEntry,
      book,
      lines,
      { entryNumber: "TXN-0014", approver: "Jo Director", approvedDate: "2025-04-11" },
      who,
    );
    const changed = {
      book: approved.book,
      lines: approved.lines.map((line) => (line.entryNumber === "TXN-0014" ? { ...line, amount: 1 } : line)),
    };
    const restored = recordChange({ before: changed, after: approved, op: "restore", restoredVersion: 3, ...who });
    expect(restored.lines.find((line) => line.entryNumber === "TXN-0014")["diya-gl:approvedBy"]).toBe("Jo Director");
    expect(restored.book[HISTORY_FIELD].at(-1)).toMatchObject({ op: "restore", restoredVersion: 3 });
  });
});

describe("historyOf", () => {
  const first = recordedEdit(addSaleLine, book, lines, { line: sale }, who);
  const second = recordedEdit(
    changeLineAmount,
    first.book,
    first.lines,
    { entryNumber: "TXN-0014", newAmount: 8200 },
    { ...who, at: "2026-06-03T08:00:00Z" },
  );

  it("filters the events by day, line and edit", () => {
    expect(historyOf(second.book).map((event) => event.seq)).toEqual([1, 2]);
    expect(historyOf(second.book, { from: "2026-06-01" }).map((event) => event.seq)).toEqual([2]);
    expect(historyOf(second.book, { to: "2026-05-31" }).map((event) => event.seq)).toEqual([1]);
    expect(historyOf(second.book, { entryNumber: "TXN-0014" }).map((event) => event.seq)).toEqual([2]);
    expect(historyOf(second.book, { op: "addSaleLine" }).map((event) => event.seq)).toEqual([1]);
    expect(historyOf(book)).toEqual([]);
  });
});

describe("yearEndAdjustments", () => {
  it("lists an adjusting entry with its date, reason, accounts, amount, workings and reverse day, leaving its reversal out", () => {
    const withEntry = addJournalEntry(book, lines, accrual);
    expect(yearEndAdjustments(book, withEntry)).toEqual([
      {
        documentReference: "JNL-YE-INS",
        date: "2026-03-31",
        reason: "Insurance for March, billed in April",
        accounts: [
          { accountMainID: "insurance", debitCreditCode: "D", amount: 180 },
          { accountMainID: "trade-creditors", debitCreditCode: "C", amount: 180 },
        ],
        amount: 180,
        workings: "2,160.00 a year / 12 = 180.00",
        reverseOn: "2026-04-01",
      },
    ]);
  });

  it("carries the approval once every leg is approved, and the workings set later", () => {
    const { workings, ...plain } = accrual;
    const withEntry = addJournalEntry(book, lines, plain);
    const worked = setEntryWorkings(book, withEntry, { documentReference: "JNL-YE-INS", workings });
    const approved = approveEntry(book, worked, { entryNumber: "TXN-9101", approver: "Jo Director", approvedDate: "2026-04-20" });
    const [adjustment] = yearEndAdjustments(book, approved);
    expect(adjustment).toMatchObject({ workings, approvedBy: "Jo Director", approvedDate: "2026-04-20" });
  });

  it("is reached through the engine", () => {
    expect(engine.yearEndAdjustments).toBe(yearEndAdjustments);
    expect(engine.recordChange).toBe(recordChange);
    expect(engine.recordedEdit).toBe(recordedEdit);
    expect(engine.historyOf).toBe(historyOf);
  });
});
