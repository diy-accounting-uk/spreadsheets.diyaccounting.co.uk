// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-v5.test.js — a book in the diya-gl/5 format, which names each
// account by its long code: every example book rewritten so reads back as
// the same book and gives the same report; the v5 schemas are v4's with the
// account ids widened; and a later format is refused by its name.

import { describe, expect, it } from "vitest";
import { execFileSync } from "child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { dirname, join, resolve } from "path";
import { fileURLToPath } from "url";
import JSZip from "jszip";

import { buildFileReportDocument } from "../bin/export.js";
import { chartOfBook, longCodeOf } from "../lib/account-codes.js";
import { LaterFormatError, SCHEMA_RESOURCES, resourcePathWithinRoot, schemaVersionOf } from "../lib/app-resources.js";
import { canonicalBookToml, canonicalLinesJsonl } from "../lib/diya-gl-canonical.js";
import { changeLineAmount, removeLine } from "../lib/diya-gl-edits.js";
import { recordedEdit } from "../lib/diya-gl-history.js";
import { readBookSource, writeBookJson } from "../lib/diya-gl-interchange.js";
import { loadDiyaGlData, parseDiyaGlData } from "../lib/diya-gl-loader.js";
import { buildNewBook } from "../lib/diya-gl-new-book.js";
import { validateBook, validateLines } from "../lib/diya-gl-schema.js";
import { migrateToV4 } from "../lib/diya-gl-v4.js";
import { productModule } from "../lib/products.js";
import { productOf } from "../lib/product-workbook.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SCHEMA_DIR = resolve(ROOT, "web", "spreadsheets.diyaccounting.co.uk", "public", "schema");

const mapKeys = (table, rename) => Object.fromEntries(Object.entries(table).map(([key, value]) => [rename(key), value]));

// The book and its lines as a diya-gl/5 writer names them.
function asV5(book, lines) {
  const chart = chartOfBook(book);
  const long = (account) => {
    const code = longCodeOf(chart, account);
    if (!code) throw new Error(`${chart} ${account} has no long code`);
    return code;
  };
  const v5 = structuredClone(book);
  v5.documentInfo["diya-gl:formatVersion"] = "diya-gl/5";
  for (const table of Object.keys(v5.accounts)) v5.accounts[table] = mapKeys(v5.accounts[table], long);
  if (v5.openingBalances?.bankAccounts) v5.openingBalances.bankAccounts = mapKeys(v5.openingBalances.bankAccounts, long);
  for (const field of ["diya-gl:statementBalances"]) if (v5[field]) v5[field] = mapKeys(v5[field], long);
  for (const entry of v5["diya-gl:importLog"] || []) entry.bankAccountID = long(entry.bankAccountID);
  for (const rule of v5["diya-gl:matchRules"] || []) if (rule.accountMainID) rule.accountMainID = long(rule.accountMainID);
  for (const row of v5.budget || []) row.accountMainID = long(row.accountMainID);
  for (const entry of v5["diya-gl:bankReconciliations"] || []) entry.account = long(entry.account);
  const longLine = (line) => ({
    ...line,
    ...(line.accountMainID !== undefined && { accountMainID: long(line.accountMainID) }),
    ...(line["diya-gl:bankAccountID"] !== undefined && { "diya-gl:bankAccountID": long(line["diya-gl:bankAccountID"]) }),
  });
  return { book: v5, lines: lines.map(longLine), long, longLine };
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

describe("a diya-gl/5 copy of a book", () => {
  it.each(exampleDirs())("%s conforms to the v5 schemas and reads as the same book", (dir) => {
    const { book, lines } = loadDiyaGlData(resolve(ROOT, dir));
    const v5 = asV5(book, lines);
    expect(
      Object.values(v5.book.accounts)
        .flatMap(Object.keys)
        .filter((id) => /^\d+$/.test(id)),
    ).toEqual([]);
    expect(validateBook(v5.book)).toEqual(validateBook(book));
    expect(validateLines(v5.lines, v5.book).errors.length).toBe(validateLines(lines, book).errors.length);
    const read = parseDiyaGlData(canonicalBookToml(v5.book), canonicalLinesJsonl(v5.lines, v5.book));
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
      const v5 = asV5(book, lines);
      const reportOf = (one, its) => buildFileReportDocument(one, its, productOf(one), productModule(productOf(one)));
      const expected = reportOf(book, lines);

      const zip = new JSZip();
      zip.file("book.toml", canonicalBookToml(v5.book));
      zip.file("lines.jsonl", canonicalLinesJsonl(v5.lines, v5.book));
      const fromZip = await readBookSource(await zip.generateAsync({ type: "uint8array" }), "book.zip");
      expect(fromZip.book.documentInfo["diya-gl:formatVersion"]).toBe("diya-gl/4");
      expect(reportOf(fromZip.book, fromZip.lines)).toEqual(expected);
    },
    60000,
  );

  it("with property accounts, a budget, a saved rule, a statement balance, an import, a reconciliation and a history reads as the same book", () => {
    const start = buildNewBook({ product: "se", businessName: "Lark Lane", yearEnd: "2026-04-05", property: ["uk", "foreign"] });
    const book = {
      ...start,
      "openingBalances": { bankAccounts: { 1200: 50 } },
      "budget": [{ accountMainID: "5201", month: "2025-05", amount: 100 }],
      "diya-gl:matchRules": [{ ruleID: "r1", contains: "RENT", accountMainID: "6500" }],
      "diya-gl:statementBalances": { 1200: [{ date: "2025-05-31", balance: 10 }] },
      "diya-gl:importLog": [{ importID: "i1", bankAccountID: "1200" }],
      "diya-gl:bankReconciliations": [{ account: "1200" }],
    };
    const line = (entryNumber, sourceJournalID, accountMainID, extra) => ({
      entryNumber,
      sourceJournalID,
      postingDate: "2025-05-05",
      accountMainID,
      amount: 100,
      detailComment: "x",
      ...extra,
    });
    const lines = [
      line("T-1", "sales", "4100"),
      line("T-2", "purchases", "5201"),
      line("T-3", "bank", "1200", { "diya-gl:bankAccountID": "1200", "diya-gl:bankCode": "DR", "debitCreditCode": "D" }),
    ];
    const who = { by: "Sam", via: "test", at: "2026-05-01T09:30:00Z" };
    let state = recordedEdit(removeLine, book, lines, { entryNumber: "T-2", reason: "Twice" }, who);
    state = recordedEdit(changeLineAmount, state.book, state.lines, { entryNumber: "T-1", newAmount: 120 }, who);
    const renamed = { path: "/accounts/purchases/5201/accountMainDescription", before: "Premises", after: "Yard" };
    const added = { path: "/accounts/sales", after: { 4003: { accountMainDescription: "Other" } } };
    state.book["diya-gl:history"].push({ seq: 3, ...who, op: "renameAccount", book: [renamed, added] });

    const v5 = asV5(state.book, state.lines);
    v5.book["diya-gl:history"] = state.book["diya-gl:history"].map((event) => ({
      ...event,
      ...(event.lines && {
        lines: event.lines.map((entry) => ({
          ...entry,
          ...(entry.before && { before: v5.longLine(entry.before) }),
          ...(entry.after && { after: v5.longLine(entry.after) }),
        })),
      }),
      ...(event.book && {
        book: [
          { ...renamed, path: "/accounts/purchases/premises-costs/accountMainDescription" },
          { path: "/accounts/sales", after: { "other-income": { accountMainDescription: "Other" } } },
        ],
      }),
    }));
    expect(JSON.stringify(v5)).not.toMatch(/"(1200|4003|4100|5201|6500)"/);

    const read = migrateToV4(v5.book, v5.lines);
    expect(read).toEqual({ book: state.book, lines: state.lines });
  });

  it("keeps a number it still holds, and the one statement of a book with no bank accounts", () => {
    const book = buildNewBook({ product: "bst", businessName: "Lark Lane", yearEnd: "2026-04-05" });
    const v5 = asV5(book, []).book;
    v5.accounts.sales = { 4000: v5.accounts.sales["sales-product-a"] };
    v5["diya-gl:statementBalances"] = { bank: [{ date: "2025-05-31", balance: 10 }] };
    expect(validateBook(v5)).toMatchObject({ valid: true });
    const read = migrateToV4(v5, []).book;
    expect(Object.keys(read.accounts.sales)).toEqual(["4000"]);
    expect(Object.keys(read["diya-gl:statementBalances"])).toEqual(["bank"]);
  });

  it("is refused for a code its chart does not have, and for one account named twice", () => {
    const { book } = asV5(buildNewBook({ product: "se", businessName: "Lark Lane", yearEnd: "2026-04-05" }), []);
    const account = { accountMainDescription: "x" };
    const unknown = { ...book, accounts: { ...book.accounts, purchases: { ...book.accounts.purchases, fuel: account } } };
    expect(validateBook(unknown).errors).toEqual(['book/accounts/purchases: "fuel" is not an account of the book\'s chart']);
    expect(() => migrateToV4(unknown, [])).toThrow(/"fuel" is not an account/);
    const twice = { ...book, accounts: { ...book.accounts, purchases: { ...book.accounts.purchases, 5201: account } } };
    expect(validateBook(twice).errors).toEqual(['book/accounts/purchases: "5201" and "premises-costs" are the same account']);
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

  it("widen the nine account ids of the book, and nothing else but their own names", () => {
    const found = differences(read("v4", "book"), read("v5", "book")).filter((entry) => !/^\/(\$id|title|description) = /.test(entry));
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
        '/properties/documentInfo/properties/diya-gl:formatVersion/description = diya-gl: extension — The diya-gl format name and version this file is written as. A book this schema validates says "diya-gl/5".',
        "/properties/openingBalances/properties/bankAccounts/patternProperties/{account}",
      ].sort(),
    );
    expect(differences(read("v4", "lines"), read("v5", "lines")).filter((entry) => !/^\/(\$id|title|description) = /.test(entry))).toEqual(
      [],
    );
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
    expect(() => migrateToV4(later, lines)).toThrow(WORDS);
    const json = JSON.parse(writeBookJson(book, lines));
    json.book.documentInfo["diya-gl:formatVersion"] = "diya-gl/12";
    await expect(readBookSource(new TextEncoder().encode(JSON.stringify(json)), "book.json")).rejects.toThrow(WORDS);
  });

  it("gives the command line those words and no stack trace", async () => {
    const dir = mkdtempSync(join(tmpdir(), "diya-gl-later-"));
    try {
      const zip = new JSZip();
      zip.file("book.toml", canonicalBookToml(book).replace("diya-gl/4", "diya-gl/12"));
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
