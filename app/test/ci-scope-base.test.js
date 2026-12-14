// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// ci-scope-base.test.js: the commit CI's test jobs route their tiers
// against: the newest ancestor with a GREEN record, or none (every tier)
// when no ancestor has one or the change touches what decides the scope.

import { describe, it, expect } from "vitest";
import { chooseScopeBase, decidesScope } from "../../scripts/ci-scope-base.mjs";

const CANDIDATES = [
  { sha: "c3c3c3c3c3c3", hash: "hash-c3" },
  { sha: "b2b2b2b2b2b2", hash: "hash-b2" },
  { sha: "a1a1a1a1a1a1", hash: "hash-a1" },
];

function choose({ green, changed }) {
  const asked = [];
  const result = chooseScopeBase({
    candidates: CANDIDATES,
    isGreen: (hash) => {
      asked.push(hash);
      return green.includes(hash);
    },
    changedSince: () => changed,
  });
  return { ...result, asked };
}

describe("the scope base for CI's test jobs", () => {
  it("is the newest ancestor with a GREEN record, and looks no further", () => {
    const { base, asked } = choose({ green: ["hash-b2", "hash-a1"], changed: ["web/spreadsheets.diyaccounting.co.uk/public/donate.html"] });
    expect(base).toBe("b2b2b2b2b2b2");
    expect(asked).toEqual(["hash-c3", "hash-b2"]);
  });

  it("is none, so every tier runs, when no ancestor has a GREEN record", () => {
    const { base, reason } = choose({ green: [], changed: ["app/lib/generator.js"] });
    expect(base).toBeNull();
    expect(reason).toMatch(/none of the 3 newest commits has a GREEN record/);
  });

  it("is none when the change since the GREEN ancestor touches a workflow", () => {
    const { base, reason } = choose({ green: ["hash-a1"], changed: ["app/lib/generator.js", ".github/workflows/test.yml"] });
    expect(base).toBeNull();
    expect(reason).toMatch(/touches \.github\/workflows\/test\.yml/);
  });

  it("treats the routing table, package.json and the lockfiles as deciding the scope", () => {
    for (const path of [
      "scripts/test-scope.mjs",
      "scripts/ci-scope-base.mjs",
      "package.json",
      "package-lock.json",
      "diya-gl/package-lock.json",
    ]) {
      expect(decidesScope(path), path).toBe(true);
    }
    for (const path of ["app/lib/generator.js", "web/spreadsheets.diyaccounting.co.uk/public/donate.html", "scripts/build-runner.mjs"]) {
      expect(decidesScope(path), path).toBe(false);
    }
  });
});
