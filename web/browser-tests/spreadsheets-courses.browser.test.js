// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/spreadsheets-courses.browser.test.js
// Opens each bookkeeping course unit page under the production security headers.

import { test, expect } from "@playwright/test";
import path from "node:path";
import { COURSE_UNITS } from "../../app/lib/diya-gl-course-definitions.js";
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
