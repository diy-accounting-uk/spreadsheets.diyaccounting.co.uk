// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// A month-end bank statement balance survives a round trip: save_workbook
// writes it in the month tab's A3, and extract_book reads it back into the
// book's diya-gl:statementBalances with the same account, day and balance.

import { describe, it, expect } from "vitest";
import { mkdtempSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join, resolve, dirname } from "path";
import { fileURLToPath } from "url";

import { TOOLS, createSession, loadIntoSession } from "../lib/mcp/diya-gl-tools.js";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { bankLedgerBalance } from "../lib/diya-gl-reconcile.js";
import { isoDay } from "../lib/diya-gl-filings.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

async function roundTrip(book, lines, name) {
  const session = createSession();
  loadIntoSession(session, book, lines);
  const saved = await TOOLS.save_workbook.handler(session, { format: "zip" });
  const zipPath = join(mkdtempSync(join(tmpdir(), "statement-roundtrip-")), `${name}.zip`);
  writeFileSync(zipPath, Buffer.from(saved.base64, "base64"));
  const extractSession = createSession();
  await TOOLS.extract_book.handler(extractSession, { path: zipPath });
  return extractSession.book["diya-gl:statementBalances"];
}

const recorded = (book) =>
  Object.fromEntries(
    Object.entries(book["diya-gl:statementBalances"]).map(([account, entries]) => [
      account,
      entries.map(({ date, balance }) => ({ date: isoDay(date), balance })),
    ]),
  );

describe("a statement balance through save_workbook and extract_book", () => {
  it("the l7 Company book's 30 April current account statement comes back", async () => {
    const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "cheese-shop", "l7"));
    expect(await roundTrip(book, lines, "cheese-shop-l7")).toEqual(recorded(book));
  }, 180000);

  it("an l2 Self Employed bank statement and cash count come back under their own accounts", async () => {
    const loaded = loadDiyaGlData(resolve(ROOT, "examples", "cheese-shop", "l2"));
    const year = new Date(loaded.book.documentInfo.periodCoveredStart).getUTCFullYear();
    const statements = {
      "current-account": [
        { date: `${year}-04-30`, balance: bankLedgerBalance(loaded.book, loaded.lines, "current-account", `${year}-04-30`) },
      ],
      "cash-account": [{ date: `${year}-09-30`, balance: 12.5 }],
    };
    const book = { ...loaded.book, "diya-gl:statementBalances": statements };
    expect(await roundTrip(book, loaded.lines, "cheese-shop-l2")).toEqual(statements);
  }, 180000);
});
