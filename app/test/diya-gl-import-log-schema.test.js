// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-import-log-schema.test.js — the import log a book keeps of each
// statement or file read into it: the fields the book schema declares, the
// rules validateBook adds beside the schema, the canonical book.toml form,
// and the SHA-256 digest an entry names its file by. Precision Code Ltd's
// year to 31 March 2026, as a diya-gl/5 book.

import { describe, it, expect } from "vitest";
import { createHash } from "crypto";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { migrateToV5 } from "../lib/diya-gl-v5.js";
import { validateBook } from "../lib/diya-gl-schema.js";
import { canonicalBookToml } from "../lib/diya-gl-canonical.js";
import { IMPORT_LOG_FIELD, sha256Hex } from "../lib/diya-gl-import-log.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const example = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd", "full"));
const { book } = migrateToV5(example.book, example.lines);

const LLOYDS_HASH = createHash("sha256").update("Transaction Date,Transaction Type").digest("hex");
const ENTRY = {
  importID: "IMP-0001",
  importedAt: "2026-04-02T09:15:00.000Z",
  bankAccountID: "current-account",
  fileName: "lloyds-march.csv",
  format: "csv",
  preset: "lloyds",
  hash: LLOYDS_HASH,
  rowCount: 5,
  newRowCount: 2,
  alreadyInBookCount: 3,
  fromDate: "2026-03-28",
  toDate: "2026-03-31",
  balanceCheck: "agrees",
  openingBalance: 20000,
  closingBalance: 14952.6,
  openingSource: "statement",
  accepted: true,
  entryNumbers: ["TXN-0920", "TXN-0921"],
};
const withLog = (...entries) => ({ ...book, [IMPORT_LOG_FIELD]: entries });

describe("the import log in a book", () => {
  it("is a book field the v5 schema accepts", () => {
    expect(validateBook(withLog(ENTRY))).toEqual({ valid: true, errors: [] });
  });

  it("refuses an entry with no hash, a hash that is not SHA-256 hex, or an unknown balance check state", () => {
    const { hash, ...noHash } = ENTRY;
    expect(hash).toBe(LLOYDS_HASH);
    expect(validateBook(withLog(noHash)).valid).toBe(false);
    expect(validateBook(withLog({ ...ENTRY, hash: "abc" })).valid).toBe(false);
    expect(validateBook(withLog({ ...ENTRY, balanceCheck: "close enough" })).valid).toBe(false);
    expect(validateBook(withLog({ ...ENTRY, colour: "blue" })).valid).toBe(false);
  });

  it("refuses an entry on a bank account the chart does not declare", () => {
    const { valid, errors } = validateBook(withLog({ ...ENTRY, bankAccountID: "1299" }));
    expect(valid).toBe(false);
    expect(errors).toEqual([
      `book/${IMPORT_LOG_FIELD}: import "IMP-0001" names bank account "1299", which book.toml accounts.bank does not declare`,
    ]);
  });

  it("refuses a statement import that names no bank account, and accepts a mailbox pull that names none", () => {
    const { bankAccountID, preset, openingBalance, closingBalance, openingSource, entryNumbers, ...noAccount } = ENTRY;
    expect([bankAccountID, preset, openingBalance, closingBalance, openingSource, entryNumbers.length]).toEqual([
      "current-account",
      "lloyds",
      20000,
      14952.6,
      "statement",
      2,
    ]);
    expect(validateBook(withLog({ ...noAccount, accepted: false })).errors).toEqual([
      `book/${IMPORT_LOG_FIELD}: import "IMP-0001" names no bank account; only a mailbox pull reads onto none`,
    ]);
    const mailbox = { ...noAccount, format: "mailbox", balanceCheck: "unknown", accepted: false };
    expect(validateBook(withLog(mailbox))).toEqual({ valid: true, errors: [] });
  });

  it("refuses two entries with one importID", () => {
    const { errors } = validateBook(withLog(ENTRY, { ...ENTRY, importedAt: "2026-04-03T10:00:00.000Z" }));
    expect(errors).toEqual([`book/${IMPORT_LOG_FIELD}: the importID "IMP-0001" names more than one import`]);
  });

  it("refuses an accepted import whose balance check did not agree", () => {
    const { errors } = validateBook(withLog({ ...ENTRY, balanceCheck: "differs" }));
    expect(errors).toEqual([`book/${IMPORT_LOG_FIELD}: import "IMP-0001" is marked accepted, but its balance check is "differs"`]);
  });

  it("prints as one [[diya-gl:importLog]] block per entry, which reads back to the same entry", () => {
    const text = canonicalBookToml(withLog(ENTRY));
    const block = text.slice(text.indexOf('[["diya-gl:importLog"]]'));
    expect(block.split("\n").slice(0, 20)).toEqual([
      '[["diya-gl:importLog"]]',
      'importID = "IMP-0001"',
      'importedAt = "2026-04-02T09:15:00.000Z"',
      'bankAccountID = "current-account"',
      'fileName = "lloyds-march.csv"',
      'format = "csv"',
      'preset = "lloyds"',
      `hash = "${LLOYDS_HASH}"`,
      "rowCount = 5",
      "newRowCount = 2",
      "alreadyInBookCount = 3",
      "fromDate = 2026-03-28",
      "toDate = 2026-03-31",
      'balanceCheck = "agrees"',
      "openingBalance = 20000.00",
      "closingBalance = 14952.60",
      'openingSource = "statement"',
      "accepted = true",
      'entryNumbers = ["TXN-0920", "TXN-0921"]',
      "",
    ]);
    const read = parseTOML(text);
    expect(validateBook(read)).toEqual({ valid: true, errors: [] });
    expect(read[IMPORT_LOG_FIELD][0]).toMatchObject({ ...ENTRY, fromDate: expect.anything(), toDate: expect.anything() });
  });
});

describe("the SHA-256 digest an entry names its file by", () => {
  const nodeHex = (data) => createHash("sha256").update(data).digest("hex");

  it.each([
    ["no bytes", ""],
    ["one block", "abc"],
    ["a 55-byte message, the longest that pads into one block", "a".repeat(55)],
    ["a 64-byte message", "b".repeat(64)],
    ["a statement of several blocks", "Date,Description,Amount\n".repeat(40)],
    ["text beyond ASCII", "£14,952.60 — café"],
  ])("agrees with node's crypto on %s", (_, text) => {
    expect(sha256Hex(text)).toBe(nodeHex(text));
  });

  it("reads bytes as they are, from a Uint8Array or an ArrayBuffer", () => {
    const bytes = new Uint8Array([0, 255, 128, 10, 13, 0xc2, 0xa3]);
    expect(sha256Hex(bytes)).toBe(nodeHex(Buffer.from(bytes)));
    expect(sha256Hex(bytes.buffer)).toBe(nodeHex(Buffer.from(bytes)));
  });
});
