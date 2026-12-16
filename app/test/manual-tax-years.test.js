// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// A manual's tax years come from the packages a generate run plans, so a run
// that starts from an empty packages/ writes the same manual as one that
// starts from a full one. A guide that fails stops generate.js.

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync } from "fs";
import { execFileSync, spawnSync } from "child_process";
import { dirname, join, resolve } from "path";
import { fileURLToPath } from "url";
import { manualSources } from "../bin/build-manuals.js";
import { manualSource } from "../lib/guide.js";
import { packageTaxYears, parseManual } from "../lib/manual.js";
import { parse as parseTOML } from "smol-toml";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const TARGET = resolve(ROOT, "target");
const MANUALS = manualSources().map((path) => path.slice(ROOT.length + 1));

// The product name each manual's packages carry, from the meta.toml beside it.
function productName(manualPath) {
  return parseTOML(readFileSync(resolve(ROOT, dirname(manualPath), "meta.toml"), "utf8")).product.name;
}

// A copy of the repository's app/ and the references data under a root whose
// packages/ is empty, as a generate workflow has it after `rm -rf packages`.
let emptyRoot;

beforeAll(() => {
  mkdirSync(TARGET, { recursive: true });
  emptyRoot = mkdtempSync(join(TARGET, "manual-tax-years-"));
  cpSync(resolve(ROOT, "app"), join(emptyRoot, "app"), { recursive: true });
  const referencesDir = join("web", "spreadsheets.diyaccounting.co.uk", "public", "data");
  cpSync(resolve(ROOT, referencesDir), join(emptyRoot, referencesDir), { recursive: true });
  symlinkSync(resolve(ROOT, "node_modules"), join(emptyRoot, "node_modules"));
  mkdirSync(join(emptyRoot, "packages"));
});

afterAll(() => {
  rmSync(emptyRoot, { recursive: true, force: true });
});

function yearsUnder(root, manualPath) {
  const script = `import { manualSource } from ${JSON.stringify(join(root, "app", "lib", "guide.js"))};
console.log(JSON.stringify(manualSource(${JSON.stringify(join(root, manualPath))}).manual.years));`;
  return JSON.parse(execFileSync(process.execPath, ["--input-type=module", "-e", script], { cwd: root, encoding: "utf8" }));
}

describe("a manual's tax years", () => {
  it("lists every manual the build writes", () => {
    expect(MANUALS.length).toBeGreaterThanOrEqual(5);
  });

  it.each(MANUALS)(
    "%s lists the same years with packages/ empty, and every year that packages/ holds",
    (manualPath) => {
      const full = packageTaxYears(
        readdirSync(resolve(ROOT, "packages")),
        productName(manualPath),
        parseManual(readFileSync(resolve(ROOT, manualPath), "utf8")).meta.taxData,
      );
      const planned = manualSource(resolve(ROOT, manualPath)).manual.years;
      expect(planned.length).toBeGreaterThan(0);
      // A new tax year joins the plan up to a week before the Monday run commits its first package.
      expect(planned).toEqual(expect.arrayContaining(full));
      expect(yearsUnder(emptyRoot, manualPath)).toEqual(planned);
    },
    30_000,
  );
});

describe("a guide that fails", () => {
  it("makes generate.js exit non-zero", () => {
    const outDir = mkdtempSync(join(TARGET, "guide-fails-"));
    const run = spawnSync(
      process.execPath,
      [resolve(ROOT, "app", "bin", "generate.js"), "--package", "bst", "--years", "se-2025-2026", "--output-dir", outDir],
      {
        cwd: ROOT,
        encoding: "utf8",
        env: { ...process.env, PATH: dirname(process.execPath) },
      },
    );
    rmSync(outDir, { recursive: true, force: true });
    expect(run.status).not.toBe(0);
    expect(run.stderr).toMatch(/pandoc/);
  }, 60_000);
});
