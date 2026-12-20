// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-view-template-names.test.js — the names the view server proxies to
// the template source: "meta.toml" and "<product>/<file>" with a workbook or
// TOML extension, every such template the repository holds, and nothing else.
// A long hostile name is refused at once.

import { describe, it, expect } from "vitest";
import { readdirSync } from "fs";
import { resolve, dirname, relative, sep } from "path";
import { fileURLToPath } from "url";
import { isTemplateName } from "../lib/diya-gl-view-server.js";

const TEMPLATES = resolve(dirname(fileURLToPath(import.meta.url)), "..", "templates");

function filesUnder(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? filesUnder(resolve(dir, entry.name)) : [relative(TEMPLATES, resolve(dir, entry.name)).split(sep).join("/")],
  );
}

describe("the template names the view server proxies", () => {
  it("allows each workbook and TOML template the repository holds", () => {
    const templates = filesUnder(TEMPLATES).filter((name) => /\.(xlsx|toml)$/.test(name) && !name.includes(" "));
    expect(templates.length).toBeGreaterThan(30);
    expect(templates.filter((name) => !isTemplateName(name))).toEqual([]);
    expect(isTemplateName("meta.toml")).toBe(true);
    expect(isTemplateName("se/Vat.xlsx")).toBe(true);
  });

  it("refuses a name outside the templates, another file type or a deeper path", () => {
    for (const name of [
      "../secret.xlsx",
      "se/../Vat.xlsx",
      "ltd/Dividend Voucher.docx",
      "bst/bst-guide.md",
      "a/b/c.xlsx",
      "SE/Vat.xlsx",
      ".toml",
      "se/.xlsx",
      "",
    ]) {
      expect(isTemplateName(name), name).toBe(false);
    }
  });

  it("refuses a long hostile name at once", () => {
    const hostile = `${"a".repeat(50_000)}/${"a.".repeat(50_000)}!`;
    const started = performance.now();
    expect(isTemplateName(hostile)).toBe(false);
    expect(isTemplateName(`${"a".repeat(150)}.${"x".repeat(40)}!`)).toBe(false);
    expect(performance.now() - started).toBeLessThan(50);
  });
});
