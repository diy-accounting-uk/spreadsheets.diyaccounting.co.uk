// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-figure-lines.browser.test.js
//
// A figure opens the lines that make it: on the profit and loss, tax and VAT
// views of all four products, in the Summary's legend and in a failed check.
// The lines, with the parts no line makes, add up to the figure pressed, and
// each line leads to its own row.

import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import path from "node:path";
import { startStaticServer } from "./serve.js";
import { openView } from "./diya-gl-views.js";
import { waitForRenderSettled } from "./render-settled.js";
import { waitForSettledToast } from "./settled-toast.js";

const EXAMPLES = { bst: "bst-scenario-basic", se: "se-scenario-advanced", taxi: "taxi-scenario-basic", ltd: "ltd-scenario-full" };
const TAX_VIEWS = { bst: "income-tax", se: "income-tax", taxi: "tax-computation", ltd: "corporation-tax" };
const PANEL = "#figure-lines";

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

async function openExample(page, product, example = EXAMPLES[product]) {
  await page.goto(`${site.baseUrl}/${product}.html?example=${example}`, { waitUntil: "domcontentloaded" });
  await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });
}

const figureButton = (page, label) => page.locator("#view-root").getByRole("button", { name: `, ${label}: show the lines` });

// Presses every figure of the open view in turn and answers what each panel holds.
function pressEveryFigure(page) {
  return page.locator("#view-root").evaluate((root) => {
    const money = (text) => Number(text.replace(/[£,]/g, ""));
    return [...root.querySelectorAll(".figure-btn")].map((button) => {
      button.click();
      const panel = root.querySelector("#figure-lines");
      const cells = (selector) => [...panel.querySelectorAll(selector)].map((cell) => money(cell.textContent));
      const answer = {
        label: button.getAttribute("aria-label"),
        figure: money(button.textContent),
        intro: panel.querySelector(".lines-panel-intro")?.textContent ?? "",
        lines: cells(".lines-panel tbody td.num"),
        parts: cells("tfoot tr:not(.total) td.num"),
        total: cells("tfoot tr.total td.num")[0],
        rows: panel.querySelectorAll(".lines-panel tbody tr").length,
      };
      button.click();
      return { ...answer, closed: root.querySelector("#figure-lines") === null };
    });
  });
}

const sum = (amounts) => amounts.reduce((total, amount) => total + amount, 0);

for (const product of Object.keys(EXAMPLES)) {
  test(`${product}: every profit and loss figure opens lines that add up to it, or says where it comes from`, async ({ page }) => {
    await openExample(page, product);
    await openView(page, "profit-loss");
    const answers = await pressEveryFigure(page);
    expect(answers.length).toBeGreaterThan(8);
    let summed = 0;
    for (const { label, figure, intro, lines, parts, total, rows, closed } of answers) {
      expect(closed, label).toBe(true);
      if (total === undefined) {
        expect(intro, label).toMatch(/^(No line in your records makes this figure\. It comes from |This figure is worked out from )/);
        continue;
      }
      summed += 1;
      expect(rows, label).toBeGreaterThan(0);
      // Each printed line is to the penny, so their sum can part from the figure by half a penny a line.
      expect(Math.abs(sum(lines) + sum(parts) - total), label).toBeLessThanOrEqual(0.005 * (lines.length + parts.length) + 0.005);
      expect(Math.abs(total - figure), label).toBeLessThan(1);
    }
    expect(summed).toBeGreaterThan(5);
  });
}

test("a VAT box opens the VAT of each sale in its quarter", async ({ page }) => {
  for (const [product, view, box] of [
    ["se", "vat", "Vat.xlsx!VATQtr1!G9"],
    ["ltd", "vat-returns", "Vatreturns.xlsx!VATQtr1!G9"],
  ]) {
    await openExample(page, product);
    await openView(page, view);
    const button = page.locator(`#view-root [data-r-key*="${box}"] .figure-btn`);
    const figure = Number((await button.textContent()).replace(/,/g, ""));
    await button.click();
    const amounts = await page.locator(`${PANEL} tbody td.num`).allTextContents();
    expect(sum(amounts.map((text) => Number(text.replace(/[£,]/g, "")))), product).toBeCloseTo(figure, 0);
    const dates = await page.locator(`${PANEL} tbody td:first-child`).allTextContents();
    for (const date of dates) expect(date, product).toMatch(/ (Apr|May|Jun) 2025$/);
  }
});

test("a figure no line makes names its source, and leads there", async ({ page }) => {
  await openExample(page, "ltd");
  await openView(page, "profit-loss");
  await figureButton(page, "Depreciation").click();
  await expect(page.locator(PANEL)).toContainText("No line in your records makes this figure. It comes from your fixed assets.");
  await page.locator(PANEL).getByRole("button", { name: "Open Fixed assets" }).click();
  await expect(page.locator('.tab-btn[data-view="fixed-assets"]')).toHaveAttribute("aria-current", "page");
  await expect(page.locator("#view-root h2").first()).toBeFocused();

  await openView(page, "profit-loss");
  await figureButton(page, "Materials / Stock (code s)").click();
  await expect(page.locator(PANEL)).toContainText("with the stock you counted");
  await page.locator(PANEL).getByRole("button", { name: "Open Stock" }).click();
  await expect(page.locator('.tab-btn[data-view="stock"]')).toHaveAttribute("aria-current", "page");
});

for (const product of Object.keys(TAX_VIEWS)) {
  test(`${product}: a tax charge lists its lines without calling them its sum`, async ({ page }) => {
    await openExample(page, product);
    await openView(page, TAX_VIEWS[product]);
    const answers = await pressEveryFigure(page);
    const worked = answers.filter(({ intro }) => intro.startsWith("This figure is worked out from"));
    expect(worked.length).toBeGreaterThan(0);
    for (const { label, lines, total, rows } of worked) {
      expect(rows, label).toBeGreaterThan(0);
      expect(lines, label).toEqual([]);
      expect(total, label).toBeUndefined();
    }
  });
}

test("a taxi's figure names its vehicles as the view does", async ({ page }) => {
  await openExample(page, "taxi");
  await openView(page, "profit-loss");
  await figureButton(page, "Capital allowances").first().click();
  await expect(page.locator(PANEL)).toContainText("It comes from your vehicles.");
  await expect(page.locator(PANEL).getByRole("button", { name: "Open Vehicles" })).toBeVisible();
});

test("a line in the panel opens its month and puts the focus in its row", async ({ page }) => {
  for (const product of Object.keys(EXAMPLES)) {
    await openExample(page, product);
    await openView(page, "profit-loss");
    await page.locator("#view-root .figure-btn").nth(1).click();
    const link = page.locator(`${PANEL} [data-go-to-line]`).last();
    const entry = await link.getAttribute("data-go-to-line");
    await link.click();
    await expect(page.locator('.tab-btn[data-view="year"]')).toHaveAttribute("aria-current", "page");
    const focused = await page.evaluate(() => {
      const row = document.activeElement.closest("[data-entry]");
      return row ? row.getAttribute("data-entry") : [...document.activeElement.attributes].map((one) => one.value).join(" ");
    });
    expect(focused, product).toContain(entry);
  }
});

// Opens the lines of the turnover, and presses the last of them.
async function pressLastLineOfTurnover(page) {
  await openView(page, "profit-loss");
  await page.locator("#view-root .figure-btn").first().click();
  const link = page.locator(`${PANEL} [data-go-to-line]`).last();
  const entry = await link.getAttribute("data-go-to-line");
  await link.click();
  return entry;
}

test("a line in the panel opens its own row in a sorted grid, and closes a search", async ({ page }) => {
  await openExample(page, "bst");
  await openView(page, "year");
  const toggle = page.locator("#entries-toggle");
  if ((await toggle.innerText()).includes("Show entries")) await toggle.click();
  const amount = page.locator('[data-sort-journal="sales"][data-sort-lines="amount"]');
  await amount.click();
  await amount.click();
  await page.getByLabel("Find a line").fill("Acme");
  await expect(page.locator("[data-found-line]").first()).toBeVisible();

  const entry = await pressLastLineOfTurnover(page);
  await expect(page.locator(":focus")).toHaveAttribute("data-amount-entry", entry);
  await expect(page.locator(`tr[data-entry="${entry}"]`)).toBeInViewport();
  await expect(page.getByLabel("Find a line")).toHaveValue("");
  await expect(page.locator("[data-found-line]")).toHaveCount(0);
  const amounts = await page
    .locator('.entries-table[data-journal="sales"] tbody [data-amount-entry]')
    .evaluateAll((boxes) => boxes.map((box) => Number(box.value.replace(/[£,]/g, ""))));
  expect(amounts).toEqual([...amounts].sort((a, b) => b - a));
});

test("on a phone, a line in the panel and a line in a check each open in the line's sheet", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openExample(page, "bst");
  const entry = await pressLastLineOfTurnover(page);
  const sheet = page.getByRole("dialog", { name: "Sales line" });
  await expect(sheet).toBeFocused();
  await expect(sheet.locator(`[data-amount-entry="${entry}"]`)).toBeVisible();
  await sheet.getByRole("button", { name: "Done" }).click();
  await expect(page.locator(`[data-open-line="${entry}"]`)).toBeFocused();

  await page.evaluate((number) => window.DiyaGlPage.helpers.goToLine(number, "date"), entry);
  await expect(sheet.locator(`[data-date-entry="${entry}"]`)).toBeFocused();
});

test("the keyboard opens the panel, reads it and closes it back to the figure", async ({ page }) => {
  await openExample(page, "se");
  await openView(page, "profit-loss");
  const button = figureButton(page, "Repairs & maintenance");
  await button.focus();
  await page.keyboard.press("Enter");
  await expect(button).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator(`${PANEL} h3`)).toBeFocused();
  await expect(page.locator(`${PANEL} h3`)).toHaveText("Lines for Repairs & maintenance");
  await page.keyboard.press("Escape");
  await expect(page.locator(PANEL)).toHaveCount(0);
  await expect(button).toBeFocused();
  await expect(button).toHaveAttribute("aria-expanded", "false");
});

test("each item of the Summary's legends opens the lines of its slice", async ({ page }) => {
  await openExample(page, "ltd");
  await openView(page, "summary");
  const items = page.locator(".headline-legend-item");
  expect(await items.count()).toBeGreaterThan(5);
  for (let index = 0; index < (await items.count()); index++) {
    await items.nth(index).click();
    await expect(items.nth(index)).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator(PANEL)).toHaveCount(1);
  }
  await items.filter({ hasText: "Administrative expenses" }).click();
  await expect(page.locator(`${PANEL} tfoot tr.total td`)).toHaveText("£151,847.94");
});

for (const colorScheme of ["light", "dark"]) {
  test(`an open panel passes axe and adds no sideways scroll at 1440, 390 and 320 wide, ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    for (const width of [1440, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      for (const [product, view, label] of [
        ["ltd", "profit-loss", "Operating Profit"],
        ["se", "vat", "Total VAT due"],
        ["bst", "income-tax", "Total Income Tax"],
        ["taxi", "profit-loss", "Vehicle costs"],
        ["ltd", "summary", null],
      ]) {
        await openExample(page, product);
        await openView(page, view);
        const spillOf = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        const cardSpill = () =>
          page
            .locator("#view-root .panel-card, #view-root .form-render, #view-root .headlines-strip")
            .evaluateAll((cards) => Math.max(...cards.map((card) => card.scrollWidth - card.clientWidth)));
        const before = [await spillOf(), await cardSpill()];
        expect(before[0], `${product} ${view} at ${width}, closed`).toBeLessThanOrEqual(0);
        if (label) await figureButton(page, label).first().click();
        else await page.locator(".headline-legend-item").nth(1).click();
        await waitForRenderSettled(page);
        await waitForSettledToast(page);
        const name = `${product} ${view} at ${width}`;
        expect([await spillOf(), await cardSpill()], name).toEqual(before);
        // At the top of the page no row stands half under the sticky tabs, which axe reads as a small target.
        await page.evaluate(() => window.scrollTo(0, 0));
        const { violations } = await new AxeBuilder({ page })
          .include("#view-root")
          .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
          .analyze();
        expect(
          violations.map((one) => `${one.id}: ${one.nodes[0].html}`),
          name,
        ).toEqual([]);
      }
    }
  });
}
