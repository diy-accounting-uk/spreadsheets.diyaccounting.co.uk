#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// history.js — move a book's saved versions between the one versions file an
// account gives and takes, and a git repository or a .diya-gl-history/ folder
// on this computer. No sign-in: the person downloads and uploads the file.
//
// Usage:
//   node app/bin/history.js export versions.json --to my-book [--git]
//   node app/bin/history.js import my-book --out versions.json [--git] [--by "Sam Ledger"]
//   node app/bin/history.js record my-book --by "Sam Ledger" [--message "Bank fees added"]
//
// export writes every version into my-book: with --git, one commit for each
// version in a new repository; without it, book.toml and lines.jsonl as the
// latest version and every version under .diya-gl-history/. import reads them
// back into one file; a folder changed by hand since its last version gets one
// more version, by --by. record keeps the folder's current book as a version.

import { readFileSync, writeFileSync } from "fs";
import { resolve } from "path";
import { fileURLToPath } from "url";
import { readHistoryFile, writeHistoryFile } from "../lib/diya-gl-portable-history.js";
import { readHistoryFolder, readHistoryGit, writeHistoryFolder, writeHistoryGit } from "../lib/diya-gl-portable-history-files.js";
import { exitWithUsageOnHelp } from "../lib/cli-help.js";

const USAGE = [
  "Usage: diya-gl history export <versions file> --to <book directory> [--git]",
  "       diya-gl history import <book directory> --out <versions file> [--git] [--by <name>]",
  "       diya-gl history record <book directory> --by <name> [--message <text>]",
  "Answers: How do I keep my book's versions in git? How do I move a book and its history to or from my account?",
].join("\n");

const ACTIONS = ["export", "import", "record"];
const VALUE_FLAGS = { "--to": "to", "--out": "out", "--by": "by", "--message": "message" };

export function parseArgs(argv) {
  const [action, ...args] = argv.slice(2);
  if (!ACTIONS.includes(action)) throw new Error(`The first argument is one of ${ACTIONS.join(", ")}. ${USAGE}`);
  const options = { action };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--git") {
      options.git = true;
      continue;
    }
    if (!arg.startsWith("--")) {
      if (options.source !== undefined) throw new Error(`One source only, got ${options.source} and ${arg}. ${USAGE}`);
      options.source = arg;
      continue;
    }
    const name = VALUE_FLAGS[arg];
    if (!name) throw new Error(`Unknown argument ${arg}. ${USAGE}`);
    const value = args[i + 1];
    if (value === undefined || value.startsWith("--")) throw new Error(`${arg} needs a value. ${USAGE}`);
    options[name] = value;
    i++;
  }
  if (options.source === undefined)
    throw new Error(`${action} needs a ${action === "export" ? "versions file" : "book directory"}. ${USAGE}`);
  if (action === "export" && !options.to) throw new Error(`export needs --to <book directory>. ${USAGE}`);
  if (action === "import" && !options.out) throw new Error(`import needs --out <versions file>. ${USAGE}`);
  if (action === "record" && !options.by) throw new Error(`record needs --by <name>. ${USAGE}`);
  if (action === "record" && options.git)
    throw new Error(`record keeps a .diya-gl-history/ folder; in git, commit the book instead. ${USAGE}`);
  return options;
}

function now() {
  return new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
}

/** export: the versions file into a git repository or a book folder. */
export function exportHistory({ source, to, git }) {
  const versions = readHistoryFile(readFileSync(resolve(source), "utf8"));
  if (git) writeHistoryGit(resolve(to), versions);
  else writeHistoryFolder(resolve(to), versions);
  return versions;
}

/** import: a git repository or a book folder back into one versions file. */
export function importHistory({ source, out, git, by, at = now() }) {
  const { versions, handEdit } = git
    ? { versions: readHistoryGit(resolve(source)), handEdit: false }
    : readHistoryFolder(resolve(source), { handEditAt: at, handEditBy: by });
  writeFileSync(resolve(out), writeHistoryFile(versions));
  return { versions, handEdit };
}

/** record: the folder's current book kept as its next version, when it changed. */
export function recordHistory({ source, by, message, at = now() }) {
  const { versions, handEdit } = readHistoryFolder(resolve(source), { handEditAt: at, handEditBy: by });
  if (!handEdit) return { versions, recorded: false };
  if (message) versions[versions.length - 1].message = message;
  writeHistoryFolder(resolve(source), versions);
  return { versions, recorded: true };
}

function main() {
  exitWithUsageOnHelp(process.argv, USAGE);
  const options = parseArgs(process.argv);
  if (options.action === "export") {
    const versions = exportHistory(options);
    console.log(
      `${versions.length} version${versions.length === 1 ? "" : "s"} written to ${resolve(options.to)}${options.git ? " as git commits" : ""}`,
    );
  } else if (options.action === "import") {
    const { versions, handEdit } = importHistory(options);
    console.log(
      `${versions.length} version${versions.length === 1 ? "" : "s"} written to ${resolve(options.out)}${handEdit ? ", the last one the folder's change by hand" : ""}`,
    );
  } else {
    const { versions, recorded } = recordHistory(options);
    console.log(
      recorded ? `Version ${versions.length} recorded: ${versions.at(-1).message}` : `No change since version ${versions.length}`,
    );
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
