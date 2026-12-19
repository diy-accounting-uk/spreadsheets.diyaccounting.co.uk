// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "fs";
import { resolve, dirname, join } from "path";
import { fileURLToPath } from "url";

import { COURSE_UNITS, COURSE_LESSONS } from "../lib/diya-gl-course-definitions.js";
import { COURSE_DIR, SIDECAR_FILE, courseFiles, manualAnchorTitles, unitPageName, lessonsOf, unitLevel } from "../lib/course-pages.js";
import { stepBookUrls } from "../bin/build-course-pages.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const PUBLIC_DIR = resolve(ROOT, "web", "spreadsheets.diyaccounting.co.uk", "public");
const COURSES = join(PUBLIC_DIR, COURSE_DIR);

const read = (name) => readFileSync(join(COURSES, name), "utf8");
const sidecar = JSON.parse(read(SIDECAR_FILE));

describe("course pages build", () => {
  it("the committed pages and sidecar are what the build writes from the lesson definitions", () => {
    for (const file of courseFiles(manualAnchorTitles(PUBLIC_DIR), stepBookUrls())) {
      expect(readFileSync(join(PUBLIC_DIR, file.path), "utf8"), `${file.path} is out of date: run npm run build:course-pages`).toBe(
        file.content,
      );
    }
  });

  it("writes one page per unit, named by the unit code, and the course index, and nothing else", () => {
    const pages = readdirSync(COURSES).filter((name) => name.endsWith(".html"));
    expect(pages.sort()).toEqual(["h-618-3583.html", "index.html", "k-618-3584.html", "r-618-3580.html", "y-618-3581.html"]);
    expect([...COURSE_UNITS.map(unitPageName), "index.html"].sort()).toEqual(pages);
  });

  it("writes one sidecar record per lesson, 23 in all, in the manual sidecar shape", () => {
    expect(sidecar.sections).toHaveLength(23);
    expect(sidecar.sections.map((section) => section.anchor)).toEqual(
      COURSE_LESSONS.map((lesson) => lesson.id).sort((a, b) => order(a) - order(b)),
    );
    for (const section of sidecar.sections) {
      for (const key of ["anchor", "url", "title", "level", "text", "sheets", "cells", "references", "videos"])
        expect(section).toHaveProperty(key);
      for (const key of ["unit", "outcome", "ladderStep", "anchors", "tools"]) expect(section).toHaveProperty(key);
      expect(section.url).toMatch(
        new RegExp(`^https://spreadsheets\\.diyaccounting\\.co\\.uk/courses/[a-z0-9-]+\\.html#${section.anchor}$`),
      );
    }
  });
});

// A lesson's position in the course: unit order, then outcome.
function order(id) {
  const lesson = COURSE_LESSONS.find((candidate) => candidate.id === id);
  return COURSE_UNITS.findIndex((unit) => unit.id === lesson.course.unit) * 100 + lesson.course.outcome;
}

describe("course unit pages", () => {
  for (const unit of COURSE_UNITS) {
    describe(unit.code, () => {
      const page = read(unitPageName(unit));
      const lessons = lessonsOf(unit);

      it("names the unit and its code, and the page file is the code", () => {
        expect(page).toContain(`<h1>${unit.title.replace(/&/g, "&amp;")}</h1>`);
        expect(page).toContain(`Unit ${unit.code}`);
        expect(unitPageName(unit)).toBe(`${unit.code.toLowerCase().replaceAll("/", "-")}.html`);
      });

      it("says the course is mapped to AAT learning outcomes and not written or approved by AAT, with no image", () => {
        expect(page).toContain("Mapped to AAT learning outcomes.");
        expect(page).toContain("AAT has not written or approved this course");
        expect(page).not.toMatch(/<img\b/);
      });

      it("puts a link back to Help above the title, and opens each lesson's sample book on diya-gl.co.uk", () => {
        expect(page.indexOf('<a href="../guides/index.html">&larr; Help</a>')).toBeLessThan(
          page.indexOf(`<h1>${unit.title.replace(/&/g, "&amp;")}</h1>`),
        );
        expect(page.indexOf('<a href="../guides/index.html">&larr; Help</a>')).toBeGreaterThan(0);
        expect(page).not.toContain("github.com/diy-accounting-uk/spreadsheets.diyaccounting.co.uk/tree/");
        const urls = stepBookUrls();
        for (const lesson of lessons) {
          const url = urls[lesson.course.ladderStep].replace(/&/g, "&amp;");
          expect(url).toMatch(/^https:\/\/diya-gl\.co\.uk\/[a-z]+\.html\?example=cheese-shop-l\d+$/);
          expect(page).toContain(`<a href="${url}">Open the step ${lesson.course.ladderStep} book on diya-gl.co.uk</a>`);
        }
      });

      it("lists the unit's lessons in outcome order, each with its anchor, step, manual links and tools", () => {
        const ids = [...page.matchAll(/<section class="course-lesson" id="([^"]+)"/g)].map((match) => match[1]);
        expect(ids).toEqual(lessons.map((lesson) => lesson.id));
        expect(lessons.map((lesson) => lesson.course.outcome)).toEqual(lessons.map((_, index) => index + 1));
        for (const lesson of lessons) {
          const section = page.slice(page.indexOf(`id="${lesson.id}"`), page.indexOf("</section>", page.indexOf(`id="${lesson.id}"`)));
          expect(section).toContain(`Ladder step ${lesson.course.ladderStep}`);
          expect(section).toContain(`<code>${lesson.scenario}</code>`);
          for (const url of lesson.course.manual) expect(section).toContain(`href="${url}"`);
          for (const tool of lesson.course.tools) expect(section).toContain(`<code>${tool}</code>`);
          for (const edit of lesson.course.edits) expect(section).toContain(`<code>${edit}</code>`);
          if (lesson.course.submit) expect(section).toContain(`href="${lesson.course.submit.url}"`);
          expect(section.match(/<li>[^<]*<\/li>/g) ?? []).toHaveLength(lesson.steps[0].entries.length);
        }
      });
    });
  }

  it("links each manual anchor to the section title its manual sidecar gives", () => {
    const titleOf = manualAnchorTitles(PUBLIC_DIR);
    for (const lesson of COURSE_LESSONS) {
      const page = read(unitPageName(COURSE_UNITS.find((unit) => unit.id === lesson.course.unit)));
      lesson.course.anchors.forEach((anchor, index) => {
        const title = titleOf(anchor).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
        expect(page).toContain(`<a href="${lesson.course.manual[index]}">${title}</a>`);
      });
    }
  });
});

describe("the course index, courses/index.html", () => {
  const index = read("index.html");

  it("names each unit with its code and AAT level, linked to its page", () => {
    for (const unit of COURSE_UNITS) {
      expect(index).toContain(`<a href="${unitPageName(unit)}">${unit.title}</a>`);
      expect(index).toContain(`Unit ${unit.code}, ${unit.qualification}.`);
      expect(unit.qualification.startsWith(unitLevel(unit))).toBe(true);
    }
    expect(COURSE_UNITS.map(unitLevel)).toEqual(["AAT Level 2", "AAT Level 2", "AAT Level 3", "AAT Level 3"]);
  });

  it("links every lesson to its section of its unit page, 23 in all", () => {
    const links = [...index.matchAll(/<a href="([a-z0-9-]+\.html)#([a-z0-9-]+)">/g)];
    expect(links).toHaveLength(COURSE_LESSONS.length);
    for (const [, file, id] of links) expect(read(file)).toContain(`id="${id}"`);
  });

  it("has a link back to Help and Help is the current menu entry", () => {
    expect(index).toContain('<a href="../guides/index.html">&larr; Help</a>');
    expect(index).toContain('<a href="../guides/index.html" class="nav-current" aria-current="page">Help</a>');
  });
});
