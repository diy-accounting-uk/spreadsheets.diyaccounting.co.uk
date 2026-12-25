// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname, join } from "path";
import { fileURLToPath } from "url";
import { HELP_PRODUCTS, manualVideo, readVideos } from "../lib/help-page.js";
import { watchUrl } from "../lib/watch-address.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const GUIDES_DIR = join(ROOT, "web", "spreadsheets.diyaccounting.co.uk", "public", "guides");
const videos = readVideos(GUIDES_DIR);
const MANUAL_IDS = {
  bst: "manual-basic-sole-trader",
  se: "manual-self-employed",
  ltd: "manual-company",
  taxi: "manual-taxi-driver",
  payslip: "manual-payslip",
};

describe("each built manual page links its own manual video", () => {
  it.each(HELP_PRODUCTS.map((info) => info.product))("%s.html links its manual video and no other product's", (product) => {
    const html = readFileSync(join(GUIDES_DIR, `${product}.html`), "utf8");
    const watch = `<a href="${watchUrl(MANUAL_IDS[product])}">Video</a>`;
    expect(html).toContain(watch);
    expect(html.indexOf(watch)).toBeLessThan(html.indexOf("<h3 "));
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
    for (const info of HELP_PRODUCTS) expect(manualVideo(videos, info.product).id).toBe(MANUAL_IDS[info.product]);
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
    const twice = [...videos, { product: "se", title: "Self Employed manual", id: "manual-again" }];
    expect(() => manualVideo(twice, "se")).toThrow(/exactly one/);
  });
});
