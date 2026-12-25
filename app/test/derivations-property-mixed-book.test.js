// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// derivations-property-mixed-book.test.js — a trade and UK property in one
// Self Employed book and in one Basic Sole Trader book. The trade's figures
// are the ones the same book gives with its property lines taken out, the
// property's are the ones it gives with its trade lines taken out, and the
// boxes of a VAT return take both.

import { beforeAll, describe, expect, it } from "vitest";

import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { diyaGlToScenario } from "../lib/diya-gl-loader.js";
import { buildNewBook } from "../lib/diya-gl-new-book.js";
import { validateBook, validateLines } from "../lib/diya-gl-schema.js";
import { deriveItsaAnnualSubmission, deriveItsaQuarterlyUpdate } from "../lib/derivations/itsa.js";
import { deriveUkPropertyAnnual, deriveUkPropertyPeriod } from "../lib/derivations/uk-property.js";
import { deriveVatReturn } from "../lib/derivations/vat-return.js";
import { loadTaxDataForBook } from "../lib/product-workbook.js";
import { propertyAccount } from "../lib/property-accounts.js";

const YEAR = { periodStartDate: "2025-04-06", periodEndDate: "2026-04-05" };

function mixedBook(product, vatRegistered) {
  const book = buildNewBook({ product, businessName: "Lark Lane", yearEnd: "2026-04-05", property: ["uk"] });
  book.entityInformation["diya-gl:vatRegistered"] = vatRegistered;
  if (vatRegistered) book.entityInformation["diya-gl:vatNumber"] = "123456789";
  return book;
}

let nextEntry = 0;
function line(journal, date, account, amount, taxCode, extra = {}) {
  nextEntry += 1;
  return {
    entryNumber: `TXN-${String(nextEntry).padStart(4, "0")}`,
    sourceJournalID: journal,
    postingDate: date,
    accountMainID: account,
    amount,
    documentType: "invoice",
    documentReference: `DOC-${nextEntry}`,
    detailComment: "A customer or supplier",
    taxCode,
    taxRate: taxCode === "S" ? 0.2 : 0,
    ...extra,
  };
}
const sale = (...rest) => line("sales", ...rest);
const purchase = (...rest) => line("purchases", ...rest);

const isProperty = (entry) => propertyAccount(entry.accountMainID) !== undefined;

async function resultsOf(book, lines, product) {
  const taxData = await loadTaxDataForBook(book);
  return calculateFromDiyaGl(book, lines, product, taxData, diyaGlToScenario(book, lines, product));
}

describe.each([
  { product: "se", name: "Self Employed", vatRegistered: true, sales: "S", purchaseAccount: "wages-and-salaries" },
  { product: "se", name: "Self Employed, not VAT registered", vatRegistered: false, sales: "NA", purchaseAccount: "wages-and-salaries" },
  { product: "bst", name: "Basic Sole Trader", vatRegistered: false, sales: "NA", purchaseAccount: "employee-costs" },
])("a trade and UK property in one book: $name", ({ product, vatRegistered, sales, purchaseAccount }) => {
  const book = mixedBook(product, vatRegistered);
  const trade = [
    sale("2025-05-10", "sales-product-a", 12000, sales),
    sale("2025-11-10", "sales-product-a", 6000, sales),
    purchase("2025-05-12", purchaseAccount, 2400, sales),
  ];
  const property = [
    sale("2025-05-06", "uk-property-total-rent", 900, "E"),
    sale("2025-11-06", "uk-property-total-rent", 950, "E"),
    sale("2025-05-07", "uk-property-private-use-adjustment", 60, "NA"),
    purchase("2025-05-08", "uk-property-repairs-and-maintenance", 300, "NA"),
    purchase("2025-11-08", "uk-property-legal-management-and-other-professional-fees", 75, "NA"),
    purchase("2025-05-09", "uk-property-plant-and-machinery", 500, "NA"),
  ];
  const mixed = [...trade, ...property].sort((a, b) => a.postingDate.localeCompare(b.postingDate));

  it("is a valid book", () => {
    expect(validateBook(book)).toMatchObject({ valid: true });
    expect(validateLines(mixed, book)).toMatchObject({ valid: true });
    expect(mixed.filter(isProperty)).toHaveLength(property.length);
  });

  it("a rent of a VAT period before the year stays out of the workbook's VAT sheets", async () => {
    const straddling = sale("2025-03-10", "uk-property-total-rent", 120, "S", { "diya-gl:vatPeriodEnd": "2025-03-31" });
    expect(await resultsOf(book, [...trade, straddling], product)).toEqual(await resultsOf(book, trade, product));
  });

  it("no rent or property cost reaches any figure of the workbook", async () => {
    expect(await resultsOf(book, mixed, product)).toEqual(await resultsOf(book, trade, product));
  });

  it("the self-employment update and annual submission hold the trade alone", async () => {
    const update = await deriveItsaQuarterlyUpdate(book, mixed);
    expect(update).toEqual(await deriveItsaQuarterlyUpdate(book, trade));
    expect(update.periods.at(-1).periodIncome.turnover).toBe(vatRegistered ? 15000 : 18000);
    expect(await deriveItsaAnnualSubmission(book, mixed)).toEqual(await deriveItsaAnnualSubmission(book, trade));
  });

  it("the property update and annual submission hold the property alone", () => {
    const update = deriveUkPropertyPeriod(book, mixed, YEAR);
    expect(update.income).toEqual({ periodAmount: 1850 });
    expect(update.expenses).toEqual({ repairsAndMaintenance: 300, professionalFees: 75 });
    expect(update).toEqual(deriveUkPropertyPeriod(book, mixed.filter(isProperty), YEAR));
    const annual = deriveUkPropertyAnnual(book, mixed);
    expect(annual.adjustments).toEqual({ privateUseAdjustment: 60 });
    expect(annual.allowances).toEqual({ annualInvestmentAllowance: 500 });
    expect(annual).toEqual(deriveUkPropertyAnnual(book, mixed.filter(isProperty)));
  });
});

describe("the VAT return of a Self Employed book with a trade and UK property", () => {
  const book = mixedBook("se", true);
  const QUARTER = { periodEnd: "2025-07-31" };
  const trade = [sale("2025-05-10", "sales-product-a", 12000, "S"), purchase("2025-05-12", "wages-and-salaries", 2400, "S")];
  const derive = (property, lines = trade) => deriveVatReturn(book, [...lines, ...property], QUARTER);
  let tradeAlone;

  beforeAll(async () => {
    tradeAlone = await derive([]);
  });

  it("states the trade's figures when the quarter holds no property line", async () => {
    expect(tradeAlone.boxes).toMatchObject({ box1: 2000, box4: 400, box5: 1600, box6: 10000, box7: 2000 });
    expect(tradeAlone.followsTaxCodes).toBe(false);
    expect(await derive([sale("2025-09-01", "uk-property-total-rent", 900, "E")])).toEqual(tradeAlone);
  });

  it("takes each property line by its tax code beside the trade's", async () => {
    const rent = sale("2025-06-01", "uk-property-total-rent", 900, "E");
    const holidayLet = sale("2025-06-02", "uk-property-total-rent", 1200, "S");
    const repair = purchase("2025-06-03", "uk-property-repairs-and-maintenance", 600, "S");
    const insurance = purchase("2025-06-04", "uk-property-rent-rates-insurance-and-ground-rents", 100, "E");
    const wages = purchase("2025-06-05", "uk-property-costs-of-services", 70, "NA");
    const answer = await derive([rent, holidayLet, repair, insurance, wages]);
    expect(answer.boxes).toEqual({
      box1: 2200,
      box2: 0,
      box3: 2200,
      box4: 500,
      box5: 1700,
      box6: 11900,
      box7: 2600,
      box8: 0,
      box9: 0,
    });
    expect(answer.hmrc.totalValueSalesExVAT).toBe(11900);
    expect(answer.workbookBoxes).toEqual(tradeAlone.boxes);
    expect(answer.months).toEqual(tradeAlone.months);
    expect(answer.lines.box6.map((entry) => entry.account)).toEqual([
      "sales-product-a",
      "uk-property-total-rent",
      "uk-property-total-rent",
    ]);
    expect(answer.lines.box4.map((entry) => entry.entryNumber)).toContain(repair.entryNumber);
    expect(answer.workbookDifference).toBe(
      "The boxes take 5 property lines that the workbook's VAT return leaves out, and 3 lines are not standard rated " +
        "(2 E, 1 NA): box 1 £2,200.00 (workbook £2,000.00), box 3 £2,200.00 (workbook £2,000.00), box 4 £500.00 (workbook £400.00), " +
        "box 5 £1,700.00 (workbook £1,600.00), box 6 £11,900 (workbook £10,000), box 7 £2,600 (workbook £2,000).",
    );
  });

  it.each(["proposed", "cancelled", "provisional"])(
    "leaves out a %s line, on a property account and on a trade one",
    async (postingStatus) => {
      const unposted = [
        sale("2025-06-02", "uk-property-total-rent", 1200, "S", { postingStatus }),
        purchase("2025-06-03", "uk-property-repairs-and-maintenance", 600, "S", { postingStatus }),
        sale("2025-06-04", "sales-product-a", 2400, "S", { postingStatus }),
      ];
      expect(await derive(unposted)).toEqual(tradeAlone);
    },
  );

  it("states the property when every line of the quarter is standard rated", async () => {
    const answer = await derive([sale("2025-06-02", "uk-property-total-rent", 1200, "S")]);
    expect(answer.boxes).toMatchObject({ box1: 2200, box6: 11000 });
    expect(answer.followsTaxCodes).toBe(true);
    expect(answer.workbookDifference).toMatch(
      /^The boxes take 1 property line that the workbook's VAT return leaves out: box 1 £2,200\.00/,
    );
  });

  it("answers a quarter that holds property alone", async () => {
    const answer = await derive([sale("2025-06-02", "uk-property-total-rent", 1200, "S")], []);
    expect(answer.boxes).toMatchObject({ box1: 200, box5: 200, box6: 1000, box7: 0 });
  });

  it("leaves out the accounts that hold no supply, whatever tax code their lines carry", async () => {
    const lines = ["uk-property-tax-taken-off-rent", "uk-property-private-use-adjustment", "uk-property-balancing-charge"].map((account) =>
      sale("2025-06-01", account, 120, "S"),
    );
    expect(await derive(lines)).toEqual(tradeAlone);
  });

  it("puts a rent in the flat rate turnover, and reclaims nothing on a property cost", async () => {
    const flat = structuredClone(book);
    flat.entityInformation["diya-gl:vatFlatRateScheme"] = true;
    flat.entityInformation["diya-gl:vatFlatRatePercent"] = 10;
    const property = [
      sale("2025-06-01", "uk-property-total-rent", 900, "E"),
      purchase("2025-06-03", "uk-property-plant-and-machinery", 3000, "S"),
    ];
    const answer = await deriveVatReturn(flat, [...trade, ...property], QUARTER);
    expect(answer.scheme).toBe("flat-rate");
    expect(answer.boxes).toMatchObject({ box1: 1290, box4: 0, box6: 12900, box7: 0 });
    expect(answer.workbookDifference).toContain(
      "the workbook's VAT return, which leaves out the book's property lines, differs from it: box 1",
    );
  });

  describe.each([
    ["to 5 April", "2025-04-06", "2026-04-05"],
    ["to 31 March", "2025-04-01", "2026-03-31"],
  ])("a book %s", (_name, start, end) => {
    const dated = structuredClone(book);
    Object.assign(dated.documentInfo, { periodCoveredStart: start, periodCoveredEnd: end });
    const answered = async (account, date, periodEnd, extra) => {
      try {
        const { boxes, leftOut } = await deriveVatReturn(dated, [sale(date, account, 120, "S", extra)], { periodEnd });
        return leftOut.length > 0 ? leftOut.map((line) => [line.date, line.amount]) : boxes.box1;
      } catch (error) {
        return error.message;
      }
    };

    it.each([
      ["2025-03-31", "2025-04-30"],
      ["2025-04-01", "2025-04-30"],
      ["2025-04-06", "2025-04-30"],
      ["2025-07-01", "2025-07-31"],
      ["2026-03-31", "2026-04-30"],
      ["2026-04-01", "2026-04-30"],
      ["2026-04-06", "2026-04-30"],
    ])("treats a rent of %s as it treats a sale of that day", async (date, periodEnd) => {
      const trade = await answered("sales-product-a", date, periodEnd);
      const rent = await answered("uk-property-total-rent", date, periodEnd);
      // The workbook has one April tab, and a year to 5 April opens on it.
      if (date === "2026-04-01" && date <= end) {
        expect(trade).toMatch(/cannot be derived/);
        expect(rent).toMatch(/outside the accounting year: TXN-\d+ \(2026-04-01\)/);
        return;
      }
      expect(trade).toEqual(date < start || date > end ? [[date, 120]] : 20);
      expect(rent).toEqual(trade);
    });

    it("takes a rent of a VAT period before the year that names the period, as it takes a sale", async () => {
      const straddling = { "diya-gl:vatPeriodEnd": "2025-03-31" };
      expect(await answered("sales-product-a", "2025-03-10", "2025-04-30", straddling)).toBe(20);
      expect(await answered("uk-property-total-rent", "2025-03-10", "2025-04-30", straddling)).toBe(20);
      const inside = { "diya-gl:vatPeriodEnd": "2025-07-31" };
      expect(await answered("sales-product-a", "2025-08-02", "2025-07-31", inside)).toMatch(/falls inside the accounting period/);
      expect(await answered("uk-property-total-rent", "2025-08-02", "2025-07-31", inside)).toMatch(/falls inside the accounting period/);
    });
  });

  it("is not derived for a Basic Sole Trader book, with property or without", async () => {
    await expect(deriveVatReturn(mixedBook("bst", true), trade, QUARTER)).rejects.toThrow(/only for a Self Employed or a Company book/);
  });
});
