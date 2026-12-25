// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// watch-addresses.test.js — a page, an article, a guide or a package's text
// names a video of Submit's list by its permanent address and never by its
// YouTube id, which changes with each new recording. A page that plays a video
// in place takes the YouTube id from the one list that holds it.
// fixtures/submit-videos.json is that list, id to YouTube id, from
// https://submit.diyaccounting.co.uk/videos/publish.json. A course lesson's
// video is unlisted, so it is not there and has no watch address.

import { describe, it, expect } from "vitest";
import { execFileSync } from "child_process";
import { readFileSync } from "fs";
import { resolve, dirname, join } from "path";
import { fileURLToPath } from "url";

import { LESSON_VIDEOS, UNIT_VIDEOS } from "../lib/course-videos.js";
import { HELP_PRODUCTS } from "../lib/help-page.js";
import { watchUrl } from "../lib/watch-address.js";
import { packageHelp } from "../lib/package-help.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SITE = "web/spreadsheets.diyaccounting.co.uk";
const read = (path) => readFileSync(join(ROOT, path), "utf8");
const videos = JSON.parse(read("app/test/fixtures/submit-videos.json"));
const playedInPlace = JSON.parse(read(`${SITE}/public/guides/help-videos.json`)).filter((video) => video.youtubeId);

const COURSE_VIDEOS = "app/lib/course-videos.js";
const withoutPlayers = (text) => text.replace(/<div class="course-video" data-youtube-id="[^"]+"/g, "");

const texts = execFileSync("git", ["ls-files", "-z", SITE, "web/diya-gl.co.uk", "app/templates", "app/lib", "app/bin"], {
  cwd: ROOT,
  encoding: "utf8",
})
  .split("\0")
  .filter((path) => /\.(html|js|json|md|toml|txt)$/.test(path) && !path.endsWith("/help-videos.json") && path !== COURSE_VIDEOS);

const lessonIds = Object.values(LESSON_VIDEOS).map((video) => video.youtubeId);
const idsIn = (text) => [...Object.values(videos), ...lessonIds].filter((youtubeId) => text.includes(youtubeId));

describe("the addresses of Submit's videos", () => {
  it("are never a YouTube id in the source of a page, an article, a guide or a package text", () => {
    expect(texts.length).toBeGreaterThan(300);
    const found = texts.flatMap((path) => idsIn(withoutPlayers(read(path))).map((youtubeId) => `${path}: ${youtubeId}`));
    expect(found).toEqual([]);
  });

  it("find an id in a link when there is one", () => {
    expect(idsIn(`<a href="https://youtu.be/${videos["submit-return"]}">Video</a>`)).toEqual([videos["submit-return"]]);
  });

  it("each open a video that Submit's list holds", () => {
    const named = texts.flatMap((path) =>
      [...read(path).matchAll(/submit\.diyaccounting\.co\.uk\/watch\/([a-z0-9-]+)/g)].map((match) => [path, match[1]]),
    );
    expect(named.length).toBeGreaterThan(20);
    for (const [path, id] of named) expect(Object.keys(videos), path).toContain(id);
  });

  it("give each course unit's video the id that Submit's list gives it, and hold no lesson's part", () => {
    expect(Object.values(UNIT_VIDEOS)).toHaveLength(4);
    for (const { id, youtubeId } of Object.values(UNIT_VIDEOS)) expect(videos[id], id).toBe(youtubeId);
    for (const lesson of Object.keys(LESSON_VIDEOS)) expect(Object.keys(videos)).not.toContain(lesson);
  });

  it("on the course pages and the help page are all in Submit's list", () => {
    const published = Object.keys(videos).map(watchUrl);
    const pages = texts.filter((path) => /\/public\/courses\/[^/]+\.html$/.test(path) || path === `${SITE}/public/guides/index.html`);
    expect(pages).toHaveLength(6);
    for (const path of pages) {
      const named = read(path).match(/https:\/\/submit\.diyaccounting\.co\.uk\/watch\/[^"\s]*/g) ?? [];
      expect(named.length, path).toBeGreaterThan(3);
      expect(
        named.filter((address) => !published.includes(address)),
        path,
      ).toEqual([]);
    }
  });

  it("are made from the ids of the help index files, which are all in Submit's list", () => {
    const sidecars = texts.filter((path) => path.endsWith(".index.json"));
    const named = sidecars.flatMap((path) => JSON.parse(read(path)).sections.flatMap((section) => section.videos.map((id) => [path, id])));
    expect(named.filter(([path]) => path.endsWith("/courses/bookkeeping.index.json"))).toHaveLength(23);
    expect(named.filter(([, id]) => !Object.hasOwn(videos, id))).toEqual([]);
  });

  it.each(HELP_PRODUCTS.map((info) => info.name))("name the manual's video in the text of a %s package", (name) => {
    const { videoUrl } = packageHelp(ROOT, name, name === "Company" ? "2027-03-31" : "2027-04-05");
    expect(Object.keys(videos).map(watchUrl)).toContain(videoUrl);
  });

  it("leave the YouTube id to the one list, for the videos the download page plays in place", () => {
    expect(playedInPlace.map((video) => [video.id, video.youtubeId])).toEqual([
      ["vat-from-excel-self-employed", videos["vat-from-excel-self-employed"]],
      ["file-micro-entity-accounts", videos["file-micro-entity-accounts"]],
    ]);
  });
});
