// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, expect, it } from "vitest";
import { checkStructuredData } from "../lib/structured-data-checks.js";

const article = {
  "@type": "Article",
  "author": { name: "A" },
  "datePublished": "2026-01-01",
  "dateModified": "2026-01-02",
  "headline": "H",
  "image": "i.png",
  "mainEntityOfPage": "https://example.com/",
  "publisher": { "@type": "Organization", "name": "P", "logo": { url: "l.png" } },
};
const allTags = [
  "og:title",
  "og:type",
  "og:url",
  "og:image",
  "og:image:alt",
  "og:description",
  "og:site_name",
  "og:locale",
  "twitter:card",
  "twitter:title",
  "twitter:description",
  "twitter:image",
  "twitter:image:alt",
  "twitter:site",
  "twitter:creator",
].map((name) => ({ name, content: "x" }));
const check = (items, metaTags = allTags) => checkStructuredData({ jsonLdTexts: items.map((item) => JSON.stringify(item)), metaTags });

describe("checkStructuredData", () => {
  it("passes a complete article", () => {
    const result = check([article]);
    expect(result.failed).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(result.schemas).toEqual(["Article"]);
    expect(result.passed).toHaveLength(27);
  });

  it("names each property that an article lacks", () => {
    const { datePublished, dateModified, ...incomplete } = article;
    const result = check([{ ...incomplete, publisher: { "@type": "Organization", "name": "P" } }]);
    expect(result.failed).toEqual(["Article[0].datePublished", "Article[0].publisher.logo", "Article[0].publisher.logo.url"]);
    expect(result.warnings).toEqual(["Article[0].dateModified"]);
  });

  it("numbers the items of one type and reads an array of items", () => {
    const { headline, ...untitled } = article;
    const result = check([[article, untitled], { "@type": "BreadcrumbList" }]);
    expect(result.schemas).toEqual(["Article", "BreadcrumbList"]);
    expect(result.failed).toEqual(["Article[1].headline"]);
  });

  it("fails a script that is not JSON and an item with no type", () => {
    const result = checkStructuredData({ jsonLdTexts: ["{", "{}"], metaTags: allTags });
    expect(result.failed[0]).toMatch(/^JSON-LD script 1: /);
    expect(result.failed[1]).toBe("JSON-LD script 2: no @type");
  });

  it("accepts either image tag, and counts an empty tag as missing", () => {
    const tags = allTags
      .filter((tag) => tag.name !== "og:image")
      .map((tag) => (tag.name === "og:title" ? { ...tag, content: "" } : tag))
      .concat({ name: "og:image:src", content: "x" });
    expect(check([], tags).failed).toEqual(["og:title"]);
  });

  it("warns for a missing tag that is only recommended", () => {
    const result = check(
      [],
      allTags.filter((tag) => tag.name !== "og:locale"),
    );
    expect(result.failed).toEqual([]);
    expect(result.warnings).toEqual(["og:locale"]);
  });
});
