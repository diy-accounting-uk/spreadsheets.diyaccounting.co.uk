// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-examples-clean.browser.test.js — every example book the product
// pages offer loads with no check that needs attention, except the ones its
// note on the start page names. scripts/example-books.json lists those under
// each example's `attention`: a book check by its id, an engine check by its
// label. The Basic Sole Trader full ledger states how each sale and purchase
// was paid, so what customers owe at the year end is below the year's sales.

import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { startStaticServer } from "./serve.js";
import { checksTab, yearTab } from "./diya-gl-views.js";

const publicDir = path.join(process.cwd(), "web/diya-gl.co.uk/public");
const EXAMPLES = JSON.parse(fs.readFileSync(path.join(process.cwd(), "scripts/example-books.json"), "utf-8"));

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

async function openExample(page, product, key) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${baseUrl}/${product}.html?example=${key}`, { waitUntil: "domcontentloaded" });
  await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 60_000 });
  await expect((await checksTab(page)).locator(".checks-list .check-item").first()).toBeAttached({ timeout: 60_000 });
}

// The engine checks and the book checks that do not pass, the engine checks
// by label and the book checks by id.
async function needingAttention(page) {
  const named = [];
  const engine = (await checksTab(page)).locator(".checks-list .check-item.fail, .checks-list .check-item.warn");
  for (let i = 0; i < (await engine.count()); i++) {
    const key = await engine.nth(i).getAttribute("data-r-key");
    named.push(
      String(key)
        .split(" || ")[0]
        .replace(/^check\//, ""),
    );
  }
  const book = (await checksTab(page)).locator(".book-checks-list .check-item.fail, .book-checks-list .check-item.warn");
  for (let i = 0; i < (await book.count()); i++) named.push(await book.nth(i).getAttribute("data-book-check"));
  return named.sort();
}

// The last money figure in a cell's text, whether the key sits on the figure
// or on the row that holds it.
function money(text) {
  const figures = String(text).match(/-?[\d,]*\d(?:\.\d{2})?/g) || [];
  return Number(figures[figures.length - 1].replace(/,/g, ""));
}

for (const [product, examples] of Object.entries(EXAMPLES)) {
  for (const example of examples) {
    const kept = (example.attention || []).slice().sort();
    test(`${example.key} needs attention only where its note says: ${kept.length}`, async ({ page }) => {
      await openExample(page, product, example.key);
      await expect.poll(() => needingAttention(page), { timeout: 30_000 }).toEqual(kept);
      await expect((await checksTab(page)).locator(".drift-summary-item.warn .count")).toHaveText(String(kept.length));
    });
  }
}

test("the Basic Sole Trader full ledger owes less at the year end than it sold in the year", async ({ page }) => {
  await openExample(page, "bst", "bst-scenario-basic");
  await yearTab(page);
  const sales = money(await page.locator("tfoot.year-totals td").nth(0).innerText());
  await page.locator('.tab-btn[data-view="debtors-creditors"]').click();
  const owed = money(await page.locator('[data-r-key*="cell/Debtors & Creditors!C29"]').first().innerText());
  expect(sales).toBe(409180);
  expect(owed).toBe(41800);
  expect(owed).toBeLessThan(sales);
});
