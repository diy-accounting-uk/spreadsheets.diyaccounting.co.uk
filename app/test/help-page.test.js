// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "fs";
import { resolve, dirname, join } from "path";
import { fileURLToPath } from "url";
import { COURSE_UNITS } from "../lib/diya-gl-course-definitions.js";
import { unitLevel, unitPageName } from "../lib/course-pages.js";
import {
  HELP_PAGE,
  HELP_PRODUCTS,
  helpPage,
  readHelpInputs,
  readVideos,
  youtubeUrl,
  downloadUrl,
  diyaGlBookUrl,
} from "../lib/help-page.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const GUIDES_DIR = join(ROOT, "web", "spreadsheets.diyaccounting.co.uk", "public", "guides");
const committed = readFileSync(join(GUIDES_DIR, HELP_PAGE), "utf8");
const inputs = readHelpInputs(ROOT, GUIDES_DIR);
const hrefs = new Set([...committed.matchAll(/href="([^"]+)"/g)].map((match) => match[1].replace(/&amp;/g, "&")));

describe("the help page, guides/index.html", () => {
  it("is the build's output from the committed manuals, videos and ladder", () => {
    expect(committed).toBe(helpPage(inputs));
  });

  it("lists every manual in guides/, and every manual's product has a help entry", () => {
    const manualPages = readdirSync(GUIDES_DIR).filter((file) => file.endsWith(".index.json") && !file.includes("-getting-started"));
    expect(inputs.manuals.map((entry) => `${entry.info.product}.index.json`).sort()).toEqual(manualPages.sort());
    expect(inputs.manuals.map((entry) => entry.info.product)).toEqual(HELP_PRODUCTS.map((info) => info.product));
  });

  it("links every manual section and every Getting Started section in the contents tree, and each anchor is an id on its page", () => {
    let count = 0;
    for (const { manual, gettingStarted } of inputs.manuals) {
      for (const sidecar of [manual, gettingStarted].filter(Boolean)) {
        const page = new URL(sidecar.url).pathname.split("/").pop();
        const html = readFileSync(join(GUIDES_DIR, page), "utf8");
        for (const section of sidecar.sections) {
          // The title is the product's own link, the tree is the contents, and every manual ends on the same contact chapter.
          const listed = section.level > 1 && !["Contents", "Contact Information"].includes(section.title);
          expect(hrefs.has(`${page}#${encodeURIComponent(section.anchor)}`), `${page}#${section.anchor} linked`).toBe(listed);
          expect(html, `${page} has id ${section.anchor}`).toContain(`id="${section.anchor}"`);
          count++;
        }
      }
    }
    expect(count).toBe(51 + 29 + 78 + 57 + 55 + 21);
  });

  it("links the Basic Sole Trader Getting Started walk-through", () => {
    expect(hrefs.has("bst-getting-started.html")).toBe(true);
  });

  it("gives each of the 8 ladder steps a workbook download and a DIYA-GL book on diya-gl.co.uk", () => {
    expect(inputs.ladder.map((step) => step.step)).toEqual(["L1", "L2", "L3", "L4", "L5", "L6", "L7", "L8"]);
    expect(inputs.ladder.map((step) => step.page)).toEqual([
      "bst.html",
      "se.html",
      "se.html",
      "se.html",
      "ltd.html",
      "ltd.html",
      "ltd.html",
      "taxi.html",
    ]);
    for (const step of inputs.ladder) {
      expect(hrefs.has(downloadUrl(step.info.catalogueId)), `${step.step} download`).toBe(true);
      expect(hrefs.has(diyaGlBookUrl(step.page, step.key)), `${step.step} DIYA-GL book`).toBe(true);
      expect(step.key).toBe(`cheese-shop-${step.step.toLowerCase()}`);
    }
  });

  it("links every video that has a YouTube id", () => {
    const published = readVideos(GUIDES_DIR).filter((video) => video.youtubeId);
    expect(published.length).toBe(14);
    for (const video of published) expect(hrefs.has(youtubeUrl(video.youtubeId)), video.title).toBe(true);
  });

  it("links the knowledge base search", () => {
    expect(hrefs.has("../knowledge-base.html")).toBe(true);
  });

  it("says your records, never your books", () => {
    expect(committed).toContain("your records");
    expect(committed).not.toMatch(/your books/i);
  });
});

describe("the help page's courses", () => {
  it("links the course index and each unit page, with its code and AAT level", () => {
    const section = committed.slice(
      committed.indexOf('<section id="courses"'),
      committed.indexOf("</section>", committed.indexOf('<section id="courses"')),
    );
    expect(section).toContain('<a href="../courses/index.html">');
    for (const unit of COURSE_UNITS) {
      expect(section).toContain(`<a href="../courses/${unitPageName(unit)}">${unit.title}</a>, ${unit.code}, ${unitLevel(unit)}:`);
    }
    expect(committed).toContain('<li><a href="#courses">Courses</a></li>');
  });
});

describe("guides/help-videos.json", () => {
  const videos = readVideos(GUIDES_DIR);

  it("names a known product or all for each video", () => {
    const products = new Set(["all", ...HELP_PRODUCTS.map((info) => info.product)]);
    for (const video of videos) expect(products.has(video.product), video.title).toBe(true);
  });

  it("gives every video its YouTube id", () => {
    for (const video of videos) expect(video.youtubeId, video.title).toMatch(/^[\w-]{11}$/);
  });
});
