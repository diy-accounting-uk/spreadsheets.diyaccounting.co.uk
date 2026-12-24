// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-deep-links.browser.test.js
//
// The books page's ?example=/&view=/&month= deep links (PLAN_DIYA_GL_BST_CLI_MCP_WEB.md,
// T16): a link loads one of the three example books on arrival, lands on a
// view or an open month, and keeps the URL current as the reader moves
// around -- without ever touching the IndexedDB autosave record.

import { test, expect } from "@playwright/test";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import JSZip from "jszip";
import path from "node:path";
import { startStaticServer } from "./serve.js";
import { encodeBookFragment } from "../../app/lib/diya-gl-link.js";
import { openView } from "./diya-gl-views.js";

const publicDir = path.join(process.cwd(), "web/diya-gl.co.uk/public");
const screenshotsDir = path.join(process.cwd(), "reports/screenshots");
fs.mkdirSync(screenshotsDir, { recursive: true });

const VIEWPORTS = {
  "desktop-landscape": { width: 1440, height: 900 },
};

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

function bstUrl(search) {
  return `${baseUrl}/bst.html${search || ""}`;
}

function seUrl(search) {
  return `${baseUrl}/se.html${search || ""}`;
}

const EXAMPLES = [
  { key: "bst-scenario-basic", name: "Precision Code Trading" },
  { key: "bst-brickwork-pro-nonvat", name: "BrickWork Pro Trading" },
  { key: "bst-sp-sixty", name: "SP Sixty Driving" },
];

const SE_EXAMPLE_KEYS = JSON.parse(fs.readFileSync(path.join(process.cwd(), "scripts", "example-books.json"), "utf8")).se.map(
  (example) => example.key,
);

function encodedExample(dir) {
  return encodeBookFragment({
    toml: fs.readFileSync(path.join(process.cwd(), "examples", dir, "book.toml"), "utf8"),
    lines: fs.readFileSync(path.join(process.cwd(), "examples", dir, "lines.jsonl"), "utf8"),
  }).fragment;
}

function keptNames(page) {
  return page.evaluate(() => window.DiyaGlAutosave.listBooks().then((books) => books.map((book) => book.name)));
}

// Keeps one book of the reader's own in this browser: a new book saves at once.
async function saveOwnBook(page) {
  await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Start a new book" }).click();
  await page.locator("#new-book-name").fill("Acorn Trading");
  await page.locator("#new-book-year-end").fill("2026-03-31");
  await page.getByRole("button", { name: "Create book" }).click();
  await expect(page.locator("#app-title")).toContainText("Acorn Trading", { timeout: 30_000 });
  await expect.poll(() => keptNames(page)).toEqual(["Acorn Trading"]);
}

async function expectOnlyOwnBookListed(page) {
  await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
  await expect.poll(() => page.locator(".saved-books .saved-book-name").allTextContents(), { timeout: 10_000 }).toEqual(["Acorn Trading"]);
}

test.describe("DIYA-GL page — #book= opens a whole book from the link", () => {
  test("#book=<data> loads the book, then leaves the address bar without the fragment", async ({ page }) => {
    await page.setViewportSize(VIEWPORTS["desktop-landscape"]);
    await page.goto(bstUrl(`?view=profit-loss#book=${encodedExample("precision-code-ltd/bst")}`), { waitUntil: "domcontentloaded" });

    await expect(page.locator("#app-title")).toContainText("Precision Code Trading", { timeout: 30_000 });
    await expect(page.locator(".empty-state")).toHaveCount(0);
    await expect(page.locator('.tab-btn[data-view="profit-loss"]')).toHaveAttribute("aria-current", "page");
    await expect.poll(() => page.url()).not.toContain("#book=");
    expect(new URL(page.url()).search).toBe("?view=profit-loss");
    await page.screenshot({ path: path.join(screenshotsDir, "diya-gl-book-link-loaded.png") });
  });

  test("a link book shows no list of saved books and saves nothing", async ({ page }) => {
    await page.setViewportSize(VIEWPORTS["desktop-landscape"]);
    await saveOwnBook(page);

    // A fragment alone on the same address is no new page load, so the link opens from elsewhere.
    await page.goto("about:blank");
    await page.goto(bstUrl(`#book=${encodedExample("precision-code-ltd/bst")}`), { waitUntil: "domcontentloaded" });
    await expect(page.locator("#app-title")).toContainText("Precision Code Trading", { timeout: 30_000 });
    await expect(page.locator(".saved-books")).toHaveCount(0);

    await expectOnlyOwnBookListed(page);
  });

  test("a damaged #book= shows the empty state naming the problem", async ({ page }) => {
    await page.setViewportSize(VIEWPORTS["desktop-landscape"]);
    await page.goto(bstUrl("#book=AAAA"), { waitUntil: "domcontentloaded" });

    await expect(page.locator(".empty-state")).toBeVisible();
    await expect(page.locator("#empty-state-message")).toContainText("The book link is damaged", { timeout: 30_000 });
  });
});

test.describe("DIYA-GL page — deep links load an example on arrival", () => {
  for (const example of EXAMPLES) {
    test(`?example=${example.key} loads ${example.name} straight away`, async ({ page }) => {
      await page.setViewportSize(VIEWPORTS["desktop-landscape"]);
      await page.goto(bstUrl(`?example=${example.key}`), { waitUntil: "domcontentloaded" });

      await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });
      await expect(page.locator("#app-title")).toContainText(example.name);
      // A link never shows the file picker's own empty-state card.
      await expect(page.locator(".empty-state")).toHaveCount(0);
    });
  }

  test("&view=income-tax lands on the Income Tax view once the book has loaded", async ({ page }) => {
    await page.setViewportSize(VIEWPORTS["desktop-landscape"]);
    await page.goto(bstUrl("?example=bst-scenario-basic&view=income-tax"), { waitUntil: "domcontentloaded" });

    await expect(page.locator('.tab-btn[data-view="income-tax"]')).toHaveAttribute("aria-current", "page", { timeout: 30_000 });
    await expect(page.locator(".form-render .form-name")).toHaveText(/Income Tax/);
  });

  test("&month=2025-06 opens June, with its entries, in the year view", async ({ page }) => {
    await page.setViewportSize(VIEWPORTS["desktop-landscape"]);
    await page.goto(bstUrl("?example=bst-scenario-basic&month=2025-06"), { waitUntil: "domcontentloaded" });

    const juneRow = page.locator('.year-row[data-month="2025-06"]');
    await expect(juneRow).toHaveAttribute("aria-expanded", "true", { timeout: 30_000 });
    await expect(page.locator(".month-detail-row")).toHaveCount(1);
    // The month opens with its entries already showing, not collapsed.
    await expect(page.locator("#entries-toggle")).toContainText("Hide entries");
    await expect(page.locator("table.entries-table").first()).toBeVisible();
  });

  test("an unknown example id shows the empty state and leads to the list of examples", async ({ page }) => {
    await page.setViewportSize(VIEWPORTS["desktop-landscape"]);
    await page.goto(bstUrl("?example=nope"), { waitUntil: "domcontentloaded" });

    await expect(page.locator(".empty-state")).toBeVisible();
    const message = page.locator("#empty-state-message");
    await expect(message).toHaveText('There is no example named "nope". Choose one from the list below.');
    await expect(page.locator("[data-example]").first()).toBeVisible();
  });

  test("?view=stock alone, with no example, leaves the empty state untouched", async ({ page }) => {
    await page.setViewportSize(VIEWPORTS["desktop-landscape"]);
    await page.goto(bstUrl("?view=stock"), { waitUntil: "domcontentloaded" });

    await expect(page.locator(".empty-state")).toBeVisible();
    await expect(page.locator(".year-table-scroll, .month-cards")).toHaveCount(0);
    await expect(page.locator("#empty-state-message")).toHaveText("");
  });

  test("clicking the P&L tab after a link load updates the URL to match", async ({ page }) => {
    await page.setViewportSize(VIEWPORTS["desktop-landscape"]);
    await page.goto(bstUrl("?example=bst-scenario-basic"), { waitUntil: "domcontentloaded" });
    await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });

    await openView(page, "profit-loss");
    await expect(page.locator('.tab-btn[data-view="profit-loss"]')).toHaveAttribute("aria-current", "page");
    await expect.poll(() => new URL(page.url()).search).toContain("view=profit-loss");
    await expect.poll(() => new URL(page.url()).search).toContain("example=bst-scenario-basic");
  });

  test("a new book is named in the address by its own id, never by an example's", async ({ page }) => {
    await page.setViewportSize(VIEWPORTS["desktop-landscape"]);
    await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });

    await page.getByRole("button", { name: "Start a new book" }).click();
    await page.locator("#new-book-name").fill("Acorn Trading");
    await page.locator("#new-book-year-end").fill("2026-03-31");
    await page.getByRole("button", { name: "Create book" }).click();
    await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });

    await openView(page, "profit-loss");
    await expect(page.locator('.tab-btn[data-view="profit-loss"]')).toHaveAttribute("aria-current", "page");
    const bookId = await page.evaluate(() => window.DiyaGlPage.bookId);
    expect(new URL(page.url()).search).toBe(`?open=${bookId}&view=profit-loss&month=2025-04`);
  });
});

test.describe("DIYA-GL page — Back, Forward and reload", () => {
  const shownTab = (page) => page.locator('.tab-btn[aria-current="page"]');
  const showView = async (page, view) => {
    await openView(page, view);
    await expect(shownTab(page)).toHaveAttribute("data-view", view);
  };
  const openMonths = (page) => page.locator('.year-row[aria-expanded="true"]').evaluateAll((rows) => rows.map((row) => row.dataset.month));
  const openExample = async (page) => {
    await page.goto(bstUrl("?example=bst-scenario-basic"), { waitUntil: "domcontentloaded" });
    await expect(page.locator(".year-row").first()).toBeAttached({ timeout: 30_000 });
  };
  const renameBook = async (page, name) => {
    await showView(page, "business-details");
    const field = page.locator('[data-book-field="organizationIdentifier"]');
    await field.fill(name);
    await field.press("Enter");
    await expect(page.locator("#app-title")).toContainText(name);
    await expect.poll(() => keptNames(page)).toEqual([name]);
  };

  test.beforeEach(async ({ page }) => {
    await page.setViewportSize(VIEWPORTS["desktop-landscape"]);
  });

  test("Back from the third view goes to the second and then the first, and Forward returns", async ({ page }) => {
    await openExample(page);
    await showView(page, "profit-loss");
    await showView(page, "stock");

    await page.goBack();
    await expect(shownTab(page)).toHaveAttribute("data-view", "profit-loss");
    expect(new URL(page.url()).searchParams.get("view")).toBe("profit-loss");
    await page.goBack();
    await expect(shownTab(page)).toHaveAttribute("data-view", "year");
    await page.goForward();
    await page.goForward();
    await expect(shownTab(page)).toHaveAttribute("data-view", "stock");
    await expect(page.locator("#app-title")).toContainText("Stock");
  });

  test("opening and closing a month are steps, and showing a month's entries is not", async ({ page }) => {
    await openExample(page);
    expect(await openMonths(page)).toEqual(["2025-04"]);
    await page.locator('.year-row[data-month="2025-06"]').click();
    await expect.poll(() => openMonths(page)).toEqual(["2025-06"]);
    await page.locator("#entries-toggle").click();
    await expect(page.locator("#entries-toggle")).toContainText("Hide entries");
    await page.locator('.year-row[data-month="2025-06"]').click();
    await expect.poll(() => openMonths(page)).toEqual([]);

    await page.goBack();
    await expect.poll(() => openMonths(page)).toEqual(["2025-06"]);
    await expect(page.locator("#entries-toggle")).toContainText("Hide entries");
    await page.goBack();
    await expect.poll(() => openMonths(page)).toEqual(["2025-04"]);
  });

  test("on a phone, opening a month's card is a step", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(bstUrl("?example=bst-scenario-basic"), { waitUntil: "domcontentloaded" });
    const openCards = () =>
      page
        .locator('.month-card-head[aria-expanded="true"]')
        .evaluateAll((heads) => heads.map((head) => head.closest(".month-card").dataset.monthCard));
    await expect.poll(openCards, { timeout: 30_000 }).toEqual(["2025-04"]);
    await page.locator('[data-month-card="2025-06"] > .month-card-head').click();
    await expect.poll(openCards).toEqual(["2025-06"]);
    await page.goBack();
    await expect.poll(openCards).toEqual(["2025-04"]);
  });

  test("a reload of an edited book of the reader's own opens the same view, and Back still works", async ({ page }) => {
    await saveOwnBook(page);
    await renameBook(page, "Acorn Trading Partners");
    await showView(page, "profit-loss");

    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.locator("#app-title")).toContainText("Acorn Trading Partners", { timeout: 30_000 });
    await expect(shownTab(page)).toHaveAttribute("data-view", "profit-loss");
    await expect(page.locator(".saved-books")).toHaveCount(0);

    await page.goBack();
    await expect(shownTab(page)).toHaveAttribute("data-view", "business-details");
    await expect(page.locator("#app-title")).toContainText("Acorn Trading Partners");
    await page.goBack();
    await expect(shownTab(page)).toHaveAttribute("data-view", "year");
  });

  test("a reload with every month closed opens no month", async ({ page }) => {
    await saveOwnBook(page);
    await page.locator('.year-row[data-month="2025-04"]').click();
    await expect.poll(() => openMonths(page)).toEqual([]);
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.locator(".year-row").first()).toBeAttached({ timeout: 30_000 });
    expect(await openMonths(page)).toEqual([]);
  });

  test("Back past a change to an example keeps the change, also after a reload", async ({ page }) => {
    await openExample(page);
    await renameBook(page, "Precision Code Changed");
    await page.goBack();
    await expect(shownTab(page)).toHaveAttribute("data-view", "year");
    await expect(page.locator("#app-title")).toContainText("Precision Code Changed");
    expect(new URL(page.url()).searchParams.has("example")).toBe(false);

    await page.goForward();
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.locator("#app-title")).toContainText("Precision Code Changed", { timeout: 30_000 });
    await expect(shownTab(page)).toHaveAttribute("data-view", "business-details");
    await page.goBack();
    await expect(shownTab(page)).toHaveAttribute("data-view", "year");
    await expect(page.locator("#app-title")).toContainText("Precision Code Changed");
  });

  test("closing a book leaves the start page at a bare address, and Back opens the book again", async ({ page }) => {
    await saveOwnBook(page);
    await showView(page, "profit-loss");
    await showView(page, "book");
    // A file dropped on an open book offers to close it.
    await page.evaluate(() => {
      const dataTransfer = new DataTransfer();
      dataTransfer.items.add(new File(["x"], "book.zip"));
      document.body.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer }));
    });
    await page.locator("#toast").getByRole("button", { name: "Close this book" }).click();
    await expect(page.locator(".empty-state")).toBeVisible();
    expect(new URL(page.url()).search).toBe("");

    await page.goBack();
    await expect(page.locator("#app-title")).toContainText("Acorn Trading", { timeout: 30_000 });
    await expect(shownTab(page)).toHaveAttribute("data-view", "profit-loss");
    await page.goForward();
    await expect(page.locator(".empty-state")).toBeVisible();
    expect(new URL(page.url()).search).toBe("");
  });

  const ways = {
    "a new book": async (page) => {
      await page.getByRole("button", { name: "Start a new book" }).click();
      await page.locator("#new-book-name").fill("Acorn Trading");
      await page.locator("#new-book-year-end").fill("2026-03-31");
      await page.getByRole("button", { name: "Create book" }).click();
      return "Acorn Trading";
    },
    "a file": async (page) => {
      const dir = path.join(process.cwd(), "examples/precision-code-ltd/bst");
      const zip = new JSZip();
      for (const name of ["book.toml", "lines.jsonl"]) zip.file(name, fs.readFileSync(path.join(dir, name)));
      const buffer = await zip.generateAsync({ type: "nodebuffer" });
      await page.locator("#file-picker").setInputFiles({ name: "book.zip", mimeType: "application/zip", buffer });
      return "Precision Code Trading";
    },
    "an example": async (page) => {
      await page.locator('[data-example="bst-sp-sixty"]').click();
      return "SP Sixty Driving";
    },
    "the kept book": async (page) => {
      await page.getByRole("button", { name: "Open Acorn Trading" }).click();
      return "Acorn Trading";
    },
  };
  for (const [way, open] of Object.entries(ways)) {
    test(`${way} opened from the start page: Back returns there from its first view, and Forward opens it again`, async ({ page }) => {
      if (way === "the kept book") await saveOwnBook(page);
      await page.goto(bstUrl(), { waitUntil: "domcontentloaded" });
      const name = await open(page);
      await expect(page.locator("#app-title")).toContainText(name, { timeout: 30_000 });
      if (way !== "an example") await expect.poll(() => keptNames(page)).toEqual([name]);
      await showView(page, "profit-loss");
      await page.goBack();
      await expect(shownTab(page)).toHaveAttribute("data-view", "year");

      await page.goBack();
      await expect(page.locator(".empty-state")).toBeVisible();
      expect(new URL(page.url()).search).toBe("");
      await page.goForward();
      await expect(page.locator("#app-title")).toContainText(name, { timeout: 30_000 });
      await expect(shownTab(page)).toHaveAttribute("data-view", "year");
      await page.goForward();
      await expect(shownTab(page)).toHaveAttribute("data-view", "profit-loss");
    });
  }

  test("a book opened by a link adds no start page step", async ({ page }) => {
    await saveOwnBook(page);
    const bookId = await page.evaluate(() => window.DiyaGlPage.bookId);
    for (const search of [`?open=${bookId}`, "?example=bst-sp-sixty", `#book=${encodedExample("precision-code-ltd/bst")}`]) {
      await page.goto("about:blank");
      const before = await page.evaluate(() => window.history.length);
      await page.goto(bstUrl(search), { waitUntil: "domcontentloaded" });
      await expect(page.locator(".year-row").first()).toBeAttached({ timeout: 30_000 });
      expect(await page.evaluate(() => window.history.length), search).toBe(before + 1);
    }
  });

  test("a book from a shared link steps through its views at its own address", async ({ page }) => {
    await page.goto(bstUrl(`#book=${encodedExample("precision-code-ltd/bst")}`), { waitUntil: "domcontentloaded" });
    await expect(page.locator("#app-title")).toContainText("Precision Code Trading", { timeout: 30_000 });
    await showView(page, "profit-loss");
    await showView(page, "stock");
    expect(new URL(page.url()).search).toBe("");
    await page.goBack();
    await expect(shownTab(page)).toHaveAttribute("data-view", "profit-loss");
    await expect(page.locator("#app-title")).toContainText("Precision Code Trading");
  });
});

test.describe("DIYA-GL page — a deep link never touches the autosave record", () => {
  test("a link arrival shows no list of saved books and leaves a saved book alone", async ({ page }) => {
    await page.setViewportSize(VIEWPORTS["desktop-landscape"]);

    await saveOwnBook(page);

    // A link arrival for an example: no list of saved books appears, and it
    // loads its own book.
    await page.goto(bstUrl("?example=bst-scenario-basic"), { waitUntil: "domcontentloaded" });
    await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });
    await expect(page.locator(".saved-books")).toHaveCount(0);
    await expect(page.locator("#app-title")).toContainText("Precision Code Trading");

    // A later plain arrival lists the reader's own book and nothing else.
    await expectOnlyOwnBookListed(page);
  });
});

test.describe("DIYA-GL page — SE deep links", () => {
  test("?example=se-brickwork-pro-nonvat&view=bank lands on the bank view", async ({ page }) => {
    await page.setViewportSize(VIEWPORTS["desktop-landscape"]);
    await page.goto(seUrl("?example=se-brickwork-pro-nonvat&view=bank"), { waitUntil: "domcontentloaded" });

    await expect(page.locator('.tab-btn[data-view="bank"]')).toHaveAttribute("aria-current", "page", { timeout: 30_000 });
    await expect(page.locator("h2")).toContainText("Bank");
  });

  test("an unknown example id shows the empty state and leads to the list of SE examples", async ({ page }) => {
    await page.setViewportSize(VIEWPORTS["desktop-landscape"]);
    await page.goto(seUrl("?example=nope"), { waitUntil: "domcontentloaded" });

    await expect(page.locator(".empty-state")).toBeVisible();
    await expect(page.locator("#empty-state-message")).toHaveText('There is no example named "nope". Choose one from the list below.');
    const buttonKeys = await page.locator("[data-example]").evaluateAll((buttons) => buttons.map((b) => b.getAttribute("data-example")));
    expect(buttonKeys).toEqual(SE_EXAMPLE_KEYS);
  });
});

test.describe("DIYA-GL page — ?book=<url> opens a book from an allowed host", () => {
  let bookServer;
  let pageServer;
  let bookOrigin;
  let headersDir;
  const bookToml = fs.readFileSync(path.join(process.cwd(), "examples", "precision-code-ltd/bst", "book.toml"), "utf8");
  const bookLines = fs.readFileSync(path.join(process.cwd(), "examples", "precision-code-ltd/bst", "lines.jsonl"), "utf8");

  test.beforeAll(async () => {
    const zip = new JSZip();
    zip.file("book.toml", bookToml);
    zip.file("lines.jsonl", bookLines);
    const zipBytes = await zip.generateAsync({ type: "nodebuffer" });
    const jsonBytes = Buffer.from(JSON.stringify({ toml: bookToml, lines: bookLines }));

    bookServer = http.createServer((req, res) => {
      res.setHeader("access-control-allow-origin", "*");
      if (req.url.startsWith("/book.zip")) res.writeHead(200, { "content-type": "application/zip" }).end(zipBytes);
      else if (req.url.startsWith("/book.json")) res.writeHead(200, { "content-type": "application/json" }).end(jsonBytes);
      else res.writeHead(403, { "content-type": "application/xml" }).end("<Error><Code>AccessDenied</Code></Error>");
    });
    await new Promise((resolve) => bookServer.listen(0, "127.0.0.1", resolve));
    bookOrigin = `http://127.0.0.1:${bookServer.address().port}`;

    // The page's policy names only the production hosts, so the page server
    // gets the same policy with the in-test book server added to connect-src.
    const headers = JSON.parse(fs.readFileSync(path.join(process.cwd(), "infra/main/resources/diya-gl-security-headers.json"), "utf8"));
    headers.contentSecurityPolicy = headers.contentSecurityPolicy.replace("connect-src 'self' ", `connect-src 'self' ${bookOrigin} `);
    headersDir = fs.mkdtempSync(path.join(os.tmpdir(), "diya-gl-headers-"));
    const headersPath = path.join(headersDir, "headers.json");
    fs.writeFileSync(headersPath, JSON.stringify(headers));
    pageServer = await startStaticServer(publicDir, headersPath);
  });

  test.afterAll(async () => {
    await pageServer.close();
    await new Promise((resolve) => bookServer.close(resolve));
    fs.rmSync(headersDir, { recursive: true, force: true });
  });

  for (const [file, label] of [
    ["book.zip", "a diya-gl zip"],
    ["book.json", "{ toml, lines } JSON"],
  ]) {
    test(`?book=<url of ${label}> loads the book and leaves the query string without book`, async ({ page }) => {
      await page.setViewportSize(VIEWPORTS["desktop-landscape"]);
      await page.goto(`${pageServer.baseUrl}/bst.html?view=profit-loss&book=${encodeURIComponent(`${bookOrigin}/${file}`)}`, {
        waitUntil: "domcontentloaded",
      });

      await expect(page.locator("#app-title")).toContainText("Precision Code Trading", { timeout: 30_000 });
      await expect(page.locator(".empty-state")).toHaveCount(0);
      await expect(page.locator('.tab-btn[data-view="profit-loss"]')).toHaveAttribute("aria-current", "page");
      await expect.poll(() => new URL(page.url()).searchParams.has("book")).toBe(false);
      expect(new URL(page.url()).search).toBe("?view=profit-loss");
      if (file === "book.zip") await page.screenshot({ path: path.join(screenshotsDir, "diya-gl-book-url-loaded.png") });
    });
  }

  test("?book=<url> with the book's own id in the fragment keeps the book under it, and without one it keeps nothing", async ({ page }) => {
    const bookId = "0b7d4c1e-5a26-4f93-8e0d-c3a19f6b2d58";
    const address = `${pageServer.baseUrl}/bst.html?book=${encodeURIComponent(`${bookOrigin}/book.zip`)}`;
    const kept = () => page.evaluate(() => window.DiyaGlAutosave.listBooks().then((books) => books.map((book) => book.bookId)));
    await page.goto(address, { waitUntil: "domcontentloaded" });
    await expect(page.locator("#app-title")).toContainText("Precision Code Trading", { timeout: 30_000 });
    expect(await kept()).toEqual([]);

    await page.goto("about:blank");
    await page.goto(`${address}#bookId=${bookId}`, { waitUntil: "domcontentloaded" });
    await expect(page.locator("#app-title")).toContainText("Precision Code Trading", { timeout: 30_000 });
    await expect.poll(kept).toEqual([bookId]);
    await expect.poll(() => new URL(page.url()).searchParams.get("open")).toBe(bookId);
    expect(new URL(page.url()).hash).toBe("");
  });

  test("a host off the allow-list is refused with the places books open from", async ({ page }) => {
    await page.setViewportSize(VIEWPORTS["desktop-landscape"]);
    await page.goto(`${pageServer.baseUrl}/bst.html?book=${encodeURIComponent("https://example.com/x.zip")}`, {
      waitUntil: "domcontentloaded",
    });

    await expect(page.locator(".empty-state")).toBeVisible();
    await expect(page.locator("#empty-state-message")).toContainText("This page opens DIYA-GL books only from", { timeout: 30_000 });
    await expect(page.locator("#empty-state-message")).toContainText("d2hg4qibpn6ch3.cloudfront.net");
  });

  test("a 403 from the book host says the link may have expired, naming the status", async ({ page }) => {
    await page.setViewportSize(VIEWPORTS["desktop-landscape"]);
    await page.goto(`${pageServer.baseUrl}/bst.html?book=${encodeURIComponent(`${bookOrigin}/expired.zip`)}`, {
      waitUntil: "domcontentloaded",
    });

    await expect(page.locator(".empty-state")).toBeVisible();
    await expect(page.locator("#empty-state-message")).toContainText("returned 403", { timeout: 30_000 });
    await expect(page.locator("#empty-state-message")).toContainText("may have expired");
  });
});
