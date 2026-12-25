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
import { parse as parseTOML } from "smol-toml";
import { diyaGlToScenario, loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { NEW_BOOK_CHARTS, buildNewBook } from "../lib/diya-gl-new-book.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { productModule } from "../lib/products.js";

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

// What each kind posts to in a new book: the account's name, and the profit and loss line that a
// cost on it moves. A fixed asset moves no expense line; the sole trader's statement goes on to its
// capital allowances.
const POSTINGS = {
  bst: {
    "Stock and materials": ["stock-and-materials Cost of sales", "Cost of Sales (stock + direct)"],
    "Tools and equipment": ["fixed-asset-purchases Fixed asset purchases", "Capital Allowances"],
    "Travel and fuel": ["motor-expenses Motor expenses", "Motor Expenses"],
    "Phone and internet": ["general-admin General admin", "General Admin"],
    "Premises": ["premises-costs Premises costs", "Premises Costs"],
    "Professional fees": ["legal-and-professional Legal and professional fees", "Legal & Professional"],
    "Something else": ["other-expenses Other expenses", "Other Expenses"],
  },
  taxi: {
    "Tools and equipment": ["fixed-asset-purchases Fixed assets", null],
    "Travel and fuel": ["fuel Fuel", "Fuel"],
    "Phone and internet": ["general-admin General admin", "General Admin"],
    "Premises": ["premises-costs Premises costs", "Premises Costs"],
    "Professional fees": ["legal-and-professional Legal and professional", "Legal & Professional"],
    "Something else": ["other-expenses Other expenses", "Other Expenses"],
  },
  se: {
    "Stock and materials": ["stock-and-materials Purchases after stock adjustment", "Materials / Stock"],
    "Tools and equipment": ["fixed-asset-purchases Fixed asset purchases", null],
    "Travel and fuel": ["motor-expenses Motor Expenses", "Motor Expenses"],
    "Phone and internet": ["general-admin General Administrative Expenses", "General Admin"],
    "Premises": ["premises-costs Premises Rent Rates Power", "Premises Rent Rates Power"],
    "Professional fees": ["legal-and-professional Legal & Professional Fees", "Legal & Professional"],
    "Something else": ["other-expenses Other Expenses", "Other Expenses"],
  },
  ltd: {
    "Stock and materials": ["stock-and-materials Materials / Stock", "Materials / Stock (code s)"],
    "Tools and equipment": ["fixed-asset-purchases Fixed asset purchases", null],
    "Travel and fuel": ["motor-expenses Motor Vehicle", "Motor Vehicle (code v)"],
    "Phone and internet": [
      "telephone-postage-and-stationery General Admin (Telephone, Postage & Stationery)",
      "Telephone, Postage & Stationery (code g)",
    ],
    "Premises": ["rent-and-rates Premises", "Premises (code r)"],
    "Professional fees": ["legal-and-professional Legal & Professional", "Legal & Professional (code l)"],
    "Something else": [
      "telephone-postage-and-stationery General Admin (Telephone, Postage & Stationery)",
      "Telephone, Postage & Stationery (code g)",
    ],
  },
};
const STATEMENTS = {
  bst: ["Profit & Loss Acc", "C"],
  taxi: ["Profit & Loss Acc", "B"],
  se: ["Profit & Loss Account", "B"],
  ltd: ["MnthP&L", "B"],
};

// The first line of the statement's year column that the cost moves, by its label.
function statementLineMoved(product, book, accountMainID, taxData) {
  const [sheet, column] = STATEMENTS[product];
  const statement = (lines) => calculateFromDiyaGl(book, lines, product, taxData, diyaGlToScenario(book, lines, product))[sheet];
  const line = {
    entryNumber: "COST-1",
    sourceJournalID: "purchases",
    postingDate: "2025-05-10",
    accountMainID,
    amount: 120,
    documentType: "invoice",
    detailComment: "A cost",
    taxCode: "NA",
    taxRate: 0,
  };
  const before = statement([]);
  const after = statement([line]);
  // A van or a tool reaches the statement through its depreciation alone, so a line counts when it takes the whole cost.
  const moved = Object.keys(after)
    .filter((cell) => cell.startsWith(column) && Math.abs(Math.abs(after[cell] - before[cell]) - 120) < 0.005)
    .sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
  if (moved.length === 0) return null;
  return productModule(product).CELL_MAP.find((row) => row[0] === sheet && row[1] === moved[0])[2];
}

describe.each(Object.keys(POSTINGS))("what each cost kind posts to in a new %s book", (product) => {
  const rates = product === "ltd" ? "ltd-2025" : "se-2025-2026";
  const taxData = parseTOML(readFileSync(resolve(ROOT, "app", "data", `${rates}.toml`), "utf8"));
  const yearEnd = product === "ltd" ? "2026-03-31" : "2026-04-05";
  const book = buildNewBook({ product, businessName: "Alder Trading", yearEnd }, taxData);

  it("names every kind the product holds", () => {
    expect(Object.keys(POSTINGS[product])).toEqual(COST_KINDS.filter((kind) => costKindAccount(book, kind) !== undefined));
  });

  it.each(Object.entries(POSTINGS[product]))("%s", (costKind, [account, statementLine]) => {
    const accountMainID = costKindAccount(book, costKind);
    expect(`${accountMainID} ${book.accounts.purchases[accountMainID].accountMainDescription}`).toBe(account);
    expect(statementLineMoved(product, book, accountMainID, taxData)).toBe(statementLine);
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
    expect(missing).toEqual(["taxi: Stock and materials"]);
  });

  it("takes the first account of the kind that the book's own chart declares", () => {
    const { book } = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd"));
    expect(costKindAccount(book, "Tools and equipment")).toBe("fixed-asset-purchases");
    expect(costKindAccount(book, "Phone and internet")).toBe("telephone-postage-and-stationery");
    expect(costKindAccount(book, "Travel and fuel")).toBe("motor-expenses");
    expect(costKindAccount(newBook("ltd"), "Travel and fuel")).toBe("motor-expenses");
  });

  it("gives a taxi book's other expenses to Something else alone, and a company's other costs an overhead account", () => {
    const taxi = newBook("taxi");
    expect(costKindAccount(taxi, "Something else")).toBe("other-expenses");
    expect(costKindOfAccount(taxi, "other-expenses")).toBe("Something else");
    const { book: ltd } = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd"));
    expect(costKindAccount(ltd, "Something else")).toBe("telephone-postage-and-stationery");
    expect(ltd.accounts.purchases["telephone-postage-and-stationery"].accountMainDescription).toMatch(/^General admin/);
  });

  it("gives a Basic Sole Trader book on the taxi chart the taxi chart's accounts", () => {
    const { book } = loadDiyaGlData(resolve(ROOT, "examples", "sp-sixty-driving", "bst"));
    const taxi = newBook("taxi");
    for (const costKind of COST_KINDS) expect(costKindAccount(book, costKind)).toBe(costKindAccount(taxi, costKind));
    expect(costKindAccount(book, "Travel and fuel")).toBe("fuel");
    expect(costKindOfAccount(book, "legal-and-professional")).toBe("Professional fees");
  });

  it("reads back from the account to its kind", () => {
    expect(costKindOfAccount(newBook("taxi"), "fuel")).toBe("Travel and fuel");
    expect(costKindOfAccount(newBook("se"), "legal-and-professional")).toBe("Professional fees");
    expect(costKindOfAccount(newBook("bst"), "sales-product-a")).toBeUndefined();
  });

  it("refuses a word outside the list, naming the list", () => {
    expect(() => costKindAccount(newBook("bst"), "Fuel")).toThrow(/"Fuel" is not a cost kind\. The cost kinds are: Stock and materials/);
  });
});
