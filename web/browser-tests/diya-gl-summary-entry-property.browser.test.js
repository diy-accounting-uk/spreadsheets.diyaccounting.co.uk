// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-summary-entry-property.browser.test.js
//
// The property quick entries (se.html and bst.html ?summary=uk-property and foreign-property): each
// opens only where Submit's public file names its kind, as do the new-book form's options and the
// filing buttons; the book kept gives the figures on the page and in the handoff; a trade in the
// same book stays as it was; and each screen passes axe at 1440, 390 and 320 wide in both schemes.

import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import fs from "node:fs";
import path from "node:path";
import { startStaticServer } from "./serve.js";
import { allowSubmit, submitTakes } from "./submit-answer.js";
import { captureOpenedWindows, openView, openedBy, readSaveLink } from "./diya-gl-views.js";
import { loadDiyaGlData } from "../../app/lib/diya-gl-loader.js";
import {
  deriveForeignPropertyPeriod,
  deriveItsaQuarterlyUpdate,
  deriveUkPropertyPeriod,
  validateBook,
  writeBookJson,
} from "../../app/lib/diya-gl-engine.js";

const publicDir = path.join(process.cwd(), "web/diya-gl.co.uk/public");
const screenshotsDir = path.join(process.cwd(), "reports/screenshots");
fs.mkdirSync(screenshotsDir, { recursive: true });
const SUBMIT = "https://submit.test.invalid";
const PRODUCTS = ["se", "bst"];
const KINDS = ["uk-property", "foreign-property"];
const address = (kind, to = "2026-07-05", taxYear = "2026-27") => `summary=${kind}&taxYear=${taxYear}&to=${to}`;

// A second visit would take the page from the service worker, past the policy that the test sets.
test.use({ serviceWorkers: "block" });

let site;
test.beforeAll(async () => {
  site = await startStaticServer(publicDir, path.join(process.cwd(), "infra/main/resources/diya-gl-security-headers.json"));
});
test.afterAll(async () => {
  await site.close();
});
test.beforeEach(async ({ page }) => {
  await captureOpenedWindows(page);
  await page.addInitScript((origin) => {
    localStorage.setItem("consent.analytics", "declined");
    window.DIYA_GL_SUBMIT_TEST_ORIGIN = origin;
  }, SUBMIT);
  await allowSubmit(page, site.baseUrl, SUBMIT);
  await submitTakes(page, SUBMIT, ["vat", "itsa-quarterly", ...KINDS]);
});

async function openEntry(page, product, query) {
  await page.goto(`${site.baseUrl}/${product}.html?${query}`, { waitUntil: "domcontentloaded" });
  await expect(page.locator("#summary-business")).toBeVisible({ timeout: 30_000 });
}

async function startBook(page) {
  await page.locator("#summary-name").fill("Priya Shah");
  await page.getByRole("button", { name: "Continue to the figures" }).click();
  await expect(page.locator("#summary-add-property")).toBeVisible({ timeout: 30_000 });
}

const figure = (page, id) => page.locator(`[data-figure="${id}"] dd`);

async function saveBook(page) {
  await page.getByRole("button", { name: "Save the book" }).click();
  await expect(page.locator("#summary-heading")).toHaveText("Saved in this browser", { timeout: 30_000 });
}

// The { book, lines } that the download's link carries to Submit's /accounting/, in entry order.
async function keptBook(page) {
  const href = await openedBy(page, () => page.getByRole("button", { name: "Download your DIYA-GL book (.zip)" }).click());
  const { book, lines } = readSaveLink(href).carried.book;
  return { book, lines: lines.toSorted((a, b) => a.entryNumber.localeCompare(b.entryNumber)) };
}

async function sentToSubmit(page) {
  const before = await page.evaluate(() => window.__opened.length);
  await page.getByRole("button", { name: "File with DIY Accounting Submit" }).click();
  await expect(page.locator("#summary-file-message")).toHaveText("Submit opened in a new tab with these figures.", { timeout: 30_000 });
  const url = await page.evaluate((index) => window.__opened[index], before);
  return { url: new URL(url), sent: JSON.parse(Buffer.from(new URL(url).hash.slice("#books=".length), "base64url").toString("utf8")) };
}

async function nameProperty(page, { name, country, id }) {
  await page.locator("#summary-p1-name").fill(name);
  await page.locator("#summary-p1-countryCode").selectOption({ label: country });
  if (id) await page.locator("#summary-p1-hmrcPropertyId").fill(id);
}

for (const product of PRODUCTS) {
  test(`${product}: UK property in three totals makes a book, whose figures are the page's and the ones Submit gets`, async ({ page }) => {
    await openEntry(page, product, address("uk-property"));
    await expect(page.locator("#app-title")).toHaveText("UK property quick entry");
    await startBook(page);
    await expect(page.locator("[data-summary-row]")).toHaveCount(3);
    await page.locator("#summary-income-0").fill("4500");
    await page.locator("#summary-expenses-0").fill("700");
    await page.locator("#summary-residential-0").fill("900");
    await expect(figure(page, "profit")).toHaveText("£3,800.00", { timeout: 30_000 });
    await expect(figure(page, "residential")).toHaveText("£900.00");
    await saveBook(page);
    await expect(figure(page, "profit")).toHaveText("£3,800.00", { timeout: 30_000 });
    const { book, lines } = await keptBook(page);
    expect(validateBook(book).errors).toEqual([]);
    expect(lines.map((line) => line.accountMainID)).toEqual([
      "uk-property-total-rent",
      "uk-property-expenses-as-one-total",
      "uk-property-residential-finance-costs",
    ]);
    const period = { periodStartDate: "2026-04-06", periodEndDate: "2026-07-05" };
    const { income, expenses } = deriveUkPropertyPeriod(book, lines, period);
    const { url, sent } = await sentToSubmit(page);
    expect(url.pathname).toBe("/hmrc/itsa/ukPropertyPeriod.html");
    expect(sent).toMatchObject({ kind: "uk-property", route: "summary-entry", product, period: { taxYear: "2026-27", ...period } });
    expect(sent.figures).toEqual({ income, expenses });
  });

  test(`${product}: property abroad goes by property, with HMRC's ID, and one kind of expenses for each`, async ({ page }) => {
    await openEntry(page, product, address("foreign-property"));
    await expect(page.locator("#app-title")).toHaveText("Foreign property quick entry");
    await startBook(page);
    await expect(page.getByRole("link", { name: "your Income Tax dashboard (opens in a new tab)" })).toBeVisible();
    await nameProperty(page, { name: "Gîte in Brittany", country: "France", id: "8e8b8450" });
    await page.locator("#summary-p1-income-0").fill("5000");
    await page.locator("#summary-p1-expenses-0").fill("1200");
    await page.getByRole("button", { name: "Add another property" }).click();
    await expect(page.locator("#summary-p2-name")).toBeFocused();
    await page.locator("#summary-p2-name").fill("Flat in Porto");
    await page.locator("#summary-p2-countryCode").selectOption({ label: "Portugal" });
    await page.locator("#summary-p2-income-0").fill("2000");
    await page.getByRole("button", { name: "Save the book" }).click();
    await expect(page.locator("#summary-errors")).toHaveText("Flat in Porto: enter the ID that HMRC gave the property, with no spaces.");
    await page.locator("#summary-p2-hmrcPropertyId").fill("c0ffee01");
    await expect(figure(page, "1-profit")).toHaveText("£2,000.00", { timeout: 30_000 });
    await page.getByLabel("By category").check();
    await expect(page.locator("#summary-p1-other-0")).toHaveValue("1200");
    await page.locator("#summary-p2-repairs-0").fill("150");
    await expect(figure(page, "0-profit")).toHaveText("£3,800.00", { timeout: 30_000 });
    await expect(figure(page, "1-profit")).toHaveText("£1,850.00");
    await saveBook(page);
    await expect(page.locator(".summary-main")).toContainText("holds the foreign property quarter 6 April 2026 to 5 July 2026.");
    const { book, lines } = await keptBook(page);
    expect(validateBook(book).errors).toEqual([]);
    expect(book["diya-gl:properties"].map((property) => [property.name, property.countryCode, property.hmrcPropertyId])).toEqual([
      ["Gîte in Brittany", "FRA", "8e8b8450"],
      ["Flat in Porto", "PRT", "c0ffee01"],
    ]);
    const { entryKey, entries } = deriveForeignPropertyPeriod(book, lines, { periodStartDate: "2026-04-06", periodEndDate: "2026-07-05" });
    const { url, sent } = await sentToSubmit(page);
    expect(url.pathname).toBe("/hmrc/itsa/foreignPropertyPeriod.html");
    expect(sent.figures).toEqual({ entryKey, entries });
  });

  test(`${product}: nothing shows where Submit names neither kind of property`, async ({ page }) => {
    await submitTakes(page, SUBMIT, ["vat"]);
    for (const kind of KINDS) {
      const asked = page.waitForResponse(`${SUBMIT}/diya-gl-filings.json`);
      await page.goto(`${site.baseUrl}/${product}.html?${address(kind)}`, { waitUntil: "domcontentloaded" });
      await asked;
      await expect(page.locator("#new-book-btn")).toBeVisible({ timeout: 30_000 });
      await expect(page.locator(".summary-entry")).toHaveCount(0);
    }
    await page.locator("#new-book-btn").click();
    await expect(page.locator("#new-book-name")).toBeVisible();
    await expect(page.locator("#new-book-form")).not.toContainText("property");
  });

  test(`${product}: the new-book form offers property accounts, and the book then has its filing buttons`, async ({ page }) => {
    await page.goto(`${site.baseUrl}/${product}.html`, { waitUntil: "domcontentloaded" });
    await page.locator("#new-book-btn").click();
    await page.getByLabel("I let property in the UK").check();
    await page.locator("#new-book-name").fill("Priya Shah");
    await page.locator("#new-book-year-end").fill("2027-04-05");
    await page.getByRole("button", { name: "Create book" }).click();
    await expect(page.locator("#app-title")).toContainText("Priya Shah", { timeout: 30_000 });
    await openView(page, "book");
    const filings = page.locator("#book-submit-place");
    await expect(filings).toContainText("UK property quarterly update", { timeout: 30_000 });
    await expect(filings).not.toContainText("foreign property");
    const href = await openedBy(page, () => page.locator('.book-downloads [data-download="diya-gl-zip"]').click());
    const { accounts } = readSaveLink(href).carried.book.book;
    expect(accounts.sales).toHaveProperty("uk-property-total-rent");
    expect(accounts.sales).not.toHaveProperty("foreign-property-rents-and-other-receipts");
  });
}

test("a property let with someone else has its own rent, and its expenses go once a year when the person says so", async ({ page }) => {
  await openEntry(page, "bst", address("uk-property", "2027-04-05"));
  await startBook(page);
  await page.getByRole("button", { name: "Add a property you let with someone else" }).click();
  await expect(page.locator("#summary-p2-name")).toBeFocused();
  await page.locator("#summary-p2-name").fill("Flat 2, Leeds");
  await expect(page.locator('[data-summary-row="p2-expenses"] input')).toHaveCount(4);
  await page.getByLabel("Once a year, with the update to 5 April").check();
  await expect(page.locator('[data-summary-row="p2-expenses"] input')).toHaveCount(1);
  await page.locator("#summary-p2-income-0").fill("1000");
  await page.locator("#summary-p2-expenses-3").fill("400");
  await expect(figure(page, "profit")).toHaveText("£600.00", { timeout: 30_000 });
  await saveBook(page);
  const { book, lines } = await keptBook(page);
  expect(book["diya-gl:properties"]).toEqual([
    { propertyRef: "uk-1", name: "Flat 2, Leeds", location: "uk", jointlyLet: true, expensesAtYearEnd: true },
  ]);
  expect(lines.map((line) => line["diya-gl:propertyRef"])).toEqual(["uk-1", "uk-1"]);

  await openEntry(page, "bst", address("uk-property", "2026-10-05"));
  await page.getByRole("button", { name: "Add to \u2018Priya Shah\u2019" }).click();
  await expect(page.locator("#summary-p1-name")).toHaveValue("Flat 2, Leeds", { timeout: 30_000 });
  await expect(page.locator("#summary-p1-income-0")).toHaveValue("1000.00");
  await expect(page.locator('[data-summary-row="p1-expenses"]')).toHaveCount(0);
  await expect(page.locator("#view-root")).toContainText("Its expenses go with the update to 5 April");
});

test("a property added by mistake is removed, and Rent a Room has a row when the person asks for it", async ({ page }) => {
  await openEntry(page, "bst", address("uk-property"));
  await startBook(page);
  await page.locator("#summary-add-property").click();
  await page.getByRole("button", { name: "Remove Property 1" }).click();
  await expect(page.locator(".summary-property")).toHaveCount(0);
  await expect(page.locator("#summary-add-property")).toBeFocused();
  await expect(page.locator("#summary-rent-a-room-0")).toHaveCount(0);
  await page.getByLabel("I let a furnished room in my own home").check();
  await page.locator("#summary-rent-a-room-0").fill("600");
  await expect(figure(page, "income")).toHaveText("£600.00", { timeout: 30_000 });
});

test("2025-26 goes by country, and asks for no HMRC ID", async ({ page }) => {
  await openEntry(page, "se", address("foreign-property", "2025-07-05", "2025-26"));
  await startBook(page);
  await expect(page.locator("#summary-p1-hmrcPropertyId")).toHaveCount(0);
  await nameProperty(page, { name: "Gîte", country: "France" });
  await page.locator("#summary-p1-income-0").fill("700");
  await expect(page.locator("#summary-boxes-body h4")).toHaveText("France", { timeout: 30_000 });
  await saveBook(page);
  const { sent } = await sentToSubmit(page);
  expect(sent.figures.entries).toEqual([{ countryCode: "FRA", income: { rentIncome: { rentAmount: 700 } }, expenses: {} }]);
});

test("a trader's book takes the rents, and its trade stays the same to the penny", async ({ page }) => {
  const { book, lines } = loadDiyaGlData(path.join(process.cwd(), "examples/brickwork-pro/se-nonvat"));
  const before = await deriveItsaQuarterlyUpdate(book, lines);
  await page.goto(`${site.baseUrl}/se.html`, { waitUntil: "domcontentloaded" });
  await page
    .locator("#file-picker")
    .setInputFiles({ name: "own.json", mimeType: "application/json", buffer: Buffer.from(writeBookJson(book, lines)) });
  await expect(page.locator("#save-status")).toHaveText(/^Saved in this browser/, { timeout: 30_000 });
  await openView(page, "profit-loss");
  const trade = await page.locator("#view-root table").first().innerText();

  await openEntry(page, "se", address("uk-property", "2025-07-05", "2025-26"));
  await page.locator("[data-summary-add-to]").click();
  await expect(page.locator("#summary-income-0")).toBeVisible({ timeout: 30_000 });
  await page.locator("#summary-income-0").fill("4500");
  await expect(figure(page, "profit")).toHaveText("£4,500.00", { timeout: 30_000 });
  await saveBook(page);
  const kept = await keptBook(page);
  expect(kept.lines).toHaveLength(lines.length + 1);
  expect((await deriveItsaQuarterlyUpdate(kept.book, kept.lines)).periods).toEqual(before.periods);
  await page.getByRole("button", { name: "Open the book" }).click();
  await openView(page, "profit-loss");
  expect(await page.locator("#view-root table").first().innerText()).toBe(trade);
});

for (const colorScheme of ["light", "dark"]) {
  for (const kind of KINDS) {
    test(`${kind}, ${colorScheme}: each screen meets WCAG 2.2 AA at 1440, 390 and 320 wide, with no sideways scroll`, async ({ page }) => {
      test.setTimeout(240_000);
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      const isUk = kind === "uk-property";
      await openEntry(page, isUk ? "se" : "bst", address(kind, "2027-04-05"));
      const first = isUk ? "" : "p1-";
      const screens = [
        ["business", async () => {}],
        [
          "totals",
          async () => {
            await startBook(page);
            if (isUk) {
              await page.locator("#summary-add-property").click();
              await page.locator("#summary-p2-name").fill("Flat 2, Leeds");
            } else await nameProperty(page, { name: "Gîte in Brittany", country: "France", id: "8e8b8450" });
          },
        ],
        [
          "categories",
          async () => {
            await page.locator(`#summary-${first}income-0`).fill("125000.00");
            await page.locator(`#summary-${first}residential-0`).fill("50");
            await page.getByLabel(isUk ? "£90,000 or more, or expenses by category" : "By category").check();
            await page.locator(`[data-summary-split="${first}repairs"]`).click();
            await expect(figure(page, isUk ? "income" : "0-income")).toHaveText("£125,000.00", { timeout: 30_000 });
          },
        ],
        ["saved", async () => saveBook(page)],
      ];
      for (const [screen, reach] of screens) {
        await page.setViewportSize({ width: 1440, height: 900 });
        await reach();
        for (const width of [1440, 390, 320]) {
          await page.setViewportSize({ width, height: 900 });
          await page.evaluate(() => window.scrollTo(0, 0));
          const name = `diya-gl-summary-entry-${kind}-${screen}-${colorScheme}-${width}.png`;
          await page.screenshot({ path: path.join(screenshotsDir, name), fullPage: true });
          const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
          expect(violations.map((v) => `${screen} ${width}: ${v.id} ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
          expect(await page.evaluate(() => document.documentElement.scrollWidth), `${screen} ${width}`).toBeLessThanOrEqual(width);
          const small = await page
            .locator("#view-root :is(button, summary, select, input:not([type=checkbox]):not([type=radio]))")
            .evaluateAll((targets) => targets.filter((one) => one.offsetHeight > 0 && one.offsetHeight < 24).map((one) => one.outerHTML));
          expect(small, `${screen} ${width}: each target is at least 24 pixels high`).toEqual([]);
        }
      }
    });
  }
}
