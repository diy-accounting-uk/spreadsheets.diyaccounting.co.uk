// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-schema.js — The one validator for diya-gl book.toml and lines.jsonl
// data. Compiles the published v2, v3, v4 and v5 JSON Schemas (draft 2020-12) with
// ajv, validates each book against the version its own diya-gl:formatVersion
// selects (schemaVersionOf), and adds the two rules JSON Schema itself cannot
// state: that every line's accountMainID names a declared account, and that
// every diya-gl:hpAgreement, diya-gl:assetID, diya-gl:memberID, diya-gl:leaseID, diya-gl:loanID and
// diya-gl:projectID names an entry on the matching book.toml register. A bank line's stored match has to
// name sales or purchase lines the book carries and add up to the bank line,
// a saved match rule has to name an account the chart declares, a due date
// falls on or after the day of the sale or purchase, a book's stated
// keep-until day falls after the day the law asks for, and each import log
// entry names a declared bank account and an importID of its own.

import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import standaloneCode from "ajv/dist/standalone/index.js";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { SCHEMA_RESOURCES, SCHEMA_VERSIONS, nodeResourceLoader, resourcePathWithinRoot, schemaVersionOf } from "./app-resources.js";
import { matchFaults, MATCH_RULES_FIELD } from "./diya-gl-match.js";
import { longCodeFaults } from "./diya-gl-v5.js";
import { retention, KEEP_UNTIL_FIELD } from "./diya-gl-retention.js";
import { importLogFaults } from "./diya-gl-import-log.js";
import { PROPERTIES_FIELD, PROPERTY_REF_FIELD } from "./property-accounts.js";

// The published schemas compile once, on the first validation rather than
// on import. A caller that cannot read files — the books page — hands them in
// with useSchemas() before validating anything; in Node they come off disk.
let validators = null;

// Every schema version the engine reads, each with its book and its lines
// schema. A caller that hands in fewer would leave a book of the missing
// version with nothing to validate it, so the call fails instead.
function requireEveryVersion(schemas, caller) {
  for (const version of SCHEMA_VERSIONS) {
    if (!schemas?.[version]?.book || !schemas?.[version]?.lines) {
      throw new Error(`${caller} needs the book and lines schemas of every version (${SCHEMA_VERSIONS.join(", ")}); ${version} is missing`);
    }
  }
}

function compileSchemas(schemas) {
  requireEveryVersion(schemas, "useSchemas()");
  const ajv = new Ajv2020({ allErrors: true });
  addFormats(ajv);
  return Object.fromEntries(
    SCHEMA_VERSIONS.map((version) => [version, { book: ajv.compile(schemas[version].book), lines: ajv.compile(schemas[version].lines) }]),
  );
}

/**
 * Supply the schemas rather than have them read from disk. The books page
 * fetches them and calls this before its first validation.
 * @param {{v2: {book: Object, lines: Object}, v3: {book: Object, lines: Object}, v4: {book: Object, lines: Object}, v5: {book: Object, lines: Object}}} schemas -
 *   each version's parsed diya-gl-book-<version>.schema.json and diya-gl-lines-<version>.schema.json
 */
export function useSchemas(schemas) {
  validators = compileSchemas(schemas);
}

/**
 * Supply the two validators already compiled, rather than have this module
 * compile the schemas itself. They must be shaped exactly like ajv's own
 * compiled validators: called with the parsed data, each returns a boolean
 * and leaves its failures on its own `.errors` property.
 *
 * This is the injection seam for a caller with no `new Function` - a Content
 * Security Policy with no `unsafe-eval` forbids the `new Function` inside
 * ajv.compile, which useSchemas() and loadSchemasFrom() both reach. The
 * books bundle takes a different route to the same result (see
 * scripts/build-diya-gl-bundle.mjs: it resolves ajv's own imports to functions
 * generateStandaloneValidatorSource() built ahead of time, so useSchemas()
 * and loadSchemasFrom() keep working unchanged); this function is the direct
 * seam for a caller - a test proving the two validator sources agree, or a
 * future one - that would rather hand the compiled validators in itself.
 * @param {{v2: {book: Function, lines: Function}, v3: {book: Function, lines: Function}, v4: {book: Function, lines: Function}, v5: {book: Function, lines: Function}}} generated
 */
export function useValidators(generated) {
  requireEveryVersion(generated, "useValidators()");
  validators = generated;
}

/**
 * The names generateStandaloneValidatorSource() exports each version's two
 * validators under: validateBookV2, validateLinesV2, validateBookV3,
 * validateLinesV3, validateBookV4, validateLinesV4, validateBookV5,
 * validateLinesV5.
 */
export const STANDALONE_VALIDATOR_NAMES = Object.fromEntries(
  SCHEMA_VERSIONS.map((version) => {
    const suffix = version.toUpperCase();
    return [version, { book: `validateBook${suffix}`, lines: `validateLines${suffix}` }];
  }),
);

/**
 * Turn the schemas into the source of a standalone JavaScript module that
 * exports each version's two validators under STANDALONE_VALIDATOR_NAMES -
 * ajv's own code generator, run once here rather than by `new Function`
 * every time a page loads. The source still calls a bare
 * `require("ajv-formats/dist/formats")` for its format checks, so a caller
 * bundles it (esbuild, webpack, rollup) before running it anywhere the module
 * has no `require`.
 * @param {{v2: {book: Object, lines: Object}, v3: {book: Object, lines: Object}, v4: {book: Object, lines: Object}, v5: {book: Object, lines: Object}}} schemas - as useSchemas() takes them
 * @returns {string} an ES module's source
 */
export function generateStandaloneValidatorSource(schemas) {
  requireEveryVersion(schemas, "generateStandaloneValidatorSource()");
  const ajv = new Ajv2020({ allErrors: true, code: { source: true, esm: true } });
  addFormats(ajv);
  const exports = {};
  for (const version of SCHEMA_VERSIONS) {
    for (const kind of ["book", "lines"]) {
      const key = `${kind}-${version}`;
      ajv.addSchema(schemas[version][kind], key);
      exports[STANDALONE_VALIDATOR_NAMES[version][kind]] = key;
    }
  }
  return standaloneCode(ajv, exports);
}

// Every version's two schemas, read through a resource loader or off disk.
async function readSchemas(readText) {
  const entries = await Promise.all(
    SCHEMA_VERSIONS.map(async (version) => {
      const [book, lines] = await Promise.all([
        readText(SCHEMA_RESOURCES[version].book).then(JSON.parse),
        readText(SCHEMA_RESOURCES[version].lines).then(JSON.parse),
      ]);
      return [version, { book, lines }];
    }),
  );
  return Object.fromEntries(entries);
}

/**
 * Load and compile every version's schemas through a resource loader, for a
 * caller that has one but would rather not parse the JSON itself.
 * @param {{readText: (path: string) => Promise<string>}} [resources]
 */
export async function loadSchemasFrom(resources = nodeResourceLoader()) {
  useSchemas(await readSchemas((path) => resources.readText(path)));
}

// Validation is synchronous, and every caller in the pipeline relies on that,
// so the Node fallback reads the schema files synchronously. A bundle with no
// file system reaches this only when the page forgot to call useSchemas(), and
// then it fails loudly rather than validating nothing.
function compiled() {
  if (validators) return validators;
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
    validators = compileSchemas(
      Object.fromEntries(
        SCHEMA_VERSIONS.map((version) => [
          version,
          { book: read(SCHEMA_RESOURCES[version].book), lines: read(SCHEMA_RESOURCES[version].lines) },
        ]),
      ),
    );
  } catch (cause) {
    throw new Error(
      "the diya-gl schemas could not be read; a caller with no file system has to call useSchemas() or loadSchemasFrom() first",
      {
        cause,
      },
    );
  }
  return validators;
}

const UNKNOWN_FIELD = "must NOT have additional properties";

function formatAjvError(prefix, error) {
  return `${prefix}${error.instancePath || "/"} ${error.message}`;
}

/**
 * Whether a validation error is a field the published schema does not name,
 * which is how a book made with a newer version reads here.
 * @param {string} error - one of validateBook()'s or validateLines()'s errors
 */
export function isUnknownField(error) {
  return error.endsWith(UNKNOWN_FIELD);
}

// TOML dates parse to JS Date instances (smol-toml, and every other TOML
// parser this book format has used), never to strings. The schema declares
// them as ISO 8601 strings, matching lines.jsonl and the schema's own JSON
// Schema "date" format, so a book fresh off the parser is walked once to
// turn every Date into the string the schema expects before it is checked.
function withIsoDates(value) {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (Array.isArray(value)) return value.map(withIsoDates);
  if (value && typeof value === "object") {
    const out = {};
    for (const [key, v] of Object.entries(value)) out[key] = withIsoDates(v);
    return out;
  }
  return value;
}

// The schema versions that hold a book to the rules v3 added beside its
// schema: pounds sterling, a foreign line stating all four original amount
// fields, and a Company book's journal entries balancing.
const KEPT_IN_POUNDS_VERSIONS = new Set(["v3", "v4", "v5"]);

/**
 * Validate a parsed book.toml against the published book schema of its own
 * version (schemaVersionOf): diya-gl-book-v5 for a "diya-gl/5" book, diya-gl-book-v4 for a "diya-gl/4" book,
 * diya-gl-book-v3 for a "diya-gl/3" book, diya-gl-book-v2 for every other.
 * @param {Object} book - parsed book.toml (TOML dates as JS Date instances, as every TOML parser returns them)
 * @returns {{valid: boolean, errors: string[]}}
 */
export function validateBook(book) {
  const version = schemaVersionOf(book);
  const validateBookSchema = compiled()[version].book;
  const valid = validateBookSchema(withIsoDates(book));
  const errors = valid ? [] : validateBookSchema.errors.map((e) => formatAjvError("book", e));
  const currency = book?.documentInfo?.defaultCurrency;
  if (KEPT_IN_POUNDS_VERSIONS.has(version) && currency !== undefined && currency !== POUNDS_STERLING) {
    errors.push(
      `book/documentInfo/defaultCurrency is "${currency}": a ${book.documentInfo["diya-gl:formatVersion"]} book is kept in pounds sterling (GBP)`,
    );
  }
  if (version === "v5") errors.push(...longCodeFaults(book));
  errors.push(...matchRuleFaults(book));
  errors.push(...keepUntilFaults(book));
  errors.push(...importLogFaults(book));
  errors.push(...projectFaults(book));
  errors.push(...propertyFaults(book));
  errors.push(...partnerFaults(book));
  errors.push(...budgetFaults(book));
  return { valid: errors.length === 0, errors };
}

/**
 * Every fault that the reader refuses a book for, the book's own and then
 * its lines', as validateBook() and validateLines() say them.
 * @param {Object} book - parsed book.toml
 * @param {Array} lines - parsed lines.jsonl entries
 * @returns {string[]} none for a book that opens
 */
export function bookFaults(book, lines) {
  return [...validateBook(book).errors, ...validateLines(lines, book).errors];
}

const PARTNERSHIP_STRUCTURES = new Set(["partnership", "llp"]);

const SELF_EMPLOYED_PRODUCT = "SelfEmployed";
const LLP_ONLY_PARTNER_FIELDS = ["designatedMember", "capitalClass"];

// A business structure belongs to a Self Employed book, a partners register
// to a partnership or an LLP, and a member's designation and capital class
// to an LLP.
function partnerFaults(book) {
  const faults = [];
  const structure = book?.entityInformation?.["diya-gl:businessStructure"];
  const product = book?.entityInformation?.["diya-gl:product"];
  if (structure !== undefined && product !== SELF_EMPLOYED_PRODUCT) {
    faults.push(
      `entityInformation: diya-gl:businessStructure belongs to a ${SELF_EMPLOYED_PRODUCT} book, got diya-gl:product ${product === undefined ? "none" : `"${product}"`}`,
    );
  }
  if (!Array.isArray(book?.partners)) return faults;
  if (!PARTNERSHIP_STRUCTURES.has(structure)) {
    faults.push(
      `partners: a partners register needs entityInformation diya-gl:businessStructure "partnership" or "llp", got ${structure === undefined ? "none" : `"${structure}"`}`,
    );
  }
  if (structure !== "llp") {
    book.partners.forEach((partner, index) => {
      for (const field of LLP_ONLY_PARTNER_FIELDS) {
        if (partner?.[field] !== undefined)
          faults.push(`partners[${index}]: ${field} belongs to an LLP member, and this book is not an LLP`);
      }
    });
  }
  return faults;
}

const POUNDS_STERLING = "GBP";

// A saved match rule's ID is unique in the book, and the account it posts
// to is one the chart declares.
// Each budget row once for its account, month and kind.
function budgetFaults(book) {
  if (!Array.isArray(book?.budget)) return [];
  const seen = new Set();
  const faults = [];
  for (const row of book.budget) {
    const kind = row.kind ?? "budget";
    const key = `${row.accountMainID}|${row.month}|${kind}`;
    if (seen.has(key)) faults.push(`budget: account ${row.accountMainID} in ${row.month} is declared more than once as a ${kind}`);
    seen.add(key);
  }
  return faults;
}

// Each project once in the register, and ending on or after its start.
function projectFaults(book) {
  if (!Array.isArray(book?.projects)) return [];
  const seen = new Set();
  const faults = [];
  for (const project of book.projects) {
    if (seen.has(project.projectID)) faults.push(`projects: projectID "${project.projectID}" is declared more than once`);
    seen.add(project.projectID);
    const start = withIsoDates(project.startDate);
    const end = withIsoDates(project.endDate);
    if (start && end && end < start) faults.push(`projects: ${project.projectID} ends on ${end}, before it starts on ${start}`);
  }
  return faults;
}

// Each property once in the register.
function propertyFaults(book) {
  const refs = (Array.isArray(book?.[PROPERTIES_FIELD]) ? book[PROPERTIES_FIELD] : []).map((property) => property.propertyRef);
  return [...new Set(refs.filter((ref, index) => refs.indexOf(ref) !== index))].map(
    (ref) => `${PROPERTIES_FIELD}: propertyRef "${ref}" is declared more than once`,
  );
}

// A stated keep-until day only lengthens how long the book is kept.
function keepUntilFaults(book) {
  if (!book?.[KEEP_UNTIL_FIELD]?.date || !book?.documentInfo?.periodCoveredEnd) return [];
  const { stated, lawKeepUntil } = retention(book);
  return stated.date > lawKeepUntil
    ? []
    : [`${KEEP_UNTIL_FIELD}: ${stated.date} is not after ${lawKeepUntil}, the day the law asks the book to be kept until`];
}

function matchRuleFaults(book) {
  const rules = book?.[MATCH_RULES_FIELD];
  if (!Array.isArray(rules)) return [];
  const faults = [];
  const seen = new Set();
  const accounts = declaredAccountCodes(book);
  for (const rule of rules) {
    if (seen.has(rule.ruleID)) faults.push(`book/${MATCH_RULES_FIELD}: the ruleID "${rule.ruleID}" names more than one rule`);
    seen.add(rule.ruleID);
    if (rule.accountMainID !== undefined && !accounts.has(rule.accountMainID)) {
      faults.push(
        `book/${MATCH_RULES_FIELD}: rule "${rule.ruleID}" posts to account "${rule.accountMainID}", which book.toml accounts does not declare`,
      );
    }
  }
  return faults;
}

// The fields a line in another currency states beside its amount in pounds:
// the original amount and currency, and the rate and day it was translated
// at. The rate's source is asked for by a book check, not here.
const ORIGINAL_AMOUNT_FIELDS = [
  "amountOriginalAmount",
  "amountOriginalCurrency",
  "amountOriginalExchangeRate",
  "amountOriginalExchangeRateDate",
];
const COMPANY_PRODUCT = "Company";

// Each journal entry of a Company book (the journal lines sharing a document
// reference) whose debits and credits part by a penny or more.
function unbalancedJournalEntries(lines) {
  const entries = new Map();
  for (const line of lines) {
    if (line.sourceJournalID !== "journal") continue;
    const key = line.documentReference ?? `no reference, ${line.entryNumber}`;
    const entry = entries.get(key) ?? { reference: key, debit: 0, credit: 0, entryNumbers: [] };
    const pence = Math.round((Number(line.amount) || 0) * 100);
    if (line.debitCreditCode === "D") entry.debit += pence;
    else if (line.debitCreditCode === "C") entry.credit += pence;
    entry.entryNumbers.push(line.entryNumber);
    entries.set(key, entry);
  }
  return [...entries.values()].filter((entry) => entry.debit !== entry.credit);
}

// Every section of the chart of accounts a line's accountMainID can name.
const ACCOUNT_SECTIONS = ["sales", "purchases", "bank", "capital", "assets", "liabilities"];

function declaredAccountCodes(book) {
  const codes = new Set();
  for (const section of ACCOUNT_SECTIONS) {
    for (const code of Object.keys(book?.accounts?.[section] || {})) codes.add(code);
  }
  return codes;
}

function declaredIDs(entries, idField) {
  return new Set((entries || []).map((entry) => entry[idField]).filter((id) => id !== undefined));
}

/**
 * Validate a book's lines.jsonl entries against the published lines schema
 * of the book's own version (schemaVersionOf), then against the book: every
 * accountMainID has to name a declared account, and every
 * diya-gl:hpAgreement / diya-gl:assetID / diya-gl:memberID / diya-gl:leaseID / diya-gl:loanID has to name an
 * entry on the book's own hpAgreements / fixedAssets / members / leases / loans register. A register the book does
 * not declare is not checked, because a product subset with no such
 * register carries no lines that could name one either. A diya-gl:projectID
 * has to name a projects[] entry, since any book may tag a line with one, and a
 * diya-gl:propertyRef a diya-gl:properties[] entry.
 * @param {Array} lines - parsed lines.jsonl entries
 * @param {Object} book - parsed book.toml, for the referential checks
 * @returns {{valid: boolean, errors: string[]}}
 */
export function validateLines(lines, book) {
  const validateLineSchema = compiled()[schemaVersionOf(book)].lines;
  const errors = [];

  const accountCodes = declaredAccountCodes(book);
  const hpAgreementIDs = book?.hpAgreements ? declaredIDs(book.hpAgreements, "agreementID") : null;
  const assetIDs = book?.fixedAssets ? declaredIDs(book.fixedAssets, "assetID") : null;
  const memberIDs = book?.members ? declaredIDs(book.members, "memberID") : null;
  const partnerIDs = book?.partners ? declaredIDs(book.partners, "partnerID") : null;
  const leaseIDs = book?.leases ? declaredIDs(book.leases, "leaseID") : null;
  const loanIDs = book?.loans ? declaredIDs(book.loans, "loanID") : null;
  const projectIDs = declaredIDs(book?.projects || [], "projectID");
  const propertyRefs = declaredIDs(book?.[PROPERTIES_FIELD] || [], "propertyRef");

  lines.forEach((line, index) => {
    const label = `line ${index + 1} (${line.entryNumber || "no entryNumber"})`;
    if (!validateLineSchema(line)) {
      for (const e of validateLineSchema.errors) errors.push(formatAjvError(`${label}: `, e));
    }
    if (line.accountMainID !== undefined && !accountCodes.has(line.accountMainID)) {
      errors.push(`${label}: accountMainID "${line.accountMainID}" is not declared in book.toml accounts`);
    }
    if (hpAgreementIDs && line["diya-gl:hpAgreement"] !== undefined && !hpAgreementIDs.has(line["diya-gl:hpAgreement"])) {
      errors.push(
        `${label}: diya-gl:hpAgreement "${line["diya-gl:hpAgreement"]}" does not match any hpAgreements[].agreementID in book.toml`,
      );
    }
    if (assetIDs && line["diya-gl:assetID"] !== undefined && !assetIDs.has(line["diya-gl:assetID"])) {
      errors.push(`${label}: diya-gl:assetID "${line["diya-gl:assetID"]}" does not match any fixedAssets[].assetID in book.toml`);
    }
    if (memberIDs && line["diya-gl:memberID"] !== undefined && !memberIDs.has(line["diya-gl:memberID"])) {
      errors.push(`${label}: diya-gl:memberID "${line["diya-gl:memberID"]}" does not match any members[].memberID in book.toml`);
    }
    if (partnerIDs && line["diya-gl:partnerID"] !== undefined && !partnerIDs.has(line["diya-gl:partnerID"])) {
      errors.push(`${label}: diya-gl:partnerID "${line["diya-gl:partnerID"]}" does not match any partners[].partnerID in book.toml`);
    }
    if (leaseIDs && line["diya-gl:leaseID"] !== undefined && !leaseIDs.has(line["diya-gl:leaseID"])) {
      errors.push(`${label}: diya-gl:leaseID "${line["diya-gl:leaseID"]}" does not match any leases[].leaseID in book.toml`);
    }
    if (loanIDs && line["diya-gl:loanID"] !== undefined && !loanIDs.has(line["diya-gl:loanID"])) {
      errors.push(`${label}: diya-gl:loanID "${line["diya-gl:loanID"]}" does not match any loans[].loanID in book.toml`);
    }
    if (line[PROPERTY_REF_FIELD] !== undefined && !propertyRefs.has(line[PROPERTY_REF_FIELD])) {
      errors.push(
        `${label}: ${PROPERTY_REF_FIELD} "${line[PROPERTY_REF_FIELD]}" does not match any ${PROPERTIES_FIELD}[].propertyRef in book.toml`,
      );
    }
    if (line["diya-gl:projectID"] !== undefined && !projectIDs.has(line["diya-gl:projectID"])) {
      errors.push(`${label}: diya-gl:projectID "${line["diya-gl:projectID"]}" does not match any projects[].projectID in book.toml`);
    }
  });

  if (KEPT_IN_POUNDS_VERSIONS.has(schemaVersionOf(book))) {
    const format = book.documentInfo["diya-gl:formatVersion"];
    lines.forEach((line, index) => {
      const label = `line ${index + 1} (${line.entryNumber || "no entryNumber"})`;
      if (line.amountCurrency !== undefined && line.amountCurrency !== POUNDS_STERLING) {
        errors.push(
          `${label}: amountCurrency is "${line.amountCurrency}": a ${format} book's amounts are in pounds sterling (GBP); a line in another currency states it in ${ORIGINAL_AMOUNT_FIELDS.join(", ")}`,
        );
      }
      const stated = ORIGINAL_AMOUNT_FIELDS.filter((field) => line[field] !== undefined);
      if (stated.length > 0 && stated.length < ORIGINAL_AMOUNT_FIELDS.length) {
        const missing = ORIGINAL_AMOUNT_FIELDS.filter((field) => line[field] === undefined);
        errors.push(`${label}: states ${stated.join(", ")} but not ${missing.join(", ")}: a line in another currency states all four`);
      }
    });
    for (const fault of matchFaults(lines, book)) errors.push(`diya-gl:settlesEntry: ${fault}`);
    lines.forEach((line, index) => {
      const due = line["diya-gl:dueDate"];
      if (due !== undefined && line.postingDate !== undefined && due < line.postingDate) {
        errors.push(
          `line ${index + 1} (${line.entryNumber || "no entryNumber"}): diya-gl:dueDate ${due} is before its postingDate ${line.postingDate}`,
        );
      }
    });
    if (book?.entityInformation?.["diya-gl:product"] === COMPANY_PRODUCT) {
      for (const entry of unbalancedJournalEntries(lines)) {
        errors.push(
          `journal entry ${entry.reference} (${entry.entryNumbers.join(", ")}) does not balance: debits ${entry.debit / 100}, credits ${entry.credit / 100}`,
        );
      }
    }
  }

  return { valid: errors.length === 0, errors };
}
