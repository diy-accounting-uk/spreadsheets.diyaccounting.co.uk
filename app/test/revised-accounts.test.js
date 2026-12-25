// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// revised-accounts.test.js — the two ways a Company book corrects accounts
// already filed. Revised accounts: a correcting journal line dated in the
// filed period names that filing in diya-gl:revisesFiling, the filing does
// not lock it, its figure reaches the accounts the revision files, and
// recording the revision locks the period again. A prior period adjustment:
// a journal dated the book's first day restates the opening balances, which
// are the comparatives (FRS 102 10.21, FRS 105 8.16), with no movement in
// the year, and the earlier period's filing keeps its lock.

import { journalCodeColumns } from "../products/ltd/journal-columns.js";
import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData, diyaGlToScenario, extractTaxDataFromBook } from "../lib/diya-gl-loader.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { calculateLtdTrialBalance } from "../lib/calculators/ltd.js";
import { accountsFacts } from "../lib/accounts-facts.js";
import { trialBalance } from "../lib/book-queries.js";
import { runBookChecks } from "../lib/book-checks.js";
import { addJournalEntry, changeLineAmount } from "../lib/diya-gl-edits.js";
import { recordFiling, accountsFilingFigures, openRevisionsOf, LockedPeriodError } from "../lib/diya-gl-filings.js";
import { validateLines } from "../lib/diya-gl-schema.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const { book: example, lines } = loadDiyaGlData(resolve(ROOT, "examples", "brickwork-pro-accruals", "ltd"));

const chartEntry = (accountMainDescription) => ({ accountMainDescription });
const book = {
  ...example,
  accounts: {
    ...example.accounts,
    capital: { ...example.accounts.capital, "retained-earnings": chartEntry("Profit and loss reserve") },
    liabilities: {
      "trade-creditors": chartEntry("Trade creditors"),
      "accruals-and-deferred-income": chartEntry("Accruals and deferred income"),
    },
  },
};

const ORIGINAL = { filedDate: "2026-06-30", reference: "CH-0001" };
const filed = recordFiling(book, lines, { kind: "accounts", periodStart: "2025-04-01", periodEnd: "2026-03-31", ...ORIGINAL });

function figures(someBook, someLines) {
  const taxData = extractTaxDataFromBook(someBook, "ltd");
  const scenario = diyaGlToScenario(someBook, someLines, "ltd");
  const results = calculateFromDiyaGl(someBook, someLines, "ltd", taxData, scenario);
  const { trialBalance: tb } = calculateLtdTrialBalance(someBook, someLines, taxData, scenario);
  return { tb, results, filed: accountsFilingFigures(accountsFacts(results), "frs105") };
}
const warningOf = (someBook, someLines, id) =>
  runBookChecks({ book: someBook, lines: someLines }).results.find((result) => result.id === id);

// The accountancy fee for the year, found short by 300.00 after filing.
const correction = (entryNumber) => ({
  documentReference: "JNL-REV-001",
  reason: "Accountancy fee for the year, accrued short",
  entryType: "adjusting",
  lines: [
    {
      entryNumber: `${entryNumber}-1`,
      postingDate: "2026-03-31",
      accountMainID: "legal-and-professional",
      debitCreditCode: "D",
      amount: 300,
    },
    {
      entryNumber: `${entryNumber}-2`,
      postingDate: "2026-03-31",
      accountMainID: "accruals-and-deferred-income",
      debitCreditCode: "C",
      amount: 300,
    },
  ],
});

describe("revised accounts", () => {
  const corrected = addJournalEntry(filed, lines, { ...correction("TXN-REV-1"), revisesFiling: ORIGINAL });
  const added = corrected.slice(lines.length);

  it("refuse a correction dated in the filed period that names no filing", () => {
    expect(() => addJournalEntry(filed, lines, correction("TXN-REV-1"))).toThrow(LockedPeriodError);
  });

  it("take a correction that names the filing, each line carrying it", () => {
    expect(added.map((line) => line["diya-gl:revisesFiling"])).toEqual([ORIGINAL, ORIGINAL]);
    expect(validateLines(added, filed)).toEqual({ valid: true, errors: [] });
  });

  it("carry the correction into the figures the revised accounts file", () => {
    const before = figures(filed, lines);
    const after = figures(filed, corrected);
    expect(Math.round((after.tb.EJ27 - before.tb.EJ27) * 100) / 100).toBe(-300);
    expect(Math.round((after.filed.accrualsDeferredIncome - before.filed.accrualsDeferredIncome) * 100) / 100).toBe(300);
    const revised = recordFiling(filed, corrected, {
      kind: "accounts",
      periodStart: "2025-04-01",
      periodEnd: "2026-03-31",
      filedDate: "2026-09-30",
      reference: "CH-0002",
      figures: after.filed,
      revises: ORIGINAL,
    });
    expect(revised["diya-gl:filings"].at(-1).figures.accrualsDeferredIncome).toBe(after.filed.accrualsDeferredIncome);
  });

  it("warn while the period is open for revision, and pass once the revision is recorded", () => {
    expect(openRevisionsOf(filed, corrected).map((open) => open.entryNumbers)).toEqual([["TXN-REV-1-1", "TXN-REV-1-2"]]);
    const open = warningOf(filed, corrected, "book-revision-left-open");
    expect(open.result).toBe("warn");
    expect(open.consequence).toBe(
      "2 correcting lines revise the accounts for 2025-04-01 to 2026-03-31 filed 2026-06-30, reference CH-0001, and no revised accounts are recorded. The book's figures for the period no longer match what was filed until the revised accounts are filed and recorded.",
    );
    expect(warningOf(filed, lines, "book-revision-left-open").result).toBe("pass");
    const revised = recordFiling(filed, corrected, {
      kind: "accounts",
      periodStart: "2025-04-01",
      periodEnd: "2026-03-31",
      filedDate: "2026-09-30",
      revises: ORIGINAL,
    });
    expect(warningOf(revised, corrected, "book-revision-left-open").result).toBe("pass");
  });

  it("lock the period again once the revision is recorded, the corrections with it", () => {
    const revised = recordFiling(filed, corrected, {
      kind: "accounts",
      periodStart: "2025-04-01",
      periodEnd: "2026-03-31",
      filedDate: "2026-09-30",
      revises: ORIGINAL,
    });
    expect(() => changeLineAmount(revised, corrected, { entryNumber: "TXN-REV-1-1", newAmount: 250 })).toThrow(LockedPeriodError);
    expect(() =>
      addJournalEntry(revised, corrected, { ...correction("TXN-REV-2"), documentReference: "JNL-REV-003", revisesFiling: ORIGINAL }),
    ).toThrow("the accounts filed 2026-06-30, reference CH-0001 have been revised since; a further correction names the current filing");
    const further = addJournalEntry(revised, corrected, {
      ...correction("TXN-REV-2"),
      documentReference: "JNL-REV-002",
      revisesFiling: { filedDate: "2026-09-30" },
    });
    expect(further).toHaveLength(corrected.length + 2);
  });

  it("let a correcting line change while the period is open", () => {
    const changed = changeLineAmount(filed, corrected, { entryNumber: "TXN-REV-1-1", newAmount: 250 });
    expect(changed.find((line) => line.entryNumber === "TXN-REV-1-1").amount).toBe(250);
  });

  it("refuse a correction naming a filing the book does not hold, or dated outside the filing's period", () => {
    expect(() => addJournalEntry(filed, lines, { ...correction("TXN-REV-3"), revisesFiling: { filedDate: "2026-07-01" } })).toThrow(
      "the book holds no record of the accounts filed 2026-07-01",
    );
    const halfYear = recordFiling(book, lines, { kind: "accounts", periodStart: "2025-04-01", periodEnd: "2025-09-30", ...ORIGINAL });
    expect(() => addJournalEntry(halfYear, lines, { ...correction("TXN-REV-4"), revisesFiling: ORIGINAL })).toThrow(
      "2026-03-31 is outside the period of the accounts for 2025-04-01 to 2025-09-30 filed 2026-06-30, reference CH-0001",
    );
  });
});

describe("a prior period adjustment", () => {
  // The earlier year's accounts, filed, left out a supplier's invoice of 400.00.
  const PRIOR = { kind: "accounts", periodStart: "2024-04-01", periodEnd: "2025-03-31", filedDate: "2025-12-01" };
  const priorFiled = recordFiling(book, lines, PRIOR);
  const adjustment = {
    documentReference: "JNL-PPA-001",
    reason: "Supplier invoice of the earlier year, left out of its filed accounts",
    entryType: "adjusting",
    priorPeriodAdjustment: true,
    lines: [
      { entryNumber: "TXN-PPA-1", postingDate: "2025-04-01", accountMainID: "retained-earnings", debitCreditCode: "D", amount: 400 },
      { entryNumber: "TXN-PPA-2", postingDate: "2025-04-01", accountMainID: "trade-creditors", debitCreditCode: "C", amount: 400 },
    ],
  };
  const adjusted = addJournalEntry(priorFiled, lines, adjustment);
  const before = figures(priorFiled, lines);
  const after = figures(priorFiled, adjusted);

  it("marks every line and validates", () => {
    const added = adjusted.slice(lines.length);
    expect(added.map((line) => line["diya-gl:priorPeriodAdjustment"])).toEqual([true, true]);
    expect(validateLines(added, priorFiled)).toEqual({ valid: true, errors: [] });
  });

  it("restates the opening balances, the comparatives, and the closing balances they carry to", () => {
    expect(Math.round((after.tb.D28 - before.tb.D28) * 100) / 100).toBe(-400);
    expect(Math.round((after.tb.D43 - before.tb.D43) * 100) / 100).toBe(400);
    expect(Math.abs(after.tb.D91)).toBeLessThan(0.005);
    expect(Math.round((after.tb.EJ28 - before.tb.EJ28) * 100) / 100).toBe(-400);
    expect(Math.round((after.tb.EJ43 - before.tb.EJ43) * 100) / 100).toBe(400);
    expect(Math.abs(after.tb.EJ91)).toBeLessThan(0.005);
  });

  it("shows in the Journals sheet's year total, which agrees with the restated opening balance", () => {
    const { column } = journalCodeColumns().find((entry) => entry.account === "trade-creditors");
    expect(after.results.Journals[`${column}15`] - before.results.Journals[`${column}15`]).toBeCloseTo(-400, 6);
    expect(after.results.Journals[`${column}16`]).toBe(0);
  });

  it("leaves the year's profit as it was", () => {
    expect(after.results["MnthP&L"].B43).toBe(before.results["MnthP&L"].B43);
    expect(after.results["PubP&L"].F54).toBe(before.results["PubP&L"].F54);
    const { totals } = trialBalance(priorFiled, adjusted);
    expect(Math.abs(totals.debit - totals.credit)).toBeLessThan(0.005);
  });

  it("leaves the earlier period's filing locked", () => {
    const intoFiledYear = { ...adjustment, priorPeriodAdjustment: undefined, documentReference: "JNL-PPA-002" };
    intoFiledYear.lines = adjustment.lines.map((line) => ({ ...line, entryNumber: `${line.entryNumber}-B`, postingDate: "2025-03-31" }));
    expect(() => addJournalEntry(priorFiled, lines, intoFiledYear)).toThrow(LockedPeriodError);
  });

  it("is refused on any day but the book's first, on a profit and loss account, and outside a Company book", () => {
    const later = { ...adjustment, lines: adjustment.lines.map((line) => ({ ...line, postingDate: "2025-04-02" })) };
    expect(() => addJournalEntry(priorFiled, lines, later)).toThrow("on the book's first day, 2025-04-01");
    const onExpense = { ...adjustment, lines: [{ ...adjustment.lines[0], accountMainID: "legal-and-professional" }, adjustment.lines[1]] };
    expect(() => addJournalEntry(priorFiled, lines, onExpense)).toThrow(
      "refuses a prior period adjustment on account Legal and professional fees",
    );
    const soleTrader = { ...priorFiled, entityInformation: { ...priorFiled.entityInformation, "diya-gl:product": "SelfEmployed" } };
    expect(() => addJournalEntry(soleTrader, lines, adjustment)).toThrow("in a Company book only");
    expect(() => addJournalEntry(priorFiled, lines, { ...adjustment, revisesFiling: PRIOR })).toThrow("both revises a filing");
  });
});
