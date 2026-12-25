// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// book-opens.js — whether a book opens again once it is saved, by the faults
// that the reader refuses it for (bookFaults), and the refusal of a change
// after which it would not. A person cannot undo a change in a book that
// does not open.

import { parse as parseTOML } from "smol-toml";
import { canonicalBookToml, canonicalLinesJsonl } from "./diya-gl-canonical.js";
import { MATCH_FIELD, findMatchFaults, takeItsMatchOffFirst } from "./diya-gl-match.js";
import { bookFaults, validateBook } from "./diya-gl-schema.js";

const FAULTS_NAMED = 5;

// The faults of a book as its files hold it. book.toml and lines.jsonl hold
// an amount to the penny and leave out a field that the schema does not know,
// which the single JSON file keeps, so a book is checked in both forms and a
// line with the fields of both. A line of asRead is taken as it stands: it
// came from the book before the change, which is as its file has it.
function faultsOnceSaved({ book, lines }, asRead = new Set()) {
  const inMemory = validateBook(book).errors;
  let saved;
  try {
    const written = (line) => ({ ...line, ...JSON.parse(canonicalLinesJsonl([line], book)) });
    saved = { book: parseTOML(canonicalBookToml(book)), lines: lines.map((line) => (asRead.has(line) ? line : written(line))) };
  } catch (error) {
    return inMemory.length > 0 ? inMemory : [error.message];
  }
  return [...new Set([...inMemory, ...bookFaults(saved.book, saved.lines)])];
}

// The payments whose matches the change breaks, each as it was before it, and the match to take off first.
function matchesToTakeOff(before, after) {
  const payments = new Set(findMatchFaults(after.lines, after.book).flatMap(({ bankLines }) => bankLines.map((line) => line.entryNumber)));
  return before.lines
    .filter((line) => payments.has(line.entryNumber))
    .map((line) => (line[MATCH_FIELD] ? takeItsMatchOffFirst(line) : `Give ${line.entryNumber} a match that agrees with the book.`));
}

function whatToDo(faults, before, after) {
  const said = [];
  if (faults.some((fault) => fault.startsWith("diya-gl:settlesEntry: "))) said.push(...matchesToTakeOff(before, after));
  if (faults.some((fault) => fault.startsWith("journal entry ")))
    said.push("The two sides of a journal entry change together: reverse the entry (reverseEntry) and enter it again (addJournalEntry).");
  if (faults.some((fault) => fault.includes(": diya-gl:dueDate "))) said.push("Change the due date first (setLineDueDate).");
  return said.length > 0 ? said : ["Put that right and make the change again."];
}

/** A change after which the saved book would not open. */
export class BookWouldNotOpenError extends Error {
  /**
   * @param {string} op - the change, by the name of its edit
   * @param {Array<string>} faults - the reader's words
   * @param {Array<string>} advice - what to do, in sentences
   */
  constructor(op, faults, advice) {
    const named = faults.slice(0, FAULTS_NAMED).join("; ");
    const more = faults.length > FAULTS_NAMED ? `; and ${faults.length - FAULTS_NAMED} more` : "";
    super(`${op} is refused, because the saved book would not open again: ${named}${more}. ${advice.join(" ")}`);
    this.name = "BookWouldNotOpenError";
    this.faults = faults;
    // The first fault and what to do, without the names of fields and edits, for a page to show.
    this.inPlainWords = `${faults[0].replace(/^diya-gl:\w+: /, "")}. ${advice.join(" ").replace(/ \(\w+\)/g, "")}`;
  }
}

/**
 * Refuse a change to a book that opens, after which it would not. A book
 * that does not open before the change is left to the change that mends it.
 * @param {{book: Object, lines: Array}} before
 * @param {{book: Object, lines: Array}} after
 * @param {string} op - the change, by the name of its edit
 * @throws {BookWouldNotOpenError}
 */
export function refuseIfItWouldNotOpen(before, after, op) {
  const faults = faultsOnceSaved(after, new Set(before.lines));
  if (faults.length === 0 || faultsOnceSaved(before).length > 0) return;
  throw new BookWouldNotOpenError(op, faults, whatToDo(faults, before, after));
}
