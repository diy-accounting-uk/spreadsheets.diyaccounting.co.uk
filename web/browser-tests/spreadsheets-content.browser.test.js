// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/spreadsheets-content.browser.test.js
// Browser tests for spreadsheets static HTML content using Playwright

import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { readPackageFacts } from "../../scripts/package-facts.mjs";
import { startStaticServer } from "./serve.js";

const publicDir = path.join(process.cwd(), "web/spreadsheets.diyaccounting.co.uk/public");
const booksDir = path.join(process.cwd(), "web/diya-gl.co.uk/public");

function readHtml(filename) {
  return fs.readFileSync(path.join(publicDir, filename), "utf-8");
}

// The bookkeeping course's unit pages, under courses/, beside the top-level pages.
const coursePages = fs
  .readdirSync(path.join(publicDir, "courses"))
  .filter((f) => f.endsWith(".html"))
  .map((f) => `courses/${f}`);

// The help page, guides/index.html, carries the same shell as the top-level pages.
const helpPages = ["guides/index.html"];

function readBooksHtml(filename) {
  return fs.readFileSync(path.join(booksDir, filename), "utf-8");
}

test.describe("Spreadsheets index.html", () => {
  test("every reviews link is a touch target at least 24px high", async ({ page }) => {
    const server = await startStaticServer(publicDir);
    try {
      await page.goto(`${server.baseUrl}/index.html`, { waitUntil: "load" });
      const links = page.locator("#mainContent a.reviews-link");
      await expect(links).toHaveCount(2);
      for (const link of await links.all()) {
        const box = await link.boundingBox();
        expect(box.height).toBeGreaterThanOrEqual(24);
      }
    } finally {
      await server.close();
    }
  });

  test("has correct meta tags", async ({ page }) => {
    await page.setContent(readHtml("index.html"), { waitUntil: "domcontentloaded" });

    // Title
    const title = await page.title();
    expect(title).toContain("Bookkeeping Spreadsheets");

    // Meta description
    const metaDesc = page.locator('meta[name="description"]');
    const descContent = await metaDesc.getAttribute("content");
    expect(descContent).toBeTruthy();
    expect(descContent.length).toBeGreaterThan(20);

    // Charset
    const charset = page.locator("meta[charset]");
    const charsetVal = await charset.getAttribute("charset");
    expect(charsetVal.toLowerCase()).toBe("utf-8");

    // Viewport
    const viewport = page.locator('meta[name="viewport"]');
    const vpContent = await viewport.getAttribute("content");
    expect(vpContent).toContain("width=device-width");
  });

  test("has product cards with download links", async ({ page }) => {
    await page.setContent(readHtml("index.html"), { waitUntil: "domcontentloaded" });

    const productCards = page.locator(".product-card");
    const cardCount = await productCards.count();
    expect(cardCount).toBeGreaterThanOrEqual(5);

    const downloadLinks = page.locator(".product-card a.btn-download");
    const linkCount = await downloadLinks.count();
    expect(linkCount).toBeGreaterThanOrEqual(5);

    const firstHref = await downloadLinks.first().getAttribute("href");
    expect(firstHref).toContain("download.html?product=");
  });

  test("has JSON-LD structured data", async ({ page }) => {
    await page.setContent(readHtml("index.html"), { waitUntil: "domcontentloaded" });

    const jsonLdScript = page.locator('script[type="application/ld+json"]');
    const count = await jsonLdScript.count();
    expect(count).toBeGreaterThan(0);
    const content = await jsonLdScript.first().textContent();
    const jsonLd = JSON.parse(content);
    expect(jsonLd["@type"]).toBe("SoftwareApplication");
    expect(jsonLd.name).toContain("DIY Accounting");
  });

  test("has footer with required links", async ({ page }) => {
    await page.setContent(readHtml("index.html"), { waitUntil: "domcontentloaded" });

    await expect(page.locator('footer a[href*="privacy"]')).toBeVisible();
    await expect(page.locator('footer a[href*="terms"]')).toBeVisible();

    const footerText = await page.locator("footer").textContent();
    expect(footerText).toContain("DIY Accounting");
  });

  test("has top navigation", async ({ page }) => {
    await page.setContent(readHtml("index.html"), { waitUntil: "domcontentloaded" });

    const topNav = page.locator(".top-nav");
    await expect(topNav).toBeVisible();

    const downloadLink = page.locator('.top-nav a[href="download.html"]');
    await expect(downloadLink).toBeVisible();

    const kbLink = page.locator('.top-nav a[href="knowledge-base.html"]');
    await expect(kbLink).toBeVisible();

    const donateLink = page.locator('.top-nav a[href="donate.html"]');
    await expect(donateLink).toBeVisible();

    const diyaGlLink = page.locator('.top-nav a[href="https://diya-gl.co.uk/"]');
    await expect(diyaGlLink).toBeVisible();
    await expect(diyaGlLink).toHaveText("DIYA-GL");
  });

  test("has a DIYA-GL product card linking to diya-gl.co.uk", async ({ page }) => {
    await page.setContent(readHtml("index.html"), { waitUntil: "domcontentloaded" });

    const card = page.locator(".product-card", { hasText: "DIYA-GL" });
    await expect(card).toBeVisible();
    await expect(card.locator('a[href="https://diya-gl.co.uk/"]').first()).toBeVisible();
  });
});

test.describe("Spreadsheets top navigation carries the DIYA-GL link", () => {
  const topLevelHtmlFiles = [...fs.readdirSync(publicDir).filter((f) => f.endsWith(".html")), ...coursePages, ...helpPages];

  for (const file of topLevelHtmlFiles) {
    test(`${file} top nav links to diya-gl.co.uk`, async ({ page }) => {
      await page.setContent(readHtml(file), { waitUntil: "domcontentloaded" });

      const diyaGlLink = page.locator('.top-nav a[href="https://diya-gl.co.uk/"]');
      await expect(diyaGlLink).toHaveCount(1);
    });
  }
});

test.describe("Spreadsheets download.html", () => {
  test("has correct title", async ({ page }) => {
    await page.setContent(readHtml("download.html"), { waitUntil: "domcontentloaded" });

    const title = await page.title();
    expect(title).toContain("Download");
  });

  test("has download form elements", async ({ page }) => {
    await page.setContent(readHtml("download.html"), { waitUntil: "domcontentloaded" });

    const productSelect = page.locator("#product-select");
    await expect(productSelect).toBeAttached();

    const periodSelect = page.locator("#period-select");
    await expect(periodSelect).toBeAttached();
  });
});

test.describe("Spreadsheets donate.html", () => {
  test("has correct title and Stripe links", async ({ page }) => {
    await page.setContent(readHtml("donate.html"), { waitUntil: "domcontentloaded" });

    const title = await page.title();
    expect(title).toContain("Donate");

    const stripeLinks = page.locator(".stripe-donate-link");
    const count = await stripeLinks.count();
    expect(count).toBeGreaterThanOrEqual(3);

    const firstHref = await stripeLinks.first().getAttribute("href");
    expect(firstHref).toContain("buy.stripe.com");
  });

  test("has PayPal donate form", async ({ page }) => {
    await page.setContent(readHtml("donate.html"), { waitUntil: "domcontentloaded" });

    const paypalForm = page.locator("#paypal-donate-form");
    await expect(paypalForm).toBeAttached();

    const formAction = await paypalForm.getAttribute("action");
    expect(formAction).toBe("https://www.paypal.com/donate");
    await expect(paypalForm.locator('input[name="hosted_button_id"]')).toHaveCount(1);
  });

  test("states the packages' line the build read from git log", async ({ page }) => {
    await page.setContent(readHtml("donate.html"), { waitUntil: "domcontentloaded" });

    let expected = "";
    try {
      expected = readPackageFacts(process.cwd(), new Date());
    } catch {
      // A shallow clone gives no days, and the build writes the page with no line element.
    }
    const line = page.locator(".donate-section .donate-facts");
    if (expected) await expect(line).toHaveText(expected);
    else await expect(line).toHaveCount(0);
    await expect(page.getByText("we rely on voluntary donations")).toHaveCount(0);
  });

  test("offers Resident Pro in one line that links to Submit's bundles page", async ({ page }) => {
    await page.setContent(readHtml("donate.html"), { waitUntil: "domcontentloaded" });

    const link = page.locator(".donate-section .donate-upsell a");
    await expect(link).toHaveText(
      "Resident Pro, £39.99 a year: file VAT returns and accounts, and download spreadsheets with no donation step, kept in a list",
    );
    await expect(link).toHaveAttribute("href", "https://submit.diyaccounting.co.uk/bundles.html");
  });

  test("says how Stripe takes the donation, with the Apple Pay and Google Pay marks", async ({ page }) => {
    await page.setContent(readHtml("donate.html"), { waitUntil: "domcontentloaded" });

    const line = page.locator(".donate-amounts .donate-wallets");
    await expect(line).toContainText("Card, Apple Pay or Google Pay through Stripe");
    await expect(line.locator('img[alt="Apple Pay"]')).toHaveAttribute("src", "images/apple-pay-mark.svg");
    await expect(line.locator('img[alt="Google Pay"]')).toHaveAttribute("src", "images/google-pay-mark.svg");
    await expect(page.getByText("Secure payment via Stripe")).toHaveCount(0);
  });

  test("offers one PayPal button that posts the hosted button and no amount, beside the four Stripe amounts", async ({ page }) => {
    await page.setContent(readHtml("donate.html"), { waitUntil: "domcontentloaded" });

    const form = page.locator("#paypal-donate-form");
    await expect(form.locator("button[type=submit]")).toHaveText(["Donate with PayPal"]);
    await expect(form.locator('input[name="hosted_button_id"]')).toHaveValue("XTEQ73HM52QQW");
    await expect(page.locator('form[action*="paypal.com"] [name="amount"]')).toHaveCount(0);
    const stripe = await page.locator(".stripe-donate-link").evaluateAll((links) => links.map((link) => link.textContent.trim()));
    expect(stripe).toEqual(["£12", "£24", "£45", "Any amount"]);
  });

  test("names the Stripe amounts as a group and the PayPal button by how it pays", async ({ page }) => {
    await page.setContent(readHtml("donate.html"), { waitUntil: "domcontentloaded" });

    const stripe = page.getByRole("group", { name: "Choose a donation amount:" });
    await expect(stripe.getByRole("link", { name: "£12", exact: true })).toHaveCount(1);
    await expect(page.getByRole("button", { name: "Donate with PayPal", exact: true })).toHaveCount(1);
  });
});

test.describe("Spreadsheets knowledge-base.html", () => {
  test("has correct title", async ({ page }) => {
    await page.setContent(readHtml("knowledge-base.html"), { waitUntil: "domcontentloaded" });

    const title = await page.title();
    expect(title).toContain("Knowledge Base");
  });

  test("has search elements", async ({ page }) => {
    await page.setContent(readHtml("knowledge-base.html"), { waitUntil: "domcontentloaded" });

    const searchInput = page.locator("#kb-search");
    await expect(searchInput).toBeAttached();

    const categoryFilter = page.locator("#category-filter");
    await expect(categoryFilter).toBeAttached();

    const articleList = page.locator("#article-list");
    await expect(articleList).toBeAttached();
  });
});

test.describe("Books pages have a footer", () => {
  const booksFiles = ["bst.html", "se.html", "ltd.html", "taxi.html", "probe.html", "save-probe.html", "headlines-probe.html"];

  for (const file of booksFiles) {
    test(`${file} has the licence footer`, async ({ page }) => {
      await page.setContent(readBooksHtml(file), { waitUntil: "domcontentloaded" });

      const footer = page.locator("footer");
      await expect(footer).toBeAttached();

      const footerText = await footer.textContent();
      expect(footerText).toContain("DIY Accounting");
      expect(footerText).toContain("2006-2026");
    });
  }
});

test.describe("DIYA-GL pages link back to Submit and Spreadsheets", () => {
  const SUBMIT_FOOTER_HREF = "https://submit.diyaccounting.co.uk/?utm_source=diya-gl&utm_medium=footer";
  const productFiles = ["index.html", "bst.html", "se.html", "ltd.html", "taxi.html"];

  for (const file of productFiles) {
    test(`${file} footer links to submit.diyaccounting.co.uk and spreadsheets.diyaccounting.co.uk`, async ({ page }) => {
      await page.setContent(readBooksHtml(file), { waitUntil: "domcontentloaded" });

      const footer = page.locator("footer");
      await expect(footer.locator(`a[href="${SUBMIT_FOOTER_HREF}"]`)).toBeVisible();
      await expect(footer.locator('a[href="https://spreadsheets.diyaccounting.co.uk/"]')).toBeVisible();
    });
  }
});

test.describe("All HTML pages have required structure", () => {
  const htmlFiles = [...fs.readdirSync(publicDir).filter((f) => f.endsWith(".html")), ...coursePages, ...helpPages];

  for (const file of htmlFiles) {
    test(`${file} has <html lang> attribute`, async ({ page }) => {
      await page.setContent(readHtml(file), { waitUntil: "domcontentloaded" });

      const htmlTag = page.locator("html");
      const lang = await htmlTag.getAttribute("lang");
      expect(lang, `${file} should have lang attribute`).toBeTruthy();
    });
  }
});
