// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-vat-return-way-back.browser.test.js
//
// The way back from Submit's VAT form to the DIYA-GL book that filled it, and on to the form
// again. Submit links back to the quick entry (?summary=vat&from=&to=&return=vat#book=) when the
// figures came from it, and to the book (?return=vat&from=&to=#book=) otherwise. The quick entry
// opens on the book's totals for the period; a changed total saved replaces them in the same
// book, and File with DIY Accounting Submit goes back to Submit in this tab. The book shows a
// band, "Back to your VAT return for <period>", also when Submit opens a book kept in this browser
// by its id (?open=<bookId>&return=vat&from=&to=), that files the period from the book as it is
// now. Submit's pages are stubbed: each case reads the figures from the fragment of the address
// this tab is sent to.

import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { startStaticServer } from "./serve.js";
import { openView } from "./diya-gl-views.js";
import { BOOK_ID, bookDocument, deflated, ownBook } from "./filing-view-links.js";
import { deriveVatReturn } from "../../app/lib/diya-gl-engine.js";

const publicDir = path.join(process.cwd(), "web/diya-gl.co.uk/public");
const screenshotsDir = path.join(process.cwd(), "target/screenshots/vat-return-way-back");
fs.mkdirSync(screenshotsDir, { recursive: true });
const SUBMIT_ORIGIN = "https://submit.test.invalid";
const PERIOD = "from=2026-04-01&to=2026-06-30";

// UK sales 19,892.00 net and 3,978.40 VAT; EU sales 1,200.00 and nil VAT; UK costs 5,495.40 net
// and 1,023.08 VAT; EU goods 1,200.00 net and 240.00 VAT, import VAT postponed.
const MARLOW = {
  "uk-sales": ["19892.00", "3978.40"],
  "eu-sales": ["1200.00", ""],
  "uk-costs": ["5495.40", "1023.08"],
  "eu-costs": ["1200.00", "240.00"],
};

// The boxes worked by hand: box 1 is the UK sales VAT and the postponed import VAT, box 4 the
// UK costs VAT and the postponed import VAT, box 6 the net sales, box 7 the net costs.
const MARLOW_FIGURES = {
  vatDueSales: 4218.4,
  vatDueAcquisitions: 0,
  vatReclaimedCurrPeriod: 1263.08,
  totalValueSalesExVAT: 21092,
  totalValuePurchasesExVAT: 6695,
  totalValueGoodsSuppliedExVAT: 0,
  totalAcquisitionsExVAT: 0,
};

// UK sales changed to 20,000.00 net and 4,000.00 VAT.
const CHANGED_FIGURES = { ...MARLOW_FIGURES, vatDueSales: 4240, totalValueSalesExVAT: 21200 };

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

async function preparePage(page, width = 1440) {
  await page.addInitScript((origin) => {
    window.DIYA_GL_SUBMIT_TEST_ORIGIN = origin;
    window.__opened = [];
    window.open = (url) => {
      window.__opened.push(url);
      return null;
    };
  }, SUBMIT_ORIGIN);
  await page.route(`${SUBMIT_ORIGIN}/**`, (route) =>
    route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>Submit</title><p>Submit</p>" }),
  );
  await page.setViewportSize({ width, height: 900 });
}

async function enterFigures(page, figures) {
  for (const [row, [net, vat]] of Object.entries(figures)) {
    await page.locator(`#summary-${row}-net`).fill(net);
    await page.locator(`#summary-${row}-vat`).fill(vat);
  }
}

async function saveBook(page) {
  await page.getByRole("button", { name: "Save the book" }).click();
  await expect(page.locator("#summary-heading")).toHaveText("Saved in this browser", { timeout: 30_000 });
  await expect(page.locator("#save-status")).toHaveText(/^Saved in this browser \d\d:\d\d$/, { timeout: 30_000 });
  await expect(page.locator(".summary-download-note")).toHaveText("DIY Accounting Submit makes the download, after you sign in.");
}

function decodeHandoff(url) {
  const encoded = new URL(url).hash.replace(/^#books=/, "");
  return JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
}

// Submit's link back: #book= is base64url of deflate-raw of { bookId, product, book }, where book
// is the DIYA-GL JSON download the handoff carried in bookDeflated.
function bookFragment(sent) {
  const book = JSON.parse(zlib.inflateRawSync(Buffer.from(sent.bookDeflated, "base64url")).toString("utf8"));
  const link = { bookId: sent.bookId, product: sent.product, book };
  return "#book=" + zlib.deflateRawSync(Buffer.from(JSON.stringify(link), "utf8")).toString("base64url");
}

// The quick entry from empty, saved and filed in a new tab, as a first visit from Submit's form.
async function fileFromQuickEntry(page) {
  await page.goto(`${baseUrl}/se.html?summary=vat&${PERIOD}`, { waitUntil: "domcontentloaded" });
  await expect(page.locator("#summary-business")).toBeVisible({ timeout: 30_000 });
  await page.locator("#summary-name").fill("Marlow Joinery");
  await page.getByRole("button", { name: "Continue to the figures" }).click();
  await expect(page.locator("#summary-figures")).toBeVisible({ timeout: 30_000 });
  await enterFigures(page, MARLOW);
  await saveBook(page);
  await page.getByRole("button", { name: "File with DIY Accounting Submit" }).click();
  await expect(page.locator("#summary-file-message")).toHaveText("Submit opened in a new tab with these figures.", { timeout: 30_000 });
  const opened = await page.evaluate(() => window.__opened);
  expect(opened).toHaveLength(1);
  const sent = decodeHandoff(opened[0]);
  expect(sent.figures).toEqual(MARLOW_FIGURES);
  expect(sent.bookId).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
  return sent;
}

async function landOnSubmit(page) {
  await page.waitForURL((url) => url.origin === SUBMIT_ORIGIN, { timeout: 30_000 });
  const url = new URL(page.url());
  expect(url.pathname).toBe("/hmrc/vat/submitVat.html");
  return { url, sent: decodeHandoff(page.url()) };
}

test.describe("the way back to the VAT return from the DIYA-GL book", () => {
  test("quick entry, file, come back, change a total, file again: Submit gets the new figures for the same book", async ({ page }) => {
    await preparePage(page);
    const first = await fileFromQuickEntry(page);

    await page.goto(`${baseUrl}/se.html?summary=vat&${PERIOD}&return=vat${bookFragment(first)}`, { waitUntil: "domcontentloaded" });
    await expect(page.locator("#summary-figures")).toBeVisible({ timeout: 30_000 });
    await expect(page.locator("#summary-heading")).toHaveText("Marlow Joinery: this quarter's totals");
    for (const [row, [net, vat]] of Object.entries(MARLOW)) {
      await expect(page.locator(`#summary-${row}-net`)).toHaveValue(net);
      await expect(page.locator(`#summary-${row}-vat`)).toHaveValue(vat);
    }
    await expect(page.locator("#summary-trade-gb")).toBeChecked();
    await expect(page.locator("#summary-eu-costs-kind")).toHaveValue("goods");
    await expect(page).not.toHaveURL(/#book=/);
    await expect(page.locator("#view-root")).toHaveAttribute("data-summary-boxes", "ready", { timeout: 30_000 });
    await expect(page.locator('.summary-box[data-box="1"] .summary-box-amount')).toHaveText("£4,218.40");

    await enterFigures(page, { "uk-sales": ["20000.00", "4000.00"] });
    await expect(page.locator('.summary-box[data-box="1"] .summary-box-amount')).toHaveText("£4,240.00", { timeout: 30_000 });
    await saveBook(page);
    await page.getByRole("button", { name: "File with DIY Accounting Submit" }).click();
    const { url, sent } = await landOnSubmit(page);
    expect(url.searchParams.get("utm_medium")).toBe("summary-entry");
    expect(sent.route).toBe("summary-entry");
    expect(sent.period).toEqual({ periodStart: "2026-04-01", periodEnd: "2026-06-30" });
    expect(sent.figures).toEqual(CHANGED_FIGURES);
    expect(sent.bookId).toBe(first.bookId);
    expect(await page.evaluate(() => window.__opened)).toEqual([]);

    // The changed totals replaced the first ones: one book in this browser, four summary lines.
    const kept = JSON.parse(zlib.inflateRawSync(Buffer.from(sent.bookDeflated, "base64url")).toString("utf8"));
    expect(kept.lines.filter((line) => line["diya-gl:summary"] === true)).toHaveLength(4);
    expect(kept.lines.filter((line) => line.accountMainID === "sales-product-a").map((line) => [line.amount, line.taxAmount])).toEqual([
      [24000, 4000],
    ]);
    await page.goto(`${baseUrl}/se.html`, { waitUntil: "domcontentloaded" });
    await expect(page.locator(".saved-book")).toHaveCount(1, { timeout: 30_000 });
  });

  test("a book that comes with a period not ending on a month end keeps its totals when a quarter next to it is chosen", async ({
    page,
  }) => {
    await preparePage(page);
    const first = await fileFromQuickEntry(page);
    await page.goto(`${baseUrl}/se.html?summary=vat&from=2026-04-07&to=2026-07-06${bookFragment(first)}`, {
      waitUntil: "domcontentloaded",
    });
    await page.getByRole("button", { name: "1 April to 30 June 2026" }).click({ timeout: 30_000 });
    await expect(page.locator("#summary-heading")).toHaveText("Marlow Joinery: this quarter's totals");
    for (const [row, [net, vat]] of Object.entries(MARLOW)) {
      await expect(page.locator(`#summary-${row}-net`)).toHaveValue(net);
      await expect(page.locator(`#summary-${row}-vat`)).toHaveValue(vat);
    }
    await expect(page.locator('.summary-box[data-box="1"] .summary-box-amount')).toHaveText("£4,218.40", { timeout: 30_000 });
    await saveBook(page);
    await page.goto(`${baseUrl}/se.html`, { waitUntil: "domcontentloaded" });
    await expect(page.locator(".saved-book")).toHaveCount(1, { timeout: 30_000 });
  });

  test("a book opened from the VAT form shows the way back, which files the period from the book as it is now", async ({ page }) => {
    await preparePage(page);
    const first = await fileFromQuickEntry(page);

    await page.goto(`${baseUrl}/se.html?return=vat&${PERIOD}${bookFragment(first)}`, { waitUntil: "domcontentloaded" });
    await expect(page.locator("#app-title")).toContainText("Marlow Joinery", { timeout: 30_000 });
    const back = page.getByRole("button", { name: "Back to your VAT return for 1 April to 30 June 2026" });
    await expect(back).toBeVisible();
    await expect(page.locator(".return-band")).toContainText("Submit gets the figures from this book as it is now.");
    await openView(page, "checks");
    await expect(back).toBeVisible();
    // The lines are not all standard rated, so the first press names how the boxes differ from
    // the workbook's VAT return, and the second goes to Submit.
    await back.click();
    await expect(page.locator("#return-band-message")).toContainText("differ from the workbook's VAT return", { timeout: 30_000 });
    await expect(page.locator("#return-band-message")).toContainText("Check the figures, then press the button again.");
    await expect(page).toHaveURL(new RegExp("^" + baseUrl));
    await back.click();
    const { url, sent } = await landOnSubmit(page);
    expect(url.searchParams.get("utm_medium")).toBe("return-band");
    expect(sent.route).toBeUndefined();
    expect(sent.period).toEqual({ periodStart: "2026-04-01", periodEnd: "2026-06-30" });
    expect(sent.figures).toEqual(MARLOW_FIGURES);
    expect(sent.bookId).toBe(first.bookId);
  });

  test("a book kept in this browser and opened by its id from the VAT form shows the way back", async ({ page }) => {
    await preparePage(page);
    const first = await fileFromQuickEntry(page);
    await page.goto(`${baseUrl}/se.html?open=${first.bookId}&return=vat&${PERIOD}`, { waitUntil: "domcontentloaded" });
    await expect(page.locator("#app-title")).toContainText("Marlow Joinery", { timeout: 30_000 });
    const back = page.getByRole("button", { name: "Back to your VAT return for 1 April to 30 June 2026" });
    await expect(back).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`\\?open=${first.bookId}&return=vat&${PERIOD}&view=year&month=`));
    await back.click();
    await expect(page.locator("#return-band-message")).toContainText("Check the figures, then press the button again.", {
      timeout: 30_000,
    });
    await back.click();
    const { sent } = await landOnSubmit(page);
    expect(sent.figures).toEqual(MARLOW_FIGURES);
    expect(sent.bookId).toBe(first.bookId);
  });

  test("a sample opened from the VAT form says that it cannot be filed, with no way back", async ({ page }) => {
    await preparePage(page);
    const first = await fileFromQuickEntry(page);
    const link = JSON.parse(zlib.inflateRawSync(Buffer.from(bookFragment(first).slice("#book=".length), "base64url")).toString("utf8"));
    link.book.book["diya-gl:sample"] = { scenario: "marlow-joinery", asOf: "2026-06-30" };
    const fragment = "#book=" + zlib.deflateRawSync(Buffer.from(JSON.stringify(link), "utf8")).toString("base64url");
    await page.goto("about:blank");
    await page.goto(`${baseUrl}/se.html?return=vat&${PERIOD}${fragment}`, { waitUntil: "domcontentloaded" });
    await expect(page.locator(".return-band")).toHaveText("This is a sample, so it cannot be filed.", { timeout: 30_000 });
    await expect(page.locator(".return-band").getByRole("button")).toHaveCount(0);
  });

  test("without return=vat the book shows no way back, and the quick entry files in a new tab", async ({ page }) => {
    await preparePage(page);
    const first = await fileFromQuickEntry(page);
    await page.goto(`${baseUrl}/se.html${bookFragment(first)}`, { waitUntil: "domcontentloaded" });
    await expect(page.locator("#app-title")).toContainText("Marlow Joinery", { timeout: 30_000 });
    await expect(page.locator(".return-band")).toHaveCount(0);

    await page.goto(`${baseUrl}/se.html?summary=vat&${PERIOD}${bookFragment(first)}`, { waitUntil: "domcontentloaded" });
    await expect(page.locator("#summary-uk-sales-net")).toHaveValue("19892.00", { timeout: 30_000 });
    await saveBook(page);
    await page.getByRole("button", { name: "File with DIY Accounting Submit" }).click();
    await expect(page.locator("#summary-file-message")).toHaveText("Submit opened in a new tab with these figures.", { timeout: 30_000 });
    expect(page.url().startsWith(baseUrl)).toBe(true);
  });

  test("a book link for another period's VAT return says why the quick entry cannot take it", async ({ page }) => {
    await preparePage(page);
    const first = await fileFromQuickEntry(page);
    await page.goto(`${baseUrl}/se.html?summary=vat&from=2027-07-01&to=2027-09-30&return=vat${bookFragment(first)}`, {
      waitUntil: "domcontentloaded",
    });
    await expect(page.locator("#summary-business-error")).toHaveText(
      "Marlow Joinery's book covers 6 April 2026 to 5 April 2027, which does not hold the VAT period ending 30 September 2027.",
      { timeout: 30_000 },
    );
  });

  test("a first period of four months goes back to Submit with its own days and figures", async ({ page }) => {
    await preparePage(page);
    const own = ownBook("ltd");
    const vat = await deriveVatReturn(own.book, own.lines, { periodStart: "2025-04-20", periodEnd: "2025-07-31" });
    const quarter = await deriveVatReturn(own.book, own.lines, { periodEnd: "2025-07-31" });
    expect(vat.boxes.box1).not.toBe(quarter.boxes.box1);
    const link = deflated({ bookId: BOOK_ID, product: "ltd", book: bookDocument(own) });
    await page.goto(`${baseUrl}/ltd.html?return=vat&from=2025-04-20&to=2025-07-31#book=${link}`, { waitUntil: "domcontentloaded" });
    const band = page.getByRole("button", { name: "Back to your VAT return for 20 April to 31 July 2025" });
    await band.click({ timeout: 30_000 });
    // The workbook has whole months, so the first press names the difference.
    await expect(page.locator("#return-band-message")).toContainText("then press the button again.", { timeout: 30_000 });
    await band.click();
    const { sent } = await landOnSubmit(page);
    expect(sent.period).toEqual({ periodStart: "2025-04-20", periodEnd: "2025-07-31" });
    expect(sent.figures).toMatchObject({ vatDueSales: vat.boxes.box1, vatReclaimedCurrPeriod: vat.boxes.box4 });
  });

  test("a period that runs past the year is asked about before the band goes to Submit", async ({ page }) => {
    await preparePage(page, 390);
    const link = deflated({ bookId: BOOK_ID, product: "se", book: bookDocument(ownBook("se")) });
    await page.goto(`${baseUrl}/se.html?return=vat&from=2026-02-01&to=2026-04-30#book=${link}`, { waitUntil: "domcontentloaded" });
    const band = page.getByRole("button", { name: "Back to your VAT return for 1 February to 30 April 2026" });
    await band.click({ timeout: 30_000 });
    const dialog = page.getByRole("dialog", { name: "Before you file" });
    await expect(dialog.locator(".vat-gap-question")).toBeFocused({ timeout: 30_000 });
    const { violations } = await new AxeBuilder({ page }).include("#vat-gap-dialog").analyze();
    expect(violations.map((one) => one.id)).toEqual([]);
    await page.screenshot({ path: path.join(screenshotsDir, "days-not-covered-390.png") });
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(page.locator("#return-band-message")).toBeEmpty();
    await expect(band).toBeEnabled();
    await band.click();
    await dialog.getByRole("button", { name: "No. Fill the boxes from this book." }).click();
    const { sent } = await landOnSubmit(page);
    expect(sent.notCovered).toEqual([{ from: "2026-04-01", to: "2026-04-30", lines: 0, confirmed: true }]);
  });

  test("a quick entry's totals are for its whole period, so nothing is asked and Submit is told", async ({ page }) => {
    await preparePage(page);
    const sent = await fileFromQuickEntry(page);
    expect(sent.notCovered).toEqual([{ from: "2026-04-01", to: "2026-04-05", lines: 0, confirmed: true }]);
  });

  for (const width of [1440, 390]) {
    test(`the way back and the refilled quick entry meet WCAG 2.2 AA at ${width} wide, with no sideways scroll`, async ({ page }) => {
      await preparePage(page, width);
      const first = await fileFromQuickEntry(page);

      await page.goto(`${baseUrl}/se.html?return=vat&${PERIOD}${bookFragment(first)}`, { waitUntil: "domcontentloaded" });
      await expect(page.locator(".return-band")).toBeVisible({ timeout: 30_000 });
      await settled(page);
      await page.screenshot({ path: path.join(screenshotsDir, `return-band-${width}.png`) });
      await expectAccessible(page);

      await page.goto(`${baseUrl}/se.html?summary=vat&${PERIOD}&return=vat${bookFragment(first)}`, { waitUntil: "domcontentloaded" });
      await expect(page.locator("#summary-uk-sales-net")).toHaveValue("19892.00", { timeout: 30_000 });
      await expect(page.locator("#view-root")).toHaveAttribute("data-summary-boxes", "ready", { timeout: 30_000 });
      await settled(page);
      await page.screenshot({ path: path.join(screenshotsDir, `quick-entry-refilled-${width}.png`), fullPage: true });
      await expectAccessible(page);
    });
  }
});

// The open month fades in; the screenshots and axe read the page once no animation runs.
async function settled(page) {
  await page.waitForFunction(() => document.getAnimations().every((animation) => animation.playState !== "running"));
}

async function expectAccessible(page) {
  await settled(page);
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(
    results.violations.map((violation) => [violation.id, violation.nodes.map((node) => node.target.join(" ") + " " + node.failureSummary)]),
  ).toEqual([]);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}
