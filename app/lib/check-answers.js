// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// check-answers.js — the owner's answers to the book's checks
// (diya-gl:checkAnswers): "I have checked this", with the day and a note.
// An answer holds while the lines behind the check are as they were when it
// was given. The digest that pins them is the check's own result (actual and
// offenders) and every line its offenders name, so a changed line, a new
// offender or a moved figure clears the answer and the check asks again. An
// answer given before accounts went by their long codes was pinned with their
// numbers in it, so it is held to the same result and lines named so.

import { chartOfBook, numberOf } from "./account-codes.js";
import { sha256Hex } from "./diya-gl-import-log.js";
import { withAccountsRenamed } from "./diya-gl-v5.js";

export const CHECK_ANSWERS_FIELD = "diya-gl:checkAnswers";

function isoDay(value) {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return typeof value === "string" ? value.slice(0, 10) : undefined;
}

// JSON with every object's keys sorted, so two lines holding the same fields
// in a different order give the same digest.
function canonicalJson(value) {
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (Array.isArray(value)) return "[" + value.map(canonicalJson).join(",") + "]";
  if (value && typeof value === "object") {
    return (
      "{" +
      Object.keys(value)
        .filter((key) => value[key] !== undefined)
        .sort()
        .map((key) => JSON.stringify(key) + ":" + canonicalJson(value[key]))
        .join(",") +
      "}"
    );
  }
  return JSON.stringify(value === undefined ? null : value);
}

function namedEntryNumbers(offenders) {
  const named = new Set();
  for (const offender of offenders || []) {
    if (offender && typeof offender.entryNumber === "string") named.add(offender.entryNumber);
  }
  return named;
}

/**
 * The SHA-256 digest of what a check reported and of every line its
 * offenders name by entry number, as those lines stand now.
 * @param {Object} result - one result runBookChecks gives
 * @param {Array} lines - the book's lines
 * @returns {string} 64 lower-case hex digits
 */
export function linesBehindDigest(result, lines) {
  const named = namedEntryNumbers(result.offenders);
  const behind = lines
    .filter((line) => named.has(line.entryNumber))
    .slice()
    .sort((a, b) => (a.entryNumber < b.entryNumber ? -1 : a.entryNumber > b.entryNumber ? 1 : 0));
  return sha256Hex(canonicalJson({ checkId: result.id, actual: result.actual, offenders: result.offenders || [], lines: behind }));
}

// The fields of an offender that hold an account.
const OFFENDER_ACCOUNT_FIELDS = ["accountMainID", "account"];

// The digest of a result and its lines as an engine before diya-gl/5 took it.
function linesBehindDigestInNumbers(book, result, lines) {
  const chart = chartOfBook(book);
  const numbered = (id) => (chart && numberOf(chart, id)) ?? id;
  const offenders = (result.offenders || []).map((offender) => {
    const renamed = { ...offender };
    for (const field of OFFENDER_ACCOUNT_FIELDS) if (renamed[field] !== undefined) renamed[field] = numbered(renamed[field]);
    return renamed;
  });
  return linesBehindDigest({ ...result, offenders }, withAccountsRenamed({}, lines, numbered).lines);
}

/**
 * Marks each result that does not pass with the owner's answer to it:
 * `answered` while the answer holds, `answerCleared` when the lines behind
 * the check have changed since. A result that passes carries neither.
 * @param {Object} book
 * @param {Array} lines
 * @param {Array} results - runBookChecks's results, marked in place
 * @returns {Array} the same results
 */
export function markAnswers(book, lines, results) {
  const answers = (book && book[CHECK_ANSWERS_FIELD]) || [];
  if (answers.length === 0) return results;
  const byCheck = new Map(answers.map((answer) => [answer.checkId, answer]));
  for (const result of results) {
    const answer = byCheck.get(result.id);
    if (!answer || result.result === "pass") continue;
    const holds =
      answer.linesBehind === linesBehindDigest(result, lines) || answer.linesBehind === linesBehindDigestInNumbers(book, result, lines);
    if (holds) {
      result.answered = { answeredOn: isoDay(answer.answeredOn), ...(answer.note !== undefined && { note: answer.note }) };
    } else {
      result.answerCleared = { answeredOn: isoDay(answer.answeredOn) };
    }
  }
  return results;
}

/**
 * The results still asking: those that do not pass and are not answered.
 * @param {Array} results
 * @returns {Array}
 */
export function checksAsking(results) {
  return results.filter((result) => result.result !== "pass" && !result.answered);
}

/**
 * A new book holding the owner's answer to one check, in place of any
 * earlier answer to it.
 * @param {Object} book
 * @param {Array} lines
 * @param {Object} result - the check's current result, which does not pass
 * @param {{answeredOn: string, note?: string}} answer
 * @returns {Object}
 */
export function withCheckAnswer(book, lines, result, { answeredOn, note }) {
  const day = isoDay(answeredOn);
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error(`answeredOn must be a day, YYYY-MM-DD; got "${answeredOn}"`);
  if (note !== undefined && typeof note !== "string") throw new Error("A note must be text");
  const kept = ((book && book[CHECK_ANSWERS_FIELD]) || []).filter((entry) => entry.checkId !== result.id);
  const entry = {
    checkId: result.id,
    answeredOn: day,
    ...(note !== undefined && note.trim() !== "" && { note: note.trim() }),
    linesBehind: linesBehindDigest(result, lines),
  };
  return { ...book, [CHECK_ANSWERS_FIELD]: kept.concat([entry]) };
}

/**
 * A new book without the owner's answer to one check.
 * @param {Object} book
 * @param {string} checkId
 * @returns {Object}
 */
export function withdrawCheckAnswer(book, checkId) {
  const { [CHECK_ANSWERS_FIELD]: answers, ...rest } = book;
  const kept = (answers || []).filter((entry) => entry.checkId !== checkId);
  return kept.length > 0 ? { ...rest, [CHECK_ANSWERS_FIELD]: kept } : rest;
}
