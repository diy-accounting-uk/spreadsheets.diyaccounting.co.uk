#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// export.js — Extract diya-gl data from a populated Excel package.
//
// Usage:
//   node app/bin/export.js --package bst --source-dir examples/bst-latest --output-dir /tmp/exported
//   node app/bin/export.js --package se --source-dir examples/se-latest --output-dir /tmp/exported
//   node app/bin/export.js --file my-file.xlsx
//   node app/bin/export.js --file my-package.zip --output-dir /tmp/exported
//   node app/bin/export.js --package se --file my-package.zip --output-dir /tmp/exported
//
// --source-dir reads a package the pipeline already unpacked into its own
// directory, and always needs --package to say which product's extractors
// to run. --file takes any of the kinds diya-gl-interchange.js reads -- a
// customer's own download, not a directory this repo laid out -- and writes
// beside that input unless --output-dir says otherwise; --package is
// optional there, since the file itself says which product it is (the
// anchor guard for a single workbook, the sheets a package zip carries for
// the rest). Given anyway, --package is checked against what the file
// sniffs as and a disagreement is refused by name.
//
// book.toml and lines.jsonl are written through app/lib/diya-gl-canonical.js,
// the one form D is compared in, so a re-ordered line, a re-ordered field or
// a formatting difference can never register as a data difference. The
// exported book is validated against the published v2 schemas before it is
// written. --file also emits report.json: R, computed by the JS engine from
// the D just extracted, through the same modules report.js --data uses, so
// one run is the whole extract-recalculate-report loop. Alongside it goes
// overtyped.json, every sum the template computes that this copy of it
// carries as a typed value instead -- present only when the input carried an
// actual workbook to compare against a computed value in the first place.
// --file also emits bookchecks.json: the book checks and warnings
// app/lib/book-checks.js runs over D, for whichever of the five kinds the
// input sniffed as -- the tax data behind the VAT threshold warning comes
// from loadTaxDataForBook, the book's own declared year read straight off
// app/data/, so the figure is real rather than a stand-in constant.

import { readFileSync, writeFileSync, mkdirSync } from "fs";
import { resolve, dirname, basename } from "path";
import { extractBook, extractLines } from "../lib/xlsx-exporter.js";
import { workbookSetFromDirectory } from "../lib/workbook-set.js";
import { canonicalBookToml, canonicalLinesJsonl } from "../lib/diya-gl-canonical.js";
import { stampV5 } from "../lib/diya-gl-v5.js";
import { validateBook, validateLines } from "../lib/diya-gl-schema.js";
import { extractTaxDataFromBook, diyaGlToScenario } from "../lib/diya-gl-loader.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { calculateExpectedTax } from "../lib/tax/income-tax.js";
import { buildReportDocument, serializeReportDocument } from "../lib/report-serializer.js";
import { provisionalTotal } from "../lib/posting-status.js";
import { runBookChecks, bookChecksJson } from "../lib/book-checks.js";
import { loadTaxDataForBook, productOf } from "../lib/product-workbook.js";
import {
  readBookSource,
  AnchorError,
  XlsBookSourceError,
  UnknownBookSourceError,
  InvalidDiyaGlBookError,
  InvalidDiyaGlJsonError,
  PackagePartError,
  ProductNotAvailableError,
} from "../lib/diya-gl-interchange.js";
import { LaterFormatError } from "../lib/app-resources.js";
import { frcSuiteConcepts } from "../lib/frc-suite-concepts-node.js";
import { PRODUCTS } from "../lib/products.js";
import { exitWithUsageOnHelp } from "../lib/cli-help.js";
import { NO_ENTRIES_EXIT_CODE, NoEntriesError } from "../lib/no-entries-error.js";

// A book read through --file whose sniffed product disagrees with the
// --package it was given, so the CLI reports it by name rather than
// building R for the wrong product.
export class PackageMismatchError extends Error {
  constructor(given, actualProductName) {
    super(`--package ${given} was given but the file is a ${actualProductName} workbook`);
    this.name = "PackageMismatchError";
  }
}

// Every error a book source can refuse a read with, named rather than a
// stack trace: --file prints the message and exits, exactly as the anchor
// guard already did before diya-gl-interchange.js grew four more ways a file
// can be rejected.
const NAMED_BOOK_SOURCE_ERRORS = [
  AnchorError,
  XlsBookSourceError,
  UnknownBookSourceError,
  InvalidDiyaGlBookError,
  LaterFormatError,
  InvalidDiyaGlJsonError,
  PackagePartError,
  ProductNotAvailableError,
  PackageMismatchError,
];

function isNamedBookSourceError(err) {
  return NAMED_BOOK_SOURCE_ERRORS.some((ErrorClass) => err instanceof ErrorClass);
}

function parseArgs(argv) {
  const args = argv.slice(2);
  const getArg = (name) => {
    const idx = args.indexOf(name);
    return idx !== -1 && args[idx + 1] ? args[idx + 1] : null;
  };

  const packageName = getArg("--package");
  const sourceDir = getArg("--source-dir");
  const file = getArg("--file");
  const outputDir = getArg("--output-dir");

  const usage =
    "Usage: diya-gl read-workbook --package <bst|taxi|se|ltd> --source-dir <path> --output-dir <path>\n" +
    "   or: diya-gl read-workbook --file <path.xlsx|path.zip> [--package <bst|taxi|se|ltd>] [--output-dir <path>]\n" +
    "Exit 3: the workbook has no entries yet.";
  exitWithUsageOnHelp(argv, usage);

  if (!sourceDir && !file) {
    console.error(usage);
    process.exit(1);
  }
  if (sourceDir && file) {
    console.error("Error: --source-dir and --file are mutually exclusive");
    process.exit(1);
  }
  if (sourceDir && !packageName) {
    console.error(usage);
    process.exit(1);
  }
  if (sourceDir && !outputDir) {
    console.error("Error: --output-dir is required with --source-dir");
    process.exit(1);
  }

  return { packageName, sourceDir, file, outputDir };
}

// R for a (book, lines) pair: the JS engine's own D -> R loop --
// diyaGlToScenario -> calculateFromDiyaGl -> checkCompliance ->
// buildReportDocument -- the same loop report.js's --data mode runs, so the
// CLI's --file mode, report.js and the MCP server's tools never diverge on
// how R is built from the same D. Pure: no disk access, no console output.
// A book holding provisional lines gets their total as `provisional`; no
// figure takes them.
//
// attribute asks for each attributed figure's entryNumbers. A year's book
// lists every line under each total it reaches, which multiplies R's size
// many times over, so the written report.json leaves them out and a caller
// that drills from a figure to its lines asks for them.
export function buildFileReportDocument(book, lines, packageName, productMod, { attribute = false } = {}) {
  const taxData = extractTaxDataFromBook(book, packageName);
  const scenario = diyaGlToScenario(book, lines, packageName);
  const attribution = attribute ? {} : undefined;
  const results = calculateFromDiyaGl(book, lines, packageName, taxData, scenario, { attribution });
  const mergedScenario = { ...scenario, ...scenario.expected };
  const periodEnd = book.documentInfo?.periodCoveredEnd;
  const yearEnd = periodEnd ? new Date(periodEnd).toISOString().slice(0, 10) : null;
  const checks =
    typeof productMod.checkCompliance === "function"
      ? productMod.checkCompliance({ ...results }, mergedScenario, taxData, calculateExpectedTax, yearEnd, { book, lines })
      : [];
  const document = buildReportDocument({
    packageName,
    engine: "js",
    results,
    attribution,
    productMod,
    scenario: mergedScenario,
    taxData,
    checks,
    scenarioName: book.documentInfo?.entriesComment,
    yearEnd,
  });
  const provisional = provisionalTotal(lines);
  return provisional ? { ...document, provisional } : document;
}

function writeReportJson(outputDir, document) {
  writeFileSync(resolve(outputDir, "report.json"), serializeReportDocument(document));
  console.log(`  report.json: ${document.values.length} values`);
}

function writeOvertypedJson(outputDir, overtyped) {
  writeFileSync(resolve(outputDir, "overtyped.json"), `${JSON.stringify(overtyped, null, 2)}\n`);
  const count = Object.keys(overtyped).length;
  console.log(`  overtyped.json: ${count} ${count === 1 ? "cell" : "cells"} typed over a template formula`);
}

// R's calculated cell map alone, the same D -> R half buildFileReportDocument
// runs before it builds a whole report document -- for a caller (the book
// checks, which only read a handful of R's cells for a warning like Ltd's
// distributable-profits one) that has no use for the rest of it.
export function calculatedResultsFor(book, lines, taxData) {
  const packageName = productOf(book);
  const scenario = diyaGlToScenario(book, lines, packageName);
  return calculateFromDiyaGl(book, lines, packageName, taxData, scenario);
}

// The book checks and warnings, run over D with the book's own tax year's
// data behind the VAT threshold warning -- loadTaxDataForBook resolves that
// year from book.documentInfo alone, so this runs the same way whichever of
// the five kinds --file read the book from. Also carries R, so a
// product's own warning that reads the calculated accounts (Ltd's dividend
// warning against distributable profits) sees them here too, not just
// through the report.
async function writeBookChecksJson(outputDir, book, lines) {
  const taxData = await loadTaxDataForBook(book);
  const calculatedResults = calculatedResultsFor(book, lines, taxData);
  const { results } = runBookChecks({ book, lines, taxData, results: calculatedResults });
  writeFileSync(resolve(outputDir, "bookchecks.json"), bookChecksJson(results));
  const failing = results.filter((r) => r.result === "fail").length;
  console.log(`  bookchecks.json: ${results.length} rules, ${failing} failing`);
}

// The whole --file extraction: diya-gl-interchange.js sniffs the input and
// turns it into D (a workbook or a package zip runs the anchor guard and
// the extractors over a workbook set; a diya-gl zip, a JSON file or that
// JSON zipped validate straight against the published schemas), then this
// builds R from that D. --source-dir's CLI path and the MCP server's
// extract_book tool both call this rather than each reaching into
// diya-gl-interchange.js on their own, so a change to how D or R are produced
// can only ever happen in one place.
//
// The product is whichever of the four the file sniffs as; a caller that
// already knows which product it expects (--package, or the MCP tool's own
// argument) passes it as `product` and gets a named refusal when the file
// disagrees, rather than silently reading it as something it is not.
export async function extractBookFromFile(filePath, { product } = {}) {
  const resolvedFile = resolve(filePath);
  const bytes = readFileSync(resolvedFile);
  const {
    product: sniffedProduct,
    book,
    lines,
    overtyped,
  } = await readBookSource(bytes, basename(resolvedFile), { products: PRODUCTS, suiteConcepts: frcSuiteConcepts });
  if (product && product !== sniffedProduct) {
    throw new PackageMismatchError(product, PRODUCTS[sniffedProduct].PRODUCT.name);
  }
  const productMod = PRODUCTS[sniffedProduct];
  const document = buildFileReportDocument(book, lines, sniffedProduct, productMod);
  return { product: sniffedProduct, book, lines, document, overtyped };
}

// The v2 schema validation, then book.toml + lines.jsonl written through
// diya-gl-canonical.js, shared by both --source-dir and --file so the two
// can only ever differ in how they got to (book, lines), never in how that
// pair reaches disk -- which is what the byte-for-byte verification rests on.
function writeDiyaGlData(outputDir, book, lines) {
  const stamped = stampV5(book);
  const bookErrors = validateBook(stamped);
  if (!bookErrors.valid) {
    console.error(`The exported book does not conform to the published v2 book schema:`);
    for (const error of bookErrors.errors) console.error(`  ${error}`);
    process.exit(1);
  }
  const lineErrors = validateLines(lines, stamped);
  if (!lineErrors.valid) {
    console.error(`The exported lines do not conform to the published v2 lines schema:`);
    for (const error of lineErrors.errors.slice(0, 20)) console.error(`  ${error}`);
    if (lineErrors.errors.length > 20) console.error(`  ... and ${lineErrors.errors.length - 20} more`);
    process.exit(1);
  }

  mkdirSync(outputDir, { recursive: true });
  writeFileSync(resolve(outputDir, "lines.jsonl"), canonicalLinesJsonl(lines, stamped));
  writeFileSync(resolve(outputDir, "book.toml"), canonicalBookToml(stamped));

  console.log(`  lines.jsonl: ${lines.length} entries`);
  console.log(`  book.toml: ${Object.keys(stamped).length} tables`);
}

/**
 * A whole book directory from a (book, lines) pair already in hand: book.toml,
 * lines.jsonl, report.json and bookchecks.json, written the way --file writes
 * them. The new-book and roll-forward commands write their output through it.
 * @param {string} outputDir
 * @param {Object} book
 * @param {Array} lines
 */
export async function writeBookDirectory(outputDir, book, lines) {
  const product = productOf(book);
  writeDiyaGlData(outputDir, book, lines);
  writeReportJson(outputDir, buildFileReportDocument(book, lines, product, PRODUCTS[product]));
  await writeBookChecksJson(outputDir, book, lines);
}

async function runFileMode(filePath, outputDirArg, packageName) {
  const resolvedFile = resolve(filePath);
  const resolvedOutput = resolve(outputDirArg || dirname(resolvedFile));

  console.log(`=== export.js ===`);
  console.log(`File:       ${resolvedFile}`);
  console.log(`Output:     ${resolvedOutput}`);

  let extracted;
  try {
    extracted = await extractBookFromFile(resolvedFile, { product: packageName });
  } catch (err) {
    if (isNamedBookSourceError(err)) {
      console.error(err.message);
      process.exit(1);
    }
    throw err;
  }

  const { product, book, lines, document, overtyped } = extracted;
  console.log(`Package:    ${product}`);
  writeDiyaGlData(resolvedOutput, book, lines);
  writeReportJson(resolvedOutput, document);
  if (overtyped) writeOvertypedJson(resolvedOutput, overtyped);
  await writeBookChecksJson(resolvedOutput, book, lines);

  console.log(`\nExported ${lines.length} transactions to ${resolvedOutput}`);
}

async function main() {
  const { packageName, sourceDir, file, outputDir } = parseArgs(process.argv);
  if (packageName && !PRODUCTS[packageName]) {
    console.error(`Unknown package: ${packageName}. Available: ${Object.keys(PRODUCTS).join(", ")}`);
    process.exit(1);
  }

  if (file) {
    await runFileMode(file, outputDir, packageName);
    return;
  }

  const productMod = PRODUCTS[packageName];
  const resolvedSource = resolve(sourceDir);
  const resolvedOutput = resolve(outputDir);

  console.log(`=== export.js ===`);
  console.log(`Package:    ${packageName}`);
  console.log(`Source:     ${resolvedSource}`);
  console.log(`Output:     ${resolvedOutput}`);

  const set = await workbookSetFromDirectory(resolvedSource);
  if (set.names().length === 0) {
    console.error(`No xlsx file found in ${resolvedSource}`);
    process.exit(1);
  }

  const lines = await extractLines(set, packageName);
  const book = await extractBook(set, packageName, lines, productMod.CELL_MAP);
  writeDiyaGlData(resolvedOutput, book, lines);
  console.log(`\nExported ${lines.length} transactions to ${resolvedOutput}`);
}

// Only run as a CLI when invoked directly; a caller importing
// extractBookFromFile or buildFileReportDocument (the MCP server does both)
// must never trigger a second, argv-driven run of this file's own main().
if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    if (err instanceof NoEntriesError) {
      console.error(err.message);
      process.exit(NO_ENTRIES_EXIT_CODE);
    }
    console.error(err);
    process.exit(1);
  });
}
