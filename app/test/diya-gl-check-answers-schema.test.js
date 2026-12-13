// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-check-answers-schema.test.js — the owner's answers to the book's
// checks, as the book schema declares them and the canonical book.toml form
// writes them. Precision Code Ltd's year to 31 March 2026, as a diya-gl/4 book.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { migrateToV4 } from "../lib/diya-gl-v4.js";
import { validateBook } from "../lib/diya-gl-schema.js";
import { canonicalBookToml } from "../lib/diya-gl-canonical.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const example = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd", "full"));
const { book } = migrateToV4(example.book, example.lines);

const FIELD = "diya-gl:checkAnswers";
const ANSWER = {
  checkId: "book-vat-threshold",
  answeredOn: "2026-04-12",
  note: "Registration applied for on 3 April.",
  linesBehind: "9f2c5d0a4b7e1c3f8a6d2e5b0c9f4a7d1e3b6c8f2a5d9e0b4c7f1a3d6e8b2c5f",
};
const withAnswers = (...answers) => ({ ...book, [FIELD]: answers });

describe("the answers to a book's checks", () => {
  it("are a book field the v4 schema accepts, with or without a note", () => {
    const { note, ...noNote } = ANSWER;
    expect(note).toBe("Registration applied for on 3 April.");
    expect(validateBook(withAnswers(ANSWER))).toEqual({ valid: true, errors: [] });
    expect(validateBook(withAnswers(noNote))).toEqual({ valid: true, errors: [] });
  });

  it("refuse an answer with no check, no day, a digest that is not SHA-256 hex, or a field the schema does not name", () => {
    const { checkId, ...noCheck } = ANSWER;
    const { answeredOn, ...noDay } = ANSWER;
    expect(checkId).toBe("book-vat-threshold");
    expect(answeredOn).toBe("2026-04-12");
    expect(validateBook(withAnswers(noCheck)).valid).toBe(false);
    expect(validateBook(withAnswers(noDay)).valid).toBe(false);
    expect(validateBook(withAnswers({ ...ANSWER, linesBehind: "abc" })).valid).toBe(false);
    expect(validateBook(withAnswers({ ...ANSWER, linesBehind: ANSWER.linesBehind.toUpperCase() })).valid).toBe(false);
    expect(validateBook(withAnswers({ ...ANSWER, answeredBy: "the owner" })).valid).toBe(false);
  });

  it("are written to book.toml as one table per answer, and read back unchanged", () => {
    const toml = canonicalBookToml(withAnswers(ANSWER));
    expect(toml).toContain('[["diya-gl:checkAnswers"]]\ncheckId = "book-vat-threshold"\nansweredOn = 2026-04-12\n');
    const [read] = parseTOML(toml)[FIELD];
    expect({ ...read, answeredOn: new Date(read.answeredOn).toISOString().slice(0, 10) }).toEqual(ANSWER);
  });
});
