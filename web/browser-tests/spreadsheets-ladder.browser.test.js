// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/spreadsheets-ladder.browser.test.js
// Opens each walkthrough of the cheese shop ladder at 1440 and 390 wide: every
// picture arrives, the page does not scroll sideways, and it passes axe.

import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import path from "node:path";
import { readLadder, walkthroughPage } from "../../app/lib/help-page.js";
import { readManifest } from "../../app/lib/ladder-pages.js";
import { startStaticServer } from "./serve.js";

const publicDir = path.join(process.cwd(), "web/spreadsheets.diyaccounting.co.uk/public");
const ladder = readLadder(process.cwd());

let server;
test.beforeAll(async () => {
  server = await startStaticServer(publicDir);
});
test.afterAll(async () => {
  await server.close();
});

for (const step of ladder) {
  for (const width of [1440, 390]) {
    test(`the ${step.step} walkthrough opens at ${width}px with every picture and no sideways scroll, and passes axe`, async ({ page }) => {
      test.setTimeout(120_000);
      const errors = [];
      page.on("pageerror", (error) => errors.push(String(error)));
      page.on("console", (message) => {
        if (message.type() === "error") errors.push(message.text());
      });
      const arrived = new Set();
      page.on("response", (response) => {
        if (response.url().endsWith(".webp") && response.status() === 200) arrived.add(response.url().split("/").pop());
      });
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${server.baseUrl}/guides/${walkthroughPage(step)}`, { waitUntil: "load" });
      await expect(page.locator("article h1")).toContainText(`step ${step.step}`);
      const { pictures } = readManifest(path.join(publicDir, "guides"), step.step.toLowerCase());
      expect(arrived.size, "pictures below the screen wait").toBeLessThan(pictures.length);

      if (width === 1440) {
        const hidden = await page.locator(".table-scroll:has(> .ladder-months)").evaluate((box) => box.scrollWidth - box.clientWidth);
        expect(hidden, "the month table fits its column").toBeLessThanOrEqual(0);
      }
      const height = await page.evaluate(() => document.documentElement.scrollHeight);
      expect(height, "the page is short while its sheets are closed").toBeLessThan(14_000);
      const passesAxe = async (state) => {
        const found = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
        const faults = found.violations.map(
          (one) =>
            `${state}: ${one.id} ${one.nodes
              .slice(0, 3)
              .map((node) => node.target)
              .join(" ")}`,
        );
        expect(faults).toEqual([]);
      };
      await passesAxe("closed");

      await page.locator("article details").evaluateAll((all) => all.forEach((one) => (one.open = true)));
      for (const image of await page.locator("article img").all()) await image.scrollIntoViewIfNeeded();
      await expect.poll(() => arrived.size).toBe(pictures.length);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
      await passesAxe("open");
      expect(errors).toEqual([]);
    });
  }
}

test("a step is one link from the help page, and its contents lead to the year end", async ({ page }) => {
  const [step] = ladder;
  await page.goto(`${server.baseUrl}/guides/index.html`, { waitUntil: "load" });
  await page.locator("#ladder-l1").getByRole("link", { name: "Basic Sole Trader", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/guides/${walkthroughPage(step)}$`));
  await page.getByRole("navigation", { name: "Contents of this page" }).getByRole("link", { name: "March 2027 and the year end" }).click();
  await expect(page.locator("#year-end-title")).toBeInViewport();
});

test("a contents link, a link to a step and a second press of the same link each open the sheet they point at", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const address = `${server.baseUrl}/guides/ladder/l4.html`;
  const openSheets = () => page.locator("details.ladder-sheet[open] > summary h3").allTextContents();

  await page.goto(address, { waitUntil: "load" });
  expect(await openSheets()).toEqual([]);
  const link = page.getByRole("navigation", { name: "Contents of this page" }).getByRole("link", { name: "Purchases" }).first();
  const sheet = page.getByRole("heading", { name: "Purchases: the Apr sheet of Purchases.xlsx" });
  await link.click();
  expect(await openSheets()).toEqual(["Purchases: the Apr sheet of Purchases.xlsx"]);
  await expect(sheet).toBeInViewport();
  await sheet.click();
  expect(await openSheets()).toEqual([]);
  await link.click();
  expect(await openSheets()).toHaveLength(1);

  await page.goto("about:blank");
  await page.goto(`${address}#step-30`, { waitUntil: "load" });
  expect(await openSheets()).toHaveLength(1);
  await expect(page.locator("#step-30")).toBeInViewport();
});

test("a link opens its sheet in a browser that leaves a closed sheet closed", async ({ page }) => {
  await page.goto(`${server.baseUrl}/guides/ladder/l1.html`, { waitUntil: "load" });
  // The history moves the address without the browser's own handling of a fragment.
  await page.evaluate(() => {
    history.pushState(null, "", "#step-5");
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  });
  await expect(page.locator("details.ladder-sheet[open] #step-5")).toBeInViewport();
});
