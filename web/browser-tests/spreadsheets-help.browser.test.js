// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/spreadsheets-help.browser.test.js
// Opens the help page, guides/index.html, and checks that every manual
// section, every ladder step and every published video is one link away.
// Screenshots at each width go to target/help-page/.

import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import path from "node:path";
import { readHelpInputs, readVideos, exampleWorkbookUrl, diyaGlBookUrl, walkthroughPage } from "../../app/lib/help-page.js";
import { watchUrl } from "../../app/lib/watch-address.js";
import { startStaticServer } from "./serve.js";

const publicDir = path.join(process.cwd(), "web/spreadsheets.diyaccounting.co.uk/public");
const guidesDir = path.join(publicDir, "guides");
const { manuals, ladder } = readHelpInputs(process.cwd(), guidesDir);
const published = readVideos(guidesDir);

let server;
test.beforeAll(async () => {
  server = await startStaticServer(publicDir);
});
test.afterAll(async () => {
  await server.close();
});

for (const width of [1440, 390]) {
  test(`help page opens at ${width}px with every manual section, ladder step and video linked, and no horizontal scroll`, async ({
    page,
  }) => {
    const errors = [];
    page.on("pageerror", (error) => errors.push(String(error)));
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    await page.setViewportSize({ width, height: 900 });
    const response = await page.goto(`${server.baseUrl}/guides/index.html`, { waitUntil: "load" });
    expect(response.status()).toBe(200);
    await expect(page.locator("article.help h1")).toHaveText("Help");

    const hrefs = new Set(
      await page.locator("article.help a[href]").evaluateAll((links) => links.map((link) => link.getAttribute("href"))),
    );
    for (const { manual, gettingStarted } of manuals) {
      for (const sidecar of [manual, gettingStarted].filter(Boolean)) {
        const pageName = new URL(sidecar.url).pathname.split("/").pop();
        expect(hrefs.has(pageName), `${pageName} linked`).toBe(true);
        const missing = sidecar.sections
          .filter((section) => section.level > 1 && !["Contents", "Contact Information"].includes(section.title))
          .map((section) => `${pageName}#${encodeURIComponent(section.anchor)}`)
          .filter((href) => !hrefs.has(href));
        expect(missing, `${pageName} sections not linked`).toEqual([]);
      }
    }
    for (const step of ladder) {
      const row = page.locator(`#ladder-${step.step.toLowerCase()}`);
      await expect(row.locator(`a[href="${walkthroughPage(step)}"]`)).toHaveCount(1);
      await expect(row.locator(`a[href="${exampleWorkbookUrl(step.key)}"]`)).toHaveText("Filled workbook");
      await expect(row.locator(`a[href="${diyaGlBookUrl(step.page, step.key)}"]`)).toHaveCount(1);
    }
    // The site tags each link to Submit with where the visit came from.
    const addresses = new Set([...hrefs].map((href) => href.split("?")[0]));
    for (const video of published) expect(addresses.has(watchUrl(video.id)), video.title).toBe(true);
    await expect(page.locator('article.help form[action="../knowledge-base.html"] input[name="find"]')).toBeVisible();

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);

    const decline = page.getByRole("button", { name: /decline/i });
    if (await decline.isVisible()) await decline.click();
    await page.screenshot({ path: path.join(process.cwd(), "target", "help-page", `help-${width}.png`), fullPage: true });
    await page.locator("#ladder").scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(process.cwd(), "target", "help-page", `help-${width}-ladder.png`) });
  });
}

test("a manual section link from the help page opens the manual at that section", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${server.baseUrl}/guides/index.html`, { waitUntil: "load" });
  const { manual } = manuals.find((entry) => entry.info.product === "se");
  const section = manual.sections[3];
  const link = page.locator(`a[href="se.html#${encodeURIComponent(section.anchor)}"]`);
  await expect(link).toBeHidden();
  await page.locator("#contents-se > summary").click();
  for (const twisty of await link.locator("xpath=ancestor::details[not(@id)]").all()) await twisty.locator("> summary").click();
  await link.click();
  await expect(page).toHaveURL(new RegExp(`/guides/se\\.html#${section.anchor}$`));
  await expect(page.locator(`[id="${section.anchor}"]`)).toBeAttached();
});

test("a job is two links from the help page: the product's landing page, then the manual's section", async ({ page }) => {
  await page.goto(`${server.baseUrl}/guides/index.html`, { waitUntil: "load" });
  await page.locator("#products").getByRole("link", { name: "Company", exact: true }).click();
  await expect(page).toHaveURL(/\/guides\/ltd\/index\.html$/);
  await page.getByRole("link", { name: "Do the VAT return", exact: true }).click();
  await expect(page).toHaveURL(/\/guides\/ltd\.html#ltd-filing-vat$/);
  await expect(page.locator("#ltd-filing-vat")).toBeInViewport();
  await page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: "Company" }).click();
  await expect(page.getByRole("heading", { name: "Company help" })).toBeVisible();
});

test("the task index leads from a task to the section of the chosen product", async ({ page }) => {
  await page.goto(`${server.baseUrl}/guides/index.html`, { waitUntil: "load" });
  await page.getByRole("link", { name: "Every task, for every product" }).click();
  await page.getByRole("link", { name: "Record fixed assets: Taxi Driver" }).click();
  await expect(page).toHaveURL(/\/guides\/taxi\.html#taxi-fixed-assets$/);
  await expect(page.locator("#taxi-fixed-assets")).toBeInViewport();
});

for (const colorScheme of ["light", "dark"]) {
  test(`the whole help page passes axe at 1440, 390 and 320 wide in the ${colorScheme} scheme, with its lists closed and open`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    for (const width of [1440, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${server.baseUrl}/guides/index.html`, { waitUntil: "load" });
      for (const lists of ["closed", "open"]) {
        if (lists === "open") {
          await page.locator("details").evaluateAll((all) => all.forEach((one) => (one.open = true)));
        }
        const found = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
        const faults = found.violations.map((v) => `${width} ${lists}: ${v.id} ${v.nodes.map((n) => n.target).join(" ")}`);
        expect(faults).toEqual([]);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow, `${width} ${lists}: the page does not scroll sideways`).toBeLessThanOrEqual(0);
      }
    }
  });
}
