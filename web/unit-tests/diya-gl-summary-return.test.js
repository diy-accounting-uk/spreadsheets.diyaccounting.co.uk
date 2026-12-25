// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/diya-gl-summary-return.test.js
//
// The way back from Submit's VAT form: submit-handoff.js reads ?return=vat&from=&to= and names
// the period in words; summary-entry.js reads a book's summary lines for the period back into
// the quick entry's rows, and the rows saved again replace those lines in the same book. Both are
// classic browser scripts, run here in a bare context the way the page runs them.

import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createContext, runInContext } from "node:vm";

let handoff;
let summary;

beforeAll(() => {
  const context = createContext({ TextEncoder, btoa, URLSearchParams });
  context.window = context;
  for (const name of ["submit-handoff.js", "summary-entry.js"]) {
    const file = resolve(process.cwd(), "web/diya-gl.co.uk/public", name);
    runInContext(readFileSync(file, "utf8"), context, { filename: file });
  }
  handoff = context.DiyaGlSubmitHandoff;
  summary = context.DiyaGlSummaryEntry;
});

const PERIOD = { from: "2026-07-01", to: "2026-09-30" };
const GB = { trade: "gb", euCosts: "goods" };

function plain(value) {
  return JSON.parse(JSON.stringify(value));
}

function rowsOf(figures) {
  const entries = {};
  for (const row of ["uk-sales", "eu-sales", "uk-costs", "eu-costs"]) {
    const [net, vat] = figures[row] || ["", ""];
    entries[row] = { net, vat };
  }
  return entries;
}

describe("the return link from Submit's VAT form", () => {
  it("reads return=vat with a real period", () => {
    expect(plain(handoff.returnFromParams("?return=vat&from=2026-07-01&to=2026-09-30"))).toEqual({
      kind: "vat",
      from: "2026-07-01",
      to: "2026-09-30",
    });
    expect(plain(handoff.returnFromParams("?summary=vat&from=2026-07-01&to=2026-09-30&return=vat"))).toEqual({
      kind: "vat",
      from: "2026-07-01",
      to: "2026-09-30",
    });
  });

  it("reads return=vat beside open=<bookId>, the link to a book kept only in this browser", () => {
    expect(plain(handoff.returnFromParams("?open=Ab3dEf7hIj&return=vat&from=2026-07-01&to=2026-09-30"))).toEqual({
      kind: "vat",
      from: "2026-07-01",
      to: "2026-09-30",
    });
    expect(handoff.returnFromParams("?open=Ab3dEf7hIj")).toBeNull();
  });

  it("reads nothing without return=vat, or without a real period", () => {
    for (const search of [
      "",
      "?from=2026-07-01&to=2026-09-30",
      "?return=itsa&from=2026-07-01&to=2026-09-30",
      "?return=vat",
      "?return=vat&from=2026-07-01",
      "?return=vat&from=2026-09-30&to=2026-07-01",
      "?return=vat&from=2026-02-30&to=2026-03-31",
      "?return=vat&from=1%20July&to=2026-09-30",
    ]) {
      expect(handoff.returnFromParams(search), search).toBeNull();
    }
  });

  it("names the period in words, with the first year only when the years differ", () => {
    expect(handoff.periodInWords("2026-07-01", "2026-09-30")).toBe("1 July to 30 September 2026");
    expect(handoff.periodInWords("2025-12-01", "2026-02-28")).toBe("1 December 2025 to 28 February 2026");
  });
});

describe("a book's summary lines read back into the quick entry", () => {
  const FIGURES = {
    "uk-sales": ["19892.00", "3978.40"],
    "eu-sales": ["1200.00", ""],
    "uk-costs": ["5495.40", "1023.08"],
    "eu-costs": ["1200.00", "240.00"],
  };

  // A book with an earlier quarter's totals, one invoice line in this quarter, and this quarter's totals.
  function bookLines(product, place, figures) {
    const earlier = summary.linesFromRows(
      rowsOf({ "uk-sales": ["500.00", "100.00"] }),
      GB,
      { from: "2026-04-01", to: "2026-06-30" },
      product,
      [],
    );
    const invoice = {
      entryNumber: "S-0001",
      sourceJournalID: "sales",
      postingDate: "2026-08-12",
      accountMainID: "sales-product-a",
      amount: 120,
      taxCode: "S",
      taxAmount: 20,
    };
    const before = earlier.lines.concat([invoice]);
    const quarter = summary.linesFromRows(rowsOf(figures), place, PERIOD, product, before);
    expect(quarter.errors).toHaveLength(0);
    return { before, lines: before.concat(quarter.lines) };
  }

  it("fills each row's net and VAT, and leaves the other lines to the book", () => {
    for (const product of ["se", "ltd"]) {
      const { before, lines } = bookLines(product, GB, FIGURES);
      const read = plain(summary.summaryFromLines(lines, PERIOD, product));
      expect(read.entries).toEqual(rowsOf({ ...FIGURES, "eu-sales": ["1200.00", ""] }));
      expect(read.place).toEqual(GB);
      expect(read.found).toBe(4);
      expect(read.others).toEqual(plain(before));
    }
  });

  it("reads where the business trades from the lines' VAT treatment", () => {
    const ni = { trade: "ni", euCosts: "goods" };
    expect(plain(summary.summaryFromLines(bookLines("se", ni, FIGURES).lines, PERIOD, "se").place)).toEqual(ni);
    const services = { trade: "gb", euCosts: "services" };
    expect(plain(summary.summaryFromLines(bookLines("se", services, FIGURES).lines, PERIOD, "se").place)).toEqual(services);
  });

  it("finds nothing in a period with no summary lines", () => {
    const { lines } = bookLines("se", GB, FIGURES);
    const read = summary.summaryFromLines(lines, { from: "2026-10-01", to: "2026-12-31" }, "se");
    expect(read.found).toBe(0);
    expect(plain(read.entries)).toEqual(rowsOf({}));
    expect(read.others).toHaveLength(lines.length);
  });

  it("a changed total saved again replaces the period's summary lines, and the book holds no second copy", () => {
    const { before, lines } = bookLines("se", GB, FIGURES);
    const read = summary.summaryFromLines(lines, PERIOD, "se");
    const entries = plain(read.entries);
    entries["uk-sales"] = { net: "20000.00", vat: "4000.00" };
    const saved = summary.linesFromRows(entries, read.place, PERIOD, "se", read.others);
    expect(saved.errors).toHaveLength(0);
    const book = read.others.concat(saved.lines);

    const summaryLines = book.filter((line) => line["diya-gl:summary"] === true && line.postingDate === PERIOD.to);
    expect(summaryLines).toHaveLength(4);
    const ukSales = summaryLines.filter((line) => line.accountMainID === "sales-product-a");
    expect(plain(ukSales.map((line) => [line.amount, line.taxAmount]))).toEqual([[24000, 4000]]);
    expect(plain(book.slice(0, before.length))).toEqual(plain(before));
    expect(new Set(book.map((line) => line.entryNumber)).size).toBe(book.length);
    expect(plain(summary.summaryFromLines(book, PERIOD, "se").entries)).toEqual(
      rowsOf({ ...FIGURES, "uk-sales": ["20000.00", "4000.00"], "eu-sales": ["1200.00", ""] }),
    );
  });
});

describe("a period the site cannot work out", () => {
  const COVERED = { first: 2020, last: 2027 };
  const noRates = (product, year) => `no rates: ${product} ${year}`;
  const refusal = (product, from, to, covered = COVERED) => plain(summary.periodRefusal(product, { from, to }, covered, noRates));

  it("takes every quarter that ends on a month end inside the years the site covers", () => {
    expect(refusal("se", "2020-02-01", "2020-04-30")).toBeNull();
    expect(refusal("se", "2023-12-01", "2024-02-29")).toBeNull();
    expect(refusal("se", "2028-01-01", "2028-03-31")).toBeNull();
    expect(refusal("ltd", "2028-01-01", "2028-03-31")).toBeNull();
    expect(refusal("se", "2035-01-01", "2035-03-31", null)).toBeNull();
  });

  it("offers the quarters on each side of a day that is not a month end", () => {
    expect(refusal("se", "2026-04-01", "2026-07-06")).toEqual({
      id: "summary-not-month-end",
      reason: "This page works out VAT periods that end on the last day of a month, and 6 July 2026 is not one.",
      quarters: [
        { from: "2026-04-01", to: "2026-06-30" },
        { from: "2026-05-01", to: "2026-07-31" },
      ],
      own: "If your VAT period does end on 6 July 2026",
    });
    expect(refusal("se", "2027-10-07", "2028-01-06").quarters).toEqual([
      { from: "2027-10-01", to: "2027-12-31" },
      { from: "2027-11-01", to: "2028-01-31" },
    ]);
  });

  it("offers the quarter that ends the same day for a period that is not three months", () => {
    expect(refusal("se", "2026-04-02", "2026-06-30")).toEqual({
      id: "summary-not-three-months",
      reason: "This page works out VAT periods of three whole months, and 2 April 2026 to 30 June 2026 is not one.",
      quarters: [{ from: "2026-04-01", to: "2026-06-30" }],
      own: "If your VAT period does run from 2 April 2026 to 30 June 2026",
    });
    for (const from of ["2026-06-01", "2026-03-01", "2025-07-01"]) {
      expect(refusal("ltd", from, "2026-06-30").quarters).toEqual([{ from: "2026-04-01", to: "2026-06-30" }]);
    }
  });

  it("offers no quarter that the site has no rates for", () => {
    expect(refusal("se", "2020-01-07", "2020-04-06").quarters).toEqual([{ from: "2020-02-01", to: "2020-04-30" }]);
    expect(refusal("se", "2028-01-06", "2028-04-05").quarters).toEqual([{ from: "2028-01-01", to: "2028-03-31" }]);
  });

  it("names the year a late period falls in", () => {
    expect(refusal("se", "2028-02-01", "2028-04-30")).toEqual({ id: "summary-too-late", reason: "no rates: se 2028", quarters: null });
    expect(refusal("se", "2029-01-01", "2029-03-31").reason).toBe("no rates: se 2028");
    expect(refusal("ltd", "2028-02-01", "2028-04-30").reason).toBe("no rates: ltd 2028");
    expect(refusal("ltd", "2017-04-01", "2017-06-30").id).toBe("summary-too-early");
  });
});
