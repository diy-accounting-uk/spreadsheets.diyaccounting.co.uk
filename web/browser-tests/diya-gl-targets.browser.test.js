// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-targets.browser.test.js
//
// Two sizes that a pointer or a keyboard needs: every footer link is a target
// of 24px or more, and a control that takes focus scrolls clear of the sticky
// header and tab strip.

import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import path from "node:path";
import { startStaticServer } from "./serve.js";

const publicDir = path.join(process.cwd(), "web/diya-gl.co.uk/public");
const PAGES = ["index.html", "bst.html", "se.html", "taxi.html", "ltd.html"];
const WIDTHS = [1440, 390, 320];
const MINIMUM_TARGET = 24;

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

for (const width of WIDTHS) {
  for (const file of PAGES) {
    test(`${file} at ${width}: every footer link is a target of ${MINIMUM_TARGET}px or more`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(`${baseUrl}/${file}`, { waitUntil: "domcontentloaded" });
      const links = page.locator(".app-footer a");
      await expect(links.first()).toBeVisible();
      const boxes = await links.evaluateAll((nodes) =>
        nodes.map((node) => {
          const { width: linkWidth, height } = node.getBoundingClientRect();
          return { text: node.textContent, width: linkWidth, height };
        }),
      );
      expect(boxes.length).toBeGreaterThanOrEqual(4);
      for (const box of boxes) {
        expect(box.height, box.text).toBeGreaterThanOrEqual(MINIMUM_TARGET);
        expect(box.width, box.text).toBeGreaterThanOrEqual(MINIMUM_TARGET);
      }
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, "the page does not scroll sideways").toBeLessThanOrEqual(0);
    });
  }

  for (const [view, landmark] of Object.entries({ book: "#view-root h2", year: "#view-root button" })) {
    test(`at ${width}, a control of the ${view} view that takes focus from below stops clear of the sticky bars`, async ({ page }) => {
      await page.setViewportSize({ width, height: 700 });
      await page.goto(`${baseUrl}/bst.html?example=bst-scenario-basic&view=${view}`, { waitUntil: "domcontentloaded" });
      await expect(page.locator("#sheet-tabs")).toBeVisible({ timeout: 30_000 });
      await expect(page.locator(landmark).first()).toBeAttached();

      const measured = await page.evaluate(() => {
        // A phone's view groups scroll away with the page, so only the bars that stay count.
        const bars = [...document.querySelectorAll(".app-topbar, .sheet-tabs, .year-summary-sticky")].filter(
          (bar) => bar.checkVisibility() && getComputedStyle(bar).position === "sticky",
        );
        const controls = [...document.querySelectorAll("#view-root :is(a[href], button, input, select, summary)")]
          .filter((node) => node.checkVisibility() && !node.disabled)
          .reverse();
        window.scrollTo(0, document.documentElement.scrollHeight);
        const covered = [];
        let scrolledUp = 0;
        for (const control of controls) {
          const before = window.scrollY;
          control.focus();
          if (window.scrollY < before) scrolledUp++;
          const barsBottom = Math.max(...bars.map((bar) => bar.getBoundingClientRect().bottom));
          if (control.getBoundingClientRect().top < barsBottom) covered.push(control.textContent.trim() || control.id);
        }
        return {
          padding: parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop),
          barsHeight: bars.reduce((sum, bar) => sum + bar.offsetHeight, 0),
          covered,
          scrolledUp,
        };
      });
      expect(measured.scrolledUp, "focus moved the page up at least once").toBeGreaterThan(0);
      expect(measured.covered, "controls behind the bars").toEqual([]);
      expect(measured.padding, "the scroll padding holds every bar").toBeGreaterThanOrEqual(measured.barsHeight);
    });
  }
}

for (const colorScheme of ["light", "dark"]) {
  test(`the footer passes axe-core in the ${colorScheme} scheme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    for (const file of PAGES) {
      await page.goto(`${baseUrl}/${file}`, { waitUntil: "domcontentloaded" });
      const { violations } = await new AxeBuilder({ page })
        .include(".app-footer")
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(
        violations.map((violation) => violation.id),
        file,
      ).toEqual([]);
    }
  });
}
