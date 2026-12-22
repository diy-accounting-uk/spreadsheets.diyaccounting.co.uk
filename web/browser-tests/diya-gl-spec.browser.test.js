// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-spec.browser.test.js
//
// The format page wears the DIYA-GL frame: it reflows at 320 pixels with its
// wide tables scrolling inside their own boxes, it follows the dark setting,
// axe finds no WCAG 2.2 A or AA violation at 1440, 390 and 320, and nothing
// it requests answers 400 or more. The page is served from the folder the
// workflow publishes to GitHub Pages, under that site's path prefix.

import { test, expect } from "@playwright/test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { writeLibrarySite } from "../../app/bin/build-diya-gl-spec.js";
import { startStaticServer } from "./serve.js";
import { waitForSettledToast } from "./settled-toast.js";

let AxeBuilder = null;
try {
  ({ default: AxeBuilder } = await import("@axe-core/playwright"));
} catch {
  AxeBuilder = null;
}
const AXE_INSTALL_HINT = "npm install --save-dev @axe-core/playwright@4.13.0";

const SITE_PATH = "spreadsheets.diyaccounting.co.uk";
const WIDTHS = [1440, 390, 320];

let closeServer;
let hostDir;
let baseUrl;

test.beforeAll(async () => {
  hostDir = fs.mkdtempSync(path.join(os.tmpdir(), "library-site-"));
  writeLibrarySite(path.join(hostDir, SITE_PATH));
  const server = await startStaticServer(hostDir, path.join(process.cwd(), "infra/main/resources/diya-gl-security-headers.json"));
  baseUrl = `${server.baseUrl}/${SITE_PATH}`;
  closeServer = server.close;
});

test.afterAll(async () => {
  await closeServer();
  fs.rmSync(hostDir, { recursive: true, force: true });
});

async function openSpec(page, width) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto(`${baseUrl}/spec.html`, { waitUntil: "load" });
}

const sidewaysOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const width of [390, 320]) {
  test(`at ${width} pixels the page does not scroll sideways, and its tables scroll inside their boxes`, async ({ page }) => {
    await openSpec(page, width);
    expect(await sidewaysOverflow(page)).toBe(0);
    const box = page.locator(".spec-scroll").first();
    await expect(box).toHaveAttribute("role", "region");
    await expect(box).toHaveAttribute("aria-label", /, scrolls sideways$/);
    expect(await box.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true);
    await box.focus();
    await page.keyboard.press("ArrowRight");
    // Chromium animates a keyboard scroll, so the offset is read until it moves.
    await expect.poll(() => box.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
  });
}

test("follows the dark setting and the theme control", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await openSpec(page, 1440);
  const canvas = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const light = await canvas();
  await page.emulateMedia({ colorScheme: "dark" });
  const dark = await canvas();
  expect(dark).not.toBe(light);
  await page.locator(".theme-toggle").click();
  expect(await page.evaluate(() => document.documentElement.getAttribute("data-theme"))).toBe("light");
  expect(await canvas()).toBe(light);
});

test("no request the page makes answers 400 or more", async ({ page }) => {
  const failures = [];
  page.on("response", (response) => {
    if (response.status() >= 400) failures.push(`${response.status()} ${response.url()}`);
  });
  await openSpec(page, 1440);
  await page.waitForLoadState("networkidle");
  // A browser fetches an icon only when it shows a tab, so every file the
  // head and body name is fetched here as well, and every file they link to.
  const named = await page.evaluate(() =>
    [...document.querySelectorAll("link[href], script[src], img[src], a[href]")]
      .map((element) => element.href || element.src)
      .filter((url) => url.startsWith(location.origin)),
  );
  expect(named.filter((url) => url.includes("/schema/"))).toHaveLength(3);
  for (const url of named) {
    const response = await page.request.get(url);
    if (response.status() >= 400) failures.push(`${response.status()} ${url}`);
  }
  expect(failures).toEqual([]);
});

test("the site's root page opens the format page", async ({ page }) => {
  await page.goto(`${baseUrl}/index.html`);
  await page.waitForURL(`${baseUrl}/spec.html`);
  await expect(page.locator("h1")).toContainText("The DIYA-GL");
});

for (const width of WIDTHS) {
  test(`at ${width} pixels axe finds no WCAG 2.2 A or AA violation`, async ({ page }, testInfo) => {
    test.skip(!AxeBuilder, `@axe-core/playwright is not installed. Install it with: ${AXE_INSTALL_HINT}`);
    await openSpec(page, width);
    await waitForSettledToast(page);
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    if (results.violations.length) {
      await testInfo.attach(`axe-violations-${width}.json`, {
        body: JSON.stringify(results.violations, null, 2),
        contentType: "application/json",
      });
    }
    expect(results.violations.map((violation) => violation.id)).toEqual([]);
  });
}
