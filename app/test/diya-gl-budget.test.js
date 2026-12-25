// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-budget.test.js — the budget a book holds: one row for an account
// in a month, as a budget or a forecast. Precision Code Ltd's book, as
// diya-gl/5.

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { migrateToV5 } from "../lib/diya-gl-v5.js";
import { validateBook } from "../lib/diya-gl-schema.js";
import { setBudget } from "../lib/diya-gl-edits.js";
import { canonicalBookToml } from "../lib/diya-gl-canonical.js";
import { rollForward } from "../lib/diya-gl-roll-forward.js";
import { TOOLS, createSession } from "../lib/mcp/diya-gl-tools.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const example = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd", "full"));
const { book, lines } = migrateToV5(example.book, example.lines);

const ROW = { accountMainID: "sales-product-a", month: "2025-04", amount: 28000 };

describe("the budget a book holds", () => {
  it("holds rows the book validates, as a budget unless a row says forecast", () => {
    const held = setBudget(book, lines, ROW);
    expect(held.budget).toEqual([ROW]);
    expect(validateBook(held).errors).toEqual([]);
    expect(setBudget(held, lines, { ...ROW, kind: "forecast", amount: 30000 }).budget).toEqual([
      ROW,
      { ...ROW, kind: "forecast", amount: 30000 },
    ]);
  });

  it("replaces the row for the same account, month and kind", () => {
    const held = setBudget(setBudget(book, lines, ROW), lines, { ...ROW, amount: 27000 });
    expect(held.budget).toEqual([{ ...ROW, amount: 27000 }]);
  });

  it("removes a row with a null amount, and the field with the last row", () => {
    const held = setBudget(book, lines, ROW);
    expect(setBudget(held, lines, { ...ROW, amount: null }).budget).toBeUndefined();
    expect(() => setBudget(book, lines, { ...ROW, amount: null })).toThrow(/no budget row/);
  });

  it("refuses a month that is not YYYY-MM, an amount that is not a number and a kind outside budget and forecast", () => {
    expect(() => setBudget(book, lines, { ...ROW, month: "2025-13" })).toThrow(/would leave the book invalid/);
    expect(() => setBudget(book, lines, { ...ROW, month: "April" })).toThrow(/would leave the book invalid/);
    expect(() => setBudget(book, lines, { ...ROW, amount: "lots" })).toThrow(/amount/);
    expect(() => setBudget(book, lines, { ...ROW, kind: "plan" })).toThrow(/would leave the book invalid/);
  });

  it("refuses a row declared twice, in the book's own check", () => {
    expect(validateBook({ ...book, budget: [ROW, ROW] }).errors).toEqual([
      "budget: account sales-product-a in 2025-04 is declared more than once as a budget",
    ]);
  });

  it("goes through the TOML a book is saved as", () => {
    const held = setBudget(setBudget(book, lines, ROW), lines, {
      accountMainID: "rent-and-rates",
      month: "2025-04",
      amount: 1000,
      kind: "forecast",
    });
    expect(parseTOML(canonicalBookToml(held)).budget).toEqual(held.budget);
  });

  it("stays with the year it was set for: a rolled book starts without it", () => {
    const rateData = parseTOML(readFileSync(resolve(ROOT, "app", "data", "ltd-2027.toml"), "utf8"));
    const rolled = rollForward(setBudget(book, lines, ROW), lines, rateData).book;
    expect(rolled.budget).toBeUndefined();
  });
});

describe("the edit_lines tool", () => {
  it("sets a budget row in a batch", async () => {
    const result = await TOOLS.edit_lines.handler(createSession(), {
      book,
      lines,
      edits: [{ edit: "setBudget", params: ROW }],
    });
    expect(result.book.budget).toEqual([ROW]);
  });
});
