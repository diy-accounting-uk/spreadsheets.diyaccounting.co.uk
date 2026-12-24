// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-home.browser.test.js
//
// The DIYA-GL homepage, index.html: a bare address opens the start page with
// no book loaded and no kind of business chosen. It offers a file, a new book
// and an example. A new book asks for the kind of business first, and that
// kind also filters the examples. A saved book is listed there, the URL's own
// ?example= still loads its book, and the offline runners sit in a closed
// disclosure.

import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import fs from "node:fs";
import path from "node:path";
import { startStaticServer } from "./serve.js";
import { contrastUnderPointer } from "./button-contrast.js";
import { submitTakes } from "./submit-answer.js";
import { openView } from "./diya-gl-views.js";

const SUBMIT = "https://submit.diyaccounting.co.uk";
const publicDir = path.join(process.cwd(), "web/diya-gl.co.uk/public");
const screenshotsDir = path.join(process.cwd(), "reports/screenshots");
fs.mkdirSync(screenshotsDir, { recursive: true });

const DESKTOP_LANDSCAPE = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const PHONE_320 = { width: 320, height: 568 };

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

function homeUrl(search) {
  return `${baseUrl}/index.html${search || ""}`;
}

async function expectBookLoaded(page, name) {
  await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });
  await expect(page.locator("#app-title")).toContainText(name);
}

// Seeds a saved book the ordinary way: a Ltd example loaded through its own
// button on ltd.html and changed once, which keeps it in this browser under
// its business's name.
async function seedSavedBook(page) {
  await page.goto(`${baseUrl}/ltd.html`, { waitUntil: "domcontentloaded" });
  await page.locator('[data-example="ltd-scenario-full"]').click();
  await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });
  const april = page.locator('.year-row[data-month$="-04"]');
  if ((await april.getAttribute("aria-expanded")) !== "true") await april.click();
  const toggle = page.locator("#entries-toggle");
  if ((await toggle.innerText()).includes("Show entries")) await toggle.click();
  const amount = page.locator('.entries-table[data-journal="sales"] .entry-amount-input').first();
  const was = Number((await amount.inputValue()).replace(/[£,]/g, ""));
  await amount.fill(String(was + 1));
  await amount.press("Enter");
  await expect(page.locator("#toast")).toContainText("Changed");
  await expect
    .poll(() => page.evaluate(() => window.DiyaGlAutosave.listBooks().then((books) => books.map((book) => book.name))))
    .toEqual(["Precision Code Ltd"]);
}

// Every visible element of the start page that shows nothing (no text, no
// image, no form control) and is wider than 100 pixels: a region drawn with
// nothing in it.
async function emptyWideElements(page) {
  return page.locator(".empty-state").evaluate((root) =>
    Array.from(root.querySelectorAll("*"))
      .filter((el) => {
        const box = el.getBoundingClientRect();
        if (box.width <= 100 || box.height === 0) return false;
        if (getComputedStyle(el).visibility === "hidden") return false;
        // A closed disclosure's content is not drawn, though Chromium keeps its boxes.
        const closed = el.closest("details:not([open])");
        if (closed && !el.closest("summary")) return false;
        if (el.textContent.trim() !== "") return false;
        return !el.matches("svg, img, input, select, textarea") && !el.querySelector("svg, img, input, select, textarea");
      })
      .map((el) => el.outerHTML.slice(0, 120)),
  );
}

test.describe("DIYA-GL homepage — the start page on a bare address", () => {
  test("loads no book: the start page opens, with the header naming it and the address bare", async ({ page }) => {
    const pageErrors = [];
    page.on("pageerror", (error) => pageErrors.push(String(error)));
    await page.setViewportSize(DESKTOP_LANDSCAPE);

    await page.goto(homeUrl(), { waitUntil: "domcontentloaded" });
    await expect(page.locator(".empty-state")).toBeVisible();
    await expect(page.locator("#app-title")).toHaveText("Open a DIYA-GL book");
    await expect(page.getByRole("heading", { name: "Open a file" })).toBeVisible();
    await expect(page.locator(".start-lede")).toHaveText(
      "Keep the records of a small UK business in your browser. DIYA-GL works out the accounts and the tax, and nothing is uploaded.",
    );
    expect(await page.locator(".start-choice h2").allTextContents()).toEqual(["Open a file", "New book", "Look at an example"]);
    await expect(page.locator('label[for="file-picker"]')).toHaveText("Choose a file");
    await expect(page.locator(".tab-btn")).toHaveCount(0);
    await expect(page.locator(".year-table-scroll, .month-cards")).toHaveCount(0);
    await expect(page.locator(".home-strip")).toHaveCount(0);
    expect(await page.locator("body").getAttribute("data-default-example")).toBeNull();
    expect(new URL(page.url()).search).toBe("");
    expect(pageErrors).toEqual([]);

    await page.screenshot({ path: path.join(screenshotsDir, "diya-gl-start-1440.png") });
  });

  for (const [name, viewport] of [
    ["390", PHONE],
    ["320", PHONE_320],
  ]) {
    test(`at ${name} wide the first screen shows Open a file and Choose a file with no scrolling`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.goto(homeUrl(), { waitUntil: "domcontentloaded" });

      const heading = page.getByRole("heading", { name: "Open a file" });
      const picker = page.locator('label[for="file-picker"]');
      await expect(heading).toBeInViewport({ ratio: 1 });
      await expect(picker).toBeInViewport({ ratio: 1 });
      expect(await page.evaluate(() => document.scrollingElement.scrollTop)).toBe(0);
      expect(await page.locator(".app-body").evaluate((el) => el.scrollTop)).toBe(0);
      await expect(page.locator(".app-mark")).toHaveText("DIYA-GL");

      await page.screenshot({ path: path.join(screenshotsDir, `diya-gl-start-${name}.png`) });
    });
  }

  for (const [name, viewport] of [
    ["1440", DESKTOP_LANDSCAPE],
    ["390", PHONE],
  ]) {
    test(`at ${name} wide no element of the start page is empty and wider than 100 pixels`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.goto(homeUrl(), { waitUntil: "domcontentloaded" });
      await expect(page.locator(".empty-state")).toBeVisible();
      expect(await emptyWideElements(page)).toEqual([]);

      // Breakability: an empty block drawn into the start page is found.
      await page.locator(".start-open").evaluate((section) => {
        const block = document.createElement("div");
        block.className = "probe-empty-block";
        block.style.height = "20px";
        section.appendChild(block);
      });
      expect(await emptyWideElements(page)).toEqual(['<div class="probe-empty-block" style="height: 20px;"></div>']);
    });
  }

  for (const [name, viewport] of [
    ["1440", DESKTOP_LANDSCAPE],
    ["390", PHONE],
    ["320", PHONE_320],
  ]) {
    test(`at ${name} wide the start page has no serious or critical axe violation`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.goto(homeUrl(), { waitUntil: "domcontentloaded" });
      await expect(page.locator(".empty-state")).toBeVisible();
      const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
      const seriousOrCritical = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
      expect(seriousOrCritical.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
    });
  }

  test("the header's Undo button carries an SVG icon, not emoji", async ({ page }) => {
    await page.setViewportSize(DESKTOP_LANDSCAPE);
    await page.goto(homeUrl(), { waitUntil: "domcontentloaded" });
    const button = page.locator("#undo-btn");
    await expect(button.locator("svg.btn-icon")).toHaveCount(1);
    const ownText = await button.evaluate((el) =>
      Array.from(el.childNodes)
        .filter((node) => node.nodeType === Node.TEXT_NODE)
        .map((node) => node.textContent.trim())
        .join(""),
    );
    expect(ownText, "#undo-btn has no text of its own beside its label").toBe("");
  });
});

for (const colorScheme of ["light", "dark"]) {
  test(`a main button's words stay readable under the pointer, ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto(homeUrl("?open=5d0c7a34-1f6e-4c92-a7b8-2e9f4d6c1b03"), { waitUntil: "domcontentloaded" });
    expect(await contrastUnderPointer(page.locator("#open-missing-file"))).toBeGreaterThanOrEqual(4.5);
  });
}

// Each kind of business: the radio's name, the tab only that kind has, and one more view to open.
const KINDS = [
  { id: "bst", radio: /^Sole trader Basic Sole Trader/, tabs: ["stock", "sa103s"], without: "bank" },
  { id: "se", radio: /^Sole trader with bank and VAT/, tabs: ["bank", "vat"], without: "ct600" },
  { id: "taxi", radio: /^Taxi driver/, tabs: ["forecast", "sa103s"], without: "stock" },
  { id: "ltd", radio: /^Limited company/, tabs: ["ct600", "trial-balance"], without: "sa103s" },
];

test.describe("DIYA-GL homepage — a new book asks for the kind of business first", () => {
  for (const kind of KINDS) {
    test(`${kind.id}: the kind's own form makes a book with that kind's tabs, and each opens`, async ({ page }) => {
      const pageErrors = [];
      page.on("pageerror", (error) => pageErrors.push(String(error)));
      await submitTakes(page, SUBMIT, ["vat"]);
      await page.setViewportSize(DESKTOP_LANDSCAPE);
      await page.goto(homeUrl(), { waitUntil: "domcontentloaded" });
      await page.getByRole("button", { name: "Start a new book" }).click();

      await expect(page.getByRole("group", { name: "What kind of business is it?" })).toBeVisible();
      await expect(page.getByRole("radio", { checked: true })).toHaveCount(0);
      await expect(page.locator("#new-book-form")).toHaveCount(0);
      await expect(page.getByRole("radio").first()).toBeFocused();

      await page.getByRole("radio", { name: kind.radio }).check();
      await expect(page.locator(`[data-start-product="${kind.id}"]`)).toHaveAttribute("aria-pressed", "true");
      // A field that names a kind of filing shows only where Submit takes that kind.
      const labels = await page.evaluate(async (id) => {
        await window.DiyaGlSubmitFilings.ask();
        return window.DiyaGlProducts[id].newBook.fields.filter((field) => !field.kind).map((field) => field.label);
      }, kind.id);
      expect((await page.locator("#new-book-form label").allInnerTexts()).map((text) => text.trim())).toEqual(labels);

      await page.locator("#new-book-name").fill("Alder Joinery");
      await page.locator("#new-book-year-end").fill(kind.id === "ltd" ? "2026-03-31" : "2026-04-05");
      await page.getByRole("button", { name: "Create book" }).click();
      await expectBookLoaded(page, "Alder Joinery");
      expect(await page.evaluate(() => window.DiyaGlPage.manifest.id)).toBe(kind.id);
      await expect(page.locator(`.tab-btn[data-view="${kind.without}"]`)).toHaveCount(0);

      const views = await page.locator(".tab-btn").evaluateAll((tabs) => tabs.map((tab) => tab.dataset.view));
      for (const tab of kind.tabs) expect(views).toContain(tab);
      for (const view of views) {
        await openView(page, view);
        await expect(page.locator(`.tab-btn[data-view="${view}"]`)).toHaveAttribute("aria-current", "page");
        await expect(page.locator("#view-root h2").first()).toBeVisible();
      }
      expect(pageErrors).toEqual([]);
    });
  }

  test("a company is looked up from the homepage too", async ({ page }) => {
    await page.setViewportSize(DESKTOP_LANDSCAPE);
    await page.goto(homeUrl(), { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "Start a new book" }).click();
    await page.getByRole("radio", { name: /^Limited company/ }).check();
    await expect(page.getByRole("textbox", { name: "Company name or number" })).toBeVisible();
    await page.getByRole("button", { name: "Find company" }).click();
    await expect(page.locator("#company-book-status")).toContainText("Type at least");
  });
});

test.describe("DIYA-GL homepage — examples by kind of business", () => {
  test("with no kind chosen there is one example of each, and a kind lists its own, which load in place", async ({ page }) => {
    await page.setViewportSize(DESKTOP_LANDSCAPE);
    await page.goto(homeUrl(), { waitUntil: "domcontentloaded" });

    const kinds = page.locator("[data-start-product]");
    expect(await kinds.evaluateAll((buttons) => buttons.map((b) => [b.textContent, b.getAttribute("aria-pressed")]))).toEqual([
      ["Sole trader", "false"],
      ["Sole trader with bank and VAT", "false"],
      ["Taxi driver", "false"],
      ["Limited company", "false"],
    ]);
    const shown = () => page.locator(".example-list [data-example]").evaluateAll((buttons) => buttons.map((b) => b.dataset.example));
    const keys = await page.evaluate(() =>
      Object.fromEntries(Object.entries(window.DiyaGlExamples).map(([id, examples]) => [id, examples.map((example) => example.key)])),
    );
    expect(await shown()).toEqual([keys.bst[0], keys.se[0], keys.taxi[0], keys.ltd[0]]);

    await page.locator('[data-start-product="se"]').click();
    await expect(page.locator('[data-start-product="se"]')).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator('[data-start-product="se"]')).toBeFocused();
    expect(await shown()).toEqual(keys.se);

    await page.locator('[data-example="se-brickwork-pro-vat"]').click();
    await expectBookLoaded(page, "BrickWork Pro Trading");
    await expect.poll(() => new URL(page.url()).search).toContain("example=se-brickwork-pro-vat");
    await page.reload({ waitUntil: "domcontentloaded" });
    await expectBookLoaded(page, "BrickWork Pro Trading");
  });

  test("?example= in the URL loads that book and is kept in the address bar", async ({ page }) => {
    await page.setViewportSize(DESKTOP_LANDSCAPE);
    await page.goto(homeUrl("?example=ltd-scenario-full&view=profit-loss"), { waitUntil: "domcontentloaded" });

    await expect(page.locator('.tab-btn[data-view="profit-loss"]')).toHaveAttribute("aria-current", "page", { timeout: 30_000 });
    await expect.poll(() => new URL(page.url()).search).toContain("example=ltd-scenario-full");
    await expect(page.locator("#app-title")).toHaveText("Precision Code Ltd, P&L");
  });
});

test.describe("DIYA-GL homepage — a saved book", () => {
  test("is listed on the start page and loads only on Open", async ({ page }) => {
    await page.setViewportSize(DESKTOP_LANDSCAPE);
    await seedSavedBook(page);

    await page.goto(homeUrl(), { waitUntil: "domcontentloaded" });
    const saved = page.locator(".empty-state .saved-books");
    await expect(saved).toBeVisible({ timeout: 10_000 });
    await expect(saved).toContainText("Precision Code Ltd");
    await expect(saved).toContainText("Limited Company");
    await expect(page.locator(".year-table-scroll, .month-cards")).toHaveCount(0);

    await saved.getByRole("button", { name: "Open Precision Code Ltd" }).click();
    await expectBookLoaded(page, "Precision Code Ltd");
  });

  test("is deleted from the start page and not listed again", async ({ page }) => {
    await page.setViewportSize(DESKTOP_LANDSCAPE);
    await seedSavedBook(page);

    await page.goto(homeUrl(), { waitUntil: "domcontentloaded" });
    const saved = page.locator(".empty-state .saved-books");
    await expect(saved).toBeVisible({ timeout: 10_000 });
    await saved.getByRole("button", { name: "Delete Precision Code Ltd" }).click();
    await expect(page.locator(".saved-books")).toHaveCount(0);
    expect(await page.evaluate(() => window.DiyaGlAutosave.listBooks())).toEqual([]);

    await page.goto(homeUrl(), { waitUntil: "domcontentloaded" });
    await expect(page.locator(".empty-state")).toBeVisible();
    await expect(page.locator(".saved-books")).toHaveCount(0);
  });
});

test.describe("DIYA-GL homepage — where the book is kept, and offline", () => {
  test("says that one book is kept in this browser, with no sandbox and no sign-in", async ({ page }) => {
    await page.setViewportSize(DESKTOP_LANDSCAPE);
    await page.goto(homeUrl(), { waitUntil: "domcontentloaded" });

    const kept = page.locator(".start-kept");
    await expect(kept.getByRole("heading", { name: "Where your book is kept" })).toBeVisible();
    await expect(kept).toContainText(
      "Saved in this browser, no account: this site keeps one DIYA-GL book, until you clear its site data. To keep it for good, download it or save it to your account on DIY Accounting Submit.",
    );
    await expect(page.locator("body")).not.toContainText(/sandbox|35-day|sign in/i);
    await expect(page.locator("#book-account")).toHaveCount(0);
  });

  test("keeps the four runners in a closed disclosure, and fills sizes and the engine version once it opens", async ({ page }) => {
    await page.setViewportSize(DESKTOP_LANDSCAPE);
    let manifestRequests = 0;
    await page.route(`${baseUrl}/runners/runners.json`, (route) => {
      manifestRequests += 1;
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          ["bst", "se", "taxi", "ltd"].map((product, index) => ({
            product,
            "bytes": (index + 5) * 1024 * 1024,
            "diya-gl:engineVersion": "9.8.7",
          })),
        ),
      });
    });
    await page.goto(homeUrl(), { waitUntil: "domcontentloaded" });

    const offline = page.locator("#start-offline");
    await expect(offline).not.toHaveAttribute("open", "");
    expect(await offline.locator("a").evaluateAll((links) => links.map((a) => a.getAttribute("href")))).toEqual([
      "runners/diya-gl-bst.html",
      "runners/diya-gl-se.html",
      "runners/diya-gl-taxi.html",
      "runners/diya-gl-ltd.html",
    ]);
    expect(manifestRequests).toBe(0);

    await offline.locator("summary").click();
    await expect(offline.locator("summary")).toHaveText("Use it offline (one file for each kind of business, version 9.8.7)");
    await expect(offline.locator('a[data-product="bst"]')).toHaveText("Basic Sole Trader (5.0 MB)");
    await expect(offline.locator('a[data-product="ltd"]')).toHaveText("Limited Company (8.0 MB)");
    expect(manifestRequests).toBe(1);
  });
});
