// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-portable-history-files.js — a book's versions on disk: written into
// and read from a book folder's .diya-gl-history/, or committed into and read
// from a git repository, one commit for each version. Node only (fs and the
// git command); the versions themselves come from diya-gl-portable-history.js.

import { execFileSync } from "child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "fs";
import { dirname, join, resolve } from "path";
import { historyFolderFiles, versionsFromFolderFiles } from "./diya-gl-portable-history.js";

const BOOK_FILES = ["book.toml", "lines.jsonl"];

// The git settings every call carries, so a person's own hooks, signing or
// identity never change what lands: each commit's author and date are the
// version's own.
const GIT_FLAGS = ["-c", "core.hooksPath=/dev/null", "-c", "commit.gpgsign=false", "-c", "core.autocrlf=false"];
const UNKNOWN_AUTHOR = "diya-gl";

function git(dir, args, env = {}) {
  return execFileSync("git", [...GIT_FLAGS, "-C", dir, ...args], {
    encoding: "utf8",
    env: { ...process.env, ...env },
    maxBuffer: 256 * 1024 * 1024,
  });
}

function hasCommits(root) {
  try {
    git(root, ["rev-parse", "--verify", "-q", "HEAD"]);
    return true;
  } catch {
    return false;
  }
}

// git prints an author date with its offset; a version's savedAt is UTC.
function utcInstant(date) {
  return new Date(date).toISOString().replace(".000Z", "Z");
}

function isEmptyFolder(dir) {
  return !existsSync(dir) || readdirSync(dir).length === 0;
}

/**
 * Write the versions into a book folder: book.toml and lines.jsonl as the
 * latest version, every version under .diya-gl-history/.
 * @param {string} dir
 * @param {Array} versions - oldest first
 * @returns {string[]} the folder-relative paths written
 */
export function writeHistoryFolder(dir, versions) {
  const files = historyFolderFiles(versions);
  for (const [path, text] of Object.entries(files)) {
    const target = join(dir, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, text);
  }
  return Object.keys(files);
}

/**
 * Read the versions a book folder carries; a change made by hand since the
 * last version becomes one more version.
 * @param {string} dir
 * @param {{handEditAt: string, handEditBy?: string}} options
 * @returns {{versions: Array, handEdit: boolean}}
 */
export function readHistoryFolder(dir, options = {}) {
  return versionsFromFolderFiles((path) => {
    const target = join(dir, path);
    return existsSync(target) ? readFileSync(target, "utf8") : null;
  }, options);
}

/**
 * Commit the versions into a new git repository, or an empty folder made
 * one: one commit for each version, oldest first, with the version's saver as
 * the author, its savedAt as the dates and its message as the message.
 * @param {string} dir - absent, empty, or a git repository with no commits
 * @param {Array} versions - oldest first, numbered
 * @returns {string[]} the commit ids, oldest first
 */
export function writeHistoryGit(dir, versions) {
  const root = resolve(dir);
  const fresh = isEmptyFolder(root);
  const isRepository = existsSync(join(root, ".git"));
  if (!fresh && !(isRepository && readdirSync(root).length === 1)) {
    throw new Error(`${dir} is not empty: a book's versions go into a new git repository or an empty folder`);
  }
  mkdirSync(root, { recursive: true });
  if (!isRepository) git(root, ["init", "-q"]);
  if (hasCommits(root)) throw new Error(`${dir} already has commits: a book's versions go into a repository with none`);
  return commitVersions(root, versions);
}

function commitVersions(root, versions) {
  const ids = [];
  for (const version of versions) {
    writeFileSync(join(root, "book.toml"), version.bookToml);
    writeFileSync(join(root, "lines.jsonl"), version.linesJsonl);
    git(root, ["add", "--", ...BOOK_FILES]);
    const name = version.savedBy || UNKNOWN_AUTHOR;
    const env = {
      GIT_AUTHOR_NAME: name,
      GIT_AUTHOR_EMAIL: "",
      GIT_AUTHOR_DATE: version.savedAt,
      GIT_COMMITTER_NAME: name,
      GIT_COMMITTER_EMAIL: "",
      GIT_COMMITTER_DATE: version.savedAt,
    };
    git(root, ["commit", "-q", "--allow-empty", "--allow-empty-message", "-m", version.message ?? ""], env);
    ids.push(git(root, ["rev-parse", "HEAD"]).trim());
  }
  return ids;
}

/**
 * The versions a git repository holds for the book in a folder of it: each
 * commit that changed book.toml or lines.jsonl there, oldest first, its
 * author as the saver, its author date as savedAt and its message as the
 * message. A commit whose two files do not read as a book is refused.
 * @param {string} dir - the book folder, the repository's root or a folder in it
 * @returns {Array} the versions, oldest first, numbered from 1
 */
export function readHistoryGit(dir) {
  const root = resolve(dir);
  const prefix = git(root, ["rev-parse", "--show-prefix"]).trim();
  const paths = BOOK_FILES.map((file) => `${prefix}${file}`);
  // A pathspec is relative to the folder git runs in; a show path to the root.
  const log = git(root, ["log", "--reverse", "--format=%H%x00%an%x00%aI%x00%B%x1e", "--", ...BOOK_FILES]);
  const versions = [];
  for (const record of log.split("\x1e")) {
    const trimmed = record.replace(/^\n/, "");
    if (!trimmed.trim()) continue;
    const [id, author, date, ...body] = trimmed.split("\x00");
    const show = (path) => {
      try {
        return git(root, ["show", `${id}:${path}`]);
      } catch {
        throw new Error(`Commit ${id.slice(0, 12)} holds no ${path}, so it is not a version of the book`);
      }
    };
    const version = {
      version: versions.length + 1,
      savedAt: utcInstant(date),
      message: body.join("\x00").replace(/\n+$/, ""),
      bookToml: show(paths[0]),
      linesJsonl: show(paths[1]),
    };
    if (author && author !== UNKNOWN_AUTHOR) version.savedBy = author;
    versions.push(version);
  }
  if (versions.length === 0) throw new Error(`${dir} has no commit that holds ${paths.join(" and ")}`);
  return versions;
}
