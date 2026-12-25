// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-se.browser.test.js
//
// The Self Employed page (diya-gl/se.html) against the manifest it mounts
// (diya-gl/products/se.js): every example loads with no uncaught error and
// nothing blocked by the content security policy, every view renders a
// figure R can be joined to, the year total is the profit and loss
// account's own turnover as report.js computes it, the journal switch shows
// one of the five journals at a time, the bank book's closing balance is
// the March tab's own cell, an edit recalculates the whole book, and the
// new-book form builds an empty Self Employed book.

import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { submitTakes } from "./submit-answer.js";
import { startStaticServer } from "./serve.js";
import { s2 } from "./r-sources.js";
import { BANK_LAYOUTS } from "../../app/products/se.js";
import { openView } from "./diya-gl-views.js";

const publicDir = path.join(process.cwd(), "web/diya-gl.co.uk/public");
const screenshotsDir = path.join(process.cwd(), "reports/screenshots");
const BOOK_DIR = "examples/precision-code-ltd/advanced";
const FEATURED_EXAMPLE = "se-scenario-advanced";
const OPEN_MONTH = "2025-04";

const SE_EXAMPLES = JSON.parse(fs.readFileSync(path.join(process.cwd(), "scripts/example-books.json"), "utf-8")).se;

const TURNOVER_KEY = "cell/Financialaccounts.xlsx!Profit & Loss Account!B9";
const BANK_CLOSING_KEY = "cell/Bank.xlsx!Mar!A2";
const BANK_OPENING_KEY = "cell/Bank.xlsx!Mar!A1";
const CASH_OPENING_KEY = "cell/Cash.xlsx!Mar!A1";
// The interface's first and last period rows: the two months before the
// accounting year opens and the third one after it closes.
const VATINTERFACE_FIRST_ROW = 4;
const VATINTERFACE_LAST_ROW = 20;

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

function seUrl(search) {
  return `${baseUrl}/se.html${search || ""}`;
}

// Every uncaught error and every console error the page raises while a test
// drives it, so a view that throws is a failure rather than a blank panel.
function watchForErrors(page) {
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  return errors;
}

async function openExample(page, key) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(seUrl(`?example=${key}`), { waitUntil: "domcontentloaded" });
  await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });
}

function money(text) {
  return Number(String(text).replace(/[£,\s]/g, ""));
}

// Excel keeps a date as the days since 1899-12-30; the page prints the day
// the serial names, so a date cell meets its report figure on the day.
const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// A workbook day serial as the page prints it, 5 Apr 2026.
function printedDate(serial) {
  const date = new Date(Date.UTC(1899, 11, 30) + serial * 86400000);
  return `${date.getUTCDate()} ${SHORT_MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

// S2 for the featured book, computed under the Self Employed package.
function seReport() {
  return s2(BOOK_DIR, "se-advanced", "se");
}

function reportFigure(key) {
  const entry = seReport().get(key);
  if (!entry) throw new Error(`report.json carries no value for ${key}`);
  return Number(entry.value);
}

function aprilBankLineCount() {
  return fs
    .readFileSync(path.join(process.cwd(), BOOK_DIR, "lines.jsonl"), "utf-8")
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line))
    .filter(
      (line) =>
        line.sourceJournalID === "bank" &&
        String(line["diya-gl:bankAccountID"]) === "current-account" &&
        line.postingDate.startsWith(OPEN_MONTH),
    ).length;
}

function aprilLinesOn(journal) {
  return fs
    .readFileSync(path.join(process.cwd(), BOOK_DIR, "lines.jsonl"), "utf-8")
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line))
    .filter((line) => line.postingDate.startsWith(OPEN_MONTH))
    .filter(
      journal === "cash"
        ? (line) => line.sourceJournalID === "bank" && String(line["diya-gl:bankAccountID"]) === "cash-account"
        : (line) => line.sourceJournalID === journal,
    );
}

test.describe("DIYA-GL books — the Self Employed page", () => {
  test("every Self Employed example loads with no uncaught error and nothing the policy blocks", async ({ page }) => {
    expect(SE_EXAMPLES.length).toBeGreaterThan(0);
    for (const example of SE_EXAMPLES) {
      const errors = watchForErrors(page);
      await openExample(page, example.key);
      await expect(page.locator("#app-title .title-business")).toHaveText(example.name);
      expect(errors.filter((text) => /Content Security Policy|Refused to/i.test(text))).toEqual([]);
      expect(errors, `${example.key} loaded without error`).toEqual([]);
    }
  });

  test("the mounted manifest is the Self Employed one and the tab strip is its view list", async ({ page }) => {
    await openExample(page, FEATURED_EXAMPLE);
    expect(await page.evaluate(() => window.DiyaGlPage.manifest.id)).toBe("se");
    expect(await page.evaluate(() => window.DIYA_GL_SNAPSHOT.book.entityInformation["diya-gl:product"])).toBe("SelfEmployed");
    const tabIds = await page.locator(".tab-btn[data-view]").evaluateAll((tabs) => tabs.map((tab) => tab.getAttribute("data-view")));
    const manifestIds = await page.evaluate(() => window.DiyaGlPage.manifest.views.map((view) => view.id));
    expect([...tabIds].sort()).toEqual(["summary", "checks", "book", ...manifestIds].sort());
  });

  test("the year total is the profit and loss account's own turnover", async ({ page }) => {
    await openExample(page, FEATURED_EXAMPLE);
    const cell = page.locator(`tfoot.year-totals td[data-r-key*="${TURNOVER_KEY}"]`);
    await expect(cell).toHaveCount(1);
    const shown = money(await cell.innerText());
    const expected = reportFigure(TURNOVER_KEY);
    expect(Math.abs(shown - expected) < 0.005).toBe(true);
    // Breakability: the same comparison against a corrupted report figure fails.
    expect(Math.abs(shown - (expected + 0.01)) < 0.005).toBe(false);
  });

  test("every view renders and carries at least one report key", async ({ page }) => {
    const errors = watchForErrors(page);
    await openExample(page, FEATURED_EXAMPLE);
    const viewIds = await page.evaluate(() => window.DiyaGlPage.manifest.views.map((view) => view.id));
    for (const viewId of viewIds) {
      await openView(page, viewId);
      await expect(page.locator(`.tab-btn[data-view="${viewId}"]`)).toHaveAttribute("aria-current", "page");
      expect(await page.locator("#view-root [data-r-key]").count(), `${viewId} renders a report key`).toBeGreaterThan(0);
    }
    expect(errors).toEqual([]);
  });

  // June is the one month the fixture carries a subcontractor payment with
  // CIS tax withheld on (see se-scenario-advanced.toml's PUR-CIS-001 line),
  // so it is the month that proves all six figures against the fixture's
  // own values rather than a run of zeroes.
  test("the year view's month card carries the mileage-and-CIS strip, against the fixture's own June figures", async ({ page }) => {
    await openExample(page, FEATURED_EXAMPLE);
    await page.locator('.year-row[data-month="2025-06"]').click();
    const strip = page.locator(".month-detail-row .month-card-strip");
    await expect(strip).toHaveCount(1);

    const MONEY_KEYS = [
      "cell/Purchases.xlsx!Jun!G2",
      "cell/Purchases.xlsx!Jun!A2",
      "cell/Sales.xlsx!Jun!W1",
      "cell/Sales.xlsx!Jun!X1",
      "cell/Purchases.xlsx!Jun!AD1",
    ];
    for (const key of MONEY_KEYS) {
      const figure = strip.locator(`[data-r-key*="${key}"]`);
      await expect(figure, key).toHaveCount(1);
      expect(Math.abs(money(await figure.innerText()) - reportFigure(key)) < 0.005, key).toBe(true);
    }

    // C2 is business miles, a count rather than money: no pound sign, and
    // June's running total is the fixture's own three months of mileage.
    const milesKey = "cell/Purchases.xlsx!Jun!C2";
    const miles = strip.locator(`[data-r-key*="${milesKey}"]`);
    await expect(miles, milesKey).toHaveCount(1);
    const milesText = (await miles.innerText()).trim();
    expect(milesText).not.toMatch(/£/);
    expect(Number(milesText.replace(/,/g, ""))).toBe(Math.round(reportFigure(milesKey)));

    fs.mkdirSync(screenshotsDir, { recursive: true });
    await strip.scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(screenshotsDir, "se-t28-month-strip.png"), fullPage: false });
  });

  test("the journal switch shows one of the five journals at a time", async ({ page }) => {
    await openExample(page, FEATURED_EXAMPLE);
    const journalIds = await page
      .locator(".journal-switch [data-journal-switch]")
      .evaluateAll((buttons) => buttons.map((button) => button.getAttribute("data-journal-switch")));
    expect(journalIds).toEqual(["sales", "purchases", "bank", "cash", "payroll"]);
    await expect(page.locator(".entries-table")).toHaveCount(1);
    await expect(page.locator('.entries-table[data-journal="sales"]')).toBeVisible();

    await page.locator('[data-journal-switch="bank"]').click();
    await expect(page.locator('.entries-table[data-journal="bank"]')).toBeVisible();
    await expect(page.locator(".entries-table")).toHaveCount(1);
    await expect(page.locator('.entries-table[data-journal="bank"] tr.entry-row')).toHaveCount(aprilBankLineCount());
  });

  test("the cash and payroll journals carry a real chart of accounts, not an empty one", async ({ page }) => {
    await openExample(page, FEATURED_EXAMPLE);

    await page.locator('[data-journal-switch="cash"]').click();
    const cashTable = page.locator('.entries-table[data-journal="cash"]');
    await expect(cashTable).toBeVisible();
    await expect(cashTable.locator("tr.entry-row")).toHaveCount(aprilLinesOn("cash").length);
    await expect(cashTable.locator("tr.entry-row .entry-account-select option:checked").first()).toHaveText(/ — Cash account$/);
    await expect(cashTable.locator(".entry-add-account option")).toHaveCount(1);

    await page.locator('[data-journal-switch="payroll"]').click();
    const payrollTable = page.locator('.entries-table[data-journal="payroll"]');
    await expect(payrollTable).toBeVisible();
    await expect(payrollTable.locator("tr.entry-row")).toHaveCount(aprilLinesOn("payroll").length);
    const payrollAccounts = await payrollTable.locator("tr.entry-row .entry-account-select option:checked").allTextContents();
    const payrollNames = payrollAccounts.map((text) => text.split(" — ")[1]);
    expect(payrollNames.sort()).toEqual(["Directors wages (non-PAYE)", "Employee wages (non-PAYE)", "Employee wages (non-PAYE)"]);
    await expect(payrollTable.locator(".entry-add-account option")).toHaveCount(2);
  });

  test("the bank, cash and payroll add rows render each journal's own descriptor controls", async ({ page }) => {
    await openExample(page, FEATURED_EXAMPLE);

    await page.locator('[data-journal-switch="bank"]').click();
    const bankAdd = page.locator('.entries-table[data-journal="bank"] .entry-add-row');
    for (const field of ["date", "account", "direction", "code", "detail", "amount"]) {
      await expect(bankAdd.locator(`[data-add-field="${field}"]`), field).toHaveCount(1);
    }
    // The account field defaults to the bank grid's first chart account
    // (current-account, Bank.xlsx) and the direction to Receipt, so the code select's
    // initial options are Bank.xlsx's own receipt codes.
    await expect(bankAdd.locator('[data-add-field="code"] option')).toHaveCount(BANK_LAYOUTS["Bank.xlsx"].receiptCodes.size);

    await page.locator('[data-journal-switch="cash"]').click();
    const cashAdd = page.locator('.entries-table[data-journal="cash"] .entry-add-row');
    for (const field of ["date", "account", "direction", "code", "detail", "amount"]) {
      await expect(cashAdd.locator(`[data-add-field="${field}"]`), field).toHaveCount(1);
    }
    await expect(cashAdd.locator('[data-add-field="code"] option')).toHaveCount(BANK_LAYOUTS["Cash.xlsx"].receiptCodes.size);

    await page.locator('[data-journal-switch="payroll"]').click();
    const payrollAdd = page.locator('.entries-table[data-journal="payroll"] .entry-add-row');
    for (const field of ["date", "account", "employee", "incomeTax", "employeeNI", "employerNI", "amount"]) {
      await expect(payrollAdd.locator(`[data-add-field="${field}"]`), field).toHaveCount(1);
    }
    // The book's own employee register carries three employees.
    await expect(payrollAdd.locator("#payslip-employees option")).toHaveCount(3);
  });

  test("the bank add row's code options switch from receipt codes to payment codes when the direction changes", async ({ page }) => {
    await openExample(page, FEATURED_EXAMPLE);
    await page.locator('[data-journal-switch="bank"]').click();
    const bankAdd = page.locator('.entries-table[data-journal="bank"] .entry-add-row');

    await expect(bankAdd.locator('[data-add-field="code"] option')).toHaveCount(BANK_LAYOUTS["Bank.xlsx"].receiptCodes.size);
    await bankAdd.locator('[data-add-field="direction"]').selectOption("C");
    await expect(bankAdd.locator('[data-add-field="code"] option')).toHaveCount(BANK_LAYOUTS["Bank.xlsx"].paymentCodes.size);
    await bankAdd.locator('[data-add-field="direction"]').selectOption("D");
    await expect(bankAdd.locator('[data-add-field="code"] option')).toHaveCount(BANK_LAYOUTS["Bank.xlsx"].receiptCodes.size);
  });

  test("the bank book's closing balance is the March tab's own cell", async ({ page }) => {
    await openExample(page, FEATURED_EXAMPLE);
    await openView(page, "bank");
    await expect(page.locator(".account-switch [data-account]")).toHaveCount(2);
    const cell = page.locator(`#view-root [data-r-key*="${BANK_CLOSING_KEY}"]`);
    await expect(cell).toHaveCount(1);
    expect(Math.abs(money(await cell.innerText()) - reportFigure(BANK_CLOSING_KEY)) < 0.005).toBe(true);

    await page.locator('[data-account="cash-account"]').click();
    await expect(page.locator(`#view-root [data-r-key*="cell/Cash.xlsx!Mar!A2"]`)).toHaveCount(1);
  });

  test("the bank book's opening balances are the month tabs' own cells", async ({ page }) => {
    await openExample(page, FEATURED_EXAMPLE);
    await openView(page, "bank");

    const opening = page.locator(`#view-root [data-r-key*="${BANK_OPENING_KEY}"]`);
    await expect(opening).toHaveCount(1);
    const expected = reportFigure(BANK_OPENING_KEY);
    expect(Math.abs(money(await opening.innerText()) - expected) < 0.005).toBe(true);
    // Breakability: the same comparison against a corrupted report figure fails.
    expect(Math.abs(money(await opening.innerText()) - (expected + 0.01)) < 0.005).toBe(false);

    // Every month prints an opening balance; March's is the one the read
    // scope carries, so it is the one that takes a key.
    const balances = page.locator("#view-root .register-table").first();
    expect(await balances.locator("tbody tr").count()).toBe(12);

    await page.locator('[data-account="cash-account"]').click();
    const cashOpening = page.locator(`#view-root [data-r-key*="${CASH_OPENING_KEY}"]`);
    await expect(cashOpening).toHaveCount(1);
    expect(Math.abs(money(await cashOpening.innerText()) - reportFigure(CASH_OPENING_KEY)) < 0.005).toBe(true);
  });

  test("each VAT return names the period and the payment date its own sheet carries", async ({ page }) => {
    await openExample(page, FEATURED_EXAMPLE);
    await openView(page, "vat");

    for (const quarter of [1, 2, 3, 4, 5]) {
      for (const cell of ["G5", "G7"]) {
        const key = `cell/Vat.xlsx!VATQtr${quarter}!${cell}`;
        const box = page.locator(`#view-root [data-r-key*="${key}"]`);
        await expect(box, key).toHaveCount(1);
        expect((await box.innerText()).trim(), key).toBe(printedDate(reportFigure(key)));
      }
    }
  });

  test("a business that is not VAT registered gets the sentence and no box; a registered one gets the five returns", async ({ page }) => {
    const errors = watchForErrors(page);
    await openExample(page, "se-brickwork-pro-nonvat");
    await openView(page, "vat");
    await expect(page.locator("#view-root h2").first()).toHaveText("VAT returns");
    await expect(page.locator("#view-root .vat-not-registered")).toHaveText(
      "This business is not VAT registered, so it makes no VAT return.",
    );
    await expect(page.locator("#view-root .form-render")).toHaveCount(0);
    await expect(page.locator("#view-root .box-chip")).toHaveCount(0);
    await expect(page.locator('#view-root [data-r-key*="cell/Vat.xlsx!VATQtr"]')).toHaveCount(0);

    await openExample(page, "se-brickwork-pro-vat");
    await openView(page, "vat");
    await expect(page.locator("#view-root .vat-not-registered")).toHaveCount(0);
    await expect(page.locator("#view-root .form-render")).toHaveCount(5);
    expect(errors).toEqual([]);
  });

  test("the VAT view carries the interface table under a disclosure", async ({ page }) => {
    await openExample(page, FEATURED_EXAMPLE);
    await openView(page, "vat");

    const disclosure = page.locator("#view-root details.vat-interface");
    await expect(disclosure).toHaveCount(1);
    expect(await disclosure.evaluate((el) => el.open)).toBe(false);

    await disclosure.locator("summary").click();
    expect(await disclosure.evaluate((el) => el.open)).toBe(true);

    // The first row is the earliest VAT period the interface carries and the
    // last the latest, each read against the report's own figure for it.
    for (const row of [VATINTERFACE_FIRST_ROW, VATINTERFACE_LAST_ROW]) {
      const periodKey = `cell/Vat.xlsx!Vatinterface!B${row}`;
      const period = disclosure.locator(`[data-r-key*="${periodKey}"]`);
      await expect(period, periodKey).toHaveCount(1);
      expect((await period.innerText()).trim(), periodKey).toBe(printedDate(reportFigure(periodKey)));

      for (const column of ["D", "F", "H", "J"]) {
        const key = `cell/Vat.xlsx!Vatinterface!${column}${row}`;
        const figure = disclosure.locator(`[data-r-key*="${key}"]`);
        await expect(figure, key).toHaveCount(1);
        expect(Math.abs(money(await figure.innerText()) - reportFigure(key)) < 0.005, key).toBe(true);
      }
    }

    // The two rows before the first accounting month close no quarter, so
    // the sheet leaves their quarter columns empty and R carries no entry
    // for them; every later row carries all four.
    await expect(disclosure.locator(`[data-r-key*="cell/Vat.xlsx!Vatinterface!E${VATINTERFACE_FIRST_ROW}"]`)).toHaveCount(0);
    for (const column of ["E", "G", "I", "K"]) {
      const key = `cell/Vat.xlsx!Vatinterface!${column}${VATINTERFACE_LAST_ROW}`;
      const figure = disclosure.locator(`[data-r-key*="${key}"]`);
      await expect(figure, key).toHaveCount(1);
      expect(Math.abs(money(await figure.innerText()) - reportFigure(key)) < 0.005, key).toBe(true);
    }

    fs.mkdirSync(screenshotsDir, { recursive: true });
    await disclosure.scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(screenshotsDir, "se-t21-vat-interface.png"), fullPage: false });
  });

  test("changing one sale's amount recalculates the whole book", async ({ page }) => {
    const errors = watchForErrors(page);
    await openExample(page, FEATURED_EXAMPLE);
    const total = page.locator(`tfoot.year-totals td[data-r-key*="${TURNOVER_KEY}"]`);
    const before = money(await total.innerText());

    const amount = page.locator('.entries-table[data-journal="sales"] [data-vat-gross-entry]').first();
    const entered = Number((await amount.inputValue()).replace(/[£,]/g, ""));
    await amount.fill(String(entered + 1200));
    await amount.blur();

    // The gross the reader types is 1,200 more; the statement's turnover is
    // net of VAT, so it moves by 1,000 on this registered book.
    await expect.poll(async () => Math.round((money(await total.innerText()) - before) * 100) / 100, { timeout: 30_000 }).toBe(1000);
    expect(errors).toEqual([]);
  });

  test("the new-book form creates an empty VAT-registered Self Employed book", async ({ page }) => {
    const errors = watchForErrors(page);
    await submitTakes(page, "https://submit.diyaccounting.co.uk", ["vat"]);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(seUrl(), { waitUntil: "domcontentloaded" });
    await expect(page.locator(".empty-state")).toBeVisible();
    await page.locator("#new-book-btn").click();

    const fieldIds = await page.locator("#new-book-form input").evaluateAll((inputs) => inputs.map((input) => input.id));
    expect(fieldIds).toEqual(["new-book-name", "new-book-year-end", "new-book-vat"]);

    await page.locator("#new-book-name").fill("Test Trader");
    await page.locator("#new-book-year-end").fill("2026-04-05");
    await page.locator("#new-book-vat").check();
    await page.locator('#new-book-form button[type="submit"]').click();
    await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });

    const book = await page.evaluate(() => ({
      lines: window.DIYA_GL_SNAPSHOT.lines.length,
      product: window.DIYA_GL_SNAPSHOT.book.entityInformation["diya-gl:product"],
      vat: window.DIYA_GL_SNAPSHOT.book.entityInformation["diya-gl:vatRegistered"],
      start: window.DIYA_GL_SNAPSHOT.book.documentInfo.periodCoveredStart,
      end: window.DIYA_GL_SNAPSHOT.book.documentInfo.periodCoveredEnd,
    }));
    expect(book).toEqual({ lines: 0, product: "SelfEmployed", vat: true, start: "2025-04-06", end: "2026-04-05" });
    expect(errors).toEqual([]);
  });
});
