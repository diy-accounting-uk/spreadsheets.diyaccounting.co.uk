// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// leg-test-files.test.js — the --reads-output selection keeps the leg's files
// that read the product's own generated output, and only those.

import { describe, it, expect } from "vitest";
import { execFileSync } from "child_process";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { readsOwnOutput } from "../../scripts/leg-test-files.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const legFiles = (...args) =>
  execFileSync("node", ["scripts/leg-test-files.mjs", ...args], { cwd: ROOT, encoding: "utf8" })
    .trim()
    .split("\n");

// The sample sources are assembled from parts, so this file's own text reads no
// example and no packages/ folder, and the selection leaves it to the test job.
const quoted = (word) => '"' + word + '"';
const LATEST = quoted(["ltd", "latest"].join("-"));
const PACKAGES = quoted("packages");
const PACKAGES_CONSTANT = ["PACKAGES", "DIR"].join("_");

describe("readsOwnOutput", () => {
  it("is true for a read of the product's example or of packages/", () => {
    expect(readsOwnOutput("ltd", `const dir = resolve(ROOT, "examples", ${LATEST});`)).toBe(true);
    expect(readsOwnOutput("ltd", `const dir = join(ROOT, ${PACKAGES});`)).toBe(true);
    expect(readsOwnOutput("ltd", `const ${PACKAGES_CONSTANT} = here;`)).toBe(true);
  });

  it("is false for a test that builds its own workbook", () => {
    expect(readsOwnOutput("ltd", `loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd", "full"));`)).toBe(false);
    expect(readsOwnOutput("ltd", `mkdirSync(join(root, ${PACKAGES}), { recursive: true });`)).toBe(false);
  });
});

describe("leg-test-files.mjs --reads-output", () => {
  it("keeps a subset of the leg that holds the package and example readers", () => {
    const leg = legFiles("ltd");
    const output = legFiles("ltd", "--reads-output");
    expect(output.length).toBeLessThan(leg.length);
    for (const file of output) expect(leg).toContain(file);
    expect(output).toContain("app/test/ltd-link-caches.test.js");
    expect(output).toContain("app/test/package-folders.test.js");
    expect(output).not.toContain("app/test/leg-test-files.test.js");
  });

  it("refuses an unknown flag", () => {
    expect(() => execFileSync("node", ["scripts/leg-test-files.mjs", "ltd", "--all"], { cwd: ROOT, stdio: "pipe" })).toThrow();
  });
});
