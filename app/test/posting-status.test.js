// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// posting-status.test.js — a proposed or cancelled line stays in the book and
// leaves every total: the report and the trial balance read as if the line
// were not there, and the trial balance lists it apart.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { isPosted, postedLines } from "../lib/posting-status.js";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { trialBalance } from "../lib/book-queries.js";
import { buildFileReportDocument } from "../bin/export.js";
import { productModule } from "../lib/products.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd", "full"));
const sale = lines.find(
  (line) =>
    line.sourceJournalID === "sales" &&
    line.accountMainID === "sales-product-a" &&
    line.documentType === "invoice" &&
    line["diya-gl:vatPeriodEnd"] === undefined,
);

const valueOf = (someLines, key) =>
  buildFileReportDocument(book, someLines, "ltd", productModule("ltd")).values.find((entry) => entry.key === key).value;
const TURNOVER = "section/profit-loss-account/sales-turnover";

describe("isPosted", () => {
  it("takes a line with no status or marked posted, and leaves out a proposed or cancelled one", () => {
    expect([{}, { postingStatus: "posted" }, { postingStatus: "proposed" }, { postingStatus: "cancelled" }].map(isPosted)).toEqual([
      true,
      true,
      false,
      false,
    ]);
    const kept = [{ postingStatus: "posted" }];
    expect(postedLines(kept)).toBe(kept);
  });
});

describe("a Company book with one cancelled sale", () => {
  const cancelled = lines.map((line) => (line === sale ? { ...line, postingStatus: "cancelled" } : line));
  const without = lines.filter((line) => line !== sale);

  it("reports turnover less the sale's net amount, as the book without the sale does", () => {
    expect(valueOf(cancelled, TURNOVER)).toBe(valueOf(without, TURNOVER));
    expect(valueOf(lines, TURNOVER) - valueOf(cancelled, TURNOVER)).toBeCloseTo(sale.amount / (1 + sale.taxRate), 2);
  });

  it("lists the sale apart in the trial balance and totals the rest", () => {
    const balance = trialBalance(book, cancelled);
    expect(balance.apart).toContainEqual(
      expect.objectContaining({ entryNumber: sale.entryNumber, reason: "A cancelled line: only posted lines are totalled" }),
    );
    expect(balance.accounts).toEqual(trialBalance(book, without).accounts);
  });
});
