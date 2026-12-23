// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// article-markup.test.js — no article shows raw markup: not on its own page, and not on the
// knowledge base page, which renders the article's Markdown source with its own renderer.

import { describe, it, expect } from "vitest";
import { existsSync, readdirSync, readFileSync } from "fs";
import { resolve } from "path";
import { parseHtml } from "../lib/llms-txt.js";

const PUBLIC_DIR = resolve(__dirname, "../../web/spreadsheets.diyaccounting.co.uk/public");
const ARTICLES_DIR = resolve(PUBLIC_DIR, "articles");
const idsOf = (extension) =>
  readdirSync(ARTICLES_DIR)
    .filter((file) => file.endsWith(extension))
    .map((file) => file.slice(0, -extension.length));
const read = (file) => readFileSync(resolve(ARTICLES_DIR, file), "utf8");

// The page's own script, run with no page: the class starts only where its list is.
const page = Object.create(
  new Function(
    "document",
    "window",
    `${readFileSync(resolve(PUBLIC_DIR, "lib/knowledge-base-page.js"), "utf8")}\nreturn KnowledgeBasePage;`,
  )({ getElementById: () => null }, {}).prototype,
);

const RAW_MARKUP = [/`/, /\*\*/, /^\s*#{1,6}\s/, /!?\[[^\]]*\]\([^)]*\)/, /^\s*- /, /<!--|--!?>/];

// The text of each block of an HTML fragment, so a mark at the start of a block is seen as one.
function blocksOf(html) {
  const blocks = [];
  const collect = (node) => {
    const children = [...Array(node.childNodes?.length || 0).keys()].map((index) => node.childNodes[index]);
    if (children.some((child) => /^(p|li|ul|ol|h[1-6]|section|div|span)$/i.test(child.nodeName))) children.forEach(collect);
    else blocks.push(node.textContent || "");
  };
  collect(parseHtml(html).getElementsByTagName("article")[0]);
  return blocks;
}
const rawMarkupIn = (html) => blocksOf(html).filter((text) => RAW_MARKUP.some((mark) => mark.test(text)));

describe("an article's own page", () => {
  it.each(idsOf(".html"))("%s shows no raw markup", (id) => {
    expect(rawMarkupIn(read(`${id}.html`))).toEqual([]);
  });

  it.each(idsOf(".html"))("%s shows every tag it writes about", (id) => {
    const article = parseHtml(read(`${id}.html`)).getElementsByTagName("article")[0];
    for (const tag of ["title", "meta"]) expect(article.getElementsByTagName(tag).length, tag).toBe(0);
  });
});

describe("an article opened on the knowledge base page", () => {
  const rendered = (id) => `<html><body><article>${page.renderMarkdown(read(`${id}.md`))}</article></body></html>`;

  it.each(idsOf(".md"))("%s shows no raw markup", (id) => {
    expect(rawMarkupIn(rendered(id))).toEqual([]);
  });

  it.each(idsOf(".md"))("%s links and shows only files that the site holds", (id) => {
    const addresses = [...rendered(id).matchAll(/(?:href|src)="([^"]*)"/g)].map((match) => match[1]);
    const built = /^(products\/|donate\.html)/;
    const missing = addresses.filter(
      (address) => !/^[a-z]+:/i.test(address) && !built.test(address) && !existsSync(resolve(PUBLIC_DIR, address.split(/[?#]/)[0])),
    );
    expect(missing).toEqual([]);
  });
});

describe("an article's words for a person's records", () => {
  // Terms with a meaning of their own, and the two places that say what "books" means.
  const TERMS = /day\s+books?|cash\s+book|statutory\s+books|DIYA-GL books?|book value|book[- ]keeping|knowledge-base/gi;
  const DEFINES_BOOKS = ["double-entry-bookkeeping"];

  it.each(idsOf(".html").filter((id) => !DEFINES_BOOKS.includes(id)))("%s calls them records, not books", (id) => {
    const html = parseHtml(read(`${id}.html`));
    const words = (node) => node.textContent.replace(/\s+/g, " ").replace(TERMS, "");
    const metaTags = html.getElementsByTagName("meta");
    const described = [...Array(metaTags.length).keys()].map((index) => metaTags[index].getAttribute("content") || "");
    const texts = [html.getElementsByTagName("title")[0], html.getElementsByTagName("article")[0]].map(words);
    const found = [...texts, ...described.filter((text) => !/^https?:/.test(text)).map((text) => text.replace(TERMS, ""))];
    expect(found.flatMap((text) => text.match(/.{0,30}\bbooks?\b.{0,30}/gi) || [])).toEqual([]);
  });
});

describe("the knowledge base page's renderer", () => {
  it("renders a heading one level down, below the article's title", () => {
    expect(page.renderMarkdown("## At the *year* end")).toBe("<h3>At the <em>year</em> end</h3>");
    expect(page.renderMarkdown("### More")).toBe("<h4>More</h4>");
  });

  it("renders code as it is written", () => {
    expect(page.renderMarkdown("Open `Sales.xlsx`, sheet `A*B*`.")).toBe("<p>Open <code>Sales.xlsx</code>, sheet <code>A*B*</code>.</p>");
  });

  it("resolves an article's links and images from the page it is opened on", () => {
    expect(page.renderInline("[a](b.html)")).toBe('<a href="articles/b.html">a</a>');
    expect(page.renderInline("[a](../download.html)")).toBe('<a href="download.html">a</a>');
    expect(page.renderInline("[a](https://www.gov.uk/)")).toBe('<a href="https://www.gov.uk/" target="_blank" rel="noopener">a</a>');
    expect(page.renderInline("![A panel](../images/p.png)")).toBe('<img src="images/p.png" alt="A panel" loading="lazy" />');
  });

  it("shows a tag the article writes about, and drops a comment", () => {
    expect(page.renderMarkdown("<!-- licence -->\n<title>Yours</title>")).toBe("<p>&lt;title>Yours&lt;/title></p>");
  });
});
