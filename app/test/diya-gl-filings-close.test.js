// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-filings-close.test.js — a period close locks the lines dated in it
// as a filing does, and a reopen takes the lock off: an edit or an addition
// in a closed period is refused and names the close, a reversal is dated on
// the first open day, a close needs a reason and lies inside the book's
// period with no overlap, and the book with a close still validates.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { validateBook } from "../lib/diya-gl-schema.js";
import {
  closePeriod,
  reopenPeriod,
  periodClosesOf,
  locksOf,
  lockingFiling,
  firstOpenDayFor,
  describeFiling,
  LockedPeriodError,
} from "../lib/diya-gl-filings.js";
import { addSaleLine, changeLineAmount, reverseEntry } from "../lib/diya-gl-edits.js";
import * as engine from "../lib/diya-gl-engine.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "brickwork-pro", "ltd-vat"));
const Q1 = { periodStart: "2025-04-01", periodEnd: "2025-06-30", closedDate: "2025-07-20", reason: "Quarter reviewed" };
const closed = closePeriod(book, lines, Q1);
const april = lines.find((line) => line.entryNumber === "TXN-0014");

describe("closePeriod", () => {
  it("appends the close and leaves a book that validates", () => {
    expect(closed["diya-gl:periodCloses"]).toEqual([Q1]);
    expect(validateBook(closed).valid).toBe(true);
    expect(book["diya-gl:periodCloses"]).toBeUndefined();
    expect(periodClosesOf(closed)).toEqual([Q1]);
    expect(locksOf(closed)).toContainEqual({ kind: "close", ...Q1 });
  });

  it("locks a line dated in the period, naming the close", () => {
    expect(lockingFiling(book, april)).toBeUndefined();
    expect(lockingFiling(closed, april)).toMatchObject({ kind: "close", periodEnd: "2025-06-30" });
    expect(describeFiling({ kind: "close", ...Q1 })).toContain("period close");
    let error;
    try {
      changeLineAmount(closed, lines, { entryNumber: "TXN-0014", newAmount: 1 });
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(LockedPeriodError);
    expect(error.message).toMatch(/period close for 2025-04-01 to 2025-06-30.*Quarter reviewed/);
    expect(error.openDay).toBe("2025-07-01");
  });

  it("refuses a line added in the period and allows one after it", () => {
    const line = { ...april, entryNumber: "TXN-9001", documentReference: "INV-9001" };
    expect(() => addSaleLine(closed, lines, { line })).toThrow(/period locked by the period close/);
    expect(addSaleLine(closed, lines, { line: { ...line, postingDate: "2025-07-01" } })).toHaveLength(lines.length + 1);
  });

  it("gives the day after the close as the first open day, which a reversal may take", () => {
    expect(firstOpenDayFor(book, april)).toBeNull();
    expect(firstOpenDayFor(closed, april)).toBe("2025-07-01");
    const reversed = reverseEntry(closed, lines, { entryNumber: "TXN-0014", reason: "Raised twice", postingDate: "2025-07-01" });
    expect(reversed.at(-1)).toMatchObject({ "diya-gl:reversesEntry": "TXN-0014", "postingDate": "2025-07-01" });
  });

  it("refuses a period that overlaps a current close", () => {
    expect(() => closePeriod(closed, lines, { ...Q1, periodStart: "2025-06-01", periodEnd: "2025-07-31" })).toThrow(
      /overlaps the period close/,
    );
  });

  it("refuses a period outside the book's own", () => {
    expect(() => closePeriod(book, lines, { ...Q1, periodStart: "2025-03-01" })).toThrow(/outside the book's period/);
    expect(() => closePeriod(book, lines, { ...Q1, periodEnd: "2026-04-30" })).toThrow(/outside the book's period/);
  });

  it("refuses no reason, a bad date and a period that ends before it starts", () => {
    expect(() => closePeriod(book, lines, { ...Q1, reason: "" })).toThrow("closePeriod needs a reason");
    expect(() => closePeriod(book, lines, { ...Q1, periodEnd: "2025-06-31" })).toThrow(/expects periodEnd as YYYY-MM-DD/);
    expect(() => closePeriod(book, lines, { ...Q1, closedDate: "20 July" })).toThrow(/expects closedDate/);
    expect(() => closePeriod(book, lines, { ...Q1, periodEnd: "2025-03-31", periodStart: "2025-04-01" })).toThrow(
      /ends .* before it starts/,
    );
  });
});

describe("reopenPeriod", () => {
  it("removes the close, and the line can be edited again", () => {
    const reopened = reopenPeriod(closed, lines, { periodStart: Q1.periodStart, periodEnd: Q1.periodEnd, reason: "Late invoice found" });
    expect(reopened["diya-gl:periodCloses"]).toBeUndefined();
    expect(lockingFiling(reopened, april)).toBeUndefined();
    expect(
      changeLineAmount(reopened, lines, { entryNumber: "TXN-0014", newAmount: 8200 }).find((line) => line.entryNumber === "TXN-0014")
        .amount,
    ).toBe(8200);
  });

  it("keeps the other closes", () => {
    const Q2 = { periodStart: "2025-07-01", periodEnd: "2025-09-30", closedDate: "2025-10-20", reason: "Quarter reviewed" };
    const both = closePeriod(closed, lines, Q2);
    expect(reopenPeriod(both, lines, { ...Q1, reason: "Late invoice found" })["diya-gl:periodCloses"]).toEqual([Q2]);
  });

  it("refuses no reason and a period the book holds no close for", () => {
    expect(() => reopenPeriod(closed, lines, { periodStart: Q1.periodStart, periodEnd: Q1.periodEnd })).toThrow(
      "reopenPeriod needs a reason",
    );
    expect(() => reopenPeriod(closed, lines, { periodStart: "2025-07-01", periodEnd: "2025-09-30", reason: "x" })).toThrow(
      /holds no close/,
    );
  });
});

describe("the engine", () => {
  it("exports the close and reopen edits", () => {
    expect(engine.closePeriod).toBe(closePeriod);
    expect(engine.reopenPeriod).toBe(reopenPeriod);
    expect(engine.periodClosesOf).toBe(periodClosesOf);
    expect(engine.locksOf).toBe(locksOf);
  });
});
