#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// test-scope.mjs — the default test command. It reads the diff against the
// merge base with origin/main, maps the changed paths through the routing
// table below, and runs the tiers that diff reaches in cost order.
//
//   npm test                       escalate on the diff
//   npm test -- --all              every tier, every product, full browser suite
//   npm test -- --base HEAD~1      a different comparison point
//   npm test -- --plan             print the selection and the estimate, run nothing
//   npm test -- --tree-hash               print the GREEN marker's key for the current tree, run nothing
//   npm test -- --tree-hash --rev X       print the same key for commit X's own tree, not the working tree
//   npm test -- --code-tree-hash          print the same key with every *.md path dropped, run nothing
//   npm test -- --code-tree-hash --rev X  print the same key for commit X's own tree, not the working tree
//
// Before any tier runs (but not for --plan), the router refuses to start
// while a conflicting process is live, naming the pid and command and
// exiting non-zero. A soffice process anywhere on the machine conflicts,
// because every LibreOffice run shares the machine's one install. A vitest
// or playwright process, or a Playwright browser, conflicts only when its
// command line names a path under one of this repository's checkouts (the
// main checkout and every worktree) or it descends from such a process,
// because profile locks, browser contexts and worker ports are shared only
// within one repository. Other projects' test runs are ignored.
// TEST_SCOPE_IGNORE_LIVE=1 skips this check for the operator who wants to
// race anyway; the router prints that it did.
//
// The one rule that outranks the routing table: when the diff cannot be
// worked out, the router runs MORE, not less. A detached HEAD, a missing
// origin/main, a shallow clone or an empty diff all escalate to --all and
// say so. Running nothing because git printed nothing is the failure this
// design exists to prevent.
//
// A GREEN verdict writes target/test-scope/green-<tree-hash>, keyed by a
// hash of the working tree's actual content (not the index) and carrying
// the merge base it diffed against. .githooks/pre-push looks this marker
// up before running anything, so a suite that just passed on this exact
// tree is not repeated for the push. PARTIAL never writes one.
//
// The hash drops untracked paths the router would not route tests on (see
// isSourcePath below) before hashing -- packages/*/LICENCE.txt and
// README.txt, test-results/, target/ -- so a byproduct the browser tier
// itself wrote does not move the hash a GREEN run already keyed itself by.
//
// Both hashes blank app/lib/provenance-data.js's engineVersion value first
// (see normaliseEngineVersion below): that field names the last commit
// that touched the shipped engine, so a code commit followed by a
// restamp commit (the browser tier rewrites it via
// scripts/build-provenance-data.mjs) are two trees that would otherwise
// hash differently for no engine-relevant reason. Normalising it is what
// lets a GREEN marker written before the restamp still vouch for the
// commit pushed after it.
//
// Both hashes also normalise what .github/workflows/publish-diya-gl.yml's
// roll commit changes after every publishing prod deploy: the "version"
// field it bumps in package.json, its lockfile, and diya-gl's own copies of
// both (see normaliseRolledVersionFields below), and the whole release
// record it appends to app/data/releases.json plus the reconciled-releases
// page regenerated from it, dropped from the index entirely since neither
// is code a test could exercise. A commit proved GREEN therefore hashes the
// same before and after the roll that follows it.
//
// --code-tree-hash is the same idea one layer up, for CI: test.yml's
// green-check job hashes the tree with every *.md path removed and looks
// for a workflow artifact recording an earlier green run at that hash, so
// a docs-only difference between a PR's merge ref and the merge commit
// later pushed to main is not run twice, and a scheduled run on a head the
// roll commit moved past a proven commit reuses that commit's record too.

import { spawn, spawnSync } from "child_process";
import { readFileSync, existsSync, statSync, mkdirSync, writeFileSync, unlinkSync, copyFileSync } from "fs";
import { resolve, dirname, join } from "path";
import { fileURLToPath } from "url";
import { tmpdir } from "os";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const PRODUCTS = ["bst", "taxi", "se", "ltd"];

// One representative calc file per product: the cheapest file that runs a
// full generate-and-recalculate pass. Precision Code Ltd is the featured
// scenario for bst/se/ltd (see CONTEXT_*.md); taxi has no Precision Code
// extract, so SP Sixty Driving is its featured scenario instead (the
// reconciliation-bug method's "featured scenario reconciles" step).
const REPRESENTATIVE_CALC = {
  bst: "app/test/bst-precision-code.test.js",
  se: "app/test/se-precision-code.test.js",
  ltd: "app/test/ltd-precision-code.test.js",
  taxi: "app/test/taxi-sp-sixty.test.js",
};

// Un-tokened browser specs that need to run when certain products change.
// The spec name carries no product token, so productsIn() cannot find it.
// This table maps the spec basename to the products it covers.
const UNTOKENED_SPEC_PRODUCTS = {
  "diya-gl-render-coverage.browser.test.js": ["bst", "se"],
};

// A product name counts only as a whole path or filename segment, so
// "salesinvoice" is not SE and "best-effort" is not BST.
const PRODUCT_TOKEN = /(^|[/_-])(bst|se|ltd|taxi)([_.-]|$)/g;

function productsIn(path) {
  const found = new Set();
  for (const m of path.matchAll(PRODUCT_TOKEN)) found.add(m[2]);
  return [...found];
}

// ---------------------------------------------------------------- routing

// Each row names the changed paths it claims and what they add. `calc` and
// `browser` take "all", "product" or a list of product tokens; "product" narrows to the product tokens
// in the path and falls back to all four when the path names none.
const ROUTES = [
  {
    id: "shared engine",
    // The workbook writers reach every product's recalculation. They do not
    // reach the page, which renders from diya-gl's own engine.
    match: (p) => /^app\/lib\/(generator|spreadsheet-runner|workbook-set|product-workbook|xlsx-[^/]+)\.js$/.test(p),
    adds: { calc: "all" },
  },
  {
    id: "product module",
    match: (p) => /^app\/(products|lib\/anchors|lib\/calculators|lib\/tax)\/(bst|se|ltd|taxi)\b/.test(p),
    adds: { calc: "product", browser: "product" },
  },
  {
    id: "product sheets",
    match: (p) => /^app\/lib\/product-sheets\//.test(p),
    adds: { calc: ["se", "ltd"], browser: ["se", "ltd"] },
  },
  {
    id: "sole-trader tax data",
    match: (p) => /^app\/data\/se-\d{4}(-\d{4})?\.toml$/.test(p),
    // The SE year file carries the personal-tax rates BST and Taxi generate against too.
    adds: { calc: ["bst", "taxi", "se"] },
  },
  {
    id: "company tax data",
    match: (p) => /^app\/data\/ltd-\d{4}\.toml$/.test(p),
    adds: { calc: ["ltd"] },
  },
  {
    id: "payroll year data",
    match: (p) => /^app\/data\/payroll-\d{4}-\d{4}\.toml$/.test(p),
    // Every SE and Company package carries a Payslips workbook written from its payroll year.
    adds: { calc: ["se", "ltd"], browser: ["se", "ltd"] },
  },
  {
    id: "report shape",
    match: (p) => /^app\/data\/render-unrepresentable\//.test(p),
    adds: { browser: "product" },
  },
  {
    id: "roundtrip budget",
    match: (p) => /^app\/data\/(roundtrip|volatile)[^/]*\.json$/.test(p),
    adds: { calc: "all" },
  },
  {
    id: "report and export bins",
    match: (p) => /^app\/bin\/(report|export|generate|verify-[^/]+)\.js$/.test(p),
    adds: { calc: "all" },
  },
  {
    id: "template or package",
    match: (p) => /^app\/templates\//.test(p) || /^packages\//.test(p) || /\.xlsx?$/i.test(p),
    adds: { calc: "product" },
  },
  {
    id: "fixture or example",
    match: (p) => /^examples\//.test(p) || /^app\/test\/fixtures\//.test(p),
    adds: { calc: "product" },
  },
  {
    id: "diya-gl engine",
    // The JS engine the page renders from, and the report shape it produces.
    match: (p) => /^app\/lib\/diya-gl-[^/]+\.js$/.test(p) || /^app\/bin\/report\.js$/.test(p),
    adds: { browser: "all" },
  },
  {
    id: "diya-gl package",
    match: (p) => /^diya-gl\//.test(p),
    adds: { browser: "diya-gl", extras: ["smoke:diya-gl"] },
  },
  {
    id: "diya-gl site",
    // The new site's own root: its scripts sit directly under public/, not
    // under a page directory, so the generic "browser asset" row below can
    // only narrow to one spec by filename. A shared file here (shell.js,
    // sw.js, bundle-resources.js) reaches every DIYA-GL page, so this row
    // runs the whole diya-gl-*.browser.test.js suite instead.
    match: (p) => /^web\/diya-gl\.co\.uk\/public\//.test(p) && !/^web\/diya-gl\.co\.uk\/public\/products\//.test(p),
    adds: { browser: "diya-gl" },
  },
  {
    id: "diya-gl site product",
    // A single product's own module under products/ narrows back to that
    // product's specs rather than the whole suite.
    match: (p) => /^web\/diya-gl\.co\.uk\/public\/products\/(bst|se|ltd|taxi)/.test(p),
    adds: { browser: "product" },
  },
  {
    id: "browser asset",
    match: (p) => /^web\/[^/]+\/public\/.*\.(js|css)$/.test(p),
    adds: { browser: "page" },
  },
  {
    id: "page content",
    match: (p) => /^web\/.*\.html$/.test(p) || /redirects\.toml$/.test(p),
    adds: { browser: "content", extras: ["build:redirects"] },
  },
  {
    id: "infrastructure",
    match: (p) => /^cdk-spreadsheets\//.test(p) || p === "pom.xml" || /^infra\//.test(p) || /cdk\.json$/.test(p),
    adds: { infra: true },
  },
  {
    id: "workflow",
    match: (p) => /^\.github\/workflows\//.test(p),
    adds: { extras: ["lint:workflows"] },
  },
  {
    id: "test harness",
    // A dependency change or a change to how vitest/playwright themselves
    // run reaches every tier: nothing about the diff narrows what it could
    // break.
    match: (p) => p === "vitest.config.js" || p === "playwright.config.js" || p === "package.json",
    adds: { calc: "all", browser: "all", infra: true },
  },
  {
    id: "lockfile",
    // A resolved-version bump can break any test transitively with no
    // source-level trace to follow, so it forces the full unit tier. It
    // does not force calc/browser/infra: a dependency actually changing
    // behaviour under test still goes through the "test harness" row via
    // package.json, which a lockfile change never lands without.
    match: (p) => p === "package-lock.json" || p === "diya-gl/package-lock.json",
    adds: { unit: "all" },
  },
  {
    id: "router script",
    // The router only chooses what runs; it does not change what a product
    // computes. One representative calc file per product exercises the
    // chosen tiers end to end without re-running the whole calc suite.
    match: (p) => p === "scripts/test-scope.mjs",
    adds: { calc: "representative" },
  },
  {
    id: "docs and skills",
    // Prose and skill instructions never reach a tier beyond gates (which
    // always run regardless). Explicit "adds nothing" row so a future,
    // broader route can't accidentally escalate these by matching them too.
    match: (p) => /\.md$/i.test(p) || /^\.claude\//.test(p),
    adds: {},
  },
];

// ------------------------------------------------------------------- git

function git(args, { allowFail = false } = {}) {
  const r = spawnSync("git", args, { cwd: ROOT, encoding: "utf8" });
  if (r.status !== 0) {
    if (allowFail) return null;
    throw new Error(`git ${args.join(" ")} failed: ${(r.stderr || "").trim()}`);
  }
  return r.stdout;
}

function lines(text) {
  return (text || "")
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
}

// -------------------------------------------------------- the GREEN marker

const MARKER_DIR = join(ROOT, "target", "test-scope");

// app/lib/provenance-data.js's engineVersion value blanked before hashing
// -- see the comment above workingTreeHash. Operates on the throwaway
// index (env carries GIT_INDEX_FILE), so it never touches the real one.
// A tree with no such path (an old commit that predates the file) is left
// alone: cat-file exits non-zero and there is nothing to normalise.
const PROVENANCE_FILE = "app/lib/provenance-data.js";
const ENGINE_VERSION_PATTERN = /engineVersion:\s*"[^"]*"/;

// Blanks path's content in the throwaway index (env carries GIT_INDEX_FILE)
// by replacing pattern with replacement and writing the result as a new
// blob at path's existing mode -- never touching the real index. A path
// this tree does not have (an old commit that predates it, or a throwaway
// test repo without it) is left alone: cat-file exits non-zero and there is
// nothing to normalise.
function blankFileContent(path, pattern, replacement, env) {
  const show = spawnSync("git", ["cat-file", "-p", `:${path}`], { cwd: ROOT, env, encoding: "utf8" });
  if (show.status !== 0) return;
  const normalised = show.stdout.replace(pattern, replacement);
  if (normalised === show.stdout) return;
  const stage = spawnSync("git", ["ls-files", "--stage", "--", path], { cwd: ROOT, env, encoding: "utf8" });
  const mode = stage.stdout.trim().split(/\s+/)[0] || "100644";
  const hashObj = spawnSync("git", ["hash-object", "-w", "--stdin"], { cwd: ROOT, env, input: normalised, encoding: "utf8" });
  if (hashObj.status !== 0) throw new Error(`git hash-object (normalise ${path}) failed: ${(hashObj.stderr || "").toString().trim()}`);
  const upd = spawnSync("git", ["update-index", "--cacheinfo", `${mode},${hashObj.stdout.trim()},${path}`], { cwd: ROOT, env });
  if (upd.status !== 0) throw new Error(`git update-index --cacheinfo (normalise ${path}) failed: ${(upd.stderr || "").toString().trim()}`);
}

function normaliseEngineVersion(env) {
  blankFileContent(PROVENANCE_FILE, ENGINE_VERSION_PATTERN, 'engineVersion: "0.0.0+000000000000"', env);
}

// The hash of what the tests actually ran against: tracked content plus
// untracked-but-not-ignored content, exactly what `git add -A` would stage.
// Built in a throwaway index so the real index (and any partial `git add`
// the operator has staged) is never touched.
//
// withoutDocs: true drops every *.md path from the throwaway index before
// writing the tree, so a tree that differs from another only in Markdown
// hashes the same. This is the key CI's green-check job hashes a commit by
// (see .github/workflows/test.yml): a PR's merge ref and the merge commit
// later pushed to main differ only in NEXT.md board updates (the docs
// exception lands those on main directly), so the two runs should count as
// the same tree and share one GREEN record.
//
// rev: a specific commit rather than the working tree -- .githooks/pre-push
// uses this to hash the commit it is about to push, which after a restamp
// commit is never what HEAD's working tree currently holds.
function workingTreeHash({ withoutDocs = false, rev = null } = {}) {
  const tmpIndex = join(tmpdir(), `test-scope-index-${process.pid}-${Date.now()}`);
  const env = { ...process.env, GIT_INDEX_FILE: tmpIndex };
  try {
    if (rev) {
      const rt = spawnSync("git", ["read-tree", `${rev}^{tree}`], { cwd: ROOT, env });
      if (rt.status !== 0) throw new Error(`git read-tree ${rev} failed: ${(rt.stderr || "").toString().trim()}`);
    } else {
      // Seed the throwaway index from the real one rather than starting
      // empty. `git add -A` on a fresh empty index treats every path as new
      // and consults .gitignore, which silently drops a path that is
      // tracked but also matches .gitignore -- this repo has several
      // (reports/judge-verdict-*.json, *.svg under web/.../diya-gl/) even
      // though they are exactly as tracked as everything else. Starting
      // from a copy of the real index means `git add -A` only has to layer
      // working-tree changes on top, exactly as it would against the real
      // one, so an unchanged file keeps the real index's already-correct
      // blob hash instead of being re-hashed -- which also fixes a CRLF/LF
      // mismatch measured on mvnw.cmd: adding it as if new re-runs the
      // text-conversion filters and produces a different blob than the one
      // actually committed, where adding it as an unchanged tracked file is
      // a no-op.
      const realIndex = resolve(ROOT, git(["rev-parse", "--git-path", "index"]).trim());
      if (existsSync(realIndex)) copyFileSync(realIndex, tmpIndex);
      const add = spawnSync("git", ["add", "-A"], { cwd: ROOT, env });
      if (add.status !== 0) throw new Error(`git add -A (throwaway index) failed: ${(add.stderr || "").toString().trim()}`);
      // Untracked byproducts (packages/*/LICENCE.txt and README.txt the
      // package build writes, test-results/, target/) must not move the
      // hash a GREEN run keyed itself by. `git add -A` just staged them
      // alongside everything else, so drop only the ones that are untracked
      // AND not a source path the router would route tests on -- a tracked
      // file's staged content is untouched by this (it was never in the
      // "others" list below), and a new untracked source file (a new test,
      // a new script) still counts.
      const untracked = lines(git(["ls-files", "--others", "--exclude-standard"]));
      const untrackedNonSource = untracked.filter((p) => !isSourcePath(p));
      if (untrackedNonSource.length) {
        const rmUntracked = spawnSync("git", ["rm", "--cached", "-q", "--", ...untrackedNonSource], { cwd: ROOT, env });
        if (rmUntracked.status !== 0)
          throw new Error(`git rm --cached (untracked non-source) failed: ${(rmUntracked.stderr || "").toString().trim()}`);
      }
    }
    if (withoutDocs) {
      // -f: with rev set, the throwaway index holds that commit's own blobs,
      // which git rm --cached otherwise refuses to drop once they differ
      // from both the real HEAD and the real working tree -- exactly the
      // case for any rev that is not the one currently checked out.
      const rm = spawnSync("git", ["rm", "--cached", "-r", "-q", "-f", "--ignore-unmatch", "--", "*.md"], { cwd: ROOT, env });
      if (rm.status !== 0) throw new Error(`git rm --cached *.md (throwaway index) failed: ${(rm.stderr || "").toString().trim()}`);
    }
    normaliseEngineVersion(env);
    normaliseRolledVersionFields(env);
    const wt = spawnSync("git", ["write-tree"], { cwd: ROOT, env, encoding: "utf8" });
    if (wt.status !== 0) throw new Error(`git write-tree (throwaway index) failed: ${(wt.stderr || "").trim()}`);
    return wt.stdout.trim();
  } finally {
    try {
      unlinkSync(tmpIndex);
    } catch {
      // nothing to clean up
    }
  }
}

// A dirty tree hashes differently from HEAD's committed tree, and the
// marker is keyed on the working-tree hash: a run on a dirty tree
// therefore writes a marker HEAD's own tree hash can never match, so it
// can never vouch for a push (which carries HEAD's committed content, not
// the dirty tree). The hash is taken before any tier runs: the browser
// tier rebuilds the packages' LICENCE and README files and
// provenance-data.js, so a hash taken afterwards never equals HEAD's tree
// even when the run started clean.
function writeGreenMarker({ hash, mergeBase, ranTierNames }) {
  try {
    mkdirSync(MARKER_DIR, { recursive: true });
    const body = `mergeBase=${mergeBase} tiers=${ranTierNames.join(",") || "none"} at=${new Date().toISOString()}\n`;
    writeFileSync(join(MARKER_DIR, `green-${hash}`), body);
    return hash;
  } catch (err) {
    console.log(`  NOTE     could not write the GREEN marker: ${err.message}`);
    return null;
  }
}

// Returns { paths, base, mergeBase } or { escalate: "<reason>" }.
function changedPaths(baseRef) {
  if (!git(["rev-parse", "--git-dir"], { allowFail: true })) {
    return { escalate: "this is not a git working tree" };
  }
  const resolved = git(["rev-parse", "--verify", "--quiet", `${baseRef}^{commit}`], { allowFail: true });
  if (!resolved) {
    return { escalate: `the base ref ${baseRef} does not resolve here` };
  }
  if (existsSync(join(git(["rev-parse", "--git-common-dir"]).trim(), "shallow"))) {
    return { escalate: "this is a shallow clone, so the merge base is not trustworthy" };
  }
  const mergeBase = git(["merge-base", "HEAD", baseRef], { allowFail: true });
  if (!mergeBase) {
    return { escalate: `HEAD and ${baseRef} share no history` };
  }
  const mb = mergeBase.trim();
  const paths = new Set(lines(git(["diff", "--name-only", mb, "HEAD"], { allowFail: true })));
  // provenance-data.js is rebuilt in place before tests run (CI's
  // build:provenance-data step, the browser tier here), so an uncommitted
  // change to it is a build product and routes nothing. A committed change
  // still routes, through the diff above.
  for (const set of [
    git(["diff", "--name-only", "HEAD"], { allowFail: true }),
    git(["diff", "--name-only", "--cached"], { allowFail: true }),
    git(["ls-files", "--others", "--exclude-standard"], { allowFail: true }),
  ]) {
    for (const p of lines(set)) if (p !== PROVENANCE_FILE) paths.add(p);
  }
  if (paths.size === 0) {
    return { escalate: `nothing differs from ${baseRef} and the tree is clean` };
  }
  return { paths: [...paths].sort(), base: baseRef, mergeBase: mb };
}

// ------------------------------------------------- self-version-only diffs

// package.json, its lockfile, and diya-gl's own copies of both are rewritten
// by every diya-gl publish (.github/workflows/publish-diya-gl.yml) with
// nothing but their own "version" field bumped to the number just
// published -- not a dependency added or upgraded, not a behaviour change.
// The "test harness" and "lockfile" routes below treat any change to these
// files as one nothing in the diff can narrow, which is right for a real
// dependency edit and wrong for a version echo: it forces the full calc,
// browser, infra and unit tiers for a push whose own work never touched
// them. main() drops a path here from what it hands to select() and the
// import graph, the same way normaliseEngineVersion keeps a restamp-only
// commit from moving the GREEN marker's tree hash -- blank the one field
// that always differs and compare what is left.
const SELF_VERSION_FILES = new Set(["package.json", "package-lock.json", "diya-gl/package.json", "diya-gl/package-lock.json"]);
const SELF_VERSION_PATTERN = /"version":\s*"[^"]*"/g;

function isSelfVersionOnlyChange(path, mergeBase) {
  const before = spawnSync("git", ["show", `${mergeBase}:${path}`], { cwd: ROOT, encoding: "utf8" });
  if (before.status !== 0) return false; // new file: a real change, nothing to compare against
  let after;
  try {
    after = readFileSync(resolve(ROOT, path), "utf8");
  } catch {
    return false; // deleted in the working tree: a real change
  }
  const blank = (text) => text.replace(SELF_VERSION_PATTERN, '"version": "0.0.0"');
  return blank(before.stdout) === blank(after);
}

function dropSelfVersionOnlyPaths(paths, mergeBase) {
  return paths.filter((p) => !(SELF_VERSION_FILES.has(p) && isSelfVersionOnlyChange(p, mergeBase)));
}

// The same publish roll also appends one whole entry to app/data/releases.json
// (a record of the version just published: engine version, tax-data hash,
// per-product template hashes and scorecards) and regenerates the reconciled-
// releases page from it (web/.../reconciliation/releases.html and its sibling
// releases.json, a release count). All three are pure byproducts of
// releases.json plus app/bin/build-reconciliation-pages.js: no ROUTES row
// reads any of them, app/test/build-reconciliation-pages.test.js exercises
// the generator against a temp file rather than the tracked one, and a real
// edit to the generator itself still shows up in the hash through its own
// source file. Dropping them from the index -- the same technique
// withoutDocs uses for *.md -- keeps a roll-only commit's tree hashing the
// same as the commit it rolled from.
const PUBLISH_ROLL_RECORD_FILES = [
  "app/data/releases.json",
  "web/spreadsheets.diyaccounting.co.uk/public/reconciliation/releases.html",
  "web/spreadsheets.diyaccounting.co.uk/public/reconciliation/releases.json",
];

// Called from workingTreeHash (defined above, invoked only from main() once
// this whole module has evaluated): blanks the "version" field the publish
// roll bumps in package.json, its lockfile, and diya-gl's own copies of both
// (the same technique normaliseEngineVersion uses for engineVersion), then
// drops the release-record byproducts above. Together these keep a
// publish-roll-only commit's tree hashing the same as the commit it rolled
// from, so a GREEN record written before the roll still vouches for the
// tree a scheduled run checks out after it.
function normaliseRolledVersionFields(env) {
  for (const path of SELF_VERSION_FILES) blankFileContent(path, SELF_VERSION_PATTERN, '"version": "0.0.0"', env);
  // -f: see the comment beside the *.md removal above -- the same throwaway-
  // index-vs-real-tree mismatch applies here once rev is set.
  const rm = spawnSync("git", ["rm", "--cached", "-q", "-f", "--ignore-unmatch", "--", ...PUBLISH_ROLL_RECORD_FILES], {
    cwd: ROOT,
    env,
  });
  if (rm.status !== 0) throw new Error(`git rm --cached (publish-roll record files) failed: ${(rm.stderr || "").toString().trim()}`);
}

// ------------------------------------------------------- the import graph

const SOURCE_ROOTS = ["app/", "web/", "diya-gl/", "scripts/"];
const SOURCE_EXT = /\.(js|mjs|cjs)$/;

// Also used by workingTreeHash (defined above, called only from main() once
// this whole module has evaluated) to decide which untracked paths count
// toward the tree hash -- see the comment there.
function isSourcePath(p) {
  return SOURCE_EXT.test(p) && SOURCE_ROOTS.some((r) => p.startsWith(r)) && !p.startsWith("packages/");
}

function sourceFiles() {
  return lines(git(["ls-files"])).filter(isSourcePath);
}

function resolveSpecifier(fromFile, spec) {
  if (!spec.startsWith(".")) return null;
  const abs = resolve(ROOT, dirname(fromFile), spec);
  for (const candidate of [abs, `${abs}.js`, `${abs}.mjs`, `${abs}.cjs`, join(abs, "index.js")]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) {
      return candidate.slice(ROOT.length + 1);
    }
  }
  return null;
}

const SPECIFIER = /(?:from\s*|import\s*\(\s*|require\s*\(\s*)["']([^"']+)["']/g;

// dependency path -> the set of files importing it, one hop.
function buildImporters(files) {
  const importers = new Map();
  for (const file of files) {
    let text;
    try {
      text = readFileSync(resolve(ROOT, file), "utf8");
    } catch {
      continue;
    }
    for (const m of text.matchAll(SPECIFIER)) {
      const dep = resolveSpecifier(file, m[1]);
      if (!dep) continue;
      if (!importers.has(dep)) importers.set(dep, new Set());
      importers.get(dep).add(file);
    }
  }
  return importers;
}

const TEST_FILE = /^(app\/test\/.*|web\/unit-tests\/.*)\.test\.js$/;

// Every test file that reaches a changed module, transitively.
function importClosure(changed, files) {
  const importers = buildImporters(files);
  const known = new Set(files);
  const seen = new Set();
  const queue = [];
  let unresolved = 0;
  for (const p of changed) {
    if (!SOURCE_EXT.test(p)) continue;
    if (known.has(p)) queue.push(p);
    else unresolved += 1;
  }
  while (queue.length) {
    const cur = queue.pop();
    if (seen.has(cur)) continue;
    seen.add(cur);
    for (const up of importers.get(cur) || []) queue.push(up);
  }
  const tests = [...seen].filter((p) => TEST_FILE.test(p));
  return { tests, unresolved };
}

// What the import graph cannot see: fixtures, templates and data files named
// by basename, and the classic browser scripts the web unit tests pull in with
// readFileSync on a literal repo-relative path rather than an import.
function literalMatches(changed, testFiles) {
  const names = [];
  for (const p of changed) {
    if (SOURCE_EXT.test(p)) names.push(p);
    else {
      names.push(p);
      const base = p.split("/").pop();
      if (base.length > 4) names.push(base);
    }
  }
  if (names.length === 0) return [];
  const hits = new Set();
  for (const file of testFiles) {
    let text;
    try {
      text = readFileSync(resolve(ROOT, file), "utf8");
    } catch {
      continue;
    }
    if (names.some((n) => text.includes(n))) hits.add(file);
  }
  return [...hits];
}

// ------------------------------------------------------- test file groups

const CALC_MARKER = /describeCalc|hasLibreOffice/;

function allTestFiles() {
  return lines(git(["ls-files"])).filter((p) => TEST_FILE.test(p));
}

function splitByLibreOffice(testFiles) {
  const calc = [];
  const plain = [];
  for (const file of testFiles) {
    let text = "";
    try {
      text = readFileSync(resolve(ROOT, file), "utf8");
    } catch {
      /* a deleted test file is neither */
    }
    (CALC_MARKER.test(text) ? calc : plain).push(file);
  }
  return { calc, plain };
}

function browserSpecs() {
  return lines(git(["ls-files"])).filter((p) => /^web\/browser-tests\/.*\.browser\.test\.js$/.test(p));
}

// ------------------------------------------------------------- selection

function select(changed) {
  const sel = {
    calcProducts: new Set(),
    // Products that owe only their one representative calc file, not the
    // full per-product set. A product already in calcProducts (the full
    // set) is unaffected by also appearing here.
    calcRepProducts: new Set(),
    browserProducts: new Set(),
    browserAll: false,
    browserDiyaGl: false,
    browserContent: false,
    browserPages: new Set(),
    browserPageDirs: new Set(),
    infra: false,
    extras: new Set(),
    unitAll: false,
    unitAllReasons: [],
    why: new Map(),
  };
  const note = (tier, path, route) => {
    if (!sel.why.has(tier)) sel.why.set(tier, []);
    sel.why.get(tier).push(`${path} [${route}]`);
  };

  for (const path of changed) {
    for (const route of ROUTES) {
      if (!route.match(path)) continue;
      const adds = route.adds;
      if (adds.calc === "representative") {
        for (const p of PRODUCTS) sel.calcRepProducts.add(p);
        note("calc", path, route.id);
      } else if (adds.calc) {
        const list = Array.isArray(adds.calc)
          ? adds.calc
          : adds.calc === "all"
            ? PRODUCTS
            : productsIn(path).length
              ? productsIn(path)
              : PRODUCTS;
        for (const p of list) sel.calcProducts.add(p);
        note("calc", path, route.id);
      }
      if (adds.unit === "all") {
        sel.unitAll = true;
        sel.unitAllReasons.push(route.id);
        note("unit", path, route.id);
      }
      if (adds.browser) {
        if (Array.isArray(adds.browser)) for (const p of adds.browser) sel.browserProducts.add(p);
        else if (adds.browser === "all") sel.browserAll = true;
        else if (adds.browser === "diya-gl") sel.browserDiyaGl = true;
        else if (adds.browser === "content") sel.browserContent = true;
        else if (adds.browser === "page") {
          sel.browserPages.add(
            path
              .split("/")
              .pop()
              .replace(/\.(js|css)$/, ""),
          );
          // A script under public/<page>/ is loaded by the whole page, not
          // just by the spec that happens to share its name.
          const dir = path.match(/\/public\/([^/]+)\//);
          if (dir) sel.browserPageDirs.add(dir[1]);
        } else {
          const list = productsIn(path);
          if (list.length) for (const p of list) sel.browserProducts.add(p);
          else sel.browserAll = true;
        }
        note("browser", path, route.id);
      }
      if (adds.infra) {
        sel.infra = true;
        note("infra", path, route.id);
      }
      for (const e of adds.extras || []) sel.extras.add(e);
    }
  }
  return sel;
}

function chooseBrowserSpecs(sel, specs) {
  if (sel.browserAll) return specs;
  const chosen = new Set();
  for (const spec of specs) {
    const name = spec.split("/").pop();
    const tokens = productsIn(name);
    if (sel.browserDiyaGl && name.startsWith("diya-gl-")) chosen.add(spec);
    if (sel.browserContent && name.startsWith("spreadsheets-content")) chosen.add(spec);
    for (const p of sel.browserProducts) {
      if (tokens.includes(p)) chosen.add(spec);
      if (UNTOKENED_SPEC_PRODUCTS[name]?.includes(p)) chosen.add(spec);
    }
    for (const page of sel.browserPages) {
      if (name.includes(page)) chosen.add(spec);
    }
    // The page's own specs, the ones no product name narrows, exercise
    // whatever shared script changed under that page's directory.
    for (const dir of sel.browserPageDirs) {
      if (name.startsWith(`${dir}-`) && tokens.length === 0) chosen.add(spec);
    }
  }
  // A page asset outside any page directory still reaches the site content spec.
  if (chosen.size === 0 && sel.browserPages.size) return specs.filter((s) => s.includes("spreadsheets-content"));
  return [...chosen].sort();
}

// ---------------------------------------------------- live-process guard

// A LibreOffice, Playwright or Vitest process already running on this
// machine shares profile locks, browser contexts and worker ports with a
// router invocation that starts beside it. Measured: a routed run raced
// two agents' browser suites on one machine, 90 wall minutes lost.
//
// The match is on what a process runs, never on a word in its arguments:
// a shell whose command line quotes "vitest" (a pgrep, a grep, the very
// call that launched this router) is not a test run. soffice is matched as
// the executable's basename; vitest and playwright as the package under
// node_modules; a Playwright browser by its ms-playwright install path.
const LIVE_CONFLICT_EXECUTABLE = /(^|\/)soffice(\.bin)?$/;
const LIVE_CONFLICT_PACKAGE = /node_modules\/(\.bin\/)?(vitest|playwright)(\/|$|\s)|\/ms-playwright\//;

function isSofficeCommand(command) {
  return LIVE_CONFLICT_EXECUTABLE.test(command.split(/\s+/)[0] || "");
}

function isPackageCommand(command) {
  return LIVE_CONFLICT_PACKAGE.test(command);
}

// True when the command holds root as a whole path prefix: "/repo" matches
// "/repo/x" and "/repo " but not "/repo-other".
function commandNamesRoot(command, root) {
  const trimmed = root.replace(/\/+$/, "");
  for (let at = command.indexOf(trimmed); at !== -1; at = command.indexOf(trimmed, at + 1)) {
    const next = command[at + trimmed.length];
    if (next === undefined || next === "/" || /\s/.test(next)) return true;
  }
  return false;
}

// Pure: given ps's own output lines ("pid ppid command", the shape
// `ps -axo pid,ppid,command` prints), this process's own pid and the
// absolute paths of this repository's checkouts, returns the conflicting
// processes: every soffice, plus every vitest, playwright or Playwright
// browser that names a repository root or has an ancestor that does. The
// router's own process and every ancestor of it (npm, the shell that ran
// npm, the terminal) are excluded, walked by ppid from the listing itself.
// With no repoRoots every vitest and playwright process counts. Exported for
// the unit test, which passes a fake listing rather than shelling out to ps.
function findLiveConflictingProcesses(psLines, { ownPid, repoRoots }) {
  const rows = [];
  for (const line of psLines) {
    const m = line.match(/^\s*(\d+)\s+(\d+)\s+(.*)$/);
    if (!m) continue;
    rows.push({ pid: Number(m[1]), ppid: Number(m[2]), command: m[3].trim() });
  }
  const parentOf = new Map(rows.map((r) => [r.pid, r.ppid]));
  const commandOf = new Map(rows.map((r) => [r.pid, r.command]));
  const ancestry = new Set();
  for (let pid = ownPid; pid !== undefined && !ancestry.has(pid); pid = parentOf.get(pid)) ancestry.add(pid);
  const roots = repoRoots || [];
  const namesRepository = (command) => roots.length === 0 || roots.some((root) => commandNamesRoot(command, root));
  const countedDirectly = (command) => isSofficeCommand(command) || (isPackageCommand(command) && namesRepository(command));
  const hasCountedAncestor = (pid) => {
    const seen = new Set([pid]);
    for (let up = parentOf.get(pid); up !== undefined && !seen.has(up); up = parentOf.get(up)) {
      seen.add(up);
      if (countedDirectly(commandOf.get(up) || "")) return true;
    }
    return false;
  };
  return rows
    .filter((r) => !ancestry.has(r.pid))
    .filter((r) => countedDirectly(r.command) || (isPackageCommand(r.command) && hasCountedAncestor(r.pid)))
    .map(({ pid, command }) => ({ pid, command }));
}

// Every worktree path of the repository the router runs in, main checkout
// first; empty when git cannot list them, which makes the guard machine-wide.
function repositoryRoots() {
  const wt = spawnSync("git", ["worktree", "list", "--porcelain"], { cwd: process.cwd(), encoding: "utf8" });
  if (wt.status !== 0) return [];
  return lines(wt.stdout)
    .filter((l) => l.startsWith("worktree "))
    .map((l) => l.slice("worktree ".length).trim());
}

// Refuses (process.exit(1)) when a conflicting process is live, naming its
// pid and command; a no-op when TEST_SCOPE_IGNORE_LIVE=1 is set, which
// prints that the check was skipped so the operator racing it on purpose
// still sees it happened.
function checkNoLiveConflictingProcesses() {
  if (process.env.TEST_SCOPE_IGNORE_LIVE === "1") {
    console.log("  NOTE     TEST_SCOPE_IGNORE_LIVE=1 is set, so the live-process check was skipped");
    return;
  }
  const ps = spawnSync("ps", ["-axo", "pid,ppid,command"], { encoding: "utf8" });
  if (ps.status !== 0) return; // ps itself failing is not this router's call to make
  const hits = findLiveConflictingProcesses(lines(ps.stdout), { ownPid: process.pid, repoRoots: repositoryRoots() });
  if (hits.length === 0) return;
  console.error("test-scope: refusing to start -- already live on this machine:");
  for (const h of hits) console.error(`  pid ${h.pid}  ${h.command}`);
  console.error("Set TEST_SCOPE_IGNORE_LIVE=1 to start anyway.");
  process.exit(1);
}

// ----------------------------------------------------------------- tiers

const TIER_ORDER = ["gates", "unit", "calc", "browser", "infra"];

// The tiers a run still owes once gates has failed: every tier after gates
// whose own selection said it would run. Pure (no git, no process state)
// so the routing test can assert it directly, the way select() is tested,
// rather than needing a real gates failure to exercise it.
function tiersAfterGates(runFlags) {
  return TIER_ORDER.filter((tier) => tier !== "gates" && runFlags[tier]);
}

function allowedTiers() {
  const raw = process.env.TEST_SCOPE_TIERS;
  if (!raw) return null;
  const set = new Set(raw.split(/[\s,]+/).filter(Boolean));
  for (const t of set) {
    if (!TIER_ORDER.includes(t)) {
      console.error(`TEST_SCOPE_TIERS names an unknown tier: ${t}. Known tiers: ${TIER_ORDER.join(", ")}`);
      process.exit(2);
    }
  }
  return set;
}

// The runner flags for one part of a tier, from TEST_SCOPE_SHARD="<index>/<count>". A scoped run can
// choose fewer files than there are parts, so an empty part passes.
export function shardFlags(raw = process.env.TEST_SCOPE_SHARD) {
  if (!raw) return { vitest: [], playwright: [] };
  const [, index, count] = /^(\d+)\/(\d+)$/.exec(raw)?.map(Number) ?? [];
  if (!index || index > count) throw new Error(`TEST_SCOPE_SHARD must be <index>/<count>, such as 1/4, not "${raw}"`);
  return {
    vitest: [`--shard=${index}/${count}`, "--passWithNoTests"],
    playwright: [`--shard=${index}/${count}`, "--pass-with-no-tests"],
  };
}

// ------------------------------------------------------------- execution

function fmt(ms) {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m${String(s % 60).padStart(2, "0")}s`;
}

// Each tier's child gets its own process group (detached: true), so a signal
// aimed at one router's tree never reaches a sibling agent's worktree. This
// router forwards its own SIGINT/SIGTERM to the running child's group, so a
// Ctrl-C or `kill <router pid>` still stops that tier's whole process tree —
// and only that tree. Never send a signal by matching a command name
// (`pkill -f vitest`): it cannot tell one worktree's process from another's.
let currentChild = null;

function forwardAndExit(signal) {
  if (currentChild && currentChild.pid) {
    try {
      process.kill(-currentChild.pid, signal);
    } catch {
      // the child's group is already gone
    }
  }
  process.exit(signal === "SIGINT" ? 130 : 143);
}

process.on("SIGINT", () => forwardAndExit("SIGINT"));
process.on("SIGTERM", () => forwardAndExit("SIGTERM"));

function runStep(label, command, args, env, heartbeatLabel = label) {
  return new Promise((done) => {
    const started = Date.now();
    console.log(`\n--- ${label}: ${command} ${args.join(" ")}`);
    const child = spawn(command, args, { cwd: ROOT, stdio: "inherit", env: { ...process.env, ...env }, detached: true });
    currentChild = child;
    const beat = setInterval(() => {
      console.log(`... ${heartbeatLabel} still running, ${fmt(Date.now() - started)} elapsed`);
    }, 30_000);
    child.on("close", (code) => {
      clearInterval(beat);
      currentChild = null;
      console.log(`--- ${label}: exit ${code} after ${fmt(Date.now() - started)}`);
      done(code ?? 1);
    });
    child.on("error", (err) => {
      clearInterval(beat);
      currentChild = null;
      console.error(`--- ${label}: could not start: ${err.message}`);
      done(1);
    });
  });
}

// tierName prefixes the heartbeat (not the "--- label:" start/end lines)
// when a tier has more than one step, so a long-running step says which
// tier and which step: "... browser/packages still running, 2m30s
// elapsed" rather than just "packages", which by itself does not say
// whether it is the browser tier's packages step or another tier's.
// tap-flat alone hides a failed hook behind "ok # SKIP" lines; the second
// reporter prints those errors and stays silent on a pass.
const VITEST_REPORTERS = ["--reporter=tap-flat", "--reporter=./scripts/vitest-error-reporter.mjs"];

async function runSteps(steps, env, tierName) {
  const start = Date.now();
  const multiStep = steps.length > 1;
  let worst = 0;
  for (const [label, command, args] of steps) {
    const heartbeatLabel = multiStep && tierName ? `${tierName}/${label}` : label;
    const code = await runStep(label, command, args, env, heartbeatLabel);
    if (code !== 0) worst = code;
  }
  return { code: worst, durationMs: Date.now() - start };
}

/**
 * The LibreOffice-gated files the calc tier runs: every file of the products
 * a route sent in full (a file with no product in its name belongs to
 * whichever products are running: it is the shared roundtrip, stability and
 * payslip coverage the routing table calls "roundtrip verify"), the one
 * representative file of each product owed only that, and each changed
 * LibreOffice-gated test file not already among them, which no route names
 * but which the diff itself asks to run.
 * @param {string[]} calcFiles
 * @param {string[]} calcProducts
 * @param {string[]} calcRepProducts
 * @param {string[]} changedTests
 * @returns {{full: string[], representative: string[], changed: string[]}}
 */
function chooseCalcFiles(calcFiles, calcProducts, calcRepProducts, changedTests) {
  const full = calcProducts.length
    ? calcFiles.filter((f) => {
        const tokens = productsIn(f.split("/").pop());
        return tokens.length === 0 || tokens.some((t) => calcProducts.includes(t));
      })
    : [];
  const representative = calcRepProducts.map((p) => REPRESENTATIVE_CALC[p]).filter((f) => f && calcFiles.includes(f) && !full.includes(f));
  const changed = changedTests.filter((f) => calcFiles.includes(f) && !full.includes(f) && !representative.includes(f));
  return { full, representative, changed };
}

// Exported for app/test/test-scope-routing.test.js: the routing table is
// pure (no git, no filesystem beyond reading the module itself), so it is
// tested directly rather than through a subprocess.
export {
  ROUTES,
  PRODUCTS,
  REPRESENTATIVE_CALC,
  select,
  productsIn,
  chooseCalcFiles,
  chooseBrowserSpecs,
  MARKER_DIR,
  workingTreeHash,
  writeGreenMarker,
  tiersAfterGates,
  isSourcePath,
  findLiveConflictingProcesses,
  VITEST_REPORTERS,
};

// ------------------------------------------------------------------ main

async function main() {
  const argv = process.argv.slice(2);
  if (argv.includes("--tree-hash")) {
    // The same hash the GREEN marker is keyed by: tracked content plus
    // untracked-but-not-ignored content, with engineVersion blanked. On a
    // clean tree with no --rev this equals --rev HEAD; on a dirty one it
    // does not, which is exactly how .githooks/pre-push tells a
    // dirty-tree pass from a real one.
    //
    // --rev X hashes commit X's own committed tree instead of the working
    // tree -- what .githooks/pre-push asks for, since the commit being
    // pushed is not necessarily what HEAD's working tree currently holds.
    const revIdx = argv.indexOf("--rev");
    const rev = revIdx !== -1 ? argv[revIdx + 1] : null;
    console.log(workingTreeHash(rev ? { rev } : {}));
    process.exit(0);
  }

  if (argv.includes("--code-tree-hash")) {
    // Same hash, with every *.md path dropped first -- see the comment
    // above workingTreeHash() and the one above the GREEN marker section.
    // --rev X hashes commit X's own committed tree, the same as --tree-hash.
    const revIdx = argv.indexOf("--rev");
    const rev = revIdx !== -1 ? argv[revIdx + 1] : null;
    console.log(workingTreeHash({ withoutDocs: true, ...(rev ? { rev } : {}) }));
    process.exit(0);
  }

  const wantAll = argv.includes("--all");
  const planOnly = argv.includes("--plan");
  const baseIdx = argv.indexOf("--base");
  const baseRef = baseIdx !== -1 ? argv[baseIdx + 1] : process.env.TEST_SCOPE_BASE || "origin/main";

  const started = Date.now();
  const allowed = allowedTiers();
  const skipLibreOffice = process.env.SKIP_LIBREOFFICE === "1";

  let changed = [];
  let escalated = null;
  let baseLine = "";
  // What the marker records this run diffed against: the actual merge-base
  // commit, or "ALL" for a run that covered the full set regardless of any
  // diff (--all, or an escalation). A narrower run is never marked "ALL".
  let markerBase = null;

  if (wantAll) {
    escalated = "--all was asked for";
    markerBase = "ALL";
  } else {
    const diff = changedPaths(baseRef);
    if (diff.escalate) {
      escalated = diff.escalate;
      markerBase = "ALL";
    } else {
      changed = diff.paths;
      baseLine = `base ${diff.base} (merge base ${diff.mergeBase.slice(0, 9)}), ${changed.length} changed path(s)`;
      markerBase = diff.mergeBase;
    }
  }

  // The diff routing sees, once a self-version-only change to package.json
  // or a lockfile is dropped from it -- `changed` above still carries the
  // full diff, so the printed path list and the GREEN marker's own hashing
  // are unaffected. escalated runs (wantAll or an unresolvable base) have no
  // mergeBase to diff a "before" from and route every tier regardless.
  const routingChanged = escalated ? changed : dropSelfVersionOnlyPaths(changed, markerBase);

  const everyTest = allTestFiles();
  const { calc: calcFiles, plain: plainFiles } = splitByLibreOffice(everyTest);
  const specs = browserSpecs();

  let sel;
  let unitFiles;
  let chosenSpecs;
  let unitReason;

  if (escalated) {
    sel = {
      calcProducts: new Set(PRODUCTS),
      calcRepProducts: new Set(),
      browserAll: true,
      infra: true,
      extras: new Set(["lint:workflows"]),
      why: new Map(),
      browserProducts: new Set(),
      browserPages: new Set(),
    };
    unitFiles = plainFiles;
    chosenSpecs = specs;
    unitReason = "every unit file, because the scope escalated";
  } else {
    sel = select(routingChanged);
    const { tests, unresolved } = importClosure(routingChanged, sourceFiles());
    const literal = literalMatches(routingChanged, everyTest);
    const changedTests = routingChanged.filter((p) => TEST_FILE.test(p));
    const reached = new Set([...tests, ...literal, ...changedTests]);
    const changedSource = routingChanged.filter((p) => SOURCE_EXT.test(p));
    const orphan = changedSource.length > 0 && reached.size === 0;
    if (unresolved > 0) {
      unitFiles = plainFiles;
      unitReason = `every unit file, because ${unresolved} changed source file(s) are outside the import graph`;
    } else if (sel.unitAll) {
      unitFiles = plainFiles;
      unitReason = `every unit file, because ${sel.unitAllReasons.join(", ")} forces the full unit tier`;
    } else if (orphan) {
      unitFiles = plainFiles;
      unitReason = "every unit file, because no test reaches the changed source at all";
    } else {
      unitFiles = plainFiles.filter((f) => reached.has(f));
      unitReason = `${unitFiles.length} file(s) reached through the import graph and fixture names`;
    }
    chosenSpecs = chooseBrowserSpecs(sel, specs);
  }

  const calcProducts = [...sel.calcProducts];
  const calcRepProducts = [...sel.calcRepProducts].filter((p) => !sel.calcProducts.has(p));
  const {
    full: chosenCalcFull,
    representative: chosenCalcRepresentative,
    changed: chosenCalcChanged,
  } = chooseCalcFiles(calcFiles, calcProducts, calcRepProducts, escalated ? [] : routingChanged.filter((p) => TEST_FILE.test(p)));
  const chosenCalc = [...chosenCalcFull, ...chosenCalcRepresentative, ...chosenCalcChanged];

  const plan = [];
  plan.push({ tier: "gates", run: true, what: "fixture sync, diya-gl parity, deploy filter coverage, prettier", est: "~2m" });
  plan.push({ tier: "unit", run: true, what: unitReason, est: unitFiles.length > 60 ? "~3m" : "seconds" });
  plan.push({
    tier: "calc",
    run: chosenCalc.length > 0,
    what: chosenCalc.length
      ? [
          chosenCalcFull.length ? `${chosenCalcFull.length} LibreOffice file(s) for ${calcProducts.join(", ")}` : null,
          chosenCalcRepresentative.length
            ? `${chosenCalcRepresentative.length} representative file(s) for ${calcRepProducts.join(", ")}`
            : null,
          chosenCalcChanged.length ? `${chosenCalcChanged.length} changed LibreOffice file(s)` : null,
        ]
          .filter(Boolean)
          .join("; ")
      : "nothing in the diff reaches a generator, template, tax data file or fixture",
    est: `~${Math.max(1, calcProducts.length * 4 + chosenCalcRepresentative.length + chosenCalcChanged.length)}m`,
  });
  plan.push({
    tier: "browser",
    run: chosenSpecs.length > 0,
    what: chosenSpecs.length ? `${chosenSpecs.length} spec(s)` : "nothing in the diff reaches diya-gl/, a page or a browser asset",
    est: `~${Math.max(1, Math.round(chosenSpecs.length * 0.8))}m`,
  });
  plan.push({
    tier: "infra",
    run: sel.infra,
    what: sel.infra ? "mvnw verify, cdk synth" : "nothing in the diff reaches cdk-spreadsheets/, pom.xml or infra/",
    est: "~2m",
  });

  console.log("=== test scope ===");
  if (escalated) console.log(`ESCALATED to the full set: ${escalated}`);
  else console.log(baseLine);
  if (changed.length) {
    for (const p of changed.slice(0, 40)) console.log(`  ${p}`);
    if (changed.length > 40) console.log(`  ... and ${changed.length - 40} more`);
  }
  console.log("");
  for (const row of plan) {
    const delegated = allowed && !allowed.has(row.tier) && row.run;
    const mark = delegated ? "DELEGATED" : row.run ? "RUN      " : "skipped  ";
    console.log(`  ${mark} ${row.tier.padEnd(8)} ${row.what}${row.run && !delegated ? `  (${row.est})` : ""}`);
    if (delegated)
      console.log(`           ^ TEST_SCOPE_TIERS=${process.env.TEST_SCOPE_TIERS} excludes this tier; another job or run must cover it`);
    for (const line of (sel.why.get(row.tier) || []).slice(0, 6)) console.log(`           <- ${line}`);
  }
  if (sel.extras.size) {
    // The extras ride the gates tier, so TEST_SCOPE_TIERS delegates them with it.
    const extrasDelegated = allowed && !allowed.has("gates");
    console.log(`  ${extrasDelegated ? "DELEGATED" : "RUN      "} extras   ${[...sel.extras].join(", ")}`);
    if (extrasDelegated)
      console.log(`           ^ TEST_SCOPE_TIERS=${process.env.TEST_SCOPE_TIERS} excludes this tier; another job or run must cover it`);
  }
  if (skipLibreOffice && chosenCalc.length)
    console.log("  NOTE     SKIP_LIBREOFFICE=1 is set, so the calc tier will report no recalculation coverage");
  console.log("");

  if (planOnly) {
    console.log("--plan: nothing was run.");
    process.exit(0);
  }

  checkNoLiveConflictingProcesses();

  const shard = shardFlags();
  const treeHash = workingTreeHash();
  const results = [];
  const delegatedTiers = [];

  function willRun(tier, run) {
    if (!run) return false;
    if (allowed && !allowed.has(tier)) {
      delegatedTiers.push(tier);
      return false;
    }
    return true;
  }

  // Whether each tier after gates would run at all, and the label the
  // VERDICT line and the summary use for it -- computed once, ahead of the
  // gates tier, so a gates failure can name what it is not running without
  // re-deriving the selection.
  const runFlags = {
    unit: true,
    calc: chosenCalc.length > 0,
    browser: chosenSpecs.length > 0,
    infra: sel.infra,
  };
  const tierLabel = {
    unit: `unit(${unitFiles.length})`,
    calc: `calc(${[...new Set([...calcProducts, ...calcRepProducts])].join("+")})`,
    browser: `browser(${chosenSpecs.length})`,
    infra: "infra",
  };

  let exitCode = 0;
  let gatesFailed = false;
  const notRun = [];

  if (willRun("gates", true)) {
    const steps = [
      ["fixture sync", "node", ["app/bin/extract-scenarios.js"]],
      ["fixture sync diff", "git", ["diff", "--exit-code", "app/test/fixtures/", "examples/"]],
      ["diya-gl parity", "diya-gl/parity.sh", []],
      ["deploy filter coverage", "node", ["scripts/check-deploy-filter-coverage.mjs"]],
      ["prettier", "npx", ["prettier", "--check", "."]],
    ];
    for (const extra of sel.extras) steps.push([extra, "npm", ["run", extra]]);
    const gates = await runSteps(steps, {}, "gates");
    results.push(["gates", gates.code, gates.durationMs]);
    if (gates.code) {
      exitCode = 1;
      gatesFailed = true;
      // Known RED at whatever the gates tier's own duration was. Measured
      // twice: a full run spent 34m52s reporting a prettier failure that
      // was known at minute 2, because unit, calc and browser ran to
      // completion behind it. Stop here instead.
      notRun.push(...tiersAfterGates(runFlags).map((t) => tierLabel[t]));
      console.log(`\ngates FAILED; ${notRun.length ? `${notRun.join(", ")} not run` : "nothing else was going to run"}`);
    }
  }

  if (!gatesFailed && willRun("unit", true)) {
    const steps = [
      ["sitemaps", "node", ["app/bin/build-sitemaps.js"]],
      ["donate page", "node", ["scripts/build-donate-page.mjs"]],
      // The unit tests read the schema copies this step writes under
      // web/diya-gl.co.uk/public/schema, which are gitignored and go stale
      // on a machine that has not rebuilt them since the schemas changed.
      ["diya-gl bundle", "node", ["scripts/build-diya-gl-bundle.mjs"]],
    ];
    if (unitFiles.length) {
      steps.push(["unit", "npx", ["vitest", "run", "--project", "unit-tests", ...VITEST_REPORTERS, ...shard.vitest, ...unitFiles]]);
    } else {
      console.log("\n--- unit: no test file in the repo reaches this diff");
    }
    const unit = await runSteps(steps, {}, "unit");
    results.push([tierLabel.unit, unit.code, unit.durationMs]);
    if (unit.code) exitCode = 1;
  }

  if (!gatesFailed && willRun("calc", chosenCalc.length > 0)) {
    const calc = await runSteps(
      [["calc", "npx", ["vitest", "run", "--project", "unit-tests", ...VITEST_REPORTERS, ...shard.vitest, ...chosenCalc]]],
      {},
      "calc",
    );
    results.push([tierLabel.calc, calc.code, calc.durationMs]);
    if (calc.code) exitCode = 1;
  }

  if (!gatesFailed && willRun("browser", chosenSpecs.length > 0)) {
    const steps = [
      ["packages", "node", ["app/bin/build-packages.js", "--years", "2"]],
      ["product pages", "node", ["app/bin/build-product-pages.js"]],
      ["sitemaps", "node", ["app/bin/build-sitemaps.js"]],
      ["knowledge base", "node", ["app/bin/build-knowledge-base.js"]],
      ["donate page", "node", ["scripts/build-donate-page.mjs"]],
      ["provenance data", "node", ["scripts/build-provenance-data.mjs"]],
      ["diya-gl bundle", "node", ["scripts/build-diya-gl-bundle.mjs"]],
      ["runners", "node", ["scripts/build-runner.mjs"]],
      ["browser", "npx", ["playwright", "test", "--project=browser-tests", "--reporter=line", ...shard.playwright, ...chosenSpecs]],
    ];
    const browser = await runSteps(steps, {}, "browser");
    results.push([tierLabel.browser, browser.code, browser.durationMs]);
    if (browser.code) exitCode = 1;
  }

  if (!gatesFailed && willRun("infra", sel.infra)) {
    const infra = await runSteps(
      [
        ["maven verify", "./mvnw", ["--errors", "clean", "verify"]],
        ["cdk synth", "npm", ["run", "cdk:synth"]],
      ],
      {},
      "infra",
    );
    results.push([tierLabel.infra, infra.code, infra.durationMs]);
    if (infra.code) exitCode = 1;
  }

  const failed = results.filter(([, code]) => code !== 0).map(([name]) => name);
  const partial = [];
  if (skipLibreOffice && results.some(([name]) => name.startsWith("calc("))) partial.push("libreoffice skipped");
  if (process.env.TEST_SCOPE_SHARD) partial.push(`shard ${process.env.TEST_SCOPE_SHARD}`);
  if (delegatedTiers.length) partial.push(`tiers delegated: ${delegatedTiers.join(", ")}`);

  const verdict = failed.length ? "RED" : partial.length ? `PARTIAL (${partial.join("; ")})` : "GREEN";
  const summary = results.map(([name, code, durationMs]) => `${name} ${code === 0 ? "ok" : "FAILED"} ${fmt(durationMs)}`).join(", ");
  if (verdict === "GREEN") {
    const ranTierNames = results.map(([name]) => name.split("(")[0]);
    const markerHash = writeGreenMarker({ hash: treeHash, mergeBase: markerBase, ranTierNames });
    if (markerHash) console.log(`  marker   target/test-scope/green-${markerHash} (base ${markerBase}, tiers ${ranTierNames.join(",")})`);
  }
  const notRunSuffix = notRun.length ? `; not run: ${notRun.join(", ")}` : "";
  console.log(`\nVERDICT: ${verdict}  ${summary || "nothing ran"}${notRunSuffix}  ${fmt(Date.now() - started)}`);
  if (failed.includes("gates")) console.log("A parity failure is fixed at source, or refreshed deliberately with npm run parity:refresh.");
  process.exit(exitCode);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await main();
}
