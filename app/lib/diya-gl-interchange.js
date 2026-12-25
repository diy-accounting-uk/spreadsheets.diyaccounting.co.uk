// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-interchange.js — what a byte array handed to the CLI, the MCP
// server or the books page actually is, and the one place that turns it
// into D (a diya-gl book and its lines) or back into bytes. Every caller
// sniffs and reads through detectBookSource/readBookSource, so a file that
// loads in one loads in all; every caller writes through
// writeDiyaGlZip/writeBookJson, so a download from one matches an export
// from another byte-for-byte.
//
// Nine byte kinds, told apart by content, never by file extension: a
// workbook, the zip a single-workbook package ships as, the zip a
// multi-file package ships as, this module's own zip (book.toml +
// lines.jsonl), that pair as one JSON file, the same JSON zipped, an Inline
// XBRL accounts document, a plain XBRL instance, and the legacy .xls this
// pipeline cannot read directly. A customer's upload can be any of the first
// six under any name at all -- a renamed .xlsx is still a workbook -- so the
// kind is decided by what the bytes actually contain.
//
// Reading a workbook or its package zip runs the pipeline export.js has
// always run: the anchor guard, then the extractors and book builder
// --source-dir uses, over a workbook set built from the bytes themselves.
// Nothing here touches fs, os or path, so the same read serves the CLI, the
// MCP server and the page.
//
// overtype-sidecar.js is the one exception to a static import: it resolves
// its template path from import.meta.url at its own module's top level, so
// merely importing it -- not calling anything in it -- already fails under
// a bundle's browser stubs for path/url. It is imported dynamically, inside
// the one function that needs it, so loading this module never loads that
// one until a workbook is actually read.

import JSZip from "jszip";
import { parse as parseTOML } from "smol-toml";
import { extractBook, extractLines, bstExtractionMap, productIdOf, SCHEMA_PRODUCT_NAMES, ltdNotCarried } from "./xlsx-exporter.js";
import { validateBstAnchors } from "./anchors/bst.js";
import { validateTaxiAnchors, isTaxiInputCell } from "./anchors/taxi.js";
import { SE_ANCHORS, isSeInputCell, seTemplatePaths } from "./anchors/se.js";
import { validateLtdAnchors } from "./anchors/ltd.js";
import { AnchorError, validateAnchors } from "./anchors/run.js";
import { workbookSetFromWorkbook, workbookSetFromZipBytes, workbookBaseName, isWorkbookEntry } from "./workbook-set.js";
import { buildSheetMap } from "./spreadsheet-runner.js";
import { isUnknownField, validateBook, validateLines } from "./diya-gl-schema.js";
import { canonicalBookToml, canonicalLinesJsonl, lineOrderOf, orderedBookTopLevel, orderedLine } from "./diya-gl-canonical.js";
import { serializeReportDocument } from "./report-serializer.js";
import { readDiyaGlFiles } from "./diya-gl-loader.js";
import { migrateToV5, stampV5 } from "./diya-gl-v5.js";
import { sniffIxbrl, readIxbrlSet, checkSameReport, IxbrlError } from "./ixbrl-reader.js";
import { mapIxbrlAccounts } from "./ixbrl-accounts.js";
import { buildIxbrlSummaryBooks } from "./ixbrl-summary-book.js";
import * as bst from "../products/bst.js";

export { AnchorError };

const JSON_FORMAT = "diya-gl";
const JSON_VERSION = 1;

// A file written before the format's name changed from "diya-gl-books" to
// "diya-gl" carries the old name in its "format" field. The version number
// alone did not change, so a legacy file still reads once its format name is
// recognised here -- the writer only ever emits JSON_FORMAT.
const LEGACY_JSON_FORMATS = ["diya-gl-books"];

// The workbook every multi-file package is built around; its siblings say
// which product the package is.
const PACKAGE_HUB = "Financialaccounts.xlsx";

// What each product is called where a customer reads the message.
const PRODUCT_LABELS = { bst: "Basic Sole Trader", taxi: "Taxi Driver", se: "Self Employed", ltd: "Limited Company" };

/** A byte array that sniffs as none of the six kinds this module reads. */
export class UnknownBookSourceError extends Error {
  constructor(name) {
    super(
      `${name ? `"${name}"` : "This file"} is not one of the kinds diya-gl reads: a Basic Sole Trader workbook (.xlsx), ` +
        `its package zip, a diya-gl zip, a diya-gl JSON file, that JSON zipped, or an iXBRL accounts file.`,
    );
    this.name = "UnknownBookSourceError";
  }
}

/** The legacy .xls container, which this pipeline cannot read directly. */
export class XlsBookSourceError extends Error {
  constructor(name) {
    super(`${name ? `"${name}"` : "This file"} is the older .xls format. Open it in Excel or LibreOffice and save it as .xlsx.`);
    this.name = "XlsBookSourceError";
  }
}

/** One workbook out of a package, uploaded on its own. */
export class PackagePartError extends Error {
  constructor(name, part) {
    super(`${name ? `"${name}"` : "This file"} is ${part}. Put all the workbooks of the package in one .zip file and open that.`);
    this.name = "PackagePartError";
  }
}

/** A package of a product this build has no module for. */
export class ProductNotAvailableError extends Error {
  constructor(name, product, available) {
    const reads = available.map((id) => PRODUCT_LABELS[id]).join(", ");
    super(`${name ? `"${name}"` : "This file"} is a ${PRODUCT_LABELS[product]} package; this build reads ${reads} DIYA-GL books only.`);
    this.name = "ProductNotAvailableError";
  }
}

/** A diya-gl zip or JSON whose book or lines fail the published v2 schemas. */
export class InvalidDiyaGlBookError extends Error {
  constructor(errors) {
    const faults = errors.map((e) => `  - ${e}`).join("\n");
    super(
      errors.some(isUnknownField)
        ? `This DIYA-GL book was made with a newer version of DIYA-GL, or holds a field that no version knows. Reload this page, or update DIYA-GL, and open the book again. The schema's words:\n${faults}`
        : `This diya-gl book does not conform to the published schemas:\n${faults}`,
    );
    this.name = "InvalidDiyaGlBookError";
    this.errors = errors;
  }
}

/** A JSON file that is not this module's own diya-gl format. */
export class InvalidDiyaGlJsonError extends Error {
  constructor(why) {
    super(`This JSON file is not a diya-gl book: ${why}`);
    this.name = "InvalidDiyaGlJsonError";
  }
}

// ============================================================================
// detectBookSource — content, never extension
// ============================================================================

const ZIP_MAGIC = [0x50, 0x4b, 0x03, 0x04];
const EMPTY_ZIP_MAGIC = [0x50, 0x4b, 0x05, 0x06];
const OLE_MAGIC = [0xd0, 0xcf, 0x11, 0xe0];

function startsWithBytes(bytes, magic) {
  if (bytes.length < magic.length) return false;
  for (let i = 0; i < magic.length; i++) if (bytes[i] !== magic[i]) return false;
  return true;
}

function isZipContainer(bytes) {
  return startsWithBytes(bytes, ZIP_MAGIC) || startsWithBytes(bytes, EMPTY_ZIP_MAGIC);
}

// A UTF-8 BOM and any leading whitespace sit outside what "starts with {"
// means to a reader; both are skipped before the first real byte is judged.
function looksLikeJsonObject(bytes) {
  let start = 0;
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) start = 3;
  for (let i = start; i < bytes.length; i++) {
    const byte = bytes[i];
    if (byte === 0x20 || byte === 0x09 || byte === 0x0a || byte === 0x0d) continue;
    return byte === 0x7b; // "{"
  }
  return false;
}

function decodeText(bytes) {
  return new TextDecoder("utf-8").decode(bytes);
}

// Which of the five zip-shaped kinds this container is, read from its own
// entry list rather than the name it arrived under. A container that fails
// to open as a zip at all (a corrupted download, or four bytes that merely
// happen to start a zip) is unknown rather than a thrown error here --
// detectBookSource never throws, only readBookSource does.
async function zipKind(bytes) {
  let zip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch {
    return "unknown";
  }
  const entries = Object.keys(zip.files).filter((name) => !zip.files[name].dir);
  const lower = entries.map((name) => name.toLowerCase());

  if (lower.includes("xl/workbook.xml")) return "workbook";

  const hasLines = lower.includes("lines.jsonl");
  const workbookEntries = entries.filter(isWorkbookEntry);
  if (!hasLines && workbookEntries.length === 1) return "package-zip";
  if (
    !hasLines &&
    workbookEntries.length > 1 &&
    workbookEntries.some((entry) => workbookBaseName(entry).toLowerCase() === PACKAGE_HUB.toLowerCase())
  ) {
    return "package-set";
  }

  if (hasLines) return "diya-gl-zip";

  const jsonEntries = entries.filter((name) => name.toLowerCase().endsWith(".json"));
  if (jsonEntries.length === 1 && entries.length === 1) return "json-zip";

  const documents = entries.filter((name) => !name.toUpperCase().startsWith("META-INF/"));
  if (documents.length > 0) {
    const sniffed = await Promise.all(documents.map(async (name) => sniffIxbrl(await zip.file(name).async("uint8array"))));
    if (sniffed.every(Boolean)) return "ixbrl-zip";
  }

  return "unknown";
}

/**
 * What a byte array is, decided by its content: a zip container's own entry
 * list, the OLE magic number the legacy .xls format opens with, or text
 * beginning "{". Never by the name it arrived under -- name is a hint for
 * error messages only.
 * @param {Uint8Array} bytes
 * @param {string} [name] - a hint for messages, not for detection
 * @returns {Promise<"workbook"|"package-zip"|"package-set"|"diya-gl-zip"|"json-zip"|"json"|"ixbrl"|"xbrl"|"ixbrl-zip"|"xls"|"unknown">}
 */
export async function detectBookSource(bytes, name) {
  void name; // content decides the kind; the name is a hint for a caller's own error messages, never for detection
  if (isZipContainer(bytes)) return zipKind(bytes);
  if (startsWithBytes(bytes, OLE_MAGIC)) return "xls";
  if (looksLikeJsonObject(bytes)) return "json";
  return sniffIxbrl(bytes) ?? "unknown";
}

// ============================================================================
// readBookSource
// ============================================================================

// A single workbook that is one file of a package, recognised by the sheets
// it carries and never by the name it arrived under. Every sheet listed must
// be present; month tabs are left out because a non-March year end renames
// them.
const PACKAGE_PART_SHEETS = [
  {
    part: "the hub workbook of a nine-file Self Employed package",
    sheets: ["Business Details", "SE Full", "Profit & Loss Account", "Wagesinterface", "StockControl"],
  },
  { part: "the hub workbook of a multi-file Company package", sheets: ["OpenAccounts", "TrialBalance", "CorporationTax", "CT600"] },
  { part: "the sales journal of a multi-file package", sheets: ["OpeningDebtors", "ClosingDebtors"] },
  { part: "the purchases journal of a multi-file package", sheets: ["OpeningCreditors", "ClosingCreditors"] },
  { part: "the fixed asset schedule of a multi-file package", sheets: ["Schedule", "FAreconciliation", "HPfinance"] },
  { part: "the VAT workbook of a multi-file package", sheets: ["VATQtr1", "Vatinterface"] },
  { part: "the invoice workbook of a multi-file package", sheets: ["Invoice Template", "Invoice Database", "Customer Details"] },
  { part: "the payslips workbook of a package, or of the Payslip package", sheets: ["Employee", "Payslips", "Payment"] },
];

// A bank or cash book carries the twelve month tabs and nothing else, in any
// rotation, so it has no named sheet of its own to key on.
const MONTH_TABS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const BANK_BOOK_PART = "a bank or cash book of a multi-file package";

// The sheets the Taxi Driver template carries and the Basic Sole Trader
// template has not got.
const TAXI_ONLY_SHEETS = ["VitalTax", "Draft Tax calculation", "Wages Forecast"];

function packagePartOf(sheetNames) {
  for (const { part, sheets } of PACKAGE_PART_SHEETS) {
    if (sheets.every((sheet) => sheetNames.has(sheet))) return part;
  }
  const tabs = [...sheetNames];
  if (tabs.length === MONTH_TABS.length && tabs.every((tab) => MONTH_TABS.includes(tab))) return BANK_BOOK_PART;
  return null;
}

// Which product a set of workbooks came from, read from the files it carries
// and the sheets on them. The package-part check runs ahead of the anchor
// guard because the Self Employed hub carries a Business Details and an SE
// Short sheet of its own: what tells it apart is SE Full, Wagesinterface and
// StockControl, which the single-file templates have not got.
//
// A set of one workbook is either Basic Sole Trader or Taxi Driver, told
// apart by the sheets only the Taxi template carries, and then held to that
// product's anchor table alone: a Taxi workbook whose template has drifted
// is refused against the Taxi table, naming the drift, and a workbook with
// none of the Taxi sheets is held to the Basic Sole Trader table. A hub carried alongside at least one sibling file is a package:
// Ltd's own hub keeps Currentaccount.xlsx beside it, so a package that isn't
// Ltd is read as Self Employed here, missing or renamed sibling included --
// the anchor guard (readWorkbookSource, over SE_ANCHORS) is what actually
// names a missing or swapped file, this sniff only picks which table to run.
//
// The books page calls this through the engine bundle, over the set its own
// xlsx-cells.js opened, so the page and the CLI pick the same product from
// the same bytes. name is the name the upload arrived under, for messages
// only; the answer is bst, taxi, se or ltd.
export async function sniffProduct(set, name) {
  if (set.has(PACKAGE_HUB) && set.names().length > 1) {
    return set.has("Currentaccount.xlsx") ? "ltd" : "se";
  }
  if (set.names().length !== 1) throw new UnknownBookSourceError(name);

  const workbookName = set.names()[0];
  const sheetNames = new Set((await buildSheetMap(await set.zip(workbookName))).keys());
  const part = packagePartOf(sheetNames);
  if (part) throw new PackagePartError(workbookName, part);

  const bytes = await set.bytes(workbookName);
  if (TAXI_ONLY_SHEETS.some((sheet) => sheetNames.has(sheet))) {
    await validateTaxiAnchors(bytes);
    return "taxi";
  }
  await validateBstAnchors(bytes);
  return "bst";
}

// A workbook uploaded on its own is addressed by the name it arrived under,
// so nothing downstream that notices a file name sees anything odd.
function uploadedWorkbookName(name) {
  return name && /\.xlsx$/i.test(name) ? workbookBaseName(name) : "workbook.xlsx";
}

// The overtype sidecar's Taxi baseline: a workbook the generator builds
// fresh for the book's own tax year, since taxi-excel.xlsx's own Sales
// formulas sit on the wrong rows for any other year (the generator rebuilds
// all twelve Sales sheets a package's own year runs against). Every other
// sheet's formulas are the template's own, so this is the one baseline every
// Taxi upload is read against, cached by tax year the way overtype-sidecar.js
// caches a file path. Imported dynamically for the same reason
// overtype-sidecar.js itself is: product-workbook.js's own dependents
// resolve paths and read the filesystem, which the browser bundle's
// node-absent stubs cannot do until a Taxi workbook is actually read.
async function taxiOvertypeTemplate(book) {
  const [{ generateSpreadsheet }, { loadTaxDataForBook, taxYearFileName }, { nodeResourceLoader }] = await Promise.all([
    import("./generator.js"),
    import("./product-workbook.js"),
    import("./app-resources.js"),
  ]);

  const resources = nodeResourceLoader();
  const taxYearName = taxYearFileName(new Date(book.documentInfo.periodCoveredEnd), "se");
  const taxData = await loadTaxDataForBook(book, { resources, taxYearName });
  const productMeta = parseTOML(await resources.readText("templates/taxi/meta.toml"));

  return {
    key: `taxi:${taxYearName}`,
    load: async () => {
      const templateBuffer = await resources.readBinary(`templates/taxi/${productMeta.template.spreadsheet}`);
      return generateSpreadsheet(templateBuffer, taxData, productMeta.sheets);
    },
  };
}

async function readWorkbookSource(kind, bytes, name, deps) {
  const products = deps.products ?? { bst };
  const set = kind === "workbook" ? await workbookSetFromWorkbook(uploadedWorkbookName(name), bytes) : await workbookSetFromZipBytes(bytes);

  const product = await sniffProduct(set, name);
  const productMod = products[product];
  if (!productMod) throw new ProductNotAvailableError(name, product, Object.keys(products));

  if (product === "se") await validateAnchors(set, SE_ANCHORS, PRODUCT_LABELS.se);
  else if (product === "ltd") await validateLtdAnchors(set);

  const extractionMap = product === "bst" || product === "taxi" ? bstExtractionMap(product) : undefined;
  const lines = await extractLines(set, product, extractionMap);
  const book = await extractBook(set, product, lines, productMod.CELL_MAP);

  const source = { kind, product, book, lines, workbookSet: set };
  if (product === "ltd") {
    const { trialBalance } = await import("./book-queries.js");
    source.notCarried = await ltdNotCarried(set, book, trialBalance(book, lines).accounts);
  }
  if (product === "bst") {
    const { overtypedCells } = await import("./overtype-sidecar.js");
    source.overtyped = await overtypedCells(set, { extractionMap, reportLabels: productMod.cellLabels() });
  } else if (product === "se") {
    const { overtypedCells } = await import("./overtype-sidecar.js");
    source.overtyped = await overtypedCells(set, { isInputCell: isSeInputCell, templates: await seTemplatePaths() });
  } else if (product === "taxi") {
    const { overtypedCells } = await import("./overtype-sidecar.js");
    source.overtyped = await overtypedCells(set, {
      extractionMap,
      isInputCell: (file, sheet, cellRef) => isTaxiInputCell(sheet, cellRef),
      templates: { "*": await taxiOvertypeTemplate(book) },
      reportLabels: productMod.cellLabels(),
    });
  }
  return source;
}

// Both the diya-gl zip's and the JSON's book and lines pass through the same
// gate before a caller ever sees them: the published schema of the version
// the book was saved as, book then lines against it, every violation named
// rather than the first one only. A book that passes then reads as v5.
function validated(kind, book, lines) {
  const bookErrors = validateBook(book);
  const lineErrors = validateLines(lines, book);
  const errors = [...(bookErrors.valid ? [] : bookErrors.errors), ...(lineErrors.valid ? [] : lineErrors.errors)];
  if (errors.length > 0) throw new InvalidDiyaGlBookError(errors);
  return { kind, ...migrateToV5(book, lines) };
}

async function readDiyaGlZipSource(bytes) {
  const zip = await JSZip.loadAsync(bytes);
  const entries = Object.keys(zip.files).filter((name) => !zip.files[name].dir);
  const bookEntry = entries.find((name) => name.toLowerCase() === "book.toml");
  const linesEntry = entries.find((name) => name.toLowerCase() === "lines.jsonl");
  if (!bookEntry || !linesEntry) {
    const missing = [!bookEntry ? "book.toml" : null, !linesEntry ? "lines.jsonl" : null].filter(Boolean);
    throw new InvalidDiyaGlBookError([`the zip is missing ${missing.join(" and ")}`]);
  }
  const bookToml = await zip.file(bookEntry).async("string");
  const linesRaw = await zip.file(linesEntry).async("string");
  const { book, lines } = readDiyaGlFiles(bookToml, linesRaw);
  const source = validated("diya-gl-zip", book, lines);
  // A zip carries no product of its own beside the book, the way the JSON
  // form does, so the book's own field is the only thing that names it.
  const product = declaredProductOf(source.book);
  if (!product) throw new InvalidDiyaGlBookError([`the book declares no product: ${undeclaredProduct(source.book)}`]);
  const documents = await readDiyaGlZipDocuments(zip);
  return { ...source, product, ...(Object.keys(documents).length > 0 && { documents }) };
}

// The document files a diya-gl zip carries beside the book, under documents/.
async function readDiyaGlZipDocuments(zip) {
  const files = Object.keys(zip.files).filter((name) => !zip.files[name].dir && name.startsWith("documents/"));
  return Object.fromEntries(await Promise.all(files.map(async (name) => [name, await zip.file(name).async("uint8array")])));
}

/**
 * The document files a diya-gl zip carries beside the book.
 * @param {Uint8Array} bytes - the zip
 * @returns {Promise<Object<string, Uint8Array>>} keyed by the file's path under documents/
 */
export async function documentsOfDiyaGlZip(bytes) {
  return readDiyaGlZipDocuments(await JSZip.loadAsync(bytes));
}

// The product a book declares for itself. The schema leaves the field
// optional and its enum also carries three Payslip products, so a book can
// reach here declaring nothing this pipeline reads or writes.
function declaredProductOf(book) {
  const schemaName = book.entityInformation?.["diya-gl:product"];
  return schemaName === undefined ? undefined : productIdOf(schemaName);
}

function undeclaredProduct(book) {
  const schemaName = book.entityInformation?.["diya-gl:product"];
  return (
    `entityInformation."diya-gl:product" is ${JSON.stringify(schemaName)}, ` +
    `and the products diya-gl carries are ${Object.values(SCHEMA_PRODUCT_NAMES).join(", ")}`
  );
}

// { "format": "diya-gl", "version": 1, "product": "bst", "book": {...}, "lines": [...] }
// A file saved before the format's rename still reads: its "format" is one
// of LEGACY_JSON_FORMATS rather than JSON_FORMAT.
function parseJsonDocument(text) {
  let document;
  try {
    document = JSON.parse(text);
  } catch (cause) {
    throw new InvalidDiyaGlJsonError(`the text does not parse as JSON (${cause.message})`);
  }
  if (document.format !== JSON_FORMAT && !LEGACY_JSON_FORMATS.includes(document.format)) {
    const expected = [JSON_FORMAT, ...LEGACY_JSON_FORMATS].map((f) => JSON.stringify(f)).join(" or ");
    throw new InvalidDiyaGlJsonError(`expected "format": ${expected}, found ${JSON.stringify(document.format)}`);
  }
  if (document.version !== JSON_VERSION) {
    throw new InvalidDiyaGlJsonError(`expected "version": ${JSON_VERSION}, found ${JSON.stringify(document.version)}`);
  }
  const products = Object.keys(SCHEMA_PRODUCT_NAMES);
  if (!products.includes(document.product)) {
    throw new InvalidDiyaGlJsonError(`expected "product" to be one of ${products.join(", ")}, found ${JSON.stringify(document.product)}`);
  }
  if (!document.book || !Array.isArray(document.lines)) {
    throw new InvalidDiyaGlJsonError(`missing "book" or "lines"`);
  }
  // A book that declares its own product is the authority the schema gate
  // judges; one that declares none takes the document's word for it.
  const schemaName = document.book.entityInformation?.["diya-gl:product"];
  if (schemaName !== undefined && productIdOf(schemaName) !== document.product) {
    throw new InvalidDiyaGlJsonError(
      `"product": ${JSON.stringify(document.product)} disagrees with the book's own ` +
        `entityInformation."diya-gl:product": ${JSON.stringify(schemaName)}`,
    );
  }
  return document;
}

function readJsonSource(bytes) {
  const document = parseJsonDocument(decodeText(bytes));
  return { ...validated("json", document.book, document.lines), product: document.product };
}

async function readJsonZipSource(bytes) {
  const zip = await JSZip.loadAsync(bytes);
  const entryName = Object.keys(zip.files).find((name) => !zip.files[name].dir);
  const text = await zip.file(entryName).async("string");
  const document = parseJsonDocument(text);
  return { ...validated("json-zip", document.book, document.lines), product: document.product };
}

// An accounts file stands for two Company books, the file's own year and the
// year before, each a summary with one line per tagged line. The comparative
// pair, the accounts figures and the facts no figure uses ride beside them.
async function readIxbrlSource(kind, source, deps) {
  const accounts = mapIxbrlAccounts(source, deps.expect, { suiteConcepts: deps.suiteConcepts });
  const summary = await buildIxbrlSummaryBooks(accounts, { resources: deps.resources });
  const current = validated(kind, summary.book, summary.lines);
  const prior = validated(kind, summary.comparative.book, summary.comparative.lines);
  return {
    ...current,
    product: "ltd",
    comparative: { book: prior.book, lines: prior.lines },
    accounts,
    unmapped: accounts.unmapped,
    differences: summary.differences,
  };
}

// The directories of a Companies House package that hold the company's own
// accounts, in the order they are looked for.
const PACKAGE_ENTRY_DIRECTORIES = ["reports/english", "accounts", "subsidiary-accounts"];
const PACKAGE_WELSH_DIRECTORY = "reports/welsh";

const directoryOf = (entry) => entry.slice(0, Math.max(0, entry.lastIndexOf("/")));

// A zip of iXBRL documents is one document set when its files sit together,
// or a Companies House package when they sit in directories. A package is
// read through its entry directory; a Welsh package is also compared with its
// Welsh directory, as Companies House compares the two.
async function readIxbrlZipSource(bytes) {
  const zip = await JSZip.loadAsync(bytes);
  const entries = Object.keys(zip.files)
    .filter((name) => !zip.files[name].dir && !name.toUpperCase().startsWith("META-INF/"))
    .sort();
  const documentOf = async (entry) => ({ name: entry, bytes: await zip.file(entry).async("uint8array") });

  const directories = new Map();
  for (const entry of entries) {
    const directory = directoryOf(entry);
    directories.set(directory, [...(directories.get(directory) ?? []), entry]);
  }
  if (directories.size === 1 && directories.has("")) return readIxbrlSet(await Promise.all(entries.map(documentOf)));

  for (const [directory, members] of directories) {
    if (members.length > 1)
      throw new IxbrlError(`The zip holds more than one accounts file in "${directory}/"; a package folder holds one.`);
  }
  const entryDirectory = PACKAGE_ENTRY_DIRECTORIES.find((directory) => directories.has(directory));
  if (!entryDirectory) {
    throw new IxbrlError(
      directories.size === 1
        ? "The zip holds accounts in a folder diya-gl does not recognise; drop the accounts file on its own."
        : "The zip holds several folders and none is the company's own accounts; drop the accounts file on its own.",
    );
  }
  const read = readIxbrlSet([await documentOf(directories.get(entryDirectory)[0])]);
  if (entryDirectory === "reports/english" && directories.has(PACKAGE_WELSH_DIRECTORY)) {
    const welsh = readIxbrlSet([await documentOf(directories.get(PACKAGE_WELSH_DIRECTORY)[0])]);
    checkSameReport(read, welsh, "English", "Welsh");
  }
  return read;
}

/**
 * Turn several files dropped together into D. Files that are all iXBRL
 * documents are one document set. One file is read as readBookSource reads it.
 * @param {Array<{name: string, bytes: Uint8Array}>} files
 * @param {Object} [deps] - as readBookSource
 * @returns {Promise<Object>} as readBookSource
 */
export async function readBookSources(files, deps = {}) {
  if (files.length === 1) return readBookSource(files[0].bytes, files[0].name, deps);
  const kinds = await Promise.all(files.map((file) => detectBookSource(file.bytes, file.name)));
  if (kinds.every((kind) => kind === "ixbrl" || kind === "xbrl")) {
    return readIxbrlSource("ixbrl", readIxbrlSet(files), deps);
  }
  throw new IxbrlError("Drop the accounts files on their own.");
}

/**
 * Turn a byte array into D: the book and its lines, whichever of the kinds
 * it sniffs as. The CLI's --file mode, the MCP server's extract_book
 * tool and the books page all call this, so a file that loads in one loads
 * in all.
 * @param {Uint8Array} bytes
 * @param {string} [name] - a hint for error messages
 * @param {Object} [deps] - {products}: product id to product module; {suiteConcepts}: the FRC suite concept resolver of ixbrl-accounts.js
 *   (CELL_MAP, cellLabels()) for the products this caller can read;
 *   defaults to app/products/bst.js alone. {expect, resources} serve an
 *   iXBRL accounts file: what the page expects of the file (company number,
 *   period, regime), and the loader of the tax year's data.
 * @returns {Promise<{kind: string, product?: string, book: Object, lines: Array, overtyped?: Object, workbookSet?: Object, notCarried?: Array<{path: string, reason: string}>, comparative?: {book: Object, lines: Array}, accounts?: Object, unmapped?: Array, differences?: string[]}>}
 */
export async function readBookSource(bytes, name, deps = {}) {
  const kind = await detectBookSource(bytes, name);
  switch (kind) {
    case "workbook":
    case "package-zip":
    case "package-set":
      return readWorkbookSource(kind, bytes, name, deps);
    case "diya-gl-zip":
      return readDiyaGlZipSource(bytes);
    case "json":
      return readJsonSource(bytes);
    case "json-zip":
      return readJsonZipSource(bytes);
    case "ixbrl":
    case "xbrl":
      return readIxbrlSource(kind, bytes, deps);
    case "ixbrl-zip":
      return readIxbrlSource(kind, await readIxbrlZipSource(bytes), deps);
    case "xls":
      throw new XlsBookSourceError(name);
    default:
      throw new UnknownBookSourceError(name);
  }
}

// ============================================================================
// Writers
// ============================================================================

/**
 * D as one JSON file: the same book and lines a diya-gl zip carries, in the
 * schema's own key order, two-space indented and newline-terminated.
 * @param {Object} book - parsed book.toml
 * @param {Array} lines - parsed lines.jsonl entries
 * @returns {string}
 */
export function writeBookJson(book, lines) {
  const product = declaredProductOf(book);
  if (!product) throw new Error(`This book declares no product to write: ${undeclaredProduct(book)}.`);
  const stamped = stampV5(book);
  const document = {
    format: JSON_FORMAT,
    version: JSON_VERSION,
    product,
    book: orderedBookTopLevel(stamped),
    lines: [...lines].sort(lineOrderOf(stamped)).map((line) => orderedLine(line, stamped)),
  };
  return JSON.stringify(document, null, 2) + "\n";
}

// The instant every write stamps its zip entries with, so two writes of the
// same book -- run a minute, or a day, apart -- produce byte-identical
// bytes. The value itself carries no meaning; it only has to be constant.
const ZIP_ENTRY_DATE = new Date(Date.UTC(1980, 0, 1));

/**
 * D, and as much of R as the caller has, as one zip: book.toml, lines.jsonl,
 * report.json always, bookchecks.json and overtyped.json when given. The
 * file bytes are exactly what export.js writes, through the same canonical
 * writers and the same report serializer, so a download from the page and a
 * CLI export of the same book are the same zip.
 * @param {Object} options
 * @param {Object} options.book
 * @param {Array} options.lines
 * @param {Object} options.report - a buildReportDocument() document
 * @param {Object} [options.bookchecks]
 * @param {Object} [options.overtyped]
 * @param {Object<string, Uint8Array>} [options.documents] - the document files the lines list, keyed by their path under documents/
 * @returns {Promise<Uint8Array>}
 */
export async function writeDiyaGlZip({ book, lines, report, bookchecks, overtyped, documents = {} }) {
  const zip = new JSZip();
  const stamped = stampV5(book);
  zip.file("book.toml", canonicalBookToml(stamped), { date: ZIP_ENTRY_DATE });
  zip.file("lines.jsonl", canonicalLinesJsonl(lines, stamped), { date: ZIP_ENTRY_DATE });
  zip.file("report.json", serializeReportDocument(report), { date: ZIP_ENTRY_DATE });
  if (bookchecks !== undefined) zip.file("bookchecks.json", `${JSON.stringify(bookchecks, null, 2)}\n`, { date: ZIP_ENTRY_DATE });
  if (overtyped !== undefined) zip.file("overtyped.json", `${JSON.stringify(overtyped, null, 2)}\n`, { date: ZIP_ENTRY_DATE });
  for (const file of Object.keys(documents).sort()) zip.file(file, documents[file], { date: ZIP_ENTRY_DATE });
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE", compressionOptions: { level: 6 } });
}
