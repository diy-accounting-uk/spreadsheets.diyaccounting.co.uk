// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname, join } from "path";
import { fileURLToPath } from "url";
import { HELP_PRODUCTS, manualVideo, readVideos, youtubeUrl } from "../lib/help-page.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const GUIDES_DIR = join(ROOT, "web", "spreadsheets.diyaccounting.co.uk", "public", "guides");
const videos = readVideos(GUIDES_DIR);
const MANUAL_IDS = {
  bst: "R61DoW7r9vE",
  se: "UquPuaZjw78",
  ltd: "yjLk6bHKTII",
  taxi: "gd7-XuT3PUg",
  payslip: "K7iJlhuR1-o",
};

describe("each built manual page links its own manual video", () => {
  it.each(HELP_PRODUCTS.map((info) => info.product))("%s.html links its manual video and no other product's", (product) => {
    const html = readFileSync(join(GUIDES_DIR, `${product}.html`), "utf8");
    const watch = `<p class="manual-video"><a href="${youtubeUrl(MANUAL_IDS[product])}">Watch the manual</a>`;
    expect(html).toContain(watch);
    expect(html.indexOf(watch)).toBeLessThan(html.indexOf('<article class="manual">'));
    for (const [other, id] of Object.entries(MANUAL_IDS)) {
      if (other !== product) expect(html, `${product}.html names the ${other} manual video`).not.toContain(id);
    }
  });

  it("leaves the Basic Sole Trader Getting Started walk-through without a manual video", () => {
    const html = readFileSync(join(GUIDES_DIR, "bst-getting-started.html"), "utf8");
    for (const id of Object.values(MANUAL_IDS)) expect(html).not.toContain(id);
  });
});

describe("manualVideo", () => {
  it("picks each product's manual from help-videos.json", () => {
    for (const info of HELP_PRODUCTS) expect(manualVideo(videos, info.product).youtubeId).toBe(MANUAL_IDS[info.product]);
  });

  it("tells the Company manual from the Company's other video by its title", () => {
    expect(videos.filter((video) => video.product === "ltd").length).toBeGreaterThan(1);
    expect(manualVideo(videos, "ltd").title).toBe("Company manual");
  });

  it("fails for a product with no manual video", () => {
    const withoutTaxi = videos.filter((video) => video.product !== "taxi");
    expect(() => manualVideo(withoutTaxi, "taxi")).toThrow(/Taxi Driver manual/);
  });

  it("fails for a product with two manual videos", () => {
    const twice = [...videos, { product: "se", title: "Self Employed manual", youtubeId: "duplicate00" }];
    expect(() => manualVideo(twice, "se")).toThrow(/exactly one/);
  });
});
