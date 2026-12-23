// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// test-scope-routing.test.js — the routing table in scripts/test-scope.mjs
// is pure (no git, no subprocess), so it is exercised directly here rather
// than through the CLI. Each case is a single changed path, matching how
// CQ-36 measured the router's --plan output for the same paths.

import { describe, it, expect, afterEach } from "vitest";
import { execFileSync } from "child_process";
import { existsSync, readFileSync, rmSync } from "fs";
import { resolve, dirname, join } from "path";
import { fileURLToPath } from "url";
import {
  MARKER_DIR,
  PRODUCTS,
  REPRESENTATIVE_CALC,
  select,
  chooseBrowserSpecs,
  chooseCalcFiles,
  workingTreeHash,
  writeGreenMarker,
  tiersAfterGates,
  shardFlags,
} from "../../scripts/test-scope.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

describe("routing table: docs, skills, lockfile, dependency and router-script paths", () => {
  it("adds nothing for a root markdown file", () => {
    const sel = select(["CLAUDE.md"]);
    expect(sel.calcProducts.size).toBe(0);
    expect(sel.calcRepProducts.size).toBe(0);
    expect(sel.browserAll).toBe(false);
    expect(sel.infra).toBe(false);
    expect(sel.unitAll).toBe(false);
  });

  it("adds nothing for a skill file under .claude/", () => {
    const sel = select([".claude/skills/do-next/SKILL.md"]);
    expect(sel.calcProducts.size).toBe(0);
    expect(sel.calcRepProducts.size).toBe(0);
    expect(sel.browserAll).toBe(false);
    expect(sel.infra).toBe(false);
    expect(sel.unitAll).toBe(false);
  });

  it("forces the full unit tier for package-lock.json, and nothing else", () => {
    const sel = select(["package-lock.json"]);
    expect(sel.unitAll).toBe(true);
    expect(sel.unitAllReasons).toEqual(["lockfile"]);
    expect(sel.calcProducts.size).toBe(0);
    expect(sel.calcRepProducts.size).toBe(0);
    expect(sel.browserAll).toBe(false);
    expect(sel.infra).toBe(false);
  });

  it("keeps package.json escalating every tier", () => {
    const sel = select(["package.json"]);
    expect([...sel.calcProducts].sort()).toEqual([...PRODUCTS].sort());
    expect(sel.browserAll).toBe(true);
    expect(sel.infra).toBe(true);
  });

  it("narrows the router's own file to one representative calc file per product", () => {
    const sel = select(["scripts/test-scope.mjs"]);
    expect(sel.calcProducts.size).toBe(0);
    expect([...sel.calcRepProducts].sort()).toEqual([...PRODUCTS].sort());
    expect(sel.browserAll).toBe(false);
    expect(sel.infra).toBe(false);
  });

  it("adds nothing for a root markdown file other than CLAUDE.md", () => {
    const sel = select(["README.md"]);
    expect(sel.calcProducts.size).toBe(0);
    expect(sel.calcRepProducts.size).toBe(0);
    expect(sel.browserAll).toBe(false);
    expect(sel.infra).toBe(false);
    expect(sel.unitAll).toBe(false);
  });

  it("names one calc file per product, and every named file exists in the repo's test files", () => {
    expect(Object.keys(REPRESENTATIVE_CALC).sort()).toEqual([...PRODUCTS].sort());
    for (const file of Object.values(REPRESENTATIVE_CALC)) {
      expect(() => readFileSync(resolve(ROOT, file), "utf8")).not.toThrow();
    }
  });
});

describe("product sheets routing", () => {
  it("routes a shared product-sheets file to the se and ltd calc and browser tiers", () => {
    const sel = select(["app/lib/product-sheets/format.js"]);
    expect([...sel.calcProducts].sort()).toEqual(["ltd", "se"]);
    expect([...sel.browserProducts].sort()).toEqual(["ltd", "se"]);
  });
});

describe("browser spec routing: un-tokened specs that cover multiple products", () => {
  it("chooseBrowserSpecs selects diya-gl-render-coverage for se.js changes", () => {
    const sel = select(["app/products/se.js"]);
    const allSpecs = [
      "web/browser-tests/diya-gl-render-coverage.browser.test.js",
      "web/browser-tests/diya-gl-se.browser.test.js",
      "web/browser-tests/diya-gl-bst.browser.test.js",
      "web/browser-tests/diya-gl-ltd-render-coverage.browser.test.js",
    ];
    const chosen = chooseBrowserSpecs(sel, allSpecs);
    expect(chosen).toContain("web/browser-tests/diya-gl-render-coverage.browser.test.js");
    expect(chosen).toContain("web/browser-tests/diya-gl-se.browser.test.js");
    expect(chosen).not.toContain("web/browser-tests/diya-gl-bst.browser.test.js");
    expect(chosen).not.toContain("web/browser-tests/diya-gl-ltd-render-coverage.browser.test.js");
  });

  it("chooseBrowserSpecs does not select diya-gl-render-coverage for ltd.js changes", () => {
    const sel = select(["app/products/ltd.js"]);
    const allSpecs = [
      "web/browser-tests/diya-gl-render-coverage.browser.test.js",
      "web/browser-tests/diya-gl-se.browser.test.js",
      "web/browser-tests/diya-gl-bst.browser.test.js",
      "web/browser-tests/diya-gl-ltd-render-coverage.browser.test.js",
    ];
    const chosen = chooseBrowserSpecs(sel, allSpecs);
    expect(chosen).not.toContain("web/browser-tests/diya-gl-render-coverage.browser.test.js");
    expect(chosen).toContain("web/browser-tests/diya-gl-ltd-render-coverage.browser.test.js");
    expect(chosen).not.toContain("web/browser-tests/diya-gl-se.browser.test.js");
  });
});

describe("browser spec routing: the diya-gl.co.uk site root", () => {
  it("runs the whole diya-gl suite for a file shared by every page", () => {
    const sel = select(["web/diya-gl.co.uk/public/shell.js"]);
    const allSpecs = [
      "web/browser-tests/diya-gl-bst.browser.test.js",
      "web/browser-tests/diya-gl-se.browser.test.js",
      "web/browser-tests/spreadsheets-content.browser.test.js",
    ];
    const chosen = chooseBrowserSpecs(sel, allSpecs);
    expect(chosen).toContain("web/browser-tests/diya-gl-bst.browser.test.js");
    expect(chosen).toContain("web/browser-tests/diya-gl-se.browser.test.js");
    expect(chosen).not.toContain("web/browser-tests/spreadsheets-content.browser.test.js");
  });

  it("narrows to one product's specs for a file under products/", () => {
    const sel = select(["web/diya-gl.co.uk/public/products/bst-forms.js"]);
    const allSpecs = [
      "web/browser-tests/diya-gl-bst.browser.test.js",
      "web/browser-tests/diya-gl-se.browser.test.js",
      "web/browser-tests/diya-gl-ltd.browser.test.js",
    ];
    const chosen = chooseBrowserSpecs(sel, allSpecs);
    expect(chosen).toEqual(["web/browser-tests/diya-gl-bst.browser.test.js"]);
  });
});

// CQ-46: the router stops after a failed gates tier instead of running
// unit, calc, browser and infra behind it. tiersAfterGates is the pure
// decision main() acts on; it is tested directly here rather than by
// forcing a real gates failure through a subprocess.
describe("chooseCalcFiles", () => {
  const calcFiles = [
    "app/test/ltd-precision-code.test.js",
    "app/test/ltd-journals-recalc.test.js",
    "app/test/se-precision-code.test.js",
    "app/test/roundtrip-verify.test.js",
  ];

  it("runs a changed LibreOffice-gated test file when no route sends its product", () => {
    expect(chooseCalcFiles(calcFiles, [], [], ["app/test/ltd-journals-recalc.test.js", "app/test/plain.test.js"])).toEqual({
      full: [],
      representative: [],
      changed: ["app/test/ltd-journals-recalc.test.js"],
    });
  });

  it("lists a changed file once, under the products a route already runs in full", () => {
    const chosen = chooseCalcFiles(calcFiles, ["ltd"], [], ["app/test/ltd-journals-recalc.test.js"]);
    expect(chosen.full).toEqual([
      "app/test/ltd-precision-code.test.js",
      "app/test/ltd-journals-recalc.test.js",
      "app/test/roundtrip-verify.test.js",
    ]);
    expect(chosen.changed).toEqual([]);
  });

  it("runs only the representative file of a product owed that alone", () => {
    expect(chooseCalcFiles(calcFiles, [], ["se"], [])).toEqual({
      full: [],
      representative: ["app/test/se-precision-code.test.js"],
      changed: [],
    });
  });
});

describe("tiersAfterGates", () => {
  it("lists only the tiers flagged to run, in tier order, excluding gates", () => {
    expect(tiersAfterGates({ unit: true, calc: false, browser: true, infra: false })).toEqual(["unit", "browser"]);
  });

  it("returns nothing when nothing after gates was going to run", () => {
    expect(tiersAfterGates({ unit: false, calc: false, browser: false, infra: false })).toEqual([]);
  });

  it("returns every tier when everything was going to run", () => {
    expect(tiersAfterGates({ unit: true, calc: true, browser: true, infra: true })).toEqual(["unit", "calc", "browser", "infra"]);
  });
});

// CQ-34: the GREEN marker .githooks/pre-push looks up before re-running a
// suite that just passed on this exact tree.
describe("writeGreenMarker", () => {
  let written = null;

  afterEach(() => {
    if (written && existsSync(written)) rmSync(written);
    written = null;
  });

  it("writes target/test-scope/green-<hash> with the base and tiers on one line", () => {
    // workingTreeHash() runs a real `git add -A` into a throwaway index,
    // which walks this repo's whole tree (examples/, packages/) and can
    // take several seconds -- the default 5s test timeout is too tight.
    const hash = writeGreenMarker({ hash: workingTreeHash(), mergeBase: "deadbeef", ranTierNames: ["gates", "unit"] });
    written = join(MARKER_DIR, `green-${hash}`);
    expect(existsSync(written)).toBe(true);
    const body = readFileSync(written, "utf8");
    expect(body).toContain("mergeBase=deadbeef");
    expect(body).toContain("tiers=gates,unit");
    expect(body.split("\n").filter(Boolean)).toHaveLength(1);
  }, 20_000);

  const dirty = execFileSync("git", ["status", "--porcelain"], { cwd: ROOT, encoding: "utf8" }).trim().length > 0;

  it.skipIf(dirty)(
    "equals the rev-based hash of HEAD on a clean tree, so a marker the router writes from the working tree still matches what --tree-hash --rev HEAD (used by .githooks/pre-push) reports for the same commit",
    () => {
      // Regression case for a real bug: seeding the throwaway index empty
      // (rather than from the real index) silently dropped paths that are
      // tracked but also match .gitignore (reports/judge-verdict-*.json,
      // *.svg under web/.../diya-gl/ in this repo) and re-hashed mvnw.cmd
      // through its text-conversion filter, producing a hash that could
      // never equal HEAD^{tree} even on a perfectly clean tree. The
      // rev-based path (git read-tree) is not built through `git add -A`
      // at all, so it is not exposed to that bug the same way -- a
      // regression in the working-tree path alone still shows up here as
      // a mismatch between the two.
      const headSha = execFileSync("git", ["rev-parse", "HEAD"], { cwd: ROOT, encoding: "utf8" }).trim();
      expect(workingTreeHash()).toBe(workingTreeHash({ rev: headSha }));
    },
    20_000,
  );

  it("is only ever called from main() behind a GREEN verdict check, never for RED or PARTIAL", () => {
    // writeGreenMarker itself has no notion of verdict; main() is what must
    // never call it except on the GREEN branch. Asserted at the source
    // level because exercising main()'s RED/PARTIAL branches means running
    // the calc/browser/infra tiers for real, which belongs in the router's
    // own end-to-end verification, not the unit tier.
    const src = readFileSync(resolve(ROOT, "scripts/test-scope.mjs"), "utf8");
    // The assignment form, not `function writeGreenMarker(`, which would
    // match the definition rather than the call site.
    const callSite = src.indexOf("= writeGreenMarker(");
    expect(callSite).toBeGreaterThan(-1);
    const guard = src.slice(Math.max(0, callSite - 120), callSite);
    expect(guard).toMatch(/verdict === "GREEN"/);
  });
});

// CQ-40: test.yml's green-check job hashes a commit with workingTreeHash({
// withoutDocs: true }) so a docs-only diff between a PR's merge ref and the
// merge commit later pushed to main (NEXT.md board lines, landed on main
// directly under the docs exception) hashes the same and reuses one GREEN
// record instead of paying for the suite twice.
//
// The behaviour case that distinguishes withoutDocs from a plain hash --
// a tracked Markdown file's content changing -- is proved in
// app/test/test-scope-tree-hash.test.js against a throwaway repo, because
// CQ-51's untracked-non-source exclusion (see the "ignores untracked paths
// that are not source" describe block there) already covers every
// untracked case this repo's own tree could exercise here.
describe("workingTreeHash({ withoutDocs: true })", () => {
  it("prints a 40-hex hash, the same shape as --tree-hash", () => {
    expect(workingTreeHash({ withoutDocs: true })).toMatch(/^[0-9a-f]{40}$/);
  }, 20_000);
});

describe("shardFlags", () => {
  it("adds no flag when no shard is named", () => {
    expect(shardFlags("")).toEqual({ vitest: [], playwright: [] });
  });

  it("gives each runner its part, and lets a part with no file pass", () => {
    expect(shardFlags("2/8")).toEqual({
      vitest: ["--shard=2/8", "--passWithNoTests"],
      playwright: ["--shard=2/8", "--pass-with-no-tests"],
    });
  });

  it.each(["0/4", "5/4", "2", "a/b"])("refuses %s", (raw) => {
    expect(() => shardFlags(raw)).toThrow("TEST_SCOPE_SHARD must be");
  });
});

describe("the test workflow's parts", () => {
  const workflow = readFileSync(join(ROOT, ".github", "workflows", "test.yml"), "utf8");
  const parts = (job) => {
    const start = workflow.indexOf(`\n  ${job}:\n`);
    const body = workflow.slice(start, workflow.indexOf("\n    steps:", start));
    return [...body.matchAll(/"(\d+)\/(\d+)"/g)].map(([, index, count]) => [Number(index), Number(count)]);
  };

  it("runs every part of the browser tier", () => {
    expect(parts("browser-test")).toEqual(Array.from({ length: 8 }, (_, i) => [i + 1, 8]));
  });

  it("runs every part of the unit tier and of the calc tier", () => {
    expect(parts("app-test")).toEqual([
      [1, 2],
      [2, 2],
      [1, 4],
      [2, 4],
      [3, 4],
      [4, 4],
    ]);
  });
});
