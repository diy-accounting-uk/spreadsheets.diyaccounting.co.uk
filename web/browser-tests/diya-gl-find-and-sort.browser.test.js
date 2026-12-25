// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-find-and-sort.browser.test.js
//
// The search over the year's lines, which opens a line in its month, and the entries grid's
// headings, which sort a month's lines by date, name or amount.

import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import path from "path";
import { startStaticServer } from "./serve.js";
import { waitForSettledToast } from "./settled-toast.js";

let baseUrl;
let closeServer;

test.beforeAll(async () => {
  const root = process.cwd();
  const server = await startStaticServer(
    path.join(root, "web/diya-gl.co.uk/public"),
    path.join(root, "infra/main/resources/diya-gl-security-headers.json"),
  );
  baseUrl = server.baseUrl;
  closeServer = server.close;
});

test.afterAll(async () => {
  await closeServer();
});

const lineCount = (page) => page.evaluate(() => window.DiyaGlPage.currentBook().lines.length);

async function openEntries(page, product, example, journal, { width = 1440, height = 900 } = {}) {
  await page.setViewportSize({ width, height });
  await page.goto(`${baseUrl}/${product}.html?example=${example}`, { waitUntil: "domcontentloaded" });
  await expect(page.locator("#line-search")).toBeVisible({ timeout: 30_000 });
  const toggle = page.locator("#entries-toggle");
  if (!(await toggle.count())) await page.locator("[data-month-card] > .month-card-head").first().click();
  if ((await toggle.innerText()).includes("Show entries")) await toggle.click();
  const switchTo = page.locator(`[data-journal-switch="${journal}"]`);
  if (await switchTo.count()) await switchTo.click();
}

async function expectAxeClean(page, where) {
  await waitForSettledToast(page);
  await page.evaluate(() => {
    window.scrollTo(0, 0);
    return Promise.all(document.getAnimations().map((animation) => animation.finished.catch(() => {})));
  });
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(
    violations.map((violation) => `${violation.id} ${violation.nodes[0].target}`),
    where,
  ).toEqual([]);
}

const found = (page) => page.locator("[data-found-line]");
const boxes = (page, journal, box) =>
  page.locator(`.entries-table[data-journal="${journal}"] [data-${box}-entry]`).evaluateAll((all) => all.map((one) => one.value));
const pounds = (values) => values.map((value) => Number(value.replace(/[£,]/g, "")));

test("the headings sort the lines from the keyboard, and say the order", async ({ page }) => {
  await openEntries(page, "bst", "bst-scenario-basic", "purchases");
  const table = page.locator('.entries-table[data-journal="purchases"]');
  const head = (name) => table.getByRole("columnheader", { name, exact: true });
  await expect(head("Date")).toHaveAttribute("aria-sort", "ascending");
  await expect(head("Account").getByRole("button")).toHaveCount(0);
  const byDate = await boxes(page, "purchases", "name");

  for (const [heading, box, key, valuesOf] of [
    ["Amount", "amount", "Enter", pounds],
    ["Detail", "name", "Space", (values) => values],
  ]) {
    const order = (values) =>
      [...values].sort((a, b) => (typeof a === "number" ? a - b : a.toLowerCase().localeCompare(b.toLowerCase(), "en-GB")));
    const sorted = order(valuesOf(await boxes(page, "purchases", box)));
    await head(heading).getByRole("button").focus();
    await page.keyboard.press(key);
    await expect(head(heading)).toHaveAttribute("aria-sort", "ascending");
    await expect(table.locator("[aria-sort]")).toHaveCount(1);
    await expect(head(heading).getByRole("button")).toBeFocused();
    expect(valuesOf(await boxes(page, "purchases", box))).toEqual(sorted);
    await page.keyboard.press(key);
    await expect(head(heading)).toHaveAttribute("aria-sort", "descending");
    expect(valuesOf(await boxes(page, "purchases", box))).toEqual([...sorted].reverse());
  }
  await head("Date").getByRole("button").press("Enter");
  expect(await boxes(page, "purchases", "name")).toEqual(byDate);
  await expect(page.locator('.entries-table[data-journal="sales"] th[aria-sort]')).toHaveText("Date");
});

test("a sorted month keeps its order when a line is changed", async ({ page }) => {
  await openEntries(page, "bst", "bst-scenario-basic", "sales");
  await page.locator('[data-sort-journal="sales"][data-sort-lines="amount"]').click();
  const first = page.locator('.entries-table[data-journal="sales"] [data-amount-entry]').first();
  const entryNumber = await first.getAttribute("data-amount-entry");
  await first.fill("999999");
  await first.press("Enter");
  await expect(page.locator('.entries-table[data-journal="sales"] [data-amount-entry]').last()).toHaveAttribute(
    "data-amount-entry",
    entryNumber,
  );
  await expect(page.locator(`[data-amount-entry="${entryNumber}"]`)).toBeFocused();
});

test("a search finds a line of a closed month by name, reference, account and amount, and a press opens it there", async ({ page }) => {
  await openEntries(page, "bst", "bst-scenario-basic", "sales");
  const line = await page.evaluate(() => {
    const { lines } = window.DiyaGlPage.currentBook();
    return lines.find((one) => one.sourceJournalID === "sales" && one.postingDate.startsWith("2025-08") && one.documentReference);
  });
  const row = found(page).and(page.locator(`[data-found-line="${line.entryNumber}"]`));
  await expect(page.locator('.year-row[data-month="2025-08"]')).toHaveAttribute("aria-expanded", "false");
  const search = page.getByLabel("Find a line");
  for (const typed of [
    line.documentReference.toLowerCase(),
    `${line.detailComment} ${line.accountMainID}`,
    `£${line.amount.toLocaleString("en-GB")}`,
    line.amount.toFixed(2),
  ]) {
    await search.fill(typed);
    await expect(row, typed).toHaveCount(1);
    await expect(search).toBeFocused();
  }
  await expect(page.locator("#line-found-said")).toHaveText(/^\d+ lines? found\./);
  await row.click();
  await expect(page.locator('.year-row[data-month="2025-08"]')).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator(`[data-name-entry="${line.entryNumber}"]`)).toBeFocused();
  await expect(found(page)).toHaveCount(0);
  await expect(search).toHaveValue("");
});

test("a search by an account's old number finds the lines its name finds", async ({ page }) => {
  await openEntries(page, "se", "se-scenario-advanced", "purchases");
  const search = page.getByLabel("Find a line");
  await search.fill("Advertising and promotion");
  await expect(page.locator("#line-found-said")).toHaveText(/^\d+ lines? found\./);
  const byName = await found(page).evaluateAll((all) => all.map((one) => one.dataset.foundLine));
  expect(byName.length).toBeGreaterThan(0);
  await search.fill("5500");
  await expect.poll(() => found(page).evaluateAll((all) => all.map((one) => one.dataset.foundLine))).toEqual(byName);
});

test("leaving the view straight after typing a search raises no error", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await openEntries(page, "bst", "bst-scenario-basic", "sales");
  await page.getByLabel("Find a line").fill("INV-1");
  await expect(found(page).first()).toBeVisible();
  await page.evaluate(() => window.DiyaGlPage.helpers.goToView("profit-loss"));
  await expect(page.locator("#line-search")).toHaveCount(0);
  // The count is spoken half a second after the last key.
  await page.waitForTimeout(800);
  expect(errors).toEqual([]);
});

test("a search with no match says so, and a long answer shows the first fifty", async ({ page }) => {
  await openEntries(page, "ltd", "ltd-scenario-full", "sales");
  await page.getByLabel("Find a line").fill("no such customer");
  await expect(page.locator(".line-found-count")).toHaveText("No line of the year matches.");
  await page.getByLabel("Find a line").fill("a");
  await expect(found(page)).toHaveCount(50);
  await expect(page.locator(".line-found-count")).toContainText("The first 50 are here; type more to narrow them.");
});

test("a bank line, a payslip and a taxi fare each open where they are kept", async ({ page }) => {
  await openEntries(page, "ltd", "ltd-scenario-full", "sales");
  await page.getByLabel("Find a line").fill("BNK-RP-001");
  await found(page).first().click();
  await expect(page.locator('[data-journal-switch="bank"]')).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(":focus")).toHaveAttribute("data-name-entry", /./);

  await page.getByLabel("Find a line").fill("Bob Williams PAY-EMP002-2025-07");
  await found(page).first().click();
  await expect(page.locator('[data-journal-switch="payroll"]')).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("tr.entry-row:focus-within")).toContainText("Bob Williams");

  await openEntries(page, "taxi", "taxi-scenario-basic", "purchases");
  const fare = await page.evaluate(
    () =>
      window.DiyaGlPage.currentBook().lines.find((one) => one.sourceJournalID === "sales" && one.postingDate > "2025-05-10").entryNumber,
  );
  const detail = await page.evaluate((number) => {
    const line = window.DiyaGlPage.currentBook().lines.find((one) => one.entryNumber === number);
    return `${line.detailComment} ${line.amount}`;
  }, fare);
  await page.getByLabel("Find a line").fill(detail);
  await page.locator(`[data-found-line="${fare}"]`).click();
  await expect(page.locator(":focus")).toHaveAttribute("data-amount-entry", fare);
});

test("on a phone, a found line opens in its sheet", async ({ page }) => {
  await openEntries(page, "bst", "bst-scenario-basic", "sales", { width: 390, height: 844 });
  await page.getByLabel("Find a line").fill("INV-1");
  const press = found(page).last();
  const entryNumber = await press.getAttribute("data-found-line");
  await press.click();
  await expect(page.getByRole("dialog", { name: "Sales line" })).toBeFocused();
  await expect(page.locator(`.line-sheet [data-name-entry="${entryNumber}"]`)).toBeVisible();
});

for (const colorScheme of ["light", "dark"]) {
  test(`the search and the sorted grid pass axe at 1440, 390 and 320 wide in the ${colorScheme} scheme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    for (const width of [1440, 390, 320]) {
      await openEntries(page, "bst", "bst-scenario-basic", "sales", { width });
      const decline = page.getByRole("button", { name: "Decline" });
      if (await decline.count()) await decline.click();
      if (width === 1440) await page.locator('[data-sort-journal="sales"][data-sort-lines="amount"]').click();
      await page.getByLabel("Find a line").fill("a");
      await expect(found(page).first()).toBeVisible();
      await expectAxeClean(page, `${width}`);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
  });
}
