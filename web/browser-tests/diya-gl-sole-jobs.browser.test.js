// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-sole-jobs.browser.test.js
//
// The jobs of a sole trader and a taxi driver from the start page: a new book whose year the site
// has no rates for, one product's styles at a time, messages that name a line by what the grid
// shows, the SA103S and the Summary of a subcontractor, and a driver's first fare.

import { test, expect } from "@playwright/test";
import path from "node:path";
import { startStaticServer } from "./serve.js";
import { openView } from "./diya-gl-views.js";

const publicDir = path.join(process.cwd(), "web/diya-gl.co.uk/public");
const KINDS = { bst: "Basic Sole Trader:", se: "Self Employed:", taxi: "Taxi Driver:" };

let server;

test.beforeAll(async () => {
  server = await startStaticServer(publicDir, path.join(process.cwd(), "infra/main/resources/diya-gl-security-headers.json"));
});

test.afterAll(async () => {
  await server.close();
});

async function fillNewBook(page, product, yearEnd) {
  await page.goto(`${server.baseUrl}/index.html`, { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Start a new book" }).click();
  await page.locator("label", { hasText: KINDS[product] }).click();
  await page.locator("#new-book-name").fill("Harriet Vale");
  await page.locator("#new-book-year-end").fill(yearEnd);
  await page.getByRole("button", { name: "Create book" }).click();
}

async function newBook(page, product) {
  await fillNewBook(page, product, "2026-04-05");
  await expect(page.locator(".tab-btn").first()).toBeAttached({ timeout: 30_000 });
}

async function openExample(page, product, key) {
  await page.goto(`${server.baseUrl}/${product}.html?example=${key}`, { waitUntil: "domcontentloaded" });
  await expect(page.locator(".tab-btn").first()).toBeAttached({ timeout: 30_000 });
}

const paint = (locator) =>
  locator.evaluate((element) => {
    const style = getComputedStyle(element);
    return { ink: style.color, behind: style.backgroundColor };
  });

test("a year with no rates keeps what was typed, and says why inside the form", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fillNewBook(page, "bst", "2010-04-05");
  const reason = page.locator("#new-book-error");
  await expect(reason).toContainText("This site does not have the rates for the 2009 to 2010 tax year.");
  await expect(reason).toBeInViewport();
  await expect(page.locator("#new-book-name")).toHaveValue("Harriet Vale");
  await expect(page.locator("#new-book-year-end")).toHaveValue("2010-04-05");
  await expect(page.locator("#empty-state-message")).toBeEmpty();
});

test("a book started from the start page has its own product's styles alone", async ({ page }) => {
  await newBook(page, "se");
  const sheets = () =>
    page
      .locator('link[rel="stylesheet"]')
      .evaluateAll((links) => links.filter((link) => !link.disabled).map((link) => link.getAttribute("href")));
  await expect.poll(sheets).toEqual(["se.css"]);
  await openView(page, "bank");
  const { ink, behind } = await paint(page.locator('.account-switch-btn[aria-pressed="true"]'));
  expect(behind).not.toBe(ink);
  await expect(page.locator(".register-table tbody th").filter({ hasText: "2026" }).first()).toHaveText("Apr 2026");
});

test("a message names a line by its detail, and says when it went to another month", async ({ page }) => {
  await newBook(page, "bst");
  const row = page.locator('.entry-add-row[data-add-journal="sales"]');
  await row.locator('[data-add-field="date"]').fill("3 May 2025");
  await row.locator('[data-add-field="detail"]').fill("Mrs Bell, lawn");
  await row.locator('[data-add-field="amount"]').fill("35");
  await row.locator('[data-add-field="amount"]').press("Enter");
  const toast = page.locator("#toast");
  await expect(toast).toHaveText("Added a sales entry of £35.00, dated 3 May 2025.");

  await page.getByPlaceholder("Name, reference, account or amount").fill("bell");
  const found = page.locator(".line-found button");
  await expect(found.locator(".line-found-more")).toHaveText("Sales");
  await found.click();
  const detail = page.locator("input.entry-detail");
  await detail.fill("Mrs Bell, back lawn");
  await detail.press("Enter");
  await expect(toast).toHaveText("Changed “Mrs Bell, lawn”'s detail to Mrs Bell, back lawn.");
  await page.locator("#undo-btn").click();
  await expect(toast).toHaveText("Undid: changed “Mrs Bell, lawn”'s detail to Mrs Bell, back lawn.");
});

test("a subcontractor's SA103S states the CIS deducted, and the Summary says why its chart is a bar", async ({ page }) => {
  await openExample(page, "bst", "bst-brickwork-pro-nonvat");
  await openView(page, "summary");
  await expect(page.locator("#view-root")).toContainText("One of these amounts is below nil, so this is a bar and not a ring.");
  await openView(page, "sa103s");
  const box = (label) => page.locator(".form-row", { hasText: label });
  await expect(box("Total CIS deductions").locator(".form-amount-box")).toHaveText("200", { timeout: 30_000 });
  await expect(box("Total allowable expenses").locator(".box-parts")).toHaveCSS("display", "block");
  await openView(page, "debtors-creditors");
  const [caption, table] = await page
    .locator(".panel-card")
    .first()
    .evaluate((card) => [".caps-label", "table"].map((part) => card.querySelector(part).getBoundingClientRect().top));
  expect(caption).toBeLessThan(table);
});

test("a driver is told where fares go, and the fare form is one row", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await newBook(page, "taxi");
  await expect(page.locator("#takings-note")).toContainText("Open a week to add its fares.");
  await page.getByText("w/c Mon 7 Apr").click();
  await page.locator('[data-add-fare="2025-04-07"]').click();
  const amount = page.getByLabel("Amount for the new fare");
  await expect(amount).toHaveAttribute("placeholder", "Amount");
  const top = (locator) => locator.evaluate((element) => Math.round(element.getBoundingClientRect().top));
  expect(Math.abs((await top(amount)) - (await top(page.getByLabel("Name for the new fare"))))).toBeLessThan(4);
  await page.getByLabel("Business miles (for the mileage claim)").fill("62");
  await amount.fill("148.50");
  await amount.press("Enter");
  await expect(page.locator("#toast")).toContainText("Added a fare of £148.50");
  const right = (locator) => locator.evaluate((element) => element.getBoundingClientRect().right);
  const head = page.locator("table.day-grid thead th", { hasText: "Miles" });
  expect(Math.abs((await right(page.locator('.day-row[data-day="2025-04-07"] .entry-miles-input'))) - (await right(head)))).toBeLessThan(
    12,
  );

  await page.locator("#entries-toggle").click();
  await expect(page.locator("#entries-toggle")).toHaveText("Show entries — 0 lines in Purchases");
  await openView(page, "quarterly");
  await expect(page.locator("#view-root")).toContainText(
    "Each quarter's totals, for the quarterly updates of Making Tax Digital for Income Tax.",
  );
  await openView(page, "tax-computation");
  await expect(page.locator("#view-root")).toContainText("This is an indication, for your information only");
  await expect(page.locator("#view-root")).not.toContainText("E24");
});
