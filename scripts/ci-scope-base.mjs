// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// ci-scope-base.mjs: the commit CI's test jobs diff against, so that
// scripts/test-scope.mjs runs only the tiers a change reaches.
//
// It walks HEAD's ancestors newest first and takes the first whose tree,
// with Markdown dropped, already has a GREEN record: the `green-<hash>`
// artifact .github/workflows/test.yml's green-record job uploads and its
// green-check job reads. Everything since that commit is the change.
//
// It names no base, so the jobs run every tier, when no ancestor has a
// record, or when the change touches what decides the scope itself: the
// routing table, package.json, a lockfile or a workflow.
//
//   node scripts/ci-scope-base.mjs [--depth 40]
//
// Prints `base=<sha>` (empty for every tier) and appends it to
// $GITHUB_OUTPUT when that is set. Looks records up with `gh api`, so it
// needs GH_TOKEN and GITHUB_REPOSITORY.

import { spawnSync } from "child_process";
import { appendFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { workingTreeHash } from "./test-scope.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const FULL_SCOPE_PATHS = [
  (p) => p === "scripts/test-scope.mjs",
  (p) => p === "scripts/ci-scope-base.mjs",
  (p) => p === "package.json" || p === "diya-gl/package.json",
  (p) => p === "package-lock.json" || p === "diya-gl/package-lock.json",
  (p) => /^\.github\/workflows\//.test(p),
];

function decidesScope(path) {
  return FULL_SCOPE_PATHS.some((match) => match(path));
}

// candidates: [{ sha, hash }] newest first. isGreen(hash) -> boolean.
// changedSince(sha) -> the paths that differ between sha and HEAD.
// Returns { base: sha, reason } or { base: null, reason }.
function chooseScopeBase({ candidates, isGreen, changedSince }) {
  const green = candidates.find((candidate) => isGreen(candidate.hash));
  if (!green) {
    return { base: null, reason: `none of the ${candidates.length} newest commits has a GREEN record` };
  }
  const changed = changedSince(green.sha);
  const deciding = changed.filter(decidesScope);
  if (deciding.length) {
    return { base: null, reason: `the change since ${green.sha.slice(0, 9)} touches ${deciding.join(", ")}` };
  }
  return { base: green.sha, reason: `${green.sha.slice(0, 9)} has a GREEN record; ${changed.length} path(s) changed since` };
}

function git(args) {
  const result = spawnSync("git", args, { cwd: ROOT, encoding: "utf8" });
  if (result.status !== 0) throw new Error(`git ${args.join(" ")} failed: ${(result.stderr || "").trim()}`);
  return result.stdout;
}

function ghArtifactExists(repository, name) {
  const result = spawnSync(
    "gh",
    ["api", `repos/${repository}/actions/artifacts?name=${name}&per_page=5`, "--jq", "[.artifacts[] | select(.expired == false)] | length"],
    { cwd: ROOT, encoding: "utf8" },
  );
  if (result.status !== 0) throw new Error(`gh api artifacts ${name} failed: ${(result.stderr || "").trim()}`);
  return Number(result.stdout.trim()) > 0;
}

function main() {
  const argv = process.argv.slice(2);
  const depthIdx = argv.indexOf("--depth");
  const depth = depthIdx !== -1 ? Number(argv[depthIdx + 1]) : 40;
  const repository = process.env.GITHUB_REPOSITORY;
  if (!repository) throw new Error("GITHUB_REPOSITORY is not set");

  const shas = git(["rev-list", `--max-count=${depth + 1}`, "HEAD"])
    .split("\n")
    .filter(Boolean)
    .slice(1);
  // Hashed on demand: the walk stops at the first record.
  const candidates = shas.map((sha) => ({
    sha,
    get hash() {
      return workingTreeHash({ withoutDocs: true, rev: sha });
    },
  }));
  const { base, reason } = chooseScopeBase({
    candidates,
    isGreen: (hash) => ghArtifactExists(repository, `green-${hash}`),
    changedSince: (sha) => git(["diff", "--name-only", sha, "HEAD"]).split("\n").filter(Boolean),
  });

  console.log(base ? `scope base ${base}: ${reason}` : `every tier: ${reason}`);
  console.log(`base=${base || ""}`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `base=${base || ""}\n`);
}

export { chooseScopeBase, decidesScope };

if (import.meta.url === `file://${process.argv[1]}`) main();
