// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// leases.test.js — the Company lease register. Precision Code Ltd pays a
// printer lease of 150.00 net a quarter in advance from 10 April 2025, entered
// as four purchases on leasing charges. Declared as a finance lease of
// three years at 8% a year, it is an asset and a liability at the present
// value of its twelve payments, 1,618.03 (FRS 105 15.10, 15.11). The figures
// below are worked by hand: the liability after k payments at m months since
// commencement is the remaining payments discounted at 2% a quarter, grown by
// the months since the last payment at the same rate.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";
import { loadDiyaGlData, diyaGlToScenario, extractTaxDataFromBook } from "../lib/diya-gl-loader.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { calculateLtdTrialBalance, ltdLeaseRows, ltdScheduleRows } from "../lib/calculators/ltd.js";
import { trialBalance } from "../lib/book-queries.js";
import { yearEndPostings } from "../lib/posting-rules.js";
import { runBookChecks } from "../lib/book-checks.js";
import { rollForward } from "../lib/diya-gl-roll-forward.js";
import { deriveCompanyTax } from "../lib/derivations/index.js";
import { presentValue, leaseAtCommencement, everyLeaseOnBalanceSheet } from "../lib/leases.js";
import { savePackageZip } from "../lib/product-workbook.js";
import { readBookSource } from "../lib/diya-gl-interchange.js";
import { PRODUCTS } from "../lib/products.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const example = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd", "full"));
const rateData = parseTOML(readFileSync(resolve(ROOT, "app", "data", "ltd-2027.toml"), "utf8"));

const PRINTER = {
  leaseID: "LS-PRINTER",
  description: "Office printer",
  assetClass: "computerTechnology",
  commencementDate: "2025-04-10",
  termMonths: 36,
  payment: 150,
  paymentFrequency: "quarterly",
  paymentTiming: "advance",
  discountRate: 0.08,
  classification: "finance",
};

// Hand-worked, quarterly rate 2%: PV of 12 payments in advance; the liability
// at 31 March 2026 (four paid, eight left, two months since the last); and a
// year later (eight paid, four left, two months since the last).
const AT_COMMENCEMENT = 1618.03;
const AT_YEAR_END = 1113.47;
const A_YEAR_LATER = 578.77;
const INTEREST = 95.45;
const CAPITAL = 504.55;
const DUE_WITHIN_ONE_YEAR = 534.7;

function bookWith(leases = [PRINTER]) {
  return { ...example.book, leases };
}

function linesWith(naming = PRINTER.leaseID) {
  return example.lines.map((line) =>
    String(line.accountMainID) === "leasing-charges" && naming ? { ...line, "diya-gl:leaseID": naming } : line,
  );
}

function figures(book, lines) {
  const taxData = extractTaxDataFromBook(book, "ltd");
  const scenario = diyaGlToScenario(book, lines, "ltd");
  const results = calculateFromDiyaGl(book, lines, "ltd", taxData, scenario);
  const { trialBalance: tb } = calculateLtdTrialBalance(book, lines, taxData, scenario);
  return { results, tb, taxData, scenario };
}

const checkOf = (book, lines, id) => runBookChecks({ book, lines }).results.find((result) => result.id === id);

describe("the lease arithmetic", () => {
  it("is the spreadsheet PV function, in advance and in arrears", () => {
    expect(presentValue(0.1, 2, -100, 1)).toBeCloseTo(190.909091, 6);
    expect(presentValue(0.1, 2, -100, 0)).toBeCloseTo(173.553719, 6);
    expect(presentValue(0, 4, -25)).toBe(100);
  });

  it("puts the printer lease on at 1,618.03, and an operating lease at nil", () => {
    const scenario = diyaGlToScenario(bookWith(), linesWith(), "ltd");
    expect(leaseAtCommencement(scenario.leases[0]).liability).toBeCloseTo(AT_COMMENCEMENT, 2);
    const operating = diyaGlToScenario(bookWith([{ ...PRINTER, classification: "operating" }]), linesWith(), "ltd");
    expect(leaseAtCommencement(operating.leases[0])).toEqual({ liability: 0, assetCost: 0 });
  });

  it("follows the amended FRS 102 from a period beginning on 1 January 2026: every lease is on unless it takes an exemption", () => {
    const frs102 = (lease, periodCoveredStart) => ({
      ...bookWith([lease]),
      documentInfo: { ...example.book.documentInfo, periodCoveredStart },
      entityInformation: { ...example.book.entityInformation, "diya-gl:accountsFramework": "frs102-section-1a" },
    });
    const onBalanceSheet = (book) => diyaGlToScenario(book, linesWith(), "ltd").leases[0].on_balance_sheet;
    const { classification, ...unclassified } = PRINTER;
    expect(onBalanceSheet(frs102(unclassified, "2026-01-01"))).toBe(true);
    expect(onBalanceSheet(frs102({ ...unclassified, exemption: "low-value" }, "2026-01-01"))).toBe(false);
    expect(onBalanceSheet(frs102({ ...PRINTER, classification: "operating" }, "2026-04-01"))).toBe(true);
  });

  it("keeps an FRS 102 operating lease off the balance sheet for a period beginning before 1 January 2026", () => {
    const frs102 = (lease) => ({
      ...bookWith([lease]),
      entityInformation: { ...example.book.entityInformation, "diya-gl:accountsFramework": "frs102-section-1a" },
    });
    const periodStart = example.book.documentInfo.periodCoveredStart;
    expect(periodStart instanceof Date ? periodStart.toISOString().slice(0, 10) : periodStart).toBe("2025-04-01");
    const operating = frs102({ ...PRINTER, classification: "operating" });
    expect(everyLeaseOnBalanceSheet(operating)).toBe(false);
    expect(diyaGlToScenario(operating, linesWith(), "ltd").leases[0].on_balance_sheet).toBe(false);
    expect(diyaGlToScenario(frs102(PRINTER), linesWith(), "ltd").leases[0].on_balance_sheet).toBe(true);
    expect(checkOf(operating, linesWith(null), "book-ltd-lease-payments-named").result).toBe("pass");
  });
});

describe("a finance lease in the year it commences", () => {
  const book = bookWith();
  const lines = linesWith();
  const base = figures(example.book, example.lines);
  const leased = figures(book, lines);
  const [row] = ltdLeaseRows(book, leased.scenario);

  it("recognises the liability, splits the four payments into interest and capital, and dates the part due within a year", () => {
    expect(row.Y).toBeCloseTo(AT_COMMENCEMENT, 2);
    expect(row.Z).toBe(600);
    expect(row.W).toBeCloseTo(AT_YEAR_END, 2);
    expect(row.AA).toBeCloseTo(INTEREST, 2);
    expect(row.AB).toBeCloseTo(CAPITAL, 2);
    expect(row.X).toBeCloseTo(A_YEAR_LATER, 2);
    expect(row.AC).toBeCloseTo(DUE_WITHIN_ONE_YEAR, 2);
  });

  it("adds the asset to the computer class's new-asset rows with no capital allowance", () => {
    const leaseRow = ltdScheduleRows(book, leased.taxData, leased.scenario).find((r) => r.leaseID === PRINTER.leaseID);
    expect(leaseRow).toMatchObject({ assetClass: "computer", acquiredInYear: true, investmentAllowance: 0, writingDownAllowance: 0 });
    expect(leaseRow.cost).toBeCloseTo(AT_COMMENCEMENT, 2);
    expect(leaseRow.depreciationCharge).toBeGreaterThan(0);
  });

  it("takes the payments off leasing charges and puts the interest on bank interest paid", () => {
    expect(base.tb.EJ79 - leased.tb.EJ79).toBeCloseTo(600, 2);
    expect(leased.tb.EJ82 - base.tb.EJ82).toBeCloseTo(INTEREST, 2);
  });

  it("puts the part due within one year on row 41 and the rest on row 40, and the trial balance still balances", () => {
    expect(base.tb.EJ41).toBeCloseTo(-11350, 2);
    expect(leased.tb.EJ41 - base.tb.EJ41).toBeCloseTo(-DUE_WITHIN_ONE_YEAR, 2);
    expect(leased.tb.EJ40 - base.tb.EJ40).toBeCloseTo(-(AT_YEAR_END - DUE_WITHIN_ONE_YEAR), 2);
    expect(Math.abs(leased.tb.EJ91)).toBeLessThanOrEqual(0.01);
  });

  it("shows bank loans and finance leases within one year on E19 and the rest after one year on E30", () => {
    expect(leased.results.PubBalSht.E19).toBeCloseTo(11350 + DUE_WITHIN_ONE_YEAR, 2);
    expect(leased.results.PubBalSht.E30).toBeCloseTo(33650 + AT_YEAR_END - DUE_WITHIN_ONE_YEAR, 2);
    expect(leased.results.PubBalSht.F33).toBeCloseTo(leased.results.PubBalSht.F39, 2);
  });

  it("posts the year end to finance-lease-liabilities and loans-due-within-one-year so the book's own trial balance agrees", () => {
    const postings = yearEndPostings(book, lines, leased.taxData);
    const balances = trialBalance(book, lines, { yearEndPostings: postings });
    const balanceOf = (account) => {
      const found = balances.accounts.find((a) => String(a.account) === account);
      return found ? found.debit - found.credit : 0;
    };
    expect(balanceOf("finance-lease-liabilities")).toBeCloseTo(-(AT_YEAR_END - DUE_WITHIN_ONE_YEAR), 2);
    expect(balanceOf("loans-due-within-one-year")).toBeCloseTo(-(11350 + DUE_WITHIN_ONE_YEAR), 2);
    expect(balanceOf("leasing-charges")).toBeCloseTo(0, 2);
  });

  it("passes every book check", () => {
    const { results } = runBookChecks({ book, lines });
    expect(results.filter((r) => r.result === "fail").map((r) => r.id)).toEqual([]);
    expect(checkOf(book, lines, "book-ltd-lease-terms").result).toBe("pass");
    expect(checkOf(book, lines, "book-ltd-lease-payments-named").result).toBe("pass");
  });

  it("leaves a book with an operating lease as it was", () => {
    const operating = figures(bookWith([{ ...PRINTER, classification: "operating" }]), lines);
    for (const cell of ["EJ40", "EJ41", "EJ79", "EJ82", "EJ91"]) expect(operating.tb[cell]).toBeCloseTo(base.tb[cell], 6);
  });
});

describe("the lessee's tax relief and the depreciation period", () => {
  const lines = linesWith();
  const relief = (extra) => {
    const book = bookWith([{ ...PRINTER, ...extra }]);
    const result = figures(book, lines);
    const row = ltdScheduleRows(book, result.taxData, result.scenario).find((r) => r.leaseID === PRINTER.leaseID);
    return { ...result, row, ct: result.results.CorporationTax };
  };
  const plain = relief({});
  const computerRate = rateData.depreciation?.computer ?? plain.taxData.depreciation_rates?.computer;

  it("depreciates over the three-year term where that is shorter than the class's useful life", () => {
    expect(plain.row.depreciationCharge).toBeCloseTo(plain.row.cost / 3, 2);
  });

  it("depreciates at the class rate when ownership passes", () => {
    const owned = relief({ ownershipPasses: true });
    expect(owned.row.depreciationCharge).toBeLessThan(plain.row.depreciationCharge);
    expect(owned.row.depreciationCharge / owned.row.cost).not.toBeCloseTo(1 / 3, 4);
  });

  it("keeps the class rate when the term is longer than the useful life", () => {
    const long = relief({ termMonths: 120, longFunding: true });
    const owned = relief({ termMonths: 120, longFunding: true, ownershipPasses: true });
    expect(long.row.depreciationCharge).toBeCloseTo(owned.row.depreciationCharge, 6);
  });

  it("claims no allowances, keeps no pool and adds back none of the leased asset's depreciation", () => {
    expect(plain.row).toMatchObject({ investmentAllowance: 0, writingDownAllowance: 0, poolCarriedForward: 0 });
    expect(plain.ct.I8).toBeCloseTo(plain.tb.EJ87 - plain.row.depreciationCharge, 2);
    const schedule = plain.results["Fixedassets.xlsx!Schedule"];
    expect(schedule.AF1).toBeCloseTo(plain.row.depreciationCharge, 2);
    expect(schedule.AG1).toBeCloseTo(plain.row.netBookValueCarriedForward, 2);
    expect(schedule.AI1).toBeGreaterThanOrEqual(schedule.AG1);
    expect(plain.ct.K41).toBeCloseTo(schedule.K1 - schedule.AI1 - schedule.S1, 2);
  });

  it("puts a long funding lease's asset in the pool and adds its depreciation back", async () => {
    const funded = relief({ longFunding: true });
    expect(funded.row.investmentAllowance).toBe(0);
    expect(funded.row.poolCarriedForward).toBeCloseTo(funded.row.cost - funded.row.writingDownAllowance, 2);
    expect(funded.ct.I8).toBeCloseTo(funded.tb.EJ87, 2);
    expect(funded.results["Fixedassets.xlsx!Schedule"].AF1).toBe(0);
    const book = bookWith([{ ...PRINTER, longFunding: true }]);
    const { book: next } = rollForward(book, lines, rateData);
    // The tax computation gives the leased asset the annual investment allowance, so none of its cost is left.
    const { poolsCarriedForward } = await deriveCompanyTax(book, lines);
    expect(next.fixedAssets.find((asset) => asset.leaseID === PRINTER.leaseID).taxWrittenDownValue).toBe(0);
    const pool = next.fixedAssets.reduce((sum, asset) => sum + (asset.taxWrittenDownValue || 0), 0);
    expect(pool).toBeCloseTo(poolsCarriedForward.mainPool, 2);
  });

  it("treats a brought-forward leased asset by its lease", () => {
    const rolled = rollForward(bookWith(), lines, rateData);
    const funded = { ...rolled.book, leases: [{ ...PRINTER, longFunding: true }] };
    for (const [book, noAllowance] of [
      [rolled.book, true],
      [funded, false],
    ]) {
      const scenario = diyaGlToScenario(book, rolled.lines, "ltd");
      const taxData = extractTaxDataFromBook(book, "ltd");
      const row = ltdScheduleRows(book, taxData, scenario).find((r) => r.leaseID === PRINTER.leaseID);
      expect(row.acquiredInYear).toBe(false);
      expect(Boolean(row.noCapitalAllowance)).toBe(noAllowance);
    }
    expect(computerRate === undefined || computerRate > 0).toBe(true);
  });
});

describe("the second year, after the roll forward", () => {
  const rolled = rollForward(bookWith(), linesWith(), rateData);

  it("opens finance-lease-liabilities at the closing liability and folds the hire purchase due within a year back into long-term-creditors", () => {
    const opening = (account) =>
      rolled.lines.filter((line) => String(line.documentReference).startsWith("OB-") && String(line.accountMainID) === account);
    expect(opening("finance-lease-liabilities").map((line) => [line.debitCreditCode, line.amount])).toEqual([["C", AT_YEAR_END]]);
    expect(opening("long-term-creditors").map((line) => [line.debitCreditCode, line.amount])).toEqual([["C", 45000]]);
    expect(opening("loans-due-within-one-year")).toEqual([]);
    expect(rolled.book.openingBalances).toMatchObject({ financeLeaseLiabilities: AT_YEAR_END });
  });

  it("carries the lease and its asset, with no tax written-down value", () => {
    expect(rolled.book.leases).toEqual([PRINTER]);
    const asset = rolled.book.fixedAssets.find((a) => a.leaseID === PRINTER.leaseID);
    expect(asset).toMatchObject({ class: "computerTechnology", taxWrittenDownValue: 0 });
    expect(asset.cost).toBeCloseTo(AT_COMMENCEMENT, 2);
  });

  it("charges the second year's interest on the liability brought forward", () => {
    const scenario = diyaGlToScenario(rolled.book, rolled.lines, "ltd");
    const [row] = ltdLeaseRows(rolled.book, scenario);
    expect(row.Y).toBe(0);
    expect(row.V).toBeCloseTo(AT_YEAR_END, 2);
    expect(row.W).toBeCloseTo(A_YEAR_LATER, 2);
    expect(row.AA).toBeCloseTo(65.3, 2);
    expect(row.AB).toBeCloseTo(DUE_WITHIN_ONE_YEAR, 2);
  });
});

describe("the lease book checks", () => {
  it("book-ltd-lease-payments-named warns when no purchase line names the lease", () => {
    const check = checkOf(bookWith(), linesWith(null), "book-ltd-lease-payments-named");
    expect(check.result).toBe("warn");
    expect(check.offenders.map((o) => o.leaseID)).toEqual([PRINTER.leaseID]);
  });

  it("book-ltd-lease-payments-named passes an operating lease with no lines named", () => {
    expect(checkOf(bookWith([{ ...PRINTER, classification: "operating" }]), linesWith(null), "book-ltd-lease-payments-named").result).toBe(
      "pass",
    );
  });

  it("book-ltd-lease-long-funding warns on a lease over seven years that is not marked long funding", () => {
    const check = checkOf(bookWith([{ ...PRINTER, termMonths: 96 }]), linesWith(), "book-ltd-lease-long-funding");
    expect(check.result).toBe("warn");
    expect(check.offenders.map((o) => o.leaseID)).toEqual([PRINTER.leaseID]);
    expect(checkOf(bookWith([{ ...PRINTER, termMonths: 96, longFunding: true }]), linesWith(), "book-ltd-lease-long-funding").result).toBe(
      "pass",
    );
    expect(checkOf(bookWith(), linesWith(), "book-ltd-lease-long-funding").result).toBe("pass");
  });

  it("book-ltd-lease-terms warns on a finance lease with no discount rate", () => {
    const { discountRate, ...noRate } = PRINTER;
    const check = checkOf(bookWith([noRate]), linesWith(), "book-ltd-lease-terms");
    expect(check.result).toBe("warn");
    expect(check.consequence).toContain("LS-PRINTER states no discount rate.");
  });
});

describe("the lease register in the package", () => {
  it("is written to the Leases sheet and read back, with the opening liability split from long-term-creditors", async () => {
    const rolled = rollForward(bookWith(), linesWith(), rateData);
    const { zip, filename } = await savePackageZip(rolled.book, rolled.lines);
    const source = await readBookSource(zip, filename, { products: PRODUCTS });
    expect(source.book.leases).toEqual([PRINTER]);
    expect(source.book.openingBalances).toMatchObject({ financeLeaseLiabilities: AT_YEAR_END, longTermCreditors: 45000 });
    expect(source.book.fixedAssets.find((a) => a.leaseID === PRINTER.leaseID)).toMatchObject({ class: "computerTechnology" });
  }, 180000);

  it("reads the long funding and ownership flags back off the Leases sheet", async () => {
    const flagged = { ...PRINTER, longFunding: true, ownershipPasses: true };
    const rolled = rollForward(bookWith([flagged]), linesWith(), rateData);
    const { zip, filename } = await savePackageZip(rolled.book, rolled.lines);
    const source = await readBookSource(zip, filename, { products: PRODUCTS });
    expect(source.book.leases).toEqual([flagged]);
  }, 180000);

  it("reads an FRS 102 operating lease of a period beginning before 1 January 2026 back as an operating lease", async () => {
    const book = {
      ...bookWith([{ ...PRINTER, classification: "operating" }]),
      entityInformation: { ...example.book.entityInformation, "diya-gl:accountsFramework": "frs102-section-1a" },
    };
    const { zip, filename } = await savePackageZip(book, linesWith(null));
    const source = await readBookSource(zip, filename, { products: PRODUCTS });
    expect(source.book.leases).toEqual([{ ...PRINTER, classification: "operating" }]);
  }, 180000);
});
