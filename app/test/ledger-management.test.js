// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// ledger-management.test.js — the management reports: cash flow and runway,
// key figures (gross margin, overheads, debtor and creditor days) and budget
// against actual. Each figure is held against a sum read off the example's
// own lines or trial balance, or worked by hand on a small book.

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { ACCOUNT_CODES } from "../lib/account-codes.js";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { migrateToV5 } from "../lib/diya-gl-v5.js";
import { trialBalance } from "../lib/book-queries.js";
import { setBudget } from "../lib/diya-gl-edits.js";
import { cashFlow, keyFigures, budgetAgainstActual, nominalLedger, agedBalances, ledgerReport } from "../lib/ledger-reports.js";
import { TOOLS, createSession, loadIntoSession } from "../lib/mcp/diya-gl-tools.js";
import { createMethods } from "../lib/mcp/server.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const TRADE_TABLES = new Set(["sales", "purchases"]);
const TRADE_ACCOUNTS = new Set(
  ACCOUNT_CODES.ltd
    .filter(({ chartTable, longCode }) => TRADE_TABLES.has(chartTable) && longCode !== "fixed-asset-purchases")
    .map(({ longCode }) => longCode),
);
const near = (a, b, tolerance = 0.0051) => Math.abs(a - b) < tolerance;
const raw = (example) =>
  readFileSync(resolve(ROOT, "examples", example, "lines.jsonl"), "utf8")
    .trim()
    .split("\n")
    .map(JSON.parse);
const precision = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd", "full"));
const brick = loadDiyaGlData(resolve(ROOT, "examples", "brickwork-pro", "ltd-vat"));

// ── Cash flow ────────────────────────────────────────────────────────────

const bankLine = (entryNumber, postingDate, code, amount, bankCode, extra = {}) => ({
  entryNumber,
  "sourceJournalID": "bank",
  postingDate,
  "accountMainID": "current-account",
  "debitCreditCode": code,
  amount,
  "documentType": "bank-statement",
  "detailComment": "Someone",
  "diya-gl:bankCode": bankCode,
  "diya-gl:bankAccountID": "current-account",
  ...extra,
});
const SMALL_BOOK = {
  documentInfo: { periodCoveredStart: "2026-01-01", periodCoveredEnd: "2026-03-31" },
  entityInformation: { "diya-gl:product": "Company" },
  accounts: { bank: { "current-account": "Current account" } },
};
const SMALL_LINES = [
  bankLine("B0", "2025-12-31", "D", 10000, "DR"),
  bankLine("B1", "2026-01-10", "D", 1000, "DR"),
  bankLine("B2", "2026-01-20", "C", 4000, "CR"),
  bankLine("B3", "2026-02-05", "D", 2000, "DR"),
  bankLine("B4", "2026-02-15", "C", 5000, "CR"),
  bankLine("B5", "2026-02-20", "C", 800, "X"),
  bankLine("B6", "2026-03-03", "D", 1500, "DR"),
  bankLine("B7", "2026-03-25", "C", 4500, "CR"),
];

describe("cash flow worked by hand", () => {
  const flow = cashFlow(SMALL_BOOK, SMALL_LINES);

  it("opens on the bank balance before the period and closes each month on its running balance", () => {
    expect(flow.openingBalance).toBe(10000);
    expect(
      flow.months.map((month) => [month.month, month.receipts, month.payments, month.net, month.transfers, month.closingBalance]),
    ).toEqual([
      ["2026-01", 1000, 4000, -3000, 0, 7000],
      ["2026-02", 2000, 5000, -3000, -800, 3200],
      ["2026-03", 1500, 4500, -3000, 0, 200],
    ]);
    expect(flow.closingBalance).toBe(200);
    expect(flow.totals).toEqual({ receipts: 4500, payments: 13500, net: -9000, transfers: -800 });
  });

  it("works the runway from the average change in cash over the last months: 200 at 3266.67 a month is under one month", () => {
    expect(flow.averageMonthlyNet).toBe(-3266.67);
    expect(flow.runwayMonths).toBe(0.1);
    expect(cashFlow(SMALL_BOOK, SMALL_LINES, { months: 1 }).averageMonthlyNet).toBe(-3000);
  });

  it("gives the months of cash left at the pace of the last two months", () => {
    const richer = [bankLine("B9", "2025-12-30", "D", 20000, "DR"), ...SMALL_LINES];
    const answer = cashFlow(SMALL_BOOK, richer, { months: 2 });
    expect(answer.averageMonthlyNet).toBe(-3400);
    expect(answer.runwayMonths).toBe(5.9);
  });

  it("gives no runway when the last months took in more than they paid", () => {
    const flush = [...SMALL_LINES, bankLine("B8", "2026-03-30", "D", 9000, "DR")];
    const answer = cashFlow(SMALL_BOOK, flush, { months: 1 });
    expect(answer.averageMonthlyNet).toBe(6000);
    expect(answer.runwayMonths).toBeNull();
  });

  it("leaves a line dated after the range out of every month", () => {
    expect(cashFlow(SMALL_BOOK, SMALL_LINES, { to: "2026-02-28" }).closingBalance).toBe(3200);
  });
});

describe.each([
  ["precision-code-ltd/full", precision],
  ["brickwork-pro/ltd-vat", brick],
])("cash flow of %s", (example, data) => {
  const flow = cashFlow(data.book, data.lines);
  const lines = raw(example);
  const banks = [
    ...new Set(
      lines.filter((line) => line.sourceJournalID === "bank").map((line) => String(line["diya-gl:bankAccountID"] ?? line.accountMainID)),
    ),
  ];

  it("closes on the closing balance of the bank accounts' ledgers", () => {
    const ledgerClosing = banks.reduce((sum, id) => sum + nominalLedger(data.book, data.lines, id).closingBalance, 0);
    expect(near(flow.closingBalance, ledgerClosing)).toBe(true);
  });

  it("adds opening, net and transfers up to the closing balance, month by month", () => {
    let running = flow.openingBalance;
    for (const month of flow.months) {
      running += month.net + month.transfers;
      expect(near(running, month.closingBalance, 0.0101)).toBe(true);
    }
    expect(near(running, flow.closingBalance, 0.0101)).toBe(true);
  });

  it("totals receipts and payments from the bank lines, leaving out the transfers between accounts and the opening balances the opening journal carries", () => {
    const opening = new Set(flow.apart.map((entry) => entry.entryNumber));
    const counted = lines.filter(
      (line) => line.sourceJournalID === "bank" && line["diya-gl:bankCode"] !== "X" && !opening.has(line.entryNumber),
    );
    const receipts = counted.filter((line) => line.debitCreditCode === "D").reduce((sum, line) => sum + line.amount, 0);
    const payments = counted.filter((line) => line.debitCreditCode === "C").reduce((sum, line) => sum + line.amount, 0);
    expect(near(flow.totals.receipts, receipts)).toBe(true);
    expect(near(flow.totals.payments, payments)).toBe(true);
  });

  it("opens on the sum of the bank accounts' opening balance lines", () => {
    const opening = lines.filter((line) => flow.apart.some((entry) => entry.entryNumber === line.entryNumber));
    expect(opening.length).toBeGreaterThan(0);
    expect(
      near(
        flow.openingBalance,
        opening.reduce((sum, line) => sum + (line.debitCreditCode === "C" ? -line.amount : line.amount), 0),
      ),
    ).toBe(true);
  });
});

describe("cash flow of a sole trader's book", () => {
  const soleTrader = loadDiyaGlData(resolve(ROOT, "examples", "brickwork-pro", "se-vat"));
  const data = migrateToV5(soleTrader.book, soleTrader.lines);
  const flow = cashFlow(data.book, data.lines);

  it("opens on the balance brought forward and leaves it out of the first month's receipts", () => {
    const broughtForward = data.lines.find((line) => line["diya-gl:bankCode"] === "BC");
    expect([broughtForward.postingDate, broughtForward.debitCreditCode, broughtForward.amount]).toEqual(["2025-04-01", "D", 15000]);
    const aprilIn = data.lines
      .filter((line) => line.sourceJournalID === "bank" && line.debitCreditCode === "D" && line.postingDate.startsWith("2025-04"))
      .reduce((sum, line) => sum + line.amount, 0);
    expect(flow.openingBalance).toBe(15000);
    expect(flow.months[0]).toMatchObject({ month: "2025-04", receipts: aprilIn - 15000, closingBalance: 20588.7 });
    expect(flow.months[0].receipts).toBe(11880);
    const moved = data.lines
      .filter((line) => line.sourceJournalID === "bank")
      .reduce((sum, line) => sum + (line.debitCreditCode === "C" ? -line.amount : line.amount), 0);
    expect(near(flow.closingBalance, moved)).toBe(true);
    expect(flow.closingBalance).toBe(23600.7);
  });
});

// ── Key figures ──────────────────────────────────────────────────────────

describe("key figures read off the trial balance's accounts", () => {
  const figures = keyFigures(precision.book, precision.lines);

  it("takes turnover from the turnover accounts and cost of sales from the cost of sales accounts", () => {
    expect(figures.turnover).toBe(341700);
    expect(figures.costOfSales).toBe(14786.67);
    expect(figures.grossProfit).toBe(326913.33);
  });

  it("works the gross margin as gross profit over turnover", () => {
    expect(figures.grossMargin).toBeCloseTo((341700 - 14786.6667) / 341700, 4);
    expect(figures.grossMargin).toBe(0.9567);
  });

  it("totals the overheads from the administrative expense accounts, net of the income they carry", () => {
    const hand =
      300 -
      12500 +
      5000 +
      800 +
      12000 +
      1200 +
      800 +
      1350 +
      950 +
      1314.9996 +
      3800 +
      1635 +
      291.6667 +
      1550.0004 +
      6434.25 +
      1800 +
      600 +
      3800 +
      500 +
      3000 +
      750 +
      3935 +
      6600 -
      6600 +
      12576 +
      6926.4 +
      68400;
    expect(near(figures.overheads, hand)).toBe(true);
  });

  it("leaves nothing out: gross profit less overheads less the rest is the trial balance's profit", () => {
    const tb = trialBalance(precision.book, precision.lines).accounts;
    const profit = tb
      .filter(
        (row) =>
          row.account === "interest-received" ||
          TRADE_ACCOUNTS.has(row.account) ||
          /^(bank-|directors-paye|employers-ni|paye-wages)/.test(row.account),
      )
      .reduce((sum, row) => sum + row.credit - row.debit, 0);
    expect(near(figures.grossProfit - figures.overheads - figures.otherCharges, profit, 0.011)).toBe(true);
  });

  it("holds the margin of a book with no turnover as null", () => {
    expect(keyFigures(SMALL_BOOK, SMALL_LINES).grossMargin).toBeNull();
  });
});

describe.each([
  ["precision-code-ltd/full", precision, 424180, 135342.25],
  ["brickwork-pro/ltd-vat", brick, 135000, 88146],
])("debtor and creditor days of %s", (example, data, salesGross, purchasesGross) => {
  const figures = keyFigures(data.book, data.lines);

  it("counts the days in the period inclusive of both ends", () => {
    expect(figures.days).toBe(365);
  });

  it("works debtor days as the trade debtors ledger over gross sales, times the days", () => {
    const debtors = nominalLedger(data.book, data.lines, "trade-debtors").closingBalance;
    expect(figures.debtors.balance).toBe(debtors);
    expect(figures.debtors.balance).toBe(agedBalances(data.book, data.lines, "customer").total);
    expect(figures.debtors.invoiced).toBe(salesGross);
    expect(figures.debtors.days).toBeCloseTo((debtors / salesGross) * 365, 2);
  });

  it("works creditor days as the trade creditors ledger over gross purchases, times the days", () => {
    const creditors = -nominalLedger(data.book, data.lines, "trade-creditors").closingBalance;
    const aged = agedBalances(data.book, data.lines, "supplier").total;
    expect(figures.creditors.balance).toBe(aged);
    expect(figures.creditors.invoiced).toBe(purchasesGross);
    expect(figures.creditors.days).toBeCloseTo((aged / purchasesGross) * 365, 2);
    if (example.startsWith("brickwork")) expect(aged).toBe(creditors);
  });
});

describe("a range for the key figures", () => {
  it("reads one month: its turnover, and the days of the month", () => {
    const april = keyFigures(precision.book, precision.lines, { from: "2025-04-01", to: "2025-04-30" });
    expect(april.days).toBe(30);
    const month = trialBalance(precision.book, precision.lines, { from: "2025-04-01", to: "2025-04-30" }).accounts;
    const sum = (ids, side) => ids.reduce((total, id) => total + (month.find((row) => row.account === id)?.[side] ?? 0), 0);
    expect(april.turnover).toBeCloseTo(
      sum(["sales-product-a", "sales-product-b", "sales-product-c", "other-income", "investment-grants-received"], "credit"),
      2,
    );
    expect(april.turnover).toBe(27833.33);
    expect(april.costOfSales).toBeCloseTo(sum(["stock-and-materials", "subcontractors", "other-direct-costs"], "debit"), 2);
    expect(april.costOfSales).toBe(737.5);
  });
});

// ── Budget against actual ────────────────────────────────────────────────

describe("budget against actual", () => {
  const v5 = migrateToV5(precision.book, precision.lines);
  const rows = [
    { accountMainID: "sales-product-a", month: "2025-04", amount: 28000 },
    { accountMainID: "sales-product-a", month: "2025-05", amount: 25000 },
    { accountMainID: "rent-and-rates", month: "2025-04", amount: 1000 },
    { accountMainID: "rent-and-rates", month: "2025-05", amount: 1100 },
    { accountMainID: "stock-and-materials", month: "2025-04", amount: 400 },
    { accountMainID: "sales-product-a", month: "2025-04", amount: 30000, kind: "forecast" },
    { accountMainID: "sales-product-a", month: "2026-09", amount: 99999 },
    { accountMainID: "current-account", month: "2025-04", amount: 5 },
  ];
  const book = rows.reduce((current, row) => setBudget(current, v5.lines, row), v5.book);
  const range = { from: "2025-04-01", to: "2025-05-31" };
  const report = budgetAgainstActual(book, v5.lines, range);
  const account = (id) => report.accounts.find((row) => row.accountMainID === id);
  const actualOf = (id, from, to) => {
    const row = trialBalance(book, v5.lines, { from, to }).accounts.find((entry) => entry.account === id);
    return row ? row.credit - row.debit : 0;
  };

  it("sets each budgeted account's budget over the months against what the lines posted", () => {
    expect(account("sales-product-a")).toMatchObject({ kind: "income", budget: 53000 });
    expect(near(account("sales-product-a").actual, actualOf("sales-product-a", "2025-04-01", "2025-05-31"))).toBe(true);
    expect(account("rent-and-rates")).toMatchObject({ kind: "expense", budget: 2100, actual: 2000, variance: -100, favourable: true });
    expect(account("stock-and-materials")).toMatchObject({ kind: "expense", budget: 400, favourable: false });
    expect(near(account("stock-and-materials").actual, -actualOf("stock-and-materials", "2025-04-01", "2025-05-31"))).toBe(true);
  });

  it("anchors April's rent and sales to the lines", () => {
    const april = report.months.find((month) => month.month === "2025-04");
    expect(april.accounts.find((row) => row.accountMainID === "rent-and-rates")).toMatchObject({
      budget: 1000,
      actual: 1000,
      variance: 0,
      favourable: true,
    });
    expect(april.accounts.find((row) => row.accountMainID === "sales-product-a")).toMatchObject({
      budget: 28000,
      actual: 25333.33,
      variance: -2666.67,
      favourable: false,
    });
  });

  it("totals income, expense and profit for the budget and for the actual", () => {
    expect(report.totals.budget).toEqual({ income: 53000, expense: 2500, profit: 50500 });
    const incomeActual = account("sales-product-a").actual;
    const expenseActual = account("rent-and-rates").actual + account("stock-and-materials").actual;
    expect(near(report.totals.actual.income, incomeActual)).toBe(true);
    expect(near(report.totals.actual.expense, expenseActual)).toBe(true);
    expect(near(report.totals.actual.profit, incomeActual - expenseActual)).toBe(true);
  });

  it("holds the rest of the books' profit and loss in unbudgeted, so the two add up to the trial balance", () => {
    const tb = trialBalance(book, v5.lines, range).accounts;
    const pl = tb
      .filter((row) => TRADE_ACCOUNTS.has(row.account))
      .concat(tb.filter((row) => /^(bank-|directors-paye|employers-ni|paye-wages|interest-received)/.test(row.account)));
    const income = pl.filter((row) => row.credit > row.debit).reduce((sum, row) => sum + row.credit - row.debit, 0);
    const expense = pl.filter((row) => row.debit >= row.credit).reduce((sum, row) => sum + row.debit - row.credit, 0);
    expect(near(report.totals.actual.profit + report.unbudgeted.profit, income - expense, 0.02)).toBe(true);
  });

  it("reads forecast rows when asked, and a month outside the range or a non-profit-and-loss account is set apart", () => {
    const forecast = budgetAgainstActual(book, v5.lines, { ...range, kind: "forecast" });
    expect(forecast.kind).toBe("forecast");
    expect(forecast.accounts.map((row) => [row.accountMainID, row.budget])).toEqual([["sales-product-a", 30000]]);
    expect(report.apart.map((entry) => [entry.accountMainID, entry.month, entry.reason])).toEqual([
      ["current-account", "2025-04", "Not a profit and loss account"],
    ]);
  });

  it("answers an empty budget with no accounts", () => {
    const none = budgetAgainstActual(v5.book, v5.lines, range);
    expect(none.accounts).toEqual([]);
    expect(none.totals.budget).toEqual({ income: 0, expense: 0, profit: 0 });
  });
});

// ── The tool ─────────────────────────────────────────────────────────────

describe("the management reports through the ledger tool", () => {
  const call = async (args) => {
    const session = createSession();
    loadIntoSession(session, brick.book, brick.lines);
    return (await createMethods(session)["tools/call"]({ name: "ledger", arguments: args })).structuredContent;
  };
  const same = (value) => JSON.parse(JSON.stringify(value));

  it("lists cashFlow, keyFigures and budget with their arguments", () => {
    expect(TOOLS.ledger.inputSchema.properties.report.enum).toEqual(expect.arrayContaining(["cashFlow", "keyFigures", "budget"]));
    expect(TOOLS.ledger.inputSchema.properties.months.type).toBe("integer");
    expect(TOOLS.ledger.inputSchema.properties.kind.enum).toEqual(["budget", "forecast"]);
  });

  it("answers with the engine functions' own figures", async () => {
    expect(await call({ report: "cashFlow", months: 2 })).toEqual(same(cashFlow(brick.book, brick.lines, { months: 2 })));
    expect(await call({ report: "keyFigures", from: "2025-04-01", to: "2025-09-30" })).toEqual(
      same(keyFigures(brick.book, brick.lines, { from: "2025-04-01", to: "2025-09-30" })),
    );
    expect(await call({ report: "budget" })).toEqual(same(ledgerReport(brick.book, brick.lines, null, { report: "budget" })));
  });

  it("refuses key figures and budget on a book that is not a Company's, and still gives its cash flow", async () => {
    const sole = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd", "bst"));
    expect(() => keyFigures(sole.book, sole.lines)).toThrow("Company");
    expect(() => budgetAgainstActual(sole.book, sole.lines)).toThrow("Company");
    expect(cashFlow(sole.book, sole.lines).months.length).toBeGreaterThan(0);
  });
});
