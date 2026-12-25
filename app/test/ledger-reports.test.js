// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// ledger-reports.test.js — the ledger a bookkeeper reads: an account's
// nominal ledger with a running balance, the day books, a customer's or a
// supplier's statement, the biggest customers and suppliers, and spend by
// category. Each figure is held against the trial balance, or against a sum
// of the example's own lines taken straight from its lines.jsonl.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData, extractTaxDataFromBook } from "../lib/diya-gl-loader.js";
import { trialBalance } from "../lib/book-queries.js";
import { yearEndPostings } from "../lib/posting-rules.js";
import { nominalLedger, dayBook, statement, statements, topCounterparties, spendByCategory, ledgerReport } from "../lib/ledger-reports.js";
import { TOOLS, createSession, loadIntoSession } from "../lib/mcp/diya-gl-tools.js";
import { createMethods } from "../lib/mcp/server.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const EXAMPLES = ["precision-code-ltd/full", "brickwork-pro/ltd-vat"];

const penny = (value) => Math.round(value * 100) / 100;
const near = (a, b) => Math.abs(a - b) < 0.0051;

function loaded(example) {
  const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", example));
  const taxData = example.includes("bst") ? null : extractTaxDataFromBook(book, "ltd");
  return { book, lines, taxData, yearEnd: taxData ? yearEndPostings(book, lines, taxData) : [] };
}

describe.each(EXAMPLES)("the nominal ledger of %s", (example) => {
  const { book, lines, yearEnd } = loaded(example);
  const tb = trialBalance(book, lines, { yearEndPostings: yearEnd });

  it("closes every account on the trial balance's figure for it", () => {
    for (const { account, balance } of tb.accounts.length
      ? tb.accounts.map((a) => ({ account: a.account, balance: a.debit - a.credit }))
      : []) {
      const ledger = nominalLedger(book, lines, account, { yearEndPostings: yearEnd });
      expect({ account, ties: near(ledger.closingBalance, balance) }).toEqual({ account, ties: true });
    }
  });

  it("carries a running balance from the opening balance through each row to the closing balance", () => {
    for (const { account } of tb.accounts) {
      const ledger = nominalLedger(book, lines, account, { yearEndPostings: yearEnd });
      let previous = ledger.openingBalance;
      for (const row of ledger.rows) {
        const steps = Math.abs(row.balance - (previous + row.debit - row.credit)) < 0.0101;
        expect({ account, entry: row.entryNumber, steps }).toEqual({ account, entry: row.entryNumber, steps: true });
        previous = row.balance;
      }
      expect({ account, ok: ledger.closingBalance === (ledger.rows.at(-1)?.balance ?? ledger.openingBalance) }).toEqual({
        account,
        ok: true,
      });
      const dates = ledger.rows.map((row) => row.postingDate);
      expect([...dates].sort()).toEqual(dates);
    }
  });

  it("answers every figure to at most two places", () => {
    const ledger = nominalLedger(book, lines, "current-account", { yearEndPostings: yearEnd });
    const figures = [ledger.openingBalance, ledger.closingBalance, ledger.totals.debit, ledger.totals.credit];
    for (const row of ledger.rows) figures.push(row.debit, row.credit, row.balance);
    expect(figures.filter((value) => penny(value) !== value)).toEqual([]);
  });

  it("opens a range on the balance the lines before it leave", () => {
    const from = "2025-07-01";
    const to = "2025-09-30";
    const ledger = nominalLedger(book, lines, "current-account", { from, to, yearEndPostings: yearEnd });
    const before = trialBalance(book, lines, { to: "2025-06-30", yearEndPostings: yearEnd }).accounts.find(
      (a) => a.account === "current-account",
    );
    expect(ledger.openingBalance).toBeCloseTo(penny(before.debit - before.credit), 2);
    expect(ledger.rows.every((row) => row.postingDate >= from && row.postingDate <= to)).toBe(true);
    const through = trialBalance(book, lines, { to, yearEndPostings: yearEnd }).accounts.find((a) => a.account === "current-account");
    expect(near(ledger.closingBalance, through.debit - through.credit)).toBe(true);
  });
});

describe("the nominal ledger against figures read off the example's own lines", () => {
  it("holds the Precision Code debtors control at its opening 11160 and its closing 7540", () => {
    const { book, lines, yearEnd } = loaded("precision-code-ltd/full");
    const ledger = nominalLedger(book, lines, "trade-debtors", { yearEndPostings: yearEnd });
    expect(ledger.name).toBe("Trade debtors");
    expect(ledger.openingBalance).toBe(11160);
    expect(ledger.closingBalance).toBe(7540);
  });

  it("holds the BrickWork Pro bank account at its opening 20000 and its closing 29524.70", () => {
    const { book, lines, yearEnd } = loaded("brickwork-pro/ltd-vat");
    const ledger = nominalLedger(book, lines, "current-account", { yearEndPostings: yearEnd });
    expect(ledger.openingBalance).toBe(20000);
    expect(ledger.closingBalance).toBe(29524.7);
    expect(ledger.totals).toEqual({ debit: 134520, credit: 124995.3 });
  });

  it("follows a changed line", () => {
    const { book, lines, yearEnd } = loaded("brickwork-pro/ltd-vat");
    const target = lines.find(
      (line) =>
        line.sourceJournalID === "bank" &&
        line["diya-gl:bankAccountID"] === "current-account" &&
        line.debitCreditCode === "D" &&
        line.postingDate > "2025-04-01",
    );
    const changed = lines.map((line) => (line === target ? { ...line, amount: line.amount + 100 } : line));
    expect(nominalLedger(book, changed, "current-account", { yearEndPostings: yearEnd }).closingBalance).toBeCloseTo(29624.7, 2);
  });

  it("refuses a book that is not a Company book, and an account the book never posts to returns no rows", () => {
    const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "brickwork-pro/bst-nonvat"));
    expect(() => nominalLedger(book, lines, "current-account")).toThrow("Company");
    const company = loaded("brickwork-pro/ltd-vat");
    const empty = nominalLedger(company.book, company.lines, "9999", {});
    expect(empty.rows).toEqual([]);
    expect(empty.closingBalance).toBe(0);
  });
});

describe("the day books", () => {
  const precision = loaded("precision-code-ltd/full");
  const brick = loaded("brickwork-pro/ltd-vat");

  it("totals the sales day book to the sales in the lines, less the lines whose VAT return is outside the year", () => {
    const book = dayBook(precision.book, precision.lines, "sales");
    expect(book.rows).toHaveLength(112);
    expect(book.totals).toEqual({ gross: 424180, vat: 70280, net: 353900 });
    expect(book.apart.length).toBe(5);
    const small = dayBook(brick.book, brick.lines, "sales");
    expect(small.totals).toEqual({ gross: 135000, vat: 22500, net: 112500 });
  });

  it("totals the purchases day book to the purchases in the lines, a credit note and all", () => {
    const book = dayBook(precision.book, precision.lines, "purchases");
    expect(book.rows).toHaveLength(396);
    expect(book.totals.gross).toBe(135342.25);
    expect(book.totals.vat).toBe(20479.67);
    expect(dayBook(brick.book, brick.lines, "purchases").totals).toEqual({ gross: 88146, vat: 14691, net: 73455 });
  });

  it("shows a credit note as a negative row", () => {
    const book = dayBook(precision.book, precision.lines, "sales");
    const credit = book.rows.find((row) => row.documentType === "credit-note");
    expect(credit.gross).toBeLessThan(0);
    expect(credit.net).toBeLessThan(0);
  });

  it("keeps rows in date order and honours a date range", () => {
    const book = dayBook(precision.book, precision.lines, "sales", { from: "2025-06-01", to: "2025-06-30" });
    expect(book.rows.length).toBeGreaterThan(0);
    expect(book.rows.every((row) => row.postingDate >= "2025-06-01" && row.postingDate <= "2025-06-30")).toBe(true);
    const dates = book.rows.map((row) => row.postingDate);
    expect([...dates].sort()).toEqual(dates);
  });

  it("closes the cash book of an account on the trial balance's figure for it", () => {
    for (const { book, lines, yearEnd, balance } of [
      { ...precision, balance: 181215.43 },
      { ...brick, balance: 29524.7 },
    ]) {
      const cash = dayBook(book, lines, "bank", { bankAccountID: "current-account" });
      const account = cash.accounts.find((entry) => entry.bankAccountID === "current-account");
      expect(account.closingBalance).toBe(balance);
      expect(cash.rows.at(-1).balance).toBe(balance);
      expect(trialBalance(book, lines, { yearEndPostings: yearEnd }).accounts.find((a) => a.account === "current-account").debit).toBe(
        balance,
      );
    }
  });

  it("splits the BrickWork Pro bank account's receipts and payments as the lines state them", () => {
    const cash = dayBook(brick.book, brick.lines, "bank", { bankAccountID: "current-account" });
    expect(cash.totals).toEqual({ receipts: 134520, payments: 124995.3 });
    expect(cash.apart.map((entry) => entry.reason).join(" ")).toContain("opening balance");
  });

  it("lists the journal with debits equal to credits", () => {
    for (const { book, lines, debit } of [
      { ...precision, debit: 288660 },
      { ...brick, debit: 34880 },
    ]) {
      const journal = dayBook(book, lines, "journal");
      expect(journal.totals).toEqual({ debit, credit: debit });
    }
  });

  it("refuses a journal the day books do not cover", () => {
    expect(() => dayBook(brick.book, brick.lines, "payroll")).toThrow("sales, purchases, bank or journal");
  });
});

describe("customer and supplier statements", () => {
  const precision = loaded("precision-code-ltd/full");
  const brick = loaded("brickwork-pro/ltd-vat");

  it("totals a customer's statement to the customer's lines: Acme Corp invoiced 300000, paid 103200", () => {
    const acme = statement(precision.book, precision.lines, "customer", "Acme Corp");
    expect(acme.totals).toEqual({ charges: 300000, payments: 103200 });
    expect(acme.closingBalance).toBe(196800);
    expect(acme.rows.at(-1).balance).toBe(196800);
    expect(acme.rows.filter((row) => row.kind === "invoice")).toHaveLength(12);
  });

  it("carries the running balance as invoices add and payments take off", () => {
    const acme = statement(precision.book, precision.lines, "customer", "Acme Corp");
    let running = 0;
    for (const row of acme.rows) {
      running += row.charge - row.payment;
      expect(near(row.balance, running)).toBe(true);
    }
  });

  it("follows a changed invoice", () => {
    const target = precision.lines.find(
      (line) => line.sourceJournalID === "sales" && line.detailComment === "Acme Corp" && !line["diya-gl:vatPeriodEnd"],
    );
    const changed = precision.lines.map((line) => (line === target ? { ...line, amount: line.amount + 50 } : line));
    const acme = statement(precision.book, changed, "customer", "Acme Corp");
    expect(acme.totals.charges).toBe(300050);
    expect(acme.closingBalance).toBe(196850);
  });

  it("matches a name without regard to case or spacing", () => {
    expect(statement(precision.book, precision.lines, "customer", "  acme corp ").closingBalance).toBe(196800);
  });

  it("ties every customer statement, what no statement owns, and the opening balance to the trial balance's debtors", () => {
    for (const { book, lines, yearEnd, expected } of [
      { ...precision, expected: 7540 },
      { ...brick, expected: 12060 },
    ]) {
      const all = statements(book, lines, "customer");
      const closing = all.counterparties.reduce((sum, entry) => sum + entry.closingBalance, 0);
      expect(near(nominalLedger(book, lines, "trade-debtors", { yearEndPostings: yearEnd }).closingBalance, expected)).toBe(true);
      const control = nominalLedger(book, lines, "trade-debtors");
      expect(near(control.openingBalance + closing - all.unattributed.payments, expected)).toBe(true);
    }
  });

  it("ties every supplier statement, what no statement owns, and the opening balance to the trial balance's creditors", () => {
    for (const { book, lines, yearEnd, expected } of [
      { ...precision, expected: -11182.25 },
      { ...brick, expected: -2718 },
    ]) {
      const all = statements(book, lines, "supplier");
      const closing = all.counterparties.reduce((sum, entry) => sum + entry.closingBalance, 0);
      expect(near(nominalLedger(book, lines, "trade-creditors", { yearEndPostings: yearEnd }).closingBalance, expected)).toBe(true);
      // The lines alone: the hire purchase register's year-end posting to trade creditors belongs to no supplier.
      const control = nominalLedger(book, lines, "trade-creditors");
      expect(near(-control.openingBalance + closing - all.unattributed.payments, -control.closingBalance)).toBe(true);
    }
  });

  it("ties the statements to the control account over a range, the payments no statement owns before it collapsing into an opening figure", () => {
    for (const { book, lines, side, account, sign } of [
      { ...precision, side: "customer", account: "trade-debtors", sign: 1 },
      { ...precision, side: "supplier", account: "trade-creditors", sign: -1 },
      { ...brick, side: "customer", account: "trade-debtors", sign: 1 },
      { ...brick, side: "supplier", account: "trade-creditors", sign: -1 },
    ]) {
      const control = nominalLedger(book, lines, account);
      const whole = statements(book, lines, side);
      for (const from of ["2025-08-01", "2026-01-01"]) {
        const part = statements(book, lines, side, { from });
        const closing = part.counterparties.reduce((sum, entry) => sum + entry.closingBalance, 0);
        const unattributed = part.unattributed.openingPayments + part.unattributed.payments;
        expect(near(unattributed, whole.unattributed.payments), `${side} ${from}`).toBe(true);
        expect(near(sign * control.openingBalance + closing - unattributed, sign * control.closingBalance), `${side} ${from}`).toBe(true);
        expect(part.unattributed.rows.every((row) => row.postingDate >= from)).toBe(true);
      }
    }
  });

  it("splits Precision Code's 274700 of customer receipts no statement owns at 1 August: 93680 before, 181020 from it", () => {
    const part = statements(precision.book, precision.lines, "customer", { from: "2025-08-01" });
    expect(part.unattributed).toMatchObject({ openingPayments: 93680, payments: 181020 });
    expect(statements(precision.book, precision.lines, "customer").unattributed).toMatchObject({ openingPayments: 0, payments: 274700 });
  });

  it("takes a CIS deduction off what the customer owes", () => {
    const all = statements(brick.book, brick.lines, "customer");
    expect(all.counterparties.some((entry) => entry.rows.some((row) => row.kind === "cis-deduction"))).toBe(true);
  });

  it("opens a ranged statement on the balance before it", () => {
    const whole = statement(precision.book, precision.lines, "customer", "Acme Corp");
    const part = statement(precision.book, precision.lines, "customer", "Acme Corp", { from: "2025-08-01" });
    expect(part.closingBalance).toBe(whole.closingBalance);
    expect(part.openingBalance + part.totals.charges - part.totals.payments).toBeCloseTo(part.closingBalance, 2);
    expect(part.rows.every((row) => row.postingDate >= "2025-08-01")).toBe(true);
  });

  it("states a supplier the other way up: invoices owed, payments out", () => {
    const ford = statement(precision.book, precision.lines, "supplier", "Ford");
    expect(ford.totals.charges).toBe(36000);
    expect(ford.closingBalance).toBeCloseTo(ford.totals.charges - ford.totals.payments, 2);
  });

  it("names the sides it accepts", () => {
    expect(() => statement(precision.book, precision.lines, "client", "Acme Corp")).toThrow("customer or supplier");
  });
});

describe("top customers and suppliers, and spend by category", () => {
  const precision = loaded("precision-code-ltd/full");
  const brick = loaded("brickwork-pro/ltd-vat");

  it("ranks customers by what they were invoiced, net of credit notes", () => {
    const top = topCounterparties(precision.book, precision.lines, "customer", { top: 3 });
    expect(top.rows.map((row) => [row.counterparty, row.gross])).toEqual([
      ["Acme Corp", 300000],
      ["TechStart Ltd", 28800],
      ["Private buyer", 15000],
    ]);
    expect(top.total.gross).toBe(424180);
    expect(top.rows[0].share).toBeCloseTo(300000 / 424180, 3);
  });

  it("ranks suppliers", () => {
    const top = topCounterparties(brick.book, brick.lines, "supplier", { top: 3 });
    expect(top.rows.map((row) => [row.counterparty, row.gross])).toEqual([
      ["JB Plastering", 19800],
      ["Jewson", 17280],
      ["Smith Bricklaying", 16200],
    ]);
  });

  it("groups spend by account with the account's name and a net figure that sums to the purchases' net", () => {
    const spend = spendByCategory(precision.book, precision.lines, {});
    expect(spend.rows[0]).toMatchObject({ accountMainID: "fixed-asset-purchases" });
    expect(spend.rows[0].net).toBeCloseTo(52500, 2);
    expect(spend.rows[0].name).toBeTruthy();
    expect(spend.total.gross).toBe(135342.25);
    const sum = spend.rows.reduce((total, row) => total + row.net, 0);
    expect(sum).toBeCloseTo(spend.total.net, 1);
    expect(spendByCategory(brick.book, brick.lines, { top: 2 }).rows.map((row) => row.accountMainID)).toEqual([
      "subcontractors",
      "stock-and-materials",
    ]);
  });

  it("honours a date range", () => {
    const spend = spendByCategory(brick.book, brick.lines, { from: "2025-04-01", to: "2025-04-30" });
    const book = dayBook(brick.book, brick.lines, "purchases", { from: "2025-04-01", to: "2025-04-30" });
    expect(spend.total.gross).toBe(book.totals.gross);
  });

  it("refuses a top of nought", () => {
    expect(() => topCounterparties(brick.book, brick.lines, "customer", { top: 0 })).toThrow("top");
  });
});

describe("the ledger tool", () => {
  const { book, lines, taxData, yearEnd } = loaded("brickwork-pro/ltd-vat");
  const call = async (args) => {
    const session = createSession();
    loadIntoSession(session, book, lines);
    return (await createMethods(session)["tools/call"]({ name: "ledger", arguments: args })).structuredContent;
  };
  const same = (value) => JSON.parse(JSON.stringify(value));

  it("is listed with a report argument that names each view", () => {
    expect(TOOLS.ledger.inputSchema.properties.report.enum).toEqual([
      "nominal",
      "dayBook",
      "statement",
      "statements",
      "top",
      "spend",
      "aged",
      "project",
      "cashFlow",
      "keyFigures",
      "budget",
    ]);
    expect(TOOLS.ledger.inputSchema.required).toEqual(["report"]);
  });

  it("answers each view with the engine function's own figures", async () => {
    expect(await call({ report: "nominal", account: "trade-debtors" })).toEqual(
      same(nominalLedger(book, lines, "trade-debtors", { yearEndPostings: yearEnd })),
    );
    expect(await call({ report: "dayBook", journal: "sales" })).toEqual(same(dayBook(book, lines, "sales")));
    expect(await call({ report: "statement", side: "customer", counterparty: "Northgate Contracts" })).toEqual(
      same(statement(book, lines, "customer", "Northgate Contracts")),
    );
    expect(await call({ report: "statements", side: "supplier" })).toEqual(same(statements(book, lines, "supplier")));
    expect(await call({ report: "top", side: "customer", top: 2 })).toEqual(same(topCounterparties(book, lines, "customer", { top: 2 })));
    expect(await call({ report: "spend", top: 2 })).toEqual(same(spendByCategory(book, lines, { top: 2 })));
  });

  it("names what a view is missing", async () => {
    await expect(call({ report: "nominal" })).rejects.toThrow("account");
    await expect(call({ report: "statement", side: "customer" })).rejects.toThrow("counterparty");
    await expect(call({ report: "balances" })).rejects.toThrow("report must be one of");
  });

  it("is the same function ledgerReport runs", async () => {
    expect(await call({ report: "dayBook", journal: "journal" })).toEqual(
      same(ledgerReport(book, lines, taxData, { report: "dayBook", journal: "journal" })),
    );
  });
});
