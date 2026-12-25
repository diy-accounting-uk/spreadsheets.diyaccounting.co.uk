// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// book-as-at.test.js — the book as it stands on a day: the report, the trial
// balance and the exported book over the lines up to that day, with the
// provisional lines up to it counted and marked. Precision Code Ltd's book
// cut at its January 2026 statement, with February's provisional lines: rent
// and the director's repayment on the 1st, suppliers on the 5th and the VAT
// return of £10,917.50 on the 7th fall on or before 10 February 2026.

import { describe, it, expect, beforeAll } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { migrateToV5 } from "../lib/diya-gl-v5.js";
import { calculatedResultsFor } from "../bin/export.js";
import { loadTaxDataForBook } from "../lib/product-workbook.js";
import { provisionalLines } from "../lib/provisional-lines.js";
import { bookAsAt } from "../lib/book-as-at.js";
import { TOOLS, createSession } from "../lib/mcp/diya-gl-tools.js";
import { importStatement } from "../lib/statement-import.js";
import JSZip from "jszip";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const example = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd", "full"));
const { book, lines: full } = migrateToV5(example.book, example.lines);
const cut = full.filter((line) => !(line.sourceJournalID === "bank" && String(line.postingDate) > "2026-01-31"));
const AS_AT = "2026-02-10";
const day = (line) => String(line.postingDate).slice(0, 10);

let lines;
beforeAll(async () => {
  const taxData = await loadTaxDataForBook(book);
  const results = calculatedResultsFor(book, cut, taxData);
  lines = provisionalLines(book, cut, { bankAccountID: "current-account", through: "2026-02-28", taxData, results }).bookLines;
});

describe("the lines as at a day", () => {
  it("are those up to the day, with its provisional lines counted and marked", () => {
    const asAt = bookAsAt(book, lines, AS_AT);
    expect(asAt.lines.every((line) => day(line) <= AS_AT)).toBe(true);
    expect(asAt.lines.length).toBe(lines.filter((line) => day(line) <= AS_AT).length);
    const marked = asAt.lines.filter((line) => String(line.lineItemComment ?? "").startsWith("Provisional: "));
    expect(marked.map((line) => [line.entryNumber, day(line), line.amount, line.postingStatus])).toEqual([
      ["TXN-0920", "2026-02-01", 1200, "posted"],
      ["TXN-0921", "2026-02-01", 1000, "posted"],
      ["TXN-0922", "2026-02-05", 2500, "posted"],
      ["TXN-0925", "2026-02-07", 10917.5, "posted"],
    ]);
    expect(marked.every((line) => line["diya-gl:provisional"] === undefined)).toBe(true);
    expect(asAt.provisional).toMatchObject({ count: 4, moneyOut: 15617.5, entryNumbers: ["TXN-0920", "TXN-0921", "TXN-0922", "TXN-0925"] });
  });

  it("say in the book which day they stand at", () => {
    expect(bookAsAt(book, lines, AS_AT).book.documentInfo.entriesComment).toMatch(
      /As at 2026-02-10, with 4 provisional lines counted and marked\.$/,
    );
  });

  it("refuse a day that is not a date in the book's period", () => {
    expect(() => bookAsAt(book, lines, "10/02/2026")).toThrow(/YYYY-MM-DD/);
    expect(() => bookAsAt(book, lines, "2025-03-31")).toThrow(/before the book's first day, 2025-04-01/);
  });
});

describe("the report as at a day", () => {
  it("counts the provisional lines and marks each figure they reach", async () => {
    const session = createSession();
    const { report } = await TOOLS.report.handler(session, { book, lines, asAt: AS_AT });
    const { report: plain } = await TOOLS.report.handler(session, {
      book,
      lines: lines.filter((line) => day(line) <= AS_AT && line.postingStatus !== "provisional"),
    });
    expect(report.asAt).toMatchObject({ date: AS_AT, provisional: { count: 4, moneyOut: 15617.5 } });
    const before = new Map(plain.values.map((entry) => [entry.key, entry.value]));
    const moved = report.values.filter((entry) => entry.value !== before.get(entry.key));
    expect(moved.length).toBeGreaterThan(0);
    for (const entry of moved) expect(entry.provisional, entry.key).toBe(true);
    expect(report.values.some((entry) => "entryNumbers" in entry)).toBe(false);
  });
});

describe("the trial balance as at a day", () => {
  it("runs from the book's first day to the day, and marks what the provisional lines put on each account", async () => {
    const balance = await TOOLS.trial_balance.handler(createSession(), { book, lines, asAt: AS_AT });
    expect(balance).toMatchObject({ from: "2025-04-01", to: AS_AT, asAt: { date: AS_AT } });
    expect(balance.totals.debit).toBe(balance.totals.credit);
    const row = (account) => balance.accounts.find((one) => one.account === account);
    expect(row("current-account").provisional).toEqual({ debit: 0, credit: 15617.5 });
    expect(row("vat-liability").provisional).toEqual({ debit: 10917.5, credit: 0 });
    expect(row("trade-creditors").provisional).toEqual({ debit: 3700, credit: 0 });
    expect(row("directors-loan-account").provisional).toEqual({ debit: 1000, credit: 0 });
    expect(row("sales-product-a").provisional).toBeUndefined();
  });
});

describe("the exported book as at a day", () => {
  it("holds the lines up to the day, the provisional ones still provisional", async () => {
    const { base64 } = await TOOLS.save_workbook.handler(createSession(), { book, lines, asAt: AS_AT, format: "json" });
    const written = JSON.parse(Buffer.from(base64, "base64").toString("utf8"));
    expect(written.lines.every((line) => day(line) <= AS_AT)).toBe(true);
    expect(written.lines.length).toBe(lines.filter((line) => day(line) <= AS_AT).length);
    const provisional = written.lines.filter((line) => line.postingStatus === "provisional");
    expect(provisional.map((line) => [line.entryNumber, line.amount])).toEqual([
      ["TXN-0920", 1200],
      ["TXN-0921", 1000],
      ["TXN-0922", 2500],
      ["TXN-0925", 10917.5],
    ]);
    expect(provisional.every((line) => line["diya-gl:provisional"]?.basis)).toBe(true);
    expect(written.lines.some((line) => String(line.lineItemComment ?? "").startsWith("Provisional: "))).toBe(false);
    expect(written.book.documentInfo.entriesComment).toMatch(/As at 2026-02-10/);
  });

  it("gives a book that still replaces a provisional line with the statement line that arrives for it", async () => {
    const { base64 } = await TOOLS.save_workbook.handler(createSession(), { book, lines, asAt: AS_AT, format: "json" });
    const written = JSON.parse(Buffer.from(base64, "base64").toString("utf8"));
    const rent = written.lines.find((line) => line.entryNumber === "TXN-0920");
    const statement = `Date,Description,Amount\n${day(rent).split("-").reverse().join("/")},${rent.detailComment},-${rent.amount.toFixed(2)}\n`;
    const imported = importStatement(
      written.book,
      written.lines,
      { text: statement },
      { dateOrder: "dmy", bankAccountID: "current-account", suggest: false },
    );
    expect(imported.overlap.alreadyInBook).toEqual([]);
    expect(imported.replacedProvisional.map((match) => match.entryNumber)).toEqual(["TXN-0920"]);
  });

  it("counts the provisional lines in the workbook package's report", async () => {
    const { base64 } = await TOOLS.save_workbook.handler(createSession(), { book, lines, asAt: AS_AT, format: "diya-gl-zip" });
    const zip = await JSZip.loadAsync(Buffer.from(base64, "base64"));
    const zipped = (await zip.file(/lines\.jsonl$/)[0].async("string")).trim().split("\n").map(JSON.parse);
    expect(zipped.filter((line) => line.postingStatus === "provisional")).toHaveLength(4);
    const { report: counted } = await TOOLS.report.handler(createSession(), { book, lines, asAt: AS_AT });
    const report = JSON.parse(await zip.file(/report\.json$/)[0].async("string"));
    const value = (document, key) => document.values.find((entry) => entry.key === key)?.value;
    const moved = counted.values.filter((entry) => entry.provisional);
    expect(moved.length).toBeGreaterThan(0);
    for (const entry of moved) expect(value(report, entry.key), entry.key).toBe(entry.value);
  });
});
