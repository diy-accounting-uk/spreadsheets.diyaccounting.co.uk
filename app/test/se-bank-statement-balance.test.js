// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// A bank statement balance a Self Employed book records at a month end:
// save_workbook writes it in the Bank.xlsx month tab's Statement Bank Balance
// (A3), and the tab's check (A4 = A2 - A3) reads 0 once the workbook
// recalculates.

import { describe, it, expect, beforeAll } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import JSZip from "jszip";

import { TOOLS, createSession, loadIntoSession } from "../lib/mcp/diya-gl-tools.js";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { buildSheetMap, loadSharedStrings, readCellValue } from "../lib/xlsx-parts.js";
import { bankLedgerBalance } from "../lib/diya-gl-reconcile.js";
import { hasLibreOffice, runSpreadsheet } from "../lib/spreadsheet-runner.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const describeCalc = hasLibreOffice() ? describe : describe.skip;

async function writtenBank(book, lines) {
  const session = createSession();
  loadIntoSession(session, book, lines);
  const saved = await TOOLS.save_workbook.handler(session, { format: "zip" });
  const outer = await JSZip.loadAsync(Buffer.from(saved.base64, "base64"));
  const name = Object.keys(outer.files).find((entry) => entry.endsWith("Bank.xlsx"));
  return outer.file(name).async("nodebuffer");
}

describe("an April statement on the l2 Self Employed bank account", () => {
  let book;
  let balance;
  let bank;

  beforeAll(async () => {
    const loaded = loadDiyaGlData(resolve(ROOT, "examples", "cheese-shop", "l2"));
    const statementDay = `${new Date(loaded.book.documentInfo.periodCoveredStart).getUTCFullYear()}-04-30`;
    balance = bankLedgerBalance(loaded.book, loaded.lines, "current-account", statementDay);
    book = { ...loaded.book, "diya-gl:statementBalances": { "current-account": [{ date: statementDay, balance }] } };
    bank = await writtenBank(book, loaded.lines);
  }, 120000);

  it("the written Apr tab holds the balance in A3", async () => {
    const zip = await JSZip.loadAsync(bank);
    const xml = await zip.file((await buildSheetMap(zip)).get("Apr")).async("string");
    expect(balance).not.toBe(0);
    expect(readCellValue(xml, "A3", await loadSharedStrings(zip))).toBe(balance);
  });

  describeCalc("recalculated", () => {
    it("A2, the tab's closing balance, equals A3, and A4 reads 0", async () => {
      const results = await runSpreadsheet(bank, {}, { Apr: ["A2", "A3", "A4"] });
      expect(results.Apr.A3).toBe(balance);
      expect(results.Apr.A2).toBeCloseTo(balance, 2);
      expect(results.Apr.A4).toBeCloseTo(0, 2);
    }, 600000);

    it("a statement a penny over the book leaves A4 at -0.01", async () => {
      const results = await runSpreadsheet(bank, { Apr: { A3: balance + 0.01 } }, { Apr: ["A4"] });
      expect(results.Apr.A4).toBeCloseTo(-0.01, 2);
    }, 600000);
  });
});
