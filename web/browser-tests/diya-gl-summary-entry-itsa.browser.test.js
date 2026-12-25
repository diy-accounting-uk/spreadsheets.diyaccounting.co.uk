// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-summary-entry-itsa.browser.test.js
//
// The Income Tax quick entry (se.html, bst.html and taxi.html
// ?summary=itsa-quarterly&taxYear=&to=): it opens only when Submit's public file names the kind; the
// book it keeps gives the figures on the page and in the handoff to Submit; a quarter that the book
// already holds shows its lines; and each screen passes axe at 1440, 390 and 320 wide in both
// colour schemes.

import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import fs from "node:fs";
import path from "node:path";
import { startStaticServer } from "./serve.js";
import { allowSubmit, submitAnswers, submitTakes } from "./submit-answer.js";
import { captureOpenedWindows, openedBy, readSaveLink } from "./diya-gl-views.js";
import { buildNewBook, deriveItsaQuarterlyUpdate, writeBookJson } from "../../app/lib/diya-gl-engine.js";

const publicDir = path.join(process.cwd(), "web/diya-gl.co.uk/public");
const screenshotsDir = path.join(process.cwd(), "reports/screenshots");
fs.mkdirSync(screenshotsDir, { recursive: true });
const SUBMIT = "https://submit.test.invalid";
const PRODUCTS = ["se", "bst", "taxi"];
const FIRST_QUARTER = "summary=itsa-quarterly&taxYear=2026-27&to=2026-07-05";
const SECOND_QUARTER = "summary=itsa-quarterly&taxYear=2026-27&to=2026-10-05";
const BUSINESS = "Priya Shah Photography";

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
  await submitTakes(page, SUBMIT, ["vat", "itsa-quarterly"]);
});

async function openEntry(page, product, query = FIRST_QUARTER) {
  await page.goto(`${site.baseUrl}/${product}.html?${query}`, { waitUntil: "domcontentloaded" });
  await expect(page.locator("#summary-business")).toBeVisible({ timeout: 30_000 });
}

async function startBook(page, name = BUSINESS) {
  await page.locator("#summary-name").fill(name);
  await page.getByRole("button", { name: "Continue to the figures" }).click();
  await expect(page.locator("#summary-income-0")).toBeVisible({ timeout: 30_000 });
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

// Puts a book in the browser through the start page, the way a person's own file gets there.
async function keepOwnBook(page, product, book, lines) {
  await page.goto(`${site.baseUrl}/${product}.html`, { waitUntil: "domcontentloaded" });
  await page
    .locator("#file-picker")
    .setInputFiles({ name: "own.json", mimeType: "application/json", buffer: Buffer.from(writeBookJson(book, lines)) });
  await expect(page.locator("#save-status")).toHaveText(/^Saved in this browser/, { timeout: 30_000 });
}

function decodeFragment(url) {
  return JSON.parse(Buffer.from(new URL(url).hash.slice("#books=".length), "base64url").toString("utf8"));
}

for (const product of PRODUCTS) {
  test(`${product}: two totals make a book, whose figures are the page's, the engine's and the ones Submit gets`, async ({ page }) => {
    await openEntry(page, product);
    await expect(page.locator("#app-title")).toHaveText("Income Tax quick entry");
    await expect(page.locator(".summary-period")).toHaveText("Income Tax quarter 6 April 2026 to 5 July 2026");
    await expect(page.locator("#summary-year-end")).toHaveValue("2027-04-05");
    await startBook(page);
    await expect(page.getByLabel("Under £90,000")).toBeChecked();
    await expect(page.locator("[data-summary-row]")).toHaveCount(2);
    await page.locator("#summary-income-0").fill("14250.00");
    await page.locator("#summary-expenses-0").fill("2,542.97");
    await expect(figure(page, "profit")).toHaveText("£11,707.03", { timeout: 30_000 });
    await expect(figure(page, "income")).toHaveText("£14,250.00");
    await expect(figure(page, "expenses")).toHaveText("£2,542.97");
    await saveBook(page);
    await expect(figure(page, "profit")).toHaveText("£11,707.03", { timeout: 30_000 });

    const kept = await keptBook(page);
    expect(kept.book.entityInformation.organizationIdentifier).toBe(BUSINESS);
    expect(kept.book.tax.selfEmployment.consolidatedExpenses).toBe(true);
    expect(kept.lines.map((line) => [line.amount, line.postingDate, line["diya-gl:summary"]])).toEqual([
      [14250, "2026-07-05", true],
      [2542.97, "2026-07-05", true],
    ]);
    const derived = (await deriveItsaQuarterlyUpdate(kept.book, kept.lines, { periodEndDate: "2026-07-05" })).periods[0];

    await page.getByRole("button", { name: "File with DIY Accounting Submit" }).click();
    await expect(page.locator("#summary-file-message")).toHaveText("Submit opened in a new tab with these figures.", { timeout: 30_000 });
    const opened = await page.evaluate(() => window.__opened);
    const url = opened[opened.length - 1];
    expect(new URL(url).origin + new URL(url).pathname).toBe(`${SUBMIT}/hmrc/itsa/selfEmploymentPeriod.html`);
    const sent = decodeFragment(url);
    expect(sent).toMatchObject({
      kind: "itsa-quarterly",
      route: "summary-entry",
      product,
      period: { taxYear: "2026-27", periodStartDate: "2026-04-06", periodEndDate: "2026-07-05" },
    });
    expect(sent.figures.periodIncome).toEqual(derived.periodIncome);
    expect(sent.figures.periodExpenses).toEqual(derived.periodExpenses);
  });

  test(`${product}: nothing shows where Submit does not take a quarterly update, or does not answer`, async ({ page }) => {
    for (const answer of [() => submitTakes(page, SUBMIT, ["vat"]), () => submitAnswers(page, SUBMIT, "", 404)]) {
      await answer();
      const asked = page.waitForResponse(`${SUBMIT}/diya-gl-filings.json`);
      await page.goto(`${site.baseUrl}/${product}.html?${FIRST_QUARTER}`, { waitUntil: "domcontentloaded" });
      await asked;
      await expect(page.locator("#file-picker")).toBeAttached();
      await expect(page.locator(".summary-entry")).toHaveCount(0);
      await expect(page.locator("body")).not.toContainText(/quarterly update from your totals|Income Tax quick entry/);
    }
  });
}

test("the full form of a Self Employed book: a row for each category, and the part of one that is not allowable", async ({ page }) => {
  await openEntry(page, "se", SECOND_QUARTER);
  await startBook(page);
  await page.getByLabel("£90,000 or more, or expenses by category").check();
  await expect(page.locator("[data-summary-row]")).toHaveCount(15);
  await page.locator("#summary-sales-0").fill("60000");
  await page.locator("#summary-sales-1").fill("40000");
  await page.locator("#summary-other-income-1").fill("250");
  await page.locator("#summary-travel-0").fill("1000");
  await page.locator("#summary-travel-share").fill("25");
  await page.locator("#summary-bad-debts-1").fill("75.50");
  await page.locator("#summary-interest-1").fill("12.50");
  await expect(figure(page, "expenses")).toHaveText("£1,088.00", { timeout: 30_000 });
  await expect(figure(page, "sales")).toHaveText("£100,000.00");
  await expect(figure(page, "other-income")).toHaveText("£250.00");
  await expect(figure(page, "travel")).toHaveText("£1,000.00");

  await page.locator("#summary-travel-share").fill("125");
  await page.getByRole("button", { name: "Save the book" }).click();
  await expect(page.locator("#summary-errors")).toHaveText(
    "Motor and travel: enter the part that is not allowable as a percentage from 0 to 100.",
  );
  await expect(page.locator("#summary-errors")).toBeFocused();
  await page.locator("#summary-travel-share").fill("25");
  await saveBook(page);
  const { book, lines } = await keptBook(page);
  expect(book.tax.selfEmployment).toEqual({ carVanTravelExpenses: 0.25 });
  expect(lines).toHaveLength(6);
  const [period] = (await deriveItsaQuarterlyUpdate(book, lines, { periodEndDate: "2026-10-05" })).periods;
  expect(period.periodIncome).toEqual({ turnover: 100000, other: 250 });
  expect(period.periodExpenses).toMatchObject({ carVanTravelExpenses: 1000, irrecoverableDebts: 75.5, interestOnBankOtherLoans: 12.5 });
});

test("only the Self Employed page asks for the part that is not allowable", async ({ page }) => {
  for (const [product, rows] of [
    ["bst", 12],
    ["taxi", 10],
  ]) {
    await openEntry(page, product);
    await startBook(page);
    await page.getByLabel("£90,000 or more, or expenses by category").check();
    await expect(page.locator("[data-summary-row]")).toHaveCount(rows);
    await expect(page.locator("[data-summary-share]")).toHaveCount(0);
  }
});

test("an income of £90,000 in the short form asks for the full one", async ({ page }) => {
  await openEntry(page, "bst");
  await startBook(page);
  await page.locator("#summary-income-0").fill("90000");
  await page.getByRole("button", { name: "Save the book" }).click();
  await expect(page.locator("#summary-errors")).toContainText("The income is £90,000 or more, so HMRC takes expenses by category.");
  await page.getByLabel("£90,000 or more, or expenses by category").check();
  await expect(page.locator("#summary-sales-0")).toHaveValue("90000");
  await saveBook(page);
});

test("the next quarter's visit shows the first quarter's totals to correct, and keeps one book", async ({ page }) => {
  await openEntry(page, "bst");
  await startBook(page);
  await page.locator("#summary-income-0").fill("1000");
  await page.locator("#summary-expenses-0").fill("100");
  await saveBook(page);

  await openEntry(page, "bst", SECOND_QUARTER);
  await page.getByRole("button", { name: `Add to \u2018${BUSINESS}\u2019` }).click();
  await expect(page.locator("#summary-income-0")).toHaveValue("1000.00", { timeout: 30_000 });
  await expect(page.getByLabel("Under £90,000")).toBeChecked();
  await page.locator("#summary-income-0").fill("1100");
  await page.locator("#summary-income-1").fill("2000");
  await expect(figure(page, "income")).toHaveText("£3,100.00", { timeout: 30_000 });
  await expect(figure(page, "expenses")).toHaveText("£100.00");
  await saveBook(page);
  const { lines } = await keptBook(page);
  expect(lines.map((line) => [line.detailComment, line.amount])).toEqual([
    ["Income, 6 April to 5 July 2026", 1100],
    ["Income, 6 July to 5 October 2026", 2000],
    ["Expenses, 6 April to 5 July 2026", 100],
  ]);
});

test("a quarter that the book holds shows its lines and asks for nothing, and an empty one asks for its figures", async ({ page }) => {
  const book = buildNewBook({ product: "bst", businessName: BUSINESS, yearEnd: "2027-04-05" });
  const own = [
    { sourceJournalID: "sales", accountMainID: "sales-product-a", amount: 640, postingDate: "2026-08-03", detailComment: "Wedding album" },
    { sourceJournalID: "purchases", accountMainID: "premises-costs", amount: 140, postingDate: "2026-09-01", detailComment: "Studio rent" },
  ].map((line, index) => ({ entryNumber: `OWN-${index}`, documentType: "invoice", taxCode: "NA", ...line }));
  await keepOwnBook(page, "bst", book, own);

  await openEntry(page, "bst", SECOND_QUARTER);
  await page.getByRole("button", { name: `Add to \u2018${BUSINESS}\u2019` }).click();
  const sales = page.locator('[data-summary-row="sales"]');
  await expect(sales).toContainText("£640.00 from the book", { timeout: 30_000 });
  await expect(page.locator("#summary-sales-1")).toHaveCount(0);
  await expect(page.locator('[data-summary-row="premises"]')).toContainText("£140.00 from the book");
  const held = page.locator(".summary-held-lines");
  await expect(held).toHaveCount(1);
  await held.locator("summary").click();
  await expect(held.locator("tbody tr")).toHaveText([/3 August\s*Wedding album\s*£640.00/, /1 September\s*Studio rent\s*£140.00/]);

  await page.locator("#summary-sales-0").fill("360");
  await expect(figure(page, "sales")).toHaveText("£1,000.00", { timeout: 30_000 });
  await expect(figure(page, "profit")).toHaveText("£860.00");
  await page.getByLabel("Under £90,000").check();
  await expect(page.locator('[data-summary-row="expenses"]')).toContainText("£140.00 from the book");
  await expect(figure(page, "profit")).toHaveText("£860.00");
  await saveBook(page);
  const kept = await keptBook(page);
  expect(kept.lines.map((line) => line.entryNumber)).toEqual(["IQ-0001", "OWN-0", "OWN-1"]);
});

for (const [chart, product, sales] of [
  ["the Basic Sole Trader chart", "bst", "sales-product-a"],
  ["the taxi chart", "taxi", "fares"],
]) {
  test(`a Basic Sole Trader book on ${chart} takes the totals on its own accounts, and the saved file opens`, async ({ page }) => {
    const built = buildNewBook({ product, businessName: BUSINESS, yearEnd: "2027-04-05" });
    const book = { ...built, entityInformation: { ...built.entityInformation, "diya-gl:product": "BasicSoleTrader" } };
    const own = { entryNumber: "OWN-0", documentType: "invoice", taxCode: "NA", sourceJournalID: "sales", accountMainID: sales };
    await keepOwnBook(page, "bst", book, [{ ...own, amount: 640, postingDate: "2026-08-03", detailComment: "Wedding album" }]);
    await openEntry(page, "bst");
    await page.getByRole("button", { name: `Add to \u2018${BUSINESS}\u2019` }).click();
    await page.getByLabel("Under £90,000").check();
    await page.locator("#summary-income-0").fill("1000");
    await page.locator("#summary-expenses-0").fill("100");
    await expect(figure(page, "profit")).toHaveText("£900.00", { timeout: 30_000 });
    await saveBook(page);
    const kept = await keptBook(page);
    expect(kept.lines.map((line) => line.accountMainID)).toEqual([sales, "other-expenses", sales]);
    expect(Object.keys(kept.book.accounts)).toEqual(Object.keys(book.accounts));
    await keepOwnBook(page, "bst", kept.book, kept.lines);
    await expect(page.locator("#app-title")).toContainText(BUSINESS);
  });
}

test("the rents of a book with a trade and a property stand among no lines of the trade", async ({ page }) => {
  const book = buildNewBook({ product: "se", businessName: BUSINESS, yearEnd: "2027-04-05" });
  book.accounts.sales["uk-property-total-rent"] = {
    "accountMainDescription": "Total rent",
    "diya-gl:ukPropertyField": "income.periodAmount",
  };
  const own = [
    { sourceJournalID: "sales", accountMainID: "sales-product-a", amount: 640, postingDate: "2026-08-03", detailComment: "Wedding album" },
    {
      sourceJournalID: "sales",
      accountMainID: "uk-property-total-rent",
      amount: 900,
      postingDate: "2026-08-10",
      detailComment: "Flat rent",
    },
    {
      sourceJournalID: "sales",
      accountMainID: "uk-property-total-rent",
      amount: 900,
      postingDate: "2026-05-10",
      detailComment: "Flat rent",
    },
  ].map((line, index) => ({ entryNumber: `OWN-${index}`, documentType: "invoice", taxCode: "NA", ...line }));
  await keepOwnBook(page, "se", book, own);

  await openEntry(page, "se", SECOND_QUARTER);
  await page.getByRole("button", { name: `Add to \u2018${BUSINESS}\u2019` }).click();
  await expect(page.locator('[data-summary-row="sales"]').first()).toContainText("£640.00 from the book", { timeout: 30_000 });
  const held = page.locator(".summary-held-lines");
  await expect(held).toHaveCount(1);
  await held.locator("summary").click();
  await expect(held.locator("tbody tr")).toHaveText([/3 August\s*Wedding album\s*£640.00/]);
  await expect(page.locator("#summary-sales-0")).toBeVisible();
  await expect(figure(page, "sales")).toHaveText("£640.00");
});

test("Add lines splits a row into invoices, whose dates put them in their quarters", async ({ page }) => {
  await openEntry(page, "taxi", SECOND_QUARTER);
  await startBook(page);
  await page.locator("#summary-income-0").fill("500");
  await page.getByRole("button", { name: "Add lines to Income" }).click();
  await expect(page.locator("#summary-income-0-date")).toHaveValue("2026-07-05");
  await page.getByRole("button", { name: "Add another line" }).click();
  await page.locator("#summary-income-1-reference").fill("INV-2");
  await page.locator("#summary-income-1-amount").fill("80.25");
  await expect(page.locator("#summary-income-total")).toHaveText("Lines total: £580.25");
  await expect(page.locator("#summary-income-0-sum")).toHaveText("£500.00");
  await expect(page.locator("#summary-income-1-sum")).toHaveText("£80.25");
  await expect(figure(page, "income")).toHaveText("£580.25", { timeout: 30_000 });
  await page.getByRole("button", { name: "Enter totals instead" }).click();
  await expect(page.locator("#summary-income-1")).toHaveValue("80.25");
  await page.getByRole("button", { name: "Add lines to Income" }).click();
  await saveBook(page);
  const { lines } = await keptBook(page);
  expect(lines.map((line) => [line.postingDate, line.amount, line["diya-gl:summary"]])).toEqual([
    ["2026-07-05", 500, undefined],
    ["2026-10-05", 80.25, undefined],
  ]);
});

test("a day that ends no quarter offers the year's four, and a year end outside the tax year is refused", async ({ page }) => {
  await page.goto(`${site.baseUrl}/se.html?summary=itsa-quarterly&taxYear=2026-27&to=2026-06-30`, { waitUntil: "domcontentloaded" });
  const message = page.locator("#summary-not-a-quarter");
  await expect(message.getByRole("alert")).toContainText("30 June 2026 is not one of them", { timeout: 30_000 });
  await expect(message.getByRole("button")).toHaveText([
    "6 April to 5 July 2026",
    "6 July to 5 October 2026",
    "6 October to 5 January 2027",
    "6 January to 5 April 2027",
  ]);
  await message.getByRole("button", { name: "6 July to 5 October 2026" }).click();
  await expect(page.locator("#summary-heading")).toBeFocused();
  expect(new URL(page.url()).search).toBe("?summary=itsa-quarterly&taxYear=2026-27&to=2026-10-05");
  await page.locator("#summary-name").fill(BUSINESS);
  await page.locator("#summary-year-end").fill("2026-12-31");
  await page.getByRole("button", { name: "Continue to the figures" }).click();
  await expect(page.locator("#summary-business-error")).toHaveText(
    "The quarter is in the 2026 to 2027 tax year: enter a year end from 31 March to 5 April 2027.",
  );
});

test("opening the book leaves the quick entry's address behind", async ({ page }) => {
  await openEntry(page, "bst");
  await startBook(page);
  await page.locator("#summary-income-0").fill("10");
  await saveBook(page);
  await page.getByRole("button", { name: "Open the book" }).click();
  await expect(page.locator(".summary-book-band")).toBeVisible({ timeout: 30_000 });
  const { searchParams } = new URL(page.url());
  for (const name of ["summary", "taxYear", "to"]) expect(searchParams.has(name), name).toBe(false);
});

for (const colorScheme of ["light", "dark"]) {
  for (const product of PRODUCTS) {
    test(`${product}, ${colorScheme}: each screen meets WCAG 2.2 AA at 1440, 390 and 320 wide, with no sideways scroll`, async ({
      page,
    }) => {
      test.setTimeout(180_000);
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      await openEntry(page, product, "summary=itsa-quarterly&taxYear=2026-27&to=2027-04-05");
      const screens = [
        ["business", async () => {}],
        ["totals", async () => startBook(page)],
        [
          "categories",
          async () => {
            await page.locator("#summary-income-0").fill("125000.00");
            await page.getByLabel("£90,000 or more, or expenses by category").check();
            await page.getByRole("button", { name: "Add lines to Premises" }).click();
            await expect(figure(page, "sales")).toHaveText("£125,000.00", { timeout: 30_000 });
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
          const name = `diya-gl-summary-entry-itsa-${product}-${screen}-${colorScheme}-${width}.png`;
          await page.screenshot({ path: path.join(screenshotsDir, name), fullPage: true });
          const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
          expect(violations.map((v) => `${screen} ${width}: ${v.id} ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
          expect(await page.evaluate(() => document.documentElement.scrollWidth), `${screen} ${width}`).toBeLessThanOrEqual(width);
          const small = await page
            .locator("#view-root :is(button, summary, input:not([type=checkbox]):not([type=radio]))")
            .evaluateAll((targets) => targets.filter((one) => one.offsetHeight > 0 && one.offsetHeight < 24).map((one) => one.outerHTML));
          expect(small, `${screen} ${width}: each target is at least 24 pixels high`).toEqual([]);
          const cut = await page
            .locator("#view-root input[inputmode=decimal]")
            .evaluateAll((inputs) => inputs.filter((one) => one.scrollWidth > one.clientWidth).map((one) => one.id));
          expect(cut, `${screen} ${width}: each amount shows whole`).toEqual([]);
        }
      }
    });
  }
}
