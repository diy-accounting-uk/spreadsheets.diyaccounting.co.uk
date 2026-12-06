// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// brew-formula.test.js — the rewrite that points the tap's formula at a local
// tarball changes its url and sha256 lines and nothing else.

import { describe, it, expect } from "vitest";
import { execFileSync } from "child_process";
import { mkdtempSync, writeFileSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join, resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { pointFormulaAt } from "../../scripts/brew-formula.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

const TAP_FORMULA = `# SPDX-License-Identifier: Apache-2.0
# Copyright (C) 2006-2026 DIY Accounting Limited
class DiyaGl < Formula
  desc "Bookkeeping from the command line: recalculate, read and write DIYA-GL books"
  homepage "https://spreadsheets.diyaccounting.co.uk/diya-gl.html"
  url "https://registry.npmjs.org/@diy-accounting-uk/diya-gl/-/diya-gl-1.2.108.tgz"
  sha256 "044a8f33a2625724c4447ad490259a106dbfd8da76e613f380a24e99a3041982"
  license "Apache-2.0"

  depends_on "node"

  def install
    system "npm", "install", *std_npm_args
    bin.install_symlink Dir["#{libexec}/bin/*"]
  end

  test do
    output = shell_output("#{bin}/diya-gl 2>&1", 1)
    assert_match "Usage: diya-gl", output
  end
end
`;

const LOCAL = {
  url: "file:///tarball/diy-accounting-uk-diya-gl-1.2.110.tgz",
  sha256: "a".repeat(64),
};

describe("pointFormulaAt", () => {
  const rewritten = pointFormulaAt(TAP_FORMULA, LOCAL);
  const before = TAP_FORMULA.split("\n");
  const after = rewritten.split("\n");

  it("replaces the url and the sha256", () => {
    expect(after[5]).toBe(`  url "${LOCAL.url}"`);
    expect(after[6]).toBe(`  sha256 "${LOCAL.sha256}"`);
  });

  it("leaves every other line as it was", () => {
    expect(after).toHaveLength(before.length);
    const changed = after.map((line, i) => (line === before[i] ? null : i)).filter((i) => i !== null);
    expect(changed).toEqual([5, 6]);
  });

  it("refuses a formula with no url line or with two", () => {
    expect(() => pointFormulaAt(TAP_FORMULA.replace(/^\s*url .*\n/m, ""), LOCAL)).toThrow("0 url lines");
    expect(() => pointFormulaAt(TAP_FORMULA.replace(/^(\s*url .*\n)/m, "$1$1"), LOCAL)).toThrow("2 url lines");
  });

  it("refuses a sha256 that is not 64 hex digits", () => {
    expect(() => pointFormulaAt(TAP_FORMULA, { ...LOCAL, sha256: "abc" })).toThrow("Not a sha256");
  });
});

describe("brew-formula.mjs on the command line", () => {
  it("writes the rewritten formula to stdout", () => {
    const dir = mkdtempSync(join(tmpdir(), "brew-formula-"));
    try {
      const path = join(dir, "diya-gl.rb");
      writeFileSync(path, TAP_FORMULA);
      const out = execFileSync("node", [resolve(ROOT, "scripts", "brew-formula.mjs"), path, LOCAL.url, LOCAL.sha256], {
        encoding: "utf8",
      });
      expect(out).toBe(pointFormulaAt(TAP_FORMULA, LOCAL));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
