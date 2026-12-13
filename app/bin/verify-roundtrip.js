#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// verify-roundtrip.js — Score both halves of the export tuple between an
// Excel-side output directory and a JS-side one, both written by report.js.
//
//   EQ1, the report half: join the two report.json documents on key and
//   return four counts that can only fall -- equal, differing, no JS value,
//   no Excel value.
//   EQ2, the data half: join the two data/ directories as a multiset of
//   canonical lines, plus a field-by-field comparison of book.toml. The JS
//   side writes the original fixture in canonical form, so this compares the
//   export against the fixture and not against a second export. A field the
//   export leaves out is missing unless roundtrip-unrepresentable.json names
//   a reason for it, in which case it is counted as declared instead, so a
//   real loss and a structural absence are never confused.
//
// A diff -r line count moves when a report section is added, when a label is
// reworded, and when a value changes, and the three are indistinguishable.
// These counts move only when a value does.
//
// Usage:
//   node app/bin/verify-roundtrip.js --package ltd \
//     --excel target/ltd-excel --js target/ltd-js \
//     --budget app/data/roundtrip-budget.json

import { readFileSync, writeFileSync, existsSync } from "fs";
import { resolve } from "path";
import { parse as parseTOML } from "smol-toml";
import { MONEY_DECIMALS, roundHalfUp, isDecimal, canonicalForUnit } from "../lib/canonical-report-value.js";
import { shiftMonths, bookPeriodShiftMonths } from "../lib/period-shift.js";
import { calculateMileageAllowance, FIXTURE_CAR_MILEAGE_RATES } from "../lib/tax/mileage.js";

export { roundHalfUp, canonicalForUnit };

// ── Canonicalisation by unit ───────────────────────────────────────────────
//
// The rounding rules themselves (a money value pre-rounded at a working
// precision to absorb float noise, then to the penny; a rate to 6 dp) live
// in canonical-report-value.js, shared with each product's fmt() and with
// the books bundle so the page can format a figure at the same precision
// this script reconciles it at.

// A money string already rounded to the penny, as a whole number of pence.
// Comparing a window in pence keeps the arithmetic exact: 100.01 minus
// 100.00 is one penny, where the same subtraction in binary floating point
// lands just over the penny window it is being tested against.
function pennies(text) {
  const [whole, fraction = ""] = String(text).replace("-", "").split(".");
  const magnitude = BigInt(whole + fraction.padEnd(MONEY_DECIMALS, "0").slice(0, MONEY_DECIMALS));
  return String(text).startsWith("-") ? -magnitude : magnitude;
}

// ── The tolerance policy ───────────────────────────────────────────────────

// A window left open after the money rounding above is a tolerance, and a key
// may carry one only where an Excel check reads that same value and already
// allows the same difference. Each row below names the check rather than a
// figure, and the figure is read from that check's own entry in R, so a
// comparator window can never be wider than the check standing behind it.
//
// The check() helper in all four products defaults to a one pound window.
// That exists to absorb a sheet rounding a filed box to the pound, not to
// absorb a difference between two engines, so nothing here inherits it: money
// keys compare at two decimal places exact whatever their check allows.
const NETTING_CHECK = /^Category netting: (.+) \((.+)\) net reaches .* with no residue$/;

function slugSegment(text) {
  return String(text)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

const TOLERANCE_ROWS = [
  {
    owns: (name) => name === "Accounting profit to tax profit bridge closes to zero",
    keys: () => ["section/accounting-profit-to-tax-profit-bridge/residue"],
  },
  {
    // The flat 20/120 case: the netting table strips VAT at the book's single
    // rate while the journal carries a rate per line, and this check is the
    // one place that difference is already allowed for.
    owns: (name) => NETTING_CHECK.test(name),
    keys: (name) => {
      const match = NETTING_CHECK.exec(name);
      const row = `${slugSegment(match[1])}-${slugSegment(match[2])}`;
      return [`section/journal-category-vat-netting/${row}/net`, `section/journal-category-vat-netting/${row}/residue`];
    },
  },
  {
    owns: (name) => name === "SA103S: Net profit close to P&L Net",
    keys: () => ["section/self-assessment-sa103s/net-profit-loss"],
  },
];

/**
 * The window each key may differ by, read from the check that owns it. A key
 * whose check is absent from R carries none and is compared exactly.
 *
 * A key scored through another (a section row that reprints a cell) hands its
 * window to the key actually scored, so naming the report row is enough and
 * the comparator finds the cell standing behind it.
 *
 * @param {Array} entries - the Excel side's R entries
 * @returns {Map<string, number>}
 */
export function toleranceByKey(entries) {
  const tolerances = new Map();
  for (const entry of entries) {
    if (!entry.key.startsWith("check/") || entry.tolerance === undefined) continue;
    const name = entry.key.slice("check/".length);
    for (const row of TOLERANCE_ROWS) {
      if (!row.owns(name)) continue;
      for (const key of row.keys(name)) tolerances.set(key, Number(entry.tolerance));
    }
  }

  for (const entry of entries) {
    if (entry.source && tolerances.has(entry.key)) tolerances.set(entry.source, tolerances.get(entry.key));
  }
  return tolerances;
}

// ── EQ1: the report half ───────────────────────────────────────────────────

// Whether an entry is evidence in its own right. A value that reprints a cell
// R already carries, or that is the sum of keys R already carries, is scored
// through those: if every operand agrees so does the total, and a
// disagreement in an operand has already failed. A total whose operands are
// not all present keeps its own key.
function isScored(entry, present) {
  if (entry.source) return !present.has(entry.source);
  if (entry.derivedFrom) return !entry.derivedFrom.every((key) => present.has(key));
  return true;
}

// Whether a key is scored is settled across both documents at once. A row
// whose source one engine carries and the other does not would otherwise be
// scored on one side only, and land in the "no value" column as though the
// row itself were missing.
function scoredEntries(document, present) {
  const scored = new Map();
  for (const entry of document?.values ?? []) {
    if (isScored(entry, present)) scored.set(entry.key, entry);
  }
  return scored;
}

/**
 * Whether two entries at one key carry the same figure, under that key's
 * declared unit and whatever window the check owning it allows.
 */
export function entriesEqual(excelEntry, jsEntry, tolerance) {
  const unit = excelEntry.unit ?? jsEntry.unit;
  const excel = canonicalForUnit(excelEntry.value, unit);
  const js = canonicalForUnit(jsEntry.value, unit);
  if (excel === js) return true;
  if (tolerance === undefined || unit !== "money") return false;
  if (!isDecimal(excel) || !isDecimal(js)) return false;
  const difference = pennies(excel) - pennies(js);
  return (difference < 0n ? -difference : difference) <= pennies(roundHalfUp(String(tolerance), MONEY_DECIMALS));
}

/**
 * Score EQ1 between two R documents. Returns the four counts plus the keys
 * behind each, so a rise can be read rather than guessed at.
 * @param {Object} excelDocument - report.json from the Excel side
 * @param {Object} jsDocument - report.json from the JS side
 */
export function scoreReportDocuments(excelDocument, jsDocument) {
  const present = new Set([...(excelDocument?.values ?? []), ...(jsDocument?.values ?? [])].map((entry) => entry.key));
  const excel = scoredEntries(excelDocument, present);
  const js = scoredEntries(jsDocument, present);
  const tolerances = toleranceByKey(excelDocument?.values ?? []);

  let equal = 0;
  const differingKeys = [];
  const noJsValueKeys = [];
  const noExcelValueKeys = [];

  for (const [key, excelEntry] of excel) {
    const jsEntry = js.get(key);
    if (!jsEntry) {
      noJsValueKeys.push(key);
      continue;
    }
    if (entriesEqual(excelEntry, jsEntry, tolerances.get(key))) equal++;
    else differingKeys.push(key);
  }
  for (const key of js.keys()) {
    if (!excel.has(key)) noExcelValueKeys.push(key);
  }

  return {
    equal,
    differing: differingKeys.length,
    noJsValue: noJsValueKeys.length,
    noExcelValue: noExcelValueKeys.length,
    differingKeys: differingKeys.sort(),
    noJsValueKeys: noJsValueKeys.sort(),
    noExcelValueKeys: noExcelValueKeys.sort(),
  };
}

// The kind of key an entry is, for a breakdown of the same score: every cell
// read together, then one row per report section, then the verdicts.
function keyKind(key) {
  const kind = key.split("/")[0];
  return kind === "section" ? `section/${key.split("/")[1]}` : kind;
}

/**
 * The same score, broken down by the kind of key.
 */
export function scoreReportDocumentsByKind(excelDocument, jsDocument) {
  const subset = (document, kind) => ({
    ...document,
    values: (document?.values ?? []).filter((entry) => keyKind(entry.key) === kind),
  });
  const kinds = new Set([...(excelDocument?.values ?? []), ...(jsDocument?.values ?? [])].map((entry) => keyKind(entry.key)));
  const byKind = new Map();
  for (const kind of [...kinds].sort()) {
    byKind.set(kind, scoreReportDocuments(subset(excelDocument, kind), subset(jsDocument, kind)));
  }
  return byKind;
}

// ── The period-frame shift ─────────────────────────────────────────────────

// generate.js moves every posting date onto the package's own accounting
// period (app/lib/period-shift.js, periodShiftMonths/shiftMonths): forward by
// the whole-month gap, years included, between the scenario's declared period
// start and the package's, clamping a day the shifted month lacks to that
// month's own last day. Reversing that on the export is lossy at a clamped
// date -- the exact origin day cannot be recovered -- so this comparator puts
// the fixture through the identical forward shift instead, using the gap
// bookPeriodShiftMonths reads straight off the two book.tomls. Clamping then
// falls the same way on both sides and the comparison after it is exact.

/**
 * A YYYY-MM-DD posting date moved forward by a period-frame offset, in the
 * same form scoreDataHalves reads lines.jsonl in.
 * @param {string} text
 * @param {number} monthOffset
 * @returns {string}
 */
export function shiftPostingDate(text, monthOffset) {
  const [year, month, day] = String(text).split("-").map(Number);
  return shiftMonths(new Date(Date.UTC(year, month - 1, day)), monthOffset)
    .toISOString()
    .slice(0, 10);
}

/**
 * A YYYY-MM-DD posting date moved by a whole number of days. Taxi's writer
 * translates every date by the exact day gap between the fixture's 6 April
 * and the package's (app/products/taxi.js), so its frame shift is day-based
 * where Ltd's is month-based; month arithmetic drifts across unequal month
 * lengths and leap days.
 * @param {string} text
 * @param {number} dayOffset
 * @returns {string}
 */
export function shiftPostingDateByDays(text, dayOffset) {
  const [year, month, day] = String(text).split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + dayOffset)).toISOString().slice(0, 10);
}

// ── EQ2: the data half ─────────────────────────────────────────────────────

function readJsonl(path) {
  return readFileSync(path, "utf8")
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line));
}

function countMultiset(items) {
  const counts = new Map();
  for (const item of items) counts.set(item, (counts.get(item) || 0) + 1);
  return counts;
}

function multisetOverlap(left, right) {
  const rightCounts = countMultiset(right);
  let matched = 0;
  for (const [item, count] of countMultiset(left)) {
    matched += Math.min(count, rightCounts.get(item) || 0);
  }
  return matched;
}

// Three progressively wider projections of a line, so a loss can be told
// apart from a mangling: the coarse one says the transaction survived, the
// account one says its identity did, and the whole line says every field did.
const COARSE_FIELDS = ["postingDate", "amount", "sourceJournalID"];
const ACCOUNT_FIELDS = [...COARSE_FIELDS, "accountMainID"];

function project(line, fields) {
  return fields.map((field) => (field === "amount" ? roundHalfUp(String(line[field] ?? 0), 2) : String(line[field] ?? ""))).join("|");
}

// Taxi's Sales writer gathers every fixture line landing on one calendar day
// before it writes a cell: a fare joins the day's takings total in one E
// cell, a same-day "other income" line joins the day's F cell instead
// (app/products/taxi.js cellWrites, the `days` map) -- so several fixture
// lines legitimately export as the one line the sheet actually holds, and a
// day whose combined total is the value that comes back is not a loss. The
// accountMainID in the key stands in for the writer's own E/F choice (4000
// takings vs 4001 other income), the two destinations a day can split across.
//
// linesLost and the coarse/account matches are scored against this grouping
// for a listed journal; wholeLineMatches and the field-existence checks stay
// on the raw fixture lines, since a merged day's own comment and entry
// number never round-trip and are not what this grouping is claiming.
const DAY_SUMMED_JOURNALS = {
  taxi: new Set(["sales"]),
};

/**
 * Fixture lines with every run of same-day, same-account lines on a
 * day-summed journal (DAY_SUMMED_JOURNALS) collapsed into one line carrying
 * their combined amount, mirroring the single cell the writer actually fills
 * for that day. A line on a journal the product does not list passes through
 * unchanged.
 * @param {Array<Object>} lines
 * @param {string} [product]
 * @returns {Array<Object>}
 */
export function collapseDaySummedLines(lines, product) {
  const journals = DAY_SUMMED_JOURNALS[product];
  if (!journals || journals.size === 0) return lines;

  const groups = new Map();
  const passthrough = [];
  for (const line of lines) {
    if (!journals.has(line.sourceJournalID)) {
      passthrough.push(line);
      continue;
    }
    const key = `${line.sourceJournalID}|${line.postingDate}|${line.accountMainID}`;
    if (!groups.has(key)) groups.set(key, { ...line, amount: 0 });
    groups.get(key).amount += line.amount ?? 0;
  }
  return [...passthrough, ...groups.values()];
}

// A line on every field the encoding claims to carry. The fields the
// inventory names are left out of both sides: an entry number the export
// regenerates, or a quantity no sheet has a column for, would otherwise put
// every line in the differing column and hide the fields that do survive.
function wholeLine(line, unrepresentable) {
  return JSON.stringify(
    Object.keys(line)
      .filter((field) => !unrepresentable.has(field))
      .sort()
      .map((field) => [field, typeof line[field] === "number" ? roundHalfUp(String(line[field]), 4) : line[field]]),
  );
}

// ── The unrepresentable-field inventory ────────────────────────────────────

// An inventory entry names its reach with exactly one of "products" (every
// block of a product) or "blocks" (only the named product/block pairs, block
// being a line's own scope key from lineScopeBlock() below -- ordinarily its
// sourceJournalID, narrowed for the one case that needs it). Mixing the two
// on one entry would let a product-wide and a block-scoped declaration be
// read as either, so it is rejected outright rather than guessed at.
function validateInventoryEntry(entry, index) {
  const where = `roundtrip-unrepresentable.json fields[${index}]${entry?.field ? ` ("${entry.field}")` : ""}`;
  if (typeof entry?.field !== "string" || entry.field.length === 0) throw new Error(`${where} has no field name`);
  const hasProducts = Object.prototype.hasOwnProperty.call(entry, "products");
  const hasBlocks = Object.prototype.hasOwnProperty.call(entry, "blocks");
  if (hasProducts === hasBlocks) throw new Error(`${where} must declare exactly one of "products" or "blocks", never both or neither`);
  if (hasProducts) {
    if (!Array.isArray(entry.products) || entry.products.length === 0 || !entry.products.every((p) => typeof p === "string" && p)) {
      throw new Error(`${where} has a malformed "products" list`);
    }
  } else {
    if (!Array.isArray(entry.blocks) || entry.blocks.length === 0) throw new Error(`${where} has a malformed "blocks" list`);
    for (const scope of entry.blocks) {
      if (!scope || typeof scope.product !== "string" || !scope.product || typeof scope.block !== "string" || !scope.block) {
        throw new Error(`${where} has a malformed block scope; each entry needs a "product" and a "block"`);
      }
    }
  }
}

// A "lines" entry names a whole block of fixture lines the package holds
// somewhere the export never opens, so they are counted apart from the lines
// scored rather than read as losses. The block is a line's own scope key from
// lineScopeBlock().
function validateLineBlockEntry(entry, index) {
  const where = `roundtrip-unrepresentable.json lines[${index}]${entry?.block ? ` ("${entry.block}")` : ""}`;
  if (typeof entry?.block !== "string" || entry.block.length === 0) throw new Error(`${where} has no block name`);
  if (!Array.isArray(entry.products) || entry.products.length === 0 || !entry.products.every((p) => typeof p === "string" && p)) {
    throw new Error(`${where} has a malformed "products" list`);
  }
  if (typeof entry.reason !== "string" || entry.reason.length === 0) throw new Error(`${where} has no reason`);
}

// A scope with no declarations, for a call site that has no inventory file
// or is scoring a product the inventory names nothing for.
const EMPTY_SCOPE = {
  product: undefined,
  productWide: new Set(),
  byBlock: new Map(),
  bookPaths: new Map(),
  lineBlocks: new Set(),
};

// A book path pattern stands for every index of an array-of-tables entry, so
// one declaration covers a register however many rows it has. flattenBook
// writes an index into each array path (debtors[3].invoice); a pattern writes
// empty brackets (debtors[].invoice) and matches them all.
function bookPathPattern(path) {
  return path.replace(/\[\d+\]/g, "[]");
}

// A pattern may also put "*" where a whole dotted segment goes, which is what
// a table keyed by something other than an index needs: the chart of accounts
// keys on the account code, so accounts.sales.*.diya-gl:column stands for
// every sales account at once.
const WILDCARD_SEGMENT = "*";

function bookPathMatcher(pattern) {
  const escaped = pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^${escaped.split("\\*").join("[^.]+")}$`);
}

function validateBookFieldEntry(entry, index) {
  const where = `roundtrip-unrepresentable.json bookFields[${index}]${entry?.path ? ` ("${entry.path}")` : ""}`;
  if (typeof entry?.path !== "string" || entry.path.length === 0) throw new Error(`${where} has no path`);
  if (entry.path !== bookPathPattern(entry.path)) {
    throw new Error(`${where} names an array index; a book path pattern writes empty brackets, e.g. "debtors[].invoice"`);
  }
  if (entry.path.split(".").some((segment) => segment.includes(WILDCARD_SEGMENT) && segment !== WILDCARD_SEGMENT)) {
    throw new Error(`${where} puts "*" inside a segment; a wildcard stands for a whole segment, e.g. "accounts.sales.*.diya-gl:column"`);
  }
  if (!Array.isArray(entry.products) || entry.products.length === 0 || !entry.products.every((p) => typeof p === "string" && p)) {
    throw new Error(`${where} has a malformed "products" list`);
  }
  if (typeof entry.reason !== "string" || entry.reason.length === 0) throw new Error(`${where} has no reason`);
}

/**
 * The book.toml paths the checked-in inventory says a product's package has
 * nowhere to hold, keyed by path pattern with the matcher for each. A fixture
 * path the export does not carry is scored as declared when a pattern here
 * matches it, and as missing when none does, so a field is never silently
 * dropped from the score.
 * @param {string} product
 * @param {Object} [inventory] - the parsed roundtrip-unrepresentable.json
 * @returns {Map<string, RegExp>} path pattern -> what it matches
 */
export function bookFieldScope(product, inventory) {
  const declared = new Map();
  const entries = inventory?.bookFields ?? [];
  entries.forEach((entry, index) => validateBookFieldEntry(entry, index));
  for (const entry of entries) {
    if (entry.products.includes(product)) declared.set(entry.path, bookPathMatcher(entry.path));
  }
  return declared;
}

// The declaration pattern covering a path, or undefined where none does.
function declarationFor(scope, path) {
  const normalised = bookPathPattern(path);
  for (const [pattern, matches] of scope.bookPaths) {
    if (matches.test(normalised)) return pattern;
  }
  return undefined;
}

/**
 * The fields the checked-in inventory says the Excel encoding has nowhere to
 * put, for one product, split into the fields no block of that product can
 * carry (`productWide`) and the fields only a specific block cannot carry
 * (`byBlock`, keyed by a line's own scope key from lineScopeBlock()). A
 * line's own applicable set is `productWide` plus whatever `byBlock` names
 * for that line's scope, so a block-scoped declaration blanks only the
 * block it names -- a block that still carries the field (e.g. sales
 * keeping its own description column) keeps being compared on it.
 * @param {string} product
 * @param {Object} [inventory] - the parsed roundtrip-unrepresentable.json
 * @returns {{ product: string, productWide: Set<string>, byBlock: Map<string, Set<string>> }}
 */
export function unrepresentableScope(product, inventory) {
  const productWide = new Set();
  const byBlock = new Map();
  const bookPaths = bookFieldScope(product, inventory);
  const lineBlocks = new Set();
  const lineEntries = inventory?.lines ?? [];
  lineEntries.forEach((entry, index) => validateLineBlockEntry(entry, index));
  for (const entry of lineEntries) if (entry.products.includes(product)) lineBlocks.add(entry.block);
  const fields = inventory?.fields ?? [];
  fields.forEach((entry, index) => validateInventoryEntry(entry, index));
  for (const entry of fields) {
    if (entry.products) {
      if (entry.products.includes(product)) productWide.add(entry.field);
      continue;
    }
    for (const scope of entry.blocks) {
      if (scope.product !== product) continue;
      if (!byBlock.has(scope.block)) byBlock.set(scope.block, new Set());
      byBlock.get(scope.block).add(entry.field);
    }
  }
  return { product, productWide, byBlock, bookPaths, lineBlocks };
}

// A line's scope key for the unrepresentable-field inventory: ordinarily its
// own sourceJournalID, except a bank block opening-balance line. That line
// shares its sourceJournalID with the ordinary receipt and payment rows
// around it, which do carry a lineItemComment and a documentReference of
// their own -- so a declaration scoped to plain "bank" would blank those
// fields off every ordinary row too. The opening-balance line is unambiguous
// (detailComment is "Opening balance" nowhere else in a bank block), so it
// gets a scope of its own that a declaration can name without touching the
// rest of the block.
const BANK_OPENING_BALANCE_BLOCK = "bank-opening-balance";

// A line carrying diya-gl:vatPeriodEnd is returned on a VAT period either
// side of the accounting year. It shares its sourceJournalID with the sales
// or purchases rows around it but reaches none of their month tabs -- the VAT
// workbook keeps a pair of entry sheets for each such period instead -- so it
// gets a scope of its own too.
const VAT_STRADDLING_BLOCK = "vat-straddling";

// A journal a book posts its year's stock movement with ("Stock adjustment",
// one leg on the stock account and one on cost of sales). A Company package
// keeps the year-end count on its Stock sheet, which the export reads back as
// the book's stock register, so the journal gets a scope of its own.
const STOCK_COUNT_JOURNAL_BLOCK = "stock-count-journal";

export function lineScopeBlock(line) {
  if (line["diya-gl:vatPeriodEnd"] !== undefined) return VAT_STRADDLING_BLOCK;
  if (line.sourceJournalID === "journal" && line.detailComment === "Stock adjustment") return STOCK_COUNT_JOURNAL_BLOCK;
  if (line.sourceJournalID === "bank" && line.detailComment === "Opening balance") return BANK_OPENING_BALANCE_BLOCK;
  return line.sourceJournalID;
}

// The fields a given line's own block leaves unrepresentable: the
// product-wide set plus whatever the block-scoped map names for that line's
// scope key. A line with no matching block entry gets the product-wide set
// alone, unchanged from before block scoping existed.
function unrepresentableForLine(scope, line) {
  const blockFields = scope.byBlock.get(lineScopeBlock(line));
  if (!blockFields) return scope.productWide;
  return new Set([...scope.productWide, ...blockFields]);
}

// Every field name any entry in the scope declares, product-wide or
// block-scoped, for the coarse "does the export carry this field kind at
// all" axis below -- that axis does not distinguish blocks, so a field
// dropped from one block but carried by another is "no home" there and
// "dropped" nowhere.
function allDeclaredFields(scope) {
  const all = new Set(scope.productWide);
  for (const fields of scope.byBlock.values()) for (const field of fields) all.add(field);
  return all;
}

/**
 * Flatten a parsed book.toml to dotted paths, so two books can be compared
 * field by field rather than as two blobs of text.
 */
export function flattenBook(value, prefix = "") {
  const flat = new Map();
  if (value === null || value === undefined) return flat;
  if (value instanceof Date) {
    flat.set(prefix, value.toISOString().slice(0, 10));
    return flat;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => {
      for (const [path, leaf] of flattenBook(item, `${prefix}[${index}]`)) flat.set(path, leaf);
    });
    return flat;
  }
  if (typeof value === "object") {
    for (const [key, nested] of Object.entries(value)) {
      for (const [path, leaf] of flattenBook(nested, prefix ? `${prefix}.${key}` : key)) flat.set(path, leaf);
    }
    return flat;
  }
  flat.set(prefix, typeof value === "number" ? roundHalfUp(String(value), 6) : String(value));
  return flat;
}

/**
 * Restate each mileage-log line's claim at the mileage rates the export's
 * own book states ([tax.mileage]). The exporter prices a mileage-log row from
 * its miles and the package's rates, so a fixture written at another year's
 * rate carries a different amount for the same miles. Only the amount is restated: the miles,
 * the date and the journal stay as the fixture has them, so a line whose miles
 * differ still fails to match.
 *
 * The claim is worked out the way the exporter does it: each line claims the
 * step its miles add to the running total of miles, month by month, with a
 * month's Sales miles counted before its mileage-log rows where the export
 * carries them.
 *
 * @param {Array<Object>} lines - fixture lines, already on the export's date frame
 * @param {Array<Object>} exportedLines - the export's lines
 * @param {Object} exportedBook - the export's parsed book.toml
 * @returns {Array<Object>} the lines, with mileage-log amounts restated
 */
function restateMileageClaims(lines, exportedLines, exportedBook) {
  const isMileage = (line) => line.documentType === "mileage-log" && typeof line.measurableQuantity === "number";
  // A product whose export holds no mileage-log line does not price miles
  // (the Company package), so its fixture amounts are already what it exports.
  if (!lines.some(isMileage) || !exportedLines.some(isMileage)) return lines;
  const stated = exportedBook.tax?.mileage;
  if (stated?.carFirst10000 === undefined || stated?.carOver10000 === undefined) {
    throw new Error("the export's book.toml states no [tax.mileage] rates, so the rates its mileage claims are priced at cannot be read");
  }
  const rates = {
    higher_rate_limit: FIXTURE_CAR_MILEAGE_RATES.higher_rate_limit,
    higher_rate_pence: stated.carFirst10000,
    lower_rate_pence: stated.carOver10000,
  };
  // Taxi and SE pool each month's Sales miles with the Purchases ones before
  // banding any mileage-log row of that month, so for them every earlier
  // Sales mile counts towards the running total. Basic Sole Trader keeps no
  // sales miles on its export, so only the mileage-log rows count there.
  const salesMilesCount = exportedLines.some((line) => line.sourceJournalID === "sales" && typeof line.measurableQuantity === "number");
  const counted = (line) =>
    isMileage(line) || (salesMilesCount && line.sourceJournalID === "sales" && typeof line.measurableQuantity === "number");
  const ordered = lines
    .map((line, index) => ({ line, index }))
    .filter(({ line }) => counted(line))
    .sort(
      (a, b) =>
        String(a.line.postingDate).slice(0, 7).localeCompare(String(b.line.postingDate).slice(0, 7)) ||
        (a.line.sourceJournalID === "sales" ? 0 : 1) - (b.line.sourceJournalID === "sales" ? 0 : 1) ||
        String(a.line.postingDate).localeCompare(String(b.line.postingDate)) ||
        a.index - b.index,
    );
  const restated = new Map();
  let milesToDate = 0;
  for (const { line, index } of ordered) {
    if (isMileage(line)) {
      const claimed =
        calculateMileageAllowance(milesToDate + line.measurableQuantity, rates) - calculateMileageAllowance(milesToDate, rates);
      restated.set(index, Math.round(claimed * 100) / 100);
    }
    milesToDate += line.measurableQuantity;
  }
  return lines.map((line, index) => (restated.has(index) ? { ...line, amount: restated.get(index) } : line));
}

/**
 * Score EQ2 between the fixture (the JS side's data/, which is the original
 * input written in canonical form) and the export (the Excel side's data/).
 * @param {string} fixtureDir
 * @param {string} exportDir
 * @param {{ product: string, productWide: Set<string>, byBlock: Map<string, Set<string>>, bookPaths: Map<string, RegExp> }} [scope] -
 *   the fields the encoding has no home for, from unrepresentableScope(),
 *   covering both a line's own fields and the book.toml paths in bookPaths.
 *   A block-scoped declaration whose block matches no line's scope key
 *   (lineScopeBlock()) in this run, and a book path the export turns out to
 *   carry, are both stale or mistyped rather than silence, so either throws
 *   rather than quietly declaring nothing.
 * @param {number} [dateShiftDays] - a day-based frame offset for a writer
 *   that translates dates by exact days (Taxi) rather than by month
 *   positions. Given, this is the shift applied; the month-based shift below
 *   is only ever derived for a product that leaves this at 0.
 *
 * Every other product's month-based shift is never a flag: it is the gap,
 * years included, between the period the fixture's own book.toml declares
 * and the period the export's book.toml declares, read by
 * bookPeriodShiftMonths (app/lib/period-shift.js) -- the same primitive
 * app/products/*.js's cellWrites moves each posting date by, so a package
 * generated for any year end scores against the fixture already shifted onto
 * that same frame.
 *
 * linesLost, coarseMatches and accountMatches score against the fixture
 * lines after collapseDaySummedLines(fixtureLines, scope.product) folds
 * same-day, same-account lines together for a journal DAY_SUMMED_JOURNALS
 * lists for this product -- a day the writer sums into one cell is one line
 * to be matched, not several. wholeLineMatches and the field-existence
 * checks stay on the raw fixture lines.
 *
 * Every axis scores against the fixture lines left after the blocks the
 * inventory's "lines" section declares are set aside and counted as
 * linesUnrepresentable.
 */
export function scoreDataHalves(fixtureDir, exportDir, scope = EMPTY_SCOPE, dateShiftDays = 0) {
  const rawFixtureLines = readJsonl(resolve(fixtureDir, "lines.jsonl"));
  const exportedLines = readJsonl(resolve(exportDir, "lines.jsonl"));
  const fixtureBook = parseTOML(readFileSync(resolve(fixtureDir, "book.toml"), "utf8"));
  const exportedBook = parseTOML(readFileSync(resolve(exportDir, "book.toml"), "utf8"));
  const monthShift = dateShiftDays ? 0 : bookPeriodShiftMonths(fixtureBook, rawFixtureLines, exportedBook, exportedLines);
  const shiftDate = dateShiftDays
    ? (d) => shiftPostingDateByDays(d, dateShiftDays)
    : monthShift
      ? (d) => shiftPostingDate(d, monthShift)
      : null;
  const shiftedFixtureLines = restateMileageClaims(
    shiftDate
      ? rawFixtureLines.map((line) => (line.postingDate === undefined ? line : { ...line, postingDate: shiftDate(line.postingDate) }))
      : rawFixtureLines,
    exportedLines,
    exportedBook,
  );

  // The lines the inventory declares held outside the journals the export
  // reads. They are counted and set aside before anything is scored, so a
  // line the package keeps on a sheet the export never opens is neither a
  // loss nor a match, and the fields only it carries are neither dropped nor
  // compared.
  const fixtureLines = shiftedFixtureLines.filter((line) => !scope.lineBlocks.has(lineScopeBlock(line)));
  const linesUnrepresentable = shiftedFixtureLines.length - fixtureLines.length;
  const declaredLineBlocks = new Set(shiftedFixtureLines.map((line) => lineScopeBlock(line)));
  for (const block of scope.lineBlocks) {
    if (!declaredLineBlocks.has(block)) {
      throw new Error(
        `roundtrip-unrepresentable.json declares the "${block}" line block unrepresentable for ${scope.product ?? "this product"}, ` +
          `but no line in this run scopes to it -- the declaration matches nothing`,
      );
    }
  }

  const observedBlocks = new Set(
    [...fixtureLines, ...exportedLines].map((line) => lineScopeBlock(line)).filter((block) => block !== undefined),
  );
  for (const block of scope.byBlock.keys()) {
    if (!observedBlocks.has(block)) {
      throw new Error(
        `roundtrip-unrepresentable.json declares a block-scoped field for ${scope.product ?? "this product"}'s "${block}" block, ` +
          `but no line in this run scopes to "${block}" -- the declaration matches nothing`,
      );
    }
  }

  const unrepresentable = allDeclaredFields(scope);
  const fixtureFields = new Set(fixtureLines.flatMap((line) => Object.keys(line)));
  const exportedFields = new Set(exportedLines.flatMap((line) => Object.keys(line)));
  const missingFields = [...fixtureFields].filter((field) => !exportedFields.has(field)).sort();
  const fieldsDropped = missingFields.filter((field) => !unrepresentable.has(field));
  const fieldsUnrepresentable = missingFields.filter((field) => unrepresentable.has(field));

  const fixtureFlat = flattenBook(fixtureBook);
  const exportedFlat = flattenBook(exportedBook);

  const bookMissing = [];
  const bookDeclared = [];
  const bookDiffering = [];
  let bookEqual = 0;
  const explainedAnAbsence = new Set();
  const exercised = new Set();
  for (const [path, value] of fixtureFlat) {
    const declaration = declarationFor(scope, path);
    if (declaration !== undefined) exercised.add(declaration);
    if (!exportedFlat.has(path)) {
      if (declaration === undefined) bookMissing.push(path);
      else {
        explainedAnAbsence.add(declaration);
        bookDeclared.push(path);
      }
    } else if (exportedFlat.get(path) === value) bookEqual++;
    else bookDiffering.push(path);
  }
  const bookExtra = [...exportedFlat.keys()].filter((path) => !fixtureFlat.has(path));

  // A declaration this book states a path for, and whose every stated path
  // the export turns out to carry, no longer describes anything: the absence
  // it excused has been closed. It throws rather than sitting in the file
  // counting for nothing. A declaration the book states no path for at all
  // is a different case -- another fixture simply does not carry the field --
  // and stays silent, because the four scored packages are not the only books
  // this comparator runs on.
  for (const pattern of scope.bookPaths.keys()) {
    if (!exercised.has(pattern) || explainedAnAbsence.has(pattern)) continue;
    throw new Error(
      `roundtrip-unrepresentable.json declares book path "${pattern}" absent for ${scope.product ?? "this product"}, ` +
        `but this run's export carries every path the book states for it -- the declaration explains nothing`,
    );
  }

  const groupedFixtureLines = collapseDaySummedLines(fixtureLines, scope.product);

  return {
    fixtureLines: fixtureLines.length,
    exportedLines: exportedLines.length,
    linesUnrepresentable,
    // The line count coarseUnmatched and accountUnmatched are read against
    // in main(): the day-summed count, not the raw fixture count, since a
    // merged day is one line to be matched, not two.
    groupedFixtureLines: groupedFixtureLines.length,
    linesLost: Math.max(0, groupedFixtureLines.length - exportedLines.length),
    coarseMatches: multisetOverlap(
      groupedFixtureLines.map((line) => project(line, COARSE_FIELDS)),
      exportedLines.map((line) => project(line, COARSE_FIELDS)),
    ),
    accountMatches: multisetOverlap(
      groupedFixtureLines.map((line) => project(line, ACCOUNT_FIELDS)),
      exportedLines.map((line) => project(line, ACCOUNT_FIELDS)),
    ),
    wholeLineMatches: multisetOverlap(
      fixtureLines.map((line) => wholeLine(line, unrepresentableForLine(scope, line))),
      exportedLines.map((line) => wholeLine(line, unrepresentableForLine(scope, line))),
    ),
    fieldsDropped,
    fieldsDroppedCount: fieldsDropped.length,
    fieldsUnrepresentable,
    book: {
      equal: bookEqual,
      differing: bookDiffering.length,
      missing: bookMissing.length,
      declared: bookDeclared.length,
      extra: bookExtra.length,
      differingPaths: bookDiffering.sort(),
      missingPaths: bookMissing.sort(),
      declaredPaths: bookDeclared.sort(),
    },
  };
}

// ── Reporting ──────────────────────────────────────────────────────────────

function formatScorecard(packageName, excelDir, jsDir, score, byKind, data) {
  const excelValues = score.equal + score.differing + score.noJsValue;
  const jsValues = score.equal + score.differing + score.noExcelValue;
  const lines = [
    `=== Roundtrip scorecard: ${packageName} ===`,
    `Excel: ${excelDir}`,
    `JS:    ${jsDir}`,
    "",
    "EQ1, the report half",
    `Excel values: ${excelValues}  JS values: ${jsValues}  Equal: ${score.equal}  Differing: ${score.differing}  No JS value: ${score.noJsValue}  No Excel value: ${score.noExcelValue}`,
    "",
    "| Key kind | Equal | Differing | No JS value | No Excel value |",
    "|----------|------:|----------:|------------:|---------------:|",
  ];
  for (const [kind, kindScore] of byKind) {
    lines.push(`| ${kind} | ${kindScore.equal} | ${kindScore.differing} | ${kindScore.noJsValue} | ${kindScore.noExcelValue} |`);
  }

  if (data) {
    lines.push(
      "",
      "EQ2, the data half, against the original fixture",
      "",
      "| Fixture lines | Exported lines | Same date, amount, journal | Same, plus accountMainID | Same on every carried field | Field kinds dropped | No home in the encoding |",
      "|--------------:|---------------:|---------------------------:|-------------------------:|--------------------:|--------------------:|------------------------:|",
      `| ${data.fixtureLines} | ${data.exportedLines} | ${data.coarseMatches} | ${data.accountMatches} | ${data.wholeLineMatches} | ${data.fieldsDroppedCount} | ${data.fieldsUnrepresentable.length} |`,
      "",
      `book.toml fields: equal ${data.book.equal}, differing ${data.book.differing}, missing ${data.book.missing}, ` +
        `declared absent ${data.book.declared}, extra ${data.book.extra}`,
    );
    if (data.linesUnrepresentable > 0) {
      lines.push(`Fixture lines the package holds outside the journals the export reads: ${data.linesUnrepresentable}`);
    }
    if (data.fieldsDropped.length > 0) lines.push(`Fields the export drops: ${data.fieldsDropped.join(", ")}`);
    if (data.fieldsUnrepresentable.length > 0) lines.push(`Fields the encoding has no home for: ${data.fieldsUnrepresentable.join(", ")}`);
  }

  return lines.join("\n");
}

function parseArgs(argv) {
  const args = argv.slice(2);
  const getArg = (name) => {
    const idx = args.indexOf(name);
    return idx !== -1 && args[idx + 1] ? args[idx + 1] : null;
  };

  const packageName = getArg("--package");
  const excelDir = getArg("--excel");
  const jsDir = getArg("--js");
  const budgetPath = getArg("--budget");
  const outPath = getArg("--out");
  const unrepresentablePath = getArg("--unrepresentable");
  const dateShiftDays = Number(getArg("--date-shift-days") ?? 0);

  if (!packageName || !excelDir || !jsDir) {
    console.error(
      "Usage: verify-roundtrip.js --package <name> --excel <dir> --js <dir> [--budget <file>] [--out <file>] [--unrepresentable <file>] [--date-shift-days <n>]",
    );
    process.exit(1);
  }

  return { packageName, excelDir, jsDir, budgetPath, outPath, unrepresentablePath, dateShiftDays };
}

/**
 * The budget entries a result's counts exceed, for one product's counts and
 * budget entry. Only the keys the entry actually names are gated, so a track
 * can add a tighter bound without every other track's entry needing to grow
 * one.
 * @param {Object} counts - a result's `counts`, as returned alongside `scoreReportDocuments`
 * @param {Object} entry - one product's entry from `roundtrip-budget.json`
 * @returns {Array<[string, number]>} the metric name and budget limit for each breach
 */
export function budgetBreaches(counts, entry) {
  return Object.entries(entry).filter(([metric, limit]) => (counts[metric] ?? 0) > limit);
}

function readReportDocument(dir) {
  const path = resolve(dir, "report.json");
  if (!existsSync(path)) {
    console.error(`No report.json in ${dir}. Run report.js against it first.`);
    process.exit(1);
  }
  return JSON.parse(readFileSync(path, "utf8"));
}

async function main() {
  const { packageName, excelDir, jsDir, budgetPath, outPath, unrepresentablePath, dateShiftDays } = parseArgs(process.argv);

  const excelDocument = readReportDocument(excelDir);
  const jsDocument = readReportDocument(jsDir);
  const score = scoreReportDocuments(excelDocument, jsDocument);
  const byKind = scoreReportDocumentsByKind(excelDocument, jsDocument);

  const excelData = resolve(excelDir, "data");
  const fixtureData = resolve(jsDir, "data");
  const hasData = existsSync(resolve(excelData, "lines.jsonl")) && existsSync(resolve(fixtureData, "lines.jsonl"));
  const inventoryPath = unrepresentablePath || resolve(process.cwd(), "app", "data", "roundtrip-unrepresentable.json");
  const inventory = existsSync(inventoryPath) ? JSON.parse(readFileSync(inventoryPath, "utf8")) : null;
  const data = hasData ? scoreDataHalves(fixtureData, excelData, unrepresentableScope(packageName, inventory), dateShiftDays) : null;

  console.log(formatScorecard(packageName, excelDir, jsDir, score, byKind, data));

  const result = {
    package: packageName,
    excelDir,
    jsDir,
    counts: {
      equal: score.equal,
      differing: score.differing,
      noJsValue: score.noJsValue,
      noExcelValue: score.noExcelValue,
      ...(data
        ? {
            linesLost: data.linesLost,
            fieldsDropped: data.fieldsDroppedCount,
            bookFieldsMissing: data.book.missing,
            // The fields the inventory names a reason for. Held exactly by
            // the budget rather than left uncounted: a new declaration
            // raises this count past its ceiling, and a declaration that
            // stops being needed throws out of scoreDataHalves, so neither
            // direction can pass unnoticed.
            bookFieldsDeclared: data.book.declared,
            // A fixture line the export does not bring back as at least the
            // same transaction (coarseUnmatched), or brings back as the same
            // transaction but posted to a different account (accountUnmatched).
            // The derived month shift (bookPeriodShiftMonths) always applies,
            // so a non-March or future-year package is judged on the
            // transactions themselves rather than on counts alone. Read against
            // groupedFixtureLines, not the raw fixture count: a day-summed
            // journal (collapseDaySummedLines) already folded same-day,
            // same-account lines into the one the writer actually holds, so
            // it is that grouped line coarseMatches counts against.
            coarseUnmatched: Math.max(0, data.groupedFixtureLines - data.coarseMatches),
            accountUnmatched: Math.max(0, data.coarseMatches - data.accountMatches),
          }
        : {}),
    },
    byKind: Object.fromEntries(
      [...byKind].map(([kind, kindScore]) => [
        kind,
        { equal: kindScore.equal, differing: kindScore.differing, noJsValue: kindScore.noJsValue, noExcelValue: kindScore.noExcelValue },
      ]),
    ),
    differingKeys: score.differingKeys,
    noJsValueKeys: score.noJsValueKeys,
    noExcelValueKeys: score.noExcelValueKeys,
    ...(data ? { data } : {}),
  };

  if (outPath) {
    writeFileSync(resolve(outPath), JSON.stringify(result, null, 2) + "\n");
    console.log(`\nWritten: ${outPath}`);
  } else {
    console.log(`\n${JSON.stringify(result.counts)}`);
  }

  // The budget holds one entry per product with the counts CI must not let
  // rise, e.g. { "ltd": { "differing": 222, "noJsValue": 557 } }. Only the
  // keys a budget entry actually names are gated, so a track can add a
  // tighter bound without every other track's entry needing to grow one.
  if (budgetPath) {
    if (!existsSync(budgetPath)) {
      console.error(`Budget file not found: ${budgetPath}`);
      process.exit(1);
    }
    const budget = JSON.parse(readFileSync(resolve(budgetPath), "utf8"));
    const entry = budget[packageName];
    if (!entry) {
      console.log(`\nNo budget entry for "${packageName}" in ${budgetPath}; skipping the gate.`);
    } else {
      const breaches = budgetBreaches(result.counts, entry);
      if (breaches.length > 0) {
        console.error(`\nBudget exceeded for "${packageName}":`);
        for (const [metric, limit] of breaches) {
          console.error(`  ${metric}: ${result.counts[metric]} > ${limit}`);
        }
        process.exit(1);
      }
      console.log(`\nWithin budget for "${packageName}".`);
    }
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
