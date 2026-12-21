// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-account-book-id.browser.test.js
//
// A VAT receipt's link reaches the account copy of its DIYA-GL book: the quick entry hands the
// book to DIY Accounting Submit under its bookId, or the book arrives from Submit with one; the
// first save to the account keeps that id, and in a browser that holds no copy, ?open=<bookId>
// opens the account copy. The account API is
// stubbed through page.route with one store both browsers share.

import { test, expect } from "@playwright/test";
import path from "node:path";
import { startStaticServer } from "./serve.js";
import zlib from "node:zlib";
import { buildNewBook } from "../../app/lib/diya-gl-new-book.js";
import { writeBookJson } from "../../app/lib/diya-gl-interchange.js";

const publicDir = path.join(process.cwd(), "web/diya-gl.co.uk/public");
const API_BASE = "https://submit.diyaccounting.co.uk/api/v1";
const SUBMIT_ORIGIN = "https://submit.test.invalid";
const RESIDENT_PRO = { reason: "active-subscription", expiry: "2027-12-01T00:00:00.000Z", residentTier: true };
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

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

// A signed-in tab with Resident Pro, as cloud.js would hold it after the sign-in exchange.
async function signedIn(context) {
  await context.addInitScript((origin) => {
    window.DIYA_GL_CLOUD_TEST_CLIENT_ID = "test-diya-gl-client";
    window.DIYA_GL_SUBMIT_TEST_ORIGIN = origin;
    window.__opened = [];
    window.open = (url) => {
      window.__opened.push(url);
      return null;
    };
    try {
      localStorage.setItem("consent.analytics", "declined");
    } catch {}
    function b64url(obj) {
      return btoa(unescape(encodeURIComponent(JSON.stringify(obj))))
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/, "");
    }
    const claims = { sub: "user-1", email: "reader@example.com" };
    window.sessionStorage.setItem("diya-gl.cloud.idToken", b64url({ alg: "none" }) + "." + b64url(claims) + ".sig");
    window.sessionStorage.setItem("diya-gl.cloud.accessToken", "access-1");
    window.sessionStorage.setItem("diya-gl.cloud.refreshToken", "refresh-1");
    window.sessionStorage.setItem("diya-gl.cloud.expiresAt", String(Date.now() + 3600_000));
    window.sessionStorage.setItem("diya-gl.cloud.user", JSON.stringify(claims));
  }, SUBMIT_ORIGIN);
}

// The account: each PUT keeps the book under the id in its path, and versions/latest gives it back.
async function stubAccount(context, store) {
  await context.route(`${API_BASE}/books`, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ entitlement: RESIDENT_PRO, books: [...store.values()].map((kept) => kept.metadata) }),
    }),
  );
  await context.route(`${API_BASE}/books/**`, async (route) => {
    const request = route.request();
    const [, bookId, rest] = /\/books\/([^/]+)(\/.*)?$/.exec(new URL(request.url()).pathname);
    if (request.method() === "PUT") {
      const payload = JSON.parse(request.postData());
      const version = (store.get(bookId)?.metadata.latestVersion ?? 0) + 1;
      const metadata = {
        bookId,
        title: payload.title,
        product: payload.product,
        periodCoveredStart: payload.periodCoveredStart,
        periodCoveredEnd: payload.periodCoveredEnd,
        latestVersion: version,
        latestETag: `etag-${version}`,
        updatedAt: new Date().toISOString(),
        retention: "resident",
        expiresAt: null,
      };
      store.set(bookId, { metadata, zipBase64: payload.zipBase64 });
      return route.fulfill({ status: version === 1 ? 201 : 200, contentType: "application/json", body: JSON.stringify({ metadata }) });
    }
    if (request.method() === "GET" && rest === "/versions/latest") {
      const kept = store.get(bookId);
      if (!kept) return route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ code: "not-found" }) });
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(kept) });
    }
    return route.fulfill({ status: 404, contentType: "application/json", body: "{}" });
  });
}

function handedOffBookId(url) {
  const encoded = new URL(url).hash.replace(/^#books=/, "");
  return JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")).bookId;
}

test("a book filed from the quick entry and saved to the account opens from its receipt's link in a browser with no copy", async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const store = new Map();

  const first = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await signedIn(first);
  await stubAccount(first, store);
  const page = await first.newPage();
  await page.goto(`${baseUrl}/se.html?summary=vat&from=2026-04-01&to=2026-06-30`, { waitUntil: "domcontentloaded" });
  await page.locator("#summary-name").fill("Marlow Joinery");
  await page.getByRole("button", { name: "Continue to the figures" }).click();
  await page.locator("#summary-uk-sales-net").fill("19892.00");
  await page.locator("#summary-uk-sales-vat").fill("3978.40");
  await page.getByRole("button", { name: "Save the book" }).click();
  await expect(page.locator("#summary-heading")).toHaveText("Saved in this browser", { timeout: 30_000 });
  await page.getByRole("button", { name: "File with DIY Accounting Submit" }).click();
  await expect(page.locator("#summary-file-message")).toHaveText("Submit opened in a new tab with these figures.", { timeout: 30_000 });
  const opened = await page.evaluate(() => window.__opened);
  const bookId = handedOffBookId(opened[opened.length - 1]);
  expect(bookId).toMatch(UUID_V4);

  await page.getByRole("button", { name: "Open the book" }).click();
  await saveOpenBook(page);
  expect([...store.keys()]).toEqual([bookId]);
  await first.close();

  const second = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await signedIn(second);
  await stubAccount(second, store);
  const other = await second.newPage();
  await other.goto(`${baseUrl}/se.html?open=${bookId}&product=se`, { waitUntil: "domcontentloaded" });
  await expect(other.locator("#app-title")).toContainText("Marlow Joinery", { timeout: 30_000 });
  await expect(other.locator(".open-missing")).toHaveCount(0);
  await second.close();
});

// Saves the open book to the account from the Book tab.
async function saveOpenBook(page) {
  await page.locator('.tab-btn[data-view="book"]').click();
  await page.locator("#book-account").getByRole("button", { name: "Save to my account", exact: true }).click();
  await expect(page.locator("#toast")).toContainText("Saved to your account as version 1.", { timeout: 30_000 });
}

test("a book that arrived from Submit with its id keeps that id in the account, and opens from ?open= in a browser with no copy", async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const store = new Map();
  const bookId = "3f2b8c1e-9d4a-4b6f-8e2d-7a1c5b9e0f42";
  const book = buildNewBook({ product: "se", businessName: "Hartley Kitchens", yearEnd: "2027-04-05", vatRegistered: true });
  const lines = [
    {
      entryNumber: "S-0001",
      sourceJournalID: "sales",
      postingDate: "2026-05-10",
      accountMainID: "4000",
      amount: 1200,
      documentType: "invoice",
      documentReference: "101",
      detailComment: "Marlow Joinery",
      taxCode: "S",
      taxRate: 0.2,
    },
  ];
  const payload = { bookId, product: "se", book: JSON.parse(writeBookJson(book, lines)) };
  const encoded = zlib.deflateRawSync(Buffer.from(JSON.stringify(payload), "utf8")).toString("base64url");

  const first = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await signedIn(first);
  await stubAccount(first, store);
  const page = await first.newPage();
  await page.goto(`${baseUrl}/se.html#book=${encoded}`, { waitUntil: "domcontentloaded" });
  await expect(page.locator("#app-title")).toContainText("Hartley Kitchens", { timeout: 30_000 });
  await saveOpenBook(page);
  expect([...store.keys()]).toEqual([bookId]);
  await first.close();

  const second = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await signedIn(second);
  await stubAccount(second, store);
  const other = await second.newPage();
  await other.goto(`${baseUrl}/se.html?open=${bookId}&product=se`, { waitUntil: "domcontentloaded" });
  await expect(other.locator("#app-title")).toContainText("Hartley Kitchens", { timeout: 30_000 });
  await second.close();
});
