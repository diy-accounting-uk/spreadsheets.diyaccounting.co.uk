// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-reconcile.test.js — the reconciliations: a bank account's balance
// in each kind of book, its open items against the statement, the cleared
// mark, the monthly sign-off that closes the month, a Company's VAT control
// account against its filed returns, and its control accounts.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { trialBalance } from "../lib/book-queries.js";
import { bankBalancesByMonth } from "../lib/book-checks/se.js";
import { changeLineAmount } from "../lib/diya-gl-edits.js";
import { setStatementBalance } from "../lib/diya-gl-edits-ltd.js";
import { recordFiling, reopenPeriod } from "../lib/diya-gl-filings.js";
import { validateBook, validateLines } from "../lib/diya-gl-schema.js";
import {
  BOOK_BANK_ACCOUNT,
  CLEARED_FIELD,
  RECONCILIATIONS_FIELD,
  bankLedgerBalance,
  bankMovements,
  bankReconciliation,
  controlAccounts,
  markCleared,
  markUncleared,
  reconcilableAccounts,
  signOffBankReconciliation,
  vatControlAccount,
} from "../lib/diya-gl-reconcile.js";
import { createMethods } from "../lib/mcp/server.js";
import { createSession, loadIntoSession } from "../lib/mcp/diya-gl-tools.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const load = (name) => loadDiyaGlData(resolve(ROOT, "examples", "brickwork-pro", name));
const se = load("se-nonvat");
const bst = load("bst-nonvat");
const ltd = load("ltd-vat");
const taxi = loadDiyaGlData(resolve(ROOT, "examples", "basic-taxi-driver"));
const pence = (amount) => Math.round(amount * 100);

const aprilMoves = bankMovements(se.book, se.lines, "current-account").filter(
  ({ line }) => String(line.postingDate) <= "2025-04-30" && line["diya-gl:bankCode"] !== "BC",
);

describe("a bank account's balance in the book", () => {
  it("follows the bank journal in a Self Employed book, as the bank workbook's month closings do", () => {
    const months = bankBalancesByMonth(se.lines, "current-account", { start: "2025-04-01", end: "2026-03-31" });
    expect(pence(bankLedgerBalance(se.book, se.lines, "current-account", "2025-04-30"))).toBe(pence(months[0].closing));
    expect(pence(bankLedgerBalance(se.book, se.lines, "current-account", "2026-03-31"))).toBe(pence(months.at(-1).closing));
  });

  it("is the trial balance's figure for the account in a Company book", () => {
    for (const day of ["2025-06-30", "2026-03-31"]) {
      const row = trialBalance(ltd.book, ltd.lines, { to: day }).accounts.find((one) => one.account === "current-account");
      expect(pence(bankLedgerBalance(ltd.book, ltd.lines, "current-account", day))).toBe(pence(row.debit - row.credit));
    }
  });

  it("is the sales less the purchases not paid in cash in a Basic Sole Trader book, from the statement before the year", () => {
    expect(reconcilableAccounts(bst.book)).toEqual([BOOK_BANK_ACCOUNT]);
    const banked = bst.lines.filter((line) => line.paymentMethod !== "cash");
    const sign = (line) => (line.sourceJournalID === "sales" ? 1 : -1) * (line.documentType === "credit-note" ? -1 : 1);
    const net = banked.reduce((total, line) => total + sign(line) * pence(line.amount), 0);
    expect(pence(bankLedgerBalance(bst.book, bst.lines, "bank", "2026-03-31"))).toBe(net);
    const opened = setStatementBalance(bst.book, bst.lines, { account: "bank", date: "2025-03-31", balance: 500 });
    expect(validateBook(opened).valid).toBe(true);
    expect(pence(bankLedgerBalance(opened, bst.lines, "bank", "2026-03-31"))).toBe(50000 + net);
  });

  it("takes a sales credit note out and a purchases credit note in, in a book with no bank journal", () => {
    const credit = (entryNumber, sourceJournalID, amount) => ({
      entryNumber,
      sourceJournalID,
      postingDate: "2025-05-01",
      accountMainID: sourceJournalID === "sales" ? "sales-product-a" : "general-admin",
      amount,
      documentType: "credit-note",
      documentReference: entryNumber,
      detailComment: "Credit",
      taxCode: "NA",
      taxRate: 0,
      paymentMethod: "bank-transfer",
    });
    const lines = [...bst.lines, credit("TXN-9801", "sales", 100), credit("TXN-9802", "purchases", 40)];
    const before = pence(bankLedgerBalance(bst.book, bst.lines, "bank", "2026-03-31"));
    expect(pence(bankLedgerBalance(bst.book, lines, "bank", "2026-03-31"))).toBe(before - 10000 + 4000);
  });

  it("refuses an account the book does not reconcile", () => {
    expect(() => bankLedgerBalance(se.book, se.lines, "savings-account", "2026-03-31")).toThrow(
      /the book reconciles current-account, not "savings-account"/,
    );
  });
});

describe("bankReconciliation and the cleared mark", () => {
  it("lists every line not yet cleared as open, and agrees with a statement that shows only the opening balance", () => {
    const reconciliation = bankReconciliation(se.book, se.lines, {
      account: "current-account",
      date: "2025-04-30",
      statementBalance: 15000,
    });
    expect(reconciliation.openItems.map((item) => item.entryNumber)).toEqual(aprilMoves.map(({ line }) => line.entryNumber));
    expect(reconciliation.expectedStatement).toBe(15000);
    expect(reconciliation).toMatchObject({ difference: 0, reconciled: true });
  });

  it("takes cleared lines out of the open items, and leaves a line cleared after the day open", () => {
    const [kept, ...cleared] = aprilMoves.map(({ line }) => line.entryNumber);
    let lines = markCleared(se.book, se.lines, { entryNumbers: cleared, clearedDate: "2025-04-30" });
    lines = markCleared(se.book, lines, { entryNumbers: [kept], clearedDate: "2025-05-02" });
    expect(validateLines(lines, se.book).valid).toBe(true);
    const ledger = bankLedgerBalance(se.book, lines, "current-account", "2025-04-30");
    const keptMove = aprilMoves[0].movement;
    const reconciliation = bankReconciliation(se.book, lines, {
      account: "current-account",
      date: "2025-04-30",
      statementBalance: (pence(ledger) - pence(keptMove)) / 100,
    });
    expect(reconciliation.openItems).toEqual([expect.objectContaining({ entryNumber: kept, amount: keptMove })]);
    expect(reconciliation.reconciled).toBe(true);
    const off = bankReconciliation(se.book, lines, { account: "current-account", date: "2025-04-30", statementBalance: ledger });
    expect(off.difference).toBe(keptMove);
    expect(
      markUncleared(se.book, lines, { entryNumbers: [kept] }).find((line) => line.entryNumber === kept)[CLEARED_FIELD],
    ).toBeUndefined();
  });

  it("reads the statement balance recorded for the day, and none for another day", () => {
    const book = setStatementBalance(se.book, se.lines, { account: "current-account", date: "2025-04-30", balance: 15000 });
    expect(bankReconciliation(book, se.lines, { account: "current-account", date: "2025-04-30" }).statementBalance).toBe(15000);
    expect(bankReconciliation(book, se.lines, { account: "current-account", date: "2025-05-31" })).toMatchObject({
      statementBalance: null,
      difference: null,
      reconciled: false,
    });
  });

  it("refuses to clear a line that moves no bank account, or before the line's own day", () => {
    const sale = se.lines.find((line) => line.sourceJournalID === "sales");
    expect(() => markCleared(se.book, se.lines, { entryNumbers: [sale.entryNumber], clearedDate: "2026-03-31" })).toThrow(
      /moves no bank account/,
    );
    const move = aprilMoves.at(-1).line;
    expect(() => markCleared(se.book, se.lines, { entryNumbers: [move.entryNumber], clearedDate: "2025-04-01" })).toThrow(
      /after 2025-04-01/,
    );
    expect(() => markCleared(se.book, se.lines, { entryNumbers: ["TXN-9999"], clearedDate: "2025-04-30" })).toThrow(
      /no line carries TXN-9999/,
    );
  });
});

describe("signOffBankReconciliation", () => {
  const cleared = markCleared(se.book, se.lines, {
    entryNumbers: aprilMoves.map(({ line }) => line.entryNumber),
    clearedDate: "2025-04-30",
  });
  const statement = bankLedgerBalance(se.book, cleared, "current-account", "2025-04-30");
  const signOff = { account: "current-account", month: "2025-04", signedOffBy: "Ada Mason", signedOffDate: "2025-05-03" };

  it("records the reconciliation and closes the month, so its lines are locked", () => {
    const book = signOffBankReconciliation(se.book, cleared, { ...signOff, statementBalance: statement });
    expect(validateBook(book).valid).toBe(true);
    expect(book[RECONCILIATIONS_FIELD]).toEqual([
      {
        account: "current-account",
        date: "2025-04-30",
        statementBalance: statement,
        ledgerBalance: statement,
        openItems: [],
        signedOffBy: "Ada Mason",
        signedOffDate: "2025-05-03",
      },
    ]);
    expect(book["diya-gl:periodCloses"]).toEqual([
      {
        periodStart: "2025-04-01",
        periodEnd: "2025-04-30",
        closedDate: "2025-05-03",
        reason: "Bank reconciliation of current-account signed off by Ada Mason",
      },
    ]);
    const april = aprilMoves[0].line;
    expect(() => changeLineAmount(book, cleared, { entryNumber: april.entryNumber, newAmount: 1 })).toThrow(/locked/);
    const again = signOffBankReconciliation(book, cleared, { ...signOff, statementBalance: statement, signedOffDate: "2025-05-04" });
    expect(again["diya-gl:periodCloses"]).toHaveLength(1);
    expect(again[RECONCILIATIONS_FIELD]).toHaveLength(1);
  });

  it("refuses a cleared mark set or taken off on or before a signed-off day, and takes one after it or once reopened", () => {
    const [open, ...rest] = aprilMoves.map(({ line }) => line.entryNumber);
    const partly = markCleared(se.book, se.lines, { entryNumbers: rest, clearedDate: "2025-04-30" });
    const expected = bankReconciliation(se.book, partly, {
      account: "current-account",
      date: "2025-04-30",
      statementBalance: 0,
    }).expectedStatement;
    const book = signOffBankReconciliation(se.book, partly, { ...signOff, statementBalance: expected });
    expect(() => markCleared(book, partly, { entryNumbers: [open], clearedDate: "2025-04-30" })).toThrow(
      new RegExp(
        `markCleared refuses ${open}: it changes the open items of the reconciliation of current-account at 2025-04-30 signed off by Ada Mason`,
      ),
    );
    expect(() => markUncleared(book, partly, { entryNumbers: [rest[0]] })).toThrow(/markUncleared refuses .*reopenPeriod/);
    expect(() => markCleared(book, partly, { entryNumbers: [rest[0]], clearedDate: "2025-05-02" })).toThrow(/markCleared refuses/);
    const inMay = markCleared(book, partly, { entryNumbers: [open], clearedDate: "2025-05-02" });
    expect(inMay.find((line) => line.entryNumber === open)[CLEARED_FIELD]).toBe("2025-05-02");
    const reopened = reopenPeriod(book, partly, { periodStart: "2025-04-01", periodEnd: "2025-04-30", reason: "Statement line missed" });
    expect(markUncleared(reopened, partly, { entryNumbers: [rest[0]] }).find((line) => line.entryNumber === rest[0])[CLEARED_FIELD]).toBe(
      undefined,
    );
  });

  it("refuses a difference left unexplained, and a month with no statement balance", () => {
    expect(() => signOffBankReconciliation(se.book, cleared, { ...signOff, statementBalance: statement + 1 })).toThrow(
      /refuses current-account at 2025-04-30: the statement shows .* a difference of 1$/,
    );
    expect(() => signOffBankReconciliation(se.book, cleared, signOff)).toThrow(/no statement balance is recorded for that day/);
  });
});

describe("signOffBankReconciliation in a book whose period starts mid-month", () => {
  const signOffOf = (month, day) => {
    const open = bankReconciliation(taxi.book, taxi.lines, { account: "bank", date: day, statementBalance: 0 });
    const lines = markCleared(taxi.book, taxi.lines, { entryNumbers: open.openItems.map((item) => item.entryNumber), clearedDate: day });
    const statementBalance = bankLedgerBalance(taxi.book, lines, "bank", day);
    return signOffBankReconciliation(taxi.book, lines, {
      account: "bank",
      month,
      signedOffBy: "Ada Mason",
      signedOffDate: day,
      statementBalance,
    });
  };

  it("closes the first month from the day the period starts, and the last month to the day it ends", () => {
    expect(signOffOf("2025-04", "2025-04-30")["diya-gl:periodCloses"]).toEqual([
      expect.objectContaining({ periodStart: "2025-04-06", periodEnd: "2025-04-30" }),
    ]);
    const last = signOffOf("2026-04", "2026-04-05");
    expect(last["diya-gl:periodCloses"]).toEqual([expect.objectContaining({ periodStart: "2026-04-01", periodEnd: "2026-04-05" })]);
    expect(last[RECONCILIATIONS_FIELD][0].date).toBe("2026-04-05");
  });

  it("refuses a month wholly outside the period", () => {
    expect(() =>
      signOffBankReconciliation(taxi.book, taxi.lines, {
        account: "bank",
        month: "2026-05",
        signedOffBy: "Ada Mason",
        signedOffDate: "2026-05-31",
        statementBalance: 0,
      }),
    ).toThrow(/falls outside the book's period/);
  });
});

describe("a Company's VAT control account and control accounts", () => {
  it("nets output and input VAT, carries the bank payments, and closes at the trial balance's VAT figure", () => {
    const [year] = vatControlAccount(ltd.book, ltd.lines);
    const row = trialBalance(ltd.book, ltd.lines, { to: "2026-03-31" }).accounts.find((one) => one.account === "vat-liability");
    expect(pence(year.closingBalance)).toBe(pence(row.credit - row.debit));
    expect(pence(year.netVat)).toBe(pence(year.outputVat) - pence(year.inputVat));
    expect(pence(year.closingBalance)).toBe(pence(year.netVat) - pence(year.bankPayments) + pence(year.otherPostings));
    expect(year.box5).toBeNull();
  });

  it("sets each filed return's box 5 against the ledger's net VAT for its period", () => {
    const figures = { box1: 0, box2: 0, box3: 0, box4: 0, box5: 0, box6: 0, box7: 0, box8: 0, box9: 0 };
    // From the lines: sales VAT 5610 less purchases VAT 3789 in the first quarter, 5580 less 5364 in the second.
    const quarters = [
      { periodStart: "2025-04-01", periodEnd: "2025-06-30", box5: 1821.5, net: 1821, difference: -0.5, closing: 1821 },
      { periodStart: "2025-07-01", periodEnd: "2025-09-30", box5: 216, net: 216, difference: 0, closing: 137 },
    ];
    let book = ltd.book;
    for (const { periodStart, periodEnd, box5 } of quarters) {
      book = recordFiling(book, ltd.lines, { kind: "vat", periodStart, periodEnd, filedDate: "2026-01-01", figures: { ...figures, box5 } });
    }
    expect(vatControlAccount(book, ltd.lines)).toEqual(
      quarters.map(({ periodStart, periodEnd, box5, net, difference, closing }) =>
        expect.objectContaining({ periodStart, periodEnd, box5, netVat: net, difference, closingBalance: closing }),
      ),
    );
  });

  it("lists the control accounts with their balances, and refuses a book that keeps no ledger accounts", () => {
    const { accounts, atZero } = controlAccounts(ltd.book, ltd.lines);
    expect(accounts.find((row) => row.account === "vat-liability")).toMatchObject({
      role: "VAT",
      balance: -vatControlAccount(ltd.book, ltd.lines)[0].closingBalance,
    });
    expect(atZero).toEqual([]);
    const suspense = {
      ...ltd.book,
      accounts: {
        ...ltd.book.accounts,
        liabilities: { ...ltd.book.accounts.liabilities, "suspense-account": { accountMainDescription: "Suspense" } },
      },
    };
    expect(controlAccounts(suspense, ltd.lines).accounts.at(-1)).toMatchObject({
      account: "suspense-account",
      role: "suspense",
      target: "zero",
      balance: 0,
    });
    expect(() => controlAccounts(se.book, se.lines)).toThrow(/reads a Company book's ledger accounts; this book is a SelfEmployed/);
  });
});

describe("the MCP server's reconciliation tool", () => {
  it("reconciles every bank account, signs a month off through edit_lines, and gives the VAT and control accounts", async () => {
    const session = createSession();
    loadIntoSession(session, se.book, se.lines);
    const methods = createMethods(session);
    const call = async (name, args) => (await methods["tools/call"]({ name, arguments: args })).structuredContent;

    const bank = await call("reconciliation", { date: "2025-04-30" });
    expect(bank.accounts.map((one) => one.account)).toEqual(["current-account"]);
    expect(bank.accounts[0].openItems).toHaveLength(aprilMoves.length);

    const edited = await call("edit_lines", {
      author: "Ada Mason",
      edits: [
        { edit: "markCleared", params: { entryNumbers: aprilMoves.map(({ line }) => line.entryNumber), clearedDate: "2025-04-30" } },
        {
          edit: "signOffBankReconciliation",
          params: {
            account: "current-account",
            month: "2025-04",
            signedOffBy: "Ada Mason",
            signedOffDate: "2025-05-03",
            statementBalance: statement(),
          },
        },
      ],
    });
    expect(edited.book["diya-gl:history"].map((event) => event.op)).toEqual(["markCleared", "signOffBankReconciliation"]);
    expect((await call("reconciliation", { date: "2025-04-30", statementBalance: statement() })).accounts[0]).toMatchObject({
      openItems: [],
      reconciled: true,
    });

    loadIntoSession(session, ltd.book, ltd.lines);
    expect((await call("reconciliation", { kind: "vat" })).periods).toHaveLength(1);
    expect((await call("reconciliation", { kind: "control" })).atZero).toEqual([]);
  });
});

function statement() {
  return bankLedgerBalance(se.book, se.lines, "current-account", "2025-04-30");
}
