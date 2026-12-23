// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-receipt-link.browser.test.js
//
// A VAT receipt links its DIYA-GL book as <product>.html?open=<bookId>, the id the book had when it
// arrived from DIY Accounting Submit. Once the browser's copy is gone the link opens the account
// copy, with the figures the book arrived with, because the first save to the account keeps that
// id: also for the second book to arrive in one tab. A book that did not arrive with an account id
// (a UUID v4) is saved under a new one. The pages run under Submit's /accounting/, signed in, and the
// account API is stubbed through page.route.

import { test, expect } from "@playwright/test";
import path from "node:path";
import zlib from "node:zlib";
import JSZip from "jszip";
import { startEmbeddedServer } from "./serve.js";
import { signInToSubmit } from "./submit-session.js";
import { captureOpenedWindows, openedBy } from "./diya-gl-views.js";
import { writeBookJson } from "../../app/lib/diya-gl-interchange.js";
import { loadDiyaGlData } from "../../app/lib/diya-gl-loader.js";

const RESIDENT_PRO = { reason: "active-subscription", expiry: "2027-12-01T00:00:00.000Z", residentTier: true };
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const BRICKWORK_ID = "5d0c7a34-1f6e-4c92-a7b8-2e9f4d6c1b03";
const SECOND_BRICKWORK_ID = "0c7d3e58-2a94-4f1b-8d36-b5a1e79c4f20";
const CHEESE_ID = "b81e6f20-73ad-4d15-9c4e-60f2a8d5e7c9";

let closeServer;
let baseUrl;
let apiBase;

test.beforeAll(async () => {
  const server = await startEmbeddedServer();
  baseUrl = server.accountingUrl;
  apiBase = `${server.baseUrl}/api/v1`;
  closeServer = server.close;
});

test.afterAll(async () => {
  await closeServer();
});

test.beforeEach(async ({ context }) => {
  await signInToSubmit(context);
});

// The account: a PUT keeps the book under the id in its path, and refuses an If-Match that is not
// the version it holds.
async function stubAccount(context) {
  const account = new Map();
  const json = (route, status, body) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await context.route(`${apiBase}/books`, (route) =>
    json(route, 200, { entitlement: RESIDENT_PRO, books: [...account.values()].map((kept) => kept.metadata) }),
  );
  await context.route(`${apiBase}/books/**`, async (route) => {
    const request = route.request();
    const bookId = new URL(request.url()).pathname.split("/books/")[1].split("/")[0];
    const kept = account.get(bookId);
    if (request.method() === "GET") return kept ? json(route, 200, kept) : json(route, 404, { code: "not-found" });
    const ifMatch = request.headers()["if-match"];
    if ((ifMatch || null) !== (kept ? `"${kept.metadata.latestETag}"` : null)) return json(route, 412, { code: "etag-mismatch" });
    const { zipBase64, ...details } = request.postDataJSON();
    const latestVersion = (kept ? kept.metadata.latestVersion : 0) + 1;
    const metadata = {
      ...details,
      bookId,
      latestVersion,
      latestETag: `${bookId}-v${latestVersion}`,
      updatedAt: "2026-12-21T12:00:00.000Z",
      retention: "resident",
      expiresAt: null,
    };
    account.set(bookId, { metadata, zipBase64 });
    return json(route, 200, { metadata });
  });
  return account;
}

function exampleDownload(example) {
  const { book, lines } = loadDiyaGlData(path.join(process.cwd(), "examples", example));
  return writeBookJson(book, lines);
}

async function arriveFromSubmit(page, bookId, example, name) {
  const payload = JSON.stringify({ bookId, product: "se", book: JSON.parse(exampleDownload(example)) });
  await page.goto("about:blank");
  await page.goto(`${baseUrl}/se.html#book=${zlib.deflateRawSync(Buffer.from(payload, "utf8")).toString("base64url")}`);
  await expect(page.locator("#app-title")).toContainText(name, { timeout: 30_000 });
}

async function saveToAccount(page) {
  await page.locator('.tab-btn[data-view="book"]').click();
  const [saved] = await Promise.all([
    page.waitForRequest((request) => request.method() === "PUT" && request.url().startsWith(`${apiBase}/books/`)),
    page.locator("#book-account").getByRole("button", { name: "Save to my account", exact: true }).click(),
  ]);
  await expect(page.locator("#toast")).toContainText("Saved to your account as version", { timeout: 30_000 });
  return saved.url().split("/books/")[1];
}

// The year's figures as the page shows them, and the book's lines in entry order.
async function figures(page) {
  await page.locator('.tab-btn[data-view="year"]').click();
  await expect(page.locator(".year-row").first()).toBeVisible({ timeout: 30_000 });
  const months = await page.locator(".year-row").allInnerTexts();
  const lines = await page.evaluate(() => window.DiyaGlPage.currentBook().lines);
  return { months, lines: lines.toSorted((a, b) => a.entryNumber.localeCompare(b.entryNumber)) };
}

// Clears the site's data as a browser does, from a page of the site that holds no database open.
async function clearBrowserCopy(page) {
  await page.goto(`${baseUrl}/theme.js`);
  await page.evaluate(async () => {
    localStorage.clear();
    sessionStorage.clear();
    for (const { name } of await indexedDB.databases()) {
      await new Promise((resolve, reject) => {
        const request = indexedDB.deleteDatabase(name);
        request.onsuccess = resolve;
        request.onerror = request.onblocked = () => reject(new Error(`${name} was not deleted`));
      });
    }
  });
}

async function openReceiptLink(page, bookId, name) {
  const [fetched] = await Promise.all([
    page.waitForResponse(`${apiBase}/books/${bookId}/versions/latest`),
    page.goto(`${baseUrl}/se.html?open=${bookId}&product=se`),
  ]);
  expect(fetched.status()).toBe(200);
  await expect(page.locator("#app-title")).toContainText(name, { timeout: 30_000 });
  await expect(page.locator(".open-missing")).toHaveCount(0);
}

test.describe("a VAT receipt's link to its DIYA-GL book", () => {
  test("opens the account copy with the same figures once the browser's copy is cleared", async ({ page, context }) => {
    const account = await stubAccount(context);
    await page.setViewportSize({ width: 1440, height: 900 });
    await arriveFromSubmit(page, BRICKWORK_ID, "brickwork-pro/se-vat", "BrickWork Pro Trading");
    const arrived = await figures(page);
    expect(arrived.months).toHaveLength(12);
    expect(arrived.months[0]).toContain("£9,750.00");
    expect(await saveToAccount(page)).toBe(BRICKWORK_ID);

    await clearBrowserCopy(page);
    await page.goto(`${baseUrl}/se.html`);
    await expect(page.locator(".empty-state")).toBeVisible({ timeout: 30_000 });
    expect(await page.evaluate(() => window.DiyaGlAutosave.listBooks())).toEqual([]);

    await openReceiptLink(page, BRICKWORK_ID, "BrickWork Pro Trading");
    expect(await figures(page)).toEqual(arrived);

    expect(await saveToAccount(page)).toBe(BRICKWORK_ID);
    expect([...account.keys()]).toEqual([BRICKWORK_ID]);
    expect(account.get(BRICKWORK_ID).metadata.latestVersion).toBe(2);
  });

  test("opens each of two books that arrived and were saved in one tab", async ({ page, context }) => {
    const account = await stubAccount(context);
    await page.setViewportSize({ width: 1440, height: 900 });
    await arriveFromSubmit(page, BRICKWORK_ID, "brickwork-pro/se-vat", "BrickWork Pro Trading");
    const brickwork = await figures(page);
    expect(await saveToAccount(page)).toBe(BRICKWORK_ID);
    await arriveFromSubmit(page, CHEESE_ID, "cheese-shop/l3", "Curdwell Cheese Shop");
    const cheese = await figures(page);
    expect(await saveToAccount(page)).toBe(CHEESE_ID);
    expect([...account.values()].map((kept) => kept.metadata.latestVersion)).toEqual([1, 1]);

    await clearBrowserCopy(page);
    await openReceiptLink(page, BRICKWORK_ID, "BrickWork Pro Trading");
    expect(await figures(page)).toEqual(brickwork);
    await openReceiptLink(page, CHEESE_ID, "Curdwell Cheese Shop");
    expect(await figures(page)).toEqual(cheese);
  });
});

// Opens the only book the account lists, from the start page.
async function openFromAccountList(page) {
  await page.goto(`${baseUrl}/se.html`);
  await page.getByRole("button", { name: "Show the DIYA-GL books in my account" }).click();
  await page.locator("#book-account .account-row").getByRole("button", { name: "Open", exact: true }).click();
  await expect(page.locator("#app-title")).toContainText("BrickWork Pro Trading", { timeout: 30_000 });
}

test.describe("a receipt filed from a DIYA-GL book that has another id", () => {
  test("a book opened from the account's list keeps its account id, so a receipt filed from it finds the account copy", async ({
    page,
    context,
  }) => {
    await stubAccount(context);
    await page.setViewportSize({ width: 1440, height: 900 });
    await arriveFromSubmit(page, BRICKWORK_ID, "brickwork-pro/se-vat", "BrickWork Pro Trading");
    await saveToAccount(page);
    await clearBrowserCopy(page);

    await openFromAccountList(page);
    const filedId = new URL(page.url()).searchParams.get("open");
    expect(filedId).toBe(BRICKWORK_ID);
    await clearBrowserCopy(page);
    await openReceiptLink(page, filedId, "BrickWork Pro Trading");
  });

  test("a book that arrived with an id keeps it in the account beside a near duplicate, so its receipt finds it", async ({
    page,
    context,
  }) => {
    const account = await stubAccount(context);
    await page.setViewportSize({ width: 1440, height: 900 });
    await arriveFromSubmit(page, BRICKWORK_ID, "brickwork-pro/se-vat", "BrickWork Pro Trading");
    await saveToAccount(page);
    await clearBrowserCopy(page);

    await arriveFromSubmit(page, SECOND_BRICKWORK_ID, "brickwork-pro/se-vat", "BrickWork Pro Trading");
    expect(await saveToAccount(page)).toBe(SECOND_BRICKWORK_ID);
    expect([...account.values()].map((kept) => kept.metadata.latestVersion)).toEqual([1, 1]);
    await clearBrowserCopy(page);
    await openReceiptLink(page, SECOND_BRICKWORK_ID, "BrickWork Pro Trading");

    // Another tab has no link to the account: the book's own id goes before the near duplicate.
    await clearBrowserCopy(page);
    await arriveFromSubmit(page, SECOND_BRICKWORK_ID, "brickwork-pro/se-vat", "BrickWork Pro Trading");
    expect(await saveToAccount(page)).toBe(SECOND_BRICKWORK_ID);
    expect(account.get(BRICKWORK_ID).metadata.latestVersion).toBe(1);
  });
});

// Files a VAT return from the open book, and gives the book id that Submit's receipt then links.
async function fileVatReturn(page) {
  await page.locator('.tab-btn[data-view="book"]').click();
  await page.getByRole("button", { name: "File with DIY Accounting Submit: VAT return" }).click();
  await page.locator("#submit-handoff-period-date").fill("2025-06-30");
  const opened = await openedBy(page, () => page.locator("#submit-handoff-go").click());
  const encoded = new URL(opened, baseUrl).hash.replace(/^#books=/, "");
  return JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")).bookId;
}

const accountLines = async (account, bookId) => {
  const zip = await JSZip.loadAsync(account.get(bookId).zipBase64, { base64: true });
  return (await zip.file("lines.jsonl").async("string")).trim().split("\n").length;
};

test.describe("a DIYA-GL book saved as a new book because the account's copy moved on", () => {
  test("goes on under the new id, so a receipt filed after the save opens it and not the other copy", async ({ page, context }) => {
    await captureOpenedWindows(context);
    const account = await stubAccount(context);
    await page.setViewportSize({ width: 1440, height: 900 });
    await arriveFromSubmit(page, BRICKWORK_ID, "brickwork-pro/se-vat", "BrickWork Pro Trading");
    await saveToAccount(page);
    const linesAsArrived = await accountLines(account, BRICKWORK_ID);

    // Another device saves the account's copy; this page changes a line of its own.
    account.get(BRICKWORK_ID).metadata.latestVersion = 2;
    account.get(BRICKWORK_ID).metadata.latestETag = "saved-elsewhere";
    await page.evaluate(() => window.DiyaGlPage.setLines(window.DiyaGlPage.currentBook().lines.slice(0, -1)));
    await page.locator("#book-account").getByRole("button", { name: "Save to my account", exact: true }).click();
    const conflict = page.locator(".account-conflict");
    await expect(conflict).toContainText("This book changed somewhere else.", { timeout: 30_000 });
    await conflict.getByRole("button", { name: "Save as a new book" }).click();
    await expect(page.locator("#toast")).toContainText("Saved to your account as version 1.", { timeout: 30_000 });

    const newId = [...account.keys()].find((id) => id !== BRICKWORK_ID);
    expect(newId).toMatch(UUID_V4);
    await expect.poll(() => new URL(page.url()).searchParams.get("open")).toBe(newId);
    await expect
      .poll(() => page.evaluate(() => window.DiyaGlAutosave.listBooks().then((books) => books.map((book) => book.bookId).sort())))
      .toEqual([BRICKWORK_ID, newId].sort());

    const filedId = await fileVatReturn(page);
    expect(filedId).toBe(newId);

    // A later save goes to the new book, not to a third one.
    expect(await saveToAccount(page)).toBe(newId);
    expect([...account.values()].map((kept) => kept.metadata.latestVersion)).toEqual([2, 2]);

    await clearBrowserCopy(page);
    await openReceiptLink(page, filedId, "BrickWork Pro Trading");
    expect(await page.evaluate(() => window.DiyaGlPage.currentBook().lines.length)).toBe(linesAsArrived - 1);
    expect(await accountLines(account, BRICKWORK_ID)).toBe(linesAsArrived);
  });
});

test.describe("a DIYA-GL book with no account id from Submit", () => {
  test("opened from a file, is saved to the account under a new id each time", async ({ page, context }) => {
    const account = await stubAccount(context);
    await page.setViewportSize({ width: 1440, height: 900 });
    const ids = [];
    for (let visit = 0; visit < 2; visit += 1) {
      account.clear();
      await clearBrowserCopy(page);
      await page.goto(`${baseUrl}/se.html`);
      await page.locator("#file-picker").setInputFiles({
        name: "brickwork.json",
        mimeType: "application/json",
        buffer: Buffer.from(exampleDownload("brickwork-pro/se-vat"), "utf8"),
      });
      await expect(page.locator("#app-title")).toContainText("BrickWork Pro Trading", { timeout: 30_000 });
      ids.push(await saveToAccount(page));
    }
    expect(ids[0]).toMatch(UUID_V4);
    expect(ids[1]).toMatch(UUID_V4);
    expect(ids[1]).not.toBe(ids[0]);
  });

  test("arriving with an id the account does not take, is saved under a new id", async ({ page, context }) => {
    await stubAccount(context);
    await page.setViewportSize({ width: 1440, height: 900 });
    await arriveFromSubmit(page, "handoff-0001-brickwork", "brickwork-pro/se-vat", "BrickWork Pro Trading");
    expect(await saveToAccount(page)).toMatch(UUID_V4);
  });
});
