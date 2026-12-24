// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-account-copy.browser.test.js
//
// A DIYA-GL book that is in the person's account saves itself there: 60 seconds after the last
// change, when the page is hidden, and when the browser is online again. The File bar says where the
// book is. A save that fails keeps the browser's copy and says so, and two copies that both changed
// are the person's to choose between. The account here refuses, as Submit does, a save that does not
// name its latest version.

import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import path from "node:path";
import zlib from "node:zlib";
import JSZip from "jszip";
import { startEmbeddedServer } from "./serve.js";
import { signInToSubmit } from "./submit-session.js";
import { openView } from "./diya-gl-views.js";
import { writeBookJson } from "../../app/lib/diya-gl-interchange.js";
import { loadDiyaGlData } from "../../app/lib/diya-gl-loader.js";

const BOOK_ID = "5d0c7a34-1f6e-4c92-a7b8-2e9f4d6c1b03";
const CLIENT_ID = "9c1f2b70-55de-4a3f-8b61-0d7e4f2a9c55";
const NAME = "BrickWork Pro Trading";
const LINES = 162;
const PRO = { reason: "active-subscription", expiry: "2027-12-01T00:00:00.000Z", residentTier: true };
const ENDED = { reason: "no-subscription", expiry: null, residentTier: true };
const IN_ACCOUNT = /^Saved in your account at \d\d:\d\d$/;

let server;
test.beforeAll(async () => {
  server = await startEmbeddedServer();
});
test.afterAll(async () => {
  await server.close();
});

async function accountFor(context, { savesItself = true, entitlement = PRO } = {}) {
  const account = { books: new Map(), clients: { [CLIENT_ID]: new Map() }, puts: [], asked: [], entitlement, refusal: null };
  // A practice's client's books are apart from its own, by the clientId of the address.
  const booksFor = (url) => (url.searchParams.has("clientId") ? account.clients[url.searchParams.get("clientId")] : account.books);
  const json = (route, status, body) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  const api = `${server.baseUrl}/api/v1/books`;
  await context.route(`${server.baseUrl}/diya-gl-filings.json`, (route) =>
    json(route, 200, { formatVersion: 1, kinds: ["vat"], accountSavesItself: savesItself }),
  );
  await context.route(
    (url) => url.href.split("?")[0] === api,
    (route) => {
      const url = new URL(route.request().url());
      account.asked.push(`GET /books${url.search}`);
      return json(route, 200, { entitlement: account.entitlement, books: [...booksFor(url).values()].map((kept) => kept.metadata) });
    },
  );
  await context.route(`${api}/**`, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const bookId = url.pathname.split("/books/")[1].split("/")[0];
    const books = booksFor(url);
    const kept = books.get(bookId);
    account.asked.push(`${request.method()} /books/${bookId}${url.search}`);
    if (request.method() === "DELETE") return books.delete(bookId) && json(route, 200, {});
    if (request.method() === "GET") return kept ? json(route, 200, kept) : json(route, 404, { code: "not-found" });
    const { zipBase64, automatic, change, ...details } = request.postDataJSON();
    const named = request.headers()["if-match"] ?? null;
    account.puts.push({ bookId, automatic, change, named });
    if (account.refusal) return json(route, account.refusal.status, account.refusal);
    if (automatic && !named) return json(route, 400, { code: "invalid-request", message: "no If-Match" });
    if (named !== (kept ? `"${kept.metadata.latestETag}"` : null)) return json(route, 412, { code: "etag-mismatch" });
    const latestVersion = (kept ? kept.metadata.latestVersion : 0) + 1;
    const updatedAt = new Date().toISOString();
    const versions = [...(kept ? kept.metadata.versions : []), { version: latestVersion, createdAt: updatedAt, size: 1000 }];
    const metadata = { ...details, bookId, latestVersion, latestETag: `v${latestVersion}`, updatedAt, versions, retention: "resident" };
    books.set(bookId, { metadata, zipBase64 });
    return json(route, 200, { metadata });
  });
  return account;
}

const linesHeld = async (account, bookId = BOOK_ID) => {
  const zip = await JSZip.loadAsync(Buffer.from(account.books.get(bookId).zipBase64, "base64"));
  return (await zip.file("lines.jsonl").async("string")).trim().split("\n").length;
};
const version = (account, bookId = BOOK_ID) => account.books.get(bookId)?.metadata.latestVersion ?? 0;

function arrival(bookId) {
  const { book, lines } = loadDiyaGlData(path.join(process.cwd(), "examples/brickwork-pro/se-vat"));
  const payload = JSON.stringify({ bookId, product: "se", book: JSON.parse(writeBookJson(book, lines)) });
  return `#book=${zlib.deflateRawSync(Buffer.from(payload, "utf8")).toString("base64url")}`;
}

const status = (page) => page.locator("#save-status .save-line");
const action = (page, name) => page.locator("#save-status").getByRole("button", { name });
const keptLines = (page, id = BOOK_ID) =>
  page.evaluate(async (bookId) => (await window.DiyaGlAutosave.loadBook(bookId))?.lines.length ?? null, id);

async function newPage(context) {
  const page = await context.newPage();
  await page.addInitScript(() => localStorage.setItem("consent.analytics", "declined"));
  // The page's 60 second timers wait for aMinutePasses(). Every other one runs as it does.
  await page.addInitScript(() => {
    const { setTimeout, clearTimeout } = window;
    const held = new Map();
    let ids = 1e9;
    window.setTimeout = (work, ms, ...rest) => {
      if (ms !== 60_000) return setTimeout.call(window, work, ms, ...rest);
      held.set(++ids, work);
      return ids;
    };
    window.clearTimeout = (id) => (held.delete(id) ? undefined : clearTimeout.call(window, id));
    window.__minuteTimers = held;
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  return page;
}

async function arrive(page, bookId = BOOK_ID) {
  await page.goto("about:blank");
  await page.goto(`${server.accountingUrl}/se.html${arrival(bookId)}`, { waitUntil: "domcontentloaded" });
  await expect(page.locator("#app-title")).toContainText(NAME, { timeout: 30_000 });
}

async function openTheLink(page, bookId = BOOK_ID) {
  await page.goto("about:blank");
  await page.goto(`${server.accountingUrl}/se.html?open=${bookId}&product=se`, { waitUntil: "domcontentloaded" });
  await expect(page.locator("#app-title")).toContainText(NAME, { timeout: 30_000 });
}

async function saveFromFileMenu(page) {
  await page.getByRole("button", { name: "File", exact: true }).click();
  await page.locator('[data-file-action="account"]').click();
}

async function addLines(page, count) {
  const before = await page.evaluate(() => window.DiyaGlPage.currentBook().lines.length);
  await page.evaluate((many) => {
    const { lines } = window.DiyaGlPage.currentBook();
    const last = lines[lines.length - 1];
    const added = Array.from({ length: many }, (_, n) => ({ ...last, entryNumber: `X-${lines.length + n}` }));
    return window.DiyaGlPage.setLines([...lines, ...added]);
  }, count);
  await expect.poll(() => page.evaluate(() => window.DiyaGlPage.currentBook().lines.length)).toBe(before + count);
}

// The book in the account and in this browser, the same in both.
async function bookInAccount(context, options) {
  await signInToSubmit(context);
  const account = await accountFor(context, options);
  const page = await newPage(context);
  await arrive(page);
  await expect(status(page)).toHaveText("Only in this browser", { timeout: 30_000 });
  await action(page, "Save to my account").click();
  await expect(status(page)).toHaveText(IN_ACCOUNT, { timeout: 30_000 });
  account.puts.length = 0;
  return { account, page };
}

// Fires the timers that are due, and gives how many there were.
const aMinutePasses = (page) =>
  page.evaluate(() => {
    const due = [...window.__minuteTimers.values()];
    window.__minuteTimers.clear();
    due.forEach((work) => work());
    return due.length;
  });

const hide = (page) =>
  page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
  });

test("a book in the account saves itself 60 seconds after the last change, on top of the version it came from", async ({ context }) => {
  const { account, page } = await bookInAccount(context);
  await addLines(page, 1);
  await expect(status(page)).toHaveText("Saved in this browser. Your account takes it within a minute.");
  await addLines(page, 1);
  expect(account.puts).toEqual([]);
  expect(await aMinutePasses(page), "one timer, started again by the second change").toBe(1);
  await expect(status(page)).toHaveText(IN_ACCOUNT, { timeout: 30_000 });
  expect(account.puts).toEqual([{ bookId: BOOK_ID, automatic: true, change: undefined, named: '"v1"' }]);
  expect([version(account), await linesHeld(account)]).toEqual([2, LINES + 2]);
  expect(await page.evaluate((id) => window.DiyaGlAutosave.noteOf(id).account.version, BOOK_ID)).toBe(2);

  expect(await aMinutePasses(page)).toBe(0);
  expect(account.puts).toHaveLength(1);
  await openTheLink(page);
  await expect(status(page)).toHaveText(IN_ACCOUNT, { timeout: 30_000 });
});

test("a change saves when the page is hidden", async ({ context }) => {
  const { account, page } = await bookInAccount(context);
  await addLines(page, 3);
  await hide(page);
  await expect.poll(() => version(account), { timeout: 30_000 }).toBe(2);
  expect(account.puts).toEqual([{ bookId: BOOK_ID, automatic: true, change: undefined, named: '"v1"' }]);
  expect(await linesHeld(account)).toBe(LINES + 3);
  await aMinutePasses(page);
  expect(account.puts).toHaveLength(1);
});

test("offline, the browser keeps the change and the account takes it when it is online again", async ({ context }) => {
  const { account, page } = await bookInAccount(context);
  await context.setOffline(true);
  await addLines(page, 1);
  await expect(status(page)).toHaveText("Saved in this browser. Your account takes it when you are online again.");
  await aMinutePasses(page);
  await hide(page);
  expect(account.puts).toEqual([]);
  expect(await keptLines(page)).toBe(LINES + 1);
  await context.setOffline(false);
  await expect(status(page)).toHaveText(IN_ACCOUNT, { timeout: 30_000 });
  expect(await linesHeld(account)).toBe(LINES + 1);
});

test("a refused save keeps the browser's copy, says so, and Try again says why", async ({ context }) => {
  const { account, page } = await bookInAccount(context);
  account.refusal = { status: 413, code: "too-large", message: "too large" };
  await addLines(page, 1);
  await aMinutePasses(page);
  await expect(status(page)).toHaveText("Not saved in your account. This browser has it.", { timeout: 30_000 });
  expect([await keptLines(page), version(account)]).toEqual([LINES + 1, 1]);
  await action(page, "Try again").click();
  await expect(page.locator("#toast")).toContainText("This book is larger than the 2 MB an account holds.");
  await expect(action(page, "Try again")).toBeFocused();
  account.refusal = null;
  await action(page, "Try again").click();
  await expect(status(page)).toHaveText(IN_ACCOUNT, { timeout: 30_000 });
  expect([version(account), account.puts.at(-1).automatic]).toEqual([2, undefined]);
});

// Another browser of the same person has saved a change first, and then this one's comes due.
async function bothChanged(context) {
  const { account, page } = await bookInAccount(context);
  const theirs = account.books.get(BOOK_ID);
  const zip = await JSZip.loadAsync(Buffer.from(theirs.zipBase64, "base64"));
  const lines = (await zip.file("lines.jsonl").async("string")).trim().split("\n");
  zip.file("lines.jsonl", `${lines.slice(0, -5).join("\n")}\n`);
  const metadata = { ...theirs.metadata, latestVersion: 2, latestETag: "v2", updatedAt: "2026-12-21T09:12:00.000Z" };
  metadata.versions = [...metadata.versions, { version: 2, createdAt: metadata.updatedAt, size: 1000 }];
  account.books.set(BOOK_ID, { metadata, zipBase64: await zip.generateAsync({ type: "base64" }) });

  await addLines(page, 7);
  await aMinutePasses(page);
  await expect(status(page)).toHaveText("Two copies differ", { timeout: 30_000 });
  expect([version(account), await linesHeld(account)]).toEqual([2, LINES - 5]);
  expect(await keptLines(page)).toBe(LINES + 7);
  return { account, page };
}

const question = (page) => page.getByRole("dialog", { name: `Two copies of ${NAME} differ` });

test("two copies that both changed: nothing is written over, and the browser's copy goes on when chosen", async ({ context }) => {
  const { account, page } = await bothChanged(context);
  account.puts.length = 0;
  await addLines(page, 1);
  await aMinutePasses(page);
  await hide(page);
  expect(account.puts).toEqual([]);

  await action(page, "Choose a copy").click();
  await expect(question(page).getByRole("heading", { level: 2 })).toBeFocused();
  await expect(question(page)).toContainText("Your account keeps the other as an earlier version, so you can go back to it.");
  const inBrowser = question(page).getByRole("region", { name: "In this browser" });
  await expect(inBrowser).toContainText(`${LINES + 8} lines`);
  const inAccount = question(page).getByRole("region", { name: "In your account" });
  await expect(inAccount).toContainText(/Saved on Monday,? 21 December 2026 at \d\d:\d\d/);
  await expect(inAccount).toContainText(`${LINES - 5} lines`);
  await page.keyboard.press("Escape");
  await expect(question(page)).toHaveCount(0);
  await expect(action(page, "Choose a copy")).toBeFocused();
  expect(account.puts).toEqual([]);

  await action(page, "Choose a copy").click();
  await inBrowser.getByRole("button", { name: "Use this copy" }).click();
  await expect(status(page)).toHaveText(IN_ACCOUNT, { timeout: 30_000 });
  expect([version(account), await linesHeld(account)]).toEqual([3, LINES + 8]);
});

test("the account's copy goes on when chosen, and the browser's is an earlier version there", async ({ context }) => {
  const { account, page } = await bothChanged(context);
  account.puts.length = 0;
  await action(page, "Choose a copy").click();
  await question(page).getByRole("region", { name: "In your account" }).getByRole("button", { name: "Use this copy" }).click();
  await expect(status(page)).toHaveText(IN_ACCOUNT, { timeout: 30_000 });
  await expect(page.locator("#toast")).toContainText("This browser has your account's copy.");
  expect(account.puts.map(({ named, change }) => [named, change])).toEqual([
    ['"v2"', undefined],
    ['"v3"', { tool: "undo_book_change", restoredVersion: 2 }],
  ]);
  expect([version(account), await linesHeld(account)]).toEqual([4, LINES - 5]);
  await expect.poll(() => keptLines(page)).toBe(LINES - 5);
  await addLines(page, 1);
  await aMinutePasses(page);
  await expect.poll(() => version(account), { timeout: 30_000 }).toBe(5);
});

test("two tabs on one book: the second to save finds that the copies differ, and overwrites nothing", async ({ context }) => {
  const { account, page } = await bookInAccount(context);
  const second = await newPage(context);
  await openTheLink(second);
  await expect(status(second)).toHaveText(IN_ACCOUNT, { timeout: 30_000 });
  await addLines(page, 1);
  await aMinutePasses(page);
  await expect.poll(() => version(account), { timeout: 30_000 }).toBe(2);
  await addLines(second, 4);
  await aMinutePasses(second);
  await expect(status(second)).toHaveText("Two copies differ", { timeout: 30_000 });
  expect([version(account), await linesHeld(account)]).toEqual([2, LINES + 1]);
  await expect(status(page)).toHaveText(IN_ACCOUNT);
});

test("where Submit takes no automatic save, the File bar offers the save", async ({ context }) => {
  const { account, page } = await bookInAccount(context, { savesItself: false });
  await addLines(page, 1);
  await expect(status(page)).toHaveText("Your last change is only in this browser");
  await aMinutePasses(page);
  await hide(page);
  expect(account.puts).toEqual([]);
  await saveFromFileMenu(page);
  await expect(status(page)).toHaveText(IN_ACCOUNT, { timeout: 30_000 });
  expect(await linesHeld(account)).toBe(LINES + 1);
});

test("when Resident Pro has ended the bar gives the day the account's copy goes, and nothing saves", async ({ context }) => {
  const { account, page } = await bookInAccount(context);
  account.entitlement = ENDED;
  account.books.get(BOOK_ID).metadata.expiresAt = "2027-01-27T12:00:00.000Z";
  await openTheLink(page);
  await expect(status(page)).toHaveText("Only in this browser. Your account deletes its copy on 27 January 2027.", { timeout: 30_000 });
  await addLines(page, 1);
  await aMinutePasses(page);
  expect(account.puts).toEqual([]);
  await saveFromFileMenu(page);
  await expect(page.locator("#start-kept-heading")).toBeFocused();
  await expect(page.locator("#book-account")).toContainText("Saving a DIYA-GL book to your account needs Resident Pro");
  await action(page, "Renew Resident Pro").click();
  await expect(page).toHaveURL(`${server.baseUrl}/bundles.html`);
});

test("a save onto the account's book of the same name and period makes the two one, and loses no other copy", async ({ context }) => {
  const { account, page } = await bookInAccount(context);
  // This browser holds the account's book with a change of its own, and the same book under another id.
  await addLines(page, 2);
  await page.evaluate((id) => window.DiyaGlAutosave.noteDownload(id, { book: {}, lines: [] }, "json"), BOOK_ID);
  await expect.poll(() => keptLines(page)).toBe(LINES + 2);
  const other = await newPage(context);
  await other.goto(`${server.accountingUrl}/se.html`, { waitUntil: "domcontentloaded" });
  const { book, lines } = loadDiyaGlData(path.join(process.cwd(), "examples/brickwork-pro/se-vat"));
  const file = { name: "same-book.json", mimeType: "application/json", buffer: Buffer.from(writeBookJson(book, lines), "utf8") };
  await other.locator("#file-picker").setInputFiles(file);
  await expect(other.locator("#app-title")).toContainText(NAME, { timeout: 30_000 });
  const ownId = await other.evaluate(() => window.DiyaGlPage.bookId);
  await expect(status(other)).toHaveText("Only in this browser", { timeout: 30_000 });
  await action(other, "Save to my account").click();
  await expect(status(other)).toHaveText(IN_ACCOUNT, { timeout: 30_000 });

  expect([...account.books.keys()]).toEqual([BOOK_ID]);
  expect(new URL(other.url()).searchParams.get("open")).toBe(BOOK_ID);
  const held = await other.evaluate(async () => {
    const store = window.DiyaGlAutosave;
    const books = await store.listBooks();
    const records = await Promise.all(books.map((book) => store.loadBook(book.bookId)));
    return books.map((book, n) => ({
      bookId: book.bookId,
      lines: records[n].lines.length,
      version: book.account?.version ?? null,
      download: book.download?.format ?? null,
    }));
  });
  expect(held).toHaveLength(2);
  expect(held.find((one) => one.bookId === BOOK_ID)).toMatchObject({ lines: LINES, version: 2, download: null });
  // The copy that stood under the account's id has a new one, with the note it had.
  expect(held.find((one) => one.bookId !== BOOK_ID)).toMatchObject({ lines: LINES + 2, version: 1, download: "json" });
  expect(held.map((one) => one.bookId)).not.toContain(ownId);
});

for (const colorScheme of ["light", "dark"]) {
  test(`every status of the File bar passes axe and fits at 1280, 390 and 320 wide, ${colorScheme}`, async ({ context }) => {
    test.setTimeout(240_000);
    const { account, page } = await bookInAccount(context);
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await openView(page, "book");
    const look = async (name) => {
      for (const width of [1280, 390, 320]) {
        await page.setViewportSize({ width, height: 700 });
        // A toast that fades out has a colour of its own at each moment.
        await expect(page.locator("#toast")).toHaveCSS("opacity", "0", { timeout: 15_000 });
        const { violations } = await new AxeBuilder({ page })
          .include(".app-topbar")
          .include("#book-kept")
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
          .analyze();
        expect(violations.map((one) => `${name} ${width} ${one.id}: ${one.nodes[0].html}`)).toEqual([]);
        const fits = await page.evaluate(() => {
          const bar = document.querySelector(".app-topbar").getBoundingClientRect();
          const parts = [...document.querySelectorAll(".app-topbar > *")]
            .filter((part) => part.offsetParent)
            .map((part) => part.getBoundingClientRect());
          return {
            inside: parts.every((part) => part.top >= bar.top - 1 && part.bottom <= bar.bottom + 1 && part.right <= bar.right + 1),
            apart: parts.every((a, n) =>
              parts
                .slice(n + 1)
                .every((b) => a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1),
            ),
            named: document.querySelector(".title-business").getBoundingClientRect().width >= 120,
            sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          };
        });
        expect(fits, `${name} at ${width}`).toEqual({ inside: true, apart: true, named: true, sideways: 0 });
        await page.screenshot({ path: path.join(process.cwd(), "target/s", `a-${name}-${colorScheme}-${width}.png`) });
      }
      await page.setViewportSize({ width: 1280, height: 900 });
    };
    await look("account");
    await addLines(page, 1);
    await expect(status(page)).toContainText("within a minute");
    await look("waiting");
    account.refusal = { status: 500, message: "down" };
    await aMinutePasses(page);
    await expect(status(page)).toContainText("Not saved in your account", { timeout: 30_000 });
    await look("failed");
    account.refusal = null;
    const { metadata } = account.books.get(BOOK_ID);
    Object.assign(metadata, { latestVersion: 5, latestETag: "v5" });
    await action(page, "Try again").click();
    await expect(status(page)).toHaveText("Two copies differ", { timeout: 30_000 });
    await look("differ");
    account.entitlement = ENDED;
    metadata.expiresAt = "2027-01-27T12:00:00.000Z";
    await page.goto("about:blank");
    await page.goto(`${server.accountingUrl}/se.html?open=${BOOK_ID}&product=se`, { waitUntil: "domcontentloaded" });
    await page.getByRole("dialog").getByRole("button", { name: "Open this browser's copy" }).click({ timeout: 30_000 });
    await expect(status(page)).toContainText("27 January 2027", { timeout: 30_000 });
    await openView(page, "book");
    await look("ended");
  });
}

// ============================== a practice's client's book ==============================

// The client's account has the book, and nothing of it is in this browser or in the practice's own.
async function clientsBook(context) {
  const { account, page } = await bookInAccount(context);
  account.clients[CLIENT_ID].set(BOOK_ID, account.books.get(BOOK_ID));
  account.books.clear();
  account.puts.length = 0;
  await page.evaluate((id) => window.DiyaGlAutosave.deleteBook(id), BOOK_ID);
  await page.goto("about:blank");
  account.asked.length = 0;
  await page.goto(`${server.accountingUrl}/se.html?open=${BOOK_ID}&clientId=${CLIENT_ID}`, { waitUntil: "domcontentloaded" });
  await expect(page.locator("#app-title")).toContainText(NAME, { timeout: 30_000 });
  await expect(status(page)).toHaveText(IN_ACCOUNT, { timeout: 30_000 });
  return { account, page };
}

const clientsVersion = (account) => account.clients[CLIENT_ID].get(BOOK_ID).metadata.latestVersion;
const namesTheClient = (account) => {
  expect(account.asked.length).toBeGreaterThan(0);
  expect(account.asked.filter((one) => !one.includes(`clientId=${CLIENT_ID}`))).toEqual([]);
};

test("a client's book opens from the client's account, and the address goes on naming the client", async ({ context }) => {
  const { account, page } = await clientsBook(context);
  namesTheClient(account);
  await openView(page, "vat");
  expect(new URL(page.url()).searchParams.get("clientId")).toBe(CLIENT_ID);
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(status(page)).toHaveText(IN_ACCOUNT, { timeout: 30_000 });
  namesTheClient(account);
});

test("a change to a client's book saves in the client's account, by itself and from the File menu", async ({ context }) => {
  const { account, page } = await clientsBook(context);
  await addLines(page, 1);
  await aMinutePasses(page);
  await expect.poll(() => clientsVersion(account), { timeout: 30_000 }).toBe(2);
  await expect(status(page)).toHaveText(IN_ACCOUNT, { timeout: 30_000 });
  await addLines(page, 1);
  await saveFromFileMenu(page);
  await expect.poll(() => clientsVersion(account), { timeout: 30_000 }).toBe(3);
  expect(account.books.size).toBe(0);
  namesTheClient(account);
});

test("a client's book opened again from this browser, with no client in the address, still saves to the client", async ({ context }) => {
  const { account, page } = await clientsBook(context);
  account.asked.length = 0;
  await openTheLink(page);
  await expect(status(page)).toHaveText(IN_ACCOUNT, { timeout: 30_000 });
  expect(new URL(page.url()).searchParams.get("clientId")).toBe(CLIENT_ID);
  await addLines(page, 1);
  await aMinutePasses(page);
  await expect.poll(() => clientsVersion(account), { timeout: 30_000 }).toBe(2);
  expect(account.books.size).toBe(0);
  namesTheClient(account);
});

test("two copies of a client's book that differ are settled in the client's account", async ({ context }) => {
  const { account, page } = await clientsBook(context);
  const kept = account.clients[CLIENT_ID].get(BOOK_ID);
  account.clients[CLIENT_ID].set(BOOK_ID, { ...kept, metadata: { ...kept.metadata, latestVersion: 2, latestETag: "v2" } });
  await addLines(page, 1);
  await aMinutePasses(page);
  await action(page, /Choose/).click();
  await page.locator('#two-copies [data-copy="browser"]').click();
  await expect.poll(() => clientsVersion(account), { timeout: 30_000 }).toBe(3);
  expect(account.books.size).toBe(0);
  namesTheClient(account);
});

test("a client's book is deleted from the client's account, and a book of one's own names no client", async ({ context }) => {
  const { account, page } = await clientsBook(context);
  await openView(page, "book");
  await page.locator('[data-action="delete"]').first().click();
  await page.locator('[data-action="confirm-delete"]').click();
  await expect.poll(() => account.clients[CLIENT_ID].size, { timeout: 30_000 }).toBe(0);
  await expect.poll(() => account.asked.at(-1), { timeout: 30_000 }).toBe(`GET /books?clientId=${CLIENT_ID}`);
  namesTheClient(account);

  account.asked.length = 0;
  const own = "7e2b9d10-3c4f-4f5a-9b6c-1a2b3c4d5e6f";
  await arrive(page, own);
  await saveFromFileMenu(page);
  await expect.poll(() => account.books.size, { timeout: 30_000 }).toBe(1);
  expect(account.asked.filter((one) => one.includes("clientId"))).toEqual([]);
  expect(new URL(page.url()).searchParams.has("clientId")).toBe(false);
});
