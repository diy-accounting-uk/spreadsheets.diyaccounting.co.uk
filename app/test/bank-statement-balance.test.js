// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// A bank statement balance the book records at a month end: save_workbook
// writes it in the month tab's Statement Bank Balance (A3), and the tab's
// check (A4 = A2 - A3) reads 0 once the workbook recalculates.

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

describe("the April statement of the l7 current account", () => {
  let book;
  let lines;
  let currentAccount;

  beforeAll(async () => {
    ({ book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "cheese-shop", "l7")));
    const session = createSession();
    loadIntoSession(session, book, lines);
    const saved = await TOOLS.save_workbook.handler(session, { format: "zip" });
    const outer = await JSZip.loadAsync(Buffer.from(saved.base64, "base64"));
    const name = Object.keys(outer.files).find((entry) => entry.endsWith("Currentaccount.xlsx"));
    currentAccount = await outer.file(name).async("nodebuffer");
  }, 120000);

  it("the book records the statement at 30 April 2026 at its own balance that day", () => {
    const recorded = book["diya-gl:statementBalances"]["current-account"].map(({ date, balance }) => ({
      date: new Date(date).toISOString().slice(0, 10),
      balance,
    }));
    expect(recorded).toEqual([{ date: "2026-04-30", balance: bankLedgerBalance(book, lines, "current-account", "2026-04-30") }]);
  });

  it("the written Apr tab holds the balance in A3", async () => {
    const zip = await JSZip.loadAsync(currentAccount);
    const xml = await zip.file((await buildSheetMap(zip)).get("Apr")).async("string");
    expect(readCellValue(xml, "A3", await loadSharedStrings(zip))).toBe(book["diya-gl:statementBalances"]["current-account"][0].balance);
  });

  describeCalc("recalculated", () => {
    it("A2, the tab's closing balance, equals A3, and A4 reads 0", async () => {
      const results = await runSpreadsheet(currentAccount, {}, { Apr: ["A2", "A3", "A4"] });
      const balance = book["diya-gl:statementBalances"]["current-account"][0].balance;
      expect(results.Apr.A3).toBe(balance);
      expect(results.Apr.A2).toBeCloseTo(balance, 2);
      expect(results.Apr.A4).toBeCloseTo(0, 2);
    }, 600000);
  });
});
