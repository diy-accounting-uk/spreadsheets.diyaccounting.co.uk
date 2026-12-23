// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-month-lines.browser.test.js — a Self Employed month's mileage and
// CIS figures show only for a book that holds one, as one line a group, and
// the month's detail leaves no empty band: its name heads it with the
// entries toggle beside it. The Income Tax view's CIS lines follow the same
// rule.

import { test, expect } from "@playwright/test";
import path from "node:path";
import { startStaticServer } from "./serve.js";
import { openView } from "./diya-gl-views.js";

const publicDir = path.join(process.cwd(), "web/diya-gl.co.uk/public");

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

async function openMonth(page, example, month) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${baseUrl}/se.html?example=${example}`, { waitUntil: "domcontentloaded" });
  await expect(page.locator(".year-table-scroll").first()).toBeAttached({ timeout: 30_000 });
  await page.locator(".year-table tbody tr.year-row", { hasText: month }).first().click();
  await expect(page.locator(".month-detail")).toBeVisible();
}

async function openIncomeTax(page) {
  await openView(page, "income-tax");
  await expect(page.locator("#view-root")).toContainText("Total Income Tax", { timeout: 30_000 });
}

test.describe("DIYA-GL Self Employed month: mileage and CIS lines", () => {
  test("a book with no mileage and no CIS shows no strip and no empty band", async ({ page }) => {
    await openMonth(page, "cheese-shop-l3", "Dec");
    await expect(page.locator(".month-card-strip")).toHaveCount(0);
    await expect(page.locator(".month-detail-head .month-detail-name")).toHaveText("Dec");
    await expect(page.locator(".month-detail-head #entries-toggle")).toHaveText(/Show entries/);
    const gap = await page.locator(".month-detail").evaluate((detail) => {
      const grid = detail.querySelector(".month-summary-grid");
      let bottom = grid.getBoundingClientRect().bottom;
      let widest = 0;
      for (let next = grid.nextElementSibling; next; next = next.nextElementSibling) {
        const box = next.getBoundingClientRect();
        widest = Math.max(widest, box.top - bottom);
        bottom = box.bottom;
      }
      return Math.max(widest, detail.getBoundingClientRect().bottom - bottom);
    });
    expect(gap, "empty space under the summary grid").toBeLessThanOrEqual(40);

    await openIncomeTax(page);
    await expect(page.locator("#view-root")).not.toContainText("CIS");
  });

  test("a book with CIS and no mileage shows one CIS line, and the year's CIS on the Income Tax view", async ({ page }) => {
    await openMonth(page, "se-brickwork-pro-nonvat", "Jun");
    const lines = page.locator(".month-card-strip .month-card-line");
    await expect(lines).toHaveCount(1);
    await expect(lines.first()).toHaveText("CIS: £0.00 suffered this month, £200.00 to date; £0.00 deducted");

    await openIncomeTax(page);
    await expect(page.locator("#view-root")).toContainText("Less: CIS deducted");
    await expect(page.locator("#view-root")).toContainText("CIS deducted from subcontractors, paid to HMRC (no credit)4,000");
  });

  test("a book with mileage and CIS deducted from subcontractors shows both lines", async ({ page }) => {
    await openMonth(page, "se-scenario-advanced", "Jun");
    const lines = page.locator(".month-card-strip .month-card-line");
    await expect(lines).toHaveCount(2);
    await expect(lines.nth(0)).toHaveText(/^Mileage: \d[\d,]* miles to date, £[\d,]+\.\d\d claim this month, £[\d,]+\.\d\d to date$/);
    await expect(lines.nth(1)).toHaveText("CIS: £0.00 suffered this month, £0.00 to date; £1,000.00 deducted");

    await openIncomeTax(page);
    await expect(page.locator("#view-root")).toContainText("CIS deducted from subcontractors, paid to HMRC (no credit)");
  });
});
