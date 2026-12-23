// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, it, expect } from "vitest";
import { escapeXml, buildSitemapXml, buildDiyaGlSitemapXml, buildLibrarySitemapXml } from "../lib/sitemap-builder.js";
import { LIBRARY_URL } from "../lib/library-site.js";

describe("escapeXml", () => {
  it("escapes ampersands", () => {
    expect(escapeXml("a&b")).toBe("a&amp;b");
  });

  it("escapes angle brackets", () => {
    expect(escapeXml("<tag>")).toBe("&lt;tag&gt;");
  });

  it("leaves clean strings unchanged", () => {
    expect(escapeXml("hello")).toBe("hello");
  });
});

describe("buildSitemapXml", () => {
  it("lists the course's unit pages under courses/", () => {
    const { xml, urlCount } = buildSitemapXml([], [], [], () => "2026-12-01", ["h-618-3583.html", "k-618-3584.html"]);
    expect(urlCount).toBe(6);
    expect(xml).toContain("<loc>https://spreadsheets.diyaccounting.co.uk/courses/h-618-3583.html</loc><lastmod>2026-12-01</lastmod>");
    expect(xml).toContain("<loc>https://spreadsheets.diyaccounting.co.uk/courses/k-618-3584.html</loc>");
  });

  it("lists the help page and the manuals under guides/, and the course index under courses/", () => {
    const { xml, urlCount } = buildSitemapXml([], [], [], () => "2026-12-01", ["index.html"], ["index.html", "se.html"]);
    expect(urlCount).toBe(7);
    expect(xml).toContain("<loc>https://spreadsheets.diyaccounting.co.uk/guides/</loc>");
    expect(xml).not.toContain("guides/index.html");
    expect(xml).toContain("<loc>https://spreadsheets.diyaccounting.co.uk/guides/se.html</loc>");
    expect(xml).toContain("<loc>https://spreadsheets.diyaccounting.co.uk/courses/index.html</loc>");
  });

  it("lists a product's help landing page at its folder's address, beside its manual", () => {
    const { xml } = buildSitemapXml(
      [],
      [],
      [],
      (path) => (path === "guides/se/index.html" ? "2026-12-02" : "2026-12-01"),
      [],
      ["se.html", "se/index.html"],
    );
    expect(xml).toContain("<loc>https://spreadsheets.diyaccounting.co.uk/guides/se/</loc><lastmod>2026-12-02</lastmod>");
    expect(xml).toContain("<loc>https://spreadsheets.diyaccounting.co.uk/guides/se.html</loc><lastmod>2026-12-01</lastmod>");
    expect(xml).not.toContain("se/index.html");
  });

  it("includes main pages with no products or articles", () => {
    const { xml, urlCount } = buildSitemapXml([], []);
    expect(urlCount).toBe(4);
    expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(xml).toContain("https://spreadsheets.diyaccounting.co.uk/");
    expect(xml).toContain("https://spreadsheets.diyaccounting.co.uk/download.html");
    expect(xml).toContain("https://spreadsheets.diyaccounting.co.uk/donate.html");
    expect(xml).toContain("https://spreadsheets.diyaccounting.co.uk/knowledge-base.html");
    expect(xml).not.toContain("diya-gl.html");
    expect(xml).toContain("</urlset>");
  });

  it("lists product pages and not the download form's product URLs", () => {
    const products = [
      { id: "BasicSoleTrader", name: "Basic Sole Trader" },
      { id: "Payslip05", name: "Payslip 05" },
    ];
    const { xml, urlCount } = buildSitemapXml(products, []);
    expect(urlCount).toBe(6);
    expect(xml).toContain("https://spreadsheets.diyaccounting.co.uk/products/basic-sole-trader.html</loc>");
    expect(xml).toContain("https://spreadsheets.diyaccounting.co.uk/products/payslip-05.html</loc>");
    expect(xml).not.toContain("?product=");
  });

  it("adds article URLs", () => {
    const articles = [{ id: "tax-guide" }, { id: "vat-explained" }];
    const { xml, urlCount } = buildSitemapXml([], articles);
    expect(urlCount).toBe(6);
    expect(xml).toContain("articles/tax-guide.html</loc>");
    expect(xml).toContain("articles/vat-explained.html</loc>");
    expect(xml).not.toContain(".md<");
  });

  it("produces valid XML structure", () => {
    const { xml } = buildSitemapXml([{ id: "P1", name: "P1" }], [{ id: "A1" }]);
    expect(xml).toMatch(/^<\?xml version="1\.0" encoding="UTF-8"\?>/);
    expect(xml).toMatch(/<urlset[^>]*>[\s\S]*<\/urlset>\n$/);
  });

  it("carries a licence comment right after the XML declaration", () => {
    const { xml } = buildSitemapXml([], []);
    const lines = xml.split("\n");
    expect(lines[0]).toBe('<?xml version="1.0" encoding="UTF-8"?>');
    expect(lines[1]).toBe("<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->");
    expect(lines[2]).toBe("<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->");
  });

  it("lists every article and product, as .html, each with a lastmod", () => {
    const products = Array.from({ length: 5 }, (_, i) => ({ id: `P${i}`, name: `P${i}` }));
    const articles = Array.from({ length: 124 }, (_, i) => ({ id: `a-${i}` }));
    const { xml, urlCount } = buildSitemapXml(products, articles, ["bst", "se"], (p) =>
      p.startsWith("articles/") ? "2026-01-02" : "2026-03-04",
    );
    expect(urlCount).toBe(4 + 5 + 124 + 1 + 2);
    expect(xml.match(/<loc>[^<]*\/articles\/[^<]*\.html<\/loc>/g)).toHaveLength(124);
    expect(xml.match(/\/products\/[a-z0-9-]+\.html<\/loc>/g)).toHaveLength(5);
    expect(xml).not.toContain("?product=");
    expect(xml.match(/<lastmod>/g)).toHaveLength(urlCount);
    expect(xml).toContain("<loc>https://spreadsheets.diyaccounting.co.uk/articles/a-0.html</loc>");
    expect(xml).toMatch(/articles\/a-0\.html<\/loc><lastmod>2026-01-02<\/lastmod>/);
    expect(xml).toMatch(/donate\.html<\/loc><lastmod>2026-03-04<\/lastmod>/);
  });

  it("defaults lastmod to the build date", () => {
    const { xml } = buildSitemapXml([], []);
    expect(xml.match(/<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/g)).toHaveLength(4);
  });
});

describe("buildDiyaGlSitemapXml", () => {
  const pages = ["index.html", "bst.html", "ltd.html"];

  it("lists the home page as / and not as /index.html", () => {
    const { xml, urlCount } = buildDiyaGlSitemapXml(pages, () => "2026-05-06");
    expect(urlCount).toBe(3);
    expect(xml).toContain("<loc>https://diya-gl.co.uk/</loc>");
    expect(xml).not.toContain("index.html");
    expect(xml).toContain("<loc>https://diya-gl.co.uk/bst.html</loc>");
  });

  it("gives every URL a lastmod", () => {
    const { xml } = buildDiyaGlSitemapXml(pages, (page) => (page === "ltd.html" ? "2026-01-01" : "2026-05-06"));
    expect(xml.match(/<lastmod>/g)).toHaveLength(3);
    expect(xml).toMatch(/ltd\.html<\/loc><lastmod>2026-01-01<\/lastmod>/);
  });
});

describe("buildLibrarySitemapXml", () => {
  it("lists each page under the site's path prefix, with a lastmod", () => {
    const { xml, urlCount } = buildLibrarySitemapXml(LIBRARY_URL, ["spec.html"]);
    expect(urlCount).toBe(1);
    expect(xml).toMatch(
      /<loc>https:\/\/diy-accounting-uk\.github\.io\/spreadsheets\.diyaccounting\.co\.uk\/spec\.html<\/loc><lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/,
    );
  });
});
