// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// book-opens.test.js — no change is recorded after which the saved book
// would not open: in the reader's own words and with what to do first, by
// whichever way the change is made. A book that does not open already takes
// the change that mends it.

import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import * as edits from "../lib/diya-gl-edits.js";
import { recordChange, recordedEdit, undoLastChange } from "../lib/diya-gl-history.js";
import { readBookSource, writeBookJson } from "../lib/diya-gl-interchange.js";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { sampleBook } from "../lib/diya-gl-sample-book.js";
import { runEdit } from "../lib/mcp/diya-gl-tools.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const WHO = { by: "Sam Ledger", via: "test" };
const shop = sampleBook("cheese-shop-l2", "2027-03-31");
const company = loadDiyaGlData(resolve(ROOT, "examples", "brickwork-pro-payroll", "ltd"));
const run = ({ book, lines }, edit, params) => runEdit(edit, book, lines, params, WHO);
const onPage = ({ book, lines }, edit, params) => recordedEdit(edits[edit], book, lines, params, WHO);
const opened = ({ book, lines }) => readBookSource(Buffer.from(writeBookJson(book, lines)), "book.json");
const withAmount = (lines, entryNumber, amount) => lines.map((line) => (line.entryNumber === entryNumber ? { ...line, amount } : line));

// TXN-0019 pays three bills, TXN-0004 the first of them.
const TAKE_IT_OFF =
  "TXN-0019, the payment of £3,500.00 on 28 April 2026, settles TXN-0004, TXN-0013, TXN-0018: take its match off first (clearMatch), then make this change and match the payment again.";

describe("a line that a confirmed match settles", () => {
  it("does not change to less than is settled, and the refusal names the payment and its match", () => {
    expect(() => run(shop, "changeLineAmount", { entryNumber: "TXN-0004", newAmount: 1 })).toThrow(
      `changeLineAmount is refused, because the saved book would not open again: diya-gl:settlesEntry: TXN-0004 is £1.00 but confirmed matches settle £1,330.00 of it. ${TAKE_IT_OFF}`,
    );
  });

  it("has the same in words for the page, without the names of fields and edits", () => {
    let said;
    try {
      run(shop, "changeLineAmount", { entryNumber: "TXN-0004", newAmount: 1 });
    } catch (error) {
      said = error.inPlainWords;
    }
    expect(said).toBe(`TXN-0004 is £1.00 but confirmed matches settle £1,330.00 of it. ${TAKE_IT_OFF.replace(" (clearMatch)", "")}`);
  });

  it("changes once the match is off, and the book opens and the change is undone", async () => {
    const free = run(shop, "clearMatch", { entryNumber: "TXN-0019" });
    const changed = run(free, "changeLineAmount", { entryNumber: "TXN-0004", newAmount: 1 });
    const again = await opened(changed);
    const undone = undoLastChange(again.book, again.lines, WHO);
    expect(undone.lines.find((line) => line.entryNumber === "TXN-0004").amount).toBe(1330);
  });

  it("goes up in amount with the match on it", async () => {
    await opened(run(shop, "changeLineAmount", { entryNumber: "TXN-0004", newAmount: 1400 }));
  });

  it.each([
    ["the bill is removed", "removeLine", { entryNumber: "TXN-0004", reason: "Twice" }],
    ["the payment is removed", "removeLine", { entryNumber: "TXN-0019", reason: "Twice" }],
    ["the payment is reversed", "reverseEntry", { entryNumber: "TXN-0019", reason: "Twice" }],
    ["the payment's amount changes", "changeLineAmount", { entryNumber: "TXN-0019", newAmount: 3400 }],
  ])("says the same when %s", (_what, edit, params) => {
    expect(() => run(shop, edit, params)).toThrow(TAKE_IT_OFF);
  });
});

describe("the other faults that the reader refuses", () => {
  const named = (change) => Object.defineProperty(change, "name", { value: change.name || "change" });
  const taking = (state, change) => () => recordedEdit(named(change), state.book, state.lines, {}, WHO);

  it("says to reverse a journal entry whose one side changes", () => {
    const [entry] = ["D", "C"].map((side, at) => ({
      entryNumber: `J-${at}`,
      postingDate: "2026-03-31",
      accountMainID: ["insurance", "trade-creditors"][at],
      debitCreditCode: side,
      amount: 180,
    }));
    const lines = [entry, { ...entry, entryNumber: "J-1", accountMainID: "trade-creditors", debitCreditCode: "C" }];
    const accrued = run(company, "addJournalEntry", { documentReference: "JNL-NEW", reason: "Billed", entryType: "adjusting", lines });
    expect(
      taking(accrued, function changeOneSide(_book, all) {
        return withAmount(all, "J-0", 200);
      }),
    ).toThrow(
      "changeOneSide is refused, because the saved book would not open again: journal entry JNL-NEW (J-0, J-1) does not balance: debits 200, credits 180. The two sides of a journal entry change together: reverse the entry (reverseEntry) and enter it again (addJournalEntry).",
    );
  });

  it("says to change the due date before the day of the line passes it", () => {
    const due = onPage(company, "setLineDueDate", { entryNumber: "TXN-0018", dueDate: "2025-05-20" });
    expect(() => run(due, "changeLinePostingDate", { entryNumber: "TXN-0018", newPostingDate: "2025-06-21" })).toThrow(
      /diya-gl:dueDate 2025-05-20 is before its postingDate 2025-06-21\. Change the due date first \(setLineDueDate\)\.$/,
    );
  });

  it("refuses a budget twice over, a line on a project that is not there and a field that no version knows", () => {
    const row = { accountMainID: "insurance", month: "2025-08", amount: 60 };
    expect(taking(company, (book) => ({ ...book, budget: [row, row] }))).toThrow(/declared more than once.*Put that right/);
    expect(taking(company, (_book, [first, ...rest]) => [{ ...first, "diya-gl:projectID": "P9" }, ...rest])).toThrow(/"P9" does not match/);
    expect(taking(company, (_book, [first, ...rest]) => [{ ...first, marmalade: 1 }, ...rest])).toThrow(/additional properties/);
    expect(taking(company, (book) => ({ ...book, marmalade: 1 }))).toThrow(/additional properties/);
  });

  it("names the first five faults and counts the others", () => {
    expect(taking(company, (_book, lines) => lines.map((line) => ({ ...line, marmalade: 1 })))).toThrow(
      new RegExp(`; and ${company.lines.length - 5} more\\. Put that right`),
    );
  });
});

describe("every way that a change is recorded", () => {
  const shut = { book: shop.book, lines: withAmount(shop.lines, "TXN-0004", 1) };

  it("refuses a change that the page records itself", () => {
    expect(() => recordChange({ before: shop, after: shut, op: "change the amount", ...WHO })).toThrow(TAKE_IT_OFF);
  });

  it("takes the change that mends a book which does not open, and its undo", async () => {
    await expect(opened(shut)).rejects.toThrow("confirmed matches settle");
    await opened(run(shut, "changeLineAmount", { entryNumber: "TXN-0004", newAmount: 1330 }));
    await opened(run(shut, "clearMatch", { entryNumber: "TXN-0019" }));
    const history = [{ seq: 1, at: "2026-05-01T09:00:00Z", by: "Sam", via: "test", op: "changeLineAmount" }];
    history[0].lines = [{ entryNumber: "TXN-0004", change: "changed", before: { amount: 1330 }, after: { amount: 1 } }];
    await opened(undoLastChange({ ...shut.book, "diya-gl:history": history }, shut.lines, WHO));
  });

  it("takes a change that leaves a book as shut as it was", () => {
    expect(run(shut, "changeLineDetail", { entryNumber: "TXN-0004", detailComment: "Dairy" }).lines).toHaveLength(shut.lines.length);
  });
});
