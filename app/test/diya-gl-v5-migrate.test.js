// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-v5-migrate.test.js — a book that names its accounts by number
// becomes diya-gl/5: every account goes to its long code in the lines, the
// book and the history, with the same figures; and the last change can still
// be undone.

import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { dirname, resolve } from "path";
import { fileURLToPath } from "url";

import { ACCOUNT_CODES, chartOfBook } from "../lib/account-codes.js";
import { canonicalBookToml, canonicalLinesJsonl } from "../lib/diya-gl-canonical.js";
import { HISTORY_FIELD, lastChange, recordChange, undoLastChange } from "../lib/diya-gl-history.js";
import { parseDiyaGlData, readDiyaGlFiles } from "../lib/diya-gl-loader.js";
import { buildNewBook } from "../lib/diya-gl-new-book.js";
import { validateBook, validateLines } from "../lib/diya-gl-schema.js";
import { migrateToV5, withAccountsRenamed } from "../lib/diya-gl-v5.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const NUMBER_FORM = resolve(ROOT, "app", "test", "fixtures", "number-form");
const who = { by: "Sam Ledger", via: "test", at: "2026-05-01T09:30:00Z" };

// Each fixture's chart, and the codes of its accounts: the one its rule and
// its budget name, the one its last change moved a line to, the one renamed,
// the one of the line removed, and its bank account.
const FIXTURES = [
  ["company", "ltd", "light-and-heat", "rent-and-rates", "telephone-postage-and-stationery", "sales-product-b", "current-account"],
  ["self-employed", "se", "premises-costs", "other-expenses", "general-admin", "sales-product-b", "current-account"],
  ["basic-sole-trader", "bst", "premises-costs", "bad-debts-expense", "general-admin", "sales-product-a", "bank"],
  ["basic-sole-trader-taxi-chart", "taxi", "fuel", "road-tax-and-insurance", "general-admin", "fares", "bank"],
  ["taxi-driver", "taxi", "fuel", "road-tax-and-insurance", "general-admin", "other-business-income", "bank"],
];
const load = (name) =>
  readDiyaGlFiles(
    readFileSync(resolve(NUMBER_FORM, name, "book.toml"), "utf8"),
    readFileSync(resolve(NUMBER_FORM, name, "lines.jsonl"), "utf8"),
  );

const textOf = ({ book, lines }) => ({ book: canonicalBookToml(book), lines: canonicalLinesJsonl(lines, book) });
const eventOf = (book, op) => book[HISTORY_FIELD].findLast((event) => event.op === op);

// An account number is a quoted string of four digits, or a segment of a history path.
const ACCOUNT_NUMBERS = /"\d{4}"|\/\d{4}(?=["/])/g;
const numbersIn = (state) => JSON.stringify([state.book, state.lines]).match(ACCOUNT_NUMBERS) ?? [];

// The book as diya-gl/4 named its accounts, by number.
function inNumbers({ book, lines }) {
  const numbers = new Map(ACCOUNT_CODES[chartOfBook(book)].map(({ longCode, account }) => [longCode, account]));
  const named = withAccountsRenamed(book, lines, (id) => numbers.get(id) ?? id);
  const documentInfo = { ...named.book.documentInfo, "diya-gl:formatVersion": "diya-gl/4" };
  return { book: { ...named.book, documentInfo }, lines: named.lines };
}
const newBookInNumbers = () =>
  inNumbers({ book: buildNewBook({ product: "se", businessName: "Lark Lane", yearEnd: "2026-04-05" }), lines: [] }).book;

describe.each(FIXTURES)("the %s book, on the %s chart", (name, chart, cost, movedTo, renamed, removed, bank) => {
  it("names its accounts by number, in every place that holds one", () => {
    const { book, lines } = load(name);
    expect(chartOfBook(book)).toBe(chart);
    expect(book.documentInfo["diya-gl:formatVersion"]).toBe("diya-gl/4");
    expect(validateBook(book)).toEqual({ valid: true, errors: [] });
    expect(validateLines(lines, book).errors).toEqual([]);
    for (const field of ["budget", "diya-gl:matchRules", "diya-gl:importLog", "diya-gl:bankReconciliations", HISTORY_FIELD]) {
      expect(book[field]?.length, field).toBeGreaterThan(0);
    }
    expect(numbersIn({ book, lines }).length).toBeGreaterThan(0);
  });

  it("holds long codes alone as diya-gl/5, and passes the v5 schemas", () => {
    const v5 = migrateToV5(load(name).book, load(name).lines);
    expect(v5.book.documentInfo["diya-gl:formatVersion"]).toBe("diya-gl/5");
    expect(numbersIn(v5)).toEqual([]);
    expect(validateBook(v5.book)).toEqual({ valid: true, errors: [] });
    expect(validateLines(v5.lines, v5.book).errors).toEqual([]);

    expect(v5.book.budget[0].accountMainID).toBe(cost);
    expect(v5.book["diya-gl:matchRules"][0].accountMainID).toBe(cost);
    expect(v5.book["diya-gl:bankReconciliations"][0].account).toBe(bank);
    expect(Object.keys(v5.book["diya-gl:statementBalances"])).toEqual([bank]);
    expect(v5.lines.find((line) => line.entryNumber === "TXN-0003").accountMainID).toBe(movedTo);
  });

  it("holds long codes in the history: the lines, the paths and the values", () => {
    const { book } = migrateToV5(load(name).book, load(name).lines);
    expect(eventOf(book, "changeLineAccount").lines[0]).toMatchObject({
      before: { accountMainID: cost },
      after: { accountMainID: movedTo },
    });
    expect(eventOf(book, "setBudget").book[0].before[0].accountMainID).toBe(cost);
    expect(eventOf(book, "setMatchRule").book[0].after[0].accountMainID).toBe(cost);
    expect(eventOf(book, "renameAccount").book[0].path).toBe(`/accounts/purchases/${renamed}/accountMainDescription`);
    expect(Object.keys(eventOf(book, "setStatementBalance").book[0].after)).toEqual([bank]);
    expect(eventOf(book, "signOffBankReconciliation").book[0].after[0].account).toBe(bank);
    expect(eventOf(book, "removeLine").lines[0].before.accountMainID).toBe(removed);
  });

  it("is the first book under other names, its history included, and leaves the first book as it was", () => {
    const first = load(name);
    const v5 = migrateToV5(first.book, first.lines);
    expect(first).toEqual(load(name));
    expect(inNumbers(v5)).toEqual(first);
  });

  it("is saved and opened again with its last change undone", () => {
    const { book, lines } = migrateToV5(load(name).book, load(name).lines);
    const undone = undoLastChange(book, lines, who);
    const saved = textOf(undone);
    expect(numbersIn(undone)).toEqual([]);
    expect(textOf(parseDiyaGlData(saved.book, saved.lines))).toEqual(saved);
  });

  it("undoes each change as the first book does, back to the same refusal", () => {
    let first = load(name);
    let v5 = migrateToV5(first.book, first.lines);
    let undone = 0;
    for (;;) {
      const event = lastChange(first.book);
      const attempt = (state) => {
        try {
          return { state: undoLastChange(state.book, state.lines, who) };
        } catch (error) {
          return { refusal: error.message };
        }
      };
      const [ofFirst, ofV5] = [attempt(first), attempt(v5)];
      expect(ofV5.refusal, event?.op).toBe(ofFirst.refusal);
      if (ofFirst.refusal) break;
      undone += 1;
      ({ state: first } = ofFirst);
      ({ state: v5 } = ofV5);
      expect(v5, event.op).toEqual(migrateToV5(first.book, first.lines));
    }
    expect(undone).toBe(first.book[HISTORY_FIELD].filter((event) => event.undoes !== undefined).length);
    expect(first.book[HISTORY_FIELD].filter((event) => event.undoes === undefined).length).toBe(undone);
  });
});

describe("the bank accounts", () => {
  it.each(["company", "self-employed"])(
    "of the %s book are codes in the lines, the opening balances, the import log and the history",
    (name) => {
      const { book, lines } = migrateToV5(load(name).book, load(name).lines);
      expect(book.openingBalances.bankAccounts).toEqual({ "current-account": 500, "cash-account": 25 });
      expect(book["diya-gl:importLog"][0].bankAccountID).toBe("current-account");
      expect(lines.find((line) => line.entryNumber === "TXN-0006")).toMatchObject({
        "accountMainID": "current-account",
        "diya-gl:bankAccountID": "current-account",
      });
      expect(eventOf(book, "changeOpeningBalance").book[0].path).toBe("/openingBalances/bankAccounts/cash-account");
      expect(eventOf(book, "changeLineBankAccount").lines[0]).toMatchObject({
        before: { "diya-gl:bankAccountID": "current-account" },
        after: { "diya-gl:bankAccountID": "cash-account" },
      });
    },
  );
});

describe("an account outside the chart", () => {
  const line = (entryNumber, accountMainID) => ({
    entryNumber,
    sourceJournalID: "purchases",
    postingDate: "2025-06-01",
    accountMainID,
    amount: 10,
    detailComment: "Somebody",
  });

  it("stays as it is in the lines, the book and the history, and its check still names it", () => {
    const start = newBookInNumbers();
    const lines = [line("T-1", "5201"), line("T-2", "9999"), line("T-3", "7777")];
    const accounts = { ...start.accounts, purchases: { ...start.accounts.purchases, 7777: { accountMainDescription: "Odd" } } };
    const first = recordChange({
      before: { book: start, lines: [lines[1]] },
      after: { book: { ...start, accounts }, lines },
      op: "import",
      ...who,
    });
    const v5 = migrateToV5(first.book, first.lines);
    expect(v5.lines.map(({ accountMainID }) => accountMainID)).toEqual(["premises-costs", "9999", "7777"]);
    expect(v5.book.accounts.purchases["7777"].accountMainDescription).toBe("Odd");
    expect(v5.book[HISTORY_FIELD][0].book[0].path).toBe("/accounts/purchases/7777");
    const errors = validateLines(first.lines, first.book).errors;
    expect(errors).toEqual([expect.stringMatching(/"9999" is not declared/)]);
    expect(validateLines(v5.lines, v5.book).errors).toEqual(errors);
    expect(inNumbers(v5)).toEqual(first);
  });

  it("is every account of a book that states no product", () => {
    const { entityInformation, ...book } = newBookInNumbers();
    const { "diya-gl:product": _product, ...entity } = entityInformation;
    const v5 = migrateToV5({ ...book, entityInformation: entity }, [line("T-1", "5201")]);
    expect(Object.keys(v5.book.accounts.sales)).toEqual(Object.keys(book.accounts.sales));
    expect(v5.lines[0].accountMainID).toBe("5201");
  });
});

describe("a book of another format", () => {
  it("in diya-gl/5 already stays as it is, and a number it still holds takes its code", () => {
    const { book, lines } = load("company");
    const v5 = migrateToV5(book, lines);
    expect(migrateToV5(v5.book, v5.lines)).toEqual(v5);
    const mixed = structuredClone(v5);
    mixed.lines[1].accountMainID = "4000";
    mixed.book.budget[0].accountMainID = "5201";
    expect(migrateToV5(mixed.book, mixed.lines)).toEqual(v5);
  });

  it("is refused when it names one account twice", () => {
    const { book, lines } = migrateToV5(load("company").book, load("company").lines);
    const openingBalances = { ...book.openingBalances, bankAccounts: { ...book.openingBalances.bankAccounts, 1200: 3 } };
    expect(() => migrateToV5({ ...book, openingBalances }, lines)).toThrow('"1200" and "current-account" are the same account');
  });

  it("before diya-gl/4 takes the changes of diya-gl/4 first", () => {
    const { book, lines } = load("taxi-driver");
    const older = structuredClone(book);
    delete older.documentInfo["diya-gl:formatVersion"];
    for (const table of Object.values(older.accounts)) for (const account of Object.values(table)) delete account["diya-gl:accountClass"];
    const v5 = migrateToV5(older, lines);
    expect(v5.book.accounts.purchases.fuel["diya-gl:accountClass"]).toBe("expense");
    expect(validateBook(v5.book).errors).toEqual([]);
  });

  it("later than this version reads is refused", () => {
    const { book, lines } = load("company");
    const documentInfo = { ...book.documentInfo, "diya-gl:formatVersion": "diya-gl/12" };
    expect(() => migrateToV5({ ...book, documentInfo }, lines)).toThrow("is in the format diya-gl/12");
  });
});

describe("a Basic Sole Trader book on the taxi chart that declares only numbers both charts have", () => {
  const line = (entryNumber, sourceJournalID, accountMainID, amount, detailComment) => ({
    entryNumber,
    sourceJournalID,
    postingDate: "2025-06-01",
    accountMainID,
    amount,
    documentType: "invoice",
    detailComment,
    taxCode: "NA",
  });
  const bookNaming = (names) => {
    const { book } = load("basic-sole-trader-taxi-chart");
    const { [HISTORY_FIELD]: _history, "budget": _budget, "diya-gl:matchRules": _rules, ...rest } = book;
    const declared = (table) =>
      Object.fromEntries(Object.entries(names[table]).map(([id, name]) => [id, { accountMainDescription: name }]));
    return { ...rest, accounts: { sales: declared("sales"), purchases: declared("purchases") } };
  };
  const accountsOf = ({ book, lines }) => [Object.keys(book.accounts.purchases), lines.map(({ accountMainID }) => accountMainID)];

  it("keeps its fuel and its car hire, told by the names of its accounts", () => {
    const book = bookNaming({ sales: { 4000: "Fares" }, purchases: { 5100: "Fuel", 5200: "Car hire" } });
    const v5 = migrateToV5(book, [line("P-1", "purchases", "5100", 100, "X"), line("P-2", "purchases", "5200", 200, "X")]);
    expect(accountsOf(v5)).toEqual([
      ["fuel", "car-hire"],
      ["fuel", "car-hire"],
    ]);
    expect(chartOfBook(v5.book)).toBe("taxi");
  });

  it("keeps them told by the words of its lines, when its names tell nothing", () => {
    const book = bookNaming({ sales: { 4000: "Money in" }, purchases: { 5100: "Mine", 5200: "Mine too" } });
    const lines = [line("P-1", "purchases", "5100", 100, "Diesel"), line("P-2", "purchases", "5200", 200, "Cab for May")];
    expect(accountsOf(migrateToV5(book, lines))[1]).toEqual(["fuel", "car-hire"]);
  });
});
