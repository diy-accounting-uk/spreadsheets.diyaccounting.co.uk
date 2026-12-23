// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-pwa.browser.test.js
//
// The books pages install as a PWA (diya-gl/manifest.webmanifest,
// diya-gl/sw.js) and keep working with the network cut off. Proves both: the
// manifest is a real, linked, valid manifest, and a books page -- reloaded
// after going offline -- still renders one of its example books, which
// only works if the shell, the engine, the schemas and that example's own
// data all came from the service worker's cache. Under DIY Accounting Submit's
// /accounting/ the same worker covers that folder alone: a book opened once
// opens offline, Submit's own pages come from the network only, and Submit's
// scripts show a new version on the next load.

import { test, expect } from "@playwright/test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { startEmbeddedServer, startStaticServer } from "./serve.js";
import { signInToSubmit } from "./submit-session.js";
import { writeBookJson } from "../../app/lib/diya-gl-interchange.js";
import { loadDiyaGlData } from "../../app/lib/diya-gl-loader.js";

const publicDir = path.join(process.cwd(), "web/diya-gl.co.uk/public");

const PAGES = ["bst.html", "se.html", "taxi.html", "ltd.html"];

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

test.describe("DIYA-GL PWA manifest", () => {
  for (const page of PAGES) {
    test(`${page} links a manifest that resolves and parses`, async ({ page: browserPage }) => {
      await browserPage.goto(`${baseUrl}/${page}`, { waitUntil: "domcontentloaded" });
      const href = await browserPage.locator('link[rel="manifest"]').getAttribute("href");
      expect(href).toBe("manifest.webmanifest");

      const response = await browserPage.request.get(`${baseUrl}/manifest.webmanifest`);
      expect(response.status()).toBe(200);
      const manifest = await response.json();
      expect(manifest.name).toBeTruthy();
      expect(manifest.start_url).toBe("/");
      expect(manifest.scope).toBe("/");
      expect(manifest.display).toBe("standalone");
      expect(Array.isArray(manifest.icons) && manifest.icons.length).toBeGreaterThan(0);
    });
  }
});

test.describe("DIYA-GL PWA offline", () => {
  test("the BST page reloads offline and an example book still renders", async ({ page, context }) => {
    const pageErrors = [];
    page.on("pageerror", (error) => pageErrors.push(String(error)));

    await page.goto(`${baseUrl}/bst.html`, { waitUntil: "load" });

    // Resolves only once the worker has installed (its precache populated)
    // and activated -- the same signal a real install-then-use visitor gets.
    await page.evaluate(() => navigator.serviceWorker.ready);

    const cacheNames = await page.evaluate(() => caches.keys());
    expect(cacheNames.some((name) => name.startsWith("diya-gl-"))).toBe(true);

    await context.setOffline(true);
    try {
      await page.reload({ waitUntil: "domcontentloaded" });

      // The shell itself, served from cache with no network at all.
      await expect(page.locator("#app")).toBeAttached();
      await expect(page.getByRole("button", { name: /bst-scenario-basic/ })).toBeAttached();

      // Loading an example needs the engine bundle, both schemas and the
      // tax year data on top of the shell -- all cache-served offline.
      await page.getByRole("button", { name: /bst-scenario-basic/ }).click();
      await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });
    } finally {
      await context.setOffline(false);
    }

    expect(pageErrors, "no uncaught error while offline").toEqual([]);
  });
});

test.describe("DIYA-GL PWA under Submit's /accounting/", () => {
  const BOOK_ID = "5d0c7a34-1f6e-4c92-a7b8-2e9f4d6c1b03";
  let submitDir;
  let server;

  // Submit's files in a folder of the test's own, so that a test can change one.
  test.beforeEach(async () => {
    submitDir = fs.mkdtempSync(path.join(os.tmpdir(), "submit-site-"));
    fs.cpSync(path.join(process.cwd(), "web/browser-tests/submit-site"), submitDir, { recursive: true });
    server = await startEmbeddedServer(submitDir);
  });

  test.afterEach(async () => {
    await server.close();
    fs.rmSync(submitDir, { recursive: true, force: true });
  });

  // Opens a book from a link, signed in, and resolves once the worker controls the page.
  async function openBook(page) {
    const { book, lines } = loadDiyaGlData(path.join(process.cwd(), "examples/brickwork-pro/se-vat"));
    const payload = JSON.stringify({ bookId: BOOK_ID, product: "se", book: JSON.parse(writeBookJson(book, lines)) });
    const fragment = `#book=${zlib.deflateRawSync(Buffer.from(payload, "utf8")).toString("base64url")}`;
    await signInToSubmit(page);
    await page.goto(`${server.accountingUrl}/se.html${fragment}`, { waitUntil: "load" });
    await expect(page.locator("#app-title")).toContainText("BrickWork Pro Trading", { timeout: 30_000 });
    await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller?.scriptURL)).toBe(`${server.accountingUrl}/sw.js`);
  }

  test("a book opened once opens again offline, with Submit's header, at its own address", async ({ page, context }) => {
    await openBook(page);
    expect(await page.evaluate(() => navigator.serviceWorker.ready.then((registration) => registration.scope))).toBe(
      `${server.accountingUrl}/`,
    );
    expect(new URL(page.url()).search).toBe(`?open=${BOOK_ID}&view=year&month=2025-04`);
    // Submit's sheet is what makes its header narrower than the page.
    const headerWidth = () => page.evaluate(() => document.querySelector(".submit-header").getBoundingClientRect().width);
    const headerWidthOnline = await headerWidth();
    expect(headerWidthOnline).toBeLessThan(page.viewportSize().width);
    await context.setOffline(true);
    try {
      await page.reload({ waitUntil: "domcontentloaded" });
      await expect(page.locator("#app-title")).toContainText("BrickWork Pro Trading", { timeout: 30_000 });
      await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });
      await expect(page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Receipts" })).toBeVisible();
      expect(await headerWidth()).toBe(headerWidthOnline);
    } finally {
      await context.setOffline(false);
    }
  });

  test("a book held only in Submit's own store opens offline at its address", async ({ page, context }) => {
    const { book, lines } = loadDiyaGlData(path.join(process.cwd(), "examples/brickwork-pro/ltd-vat"));
    await signInToSubmit(page);
    await page.goto(`${server.accountingUrl}/ltd.html`, { waitUntil: "load" });
    await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller?.scriptURL)).toBe(`${server.accountingUrl}/sw.js`);

    // Submit keeps the book from a page of its own, so no DIYA-GL page has loaded its store yet.
    await page.route(`${server.baseUrl}/receipts.html`, (route) =>
      route.fulfill({ contentType: "text/html", body: "<!doctype html><title>Receipts</title>" }),
    );
    await page.goto(`${server.baseUrl}/receipts.html`);
    await page.evaluate(
      async ([bookId, document]) => {
        const store = await import("/lib/book-store.js");
        await store.saveBook({ bookId, product: "ltd", book: document, source: "handoff" });
      },
      [BOOK_ID, JSON.parse(writeBookJson(book, lines))],
    );
    await context.setOffline(true);
    try {
      await page.goto(`${server.accountingUrl}/ltd.html?open=${BOOK_ID}`, { waitUntil: "domcontentloaded" });
      await expect(page.locator("#app-title")).toContainText("BrickWork Pro Ltd", { timeout: 30_000 });
      expect(await page.evaluate(() => window.DiyaGlPage.bookId)).toBe(BOOK_ID);
      expect(await page.evaluate(() => window.DiyaGlAutosave.listBooks())).toEqual([]);
    } finally {
      await context.setOffline(false);
    }
  });

  test("Submit's own page at /accounting/, and its pages and files elsewhere, never come from the worker", async ({ page, context }) => {
    await openBook(page);
    const submitAddresses = ["/accounting/", "/accounting/?from=receipts", "/accounting/index.html", "/account-books.json"];
    for (const address of submitAddresses) {
      const response = await page.goto(server.baseUrl + address);
      expect(response.fromServiceWorker(), address).toBe(false);
    }
    expect(await page.evaluate(() => navigator.serviceWorker.controller), "a page outside /accounting/ has no worker").toBe(null);

    await page.goto(`${server.accountingUrl}/se.html?open=${BOOK_ID}`, { waitUntil: "load" });
    expect(await page.evaluate(() => fetch("/account-books.json").then((response) => response.status))).toBe(200);
    const kept = await page.evaluate(async () => {
      const paths = [];
      for (const name of await caches.keys()) {
        for (const request of await (await caches.open(name)).keys()) paths.push(new URL(request.url).pathname);
      }
      return paths;
    });
    expect(kept).toContain("/accounting/se.html");
    expect(kept.filter((address) => !address.startsWith("/accounting/")).sort()).toEqual([
      "/lib/book-store.js",
      "/lib/diya-gl-link.js",
      "/lib/diya-gl-site.js",
      "/submit.css",
      "/submit.js",
      "/widgets/auth-status.js",
      "/widgets/page-chrome.js",
      "/widgets/signed-out-panel.js",
    ]);
    expect(kept.filter((address) => /^\/accounting\/(index\.html)?$/.test(address))).toEqual([]);

    await context.setOffline(true);
    try {
      expect(await page.evaluate(() => fetch("/account-books.json").then(String, () => "no answer"))).toBe("no answer");
      for (const address of submitAddresses) {
        await expect(page.goto(server.baseUrl + address), address).rejects.toThrow(/ERR_INTERNET_DISCONNECTED/);
      }
    } finally {
      await context.setOffline(false);
    }
  });

  test("a new version of a Submit file shows on the next load, and is the one kept for offline", async ({ page, context }) => {
    await openBook(page);
    const chrome = path.join(submitDir, "widgets/page-chrome.js");
    fs.appendFileSync(chrome, '\ndocument.documentElement.dataset.submitDeploy = "second";\n');
    const deploy = () => page.locator("html").getAttribute("data-submit-deploy");
    expect(await deploy()).toBe(null);
    const served = page.waitForResponse(`${server.baseUrl}/widgets/page-chrome.js`);
    await page.reload({ waitUntil: "load" });
    expect((await served).fromServiceWorker()).toBe(true);
    await expect.poll(deploy).toBe("second");
    await context.setOffline(true);
    try {
      await page.reload({ waitUntil: "domcontentloaded" });
      await expect.poll(deploy).toBe("second");
    } finally {
      await context.setOffline(false);
    }
  });
});
