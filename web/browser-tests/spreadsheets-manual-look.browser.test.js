// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/spreadsheets-manual-look.browser.test.js
// How the manual pages read: on a phone no table cell breaks a word in two
// and a wide table scrolls in its own box, two notes cited together are
// separated by a comma and a note after text gets none, a picture that
// arrives late does not move the page, and links are the brand colour. Each
// manual and help page passes axe at three widths, in both colour schemes.

import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import path from "node:path";
import { startStaticServer } from "./serve.js";

const publicDir = path.join(process.cwd(), "web/spreadsheets.diyaccounting.co.uk/public");
const MANUALS = ["bst", "bst-getting-started", "se", "taxi", "ltd", "payslip"];
const BRAND_PRIMARY_DARK = "rgb(16, 104, 104)";

let server;
test.beforeAll(async () => {
  server = await startStaticServer(publicDir);
});
test.afterAll(async () => {
  await server.close();
});

// Every word in a table cell whose pieces sit on more than one line.
function splitWordsInCells() {
  const split = [];
  for (const cell of document.querySelectorAll("article.manual td, article.manual th")) {
    const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      for (const match of node.data.matchAll(/\S+/g)) {
        const range = document.createRange();
        range.setStart(node, match.index);
        range.setEnd(node, match.index + match[0].length);
        const tops = new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top)));
        if (tops.size > 1) split.push(match[0]);
      }
    }
  }
  return split;
}

for (const manual of MANUALS) {
  test(`guides/${manual}.html at 390px: no table cell splits a word, and the page itself does not scroll sideways`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const response = await page.goto(`${server.baseUrl}/guides/${manual}.html`, { waitUntil: "load" });
    expect(response.status()).toBe(200);

    expect(await page.evaluate(splitWordsInCells)).toEqual([]);
    const { scrollWidth, clientWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
    expect(await page.locator("article.manual table").count()).toBe(await page.locator("article.manual .table-scroll > table").count());
  });
}

test("a note that follows text has no comma before it; two notes that touch read 4,5", async ({ page }) => {
  for (const manual of MANUALS) {
    await page.goto(`${server.baseUrl}/guides/${manual}.html`, { waitUntil: "load" });
    const text = await page.locator("article.manual").innerText();
    expect(text, manual).not.toContain("HMRC.,39");
    // Two notes in a row with nothing between them carry the build's comma.
    const unseparated = await page.evaluate(
      () =>
        [...document.querySelectorAll("article.manual .footnote-ref")].filter(
          (ref) => ref.previousSibling && ref.previousSibling.nodeType === 1 && ref.previousSibling.matches(".footnote-ref"),
        ).length,
    );
    expect(unseparated, manual).toBe(0);
  }
  await page.goto(`${server.baseUrl}/guides/se.html`, { waitUntil: "load" });
  const separated = page.locator("article.manual .footnote-sep");
  expect(await separated.count()).toBeGreaterThan(0);
  for (const sep of await separated.all()) {
    expect(
      await sep.evaluate((el) => el.previousElementSibling.matches(".footnote-ref") && el.nextElementSibling.matches(".footnote-ref")),
    ).toBe(true);
  }
});

test("pictures that load late move the page by less than 0.1", async ({ page }) => {
  await page.route("**/screenshots/*.png", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${server.baseUrl}/guides/se.html`, { waitUntil: "domcontentloaded" });
  // The viewport rests just above the first picture while it arrives, so
  // text below a picture with no size of its own would be pushed down.
  const shift = await page.evaluate(async () => {
    let total = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) if (!entry.hadRecentInput) total += entry.value;
    }).observe({ type: "layout-shift", buffered: true });
    const first = document.querySelector("article.manual img");
    window.scrollTo(0, first.getBoundingClientRect().top + window.scrollY - 200);
    await new Promise((resolve) => (first.complete ? resolve() : first.addEventListener("load", resolve, { once: true })));
    await new Promise((resolve) => setTimeout(resolve, 300));
    return total;
  });
  expect(await page.evaluate(() => document.querySelector("article.manual img").naturalWidth)).toBeGreaterThan(0);
  expect(shift).toBeLessThan(0.1);
});

for (const width of [1440, 390]) {
  test(`at ${width}, two pictures in a row stand apart, and a wide one opens at full size`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    for (const manual of ["bst", "se", "taxi", "ltd"]) {
      await page.goto(`${server.baseUrl}/guides/${manual}.html`, { waitUntil: "load" });
      const pairs = await page
        .locator("article.manual figure + figure")
        .evaluateAll((figures) =>
          figures.map((figure) =>
            Math.round(figure.getBoundingClientRect().top - figure.previousElementSibling.getBoundingClientRect().bottom),
          ),
        );
      expect(pairs.length, manual).toBeGreaterThan(0);
      expect(
        pairs.filter((gap) => gap < 16),
        manual,
      ).toEqual([]);
    }
    const link = page.locator("article.manual a.full-size").first();
    const cue = link.locator(".full-size-cue");
    await expect(link).toHaveAccessibleName(/^OpenAccounts tab.* Open this picture at full size$/);
    const cueWidth = (await cue.boundingBox()).width;
    if (width < 700) expect(cueWidth).toBeGreaterThan(100);
    else expect(cueWidth).toBeLessThanOrEqual(1);
    const shown = (await link.locator("img").boundingBox()).width;
    await link.click();
    await expect(page).toHaveURL(/guides\/ltd\/screenshots\/open-accounts\.png$/);
    expect(await page.locator("img").evaluate((picture) => picture.naturalWidth)).toBeGreaterThan(shown * 2);
  });
}

test("links are the brand colour on the home page, a manual and the knowledge base", async ({ page }) => {
  for (const [url, link] of [
    ["index.html", "main a:not(.btn-download):not(.btn)"],
    ["guides/se.html", "article.manual a"],
    ["knowledge-base.html", "main a"],
  ]) {
    await page.goto(`${server.baseUrl}/${url}`, { waitUntil: "load" });
    const first = page.locator(link).first();
    await expect(first, url).toHaveCSS("color", BRAND_PRIMARY_DARK);
  }
});

test("a manual's cell addresses are the size of its text, and a chapter heading is larger than the text with space above it", async ({
  page,
}) => {
  await page.goto(`${server.baseUrl}/guides/se.html`, { waitUntil: "load" });
  const sizes = await page.evaluate(() => {
    const px = (el) => parseFloat(getComputedStyle(el).fontSize);
    const code = document.querySelector("article.manual p code");
    const chapter = document.querySelector("article.manual h3");
    return {
      code: px(code),
      text: px(code.parentElement),
      chapter: px(chapter),
      chapterTop: parseFloat(getComputedStyle(chapter).marginTop),
    };
  });
  expect(sizes.code / sizes.text).toBeCloseTo(1, 2);
  expect(sizes.chapter).toBeGreaterThan(sizes.text);
  expect(sizes.chapterTop).toBeGreaterThan(sizes.text);
});

const HELP_PAGES = ["index", "tasks", "bst/index", "se/index", "ltd/index", "taxi/index", "payslip/index"];
for (const page of [...MANUALS, ...HELP_PAGES]) {
  test(`guides/${page}.html meets WCAG 2.2 AA at 1440, 390 and 320 wide in both colour schemes`, async ({ browser }) => {
    for (const colorScheme of ["light", "dark"]) {
      for (const width of [1440, 390, 320]) {
        const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme });
        const tab = await context.newPage();
        await tab.goto(`${server.baseUrl}/guides/${page}.html`, { waitUntil: "load" });
        const { violations } = await new AxeBuilder({ page: tab })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
          .analyze();
        const faults = violations.map((violation) => `${violation.id}: ${violation.nodes[0].html}`);
        expect(faults, `${colorScheme}, ${width} wide`).toEqual([]);
        expect(await tab.evaluate(() => document.documentElement.scrollWidth), `${width} wide`).toBeLessThanOrEqual(width);
        await context.close();
      }
    }
  });
}
