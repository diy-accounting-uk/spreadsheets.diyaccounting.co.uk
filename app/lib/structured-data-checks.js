// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// The structured data checks for one page: the properties that Google asks of an
// Article, and the meta tags that Facebook and Twitter read. Any other schema type
// is checked for presence only.

const ARTICLE_RULES = [
  { path: "@type" },
  { path: "author" },
  { path: "datePublished" },
  { path: "headline" },
  { path: "image" },
  { path: "publisher.@type" },
  { path: "publisher.name" },
  { path: "publisher.logo" },
  { path: "publisher.logo.url" },
  { path: "dateModified", warning: true },
  { path: "mainEntityOfPage", warning: true },
];

const META_TAG_RULES = [
  { names: ["og:title"] },
  { names: ["og:type"] },
  { names: ["og:url"] },
  { names: ["og:image", "og:image:src"] },
  { names: ["og:image:alt"] },
  { names: ["og:description"], warning: true },
  { names: ["og:site_name"], warning: true },
  { names: ["og:locale"], warning: true },
  { names: ["twitter:card"] },
  { names: ["twitter:title"] },
  { names: ["twitter:description"] },
  { names: ["twitter:image", "twitter:image:src"] },
  { names: ["twitter:image:alt"] },
  { names: ["twitter:site"], warning: true },
  { names: ["twitter:creator"], warning: true },
];

function isPresent(value) {
  if (value === 0 || value === false) return true;
  if (!value) return false;
  return value.length !== 0;
}

function valueAt(item, path) {
  return path.split(".").reduce((value, key) => value?.[key], item);
}

/**
 * @param {{ jsonLdTexts: string[], metaTags: { name: string, content: string }[] }} page
 *   The text of each JSON-LD script, and each named meta tag, in page order.
 * @returns {{ schemas: string[], passed: string[], failed: string[], warnings: string[] }}
 */
export function checkStructuredData({ jsonLdTexts, metaTags }) {
  const result = { schemas: [], passed: [], failed: [], warnings: [] };
  const record = (label, present, warning) => {
    if (present) result.passed.push(label);
    else if (warning) result.warnings.push(label);
    else result.failed.push(label);
  };

  const typeCounts = new Map();
  jsonLdTexts.forEach((text, scriptIndex) => {
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch (error) {
      result.failed.push(`JSON-LD script ${scriptIndex + 1}: ${error.message}`);
      return;
    }
    for (const item of Array.isArray(parsed) ? parsed : [parsed]) {
      const type = item?.["@type"];
      if (!isPresent(type)) {
        result.failed.push(`JSON-LD script ${scriptIndex + 1}: no @type`);
        continue;
      }
      const index = typeCounts.get(type) ?? 0;
      typeCounts.set(type, index + 1);
      if (index === 0) result.schemas.push(type);
      record(`${type}[${index}]`, true);
      if (type !== "Article") continue;
      for (const { path, warning } of ARTICLE_RULES) {
        record(`${type}[${index}].${path}`, isPresent(valueAt(item, path)), warning);
      }
    }
  });

  for (const { names, warning } of META_TAG_RULES) {
    const present = names.some((name) => isPresent(metaTags.find((tag) => tag.name === name)?.content));
    record(names.join(" or "), present, warning);
  }
  return result;
}
