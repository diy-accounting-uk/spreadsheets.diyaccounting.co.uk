// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// bought-asset.test.js — what a person answers of an asset they bought decides
// what it claims. Each answer is given to the page's own form code for a
// £10,000 purchase in the year to 31 March 2026, and the claim is read off
// the page's calculation and off the saved workbook, which LibreOffice
// recalculates. A purchase with no answer is a warning until it has one.

import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parse as parseTOML } from "smol-toml";
import { afterAll, describe, expect, it } from "vitest";
import { runBookChecks } from "../lib/book-checks.js";
import { changeLineVat } from "../lib/diya-gl-edits.js";
import { vatInSheetOf } from "../lib/diya-gl-engine.js";
import { recordedEdit } from "../lib/diya-gl-history.js";
import { readBookSource, writeBookJson } from "../lib/diya-gl-interchange.js";
import { buildNewBook } from "../lib/diya-gl-new-book.js";
import { validateBook, validateLines } from "../lib/diya-gl-schema.js";
import { savePackageZip } from "../lib/product-workbook.js";
import { PRODUCTS } from "../lib/products.js";
import { hasLibreOffice } from "../lib/spreadsheet-runner.js";
import { pageOf, workbookOf } from "./helpers/recalculated-book.js";
import "../../web/diya-gl.co.uk/public/entry-forms.js";

const { assetAnswer, assetQuestions, withBoughtAsset } = globalThis.DiyaGlEntryForms;
const DATA = resolve(dirname(fileURLToPath(import.meta.url)), "..", "data");
const ratesOf = (product) => parseTOML(readFileSync(join(DATA, product === "ltd" ? "ltd-2025.toml" : "se-2025-2026.toml"), "utf8"));
const WARNING = "book-bought-asset-register";

const ASKS = {
  se: { kinds: ["car", "van", "equipment"], isClassed: true, asksPrivateUse: true, hasSpecialRate: true },
  ltd: { kinds: ["car", "van", "equipment"], isClassed: true, asksPrivateUse: false, hasSpecialRate: true },
  bst: { kinds: ["car", "van", "equipment"], asksPrivateUse: true, hasSpecialRate: false },
  taxi: { kinds: ["car", "purposeBuiltTaxi", "van", "equipment"], asksPrivateUse: true, hasSpecialRate: true },
};

function bookWithPurchase(product, more = {}, vatRegistered) {
  const form = { product, businessName: "Alder Trading", yearEnd: "2026-03-31", ...(vatRegistered && { vatRegistered }) };
  const book = buildNewBook(form, ratesOf(product));
  const common = { documentType: "invoice", taxCode: "NA", taxRate: 0 };
  const sales = product === "taxi" ? "fares" : "sales-product-a";
  const lines = [
    { entryNumber: "E-1", sourceJournalID: "sales", postingDate: "2025-05-01", accountMainID: sales, amount: 60000, ...common },
    { entryNumber: "E-2", sourceJournalID: "purchases", postingDate: "2025-06-01", accountMainID: "fixed-asset-purchases", amount: 10000 },
  ];
  Object.assign(lines[0], { detailComment: "Work", documentReference: "R-1" });
  Object.assign(lines[1], { detailComment: "Bought", documentReference: "R-2", ...common, ...more });
  return { book, lines };
}

const answered = (product, answer, held = bookWithPurchase(product)) =>
  withBoughtAsset(held.book, held.lines, "E-2", ASKS[product], { privateUse: 0, ...answer }, vatInSheetOf(held.book, product));

const SCHEDULE = {
  se: ["Fixedassets.xlsx!Schedule", { equipment: "Q1", main: "R1", special: "AC1" }],
  ltd: ["Fixedassets.xlsx!Schedule", { equipment: "Q1", main: "R1", special: "R1" }],
  bst: ["Fixed Assets", { equipment: "K1", main: "L1" }],
  taxi: ["Fixed Assets", { equipment: "I1", main: "J1", special: "J1" }],
};
const CAR = { kind: "car", emissions: "low" };
const OVER_50 = { kind: "car", emissions: "high" };
const CLAIMS = [
  ["se", "a car", CAR, "main", 1800],
  ["se", "a car over 50g/km", OVER_50, "special", 600],
  ["se", "a car with 20% private use", { ...CAR, privateUse: 0.2 }, "main", 1440],
  ["se", "a van", { kind: "van" }, "equipment", 10000],
  ["se", "other equipment", { kind: "equipment" }, "equipment", 10000],
  ["ltd", "a car", CAR, "main", 1800],
  ["ltd", "a car over 50g/km", OVER_50, "special", 600],
  ["ltd", "a van", { kind: "van" }, "equipment", 10000],
  ["bst", "a car", CAR, "main", 1800],
  ["bst", "a car with 20% private use", { ...CAR, privateUse: 0.2 }, "main", 1440],
  ["bst", "a van", { kind: "van" }, "equipment", 10000],
  ["taxi", "a car", CAR, "main", 1800],
  ["taxi", "a car over 50g/km", OVER_50, "special", 600],
  ["taxi", "a purpose-built taxi", { kind: "purposeBuiltTaxi" }, "equipment", 10000],
];

describe("a £10,000 asset bought in the year", () => {
  const saved = [];
  afterAll(() => {
    for (const dir of saved) rmSync(dir, { recursive: true, force: true });
  });

  it.each(CLAIMS)(
    "in a %s book, %s claims what HMRC allows, on the page and in the saved workbook",
    async (product, _what, answer, block, claim) => {
      const { book, lines } = answered(product, answer);
      expect([...validateBook(book).errors, ...validateLines(lines, book).errors]).toEqual([]);
      const [sheet, cells] = SCHEDULE[product];
      const claimed = (results) =>
        Object.fromEntries([...new Set(Object.values(cells))].map((cell) => [cell, Number(results[sheet][cell]) || 0]));
      const expected = Object.fromEntries([...new Set(Object.values(cells))].map((cell) => [cell, cell === cells[block] ? claim : 0]));

      const page = await pageOf({ book, lines });
      expect(claimed(page.cells)).toEqual(expected);
      if (!hasLibreOffice()) return;
      const dir = mkdtempSync(join(tmpdir(), "bought-asset-"));
      saved.push(dir);
      expect(claimed(await workbookOf(page.inputs, dir))).toEqual(expected);
    },
    600000,
  );
});

describe("the register entry of a bought asset", () => {
  it("has the cost without the VAT that the business takes back, and a number after the last one", () => {
    const held = bookWithPurchase("ltd", { amount: 12000, taxCode: "S", taxRate: 0.2 }, true);
    held.book.fixedAssets = [{ assetID: "FA-007", class: "plantMachinery", cost: 1 }];
    const { book, lines } = answered("ltd", OVER_50, held);
    expect(book.fixedAssets.at(-1)).toEqual({
      assetID: "FA-008",
      class: "motorVehicles",
      car: true,
      capitalAllowancePool: "special",
      description: "Bought",
      cost: 10000,
      acquiredDate: "2025-06-01",
    });
    expect(lines[1]["diya-gl:assetID"]).toBe("FA-008");
    expect(held.lines[1]).not.toHaveProperty("diya-gl:assetID");
  });

  it("makes a privately used asset its own pool", () => {
    const { book } = answered("se", { ...CAR, privateUse: 0.25 });
    expect(book.fixedAssets[0]).toMatchObject({ privateUseProportion: 0.25, singleAssetPool: true });
  });
});

describe("the answers in the boxes", () => {
  const boxes = (values) => ({
    querySelector: (selector) => {
      const name = /data-add-field="(\w+)"/.exec(selector)[1];
      return name in values ? { value: values[name] } : null;
    },
  });

  it.each([
    [{ assetKind: "" }, { field: "assetKind" }],
    [{ assetKind: "car", assetEmissions: "" }, { field: "assetEmissions" }],
    [{ assetKind: "van", assetPrivateUse: "lots" }, { field: "assetPrivateUse" }],
    [{ assetKind: "van", assetPrivateUse: "101" }, { field: "assetPrivateUse" }],
    [
      { assetKind: "car", assetEmissions: "high", assetPrivateUse: "20 %" },
      { kind: "car", emissions: "high", privateUse: 0.2 },
    ],
    [
      { assetKind: "van", assetEmissions: "high", assetPrivateUse: "" },
      { kind: "van", privateUse: 0 },
    ],
  ])("%o are read as %o", (values, expected) => {
    expect(assetAnswer(boxes(values), ASKS.se)).toMatchObject(expected);
  });

  it("offer the kinds of the product, and private use only where the workbook takes it", () => {
    expect(assetQuestions(ASKS.taxi, {}, "x-")).toContain("A purpose-built taxi");
    expect(assetQuestions(ASKS.se, {}, "x-")).not.toContain("A purpose-built taxi");
    expect(assetQuestions(ASKS.ltd, {}, "x-")).not.toContain("Private use");
  });
});

describe("the warning on an asset that the records do not describe", () => {
  const warningOf = (book, lines) => runBookChecks({ book, lines, taxData: null }).results.find((one) => one.id === WARNING);

  it.each(["se", "ltd", "bst"])("warns in a %s book until the question is answered", (product) => {
    const { book, lines } = bookWithPurchase(product);
    const warning = warningOf(book, lines);
    expect(warning).toMatchObject({ result: "warn", actual: 1, helper: { kind: "asset", label: "Say what you bought" } });
    expect(warning.offenders).toEqual([
      { entryNumber: "E-2", postingDate: "2025-06-01", accountMainID: "fixed-asset-purchases", detail: "Bought", amount: 10000 },
    ]);
    const after = answered(product, { kind: "equipment" }, { book, lines });
    expect(warningOf(after.book, after.lines)).toMatchObject({ result: "pass", actual: 0 });
  });

  it("takes an entry with the date and cost of the purchase as its answer, unless the entry is for a car", () => {
    const { book, lines } = bookWithPurchase("bst");
    const alike = { assetID: "FA-1", cost: 10000, acquiredDate: "2025-06-01" };
    expect(warningOf({ ...book, fixedAssets: [alike] }, lines).result).toBe("pass");
    expect(warningOf({ ...book, fixedAssets: [{ ...alike, car: true }] }, lines).result).toBe("warn");
    expect(warningOf({ ...book, fixedAssets: [{ ...alike, cost: 9000 }] }, lines).result).toBe("warn");
  });

  it("does not warn of a purchase that is reversed, nor in a Taxi Driver book, which has a warning of its own", () => {
    const { book, lines } = bookWithPurchase("se");
    const mirror = { ...lines[1], "entryNumber": "E-2-R1", "documentType": "credit-note", "diya-gl:reversesEntry": "E-2" };
    expect(warningOf(book, [...lines, mirror]).result).toBe("pass");
    const taxi = bookWithPurchase("taxi");
    expect(warningOf(taxi.book, taxi.lines)).toBeUndefined();
  });
});

describe("the VAT on a car", () => {
  const ID = "book-car-vat-taken-back";
  const WITH_VAT = { amount: 24000, taxCode: "S", taxRate: 0.2 };
  const warningOf = ({ book, lines }) => runBookChecks({ book, lines, taxData: null }).results.find((one) => one.id === ID);
  const bought = (product, kind, line = WITH_VAT, vatRegistered = true) =>
    answered(product, kind, bookWithPurchase(product, line, vatRegistered));

  it.each(["se", "ltd"])("is a warning in a %s book that takes it back, in words that name the exceptions", (product) => {
    const warning = warningOf(bought(product, CAR));
    expect(warning).toMatchObject({ result: "warn", actual: 1, offenders: [{ entryNumber: "E-2" }] });
    expect(warning.helper).toMatchObject({ kind: "focus", field: "vat-code" });
    for (const words of ["only for the business", "a taxi", "driving instruction", "self-drive hire"]) {
      expect(warning.consequence).toContain(words);
    }
  });

  it("is none for a van, a line that takes no VAT back and a business that is not registered", () => {
    expect(warningOf(bought("ltd", { kind: "van" })).result).toBe("pass");
    expect(warningOf(bought("ltd", CAR, { ...WITH_VAT, taxCode: "E", taxRate: 0 })).result).toBe("pass");
    expect(warningOf(bought("ltd", CAR, WITH_VAT, false)).result).toBe("pass");
  });

  it("is no check of a Taxi Driver or a Basic Sole Trader book, whose sheets take no VAT back", () => {
    for (const product of ["taxi", "bst"]) expect(warningOf(bought(product, CAR, WITH_VAT, false))).toBeUndefined();
  });

  it("gives the car its whole cost when the line changes to a code that takes none back", () => {
    const { book, lines } = bought("ltd", CAR);
    expect(book.fixedAssets[0].cost).toBe(20000);
    const params = { entryNumber: "E-2", taxCode: "E", taxRate: 0, amount: 24000, taxAmount: null };
    const changed = recordedEdit(changeLineVat, book, lines, params, { by: "Sam", via: "test" });
    expect(changed.book.fixedAssets[0].cost).toBe(24000);
    expect(warningOf(changed).result).toBe("pass");
  });
});

describe("an answer in a workbook that is saved and opened", () => {
  const register = ({ book, lines }) => runBookChecks({ book, lines, taxData: null }).results.find((one) => one.id === WARNING);
  const opened = async ({ book, lines }) => {
    const { zip, filename } = await savePackageZip(book, lines);
    return readBookSource(zip, filename, { products: PRODUCTS });
  };

  it.each(
    ["se", "ltd"].flatMap((product) =>
      [false, true].flatMap((vatRegistered) =>
        [
          ["other equipment", { kind: "equipment" }],
          ["a van", { kind: "van" }],
          ["a car", CAR],
        ].map(([what, answer]) => [product, vatRegistered ? "registered for VAT" : "not registered", what, answer, vatRegistered]),
      ),
    ),
  )(
    "is kept in a %s book %s, for %s, and in the DIYA-GL book saved from it",
    async (product, _vat, _what, answer, vatRegistered) => {
      const line = vatRegistered ? { amount: 12000, taxCode: "S", taxRate: 0.2 } : {};
      const read = await opened(answered(product, answer, bookWithPurchase(product, line, vatRegistered)));
      expect(register(read)).toMatchObject({ result: "pass" });
      expect(read.book.fixedAssets).toHaveLength(1);
      expect(read.book.fixedAssets[0].car).toBe(answer.kind === "car" ? true : undefined);
      const again = await readBookSource(Buffer.from(writeBookJson(read.book, read.lines)), "book.json");
      expect(register(again)).toMatchObject({ result: "pass" });
    },
    60000,
  );
});
