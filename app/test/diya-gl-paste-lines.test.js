// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-paste-lines.test.js — the clipboard's text as rows of cells, and each cell matched to a
// column of the entries grid by its place or by its heading (paste-lines.js).

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { createContext, runInContext } from "vm";
import { migrateToV5 } from "../lib/diya-gl-v5.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const context = createContext({});
runInContext(readFileSync(resolve(ROOT, "web/diya-gl.co.uk/public/paste-lines.js"), "utf8"), context);
const { rowsOf, isRows, plan } = context.DiyaGlPasteLines;
const SHELL = readFileSync(resolve(ROOT, "web/diya-gl.co.uk/public/shell.js"), "utf8");
// The page's own reading of an account that a person names by its number.
const BOOK = {
  documentInfo: { "diya-gl:formatVersion": "diya-gl/5" },
  entityInformation: { "diya-gl:product": "BasicSoleTrader" },
  accounts: { sales: { "sales-product-a": {}, "sales-product-b": {} } },
};
const accountWords = new Function(
  "SNAPSHOT",
  `${/ {2}function accountWords\(text\) \{\n[\s\S]*?\n {2}\}/.exec(SHELL)[0]}\nreturn accountWords;`,
)({
  book: BOOK,
  context: { engine: { migrateToV5 } },
});
const plain = (value) => JSON.parse(JSON.stringify(value));

const COLUMNS = [
  { id: "date", head: "Date" },
  { id: "account", head: "Account" },
  { id: "documentReference", head: "Reference" },
  { id: "detail", head: "Detail" },
  { id: "amount", head: "Amount", figure: true },
];
const readers = {
  date: (text) => (/^\d{4}-\d\d-\d\d$/.test(text) ? { value: text } : { problem: `“${text}” is not a date.` }),
  figure: (text) => (Number.isFinite(Number(text)) ? { value: Number(text) } : { problem: `“${text}” is not an amount.` }),
  options: (column) =>
    column.id === "account"
      ? [
          { value: "sales-product-a", label: "Sales" },
          { value: "sales-product-b", label: "Repairs" },
        ]
      : null,
  standing: () => "sales-product-a",
  vatWords: (text) => text,
  accountWords,
  finish: (values) => ({ values, entry: values }),
};
const entriesOf = (text) => plain(plan(text, COLUMNS, readers).rows.map((row) => row.entry));

describe("the clipboard's rows", () => {
  it("splits at tabs and at each spreadsheet's line ends, and drops blank rows", () => {
    expect(plain(rowsOf("a\tb\r\nc\td\r\n"))).toEqual([
      ["a", "b"],
      ["c", "d"],
    ]);
    expect(plain(rowsOf("a\tb\n\t\nc\td"))).toEqual([
      ["a", "b"],
      ["c", "d"],
    ]);
  });

  it("keeps a quoted cell's line end and quotes, and a quote that opens nothing", () => {
    expect(plain(rowsOf('1\t"Acme\nLtd"\t"6"" pipe"\n2\t6" pipe\t3'))).toEqual([
      ["1", "Acme Ltd", '6" pipe'],
      ["2", '6" pipe', "3"],
    ]);
    expect(plain(rowsOf('"loose\tb'))).toEqual([['"loose', "b"]]);
  });

  it("leaves one cell of words to the box it is pasted in", () => {
    expect(isRows("Acme Ltd")).toBe(false);
    expect(isRows("Acme Ltd\r\n")).toBe(false);
    expect(isRows("1\t2")).toBe(true);
    expect(isRows("1\n2")).toBe(true);
    expect(isRows("")).toBe(false);
  });
});

describe("what the rows become", () => {
  it("takes the columns in the grid's order when the first row is a line", () => {
    expect(entriesOf("2025-04-13\tsales-product-b\tINV-1\tAcme\t100")).toEqual([
      { date: "2025-04-13", account: "sales-product-b", documentReference: "INV-1", detail: "Acme", amount: 100 },
    ]);
  });

  it("matches a heading row by name in any order, and says which columns it does not use", () => {
    const planned = plan("Total\tCustomer\tNotes\tInvoice date\n100\tAcme\tpaid late\t2025-04-13", COLUMNS, readers);
    expect(plain(planned.unused)).toEqual(["Notes"]);
    expect(plain(planned.rows[0])).toMatchObject({
      number: 2,
      problems: [],
      entry: { date: "2025-04-13", account: "sales-product-a", documentReference: "", detail: "Acme", amount: 100 },
    });
  });

  it("takes an account by its code, its name, or the number an earlier format gave it", () => {
    const accounts = entriesOf(
      ["sales-product-b", "repairs", "4001", "4001 — Repairs", ""].map((one) => `2025-04-13\t${one}\t\tAcme\t1`).join("\n"),
    );
    expect(accounts.map((entry) => entry.account)).toEqual([
      "sales-product-b",
      "sales-product-b",
      "sales-product-b",
      "sales-product-b",
      "sales-product-a",
    ]);
  });

  it("gives every reason that a row does not read, and reads the rows round it", () => {
    const planned = plan(
      "2025-04-13\tsales-product-a\t\tAcme\t1\nsoon\t9999\t\tBell\tten\n2025-04-14\tsales-product-a\t\tCrane\t\n2025-04-15\tsales-product-a\t\tDunn\t4\textra",
      COLUMNS,
      readers,
    );
    expect(plain(planned.rows.map((row) => row.problems))).toEqual([
      [],
      ["“soon” is not a date.", "“9999” is not a choice of account here.", "“ten” is not an amount."],
      ["There is no amount."],
      ["“extra” is past the last column."],
    ]);
    expect(planned.rows.map((row) => row.entry !== null)).toEqual([true, false, false, false]);
  });

  it("finds no line under a heading row alone", () => {
    expect(plain(plan("Date\tDetail\tAmount", COLUMNS, readers).rows)).toEqual([]);
  });
});
