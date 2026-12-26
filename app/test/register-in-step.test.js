// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// register-in-step.test.js — the register entry of an asset bought in the
// year follows the purchase that names it, through every edit that is
// recorded: a book whose purchase is deleted, or moved to another account,
// has the figures of one that never had the asset, and an undo brings both
// back. An entry left with no purchase is a warning, with a helper that takes
// it off.

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parse as parseTOML } from "smol-toml";
import { describe, expect, it } from "vitest";
import { applyBookHelper, previewBookHelper, runBookChecks } from "../lib/book-checks.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { recordChange, undoLastChange } from "../lib/diya-gl-history.js";
import { diyaGlToScenario } from "../lib/diya-gl-loader.js";
import { buildNewBook } from "../lib/diya-gl-new-book.js";
import { runEdit } from "../lib/mcp/diya-gl-tools.js";
import { withRegisterInStep } from "../lib/register-in-step.js";

const DATA = resolve(dirname(fileURLToPath(import.meta.url)), "..", "data");
const taxOf = (product) => parseTOML(readFileSync(resolve(DATA, product === "ltd" ? "ltd-2025.toml" : "se-2025-2026.toml"), "utf8"));
const WHO = { by: "Sam Ledger", via: "test" };
const run = ({ book, lines }, edit, params) => runEdit(edit, book, lines, params, WHO);
const PRODUCTS = ["ltd", "se", "bst", "taxi"];
const OTHER_ACCOUNT = { ltd: "stock-and-materials", se: "stock-and-materials", bst: "stock-and-materials", taxi: "fuel" };

const HELD = { assetID: "FA-HELD", description: "Press", cost: 4000, accumulatedDepreciation: 1000, taxWrittenDownValue: 2500 };
const CAR = { assetID: "FA-001", car: true, description: "Estate car", cost: 10000, acquiredDate: "2025-06-01" };

function bookOf(product, { vatRegistered, car = {}, purchase = {} } = {}) {
  const form = { product, businessName: "Alder Trading", yearEnd: "2026-03-31", ...(vatRegistered && { vatRegistered }) };
  const book = buildNewBook(form, taxOf(product));
  const classed = product === "ltd" || product === "se";
  book.fixedAssets = [
    { ...HELD, ...(classed && { class: "plantMachinery" }) },
    { ...CAR, ...(classed && { class: "motorVehicles" }), ...car },
  ];
  const common = { documentType: "invoice", taxCode: "NA", taxRate: 0 };
  const sales = product === "taxi" ? "fares" : "sales-product-a";
  const bought = { sourceJournalID: "purchases", accountMainID: "fixed-asset-purchases", detailComment: "Estate car", ...common };
  const lines = [
    { ...common, entryNumber: "E-1", sourceJournalID: "sales", postingDate: "2025-05-01", accountMainID: sales, amount: 100000 },
    { ...bought, "entryNumber": "E-2", "postingDate": "2025-06-01", "amount": 10000, "diya-gl:assetID": "FA-001", ...purchase },
  ];
  Object.assign(lines[0], { detailComment: "Work", documentReference: "R-1" });
  lines[1].documentReference = "R-2";
  return { book, lines };
}

const figuresOf = (product, { book, lines }) =>
  calculateFromDiyaGl(book, lines, product, taxOf(product), diyaGlToScenario(book, lines, product));
const entryOf = ({ book }, assetID = "FA-001") => book.fixedAssets.find((asset) => asset.assetID === assetID);
const lineOf = ({ lines }, entryNumber = "E-2") => lines.find((line) => line.entryNumber === entryNumber);
const withoutHistory = ({ book, lines }) => {
  const { "diya-gl:history": _history, ...rest } = book;
  return { book: rest, lines };
};

describe.each(PRODUCTS)("a car bought in a %s book", (product) => {
  const start = bookOf(product);
  const neverBought = { book: { ...start.book, fixedAssets: [start.book.fixedAssets[0]] }, lines: [start.lines[0]] };

  it("goes from the register with its purchase, and the figures are those of a book that never had it", () => {
    const deleted = run(start, "removeLine", { entryNumber: "E-2", reason: "Entered twice" });
    expect(deleted.lines.map((line) => line.entryNumber)).toEqual(["E-1"]);
    expect(deleted.book.fixedAssets).toEqual(neverBought.book.fixedAssets);
    expect(figuresOf(product, deleted)).toEqual(figuresOf(product, neverBought));
  });

  it("goes when its purchase moves to another account, and the line stops naming it", () => {
    const moved = run(start, "changeLineAccount", { entryNumber: "E-2", newAccountMainID: OTHER_ACCOUNT[product] });
    expect(entryOf(moved)).toBeUndefined();
    expect(lineOf(moved)).not.toHaveProperty("diya-gl:assetID");
  });

  it("takes the amount and the day of its purchase", () => {
    const dearer = run(start, "changeLineAmount", { entryNumber: "E-2", newAmount: 12345.67 });
    expect(entryOf(dearer)).toEqual({ ...entryOf(start), cost: 12345.67 });
    const later = run(dearer, "changeLinePostingDate", { entryNumber: "E-2", newPostingDate: "2025-09-09" });
    expect(entryOf(later)).toEqual({ ...entryOf(start), cost: 12345.67, acquiredDate: "2025-09-09" });
  });

  it.each([
    ["deleted", "removeLine", { entryNumber: "E-2", reason: "Twice" }],
    ["moved", "changeLineAccount", { entryNumber: "E-2", newAccountMainID: OTHER_ACCOUNT[product] }],
    ["dearer", "changeLineAmount", { entryNumber: "E-2", newAmount: 12000 }],
    ["later", "changeLinePostingDate", { entryNumber: "E-2", newPostingDate: "2025-09-09" }],
  ])("is back with its purchase when the change that made it %s is undone", (_what, edit, params) => {
    const changed = run(start, edit, params);
    const undone = withoutHistory(undoLastChange(changed.book, changed.lines, WHO));
    expect(undone.book).toEqual(start.book);
    expect(undone.lines.map(({ enteredBy: _by, enteredDate: _date, ...line }) => line)).toEqual(start.lines);
  });

  it("leaves the asset held when the year began as it was, whatever changes", () => {
    for (const [edit, params] of [
      ["removeLine", { entryNumber: "E-2", reason: "Twice" }],
      ["changeLineAmount", { entryNumber: "E-2", newAmount: 1 }],
      ["changeLineAmount", { entryNumber: "E-1", newAmount: 1 }],
    ]) {
      expect(entryOf(run(start, edit, params), "FA-HELD")).toBe(start.book.fixedAssets[0]);
    }
  });
});

describe("the cost of an entry", () => {
  const vat = (car) =>
    bookOf("ltd", {
      vatRegistered: true,
      car: { car: undefined, van: true, ...car },
      purchase: { amount: 12000, taxCode: "S", taxRate: 0.2 },
    });

  it("follows less the VAT that the business takes back, when it is without it", () => {
    expect(entryOf(run(vat(), "changeLineAmount", { entryNumber: "E-2", newAmount: 24000 })).cost).toBe(20000);
  });

  it("follows with the VAT in it, when it has it", () => {
    expect(entryOf(run(vat({ cost: 12000 }), "changeLineAmount", { entryNumber: "E-2", newAmount: 24000 })).cost).toBe(24000);
  });

  it("stays when it is not the purchase's own, and so does the day", () => {
    const own = bookOf("se", { car: { cost: 9500, acquiredDate: "2025-05-28" } });
    const changed = run(run(own, "changeLineAmount", { entryNumber: "E-2", newAmount: 11000 }), "changeLinePostingDate", {
      entryNumber: "E-2",
      newPostingDate: "2025-07-01",
    });
    expect(entryOf(changed)).toEqual(entryOf(own));
  });
});

describe("an entry that several lines name", () => {
  const start = bookOf("se", { purchase: { amount: 7000 } });
  const second = { ...start.lines[1], entryNumber: "E-3", postingDate: "2025-06-20", amount: 3000 };
  const sale = {
    ...start.lines[0],
    "entryNumber": "E-4",
    "accountMainID": "fixed-asset-sales",
    "amount": 5000,
    "diya-gl:assetID": "FA-001",
  };
  start.book.accounts.sales["fixed-asset-sales"] ??= { accountMainDescription: "Assets sold" };
  const state = { book: start.book, lines: [...start.lines, second, sale] };

  it("has what is left of its purchases until the last one goes, and then no line names it", () => {
    const one = run(state, "removeLine", { entryNumber: "E-2", reason: "Twice" });
    expect(entryOf(one)).toMatchObject({ cost: 3000, acquiredDate: "2025-06-20" });
    const none = run(one, "removeLine", { entryNumber: "E-3", reason: "Twice" });
    expect(entryOf(none)).toBeUndefined();
    expect(lineOf(none, "E-4")).not.toHaveProperty("diya-gl:assetID");
  });
});

describe("the rule on its own", () => {
  const before = bookOf("se");

  it("gives back the state itself when nothing follows", () => {
    const after = { book: before.book, lines: [...before.lines] };
    expect(withRegisterInStep(before, after)).toBe(after);
    const gone = withRegisterInStep(before, { book: before.book, lines: [before.lines[0]] });
    expect(withRegisterInStep(before, gone)).toBe(gone);
  });

  it("is in a change that a page records itself, and not in one that puts a book back", () => {
    const after = { book: before.book, lines: [before.lines[0]] };
    expect(entryOf(recordChange({ before, after, op: "remove E-2", ...WHO }))).toBeUndefined();
    expect(entryOf(recordChange({ before, after, op: "restore", ...WHO }))).toEqual(entryOf(before));
  });
});

describe("the warning on an asset dated in the year with no purchase", () => {
  const ID = "book-asset-without-purchase";
  const warningOf = (state) => runBookChecks({ ...state, taxData: null }).results.find((one) => one.id === ID);
  const orphan = (product, car) => {
    const { book, lines } = bookOf(product, { car });
    return { book, lines: [lines[0]] };
  };

  it.each(PRODUCTS)("is on in a %s book, and its helper takes the entry off", (product) => {
    const state = orphan(product);
    expect(warningOf(state)).toMatchObject({ result: "warn", actual: 1, offenders: [{ entryNumber: "FA-001", detail: "Estate car" }] });
    expect(previewBookHelper(state, ID).changes).toEqual([
      { entryNumber: "FA-001", what: "asset", was: "Estate car £10000.00", becomes: "" },
    ]);
    const book = applyBookHelper(state, ID);
    expect(book.fixedAssets).toEqual([state.book.fixedAssets[0]]);
    expect(warningOf({ ...state, book }).result).toBe("pass");
  });

  it("is off for a purchase that names the asset or has its date and cost, an asset held or leased, and one with no date", () => {
    const { book, lines } = bookOf("se");
    const { "diya-gl:assetID": _name, ...unnamed } = lines[1];
    expect(warningOf({ book, lines }).result).toBe("pass");
    expect(warningOf({ book, lines: [unnamed] }).result).toBe("pass");
    for (const car of [{ acquiredDate: "2024-06-01" }, { acquiredDate: undefined }, { leaseID: "L-1" }]) {
      expect(warningOf(orphan("ltd", car)).result).toBe("pass");
    }
  });
});
