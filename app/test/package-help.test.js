// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// package-help.test.js — what each package's README and each guide's first
// page say about where to start: every file they name is in the package, and
// every address is one that the site or the deployment serves.

import { describe, it, expect } from "vitest";
import { existsSync, readdirSync, readFileSync } from "fs";
import { dirname, join, resolve } from "path";
import { fileURLToPath } from "url";
import JSZip from "jszip";

import { exampleZipName } from "../lib/example-workbooks.js";
import { readLadder } from "../lib/help-page.js";
import { buildReadmeText, parsePackageDir, PRODUCTS } from "../lib/package-builder.js";
import { packageHelp, walkThroughOf, withWebAddresses } from "../lib/package-help.js";
import { buildSheetMap } from "../lib/spreadsheet-runner.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const PUBLIC_DIR = join(ROOT, "web", "spreadsheets.diyaccounting.co.uk", "public");
const SITE = "https://spreadsheets.diyaccounting.co.uk/";
const LICENCE = "PolyForm Internal Use License 1.0.0";
const videos = JSON.parse(readFileSync(join(PUBLIC_DIR, "guides", "help-videos.json"), "utf8"));
const examples = readLadder(ROOT).map((step) => `${SITE}examples/${exampleZipName(step.key)}`);

// The newest committed package folder of each product.
const newest = Object.keys(PRODUCTS).map((productName) => {
  const folders = readdirSync(join(ROOT, "packages")).filter((folder) => parsePackageDir(folder)?.productName === productName);
  const folder = folders.sort((a, b) => parsePackageDir(a).date.localeCompare(parsePackageDir(b).date)).at(-1);
  return [productName, folder];
});

describe.each(newest)("the README of %s", (productName, folder) => {
  const { date } = parsePackageDir(folder);
  const help = packageHelp(ROOT, productName, date);
  const text = buildReadmeText(productName, date, LICENCE, help);
  const inPackage = (file) =>
    existsSync(join(ROOT, "packages", folder, file)) || (file === walkThroughOf(productName) && existsSync(join(PUBLIC_DIR, "docs", file)));

  it("starts with the workbook to open first, on a sheet that it holds", async () => {
    const [title, , ...rest] = text.split("\n");
    expect(title).toContain(productName);
    expect(rest[help.linked ? 1 : 0]).toBe(`Open first: ${help.firstWorkbook}, sheet ${help.firstSheet}`);
    const sheets = await buildSheetMap(await JSZip.loadAsync(readFileSync(join(ROOT, "packages", folder, help.firstWorkbook))));
    expect([...sheets.keys()]).toContain(help.firstSheet);
  });

  it("names every guide in the package, and no other", () => {
    const named = [...text.matchAll(/^Guide in this folder: (.+)$/gm)].map(([, file]) => file);
    const held = readdirSync(join(ROOT, "packages", folder)).filter((file) => file.endsWith(".pdf"));
    expect(named.every(inPackage)).toBe(true);
    expect([...named].sort()).toEqual([...new Set([...held, walkThroughOf(productName)].filter(Boolean))].sort());
  });

  it("gives the manual's page, its video and a filled workbook that the deployment serves", () => {
    expect(text).toContain(`Manual on the web: ${help.manualUrl}`);
    expect(existsSync(join(PUBLIC_DIR, help.manualUrl.slice(SITE.length))), help.manualUrl).toBe(true);
    expect(text).toContain(`Video of the manual: ${help.videoUrl}`);
    const video = videos.find((one) => help.videoUrl.endsWith(`/watch/${one.id}`));
    expect(video.title).toBe(`${productName.replace(/ 05$/, "")} manual`);
    expect(text).toContain(help.example.url);
    expect(examples).toContain(help.example.url);
  });

  it("gives the licence after the help", () => {
    expect(text.indexOf(`Licence: ${LICENCE}`)).toBeGreaterThan(text.indexOf(help.example.url));
  });
});

describe("a guide's first page", () => {
  const addresses = { pageUrl: `${SITE}guides/bst.html`, videoUrl: "https://submit.diyaccounting.co.uk/watch/abc" };

  it("prints the web page's and the video's addresses under the title", () => {
    const [title, , pageLabel, page, videoLabel, video, , body] = withWebAddresses("# The Guide {#top}\n\nThe text.\n", addresses).split(
      "\n",
    );
    expect(title).toBe("# The Guide {#top}");
    expect([pageLabel, videoLabel]).toEqual(["| This guide on the web:", "| The manual's video:"]);
    expect(page).toBe(`| [${addresses.pageUrl}](${addresses.pageUrl})`);
    expect(video).toBe(`| [${addresses.videoUrl}](${addresses.videoUrl})`);
    expect(body).toBe("The text.");
  });

  it("needs a title to print them under", () => {
    expect(() => withWebAddresses("No title.", addresses)).toThrow("The guide has no title");
  });
});
