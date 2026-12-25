// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// excel-sweep-release.test.js — a diya-gl release waits for a clean Excel
// sweep of the commit it releases: the publish job reads the commit's
// excel-sweep status before it decides to publish, push the image, tag or
// roll the version; and the fixture packages the sweep opens beside the
// committed ones are written by one command.

import { describe, it, expect } from "vitest";
import { readFileSync, existsSync, mkdtempSync } from "fs";
import { resolve, dirname, join, relative } from "path";
import { fileURLToPath } from "url";
import { tmpdir } from "os";
import { execFileSync } from "child_process";
import { load as loadYaml } from "js-yaml";
import { writeSweepSet, SWEEP_BOOKS } from "../bin/write-sweep-set.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const workflow = (name) => loadYaml(readFileSync(resolve(ROOT, ".github", "workflows", name), "utf8"));

const publish = workflow("publish-diya-gl.yml");
const decide = publish.jobs.publish.steps.find((step) => step.id === "version");

// Run the decision step's own script with npm, docker, git and gh stood in by
// shell functions, and read what it writes to GITHUB_OUTPUT.
function decideWith(sweepState) {
  const dir = mkdtempSync(join(tmpdir(), "sweep-gate-"));
  const output = join(dir, "output");
  const stubs = [
    'node() { echo "1.2.3"; }',
    "npm() { return 1; }",
    'docker() { if [ "$1" = manifest ]; then return 1; fi; cat >/dev/null; return 0; }',
    'git() { if [ "$1" = rev-parse ]; then echo abc123; return 0; fi; return 2; }',
    `gh() { echo "${sweepState}"; }`,
  ].join("\n");
  const script = decide.run.replace(/\$\{\{ github\.actor \}\}/g, "actor");
  execFileSync("bash", ["-c", `set -e\n${stubs}\n${script}`], {
    env: { PATH: process.env.PATH, GITHUB_OUTPUT: output, GITHUB_REPOSITORY: "owner/repo", GHCR_TOKEN: "t", GH_TOKEN: "t" },
    encoding: "utf8",
  });
  return Object.fromEntries(
    readFileSync(output, "utf8")
      .trim()
      .split("\n")
      .map((line) => line.split("=")),
  );
}

describe("the diya-gl release waits for a clean Excel sweep", () => {
  it("publishes, pushes, tags and rolls when the commit carries a successful excel-sweep status", () => {
    expect(decideWith("success")).toMatchObject({ publish: "true", image: "true", finish: "true" });
  });

  it("does none of them when the status is missing or failed", () => {
    expect(decideWith("")).toMatchObject({ publish: "false", image: "false", finish: "false" });
    expect(decideWith("failure")).toMatchObject({ publish: "false", image: "false", finish: "false" });
  });

  it("writes each output once", () => {
    const keys = decide.run.match(/echo "(publish|image|finish)=/g);
    expect(keys).toEqual(['echo "publish=', 'echo "image=', 'echo "finish=']);
  });

  it("lets the publish job and the deploy job that calls it read commit statuses", () => {
    expect(publish.jobs.publish.permissions.statuses).toBe("read");
    expect(workflow("deploy.yml").jobs["publish-diya-gl"].permissions.statuses).toBe("read");
  });
});

describe("the fixture packages the sweep opens", () => {
  it("are written, unzipped, one folder per fixture book", async () => {
    const out = mkdtempSync(join(tmpdir(), "sweep-set-"));
    const written = await writeSweepSet(out);
    const folders = [...new Set(written.map((path) => relative(out, path).split("/")[0]))];
    expect(folders).toEqual(Object.keys(SWEEP_BOOKS));
    expect(written.filter((path) => path.endsWith(".xlsx")).length).toBeGreaterThanOrEqual(folders.length);
    expect(written.every((path) => existsSync(path))).toBe(true);
  }, 120000);
});
