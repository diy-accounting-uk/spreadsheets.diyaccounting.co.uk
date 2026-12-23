#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// build-example-workbooks.js — Write each step of the cheese shop ladder as a
// zip of filled workbooks, for the site's /examples/.
//
// Usage:
//   node app/bin/build-example-workbooks.js
//
// Reads:  examples/cheese-shop/l1 to l8, scripts/example-books.json, LICENSE
// Writes: target/examples/cheese-shop-l1.zip to -l8.zip

import { mkdirSync, readFileSync, writeFileSync } from "fs";
import { resolve, dirname, join } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { readLadder } from "../lib/help-page.js";
import { exampleZip, exampleZipName } from "../lib/example-workbooks.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const OUT_DIR = join(ROOT, "target", "examples");

export async function buildExampleWorkbooks(outDir = OUT_DIR) {
  const licence = readFileSync(join(ROOT, "LICENSE"), "utf8");
  mkdirSync(outDir, { recursive: true });
  const written = [];
  for (const step of readLadder(ROOT)) {
    const dir = join(ROOT, "examples", "cheese-shop", step.step.toLowerCase());
    const { book, lines } = loadDiyaGlData(dir);
    const readme = readFileSync(join(dir, "README.md"), "utf8");
    const path = join(outDir, exampleZipName(step.key));
    writeFileSync(path, await exampleZip({ key: step.key, book, lines, readme, licence }));
    written.push(path);
  }
  return written;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  buildExampleWorkbooks().then(
    (written) => console.log(`Example workbooks: ${written.length} zips in ${OUT_DIR}`),
    (error) => {
      console.error(error);
      process.exit(1);
    },
  );
}
