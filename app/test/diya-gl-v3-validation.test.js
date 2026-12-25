// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-v3-validation.test.js — the two rules the validator applies to a
// book of diya-gl/3 or later only: a Company book's journal entries
// balance, and the book and its lines are in pounds sterling. Each rejects a
// corrupted book naming the entry, line or field; a book saved as v2 is
// checked as it always was; and every example book still loads.

import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, existsSync, statSync } from "fs";
import { resolve, dirname, join } from "path";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { validateBook, validateLines } from "../lib/diya-gl-schema.js";
import { asSavedInV2 } from "./helpers/number-form-book.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const EXAMPLES = resolve(ROOT, "examples");

function exampleDirs(dir = EXAMPLES) {
  const found = [];
  for (const entry of readdirSync(dir).sort()) {
    const path = join(dir, entry);
    if (!statSync(path).isDirectory()) continue;
    if (existsSync(join(path, "book.toml")) && existsSync(join(path, "lines.jsonl"))) found.push(path);
    found.push(...exampleDirs(path));
  }
  return found;
}

// The book and lines as saved, before the loader makes the book v5.
function asSaved(dir) {
  const book = parseTOML(readFileSync(join(dir, "book.toml"), "utf8"));
  const lines = readFileSync(join(dir, "lines.jsonl"), "utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line));
  return { book, lines };
}

const company = () => loadDiyaGlData(resolve(EXAMPLES, "precision-code-ltd", "full"));

describe("a diya-gl/5 Company book", () => {
  it("passes as the engine writes it", () => {
    const { book, lines } = company();
    expect(book.documentInfo["diya-gl:formatVersion"]).toBe("diya-gl/5");
    expect(validateBook(book)).toEqual({ valid: true, errors: [] });
    expect(validateLines(lines, book)).toEqual({ valid: true, errors: [] });
  });

  it("is rejected when one leg of a journal entry changes, naming the entry and its lines", () => {
    const { book, lines } = company();
    const leg = lines.find((line) => line.sourceJournalID === "journal" && line.documentReference === "JNL-001");
    const corrupted = lines.map((line) => (line === leg ? { ...line, amount: line.amount + 1 } : line));
    const legs = lines.filter((line) => line.documentReference === "JNL-001").map((line) => line.entryNumber);
    const { valid, errors } = validateLines(corrupted, book);
    expect(valid).toBe(false);
    expect(errors).toEqual([
      expect.stringMatching(
        new RegExp(`^journal entry JNL-001 \\(${legs.join(", ")}\\) does not balance: debits [\\d.]+, credits [\\d.]+$`),
      ),
    ]);
  });

  it("is rejected when a line is in another currency, naming the line", () => {
    const { book, lines } = company();
    const index = lines.findIndex((line) => line.sourceJournalID === "sales");
    const corrupted = lines.map((line, i) => (i === index ? { ...line, amountCurrency: "EUR" } : line));
    expect(validateLines(corrupted, book).errors).toEqual([
      `line ${index + 1} (${lines[index].entryNumber}): amountCurrency is "EUR": a diya-gl/5 book's amounts are in pounds sterling (GBP); a line in another currency states it in amountOriginalAmount, amountOriginalCurrency, amountOriginalExchangeRate, amountOriginalExchangeRateDate`,
    ]);
    expect(
      validateLines(
        lines.map((line, i) => (i === index ? { ...line, amountCurrency: "GBP" } : line)),
        book,
      ).valid,
    ).toBe(true);
  });

  it("is rejected when the book itself is kept in another currency", () => {
    const { book } = company();
    const euros = { ...book, documentInfo: { ...book.documentInfo, defaultCurrency: "EUR" } };
    expect(validateBook(euros).errors).toEqual([
      'book/documentInfo/defaultCurrency is "EUR": a diya-gl/5 book is kept in pounds sterling (GBP)',
    ]);
  });
});

describe("the rules apply from v3 on", () => {
  it("leave a sole trader's journal lines alone, which are single entry", () => {
    const { book, lines } = loadDiyaGlData(resolve(EXAMPLES, "brickwork-pro", "se-vat"));
    const journal = {
      entryNumber: "J-1",
      sourceJournalID: "journal",
      postingDate: lines[0].postingDate,
      accountMainID: lines[0].accountMainID,
      debitCreditCode: "D",
      amount: 5,
      documentReference: "JNL-9",
    };
    expect(validateLines([...lines, journal], book).errors.filter((error) => error.includes("does not balance"))).toEqual([]);
  });

  it("check a book saved as v2 as v2 always was: an unbalanced entry and a line in euros pass", () => {
    const saved = company();
    const { book, lines } = asSavedInV2(saved.book, saved.lines);
    expect(book.accounts.sales).toHaveProperty("4000");
    const leg = lines.findIndex((line) => line.documentReference === "JNL-001");
    const corrupted = lines.map((line, i) => (i === leg ? { ...line, amount: line.amount + 1, amountCurrency: "EUR" } : line));
    expect(validateLines(corrupted, book)).toEqual({ valid: true, errors: [] });
    expect(validateBook({ ...book, documentInfo: { ...book.documentInfo, defaultCurrency: "EUR" } }).valid).toBe(true);
  });

  for (const dir of exampleDirs()) {
    const name = dir.slice(EXAMPLES.length + 1);
    it(`loads ${name}, valid as saved and as v5`, () => {
      const saved = asSaved(dir);
      expect(validateBook(saved.book).errors).toEqual([]);
      expect(validateLines(saved.lines, saved.book).errors).toEqual([]);
      const { book, lines } = loadDiyaGlData(dir);
      expect(validateBook(book).errors).toEqual([]);
      expect(validateLines(lines, book).errors).toEqual([]);
    });
  }
});
