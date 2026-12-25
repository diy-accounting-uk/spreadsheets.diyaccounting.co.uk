// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// account-order.test.js — accounts are listed in the order of the book's
// chart: a book that names them by long code lists them as its number twin
// does, and an account of the book's own keeps its place.

import { dirname, resolve } from "path";
import { fileURLToPath } from "url";
import { describe, expect, it } from "vitest";
import { ACCOUNT_CODES, accountEntriesOf, accountOrderOf, chartOfBook, longCodeOf, withAccountsInKeyOrder } from "../lib/account-codes.js";
import { bookProfile, chartOfAccounts, queryLines, trialBalance } from "../lib/book-queries.js";
import { canonicalBookToml, canonicalLinesJsonl, lineOrderOf, orderedBookTopLevel } from "../lib/diya-gl-canonical.js";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { budgetAgainstActual, dayBook, spendByCategory } from "../lib/ledger-reports.js";
import { inNumbers, numberOf } from "./helpers/number-form.js";

const EXAMPLES = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "examples");
const load = (path) => loadDiyaGlData(resolve(EXAMPLES, path));

const BOOKS = [
  ["ltd", "ltd", "precision-code-ltd/full"],
  ["se", "se", "precision-code-ltd/advanced"],
  ["bst", "bst", "precision-code-ltd/bst"],
  ["bst", "taxi", "sp-sixty-driving/bst"],
  ["taxi", "taxi", "kestrel-executive-cars/taxi"],
];

const PRODUCT_OF_CHART = { ltd: "Company", se: "SelfEmployed", bst: "BasicSoleTrader", taxi: "TaxiDriver" };
const bookOn = (chart) => ({ entityInformation: { "diya-gl:product": PRODUCT_OF_CHART[chart] } });

const mapKeys = (table, rename, more = []) =>
  Object.fromEntries([...Object.entries(table), ...more].map(([key, value]) => [rename(key), value]));

// A table in long codes as a file could hold it: the fixed assets, whose numbers start with 0, as they stand, then the rest backwards.
function shuffled(table, rename) {
  const isWholeNumber = ([account]) => !account.startsWith("0");
  const entries = Object.entries(table);
  return mapKeys(Object.fromEntries(entries.filter((entry) => !isWholeNumber(entry))), rename, entries.filter(isWholeNumber).reverse());
}

// The book with each account's long code in place of its number.
function inLongCodes({ book, lines }) {
  const chart = chartOfBook(book);
  const rename = (account) => longCodeOf(chart, account) ?? account;
  const table = (accounts) => shuffled(accounts, rename);
  const { bankAccounts, ...opening } = book.openingBalances ?? {};
  return {
    rename,
    book: {
      ...book,
      accounts: Object.fromEntries(Object.entries(book.accounts).map(([group, accounts]) => [group, table(accounts)])),
      ...(book.openingBalances && { openingBalances: { ...opening, ...(bankAccounts && { bankAccounts: table(bankAccounts) }) } }),
      ...(book["diya-gl:statementBalances"] && { "diya-gl:statementBalances": table(book["diya-gl:statementBalances"]) }),
    },
    lines: lines.map((line) => ({
      ...line,
      ...(line.accountMainID !== undefined && { accountMainID: rename(line.accountMainID) }),
      ...(line["diya-gl:bankAccountID"] !== undefined && { "diya-gl:bankAccountID": rename(line["diya-gl:bankAccountID"]) }),
    })),
  };
}

const BANK_BALANCES = { 1230: 4, 1200: 1, 1220: 3, 1210: 2 };
const HISTORY = (accounts) => [
  {
    seq: 1,
    at: "2025-06-01T09:00:00Z",
    by: "Ada Mason",
    via: "cli",
    op: "changeChart",
    book: [
      { path: "/accounts/purchases", before: accounts.purchases },
      { path: "/accounts", after: accounts },
    ],
  },
];

describe("the order of a chart's accounts", () => {
  it.each(Object.keys(ACCOUNT_CODES))("is that of the ids on the %s chart, and the same for its long codes", (chart) => {
    const entries = ACCOUNT_CODES[chart];
    const ids = entries.map(({ account }) => account);
    const inOrder = [...ids].sort();
    const byAccount = accountOrderOf(bookOn(chart));
    expect(chartOfBook(bookOn(chart))).toBe(chart);
    expect([...ids].reverse().sort(byAccount)).toEqual(inOrder);
    expect(
      entries
        .map(({ longCode }) => longCode)
        .sort()
        .sort(byAccount),
    ).toEqual(inOrder.map((account) => longCodeOf(chart, account)));
  });

  it("puts a number of the book's own between the chart's numbers, and any other id after the chart's", () => {
    const byAccount = accountOrderOf(bookOn("ltd"));
    expect(["zebra", "5950", "stock-movement", "own-account", "7000", "5900", "4999", "1100"].sort(byAccount)).toEqual([
      "1100",
      "4999",
      "5900",
      "5950",
      "7000",
      "stock-movement",
      "own-account",
      "zebra",
    ]);
    expect(["fixed-asset-purchases", "5950", "own-account", "bank-charges", "insurance", "4999"].sort(byAccount)).toEqual([
      "4999",
      "insurance",
      "fixed-asset-purchases",
      "5950",
      "bank-charges",
      "own-account",
    ]);
  });

  it("is that of the numbers for a book that names no product", () => {
    expect(["5000", "0010", "1200"].sort(accountOrderOf())).toEqual(["0010", "1200", "5000"]);
  });
});

describe("a table keyed by account", () => {
  const assets = { "0040": "e", "0010": "b", "1300": "d", "1100": "c", "1250": "own" };
  const book = {
    ...bookOn("ltd"),
    accounts: { assets },
    stock: { openingValue: 1, closingValue: 2 },
    openingBalances: { stock: 5, bankAccounts: BANK_BALANCES, dividends: 6 },
  };
  const rename = (account) => longCodeOf("ltd", account) ?? account;
  const long = {
    ...book,
    accounts: { assets: shuffled(assets, rename) },
    openingBalances: { ...book.openingBalances, bankAccounts: shuffled(BANK_BALANCES, rename) },
  };

  it("gives its entries in the order that JavaScript gives the numbers, a number of the book's own among them", () => {
    expect(accountEntriesOf(book, assets)).toEqual(Object.entries(assets));
    expect(accountEntriesOf(long, long.accounts.assets)).toEqual(
      Object.entries(assets).map(([account, value]) => [rename(account), value]),
    );
    expect(accountEntriesOf(long, undefined)).toEqual([]);
  });

  it("is built in that order in the book, and the rest of the book is left alone", () => {
    const ordered = withAccountsInKeyOrder(long);
    expect(Object.keys(long.openingBalances.bankAccounts)).not.toEqual(Object.keys(BANK_BALANCES).map(rename));
    expect(Object.keys(ordered.openingBalances.bankAccounts)).toEqual(Object.keys(BANK_BALANCES).map(rename));
    expect(Object.keys(ordered.openingBalances)).toEqual(["stock", "bankAccounts", "dividends"]);
    expect(ordered).toEqual(long);
    expect(JSON.stringify(withAccountsInKeyOrder(book))).toBe(JSON.stringify(book));
  });
});

describe.each(BOOKS)("a %s book on the %s chart, %s, in long codes", (product, chart, path) => {
  const source = load(path);
  const loaded = inNumbers(source.book, source.lines);
  const onChart = Object.entries(BANK_BALANCES).filter(([account]) => longCodeOf(chart, account));
  const bankAccounts = onChart.length > 0 ? Object.fromEntries(onChart) : BANK_BALANCES;
  const numbered = {
    book: { ...loaded.book, openingBalances: { ...loaded.book.openingBalances, bankAccounts } },
    lines: loaded.lines,
  };
  const long = inLongCodes(numbered);
  const named = (ids) => ids.map(long.rename);
  // Every line at one amount, so that the account alone decides the order.
  const level = (lines) => lines.map((line) => ({ ...line, amount: 10, documentType: "invoice" }));
  const headersOf = (toml) => [...toml.matchAll(/^\[accounts\.\w+\."([^"]+)"\]$/gm)].map(([, account]) => account);
  const bankKeysOf = (toml) =>
    [
      ...toml
        .split("[openingBalances.bankAccounts]\n")[1]
        .split("\n\n")[0]
        .matchAll(/^"([^"]+)"/gm),
    ].map(([, key]) => key);

  it("is on the chart it is named for, and has other ids", () => {
    expect(chartOfBook(numbered.book)).toBe(chart);
    expect(chartOfBook(long.book)).toBe(chart);
    expect(long.lines.map((line) => line.accountMainID)).not.toEqual(numbered.lines.map((line) => line.accountMainID));
  });

  it("is written with its accounts and its lines in the same order", () => {
    const text = canonicalBookToml(numbered.book);
    expect(headersOf(text).length).toBeGreaterThan(5);
    expect(headersOf(canonicalBookToml(long.book))).toEqual(named(headersOf(text)));
    expect(bankKeysOf(canonicalBookToml(long.book))).toEqual(named(bankKeysOf(text)));

    const sameDay = (lines) => [...lines].reverse().map((line) => ({ ...line, postingDate: "2025-06-01" }));
    const entries = (lines, book) => [...sameDay(lines)].sort(lineOrderOf(book)).map((line) => line.entryNumber);
    expect(entries(long.lines, long.book)).toEqual(entries(numbered.lines, numbered.book));
    const written = (lines, book) =>
      canonicalLinesJsonl(sameDay(lines), book)
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line).entryNumber);
    expect(written(long.lines, long.book)).toEqual(written(numbered.lines, numbered.book));
  });

  it("holds its history with the accounts of a changed table in the same order", () => {
    const accountsIn = ({ book }) =>
      [...canonicalBookToml({ ...book, "diya-gl:history": HISTORY(book.accounts) }).matchAll(/([\w-]+) = \{ accountMainDescription/g)].map(
        ([, account]) => account,
      );
    expect(accountsIn(numbered).length).toBeGreaterThan(5);
    expect(accountsIn(long)).toEqual(named(accountsIn(numbered)));
  });

  it("is saved as JSON with each table of accounts in the same order", () => {
    const keys = ({ book }) => {
      const { accounts, openingBalances } = orderedBookTopLevel(book);
      return [...Object.values(accounts).map((table) => Object.keys(table)), Object.keys(openingBalances.bankAccounts)];
    };
    expect(keys(long)).toEqual(keys(numbered).map(named));
  });

  it("answers its chart, its profile and its spend in the same order", () => {
    const report = { values: [] };
    const idsOf = ({ book, lines }) => chartOfAccounts(book, lines, report, product).map(({ group, id }) => [group, id]);
    expect(idsOf(long)).toEqual(idsOf(numbered).map(([group, id]) => [group, long.rename(id)]));
    const banks = ({ book, lines }) => {
      const profile = bookProfile(book, lines, product);
      return [...profile.bankAccounts.map(({ id }) => id), ...Object.keys(profile.openingBalances.bankAccounts)];
    };
    expect(banks(long)).toEqual(named(banks(numbered)));

    const groups = ({ book, lines }) => queryLines(book, level(lines), { groupBy: "accountMainID" }).groups.map(({ key }) => key);
    expect(groups(long)).toEqual(named(groups(numbered)));
    const spend = ({ book, lines }) => {
      const oneEach = [...new Map(level(lines).map((line) => [line.accountMainID, line])).values()];
      return spendByCategory(book, oneEach).rows.map(({ accountMainID }) => accountMainID);
    };
    expect(spend(long)).toEqual(named(spend(numbered)));
    const cash = ({ book, lines }) => dayBook(book, lines, "bank").accounts.map(({ bankAccountID }) => bankAccountID);
    expect(cash(long)).toEqual(named(cash(numbered)));
  });
});

describe("a Company book with accounts of its own beside the chart's", () => {
  const { book: company, lines: companyLines } = load("precision-code-ltd/full");
  const own = (accountMainDescription) => ({ accountMainDescription });
  const book = {
    ...company,
    accounts: {
      ...company.accounts,
      purchases: { ...company.accounts.purchases, 5950: own("Royalties"), 5150: own("Training") },
      bank: { ...company.accounts.bank, 1205: own("Reserve account") },
    },
    budget: ["fixed-asset-purchases", "insurance", "rent-and-rates", "sales-product-b", "sales-product-a"].map((accountMainID) => ({
      accountMainID,
      month: "2025-04",
      amount: 10,
    })),
  };
  const purchase = companyLines.find((line) => line.sourceJournalID === "purchases" && !line["diya-gl:vatPeriodEnd"]);
  const receipt = companyLines.find((line) => line.sourceJournalID === "bank" && line["diya-gl:bankAccountID"] === "savings-account");
  const lines = [
    ...["5950", "fixed-asset-purchases", "5150", "directors-wages", "rent-and-rates", "stock-and-materials"].map(
      (accountMainID, index) => ({
        ...purchase,
        entryNumber: `OWN-${index}`,
        accountMainID,
        amount: 120,
      }),
    ),
    receipt,
    { ...receipt, "entryNumber": "OWN-BANK", "accountMainID": "1205", "diya-gl:bankAccountID": "1205" },
  ];

  it("lists each one among the chart's by its number", () => {
    const text = canonicalBookToml(book);
    const places = ["casual-wages", "5150", "rent-and-rates", "fixed-asset-purchases", "5950"].map((account) =>
      text.indexOf(`[accounts.purchases."${account}"]`),
    );
    expect(places.every((place) => place > 0)).toBe(true);
    expect(places).toEqual([...places].sort((a, b) => a - b));
    expect(spendByCategory(book, lines).rows.map(({ accountMainID }) => accountMainID)).toEqual([
      "stock-and-materials",
      "directors-wages",
      "5150",
      "rent-and-rates",
      "fixed-asset-purchases",
      "5950",
    ]);
    expect(queryLines(book, lines, { groupBy: "accountMainID", journal: "purchases" }).groups.map(({ key }) => key)).toEqual([
      "stock-and-materials",
      "directors-wages",
      "5150",
      "rent-and-rates",
      "fixed-asset-purchases",
      "5950",
    ]);
    expect(dayBook(book, lines, "bank").accounts.map(({ bankAccountID }) => bankAccountID)).toEqual(["1205", "savings-account"]);
    expect(bookProfile(book, lines, "ltd").bankAccounts.map(({ id }) => id)).toEqual([
      "current-account",
      "1205",
      "savings-account",
      "cash-account",
      "credit-card-account",
    ]);
  });

  it("answers its trial balance and its budget in the order of the numbers", () => {
    const ids = trialBalance(book, companyLines).accounts.map(({ account }) => numberOf("ltd", account));
    expect(ids.length).toBeGreaterThan(15);
    expect(ids).toEqual([...ids].sort());
    const budget = budgetAgainstActual(book, companyLines);
    expect(budget.accounts.map(({ accountMainID }) => accountMainID)).toEqual([
      "sales-product-a",
      "sales-product-b",
      "rent-and-rates",
      "insurance",
    ]);
    expect(budget.months[0].accounts.map(({ accountMainID }) => accountMainID)).toEqual([
      "sales-product-a",
      "sales-product-b",
      "rent-and-rates",
      "insurance",
    ]);
  });
});
