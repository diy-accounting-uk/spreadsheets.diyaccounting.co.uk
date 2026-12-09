// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-documents.js — Source documents attached to an entry: an invoice,
// a receipt photo, a statement. The file is kept beside the book under
// documents/, named by the first characters of its SHA-256 and its own
// name, and the line lists it in diya-gl:documents with its hash, size and
// type. These are the in-memory edits and reads; reading and writing the
// files is in diya-gl-documents-files.js.

export const DOCUMENTS_FIELD = "diya-gl:documents";
export const DOCUMENTS_DIR = "documents";
export const DOCUMENT_KINDS = ["invoice", "receipt", "statement", "contract", "other"];

const SHA256_PATTERN = /^[0-9a-f]{64}$/;
const HASH_PREFIX_LENGTH = 12;
const NAME_LENGTH_LIMIT = 80;

/**
 * A document's own name made safe as a file name: its last path part, with
 * every character outside letters, digits, dot, dash and underscore made a
 * dash.
 * @param {string} name
 * @returns {string}
 */
export function safeDocumentName(name) {
  const last = String(name ?? "")
    .split(/[\\/]/)
    .pop();
  const safe = last
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .slice(-NAME_LENGTH_LIMIT)
    .replace(/^[.-]+/, "");
  return safe === "" ? "document" : safe;
}

/**
 * Where a document is kept beside the book: documents/<first twelve
 * characters of its SHA-256>-<its safe name>.
 * @param {string} sha256 - lower-case hex
 * @param {string} name
 * @returns {string}
 */
export function documentFile(sha256, name) {
  return `${DOCUMENTS_DIR}/${sha256.slice(0, HASH_PREFIX_LENGTH)}-${safeDocumentName(name)}`;
}

function checkDocument(document) {
  const { file, sha256, size, mediaType, name, kind, attachedDate } = document ?? {};
  if (typeof sha256 !== "string" || !SHA256_PATTERN.test(sha256)) {
    throw new Error(`attachDocument expects sha256 as 64 lower-case hex characters, got ${JSON.stringify(sha256)}`);
  }
  if (typeof name !== "string" || name.trim() === "") throw new Error("attachDocument expects the document's name");
  if (file !== documentFile(sha256, name)) {
    throw new Error(`attachDocument expects the file at ${documentFile(sha256, name)}, got ${JSON.stringify(file)}`);
  }
  if (!Number.isInteger(size) || size < 0)
    throw new Error(`attachDocument expects size as a whole number of bytes, got ${JSON.stringify(size)}`);
  if (typeof mediaType !== "string" || !/^[a-z]+\/[A-Za-z0-9.+-]+$/.test(mediaType)) {
    throw new Error(`attachDocument expects mediaType such as application/pdf, got ${JSON.stringify(mediaType)}`);
  }
  if (kind !== undefined && !DOCUMENT_KINDS.includes(kind)) {
    throw new Error(`attachDocument: "${kind}" is not a document kind. The kinds are: ${DOCUMENT_KINDS.join(", ")}`);
  }
  if (attachedDate !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(attachedDate)) {
    throw new Error(`attachDocument expects attachedDate as YYYY-MM-DD, got ${JSON.stringify(attachedDate)}`);
  }
  return { file, sha256, size, mediaType, name, ...(kind !== undefined && { kind }), ...(attachedDate !== undefined && { attachedDate }) };
}

/**
 * Attach a document to a line: a line edit that lists the document in the
 * line's diya-gl:documents. It moves no figure, so a filing or a period
 * close does not refuse it. Refuses a document the line already lists.
 * @param {Object} book - parsed book.toml (unused; kept for a uniform edit signature)
 * @param {Array} lines
 * @param {{entryNumber: string, document: {file: string, sha256: string, size: number,
 *   mediaType: string, name: string, kind?: string, attachedDate?: string}}} params
 * @returns {Array}
 */
export function attachDocument(book, lines, params) {
  const { entryNumber } = params;
  const document = checkDocument(params.document);
  const line = lines.find((one) => one.entryNumber === entryNumber);
  if (!line) throw new Error(`No line carries entryNumber ${entryNumber}`);
  const listed = line[DOCUMENTS_FIELD] || [];
  if (listed.some((one) => one.sha256 === document.sha256)) {
    throw new Error(`attachDocument refuses ${entryNumber}: it already lists ${document.file}`);
  }
  return lines.map((one) => (one === line ? { ...one, [DOCUMENTS_FIELD]: [...listed, document] } : one));
}

/**
 * Take a document off a line's list. The file stays beside the book, and
 * the history keeps the reference.
 * @param {Object} book - parsed book.toml (unused)
 * @param {Array} lines
 * @param {{entryNumber: string, file: string}} params
 * @returns {Array}
 */
export function detachDocument(book, lines, params) {
  const { entryNumber, file } = params;
  const line = lines.find((one) => one.entryNumber === entryNumber);
  if (!line) throw new Error(`No line carries entryNumber ${entryNumber}`);
  const listed = line[DOCUMENTS_FIELD] || [];
  if (!listed.some((one) => one.file === file)) throw new Error(`detachDocument refuses ${entryNumber}: it lists no ${file}`);
  const kept = listed.filter((one) => one.file !== file);
  return lines.map((one) => {
    if (one !== line) return one;
    const { [DOCUMENTS_FIELD]: _listed, ...rest } = one;
    return kept.length > 0 ? { ...rest, [DOCUMENTS_FIELD]: kept } : rest;
  });
}

/**
 * The documents by entry: each line that lists a document, in the book's
 * order, with what identifies it and its documents.
 * @param {Array} lines
 * @param {{entryNumber?: string}} [filter] - one entry alone
 * @returns {Array<{entryNumber: string, sourceJournalID: string, postingDate: string, amount: number,
 *   documentReference?: string, detailComment?: string, documents: Array}>}
 */
export function documentsByEntry(lines, { entryNumber } = {}) {
  return lines
    .filter((line) => (line[DOCUMENTS_FIELD] || []).length > 0)
    .filter((line) => entryNumber === undefined || line.entryNumber === entryNumber)
    .map((line) => ({
      entryNumber: line.entryNumber,
      sourceJournalID: line.sourceJournalID,
      postingDate: line.postingDate,
      amount: line.amount,
      ...(line.documentReference !== undefined && { documentReference: line.documentReference }),
      ...(line.detailComment !== undefined && { detailComment: line.detailComment }),
      documents: line[DOCUMENTS_FIELD],
    }));
}

/**
 * Every file the lines list, once each.
 * @param {Array} lines
 * @returns {string[]}
 */
export function documentFilesOf(lines) {
  return [...new Set(lines.flatMap((line) => (line[DOCUMENTS_FIELD] || []).map((document) => document.file)))];
}

export const DOCUMENT_LINE_EDITS = { attachDocument, detachDocument };
