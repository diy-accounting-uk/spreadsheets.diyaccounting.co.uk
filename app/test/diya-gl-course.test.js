// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-course.test.js — the bookkeeping course as tutorials: one lesson
// for each learning outcome of the four units, each citing its unit and
// outcome, manual anchors that the manuals carry, tools and edits the diya-gl
// MCP has, and a step that fails on the ladder book it starts from and passes
// on the ladder book of its last day.

import { describe, it, expect } from "vitest";
import { readdirSync, existsSync } from "fs";
import { resolve, dirname, join } from "path";
import { fileURLToPath } from "url";

import { COURSE, COURSE_UNITS, COURSE_LESSONS, manualAnchorUrl } from "../lib/diya-gl-course-definitions.js";
import { TUTORIALS, tutorialProblems, checkStep, startTutorialStep, stepEntries } from "../lib/diya-gl-tutorials.js";
import { sampleBook } from "../lib/diya-gl-sample-book.js";
import { readAnchorList } from "../lib/manual.js";
import { TOOLS, EDIT_NAMES } from "../lib/mcp/diya-gl-tools.js";
import * as engine from "../lib/diya-gl-engine.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const TEMPLATES = resolve(ROOT, "app", "templates");
const ANCHORS = new Set(
  readdirSync(TEMPLATES, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .flatMap((product) =>
      readdirSync(join(TEMPLATES, product))
        .filter((file) => file.endsWith(".anchors.toml"))
        .flatMap((file) => readAnchorList(join(TEMPLATES, product, file))),
    ),
);

describe("the course", () => {
  it("has 23 lessons: 5, 4, 9 and 5 learning outcomes of the four units, numbered from 1 in each", () => {
    expect(COURSE_LESSONS).toHaveLength(23);
    const byUnit = COURSE_UNITS.map((unit) =>
      COURSE_LESSONS.filter((lesson) => lesson.course.unit === unit.id).map((lesson) => lesson.course.outcome),
    );
    expect(byUnit).toEqual([
      [1, 2, 3, 4, 5],
      [1, 2, 3, 4],
      [1, 2, 3, 4, 5, 6, 7, 8, 9],
      [1, 2, 3, 4, 5],
    ]);
    expect(COURSE_UNITS.map(({ code }) => code)).toEqual(["H/618/3583", "K/618/3584", "R/618/3580", "Y/618/3581"]);
  });

  it("is mapped to AAT learning outcomes and claims no approval", () => {
    expect(COURSE.title).toBe("Bookkeeping, mapped to AAT learning outcomes");
    expect(COURSE.words).toContain("AAT has not written or approved them");
    const text = JSON.stringify([COURSE, COURSE_UNITS, COURSE_LESSONS]);
    expect(text).not.toMatch(/approved by AAT|AAT[- ]approved|accredited|endorsed|your books/i);
  });

  it("is exported by the engine, and its lessons are tutorials", () => {
    expect(engine.COURSE_LESSONS).toBe(COURSE_LESSONS);
    for (const lesson of COURSE_LESSONS) expect(TUTORIALS[lesson.id]).toBe(lesson);
  });
});

describe.each(COURSE_LESSONS.map((lesson) => [lesson.id, lesson]))("lesson %s", (id, lesson) => {
  it("cites its unit, outcome and ladder step, and is a sound tutorial", () => {
    const unit = COURSE_UNITS.find((candidate) => candidate.id === lesson.course.unit);
    expect(lesson.course).toMatchObject({ unitTitle: unit.title, unitCode: unit.code, qualification: unit.qualification });
    expect(lesson.words.startsWith(`${unit.title}, learning outcome ${lesson.course.outcome}: ${lesson.course.outcomeTitle}.`)).toBe(true);
    expect(lesson.course.ladderStep).toMatch(/^L[1-8]$/);
    expect(lesson.scenario.startsWith("cheese-shop-")).toBe(true);
    expect(tutorialProblems(lesson)).toEqual([]);
    expect(lesson.course.prompt).toContain(lesson.title);
  });

  it("teaches from manual anchors the manuals carry, at their web addresses", () => {
    expect(lesson.course.anchors.length).toBeGreaterThan(0);
    for (const anchor of lesson.course.anchors) expect(ANCHORS.has(anchor), anchor).toBe(true);
    for (const [index, url] of lesson.course.manual.entries()) {
      const anchor = lesson.course.anchors[index];
      expect(url).toBe(manualAnchorUrl(anchor));
      const page = url.slice(url.indexOf("/guides/") + "/guides/".length, url.indexOf("#"));
      expect(existsSync(resolve(ROOT, "web", "spreadsheets.diyaccounting.co.uk", "public", "guides", page)), page).toBe(true);
    }
  });

  it("names diya-gl MCP tools and edits that exist", () => {
    for (const tool of lesson.course.tools) expect(TOOLS[tool], tool).toBeDefined();
    for (const edit of lesson.course.edits) expect(EDIT_NAMES, edit).toContain(edit);
  });

  it("fails its step on the book it starts from and passes on the book of the step's last day", () => {
    for (const step of lesson.steps) {
      expect(step.entries.length).toBeGreaterThan(0);
      expect(checkStep(sampleBook(lesson.scenario, step.startsAsOf), lesson, step).passed).toBe(false);
      expect(checkStep(sampleBook(lesson.scenario, step.endsAsOf), lesson, step)).toMatchObject({ passed: true, unexpected: [] });
      const start = startTutorialStep(lesson, step);
      expect(checkStep({ book: start.book, lines: [...start.lines, ...stepEntries(start, lesson, step)] }, lesson, step).passed).toBe(true);
    }
  });
});

describe("a lesson's check names the fix", () => {
  it("names the field to change on a journal line and on a payroll line", () => {
    const journal = TUTORIALS["principles-of-bookkeeping-controls-3"];
    const step = journal.steps[0];
    const end = sampleBook(journal.scenario, step.endsAsOf);
    const accrual = end.lines.find((line) => line.sourceJournalID === "journal" && line.accountMainID === "legal-and-professional");
    accrual.debitCreditCode = "C";
    const wrong = checkStep(end, journal, step);
    expect(wrong.passed).toBe(false);
    expect(wrong.results.find((result) => !result.passed).fix).toBe(`Entry ${accrual.entryNumber}: side C should be D.`);

    const payroll = TUTORIALS["tax-processes-for-businesses-4"];
    const payStep = payroll.steps[0];
    const book = sampleBook(payroll.scenario, payStep.endsAsOf);
    const pay = book.lines.find((line) => line.sourceJournalID === "payroll");
    pay["diya-gl:grossPay"] = 1400;
    expect(checkStep(book, payroll, payStep).results.find((result) => !result.passed).fix).toBe(
      `Entry ${pay.entryNumber}: gross pay 1400.00 should be 1450.00.`,
    );
  });
});
