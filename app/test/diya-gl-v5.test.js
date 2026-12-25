// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-v5.test.js — a book in the diya-gl/5 format, which names each
// account by its long code: every example book rewritten in account numbers
// reads back as the same book and gives the same report; the v5 schemas are
// v4's with the account ids widened; and a later format is refused by its
// name.

import { describe, expect, it } from "vitest";
import { execFileSync } from "child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { dirname, join, resolve } from "path";
import { fileURLToPath } from "url";
import JSZip from "jszip";

import { buildFileReportDocument } from "../bin/export.js";
import { ACCOUNT_CODES, chartOfBook } from "../lib/account-codes.js";
import { LaterFormatError, SCHEMA_RESOURCES, resourcePathWithinRoot, schemaVersionOf } from "../lib/app-resources.js";
import { canonicalBookToml, canonicalLinesJsonl } from "../lib/diya-gl-canonical.js";
import { readBookSource, writeBookJson } from "../lib/diya-gl-interchange.js";
import { loadDiyaGlData, parseDiyaGlData } from "../lib/diya-gl-loader.js";
import { buildNewBook } from "../lib/diya-gl-new-book.js";
import { validateBook, validateLines } from "../lib/diya-gl-schema.js";
import { migrateToV5, withAccountsRenamed } from "../lib/diya-gl-v5.js";
import { productModule } from "../lib/products.js";
import { productOf } from "../lib/product-workbook.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SCHEMA_DIR = resolve(ROOT, "web", "spreadsheets.diyaccounting.co.uk", "public", "schema");

// The book and its lines as a diya-gl/4 writer named them, each account by its number.
function inNumbers(book, lines) {
  const numbers = new Map(ACCOUNT_CODES[chartOfBook(book)].map(({ longCode, account }) => [longCode, account]));
  const { book: named, lines: namedLines } = withAccountsRenamed(book, lines, (id) => numbers.get(id) ?? id);
  const documentInfo = { ...named.documentInfo, "diya-gl:formatVersion": "diya-gl/4" };
  return { book: { ...named, documentInfo }, lines: namedLines };
}

function exampleDirs() {
  const found = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) walk(join(dir, entry.name));
      else if (entry.name === "book.toml") found.push(dir);
    }
  };
  walk(resolve(ROOT, "examples"));
  return found.map((dir) => dir.slice(ROOT.length + 1)).sort();
}

describe("a copy of a book in account numbers", () => {
  it.each(exampleDirs())("%s conforms to the v4 schemas and reads as the same book", (dir) => {
    const { book, lines } = loadDiyaGlData(resolve(ROOT, dir));
    const v4 = inNumbers(book, lines);
    expect(
      Object.values(v4.book.accounts)
        .flatMap(Object.keys)
        .filter((id) => !/^\d{4}$/.test(id)),
    ).toEqual([]);
    expect(validateBook(v4.book)).toEqual({ valid: true, errors: [] });
    expect(validateLines(v4.lines, v4.book)).toEqual({ valid: true, errors: [] });
    const read = parseDiyaGlData(canonicalBookToml(v4.book), canonicalLinesJsonl(v4.lines, v4.book));
    expect(canonicalBookToml(read.book)).toBe(canonicalBookToml(book));
    expect(canonicalLinesJsonl(read.lines, read.book)).toBe(canonicalLinesJsonl(lines, book));
  });

  it.each([
    ["examples/precision-code-ltd/full", "ltd"],
    ["examples/precision-code-ltd/advanced", "se"],
    ["examples/precision-code-ltd/bst", "bst"],
    ["examples/sp-sixty-driving/bst", "taxi"],
    ["examples/kestrel-executive-cars/taxi", "taxi"],
  ])(
    "%s, on the %s chart, gives the same report",
    async (dir, chart) => {
      const { book, lines } = loadDiyaGlData(resolve(ROOT, dir));
      expect(chartOfBook(book)).toBe(chart);
      const v4 = inNumbers(book, lines);
      const reportOf = (one, its) => buildFileReportDocument(one, its, productOf(one), productModule(productOf(one)));

      const zip = new JSZip();
      zip.file("book.toml", canonicalBookToml(v4.book));
      zip.file("lines.jsonl", canonicalLinesJsonl(v4.lines, v4.book));
      const fromZip = await readBookSource(await zip.generateAsync({ type: "uint8array" }), "book.zip");
      expect(fromZip.book.documentInfo["diya-gl:formatVersion"]).toBe("diya-gl/5");
      expect(reportOf(fromZip.book, fromZip.lines)).toEqual(reportOf(book, lines));
    },
    60000,
  );
});

describe("a book in long codes", () => {
  const newBook = (product) => buildNewBook({ product, businessName: "Lark Lane", yearEnd: "2026-04-05" });

  it("may keep one statement of a book with no bank accounts", () => {
    const book = { ...newBook("bst"), "diya-gl:statementBalances": { bank: [{ date: "2025-05-31", balance: 10 }] } };
    expect(validateBook(book)).toEqual({ valid: true, errors: [] });
    expect(Object.keys(migrateToV5(book, []).book["diya-gl:statementBalances"])).toEqual(["bank"]);
  });

  it("is refused for a code its chart does not have, and for one account named twice", () => {
    const book = newBook("se");
    const withPurchaseAccount = (id) => ({
      ...book,
      accounts: { ...book.accounts, purchases: { ...book.accounts.purchases, [id]: { accountMainDescription: "x" } } },
    });
    expect(validateBook(withPurchaseAccount("fuel")).errors).toEqual([
      'book/accounts/purchases: "fuel" is not an account of the book\'s chart',
    ]);
    expect(validateBook(withPurchaseAccount("5201")).errors).toEqual([
      'book/accounts/purchases: "5201" and "premises-costs" are the same account',
    ]);
    expect(() => migrateToV5(withPurchaseAccount("5201"), [])).toThrow('"5201" and "premises-costs" are the same account');
  });

  it("is refused with one fault when it states no product, and the fault names the field", () => {
    const book = newBook("se");
    const { "diya-gl:product": _product, ...entityInformation } = book.entityInformation;
    expect(validateBook({ ...book, entityInformation }).errors).toEqual([
      "book/entityInformation: diya-gl:product is missing, and it says which chart the book's accounts are on",
    ]);
  });

  it("takes the accounts of both single-file charts when it is a Basic Sole Trader's", () => {
    const book = newBook("bst");
    book.accounts.purchases.fuel = { accountMainDescription: "Fuel" };
    expect(validateBook(book)).toEqual({ valid: true, errors: [] });
  });
});

describe("the v5 schemas", () => {
  const read = (version, kind) =>
    JSON.parse(readFileSync(resolve(SCHEMA_DIR, resourcePathWithinRoot(SCHEMA_RESOURCES[version][kind])), "utf8"));
  const ACCOUNT_ID = "^[a-z0-9]+(-[a-z0-9]+)*$";

  // Every place the two differ, as a path and v5's value there.
  function differences(v4, v5, path = "") {
    if (JSON.stringify(v4) === JSON.stringify(v5)) return [];
    if (typeof v4 !== "object" || typeof v5 !== "object" || v4 === null || v5 === null) return [`${path} = ${v5}`];
    const keys = new Set([...Object.keys(v4), ...Object.keys(v5)]);
    return [...keys].flatMap((key) => {
      const pair = ["^[0-9]{4}$", "^([0-9]{4}|bank)$"].find((old) => key === old && v5[key] === undefined && v5[ACCOUNT_ID]);
      if (pair) return [`${path}/{account}`, ...differences(v4[key], v5[ACCOUNT_ID], `${path}/{account}`)];
      if (key === ACCOUNT_ID && v4[key] === undefined) return [];
      return differences(v4[key], v5[key], `${path}/${key}`);
    });
  }

  // The names of the files, and the descriptions, which name accounts by their ids.
  const isWording = (entry) => /^\/(\$id|title) = |\/description = /.test(entry);

  it("widen the nine account ids of the book, and nothing else but their own names", () => {
    const found = differences(read("v4", "book"), read("v5", "book")).filter((entry) => !isWording(entry));
    expect(found.sort()).toEqual(
      [
        "/properties/accounts/properties/assets/patternProperties/{account}",
        "/properties/accounts/properties/bank/patternProperties/{account}",
        "/properties/accounts/properties/capital/patternProperties/{account}",
        "/properties/accounts/properties/liabilities/patternProperties/{account}",
        "/properties/accounts/properties/purchases/patternProperties/{account}",
        "/properties/accounts/properties/sales/patternProperties/{account}",
        `/properties/diya-gl:importLog/items/properties/bankAccountID/pattern = ${ACCOUNT_ID}`,
        "/properties/diya-gl:statementBalances/patternProperties/{account}",
        "/properties/documentInfo/properties/diya-gl:formatVersion/const = diya-gl/5",
        "/properties/openingBalances/properties/bankAccounts/patternProperties/{account}",
      ].sort(),
    );
    expect(differences(read("v4", "lines"), read("v5", "lines")).filter((entry) => !isWording(entry))).toEqual([]);
  });

  it("name no account by a number", () => {
    const numbers = new Set(ACCOUNT_CODES.ltd.map(({ account }) => account).filter((account) => /^\d{4}$/.test(account)));
    for (const kind of ["book", "lines"]) {
      const words = JSON.stringify(read("v5", kind)).match(/(?<![\w£,.-])\d{4}(?![\d-])/g) ?? [];
      expect(
        words.filter((word) => numbers.has(word)),
        kind,
      ).toEqual([]);
    }
  });
});

describe("a book in a format later than this version reads", () => {
  const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "brickwork-pro", "bst-nonvat"));
  const later = { ...book, documentInfo: { ...book.documentInfo, "diya-gl:formatVersion": "diya-gl/12" } };
  const WORDS =
    "This DIYA-GL book is in the format diya-gl/12. This version of DIYA-GL reads formats up to diya-gl/5. Reload this page, or update diya-gl, and open the book again.";

  it("is refused with the format it states, the latest that is read and what to do", async () => {
    expect(() => schemaVersionOf(later)).toThrow(LaterFormatError);
    expect(() => schemaVersionOf(later)).toThrow(WORDS);
    expect(() => migrateToV5(later, lines)).toThrow(WORDS);
    const json = JSON.parse(writeBookJson(book, lines));
    json.book.documentInfo["diya-gl:formatVersion"] = "diya-gl/12";
    await expect(readBookSource(new TextEncoder().encode(JSON.stringify(json)), "book.json")).rejects.toThrow(WORDS);
  });

  it("gives the command line those words and no stack trace", async () => {
    const dir = mkdtempSync(join(tmpdir(), "diya-gl-later-"));
    try {
      const zip = new JSZip();
      zip.file("book.toml", canonicalBookToml(book).replace("diya-gl/5", "diya-gl/12"));
      zip.file("lines.jsonl", canonicalLinesJsonl(lines, book));
      writeFileSync(join(dir, "book.zip"), await zip.generateAsync({ type: "nodebuffer" }));
      let failure;
      try {
        execFileSync(process.execPath, [resolve(ROOT, "app", "bin", "export.js"), "--file", join(dir, "book.zip")], {
          encoding: "utf8",
          stdio: "pipe",
        });
      } catch (error) {
        failure = error;
      }
      expect(failure.status).toBe(1);
      expect(failure.stderr.trim()).toBe(WORDS);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60000);

  it("reads every older marker, and none, against v2", () => {
    for (const marker of ["diya-gl/1", "diya-gl/2", "diya-gl-books/1", undefined]) {
      expect(schemaVersionOf({ documentInfo: { "diya-gl:formatVersion": marker } })).toBe("v2");
    }
    expect(schemaVersionOf({})).toBe("v2");
  });
});
