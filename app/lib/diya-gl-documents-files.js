// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-documents-files.js — The document files kept beside a book under
// documents/: a document's reference built from its bytes, and the files
// read from, written to and checked in a book folder.

import { createHash } from "crypto";
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from "fs";
import { dirname, join } from "path";
import { DOCUMENTS_DIR, DOCUMENTS_FIELD, documentFile, documentFilesOf } from "./diya-gl-documents.js";

const MEDIA_TYPES = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  webp: "image/webp",
  heic: "image/heic",
  tif: "image/tiff",
  tiff: "image/tiff",
  txt: "text/plain",
  csv: "text/csv",
  html: "text/html",
  xml: "application/xml",
  json: "application/json",
  eml: "message/rfc822",
};

/**
 * The media type a file name's extension names, else application/octet-stream.
 * @param {string} name
 * @returns {string}
 */
export function mediaTypeOf(name) {
  const extension = String(name).toLowerCase().split(".").pop();
  return MEDIA_TYPES[extension] ?? "application/octet-stream";
}

const DOCUMENT_FILE_PATTERN = /^documents\/[0-9a-f]{12}-[A-Za-z0-9_][A-Za-z0-9._-]*$/;

/**
 * Where a listed document file is on disk inside a book folder. Refuses a
 * path that is not a plain file name under documents/, a documents/ folder
 * that is a link to somewhere else, and a file that is itself a link.
 * @param {string} dir - the book folder
 * @param {string} file - the path beside the book, such as documents/3f2a9c1b7d40-receipt.pdf
 * @returns {string}
 */
export function documentPath(dir, file) {
  if (typeof file !== "string" || !DOCUMENT_FILE_PATTERN.test(file)) {
    throw new Error(`${JSON.stringify(file)} is not a file under ${DOCUMENTS_DIR}/ beside the book`);
  }
  const folder = join(dir, DOCUMENTS_DIR);
  if (existsSync(folder) && realpathSync(folder) !== join(realpathSync(dir), DOCUMENTS_DIR)) {
    throw new Error(`${folder} leads outside the book folder`);
  }
  const path = join(dir, file);
  if (existsSync(path) && lstatSync(path).isSymbolicLink()) throw new Error(`${path} is a link, not a file`);
  return path;
}

const sha256Of = (bytes) => createHash("sha256").update(bytes).digest("hex");

/**
 * A document's reference, built from its bytes: where it is kept, its
 * SHA-256, size and media type.
 * @param {Uint8Array} bytes
 * @param {{name: string, mediaType?: string, kind?: string, attachedDate?: string}} details
 * @returns {{file: string, sha256: string, size: number, mediaType: string, name: string, kind?: string, attachedDate?: string}}
 */
export function documentFromBytes(bytes, { name, mediaType, kind, attachedDate }) {
  const sha256 = sha256Of(bytes);
  return {
    file: documentFile(sha256, name),
    sha256,
    size: bytes.length,
    mediaType: mediaType ?? mediaTypeOf(name),
    name,
    ...(kind !== undefined && { kind }),
    ...(attachedDate !== undefined && { attachedDate }),
  };
}

/**
 * The document files the lines list that a book folder holds.
 * @param {string} dir - the book folder
 * @param {Array} lines
 * @returns {Object<string, Buffer>} keyed by the file's path beside the book
 */
export function readDocumentFiles(dir, lines) {
  return Object.fromEntries(
    documentFilesOf(lines)
      .filter((file) => existsSync(documentPath(dir, file)))
      .map((file) => [file, readFileSync(documentPath(dir, file))]),
  );
}

/**
 * Write document files into a book folder.
 * @param {string} dir - the book folder
 * @param {Object<string, Uint8Array>} files - keyed by the file's path beside the book
 */
export function writeDocumentFiles(dir, files) {
  for (const [file, bytes] of Object.entries(files)) {
    const path = documentPath(dir, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, bytes);
  }
}

/**
 * The listed documents a book folder is missing, or holds with other bytes
 * than the line's hash.
 * @param {string} dir - the book folder
 * @param {Array} lines
 * @returns {Array<{entryNumber: string, file: string, problem: "missing"|"changed"|"outside"}>}
 *   "outside" is a listed file that is not a plain file under documents/ in the folder
 */
export function verifyDocuments(dir, lines) {
  const problems = [];
  for (const line of lines) {
    for (const document of line[DOCUMENTS_FIELD] || []) {
      let path;
      try {
        path = documentPath(dir, document.file);
      } catch {
        problems.push({ entryNumber: line.entryNumber, file: document.file, problem: "outside" });
        continue;
      }
      if (!existsSync(path)) problems.push({ entryNumber: line.entryNumber, file: document.file, problem: "missing" });
      else if (sha256Of(readFileSync(path)) !== document.sha256) {
        problems.push({ entryNumber: line.entryNumber, file: document.file, problem: "changed" });
      }
    }
  }
  return problems;
}

/**
 * The files of a folder of documents, such as a folder the person saves
 * invoices into: each file directly in it, by name, leaving out hidden files
 * and folders.
 * @param {string} dir
 * @returns {Array<{name: string, bytes: Buffer}>}
 */
export function readDocumentFolder(dir) {
  if (!existsSync(dir) || !statSync(dir).isDirectory()) throw new Error(`${dir} is not a folder`);
  return readdirSync(dir)
    .filter((name) => !name.startsWith(".") && statSync(join(dir, name)).isFile())
    .sort()
    .map((name) => ({ name, bytes: readFileSync(join(dir, name)) }));
}
