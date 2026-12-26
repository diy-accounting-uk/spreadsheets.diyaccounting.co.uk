// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// book-checks.test.js — the book checks and warnings over the three
// example books, plus a controlled fixture that proves every one of the
// eight rules breakable by exactly one crafted change.

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { asReadFromWorkbook } from "../lib/year-lines.js";
import { runBookChecks, bookChecksJson, previewHelper, applyHelper } from "../lib/book-checks.js";
import { buildNewBook } from "../lib/diya-gl-new-book.js";
import { buildFileReportDocument } from "../bin/export.js";
import { productModule } from "../lib/products.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, "..", "..");
const DATA_DIR = resolve(REPO_ROOT, "app", "data");

const TAX_DATA = parseTOML(readFileSync(resolve(DATA_DIR, "se-2025-2026.toml"), "utf8"));

function resultFor(results, id) {
  return results.find((r) => r.id === id);
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

const CHECK_IDS = ["book-dates-in-period", "book-accounts-in-chart", "book-amounts-whole-pence", "book-history-sequence"];
const WARNING_IDS = [
  "book-asset-without-purchase",
  "book-bought-asset-register",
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
const ALL_IDS = CHECK_IDS.concat(WARNING_IDS);

// ============================== the three example books ==============================
// Real fixtures, discovered from their own data rather than assumed clean.

describe("the three example books", () => {
  it("Precision Code Trading: the three checks pass, and turnover has passed the VAT threshold", () => {
    const { book, lines } = loadDiyaGlData(resolve(REPO_ROOT, "examples", "precision-code-ltd", "bst"));
    const { results, summary } = runBookChecks({ book, lines, taxData: TAX_DATA });

    for (const id of CHECK_IDS) expect(resultFor(results, id).result, id).toBe("pass");

    const vat = resultFor(results, "book-vat-threshold");
    expect(vat.result).toBe("warn");
    expect(vat.actual).toBeCloseTo(409180, 2);

    for (const id of [
      "book-duplicate-entries",
      "book-empty-detail",
      "book-missing-document-reference",
      "book-negative-amount",
      "book-empty-month",
      "book-posting-status-counted",
      "book-currency-not-gbp",
      "book-original-amount-translates",
      "book-exchange-rate-has-source",
      "book-paye-paid-as-due",
      "book-revision-left-open",
      "book-stock-selling-price-without-count",
    ]) {
      expect(resultFor(results, id).result, id).toBe("pass");
    }
    expect(summary).toEqual({ pass: 29, warn: 1, fail: 0 });
  });

  it("SP Sixty Driving: every entry sits inside the declared period, and only the 180 sales without a document reference warn", () => {
    const { book, lines } = loadDiyaGlData(resolve(REPO_ROOT, "examples", "sp-sixty-driving", "bst"));
    const { results, summary } = runBookChecks({ book, lines, taxData: TAX_DATA });

    const datesCheck = resultFor(results, "book-dates-in-period");
    expect(datesCheck.result).toBe("pass");
    expect(datesCheck.actual).toBe(0);
    expect(datesCheck.offenders).toHaveLength(0);

    expect(resultFor(results, "book-accounts-in-chart").result).toBe("pass");
    expect(resultFor(results, "book-amounts-whole-pence").result).toBe("pass");
    for (const id of WARNING_IDS.filter((warningId) => warningId !== "book-missing-document-reference")) {
      expect(resultFor(results, id).result, id).toBe("pass");
    }
    expect(resultFor(results, "book-missing-document-reference").actual).toBe(180);

    expect(summary).toEqual({ pass: 29, warn: 1, fail: 0 });
  });

  it("Kestrel Executive Cars: every entry sits inside the declared period", () => {
    const { book, lines } = loadDiyaGlData(resolve(REPO_ROOT, "examples", "kestrel-executive-cars", "taxi"));
    const { results } = runBookChecks({ book, lines, taxData: TAX_DATA });

    expect(resultFor(results, "book-dates-in-period").result).toBe("pass");
  });

  it("BrickWork Pro (non-VAT): every check and every warning pass", () => {
    const { book, lines } = loadDiyaGlData(resolve(REPO_ROOT, "examples", "brickwork-pro", "bst-nonvat"));
    const { results, summary } = runBookChecks({ book, lines, taxData: TAX_DATA });

    for (const id of ALL_IDS) expect(resultFor(results, id).result, id).toBe("pass");
    expect(summary).toEqual({ pass: 30, warn: 0, fail: 0 });
  });
});

// ============================== a controlled, breakable fixture ==============================
// A small synthetic book, one line per month across the year so every
// warning and every check starts clean, then one crafted change per rule.

const BASE_BOOK = {
  documentInfo: { periodCoveredStart: "2025-04-01", periodCoveredEnd: "2026-03-31" },
  entityInformation: { "diya-gl:product": "BasicSoleTrader" },
  accounts: {
    sales: { "sales-product-a": { accountMainDescription: "Sales" } },
    purchases: { "stock-and-materials": { accountMainDescription: "Stock" }, "general-admin": { accountMainDescription: "General admin" } },
  },
};

const BASE_LINES = [
  {
    entryNumber: "BASE-01",
    sourceJournalID: "sales",
    postingDate: "2025-04-05",
    accountMainID: "sales-product-a",
    amount: 1000.0,
    detailComment: "Acme Ltd invoice 1",
    documentReference: "INV-1",
  },
  {
    entryNumber: "BASE-02",
    sourceJournalID: "purchases",
    postingDate: "2025-05-05",
    accountMainID: "stock-and-materials",
    amount: 100.0,
    detailComment: "Supplier A",
  },
  {
    entryNumber: "BASE-03",
    sourceJournalID: "purchases",
    postingDate: "2025-06-05",
    accountMainID: "general-admin",
    amount: 20.0,
    detailComment: "Office costs June",
  },
  {
    entryNumber: "BASE-04",
    sourceJournalID: "purchases",
    postingDate: "2025-07-05",
    accountMainID: "stock-and-materials",
    amount: 150.0,
    detailComment: "Supplier B",
  },
  {
    entryNumber: "BASE-05",
    sourceJournalID: "purchases",
    postingDate: "2025-08-05",
    accountMainID: "general-admin",
    amount: 25.0,
    detailComment: "Office costs Aug",
  },
  {
    entryNumber: "BASE-06",
    sourceJournalID: "purchases",
    postingDate: "2025-09-05",
    accountMainID: "stock-and-materials",
    amount: 175.0,
    detailComment: "Supplier C",
  },
  {
    entryNumber: "BASE-07",
    sourceJournalID: "sales",
    postingDate: "2025-10-05",
    accountMainID: "sales-product-a",
    amount: 2000.0,
    detailComment: "Acme Ltd invoice 2",
    documentReference: "INV-2",
  },
  {
    entryNumber: "BASE-08",
    sourceJournalID: "purchases",
    postingDate: "2025-11-05",
    accountMainID: "general-admin",
    amount: 30.0,
    detailComment: "Office costs Nov",
  },
  {
    entryNumber: "BASE-09",
    sourceJournalID: "purchases",
    postingDate: "2025-12-05",
    accountMainID: "stock-and-materials",
    amount: 200.0,
    detailComment: "Supplier D",
  },
  {
    entryNumber: "BASE-10",
    sourceJournalID: "purchases",
    postingDate: "2026-01-05",
    accountMainID: "general-admin",
    amount: 35.0,
    detailComment: "Office costs Jan",
  },
  {
    entryNumber: "BASE-11",
    sourceJournalID: "purchases",
    postingDate: "2026-02-05",
    accountMainID: "stock-and-materials",
    amount: 225.0,
    detailComment: "Supplier E",
  },
  {
    entryNumber: "BASE-12",
    sourceJournalID: "purchases",
    postingDate: "2026-03-05",
    accountMainID: "general-admin",
    amount: 40.0,
    detailComment: "Office costs Mar",
  },
];

// A threshold well above the fixture's £3,000 turnover, so the baseline
// starts clean on the VAT warning too.
const BASE_TAX_DATA = { vat: { registration_threshold: 90000 } };

function baseline() {
  return { book: clone(BASE_BOOK), lines: clone(BASE_LINES), taxData: clone(BASE_TAX_DATA) };
}

describe("the controlled fixture starts clean", () => {
  it("passes all thirty rules", () => {
    const { book, lines, taxData } = baseline();
    const { results, summary } = runBookChecks({ book, lines, taxData });
    for (const id of ALL_IDS) expect(resultFor(results, id).result, id).toBe("pass");
    expect(summary).toEqual({ pass: 30, warn: 0, fail: 0 });
  });
});

// Runs the baseline and a mutated variant, and asserts that only `targetId`
// changed result -- every other rule keeps the same result it had on the
// clean baseline.
function assertOnlyThisRuleFlips(mutated, targetId, expectedResult) {
  const before = runBookChecks(baseline()).results;
  const after = runBookChecks(mutated).results;

  expect(resultFor(after, targetId).result).toBe(expectedResult);
  for (const id of ALL_IDS) {
    if (id === targetId) continue;
    expect(resultFor(after, id).result, id).toBe(resultFor(before, id).result);
  }
}

describe("each rule is breakable by one crafted change, and only that rule flips", () => {
  it("book-dates-in-period: a purchase dated after the period end", () => {
    const fixture = baseline();
    fixture.lines.push({
      entryNumber: "BREAK-DATE",
      sourceJournalID: "purchases",
      postingDate: "2026-04-15",
      accountMainID: "stock-and-materials",
      amount: 60.0,
      detailComment: "Late invoice",
    });
    assertOnlyThisRuleFlips(fixture, "book-dates-in-period", "fail");
  });

  it("book-accounts-in-chart: a purchase posted to an account the chart never declares", () => {
    const fixture = baseline();
    fixture.lines.push({
      entryNumber: "BREAK-ACCOUNT",
      sourceJournalID: "purchases",
      postingDate: "2025-05-20",
      accountMainID: "9999",
      amount: 15.0,
      detailComment: "Unposted item",
    });
    assertOnlyThisRuleFlips(fixture, "book-accounts-in-chart", "fail");
  });

  it("book-amounts-whole-pence: a purchase amount finer than a penny", () => {
    const fixture = baseline();
    fixture.lines.push({
      entryNumber: "BREAK-PENCE",
      sourceJournalID: "purchases",
      postingDate: "2025-05-21",
      accountMainID: "stock-and-materials",
      amount: 12.345,
      detailComment: "Sub-penny item",
    });
    assertOnlyThisRuleFlips(fixture, "book-amounts-whole-pence", "fail");
  });

  it("book-vat-flat-rate-percent: a book on the Flat Rate Scheme with no percentage", () => {
    const fixture = baseline();
    fixture.book.entityInformation = { ...fixture.book.entityInformation, "diya-gl:vatFlatRateScheme": true };
    assertOnlyThisRuleFlips(fixture, "book-vat-flat-rate-percent", "warn");
    fixture.book.entityInformation["diya-gl:vatFlatRatePercent"] = 12.5;
    expect(resultFor(runBookChecks(fixture).results, "book-vat-flat-rate-percent").result).toBe("pass");
    delete fixture.book.entityInformation["diya-gl:vatFlatRatePercent"];
    fixture.book.entityInformation["diya-gl:vatFlatRatePeriods"] = [
      { from: "2025-04-01", percent: 11.5 },
      { from: "2025-10-01", percent: 12.5 },
    ];
    expect(resultFor(runBookChecks(fixture).results, "book-vat-flat-rate-percent")).toMatchObject({ result: "pass", actual: 12.5 });
  });

  it("book-vat-flat-rate-percent: the VAT table's scheme, and a percentage with no word of the scheme", () => {
    const resultOf = (vat, entity = {}) => {
      const fixture = baseline();
      fixture.book.entityInformation = { ...fixture.book.entityInformation, ...entity };
      fixture.book.tax = { ...fixture.book.tax, vat: { ...fixture.book.tax?.vat, ...vat } };
      return resultFor(runBookChecks(fixture).results, "book-vat-flat-rate-percent");
    };
    expect(resultOf({ flatRateScheme: true, flatRatePercentage: 0.12 })).toMatchObject({ result: "pass", actual: 12 });
    expect(resultOf({ flatRateScheme: true })).toMatchObject({ result: "warn", actual: 0 });
    expect(resultOf({ flatRateScheme: true }).consequence).toContain("gives no flat rate percentage");
    expect(resultOf({ flatRatePercentage: 0.12 })).toMatchObject({ result: "warn", actual: 0 });
    expect(resultOf({ flatRatePercentage: 0.12 }).consequence).toContain("does not say whether the business uses the VAT Flat Rate Scheme");
    expect(resultOf({ flatRateScheme: false, flatRatePercentage: 0.12 })).toMatchObject({ result: "pass", actual: 0 });
    expect(resultOf({ flatRatePercentage: 0.12 }, { "diya-gl:vatFlatRateScheme": false })).toMatchObject({ result: "pass", actual: 0 });
  });

  it("book-summary-lines: a purchase marked as a quarter's total, named in the warning", () => {
    const fixture = baseline();
    fixture.lines.push({
      "entryNumber": "BREAK-SUMMARY",
      "sourceJournalID": "purchases",
      "postingDate": "2025-06-30",
      "accountMainID": "stock-and-materials",
      "amount": 120.0,
      "taxAmount": 20.0,
      "detailComment": "All UK costs",
      "diya-gl:summary": true,
    });
    assertOnlyThisRuleFlips(fixture, "book-summary-lines", "warn");
    const warning = resultFor(runBookChecks(fixture).results, "book-summary-lines");
    expect(warning.offenders.map((o) => o.entryNumber)).toEqual(["BREAK-SUMMARY"]);
    expect(warning.consequence).toBe(
      "These lines are totals, not single sales and purchases: BREAK-SUMMARY (All UK costs). HMRC asks for a record of each one. Add the invoices as lines when you can.",
    );
  });

  it("book-vat-threshold: a registration threshold below the fixture's own turnover", () => {
    const fixture = baseline();
    fixture.taxData.vat.registration_threshold = 2500;
    assertOnlyThisRuleFlips(fixture, "book-vat-threshold", "warn");
  });

  it("book-duplicate-entries: a second line matching an existing one's journal, date, amount and detail", () => {
    const fixture = baseline();
    fixture.lines.push({
      entryNumber: "BREAK-DUPLICATE",
      sourceJournalID: "purchases",
      postingDate: "2025-05-05",
      accountMainID: "stock-and-materials",
      amount: 100.0,
      detailComment: "Supplier A",
    });
    assertOnlyThisRuleFlips(fixture, "book-duplicate-entries", "warn");
  });

  it("book-duplicate-entries: two legs of one balanced journal entry are not a duplicate of each other", () => {
    const fixture = baseline();
    fixture.lines.push(
      {
        entryNumber: "BREAK-JOURNAL-D",
        sourceJournalID: "purchases",
        postingDate: "2025-05-06",
        accountMainID: "stock-and-materials",
        debitCreditCode: "D",
        amount: 250.0,
        detailComment: "Opening stock correction",
      },
      {
        entryNumber: "BREAK-JOURNAL-C",
        sourceJournalID: "purchases",
        postingDate: "2025-05-06",
        accountMainID: "general-admin",
        debitCreditCode: "C",
        amount: 250.0,
        detailComment: "Opening stock correction",
      },
    );
    assertOnlyThisRuleFlips(fixture, "book-duplicate-entries", "pass");
  });

  it("book-empty-detail: a purchase with a blank detail", () => {
    const fixture = baseline();
    fixture.lines.push({
      entryNumber: "BREAK-DETAIL",
      sourceJournalID: "purchases",
      postingDate: "2025-05-22",
      accountMainID: "stock-and-materials",
      amount: 45.0,
      detailComment: "   ",
    });
    assertOnlyThisRuleFlips(fixture, "book-empty-detail", "warn");
  });

  it("book-missing-document-reference: a sale with a blank document reference", () => {
    const fixture = baseline();
    fixture.lines.push({
      entryNumber: "BREAK-DOCUMENT-REFERENCE",
      sourceJournalID: "sales",
      postingDate: "2025-05-24",
      accountMainID: "sales-product-a",
      amount: 80.0,
      detailComment: "Walk-in customer",
      documentReference: "  ",
    });
    assertOnlyThisRuleFlips(fixture, "book-missing-document-reference", "warn");
  });

  it("book-negative-amount: a purchase with an amount below zero", () => {
    const fixture = baseline();
    fixture.lines.push({
      entryNumber: "BREAK-NEGATIVE",
      sourceJournalID: "purchases",
      postingDate: "2025-05-23",
      accountMainID: "stock-and-materials",
      amount: -75.0,
      detailComment: "Refund from supplier",
    });
    assertOnlyThisRuleFlips(fixture, "book-negative-amount", "warn");
  });

  it("book-empty-month: moving the only entry in a month elsewhere leaves that month empty", () => {
    const fixture = baseline();
    const july = fixture.lines.find((l) => l.entryNumber === "BASE-04");
    july.postingDate = "2025-04-20";
    assertOnlyThisRuleFlips(fixture, "book-empty-month", "warn");

    const { results } = runBookChecks(fixture);
    const emptyMonth = resultFor(results, "book-empty-month");
    expect(emptyMonth.actual).toBe(1);
    expect(emptyMonth.offenders).toEqual([{ month: "2025-07" }]);
  });

  it("book-empty-month: a line dated 2031 leaves it to the period check, and hides no month that is empty", () => {
    const wrongYear = {
      entryNumber: "BREAK-YEAR",
      sourceJournalID: "sales",
      postingDate: "2031-06-15",
      accountMainID: "sales-product-a",
      amount: 60,
      documentReference: "INV-BREAK-YEAR",
      detailComment: "Typed the wrong year",
    };
    const fixture = baseline();
    fixture.lines.push(wrongYear);
    assertOnlyThisRuleFlips(fixture, "book-dates-in-period", "fail");
    expect(resultFor(runBookChecks(fixture).results, "book-dates-in-period").offenders.map((line) => line.postingDate)).toEqual([
      "2031-06-15",
    ]);

    fixture.lines.find((line) => line.entryNumber === "BASE-04").postingDate = "2025-04-20";
    expect(resultFor(runBookChecks(fixture).results, "book-empty-month").offenders).toEqual([{ month: "2025-07" }]);
  });
});

describe("what the period check says a line outside the year does", () => {
  it.each([
    ["bst", "brickwork-pro/bst-nonvat", "cell/Profit & Loss Acc!C4"],
    ["se", "brickwork-pro/se-nonvat", "cell/Financialaccounts.xlsx!Profit & Loss Account!B9"],
    ["taxi", "sp-sixty-driving/taxi", "cell/Profit & Loss Acc!B5"],
    ["ltd", "brickwork-pro/ltd-nonvat", "cell/Financialaccounts.xlsx!CT600!AK66"],
  ])("%s: the year's totals leave it out, and a workbook's own count it, as the check says", (product, example, turnoverKey) => {
    const { book, lines } = loadDiyaGlData(resolve(REPO_ROOT, "examples", example));
    const sale = lines.find((line) => line.sourceJournalID === "sales" && line.postingDate.slice(5, 7) === "06");
    const outside = lines.map((line) => (line === sale ? { ...line, postingDate: "2031" + line.postingDate.slice(4) } : line));
    const turnover = (bookLines, of = book) =>
      Number(
        buildFileReportDocument(of, bookLines, product, productModule(product)).values.find((value) => value.key === turnoverKey).value,
      );

    expect(turnover(lines) - turnover(lines.filter((line) => line !== sale))).toBe(sale.amount);
    expect(turnover(outside)).toBe(turnover(lines.filter((line) => line !== sale)));
    expect(turnover(outside, asReadFromWorkbook(book))).toBe(turnover(lines));

    const { results } = runBookChecks({ book, lines: outside });
    expect(resultFor(results, "book-dates-in-period").consequence).toMatch(
      /^An entry dated outside \d{4}-\d{2}-\d{2} to \d{4}-\d{2}-\d{2} is in no month of the year, so no month lists it\. The figures of the year leave it out\.$/,
    );
    if (product === "ltd") {
      expect(resultFor(results, "book-ltd-straddling-line-has-vat-period").consequence).toMatch(
        /no month lists it, and the figures of the year leave it out\.$/,
      );
    }
  });
});

describe("book-vat-threshold reads whether the book is VAT registered", () => {
  it("an unregistered book over the threshold warns, measuring its sales total as it stands", () => {
    const fixture = baseline();
    fixture.taxData.vat = { registration_threshold: 2500, standard_rate: 0.2 };
    const vat = resultFor(runBookChecks(fixture).results, "book-vat-threshold");

    expect(vat.result).toBe("warn");
    expect(vat.actual).toBe(3000);
    expect(vat.label).toBe("Turnover for the year is £3,000.00, against a £2,500.00 VAT registration threshold.");
    expect(vat.consequence).toMatch(/must register for VAT with HMRC within 30 days/);
  });

  it("a registered book over the threshold passes, measuring its turnover net of VAT", () => {
    const fixture = baseline();
    fixture.book.entityInformation = { "diya-gl:vatRegistered": true };
    fixture.taxData.vat = { registration_threshold: 2000, standard_rate: 0.2 };
    const vat = resultFor(runBookChecks(fixture).results, "book-vat-threshold");

    expect(vat.result).toBe("pass");
    expect(vat.actual).toBe(2500);
    expect(vat.label).toBe(
      "Turnover for the year is £2,500.00 net of VAT, against a £2,000.00 VAT registration threshold; the book says the business is registered.",
    );
    expect(vat.consequence).toBeNull();
  });

  it("a book that says it is not registered is measured as an unregistered one", () => {
    const fixture = baseline();
    fixture.book.entityInformation = { "diya-gl:vatRegistered": false };
    fixture.taxData.vat = { registration_threshold: 2500, standard_rate: 0.2 };
    expect(resultFor(runBookChecks(fixture).results, "book-vat-threshold").result).toBe("warn");
  });
});

describe("book-vat-threshold nets a credit note against turnover", () => {
  it("a sale and its refund in the same month leave turnover unchanged", () => {
    const fixture = baseline();
    fixture.lines.push(
      {
        entryNumber: "CN-01",
        sourceJournalID: "sales",
        postingDate: "2025-04-10",
        accountMainID: "sales-product-a",
        amount: 500,
        detailComment: "Acme Ltd invoice 3",
      },
      {
        entryNumber: "CN-02",
        sourceJournalID: "sales",
        postingDate: "2025-04-10",
        accountMainID: "sales-product-a",
        amount: 500,
        detailComment: "Acme Ltd refund",
        documentType: "credit-note",
      },
    );
    const { results } = runBookChecks(fixture);
    expect(resultFor(results, "book-vat-threshold").actual).toBe(resultFor(runBookChecks(baseline()).results, "book-vat-threshold").actual);
  });

  it("a refund in a later month still reduces the year's turnover", () => {
    const fixture = baseline();
    fixture.lines.push(
      {
        entryNumber: "CN-03",
        sourceJournalID: "sales",
        postingDate: "2025-04-10",
        accountMainID: "sales-product-a",
        amount: 500,
        detailComment: "Acme Ltd invoice 3",
      },
      {
        entryNumber: "CN-04",
        sourceJournalID: "sales",
        postingDate: "2025-06-15",
        accountMainID: "sales-product-a",
        amount: 500,
        detailComment: "Acme Ltd refund",
        documentType: "credit-note",
      },
    );
    const { results } = runBookChecks(fixture);
    expect(resultFor(results, "book-vat-threshold").actual).toBe(resultFor(runBookChecks(baseline()).results, "book-vat-threshold").actual);
  });
});

// ============================== helpers ==============================

describe("the fix-it helpers", () => {
  it("book-dates-in-period: preview text matches the page's own wording, and applying it moves the entry inside the period", () => {
    const fixture = baseline();
    fixture.lines.push({
      entryNumber: "BREAK-DATE",
      sourceJournalID: "purchases",
      postingDate: "2026-04-15",
      accountMainID: "stock-and-materials",
      amount: 60.0,
      detailComment: "Late invoice",
    });

    const preview = previewHelper(fixture, "book-dates-in-period");
    expect(preview.title).toBe("Move these entries into the period");
    expect(preview.summary).toBe("This will change 1 line. Nothing else in the book moves.");
    expect(preview.changes).toEqual([{ entryNumber: "BREAK-DATE", was: "2026-04-15", becomes: "2026-03-31", amount: 60.0, what: "date" }]);

    const applied = applyHelper(fixture, "book-dates-in-period");
    const fixedLine = applied.find((l) => l.entryNumber === "BREAK-DATE");
    expect(fixedLine.postingDate).toBe("2026-03-31");
    expect(
      resultFor(runBookChecks({ book: fixture.book, lines: applied, taxData: fixture.taxData }).results, "book-dates-in-period").result,
    ).toBe("pass");
  });

  it("book-accounts-in-chart: preview text matches the page's own wording, and applying it reposts the entry", () => {
    const fixture = baseline();
    fixture.lines.push({
      entryNumber: "BREAK-ACCOUNT",
      sourceJournalID: "purchases",
      postingDate: "2025-05-20",
      accountMainID: "9999",
      amount: 15.0,
      detailComment: "Unposted item",
    });

    const preview = previewHelper(fixture, "book-accounts-in-chart");
    expect(preview.title).toBe("Repost these entries to the chart");
    expect(preview.summary).toBe("This will change 1 line. Nothing else in the book moves.");
    expect(preview.changes).toEqual([{ entryNumber: "BREAK-ACCOUNT", was: "9999", becomes: "Stock", amount: 15.0, what: "account" }]);

    const applied = applyHelper(fixture, "book-accounts-in-chart");
    const fixedLine = applied.find((l) => l.entryNumber === "BREAK-ACCOUNT");
    expect(fixedLine.accountMainID).toBe("stock-and-materials");
  });

  it("book-amounts-whole-pence: preview text matches the page's own wording, and applying it rounds the amount", () => {
    const fixture = baseline();
    fixture.lines.push({
      entryNumber: "BREAK-PENCE",
      sourceJournalID: "purchases",
      postingDate: "2025-05-21",
      accountMainID: "stock-and-materials",
      amount: 12.345,
      detailComment: "Sub-penny item",
    });

    const preview = previewHelper(fixture, "book-amounts-whole-pence");
    expect(preview.title).toBe("Round these amounts to the penny");
    expect(preview.summary).toBe("This will change 1 line. Nothing else in the book moves.");
    expect(preview.changes).toEqual([{ entryNumber: "BREAK-PENCE", was: "12.345", becomes: "12.35", amount: 12.345, what: "amount" }]);

    const applied = applyHelper(fixture, "book-amounts-whole-pence");
    const fixedLine = applied.find((l) => l.entryNumber === "BREAK-PENCE");
    expect(fixedLine.amount).toBe(12.35);
  });

  it("returns null for a passing check and throws for an unknown check id", () => {
    const fixture = baseline();
    expect(previewHelper(fixture, "book-dates-in-period")).toBeNull();
    expect(() => applyHelper(fixture, "book-dates-in-period")).toThrow("Nothing left for this helper to fix.");
    expect(() => applyHelper(fixture, "not-a-real-check")).toThrow('No helper called "not-a-real-check"');
  });
});

// ============================== the reposting account follows the book's product ==============================

describe("the reposting account follows the book's product", () => {
  it("a Taxi book reposts to its other expenses", () => {
    const { book, lines } = loadDiyaGlData(resolve(REPO_ROOT, "examples", "basic-taxi-driver", "taxi"));
    const offender = lines.find((l) => l.sourceJournalID === "purchases");
    offender.accountMainID = "9999";

    const preview = previewHelper({ book, lines }, "book-accounts-in-chart");
    expect(preview.changes).toHaveLength(1);
    expect(preview.changes[0].becomes).toBe(book.accounts.purchases["other-expenses"].accountMainDescription);

    const applied = applyHelper({ book, lines }, "book-accounts-in-chart");
    const fixedLine = applied.find((l) => l.entryNumber === offender.entryNumber);
    expect(fixedLine.accountMainID).toBe("other-expenses");
  });

  it("a Taxi book whose chart drops its other expenses falls to its first account", () => {
    const { book, lines } = loadDiyaGlData(resolve(REPO_ROOT, "examples", "basic-taxi-driver", "taxi"));
    const offender = lines.find((l) => l.sourceJournalID === "purchases");
    offender.accountMainID = "9999";
    delete book.accounts.purchases["other-expenses"];

    const preview = previewHelper({ book, lines }, "book-accounts-in-chart");
    expect(preview.changes[0].becomes).toBe(book.accounts.purchases["fuel"].accountMainDescription);
  });

  it("a BST book still prefers its other expenses", () => {
    const { book, lines } = loadDiyaGlData(resolve(REPO_ROOT, "examples", "precision-code-ltd", "bst"));
    const offender = lines.find((l) => l.sourceJournalID === "purchases");
    offender.accountMainID = "9999";

    const preview = previewHelper({ book, lines }, "book-accounts-in-chart");
    expect(preview.changes[0].becomes).toBe(book.accounts.purchases["other-expenses"].accountMainDescription);
  });
});

// ============================== bookChecksJson ==============================

describe("bookChecksJson", () => {
  it("is byte-stable across two calls, sorted by id, 2-space indent, newline-terminated", () => {
    const { book, lines, taxData } = baseline();
    const { results } = runBookChecks({ book, lines, taxData });

    const first = bookChecksJson(results);
    const second = bookChecksJson(clone(results));

    expect(first).toBe(second);
    expect(first.endsWith("\n")).toBe(true);
    expect(first.startsWith('[\n  {\n    "id":')).toBe(true);

    const ids = JSON.parse(first).map((r) => r.id);
    const sortedIds = [...ids].sort();
    expect(ids).toEqual(sortedIds);
  });

  it("is byte-stable whatever order the offenders behind it arrived in", () => {
    const fixtureA = baseline();
    fixtureA.lines.push(
      {
        entryNumber: "BREAK-A",
        sourceJournalID: "purchases",
        postingDate: "2026-04-15",
        accountMainID: "stock-and-materials",
        amount: 60.0,
        detailComment: "Late invoice",
      },
      {
        entryNumber: "BREAK-B",
        sourceJournalID: "purchases",
        postingDate: "2026-05-15",
        accountMainID: "stock-and-materials",
        amount: 61.0,
        detailComment: "Later invoice",
      },
    );

    const fixtureB = baseline();
    fixtureB.lines.push(
      {
        entryNumber: "BREAK-B",
        sourceJournalID: "purchases",
        postingDate: "2026-05-15",
        accountMainID: "stock-and-materials",
        amount: 61.0,
        detailComment: "Later invoice",
      },
      {
        entryNumber: "BREAK-A",
        sourceJournalID: "purchases",
        postingDate: "2026-04-15",
        accountMainID: "stock-and-materials",
        amount: 60.0,
        detailComment: "Late invoice",
      },
    );
    // Shuffle the whole array too, not just the appended lines.
    fixtureB.lines.reverse();

    const jsonA = bookChecksJson(runBookChecks(fixtureA).results);
    const jsonB = bookChecksJson(runBookChecks(fixtureB).results);

    expect(jsonA).toBe(jsonB);
  });
});

// ============================== property accounts ==============================

describe("book-vat-threshold counts property income by its VAT code", () => {
  const taxData = { vat: { registration_threshold: 90000, standard_rate: 0.2, reduced_rate: 0.05 } };
  const sale = (entryNumber, accountMainID, amount, taxCode, extra) => ({
    entryNumber,
    sourceJournalID: "sales",
    postingDate: "2025-05-05",
    accountMainID,
    amount,
    detailComment: "A customer",
    documentReference: entryNumber,
    ...(taxCode ? { taxCode } : {}),
    ...extra,
  });
  const vatCheck = (lines, vatRegistered) => {
    const book = buildNewBook({ product: "se", businessName: "Lark Lane", yearEnd: "2026-04-05", property: ["uk", "foreign"] });
    if (vatRegistered) book.entityInformation["diya-gl:vatRegistered"] = true;
    return resultFor(runBookChecks({ book, lines, taxData }).results, "book-vat-threshold");
  };
  const trade = sale("T-1", "sales-product-a", 60000, "NA");

  it("exempt rent over the threshold beside a trade under it is no reason to register", () => {
    const vat = vatCheck([trade, sale("P-1", "uk-property-total-rent", 95000, "E")]);
    expect(vat).toMatchObject({ result: "pass", actual: 60000, consequence: null });
    expect(vat.label).toBe(
      "Turnover for the year is £60,000.00, without £95,000.00 of property income that is not taxable for VAT, against a £90,000.00 VAT registration threshold.",
    );
  });

  it("the rent of a holiday let counts, and takes the trade over the threshold", () => {
    const vat = vatCheck([trade, sale("P-1", "uk-property-total-rent", 30000, "S"), sale("P-2", "uk-property-total-rent", 95000, "E")]);
    expect(vat).toMatchObject({ result: "warn", actual: 90000 });
    expect(vat.consequence).toBe(
      "Once a business's turnover passes the VAT registration threshold, it must register for VAT with HMRC within 30 days.",
    );
    expect(vatCheck([trade, sale("P-1", "uk-property-total-rent", 29999.99, "S")])).toMatchObject({ result: "pass", actual: 89999.99 });
  });

  it.each([
    ["S", 1000],
    ["R", 1000],
    ["Z", 1000],
    ["RC", 1000],
    ["E", 0],
    ["OS", 0],
    ["NA", 0],
  ])("a property sale coded %s counts £%i", (taxCode, counted) => {
    expect(vatCheck([sale("P-1", "uk-property-other-income", 1000, taxCode)]).actual).toBe(counted);
    expect(vatCheck([sale("P-1", "foreign-property-rents-and-other-receipts", 1000, taxCode)]).actual).toBe(counted);
  });

  it("a property sale with no code counts, and the warning asks for the code of an exempt rent", () => {
    const vat = vatCheck([trade, sale("P-1", "uk-property-total-rent", 50000)]);
    expect(vat).toMatchObject({ result: "warn", actual: 110000 });
    expect(vat.consequence).toContain("The turnover counts 1 property entry that states no VAT code.");
    expect(vat.consequence).toContain("an exempt rent takes the code E");
  });

  it("a trade line counts whatever its code, and an account that holds no sale never counts", () => {
    expect(vatCheck([sale("T-1", "sales-product-a", 1000, "E"), sale("T-2", "sales-product-a", 500)]).actual).toBe(1500);
    const noSales = [
      "uk-property-tax-taken-off-rent",
      "uk-property-private-use-adjustment",
      "uk-property-balancing-charge",
      "foreign-property-foreign-tax-taken-off-or-paid",
      "foreign-property-uk-tax-taken-off-rent",
    ].map((account) => sale(account, account, 1000, "S"));
    expect(vatCheck(noSales).actual).toBe(0);
  });

  it.each(["proposed", "cancelled"])("a %s property line never counts", (postingStatus) => {
    const vat = vatCheck([
      sale("P-1", "uk-property-total-rent", 1000, "S"),
      sale("P-2", "uk-property-total-rent", 400, "S", { postingStatus }),
    ]);
    expect(vat.actual).toBe(1000);
  });

  it("a registered book counts each property sale net of the VAT at its own rate", () => {
    const vat = vatCheck(
      [
        sale("T-1", "sales-product-a", 1200, "S"),
        sale("P-1", "uk-property-total-rent", 1200, "S"),
        sale("P-2", "uk-property-total-rent", 105, "R"),
        sale("P-3", "uk-property-total-rent", 70, "Z"),
        sale("P-4", "uk-property-total-rent", 900, "E", { taxRate: 0 }),
      ],
      true,
    );
    expect(vat).toMatchObject({ result: "pass", actual: 2170 });
    expect(vat.label).toContain("£2,170.00 net of VAT, without £900.00 of property income that is not taxable for VAT, against a");
  });
});

describe("book-empty-month reads the trade's lines alone", () => {
  const book = buildNewBook({ product: "se", businessName: "Lark Lane", yearEnd: "2026-04-05", property: ["uk"] });
  const line = (postingDate, accountMainID) => ({
    entryNumber: `${accountMainID}-${postingDate}`,
    sourceJournalID: "sales",
    postingDate,
    accountMainID,
    amount: 100,
    detailComment: "A customer",
    documentReference: `${accountMainID}-${postingDate}`,
  });
  const check = (lines) => resultFor(runBookChecks({ book, lines }).results, "book-empty-month");
  const trade = ["2025-09-10", "2025-10-10", "2025-11-10"].map((date) => line(date, "sales-product-a"));

  it("a rent before the trade starts opens no gap, and one in a gap closes none", () => {
    expect(check([line("2025-06-01", "uk-property-total-rent"), ...trade])).toMatchObject({ result: "pass", actual: 0 });
    expect(check([trade[0], line("2025-10-10", "uk-property-total-rent"), trade[2]])).toMatchObject({ result: "warn", actual: 1 });
    expect(check([line("2025-05-01", "uk-property-total-rent"), line("2025-12-01", "uk-property-total-rent")])).toMatchObject({
      result: "pass",
      actual: 0,
    });
  });
});

describe("a landlord's property accounts", () => {
  const TAG = "book-property-tag-on-trade-code";
  const REF = "book-property-ref-missing";
  const landlord = () => {
    const book = buildNewBook({ product: "se", businessName: "Lark Lane", yearEnd: "2026-04-05", property: ["uk", "foreign"] });
    book["diya-gl:properties"] = [{ propertyRef: "gite", name: "Le Gite", location: "foreign", countryCode: "FRA" }];
    const line = (entryNumber, sourceJournalID, accountMainID, extra) => ({
      entryNumber,
      sourceJournalID,
      postingDate: "2025-05-05",
      accountMainID,
      amount: 100,
      detailComment: "Tenant",
      documentReference: entryNumber,
      ...extra,
    });
    const lines = [
      line("P-1", "sales", "uk-property-total-rent"),
      line("P-2", "sales", "foreign-property-rents-and-other-receipts", { "diya-gl:propertyRef": "gite" }),
      line("P-3", "purchases", "foreign-property-repairs-and-maintenance", { "diya-gl:propertyRef": "gite" }),
    ];
    return { book, lines };
  };

  it("run for a book that holds property accounts, and for no other", () => {
    const { results, summary } = runBookChecks(landlord());
    expect(resultFor(results, TAG)).toMatchObject({ tier: "check", result: "pass", actual: 0 });
    expect(resultFor(results, REF)).toMatchObject({ tier: "check", result: "pass", actual: 0 });
    expect(summary.fail).toBe(0);
    const trader = runBookChecks({ book: buildNewBook({ product: "se", businessName: "Lark Lane", yearEnd: "2026-04-05" }), lines: [] });
    expect(trader.results.filter((result) => result.id.startsWith("book-property"))).toEqual([]);
  });

  it.each(["diya-gl:ukPropertyField", "diya-gl:foreignPropertyField"])("a trade account with %s fails the tag check alone", (tag) => {
    const { book, lines } = landlord();
    book.accounts.sales["sales-product-a"][tag] = "income.premiumsOfLeaseGrant";
    const { results } = runBookChecks({ book, lines });
    expect(results.filter((result) => result.result === "fail").map((result) => result.id)).toEqual([TAG]);
    expect(resultFor(results, TAG).offenders.map((offender) => offender.accountMainID)).toEqual(["sales-product-a"]);
  });

  it("a foreign entry with no property fails its check alone, and a UK entry needs none", () => {
    const { book, lines } = landlord();
    delete lines[2]["diya-gl:propertyRef"];
    const { results } = runBookChecks({ book, lines });
    expect(results.filter((result) => result.result === "fail").map((result) => result.id)).toEqual([REF]);
    expect(resultFor(results, REF).offenders.map((offender) => offender.entryNumber)).toEqual(["P-3"]);
  });
});

// ============================== one total of expenses ==============================

describe("a book that sends its self-employment expenses as one total", () => {
  const ID = "book-one-total-of-expenses";
  const LIMIT = TAX_DATA.vat.registration_threshold;
  const checked = (amount, { extraLines = [], asked = true, vatRegistered = false, taxData = TAX_DATA } = {}) => {
    const book = structuredClone(BASE_BOOK);
    book.entityInformation = { "diya-gl:vatRegistered": vatRegistered };
    if (asked) book.tax = { selfEmployment: { consolidatedExpenses: true } };
    const sale = { sourceJournalID: "sales", postingDate: "2025-05-05", accountMainID: "sales-product-a", amount };
    return resultFor(runBookChecks({ book, lines: [sale, ...extraLines], taxData }).results, ID);
  };

  it("passes under the VAT registration threshold and fails from it up", () => {
    expect(LIMIT).toBe(90000);
    expect(checked(LIMIT - 0.01)).toMatchObject({ tier: "check", result: "pass", actual: 89999.99 });
    expect(checked(LIMIT)).toMatchObject({ result: "fail", actual: 90000 });
    expect(checked(LIMIT).consequence).toContain("HMRC takes one total of expenses only under £90,000.00");
  });

  it("measures the trade's turnover: rent stays out, and so does the VAT a registered business charges", () => {
    const rent = { sourceJournalID: "sales", postingDate: "2025-05-05", accountMainID: "uk-property-total-rent", amount: 50000 };
    expect(checked(60000, { extraLines: [rent] })).toMatchObject({ result: "pass", actual: 60000 });
    expect(checked(96000, { vatRegistered: true })).toMatchObject({ result: "pass", actual: 80000 });
  });

  it("does not run for a book that does not ask, and refuses nothing for a year with no threshold", () => {
    expect(checked(200000, { asked: false })).toBeUndefined();
    expect(checked(200000, { taxData: {} })).toMatchObject({ result: "pass" });
  });
});
