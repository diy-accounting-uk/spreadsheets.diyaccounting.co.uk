// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-tools.js — the MCP tools, each a thin call into a function
// tested on its own: extract_book wraps export.js's --file pipeline
// (diya-gl-interchange.js underneath, so every kind it reads loads here too),
// report and edit_lines wrap the diya-gl-calculator/report-serializer loop
// and diya-gl-edits.js, save_workbook wraps product-workbook.js for a workbook
// or package zip and diya-gl-interchange.js for the two diya-gl formats, and
// lines, chart, book and checks wrap book-queries.js, ledger wraps ledger-reports.js, new_book wraps
// diya-gl-new-book.js and roll_forward wraps diya-gl-roll-forward.js. No
// engine code lives here.
//
// extract_book and report both carry a bookChecks field alongside report --
// the same app/lib/book-checks.js results and summary export.js writes as
// bookchecks.json, run with the book's own tax year's data from
// loadTaxDataForBook. save_workbook's diya-gl-zip format writes that same
// data into the zip as its fifth file.
//
// State: one loaded book per session (a plain object this module owns the
// shape of), held in memory. extract_book replaces it outright. edit_lines
// applies a batch of named edits to the session's current book and lines and
// keeps the result as the session's new state, so a second edit_lines call
// composes onto the first the way undo-less in-memory editing implies -- report and
// save_workbook always see whatever the most recent extract_book or
// edit_lines left behind. report and edit_lines also accept an explicit
// {book, lines} pair, bypassing the session, for a caller (a test replaying
// a fixture with no .xlsx behind it) that wants the D-to-R loop without an
// extract_book call first.

import { resolve as resolvePath, dirname, join } from "path";
import { readFileSync, readdirSync, statSync, mkdirSync, writeFileSync } from "fs";
import { extractBookFromFile, buildFileReportDocument, calculatedResultsFor } from "../../bin/export.js";
import { canonicalBookToml, canonicalLinesJsonl } from "../diya-gl-canonical.js";
import { migrateToV5, stampV5 } from "../diya-gl-v5.js";
import { writeDiyaGlZip, writeBookJson, documentsOfDiyaGlZip } from "../diya-gl-interchange.js";
import { saveWorkbook, savePackageZip, loadTaxDataForBook, productOf } from "../product-workbook.js";
import { productModule } from "../products.js";
import {
  addSaleLine,
  addPurchaseLine,
  addBankLine,
  addPayrollLine,
  changeLineAmount,
  removeLine,
  changeLinePostingDate,
  changeLineAccount,
  changeLineBankAccount,
  changeLineDetail,
  changeLineQuantity,
  setLineReference,
  setLineDueDate,
  clearMatch,
  addJournalEntry,
  reverseEntry,
  setProject,
  removeProject,
  setLineProject,
  approveEntry,
  setEntryWorkings,
  setBudget,
} from "../diya-gl-edits.js";
import { LTD_LINE_EDITS, LTD_BOOK_EDITS } from "../diya-gl-edits-ltd.js";
import { PARTNERSHIP_BOOK_EDITS } from "../diya-gl-edits-partnership.js";
import { RECEIPT_LINE_EDITS } from "../diya-gl-edits-receipt.js";
import { PAYROLL_JOURNAL_EDITS } from "../payroll-journal-import.js";
import { DOCUMENT_LINE_EDITS, DOCUMENT_KINDS, documentsByEntry, documentFilesOf } from "../diya-gl-documents.js";
import { documentFromBytes, readDocumentFolder } from "../diya-gl-documents-files.js";
import { homedir } from "os";
import { fileURLToPath } from "url";
import { packContext, buildPack, PACKS } from "../packs.js";
import { planDocumentImport, applyDocumentImport, documentOfFile } from "../document-import.js";
import {
  RECONCILE_LINE_EDITS,
  RECONCILE_BOOK_EDITS,
  bankReconciliation,
  reconcilableAccounts,
  vatControlAccount,
  controlAccounts,
} from "../diya-gl-reconcile.js";
import { recordFiling, closePeriod, reopenPeriod, isoDay } from "../diya-gl-filings.js";
import { recordPayment } from "../diya-gl-deadlines.js";
import { refuseIfItWouldNotOpen } from "../book-opens.js";
import { recordedEdit, historyOf, yearEndAdjustments, lastChange, undoLastChange } from "../diya-gl-history.js";
import { runBookChecks, bookChecksJson } from "../book-checks.js";
import { UnknownAccountError } from "../unknown-account.js";
import { queryLines, chartOfAccounts, bookProfile, checksWithEntries, trialBalanceReport, LINE_GROUPINGS } from "../book-queries.js";
import { ledgerReport } from "../ledger-reports.js";
import { buildNewBook } from "../diya-gl-new-book.js";
import { buildBookFromRegister } from "../diya-gl-register-book.js";
import { rollForward, rollForwardChecks, rolledYearEnd } from "../diya-gl-roll-forward.js";
import { retention } from "../diya-gl-retention.js";
import { cisReport } from "../cis-report.js";
import { p11dReport } from "../p11d-report.js";
import { connectSource, pullSource, localCredential, SOURCE_NAMES } from "../source-connectors.js";
import { matchLines, suggestLabels, learnRules } from "../diya-gl-matching.js";
import { monthEndStatus } from "../month-end-checks.js";
import { bookAsAt, markProvisionalFigures, provisionalByAccount } from "../book-as-at.js";
import { directorsLoanStatement, dividendsAgainstReserves } from "../directors-loan.js";

// Every edit fn takes (book, lines, params); a line edit returns a new
// lines array and a book edit (Ltd's own dividend, members and charges
// registers, the project register, the filings and the period closes)
// returns a new book instead. recordedEdit tells them apart by what comes back.
export const EDITS = {
  addSaleLine,
  addPurchaseLine,
  addBankLine,
  addPayrollLine,
  changeLineAmount,
  removeLine,
  changeLinePostingDate,
  changeLineAccount,
  changeLineBankAccount,
  changeLineDetail,
  changeLineQuantity,
  setLineReference,
  setLineDueDate,
  clearMatch,
  addJournalEntry,
  reverseEntry,
  setLineProject,
  setProject,
  removeProject,
  setBudget,
  ...LTD_LINE_EDITS,
  ...LTD_BOOK_EDITS,
  ...PARTNERSHIP_BOOK_EDITS,
  ...RECEIPT_LINE_EDITS,
  ...PAYROLL_JOURNAL_EDITS,
  ...DOCUMENT_LINE_EDITS,
  ...RECONCILE_LINE_EDITS,
  ...RECONCILE_BOOK_EDITS,
  recordFiling,
  approveEntry,
  setEntryWorkings,
  closePeriod,
  reopenPeriod,
  recordPayment,
};

// Edits that read the book's history and record their own event, so they run
// as they are and not through recordedEdit.
const HISTORY_EDITS = { undoLastChange };

export const EDIT_NAMES = [...Object.keys(EDITS), ...Object.keys(HISTORY_EDITS)];

/**
 * Run one named edit and record it in the book's history.
 * @param {string} edit - a name in EDIT_NAMES
 * @param {Object} book
 * @param {Array} lines
 * @param {Object} params - the edit's params
 * @param {{by: string, via: string, tool?: string, reason?: string}} options
 * @returns {{book: Object, lines: Array}}
 */
export function runEdit(edit, book, lines, params, options) {
  if (HISTORY_EDITS[edit]) return HISTORY_EDITS[edit](book, lines, options);
  return recordedEdit(EDITS[edit], book, lines, withReason(params, options.reason), options);
}

/**
 * A fresh, empty session: no book loaded, and no document files held.
 * @returns {{book: Object|null, lines: Array|null, sourcePath: string|null, documents: Object<string, Uint8Array>}}
 */
export function createSession() {
  return { book: null, lines: null, sourcePath: null, documents: {} };
}

/**
 * Not an MCP tool: seed a session's book+lines directly from an
 * already-parsed diya-gl pair, for a caller that has D without a workbook to
 * run extract_book against (a fixture's own book.toml + lines.jsonl). A book
 * in an earlier format becomes diya-gl/5.
 * @param {Object} session
 * @param {Object} book
 * @param {Array} lines
 * @param {string|null} [sourcePath]
 * @param {Object<string, Uint8Array>} [documents] - the document files beside the book, keyed by their path under documents/
 */
export function loadIntoSession(session, book, lines, sourcePath = null, documents = {}) {
  Object.assign(session, book && lines ? migrateToV5(book, lines) : { book, lines });
  session.sourcePath = sourcePath;
  session.documents = documents;
}

function requireLoaded(session) {
  if (!session.book || !session.lines) {
    throw new Error("No book is loaded. Call extract_book first.");
  }
}

// entryNumbers: true gives every attributed figure the entryNumbers of the
// lines behind it; an array of R keys gives them to those keys alone, so a
// caller drilling into one figure is not handed every line under every
// total.
function reportFor(book, lines, entryNumbers) {
  const product = productOf(book);
  const document = buildFileReportDocument(book, lines, product, productModule(product), { attribute: Boolean(entryNumbers) });
  if (Array.isArray(entryNumbers)) {
    const wanted = new Set(entryNumbers);
    for (const entry of document.values) if (!wanted.has(entry.key)) delete entry.entryNumbers;
  }
  return document;
}

// The book checks and warnings, with the book's own tax year's data behind
// the VAT threshold warning -- the same loadTaxDataForBook call export.js's
// --file mode makes, so a session's report and a CLI export of the same
// book carry the same bookchecks.json content -- and R alongside it, so a
// product's own warning that reads the calculated accounts (Ltd's dividend
// warning against distributable profits) sees them here too.
async function bookChecksFor(book, lines) {
  const taxData = await loadTaxDataForBook(book);
  const results = calculatedResultsFor(book, lines, taxData);
  return runBookChecks({ book, lines, taxData, results });
}

// Every R key whose canonicalised value changed between two reports, with
// the numeric delta where both sides parse as a number -- the "moved
// figures" an edit's own effect is read off, generically, for whichever
// keys that particular edit happens to touch.
function diffFigures(beforeDocument, afterDocument) {
  const before = new Map(beforeDocument.values.map((entry) => [entry.key, entry.value]));
  const after = new Map(afterDocument.values.map((entry) => [entry.key, entry.value]));
  const keys = new Set([...before.keys(), ...after.keys()]);
  const moved = [];
  for (const key of keys) {
    const beforeValue = before.has(key) ? before.get(key) : null;
    const afterValue = after.has(key) ? after.get(key) : null;
    if (beforeValue === afterValue) continue;
    const beforeNumber = beforeValue === null ? null : Number(beforeValue);
    const afterNumber = afterValue === null ? null : Number(afterValue);
    const delta =
      beforeNumber !== null && afterNumber !== null && Number.isFinite(beforeNumber) && Number.isFinite(afterNumber)
        ? Number((afterNumber - beforeNumber).toFixed(6))
        : null;
    moved.push({ key, before: beforeValue, after: afterValue, delta });
  }
  moved.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  return moved;
}

/**
 * extract_book: a .xlsx or .zip path in, D (book + lines, canonical and
 * parsed) and the overtype sidecar out. Replaces the session's loaded book.
 * `product` is optional; given, it is checked against the file's own sniff
 * and a disagreement is refused by name rather than read as the wrong
 * product.
 */
async function extractBook(session, { path, product }) {
  if (!path) throw new Error("extract_book requires a path");
  const resolved = resolvePath(path);
  const { book, lines, document, overtyped } = await extractBookFromFile(resolved, { product });
  const documents = resolved.toLowerCase().endsWith(".zip") ? await documentsOfDiyaGlZip(readFileSync(resolved)) : {};
  loadIntoSession(session, book, lines, resolved, documents);
  return {
    book,
    lines,
    bookToml: canonicalBookToml(stampV5(book)),
    linesJsonl: canonicalLinesJsonl(lines, stampV5(book)),
    report: document,
    overtyped,
    bookChecks: await bookChecksFor(book, lines),
  };
}

const DATA_DIR = resolvePath(dirname(fileURLToPath(import.meta.url)), "..", "..", "data");
const inWords = (date) => date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

// The first and the last year end that a file in app/data covers, by regime: a
// self-employment file is named by the 6 April its year starts on, a company's
// by the 1 April (tax-year.js).
function coveredYearEnds(taxRegime) {
  const starts = readdirSync(DATA_DIR)
    .map((file) => new RegExp(`^${taxRegime}-(\\d{4})(?:-\\d{4})?\\.toml$`).exec(file))
    .filter(Boolean)
    .map((match) => Number(match[1]));
  const [firstDay, lastDay] = taxRegime === "ltd" ? [1, 31] : [6, 5];
  const lastMonth = taxRegime === "ltd" ? 2 : 3;
  return {
    first: new Date(Date.UTC(Math.min(...starts), 3, firstDay)),
    last: new Date(Date.UTC(Math.max(...starts) + 1, lastMonth, lastDay)),
  };
}

// The rate data for the tax year a book's own period end falls in. A year with
// no file is refused with the year ends that have one and what to do.
async function rateDataForBook(book) {
  try {
    return await loadTaxDataForBook(book);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    const { taxRegime } = productModule(productOf(book)).PRODUCT;
    const yearEnd = new Date(book.documentInfo.periodCoveredEnd);
    const { first, last } = coveredYearEnds(taxRegime);
    const next = yearEnd > last ? ", or update DIYA-GL when it has the later rates" : "";
    throw new Error(
      `DIYA-GL has no tax rates for a year that ends on ${inWords(yearEnd)}. It has them for a year end from ${inWords(first)} to ${inWords(last)}. Use a year end between those dates${next}.`,
    );
  }
}

/**
 * new_book: an empty book for a new business -- the product's starting chart
 * of accounts, the twelve months to the year end and that year's tax tables
 * -- with no lines, its R and its book checks. Replaces the session's loaded
 * book, so edit_lines can add the first transactions straight away.
 */
async function newBook(session, params = {}) {
  const book = buildNewBook(params, await rateDataForBook(buildNewBook(params)));
  const lines = [];
  loadIntoSession(session, book, lines);
  return {
    book,
    lines,
    bookToml: canonicalBookToml(stampV5(book)),
    report: reportFor(book, lines),
    bookChecks: await bookChecksFor(book, lines),
  };
}

/**
 * new_book_from_register: the book of a company's next period from the data
 * Companies House holds, given as JSON -- the roll forward of its last filed
 * accounts when they are given, an empty book otherwise, with the company, its
 * officers and its members written in. Replaces the session's loaded book.
 * The server calls no Companies House interface; the caller supplies the data.
 */
async function newBookFromRegister(session, params = {}) {
  const { book, lines, differences } = await buildBookFromRegister(params);
  loadIntoSession(session, book, lines);
  return {
    book,
    lines,
    differences,
    bookToml: canonicalBookToml(stampV5(book)),
    report: reportFor(book, lines),
    bookChecks: await bookChecksFor(book, lines),
  };
}

/**
 * roll_forward: the next year of a book (the session's loaded book, or an
 * explicit {book, lines}) -- the year end moved on a year, that year's tax
 * tables, the closing balances as opening ones and only the opening entries
 * in its lines -- with its R, its book checks and rollChecks, each opening
 * figure the next year prints against the closing figure the year printed.
 * Replaces the session's loaded book with the next year's.
 */
async function rollForwardBook(session, params = {}) {
  const priorBook = params.book ?? session.book;
  const priorLines = params.lines ?? session.lines;
  if (!priorBook || !priorLines) requireLoaded(session);
  const nextYear = { ...priorBook, documentInfo: { ...priorBook.documentInfo, periodCoveredEnd: rolledYearEnd(priorBook) } };
  const { book, lines } = rollForward(priorBook, priorLines, await rateDataForBook(nextYear));
  loadIntoSession(session, book, lines);
  const rolledReport = reportFor(book, lines);
  return {
    book,
    lines,
    bookToml: canonicalBookToml(stampV5(book)),
    linesJsonl: canonicalLinesJsonl(lines, stampV5(book)),
    report: rolledReport,
    bookChecks: await bookChecksFor(book, lines),
    rollChecks: rollForwardChecks({
      priorBook,
      priorLines,
      priorReport: reportFor(priorBook, priorLines),
      rolledBook: book,
      rolledReport,
      rolledLines: lines,
    }),
  };
}

/**
 * report: D in (the session's loaded book, or an explicit {book, lines}), R
 * out, alongside bookChecks (the book checks and warnings over D itself,
 * with the book's own tax year's data behind the VAT threshold warning).
 * Never caches R -- always a fresh run of calculateFromDiyaGl and
 * checkCompliance over whichever D is in play.
 */
async function report(session, params = {}) {
  const book = params.book ?? session.book;
  const lines = params.lines ?? session.lines;
  if (!book || !lines) requireLoaded(session);
  if (params.asAt) {
    const asAt = bookAsAt(book, lines, params.asAt);
    let document = markProvisionalFigures(reportFor(asAt.book, asAt.lines, true), asAt, Boolean(params.entryNumbers));
    if (Array.isArray(params.entryNumbers)) {
      const wanted = new Set(params.entryNumbers);
      document = {
        ...document,
        values: document.values.map(({ entryNumbers, ...entry }) => (wanted.has(entry.key) ? { ...entry, entryNumbers } : entry)),
      };
    }
    return { report: document, bookChecks: await bookChecksFor(asAt.book, asAt.lines) };
  }
  return { report: reportFor(book, lines, params.entryNumbers), bookChecks: await bookChecksFor(book, lines) };
}

/**
 * edit_lines: a batch of named edits from diya-gl-edits.js or
 * diya-gl-edits-ltd.js, each { edit, params }, applied in order to the
 * session's book and lines. Returns the edited book and lines, one R for
 * the end state, and the figures that moved between the report before the
 * first edit and the report after the last. A line edit replaces the lines
 * and a book edit (Ltd's setDividend, setMembers, setCharges,
 * recordFiling, which adds a filing to the register, and recordPayment,
 * which adds a tax payment to the payments register) replaces the
 * book; the session takes the result only when every edit succeeded, so a
 * refusal at any index leaves the session as it was before the batch. A
 * second edit_lines call builds on the first. Each edit adds one event to
 * the book's history, with the author, the route (via), the tool and the
 * edit's reason.
 */
// Who a line added or changed through this server is stamped as entered by,
// when the caller names no one.
const MCP_AUTHOR = "diya-gl MCP server";
const MCP_VIA = "mcp";

// An edit's reason, given beside its params, reaches the edits that read
// their own reason (a removal, a reversal, a close, a reopen) as params.reason.
export function withReason(params, reason) {
  const given = params ?? {};
  return reason === undefined || given.reason !== undefined ? given : { ...given, reason };
}

function editLines(
  session,
  { edits, book: explicitBook, lines: explicitLines, author = MCP_AUTHOR, via = MCP_VIA, tool = "edit_lines" } = {},
) {
  if (!Array.isArray(edits) || edits.length === 0) throw new Error("edit_lines requires a non-empty edits array");

  const startBook = explicitBook ?? session.book;
  const startLines = explicitLines ?? session.lines;
  if (!startBook || !startLines) requireLoaded(session);

  edits.forEach(({ edit } = {}, index) => {
    if (!edit) throw new Error(`edits[${index}] requires an edit name`);
    if (!EDIT_NAMES.includes(edit)) {
      throw new Error(`edits[${index}] "${edit}": unknown edit. Known edits: ${EDIT_NAMES.join(", ")}`);
    }
  });

  const before = reportFor(startBook, startLines);

  let book = startBook;
  let lines = startLines;
  edits.forEach(({ edit, params, reason }, index) => {
    try {
      ({ book, lines } = runEdit(edit, book, lines, params, { by: author, via, tool, reason }));
    } catch (error) {
      throw new Error(`edits[${index}] "${edit}": ${saidByTheTools(error).message}`);
    }
  });

  const after = reportFor(book, lines);
  if (!explicitBook) session.book = book;
  if (!explicitLines) session.lines = lines;

  return {
    book,
    lines,
    linesJsonl: canonicalLinesJsonl(lines, stampV5(book)),
    report: after,
    movedFigures: diffFigures(before, after),
  };
}

/**
 * save_workbook: D in (the session's loaded book, or an explicit {book,
 * lines}), one of four downloads out, as base64 alongside its filename: a
 * recalculating workbook, its package zip, or D (and the R and the book
 * checks just computed from it) as a diya-gl zip or a single JSON file.
 * With a path, the file is written there and not returned: a workbook, or
 * for a product of several workbooks its package zip. A path that exists is
 * refused, so a file open in Excel is never overwritten.
 */
async function buildDownload(session, params = {}) {
  if (params.path !== undefined) return writeDownload(session, params);
  return download(session, params);
}

async function download(session, params) {
  const book = params.book ?? session.book;
  const lines = params.lines ?? session.lines;
  if (!book || !lines) requireLoaded(session);
  const format = ["zip", "diya-gl-zip", "json"].includes(params.format) ? params.format : "xlsx";
  const held = params.book || params.lines ? {} : session.documents || {};
  if (params.asAt) {
    // The workbooks count the provisional lines as at the day; the book's own
    // files keep them provisional, so a book loaded from them still tells an
    // expected line from a posted one.
    const asAt = bookAsAt(book, lines, params.asAt);
    return downloadOf(format, asAt.book, asAt.lines, held, asAt.heldLines);
  }
  return downloadOf(format, book, lines, held, lines);
}

async function writeDownload(session, params) {
  if (typeof params.path !== "string" || params.path.trim() === "") throw new Error("save_workbook: path names the file to write");
  const target = resolvePath(params.path);
  const book = params.book ?? session.book;
  if (!book) requireLoaded(session);
  const multiFile = Boolean(productModule(productOf(book)).MULTI_FILE);
  const format = params.format === undefined || (params.format === "xlsx" && multiFile) ? (multiFile ? "zip" : "xlsx") : params.format;
  const saved = await download(session, { ...params, format });
  const bytes = Buffer.from(saved.base64, "base64");
  try {
    writeFileSync(target, bytes, { flag: "wx" });
  } catch (error) {
    if (error.code === "EEXIST") throw new Error(`save_workbook: ${target} exists; give a path for a new file, so no file is overwritten`);
    throw new Error(`save_workbook: cannot write ${target}: ${error.message}`);
  }
  return {
    filename: saved.filename,
    format: saved.format,
    path: target,
    bytes: bytes.length,
    ...(saved.leftOut && { leftOut: saved.leftOut }),
  };
}

async function downloadOf(format, book, lines, held, fileLines) {
  if (format === "zip") {
    const { zip, filename, leftOut } = await savePackageZip(book, lines);
    return { filename, format, base64: Buffer.from(zip).toString("base64"), ...(leftOut && { leftOut }) };
  }
  if (format === "diya-gl-zip") {
    const { results } = await bookChecksFor(book, lines);
    // Round-tripped through bookChecksJson's own sort and stringify, so the
    // bytes writeDiyaGlZip's own JSON.stringify produces for bookchecks.json
    // match export.js --file's output exactly.
    const bookchecks = JSON.parse(bookChecksJson(results));
    const documents = Object.fromEntries(
      documentFilesOf(fileLines)
        .filter((file) => held[file])
        .map((file) => [file, held[file]]),
    );
    const zip = await writeDiyaGlZip({ book, lines: fileLines, report: reportFor(book, lines), bookchecks, documents });
    return { filename: "book-diya-gl.zip", format, base64: Buffer.from(zip).toString("base64") };
  }
  if (format === "json") {
    const json = writeBookJson(book, fileLines);
    return { filename: "book-diya-gl.json", format, base64: Buffer.from(json, "utf8").toString("base64") };
  }
  const { workbook, filename, leftOut } = await saveWorkbook(book, lines);
  return { filename, format, base64: Buffer.from(workbook).toString("base64"), ...(leftOut && { leftOut }) };
}

// The book and lines a read tool answers over: an explicit pair, or the
// session's.
function bookAndLines(session, params) {
  const book = params.book ?? session.book;
  const lines = params.lines ?? session.lines;
  if (!book || !lines) requireLoaded(session);
  return { book, lines };
}

// An unknown account is refused in the words of these tools, whose chart tool
// lists the accounts.
const saidByTheTools = (error) =>
  error instanceof UnknownAccountError ? error.saidWith("The chart tool lists the accounts it has.") : error;

async function namingTheChartTool(answer) {
  try {
    return await answer();
  } catch (error) {
    throw saidByTheTools(error);
  }
}

function lines(session, params = {}) {
  const { book, lines: bookLines } = bookAndLines(session, params);
  return namingTheChartTool(() => queryLines(book, bookLines, params));
}

function history(session, params = {}) {
  const { book, lines: bookLines } = bookAndLines(session, params);
  if (params.kind === "adjustments") return { kind: "adjustments", adjustments: yearEndAdjustments(book, bookLines) };
  if (params.kind === "last") return { kind: "last", event: lastChange(book) ?? null };
  const { from, to, entryNumber, op } = params;
  return { kind: "events", events: historyOf(book, { from, to, entryNumber, op }) };
}

/**
 * attach_document: a document attached to a line of the session's book,
 * either a file the session already holds under documents/ (from the book's
 * zip or folder, or from import_documents) or a document's bytes as base64.
 * The file is held in the session under documents/ and goes into a diya-gl
 * zip that save_workbook writes; the line lists it, and the book's history
 * records the attachment.
 */
function attachDocumentTool(session, params = {}) {
  requireLoaded(session);
  const { entryNumber, file, name, content, mediaType, kind, author = MCP_AUTHOR, via = MCP_VIA, reason } = params;
  const attachedDate = new Date().toISOString().slice(0, 10);
  let bytes;
  let document;
  if (file !== undefined) {
    document = documentOfFile(file, session.documents, { kind, mediaType, attachedDate });
    bytes = session.documents[file];
  } else {
    if (typeof name !== "string" || typeof content !== "string" || content === "") {
      throw new Error("attach_document requires a file already under documents/, or the document's name and content as base64");
    }
    bytes = new Uint8Array(Buffer.from(content, "base64"));
    document = documentFromBytes(bytes, { name, mediaType, kind, attachedDate });
  }
  const { book, lines } = runEdit(
    "attachDocument",
    session.book,
    session.lines,
    { entryNumber, document },
    {
      by: author,
      via,
      tool: "attach_document",
      reason,
    },
  );
  session.book = book;
  session.lines = lines;
  session.documents = { ...session.documents, [document.file]: bytes };
  return { document, entry: documentsByEntry(lines, { entryNumber })[0], book, lines };
}

/**
 * import_documents: every file in a folder on this computer (invoices and
 * receipts saved there) held beside the session's book under documents/,
 * its invoice fields read from its text or file name, and each one that
 * matches a sale or purchase line attached to it, one history event each.
 */
async function importDocumentsTool(session, params = {}) {
  requireLoaded(session);
  const { folder, kind, days, author = MCP_AUTHOR, via = MCP_VIA, reason } = params;
  if (typeof folder !== "string" || folder === "") throw new Error("import_documents requires the folder to read");
  const plan = await planDocumentImport(session.lines, readDocumentFolder(folder.replace(/^~(?=\/|$)/, homedir())), { kind, days });
  const { book, lines } = applyDocumentImport(session.book, session.lines, plan, { by: author, via, tool: "import_documents", reason });
  session.book = book;
  session.lines = lines;
  session.documents = { ...session.documents, ...plan.files };
  return { attached: plan.attached, unmatched: plan.unmatched, alreadyAttached: plan.alreadyAttached };
}

async function pack(session, params = {}) {
  const { book, lines: bookLines } = bookAndLines(session, params);
  return buildPack(params.name, book, bookLines, await packContext(book, bookLines));
}

function documents(session, params = {}) {
  const { book, lines: bookLines } = bookAndLines(session, params);
  const held = params.book || params.lines ? {} : session.documents || {};
  const entries = documentsByEntry(bookLines, { entryNumber: params.entryNumber }).map((entry) => ({
    ...entry,
    documents: entry.documents.map((document) => ({ ...document, held: held[document.file] !== undefined })),
  }));
  return { product: productOf(book), entries };
}

function reconciliation(session, params = {}) {
  const { book, lines: bookLines } = bookAndLines(session, params);
  const kind = params.kind ?? "bank";
  if (kind === "vat") return { kind, periods: vatControlAccount(book, bookLines) };
  if (kind === "control") return { kind, ...controlAccounts(book, bookLines, { to: params.date }) };
  if (kind !== "bank") throw new Error(`reconciliation: kind is bank, vat or control, got "${kind}"`);
  const date = params.date ?? isoDay(book.documentInfo.periodCoveredEnd);
  const accounts = params.account ? [params.account] : reconcilableAccounts(book);
  return {
    kind,
    accounts: accounts.map((account) => bankReconciliation(book, bookLines, { account, date, statementBalance: params.statementBalance })),
  };
}

function chart(session, params = {}) {
  const { book, lines: bookLines } = bookAndLines(session, params);
  const product = productOf(book);
  return { product, accounts: chartOfAccounts(book, bookLines, reportFor(book, bookLines, true), product) };
}

function profile(session, params = {}) {
  const { book, lines: bookLines } = bookAndLines(session, params);
  return { ...bookProfile(book, bookLines, productOf(book)), retention: retention(book) };
}

async function checks(session, params = {}) {
  const { book, lines: bookLines } = bookAndLines(session, params);
  return checksWithEntries(await bookChecksFor(book, bookLines));
}

async function trialBalanceOf(session, params = {}) {
  const { book, lines: bookLines } = bookAndLines(session, params);
  const taxData = await loadTaxDataForBook(book);
  const reportOf = (its, itsLines, selection) => namingTheChartTool(() => trialBalanceReport(its, itsLines, taxData, selection));
  if (params.asAt) {
    const asAt = bookAsAt(book, bookLines, params.asAt);
    const from = String(
      book.documentInfo.periodCoveredStart instanceof Date
        ? book.documentInfo.periodCoveredStart.toISOString()
        : book.documentInfo.periodCoveredStart,
    ).slice(0, 10);
    const { periods, ...report } = await reportOf(asAt.book, asAt.lines, { ...params, period: "custom", from, to: asAt.asAt });
    const marks = provisionalByAccount(asAt);
    return {
      ...report,
      accounts: report.accounts.map((row) => (marks.has(row.account) ? { ...row, provisional: marks.get(row.account) } : row)),
      asAt: { date: asAt.asAt, provisional: asAt.provisional },
    };
  }
  const { periods, ...report } = await reportOf(book, bookLines, params);
  return report;
}

async function ledger(session, params = {}) {
  const { book, lines: bookLines } = bookAndLines(session, params);
  const taxData = params.report === "nominal" ? await loadTaxDataForBook(book) : null;
  return namingTheChartTool(() => ledgerReport(book, bookLines, taxData, params));
}

function cisReturns(session, params = {}) {
  const { book, lines: bookLines } = bookAndLines(session, params);
  return cisReport(book, bookLines);
}

function p11d(session, params = {}) {
  const { book } = bookAndLines(session, params);
  return p11dReport(book, { taxYear: params.taxYear });
}

// A source's credential: the hosted session's own, else the one on this
// computer (environment variables, or the file DIYA_GL_CREDENTIALS names,
// kept outside the book's folder). A credential is never a tool input.
function sourceCredential(session, source) {
  const hosted = session.sourceCredentials?.[source];
  if (hosted) return hosted;
  return localCredential(source, {
    env: process.env,
    readFile: (path) => readFileSync(path, "utf8"),
    bookDirectory: bookDirectoryOf(session),
    cwd: process.cwd(),
  })?.credential;
}

// The folder the session's book was read from: the path itself when it is a
// folder, else the folder holding the file.
function bookDirectoryOf(session) {
  if (!session.sourcePath) return null;
  try {
    return statSync(session.sourcePath).isDirectory() ? session.sourcePath : dirname(session.sourcePath);
  } catch {
    return null;
  }
}

async function connectSourceTool(session, { source } = {}) {
  return connectSource(source, sourceCredential(session, source), { fetch: session.fetch });
}

// The pulled records are kept beside the book when it was read from a
// folder; otherwise they come back as base64 for the caller to keep.
async function pullSourceTool(session, params = {}) {
  const { book, lines } = bookAndLines(session, params);
  const { source } = params;
  const pulled = await pullSource(book, lines, params, { credential: sourceCredential(session, source), fetch: session.fetch });
  // bookLines has each statement line in the place of the expected line that it is.
  const nextLines = pulled.bookLines ?? lines;
  refuseIfItWouldNotOpen({ book, lines }, { book: pulled.book, lines: nextLines }, "pull_source");
  if (!params.book) loadIntoSession(session, pulled.book, nextLines, session.sourcePath);

  const directory = session.sourcePath && statSync(session.sourcePath).isDirectory() ? session.sourcePath : null;
  const sourceFiles = pulled.sourceFiles.map(({ path, bytes }) => {
    if (!directory) return { path, base64: Buffer.from(bytes).toString("base64") };
    const target = join(directory, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, bytes);
    return { path, written: target };
  });
  const { book: _book, sourceFiles: _files, ...rest } = pulled;
  return { ...rest, sourceFiles, lineCount: nextLines.length };
}

function matchLinesTool(session, params = {}) {
  const { book, lines } = bookAndLines(session, params);
  const { lines: stored, ...result } = matchLines(book, lines, { entryNumbers: params.entryNumbers, store: params.store === true });
  if (stored && !params.lines) loadIntoSession(session, book, stored, session.sourcePath);
  return result;
}

// learn saves the rules the confirmed matches agree on before labelling, so
// the labels already read them.
function suggestLabelsTool(session, params = {}) {
  const { book, lines } = bookAndLines(session, params);
  let labelBook = book;
  let rules;
  if (params.learn === true) {
    const learned = learnRules(book, lines, { save: true });
    rules = learned.rules;
    labelBook = learned.book;
    if (!params.book) loadIntoSession(session, labelBook, lines, session.sourcePath);
  }
  return { ...suggestLabels(labelBook, lines, { entryNumbers: params.entryNumbers }), ...(rules && { rules }) };
}

function requireCompany(book, tool) {
  if (productOf(book) !== "ltd") throw new Error(`${tool} reads a Company book; the loaded book is ${productOf(book)}`);
}

async function directorsLoan(session, params = {}) {
  const { book, lines: bookLines } = bookAndLines(session, params);
  requireCompany(book, "directors_loan");
  return directorsLoanStatement(book, bookLines, await loadTaxDataForBook(book));
}

async function dividendReserves(session, params = {}) {
  const { book, lines: bookLines } = bookAndLines(session, params);
  requireCompany(book, "dividend_reserves");
  return { dividends: dividendsAgainstReserves(book, bookLines, await loadTaxDataForBook(book)) };
}

// The tax data and results let the expected provisional lines include the
// VAT and Corporation Tax due, as the lines the book holds were made.
async function monthEndStatusTool(session, params = {}) {
  const { book, lines } = bookAndLines(session, params);
  let taxData;
  try {
    taxData = await rateDataForBook(book);
  } catch {
    taxData = undefined;
  }
  const results = taxData ? calculatedResultsFor(book, lines, taxData) : undefined;
  return monthEndStatus(book, lines, { month: params.month, today: params.today, taxData, results });
}

const BYPASS_PROPERTIES = {
  book: { type: "object", description: "Optional: a diya-gl book, bypassing the session" },
  lines: { type: "array", description: "Optional: diya-gl lines, bypassing the session" },
};

const ONE_OR_MANY = (description) => ({
  anyOf: [{ type: "string" }, { type: "array", items: { type: "string" } }],
  description,
});

/**
 * The tools, keyed by their MCP name: schema plus handler. tools/list
 * reads name/description/inputSchema straight off this table; tools/call
 * looks the name up and calls handler(session, arguments).
 */
// The arguments of a tool with its book and lines, when it is given them, as
// diya-gl/5. Lines given alone are on the chart of the session's book.
function withCurrentBook(session, params) {
  const book = params.book ?? session.book;
  if (!book || (!params.book && !params.lines)) return params;
  const current = migrateToV5(book, params.lines ?? []);
  return { ...params, ...(params.book && { book: current.book }), ...(params.lines && { lines: current.lines }) };
}

const TOOL_DEFINITIONS = {
  extract_book: {
    name: "extract_book",
    description:
      "Extract a diya-gl book from a DIY Accounting workbook or package zip: D (book.toml + lines.jsonl, canonical and parsed), R (the computed report), the book checks and warnings over D, and the overtype sidecar (every template formula the upload carries as a typed value instead). Replaces the session's loaded book.",
    inputSchema: {
      type: "object",
      properties: {
        path: { type: "string", description: "Path to a workbook or package zip" },
        product: {
          type: "string",
          enum: ["bst", "taxi", "se", "ltd"],
          description:
            "Optional: the product the file is expected to be; checked against the file's own content and refused by name on a disagreement",
        },
      },
      required: ["path"],
    },
    handler: extractBook,
  },
  new_book: {
    name: "new_book",
    description:
      "Start an empty book for a new business: the product's starting chart of accounts (sales, purchases and bank accounts), the twelve months to the year end, and that tax year's rates, with no lines yet, its report and its book checks. Replaces the session's loaded book, so edit_lines can add the first sales and purchases straight away. Answers: How do I start bookkeeping for a new business? What accounts does a new sole trader or company book start with? Which tax rates apply to my first year?",
    inputSchema: {
      type: "object",
      properties: {
        product: {
          type: "string",
          enum: ["bst", "taxi", "se", "ltd"],
          description: "bst (Basic Sole Trader), taxi (Taxi Driver), se (Self Employed) or ltd (Limited Company)",
        },
        businessName: { type: "string", description: "The business or company name" },
        yearEnd: { type: "string", description: "The last day of the first accounting year, YYYY-MM-DD (e.g. 2027-04-05)" },
        vatRegistered: { type: "boolean", description: "Optional, se and ltd only: the business is VAT registered" },
        businessStructure: {
          type: "string",
          enum: ["soleTrader", "partnership", "llp"],
          description:
            "Optional, se only: soleTrader (the default), partnership or llp. A partnership or LLP book keeps its partners register, set with the setPartners edit.",
        },
      },
      required: ["product", "businessName", "yearEnd"],
    },
    handler: newBook,
  },
  new_book_from_register: {
    name: "new_book_from_register",
    description:
      "Start the book of a limited company's next accounting period from the data Companies House holds, which you supply as JSON: the company profile, its officers, and optionally the statement of capital with the shareholdings and the result of reading its last filed iXBRL accounts. With the filed accounts the book is the roll forward of them and its opening balance sheet equals the filed closing one; without them it is empty. The company, its directors and secretaries and its members are written in. Returns the book, its lines, the differences the builder found between the register and the book, its report and its book checks. Calls no Companies House interface. Replaces the session's loaded book. Answers: How do I start next year's books for my company from Companies House? What does the register not tell the book?",
    inputSchema: {
      type: "object",
      properties: {
        profile: {
          type: "object",
          description:
            "companyNumber, companyName, dateOfCreation, registeredOffice (addressLine1 to addressLine3, cityOrTown, postalCode), accountsNextPeriodStart, accountsNextPeriodEnd, accountsLastPeriodEnd",
        },
        officers: { type: "array", description: "Each officer: name, officerRole, appointedOn, resignedOn" },
        capital: {
          type: "object",
          description:
            "The statement of capital: shareCurrency, totalAggregateNominalValue, shares[] of shareClass, numShares, aggregateNominalValue (strings)",
        },
        shareholdings: {
          type: "array",
          description: "Each holding: shareClass, numberHeld, shareholders[] of forename and surname, or amalgamatedName",
        },
        capitalDate: { type: "string", description: "The date the shareholdings are stated as at, YYYY-MM-DD" },
        lastAccounts: { type: "object", description: "The result of reading the last filed iXBRL accounts for this company" },
        periodEnd: { type: "string", description: "Optional: the year end chosen, YYYY-MM-DD, on or after the register's next period end" },
      },
      required: ["profile"],
    },
    handler: newBookFromRegister,
  },
  roll_forward: {
    name: "roll_forward",
    description:
      "Start the next year of the loaded book: the year end moves on a year with that year's tax rates, the closing balances become the opening ones (bank accounts, debtors and creditors with their named ledgers, VAT, PAYE and CIS owed, stock, each fixed asset's cost, depreciation and tax written-down value, loans and the retained profit), dividends declared clear, and the lines hold only the opening entries. Returns the new book and lines, its report, its book checks, and rollChecks: each opening figure the new year prints against the closing figure the old year printed for it. Replaces the session's loaded book with the new year's. Answers: How do I start next year's book? What do I bring forward from last year? Does my opening balance sheet agree with last year's closing one?",
    inputSchema: { type: "object", properties: { ...BYPASS_PROPERTIES } },
    handler: rollForwardBook,
  },
  report: {
    name: "report",
    description:
      "Compute R (figures, report sections and compliance check verdicts) and the book checks and warnings from the session's currently loaded book. Each report-section figure carries the label the spreadsheet prints for it. Answers: What was my profit? What is my turnover, my tax bill, my VAT due? Which lines make up this figure (entryNumbers)?",
    inputSchema: {
      type: "object",
      properties: {
        book: { type: "object", description: "Optional: a diya-gl book, bypassing the session" },
        lines: { type: "array", description: "Optional: diya-gl lines, bypassing the session" },
        entryNumbers: {
          anyOf: [{ type: "boolean" }, { type: "array", items: { type: "string" } }],
          description:
            "Optional: true gives every figure the calculator attributes its entryNumbers, the sorted entryNumbers of the ledger lines behind it; an array of R keys (e.g. section/profit-loss-account/sales-turnover) gives them to those figures only.",
        },
        asAt: {
          type: "string",
          description:
            "Optional: a day, YYYY-MM-DD. The book as it stands that day: only the lines dated on or before it, with the provisional lines among them (bank lines expected after the last statement) counted and marked.",
        },
      },
    },
    handler: report,
  },
  edit_lines: {
    name: "edit_lines",
    description:
      "Apply a batch of named edits from app/lib/diya-gl-edits.js (" +
      EDIT_NAMES.join(", ") +
      ") in order to the session's currently loaded book and lines, and return the edited book and lines, one recomputed R for the end state, and the figures that moved between before the first edit and after the last. A refusal names the edit's index and name and leaves the session as it was before the batch. Each edit adds one event to the book's history (who, when, the route, the edit, its reason, and the lines and book fields before and after). removeLine needs a reason and reverses a posted line, which stays in the book; a proposed line, or one with no opposite form, is taken out. closePeriod locks a period's lines until reopenPeriod; recordPayment records a tax payment made (kind vat, corporationTax, selfAssessment, paymentOnAccount1 or paymentOnAccount2, periodEnd, paidDate, amount); approveEntry marks a line or journal entry approved; setEntryWorkings keeps the calculation behind a journal entry. addReceiptLine adds a purchase read from a receipt photo, with the cost kind (Stock and materials, Tools and equipment, Travel and fuel, Phone and internet, Premises, Professional fees, Something else) and a confidence from 0 to 1 for each field read; the line stays proposed, out of every total, until confirmReceiptLine posts it with the person's corrections. confirmPayrollLines posts the proposed payroll lines a payroll journal import added, by the journal's reference or by entryNumbers. undoLastChange (no params) puts back the last change from the history and records the undo. A year-end accrual is an addJournalEntry with reverseOn, the first day of the next year: holiday pay earned and not yet taken debits wages or directors' wages and credits accruals and deferred income.",
    inputSchema: {
      type: "object",
      properties: {
        edits: {
          type: "array",
          minItems: 1,
          description: "The edits to apply, in order",
          items: {
            type: "object",
            properties: {
              edit: { type: "string", enum: EDIT_NAMES, description: "The named edit to apply" },
              params: { type: "object", description: "Parameters for the named edit; see app/lib/diya-gl-edits.js" },
              reason: {
                type: "string",
                description:
                  "Optional: why, kept in the book's history. reverseEntry, removeLine, closePeriod and reopenPeriod need one, here or as params.reason",
              },
            },
            required: ["edit", "params"],
          },
        },
        book: { type: "object", description: "Optional: a diya-gl book, bypassing the session" },
        lines: { type: "array", description: "Optional: diya-gl lines, bypassing the session" },
        author: {
          type: "string",
          description: `Optional: who makes the edits, stamped as enteredBy on each line added or changed, with today's date as enteredDate, and named as by in each history event. Default "${MCP_AUTHOR}".`,
        },
        via: { type: "string", description: `Optional: the route the edits came by, named in each history event. Default "${MCP_VIA}".` },
        tool: { type: "string", description: 'Optional: the tool name named in each history event. Default "edit_lines".' },
      },
      required: ["edits"],
    },
    handler: editLines,
  },
  save_workbook: {
    name: "save_workbook",
    description:
      "Write the session's currently loaded book into a DIY Accounting workbook or package zip, a diya-gl zip (book.toml, lines.jsonl, report.json, bookchecks.json), or a single diya-gl JSON file, returned as base64 alongside its filename. Format xlsx is refused by name for a product whose package is more than one workbook. With path, the file is written to that path on this computer and the answer gives the path and size in place of the base64: a workbook, or the package zip for a product of several workbooks. A path that exists is refused, so a workbook open in Excel is never overwritten: write a new file beside it. leftOut, when the workbook does not hold every line of the book, gives each such line with its account, amount and reason: tell the person.",
    inputSchema: {
      type: "object",
      properties: {
        format: { type: "string", enum: ["xlsx", "zip", "diya-gl-zip", "json"], default: "xlsx" },
        asAt: {
          type: "string",
          description:
            "Optional: a day, YYYY-MM-DD. The book as it stands that day: only the lines dated on or before it. The workbook and the package count the provisional lines among them (bank lines expected after the last statement); the diya-gl files keep them provisional.",
        },
        path: {
          type: "string",
          description:
            "Optional: the full path of a new file on this computer to write to, such as /Users/you/Documents/accounts-edited.xlsx. It must not exist.",
        },
        book: { type: "object", description: "Optional: a diya-gl book, bypassing the session" },
        lines: { type: "array", description: "Optional: diya-gl lines, bypassing the session" },
      },
    },
    handler: buildDownload,
  },
  lines: {
    name: "lines",
    description:
      "Read every ledger line of the loaded book (every sale, purchase, bank movement, payslip and journal entry, with its entryNumber, journal, accountMainID, postingDate, amount, detailComment naming the customer, supplier or payee, lineItemComment, documentReference and VAT fields), filtered and optionally grouped with a count and a total in pence. Answers: Who is my best customer? Which suppliers cost most? What did I spend on fuel in June? How much did I invoice each month? What are my five largest purchases? Which lines carry invoice INV-0012? Filters combine: journal, accountMainID, from/to posting dates, text in detailComment or lineItemComment, documentReference. groupBy detailComment (customer or supplier) or accountMainID gives groups largest total first; groupBy month gives them in date order. top keeps the first N groups, or without groupBy the N largest lines. Totals are signed: credit notes reduce their sale or purchase (a bad debt written off reduces that customer's sales), and credits on the bank or journal (money out) are negative.",
    inputSchema: {
      type: "object",
      properties: {
        journal: ONE_OR_MANY("Optional: sourceJournalID to keep, e.g. sales, purchases, bank, payroll, journal"),
        accountMainID: ONE_OR_MANY("Optional: account ids to keep, e.g. sales-product-a (see the chart tool)"),
        from: { type: "string", description: "Optional: earliest postingDate kept, YYYY-MM-DD inclusive" },
        to: { type: "string", description: "Optional: latest postingDate kept, YYYY-MM-DD inclusive" },
        text: { type: "string", description: "Optional: case-insensitive text found in detailComment or lineItemComment" },
        documentReference: { type: "string", description: "Optional: case-insensitive text found in documentReference" },
        groupBy: {
          type: "string",
          enum: LINE_GROUPINGS,
          description: "Optional: detailComment (customer or supplier), accountMainID or month (YYYY-MM)",
        },
        top: { type: "integer", minimum: 1, description: "Optional: keep at most this many groups, or the largest lines" },
        ...BYPASS_PROPERTIES,
      },
    },
    handler: lines,
  },
  history: {
    name: "history",
    description:
      "The loaded book's audit history and year-end adjustments. kind events (the default) gives each change made to the book, oldest first: seq, when (at, UTC), who (by), the route (via), the edit (op), the tool, the reason, the lines added, changed or removed with their fields before and after, and the book fields changed as JSON Pointers; filter by from and to (YYYY-MM-DD, inclusive), entryNumber or op. kind adjustments gives each adjusting journal entry, or one that reverses on a later day, with its date, reason, accounts, amount, workings, reverse date and approval. kind last gives the change undoLastChange would put back, or null. Answers: Who changed this line and why? What was changed last week? Which lines were removed? What are the year-end adjustments and are they approved? What would Undo put back?",
    inputSchema: {
      type: "object",
      properties: {
        kind: {
          type: "string",
          enum: ["events", "adjustments", "last"],
          description: "Optional: events (the default), adjustments or last",
        },
        from: { type: "string", description: "Optional: events made on or after this day, YYYY-MM-DD" },
        to: { type: "string", description: "Optional: events made on or before this day, YYYY-MM-DD" },
        entryNumber: { type: "string", description: "Optional: events that touched this line" },
        op: { type: "string", description: "Optional: events of this edit, such as removeLine" },
        ...BYPASS_PROPERTIES,
      },
    },
    handler: history,
  },
  attach_document: {
    name: "attach_document",
    description:
      "Attach a source document (an invoice, a receipt photo, a bank statement, a contract) to a line of the loaded book. Either name a file the session already holds under documents/ (from the book's zip, or one import_documents left unmatched) with file, or give the document's name and its bytes as base64; it is kept beside the book under documents/, named by the first twelve characters of its SHA-256 and its own name, and the line lists it in diya-gl:documents with its hash, size, media type, name, kind and the day attached. save_workbook format diya-gl-zip writes the file into the zip with the book. The book's history records the attachment. Attaching moves no figure, so a filed or closed period does not refuse it.",
    inputSchema: {
      type: "object",
      properties: {
        entryNumber: { type: "string", description: "The line the document belongs to" },
        file: {
          type: "string",
          description:
            "Optional: a file already held under documents/, such as documents/3f1c9a7e02b4-invoice.pdf, in place of name and content",
        },
        name: { type: "string", description: "Optional: the document's file name, such as shell-receipt.jpg" },
        content: { type: "string", description: "Optional: the document's bytes, base64" },
        mediaType: { type: "string", description: "Optional: the media type; default from the name's extension" },
        kind: { type: "string", enum: DOCUMENT_KINDS, description: "Optional: what the document is" },
        author: { type: "string", description: `Optional: who attaches it, named in the history. Default "${MCP_AUTHOR}".` },
        via: { type: "string", description: `Optional: the route, named in the history. Default "${MCP_VIA}".` },
        reason: { type: "string", description: "Optional: why, kept in the history" },
      },
      required: ["entryNumber"],
    },
    handler: attachDocumentTool,
  },
  import_documents: {
    name: "import_documents",
    description:
      "Import a folder of documents on this computer (invoices, receipts, emailed bills saved as files) into the loaded book. Each file is held beside the book under documents/, named by its SHA-256, and its invoice fields are read: supplier, invoice day, total, VAT and invoice number, from a text, email or HTML file's text, else from the file name (such as 2025-04-01 GitHub 45.00.pdf). Each document is matched to a sale or purchase line: by invoice number to the line's documentReference, else by total and supplier within a week of the invoice's day, else by total and day; a match is attached and recorded in the history. A document a line already lists is left as it is; one that matches no line, or several, is named with the fields read and the candidate entries, to attach with attach_document's file. save_workbook format diya-gl-zip writes every file into the zip with the book. Answers: Attach the invoices in my Downloads folder. Which receipts have no entry?",
    inputSchema: {
      type: "object",
      properties: {
        folder: { type: "string", description: "The folder to read, such as ~/Documents/invoices" },
        kind: { type: "string", enum: DOCUMENT_KINDS, description: "Optional: what the documents are. Default invoice." },
        days: { type: "number", description: "Optional: how many days from the invoice's day a line may be. Default 7." },
        author: { type: "string", description: `Optional: who imports them, named in the history. Default "${MCP_AUTHOR}".` },
        via: { type: "string", description: `Optional: the route, named in the history. Default "${MCP_VIA}".` },
        reason: { type: "string", description: "Optional: why, kept in the history" },
      },
      required: ["folder"],
    },
    handler: importDocumentsTool,
  },
  documents: {
    name: "documents",
    description:
      "The source documents of the loaded book, listed by entry: each line that lists a document, with its entryNumber, journal, date, amount, documentReference and detailComment, and each document's file under documents/, SHA-256, size, media type, name, kind, the day attached, and held (whether this session holds the file's bytes). Answers: Which entries have their receipt? Where is the invoice for this sale? Which documents are attached to this line?",
    inputSchema: {
      type: "object",
      properties: {
        entryNumber: { type: "string", description: "Optional: one entry's documents" },
        ...BYPASS_PROPERTIES,
      },
    },
    handler: documents,
  },
  reconciliation: {
    name: "reconciliation",
    description:
      "The loaded book's reconciliations. kind bank (the default): each bank account at a day (default the book's last day), with the book's balance, the open items (lines dated by then that the statement has not cleared, marked with the edit markCleared), the balance the statement should show, the statement's balance (given, or recorded with setStatementBalance) and the difference; a Basic Sole Trader or Taxi Driver book reconciles one account, bank, made of its sales and purchases not paid in cash. kind vat: a Company's VAT control account for each VAT return filed: output and input VAT, their net against box 5, bank payments and the balance owed. kind control: a Company's control accounts at a day, with the clearing accounts and suspense that should stand at zero. edit_lines signOffBankReconciliation records a month's reconciliation and closes the month. Answers: Does my bank balance agree with the statement? Which payments have not cleared? Does the VAT account agree with the returns? Is anything left in suspense?",
    inputSchema: {
      type: "object",
      properties: {
        kind: { type: "string", enum: ["bank", "vat", "control"], description: "Optional: bank (the default), vat or control" },
        account: { type: "string", description: "Optional, kind bank: one bank account; default every one" },
        date: { type: "string", description: "Optional, kind bank or control: the day, YYYY-MM-DD; default the book's last day" },
        statementBalance: { type: "number", description: "Optional, kind bank with one account: the statement's balance at the day" },
        ...BYPASS_PROPERTIES,
      },
    },
    handler: reconciliation,
  },
  pack: {
    name: "pack",
    description:
      "A pack the business hands to someone, built from the loaded book's report, ledger, history and documents. compliance: each VAT return box traced to the entries and accounts whose VAT or value makes it up and to their documents, set against the return as filed, and each CT600 box with the working sheet that builds the profit chargeable and the turnover traced to its accounts (Schedule 36 FA 2008 lets HMRC ask for the records behind a return). accountant: the year-end handover by structure, each item found in the book or named as not in it. lender: the accounts, the management profit and loss, who owes the business, cash flow and the tax overviews. insurer: turnover, wage roll and asset values. dueDiligence: for a buyer or investor, the accounts, filings, history, checks, documents, directors' loan and dividends. Answers: What would HMRC want behind my VAT return? What does my accountant need at the year end? What does the bank want for a loan?",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string", enum: PACKS, description: "The pack" },
        ...BYPASS_PROPERTIES,
      },
      required: ["name"],
    },
    handler: pack,
  },
  chart: {
    name: "chart",
    description:
      "The loaded book's chart of accounts: each account's id, name, group (sales, purchases, bank, capital, assets, liabilities), its class (asset, liability, equity, income or expense) and normal side (D or C), for a Company book the FRS 102 concept and the FRS 105 line it feeds, its declared fields (the workbook column it lands in), how many lines post to it and their total in pence, and feeds, the report rows (key and printed label) its lines reach. Answers: Which account is fuel? Where does rent show in my accounts? What accounts can I post to? Which accounts have no activity this year? Is this account an asset or an expense? Which line of the filed accounts does this account reach?",
    inputSchema: { type: "object", properties: { ...BYPASS_PROPERTIES } },
    handler: chart,
  },
  book: {
    name: "book",
    description:
      "The loaded book's profile from book.toml: product (bst, taxi, se, ltd), accounting period, the business (name, trade, address, UTR, VAT registration, cash or accruals basis), tax settings (income tax, NI, VAT, corporation tax, capital allowances, mileage rates), bank accounts, the journals present with their line counts and date range, every register the book carries (directors, employees, debtors, creditors, fixed assets, HP agreements, dividends, members, charges, opening balances, stock), and retention: the day the law asks the book to be kept until, with each record kind's day and its source, and the assets bought in the year whose capital allowances are still claimed, which keep the book with no day yet. Answers: What period do these accounts cover? Am I VAT registered? Who are the directors and employees? What fixed assets do I own? Who owes me money at the year end? How long must I keep these records? Can I delete this book?",
    inputSchema: { type: "object", properties: { ...BYPASS_PROPERTIES } },
    handler: profile,
  },
  checks: {
    name: "checks",
    description:
      "Every book check and warning over the loaded book, each with its verdict (pass, warn or fail), what it means, and the entryNumbers of the lines that fail it, plus the pass/warn/fail summary. Answers: Is anything wrong with my books? Which entries are dated outside the year? Which sales have no invoice number? Are there duplicate entries? Am I near the VAT threshold?",
    inputSchema: { type: "object", properties: { ...BYPASS_PROPERTIES } },
    handler: checks,
  },
  trial_balance: {
    name: "trial_balance",
    description:
      "The trial balance of the loaded Company book: every account's balance in the debit or the credit column and the two column totals, which are equal, over the year, one month, one VAT quarter or a date range. The balances sum each line's postings and the year-end postings of the registers (fixed assets, stock, hire purchase, dividends, the corporation tax charge), so a month shows its own movement and the year-end postings fall in the year and in the month that holds the year end. `apart` lists the lines that post to nothing, with the reason (an in-year journal entry on an account a register owns, a VAT-straddling line, a provisional line). When the book holds provisional lines (bank lines expected after the last statement), `provisional` gives their count, money in, money out and net, in all and by bank account. Name an account to also get accountLines: each line and register posting behind that account's balance, in date order. Answers: Does my trial balance balance? What is the balance on trade debtors at the year end? What moved in the bank account in June? What makes up the VAT quarter's creditors? Company books only.",
    inputSchema: {
      type: "object",
      properties: {
        period: {
          type: "string",
          enum: ["year", "month", "vatQuarter", "custom"],
          description: "Optional: year (the default), month, vatQuarter, or custom with from and to",
        },
        month: {
          type: "string",
          description: "Optional: YYYY-MM of the month, or of the VAT quarter's last month; needed for month and vatQuarter",
        },
        from: { type: "string", description: "Optional: first day, YYYY-MM-DD inclusive, for a custom range" },
        to: { type: "string", description: "Optional: last day, YYYY-MM-DD inclusive, for a custom range" },
        account: {
          type: "string",
          description: "Optional: an account id (for example trade-debtors); adds accountLines with that account's postings",
        },
        asAt: {
          type: "string",
          description:
            "Optional: a day, YYYY-MM-DD. The book as it stands that day: only the lines dated on or before it, with the provisional lines among them (bank lines expected after the last statement) counted, from the book's first day to that day; each account row the provisional lines reach carries what they put on it as provisional {debit, credit}.",
        },
        ...BYPASS_PROPERTIES,
      },
    },
    handler: trialBalanceOf,
  },
  ledger: {
    name: "ledger",
    description:
      "The ledger reports of the loaded book, one per `report`. nominal: one account's ledger with a running balance from its opening balance, in date order; its closing balance is the account's trial balance figure (Company books only). dayBook: the sales, purchases, bank (cash book, with receipts, payments and a running balance for each bank account) or journal lines in date order, with totals. statement: one customer's or supplier's invoices, credit notes, CIS withheld and bank receipts or payments under the same name, with a running balance. statements: every customer's or supplier's statement, largest balance first, and the bank lines that match no invoiced name. top: the customers or suppliers with the most invoiced, with a share of the whole. spend: purchases by account, largest net first. aged: aged debtors (customer) or aged creditors (supplier) at a day, in buckets of days past the due date (not yet due, 1 to 30, 31 to 60, 61 to 90, over 90), by counterparty and by invoice; receipts and credit notes settle the oldest due item of the same name, a confirmed match settles the entry it names, and the total is the trade debtors or trade creditors balance. project: what each project in the register cost, for a grant or an R&D claim: purchases (gross, VAT, net, by account), staff time (each employee's pay runs, gross pay plus employer's National Insurance), income from tagged sales, the cost, lines dated outside the project's days, and what no project carries. cashFlow: receipts, payments and the closing balance of the bank accounts by month, with the cash runway in months at the pace of the last months. keyFigures (Company books): turnover, cost of sales, gross profit and margin, overheads, and debtor and creditor days worked from the aged balances. budget (Company books): the book's budget or forecast rows against what the lines posted, by account and by month, with the variance and whether it is favourable. Each answer lists in `apart` the lines it leaves out (a proposed or cancelled line, a VAT-straddling line). Answers: What is the running balance on the debtors account? What did I sell and buy in June? What does Acme owe me? Who are my best customers? Where does my money go? Which suppliers do I owe? Who is over 90 days late? What did the grant project cost? How long will the cash last? What is my gross margin? Am I on budget?",
    inputSchema: {
      type: "object",
      properties: {
        report: {
          type: "string",
          enum: ["nominal", "dayBook", "statement", "statements", "top", "spend", "aged", "project", "cashFlow", "keyFigures", "budget"],
          description: "Which report to run",
        },
        account: { type: "string", description: "nominal: an account id (for example trade-debtors)" },
        journal: { type: "string", enum: ["sales", "purchases", "bank", "journal"], description: "dayBook: which journal" },
        bankAccountID: {
          type: "string",
          description: "Optional, dayBook of the bank journal: one bank account id (for example current-account)",
        },
        side: {
          type: "string",
          enum: ["customer", "supplier"],
          description: "statement, statements, top and aged: customers or suppliers",
        },
        projectID: { type: "string", description: "Optional, project: one project from the book's register; every project by default" },
        months: {
          type: "integer",
          minimum: 1,
          description: "Optional, cashFlow: the last months the runway's average is taken over, 3 by default",
        },
        kind: { type: "string", enum: ["budget", "forecast"], description: "Optional, budget: the rows to read, budget by default" },
        asOf: {
          type: "string",
          description: "Optional, aged: the day to age the balances at, YYYY-MM-DD; the book's period end by default",
        },
        counterparty: { type: "string", description: "statement: the customer's or supplier's name as the lines carry it" },
        top: { type: "integer", minimum: 1, description: "Optional, top and spend: at most this many rows" },
        from: { type: "string", description: "Optional: first day, YYYY-MM-DD inclusive" },
        to: { type: "string", description: "Optional: last day, YYYY-MM-DD inclusive" },
        ...BYPASS_PROPERTIES,
      },
      required: ["report"],
    },
    handler: ledger,
  },
  cis_returns: {
    name: "cis_returns",
    description:
      "The Construction Industry Scheme deductions the loaded book made from its subcontractors (purchase lines carrying diya-gl:cisDeduction or diya-gl:cisRate), tax month by tax month (the 6th to the 5th) of the payment, the bank line that settles the purchase by a confirmed match: for each subcontractor paid in the month, the payment excluding VAT, the cost of materials (diya-gl:cisMaterials), the amount liable to deduction and the tax deducted (the line's diya-gl:cisDeduction, or when it states none the rate on the payment less VAT and materials), the month's totals, the day its monthly return is due (the 19th) and the day the deductions are paid with PAYE (the 22nd); a payment and deduction statement for each subcontractor and month; what the book does not hold that the return needs; the purchases no confirmed match has paid yet, with what is still open and the deduction still to make, which go on no return until paid; and warnings for a stated deduction that is not the rate on the labour part (one taken on materials or VAT). Answers: What goes on my CIS return this month? How much CIS did I deduct from each subcontractor? Which statements do I send?",
    inputSchema: { type: "object", properties: { ...BYPASS_PROPERTIES } },
    handler: cisReturns,
  },
  connect_source: {
    name: "connect_source",
    description:
      "Check that the credential for a source reaches it, and name the account it reaches. Sources: stripe (a restricted API key with read access to balance and balance transactions), paypal (a REST app's client id and secret, live or sandbox) and mailbox (a Gmail access token with read-only scope). On this computer the credential comes from the environment (STRIPE_API_KEY; PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET, PAYPAL_ENVIRONMENT; GMAIL_ACCESS_TOKEN) or from the JSON file DIYA_GL_CREDENTIALS names, which must lie outside the book's folder. A credential is never passed to a tool.",
    inputSchema: {
      type: "object",
      properties: { source: { type: "string", enum: SOURCE_NAMES } },
      required: ["source"],
    },
    handler: connectSourceTool,
  },
  pull_source: {
    name: "pull_source",
    description:
      "Read a source's records for a period into the loaded book. Stripe and PayPal are read as the statement of a bank account the book declares (bankAccountID): the records already in the book are left out, a record close to a line of the book comes back as a question and no line is added until it is answered in possiblyInBook, the closing balance the service states is checked against the opening balance and the rows, and the lines are added only when it agrees. Fees come in as their own lines. The mailbox's bills and their attachments are kept as source files and logged; they add no line. Every pull is logged in the book's import log, and the records are kept under sources/<source>/<importID>/ beside a book read from a folder, or returned as base64.",
    inputSchema: {
      type: "object",
      properties: {
        source: { type: "string", enum: SOURCE_NAMES },
        from: { type: "string", description: "First day read, YYYY-MM-DD" },
        to: { type: "string", description: "Last day read, YYYY-MM-DD" },
        bankAccountID: { type: "string", description: "Stripe and PayPal: the book's bank account the balance is kept in" },
        openingBalance: {
          type: "number",
          description: "Optional: the balance in pounds before the first record, when the book does not hold it",
        },
        closingBalance: {
          type: "number",
          description: "Optional: the balance in pounds after the last record, when the service does not state it",
        },
        possiblyInBook: {
          type: "object",
          additionalProperties: { type: "string", enum: ["new", "held"] },
          description:
            "Optional: the person's answers to the questions named possiblyInBook that an earlier call returned, by each question's row: new for a payment the book does not hold, held for one it does. Ask the person; never guess.",
        },
        query: {
          type: "string",
          description:
            "Optional, mailbox: a Gmail search for the bills, by default messages with an attachment that mention an invoice, bill or receipt",
        },
        ...BYPASS_PROPERTIES,
      },
      required: ["source", "from", "to"],
    },
    handler: pullSourceTool,
  },
  match_lines: {
    name: "match_lines",
    description:
      "Match the loaded book's lines: each unmatched bank line with the sale or purchase it pays, each payout or transfer leaving one of the book's bank accounts (a Stripe or PayPal payout included) with the same money arriving in another, and the lines that look entered twice. Each match carries a confidence from 0 to 1 and its reasons. With store, the payments and transfers at a confidence of 0.7 or more are written into the book: a payment as a suggested match for the person to confirm, a transfer as the bank code of the account on the other side. Duplicates are only reported. Answers: Which invoices has this money paid? Which payout is this deposit? Did I import this statement twice?",
    inputSchema: {
      type: "object",
      properties: {
        entryNumbers: { type: "array", items: { type: "string" }, description: "Optional: keep the matches that involve these lines" },
        store: { type: "boolean", description: "Optional: write the payments and transfers into the book" },
        ...BYPASS_PROPERTIES,
      },
    },
    handler: matchLinesTool,
  },
  suggest_labels: {
    name: "suggest_labels",
    description:
      "A suggested label for each imported bank line nobody has labelled yet: its bank code, the customer or supplier name, and where it can tell, the account and the cost kind, with a confidence from 0 to 1 and the reasons. A saved rule the line meets gives the label first; otherwise the bank lines the book already holds that read like it vote. With learn, the rules the book's confirmed matches agree on (two or more payments to one supplier, sharing a word, settling bills on one account) are saved into the book's match rules first, so this run and every later one, on this computer or on the server, read them. Answers: What is this payment for? Who is this from? Which rules has my book learned?",
    inputSchema: {
      type: "object",
      properties: {
        entryNumbers: { type: "array", items: { type: "string" }, description: "Optional: the bank lines to label, labelled or not" },
        learn: { type: "boolean", description: "Optional: save the rules the confirmed matches agree on first" },
        ...BYPASS_PROPERTIES,
      },
    },
    handler: suggestLabelsTool,
  },
  month_end_status: {
    name: "month_end_status",
    description:
      "Whether the loaded book is ready to close a month, bank account by bank account, with the items in the way: statement-missing (no statement imported or balance recorded reaches the month's last day), reconciliation-difference (at the latest statement balance on or before the month's end, the book with its open items differs from it), provisional-stale (provisional lines dated on or before the statement's last day, which its lines should have replaced) and provisional-refresh (the provisional lines after the statement differ from what the book's history now expects). Each account also says whether that month's reconciliation is signed off. ready is true when nothing is in the way. Answers: Can I close March? Which statement am I missing? Why does the bank not agree? Are my expected payments out of date?",
    inputSchema: {
      type: "object",
      properties: {
        month: { type: "string", description: "Optional: the month, YYYY-MM; by default the month before today" },
        today: { type: "string", description: "Optional: the day the check runs, YYYY-MM-DD; by default today" },
        ...BYPASS_PROPERTIES,
      },
    },
    handler: monthEndStatusTool,
  },
  p11d: {
    name: "p11d",
    description:
      "The P11D figures for the benefits in kind the loaded book's employees register holds (employees[].benefitsInKind) for one tax year: each employee's benefits by P11D section with the cash equivalent of each, and the P11D(b) total liable to Class 1A, the Class 1A rate and the Class 1A due, with the day the forms are due (6 July) and the day the Class 1A is paid (22 July). From 2027-28 benefits are reported through payroll and no P11D is filed. Answers: What goes on each employee's P11D? How much Class 1A do I owe?",
    inputSchema: {
      type: "object",
      properties: {
        taxYear: { type: "string", description: "Optional: the tax year, such as 2026-27; by default the one the book's period ends in" },
        ...BYPASS_PROPERTIES,
      },
    },
    handler: p11d,
  },
  directors_loan: {
    name: "directors_loan",
    description:
      "The directors' loan account statement of the loaded Company book: the balance brought forward, every posting in date order with the balance after it (positive when the company owes the directors, negative when the account is overdrawn) and the part of it lent to or repaid by the directors, the balance carried forward, and the tax it exposes. s455: the loans made in the year still owed at the year end, the CTA 2010 s455 charge on them at the rate for the day each was made (32.5%, 33.75% from 6 April 2022, 35.75% from 6 April 2026), the day by which repaying them stops the charge, the part the book's later lines show repaid by then and the relief it gives (s458), the tax still due and the day it is due; a repayment matched against new loans within 30 days relieves nothing. bedAndBreakfast: repayments of £5,000 or more followed within 30 days by new loans of £5,000 or more (s464ZA(1)). repaidWhile15000Owed: repayments of £5,000 or more made while £15,000 or more was owed and followed more than 30 days later by new loans of £5,000 or more, matched against them if they were arranged when it was repaid (s464ZA(3)). beneficialLoan: for each director (named on a line by detailComment as in the directors register) and each tax year the book touches, the largest balance that director owed, whether it passed £10,000 (ITEPA 2003 s180), and the benefit at the official rate with its Class 1A National Insurance. Answers: How much does the director owe the company? Will the company pay s455 tax? By when must the director repay? Is the director's loan a taxable benefit? Company books only.",
    inputSchema: { type: "object", properties: { ...BYPASS_PROPERTIES } },
    handler: directorsLoan,
  },
  dividend_reserves: {
    name: "dividend_reserves",
    description:
      "Each dividend in the loaded Company book's register set against the distributable reserves on the day it was declared (CA 2006 s830, worked as interim accounts would show them): the retained profit brought forward, the profit of the year to that day, the corporation tax on it, the dividends already declared, what is available, and whether the dividend is within it. Answers: Can the company afford this dividend? Was the dividend lawful when it was declared? What reserves did the dividend come from? Company books only.",
    inputSchema: { type: "object", properties: { ...BYPASS_PROPERTIES } },
    handler: dividendReserves,
  },
};

/** Every tool, by name. Each takes a book of any format it can read. */
export const TOOLS = Object.fromEntries(
  Object.entries(TOOL_DEFINITIONS).map(([name, tool]) => [
    name,
    { ...tool, handler: (session, params = {}) => tool.handler(session, withCurrentBook(session, params)) },
  ]),
);
