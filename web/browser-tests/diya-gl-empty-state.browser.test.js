// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-empty-state.browser.test.js
//
// The books page's two leftovers from the data model (PLAN_DIYA_GL_BST_CLI_MCP_WEB_SPIKE.md):
// the new-book form (the second way in -- an empty but valid book from a
// short form) and IndexedDB autosave of the working book (survives a closed
// tab, offered back on return, never loaded silently).

import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { startStaticServer } from "./serve.js";

const publicDir = path.join(process.cwd(), "web/diya-gl.co.uk/public");
const screenshotsDir = path.join(process.cwd(), "reports/screenshots");
fs.mkdirSync(screenshotsDir, { recursive: true });

const VIEWPORTS = {
  "desktop-landscape": { width: 1440, height: 900 },
};

// A real HTTP origin, exactly like diya-gl-bst.browser.test.js: the engine's
// resource loader fetches schemas and tax data from site-absolute paths, and
// IndexedDB itself is scoped to an origin -- a file:// page has neither.
let closeServer;
let baseUrl;

test.beforeAll(async () => {
  const server = await startStaticServer(publicDir, path.join(process.cwd(), "infra/main/resources/diya-gl-security-headers.json"));
  baseUrl = server.baseUrl;
  closeServer = server.close;
});

test.afterAll(async () => {
  await closeServer();
});

function bstUrl() {
  return `${baseUrl}/bst.html`;
}

test.describe("DIYA-GL page — one decision on the card", () => {
  test("choosing a file is the filled button; everything else is quieter", async ({ page }) => {
    await page.setViewportSize(VIEWPORTS["desktop-landscape"]);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });

    const picker = page.locator('label[for="file-picker"]');
    await expect(picker).toHaveText("Choose a file");

    // "Filled" is what makes it the one decision: its background is the
    // brand colour, and the secondary controls sit on the card's own surface.
    const [pickerBackground, newBookBackground] = await Promise.all([
      picker.evaluate((el) => getComputedStyle(el).backgroundColor),
      page.locator("#new-book-btn").evaluate((el) => getComputedStyle(el).backgroundColor),
    ]);
    expect(pickerBackground).not.toBe(newBookBackground);
    expect(pickerBackground).toBe("rgb(21, 132, 132)");

    // The card is the drop zone and says so.
    await expect(page.locator(".empty-state #drop-hint")).toContainText("drop");
  });

  test("a product page lists its own examples first, and the other products' as links to their pages", async ({ page }) => {
    await page.setViewportSize(VIEWPORTS["desktop-landscape"]);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });

    expect(await page.locator("[data-start-product]").evaluateAll((buttons) => buttons.map((b) => b.dataset.startProduct))).toEqual([
      "bst",
      "ltd",
      "se",
      "taxi",
    ]);
    const bstKeys = await page.evaluate(() => window.DiyaGlExamples.bst.map((example) => example.key));
    expect(await page.locator(".example-list [data-example]").evaluateAll((buttons) => buttons.map((b) => b.dataset.example))).toEqual(
      bstKeys,
    );

    await page.locator('[data-start-product="taxi"]').click();
    const taxiKeys = await page.evaluate(() => window.DiyaGlExamples.taxi.map((example) => example.key));
    expect(await page.locator(".example-list a").evaluateAll((links) => links.map((a) => a.getAttribute("href")))).toEqual(
      taxiKeys.map((key) => `taxi.html?example=${key}`),
    );
  });

  test("mobile portrait keeps the save bar away until there is a book to save", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    await expect(page.locator("#mobile-action-bar")).toBeHidden();

    await page.getByRole("button", { name: /bst-scenario-basic/ }).click();
    await expect(page.locator(".month-cards")).toBeVisible({ timeout: 30_000 });
    await expect(page.locator("#mobile-action-bar")).toBeVisible();
  });
});

test.describe("DIYA-GL page — new-book form", () => {
  test("the form creates and renders an empty, honest book", async ({ page }) => {
    await page.setViewportSize(VIEWPORTS["desktop-landscape"]);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });

    await page.getByRole("button", { name: "Start a new book" }).click();
    await expect(page.locator("#new-book-form")).toBeVisible();
    await page.screenshot({ path: path.join(screenshotsDir, "diya-gl-new-book-form.png"), fullPage: false });

    await page.locator("#new-book-name").fill("Acorn Trading");
    await page.locator("#new-book-year-end").fill("2026-03-31");
    await page.getByRole("button", { name: "Create book" }).click();

    await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });
    await expect(page.locator("#app-title")).toContainText("Acorn Trading");

    // Twelve month rows, the year totals row reading zero -- an empty book
    // renders honestly, not as a blank page.
    await expect(page.locator(".year-table tbody tr.year-row")).toHaveCount(12);
    await expect(page.locator(".year-totals td").first()).toContainText("£0.00");

    // No as-read layer to compare against, so no drift is possible, and
    // every check on a book with no lines to fail passes.
    const snapshot = await page.evaluate(() => {
      const s = window.DIYA_GL_SNAPSHOT;
      return {
        driftCount: s.drift.length,
        checksFailing: s.checks.filter((c) => c.result !== "pass").length,
        checksTotal: s.checks.length,
        hasBook: !!s.book,
        linesCount: s.lines.length,
        sourceKind: s.source && s.source.kind,
      };
    });
    expect(snapshot.driftCount).toBe(0);
    expect(snapshot.checksFailing).toBe(0);
    expect(snapshot.checksTotal).toBeGreaterThan(0);
    expect(snapshot.hasBook).toBe(true);
    expect(snapshot.linesCount).toBe(0);
    expect(snapshot.sourceKind).toBe("new");
  });

  test("an empty submission shows validation errors in the page's own styling", async ({ page }) => {
    await page.setViewportSize(VIEWPORTS["desktop-landscape"]);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });

    await page.getByRole("button", { name: "Start a new book" }).click();
    await page.getByRole("button", { name: "Create book" }).click();

    const error = page.locator("#new-book-error");
    await expect(error).toBeVisible();
    await expect(error).toHaveClass(/upload-error/);
    await expect(error).toContainText("business name");
    await expect(error).toContainText("year-end date");

    // The page stays on the form, not a stack trace or a dead end.
    await expect(page.locator("#new-book-form")).toBeVisible();
  });
});

test.describe("DIYA-GL page — IndexedDB autosave", () => {
  test("a loaded book survives a reload via the continue offer; discard clears it", async ({ page }) => {
    await page.setViewportSize(VIEWPORTS["desktop-landscape"]);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });

    // No offer before anything has ever been loaded.
    await expect(page.locator(".continue-offer")).toHaveCount(0);

    await page.getByRole("button", { name: /bst-sp-sixty/ }).click();
    await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });

    // A closed-tab-and-back is a reload against the same origin: the working
    // book was never uploaded anywhere, but it survives locally.
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    const offer = page.locator(".continue-offer");
    await expect(offer).toBeVisible({ timeout: 10_000 });
    await expect(offer).toContainText(/sp-sixty/);
    // The fresh options are still offered alongside it -- never a fork the
    // reader must resolve before doing anything else.
    await expect(page.getByRole("button", { name: "Start a new book" })).toBeVisible();
    await expect(page.getByRole("button", { name: /bst-scenario-basic/ })).toBeVisible();
    await page.screenshot({ path: path.join(screenshotsDir, "diya-gl-continue-offer.png"), fullPage: false });

    // It never loads on its own -- only the explicit Continue click does.
    await expect(page.locator(".year-table-scroll, .month-cards")).toHaveCount(0);

    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });
    await expect(page.locator("#app-title")).toContainText("SP Sixty");

    // Reload again, then discard: the offer is gone for good, not just for
    // this page view.
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    await expect(page.locator(".continue-offer")).toBeVisible({ timeout: 10_000 });
    await page.getByRole("button", { name: "Discard" }).click();
    await expect(page.locator(".continue-offer")).toHaveCount(0);

    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    await expect(page.locator(".continue-offer")).toHaveCount(0);
  });

  test("a broken IndexedDB degrades to no-autosave without breaking the page", async ({ page }) => {
    // Simulate a blocked/unavailable store: indexedDB.open always throws.
    await page.addInitScript(() => {
      Object.defineProperty(window, "indexedDB", {
        configurable: true,
        get() {
          return {
            open() {
              throw new Error("IndexedDB unavailable in this simulated environment");
            },
          };
        },
      });
    });

    await page.setViewportSize(VIEWPORTS["desktop-landscape"]);
    const consoleErrors = [];
    page.on("pageerror", (error) => consoleErrors.push(String(error)));
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });

    await expect(page.locator(".empty-state h2").first()).toHaveText("Open a book");
    await expect(page.locator(".continue-offer")).toHaveCount(0);

    await page.getByRole("button", { name: /bst-sp-sixty/ }).click();
    await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });

    expect(consoleErrors, "a broken IndexedDB never raises an uncaught page error").toEqual([]);
  });
});
