#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// browser-engine-smoke.mjs — import an installed package's dist/browser/
// engine and validators the way a site that copies them does, and run one
// example book through them. The resource loader reads the files from the
// browser directory with the layout a site serves them under: schema/<file>
// from schema/, everything else from assets/. Prints one JSON line.
//
//   node browser-engine-smoke.mjs <dist/browser directory> <example book directory>

import { readFileSync } from "fs";
import { resolve } from "path";
import { pathToFileURL } from "url";

const [browserDir, exampleDir] = process.argv.slice(2).map((arg) => resolve(arg));
if (!browserDir || !exampleDir) {
  console.error("usage: browser-engine-smoke.mjs <dist/browser directory> <example book directory>");
  process.exit(2);
}

const engine = await import(pathToFileURL(resolve(browserDir, "diya-gl-engine.js")).href);
const validators = await import(pathToFileURL(resolve(browserDir, "diya-gl-validators.js")).href);

const fileOf = (path) => (path.startsWith("schema/") ? resolve(browserDir, path) : resolve(browserDir, "assets", path));
const resources = {
  readText: async (path) => readFileSync(fileOf(path), "utf8"),
  readBinary: async (path) => new Uint8Array(readFileSync(fileOf(path))),
};

await engine.loadSchemasFrom(resources);
const linesText = readFileSync(resolve(exampleDir, "lines.jsonl"), "utf8");
const { book, lines } = engine.parseDiyaGlData(readFileSync(resolve(exampleDir, "book.toml"), "utf8"), linesText);
const bookValidation = engine.validateBook(book);
const taxData = await engine.loadTaxDataForBook(book, { resources });
const scenario = engine.diyaGlToScenario(book, lines, "bst");
const results = engine.calculateFromDiyaGl(book, lines, "bst", taxData, { ...scenario, ...scenario.expected });
// The standalone validator for the book's own schema version, run on each line
// as the file holds it (the parsed lines carry dates as Date objects).
const validateLines = validators[`validateLines${engine.schemaVersionOf(book).toUpperCase()}`];
const rawLines = linesText
  .split("\n")
  .filter(Boolean)
  .map((line) => JSON.parse(line));

console.log(
  JSON.stringify({
    bookValid: bookValidation.valid,
    lines: lines.length,
    resultKeys: Object.keys(results).length,
    validators: Object.keys(validators).sort(),
    linesValid: rawLines.every((line) => validateLines(line)),
  }),
);
