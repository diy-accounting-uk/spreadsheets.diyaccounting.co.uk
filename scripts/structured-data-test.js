#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

/**
 * Checks the JSON-LD and the social media meta tags of each page as it is served.
 *
 * Usage:
 *   node scripts/structured-data-test.js --url https://example.com/ [--url https://example.com/page.html]
 *
 * Exits 1 when a page does not load or a required property is missing.
 */

import { chromium } from "@playwright/test";
import { parseArgs } from "node:util";
import { checkStructuredData } from "../app/lib/structured-data-checks.js";

const { values } = parseArgs({ options: { url: { type: "string", multiple: true } } });
if (!values.url) {
  console.error("Usage: node scripts/structured-data-test.js --url https://example.com/");
  process.exit(1);
}

function readStructuredData() {
  return {
    jsonLdTexts: [...document.querySelectorAll('script[type="application/ld+json"]')].map((script) => script.textContent),
    metaTags: [...document.querySelectorAll("meta")]
      .map((meta) => ({ name: meta.getAttribute("property") ?? meta.getAttribute("name"), content: meta.getAttribute("content") }))
      .filter((tag) => tag.name),
  };
}

let failedPages = 0;
const browser = await chromium.launch();
try {
  // The served HTML is what a crawler reads, so no script of the page runs.
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  for (const url of values.url) {
    const response = await page.goto(url, { waitUntil: "domcontentloaded" });
    if (!response.ok()) {
      console.log(`${url}: HTTP ${response.status()}`);
      failedPages++;
      continue;
    }
    const { schemas, passed, failed, warnings } = checkStructuredData(await page.evaluate(readStructuredData));
    console.log(`${url}: ${passed.length} passed, ${failed.length} failed, ${warnings.length} warnings; schemas: ${schemas.join(", ")}`);
    for (const label of failed) console.log(`  FAILED  ${label}`);
    for (const label of warnings) console.log(`  WARNING ${label}`);
    if (failed.length > 0) failedPages++;
  }
} finally {
  await browser.close();
}
process.exit(failedPages > 0 ? 1 : 0);
