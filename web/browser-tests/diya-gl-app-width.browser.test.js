// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-app-width.browser.test.js
//
// Where the year is one table and where it is month cards. The width of the app decides, whichever
// way a screen is held: the table wherever it fits with no sideways scroll, an open month's lines
// in it, and cards below that. A line is added at each width, in each product. Under Submit the app
// is narrower than the window, and the same rule reads the app.

import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import path from "node:path";
import { startEmbeddedServer, startStaticServer } from "./serve.js";
import { signInToSubmit } from "./submit-session.js";

const CARDS_UNDER = 720;
const WIDTHS = [1280, 935, 801, 768, 600, 390, 320];
const BOOKS = {
  bst: { example: "bst-scenario-basic", month: "2025-05", journals: [null] },
  se: { example: "se-scenario-advanced", month: "2025-05", journals: ["sales", "purchases", "bank", "cash", "payroll"] },
  taxi: { example: "taxi-scenario-basic", month: "2025-05", journals: [null] },
  ltd: { example: "ltd-scenario-full", month: "2025-05", journals: ["sales", "purchases", "bank", "payroll"] },
};

let site;
let submit;
test.beforeAll(async () => {
  site = await startStaticServer(
    path.join(process.cwd(), "web/diya-gl.co.uk/public"),
    path.join(process.cwd(), "infra/main/resources/diya-gl-security-headers.json"),
  );
  submit = await startEmbeddedServer();
});
test.afterAll(async () => {
  await Promise.all([site.close(), submit.close()]);
});
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("consent.analytics", "declined"));
});

async function openMonth(page, base, product) {
  const { example, month } = BOOKS[product];
  await page.goto(`${base}/${product}.html?example=${example}&view=year&month=${month}`, { waitUntil: "domcontentloaded" });
  await expect(page.locator(".month-detail").first()).toBeAttached({ timeout: 30_000 });
}

const layout = async (page) => {
  const [table, cards] = [page.locator(".year-table-scroll"), page.locator(".month-cards")];
  await expect(table.or(cards).filter({ visible: true })).toHaveCount(1);
  return (await table.isVisible()) ? "table" : "cards";
};

// Each part of the page that has more across than it shows, the page itself among them.
const sidewaysScrolls = (page) =>
  page.evaluate(() =>
    [document.documentElement, ...document.querySelectorAll("#view-root *")]
      .filter((part) => part === document.documentElement || /auto|scroll/.test(getComputedStyle(part).overflowX))
      .filter((part) => part.scrollWidth > part.clientWidth + 1)
      .map((part) => `${part.className || part.tagName} ${part.clientWidth} < ${part.scrollWidth}`),
  );

const lineCount = (page) => page.evaluate(() => window.DiyaGlPage.currentBook().lines.length);

async function addPurchase(page, name) {
  const count = await lineCount(page);
  if ((await layout(page)) === "cards") {
    await page.getByRole("button", { name: "Add a line" }).click();
    const goesIn = page.locator(".line-sheet [data-sheet-journal]");
    if (await goesIn.count()) await goesIn.selectOption("purchases");
  } else if (await page.locator('[data-journal-switch="purchases"]').count()) {
    await page.locator('[data-journal-switch="purchases"]').click();
  }
  const row = page.locator(".entry-add-row").filter({ visible: true }).last();
  await row.locator('[data-add-field="detail"]').fill(name);
  await row.locator('[data-add-field="amount"], [data-add-field="gross"]').first().fill("12.00");
  await row.locator("[data-add-entry]").click();
  await expect.poll(() => lineCount(page)).toBe(count + 1);
  const shown = page.locator(`.entries-table[data-journal="purchases"] input[value="${name}"], .line-press:has-text("${name}")`);
  await expect(shown.first()).toBeAttached();
}

for (const product of Object.keys(BOOKS)) {
  test(`${product}: the year is a table where it fits and cards below, either way up, and takes a line at each width`, async ({ page }) => {
    test.setTimeout(240_000);
    for (const width of WIDTHS) {
      for (const height of [width + 300, Math.max(300, Math.round(width * 0.6))]) {
        await page.setViewportSize({ width, height });
        await openMonth(page, site.baseUrl, product);
        const name = `${width} by ${height}`;
        expect(await layout(page), name).toBe(width < CARDS_UNDER ? "cards" : "table");
        for (const journal of BOOKS[product].journals) {
          if (journal) await page.locator(`[data-journal-switch="${journal}"]`).click();
          expect(await sidewaysScrolls(page), `${journal} at ${name}`).toEqual([]);
        }
        await addPurchase(page, `Added at ${width} ${height > width ? "upright" : "sideways"}`);
      }
    }
  });
}

for (const [product, journal] of [
  ["bst", "sales"],
  ["ltd", "sales"],
]) {
  test(`${product}: a line's name reads in full from the width of Submit's column up`, async ({ page }) => {
    await openMonth(page, site.baseUrl, product);
    const names = page.locator(`.entries-table[data-journal="${journal}"] tr.entry-row .entry-detail`);
    for (const width of [768, 801, 820, 860, 899, 900, 1199, 1200, 1240, 1279, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(names.first()).toBeVisible();
      const cut = await names.evaluateAll((all) => all.filter((name) => name.scrollWidth > name.clientWidth + 1).map((name) => name.value));
      expect(cut, `at ${width}`).toEqual([]);
      expect(await sidewaysScrolls(page), `at ${width}`).toEqual([]);
    }
  });
}

test("a tablet that turns keeps the layout while the app keeps its width, and Expand can change it", async ({ page, context }) => {
  await signInToSubmit(context);
  // Submit's gutters take 32px of the window, and the column stops at 768px.
  for (const [window, app, expected] of [
    [1366, 768, "table"],
    [1024, 768, "table"],
    [768, 736, "table"],
    [752, 720, "table"],
    [751, 719, "cards"],
  ]) {
    for (const height of [1366, 640]) {
      await page.setViewportSize({ width: window, height });
      await openMonth(page, submit.accountingUrl, "ltd");
      expect((await page.locator("#app").boundingBox()).width).toBe(app);
      expect(await layout(page), `a window of ${window} by ${height}`).toBe(expected);
      expect(await sidewaysScrolls(page), `a window of ${window} by ${height}`).toEqual([]);
    }
  }
  await page.getByRole("button", { name: "Expand to the page's full width" }).click();
  await expect(page.locator(".year-table-scroll")).toBeVisible();
  await expect(page.locator(".month-detail table.entries-table")).toBeVisible();
  await page.getByRole("button", { name: "Reduce to the page's column" }).click();
  await expect(page.locator(".month-cards")).toBeVisible();
});

for (const colorScheme of ["light", "dark"]) {
  test(`lines on two rows stay a table to a screen reader, tab in the order they read, and pass axe, ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await page.setViewportSize({ width: 768, height: 1000 });
    await openMonth(page, site.baseUrl, "ltd");
    const table = page.getByRole("table", { name: "Sales" });
    await expect(table.getByRole("columnheader", { name: "VAT code" })).toBeVisible();
    const row = table.locator("tr.entry-row").first();
    await expect(row.getByRole("cell")).toHaveCount(9);
    const places = await row.getByRole("cell").evaluateAll((cells) =>
      cells.map((cell) => {
        const box = cell.getBoundingClientRect();
        return [Math.round((box.top + box.bottom) / 2 / 20), Math.round(box.left)];
      }),
    );
    const inReadingOrder = [...places].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    expect(places).toEqual(inReadingOrder);
    for (const journal of BOOKS.ltd.journals) {
      await page.locator(`[data-journal-switch="${journal}"]`).click();
      const { violations } = await new AxeBuilder({ page })
        .include(".month-detail")
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(
        violations.map((one) => `${one.id}: ${one.nodes[0].html}`),
        journal,
      ).toEqual([]);
    }
  });
}

test("the bank's receipts and payments by code stand one under the other in the column, and side by side when expanded", async ({
  page,
  context,
}) => {
  await signInToSubmit(context);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${submit.accountingUrl}/se.html?example=se-brickwork-pro-vat&view=bank`, { waitUntil: "domcontentloaded" });
  const cards = page.locator(".bank-codes > .panel-card");
  await expect(cards).toHaveCount(2, { timeout: 30_000 });
  const lefts = () => cards.evaluateAll((all) => all.map((card) => Math.round(card.getBoundingClientRect().left)));
  const [receipts, payments] = await lefts();
  expect(payments).toBe(receipts);
  await page.getByRole("button", { name: "Expand to the page's full width" }).click();
  await expect.poll(async () => ((all) => all[1] > all[0])(await lefts())).toBe(true);
});

test("at 320 in the column, a line's name breaks between words, and the search hint reads in full", async ({ page, context }) => {
  await signInToSubmit(context);
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto(`${submit.accountingUrl}/se.html?example=se-brickwork-pro-vat&view=year&month=2025-04`, {
    waitUntil: "domcontentloaded",
  });
  const names = page.locator(".line-press-name");
  await expect(names.first()).toHaveText("Acme Developments", { timeout: 30_000 });
  const broken = await names.evaluateAll((all) =>
    all.flatMap((name) =>
      [...name.textContent.matchAll(/\S+/g)]
        .filter((word) => {
          const range = document.createRange();
          range.setStart(name.firstChild, word.index);
          range.setEnd(name.firstChild, word.index + word[0].length);
          return range.getClientRects().length > 1;
        })
        .map((word) => word[0]),
    ),
  );
  expect(broken).toEqual([]);
  const [hint, room] = await page.locator("#line-search").evaluate((box) => {
    const style = getComputedStyle(box, "::placeholder");
    const pen = document.createElement("canvas").getContext("2d");
    pen.font = `${style.fontSize} ${style.fontFamily}`;
    const { paddingLeft, paddingRight } = getComputedStyle(box);
    return [pen.measureText(box.placeholder).width, box.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight)];
  });
  expect(hint).toBeLessThanOrEqual(room);
});

test("at 390, a payroll date stands on one line", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${site.baseUrl}/ltd.html?example=ltd-brickwork-pro-vat&view=payroll`, { waitUntil: "domcontentloaded" });
  const dates = page.locator("#view-root .ltd-payroll-scroll").first().locator("tbody td:nth-child(-n + 2)");
  await expect(dates.first()).toHaveText("30 Apr 2025", { timeout: 30_000 });
  const lines = await dates.evaluateAll((all) =>
    all.map((cell) => {
      const range = document.createRange();
      range.selectNodeContents(cell);
      return range.getClientRects().length;
    }),
  );
  expect(new Set(lines)).toEqual(new Set([1]));
});

test("in the column, a taxi week's name takes one line and its table stands clear of the purchases", async ({ page, context }) => {
  await signInToSubmit(context);
  await page.goto(`${submit.accountingUrl}/taxi.html?example=taxi-scenario-basic&view=year&month=2025-04`, {
    waitUntil: "domcontentloaded",
  });
  const weeks = page.locator("table.week-strip .week-row");
  await expect(weeks.first()).toBeVisible({ timeout: 30_000 });
  const heights = await weeks.evaluateAll((rows) => rows.map((row) => Math.round(row.getBoundingClientRect().height)));
  expect(new Set(heights).size, `rows of ${heights}`).toBe(1);
  const gap = await page.evaluate(() => {
    const strip = document.querySelector(".week-strip-scroll").getBoundingClientRect();
    return document.querySelector('.entries-table[data-journal="purchases"]').getBoundingClientRect().top - strip.bottom;
  });
  expect(gap).toBeGreaterThanOrEqual(16);
});
