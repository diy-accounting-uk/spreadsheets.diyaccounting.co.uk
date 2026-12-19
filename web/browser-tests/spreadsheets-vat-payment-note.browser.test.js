// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/spreadsheets-vat-payment-note.browser.test.js
// The download page links the article with HMRC's VAT bank details when Self Employed is
// selected, and shows no link for the other products. The article prints the details.

import { test, expect } from "@playwright/test";
import path from "node:path";
import { startStaticServer } from "./serve.js";

const PUBLIC_DIR = path.join(process.cwd(), "web/spreadsheets.diyaccounting.co.uk/public");
const ARTICLE = "articles/pay-hmrc-vat-bank-details.html";
const PRODUCTS = ["BasicSoleTrader", "SelfEmployed", "Company", "TaxiDriver"];

const catalogue = PRODUCTS.map(
  (id) => `[[products]]
id = "${id}"
name = "${id}"
description = "${id} package"

  [[products.periods]]
  date = "2026-04-05"
  label = "5 April 2026"
  short = "Any"
  format = "Excel 2007"
  filename = "${id}.zip"
`,
).join("\n");

let closeServer;
let baseUrl;

test.beforeAll(async () => {
  const server = await startStaticServer(PUBLIC_DIR);
  baseUrl = server.baseUrl;
  closeServer = server.close;
});

test.afterAll(async () => {
  await closeServer();
});

test("download.html links the VAT payment article for Self Employed only", async ({ page }) => {
  await page.route("**/catalogue.toml", (route) => route.fulfill({ status: 200, contentType: "text/plain", body: catalogue }));
  await page.goto(`${baseUrl}/download.html`, { waitUntil: "domcontentloaded" });
  await expect(page.locator("#download-form")).toBeVisible();
  const note = page.locator("#download-vat-payment-note");
  for (const id of PRODUCTS) {
    await page.selectOption("#product-select", id);
    if (id === "SelfEmployed") {
      await expect(note).toBeVisible();
      await expect(note.locator("a")).toHaveAttribute("href", ARTICLE);
    } else {
      await expect(note).toBeHidden();
    }
  }
});

test("the article prints HMRC's VAT account, sort code and overseas details", async ({ page }) => {
  const response = await page.goto(`${baseUrl}/${ARTICLE}`, { waitUntil: "domcontentloaded" });
  expect(response.status()).toBe(200);
  const body = await response.text();
  for (const detail of ["11963155", "08 32 00", "HMRC VAT", "GB36 BARC 2005 1773 1523 91", "BARCGB22", "E14 5HP"]) {
    expect(body).toContain(detail);
  }
});
