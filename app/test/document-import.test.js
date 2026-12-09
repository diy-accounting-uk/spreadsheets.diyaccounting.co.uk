// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// document-import.test.js — documents into the book: the invoice fields read
// from a document's text or its file name, each document matched to its
// line, a folder of documents kept beside the book under documents/ and
// attached, and a file already under documents/ attached by name, through
// the engine, the MCP server and the attach command.

import { describe, it, expect } from "vitest";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync } from "fs";
import { tmpdir } from "os";
import { join, resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { createHash } from "crypto";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { migrateToV4 } from "../lib/diya-gl-v4.js";
import { validateLines } from "../lib/diya-gl-schema.js";
import { canonicalBookToml, canonicalLinesJsonl } from "../lib/diya-gl-canonical.js";
import { HISTORY_FIELD } from "../lib/diya-gl-history.js";
import { DOCUMENTS_FIELD } from "../lib/diya-gl-documents.js";
import { readDocumentFolder, verifyDocuments } from "../lib/diya-gl-documents-files.js";
import {
  invoiceFieldsFromText,
  invoiceFieldsFromName,
  readInvoiceFields,
  documentText,
  matchInvoice,
  planDocumentImport,
  applyDocumentImport,
  attachDocumentFile,
} from "../lib/document-import.js";
import { createSession, loadIntoSession, TOOLS } from "../lib/mcp/diya-gl-tools.js";
import { importFolderToBookDirectory } from "../bin/attach.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const example = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd", "full"));
const { book, lines } = migrateToV4(example.book, example.lines);
const encode = (text) => new TextEncoder().encode(text);
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

const WORKSPACE_INVOICE = [
  "WorkSpace Ltd",
  "1 Office Park, Manchester",
  "VAT registration number: GB 123 4567 89",
  "TAX INVOICE",
  "Invoice number: WS-2402",
  "Invoice date: 24/03/2025",
  "Serviced office rent, March",
  "Subtotal £1,000.00",
  "VAT @ 20% £200.00",
  "Total due £1,200.00",
].join("\n");

const DOCUMENTS = [
  { name: "workspace-march.txt", bytes: encode(WORKSPACE_INVOICE) },
  { name: "2025-04-01 GitHub 45.00.pdf", bytes: encode("%PDF-1.4 scanned, no text layer") },
  { name: "acme-widgets 999.99.pdf", bytes: encode("%PDF-1.4 another") },
];

describe("the invoice fields of a document", () => {
  it("are read from the invoice's text: supplier, day, total, VAT and invoice number", () => {
    expect(invoiceFieldsFromText(WORKSPACE_INVOICE)).toEqual({
      supplier: "WorkSpace Ltd",
      invoiceNumber: "WS-2402",
      invoiceDate: "2025-03-24",
      amount: 1200,
      taxAmount: 200,
    });
  });

  it("take the supplier from an email's sender and a written-out day", () => {
    const email =
      "From: Cloudflare Billing <billing@cloudflare.com>\nSubject: Your receipt\nDate: 1 April 2025\nInvoice #: CF-77812\nAmount paid: $24.00\nTotal: 24.00";
    expect(invoiceFieldsFromText(email)).toEqual({
      supplier: "Cloudflare Billing",
      invoiceNumber: "CF-77812",
      invoiceDate: "2025-04-01",
      amount: 24,
    });
  });

  it("take the total from the total line, not a net or VAT total printed below it", () => {
    const summary = "Northern Rail Ltd\nReceipt no: NR-100\nTotal £120.00\nVAT total £20.00\nTotal excl. VAT £100.00";
    expect(invoiceFieldsFromText(summary)).toEqual({ supplier: "Northern Rail Ltd", invoiceNumber: "NR-100", amount: 120, taxAmount: 20 });
  });

  it("take the invoice's own date, not a due date printed above it", () => {
    const invoice = "Acme Supplies\nDue date: 30/04/2025\nInvoice date: 01/04/2025\nInvoice number INV-1001\nTotal £120.00";
    expect(invoiceFieldsFromText(invoice).invoiceDate).toBe("2025-04-01");
    const plain = "Acme Supplies\nPayment due date: 30/04/2025\nDate: 01/04/2025\nTotal £120.00";
    expect(invoiceFieldsFromText(plain).invoiceDate).toBe("2025-04-01");
  });

  it("are read from the file name when the document has no text", () => {
    expect(invoiceFieldsFromName("2025-04-01 GitHub 45.00.pdf")).toEqual({ invoiceDate: "2025-04-01", supplier: "GitHub", amount: 45 });
    expect(invoiceFieldsFromName("workspace-ltd_WS-2402_20250324_1200.00.pdf")).toEqual({
      invoiceDate: "2025-03-24",
      invoiceNumber: "WS-2402",
      supplier: "workspace ltd",
      amount: 1200,
    });
    expect(invoiceFieldsFromName("scan.jpg")).toEqual({});
  });

  it("take the text first and the file name for what the text leaves out, naming where each came from", () => {
    const read = readInvoiceFields({ name: "2025-03-24 WorkSpace.txt", text: "Invoice number: WS-2402\nTotal £1,200.00" });
    expect(read.fields).toEqual({ invoiceNumber: "WS-2402", amount: 1200, invoiceDate: "2025-03-24", supplier: "WorkSpace" });
    expect(read.readFrom).toEqual({ invoiceNumber: "text", amount: "text", invoiceDate: "name", supplier: "name" });
  });

  it("take a sender's name with a tag split by another as text that holds no tag", () => {
    const email = "From: <scr<script>ipt>alert(1)</script> Acme Supplies\nInvoice #: AC-1\nTotal: 10.00";
    const { supplier } = invoiceFieldsFromText(email);
    expect(supplier).not.toMatch(/[<>]/);
    expect(supplier).toBe("alert(1) Acme Supplies");
  });

  it("read an HTML file's script split by another tag as text that holds no tag", async () => {
    const text = await documentText({ name: "a.html", bytes: encode("<p>Total £5.00</p><scr<script>ipt>alert(1)</script>") });
    expect(text).not.toMatch(/[<>]/);
    expect(text).toContain("Total £5.00");
  });

  it("read a PDF's text through pdf.js when the caller passes it, and a text file as it is", async () => {
    const pdfjs = {
      getDocument: () => ({
        promise: Promise.resolve({
          numPages: 1,
          getPage: async () => ({
            getTextContent: async () => ({
              items: [
                { str: "Invoice number: WS-2402", transform: [1, 0, 0, 1, 50, 700] },
                { str: "Total due £1,200.00", transform: [1, 0, 0, 1, 50, 600] },
              ],
            }),
          }),
        }),
      }),
    };
    expect(await documentText({ name: "a.pdf", bytes: encode("%PDF") }, { pdfjs })).toBe("Invoice number: WS-2402\nTotal due £1,200.00");
    expect(await documentText({ name: "a.pdf", bytes: encode("%PDF") })).toBe("");
    expect(await documentText({ name: "a.txt", bytes: encode("Total £5.00") })).toBe("Total £5.00");
    expect(await documentText({ name: "a.html", bytes: encode("<p>Total</p><p>£5.00</p>") })).toBe("Total\n£5.00");
  });
});

describe("matching a document to its line", () => {
  it("matches by invoice number to the line's documentReference", () => {
    expect(matchInvoice(lines, { invoiceNumber: "ws-2402", amount: 1 })).toEqual({ entryNumber: "TXN-0912", matchedBy: "invoiceNumber" });
  });

  it("matches by total and supplier within a week of the invoice's day", () => {
    expect(matchInvoice(lines, { supplier: "GitHub", amount: 45, invoiceDate: "2025-04-03" })).toEqual({
      entryNumber: "TXN-0020",
      matchedBy: "amountAndSupplier",
    });
    expect(matchInvoice(lines, { supplier: "Cloudflare Inc", amount: 24, invoiceDate: "2025-04-01" })).toEqual({
      entryNumber: "TXN-0022",
      matchedBy: "amountAndSupplier",
    });
  });

  it("names the candidates and matches none when more than one line fits", () => {
    const result = matchInvoice(lines, { supplier: "WorkSpace Ltd", amount: 1200 });
    expect(result.entryNumber).toBeUndefined();
    expect(result.candidates).toContain("TXN-0017");
    expect(result.candidates).toContain("TXN-0656");
    expect(result.candidates.length).toBeGreaterThan(10);
  });

  it("matches none when no line has the total", () => {
    expect(matchInvoice(lines, { supplier: "Acme Widgets", amount: 999.99 })).toEqual({ candidates: [] });
  });
});

describe("a folder of documents imported into the book", () => {
  it("keeps every document beside the book and attaches each one that matches a line", async () => {
    const plan = await planDocumentImport(lines, DOCUMENTS, { attachedDate: "2026-05-01" });
    expect(plan.attached.map((one) => [one.entryNumber, one.matchedBy, one.document.name])).toEqual([
      ["TXN-0912", "invoiceNumber", "workspace-march.txt"],
      ["TXN-0020", "amountAndSupplier", "2025-04-01 GitHub 45.00.pdf"],
    ]);
    expect(plan.unmatched.map((one) => [one.document.name, one.fields])).toEqual([
      ["acme-widgets 999.99.pdf", { supplier: "acme widgets", amount: 999.99 }],
    ]);
    expect(Object.keys(plan.files)).toEqual(
      DOCUMENTS.map((one) => `documents/${sha256(one.bytes).slice(0, 12)}-${one.name.replace(/[^A-Za-z0-9._-]+/g, "-")}`),
    );
    expect(plan.attached[0].document).toEqual({
      file: `documents/${sha256(DOCUMENTS[0].bytes).slice(0, 12)}-workspace-march.txt`,
      sha256: sha256(DOCUMENTS[0].bytes),
      size: DOCUMENTS[0].bytes.length,
      mediaType: "text/plain",
      name: "workspace-march.txt",
      kind: "invoice",
      attachedDate: "2026-05-01",
    });
  });

  it("attaches through the recorded edit, one history event each, and the lines stay valid", async () => {
    const plan = await planDocumentImport(lines, DOCUMENTS, { attachedDate: "2026-05-01" });
    const after = applyDocumentImport(book, lines, plan, { by: "Sam Ledger", via: "cli" });
    const listed = after.lines.filter((line) => (line[DOCUMENTS_FIELD] || []).length > 0).map((line) => line.entryNumber);
    expect(listed).toEqual(["TXN-0912", "TXN-0020"]);
    const events = after.book[HISTORY_FIELD].slice(-2);
    expect(events.map((event) => [event.op, event.by])).toEqual([
      ["attachDocument", "Sam Ledger"],
      ["attachDocument", "Sam Ledger"],
    ]);
    expect(validateLines(after.lines, after.book).valid).toBe(true);
  });

  it("does not attach a document a line already lists when the folder is read again", async () => {
    const first = await planDocumentImport(lines, DOCUMENTS, { attachedDate: "2026-05-01" });
    const after = applyDocumentImport(book, lines, first, { by: "Sam Ledger", via: "cli" });
    const again = await planDocumentImport(after.lines, DOCUMENTS, { attachedDate: "2026-05-02" });
    expect(again.attached).toEqual([]);
    expect(again.alreadyAttached.map((one) => [one.document.name, one.entryNumbers])).toEqual([
      ["workspace-march.txt", ["TXN-0912"]],
      ["2025-04-01 GitHub 45.00.pdf", ["TXN-0020"]],
    ]);
    expect(again.unmatched.map((one) => one.document.name)).toEqual(["acme-widgets 999.99.pdf"]);
  });

  it("reads a folder's files, leaving out hidden files and folders", () => {
    const dir = mkdtempSync(join(tmpdir(), "diya-gl-inbox-"));
    writeFileSync(join(dir, "b.pdf"), "B");
    writeFileSync(join(dir, "a.txt"), "A");
    writeFileSync(join(dir, ".DS_Store"), "x");
    mkdirSync(join(dir, "sub"));
    expect(readDocumentFolder(dir).map((one) => [one.name, Buffer.from(one.bytes).toString()])).toEqual([
      ["a.txt", "A"],
      ["b.pdf", "B"],
    ]);
  });
});

describe("attaching a file already kept under documents/", () => {
  const bytes = encode("%PDF-1.4 Cloudflare April");
  const file = `documents/${sha256(bytes).slice(0, 12)}-cloudflare-april.pdf`;

  it("attaches the file to the line by its entry number", () => {
    const after = attachDocumentFile(book, lines, { file, entryNumber: "TXN-0022", attachedDate: "2026-05-01" }, { [file]: bytes });
    expect(after.find((line) => line.entryNumber === "TXN-0022")[DOCUMENTS_FIELD]).toEqual([
      {
        file,
        sha256: sha256(bytes),
        size: bytes.length,
        mediaType: "application/pdf",
        name: "cloudflare-april.pdf",
        attachedDate: "2026-05-01",
      },
    ]);
  });

  it("refuses a file outside documents/, one not held, and one whose bytes are not the ones its name was given for", () => {
    expect(() => attachDocumentFile(book, lines, { file: "../secret.pdf", entryNumber: "TXN-0022" }, {})).toThrow(/under documents\//);
    expect(() => attachDocumentFile(book, lines, { file, entryNumber: "TXN-0022" }, {})).toThrow(/holds no/);
    expect(() => attachDocumentFile(book, lines, { file, entryNumber: "TXN-0022" }, { [file]: encode("other bytes") })).toThrow(/SHA-256/);
  });
});

describe("documents into the book through the MCP server", () => {
  it("import_documents reads a folder, holds every file and attaches the ones that match", async () => {
    const dir = mkdtempSync(join(tmpdir(), "diya-gl-inbox-"));
    for (const one of DOCUMENTS) writeFileSync(join(dir, one.name), one.bytes);
    const session = createSession();
    loadIntoSession(session, book, lines);
    const result = await TOOLS.import_documents.handler(session, { folder: dir, author: "Sam Ledger" });
    expect(result.attached.map((one) => one.entryNumber)).toEqual(["TXN-0020", "TXN-0912"]);
    expect(result.unmatched.map((one) => one.document.file)).toEqual([
      `documents/${sha256(DOCUMENTS[2].bytes).slice(0, 12)}-acme-widgets-999.99.pdf`,
    ]);
    expect(Object.keys(session.documents)).toHaveLength(3);
    expect(session.lines.find((line) => line.entryNumber === "TXN-0912")[DOCUMENTS_FIELD]).toHaveLength(1);

    const unmatchedFile = result.unmatched[0].document.file;
    const attached = await TOOLS.attach_document.handler(session, { file: unmatchedFile, entryNumber: "TXN-0915" });
    expect(attached.document.file).toBe(unmatchedFile);
    expect(session.lines.find((line) => line.entryNumber === "TXN-0915")[DOCUMENTS_FIELD].map((one) => one.file)).toEqual([unmatchedFile]);
    expect(session.book[HISTORY_FIELD].at(-1)).toMatchObject({ op: "attachDocument", tool: "attach_document" });
  });

  it("attach_document still takes a document's bytes as base64", async () => {
    const session = createSession();
    loadIntoSession(session, book, lines);
    const content = Buffer.from("receipt").toString("base64");
    const attached = await TOOLS.attach_document.handler(session, { entryNumber: "TXN-0022", name: "cf.txt", content });
    expect(attached.document.name).toBe("cf.txt");
    await expect(async () => TOOLS.attach_document.handler(session, { entryNumber: "TXN-0022" })).rejects.toThrow(
      /file .*or the document's name and content/,
    );
  });
});

describe("documents into a book folder through the attach command", () => {
  it("copies each document under documents/ and attaches the ones that match, recorded in the history", async () => {
    const data = mkdtempSync(join(tmpdir(), "diya-gl-book-"));
    writeFileSync(join(data, "book.toml"), canonicalBookToml(book));
    writeFileSync(join(data, "lines.jsonl"), canonicalLinesJsonl(lines, book));
    const inbox = mkdtempSync(join(tmpdir(), "diya-gl-inbox-"));
    for (const one of DOCUMENTS) writeFileSync(join(inbox, one.name), one.bytes);

    const result = await importFolderToBookDirectory({ data, folder: inbox, by: "Sam Ledger", today: "2026-05-01" });
    expect(result.attached.map((one) => one.entryNumber)).toEqual(["TXN-0020", "TXN-0912"]);
    expect(result.unmatched).toHaveLength(1);
    expect(readdirSync(join(data, "documents"))).toHaveLength(3);
    const saved = loadDiyaGlData(data);
    expect(saved.lines.filter((line) => line[DOCUMENTS_FIELD]).map((line) => line.entryNumber)).toEqual(["TXN-0912", "TXN-0020"]);
    expect(verifyDocuments(data, saved.lines)).toEqual([]);
    expect(saved.book[HISTORY_FIELD].slice(-2).map((event) => event.via)).toEqual(["cli", "cli"]);
    expect(existsSync(join(data, result.unmatched[0].document.file))).toBe(true);
    expect(readFileSync(join(data, result.attached[1].document.file), "utf8")).toBe(WORKSPACE_INVOICE);
  });
});
