// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// ladder-pages.test.js — the ladder's walkthroughs are what the build writes,
// hold every picture and entry of their manifests, and print no figure that
// the manifest, the step's README, its book or its written workbook does not.

import { describe, it, expect, beforeAll } from "vitest";
import { existsSync, readFileSync, readdirSync } from "fs";
import { dirname, join, resolve } from "path";

import { GUIDES_DIR, buildLadderPage, monthFigures, stepReadme } from "../bin/build-ladder-pages.js";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { readHelpInputs, walkthroughPage } from "../lib/help-page.js";
import {
  amount,
  headingOf,
  monthTabs,
  monthlyTotals,
  picturesBySheet,
  pictureText,
  readManifest,
  readmeParts,
  unusualEntries,
  walkthroughEntries,
} from "../lib/ladder-pages.js";

const ROOT = resolve(GUIDES_DIR, "..", "..", "..", "..");
const help = readHelpInputs(ROOT, GUIDES_DIR);
const unescape = (html) =>
  html
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&");
const textOf = (html) => unescape(html.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ");
const folderOf = (step) => join(ROOT, "examples", "cheese-shop", step.step.toLowerCase());
const FIGURE = /-?\d[\d,]*(?:\.\d+)?/g;

it("has a page for each step of the ladder and no other", () => {
  const pages = readdirSync(join(GUIDES_DIR, "ladder")).filter((file) => file.endsWith(".html"));
  expect(pages.map((page) => `ladder/${page}`).sort()).toEqual(help.ladder.map(walkthroughPage).sort());
});

describe.each(help.ladder.map((step) => [step.step, step]))("step %s", (name, step) => {
  let html, manifest, book, lines, main;
  beforeAll(() => {
    html = readFileSync(join(GUIDES_DIR, walkthroughPage(step)), "utf8");
    main = html.slice(html.indexOf("<article"), html.indexOf("</article>"));
    manifest = readManifest(GUIDES_DIR, name.toLowerCase());
    ({ book, lines } = loadDiyaGlData(folderOf(step)));
  });

  it("is the build's output", async () => {
    expect(await buildLadderPage(step, help)).toBe(html);
  }, 60_000);

  it("shows each picture of the manifest once, at its size, with its words, and loads all but the first lazily", () => {
    const images = [...main.matchAll(/<img ([^>]*)>/g)].map((match) => match[1]);
    const attribute = (image, key) => unescape(image.match(new RegExp(`${key}="([^"]*)"`))[1]);
    expect(images.map((image) => attribute(image, "src")).sort()).toEqual(
      manifest.pictures.map((picture) => `${name.toLowerCase()}/${picture.file}`).sort(),
    );
    images.forEach((image, index) => {
      const picture = manifest.pictures.find((one) => attribute(image, "src").endsWith(`/${one.file}`));
      expect([attribute(image, "width"), attribute(image, "height")]).toEqual([String(picture.width), String(picture.height)]);
      expect(attribute(image, "alt")).toBe(pictureText(picture));
      expect(image.includes('loading="lazy"'), picture.file).toBe(index > 0);
      expect(existsSync(join(GUIDES_DIR, "ladder", attribute(image, "src")))).toBe(true);
    });
  });

  it("makes one numbered step of each picture with entries, with every cell and value typed and every total it changes", () => {
    const items = [...main.matchAll(/<li id="step-(\d+)">.*?<\/li>/gs)];
    expect(items.map((item) => Number(item[1]))).toEqual(items.map((_, index) => index + 1));
    const typed = manifest.pictures.filter((picture) => picture.entries.length);
    expect(items).toHaveLength(typed.length);
    for (const picture of typed) {
      const item = items.find((one) => one[0].includes(`/${picture.file}"`))[0];
      expect(item.match(/<dt>/g)).toHaveLength(picture.entries.length);
      for (const entry of picture.entries) {
        const [, value] = item.match(new RegExp(`<dt><strong>${entry.cell}</strong>.*?</dt><dd>(.*?)</dd>`));
        expect(unescape(value), `${picture.file} ${entry.cell}`).toBe(entry.typed);
      }
      for (const total of picture.totals)
        expect(textOf(item)).toMatch(new RegExp(`${total.cell} \\), ${amount(total.value).replace(".", "\\.")}[;,.]`));
    }
  });

  it("prints the figures of each sheet that takes no entry", () => {
    for (const picture of manifest.pictures.filter((one) => !one.entries.length))
      for (const total of picture.totals) {
        const sheet = total.sheet === picture.sheet ? "" : `${total.sheet} `;
        const row = `${headingOf(total)} ${sheet}${total.cell} ${amount(total.value)}`;
        expect(textOf(main).replace(/\s+/g, " "), picture.file).toContain(row);
      }
  });

  it("prints the README's opening position, result and VAT returns", () => {
    const { sections } = readmeParts(stepReadme(step));
    for (const [title, blocks] of sections) {
      if (!/^(The opening position|Expected figures|VAT returns)/.test(title)) continue;
      const rows = blocks.filter((block) => block.startsWith("|")).flatMap((block) => block.split("\n").slice(2));
      for (const row of rows)
        for (const figure of row.match(FIGURE) ?? []) if (!/-\d\d-/.test(row)) expect(textOf(main), row).toContain(figure);
    }
    expect(sections.get("Expected figures")[0]).toMatch(/^\| Figure/);
  });

  it("gives every month the total of the written workbook", async () => {
    const months = await monthFigures(step, manifest, book, lines);
    const table = main.slice(main.indexOf('<table class="ladder-months">')).split("</table>")[0];
    const rows = [...table.matchAll(/<tr><th scope="row">.*?<\/tr>/gs)].map((match) =>
      [...match[0].matchAll(/<td[^>]*>(.*?)<\/td>/g)].map((cell) => cell[1]),
    );
    expect(rows).toHaveLength(12);
    const kinds = monthlyTotals(manifest).map((total) => Object.values(months[total.name]));
    expect(rows).toEqual(rows.map((_, month) => kinds.map((figures) => amount(figures[month]))));
  }, 60_000);

  it("prints no figure that none of its sources holds", async () => {
    const months = await monthFigures(step, manifest, book, lines);
    const known = new Set(
      [
        stepReadme(step),
        JSON.stringify(manifest),
        ...manifest.pictures.flatMap((picture) => picture.totals.flatMap((total) => [amount(total.value), amount(total.shown ?? 0)])),
        ...Object.values(months).flatMap((figures) => Object.values(figures).map(amount)),
        ...unusualEntries(
          lines,
          monthTabs(book)
            .slice(1, -1)
            .map((one) => one.month),
        ).map(({ line }) => amount(line.amount)),
      ].flatMap((text) => (text.match(FIGURE) ?? []).flatMap((figure) => [figure, figure.replace(/^-/, "")])),
    );
    const words = textOf(main.replace(/<li id="step-\d+">/g, "")).replace(
      /\b\d{1,2} (?=January|February|March|April|May|June|July|August|September|October|November|December)/g,
      "",
    );
    const unknown = [...new Set(words.match(FIGURE))].filter(
      (figure) => !known.has(figure) && !known.has(figure.replace(/,/g, "")) && !known.has(figure.replace(/,$/, "")),
    );
    expect(unknown).toEqual([]);
  }, 60_000);

  it("folds each sheet's entries, closed, under the sheet's heading, and leaves the tables of the result open", () => {
    const sheetsIn = (period) => picturesBySheet(manifest.pictures.filter((picture) => picture.period === period)).length;
    const folds = [...main.matchAll(/<details class="ladder-sheet"><summary>(.*?)<\/summary>/g)].map((match) => match[1]);
    expect(main.match(/<details/g)).toHaveLength(folds.length);
    expect(folds.filter((summary) => /^<h3>[^<]+<\/h3>$/.test(summary))).toHaveLength(sheetsIn("first") + sheetsIn("yearEnd"));
    expect(folds.filter((summary) => summary.startsWith("Picture: "))).toHaveLength(
      manifest.pictures.filter((picture) => picture.period === "results").length,
    );
    const open = main.replace(/<details.*?<\/details>/gs, "");
    for (const part of ["The opening position", "The step's figures", "The year, month by month"])
      if (main.includes(`aria-label="${part}"`)) expect(open).toContain(`aria-label="${part}"`);
    const results = manifest.pictures.filter((picture) => picture.period === "results");
    for (const picture of results)
      for (const total of picture.totals) expect(textOf(open)).toContain(`${total.cell} ${amount(total.value)}`);
  });

  it("calls the sales sheet Sales in the contents, and cuts no heading short", () => {
    const contents = main.slice(main.indexOf('<nav class="ladder-contents"')).split("</nav>")[0];
    expect(contents.match(/>Sales</g)).toHaveLength(2);
    expect(contents).not.toContain("The VAT rate");
    expect(main).not.toMatch(/unless you work|is more than your/);
  });

  it("says once that every step covers the same year", () => {
    expect(textOf(main).match(/Every step (?:of the ladder )?covers the same/g)).toHaveLength(1);
  });

  it("links only to ids and files that the site holds", () => {
    const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((match) => match[1]);
    expect(new Set(ids).size).toBe(ids.length);
    for (const [, href] of html.matchAll(/ href="([^"]+)"/g)) {
      if (/^https?:/.test(href) || /examples\/cheese-shop-l\d\.zip$/.test(href)) continue;
      const [path, id] = unescape(href).split("#");
      const target = path ? resolve(dirname(join(GUIDES_DIR, walkthroughPage(step))), path.split("?")[0]) : null;
      if (target) expect(existsSync(target), href).toBe(true);
      if (id) expect(target ? readFileSync(target, "utf8") : html, href).toContain(` id="${decodeURIComponent(id)}"`);
    }
  });

  it("says your records and uses none of the words the site avoids", () => {
    expect(textOf(main)).not.toMatch(/your books|simply|plain English|explained|_[a-z]+_return|npm|the book's/i);
  });

  it("is the page its search entry opens", () => {
    const entry = walkthroughEntries([step], stepReadme)[0];
    expect(entry.url).toBe(`guides/${walkthroughPage(step)}`);
    expect(entry.title).toContain(name);
    expect(entry.text.length).toBeGreaterThan(200);
  });
});

describe("the parts of a walkthrough", () => {
  const picture = (name, sheet, extra = {}) => ({ name, workbook: "Bank.xlsx", sheet, entries: [], totals: [], ...extra });

  it("puts the opening balance typed on a month's bank sheet with the month's entries", () => {
    const pictures = [
      picture("openingBank", "Apr"),
      picture("sales", "Sales"),
      picture("bankReceipts", "Apr"),
      picture("bankReceipts", "Apr"),
    ];
    expect(picturesBySheet(pictures).map((one) => [one.sheet, one.kinds.map((kind) => kind.name)])).toEqual([
      ["Sales", ["sales"]],
      ["Apr", ["openingBank", "bankReceipts"]],
    ]);
    const cash = [picture("openingCash", "Till"), picture("sales", "Sales"), picture("cashReceipts", "Till")];
    expect(picturesBySheet(cash).map((one) => one.sheet)).toEqual(["Sales", "Till"]);
  });

  it("names a total in a picture's words only when the picture shows its cell, as the sheet shows it", () => {
    const shown = picture("profitAndLoss", "P&L", {
      cells: { columns: "A:C,N", rows: "1:4,29" },
      entries: [{ cell: "A3", heading: "Date", typed: "04/04/2026" }],
      totals: [
        { sheet: "P&L", cell: "N29", heading: "Profit", value: 15.5, shown: 16 },
        { sheet: "P&L", cell: "D4", heading: "Hidden column", value: 1 },
        { sheet: "P&L", cell: "B5", heading: "Hidden row", value: 2 },
        { sheet: "Other", cell: "A1", heading: "Other sheet", value: 3 },
      ],
    });
    expect(pictureText(shown)).toBe("The P&L sheet of Bank.xlsx. A3 Date: 04/04/2026; N29 Profit: 16.");
  });

  it("names the entries of fewer than four months, and an employee's first pay", () => {
    const line = (entryNumber, postingDate, lineItemComment, more = {}) => ({
      entryNumber,
      sourceJournalID: "purchases",
      accountMainID: "stock-and-materials",
      postingDate,
      lineItemComment,
      ...more,
    });
    const months = ["2026-04", "2026-05", "2026-06", "2026-07"];
    const lines = [
      ...months.map((month, index) => line(`R${index}`, `${month}-06`, "Shop rent")),
      line("VAN", "2026-05-12", "Used van", { "diya-gl:assetID": "V1" }),
      ...months
        .slice(1)
        .map((month, index) => line(`W${index}`, `${month}-28`, "Salary", { "sourceJournalID": "payroll", "diya-gl:employeeID": "E1" })),
    ];
    expect(unusualEntries(lines, months.slice(1, 3)).map(({ line: one, kind }) => [one.entryNumber, kind])).toEqual([
      ["VAN", "assetBought"],
      ["W0", "payroll"],
    ]);
  });

  it("fails the build when a step has no pictures", () => {
    expect(() => readManifest(GUIDES_DIR, "l9")).toThrow("guides/ladder/l9 has no manifest.json, so step L9 has no walkthrough");
  });
});
