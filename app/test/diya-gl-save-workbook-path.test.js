// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-save-workbook-path.test.js — save_workbook's path: the workbook is
// written to a new file on this computer, extract_book reads it back with the
// edit in it, a path that exists is refused and left as it was, and a product
// of several workbooks writes its package zip.

import { describe, it, expect } from "vitest";
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from "fs";
import { tmpdir } from "os";
import { resolve, dirname, join } from "path";
import { fileURLToPath } from "url";
import JSZip from "jszip";

import { TOOLS, createSession } from "../lib/mcp/diya-gl-tools.js";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const BST_XLSX = resolve(ROOT, "examples", "bst-latest", "GB_Accounts_Basic_Sole_Trader.xlsx");
const call = (session, tool, params) => TOOLS[tool].handler(session, params);

const sale = {
  sourceJournalID: "sales",
  postingDate: "2026-06-17",
  accountMainID: "sales-product-a",
  amount: 432.1,
  documentType: "invoice",
  documentReference: "PATH-TEST-1",
  detailComment: "Path test customer",
  lineItemComment: "A sale added before the save",
  paymentMethod: "bank-transfer",
};

describe("save_workbook with a path", () => {
  it("writes the workbook to a new file that extract_book reads back with the edit, and refuses a path that exists", async () => {
    const folder = mkdtempSync(join(tmpdir(), "save-workbook-path-"));
    const session = createSession();
    await call(session, "extract_book", { path: BST_XLSX });
    const entryNumber = `TXN-${String(session.lines.length + 900).padStart(4, "0")}`;
    await call(session, "edit_lines", { edits: [{ edit: "addSaleLine", params: { line: { entryNumber, ...sale } } }] });

    const target = join(folder, "accounts-edited.xlsx");
    const saved = await call(session, "save_workbook", { path: target });
    expect(saved).toMatchObject({ format: "xlsx", path: target });
    expect(saved.base64).toBeUndefined();
    expect(saved.bytes).toBe(readFileSync(target).length);

    const reader = createSession();
    const read = await call(reader, "extract_book", { path: target });
    const found = (read.lines ?? reader.lines).filter((line) => line.postingDate === "2026-06-17" && Number(line.amount) === 432.1);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ sourceJournalID: "sales", accountMainID: "sales-product-a" });

    const before = readFileSync(target);
    await expect(call(session, "save_workbook", { path: target })).rejects.toThrow(`save_workbook: ${target} exists`);
    expect(readFileSync(target)).toEqual(before);
  }, 60000);

  it("refuses an empty path, and an existing file whatever the format", async () => {
    const session = createSession();
    await call(session, "extract_book", { path: BST_XLSX });
    await expect(call(session, "save_workbook", { path: "" })).rejects.toThrow("save_workbook: path names the file to write");
    const folder = mkdtempSync(join(tmpdir(), "save-workbook-path-"));
    const blocker = join(folder, "taken.xlsx");
    writeFileSync(blocker, "open in Excel");
    await expect(call(session, "save_workbook", { path: blocker, format: "zip" })).rejects.toThrow("exists");
    expect(readFileSync(blocker, "utf8")).toBe("open in Excel");
  }, 60000);

  it("writes the package zip for a product of several workbooks", async () => {
    const folder = mkdtempSync(join(tmpdir(), "save-workbook-path-"));
    const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "cheese-shop", "l2"));
    const target = join(folder, "cheese-shop.zip");
    const saved = await call(createSession(), "save_workbook", { book, lines, path: target });
    expect(saved.format).toBe("zip");
    expect(existsSync(target)).toBe(true);
    const entries = Object.keys((await JSZip.loadAsync(readFileSync(target))).files).filter((name) => name.endsWith(".xlsx"));
    expect(entries.length).toBeGreaterThan(1);
  }, 60000);
});
