#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// attach.js — attach a source document to a line of a book folder: the file
// is copied beside the book under documents/, the line lists it, and the
// book's history records the attachment with who made it (--by).
//
// Usage:
//   node app/bin/attach.js my-book --entry TXN-0014 --file ~/Downloads/shell-receipt.jpg --by "Sam Ledger" [--kind receipt] [--reason "..."]
//   node app/bin/attach.js my-book --folder ~/Documents/invoices --by "Sam Ledger" [--kind invoice] [--reason "..."]
//   node app/bin/attach.js my-book --list [--entry TXN-0014]
//
// --list prints the documents by entry and names any file the folder is
// missing or holds with other bytes. --folder copies every file in a folder
// beside the book, reads each one's invoice fields and attaches each one
// that matches a sale or purchase line.

import { existsSync, readFileSync } from "fs";
import { basename, join, resolve } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { DOCUMENT_KINDS, documentsByEntry } from "../lib/diya-gl-documents.js";
import { documentFromBytes, readDocumentFolder, verifyDocuments, writeDocumentFiles } from "../lib/diya-gl-documents-files.js";
import { planDocumentImport } from "../lib/document-import.js";
import { editBookDirectory, planBookDirectoryEdit, writeBookDirectory } from "./edit.js";
import { exitWithUsageOnHelp } from "../lib/cli-help.js";

const USAGE = [
  "Usage: diya-gl attach <book directory> --entry <entryNumber> --file <path> --by <name> [--kind <kind>] [--reason <text>]",
  "       diya-gl attach <book directory> --folder <folder> --by <name> [--kind <kind>] [--reason <text>]",
  "       diya-gl attach <book directory> --list [--entry <entryNumber>]",
  `Kinds: ${DOCUMENT_KINDS.join(", ")}`,
  "Answers: How do I keep a receipt with its entry? Attach the invoices in a folder. Which entries have their documents?",
].join("\n");

const VALUE_FLAGS = {
  "--entry": "entryNumber",
  "--file": "file",
  "--folder": "folder",
  "--by": "by",
  "--kind": "kind",
  "--reason": "reason",
};

export function parseArgs(argv) {
  const args = argv.slice(2);
  const options = {};
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--list") {
      options.list = true;
      continue;
    }
    if (!arg.startsWith("--")) {
      if (options.data !== undefined) throw new Error(`One book directory only, got ${options.data} and ${arg}. ${USAGE}`);
      options.data = arg;
      continue;
    }
    const name = VALUE_FLAGS[arg];
    if (!name) throw new Error(`Unknown argument ${arg}. ${USAGE}`);
    const value = args[i + 1];
    if (value === undefined || value.startsWith("--")) throw new Error(`${arg} needs a value. ${USAGE}`);
    options[name] = value;
    i++;
  }
  if (options.data === undefined) throw new Error(`A book directory is required. ${USAGE}`);
  if (options.list) return options;
  if (options.folder !== undefined) {
    if (options.by === undefined) throw new Error(`--by is required. ${USAGE}`);
    return options;
  }
  for (const [flag, name] of [
    ["--entry", "entryNumber"],
    ["--file", "file"],
    ["--by", "by"],
  ]) {
    if (options[name] === undefined) throw new Error(`${flag} is required. ${USAGE}`);
  }
  return options;
}

/**
 * Copy the file beside the book under documents/ and attach it to the line,
 * recorded in the history. The attachment is made and checked first, so a
 * refused one writes nothing; then the file, then the book that lists it.
 * @param {{data: string, entryNumber: string, file: string, by: string, kind?: string, reason?: string, today?: string}} options
 * @returns {{document: Object, event: Object|undefined}}
 */
export function attachToBookDirectory({ data, entryNumber, file, by, kind, reason, today = new Date().toISOString().slice(0, 10) }) {
  if (!existsSync(file)) throw new Error(`${file} does not exist`);
  const bytes = readFileSync(file);
  const document = documentFromBytes(bytes, { name: basename(file), kind, attachedDate: today });
  const plan = planBookDirectoryEdit({ data, edit: "attachDocument", params: { entryNumber, document }, by, reason });
  writeDocumentFiles(resolve(data), { [document.file]: bytes });
  writeBookDirectory(plan);
  return { document, event: plan.event };
}

/**
 * Copy every file in a folder beside the book under documents/, read each
 * one's invoice fields, and attach each one that matches a sale or purchase
 * line, one history event each. A document a line already lists is left as
 * it is; the unmatched ones stay beside the book for an attachment by hand.
 * @param {{data: string, folder: string, by: string, kind?: string, reason?: string, today?: string}} options
 * @returns {Promise<{attached: Array, unmatched: Array, alreadyAttached: Array}>}
 */
export async function importFolderToBookDirectory({ data, folder, by, kind, reason, today = new Date().toISOString().slice(0, 10) }) {
  const dir = resolve(data);
  for (const name of ["book.toml", "lines.jsonl"]) {
    if (!existsSync(join(dir, name))) throw new Error(`${data} holds no ${name}`);
  }
  const { lines } = loadDiyaGlData(dir);
  const plan = await planDocumentImport(lines, readDocumentFolder(resolve(folder)), { kind, attachedDate: today });
  writeDocumentFiles(dir, plan.files);
  for (const { entryNumber, document } of plan.attached) {
    editBookDirectory({ data, edit: "attachDocument", params: { entryNumber, document }, by, reason });
  }
  return { attached: plan.attached, unmatched: plan.unmatched, alreadyAttached: plan.alreadyAttached };
}

/**
 * The documents by entry in a book folder, with each listed file the folder
 * is missing or holds with other bytes.
 * @param {{data: string, entryNumber?: string}} options
 * @returns {{entries: Array, problems: Array}}
 */
export function listBookDirectory({ data, entryNumber }) {
  const dir = resolve(data);
  for (const name of ["book.toml", "lines.jsonl"]) {
    if (!existsSync(join(dir, name))) throw new Error(`${data} holds no ${name}`);
  }
  const { lines } = loadDiyaGlData(dir);
  return { entries: documentsByEntry(lines, { entryNumber }), problems: verifyDocuments(dir, lines) };
}

async function main() {
  exitWithUsageOnHelp(process.argv, USAGE);
  const options = parseArgs(process.argv);
  if (options.folder !== undefined) {
    const { attached, unmatched, alreadyAttached } = await importFolderToBookDirectory(options);
    for (const one of attached) console.log(`${one.document.file} attached to ${one.entryNumber} (by ${one.matchedBy})`);
    for (const one of alreadyAttached) console.log(`${one.document.file} is already attached to ${one.entryNumbers.join(", ")}`);
    for (const one of unmatched) {
      const candidates = one.candidates.length > 0 ? `; candidates ${one.candidates.join(", ")}` : "";
      console.log(`${one.document.file} matches no line: ${JSON.stringify(one.fields)}${candidates}`);
    }
    return;
  }
  if (options.list) {
    const { entries, problems } = listBookDirectory(options);
    if (entries.length === 0) console.log("No entry lists a document.");
    for (const entry of entries) {
      console.log(`${entry.entryNumber} ${entry.postingDate} ${entry.detailComment ?? ""} ${entry.amount}`.trim());
      for (const document of entry.documents) console.log(`  ${document.file} (${document.kind ?? document.mediaType})`);
    }
    for (const problem of problems) console.log(`${problem.entryNumber}: ${problem.file} is ${problem.problem}`);
    if (problems.length > 0) process.exitCode = 1;
    return;
  }
  const { document, event } = attachToBookDirectory(options);
  console.log(`${document.file} attached to ${options.entryNumber}, recorded as event ${event.seq} by ${event.by}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
