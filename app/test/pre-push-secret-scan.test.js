// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// pre-push-secret-scan.test.js — the pre-push hook lets a push through where
// gitleaks is absent, however many refs it is given, and refuses one where
// gitleaks finds a secret. Each push comes from a repository of its own in a
// temporary directory. gitleaks is a stand-in that looks for one made-up
// value, and the value is made at run time, so no file here holds it.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync, spawnSync } from "child_process";
import { randomBytes } from "crypto";
import { chmodSync, cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { delimiter, dirname, join, resolve } from "path";
import { fileURLToPath } from "url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const ZERO = "0".repeat(40);
const TOOLS = ["awk", "bash", "cat", "dirname", "git", "grep", "mktemp", "node", "rm", "sed", "sh", "sort"];

// The stand-in takes the hook's own arguments: the range of commits to read and the file to report in.
const GITLEAKS = `#!/bin/bash
for argument in "$@"; do
  case "$argument" in --log-opts=*) range="\${argument#--log-opts=}" ;; esac
  [ "$previous" = "--report-path" ] && report="$argument"
  previous="$argument"
done
if git log -p $range | grep -q "$MADE_UP_SECRET"; then
  printf '[{\\n "RuleID": "made-up-rule",\\n "File": "settings.txt"\\n}]\\n' > "$report"
  exit 1
fi
`;

describe("the pre-push hook's secret scan", () => {
  const secret = randomBytes(20).toString("hex");
  let scratch;
  let repository;
  let withoutGitleaks;
  let withGitleaks;
  let clean;
  let leaking;

  const git = (...args) => execFileSync("git", args, { cwd: repository, encoding: "utf8" }).trim();
  const commit = (text) => {
    writeFileSync(join(repository, "settings.txt"), text);
    git("add", "settings.txt");
    git("-c", "user.name=Test", "-c", "user.email=test@example.com", "commit", "-q", "-m", "Settings");
    return git("rev-parse", "HEAD");
  };
  const push = (path, refs) =>
    spawnSync("bash", [join(repository, ".githooks", "pre-push")], {
      cwd: repository,
      input: refs.map((ref) => `${ref.join(" ")}\n`).join(""),
      env: { PATH: path, HOME: scratch, TMPDIR: scratch, MADE_UP_SECRET: secret },
      encoding: "utf8",
    });

  beforeAll(() => {
    scratch = mkdtempSync(join(tmpdir(), "pre-push-secret-scan-"));
    withoutGitleaks = join(scratch, "tools");
    mkdirSync(withoutGitleaks);
    for (const tool of TOOLS) {
      const found = execFileSync("bash", ["-c", `type -aP ${tool}`], { encoding: "utf8" });
      // The last on the path is the system's own; a wrapper before it looks for it on the path.
      symlinkSync(found.trim().split("\n").at(-1), join(withoutGitleaks, tool));
    }
    const standIn = join(scratch, "stand-in");
    mkdirSync(standIn);
    writeFileSync(join(standIn, "gitleaks"), GITLEAKS);
    chmodSync(join(standIn, "gitleaks"), 0o755);
    withGitleaks = [standIn, withoutGitleaks].join(delimiter);

    repository = join(scratch, "repository");
    mkdirSync(repository);
    git("init", "-q");
    cpSync(resolve(ROOT, ".githooks"), join(repository, ".githooks"), { recursive: true });
    clean = commit("colour = blue\n");
    // The hook ends here for a commit that main already has, before it runs any test.
    git("update-ref", "refs/remotes/origin/main", clean);
    leaking = commit(`password = ${secret}\n`);
  });

  afterAll(() => rmSync(scratch, { recursive: true, force: true }));

  // More text than a pipe holds, so that a writer into one that nobody reads always fails.
  const manyDeletedBranches = Array.from({ length: 2000 }, (_, index) => ["(delete)", ZERO, `refs/heads/branch-${index}`, "1".repeat(40)]);

  it("lets a push through without gitleaks, and says that it did not scan", () => {
    const { status, stdout, stderr } = push(withoutGitleaks, manyDeletedBranches);
    expect(stderr).toContain("gitleaks is not installed, so this check did not run");
    expect(stdout).toContain("this push only deletes refs");
    expect(status).toBe(0);
  });

  it("lets a push through where gitleaks finds nothing", () => {
    const { status, stdout, stderr } = push(withGitleaks, [["refs/heads/main", clean, "refs/heads/main", ZERO]]);
    expect(stderr).toBe("");
    expect(stdout).toContain("is already on origin/main");
    expect(status).toBe(0);
  });

  it.each([
    ["alone", (ref) => [ref]],
    ["after many others", (ref) => [...manyDeletedBranches, ref]],
  ])("refuses a push whose commit holds a secret, its ref %s, and never prints the secret", (_, refsWith) => {
    const { status, stdout, stderr } = push(withGitleaks, refsWith(["refs/heads/work", leaking, "refs/heads/work", clean]));
    expect(status).toBe(1);
    expect(stderr).toContain("rule made-up-rule  path settings.txt");
    expect(stderr).toContain("secret-scan: refused, push changes hold a secret");
    expect(stdout + stderr).not.toContain(secret);
  });
});
