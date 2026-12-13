// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// check-answers.test.js — the owner answers a check that does not pass ("I
// have checked this"), the book keeps the answer, the check stops asking,
// and a change to the lines behind the check clears the answer. Precision
// Code Ltd's year to 31 March 2026, whose goodwill purchase written off to
// the profit and loss account (TXN-0197) warns.

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";
import { loadDiyaGlData, extractTaxDataFromBook } from "../lib/diya-gl-loader.js";
import { migrateToV4 } from "../lib/diya-gl-v4.js";
import { validateBook } from "../lib/diya-gl-schema.js";
import { canonicalBookToml } from "../lib/diya-gl-canonical.js";
import { runBookChecks, answerCheck } from "../lib/book-checks.js";
import { checksAsking, withdrawCheckAnswer, linesBehindDigest, CHECK_ANSWERS_FIELD } from "../lib/check-answers.js";
import { rollForward } from "../lib/diya-gl-roll-forward.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const example = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd", "full"));
const { book, lines } = migrateToV4(example.book, example.lines);
const taxData = extractTaxDataFromBook(book, "ltd");

const ID = "book-ltd-goodwill-expensed";
const ANSWER = { answeredOn: "2026-04-12", note: "The adviser confirmed the write-off." };

function resultOf(someBook, someLines, id = ID) {
  return runBookChecks({ book: someBook, lines: someLines, taxData }).results.find((result) => result.id === id);
}

function withLine(someLines, entryNumber, change) {
  return someLines.map((line) => (line.entryNumber === entryNumber ? { ...line, ...change } : line));
}

describe("answering a check that does not pass", () => {
  const answered = answerCheck({ book, lines, taxData }, ID, ANSWER);

  it("stores the answer in a new book the schema accepts, and leaves the input book alone", () => {
    expect(resultOf(book, lines).result).toBe("warn");
    expect(answered[CHECK_ANSWERS_FIELD]).toEqual([
      { checkId: ID, ...ANSWER, linesBehind: linesBehindDigest(resultOf(book, lines), lines) },
    ]);
    expect(answered[CHECK_ANSWERS_FIELD][0].linesBehind).toMatch(/^[0-9a-f]{64}$/);
    expect(book[CHECK_ANSWERS_FIELD]).toBeUndefined();
    expect(validateBook(answered)).toEqual({ valid: true, errors: [] });
  });

  it("stops the check asking, and keeps its result and the summary as they were", () => {
    const before = runBookChecks({ book, lines, taxData });
    const after = runBookChecks({ book: answered, lines, taxData });
    const result = after.results.find((entry) => entry.id === ID);

    expect(result.result).toBe("warn");
    expect(result.answered).toEqual(ANSWER);
    expect(result.answerCleared).toBeUndefined();
    expect(after.summary).toEqual(before.summary);
    expect(checksAsking(before.results).map((entry) => entry.id)).toContain(ID);
    expect(checksAsking(after.results).map((entry) => entry.id)).not.toContain(ID);
    expect(checksAsking(after.results)).toHaveLength(checksAsking(before.results).length - 1);
  });

  it("holds when a line the check does not name changes", () => {
    const other = lines.find((line) => line.sourceJournalID === "sales");
    const changed = withLine(lines, other.entryNumber, { detailComment: other.detailComment + " (renamed)" });
    expect(resultOf(answered, changed).answered).toEqual(ANSWER);
  });

  it("holds when a line behind the check is the same but its fields arrive in another order", () => {
    const reordered = lines.map((line) => (line.entryNumber === "TXN-0197" ? Object.fromEntries(Object.entries(line).reverse()) : line));
    expect(resultOf(answered, reordered).answered).toEqual(ANSWER);
  });

  it("clears when a line behind the check changes, and the check asks again", () => {
    const changed = withLine(lines, "TXN-0197", { amount: 3500 });
    const result = resultOf(answered, changed);

    expect(result.result).toBe("warn");
    expect(result.answered).toBeUndefined();
    expect(result.answerCleared).toEqual({ answeredOn: "2026-04-12" });
    expect(checksAsking(runBookChecks({ book: answered, lines: changed, taxData }).results).map((entry) => entry.id)).toContain(ID);
  });

  it("clears when a new line joins the check's offenders", () => {
    const second = { ...lines.find((line) => line.entryNumber === "TXN-0197"), entryNumber: "TXN-9197", postingDate: "2025-08-01" };
    const result = resultOf(answered, lines.concat([second]));
    expect(result.actual).toBe(2);
    expect(result.answerCleared).toEqual({ answeredOn: "2026-04-12" });
  });

  it("is read back from book.toml, its day a TOML date, and still holds", () => {
    const reread = parseTOML(canonicalBookToml(answered));
    expect(reread[CHECK_ANSWERS_FIELD][0].answeredOn).toBeInstanceOf(Date);
    expect(resultOf(reread, lines).answered).toEqual(ANSWER);
  });

  it("replaces an earlier answer to the same check, and an answer with no note carries none", () => {
    const again = answerCheck({ book: answered, lines, taxData }, ID, { answeredOn: "2026-05-01" });
    expect(again[CHECK_ANSWERS_FIELD]).toHaveLength(1);
    expect(resultOf(again, lines).answered).toEqual({ answeredOn: "2026-05-01" });
  });

  it("is withdrawn, and the check asks again", () => {
    const withdrawn = withdrawCheckAnswer(answered, ID);
    expect(withdrawn[CHECK_ANSWERS_FIELD]).toBeUndefined();
    expect(resultOf(withdrawn, lines).answered).toBeUndefined();
    expect(answered[CHECK_ANSWERS_FIELD]).toHaveLength(1);
  });

  it("is not carried into the next year by a roll forward", () => {
    const rateData = parseTOML(readFileSync(resolve(ROOT, "app", "data", "ltd-2027.toml"), "utf8"));
    expect(rollForward(answered, lines, rateData).book[CHECK_ANSWERS_FIELD]).toBeUndefined();
  });
});

describe("an answer the engine refuses", () => {
  it("to a check the book does not run", () => {
    expect(() => answerCheck({ book, lines, taxData }, "book-no-such-check", ANSWER)).toThrow(
      'This book runs no check called "book-no-such-check"',
    );
  });

  it("to a check that passes", () => {
    expect(resultOf(book, lines, "book-empty-detail").result).toBe("pass");
    expect(() => answerCheck({ book, lines, taxData }, "book-empty-detail", ANSWER)).toThrow(
      'The check "book-empty-detail" passes, so it has nothing to answer',
    );
  });

  it("with no day, or a day that is not YYYY-MM-DD", () => {
    expect(() => answerCheck({ book, lines, taxData }, ID, { note: "Checked" })).toThrow("answeredOn must be a day");
    expect(() => answerCheck({ book, lines, taxData }, ID, { answeredOn: "12 April" })).toThrow("answeredOn must be a day");
  });
});
