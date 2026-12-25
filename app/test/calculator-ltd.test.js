// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// The Limited Company checks, run against the JS engine instead of a
// recalculated workbook. checkCompliance() states every relation the Excel
// reconciliation asserts, and each one anchors to a figure the fixture
// carries rather than to another figure the same engine produced, so a check
// that passes here is the same evidence it is over there. Running the whole
// set one test at a time names the relation that broke rather than the file.

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { calculateLtdResults } from "../lib/calculators/ltd.js";
import { apportionCorporationTax } from "../lib/tax/corporation-tax.js";
import { loadDiyaGlData, diyaGlToScenario } from "../lib/diya-gl-loader.js";
import { loadScenario } from "../lib/scenario-loader.js";
import { calculateExpectedTax } from "../lib/tax/income-tax.js";
import { calculatedResultsFor } from "../bin/export.js";
import { runBookChecks } from "../lib/book-checks.js";
import { toExcelSerial } from "../lib/spreadsheet-runner.js";
import { PAYSLIP_PRINT_PERIOD, PAYSLIP_PRINT_SHEET, PAYSLIP_PRINT_CELLS, payslipsWagesPaidCell } from "../lib/payslips-layout.js";
import * as ltd from "../products/ltd.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..", "..");
const APP_DIR = resolve(__dirname, "..");

function taxDataFor(years) {
  return parseTOML(readFileSync(resolve(APP_DIR, "data", `${years}.toml`), "utf8"));
}

// One package run: the fixture in, the JS engine's cell map and the verdicts
// checkCompliance() reaches on it out. Mirrors what report.js --data does.
function runFixture({ dataDir, years, offset }) {
  const { book, lines } = loadDiyaGlData(resolve(ROOT, dataDir), offset);
  const taxData = taxDataFor(years);
  const scenario = diyaGlToScenario(book, lines, "ltd");
  const merged = { ...scenario, ...scenario.expected };
  const results = calculateFromDiyaGl(book, lines, "ltd", taxData, scenario);
  const yearEnd = new Date(book.documentInfo.periodCoveredEnd).toISOString().slice(0, 10);
  const checks = ltd.checkCompliance({ ...results }, merged, taxData, calculateExpectedTax, yearEnd);
  return { book, lines, taxData, scenario, merged, results, checks, yearEnd };
}

// The checks the shipped workbook cannot pass, whichever engine computes it.
// Both sides reach the same verdict on each, so the roundtrip scores them
// equal; they are gaps in the templates, not in this engine.
const SHEET_LIMITATION_GAPS = [];

const FIXTURES = [
  // The Precision Code year the roundtrip job runs, at the March year end and
  // the tax year the package is generated for.
  {
    name: "ltd-scenario-full",
    dataDir: "examples/precision-code-ltd/full",
    years: "ltd-2024",
    offset: "-P1Y",
    knownGaps: SHEET_LIMITATION_GAPS,
  },
  { name: "ltd-brickwork-pro-vat", dataDir: "examples/brickwork-pro/ltd-vat", years: "ltd-2026", knownGaps: SHEET_LIMITATION_GAPS },
  {
    name: "ltd-brickwork-pro-nonvat",
    dataDir: "examples/brickwork-pro/ltd-nonvat",
    years: "ltd-2026",
    knownGaps: SHEET_LIMITATION_GAPS,
  },
];

describe.each(FIXTURES)("Ltd compliance checks on $name", (fixture) => {
  const run = runFixture(fixture);
  const gaps = new Set(fixture.knownGaps);

  it("states a check for every relation the reconciliation asserts", () => {
    expect(run.checks.length).toBeGreaterThan(500);
  });

  it("fails only the checks the scenario has no data for", () => {
    expect(
      run.checks
        .filter((check) => !check.pass)
        .map((check) => check.name)
        .sort(),
    ).toEqual([...gaps].sort());
  });

  it.each(run.checks.map((check, index) => [`${index}. ${check.name}`, check]))("%s", (_name, check) => {
    expect(check.pass).toBe(!gaps.has(check.name));
  });
});

// ── The statutory figures, hand-computed ───────────────────────────────────
//
// Every figure below is worked out from the fixture by hand and cross-checked
// against the recalculated Excel package for the same year, so neither side
// of the comparison is the engine restating itself.
describe("Precision Code Ltd, year ended 31 March 2025", () => {
  const run = runFixture(FIXTURES[0]);
  const ct = run.results.CorporationTax;
  const ct600 = run.results.CT600;
  const pl = run.results["MnthP&L"];

  it("claims the same allowance on new plant whatever full expensing rate the tax data carries", () => {
    const { book, lines, taxData, scenario } = run;
    expect(taxData.capital_allowances.full_expensing_rate).toBe(1);
    const withoutRate = { ...taxData, capital_allowances: { ...taxData.capital_allowances, full_expensing_rate: 0 } };
    const other = calculateFromDiyaGl(book, lines, "ltd", withoutRate, scenario);
    expect(other.CorporationTax.I15).toBe(ct.I15);
    expect(other.CorporationTax.K20).toBe(ct.K20);
  });

  it("charges the year on the operating profit plus the non-deductible add-backs", () => {
    expect(pl.B43).toBeCloseTo(169288.017, 2);
    expect(ct.K5).toBeCloseTo(169288.017, 2);
    // Goodwill written off 3,000, bought outside the scope of VAT, depreciation 13,740 (the schedule's charge
    // on the van and the laptop brought forward plus the new plant), and the
    // client dinner, 350 gross, 291.67 net, which the accounts carry beside
    // advertising and the computation adds back in full.
    expect(ct.I7).toBeCloseTo(3000, 2);
    expect(ct.I8).toBeCloseTo(13740, 2);
    expect(ct.I9).toBeCloseTo(291.67, 2);
    // The van is sold for 172 less than its book value, a capital loss.
    expect(ct.I6).toBeCloseTo(172, 2);
    expect(ct.K10).toBeCloseTo(17203.67, 2);
    expect(ct.K12).toBeCloseTo(186491.68, 2);
  });

  it("deducts the capital allowances, taking the van's sale off the pool", () => {
    // 52,500 of new plant claims the whole cost. The van brought forward a
    // written down value of 24,000 and is sold in the year for 12,500 net of
    // VAT: the proceeds come off the pool before any writing down allowance,
    // and the 11,500 left writes down at 18% while the trade goes on.
    expect(ct.I15).toBeCloseTo(52500, 2);
    expect(ct.I17).toBeCloseTo(2070, 2);
    expect(ct.I18).toBeCloseTo(0, 2);
    expect(ct.K20).toBeCloseTo(54570, 2);
    expect(ct.K22).toBeCloseTo(131921.68, 2);
  });

  it("charges the bank interest as received, the bank having deducted no tax", () => {
    // Banks pay interest gross, so the 275 the accounts carry is what the
    // computation charges, and no tax deducted at source is credited.
    expect(pl.B44).toBeCloseTo(275, 2);
    expect(ct.K24).toBeCloseTo(275, 2);
    expect(ct.K37).toBeCloseTo(0, 2);
  });

  it("reaches the chargeable profit the CT600 files", () => {
    expect(ct.K28).toBeCloseTo(132196.68, 2);
    expect(ct600.AJ92).toBeCloseTo(132196.68, 2);
    expect(ct600.AJ110).toBeCloseTo(132196.68, 2);
    expect(ct600.N126).toBeCloseTo(132196.68, 2);
  });

  it("charges one financial year at the main rate less marginal relief", () => {
    expect(ct.A33).toBe(365);
    expect(ct.A34).toBe(0);
    expect(ct.E33).toBe(2024);
    expect(ct.G33).toBe(25);
    // The company received 20,000 of exempt distributions, so augmented
    // profits are 152,196.68 against a chargeable 132,196.68. 132,196.68 at
    // 25% is 33,049.17; relief is (250,000 - 152,196.68) x 3/200, scaled by
    // 132,196.68 / 152,196.68. Both figures are inside the band, so the
    // distributions take relief away without being taxed.
    expect(ct.K29).toBeCloseTo(20000, 2);
    expect(ct.K30).toBeCloseTo(152196.68, 2);
    expect(ct.J33).toBeCloseTo(33049.17, 2);
    expect(ct.L33).toBeCloseTo(1274.27, 2);
    expect(ct.K35).toBeCloseTo(31774.9, 2);
    expect(ct.K39).toBeCloseTo(31774.9, 2);
  });

  it("files the same charge on the CT600 boxes", () => {
    expect(ct600.C126).toBe(2024);
    expect(ct600.AA126).toBe(25);
    expect(ct600.AJ126).toBeCloseTo(ct.J33, 6);
    expect(ct600.AJ131).toBeCloseTo(ct.J33 + ct.J34, 6);
    expect(ct600.Y133).toBeCloseTo(ct.L33 + ct.L34, 6);
    expect(ct600.Y135).toBeCloseTo(31774.9, 2);
    expect(ct600.AJ145).toBeCloseTo(ct.K35, 6);
    expect(ct600.AJ154).toBeCloseTo(ct.K37, 6);
    expect(ct600.AJ159).toBeCloseTo(31774.9, 2);
    expect(ct600.AJ166).toBeCloseTo(31774.9, 2);
    expect(ct600.AK66).toBeCloseTo(341700, 2);
    expect(ct600.Z114).toBeCloseTo(20000, 2);
    // The effective rate the form states: the charge over the profit.
    expect(ct600.W137).toBeCloseTo(24.04, 2);
  });

  it("publishes the statutory accounts the working sheet feeds", () => {
    const pubPl = run.results["PubP&L"];
    const balanceSheet = run.results.PubBalSht;
    expect(pubPl.F9).toBeCloseTo(341700, 2);
    expect(pubPl.F50).toBeCloseTo(31774.9, 2);
    expect(pubPl.F54).toBeCloseTo(122788.117, 2);
    // The land & buildings asset (cost 200,000, depreciation 40,000 brought
    // forward) sits in opening_fixed_assets rather than the year's additions
    // or disposals, and its class depreciates at 0% (ltd-2024.toml), so it
    // carries its whole net book value, 160,000, into this figure with no
    // in-year movement: 48,990 + 160,000 = 208,990.
    expect(balanceSheet.F6).toBeCloseTo(208990, 2);
    expect(balanceSheet.F33).toBeCloseTo(balanceSheet.F39, 6);
  });
});

// ── The trial balance closes ───────────────────────────────────────────────
describe.each(FIXTURES)("Trial balance on $name", (fixture) => {
  const run = runFixture(fixture);

  it("balances to nil across the whole chart", () => {
    expect(run.results.TrialBalance.EJ91).toBeCloseTo(0, 2);
  });

  it("balances the opening column to nil as well", () => {
    expect(run.results.TrialBalance.D91).toBeCloseTo(0, 2);
  });
});

// ── The payroll year a book with no tax data derives itself ────────────────
// A year with no sales and no trading profit still receives bank interest.
describe("a year whose only profit is bank interest", () => {
  const { book, lines } = loadDiyaGlData(resolve(ROOT, FIXTURES[0].dataDir), FIXTURES[0].offset);
  const taxData = taxDataFor(FIXTURES[0].years);
  const noSales = lines.filter((line) => line.sourceJournalID !== "sales");
  const scenario = diyaGlToScenario(book, noSales, "ltd");
  const results = calculateFromDiyaGl(book, noSales, "ltd", taxData, scenario);
  const ct = results.CorporationTax;
  const ct600 = results.CT600;

  it("makes a trading loss and receives interest", () => {
    expect(ct.K22).toBeLessThan(0);
    expect(ct.K24).toBeCloseTo(275, 2);
  });

  it("states the trading loss arising in box 780 and nothing in box 155", () => {
    expect(ct600.Q206).toBeCloseTo(-ct.K22, 2);
    expect(ct600.Q206).toBeGreaterThan(0);
    expect(ct600.Z70 ?? 0).toBe(0);
  });

  it("states box 235 as box 165 plus box 170, the interest alone", () => {
    expect(ct600.AJ74).toBe(0);
    expect(ct600.AJ76).toBeCloseTo(275, 2);
    expect(ct600.AJ92).toBeCloseTo(ct600.AJ74 + ct600.AJ76, 6);
  });

  it("sets the loss against the interest in box 30, leaving no chargeable profit", () => {
    expect(ct600.Z98).toBeCloseTo(275, 2);
    expect(ct600.AJ110).toBe(0);
  });

  it("passes every CT600 verdict", () => {
    const merged = { ...scenario, ...scenario.expected };
    const yearEnd = new Date(book.documentInfo.periodCoveredEnd).toISOString().slice(0, 10);
    const checks = ltd.checkCompliance({ ...results }, merged, taxData, calculateExpectedTax, yearEnd);
    expect(checks.filter((check) => check.name.startsWith("CT600:") && !check.pass).map((check) => check.name)).toEqual([]);
  });
});

describe("the payroll year a book with no financial year data falls back on", () => {
  function payrollAnchorFor(periodCoveredEnd, taxData = {}) {
    const results = calculateLtdResults({ documentInfo: { periodCoveredEnd } }, [], taxData, {});
    return results["Payslips.xlsx!Admin"].B2;
  }

  it("agrees with the writer's targetStartYear rule for a January, a March and an October year end", () => {
    // cellWrites (app/products/ltd.js) opens the payroll year at
    // targetStartYear for a January to March year end and at
    // targetStartYear + 1 otherwise, where targetStartYear is the year
    // end's own calendar year minus one (product-workbook.js).
    expect(payrollAnchorFor("2026-01-31")).toBe(45753); // 2025-04-06
    expect(payrollAnchorFor("2026-03-31")).toBe(45753); // 2025-04-06
    expect(payrollAnchorFor("2026-10-31")).toBe(46118); // 2026-04-06
  });

  it("takes the payroll year from financial_year.start when the tax data carries one, whatever the year end", () => {
    const taxData = { financial_year: { start: "2024-04-01" } };
    expect(payrollAnchorFor("2026-01-31", taxData)).toBe(45388); // 2024-04-06
    expect(payrollAnchorFor("2026-03-31", taxData)).toBe(45388);
    expect(payrollAnchorFor("2026-10-31", taxData)).toBe(45388);
  });
});

describe("the associated companies count on the derived sheets", () => {
  const taxData = taxDataFor("ltd-2026");
  const book = { documentInfo: { periodCoveredEnd: "2026-03-31" } };

  function derivedFor(associatedCompanies) {
    const scenario = associatedCompanies === undefined ? {} : { business: { associated_companies: associatedCompanies } };
    return calculateLtdResults(book, [], taxData, scenario);
  }

  it("reaches Admin P14 and the two CT600 boxes from the scenario's business block", () => {
    const results = derivedFor(3);
    expect(results.Admin.P14).toBe(3);
    expect(results.CT600.Y118).toBe(3);
  });

  it("is none when the business block does not state one, so a book without the figure is unchanged", () => {
    const results = derivedFor(undefined);
    expect(results.Admin.P14).toBe(0);
    expect(results.CT600.Y118).toBe(0);
  });

  it("divides both marginal relief limits, so a company with associates pays more on the same profit", () => {
    const fy2025 = {
      smallProfitsRatePercent: 19,
      mainRatePercent: 25,
      marginalReliefFraction: 0.015,
      lowerLimit: 50000,
      upperLimit: 250000,
    };
    const rates = { perYear: [fy2025] };
    const years = [{ year: 2025, days: 365 }];
    const alone = apportionCorporationTax(100000, years, 365, rates);
    const withThree = apportionCorporationTax(100000, years, 365, { ...rates, associatedCompanies: 3 });

    // Alone the limits are 50,000 and 250,000, so 100,000 sits in the
    // marginal band and relief is (250,000 - 100,000) x 0.015. With three
    // associates they become 12,500 and 62,500, so the profit is above the
    // upper limit, no relief is due and the whole charge is at the main rate.
    expect(alone.rows[0].marginalRelief).toBeCloseTo(2250, 2);
    expect(withThree.rows[0].marginalRelief).toBe(0);
    expect(withThree.rows[0].tax).toBeGreaterThan(alone.rows[0].tax);
  });
});

// ── A period straddling a small profits rate change ────────────────────────
//
// Every financial year from 2019 to 2027 charged 19%, so the two Admin rate
// cells hold the same figure on every shipped package. This builds a year
// whose predecessor charged 16% and follows it from the tax data to the two
// tax rows and the checks that hold each row to its own year.

describe("a period straddling a small profits rate change", () => {
  const book = { documentInfo: { periodCoveredEnd: "2026-10-31" } };
  function twoRateTaxData() {
    const taxData = taxDataFor("ltd-2026");
    taxData.corporation_tax_previous_financial_year = { ...taxData.corporation_tax_previous_financial_year, small_profits_rate: 0.16 };
    return taxData;
  }

  it("gives the first tax row the year before's rate and the second the year end's", () => {
    const results = calculateLtdResults(book, [], twoRateTaxData(), {});
    expect(results.Admin.K6).toBe(2025);
    expect(results.Admin.K7).toBe(2026);
    expect(results.Admin.P6).toBe(16);
    expect(results.Admin.P7).toBe(19);
  });

  it("holds both rows to the same figure when the two years charged the same rate", () => {
    const results = calculateLtdResults(book, [], taxDataFor("ltd-2026"), {});
    expect(results.Admin.P6).toBe(19);
    expect(results.Admin.P7).toBe(19);
  });

  // BrickWork Pro Ltd VAT read seven months on, so its year ends on
  // 31 October 2026 and its period straddles 1 April with a profit to charge
  // on both rows.
  it("charges each row at its own year's rate, and names the row that carries the wrong one", () => {
    const taxData = twoRateTaxData();
    const { book: brick, lines } = loadDiyaGlData(resolve(ROOT, "examples", "brickwork-pro", "ltd-vat"), "+P7M");
    const scenario = diyaGlToScenario(brick, lines, "ltd");
    const merged = { ...scenario, ...scenario.expected };
    const failuresFor = (mutate) => {
      const results = calculateFromDiyaGl(brick, lines, "ltd", taxData, scenario);
      mutate(results);
      return ltd
        .checkCompliance({ ...results }, merged, taxData, calculateExpectedTax, "2026-10-31")
        .filter((check) => !check.pass)
        .map((check) => check.name)
        .sort();
    };

    const intact = calculateFromDiyaGl(brick, lines, "ltd", taxData, scenario);
    expect(intact.CorporationTax.G33).toBe(16);
    expect(intact.CorporationTax.G34).toBe(19);

    const clean = new Set(failuresFor(() => {}));
    expect(clean.has("CT: first tax row small profits rate = what its own financial year charged")).toBe(false);

    const flipped = failuresFor((results) => {
      results.Admin.P6 = 19;
    }).filter((name) => !clean.has(name));
    expect(flipped).toEqual([
      "CT: first tax row rate = the rate its share of the augmented profits falls in",
      "CT: first tax row small profits rate = what its own financial year charged",
    ]);
  });
});

// ── A period straddling the FY2022 rate change ────────────────────────
//
// FY2022 charged 19% flat with no marginal relief; FY2023 charges 25% with
// relief between 50,000 and 250,000. Precision Code Ltd read two years and
// eight months back ends its year on 31 July 2023, so 243 of its 365 days
// belong to FY2022 and 122 to FY2023, and the two rows charge differently.

describe("a period straddling the FY2022 rate change", () => {
  const YEAR_END = "2023-07-31";
  const FIRST_ROW_DAYS = 243;
  const SECOND_ROW_DAYS = 122;

  function straddle() {
    const taxData = taxDataFor("ltd-2023");
    const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples/precision-code-ltd/full"), "-P2Y8M");
    const scenario = diyaGlToScenario(book, lines, "ltd");
    return { taxData, book, lines, scenario, merged: { ...scenario, ...scenario.expected } };
  }

  function resultsFor() {
    const { taxData, book, lines, scenario } = straddle();
    return calculateFromDiyaGl(book, lines, "ltd", taxData, scenario);
  }

  it("gives each Admin row its own financial year's rates, limits and relief fraction", () => {
    const { Admin } = resultsFor();
    const { taxData } = straddle();
    expect(Admin.K6).toBe(2022);
    expect(Admin.K7).toBe(2023);
    expect([Admin.R6, Admin.S6, Admin.T6, Admin.U6]).toEqual([
      Math.round(taxData.corporation_tax_previous_financial_year.main_rate * 100),
      taxData.corporation_tax_previous_financial_year.marginal_relief_fraction,
      taxData.corporation_tax_previous_financial_year.small_profits_limit,
      taxData.corporation_tax_previous_financial_year.main_rate_limit,
    ]);
    expect([Admin.R7, Admin.S7, Admin.T7, Admin.U7]).toEqual([
      Math.round(taxData.corporation_tax.main_rate * 100),
      taxData.corporation_tax.marginal_relief_fraction,
      taxData.corporation_tax.small_profits_limit,
      taxData.corporation_tax.main_rate_limit,
    ]);
    // The two rows carrying the same figures is the defect this table ends.
    expect(Admin.R6).not.toBe(Admin.R7);
    expect(Admin.S6).not.toBe(Admin.S7);
    expect(Admin.T6).not.toBe(Admin.T7);
    expect(Admin.U6).not.toBe(Admin.U7);
  });

  it("charges the FY2022 days flat at 19% and the FY2023 days at 25% less relief", () => {
    const { CorporationTax } = resultsFor();
    expect(CorporationTax.A33).toBe(FIRST_ROW_DAYS);
    expect(CorporationTax.A34).toBe(SECOND_ROW_DAYS);
    expect(CorporationTax.G33).toBe(19);
    expect(CorporationTax.G34).toBe(25);
    // FY2022 had no relief to give, at any profit.
    expect(CorporationTax.L33).toBe(0);
    expect(CorporationTax.L34).toBeGreaterThan(0);
    // The first row's whole share at 19%, worked from the chargeable profit
    // and the day split rather than from the row beside it.
    expect(CorporationTax.J33).toBeCloseTo((CorporationTax.K28 * FIRST_ROW_DAYS * 0.19) / 365, 6);
    expect(CorporationTax.I33).toBe(CorporationTax.J33);
  });

  it("names exactly the checks a row carrying the year end's figures breaks", () => {
    const { taxData, book, lines, scenario, merged } = straddle();
    const failuresFor = (mutate) => {
      const results = calculateFromDiyaGl(book, lines, "ltd", taxData, scenario);
      mutate(results);
      return new Set(
        ltd
          .checkCompliance({ ...results }, merged, taxData, calculateExpectedTax, YEAR_END)
          .filter((entry) => !entry.pass)
          .map((entry) => entry.name),
      );
    };
    const clean = failuresFor(() => {});
    const broken = (mutate) => [...failuresFor(mutate)].filter((name) => !clean.has(name)).sort();

    expect(clean.size, [...clean].join(", ")).toBe(0);

    expect(broken((results) => (results.Admin.R6 = results.Admin.R7))).toEqual([
      "CT: first tax row main rate = what its own financial year charged",
      "CT: first tax row rate = the rate its share of the augmented profits falls in",
    ]);
    expect(broken((results) => (results.Admin.S6 = results.Admin.S7))).toEqual([
      "CT: first tax row marginal relief fraction = what its own financial year charged",
    ]);
    expect(broken((results) => (results.Admin.T6 = results.Admin.T7))).toEqual([
      "CT: first tax row marginal relief lower limit = what its own financial year charged",
    ]);
    expect(broken((results) => (results.Admin.U6 = results.Admin.U7))).toEqual([
      "CT: first tax row marginal relief upper limit = what its own financial year charged",
    ]);
  });

  // What the shipped Jul23 package charges: the first row on the year end's
  // main rate, limits and relief fraction, which is 243 days of FY2022 taxed
  // at 25% with a relief FY2022 never gave.
  it("fails the charge against the statutory computation when the first row takes the year end's figures", () => {
    const { taxData, book, lines, scenario, merged } = straddle();
    const charged = (mutate) => {
      const results = calculateFromDiyaGl(book, lines, "ltd", taxData, scenario);
      mutate(results);
      const checks = ltd.checkCompliance({ ...results }, merged, taxData, calculateExpectedTax, YEAR_END);
      return {
        charge: results.CorporationTax.K35,
        failed: checks
          .filter((entry) => !entry.pass)
          .map((entry) => entry.name)
          .sort(),
      };
    };

    const asShipped = charged((results) => {
      const ct = results.CorporationTax;
      const share = ct.A33 / ct.A35;
      const augmentedShare = ct.K30 * share;
      ct.G33 = results.Admin.R7;
      ct.J33 = (ct.F33 * results.Admin.R7) / 100;
      ct.L33 = ((results.Admin.U7 * share - augmentedShare) * ct.F33 * results.Admin.S7) / augmentedShare;
      ct.I33 = ct.J33 - ct.L33;
      ct.K35 = Math.round((ct.I33 + ct.I34) * 100) / 100;
      for (const column of ["R", "S", "T", "U"]) results.Admin[`${column}6`] = results.Admin[`${column}7`];
    });

    const asDue = charged(() => {});
    expect(asShipped.charge - asDue.charge).toBeCloseTo(4432.27, 2);
    expect(asShipped.failed).toEqual([
      "CT600: corporation tax = first tax row gross tax",
      "CT600: marginal rate relief = the working sheet's relief",
      "CT600: tax net of marginal relief = the working sheet's charge",
      "CT600: tax rate = first tax row rate",
      "CT: Tax outstanding = CT less tax deducted at source",
      "CT: charge for the year = the statutory computation with marginal relief",
      "CT: first tax row main rate = what its own financial year charged",
      "CT: first tax row marginal relief fraction = what its own financial year charged",
      "CT: first tax row marginal relief lower limit = what its own financial year charged",
      "CT: first tax row marginal relief upper limit = what its own financial year charged",
      "Fixed asset note: corporation tax for the year = CT charge",
      "Trial Balance: corporation tax creditor = opening plus the year's charge, less the interest tax credit and the payments coded RT",
    ]);
  });
});

// ── Every check is breakable ───────────────────────────────────────────────
//
// A check that cannot fail is not a check. Each case below corrupts one
// figure the engine reads and asserts the exact set of checks that flips, so
// a relation quietly comparing a value with itself would show up as an empty
// failure set.
describe("a corrupted figure flips the checks that read it, and no others", () => {
  const intact = runFixture(FIXTURES[0]);

  function failuresAfter(mutate) {
    const { book, lines } = loadDiyaGlData(resolve(ROOT, FIXTURES[0].dataDir), FIXTURES[0].offset);
    const taxData = taxDataFor(FIXTURES[0].years);
    const scenario = diyaGlToScenario(book, lines, "ltd");
    const merged = { ...scenario, ...scenario.expected };
    const results = calculateFromDiyaGl(book, lines, "ltd", taxData, scenario);
    mutate(results);
    const yearEnd = new Date(book.documentInfo.periodCoveredEnd).toISOString().slice(0, 10);
    return ltd
      .checkCompliance({ ...results }, merged, taxData, calculateExpectedTax, yearEnd)
      .filter((check) => !check.pass)
      .map((check) => check.name)
      .sort();
  }

  const alreadyFailing = new Set(intact.checks.filter((check) => !check.pass).map((check) => check.name));
  const flippedBy = (mutate) => failuresAfter(mutate).filter((name) => !alreadyFailing.has(name));

  it("names the monthly sales tie when April's net total moves", () => {
    expect(
      flippedBy((results) => {
        results["Sales.xlsx!Apr"].H1 += 1000;
      }),
    ).toEqual(["P&L Apr turnover = Sales.xlsx Apr net less bad debts and asset sales", "Vatinterface D6: Apr sales net = Sales.xlsx Apr"]);
  });

  it("names the tax chain when the corporation tax charge moves", () => {
    expect(
      flippedBy((results) => {
        results.CorporationTax.K35 += 100;
      }),
    ).toEqual([
      "CT600: tax net of marginal relief = the working sheet's charge",
      "CT: Tax outstanding = CT less tax deducted at source",
      "CT: charge for the year = the statutory computation with marginal relief",
      "CT: charge for the year = the two tax rows",
      "Fixed asset note: corporation tax for the year = CT charge",
      "Trial Balance: corporation tax creditor = opening plus the year's charge, less the interest tax credit and the payments coded RT",
    ]);
  });

  it("names the augmented profits chain when the franked investment income moves", () => {
    expect(
      flippedBy((results) => {
        results.CorporationTax.K29 += 1000;
      }),
    ).toEqual([
      "CT600: franked investment income = the working sheet's figure",
      "CT: augmented profits = the chargeable profit and the franked investment income",
      "CT: franked investment income = the exempt distributions entered on the opening accounts",
    ]);
  });

  it("names the entered figure and everything downstream when the opening accounts entry moves", () => {
    expect(
      flippedBy((results) => {
        results.OpenAccounts.Q6 += 1000;
      }),
    ).toEqual([
      "CT: franked investment income = the exempt distributions entered on the opening accounts",
      "Opening accounts: franked investment income = the distributions the scenario received",
    ]);
  });

  it("names the band and the relief when the augmented profits move", () => {
    expect(
      flippedBy((results) => {
        results.CorporationTax.K30 += 1000;
      }),
    ).toEqual([
      "CT: augmented profits = the chargeable profit and the franked investment income",
      "CT: first tax row marginal relief = its share of the augmented profits against its share of the limits",
    ]);
  });

  it("names the bank echo and the balance sheet when the current account closes elsewhere", () => {
    expect(
      flippedBy((results) => {
        results.TrialBalance.EJ22 += 500;
      }),
    ).toEqual([
      "Published balance sheet: cash at bank = Trial Balance bank account aggregate",
      "Trial Balance: Currentaccount.xlsx closing balance echo (EJ22)",
    ]);
  });

  it("names one month's payroll tie when its employer NI moves", () => {
    expect(
      flippedBy((results) => {
        results.WagesInterface.H4 += 50;
      }),
    ).toEqual(["WagesInterface employees Apr H4 employer NI"]);
  });

  it("names the directors' own payroll tie and the wages line it feeds when the directors block moves", () => {
    expect(
      flippedBy((results) => {
        results.WagesInterface.C17 += 50;
      }),
    ).toEqual(["WagesInterface directors Apr C17 gross pay"]);
  });

  it("names the VAT chain when a quarter's output box moves", () => {
    expect(
      flippedBy((results) => {
        results["Vatreturns.xlsx!VATQtr1"].G9 += 10;
      }),
    ).toEqual(["VAT Q1: box 1 (G9) = Vatinterface quarter VAT due (G8)", "VAT: Q1-Q4 box 1 = Sales VAT"]);
  });

  it("names the net book value identity when the schedule's total cost moves", () => {
    expect(
      flippedBy((results) => {
        results["Fixedassets.xlsx!Schedule"].E1 += 250;
      }),
    ).toEqual(["Fixed assets: closing NBV = cost less disposals, less depreciation carried forward less depreciation on disposals"]);
  });
});

// ============================== the VAT periods either side of the year ==============================
// The full book carries the master's own VAT-straddling lines, which belong
// to return periods either side of the accounting year and reach
// Vatreturns.xlsx's out-of-year entry sheets rather than any journal. The
// five return forms read them through the interface table, so a book that
// cannot carry them files a nil fifth quarter. The offset moves the lines
// and the book's period together, so the period labels come out the same as
// the scenario's whichever year the book is read in.

describe("the straddling VAT periods reach the return forms from the book", () => {
  it("files the same five VAT quarters from the book as from the scenario extracted from the same master", () => {
    const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd", "full"), "-P1Y");
    const taxData = taxDataFor("ltd-2024");
    const fromBook = calculateFromDiyaGl(book, lines, "ltd", taxData, diyaGlToScenario(book, lines, "ltd"));
    const fromFixture = calculateFromDiyaGl(
      book,
      lines,
      "ltd",
      taxData,
      loadScenario(resolve(APP_DIR, "test", "fixtures", "ltd-scenario-full.toml")),
    );
    for (let quarter = 1; quarter <= 5; quarter++) {
      const sheet = `Vatreturns.xlsx!VATQtr${quarter}`;
      // The two sides total the same lines in a different order, so a figure
      // whose parts do not land on a penny (a gross amount divided by six)
      // can differ in its last bits. Cell for cell to six decimals, not bit
      // for bit.
      expect(Object.keys(fromBook[sheet]).sort(), sheet).toEqual(Object.keys(fromFixture[sheet]).sort());
      for (const [cell, value] of Object.entries(fromBook[sheet])) {
        if (typeof value === "number") expect(value, `${sheet}!${cell}`).toBeCloseTo(fromFixture[sheet][cell], 6);
        else expect(value, `${sheet}!${cell}`).toEqual(fromFixture[sheet][cell]);
      }
    }
    // The fifth quarter falls wholly outside the accounting year, so the
    // straddling entries are the only thing that puts a figure on it.
    expect(fromBook["Vatreturns.xlsx!VATQtr5"].G9).toBeGreaterThan(0);
  });
});

// ============================== export.js's shared R for the book checks ==============================
// export.js's writeBookChecksJson and the MCP server's report tool both
// build R through calculatedResultsFor rather than calculateFromDiyaGl
// directly, so a Ltd book's distributable-profits warning sees the same
// calculated accounts either way.

describe("calculatedResultsFor matches the engine's own D-to-R loop", () => {
  it("is the same R calculateFromDiyaGl produces from the same book and lines", () => {
    const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd", "full"), "-P1Y");
    const taxData = taxDataFor("ltd-2024");
    const scenario = diyaGlToScenario(book, lines, "ltd");
    const direct = calculateFromDiyaGl(book, lines, "ltd", taxData, scenario);
    const wired = calculatedResultsFor(book, lines, taxData);
    expect(wired).toEqual(direct);
  });

  it("lets the dividend warning read real distributable profits, not the calculated-accounts placeholder", () => {
    const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd", "full"), "-P1Y");
    const taxData = taxDataFor("ltd-2024");
    const results = calculatedResultsFor(book, lines, taxData);
    const withoutResults = runBookChecks({ book, lines, taxData }).results.find(
      (r) => r.id === "book-ltd-dividend-within-distributable-profits",
    );
    const withResults = runBookChecks({ book, lines, taxData, results }).results.find(
      (r) => r.id === "book-ltd-dividend-within-distributable-profits",
    );
    expect(withoutResults.label).toContain("not known without the calculated accounts");
    expect(withResults.label).toContain("retained profit brought forward plus profit after tax");
  });
});

// ============================== the opening balance sheet's own audit checks ==============================
// E37 and D91 compare a trial balance row to zero and need no [opening_balance]
// table to do it, so they run whether or not diyaGlToScenario found one to
// set -- a book with nothing brought forward (a first year with no opening
// balance sheet at all) still owes the sheet a zero on both rows.

describe("the opening balance sheet's own audit checks run without an [opening_balance] table", () => {
  it("run and pass on the full fixture from the book path even with no such table stated", () => {
    const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd", "full"), "-P1Y");
    const taxData = taxDataFor("ltd-2024");
    const scenario = diyaGlToScenario(book, lines, "ltd");
    const merged = { ...scenario, ...scenario.expected };
    const results = calculateFromDiyaGl(book, lines, "ltd", taxData, scenario);
    const yearEnd = new Date(book.documentInfo.periodCoveredEnd).toISOString().slice(0, 10);

    expect(merged.opening_balance).toBeDefined();
    const withoutOpeningBalance = { ...merged };
    delete withoutOpeningBalance.opening_balance;

    const checks = ltd.checkCompliance({ ...results }, withoutOpeningBalance, taxData, calculateExpectedTax, yearEnd);
    const e37 = checks.find((c) => c.name === "Opening balance sheet: accuracy check (E37)");
    const d91 = checks.find((c) => c.name === "Trial Balance: opening balances audit check (D91)");
    expect(e37).toBeDefined();
    expect(e37.pass).toBe(true);
    expect(d91).toBeDefined();
    expect(d91.pass).toBe(true);
  });
});

// ============================== payroll dates on a year end more than a year from the scenario's own period ==============================
//
// cellWrites() places each scenario month's payroll by shifting its date
// through periodShiftMonths(), which counts whole years as well as months.
// checkCompliance() has to derive the same dates the same way to check them:
// a year end within twelve months of the scenario's own period cannot tell a
// month-only offset from a year-carrying one, since they agree there, so the
// case worth locking down is a year end further out than that.

const LTD_SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function fiscalTabsFromYearEndMonth(yearEndMonth) {
  const start = yearEndMonth % 12;
  return Array.from({ length: 12 }, (_, i) => LTD_SHORT_MONTHS[(start + i) % 12]);
}

// checkCompliance() reads dozens of sheets besides the payroll ones, several
// ungated, so the base has to be a whole run's worth of results -- the JS
// engine's own, at the fixture's native period -- with only the payroll
// sheets and the period anchor overridden to what a package built for
// 2027-10-31 would carry. Those overrides come from cellWrites() itself, the
// writer LT-T11 already shifts correctly, not from checkCompliance -- so
// this checks checkCompliance's date expectations against what the writer
// actually puts in the cells, not against another restatement of the same
// arithmetic. Every other sheet stays at the fixture's own native period,
// which is fine: nothing here reads them.
function ltdPayrollResultsAtYearEnd20271031() {
  const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd", "full"));
  const taxData = taxDataFor("ltd-2024");
  const scenario = diyaGlToScenario(book, lines, "ltd");
  const merged = { ...scenario, ...scenario.expected };
  const baseResults = calculateFromDiyaGl(book, lines, "ltd", taxData, scenario);

  const targetStartYear = 2026;
  const yearEndMonth = 10;
  const writes = ltd.cellWrites(merged, targetStartYear, yearEndMonth);
  const payslips = writes["Payslips.xlsx"] || {};
  const fiscalTabs = fiscalTabsFromYearEndMonth(yearEndMonth);
  const printedMonthIndex = PAYSLIP_PRINT_PERIOD - 1;
  const printedTab = fiscalTabs[printedMonthIndex];
  const printedDate = payslips[printedTab]?.[payslipsWagesPaidCell(printedMonthIndex)];

  const results = {
    ...baseResults,
    Admin: {
      ...baseResults.Admin,
      B9: toExcelSerial(targetStartYear, yearEndMonth + 1, 1),
      F21: toExcelSerial(targetStartYear + 1, yearEndMonth + 1, 1) - 1,
    },
  };
  results[`Payslips.xlsx!${PAYSLIP_PRINT_SHEET}`] = {
    ...results[`Payslips.xlsx!${PAYSLIP_PRINT_SHEET}`],
    [PAYSLIP_PRINT_CELLS.periodEnd]: printedDate,
    M18: printedDate,
  };
  for (const [tab, cells] of Object.entries(payslips)) {
    if (tab === PAYSLIP_PRINT_SHEET) continue;
    results[`Payslips.xlsx!${tab}`] = { ...results[`Payslips.xlsx!${tab}`], ...cells };
  }
  return { merged, results };
}

const LTD_PAYROLL_DATE_CHECK_NAMES = [
  "Payslips print: the period ends the day the scenario paid that month's wages",
  "Payslips print: the payment date is the day the scenario paid that month's wages",
  "Payslips!Feb M49 wages paid date",
  "Payslips!Mar M49 wages paid date",
];

describe("Ltd payroll date checks on a year end nineteen months from the scenario's own period", () => {
  it("pass when checkCompliance shifts its date expectations the same way cellWrites shifts the cells", () => {
    const { merged, results } = ltdPayrollResultsAtYearEnd20271031();
    const checks = ltd.checkCompliance(results, merged, null, calculateExpectedTax, "2027-10-31");
    for (const name of LTD_PAYROLL_DATE_CHECK_NAMES) {
      const check = checks.find((c) => c.name === name);
      expect(check, `expected a check named "${name}"`).toBeDefined();
      expect(check.pass, `${name}: expected ${check.expected}, got ${check.actual}`).toBe(true);
    }
  });

  it("still fails a schedule date the writer did not actually produce", () => {
    const { merged, results } = ltdPayrollResultsAtYearEnd20271031();
    const marchCell = payslipsWagesPaidCell(4);
    results["Payslips.xlsx!Mar"][marchCell] += 365;
    const checks = ltd.checkCompliance(results, merged, null, calculateExpectedTax, "2027-10-31");
    const mar = checks.find((c) => c.name === "Payslips!Mar M49 wages paid date");
    expect(mar).toBeDefined();
    expect(mar.pass).toBe(false);
  });
});

describe("Ltd Payslips print page on a book with no payroll", () => {
  it("expects the sheet's own shipped default rather than the payroll period", () => {
    const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd", "full"));
    const taxData = taxDataFor("ltd-2024");
    const scenario = diyaGlToScenario(book, lines, "ltd");
    delete scenario.payroll;

    const results = calculateFromDiyaGl(book, lines, "ltd", taxData, scenario);

    expect(results[`Payslips.xlsx!${PAYSLIP_PRINT_SHEET}`]).toEqual({
      [PAYSLIP_PRINT_CELLS.tab]: "Apr",
      [PAYSLIP_PRINT_CELLS.blockRow]: 8,
      [PAYSLIP_PRINT_CELLS.heading]: "WEEKLY PAYROLL",
      [PAYSLIP_PRINT_CELLS.periodNumber]: 1,
    });
  });
});

// A June year end's month tabs run Jul through Jun, so the reference and
// wages-paid-date checks land on Oct/Nov (fiscalTabs' positions 3/4 from a
// July opening) rather than the March-year-end Jul/Aug. The payroll-by-tab
// shift these checks read comes off the book's own Admin!F21 (LT-T28), not
// off a packageYearEnd a caller may omit or get wrong, so they pass here
// with no packageYearEnd argument at all -- payslips-calendar-year-end.test.js's
// June-year-end package never carries one.
function ltdPayrollResultsAtJuneYearEnd() {
  const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd", "full"));
  const taxData = taxDataFor("ltd-2026");
  const scenario = diyaGlToScenario(book, lines, "ltd");
  const merged = { ...scenario, ...scenario.expected };
  const baseResults = calculateFromDiyaGl(book, lines, "ltd", taxData, scenario);

  const targetStartYear = 2025;
  const yearEndMonth = 6;
  const writes = ltd.cellWrites(merged, targetStartYear, yearEndMonth);
  const payslips = writes["Payslips.xlsx"] || {};

  const results = {
    ...baseResults,
    Admin: {
      ...baseResults.Admin,
      B9: toExcelSerial(targetStartYear, yearEndMonth + 1, 1),
      F21: toExcelSerial(targetStartYear + 1, yearEndMonth + 1, 1) - 1,
    },
  };
  for (const [tab, cells] of Object.entries(payslips)) {
    results[`Payslips.xlsx!${tab}`] = { ...results[`Payslips.xlsx!${tab}`], ...cells };
  }
  return { merged, results };
}

const LTD_JUNE_YEAR_END_PAYROLL_CHECK_NAMES = [
  "Payslips!Oct S51 reference",
  "Payslips!Oct S52 reference",
  "Payslips!Oct S53 reference",
  "Payslips!Oct M49 wages paid date",
  "Payslips!Nov S51 reference",
  "Payslips!Nov S52 reference",
  "Payslips!Nov S53 reference",
];

describe("Ltd payroll reference and date checks on a June year end, without a packageYearEnd argument", () => {
  it("pass when checkCompliance derives the payroll shift off the book's own Admin!F21", () => {
    const { merged, results } = ltdPayrollResultsAtJuneYearEnd();
    const checks = ltd.checkCompliance(results, merged, null, calculateExpectedTax);
    for (const name of LTD_JUNE_YEAR_END_PAYROLL_CHECK_NAMES) {
      const check = checks.find((c) => c.name === name);
      expect(check, `expected a check named "${name}"`).toBeDefined();
      expect(check.pass, `${name}: expected ${check.expected}, got ${check.actual}`).toBe(true);
    }
  });

  it("still fails a reference the writer did not actually produce", () => {
    const { merged, results } = ltdPayrollResultsAtJuneYearEnd();
    results["Payslips.xlsx!Oct"].S51 = "PAY-EMP001-2025-04";
    const checks = ltd.checkCompliance(results, merged, null, calculateExpectedTax);
    const oct = checks.find((c) => c.name === "Payslips!Oct S51 reference");
    expect(oct).toBeDefined();
    expect(oct.pass).toBe(false);
  });
});

// periodShiftMonths counts years as well as months, so a package year end
// that falls before the scenario's own period start (here 2025-05-31 against
// the "full" fixture's 2025-04-01) returns a negative offset -- report.js
// --data hits this whenever --year-end is given without a matching --offset.
// The payroll block used to index SHORT_MONTHS with that negative offset
// straight off a single JS "%", which stays negative and reads past the
// array's start.
describe("Ltd checkCompliance on a package year end before the scenario's own period", () => {
  it("does not throw when the payroll month wrap goes negative", () => {
    const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd", "full"));
    const taxData = taxDataFor("ltd-2025");
    const scenario = diyaGlToScenario(book, lines, "ltd");
    const merged = { ...scenario, ...scenario.expected };
    const results = calculateFromDiyaGl(book, lines, "ltd", taxData, scenario);
    expect(() => ltd.checkCompliance({ ...results }, merged, taxData, calculateExpectedTax, "2025-05-31")).not.toThrow();
  });
});
