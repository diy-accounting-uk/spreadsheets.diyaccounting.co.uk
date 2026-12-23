// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-layouts.browser.test.js
//
// The page's two layouts -- wide (the year table) and phone portrait (the
// month cards) -- at five viewports down to 320 wide, each clean under axe
// with a loaded book, plus one keyboard-only traversal through load, drill,
// edit and save.

import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { startStaticServer } from "./serve.js";
import { waitForSettledToast, unfixConsentBanner } from "./settled-toast.js";
import { groupOf, pickByKeyboard } from "./diya-gl-views.js";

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

function bstUrl() {
  return `${baseUrl}/bst.html`;
}

// A render animates the month detail in, and a click leaves the pointer
// over whatever it pressed, so the page settles and the pointer parks in
// the corner before anything is measured or audited.
async function settle(page) {
  await page.evaluate(() => Promise.all(document.getAnimations().map((animation) => animation.finished.catch(() => {}))));
  await page.mouse.move(0, 0);
}

async function openLoadedBook(page, viewport) {
  await page.setViewportSize(viewport);
  await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
  await page.locator('[data-example="bst-scenario-basic"]').click();
  await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });
  await settle(page);
}

// ── E6a: axe, one loaded book per viewport ──────────────────────────────

test.describe("DIYA-GL page — accessibility per viewport (E6)", () => {
  for (const [name, viewport] of Object.entries(VIEWPORTS)) {
    test(`${name}: zero serious or critical axe violations`, async ({ page }, testInfo) => {
      test.skip(!AxeBuilder, `@axe-core/playwright is not installed. Install it with: ${AXE_INSTALL_HINT}`);

      await openLoadedBook(page, viewport);
      await waitForSettledToast(page);
      await unfixConsentBanner(page);
      const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();

      const seriousOrCritical = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
      if (seriousOrCritical.length) {
        await testInfo.attach(`axe-violations-${name}.json`, {
          body: JSON.stringify(seriousOrCritical, null, 2),
          contentType: "application/json",
        });
      }
      expect(
        seriousOrCritical.map((v) => v.id),
        `serious/critical axe violations at ${name}`,
      ).toEqual([]);
    });
  }
});

// ── E6b: keyboard-only traversal ────────────────────────────────────────

// A month or entries toggle replaces the view's own innerHTML (render(),
// shell.js), which drops keyboard focus back to <body> -- the same thing a
// real browser does when the focused element leaves the document. An amount
// commit is the one edit that restores focus itself (restoreEditFocus()), to
// the very input just edited. tabTo() re-walks from wherever focus has
// landed rather than assuming a fixed number of stops survives either case;
// backward walks with Shift+Tab when the next stop sits earlier in the
// document than the current one, as the topbar's save control does once
// focus has moved on into the entries grid.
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

test.describe("DIYA-GL page — keyboard-only traversal (E6)", () => {
  test("load, drill into a month, edit an amount, and open the Book tab, keyboard only", async ({ page }) => {
    const focusRingSamples = [];

    await page.setViewportSize(VIEWPORTS["desktop-landscape"]);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });

    // Stop 1: the example button.
    await tabTo(page, '[data-example="bst-scenario-basic"]');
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

    // Stop 3: the entries toggle, to reveal the amount inputs.
    await tabTo(page, "#entries-toggle");
    focusRingSamples.push(await activeElementHasFocusRing(page));
    await page.keyboard.press("Enter");
    await expect(page.locator("table.entries-table")).toHaveCount(2); // Sales and Purchases, side by side

    // Stop 4: the first amount input -- select its text, type a new
    // amount, commit with Enter, and read the year total's own movement.
    const yearTotal = page.locator("tfoot.year-totals td").first();
    const beforeText = (await yearTotal.textContent()).trim();
    const before = Number(beforeText.replace(/[£,]/g, ""));

    await tabTo(page, "[data-amount-entry]");
    focusRingSamples.push(await activeElementHasFocusRing(page));
    const entryNumber = await activeElementAttr(page, "data-amount-entry");
    const originalValue = await page.locator(`[data-amount-entry="${entryNumber}"]`).inputValue();
    // A whole-pound change: the Sales Turnover column this locator most
    // often lands on rounds its monthly total to the nearest pound, the
    // same way the template's own Monthly Sales row does, so a fractional
    // delta would not move the year total by the same fraction it names.
    const newAmount = (Number(originalValue) + 100).toFixed(2);

    await page.keyboard.press("Home");
    await page.keyboard.press("Shift+End");
    await page.keyboard.type(newAmount);
    await page.keyboard.press("Enter");

    await expect
      .poll(async () => (await yearTotal.textContent()).trim(), { message: "year total after the keyboard edit" })
      .not.toBe(beforeText);
    const afterText = (await yearTotal.textContent()).trim();
    const after = Number(afterText.replace(/[£,]/g, ""));
    expect(Math.round((after - before) * 100) / 100).toBeCloseTo(Number(newAmount) - Number(originalValue), 2);

    // A [data-helper-preview] control exists only beside a failing check;
    // bst-scenario-basic's checks all pass, so there is none to reach.
    const helperCount = await page.locator("[data-helper-preview]").count();
    if (helperCount > 0) {
      await tabTo(page, "[data-helper-preview]");
      focusRingSamples.push(await activeElementHasFocusRing(page));
    } else {
      console.log("E6 keyboard traversal: no [data-helper-preview] control is present (every check passes); step skipped.");
    }

    // Stop 5: the Book tab, reached backward from the view, opens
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

test.describe("DIYA-GL page — layout screenshots (E6)", () => {
  for (const [name, viewport] of Object.entries(VIEWPORTS)) {
    test(`${name}: screenshot of a loaded book`, async ({ page }) => {
      await openLoadedBook(page, viewport);
      await page.screenshot({ path: path.join(screenshotsDir, `diya-gl-layouts-${name}.png`), fullPage: false });
    });
  }
});

test.describe("DIYA-GL page — one scroller on a phone", () => {
  for (const name of ["mobile-portrait", "phone-320"]) {
    test(`at ${name}, the page scrolls as one, so the footer follows the Book tab and the header never covers its first lines`, async ({
      page,
    }) => {
      await page.setViewportSize(VIEWPORTS[name]);
      await page.goto(`${bstUrl()}?example=bst-scenario-basic&view=book`, { waitUntil: "domcontentloaded" });
      const heading = page.getByRole("heading", { name: "Where this book is kept" });
      await expect(heading).toBeVisible({ timeout: 30_000 });

      const appBody = await page.locator(".app-body").evaluate((el) => ({ scroll: el.scrollHeight, client: el.clientHeight }));
      expect(appBody.scroll - appBody.client, "the view has no scroller of its own").toBeLessThanOrEqual(1);

      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      const ends = await page.evaluate(() => ({
        viewBottom: document.querySelector(".view-root").getBoundingClientRect().bottom,
        footerTop: document.querySelector(".app-footer").getBoundingClientRect().top,
      }));
      expect(ends.footerTop, "the footer starts below the view").toBeGreaterThanOrEqual(ends.viewBottom - 1);

      await page.evaluate(() => window.scrollTo(0, 0));
      const covered = await page.evaluate(() => {
        const headerBottom = document.querySelector(".sheet-tabs").getBoundingClientRect().bottom;
        const first = document.querySelector(".view-root h2").getBoundingClientRect().top;
        return first < headerBottom;
      });
      expect(covered, "the view's heading sits below the tab strip").toBe(false);
    });
  }
});

// Opens an example's first month on a phone, with one journal of several showing.
async function openPhoneMonth(page, viewport, product, example, journal) {
  await page.setViewportSize(viewport);
  await page.goto(`${baseUrl}/${product}.html?example=${example}&view=year`, { waitUntil: "domcontentloaded" });
  await expect(page.locator(".month-card").first()).toBeVisible({ timeout: 30_000 });
  const toggle = page.locator("#entries-toggle");
  if ((await toggle.count()) === 0) await page.locator("[data-month-card] > .month-card-head").first().click();
  if ((await toggle.innerText()).includes("Show entries")) await toggle.click();
  const switchTo = page.locator(`[data-journal-switch="${journal}"]`);
  if (await switchTo.count()) await switchTo.click();
  await expect(page.locator(`[data-line-list="${journal}"]`)).toBeVisible();
  await settle(page);
}

const PRODUCTS = [
  ["bst", "bst-scenario-basic", ["sales", "purchases"]],
  ["taxi", "taxi-scenario-basic", ["purchases"]],
  ["se", "se-scenario-advanced", ["sales", "purchases", "bank", "cash", "payroll"]],
  ["ltd", "ltd-scenario-full", ["sales", "purchases", "bank", "payroll"]],
];
const lineCount = (page) => page.evaluate(() => window.DiyaGlPage.currentBook().lines.length);
const lineOf = (page, entryNumber) =>
  page.evaluate((number) => window.DiyaGlPage.currentBook().lines.find((line) => line.entryNumber === number), entryNumber);

test.describe("DIYA-GL page — a month's lines on a phone", () => {
  for (const name of ["mobile-portrait", "phone-320"]) {
    const { width } = VIEWPORTS[name];

    for (const [product, example, journals] of PRODUCTS) {
      test(`at ${name}, every ${product} line shows its date, its name and its amount inside the screen`, async ({ page }) => {
        for (const journal of journals) {
          await openPhoneMonth(page, VIEWPORTS[name], product, example, journal);
          const lines = await page.locator(`[data-line-list="${journal}"] .line-press`).evaluateAll((presses) =>
            presses.map((press) => ({
              parts: [...press.children].map((part) => ({ text: part.textContent.trim(), right: part.getBoundingClientRect().right })),
              left: press.getBoundingClientRect().left,
              height: press.getBoundingClientRect().height,
            })),
          );
          expect(lines.length, journal).toBeGreaterThan(0);
          for (const line of lines) {
            expect(line.parts[0].text).toMatch(/^\d{1,2} [A-Z][a-z]{2}$/);
            expect(line.parts[1].text).not.toBe("");
            expect(line.parts[2].text).toMatch(/^-?£[\d,]+\.\d\d$/);
            expect(line.left).toBeGreaterThanOrEqual(0);
            for (const part of line.parts) expect(part.right, `${journal} ${part.text}`).toBeLessThanOrEqual(width);
            expect(line.height).toBeGreaterThanOrEqual(44);
          }
          await expect(page.locator("table.entries-table")).toHaveCount(0);
        }
      });

      test(`at ${name}, no ${product} view is wider than the screen`, async ({ page }) => {
        await page.setViewportSize(VIEWPORTS[name]);
        await page.goto(`${baseUrl}/${product}.html?example=${example}`, { waitUntil: "domcontentloaded" });
        await expect(page.locator(".month-card").first()).toBeVisible({ timeout: 30_000 });
        const views = await page.evaluate(() => window.DiyaGlPage.manifest.views.map((view) => view.id));
        const wide = [];
        for (const view of views) {
          await page.goto(`${baseUrl}/${product}.html?example=${example}&view=${view}`, { waitUntil: "domcontentloaded" });
          await expect(page.locator(".view-root > *").first()).toBeAttached({ timeout: 30_000 });
          await expect(page.locator("body")).toHaveClass(/is-loaded/, { timeout: 30_000 });
          await settle(page);
          const reach = await page.evaluate(() => document.documentElement.scrollWidth);
          if (reach > width) wide.push(`${view} ${reach}`);
        }
        expect(wide).toEqual([]);
      });
    }

    test(`at ${name}, a press opens the line in a sheet, a change there lands, and closing goes back to the line`, async ({ page }) => {
      await openPhoneMonth(page, VIEWPORTS[name], "ltd", "ltd-scenario-full", "bank");
      const press = page.locator('[data-line-list="bank"] .line-press').nth(1);
      const entryNumber = await press.getAttribute("data-open-line");
      await press.click();
      const sheet = page.getByRole("dialog", { name: "Bank line" });
      await expect(sheet).toBeFocused();
      const heights = await sheet
        .locator("input, select, button")
        .evaluateAll((controls) => controls.map((control) => [control.getAttribute("aria-label"), control.getBoundingClientRect().height]));
      expect(heights.length).toBeGreaterThanOrEqual(9);
      expect(heights.filter(([, height]) => height < 44)).toEqual([]);
      expect(await sheet.evaluate((panel) => panel.scrollWidth)).toBeLessThanOrEqual(width);

      await sheet.locator("[data-name-entry]").fill("Corrected on a phone");
      await sheet.locator("[data-amount-entry]").click();
      await expect.poll(async () => (await lineOf(page, entryNumber)).detailComment).toBe("Corrected on a phone");
      await expect(sheet.locator("[data-amount-entry]")).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(sheet).toHaveCount(0);
      const same = page.locator(`[data-open-line="${entryNumber}"]`);
      await expect(same).toBeFocused();
      await expect(same).toContainText("Corrected on a phone");
    });

    test(`at ${name}, the sheet removes a line for a reason, with an undo, and shows a cut choice whole`, async ({ page }) => {
      await openPhoneMonth(page, VIEWPORTS[name], "ltd", "ltd-scenario-full", "bank");
      const press = page.locator('[data-line-list="bank"] .line-press', { hasText: "WorkSpace Ltd" });
      const entryNumber = await press.getAttribute("data-open-line");
      await press.click();
      const sheet = page.getByRole("dialog", { name: "Bank line" });
      await sheet
        .locator("[data-account-entry]")
        .evaluate((select) => (select.options[select.selectedIndex].text += " with a long name for it"));
      await sheet.locator("[data-account-entry]").evaluate((select) => select.closest(".line-sheet").dispatchEvent(new Event("change")));
      await expect(sheet.locator(".line-sheet-whole").first()).toHaveText("1200 — Current account with a long name for it");
      await expect(sheet.locator("td", { has: page.locator("[data-direction-entry]") }).locator(".line-sheet-whole")).toHaveCount(0);

      const before = await lineCount(page);
      const remove = sheet.getByRole("button", { name: "Remove this line" });
      expect((await remove.boundingBox()).height).toBeGreaterThanOrEqual(44);
      await remove.click();
      await sheet.locator("[data-delete-reason]").fill("Entered twice");
      await sheet.locator("[data-delete-confirm]").click();
      await expect.poll(() => lineCount(page)).toBe(before + 1);
      await expect(sheet.locator("[data-reversal-mark]")).toContainText("Reversed by");
      await page.locator("#toast").getByRole("button", { name: "Undo" }).click();
      await expect.poll(() => lineCount(page)).toBe(before);
      await expect(sheet.locator(`[data-name-entry="${entryNumber}"]`)).toBeVisible();
    });

    test(`at ${name}, an amount of a million and more shows whole in its row and its sheet`, async ({ page }) => {
      await openPhoneMonth(page, VIEWPORTS[name], "bst", "bst-scenario-basic", "sales");
      const press = page.locator('[data-line-list="sales"] .line-press').first();
      await press.click();
      const amount = page.locator(".line-sheet [data-amount-entry]");
      await amount.fill("1234567.89");
      await amount.press("Enter");
      await expect(press.locator(".line-press-amount")).toHaveText("£1,234,567.89");
      expect(await amount.evaluate((box) => box.scrollWidth <= box.clientWidth)).toBe(true);
      await page.keyboard.press("Escape");
      const figure = await press.locator(".line-press-amount").evaluate((one) => {
        const at = one.getBoundingClientRect();
        return { isWhole: one.scrollWidth <= one.clientWidth, right: at.right };
      });
      expect(figure.isWhole).toBe(true);
      expect(figure.right).toBeLessThanOrEqual(width);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    });

    test(`at ${name}, the Add button opens an empty sheet that takes one line after another`, async ({ page }) => {
      await openPhoneMonth(page, VIEWPORTS[name], "bst", "bst-scenario-basic", "sales");
      const before = await lineCount(page);
      const add = page.getByRole("button", { name: "Add a line" });
      expect(await add.evaluate((button) => getComputedStyle(button).position)).toBe("fixed");
      await add.click();
      const sheet = page.getByRole("dialog", { name: "Add a line" });
      const box = (field) => sheet.locator(`[data-add-field="${field}"]`);
      await expect(box("date")).toBeFocused();
      await expect(box("amount")).toHaveValue("");
      await box("amount").fill("ten");
      await sheet.getByRole("button", { name: "Add", exact: true }).click();
      await expect(box("amount")).toHaveAccessibleDescription("“ten” is not an amount.");
      expect(await lineCount(page)).toBe(before);
      for (const [at, amount] of [
        [1, "10"],
        [2, "20.50"],
      ]) {
        await box("detail").fill(`Customer ${at}`);
        await box("amount").fill(amount);
        await box("amount").press("Enter");
        await expect.poll(() => lineCount(page)).toBe(before + at);
        await expect(box("date")).toBeFocused();
        await expect(box("detail")).toHaveValue("");
      }
      await sheet.getByLabel("Goes in").selectOption("purchases");
      await expect(sheet.getByLabel("Goes in")).toBeFocused();
      await expect(sheet.locator(".entry-add-row")).toHaveAttribute("data-add-journal", "purchases");
      await sheet.getByRole("button", { name: "Done" }).click();
      await expect(add).toBeFocused();
      await expect(page.locator('[data-line-list="sales"]')).toContainText("Customer 2");
    });

    test(`at ${name}, a new name on a payslip in the sheet adds the employee, and the sheet takes the next line`, async ({ page }) => {
      await openPhoneMonth(page, VIEWPORTS[name], "ltd", "ltd-scenario-full", "payroll");
      await page.getByRole("button", { name: "Add a line" }).click();
      const sheet = page.getByRole("dialog", { name: "Add a line" });
      const box = (field) => sheet.locator(`[data-add-field="${field}"]`);
      await box("amount").fill("1000");
      await box("amount").press("Enter");
      await expect(box("employee")).toHaveAccessibleDescription("This line needs an employee's name.");
      await box("employee").fill("Nadia Khan");
      await box("employee").press("Enter");
      const employees = () => page.evaluate(() => window.DiyaGlPage.currentBook().book.employees.map((employee) => employee.name));
      await expect.poll(async () => (await employees()).at(-1), { timeout: 30_000 }).toBe("Nadia Khan");
      await expect(box("date")).toBeFocused();
      await expect(box("employee")).toHaveValue("");
      await sheet.getByRole("button", { name: "Done" }).click();
      await expect(page.locator('[data-line-list="payroll"]')).toContainText("Nadia Khan");
    });

    test(`at ${name}, the toast and the sticky total leave the focused box in view`, async ({ page }) => {
      await openPhoneMonth(page, VIEWPORTS[name], "ltd", "ltd-scenario-full", "payroll");
      await page.getByRole("button", { name: "Add a line" }).click();
      const covered = () =>
        page.evaluate(() => {
          const box = document.activeElement.getBoundingClientRect();
          const over = [...document.querySelectorAll("#toast.is-visible, .year-summary-sticky, .sheet-tabs, .line-add, .line-sheet-head")]
            .filter((one) => !document.querySelector(".line-sheet") || one.matches("#toast, .line-sheet-head"))
            .map((one) => one.getBoundingClientRect())
            .some((one) => box.bottom > one.top + 1 && box.top < one.bottom - 1 && box.right > one.left && box.left < one.right);
          return over || box.top < 0 || box.bottom > window.innerHeight;
        });
      for (const field of ["incomeTax", "employeeNI", "employerNI"]) {
        await page.locator(`[data-add-field="${field}"]`).focus();
        await page.evaluate((label) => window.DiyaGlPage.helpers.showToast(`About ${label}`), field);
        await settle(page);
        expect(await covered(), field).toBe(false);
      }
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
      const presses = page.locator(".line-press");
      for (let index = 0; index < (await presses.count()); index++) {
        await presses.nth(index).focus();
        expect(await covered(), `line ${index}`).toBe(false);
      }
      // A line that the scroll left under the toast comes clear of it when it takes the focus.
      for (let index = 0; index < (await presses.count()); index++) {
        await page.evaluate(() => {
          document.activeElement.blur();
          window.DiyaGlPage.helpers.showToast("Saved");
        });
        await settle(page);
        await presses.nth(index).evaluate((line) => {
          const toast = document.getElementById("toast").getBoundingClientRect();
          window.scrollBy(0, line.getBoundingClientRect().bottom - (toast.top + 8));
          line.focus();
        });
        expect(await covered(), `line ${index}, scrolled under the toast`).toBe(false);
      }
    });
  }

  test("the sheet keeps Tab inside it, and a new date that moves the line to another month closes it", async ({ page }) => {
    await openPhoneMonth(page, VIEWPORTS["mobile-portrait"], "bst", "bst-scenario-basic", "sales");
    const press = page.locator('[data-line-list="sales"] .line-press').first();
    const entryNumber = await press.getAttribute("data-open-line");
    await press.click();
    const sheet = page.getByRole("dialog");
    await page.keyboard.press("Shift+Tab");
    await expect(sheet.locator("[data-delete-entry]")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(sheet.locator("[data-close-sheet]")).toBeFocused();
    await sheet.locator("[data-date-entry]").fill("5 May 2025");
    await sheet.locator("[data-date-entry]").press("Enter");
    await expect(sheet).toHaveCount(0);
    expect((await lineOf(page, entryNumber)).postingDate).toBe("2025-05-05");
    await expect(page.getByRole("button", { name: "Add a line" })).toBeFocused();
  });

  for (const colorScheme of ["light", "dark"]) {
    test(`the lines and both sheets pass axe at 390 and 320 wide in the ${colorScheme} scheme`, async ({ page }) => {
      test.skip(!AxeBuilder, `@axe-core/playwright is not installed. Install it with: ${AXE_INSTALL_HINT}`);
      await page.emulateMedia({ colorScheme });
      for (const name of ["mobile-portrait", "phone-320"]) {
        await openPhoneMonth(page, VIEWPORTS[name], "ltd", "ltd-scenario-full", "payroll");
        await waitForSettledToast(page);
        const audit = async (where) => {
          await settle(page);
          const { violations } = await new AxeBuilder({ page })
            .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
            .analyze();
          expect(
            violations.map((violation) => `${violation.id} ${violation.nodes[0].target}`),
            `${where} at ${name}`,
          ).toEqual([]);
        };
        await audit("the lines");
        await page.locator(".line-press").first().click();
        await audit("a line");
        await page.keyboard.press("Escape");
        await page.locator("[data-open-add]").click();
        await page.locator("[data-add-entry]").click();
        await audit("the empty sheet");
      }
    });
  }
});
