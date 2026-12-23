#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// link-workbook-help.js — Put the links to the web manuals on the workbook
// templates (app/lib/workbook-help-links.js holds the list).
//
// Usage:
//   node app/bin/link-workbook-help.js --list               # print each file, sheet, cell, address and words
//   node app/bin/link-workbook-help.js --output-dir target/help-links   # write linked copies, leave the templates
//   node app/bin/link-workbook-help.js --in-place           # write the templates
//
// Safe to run again: a link that is already there is left alone.

import { mkdirSync, readFileSync, writeFileSync } from "fs";
import { dirname, join, resolve } from "path";
import { fileURLToPath } from "url";
import { HELP_LINKS, withHelpLinks } from "../lib/workbook-help-links.js";

const TEMPLATES = resolve(dirname(fileURLToPath(import.meta.url)), "..", "templates");

export async function linkTemplates(outputDir) {
  const written = [];
  for (const file of new Set(HELP_LINKS.map((link) => join(link.product, link.file)))) {
    const links = HELP_LINKS.filter((link) => join(link.product, link.file) === file);
    const result = await withHelpLinks(readFileSync(join(TEMPLATES, file)), links);
    const target = join(outputDir, file);
    mkdirSync(dirname(target), { recursive: true });
    if (result.written.length > 0 || outputDir !== TEMPLATES) writeFileSync(target, result.bytes);
    written.push({ file, links: result.written.length });
  }
  return written;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const out = args[args.indexOf("--output-dir") + 1];
  if (args.includes("--list")) {
    for (const link of HELP_LINKS) {
      const words = link.words ?? "(words unchanged)";
      console.log([join(link.product, link.file), link.sheet, link.cell, link.url, words].join(" | "));
    }
  } else if (args.includes("--in-place") || (args.includes("--output-dir") && out)) {
    const target = args.includes("--in-place") ? TEMPLATES : resolve(out);
    for (const { file, links } of await linkTemplates(target)) console.log(`${file}: ${links} links written`);
  } else {
    console.error("Give --list, --output-dir <dir> or --in-place");
    process.exit(1);
  }
}
