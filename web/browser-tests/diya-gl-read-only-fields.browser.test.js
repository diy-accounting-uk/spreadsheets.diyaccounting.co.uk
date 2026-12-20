// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-read-only-fields.browser.test.js
//
// A read-only field on a book's details takes its accessible name from the label above it, so a
// screen reader names the figure it reads out: Basis of accounting on Self Employed, Basic Sole
// Trader and Taxi Driver, and the first director and franked investment income on a Company.

import { test, expect } from "@playwright/test";
import path from "node:path";
import { startStaticServer } from "./serve.js";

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

async function openDetails(page, product, example) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${baseUrl}/${product}.html?example=${example}&view=business-details`, { waitUntil: "domcontentloaded" });
  await expect(page.locator('.tab-btn[data-view="business-details"]')).toHaveAttribute("aria-current", "page", { timeout: 30_000 });
}

const BASIS_PAGES = [
  ["se", "se-brickwork-pro-vat"],
  ["bst", "bst-brickwork-pro-nonvat"],
  ["taxi", "taxi-scenario-basic"],
];

test.describe("a read-only field is named by its label", () => {
  for (const [product, example] of BASIS_PAGES) {
    test(`${product}: Basis of accounting names its read-only field`, async ({ page }) => {
      await openDetails(page, product, example);
      const field = page.getByRole("textbox", { name: "Basis of accounting", exact: true });
      await expect(field).toHaveValue("Cash basis");
      await expect(field).toHaveAttribute("readonly", "");
    });
  }

  test("ltd: the first director's name and franked investment income name their read-only fields", async ({ page }) => {
    await openDetails(page, "ltd", "ltd-brickwork-pro-vat");
    await expect(page.getByRole("textbox", { name: "First Director's Name", exact: true })).toHaveValue("Mike Brown");
    await expect(page.getByRole("textbox", { name: "Franked investment income", exact: true })).toHaveValue(/^£\d/);
    await expect(page.getByRole("textbox", { name: "Stock at cost", exact: true })).toHaveValue("£3,000.00");
  });
});
