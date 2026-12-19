#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// build-course-pages.js — Build the bookkeeping course's web pages and help
// sidecar from the lesson definitions in app/lib/diya-gl-course-definitions.js.
//
// Usage:
//   node app/bin/build-course-pages.js
//
// Writes:
//   web/spreadsheets.diyaccounting.co.uk/public/courses/<unit code>.html, one per unit
//   web/spreadsheets.diyaccounting.co.uk/public/courses/index.html, the units and their lessons
//   web/spreadsheets.diyaccounting.co.uk/public/courses/bookkeeping.index.json
// The manual section titles come from the manuals' sidecars in public/guides/,
// so run app/bin/build-manuals.js first when a manual changed.

import { writeFileSync, mkdirSync } from "fs";
import { resolve, dirname, join } from "path";
import { fileURLToPath } from "url";

import { COURSE_DIR, courseFiles, manualAnchorTitles } from "../lib/course-pages.js";
import { readLadder, diyaGlBookUrl } from "../lib/help-page.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const PUBLIC_DIR = resolve(ROOT, "web", "spreadsheets.diyaccounting.co.uk", "public");

/** Each ladder step's book on diya-gl.co.uk, by step ("L1"), as the help page's ladder links it. */
export function stepBookUrls() {
  return Object.fromEntries(readLadder(ROOT).map((step) => [step.step, diyaGlBookUrl(step.page, step.key)]));
}

export function main() {
  mkdirSync(join(PUBLIC_DIR, COURSE_DIR), { recursive: true });
  for (const file of courseFiles(manualAnchorTitles(PUBLIC_DIR), stepBookUrls())) {
    writeFileSync(join(PUBLIC_DIR, file.path), file.content);
    console.log(`Course: ${file.path}`);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
