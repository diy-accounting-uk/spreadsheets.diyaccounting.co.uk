// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-ltd-deep-links.browser.test.js
//
// The books page's ?example=/&view=/&month= deep links, over diya-gl/ltd.html:
// the same shell (shell.js) that drives diya-gl-deep-links.browser.test.js for
// BST, unchanged, so a link loads one of the three Ltd example books on
// arrival, lands on a view or an open month, and keeps the URL current as
// the reader moves around -- without ever touching the IndexedDB autosave
// record.
//
// The Ltd manifest does not carry a "ct600" view yet, so the view-landing
// case below lands on "profit-loss", a view the manifest does carry.

import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import JSZip from "jszip";
import { startStaticServer } from "./serve.js";
import { encodeBookFragment } from "../../app/lib/diya-gl-link.js";

const publicDir = path.join(process.cwd(), "web/diya-gl.co.uk/public");
const screenshotsDir = path.join(process.cwd(), "reports/screenshots");
fs.mkdirSync(screenshotsDir, { recursive: true });

const VIEWPORTS = {
  "desktop-landscape": { width: 1440, height: 900 },
};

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

function ltdUrl(search) {
  return `${baseUrl}/ltd.html${search || ""}`;
}

const EXAMPLES = [
  { key: "ltd-scenario-full", name: "Precision Code Ltd" },
  { key: "ltd-brickwork-pro-vat", name: "BrickWork Pro Ltd" },
  { key: "ltd-brickwork-pro-nonvat", name: "BrickWork Pro Ltd" },
  { key: "ltd-brickwork-pro-payroll", name: "BrickWork Pro Ltd" },
];

test.describe("DIYA-GL page — Ltd deep links load an example on arrival", () => {
  test("each ?example= loads its book straight away", async ({ page }) => {
    for (const example of EXAMPLES) {
      await page.setViewportSize(VIEWPORTS["desktop-landscape"]);
      await page.goto(ltdUrl(`?example=${example.key}`), { waitUntil: "domcontentloaded" });

      await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });
      await expect(page.locator("#app-title")).toContainText(example.name);
      // A link never shows the file picker's own empty-state card.
      await expect(page.locator(".empty-state")).toHaveCount(0);
    }
  });

  test("&view=profit-loss lands on the Profit & Loss view once the book has loaded", async ({ page }) => {
    await page.setViewportSize(VIEWPORTS["desktop-landscape"]);
    await page.goto(ltdUrl("?example=ltd-scenario-full&view=profit-loss"), { waitUntil: "domcontentloaded" });

    await expect(page.locator('.tab-btn[data-view="profit-loss"]')).toHaveAttribute("aria-current", "page", { timeout: 30_000 });
    await expect(page.locator("#view-root")).not.toBeEmpty();
  });

  test("&month=2025-06 opens June, with its entries, in the year view", async ({ page }) => {
    await page.setViewportSize(VIEWPORTS["desktop-landscape"]);
    await page.goto(ltdUrl("?example=ltd-scenario-full&month=2025-06"), { waitUntil: "domcontentloaded" });

    const juneRow = page.locator('.year-row[data-month="2025-06"]');
    await expect(juneRow).toHaveAttribute("aria-expanded", "true", { timeout: 30_000 });
    await expect(page.locator(".month-detail-row")).toHaveCount(1);
  });

  test("an unknown example id shows the empty state and names the three known ones", async ({ page }) => {
    await page.setViewportSize(VIEWPORTS["desktop-landscape"]);
    await page.goto(ltdUrl("?example=nope"), { waitUntil: "domcontentloaded" });

    await expect(page.locator(".empty-state")).toBeVisible();
    const message = page.locator("#empty-state-message");
    await expect(message).toContainText("ltd-scenario-full");
    await expect(message).toContainText("ltd-brickwork-pro-vat");
    await expect(message).toContainText("ltd-brickwork-pro-nonvat");
  });

  test("clicking a tab after a link load updates the URL to match", async ({ page }) => {
    await page.setViewportSize(VIEWPORTS["desktop-landscape"]);
    await page.goto(ltdUrl("?example=ltd-scenario-full"), { waitUntil: "domcontentloaded" });
    await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });

    await page.locator('.tab-btn[data-view="profit-loss"]').click();
    await expect(page.locator('.tab-btn[data-view="profit-loss"]')).toHaveAttribute("aria-current", "page");
    await expect.poll(() => new URL(page.url()).search).toContain("view=profit-loss");
    await expect.poll(() => new URL(page.url()).search).toContain("example=ltd-scenario-full");
  });

  test("a new book is named in the address by its own id, never by an example's", async ({ page }) => {
    await page.setViewportSize(VIEWPORTS["desktop-landscape"]);
    await page.goto(ltdUrl(), { waitUntil: "domcontentloaded" });

    await page.getByRole("button", { name: "Start a new book" }).click();
    await page.locator("#new-book-name").fill("Acorn Trading Ltd");
    await page.locator("#new-book-year-end").fill("2026-03-31");
    await page.getByRole("button", { name: "Create book" }).click();
    await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });

    await page.locator('.tab-btn[data-view="profit-loss"]').click();
    await expect(page.locator('.tab-btn[data-view="profit-loss"]')).toHaveAttribute("aria-current", "page");
    const bookId = await page.evaluate(() => window.DiyaGlPage.bookId);
    expect(new URL(page.url()).search).toBe(`?open=${bookId}&view=profit-loss&month=2025-04`);
  });
});

test.describe("DIYA-GL page — download=package saves the spreadsheet package", () => {
  test("a book link with download=package saves the package and leaves the address bar without the parameter", async ({ page }) => {
    await page.setViewportSize(VIEWPORTS["desktop-landscape"]);
    const fragment = encodeBookFragment({
      toml: fs.readFileSync(path.join(process.cwd(), "examples/precision-code-ltd/full/book.toml"), "utf8"),
      lines: fs.readFileSync(path.join(process.cwd(), "examples/precision-code-ltd/full/lines.jsonl"), "utf8"),
    }).fragment;

    const [download] = await Promise.all([
      page.waitForEvent("download", { timeout: 60_000 }),
      page.goto(ltdUrl(`?download=package#book=${fragment}`), { waitUntil: "domcontentloaded" }),
    ]);

    expect(download.suggestedFilename()).toMatch(/\.zip$/);
    const stream = await download.createReadStream();
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    const zip = await JSZip.loadAsync(Buffer.concat(chunks));
    const workbooks = Object.keys(zip.files).filter((name) => name.endsWith(".xlsx"));
    expect(workbooks.length, "the package holds the Company workbooks").toBeGreaterThan(1);
    expect(
      workbooks.some((name) => /OpenAccounts|Accounts/i.test(name)),
      "the hub workbook is in the package",
    ).toBe(true);

    await expect(page.locator("#app-title")).toContainText("Precision Code Ltd", { timeout: 30_000 });
    await expect.poll(() => new URL(page.url()).search).not.toContain("download");
  });
});
