// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// template-trees.test.js — the site serves the workbook templates at two
// addresses: the current ones, and the ones that an engine already published
// to npm reads. The two workbooks kept for that engine are the bytes it was
// published with, and every other file is the same at both addresses.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHash } from "crypto";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "fs";
import { tmpdir } from "os";
import { dirname, join, relative, resolve } from "path";
import { fileURLToPath } from "url";
import { writePublishedEngineTemplates, writeTemplates } from "../../scripts/build-diya-gl-bundle.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const TEMPLATES = resolve(ROOT, "app", "templates");
const KEPT = resolve(ROOT, "app", "templates-1");

const filesUnder = (dir) =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(dir, join(entry.parentPath, entry.name)))
    .sort();
const sha256 = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");
const digests = (dir) => Object.fromEntries(filesUnder(dir).map((name) => [name, sha256(resolve(dir, name))]));

describe("the workbooks kept for a published engine", () => {
  it("are the two Company workbooks, byte for byte as that engine was published with them", () => {
    expect(digests(KEPT)).toEqual({
      "ltd/Financialaccounts.xlsx": "37740e861fbc605b0a1c481400ae9554d516faf10b9e76216b6bbc31f811697a",
      "ltd/Fixedassets.xlsx": "5a58a4432be4eb504035f52e49b989a868b07c44fae17bd6a8b63b72de6eeece",
    });
  });
});

describe("the template trees", () => {
  let out;
  beforeAll(() => {
    out = mkdtempSync(join(tmpdir(), "diya-gl-template-trees-"));
  });
  afterAll(() => rmSync(out, { recursive: true, force: true }));

  it("give every product's meta and workbooks at the current address, as app/templates holds them", () => {
    const current = resolve(out, "current");
    const written = writeTemplates(current);
    expect(written.bst).toEqual(["meta.toml", "bst-excel.xlsx"]);
    expect(written.taxi).toEqual(["meta.toml", "taxi-excel.xlsx"]);
    expect([written.se.length, written.ltd.length]).toEqual([10, 15]);
    const files = filesUnder(current);
    expect(files).toHaveLength(30);
    for (const name of files) expect(sha256(resolve(current, name)), name).toBe(sha256(resolve(TEMPLATES, name)));
  });

  it("give the kept workbooks at the published engine's address, and every other file unchanged", () => {
    const published = resolve(out, "published");
    writePublishedEngineTemplates(published);
    const kept = digests(KEPT);
    const files = filesUnder(published);
    expect(files).toEqual(filesUnder(resolve(out, "current")));
    for (const name of files) expect(sha256(resolve(published, name)), name).toBe(kept[name] ?? sha256(resolve(TEMPLATES, name)));
  });
});
