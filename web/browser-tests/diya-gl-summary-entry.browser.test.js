// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-summary-entry.browser.test.js
//
// The VAT quick entry (se.html?summary=vat&from=&to=, and ltd.html): a VAT summary book built
// from empty, its nine boxes the boxes deriveVatReturn gives for the book the page kept, for a
// Great Britain business and for a Northern Ireland goods business; the download opens again as
// the same book; the handoff to Submit carries route summary-entry; each screen passes axe at
// 1440, 390 and 320 wide.

import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import fs from "node:fs";
import path from "node:path";
import { startStaticServer } from "./serve.js";
import { captureOpenedWindows, openedBy, readSaveLink, openView } from "./diya-gl-views.js";
import { buildNewBook } from "../../app/lib/diya-gl-new-book.js";
import { readBookSource, writeBookJson } from "../../app/lib/diya-gl-interchange.js";
import { deriveVatReturn } from "../../app/lib/derivations/vat-return.js";

const publicDir = path.join(process.cwd(), "web/diya-gl.co.uk/public");
const screenshotsDir = path.join(process.cwd(), "reports/screenshots");
fs.mkdirSync(screenshotsDir, { recursive: true });
const SUBMIT_ORIGIN = "https://submit.test.invalid";
const PERIOD = "from=2026-04-01&to=2026-06-30";

// Marlow Joinery's quarter: UK sales 19,892.00 net and 3,978.40 VAT; EU sales 1,200.00 and nil
// VAT; UK costs 5,495.40 net and 1,023.08 VAT; EU costs 1,200.00 net and 240.00 VAT.
const MARLOW = {
  "uk-sales": ["19892.00", "3978.40"],
  "eu-sales": ["1200.00", "0.00"],
  "uk-costs": ["5495.40", "1023.08"],
  "eu-costs": ["1200.00", "240.00"],
};

// Worked by hand from the box rules: Great Britain takes the EU goods under postponed VAT
// accounting (VAT in boxes 1 and 4, value in box 7); Northern Ireland moves goods to and from
// the EU (dispatches in boxes 6 and 8, acquisitions in boxes 2, 4, 7 and 9).
const GB_BOXES = { box1: 4218.4, box2: 0, box3: 4218.4, box4: 1263.08, box5: 2955.32, box6: 21092, box7: 6695, box8: 0, box9: 0 };
const NI_BOXES = { box1: 3978.4, box2: 240, box3: 4218.4, box4: 1263.08, box5: 2955.32, box6: 21092, box7: 6695, box8: 1200, box9: 1200 };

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

async function submitWindows(page) {
  await page.addInitScript((origin) => {
    window.DIYA_GL_SUBMIT_TEST_ORIGIN = origin;
  }, SUBMIT_ORIGIN);
  await captureOpenedWindows(page);
}

async function openQuickEntry(page, product = "se", width = 1440) {
  await submitWindows(page);
  await page.setViewportSize({ width, height: 900 });
  await page.goto(`${baseUrl}/${product}.html?summary=vat&${PERIOD}`, { waitUntil: "domcontentloaded" });
  await expect(page.locator("#summary-business")).toBeVisible({ timeout: 30_000 });
}

async function startBook(page, name) {
  await page.locator("#summary-name").fill(name);
  await page.getByRole("button", { name: "Continue to the figures" }).click();
  await expect(page.locator("#summary-figures")).toBeVisible({ timeout: 30_000 });
}

async function enterFigures(page, figures) {
  for (const [row, [net, vat]] of Object.entries(figures)) {
    await page.locator(`#summary-${row}-net`).fill(net);
    await page.locator(`#summary-${row}-vat`).fill(vat);
  }
}

// The panel's boxes as numbers, once the engine has worked them out for the figures entered.
async function panelBoxes(page) {
  await expect(page.locator("#view-root")).toHaveAttribute("data-summary-boxes", "ready", { timeout: 30_000 });
  const rows = await page
    .locator(".summary-box")
    .evaluateAll((els) => els.map((el) => [el.getAttribute("data-box"), el.querySelector(".summary-box-amount").textContent]));
  return Object.fromEntries(rows.map(([box, text]) => [`box${box}`, Number(text.replace(/[£,]/g, ""))]));
}

async function expectPanel(page, expected) {
  await expect(async () => {
    expect(await panelBoxes(page)).toEqual(expected);
  }).toPass({ timeout: 30_000 });
}

// The quick entry's own line and the header say the same, and "Not saved" has a warning icon.
async function expectSaveLine(page, words, { notSaved }) {
  for (const place of ["#save-status", "#summary-save-line"]) {
    await expect(page.locator(place)).toHaveText(words, { timeout: 30_000 });
    await expect(page.locator(`${place} .save-line-icon`)).toHaveCount(notSaved ? 1 : 0);
  }
}

async function saveBook(page) {
  await page.getByRole("button", { name: "Save the book" }).click();
  await expect(page.locator("#summary-heading")).toHaveText("Saved in this browser", { timeout: 30_000 });
  await expect(page.locator("#save-status")).toHaveText(/^Saved in this browser \d\d:\d\d$/, { timeout: 30_000 });
}

// The zip writes each journal's lines together, so the lines are compared in entry order.
function byEntry(lines) {
  return lines.slice().sort((a, b) => a.entryNumber.localeCompare(b.entryNumber));
}

// The book the download's link carries to Submit's /accounting/, as the JSON file it is.
async function downloadBook(page) {
  return linkedBook(await openedBy(page, () => page.getByRole("button", { name: "Download your DIYA-GL book (.zip)" }).click()));
}

function linkedBook(href) {
  const { url, carried } = readSaveLink(href);
  expect(url.origin + url.pathname + url.search).toBe(`${SUBMIT_ORIGIN}/accounting/${carried.product}.html?download=book`);
  return { name: "book.json", bytes: new Uint8Array(Buffer.from(JSON.stringify(carried.book), "utf8")) };
}

function downloadFromTheBookTab(page) {
  const button = page.locator("#view-root .book-downloads").getByRole("button", { name: "DIYA-GL book (.zip)", exact: true });
  return openedBy(page, () => button.click());
}

function decodeFragment(url) {
  const encoded = new URL(url).hash.replace(/^#books=/, "");
  const padded = encoded.replace(/-/g, "+").replace(/_/g, "/");
  return JSON.parse(Buffer.from(padded, "base64").toString("utf8"));
}

test.describe("the VAT quick entry", () => {
  test("a Great Britain business: the nine boxes are deriveVatReturn's for the book kept, and the download opens again as the same book", async ({
    page,
  }) => {
    await openQuickEntry(page);
    await expect(page.locator("#summary-year-end")).toHaveValue("2027-04-05");
    await startBook(page, "Marlow Joinery");
    await enterFigures(page, MARLOW);
    await expectPanel(page, GB_BOXES);
    await expect(page.locator(".summary-box-note")).toHaveCount(0);

    await saveBook(page);
    await expectPanel(page, GB_BOXES);
    const { bytes, name } = await downloadBook(page);
    const kept = await readBookSource(bytes, name);
    expect(kept.book.entityInformation.organizationIdentifier).toBe("Marlow Joinery");
    const derived = await deriveVatReturn(kept.book, kept.lines, { periodEnd: "2026-06-30" });
    expect(derived.boxes).toEqual(GB_BOXES);
    expect(
      byEntry(kept.lines).map((line) => [line.accountMainID, line.taxCode, line.amount, line.taxAmount, line["diya-gl:vatTreatment"]]),
    ).toEqual([
      ["sales-product-a", "S", 23870.4, 3978.4, undefined],
      ["sales-product-b", "Z", 1200, undefined, undefined],
      ["stock-and-materials", "S", 6518.48, 1023.08, undefined],
      ["stock-and-materials", "RC", 1200, 240, "postponed-import"],
    ]);
    expect(kept.lines.every((line) => line["diya-gl:summary"] === true && line.postingDate === "2026-06-30")).toBe(true);

    // The download, opened on a fresh page, is the same book.
    const other = await page.context().newPage();
    await submitWindows(other);
    await other.goto(`${baseUrl}/se.html`, { waitUntil: "domcontentloaded" });
    await other.locator("#file-picker").setInputFiles({ name, mimeType: "application/json", buffer: Buffer.from(bytes) });
    await expect(other.locator("#app-title")).toContainText("Marlow Joinery", { timeout: 30_000 });
    await openView(other, "book");
    const again = linkedBook(await downloadFromTheBookTab(other));
    const reopened = await readBookSource(again.bytes, again.name);
    expect(reopened.lines).toEqual(kept.lines);
    expect(reopened.book.entityInformation).toEqual(kept.book.entityInformation);
    await other.close();
  });

  test("a Northern Ireland goods business fills boxes 2, 8 and 9, the boxes deriveVatReturn gives for the book kept", async ({ page }) => {
    await openQuickEntry(page);
    await startBook(page, "Marlow Joinery NI");
    await page.getByLabel("Northern Ireland, with goods to and from the EU").check();
    await expect(page.locator("#summary-eu-costs-kind")).toHaveCount(0);
    await enterFigures(page, MARLOW);
    await expectPanel(page, NI_BOXES);
    await saveBook(page);
    const { bytes, name } = await downloadBook(page);
    const kept = await readBookSource(bytes, name);
    expect((await deriveVatReturn(kept.book, kept.lines, { periodEnd: "2026-06-30" })).boxes).toEqual(NI_BOXES);
    expect(byEntry(kept.lines).map((line) => line["diya-gl:vatTreatment"])).toEqual([
      undefined,
      "eu-dispatch",
      undefined,
      "eu-acquisition",
    ]);
  });

  test("EU services under the reverse charge put their value in box 6 as well as box 7", async ({ page }) => {
    await openQuickEntry(page);
    await startBook(page, "Marlow Joinery");
    await page.locator("#summary-eu-costs-kind").selectOption("services");
    await enterFigures(page, MARLOW);
    await expectPanel(page, { ...GB_BOXES, box6: 22292 });
  });

  test("File with DIY Accounting Submit sends the boxes with route summary-entry", async ({ page }) => {
    await openQuickEntry(page);
    await startBook(page, "Marlow Joinery");
    await enterFigures(page, MARLOW);
    await saveBook(page);
    await page.getByRole("button", { name: "File with DIY Accounting Submit" }).click();
    await expect(page.locator("#summary-file-message")).toHaveText("Submit opened in a new tab with these figures.", { timeout: 30_000 });
    const opened = await page.evaluate(() => window.__opened);
    expect(opened).toHaveLength(1);
    const url = new URL(opened[0]);
    expect(url.origin + url.pathname).toBe(`${SUBMIT_ORIGIN}/hmrc/vat/submitVat.html`);
    expect(url.searchParams.get("utm_medium")).toBe("summary-entry");
    const sent = decodeFragment(opened[0]);
    expect(sent.route).toBe("summary-entry");
    expect(sent.kind).toBe("vat");
    expect(sent.period).toEqual({ periodStart: "2026-04-01", periodEnd: "2026-06-30" });
    expect(sent.figures).toEqual({
      vatDueSales: 4218.4,
      vatDueAcquisitions: 0,
      vatReclaimedCurrPeriod: 1263.08,
      totalValueSalesExVAT: 21092,
      totalValuePurchasesExVAT: 6695,
      totalValueGoodsSuppliedExVAT: 0,
      totalAcquisitionsExVAT: 0,
    });
  });

  test("the book is kept in this browser under its business's name, offered on the next visit, and its checks name the summary lines", async ({
    page,
  }) => {
    await openQuickEntry(page);
    await startBook(page, "Marlow Joinery");
    await enterFigures(page, { "uk-sales": MARLOW["uk-sales"] });
    await saveBook(page);

    await page.goto(`${baseUrl}/se.html?summary=vat&from=2026-07-01&to=2026-09-30`, { waitUntil: "domcontentloaded" });
    const addTo = page.getByRole("button", { name: "Add to \u2018Marlow Joinery\u2019" });
    await expect(addTo).toBeVisible({ timeout: 30_000 });
    await addTo.click();
    await enterFigures(page, { "uk-sales": ["1000.00", "200.00"] });
    await expectPanel(page, { box1: 200, box2: 0, box3: 200, box4: 0, box5: 200, box6: 1000, box7: 0, box8: 0, box9: 0 });
    await saveBook(page);
    const { bytes, name } = await downloadBook(page);
    const kept = await readBookSource(bytes, name);
    expect(byEntry(kept.lines).map((line) => line.postingDate)).toEqual(["2026-06-30", "2026-09-30"]);

    // One record in this browser: the second quarter went into the first quarter's book.
    await page.goto(`${baseUrl}/se.html`, { waitUntil: "domcontentloaded" });
    await expect(page.locator(".saved-book")).toHaveCount(1, { timeout: 30_000 });
    await page.getByRole("button", { name: "Open Marlow Joinery" }).click();
    await expect(page.locator("#app-title")).toContainText("Marlow Joinery", { timeout: 30_000 });
    await expect(page.locator(".summary-book-band")).toHaveText(
      "This DIYA-GL book holds only the figures for your returns. Add your bank lines and opening balances before you use it for your year's accounts.",
    );
    await openView(page, "checks");
    await expect(page.locator("#view-root")).toContainText(
      "These lines are totals, not single sales and purchases: VQ-0001 (All UK sales, 1 April to 30 June 2026)",
    );
  });

  test("a Flat Rate Scheme business pays the flat rate of its turnover in box 1, the boxes deriveVatReturn gives for the book kept", async ({
    page,
  }) => {
    await openQuickEntry(page);
    await page.locator("#summary-name").fill("Marlow Joinery");
    await expect(page.locator("#summary-flat-rate-percent")).toBeHidden();
    await page.getByLabel("I use the Flat Rate Scheme").check();
    await expect(page.locator("#summary-flat-rate-percent")).toBeVisible();
    await page.getByRole("button", { name: "Continue to the figures" }).click();
    await expect(page.locator("#summary-business-error")).toHaveText("Enter the flat rate percentage, such as 12.5, up to 16.5.");
    await page.locator("#summary-flat-rate-percent").fill("12");
    await startBook(page, "Marlow Joinery");
    await expect(page.locator(".summary-flat-note")).toContainText("Flat Rate Scheme at 12%");
    await enterFigures(page, MARLOW);
    // Turnover 23,870.40 + 1,200.00 = 25,070.40 at 12% = 3,008.45, and the postponed import VAT of 240.00 outside the
    // scheme; no purchase is capital goods, so box 4 is nil and box 7 holds only the postponed import's 1,200.00
    // (VAT Notice 700/12 section 4.1).
    const flatBoxes = { box1: 3248.45, box2: 0, box3: 3248.45, box4: 0, box5: 3248.45, box6: 25070, box7: 1200, box8: 0, box9: 0 };
    await expectPanel(page, flatBoxes);
    await expect(page.locator('.summary-box[data-box="7"] .summary-box-note')).toHaveText(
      "On the Flat Rate Scheme, box 7 counts only EU purchases and capital goods: enter equipment bought for £2,000 or more including VAT as a line of the book.",
    );
    await expect(page.locator(".summary-box-note")).toHaveCount(1);
    await saveBook(page);
    const { bytes, name } = await downloadBook(page);
    const kept = await readBookSource(bytes, name);
    expect(kept.book.entityInformation["diya-gl:vatFlatRateScheme"]).toBe(true);
    expect(kept.book.entityInformation["diya-gl:vatFlatRatePercent"]).toBe(12);
    const derived = await deriveVatReturn(kept.book, kept.lines, { periodEnd: "2026-06-30" });
    expect(derived.boxes).toEqual(flatBoxes);
    expect(derived.scheme).toBe("flat-rate");
  });

  test("the book's details set the Flat Rate Scheme and its percentage, and the checks ask for a missing percentage", async ({ page }) => {
    await openQuickEntry(page);
    await startBook(page, "Marlow Joinery");
    await enterFigures(page, { "uk-sales": MARLOW["uk-sales"] });
    await saveBook(page);
    await page.getByRole("button", { name: "Open the book" }).click();
    await openView(page, "business-details");
    await expect(page.locator('.read-only-field:has(dt:text-is("Basis of accounting")) dd').first()).toHaveText("Cash basis");
    await page.getByLabel("The business uses the Flat Rate Scheme").check();
    await expect(page.locator("#toast")).toContainText("The business uses the Flat Rate Scheme.");
    await openView(page, "checks");
    await expect(page.locator("#view-root")).toContainText("gives no flat rate percentage");
    await openView(page, "business-details");
    await page.locator("#book-flat-rate-percent").fill("9.5");
    await page.locator("#book-flat-rate-percent").press("Enter");
    await expect(page.locator("#toast")).toContainText("Changed the flat rate percentage to 9.5%.");
    await openView(page, "book");
    const saved = linkedBook(await downloadFromTheBookTab(page));
    const kept = await readBookSource(saved.bytes, saved.name);
    expect(kept.book.entityInformation["diya-gl:vatFlatRatePercent"]).toBe(9.5);
    // 23,870.40 at 9.5% = 2,267.69.
    expect((await deriveVatReturn(kept.book, kept.lines, { periodEnd: "2026-06-30" })).boxes.box1).toBe(2267.69);
    for (const width of [1440, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      await openView(page, "business-details");
      const results = await new AxeBuilder({ page })
        .include(".flat-rate-fields")
        .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(results.violations.map((v) => `${width}: ${v.id}`)).toEqual([]);
    }
  });

  test("a company book: ltd.html takes the same rows, and its year end defaults to 31 March", async ({ page }) => {
    await openQuickEntry(page, "ltd");
    await expect(page.locator("#summary-year-end")).toHaveValue("2027-03-31");
    await startBook(page, "Marlow Joinery Ltd");
    await enterFigures(page, MARLOW);
    await expectPanel(page, GB_BOXES);
  });

  test("an address with no VAT period says what it needs", async ({ page }) => {
    await page.goto(`${baseUrl}/se.html?summary=vat&from=2026-04-01`, { waitUntil: "domcontentloaded" });
    await expect(page.locator("#empty-state-message")).toHaveText(/needs from= and to= dates/, { timeout: 30_000 });
  });

  const TOO_EARLY = {
    se: "This page covers VAT periods from the 2020 to 2021 tax year, which starts on 6 April 2020. Your period ends before that.",
    ltd: "This page covers VAT periods from the financial year that starts on 1 April 2020. Your period ends before that.",
  };
  for (const product of ["se", "ltd"]) {
    test(`${product}: a period before the site's first tax year names that year and points to filing from a spreadsheet`, async ({
      page,
    }) => {
      test.setTimeout(120_000);
      const refused = [];
      page.on("response", (response) => {
        if (response.status() >= 400) refused.push(response.url());
      });
      await submitWindows(page);
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`${baseUrl}/${product}.html?summary=vat&from=2017-04-01&to=2017-06-30`, { waitUntil: "domcontentloaded" });
      const message = page.locator("#summary-too-early");
      await expect(message.getByRole("alert")).toContainText(TOO_EARLY[product], { timeout: 30_000 });
      await expect(message).toContainText("VAT period 1 April 2017 to 30 June 2017");
      await expect(message).toContainText("File this period from the spreadsheet that holds your records for it.");
      const link = message.getByRole("link", { name: "How to file a VAT return from a spreadsheet" });
      const url = new URL(await link.getAttribute("href"));
      expect(url.origin + url.pathname).toBe(`${SUBMIT_ORIGIN}/vat-return-from-a-spreadsheet.html`);
      await expect(page.locator("#summary-business")).toHaveCount(0);
      await expect(page.locator("body")).not.toContainText(/403|cannot read/);
      expect(refused.filter((address) => address.startsWith(baseUrl))).toEqual([]);

      for (const colorScheme of ["light", "dark"]) {
        await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
        for (const width of [1440, 390, 320]) {
          await page.setViewportSize({ width, height: 900 });
          await page.screenshot({
            path: path.join(screenshotsDir, `diya-gl-summary-entry-too-early-${product}-${colorScheme}-${width}.png`),
          });
          const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
          expect(results.violations.map((v) => `${colorScheme} ${width}: ${v.id} ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
          const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
          expect(overflow, `${width} wide: the page does not scroll sideways`).toBeLessThanOrEqual(0);
        }
      }
    });
  }

  // Checks a message page at the three widths in both schemes, and keeps a screenshot of each.
  // Reduced motion stops the buttons' colour change, which axe can otherwise read part-way.
  async function expectAccessible(page, name) {
    for (const colorScheme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      for (const width of [1440, 390, 320]) {
        await page.setViewportSize({ width, height: 900 });
        await page.screenshot({ path: path.join(screenshotsDir, `diya-gl-summary-entry-${name}-${colorScheme}-${width}.png`) });
        const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
        expect(results.violations.map((v) => `${colorScheme} ${width}: ${v.id} ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow, `${width} wide: the page does not scroll sideways`).toBeLessThanOrEqual(0);
      }
    }
  }

  // The year after the last one that app/data holds a file for.
  const nextYear = (regime) =>
    Math.max(
      ...fs
        .readdirSync(path.join(process.cwd(), "app/data"))
        .map((file) => new RegExp(`^${regime}-(\\d{4})`).exec(file))
        .filter(Boolean)
        .map((match) => Number(match[1])),
    ) + 1;

  for (const [product, words] of [
    ["se", (year) => `the ${year} to ${year + 1} tax year`],
    ["ltd", (year) => `the financial year that starts on 1 April ${year}`],
  ]) {
    test(`${product}: a period after the site's last tax year says the site has no rates yet and which years it has`, async ({ page }) => {
      test.setTimeout(120_000);
      const year = nextYear(product);
      await submitWindows(page);
      await page.goto(`${baseUrl}/${product}.html?summary=vat&from=${year}-07-01&to=${year}-09-30`, { waitUntil: "domcontentloaded" });
      const message = page.locator("#summary-too-late");
      await expect(message.getByRole("alert")).toContainText(
        `This site does not have the rates for ${words(year)} yet. It has the rates from ${words(2020)} to ${words(year - 1)}.`,
        { timeout: 30_000 },
      );
      await expect(message).toContainText("File this period from the spreadsheet that holds your records for it.");
      await expect(message.getByRole("link", { name: "How to file a VAT return from a spreadsheet" })).toBeVisible();
      await expect(page.locator("body")).not.toContainText(/404|cannot read/);
      await expectAccessible(page, `too-late-${product}`);
    });
  }

  test("a period that does not end on a month end offers the quarters next to it, and the one chosen opens the quick entry", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await submitWindows(page);
    await page.goto(`${baseUrl}/se.html?summary=vat&from=2026-04-07&to=2026-07-06`, { waitUntil: "domcontentloaded" });
    const message = page.locator("#summary-not-month-end");
    await expect(message.getByRole("alert")).toContainText(
      "DIYA-GL works out VAT periods that end on the last day of a month, and 6 July 2026 is not one. The month ends next to it are 30 June 2026 and 31 July 2026.",
      {
        timeout: 30_000,
      },
    );
    await expect(message.getByRole("button")).toHaveText(["1 April to 30 June 2026", "1 May to 31 July 2026"]);
    await expect(message).toContainText(
      "If your VAT period does end on 6 July 2026, file it from the spreadsheet that holds your records for it.",
    );
    await expect(message.getByRole("link", { name: "How to file a VAT return from a spreadsheet" })).toBeVisible();
    await expectAccessible(page, "not-month-end");

    await message.getByRole("button", { name: "1 May to 31 July 2026" }).click();
    await expect(page.locator("#summary-heading")).toBeFocused();
    await expect(page.locator(".summary-period")).toHaveText("VAT period 1 May 2026 to 31 July 2026");
    expect(new URL(page.url()).search).toBe("?summary=vat&from=2026-05-01&to=2026-07-31");
    await startBook(page, "Marlow Joinery");
    await enterFigures(page, { "uk-sales": ["1000.00", "200.00"] });
    await expectPanel(page, { box1: 200, box2: 0, box3: 200, box4: 0, box5: 200, box6: 1000, box7: 0, box8: 0, box9: 0 });
  });

  test("a first VAT period opens on its own day, in an earlier month too, and its return is the library's for the book kept", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await submitWindows(page);
    await page.goto(`${baseUrl}/se.html?summary=vat&from=2026-04-10&to=2026-07-31`, { waitUntil: "domcontentloaded" });
    await startBook(page, "Marlow Joinery");
    await expect(page.locator(".summary-period")).toHaveText("VAT period 10 April 2026 to 31 July 2026");
    await expect(page.locator("#summary-heading")).toHaveText("Marlow Joinery: this VAT period's totals");
    await expect(page.locator(".summary-intro")).toContainText("Enter this VAT period's totals.");
    await expect(page.locator("#view-root")).not.toContainText("this quarter");
    await page.locator('[data-summary-split="uk-sales"]').click();
    await page.locator("#summary-uk-sales-0-date").fill("2026-04-12");
    await page.locator("#summary-uk-sales-0-net").fill("1000.00");
    await page.locator("#summary-uk-sales-0-vat").fill("200.00");
    await enterFigures(page, { "uk-costs": ["100.00", "20.00"] });
    const boxes = { box1: 200, box2: 0, box3: 200, box4: 20, box5: 180, box6: 1000, box7: 100, box8: 0, box9: 0 };
    await expectPanel(page, boxes);
    await saveBook(page);
    await expectPanel(page, boxes);
    const { bytes, name } = await downloadBook(page);
    const kept = await readBookSource(bytes, name);
    const derived = await deriveVatReturn(kept.book, kept.lines, { periodStart: "2026-04-10", periodEnd: "2026-07-31" });
    expect(derived.boxes).toEqual(boxes);

    // The quarter to 31 July alone would leave the sale of April out.
    const before = await page.evaluate(() => window.__opened.length);
    await page.getByRole("button", { name: "File with DIY Accounting Submit" }).click();
    await expect(page.locator("#summary-file-message")).toHaveText("Submit opened in a new tab with these figures.", { timeout: 30_000 });
    const opened = await page.evaluate(() => window.__opened);
    expect(opened).toHaveLength(before + 1);
    const sent = decodeFragment(opened.at(-1));
    expect(sent.period).toEqual({ periodStart: "2026-04-10", periodEnd: "2026-07-31" });
    expect(sent.figures).toMatchObject({ vatDueSales: 200, vatReclaimedCurrPeriod: 20, totalValueSalesExVAT: 1000 });
    await expectAccessible(page, "first-period-saved");
  });

  test("a first VAT period inside a quarter opens the quick entry", async ({ page }) => {
    await submitWindows(page);
    await page.goto(`${baseUrl}/ltd.html?summary=vat&from=2026-06-01&to=2026-06-30`, { waitUntil: "domcontentloaded" });
    await startBook(page, "Marlow Joinery Ltd");
    await enterFigures(page, { "uk-sales": ["1000.00", "200.00"] });
    await expectPanel(page, { box1: 200, box2: 0, box3: 200, box4: 0, box5: 200, box6: 1000, box7: 0, box8: 0, box9: 0 });
  });

  test("a period that starts before the book's months is refused for a new book, a saved one and the one the address names", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await openQuickEntry(page);
    await startBook(page, "Marlow Joinery");
    await enterFigures(page, { "uk-sales": ["1000.00", "200.00"] });
    await saveBook(page);
    const words =
      "This DIYA-GL book's months start on 1 April 2026, so the VAT period from 1 March 2026 to 30 June 2026 is not one that it can answer. The quarter that ends on 30 June 2026 starts on 1 April 2026.";
    const early = `${baseUrl}/se.html?summary=vat&from=2026-03-01&to=2026-06-30`;
    await page.setViewportSize({ width: 320, height: 700 });
    await page.goto(early, { waitUntil: "domcontentloaded" });
    const problem = page.locator("#summary-business-error");
    await expect(page.locator("#summary-offers-heading")).toHaveText("Add this VAT period to a book in this browser", { timeout: 30_000 });
    await page.getByRole("button", { name: "Add to \u2018Marlow Joinery\u2019" }).click();
    await expect(problem).toHaveText(words, { timeout: 30_000 });
    await expect(problem).toBeInViewport({ ratio: 0.99 });
    await expect(page.locator("#summary-figures")).toHaveCount(0);
    await page.locator("#summary-name").fill("Another");
    await page.getByRole("button", { name: "Continue to the figures" }).click();
    await expect(problem).toHaveText(words);

    const bookId = await page.evaluate(() => window.DiyaGlAutosave.listBooks().then((books) => books[0].bookId));
    await page.goto(`${early}&open=${bookId}`, { waitUntil: "domcontentloaded" });
    await expect(problem).toHaveText(words, { timeout: 30_000 });
    await expect(page.locator("#summary-figures")).toHaveCount(0);
  });

  test("a book whose VAT table declares the Flat Rate Scheme shows its percentage and pays it in box 1", async ({ page }) => {
    const book = buildNewBook({ product: "se", businessName: "Marlow Joinery", yearEnd: "2027-04-05", vatRegistered: true });
    book.tax = { vat: { flatRateScheme: true, flatRatePercentage: 0.125 } };
    await submitWindows(page);
    await page.goto(`${baseUrl}/se.html`, { waitUntil: "domcontentloaded" });
    await page
      .locator("#file-picker")
      .setInputFiles({ name: "own.json", mimeType: "application/json", buffer: Buffer.from(writeBookJson(book, [])) });
    await expect(page.locator("#save-status")).toHaveText(/^Saved in this browser/, { timeout: 30_000 });
    await page.goto(`${baseUrl}/se.html?summary=vat&${PERIOD}`, { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "Add to \u2018Marlow Joinery\u2019" }).click({ timeout: 30_000 });
    await expect(page.locator(".summary-flat-note")).toContainText("Flat Rate Scheme at 12.5%");
    await enterFigures(page, { "uk-sales": ["1000.00", "200.00"] });
    await expectPanel(page, { box1: 150, box2: 0, box3: 150, box4: 0, box5: 150, box6: 1200, box7: 0, box8: 0, box9: 0 });
    await expect(page.locator('.summary-box[data-box="7"] .summary-box-note')).toHaveCount(1);
  });

  test("a period that ends on the first day the site covers offers the one quarter it can work out", async ({ page }) => {
    await submitWindows(page);
    await page.goto(`${baseUrl}/se.html?summary=vat&from=2020-01-07&to=2020-04-06`, { waitUntil: "domcontentloaded" });
    await expect(page.locator("#summary-not-month-end").getByRole("button")).toHaveText(["1 February to 30 April 2020"], {
      timeout: 30_000,
    });
  });

  test("a quarter that ends in the site's first tax year opens the quick entry", async ({ page }) => {
    await submitWindows(page);
    const listRead = page.waitForResponse((response) => response.url() === `${baseUrl}/build-stamp.js`);
    await page.goto(`${baseUrl}/se.html?summary=vat&from=2020-02-01&to=2020-04-30`, { waitUntil: "domcontentloaded" });
    await listRead;
    await startBook(page, "Marlow Joinery");
    await enterFigures(page, { "uk-sales": ["1000.00", "200.00"] });
    await expectPanel(page, { box1: 200, box2: 0, box3: 200, box4: 0, box5: 200, box6: 1000, box7: 0, box8: 0, box9: 0 });
  });

  test("a figure that is not money says so and saves nothing", async ({ page }) => {
    await openQuickEntry(page);
    await startBook(page, "Marlow Joinery");
    await page.locator("#summary-uk-sales-net").fill("19,892.0x");
    await page.getByRole("button", { name: "Save the book" }).click();
    await expect(page.locator("#summary-errors")).toContainText("All UK sales: enter amounts in pounds and pence");
    await expect(page.locator("#summary-heading")).not.toHaveText("Saved in this browser");
  });

  test("each screen shows the save status, in the header's words", async ({ page }) => {
    await openQuickEntry(page);
    await expect(page.locator("#save-status")).toHaveAttribute("role", "status");
    await expectSaveLine(page, "Not saved yet", { notSaved: true });
    await startBook(page, "Marlow Joinery");
    await expectSaveLine(page, "Not saved yet", { notSaved: true });
    await enterFigures(page, { "uk-sales": ["1000.00", "200.00"] });
    await saveBook(page);
    await expectSaveLine(page, /^Saved in this browser \d\d:\d\d$/, { notSaved: false });
    await expect(page.locator(".summary-saved-actions .btn-primary")).toHaveText("File with DIY Accounting Submit");
  });

  for (const colorScheme of ["light", "dark"]) {
    test(`a browser that keeps nothing is not said to have saved the book, and the download comes first, ${colorScheme}`, async ({
      page,
    }) => {
      await page.addInitScript(() => {
        Object.defineProperty(window, "indexedDB", { configurable: true, get: () => undefined });
      });
      await page.emulateMedia({ colorScheme });
      await openQuickEntry(page);
      await startBook(page, "Marlow Joinery");
      await enterFigures(page, { "uk-sales": ["1000.00", "200.00"] });
      await page.getByRole("button", { name: "Save the book" }).click();
      await expect(page.locator("#summary-heading")).toHaveText("Marlow Joinery: this browser did not keep the book", { timeout: 30_000 });
      await expectSaveLine(page, "Not saved: download a copy", { notSaved: true });
      const first = page.locator(".summary-saved-actions .btn").first();
      await expect(first).toHaveText("Download your DIYA-GL book (.zip)");
      await expect(first).toHaveClass(/btn-primary/);
      await page.locator("#save-status").getByRole("button").click();
      await expect(first).toBeFocused();
      for (const width of [1440, 390, 320]) {
        await page.setViewportSize({ width, height: 900 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth), `${width} wide`).toBe(width);
        const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
        expect(violations.map((v) => `${v.id}: ${v.nodes.map((node) => node.target.join(" ")).join(", ")}`)).toEqual([]);
      }
    });
  }

  test("Add lines splits a row into invoice lines, which the boxes and the book follow", async ({ page }) => {
    await openQuickEntry(page);
    await startBook(page, "Marlow Joinery");
    await page.locator("#summary-uk-sales-net").fill("1000.00");
    await page.locator("#summary-uk-sales-vat").fill("200.00");
    await page.locator('[data-summary-split="uk-sales"]').click();
    await page.locator("#summary-uk-sales-0-reference").fill("101");
    await page.getByRole("button", { name: "Add another line" }).click();
    await page.locator("#summary-uk-sales-1-date").fill("2026-05-14");
    await page.locator("#summary-uk-sales-1-reference").fill("102");
    await page.locator("#summary-uk-sales-1-net").fill("500.00");
    await page.locator("#summary-uk-sales-1-vat").fill("100.00");
    await expect(page.locator("#summary-uk-sales-total")).toHaveText("Lines total: £1,500.00 net, £300.00 VAT");
    await expectPanel(page, { box1: 300, box2: 0, box3: 300, box4: 0, box5: 300, box6: 1500, box7: 0, box8: 0, box9: 0 });
    await saveBook(page);
    const { bytes, name } = await downloadBook(page);
    const kept = await readBookSource(bytes, name);
    expect(byEntry(kept.lines).map((line) => [line.postingDate, line.documentReference, line.amount, line["diya-gl:summary"]])).toEqual([
      ["2026-06-30", "101", 1200, undefined],
      ["2026-05-14", "102", 600, undefined],
    ]);
  });

  for (const colorScheme of ["light", "dark"]) {
    test(`a text box's edge stands out from its card at 3:1 in the ${colorScheme} scheme`, async ({ page }) => {
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      await openQuickEntry(page);
      const ratio = await page.locator("#summary-name").evaluate((input) => {
        // A canvas pixel gives the colour in sRGB, whatever form the style reports it in.
        const context = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", {
          willReadFrequently: true,
        });
        const luminance = (colour) => {
          context.fillStyle = colour;
          context.fillRect(0, 0, 1, 1);
          const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
          const channel = (v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
          return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
        };
        let card = input.parentElement;
        while (getComputedStyle(card).backgroundColor === "rgba(0, 0, 0, 0)") card = card.parentElement;
        const edge = luminance(getComputedStyle(input).borderTopColor);
        const behind = luminance(getComputedStyle(card).backgroundColor);
        return (Math.max(edge, behind) + 0.05) / (Math.min(edge, behind) + 0.05);
      });
      expect(ratio).toBeGreaterThanOrEqual(3);
    });
  }

  test("what is typed on the first screen stays when the window narrows to a phone's width", async ({ page }) => {
    await openQuickEntry(page);
    await page.locator("#summary-name").fill("Marlow Joinery");
    await page.getByLabel("I use the Flat Rate Scheme").check();
    await page.locator("#summary-flat-rate-percent").fill("12");
    await page.setViewportSize({ width: 390, height: 900 });
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(page.locator("#summary-name")).toHaveValue("Marlow Joinery");
    await expect(page.getByLabel("I use the Flat Rate Scheme")).toBeChecked();
    await expect(page.locator("#summary-flat-rate-percent")).toHaveValue("12");
  });

  test("each screen meets WCAG 2.2 AA at 1440, 390 and 320 wide, with no sideways scroll", async ({ page }) => {
    test.setTimeout(180_000);
    await openQuickEntry(page);
    const screens = [
      ["business", async () => {}],
      [
        "figures",
        async () => {
          await startBook(page, "Marlow Joinery");
          await enterFigures(page, MARLOW);
          await page.locator('[data-summary-split="uk-costs"]').click();
          await page.locator("#summary-uk-costs-0-reference").fill("PUR-118");
          await expectPanel(page, GB_BOXES);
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
        await page.screenshot({ path: path.join(screenshotsDir, `diya-gl-summary-entry-${screen}-${width}.png`), fullPage: true });
        const results = await new AxeBuilder({ page })
          .include("#view-root")
          .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
          .analyze();
        expect(results.violations.map((v) => `${screen} ${width}: ${v.id} ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow, `${screen} ${width} wide: the page does not scroll sideways`).toBeLessThanOrEqual(0);
        for (const target of await page
          .locator("#view-root button, #view-root select, #view-root input:not([type=checkbox]):not([type=radio])")
          .all()) {
          if (!(await target.isVisible())) continue;
          const box = await target.boundingBox();
          expect(box.height, `${screen} ${width} wide: a target is at least 24 pixels high`).toBeGreaterThanOrEqual(24);
        }
      }
    }
  });
});
