// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/diya-gl-summary-entry-itsa.test.js
//
// The Income Tax quick entry's rows: each one reaches the figure of the quarterly update that it
// names, in each of the three products; its totals read back into the same rows; and a VAT
// registered book's VAT return takes nothing from them. Both files are classic browser scripts, run
// here in a bare context the way the page runs them.

import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createContext, runInContext } from "node:vm";
import {
  buildNewBook,
  deriveItsaQuarterlyUpdate,
  deriveVatReturn,
  quarterlyUpdateTaxYears,
  validateBook,
  validateLines,
  withAccountsInKeyOrder,
} from "../../app/lib/diya-gl-engine.js";
import { ACCOUNT_CODES, chartOfBook } from "../../app/lib/account-codes.js";
import { propertyAccount } from "../../app/lib/property-accounts.js";
import singleFileMapping from "../../app/data/hmrc/sa103-single-file-mapping.json" with { type: "json" };

let entry;
let summary;

beforeAll(() => {
  const context = createContext({ TextEncoder, URLSearchParams });
  context.window = context;
  for (const name of ["submit-handoff.js", "summary-entry.js", "summary-entry-itsa.js"]) {
    const file = resolve(process.cwd(), "web/diya-gl.co.uk/public", name);
    runInContext(readFileSync(file, "utf8"), context, { filename: file });
  }
  entry = context.DiyaGlSummaryEntryItsa;
  summary = context.DiyaGlSummaryEntry;
});

const plain = (value) => JSON.parse(JSON.stringify(value));
const PERIOD = { kind: "itsa-quarterly", taxYear: "2026-27", to: "2026-10-05" };
const newBook = (product, more = {}) => buildNewBook({ product, businessName: "Priya Shah Photography", yearEnd: "2027-04-05", ...more });
const at = (period, path) => path.split(".").reduce((node, part) => node?.[part], period);

// A different amount for each row and quarter, so that a row in the wrong place shows.
function distinctEntries(product) {
  const entries = entry.blankEntries(product);
  entry.ROWS[product].forEach((row, index) => {
    entries[row.id] = { 0: String(100 + index) + ".10", 1: String(1000 + index) };
  });
  return entries;
}

function writtenLines(product, book, entries = distinctEntries(product), band = "full", existing = []) {
  const built = entry.linesFromRows(entry.rowsOf(product, band), entries, entry.columnsOf(PERIOD), book, existing);
  expect(plain(built.errors)).toEqual([]);
  return plain(built.lines);
}

describe("the address of the Income Tax quick entry", () => {
  const manifest = { id: "bst", submitActivities: ["itsa-quarterly"] };

  it("reads the tax year and the quarter's last day", () => {
    expect(plain(summary.parseParams("?summary=itsa-quarterly&taxYear=2026-27&to=2026-07-05", manifest))).toEqual({
      kind: "itsa-quarterly",
      taxYear: "2026-27",
      to: "2026-07-05",
    });
  });

  it("says what a link without a real tax year or day needs", () => {
    for (const query of ["", "&taxYear=2026-27", "&taxYear=2026-28&to=2026-07-05", "&taxYear=2026-27&to=2026-02-30", "&to=2026-07-05"]) {
      expect(summary.parseParams(`?summary=itsa-quarterly${query}`, manifest).error, query).toMatch(/needs taxYear= and to=/);
    }
  });

  it("is no quick entry of a product that files no quarterly update, and VAT is none of a Basic Sole Trader's", () => {
    const company = { id: "ltd", submitActivities: ["vat"], vatQuickEntry: true };
    expect(summary.parseParams("?summary=itsa-quarterly&taxYear=2026-27&to=2026-07-05", company).error).toContain(
      "VAT quarter totals only",
    );
    expect(summary.parseParams("?summary=vat&from=2026-04-01&to=2026-06-30", manifest)).toBeNull();
    expect(summary.parseParams("?view=year", manifest)).toBeNull();
  });
});

describe("a quarter the page cannot work out", () => {
  const refusal = (taxYear, to) => plain(entry.refusalOf({ taxYear, to }, quarterlyUpdateTaxYears()));

  it("takes the four quarters of each tax year that HMRC's fields are known for", () => {
    for (const to of ["2026-07-05", "2026-10-05", "2027-01-05", "2027-04-05"]) expect(refusal("2026-27", to), to).toBeNull();
  });

  it("offers the year's four quarters for another day", () => {
    const refused = refusal("2026-27", "2026-06-30");
    expect(refused.id).toBe("summary-not-a-quarter");
    expect(refused.reason).toContain("30 June 2026 is not one of them");
    expect(refused.quarters.map((quarter) => quarter.to)).toEqual(["2026-07-05", "2026-10-05", "2027-01-05", "2027-04-05"]);
  });

  it("names the years it has for one that it does not", () => {
    expect(refusal("2020-21", "2020-07-05")).toMatchObject({ id: "summary-no-tax-year", quarters: null });
    expect(refusal("2020-21", "2020-07-05").advice).toContain("spreadsheet");
    expect(refusal("2040-41", "2040-07-05").advice).toBe("Come back when the page has that year.");
  });
});

describe("the rows", () => {
  it("are the expense and income figures that each single-file product files, once each", () => {
    for (const product of ["bst", "taxi"]) {
      const filed = singleFileMapping.products[product].quarterly
        .filter(({ chart }) => !chart)
        .map((one) => one.field)
        .sort();
      expect(plain(entry.ROWS[product].map((row) => row.field)).sort(), product).toEqual(filed);
    }
  });

  for (const product of ["se", "bst", "taxi"]) {
    it(`${product}: each row's totals reach the figure it names, for the quarter and for the year so far`, async () => {
      const book = newBook(product);
      const lines = writtenLines(product, book);
      expect(validateLines(lines, book)).toEqual({ valid: true, errors: [] });
      expect(lines.every((line) => line["diya-gl:summary"] === true)).toBe(true);
      const { periods } = await deriveItsaQuarterlyUpdate(book, lines);
      entry.ROWS[product].forEach((row, index) => {
        expect(at(periods[0], row.field), `${row.id}, first quarter`).toBeCloseTo(100.1 + index, 2);
        expect(at(periods[1], row.field), `${row.id}, two quarters`).toBeCloseTo(1100.1 + 2 * index, 2);
      });
    });

    it(`${product}: the two-row form writes Income and Expenses, a line for each quarter`, async () => {
      const book = newBook(product);
      const entries = { income: { 0: "14250.00", 1: "9000" }, expenses: { 0: "2542.97" } };
      const lines = writtenLines(product, book, entries, "total");
      expect(lines.map((line) => [line.detailComment, line.amount, line.postingDate])).toEqual([
        ["Income, 6 April to 5 July 2026", 14250, "2026-07-05"],
        ["Income, 6 July to 5 October 2026", 9000, "2026-10-05"],
        ["Expenses, 6 April to 5 July 2026", 2542.97, "2026-07-05"],
      ]);
      const { periods } = await deriveItsaQuarterlyUpdate(book, lines);
      expect(periods[0].periodIncome.turnover - periods[0].periodExpenses.otherExpenses).toBeCloseTo(11707.03, 2);
    });

    it(`${product}: the totals read back into the same rows, and the book's own lines stay out of them`, () => {
      const book = newBook(product);
      const invoice = {
        entryNumber: "S-1",
        sourceJournalID: "sales",
        accountMainID: product === "taxi" ? "fares" : "sales-product-a",
        amount: 50,
        postingDate: "2026-07-05",
        taxCode: "NA",
        documentType: "invoice",
      };
      const lines = [invoice, ...writtenLines(product, book, undefined, "full", [invoice])];
      const read = plain(entry.totalsFromLines(lines, entry.columnsOf(PERIOD), product, book));
      expect(read.others).toEqual([invoice]);
      const expected = distinctEntries(product);
      for (const row of entry.ROWS[product]) {
        expect(read.entries[row.id], row.id).toEqual({ 0: expected[row.id][0], 1: `${expected[row.id][1]}.00` });
      }
    });
  }

  it("a VAT registered book takes the totals as they are typed, and its VAT return takes none of them", async () => {
    const book = newBook("se", { vatRegistered: true });
    const lines = writtenLines("se", book);
    const { periods } = await deriveItsaQuarterlyUpdate(book, lines);
    entry.ROWS.se.forEach((row, index) => expect(at(periods[0], row.field), row.id).toBeCloseTo(100.1 + index, 2));
    const vat = await deriveVatReturn(book, lines, { periodStart: "2026-07-01", periodEnd: "2026-09-30" });
    expect(Object.values(vat.boxes).every((box) => box === 0)).toBe(true);
  });

  it("the VAT quick entry's totals are the book's own lines here", () => {
    const book = newBook("se", { vatRegistered: true });
    const vat = plain(
      summary.linesFromRows(
        { "uk-sales": { net: "1000", vat: "200" } },
        { trade: "gb", euCosts: "goods" },
        { from: "2026-04-01", to: "2026-06-30" },
        "se",
        [],
      ).lines,
    );
    const read = plain(entry.totalsFromLines(vat, entry.columnsOf(PERIOD), "se", book));
    expect(read.others).toEqual(vat);
  });

  it("a book whose year ends on 31 March dates the last quarter's totals that day", () => {
    const book = buildNewBook({ product: "bst", businessName: "A", yearEnd: "2027-03-31" });
    const columns = entry.columnsOf({ taxYear: "2026-27", to: "2027-04-05" });
    const built = entry.linesFromRows(entry.rowsOf("bst", "total"), { income: { 3: "10" }, expenses: {} }, columns, book, []);
    expect(built.lines[0].postingDate).toBe("2027-03-31");
    expect(plain(entry.totalsFromLines(plain(built.lines), columns, "bst", book).entries.sales)).toEqual({ 3: "10.00" });
  });

  it("names an amount that is not money, and a line dated outside the quarters", () => {
    const entries = {
      income: { 0: "12x" },
      expenses: { split: true, items: [{ date: "2026-10-06", reference: "", amount: "5" }] },
    };
    const built = entry.linesFromRows(entry.rowsOf("bst", "total"), entries, entry.columnsOf(PERIOD), newBook("bst"), []);
    expect(plain(built.errors)).toEqual([
      "Income, 6 April to 5 July 2026: enter amounts in pounds and pence, such as 1250.00.",
      "Expenses, line 1: enter a date from 6 April 2026 to 5 October 2026.",
    ]);
  });
});

describe("the two forms", () => {
  const stateOf = (entries, band) => ({
    product: "se",
    period: PERIOD,
    model: { entries: { ...entry.blankEntries("se"), ...entries }, band },
  });

  it("the short form takes the full form's sums, and the full form's rows come back when nothing changed", () => {
    const state = stateOf({ "sales": { 0: "100" }, "other-income": { 0: "5.50" }, "wages": { 1: "20" }, "admin": { 1: "3" } }, "full");
    entry.changeBand(state, "total", entry.tradeGroups("se"));
    expect(plain(state.model.entries.income)).toEqual({ 0: "105.50", 1: "" });
    expect(plain(state.model.entries.expenses)).toEqual({ 0: "", 1: "23.00" });
    entry.changeBand(state, "full", entry.tradeGroups("se"));
    expect(plain(state.model.entries.wages)).toEqual({ 1: "20" });
  });

  it("a total changed in the short form goes to Sales and Other expenses in the full one", () => {
    const state = stateOf({ income: { 0: "100" }, expenses: { 0: "40" } }, "total");
    entry.changeBand(state, "full", entry.tradeGroups("se"));
    expect(plain(state.model.entries.sales)).toEqual({ 0: "100" });
    expect(plain(state.model.entries.other)).toEqual({ 0: "40" });
  });

  it("the short form marks the book's expenses as one total, and the full form keeps the parts that are not allowable", () => {
    const book = { ...newBook("se"), tax: { selfEmployment: { lossesBroughtForward: 50 } } };
    const full = plain(entry.bookWithExpenses(book, "se", "full", { travel: "12.5", premises: "" }));
    expect(full.tax.selfEmployment).toEqual({ lossesBroughtForward: 50, carVanTravelExpenses: 0.125 });
    expect(validateBook(full).valid).toBe(true);
    const short = plain(entry.bookWithExpenses(full, "se", "total", {}));
    expect(short.tax.selfEmployment).toEqual({ lossesBroughtForward: 50, consolidatedExpenses: true });
    expect(plain(entry.bookWithExpenses(newBook("bst"), "bst", "full", {})).tax).toBeUndefined();
  });
});

describe("a Basic Sole Trader book on the taxi chart", () => {
  const onTaxiChart = () => {
    const taxi = newBook("taxi");
    return { ...taxi, entityInformation: { ...taxi.entityInformation, "diya-gl:product": "BasicSoleTrader" } };
  };

  it("is told by the accounts that one chart has and the other has not", () => {
    const { chartProductOf } = summary.parts;
    const codes = (chart) => ACCOUNT_CODES[chart].map(({ longCode }) => longCode);
    const others = { bst: codes("taxi"), taxi: codes("bst") };
    for (const chart of ["bst", "taxi"]) {
      for (const account of codes(chart)) {
        const book = { entityInformation: { "diya-gl:product": "BasicSoleTrader" }, accounts: { purchases: { [account]: {} } } };
        expect(chartProductOf("bst", book), account).toBe(chartOfBook(book));
        if (!others[chart].includes(account)) expect(chartProductOf("bst", book), account).toBe(chart);
      }
    }
  });

  it("takes each row on an account that it declares, and each row reaches its own figure", async () => {
    const book = onTaxiChart();
    const form = entry.formOf("bst", book);
    const columns = entry.columnsOf(PERIOD);
    for (const row of plain(entry.ROWS[form])) {
      expect(Object.keys(book.accounts[row.journal]), row.id).toContain(row.account);
      const entries = entry.blankEntries(form);
      entries[row.id] = { 0: "100.00" };
      const { lines, errors } = plain(entry.linesFromRows([row], entries, columns, book, []));
      expect(errors).toEqual([]);
      expect(validateLines(lines, book).valid, row.id).toBe(true);
      const update = await deriveItsaQuarterlyUpdate(book, lines);
      expect(at(update.periods[0], row.field), row.id).toBe(100);
      expect(plain(entry.totalsFromLines(lines, columns, form, book)).entries[row.id]).toEqual({ 0: "100.00" });
    }
  });
});

it("a line on an account that the book does not declare brings the account of a new book with it", () => {
  for (const product of ["se", "bst", "taxi"]) {
    const book = newBook(product);
    const bare = { ...book, accounts: { sales: {}, purchases: {}, ...(book.accounts.bank && { bank: {} }) } };
    const rows = entry.ROWS[product];
    const entries = distinctEntries(product);
    const { lines } = plain(entry.linesFromRows(rows, entries, entry.columnsOf(PERIOD), book, []));
    expect(validateLines(lines, bare).valid).toBe(false);
    const engine = { buildNewBook, withAccountsInKeyOrder };
    const declared = plain(summary.parts.withAccountsDeclared(engine, product, bare, lines));
    expect(validateLines(lines, declared), product).toEqual(validateLines(lines, book));
    for (const line of lines.filter(({ sourceJournalID }) => sourceJournalID !== "bank")) {
      const { sourceJournalID: table, accountMainID: id } = line;
      expect(declared.accounts[table][id]).toEqual(plain(book.accounts[table][id]));
    }
  }
});

it("a rent or a property cost on any chart feeds no quarter of the trade, and each trade account does", () => {
  const feeds = (accountMainID) => entry.KIND.feeds({ sourceJournalID: "sales", accountMainID });
  const accounts = [...new Set(["bst", "se", "taxi"].flatMap((chart) => ACCOUNT_CODES[chart].map(({ longCode }) => longCode)))];
  expect(accounts.filter((account) => !feeds(account))).toEqual(accounts.filter((account) => propertyAccount(account)));
  expect(accounts.filter((account) => !feeds(account)).length).toBeGreaterThan(30);
});

it("what the book holds comes from the engine's periods: a quarter with no figures is empty", async () => {
  const book = newBook("bst");
  const lines = [
    { entryNumber: "1", sourceJournalID: "sales", accountMainID: "sales-product-a", amount: 300, postingDate: "2026-05-01", taxCode: "NA" },
    {
      entryNumber: "2",
      sourceJournalID: "purchases",
      accountMainID: "premises-costs",
      amount: 120,
      postingDate: "2026-06-01",
      taxCode: "NA",
    },
  ];
  const held = plain(entry.heldFigures(await deriveItsaQuarterlyUpdate(book, lines), entry.columnsOf(PERIOD)));
  expect(held[0]["periodIncome.turnover"]).toBe(300);
  expect(held[0]["periodExpenses.premisesRunningCosts"]).toBe(120);
  expect(held[1]).toBeNull();
});
