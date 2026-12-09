// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// mcp-partnership.test.js — the MCP server over a partnership book:
// edit_lines runs setPartners as a book edit and records it in the history,
// and new_book's input names the business structure.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { createMethods } from "../lib/mcp/server.js";
import { createSession, loadIntoSession } from "../lib/mcp/diya-gl-tools.js";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "brickwork-pro", "se-nonvat"));
const partnership = { ...book, entityInformation: { ...book.entityInformation, "diya-gl:businessStructure": "partnership" } };
const PARTNERS = [
  { partnerID: "P1", name: "Ada Mason", profitShare: 60 },
  { partnerID: "P2", name: "Ben Slater", profitShare: 40 },
];

describe("diya-gl MCP: the partners register", () => {
  it("edit_lines runs setPartners as a book edit: the book carries the register, the lines are unchanged", async () => {
    const session = createSession();
    loadIntoSession(session, partnership, lines);
    const methods = createMethods(session);
    const response = await methods["tools/call"]({
      name: "edit_lines",
      arguments: { edits: [{ edit: "setPartners", params: { partners: PARTNERS } }] },
    });
    const result = response.structuredContent;
    expect(result.book.partners).toEqual(PARTNERS);
    expect(result.lines).toEqual(lines);
    expect(session.book.partners).toEqual(PARTNERS);
    expect(result.book["diya-gl:history"]).toEqual([
      expect.objectContaining({ seq: 1, op: "setPartners", book: [{ path: "/partners", after: PARTNERS }] }),
    ]);
  });

  it("edit_lines names the refusal on a sole trader's book and leaves the session as it was", async () => {
    const session = createSession();
    loadIntoSession(session, book, lines);
    const methods = createMethods(session);
    await expect(
      methods["tools/call"]({ name: "edit_lines", arguments: { edits: [{ edit: "setPartners", params: { partners: PARTNERS } }] } }),
    ).rejects.toThrow(/^edits\[0\] "setPartners": setPartners refuses a sole trader's book/);
    expect(session.book).toBe(book);
  });

  it("lists setPartners among the edits and businessStructure in new_book's input", async () => {
    const { tools } = await createMethods()["tools/list"]();
    const editLines = tools.find((tool) => tool.name === "edit_lines");
    expect(editLines.inputSchema.properties.edits.items.properties.edit.enum).toContain("setPartners");
    const newBook = tools.find((tool) => tool.name === "new_book");
    expect(newBook.inputSchema.properties.businessStructure.enum).toEqual(["soleTrader", "partnership", "llp"]);
    expect(newBook.inputSchema.required).not.toContain("businessStructure");
  });
});
