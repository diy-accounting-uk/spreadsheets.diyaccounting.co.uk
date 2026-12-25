// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/diya-gl-summary-entry-property.test.js
//
// The property quick entries: each row reaches the HMRC field of the account it posts to; a book
// that has no property accounts gets them, and its trade stays as it was; the totals read back into
// the same rows; and the handoff carries the figures the library derives. The page's files are
// classic browser scripts, run here in a bare context the way the page runs them.

import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createContext, runInContext } from "node:vm";
import * as engine from "../../app/lib/diya-gl-engine.js";
import { loadDiyaGlData } from "../../app/lib/diya-gl-loader.js";
import { FOREIGN_PROPERTY_ACCOUNT_FIELD, PROPERTY_CHARTS, UK_PROPERTY_ACCOUNT_FIELD } from "../../app/lib/property-accounts.js";

let property;
let summary;
let handoff;

beforeAll(() => {
  const context = createContext({ TextEncoder, URLSearchParams, Intl, btoa });
  context.window = context;
  for (const name of [
    "line-vat.js",
    "submit-handoff.js",
    "submit-filings.js",
    "summary-entry.js",
    "summary-entry-itsa.js",
    "summary-entry-property.js",
  ]) {
    const file = resolve(process.cwd(), "web/diya-gl.co.uk/public", name);
    runInContext(readFileSync(file, "utf8"), context, { filename: file });
  }
  property = context.DiyaGlSummaryEntryProperty;
  summary = context.DiyaGlSummaryEntry;
  handoff = context.DiyaGlSubmitHandoff;
});

const plain = (value) => JSON.parse(JSON.stringify(value));
const at = (figures, path) => path.split(".").reduce((node, part) => node?.[part], figures);
const FIELD = { uk: UK_PROPERTY_ACCOUNT_FIELD, foreign: FOREIGN_PROPERTY_ACCOUNT_FIELD };
const newBook = (product, more = {}) => engine.buildNewBook({ product, businessName: "Priya Shah", yearEnd: "2027-04-05", ...more });
const kindFor = (location) => (location === "uk" ? property.UK_KIND : property.FOREIGN_KIND);

// The screens' own state, for a book: { entry, save() }, where save gives the book and lines kept.
async function entryFor(location, product, book, lines = [], to = "2026-10-05", taxYear = "2026-27") {
  const kind = kindFor(location);
  const entry = {
    kind,
    product,
    period: { kind: kind.id, taxYear, to },
    model: { ...kind.blank(product), base: { book, lines, bookId: null } },
  };
  entry.model.base.lines = kind.read(entry, lines);
  await kind.prepare(entry, { engine });
  const rows = () => property.rowsOf(entry);
  return {
    entry,
    rows,
    ids: () => plain(rows().map((row) => row.id)),
    type: (id, column, text) => {
      rows();
      entry.model.entries[id][column] = text;
    },
    save: () => {
      const built = kind.lines(entry);
      return { errors: plain(built.errors), book: plain(kind.bookToKeep(entry)), lines: plain(entry.model.base.lines.concat(built.lines)) };
    },
  };
}

const GITE = { name: "Gîte in Brittany", countryCode: "FRA", hmrcPropertyId: "8e8b8450" };
const YEAR_SO_FAR = { periodStartDate: "2026-04-06", periodEndDate: "2026-10-05" };

describe("the rows", () => {
  it("have one for each property account of the library's chart, on its own journal", () => {
    for (const location of ["uk", "foreign"]) {
      const { full, total } = property.LOCATIONS[location];
      const rows = plain(full.concat(total)).map((row) => `${row.journal} ${row.account}`);
      const chart = Object.entries(PROPERTY_CHARTS[location]).flatMap(([table, accounts]) =>
        Object.keys(accounts).map((account) => `${table} ${account}`),
      );
      expect(rows.sort(), location).toEqual(chart.sort());
    }
  });

  for (const location of ["uk", "foreign"]) {
    for (const product of ["se", "bst"]) {
      it(`${location}, ${product}: each row of the full form reaches the field of its account`, async () => {
        const form = await entryFor(location, product, newBook(product));
        form.entry.model.band = "full";
        if (location === "foreign") Object.assign(form.entry.model.properties[0], GITE);
        const rows = plain(form.rows());
        rows.forEach((row, index) => form.type(row.id, 0, `${100 + index}.25`));
        const { errors, book, lines } = form.save();
        expect(errors).toEqual([]);
        expect(engine.validateBook(book).errors).toEqual([]);
        expect(engine.validateLines(lines, book).errors).toEqual([]);
        const [derived, annual] =
          location === "uk"
            ? [engine.deriveUkPropertyPeriod(book, lines, YEAR_SO_FAR), engine.deriveUkPropertyAnnual(book, lines)]
            : [
                engine.deriveForeignPropertyPeriod(book, lines, YEAR_SO_FAR).entries[0],
                engine.deriveForeignPropertyAnnual(book, lines).entries[0],
              ];
        rows.forEach((row, index) => {
          const field = book.accounts[row.journal][row.account][FIELD[location]];
          expect(at(derived, field) ?? at(annual, field), `${row.id}: ${field}`).toBe(100.25 + index);
        });
      });
    }
  }
});

describe("the short form", () => {
  it("asks UK property for three rows, and Rent a Room when the person says so", async () => {
    const form = await entryFor("uk", "bst", newBook("bst"));
    expect(form.ids()).toEqual(["income", "expenses", "residential"]);
    form.entry.model.rentARoom = true;
    expect(form.ids()).toEqual(["income", "rent-a-room", "expenses", "residential"]);
  });

  it("sends one total of expenses beside the residential finance costs", async () => {
    const form = await entryFor("uk", "bst", newBook("bst"));
    form.type("income", 0, "4500");
    form.type("expenses", 0, "700");
    form.type("residential", 1, "900");
    const { book, lines } = form.save();
    const { income, expenses } = engine.deriveUkPropertyPeriod(book, lines, YEAR_SO_FAR);
    expect({ income, expenses }).toEqual({
      income: { periodAmount: 4500 },
      expenses: { consolidatedExpenses: 700, residentialFinancialCost: 900 },
    });
  });

  it("refuses an income of £90,000 over all the blocks", async () => {
    const form = await entryFor("uk", "bst", newBook("bst"));
    form.type("income", 0, "50000");
    form.entry.kind.press(form.entry, { getAttribute: () => null, hasAttribute: (name) => name === "data-add-property" });
    const [joint] = form.entry.model.properties;
    joint.name = "Flat 2";
    form.type(`${joint.key}-income`, 1, "40000");
    expect(form.save().errors[0]).toContain("The income is £90,000 or more");
    form.type(`${joint.key}-income`, 1, "39999.99");
    expect(form.save().errors).toEqual([]);
  });

  it("keeps a figure that it has no row for", async () => {
    const form = await entryFor("uk", "bst", newBook("bst"));
    form.entry.model.band = "full";
    form.type("tax", 0, "20");
    form.type("rent", 0, "100");
    form.type("premiums", 0, "50");
    form.type("repairs", 0, "30");
    form.entry.kind.change(form.entry, { name: "summary-band", value: "total" });
    expect(form.ids()).toEqual(["income", "tax", "expenses", "residential"]);
    expect(plain(form.entry.model.entries.income)[0]).toBe("150.00");
    expect(plain(form.entry.model.entries.expenses)[0]).toBe("30");
  });
});

describe("a property let with someone else", () => {
  async function jointLet(to, atYearEnd) {
    const form = await entryFor("uk", "se", newBook("se"), [], to);
    form.entry.kind.press(form.entry, { getAttribute: () => null, hasAttribute: (name) => name === "data-add-property" });
    const [joint] = form.entry.model.properties;
    Object.assign(joint, { name: "Flat 2, Leeds", expensesAtYearEnd: atYearEnd });
    return { form, key: joint.key };
  }

  it("has an income row of its own and expense rows, on lines that name it", async () => {
    const { form, key } = await jointLet("2026-10-05", false);
    expect(form.ids().slice(-3)).toEqual([`${key}-income`, `${key}-expenses`, `${key}-residential`]);
    form.type(`${key}-income`, 0, "1000");
    form.type(`${key}-expenses`, 0, "250");
    const { book, lines } = form.save();
    expect(book["diya-gl:properties"]).toEqual([
      { propertyRef: "uk-1", name: "Flat 2, Leeds", location: "uk", jointlyLet: true, expensesAtYearEnd: false },
    ]);
    expect(lines.map((line) => line["diya-gl:propertyRef"])).toEqual(["uk-1", "uk-1"]);
    expect(engine.validateBook(book).errors).toEqual([]);
  });

  it("asks for its expenses with the last update alone when they go once a year", async () => {
    const early = await jointLet("2026-10-05", true);
    expect(early.form.ids().slice(-2)).toEqual(["residential", `${early.key}-income`]);
    const last = await jointLet("2027-04-05", true);
    last.form.type(`${last.key}-expenses`, 3, "600");
    const { errors, book, lines } = last.form.save();
    expect(errors).toEqual([]);
    expect(book["diya-gl:properties"][0].expensesAtYearEnd).toBe(true);
    const year = engine.deriveUkPropertyPeriod(book, lines, { periodStartDate: "2026-04-06", periodEndDate: "2027-04-05" });
    expect(year.expenses).toEqual({ consolidatedExpenses: 600 });
  });
});

describe("property abroad", () => {
  it("needs a name, a country and, from 2026-27, HMRC's ID, which no two properties share", async () => {
    const form = await entryFor("foreign", "bst", newBook("bst"));
    form.type("p1-income", 0, "100");
    expect(form.save().errors).toEqual([
      "Property 1: enter a name for the property, such as its address.",
      "Property 1: choose the country it is in.",
      "Property 1: enter the ID that HMRC gave the property, with no spaces.",
    ]);
    form.entry.kind.press(form.entry, { getAttribute: () => null, hasAttribute: (name) => name === "data-add-property" });
    Object.assign(form.entry.model.properties[0], GITE);
    Object.assign(form.entry.model.properties[1], GITE, { name: "Chalet" });
    expect(form.save().errors).toEqual(["Chalet and Gîte in Brittany have the same HMRC property ID. Each property has its own."]);
  });

  it("goes by country for 2025-26, with no ID", async () => {
    const book = engine.buildNewBook({ product: "se", businessName: "Priya Shah", yearEnd: "2026-04-05" });
    const form = await entryFor("foreign", "se", book, [], "2025-07-05", "2025-26");
    Object.assign(form.entry.model.properties[0], GITE, { hmrcPropertyId: "" });
    form.type("p1-income", 0, "700");
    const kept = form.save();
    expect(kept.errors).toEqual([]);
    const { entries } = engine.deriveForeignPropertyPeriod(kept.book, kept.lines, {
      periodStartDate: "2025-04-06",
      periodEndDate: "2025-07-05",
    });
    expect(entries).toEqual([{ countryCode: "FRA", income: { rentIncome: { rentAmount: 700 } } }]);
  });

  it("takes one total of expenses whatever the income", async () => {
    const form = await entryFor("foreign", "bst", newBook("bst"));
    Object.assign(form.entry.model.properties[0], GITE);
    form.type("p1-income", 0, "120000");
    form.type("p1-expenses", 0, "9000");
    const { errors, book, lines } = form.save();
    expect(errors).toEqual([]);
    expect(engine.deriveForeignPropertyPeriod(book, lines, YEAR_SO_FAR).entries[0].expenses).toEqual({ consolidatedExpenses: 9000 });
  });

  it("offers each country once, by name", () => {
    const countries = plain(property.countryList());
    expect(new Set(countries.map((country) => country.code)).size).toBe(countries.length);
    expect(countries.every((country) => /^[A-Z]{3}$/.test(country.code) && country.name.length > 3)).toBe(true);
    expect(countries.find((country) => country.code === "FRA").name).toBe("France");
    expect(countries.find((country) => country.code === "GBR")).toBeUndefined();
  });
});

describe("a book the person already has", () => {
  it("gets the property accounts, and its trade stays the same to the penny", async () => {
    for (const [product, folder] of [
      ["se", "examples/brickwork-pro/se-nonvat"],
      ["bst", "examples/precision-code-ltd/bst"],
    ]) {
      const { book: typed, lines } = loadDiyaGlData(resolve(process.cwd(), folder));
      const book = { ...typed, documentInfo: { ...plain(typed.documentInfo) } };
      for (const day of ["periodCoveredStart", "periodCoveredEnd"]) book.documentInfo[day] = book.documentInfo[day].slice(0, 10);
      const trade = await engine.deriveItsaQuarterlyUpdate(book, lines);
      const form = await entryFor("uk", product, book, lines, "2025-10-05", "2025-26");
      expect(form.entry.model.base.lines).toHaveLength(lines.length);
      form.type("income", 0, "4500");
      form.type("expenses", 0, "700");
      const kept = form.save();
      expect(kept.errors).toEqual([]);
      expect(Object.keys(kept.book.accounts.sales)).toContain("uk-property-total-rent");
      expect(kept.lines).toHaveLength(lines.length + 2);
      expect((await engine.deriveItsaQuarterlyUpdate(kept.book, kept.lines)).periods, product).toEqual(trade.periods);
    }
  });

  it("reads its totals back into the same rows, in both forms", async () => {
    for (const band of ["total", "full"]) {
      const first = await entryFor("uk", "bst", newBook("bst"));
      first.entry.model.band = band;
      const ids = first.ids();
      ids.forEach((id, index) => first.type(id, 1, `${10 + index}.00`));
      const kept = first.save();
      const again = await entryFor("uk", "bst", kept.book, kept.lines);
      expect(again.entry.model.band).toBe(band);
      expect(again.entry.model.base.lines).toEqual([]);
      ids.forEach((id, index) => expect(plain(again.entry.model.entries[id]), id).toEqual({ 1: `${10 + index}.00` }));
    }
  });

  it("keeps to the kind of expenses that its own lines have, and shows them", async () => {
    const book = newBook("bst", { property: ["uk"] });
    const repair = {
      entryNumber: "OWN-1",
      sourceJournalID: "purchases",
      accountMainID: "uk-property-repairs-and-maintenance",
      amount: 80,
      postingDate: "2026-05-01",
      documentType: "invoice",
      taxCode: "NA",
    };
    const form = await entryFor("uk", "bst", book, [repair]);
    expect(form.entry.model.band).toBe("full");
    const rows = form.rows();
    expect(
      form.entry.kind.heldAt(
        form.entry,
        rows.find((row) => row.id === "repairs"),
        0,
      ),
    ).toBe(80);
    expect(
      form.entry.kind.heldAt(
        form.entry,
        rows.find((row) => row.id === "repairs"),
        1,
      ),
    ).toBeNull();
  });

  it("shows a VAT registered business its own lines without their VAT, as the update counts them", async () => {
    const line = {
      entryNumber: "OWN-1",
      sourceJournalID: "purchases",
      accountMainID: "uk-property-repairs-and-maintenance",
      amount: 120,
      postingDate: "2026-05-01",
      taxCode: "S",
    };
    for (const [vatRegistered, amount] of [
      [true, 100],
      [false, 120],
    ]) {
      const book = newBook("se", { property: ["uk"], vatRegistered });
      const form = await entryFor("uk", "se", book, [line]);
      const repairs = form.rows().find((row) => row.id === "repairs");
      expect(form.entry.kind.heldAt(form.entry, repairs, 0)).toBe(amount);
      expect(engine.deriveUkPropertyPeriod(book, [line], YEAR_SO_FAR).expenses.repairsAndMaintenance).toBe(amount);
    }
  });
});

describe("the handoff to Submit", () => {
  const source = { sourceFileName: "Priya Shah DIYA-GL book", packageVersion: "1.0.0", route: "summary-entry" };

  it("carries the UK figures in HMRC's field names", async () => {
    const form = await entryFor("uk", "bst", newBook("bst"));
    form.entry.model.rentARoom = true;
    form.type("income", 0, "4500");
    form.type("rent-a-room", 0, "600");
    const { book, lines } = form.save();
    const built = await handoff.buildHandoff(engine, "uk-property", book, lines, "2026-07-05", source);
    expect(plain(built)).toEqual({
      kind: "uk-property",
      ...source,
      period: { taxYear: "2026-27", periodStartDate: "2026-04-06", periodEndDate: "2026-07-05" },
      figures: { income: { periodAmount: 4500, rentARoom: { rentsReceived: 600 } }, expenses: {} },
    });
    expect(handoff.encodeFragment(built)).toMatch(/^#books=/);
  });

  it("carries the foreign figures as a list of entries", async () => {
    const form = await entryFor("foreign", "bst", newBook("bst"));
    Object.assign(form.entry.model.properties[0], GITE);
    form.type("p1-income", 0, "700");
    form.type("p1-expenses", 0, "50");
    const { book, lines } = form.save();
    const built = await handoff.buildHandoff(engine, "foreign-property", book, lines, "2026-07-05", source);
    expect(plain(built.figures)).toEqual({
      entryKey: "propertyId",
      entries: [{ propertyId: "8e8b8450", income: { rentIncome: { rentAmount: 700 } }, expenses: { consolidatedExpenses: 50 } }],
    });
  });

  it("is offered for a book with the accounts of that property, where Submit takes the kind", async () => {
    const manifest = { submitActivities: ["itsa-quarterly", "uk-property", "foreign-property"] };
    const all = manifest.submitActivities;
    expect(plain(handoff.activitiesFor(manifest, newBook("bst"), all))).toEqual(["itsa-quarterly"]);
    expect(plain(handoff.activitiesFor(manifest, newBook("bst", { property: ["uk"] }), all))).toEqual(["itsa-quarterly", "uk-property"]);
    expect(plain(handoff.activitiesFor(manifest, newBook("bst", { property: ["uk", "foreign"] }), ["vat"]))).toEqual([]);
    const choices = await handoff.periodChoices(engine, "uk-property", newBook("bst"), []);
    expect(plain(choices.map((choice) => choice.value))).toEqual(["2026-07-05", "2026-10-05", "2027-01-05", "2027-04-05"]);
  });
});

it("each address opens on the pages that file the kind", () => {
  const manifest = { submitActivities: ["uk-property", "foreign-property"] };
  for (const kind of manifest.submitActivities) {
    const search = `?summary=${kind}&taxYear=2026-27&to=2026-07-05`;
    expect(plain(summary.parseParams(search, manifest))).toEqual({ kind, taxYear: "2026-27", to: "2026-07-05" });
    expect(summary.parseParams(search, { submitActivities: ["itsa-quarterly"] })).toBeNull();
  }
});
