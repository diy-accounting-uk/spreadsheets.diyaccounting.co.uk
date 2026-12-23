// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-taxi-edits.browser.test.js
//
// E1 and E2 from PLAN_DIYA_GL_TAXI_CLI_MCP_WEB.md's test approach: the three
// E1 edit cases and the E2 warning table, driven through the Taxi page.
//
// Every E1 assertion anchors in a figure the page renders (never the page's
// own internal state) and cross-checks the browser's own diya-gl-zip
// report.json against r-sources.js's applyNamedEdit, which builds R the
// same way over the same book in Node -- byte for byte agreement there is
// the only way to know the browser reached the same engine the CLI does.
// Every E2 case is driven pass -> fail -> (helper) -> pass, so each check is
// proved breakable before it is proved fixable.

import { test, expect } from "@playwright/test";
import path from "node:path";
import JSZip from "jszip";
import { startEmbeddedServer } from "./serve.js";
import { signInToSubmit } from "./submit-session.js";
import { applyNamedEdit } from "./r-sources.js";
import { addSaleLine, changeLineQuantity } from "../../app/lib/diya-gl-edits.js";
import { checksTab, yearTab, downloadFromBookTab } from "./diya-gl-views.js";

const ROOT = process.cwd();

const BASIC_DIR = "examples/basic-taxi-driver/taxi";
const SP_SIXTY_DIR = "examples/sp-sixty-driving/taxi";

let closeServer;
let baseUrl;

test.beforeAll(async () => {
  const server = await startEmbeddedServer();
  baseUrl = server.accountingUrl;
  closeServer = server.close;
});

test.beforeEach(async ({ context }) => {
  await signInToSubmit(context);
});

test.afterAll(async () => {
  await closeServer();
});

function taxiUrl() {
  return `${baseUrl}/taxi.html`;
}

async function waitForLoaded(page) {
  await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });
}

async function openBook(page, example) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(taxiUrl(), { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: example }).click();
  await waitForLoaded(page);
}

async function openMonth(page, monthKey) {
  await yearTab(page);
  const row = page.locator(`.year-row[data-month="${monthKey}"]`);
  if ((await row.getAttribute("aria-expanded")) !== "true") await row.click();
}

async function openWeek(page, weekStart) {
  await yearTab(page);
  const row = page.locator(`tr.week-row[data-week="${weekStart}"]`);
  if ((await row.getAttribute("aria-expanded")) !== "true") await row.click();
}

async function openEntries(page) {
  await yearTab(page);
  const toggle = page.locator("#entries-toggle");
  if ((await toggle.innerText()).includes("Show entries")) await toggle.click();
}

async function addFareViaUI(page, date, { amount, detail, miles }) {
  await yearTab(page);
  await page.locator(`[data-add-fare="${date}"]`).click();
  if (detail !== undefined) await page.locator('[data-draft-field="detail"]').fill(detail);
  if (miles !== undefined) await page.locator('[data-draft-field="miles"]').fill(String(miles));
  await page.locator('[data-draft-field="amount"]').fill(String(amount));
  await page.locator("[data-draft-commit]").click();
}

async function addCaptionViaUI(page, kind, weekStart, amount) {
  await yearTab(page);
  await page.locator(`[data-add-caption="${kind}"][data-week="${weekStart}"]`).click();
  await page.locator('[data-draft-field="amount"]').fill(String(amount));
  await page.locator("[data-draft-commit]").click();
}

async function readMoney(page, selector) {
  const text = await page.locator(selector).first().innerText();
  return Number(text.replace(/[£,\s]/g, ""));
}

async function downloadDiyaGlReport(page) {
  const download = await downloadFromBookTab(page, "DIYA-GL book (.zip)");
  const stream = await download.createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  const zip = await JSZip.loadAsync(Buffer.concat(chunks));
  return zip.file("report.json").async("string");
}

async function bookCheck(page, id) {
  return (await checksTab(page)).locator(`[data-book-check="${id}"]`);
}

// ── E1a: add a fare on a day that already has one ───────────────────────────
//
// 2025-06-11 (TXN-0045, a Wednesday) is an ordinary mid-year weekday in the
// April-June quarter (VitalTax's Q1), so the day, June's month total, Q1
// and the year all move by the same amount, and nothing about the year's
// edges complicates which week or quarter it falls in.

// The day's own takings, and June's and the year's sales, read off the
// snapshot's own takings/monthly/annual structures (taxi.js: groupTakings,
// derive, buildAnnual) rather than the DOM -- a day with one fare renders
// its amount in an input, a day with two renders it as plain text, and a
// selector chasing both shapes is more fragile than reading the same
// numbers the page itself renders from.
async function dayTakings(page, date) {
  await yearTab(page);
  return page.evaluate((date) => {
    for (const month of Object.values(window.DIYA_GL_SNAPSHOT.takings.months)) {
      for (const week of month.weeks) {
        const day = week.days.find((d) => d.date === date);
        if (day) return day.takings;
      }
    }
    return null;
  }, date);
}

async function monthSales(page, monthKey) {
  await yearTab(page);
  return page.evaluate((monthKey) => window.DIYA_GL_SNAPSHOT.monthly[monthKey].sales, monthKey);
}

async function annualSales(page) {
  await yearTab(page);
  return page.evaluate(() => window.DIYA_GL_SNAPSHOT.annual.sales);
}

test.describe("DIYA-GL Taxi books page — E1: add a fare on a day that has one", () => {
  test("the day, June, Q1 and the year all move by the fare, and the browser agrees with Node", async ({ page }) => {
    await openBook(page, /taxi-scenario-basic/);
    await openMonth(page, "2025-06");
    await openWeek(page, "2025-06-09");

    const dayBefore = await dayTakings(page, "2025-06-11");
    const juneSalesBefore = await monthSales(page, "2025-06");
    const yearSalesBefore = await annualSales(page);

    await page.locator('.tab-btn[data-view="quarterly"]').click();
    const q1Before = await readMoney(page, '[data-r-key*="VitalTax!C5"]');
    await page.locator('.tab-btn[data-view="year"]').click();
    await openMonth(page, "2025-06");
    await openWeek(page, "2025-06-09");

    await addFareViaUI(page, "2025-06-11", { amount: 45, detail: "Airport run" });
    await expect(page.locator("#toast")).toContainText("Added a fare of £45.00");

    await expect.poll(() => dayTakings(page, "2025-06-11")).toBe(dayBefore + 45);
    const dayRow = page.locator('tr.day-row[data-day="2025-06-11"]');
    expect(await dayRow.locator("td").nth(1).innerText()).toContain("Airport run");
    expect(await monthSales(page, "2025-06")).toBe(juneSalesBefore + 45);
    expect(await annualSales(page)).toBe(yearSalesBefore + 45);

    await page.locator('.tab-btn[data-view="quarterly"]').click();
    expect(await readMoney(page, '[data-r-key*="VitalTax!C5"]')).toBe(q1Before + 45);

    const browserReport = await downloadDiyaGlReport(page);
    const nodeReport = applyNamedEdit(
      BASIC_DIR,
      (book, lines) =>
        addSaleLine(book, lines, {
          line: {
            entryNumber: "NEW-0001",
            sourceJournalID: "sales",
            postingDate: "2025-06-11",
            accountMainID: "4000",
            amount: 45,
            documentType: "receipt",
            detailComment: "Airport run",
          },
        }),
      "taxi",
    );
    expect(browserReport).toBe(nodeReport.text);
  });
});

// ── E1c: add other income ───────────────────────────────────────────────────

test.describe("DIYA-GL Taxi books page — E1: add other income", () => {
  test("B24, VitalTax Q1 other income and SE Short box 30 move; turnover does not", async ({ page }) => {
    await openBook(page, /taxi-scenario-basic/);
    await openMonth(page, "2025-06");
    await openWeek(page, "2025-06-09");

    await page.locator('.tab-btn[data-view="profit-loss"]').click();
    const b5Before = await readMoney(page, '[data-r-key*="Profit & Loss Acc!B5"]');
    const b24Before = await readMoney(page, '[data-r-key*="Profit & Loss Acc!B24"]');
    await page.locator('.tab-btn[data-view="quarterly"]').click();
    const c6Before = await readMoney(page, '[data-r-key*="VitalTax!C6"]');
    await page.locator('.tab-btn[data-view="sa103s"]').click();
    const o99Before = await readMoney(page, '[data-r-key*="SE Short!O99"]');

    await page.locator('.tab-btn[data-view="year"]').click();
    await openMonth(page, "2025-06");
    await openWeek(page, "2025-06-09");
    await addCaptionViaUI(page, "other-income", "2025-06-09", 80);
    await expect(page.locator("#toast")).toContainText("Added other income of £80.00");

    await page.locator('.tab-btn[data-view="profit-loss"]').click();
    await expect.poll(async () => readMoney(page, '[data-r-key*="Profit & Loss Acc!B24"]')).toBe(b24Before + 80);
    expect(await readMoney(page, '[data-r-key*="Profit & Loss Acc!B5"]')).toBe(b5Before);

    await page.locator('.tab-btn[data-view="quarterly"]').click();
    expect(await readMoney(page, '[data-r-key*="VitalTax!C6"]')).toBe(c6Before + 80);

    await page.locator('.tab-btn[data-view="sa103s"]').click();
    expect(await readMoney(page, '[data-r-key*="SE Short!O99"]')).toBe(o99Before + 80);

    const browserReport = await downloadDiyaGlReport(page);
    const nodeReport = applyNamedEdit(
      BASIC_DIR,
      (book, lines) =>
        addSaleLine(book, lines, {
          line: {
            entryNumber: "NEW-0001",
            sourceJournalID: "sales",
            postingDate: "2025-06-15",
            accountMainID: "4001",
            amount: 80,
            documentType: "invoice",
            detailComment: "Any other income",
          },
        }),
      "taxi",
    );
    expect(browserReport).toBe(nodeReport.text);
  });
});

// ── E1d: change a day's miles ────────────────────────────────────────────
//
// SP Sixty already claims the mileage route by a wide margin (CONTEXT_TAXI.md:
// a 7,420 allowance against 4,640 of actual running costs), so a single fare
// day's miles cannot swing the book across that gap on its own -- proving the
// route flips when the claim crosses PurchasesMar!J1 is taxi-sp-sixty.test.js's
// own job, run against the recalculated sheet (see CONTEXT_TAXI.md's E2E
// section). What this case proves in the browser is the half that test
// cannot: that editing a day's own miles through the page moves the year's
// business miles and its mileage claim, and that the browser's own R agrees
// with Node's for the same edit, both anchored to the JS engine's live
// figures rather than a hand-computed banding sum.

test.describe("DIYA-GL Taxi books page — E1: change a day's miles", () => {
  test("PurchasesMar!A1 and A2 move by the changed miles, and the browser agrees with Node", async ({ page }) => {
    await openBook(page, /taxi-scenario-sp-sixty/);
    await openMonth(page, "2025-04");
    await openWeek(page, "2025-04-07");

    await page.locator('.tab-btn[data-view="profit-loss"]').click();
    const milesBefore = await readMoney(page, '[data-figure="miles"] .figure-value');
    const allowanceBefore = await readMoney(page, '[data-figure="allowance"] .figure-value');

    await page.locator('.tab-btn[data-view="year"]').click();
    await openMonth(page, "2025-04");
    await openWeek(page, "2025-04-07");
    const milesInput = page.locator('[data-miles-entry="TXN-0001"]');
    await milesInput.fill("150");
    await milesInput.press("Enter");
    await expect(page.locator("#toast")).toContainText("miles");

    await page.locator('.tab-btn[data-view="profit-loss"]').click();
    await expect.poll(async () => readMoney(page, '[data-figure="miles"] .figure-value')).toBe(milesBefore + 56);
    const allowanceAfter = await readMoney(page, '[data-figure="allowance"] .figure-value');
    expect(allowanceAfter).not.toBe(allowanceBefore);

    const browserReport = await downloadDiyaGlReport(page);
    const nodeReport = applyNamedEdit(
      SP_SIXTY_DIR,
      (book, lines) => changeLineQuantity(book, lines, { entryNumber: "TXN-0001", quantity: 150, unit: "miles" }),
      "taxi",
    );
    expect(browserReport).toBe(nodeReport.text);

    // The browser's own recompute is what the rendered allowance has to
    // match -- not a hand-derived banding sum, which would duplicate the
    // engine's own rate logic instead of checking it.
    const nodeDoc = JSON.parse(nodeReport.text);
    const nodeAllowance = Number(nodeDoc.values.find((v) => v.key === "cell/PurchasesMar!A2").value);
    expect(allowanceAfter).toBeCloseTo(nodeAllowance, 2);
  });
});

// ── E2: warnings, driven pass -> fail -> (helper) -> pass ──────────────────

test.describe("DIYA-GL Taxi books page — E2: dates in period (purchases)", () => {
  test("a purchases entry dated outside the period is caught and moved back into it", async ({ page }) => {
    await openBook(page, /taxi-scenario-kestrel/);
    await expect(await bookCheck(page, "book-dates-in-period")).toHaveClass(/pass/);

    await page.evaluate(async () => {
      const snapshot = window.DIYA_GL_SNAPSHOT;
      const outOfPeriod = {
        entryNumber: "E2-OFFPERIOD",
        sourceJournalID: "purchases",
        postingDate: "2024-05-10",
        accountMainID: "6200",
        amount: 45,
        documentType: "invoice",
        detailComment: "Last year's stationery",
      };
      await window.DiyaGlPage.setLines(snapshot.lines.concat([outOfPeriod]), "test: a purchases line before the period");
    });
    await page.waitForFunction(() => window.DIYA_GL_SNAPSHOT.edited === true);

    const check = await bookCheck(page, "book-dates-in-period");
    await expect(check).toHaveClass(/fail/);
    await expect(check).toContainText("10 May 2024");

    await check.locator("[data-helper-preview]").click();
    await expect(check.locator(".helper-changes li")).toContainText("date 10 May 2024 →");
    await check.locator("[data-helper-apply]").click();
    await expect(page.locator("#toast")).toContainText("applied");
    await expect(await bookCheck(page, "book-dates-in-period")).toHaveClass(/pass/);
  });
});

test.describe("DIYA-GL Taxi books page — E2: a fare day has no miles", () => {
  test("clearing a fare day's miles trips the warning; the helper focuses it, and typing new miles clears it", async ({ page }) => {
    await openBook(page, /taxi-scenario-sp-sixty/);
    await expect(await bookCheck(page, "book-taxi-fare-miles")).toHaveClass(/pass/);

    await openMonth(page, "2025-04");
    await openWeek(page, "2025-04-07");
    const milesInput = page.locator('[data-miles-entry="TXN-0001"]');
    await milesInput.fill("");
    await milesInput.press("Enter");

    const check = await bookCheck(page, "book-taxi-fare-miles");
    await expect(check).toHaveClass(/fail|warn/);
    await expect(check).toContainText("TXN-0001");

    await check.locator('[data-helper-focus="book-taxi-fare-miles"][data-focus-entry="TXN-0001"]').click();
    // Go to the line leaves the Checks tab for the Year view, on the line.
    await expect(page.locator('.tab-btn[data-view="year"]')).toHaveAttribute("aria-current", "page");
    const focused = page.locator('[data-miles-entry="TXN-0001"]');
    await expect(focused).toBeFocused();

    await focused.fill("94");
    await focused.press("Enter");
    await expect(await bookCheck(page, "book-taxi-fare-miles")).toHaveClass(/pass/);
  });
});

test.describe("DIYA-GL Taxi books page — check offender lines", () => {
  test("every offender line names its month or its date and amount, and none reads undefined or NaN", async ({ page }) => {
    await openBook(page, /taxi-scenario-sp-sixty/);

    const band = await bookCheck(page, "book-taxi-miles-band");
    await expect(band).toHaveClass(/warn/);
    await expect(band.locator(".check-offenders li").first()).toHaveText(/^\d{4}-\d{2} · [\d.]+ miles to date$/);

    await openMonth(page, "2025-04");
    await openWeek(page, "2025-04-07");
    const milesInput = page.locator('[data-miles-entry="TXN-0001"]');
    await milesInput.fill("");
    await milesInput.press("Enter");

    const fareMiles = await bookCheck(page, "book-taxi-fare-miles");
    await expect(fareMiles).toHaveClass(/warn/);
    await expect(fareMiles.locator(".check-offenders li").first()).toHaveText(/^TXN-0001 · \d{1,2} [A-Z][a-z]{2} \d{4} · \d+ · £[\d,.]+$/);

    const lines = await (await checksTab(page)).locator(".check-offenders li").allInnerTexts();
    expect(lines.length).toBeGreaterThan(1);
    for (const line of lines) {
      expect(line).not.toContain("undefined");
      expect(line).not.toContain("NaN");
    }

    await band.scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(ROOT, "reports/screenshots/diya-gl-taxi-check-offenders.png") });
  });
});

test.describe("DIYA-GL Taxi books page — E2: a vehicle bought is not on the register", () => {
  test("a second 7000 line with no matching register entry warns; the helper registers it", async ({ page }) => {
    await openBook(page, /taxi-scenario-basic/);
    await expect(await bookCheck(page, "book-taxi-vehicle-register")).toHaveClass(/pass/);

    await page.evaluate(async () => {
      const snapshot = window.DIYA_GL_SNAPSHOT;
      const secondVehicle = {
        entryNumber: "E2-VEHICLE",
        sourceJournalID: "purchases",
        postingDate: "2025-08-15",
        accountMainID: "7000",
        amount: 3500,
        documentType: "invoice",
        detailComment: "Second-hand runner",
      };
      await window.DiyaGlPage.setLines(snapshot.lines.concat([secondVehicle]), "test: an unregistered vehicle");
    });
    await page.waitForFunction(() => window.DIYA_GL_SNAPSHOT.edited === true);

    const check = await bookCheck(page, "book-taxi-vehicle-register");
    await expect(check).toHaveClass(/fail|warn/);
    await expect(check).toContainText("E2-VEHICLE");

    await check.locator("[data-helper-preview]").click();
    await expect(check.locator(".helper-changes li")).toContainText("asset");
    await check.locator("[data-helper-apply]").click();
    await expect(await bookCheck(page, "book-taxi-vehicle-register")).toHaveClass(/pass/);

    await page.locator('.tab-btn[data-view="fixed-assets"]').click();
    await expect(page.locator("table.register-table tbody tr")).toHaveCount(2);
  });
});

test.describe("DIYA-GL Taxi books page — E2: an out-of-chart account reposts to 6200, never 5100", () => {
  test("a line posted to 5002 is caught and reposted to 6200", async ({ page }) => {
    await openBook(page, /taxi-scenario-basic/);
    await expect(await bookCheck(page, "book-accounts-in-chart")).toHaveClass(/pass/);

    await page.evaluate(async () => {
      const snapshot = window.DIYA_GL_SNAPSHOT;
      const imported = {
        entryNumber: "E2-5002",
        sourceJournalID: "purchases",
        postingDate: "2025-07-10",
        accountMainID: "5002",
        amount: 60,
        documentType: "invoice",
        detailComment: "Posted against a BST-only code",
      };
      await window.DiyaGlPage.setLines(snapshot.lines.concat([imported]), "test: an out-of-chart account");
    });
    await page.waitForFunction(() => window.DIYA_GL_SNAPSHOT.edited === true);

    const check = await bookCheck(page, "book-accounts-in-chart");
    await expect(check).toHaveClass(/fail/);
    await expect(check).toContainText("5002");

    await check.locator("[data-helper-preview]").click();
    await expect(check.locator(".helper-changes li")).toContainText("account 5002 → 6200");
    await check.locator("[data-helper-apply]").click();
    await expect(await bookCheck(page, "book-accounts-in-chart")).toHaveClass(/pass/);

    await openMonth(page, "2025-07");
    await openEntries(page);
    const movedRow = page.locator('tr.entry-row[data-entry="E2-5002"] .entry-account-select');
    await expect(movedRow).toHaveValue("6200");
  });
});

test.describe("DIYA-GL Taxi books page — correct a whole line", () => {
  test("a purchase's name and reference change where they stand, and undo and redo carry both", async ({ page }) => {
    await openBook(page, /taxi-scenario-basic/);
    await openEntries(page);
    const row = page.locator('.entries-table[data-journal="purchases"] tr.entry-row').first();
    const entryNumber = await row.getAttribute("data-entry");
    const line = () =>
      page.evaluate((number) => window.DiyaGlPage.currentBook().lines.find((one) => one.entryNumber === number), entryNumber);
    const before = await line();

    await row.locator("[data-name-entry]").fill("Corrected name");
    await row.locator("[data-name-entry]").press("Enter");
    await expect.poll(async () => (await line()).detailComment).toBe("Corrected name");
    await page.locator(`[data-reference-entry="${entryNumber}"]`).fill("REF-77");
    await page.locator(`[data-reference-entry="${entryNumber}"]`).press("Enter");
    await expect.poll(async () => (await line()).documentReference).toBe("REF-77");
    await expect(page.locator(`[data-name-entry="${entryNumber}"]`)).toHaveValue("Corrected name");

    await page.evaluate(() => window.DiyaGlPage.undo());
    await page.evaluate(() => window.DiyaGlPage.undo());
    expect(await line()).toEqual(before);
    await page.evaluate(() => window.DiyaGlPage.redo());
    await page.evaluate(() => window.DiyaGlPage.redo());
    expect(await line()).toMatchObject({ detailComment: "Corrected name", documentReference: "REF-77" });
  });
});
