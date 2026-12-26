// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// book-checks-warnings.test.js -- the nine report-only warnings on a Company
// book: each passes on a clean example, warns on a corrupted copy with
// exactly the offending lines, and changes no other check and no figure.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData, diyaGlToScenario, extractTaxDataFromBook } from "../lib/diya-gl-loader.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { runBookChecks } from "../lib/book-checks.js";
import { longTermDebtorsClosing } from "../lib/diya-gl-roll-forward.js";
import { trialBalance } from "../lib/book-queries.js";
import { setStatementBalance } from "../lib/diya-gl-edits-ltd.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, "..", "..");

const WARNING_IDS = [
  "book-journal-balances",
  "book-journal-has-reason",
  "book-journal-account-takes-journals",
  "book-journal-reverse-date",
  "book-journal-reversal-written",
  "book-posting-status-counted",
  "book-currency-not-gbp",
  "book-original-amount-translates",
  "book-exchange-rate-has-source",
  "book-paye-paid-as-due",
  "book-revision-left-open",
  "book-employee-identity-for-rti",
  "book-payroll-line-balances",
  "book-payroll-statutory-within-gross",
  "book-payroll-tax-period",
  "book-payroll-year-to-date-agrees",
  "book-payroll-register-complete",
  "book-payroll-eps-matches",
  "book-stock-selling-price-without-count",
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
  "book-ltd-loan-interest-in-administrative-expenses",
  "book-bank-statement-differs",
  "book-control-accounts-at-zero",
];

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function resultFor(results, id) {
  return results.find((r) => r.id === id);
}

function loadClean() {
  const { book, lines } = loadDiyaGlData(resolve(REPO_ROOT, "examples", "brickwork-pro", "ltd-vat"));
  return { book, lines, taxData: extractTaxDataFromBook(book, "ltd") };
}

function run(fixture) {
  const scenario = diyaGlToScenario(fixture.book, fixture.lines, "ltd");
  const results = calculateFromDiyaGl(fixture.book, fixture.lines, "ltd", fixture.taxData, scenario);
  return { ...runBookChecks({ ...fixture, results }), figures: results };
}

function offendersOf(run, id) {
  return resultFor(run.results, id)
    .offenders.map((o) => o.entryNumber)
    .sort();
}

const CLEAN = loadClean();

function fresh() {
  return clone(CLEAN);
}

function aSalesLine(fixture) {
  return fixture.lines.find((l) => l.sourceJournalID === "sales");
}

// Asserts that only the named warning changed result against the clean
// book, apart from the companions the same corruption trips by its own
// nature, and that no other check or warning moved.
function assertOnlyThisWarningWarns(fixture, id, companions = []) {
  const before = run(fresh());
  const after = run(fixture);
  expect(resultFor(after.results, id).result).toBe("warn");
  for (const result of before.results) {
    if (result.id === id) continue;
    const expected = companions.includes(result.id) ? "warn" : result.result;
    expect(resultFor(after.results, result.id).result, result.id).toBe(expected);
  }
  return after;
}

describe("the clean Company example", () => {
  it("passes all nine warnings", () => {
    const { results } = run(fresh());
    for (const id of WARNING_IDS) expect(resultFor(results, id).result, id).toBe("pass");
  });
});

describe("book-journal-balances", () => {
  it("warns on the lines of a journal entry whose debits differ from its credits", () => {
    const fixture = fresh();
    fixture.lines.push(
      {
        entryNumber: "TXN-9001",
        sourceJournalID: "journal",
        postingDate: "2025-06-30",
        accountMainID: "stock-and-materials",
        debitCreditCode: "D",
        amount: 100,
        documentReference: "JNL-900",
        detailComment: "Adjustment",
      },
      {
        entryNumber: "TXN-9002",
        sourceJournalID: "journal",
        postingDate: "2025-06-30",
        accountMainID: "stock",
        debitCreditCode: "C",
        amount: 90,
        documentReference: "JNL-900",
        detailComment: "Adjustment",
      },
    );
    const after = assertOnlyThisWarningWarns(fixture, "book-journal-balances", ["book-journal-account-takes-journals"]);
    expect(offendersOf(after, "book-journal-balances")).toEqual(["TXN-9001", "TXN-9002"]);
  });
});

describe("book-journal-has-reason", () => {
  it("warns on a journal line with no detail and no line comment", () => {
    const fixture = fresh();
    const opening = fixture.lines.find((l) => l.sourceJournalID === "journal");
    delete opening.detailComment;
    delete opening.lineItemComment;
    const after = assertOnlyThisWarningWarns(fixture, "book-journal-has-reason", ["book-empty-detail"]);
    expect(offendersOf(after, "book-journal-has-reason")).toEqual([opening.entryNumber]);
  });
});

function journalEntry(reference, postingDate, legs) {
  return legs.map(([entryNumber, accountMainID, debitCreditCode, extra], index) => ({
    entryNumber,
    lineNumber: index + 1,
    sourceJournalID: "journal",
    postingDate,
    accountMainID,
    debitCreditCode,
    amount: 120,
    documentType: "journal",
    documentReference: reference,
    detailComment: "Year-end adjustment",
    ...extra,
  }));
}

// Asserts that, against the base book, only the named warning moves: it
// warns on the corrupted book and passes on the base, and every other check
// and warning keeps its result.
function assertOnlyThisWarningMoves(base, corrupted, id) {
  const before = run(base);
  const after = run(corrupted);
  expect(resultFor(before.results, id).result).toBe("pass");
  expect(resultFor(after.results, id).result).toBe("warn");
  for (const result of before.results) {
    if (result.id === id) continue;
    expect(resultFor(after.results, result.id).result, result.id).toBe(result.result);
  }
  return after;
}

describe("book-journal-account-takes-journals", () => {
  it("warns on a journal line on stock, which the stock count owns, and leaves the whole entry out of the figures", () => {
    const base = fresh();
    base.lines.push(
      ...journalEntry("JNL-901", "2025-06-30", [
        ["TXN-9003", "stock-and-materials", "D"],
        ["TXN-9004", "trade-creditors", "C"],
      ]),
    );
    const corrupted = fresh();
    corrupted.lines.push(
      ...journalEntry("JNL-901", "2025-06-30", [
        ["TXN-9003", "stock-and-materials", "D"],
        ["TXN-9004", "stock", "C"],
      ]),
    );
    const after = assertOnlyThisWarningMoves(base, corrupted, "book-journal-account-takes-journals");
    expect(offendersOf(after, "book-journal-account-takes-journals")).toEqual(["TXN-9003", "TXN-9004"]);
    const consequence = resultFor(after.results, "book-journal-account-takes-journals").consequence;
    expect(consequence).toContain("account Stock (the stock count)");
    expect(consequence).toContain("Under JNL-901 (TXN-9004 on account Stock), the line TXN-9003 is left out with it.");
    expect(after.figures).toEqual(run(fresh()).figures);
    expect(run(base).figures.TrialBalance.EJ28).toBeCloseTo(run(fresh()).figures.TrialBalance.EJ28 - 120, 6);
  });
});

const reversalLegs = [
  ["TXN-9005-R1", "legal-and-professional", "C", { "diya-gl:reversesEntry": "TXN-9005" }],
  ["TXN-9006-R1", "trade-creditors", "D", { "diya-gl:reversesEntry": "TXN-9006" }],
];

describe("book-journal-reverse-date", () => {
  const legs = (first, second) => [
    ["TXN-9005", "legal-and-professional", "D", { "diya-gl:reverseOn": first }],
    ["TXN-9006", "trade-creditors", "C", { "diya-gl:reverseOn": second }],
  ];
  const withEntry = (first, second) => {
    const fixture = fresh();
    fixture.lines.push(...journalEntry("JNL-902", "2025-06-30", legs(first, second)));
    fixture.lines.push(...journalEntry("JNL-902", "2025-07-01", reversalLegs));
    return fixture;
  };

  it("warns on an entry whose lines name different reversal dates", () => {
    const after = assertOnlyThisWarningMoves(
      withEntry("2025-07-01", "2025-07-01"),
      withEntry("2025-07-01", "2025-07-02"),
      "book-journal-reverse-date",
    );
    expect(offendersOf(after, "book-journal-reverse-date")).toEqual(["TXN-9005", "TXN-9006"]);
  });

  it("warns on an entry whose reversal date is not after its own date", () => {
    const after = assertOnlyThisWarningMoves(
      withEntry("2025-07-01", "2025-07-01"),
      withEntry("2025-06-30", "2025-06-30"),
      "book-journal-reverse-date",
    );
    expect(offendersOf(after, "book-journal-reverse-date")).toEqual(["TXN-9005", "TXN-9006"]);
  });

  it("warns on an entry where one line carries the date and the other does not", () => {
    const corrupted = withEntry("2025-07-01", "2025-07-01");
    delete corrupted.lines.find((line) => line.entryNumber === "TXN-9006")["diya-gl:reverseOn"];
    const after = assertOnlyThisWarningMoves(withEntry("2025-07-01", "2025-07-01"), corrupted, "book-journal-reverse-date");
    expect(offendersOf(after, "book-journal-reverse-date")).toEqual(["TXN-9005", "TXN-9006"]);
  });
});

describe("book-ltd-holiday-accrual-reverses", () => {
  const withAccrual = (reverseOn) => {
    const fixture = fresh();
    const extra = reverseOn === undefined ? {} : { "diya-gl:reverseOn": reverseOn };
    fixture.lines.push(
      ...journalEntry("JNL-904", "2026-03-31", [
        ["TXN-9007", "casual-wages", "D", extra],
        ["TXN-9008", "accruals-and-deferred-income", "C", extra],
      ]),
    );
    return fixture;
  };

  it("warns on a holiday pay accrual that names no reversal day", () => {
    const after = assertOnlyThisWarningMoves(withAccrual("2026-04-01"), withAccrual(undefined), "book-ltd-holiday-accrual-reverses");
    expect(offendersOf(after, "book-ltd-holiday-accrual-reverses")).toEqual(["TXN-9007", "TXN-9008"]);
  });
});

describe("book-journal-reversal-written", () => {
  const legs = (reverseOn) => [
    ["TXN-9005", "legal-and-professional", "D", { "diya-gl:reverseOn": reverseOn }],
    ["TXN-9006", "trade-creditors", "C", { "diya-gl:reverseOn": reverseOn }],
  ];
  const withEntry = (reverseOn, reversals) => {
    const fixture = fresh();
    fixture.lines.push(...journalEntry("JNL-903", "2025-06-30", legs(reverseOn)));
    fixture.lines.push(...journalEntry("JNL-903", reverseOn, reversals));
    return fixture;
  };

  it("warns on the legs of an entry marked to reverse inside the year that no line reverses", () => {
    const after = assertOnlyThisWarningMoves(
      withEntry("2025-07-01", reversalLegs),
      withEntry("2025-07-01", []),
      "book-journal-reversal-written",
    );
    expect(offendersOf(after, "book-journal-reversal-written")).toEqual(["TXN-9005", "TXN-9006"]);
  });

  it("passes an entry marked to reverse after the year end, which the roll forward reverses", () => {
    const fixture = withEntry("2026-04-01", []);
    expect(resultFor(run(fixture).results, "book-journal-reversal-written").result).toBe("pass");
  });
});

describe("book-posting-status-counted", () => {
  it.each(["cancelled", "proposed"])("names a %s line, and the figures are those of the book without it", (status) => {
    const fixture = fresh();
    const sale = aSalesLine(fixture);
    sale.postingStatus = status;
    const without = fresh();
    without.lines = without.lines.filter((line) => line.entryNumber !== sale.entryNumber);
    const after = run(fixture);
    expect(resultFor(after.results, "book-posting-status-counted").result).toBe("warn");
    expect(offendersOf(after, "book-posting-status-counted")).toEqual([sale.entryNumber]);
    expect(after.figures).toEqual(run(without).figures);
    expect(after.figures).not.toEqual(run(fresh()).figures);
  });

  it("passes a line marked posted", () => {
    const fixture = fresh();
    aSalesLine(fixture).postingStatus = "posted";
    expect(resultFor(run(fixture).results, "book-posting-status-counted").result).toBe("pass");
  });
});

describe("book-currency-not-gbp", () => {
  it("warns on a line in another currency and passes one in GBP", () => {
    const fixture = fresh();
    const sale = aSalesLine(fixture);
    sale.amountCurrency = "EUR";
    const after = assertOnlyThisWarningWarns(fixture, "book-currency-not-gbp");
    expect(offendersOf(after, "book-currency-not-gbp")).toEqual([sale.entryNumber]);

    sale.amountCurrency = "GBP";
    expect(resultFor(run(fixture).results, "book-currency-not-gbp").result).toBe("pass");
  });
});

describe("book-ltd-vat-code-not-applied", () => {
  it("warns on a purchase coded outside the scope, and passes a sale carrying another rate", () => {
    const fixture = fresh();
    const purchase = fixture.lines.find((l) => l.sourceJournalID === "purchases");
    const sale = aSalesLine(fixture);
    purchase.taxCode = "OS";
    purchase.taxRate = 0;
    sale.taxRate = 0.05;
    const after = assertOnlyThisWarningWarns(fixture, "book-ltd-vat-code-not-applied");
    expect(offendersOf(after, "book-ltd-vat-code-not-applied")).toEqual([purchase.entryNumber]);
  });

  it("passes a sale coded zero rated and a purchase coded exempt, which the package takes at nil VAT", () => {
    const fixture = fresh();
    const purchase = fixture.lines.find((l) => l.sourceJournalID === "purchases");
    const sale = aSalesLine(fixture);
    purchase.taxCode = "E";
    purchase.taxRate = 0;
    sale.taxCode = "Z";
    sale.taxRate = 0;
    expect(resultFor(run(fixture).results, "book-ltd-vat-code-not-applied").result).toBe("pass");
  });

  it("passes the same lines on a book that is not VAT registered", () => {
    const fixture = fresh();
    aSalesLine(fixture).taxCode = "Z";
    fixture.book.entityInformation["diya-gl:vatRegistered"] = false;
    expect(resultFor(run(fixture).results, "book-ltd-vat-code-not-applied").result).toBe("pass");
  });
});

describe("book-ltd-long-term-debtor-credit", () => {
  const ldr = (entryNumber, debitCreditCode, amount) => ({
    entryNumber,
    "sourceJournalID": "bank",
    "postingDate": "2025-06-30",
    "accountMainID": "current-account",
    debitCreditCode,
    amount,
    "documentReference": `BNK-${entryNumber}`,
    "detailComment": "Loan to a connected company",
    "diya-gl:bankCode": "LDR",
    "diya-gl:bankAccountID": "current-account",
  });

  it("passes a loan made under LDR, which the published balance sheet carries on its debtors after one year line", () => {
    const fixture = fresh();
    fixture.lines.push(ldr("TXN-9004", "C", 500));
    const { results, figures } = run(fixture);
    expect(resultFor(results, "book-ltd-long-term-debtor-credit").result).toBe("pass");
    expect(figures.PubBalSht.F24).toBe(500);
    // The loan moves 500 from cash at bank into long-term debtors, so the total keeps its figure.
    expect(figures.PubBalSht.F26).toBeCloseTo(run(fresh()).figures.PubBalSht.F26, 6);
    expect(figures.PubBalSht.F33).toBeCloseTo(figures.PubBalSht.F39, 6);
    expect(longTermDebtorsClosing(fixture.lines, "2025-04-01", {})).toBe(500);
  });

  it("warns with the closing figure when more comes back under LDR than was lent", () => {
    const fixture = fresh();
    fixture.lines.push(ldr("TXN-9004", "C", 500), ldr("TXN-9005", "D", 800));
    const after = assertOnlyThisWarningWarns(fixture, "book-ltd-long-term-debtor-credit");
    const result = resultFor(after.results, "book-ltd-long-term-debtor-credit");
    expect(result.actual).toBe(-300);
    expect(result.consequence).toContain("close at -£300.00, a credit");
    expect(offendersOf(after, "book-ltd-long-term-debtor-credit")).toEqual(["TXN-9004", "TXN-9005"]);
  });
});

describe("book-ltd-directors-loan-always-long-term", () => {
  const withDirectorsLoanLine = (debitCreditCode) => {
    const fixture = fresh();
    fixture.lines.push({
      "entryNumber": "TXN-9005",
      "sourceJournalID": "bank",
      "postingDate": "2025-06-30",
      "accountMainID": "current-account",
      debitCreditCode,
      "amount": 2000,
      "documentReference": "BNK-DL-900",
      "detailComment": "Director",
      "diya-gl:bankCode": "DL",
      "diya-gl:bankAccountID": "current-account",
    });
    return fixture;
  };

  it("warns with the closing balance when a director lends to the company, and says where the workbook and the filed accounts have it", () => {
    const after = assertOnlyThisWarningWarns(withDirectorsLoanLine("D"), "book-ltd-directors-loan-always-long-term");
    const result = resultFor(after.results, "book-ltd-directors-loan-always-long-term");
    expect(result.actual).toBe(2000);
    expect(result.consequence).toBe(
      "The workbook's balance sheet shows the £2,000.00 in creditors due after more than one year. The accounts to file show it in creditors due within one year, because your records give the loan no repayment date, so it is repayable on demand.",
    );
    expect(offendersOf(after, "book-ltd-directors-loan-always-long-term")).toEqual(["TXN-9005"]);
  });

  it("says the filed accounts show an overdrawn account as owed by the directors", () => {
    const { results } = run(withDirectorsLoanLine("C"));
    const result = resultFor(results, "book-ltd-directors-loan-always-long-term");
    expect(result.actual).toBe(-2000);
    expect(result.consequence).toBe(
      "The workbook's balance sheet takes the £2,000.00 off creditors due after more than one year. The accounts to file show it as owed by the directors, in current assets or debtors.",
    );
  });
});

describe("book-ltd-loan-interest-in-administrative-expenses", () => {
  it("warns with the total of the lines coded interest-payable", () => {
    const fixture = fresh();
    const purchase = fixture.lines.find((l) => l.sourceJournalID === "purchases");
    purchase.accountMainID = "interest-payable";
    const after = run(fixture);
    const result = resultFor(after.results, "book-ltd-loan-interest-in-administrative-expenses");
    expect(result.result).toBe("warn");
    expect(result.actual).toBe(purchase.amount);
    expect(offendersOf(after, "book-ltd-loan-interest-in-administrative-expenses")).toEqual([purchase.entryNumber]);
  });
});

describe("book-bank-statement-differs", () => {
  // The current account's balance at the end of 30 September, from the lines.
  function booksBalance(fixture, date) {
    const row = trialBalance(fixture.book, fixture.lines, { to: date }).accounts.find((entry) => entry.account === "current-account");
    return Math.round((row.debit - row.credit) * 100) / 100;
  }

  it("passes a statement balance that agrees with the books", () => {
    const fixture = fresh();
    fixture.book = setStatementBalance(fixture.book, fixture.lines, {
      account: "current-account",
      date: "2025-09-30",
      balance: booksBalance(fixture, "2025-09-30"),
    });
    expect(resultFor(run(fixture).results, "book-bank-statement-differs").result).toBe("pass");
  });

  it("passes a statement balance whose day the book holds as a TOML date", () => {
    const fixture = fresh();
    fixture.book = {
      ...fixture.book,
      "diya-gl:statementBalances": {
        "current-account": [{ date: new Date("2025-09-30T00:00:00Z"), balance: booksBalance(fixture, "2025-09-30") }],
      },
    };
    expect(resultFor(run(fixture).results, "book-bank-statement-differs").result).toBe("pass");
  });

  it("warns, alone, when the statement differs from the books by a penny, naming the account, day and both balances", () => {
    const fixture = fresh();
    const books = booksBalance(fixture, "2025-09-30");
    fixture.book = setStatementBalance(fixture.book, fixture.lines, {
      account: "current-account",
      date: "2025-09-30",
      balance: books + 0.01,
    });
    const after = assertOnlyThisWarningWarns(fixture, "book-bank-statement-differs");
    const result = resultFor(after.results, "book-bank-statement-differs");
    expect(result.offenders).toEqual([
      { account: "current-account", date: "2025-09-30", statement: books + 0.01, books, difference: 0.01 },
    ]);
    expect(result.consequence).toMatch(/On 2025-09-30 the statement of [^.]+ shows/);
  });
});

describe("book-control-accounts-at-zero", () => {
  it("passes when the clearing accounts and suspense stand at zero", () => {
    expect(resultFor(run(fresh()).results, "book-control-accounts-at-zero").result).toBe("pass");
  });

  it("warns on net wages left owing at the year end, naming the account and its balance", () => {
    const fixture = fresh();
    const leg = {
      sourceJournalID: "journal",
      postingDate: "2026-03-31",
      amount: 250,
      documentReference: "JNL-950",
      detailComment: "March wages",
    };
    fixture.lines.push(
      { ...leg, entryNumber: "TXN-9501", accountMainID: "casual-wages", debitCreditCode: "D" },
      { ...leg, entryNumber: "TXN-9502", accountMainID: "net-wages-due", debitCreditCode: "C" },
    );
    const after = run(fixture);
    const result = resultFor(after.results, "book-control-accounts-at-zero");
    expect(result.result).toBe("warn");
    expect(result.offenders).toEqual([{ account: "net-wages-due", role: "net wages", balance: -250 }]);
    expect(result.consequence).toMatch(/^Net wages due \(net wages\) holds /);
  });
});
