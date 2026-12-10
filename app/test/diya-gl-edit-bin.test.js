// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-edit-bin.test.js — diya-gl edit on a copy of a book folder: it
// makes the edit, writes book.toml and lines.jsonl back and records the event
// with --by, the route cli and --reason; a second edit counts on from the
// first; and it refuses with the usage when --by is missing, the edit is
// unknown or the edit itself refuses.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { cpSync, mkdtempSync, readFileSync, rmSync } from "fs";
import { join, resolve, dirname } from "path";
import { tmpdir } from "os";
import { fileURLToPath } from "url";
import { execFileSync } from "child_process";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { HISTORY_FIELD } from "../lib/diya-gl-history.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const EDIT_BIN = resolve(ROOT, "app", "bin", "edit.js");
const SOURCE = resolve(ROOT, "examples", "brickwork-pro", "ltd-vat");

function run(args) {
  return execFileSync(process.execPath, [EDIT_BIN, ...args], { encoding: "utf8", stdio: "pipe" });
}

function runFailing(args) {
  try {
    run(args);
  } catch (error) {
    return error;
  }
  throw new Error("diya-gl edit exited 0");
}

describe("diya-gl edit", () => {
  let dir;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "diya-gl-edit-"));
    cpSync(join(SOURCE, "book.toml"), join(dir, "book.toml"));
    cpSync(join(SOURCE, "lines.jsonl"), join(dir, "lines.jsonl"));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("makes the edit, writes both files and records the event", () => {
    const output = run([
      dir,
      "--edit",
      "removeLine",
      "--params",
      '{"entryNumber":"TXN-0014"}',
      "--by",
      "Sam Ledger",
      "--reason",
      "Invoice raised twice",
    ]);
    expect(output).toContain("removeLine recorded as event 1 by Sam Ledger (Invoice raised twice): TXN-0014-R1 added");

    const { book, lines } = loadDiyaGlData(dir);
    const [event] = book[HISTORY_FIELD];
    expect(event).toMatchObject({ seq: 1, by: "Sam Ledger", via: "cli", op: "removeLine", reason: "Invoice raised twice" });
    expect(event.tool).toBeUndefined();
    expect(lines.find((line) => line.entryNumber === "TXN-0014-R1")).toMatchObject({
      "diya-gl:reversesEntry": "TXN-0014",
      "enteredBy": "Sam Ledger",
    });
    const tables = readFileSync(join(dir, "book.toml"), "utf8").match(/^\[.*\]$/gm);
    expect(tables.at(-1)).toBe('[["diya-gl:history"]]');
  }, 60000);

  it("counts a second edit on from the first, keeping both events", () => {
    run([dir, "--edit", "changeLineAmount", "--params", '{"entryNumber":"TXN-0014","newAmount":8200}', "--by", "Sam Ledger"]);
    run([
      dir,
      "--edit",
      "closePeriod",
      "--params",
      '{"periodStart":"2025-04-01","periodEnd":"2025-06-30","closedDate":"2025-07-20"}',
      "--by",
      "Jo Director",
      "--reason",
      "Quarter reviewed",
    ]);
    const { book, lines } = loadDiyaGlData(dir);
    expect(book[HISTORY_FIELD].map((event) => [event.seq, event.op, event.by])).toEqual([
      [1, "changeLineAmount", "Sam Ledger"],
      [2, "closePeriod", "Jo Director"],
    ]);
    expect(lines.find((line) => line.entryNumber === "TXN-0014").amount).toBe(8200);
    expect(book["diya-gl:periodCloses"]).toHaveLength(1);
  }, 60000);

  it("refuses without --by, with an unknown edit, and when the edit refuses, leaving the files as they were", () => {
    const before = readFileSync(join(dir, "book.toml"), "utf8");
    const noAuthor = runFailing([dir, "--edit", "changeLineAmount", "--params", '{"entryNumber":"TXN-0014","newAmount":1}']);
    expect(noAuthor.status).toBe(1);
    expect(noAuthor.stderr).toContain("--by is required");
    expect(noAuthor.stderr).toContain("Usage: diya-gl edit <book directory>");

    const unknown = runFailing([dir, "--edit", "rewriteHistory", "--params", "{}", "--by", "Sam Ledger"]);
    expect(unknown.stderr).toContain('Unknown edit "rewriteHistory"');

    const refused = runFailing([dir, "--edit", "removeLine", "--params", '{"entryNumber":"TXN-0014"}', "--by", "Sam Ledger"]);
    expect(refused.stderr).toContain("removeLine needs a reason");
    expect(readFileSync(join(dir, "book.toml"), "utf8")).toBe(before);
  }, 60000);
});
