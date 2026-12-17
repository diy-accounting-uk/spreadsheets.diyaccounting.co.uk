// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/spreadsheets-linked-note.browser.test.js
// The note above each download of a package whose workbooks link to each other: shown for
// Company and Self Employed, absent for the single-workbook packages, with the panel image and the
// article link.

import { test, expect } from "@playwright/test";
import path from "node:path";
import { startStaticServer } from "./serve.js";

const PUBLIC_DIR = path.join(process.cwd(), "web/spreadsheets.diyaccounting.co.uk/public");
const ARTICLE = "articles/linked-workbooks-show-blank-or-wrong-figures.html";
const NOTE_TEXT = "Unzip the whole package into one folder and open every workbook.";

const PRODUCTS = [
  { id: "BasicSoleTrader", linked: false },
  { id: "SelfEmployed", linked: true },
  { id: "Company", linked: true },
  { id: "TaxiDriver", linked: false },
  { id: "Payslip05", linked: false },
];

const catalogue = PRODUCTS.map(
  ({ id }) => `[[products]]
id = "${id}"
name = "${id}"
description = "${id} package"

  [[products.periods]]
  date = "2026-04-05"
  label = "5 April 2026"
  short = "Any"
  format = "Excel 2007"
  filename = "${id}.zip"
`,
).join("\n");

let closeServer;
let baseUrl;

test.beforeAll(async () => {
  const server = await startStaticServer(PUBLIC_DIR);
  baseUrl = server.baseUrl;
  closeServer = server.close;
});

test.afterAll(async () => {
  await closeServer();
});

async function stubSite(page) {
  await page.route("**/catalogue.toml", (route) => route.fulfill({ status: 200, contentType: "text/plain", body: catalogue }));
  await page.route("**/zips/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/octet-stream",
      headers: { "content-disposition": "attachment; filename=package.zip" },
      body: "",
    }),
  );
}

async function expectNote(note, linked) {
  if (!linked) {
    await expect(note).toBeHidden();
    await expect(note.locator("[data-linked-note]")).toHaveCount(0);
    return;
  }
  await expect(note).toBeVisible();
  await expect(note).toContainText(NOTE_TEXT);
  await expect(note.locator("a")).toHaveAttribute("href", ARTICLE);
  await expect(note.locator("img")).toHaveAttribute("src", "images/workbook-links-panel.png");
  await expect.poll(() => note.locator("img").evaluate((image) => image.naturalWidth)).toBeGreaterThan(0);
}

test.describe("download.html — the linked package note", () => {
  test("shows above Download with optional donation for Company and Self Employed only", async ({ page }) => {
    await stubSite(page);
    await page.goto(`${baseUrl}/download.html`, { waitUntil: "domcontentloaded" });
    await expect(page.locator("#download-form")).toBeVisible();
    for (const { id, linked } of PRODUCTS) {
      await page.selectOption("#product-select", id);
      await expectNote(page.locator("#download-linked-note"), linked);
    }
  });

  for (const { id, linked } of PRODUCTS) {
    test(`after a donation returns with ${id} saved, the download ${linked ? "shows" : "has no"} note`, async ({ page }) => {
      await stubSite(page);
      await page.goto(`${baseUrl}/download.html`, { waitUntil: "domcontentloaded" });
      await page.evaluate((product) => {
        window.localStorage.setItem("consent.analytics", "denied");
        window.sessionStorage.setItem("donateProduct", product);
        window.sessionStorage.setItem("donateFilename", `${product}.zip`);
      }, id);
      const [download] = await Promise.all([
        page.waitForEvent("download"),
        page.goto(`${baseUrl}/download.html?stripe=success`, { waitUntil: "commit" }),
      ]);
      await download.cancel();
      await expect(page.locator("#download-available")).toBeVisible();
      await expectNote(page.locator("#download-available-linked-note"), linked);
    });
  }
});

test.describe("donate.html — the linked package note", () => {
  for (const { id, linked } of PRODUCTS) {
    test(`${id}: the download links ${linked ? "carry" : "carry no"} note`, async ({ page }) => {
      await page.goto(`${baseUrl}/donate.html?product=${id}&filename=${id}.zip`, { waitUntil: "domcontentloaded" });
      await expect(page.locator("#skip-donate-link")).toBeVisible();
      await expectNote(page.locator("#donate-linked-note"), linked);
    });
  }

  test("with no package chosen, no note", async ({ page }) => {
    await page.goto(`${baseUrl}/donate.html`, { waitUntil: "domcontentloaded" });
    await expectNote(page.locator("#donate-linked-note"), false);
  });
});

test("a page on another host sets absolute image and article addresses, and the note carries both", async ({ page }) => {
  const hostPage = "http://host.example/spreadsheets/";
  const siteOrigin = "http://spreadsheets.example";
  const image = `${siteOrigin}/images/workbook-links-panel.png`;
  const article = `${siteOrigin}/${ARTICLE}`;
  await page.route(`${siteOrigin}/**`, async (route) => {
    const response = await route.fetch({ url: route.request().url().replace(siteOrigin, baseUrl) });
    await route.fulfill({ response });
  });
  await page.route(hostPage, (route) =>
    route.fulfill({
      status: 200,
      contentType: "text/html",
      body: `<!doctype html><html><body><div id="note"></div>
<script src="${siteOrigin}/lib/linked-package-note.js"></script>
<script>
LINKED_PACKAGE_IMAGE = ${JSON.stringify(image)};
LINKED_PACKAGE_ARTICLE = ${JSON.stringify(article)};
showLinkedPackageNote(document.getElementById("note"), "Company");
</script></body></html>`,
    }),
  );
  await page.goto(hostPage, { waitUntil: "domcontentloaded" });
  const note = page.locator("#note");
  await expect(note).toContainText(NOTE_TEXT);
  await expect(note.locator("a")).toHaveAttribute("href", article);
  await expect(note.locator("img")).toHaveAttribute("src", image);
  await expect.poll(() => note.locator("img").evaluate((element) => element.naturalWidth)).toBeGreaterThan(0);
});

test("the article explains the banner, Refresh all and not Break all, with the panel image", async ({ page }) => {
  await page.goto(`${baseUrl}/${ARTICLE}`, { waitUntil: "domcontentloaded" });
  const article = page.locator("article");
  await expect(article.locator("h3", { hasText: "Excel says Unable to refresh" })).toBeVisible();
  await expect(article).toContainText("Manage Workbook Links, then Refresh all");
  await expect(article).toContainText("Do not choose Break all.");
  await expect
    .poll(() => article.locator('img[src="../images/workbook-links-panel.png"]').evaluate((image) => image.naturalWidth))
    .toBe(568);
});

const BRAND_DARK = "rgb(16, 104, 104)";

test("the note, licence and GitHub links on the download page use the dark brand colour", async ({ page }) => {
  await stubSite(page);
  await page.goto(`${baseUrl}/download.html`, { waitUntil: "domcontentloaded" });
  await page.selectOption("#product-select", "Company");
  const colours = await page.evaluate(() =>
    [...document.querySelectorAll("#download-linked-note a, .license-notice a, .footer-center a")].map(
      (link) => getComputedStyle(link).color,
    ),
  );
  expect(colours.length).toBe(5);
  for (const colour of colours) expect(colour).toBe(BRAND_DARK);
});

for (const width of [390, 1440]) {
  test(`at ${width} pixels the note's picture sits ${width === 390 ? "above" : "beside"} its text`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await stubSite(page);
    await page.goto(`${baseUrl}/download.html`, { waitUntil: "domcontentloaded" });
    await page.selectOption("#product-select", "Company");
    const image = await page.locator("[data-linked-note] img").boundingBox();
    const text = await page.locator("[data-linked-note] p").first().boundingBox();
    if (width === 390) {
      expect(text.y).toBeGreaterThanOrEqual(image.y + image.height);
      expect(text.width).toBeGreaterThan(250);
    } else {
      const note = await page.locator("[data-linked-note]").boundingBox();
      expect(image.x).toBeGreaterThan(note.x + note.width / 2);
      expect(image.y + image.height).toBeLessThanOrEqual(note.y + note.height);
    }
  });
}

test("the donate page keeps the Apple Pay and Google Pay marks together and colours the Resident Pro link", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto(`${baseUrl}/donate.html`, { waitUntil: "domcontentloaded" });
  const apple = await page.locator(".wallet-mark-apple").boundingBox();
  const google = await page.locator(".wallet-mark-google").boundingBox();
  expect(Math.abs(apple.y + apple.height / 2 - (google.y + google.height / 2))).toBeLessThan(30);
  expect(google.x).toBeGreaterThan(apple.x);
  const colour = await page.locator(".donate-upsell a").evaluate((link) => getComputedStyle(link).color);
  expect(colour).toBe(BRAND_DARK);
});
