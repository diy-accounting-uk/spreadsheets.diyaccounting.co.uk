// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// new-book-period.test.js — the first day of a new book's year: for each month
// end across a leap year the books of one year end after another hold every day
// once, and a book rolled forward opens on the day after the last one ended.

import { readFileSync } from "fs";
import { dirname, resolve } from "path";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";
import { describe, expect, it } from "vitest";

import { deriveCompanyTax } from "../lib/derivations/index.js";
import { buildNewBook, periodFromYearEnd } from "../lib/diya-gl-new-book.js";
import { rollForward } from "../lib/diya-gl-roll-forward.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const ratesOf = (year) => parseTOML(readFileSync(resolve(ROOT, "app", "data", `ltd-${year}.toml`), "utf8"));
const iso = (year, month, day) => new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10);
const nextDay = (day) => iso(...day.split("-").map((part, index) => Number(part) - (index === 1 ? 1 : 0) + (index === 2 ? 1 : 0)));
const daysOf = ({ start, end }) => (Date.parse(end) - Date.parse(start)) / 86400000 + 1;

describe("the year of a new book", () => {
  const monthEnds = [2027, 2028, 2029].flatMap((year) => Array.from({ length: 12 }, (_, month) => iso(year, month + 1, 0)));

  it.each(monthEnds)("to %s opens on the first day of a month, and leaves no day out", (end) => {
    const period = periodFromYearEnd(end);
    expect(period.end).toBe(end);
    expect(period.start.slice(8)).toBe("01");
    const [year, month] = end.split("-").map(Number);
    expect(nextDay(iso(year - 1, month, 0))).toBe(period.start);
    const holdsTheLeapDay = period.start <= "2028-02-29" && end >= "2028-02-29";
    expect(daysOf(period)).toBe(holdsTheLeapDay ? 366 : 365);
  });

  it("to a day inside a month opens on the next day of the month a year before", () => {
    expect(periodFromYearEnd("2028-04-05")).toEqual({ start: "2027-04-06", end: "2028-04-05" });
    expect(periodFromYearEnd("2028-02-28")).toEqual({ start: "2027-03-01", end: "2028-02-28" });
    expect(periodFromYearEnd("2029-02-27")).toEqual({ start: "2028-02-28", end: "2029-02-27" });
  });

  it("to 29 February is taxed as twelve months", async () => {
    const book = buildNewBook({ product: "ltd", businessName: "Turner Ltd", yearEnd: "2028-02-29" }, ratesOf(2027));
    const sale = {
      entryNumber: "E-1",
      sourceJournalID: "sales",
      postingDate: "2027-03-01",
      accountMainID: "sales-product-a",
      amount: 100000,
      documentType: "invoice",
      taxCode: "OS",
      taxRate: 0,
    };
    const answer = await deriveCompanyTax(book, [sale]);
    expect(answer.accountingPeriods.map(({ start, days }) => [start, days])).toEqual([["2027-03-01", 366]]);
    expect(answer.tax).toBe(22750);
    expect(answer.workbookDifferences).toEqual([]);
  });
});

describe("a book rolled forward", () => {
  it.each([
    ["2028-02-29", "2028-03-01", "2029-02-28"],
    ["2027-02-28", "2027-03-01", "2028-02-28"],
    ["2027-03-31", "2027-04-01", "2028-03-31"],
  ])("from the year to %s opens on %s", (yearEnd, start, end) => {
    const [year, month] = yearEnd.split("-").map(Number);
    const book = buildNewBook({ product: "ltd", businessName: "Turner Ltd", yearEnd }, ratesOf(month < 4 ? year - 1 : year));
    const { documentInfo } = rollForward(book, [], ratesOf(2027)).book;
    expect([documentInfo.periodCoveredStart, documentInfo.periodCoveredEnd]).toEqual([start, end]);
  });

  it("from 28 February of a leap year keeps the 29th in the next year", () => {
    const book = buildNewBook({ product: "ltd", businessName: "Turner Ltd", yearEnd: "2028-02-28" }, ratesOf(2027));
    expect(rollForward(book, [], ratesOf(2027)).book.documentInfo.periodCoveredStart).toBe("2028-02-29");
  });
});
