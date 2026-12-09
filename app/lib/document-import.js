// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// document-import.js — Documents into the book: the invoice fields of a
// document (supplier, day, total, VAT, invoice number) read from its text or
// its file name, each document matched to the sale or purchase line it
// stands for, and a set of documents kept beside the book under documents/
// and attached to their lines through attachDocument. A file already kept
// under documents/ is attached by its name and the line's entry number.

import { createHash } from "crypto";
import { attachDocument, DOCUMENTS_DIR, DOCUMENTS_FIELD } from "./diya-gl-documents.js";
import { documentFromBytes } from "./diya-gl-documents-files.js";
import { recordedEdit } from "./diya-gl-history.js";
import { textWithoutTags } from "./statement-import.js";

export const INVOICE_FIELDS = ["supplier", "invoiceDate", "invoiceNumber", "amount", "taxAmount"];
export const MATCH_DAYS = 7;
const INVOICE_JOURNALS = new Set(["purchases", "sales"]);
const TEXT_EXTENSIONS = new Set(["txt", "csv", "eml", "md", "xml", "json"]);
const HTML_EXTENSIONS = new Set(["html", "htm"]);

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH_WORD =
  "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const DAY_PATTERNS = [
  { pattern: /\b(\d{4})-(\d{2})-(\d{2})\b/, day: (m) => [m[1], m[2], m[3]] },
  { pattern: /\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\b/, day: (m) => [m[3], m[2], m[1]] },
  {
    pattern: new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+${MONTH_WORD}\\.?,?\\s+(\\d{4})\\b`, "i"),
    day: (m) => [m[3], monthOf(m[2]), m[1]],
  },
  {
    pattern: new RegExp(`\\b${MONTH_WORD}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b`, "i"),
    day: (m) => [m[3], monthOf(m[1]), m[2]],
  },
];
const MONEY = /(?:[£$€]\s*)?(-?\d{1,3}(?:,\d{3})+\.\d{2}|-?\d+\.\d{2})(?![\d%])/g;
const COMPANY_WORDS = new Set(["ltd", "limited", "plc", "inc", "llp", "llc", "co", "uk", "the", "billing", "gmbh", "bv"]);

function monthOf(word) {
  return MONTHS.indexOf(word.slice(0, 3).toLowerCase()) + 1;
}

function isoDay([year, month, day]) {
  const y = Number(year);
  const m = Number(month);
  const d = Number(day);
  if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31)) return undefined;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCMonth() !== m - 1) return undefined;
  return date.toISOString().slice(0, 10);
}

/**
 * The first day a piece of text names: YYYY-MM-DD, DD/MM/YYYY (day first),
 * "1 April 2025" or "April 1, 2025".
 * @param {string} text
 * @returns {string|undefined} YYYY-MM-DD
 */
export function dayIn(text) {
  let first;
  for (const { pattern, day } of DAY_PATTERNS) {
    const match = pattern.exec(text);
    if (match && (first === undefined || match.index < first.index)) {
      const iso = isoDay(day(match));
      if (iso) first = { index: match.index, iso };
    }
  }
  return first?.iso;
}

const moneyOf = (text) => [...String(text).matchAll(MONEY)].map((match) => Math.round(Number(match[1].replace(/,/g, "")) * 100) / 100);

function supplierFromText(rows) {
  const from = rows.map((row) => /^from:\s*(.+)$/i.exec(row)).find(Boolean);
  if (from) {
    const named = textWithoutTags(from[1]).replace(/["']/g, "").trim();
    if (named !== "" && !named.includes("@")) return named;
    const domain = /@([^.>\s]+)/.exec(from[1]);
    if (domain) return domain[1];
  }
  return rows.find(
    (row) =>
      /[A-Za-z]/.test(row) && !/\d/.test(row) && !/\b(invoice|receipt|statement|tax|bill|subject|to|page|date|total|vat)\b|:/i.test(row),
  );
}

/**
 * The invoice fields an invoice's or receipt's text names. A field the text
 * does not name is left out.
 * - supplier: the sender of an email, else the first line of words alone;
 * - invoiceNumber: the reference after "Invoice number", "Invoice #" or "Receipt no";
 * - invoiceDate: the day on a line naming the invoice's date or tax point, else on a line naming a
 *   date that is not a due, payment, delivery or order date, else the first day;
 * - amount: the last money figure on the last total line (not a subtotal, net or VAT total);
 * - taxAmount: the money figure on the first VAT line (not the VAT registration number).
 * @param {string} text
 * @returns {{supplier?: string, invoiceNumber?: string, invoiceDate?: string, amount?: number, taxAmount?: number}}
 */
export function invoiceFieldsFromText(text) {
  const rows = String(text ?? "")
    .split(/\r?\n/)
    .map((row) => row.trim())
    .filter((row) => row !== "");
  const fields = {};
  const supplier = supplierFromText(rows);
  if (supplier) fields.supplier = supplier;
  const number = /\b(?:invoice|receipt|inv)\s*(?:no\.?|number|num|#|ref(?:erence)?)\s*[:.#]?\s*([A-Z0-9][A-Z0-9/-]*\d[A-Z0-9/-]*)/i.exec(
    rows.join("\n"),
  );
  if (number) fields.invoiceNumber = number[1];
  const dated =
    rows.find((row) => /\b(invoice date|date of issue|issue date|tax point)\b/i.test(row) && dayIn(row)) ??
    rows.find((row) => /\bdate\b/i.test(row) && !/\b(due|payment|pay by|delivery|order)\b/i.test(row) && dayIn(row));
  const invoiceDate = dayIn(dated ?? rows.join("\n"));
  if (invoiceDate) fields.invoiceDate = invoiceDate;
  const totals = rows.filter(
    (row) =>
      /\btotal\b|amount (?:due|paid|payable)|balance due/i.test(row) &&
      !/sub\s*-?total|total\s+(?:net|vat|tax|excl)|net\s+total|vat\s+total/i.test(row) &&
      moneyOf(row).length > 0,
  );
  if (totals.length > 0) fields.amount = moneyOf(totals.at(-1)).at(-1);
  const vat = rows.find(
    (row) => /\b(vat|tax)\b/i.test(row) && !/regist|reg\.?\s*no|number|\bno\.|excl|incl|invoice/i.test(row) && moneyOf(row).length > 0,
  );
  if (vat) fields.taxAmount = moneyOf(vat).at(-1);
  return fields;
}

/**
 * The invoice fields a file name names, read token by token (tokens split on
 * spaces and underscores): a day (YYYY-MM-DD, YYYYMMDD or DD-MM-YYYY), a money
 * figure (the total), a reference of letters and digits (the invoice
 * number), and the other words (the supplier). A name that gives no day,
 * total or number gives nothing, so a bare "scan.jpg" names no supplier.
 * @param {string} name
 * @returns {{supplier?: string, invoiceNumber?: string, invoiceDate?: string, amount?: number}}
 */
export function invoiceFieldsFromName(name) {
  const stem = String(name ?? "")
    .split(/[\\/]/)
    .pop()
    .replace(/\.[A-Za-z]{1,5}$/, "");
  const fields = {};
  const words = [];
  for (const token of stem.split(/[\s_]+/).filter(Boolean)) {
    const compact = /^(\d{4})(\d{2})(\d{2})$/.exec(token);
    const day = compact ? isoDay([compact[1], compact[2], compact[3]]) : /^[\d./-]+$/.test(token) ? dayIn(token) : undefined;
    if (day && fields.invoiceDate === undefined) fields.invoiceDate = day;
    else if (/^\d{1,3}(?:,\d{3})*\.\d{2}$|^\d+\.\d{2}$/.test(token)) fields.amount = moneyOf(token)[0];
    else if (/^[A-Za-z]{1,6}-?\d{2,}[A-Za-z0-9-]*$/.test(token) && fields.invoiceNumber === undefined) fields.invoiceNumber = token;
    else words.push(...token.split("-").filter((word) => /[A-Za-z]/.test(word)));
  }
  if (Object.keys(fields).length > 0 && words.length > 0) fields.supplier = words.join(" ");
  return fields;
}

/**
 * A document's invoice fields: each from its text where the text names it,
 * else from its file name, with where each came from.
 * @param {{name: string, text?: string}} document
 * @returns {{fields: Object, readFrom: Object<string, "text"|"name">}}
 */
export function readInvoiceFields({ name, text }) {
  const fromText = text ? invoiceFieldsFromText(text) : {};
  const fromName = invoiceFieldsFromName(name);
  const fields = {};
  const readFrom = {};
  for (const field of INVOICE_FIELDS) {
    if (fromText[field] !== undefined) {
      fields[field] = fromText[field];
      readFrom[field] = "text";
    } else if (fromName[field] !== undefined) {
      fields[field] = fromName[field];
      readFrom[field] = "name";
    }
  }
  return { fields, readFrom };
}

function htmlText(html) {
  let text = String(html);
  let previous;
  do {
    previous = text;
    text = text.replace(/<(script|style)[\s\S]*?<\/\1>/gi, "");
  } while (text !== previous);
  return textWithoutTags(text.replace(/<br\s*\/?>|<\/(p|div|tr|li|h\d|table)>/gi, "\n"), " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&pound;/g, "£")
    .replace(/&amp;/g, "&");
}

async function pdfText(pdfjs, bytes) {
  const pdf = await pdfjs.getDocument({ data: bytes }).promise;
  const rows = [];
  for (let number = 1; number <= pdf.numPages; number++) {
    const page = await pdf.getPage(number);
    const { items } = await page.getTextContent();
    const byRow = new Map();
    for (const item of items) {
      const y = Math.round(item.transform[5]);
      byRow.set(y, [...(byRow.get(y) || []), item]);
    }
    for (const y of [...byRow.keys()].sort((a, b) => b - a)) {
      rows.push(
        byRow
          .get(y)
          .sort((a, b) => a.transform[4] - b.transform[4])
          .map((item) => item.str)
          .join(" "),
      );
    }
  }
  return rows.join("\n");
}

/**
 * The text of a document: a text, email, CSV or XML file as it is, an HTML
 * file without its tags, a PDF's text layer through pdf.js when the caller
 * passes it, and nothing for a PDF without pdf.js or an image.
 * @param {{name: string, bytes: Uint8Array}} document
 * @param {{pdfjs?: {getDocument: Function}}} [options]
 * @returns {Promise<string>}
 */
export async function documentText({ name, bytes }, { pdfjs } = {}) {
  const extension = String(name).toLowerCase().split(".").pop();
  if (extension === "pdf") return pdfjs ? pdfText(pdfjs, bytes) : "";
  const decoded = () => new TextDecoder().decode(bytes);
  if (TEXT_EXTENSIONS.has(extension)) return decoded();
  if (HTML_EXTENSIONS.has(extension)) {
    return htmlText(decoded())
      .split("\n")
      .map((row) => row.replace(/\s+/g, " ").trim())
      .filter((row) => row !== "")
      .join("\n");
  }
  return "";
}

const supplierWords = (name) =>
  String(name ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((word) => word !== "" && !COMPANY_WORDS.has(word))
    .join(" ");

function sameSupplier(read, detailComment) {
  const a = supplierWords(read);
  const b = supplierWords(detailComment);
  return a !== "" && b !== "" && (a.includes(b) || b.includes(a));
}

const daysApart = (a, b) => Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86400000;

/**
 * The sale or purchase line an invoice stands for:
 * 1. the one line whose documentReference is the invoice number (case and spaces aside);
 * 2. else the one line of the same total whose counterparty (detailComment) names the
 *    supplier, within `days` of the invoice's day when it has one;
 * 3. else the one line of the same total within `days` of the invoice's day.
 * When more than one line fits, none is matched and the candidates are named.
 * @param {Array} lines
 * @param {{supplier?: string, invoiceNumber?: string, invoiceDate?: string, amount?: number}} fields
 * @param {{days?: number}} [options]
 * @returns {{entryNumber: string, matchedBy: "invoiceNumber"|"amountAndSupplier"|"amountAndDate"} | {candidates: string[]}}
 */
export function matchInvoice(lines, fields, { days = MATCH_DAYS } = {}) {
  const pool = lines.filter((line) => INVOICE_JOURNALS.has(line.sourceJournalID) && line.postingStatus !== "cancelled");
  if (fields.invoiceNumber) {
    const reference = fields.invoiceNumber.replace(/\s+/g, "").toUpperCase();
    const byNumber = pool.filter(
      (line) =>
        String(line.documentReference ?? "")
          .replace(/\s+/g, "")
          .toUpperCase() === reference,
    );
    if (byNumber.length === 1) return { entryNumber: byNumber[0].entryNumber, matchedBy: "invoiceNumber" };
  }
  if (fields.amount === undefined) return { candidates: [] };
  const pence = Math.round(fields.amount * 100);
  const byAmount = pool.filter((line) => Math.round(Number(line.amount) * 100) === pence);
  const near = (line) => fields.invoiceDate === undefined || daysApart(String(line.postingDate), fields.invoiceDate) <= days;
  const bySupplier = byAmount.filter((line) => sameSupplier(fields.supplier, line.detailComment));
  const bySupplierNear = bySupplier.filter(near);
  if (bySupplierNear.length === 1) return { entryNumber: bySupplierNear[0].entryNumber, matchedBy: "amountAndSupplier" };
  if (bySupplier.length === 0 && fields.invoiceDate !== undefined) {
    const byDate = byAmount.filter(near);
    if (byDate.length === 1) return { entryNumber: byDate[0].entryNumber, matchedBy: "amountAndDate" };
    return { candidates: byDate.map((line) => line.entryNumber) };
  }
  return { candidates: (bySupplierNear.length > 0 ? bySupplierNear : bySupplier).map((line) => line.entryNumber) };
}

/**
 * What importing a set of documents does, before any line changes: each
 * document's reference under documents/ (built from its bytes), its invoice
 * fields and the line it matches. A document a line already lists (by its
 * SHA-256) is not attached again.
 * @param {Array} lines
 * @param {Array<{name: string, bytes: Uint8Array, text?: string}>} documents - text, when given, is used in place of reading it
 * @param {{pdfjs?: Object, kind?: string, attachedDate?: string, days?: number}} [options]
 * @returns {Promise<{files: Object<string, Uint8Array>, attached: Array, unmatched: Array, alreadyAttached: Array}>}
 */
export async function planDocumentImport(
  lines,
  documents,
  { pdfjs, kind = "invoice", attachedDate = new Date().toISOString().slice(0, 10), days } = {},
) {
  const files = {};
  const attached = [];
  const unmatched = [];
  const alreadyAttached = [];
  const listedBy = new Map();
  for (const line of lines) {
    for (const listed of line[DOCUMENTS_FIELD] || [])
      listedBy.set(listed.sha256, [...(listedBy.get(listed.sha256) || []), line.entryNumber]);
  }
  for (const source of documents) {
    const document = documentFromBytes(source.bytes, { name: source.name, kind, attachedDate });
    if (files[document.file] !== undefined) continue;
    files[document.file] = source.bytes;
    const text = source.text ?? (await documentText(source, { pdfjs }));
    const { fields, readFrom } = readInvoiceFields({ name: source.name, text });
    if (listedBy.has(document.sha256)) {
      alreadyAttached.push({ document, entryNumbers: listedBy.get(document.sha256) });
      continue;
    }
    const match = matchInvoice(lines, fields, { days });
    if (match.entryNumber) attached.push({ entryNumber: match.entryNumber, matchedBy: match.matchedBy, document, fields, readFrom });
    else unmatched.push({ document, fields, readFrom, candidates: match.candidates });
  }
  return { files, attached, unmatched, alreadyAttached };
}

/**
 * Attach each matched document of an import plan to its line through
 * attachDocument, one recorded history event each.
 * @param {Object} book
 * @param {Array} lines
 * @param {{attached: Array<{entryNumber: string, document: Object}>}} plan
 * @param {{by: string, via: string, reason?: string, tool?: string, at?: string}} options
 * @returns {{book: Object, lines: Array}}
 */
export function applyDocumentImport(book, lines, plan, options) {
  let after = { book, lines };
  for (const { entryNumber, document } of plan.attached) {
    after = recordedEdit(attachDocument, after.book, after.lines, { entryNumber, document }, options);
  }
  return after;
}

/**
 * The reference of a file already kept beside the book under documents/,
 * built from the bytes held for it. The file's name has to be the one
 * documentFile gives those bytes: the first twelve characters of their
 * SHA-256, a dash, and the document's own name.
 * @param {string} file - such as documents/3f1c9a7e02b4-vodafone-april.pdf
 * @param {Object<string, Uint8Array>} files - the document files held, keyed by their path beside the book
 * @param {{kind?: string, mediaType?: string, attachedDate?: string}} [details]
 * @returns {Object} the document reference
 */
export function documentOfFile(file, files, { kind, mediaType, attachedDate = new Date().toISOString().slice(0, 10) } = {}) {
  const prefix = `${DOCUMENTS_DIR}/`;
  const base = typeof file === "string" && file.startsWith(prefix) ? file.slice(prefix.length) : undefined;
  if (base === undefined || base.includes("/") || base.includes("\\") || base.startsWith(".")) {
    throw new Error(
      `attach_document expects a file under documents/, such as documents/3f1c9a7e02b4-invoice.pdf, got ${JSON.stringify(file)}`,
    );
  }
  const bytes = files?.[file];
  if (bytes === undefined) throw new Error(`The book holds no ${file}`);
  const named = /^([0-9a-f]{12})-(.+)$/.exec(base);
  if (!named) throw new Error(`attach_document expects a file named by its SHA-256's first twelve characters and its name, got ${file}`);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  if (sha256.slice(0, 12) !== named[1]) {
    throw new Error(`attach_document refuses ${file}: its bytes' SHA-256 begins ${sha256.slice(0, 12)}, not ${named[1]}`);
  }
  return documentFromBytes(bytes, { name: named[2], kind, mediaType, attachedDate });
}

/**
 * attach_document: attach a file already kept beside the book under
 * documents/ to the line with the entry number.
 * @param {Object} book
 * @param {Array} lines
 * @param {{file: string, entryNumber: string, kind?: string, mediaType?: string, attachedDate?: string}} params
 * @param {Object<string, Uint8Array>} files - the document files held, keyed by their path beside the book
 * @returns {Array} the lines, the one with the entry number listing the document
 */
export function attachDocumentFile(book, lines, { file, entryNumber, kind, mediaType, attachedDate }, files) {
  return attachDocument(book, lines, { entryNumber, document: documentOfFile(file, files, { kind, mediaType, attachedDate }) });
}
