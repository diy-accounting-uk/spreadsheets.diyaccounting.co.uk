// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-canonical.js — The one form D (a diya-gl book.toml and lines.jsonl
// pair) is written in for comparison. Two independently produced books agree
// exactly on this text when their underlying facts agree, so a re-ordered
// array, a re-ordered field, or a floating point rounding difference never
// registers as a data difference. Field order, and which fields are money or
// a rate, come from the published schemas, so this module and the schemas
// cannot drift apart. A book is written by the schema version its own
// diya-gl:formatVersion selects (schemaVersionOf), the same version it is
// validated against.
//
// This is a comparison form, not the schema-conformant file the extractor or
// the exporter serve: money is written to exactly two decimal places (a rate
// to four) even where that means a trailing zero a plain number would drop.
// A JSON number token or a TOML float can both carry that text -- neither
// format has to become a string to hold it -- so canonicalLinesJsonl's
// output still parses back as the numeric type the schema declares.
//
// The schemas load lazily, not at import, so this module can sit in the
// browser bundle: a caller with no file system (the books page) hands them
// in with useSchemas() or loadSchemasFrom() before the first write; the Node
// fallback reads them off disk on first use, exactly as diya-gl-schema.js
// does for validation.

import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { SCHEMA_RESOURCES, SCHEMA_VERSIONS, nodeResourceLoader, resourcePathWithinRoot, schemaVersionOf } from "./app-resources.js";
import { KEYED_BY_ACCOUNT, accountOrderOf, isKeyedByAccount, withAccountsInKeyOrder } from "./account-codes.js";

let schemas = null;

/**
 * Supply the schemas rather than have them read from disk. A caller with no
 * file system (the books page) fetches them and calls this before its first
 * canonical write.
 * @param {{v2: {book: Object, lines: Object}, v3: {book: Object, lines: Object}, v4: {book: Object, lines: Object}, v5: {book: Object, lines: Object}}} versions -
 *   each version's parsed diya-gl-book-<version>.schema.json and diya-gl-lines-<version>.schema.json
 */
export function useSchemas(versions) {
  for (const version of SCHEMA_VERSIONS) {
    if (!versions?.[version]?.book || !versions?.[version]?.lines) {
      throw new Error(
        `useSchemas() needs the book and lines schemas of every version (${SCHEMA_VERSIONS.join(", ")}); ${version} is missing`,
      );
    }
  }
  schemas = Object.fromEntries(
    SCHEMA_VERSIONS.map((version) => [version, { book: versions[version].book, lines: versions[version].lines }]),
  );
}

/**
 * Load and parse every version's schemas through a resource loader, for a
 * caller that has one but would rather not read the files itself.
 * @param {{readText: (path: string) => Promise<string>}} [resources]
 */
export async function loadSchemasFrom(resources = nodeResourceLoader()) {
  const entries = await Promise.all(
    SCHEMA_VERSIONS.map(async (version) => {
      const [book, lines] = await Promise.all([
        resources.readText(SCHEMA_RESOURCES[version].book).then(JSON.parse),
        resources.readText(SCHEMA_RESOURCES[version].lines).then(JSON.parse),
      ]);
      return [version, { book, lines }];
    }),
  );
  useSchemas(Object.fromEntries(entries));
}

// Every canonical writer below reads field order and type off the schemas,
// so the Node fallback reads them synchronously on first use -- every caller
// in the pipeline treats canonicalLinesJsonl/canonicalBookToml as
// synchronous. A bundle whose caller forgot useSchemas()/loadSchemasFrom()
// reaches this only when it actually writes something, and fails loudly
// rather than writing nothing.
function compiled() {
  if (schemas) return schemas;
  try {
    const schemaDir = resolve(
      dirname(fileURLToPath(import.meta.url)),
      "..",
      "..",
      "web",
      "spreadsheets.diyaccounting.co.uk",
      "public",
      "schema",
    );
    const read = (resource) => JSON.parse(readFileSync(resolve(schemaDir, resourcePathWithinRoot(resource)), "utf8"));
    schemas = Object.fromEntries(
      SCHEMA_VERSIONS.map((version) => [
        version,
        { book: read(SCHEMA_RESOURCES[version].book), lines: read(SCHEMA_RESOURCES[version].lines) },
      ]),
    );
  } catch (cause) {
    throw new Error(
      "the diya-gl schemas could not be read; a caller with no file system has to call useSchemas() or loadSchemasFrom() first",
      {
        cause,
      },
    );
  }
  return schemas;
}

/**
 * The fields of a line, each with its schema, in the version of a book.
 * @param {Object} book
 * @returns {Object<string, Object>}
 */
export function fieldsOfLines(book) {
  return compiled()[schemaVersionOf(book)].lines.properties;
}

function resolveRef(rootSchema, node) {
  if (!node || !node.$ref) return node;
  const path = node.$ref.replace(/^#\//, "").split("/");
  let target = rootSchema;
  for (const segment of path) target = target[segment];
  return target;
}

// A field is a rate when the schema bounds it to the 0-1 fraction a
// percentage is stored as; every other number in these two schemas is money,
// at penny precision. Nothing here is a non-money, non-rate decimal.
function isRate(propSchema) {
  return propSchema?.type === "number" && propSchema.minimum === 0 && propSchema.maximum === 1;
}

function formatNumber(value, propSchema) {
  if (propSchema?.type === "integer") return String(value);
  return Number(value).toFixed(isRate(propSchema) ? 4 : 2);
}

// A date field is whichever the schema declares "format": "date", whether
// the value in hand is a TOML parser's Date instance or the plain ISO string
// a JSON round trip hands back -- neither carries a time component the
// canonical form should keep.
function isDateField(propSchema) {
  return propSchema?.format === "date";
}

function formatDate(value) {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

// ============================================================================
// canonicalLinesJsonl
// ============================================================================

// The tuple a line sorts on: the year-end reports read a book by posting
// date, so that leads; the rest breaks a tie deterministically without
// carrying any meaning of its own.
const LINE_SORT_KEYS = ["postingDate", "sourceJournalID", "accountMainID", "entryNumber", "lineNumber", "documentReference", "amount"];

const byValue = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * The tuple order every canonical writer sorts diya-gl lines by, exported so
 * a caller building its own ordered form (writeBookJson) sorts the same way
 * rather than re-deriving the tuple. Accounts take the order of the book's
 * chart.
 * @param {Object} [book] - the parsed book.toml the lines belong to
 * @returns {(a: Object, b: Object) => number}
 */
export function lineOrderOf(book) {
  const byAccount = accountOrderOf(book);
  return (a, b) => {
    for (const key of LINE_SORT_KEYS) {
      const left = a[key];
      const right = b[key];
      if (left === right) continue;
      if (left === undefined) return -1;
      if (right === undefined) return 1;
      const order = key === "accountMainID" ? byAccount(left, right) : byValue(left, right);
      if (order !== 0) return order;
    }
    return 0;
  };
}

// A line field that is an object (diya-gl:yearToDate) renders its own fields
// in schema order, each formatted as a top-level field is.
function jsonScalar(value, propSchema) {
  if (typeof value === "number") return formatNumber(value, propSchema);
  if (typeof value === "boolean") return String(value);
  if (value !== null && typeof value === "object" && propSchema?.type === "object") {
    const fields = Object.keys(propSchema.properties || {}).filter((field) => value[field] !== undefined);
    return `{${fields.map((field) => `${JSON.stringify(field)}:${jsonScalar(value[field], propSchema.properties[field])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

// A line's fields in schema order, each rendered as a raw JSON token: a
// quoted, escaped string for text, or an unquoted numeral for a number
// (money and rates carry their canonical decimal places in the token
// itself, which JSON.stringify's own number formatting would not preserve).
function canonicalLineText(line, lineFieldOrder, linesSchema) {
  const parts = [];
  for (const field of lineFieldOrder) {
    if (!(field in line) || line[field] === undefined) continue;
    parts.push(`${JSON.stringify(field)}:${jsonScalar(line[field], linesSchema.properties[field])}`);
  }
  return `{${parts.join(",")}}`;
}

/**
 * Render a set of diya-gl lines in canonical form: sorted, one field order,
 * money and rates at a fixed decimal precision. Two multisets of lines that
 * agree on every fact produce byte-identical text.
 * @param {Array} lines - parsed lines.jsonl entries
 * @param {Object} [book] - the parsed book.toml the lines belong to, whose
 *   diya-gl:formatVersion selects the schema version (schemaVersionOf)
 * @returns {string} the canonical lines.jsonl text, newline-terminated
 */
export function canonicalLinesJsonl(lines, book) {
  const { lines: linesSchema } = compiled()[schemaVersionOf(book)];
  const lineFieldOrder = Object.keys(linesSchema.properties);
  const sorted = [...lines].sort(lineOrderOf(book));
  return sorted.map((line) => canonicalLineText(line, lineFieldOrder, linesSchema)).join("\n") + "\n";
}

/**
 * One line's own fields reordered to the schema's declared order, values
 * untouched -- the shape writeBookJson (diya-gl-interchange.js) serialises a
 * line as. Any field the schema does not declare is kept, after the
 * declared ones, so an unrecognised key is lost to validation rather than
 * to this reordering.
 * @param {Object} line
 * @param {Object} [book] - the parsed book.toml the line belongs to, whose
 *   diya-gl:formatVersion selects the schema version (schemaVersionOf)
 * @returns {Object}
 */
export function orderedLine(line, book) {
  const { lines: linesSchema } = compiled()[schemaVersionOf(book)];
  const ordered = {};
  for (const field of Object.keys(linesSchema.properties)) {
    if (field in line && line[field] !== undefined) ordered[field] = line[field];
  }
  for (const field of Object.keys(line)) {
    if (!(field in ordered)) ordered[field] = line[field];
  }
  return ordered;
}

// ============================================================================
// canonicalBookToml
// ============================================================================

// The one property name that identifies an entry on each array-of-tables
// register. An array whose item schema declares none of these (directors,
// dividends, charges: none has an id an diya-gl line can name) keeps its
// original order, because there is nothing else to sort it by that would
// not be arbitrary.
const ARRAY_ID_FIELDS = ["employeeID", "assetID", "agreementID", "memberID"];

function idFieldOf(itemSchema) {
  const props = itemSchema?.properties || {};
  return ARRAY_ID_FIELDS.find((field) => field in props);
}

function sortById(items, itemSchema) {
  const idField = idFieldOf(itemSchema);
  if (!idField) return items;
  return [...items].sort((a, b) => String(a[idField]).localeCompare(String(b[idField])));
}

// A basic TOML string: backslash and quote escaped, and every control
// character too, since a reason or a journal's workings can hold a newline
// or a tab.
const TOML_ESCAPES = { "\b": "\\b", "\t": "\\t", "\n": "\\n", "\f": "\\f", "\r": "\\r", '"': '\\"', "\\": "\\\\" };

function tomlString(value) {
  const escaped = String(value).replace(
    /[\u0000-\u001f\u007f"\\]/g,
    (ch) => TOML_ESCAPES[ch] ?? `\\u${ch.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );
  return `"${escaped}"`;
}

const isPlainObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value) && !(value instanceof Date);

// A history event's change to the book names its place by JSON Pointer, and
// holds what was there before and after.
const isBookChange = (value) => typeof value.path === "string";
const pathOf = (pointer) =>
  pointer
    .split("/")
    .slice(1)
    .map((part) => part.replaceAll("~1", "/").replaceAll("~0", "~"));

// The place in the book of a member of a free value, or null.
function memberPath(value, key, path) {
  if (isBookChange(value) && (key === "before" || key === "after")) return pathOf(value.path);
  return path && [...path, key];
}

// A value the schema gives no type of its own: a history event's before and
// after, which hold whatever line or book field changed. An object prints as
// an inline table with its keys sorted, by the chart where path names a table
// of the book that is keyed by account; a number as itself, a Date as a
// date, a string quoted; an absent or null member is left out.
function tomlFreeValue(value, byAccount, path = null) {
  if (Array.isArray(value)) return `[${value.map((item) => tomlFreeValue(item, byAccount)).join(", ")}]`;
  if (value instanceof Date) return formatDate(value);
  if (isPlainObject(value)) {
    const members = Object.keys(value)
      .filter((key) => value[key] !== undefined && value[key] !== null)
      .sort(path && isKeyedByAccount(path) ? byAccount : undefined)
      .map((key) => `${tomlKey(key)} = ${tomlFreeValue(value[key], byAccount, memberPath(value, key, path))}`);
    return members.length === 0 ? "{}" : `{ ${members.join(", ")} }`;
  }
  if (typeof value === "boolean" || typeof value === "number") return String(value);
  return tomlString(value);
}

function tomlScalar(value, propSchema, byAccount) {
  if (Array.isArray(value)) return `[${value.map((item) => tomlScalar(item, propSchema?.items || {}, byAccount)).join(", ")}]`;
  if (isPlainObject(value)) return tomlFreeValue(value, byAccount);
  if (isDateField(propSchema) || value instanceof Date) return formatDate(value);
  if (typeof value === "boolean") return String(value);
  if (typeof value === "number") return formatNumber(value, propSchema);
  return tomlString(value);
}

// Every diya-gl: extension key holds a colon, which a bare TOML key cannot.
const BARE_TOML_KEY = /^[A-Za-z0-9_-]+$/;

function tomlKey(key) {
  return BARE_TOML_KEY.test(key) ? key : tomlString(key);
}

// The chart of accounts nests one level deeper than every other book table:
// section, then account code, then the accountDefinition fields. Nothing
// else in book.toml has this shape, so it is rendered on its own rather than
// forcing the generic table walker below to grow a third case for it. An
// accountDefinition field that is itself an object (v3's diya-gl:labels)
// prints as a table of its own straight after the account's scalars.
function renderAccounts(bookSchema, accounts, lines, byAccount) {
  const sectionSchema = bookSchema.properties.accounts.properties;
  for (const section of Object.keys(sectionSchema)) {
    if (!accounts[section]) continue;
    const accountDefSchema = resolveRef(bookSchema, Object.values(sectionSchema[section].patternProperties)[0]);
    for (const code of Object.keys(accounts[section]).sort(byAccount)) {
      const header = `accounts.${section}."${code}"`;
      lines.push(`[${header}]`);
      const account = accounts[section][code];
      const nestedKeys = [];
      for (const key of Object.keys(accountDefSchema.properties)) {
        if (account[key] === undefined) continue;
        const fieldSchema = resolveRef(bookSchema, accountDefSchema.properties[key]);
        if (fieldSchema.type === "object") {
          nestedKeys.push(key);
          continue;
        }
        lines.push(`${tomlKey(key)} = ${tomlScalar(account[key], fieldSchema, byAccount)}`);
      }
      lines.push("");
      for (const key of nestedKeys) {
        renderObjectTable(
          bookSchema,
          `${header}.${tomlKey(key)}`,
          account[key],
          resolveRef(bookSchema, accountDefSchema.properties[key]),
          lines,
          byAccount,
        );
      }
    }
  }
}

const ACCOUNT_TABLE_HEADERS = new Set(KEYED_BY_ACCOUNT.map((path) => path.map(tomlKey).join(".")));

// A table whose keys are data rather than declared fields: a patternProperties
// object with no properties of its own (openingBalances.bankAccounts, v3's
// diya-gl:statementBalances and a filing's figures). Its keys sort, accounts
// in the order of the chart, and each prints quoted. A scalar value prints
// as `"key" = value`; an array value (a statement balance list) prints as a
// [[header."key"]] block per item.
function renderKeyedTable(bookSchema, header, value, objectSchema, lines, byAccount) {
  const valueSchema = resolveRef(bookSchema, Object.values(objectSchema.patternProperties)[0]);
  const keys = Object.keys(value).sort(ACCOUNT_TABLE_HEADERS.has(header) ? byAccount : undefined);
  if (valueSchema.type === "array") {
    for (const key of keys) {
      renderArrayOfTables(
        bookSchema,
        `${header}.${tomlString(key)}`,
        value[key],
        resolveRef(bookSchema, valueSchema.items),
        lines,
        byAccount,
      );
    }
    return;
  }
  lines.push(`[${header}]`);
  for (const key of keys) lines.push(`${tomlString(key)} = ${tomlScalar(value[key], valueSchema, byAccount)}`);
  lines.push("");
}

// An array prints as [[key]] blocks when its items are tables, and inline
// (an employee address's lines) when they are scalars.
function isTableItem(itemSchema) {
  return Boolean(itemSchema) && (itemSchema.type === "object" || Boolean(itemSchema.properties));
}

// A plain object table (documentInfo, entityInformation, stock, tax's own
// sub-sections, openingBalances' assetClassAmounts): every property in
// schema order, scalars as `key = value`, a nested object recursed as
// `[header.key]`, an array as `[[header.key]]` blocks (structuresBuildings
// AllowanceClaim, tax.selfEmployment.allowances' own claim arrays), and a
// patternProperties dict as renderKeyedTable prints it.
function renderObjectTable(bookSchema, header, value, objectSchema, lines, byAccount) {
  if (objectSchema?.patternProperties && !objectSchema.properties) {
    renderKeyedTable(bookSchema, header, value, objectSchema, lines, byAccount);
    return;
  }
  const props = objectSchema?.properties || {};
  const scalarKeys = [];
  const nestedKeys = [];
  const arrayKeys = [];
  for (const key of Object.keys(props)) {
    if (value[key] === undefined) continue;
    const propSchema = resolveRef(bookSchema, props[key]);
    if (propSchema.type === "array" && isTableItem(resolveRef(bookSchema, propSchema.items))) arrayKeys.push(key);
    else if (propSchema.type === "object") nestedKeys.push(key);
    else scalarKeys.push(key);
  }
  if (scalarKeys.length > 0) {
    lines.push(`[${header}]`);
    for (const key of scalarKeys) lines.push(`${tomlKey(key)} = ${tomlScalar(value[key], resolveRef(bookSchema, props[key]), byAccount)}`);
    lines.push("");
  }
  for (const key of nestedKeys) {
    renderObjectTable(bookSchema, `${header}.${tomlKey(key)}`, value[key], resolveRef(bookSchema, props[key]), lines, byAccount);
  }
  for (const key of arrayKeys) {
    const propSchema = resolveRef(bookSchema, props[key]);
    renderArrayOfTables(bookSchema, `${header}.${tomlKey(key)}`, value[key], resolveRef(bookSchema, propSchema.items), lines, byAccount);
  }
}

// items is an array-of-tables ([[key]] blocks); an item field whose own
// schema is an object (structuresBuildingsAllowanceClaim's building) prints
// as a [key.field] table straight after that item's own [[key]] block,
// rather than as a scalar -- the one shape "[[key]]" plus a following
// object header can express without a nesting level of its own.
function renderArrayOfTables(bookSchema, key, items, itemSchema, lines, byAccount) {
  for (const item of sortById(items, itemSchema)) {
    lines.push(`[[${key}]]`);
    const nestedFields = [];
    for (const field of Object.keys(itemSchema.properties)) {
      if (item[field] === undefined) continue;
      const fieldSchema = resolveRef(bookSchema, itemSchema.properties[field]);
      if (fieldSchema.type === "object") {
        nestedFields.push(field);
        continue;
      }
      lines.push(`${tomlKey(field)} = ${tomlScalar(item[field], fieldSchema, byAccount)}`);
    }
    lines.push("");
    for (const field of nestedFields) {
      renderObjectTable(
        bookSchema,
        `${key}.${tomlKey(field)}`,
        item[field],
        resolveRef(bookSchema, itemSchema.properties[field]),
        lines,
        byAccount,
      );
    }
  }
}

/**
 * Render a parsed book.toml in canonical form: tables and their keys in
 * schema order, every array-of-tables sorted by its id field, money and
 * rates at a fixed decimal precision, dates as YYYY-MM-DD. Two books that
 * agree on every fact produce byte-identical text.
 * @param {Object} book - parsed book.toml (dates as TOML Date instances or
 *   ISO strings -- either reads the same, since date fields are told apart
 *   by the schema's own "format": "date", not by the JS type in hand)
 * @returns {string} the canonical book.toml text
 */
export function canonicalBookToml(book) {
  const { book: bookSchema } = compiled()[schemaVersionOf(book)];
  const lines = [];
  const byAccount = accountOrderOf(book);
  for (const key of Object.keys(bookSchema.properties)) {
    if (book[key] === undefined) continue;
    if (key === "accounts") {
      renderAccounts(bookSchema, book[key], lines, byAccount);
      continue;
    }
    const propSchema = resolveRef(bookSchema, bookSchema.properties[key]);
    if (propSchema.type === "array") {
      renderArrayOfTables(bookSchema, tomlKey(key), book[key], resolveRef(bookSchema, propSchema.items), lines, byAccount);
    } else {
      renderObjectTable(bookSchema, tomlKey(key), book[key], propSchema, lines, byAccount);
    }
  }
  return lines.join("\n");
}

/**
 * The book's top-level tables reordered to the schema's declared order,
 * values untouched, and each table of accounts in the order its accounts'
 * numbers give -- the shape writeBookJson (diya-gl-interchange.js)
 * serialises a book as. Any table the schema does not declare is kept,
 * after the declared ones.
 * @param {Object} book - parsed book.toml
 * @returns {Object}
 */
export function orderedBookTopLevel(book) {
  const { book: bookSchema } = compiled()[schemaVersionOf(book)];
  const tables = withAccountsInKeyOrder(book);
  const ordered = {};
  for (const key of Object.keys(bookSchema.properties)) {
    if (tables[key] !== undefined) ordered[key] = tables[key];
  }
  for (const key of Object.keys(tables)) {
    if (!(key in ordered)) ordered[key] = tables[key];
  }
  return ordered;
}
