// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-submit-styles.browser.test.js
//
// The DIYA-GL pages in DIY Accounting Submit's design tokens: every view of
// every product passes axe and keeps each field's edge at 3:1 in both colour
// schemes, the focus ring is drawn, the fonts load from the site itself under
// its security headers, and under /accounting/ the tokens Submit serves
// replace the page's own copy.

import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import path from "node:path";
import { startEmbeddedServer, startStaticServer } from "./serve.js";
import { signInToSubmit } from "./submit-session.js";
import { waitForSettledToast } from "./settled-toast.js";
import { waitForRenderSettled } from "./render-settled.js";
import { openView } from "./diya-gl-views.js";

const PUBLIC_DIR = path.join(process.cwd(), "web/diya-gl.co.uk/public");
const EXAMPLES = { bst: "bst-scenario-basic", se: "se-scenario-advanced", taxi: "taxi-scenario-basic", ltd: "ltd-scenario-full" };

let site;
let embedded;

test.beforeAll(async () => {
  site = await startStaticServer(PUBLIC_DIR, path.join(process.cwd(), "infra/main/resources/diya-gl-security-headers.json"));
  embedded = await startEmbeddedServer();
});

test.afterAll(async () => {
  await site.close();
  await embedded.close();
});

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("consent.analytics", "declined"));
  await page.route("https://www.googletagmanager.com/**", (route) => route.abort());
});

// Every bordered field in the view whose edge is under 3:1 against its own fill or against what
// is behind it. A canvas pixel gives each colour in sRGB, whatever form the style reports it in.
function weakFieldEdges(page) {
  return page.evaluate(() => {
    const context = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true });
    const painted = (colours) => {
      context.clearRect(0, 0, 1, 1);
      for (const colour of colours) {
        context.fillStyle = colour;
        context.fillRect(0, 0, 1, 1);
      }
      return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
    };
    const luminance = (rgb) => {
      const [r, g, b] = rgb.map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const ratio = (a, b) => {
      const [darker, lighter] = [luminance(a), luminance(b)].sort((x, y) => x - y);
      return (lighter + 0.05) / (darker + 0.05);
    };
    const fills = (element) => {
      const under = [];
      for (let node = element; node; node = node.parentElement) under.unshift(getComputedStyle(node).backgroundColor);
      return under;
    };
    const weak = [];
    for (const field of document.querySelectorAll("#app input, #app select, #app textarea")) {
      const style = getComputedStyle(field);
      const drawn = parseFloat(style.borderTopWidth) >= 2 && field.checkVisibility() && !field.disabled && !field.readOnly;
      if (!drawn) continue;
      const behind = fills(field.parentElement);
      const edge = painted([...behind, style.borderTopColor]);
      const lowest = Math.min(ratio(edge, painted(behind)), ratio(edge, painted(fills(field))));
      if (lowest < 3) weak.push(`${field.id || field.className || field.name}: ${lowest.toFixed(2)}`);
    }
    return weak;
  });
}

for (const colorScheme of ["light", "dark"]) {
  for (const [product, example] of Object.entries(EXAMPLES)) {
    test(`every ${product} view passes axe and keeps its fields' edges at 3:1, ${colorScheme}`, async ({ page }) => {
      test.setTimeout(300_000);
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`${site.baseUrl}/${product}.html?example=${example}`, { waitUntil: "domcontentloaded" });
      await expect(page.locator(".year-table-scroll").first()).toBeVisible({ timeout: 60_000 });
      const views = await page.locator(".tab-btn[data-view]").evaluateAll((tabs) => tabs.map((tab) => tab.dataset.view));
      expect(views.length).toBeGreaterThan(5);
      const faults = [];
      for (const view of views) {
        await openView(page, view);
        await waitForRenderSettled(page);
        await waitForSettledToast(page);
        const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
        faults.push(...violations.map((v) => `${view}: ${v.id} ${v.nodes.map((node) => node.target).join(" ")}`));
        faults.push(...(await weakFieldEdges(page)).map((edge) => `${view}: edge of ${edge}`));
      }
      expect(faults).toEqual([]);
    });
  }
}

test("the figures' font loads from the site itself under its security headers", async ({ page }) => {
  const refused = [];
  page.on("console", (message) => {
    if (/Content Security Policy/i.test(message.text())) refused.push(message.text());
  });
  const font = page.waitForResponse((response) => response.url().endsWith("/fonts/atkinson-hyperlegible-latin-400-normal.woff2"));
  await page.goto(`${site.baseUrl}/bst.html?example=${EXAMPLES.bst}`, { waitUntil: "domcontentloaded" });
  const response = await font;
  expect(response.status()).toBe(200);
  expect(new URL(response.url()).origin).toBe(site.baseUrl);
  await expect(page.locator(".year-table-scroll").first()).toBeVisible({ timeout: 60_000 });
  await expect
    .poll(() => page.evaluate(() => [...document.fonts].filter((face) => face.status === "loaded").map((face) => face.family)))
    .toContain("Atkinson Hyperlegible");
  expect(refused).toEqual([]);
});

test("a focused control wears Submit's yellow and ink ring", async ({ page }) => {
  await page.goto(`${site.baseUrl}/bst.html`, { waitUntil: "domcontentloaded" });
  await page.locator(".theme-toggle").focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(page.locator(".theme-toggle")).toBeFocused();
  await expect(page.locator(".theme-toggle")).toHaveCSS("box-shadow", "rgb(255, 221, 0) 0px 0px 0px 3px, rgb(11, 12, 12) 0px 0px 0px 5px");

  await page.goto(`${site.baseUrl}/bst.html?example=${EXAMPLES.bst}`, { waitUntil: "domcontentloaded" });
  await expect(page.locator(".year-table-scroll").first()).toBeVisible({ timeout: 60_000 });
  await page.locator('.tab-btn[data-view="book"]').focus();
  await page.keyboard.press("Shift+Tab");
  await expect(page.locator('.tab-btn[data-view="checks"]')).toHaveCSS(
    "box-shadow",
    "rgb(11, 12, 12) 0px 0px 0px 2px inset, rgb(255, 221, 0) 0px 0px 0px 5px inset",
  );
});

test("under /accounting/ the app takes the tokens Submit serves, and its own copy fills in the rest", async ({ page }) => {
  const submitSheet = await (await page.request.get(`${embedded.baseUrl}/submit.css`)).text();
  const [, submitBrand] = submitSheet.match(/--c-brand: (#[0-9a-f]{6})/);
  await signInToSubmit(page);
  await page.goto(`${embedded.accountingUrl}/se.html?example=se-brickwork-pro-vat&view=book`, { waitUntil: "load" });
  await expect(page.locator("#view-root .book-downloads")).toBeVisible({ timeout: 30_000 });
  const tokens = await page.evaluate(() => {
    const root = getComputedStyle(document.documentElement);
    return { rule: root.getPropertyValue("--rule").trim(), error: root.getPropertyValue("--correction").trim() };
  });
  expect(tokens).toEqual({ rule: submitBrand, error: "#b42318" });
});
