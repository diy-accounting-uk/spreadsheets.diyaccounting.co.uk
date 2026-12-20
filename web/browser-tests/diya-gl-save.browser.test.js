// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-save.browser.test.js — the save rung, in the browser.
//
// save-probe.html loads the SP Sixty Driving BST book through the bundled
// engine and wires two buttons to save.js, the same module the DIYA-GL page's
// save controls call. This test clicks each button and proves the download
// it triggers is well-formed: unzip or parse the bytes the page reports and
// check the book's own details came through.

import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import JSZip from "jszip";
import { parse as parseTOML } from "smol-toml";
import { startStaticServer } from "./serve.js";
import { downloadFromBookTab } from "./diya-gl-views.js";

const ROOT = process.cwd();
const PUBLIC_DIR = path.join(ROOT, "web/diya-gl.co.uk/public");
const BUNDLE = path.join(PUBLIC_DIR, "engine/diya-gl-engine.js");

test.describe("books save — the browser save path produces a well-formed download", () => {
  test.beforeAll(() => {
    if (!fs.existsSync(BUNDLE)) {
      throw new Error(`No bundle at ${BUNDLE}. Run: npm run build:diya-gl-bundle`);
    }
  });

  test("clicking save downloads the diya-gl zip, carrying the book's own details", async ({ page }) => {
    const { baseUrl, close } = await startStaticServer(
      PUBLIC_DIR,
      path.join(process.cwd(), "infra/main/resources/diya-gl-security-headers.json"),
    );
    const consoleErrors = [];
    page.on("pageerror", (error) => consoleErrors.push(String(error)));
    let download = null;
    page.on("download", (d) => (download = d));

    try {
      await page.goto(`${baseUrl}/save-probe.html`, { waitUntil: "domcontentloaded" });
      await page.waitForSelector("#save-diya-gl-btn:not([disabled])", { timeout: 30_000 });

      await page.click("#save-diya-gl-btn");
      await page.waitForFunction(() => document.body.dataset.saveState === "done" || document.body.dataset.saveState === "failed", null, {
        timeout: 60_000,
      });

      const result = await page.evaluate(() => window.__DIYA_SAVE_RESULT__);
      expect(consoleErrors, "the save probe raised no uncaught error").toEqual([]);
      expect(result.error ?? null, "the save ran to completion").toBeNull();
      expect(result.ok).toBe(true);
      expect(result.format).toBe("diya-gl-zip");
      expect(result.filename).toMatch(/\.zip$/);
      expect(result.mimeType).toBe("application/zip");

      // The real download code path ran: Blob, anchor, click.
      expect(download, "the anchor's synthetic click triggered a real browser download").not.toBeNull();
      if (download) expect(download.suggestedFilename()).toBe(result.filename);

      const bytes = Buffer.from(result.base64, "base64");
      const zip = await JSZip.loadAsync(bytes);
      expect(Object.keys(zip.files).sort()).toEqual(["book.toml", "lines.jsonl", "report.json"]);

      const bookToml = parseTOML(await zip.file("book.toml").async("string"));
      expect(bookToml.entityInformation.organizationIdentifier, "the book's own organisation name is written").toBe("SP Sixty Driving");

      const linesJsonl = await zip.file("lines.jsonl").async("string");
      expect(linesJsonl.trim().split("\n").length, "the book's own lines are written").toBeGreaterThan(0);
    } finally {
      await close();
    }
  });

  test("clicking save JSON downloads the diya-gl document, carrying the book's own details", async ({ page }) => {
    const { baseUrl, close } = await startStaticServer(
      PUBLIC_DIR,
      path.join(process.cwd(), "infra/main/resources/diya-gl-security-headers.json"),
    );
    try {
      await page.goto(`${baseUrl}/save-probe.html`, { waitUntil: "domcontentloaded" });
      await page.waitForSelector("#save-json-btn:not([disabled])", { timeout: 30_000 });

      await page.click("#save-json-btn");
      await page.waitForFunction(() => document.body.dataset.saveState === "done" || document.body.dataset.saveState === "failed", null, {
        timeout: 60_000,
      });

      const result = await page.evaluate(() => window.__DIYA_SAVE_RESULT__);
      expect(result.error ?? null).toBeNull();
      expect(result.ok).toBe(true);
      expect(result.format).toBe("json");
      expect(result.filename).toMatch(/\.json$/);
      expect(result.mimeType).toBe("application/json");

      const bytes = Buffer.from(result.base64, "base64");
      const document = JSON.parse(bytes.toString("utf-8"));
      expect(document.format).toBe("diya-gl");
      expect(document.version).toBe(1);
      expect(document.product).toBe("bst");
      expect(document.book.entityInformation.organizationIdentifier).toBe("SP Sixty Driving");
      expect(document.lines.length).toBeGreaterThan(0);
    } finally {
      await close();
    }
  });

  test("the Book tab's spreadsheet package holds the Company workbooks", async ({ page }) => {
    const { baseUrl, close } = await startStaticServer(
      PUBLIC_DIR,
      path.join(process.cwd(), "infra/main/resources/diya-gl-security-headers.json"),
    );
    try {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`${baseUrl}/ltd.html?example=ltd-scenario-full`, { waitUntil: "domcontentloaded" });
      await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });

      const download = await downloadFromBookTab(page, "Spreadsheet package (.zip)");

      expect(download.suggestedFilename()).toMatch(/\.zip$/);
      const stream = await download.createReadStream();
      const chunks = [];
      for await (const chunk of stream) chunks.push(chunk);
      const zip = await JSZip.loadAsync(Buffer.concat(chunks));
      const workbooks = Object.keys(zip.files).filter((name) => name.endsWith(".xlsx"));
      expect(workbooks.length, "the package holds more than one workbook").toBeGreaterThan(1);
      for (const name of workbooks) {
        const workbook = await JSZip.loadAsync(await zip.file(name).async("uint8array"));
        expect(workbook.file("xl/workbook.xml"), `${name} is a workbook`).not.toBeNull();
      }
      const hub = await JSZip.loadAsync(
        await zip.file(workbooks.find((name) => /accounts/i.test(name)) ?? workbooks[0]).async("uint8array"),
      );
      const sheetNames = (await hub.file("xl/workbook.xml").async("string")).match(/<sheet [^>]*name="[^"]+"/g) ?? [];
      expect(sheetNames.join(" ")).toMatch(/TrialBalance|CT600|CorporationTax/);
    } finally {
      await close();
    }
  });

  test("a book saved as a file and opened again is kept as a book of its own, and the first stays listed", async ({ page }) => {
    const { baseUrl, close } = await startStaticServer(
      PUBLIC_DIR,
      path.join(process.cwd(), "infra/main/resources/diya-gl-security-headers.json"),
    );
    const names = () => page.locator(".saved-books .saved-book-name").allTextContents();
    try {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`${baseUrl}/bst.html`, { waitUntil: "domcontentloaded" });
      await page.getByRole("button", { name: "Start a new book" }).click();
      await page.locator("#new-book-name").fill("Acorn Trading");
      await page.locator("#new-book-year-end").fill("2026-03-31");
      await page.getByRole("button", { name: "Create book" }).click();
      await expect(page.locator("#app-title")).toContainText("Acorn Trading", { timeout: 30_000 });

      const download = await downloadFromBookTab(page, "DIYA-GL book (.zip)");
      const stream = await download.createReadStream();
      const chunks = [];
      for await (const chunk of stream) chunks.push(chunk);

      await page.goto(`${baseUrl}/bst.html`, { waitUntil: "domcontentloaded" });
      await expect.poll(names, { timeout: 10_000 }).toEqual(["Acorn Trading"]);
      await page.locator("#file-picker").setInputFiles({
        name: download.suggestedFilename(),
        mimeType: "application/zip",
        buffer: Buffer.concat(chunks),
      });
      await expect(page.locator("#app-title")).toContainText("Acorn Trading", { timeout: 30_000 });

      await page.goto(`${baseUrl}/bst.html`, { waitUntil: "domcontentloaded" });
      await expect.poll(names, { timeout: 10_000 }).toEqual(["Acorn Trading", "Acorn Trading"]);
    } finally {
      await close();
    }
  });
});
