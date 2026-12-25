// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// roll-forward-examples.test.js — every example book of the four products,
// rolled into its next year: it opens on what its customers and suppliers
// still owe, its register holds each asset once, and next year's workbook
// holds every asset the register does.

import { describe, it, expect } from "vitest";
import { existsSync, readdirSync, readFileSync, statSync } from "fs";
import { dirname, relative, resolve } from "path";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";
import { loadDiyaGlData, diyaGlToScenario } from "../lib/diya-gl-loader.js";
import { rollForward, rolledYearEnd } from "../lib/diya-gl-roll-forward.js";
import { savePackageZip } from "../lib/product-workbook.js";
import { readBookSource } from "../lib/diya-gl-interchange.js";
import { PRODUCTS, productModule } from "../lib/products.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const EXAMPLES = resolve(ROOT, "examples");
const PRODUCT_OF = { BasicSoleTrader: "bst", SelfEmployed: "se", TaxiDriver: "taxi", Company: "ltd" };

function bookDirs(dir) {
  const names = readdirSync(dir);
  const below = names.map((name) => resolve(dir, name)).filter((path) => statSync(path).isDirectory());
  return (names.includes("book.toml") ? [dir] : []).concat(below.flatMap(bookDirs));
}

const productOf = (book) => PRODUCT_OF[book.entityInformation["diya-gl:product"]];

// The rates of the tax year the rolled book's year end falls in.
function ratesFor(book) {
  const year = Number(rolledYearEnd(book).slice(0, 4));
  const names = productOf(book) === "ltd" ? [`ltd-${year - 1}`] : [`se-${year - 1}-${year}`];
  const file = names.map((name) => resolve(ROOT, "app", "data", `${name}.toml`)).find(existsSync);
  return parseTOML(readFileSync(file, "utf8"));
}

const roll = (book, lines) => rollForward(book, lines, ratesFor(book));
const load = (name) => loadDiyaGlData(resolve(EXAMPLES, name));
const examples = bookDirs(EXAMPLES).map((dir) => {
  const { book, lines } = loadDiyaGlData(dir);
  return { name: relative(EXAMPLES, dir), product: productOf(book), book, lines, rolled: roll(book, lines) };
});
const of = (...products) => examples.filter((example) => products.includes(example.product)).map((example) => [example.name, example]);

const pence = (value) => Math.round((value || 0) * 100);
const total = (entries, timing) =>
  (entries || []).filter((entry) => entry.timing === timing).reduce((sum, entry) => sum + pence(entry.amount), 0);

describe("what the next year's customers and suppliers owe", () => {
  it.each(of("bst"))("%s opens on the debtors and creditors its year closed with", (_name, { book, rolled }) => {
    expect(pence(rolled.book.openingBalances.tradeDebtors)).toBe(total(book.debtors, "closing"));
    expect(pence(rolled.book.openingBalances.tradeCreditors)).toBe(total(book.creditors, "closing"));
    expect(total(rolled.book.debtors, "opening")).toBe(total(book.debtors, "closing"));
    expect(total(rolled.book.creditors, "opening")).toBe(total(book.creditors, "closing"));
  });

  it.each(of("ltd"))("%s opens its trade debtors on the debtors its year closed with", (_name, { book, rolled }) => {
    expect(pence(rolled.book.openingBalances.tradeDebtors)).toBe(total(book.debtors, "closing"));
  });

  it("gives the cheese shop's second year the opening figures its own book states", () => {
    const { rolled } = examples.find((example) => example.name === "cheese-shop/l1");
    const second = load("cheese-shop/l2").book.openingBalances;
    expect(rolled.book.openingBalances).toMatchObject({ tradeDebtors: second.tradeDebtors, tradeCreditors: second.tradeCreditors });
    expect([second.tradeDebtors, second.tradeCreditors]).toEqual([640, 2040]);
  });

  it("without a closing list, carries what the year left unpaid and none of what was owed at its start", () => {
    const { book, lines } = load("cheese-shop/l1");
    const { debtors, creditors, ...unlisted } = book;
    expect(unlisted.openingBalances).toMatchObject({ tradeDebtors: 300, tradeCreditors: 1800 });
    expect(roll(unlisted, lines).book.openingBalances).toMatchObject({ tradeDebtors: 640, tradeCreditors: 2040 });

    const invoice = lines.find((line) => line.sourceJournalID === "sales" && !line.paymentMethod);
    const paid = lines.map((line) => (line === invoice ? { ...line, paymentMethod: "bank-transfer" } : line));
    expect(roll(unlisted, paid).book.openingBalances.tradeDebtors).toBe(0);
  });
});

describe("the register the next year opens with", () => {
  it.each(examples.map((example) => [example.name, example]))("%s holds each asset once", (_name, { rolled }) => {
    const assets = rolled.book.fixedAssets || [];
    const described = assets.map((asset) => [asset.description, asset.cost, asset.acquiredDate].join("|"));
    expect(new Set(described).size).toBe(described.length);
    expect(new Set(assets.map((asset) => asset.assetID)).size).toBe(assets.length);
  });

  it("keeps the register's own entry for a purchase that names no asset, and one each for two alike", () => {
    const { book, lines } = load("precision-code-ltd/bst");
    const ids = (bookOf, linesOf) => roll(bookOf, linesOf).book.fixedAssets.map((asset) => asset.assetID);
    expect(ids(book, lines).sort()).toEqual(["BST-FA-1", "BST-FA-2", "LTD-FA-4"]);

    const laptop = book.fixedAssets.find((asset) => asset.assetID === "BST-FA-1");
    const bought = lines.find((line) => line.entryNumber === "TXN-0107");
    const twins = { ...book, fixedAssets: [...book.fixedAssets, { ...laptop, assetID: "BST-FA-9" }] };
    expect(ids(twins, [...lines, { ...bought, entryNumber: "TXN-0107-B" }]).sort()).toEqual([
      "BST-FA-1",
      "BST-FA-2",
      "BST-FA-9",
      "LTD-FA-4",
    ]);
  });
});

describe("next year's workbook", () => {
  const facts = (assets, product) =>
    (assets || [])
      .filter((asset) => asset.cost > 0)
      .map((asset) => {
        const single = product === "bst" || product === "taxi";
        return [
          asset.description,
          pence(asset.cost),
          single ? pence(asset.taxWrittenDownValue) : pence(asset.accumulatedDepreciation),
        ].join("|");
      })
      .sort();

  // A Basic Sole Trader workbook with no entry in it states no year, so each
  // book is given one sale before it is written.
  function withOneSale(book, rolled, lines) {
    const sale = lines.find(
      (line) => line.sourceJournalID === "sales" && line.documentType !== "credit-note" && !line["diya-gl:vatPeriodEnd"],
    );
    return [
      ...rolled.lines,
      { ...sale, entryNumber: "NEXT-YEAR-1", postingDate: rolled.book.documentInfo.periodCoveredStart.slice(0, 4) + "-06-15" },
    ];
  }

  it.each(examples.map((example) => [example.name, example]))(
    "%s: holds every asset the register does, with its cost and its value brought forward",
    async (_name, { product, book, lines, rolled }) => {
      const { zip, filename } = await savePackageZip(rolled.book, withOneSale(book, rolled, lines));
      const source = await readBookSource(zip, filename, { products: PRODUCTS });
      expect(facts(source.book.fixedAssets, product)).toEqual(facts(rolled.book.fixedAssets, product));
    },
    60_000,
  );

  const writesOf = ({ product, rolled }) =>
    productModule(product).cellWrites(
      diyaGlToScenario(rolled.book, rolled.lines, product),
      Number(rolled.book.documentInfo.periodCoveredStart.slice(0, 4)),
    )["Fixed Assets"];
  const example = (name) => examples.find((candidate) => candidate.name === name);

  it("puts the cheese shop's van in the existing vans, at nothing left to claim", () => {
    expect(writesOf(example("cheese-shop/l1"))).toMatchObject({ C50: "Used delivery van", E50: 7500, I50: 0 });
  });

  it("puts the driver's van in the commercial rows bought before, marked to stay on actual costs", () => {
    expect(writesOf(example("cheese-shop/l8"))).toMatchObject({ B7: "Used small panel van", D7: 11400, H7: 0, R7: "T" });
  });

  it("puts a car in the cars bought before, on the value it was written down to", () => {
    expect(writesOf(example("basic-taxi-driver/taxi"))).toMatchObject({ B18: "Taxi vehicle", D18: 8000, H18: 6560 });
  });

  it.each(of("bst", "taxi"))("%s, the year before: takes no asset bought in the year as one it held", (_name, { product, book, lines }) => {
    expect(diyaGlToScenario(book, lines, product).opening_fixed_assets).toBeUndefined();
  });

  it("refuses more vans than the sheet has rows for, and says so", () => {
    const { product, rolled } = example("cheese-shop/l1");
    const [van] = rolled.book.fixedAssets;
    const fixedAssets = [1, 2, 3, 4, 5, 6].map((n) => ({ ...van, assetID: `VAN-${n}` }));
    expect(() => writesOf({ product, rolled: { ...rolled, book: { ...rolled.book, fixedAssets } } })).toThrow(
      "The Fixed Assets sheet's existing van block holds 5 assets, and the book holds more",
    );
  });
});
