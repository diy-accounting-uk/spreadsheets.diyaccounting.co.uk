// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-documents.test.js — source documents on an entry: the reference
// built from the file's bytes, attached to and detached from a line, listed
// by entry, written beside a book folder and checked there, carried in a
// diya-gl zip, and reached through the MCP server and the attach command.

import { describe, it, expect } from "vitest";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync, existsSync } from "fs";
import { tmpdir } from "os";
import { join, resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { createHash } from "crypto";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { validateLines } from "../lib/diya-gl-schema.js";
import { recordedEdit, HISTORY_FIELD } from "../lib/diya-gl-history.js";
import {
  attachDocument,
  detachDocument,
  documentsByEntry,
  documentFile,
  safeDocumentName,
  DOCUMENTS_FIELD,
} from "../lib/diya-gl-documents.js";
import { documentFromBytes, mediaTypeOf, verifyDocuments, writeDocumentFiles, readDocumentFiles } from "../lib/diya-gl-documents-files.js";
import { writeDiyaGlZip, readBookSource } from "../lib/diya-gl-interchange.js";
import { createMethods } from "../lib/mcp/server.js";
import { createSession, loadIntoSession } from "../lib/mcp/diya-gl-tools.js";
import { attachToBookDirectory, listBookDirectory, parseArgs } from "../bin/attach.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const BOOK_DIR = resolve(ROOT, "examples", "brickwork-pro", "se-nonvat");
const { book, lines } = loadDiyaGlData(BOOK_DIR);
const pdf = new TextEncoder().encode("%PDF-1.4 Vodafone April invoice");
const sha256 = createHash("sha256").update(pdf).digest("hex");
const document = documentFromBytes(pdf, { name: "Vodafone April.pdf", kind: "invoice", attachedDate: "2026-05-01" });

describe("a document's reference", () => {
  it("is built from its bytes and named by its hash and its own name", () => {
    expect(document).toEqual({
      file: `documents/${sha256.slice(0, 12)}-Vodafone-April.pdf`,
      sha256,
      size: pdf.length,
      mediaType: "application/pdf",
      name: "Vodafone April.pdf",
      kind: "invoice",
      attachedDate: "2026-05-01",
    });
  });

  it("makes any name safe as a file name inside documents/", () => {
    expect(safeDocumentName("../../etc/passwd")).toBe("passwd");
    expect(safeDocumentName("C:\\Users\\sam\\..receipt (1).jpg")).toBe("receipt-1-.jpg");
    expect(safeDocumentName("")).toBe("document");
    expect(documentFile(sha256, "a/b/c.png")).toBe(`documents/${sha256.slice(0, 12)}-c.png`);
    expect(mediaTypeOf("photo.HEIC")).toBe("image/heic");
    expect(mediaTypeOf("notes.unknown")).toBe("application/octet-stream");
  });
});

describe("attachDocument and detachDocument", () => {
  const attached = attachDocument(book, lines, { entryNumber: "TXN-0009", document });

  it("lists the document on the line, valid against the lines schema", () => {
    expect(attached.find((line) => line.entryNumber === "TXN-0009")[DOCUMENTS_FIELD]).toEqual([document]);
    expect(validateLines(attached, book).valid).toBe(true);
  });

  it("lists the documents by entry", () => {
    expect(documentsByEntry(attached)).toEqual([
      expect.objectContaining({ entryNumber: "TXN-0009", documentReference: "PUR-600", detailComment: "Vodafone", documents: [document] }),
    ]);
    expect(documentsByEntry(attached, { entryNumber: "TXN-0001" })).toEqual([]);
  });

  it("refuses the same document twice, a reference whose file does not match its hash, and an unknown line", () => {
    expect(() => attachDocument(book, attached, { entryNumber: "TXN-0009", document })).toThrow(/already lists documents\//);
    expect(() => attachDocument(book, lines, { entryNumber: "TXN-0009", document: { ...document, file: "documents/x.pdf" } })).toThrow(
      /expects the file at documents\//,
    );
    expect(() => attachDocument(book, lines, { entryNumber: "TXN-0009", document: { ...document, kind: "photo" } })).toThrow(
      /"photo" is not a document kind/,
    );
    expect(() => attachDocument(book, lines, { entryNumber: "TXN-9999", document })).toThrow(/No line carries entryNumber TXN-9999/);
  });

  it("takes a document off the line and records both in the history", () => {
    const first = recordedEdit(attachDocument, book, lines, { entryNumber: "TXN-0009", document }, { by: "Sam", via: "test" });
    const second = recordedEdit(
      detachDocument,
      first.book,
      first.lines,
      { entryNumber: "TXN-0009", file: document.file },
      { by: "Sam", via: "test" },
    );
    expect(second.lines.find((line) => line.entryNumber === "TXN-0009")[DOCUMENTS_FIELD]).toBeUndefined();
    expect(second.book[HISTORY_FIELD].map((event) => event.op)).toEqual(["attachDocument", "detachDocument"]);
    expect(() => detachDocument(book, lines, { entryNumber: "TXN-0009", file: document.file })).toThrow(/lists no documents\//);
  });
});

describe("the files beside a book", () => {
  it("are written under documents/, read back, and checked against each line's hash", () => {
    const dir = mkdtempSync(join(tmpdir(), "diya-gl-documents-"));
    const attached = attachDocument(book, lines, { entryNumber: "TXN-0009", document });
    expect(verifyDocuments(dir, attached)).toEqual([{ entryNumber: "TXN-0009", file: document.file, problem: "missing" }]);
    writeDocumentFiles(dir, { [document.file]: pdf });
    expect(verifyDocuments(dir, attached)).toEqual([]);
    expect(new Uint8Array(readDocumentFiles(dir, attached)[document.file])).toEqual(pdf);
    writeFileSync(join(dir, document.file), "changed");
    expect(verifyDocuments(dir, attached)).toEqual([{ entryNumber: "TXN-0009", file: document.file, problem: "changed" }]);
  });

  it("travel in a diya-gl zip and come back when it is read", async () => {
    const attached = attachDocument(book, lines, { entryNumber: "TXN-0009", document });
    const session = createSession();
    loadIntoSession(session, book, attached);
    const { report } = (await createMethods(session)["tools/call"]({ name: "report", arguments: {} })).structuredContent;
    const zip = await writeDiyaGlZip({ book, lines: attached, report, documents: { [document.file]: pdf } });
    const source = await readBookSource(zip, "book-diya-gl.zip");
    expect(source.kind).toBe("diya-gl-zip");
    expect(source.documents).toEqual({ [document.file]: pdf });
    expect(source.lines.find((line) => line.entryNumber === "TXN-0009")[DOCUMENTS_FIELD]).toEqual([document]);
  });
});

describe("the MCP server's document tools", () => {
  it("attach_document attaches the bytes and records it, documents lists it held, and the diya-gl zip carries the file", async () => {
    const session = createSession();
    loadIntoSession(session, book, lines);
    const methods = createMethods(session);
    const call = async (name, args) => (await methods["tools/call"]({ name, arguments: args })).structuredContent;

    const attached = await call("attach_document", {
      entryNumber: "TXN-0009",
      name: "Vodafone April.pdf",
      content: Buffer.from(pdf).toString("base64"),
      kind: "invoice",
      author: "Ada Mason",
    });
    expect(attached.document).toMatchObject({ file: document.file, sha256, kind: "invoice" });
    expect(attached.book[HISTORY_FIELD].at(-1)).toMatchObject({ op: "attachDocument", tool: "attach_document", by: "Ada Mason" });

    const listed = await call("documents", {});
    expect(listed.entries).toEqual([
      expect.objectContaining({ entryNumber: "TXN-0009", documents: [expect.objectContaining({ held: true })] }),
    ]);

    const saved = await call("save_workbook", { format: "diya-gl-zip" });
    const source = await readBookSource(new Uint8Array(Buffer.from(saved.base64, "base64")), saved.filename);
    expect(source.documents).toEqual({ [document.file]: pdf });
  });

  it("documents marks a listed file the session does not hold", async () => {
    const session = createSession();
    loadIntoSession(session, book, attachDocument(book, lines, { entryNumber: "TXN-0009", document }));
    const listed = (await createMethods(session)["tools/call"]({ name: "documents", arguments: {} })).structuredContent;
    expect(listed.entries[0].documents[0].held).toBe(false);
  });
});

describe("the files beside a book stay inside its documents/ folder", () => {
  const bytes = Buffer.from("receipt");

  it("refuses to write a path that climbs out of documents/ or names a nested folder", () => {
    const parent = mkdtempSync(join(tmpdir(), "diya-gl-documents-"));
    const dir = join(parent, "book");
    mkdirSync(dir);
    for (const file of ["../evil.txt", "documents/../evil.txt", "documents/sub/aaaaaaaaaaaa-x.pdf", "elsewhere/aaaaaaaaaaaa-x.pdf"]) {
      expect(() => writeDocumentFiles(dir, { [file]: bytes })).toThrow(/is not a file under documents\//);
    }
    expect(existsSync(join(parent, "evil.txt"))).toBe(false);
  });

  it("refuses to write through a documents/ folder that links elsewhere, or over a linked file", () => {
    const dir = mkdtempSync(join(tmpdir(), "diya-gl-documents-"));
    const outside = mkdtempSync(join(tmpdir(), "diya-gl-outside-"));
    symlinkSync(outside, join(dir, "documents"));
    expect(() => writeDocumentFiles(dir, { "documents/aaaaaaaaaaaa-x.pdf": bytes })).toThrow(/leads outside the book folder/);
    expect(existsSync(join(outside, "aaaaaaaaaaaa-x.pdf"))).toBe(false);

    const other = mkdtempSync(join(tmpdir(), "diya-gl-documents-"));
    mkdirSync(join(other, "documents"));
    writeFileSync(join(outside, "target"), "t");
    symlinkSync(join(outside, "target"), join(other, "documents", "aaaaaaaaaaaa-x.pdf"));
    expect(() => writeDocumentFiles(other, { "documents/aaaaaaaaaaaa-x.pdf": bytes })).toThrow(/is a link, not a file/);
    expect(readFileSync(join(outside, "target"), "utf8")).toBe("t");
  });

  it("reports a listed file outside documents/ instead of reading it", () => {
    const dir = mkdtempSync(join(tmpdir(), "diya-gl-documents-"));
    writeFileSync(join(dir, "secret.txt"), "s");
    const listed = [{ entryNumber: "TXN-0009", [DOCUMENTS_FIELD]: [{ file: "documents/../secret.txt", sha256: "0".repeat(64) }] }];
    expect(verifyDocuments(dir, listed)).toEqual([{ entryNumber: "TXN-0009", file: "documents/../secret.txt", problem: "outside" }]);
    expect(() => readDocumentFiles(dir, listed)).toThrow(/is not a file under documents\//);
  });
});

describe("diya-gl attach", () => {
  it("copies the file beside the book, attaches it, records it, and lists it", () => {
    const dir = mkdtempSync(join(tmpdir(), "diya-gl-attach-"));
    for (const name of ["book.toml", "lines.jsonl"]) cpSync(join(BOOK_DIR, name), join(dir, name));
    const source = join(mkdtempSync(join(tmpdir(), "diya-gl-receipt-")), "Vodafone April.pdf");
    writeFileSync(source, pdf);

    const { document: written, event } = attachToBookDirectory({
      ...parseArgs(["node", "attach.js", dir, "--entry", "TXN-0009", "--file", source, "--by", "Sam Ledger", "--kind", "invoice"]),
      today: "2026-05-01",
    });
    expect(written).toEqual(document);
    expect(existsSync(join(dir, document.file))).toBe(true);
    expect(new Uint8Array(readFileSync(join(dir, document.file)))).toEqual(pdf);
    expect(event).toMatchObject({ op: "attachDocument", by: "Sam Ledger", via: "cli" });
    expect(listBookDirectory({ data: dir })).toEqual({
      entries: [expect.objectContaining({ entryNumber: "TXN-0009", documents: [document] })],
      problems: [],
    });
  });

  it("writes no file for an attachment it refuses", () => {
    const dir = mkdtempSync(join(tmpdir(), "diya-gl-attach-"));
    for (const name of ["book.toml", "lines.jsonl"]) cpSync(join(BOOK_DIR, name), join(dir, name));
    const source = join(mkdtempSync(join(tmpdir(), "diya-gl-receipt-")), "Vodafone April.pdf");
    writeFileSync(source, pdf);
    const lines = readFileSync(join(dir, "lines.jsonl"), "utf8");
    expect(() => attachToBookDirectory({ data: dir, entryNumber: "TXN-9999", file: source, by: "Sam Ledger" })).toThrow(
      "No line carries entryNumber TXN-9999",
    );
    expect(existsSync(join(dir, "documents"))).toBe(false);
    expect(readFileSync(join(dir, "lines.jsonl"), "utf8")).toBe(lines);
  });

  it("refuses a missing file, and an attach without --by", () => {
    expect(() => parseArgs(["node", "attach.js", "book", "--entry", "TXN-0009", "--file", "x.pdf"])).toThrow(/--by is required/);
    expect(parseArgs(["node", "attach.js", "book", "--list"])).toEqual({ data: "book", list: true });
    expect(() => attachToBookDirectory({ data: BOOK_DIR, entryNumber: "TXN-0009", file: "/no/such/file.pdf", by: "Sam" })).toThrow(
      /does not exist/,
    );
  });
});
