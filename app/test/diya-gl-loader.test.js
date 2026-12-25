// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";
import { loadDiyaGlData, parseDiyaGlData, diyaGlToScenario, extractTaxDataFromBook } from "../lib/diya-gl-loader.js";
import { validateBook } from "../lib/diya-gl-schema.js";
import { MONTH_ORDER } from "../lib/scenario-extractor.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..", "..");
const BST_DATA = resolve(ROOT, "examples", "precision-code-ltd", "bst");
const ADV_DATA = resolve(ROOT, "examples", "precision-code-ltd", "advanced");
const FULL_DATA = resolve(ROOT, "examples", "precision-code-ltd", "full");
const BRICKWORK_LTD_NONVAT = resolve(ROOT, "examples", "brickwork-pro", "ltd-nonvat");
const BRICKWORK_LTD_VAT = resolve(ROOT, "examples", "brickwork-pro", "ltd-vat");

describe("loadDiyaGlData", () => {
  it("loads book.toml and lines.jsonl from BST subset", () => {
    const { book, lines } = loadDiyaGlData(BST_DATA);
    expect(book.entityInformation.organizationIdentifier).toBe("Precision Code Trading");
    expect(lines.length).toBe(528);
  });

  it("loads full dataset", () => {
    const { book, lines } = loadDiyaGlData(FULL_DATA);
    expect(book.entityInformation.organizationIdentifier).toBe("Precision Code Ltd");
    // The land & buildings opening asset's two OB- journal lines (the asset
    // and its offsetting retained earnings entry) add to the 723 lines the
    // rest of the book carries, one more again for the cash top-up's
    // counter leg on the current account, ten more for the VAT-straddling
    // entries the periods either side of the year are returned on, and one
    // for the client entertaining invoice.
    expect(lines.length).toBe(736);
  });

  it("moves the hire purchase agreements and the leases with the period when it shifts the dates", () => {
    const { book } = loadDiyaGlData(FULL_DATA, "+P22M");
    expect(book.documentInfo.periodCoveredEnd.toISOString().slice(0, 10)).toBe("2028-01-31");
    expect(book.hpAgreements.map((agreement) => agreement.startDate)).toEqual(["2027-04-01", "2027-07-01"]);
    const leased = parseDiyaGlData(
      readFileSync(resolve(FULL_DATA, "book.toml"), "utf8") +
        '\n[[leases]]\nleaseID = "LS-PRINTER"\ncommencementDate = 2025-04-10\ntermMonths = 36\npayment = 150.0\n',
      readFileSync(resolve(FULL_DATA, "lines.jsonl"), "utf8"),
      "+P3M",
    );
    expect(leased.book.leases[0].commencementDate).toBe("2025-07-10");
  });
});

// The master states ten lines carrying diya-gl:vatPeriodEnd -- sales and
// purchases in the VAT periods either side of the accounting year. They reach
// Vat.xlsx's out-of-year entry sheets and no journal at all, so the subset
// books keep them and the loader hands them to the scenario's own straddling
// tables while every year figure is built from the rest.
describe("diyaGlToScenario — the VAT periods either side of the year", () => {
  it("splits the straddling lines out of the advanced book into the scenario's own tables", () => {
    const { book, lines } = loadDiyaGlData(ADV_DATA);
    const scenario = diyaGlToScenario(book, lines, "se");
    expect(scenario.vat_straddling_sales.map((entry) => entry.period)).toEqual(["02Y1", "03Y1", "04Y2", "05Y2", "06Y2"]);
    expect(scenario.vat_straddling_purchases.map((entry) => entry.period)).toEqual(["02Y1", "03Y1", "04Y2", "05Y2", "06Y2"]);
    expect(scenario.vat_straddling_sales.map((entry) => entry.amount)).toEqual([4800, 2400, 3600, 1800, 1200]);
  });

  it("keeps them off the year's own journals", () => {
    const { book, lines } = loadDiyaGlData(ADV_DATA);
    const scenario = diyaGlToScenario(book, lines, "se");
    const invoiced = Object.values(scenario.sales)
      .flat()
      .map((tx) => tx.invoice);
    for (const entry of scenario.vat_straddling_sales) expect(invoiced).not.toContain(entry.invoice);
  });

  it("leaves a book with no straddling line carrying no straddling table", () => {
    const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "brickwork-pro", "se-vat"));
    const scenario = diyaGlToScenario(book, lines, "se");
    expect(scenario.vat_straddling_sales).toBeUndefined();
    expect(scenario.vat_straddling_purchases).toBeUndefined();
  });
});

describe("diyaGlToScenario — BST", () => {
  let scenario;

  it("converts BST data to scenario format", () => {
    const { book, lines } = loadDiyaGlData(BST_DATA);
    scenario = diyaGlToScenario(book, lines, "bst");
    expect(scenario.metadata.product).toBe("bst");
    expect(scenario.metadata.tax_regime).toBe("se");
  });

  it("populates sales for all 12 months", () => {
    const { book, lines } = loadDiyaGlData(BST_DATA);
    scenario = diyaGlToScenario(book, lines, "bst");
    const monthsWithSales = Object.keys(scenario.sales);
    expect(monthsWithSales.length).toBe(12);
  });

  it("populates purchases for all 12 months", () => {
    const { book, lines } = loadDiyaGlData(BST_DATA);
    scenario = diyaGlToScenario(book, lines, "bst");
    const monthsWithPurchases = Object.keys(scenario.purchases);
    expect(monthsWithPurchases.length).toBe(12);
  });

  it("computes expected total_sales matching extract-scenarios output", () => {
    const { book, lines } = loadDiyaGlData(BST_DATA);
    scenario = diyaGlToScenario(book, lines, "bst");
    // From extract-scenarios: BST total_sales = 409180
    expect(scenario.expected.total_sales).toBe(409180);
  });

  it("computes expected gross_profit", () => {
    const { book, lines } = loadDiyaGlData(BST_DATA);
    scenario = diyaGlToScenario(book, lines, "bst");
    expect(scenario.expected.gross_profit).toBeDefined();
    expect(scenario.expected.gross_profit).toBeGreaterThan(0);
  });

  it("does not include bank transactions for BST", () => {
    const { book, lines } = loadDiyaGlData(BST_DATA);
    scenario = diyaGlToScenario(book, lines, "bst");
    expect(scenario.bank).toBeUndefined();
  });
});

describe("diyaGlToScenario — SE", () => {
  it("computes SE total_sales as net (gross / 1.2)", () => {
    const { book, lines } = loadDiyaGlData(ADV_DATA);
    const scenario = diyaGlToScenario(book, lines, "se");
    // From extract-scenarios: SE total_sales = 339200
    expect(scenario.expected.total_sales).toBe(339200);
  });

  it("includes bank transactions for SE", () => {
    const { book, lines } = loadDiyaGlData(ADV_DATA);
    const scenario = diyaGlToScenario(book, lines, "se");
    expect(scenario.bank).toBeDefined();
    expect(Object.keys(scenario.bank).length).toBeGreaterThan(0);
  });
});

describe("diyaGlToScenario — Ltd", () => {
  it("computes Ltd total_sales including grants (investment-grants-received)", () => {
    const { book, lines } = loadDiyaGlData(FULL_DATA);
    const scenario = diyaGlToScenario(book, lines, "ltd");
    // From extract-scenarios: Ltd total_sales = 341700
    expect(scenario.expected.total_sales).toBe(341700);
  });
});

// The v2 book tables (fixedAssets, hpAgreements, dividends, members, charges,
// stock, debtors, creditors) and diya-gl:vatRegistered, checked against the
// same scenario the extractor writes for the same master data. Parsing both
// sides through smol-toml means a bare TOML date comes back as the same kind
// of Date object on both sides, so the comparison holds the field, not its
// text representation.
describe("diyaGlToScenario — v2 tables match the extractor's own fixtures", () => {
  const fixturesDir = resolve(ROOT, "app", "test", "fixtures");
  const fullFixture = parseTOML(readFileSync(resolve(fixturesDir, "ltd-scenario-full.toml"), "utf-8"));
  const brickFixture = parseTOML(readFileSync(resolve(fixturesDir, "ltd-brickwork-pro-nonvat.toml"), "utf-8"));

  function ltdScenarioFor(dataDir) {
    const { book, lines } = loadDiyaGlData(dataDir);
    return diyaGlToScenario(book, lines, "ltd");
  }

  const fullScenario = ltdScenarioFor(FULL_DATA);
  const brickScenario = ltdScenarioFor(BRICKWORK_LTD_NONVAT);

  it("declares vat_registered from the book's own diya-gl:vatRegistered flag", () => {
    expect(fullScenario.metadata.vat_registered).toBe(fullFixture.metadata.vat_registered);
    expect(fullFixture.metadata.vat_registered).toBe(true);
    expect(brickScenario.metadata.vat_registered).toBe(brickFixture.metadata.vat_registered);
    expect(brickFixture.metadata.vat_registered).toBe(false);
  });

  it("maps the book's diya-gl:vatNumber onto business.vat_number, matching the extractor's own fixture", () => {
    expect(fullScenario.business.vat_number).toBe(fullFixture.business.vat_number);
    expect(fullFixture.business.vat_number).toBe("123456789");
  });

  it("takes the associated companies count from the book, matching the extractor's own fixture", () => {
    const vatScenario = ltdScenarioFor(BRICKWORK_LTD_VAT);
    const vatFixture = parseTOML(readFileSync(resolve(fixturesDir, "ltd-brickwork-pro-vat.toml"), "utf-8"));
    expect(vatScenario.business.associated_companies).toBe(vatFixture.business.associated_companies);
    expect(vatFixture.business.associated_companies).toBe(2);
  });

  it("takes the franked investment income from the book, matching the extractor's own fixture", () => {
    expect(fullScenario.business.franked_investment_income).toBe(fullFixture.business.franked_investment_income);
    expect(fullFixture.business.franked_investment_income).toBe(20000);
  });

  it("leaves the franked investment income unset for a book that received none, as the fixture does", () => {
    expect(brickScenario.business.franked_investment_income).toBeUndefined();
    expect(brickFixture.business.franked_investment_income).toBeUndefined();
  });

  it("leaves the associated companies count unset for a book that has none, as the fixture does", () => {
    expect(brickScenario.business.associated_companies).toBeUndefined();
    expect(brickFixture.business.associated_companies).toBeUndefined();
    expect(fullScenario.business.associated_companies).toBeUndefined();
  });

  it("leaves business.vat_number unset for a book that declares no VAT number", () => {
    expect(brickScenario.business.vat_number).toBeUndefined();
    expect(brickFixture.business.vat_number).toBeUndefined();
  });

  it.each([
    ["stock", "full"],
    ["opening_debtors", "full"],
    ["closing_debtors", "full"],
    ["opening_creditors", "full"],
    ["closing_creditors", "full"],
    ["opening_fixed_assets", "full"],
    ["hp_agreements", "full"],
    ["charges", "full"],
    ["dividend", "full"],
    ["stock", "brickwork"],
    ["opening_debtors", "brickwork"],
    ["closing_debtors", "brickwork"],
    ["opening_creditors", "brickwork"],
    ["closing_creditors", "brickwork"],
    ["opening_fixed_assets", "brickwork"],
  ])("%s (%s) equals the extractor-written fixture", (table, which) => {
    const scenario = which === "full" ? fullScenario : brickScenario;
    const fixture = which === "full" ? fullFixture : brickFixture;
    expect(scenario[table]).toEqual(fixture[table]);
  });

  it("opening_fixed_assets excludes an asset a purchase line already claims", () => {
    // BrickWork's van is bought within the year (a "fa"-coded purchase line
    // carries its diya-gl:assetID), so it reaches the Schedule through that
    // purchase, not through the opening register, and the fixture agrees:
    // BrickWork Ltd carries no opening_fixed_assets at all.
    expect(brickScenario.opening_fixed_assets).toBeUndefined();
    expect(brickFixture.opening_fixed_assets).toBeUndefined();
  });

  it("members equals the fixture, name and shares always, acquisition date where the fixture keeps it", () => {
    expect(fullScenario.members).toEqual(fullFixture.members);
    expect(brickScenario.members).toEqual(brickFixture.members);
  });

  it("hp_agreements and charges are absent from BrickWork Ltd, which declares neither table", () => {
    expect(brickScenario.hp_agreements).toBeUndefined();
    expect(brickFixture.hp_agreements).toBeUndefined();
    expect(brickScenario.charges).toBeUndefined();
    expect(brickFixture.charges).toBeUndefined();
  });

  it("dividend.declared sums every voucher a book declares, dated the first one's own board meeting", () => {
    const { book, lines } = loadDiyaGlData(FULL_DATA);
    expect(book.dividends).toHaveLength(1);
    book.dividends = [
      { boardMeetingDate: book.dividends[0].boardMeetingDate, amount: book.dividends[0].amount },
      { boardMeetingDate: new Date("2026-06-30"), amount: 4000 },
    ];
    const scenario = diyaGlToScenario(book, lines, "ltd");
    expect(scenario.dividend).toEqual({
      board_meeting: fullFixture.dividend.board_meeting,
      declared: fullFixture.dividend.declared + 4000,
    });
  });
});

describe("extractTaxDataFromBook", () => {
  it("converts book.toml tax fields to app/data format (SE shape)", () => {
    const { book } = loadDiyaGlData(BST_DATA);
    const taxData = extractTaxDataFromBook(book);
    expect(taxData.income_tax.personal_allowance).toBe(12570);
    expect(taxData.income_tax.basic_rate).toBe(0.2);
    expect(taxData.income_tax.higher_rate).toBe(0.4);
    expect(taxData.income_tax.basic_band_end).toBe(37700);
  });

  it("converts NI rates", () => {
    const { book } = loadDiyaGlData(BST_DATA);
    const taxData = extractTaxDataFromBook(book);
    expect(taxData.national_insurance).toBeDefined();
    expect(taxData.national_insurance.class4_lower_limit).toBeDefined();
  });

  it("emits SE capital_allowances shape with writing_down_allowance and the special rate pool's rate", () => {
    const { book } = loadDiyaGlData(BST_DATA);
    const taxData = extractTaxDataFromBook(book, "se");
    expect(taxData.capital_allowances.writing_down_allowance).toBeDefined();
    expect(taxData.capital_allowances.writing_down_allowance_special).toBe(0.06);
    expect(taxData.capital_allowances.writing_down_allowance_main).toBeUndefined();
    expect(taxData.capital_allowances.full_expensing_rate).toBeUndefined();
  });

  it("emits Ltd capital_allowances shape with main/special WDA and full_expensing_rate", () => {
    const { book } = loadDiyaGlData(FULL_DATA);
    const taxData = extractTaxDataFromBook(book, "ltd");
    expect(taxData.capital_allowances.writing_down_allowance_main).toBe(0.18);
    expect(taxData.capital_allowances.writing_down_allowance_special).toBe(0.06);
    expect(taxData.capital_allowances.full_expensing_rate).toBe(1);
    expect(taxData.capital_allowances.writing_down_allowance).toBeUndefined();
  });

  it("takes the full expensing rate and the marginal relief fraction from the tax year file when the book states neither", () => {
    const { book } = loadDiyaGlData(FULL_DATA); // periodCoveredEnd 2026-03-31 -> ltd-2025
    const taxData = extractTaxDataFromBook(book, "ltd");
    expect(taxData.capital_allowances.full_expensing_rate).toBe(1);
    expect(taxData.corporation_tax.marginal_relief_fraction).toBe(0.015);
  });

  it("takes no full expensing and no marginal relief for a company year before 1 April 2023", () => {
    const { book } = loadDiyaGlData(FULL_DATA);
    const before2023 = { ...book, documentInfo: { ...book.documentInfo, periodCoveredEnd: new Date("2022-03-31") } };
    const taxData = extractTaxDataFromBook(before2023, "ltd");
    expect(taxData.capital_allowances.full_expensing_rate).toBe(0);
    expect(taxData.corporation_tax.marginal_relief_fraction).toBe(0);
  });

  it("prefers the full expensing rate the book states", () => {
    const { book } = loadDiyaGlData(FULL_DATA);
    const stated = { ...book, tax: { ...book.tax, capitalAllowances: { ...book.tax?.capitalAllowances, firstYearAllowanceRate: 0.5 } } };
    expect(extractTaxDataFromBook(stated, "ltd").capital_allowances.full_expensing_rate).toBe(0.5);
  });

  // Depreciation rates are not a field book.toml carries, so every product
  // reads them off the app/data/<year>.toml file its own period falls in --
  // the same file --years names -- rather than leaving them out (as bst, se
  // and taxi did) or hardcoding standard rates (as the old ltd branch did).
  it("derives a depreciation table for bst, se and taxi from the book's own period", () => {
    const { book } = loadDiyaGlData(BST_DATA); // periodCoveredEnd 2026-03-31 -> se-2025-2026
    for (const product of [undefined, "bst", "taxi", "se"]) {
      const taxData = extractTaxDataFromBook(book, product);
      expect(taxData.depreciation, `product ${product}`).toEqual({
        land_and_property: 0,
        plant_and_machinery: 0.1,
        fixtures_and_fittings: 0.2,
        computer_equipment: 0.33,
        motor_vehicles: 0.25,
      });
    }
  });

  it("still derives a depreciation table for ltd, from the ltd tax-year file rather than a hardcoded copy", () => {
    const { book } = loadDiyaGlData(FULL_DATA); // periodCoveredEnd 2026-03-31 -> ltd-2025
    const taxData = extractTaxDataFromBook(book, "ltd");
    expect(taxData.depreciation).toEqual({
      land_and_property: 0,
      plant_and_machinery: 0.1,
      fixtures_and_fittings: 0.2,
      computer_equipment: 0.33,
      motor_vehicles: 0.25,
    });
  });

  it("throws rather than deriving a depreciation table for a book with no accounting period", () => {
    const { book } = loadDiyaGlData(BST_DATA);
    const noPeriod = { ...book, documentInfo: { ...book.documentInfo, periodCoveredEnd: undefined } };
    expect(() => extractTaxDataFromBook(noPeriod, "se")).toThrow(/periodCoveredEnd/);
  });

  it("throws rather than deriving a depreciation table for a period no tax-year file covers", () => {
    const { book } = loadDiyaGlData(BST_DATA);
    const outOfRange = { ...book, documentInfo: { ...book.documentInfo, periodCoveredEnd: new Date("1999-03-31") } };
    expect(() => extractTaxDataFromBook(outOfRange, "se")).toThrow(/no tax-year file covers/);
  });
});

describe("tax year 2027-28 (year end 2028-04-05)", () => {
  const { book } = loadDiyaGlData(BST_DATA);
  const yearEnd2028 = { ...book, documentInfo: { ...book.documentInfo, periodCoveredEnd: new Date("2028-04-05") } };

  it.each(["bst", "taxi", "se"])("derives a depreciation table for %s", (product) => {
    const taxData = extractTaxDataFromBook(yearEnd2028, product);
    expect(taxData.depreciation.plant_and_machinery).toBe(0.1);
  });

  it("states the frozen thresholds and the carried-forward Class 2 figures", () => {
    const file = parseTOML(readFileSync(resolve(ROOT, "app", "data", "se-2027-2028.toml"), "utf8"));
    expect(file.tax_year.label).toBe("2027-28");
    expect(file.income_tax).toMatchObject({
      personal_allowance: 12570,
      basic_band_end: 37700,
      higher_band_end: 125140,
      personal_allowance_taper_threshold: 100000,
    });
    expect(file.national_insurance).toMatchObject({
      class4_lower_limit: 12570,
      class4_upper_limit: 50270,
      class2_weekly_rate: 3.65,
      class2_small_profits_threshold: 7105,
    });
    expect(file.mileage).toMatchObject({ higher_rate_pence: 0.55, lower_rate_pence: 0.25 });
    expect(file.vat.registration_threshold).toBe(90000);
  });
});

describe("extractTaxDataFromBook with rates the book does not state", () => {
  const { book } = loadDiyaGlData(BST_DATA);
  const bookWithoutRates = (periodCoveredEnd) => ({
    ...book,
    documentInfo: { ...book.documentInfo, periodCoveredEnd: new Date(periodCoveredEnd) },
    tax: { ...book.tax, mileage: undefined, nationalInsurance: { class2WeeklyRate: 3.5 } },
  });

  it.each([
    ["2026-03-31", 0.45],
    ["2027-03-31", 0.55],
  ])("takes the mileage rate of the tax year ending %s", (periodCoveredEnd, expectedFirst10000) => {
    const taxData = extractTaxDataFromBook(bookWithoutRates(periodCoveredEnd), "se");
    expect(taxData.mileage.higher_rate_pence).toBe(expectedFirst10000);
    expect(taxData.mileage.lower_rate_pence).toBe(0.25);
  });

  it("takes the Class 4 rates and limits of the book's tax year", () => {
    const taxData = extractTaxDataFromBook(bookWithoutRates("2027-03-31"), "se");
    expect(taxData.national_insurance).toMatchObject({
      class4_lower_rate: 0.06,
      class4_lower_limit: 12570,
      class4_upper_rate: 0.02,
      class4_upper_limit: 50270,
    });
  });

  it("prefers a rate the book states", () => {
    const stated = { ...bookWithoutRates("2027-03-31"), tax: { ...book.tax, mileage: { carFirst10000: 0.5, carOver10000: 0.3 } } };
    const taxData = extractTaxDataFromBook(stated, "se");
    expect(taxData.mileage).toMatchObject({ higher_rate_pence: 0.5, lower_rate_pence: 0.3 });
  });
});

describe("one total of expenses", () => {
  it("is no disallowable share: a workbook and its figures take nothing from it", () => {
    const { book, lines } = loadDiyaGlData(ADV_DATA);
    const chosen = structuredClone(book);
    chosen.tax.selfEmployment.consolidatedExpenses = true;
    expect(validateBook(chosen)).toMatchObject({ valid: true });
    expect(diyaGlToScenario(chosen, lines, "se")).toEqual(diyaGlToScenario(book, lines, "se"));
    delete chosen.tax.selfEmployment;
    chosen.tax.selfEmployment = { consolidatedExpenses: true };
    expect(diyaGlToScenario(chosen, lines, "se").disallowable).toBeUndefined();
  });
});
