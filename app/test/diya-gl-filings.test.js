// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-filings.test.js — the filings register and the lock a filing puts
// on its lines: recordFiling writes a filing that validates and round trips;
// every edit refuses a locked line or a line added in a locked period and
// names the filing; a locked line is corrected by a reversal dated in an
// open period; and the two warnings that read the filed VAT returns each
// flip on the one input they read.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData, parseDiyaGlData, diyaGlToScenario, extractTaxDataFromBook } from "../lib/diya-gl-loader.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { canonicalBookToml, canonicalLinesJsonl } from "../lib/diya-gl-canonical.js";
import { validateBook } from "../lib/diya-gl-schema.js";
import { runBookChecks } from "../lib/book-checks.js";
import { vatReturnFromResults } from "../lib/derivations/vat-return.js";
import {
  recordFiling,
  lockingFiling,
  firstOpenDayFor,
  filingsOf,
  filingHistoryOf,
  describeFiling,
  accountsFilingFigures,
} from "../lib/diya-gl-filings.js";
import { accountsFacts } from "../lib/accounts-facts.js";
import {
  addBankLine,
  addSaleLine,
  changeLineAmount,
  changeLineDetail,
  changeLinePostingDate,
  removeLine,
  reverseEntry,
} from "../lib/diya-gl-edits.js";
import { changePayrollLine } from "../lib/diya-gl-edits-ltd.js";
import * as engine from "../lib/diya-gl-engine.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const QUARTERS = [
  ["2025-04-01", "2025-06-30"],
  ["2025-07-01", "2025-09-30"],
  ["2025-10-01", "2025-12-31"],
];
const FILING_WARNINGS = ["book-vat-filed-return-changed", "book-vat-control-differs-from-filed"];

function calculated(book, lines) {
  const taxData = extractTaxDataFromBook(book, "ltd");
  return { taxData, results: calculateFromDiyaGl(book, lines, "ltd", taxData, diyaGlToScenario(book, lines, "ltd")) };
}

// BrickWork Pro's VAT book with the returns for the first `count` quarters
// recorded as filed, each with the boxes the book derives for it.
function filedBook(count) {
  const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "brickwork-pro", "ltd-vat"));
  const { taxData, results } = calculated(book, lines);
  let filed = book;
  for (const [periodStart, periodEnd] of QUARTERS.slice(0, count)) {
    const { boxes } = vatReturnFromResults(book, lines, taxData, results, { periodEnd });
    filed = recordFiling(filed, lines, {
      kind: "vat",
      periodStart,
      periodEnd,
      filedDate: "2026-02-01",
      reference: `FB-${periodEnd}`,
      figures: boxes,
    });
  }
  return { book: filed, lines };
}

function warnings(book, lines) {
  const { taxData, results } = calculated(book, lines);
  return runBookChecks({ book, lines, taxData, results }).results.filter((result) => FILING_WARNINGS.includes(result.id));
}

const warning = (book, lines) => Object.fromEntries(warnings(book, lines).map((result) => [result.id, result.result]));

const firstSale = (lines, from, to) =>
  lines.find((line) => line.sourceJournalID === "sales" && line.postingDate >= from && line.postingDate <= to);

describe("recordFiling", () => {
  it("adds a filing that validates and survives the canonical write and read", () => {
    const { book, lines } = filedBook(1);
    expect(validateBook(book).valid).toBe(true);
    const reread = parseDiyaGlData(canonicalBookToml(book), canonicalLinesJsonl(lines)).book;
    expect(filingsOf(reread)).toEqual(filingsOf(book));
    expect(filingsOf(reread)[0]).toMatchObject({
      kind: "vat",
      periodStart: "2025-04-01",
      periodEnd: "2025-06-30",
      reference: "FB-2025-06-30",
    });
  });

  it("refuses a filing whose period overlaps one of its kind, a VAT filing without the nine boxes, and a filing dated before its period ends", () => {
    const { book, lines } = filedBook(1);
    const base = { kind: "vat", periodStart: "2025-06-01", periodEnd: "2025-08-31", filedDate: "2025-10-01" };
    expect(() => recordFiling(book, lines, base)).toThrow(/overlaps the VAT return for 2025-04-01 to 2025-06-30 filed 2026-02-01/);
    expect(() => recordFiling(book, lines, { ...base, periodStart: "2025-07-01", figures: { box1: 1 } })).toThrow(/box1 to box9/);
    expect(() => recordFiling(book, lines, { ...base, periodStart: "2025-07-01", filedDate: "2025-08-01" })).toThrow(
      /before its period ends/,
    );
    expect(recordFiling(book, lines, { ...base, kind: "accounts" })["diya-gl:filings"]).toHaveLength(2);
  });

  it("is an engine export", () => {
    expect(engine.recordFiling).toBe(recordFiling);
  });
});

describe("the lock a filing puts on its lines", () => {
  const { book, lines } = filedBook(1);
  const locked = firstSale(lines, "2025-04-01", "2025-06-30");
  const open = firstSale(lines, "2025-07-01", "2025-09-30");

  it("covers the sales and purchases a filed VAT return reads, and no line outside its period", () => {
    expect(lockingFiling(book, locked)).toMatchObject({ kind: "vat", periodEnd: "2025-06-30" });
    expect(lockingFiling(book, open)).toBeUndefined();
    const bankInPeriod = lines.find(
      (line) => line.sourceJournalID === "bank" && line.postingDate <= "2025-06-30" && line.postingDate >= "2025-04-01",
    );
    expect(lockingFiling(book, bankInPeriod)).toBeUndefined();
    expect(firstOpenDayFor(book, locked)).toBe("2025-07-01");
  });

  it("refuses each edit of a locked line, naming the filing and the day a reversal can be dated", () => {
    const named =
      /refuses TXN-\d+: it is locked by the VAT return for 2025-04-01 to 2025-06-30 filed 2026-02-01, reference FB-2025-06-30; reverse it with reverseEntry dated 2025-07-01 or later/;
    const entryNumber = locked.entryNumber;
    expect(() => changeLineAmount(book, lines, { entryNumber, newAmount: 1 })).toThrow(named);
    expect(() => removeLine(book, lines, { entryNumber, reason: "Entered in error" })).toThrow(named);
    expect(() => changeLineDetail(book, lines, { entryNumber, detailComment: "Someone else" })).toThrow(named);
    expect(() => changeLinePostingDate(book, lines, { entryNumber, newPostingDate: "2025-08-01" })).toThrow(named);
    try {
      changeLineAmount(book, lines, { entryNumber, newAmount: 1 });
    } catch (error) {
      expect(error).toMatchObject({ name: "LockedPeriodError", entryNumber, openDay: "2025-07-01" });
    }
  });

  it("refuses a line added in, or moved into, a locked period, and takes one in an open period", () => {
    const sale = { ...open, entryNumber: "NEW-0001", postingDate: "2025-05-15" };
    expect(() => addSaleLine(book, lines, { line: sale })).toThrow(
      /addSaleLine refuses NEW-0001: 2025-05-15 is in a period locked by the VAT return/,
    );
    expect(() => changeLinePostingDate(book, lines, { entryNumber: open.entryNumber, newPostingDate: "2025-06-15" })).toThrow(
      /changeLinePostingDate refuses .*2025-06-15 is in a period locked/,
    );
    expect(addSaleLine(book, lines, { line: { ...sale, postingDate: "2025-07-15" } })).toHaveLength(lines.length + 1);
    expect(changeLineAmount(book, lines, { entryNumber: open.entryNumber, newAmount: 1 })).toHaveLength(lines.length);
  });

  it("corrects a locked line by a reversal dated in the open period, which leaves the filed return as it was", () => {
    expect(() => reverseEntry(book, lines, { entryNumber: locked.entryNumber, reason: "Wrong customer" })).toThrow(
      /reverseEntry refuses .*period locked/,
    );
    const reversed = reverseEntry(book, lines, { entryNumber: locked.entryNumber, reason: "Wrong customer", postingDate: "2025-07-01" });
    const mirror = reversed.find((line) => line["diya-gl:reversesEntry"] === locked.entryNumber);
    expect(mirror).toMatchObject({ postingDate: "2025-07-01", documentType: "credit-note", amount: locked.amount });
    expect(warning(book, reversed)).toEqual({ "book-vat-filed-return-changed": "pass", "book-vat-control-differs-from-filed": "pass" });
  });

  it("locks every line of an accounts filing's period, payroll included", () => {
    const accounts = recordFiling(book, lines, {
      kind: "accounts",
      periodStart: "2025-04-01",
      periodEnd: "2026-03-31",
      filedDate: "2026-09-01",
    });
    const payslip = lines.find((line) => line.sourceJournalID === "payroll");
    expect(() => changePayrollLine(accounts, lines, { entryNumber: payslip.entryNumber, grossPay: 1 })).toThrow(
      /changePayrollLine refuses .*locked by the accounts for 2025-04-01 to 2026-03-31 filed 2026-09-01; the book's whole period is filed/,
    );
    expect(firstOpenDayFor(accounts, payslip)).toBeNull();
  });

  it("locks nothing in a book with no filings", () => {
    const { book: plain, lines: plainLines } = loadDiyaGlData(resolve(ROOT, "examples", "brickwork-pro", "ltd-vat"));
    expect(changeLineAmount(plain, plainLines, { entryNumber: locked.entryNumber, newAmount: 1 })).toHaveLength(plainLines.length);
  });
});

// Revised accounts and an amended Company Tax Return: a second filing for the
// same period that names, in revises, the filing it revises.
describe("a filing that revises an earlier one", () => {
  const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "brickwork-pro", "ltd-vat"));
  const year = { periodStart: "2025-04-01", periodEnd: "2026-03-31" };
  const original = recordFiling(book, lines, { kind: "accounts", ...year, filedDate: "2026-09-01", reference: "CH-0001" });
  const revised = recordFiling(original, lines, {
    kind: "accounts",
    ...year,
    filedDate: "2026-11-15",
    reference: "CH-0002",
    revises: { filedDate: "2026-09-01", reference: "CH-0001" },
  });

  it("records revised accounts against the original, keeping both in the register", () => {
    expect(filingHistoryOf(revised).map((filing) => filing.reference)).toEqual(["CH-0001", "CH-0002"]);
    expect(filingsOf(revised)).toHaveLength(1);
    expect(filingsOf(revised)[0]).toMatchObject({ reference: "CH-0002", revises: { filedDate: "2026-09-01", reference: "CH-0001" } });
    expect(validateBook(revised).errors).toEqual([]);
    const reread = parseDiyaGlData(canonicalBookToml(revised), canonicalLinesJsonl(lines, revised)).book;
    expect(filingHistoryOf(reread)).toEqual(filingHistoryOf(revised));
  });

  it("names the revision in its description", () => {
    expect(describeFiling(filingsOf(revised)[0])).toBe(
      "the revised accounts for 2025-04-01 to 2026-03-31 filed 2026-11-15, reference CH-0002, revising the one filed 2026-09-01, reference CH-0001",
    );
  });

  it("moves the lock to the revision", () => {
    const sale = firstSale(lines, "2025-04-01", "2026-03-31");
    expect(lockingFiling(original, sale)).toMatchObject({ reference: "CH-0001" });
    expect(lockingFiling(revised, sale)).toMatchObject({ reference: "CH-0002" });
    expect(() => changeLineAmount(revised, lines, { entryNumber: sale.entryNumber, newAmount: 1 })).toThrow(
      /locked by the revised accounts .* reference CH-0002/,
    );
  });

  it("revises a revision, so the latest filing is the current one", () => {
    const again = recordFiling(revised, lines, {
      kind: "accounts",
      ...year,
      filedDate: "2026-12-01",
      revises: { filedDate: "2026-11-15" },
    });
    expect(filingsOf(again).map((filing) => filing.filedDate)).toEqual(["2026-12-01"]);
    expect(filingHistoryOf(again)).toHaveLength(3);
  });

  it("records an amended Company Tax Return the same way", () => {
    const returned = recordFiling(book, lines, { kind: "ct600", ...year, filedDate: "2026-12-20" });
    const amended = recordFiling(returned, lines, {
      kind: "ct600",
      ...year,
      filedDate: "2027-01-10",
      revises: { filedDate: "2026-12-20" },
    });
    expect(filingsOf(amended)).toEqual([expect.objectContaining({ kind: "ct600", filedDate: "2027-01-10" })]);
  });

  it("refuses a revision that names no earlier filing, and a second filing that names none", () => {
    expect(() =>
      recordFiling(original, lines, { kind: "accounts", ...year, filedDate: "2026-11-15", revises: { filedDate: "2026-09-02" } }),
    ).toThrow(/refuses a revision of the accounts for 2025-04-01 to 2026-03-31 filed 2026-09-02: the book holds no such current filing/);
    expect(() =>
      recordFiling(original, lines, {
        kind: "accounts",
        ...year,
        filedDate: "2026-11-15",
        revises: { filedDate: "2026-09-01", reference: "CH-9" },
      }),
    ).toThrow(/no such current filing/);
    expect(() =>
      recordFiling(revised, lines, { kind: "accounts", ...year, filedDate: "2026-12-01", revises: { filedDate: "2026-09-01" } }),
    ).toThrow(/no such current filing/);
    expect(() => recordFiling(original, lines, { kind: "accounts", ...year, filedDate: "2026-11-15" })).toThrow(
      /overlaps the accounts .* filed 2026-09-01, reference CH-0001; a revision names the filing it revises in revises/,
    );
  });

  it("refuses a revision of a VAT return, one for another period, and one dated before the filing it revises", () => {
    const { book: vat } = filedBook(1);
    expect(() =>
      recordFiling(vat, lines, {
        kind: "vat",
        periodStart: "2025-04-01",
        periodEnd: "2025-06-30",
        filedDate: "2026-03-01",
        revises: { filedDate: "2026-02-01" },
      }),
    ).toThrow(/revision of accounts or Company Tax Return only, not of a VAT return/);
    expect(() =>
      recordFiling(original, lines, {
        kind: "accounts",
        periodStart: "2025-04-01",
        periodEnd: "2026-03-30",
        filedDate: "2026-11-15",
        revises: { filedDate: "2026-09-01" },
      }),
    ).toThrow(/no such current filing/);
    expect(() =>
      recordFiling(original, lines, { kind: "accounts", ...year, filedDate: "2026-08-31", revises: { filedDate: "2026-09-01" } }),
    ).toThrow(/refuses a revision dated 2026-08-31, before the accounts/);
  });
});

// An accounts filing keeps what was filed: one regime's lines of
// accountsFacts, by line name, as a VAT filing keeps its boxes.
describe("the filed figures of an accounts filing", () => {
  const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "brickwork-pro", "ltd-vat"));
  const { results } = calculated(book, lines);
  const facts = accountsFacts(results);

  it.each(["frs105", "frs102"])("keeps the %s lines as the filing's figures and reads them back", (regime) => {
    const figures = accountsFilingFigures(facts, regime);
    expect(Object.keys(figures)).toEqual(Object.keys(facts[regime]));
    expect(figures.turnover).toBe(facts[regime].turnover.value);
    const filed = recordFiling(book, lines, {
      kind: "accounts",
      periodStart: "2025-04-01",
      periodEnd: "2026-03-31",
      filedDate: "2026-09-01",
      figures,
    });
    const reread = parseDiyaGlData(canonicalBookToml(filed), canonicalLinesJsonl(lines, filed)).book;
    for (const [line, value] of Object.entries(figures)) expect(filingsOf(reread)[0].figures[line]).toBeCloseTo(value, 2);
  });

  it("refuses a regime accountsFacts does not give", () => {
    expect(() => accountsFilingFigures(facts, "ifrs")).toThrow(/expects regime frs105 or frs102, got "ifrs"/);
  });
});

describe("the warnings that read the filed VAT returns", () => {
  it("pass on a book whose filed returns are the boxes it derives", () => {
    const { book, lines } = filedBook(3);
    expect(warning(book, lines)).toEqual({ "book-vat-filed-return-changed": "pass", "book-vat-control-differs-from-filed": "pass" });
  });

  it("pass with nothing to read on a book with no filings", () => {
    const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "brickwork-pro", "ltd-vat"));
    expect(warnings(book, lines).map((result) => [result.id, result.result, result.actual])).toEqual([
      ["book-vat-filed-return-changed", "pass", 0],
      ["book-vat-control-differs-from-filed", "pass", 0],
    ]);
  });

  // A locked line's amount changed in a copy, past the edits: the return
  // re-derives differently, and the VAT it adds to the control account is
  // not in the box 5 filed.
  it("flip together when one locked line's amount is corrupted", () => {
    const { book, lines } = filedBook(3);
    const sale = firstSale(lines, "2025-04-01", "2025-06-30");
    const corrupted = lines.map((line) => (line.entryNumber === sale.entryNumber ? { ...line, amount: line.amount + 120 } : line));
    const results = warnings(book, corrupted);
    expect(Object.fromEntries(results.map((result) => [result.id, result.result]))).toEqual({
      "book-vat-filed-return-changed": "warn",
      "book-vat-control-differs-from-filed": "warn",
    });
    const changed = results.find((result) => result.id === "book-vat-filed-return-changed");
    expect(changed.actual).toBe(1);
    expect(changed.consequence).toMatch(/the VAT return for 2025-04-01 to 2025-06-30 .*box1 filed £[\d,.]+, now £[\d,.]+/);
    expect(results.find((result) => result.id === "book-vat-control-differs-from-filed").actual).toBe(20);
  });

  it("flip together when one filed box 5 is changed by £1, the control account by exactly £1", () => {
    const { book, lines } = filedBook(3);
    const filings = book["diya-gl:filings"].map((filing, index) =>
      index === 1 ? { ...filing, figures: { ...filing.figures, box5: filing.figures.box5 + 1 } } : filing,
    );
    const results = warnings({ ...book, "diya-gl:filings": filings }, lines);
    expect(Object.fromEntries(results.map((result) => [result.id, result.result]))).toEqual({
      "book-vat-filed-return-changed": "warn",
      "book-vat-control-differs-from-filed": "warn",
    });
    expect(results.find((result) => result.id === "book-vat-control-differs-from-filed").actual).toBe(-1);
  });

  // A payment to HMRC debits the control account and counts among the
  // payments, so the tie holds whatever is paid.
  it("hold the control when a payment to HMRC is added, the payment moving both sides", () => {
    const { book, lines } = filedBook(3);
    const paid = addBankLine(book, lines, {
      line: {
        "entryNumber": "NEW-RV",
        "sourceJournalID": "bank",
        "postingDate": "2025-11-07",
        "accountMainID": "current-account",
        "debitCreditCode": "C",
        "amount": 50,
        "documentType": "bank-statement",
        "detailComment": "HMRC",
        "diya-gl:bankCode": "RV",
        "diya-gl:bankAccountID": "current-account",
      },
    });
    expect(warning(book, paid)).toEqual({ "book-vat-filed-return-changed": "pass", "book-vat-control-differs-from-filed": "pass" });
  });

  it("leave the control untied while the filed returns do not reach back to the book's first day", () => {
    const { book, lines } = filedBook(3);
    const later = {
      ...book,
      "diya-gl:filings": book["diya-gl:filings"].slice(1).map((filing) => ({ ...filing, figures: { ...filing.figures, box5: 0 } })),
    };
    const control = warnings(later, lines).find((result) => result.id === "book-vat-control-differs-from-filed");
    expect([control.result, control.actual]).toEqual(["pass", 0]);
  });
});
