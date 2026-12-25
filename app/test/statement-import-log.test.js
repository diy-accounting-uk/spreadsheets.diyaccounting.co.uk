// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// statement-import-log.test.js — each statement read into a book leaves an
// entry in the book's import log: the file's digest, its rows, new and
// already held, its dates and the balance check, accepted or not. A file read
// a second time onto the same account is named as a repeat of the first.
// Precision Code Ltd's book already holds three of the March 2026 current
// account lines (TXN-0708 to TXN-0710).

import { describe, it, expect, beforeAll } from "vitest";
import { createHash } from "crypto";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { migrateToV5 } from "../lib/diya-gl-v5.js";
import { validateBook } from "../lib/diya-gl-schema.js";
import { rollForward } from "../lib/diya-gl-roll-forward.js";
import { IMPORT_LOG_FIELD } from "../lib/diya-gl-import-log.js";
import { importStatement } from "../lib/statement-import.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const example = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd", "full"));
const { book, lines } = migrateToV5(example.book, example.lines);
const ACCOUNT = "current-account";
const AT = "2026-04-02T09:15:00.000Z";
const sha256 = (data) => createHash("sha256").update(data).digest("hex");

const LLOYDS_CSV = [
  "Transaction Date,Transaction Type,Sort Code,Account Number,Transaction Description,Debit Amount,Credit Amount,Balance",
  "31/03/2026,FPO,'30-00-00,12345678,Dividend,6000.00,,14952.60",
  "31/03/2026,FPO,'30-00-00,12345678,Smith & Co,300.00,,20952.60",
  "31/03/2026,DD,'30-00-00,12345678,Directors loan interest,125.00,,21252.60",
  "29/03/2026,DEB,'30-00-00,12345678,SHELL WATFORD,62.40,,21377.60",
  "28/03/2026,FPI,'30-00-00,12345678,WIDGETWORKS LTD,,1440.00,21440.00",
].join("\r\n");

const run = (onBook, onLines, input, options = {}) =>
  importStatement(onBook, onLines, input, { bankAccountID: ACCOUNT, importedAt: AT, ...options });

describe("an accepted import", () => {
  let result;
  beforeAll(() => {
    result = run(book, lines, { text: LLOYDS_CSV, fileName: "lloyds-march.csv" });
  });

  it("writes one entry with the file's digest, its rows, its dates and the balance check", () => {
    expect(result.importLogEntry).toEqual({
      importID: "IMP-0001",
      importedAt: AT,
      bankAccountID: ACCOUNT,
      fileName: "lloyds-march.csv",
      format: "csv",
      preset: "lloyds",
      hash: sha256(LLOYDS_CSV),
      rowCount: 5,
      newRowCount: 2,
      alreadyInBookCount: 3,
      fromDate: "2026-03-28",
      toDate: "2026-03-31",
      balanceCheck: "agrees",
      openingBalance: 20000,
      closingBalance: 14952.6,
      openingSource: "runningBalance",
      accepted: true,
      entryNumbers: ["TXN-0920", "TXN-0921"],
    });
  });

  it("gives back the book with the entry at the end of its log, and leaves the book it was given alone", () => {
    expect(result.book[IMPORT_LOG_FIELD]).toEqual([result.importLogEntry]);
    expect(book[IMPORT_LOG_FIELD]).toBeUndefined();
    expect(validateBook(result.book)).toEqual({ valid: true, errors: [] });
  });

  it("stamps the time it was read when none is given", () => {
    const before = new Date().toISOString();
    const { importLogEntry } = importStatement(book, lines, { text: LLOYDS_CSV }, { bankAccountID: ACCOUNT });
    expect(importLogEntry.importedAt >= before).toBe(true);
    expect(importLogEntry.importedAt).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
    expect(importLogEntry.fileName).toBeUndefined();
  });
});

describe("a refused import", () => {
  it("is logged with its balance check and its difference, and adds no lines", () => {
    const result = run(book, lines, { text: LLOYDS_CSV }, { closingBalance: 14950 });
    expect(result.accepted).toBe(false);
    expect(result.importLogEntry).toMatchObject({
      importID: "IMP-0001",
      balanceCheck: "differs",
      openingBalance: 20000,
      closingBalance: 14950,
      difference: -2.6,
      accepted: false,
      newRowCount: 2,
    });
    expect(result.importLogEntry.entryNumbers).toBeUndefined();
    expect(validateBook(result.book).errors).toEqual([]);
  });

  it("records an unknown check with the one balance it had and where the opening came from", () => {
    const qif = "!Type:Bank\nD28/03/2026\nT1,440.00\nPWIDGETWORKS LTD\n^\n";
    const unknown = run(book, lines, { text: qif }, { closingBalance: 21440 });
    expect(unknown.importLogEntry).toMatchObject({ format: "qif", balanceCheck: "unknown", closingBalance: 21440, accepted: false });
    expect(unknown.importLogEntry.openingBalance).toBeUndefined();
    const given = run(book, lines, { text: qif }, { openingBalance: 20000, closingBalance: 21440 });
    expect(given.importLogEntry).toMatchObject({ balanceCheck: "agrees", openingSource: "given", accepted: true });
  });
});

describe("a file read a second time", () => {
  let first;
  let second;
  beforeAll(() => {
    first = run(book, lines, { text: LLOYDS_CSV, fileName: "lloyds-march.csv" });
    second = run(
      first.book,
      [...lines, ...first.lines],
      { text: LLOYDS_CSV, fileName: "lloyds-march (1).csv" },
      {
        importedAt: "2026-04-05T08:00:00.000Z",
      },
    );
  });

  it("is logged as the next import, naming the first as the one it repeats", () => {
    expect(second.importLogEntry).toMatchObject({
      importID: "IMP-0002",
      hash: first.importLogEntry.hash,
      repeatOf: "IMP-0001",
      alreadyInBookCount: 5,
      newRowCount: 0,
      accepted: true,
      entryNumbers: [],
    });
    expect(second.book[IMPORT_LOG_FIELD].map((entry) => entry.importID)).toEqual(["IMP-0001", "IMP-0002"]);
    expect(validateBook(second.book).errors).toEqual([]);
  });

  it("says so in plain words", () => {
    expect(second.repeat).toBe("This file was read before, on 2026-04-02 (IMP-0001). The 5 lines it holds are already in the book.");
    expect(first.repeat).toBeUndefined();
  });

  it("is not a repeat on another bank account, or when one byte differs", () => {
    const other = run(first.book, lines, { text: LLOYDS_CSV }, { bankAccountID: "savings-account" });
    expect(other.importLogEntry.repeatOf).toBeUndefined();
    const edited = run(first.book, lines, { text: `${LLOYDS_CSV}\r\n` });
    expect(edited.importLogEntry.repeatOf).toBeUndefined();
    expect(edited.importLogEntry.hash).not.toBe(first.importLogEntry.hash);
  });
});

describe("the digest of a statement read from its pages", () => {
  const item = (str, x, y) => ({ str, x, y, width: str.length * 5 });
  const PAGES = [
    [
      item("Your statement 27 March 2026 to 28 March 2026", 40, 60),
      item("Date", 40, 100),
      item("Description", 100, 100),
      item("Paid out", 300, 100),
      item("Paid in", 380, 100),
      item("Balance", 460, 100),
      item("27 Mar", 40, 120),
      item("BROUGHT FORWARD", 100, 120),
      item("20,000.00", 455, 120),
      item("28 Mar", 40, 140),
      item("WIDGETWORKS LTD", 100, 140),
      item("1,440.00", 380, 140),
      item("21,440.00", 455, 140),
      item("CARRIED FORWARD", 100, 160),
      item("21,440.00", 455, 160),
    ],
  ];

  it("is the file's own bytes when the caller passes them", () => {
    const bytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]);
    const result = run(book, lines, { pages: PAGES, bytes, fileName: "march.pdf" });
    expect(result.importLogEntry).toMatchObject({ format: "pdf", hash: sha256(Buffer.from(bytes)), rowCount: 1, accepted: true });
  });

  it("is the pages' text items, as JSON, when the bytes are not passed", () => {
    const result = run(book, lines, { pages: PAGES });
    expect(result.importLogEntry.hash).toBe(sha256(JSON.stringify(PAGES)));
  });
});

describe("a book rolled into its next year", () => {
  it("leaves the import log with the year it records", () => {
    const { book: logged } = run(book, lines, { text: LLOYDS_CSV });
    const rateData = parseTOML(readFileSync(resolve(ROOT, "app", "data", "ltd-2027.toml"), "utf8"));
    const rolled = rollForward(logged, lines, rateData);
    expect(logged[IMPORT_LOG_FIELD]).toHaveLength(1);
    expect(rolled.book[IMPORT_LOG_FIELD]).toBeUndefined();
  });
});
