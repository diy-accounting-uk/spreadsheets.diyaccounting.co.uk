// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-amount-boxes.browser.test.js
//
// What an amount box may hold: a figure, never a nil with a minus sign and
// never a sentence. A line that holds words prints them under its label with
// no box, and a phone keeps each label beside its box number.

import { test, expect } from "@playwright/test";
import path from "node:path";
import { startStaticServer } from "./serve.js";
import { waitForRenderSettled } from "./render-settled.js";
import { openView } from "./diya-gl-views.js";

const EXAMPLES = { bst: "bst-scenario-basic", se: "se-scenario-advanced", taxi: "taxi-scenario-basic", ltd: "ltd-scenario-full" };
const CLASS_2_WORDS = "Class 2 is treated as paid above the small profits threshold";

let site;

test.beforeAll(async () => {
  site = await startStaticServer(
    path.join(process.cwd(), "web/diya-gl.co.uk/public"),
    path.join(process.cwd(), "infra/main/resources/diya-gl-security-headers.json"),
  );
});

test.afterAll(async () => {
  await site.close();
});

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("consent.analytics", "declined"));
  await page.route("https://www.googletagmanager.com/**", (route) => route.abort());
});

async function openExample(page, product) {
  await page.goto(`${site.baseUrl}/${product}.html?example=${EXAMPLES[product]}`, { waitUntil: "domcontentloaded" });
  await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });
}

function negativeNils(page) {
  return page.locator("#view-root").evaluate((root) => {
    const found = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) if (/(^|[^\w.])-£?0(\.0+)?%?(?![\d.,])/.test(walker.currentNode.data)) found.push(walker.currentNode.data);
    return found;
  });
}

for (const product of Object.keys(EXAMPLES)) {
  test(`no view of the ${product} example prints a nil with a minus sign`, async ({ page }) => {
    await openExample(page, product);
    const views = await page.locator(".tab-btn").evaluateAll((tabs) => tabs.map((tab) => tab.dataset.view));
    expect(views.length).toBeGreaterThan(8);
    for (const view of views) {
      await openView(page, view);
      await waitForRenderSettled(page);
      expect(await negativeNils(page), view).toEqual([]);
    }
  });
}

test("a figure that rounds to nil has no minus sign, and one that does not keeps it", async ({ page }) => {
  await openExample(page, "se");
  const shown = await page.evaluate(() => {
    const { fmtMoney, fmtWhole, fmtBoxMoney, fmtBoxWhole, fmtRate } = window.DiyaGlPage.helpers;
    return [-0, -0.004, -1e-7, -0.4, -0.006, -12.5].map((n) => [
      fmtMoney(n),
      fmtWhole(n),
      fmtBoxMoney(n),
      fmtBoxWhole(n),
      fmtRate(n / 100),
    ]);
  });
  expect(shown).toEqual([
    ["£0.00", "£0", "0.00", "0", "0%"],
    ["£0.00", "£0", "0.00", "0", "0.0%"],
    ["£0.00", "£0", "0.00", "0", "0.0%"],
    ["-£0.40", "£0", "-0.40", "0", "-0.4%"],
    ["-£0.01", "£0", "-0.01", "0", "0.0%"],
    ["-£12.50", "-£12", "-12.50", "-12", "-12.5%"],
  ]);
});

test("Class 2 NICs prints its sentence under the label with no money box", async ({ page }) => {
  await openExample(page, "se");
  await openView(page, "income-tax");
  const row = page.locator(".form-row", { hasText: "Class 2 NICs" });
  await expect(row.locator(".form-row-words")).toHaveText(CLASS_2_WORDS);
  await expect(row.locator(".form-amount-box")).toHaveCount(0);
  const [label, words] = await row.evaluate((node) => {
    const text = document.createRange();
    text.selectNode(node.querySelector(".form-row-label").firstChild);
    return [text.getBoundingClientRect().bottom, node.querySelector(".form-row-words").getBoundingClientRect().top];
  });
  expect(words).toBeGreaterThanOrEqual(label - 1);
});

for (const [product, view, sheet, cell] of [
  ["se", "income-tax", "Income Tax", "E12"],
  ["se", "sa103s", "SE Short", "D46"],
  ["se", "vat", "Vat.xlsx!VATQtr1", "G9"],
  ["ltd", "vat-returns", "Vatreturns.xlsx!VATQtr1", "G9"],
]) {
  test(`a ${view} cell of the ${product} example that holds words loses its box, and gets it back with a figure`, async ({ page }) => {
    await openExample(page, product);
    await openView(page, view);
    const hold = (value) =>
      page.evaluate(
        ([sheetKey, cellRef, held]) => {
          window.DIYA_GL_SNAPSHOT.results[sheetKey][cellRef] = held;
          window.DiyaGlPage.helpers.render();
        },
        [sheet, cell, value],
      );
    const figure = page.locator(`#view-root [data-r-key*="${sheet}!${cell}"]`).first();
    await hold("See the notes");
    await expect(figure).toHaveText("See the notes");
    await expect(figure).toHaveClass("form-row-words");
    await hold(1234);
    await expect(figure).toHaveText(/^1,234(\.00)?$/);
    await expect(figure).toHaveClass("form-amount-box");
  });
}

test("boxes 8 and 9 print nil alike for Self Employed and Company", async ({ page }) => {
  const shown = {};
  for (const [product, view] of [
    ["se", "vat"],
    ["ltd", "vat-returns"],
  ]) {
    await openExample(page, product);
    await openView(page, view);
    shown[product] = await page
      .locator(".form-render")
      .evaluateAll((quarters) =>
        quarters.map((quarter) =>
          [...quarter.querySelectorAll(".form-row")]
            .filter((row) => ["8", "9"].includes(row.querySelector(".box-chip").textContent))
            .map((row) => [row.querySelector(".form-amount-box").textContent, row.nextElementSibling.textContent]),
        ),
      );
  }
  const note = "The sheet leaves this box blank. It counts goods moved between Northern Ireland and the EU.";
  expect(shown.se).toEqual(Array(5).fill([["0", note], ["0", note]])); // prettier-ignore
  expect(shown.ltd).toEqual(shown.se);
});

test("on a phone every label starts beside its box number", async ({ page }) => {
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    for (const [product, views] of [
      ["bst", ["sa103s"]],
      ["taxi", ["sa103s"]],
      ["se", ["sa103s", "sa103f", "income-tax", "vat"]],
      ["ltd", ["ct600", "vat-returns", "accounts"]],
    ]) {
      await openExample(page, product);
      for (const view of views) {
        await openView(page, view);
        const below = await page.locator(".form-row:has(> .box-chip)").evaluateAll((rows) =>
          rows
            .filter((row) => {
              const chip = row.querySelector(".box-chip").getBoundingClientRect();
              const label = row.querySelector(".form-row-label").getBoundingClientRect();
              return label.top >= chip.bottom || label.left < chip.right;
            })
            .map((row) => row.textContent),
        );
        expect(below, `${product} ${view} at ${width}`).toEqual([]);
      }
    }
  }
});
