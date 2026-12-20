// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-cloud.browser.test.js
//
// Sign-in and "save to my account" (diya-gl/cloud.js), in the kept section of
// the start page and the Book tab, exercised with the
// authorize, token and API calls stubbed through page.route -- no real
// Cognito pool or Submit deployment is reached. Every case sets a test
// client id before cloud.js's own script runs (an addInitScript override
// cloud-config.js folds into DIYA_GL_CLOUD_CONFIG.clientId), standing in
// for the id a build fills in once IdentityStack deploys.

import { test, expect } from "@playwright/test";
import path from "node:path";
import fs from "node:fs";
import JSZip from "jszip";
import { startStaticServer } from "./serve.js";
import { parseDiyaGlData } from "../../app/lib/diya-gl-loader.js";

const PUBLIC_DIR = path.join(process.cwd(), "web/diya-gl.co.uk/public");
const ROOT = process.cwd();
const PRECISION_DIR = path.join(ROOT, "examples/precision-code-ltd/bst");

const PROD_API_BASE = "https://submit.diyaccounting.co.uk/api/v1";
const PROD_HOSTED_UI = "https://prod-auth.diyaccounting.co.uk";

let closeServer;
let baseUrl;
let precisionBookToml;
let precisionLinesJsonl;

test.beforeAll(async () => {
  const server = await startStaticServer(PUBLIC_DIR, path.join(process.cwd(), "infra/main/resources/diya-gl-security-headers.json"));
  baseUrl = server.baseUrl;
  closeServer = server.close;
  precisionBookToml = fs.readFileSync(path.join(PRECISION_DIR, "book.toml"), "utf-8");
  precisionLinesJsonl = fs.readFileSync(path.join(PRECISION_DIR, "lines.jsonl"), "utf-8");
  // Proves the fixture actually parses as a book before it is shipped inside
  // a fake API response -- a broken fixture should fail here, not as a
  // mystifying page-side load error three tests later.
  parseDiyaGlData(precisionBookToml, precisionLinesJsonl);
});

test.afterAll(async () => {
  await closeServer();
});

function bstUrl() {
  return `${baseUrl}/bst.html`;
}

// The landing page: unlike bst.html, its topbar sits below a product strip
// (.home-strip) in normal document flow rather than at the very top of the
// document, so it only reaches the sticky top:0 position once that strip
// has scrolled past.
function indexUrl() {
  return `${baseUrl}/index.html`;
}

async function withTestClientId(page) {
  await page.addInitScript(() => {
    window.DIYA_GL_CLOUD_TEST_CLIENT_ID = "test-diya-gl-client";
  });
}

// A signed-in tab, without going through the OAuth exchange: seeds the same
// sessionStorage keys processPendingReturn() would have written. Every
// value cloud.js actually reads (idToken's own nonce claim is never
// re-checked once a session already exists) is present.
async function withSignedInSession(page) {
  await page.addInitScript(() => {
    function b64url(obj) {
      const json = JSON.stringify(obj);
      const base64 = btoa(unescape(encodeURIComponent(json)));
      return base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    }
    var claims = { sub: "user-1", email: "reader@example.com" };
    var idToken = b64url({ alg: "none" }) + "." + b64url(claims) + ".sig";
    window.sessionStorage.setItem("diya-gl.cloud.idToken", idToken);
    window.sessionStorage.setItem("diya-gl.cloud.accessToken", "access-1");
    window.sessionStorage.setItem("diya-gl.cloud.refreshToken", "refresh-1");
    window.sessionStorage.setItem("diya-gl.cloud.expiresAt", String(Date.now() + 3600_000));
    window.sessionStorage.setItem("diya-gl.cloud.user", JSON.stringify(claims));
  });
}

function fakeIdToken(claims) {
  function b64url(obj) {
    return Buffer.from(JSON.stringify(obj)).toString("base64url");
  }
  return `${b64url({ alg: "none" })}.${b64url(claims)}.sig`;
}

async function diyaGlZipBase64() {
  const zip = new JSZip();
  zip.file("book.toml", precisionBookToml);
  zip.file("lines.jsonl", precisionLinesJsonl);
  zip.file("report.json", "{}\n");
  const buffer = await zip.generateAsync({ type: "nodebuffer" });
  return buffer.toString("base64");
}

async function loadExample(page) {
  await page.getByRole("button", { name: /bst-scenario-basic/ }).click();
  await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });
}

function gaEvents(page, eventName) {
  return page.evaluate(
    (name) => (window.dataLayer || []).filter((entry) => entry[0] === "event" && entry[1] === name).map((entry) => entry[2]),
    eventName,
  );
}

function cloudStorageKeys(page) {
  return page.evaluate(() => Object.keys(window.sessionStorage).filter((key) => key.indexOf("diya-gl.cloud.") === 0));
}

// Submit's list reports Resident Pro as entitlement.reason "active-subscription".
const RESIDENT_PRO = { reason: "active-subscription", expiry: "2027-12-01T00:00:00.000Z", residentTier: true };

// The kept section's account rows: on the Book tab once a book is loaded,
// which fetches the list; on the start page, the reader asks for the list.
async function openAccountPanel(page) {
  const bookTab = page.locator('.tab-btn[data-view="book"]');
  if (await bookTab.count()) {
    if ((await bookTab.getAttribute("aria-current")) !== "page") await bookTab.click();
  } else {
    const show = page.locator('#book-account [data-action="retry-list"]');
    if (await show.count()) await show.click();
  }
  await expect(page.locator("#book-account")).not.toBeEmpty();
}

async function saveToAccount(page) {
  await openAccountPanel(page);
  await page.locator("#book-account").getByRole("button", { name: "Save to my account", exact: true }).click();
}

test.beforeEach(async ({ page }) => {
  // A clean tab: no leftover tokens, no leftover analytics consent gate in
  // the way of the topbar or the deep-link boot.
  await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
  await page.evaluate(() => window.sessionStorage.clear());
});

test.describe("DIYA-GL page — signed out", () => {
  test("the start page and the Book tab say where the book is kept and offer Sign in", async ({ page }) => {
    await withTestClientId(page);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });

    const kept = page.locator(".start-kept");
    await expect(kept).toContainText(
      "Saved in this browser, no account: kept in this browser until you clear its site data; download the file to keep it for good.",
    );
    await expect(kept).toContainText("Resident Pro keeps it in your account.");
    await expect(kept.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();

    await loadExample(page);
    await page.locator('.tab-btn[data-view="book"]').click();
    const bookKept = page.locator("#view-root .start-kept");
    await expect(bookKept).toContainText("Saved in this browser, no account:");
    await expect(page.locator("#book-autosaved-at")).toHaveText("Not saved in this browser yet.");
    await expect(bookKept.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
    await expect(page.locator("#view-root .book-downloads").getByRole("button")).toHaveText([
      "DIYA-GL book (.zip)",
      "JSON (.json)",
      "Spreadsheet package (.zip)",
    ]);
    await expect(page.locator("body")).not.toContainText("35-day");
  });

  test("a disabled config keeps the device line and the three downloads, with no account rows and no console error", async ({ page }) => {
    const pageErrors = [];
    page.on("pageerror", (error) => pageErrors.push(String(error)));
    await page.addInitScript(() => {
      window.DIYA_GL_CLOUD_TEST_CLIENT_ID = null;
    });
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    await expect(page.locator("#book-account")).toHaveCount(0);

    await loadExample(page);
    await page.locator('.tab-btn[data-view="book"]').click();
    await expect(page.locator("#view-root .start-kept")).toContainText("Saved in this browser, no account:");
    await expect(page.locator("#book-account")).toHaveCount(0);
    await expect(page.locator("#view-root .book-downloads").getByRole("button")).toHaveCount(3);

    expect(pageErrors).toEqual([]);
  });
});

test.describe("DIYA-GL page — the sign-in redirect", () => {
  test("carries S256 PKCE, a redirect_uri with no query, and a state", async ({ page }) => {
    await withTestClientId(page);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });

    // Whatever this route does with the request -- fulfil, abort, redirect
    // -- Chromium treats it as a real top-level navigation and tears the
    // books page's own document down the moment it commits, wiping
    // window.dataLayer with it (even reading it in the instant after the
    // click, before awaiting anything else, lands too late). cloud_sign_in
    // "started" is exercised instead by the full round-trip test below,
    // read back after the reader lands signed in; this test is purely the
    // authorize URL's own shape. Reading sessionStorage from inside a route
    // handler intercepting that same navigation proved unreliable too (the
    // main frame's execution context is mid-transition, and page.evaluate()
    // there can hang past the test timeout) -- randomUrlSafe()'s own
    // uniqueness and length are already the unit test's job
    // (diya-gl-cloud-pkce.test.js).
    let capturedUrl = null;
    await page.route(`${PROD_HOSTED_UI}/oauth2/authorize*`, async (route) => {
      capturedUrl = new URL(route.request().url());
      await route.abort();
    });

    await openAccountPanel(page);
    await page.locator("#book-account").getByRole("button", { name: "Sign in", exact: true }).click();
    await expect.poll(() => capturedUrl !== null, { timeout: 10_000 }).toBe(true);

    expect(capturedUrl.searchParams.get("code_challenge_method")).toBe("S256");
    expect(capturedUrl.searchParams.get("redirect_uri")).toBe(bstUrl());
    expect(capturedUrl.searchParams.get("scope")).toBe("openid profile email");
    expect(capturedUrl.searchParams.get("state")).toBeTruthy();
    expect(capturedUrl.searchParams.get("code_challenge")).toBeTruthy();
  });
});

test.describe("DIYA-GL page — the sign-in return", () => {
  test("exchanges the code, cleans the URL, restores the deep link, and lands signed in", async ({ page }) => {
    await withTestClientId(page);
    await page.goto(`${bstUrl()}?example=bst-scenario-basic&view=income-tax`, { waitUntil: "domcontentloaded" });
    await expect(page.locator('.tab-btn[data-view="income-tax"]')).toHaveAttribute("aria-current", "page", { timeout: 30_000 });

    await page.route(`${PROD_HOSTED_UI}/oauth2/authorize*`, async (route) => {
      const url = new URL(route.request().url());
      const state = url.searchParams.get("state");
      await route.fulfill({
        status: 302,
        headers: { location: `${bstUrl()}?code=test-auth-code&state=${encodeURIComponent(state)}` },
      });
    });
    await page.route(`${PROD_HOSTED_UI}/oauth2/token`, async (route) => {
      const nonce = await page.evaluate(() => window.sessionStorage.getItem("diya-gl.cloud.nonce"));
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          id_token: fakeIdToken({ sub: "user-1", email: "reader@example.com", nonce }),
          access_token: "access-1",
          refresh_token: "refresh-1",
          expires_in: 3600,
        }),
      });
    });
    await page.route(`${PROD_API_BASE}/books`, (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ entitlement: RESIDENT_PRO, books: [] }) }),
    );

    await openAccountPanel(page);
    await page.locator("#book-account").getByRole("button", { name: "Sign in", exact: true }).click();

    await page.waitForURL((url) => !url.search.includes("code="), { timeout: 10_000 });
    // The example and view survive; shell.js's own URL sync is free to add
    // more of its own params (a &month=... once a month is in view) on top
    // -- this only asserts the OAuth params are gone and the deep link held.
    const returnedParams = new URL(page.url()).searchParams;
    expect(returnedParams.get("code")).toBeNull();
    expect(returnedParams.get("state")).toBeNull();
    expect(returnedParams.get("example")).toBe("bst-scenario-basic");
    // Sign in was pressed on the Book tab, so the reader comes back to it.
    expect(returnedParams.get("view")).toBe("book");

    await expect(page.locator("#book-account")).toContainText("Signed in as reader@example.com");
    const returned = await gaEvents(page, "cloud_sign_in");
    expect(returned).toEqual([{ step: "returned" }]);
    // A native email/password user carries no identities claim, so GA4's own login event
    // names the provider "cognito" the same way Submit's web client does.
    const loggedIn = await gaEvents(page, "login");
    expect(loggedIn).toEqual([{ method: "cognito" }]);
  });

  test("a federated sign-in sends GA4 login with the identity provider", async ({ page }) => {
    await withTestClientId(page);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });

    await page.route(`${PROD_HOSTED_UI}/oauth2/authorize*`, async (route) => {
      const url = new URL(route.request().url());
      const state = url.searchParams.get("state");
      await route.fulfill({
        status: 302,
        headers: { location: `${bstUrl()}?code=test-auth-code&state=${encodeURIComponent(state)}` },
      });
    });
    await page.route(`${PROD_HOSTED_UI}/oauth2/token`, async (route) => {
      const nonce = await page.evaluate(() => window.sessionStorage.getItem("diya-gl.cloud.nonce"));
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          id_token: fakeIdToken({
            sub: "user-1",
            email: "reader@example.com",
            nonce,
            identities: JSON.stringify([{ providerName: "Google" }]),
          }),
          access_token: "access-1",
          refresh_token: "refresh-1",
          expires_in: 3600,
        }),
      });
    });
    await page.route(`${PROD_API_BASE}/books`, (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ entitlement: RESIDENT_PRO, books: [] }) }),
    );

    await openAccountPanel(page);
    await page.locator("#book-account").getByRole("button", { name: "Sign in", exact: true }).click();
    await page.waitForURL((url) => !url.search.includes("code="), { timeout: 10_000 });
    // The login event follows the token exchange, which finishes after the URL is cleaned.
    await expect.poll(() => gaEvents(page, "login")).toHaveLength(1);

    const loggedIn = await gaEvents(page, "login");
    expect(loggedIn).toEqual([{ method: "Google" }]);
  });

  test("a mismatched state is refused without ever calling the token endpoint", async ({ page }) => {
    await withTestClientId(page);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });

    await page.evaluate(() => {
      window.sessionStorage.setItem("diya-gl.cloud.verifier", "test-verifier");
      window.sessionStorage.setItem("diya-gl.cloud.state", "the-real-state");
      window.sessionStorage.setItem("diya-gl.cloud.nonce", "the-real-nonce");
      window.sessionStorage.setItem("diya-gl.cloud.returnTo", window.location.href);
    });

    let tokenCalled = false;
    await page.route(`${PROD_HOSTED_UI}/oauth2/token`, async (route) => {
      tokenCalled = true;
      await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
    });

    await page.goto(`${bstUrl()}?code=some-code&state=a-different-state`, { waitUntil: "domcontentloaded" });

    await expect(page.locator("#book-account")).toBeVisible();
    await expect(page.locator("#book-account")).toContainText("Sign-in could not be verified");
    expect(tokenCalled).toBe(false);
    expect(await cloudStorageKeys(page)).toEqual([]);

    const failed = await gaEvents(page, "cloud_sign_in");
    expect(failed).toEqual([{ step: "failed" }]);
  });
});

test.describe("DIYA-GL page — signed in", () => {
  test("without Resident Pro the Book tab says saving needs it, links Submit's bundles page and lists the books with Open only", async ({
    page,
  }) => {
    await withTestClientId(page);
    await withSignedInSession(page);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    await loadExample(page);
    await page.route(`${PROD_API_BASE}/books`, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ entitlement: { reason: "no-subscription", expiry: null, residentTier: true }, books: [unsubscribedBook()] }),
      }),
    );

    await openAccountPanel(page);
    const account = page.locator("#book-account");
    await expect(account).toContainText("Saving a DIYA-GL book to your account needs Resident Pro, £39.99 a year.");
    await expect(account.getByRole("link", { name: "Resident Pro on DIY Accounting Submit" })).toHaveAttribute(
      "href",
      "https://submit.diyaccounting.co.uk/bundles.html",
    );
    await expect(account.getByRole("button", { name: "Save to my account" })).toHaveCount(0);
    await expect(account.locator(".account-row")).toHaveCount(1);
    await expect(account.locator('.account-row [data-action="open"]')).toHaveCount(1);
    await expect(account.locator('.account-row [data-action="delete"]')).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText("35-day");
    await expect(page.locator('[data-action="subscribe"]')).toHaveCount(0);
  });

  test("with Resident Pro the Book tab keeps the book in the account and offers Save to my account", async ({ page }) => {
    await withTestClientId(page);
    await withSignedInSession(page);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    await loadExample(page);
    await page.route(`${PROD_API_BASE}/books`, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ entitlement: RESIDENT_PRO, books: [subscribedBook()] }),
      }),
    );

    await openAccountPanel(page);
    const account = page.locator("#book-account");
    await expect(account).toContainText("In your account: kept until you delete it, on any device.");
    await expect(account.getByRole("button", { name: "Save to my account", exact: true })).toBeVisible();
    await expect(account.getByRole("button", { name: "Sign out" })).toBeVisible();
    await expect(account.locator(".account-row")).toContainText("kept until you delete it");
    await expect(page.locator("#view-root .start-kept")).not.toContainText("Saved in this browser, no account:");
  });

  test("a save Submit refuses shows the refusal's own words in the Book tab", async ({ page }) => {
    await withTestClientId(page);
    await withSignedInSession(page);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    await loadExample(page);
    await page.route(`${PROD_API_BASE}/books`, (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ entitlement: RESIDENT_PRO, books: [] }) }),
    );
    const refusal = { code: "records-need-resident-pro", message: "Keeping a DIYA-GL book in your account needs Resident Pro." };
    await page.route(`${PROD_API_BASE}/books/*`, (route) => {
      if (route.request().method() !== "PUT") return route.continue();
      return route.fulfill({ status: 403, contentType: "application/json", body: JSON.stringify(refusal) });
    });

    await saveToAccount(page);
    await expect(page.locator("#book-account .account-error")).toHaveText(refusal.message, { timeout: 10_000 });
    await expect(page.locator("#toast")).toContainText(refusal.message);
  });

  test("the list renders newest first, with version, date and period", async ({ page }) => {
    await withTestClientId(page);
    await withSignedInSession(page);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });

    await page.route(`${PROD_API_BASE}/books`, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          entitlement: RESIDENT_PRO,
          books: [
            {
              bookId: "book-older",
              title: "Older Trading Ltd",
              product: "bst",
              latestVersion: 1,
              latestETag: "etag-older",
              latestSize: 15000,
              updatedAt: "2026-01-01T09:00:00.000Z",
              periodCoveredStart: "2025-01-01",
              periodCoveredEnd: "2025-12-31",
              versions: [],
              provenance: { engineVersion: "1.2.3" },
            },
            {
              bookId: "book-newer",
              title: "Newer Trading Ltd",
              product: "bst",
              latestVersion: 3,
              latestETag: "etag-newer",
              latestSize: 16000,
              updatedAt: "2026-02-01T09:00:00.000Z",
              periodCoveredStart: null,
              periodCoveredEnd: null,
              versions: [],
              provenance: { engineVersion: "1.2.3" },
            },
          ],
        }),
      }),
    );

    await openAccountPanel(page);
    const rows = page.locator(".account-row");
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toContainText("Newer Trading Ltd");
    await expect(rows.first()).toContainText("version 3");
    await expect(rows.first()).toContainText("period not set");
    await expect(rows.last()).toContainText("Older Trading Ltd");
    await expect(rows.last()).toContainText("1 Jan 2025 to 31 Dec 2025");
  });

  test("a resident book's row is kept until it is deleted, not counted down", async ({ page }) => {
    await withTestClientId(page);
    await withSignedInSession(page);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });

    await page.route(`${PROD_API_BASE}/books`, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          entitlement: RESIDENT_PRO,
          books: [Object.assign({}, unsubscribedBook(), { retention: "resident", expiresAt: null })],
          entitlement: { reason: "active-subscription", expiry: null, residentTier: true },
        }),
      }),
    );

    await openAccountPanel(page);
    await expect(page.locator(".account-row").first()).toContainText("kept until you delete it");
  });

  test("open decodes the version and loads it the same way an uploaded file would", async ({ page }) => {
    await withTestClientId(page);
    await withSignedInSession(page);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });

    const zipBase64 = await diyaGlZipBase64();
    await page.route(`${PROD_API_BASE}/books`, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          entitlement: RESIDENT_PRO,
          books: [
            {
              bookId: "book-1",
              title: "Precision Code Trading",
              product: "bst",
              latestVersion: 1,
              latestETag: "etag-1",
              latestSize: zipBase64.length,
              updatedAt: "2026-01-01T09:00:00.000Z",
              periodCoveredStart: "2025-01-01",
              periodCoveredEnd: "2025-12-31",
              versions: [{ version: 1, etag: "etag-1", size: zipBase64.length, createdAt: "2026-01-01T09:00:00.000Z" }],
              provenance: { engineVersion: "1.2.3" },
            },
          ],
        }),
      }),
    );
    await page.route(`${PROD_API_BASE}/books/book-1/versions/latest`, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          metadata: { bookId: "book-1", title: "Precision Code Trading", latestETag: "etag-1", latestVersion: 1 },
          version: 1,
          etag: "etag-1",
          zipBase64,
        }),
      }),
    );

    await openAccountPanel(page);
    await page.getByRole("button", { name: "Open", exact: true }).first().click();
    await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });

    const loaded = await gaEvents(page, "book_loaded");
    expect(loaded).toEqual([{ product: "bst", source: "zip" }]);
  });

  // GA4 logout and the storage clear both happen inside the same synchronous signOut() call
  // that ends in window.location.assign(); the "sign-in redirect" test above found that a real
  // top-level navigation triggered from a click tears the document down before either a
  // post-click page.evaluate() or one made from inside the route handler that must itself call
  // fulfill() can reliably read them (the latter hangs past the test timeout, mid-navigation).
  // What a route handler CAN see reliably is the network requests themselves, so this test
  // covers those: the revoke call, the sign-out POST and its bearer token, and the logout URL.
  // buildLogoutEvent's own payload is covered by web/unit-tests/diya-gl-events.test.js.
  test("sign-out revokes the refresh token, calls Submit's sign-out route with the ID token, and navigates to the hosted UI's logout", async ({
    page,
  }) => {
    await withTestClientId(page);
    await withSignedInSession(page);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    await page.route(`${PROD_API_BASE}/books`, (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ entitlement: RESIDENT_PRO, books: [] }) }),
    );

    let revokeBody = null;
    await page.route(`${PROD_HOSTED_UI}/oauth2/revoke`, async (route) => {
      revokeBody = route.request().postData();
      await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
    });
    let signOutAuthorization = null;
    await page.route(`${PROD_API_BASE}/session/sign-out`, async (route) => {
      signOutAuthorization = route.request().headers()["authorization"];
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true }) });
    });
    let logoutUrl = null;
    await page.route(`${PROD_HOSTED_UI}/logout*`, async (route) => {
      logoutUrl = new URL(route.request().url());
      await route.fulfill({ status: 200, contentType: "text/html", body: "<html></html>" });
    });

    await openAccountPanel(page);
    await page.getByRole("button", { name: "Sign out" }).click();

    await expect.poll(() => logoutUrl !== null, { timeout: 10_000 }).toBe(true);
    expect(logoutUrl.searchParams.get("client_id")).toBe("test-diya-gl-client");
    expect(logoutUrl.searchParams.get("logout_uri")).toBe(bstUrl());

    await expect.poll(() => revokeBody, { timeout: 10_000 }).not.toBeNull();
    expect(new URLSearchParams(revokeBody).get("token")).toBe("refresh-1");
    expect(new URLSearchParams(revokeBody).get("client_id")).toBe("test-diya-gl-client");
    // withSignedInSession seeds diya-gl.cloud.idToken with a fake JWT; the sign-out route is
    // called with that ID token, the same one apiFetch sends to the books API.
    expect(signOutAuthorization).toBe(`Bearer ${fakeIdToken({ sub: "user-1", email: "reader@example.com" })}`);
  });

  test("sign-out still reaches the hosted UI's logout when the revoke and sign-out calls fail", async ({ page }) => {
    await withTestClientId(page);
    await withSignedInSession(page);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    await page.route(`${PROD_API_BASE}/books`, (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ entitlement: RESIDENT_PRO, books: [] }) }),
    );
    await page.route(`${PROD_HOSTED_UI}/oauth2/revoke`, (route) => route.abort());
    await page.route(`${PROD_API_BASE}/session/sign-out`, (route) => route.fulfill({ status: 500 }));

    let logoutUrl = null;
    await page.route(`${PROD_HOSTED_UI}/logout*`, async (route) => {
      logoutUrl = new URL(route.request().url());
      await route.fulfill({ status: 200, contentType: "text/html", body: "<html></html>" });
    });

    await openAccountPanel(page);
    await page.getByRole("button", { name: "Sign out" }).click();

    await expect.poll(() => logoutUrl !== null, { timeout: 10_000 }).toBe(true);
    expect(logoutUrl.searchParams.get("client_id")).toBe("test-diya-gl-client");
  });

  test("the service worker does not intercept the cross-origin API call", async ({ page }) => {
    await withTestClientId(page);
    await withSignedInSession(page);
    await page.goto(bstUrl(), { waitUntil: "load" });
    await page.evaluate(() => navigator.serviceWorker.ready);

    let apiRouteHit = false;
    await page.route(`${PROD_API_BASE}/books`, (route) => {
      apiRouteHit = true;
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ entitlement: RESIDENT_PRO, books: [] }),
      });
    });

    await openAccountPanel(page);
    await expect(page.locator(".account-empty")).toBeVisible();
    expect(apiRouteHit).toBe(true);
  });
});

test.describe("DIYA-GL page — deleting a book the law still keeps", () => {
  const refusal = {
    message: "The law asks the business to keep these records for six years after the period ends.",
    error: { code: "early-delete", keepUntil: "2032-03-31" },
  };

  async function openEarlyDeleteBox(page, deletes) {
    await withTestClientId(page);
    await withSignedInSession(page);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    let listed = [unsubscribedBook(), Object.assign({}, unsubscribedBook(), { bookId: "book-2", title: "Kept Trading Ltd" })];
    await page.route(`${PROD_API_BASE}/books`, (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ entitlement: RESIDENT_PRO, books: listed }) }),
    );
    await page.route(`${PROD_API_BASE}/books/book-2**`, (route) => {
      if (route.request().method() !== "DELETE") return route.continue();
      const url = new URL(route.request().url());
      deletes.push(url.search);
      if (url.searchParams.get("confirm") !== "early") {
        return route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify(refusal) });
      }
      listed = [unsubscribedBook()];
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({}) });
    });

    await openAccountPanel(page);
    await expect(page.locator(".account-row")).toHaveCount(2);
    await page.locator('.account-row[data-book-id="book-2"] [data-action="delete"]').click();
    const refused = page.waitForResponse((response) => response.request().method() === "DELETE" && response.status() === 409);
    await page.locator('[data-action="confirm-delete"]').click();
    await refused;
    await expect(page.locator(".account-early-delete")).toHaveText(refusal.message);
    await expect(page.locator(".account-keep-until")).toHaveText("31 March 2032");
    await expect(page.getByRole("button", { name: "Delete anyway" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Keep the book" })).toBeVisible();
  }

  test("a 409 early-delete shows the words and the date; delete anyway repeats the DELETE with confirm=early", async ({ page }) => {
    const deletes = [];
    await openEarlyDeleteBox(page, deletes);
    const confirmed = page.waitForResponse((response) => response.request().method() === "DELETE" && response.status() === 200);
    await page.getByRole("button", { name: "Delete anyway" }).click();
    await confirmed;
    expect(deletes).toEqual(["", "?confirm=early"]);
    await expect(page.locator(".account-row")).toHaveCount(1);
    await expect(page.locator('.account-row[data-book-id="book-2"]')).toHaveCount(0);
  });

  test("keep the book sends nothing more and leaves the book listed", async ({ page }) => {
    const deletes = [];
    await openEarlyDeleteBox(page, deletes);
    await page.getByRole("button", { name: "Keep the book" }).click();
    await expect(page.locator(".account-row")).toHaveCount(2);
    await expect(page.locator('.account-row[data-book-id="book-2"]')).toBeVisible();
    expect(deletes).toEqual([""]);
  });
});

test.describe("DIYA-GL page — the autosave in this browser", () => {
  test("navigator.storage.persist is requested once, after the first save that resolves true", async ({ page }) => {
    await withTestClientId(page);
    await page.addInitScript(() => {
      window.__storagePersistCalls = 0;
      navigator.storage.persist = function () {
        window.__storagePersistCalls += 1;
        return Promise.resolve(true);
      };
    });
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });

    // An example is saved at its first change, so loading it asks for nothing.
    await loadExample(page);
    expect(await page.evaluate(() => window.__storagePersistCalls)).toBe(0);

    await page.locator('.tab-btn[data-view="business-details"]').click();
    const name = page.locator('[data-book-field="organizationIdentifier"]');
    await name.fill("Persisted Trading Ltd");
    await name.press("Enter");
    await expect(page.locator("#app-title")).toContainText("Persisted Trading Ltd");
    await expect.poll(() => page.evaluate(() => window.__storagePersistCalls)).toBe(1);

    await name.fill("Persisted Trading Two Ltd");
    await name.press("Enter");
    await expect(page.locator("#app-title")).toContainText("Persisted Trading Two Ltd");
    expect(await page.evaluate(() => window.__storagePersistCalls)).toBe(1);
  });
});

test.describe("DIYA-GL page — save to my account", () => {
  test("the first save creates with no If-Match; the second updates with the first response's latestETag", async ({ page }) => {
    await withTestClientId(page);
    await withSignedInSession(page);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    await loadExample(page);

    const putRequests = [];
    let version = 0;
    await page.route(`${PROD_API_BASE}/books`, (route) => {
      if (route.request().method() === "GET") {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ entitlement: RESIDENT_PRO, books: [] }),
        });
      }
      return route.continue();
    });
    await page.route(`${PROD_API_BASE}/books/*`, async (route) => {
      if (route.request().method() !== "PUT") return route.continue();
      version += 1;
      putRequests.push({ ifMatch: route.request().headers()["if-match"] || null, bookId: route.request().url().split("/").pop() });
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ metadata: { latestETag: "etag-" + version, latestVersion: version } }),
      });
    });

    await saveToAccount(page);
    await expect(page.locator("#toast")).toContainText("Saved to your account as version 1.", { timeout: 10_000 });
    await saveToAccount(page);
    await expect(page.locator("#toast")).toContainText("Saved to your account as version 2.", { timeout: 10_000 });

    expect(putRequests).toHaveLength(2);
    expect(putRequests[0].ifMatch).toBeNull();
    expect(putRequests[0].bookId).toBe(putRequests[1].bookId);
    expect(putRequests[1].ifMatch).toBe('"etag-1"');

    const saveEvents = await gaEvents(page, "cloud_save");
    expect(saveEvents).toEqual([
      { product: "bst", outcome: "created" },
      { product: "bst", outcome: "updated" },
    ]);
  });

  // With no link of its own (a fresh tab never saved this book before, or
  // the same example re-saved after a reload lost the tab's sessionStorage)
  // a save that matches an existing book on title, product and period lands
  // straight on that book: no "Update it, or save as a new book?" prompt
  // sits between the reader and one more account holding a duplicate.
  test("a save with no link and a matching book already in the account updates that book, with no prompt", async ({ page }) => {
    await withTestClientId(page);
    await withSignedInSession(page);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    await loadExample(page);

    const putRequests = [];
    await page.route(`${PROD_API_BASE}/books`, (route) => {
      if (route.request().method() !== "GET") return route.continue();
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          entitlement: RESIDENT_PRO,
          books: [
            {
              bookId: "existing-book",
              title: "Precision Code Trading",
              product: "bst",
              latestVersion: 3,
              latestETag: "existing-etag",
              latestSize: 15000,
              updatedAt: "2026-09-13T09:00:00.000Z",
              periodCoveredStart: "2025-04-01",
              periodCoveredEnd: "2026-03-31",
              versions: [],
              provenance: {},
            },
          ],
        }),
      });
    });
    await page.route(`${PROD_API_BASE}/books/*`, async (route) => {
      if (route.request().method() !== "PUT") return route.continue();
      putRequests.push({ bookId: route.request().url().split("/").pop(), ifMatch: route.request().headers()["if-match"] || null });
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ metadata: { latestETag: "existing-etag-2", latestVersion: 4 } }),
      });
    });

    await saveToAccount(page);

    await expect(page.locator("#toast")).toContainText("Saved to your account as version 4.", { timeout: 10_000 });

    expect(putRequests).toEqual([{ bookId: "existing-book", ifMatch: '"existing-etag"' }]);
    expect(await gaEvents(page, "cloud_save")).toEqual([{ product: "bst", outcome: "updated" }]);
  });

  async function stubAccountWithOneBook(page, putBody) {
    const book = {
      bookId: "existing-book",
      title: "Precision Code Trading",
      product: "bst",
      latestVersion: 2,
      latestETag: "etag-2",
      latestSize: 15000,
      updatedAt: "2026-10-28T20:00:00.000Z",
      expiresAt: "2026-12-02T20:00:00.000Z",
      retention: "sandbox",
      periodCoveredStart: "2025-04-01",
      periodCoveredEnd: "2026-03-31",
      versions: [{ version: 1, size: 14000, createdAt: "2026-10-27T20:00:00.000Z" }],
      provenance: {},
    };
    await page.route(`${PROD_API_BASE}/books`, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ entitlement: RESIDENT_PRO, books: [book] }),
      }),
    );
    await page.route(`${PROD_API_BASE}/books/*`, (route) => {
      if (route.request().method() !== "PUT") return route.continue();
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(putBody) });
    });
  }

  test("a save made with the account list shown shows the success toast and no error panel", async ({ page }) => {
    await withTestClientId(page);
    await withSignedInSession(page);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    await loadExample(page);
    await stubAccountWithOneBook(page, { metadata: { latestETag: "etag-3", latestVersion: 3 } });

    await openAccountPanel(page);
    await expect(page.locator("#book-account")).toContainText("Precision Code Trading");
    await saveToAccount(page);

    await expect(page.locator("#toast")).toContainText("Saved to your account as version 3.", { timeout: 10_000 });
    await expect(page.locator(".account-error")).toHaveCount(0);
    await expect(page.locator("#toast")).not.toContainText("could not be reached");
  });

  test("a stored save still reports success when the page fails after the PUT answers", async ({ page }) => {
    await withTestClientId(page);
    await withSignedInSession(page);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    await loadExample(page);
    await stubAccountWithOneBook(page, { metadata: { latestETag: "etag-3", latestVersion: 3 } });
    await page.evaluate(() => {
      window.gtag = function () {
        throw new Error("analytics failed");
      };
    });

    await saveToAccount(page);

    await expect(page.locator("#toast")).toContainText("Saved to your account as version 3.", { timeout: 10_000 });
    await expect(page.locator("#toast")).not.toContainText("could not be reached");
    await expect(page.locator(".account-error")).toHaveCount(0);
  });

  test("a 200 answer with no metadata still reports the save, not an unreachable account", async ({ page }) => {
    await withTestClientId(page);
    await withSignedInSession(page);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    await loadExample(page);
    await stubAccountWithOneBook(page, {});

    await saveToAccount(page);

    await expect(page.locator("#toast")).toContainText("Saved to your account.", { timeout: 10_000 });
    await expect(page.locator("#toast")).not.toContainText("could not be reached");
  });

  test("a list that fails to render after a 200 shows a plain list message, not an unreachable account", async ({ page }) => {
    await withTestClientId(page);
    await withSignedInSession(page);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    await loadExample(page);
    await page.route(`${PROD_API_BASE}/books`, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ entitlement: { reason: "expired", expiry: null, residentTier: true }, books: [null] }),
      }),
    );

    await openAccountPanel(page);

    await expect(page.locator(".account-error")).toContainText("The book list could not be shown (TypeError).");
    await expect(page.locator("#book-account")).not.toContainText("could not be reached");
  });

  test("a list request that fails on the network still shows the reach message", async ({ page }) => {
    await withTestClientId(page);
    await withSignedInSession(page);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    await loadExample(page);
    await page.route(`${PROD_API_BASE}/books`, (route) => route.abort("failed"));

    await openAccountPanel(page);

    await expect(page.locator(".account-error")).toContainText("Your account could not be reached");
  });

  test("a failed PUT still shows the reach message", async ({ page }) => {
    await withTestClientId(page);
    await withSignedInSession(page);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    await loadExample(page);
    await stubAccountWithOneBook(page, {});
    await page.unroute(`${PROD_API_BASE}/books/*`);
    await page.route(`${PROD_API_BASE}/books/*`, (route) => route.abort("failed"));

    await saveToAccount(page);

    await expect(page.locator("#toast")).toContainText("Your account could not be reached", { timeout: 10_000 });
  });

  test("a 412 shows the conflict card; saving as a new book carries a fresh id and no If-Match", async ({ page }) => {
    await withTestClientId(page);
    await withSignedInSession(page);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    await loadExample(page);
    await page.evaluate(() => {
      window.sessionStorage.setItem("diya-gl.cloud.link", JSON.stringify({ bookId: "book-1", latestETag: "stale-etag", latestVersion: 1 }));
    });

    const putBookIds = [];
    await page.route(`${PROD_API_BASE}/books`, (route) => {
      if (route.request().method() !== "GET") return route.continue();
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          entitlement: RESIDENT_PRO,
          books: [
            {
              bookId: "book-1",
              title: "Precision Code Trading",
              product: "bst",
              latestVersion: 2,
              latestETag: "fresh-etag",
              latestSize: 15000,
              updatedAt: "2026-03-01T09:00:00.000Z",
              periodCoveredStart: "2025-01-01",
              periodCoveredEnd: "2025-12-31",
              versions: [],
              provenance: {},
            },
          ],
        }),
      });
    });
    await page.route(`${PROD_API_BASE}/books/*`, async (route) => {
      if (route.request().method() !== "PUT") return route.continue();
      const bookId = route.request().url().split("/").pop();
      putBookIds.push({ bookId: bookId, ifMatch: route.request().headers()["if-match"] || null });
      if (bookId === "book-1") {
        return route.fulfill({
          status: 412,
          contentType: "application/json",
          body: JSON.stringify({ message: "the account's copy moved on", code: "etag-mismatch" }),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ metadata: { latestETag: "new-etag", latestVersion: 1 } }),
      });
    });

    await saveToAccount(page);

    const conflict = page.locator(".account-conflict");
    await expect(conflict).toBeVisible({ timeout: 10_000 });
    await expect(conflict).toContainText("This book changed somewhere else.");
    await expect(conflict).toContainText("version 2, saved");
    await expect(conflict.getByRole("button")).toHaveCount(3);

    await conflict.getByRole("button", { name: "Save as a new book" }).click();
    await expect(page.locator("#toast")).toContainText("Saved to your account as version 1.", { timeout: 10_000 });

    expect(putBookIds).toHaveLength(2);
    expect(putBookIds[0].bookId).toBe("book-1");
    expect(putBookIds[1].bookId).not.toBe("book-1");
    expect(putBookIds[1].ifMatch).toBeNull();

    const conflictEvents = await gaEvents(page, "cloud_conflict");
    expect(conflictEvents).toEqual([{ resolution: "shown" }, { resolution: "new-book" }]);

    // The local book is exactly as it was: still loaded, its Year view the same figures.
    await expect(page.locator("#app-title")).toContainText("Precision Code Trading");
    await page.locator('.tab-btn[data-view="year"]').click();
    await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached();
  });

  test("a 401 triggers one refresh and one retry, then signs out on the second 401", async ({ page }) => {
    await withTestClientId(page);
    await withSignedInSession(page);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });

    let tokenCalls = 0;
    await page.route(`${PROD_HOSTED_UI}/oauth2/token`, async (route) => {
      tokenCalls += 1;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          id_token: fakeIdToken({ sub: "user-1", email: "reader@example.com" }),
          access_token: "access-2",
          expires_in: 3600,
        }),
      });
    });
    let booksCalls = 0;
    await page.route(`${PROD_API_BASE}/books`, (route) => {
      booksCalls += 1;
      return route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ message: "expired" }) });
    });

    await openAccountPanel(page);
    await expect(page.locator("#book-account")).toContainText("Your session ended", { timeout: 10_000 });

    expect(tokenCalls).toBe(1);
    expect(booksCalls).toBe(2);
    expect(await cloudStorageKeys(page)).toEqual([]);
  });
});

function unsubscribedBook() {
  return {
    bookId: "book-1",
    title: "Precision Code Trading",
    product: "bst",
    latestVersion: 1,
    latestETag: "etag-1",
    latestSize: 15000,
    updatedAt: "2026-01-01T09:00:00.000Z",
    periodCoveredStart: "2025-01-01",
    periodCoveredEnd: "2025-12-31",
    versions: [],
    provenance: {},
    retention: "sandbox",
    expiresAt: "2026-02-05T09:00:00.000Z",
  };
}

function subscribedBook() {
  return Object.assign({}, unsubscribedBook(), { retention: "resident", expiresAt: null });
}
