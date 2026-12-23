// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// sitemap-builder.js — Pure functions for generating sitemap.xml content.

import { productPagePath } from "./product-pages.js";

export function escapeXml(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function wrapUrlset(urls) {
  const lines = [];
  lines.push('<?xml version="1.0" encoding="UTF-8"?>');
  lines.push("<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->");
  lines.push("<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->");
  lines.push('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
  for (const u of urls) {
    let entry = `  <url><loc>${u.loc}</loc>`;
    if (u.lastmod) entry += `<lastmod>${u.lastmod}</lastmod>`;
    if (u.changefreq) entry += `<changefreq>${u.changefreq}</changefreq>`;
    entry += `<priority>${u.priority}</priority></url>`;
    lines.push(entry);
  }
  lines.push("</urlset>");
  lines.push("");

  return { xml: lines.join("\n"), urlCount: urls.length };
}

// The diya-gl.co.uk site's own sitemap: one entry per page it serves at its
// root, read off the same list the callers of PAGES-style constants use
// elsewhere rather than restated by hand.
// The home page is listed as "/", the URL that serves it, not as /index.html.
export function buildDiyaGlSitemapXml(pages, lastmodFor = () => new Date().toISOString().slice(0, 10)) {
  const urls = pages.map((page) => ({
    loc: page === "index.html" ? "https://diya-gl.co.uk/" : `https://diya-gl.co.uk/${page}`,
    lastmod: lastmodFor(page),
    changefreq: "monthly",
    priority: page === "index.html" ? "1.0" : "0.9",
  }));
  return wrapUrlset(urls);
}

// The library reference site's sitemap. Its pages are built when their sources
// change, so each one's lastmod is the build date.
export function buildLibrarySitemapXml(siteUrl, pages) {
  const lastmod = new Date().toISOString().slice(0, 10);
  return wrapUrlset(pages.map((page) => ({ loc: `${siteUrl}${page}`, lastmod, changefreq: "monthly", priority: "1.0" })));
}

// lastmodFor(path) returns the YYYY-MM-DD date for a page path relative to the
// site root (for example "articles/tax-guide.html"). Without it every URL takes
// the build date. coursePages are the file names under courses/ (the unit pages
// and the course index); guidePages are those under guides/ (the help page, the
// manuals and, as "<product>/index.html", the product landing pages).
export function buildSitemapXml(
  products,
  articles,
  reconciliationPages = [],
  lastmodFor = () => new Date().toISOString().slice(0, 10),
  coursePages = [],
  guidePages = [],
) {
  const urls = [];
  const site = "https://spreadsheets.diyaccounting.co.uk";
  const add = (path, loc, extra) => urls.push({ loc, lastmod: lastmodFor(path), ...extra });

  // Main pages
  add("index.html", `${site}/`, { changefreq: "monthly", priority: "1.0" });
  add("download.html", `${site}/download.html`, { changefreq: "monthly", priority: "0.9" });
  add("donate.html", `${site}/donate.html`, { changefreq: "yearly", priority: "0.5" });
  add("knowledge-base.html", `${site}/knowledge-base.html`, { changefreq: "monthly", priority: "0.9" });

  // Product pages; the download form's ?product= URLs are not listed
  for (const prod of products) {
    const pagePath = productPagePath(prod);
    add(pagePath, `${site}/${pagePath}`, { priority: "0.9" });
  }

  // Knowledge base articles, as the .html pages (the .md copies are not indexed)
  for (const art of articles) {
    add(`articles/${art.id}.html`, `${site}/articles/${escapeXml(art.id)}.html`, { priority: "0.7" });
  }

  // The help page and the product landing pages, each at its folder's address, and the manuals
  for (const page of guidePages) {
    if (/(^|\/)index\.html$/.test(page))
      add(`guides/${page}`, `${site}/guides/${escapeXml(page.replace(/index\.html$/, ""))}`, { changefreq: "monthly", priority: "0.8" });
    else add(`guides/${page}`, `${site}/guides/${escapeXml(page)}`, { changefreq: "monthly", priority: "0.7" });
  }

  // The bookkeeping course's unit pages and its index
  for (const page of coursePages) {
    add(`courses/${page}`, `${site}/courses/${escapeXml(page)}`, { changefreq: "monthly", priority: "0.7" });
  }

  // Reconciliation pages, rebuilt by each product's generate workflow
  if (reconciliationPages.length > 0) {
    add("reconciliation/index.html", `${site}/reconciliation/index.html`, { changefreq: "monthly", priority: "0.6" });
    for (const page of reconciliationPages) {
      add(`reconciliation/${page}.html`, `${site}/reconciliation/${escapeXml(page)}.html`, { changefreq: "monthly", priority: "0.6" });
    }
  }

  return wrapUrlset(urls);
}
