// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// mcp-edit-lines-history.test.js — the MCP server's edit_lines records each
// edit in the book's history: one event per edit, with the author, the route,
// the tool and the edit's reason; a book edit and a line edit alike; the
// reason taken from the edit or its params; and a refused batch records
// nothing. The history tool reads the events and the year-end adjustments
// back.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { createMethods } from "../lib/mcp/server.js";
import { createSession, loadIntoSession } from "../lib/mcp/diya-gl-tools.js";
import { HISTORY_FIELD } from "../lib/diya-gl-history.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "brickwork-pro", "ltd-vat"));

async function call(methods, name, args) {
  return (await methods["tools/call"]({ name, arguments: args })).structuredContent;
}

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

describe("edit_lines records each edit in the book's history", () => {
  it("writes one event per edit, naming the author, the route, the tool and the reason", async () => {
    const methods = createMethods();
    const result = await call(methods, "edit_lines", {
      book,
      lines,
      author: "Sam Ledger",
      edits: [
        { edit: "changeLineAmount", params: { entryNumber: "TXN-0014", newAmount: 8200 }, reason: "Invoice corrected" },
        { edit: "removeLine", params: { entryNumber: "TXN-0018", reason: "Raised twice" } },
        {
          edit: "closePeriod",
          params: { periodStart: "2025-04-01", periodEnd: "2025-06-30", closedDate: "2025-07-20" },
          reason: "Quarter reviewed",
        },
      ],
    });
    const events = result.book[HISTORY_FIELD];
    expect(events.map((event) => [event.seq, event.op, event.by, event.via, event.tool, event.reason])).toEqual([
      [1, "changeLineAmount", "Sam Ledger", "mcp", "edit_lines", "Invoice corrected"],
      [2, "removeLine", "Sam Ledger", "mcp", "edit_lines", "Raised twice"],
      [3, "closePeriod", "Sam Ledger", "mcp", "edit_lines", "Quarter reviewed"],
    ]);
    expect(events[0].lines).toEqual([
      {
        entryNumber: "TXN-0014",
        change: "changed",
        before: { amount: 8190 },
        after: { amount: 8200, enteredBy: "Sam Ledger", enteredDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) },
      },
    ]);
    expect(events[1].lines).toEqual([{ entryNumber: "TXN-0018-R1", change: "added" }]);
    expect(events[2].book.map((change) => change.path)).toEqual(["/diya-gl:periodCloses"]);
    for (const event of events) expect(event.at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
  });

  it("takes the route and the tool from the call, and the server's own name as the author by default", async () => {
    const methods = createMethods();
    const result = await call(methods, "edit_lines", {
      book,
      lines,
      via: "hosted:claude",
      tool: "change_line",
      edits: [{ edit: "changeLineDetail", params: { entryNumber: "TXN-0014", newDetail: "Acme Developments Ltd" } }],
    });
    expect(result.book[HISTORY_FIELD]).toEqual([
      expect.objectContaining({ seq: 1, by: "diya-gl MCP server", via: "hosted:claude", tool: "change_line", op: "changeLineDetail" }),
    ]);
    expect(result.lines.find((line) => line.entryNumber === "TXN-0014").enteredBy).toBe("diya-gl MCP server");
  });

  it("builds on the session's history from one call to the next", async () => {
    const session = createSession();
    loadIntoSession(session, book, lines);
    const methods = createMethods(session);
    await call(methods, "edit_lines", { edits: [{ edit: "changeLineAmount", params: { entryNumber: "TXN-0014", newAmount: 8200 } }] });
    await call(methods, "edit_lines", {
      edits: [{ edit: "approveEntry", params: { entryNumber: "TXN-0014", approver: "Jo Director", approvedDate: "2026-04-20" } }],
    });
    expect(session.book[HISTORY_FIELD].map((event) => [event.seq, event.op])).toEqual([
      [1, "changeLineAmount"],
      [2, "approveEntry"],
    ]);
    expect(session.lines.find((line) => line.entryNumber === "TXN-0014")["diya-gl:approvedBy"]).toBe("Jo Director");
  });

  it("refuses a removal with no reason and leaves the session and its history as they were", async () => {
    const session = createSession();
    loadIntoSession(session, book, lines);
    const methods = createMethods(session);
    await expect(
      call(methods, "edit_lines", {
        edits: [
          { edit: "changeLineAmount", params: { entryNumber: "TXN-0014", newAmount: 8200 } },
          { edit: "removeLine", params: { entryNumber: "TXN-0018" } },
        ],
      }),
    ).rejects.toThrow(/^edits\[1\] "removeLine": removeLine needs a reason/);
    expect(session.book).toBe(book);
    expect(session.lines).toBe(lines);
  });

  it("names the new edits in its enum", async () => {
    const methods = createMethods();
    const { tools } = await methods["tools/list"]();
    const editEnum = tools.find((tool) => tool.name === "edit_lines").inputSchema.properties.edits.items.properties.edit.enum;
    for (const name of ["approveEntry", "setEntryWorkings", "closePeriod", "reopenPeriod"]) expect(editEnum).toContain(name);
  });
});

describe("the history tool", () => {
  it("gives the events, filtered, and the year-end adjustments", async () => {
    const session = createSession();
    loadIntoSession(session, book, lines);
    const methods = createMethods(session);
    await call(methods, "edit_lines", {
      author: "Sam Ledger",
      edits: [
        { edit: "addJournalEntry", params: accrual },
        { edit: "changeLineAmount", params: { entryNumber: "TXN-0014", newAmount: 8200 } },
      ],
    });
    const all = await call(methods, "history", {});
    expect(all.kind).toBe("events");
    expect(all.events.map((event) => event.op)).toEqual(["addJournalEntry", "changeLineAmount"]);
    const one = await call(methods, "history", { entryNumber: "TXN-0014" });
    expect(one.events.map((event) => event.seq)).toEqual([2]);
    const byOp = await call(methods, "history", { op: "addJournalEntry" });
    expect(byOp.events[0].lines.map((line) => line.entryNumber)).toEqual(["TXN-9101", "TXN-9102"]);

    const adjustments = await call(methods, "history", { kind: "adjustments" });
    expect(adjustments.adjustments).toEqual([
      expect.objectContaining({ documentReference: "JNL-YE-INS", amount: 180, workings: accrual.workings, reverseOn: "2026-04-01" }),
    ]);
  });

  it("gives an empty history for a book with none", async () => {
    expect((await call(createMethods(), "history", { book, lines })).events).toEqual([]);
  });
});
