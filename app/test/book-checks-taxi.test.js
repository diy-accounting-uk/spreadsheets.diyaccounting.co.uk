// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// book-checks-taxi.test.js -- the Taxi Driver book's three warnings beside
// the shared rules, over the Taxi example books, with one crafted change
// per rule proving each of them breakable and nothing else moving with it.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData, extractTaxDataFromBook, diyaGlToScenario } from "../lib/diya-gl-loader.js";
import { runBookChecks, bookChecksJson, previewBookHelper, applyBookHelper } from "../lib/book-checks.js";
import { calculateTaxiResults } from "../lib/calculators/taxi.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, "..", "..");

const SHARED_IDS = [
  "book-asset-without-purchase",
  "book-bought-asset-register",
  "book-dates-in-period",
  "book-sale-or-purchase-side",
  "book-accounts-in-chart",
  "book-amounts-whole-pence",
  "book-history-sequence",
  "book-vat-threshold",
  "book-duplicate-entries",
  "book-empty-detail",
  "book-missing-document-reference",
  "book-summary-lines",
  "book-vat-flat-rate-percent",
  "book-negative-amount",
  "book-empty-month",
  "book-posting-status-counted",
  "book-currency-not-gbp",
  "book-original-amount-translates",
  "book-exchange-rate-has-source",
  "book-paye-paid-as-due",
  "book-revision-left-open",
  "book-large-unapproved",
  "book-employee-identity-for-rti",
  "book-payroll-line-balances",
  "book-payroll-statutory-within-gross",
  "book-payroll-tax-period",
  "book-payroll-year-to-date-agrees",
  "book-payroll-register-complete",
  "book-payroll-eps-matches",
  "book-stock-selling-price-without-count",
];
const TAXI_IDS = ["book-taxi-fare-miles", "book-taxi-vehicle-register", "book-taxi-miles-band"];
const ALL_IDS = SHARED_IDS.filter((id) => !["book-missing-document-reference", "book-bought-asset-register"].includes(id)).concat(TAXI_IDS);

function resultFor(results, id) {
  return results.find((r) => r.id === id);
}

function loadTaxi(dir) {
  const { book, lines } = loadDiyaGlData(resolve(REPO_ROOT, ...dir.split("/")));
  const taxData = extractTaxDataFromBook(book, "taxi");
  return { book, lines, taxData };
}

// The calculated accounts of a fixture's current lines, which the fare-miles
// warning reads for the route its P&L takes.
function calculatedResults({ book, lines, taxData }) {
  const scenario = diyaGlToScenario(book, lines, "taxi");
  return calculateTaxiResults(book, lines, taxData, { ...scenario, ...scenario.expected });
}

function checksWithResults(fixture) {
  return runBookChecks({ ...fixture, results: calculatedResults(fixture) }).results;
}

// ============================== the three example books ==============================
// Read as they stand, not as they are hoped to be.

describe("the three Taxi example books", () => {
  it("Basic Taxi Driver: all three Taxi rules pass, the registered vehicle needs no schedule", () => {
    const { book, lines, taxData } = loadTaxi("examples/basic-taxi-driver/taxi");
    const { results, summary } = runBookChecks({ book, lines, taxData });

    for (const id of TAXI_IDS) expect(resultFor(results, id).result, id).toBe("pass");
    expect(summary).toEqual({ pass: 31, warn: 0, fail: 0 });
  });

  it("Kestrel Executive Cars: all three Taxi rules pass, and the registered business passes the VAT threshold", () => {
    const { book, lines, taxData } = loadTaxi("examples/kestrel-executive-cars/taxi");
    const { results, summary } = runBookChecks({ book, lines, taxData });

    for (const id of TAXI_IDS) expect(resultFor(results, id).result, id).toBe("pass");
    expect(resultFor(results, "book-vat-threshold").result).toBe("pass");
    expect(summary).toEqual({ pass: 31, warn: 0, fail: 0 });
  });

  it("SP Sixty Driving: crosses the higher-rate mileage band in October and every fare day carries its miles", () => {
    const { book, lines, taxData } = loadTaxi("examples/sp-sixty-driving/taxi");
    const { results, summary } = runBookChecks({ book, lines, taxData });

    expect(resultFor(results, "book-taxi-fare-miles").result).toBe("pass");

    expect(resultFor(results, "book-taxi-vehicle-register").result).toBe("pass");

    const milesBand = resultFor(results, "book-taxi-miles-band");
    expect(milesBand.result).toBe("warn");
    expect(milesBand.offenders).toEqual([{ month: "2025-10", milesToDate: 11662 }]);

    expect(summary).toEqual({ pass: 30, warn: 1, fail: 0 });
  });
});

// ============================== clean baselines for breakability ==============================

// SP Sixty Driving with its fifteen gap fare days patched in, purely for
// this test: a plausible mileage entry on each, so book-taxi-fare-miles
// starts clean and one further crafted change can be shown to flip it
// alone. book-taxi-miles-band still warns here -- SP Sixty genuinely
// crosses the higher-rate band regardless of this patch.
function sp60CleanBaseline() {
  const fixture = loadTaxi("examples/sp-sixty-driving/taxi");
  for (const line of fixture.lines) {
    const isFareGap =
      line.sourceJournalID === "sales" && line.accountMainID === "fares" && line.amount > 0 && line.measurableUnitOfMeasure !== "miles";
    if (isFareGap) {
      line.measurableQuantity = 100;
      line.measurableUnitOfMeasure = "miles";
    }
  }
  return fixture;
}

// Runs a clean baseline and a mutated variant, and asserts that exactly the
// named rules changed result -- every other rule keeps the result it had on
// the baseline.
function assertOnlyTheseRulesFlip(baselineFixture, mutatedFixture, targetIds, expectedResult) {
  const before = checksWithResults(baselineFixture);
  const after = checksWithResults(mutatedFixture);

  for (const id of targetIds) expect(resultFor(after, id).result, id).toBe(expectedResult);
  for (const id of ALL_IDS) {
    if (targetIds.includes(id)) continue;
    expect(resultFor(after, id).result, id).toBe(resultFor(before, id).result);
  }
}

describe("the SP Sixty baseline starts clean once the fifteen gap days are patched", () => {
  it("book-taxi-fare-miles passes; book-taxi-miles-band still warns", () => {
    const results = checksWithResults(sp60CleanBaseline());
    expect(resultFor(results, "book-taxi-fare-miles").result).toBe("pass");
    expect(resultFor(results, "book-taxi-miles-band").result).toBe("warn");
  });
});

describe("each Taxi rule is breakable by one crafted change, and only that rule flips", () => {
  it("book-taxi-fare-miles: one fare day's own miles cleared", () => {
    const baseline = sp60CleanBaseline();
    const mutated = sp60CleanBaseline();
    delete mutated.lines.find((l) => l.entryNumber === "TXN-0001").measurableQuantity;

    assertOnlyTheseRulesFlip(baseline, mutated, ["book-taxi-fare-miles"], "warn");

    const after = checksWithResults(mutated);
    expect(resultFor(after, "book-taxi-fare-miles").offenders).toEqual([
      { entryNumber: "TXN-0001", postingDate: "2025-04-07", accountMainID: "fares", detail: "Daily fares", amount: 174 },
    ]);
    // The helper takes the reader to the offending day's miles input, so it
    // names the field as well as the entry.
    expect(resultFor(after, "book-taxi-fare-miles").helper).toEqual({
      id: "book-taxi-fare-miles",
      label: "Enter the day's miles",
      kind: "focus",
      field: "miles",
    });
  });

  it("book-taxi-vehicle-register: the registered vehicle's schedule entry removed", () => {
    const baseline = loadTaxi("examples/basic-taxi-driver/taxi");
    const mutated = loadTaxi("examples/basic-taxi-driver/taxi");
    mutated.book.fixedAssets = [];

    assertOnlyTheseRulesFlip(baseline, mutated, ["book-taxi-vehicle-register"], "warn");

    const after = runBookChecks(mutated).results;
    expect(resultFor(after, "book-taxi-vehicle-register").offenders).toEqual([
      { entryNumber: "TXN-0037", postingDate: "2025-06-01", accountMainID: "fixed-asset-purchases", detail: "Car Dealer", amount: 8000 },
    ]);
  });

  it("book-taxi-miles-band: a mileage claim past the higher-rate limit", () => {
    const baseline = loadTaxi("examples/basic-taxi-driver/taxi");
    const mutated = loadTaxi("examples/basic-taxi-driver/taxi");
    mutated.lines.push({
      entryNumber: "BREAK-MILES",
      sourceJournalID: "purchases",
      postingDate: "2026-03-31",
      accountMainID: "fuel",
      amount: 4590.0,
      documentType: "mileage-log",
      detailComment: "Mileage claim",
      measurableQuantity: 15000,
      measurableUnitOfMeasure: "miles",
    });

    assertOnlyTheseRulesFlip(baseline, mutated, ["book-taxi-miles-band"], "warn");

    const after = runBookChecks(mutated).results;
    expect(resultFor(after, "book-taxi-miles-band").offenders).toEqual([{ month: "2026-03", milesToDate: 15000 }]);
  });
});

// ============================== the fare-miles warning follows the route ==============================

function sp60OneDayWithoutMiles() {
  const fixture = sp60CleanBaseline();
  delete fixture.lines.find((l) => l.entryNumber === "TXN-0001").measurableQuantity;
  return fixture;
}

describe("the fare-miles warning is raised only on the mileage route", () => {
  it("on SP Sixty, whose P&L takes the mileage allowance, a fare day without miles warns", () => {
    const fixture = sp60OneDayWithoutMiles();
    const results = calculatedResults(fixture);
    expect(results["Profit & Loss Acc"].C1).toBe("MILEAGE ALLOWANCE");
    const fareMiles = resultFor(runBookChecks({ ...fixture, results }).results, "book-taxi-fare-miles");
    expect(fareMiles.result).toBe("warn");
    expect(fareMiles.label).toBe("Every fare day carrying miles elsewhere carries its own");
  });

  it("the same lines on a P&L that takes actual costs pass, with no offenders", () => {
    const fixture = sp60OneDayWithoutMiles();
    const results = calculatedResults(fixture);
    const actualCost = { ...results, "Profit & Loss Acc": { ...results["Profit & Loss Acc"] } };
    delete actualCost["Profit & Loss Acc"].C1;

    const fareMiles = resultFor(runBookChecks({ ...fixture, results: actualCost }).results, "book-taxi-fare-miles");
    expect(fareMiles.result).toBe("pass");
    expect(fareMiles.label).toBe("Fare days need no miles: this book's P&L claims actual costs");
    expect(fareMiles.offenders).toEqual([]);
    expect(fareMiles.helper).toBeUndefined();
  });

  it("without the calculated accounts it passes and says the route is not known", () => {
    const fareMiles = resultFor(runBookChecks(sp60OneDayWithoutMiles()).results, "book-taxi-fare-miles");
    expect(fareMiles.result).toBe("pass");
    expect(fareMiles.label).toBe(
      "Every fare day carrying miles elsewhere carries its own (route not known without the calculated accounts)",
    );
  });

  it("on Basic Taxi Driver, which takes actual costs, a £250 fare with 10 miles adds no warning", () => {
    const baseline = loadTaxi("examples/basic-taxi-driver/taxi");
    const mutated = loadTaxi("examples/basic-taxi-driver/taxi");
    mutated.lines.push({
      entryNumber: "ADDED-FARE",
      sourceJournalID: "sales",
      postingDate: "2025-04-07",
      accountMainID: "fares",
      amount: 250,
      detailComment: "Airport run",
      measurableQuantity: 10,
      measurableUnitOfMeasure: "miles",
    });

    expect(calculatedResults(mutated)["Profit & Loss Acc"].C1).toBeUndefined();
    const before = checksWithResults(baseline);
    const after = checksWithResults(mutated);
    expect(resultFor(after, "book-taxi-fare-miles").result).toBe("pass");
    expect(after.filter((r) => r.result !== "pass").length).toBe(before.filter((r) => r.result !== "pass").length);
  });
});

// ============================== the register helper ==============================

describe("the register helper", () => {
  it("previewBookHelper names the fixed-asset-purchases line", () => {
    const fixture = loadTaxi("examples/basic-taxi-driver/taxi");
    fixture.book.fixedAssets = [];

    const preview = previewBookHelper(fixture, "book-taxi-vehicle-register");
    expect(preview.title).toBe("Register these vehicles");
    expect(preview.summary).toBe("This will add 1 entry to the book. Nothing else moves.");
    expect(preview.changes).toEqual([{ entryNumber: "TXN-0037", what: "asset", becomes: "Taxi vehicle £8,000.00 bought 2025-06-01" }]);
  });

  it("applyBookHelper returns a new book with the vehicle registered, and the warning then passes on it; the input book is unchanged", () => {
    const fixture = loadTaxi("examples/basic-taxi-driver/taxi");
    fixture.book.fixedAssets = [];

    const appliedBook = applyBookHelper(fixture, "book-taxi-vehicle-register");

    expect(fixture.book.fixedAssets).toEqual([]);
    expect(appliedBook.fixedAssets).toEqual([{ assetID: "FA-001", description: "Taxi vehicle", cost: 8000, acquiredDate: "2025-06-01" }]);

    const after = runBookChecks({ book: appliedBook, lines: fixture.lines, taxData: fixture.taxData });
    expect(resultFor(after.results, "book-taxi-vehicle-register").result).toBe("pass");
  });

  it("returns null for a passing rule and throws for an unknown id", () => {
    const fixture = loadTaxi("examples/basic-taxi-driver/taxi");
    expect(previewBookHelper(fixture, "book-taxi-vehicle-register")).toBeNull();
    expect(() => applyBookHelper(fixture, "book-taxi-vehicle-register")).toThrow("Nothing left for this helper to fix.");
    expect(() => applyBookHelper(fixture, "not-a-real-check")).toThrow('No helper called "not-a-real-check"');
  });
});

// ============================== a BST book carries none of the three ids ==============================

describe("a BST book carries none of the three Taxi ids", () => {
  it("the shared rules run alone", () => {
    const { book, lines } = loadDiyaGlData(resolve(REPO_ROOT, "examples", "precision-code-ltd", "bst"));
    const taxData = extractTaxDataFromBook(book, "bst");
    const { results } = runBookChecks({ book, lines, taxData });
    expect(results.map((r) => r.id).sort()).toEqual(SHARED_IDS.slice().sort());
  });
});

// ============================== bookChecksJson ==============================

describe("bookChecksJson over a Taxi book", () => {
  it("stays byte-stable whatever order the lines arrived in, with the three new ids present", () => {
    const fixture = loadTaxi("examples/kestrel-executive-cars/taxi");
    const reversed = { ...fixture, lines: fixture.lines.slice().reverse() };

    const a = bookChecksJson(runBookChecks(fixture).results);
    const b = bookChecksJson(runBookChecks(reversed).results);
    expect(a).toBe(b);

    const ids = JSON.parse(a).map((r) => r.id);
    expect(ids).toEqual(ALL_IDS.slice().sort());
  });
});

describe("a Taxi book leaves out the shared document reference warning", () => {
  it("runs no book-missing-document-reference rule over sales that carry no reference", () => {
    const { book, lines, taxData } = loadTaxi("examples/basic-taxi-driver/taxi");
    const { results } = runBookChecks({ book, lines, taxData });
    expect(results.map((r) => r.id)).not.toContain("book-missing-document-reference");
  });
});
