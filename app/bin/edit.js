#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// edit.js — make one named edit to a book folder and record it in the book's
// history: who made it (--by), the route (cli), the edit and its reason.
//
// Usage:
//   node app/bin/edit.js my-book --edit removeLine --params '{"entryNumber":"TXN-0014"}' --by "Sam Ledger" --reason "Invoice raised twice"
//
// The folder holds book.toml and lines.jsonl. The edit is any edit the MCP
// server's edit_lines takes. Both files are written back in their canonical
// form, the event appended to diya-gl:history at the end of book.toml, so a
// git commit of the folder shows the change and its event together.

import { existsSync, writeFileSync } from "fs";
import { join, resolve } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { canonicalBookToml, canonicalLinesJsonl } from "../lib/diya-gl-canonical.js";
import { validateBook, validateLines } from "../lib/diya-gl-schema.js";
import { HISTORY_FIELD } from "../lib/diya-gl-history.js";
import { EDIT_NAMES, runEdit } from "../lib/mcp/diya-gl-tools.js";
import { exitWithUsageOnHelp } from "../lib/cli-help.js";

const USAGE = [
  "Usage: diya-gl edit <book directory> --edit <name> --params <json> --by <name> [--reason <text>]",
  `Edits: ${EDIT_NAMES.join(", ")}`,
  "Answers: How do I change a line from the command line? How do I record who changed my book and why?",
].join("\n");

const FLAGS = { "--edit": "edit", "--params": "params", "--by": "by", "--reason": "reason" };

export function parseArgs(argv) {
  const args = argv.slice(2);
  const options = {};
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (!arg.startsWith("--")) {
      if (options.data !== undefined) throw new Error(`One book directory only, got ${options.data} and ${arg}. ${USAGE}`);
      options.data = arg;
      continue;
    }
    const name = FLAGS[arg];
    if (!name) throw new Error(`Unknown argument ${arg}. ${USAGE}`);
    const value = args[i + 1];
    if (value === undefined || value.startsWith("--")) throw new Error(`${arg} needs a value. ${USAGE}`);
    options[name] = value;
    i++;
  }
  for (const needed of ["data", "edit", "params", "by"]) {
    if (options[needed] === undefined) throw new Error(`${needed === "data" ? "A book directory" : `--${needed}`} is required. ${USAGE}`);
  }
  if (!EDIT_NAMES.includes(options.edit)) throw new Error(`Unknown edit "${options.edit}". ${USAGE}`);
  try {
    options.params = JSON.parse(options.params);
  } catch (error) {
    throw new Error(`--params is not JSON: ${error.message}`);
  }
  if (options.params === null || typeof options.params !== "object" || Array.isArray(options.params)) {
    throw new Error("--params is a JSON object of the edit's parameters");
  }
  return options;
}

/**
 * Make the edit on the folder's book in memory and check the result, writing
 * nothing. A refused edit throws here.
 * @param {{data: string, edit: string, params: Object, by: string, reason?: string}} options
 * @returns {{dir: string, book: Object, lines: Array, event: Object|undefined}}
 */
export function planBookDirectoryEdit({ data, edit, params, by, reason }) {
  const dir = resolve(data);
  for (const file of ["book.toml", "lines.jsonl"]) {
    if (!existsSync(join(dir, file))) throw new Error(`${data} holds no ${file}`);
  }
  const before = loadDiyaGlData(dir);
  const seqBefore = before.book[HISTORY_FIELD]?.at(-1)?.seq ?? 0;
  const { book, lines } = runEdit(edit, before.book, before.lines, params, { by, via: "cli", reason });
  const bookCheck = validateBook(book);
  if (!bookCheck.valid) throw new Error(`The edited book is not valid: ${bookCheck.errors.join("; ")}`);
  const lineCheck = validateLines(lines, book);
  if (!lineCheck.valid) throw new Error(`The edited lines are not valid: ${lineCheck.errors.slice(0, 20).join("; ")}`);
  const event = book[HISTORY_FIELD]?.at(-1);
  return { dir, book, lines, event: event && event.seq > seqBefore ? event : undefined };
}

/**
 * Write a planned edit's book and lines back to its folder.
 * @param {{dir: string, book: Object, lines: Array}} plan - from planBookDirectoryEdit
 */
export function writeBookDirectory({ dir, book, lines }) {
  writeFileSync(join(dir, "book.toml"), canonicalBookToml(book));
  writeFileSync(join(dir, "lines.jsonl"), canonicalLinesJsonl(lines, book));
}

/**
 * Make the edit on the folder's book and write both files back.
 * @param {{data: string, edit: string, params: Object, by: string, reason?: string}} options
 * @returns {{book: Object, lines: Array, event: Object|undefined}}
 */
export function editBookDirectory(options) {
  const plan = planBookDirectoryEdit(options);
  writeBookDirectory(plan);
  return { book: plan.book, lines: plan.lines, event: plan.event };
}

function main() {
  exitWithUsageOnHelp(process.argv, USAGE);
  const options = parseArgs(process.argv);
  const { event } = editBookDirectory(options);
  if (!event) {
    console.log(`${options.edit} changed nothing in ${resolve(options.data)}`);
    return;
  }
  const touched = (event.lines || []).map((line) => `${line.entryNumber} ${line.change}`);
  const paths = (event.book || []).map((change) => change.path);
  console.log(
    `${event.op} recorded as event ${event.seq} by ${event.by}${event.reason ? ` (${event.reason})` : ""}: ${[...touched, ...paths].join(", ")}`,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
