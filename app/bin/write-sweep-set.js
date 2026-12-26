#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// write-sweep-set.js — write the package each fixture book saves as,
// unzipped, one folder per book, for Excel to open beside the
// committed packages before a diya-gl release.
//
//   node app/bin/write-sweep-set.js --out target/excel-sweep
//
// Prints each workbook written, one path a line, and nothing else.

import { mkdirSync, writeFileSync, rmSync } from "fs";
import { resolve, join, dirname } from "path";
import { fileURLToPath } from "url";
import JSZip from "jszip";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { savePackageZip } from "../lib/product-workbook.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

/** The fixture book each package is written from, by the folder it goes to. */
export const SWEEP_BOOKS = {
  "ltd": "examples/precision-code-ltd/full",
  "ltd-journals": "examples/brickwork-pro-accruals/ltd",
  "se": "examples/precision-code-ltd/advanced",
  "bst": "examples/precision-code-ltd/bst",
  "bst-car": "app/test/fixtures/bst-car-two-vans",
  "taxi": "examples/sp-sixty-driving/taxi",
};

/**
 * Write each fixture book's package, unzipped, under out/<folder>/.
 * @param {string} out
 * @returns {Promise<string[]>} every file written, in folder then zip order
 */
export async function writeSweepSet(out) {
  rmSync(out, { recursive: true, force: true });
  const written = [];
  for (const [folder, directory] of Object.entries(SWEEP_BOOKS)) {
    const { book, lines } = loadDiyaGlData(resolve(ROOT, directory));
    const { zip } = await savePackageZip(book, lines);
    const archive = await JSZip.loadAsync(zip);
    for (const entry of Object.values(archive.files)) {
      if (entry.dir) continue;
      const target = join(out, folder, entry.name);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, await entry.async("nodebuffer"));
      written.push(target);
    }
  }
  return written;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const at = process.argv.indexOf("--out");
  if (at < 0 || !process.argv[at + 1]) {
    console.error("usage: write-sweep-set.js --out <folder>");
    process.exit(2);
  }
  for (const path of await writeSweepSet(resolve(process.argv[at + 1]))) console.log(path);
}
