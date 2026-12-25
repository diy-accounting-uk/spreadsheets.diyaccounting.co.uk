// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-spec-page.test.js — the format page names every field the two
// schemas declare, and the library reference site around it holds every file
// the page names, at an address that works under the site's path prefix.

import { afterAll, beforeAll, describe, it, expect } from "vitest";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join, resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { ACCOUNT_CODES } from "../lib/account-codes.js";
import { buildDiyaGlSpecHtml, writeLibrarySite } from "../bin/build-diya-gl-spec.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, "..", "..");
const PUBLIC_DIR = resolve(REPO_ROOT, "web", "spreadsheets.diyaccounting.co.uk", "public");

const published = buildDiyaGlSpecHtml();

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
  it("names every field the book schema declares", () => {
    for (const field of fieldNames("diya-gl-book-v5.schema.json")) {
      expect(published, `book schema field ${field} is missing from the page`).toContain(`${field}<`);
    }
  });

  it("names every field the lines schema declares", () => {
    for (const field of fieldNames("diya-gl-lines-v5.schema.json")) {
      expect(published, `lines schema field ${field} is missing from the page`).toContain(`${field}<`);
    }
  });

  it("links to the schemas of the format it states", () => {
    expect(published).toContain("<code>diya-gl/5</code>");
    expect(published).toContain('href="schema/diya-gl-book-v5.schema.json"');
    expect(published).toContain('href="schema/diya-gl-lines-v5.schema.json"');
  });

  it("gives every account of every product its long code beside the old number", () => {
    for (const [chart, accounts] of Object.entries(ACCOUNT_CODES)) {
      for (const { account, longCode } of accounts.filter((entry) => entry.account !== entry.longCode)) {
        const row = published.split("\n").find((line) => line.trim().startsWith(`<tr><td><code>${account}</code></td>`));
        expect(row, `${chart} ${account}`).toContain(`<td><code>${longCode}</code></td>`);
      }
    }
  });

  it("names no account by its old number in the check catalogue", () => {
    const catalogue = published.slice(published.indexOf('<h2 id="checks">'), published.indexOf('<h2 id="zip">'));
    const numbers = new Set(Object.values(ACCOUNT_CODES).flatMap((accounts) => accounts.map(({ account }) => account)));
    const fourDigits = [...catalogue.matchAll(/(?<![\d£,])\d{4}(?![\d,])/g)].map(([digits]) => digits);
    expect(catalogue).toContain("book-ltd-doubtful-debts-within-debtors");
    expect(fourDigits.filter((digits) => numbers.has(digits))).toEqual([]);
  });

  it("names the function and the tool that start a company book from the register", () => {
    expect(published).toContain("buildBookFromRegister");
    expect(published).toContain("new_book_from_register");
  });

  it("names the tool that reads a company book's trial balance", () => {
    expect(published).toContain("<code>trial_balance</code>");
  });

  it("states the wider company number pattern the book schema accepts", () => {
    const schema = JSON.parse(readFileSync(resolve(PUBLIC_DIR, "schema", "diya-gl-book-v5.schema.json"), "utf8"));
    const property = schema.properties.entityInformation.properties["diya-gl:companyNumber"];
    expect(property.pattern).toBe("^([0-9]{8}|[A-Z]{2}[0-9]{6})?$");
    expect(published).toContain("two letters and six digits");
  });

  it("wears the DIYA-GL header, theme control and stylesheet, linking back to the DIYA-GL home", () => {
    expect(published).toContain('<a class="app-mark" href="https://diya-gl.co.uk/">DIYA<span>-GL</span></a>');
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

describe("the library reference site", () => {
  let outDir;
  beforeAll(() => {
    outDir = mkdtempSync(join(tmpdir(), "library-site-"));
    writeLibrarySite(outDir);
  });
  afterAll(() => rmSync(outDir, { recursive: true, force: true }));

  // Every href and src of a page that is not a fragment.
  const addresses = (html) => [...html.matchAll(/\s(?:href|src)="([^"#][^"]*)"/g)].map((match) => match[1]);

  it("holds every file its pages name, and names no path from the host's root", () => {
    for (const page of ["index.html", "spec.html"]) {
      const local = addresses(readFileSync(join(outDir, page), "utf8")).filter((address) => !address.startsWith("https://"));
      expect(local.length, page).toBeGreaterThan(0);
      expect(
        local.filter((address) => address.startsWith("/")),
        page,
      ).toEqual([]);
      expect(
        local.filter((address) => !existsSync(join(outDir, address.split("#")[0]))),
        page,
      ).toEqual([]);
    }
  });

  it("opens the format page from its root address", () => {
    expect(readFileSync(join(outDir, "index.html"), "utf8")).toContain('content="0; url=spec.html"');
  });

  it("holds every published schema file, byte for byte", () => {
    const schemaDir = resolve(PUBLIC_DIR, "schema");
    expect(readdirSync(join(outDir, "schema")).sort()).toEqual(readdirSync(schemaDir).sort());
    for (const file of readdirSync(schemaDir)) {
      expect(readFileSync(join(outDir, "schema", file)).equals(readFileSync(resolve(schemaDir, file))), file).toBe(true);
    }
  });

  it("lists the format page in its sitemap", () => {
    expect(readFileSync(join(outDir, "sitemap.xml"), "utf8")).toContain(
      "<loc>https://diy-accounting-uk.github.io/spreadsheets.diyaccounting.co.uk/spec.html</loc>",
    );
  });
});
