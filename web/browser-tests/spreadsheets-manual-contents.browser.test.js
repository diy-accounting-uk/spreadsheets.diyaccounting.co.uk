// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/spreadsheets-manual-contents.browser.test.js
// The contents of a manual page: beside the text and in view from 1024 wide,
// one closed line at the top of the screen below that, the section on screen
// marked, and every link landing on its heading in view.

import { test, expect } from "@playwright/test";
import path from "node:path";
import { startStaticServer } from "./serve.js";

const publicDir = path.join(process.cwd(), "web/spreadsheets.diyaccounting.co.uk/public");
const MANUALS = ["bst", "bst-getting-started", "se", "taxi", "ltd", "payslip"];

let server;
test.beforeAll(async () => {
  server = await startStaticServer(publicDir);
});
test.afterAll(async () => {
  await server.close();
});

const open = async (page, manual, width) => {
  await page.setViewportSize({ width, height: 900 });
  await page.goto(`${server.baseUrl}/guides/${manual}.html`, { waitUntil: "load" });
};

for (const width of [1440, 390]) {
  for (const manual of MANUALS) {
    test(`guides/${manual}.html at ${width}: each contents link shows its heading and is marked`, async ({ page }) => {
      await open(page, manual, width);
      const hashes = await page.locator(".manual-contents nav a").evaluateAll((links) => links.map((link) => link.hash));
      expect(hashes.length).toBeGreaterThan(15);
      const wrong = await page.evaluate(async (all) => {
        const faults = [];
        const bar = document.querySelector(".manual-contents > summary");
        for (const hash of all) {
          location.hash = hash;
          await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve))));
          const top = document.querySelector(hash).getBoundingClientRect().top;
          const covered = innerWidth < 1024 && top < bar.getBoundingClientRect().bottom;
          const atEnd = scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
          const marked = [...document.querySelectorAll(".manual-contents a[aria-current]")].map((link) => link.hash);
          if (covered || top < 0 || top > innerHeight || (!atEnd && marked.join() !== hash)) faults.push({ hash, top, marked });
        }
        return faults;
      }, hashes);
      expect(wrong).toEqual([]);
    });
  }
}

for (const width of [1440, 1024]) {
  test(`at ${width} the contents stand open beside the text and stay in view`, async ({ page }) => {
    await open(page, "ltd", width);
    const contents = page.locator(".manual-contents");
    await expect(contents).toHaveAttribute("open", "");
    await page.evaluate(() => document.getElementById("ltd-fixed-asset-additions").scrollIntoView());
    await expect(contents.locator('a[href="#ltd-fixed-asset-additions"]')).toBeInViewport();
    const [box, text] = [await contents.boundingBox(), await page.locator("article.manual").boundingBox()];
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(text.x);
  });
}

for (const width of [390, 320]) {
  test(`at ${width} the contents are one closed line that opens over the text, and Escape or a link closes it`, async ({ page }) => {
    await open(page, "ltd", width);
    const contents = page.locator(".manual-contents");
    const summary = contents.locator("> summary");
    await expect(contents).not.toHaveAttribute("open", "");
    await page.evaluate(() => document.getElementById("ltd-vat-flat-rate").scrollIntoView());
    await expect(summary).toHaveText("Contents: VAT");
    expect((await summary.boundingBox()).y).toBeLessThanOrEqual(1);

    const heading = page.locator("#ltd-vat-flat-rate");
    // Where the text starts in the document: Chrome hides a push by correcting the scroll, and Safari does not.
    const textStart = () => page.evaluate(() => document.querySelector("article.manual").getBoundingClientRect().top + window.scrollY);
    const before = { heading: (await heading.boundingBox()).y, text: await textStart() };
    // A locator's click scrolls a sticky element into view first; a reader's click does not.
    const bar = await summary.boundingBox();
    await page.mouse.click(bar.x + 40, bar.y + bar.height / 2);
    await expect(contents.locator("nav")).toBeVisible();
    expect((await heading.boundingBox()).y).toBeCloseTo(before.heading, 0);
    expect(await textStart()).toBeCloseTo(before.text, 0);
    await page.keyboard.press("Escape");
    await expect(contents).not.toHaveAttribute("open", "");
    await expect(summary).toBeFocused();

    await summary.click();
    await contents.getByRole("link", { name: "Sales", exact: true }).click();
    await expect(contents).not.toHaveAttribute("open", "");
    await expect(page.locator("#ltd-sales")).toBeInViewport();
  });
}

test("a chapter's last line leads to the next chapter and opens the contents", async ({ page }) => {
  await open(page, "ltd", 390);
  const links = page.locator(".chapter-links").filter({ hasText: "Next: Sales" }).first();
  await links.getByRole("link", { name: "Contents" }).click();
  await expect(page.locator(".manual-contents")).toHaveAttribute("open", "");
  await expect(page.locator(".manual-contents > summary")).toBeFocused();
  await page.keyboard.press("Escape");
  await links.getByRole("link", { name: "Next: Sales", exact: true }).click();
  await expect(page.locator("#ltd-sales")).toBeInViewport();
});

test("a line of a manual's text is at most 75 characters wide", async ({ page }) => {
  await open(page, "ltd", 1440);
  const widest = await page.evaluate(() => {
    const paragraphs = [...document.querySelectorAll("article.manual > p")];
    const ruler = document.createElement("span");
    ruler.style.cssText = "display:inline-block;width:75ch";
    paragraphs[0].append(ruler);
    return Math.max(...paragraphs.map((one) => one.getBoundingClientRect().width)) - ruler.getBoundingClientRect().width;
  });
  expect(widest).toBeLessThanOrEqual(1);
});
