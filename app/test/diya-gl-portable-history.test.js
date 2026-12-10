// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-portable-history.test.js — a book's versions move between the one
// versions file an account gives and takes, a git repository with a commit
// for each version, and a .diya-gl-history/ folder, and come back as the same
// bytes. A folder changed by hand gains a version; a broken file is refused.

import { describe, it, expect } from "vitest";
import { execFileSync } from "child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { dirname, join, resolve } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { runEdit } from "../lib/mcp/diya-gl-tools.js";
import {
  HISTORY_FOLDER,
  HISTORY_INDEX,
  HAND_EDIT_MESSAGE,
  readHistoryFile,
  versionMessage,
  versionOf,
  writeHistoryFile,
} from "../lib/diya-gl-portable-history.js";
import { readHistoryFolder, readHistoryGit, writeHistoryFolder, writeHistoryGit } from "../lib/diya-gl-portable-history-files.js";
import { parseArgs } from "../bin/history.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..", "..");
const BOOK_DIR = resolve(ROOT, "examples", "brickwork-pro", "bst-nonvat");

function tempDir(prefix) {
  return mkdtempSync(join(tmpdir(), prefix));
}

// Three versions: the example book, a sale corrected with a reason, and a
// line removed with a reason.
function threeVersions() {
  const first = loadDiyaGlData(BOOK_DIR);
  const sale = first.lines.find((line) => line.sourceJournalID === "sales");
  const second = runEdit(
    "changeLineAmount",
    first.book,
    first.lines,
    { entryNumber: sale.entryNumber, newAmount: 123.45 },
    {
      by: "Sam Ledger",
      via: "cli",
      reason: "Invoice corrected",
    },
  );
  const purchase = first.lines.find((line) => line.sourceJournalID === "purchases");
  const third = runEdit(
    "removeLine",
    second.book,
    second.lines,
    { entryNumber: purchase.entryNumber },
    {
      by: "Ash Ledger",
      via: "cli",
      reason: "Entered twice",
    },
  );
  return [
    versionOf({ ...first, savedAt: "2026-01-02T09:00:00Z", savedBy: "Sam Ledger", message: "Opened the year" }),
    versionOf({ ...second, savedAt: "2026-01-03T10:30:00Z", savedBy: "Sam Ledger", previousBook: first.book }),
    versionOf({ ...third, savedAt: "2026-01-04T16:45:00Z", savedBy: "Ash Ledger", previousBook: second.book }),
  ];
}

describe("the versions file", () => {
  it("numbers the versions from 1, takes each message from the reasons of the events it adds, and reads back", () => {
    const text = writeHistoryFile(threeVersions());
    const versions = readHistoryFile(text);
    expect(versions.map((version) => [version.version, version.savedBy, version.message])).toEqual([
      [1, "Sam Ledger", "Opened the year"],
      [2, "Sam Ledger", "Invoice corrected"],
      [3, "Ash Ledger", "Entered twice"],
    ]);
    expect(writeHistoryFile(versions)).toBe(text);
  });

  it("names a version that adds no event by its number", () => {
    const { book, lines } = loadDiyaGlData(BOOK_DIR);
    const text = writeHistoryFile([versionOf({ book, lines, savedAt: "2026-01-02T09:00:00Z" })]);
    expect(readHistoryFile(text)[0].message).toBe("Version 1");
    expect(versionMessage(book, book)).toBe("");
  });

  it("refuses another format, versions out of order, a version without its time and a version that is not a book", () => {
    const text = writeHistoryFile(threeVersions());
    const document = JSON.parse(text);
    expect(() => readHistoryFile(JSON.stringify({ ...document, format: "diya-gl" }))).toThrow(/"format": "diya-gl"/);
    const swapped = { ...document, versions: [document.versions[1], document.versions[0], document.versions[2]] };
    expect(() => readHistoryFile(JSON.stringify(swapped))).toThrow(/entry 1 is version 2/);
    const untimed = {
      ...document,
      versions: document.versions.map((version, index) => (index === 1 ? { ...version, savedAt: "yesterday" } : version)),
    };
    expect(() => readHistoryFile(JSON.stringify(untimed))).toThrow(/Version 2 needs savedAt/);
    const broken = {
      ...document,
      versions: document.versions.map((version, index) => (index === 2 ? { ...version, linesJsonl: '{"entryNumber":"X"}\n' } : version)),
    };
    expect(() => readHistoryFile(JSON.stringify(broken))).toThrow(/Version 3 has invalid lines/);
  });

  it("refuses a version saved before the one ahead of it, and a history that is edited, cut short or out of count", () => {
    const versions = readHistoryFile(writeHistoryFile(threeVersions()));
    const withThird = (third) => JSON.stringify({ format: "diya-gl-history", version: 1, versions: [versions[0], versions[1], third] });
    const third = versions[2];
    expect(third.bookToml).toContain('reason = "Invoice corrected"');
    expect(() => readHistoryFile(withThird({ ...third, savedAt: "2026-01-03T10:00:00Z" }))).toThrow(
      /Version 3 is saved at 2026-01-03T10:00:00Z, before version 2/,
    );
    expect(() =>
      readHistoryFile(withThird({ ...third, bookToml: third.bookToml.replace('reason = "Invoice corrected"', 'reason = "Price agreed"') })),
    ).toThrow(/Version 3's history changes event 1 of the version before/);
    expect(() => readHistoryFile(withThird({ ...third, bookToml: versions[0].bookToml }))).toThrow(
      /Version 3's history holds 0 events, fewer than the 1 of the version before/,
    );
    expect(() => readHistoryFile(withThird({ ...third, bookToml: third.bookToml.replace("seq = 2", "seq = 3") }))).toThrow(
      /Version 3's history has event 3 where 2 is next/,
    );
    const reordered = versions.map((version, index) => (index === 2 ? { ...version, savedAt: "2026-01-01T00:00:00Z" } : version));
    expect(() => writeHistoryFile(reordered)).toThrow(/Version 3 is saved at/);
  });
});

describe("a git repository", () => {
  it("gets one commit for each version, with its saver, time and message, and gives back the same file", () => {
    const text = writeHistoryFile(threeVersions());
    const dir = tempDir("history-git-");
    try {
      const ids = writeHistoryGit(dir, readHistoryFile(text));
      expect(ids).toHaveLength(3);
      // git prints a UTC author date as +00:00 or as Z by version, so the
      // times are compared as instants.
      const log = execFileSync("git", ["-C", dir, "log", "--reverse", "--format=%an|%aI|%s"], { encoding: "utf8" })
        .trim()
        .split("\n")
        .map((entry) => {
          const [name, date, subject] = entry.split("|");
          return [name, new Date(date).toISOString(), subject].join("|");
        });
      expect(log).toEqual([
        "Sam Ledger|2026-01-02T09:00:00.000Z|Opened the year",
        "Sam Ledger|2026-01-03T10:30:00.000Z|Invoice corrected",
        "Ash Ledger|2026-01-04T16:45:00.000Z|Entered twice",
      ]);
      expect(writeHistoryFile(readHistoryGit(dir))).toBe(text);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("reads a book kept in a folder of a repository, and the commits a person adds by hand", () => {
    const repo = tempDir("history-git-sub-");
    try {
      execFileSync("git", ["-C", repo, "init", "-q"]);
      const bookDir = join(repo, "books", "lark-lane");
      const versions = readHistoryFile(writeHistoryFile(threeVersions()));
      writeHistoryFolder(bookDir, versions.slice(0, 1));
      const commit = (message, date) =>
        execFileSync("git", ["-C", repo, "-c", "core.hooksPath=/dev/null", "-c", "commit.gpgsign=false", "commit", "-q", "-m", message], {
          env: {
            ...process.env,
            GIT_AUTHOR_NAME: "Sam Ledger",
            GIT_AUTHOR_EMAIL: "",
            GIT_AUTHOR_DATE: date,
            GIT_COMMITTER_NAME: "Sam Ledger",
            GIT_COMMITTER_EMAIL: "",
            GIT_COMMITTER_DATE: date,
          },
        });
      execFileSync("git", ["-C", repo, "add", "books"]);
      commit("First", "2026-01-02T09:00:00Z");
      writeFileSync(join(repo, "README.md"), "Not the book\n");
      execFileSync("git", ["-C", repo, "add", "README.md"]);
      commit("A readme", "2026-01-02T12:00:00Z");
      writeFileSync(join(bookDir, "lines.jsonl"), versions[1].linesJsonl);
      writeFileSync(join(bookDir, "book.toml"), versions[1].bookToml);
      execFileSync("git", ["-C", repo, "add", "books"]);
      commit("Fixed the invoice by hand", "2026-01-03T10:30:00Z");

      const read = readHistoryGit(bookDir);
      expect(read.map((version) => [version.version, version.savedAt, version.message])).toEqual([
        [1, "2026-01-02T09:00:00Z", "First"],
        [2, "2026-01-03T10:30:00Z", "Fixed the invoice by hand"],
      ]);
      expect(read[1].bookToml).toBe(versions[1].bookToml);
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });

  it("refuses a folder that holds files or a repository with commits", () => {
    const dir = tempDir("history-git-full-");
    try {
      writeFileSync(join(dir, "notes.txt"), "mine\n");
      expect(() => writeHistoryGit(dir, readHistoryFile(writeHistoryFile(threeVersions())))).toThrow(/is not empty/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("a .diya-gl-history/ folder", () => {
  it("holds the latest version as the book and every version under the folder, and gives back the same file", () => {
    const text = writeHistoryFile(threeVersions());
    const dir = tempDir("history-folder-");
    try {
      writeHistoryFolder(dir, readHistoryFile(text));
      const versions = readHistoryFile(text);
      expect(readFileSync(join(dir, "book.toml"), "utf8")).toBe(versions[2].bookToml);
      expect(existsSync(join(dir, HISTORY_FOLDER, "0001", "lines.jsonl"))).toBe(true);
      expect(JSON.parse(readFileSync(join(dir, HISTORY_INDEX), "utf8")).versions.map((version) => version.folder)).toEqual([
        "0001",
        "0002",
        "0003",
      ]);
      const read = readHistoryFolder(dir, { handEditAt: "2026-02-01T00:00:00Z" });
      expect(read.handEdit).toBe(false);
      expect(writeHistoryFile(read.versions)).toBe(text);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("makes a change by hand since the last version one more version, by the person named", () => {
    const dir = tempDir("history-folder-hand-");
    try {
      writeHistoryFolder(dir, readHistoryFile(writeHistoryFile(threeVersions())));
      const lines = readFileSync(join(dir, "lines.jsonl"), "utf8").split("\n").filter(Boolean);
      writeFileSync(join(dir, "lines.jsonl"), lines.slice(0, -1).join("\n") + "\n");
      const read = readHistoryFolder(dir, { handEditAt: "2026-02-01T08:00:00Z", handEditBy: "Sam Ledger" });
      expect(read.handEdit).toBe(true);
      expect(read.versions.at(-1)).toMatchObject({
        version: 4,
        savedAt: "2026-02-01T08:00:00Z",
        savedBy: "Sam Ledger",
        message: HAND_EDIT_MESSAGE,
      });
      expect(() => readHistoryFolder(dir, {})).toThrow(/changed since its last version/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("diya-gl history", () => {
  const cli = (args) => execFileSync("node", [resolve(ROOT, "app", "bin", "history.js"), ...args], { encoding: "utf8" });

  it("exports to git, imports back the same file, and records a folder's change by hand", () => {
    const work = tempDir("history-cli-");
    try {
      const file = join(work, "versions.json");
      writeFileSync(file, writeHistoryFile(threeVersions()));
      expect(cli(["export", file, "--to", join(work, "repo"), "--git"])).toMatch(/3 versions written to .* as git commits/);
      cli(["import", join(work, "repo"), "--out", join(work, "back.json"), "--git"]);
      expect(readFileSync(join(work, "back.json"), "utf8")).toBe(readFileSync(file, "utf8"));

      cli(["export", file, "--to", join(work, "folder")]);
      expect(cli(["record", join(work, "folder"), "--by", "Sam Ledger"])).toBe("No change since version 3\n");
      const lines = readFileSync(join(work, "folder", "lines.jsonl"), "utf8")
        .split("\n")
        .filter(Boolean);
      writeFileSync(join(work, "folder", "lines.jsonl"), lines.slice(1).join("\n") + "\n");
      expect(cli(["record", join(work, "folder"), "--by", "Sam Ledger", "--message", "Dropped the opening line"])).toBe(
        "Version 4 recorded: Dropped the opening line\n",
      );
      cli(["import", join(work, "folder"), "--out", join(work, "folder.json")]);
      expect(readHistoryFile(readFileSync(join(work, "folder.json"), "utf8")).map((version) => version.message)).toEqual([
        "Opened the year",
        "Invoice corrected",
        "Entered twice",
        "Dropped the opening line",
      ]);
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  }, 60000);

  it("names what each action needs", () => {
    expect(() => parseArgs(["node", "history.js", "push", "x"])).toThrow(/one of export, import, record/);
    expect(() => parseArgs(["node", "history.js", "export", "versions.json"])).toThrow(/--to/);
    expect(() => parseArgs(["node", "history.js", "import", "dir"])).toThrow(/--out/);
    expect(() => parseArgs(["node", "history.js", "record", "dir"])).toThrow(/--by/);
    expect(parseArgs(["node", "history.js", "import", "dir", "--out", "v.json", "--git"])).toEqual({
      action: "import",
      source: "dir",
      out: "v.json",
      git: true,
    });
  });
});
