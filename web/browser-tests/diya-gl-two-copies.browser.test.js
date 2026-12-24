// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-two-copies.browser.test.js
//
// One DIYA-GL book in two places: the person's account and this browser. When this browser's copy
// has changes that the account does not hold, a link to the book asks which copy to open, each
// time, and opens nothing until the person picks. With no such change the account's copy opens.
// Also: the list of the account's books names each product, and a filing in a link is still
// offered after a sign-in. The pages run under Submit's /accounting/ with the account API stubbed.

import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import path from "node:path";
import zlib from "node:zlib";
import { startEmbeddedServer } from "./serve.js";
import { signInToSubmit } from "./submit-session.js";
import { openView } from "./diya-gl-views.js";
import { writeBookJson } from "../../app/lib/diya-gl-interchange.js";
import { loadDiyaGlData } from "../../app/lib/diya-gl-loader.js";

const BOOK_ID = "5d0c7a34-1f6e-4c92-a7b8-2e9f4d6c1b03";
const NAME = "BrickWork Pro Trading";
const LINES = 162;
const RESIDENT_PRO = { reason: "active-subscription", expiry: "2027-12-01T00:00:00.000Z", residentTier: true };

let server;

test.beforeAll(async () => {
  server = await startEmbeddedServer();
});

test.afterAll(async () => {
  await server.close();
});

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("consent.analytics", "declined"));
  await page.setViewportSize({ width: 1440, height: 900 });
});

async function stubAccount(context, account) {
  const json = (route, status, body) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  const api = `${server.baseUrl}/api/v1/books`;
  await context.route(api, (route) =>
    json(route, 200, { entitlement: RESIDENT_PRO, books: [...account.values()].map((kept) => kept.metadata) }),
  );
  await context.route(`${api}/**`, async (route) => {
    const request = route.request();
    const bookId = new URL(request.url()).pathname.split("/books/")[1].split("/")[0];
    const kept = account.get(bookId);
    if (request.method() === "GET") return kept ? json(route, 200, kept) : json(route, 404, { code: "not-found" });
    const { zipBase64, ...details } = request.postDataJSON();
    const latestVersion = (kept ? kept.metadata.latestVersion : 0) + 1;
    const updatedAt = "2026-12-21T12:00:00.000Z";
    const metadata = { ...details, bookId, latestVersion, latestETag: `v${latestVersion}`, updatedAt, retention: "resident" };
    account.set(bookId, { metadata, zipBase64 });
    return json(route, 200, { metadata });
  });
}

function arrival(product, example, bookId) {
  const { book, lines } = loadDiyaGlData(path.join(process.cwd(), "examples", example));
  const payload = JSON.stringify({ bookId, product, book: JSON.parse(writeBookJson(book, lines)) });
  return `#book=${zlib.deflateRawSync(Buffer.from(payload, "utf8")).toString("base64url")}`;
}

const title = (page) => page.locator("#app-title");
const question = (page) => page.getByRole("dialog", { name: `Choose which copy of ${NAME} to open` });
const openLines = (page) => page.evaluate(() => window.DiyaGlPage.currentBook()?.lines.length ?? null);
const keptLines = (page) => page.evaluate(async (id) => (await window.DiyaGlAutosave.loadBook(id))?.lines.length ?? null, BOOK_ID);

async function saveToAccount(page) {
  await openView(page, "book");
  await page.locator("#book-account").getByRole("button", { name: "Save to my account", exact: true }).click();
  await expect(page.locator("#toast")).toContainText("Saved to your account as version", { timeout: 30_000 });
}

// Adds copies of the last line (count above 0) or takes lines away, and waits for the browser's copy.
async function changeLines(page, count) {
  const expected = (await openLines(page)) + count;
  await page.evaluate((change) => {
    const { lines } = window.DiyaGlPage.currentBook();
    const last = lines[lines.length - 1];
    const added = Array.from({ length: Math.max(change, 0) }, (_, n) => ({ ...last, entryNumber: `X-${lines.length + n}` }));
    return window.DiyaGlPage.setLines(change < 0 ? lines.slice(0, change) : [...lines, ...added]);
  }, count);
  await expect.poll(() => keptLines(page)).toBe(expected);
}

async function openTheLink(page) {
  await page.goto("about:blank");
  await page.goto(`${server.accountingUrl}/se.html?open=${BOOK_ID}&product=se`, { waitUntil: "domcontentloaded" });
}

// The account holds the book as it arrived, and this browser holds it with `count` lines more.
async function holdTwoCopies(page, context, account, count) {
  await signInToSubmit(context);
  await stubAccount(context, account);
  await page.goto(`${server.accountingUrl}/se.html${arrival("se", "brickwork-pro/se-vat", BOOK_ID)}`, { waitUntil: "domcontentloaded" });
  await expect(title(page)).toContainText(NAME, { timeout: 30_000 });
  await saveToAccount(page);
  if (count !== 0) await changeLines(page, count);
}

test.describe("a link to a DIYA-GL book that the account and this browser both hold", () => {
  test("asks which copy to open when this browser's has unsaved changes, and opens nothing before the answer", async ({
    page,
    context,
  }) => {
    const account = new Map();
    await holdTwoCopies(page, context, account, 3);
    await openTheLink(page);

    await expect(question(page)).toBeVisible({ timeout: 30_000 });
    await expect(question(page)).toContainText("It has 3 lines more than your account's copy.");
    const inAccount = question(page).getByRole("region", { name: "In your account" });
    await expect(inAccount).toContainText(/Saved on Monday,? 21 December 2026 at \d\d:\d\d/);
    await expect(inAccount).toContainText(`${LINES} lines`);
    const inBrowser = question(page).getByRole("region", { name: "In this browser" });
    await expect(inBrowser).toContainText(/Saved on \w+,? \d+ \w+ \d{4} at \d\d:\d\d/);
    await expect(inBrowser).toContainText(`${LINES + 3} lines`);
    expect(await openLines(page)).toBeNull();

    // No default: the heading has the focus, the buttons look the same, and Escape answers nothing.
    await expect(question(page).getByRole("heading", { level: 2 })).toBeFocused();
    const looks = await question(page)
      .getByRole("button")
      .evaluateAll((buttons) =>
        buttons.map((button) => {
          const { backgroundColor, color, borderColor, fontWeight, fontSize } = getComputedStyle(button);
          const { width, height } = button.getBoundingClientRect();
          return { backgroundColor, color, borderColor, fontWeight, fontSize, height, wide: width >= 44 };
        }),
      );
    expect(looks).toHaveLength(2);
    expect(looks[0]).toEqual(looks[1]);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect(question(page)).toBeVisible();
    expect(await openLines(page)).toBeNull();

    await page.keyboard.press("Tab");
    await expect(question(page).getByRole("button", { name: "Open the account's copy" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(question(page).getByRole("button", { name: "Open this browser's copy" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(title(page)).toContainText(NAME, { timeout: 30_000 });
    expect(await openLines(page)).toBe(LINES + 3);
    expect(account.get(BOOK_ID).metadata.latestVersion).toBe(1);
  });

  test("asks each time, and keeps the browser's copy when the account's is opened and then changed", async ({ page, context }) => {
    await holdTwoCopies(page, context, new Map(), -2);
    for (let visit = 0; visit < 2; visit += 1) {
      await openTheLink(page);
      await expect(question(page)).toContainText("It has 2 lines fewer than your account's copy.", { timeout: 30_000 });
      await question(page).getByRole("button", { name: "Open the account's copy" }).click();
      await expect(title(page)).toContainText(NAME, { timeout: 30_000 });
      expect(await openLines(page)).toBe(LINES);
      expect(await keptLines(page)).toBe(LINES - 2);
    }

    await changeLines(page, 1);
    await changeLines(page, 1);
    const kept = await page.evaluate(async () => {
      const books = await window.DiyaGlAutosave.listBooks();
      const records = await Promise.all(books.map((book) => window.DiyaGlAutosave.loadBook(book.bookId)));
      return records.map((record) => [record.bookId, record.lines.length]);
    });
    expect(kept).toHaveLength(2);
    expect(kept.find(([id]) => id === BOOK_ID)[1]).toBe(LINES + 2);
    expect(kept.find(([id]) => id !== BOOK_ID)[1]).toBe(LINES - 2);
  });

  test("notes the account's version at each save and opening, and the last download, and the list of books gives both", async ({
    page,
    context,
  }) => {
    const account = new Map();
    const noted = () =>
      page.evaluate(async (id) => {
        const store = window.DiyaGlAutosave;
        const listed = (await store.listBooks()).find((each) => each.bookId === id);
        const now = await store.fingerprintOf(await store.loadBook(id));
        const { account: taken, download } = listed;
        return {
          taken: taken && [taken.version, taken.savedAt, taken.fingerprint === now],
          download: download && [download.format, download.fingerprint === now, Date.now() - Date.parse(download.at) < 60_000],
          text: localStorage.getItem("diya-gl.bookNotes"),
        };
      }, BOOK_ID);
    const downloadAs = async (name) => {
      await openView(page, "book");
      const button = page.locator("#view-root .book-downloads").getByRole("button", { name, exact: true });
      await Promise.all([page.waitForEvent("download"), button.click()]);
    };
    const savedAt = "2026-12-21T12:00:00.000Z";

    await holdTwoCopies(page, context, account, 0);
    await expect.poll(async () => (await noted()).taken).toEqual([1, savedAt, true]);
    expect((await noted()).download).toBeNull();

    await downloadAs("DIYA-GL book (.zip)");
    await expect.poll(async () => (await noted()).download).toEqual(["diya-gl-zip", true, true]);
    await changeLines(page, 1);
    expect(await noted()).toMatchObject({ taken: [1, savedAt, false], download: ["diya-gl-zip", false, true] });
    await downloadAs("Spreadsheet package (.zip)");
    await expect.poll(async () => (await noted()).download).toEqual(["package", true, true]);
    await saveToAccount(page);
    await expect.poll(async () => (await noted()).taken).toEqual([2, savedAt, true]);
    expect((await noted()).text).not.toContain(NAME);

    // A browser with no note of the book makes one when it opens the account's copy.
    await page.evaluate(() => localStorage.removeItem("diya-gl.bookNotes"));
    expect(await noted()).toMatchObject({ taken: null, download: null });
    await openTheLink(page);
    await expect(title(page)).toContainText(NAME, { timeout: 30_000 });
    await expect.poll(async () => (await noted()).taken).toEqual([2, savedAt, true]);
  });

  test("the note stays with the copy this browser keeps until the account's takes its place", async ({ page, context }) => {
    const account = new Map();
    await holdTwoCopies(page, context, account, 2);
    account.get(BOOK_ID).metadata.latestVersion = 7;
    const version = () => page.evaluate((id) => window.DiyaGlAutosave.noteOf(id).account.version, BOOK_ID);
    await openTheLink(page);
    await question(page).getByRole("button", { name: "Open the account's copy" }).click();
    await expect(title(page)).toContainText(NAME, { timeout: 30_000 });
    expect(await version()).toBe(1);
    await changeLines(page, 1);
    await expect.poll(version).toBe(7);
  });

  test("says so when both copies have the same number of lines", async ({ page, context }) => {
    await holdTwoCopies(page, context, new Map(), 0);
    await page.evaluate(() => {
      const { lines } = window.DiyaGlPage.currentBook();
      return window.DiyaGlPage.setLines([...lines.slice(0, -1), { ...lines[lines.length - 1], detailComment: "Changed here" }]);
    });
    await expect
      .poll(() => page.evaluate(async (id) => (await window.DiyaGlAutosave.loadBook(id)).lines.at(-1).detailComment, BOOK_ID))
      .toBe("Changed here");
    await openTheLink(page);
    await expect(question(page)).toContainText(`Both copies have ${LINES} lines, and what they say differs.`, { timeout: 30_000 });
  });

  test("opens the account's newer copy with no question when this browser's has no unsaved change", async ({ page, context, browser }) => {
    const account = new Map();
    await holdTwoCopies(page, context, account, 0);

    const elsewhere = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await signInToSubmit(elsewhere);
    await stubAccount(elsewhere, account);
    const other = await elsewhere.newPage();
    await openTheLink(other);
    await expect(title(other)).toContainText(NAME, { timeout: 30_000 });
    await changeLines(other, 4);
    await saveToAccount(other);
    await elsewhere.close();
    expect(account.get(BOOK_ID).metadata.latestVersion).toBe(2);

    await openTheLink(page);
    await expect(title(page)).toContainText(NAME, { timeout: 30_000 });
    await expect(question(page)).toHaveCount(0);
    expect(await openLines(page)).toBe(LINES + 4);
    await expect.poll(() => keptLines(page)).toBe(LINES + 4);
  });

  test("asks the same from the list of the account's books, which names the product in words", async ({ page, context }) => {
    await holdTwoCopies(page, context, new Map(), 3);
    await page.goto(`${server.accountingUrl}/se.html`, { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "Show the DIYA-GL books in my account" }).click();
    const row = page.locator("#book-account .account-row");
    await expect(row.locator(".account-row-meta")).toContainText("Self Employed, 1 Apr 2025 to 31 Mar 2026");
    await row.getByRole("button", { name: "Open", exact: true }).click();
    await expect(question(page)).toBeVisible({ timeout: 30_000 });
    expect(await openLines(page)).toBeNull();
    await question(page).getByRole("button", { name: "Open this browser's copy" }).click();
    await expect(title(page)).toContainText(NAME, { timeout: 30_000 });
    expect(await openLines(page)).toBe(LINES + 3);
  });

  for (const colorScheme of ["light", "dark"]) {
    test(`the question passes axe and does not scroll sideways at 1440, 390 and 320 wide in the ${colorScheme} scheme`, async ({
      page,
      context,
    }) => {
      await page.emulateMedia({ colorScheme });
      await holdTwoCopies(page, context, new Map(), 3);
      await openTheLink(page);
      await expect(question(page)).toBeVisible({ timeout: 30_000 });
      for (const width of [1440, 390, 320]) {
        await page.setViewportSize({ width, height: 800 });
        const { violations } = await new AxeBuilder({ page })
          .include("#two-copies")
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
          .analyze();
        expect(violations.map((violation) => violation.id)).toEqual([]);
        const overflow = await page.locator("#two-copies").evaluate((dialog) => dialog.scrollWidth - dialog.clientWidth);
        expect(overflow).toBeLessThanOrEqual(0);
      }
    });
  }
});

test.describe("a link that brings a DIYA-GL book this browser already holds", () => {
  const books = (page) =>
    page.evaluate(async () => {
      const kept = await window.DiyaGlAutosave.listBooks();
      return Promise.all(kept.map(async ({ bookId }) => ({ bookId, lines: (await window.DiyaGlAutosave.loadBook(bookId)).lines.length })));
    });
  const bring = async (page) => {
    await page.goto("about:blank");
    await page.goto(`${server.accountingUrl}/se.html${arrival("se", "brickwork-pro/se-vat", BOOK_ID)}`, { waitUntil: "domcontentloaded" });
    await expect(title(page)).toContainText(NAME, { timeout: 30_000 });
  };

  test("the same copy stays one, and a different one moves to a new id and stays in the list", async ({ page, context }) => {
    await signInToSubmit(context);
    await stubAccount(context, new Map());
    await bring(page);
    await bring(page);
    expect(await books(page)).toEqual([{ bookId: BOOK_ID, lines: LINES }]);

    await changeLines(page, 2);
    await bring(page);
    expect(await openLines(page)).toBe(LINES);
    const kept = await books(page);
    expect(kept).toHaveLength(2);
    expect(kept.find((one) => one.bookId === BOOK_ID).lines).toBe(LINES);
    expect(kept.find((one) => one.bookId !== BOOK_ID).lines).toBe(LINES + 2);

    await page.goto(`${server.accountingUrl}/se.html`, { waitUntil: "domcontentloaded" });
    await expect(page.locator("[data-open-book]")).toHaveCount(2, { timeout: 30_000 });
  });
});

test.describe("a link from a receipt to a person who is signed out", () => {
  const filing = {
    kind: "accounts",
    period: { periodStart: "2025-04-01", periodEnd: "2026-03-31" },
    filedDate: "2026-09-01",
    reference: "FILED-1",
  };
  const fragment = `#filing=${Buffer.from(JSON.stringify(filing), "utf8").toString("base64url")}`;

  test("still offers the filing for that book after the sign-in, and once", async ({ page }) => {
    const ltdId = "b81e6f20-73ad-4d15-9c4e-60f2a8d5e7c9";
    await page.goto(`${server.accountingUrl}/ltd.html${arrival("ltd", "brickwork-pro/ltd-vat", ltdId)}`, { waitUntil: "domcontentloaded" });
    const signIn = page.locator("#signedOutPanel").getByRole("link", { name: "Sign in" });
    await expect(signIn).toBeVisible({ timeout: 30_000 });
    await page.goto("about:blank");
    await page.goto(`${server.accountingUrl}/ltd.html?open=${ltdId}${fragment}`, { waitUntil: "domcontentloaded" });
    await expect(signIn).toBeVisible({ timeout: 30_000 });
    const next = new URL(await signIn.getAttribute("href"), server.baseUrl).searchParams.get("next");
    expect(next).not.toContain("filing");
    await signInToSubmit(page);

    // Another book in the same tab is not the one the filing is for.
    await page.goto(`${server.accountingUrl}/ltd.html?example=ltd-brickwork-pro-vat`, { waitUntil: "domcontentloaded" });
    await expect(page.locator(".year-table-scroll").first()).toBeAttached({ timeout: 30_000 });
    await expect(page.locator("#record-filing")).toHaveCount(0);

    await page.goto(server.baseUrl + next, { waitUntil: "domcontentloaded" });
    await expect(page.locator("#record-filing-summary")).toContainText("FILED-1", { timeout: 30_000 });
    await page.locator("#record-filing-decline").click();
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.locator(".year-table-scroll").first()).toBeAttached({ timeout: 30_000 });
    await expect(page.locator("#record-filing")).toHaveCount(0);
  });

  test("the notice for a book held nowhere takes the focus on its heading with no focus ring", async ({ page }) => {
    await signInToSubmit(page);
    await openTheLink(page);
    const heading = page.locator("#open-missing-heading");
    await expect(heading).toBeFocused({ timeout: 30_000 });
    const ring = await heading.evaluate((node) => [getComputedStyle(node).outlineStyle, getComputedStyle(node).boxShadow]);
    expect(ring).toEqual(["none", "none"]);
    await page.keyboard.press("Tab");
    const next = await page.evaluate(() => getComputedStyle(document.activeElement).boxShadow);
    expect(next, "the next control still shows its ring").not.toBe("none");
  });
});
