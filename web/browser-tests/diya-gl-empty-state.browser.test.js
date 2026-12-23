// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-empty-state.browser.test.js
//
// The books page's two leftovers from the data model (PLAN_DIYA_GL_BST_CLI_MCP_WEB_SPIKE.md):
// the new-book form (the second way in -- an empty but valid book from a
// short form) and IndexedDB autosave of the working book (survives a closed
// tab, offered back on return, never loaded silently).

import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import fs from "node:fs";
import path from "node:path";
import { startStaticServer } from "./serve.js";
import { openView } from "./diya-gl-views.js";

const publicDir = path.join(process.cwd(), "web/diya-gl.co.uk/public");
const screenshotsDir = path.join(process.cwd(), "reports/screenshots");
fs.mkdirSync(screenshotsDir, { recursive: true });

const VIEWPORTS = {
  "desktop-landscape": { width: 1440, height: 900 },
};

// A real HTTP origin, exactly like diya-gl-bst.browser.test.js: the engine's
// resource loader fetches schemas and tax data from site-absolute paths, and
// IndexedDB itself is scoped to an origin -- a file:// page has neither.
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

test.describe("DIYA-GL page — one decision on the card", () => {
  test("choosing a file is the filled button; everything else is quieter", async ({ page }) => {
    await page.setViewportSize(VIEWPORTS["desktop-landscape"]);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });

    const picker = page.locator('label[for="file-picker"]');
    await expect(picker).toHaveText("Choose a file");

    // "Filled" is what makes it the one decision: its background is the
    // brand colour, and the secondary controls sit on the card's own surface.
    const [pickerBackground, newBookBackground] = await Promise.all([
      picker.evaluate((el) => getComputedStyle(el).backgroundColor),
      page.locator("#new-book-btn").evaluate((el) => getComputedStyle(el).backgroundColor),
    ]);
    expect(pickerBackground).not.toBe(newBookBackground);
    expect(pickerBackground).toBe("rgb(44, 90, 160)");

    // The card is the drop zone and says so.
    await expect(page.locator(".empty-state #drop-hint")).toContainText("drop");
  });

  test("while the new-book form is open, or a book is kept here, that button is the filled one", async ({ page }) => {
    await page.setViewportSize(VIEWPORTS["desktop-landscape"]);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    const filled = () =>
      page
        .locator(".empty-state button:visible, .empty-state label.file-picker-label")
        .evaluateAll((controls) =>
          controls
            .filter((el) => getComputedStyle(el).backgroundColor === getComputedStyle(el).borderTopColor)
            .map((el) => el.textContent.trim()),
        );
    await expect.poll(filled).toEqual(["Choose a file"]);
    await page.getByRole("button", { name: "Start a new book" }).click();
    await expect.poll(filled).toEqual(["Create book"]);
    await page.locator("#new-book-name").fill("Acorn Trading");
    await page.locator("#new-book-year-end").fill("2026-03-31");
    await page.getByRole("button", { name: "Create book" }).click();
    await expect(page.locator("#app-title")).toContainText("Acorn Trading", { timeout: 30_000 });
    await expect.poll(() => page.evaluate(() => window.DiyaGlAutosave.listBooks().then((books) => books.length))).toBe(1);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    await expect(page.locator(".saved-book")).toBeVisible();
    await expect.poll(filled).toEqual(["Open"]);
  });

  test("a product page has its kind of business chosen, and another kind's examples open in the page", async ({ page }) => {
    await page.setViewportSize(VIEWPORTS["desktop-landscape"]);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });

    const kinds = page.locator("[data-start-product]");
    expect(await kinds.evaluateAll((buttons) => buttons.map((b) => [b.dataset.startProduct, b.getAttribute("aria-pressed")]))).toEqual([
      ["bst", "true"],
      ["se", "false"],
      ["taxi", "false"],
      ["ltd", "false"],
    ]);
    const keys = (product) => page.evaluate((id) => window.DiyaGlExamples[id].map((example) => example.key), product);
    const shown = () => page.locator(".example-list [data-example]").evaluateAll((buttons) => buttons.map((b) => b.dataset.example));
    expect(await shown()).toEqual(await keys("bst"));

    await page.locator('[data-start-product="taxi"]').click();
    await expect(page.locator('[data-start-product="taxi"]')).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator('[data-start-product="taxi"]')).toBeFocused();
    expect(await shown()).toEqual(await keys("taxi"));
    await page.locator('[data-example="taxi-scenario-basic"]').click();
    await expect(page.locator("#app-title")).toContainText("Basic Taxi Driver", { timeout: 30_000 });
    await expect(page.locator('.tab-btn[data-view="forecast"]')).toBeAttached();

    // The address names an example of another kind than the page's, and a reload opens it.
    await openView(page, "sa103s");
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.locator('.tab-btn[data-view="sa103s"]')).toHaveAttribute("aria-current", "page", { timeout: 30_000 });
    await expect(page.locator("#app-title")).toContainText("Basic Taxi Driver");
  });
});

test.describe("DIYA-GL page — new-book form", () => {
  test("the kind of business is the page's own, and what was typed stays when the kind changes", async ({ page }) => {
    await page.setViewportSize(VIEWPORTS["desktop-landscape"]);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "Start a new book" }).click();
    await expect(page.getByRole("radio", { name: /^Sole trader Basic/ })).toBeChecked();
    await expect(page.locator("#new-book-name")).toBeFocused();
    await expect(page.locator("#new-book-vat")).toHaveCount(0);
    await page.locator("#new-book-name").fill("Acorn Trading");
    await page.locator("#new-book-year-end").fill("2026-04-05");

    await page.getByRole("radio", { name: /^Sole trader with bank and VAT/ }).check();
    await expect(page.locator("#new-book-vat")).toBeVisible();
    await expect(page.getByRole("radio", { name: /^Sole trader with bank and VAT/ })).toBeFocused();
    await expect(page.locator("#new-book-name")).toHaveValue("Acorn Trading");
    await expect(page.locator("#new-book-year-end")).toHaveValue("2026-04-05");
    await expect(page.locator('[data-start-product="se"]')).toHaveAttribute("aria-pressed", "true");
  });

  test("the form creates and renders an empty, honest book", async ({ page }) => {
    await page.setViewportSize(VIEWPORTS["desktop-landscape"]);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });

    await page.getByRole("button", { name: "Start a new book" }).click();
    await expect(page.locator("#new-book-form")).toBeVisible();
    await page.screenshot({ path: path.join(screenshotsDir, "diya-gl-new-book-form.png"), fullPage: false });

    await page.locator("#new-book-name").fill("Acorn Trading");
    await page.locator("#new-book-year-end").fill("2026-03-31");
    await page.getByRole("button", { name: "Create book" }).click();

    await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });
    await expect(page.locator("#app-title")).toContainText("Acorn Trading");

    // Twelve month rows, the year totals row reading zero -- an empty book
    // renders honestly, not as a blank page.
    await expect(page.locator(".year-table tbody tr.year-row")).toHaveCount(12);
    await expect(page.locator(".year-totals td").first()).toHaveText("£0");

    // No as-read layer to compare against, so no drift is possible, and
    // every check on a book with no lines to fail passes.
    const snapshot = await page.evaluate(() => {
      const s = window.DIYA_GL_SNAPSHOT;
      return {
        driftCount: s.drift.length,
        checksFailing: s.checks.filter((c) => c.result !== "pass").length,
        checksTotal: s.checks.length,
        hasBook: !!s.book,
        linesCount: s.lines.length,
        sourceKind: s.source && s.source.kind,
      };
    });
    expect(snapshot.driftCount).toBe(0);
    expect(snapshot.checksFailing).toBe(0);
    expect(snapshot.checksTotal).toBeGreaterThan(0);
    expect(snapshot.hasBook).toBe(true);
    expect(snapshot.linesCount).toBe(0);
    expect(snapshot.sourceKind).toBe("new");
  });

  test("an empty submission shows validation errors in the page's own styling", async ({ page }) => {
    await page.setViewportSize(VIEWPORTS["desktop-landscape"]);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });

    await page.getByRole("button", { name: "Start a new book" }).click();
    await page.getByRole("button", { name: "Create book" }).click();

    const error = page.locator("#new-book-error");
    await expect(error).toBeVisible();
    await expect(error).toHaveClass(/upload-error/);
    await expect(error).toContainText("business name");
    await expect(error).toContainText("year-end date");

    // The page stays on the form, not a stack trace or a dead end.
    await expect(page.locator("#new-book-form")).toBeVisible();
  });
});

// Changes the first April sale by one pound, through the entries grid, and
// waits for the edit to land.
async function changeFirstSale(page) {
  const april = page.locator('.year-row[data-month$="-04"]');
  if ((await april.getAttribute("aria-expanded")) !== "true") await april.click();
  const toggle = page.locator("#entries-toggle");
  if ((await toggle.innerText()).includes("Show entries")) await toggle.click();
  const amount = page.locator('.entries-table[data-journal="sales"] .entry-amount-input').first();
  const was = Number((await amount.inputValue()).replace(/[£,]/g, ""));
  const changedAt = await page.evaluate(() => new Date().toISOString());
  await amount.fill(String(was + 1));
  await amount.press("Enter");
  await expect(page.locator("#toast")).toContainText("Changed");
  // The autosave writes after the edit lands; a page left before the write keeps nothing.
  await expect
    .poll(() =>
      page.evaluate((since) => window.DiyaGlAutosave.listBooks().then((books) => books.some((book) => book.savedAt >= since)), changedAt),
    )
    .toBe(true);
}

async function openExample(page, key) {
  await page.locator(`[data-example="${key}"]`).click();
  await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });
}

async function savedBookNames(page) {
  return page.locator(".saved-books .saved-book-name").allTextContents();
}

async function expectSavedBooks(page, names) {
  await expect.poll(() => savedBookNames(page), { timeout: 10_000 }).toEqual(names);
}

test.describe("DIYA-GL page — the books kept in this browser", () => {
  test("an example writes nothing until it is changed, then it is listed by its business", async ({ page }) => {
    await page.setViewportSize(VIEWPORTS["desktop-landscape"]);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    await expect(page.locator(".saved-books")).toHaveCount(0);

    await openExample(page, "bst-scenario-basic");
    await openView(page, "book");
    await expect(page.locator(".start-kept")).toContainText("Example, not saved");
    await expect(page.locator(".start-kept")).not.toContainText("Saved in this browser");
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    await expect(page.locator(".empty-state")).toBeVisible();
    await expect(page.locator(".saved-books")).toHaveCount(0);

    await openExample(page, "bst-scenario-basic");
    await changeFirstSale(page);
    await openView(page, "book");
    await expect(page.locator("#book-autosaved-at")).toHaveText(/^Saved in this browser \d\d:\d\d$/);

    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    await expectSavedBooks(page, ["Precision Code Trading"]);
    const row = page.locator(".saved-book").first();
    await expect(row.locator(".saved-book-details")).toContainText("Basic Sole Trader, year end ");
    await expect(row.locator(".saved-book-details")).toContainText(", saved ");
    // The fresh options stay beside the list, and nothing loads on its own.
    await expect(page.getByRole("button", { name: "Start a new book" })).toBeVisible();
    await expect(page.locator(".year-table-scroll, .month-cards")).toHaveCount(0);
    await page.screenshot({ path: path.join(screenshotsDir, "diya-gl-saved-books.png"), fullPage: false });

    await page.getByRole("button", { name: "Open Precision Code Trading" }).click();
    await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });
    await expect(page.locator("#app-title")).toContainText("Precision Code Trading");
  });

  test("the site keeps one book: the next one takes its place, and the toast goes back to it", async ({ page }) => {
    await page.setViewportSize(VIEWPORTS["desktop-landscape"]);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    await openExample(page, "bst-scenario-basic");
    await changeFirstSale(page);

    // An example that is not changed is not kept, so the kept book stays.
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    await expectSavedBooks(page, ["Precision Code Trading"]);
    await openExample(page, "bst-sp-sixty");
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    await expectSavedBooks(page, ["Precision Code Trading"]);
    await expect(page.getByRole("heading", { name: "Your book in this browser" })).toBeVisible();
    await expect(page.locator(".saved-books").getByRole("list")).toHaveCount(0);

    await page.getByRole("button", { name: "Start a new book" }).click();
    await page.locator("#new-book-name").fill("Acorn Trading");
    await page.locator("#new-book-year-end").fill("2026-03-31");
    await page.getByRole("button", { name: "Create book" }).click();
    await expect(page.locator("#app-title")).toContainText("Acorn Trading", { timeout: 30_000 });
    const toast = page.locator("#toast");
    await expect(toast).toContainText("This site keeps one book, and this one took the place of Precision Code Trading.");
    const kept = () => page.evaluate(() => window.DiyaGlAutosave.listBooks().then((books) => books.map((book) => book.name)));
    expect(await kept()).toEqual(["Acorn Trading"]);

    await toast.getByRole("button", { name: "Go back to Precision Code Trading" }).click();
    await expect(page.locator("#app-title")).toContainText("Precision Code Trading", { timeout: 30_000 });
    expect(await kept()).toEqual(["Precision Code Trading"]);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    await expectSavedBooks(page, ["Precision Code Trading"]);
  });

  test("several books kept from before all stay, whichever one is changed and when a new one is kept", async ({ page }) => {
    await page.setViewportSize(VIEWPORTS["desktop-landscape"]);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    await openExample(page, "bst-scenario-basic");
    await changeFirstSale(page);
    const stored = () => page.evaluate(() => window.DiyaGlAutosave.listBooks().then((books) => books.map((book) => book.name).sort()));
    await expect.poll(stored).toEqual(["Precision Code Trading"]);
    await page.evaluate(async () => {
      const store = window.DiyaGlAutosave;
      const [{ bookId }] = await store.listBooks();
      for (const name of ["Hartley Kitchens", "Marlow Brickwork"]) {
        const record = await store.loadBook(bookId);
        record.book.entityInformation.organizationIdentifier = name;
        await store.saveBook({ ...record, bookId: store.newBookId() });
      }
    });

    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "Open Marlow Brickwork", exact: true }).click();
    await expect(page.locator("#app-title")).toContainText("Marlow Brickwork", { timeout: 30_000 });
    const savedAt = () => page.evaluate(() => window.DiyaGlAutosave.loadBook(window.DiyaGlPage.bookId).then((record) => record.savedAt));
    const before = await savedAt();
    await changeFirstSale(page);
    await expect.poll(savedAt).not.toBe(before);
    expect(await stored()).toEqual(["Hartley Kitchens", "Marlow Brickwork", "Precision Code Trading"]);

    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "Start a new book" }).click();
    await page.locator("#new-book-name").fill("Acorn Trading");
    await page.locator("#new-book-year-end").fill("2026-03-31");
    await page.getByRole("button", { name: "Create book" }).click();
    await expect(page.locator("#app-title")).toContainText("Acorn Trading", { timeout: 30_000 });
    await expect.poll(stored).toEqual(["Acorn Trading", "Hartley Kitchens", "Marlow Brickwork", "Precision Code Trading"]);
  });

  test("Delete takes a book out of the list, and Undo in the toast puts it back", async ({ page }) => {
    await page.setViewportSize(VIEWPORTS["desktop-landscape"]);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    await openExample(page, "bst-scenario-basic");
    await changeFirstSale(page);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    await expectSavedBooks(page, ["Precision Code Trading"]);

    await page.getByRole("button", { name: "Delete Precision Code Trading" }).click();
    await expect(page.locator(".saved-books")).toHaveCount(0);
    await expect(page.locator("#toast")).toContainText("Deleted Precision Code Trading.");
    await page.locator("#toast").getByRole("button", { name: "Undo" }).click();
    await expectSavedBooks(page, ["Precision Code Trading"]);

    await page.getByRole("button", { name: "Delete Precision Code Trading" }).click();
    await expect(page.locator(".saved-books")).toHaveCount(0);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    await expect(page.locator(".empty-state")).toBeVisible();
    await expect(page.locator(".saved-books")).toHaveCount(0);
  });

  test("a second tab that saves the same book says so here and offers to load it", async ({ page, context }) => {
    await page.setViewportSize(VIEWPORTS["desktop-landscape"]);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    await openExample(page, "bst-scenario-basic");
    await changeFirstSale(page);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "Open Precision Code Trading" }).click();
    await expect(page.locator("#app-title")).toContainText("Precision Code Trading", { timeout: 30_000 });

    const other = await context.newPage();
    await other.setViewportSize(VIEWPORTS["desktop-landscape"]);
    await other.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    await other.getByRole("button", { name: "Open Precision Code Trading" }).click();
    await expect(other.locator("#app-title")).toContainText("Precision Code Trading", { timeout: 30_000 });
    await changeFirstSale(other);

    await expect(page.locator("#toast")).toContainText("This book changed in another tab");
    await page.locator("#toast").getByRole("button", { name: "Load it" }).click();
    await expect(page.locator("#toast")).toContainText("Opened Precision Code Trading.");

    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    await expectSavedBooks(page, ["Precision Code Trading"]);
    await other.close();
  });

  test("a book saved before the store kept many is listed after the upgrade", async ({ page, browser }) => {
    await page.setViewportSize(VIEWPORTS["desktop-landscape"]);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    await openExample(page, "bst-sp-sixty");
    const held = await page.evaluate(() => window.DiyaGlPage.currentBook());

    const earlier = await browser.newContext();
    const before = await earlier.newPage();
    await before.goto(`${baseUrl}/icon.svg`, { waitUntil: "domcontentloaded" });
    await before.evaluate(
      (record) =>
        new Promise((resolve, reject) => {
          const request = indexedDB.open("diya-books-autosave", 1);
          request.onupgradeneeded = () => request.result.createObjectStore("workingBook");
          request.onerror = () => reject(request.error);
          request.onsuccess = () => {
            const tx = request.result.transaction("workingBook", "readwrite");
            tx.objectStore("workingBook").put(record, "current");
            tx.oncomplete = () => {
              request.result.close();
              resolve();
            };
          };
        }),
      {
        book: held.book,
        lines: held.lines,
        source: { kind: "example", label: "bst-sp-sixty", product: "bst", edited: true },
        savedAt: new Date().toISOString(),
      },
    );

    await before.setViewportSize(VIEWPORTS["desktop-landscape"]);
    await before.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    await expectSavedBooks(before, ["SP Sixty Driving"]);
    await before.getByRole("button", { name: "Open SP Sixty Driving" }).click();
    await expect(before.locator("#app-title")).toContainText("SP Sixty Driving", { timeout: 30_000 });
    await earlier.close();
  });

  test("the list of saved books passes axe at 1440, 390 and 320 wide, with no sideways scroll", async ({ page }) => {
    await page.setViewportSize(VIEWPORTS["desktop-landscape"]);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    await openExample(page, "bst-scenario-basic");
    await changeFirstSale(page);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    await expectSavedBooks(page, ["Precision Code Trading"]);

    for (const width of [1440, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(async () => {
        await page.locator(".saved-books").scrollIntoViewIfNeeded({ timeout: 1000 });
      }).toPass({ timeout: 10_000 });
      await page.screenshot({ path: path.join(screenshotsDir, `diya-gl-saved-books-${width}.png`), fullPage: false });
      const results = await new AxeBuilder({ page })
        .include(".saved-books")
        .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(results.violations.map((v) => `${width}: ${v.id}`)).toEqual([]);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `${width} wide: the page does not scroll sideways`).toBeLessThanOrEqual(0);
      for (const button of await page.locator(".saved-book-actions button").all()) {
        const box = await button.boundingBox();
        expect(box.width, `${width} wide: a target is at least 24 pixels wide`).toBeGreaterThanOrEqual(24);
        expect(box.height, `${width} wide: a target is at least 24 pixels high`).toBeGreaterThanOrEqual(24);
      }
    }
  });

  test("a broken IndexedDB degrades to no-autosave without breaking the page", async ({ page }) => {
    // Simulate a blocked/unavailable store: indexedDB.open always throws.
    await page.addInitScript(() => {
      Object.defineProperty(window, "indexedDB", {
        configurable: true,
        get() {
          return {
            open() {
              throw new Error("IndexedDB unavailable in this simulated environment");
            },
          };
        },
      });
    });

    await page.setViewportSize(VIEWPORTS["desktop-landscape"]);
    const consoleErrors = [];
    page.on("pageerror", (error) => consoleErrors.push(String(error)));
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });

    await expect(page.locator(".empty-state h2").first()).toHaveText("Open a file");
    await expect(page.locator(".saved-books")).toHaveCount(0);

    await page.locator('[data-example="bst-sp-sixty"]').click();
    await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });

    expect(consoleErrors, "a broken IndexedDB never raises an uncaught page error").toEqual([]);
  });
});
