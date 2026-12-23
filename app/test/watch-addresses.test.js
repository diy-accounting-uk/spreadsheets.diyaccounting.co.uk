// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// watch-addresses.test.js — a page, an article, a guide or a package's text
// names a video of Submit's list by its permanent address and never by its
// YouTube id, which changes with each new recording.
// fixtures/submit-videos.json is that list, from
// https://submit.diyaccounting.co.uk/videos/publish.json: id to YouTube id.

import { describe, it, expect } from "vitest";
import { execFileSync } from "child_process";
import { readFileSync } from "fs";
import { resolve, dirname, join } from "path";
import { fileURLToPath } from "url";

import { HELP_PRODUCTS, watchUrl } from "../lib/help-page.js";
import { packageHelp } from "../lib/package-help.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SITE = "web/spreadsheets.diyaccounting.co.uk";
const read = (path) => readFileSync(join(ROOT, path), "utf8");
const videos = JSON.parse(read("app/test/fixtures/submit-videos.json"));
const playedInPlace = JSON.parse(read(`${SITE}/public/guides/help-videos.json`)).filter((video) => video.youtubeId);

const texts = execFileSync("git", ["ls-files", "-z", SITE, "web/diya-gl.co.uk", "app/templates", "app/lib", "app/bin"], {
  cwd: ROOT,
  encoding: "utf8",
})
  .split("\0")
  .filter((path) => /\.(html|js|json|md|toml|txt)$/.test(path) && !path.endsWith("/help-videos.json"));

const idsIn = (text) => Object.values(videos).filter((youtubeId) => text.includes(youtubeId));

describe("the addresses of Submit's videos", () => {
  it("are never a YouTube id in the source of a page, an article, a guide or a package text", () => {
    expect(texts.length).toBeGreaterThan(300);
    const found = texts.flatMap((path) => idsIn(read(path)).map((youtubeId) => `${path}: ${youtubeId}`));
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
