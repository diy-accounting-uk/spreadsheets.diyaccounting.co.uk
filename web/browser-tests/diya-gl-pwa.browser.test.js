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
// scripts show a new version on the next load. The first visit after a release runs the
// released files, and a book in the address opens there.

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
      await expect(page.locator('[data-example="bst-scenario-basic"]')).toBeAttached();

      // Loading an example needs the engine bundle, both schemas and the
      // tax year data on top of the shell -- all cache-served offline.
      await page.locator('[data-example="bst-scenario-basic"]').click();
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
    await expect
      .poll(() => page.evaluate(() => navigator.serviceWorker.controller?.scriptURL))
      .toBe(`${server.accountingUrl}/sw.js?released-files`);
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
    await expect
      .poll(() => page.evaluate(() => navigator.serviceWorker.controller?.scriptURL))
      .toBe(`${server.accountingUrl}/sw.js?released-files`);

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

// The first visit after a release runs the released files. Each test puts a release in a folder of
// its own, visits it, and puts the next one in its place. The release before is this build with an
// engine that refuses today's format, and with the service worker that browsers in use hold
// (saved-scripts-worker.js) or this build's own. Every file but a page may stay in the browser's
// own cache for ten minutes, because the site states no age and a browser may keep a file.
const SECURITY_HEADERS = path.join(process.cwd(), "infra/main/resources/diya-gl-security-headers.json");
const SAVED_SCRIPTS_WORKER = path.join(process.cwd(), "web/browser-tests/saved-scripts-worker.js");
const FIRST_SCRIPT = "released-files.js";
const headersFor = (file) => (file.endsWith(".html") ? { "cache-control": "no-cache" } : { "cache-control": "max-age=600" });

test.describe("DIYA-GL PWA after a release", () => {
  let siteDir;
  let server;

  test.beforeEach(() => {
    siteDir = fs.mkdtempSync(path.join(os.tmpdir(), "diya-gl-site-"));
  });

  test.afterEach(async () => {
    await server.close();
    fs.rmSync(siteDir, { recursive: true, force: true });
  });

  function edit(file, change) {
    const target = path.join(siteDir, file);
    const before = fs.readFileSync(target, "utf8");
    const after = change(before);
    expect(after, `${file} changes`).not.toBe(before);
    fs.writeFileSync(target, after);
  }

  function release() {
    fs.cpSync(publicDir, siteDir, { recursive: true });
  }

  // A release with files of its own: a mark that its scripts leave, an engine that knows no
  // diya-gl/5, and a stamp.
  function releaseBefore() {
    release();
    edit("shell.js", (text) => `${text}\nwindow.ranTheReleaseBefore = true;\n`);
    edit("engine/diya-gl-engine.js", (text) => text.replaceAll("diya-gl/5", "diya-gl/0"));
    edit("build-stamp.js", (text) => text.replace(/(DIYA_GL_BUILD_STAMP = )"[^"]+"/, '$1"000000000000"'));
  }

  // The browser finds no next worker, so the one that it holds stays.
  function releaseWithoutNextWorker() {
    release();
    fs.rmSync(path.join(siteDir, "sw.js"));
  }

  // The release that browsers in use were last on: no page of it has the first script.
  function releaseInUse() {
    releaseBefore();
    fs.copyFileSync(SAVED_SCRIPTS_WORKER, path.join(siteDir, "sw.js"));
    edit("pwa.js", (text) => text.replace(/register\("sw\.js[^)]*\)/, 'register("sw.js")'));
    fs.rmSync(path.join(siteDir, FIRST_SCRIPT));
    for (const page of ["index.html", ...PAGES]) edit(page, (text) => text.replace(`<script src="${FIRST_SCRIPT}"></script>`, ""));
    edit("build-stamp.js", (text) => text.replace(`  "${FIRST_SCRIPT}",\n`, ""));
  }

  const startSite = async () => {
    server = await startStaticServer(siteDir, SECURITY_HEADERS, headersFor);
    return server.baseUrl;
  };

  function bookFragment() {
    const { book, lines } = loadDiyaGlData(path.join(process.cwd(), "examples/brickwork-pro/se-vat"));
    expect(book.documentInfo["diya-gl:formatVersion"]).toBe("diya-gl/5");
    const payload = JSON.stringify({ product: "se", book: JSON.parse(writeBookJson(book, lines)) });
    return `#book=${zlib.deflateRawSync(Buffer.from(payload, "utf8")).toString("base64url")}`;
  }

  const stampOf = () => /DIYA_GL_BUILD_STAMP = "([^"]+)"/.exec(fs.readFileSync(path.join(siteDir, "build-stamp.js"), "utf8"))[1];
  const cacheNames = (page) => page.evaluate(() => caches.keys());

  // Visits a page, and resolves once the worker controls it and holds its files.
  async function visit(page, address) {
    await page.goto(address, { waitUntil: "load" });
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
    await expect.poll(() => cacheNames(page)).toEqual([`diya-gl-${stampOf()}`]);
  }

  // The addresses of the page's loads from now on, the fragment among them.
  function loadsOf(page) {
    const addresses = [];
    page.on("framenavigated", (frame) => {
      if (frame === page.mainFrame()) addresses.push(frame.url());
    });
    const requests = [];
    page.on("request", (request) => {
      if (request.isNavigationRequest() && request.frame() === page.mainFrame()) requests.push(request.url());
    });
    return { addresses, requests };
  }

  // The times that the page itself asks the site for its release.
  function asksOf(page) {
    const asked = [];
    page.on("request", (request) => {
      if (request.url().includes("build-stamp.js?")) asked.push(request.url());
    });
    return asked;
  }

  async function expectBookOpen(page) {
    await expect(page.locator("#app-title")).toContainText("BrickWork Pro Trading", { timeout: 30_000 });
    await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });
    expect(await page.evaluate(() => window.ranTheReleaseBefore), "no script of the release before ran").toBe(undefined);
  }

  test.describe("a browser that holds the scripts of the release before", () => {
    const SITES = {
      "diya-gl.co.uk": startSite,
      "/accounting/": async () => {
        server = await startEmbeddedServer(undefined, siteDir, headersFor);
        return server.accountingUrl;
      },
    };

    for (const [name, start] of Object.entries(SITES)) {
      test(`opens a book from a link at the first press, at ${name}`, async ({ page }) => {
        releaseInUse();
        const site = await start();
        await signInToSubmit(page);
        await visit(page, `${site}/se.html`);
        release();

        const { addresses, requests } = loadsOf(page);
        const link = `${site}/se.html${bookFragment()}`;
        await page.goto("about:blank");
        await page.goto(link, { waitUntil: "commit" });
        await expectBookOpen(page);
        expect(requests).toHaveLength(2);
        expect(addresses.filter((address) => address === link).length, "the second load has the book in its address").toBeGreaterThan(1);
      });
    }

    test("loads again once for a release, though the worker writes its old cache again", async ({ page }) => {
      releaseInUse();
      const site = await startSite();
      await visit(page, `${site}/se.html`);
      releaseWithoutNextWorker();

      const { requests } = loadsOf(page);
      await page.goto(`${site}/se.html`, { waitUntil: "load" });
      await expect.poll(() => page.evaluate(() => Boolean(window.DiyaGlPage))).toBe(true);
      expect(requests).toHaveLength(2);
      expect(await cacheNames(page), "the worker wrote its old cache again").toEqual(["diya-gl-000000000000"]);
      await page.reload({ waitUntil: "load" });
      expect(requests).toHaveLength(3);
      expect(await page.evaluate(() => window.ranTheReleaseBefore)).toBe(undefined);
    });

    test("opens from the saved copy with no network, and loads once", async ({ page, context }) => {
      releaseInUse();
      const site = await startSite();
      await visit(page, `${site}/se.html`);
      releaseWithoutNextWorker();
      await page.goto(`${site}/se.html`, { waitUntil: "load" });
      await expect.poll(() => page.evaluate(() => Boolean(window.DiyaGlPage))).toBe(true);
      const kept = await cacheNames(page);

      // A new tab has no mark of the release.
      const tab = await context.newPage();
      const { requests } = loadsOf(tab);
      await context.setOffline(true);
      try {
        await tab.goto(`${site}/se.html${bookFragment()}`, { waitUntil: "domcontentloaded" });
        await expectBookOpen(tab);
        expect(requests).toHaveLength(1);
        expect(await cacheNames(tab)).toEqual(kept);
      } finally {
        await context.setOffline(false);
      }
    });
  });

  test("a page that no worker answers for asks for no release and loads once", async ({ page }) => {
    release();
    const site = await startSite();
    const { requests } = loadsOf(page);
    const asked = asksOf(page);
    await page.goto(`${site}/se.html${bookFragment()}`, { waitUntil: "load" });
    await expectBookOpen(page);
    expect(requests).toHaveLength(1);
    expect(asked).toEqual([]);
  });

  test("this build's worker gives out the next release at the first load, and the page asks nothing", async ({ page }) => {
    releaseBefore();
    const site = await startSite();
    await visit(page, `${site}/se.html`);
    release();

    const { requests } = loadsOf(page);
    const asked = asksOf(page);
    await page.goto("about:blank");
    await page.goto(`${site}/se.html${bookFragment()}`, { waitUntil: "commit" });
    await expectBookOpen(page);
    expect(requests).toHaveLength(1);
    expect(asked).toEqual([]);
  });

  test("this build's worker opens the page from its copy with no network", async ({ page, context }) => {
    release();
    const site = await startSite();
    await visit(page, `${site}/se.html`);
    const tab = await context.newPage();
    const { requests } = loadsOf(tab);
    await context.setOffline(true);
    try {
      await tab.goto(`${site}/se.html${bookFragment()}`, { waitUntil: "domcontentloaded" });
      await expectBookOpen(tab);
      expect(requests).toHaveLength(1);
    } finally {
      await context.setOffline(false);
    }
  });
});
