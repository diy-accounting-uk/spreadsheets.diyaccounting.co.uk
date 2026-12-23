// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// knowledge-base.test.js — the knowledge base list is built from the published article pages.

import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "fs";
import { resolve } from "path";
import { parse as parseTOML } from "smol-toml";
import {
  GUIDE_SECTIONS_BY_ARTICLE,
  articleFields,
  articleGuideLinks,
  buildKnowledgeBase,
  buildSearchIndex,
  guideSections,
  renderKnowledgeBaseToml,
  searchField,
  withGuideLinks,
} from "../lib/knowledge-base.js";
import { readManuals } from "../lib/help-page.js";

const ROOT = resolve(__dirname, "../..");
const PUBLIC_DIR = resolve(ROOT, "web/spreadsheets.diyaccounting.co.uk/public");

function page({ question = "A Question", badge = "VAT", description = "A description." } = {}) {
  return `<!doctype html><html><head><title>${question} - DIY Accounting Spreadsheets</title>
<meta name="description" content="${description}" /></head><body>
<main><article class="kb-article"><span class="kb-category-badge">${badge}</span><h2>${question}</h2><p>Body.</p></article></main>
</body></html>`;
}

describe("articleFields", () => {
  it("reads the question, description and category from the page", () => {
    expect(articleFields("a", page({ question: "What is VAT?", description: "How VAT works." }))).toEqual({
      question: "What is VAT?",
      description: "How VAT works.",
      category: "vat",
    });
  });

  it("decodes an ampersand in the badge and maps it to its category id", () => {
    expect(articleFields("a", page({ badge: "Payroll &amp; PAYE" })).category).toBe("payroll");
    expect(articleFields("a", page({ badge: "Expenses &amp; Allowances" })).category).toBe("expenses");
  });

  it("files the Tax Returns badge under tax", () => {
    expect(articleFields("a", page({ badge: "Tax Returns" })).category).toBe("tax");
  });

  it("refuses a badge it does not know", () => {
    expect(() => articleFields("a", page({ badge: "Gardening" }))).toThrow(/unknown category badge "Gardening"/);
  });

  it("refuses a page with no description", () => {
    expect(() => articleFields("a", page({ description: "" }))).toThrow(/no meta description/);
  });

  it("refuses a page with no article element", () => {
    expect(() => articleFields("a", "<html><head><title>x</title></head><body></body></html>")).toThrow(/no article.kb-article/);
  });
});

describe("buildKnowledgeBase", () => {
  const articles = [
    { id: "b", html: page({ question: "Second" }) },
    { id: "a", html: page({ question: "First" }) },
  ];
  const search = [
    { id: "a", priority: 2, keywords: ["one"] },
    { id: "b", priority: 1, keywords: [] },
  ];

  it("orders the entries by priority and carries the search keywords", () => {
    const entries = buildKnowledgeBase(articles, search);
    expect(entries.map((entry) => entry.id)).toEqual(["b", "a"]);
    expect(entries[1]).toMatchObject({ question: "First", keywords: ["one"], priority: 2, category: "vat" });
  });

  it("refuses an article with no search entry", () => {
    expect(() => buildKnowledgeBase(articles, [search[0]])).toThrow(/no entry for b/);
  });

  it("refuses a search entry with no article", () => {
    expect(() => buildKnowledgeBase([articles[0]], search)).toThrow(/lists a, which has no article page/);
  });

  it("refuses a search entry listed twice", () => {
    expect(() => buildKnowledgeBase(articles, [...search, search[0]])).toThrow(/lists a twice/);
  });

  it("refuses a keyword with a comma, which the page parser would split", () => {
    expect(() => buildKnowledgeBase(articles, [{ id: "a", priority: 1, keywords: ["x, y"] }, search[1]])).toThrow(/comma/);
  });
});

describe("renderKnowledgeBaseToml", () => {
  it("writes a list the page reads back field for field", () => {
    const entries = buildKnowledgeBase(
      [{ id: "a", html: page({ question: "Q & A", description: "D" }) }],
      [{ id: "a", priority: 1, keywords: ["k1", "k2"] }],
    );
    const parsed = parseTOML(renderKnowledgeBaseToml(entries)).article;
    expect(parsed).toEqual([{ id: "a", category: "vat", question: "Q & A", description: "D", keywords: ["k1", "k2"], priority: 1 }]);
  });
});

describe("the published knowledge base", () => {
  const ids = readdirSync(resolve(PUBLIC_DIR, "articles"))
    .filter((file) => file.endsWith(".html"))
    .map((file) => file.replace(/\.html$/, ""));
  const articles = ids.map((id) => ({ id, html: readFileSync(resolve(PUBLIC_DIR, "articles", `${id}.html`), "utf8") }));
  const searchEntries = parseTOML(readFileSync(resolve(ROOT, "app/data/knowledge-base-search.toml"), "utf8")).article;
  const entries = buildKnowledgeBase(articles, searchEntries);

  it("lists every article page once", () => {
    expect(entries.map((entry) => entry.id).sort()).toEqual([...ids].sort());
    expect(new Set(entries.map((entry) => entry.id)).size).toBe(entries.length);
  });

  it("lists no article whose address redirects elsewhere", () => {
    const redirects = parseTOML(readFileSync(resolve(ROOT, "web/spreadsheets.diyaccounting.co.uk/redirects.toml"), "utf8")).redirect;
    const redirected = redirects
      .map((redirect) => redirect.from)
      .filter((from) => from.startsWith("/articles/"))
      .map((from) => from.slice("/articles/".length).replace(/\.html$/, ""));
    expect(redirected.length).toBeGreaterThan(0);
    for (const slug of redirected) expect(entries.map((entry) => entry.id)).not.toContain(slug);
  });

  it("gives every entry a question, a description, a category and a distinct priority", () => {
    for (const entry of entries) {
      expect(entry.question, entry.id).not.toBe("");
      expect(entry.description, entry.id).not.toBe("");
      expect(entry.category, entry.id).not.toBe("");
    }
    expect(new Set(entries.map((entry) => entry.priority)).size).toBe(entries.length);
  });
});

const section = (anchor, title, level, text = "") => ({
  anchor,
  title,
  level,
  text,
  url: `https://spreadsheets.diyaccounting.co.uk/guides/se.html#${anchor}`,
});
const seManual = {
  info: { name: "Self Employed" },
  manual: {
    sections: [
      section("se-user-guide", "Self Employed User Guide", 1, "The guide."),
      section("se-contents", "Contents", 2, "- VAT"),
      section("se-vat", "Value Added Tax", 2),
      section("se-vat-flat-rate", "Flat Rate Scheme", 3, "1. Enter the rate. | Cell | Rate |"),
      section("se-vat-return", "Read a VAT Return", 3, "VAT Return -- a video The job: read the nine boxes. - Where: Vat.xlsx."),
      section("se-contact-information", "Contact Information", 2, "Write to us."),
    ],
  },
  gettingStarted: { sections: [section("se-start-next-year", "15. The Next Year", 2, "Carry the figures.")] },
};
const sections = guideSections([seManual]);

describe("guideSections", () => {
  it("names each section's product, chapter and address on the site", () => {
    expect(sections.get("se-vat-flat-rate")).toMatchObject({
      title: "Flat Rate Scheme",
      product: "Self Employed",
      within: "Value Added Tax",
      url: "guides/se.html#se-vat-flat-rate",
    });
  });

  it("drops the step number of a walk-through section and says where it is", () => {
    expect(sections.get("se-start-next-year")).toMatchObject({ title: "The Next Year", within: "Getting Started" });
  });
});

describe("buildSearchIndex", () => {
  const course = {
    sections: [
      {
        anchor: "tax-3",
        title: "Tax Processes, learning outcome 3: Review VAT returns",
        text: "Tax Processes (Y/618/3581), learning outcome 3: Review VAT returns. Check the boxes.",
        qualification: "AAT Level 3",
        anchors: ["se-vat-return"],
        url: "https://spreadsheets.diyaccounting.co.uk/courses/y-618-3581.html#tax-3",
      },
    ],
  };
  const entries = [
    { id: "vat-flat-rate-scheme-guide", question: "Flat rate?", description: "D", category: "vat", keywords: ["frs"], priority: 1 },
    { id: "time-to-pay", question: "Time to Pay", description: "D", category: "tax", keywords: [], priority: 2 },
  ];
  const linked = guideSections([
    seManual,
    { info: { name: "Company" }, manual: { sections: [section("ltd-vat-flat-rate", "Flat Rate Scheme", 3)] }, gettingStarted: null },
  ]);
  const manuals = [
    seManual,
    { info: { name: "Company" }, manual: { sections: [section("ltd-vat-flat-rate", "Flat Rate Scheme", 3)] }, gettingStarted: null },
  ];
  const helpPages = [
    {
      id: "help-se",
      title: "Self Employed help",
      description: "D",
      product: "Self Employed",
      within: "",
      url: "guides/se/index.html",
      text: "T",
    },
  ];
  const index = buildSearchIndex({ entries, manuals, course, helpPages });
  const byId = new Map(index.map((entry) => [entry.id, entry]));

  it("holds guides, courses and articles, without the Contents and Contact Information sections", () => {
    expect(new Set(index.map((entry) => entry.type))).toEqual(new Set(["guide", "course", "article"]));
    expect(byId.has("se-contents")).toBe(false);
    expect(byId.has("se-contact-information")).toBe(false);
    expect(byId.has("se-vat-return")).toBe(true);
    expect(byId.get("help-se")).toMatchObject({ type: "guide", url: "guides/se/index.html" });
  });

  it("describes a section by its opening words up to a table, and a chapter with no text by its parts", () => {
    expect(byId.get("se-vat-flat-rate").description).toBe("Enter the rate.");
    expect(byId.get("se-vat-return").description).toBe("Read the nine boxes.");
    expect(byId.get("se-vat").description).toBe("Flat Rate Scheme, Read a VAT Return");
  });

  it("names the products of a lesson and of an article by the guide sections they use", () => {
    expect(byId.get("tax-3")).toMatchObject({
      product: "Self Employed",
      description: "Check the boxes.",
      url: "courses/y-618-3581.html#tax-3",
    });
    expect(byId.get("vat-flat-rate-scheme-guide").product).toBe("Self Employed, Company");
    expect(byId.get("vat-flat-rate-scheme-guide").guides).toEqual(articleGuideLinks("vat-flat-rate-scheme-guide", linked));
    expect(byId.get("time-to-pay").product).toBe("");
  });
});

describe("withGuideLinks", () => {
  const html = '<article class="kb-article">\n        <p>Text</p>\n        <!-- submit-step:start -->\n      </article>';
  const links = new Map([
    ["se-vat-flat-rate", { title: "Rates & rules", product: "Self Employed", url: "guides/se.html#se-vat-flat-rate" }],
    ["ltd-vat-flat-rate", { title: "Flat Rate Scheme", product: "Company", url: "guides/ltd.html#ltd-vat-flat-rate" }],
  ]);

  it("puts the links above the Submit step once, and replaces them on a second run", () => {
    const once = withGuideLinks(html, "vat-flat-rate-scheme-guide", links);
    expect(once).toContain('<a href="../guides/se.html#se-vat-flat-rate">Rates &amp; rules</a> (Self Employed guide)');
    expect(once.indexOf("guide-links:end")).toBeLessThan(once.indexOf("submit-step:start"));
    expect(withGuideLinks(once, "vat-flat-rate-scheme-guide", links)).toBe(once);
  });

  it("leaves an article with no guide section alone", () => {
    expect(withGuideLinks(html, "time-to-pay", links)).toBe(html);
  });

  it("refuses a section that no guide holds", () => {
    expect(() => withGuideLinks(html, "vat-flat-rate-scheme-guide", new Map())).toThrow(/se-vat-flat-rate, which no guide holds/);
  });
});

describe("the published articles' guide links", () => {
  const published = guideSections(readManuals(resolve(PUBLIC_DIR, "guides")));
  const read = (id) => readFileSync(resolve(PUBLIC_DIR, "articles", `${id}.html`), "utf8");

  it.each(Object.keys(GUIDE_SECTIONS_BY_ARTICLE))("%s links its guide sections", (id) => {
    const html = read(id);
    for (const link of articleGuideLinks(id, published)) expect(html).toContain(`href="../${link.url}"`);
  });

  it("appear on no other article", () => {
    const linked = readdirSync(resolve(PUBLIC_DIR, "articles"))
      .filter((file) => file.endsWith(".html"))
      .map((file) => file.replace(/\.html$/, ""))
      .filter((id) => read(id).includes("guide-links:start"));
    expect(linked.sort()).toEqual(Object.keys(GUIDE_SECTIONS_BY_ARTICLE).sort());
  });
});

describe("searchField", () => {
  it("sends the words to the knowledge base page and suggests three searches", () => {
    const html = searchField();
    expect(html).toContain('action="../knowledge-base.html" method="get"');
    expect(html).toContain('name="find"');
    expect(html.match(/knowledge-base\.html\?find=/g)).toHaveLength(3);
  });
});
