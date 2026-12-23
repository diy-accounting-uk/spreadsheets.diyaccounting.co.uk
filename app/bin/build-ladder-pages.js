#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// build-ladder-pages.js — Build the walkthrough page of each cheese shop ladder step.
//
// Usage:
//   node app/bin/build-ladder-pages.js          # every step
//   node app/bin/build-ladder-pages.js l1 l4    # the steps named
//
// Reads:  examples/cheese-shop/<step>/ (book.toml, lines.jsonl and README.md, from app/bin/build-cheese-shop.js)
//         web/spreadsheets.diyaccounting.co.uk/public/guides/ladder/<step>/manifest.json and the pictures it lists
//         web/spreadsheets.diyaccounting.co.uk/public/guides/*.index.json (from app/bin/build-manuals.js, which runs first)
// Writes: web/spreadsheets.diyaccounting.co.uk/public/guides/ladder/<step>.html
// A step without a manifest fails the build. So does a month's total that the
// written workbook and the manifest give differently.

import { readFileSync, writeFileSync } from "fs";
import { resolve, dirname, join } from "path";
import { fileURLToPath } from "url";

import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { readHelpInputs, walkthroughPage } from "../lib/help-page.js";
import { ladderPage, monthTabs, monthlyTotals, readManifest } from "../lib/ladder-pages.js";
import { saveWorkbookFiles } from "../lib/product-workbook.js";
import { readXlsxCellValues } from "../lib/xlsx-reader.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const GUIDES_DIR = resolve(ROOT, "web", "spreadsheets.diyaccounting.co.uk", "public", "guides");

const stepFolder = (step) => join(ROOT, "examples", "cheese-shop", step.step.toLowerCase());
export const stepReadme = (step) => readFileSync(join(stepFolder(step), "README.md"), "utf8");

/** Each monthly kind's total on each month tab, read from the workbook the book writes. */
export async function monthFigures(step, manifest, book, lines) {
  const { files } = await saveWorkbookFiles(book, lines);
  const workbooks = files.filter((file) => file.name.endsWith(".xlsx"));
  const figures = {};
  for (const total of monthlyTotals(manifest)) {
    const { bytes } = workbooks.length === 1 ? workbooks[0] : workbooks.find((file) => file.name === total.workbook);
    const reads = Object.fromEntries(monthTabs(book).map(({ tab }) => [`${total.prefix}${tab}`, [total.cell]]));
    const values = await readXlsxCellValues(bytes, reads);
    figures[total.name] = Object.fromEntries(
      monthTabs(book).map(({ tab }) => {
        const value = values[`${total.prefix}${tab}`][total.cell];
        if (typeof value !== "number")
          throw new Error(`${step.step}: ${total.workbook} ${total.prefix}${tab}!${total.cell} holds no figure`);
        return [tab, value];
      }),
    );
    for (const [tab, shown] of Object.entries(total.shown)) {
      const written = figures[total.name][tab];
      if (Math.abs(written - shown) > 0.004)
        throw new Error(`${step.step}: ${total.prefix}${tab}!${total.cell} is ${written} in the workbook and ${shown} in the manifest`);
    }
  }
  return figures;
}

/** One step's page, from the repository. */
export async function buildLadderPage(step, help) {
  const manifest = readManifest(GUIDES_DIR, step.step.toLowerCase());
  const { book, lines } = loadDiyaGlData(stepFolder(step));
  const months = await monthFigures(step, manifest, book, lines);
  return ladderPage(step, { ...help, manifest, readme: stepReadme(step), book, lines, months });
}

export async function main(argv = process.argv.slice(2)) {
  const help = readHelpInputs(ROOT, GUIDES_DIR);
  const unknown = argv.filter((name) => !help.ladder.some((step) => step.step.toLowerCase() === name));
  if (unknown.length) throw new Error(`No ladder step is named ${unknown.join(", ")}`);
  const steps = help.ladder.filter((step) => !argv.length || argv.includes(step.step.toLowerCase()));
  for (const step of steps) readManifest(GUIDES_DIR, step.step.toLowerCase());
  for (const step of steps) writeFileSync(join(GUIDES_DIR, walkthroughPage(step)), await buildLadderPage(step, help));
  console.log(`Ladder walkthroughs: ${steps.map((step) => step.step).join(", ")}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
