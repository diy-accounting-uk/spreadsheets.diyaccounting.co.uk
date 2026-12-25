// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// month-end-checks.test.js — whether a book is ready to close a month:
// a statement that reaches the month's last day, the book agreeing with the
// latest statement balance, and the provisional lines after the statement.
// Precision Code Ltd's year to 31 March 2026, its current account
// given a statement balance at 28 February 2026.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { migrateToV5 } from "../lib/diya-gl-v5.js";
import { bankReconciliation } from "../lib/diya-gl-reconcile.js";
import { provisionalLines } from "../lib/provisional-lines.js";
import { monthEndStatus, statementReach, takesStatement, MONTH_END_KINDS } from "../lib/month-end-checks.js";
import { TOOLS, createSession, loadIntoSession } from "../lib/mcp/diya-gl-tools.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const example = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd", "full"));
const migrated = migrateToV5(example.book, example.lines);
const ACCOUNT = "current-account";
const FEBRUARY_END = "2026-02-28";
// The other three accounts given balances that agree at the end of March, so
// only the current account has anything in the way.
const agreeing = (book, lines, account, date) => ({
  date,
  balance: bankReconciliation(book, lines, { account, date, statementBalance: 0 }).expectedStatement,
});

function bookWith(balance, lines = migrated.lines) {
  const balances = { [ACCOUNT]: [{ date: FEBRUARY_END, balance }] };
  for (const account of ["savings-account", "cash-account", "credit-card-account"])
    balances[account] = [agreeing(migrated.book, lines, account, "2026-03-31")];
  return { ...migrated.book, "diya-gl:statementBalances": balances };
}

const februaryAgrees = agreeing(migrated.book, migrated.lines, ACCOUNT, FEBRUARY_END).balance;
const provisional = provisionalLines(bookWith(februaryAgrees), migrated.lines, { bankAccountID: ACCOUNT, after: FEBRUARY_END });

describe("monthEndStatus", () => {
  it("names the statement that stops before the month's end, and finds nothing else when the rest agrees", () => {
    const status = monthEndStatus(bookWith(februaryAgrees), provisional.bookLines, { month: "2026-03" });
    expect(status.ready).toBe(false);
    expect(status.items).toEqual([
      {
        kind: "statement-missing",
        account: ACCOUNT,
        message:
          "The last statement of current-account (Current account) reaches 2026-02-28, before the month ends on 2026-03-31: import the rest, or record its balance at 2026-03-31.",
      },
    ]);
    const current = status.accounts.find((one) => one.account === ACCOUNT);
    expect(current.reconciliation).toMatchObject({ date: FEBRUARY_END, difference: 0, reconciled: true });
    expect(current.provisional).toMatchObject({ held: 5, expected: 5, stale: [], refresh: false });
  });

  it("is ready for February, whose statement and provisional lines all agree", () => {
    const status = monthEndStatus(bookWith(februaryAgrees), provisional.bookLines, { month: "2026-02" });
    expect(status).toMatchObject({ month: "2026-02", monthEnd: "2026-02-28", ready: true, items: [] });
  });

  it("gives the difference between the statement and the book with its open items", () => {
    const status = monthEndStatus(bookWith(februaryAgrees + 12.5), provisional.bookLines, { month: "2026-02" });
    expect(status.items).toEqual([
      {
        kind: "reconciliation-difference",
        account: ACCOUNT,
        message: `At 2026-02-28 the statement of current-account (Current account) shows £${(februaryAgrees + 12.5).toLocaleString("en-GB", { minimumFractionDigits: 2 })} and the book with its open items £${februaryAgrees.toLocaleString("en-GB", { minimumFractionDigits: 2 })}: £12.50 unexplained.`,
      },
    ]);
  });

  it("shows an overdrawn statement balance with its minus sign", () => {
    const [item] = monthEndStatus(bookWith(-100), provisional.bookLines, { month: "2026-02" }).items;
    expect(februaryAgrees).toBeGreaterThan(0);
    expect(item.kind).toBe("reconciliation-difference");
    expect(item.message).toContain("shows -£100.00 and the book with its open items £");
    expect(item.message).toContain(
      `£${(februaryAgrees + 100).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} unexplained.`,
    );
  });

  it("asks for the provisional lines again when one has gone, and names one the statement should have replaced", () => {
    const [dropped] = provisional.lines;
    const fewer = provisional.bookLines.filter((line) => line.entryNumber !== dropped.entryNumber);
    expect(monthEndStatus(bookWith(februaryAgrees), fewer, { month: "2026-02" }).items.map((one) => one.kind)).toEqual([
      "provisional-refresh",
    ]);

    const old = { ...dropped, entryNumber: "PRV-OLD", postingDate: "2026-02-20" };
    const status = monthEndStatus(bookWith(februaryAgrees), [...provisional.bookLines, old], { month: "2026-02" });
    expect(status.items.map((one) => one.kind)).toEqual(["provisional-stale"]);
    expect(status.items[0].message).toContain("(PRV-OLD)");
  });

  it("lets an error working out the expected provisional lines through, so it never reads as lines to make again", () => {
    const unreadable = new Proxy(
      {},
      {
        get() {
          throw new Error("the tax figures cannot be read");
        },
      },
    );
    expect(() =>
      monthEndStatus(bookWith(februaryAgrees), provisional.bookLines, { month: "2026-02", taxData: unreadable, results: unreadable }),
    ).toThrow("the tax figures cannot be read");
  });

  it("takes an accepted import's last day as the statement's reach", () => {
    const book = {
      ...bookWith(februaryAgrees),
      "diya-gl:importLog": [
        { importID: "IMP-0001", bankAccountID: ACCOUNT, accepted: true, toDate: "2026-03-31" },
        { importID: "IMP-0002", bankAccountID: ACCOUNT, accepted: false, toDate: "2026-04-30" },
      ],
    };
    expect(statementReach(book, ACCOUNT)).toBe("2026-03-31");
  });

  it("checks the month before today when no month is named, and says which months are signed off", () => {
    const book = { ...bookWith(februaryAgrees), "diya-gl:bankReconciliations": [{ account: ACCOUNT, date: FEBRUARY_END }] };
    const status = monthEndStatus(book, provisional.bookLines, { today: "2026-03-09" });
    expect(status.month).toBe("2026-02");
    expect(status.accounts.find((one) => one.account === ACCOUNT).signedOff).toBe(true);
    expect(status.accounts.find((one) => one.account === "savings-account").signedOff).toBe(false);
  });

  it("asks no statement of a cash account with none recorded", () => {
    const book = bookWith(februaryAgrees);
    const { "cash-account": cash, ...balances } = book["diya-gl:statementBalances"];
    expect(cash).toBeDefined();
    const withoutCash = { ...book, "diya-gl:statementBalances": balances };
    const status = monthEndStatus(withoutCash, provisional.bookLines, { month: "2026-02" });
    expect(status).toMatchObject({ ready: true, items: [] });
    expect(status.accounts.find((one) => one.account === "cash-account")).toMatchObject({
      name: "Cash account",
      takesStatement: false,
      statementReach: null,
      statementMissing: false,
      reconciliation: null,
    });
  });

  it("asks a statement of an account the book marks as taking one, whatever its name, and of none it marks as taking none", () => {
    const book = bookWith(februaryAgrees);
    const { "cash-account": cash, ...balances } = book["diya-gl:statementBalances"];
    expect(cash).toBeDefined();
    const marked = (accountsPatch) => ({
      ...book,
      "diya-gl:statementBalances": balances,
      "accounts": { ...book.accounts, bank: { ...book.accounts.bank, ...accountsPatch } },
    });
    const cashTakesOne = marked({ "cash-account": { ...book.accounts.bank["cash-account"], "diya-gl:noStatement": false } });
    expect(takesStatement(cashTakesOne, "cash-account")).toBe(true);
    expect(monthEndStatus(cashTakesOne, provisional.bookLines, { month: "2026-02" }).items).toEqual([
      expect.objectContaining({ kind: "statement-missing", account: "cash-account" }),
    ]);
    const savingsTakesNone = marked({ "savings-account": { ...book.accounts.bank["savings-account"], "diya-gl:noStatement": true } });
    const { "savings-account": savings, ...noSavings } = book["diya-gl:statementBalances"];
    expect(savings).toBeDefined();
    const status = monthEndStatus({ ...savingsTakesNone, "diya-gl:statementBalances": noSavings }, provisional.bookLines, {
      month: "2026-02",
    });
    expect(takesStatement(savingsTakesNone, "savings-account")).toBe(false);
    expect(status.items.map((one) => one.account)).not.toContain("savings-account");
    expect(takesStatement(book, "current-account")).toBe(true);
  });

  it("reconciles the one account a book without a bank journal keeps", () => {
    const taxi = loadDiyaGlData(resolve(ROOT, "examples", "basic-taxi-driver"));
    const status = monthEndStatus(taxi.book, taxi.lines, { month: "2026-03" });
    expect(status.accounts.map((one) => one.account)).toEqual(["bank"]);
    expect(status.items.map((one) => one.kind)).toEqual(["statement-missing"]);
  });

  it("refuses a month or a day it cannot read, and uses only the kinds it names", () => {
    expect(() => monthEndStatus(migrated.book, migrated.lines, { month: "2026-13" })).toThrow("monthEndStatus expects month as YYYY-MM");
    expect(() => monthEndStatus(migrated.book, migrated.lines, { today: "9 March" })).toThrow("monthEndStatus expects today as YYYY-MM-DD");
    const status = monthEndStatus(
      bookWith(0),
      [...provisional.bookLines, { ...provisional.lines[0], entryNumber: "PRV-OLD", postingDate: "2026-02-20" }],
      {
        month: "2026-03",
      },
    );
    expect(status.items.every((one) => MONTH_END_KINDS.includes(one.kind))).toBe(true);
  });
});

describe("the month_end_status tool", () => {
  it("answers for the session's book", async () => {
    const session = createSession();
    loadIntoSession(session, bookWith(februaryAgrees), provisional.bookLines);
    const status = await TOOLS.month_end_status.handler(session, { month: "2026-02" });
    expect(status.ready).toBe(true);
  });
});
