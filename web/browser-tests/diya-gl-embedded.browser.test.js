// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-embedded.browser.test.js
//
// The DIYA-GL pages under DIY Accounting Submit's /accounting/, served with Submit's security
// headers beside small copies of Submit's own files (submit-site/): one header, footer and
// sign-in, Submit's; an arriving book kept before the sign-in; the addresses the pages answer;
// and the account through Submit's session on the same origin.

import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import JSZip from "jszip";
import { startEmbeddedServer } from "./serve.js";
import { signInToSubmit, submitToken } from "./submit-session.js";
import { contrastUnderPointer } from "./button-contrast.js";
import { writeBookJson } from "../../app/lib/diya-gl-interchange.js";
import { loadDiyaGlData } from "../../app/lib/diya-gl-loader.js";
import { openView } from "./diya-gl-views.js";

const BOOK_ID = "5d0c7a34-1f6e-4c92-a7b8-2e9f4d6c1b03";
const SIGN_IN_KEYS = ["cognitoIdToken", "cognitoAccessToken", "userInfo"];

let server;

test.beforeAll(async () => {
  server = await startEmbeddedServer();
});

test.afterAll(async () => {
  await server.close();
});

// Every message the Content-Security-Policy or a script failure puts on the console.
let problems;
test.beforeEach(async ({ page }) => {
  problems = [];
  page.on("pageerror", (error) => problems.push(String(error)));
  page.on("console", (message) => {
    if (/Content Security Policy/i.test(message.text())) problems.push(message.text());
  });
  // Google's script asks for an advertising image that the policy refuses, and only where Google answers.
  await page.route("https://www.googletagmanager.com/**", (route) => route.abort());
  await page.addInitScript(() => localStorage.setItem("consent.analytics", "declined"));
  await page.setViewportSize({ width: 1440, height: 900 });
});

test.afterEach(() => {
  expect(problems).toEqual([]);
});

function brickworkDocument() {
  const { book, lines } = loadDiyaGlData(path.join(process.cwd(), "examples/brickwork-pro/se-vat"));
  return JSON.parse(writeBookJson(book, lines));
}

function bookFragment(payload) {
  return `#book=${zlib.deflateRawSync(Buffer.from(JSON.stringify(payload), "utf8")).toString("base64url")}`;
}

const arrival = () => bookFragment({ bookId: BOOK_ID, product: "se", book: brickworkDocument() });
const title = (page) => page.locator("#app-title");
const address = (page) => {
  const url = new URL(page.url());
  return url.pathname + url.search + url.hash;
};

function signInLink(page) {
  return page.locator("#signedOutPanel").getByRole("link", { name: "Sign in" });
}

// Crossing to a phone's width redraws the view, and an open month fades in: its colours are
// measured once it has.
function settled(page) {
  return page.evaluate(async () => {
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    await Promise.all(document.getAnimations().map((animation) => animation.finished));
  });
}

// What Submit's sign-in page does: it leaves the tokens and returns to ?next=.
async function signInThroughThePanel(page) {
  const next = new URL(await signInLink(page).getAttribute("href"), server.baseUrl).searchParams.get("next");
  await signInToSubmit(page);
  await page.goto(server.baseUrl + next, { waitUntil: "domcontentloaded" });
}

test.describe("a book that arrives in a link", () => {
  test("signed out: it is kept and named in the address before the sign-in panel, and opens after the sign-in", async ({ page }) => {
    await page.goto(`${server.accountingUrl}/se.html?download=package${arrival()}`, { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: "Sign in to open your DIYA-GL books" })).toBeVisible({ timeout: 30_000 });
    await expect(page.locator("#app")).toBeHidden();
    expect(address(page)).toBe(`/accounting/se.html?download=package&open=${BOOK_ID}`);
    await expect(signInLink(page)).toHaveAttribute(
      "href",
      `/auth/login.html?next=${encodeURIComponent(`/accounting/se.html?download=package&open=${BOOK_ID}`)}`,
    );
    const gap = await page.locator("#signedOutPanel").evaluate((panel) => {
      return panel.querySelector(".btn").getBoundingClientRect().top - panel.querySelector("p").getBoundingClientRect().bottom;
    });
    expect(gap, "the space Submit's own pages keep between the panel's text and its button").toBe(12);
    const kept = await page.evaluate((id) => window.DiyaGlAutosave.loadBook(id).then((record) => record.lines.length), BOOK_ID);
    expect(kept).toBe(162);

    const downloading = page.waitForEvent("download", { timeout: 60_000 });
    await signInThroughThePanel(page);
    await expect(title(page)).toContainText("BrickWork Pro Trading", { timeout: 30_000 });
    expect((await downloading).suggestedFilename()).toMatch(/\.zip$/);
    await expect.poll(() => address(page)).toBe(`/accounting/se.html?open=${BOOK_ID}&view=year&month=2025-04`);
  });

  test("signed in: it opens, stays the address's book through a reload, and keeps a change", async ({ page }) => {
    await signInToSubmit(page);
    await page.goto(`${server.accountingUrl}/se.html${arrival()}`, { waitUntil: "domcontentloaded" });
    await expect(title(page)).toContainText("BrickWork Pro Trading", { timeout: 30_000 });
    expect(address(page)).toBe(`/accounting/se.html?open=${BOOK_ID}&view=year&month=2025-04`);
    await openView(page, "business-details");
    const name = page.locator('[data-book-field="organizationIdentifier"]');
    await name.fill("Marlow Brickwork");
    await name.press("Enter");
    await expect
      .poll(() => page.evaluate(() => window.DiyaGlAutosave.listBooks().then((books) => books.map((b) => [b.bookId, b.name]))))
      .toEqual([[BOOK_ID, "Marlow Brickwork"]]);
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(title(page)).toContainText("Marlow Brickwork", { timeout: 30_000 });
    await expect(page.locator('.tab-btn[data-view="business-details"]')).toHaveAttribute("aria-current", "page");
  });

  test("signed out on the quick entry's address: the totals open from the kept book after the sign-in", async ({ page }) => {
    const period = "summary=vat&from=2025-04-01&to=2025-06-30";
    await page.goto(`${server.accountingUrl}/se.html?${period}${arrival()}`, { waitUntil: "domcontentloaded" });
    await expect(signInLink(page)).toBeVisible({ timeout: 30_000 });
    expect(address(page)).toBe(`/accounting/se.html?${period}&open=${BOOK_ID}`);
    await signInThroughThePanel(page);
    await expect(page.locator("#summary-figures")).toBeVisible({ timeout: 30_000 });
    await expect(page.locator("#view-root")).toContainText("BrickWork Pro Trading");
  });

  test("a damaged link says so once the person is signed in", async ({ page }) => {
    await signInToSubmit(page);
    await page.goto(`${server.accountingUrl}/se.html#book=not_a_book`, { waitUntil: "domcontentloaded" });
    await expect(page.locator("#empty-state-message")).toContainText("The book link is damaged", { timeout: 30_000 });
  });
});

test.describe("the addresses under /accounting/", () => {
  test("?open= finds a book in Submit's own store, opens it on the view asked, and leaves both stores as they were", async ({ page }) => {
    await signInToSubmit(page);
    await page.goto(`${server.accountingUrl}/se.html`, { waitUntil: "domcontentloaded" });
    await page.evaluate(
      async ([bookId, book]) => {
        const store = await import("/lib/book-store.js");
        await store.saveBook({ bookId, product: "se", book, source: "handoff" });
      },
      [BOOK_ID, brickworkDocument()],
    );
    await page.goto(`${server.accountingUrl}/se.html?open=${BOOK_ID}&view=profit-loss`, { waitUntil: "domcontentloaded" });
    await expect(title(page)).toHaveText("BrickWork Pro Trading, P&L", { timeout: 30_000 });
    expect(await page.evaluate(() => window.DiyaGlPage.bookId)).toBe(BOOK_ID);
    expect(await page.evaluate(() => window.DiyaGlAutosave.listBooks())).toEqual([]);
    const held = await page.evaluate(() => import("/lib/book-store.js").then((store) => store.listBooks()));
    expect(held.map((record) => record.bookId)).toEqual([BOOK_ID]);
  });

  test("?open=&download=book opens the account's copy when no store holds it, and downloads it", async ({ page }) => {
    const book = new JSZip();
    for (const name of ["book.toml", "lines.jsonl"]) {
      book.file(name, fs.readFileSync(path.join(process.cwd(), "examples/brickwork-pro/se-vat", name), "utf8"));
    }
    const zipBase64 = await book.generateAsync({ type: "base64" });
    const idToken = submitToken();
    await signInToSubmit(page, { idToken });
    const asked = [];
    await page.route(`${server.baseUrl}/api/v1/books/**`, (route) => {
      asked.push([route.request().url(), route.request().headers().authorization]);
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          metadata: { bookId: BOOK_ID, title: "BrickWork Pro Trading", latestETag: "e1", latestVersion: 1 },
          zipBase64,
        }),
      });
    });
    const downloading = page.waitForEvent("download", { timeout: 60_000 });
    await page.goto(`${server.accountingUrl}/se.html?open=${BOOK_ID}&download=book`, { waitUntil: "domcontentloaded" });
    await expect(title(page)).toContainText("BrickWork Pro Trading", { timeout: 30_000 });
    const saved = await JSZip.loadAsync(fs.readFileSync(await (await downloading).path()));
    expect(Object.keys(saved.files)).toEqual(expect.arrayContaining(["book.toml", "lines.jsonl", "report.json"]));
    expect(asked).toEqual([[`${server.baseUrl}/api/v1/books/${BOOK_ID}/versions/latest`, `Bearer ${idToken}`]]);
    await expect.poll(() => address(page)).toBe(`/accounting/se.html?open=${BOOK_ID}&view=year&month=2025-04`);
  });

  test("?open= for a book held nowhere says so and links all the person's books", async ({ page }) => {
    await signInToSubmit(page);
    await page.goto(`${server.accountingUrl}/se.html?open=${BOOK_ID}`, { waitUntil: "domcontentloaded" });
    const notice = page.locator(".open-missing");
    await expect(notice.getByRole("heading")).toHaveText("This DIYA-GL book is not saved in this browser or in your account", {
      timeout: 30_000,
    });
    await expect(notice.getByRole("link", { name: "See all your DIYA-GL books" })).toHaveAttribute("href", `${server.baseUrl}/accounting/`);
  });

  test("?new=1&yearEnd= opens the new book form for that year, and the book is made from it", async ({ page }) => {
    await signInToSubmit(page);
    await page.goto(`${server.accountingUrl}/se.html?new=1&yearEnd=2027-04-05`, { waitUntil: "domcontentloaded" });
    await expect(page.locator("#new-book-year-end")).toHaveValue("2027-04-05", { timeout: 30_000 });
    await expect(page.locator("#new-book-name")).toBeFocused();
    await page.locator("#new-book-name").fill("Hartley Kitchens");
    await page.getByRole("button", { name: "Create book" }).click();
    await expect(title(page)).toContainText("Hartley Kitchens", { timeout: 30_000 });
    const bookId = await page.evaluate(() => window.DiyaGlPage.bookId);
    expect(address(page)).toBe(`/accounting/se.html?open=${bookId}&view=year&month=2026-04`);
  });

  test("the pages keep several books, and Submit's own page lists them through autosave.js alone", async ({ page }) => {
    await signInToSubmit(page);
    for (const [bookId, name] of [
      [BOOK_ID, "Marlow Brickwork"],
      ["b81e6f20-73ad-4d15-9c4e-60f2a8d5e7c9", "Hartley Brickwork"],
    ]) {
      const document = brickworkDocument();
      document.book.entityInformation.organizationIdentifier = name;
      await page.goto(`${server.baseUrl}/submit.css`);
      await page.goto(`${server.accountingUrl}/se.html${bookFragment({ bookId, product: "se", book: document })}`);
      await expect(title(page)).toContainText(name, { timeout: 30_000 });
    }
    await page.route(`${server.baseUrl}/books.html`, (route) =>
      route.fulfill({
        contentType: "text/html",
        body: '<!doctype html><title>Books</title><script src="/accounting/autosave.js"></script>',
      }),
    );
    await page.goto(`${server.baseUrl}/books.html`);
    const listed = await page.evaluate(() => window.DiyaGlAutosave.listBooks());
    expect(listed).toEqual([
      {
        bookId: "b81e6f20-73ad-4d15-9c4e-60f2a8d5e7c9",
        name: "Hartley Brickwork",
        product: "se",
        yearEnd: "2026-03-31",
        savedAt: expect.any(String),
        account: null,
        download: null,
      },
      {
        bookId: BOOK_ID,
        name: "Marlow Brickwork",
        product: "se",
        yearEnd: "2026-03-31",
        savedAt: expect.any(String),
        account: null,
        download: null,
      },
    ]);
  });
});

test.describe("the page is one of Submit's", () => {
  test("a book opened while Submit's scripts still load stays open, unread from its address again", async ({ page }) => {
    await signInToSubmit(page);
    let release;
    const held = new Promise((resolve) => (release = resolve));
    await page.route("**/widgets/page-chrome.js", (route) => held.then(() => route.continue()));
    await page.goto(`${server.accountingUrl}/se.html`, { waitUntil: "domcontentloaded" });
    await page.locator("#file-picker").setInputFiles({
      name: "brickwork.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(brickworkDocument()), "utf8"),
    });
    await expect(title(page)).toContainText("BrickWork Pro Trading", { timeout: 30_000 });
    const bookId = await page.evaluate(() => window.DiyaGlPage.bookId);
    // The page would read a copy it finds under the address's id: this one is another book's.
    await page.evaluate(async (id) => {
      const record = await window.DiyaGlAutosave.loadBook(id);
      record.book.entityInformation.organizationIdentifier = "Another Copy";
      await window.DiyaGlAutosave.saveBook(record);
    }, bookId);
    release();
    await expect(page.locator(".login-status")).toHaveText("Robin", { timeout: 30_000 });
    await settled(page);
    await expect(title(page)).toContainText("BrickWork Pro Trading");
    await expect(page.locator(".open-missing")).toHaveCount(0);
  });

  test("a refused file's message and a half-filled form stay when Submit's scripts finish loading", async ({ page }) => {
    await signInToSubmit(page);
    for (const act of [
      async () => {
        await page.locator("#file-picker").setInputFiles({
          name: "old.xls",
          mimeType: "application/vnd.ms-excel",
          buffer: Buffer.from("d0cf11e0a1b11ae10000000000000000", "hex"),
        });
        return () => expect(page.locator("#empty-state-message")).toContainText("older .xls format");
      },
      async () => {
        await page.getByRole("button", { name: "Start a new book" }).click();
        await page.locator("#new-book-name").fill("Hartley Kitchens");
        return () => expect(page.locator("#new-book-name")).toHaveValue("Hartley Kitchens");
      },
    ]) {
      let release;
      const held = new Promise((resolve) => (release = resolve));
      await page.route("**/widgets/page-chrome.js", (route) => held.then(() => route.continue()));
      await page.goto(`${server.accountingUrl}/se.html`, { waitUntil: "domcontentloaded" });
      const stays = await act();
      await stays();
      release();
      await expect(page.locator(".login-status")).toHaveText("Robin", { timeout: 30_000 });
      await settled(page);
      await stays();
      await page.unroute("**/widgets/page-chrome.js");
    }
  });

  test("it has Submit's header, nav, name and footer, and none of its own mark, footer or donation line", async ({ page }) => {
    await signInToSubmit(page);
    await page.goto(`${server.accountingUrl}/se.html${arrival()}`, { waitUntil: "load" });
    await expect(title(page)).toContainText("BrickWork Pro Trading", { timeout: 30_000 });
    await expect(page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Receipts" })).toBeVisible();
    await expect(page.locator(".login-status")).toHaveText("Robin");
    await expect(page.getByRole("navigation", { name: "Site information" })).toBeVisible();
    await expect(page.locator(".app-mark, .app-topbar .theme-toggle, .app-footer")).toHaveCount(0);
    await expect(page.getByRole("banner")).toHaveCount(1);
    await expect(page.locator("footer")).toHaveCount(1);
    await expect(page.locator("#signedOutPanel")).toHaveCount(0);

    await openView(page, "book");
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "DIYA-GL book (.zip)", exact: true }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/\.zip$/);
    await expect(page.locator("#toast")).toContainText("Saved ");
    await expect(page.locator("#donation-line")).toHaveCount(0);
  });

  test("a person already on Submit is offered its forms, not a way to Submit", async ({ page }) => {
    await signInToSubmit(page);
    await page.goto(`${server.accountingUrl}/se.html${arrival()}`, { waitUntil: "domcontentloaded" });
    await expect(title(page)).toContainText("BrickWork Pro Trading", { timeout: 30_000 });
    await openView(page, "book");
    await expect(page.locator("#book-submit-heading")).toHaveText("File from this book");
    await expect(page.locator(".book-downloads-lede")).toHaveCount(0);
    await page.getByRole("button", { name: "File with DIY Accounting Submit: VAT return" }).click();
    const dialog = page.getByRole("dialog", { name: "File your VAT return" });
    await expect(dialog).toContainText(
      "They go to the form inside it, with your entries when they fit, and nothing is sent to a server until you send the return.",
    );
    await expect(dialog).toContainText("To file, you need a bundle that files VAT returns");
    await expect(dialog.getByRole("button")).toHaveText(["Cancel", "Open the form in a new tab"], { timeout: 30_000 });
  });

  test("the filing view shows one VAT return in Submit's column, and files it in this tab", async ({ page }) => {
    await signInToSubmit(page);
    await page.route(`${server.baseUrl}/hmrc/**`, (route) => route.fulfill({ contentType: "text/html", body: "<title>VAT form</title>" }));
    await page.goto(`${server.accountingUrl}/se.html?view=file-vat&to=2025-06-30${arrival()}`, { waitUntil: "domcontentloaded" });
    const filing = page.locator(".filing-view");
    await expect(filing.locator(".filing-view-amount")).toHaveText("£1,821.00 to pay to HMRC", { timeout: 30_000 });
    expect(address(page)).toBe(`/accounting/se.html?open=${BOOK_ID}&view=file-vat&to=2025-06-30`);
    await expect(filing).toContainText("To file, you need a bundle that files VAT returns");
    await expect(page.locator(".sheet-tabs")).toBeHidden();
    for (const width of [1440, 1280, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      const spill = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(spill, `at ${width}`).toBeLessThanOrEqual(0);
      const apart = await filing.locator(".filing-view-box-row").evaluateAll(
        (rows) =>
          rows.filter((row) => {
            const [chip, label] = [row.querySelector(".box-chip"), row.querySelector(".filing-view-box-label")];
            return label.getBoundingClientRect().left < chip.getBoundingClientRect().right;
          }).length,
      );
      expect(apart, `box numbers above their words at ${width}`).toBe(0);
      await page.screenshot({ path: path.join(process.cwd(), "target", "filing-view", `embedded-${width}.png`), fullPage: true });
    }
    await filing.getByRole("button", { name: "File with DIY Accounting Submit" }).filter({ visible: true }).first().click();
    await page.waitForURL(`${server.baseUrl}/hmrc/vat/submitVat.html**`);
  });

  test("a signed-out person's link to the filing view waits for the sign-in and then shows it", async ({ page }) => {
    await page.goto(`${server.accountingUrl}/se.html?view=file-vat&to=2025-06-30${arrival()}`, { waitUntil: "domcontentloaded" });
    await expect(signInLink(page)).toBeVisible({ timeout: 30_000 });
    const next = new URL(await signInLink(page).getAttribute("href"), server.baseUrl).searchParams.get("next");
    expect(next).toContain("view=file-vat");
    await signInToSubmit(page);
    await page.goto(server.baseUrl + next, { waitUntil: "domcontentloaded" });
    await expect(page.locator(".filing-view-amount")).toHaveText("£1,821.00 to pay to HMRC", { timeout: 30_000 });
  });

  for (const colorScheme of ["light", "dark"]) {
    test(`a main button's words stay readable under the pointer, ${colorScheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      await signInToSubmit(page);
      await page.goto(`${server.accountingUrl}/se.html?open=9b1f3c52-6d0e-4a7b-8c39-1e5a2f7d4b60`, { waitUntil: "domcontentloaded" });
      expect(await contrastUnderPointer(page.locator("#open-missing-file"))).toBeGreaterThanOrEqual(4.5);
    });
  }

  test("every file the page asks for is Submit's own or under /accounting/", async ({ page }) => {
    const missing = [];
    const elsewhere = [];
    page.on("response", (response) => {
      const url = new URL(response.url());
      if (url.origin === server.baseUrl) {
        if (response.status() >= 400) missing.push(url.pathname);
        if (!url.pathname.startsWith("/accounting/")) elsewhere.push(url.pathname);
      }
    });
    await signInToSubmit(page);
    await page.goto(`${server.accountingUrl}/ltd.html?example=ltd-brickwork-pro-vat&view=book`, { waitUntil: "load" });
    await expect(title(page)).toContainText("BrickWork Pro Ltd", { timeout: 30_000 });
    await expect(page.locator("#book-account")).toContainText("Saving a DIYA-GL book to your account needs Resident Pro");
    await page.waitForLoadState("networkidle");
    expect(missing).toEqual([]);
    expect([...new Set(elsewhere)].sort()).toEqual([
      "/api/v1/books",
      "/submit.css",
      "/submit.js",
      "/widgets/auth-status.js",
      "/widgets/page-chrome.js",
      "/widgets/signed-out-panel.js",
    ]);
  });

  test("Submit's style sheet does not reach the app, nor the app's Submit's header", async ({ page }) => {
    await signInToSubmit(page);
    await page.goto(`${server.accountingUrl}/se.html?example=se-brickwork-pro-vat&view=book`, { waitUntil: "load" });
    await expect(page.locator("#view-root .book-downloads")).toBeVisible({ timeout: 30_000 });
    const styles = await page.evaluate(() => {
      const of = (selector, pseudo) => getComputedStyle(document.querySelector(selector), pseudo);
      return {
        appButtonCase: of("#view-root .book-downloads .btn").textTransform,
        topbarBackdrop: of(".app-topbar", "::after").content,
        headerBackdrop: of(".submit-header", "::after").content,
        headerWidth: document.querySelector(".submit-header").getBoundingClientRect().width,
        appWidth: document.querySelector("#app").getBoundingClientRect().width,
      };
    });
    expect(styles).toEqual({
      appButtonCase: "none",
      topbarBackdrop: "none",
      headerBackdrop: '""',
      headerWidth: 768,
      appWidth: 768,
    });
  });

  test("a hidden part of the app does not show", async ({ page }) => {
    await signInToSubmit(page);
    await page.goto(`${server.accountingUrl}/ltd.html?example=ltd-scenario-full&view=summary`, { waitUntil: "load" });
    await expect(page.locator(".headline-tooltip")).toHaveCount(2, { timeout: 30_000 });
    const shown = await page.locator("#app [hidden]").evaluateAll((parts) => parts.filter((part) => part.offsetParent !== null).length);
    expect(shown).toBe(0);
  });

  const edges = (page) =>
    page.evaluate(() =>
      Object.fromEntries(
        [".submit-header .main-nav", ".app-topbar", ".sheet-tabs", ".app-body"].map((selector) => {
          const box = document.querySelector(selector).getBoundingClientRect();
          return [selector, [box.left, box.right]];
        }),
      ),
    );
  const sidewaysScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

  test("the app's bars and view stand between the edges of Submit's menu bar at 1920, 1280, 390 and 320", async ({ page }) => {
    await signInToSubmit(page);
    await page.goto(`${server.accountingUrl}/ltd.html?example=ltd-scenario-full`, { waitUntil: "domcontentloaded" });
    await expect(title(page)).toContainText("Precision Code Ltd", { timeout: 30_000 });
    for (const [width, column] of [
      [1920, [576, 1344]],
      [1280, [256, 1024]],
      [390, [16, 374]],
      [320, [16, 304]],
    ]) {
      await page.setViewportSize({ width, height: 900 });
      await settled(page);
      for (const [part, sides] of Object.entries(await edges(page))) expect(sides, `${part} at ${width}`).toEqual(column);
      expect(await sidewaysScroll(page), `the page at ${width}`).toBeLessThanOrEqual(0);
    }
  });

  test("Expand gives the app the page's width, the browser keeps the choice, and the same button takes it back", async ({ page }) => {
    await signInToSubmit(page);
    await page.setViewportSize({ width: 1920, height: 900 });
    await page.goto(`${server.accountingUrl}/se.html?example=se-brickwork-pro-vat`, { waitUntil: "domcontentloaded" });
    await expect(title(page)).toContainText("BrickWork Pro Trading", { timeout: 30_000 });
    const bar = async () => {
      const at = await edges(page);
      expect(at[".sheet-tabs"]).toEqual(at[".app-topbar"]);
      expect(at[".submit-header .main-nav"]).toEqual([576, 1344]);
      return at[".app-topbar"];
    };
    expect(await bar()).toEqual([576, 1344]);

    await page.getByRole("button", { name: "Expand to the page's full width" }).press("Enter");
    const reduce = page.getByRole("button", { name: "Reduce to the page's column" });
    await expect(reduce).toBeFocused();
    await expect(reduce).toHaveText("Reduce");
    expect(await bar()).toEqual([0, 1920]);

    await page.goto(`${server.accountingUrl}/ltd.html?example=ltd-brickwork-pro-vat`, { waitUntil: "domcontentloaded" });
    await expect(title(page)).toContainText("BrickWork Pro Ltd", { timeout: 30_000 });
    expect(await bar()).toEqual([0, 1920]);
    await reduce.click();
    expect(await bar()).toEqual([576, 1344]);
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(title(page)).toContainText("BrickWork Pro Ltd", { timeout: 30_000 });
    expect(await bar()).toEqual([576, 1344]);
  });

  test("a menu that opens stays inside the window, in the column and expanded", async ({ page }) => {
    await signInToSubmit(page);
    await page.goto(`${server.accountingUrl}/ltd.html?example=ltd-brickwork-pro-vat`, { waitUntil: "domcontentloaded" });
    await expect(title(page)).toContainText("BrickWork Pro Ltd", { timeout: 30_000 });
    for (const [width, height] of [
      [1280, 620],
      [700, 620],
      [660, 900],
      [390, 844],
      [320, 640],
    ]) {
      await page.setViewportSize({ width, height });
      for (const button of await page.locator("#app .menu-btn, #app .tab-group-btn").all()) {
        await button.click();
        const box = await page.locator("#app .menu-panel:visible").boundingBox();
        const name = `${await button.textContent()} at ${width}`;
        expect(box.x, name).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width, name).toBeLessThanOrEqual(width);
        expect(box.y + box.height, name).toBeLessThanOrEqual(height);
        expect(await sidewaysScroll(page), name).toBeLessThanOrEqual(0);
        await page.keyboard.press("Escape");
      }
    }
  });

  test("a sign-out in Submit's header closes the page to the signed-out panel", async ({ page }) => {
    await page.goto(`${server.accountingUrl}/se.html${arrival()}`, { waitUntil: "domcontentloaded" });
    await expect(signInLink(page)).toBeVisible({ timeout: 30_000 });
    const token = submitToken();
    await page.evaluate(
      ([keys, value]) => {
        localStorage.setItem(keys[0], value);
        localStorage.setItem(keys[1], value);
        localStorage.setItem(keys[2], JSON.stringify({ given_name: "Robin" }));
      },
      [SIGN_IN_KEYS, token],
    );
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(title(page)).toContainText("BrickWork Pro Trading", { timeout: 30_000 });
    await page.getByRole("link", { name: "Sign out" }).click();
    await expect(signInLink(page)).toBeVisible({ timeout: 30_000 });
    await expect(page.locator("#app")).toBeHidden();
  });

  for (const colorScheme of ["light", "dark"]) {
    test(`the signed-out page, the start page and an open book pass axe at 1440, 390 and 320 wide in the ${colorScheme} scheme`, async ({
      page,
    }) => {
      test.setTimeout(240_000);
      await page.emulateMedia({ colorScheme });
      const look = async (name) => {
        for (const width of [1440, 390, 320]) {
          await page.setViewportSize({ width, height: 900 });
          await settled(page);
          // A toast that fades out has a colour of its own at each moment.
          await expect(page.locator("#toast")).toHaveCSS("opacity", "0", { timeout: 15_000 });
          const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
          expect(results.violations.map((v) => `${name} ${width}: ${v.id} ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
          const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
          expect(overflow, `${name} ${width}: the page does not scroll sideways`).toBeLessThanOrEqual(0);
          await page.screenshot({
            path: path.join(process.cwd(), "reports/screenshots", `diya-gl-embedded-${name}-${colorScheme}-${width}.png`),
          });
        }
        await page.setViewportSize({ width: 1440, height: 900 });
      };
      await page.goto(`${server.accountingUrl}/se.html${arrival()}`, { waitUntil: "domcontentloaded" });
      await expect(signInLink(page)).toBeVisible({ timeout: 30_000 });
      await look("signed-out");
      await signInThroughThePanel(page);
      await expect(title(page)).toContainText("BrickWork Pro Trading", { timeout: 30_000 });
      await look("year");
      await openView(page, "book");
      await expect(page.locator("#book-account")).toContainText("Resident Pro");
      await look("book");
      await page.goto(`${server.accountingUrl}/se.html`, { waitUntil: "domcontentloaded" });
      await expect(page.locator(".saved-books")).toBeVisible({ timeout: 30_000 });
      await look("start");
    });
  }
});
