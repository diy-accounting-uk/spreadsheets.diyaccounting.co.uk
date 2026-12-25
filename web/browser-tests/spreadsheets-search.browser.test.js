// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/spreadsheets-search.browser.test.js
// Searches the guides, the courses and the articles from the knowledge base page and the help
// page, as a reader does. The search index is the one that app/bin/build-knowledge-base.js writes.

import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import path from "node:path";
import { startStaticServer } from "./serve.js";

const publicDir = path.join(process.cwd(), "web/spreadsheets.diyaccounting.co.uk/public");
const results = "#article-list .kb-item";

let server;
test.beforeAll(async () => {
  server = await startStaticServer(publicDir);
});
test.afterAll(async () => {
  await server.close();
});

async function search(page, words) {
  await page.goto(`${server.baseUrl}/knowledge-base.html`);
  await expect(page.locator(results).first()).toBeVisible();
  await page.locator("#kb-search").fill(words);
  await expect(page.locator("#search-hint")).toHaveText(/^\d+ results?$/);
}

const badges = (page) => page.locator(`${results} .kb-category-badge`).allTextContents();

for (const [words, section] of [
  ["user guide", /User Guide/],
  ["opening balances", /Opening Balances/],
  ["next year", /The Next Year/],
  ["closing stock", /Stock/],
  ["VAT return", /VAT Return/],
]) {
  test(`"${words}" shows a guide section in the first three results, and its link opens the section`, async ({ page }) => {
    await search(page, words);
    expect((await badges(page)).slice(0, 3)).toContain("Guide");
    const first = page.locator(`${results} a.kb-result`).filter({ hasText: section }).first();
    const [, anchor] = (await first.getAttribute("href")).split("#");
    await first.click();
    await expect(page).toHaveURL(new RegExp(`/guides/[a-z-]+\\.html#${anchor}$`));
    await expect(page.locator(`[id="${anchor}"]`)).toBeInViewport();
  });
}

for (const [words, title, address] of [
  ["start next year's workbook", "Start Next Year's Workbook", /\/guides\/(se|ltd|taxi)\.html#(se|ltd|taxi)-next-year$/],
  ["who must send quarterly updates", "Who Must Send Quarterly Updates", /\/guides\/se\.html#se-mtd-who$/],
  ["with an AI assistant", "With an AI Assistant", /\/guides\/(se|ltd)\.html#(se-vat|ltd)-filing-assistant$/],
  ["company help", "Company help", /\/guides\/ltd\/index\.html$/],
  ["every task", "Every task", /\/guides\/tasks\.html$/],
]) {
  test(`"${words}" finds ${title} in the first three results, and its link opens it`, async ({ page }) => {
    await search(page, words);
    const named = page.locator(results).filter({ hasText: new RegExp(`^Guide${title}Guide`, "i") });
    const all = await page.locator(results).allTextContents();
    const at = all.indexOf(await named.first().textContent());
    expect(at).toBeLessThan(3);
    await named.first().getByRole("link").click();
    await expect(page).toHaveURL(address);
  });
}

test("a guide section named by the words is above every article", async ({ page }) => {
  await search(page, "capital allowances");
  const kinds = await badges(page);
  const firstArticle = kinds.findIndex((kind) => kind !== "Guide" && kind !== "Course");
  expect(firstArticle).toBeGreaterThan(0);
  const titles = await page.locator(results).allTextContents();
  for (const title of ["Capital AllowancesGuide for Self Employed", "Capital allowancesGuide for Company"]) {
    const at = titles.findIndex((text) => text.includes(title));
    expect(at, title).toBeGreaterThanOrEqual(0);
    expect(at, title).toBeLessThan(firstArticle);
  }
});

test("a result says what it is and for which product", async ({ page }) => {
  await search(page, "VAT flat rate scheme");
  await expect(page.locator(results).filter({ hasText: "Guide for Self Employed: Value Added Tax" }).first()).toBeVisible();
  await expect(page.locator(results).filter({ hasText: "Article for Self Employed, Company" }).first()).toBeVisible();
  await page.locator("#category-filter").selectOption("course");
  await page.locator("#kb-search").fill("bank reconciliation");
  await expect(page.locator(results).filter({ hasText: "Course for" }).first()).toBeVisible();
  expect(new Set(await badges(page))).toEqual(new Set(["Course"]));
});

test("a misspelt word still finds its subject, and nonsense finds nothing", async ({ page }) => {
  await search(page, "capital allowences");
  await expect(page.locator(results).first()).toContainText("Capital Allowances");
  await page.locator("#kb-search").fill("zzzqqq");
  await expect(page.locator("#search-hint")).toHaveText("No results. Try different words.");
  await page.locator("#clear-search").click();
  await expect(page.locator("#search-hint")).toHaveText("Showing featured articles");
  await expect(page.locator("#kb-search")).toBeFocused();
});

test("no search shows the featured articles, and an opened article links its guide sections", async ({ page }) => {
  await search(page, "bring last year's figures");
  const article = page.locator(results).filter({ hasText: "How do I bring last year's figures" });
  await article.locator(".kb-question").click();
  await expect(article.locator(".guide-links a").first()).toHaveAttribute("href", /^(\.\.\/)?guides\/bst\.html#/);
  await page.locator("#kb-search").fill("");
  await expect(page.locator("#search-hint")).toHaveText("Showing featured articles");
  expect(await badges(page)).not.toContain("Guide");
});

test("words typed before the search index arrives reach the address and the results", async ({ page }) => {
  let sendIndex;
  const held = new Promise((resolve) => (sendIndex = resolve));
  await page.route("**/search-index.json", async (route) => {
    await held;
    await route.continue();
  });
  await page.goto(`${server.baseUrl}/knowledge-base.html?find=overdraft`, { waitUntil: "load" });
  await expect(page.locator("#kb-search")).toHaveValue("overdraft");
  await page.locator("#kb-search").fill("director's loan");
  await expect(page).toHaveURL(/find=director/);
  await expect(page.locator("#article-list a.kb-result")).toHaveCount(0);

  sendIndex();
  await expect(page.locator("#article-list a.kb-result").first()).toBeVisible();
  await expect(page.locator("#kb-search")).toHaveValue("director's loan");
  await expect(page.locator("#search-hint")).toHaveText(/^\d+ results?$/);
});

test("Back from a guide section returns to the search", async ({ page }) => {
  await search(page, "opening balances");
  await page.locator(`${results} a.kb-result`).first().click();
  await expect(page).toHaveURL(/\/guides\//);
  await page.goBack();
  await expect(page.locator("#kb-search")).toHaveValue("opening balances");
  await expect(page.locator(results).first()).toContainText("Opening Balances");
});

test("the help page's field and its suggested searches open the results", async ({ page }) => {
  await page.goto(`${server.baseUrl}/guides/index.html`);
  await page.getByLabel("Search the guides, the courses and the articles").fill("closing stock");
  await page.getByRole("search").getByRole("button", { name: "Search" }).click();
  await expect(page).toHaveURL(/\/knowledge-base\.html\?find=closing\+stock$/);
  await expect(page.locator(results).first()).toContainText("Stock");
  await page.goBack();
  const suggestions = page.locator(".search-suggestions a");
  await expect(suggestions).toHaveCount(3);
  const words = await suggestions.first().textContent();
  await suggestions.first().click();
  await expect(page.locator("#kb-search")).toHaveValue(words);
  await expect(page.locator(`${results} a.kb-result`).first()).toBeVisible();
});

for (const colorScheme of ["light", "dark"]) {
  test(`the search, the help page and the articles pass axe at 1440, 390 and 320 wide in the ${colorScheme} scheme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    for (const address of [
      "knowledge-base.html?find=VAT%20return",
      "guides/index.html",
      "articles/month-end-year-end.html",
      "articles/basic-sole-trader-last-year-figures-brought-forward.html",
      "articles/getting-started-with-company-limited-package.html",
    ]) {
      await page.goto(`${server.baseUrl}/${address}`);
      if (address.startsWith("knowledge")) await expect(page.locator(results).first()).toBeVisible();
      for (const width of [1440, 390, 320]) {
        await page.setViewportSize({ width, height: 900 });
        const found = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
        expect(found.violations.map((v) => `${address} ${width}: ${v.id} ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow, `${address} ${width}: the page does not scroll sideways`).toBeLessThanOrEqual(0);
      }
    }
  });
}

// Articles whose Markdown source holds each kind of markup, by the words that find them.
for (const [words, title, tag] of [
  ["directors loans dividends", "How Do I Process Directors Loans & Dividends?", "code"],
  ["where does a car go", "Where does a car go in the fixed assets workbook?", "h3"],
  ["linked workbooks blank figures", "Why do my linked workbooks show blank figures?", "img"],
]) {
  test(`"${title}" opens on the knowledge base page with its markup rendered`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 900 });
    await search(page, words);
    const article = page.locator(results).filter({ hasText: title }).first();
    await article.locator(".kb-question").click();
    const answer = article.locator(".kb-answer");
    await expect(answer).toHaveAttribute("data-loaded", "true");
    await expect(answer.locator(tag).first()).toBeVisible();
    expect(await answer.innerText()).not.toMatch(/`|\*\*|^#|!\[/m);
    for (const image of await answer.locator("img").all()) {
      await image.scrollIntoViewIfNeeded();
      await expect.poll(() => image.evaluate((one) => one.naturalWidth)).toBeGreaterThan(0);
      const [picture, card] = [await image.boundingBox(), await article.boundingBox()];
      expect(picture.x + picture.width).toBeLessThanOrEqual(card.x + card.width);
    }
  });
}

test("a link in an opened article goes to the article it names", async ({ page }) => {
  await search(page, "getting started company limited package");
  const article = page.locator(results).filter({ hasText: "Getting Started with the Company Limited Package" });
  await article.locator(".kb-question").click();
  await article.locator(".kb-answer").getByRole("link", { name: "What can DIY Accounting Submit file for me?" }).click();
  await expect(page).toHaveURL(/\/articles\/what-can-diy-accounting-submit-file-for-me\.html$/);
  await expect(page.locator("article.kb-article h2")).toHaveText("What can DIY Accounting Submit file for me?");
});
