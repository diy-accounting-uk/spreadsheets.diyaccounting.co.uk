// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-read-only-fields.browser.test.js
//
// A detail that is only read stands on a book's details as words under its label: Basis of
// accounting on Self Employed, Basic Sole Trader and Taxi Driver, and the first director and
// franked investment income on a Company.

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

// The words under a label. The label and its words are a term and its definition.
const detail = (page, label) =>
  page
    .locator("#view-root .read-only-field")
    .filter({ has: page.getByRole("term").getByText(label, { exact: true }) })
    .getByRole("definition")
    .first();

test.describe("a detail that is only read stands under its label", () => {
  for (const [product, example] of BASIS_PAGES) {
    test(`${product}: Basis of accounting`, async ({ page }) => {
      await openDetails(page, product, example);
      await expect(detail(page, "Basis of accounting")).toHaveText("Cash basis");
    });
  }

  test("ltd: the first director's name, franked investment income and stock at cost", async ({ page }) => {
    await openDetails(page, "ltd", "ltd-brickwork-pro-vat");
    await expect(detail(page, "First director's name")).toHaveText("Mike Brown");
    await expect(detail(page, "Franked investment income")).toHaveText(/^£\d/);
    await expect(detail(page, "Stock at cost")).toHaveText("£3,000.00");
  });
});
