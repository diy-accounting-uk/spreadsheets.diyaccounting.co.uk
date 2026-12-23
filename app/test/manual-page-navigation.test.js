// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// manual-page-navigation.test.js — the contents tree, the chapter links, the
// breadcrumb and the cell strips of a manual's web page.

import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

import { cellStrips, contentsTree, readAnchorList, sectionTree, withChapterLinks, withoutContentsList } from "../lib/manual.js";
import { HELP_PRODUCTS } from "../lib/help-page.js";
import { parseHtml } from "../lib/llms-txt.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const PUBLIC_DIR = resolve(ROOT, "web", "spreadsheets.diyaccounting.co.uk", "public");
const GUIDES = resolve(PUBLIC_DIR, "guides");
const PAGES = [
  ["bst", "bst", "bst-guide"],
  ["bst-getting-started", "bst", "bst-getting-started"],
  ["se", "se", "se-guide"],
  ["ltd", "ltd", "ltd-guide"],
  ["taxi", "taxi", "taxi-guide"],
  ["payslip", "payslip", "payslip-guide"],
];
const section = (level, anchor, title = anchor) => ({ level, anchor, title });
const SECTIONS = [
  section(1, "t"),
  section(2, "c", "Contents"),
  section(2, "vat", "VAT & more"),
  section(3, "file"),
  section(4, "ai"),
  section(3, "trail"),
  section(2, "end"),
];

describe("the contents tree", () => {
  it("nests each section in the one above it, without the title and the Contents list", () => {
    const shape = (nodes) => nodes.map((node) => (node.children.length ? { [node.anchor]: shape(node.children) } : node.anchor));
    expect(shape(sectionTree(SECTIONS))).toEqual([{ vat: [{ file: ["ai"] }, "trail"] }, "end"]);
  });

  it("makes a twisty of each section that holds others, with its own link first", () => {
    const html = contentsTree(sectionTree(SECTIONS), "se.html");
    expect(html.match(/<details>/g)).toHaveLength(2);
    expect(html).toContain('<summary>VAT &amp; more</summary><ul>\n<li><a href="se.html#vat">Go to VAT &amp; more</a></li>');
    expect(html).toContain('<li><a href="se.html#end">end</a></li>');
    expect(html).not.toMatch(/<summary>[^<]*<a/);
  });
});

describe("the page's text", () => {
  const contents = '<h3 id="x-contents">Contents</h3>\n<ul>\n<li><a href="#vat">VAT</a></li>\n</ul>\n';
  const text = '<h2 id="t">T</h2>\n<h3 id="vat">VAT</h3>\n<p>a</p>\n<h3 id="end">End</h3>\n<p>b</p>\n<aside id="footnotes">n</aside>';

  it("gives up its own Contents list and keeps the list's id for the tree", () => {
    const whole = text.replace('<h3 id="vat">', `${contents}<h3 id="vat">`);
    expect(withoutContentsList(whole)).toEqual({ fragment: text, contentsId: "x-contents" });
    expect(withoutContentsList(text)).toEqual({ fragment: text, contentsId: "contents" });
  });

  it("ends each chapter with the next one and the contents, the last before the notes", () => {
    expect(withChapterLinks(text, [section(2, "vat"), section(2, "end", "End")], "x-contents")).toBe(
      '<h2 id="t">T</h2>\n<h3 id="vat">VAT</h3>\n<p>a</p>\n<p class="chapter-links"><a href="#end">Next: End</a> <a href="#x-contents">Contents</a></p>\n' +
        '<h3 id="end">End</h3>\n<p>b</p>\n<p class="chapter-links"><a href="#x-contents">Contents</a></p>\n<aside id="footnotes">n</aside>',
    );
    expect(() => withChapterLinks(text, [section(2, "gone")], "x")).toThrow("no chapter heading with the id gone");
  });
});

describe("a cell strip", () => {
  const plain = (html) => parseHtml(html).textContent;

  it("marks the file, the tab and the cell of a Where line and keeps its words", () => {
    const line = "<p>Where: Sales.xlsx, tab <code>Apr</code>, <code>Apr!H2</code>; <code>Dividend Voucher.docx</code>.</p>";
    const strip = cellStrips(line);
    expect(strip).toContain('<span class="strip-file">Sales.xlsx</span>');
    expect(strip).toContain('<code class="strip-tab">Apr</code>');
    expect(strip).toContain('<span class="strip-name">H2</span>');
    expect(strip).toContain('<span class="strip-file">Dividend Voucher.docx</span>');
    expect(plain(strip)).toBe(plain(line));
  });

  it("leaves every other paragraph alone", () => {
    expect(cellStrips("<p>Type 0 in <code>Apr!H2</code>.</p>")).toBe("<p>Type 0 in <code>Apr!H2</code>.</p>");
  });

  it("is on each Where line of each manual", () => {
    for (const [page, product, source] of PAGES) {
      const lines = readFileSync(resolve(ROOT, "app", "templates", product, `${source}.md`), "utf8").match(/^Where: /gm) || [];
      const html = readFileSync(resolve(GUIDES, `${page}.html`), "utf8");
      expect((html.match(/class="cell-strip"/g) || []).length, page).toBe(lines.length);
    }
  });
});

describe.each(PAGES)("guides/%s.html", (page, product, source) => {
  const html = readFileSync(resolve(GUIDES, `${page}.html`), "utf8");
  const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((match) => match[1]);
  const tree = html.slice(html.indexOf('<nav aria-label="Contents">'), html.indexOf("</details>\n      <article"));

  it("has every published anchor once", () => {
    const anchors = readAnchorList(resolve(ROOT, "app", "templates", product, `${source}.anchors.toml`));
    expect(anchors.length).toBeGreaterThan(20);
    for (const anchor of anchors)
      expect(
        ids.filter((id) => id === anchor),
        anchor,
      ).toHaveLength(1);
  });

  it("links only to ids on the page and to files of the site", () => {
    for (const [, href] of html.matchAll(/ href="([^"]+)"/g)) {
      if (href.startsWith("#")) expect(ids, href).toContain(decodeURIComponent(href.slice(1)));
      else if (!/^https?:|^mailto:/.test(href)) {
        const path = decodeURIComponent(href.split(/[?#]/)[0]);
        expect(existsSync(resolve(GUIDES, path)), href).toBe(true);
      }
    }
  });

  it("has a tree of every section, and a link at the end of each chapter", () => {
    const sidecar = JSON.parse(readFileSync(resolve(GUIDES, `${page}.index.json`), "utf8"));
    const listed = sidecar.sections.filter((one) => one.level > 1 && one.title !== "Contents");
    expect([...tree.matchAll(/href="#([^"]+)"/g)].map((match) => match[1])).toEqual(listed.map((one) => one.anchor));
    expect(html.match(/class="chapter-links"/g)).toHaveLength(listed.filter((one) => one.level === 2).length);
  });

  it("starts from Help and names its product", () => {
    const { name } = HELP_PRODUCTS.find((info) => info.product === product);
    const crumbs = html.match(/<nav class="breadcrumb"[\s\S]*?<\/nav>/)[0].match(/<li[\s\S]*?<\/li>/g);
    expect(crumbs[0]).toBe('<li><a href="index.html">Help</a></li>');
    expect(crumbs[1]).toBe(`<li><a href="${product}/index.html">${name}</a></li>`);
    expect(crumbs[2]).toBe(`<li aria-current="page">${page === product ? "Manual" : "Getting Started"}</li>`);
    const links = html.match(/<p class="manual-links">.*<\/p>/)[0];
    for (const text of ["PDF", "Word file", `Download the ${name} package`]) expect(links).toContain(`>${text}</a>`);
  });
});

describe("the assistant's tools", () => {
  it.each([
    ["se", "se-vat-filing-assistant"],
    ["ltd", "ltd-filing-assistant"],
  ])("are named in one section of the %s manual", (page, anchor) => {
    const { sections } = JSON.parse(readFileSync(resolve(GUIDES, `${page}.index.json`), "utf8"));
    const named = sections.filter((one) => /\b(derive|prepare)_[a-z_]+/.test(one.text));
    expect(named.map((one) => one.anchor)).toEqual([anchor]);
    expect(named[0].title).toMatch(/^With an AI assistant$/i);
  });
});
