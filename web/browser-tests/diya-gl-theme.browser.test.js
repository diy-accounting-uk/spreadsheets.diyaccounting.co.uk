// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-theme.browser.test.js
//
// The header's colour scheme control cycles device, light, dark, as Submit's
// does. The choice is kept in localStorage under colourScheme and applied as
// data-theme on <html> before the page paints. A blocked store falls back to
// the device setting, and the offline runner carries the same control.

import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { startStaticServer } from "./serve.js";

const publicDir = path.join(process.cwd(), "web/diya-gl.co.uk/public");
const RUNNER_PATH = path.join(process.cwd(), "target", "runners", "diya-gl-bst.html");
const PAGES = ["index.html", "bst.html", "se.html", "taxi.html", "ltd.html"];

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

const dataTheme = (page) => page.evaluate(() => document.documentElement.getAttribute("data-theme"));
const canvas = (page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);

for (const device of ["light", "dark"]) {
  test.describe(`device prefers ${device}`, () => {
    test.use({ colorScheme: device });

    test("the control cycles device, light, dark and the page follows", async ({ page }) => {
      await page.goto(`${baseUrl}/bst.html`, { waitUntil: "domcontentloaded" });
      const toggle = page.locator(".theme-toggle");
      await expect(toggle).toBeVisible();
      await expect(toggle).toHaveAttribute("aria-label", "Colour scheme: device setting. Switch to light.");
      await expect(toggle).not.toHaveAttribute("aria-pressed");
      expect(await dataTheme(page)).toBeNull();
      const deviceCanvas = await canvas(page);

      await toggle.click();
      await expect(toggle).toHaveAttribute("aria-label", "Colour scheme: light. Switch to dark.");
      await expect(toggle).toHaveAttribute("data-theme-mode", "light");
      expect(await dataTheme(page)).toBe("light");
      const lightCanvas = await canvas(page);

      await toggle.click();
      await expect(toggle).toHaveAttribute("aria-label", "Colour scheme: dark. Switch to device setting.");
      expect(await dataTheme(page)).toBe("dark");
      const darkCanvas = await canvas(page);

      expect(lightCanvas).not.toBe(darkCanvas);
      expect(deviceCanvas).toBe(device === "light" ? lightCanvas : darkCanvas);

      await toggle.click();
      expect(await dataTheme(page)).toBeNull();
      expect(await canvas(page)).toBe(deviceCanvas);
      expect(await page.evaluate(() => localStorage.getItem("colourScheme"))).toBe("device");
    });

    test("a stored dark choice is applied on load and survives a reload", async ({ page }) => {
      await page.goto(`${baseUrl}/bst.html`, { waitUntil: "domcontentloaded" });
      await page.locator(".theme-toggle").click();
      await page.locator(".theme-toggle").click();
      await page.reload({ waitUntil: "domcontentloaded" });
      expect(await dataTheme(page)).toBe("dark");
      await expect(page.locator(".theme-toggle")).toHaveAttribute("data-theme-mode", "dark");
    });
  });
}

test("with the device set to dark, the first press shows light", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto(`${baseUrl}/index.html`, { waitUntil: "domcontentloaded" });
  const darkCanvas = await canvas(page);
  await page.locator(".theme-toggle").click();
  expect(await dataTheme(page)).toBe("light");
  expect(await canvas(page)).not.toBe(darkCanvas);
});

test("every page carries one control and applies a stored dark choice before its body is parsed", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.addInitScript(() => {
    try {
      localStorage.setItem("colourScheme", "dark");
    } catch (e) {
      // the page under test shows the failure
    }
    // The attribute <html> carries when the parser first adds <body>: a page
    // that applied the choice later would paint a light frame first.
    new MutationObserver((records, observer) => {
      if (!document.body) return;
      window.__themeAtBody = document.documentElement.getAttribute("data-theme");
      observer.disconnect();
    }).observe(document, { childList: true, subtree: true });
  });
  for (const name of PAGES) {
    await page.goto(`${baseUrl}/${name}`, { waitUntil: "domcontentloaded" });
    expect(await page.evaluate(() => window.__themeAtBody), name).toBe("dark");
    await expect(page.locator(".theme-toggle"), name).toHaveCount(1);
    await expect(page.locator(".theme-toggle"), name).toHaveAttribute("data-theme-mode", "dark");
  }
});

test("a blocked store falls back to the device setting and the control still works for the page view", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new Error("blocked");
      },
    });
  });
  await page.goto(`${baseUrl}/bst.html`, { waitUntil: "domcontentloaded" });
  const toggle = page.locator(".theme-toggle");
  await expect(toggle).toHaveAttribute("data-theme-mode", "device");
  expect(await dataTheme(page)).toBeNull();
  await toggle.click();
  expect(await dataTheme(page)).toBe("light");
});

test.describe("the offline runner, opened from disk", () => {
  test.use({ colorScheme: "dark" });

  test.beforeAll(() => {
    if (!fs.existsSync(RUNNER_PATH)) throw new Error(`No runner at ${RUNNER_PATH}. Run: npm run build:runners`);
  });

  test("carries the control, and the first press under a dark device shows light", async ({ page }) => {
    await page.goto(`file://${RUNNER_PATH}`, { waitUntil: "domcontentloaded" });
    const toggle = page.locator(".theme-toggle");
    await expect(toggle).toHaveAttribute("data-theme-mode", "device");
    const darkCanvas = await canvas(page);
    await toggle.click();
    expect(await dataTheme(page)).toBe("light");
    expect(await canvas(page)).not.toBe(darkCanvas);
  });
});
