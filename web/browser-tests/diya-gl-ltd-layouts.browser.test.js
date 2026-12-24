// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-ltd-layouts.browser.test.js
//
// The page's two layouts -- wide and phone portrait -- at five viewports down
// to 320 wide, each clean under axe with the CT600 view open and the
// Bank view open on ltd-scenario-full, a keyboard-only traversal through a
// payroll figure edit and a Bank view settlement helper to the Book tab,
// and the CT600 form's two financial-year groups stacking at mobile
// portrait. Follows diya-gl-layouts.browser.test.js's shape (BST's own E6).

import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { startStaticServer } from "./serve.js";
import { waitForSettledToast } from "./settled-toast.js";
import { openView, groupOf, pickByKeyboard, lineName } from "./diya-gl-views.js";

const publicDir = path.join(process.cwd(), "web/diya-gl.co.uk/public");
const screenshotsDir = path.join(process.cwd(), "reports/screenshots");
fs.mkdirSync(screenshotsDir, { recursive: true });

// @axe-core/playwright is a devDependency the batch has not installed yet
// (no network installs from a worktree sub-agent). Every axe test below
// skips by name when it is missing, rather than silently passing.
let AxeBuilder = null;
try {
  ({ default: AxeBuilder } = await import("@axe-core/playwright"));
} catch {
  AxeBuilder = null;
}
const AXE_INSTALL_HINT = "npm install --save-dev @axe-core/playwright@4.13.0";

const VIEWPORTS = {
  "desktop-landscape": { width: 1440, height: 900 },
  "desktop-portrait": { width: 1024, height: 1366 },
  "mobile-landscape": { width: 844, height: 390 },
  "mobile-portrait": { width: 390, height: 844 },
  "phone-320": { width: 320, height: 568 },
};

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

function ltdUrl() {
  return `${baseUrl}/ltd.html`;
}

// A render animates the month detail in, and a click leaves the pointer
// over whatever it pressed, so the page settles and the pointer parks in
// the corner before anything is measured or audited.
async function settle(page) {
  await page.evaluate(() => Promise.all(document.getAnimations().map((animation) => animation.finished.catch(() => {}))));
  await page.mouse.move(0, 0);
}

async function openLoadedBook(page, viewport, viewId) {
  await page.setViewportSize(viewport);
  await page.goto(ltdUrl(), { waitUntil: "domcontentloaded" });
  await page.locator('[data-example="ltd-scenario-full"]').click();
  await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });
  if (viewId) {
    await openView(page, viewId);
    await expect(page.locator(`.tab-btn[data-view="${viewId}"]`)).toHaveAttribute("aria-current", "page");
  }
  await settle(page);
}

// ── axe, one loaded book per viewport, with the CT600 view and the Bank view each open ──

const AXE_VIEWS = ["ct600", "bank"];

test.describe("DIYA-GL Ltd books page — accessibility per viewport (LT-T14)", () => {
  for (const [name, viewport] of Object.entries(VIEWPORTS)) {
    for (const viewId of AXE_VIEWS) {
      test(`${name}: zero serious or critical axe violations (${viewId} view)`, async ({ page }, testInfo) => {
        test.skip(!AxeBuilder, `@axe-core/playwright is not installed. Install it with: ${AXE_INSTALL_HINT}`);

        await openLoadedBook(page, viewport, viewId);
        await waitForSettledToast(page);
        const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();

        const seriousOrCritical = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
        if (seriousOrCritical.length) {
          await testInfo.attach(`axe-violations-${name}-${viewId}.json`, {
            body: JSON.stringify(seriousOrCritical, null, 2),
            contentType: "application/json",
          });
        }
        expect(
          seriousOrCritical.map((v) => v.id),
          `serious/critical axe violations at ${name} (${viewId} view)`,
        ).toEqual([]);
      });
    }
  }
});

// ── the CT600 form's two financial-year groups ──────────────────────────

test.describe("DIYA-GL Ltd books page — CT600 layout (LT-T14)", () => {
  test("the two financial-year rows stack at mobile portrait, box 380's group below box 330's", async ({ page }) => {
    await openLoadedBook(page, VIEWPORTS["mobile-portrait"], "ct600");

    const firstGroup = page
      .locator(".fy-group")
      .filter({ has: page.locator(".fy-caption", { hasText: "First financial year" }) })
      .first();
    const secondGroup = page
      .locator(".fy-group")
      .filter({ has: page.locator(".fy-caption", { hasText: "Second financial year" }) })
      .first();
    await expect(firstGroup).toBeVisible();
    await expect(secondGroup).toBeVisible();

    const firstBox = await firstGroup.boundingBox();
    const secondBox = await secondGroup.boundingBox();
    expect(firstBox, "box 330's financial-year group has a layout box").not.toBeNull();
    expect(secondBox, "box 380's financial-year group has a layout box").not.toBeNull();
    expect(secondBox.y, "box 380's group sits below box 330's, not beside it").toBeGreaterThanOrEqual(firstBox.y + firstBox.height);
  });
});

// ── keyboard-only traversal ────────────────────────────────────────────

// A month or entries toggle replaces the view's own innerHTML (render(),
// shell.js), which drops keyboard focus back to <body> -- the same thing a
// real browser does when the focused element leaves the document. An amount
// commit is the one edit that restores focus itself (restoreEditFocus()), to
// the very input just edited. tabTo() re-walks from wherever focus has
// landed rather than assuming a fixed number of stops survives either case;
// backward walks with Shift+Tab when the next stop sits earlier in the
// document than the current one, as the sheet tabs do once focus has moved
// on into the entries grid.
async function tabTo(page, selector, { maxTabs = 80, backward = false } = {}) {
  for (let i = 0; i < maxTabs; i++) {
    const matched = await page.evaluate((sel) => {
      const el = document.activeElement;
      return !!el && el !== document.body && el.matches(sel);
    }, selector);
    if (matched) return;
    await page.keyboard.press(backward ? "Shift+Tab" : "Tab");
  }
  throw new Error(`keyboard Tab did not reach "${selector}" within ${maxTabs} presses`);
}

async function activeElementHasFocusRing(page) {
  return page.evaluate(() => {
    const el = document.activeElement;
    if (!el || el === document.body) return false;
    const style = getComputedStyle(el);
    return style.outlineStyle !== "none" || style.boxShadow !== "none";
  });
}

async function activeElementAttr(page, attr) {
  return page.evaluate((a) => document.activeElement && document.activeElement.getAttribute(a), attr);
}

test.describe("DIYA-GL Ltd books page — keyboard-only traversal (LT-T14)", () => {
  test("load, edit a payroll figure, switch to the Bank view, apply a helper, and open the Book tab, keyboard only", async ({ page }) => {
    // Real Tab presses, not shortcuts: with fifteen views and the headline
    // strip's pie-chart legend on every one (both add tab stops absent from
    // BST's own four-view page), this run is genuinely several hundred key
    // presses long, and video/trace capture add real per-action overhead.
    test.setTimeout(240_000);
    const focusRingSamples = [];

    await page.setViewportSize(VIEWPORTS["desktop-landscape"]);
    await page.goto(ltdUrl(), { waitUntil: "domcontentloaded" });

    // Stop 1: the example button. Loading a book always lands on the Year
    // view (shell.js's applyLoadedSnapshot sets state.view = "year"), so
    // there is no separate stop needed to reach it.
    await tabTo(page, '[data-example="ltd-scenario-full"]');
    focusRingSamples.push(await activeElementHasFocusRing(page));
    await page.keyboard.press("Enter");
    await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });

    // Stop 2: April's year row -- open by default, so the first Enter
    // closes it and proves the toggle answers the keyboard the same as a
    // click; a second pass reopens it for the steps that follow.
    const aprilRow = page.locator('.year-row[data-month="2025-04"]');
    await expect(aprilRow).toHaveAttribute("aria-expanded", "true");
    await tabTo(page, '.year-row[data-month="2025-04"]');
    focusRingSamples.push(await activeElementHasFocusRing(page));
    await page.keyboard.press("Enter");
    await expect(aprilRow).toHaveAttribute("aria-expanded", "false");

    await tabTo(page, '.year-row[data-month="2025-04"]');
    await page.keyboard.press("Enter");
    await expect(aprilRow).toHaveAttribute("aria-expanded", "true");

    // Stop 3: the entries toggle, to reveal the journal switch and the
    // month's posted lines.
    await tabTo(page, "#entries-toggle");
    focusRingSamples.push(await activeElementHasFocusRing(page));
    await page.keyboard.press("Enter");
    await expect(page.locator(".journal-switch")).toBeVisible();

    // Stop 4: the Payroll journal -- one of Ltd's four (Sales, Purchases,
    // Bank, Payroll share one grid; the switch shows one at a time once
    // there are more than two).
    await tabTo(page, '[data-journal-switch="payroll"]');
    focusRingSamples.push(await activeElementHasFocusRing(page));
    await page.keyboard.press("Enter");
    await expect(page.locator('table.entries-table[data-journal="payroll"]')).toBeVisible();

    // Stop 5: the first payroll amount input -- select its text, type a new
    // amount, commit with Enter (blur -> change), and read the year table's
    // Total Admin Expenses column's own movement (CELL_MAP's MnthP&L!B41).
    const totalExpenses = page.locator('.year-totals [data-r-key*="MnthP&L!B41"]').first();
    const beforeText = (await totalExpenses.textContent()).trim();
    const before = Number(beforeText.replace(/[£,]/g, ""));

    await tabTo(page, "[data-amount-entry]");
    focusRingSamples.push(await activeElementHasFocusRing(page));
    const entryNumber = await activeElementAttr(page, "data-amount-entry");
    const originalValue = await page.locator(`[data-amount-entry="${entryNumber}"]`).inputValue();
    const newAmount = (Number(originalValue) + 100).toFixed(2);

    await page.keyboard.press("Home");
    await page.keyboard.press("Shift+End");
    await page.keyboard.type(newAmount);
    await page.keyboard.press("Enter");

    await expect(page.locator("#toast")).toContainText("Changed " + (await lineName(page, entryNumber)));
    await expect
      .poll(async () => (await totalExpenses.textContent()).trim(), { message: "Total Admin Expenses after the payroll edit" })
      .not.toBe(beforeText);
    const afterText = (await totalExpenses.textContent()).trim();
    const after = Number(afterText.replace(/[£,]/g, ""));
    // Employer's NI moves with gross pay on its own banded formula, so the
    // rise need not equal the £100 raise exactly -- only its direction is
    // asserted: a larger wage never lowers admin expenses.
    expect(after, "a larger payroll figure raises Total Admin Expenses, never lowers it").toBeGreaterThan(before);

    // Stop 6: the Bank tab -- earlier in the document than the amount input
    // the payroll commit restored focus to, so this stop walks backward.
    await tabTo(page, groupOf("bank"), { backward: true });
    focusRingSamples.push(await activeElementHasFocusRing(page));
    await pickByKeyboard(page, '.tab-btn[data-view="bank"]');
    await expect(page.locator('.tab-btn[data-view="bank"]')).toHaveAttribute("aria-current", "page");

    // Stop 7: a settlement's own helper -- Preview reveals the entry it
    // would add.
    await tabTo(page, "[data-settlement-preview]");
    focusRingSamples.push(await activeElementHasFocusRing(page));
    await page.keyboard.press("Enter");
    await expect(page.locator("[data-settlement-apply]").first()).toBeVisible();

    // Stop 8: Apply, which commits that entry.
    await tabTo(page, "[data-settlement-apply]");
    focusRingSamples.push(await activeElementHasFocusRing(page));
    await page.keyboard.press("Enter");
    await expect(page.locator("#toast")).toContainText(/Added a (sale|purchase|receipt|payment) of £[\d,.]+ for /);

    // Stop 9: the Book tab, reached backward from the view, opens
    // on the downloads.
    await tabTo(page, groupOf("book"), { backward: true });
    focusRingSamples.push(await activeElementHasFocusRing(page));
    await pickByKeyboard(page, '.tab-btn[data-view="book"]');
    await expect(page.locator('.tab-btn[data-view="book"]')).toHaveAttribute("aria-current", "page");
    await expect(page.locator("#view-root .book-downloads").getByRole("button")).toHaveText([
      "DIYA-GL book (.zip)",
      "Spreadsheet package (.zip)",
    ]);

    expect(focusRingSamples.length).toBeGreaterThanOrEqual(5);
    for (const [i, hasRing] of focusRingSamples.entries()) {
      expect(hasRing, `focus stop #${i + 1} carries no visible focus ring`).toBe(true);
    }
  });
});

// ── Screenshots, one per viewport, alongside the axe run ────────────────

test.describe("DIYA-GL Ltd books page — layout screenshots (LT-T14)", () => {
  for (const [name, viewport] of Object.entries(VIEWPORTS)) {
    test(`${name}: screenshot of a loaded book`, async ({ page }) => {
      await openLoadedBook(page, viewport);
      await page.screenshot({ path: path.join(screenshotsDir, `ltd-layouts-${name}.png`), fullPage: false });
    });
  }
});

test.describe("DIYA-GL Ltd page — cards on a phone and on a desktop", () => {
  test("at 390, the Brought into the year table scrolls alone, and its words stay", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${baseUrl}/ltd.html?example=ltd-scenario-full&view=fixed-assets`, { waitUntil: "domcontentloaded" });
    const card = page.locator("#view-root .panel-card").filter({ has: page.getByRole("heading", { name: "Brought into the year" }) });
    await expect(card).toBeVisible({ timeout: 60_000 });
    expect(await card.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
    expect(await card.locator(".ltd-months-scroll").evaluate((box) => box.scrollWidth - box.clientWidth)).toBeGreaterThan(0);
  });

  for (const [product, example] of [
    ["ltd", "ltd-brickwork-pro-vat"],
    ["se", "se-brickwork-pro-vat"],
  ]) {
    test(`${example}: an asset bought during the year is not one that came into it`, async ({ page }) => {
      await page.goto(`${baseUrl}/${product}.html?example=${example}&view=fixed-assets`, { waitUntil: "domcontentloaded" });
      const cardOf = (name) => page.locator("#view-root .panel-card").filter({ has: page.getByRole("heading", { name }) });
      await expect(cardOf("Bought during the year").locator("tbody tr")).toHaveText(/1 Sep 2025.*£12,000\.00/, { timeout: 60_000 });
      await expect(cardOf("Brought into the year").locator("tbody tr")).toHaveText("No assets came into the year.");
    });
  }

  for (const view of ["payroll", "fixed-assets", "company", "vat-returns"]) {
    test(`16 pixels stand between the cards of ${view}`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`${baseUrl}/ltd.html?example=ltd-scenario-full&view=${view}`, { waitUntil: "domcontentloaded" });
      const cards = page.locator("#view-root > :is(.panel-card, .form-render)");
      await expect.poll(() => cards.count(), { timeout: 60_000 }).toBeGreaterThan(2);
      const gaps = await cards.evaluateAll((all) =>
        all.slice(1).map((card, i) => Math.round(card.getBoundingClientRect().top - all[i].getBoundingClientRect().bottom)),
      );
      expect(gaps.filter((gap) => gap < 16)).toEqual([]);
    });
  }
});

test.describe("DIYA-GL Ltd page — cards and form rows at 1440", () => {
  test("each debtors and creditors card holds its whole table", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${ltdUrl()}?example=ltd-scenario-full&view=ledgers`, { waitUntil: "domcontentloaded" });
    const cards = page.locator("#view-root .panel-grid > .panel-card");
    await expect(cards.first()).toBeVisible({ timeout: 60_000 });
    const overflowing = await cards.evaluateAll((all) =>
      all
        .map((card) => ({ name: card.querySelector("h3").textContent, table: card.querySelector("table"), card }))
        .filter(({ table, card }) => table && table.getBoundingClientRect().right > card.getBoundingClientRect().right - 1)
        .map(({ name }) => name),
    );
    expect(overflowing).toEqual([]);
  });

  test("a VAT return's period end and payment day stand apart from their labels", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${ltdUrl()}?example=ltd-scenario-full&view=vat-returns`, { waitUntil: "domcontentloaded" });
    const row = page.locator("#view-root .form-period-row").first();
    await expect(row).toBeVisible({ timeout: 60_000 });
    const gap = await row.evaluate((el) => {
      const label = el.querySelector(".form-period-label").getBoundingClientRect();
      const date = el.querySelector(".form-period-date").getBoundingClientRect();
      return date.left - label.right;
    });
    expect(gap).toBeGreaterThanOrEqual(8);
  });
});
