// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/spreadsheets-download-video.browser.test.js
// The DIY Accounting Submit video in the download page's Submit step, one per product with a filing.

import { test, expect } from "@playwright/test";
import path from "node:path";
import { startStaticServer } from "./serve.js";

const publicDir = path.join(process.cwd(), "web/spreadsheets.diyaccounting.co.uk/public");
const embedUrl = "https://www.youtube-nocookie.com/embed/**";

function product(id, name) {
  return `[[products]]
id = "${id}"
name = "${name}"
description = "${name} accounts"

  [[products.periods]]
  date = "2026-04-05"
  label = "5 April 2026"
  short = "Apr26"
  format = "Excel 2007"
  filename = "GB Accounts ${name} 2026-04-05 (Apr26) Excel 2007.zip"
`;
}

const catalogue = [
  `generated = "2026-11-22"\n`,
  product("Company", "Company"),
  product("SelfEmployed", "Self Employed"),
  product("TaxiDriver", "Taxi Driver"),
  product("BasicSoleTrader", "Basic Sole Trader"),
].join("\n");

let server;

test.beforeAll(async () => {
  server = await startStaticServer(publicDir);
});

test.afterAll(async () => {
  await server.close();
});

async function openPage(page, productId) {
  await page.route(`${server.baseUrl}/catalogue.toml`, (route) =>
    route.fulfill({ status: 200, contentType: "text/plain", body: catalogue }),
  );
  await page.route(embedUrl, (route) =>
    route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>video</title>" }),
  );
  await page.goto(`${server.baseUrl}/download.html?product=${productId}`);
}

test.describe("Download page Submit video", () => {
  for (const [productId, youtubeId] of [
    ["Company", "QcUw4ohqQ_I"],
    ["SelfEmployed", "Hh5cqhoh0t0"],
    ["TaxiDriver", "Hh5cqhoh0t0"],
  ]) {
    test(`${productId} loads its Submit video from the no-cookie host inside the Submit step`, async ({ page }) => {
      const embedRequest = page.waitForRequest((request) => request.url().startsWith("https://www.youtube-nocookie.com/embed/"));
      await openPage(page, productId);
      const frame = page.locator("#submit-step-download iframe.submit-step-video");
      await expect(frame).toHaveAttribute("loading", "lazy");
      await expect(frame).toHaveAttribute("title", /DIY Accounting Submit/);
      await frame.scrollIntoViewIfNeeded();
      const request = await embedRequest;
      expect(request.url()).toBe(`https://www.youtube-nocookie.com/embed/${youtubeId}?rel=0`);
    });
  }

  test("Basic Sole Trader has no Submit step and requests no video", async ({ page }) => {
    const embedRequests = [];
    page.on("request", (request) => {
      if (request.url().includes("youtube")) embedRequests.push(request.url());
    });
    await openPage(page, "BasicSoleTrader");
    await expect(page.locator("#product-title")).toHaveText("Download Basic Sole Trader");
    await expect(page.locator("#submit-step-download")).toBeHidden();
    await expect(page.locator("iframe.submit-step-video")).toHaveCount(0);
    expect(embedRequests).toEqual([]);
  });

  test("a change to a product with no filing removes the video", async ({ page }) => {
    await openPage(page, "Company");
    await expect(page.locator("#submit-step-download iframe.submit-step-video")).toHaveCount(1);
    await page.locator("#product-select").selectOption("BasicSoleTrader");
    await expect(page.locator("#submit-step-download")).toBeHidden();
    await expect(page.locator("iframe.submit-step-video")).toHaveCount(0);
    await page.locator("#product-select").selectOption("SelfEmployed");
    await expect(page.locator("#submit-step-download iframe.submit-step-video")).toHaveAttribute(
      "src",
      "https://www.youtube-nocookie.com/embed/Hh5cqhoh0t0?rel=0",
    );
  });

  for (const width of [320, 390]) {
    test(`at ${width} pixels the player is at least YouTube's 200 by 200 and stays inside the page`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await openPage(page, "Company");
      const frame = page.locator("#submit-step-download iframe.submit-step-video");
      await expect(frame).toHaveCount(1);
      const video = await frame.boundingBox();
      const step = await page.locator("#submit-step-download").boundingBox();
      expect(video.width).toBeGreaterThanOrEqual(200);
      expect(video.height).toBeGreaterThanOrEqual(200);
      expect(video.x).toBeGreaterThanOrEqual(step.x);
      expect(video.x + video.width).toBeLessThanOrEqual(step.x + step.width + 0.5);
      expect(video.x + video.width).toBeLessThanOrEqual(width);
    });
  }

  test("the download button comes before the Submit step and its video", async ({ page }) => {
    await openPage(page, "Company");
    const frame = page.locator("#submit-step-download iframe.submit-step-video");
    await expect(frame).toHaveCount(1);
    const order = await page.evaluate(() => {
      const button = document.getElementById("download-donate-btn");
      const video = document.querySelector("#submit-step-download iframe.submit-step-video");
      return Boolean(button.compareDocumentPosition(video) & Node.DOCUMENT_POSITION_FOLLOWING);
    });
    expect(order).toBe(true);
  });
});
