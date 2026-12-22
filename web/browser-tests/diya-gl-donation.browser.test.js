// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-donation.browser.test.js
//
// The two donation nudges diya-gl/shell.js shows: one the first time the year
// view renders a loaded book's real figures, one after a save completes.
// Both are corner cards, both link the same Stripe donation buy.stripe.com
// donate.html carries, and both are gated on a localStorage flag so a
// browser sees each at most once, ever.

import { test, expect } from "@playwright/test";
import path from "node:path";
import { startStaticServer } from "./serve.js";
import { captureOpenedWindows, openedBy } from "./diya-gl-views.js";

const PUBLIC_DIR = path.join(process.cwd(), "web/diya-gl.co.uk/public");

// The same link shell.js itself reads off window.DIYA_GL_DONATE_LINK
// (donate-config.js, generated per environment by
// scripts/build-donate-page.mjs) -- read back from the page rather than
// copied here, so this spec cannot drift from what the page actually loaded.
async function donateStripeLink(page) {
  return page.evaluate(() => window.DIYA_GL_DONATE_LINK);
}

let closeServer;
let baseUrl;

test.beforeAll(async () => {
  const server = await startStaticServer(PUBLIC_DIR, path.join(process.cwd(), "infra/main/resources/diya-gl-security-headers.json"));
  baseUrl = server.baseUrl;
  closeServer = server.close;
});

test.afterAll(async () => {
  await closeServer();
});

function bstUrl() {
  return `${baseUrl}/bst.html`;
}

// Every test starts from a clean localStorage: navigate once, clear it, then
// reload so the page's own scripts run against an empty store.
test.beforeEach(async ({ page }) => {
  await captureOpenedWindows(page);
  await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
  await page.evaluate(() => window.localStorage.clear());
  await page.reload({ waitUntil: "domcontentloaded" });
});

async function loadExample(page) {
  await page.getByRole("button", { name: /bst-scenario-basic/ }).click();
  await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });
}

// The same Book tab button a reader presses, which opens Submit to make the download.
async function triggerSave(page, name) {
  await openedBy(page, () => page.locator("#view-root .book-downloads").getByRole("button", { name, exact: true }).click());
}

test.describe("DIYA-GL page — the donation line", () => {
  test("nothing asks for a donation on arrival or when a book loads", async ({ page }) => {
    await expect(page.locator(".donation-prompt, #donation-line")).toHaveCount(0);
    await loadExample(page);
    await expect(page.locator(".donation-prompt, #donation-line")).toHaveCount(0);
    await page.locator('.tab-btn[data-view="book"]').click();
    await expect(page.locator("#view-root .book-downloads")).toBeVisible();
    await expect(page.locator(".donation-prompt, #donation-line")).toHaveCount(0);
  });

  test("the first download shows one line under the button pressed, linking the Stripe donation", async ({ page }) => {
    await loadExample(page);
    await page.locator('.tab-btn[data-view="book"]').click();
    await triggerSave(page, "Spreadsheet package (.zip)");

    const line = page.locator("#donation-line");
    await expect(line).toHaveCount(1);
    await expect(line).toContainText("please consider a donation");
    const pressed = page
      .locator("#view-root .book-downloads li")
      .filter({ has: page.getByRole("button", { name: "Spreadsheet package (.zip)" }) });
    await expect(pressed.locator("#donation-line")).toHaveCount(1);

    const donateLink = line.locator("a.btn-primary");
    await expect(donateLink).toHaveText("Donate £12");
    await expect(donateLink).toHaveAttribute("href", await donateStripeLink(page));
    await expect(donateLink).toHaveAttribute("target", "_blank");
    await expect(donateLink).toHaveAttribute("rel", "noopener");

    // A later download of another file keeps the one line where it was.
    await triggerSave(page, "DIYA-GL book (.zip)");
    await expect(page.locator("#donation-line")).toHaveCount(1);
    await expect(pressed.locator("#donation-line")).toHaveCount(1);
  });
});
