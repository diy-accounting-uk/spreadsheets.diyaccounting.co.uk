// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/spreadsheets-courses.browser.test.js
// Opens each bookkeeping course unit page under the production security headers,
// and plays a lesson's video in its place.

import { test, expect } from "@playwright/test";
import path from "node:path";
import { COURSE_UNITS } from "../../app/lib/diya-gl-course-definitions.js";
import { LESSON_VIDEOS, UNIT_VIDEOS } from "../../app/lib/course-videos.js";
import { lessonsOf, unitPageName } from "../../app/lib/course-pages.js";
import { startStaticServer } from "./serve.js";

const publicDir = path.join(process.cwd(), "web/spreadsheets.diyaccounting.co.uk/public");

let server;
test.beforeAll(async () => {
  server = await startStaticServer(publicDir);
});
test.afterAll(async () => {
  await server.close();
});

for (const unit of COURSE_UNITS) {
  for (const width of [1440, 390]) {
    test(`${unit.code} course page opens at ${width}px with its lessons, the AAT mapping line and no horizontal scroll`, async ({
      page,
    }) => {
      const errors = [];
      page.on("pageerror", (error) => errors.push(String(error)));
      page.on("console", (message) => {
        if (message.type() === "error") errors.push(message.text());
      });
      await page.setViewportSize({ width, height: 900 });
      const response = await page.goto(`${server.baseUrl}/courses/${unitPageName(unit)}`, { waitUntil: "load" });
      expect(response.status()).toBe(200);

      await expect(page.locator("article.course h1")).toHaveText(unit.title);
      await expect(page.locator(".course-mapping")).toContainText("Mapped to AAT learning outcomes.");
      await expect(page.locator(".course-mapping")).toContainText("AAT has not written or approved this course");
      await expect(page.locator(".course-units [aria-current=page]")).toContainText(unit.code);
      await expect(page.locator(".course-units a")).toHaveCount(COURSE_UNITS.length - 1);

      const lessons = lessonsOf(unit);
      await expect(page.locator("section.course-lesson")).toHaveCount(lessons.length);
      for (const lesson of lessons) {
        const section = page.locator(`section#${lesson.id}`);
        await expect(section.locator("h2")).toHaveText(`Learning outcome ${lesson.course.outcome}: ${lesson.title}`);
        await expect(section.locator("ol.course-entries > li")).toHaveCount(lesson.steps[0].entries.length);
      }

      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
      expect(errors).toEqual([]);
    });
  }
}

const VIDEO_HOSTS = /(youtube|youtube-nocookie|ytimg|googlevideo)\./;

// Answers YouTube's player itself, and lists the addresses the page asks YouTube for.
async function stubPlayer(page) {
  const asked = [];
  await page.route(VIDEO_HOSTS, (route) => {
    asked.push(route.request().url());
    return route.fulfill({ contentType: "text/html", body: "<!doctype html><title>Player</title>" });
  });
  return asked;
}

for (const unit of COURSE_UNITS) {
  test(`${unit.code}: every lesson has its video, and nothing loads from YouTube before a press`, async ({ page }) => {
    const asked = await stubPlayer(page);
    const problems = [];
    page.on("console", (message) => {
      if (message.type() === "error") problems.push(message.text());
    });
    await page.goto(`${server.baseUrl}/courses/${unitPageName(unit)}`, { waitUntil: "networkidle" });
    const lessons = lessonsOf(unit);
    await expect(page.locator(".course-video")).toHaveCount(lessons.length);
    for (const lesson of lessons) {
      const section = page.locator(`section#${lesson.id}`);
      const button = section.getByRole("button", { name: `Play the video: ${lesson.title}` });
      await button.scrollIntoViewIfNeeded();
      await expect(button).toBeVisible();
      const full = await section.getByRole("link", { name: `Watch the full ${unit.title} video` }).getAttribute("href");
      expect(full.split("?")[0]).toBe(`https://submit.diyaccounting.co.uk/watch/${UNIT_VIDEOS[unit.id].id}`);
    }
    await expect(page.locator("iframe")).toHaveCount(0);
    expect(asked).toEqual([]);

    for (const lesson of lessons) {
      const section = page.locator(`section#${lesson.id}`);
      const { youtubeId, title } = LESSON_VIDEOS[lesson.id];
      const address = `https://www.youtube-nocookie.com/embed/${youtubeId}?rel=0&autoplay=1`;
      const loaded = page.waitForRequest(address);
      await section.getByRole("button").click();
      await loaded;
      await expect(section.locator("iframe")).toHaveAttribute("title", title);
      await expect(section.locator("iframe")).toBeFocused();
      await expect(page.locator("iframe")).toHaveCount(1);
    }
    expect(asked).toHaveLength(lessons.length);
    expect(problems).toEqual([]);
  });
}

test("a press by keyboard plays the video, and the player keeps the panel's size at each width", async ({ page }) => {
  await stubPlayer(page);
  for (const [width, least] of [
    [1440, 560],
    [390, 300],
  ]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${server.baseUrl}/courses/${unitPageName(COURSE_UNITS[0])}`, { waitUntil: "load" });
    const box = page.locator(".course-video").first();
    const size = async () => {
      const { width, height } = await box.boundingBox();
      return { width, height };
    };
    const before = await size();
    await box.getByRole("button").focus();
    await page.keyboard.press("Enter");
    await expect(box.locator("iframe")).toBeVisible();
    expect(await size()).toEqual(before);
    expect(before.width).toBeGreaterThanOrEqual(least);
    expect(before.height).toBeGreaterThanOrEqual(200);
  }
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("a lesson shows one link, to the unit's full video, in the panel's place", async ({ page }) => {
    const [unit] = COURSE_UNITS;
    await page.goto(`${server.baseUrl}/courses/${unitPageName(unit)}`, { waitUntil: "load" });
    for (const lesson of lessonsOf(unit)) {
      const links = page.locator(`section#${lesson.id}`).getByRole("link", { name: /video/ });
      await expect(links).toHaveCount(1);
      await expect(links).toHaveText(`Watch the full ${unit.title} video`);
      await expect(links).toHaveAttribute("href", `https://submit.diyaccounting.co.uk/watch/${UNIT_VIDEOS[unit.id].id}`);
    }
    const { height } = await page.locator(".course-video").first().boundingBox();
    expect(height).toBeGreaterThanOrEqual(200);
  });
});
