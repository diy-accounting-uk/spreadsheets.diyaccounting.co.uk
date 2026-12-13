// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-spec-page.test.js — the published format spec page is the one the
// generator builds today, and it names every field the two schemas declare.

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { buildDiyaGlSpecHtml } from "../bin/build-diya-gl-spec.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, "..", "..");
const PUBLIC_DIR = resolve(REPO_ROOT, "web", "spreadsheets.diyaccounting.co.uk", "public");
const DIYA_GL_DIR = resolve(REPO_ROOT, "web", "diya-gl.co.uk", "public");

const published = readFileSync(resolve(DIYA_GL_DIR, "spec.html"), "utf8");

function fieldNames(schemaFile) {
  const schema = JSON.parse(readFileSync(resolve(PUBLIC_DIR, "schema", schemaFile), "utf8"));
  const names = [];
  const walk = (node) => {
    for (const [key, child] of Object.entries(node.properties || {})) {
      names.push(key);
      const resolved = child.$ref ? schema.$defs[child.$ref.replace("#/$defs/", "")] : child;
      if (resolved.properties) walk(resolved);
      const items = resolved.items && resolved.items.$ref ? schema.$defs[resolved.items.$ref.replace("#/$defs/", "")] : resolved.items;
      if (items && items.properties) walk(items);
    }
  };
  walk(schema);
  return names;
}

describe("the diya-gl spec page", () => {
  it("is the page the generator builds from the schemas, the mappings and the checks", () => {
    expect(buildDiyaGlSpecHtml()).toBe(published);
  });

  it("names every field the book schema declares", () => {
    for (const field of fieldNames("diya-gl-book-v2.schema.json")) {
      expect(published, `book schema field ${field} is missing from the page`).toContain(`${field}<`);
    }
  });

  it("names every field the lines schema declares", () => {
    for (const field of fieldNames("diya-gl-lines-v2.schema.json")) {
      expect(published, `lines schema field ${field} is missing from the page`).toContain(`${field}<`);
    }
  });

  it("names the function and the tool that start a company book from the register", () => {
    expect(published).toContain("buildBookFromRegister");
    expect(published).toContain("new_book_from_register");
  });

  it("names the tool that reads a company book's trial balance", () => {
    expect(published).toContain("<code>trial_balance</code>");
  });

  it("states the wider company number pattern the book schema accepts", () => {
    const schema = JSON.parse(readFileSync(resolve(PUBLIC_DIR, "schema", "diya-gl-book-v2.schema.json"), "utf8"));
    const property = schema.properties.entityInformation.properties["diya-gl:companyNumber"];
    expect(property.pattern).toBe("^([0-9]{8}|[A-Z]{2}[0-9]{6})?$");
    expect(published).toContain("two letters and six digits");
  });

  it("wears the DIYA-GL header, theme control and stylesheet, linking back to the DIYA-GL home", () => {
    expect(published).toContain('<a class="app-mark" href="index.html">DIYA<span>-GL</span></a>');
    expect(published).toContain('<script src="theme.js"></script>');
    expect(published).toContain('<link rel="stylesheet" href="diya-gl.css" />');
    expect(published).toContain('class="icon-btn theme-toggle"');
    expect(published).toContain('<link rel="icon" type="image/svg+xml" href="icon.svg" />');
    expect(published).not.toContain("favicon");
    expect(published).not.toContain("spreadsheets.css");
  });

  it("puts every table in a named scroll box a keyboard can reach", () => {
    const tables = published.match(/<table\b/g).length;
    const boxes = published.match(/<div class="spec-scroll" role="region" tabindex="0" aria-label="[^"]+, scrolls sideways">/g) || [];
    expect(boxes).toHaveLength(tables);
    expect(new Set(boxes).size).toBe(boxes.length);
  });
});
