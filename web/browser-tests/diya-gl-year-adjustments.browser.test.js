// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-year-adjustments.browser.test.js
//
// The Year view's "Year-end adjustments" row holds what the workbook adds for
// the year alone, after the last month. Every figure in it names its source
// from the product's manifest; a column with nothing to add shows a dash.

import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { startStaticServer } from "./serve.js";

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

async function openYear(page, product, key) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${baseUrl}/${product}.html?example=${key}&view=year`, { waitUntil: "domcontentloaded" });
  await expect(page.locator("tr.year-adjustments")).toBeAttached({ timeout: 60_000 });
}

async function adjustments(page) {
  return page.locator("tr.year-adjustments td[data-adjustment]").evaluateAll((cells) =>
    cells.map((cell) => {
      const figure = cell.querySelector("[data-adjustment-source]");
      return {
        column: cell.getAttribute("data-adjustment"),
        figure: figure ? figure.textContent : null,
        source: figure ? figure.getAttribute("data-adjustment-source") : null,
        text: cell.textContent,
      };
    }),
  );
}

for (const [product, examples] of Object.entries(EXAMPLES)) {
  for (const example of examples) {
    test(`${example.key}: every year-end adjustment names its source, and every other column shows a dash`, async ({ page }) => {
      await openYear(page, product, example.key);
      const cells = await adjustments(page);
      expect(cells.length).toBeGreaterThan(0);
      const unnamed = cells.filter((cell) => cell.figure !== null && !cell.source).map((cell) => `${cell.column} ${cell.figure}`);
      expect(unnamed).toEqual([]);
      for (const cell of cells.filter((one) => one.figure === null)) expect(cell.text, cell.column).toContain("–");
    });
  }
}

test("taxi-scenario-sp-sixty names the mileage allowance in its adjustment", async ({ page }) => {
  await openYear(page, "taxi", "taxi-scenario-sp-sixty");
  const sources = (await adjustments(page)).map((cell) => cell.source || "").join(" | ");
  expect(sources).toMatch(/[Mm]ileage allowance/);
});
