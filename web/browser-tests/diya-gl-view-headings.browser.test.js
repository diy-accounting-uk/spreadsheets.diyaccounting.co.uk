// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-view-headings.browser.test.js
//
// Every view of a loaded book has one h2, in the same words as its tab; the
// view root is not a live region, so a render is not read out whole; and the
// status toast sits clear of every control the view offers.

import { test, expect } from "@playwright/test";
import path from "node:path";
import { startStaticServer } from "./serve.js";

const publicDir = path.join(process.cwd(), "web/diya-gl.co.uk/public");

const EXAMPLES = [
  { product: "bst", key: "bst-scenario-basic" },
  { product: "se", key: "se-scenario-advanced" },
  { product: "taxi", key: "taxi-scenario-basic" },
  { product: "ltd", key: "ltd-scenario-full" },
];

let closeServer;
let baseUrl;

test.beforeAll(async () => {
  const server = await startStaticServer(publicDir, path.join(process.cwd(), "infra/main/resources/diya-gl-security-headers.json"));
  baseUrl = server.baseUrl;
  closeServer = server.close;
});

test.afterAll(async () => {
  await closeServer();
});

async function openExample(page, product, key, viewport, view) {
  await page.setViewportSize(viewport);
  await page.goto(`${baseUrl}/${product}.html?example=${key}${view ? `&view=${view}` : ""}`, { waitUntil: "domcontentloaded" });
  await expect(page.locator(".tab-btn").first()).toBeAttached({ timeout: 60_000 });
  await expect(page.locator("#view-root h2").first()).toBeAttached({ timeout: 60_000 });
}

// The Checks tab carries its count, "Checks (3)"; the heading does not.
function tabWords(text) {
  return text.replace(/\s*\(\d+\)$/, "").trim();
}

async function viewIds(page) {
  return page.locator(".tab-btn").evaluateAll((tabs) => tabs.map((tab) => tab.getAttribute("data-view")));
}

for (const { product, key } of EXAMPLES) {
  test(`${key}: every view has one h2, its tab's words`, async ({ page }) => {
    test.setTimeout(240_000);
    await openExample(page, product, key, { width: 1440, height: 900 });
    await expect(page.locator("#view-root")).not.toHaveAttribute("aria-live", /.*/);
    const mismatches = [];
    for (const id of await viewIds(page)) {
      const tab = page.locator(`.tab-btn[data-view="${id}"]`);
      await tab.click();
      await expect(tab).toHaveAttribute("aria-current", "page");
      const label = tabWords(await tab.innerText());
      await expect(page.locator("#view-root .view-loading")).toHaveCount(0, { timeout: 30_000 });
      const headings = page.locator("#view-root h2");
      const texts = (await headings.allInnerTexts()).map((text) => text.trim());
      if (texts.length !== 1 || texts[0] !== label) mismatches.push(`${id}: tab "${label}", h2 ${JSON.stringify(texts)}`);
    }
    expect(mismatches).toEqual([]);
  });
}

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
]) {
  test(`at ${viewport.width}, the toast covers no control of the CT600 view`, async ({ page }) => {
    await openExample(page, "ltd", "ltd-scenario-full", viewport, "ct600");
    const toast = page.locator("#toast");
    await expect(toast).toContainText("Loaded");
    const toastBox = await toast.boundingBox();
    const covered = await page.locator("#view-root").evaluate((root, box) => {
      const focusable = root.querySelectorAll("a[href], button, input, select, textarea, [tabindex]:not([tabindex='-1'])");
      const hits = [];
      for (const el of focusable) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        if (r.x < box.x + box.width && box.x < r.x + r.width && r.y < box.y + box.height && box.y < r.y + r.height) {
          hits.push(el.outerHTML.slice(0, 80));
        }
      }
      return hits;
    }, toastBox);
    expect(covered).toEqual([]);
  });
}
