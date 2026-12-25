// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// book-checks-history.test.js — the two checks over the audit fields:
// book-history-sequence fails on a gap, a repeat or a time that goes back,
// and passes on the history the engine writes; book-large-unapproved warns
// on a journal entry or bank payment at or above the approval threshold with
// no approval mark, and passes once it is approved or with no threshold set.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { runBookChecks } from "../lib/book-checks.js";
import { recordedEdit, HISTORY_FIELD } from "../lib/diya-gl-history.js";
import { addJournalEntry, approveEntry, changeLineAmount, changeLineDetail } from "../lib/diya-gl-edits.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "brickwork-pro", "ltd-vat"));

const resultOf = (someBook, someLines, id) =>
  runBookChecks({ book: someBook, lines: someLines }).results.find((result) => result.id === id);
const idsNotPassing = (someBook, someLines) =>
  runBookChecks({ book: someBook, lines: someLines })
    .results.filter((result) => result.result !== "pass")
    .map((result) => result.id)
    .sort();

describe("book-history-sequence", () => {
  const first = recordedEdit(
    changeLineAmount,
    book,
    lines,
    { entryNumber: "TXN-0014", newAmount: 8200 },
    { by: "Sam", via: "test", at: "2026-05-01T09:00:00Z" },
  );
  const second = recordedEdit(
    changeLineDetail,
    first.book,
    first.lines,
    { entryNumber: "TXN-0014", newDetail: "Acme Ltd" },
    { by: "Sam", via: "test", at: "2026-05-02T09:00:00Z" },
  );
  const events = second.book[HISTORY_FIELD];
  const withEvents = (list) => ({ ...second.book, [HISTORY_FIELD]: list });

  it("passes on a book with no history and on the history the engine writes", () => {
    expect(resultOf(book, lines, "book-history-sequence")).toMatchObject({ tier: "check", result: "pass", actual: 0 });
    expect(resultOf(second.book, second.lines, "book-history-sequence").result).toBe("pass");
  });

  it("fails on a gap, naming the event", () => {
    const result = resultOf(withEvents([events[0], { ...events[1], seq: 3 }]), second.lines, "book-history-sequence");
    expect(result).toMatchObject({ result: "fail", actual: 1 });
    expect(result.offenders).toEqual([expect.objectContaining({ seq: 3, problem: "seq 3 where 2 is next" })]);
  });

  it("fails on a repeat and on a time earlier than the event before", () => {
    expect(resultOf(withEvents([events[0], { ...events[1], seq: 1 }]), second.lines, "book-history-sequence").result).toBe("fail");
    const backwards = resultOf(
      withEvents([events[0], { ...events[1], at: "2026-04-30T09:00:00Z" }]),
      second.lines,
      "book-history-sequence",
    );
    expect(backwards.result).toBe("fail");
    expect(backwards.consequence).toContain("before event 1");
  });

  it("reads a time written as a TOML datetime, which loads as a Date, by the instant it names", () => {
    const asDates = events.map((event) => ({ ...event, at: new Date(event.at) }));
    expect(resultOf(withEvents(asDates), second.lines, "book-history-sequence").result).toBe("pass");
    const mixed = [events[0], { ...events[1], at: new Date("2026-05-01T08:00:00Z") }];
    expect(resultOf(withEvents(mixed), second.lines, "book-history-sequence").result).toBe("fail");
    const later = [
      { ...events[0], at: new Date("2026-05-01T09:00:00Z") },
      { ...events[1], at: "2026-05-01T10:00:00Z" },
    ];
    expect(resultOf(withEvents(later), second.lines, "book-history-sequence").result).toBe("pass");
  });

  it("changes no other check", () => {
    const broken = withEvents([events[0], { ...events[1], seq: 3 }]);
    expect(idsNotPassing(broken, second.lines)).toEqual([...idsNotPassing(second.book, second.lines), "book-history-sequence"].sort());
  });
});

describe("book-large-unapproved", () => {
  const entry = {
    documentReference: "JNL-YE-BONUS",
    reason: "Staff bonus accrued at the year end",
    entryType: "adjusting",
    lines: [
      { entryNumber: "TXN-9201", postingDate: "2026-03-31", accountMainID: "casual-wages", debitCreditCode: "D", amount: 6000 },
      { entryNumber: "TXN-9202", postingDate: "2026-03-31", accountMainID: "trade-creditors", debitCreditCode: "C", amount: 6000 },
    ],
  };
  const withEntry = addJournalEntry(book, lines, entry);
  const controlled = { ...book, "diya-gl:controls": { approvalThreshold: 5000 } };
  const largePayments = withEntry.filter((line) => line.sourceJournalID === "bank" && line.debitCreditCode === "C" && line.amount >= 5000);

  it("passes when the book sets no threshold", () => {
    expect(resultOf(book, withEntry, "book-large-unapproved")).toMatchObject({ tier: "warning", result: "pass" });
  });

  it("warns on each leg of a journal entry and each bank payment at or above the threshold", () => {
    const result = resultOf(controlled, withEntry, "book-large-unapproved");
    expect(result.result).toBe("warn");
    const named = result.offenders.map((offender) => offender.entryNumber);
    expect(named).toEqual(expect.arrayContaining(["TXN-9201", "TXN-9202", ...largePayments.map((line) => line.entryNumber)]));
    expect(named).toHaveLength(2 + largePayments.length);
  });

  it("passes once each is approved", () => {
    let approved = approveEntry(controlled, withEntry, { entryNumber: "TXN-9201", approver: "Jo Director", approvedDate: "2026-04-20" });
    for (const line of largePayments)
      approved = approveEntry(controlled, approved, { entryNumber: line.entryNumber, approver: "Jo Director", approvedDate: "2026-04-20" });
    expect(resultOf(controlled, approved, "book-large-unapproved").result).toBe("pass");
  });

  it("counts an entry or payment exactly at the threshold, and names the six payments of 5,000 or more", () => {
    expect(largePayments.map((line) => line.entryNumber)).toEqual(["TXN-0029", "TXN-0042", "TXN-0082", "TXN-0094", "TXN-0120", "TXN-0160"]);
    const atBonus = { ...book, "diya-gl:controls": { approvalThreshold: 6000 } };
    expect(resultOf(atBonus, withEntry, "book-large-unapproved").offenders.map((offender) => offender.entryNumber)).toEqual(
      expect.arrayContaining(["TXN-9201", "TXN-9202"]),
    );
    const atPayment = { ...book, "diya-gl:controls": { approvalThreshold: 17118 } };
    expect(resultOf(atPayment, lines, "book-large-unapproved").offenders.map((offender) => offender.entryNumber)).toEqual(["TXN-0094"]);
  });

  it("leaves an entry below the threshold alone", () => {
    const high = { ...book, "diya-gl:controls": { approvalThreshold: 1_000_000 } };
    expect(resultOf(high, withEntry, "book-large-unapproved").result).toBe("pass");
  });
});
