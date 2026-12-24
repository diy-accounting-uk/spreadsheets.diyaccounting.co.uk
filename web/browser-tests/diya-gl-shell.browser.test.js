// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-shell.browser.test.js
//
// The shared shell (diya-gl/shell.js) against the BST manifest it mounts
// (diya-gl/products/bst.js): the tab strip, the empty state and the new-book
// form come from the manifest and nothing else; rkFor derives the keys S2
// prints from CELL_MAP alone; a manifest with a view nothing renders is
// refused; a product with no manifest on the site is refused by name; the
// headlines strip is fed the snapshot's own report; the header's two
// book-level controls are New and Save, with no link off the page; and
// five fixes shared across every product page -- a button's hover text
// against its tint fill, a form row at a narrow width, the toast against
// the mobile action bar, the entries grid's column count by journal, and
// touch targets that reach 44px only at a coarse pointer.

import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { startEmbeddedServer, startStaticServer } from "./serve.js";
import { s2 } from "./r-sources.js";
import { signInToSubmit } from "./submit-session.js";
import { groupOf, openView, showTab } from "./diya-gl-views.js";
import { CELL_MAP } from "../../app/products/bst.js";

const publicDir = path.join(process.cwd(), "web/diya-gl.co.uk/public");
const screenshotsDir = path.join(process.cwd(), "reports/screenshots");
fs.mkdirSync(screenshotsDir, { recursive: true });
const PROFIT_BRIDGE_SECTION = "section/accounting-profit-to-tax-profit-bridge/";
const MOBILE_PORTRAIT = { width: 390, height: 844 };
const EXAMPLE_KEY = "bst-scenario-basic";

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

function bstUrl(search) {
  return `${baseUrl}/bst.html${search || ""}`;
}

async function openEmptyPage(page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
  await expect(page.locator(".empty-state")).toBeVisible();
}

async function openLoadedBook(page) {
  await openEmptyPage(page);
  await page.locator(`[data-example="${EXAMPLE_KEY}"]`).click();
  await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });
}

function businessName(page) {
  return page.evaluate(() => window.DIYA_GL_SNAPSHOT.businessDetails.organizationIdentifier);
}

function parseMoney(text) {
  return Number(text.replace(/[£,\s]/g, ""));
}

// Calls window.DiyaGlPage.undo() directly instead of clicking #undo-btn:
// the button's click handler fires undoLastEdit and returns immediately, so
// a plain click can resolve before the recalculation it starts has landed.
// Awaiting the API call waits for the actual recalculation promise instead.
async function undo(page) {
  await page.evaluate(async () => {
    await window.DiyaGlPage.undo();
  });
}

test.describe("DIYA-GL books shell — the mounted manifest drives the page", () => {
  test("the tab strip lists the mounted manifest's views in order", async ({ page }) => {
    await openLoadedBook(page);
    const tabIds = await page.locator(".tab-btn[data-view]").evaluateAll((tabs) => tabs.map((tab) => tab.getAttribute("data-view")));
    const manifestIds = await page.evaluate(() => window.DiyaGlPage.manifest.views.map((v) => v.id));
    expect([...tabIds].sort()).toEqual(["summary", "checks", "book", ...manifestIds].sort());
    const groups = await page
      .locator(".tab-group")
      .evaluateAll((all) =>
        all.map((group) => [
          group.querySelector("button").textContent.trim(),
          [...group.querySelectorAll(".tab-btn")].map((tab) => tab.dataset.view),
        ]),
      );
    expect(groups).toEqual([
      ["Records", ["year", "stock", "fixed-assets", "debtors-creditors"]],
      ["Reports", ["profit-loss"]],
      ["Tax and filing", ["income-tax", "sa103s", "book"]],
      ["Details", ["business-details", "admin"]],
    ]);
    expect(manifestIds).toHaveLength(9);
    expect(await page.evaluate(() => window.DiyaGlPage.manifest.id)).toBe("bst");
  });

  test("the empty state's example buttons come from the product's example list, and an unknown example leads to them", async ({ page }) => {
    await openEmptyPage(page);
    const buttonKeys = await page.locator("[data-example]").evaluateAll((buttons) => buttons.map((b) => b.getAttribute("data-example")));
    const manifestKeys = await page.evaluate(() => window.DiyaGlExamples[window.DiyaGlPage.manifest.id].map((e) => e.key));
    expect(buttonKeys).toEqual(manifestKeys);

    await page.goto(bstUrl("?example=nope"), { waitUntil: "domcontentloaded" });
    const message = page.locator("#empty-state-message");
    await expect(message).toHaveClass(/upload-error/);
    await expect(message).toHaveText('There is no example named "nope". Choose one from the list below.');
  });

  test("the new-book form renders the manifest's fields and builds a book of the manifest's product", async ({ page }) => {
    await openEmptyPage(page);
    await page.locator("#new-book-btn").click();
    await expect(page.locator("#new-book-form")).toBeVisible();

    const fields = await page.evaluate(() =>
      window.DiyaGlPage.manifest.newBook.fields.filter((f) => !f.kind).map((f) => ({ id: f.id, label: f.label, name: f.name })),
    );
    const inputIds = await page.locator("#new-book-form input").evaluateAll((inputs) => inputs.map((input) => input.id));
    expect(inputIds).toEqual(fields.map((f) => f.id));
    for (const field of fields) {
      await expect(page.locator(`#new-book-form label[for="${field.id}"]`)).toHaveText(field.label);
    }

    await page.locator("#new-book-name").fill("Acorn Trading");
    await page.locator("#new-book-year-end").fill("2026-03-31");
    await page.getByRole("button", { name: "Create book" }).click();
    await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });

    const built = await page.evaluate(() => ({
      product: window.DIYA_GL_SNAPSHOT.book.entityInformation["diya-gl:product"],
      schemaName: window.DiyaGlPage.manifest.schemaName,
      name: window.DIYA_GL_SNAPSHOT.book.entityInformation.organizationIdentifier,
    }));
    expect(built.product).toBe(built.schemaName);
    expect(built.name).toBe("Acorn Trading");
  });

  test("rkFor gives every CELL_MAP row the cell key and the section key S2 prints", async ({ page }) => {
    await openLoadedBook(page);
    const s2Keys = new Set(s2("examples/precision-code-ltd/bst").keys());

    const derived = await page.evaluate(
      (rows) =>
        rows.map(([sheet, cell]) => {
          // rkFor returns the attribute as markup, so it is read back off an
          // element the way a view's own figure carries it.
          const holder = document.createElement("span");
          holder.innerHTML = "<i" + window.DiyaGlPage.helpers.rkFor(sheet, cell) + "></i>";
          const raw = holder.firstChild.getAttribute("data-r-key");
          return { sheet, cell, keys: raw ? raw.split(" || ") : [] };
        }),
      CELL_MAP.map((row) => [row[0], row[1]]),
    );

    // Every row derives two keys, the cell key first.
    const derivedSections = new Set();
    let cellsInS2 = 0;
    for (const { sheet, cell, keys } of derived) {
      expect(keys, `${sheet}!${cell}`).toHaveLength(2);
      expect(keys[0]).toBe(`cell/${sheet}!${cell}`);
      expect(keys[1].startsWith("section/")).toBe(true);
      // S2 prints a row only when the cell has a value; where it does, the
      // row's section key must be the one S2 gives it.
      if (s2Keys.has(keys[0])) {
        cellsInS2++;
        expect(s2Keys.has(keys[1]), `${sheet}!${cell} -> ${keys[1]}`).toBe(true);
        derivedSections.add(keys[1]);
      }
    }
    expect(cellsInS2).toBeGreaterThan(100);

    // And S2's CELL_MAP-backed section keys are exactly the ones rkFor
    // derives: nothing S2 prints from CELL_MAP goes unkeyed.
    const s2Sections = [...s2Keys].filter((key) => key.startsWith("section/") && !key.startsWith(PROFIT_BRIDGE_SECTION));
    expect([...derivedSections].sort()).toEqual(s2Sections.sort());

    // A cell CELL_MAP does not name gives no key at all.
    expect(await page.evaluate(() => window.DiyaGlPage.helpers.rkFor("Profit & Loss Acc", "Z99"))).toBe("");
  });

  test("a manifest view without a renderer is refused at mount", async ({ page }) => {
    await openLoadedBook(page);
    const outcome = await page.evaluate(() =>
      window.DiyaGlPage.mount({ id: "broken", views: [{ id: "x", label: "X" }] }).then(
        () => ({ rejected: false }),
        (error) => ({ rejected: true, message: error.message, stillMounted: window.DiyaGlPage.manifest.id }),
      ),
    );
    expect(outcome.rejected).toBe(true);
    expect(outcome.message).toContain('"x"');
    expect(outcome.stillMounted).toBe("bst");
    await expect(page.locator(".tab-btn[data-view]")).toHaveCount(12);
  });

  test("loadManifest rejects for a product the site has no manifest for", async ({ page }) => {
    await openEmptyPage(page);
    const outcome = await page.evaluate(() =>
      window.DiyaGlPage.loadManifest("nope").then(
        () => ({ rejected: false }),
        (error) => ({ rejected: true, message: error.message }),
      ),
    );
    expect(outcome.rejected).toBe(true);
    expect(outcome.message).toContain("products/nope.js");
    expect(await page.evaluate(() => window.DiyaGlPage.manifest.id)).toBe("bst");
  });

  test("the headlines strip is fed the snapshot's own report", async ({ page }) => {
    await openLoadedBook(page);
    const fromReport = await page.evaluate(() => {
      const snapshot = window.DIYA_GL_SNAPSHOT;
      const headlines = snapshot.context.engine.headlinesFromReport(snapshot.report, snapshot.context.productMod.HEADLINES);
      return headlines.tiles.turnover.value;
    });
    await openView(page, "summary");
    const tile = parseMoney(await page.locator('[data-r-key="headline/turnover"]').textContent());
    expect(tile).toBe(fromReport);
    expect(fromReport).toBeGreaterThan(0);
  });

  for (const width of [1440, 390]) {
    test(`the Summary of a new book opens its first month, at ${width} wide`, async ({ page }) => {
      await openEmptyPage(page);
      await page.setViewportSize({ width, height: 900 });
      await page.locator("#new-book-btn").click();
      await page.locator("#new-book-name").fill("Acorn Trading");
      await page.locator("#new-book-year-end").fill("2026-03-31");
      await page.getByRole("button", { name: "Create book" }).click();
      await expect(page.locator("#app-title")).toContainText("Acorn Trading", { timeout: 30_000 });
      await openView(page, "summary");
      await expect(page.getByRole("heading", { name: "No entries yet" })).toBeVisible();
      await page.locator("[data-open-first-month]").click();
      await expect(page.locator('.tab-btn[aria-current="page"]')).toHaveAttribute("data-view", "year");
      const month = width === 390 ? '[data-month-card="2025-04"] > .month-card-head' : '.year-row[data-month="2025-04"]';
      await expect(page.locator(month)).toHaveAttribute("aria-expanded", "true");
      await expect(page.locator(month)).toBeFocused();
    });
  }
});

test.describe("DIYA-GL books shell — the Book tab holds the book's own actions", () => {
  test("no product page links out to the download page or carries New, Save or a bottom action bar", async ({ page }) => {
    for (const file of ["bst.html", "se.html", "ltd.html", "taxi.html", "index.html"]) {
      await page.goto(`${baseUrl}/${file}`, { waitUntil: "domcontentloaded" });
      await expect(page.locator(".app-topbar .app-mark")).toBeVisible();
      await expect(page.locator(".app-back")).toHaveCount(0);
      await expect(page.locator('a[href*="download.html"]')).toHaveCount(0);
      await expect(page.locator("#new-btn, #save-btn, #account-btn, #mobile-action-bar")).toHaveCount(0);
    }
  });

  test("the Book tab opens another book in place of the one loaded", async ({ page }) => {
    await openLoadedBook(page);
    await openView(page, "book");
    const open = page.locator("#view-root .book-open");
    await expect(open.locator('label[for="file-picker"]')).toHaveText("Choose a file");
    await expect(open.getByRole("button", { name: "Start a new book" })).toBeVisible();
    await expect(page.locator("#view-root .saved-books")).toHaveCount(0);

    const other = open.locator("[data-example]").nth(1);
    const otherKey = await other.getAttribute("data-example");
    await other.click();
    await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });
    expect(new URL(page.url()).searchParams.get("example")).toBe(otherKey);
  });

  test("the address bar names the example only while the book is still that example", async ({ page }) => {
    await openLoadedBook(page);
    expect(new URL(page.url()).searchParams.get("example")).toBe(EXAMPLE_KEY);

    await openView(page, "business-details");
    expect(new URL(page.url()).searchParams.get("view")).toBe("business-details");

    const name = page.locator('[data-book-field="organizationIdentifier"]');
    await name.fill("Precision Code Trading Ltd");
    await name.press("Enter");
    await expect(page.locator("#app-title")).toContainText("Precision Code Trading Ltd");

    // The link would fetch the example, and the screen is no longer it.
    const changed = new URL(page.url()).searchParams;
    expect(changed.has("example")).toBe(false);
    expect(changed.get("open")).toBe(await page.evaluate(() => window.DiyaGlPage.bookId));

    await undo(page);
    await expect(page.locator("#app-title")).not.toContainText("Ltd");
    expect(new URL(page.url()).searchParams.get("example")).toBe(EXAMPLE_KEY);
  });

  test("the header and the Book tab", async ({ page }) => {
    await openLoadedBook(page);
    const toast = page.locator("#toast");
    await expect(toast).not.toHaveClass(/is-visible/, { timeout: 15_000 });
    await page.locator(".app-topbar").screenshot({ path: path.join(screenshotsDir, "ui-1-header-desktop.png") });
    await openView(page, "book");
    await page.screenshot({ path: path.join(screenshotsDir, "ui-1-book-tab-desktop.png"), fullPage: true });

    await page.setViewportSize(MOBILE_PORTRAIT);
    await page.screenshot({ path: path.join(screenshotsDir, "ui-1-book-tab-mobile.png") });
  });
});

test.describe("DIYA-GL books shell — cross-product contrast, layout and touch-target fixes", () => {
  function relativeLuminance([r, g, b]) {
    const channel = (v) => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
  }
  function contrastRatio(a, b) {
    const l1 = relativeLuminance(a) + 0.05;
    const l2 = relativeLuminance(b) + 0.05;
    return l1 > l2 ? l1 / l2 : l2 / l1;
  }

  test(".btn:hover keeps 4.5:1 text contrast against its tint fill, on every product page", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    for (const file of ["bst.html", "se.html", "ltd.html", "taxi.html"]) {
      await page.goto(`${baseUrl}/${file}`, { waitUntil: "domcontentloaded" });
      const btn = page.locator("#new-book-btn");
      await expect(btn, file).toBeVisible();
      await btn.hover();
      const colors = await btn.evaluate((el) => {
        const cs = getComputedStyle(el);
        const rgb = (text) =>
          text
            .match(/[\d.]+/g)
            .slice(0, 3)
            .map(Number);
        return { fg: rgb(cs.color), bg: rgb(cs.backgroundColor) };
      });
      expect(contrastRatio(colors.fg, colors.bg), `${file}: ${colors.fg.join(",")} on ${colors.bg.join(",")}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  test("a 390px form row wraps the label full width instead of squeezing it beside the money box, on SA103S, SA103F and CT600", async ({
    page,
  }) => {
    await page.setViewportSize(MOBILE_PORTRAIT);
    const cases = [
      { file: "bst.html", example: "bst-scenario-basic", view: "sa103s" },
      { file: "se.html", example: "se-scenario-advanced", view: "sa103f" },
      { file: "ltd.html", example: "ltd-scenario-full", view: "ct600" },
    ];
    for (const c of cases) {
      await page.goto(`${baseUrl}/${c.file}?example=${c.example}`, { waitUntil: "domcontentloaded" });
      await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });
      await openView(page, c.view);
      await expect(page.locator(".form-row").first()).toBeAttached();
      const rows = await page.locator(".form-row").evaluateAll((rowEls) =>
        rowEls.map((row) => {
          const label = row.querySelector(".form-row-label");
          if (!label) return null;
          const lineHeight = parseFloat(getComputedStyle(label).lineHeight);
          return {
            width: label.getBoundingClientRect().width,
            lines: Math.round(label.getBoundingClientRect().height / lineHeight),
            rowRight: row.getBoundingClientRect().right,
          };
        }),
      );
      const withLabel = rows.filter(Boolean);
      // Every row's label gets the row's full width, not the ~130px column
      // that forced the longest labels to five lines, and the row never
      // pushes the money box past the viewport.
      for (const row of withLabel) {
        expect(row.width, `${c.file} ${c.view}`).toBeGreaterThan(240);
        expect(row.rowRight, `${c.file} ${c.view}`).toBeLessThanOrEqual(MOBILE_PORTRAIT.width);
      }
      // The turnover row is the note's own example: at the full label width
      // its text wraps to at most two lines, not five.
      expect(withLabel[0].lines, `${c.file} ${c.view} first row`).toBeLessThanOrEqual(2);
    }
    await page
      .locator(".form-section")
      .first()
      .screenshot({ path: path.join(screenshotsDir, "ui-2-form-row-390-after.png") });
  });

  async function entriesColumnsGeometry(page, file, example) {
    await page.goto(`${baseUrl}/${file}?example=${example}`, { waitUntil: "domcontentloaded" });
    await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });
    const toggle = page.locator("#entries-toggle");
    if ((await toggle.count()) === 0) {
      await page.locator(".year-table tbody tr.year-row").first().click();
    }
    await expect(toggle).toBeAttached();
    if ((await toggle.innerText()).includes("Show entries")) {
      await toggle.click();
    }
    return page.locator(".entries-columns").evaluate((el) => ({
      children: el.children.length,
      tracks: getComputedStyle(el).gridTemplateColumns.trim().split(/\s+/).length,
    }));
  }

  test("every journal takes the whole row, one or two of them", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const se = await entriesColumnsGeometry(page, "se.html", "se-scenario-advanced");
    expect(se.children, "SE shows one of its five journals at a time").toBe(1);
    expect(se.tracks, "a single journal takes the whole row").toBe(1);

    const bst = await entriesColumnsGeometry(page, "bst.html", "bst-scenario-basic");
    expect(bst.children, "BST's two journals both show").toBe(2);
    expect(bst.tracks, "each journal takes the whole row").toBe(1);
  });

  test.describe("coarse pointer", () => {
    test.use({ hasTouch: true });

    test("under-44px controls reach 44px at a coarse pointer", async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`${baseUrl}/bst.html?example=${EXAMPLE_KEY}`, { waitUntil: "domcontentloaded" });
      await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });

      const selectorsByView = {
        year: [".year-row", ".all-categories-toggle"],
        checks: [".checks-passing > details > summary"],
        summary: [".headline-legend-item", ".headline-table-toggle"],
      };
      for (const [viewId, selector] of Object.entries(selectorsByView).flatMap(([view, list]) => list.map((item) => [view, item]))) {
        await openView(page, viewId);
        const el = page.locator(selector).first();
        await expect(el, selector).toBeAttached();
        const height = await el.evaluate((node) => node.getBoundingClientRect().height);
        expect(height, selector).toBeGreaterThanOrEqual(44);
      }
    });
  });

  test("a fine pointer keeps the smaller desktop sizes the coarse-pointer media query never touches", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${baseUrl}/bst.html?example=${EXAMPLE_KEY}`, { waitUntil: "domcontentloaded" });
    await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });
    const height = await page
      .locator(".year-row")
      .first()
      .evaluate((el) => el.getBoundingClientRect().height);
    expect(height).toBeLessThan(44);
  });
});

const fileMenu = (page) => page.locator("#file-menu");
const saveStatus = (page) => page.locator("#save-status");
const focusedText = (page) => page.evaluate(() => document.activeElement.textContent.trim());

async function createBook(page) {
  await openEmptyPage(page);
  await page.locator("#new-book-btn").click();
  await page.locator("#new-book-name").fill("Acorn Trading");
  await page.locator("#new-book-year-end").fill("2026-03-31");
  await page.getByRole("button", { name: "Create book" }).click();
  await expect(page.locator("#app-title")).toContainText("Acorn Trading", { timeout: 30_000 });
}

async function removeFirstLine(page) {
  await page.evaluate(() => window.DiyaGlPage.setLines(window.DiyaGlPage.currentBook().lines.slice(1), "remove the first line"));
}
const lineCount = (page) => page.evaluate(() => window.DiyaGlPage.currentBook().lines.length);

test.describe("DIYA-GL books shell — the File menu", () => {
  test("works by keyboard: Down opens it at its first item, arrows go round, and Escape gives the focus back", async ({ page }) => {
    await openLoadedBook(page);
    await page.locator("#file-menu-btn").focus();
    await page.keyboard.press("ArrowDown");
    await expect(fileMenu(page)).toBeVisible();
    await expect(page.locator("#file-menu-btn")).toHaveAttribute("aria-expanded", "true");
    expect(await focusedText(page)).toBe("New");
    await page.keyboard.press("ArrowUp");
    expect(await focusedText(page)).toBe("Use it offline");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    expect(await focusedText(page)).toBe("Open");
    await page.keyboard.press("End");
    expect(await focusedText(page)).toBe("Use it offline");
    await page.keyboard.press("Home");
    expect(await focusedText(page)).toBe("New");
    await page.keyboard.press("Escape");
    await expect(fileMenu(page)).toBeHidden();
    await expect(page.locator("#file-menu-btn")).toBeFocused();
    await expect(page.locator("#file-menu-btn")).toHaveAttribute("aria-expanded", "false");
  });

  test("a press elsewhere closes it, and so does opening a group of views", async ({ page }) => {
    await openLoadedBook(page);
    await page.locator("#file-menu-btn").click();
    await page.locator("#view-root h2").click();
    await expect(fileMenu(page)).toBeHidden();
    await page.locator("#file-menu-btn").click();
    await page.locator(groupOf("business-details")).click();
    await expect(fileMenu(page)).toBeHidden();
    await expect(page.locator('.tab-btn[data-view="business-details"]')).toBeVisible();
  });

  test("each item goes to its own part of the page, with the book still open", async ({ page }) => {
    await openLoadedBook(page);
    const pick = async (name) => {
      await page.locator("#file-menu-btn").click();
      await fileMenu(page).getByText(name, { exact: true }).click();
    };
    await pick("Download a copy");
    await expect(page.locator("#book-downloads-heading")).toBeFocused();
    await pick("Open");
    await expect(page.locator("#start-open-heading")).toBeFocused();
    await pick("Use it offline");
    await expect(page.locator("#start-offline")).toHaveAttribute("open", "");
    await pick("New");
    await expect(page.locator('#view-root [name="business-kind"], #view-root #new-book-name').first()).toBeVisible();
    await expect(page.locator("#app-title")).toContainText("Precision Code Trading");
  });

  test("the start page's menu offers no download", async ({ page }) => {
    await openEmptyPage(page);
    await page.locator("#file-menu-btn").click();
    await expect(fileMenu(page).locator(".menu-item")).toHaveText(["New", "Open", "Use it offline"]);
    await expect(saveStatus(page)).toHaveText("");
  });

  test("under Submit's /accounting/ it links to the person's DIYA-GL books", async ({ page, context }) => {
    const submit = await startEmbeddedServer();
    await signInToSubmit(context);
    await page.goto(`${submit.accountingUrl}/bst.html?example=${EXAMPLE_KEY}`, { waitUntil: "domcontentloaded" });
    await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });
    await page.locator("#file-menu-btn").click();
    await expect(fileMenu(page).getByRole("link", { name: "Your DIYA-GL books" })).toHaveAttribute("href", /\/accounting\/$/);
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `${width} wide`).toBe(width);
    }
    await submit.close();
  });
});

async function expectFrameFitsAndPasses(page, site) {
  await page.goto(`${site}/ltd.html?example=ltd-scenario-full`, { waitUntil: "domcontentloaded" });
  await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });
  await removeFirstLine(page);
  await expect(saveStatus(page)).toHaveText(/^Saved/);
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    for (const opener of ["#file-menu-btn", groupOf("ct600")]) {
      await page.locator(opener).click();
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `${opener} at ${width}`).toBe(width);
      const results = await new AxeBuilder({ page }).include(".app-topbar").include("#sheet-tabs").analyze();
      expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
      await page.keyboard.press("Escape");
    }
  }
}

test.describe("DIYA-GL books shell — a view that reads as a form", () => {
  const FORMS = {
    ltd: ["ltd-scenario-full", ["business-details", "admin", "accounts", "corporation-tax", "ct600", "vat-returns", "payroll"]],
    se: ["se-scenario-advanced", ["business-details", "admin", "vat", "income-tax", "sa103s", "sa103f", "quarterly", "payroll"]],
    bst: ["bst-scenario-basic", ["business-details", "admin", "income-tax", "sa103s"]],
    taxi: ["taxi-scenario-basic", ["business-details", "admin", "tax-computation", "sa103s", "quarterly"]],
  };
  for (const [product, [example, views]] of Object.entries(FORMS)) {
    test(`stands in the middle of the app with its parts one width, on ${product}`, async ({ page }) => {
      await page.goto(`${baseUrl}/${product}.html?example=${example}`, { waitUntil: "domcontentloaded" });
      await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });
      for (const width of [1920, 1280, 768, 390]) {
        await page.setViewportSize({ width, height: 900 });
        for (const view of views) {
          await openView(page, view);
          await expect(page.locator("#view-root .panel-card, #view-root .form-render, #view-root table").first()).toBeVisible();
          const name = `${view} at ${width}`;
          const at = await page.locator("#view-root").evaluate((root) => {
            const sides = (node) => [node.getBoundingClientRect().left, node.getBoundingClientRect().right];
            const cards = [...root.querySelectorAll(":scope > .form-render, :scope > .panel-card")].map(sides);
            return { root: sides(root), cards, app: sides(document.getElementById("app")) };
          });
          expect(at.root[0] - at.app[0], name).toBeCloseTo(at.app[1] - at.root[1], 0);
          for (const [left, right] of at.cards) expect([left, right], name).toEqual([at.root[0] + 16, at.root[1] - 16]);
          const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
          expect(sideways, name).toBeLessThanOrEqual(0);
        }
      }
      await page.setViewportSize({ width: 1920, height: 900 });
      await openView(page, "year");
      expect((await page.locator("#view-root").boundingBox()).width).toBe(1920);
    });
  }
});

test.describe("DIYA-GL books shell — the header", () => {
  test("a group's views open by keyboard, and the focus stays on the group", async ({ page }) => {
    await openLoadedBook(page);
    await page.locator(groupOf("sa103s")).focus();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await expect(page.locator('.tab-btn[data-view="sa103s"]')).toHaveAttribute("aria-current", "page");
    expect(new URL(page.url()).searchParams.get("view")).toBe("sa103s");
    await expect(page.locator(groupOf("sa103s"))).toBeFocused();
    await expect(await showTab(page, "sa103s")).toHaveAttribute("href", /view=sa103s/);
  });

  test("the save status names an example, then the time of the save of a change", async ({ page }) => {
    await openLoadedBook(page);
    await expect(saveStatus(page)).toHaveText("Example, not saved");
    await removeFirstLine(page);
    await expect(saveStatus(page)).toHaveText(/^Saved in this browser \d\d:\d\d$/);
  });

  test("a book that this browser cannot keep says so, and the words lead to the download", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, "indexedDB", { configurable: true, get: () => undefined });
    });
    await createBook(page);
    await expect(saveStatus(page)).toHaveText("Not saved: download a copy");
    await saveStatus(page).getByRole("button").click();
    await expect(page.locator("#book-downloads-heading")).toBeFocused();
  });

  test("Redo puts back what Undo took away, by button and by key, until the next change", async ({ page }) => {
    await openLoadedBook(page);
    const before = await lineCount(page);
    await removeFirstLine(page);
    await expect(page.locator("#redo-btn")).toBeHidden();
    await page.locator("#undo-btn").click();
    await expect.poll(() => lineCount(page)).toBe(before);
    await expect(page.locator("#undo-btn")).toBeHidden();
    await expect(page.locator("#redo-btn")).toBeFocused();
    await page.locator("#redo-btn").click();
    await expect.poll(() => lineCount(page)).toBe(before - 1);
    await expect(page.locator("#toast")).toContainText("Redid: remove the first line.");
    await expect(page.locator("#undo-btn")).toBeFocused();

    await page.keyboard.press("Control+z");
    await expect.poll(() => lineCount(page)).toBe(before);
    await page.keyboard.press("Control+Shift+Z");
    await expect.poll(() => lineCount(page)).toBe(before - 1);
    await page.keyboard.press("Control+z");
    await expect(page.locator("#redo-btn")).toBeVisible();
    await removeFirstLine(page);
    await expect(page.locator("#redo-btn")).toBeHidden();
  });

  test("Help in the bar and in the footer opens the manual of the product on screen", async ({ page }) => {
    const hrefs = () => page.locator("[data-help-link]").evaluateAll((links) => links.map((link) => link.getAttribute("href")));
    const guide = (name) => Array(2).fill(`https://spreadsheets.diyaccounting.co.uk/guides/${name}.html`);
    for (const product of ["bst", "se", "taxi", "ltd"]) {
      await page.goto(`${baseUrl}/${product}.html`, { waitUntil: "domcontentloaded" });
      await expect(page.locator(".empty-state")).toBeVisible();
      expect(await hrefs()).toEqual(guide(product));
    }
    await page.goto(`${baseUrl}/index.html`, { waitUntil: "domcontentloaded" });
    await expect(page.locator(".empty-state")).toBeVisible();
    expect(await hrefs()).toEqual(guide("index"));
    await page.goto(`${baseUrl}/index.html?example=taxi-scenario-basic`, { waitUntil: "domcontentloaded" });
    await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });
    expect(await hrefs()).toEqual(guide("taxi"));
  });

  test("an opened workbook says where its changes go, until the note is closed", async ({ page }) => {
    await openEmptyPage(page);
    await page.locator("#file-picker").setInputFiles(path.join(process.cwd(), "examples/bst-latest/GB_Accounts_Basic_Sole_Trader.xlsx"));
    await expect(page.locator("#workbook-note")).toContainText("Changes stay in this book; download a copy to get a workbook.", {
      timeout: 60_000,
    });
    await openView(page, "stock");
    await page.getByRole("button", { name: "Close this note" }).click();
    await openView(page, "year");
    await expect(page.locator("#workbook-note")).toHaveCount(0);
  });

  test("a package's button shows the work and takes no second press until the download is made", async ({ page, context }) => {
    const submit = await startEmbeddedServer();
    await signInToSubmit(context);
    await page.goto(`${submit.accountingUrl}/bst.html?example=${EXAMPLE_KEY}`, { waitUntil: "domcontentloaded" });
    await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });
    let downloads = 0;
    page.on("download", () => (downloads += 1));
    await openView(page, "book");
    const button = page.locator('[data-download="package"]');
    // The two presses and the reading happen in one task, before the package can be made.
    const during = await button.evaluate((el) => {
      el.click();
      el.click();
      return { off: el.getAttribute("aria-disabled"), text: el.textContent };
    });
    expect(during).toEqual({ off: "true", text: "Making the spreadsheet package\u2026 0s" });
    await expect(button).toHaveText("Spreadsheet package (.zip)", { timeout: 60_000 });
    await expect(button).not.toHaveAttribute("aria-disabled", /.*/);
    await expect.poll(() => downloads).toBe(1);
    await submit.close();
  });

  for (const colorScheme of ["light", "dark"]) {
    test(`the header and its open menus pass axe and fit the page at 1440, 390 and 320 wide, ${colorScheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      await expectFrameFitsAndPasses(page, baseUrl);
    });

    test(`under Submit's /accounting/ the header and its open menus pass axe and fit the page, ${colorScheme}`, async ({
      page,
      context,
    }) => {
      const submit = await startEmbeddedServer();
      await signInToSubmit(context);
      await page.emulateMedia({ colorScheme });
      await expectFrameFitsAndPasses(page, submit.accountingUrl);
      await submit.close();
    });
  }
});
