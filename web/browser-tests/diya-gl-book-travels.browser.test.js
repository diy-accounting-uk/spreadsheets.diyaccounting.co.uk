// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-book-travels.browser.test.js
//
// The DIYA-GL book travels with the figures: a #book= link from Submit (deflated { bookId,
// product, book }) is kept in this browser under its bookId, a second arrival with that id
// replaces it, the hand-off back to Submit carries the same bookId with the book deflated while
// the link stays within its cap, ?open=<bookId> opens the kept book, and an id this browser does
// not hold says so, says why a browser loses a book, and links Submit's copy and Resident Pro.

import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import path from "node:path";
import zlib from "node:zlib";
import { startStaticServer } from "./serve.js";
import { buildNewBook } from "../../app/lib/diya-gl-new-book.js";
import { writeBookJson } from "../../app/lib/diya-gl-interchange.js";
import { loadDiyaGlData } from "../../app/lib/diya-gl-loader.js";
import { allowSubmit, submitTakes } from "./submit-answer.js";
import { openView } from "./diya-gl-views.js";

const publicDir = path.join(process.cwd(), "web/diya-gl.co.uk/public");
const SUBMIT_ORIGIN = "https://submit.test.invalid";
const BOOK_ID = "handoff-0001-marlow";
const MAX_ENCODED_LENGTH = 32768;

// A second visit would take the page from the service worker, past the policy that a test sets.
test.use({ serviceWorkers: "block" });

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

// The JSON download of a small Self Employed book: one sale in May 2026.
function bookDocument(businessName, saleAmount) {
  const book = buildNewBook({ product: "se", businessName, yearEnd: "2027-04-05", vatRegistered: true });
  const lines = [
    {
      entryNumber: "S-0001",
      sourceJournalID: "sales",
      postingDate: "2026-05-10",
      accountMainID: "sales-product-a",
      amount: saleAmount,
      documentType: "invoice",
      documentReference: "101",
      detailComment: "Hartley Kitchens",
      taxCode: "S",
      taxRate: 0.2,
    },
  ];
  return JSON.parse(writeBookJson(book, lines));
}

function bookLink(payload, product = "se") {
  const encoded = zlib.deflateRawSync(Buffer.from(JSON.stringify(payload), "utf8")).toString("base64url");
  return `${baseUrl}/${product}.html#book=${encoded}`;
}

// What a bookDeflated field holds once inflated: the UTF-8 JSON text of the download.
function inflatedBook(sent) {
  return zlib.inflateRawSync(Buffer.from(sent.bookDeflated, "base64url")).toString("utf8");
}

function decodeFragment(url) {
  const encoded = new URL(url).hash.replace(/^#books=/, "");
  return { encoded, sent: JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) };
}

async function captureSubmit(page) {
  await allowSubmit(page, baseUrl, SUBMIT_ORIGIN);
  await submitTakes(page, SUBMIT_ORIGIN, ["vat", "itsa-quarterly", "itsa-annual"]);
  await page.addInitScript((origin) => {
    window.DIYA_GL_SUBMIT_TEST_ORIGIN = origin;
    window.__opened = [];
    window.open = (url) => {
      window.__opened.push(url);
      return null;
    };
  }, SUBMIT_ORIGIN);
}

async function keptBooks(page) {
  return page.evaluate(() => window.DiyaGlAutosave.listBooks().then((books) => books.map((b) => ({ bookId: b.bookId, name: b.name }))));
}

async function arrive(page, payload, name, product = "se", others = []) {
  await page.goto("about:blank");
  await page.goto(bookLink(payload, product), { waitUntil: "domcontentloaded" });
  await expect(page.locator("#app-title")).toContainText(name, { timeout: 30_000 });
  const kept = async () => (await keptBooks(page)).map((book) => (book.bookId === BOOK_ID ? book : { ...book, bookId: "another" }));
  await expect.poll(kept, { timeout: 10_000 }).toEqual([{ bookId: BOOK_ID, name }, ...others]);
  expect(new URL(page.url()).hash).toBe("");
}

// Files the quarterly update from the Book tab and returns what the link sent.
async function fileQuarterly(page) {
  await openView(page, "book");
  await page.getByRole("button", { name: "File with DIY Accounting Submit: Income Tax quarterly update" }).click();
  await expect(page.locator("#submit-handoff-go")).toBeEnabled({ timeout: 30_000 });
  await page.locator("#submit-handoff-go").click();
  await expect(page.locator("#submit-handoff")).toHaveCount(0, { timeout: 30_000 });
  const opened = await page.evaluate(() => window.__opened);
  return decodeFragment(opened[opened.length - 1]);
}

test.describe("the DIYA-GL book travels with the figures", () => {
  test("a #book= arrival is kept under its bookId, and a different one with that id takes its place beside it", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await arrive(page, { bookId: BOOK_ID, product: "se", book: bookDocument("Marlow Joinery", 1200) }, "Marlow Joinery");
    await arrive(page, { bookId: BOOK_ID, product: "se", book: bookDocument("Marlow Joinery Ltd", 1500) }, "Marlow Joinery Ltd", "se", [
      { bookId: "another", name: "Marlow Joinery" },
    ]);
    const kept = await page.evaluate(
      (id) => window.DiyaGlAutosave.loadBook(id).then((record) => record.lines.map((l) => l.amount)),
      BOOK_ID,
    );
    expect(kept).toEqual([1500]);
  });

  test("a changed line hands off with the same bookId, and the book rides along while the link fits", async ({ page }) => {
    await captureSubmit(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await arrive(page, { bookId: BOOK_ID, product: "se", book: bookDocument("Marlow Joinery", 1200) }, "Marlow Joinery");
    await page.evaluate(() => {
      const { lines } = window.DiyaGlPage.currentBook();
      return window.DiyaGlPage.setLines(
        lines.map((line) => ({ ...line, amount: 1800 })),
        "change the sale",
      );
    });
    await expect.poll(() => page.evaluate((id) => window.DiyaGlAutosave.loadBook(id).then((r) => r.lines[0].amount), BOOK_ID)).toBe(1800);

    const { encoded, sent } = await fileQuarterly(page);
    expect(encoded.length).toBeLessThanOrEqual(MAX_ENCODED_LENGTH);
    expect(sent.bookId).toBe(BOOK_ID);
    expect(sent.product).toBe("se");
    expect(sent.book).toBeUndefined();
    const book = JSON.parse(inflatedBook(sent));
    expect(book.format).toBeDefined();
    expect(book.product).toBe("se");
    expect(book.book.entityInformation.organizationIdentifier).toBe("Marlow Joinery");
    expect(book.lines.map((line) => line.amount)).toEqual([1800]);
    expect(await keptBooks(page)).toEqual([{ bookId: BOOK_ID, name: "Marlow Joinery" }]);
  });

  test("a full year's book travels deflated under the cap both ways, and comes back byte for byte", async ({ page }) => {
    await captureSubmit(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    const { book, lines } = loadDiyaGlData(path.join(process.cwd(), "examples/brickwork-pro/se-vat"));
    expect(lines.length).toBe(162);
    const download = writeBookJson(book, lines);
    const link = bookLink({ bookId: BOOK_ID, product: "se", book: JSON.parse(download) });
    expect(new URL(link).hash.length - "#book=".length).toBeLessThanOrEqual(MAX_ENCODED_LENGTH);
    await page.goto("about:blank");
    await page.goto(link, { waitUntil: "domcontentloaded" });
    await expect(page.locator("#app-title")).toContainText("BrickWork Pro Trading", { timeout: 30_000 });
    await expect.poll(() => keptBooks(page), { timeout: 10_000 }).toEqual([{ bookId: BOOK_ID, name: "BrickWork Pro Trading" }]);

    // The book as the page would write it to a JSON file is the document that arrived.
    const written = await page.evaluate(() =>
      window.DiyaGlPage.buildArtifact("json").then((artifact) => new TextDecoder().decode(artifact.bytes)),
    );
    expect(written).toBe(download);

    // And the hand-off back carries it deflated, within the cap, as the same JSON.
    const { encoded, sent } = await fileQuarterly(page);
    expect(encoded.length).toBeLessThanOrEqual(MAX_ENCODED_LENGTH);
    expect(sent.bookId).toBe(BOOK_ID);
    expect(inflatedBook(sent)).toBe(JSON.stringify(JSON.parse(download)));
  });

  test("a book over the cap even deflated is left out, and its bookId and product still go", async ({ page }) => {
    await captureSubmit(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    const { book, lines } = loadDiyaGlData(path.join(process.cwd(), "examples/precision-code-ltd/full"));
    await arrive(page, { bookId: BOOK_ID, product: "ltd", book: JSON.parse(writeBookJson(book, lines)) }, "Precision Code Ltd", "ltd");

    await openView(page, "book");
    await page.getByRole("button", { name: "File with DIY Accounting Submit: VAT return" }).click();
    // The boxes follow the lines' tax codes, so the dialog says so.
    await expect(page.locator("#submit-handoff-go")).toHaveText("Open Submit with these figures in a new tab", { timeout: 30_000 });
    await page.locator("#submit-handoff-go").click();
    await expect(page.locator("#submit-handoff")).toHaveCount(0, { timeout: 30_000 });
    const opened = await page.evaluate(() => window.__opened);
    const { encoded, sent } = decodeFragment(opened[opened.length - 1]);
    expect(encoded.length).toBeLessThanOrEqual(MAX_ENCODED_LENGTH);
    expect(sent.bookId).toBe(BOOK_ID);
    expect(sent.product).toBe("ltd");
    expect(sent.bookDeflated).toBeUndefined();
    expect(Object.keys(sent.figures)).toHaveLength(7);
  });

  test("?open=<bookId> opens the book kept under that id, and stays in the address", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await arrive(page, { bookId: BOOK_ID, product: "se", book: bookDocument("Marlow Joinery", 1200) }, "Marlow Joinery");
    await page.goto(`${baseUrl}/se.html?open=${BOOK_ID}`, { waitUntil: "domcontentloaded" });
    await expect(page.locator("#app-title")).toContainText("Marlow Joinery", { timeout: 30_000 });
    expect(new URL(page.url()).searchParams.get("open")).toBe(BOOK_ID);
    expect(await keptBooks(page)).toEqual([{ bookId: BOOK_ID, name: "Marlow Joinery" }]);
  });

  test("an id this browser does not hold says so, links the book on Submit with the product, and offers the book file", async ({
    page,
  }) => {
    await captureSubmit(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${baseUrl}/ltd.html?open=not-kept-here-0001&product=ltd`, { waitUntil: "domcontentloaded" });
    const notice = page.locator(".open-missing");
    await expect(notice.getByRole("heading", { name: "This DIYA-GL book is not saved in this browser" })).toBeVisible({ timeout: 30_000 });
    await expect(notice.getByRole("heading")).toBeFocused();
    const address = new URL(page.url()).searchParams;
    expect([address.has("open"), address.has("product")]).toEqual([false, false]);
    await expect(notice).toContainText(
      "A browser can delete a book saved only in it: Safari does after 7 days with no visit to this site, and any browser does when you clear its site data.",
    );
    await expect(notice.getByRole("link", { name: "Look for it on DIY Accounting Submit" })).toHaveAttribute(
      "href",
      `${SUBMIT_ORIGIN}/accounting/ltd.html?open=not-kept-here-0001`,
    );
    await expect(notice).toContainText("Resident Pro keeps a DIYA-GL book in your account until you delete it, £39.99 a year.");
    await expect(notice.getByRole("link", { name: "Resident Pro on DIY Accounting Submit" })).toHaveAttribute(
      "href",
      `${SUBMIT_ORIGIN}/bundles.html`,
    );
    const [chooser] = await Promise.all([
      page.waitForEvent("filechooser"),
      notice.getByRole("button", { name: "Open a DIYA-GL book file" }).click(),
    ]);
    expect(chooser).toBeTruthy();
  });

  test("an id with no product links the book on Submit under this page's product", async ({ page }) => {
    await captureSubmit(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${baseUrl}/se.html?open=not-kept-here-0002`, { waitUntil: "domcontentloaded" });
    const notice = page.locator(".open-missing");
    await expect(notice.getByRole("link", { name: "Look for it on DIY Accounting Submit" })).toHaveAttribute(
      "href",
      `${SUBMIT_ORIGIN}/accounting/se.html?open=not-kept-here-0002`,
      { timeout: 30_000 },
    );
  });

  test("an id that is not a bookId shows no link to Submit", async ({ page }) => {
    await captureSubmit(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${baseUrl}/se.html?open=short&product=se`, { waitUntil: "domcontentloaded" });
    const notice = page.locator(".open-missing");
    await expect(notice.getByRole("heading", { name: "This DIYA-GL book is not saved in this browser" })).toBeVisible({ timeout: 30_000 });
    await expect(notice.getByRole("link", { name: "Look for it on DIY Accounting Submit" })).toHaveCount(0);
  });

  for (const colorScheme of ["light", "dark"]) {
    test(`the not-saved message passes axe at 1440, 390 and 320 wide in the ${colorScheme} scheme`, async ({ page }) => {
      await captureSubmit(page);
      await page.emulateMedia({ colorScheme });
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`${baseUrl}/se.html?open=not-kept-here-0001&product=se`, { waitUntil: "domcontentloaded" });
      const notice = page.locator(".open-missing");
      await expect(notice.getByRole("heading", { name: "This DIYA-GL book is not saved in this browser" })).toBeVisible({
        timeout: 30_000,
      });
      for (const width of [1440, 390, 320]) {
        await page.setViewportSize({ width, height: 900 });
        const results = await new AxeBuilder({ page })
          .include(".open-missing")
          .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
          .analyze();
        expect(results.violations.map((v) => `${width}: ${v.id}`)).toEqual([]);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow, `${width} wide: the page does not scroll sideways`).toBeLessThanOrEqual(0);
        await page.screenshot({
          path: path.join(process.cwd(), "reports/screenshots", `diya-gl-open-missing-${colorScheme}-${width}.png`),
        });
      }
    });
  }

  test("an arrival whose bookId this page does not write is kept under a new id", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(bookLink({ bookId: "bad id!", product: "se", book: bookDocument("Marlow Joinery", 1200) }), {
      waitUntil: "domcontentloaded",
    });
    await expect(page.locator("#app-title")).toContainText("Marlow Joinery", { timeout: 30_000 });
    await expect.poll(() => keptBooks(page)).toHaveLength(1);
    const [{ bookId }] = await keptBooks(page);
    expect(bookId).not.toBe("bad id!");
    expect(bookId).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
  });
});
