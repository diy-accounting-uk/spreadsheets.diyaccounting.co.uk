// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// deploy-smoke-test-pass.test.js — the deploy smoke test's mint step gives
// the shared Cognito test user a Resident Pro through a test pass before the
// cloud sign-in case saves a DIYA-GL book, and fetches every Submit script at
// the job's one pin, each at its own Submit path.

import { describe, expect, test } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { load } from "js-yaml";

const workflow = load(readFileSync(join(import.meta.dirname, "..", "..", ".github", "workflows", "deploy.yml"), "utf8"));
const job = workflow.jobs["test-spreadsheets"];
const mint = job.steps.find((step) => step.id === "mint");
const SUBMIT_RAW = "https://raw.githubusercontent.com/diy-accounting-uk/submit.diyaccounting.co.uk/";

describe("the deploy smoke test's Submit scripts", () => {
  test("the mint step redeems a resident-pro-test-pass for the lane user after it mints the user", () => {
    const run = mint.run;
    const mintAt = run.indexOf("node scripts/ensure-cognito-test-user.js");
    const redeemAt = run.indexOf('node scripts/redeem-test-pass.js "prod" spreadsheetsBehaviour resident-pro-test-pass');
    expect(mintAt).toBeGreaterThan(-1);
    expect(redeemAt).toBeGreaterThan(mintAt);
  });

  test("the mint step fetches each script to its Submit path, so the relative imports between them resolve", () => {
    const fetches = [...mint.run.matchAll(/curl -fsSL -o (\S+) "\$\{SUBMIT_RAW\}\/(\S+)"/g)].map(([, output, source]) => [output, source]);
    expect(fetches.map(([, source]) => source).sort()).toEqual([
      "app/lib/passphrase.js",
      "scripts/ensure-cognito-test-user.js",
      "scripts/redeem-test-pass.js",
    ]);
    for (const [output, source] of fetches) expect(output).toBe(source);
  });

  test("every Submit URL in the job names the one pin", () => {
    const runs = job.steps.map((step) => step.run || "").join("\n");
    const urls = runs.match(/https:\/\/raw\.githubusercontent\.com\/diy-accounting-uk\/submit\.diyaccounting\.co\.uk\/[^/"\s]+/g) || [];
    expect(urls.length).toBeGreaterThan(0);
    for (const url of urls) expect(url).toBe(`${SUBMIT_RAW}\${SUBMIT_SCRIPTS_SHA}`);
  });

  test("the pin is a full Submit commit hash", () => {
    expect(job.env.SUBMIT_SCRIPTS_SHA).toMatch(/^[0-9a-f]{40}$/);
  });
});
