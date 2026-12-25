// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-portable-history.js — a book's saved versions as one file, and as a
// .diya-gl-history/ folder beside the book. The versions file is what an
// account hands out and takes back; the folder and a git repository are the
// two forms it takes on a person's computer. Each version holds its book.toml
// and lines.jsonl as the canonical text, so a version written out and read
// back is the same bytes. Nothing here touches the disk: the folder and git work on
// disk is in diya-gl-portable-history-files.js.

import { canonicalBookToml, canonicalLinesJsonl } from "./diya-gl-canonical.js";
import { HISTORY_FIELD } from "./diya-gl-history.js";
import { parseDiyaGlData } from "./diya-gl-loader.js";
import { validateBook, validateLines } from "./diya-gl-schema.js";

export const HISTORY_FILE_FORMAT = "diya-gl-history";
export const HISTORY_FILE_VERSION = 1;
export const HISTORY_FOLDER = ".diya-gl-history";
export const HISTORY_INDEX = `${HISTORY_FOLDER}/versions.json`;
export const HAND_EDIT_MESSAGE = "Changed by hand";

const VERSION_FIELDS = ["version", "savedAt", "savedBy", "message", "bookToml", "linesJsonl"];

/**
 * One version from a parsed book and its lines, written canonically.
 * @param {Object} options
 * @param {Object} options.book
 * @param {Array} options.lines
 * @param {string} options.savedAt - ISO 8601 instant
 * @param {string} [options.savedBy]
 * @param {string} [options.message] - defaults to the reasons of the history events it adds to previousBook
 * @param {Object} [options.previousBook]
 * @returns {{savedAt: string, savedBy?: string, message: string, bookToml: string, linesJsonl: string}}
 */
export function versionOf({ book, lines, savedAt, savedBy, message, previousBook }) {
  if (!isInstant(savedAt)) throw new Error(`A version needs savedAt as an ISO 8601 instant, got ${JSON.stringify(savedAt)}`);
  const version = {
    savedAt,
    message: message ?? versionMessage(previousBook, book),
    bookToml: canonicalBookToml(book),
    linesJsonl: canonicalLinesJsonl(lines, book),
  };
  if (savedBy) version.savedBy = savedBy;
  return version;
}

/**
 * What a version changed, from the book's own history: the reason of each
 * event it adds after previousBook's last, or else each event's op. A
 * version that adds no event is named by its number in the caller.
 * @param {Object} [previousBook]
 * @param {Object} book
 * @returns {string}
 */
export function versionMessage(previousBook, book) {
  const lastSeq = previousBook?.[HISTORY_FIELD]?.at(-1)?.seq ?? 0;
  const added = (book?.[HISTORY_FIELD] ?? []).filter((event) => event.seq > lastSeq);
  const parts = [];
  for (const event of added) {
    const part = event.reason || event.op;
    if (part && !parts.includes(part)) parts.push(part);
  }
  return parts.join("; ");
}

function isInstant(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(value);
}

function numbered(versions) {
  return versions.map((version, index) => {
    const entry = { version: index + 1 };
    for (const field of VERSION_FIELDS.slice(1)) if (version[field] !== undefined) entry[field] = version[field];
    if (!entry.message) entry.message = `Version ${entry.version}`;
    return entry;
  });
}

/**
 * Check one version's two files: they parse, the book and lines validate.
 * @returns {{book: Object, lines: Array}}
 */
export function bookOfVersion(version) {
  const label = `Version ${version.version ?? "?"}`;
  if (typeof version.bookToml !== "string" || typeof version.linesJsonl !== "string") {
    throw new Error(`${label} needs bookToml and linesJsonl as text`);
  }
  let parsed;
  try {
    parsed = parseDiyaGlData(version.bookToml, version.linesJsonl);
  } catch (cause) {
    throw new Error(`${label} does not read as a book: ${cause.message}`);
  }
  const bookCheck = validateBook(parsed.book);
  if (!bookCheck.valid) throw new Error(`${label} is not a valid book: ${bookCheck.errors.slice(0, 5).join("; ")}`);
  const lineCheck = validateLines(parsed.lines, parsed.book);
  if (!lineCheck.valid) throw new Error(`${label} has invalid lines: ${lineCheck.errors.slice(0, 5).join("; ")}`);
  return parsed;
}

// A value in a form two copies compare equal in: a Date as its ISO text,
// object keys sorted.
function comparable(value) {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(comparable);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, comparable(value[key])]),
    );
  }
  return value;
}
const sameEvent = (a, b) => JSON.stringify(comparable(a)) === JSON.stringify(comparable(b));

/**
 * Refuse versions that do not follow on from one another: a version saved
 * before the one ahead of it, a book history that does not count its events
 * 1, 2, 3 in the order they were made, or a version whose history does not
 * keep every event of the version before it unchanged. The history only
 * grows, so any of these means a version was reordered or its history
 * edited.
 * @param {Array} versions - numbered, oldest first
 * @param {Array<{book: Object}>} books - each version's parsed book, in the same order
 */
function refuseBrokenSequence(versions, books) {
  let previousEvents = [];
  versions.forEach((version, index) => {
    const label = `Version ${version.version}`;
    if (index > 0 && Date.parse(version.savedAt) < Date.parse(versions[index - 1].savedAt)) {
      throw new Error(
        `${label} is saved at ${version.savedAt}, before version ${versions[index - 1].version} at ${versions[index - 1].savedAt}`,
      );
    }
    const events = books[index].book?.[HISTORY_FIELD] ?? [];
    events.forEach((event, at) => {
      if (event.seq !== at + 1) throw new Error(`${label}'s history has event ${event.seq} where ${at + 1} is next`);
      if (at > 0 && String(event.at) < String(events[at - 1].at)) {
        throw new Error(`${label}'s history has event ${event.seq} made at ${event.at}, before event ${events[at - 1].seq}`);
      }
    });
    if (events.length < previousEvents.length) {
      throw new Error(`${label}'s history holds ${events.length} events, fewer than the ${previousEvents.length} of the version before`);
    }
    const changed = previousEvents.findIndex((event, at) => !sameEvent(event, events[at]));
    if (changed >= 0) throw new Error(`${label}'s history changes event ${previousEvents[changed].seq} of the version before`);
    previousEvents = events;
  });
}

/**
 * The versions as the one file an account gives and takes, oldest first,
 * numbered from 1.
 * @param {Array} versions - from versionOf, oldest first
 * @returns {string} JSON, two-space indented, newline-terminated
 */
export function writeHistoryFile(versions) {
  if (!Array.isArray(versions) || versions.length === 0) throw new Error("A versions file needs at least one version");
  const entries = numbered(versions);
  refuseBrokenSequence(entries, entries.map(bookOfVersion));
  return JSON.stringify({ format: HISTORY_FILE_FORMAT, version: HISTORY_FILE_VERSION, versions: entries }, null, 2) + "\n";
}

/**
 * Read a versions file back: its format, each version's number in order,
 * savedAt, and each version's two files as a valid book.
 * @param {string} text
 * @returns {Array} the versions, oldest first
 */
export function readHistoryFile(text) {
  let document;
  try {
    document = JSON.parse(text);
  } catch (cause) {
    throw new Error(`The versions file does not parse as JSON (${cause.message})`);
  }
  if (document?.format !== HISTORY_FILE_FORMAT) {
    throw new Error(`The versions file has "format": ${JSON.stringify(document?.format)}, expected "${HISTORY_FILE_FORMAT}"`);
  }
  if (document.version !== HISTORY_FILE_VERSION) {
    throw new Error(`The versions file has "version": ${JSON.stringify(document.version)}, expected ${HISTORY_FILE_VERSION}`);
  }
  if (!Array.isArray(document.versions) || document.versions.length === 0) throw new Error("The versions file holds no versions");
  const books = document.versions.map((version, index) => {
    if (version.version !== index + 1) {
      throw new Error(
        `The versions file numbers its versions from 1 in order: entry ${index + 1} is version ${JSON.stringify(version.version)}`,
      );
    }
    if (!isInstant(version.savedAt)) throw new Error(`Version ${version.version} needs savedAt as an ISO 8601 instant`);
    return bookOfVersion(version);
  });
  refuseBrokenSequence(document.versions, books);
  return document.versions;
}

/**
 * The files of a book folder carrying its versions: book.toml and
 * lines.jsonl as the latest version, and under .diya-gl-history/ the index
 * and each version's two files in a folder named by its number.
 * @param {Array} versions - oldest first
 * @returns {Object<string, string>} path to text
 */
export function historyFolderFiles(versions) {
  const entries = numbered(versions);
  refuseBrokenSequence(entries, entries.map(bookOfVersion));
  const latest = entries.at(-1);
  const files = { "book.toml": latest.bookToml, "lines.jsonl": latest.linesJsonl };
  const index = entries.map(({ bookToml, linesJsonl, ...meta }) => ({ ...meta, folder: versionFolder(meta.version) }));
  files[HISTORY_INDEX] = JSON.stringify({ format: HISTORY_FILE_FORMAT, version: HISTORY_FILE_VERSION, versions: index }, null, 2) + "\n";
  for (const entry of entries) {
    files[`${HISTORY_FOLDER}/${versionFolder(entry.version)}/book.toml`] = entry.bookToml;
    files[`${HISTORY_FOLDER}/${versionFolder(entry.version)}/lines.jsonl`] = entry.linesJsonl;
  }
  return files;
}

/** @returns {string} the folder a version's files sit in: 0001, 0002, ... */
export function versionFolder(number) {
  return String(number).padStart(4, "0");
}

const canonicalText = ({ book, lines }) => ({ bookToml: canonicalBookToml(book), linesJsonl: canonicalLinesJsonl(lines, book) });
const sameText = (a, b) => a.bookToml === b.bookToml && a.linesJsonl === b.linesJsonl;

/**
 * The versions a book folder carries. When book.toml or lines.jsonl differ
 * from the latest version, the folder was changed by hand since, and that
 * change becomes one more version.
 * @param {(path: string) => string | null} readFile - a folder-relative path to its text, null when absent
 * @param {{handEditAt: string, handEditBy?: string}} options - when and by whom a hand edit is recorded
 * @returns {{versions: Array, handEdit: boolean}}
 */
export function versionsFromFolderFiles(readFile, { handEditAt, handEditBy } = {}) {
  const indexText = readFile(HISTORY_INDEX);
  const versions = [];
  if (indexText !== null) {
    const index = JSON.parse(indexText);
    if (index.format !== HISTORY_FILE_FORMAT) throw new Error(`${HISTORY_INDEX} has "format": ${JSON.stringify(index.format)}`);
    for (const meta of index.versions) {
      const folder = `${HISTORY_FOLDER}/${meta.folder ?? versionFolder(meta.version)}`;
      const bookToml = readFile(`${folder}/book.toml`);
      const linesJsonl = readFile(`${folder}/lines.jsonl`);
      if (bookToml === null || linesJsonl === null) throw new Error(`${folder} is missing book.toml or lines.jsonl`);
      const { folder: _folder, ...rest } = meta;
      versions.push({ ...rest, bookToml, linesJsonl });
    }
  }
  const bookToml = readFile("book.toml");
  const linesJsonl = readFile("lines.jsonl");
  if (bookToml === null || linesJsonl === null) {
    if (versions.length === 0) throw new Error("The folder holds no book.toml and lines.jsonl, and no versions");
    return { versions: numbered(versions), handEdit: false };
  }
  const latest = versions.at(-1);
  const current = parseDiyaGlData(bookToml, linesJsonl);
  const canonical = canonicalText(current);
  // The latest version may be in an earlier format than the engine writes, so
  // the two are compared as the engine reads them.
  const saved = latest && parseDiyaGlData(latest.bookToml, latest.linesJsonl);
  const changed = !saved || !sameText(canonicalText(saved), canonical);
  if (changed) {
    if (!isInstant(handEditAt))
      throw new Error("The folder was changed since its last version; recording it needs the time as an ISO 8601 instant");
    const message = saved ? versionMessage(saved.book, current.book) || HAND_EDIT_MESSAGE : versionMessage(undefined, current.book);
    versions.push({ savedAt: handEditAt, ...(handEditBy ? { savedBy: handEditBy } : {}), message, ...canonical });
  }
  return { versions: numbered(versions), handEdit: changed };
}
