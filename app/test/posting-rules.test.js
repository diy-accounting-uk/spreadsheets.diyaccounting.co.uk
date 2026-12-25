// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// posting-rules.test.js — the trial balance summed from the posting rules
// ties, account by account, to the calculator's own trial balance rows for
// the Company examples; one bank code moves exactly the two accounts it
// names; a line the rules do not know throws, naming the line.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { ACCOUNT_CODES } from "../lib/account-codes.js";
import { loadDiyaGlData, diyaGlToScenario, extractTaxDataFromBook } from "../lib/diya-gl-loader.js";
import { calculateLtdTrialBalance, journalTrialBalanceRow } from "../lib/calculators/ltd.js";
import { REGISTER_OWNED_ACCOUNTS } from "../lib/journal-accounts.js";
import { postingsOf, yearEndPostings } from "../lib/posting-rules.js";
import { trialBalance } from "../lib/book-queries.js";
import { CLOSE_ROWS, RETAINED_EARNINGS, ROW_OF_ACCOUNT } from "./helpers/trial-balance-rows.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

const pence = (pounds) => Math.round(pounds * 100);
// Two figures agree to the penny when they part by less than half of one.
const toThePenny = (a, b) => Math.abs(a - b) < 0.005;
const balanceOf = (row) => row.debit - row.credit;

function example(name) {
  const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", name));
  const taxData = extractTaxDataFromBook(book, "ltd");
  const { trialBalance: rows } = calculateLtdTrialBalance(book, lines, taxData, diyaGlToScenario(book, lines, "ltd"));
  return { book, lines, taxData, rows };
}

// Each calculator row against the sum of the closing balances of the accounts that feed it.
function tie({ book, lines, taxData, rows }) {
  const balances = trialBalance(book, lines, { yearEndPostings: yearEndPostings(book, lines, taxData) }).accounts;
  const unmapped = balances.filter((row) => row.account !== RETAINED_EARNINGS && ROW_OF_ACCOUNT[row.account] === undefined);
  const byRow = new Map();
  for (const row of balances) {
    if (row.account === RETAINED_EARNINGS) continue;
    const target = ROW_OF_ACCOUNT[row.account];
    if (target !== undefined) byRow.set(target, (byRow.get(target) ?? 0) + balanceOf(row));
  }
  const tiedRows = new Set([...Object.values(ROW_OF_ACCOUNT), ...CLOSE_ROWS]);
  const calculatorRows = Object.keys(rows)
    .filter((cell) => /^EJ\d+$/.test(cell) && cell !== "EJ91")
    .map((cell) => Number(cell.slice(2)));
  const differences = [];
  for (const row of new Set(Object.values(ROW_OF_ACCOUNT))) {
    const fromLines = byRow.get(row) ?? 0;
    const calculator = rows[`EJ${row}`] ?? 0;
    if (!toThePenny(fromLines, calculator)) differences.push({ row, fromLines, calculator });
  }
  const retained = balances.find((row) => row.account === RETAINED_EARNINGS);
  const closeRows = CLOSE_ROWS.reduce((total, row) => total + (rows[`EJ${row}`] ?? 0), 0);
  if (!toThePenny(retained ? balanceOf(retained) : 0, closeRows)) {
    differences.push({ row: "43+49", fromLines: retained ? balanceOf(retained) : 0, calculator: closeRows });
  }
  const nonNilRows = [...new Set(Object.values(ROW_OF_ACCOUNT))].filter((row) => pence(rows[`EJ${row}`] ?? 0) !== 0).length;
  return { unmapped, untied: calculatorRows.filter((row) => !tiedRows.has(row)), differences, nonNilRows };
}

describe("the trial balance from the posting rules ties to the calculator's trial balance", () => {
  for (const name of ["precision-code-ltd", "brickwork-pro", "brickwork-pro-accruals/ltd", "brickwork-pro-payroll/ltd"]) {
    it(`ties every row of ${name} to the penny, rows 43 and 49 together to retained earnings`, () => {
      const outcome = tie(example(name));
      expect(outcome.unmapped).toEqual([]);
      expect(outcome.untied).toEqual([]);
      expect(outcome.differences).toEqual([]);
      expect(outcome.nonNilRows).toBeGreaterThan(15);
    });
  }

  it("posts an in-year journal on each account to the row that account already feeds", () => {
    const declared = new Set(ACCOUNT_CODES.ltd.filter(({ chartTable }) => chartTable).map(({ longCode }) => longCode));
    const chartAccounts = Object.keys(ROW_OF_ACCOUNT).filter((account) => declared.has(account));
    const takesJournals = chartAccounts.filter((account) => REGISTER_OWNED_ACCOUNTS[account] === undefined);
    expect(takesJournals.length).toBeGreaterThan(40);
    for (const account of takesJournals) expect(journalTrialBalanceRow(account), account).toBe(ROW_OF_ACCOUNT[account]);
    expect(journalTrialBalanceRow("retained-earnings")).toBe(43);
  });

  it("holds debits equal to credits for the year with the year-end postings", () => {
    const { book, lines, taxData } = example("precision-code-ltd");
    const { totals } = trialBalance(book, lines, { yearEndPostings: yearEndPostings(book, lines, taxData) });
    expect(toThePenny(totals.debit, totals.credit)).toBe(true);
    expect(totals.debit).toBeGreaterThan(0);
  });
});

describe("a bank code names the two accounts its line moves", () => {
  it("moves exactly the old code's account and the new code's account when one supplier payment is recoded to VAT", () => {
    const { book, lines } = example("precision-code-ltd");
    const payment = lines.find(
      (line) => line.sourceJournalID === "bank" && line["diya-gl:bankCode"] === "CR" && line.debitCreditCode === "C",
    );
    const recoded = lines.map((line) => (line === payment ? { ...line, "diya-gl:bankCode": "RV" } : line));
    const before = new Map(trialBalance(book, lines).accounts.map((row) => [row.account, balanceOf(row)]));
    const after = new Map(trialBalance(book, recoded).accounts.map((row) => [row.account, balanceOf(row)]));
    const moved = {};
    for (const account of new Set([...before.keys(), ...after.keys()])) {
      const change = pence(after.get(account) ?? 0) - pence(before.get(account) ?? 0);
      if (change !== 0) moved[account] = change;
    }
    expect(moved).toEqual({ "trade-creditors": -pence(payment.amount), "vat-liability": pence(payment.amount) });
  });
});

describe("postingsOf", () => {
  const { book, lines } = example("precision-code-ltd");

  it("throws, naming the line, on a journal the rules do not know", () => {
    const line = { ...lines.find((entry) => entry.sourceJournalID === "sales"), sourceJournalID: "receipts", entryNumber: "ODD-1" };
    expect(() => postingsOf(book, line, lines)).toThrow(/ODD-1/);
  });

  it("throws, naming the line, on a sale to an account no Sales column takes", () => {
    const line = { ...lines.find((entry) => entry.sourceJournalID === "sales"), accountMainID: "4999", entryNumber: "ODD-2" };
    expect(() => postingsOf(book, line, lines)).toThrow(/ODD-2/);
  });

  it("throws, naming the line, on a bank code the workbook has no column for on its side", () => {
    const line = { ...lines.find((entry) => entry.sourceJournalID === "bank" && entry.debitCreditCode === "C"), "diya-gl:bankCode": "K" };
    expect(() => postingsOf(book, line, lines)).toThrow(new RegExp(line.entryNumber));
  });

  it("lists an in-year journal entry on stock, which the stock count owns, apart and leaves it out of the totals", () => {
    const inYear = lines.filter((line) => line.sourceJournalID === "journal" && !String(line.documentReference).startsWith("OB-"));
    expect(inYear.length).toBeGreaterThan(0);
    const { apart, accounts } = trialBalance(book, lines);
    for (const line of inYear) expect(apart.map((entry) => entry.entryNumber)).toContain(line.entryNumber);
    const withoutThem = trialBalance(
      book,
      lines.filter((line) => !inYear.includes(line)),
    ).accounts;
    expect(accounts).toEqual(withoutThem);
  });

  it("splits a sale into debtors, income and VAT that balance", () => {
    const sale = lines.find(
      (line) => line.sourceJournalID === "sales" && line.documentType !== "credit-note" && !line["diya-gl:cisDeduction"],
    );
    const postings = postingsOf(book, sale, lines);
    expect(postings.map((posting) => posting.account).sort()).toEqual(
      ["trade-debtors", "vat-liability", String(sale.accountMainID)].sort(),
    );
    const debit = postings.reduce((total, posting) => total + posting.debit, 0);
    const credit = postings.reduce((total, posting) => total + posting.credit, 0);
    expect(pence(debit)).toBe(pence(sale.amount));
    expect(pence(credit)).toBe(pence(sale.amount));
  });

  it("sums a month on its own, dropping lines dated outside it", () => {
    const month = trialBalance(book, lines, { from: "2025-06-01", to: "2025-06-30" });
    const june = lines.filter((line) => String(line.postingDate).startsWith("2025-06"));
    expect(trialBalance(book, june).accounts).toEqual(month.accounts);
    expect(toThePenny(month.totals.debit, month.totals.credit)).toBe(true);
  });
});
