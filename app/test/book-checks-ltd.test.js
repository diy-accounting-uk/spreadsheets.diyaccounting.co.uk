// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// book-checks-ltd.test.js -- the Company book's own rules beside the
// shared rules, over the Ltd example books, with one crafted change per
// rule proving each of them breakable and nothing else moving with it.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData, diyaGlToScenario, extractTaxDataFromBook } from "../lib/diya-gl-loader.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { runBookChecks, bookChecksJson, previewHelper, applyHelper } from "../lib/book-checks.js";
import { buildFileReportDocument } from "../bin/export.js";
import * as ltdProduct from "../products/ltd.js";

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
const LTD_IDS = [
  "book-car-vat-taken-back",
  "book-ltd-bank-line-has-side",
  "book-ltd-bank-code-analysed",
  "book-ltd-straddling-line-has-vat-period",
  "book-ltd-payroll-line-names-employee",
  "book-ltd-fixed-asset-rows-fit-schedule",
  "book-ltd-transfer-has-counter-leg",
  "book-ltd-dividend-within-distributable-profits",
  "book-ltd-cis-on-subcontractor-line",
];
const COMPANY_WARNING_IDS = [
  "book-journal-balances",
  "book-journal-has-reason",
  "book-journal-account-takes-journals",
  "book-journal-reverse-date",
  "book-journal-reversal-written",
  "book-ltd-vat-code-not-applied",
  "book-ltd-long-term-debtor-credit",
  "book-ltd-provision-debit-balance",
  "book-ltd-share-capital-not-paid",
  "book-ltd-holiday-accrual-reverses",
  "book-ltd-deferred-tax-frs105",
  "book-ltd-deferred-tax-asset-unrecognised",
  "book-ltd-impairment-within-carrying-amount",
  "book-ltd-goodwill-expensed",
  "book-ltd-intangible-register-matches",
  "book-ltd-goodwill-relief-may-apply",
  "book-ltd-lease-terms",
  "book-ltd-lease-payments-named",
  "book-ltd-lease-long-funding",
  "book-ltd-loan-movements-named",
  "book-ltd-loan-fee-vat",
  "book-ltd-prior-year-period",
  "book-ltd-doubtful-debts-within-debtors",
  "book-ltd-directors-loan-always-long-term",
  "book-ltd-directors-loan-s455",
  "book-ltd-directors-loan-repaid-and-redrawn",
  "book-ltd-directors-loan-repaid-while-15000-owed",
  "book-ltd-directors-loan-beneficial",
  "book-ltd-dividend-within-reserves-on-declaration",
  "book-ltd-loan-interest-in-administrative-expenses",
  "book-vat-filed-return-changed",
  "book-vat-control-differs-from-filed",
  "book-bank-statement-differs",
  "book-control-accounts-at-zero",
  "book-ltd-closing-debtors-listing",
];
const ALL_IDS = SHARED_IDS.concat(LTD_IDS, COMPANY_WARNING_IDS);

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function resultFor(results, id) {
  return results.find((r) => r.id === id);
}

function loadLtd(dir) {
  const { book, lines } = loadDiyaGlData(resolve(REPO_ROOT, ...dir.split("/")));
  const taxData = extractTaxDataFromBook(book, "ltd");
  const scenario = diyaGlToScenario(book, lines, "ltd");
  const results = calculateFromDiyaGl(book, lines, "ltd", taxData, scenario);
  return { book, lines, taxData, results };
}

const FULL = loadLtd("examples/precision-code-ltd/full");

// ============================== the Ltd example books ==============================
// Read as they stand, not as they are hoped to be.

describe("the Ltd example books", () => {
  it("Precision Code Ltd runs seventy-four rules: every check passes", () => {
    const { results, summary } = runBookChecks(clone(FULL));

    expect(results.map((r) => r.id).sort()).toEqual(ALL_IDS.slice().sort());
    for (const id of ["book-dates-in-period", "book-accounts-in-chart", "book-amounts-whole-pence"]) {
      expect(resultFor(results, id).result, id).toBe("pass");
    }
    for (const id of LTD_IDS) {
      expect(resultFor(results, id).result, id).toBe("pass");
    }

    // The cash top-up's counter leg on the current account clears the one
    // warning the transfer used to raise; the check has nothing left to
    // report.
    const transfers = resultFor(results, "book-ltd-transfer-has-counter-leg");
    expect(transfers.offenders).toEqual([]);

    // Turnover is well over the VAT threshold, and the book says the company
    // is registered, so the threshold warning passes. The opening, transfer
    // and stock journals -- whose two legs share a journal, date, amount and
    // detail by construction -- still read as no duplicate.
    expect(resultFor(results, "book-vat-threshold").result).toBe("pass");
    expect(resultFor(results, "book-duplicate-entries").actual).toBe(0);

    // Precision Code Ltd's own books trip five of the report-only
    // Company warnings: its stock journal, its VAT-exempt and outside-scope
    // purchases, its directors' loan, its loan interest and its goodwill
    // purchase written off with no register entry.
    for (const id of [
      "book-journal-account-takes-journals",
      "book-ltd-vat-code-not-applied",
      "book-ltd-directors-loan-always-long-term",
      "book-ltd-loan-interest-in-administrative-expenses",
      "book-ltd-goodwill-expensed",
    ]) {
      expect(resultFor(results, id).result, id).toBe("warn");
    }
    expect(summary).toEqual({ pass: 68, warn: 6, fail: 0 });
  });

  it("BrickWork Pro (Company, non-VAT): the year-end sweep's missing savings leg warns, and the other seventy-three rules pass", () => {
    const { results, summary } = runBookChecks(loadLtd("examples/brickwork-pro/ltd-nonvat"));
    const transfers = resultFor(results, "book-ltd-transfer-has-counter-leg");
    expect(transfers.result).toBe("warn");
    expect(transfers.offenders.map((offender) => offender.entryNumber)).toEqual(["TXN-0167"]);
    for (const id of ALL_IDS.filter((id) => id !== "book-ltd-transfer-has-counter-leg"))
      expect(resultFor(results, id).result, id).toBe("pass");
    expect(summary).toEqual({ pass: 73, warn: 1, fail: 0 });
  });

  it("BrickWork Pro (Company, VAT): every rule passes, the VAT threshold on turnover net of VAT", () => {
    const { results, summary } = runBookChecks(loadLtd("examples/brickwork-pro/ltd-vat"));
    for (const id of ALL_IDS) expect(resultFor(results, id).result, id).toBe("pass");
    expect(summary).toEqual({ pass: 74, warn: 0, fail: 0 });
    expect(resultFor(results, "book-vat-threshold").label).toBe(
      "Turnover for the year is £112,500.00 net of VAT, against a £90,000.00 VAT registration threshold; the book says the business is registered.",
    );
  });

  it("BrickWork Pro (Company, VAT, accruals): the registered company passes the VAT threshold", () => {
    const { results } = runBookChecks(loadLtd("examples/brickwork-pro-accruals/ltd"));
    expect(resultFor(results, "book-vat-threshold").result).toBe("pass");
  });

  it("a book naming another product runs the shared rules alone", () => {
    const fixture = clone(FULL);
    fixture.book.entityInformation["diya-gl:product"] = "BasicSoleTrader";
    const { results } = runBookChecks(fixture);
    expect(results.map((r) => r.id).sort()).toEqual(SHARED_IDS.slice().sort());
  });
});

// ============================== a Company book that starts clean ==============================
// The master itself carries the cash top-up's counter leg (TXN-0918) on the
// current account, so FULL already starts every Ltd rule passing and one
// crafted change at a time can be shown to flip one rule.

function baseline() {
  return clone(FULL);
}

function lineIn(fixture, entryNumber) {
  return fixture.lines.find((l) => l.entryNumber === entryNumber);
}

// Runs the clean baseline and a mutated variant, and asserts that exactly
// the named rules changed result -- every other rule keeps the result it
// had on the baseline.
function assertOnlyTheseRulesFlip(mutated, targetIds, expectedResult) {
  const before = runBookChecks(baseline()).results;
  const after = runBookChecks(mutated).results;

  for (const id of targetIds) expect(resultFor(after, id).result, id).toBe(expectedResult);
  for (const id of ALL_IDS) {
    if (targetIds.includes(id)) continue;
    expect(resultFor(after, id).result, id).toBe(resultFor(before, id).result);
  }
}

describe("the Company baseline starts clean", () => {
  it("entering the counter leg clears the transfer warning and every Ltd rule passes", () => {
    const { results } = runBookChecks(baseline());
    for (const id of LTD_IDS) expect(resultFor(results, id).result, id).toBe("pass");
  });
});

describe("each Ltd rule is breakable by one crafted change, and only that rule flips", () => {
  it("ltd-bank-line-has-side: a bank entry with no debit or credit code", () => {
    const fixture = baseline();
    delete lineIn(fixture, "TXN-0026").debitCreditCode;
    assertOnlyTheseRulesFlip(fixture, ["book-ltd-bank-line-has-side"], "fail");
  });

  it("ltd-bank-code-analysed: a cash receipt coded RV, which only the statement books analyse", () => {
    const fixture = baseline();
    const line = lineIn(fixture, "TXN-0026");
    line.accountMainID = "cash-account";
    line["diya-gl:bankAccountID"] = "cash-account";
    line["diya-gl:bankCode"] = "RV";
    line.debitCreditCode = "D";
    assertOnlyTheseRulesFlip(fixture, ["book-ltd-bank-code-analysed"], "fail");
  });

  it("ltd-bank-code-analysed: a bank entry on an account with no workbook", () => {
    const fixture = baseline();
    const line = lineIn(fixture, "TXN-0026");
    line.accountMainID = "1240";
    line["diya-gl:bankAccountID"] = "1240";
    assertOnlyTheseRulesFlip(fixture, ["book-ltd-bank-code-analysed"], "fail");
  });

  it("ltd-transfer-has-counter-leg: the transfer's other leg removed", () => {
    const fixture = baseline();
    fixture.lines = fixture.lines.filter((l) => l.entryNumber !== "TXN-0918");
    assertOnlyTheseRulesFlip(fixture, ["book-ltd-transfer-has-counter-leg"], "warn");
  });

  it("ltd-straddling-line-has-vat-period: a purchase after the year end with no VAT period", () => {
    const fixture = baseline();
    lineIn(fixture, "TXN-0164").postingDate = "2026-04-15";
    assertOnlyTheseRulesFlip(fixture, ["book-ltd-straddling-line-has-vat-period", "book-dates-in-period"], "fail");
  });

  it("ltd-payroll-line-names-employee: a payslip for someone the book never employed", () => {
    const fixture = baseline();
    const line = lineIn(fixture, "TXN-0074");
    line["diya-gl:employeeID"] = "EMP999";
    line.detailComment = "Nobody";
    assertOnlyTheseRulesFlip(fixture, ["book-ltd-payroll-line-names-employee"], "fail");
  });

  it("ltd-dividend-within-distributable-profits: a dividend far above the year's profits", () => {
    const fixture = baseline();
    fixture.book.dividends[0].amount = 10000000;
    assertOnlyTheseRulesFlip(
      fixture,
      ["book-ltd-dividend-within-distributable-profits", "book-ltd-dividend-within-reserves-on-declaration"],
      "warn",
    );
  });

  it("ltd-cis-on-subcontractor-line: a CIS deduction on a materials purchase", () => {
    const fixture = baseline();
    const materials = fixture.lines.find((l) => l.sourceJournalID === "purchases" && l.accountMainID === "stock-and-materials");
    materials["diya-gl:cisDeduction"] = 100.0;
    assertOnlyTheseRulesFlip(fixture, ["book-ltd-cis-on-subcontractor-line"], "warn");
  });

  it("ltd-fixed-asset-rows-fit-schedule: nine assets bought in a year with eight new-asset rows", () => {
    const fixture = baseline();
    const existing = fixture.lines.filter((l) => l.sourceJournalID === "purchases" && l.accountMainID === "fixed-asset-purchases").length;
    for (let i = existing; i < 9; i++) {
      fixture.lines.push({
        entryNumber: `BREAK-FA-${i}`,
        sourceJournalID: "purchases",
        postingDate: "2025-09-1" + (i % 10),
        accountMainID: "fixed-asset-purchases",
        amount: 1200.0 + i,
        detailComment: "Toolshed Ltd asset " + i,
        taxCode: "S",
        taxRate: 0.2,
      });
    }
    assertOnlyTheseRulesFlip(fixture, ["book-ltd-fixed-asset-rows-fit-schedule"], "fail");
  });

  it("ltd-fixed-asset-rows-fit-schedule: a sixth motor vehicle in a block of five rows", () => {
    const fixture = baseline();
    for (let i = 0; i < 5; i++) {
      fixture.book.fixedAssets.push({
        assetID: `BREAK-VAN-${i}`,
        class: "motorVehicles",
        description: "Second van " + i,
        cost: 12000.0,
        accumulatedDepreciation: 1000.0,
      });
    }
    assertOnlyTheseRulesFlip(fixture, ["book-ltd-fixed-asset-rows-fit-schedule"], "fail");
  });

  it("ltd-fixed-asset-rows-fit-schedule: more disposals than there are asset rows to attach them to", () => {
    const fixture = baseline();
    for (let i = 0; i < 9; i++) {
      fixture.lines.push({
        entryNumber: `BREAK-FS-${i}`,
        sourceJournalID: "sales",
        documentReference: "INV-BREAK",
        postingDate: "2025-10-1" + (i % 10),
        accountMainID: "fixed-asset-sales",
        amount: 500.0 + i,
        detailComment: "Asset sold to buyer " + i,
        taxCode: "S",
        taxRate: 0.2,
      });
      // Each disposal is still owed at the year end, so the closing debtors
      // list it and the listing keeps step with the ledger.
      fixture.book.debtors.push({ counterparty: "Asset sold to buyer " + i, invoice: "INV-BREAK", amount: 500.0 + i, timing: "closing" });
    }
    assertOnlyTheseRulesFlip(fixture, ["book-ltd-fixed-asset-rows-fit-schedule"], "fail");
  });

  it("ltd-fixed-asset-rows-fit-schedule: a third hire purchase agreement in two rows", () => {
    const fixture = baseline();
    fixture.book.hpAgreements.push({
      agreementID: "HP-2025-03",
      financeCompany: "Close Brothers Asset Finance",
      supplier: "Precision Tooling Supplies",
      amountFinanced: 4000.0,
      adminCharges: 50.0,
      totalInterest: 500.0,
      termMonths: 20,
      startDate: "2025-11-01",
    });
    assertOnlyTheseRulesFlip(fixture, ["book-ltd-fixed-asset-rows-fit-schedule"], "fail");
  });
});

// ============================== the shared checks a Company book reads differently ==============================

describe("the shared checks a Company book reads differently", () => {
  it("a straddling purchase carrying a VAT period end passes both date rules", () => {
    const fixture = baseline();
    const line = lineIn(fixture, "TXN-0164");
    line.postingDate = "2026-04-15";
    line["diya-gl:vatPeriodEnd"] = "2026-05-31";
    const { results } = runBookChecks(fixture);
    expect(resultFor(results, "book-ltd-straddling-line-has-vat-period").result).toBe("pass");
    expect(resultFor(results, "book-dates-in-period").result).toBe("pass");
  });

  it("bank, payroll and journal lines never fail the chart check on a Company book", () => {
    const fixture = baseline();
    const offJournalLines = fixture.lines.filter((l) => l.sourceJournalID !== "sales" && l.sourceJournalID !== "purchases");
    expect(offJournalLines).toHaveLength(218);
    expect(resultFor(runBookChecks(fixture).results, "book-accounts-in-chart").result).toBe("pass");

    // The same lines against the shared rule alone: the chart declares a
    // sales and a purchases table, and nothing those 218 lines post to.
    const asAnotherProduct = clone(fixture);
    asAnotherProduct.book.entityInformation["diya-gl:product"] = "BasicSoleTrader";
    const shared = resultFor(runBookChecks(asAnotherProduct).results, "book-accounts-in-chart");
    expect(shared.result).toBe("fail");
    expect(shared.actual).toBe(218);
  });

  it("the straddling rule offers the shared move-into-the-period helper", () => {
    const fixture = baseline();
    lineIn(fixture, "TXN-0164").postingDate = "2026-04-15";
    const preview = previewHelper(fixture, "book-ltd-straddling-line-has-vat-period");
    expect(preview.title).toBe("Move these entries into the period");
    expect(preview.changes).toEqual([{ entryNumber: "TXN-0164", was: "2026-04-15", becomes: "2026-03-31", amount: 5000, what: "date" }]);

    const applied = applyHelper(fixture, "book-ltd-straddling-line-has-vat-period");
    const after = runBookChecks({ ...fixture, lines: applied });
    expect(resultFor(after.results, "book-ltd-straddling-line-has-vat-period").result).toBe("pass");
  });

  it("a rule with no helper offers none", () => {
    const fixture = baseline();
    delete lineIn(fixture, "TXN-0026").debitCreditCode;
    expect(resultFor(runBookChecks(fixture).results, "book-ltd-bank-line-has-side").helper).toBeUndefined();
    expect(previewHelper(fixture, "book-ltd-bank-line-has-side")).toBeNull();
    expect(() => applyHelper(fixture, "book-ltd-bank-line-has-side")).toThrow('No helper called "book-ltd-bank-line-has-side"');
  });
});

// ============================== the writer behind the bank code rule ==============================

describe("the bank code rule and the writer agree", () => {
  it("a code the rule rejects is a code cellWrites refuses to lay a column out for", () => {
    const fixture = baseline();
    const line = lineIn(fixture, "TXN-0026");
    line.accountMainID = "cash-account";
    line["diya-gl:bankAccountID"] = "cash-account";
    line["diya-gl:bankCode"] = "RV";
    line.debitCreditCode = "D";

    expect(resultFor(runBookChecks(fixture).results, "book-ltd-bank-code-analysed").result).toBe("fail");

    const scenario = diyaGlToScenario(fixture.book, fixture.lines, "ltd");
    expect(() => ltdProduct.cellWrites(scenario, 2025, 3)).toThrow("Cashaccount.xlsx analyses no receipt under code RV");
  });
});

// ============================== the writer behind the Schedule rows rule ==============================

describe("the Schedule rows rule and the writer agree", () => {
  const RULE = "book-ltd-fixed-asset-rows-fit-schedule";

  // Asset purchases, each linked to its own fixed asset of the class given,
  // at a rate of its own where one is given.
  function withAssetPurchases(fixture, assetClass, count, depreciationRate) {
    const entries = [];
    for (let i = 0; i < count; i++) {
      const assetID = `ROWS-${assetClass}-${i}`;
      const entryNumber = `ROWS-FA-${assetClass}-${i}`;
      fixture.book.fixedAssets.push({
        assetID,
        class: assetClass,
        description: `${assetClass} ${i}`,
        cost: 1000.0 + i,
        ...(depreciationRate === undefined ? {} : { depreciationRate }),
      });
      fixture.lines.push({
        entryNumber,
        "sourceJournalID": "purchases",
        "postingDate": "2025-10-1" + i,
        "accountMainID": "fixed-asset-purchases",
        "amount": 1200.0 + i,
        "detailComment": "Toolshed Ltd",
        "taxCode": "S",
        "taxRate": 0.2,
        "diya-gl:assetID": assetID,
      });
      entries.push(entryNumber);
    }
    return entries;
  }

  it("names the rated purchase past its class's new-asset rows, where the writer throws", () => {
    const fixture = baseline();
    const entries = withAssetPurchases(fixture, "fixturesFittings", 6, 0.2);
    const result = resultFor(runBookChecks(fixture).results, RULE);
    expect(result.result).toBe("fail");
    expect(result.offenders.map((offender) => offender.entryNumber)).toEqual([entries[5]]);

    const scenario = diyaGlToScenario(fixture.book, fixture.lines, "ltd");
    expect(() => ltdProduct.cellWrites(scenario, 2025, 3)).toThrow("new-asset rows for that class");
  });

  it("passes rated purchases spread over two classes that fit, which the writer writes", () => {
    const fixture = baseline();
    withAssetPurchases(fixture, "computerTechnology", 3, 0.5);
    withAssetPurchases(fixture, "plantMachinery", 3);
    expect(resultFor(runBookChecks(fixture).results, RULE).result).toBe("pass");

    const scenario = diyaGlToScenario(fixture.book, fixture.lines, "ltd");
    expect(() => ltdProduct.cellWrites(scenario, 2025, 3)).not.toThrow();
  });
});

// ============================== bookchecks.json ==============================

describe("bookChecksJson over a Company book", () => {
  it("is the same bytes whatever order the lines arrived in", () => {
    const fixture = baseline();
    const reversed = { ...fixture, lines: fixture.lines.slice().reverse() };
    expect(bookChecksJson(runBookChecks(reversed).results)).toBe(bookChecksJson(runBookChecks(fixture).results));
  });

  it("lists the seventy-four ids in id order", () => {
    const parsed = JSON.parse(bookChecksJson(runBookChecks(baseline()).results));
    expect(parsed.map((r) => r.id)).toEqual(ALL_IDS.slice().sort());
  });
});

// ============================== the engine checks a book field can fail ==============================
// These are not book checks: they live in the product's checkCompliance and
// reach a surface through the D-to-R loop, so a page edit that lands a book
// field wrong shows up here rather than in bookchecks.json.

describe("the engine checks a book field can fail", () => {
  function engineChecksFailing(lines) {
    const document = buildFileReportDocument(FULL.book, lines, "ltd", ltdProduct);
    return document.values.filter((v) => v.key.startsWith("check/") && v.value !== "pass").map((v) => v.key.slice("check/".length));
  }

  it("an opening stock entry out by ten pounds fails every check that reads the opening balance sheet", () => {
    expect(engineChecksFailing(FULL.lines)).toEqual([]);

    // Each of these checks allows a pound either way, so the corruption has
    // to clear that: a one-pound change lands on the tolerance itself and
    // turns on the last bit of the residue.
    const lines = clone(FULL.lines);
    lines.find((l) => l.documentReference === "OB-001" && l.accountMainID === "stock").amount = 10010;
    expect(engineChecksFailing(lines)).toEqual([
      "Opening balance sheet: accuracy check (E37)",
      "Published balance sheet: net assets (F33) = shareholders' funds (F39)",
      "Stock: opening carried in from the opening balance sheet",
      "Trial Balance: audit accuracy (EJ91)",
      "Trial Balance: opening balances audit check (D91)",
    ]);
  });
});
