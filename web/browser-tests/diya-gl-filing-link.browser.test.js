// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-filing-link.browser.test.js
//
// Recording a filing in a company's DIYA-GL book: a link carrying the filing in "#filing=..."
// shows it, with each VAT box that differs from the return the book derives, and records it
// only when the customer accepts; the Book tab's form records a filing made elsewhere.

import { test, expect } from "@playwright/test";
import path from "node:path";
import { startStaticServer } from "./serve.js";
import { writeBookJson } from "../../app/lib/diya-gl-engine.js";
import { loadDiyaGlData } from "../../app/lib/diya-gl-loader.js";
import { deriveVatReturn, formatVatBox } from "../../app/lib/derivations/index.js";
import { openView } from "./diya-gl-views.js";

const publicDir = path.join(process.cwd(), "web/diya-gl.co.uk/public");
const EXAMPLE = "ltd-brickwork-pro-vat";
const PERIOD = { periodStart: "2025-04-01", periodEnd: "2025-06-30" };

let closeServer;
let baseUrl;
let derivedBoxes;

test.beforeAll(async () => {
  const server = await startStaticServer(publicDir, path.join(process.cwd(), "infra/main/resources/diya-gl-security-headers.json"));
  baseUrl = server.baseUrl;
  closeServer = server.close;
  const { book, lines } = loadDiyaGlData(path.join(process.cwd(), "examples/brickwork-pro/ltd-vat"));
  derivedBoxes = (await deriveVatReturn(book, lines, { periodEnd: PERIOD.periodEnd })).boxes;
});

test.afterAll(async () => {
  await closeServer();
});

function filingFragment(figures) {
  const sent = { kind: "vat", period: PERIOD, filedDate: "2025-08-01", reference: "123456789012", figures };
  return "#filing=" + Buffer.from(JSON.stringify(sent), "utf8").toString("base64url");
}

async function openBook(page, hash = "") {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${baseUrl}/ltd.html?example=${EXAMPLE}${hash}`, { waitUntil: "domcontentloaded" });
  await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });
}

// The same records from a file of the customer's own: an example's VAT quarters offer no filing.
async function openOwnBook(page) {
  const { book, lines } = loadDiyaGlData(path.join(process.cwd(), "examples/brickwork-pro/ltd-vat"));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${baseUrl}/ltd.html`, { waitUntil: "domcontentloaded" });
  await page
    .locator("#file-picker")
    .setInputFiles({ name: "own-book.json", mimeType: "application/json", buffer: Buffer.from(writeBookJson(book, lines)) });
  await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });
}

function recordedFilings(page) {
  return page.evaluate(() => JSON.parse(JSON.stringify(window.DIYA_GL_SNAPSHOT.book["diya-gl:filings"] || [])));
}

test.describe("DIYA-GL Ltd page: recording a filing", () => {
  test("a filing link whose boxes match the book is shown, and recorded when the customer accepts", async ({ page }) => {
    await openBook(page, filingFragment(derivedBoxes));
    await expect(page.locator("#record-filing")).toBeVisible();
    await expect(page.locator("#record-filing-summary")).toContainText("VAT return");
    await expect(page.locator("#record-filing-summary")).toContainText("1 April to 30 June 2025");
    await expect(page.locator("#record-filing-summary")).toContainText("123456789012");
    await expect(page.locator("#record-filing-differences")).toContainText("Each box matches the VAT return your records give", {
      timeout: 30_000,
    });
    expect(new URL(page.url()).hash).toBe("");

    await page.locator("#record-filing-accept").click();
    await expect(page.locator("#record-filing")).toHaveCount(0);
    await expect(page.locator("#toast")).toContainText("Recorded the VAT return for 1 April to 30 June 2025 in your records.");
    await expect
      .poll(() => recordedFilings(page))
      .toEqual([{ kind: "vat", ...PERIOD, filedDate: "2025-08-01", reference: "123456789012", figures: derivedBoxes }]);
  });

  test("a declined filing link records nothing", async ({ page }) => {
    await openBook(page, filingFragment(derivedBoxes));
    await expect(page.locator("#record-filing")).toBeVisible();
    await page.locator("#record-filing-decline").click();
    await expect(page.locator("#record-filing")).toHaveCount(0);
    await expect(page.locator("#sheet-tabs .is-current").first()).toBeFocused();
    await expect(page.locator("#toast")).toContainText("Nothing was recorded.");
    expect(await recordedFilings(page)).toEqual([]);
  });

  test("a filing link whose figures differ from the book shows each difference before the customer accepts", async ({ page }) => {
    await openBook(page, filingFragment({ ...derivedBoxes, box1: derivedBoxes.box1 + 10, box3: derivedBoxes.box3 + 10 }));
    const list = page.locator("#record-filing-difference-list");
    await expect(list).toBeVisible({ timeout: 30_000 });
    await expect(list.locator("li")).toHaveCount(2);
    await expect(list.locator('li[data-box="box1"]')).toHaveText(
      `1 VAT due in the period on sales and other outputs: filed ${formatVatBox(1, derivedBoxes.box1 + 10)}, your records give ${formatVatBox(1, derivedBoxes.box1)}`,
    );
    expect(await recordedFilings(page)).toEqual([]);
  });

  test("a filing link that cannot be read records nothing and says why", async ({ page }) => {
    await openBook(page, "#filing=not-a-filing");
    await expect(page.locator("#toast")).toContainText("The filing link is not readable. Nothing was recorded.");
    await expect(page.locator("#record-filing")).toHaveCount(0);
  });

  test("the Book tab's form records a VAT return filed elsewhere, with its nine boxes", async ({ page }) => {
    await openBook(page);
    await openView(page, "book");
    await page.getByRole("button", { name: "Mark as filed" }).click();
    await expect(page.locator("#record-filing")).toBeVisible();
    await expect(page.locator("#record-filing-kind")).toHaveValue("vat");
    await expect(page.locator("#record-filing-period-start")).toHaveValue("1 April 2025", { timeout: 30_000 });
    await expect(page.locator("#record-filing-period-end")).toHaveValue("30 June 2025");
    await expect(page.locator("#record-filing-box5")).toHaveValue(derivedBoxes.box5.toFixed(2));
    await expect(page.locator("#record-filing-box6")).toHaveValue(derivedBoxes.box6.toFixed(0));
    await expect(page.getByLabel("VAT due in the period on sales and other outputs")).toHaveValue(derivedBoxes.box1.toFixed(2));
    await page.locator("#record-filing-accept").click();
    await expect(page.locator("#record-filing-message")).toHaveText("Type the date it was filed as 30 June 2025.");
    await page.locator("#record-filing-box4").fill("");
    await page.locator("#record-filing-filed-date").fill("2025-08-01");
    await page.locator("#record-filing-reference").fill("FILED-ELSEWHERE");
    await page.locator("#record-filing-accept").click();
    await expect(page.locator("#record-filing-message")).toHaveText("Enter all nine boxes of the VAT return.");

    await page.locator("#record-filing-box4").fill(String(derivedBoxes.box4));
    await page.locator("#record-filing-accept").click();
    await expect(page.locator("#record-filing")).toHaveCount(0);
    await expect
      .poll(() => recordedFilings(page))
      .toEqual([{ kind: "vat", ...PERIOD, filedDate: "2025-08-01", reference: "FILED-ELSEWHERE", figures: derivedBoxes }]);
  });

  test("the button under a quarter opens that quarter, and the Book tab then starts with the next", async ({ page }) => {
    await openOwnBook(page);
    await openView(page, "vat-returns");
    await page.getByRole("button", { name: "Mark as filed" }).first().click();
    await expect(page.locator("#record-filing-quarter")).toHaveValue("2025-06-30", { timeout: 30_000 });
    await expect(page.locator("#record-filing-period-end")).toHaveValue("30 June 2025", { timeout: 30_000 });
    await page.locator("#record-filing-filed-date").fill("1 August 2025");
    await page.locator("#record-filing-accept").click();
    await expect.poll(() => recordedFilings(page)).toEqual([{ kind: "vat", ...PERIOD, filedDate: "2025-08-01", figures: derivedBoxes }]);
    await expect(page.getByRole("button", { name: "Mark as filed" }).first()).toBeFocused();

    await openView(page, "book");
    await page.getByRole("button", { name: "Mark as filed" }).click();
    await expect(page.locator("#record-filing-period-end")).toHaveValue("30 September 2025", { timeout: 30_000 });
  });

  test("the form records annual accounts without boxes", async ({ page }) => {
    await openBook(page);
    await openView(page, "book");
    await page.getByRole("button", { name: "Mark as filed" }).click();
    await page.locator("#record-filing-kind").selectOption("accounts");
    await expect(page.locator("#record-filing-box1")).toBeHidden();
    await expect(page.locator("#record-filing-period-start")).toHaveValue("1 April 2025");
    await expect(page.locator("#record-filing-period-end")).toHaveValue("31 March 2026");
    await page.locator("#record-filing-filed-date").fill("2026-09-01");
    await page.locator("#record-filing-accept").click();
    await expect(page.locator("#record-filing")).toHaveCount(0);
    await expect
      .poll(() => recordedFilings(page))
      .toEqual([{ kind: "accounts", periodStart: "2025-04-01", periodEnd: "2026-03-31", filedDate: "2026-09-01" }]);
  });
});
