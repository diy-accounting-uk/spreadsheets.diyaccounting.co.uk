// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// derivations-foreign-property.test.js — deriveForeignPropertyPeriod and
// deriveForeignPropertyAnnual over a landlord with two properties in France
// and one in Spain: one entry a country up to 2025-26, one a property from
// 2026-27; a line that cannot reach an entry refused in words that say what to
// do; one kind of expense for every entry.

import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { describe, expect, test } from "vitest";
import { parse as parseTOML } from "smol-toml";

import {
  FOREIGN_ANNUAL_FIELDS,
  FOREIGN_PERIOD_FIELDS,
  deriveForeignPropertyAnnual,
  deriveForeignPropertyPeriod,
} from "../lib/derivations/foreign-property.js";
import { buildNewBook } from "../lib/diya-gl-new-book.js";
import { validateBook, validateLines } from "../lib/diya-gl-schema.js";
import { FOREIGN_PROPERTY_FIELDS } from "../lib/property-accounts.js";

const DATA = resolve(dirname(fileURLToPath(import.meta.url)), "..", "data");
const PROPERTIES = [
  { propertyRef: "gite", name: "Gite in Brittany", location: "foreign", countryCode: "FRA", hmrcPropertyId: "8e8b8450-dc1b" },
  { propertyRef: "flat", name: "Flat in Seville", location: "foreign", countryCode: "ESP", hmrcPropertyId: "2f4c1a90-77de" },
  { propertyRef: "chalet", name: "Chalet in Savoy", location: "foreign", countryCode: "FRA", hmrcPropertyId: "c0a17b3e-5512" },
  { propertyRef: "leeds", name: "Terrace in Leeds", location: "uk" },
];

function landlordBook(yearStart, properties = PROPERTIES) {
  const rateData = parseTOML(readFileSync(resolve(DATA, `se-${yearStart}-${yearStart + 1}.toml`), "utf8"));
  const book = buildNewBook(
    { product: "se", businessName: "Holt Lettings", yearEnd: `${yearStart + 1}-04-05`, property: ["uk", "foreign"] },
    rateData,
  );
  book.entityInformation["diya-gl:vatRegistered"] = true;
  return { ...book, "diya-gl:properties": structuredClone(properties) };
}

let sequence = 0;
const line = (journal, date, account, amount, propertyRef, extra = {}) => ({
  entryNumber: `E-${++sequence}`,
  sourceJournalID: journal,
  postingDate: date,
  accountMainID: account,
  amount,
  taxCode: "OS",
  taxRate: 0,
  ...(propertyRef ? { "diya-gl:propertyRef": propertyRef } : {}),
  ...extra,
});
const sale = (...args) => line("sales", ...args);
const purchase = (...args) => line("purchases", ...args);

const linesOf = (year) => [
  sale(`${year}-04-06`, "foreign-property-rents-and-other-receipts", 1000, "gite"),
  sale(`${year}-05-10`, "foreign-property-rents-and-other-receipts", 700, "flat"),
  sale(`${year}-06-10`, "foreign-property-rents-and-other-receipts", 400, "chalet"),
  sale(`${year}-06-11`, "foreign-property-premiums-for-the-grant-of-a-lease", 250, "chalet"),
  sale(`${year}-06-12`, "foreign-property-other-income", 30.5, "flat"),
  sale(`${year}-06-13`, "foreign-property-foreign-tax-taken-off-or-paid", 90, "gite"),
  sale(`${year}-06-14`, "foreign-property-uk-tax-taken-off-rent", 12, "gite"),
  sale(`${year}-06-15`, "uk-property-total-rent", 5000, "leeds"),
  sale(`${year}-06-16`, "sales-product-a", 9999),
  purchase(`${year}-05-01`, "foreign-property-rent-rates-insurance-and-ground-rents", 100, "gite"),
  purchase(`${year}-05-02`, "foreign-property-repairs-and-maintenance", 80, "gite"),
  purchase(`${year}-05-03`, "foreign-property-repairs-and-maintenance", 20, "gite", { documentType: "credit-note" }),
  purchase(`${year}-05-04`, "foreign-property-repairs-and-maintenance", 45.25, "chalet"),
  purchase(`${year}-05-05`, "foreign-property-residential-finance-costs", 210, "flat"),
  purchase(`${year}-05-06`, "foreign-property-legal-management-and-other-professional-fees", 120, "flat", { taxCode: "S", taxRate: 0.2 }),
  purchase(`${year}-05-07`, "uk-property-repairs-and-maintenance", 333, "leeds"),
  purchase(`${year}-05-08`, "foreign-property-replacing-domestic-items", 640, "gite"),
  purchase(`${year}-07-06`, "foreign-property-repairs-and-maintenance", 33, "flat"),
];
const quarterOf = (year) => ({ periodStartDate: `${year}-04-06`, periodEndDate: `${year}-07-05` });
const derive = (year, { lines = linesOf(year), properties, ...params } = {}) =>
  deriveForeignPropertyPeriod(landlordBook(year, properties), lines, { ...quarterOf(year), ...params });

const GITE = {
  income: { rentIncome: { rentAmount: 1000 }, foreignTaxPaidOrDeducted: 90, specialWithholdingTaxOrUkTaxPaid: 12 },
  expenses: { premisesRunningCosts: 100, repairsAndMaintenance: 60 },
};
const FLAT = {
  income: { rentIncome: { rentAmount: 700 }, otherPropertyIncome: 30.5 },
  expenses: { residentialFinancialCost: 210, professionalFees: 100 },
};
const CHALET = {
  income: { rentIncome: { rentAmount: 400 }, premiumsOfLeaseGrant: 250 },
  expenses: { repairsAndMaintenance: 45.25 },
};
const FRANCE = {
  income: {
    rentIncome: { rentAmount: 1400 },
    premiumsOfLeaseGrant: 250,
    foreignTaxPaidOrDeducted: 90,
    specialWithholdingTaxOrUkTaxPaid: 12,
  },
  expenses: { premisesRunningCosts: 100, repairsAndMaintenance: 105.25 },
};

// Each model of an entry: the year, its key, the entries of the quarter, and the ids of the flat and the gite.
const MODELS = [
  [
    "one entry for each country",
    {
      year: 2025,
      key: "countryCode",
      entries: [
        { countryCode: "FRA", ...FRANCE },
        { countryCode: "ESP", ...FLAT },
      ],
      gite: "FRA",
      flat: "ESP",
    },
  ],
  [
    "one entry for each property",
    {
      year: 2026,
      key: "propertyId",
      entries: [
        { propertyId: "8e8b8450-dc1b", ...GITE },
        { propertyId: "2f4c1a90-77de", ...FLAT },
        { propertyId: "c0a17b3e-5512", ...CHALET },
      ],
      gite: "8e8b8450-dc1b",
      flat: "2f4c1a90-77de",
    },
  ],
];

describe("the fields", () => {
  test("every field a foreign property account feeds is answered once, by the period or by the year", () => {
    const answered = [...FOREIGN_PERIOD_FIELDS, ...FOREIGN_ANNUAL_FIELDS].filter(
      (field) => field !== "expenses.broughtFwdResidentialFinancialCost",
    );
    expect([...answered].sort()).toEqual([...FOREIGN_PROPERTY_FIELDS].sort());
  });
});

describe.each(MODELS)("deriveForeignPropertyPeriod, %s", (_name, { year, key, entries, gite, flat }) => {
  const taxYear = `${year}-${String(year + 1).slice(-2)}`;
  const entryOf = (answer, id) => answer.entries.find((entry) => entry[key] === id);

  test("the book it reads is a book the schema takes", () => {
    const book = landlordBook(year);
    expect(validateBook(book)).toEqual({ valid: true, errors: [] });
    const problems = validateLines(linesOf(year), book).errors;
    expect(problems.filter((problem) => /propert/i.test(problem))).toEqual([]);
  });

  test("sums the postings net of VAT and leaves the trade and UK property out", () => {
    const answer = derive(year);
    expect(answer).toMatchObject({
      taxYear,
      entryKey: key,
      periodDates: quarterOf(year),
      oneTotal: { offered: true, incomeForYear: 2380.5, incomeLimit: null },
      warnings: [],
    });
    expect(answer.entries).toEqual(entries);
    expect(
      answer.lines
        .map(({ account }) => account)
        .filter((id) =>
          [
            "sales-product-a",
            "uk-property-total-rent",
            "uk-property-repairs-and-maintenance",
            "foreign-property-replacing-domestic-items",
          ].includes(id),
        ),
    ).toEqual([]);
    expect(answer.lines[0]).toMatchObject({ propertyRef: "gite", [key]: gite, field: "income.rentIncome.rentAmount", amount: 1000 });
    expect(answer.omitted).toContain("expenses.travelCosts");
    expect(answer.omitted).not.toContain("income.otherPropertyIncome");
    expect(answer.leftToPage.map(({ field }) => field)).toEqual(["income.foreignTaxCreditRelief"]);
  });

  test.each(["proposed", "cancelled", "provisional"])(
    "a %s line is left out of the figures, the lines and the year's income",
    (postingStatus) => {
      const lines = [
        sale(`${year}-05-01`, "foreign-property-rents-and-other-receipts", 1000, "gite"),
        sale(`${year}-05-02`, "foreign-property-rents-and-other-receipts", 400, "gite", { postingStatus }),
        purchase(`${year}-05-03`, "foreign-property-repairs-and-maintenance", 50, "gite", { postingStatus }),
        sale(`${year}-05-04`, "foreign-property-rents-and-other-receipts", 9, undefined, { postingStatus }),
      ];
      const answer = derive(year, { lines });
      expect(answer.entries).toEqual([{ [key]: gite, income: { rentIncome: { rentAmount: 1000 } } }]);
      expect(answer.oneTotal.incomeForYear).toBe(1000);
      expect(answer.lines.map(({ entryNumber }) => entryNumber)).toEqual([lines[0].entryNumber]);
      const items = [400, 60].map((amount) => purchase(`${year}-05-03`, "foreign-property-replacing-domestic-items", amount, "gite"));
      items[1].postingStatus = postingStatus;
      expect(deriveForeignPropertyAnnual(landlordBook(year), items).entries).toEqual([
        { [key]: gite, allowances: { costOfReplacingDomesticItems: 400 } },
      ]);
    },
  );

  test("a field is rounded once in each entry, on its total after the VAT is taken out, and each listed line once", () => {
    const three = (account) => [1, 2, 3].map(() => purchase(`${year}-05-03`, account, 0.1, "gite", { taxCode: "S", taxRate: 0.2 }));
    const answer = derive(year, { lines: three("foreign-property-repairs-and-maintenance") });
    expect(answer.entries).toEqual([{ [key]: gite, expenses: { repairsAndMaintenance: 0.25 } }]);
    expect(answer.lines.map(({ amount }) => amount)).toEqual([0.08, 0.08, 0.08]);
    const annual = deriveForeignPropertyAnnual(landlordBook(year), three("foreign-property-replacing-domestic-items"));
    expect(annual.entries).toEqual([{ [key]: gite, allowances: { costOfReplacingDomesticItems: 0.25 } }]);
    expect(annual.lines.map(({ amount }) => amount)).toEqual([0.08, 0.08, 0.08]);
  });

  test("one total goes for every entry, with the residential cost and the cost brought forward beside it", () => {
    const answer = derive(year, { oneTotalOfExpenses: true, residentialFinancialCostsBroughtForward: { [flat]: 846.13 } });
    const spain = entryOf(answer, flat);
    expect(spain.expenses).toEqual({
      consolidatedExpenses: 100,
      residentialFinancialCost: 210,
      broughtFwdResidentialFinancialCost: 846.13,
    });
    for (const { expenses } of answer.entries) {
      expect(Object.keys(expenses).filter((name) => !/esidentialFinancialCost$/.test(name))).toEqual(["consolidatedExpenses"]);
    }
  });

  test("the cost brought forward goes beside single expenses too, and makes an entry of its own where nothing is posted", () => {
    const beside = derive(year, { residentialFinancialCostsBroughtForward: { [flat]: 50, [gite]: 0 } });
    expect(entryOf(beside, flat).expenses).toEqual({ ...FLAT.expenses, broughtFwdResidentialFinancialCost: 50 });
    expect(entryOf(beside, gite).expenses).not.toHaveProperty("broughtFwdResidentialFinancialCost");
    const alone = derive(year, { lines: [], residentialFinancialCostsBroughtForward: { [flat]: 50 } });
    expect(alone.entries).toEqual([{ [key]: flat, expenses: { broughtFwdResidentialFinancialCost: 50 } }]);
  });

  test("a cost brought forward for no entry of the book, or of no amount, is refused", () => {
    expect(() => derive(year, { residentialFinancialCostsBroughtForward: { DEU: 50 } })).toThrow(/names "DEU"/);
    expect(() => derive(year, { residentialFinancialCostsBroughtForward: { [flat]: -1 } })).toThrow(/an amount of 0 or more/);
    expect(() => derive(year, { residentialFinancialCostsBroughtForward: { [flat]: "50" } })).toThrow(/an amount of 0 or more/);
  });

  test("a line with no property is refused, naming every such entry and what to do", () => {
    const lost = [
      sale(`${year}-05-01`, "foreign-property-rents-and-other-receipts", 5),
      purchase(`${year}-05-02`, "foreign-property-repairs-and-maintenance", 6),
    ];
    const wrong = () => derive(year, { lines: [...linesOf(year), ...lost] });
    expect(wrong).toThrow(`name no property: ${lost[0].entryNumber}, ${lost[1].entryNumber}`);
    expect(wrong).toThrow(/Add the property to the book's list/);
  });
});

describe("the entry of a property", () => {
  test("from 2026-27 a property with no HMRC property ID is refused, and up to 2025-26 it is not", () => {
    const properties = PROPERTIES.map(({ hmrcPropertyId, ...rest }) => (rest.propertyRef === "flat" ? rest : { ...rest, hmrcPropertyId }));
    expect(() => derive(2026, { properties: properties.map((p) => (p.location === "uk" ? PROPERTIES[3] : p)) })).toThrow(
      /property "flat" \(Flat in Seville\) has no HMRC property ID.*Send the property's details to HMRC/,
    );
    expect(derive(2025, { properties }).entries).toHaveLength(2);
  });

  test("two properties under one HMRC property ID are refused from 2026-27", () => {
    const properties = PROPERTIES.map((property) =>
      property.propertyRef === "chalet" ? { ...property, hmrcPropertyId: "8e8b8450-dc1b" } : property,
    );
    expect(() => derive(2026, { properties })).toThrow(/"gite" and "chalet" have the same HMRC property ID/);
    expect(derive(2025, { properties }).entries).toHaveLength(2);
  });

  test("a line that names a UK property, or one the book does not list, is refused", () => {
    expect(() => derive(2025, { lines: [sale("2025-05-01", "foreign-property-rents-and-other-receipts", 5, "leeds")] })).toThrow(
      /name a UK property/,
    );
    expect(() => derive(2025, { lines: [sale("2025-05-01", "foreign-property-rents-and-other-receipts", 5, "villa")] })).toThrow(
      /does not list: E-\d+ \(villa\)/,
    );
  });

  test("the tax year turns on 6 April, and on 1 April for calendar quarters", () => {
    const periodOf = (periodStartDate, periodEndDate) =>
      deriveForeignPropertyPeriod(landlordBook(2025), [], { periodStartDate, periodEndDate });
    expect(periodOf("2025-04-06", "2026-04-05")).toMatchObject({ taxYear: "2025-26", entryKey: "countryCode" });
    expect(periodOf("2026-04-01", "2026-06-30")).toMatchObject({ taxYear: "2026-27", entryKey: "propertyId" });
    expect(() => periodOf("2026-01-06", "2026-07-05")).toThrow(/before the tax year 2026-27/);
  });
});

describe("one kind of expense for every entry", () => {
  const rent = (amount, date = "2025-05-01") => sale(date, "foreign-property-rents-and-other-receipts", amount, "gite");
  const total = () => purchase("2025-05-02", "foreign-property-expenses-as-one-total", 400, "gite");
  const repair = () => purchase("2025-05-03", "foreign-property-repairs-and-maintenance", 50, "flat");

  test("a total posted to its own account goes as the total", () => {
    const [entry] = derive(2025, {
      lines: [rent(900), total(), purchase("2025-05-04", "foreign-property-residential-finance-costs", 70, "gite")],
    }).entries;
    expect(entry.expenses).toEqual({ consolidatedExpenses: 400, residentialFinancialCost: 70 });
  });

  test("a total for one property and a single expense for another are refused, and add up when one total is asked for", () => {
    const lines = [rent(900), total(), repair()];
    expect(() => derive(2025, { lines })).toThrow(/HMRC takes one kind for all foreign property/);
    const { entries } = derive(2025, { lines, oneTotalOfExpenses: true });
    expect(entries.map(({ expenses }) => expenses)).toEqual([{ consolidatedExpenses: 400 }, { consolidatedExpenses: 50 }]);
  });

  test.each([89999.99, 90000, 250000])("a year's income of %d offers the total, because no limit goes for foreign property", (income) => {
    // The rent after the period counts, and the foreign tax does not.
    const lines = [
      rent(1000),
      rent(income - 1000, "2026-01-10"),
      sale("2025-05-05", "foreign-property-foreign-tax-taken-off-or-paid", 5000, "gite"),
      repair(),
    ];
    const answer = derive(2025, { lines, oneTotalOfExpenses: true });
    expect(answer.oneTotal).toEqual({ offered: true, incomeForYear: income, incomeLimit: null });
    expect(answer.entries[1].expenses).toEqual({ consolidatedExpenses: 50 });
    expect(derive(2025, { lines: [...lines.slice(0, 2), total()] }).warnings).toEqual([]);
  });
});

describe("a joint let that leaves its expenses to the year end", () => {
  const properties = PROPERTIES.map((property) =>
    property.propertyRef === "gite" ? { ...property, jointlyLet: true, expensesAtYearEnd: true } : property,
  );
  const lines = [
    sale("2025-05-01", "foreign-property-rents-and-other-receipts", 900, "gite"),
    purchase("2025-05-02", "foreign-property-repairs-and-maintenance", 50, "gite"),
    purchase("2025-05-03", "foreign-property-repairs-and-maintenance", 20, "chalet"),
  ];

  test("an earlier update leaves them out and says so, and the one that ends the year holds them", () => {
    const first = derive(2025, { lines, properties });
    expect(first.entries).toEqual([
      { countryCode: "FRA", income: { rentIncome: { rentAmount: 900 } }, expenses: { repairsAndMaintenance: 20 } },
    ]);
    expect(first.warnings).toEqual([expect.stringContaining(`leaves out ${lines[1].entryNumber}`)]);
    const last = derive(2025, { lines, properties, periodEndDate: "2026-04-05" });
    expect(last.entries[0].expenses).toEqual({ repairsAndMaintenance: 70 });
    expect(last.warnings).toEqual([]);
  });

  test("calendar quarters end the year on 31 March", () => {
    const calendar = { lines, properties, periodStartDate: "2025-04-01" };
    expect(derive(2025, { ...calendar, periodEndDate: "2025-12-31" }).entries[0].expenses).toEqual({ repairsAndMaintenance: 20 });
    expect(derive(2025, { ...calendar, periodEndDate: "2026-03-31" }).entries[0].expenses).toEqual({ repairsAndMaintenance: 70 });
  });
});

describe("the refusals and the empty answer", () => {
  test("name what is wrong", () => {
    const book = landlordBook(2025);
    expect(() => deriveForeignPropertyPeriod(undefined, [], quarterOf(2025))).toThrow(/requires a book and its lines/);
    expect(() => deriveForeignPropertyPeriod(book, [], { periodStartDate: "2025-04-06" })).toThrow(/YYYY-MM-DD/);
    expect(() => deriveForeignPropertyPeriod(book, [], { periodStartDate: "2025-08-01", periodEndDate: "2025-07-05" })).toThrow(
      /after it ends/,
    );
    const company = landlordBook(2025);
    company.entityInformation["diya-gl:product"] = "Company";
    expect(() => deriveForeignPropertyPeriod(company, [], quarterOf(2025))).toThrow(/"ltd" book/);
    const trade = landlordBook(2025);
    trade.accounts.sales["sales-product-a"]["diya-gl:foreignPropertyField"] = "income.otherPropertyIncome";
    expect(() => deriveForeignPropertyPeriod(trade, [], quarterOf(2025))).toThrow(
      /account sales-product-a .*is not a foreign property account/,
    );
    const typo = landlordBook(2025);
    typo.accounts.purchases["foreign-property-repairs-and-maintenance"]["diya-gl:foreignPropertyField"] = "expenses.repairs";
    expect(() => deriveForeignPropertyPeriod(typo, [], quarterOf(2025))).toThrow(/not a foreign property field/);
  });

  test("a period with no posting answers no entry and a warning", () => {
    const answer = derive(2025, { lines: [] });
    expect(answer.entries).toEqual([]);
    expect(answer.omitted).toEqual(answer.fieldSlots);
    expect(answer.warnings).toEqual(["no posting on a foreign property account falls in the period"]);
  });
});

describe.each(MODELS)("deriveForeignPropertyAnnual, %s", (_name, { year, key, gite }) => {
  test("answers the year's domestic items, and leaves the rest to the page", () => {
    const lines = [
      ...linesOf(year),
      purchase(`${year + 1}-04-05`, "foreign-property-replacing-domestic-items", 10, "gite"),
      purchase(`${year + 1}-04-06`, "foreign-property-replacing-domestic-items", 999, "gite"),
    ];
    const answer = deriveForeignPropertyAnnual(landlordBook(year), lines);
    expect(answer).toMatchObject({ taxYear: `${year}-${String(year + 1).slice(-2)}`, entryKey: key, warnings: [], omitted: [] });
    expect(answer.entries).toEqual([{ [key]: gite, allowances: { costOfReplacingDomesticItems: 650 } }]);
    expect(answer.leftToPage.map(({ field }) => field)).toContain("allowances.propertyIncomeAllowance");
  });

  test("an allowance with no property is refused", () => {
    expect(() =>
      deriveForeignPropertyAnnual(landlordBook(year), [purchase(`${year}-05-08`, "foreign-property-replacing-domestic-items", 640)]),
    ).toThrow(/name no property/);
  });
});

describe("the tax year of the annual answer", () => {
  test("is the one asked for, else the one the book's period ends in", () => {
    expect(deriveForeignPropertyAnnual(landlordBook(2025), [], { taxYear: "2026-27" }).entryKey).toBe("propertyId");
    expect(() => deriveForeignPropertyAnnual(landlordBook(2025), [], { taxYear: "2025/26" })).toThrow(/look like 2025-26/);
    expect(() => deriveForeignPropertyAnnual(landlordBook(2025), [], { taxYear: "2025-27" })).toThrow(/consecutive years/);
    const undated = landlordBook(2025);
    delete undated.documentInfo;
    expect(() => deriveForeignPropertyAnnual(undated, [])).toThrow(/taxYear is required/);
  });
});
