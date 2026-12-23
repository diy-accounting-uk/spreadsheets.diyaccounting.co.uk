// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/spreadsheets-after-download.browser.test.js
// The guide where a reader needs it: one line under the download button for each product, and
// after a download, free or with a donation, what is in the zip, the workbook to open first, the
// guide's first step, its video and the product's Submit step.

import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import path from "node:path";
import { startStaticServer } from "./serve.js";

const PUBLIC_DIR = path.join(process.cwd(), "web/spreadsheets.diyaccounting.co.uk/public");

const PRODUCTS = [
  {
    id: "BasicSoleTrader",
    guide: "Basic Sole Trader",
    page: "guides/bst.html",
    video: "manual-basic-sole-trader",
    holds: "one workbook",
    first: "Financialaccounts",
    step: "bst-business-details",
    submit: null,
  },
  {
    id: "SelfEmployed",
    guide: "Self Employed",
    page: "guides/se.html",
    video: "manual-self-employed",
    holds: "nine workbooks",
    first: "Financialaccounts.xlsx",
    step: "se-business-details",
    submit: "File this return with HMRC",
  },
  {
    id: "Company",
    guide: "Company",
    page: "guides/ltd.html",
    video: "manual-company",
    holds: "13 workbooks",
    first: "Financialaccounts.xlsx",
    step: "ltd-corporate-details",
    submit: "File your accounts with Companies House",
  },
  {
    id: "TaxiDriver",
    guide: "Taxi Driver",
    page: "guides/taxi.html",
    video: "manual-taxi-driver",
    holds: "one workbook",
    first: "Financialaccounts",
    step: "taxi-business-details",
    submit: "File this return with HMRC",
  },
  {
    id: "Payslip05",
    guide: "Payslip",
    page: "guides/payslip.html",
    video: "manual-payslip",
    holds: "one workbook",
    first: "Payslips.xlsx",
    step: "payslip-business-details",
    submit: null,
  },
];

const period = (id, year) => `
  [[products.periods]]
  date = "${year}-04-05"
  label = "April ${year}"
  short = "Apr${year - 2000}"
  format = "Excel 2007"
  filename = "${id} ${year}.zip"
`;

const catalogue = PRODUCTS.map(
  ({ id, guide }) => `[[products]]
id = "${id}"
name = "${guide}"
description = "${guide} package"
${period(id, 2026)}${period(id, 2024)}`,
).join("\n");

let server;

test.beforeAll(async () => {
  server = await startStaticServer(PUBLIC_DIR);
});

test.afterAll(async () => {
  await server.close();
});

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("consent.analytics", "denied"));
  await page.route("**/catalogue.toml", (route) => route.fulfill({ status: 200, contentType: "text/plain", body: catalogue }));
  await page.route("https://www.youtube-nocookie.com/**", (route) =>
    route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><html lang='en'><title>video</title></html>" }),
  );
  await page.route("**/zips/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/octet-stream",
      headers: { "content-disposition": "attachment; filename=package.zip" },
      body: "zip",
    }),
  );
});

async function expectGuideLine(line, product) {
  await expect(line).toHaveText(`Read the ${product.guide} guide · Watch the video`);
  await expect(line.getByRole("link", { name: /^Read the/ })).toHaveAttribute("href", product.page);
  await expect(line.getByRole("link", { name: "Watch the video" })).toHaveAttribute(
    "href",
    `https://submit.diyaccounting.co.uk/watch/${product.video}`,
  );
}

async function expectAfterDownload(page, product, submitStep) {
  const block = page.locator("#after-download");
  await expect(block.getByRole("heading", { name: "What to do next" })).toBeVisible();
  await expect(block).toContainText(`The ${product.guide} zip holds ${product.holds}`);
  const steps = block.locator("ol > li");
  await expect(steps).toHaveCount(3);
  await expect(steps.nth(0)).toContainText("choose Extract All");
  await expect(steps.nth(1)).toContainText(product.first);
  await expect(steps.nth(2).getByRole("link")).toHaveAttribute("href", `${product.page}#${product.step}`);
  await expectGuideLine(block.locator(".guide-line"), product);
  if (product.submit === null) {
    await expect(submitStep).toBeHidden();
    return;
  }
  await expect(submitStep.getByRole("heading")).toHaveText(product.submit);
  await expect(submitStep.getByRole("link")).toHaveAttribute("href", /^https:\/\/submit\.diyaccounting\.co\.uk\//);
  await expect(submitStep.locator("iframe.submit-step-video")).toHaveCount(1);
}

async function returnFromDonation(page, product, query = "stripe=success") {
  await page.goto(`${server.baseUrl}/download.html`, { waitUntil: "domcontentloaded" });
  await page.evaluate((id) => {
    sessionStorage.setItem("donateProduct", id);
    sessionStorage.setItem("donateFilename", `${id} 2024.zip`);
    sessionStorage.setItem("donateAmount", "12");
  }, product.id);
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.goto(`${server.baseUrl}/download.html?${query}`, { waitUntil: "commit" }),
  ]);
  await download.cancel();
}

async function downloadFree(page, product) {
  await page.goto(`${server.baseUrl}/donate.html?product=${product.id}&filename=${encodeURIComponent(`${product.id} 2024.zip`)}`);
  await expect(page.locator("#after-download")).toBeHidden();
  const [download] = await Promise.all([page.waitForEvent("download"), page.locator("#skip-donate-link").click()]);
  await download.cancel();
}

for (const product of PRODUCTS) {
  test(`${product.id}: the guide and its video are linked under the download button`, async ({ page }) => {
    await page.goto(`${server.baseUrl}/download.html`);
    await page.locator("#product-select").selectOption(product.id);
    await expectGuideLine(page.locator("#download-guide-line"), product);
    const [button, line] = await Promise.all(
      ["#download-donate-btn", "#download-guide-line"].map((selector) => page.locator(selector).boundingBox()),
    );
    expect(line.y).toBeGreaterThanOrEqual(button.y + button.height);
  });

  test(`${product.id}: a download without a donation shows what to do next`, async ({ page }) => {
    await downloadFree(page, product);
    await expect(page.locator("#after-download-status")).toHaveText("Your download has started.");
    await expectAfterDownload(page, product, page.locator("#after-download-filing .submit-step"));
    await page.locator("#skip-donate-link").click();
    await expect(page.locator("#after-download-filing .submit-step")).toHaveCount(1);
  });

  test(`${product.id}: a donor sees the same above the share links, with the form on the package downloaded`, async ({ page }) => {
    await returnFromDonation(page, product);
    await expectAfterDownload(page, product, page.locator("#submit-step-thanks"));
    await expect(page.locator("#product-select")).toHaveValue(product.id);
    await expect(page.locator("#download-site-package")).toHaveText(`${product.id} 2024.zip`);
    const inOrder = await page.evaluate(() => {
      const [available, next, submit, share] = ["download-available", "after-download", "submit-step-thanks", "share-links"].map((id) =>
        document.getElementById(id),
      );
      const before = (a, b) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
      return before(available, next) && before(next, submit) && before(submit, share);
    });
    expect(inOrder).toBe(true);
  });
}

test("a donor back from PayPal has the form on the package downloaded", async ({ page }) => {
  await returnFromDonation(page, PRODUCTS[2], "st=Completed");
  await expect(page.locator("#product-select")).toHaveValue("Company");
  await expect(page.locator("#download-site-package")).toHaveText("Company 2024.zip");
});

test("a page opened with no download shows nothing to do next", async ({ page }) => {
  await page.goto(`${server.baseUrl}/download.html`);
  await expect(page.locator("#download-guide-line")).toBeVisible();
  await expect(page.locator("#after-download")).toBeHidden();
  await page.goto(`${server.baseUrl}/donate.html`);
  await expect(page.locator("#after-download")).toBeHidden();
  await expect(page.locator("#after-download-status")).toBeEmpty();
});

for (const colorScheme of ["light", "dark"]) {
  test(`both pages after a download pass axe at 1440, 390 and 320 wide in the ${colorScheme} scheme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    const look = async (name) => {
      for (const width of [1440, 390, 320]) {
        await page.setViewportSize({ width, height: 900 });
        const results = await new AxeBuilder({ page }).exclude("iframe").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
        expect(results.violations.map((v) => `${name} ${width}: ${v.id} ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow, `${name} ${width}: the page does not scroll sideways`).toBeLessThanOrEqual(0);
      }
    };
    await downloadFree(page, PRODUCTS[1]);
    await expect(page.locator("#after-download")).toBeVisible();
    await look("free");
    const player = await page.locator("iframe.submit-step-video").boundingBox();
    expect(Math.min(player.width, player.height), "YouTube's smallest player, at 320 wide").toBeGreaterThanOrEqual(200);
    await returnFromDonation(page, PRODUCTS[1]);
    await expect(page.locator("#after-download")).toBeVisible();
    await look("donor");
  });
}
