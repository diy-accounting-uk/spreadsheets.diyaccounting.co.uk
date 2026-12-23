// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-dates.browser.test.js
//
// Every date a DIYA-GL view shows reads as 5 Apr 2026 and every amount the
// sheet means as money carries its pound sign and thousands separators. A
// box being edited holds the stored form until the reader leaves it.

import { test, expect } from "@playwright/test";
import path from "node:path";
import { startStaticServer } from "./serve.js";
import { openView as openTab } from "./diya-gl-views.js";

const PUBLIC_DIR = path.join(process.cwd(), "web/diya-gl.co.uk/public");
const EXAMPLES = { bst: "bst-scenario-basic", se: "se-scenario-advanced", taxi: "taxi-scenario-basic", ltd: "ltd-scenario-full" };

let closeServer;
let baseUrl;

test.beforeAll(async () => {
  const server = await startStaticServer(PUBLIC_DIR, path.join(process.cwd(), "infra/main/resources/diya-gl-security-headers.json"));
  baseUrl = server.baseUrl;
  closeServer = server.close;
});

test.afterAll(async () => {
  await closeServer();
});

async function openView(page, product, view) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${baseUrl}/${product}.html?example=${EXAMPLES[product]}&view=${view}`, { waitUntil: "domcontentloaded" });
  await expect(page.locator(".tab-btn").first()).toBeAttached({ timeout: 60_000 });
  await expect(page.locator("#view-root h2").first()).toBeAttached({ timeout: 60_000 });
  await expect(page.locator("#view-root .view-loading")).toHaveCount(0, { timeout: 30_000 });
}

const VIEW_DATES = [
  {
    product: "ltd",
    view: "company",
    where: "Directors' interests, registered",
    cells: '.panel-card:has(h3:text("Directors\' interests")) tbody td:nth-child(3)',
    first: "1 Jan 2020",
  },
  { product: "ltd", view: "payroll", where: "PAYE month", cells: ".panel-card >> nth=0 >> tbody td:nth-child(1)", first: "30 Apr 2025" },
  {
    product: "ltd",
    view: "payroll",
    where: "PAYE payment due",
    cells: ".panel-card >> nth=0 >> tbody td:nth-child(2)",
    first: "22 May 2025",
  },
  {
    product: "ltd",
    view: "admin",
    where: "financial year start",
    cells: "table.register-table tbody td:nth-child(2)",
    first: "1 Apr 2025",
  },
  { product: "ltd", view: "ct600", where: "box 30", cells: '.form-row:has(.box-chip:text-is("30")) .form-amount-box', first: "1 Apr 2025" },
  {
    product: "ltd",
    view: "fixed-assets",
    where: "bought during the year",
    cells: '.panel-card:has(h3:text("Bought during the year")) tbody td:first-child',
    first: "15 May 2025",
  },
  { product: "taxi", view: "fixed-assets", where: "asset register", cells: "tr[data-asset] td:first-child", first: "1 Jun 2025" },
  { product: "bst", view: "year", where: "an entry", cells: "[data-date-entry]", first: "1 Apr 2025", input: true },
  { product: "bst", view: "year", where: "the add row", cells: ".entry-add-date", first: "1 Apr 2025", input: true },
  { product: "bst", view: "business-details", where: "period start", cells: "[data-date-field]", first: "1 Apr 2025", input: true },
];

for (const { product, view, where, cells, first, input } of VIEW_DATES) {
  test(`the ${product} ${view} view prints ${where} as ${first}`, async ({ page }) => {
    await openView(page, product, view);
    const located = page.locator(`#view-root ${cells}`).first();
    if (input) await expect(located).toHaveValue(first);
    else await expect(located).toHaveText(first);
  });
}

test("the Company accounts statement names the year end as 31 Mar 2026", async ({ page }) => {
  await openView(page, "ltd", "accounts");
  await expect(page.locator("#view-root .form-statement").filter({ hasText: "For the year ending" })).toContainText(
    "For the year ending 31 Mar 2026 the company",
  );
});

const STORED_DATE = /\b(19|20)\d{2}-[01]\d-[0-3]\d\b/;
const SLASHED_DATE = /\b\d{1,2}\/\d{1,2}\/\d{4}\b/;
const DAY_SERIAL = /^4\d{4}$/;
const BARE_MONEY = /^-?\d{1,3}(,\d{3})*\.\d{2}$|^-?\d{4,}\.\d{2}$/;
const POUNDS_WITHOUT_COMMAS = /£-?\d{4,}(\.\d{2})?\b/;

for (const product of Object.keys(EXAMPLES)) {
  test(`every ${product} view prints its dates as 5 Apr 2026 and its money with £ and commas`, async ({ page }) => {
    test.setTimeout(240_000);
    await openView(page, product, "summary");
    const views = await page.locator(".tab-btn").evaluateAll((tabs) => tabs.map((tab) => tab.getAttribute("data-view")));
    const found = [];
    for (const view of views) {
      await openTab(page, view);
      await expect(page.locator("#view-root .view-loading")).toHaveCount(0, { timeout: 30_000 });
      const shown = await page.locator("#view-root").evaluate((root) => {
        const texts = [];
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        let node;
        while ((node = walker.nextNode())) {
          const parent = node.parentElement;
          if (!parent || parent.closest(".form-amount-box") || parent.offsetParent === null) continue;
          if (node.textContent.trim()) texts.push({ kind: "text", value: node.textContent.trim() });
        }
        for (const input of root.querySelectorAll("input[data-stored], input[data-date-field]")) {
          if (input.offsetParent !== null) texts.push({ kind: "box", value: input.value });
        }
        return texts;
      });
      for (const { kind, value } of shown) {
        if (STORED_DATE.test(value) || SLASHED_DATE.test(value) || DAY_SERIAL.test(value))
          found.push(`${view}: date "${value.slice(0, 60)}"`);
        if (kind === "text" && (BARE_MONEY.test(value) || POUNDS_WITHOUT_COMMAS.test(value)))
          found.push(`${view}: money "${value.slice(0, 60)}"`);
        if (kind === "box" && BARE_MONEY.test(value)) found.push(`${view}: money box "${value}"`);
      }
    }
    expect(found).toEqual([]);
  });
}

test("a date box shows the stored form while it is edited and prints the typed date when left", async ({ page }) => {
  await openView(page, "bst", "year");
  const addDate = page.locator("#view-root .entry-add-date").first();
  await addDate.focus();
  await expect(addDate).toHaveValue("01/04/2025");
  await addDate.fill("2/4/2025");
  await addDate.blur();
  await expect(addDate).toHaveValue("2 Apr 2025");
  await expect(addDate).toHaveAttribute("data-stored", "2025-04-02");

  await openView(page, "bst", "business-details");
  const periodStart = page.locator("#view-root [data-date-field]").first();
  await periodStart.focus();
  await expect(periodStart).toHaveValue("2025-04-01");
  await periodStart.blur();
  await expect(periodStart).toHaveValue("1 Apr 2025");
});

test("a stock figure prints as money and shows the stored form while it is edited", async ({ page }) => {
  await openView(page, "se", "stock");
  const opening = page.locator('#view-root [data-stock-field="openingValue"]');
  await expect(opening).toHaveValue("£10,000.00");
  await opening.focus();
  await expect(opening).toHaveValue("10000.00");
  await opening.blur();
  await expect(opening).toHaveValue("£10,000.00");
});

test("the CT600 period boxes name their dates without the form's format words", async ({ page }) => {
  await openView(page, "ltd", "ct600");
  const from = page.locator('#view-root .form-row:has(.box-chip:text-is("30"))');
  const to = page.locator('#view-root .form-row:has(.box-chip:text-is("35"))');
  await expect(from.locator(".form-row-label")).toHaveText("From");
  await expect(from.locator(".form-amount-box")).toHaveText("1 Apr 2025");
  await expect(to.locator(".form-row-label")).toHaveText("To");
  await expect(to.locator(".form-amount-box")).toHaveText("31 Mar 2026");
  await expect(page.locator("#view-root .form-row-label", { hasText: "DD MM YYYY" })).toHaveCount(0);
});
