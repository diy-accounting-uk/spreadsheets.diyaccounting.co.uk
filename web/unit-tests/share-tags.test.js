// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { PRODUCT_CONTENT, buildProductPageHtml, productPagePath } from "../../app/lib/product-pages.js";
import { checkStructuredData } from "../../app/lib/structured-data-checks.js";

const SITE_URL = "https://spreadsheets.diyaccounting.co.uk/";
const SITE_DIR = path.join(process.cwd(), "web/spreadsheets.diyaccounting.co.uk");
const PUBLIC_DIR = path.join(SITE_DIR, "public");
// Built and not committed, so a copy here can be old. The template and the builder stand in for them.
const BUILT_PATHS = /^(donate\.html$|products\/|generate\/|zips\/|tests\/)/;

const committedPages = fs
  .readdirSync(PUBLIC_DIR, { recursive: true })
  .map((file) => file.split(path.sep).join("/"))
  .filter((file) => file.endsWith(".html") && !BUILT_PATHS.test(file))
  .map((file) => [file, () => fs.readFileSync(path.join(PUBLIC_DIR, file), "utf8")]);
const productPages = Object.keys(PRODUCT_CONTENT).map((id) => {
  const product = { id, name: id, description: "unused" };
  return [productPagePath(product), () => buildProductPageHtml(product)];
});
const DIYA_GL_DIR = path.join(process.cwd(), "web/diya-gl.co.uk/public");
const diyaGlPages = ["index.html", "bst.html", "se.html", "taxi.html", "ltd.html"].map((file) => [
  `diya-gl.co.uk/${file}`,
  () => fs.readFileSync(path.join(DIYA_GL_DIR, file), "utf8"),
]);
const pages = [
  ...diyaGlPages,
  ...committedPages,
  ...productPages,
  ["donate.template.html", () => fs.readFileSync(path.join(SITE_DIR, "donate.template.html"), "utf8")],
];

function readMetaTags(html) {
  return [...html.matchAll(/<meta\s+(?:name|property)="([^"]*)"\s+content="([^"]*)"\s*\/?>/g)].map(([, name, content]) => ({
    name,
    content,
  }));
}

describe("Share tags on every page of the spreadsheets site and of diya-gl.co.uk", () => {
  it("reads the home page, the articles, the guides, the courses and the reconciliation pages", () => {
    const files = committedPages.map(([file]) => file);
    expect(files).toContain("index.html");
    for (const folder of ["articles", "guides", "courses", "reconciliation"]) {
      expect(
        files.some((file) => file.startsWith(`${folder}/`)),
        folder,
      ).toBe(true);
    }
  });

  it.each(pages)("%s has each tag once, in the page's own words, with a picture that exists", (_file, readPage) => {
    const metaTags = readMetaTags(readPage());
    expect(checkStructuredData({ jsonLdTexts: [], metaTags }).failed).toEqual([]);

    const valuesOf = (name) => metaTags.filter((tag) => tag.name === name).map((tag) => tag.content);
    for (const [tag, source] of [
      ["twitter:title", "og:title"],
      ["twitter:description", "og:description"],
      ["twitter:image", "og:image"],
      ["twitter:image:alt", "og:image:alt"],
    ]) {
      expect(valuesOf(source), source).toHaveLength(1);
      expect(valuesOf(tag), tag).toEqual(valuesOf(source));
    }
    const [image] = valuesOf("og:image");
    expect(image.startsWith(SITE_URL), image).toBe(true);
    expect(fs.existsSync(path.join(PUBLIC_DIR, image.slice(SITE_URL.length))), image).toBe(true);
  });
});
