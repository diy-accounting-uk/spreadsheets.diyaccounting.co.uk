// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/spreadsheets-navigation.browser.test.js
// How a reader reaches help: the menu of every kind of page has Help, marked
// current on the help, manual and course pages; the home page and the help
// page link the guides, the course index and each course unit; and every
// link on the site to a page of the site opens.

import { test, expect } from "@playwright/test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildExampleWorkbooks } from "../../app/bin/build-example-workbooks.js";
import { UNIT_VIDEOS } from "../../app/lib/course-videos.js";
import { COURSE_UNITS } from "../../app/lib/diya-gl-course-definitions.js";
import { unitPageName } from "../../app/lib/course-pages.js";
import { startStaticServer } from "./serve.js";

const publicDir = path.join(process.cwd(), "web/spreadsheets.diyaccounting.co.uk/public");
const UNIT_PAGES = COURSE_UNITS.map((unit) => `courses/${unitPageName(unit)}`);

let server;
test.beforeAll(async () => {
  server = await startStaticServer(publicDir);
});
test.afterAll(async () => {
  await server.close();
});

const PAGES = [
  { kind: "home page", url: "index.html", current: false },
  { kind: "download page", url: "download.html", current: false },
  { kind: "knowledge base", url: "knowledge-base.html", current: false },
  { kind: "article", url: "articles/accounting-for-profit-with-marginal-costing.html", current: false },
  { kind: "product page", url: "products/self-employed.html", current: false },
  { kind: "donate page", url: "donate.html", current: false },
  { kind: "reconciliation page", url: "reconciliation/se.html", current: false },
  { kind: "help page", url: "guides/index.html", current: true },
  { kind: "manual", url: "guides/se.html", current: true },
  { kind: "course unit", url: UNIT_PAGES[0], current: true },
  { kind: "course index", url: "courses/index.html", current: true },
];

for (const { kind, url, current } of PAGES) {
  test(`the ${kind}'s menu reaches Help${current ? ", marked as the current entry" : ""}`, async ({ page }) => {
    await page.goto(`${server.baseUrl}/${url}`, { waitUntil: "load" });
    const menu = page.locator("nav.top-nav");
    const help = menu.getByRole("link", { name: "Help", exact: true });
    await expect(help).toHaveCount(1);
    await expect(menu.locator("a").last()).toHaveText("Help");
    if (current) await expect(help).toHaveAttribute("aria-current", "page");
    else await expect(help).not.toHaveAttribute("aria-current", "page");
    const [response] = await Promise.all([page.waitForResponse((r) => r.url().endsWith("/guides/index.html")), help.click()]);
    expect(response.status()).toBe(200);
    await expect(page.locator("article.help h1")).toHaveText("Help");
  });
}

// The pathnames a page links to on this site, resolved against the page.
async function siteLinks(page) {
  const hrefs = await page.locator("a[href]").evaluateAll((links) => links.map((link) => link.href));
  return hrefs.filter((href) => href.startsWith(server.baseUrl)).map((href) => new URL(href).pathname);
}

test("the home page links the guides, each product's guide, the course index and each unit", async ({ page }) => {
  await page.goto(`${server.baseUrl}/index.html`, { waitUntil: "load" });
  await expect(page.getByRole("link", { name: "step-by-step user guides" })).toHaveAttribute("href", "guides/index.html");
  for (const guide of ["bst", "se", "ltd", "taxi", "payslip"]) {
    await expect(page.locator(`.product-action a[href="guides/${guide}.html"]`)).toHaveText("Guide");
  }
  const links = await siteLinks(page);
  for (const target of ["/guides/index.html", "/courses/index.html", ...UNIT_PAGES.map((unit) => `/${unit}`)])
    expect(links).toContain(target);
  const courses = page.locator("section.courses-section li");
  await expect(courses).toHaveCount(COURSE_UNITS.length);
  for (const [index, unit] of COURSE_UNITS.entries()) {
    await expect(courses.nth(index)).toContainText(unit.title);
    await expect(courses.nth(index)).toContainText(unit.qualification.match(/AAT Level \d+/)[0]);
  }
});

test("the help page links the course index, and each unit with its full video", async ({ page }) => {
  await page.goto(`${server.baseUrl}/guides/index.html`, { waitUntil: "load" });
  const courses = page.locator("section#courses");
  await expect(courses.getByRole("heading", { name: "Courses" })).toBeVisible();
  const links = (await courses.locator("a[href]").evaluateAll((all) => all.map((link) => new URL(link.href).pathname))).sort();
  const videos = Object.values(UNIT_VIDEOS).map((video) => `/watch/${video.id}`);
  expect(links).toEqual(["/courses/index.html", ...UNIT_PAGES.map((unit) => `/${unit}`), ...videos].sort());
});

test("every link from a page of the site to a page of the site opens", async ({ page, request }) => {
  test.setTimeout(240_000);
  // The deployment writes the filled workbooks beside the pages, so they are not in the document root here.
  const deployed = fs.mkdtempSync(path.join(os.tmpdir(), "example-workbooks-"));
  const written = await buildExampleWorkbooks(path.join(deployed, "examples"));
  const deployedServer = await startStaticServer(deployed);
  const seen = new Set(["/index.html"]);
  const queue = ["/index.html"];
  const broken = [];
  while (queue.length) {
    const pathname = queue.shift();
    const source = pathname.startsWith("/examples/") ? deployedServer : server;
    const response = await request.get(`${source.baseUrl}${pathname}`);
    if (response.status() !== 200) {
      broken.push(`${pathname}: ${response.status()}`);
      continue;
    }
    if (!pathname.endsWith(".html") && !pathname.endsWith("/")) continue;
    await page.goto(`${server.baseUrl}${pathname}`, { waitUntil: "domcontentloaded" });
    for (const link of await siteLinks(page)) {
      const target = link.endsWith("/") ? `${link}index.html` : link;
      if (!seen.has(target)) {
        seen.add(target);
        queue.push(target);
      }
    }
  }
  await deployedServer.close();
  expect(broken).toEqual([]);
  expect([...seen].filter((pathname) => pathname.startsWith("/examples/")).sort()).toEqual(
    written.map((file) => `/examples/${path.basename(file)}`).sort(),
  );
  expect(seen.size).toBeGreaterThan(150);
});
