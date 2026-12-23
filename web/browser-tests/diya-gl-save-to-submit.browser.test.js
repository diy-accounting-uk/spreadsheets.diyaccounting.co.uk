// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-save-to-submit.browser.test.js
//
// diya-gl.co.uk keeps one book and offers no sign-in. Every way to save it, a download included,
// opens the same product's page under DIY Accounting Submit's /accounting/ with the whole book in
// the link's fragment. A book over the link's cap is downloaded, and the page says where to open
// the file.

import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { createHash } from "node:crypto";
import path from "node:path";
import { startEmbeddedServer, startStaticServer } from "./serve.js";
import { signInToSubmit } from "./submit-session.js";
import { captureOpenedWindows, openedBy, readSaveLink } from "./diya-gl-views.js";
import { readBookSource, writeBookJson } from "../../app/lib/diya-gl-interchange.js";
import { loadDiyaGlData } from "../../app/lib/diya-gl-loader.js";

const publicDir = path.join(process.cwd(), "web/diya-gl.co.uk/public");
const SUBMIT = "https://submit.diyaccounting.co.uk";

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

test.beforeEach(async ({ page }) => {
  await captureOpenedWindows(page);
  await page.addInitScript(() => localStorage.setItem("consent.analytics", "declined"));
  await page.setViewportSize({ width: 1440, height: 900 });
});

function exampleJson(example) {
  const { book, lines } = loadDiyaGlData(path.join(process.cwd(), "examples", example));
  return writeBookJson(book, lines);
}

async function openBook(page, product, json, name) {
  await page.goto(`${baseUrl}/${product}.html`, { waitUntil: "domcontentloaded" });
  await page.locator("#file-picker").setInputFiles({ name: "book.json", mimeType: "application/json", buffer: Buffer.from(json, "utf8") });
  await expect(page.locator("#app-title")).toContainText(name, { timeout: 30_000 });
  await page.locator('.tab-btn[data-view="book"]').click();
}

test.describe("saving a book from diya-gl.co.uk", () => {
  test("Save on DIY Accounting Submit opens the book under /accounting/ with its id and every line", async ({ page }) => {
    const json = exampleJson("brickwork-pro/se-vat");
    await openBook(page, "se", json, "BrickWork Pro Trading");
    const { url, carried } = readSaveLink(
      await openedBy(page, () => page.getByRole("button", { name: "Save on DIY Accounting Submit" }).click()),
    );
    expect(url.origin + url.pathname + url.search).toBe(`${SUBMIT}/accounting/se.html`);
    expect(carried.product).toBe("se");
    expect(carried.book).toEqual(JSON.parse(json));
    const [kept] = await page.evaluate(() => window.DiyaGlAutosave.listBooks());
    expect(carried.bookId).toBe(kept.bookId);
    const reopened = await readBookSource(Buffer.from(JSON.stringify(carried.book), "utf8"), "book.json");
    expect(reopened.lines).toHaveLength(162);
  });

  for (const [button, value] of [
    ["DIYA-GL book (.zip)", "book"],
    ["Spreadsheet package (.zip)", "package"],
  ]) {
    test(`the ${button} download is a link that starts it on Submit`, async ({ page }) => {
      await openBook(page, "se", exampleJson("brickwork-pro/se-vat"), "BrickWork Pro Trading");
      const downloads = page.locator("#view-root .book-downloads");
      await expect(downloads.getByRole("button")).toHaveText(["DIYA-GL book (.zip)", "Spreadsheet package (.zip)"]);
      await expect(downloads).toContainText("DIY Accounting Submit makes the download, after you sign in.");
      const { url, carried } = readSaveLink(
        await openedBy(page, () => downloads.getByRole("button", { name: button, exact: true }).click()),
      );
      expect(url.origin + url.pathname + url.search).toBe(`${SUBMIT}/accounting/se.html?download=${value}`);
      expect(carried.book.lines).toHaveLength(162);
    });
  }

  test("a changed example with no file of its own is carried as it now is", async ({ page }) => {
    await page.goto(`${baseUrl}/se.html?example=se-brickwork-pro-vat&view=business-details`, { waitUntil: "domcontentloaded" });
    const name = page.locator('[data-book-field="organizationIdentifier"]');
    await expect(name).toHaveValue("BrickWork Pro Trading", { timeout: 30_000 });
    await name.fill("Marlow Brickwork");
    await name.press("Enter");
    await expect(page.locator("#app-title")).toContainText("Marlow Brickwork");
    await page.locator('.tab-btn[data-view="book"]').click();
    const { carried } = readSaveLink(
      await openedBy(page, () => page.getByRole("button", { name: "Save on DIY Accounting Submit" }).click()),
    );
    expect(carried.book.book.entityInformation.organizationIdentifier).toBe("Marlow Brickwork");
  });

  // Details that hardly compress, so the link grows with the book: no example book is this big.
  function bigBookJson(linkLength) {
    const document = JSON.parse(exampleJson("brickwork-pro/se-vat"));
    const perLine = Math.ceil((linkLength * 0.75) / document.lines.length);
    document.lines.forEach((line, index) => {
      line.detailComment = Array.from({ length: Math.ceil(perLine / 32) }, (_, part) =>
        createHash("sha256").update(`${index} ${part}`).digest("base64"),
      )
        .join(" ")
        .slice(0, Math.ceil(perLine * 1.3));
    });
    return JSON.stringify(document);
  }

  for (const signedIn of [true, false]) {
    test(`a book far over the cap of a filing link crosses from diya-gl.co.uk to Submit's origin, the person signed ${signedIn ? "in" : "out"}`, async ({
      browser,
    }) => {
      test.setTimeout(120_000);
      const submit = await startEmbeddedServer();
      const submitOrigin = submit.baseUrl.replace("127.0.0.1", "localhost");
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      if (signedIn) await signInToSubmit(context);
      await context.addInitScript((origin) => {
        window.DIYA_GL_SUBMIT_TEST_ORIGIN = origin;
      }, submitOrigin);
      const page = await context.newPage();
      const json = bigBookJson(900_000);
      await openBook(page, "se", json, "BrickWork Pro Trading");
      const sent = await page.evaluate(async () => {
        const handoff = window.DiyaGlSubmitHandoff;
        const artifact = await window.DiyaGlPage.buildArtifact("json");
        const book = JSON.parse(new TextDecoder().decode(artifact.bytes));
        const data = await handoff.deflateToBase64Url({ product: "se", book, bookId: window.DiyaGlPage.bookId });
        return { length: data.length, bookId: window.DiyaGlPage.bookId, formLink: handoff.MAX_ENCODED_LENGTH };
      });
      expect(sent.length).toBeGreaterThan(800_000);
      expect(sent.length).toBeLessThanOrEqual(1_000_000);
      expect(sent.formLink).toBe(32_768);

      const [opened] = await Promise.all([
        context.waitForEvent("page"),
        page.getByRole("button", { name: "Save on DIY Accounting Submit" }).click(),
      ]);
      expect(new URL(page.url()).origin).not.toBe(submitOrigin);
      if (signedIn) await expect(opened.locator("#app-title")).toContainText("BrickWork Pro Trading", { timeout: 60_000 });
      else await expect(opened.locator("#signedOutPanel")).toBeVisible({ timeout: 60_000 });
      const shownAt = signedIn ? "&view=year&month=2025-04" : "";
      await expect(opened).toHaveURL(`${submitOrigin}/accounting/se.html?open=${sent.bookId}${shownAt}`);
      const kept = await opened.evaluate((bookId) => window.DiyaGlAutosave.loadBook(bookId), sent.bookId);
      const details = (lines) => lines.map((line) => [line.entryNumber, line.detailComment]).sort();
      expect(details(kept.lines)).toEqual(details(JSON.parse(json).lines));
      await context.close();
      await submit.close();
    });
  }

  test("a book over the link's cap is downloaded, and the page says where to open the file", async ({ page }) => {
    await openBook(page, "se", bigBookJson(1_200_000), "BrickWork Pro Trading");
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Save on DIY Accounting Submit" }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/\.zip$/);
    const toast = page.locator("#toast");
    await expect(toast).toContainText(
      "This book is too big for a link, so it is downloaded. Open the file under Accounting on DIY Accounting Submit.",
    );
    expect(await openedBy(page, () => toast.getByRole("button", { name: "Open Accounting" }).click())).toBe(`${SUBMIT}/accounting/`);
  });

  test("no page offers a sign-in, and the Book tab passes axe at 1440, 390 and 320 wide in both schemes", async ({ page }) => {
    test.setTimeout(180_000);
    for (const colorScheme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme });
      await openBook(page, "se", exampleJson("brickwork-pro/se-vat"), "BrickWork Pro Trading");
      await expect(page.getByRole("button", { name: /^Sign in/ })).toHaveCount(0);
      await expect(page.locator("#book-account")).toHaveCount(0);
      for (const width of [1440, 390, 320]) {
        await page.setViewportSize({ width, height: 900 });
        const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
        expect(results.violations.map((v) => `${colorScheme} ${width}: ${v.id} ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow, `${colorScheme} ${width}: the page does not scroll sideways`).toBeLessThanOrEqual(0);
        await page.screenshot({
          path: path.join(process.cwd(), "reports/screenshots", `diya-gl-save-to-submit-${colorScheme}-${width}.png`),
          fullPage: true,
        });
      }
      await page.setViewportSize({ width: 1440, height: 900 });
    }
  });
});
