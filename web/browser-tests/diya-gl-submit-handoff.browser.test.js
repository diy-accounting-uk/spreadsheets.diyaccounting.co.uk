// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-submit-handoff.browser.test.js
//
// "File with DIY Accounting Submit" on the Book tab: offered only where the product's manifest
// and the book allow a filing, derives the figures in the browser, and opens Submit's filing
// page with them in the URL fragment.

import { test, expect } from "@playwright/test";
import path from "node:path";
import { startStaticServer } from "./serve.js";
import { openedBy, readSaveLink } from "./diya-gl-views.js";

const publicDir = path.join(process.cwd(), "web/diya-gl.co.uk/public");
const SUBMIT_ORIGIN = "https://submit.test.invalid";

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

async function openBook(page, product, example) {
  await page.addInitScript((origin) => {
    window.DIYA_GL_SUBMIT_TEST_ORIGIN = origin;
    window.__opened = [];
    window.open = (url) => {
      window.__opened.push(url);
      return null;
    };
  }, SUBMIT_ORIGIN);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${baseUrl}/${product}.html?example=${example}`, { waitUntil: "domcontentloaded" });
  await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });
}

async function openBookTab(page) {
  await page.locator('.tab-btn[data-view="book"]').click();
  await expect(page.locator("#view-root .book-submit, #view-root .book-downloads").first()).toBeVisible();
}

// The dialog lists the book's VAT quarters; any other period end goes in the date field.
async function chooseAnotherPeriodEnd(page) {
  await expect(page.locator('#submit-handoff-period option[value="another"]')).toBeAttached({ timeout: 30_000 });
  await page.locator("#submit-handoff-period").selectOption("another");
  await expect(page.locator("#submit-handoff-period-date")).toBeVisible();
}

// The boxes a VAT returns view quarter prints, by HMRC field: box 1 is vatDueSales and so on.
const BOX_FIELDS = {
  1: "vatDueSales",
  2: "vatDueAcquisitions",
  4: "vatReclaimedCurrPeriod",
  6: "totalValueSalesExVAT",
  7: "totalValuePurchasesExVAT",
  8: "totalValueGoodsSuppliedExVAT",
  9: "totalAcquisitionsExVAT",
};

async function viewQuarterBoxes(page, quarter) {
  await page.locator('.tab-btn[data-view="vat-returns"]').click();
  const form = page.locator(".form-render").filter({ has: page.locator(".form-name", { hasText: new RegExp(`^Quarter ${quarter}\\b`) }) });
  await expect(form).toHaveCount(1, { timeout: 30_000 });
  const rows = await form.locator(".form-row").evaluateAll((rowEls) =>
    rowEls.map((row) => ({
      chip: (row.querySelector(".box-chip") || {}).textContent || "",
      amount: (row.querySelector(".form-amount-box") || {}).textContent || "",
    })),
  );
  const boxes = {};
  for (const row of rows) {
    const box = Number((row.chip.match(/\d+/) || [])[0]);
    if (!BOX_FIELDS[box]) continue;
    const text = row.amount.replace(/[£,\s]/g, "");
    const negative = /^\(.*\)$/.test(text) || text.startsWith("-");
    const value = Number(text.replace(/[()-]/g, "")) || 0;
    boxes[BOX_FIELDS[box]] = negative ? -value : value;
  }
  return boxes;
}

async function quarterOneFragment(page) {
  await page.evaluate(() => (window.__opened = []));
  await openBookTab(page);
  await page.getByRole("button", { name: "File with DIY Accounting Submit: VAT return" }).click();
  const period = page.locator("#submit-handoff-period");
  await expect(period.locator("option").first()).toHaveText(/^Quarter 1, period ending \d{4}-\d{2}-\d{2}$/, { timeout: 30_000 });
  await period.selectOption({ index: 0 });
  await page.locator("#submit-handoff-go").click();
  await expect(page.locator("#submit-handoff")).toHaveCount(0, { timeout: 30_000 });
  const opened = await page.evaluate(() => window.__opened);
  expect(opened).toHaveLength(1);
  return decodeFragment(opened[0]);
}

function decodeFragment(url) {
  const hash = new URL(url).hash;
  expect(hash.startsWith("#books=")).toBe(true);
  const base64 = hash.slice("#books=".length).replace(/-/g, "+").replace(/_/g, "/");
  const binary = Buffer.from(base64, "base64").toString("utf-8");
  return JSON.parse(binary);
}

test.describe("DIYA-GL books: file with DIY Accounting Submit", () => {
  test("a self employed book offers the quarterly update and opens Submit's period page with the figures", async ({ page }) => {
    await openBook(page, "se", "se-brickwork-pro-vat");
    await openBookTab(page);
    await page.getByRole("button", { name: "File with DIY Accounting Submit: Income Tax quarterly update" }).click();
    await expect(page.locator("#submit-handoff")).toBeVisible();
    await expect(page.locator("#submit-handoff-kind")).toHaveValue("itsa-quarterly");
    await expect(page.locator("#submit-handoff-go")).toBeEnabled({ timeout: 30_000 });
    await page.locator("#submit-handoff-go").click();
    await expect(page.locator("#submit-handoff")).toHaveCount(0);

    const opened = await page.evaluate(() => window.__opened);
    expect(opened).toHaveLength(1);
    expect(
      opened[0].startsWith(
        `${SUBMIT_ORIGIN}/hmrc/itsa/selfEmploymentPeriod.html?utm_source=diya-gl&utm_medium=book-tab&utm_campaign=se#books=`,
      ),
    ).toBe(true);
    const sent = decodeFragment(opened[0]);
    expect(sent.kind).toBe("itsa-quarterly");
    expect(sent.period.taxYear).toMatch(/^\d{4}-\d{2}$/);
    expect(Object.keys(sent.figures).sort()).toEqual(["periodDisallowableExpenses", "periodExpenses", "periodIncome"]);
    expect(sent.packageVersion).toMatch(/^\d+\.\d+\.\d+/);
  });

  test("a VAT registered company book offers its five VAT quarters, and another period end", async ({ page }) => {
    await openBook(page, "ltd", "ltd-brickwork-pro-vat");
    await openBookTab(page);
    await page.getByRole("button", { name: "File with DIY Accounting Submit: VAT return" }).click();
    const options = page.locator("#submit-handoff-period option");
    await expect(options).toHaveCount(6, { timeout: 30_000 });
    const labels = await options.allInnerTexts();
    expect(labels.slice(0, 5).map((label) => label.replace(/\d{4}-\d{2}-\d{2}$/, "<date>"))).toEqual(
      [1, 2, 3, 4, 5].map((quarter) => `Quarter ${quarter}, period ending <date>`),
    );
    expect(labels[5]).toBe("Another period end");
    await expect(page.locator("#submit-handoff-period-date")).toBeHidden();
  });

  test("Quarter 1's fragment carries the VAT returns view's Quarter 1 boxes, and still does after an edit", async ({ page }) => {
    await openBook(page, "ltd", "ltd-brickwork-pro-vat");
    const before = await viewQuarterBoxes(page, 1);
    const sentBefore = await quarterOneFragment(page);
    expect(sentBefore.figures).toEqual(before);

    // One more standard-rated sale in Quarter 1: a copy of the quarter's first sale.
    await page.evaluate(async (periodEnd) => {
      const { lines } = window.DiyaGlPage.currentBook();
      const sale = lines.find((line) => line.sourceJournalID === "sales" && String(line.postingDate).slice(0, 10) <= periodEnd);
      const added = Object.assign({}, sale, { entryNumber: sale.entryNumber + "-Q1", detailComment: "Another Quarter 1 sale" });
      await window.DiyaGlPage.setLines(lines.concat([added]), "add a Quarter 1 sale");
    }, sentBefore.period.periodEnd);

    const after = await viewQuarterBoxes(page, 1);
    expect(after.vatDueSales).toBeGreaterThan(before.vatDueSales);
    const sentAfter = await quarterOneFragment(page);
    expect(sentAfter.period.periodEnd).toBe(sentBefore.period.periodEnd);
    expect(sentAfter.figures).toEqual(after);
  });

  test("a VAT registered company book offers a VAT return for a period end date", async ({ page }) => {
    await openBook(page, "ltd", "ltd-brickwork-pro-vat");
    await openBookTab(page);
    await page.getByRole("button", { name: "File with DIY Accounting Submit: VAT return" }).click();
    await chooseAnotherPeriodEnd(page);
    await page.locator("#submit-handoff-period-date").fill("2025-12-31");
    await page.locator("#submit-handoff-go").click();
    await expect(page.locator("#submit-handoff")).toHaveCount(0, { timeout: 30_000 });

    const opened = await page.evaluate(() => window.__opened);
    expect(opened).toHaveLength(1);
    expect(
      opened[0].startsWith(`${SUBMIT_ORIGIN}/hmrc/vat/submitVat.html?utm_source=diya-gl&utm_medium=book-tab&utm_campaign=ltd#books=`),
    ).toBe(true);
    const sent = decodeFragment(opened[0]);
    expect(sent.kind).toBe("vat");
    expect(sent.period.periodEnd).toBe("2025-12-31");
    expect(Object.keys(sent.figures)).toHaveLength(7);
  });

  test("a VAT return whose boxes follow the lines' tax codes says how they differ from the workbook before it opens Submit", async ({
    page,
  }) => {
    await openBook(page, "ltd", "ltd-scenario-full");
    await openBookTab(page);
    await page.getByRole("button", { name: "File with DIY Accounting Submit: VAT return" }).click();
    await chooseAnotherPeriodEnd(page);
    await page.locator("#submit-handoff-period-date").fill("2025-09-30");
    await page.locator("#submit-handoff-go").click();
    await expect(page.locator("#submit-handoff-message")).toContainText("follow each line's tax code", { timeout: 30_000 });
    await expect(page.locator("#submit-handoff-message")).toContainText("(workbook £");
    await expect(page.locator("#submit-handoff-go")).toHaveText("Open Submit with these figures");
    expect(await page.evaluate(() => window.__opened)).toHaveLength(0);

    await page.locator("#submit-handoff-period-date").fill("2025-12-31");
    await expect(page.locator("#submit-handoff-go")).toHaveText("Open Submit");
    await page.locator("#submit-handoff-go").click();
    await expect(page.locator("#submit-handoff-go")).toHaveText("Open Submit with these figures", { timeout: 30_000 });
    await page.locator("#submit-handoff-go").click();
    await expect(page.locator("#submit-handoff")).toHaveCount(0, { timeout: 30_000 });

    const opened = await page.evaluate(() => window.__opened);
    expect(opened).toHaveLength(1);
    const sent = decodeFragment(opened[0]);
    expect(sent.period.periodEnd).toBe("2025-12-31");
    // An unchanged example is not kept in this browser, so it has no bookId, and its book is larger than the link carries.
    expect(Object.keys(sent).sort()).toEqual(["figures", "kind", "packageVersion", "period", "product", "sourceFileName"]);
    expect(sent.product).toBe("ltd");
    expect(Object.keys(sent.figures)).toHaveLength(7);
  });

  test("the VAT view of a VAT registered company book files a quarter with its figures and a tagged link", async ({ page }) => {
    await openBook(page, "ltd", "ltd-brickwork-pro-vat");
    await page.locator('.tab-btn[data-view="vat-returns"]').click();
    const action = page.getByRole("link", { name: "File this VAT return" }).first();
    await expect(action).toBeVisible();
    await expect(action).toHaveAttribute(
      "href",
      `${SUBMIT_ORIGIN}/hmrc/vat/submitVat.html?utm_source=diya-gl&utm_medium=book-vat&utm_campaign=ltd`,
    );
    const periodEnd = await action.getAttribute("data-submit-vat-period-end");
    expect(periodEnd).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    await action.click();
    await expect(page.locator("#submit-handoff-kind")).toHaveValue("vat");
    await expect(page.locator("#submit-handoff-period")).toHaveValue(periodEnd);
    await page.locator("#submit-handoff-go").click();
    await expect(page.locator("#submit-handoff")).toHaveCount(0, { timeout: 30_000 });

    const opened = await page.evaluate(() => window.__opened);
    expect(opened).toHaveLength(1);
    expect(
      opened[0].startsWith(`${SUBMIT_ORIGIN}/hmrc/vat/submitVat.html?utm_source=diya-gl&utm_medium=book-vat&utm_campaign=ltd#books=`),
    ).toBe(true);
    const sent = decodeFragment(opened[0]);
    expect(sent.period.periodEnd).toBe(periodEnd);
    expect(Object.keys(sent.figures)).toHaveLength(7);
  });

  test("the VAT view of a book that is not VAT registered says it makes no VAT return and offers no filing", async ({ page }) => {
    await openBook(page, "ltd", "ltd-brickwork-pro-nonvat");
    await page.locator('.tab-btn[data-view="vat-returns"]').click();
    await expect(page.locator("#view-root .vat-not-registered")).toHaveText(
      "This company is not VAT registered, so it makes no VAT return.",
    );
    await expect(page.getByRole("link", { name: "File this VAT return" })).toHaveCount(0);
  });

  test("a company book that is not VAT registered offers no filing", async ({ page }) => {
    await openBook(page, "ltd", "ltd-brickwork-pro-nonvat");
    await openBookTab(page);
    await expect(page.locator("[data-submit-kind]")).toHaveCount(0);
  });

  test("a Basic Sole Trader book offers no filing", async ({ page }) => {
    await openBook(page, "bst", "bst-scenario-basic");
    await openBookTab(page);
    await expect(page.locator("[data-submit-kind]")).toHaveCount(0);
  });
});

// A sample book's diya-gl:sample table goes to Submit, which refuses to file from it; an ordinary
// book sends no such key. The sample is opened from a diya-gl JSON file the way a customer opens
// one, edited, saved as a DIYA-GL book and opened again.
async function marlowSampleJson() {
  const engine = await import("../../app/lib/diya-gl-engine.js");
  const { parse } = await import("smol-toml");
  const { readFileSync } = await import("node:fs");
  const rateData = parse(readFileSync(path.join(process.cwd(), "app/data/ltd-2026.toml"), "utf8"));
  const { book, lines } = engine.sampleBook("marlow-joinery", "2026-09-30", rateData);
  return Buffer.from(engine.writeBookJson(book, lines));
}

async function openFile(page, file) {
  await page.addInitScript((origin) => {
    window.DIYA_GL_SUBMIT_TEST_ORIGIN = origin;
    window.__opened = [];
    window.open = (url) => {
      window.__opened.push(url);
      return null;
    };
  }, SUBMIT_ORIGIN);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${baseUrl}/ltd.html`, { waitUntil: "domcontentloaded" });
  await page.locator("#file-picker").setInputFiles(file);
  await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });
}

test.describe("DIYA-GL books: a sample book's marker in the hand-off to Submit", () => {
  const MARKER = { scenario: "marlow-joinery", asOf: "2026-09-30" };

  test("the Marlow Joinery sample sends diya-gl:sample, after an edit, and after a save and a reopen", async ({ page, browser }) => {
    await openFile(page, { name: "marlow-joinery-diya-gl.json", mimeType: "application/json", buffer: await marlowSampleJson() });
    expect((await quarterOneFragment(page))["diya-gl:sample"]).toEqual(MARKER);

    await page.evaluate(async () => {
      const { lines } = window.DiyaGlPage.currentBook();
      const sale = lines.find((line) => line.sourceJournalID === "sales");
      const added = Object.assign({}, sale, { entryNumber: sale.entryNumber + "-X", detailComment: "Another sale" });
      await window.DiyaGlPage.setLines(lines.concat([added]), "add a sale");
    });
    expect((await quarterOneFragment(page))["diya-gl:sample"]).toEqual(MARKER);

    await page.locator('.tab-btn[data-view="book"]').click();
    const link = await openedBy(page, () => page.getByRole("button", { name: "Save on DIY Accounting Submit" }).click());
    const saved = Buffer.from(JSON.stringify(readSaveLink(link).carried.book), "utf8");
    const reopened = await browser.newPage();
    await openFile(reopened, { name: "marlow-joinery.json", mimeType: "application/json", buffer: saved });
    expect((await quarterOneFragment(reopened))["diya-gl:sample"]).toEqual(MARKER);
    await reopened.close();
  });

  test("an ordinary company book sends no diya-gl:sample key", async ({ page }) => {
    await openBook(page, "ltd", "ltd-brickwork-pro-vat");
    expect(Object.keys(await quarterOneFragment(page))).not.toContain("diya-gl:sample");
  });
});
