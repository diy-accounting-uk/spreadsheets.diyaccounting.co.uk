// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// template-trees.test.js — the site serves every product's workbook templates
// as app/templates holds them, at the one address that the engine reads.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHash } from "crypto";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "fs";
import { tmpdir } from "os";
import { dirname, join, relative, resolve } from "path";
import { fileURLToPath } from "url";
import { writeTemplates } from "../../scripts/build-diya-gl-bundle.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const TEMPLATES = resolve(ROOT, "app", "templates");

const filesUnder = (dir) =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(dir, join(entry.parentPath, entry.name)))
    .sort();
const sha256 = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");

describe("the template tree", () => {
  let out;
  beforeAll(() => {
    out = mkdtempSync(join(tmpdir(), "diya-gl-template-trees-"));
  });
  afterAll(() => rmSync(out, { recursive: true, force: true }));

  it("gives every product's meta and workbooks as app/templates holds them", () => {
    const current = resolve(out, "current");
    const written = writeTemplates(current);
    expect(written.bst).toEqual(["meta.toml", "bst-excel.xlsx"]);
    expect(written.taxi).toEqual(["meta.toml", "taxi-excel.xlsx"]);
    expect([written.se.length, written.ltd.length]).toEqual([10, 15]);
    const files = filesUnder(current);
    expect(files).toHaveLength(30);
    for (const name of files) expect(sha256(resolve(current, name)), name).toBe(sha256(resolve(TEMPLATES, name)));
  });
});
