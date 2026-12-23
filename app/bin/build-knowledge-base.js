#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// build-knowledge-base.js — Write knowledge-base.toml, the list of articles, and
// search-index.json, which the knowledge base page searches: every guide section, lesson and article
//
// Usage:
//   node app/bin/build-knowledge-base.js
//
// Reads:  web/spreadsheets.diyaccounting.co.uk/public/articles/*.html
//         app/data/knowledge-base-search.toml
//         web/spreadsheets.diyaccounting.co.uk/public/guides/*.index.json
//         web/spreadsheets.diyaccounting.co.uk/public/courses/bookkeeping.index.json
// Writes: web/spreadsheets.diyaccounting.co.uk/public/knowledge-base.toml
//         web/spreadsheets.diyaccounting.co.uk/public/search-index.json

import { parse as parseTOML } from "smol-toml";
import { readFileSync, writeFileSync, readdirSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { buildKnowledgeBase, buildSearchIndex, renderKnowledgeBaseToml } from "../lib/knowledge-base.js";
import { helpPageEntries, readLadder, readManuals } from "../lib/help-page.js";
import { walkthroughEntries } from "../lib/ladder-pages.js";
import { stepReadme } from "./build-ladder-pages.js";
import { COURSE_DIR, SIDECAR_FILE } from "../lib/course-pages.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..", "..");
const PUBLIC_DIR = resolve(ROOT, "web", "spreadsheets.diyaccounting.co.uk", "public");
const ARTICLES_DIR = resolve(PUBLIC_DIR, "articles");
const SEARCH_TOML = resolve(ROOT, "app", "data", "knowledge-base-search.toml");
const OUTPUT = resolve(PUBLIC_DIR, "knowledge-base.toml");
const INDEX_OUTPUT = resolve(PUBLIC_DIR, "search-index.json");

const articles = readdirSync(ARTICLES_DIR)
  .filter((file) => file.endsWith(".html"))
  .map((file) => ({ id: file.replace(/\.html$/, ""), html: readFileSync(resolve(ARTICLES_DIR, file), "utf8") }))
  .sort((first, second) => first.id.localeCompare(second.id));
const searchEntries = parseTOML(readFileSync(SEARCH_TOML, "utf8")).article || [];

const entries = buildKnowledgeBase(articles, searchEntries);
writeFileSync(OUTPUT, renderKnowledgeBaseToml(entries), "utf8");
console.log(`Knowledge base: ${OUTPUT} (${entries.length} articles)`);

const manuals = readManuals(resolve(PUBLIC_DIR, "guides"));
const index = buildSearchIndex({
  entries,
  manuals,
  helpPages: [...helpPageEntries(manuals), ...walkthroughEntries(readLadder(ROOT), stepReadme)],
  course: JSON.parse(readFileSync(resolve(PUBLIC_DIR, COURSE_DIR, SIDECAR_FILE), "utf8")),
});
writeFileSync(INDEX_OUTPUT, JSON.stringify(index), "utf8");
console.log(`Search index: ${INDEX_OUTPUT} (${index.length} entries)`);
