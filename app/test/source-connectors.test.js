// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// source-connectors.test.js — Stripe, PayPal and a Gmail mailbox read through
// a fake fetch: the records reach the book as the statement of a declared bank
// account, with the balance check, the overlap check and the import log; the
// mailbox's bills are kept as source files and logged without a line; the
// credential comes from the environment or a file outside the book's folder.

import { describe, it, expect } from "vitest";
import { readBookSource, writeBookJson } from "../lib/diya-gl-interchange.js";
import { resolve, dirname, join } from "path";
import { fileURLToPath } from "url";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from "fs";
import { tmpdir } from "os";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { migrateToV5 } from "../lib/diya-gl-v5.js";
import { IMPORT_LOG_FIELD, importLogFaults } from "../lib/diya-gl-import-log.js";
import { connectSource, pullSource, localCredential } from "../lib/source-connectors.js";
import { TOOLS, createSession, loadIntoSession } from "../lib/mcp/diya-gl-tools.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const example = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd", "full"));
const { book, lines } = migrateToV5(example.book, example.lines);
const ACCOUNT = "savings-account";

// A fetch answering from a table of [url fragment, body] pairs, first match
// wins, recording every url asked for.
function fakeFetch(routes) {
  const calls = [];
  const fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    const route = routes.find(([fragment]) => String(url).includes(fragment));
    if (!route) return { ok: false, status: 404, json: async () => ({ error: "no route" }) };
    const [, body, status = 200] = route;
    const value = typeof body === "function" ? body(String(url), init) : body;
    return { ok: status < 400, status, json: async () => value };
  };
  return { fetch, calls };
}

const at = (day) => Math.floor(Date.parse(`${day}T12:00:00Z`) / 1000);

const STRIPE_PAGE_1 = {
  has_more: true,
  data: [
    { id: "txn_1", created: at("2026-02-03"), amount: 12000, fee: 200, currency: "gbp", type: "charge", description: "Invoice INV-0101" },
  ],
};
const STRIPE_PAGE_2 = {
  has_more: false,
  data: [
    { id: "txn_2", created: at("2026-02-10"), amount: -5000, fee: 0, currency: "gbp", type: "payout", description: "Payout to bank" },
    { id: "txn_3", created: at("2026-02-11"), amount: 900, fee: 30, currency: "usd", type: "charge", description: "US sale" },
  ],
};
const stripeRoutes = (balancePence) => [
  ["starting_after=txn_1", STRIPE_PAGE_2],
  ["/v1/balance_transactions", STRIPE_PAGE_1],
  ["/v1/balance", { available: [{ currency: "gbp", amount: balancePence }], pending: [{ currency: "usd", amount: 999 }] }],
];

describe("Stripe", () => {
  it("reads every page into the declared account, with each fee a line of its own, and agrees the closing balance", async () => {
    const { fetch, calls } = fakeFetch(stripeRoutes(100000 + 12000 - 200 - 5000));
    const result = await pullSource(
      book,
      lines,
      { source: "stripe", from: "2026-02-01", to: "2026-02-28", bankAccountID: ACCOUNT, openingBalance: 1000 },
      { credential: { apiKey: "rk_test_x" }, fetch, now: "2026-02-28T18:00:00Z" },
    );
    expect(calls.filter((call) => call.url.includes("balance_transactions"))).toHaveLength(2);
    expect(calls[0].init.headers.Authorization).toBe("Bearer rk_test_x");
    expect(result.balanceCheck.state).toBe("agrees");
    expect(result.accepted).toBe(true);
    expect(result.lines.map((line) => [line.postingDate, line.debitCreditCode === "C" ? -line.amount : line.amount])).toEqual([
      ["2026-02-03", 120],
      ["2026-02-03", -2],
      ["2026-02-10", -50],
    ]);
    expect(result.lines.every((line) => line.accountMainID === ACCOUNT)).toBe(true);
    expect(result.skipped).toEqual(["txn_3: USD, not GBP"]);
    expect(result.importLogEntry).toMatchObject({
      format: "stripe",
      bankAccountID: ACCOUNT,
      accepted: true,
      fileName: "sources/stripe/IMP-0001/records.json",
    });
    expect(result.sourceFiles.map((file) => file.path)).toEqual(["sources/stripe/IMP-0001/records.json"]);
    expect(importLogFaults(result.book)).toEqual([]);
  });

  it("adds nothing when the balance Stripe states differs from the opening balance and the rows", async () => {
    const { fetch } = fakeFetch(stripeRoutes(100000));
    const result = await pullSource(
      book,
      lines,
      { source: "stripe", from: "2026-02-01", to: "2026-02-28", bankAccountID: ACCOUNT, openingBalance: 1000 },
      { credential: { apiKey: "rk_test_x" }, fetch, now: "2026-02-28T18:00:00Z" },
    );
    expect(result.balanceCheck.state).toBe("differs");
    expect(result.accepted).toBe(false);
    expect(result.lines).toEqual([]);
  });

  it("asks for no balance when the period closed before today, leaving the check to a closing balance given", async () => {
    const { fetch, calls } = fakeFetch(stripeRoutes(0));
    const result = await pullSource(
      book,
      lines,
      { source: "stripe", from: "2026-02-01", to: "2026-02-28", bankAccountID: ACCOUNT, openingBalance: 1000, closingBalance: 1068 },
      { credential: { apiKey: "rk_test_x" }, fetch, now: "2026-12-09T09:00:00Z" },
    );
    expect(calls.some((call) => call.url.endsWith("/v1/balance"))).toBe(false);
    expect(result.balanceCheck.state).toBe("agrees");
  });

  it("refuses a pull naming no bank account the book declares", async () => {
    const { fetch } = fakeFetch(stripeRoutes(0));
    await expect(
      pullSource(
        book,
        lines,
        { source: "stripe", from: "2026-02-01", to: "2026-02-28", bankAccountID: "9999" },
        { credential: { apiKey: "k" }, fetch, now: "2026-12-09T00:00:00Z" },
      ),
    ).rejects.toThrow(/bankAccountID declared in the book's own chart/);
  });
});

describe("PayPal", () => {
  const record = (id, day, value, fee, status = "S") => ({
    transaction_info: {
      transaction_id: id,
      transaction_status: status,
      transaction_initiation_date: `${day}T10:00:00+0000`,
      transaction_event_code: "T0006",
      transaction_amount: { currency_code: "GBP", value },
      ...(fee && { fee_amount: { currency_code: "GBP", value: fee } }),
    },
    payer_info: { payer_name: { alternate_full_name: `Payer ${id}` } },
  });

  it("asks for a token, reads 31-day windows, and books each fee as its own line", async () => {
    const { fetch, calls } = fakeFetch([
      ["/v1/oauth2/token", { access_token: "A21" }],
      ["start_date=2026-01-01", { transaction_details: [record("P1", "2026-01-15", "50.00", "-1.75")], total_pages: 1 }],
      ["start_date=2026-02-01", { transaction_details: [record("P2", "2026-02-10", "-20.00")], total_pages: 1 }],
      ["/v1/reporting/balances", { balances: [{ currency: "GBP", total_balance: { value: "128.25" } }] }],
    ]);
    const result = await pullSource(
      book,
      lines,
      { source: "paypal", from: "2026-01-01", to: "2026-02-15", bankAccountID: ACCOUNT, openingBalance: 100 },
      { credential: { clientId: "id", clientSecret: "secret", environment: "sandbox" }, fetch, now: "2026-12-09T00:00:00Z" },
    );
    expect(calls[0].url).toBe("https://api-m.sandbox.paypal.com/v1/oauth2/token");
    expect(calls[0].init.headers.Authorization).toBe(`Basic ${btoa("id:secret")}`);
    const windows = calls.filter((call) => call.url.includes("/v1/reporting/transactions")).map((call) => new URL(call.url).searchParams);
    expect(windows.map((query) => [query.get("start_date"), query.get("end_date")])).toEqual([
      ["2026-01-01T00:00:00Z", "2026-01-31T23:59:59Z"],
      ["2026-02-01T00:00:00Z", "2026-02-15T23:59:59Z"],
    ]);
    expect(windows[1].get("start_date")).toBe("2026-02-01T00:00:00Z");
    expect(calls.at(-1).init.headers.Authorization).toBe("Bearer A21");
    expect(result.balanceCheck.state).toBe("agrees");
    expect(result.lines.map((line) => [line.postingDate, line.debitCreditCode === "C" ? -line.amount : line.amount])).toEqual([
      ["2026-01-15", 50],
      ["2026-01-15", -1.75],
      ["2026-02-10", -20],
    ]);
  });
  it("books completed and later-reversed transactions, and skips pending and denied ones, which moved no money", async () => {
    const { fetch } = fakeFetch([
      ["/v1/oauth2/token", { access_token: "A21" }],
      [
        "start_date=2026-03-01",
        {
          transaction_details: [
            record("S1", "2026-03-02", "40.00", "-1.20", "S"),
            record("V1", "2026-03-03", "25.00", "-0.80", "V"),
            record("R1", "2026-03-05", "-25.00", undefined, "S"),
            record("P1", "2026-03-06", "300.00", "-9.00", "P"),
            record("D1", "2026-03-07", "75.00", undefined, "D"),
          ],
          total_pages: 1,
        },
      ],
      ["/v1/reporting/balances", { balances: [{ currency: "GBP", total_balance: { value: "138.00" } }] }],
    ]);
    const result = await pullSource(
      book,
      lines,
      { source: "paypal", from: "2026-03-01", to: "2026-03-31", bankAccountID: ACCOUNT, openingBalance: 100 },
      { credential: { clientId: "id", clientSecret: "secret" }, fetch, now: "2026-12-09T00:00:00Z" },
    );
    expect(result.skipped).toEqual(["P1: pending, not completed", "D1: denied, not completed"]);
    expect(result.balanceCheck.state).toBe("agrees");
    expect(result.lines.map((line) => [line.postingDate, line.debitCreditCode === "C" ? -line.amount : line.amount])).toEqual([
      ["2026-03-02", 40],
      ["2026-03-02", -1.2],
      ["2026-03-03", 25],
      ["2026-03-03", -0.8],
      ["2026-03-05", -25],
    ]);
  });
});

describe("the mailbox", () => {
  const encode = (text) => btoa(text).replace(/\+/g, "-").replace(/\//g, "_");
  const message = (id, day, subject, attachmentId) => ({
    id,
    internalDate: String(Date.parse(`${day}T09:00:00Z`)),
    payload: {
      headers: [
        { name: "From", value: "Supplier <bills@example.com>" },
        { name: "Subject", value: subject },
      ],
      parts: [
        { mimeType: "text/plain", body: {} },
        { filename: "bill 1.pdf", mimeType: "application/pdf", body: { attachmentId } },
      ],
    },
  });
  const routes = () => [
    ["/messages/m2/attachments/a2", { data: encode("%PDF bill two") }],
    ["/messages/m1/attachments/a1", { data: encode("%PDF bill one") }],
    ["/messages/m1?", message("m1", "2026-02-05", "Your invoice", "a1")],
    ["/messages/m2?", message("m2", "2026-02-02", "Receipt", "a2")],
    ["pageToken=next", { messages: [{ id: "m2" }] }],
    ["/messages?", { messages: [{ id: "m1" }], nextPageToken: "next" }],
    ["/profile", { emailAddress: "books@example.com" }],
  ];

  it("keeps each bill and its attachment as source files, logs the pull, and adds no line", async () => {
    const { fetch, calls } = fakeFetch(routes());
    const result = await pullSource(
      book,
      lines,
      { source: "mailbox", from: "2026-02-01", to: "2026-02-28" },
      { credential: { accessToken: "ya29" }, fetch, now: "2026-12-09T00:00:00Z" },
    );
    const search = new URL(calls[0].url).searchParams.get("q");
    expect(search).toContain("after:2026/02/01 before:2026/03/01");
    expect(result.bills.map((bill) => [bill.messageID, bill.date, bill.subject])).toEqual([
      ["m2", "2026-02-02", "Receipt"],
      ["m1", "2026-02-05", "Your invoice"],
    ]);
    expect(result.sourceFiles.map((file) => file.path)).toEqual([
      "sources/mailbox/IMP-0001/bills.json",
      "sources/mailbox/IMP-0001/m2-1-bill_1.pdf",
      "sources/mailbox/IMP-0001/m1-1-bill_1.pdf",
    ]);
    expect(new TextDecoder().decode(result.sourceFiles[2].bytes)).toBe("%PDF bill one");
    expect(result.lines).toBeUndefined();
    expect(result.importLogEntry).toMatchObject({ format: "mailbox", balanceCheck: "unknown", accepted: false, rowCount: 2 });
    expect(result.importLogEntry.bankAccountID).toBeUndefined();
    expect(importLogFaults(result.book)).toEqual([]);
  });

  it("names the account a token reaches", async () => {
    const { fetch } = fakeFetch(routes());
    expect(await connectSource("mailbox", { accessToken: "ya29" }, { fetch })).toEqual({
      source: "mailbox",
      connected: true,
      account: "books@example.com",
    });
  });
});

describe("credentials", () => {
  it("comes from the environment first", () => {
    expect(localCredential("stripe", { env: { STRIPE_API_KEY: "rk_live_x" } })).toEqual({
      credential: { apiKey: "rk_live_x" },
      from: "environment",
    });
  });

  it("comes from the file DIYA_GL_CREDENTIALS names when the environment holds none", () => {
    const files = { "/home/me/.diya-gl/credentials.json": JSON.stringify({ paypal: { clientId: "id", clientSecret: "s" } }) };
    const found = localCredential("paypal", {
      env: { DIYA_GL_CREDENTIALS: "/home/me/.diya-gl/credentials.json" },
      readFile: (path) => files[path],
      bookDirectory: "/home/me/books/acme",
    });
    expect(found).toEqual({ credential: { clientId: "id", clientSecret: "s" }, from: "file" });
  });

  it("refuses a credentials file inside the book's folder", () => {
    expect(() =>
      localCredential("stripe", {
        env: { DIYA_GL_CREDENTIALS: "/home/me/books/acme/credentials.json" },
        readFile: () => "{}",
        bookDirectory: "/home/me/books/acme",
      }),
    ).toThrow(/inside the book's folder/);
  });

  it("refuses a credentials file inside the book's folder named by a relative path or one that steps back into it", () => {
    for (const [path, cwd] of [
      ["credentials.json", "/home/me/books/acme"],
      ["./acme/credentials.json", "/home/me/books"],
      ["/home/me/other/../books/acme/credentials.json", "/"],
    ]) {
      expect(() =>
        localCredential("stripe", { env: { DIYA_GL_CREDENTIALS: path }, readFile: () => "{}", bookDirectory: "/home/me/books/acme", cwd }),
      ).toThrow(/inside the book's folder/);
    }
    expect(
      localCredential("stripe", {
        env: { DIYA_GL_CREDENTIALS: "../keys.json" },
        readFile: () => JSON.stringify({ stripe: { apiKey: "rk_x" } }),
        bookDirectory: "/home/me/books/acme",
        cwd: "/home/me/books/acme",
      }),
    ).toEqual({ credential: { apiKey: "rk_x" }, from: "file" });
  });

  it("refuses a pull and a connection with no credential", async () => {
    await expect(connectSource("stripe", null, { fetch: async () => ({}) })).rejects.toThrow("No stripe credential was found");
    await expect(
      pullSource(
        book,
        lines,
        { source: "paypal", from: "2026-01-01", to: "2026-01-31", bankAccountID: ACCOUNT },
        { credential: { clientId: "id" } },
      ),
    ).rejects.toThrow("No paypal credential was found");
  });

  it("refuses an unknown source and a period that runs backwards", async () => {
    await expect(pullSource(book, lines, { source: "bank", from: "2026-01-01", to: "2026-01-31" }, { credential: {} })).rejects.toThrow();
    await expect(
      pullSource(book, lines, { source: "stripe", from: "2026-02-01", to: "2026-01-31" }, { credential: { apiKey: "k" } }),
    ).rejects.toThrow(/from on or before to/);
  });
});

describe("the pull_source tool", () => {
  it("adds the lines to the session's book and writes the records beside a book read from a folder", async () => {
    const folder = mkdtempSync(join(tmpdir(), "diya-gl-sources-"));
    const session = { ...createSession(), sourceCredentials: { stripe: { apiKey: "rk_test_x" } }, fetch: fakeFetch(stripeRoutes(0)).fetch };
    loadIntoSession(session, book, lines, folder);
    const result = await TOOLS.pull_source.handler(session, {
      source: "stripe",
      from: "2026-02-01",
      to: "2026-02-28",
      bankAccountID: ACCOUNT,
      openingBalance: 1000,
      closingBalance: 1068,
    });
    expect(result.accepted).toBe(true);
    expect(session.lines).toHaveLength(lines.length + 3);
    expect(session.book[IMPORT_LOG_FIELD].at(-1).importID).toBe("IMP-0001");
    const written = join(folder, "sources", "stripe", "IMP-0001", "records.json");
    expect(result.sourceFiles).toEqual([{ path: "sources/stripe/IMP-0001/records.json", written }]);
    expect(JSON.parse(readFileSync(written, "utf8")).records).toHaveLength(3);
  });

  const PULL = {
    source: "stripe",
    from: "2026-02-01",
    to: "2026-02-28",
    bankAccountID: ACCOUNT,
    openingBalance: 1000,
    closingBalance: 1068,
  };
  const pulling = (its, routes = stripeRoutes(0)) => {
    const session = { ...createSession(), sourceCredentials: { stripe: { apiKey: "k" }, mailbox: { accessToken: "t" } } };
    loadIntoSession(session, its.book, its.lines);
    return { ...session, fetch: fakeFetch(routes).fetch };
  };
  const reopened = (session) => readBookSource(Buffer.from(writeBookJson(session.book, session.lines)), "book.json");

  it.each([
    ["a day that is not in the calendar", { from: "2026-02-30", to: "2026-03-01" }, /fromDate must match format "date"/],
    ["a day that is not in the calendar, for bills", { source: "mailbox", from: "2026-02-30", to: "2026-03-01" }, /fromDate must match/],
    ["a file name that is not text", { fileName: 7 }, /fileName must be string/],
    ["an opening balance that is not a number", { openingBalance: "x" }, /difference must be number\. Put that right/],
  ])("refuses %s, because the saved book would not open, and leaves the session as it was", async (_what, params, words) => {
    const session = pulling({ book, lines }, [["/messages?", { messages: [] }], ...stripeRoutes(0)]);
    const [heldBook, heldLines] = [session.book, session.lines];
    const refused = TOOLS.pull_source.handler(session, { ...PULL, ...params });
    await expect(refused).rejects.toThrow(/^pull_source is refused, because the saved book would not open again: /);
    await expect(refused).rejects.toThrow(words);
    expect(session.book).toBe(heldBook);
    expect(session.lines).toBe(heldLines);
  });

  it("leaves a book that opens, with a statement line in the place of the expected line that it is", async () => {
    const first = pulling({ book, lines });
    await TOOLS.pull_source.handler(first, PULL);
    await reopened(first);
    const [pulled] = first.lines.filter((line) => !lines.some((held) => held.entryNumber === line.entryNumber));
    const expected = {
      ...pulled,
      "entryNumber": "EXPECTED-1",
      "postingStatus": "provisional",
      "diya-gl:provisional": { kind: "recurring", basis: "Each month", confidence: 0.9 },
    };
    delete expected["diya-gl:settlesEntry"];
    const session = pulling({ book, lines: [...lines, expected] });
    const { replacedProvisional } = await TOOLS.pull_source.handler(session, PULL);
    expect(replacedProvisional.map((one) => one.entryNumber)).toEqual(["EXPECTED-1"]);
    expect(session.lines).toHaveLength(lines.length + 3);
    expect(session.lines.filter((line) => line.entryNumber === "EXPECTED-1").map((line) => line.postingStatus)).toEqual(["proposed"]);
    await reopened(session);
  });

  it("returns the mailbox's files as base64 when the book was not read from a folder", async () => {
    const folder = mkdtempSync(join(tmpdir(), "diya-gl-sources-"));
    mkdirSync(join(folder, "x"));
    const file = join(folder, "x", "book.xlsx");
    writeFileSync(file, "");
    const encode = (text) => btoa(text);
    const session = {
      ...createSession(),
      sourceCredentials: { mailbox: { accessToken: "t" } },
      fetch: fakeFetch([
        ["/attachments/a1", { data: encode("bill") }],
        [
          "/messages/m1?",
          {
            id: "m1",
            internalDate: String(Date.parse("2026-02-05T00:00:00Z")),
            payload: { headers: [], parts: [{ filename: "b.pdf", mimeType: "application/pdf", body: { attachmentId: "a1" } }] },
          },
        ],
        ["/messages?", { messages: [{ id: "m1" }] }],
      ]).fetch,
    };
    loadIntoSession(session, book, lines, file);
    const result = await TOOLS.pull_source.handler(session, { source: "mailbox", from: "2026-02-01", to: "2026-02-28" });
    expect(result.sourceFiles.map((one) => one.path)).toEqual([
      "sources/mailbox/IMP-0001/bills.json",
      "sources/mailbox/IMP-0001/m1-1-b.pdf",
    ]);
    expect(Buffer.from(result.sourceFiles[1].base64, "base64").toString()).toBe("bill");
    expect(existsSync(join(folder, "x", "sources"))).toBe(false);
    expect(session.lines).toHaveLength(lines.length);
  });
});
