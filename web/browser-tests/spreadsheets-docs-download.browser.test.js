// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// The documentation downloads on download.html: the form lists the documents
// of docs/manifest.json, a user guide offers its web page first, every file in
// docs/ is one of its choices, and each choice's link answers.

import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { startStaticServer } from "./serve.js";

const publicDir = path.join(process.cwd(), "web/spreadsheets.diyaccounting.co.uk/public");
const docsDir = path.join(publicDir, "docs");
const manifest = JSON.parse(fs.readFileSync(path.join(docsDir, "manifest.json"), "utf8"));

let server;

test.beforeAll(async () => {
  server = await startStaticServer(publicDir);
});

test.afterAll(async () => {
  await server.close();
});

test("the document list is the manifest's, and every file in docs/ is a choice whose link answers", async ({ page, request }) => {
  const manifestResponse = page.waitForResponse((response) => response.url().endsWith("/docs/manifest.json"));
  await page.goto(`${server.baseUrl}/download.html`);
  expect((await manifestResponse).status()).toBe(200);

  const titles = page.locator("#doc-title-select option");
  await expect(titles).toHaveCount(manifest.documents.length + 1);
  expect((await titles.allTextContents()).slice(1)).toEqual(manifest.documents.map((document) => document.title));

  const offered = [];
  for (const [index, document] of manifest.documents.entries()) {
    await page.locator("#doc-title-select").selectOption(String(index));
    const formats = page.locator("#doc-format-select option");
    expect(await formats.allTextContents()).toEqual(document.files.map((file) => file.format));
    for (const [fileIndex, file] of document.files.entries()) {
      await page.locator("#doc-format-select").selectOption(String(fileIndex));
      const href = await page.locator("#doc-download-btn").getAttribute("href");
      const answer = await request.get(`${server.baseUrl}/${href}`);
      expect(answer.status(), href).toBe(200);
      const button = page.locator("#doc-download-btn");
      if (file.page) {
        expect(fileIndex, `${document.title}: the web page is the first choice`).toBe(0);
        expect(href).toBe(file.page);
        await expect(button).toHaveText("Open the web page");
        await expect(button).not.toHaveAttribute("download");
        continue;
      }
      expect(href).toBe(`docs/${encodeURIComponent(file.filename)}`);
      await expect(button).toHaveText("Download Document");
      await expect(button).toHaveAttribute("download");
      offered.push(file.filename);
    }
  }
  expect(manifest.documents.filter((document) => document.built && !document.files[0].page)).toEqual([]);
  const onDisk = fs.readdirSync(docsDir).filter((file) => file !== "manifest.json");
  expect(offered.sort()).toEqual(onDisk.sort());
});

test("a manifest that does not load leaves the form saying so", async ({ page }) => {
  await page.route(`${server.baseUrl}/docs/manifest.json`, (route) => route.fulfill({ status: 404, body: "" }));
  await page.goto(`${server.baseUrl}/download.html`);
  await expect(page.locator("#doc-title-select option")).toHaveText(["The document list did not load"]);
  await expect(page.locator("#doc-download-btn")).toHaveClass(/disabled/);
});
