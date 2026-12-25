// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-display.browser.test.js
//
// What a reader sees on the DIYA-GL views at 1440, 390 and 320 wide: the
// Admin rates by name with their cell beside them, wide tables that say
// they scroll, the entries grid's dates and amounts in one printed form,
// a dash in each Accounts box the template carries no figure for, the
// Loaded message clear of the CT600 heading, a table heading over its own
// column, and a box for a value the book lacks left empty. Each case that opens a view
// also runs axe over it.

import { test, expect } from "@playwright/test";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { startStaticServer } from "./serve.js";
import { waitForSettledToast, unfixConsentBanner } from "./settled-toast.js";
import { waitForRenderSettled } from "./render-settled.js";

const PUBLIC_DIR = path.join(process.cwd(), "web/diya-gl.co.uk/public");
const WIDTHS = [1440, 390, 320];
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

function viewport(width) {
  return { width, height: width > 400 ? 900 : 760 };
}

async function openView(page, product, view, width) {
  await page.setViewportSize(viewport(width));
  await page.goto(`${baseUrl}/${product}.html?example=${EXAMPLES[product]}&view=${view}`, { waitUntil: "domcontentloaded" });
  await expect(page.locator("#view-root h2").first()).toBeAttached({ timeout: 60_000 });
  await expect(page.locator("#view-root .view-loading")).toHaveCount(0, { timeout: 30_000 });
}

async function expectAxeClean(page, label) {
  await waitForSettledToast(page);
  await unfixConsentBanner(page);
  const results = await new AxeBuilder({ page }).include("#view-root").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(
    results.violations.map((violation) => `${violation.id}: ${violation.nodes.length}`),
    `axe violations on ${label}`,
  ).toEqual([]);
}

async function expectNoSidewaysScroll(page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

for (const width of WIDTHS) {
  test(`at ${width}, the Company Admin view names each rate and prints its cell beside it`, async ({ page }) => {
    await openView(page, "ltd", "admin", width);
    const labels = page.locator("#view-root table.kv-table td:first-child");
    await expect(labels.filter({ hasText: "Corporation Tax small profits rate, financial year 2025" })).toHaveCount(1);
    await expect(labels.filter({ hasText: "Plant & Machinery" }).locator(".cell-ref")).toHaveText("Admin!G16");
    await expect(labels.filter({ hasText: "Standard VAT rate" }).locator(".cell-ref")).toHaveText("Admin!M19");
    const bareReferences = await labels.evaluateAll((cells) =>
      cells.map((cell) => cell.firstChild && cell.firstChild.textContent.trim()).filter((text) => /^Admin!/.test(text)),
    );
    expect(bareReferences).toEqual([]);
    const refSize = await labels
      .first()
      .locator(".cell-ref")
      .evaluate((ref) => parseFloat(getComputedStyle(ref).fontSize));
    const labelSize = await labels.first().evaluate((cell) => parseFloat(getComputedStyle(cell).fontSize));
    expect(refSize).toBeLessThan(labelSize);
    await expect(page.locator("#view-root table.register-table tbody td").first()).toHaveText(/^\d{4}$/);
    await expectNoSidewaysScroll(page);
    await expectAxeClean(page, `ltd admin at ${width}`);
  });
}

for (const product of ["bst", "se", "taxi"]) {
  test(`the ${product} Admin view prints each rate's cell beside its name`, async ({ page }) => {
    await openView(page, product, "admin", 390);
    const labels = page.locator("#view-root table.kv-table td:first-child");
    await expect(labels.first()).toBeVisible();
    const count = await labels.count();
    expect(count).toBeGreaterThan(5);
    await expect(labels.locator(".cell-ref")).toHaveCount(count);
    await expect(labels.locator(".cell-ref").first()).toHaveText(/^Admin!\$?[A-Z]+\d+$/);
    await expectAxeClean(page, `${product} admin`);
  });
}

const WIDE_TABLE_VIEWS = ["bank", "fixed-assets", "payroll", "company", "trial-balance"];

async function scrollingBoxes(page) {
  return page
    .locator("#view-root [data-scroll-edge]")
    .evaluateAll((boxes) => boxes.filter((box) => box.scrollWidth > box.clientWidth + 1).map((box) => box.getAttribute("aria-label")));
}

for (const width of [390, 320]) {
  for (const view of WIDE_TABLE_VIEWS) {
    test(`at ${width}, each wide table on the Company ${view} view shades its right edge and scrolls by keyboard`, async ({ page }) => {
      await openView(page, "ltd", view, width);
      await waitForRenderSettled(page);
      if (width === 320 && view !== "trial-balance")
        await expect.poll(async () => (await scrollingBoxes(page)).length, { timeout: 15_000 }).toBeGreaterThan(0);
      const boxes = page.locator("#view-root [data-scroll-edge]");
      const count = await boxes.count();
      for (let index = 0; index < count; index++) {
        const box = boxes.nth(index);
        if (!(await box.evaluate((element) => element.scrollWidth > element.clientWidth + 1))) {
          await expect(box).not.toHaveClass(/more-right/);
          continue;
        }
        await expect(box).toHaveAttribute("role", "region");
        await expect(box).toHaveAttribute("aria-label", /\S/);
        await expect(box).toHaveClass(/more-right/);
        expect(await box.evaluate((element) => getComputedStyle(element).boxShadow)).toContain("inset");
        await box.focus();
        await expect(box).toBeFocused();
        await page.keyboard.press("ArrowRight");
        await expect.poll(() => box.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
        await box.evaluate((element) => {
          element.scrollLeft = element.scrollWidth;
        });
        await expect(box).not.toHaveClass(/more-right/);
      }
      await expectNoSidewaysScroll(page);
      await expectAxeClean(page, `ltd ${view} at ${width}`);
    });
  }
}

test("the first wide table says Scroll for more until the reader scrolls one", async ({ page }) => {
  await openView(page, "ltd", "fixed-assets", 390);
  const hint = page.locator("#view-root .scroll-hint");
  await expect(hint).toHaveCount(1);
  await expect(hint).toHaveText("Scroll for more →");
  await expect(hint).toBeVisible();
  const box = page.locator("#view-root [data-scroll-edge]").first();
  await box.evaluate((element) => {
    element.scrollLeft = 60;
  });
  await expect(hint).toHaveCount(0);
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.locator("#view-root h2").first()).toBeAttached({ timeout: 60_000 });
  await expect(page.locator("#view-root [data-scroll-edge]").first()).toBeAttached();
  await expect(page.locator("#view-root .scroll-hint")).toHaveCount(0);
});

test("at 1440, a Company table that fits shows no shade and no hint", async ({ page }) => {
  await openView(page, "ltd", "fixed-assets", 1440);
  await expect(page.locator("#view-root h3").first()).toBeVisible();
  await expect(page.locator("#view-root .more-right")).toHaveCount(0);
  await expect(page.locator("#view-root .scroll-hint")).toHaveCount(0);
});

const PRINTED_DATE = /^\d{1,2} (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{4}$/;
const PRINTED_AMOUNT = /^-?£\d{1,3}(,\d{3})*\.\d{2}$/;

async function entryBoxValues(page, selector) {
  return page.locator(`#view-root ${selector}`).evaluateAll((inputs) => inputs.map((input) => input.value));
}

for (const width of WIDTHS) {
  test(`at ${width}, the entries grid prints every date as 5 Apr 2026 and every amount as £1,200.00`, async ({ page }) => {
    await openView(page, "bst", "year", width);
    if (width < 900) {
      await expect(page.locator("#view-root .line-press").first()).toBeVisible({ timeout: 30_000 });
      const lines = await page
        .locator("#view-root .line-press")
        .evaluateAll((presses) => presses.map((press) => [...press.children].map((part) => part.textContent)));
      expect(lines.length).toBeGreaterThan(0);
      expect(lines.filter(([date]) => !/^\d{1,2} [A-Z][a-z]{2}$/.test(date))).toEqual([]);
      expect(lines.filter(([, , amount]) => !/^-?£[\d,]+\.\d\d$/.test(amount))).toEqual([]);
      await page.locator('[data-open-line="TXN-0049"]').click();
    }
    await expect(page.locator("#view-root table.entries-table").first()).toBeVisible({ timeout: 30_000 });
    const dates = await entryBoxValues(page, "[data-date-entry]");
    const amounts = await entryBoxValues(page, "[data-amount-entry]");
    // A phone shows the boxes of one line at a time.
    expect(dates.length).toBeGreaterThan(width < 900 ? 0 : 10);
    expect(dates.filter((value) => !PRINTED_DATE.test(value))).toEqual([]);
    expect(amounts.filter((value) => !PRINTED_AMOUNT.test(value))).toEqual([]);
    await expect(page.locator('[data-amount-entry="TXN-0049"]')).toHaveValue("£25,000.00");
    await expect(page.locator('[data-date-entry="TXN-0049"]')).toHaveValue("15 Apr 2025");
    await expectNoSidewaysScroll(page);
    await expectAxeClean(page, `bst year at ${width}`);
  });
}

test("the entry box being edited holds the stored form, and the book keeps it", async ({ page }) => {
  await openView(page, "bst", "year", 1440);
  const amount = page.locator('[data-amount-entry="TXN-0016"]');
  await amount.focus();
  await expect(amount).toHaveValue("1200.00");
  await amount.blur();
  await expect(amount).toHaveValue("£1,200.00");

  await amount.fill("1,300");
  await amount.press("Enter");
  await expect(page.locator("#toast")).toContainText("Changed INV-1301 to £1,300.00");
  await expect(page.locator('[data-amount-entry="TXN-0016"]')).toHaveValue(/^(1300\.00|£1,300\.00)$/);
  await page.locator("#view-root h2").first().click();
  await expect(page.locator('[data-amount-entry="TXN-0016"]')).toHaveValue("£1,300.00");

  const date = page.locator('[data-date-entry="TXN-0016"]');
  await date.focus();
  await expect(date).toHaveValue("01/04/2025");
  await date.fill("2 Apr 2025");
  await date.press("Enter");
  await expect(page.locator("#toast")).toContainText("Changed INV-1301's date to 2 Apr 2025");
  await page.locator("#view-root h2").first().click();
  await expect(page.locator('[data-date-entry="TXN-0016"]')).toHaveValue("2 Apr 2025");

  const stored = await page.evaluate(() => window.DIYA_GL_SNAPSHOT.lines.filter((line) => line.entryNumber === "TXN-0016"));
  expect(stored.map((line) => [line.postingDate, line.amount])).toEqual([["2025-04-02", 1300]]);
});

for (const width of WIDTHS) {
  test(`at ${width}, the Accounts view prints a dash where the template carries no figure`, async ({ page }) => {
    await openView(page, "ltd", "accounts", width);
    const rows = page.locator("#view-root .form-row").filter({ has: page.locator(".box-chip") });
    await expect(rows.first()).toBeVisible();
    const emptyRow = rows.filter({ hasText: "Called up share capital not paid" });
    const filledRow = rows.filter({ hasText: "Fixed assets" }).first();
    const emptyBox = emptyRow.locator(".form-amount-box");
    await expect(emptyBox.locator('[aria-hidden="true"]')).toHaveText("–");
    await expect(emptyBox.locator(".sr-only")).toHaveText("No figure");
    const emptyHeight = (await emptyBox.boundingBox()).height;
    const filledHeight = (await filledRow.locator(".form-amount-box").boundingBox()).height;
    expect(emptyHeight).toBeGreaterThanOrEqual(filledHeight - 1);
    const blankBoxes = await page
      .locator("#view-root .form-amount-box")
      .evaluateAll((boxes) => boxes.filter((box) => box.textContent.trim() === "").length);
    expect(blankBoxes).toBe(0);
    await expectNoSidewaysScroll(page);
    await expectAxeClean(page, `ltd accounts at ${width}`);
  });
}

for (const width of WIDTHS) {
  test(`at ${width}, the Loaded message on the CT600 view leaves its heading in sight`, async ({ page }) => {
    await page.setViewportSize(viewport(width));
    await page.goto(`${baseUrl}/ltd.html?example=${EXAMPLES.ltd}&view=ct600`, { waitUntil: "domcontentloaded" });
    const toast = page.locator("#toast");
    await expect(toast).toContainText("Loaded", { timeout: 60_000 });
    await expect(toast).toHaveClass(/is-visible/);
    const heading = page.locator("#view-root h2").first();
    await expect(heading).toHaveText("CT600");
    const toastBox = await toast.boundingBox();
    const headingBox = await heading.evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      const rect = range.getBoundingClientRect();
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
    });
    const overlaps =
      toastBox.x < headingBox.x + headingBox.width &&
      headingBox.x < toastBox.x + toastBox.width &&
      toastBox.y < headingBox.y + headingBox.height &&
      headingBox.y < toastBox.y + toastBox.height;
    expect(overlaps).toBe(false);
    const viewportHeight = viewport(width).height;
    if (width < 480) expect(toastBox.y + toastBox.height).toBeGreaterThan(viewportHeight - 80);
    else expect(toastBox.y).toBeLessThan(200);
    expect(toastBox.x).toBeGreaterThanOrEqual(0);
    expect(toastBox.x + toastBox.width).toBeLessThanOrEqual(width);
  });
}

for (const width of [390, 320]) {
  test(`at ${width}, the Taxi Vehicles table scrolls inside its own box, shaded and reachable by keyboard`, async ({ page }) => {
    await openView(page, "taxi", "fixed-assets", width);
    await waitForRenderSettled(page);
    const box = page.locator("#view-root .vehicles-scroll");
    await expect(box).toHaveCount(1);
    await expect(box.locator("table.vehicle-register")).toBeVisible();
    await expect(box).toHaveAttribute("role", "region");
    await expect(box).toHaveAttribute("aria-label", "Vehicle register");
    await expect.poll(() => box.evaluate((element) => element.scrollWidth > element.clientWidth + 1)).toBe(true);
    await expect(box).toHaveClass(/more-right/);
    expect(await box.evaluate((element) => getComputedStyle(element).boxShadow)).toContain("inset");
    await box.focus();
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => box.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
    await expectNoSidewaysScroll(page);
    await expectAxeClean(page, `taxi vehicles at ${width}`);
  });
}

for (const product of Object.keys(EXAMPLES)) {
  test(`the ${product} Business details view prints no undefined or null in a box`, async ({ page }) => {
    await openView(page, product, "business-details", 1440);
    await expect(page.locator("#view-root h2").first()).toHaveText(/^(Business|Book) details$/);
    await waitForRenderSettled(page);
    const boxes = await page.locator("#view-root input").evaluateAll((inputs) => inputs.map((input) => [input.id, input.value]));
    expect(boxes.length).toBeGreaterThan(3);
    expect(boxes.filter(([, value]) => /^(undefined|null|NaN)$/.test(value))).toEqual([]);
  });
}

test("the Basic Sole Trader Business details view shows the UTR the book holds", async ({ page }) => {
  await openView(page, "bst", "business-details", 390);
  await expect(page.locator("#view-root h2").first()).toHaveText("Business details");
  await expect(page.locator("#book-field-taxRegistrationNumber")).toHaveValue("1234567890");
});

const HEADING_ALIGNMENT_VIEWS = [
  ["ltd", "fixed-assets"],
  ["ltd", "ledgers"],
  ["ltd", "admin"],
  ["ltd", "payroll"],
  ["ltd", "company"],
  ["se", "payroll"],
  ["se", "ledgers"],
  ["se", "fixed-assets"],
  ["se", "vat"],
  ["taxi", "fixed-assets"],
  ["bst", "fixed-assets"],
];

for (const [product, view] of HEADING_ALIGNMENT_VIEWS) {
  test(`on the ${product} ${view} view each table heading sits over its column's values`, async ({ page }) => {
    await openView(page, product, view, 1440);
    await waitForRenderSettled(page);
    const mismatches = await page.evaluate(() => {
      const side = (value) => (value === "start" ? "left" : value === "end" ? "right" : value);
      const found = [];
      document.querySelectorAll("#view-root table.register-table").forEach((table) => {
        const heads = table.querySelectorAll("thead tr:last-child th");
        const rows = [...table.querySelectorAll("tbody tr")].filter((row) => row.children.length === heads.length);
        heads.forEach((head, index) => {
          const cell = rows.map((row) => row.children[index]).find((candidate) => /[^\s—]/.test(candidate.textContent));
          if (!cell) return;
          if (side(getComputedStyle(head).textAlign) !== side(getComputedStyle(cell).textAlign)) found.push(head.textContent.trim());
        });
      });
      return found;
    });
    expect(mismatches).toEqual([]);
  });
}

for (const example of ["ltd-scenario-full", "ltd-brickwork-pro-vat", "ltd-brickwork-pro-payroll", "cheese-shop-l7"]) {
  test(`the Company Trial balance of ${example} names every account it shows`, async ({ page }) => {
    await page.setViewportSize(viewport(1440));
    await page.goto(`${baseUrl}/ltd.html?example=${example}&view=trial-balance`, { waitUntil: "domcontentloaded" });
    await expect(page.locator("#trial-balance-table")).toBeVisible({ timeout: 60_000 });
    const rows = page.locator("#trial-balance-table tbody tr.trial-balance-account");
    await expect.poll(() => rows.count(), { timeout: 15_000 }).toBeGreaterThan(0);
    const unnamed = await rows.evaluateAll((all) =>
      all
        .filter((row) => !row.querySelector(".trial-balance-name")?.textContent.trim())
        .map((row) => row.querySelector(".trial-balance-code")?.textContent.trim()),
    );
    expect(unnamed).toEqual([]);
  });
}
