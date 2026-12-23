// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-cloud.browser.test.js
//
// "Save to my account" (cloud.js) on the pages under Submit's /accounting/, in the kept section of
// the start page and the Book tab: signed in with Submit's own session, with the API calls stubbed
// through page.route, so no real Submit deployment is reached.

import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import path from "node:path";
import fs from "node:fs";
import JSZip from "jszip";
import { startEmbeddedServer } from "./serve.js";
import { signInToSubmit, submitToken } from "./submit-session.js";
import { parseDiyaGlData } from "../../app/lib/diya-gl-loader.js";
import { openView } from "./diya-gl-views.js";

const PUBLIC_DIR = path.join(process.cwd(), "web/diya-gl.co.uk/public");
const ROOT = process.cwd();
const PRECISION_DIR = path.join(ROOT, "examples/precision-code-ltd/bst");

let closeServer;
let baseUrl;
let submitOrigin;
let apiBase;
let precisionBookToml;
let precisionLinesJsonl;

test.beforeAll(async () => {
  const server = await startEmbeddedServer();
  baseUrl = server.accountingUrl;
  submitOrigin = server.baseUrl;
  apiBase = `${submitOrigin}/api/v1`;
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

async function diyaGlZipBase64() {
  const zip = new JSZip();
  zip.file("book.toml", precisionBookToml);
  zip.file("lines.jsonl", precisionLinesJsonl);
  zip.file("report.json", "{}\n");
  const buffer = await zip.generateAsync({ type: "nodebuffer" });
  return buffer.toString("base64");
}

async function loadExample(page) {
  await page.locator('[data-example="bst-scenario-basic"]').click();
  await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });
}

function gaEvents(page, eventName) {
  return page.evaluate(
    (name) => (window.dataLayer || []).filter((entry) => entry[0] === "event" && entry[1] === name).map((entry) => entry[2]),
    eventName,
  );
}

// Submit's list reports Resident Pro as entitlement.reason "active-subscription".
const RESIDENT_PRO = { reason: "active-subscription", expiry: "2027-12-01T00:00:00.000Z", residentTier: true };

// The kept section's account rows: on the Book tab once a book is loaded,
// which fetches the list; on the start page, the reader asks for the list.
async function openAccountPanel(page) {
  const bookTab = page.locator('.tab-btn[data-view="book"]');
  if (await bookTab.count()) {
    await openView(page, "book");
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

test.describe("DIYA-GL page — signed in", () => {
  test("without Resident Pro the Book tab says saving needs it, links Submit's bundles page and lists the books with Open only", async ({
    page,
  }) => {
    await signInToSubmit(page);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    await loadExample(page);
    await page.route(`${apiBase}/books`, (route) =>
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
      `${submitOrigin}/bundles.html`,
    );
    await expect(account.getByRole("button", { name: "Save to my account" })).toHaveCount(0);
    await expect(account.locator(".account-row")).toHaveCount(1);
    await expect(account.locator('.account-row [data-action="open"]')).toHaveCount(1);
    await expect(account.locator('.account-row [data-action="delete"]')).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText("35-day");
    await expect(page.locator('[data-action="subscribe"]')).toHaveCount(0);
  });

  test("with Resident Pro the Book tab keeps the book in the account and offers Save to my account", async ({ page }) => {
    await signInToSubmit(page);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    await loadExample(page);
    await page.route(`${apiBase}/books`, (route) =>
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
    await expect(account.getByRole("button", { name: "Sign out" })).toHaveCount(0);
    await expect(account.locator(".account-row")).toContainText("kept until you delete it");
    await expect(page.locator("#view-root .start-kept")).toContainText("Example, not saved");
  });

  test("a save Submit refuses shows the refusal's own words in the Book tab", async ({ page }) => {
    await signInToSubmit(page);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    await loadExample(page);
    await page.route(`${apiBase}/books`, (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ entitlement: RESIDENT_PRO, books: [] }) }),
    );
    const refusal = { code: "records-need-resident-pro", message: "Keeping a DIYA-GL book in your account needs Resident Pro." };
    await page.route(`${apiBase}/books/*`, (route) => {
      if (route.request().method() !== "PUT") return route.continue();
      return route.fulfill({ status: 403, contentType: "application/json", body: JSON.stringify(refusal) });
    });

    await saveToAccount(page);
    await expect(page.locator("#book-account .account-error")).toHaveText(refusal.message, { timeout: 10_000 });
    await expect(page.locator("#toast")).toContainText(refusal.message);
  });

  test("the list renders newest first, with version, date and period", async ({ page }) => {
    await signInToSubmit(page);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });

    await page.route(`${apiBase}/books`, (route) =>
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
    await signInToSubmit(page);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });

    await page.route(`${apiBase}/books`, (route) =>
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
    await signInToSubmit(page);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });

    const zipBase64 = await diyaGlZipBase64();
    await page.route(`${apiBase}/books`, (route) =>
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
    await page.route(`${apiBase}/books/book-1/versions/latest`, (route) =>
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
});

test.describe("DIYA-GL page — deleting a book the law still keeps", () => {
  const refusal = {
    message: "The law asks the business to keep these records for six years after the period ends.",
    error: { code: "early-delete", keepUntil: "2032-03-31" },
  };

  async function openEarlyDeleteBox(page, deletes) {
    await signInToSubmit(page);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    let listed = [unsubscribedBook(), Object.assign({}, unsubscribedBook(), { bookId: "book-2", title: "Kept Trading Ltd" })];
    await page.route(`${apiBase}/books`, (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ entitlement: RESIDENT_PRO, books: listed }) }),
    );
    await page.route(`${apiBase}/books/book-2**`, (route) => {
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
    await signInToSubmit(page);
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

    await openView(page, "business-details");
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
    await signInToSubmit(page);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    await loadExample(page);

    const putRequests = [];
    let version = 0;
    await page.route(`${apiBase}/books`, (route) => {
      if (route.request().method() === "GET") {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ entitlement: RESIDENT_PRO, books: [] }),
        });
      }
      return route.continue();
    });
    await page.route(`${apiBase}/books/*`, async (route) => {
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
    await signInToSubmit(page);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    await loadExample(page);

    const putRequests = [];
    await page.route(`${apiBase}/books`, (route) => {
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
    await page.route(`${apiBase}/books/*`, async (route) => {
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
    await page.route(`${apiBase}/books`, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ entitlement: RESIDENT_PRO, books: [book] }),
      }),
    );
    await page.route(`${apiBase}/books/*`, (route) => {
      if (route.request().method() !== "PUT") return route.continue();
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(putBody) });
    });
  }

  test("a save made with the account list shown shows the success toast and no error panel", async ({ page }) => {
    await signInToSubmit(page);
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
    await signInToSubmit(page);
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
    await signInToSubmit(page);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    await loadExample(page);
    await stubAccountWithOneBook(page, {});

    await saveToAccount(page);

    await expect(page.locator("#toast")).toContainText("Saved to your account.", { timeout: 10_000 });
    await expect(page.locator("#toast")).not.toContainText("could not be reached");
  });

  test("a list that fails to render after a 200 shows a plain list message, not an unreachable account", async ({ page }) => {
    await signInToSubmit(page);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    await loadExample(page);
    await page.route(`${apiBase}/books`, (route) =>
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
    await signInToSubmit(page);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    await loadExample(page);
    await page.route(`${apiBase}/books`, (route) => route.abort("failed"));

    await openAccountPanel(page);

    const message = page.locator(".account-error");
    await expect(message).toContainText("Your account could not be reached");
    const colours = await message.evaluate((element) => {
      const probe = element.ownerDocument.createElement("span");
      probe.style.color = "var(--correction)";
      element.append(probe);
      const pair = { shown: getComputedStyle(element).color, error: getComputedStyle(probe).color };
      probe.remove();
      return pair;
    });
    expect(colours.shown).toBe(colours.error);
  });

  test("a failed PUT still shows the reach message", async ({ page }) => {
    await signInToSubmit(page);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    await loadExample(page);
    await stubAccountWithOneBook(page, {});
    await page.unroute(`${apiBase}/books/*`);
    await page.route(`${apiBase}/books/*`, (route) => route.abort("failed"));

    await saveToAccount(page);

    await expect(page.locator("#toast")).toContainText("Your account could not be reached", { timeout: 10_000 });
  });

  test("a 412 shows the conflict card; saving as a new book carries a fresh id and no If-Match", async ({ page }) => {
    await signInToSubmit(page);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    await loadExample(page);
    await page.evaluate(() => {
      window.sessionStorage.setItem("diya-gl.cloud.link", JSON.stringify({ bookId: "book-1", latestETag: "stale-etag", latestVersion: 1 }));
    });

    const putBookIds = [];
    await page.route(`${apiBase}/books`, (route) => {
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
    await page.route(`${apiBase}/books/*`, async (route) => {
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
    await openView(page, "year");
    await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached();
  });

  test("a save from the conflict card that the network refuses says so, and Try again saves it once the account answers", async ({
    page,
  }) => {
    await signInToSubmit(page);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    await loadExample(page);
    // A changed example is the reader's own book, which this browser keeps.
    await page.evaluate(() => window.DiyaGlPage.setLines(window.DiyaGlPage.currentBook().lines.slice(0, -1)));
    await expect.poll(() => page.evaluate(() => window.DiyaGlAutosave.listBooks().then((books) => books.length))).toBe(1);
    await page.evaluate(() => {
      window.sessionStorage.setItem("diya-gl.cloud.link", JSON.stringify({ bookId: "book-1", latestETag: "stale-etag", latestVersion: 1 }));
    });

    await page.route(`${apiBase}/books`, (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ entitlement: RESIDENT_PRO, books: [] }) }),
    );
    let network = "refused";
    const newBookIds = [];
    await page.route(`${apiBase}/books/*`, (route) => {
      const bookId = route.request().url().split("/").pop();
      if (bookId === "book-1") {
        const refusal = { message: "the account's copy moved on", code: "etag-mismatch" };
        return route.fulfill({ status: 412, contentType: "application/json", body: JSON.stringify(refusal) });
      }
      newBookIds.push(bookId);
      if (network === "refused") return route.abort("failed");
      const metadata = { latestETag: "new-etag", latestVersion: 1 };
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ metadata }) });
    });

    await saveToAccount(page);
    const card = page.locator(".account-conflict");
    await card.getByRole("button", { name: "Save as a new book" }).click();

    const notSaved = "Your account could not be reached, so this book is not saved in it. This browser holds the book with your changes.";
    await expect(card.getByRole("alert")).toHaveText(notSaved, { timeout: 10_000 });
    const retry = card.getByRole("button", { name: "Try again" });
    await expect(retry).toBeFocused();
    const { violations } = await new AxeBuilder({ page }).include("#book-account").analyze();
    expect(violations.map((violation) => violation.id)).toEqual([]);

    // A second refusal puts the message in the page again, so a screen reader speaks it again.
    await card.getByRole("alert").evaluate((message) => message.setAttribute("data-first", ""));
    await retry.click();
    await expect(page.locator("[data-first]")).toHaveCount(0);
    await expect(card.getByRole("alert")).toHaveText(notSaved);

    network = "open";
    await retry.click();
    await expect(page.locator("#toast")).toContainText("Saved to your account as version 1.", { timeout: 10_000 });
    await expect(card).toHaveCount(0);
    expect(newBookIds).toHaveLength(3);
    expect(new Set(newBookIds).size, "each try saves the same new book").toBe(1);
    expect(await page.evaluate(() => window.DiyaGlPage.bookId)).toBe(newBookIds[0]);
  });

  test("the card asks for a download when no copy is kept in this browser", async ({ page }) => {
    await signInToSubmit(page);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
    await loadExample(page);
    await stubAccountWithOneBook(page, {});
    await page.unroute(`${apiBase}/books/*`);
    let answered = false;
    await page.route(`${apiBase}/books/*`, (route) => {
      if (answered) return route.abort("failed");
      answered = true;
      return route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ code: "write-conflict" }) });
    });
    await saveToAccount(page);
    const card = page.locator(".account-conflict");
    await card.getByRole("button", { name: "Try again" }).click();
    await expect(card.getByRole("alert")).toHaveText(
      "Your account could not be reached, so this book is not saved in it. The book is open on this page only: download it to keep it.",
      { timeout: 10_000 },
    );
  });

  test("a 401 renews Submit's session once and retries once, then asks for a sign-in on the second 401", async ({ page }) => {
    await signInToSubmit(page, { accessToken: submitToken({ use: "access" }), refreshToken: "refresh-1" });
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });

    const renewed = submitToken({ renewed: true });
    let tokenCalls = 0;
    await page.route(`${apiBase}/cognito/token`, async (route) => {
      tokenCalls += 1;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ idToken: renewed, accessToken: renewed }),
      });
    });
    const sent = [];
    await page.route(`${apiBase}/books`, (route) => {
      sent.push(route.request().headers().authorization);
      return route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ message: "expired" }) });
    });

    await openAccountPanel(page);
    const account = page.locator("#book-account");
    await expect(account).toContainText("Your session ended", { timeout: 10_000 });
    expect(tokenCalls).toBe(1);
    expect(sent).toHaveLength(2);
    expect(sent[1]).toBe(`Bearer ${renewed}`);

    await page.route(`${submitOrigin}/auth/login.html*`, (route) =>
      route.fulfill({ status: 200, contentType: "text/html", body: "<h1>Sign in</h1>" }),
    );
    await account.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.waitForURL(`${submitOrigin}/auth/login.html?next=${encodeURIComponent("/accounting/bst.html")}`);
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
