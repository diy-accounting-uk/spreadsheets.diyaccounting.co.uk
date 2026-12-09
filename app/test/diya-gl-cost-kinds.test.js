// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-cost-kinds.test.js — the one list of cost kinds: the same seven
// words in the table, a match rule's schema and a receipt line's schema, and
// each kind's account read from the book's own chart.

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { COST_KINDS, COST_KIND_TABLE, costKindAccount, costKindOfAccount } from "../lib/diya-gl-cost-kinds.js";
import { NEW_BOOK_CHARTS } from "../lib/diya-gl-new-book.js";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SCHEMA_DIR = resolve(ROOT, "web", "spreadsheets.diyaccounting.co.uk", "public", "schema");
const schema = (name) => JSON.parse(readFileSync(resolve(SCHEMA_DIR, name), "utf8"));
const PRODUCT_NAMES = { bst: "BasicSoleTrader", taxi: "TaxiDriver", se: "SelfEmployed", ltd: "Company" };
const newBook = (product) => ({
  entityInformation: { "diya-gl:product": PRODUCT_NAMES[product] },
  accounts: NEW_BOOK_CHARTS[product],
});

describe("the cost kinds", () => {
  it("are seven words, in the order the pages list them", () => {
    expect(COST_KINDS).toEqual([
      "Stock and materials",
      "Tools and equipment",
      "Travel and fuel",
      "Phone and internet",
      "Premises",
      "Professional fees",
      "Something else",
    ]);
  });

  it("are the words a match rule and a receipt line accept", () => {
    const rule = schema("diya-gl-book-v4.schema.json").properties["diya-gl:matchRules"].items.properties.costKind;
    const receipt = schema("diya-gl-lines-v4.schema.json").properties["diya-gl:receiptRead"].properties.costKind;
    expect(rule.enum).toEqual(COST_KINDS);
    expect(receipt.enum).toEqual(COST_KINDS);
  });

  it("give every kind an account list for each of the four products", () => {
    for (const row of COST_KIND_TABLE) {
      expect(Object.keys(row.accounts).sort()).toEqual(["bst", "ltd", "se", "taxi"]);
      for (const [product, accounts] of Object.entries(row.accounts)) {
        if (row.costKind === "Stock and materials" && product === "taxi") expect(accounts).toEqual([]);
        else expect(accounts.length).toBeGreaterThan(0);
      }
    }
  });
});

describe("a cost kind's account in a book", () => {
  it("is an account the new book's chart declares under purchases, for every kind a product's short chart holds", () => {
    const missing = [];
    for (const product of ["bst", "taxi", "se", "ltd"]) {
      const book = newBook(product);
      for (const costKind of COST_KINDS) {
        const account = costKindAccount(book, costKind);
        if (account === undefined) missing.push(`${product}: ${costKind}`);
        else expect(book.accounts.purchases[account]).toBeDefined();
      }
    }
    expect(missing).toEqual(["taxi: Stock and materials", "ltd: Phone and internet", "ltd: Something else"]);
  });

  it("takes the first account of the kind that the book's own chart declares", () => {
    const { book } = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd"));
    expect(costKindAccount(book, "Tools and equipment")).toBe("5301");
    expect(costKindAccount(book, "Phone and internet")).toBe("5501");
    expect(costKindAccount(book, "Travel and fuel")).toBe("5601");
    expect(costKindAccount(newBook("ltd"), "Tools and equipment")).toBe("5900");
    expect(costKindAccount(newBook("ltd"), "Travel and fuel")).toBe("5600");
  });

  it("gives a taxi book's other expenses to Something else alone, and a company's other costs an overhead account", () => {
    const taxi = newBook("taxi");
    expect(costKindAccount(taxi, "Something else")).toBe("6200");
    expect(costKindOfAccount(taxi, "6200")).toBe("Something else");
    const { book: ltd } = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd"));
    expect(costKindAccount(ltd, "Something else")).toBe("5501");
    expect(ltd.accounts.purchases["5501"].accountMainDescription).toMatch(/^General admin/);
  });

  it("reads back from the account to its kind", () => {
    expect(costKindOfAccount(newBook("taxi"), "5100")).toBe("Travel and fuel");
    expect(costKindOfAccount(newBook("se"), "5800")).toBe("Professional fees");
    expect(costKindOfAccount(newBook("bst"), "4000")).toBeUndefined();
  });

  it("refuses a word outside the list, naming the list", () => {
    expect(() => costKindAccount(newBook("bst"), "Fuel")).toThrow(/"Fuel" is not a cost kind\. The cost kinds are: Stock and materials/);
  });
});
