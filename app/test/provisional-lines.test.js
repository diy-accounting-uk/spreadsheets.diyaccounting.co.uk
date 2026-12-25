// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// provisional-lines.test.js — the bank lines a book expects after its last
// statement: the payments its own history shows going out each month, Stripe
// and PayPal payouts at their cadence, and the VAT, PAYE and Corporation Tax
// it owes on their due days. They reach no figure; the trial balance and the
// report show their total apart, and a statement line that arrives replaces
// the provisional line it matches. Precision Code Ltd's book as it stood at
// its January 2026 statement: every bank line after 31 January 2026 left
// out. Its VAT return for the quarter to 31 December 2025 is £10,917.50,
// which the book paid on 7 February 2026.

import { describe, it, expect, beforeAll } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { migrateToV5 } from "../lib/diya-gl-v5.js";
import { validateLines } from "../lib/diya-gl-schema.js";
import { trialBalance, trialBalanceReport } from "../lib/book-queries.js";
import { calculatedResultsFor, buildFileReportDocument } from "../bin/export.js";
import { loadTaxDataForBook } from "../lib/product-workbook.js";
import { productModule } from "../lib/products.js";
import { provisionalTotal } from "../lib/posting-status.js";
import { lastStatementDay, provisionalLines } from "../lib/provisional-lines.js";
import { importStatement } from "../lib/statement-import.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const example = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd", "full"));
const migrated = migrateToV5(example.book, example.lines);
const { book } = migrated;
const ACCOUNT = "current-account";
const lines = migrated.lines.filter((line) => !(line.sourceJournalID === "bank" && String(line.postingDate) > "2026-01-31"));
const summary = (line) => [line.postingDate, line.detailComment, line.debitCreditCode, line.amount, line["diya-gl:bankCode"]];

let taxData;
let results;
beforeAll(async () => {
  taxData = await loadTaxDataForBook(book);
  results = calculatedResultsFor(book, lines, taxData);
});

describe("the day of the last statement", () => {
  it("is the latest bank line on the account, or a later statement balance or import", () => {
    expect(lastStatementDay(book, lines, ACCOUNT)).toBe("2026-01-31");
    const recorded = { ...book, "diya-gl:statementBalances": { [ACCOUNT]: [{ date: "2026-02-03", balance: 1 }] } };
    expect(lastStatementDay(recorded, lines, ACCOUNT)).toBe("2026-02-03");
    const imported = { ...book, "diya-gl:importLog": [{ bankAccountID: ACCOUNT, toDate: "2026-02-04" }] };
    expect(lastStatementDay(imported, lines, ACCOUNT)).toBe("2026-02-04");
  });
});

describe("payments that go out each month", () => {
  let made;
  beforeAll(() => {
    made = provisionalLines(book, lines, { bankAccountID: ACCOUNT });
  });

  it("are expected for the month after the last statement, on the same day, at the last amount", () => {
    expect(made).toMatchObject({ from: "2026-02-01", through: "2026-02-28" });
    expect(made.lines.filter((line) => line["diya-gl:provisional"].kind === "recurring").map(summary)).toEqual([
      ["2026-02-01", "WorkSpace Ltd", "C", 1200, "CR"],
      ["2026-02-01", "Director", "C", 1000, "DL"],
      ["2026-02-05", "Various suppliers", "C", 2500, "CR"],
      ["2026-02-28", "Payroll", "C", 5652, "W"],
      ["2026-02-28", "Smith & Co", "C", 300, "CR"],
    ]);
  });

  it("say what they were read from", () => {
    const rent = made.lines.find((line) => line.detailComment === "WorkSpace Ltd");
    expect(rent["diya-gl:provisional"].basis).toBe("WorkSpace Ltd is paid £1,200.00 on the 1st of each month: the last on 2026-01-01.");
    expect(rent["diya-gl:provisional"].fromEntries).toHaveLength(3);
    const smith = made.lines.find((line) => line.detailComment === "Smith & Co");
    expect(smith["diya-gl:provisional"].basis).toBe("Smith & Co is paid £300.00 on the last day of each month: the last on 2026-01-31.");
  });

  it("leave out money in, quarterly payments and the tax payments", () => {
    const names = made.lines.map((line) => line.detailComment);
    for (const name of ["Acme Corp", "TechStart Ltd", "Credit card payment", "Directors loan interest"]) expect(names).not.toContain(name);
    expect(made.lines.filter((line) => line.detailComment === "HMRC" && line["diya-gl:provisional"].kind === "recurring")).toEqual([]);
  });

  it("are provisional bank lines the schema accepts, numbered after the book's last entry", () => {
    expect(made.lines.map((line) => line.entryNumber)).toEqual(["TXN-0920", "TXN-0921", "TXN-0922", "TXN-0923", "TXN-0924"]);
    for (const line of made.lines) expect(line).toMatchObject({ "postingStatus": "provisional", "diya-gl:bankAccountID": ACCOUNT });
    expect(validateLines(made.bookLines, book).errors).toEqual([]);
    expect(made.bookLines).toHaveLength(lines.length + 5);
  });

  it("replace the provisional lines made before for the same account", () => {
    const again = provisionalLines(book, made.bookLines, { bankAccountID: ACCOUNT });
    expect(again.bookLines.filter((line) => line.postingStatus === "provisional")).toHaveLength(5);
    expect(again.lines.map(summary)).toEqual(made.lines.map(summary));
  });
});

describe("Stripe and PayPal payouts", () => {
  const payout = (entryNumber, postingDate, detailComment, amount) => ({
    entryNumber,
    "sourceJournalID": "bank",
    postingDate,
    "accountMainID": ACCOUNT,
    "debitCreditCode": "D",
    amount,
    "documentType": "bank-statement",
    "documentReference": entryNumber,
    detailComment,
    "taxCode": "OS",
    "taxRate": 0,
    "diya-gl:bankCode": "DR",
    "diya-gl:bankAccountID": ACCOUNT,
  });
  const withPayouts = [
    ...lines,
    payout("PO-1", "2026-01-06", "STRIPE PAYMENTS UK", 412.5),
    payout("PO-2", "2026-01-13", "STRIPE PAYMENTS UK", 388.1),
    payout("PO-3", "2026-01-20", "STRIPE PAYMENTS UK", 402),
    payout("PO-4", "2026-01-27", "STRIPE PAYMENTS UK", 397.4),
    payout("PO-5", "2025-12-15", "PAYPAL *TRANSFER", 250),
    payout("PO-6", "2026-01-15", "PAYPAL *TRANSFER", 270),
  ];

  it("are expected at the cadence of the ones before, for the average of the last four", () => {
    const { lines: made } = provisionalLines(book, withPayouts, { bankAccountID: ACCOUNT });
    expect(made.filter((line) => line["diya-gl:provisional"].kind === "payout").map(summary)).toEqual([
      ["2026-02-03", "STRIPE PAYMENTS UK", "D", 400, "DR"],
      ["2026-02-10", "STRIPE PAYMENTS UK", "D", 400, "DR"],
      ["2026-02-15", "PAYPAL *TRANSFER", "D", 260, "DR"],
      ["2026-02-17", "STRIPE PAYMENTS UK", "D", 400, "DR"],
      ["2026-02-24", "STRIPE PAYMENTS UK", "D", 400, "DR"],
    ]);
    const stripe = made.find((line) => line.detailComment === "STRIPE PAYMENTS UK");
    expect(stripe["diya-gl:provisional"]).toEqual({
      kind: "payout",
      basis: "Stripe pays out every 7 days, £400.00 on average over the last 4: the last on 2026-01-27.",
      fromEntries: ["PO-1", "PO-2", "PO-3", "PO-4"],
    });
  });
});

describe("tax payments due", () => {
  it("expect the VAT return's net VAT on its due day, and each tax month's PAYE still unpaid on the 22nd", () => {
    const made = provisionalLines(book, lines, { bankAccountID: ACCOUNT, through: "2026-03-31", taxData, results });
    const tax = made.lines.filter((line) => line["diya-gl:provisional"].kind === "tax");
    expect(tax.map(summary)).toEqual([
      ["2026-02-07", "HMRC", "C", 10917.5, "RV"],
      ["2026-03-22", "HMRC", "C", 1673.2, "RP"],
    ]);
    expect(tax[0]["diya-gl:provisional"].basis).toBe("The VAT return for the quarter to 2025-12-31 is due on 2026-02-07: £10,917.50.");
    expect(tax[1]["diya-gl:provisional"].basis).toBe("The PAYE for the tax month to 2026-03-05 is due on 2026-03-22: £1,673.20.");
  });

  it("follow the VAT stagger group the book states over the one its payments show", () => {
    const grouped = { ...book, documentInfo: { ...book.documentInfo, "diya-gl:vatStaggerGroup": 2 } };
    const made = provisionalLines(grouped, lines, { bankAccountID: ACCOUNT, through: "2026-03-31", taxData, results });
    const vat = made.lines.filter((line) => line["diya-gl:bankCode"] === "RV");
    expect(vat.map((line) => [line.postingDate, line.lineItemComment])).toEqual([["2026-03-07", "VAT for the quarter to 2026-01-31"]]);
  });

  it("expect the Corporation Tax on the day after nine months from the year end", () => {
    const made = provisionalLines(book, migrated.lines, {
      bankAccountID: ACCOUNT,
      after: "2026-12-31",
      through: "2027-01-31",
      taxData,
      results,
    });
    const ct = made.lines.filter((line) => line["diya-gl:bankCode"] === "RT");
    expect(ct.map((line) => line.postingDate)).toEqual(["2027-01-01"]);
    expect(ct[0].amount).toBeGreaterThan(0);
    expect(ct[0]["diya-gl:provisional"].basis).toBe(
      `The Corporation Tax for the year to 2026-03-31 is due on 2027-01-01: £${ct[0].amount.toLocaleString("en-GB", { minimumFractionDigits: 2 })}.`,
    );
  });

  it("are not expected without the tax data and the calculated results", () => {
    const made = provisionalLines(book, lines, { bankAccountID: ACCOUNT, through: "2026-03-31" });
    expect(made.lines.filter((line) => line["diya-gl:bankCode"] === "RV")).toEqual([]);
  });
});

describe("a sole trader's Self Assessment payments on account", () => {
  const soleTrader = loadDiyaGlData(resolve(ROOT, "examples", "brickwork-pro", "se-vat"));
  const sole = migrateToV5(soleTrader.book, soleTrader.lines);
  let soleTax;
  let soleResults;
  beforeAll(async () => {
    soleTax = await loadTaxDataForBook(sole.book);
    soleResults = calculatedResultsFor(sole.book, sole.lines, soleTax);
  });
  const expect31st = (results, through = "2027-07-31") =>
    provisionalLines(sole.book, sole.lines, {
      bankAccountID: ACCOUNT,
      after: "2026-12-31",
      through,
      taxData: soleTax,
      results,
    }).lines.filter((line) => line["diya-gl:provisional"].kind === "tax");

  it("are half of what Self Assessment collects for the book's year, on 31 January and 31 July after it ends", () => {
    const sheet = soleResults["Income Tax"];
    expect([sheet.E11, sheet.E12, sheet.E15, sheet.E18]).toEqual([1595, -300, 478.5, 1773.5]);
    const made = expect31st(soleResults);
    expect(made.map(summary)).toEqual([
      ["2027-01-31", "HMRC", "C", 886.75, "DL"],
      ["2027-07-31", "HMRC", "C", 886.75, "DL"],
    ]);
    expect(made[0].lineItemComment).toBe("Self Assessment: first payment on account for 2026-27");
    expect(made[1]["diya-gl:provisional"].basis).toMatch(/half the £1,773\.50 Self Assessment collects for 2025-26/);
    expect(expect31st(soleResults, "2027-02-28")).toHaveLength(1);
  });

  it("are not made when the year's bill is under £1,000, or more than 80% of its tax was deducted at source", () => {
    const withSheet = (cells) => ({ ...soleResults, "Income Tax": { ...soleResults["Income Tax"], ...cells } });
    expect(expect31st(withSheet({ E18: 999.99 }))).toEqual([]);
    expect(expect31st(withSheet({ E18: 1000 }))).toHaveLength(2);
    expect(expect31st(withSheet({ E12: -4000.01, E18: 1000 }))).toEqual([]);
    expect(expect31st(withSheet({ E12: -4000, E18: 1000 }))).toHaveLength(2);
  });

  it("are not made for a company", () => {
    expect(lines.filter((line) => line["diya-gl:bankCode"] === "DL" && line.postingStatus === "provisional")).toEqual([]);
    const made = provisionalLines(book, lines, { bankAccountID: ACCOUNT, through: "2027-07-31", taxData, results });
    expect(made.lines.filter((line) => /Self Assessment/.test(line.lineItemComment ?? ""))).toEqual([]);
  });
});

describe("the figures", () => {
  let bookLines;
  beforeAll(() => {
    bookLines = provisionalLines(book, lines, { bankAccountID: ACCOUNT }).bookLines;
  });

  it("leave provisional lines out and show their total apart", () => {
    expect(provisionalTotal(lines)).toBeNull();
    expect(provisionalTotal(bookLines)).toEqual({
      count: 5,
      moneyIn: 0,
      moneyOut: 10652,
      net: -10652,
      entryNumbers: ["TXN-0920", "TXN-0921", "TXN-0922", "TXN-0923", "TXN-0924"],
      byBankAccount: [{ bankAccountID: ACCOUNT, count: 5, moneyIn: 0, moneyOut: 10652, net: -10652 }],
    });
  });

  it("give the trial balance the same accounts, with the provisional total beside them", () => {
    const without = trialBalance(book, lines);
    const withProvisional = trialBalance(book, bookLines);
    expect(withProvisional.accounts).toEqual(without.accounts);
    expect(without.provisional).toBeUndefined();
    expect(withProvisional.provisional).toMatchObject({ count: 5, net: -10652 });
    expect(withProvisional.apart.filter((one) => one.reason.startsWith("A provisional line"))).toHaveLength(5);
    expect(trialBalanceReport(book, bookLines, taxData).provisional).toMatchObject({ count: 5 });
    expect(trialBalance(book, bookLines, { to: "2026-02-04" }).provisional).toMatchObject({ count: 2, net: -2200 });
  });

  it("give the report the same values, with the provisional total beside them", () => {
    const report = (onLines) => buildFileReportDocument(book, onLines, "ltd", productModule("ltd"));
    const without = report(lines);
    const withProvisional = report(bookLines);
    expect(withProvisional.values).toEqual(without.values);
    expect(without.provisional).toBeUndefined();
    expect(withProvisional.provisional).toMatchObject({ count: 5, moneyOut: 10652 });
  });
});

describe("a statement that arrives", () => {
  const FEBRUARY = [
    "Date,Description,Amount,Balance",
    "01/02/2026,WorkSpace Ltd,-1200.00,8800.00",
    "05/02/2026,Various suppliers,-2900.00,5900.00",
    "09/02/2026,HMRC VAT,-10917.50,-5017.50",
  ].join("\n");
  let bookLines;
  let result;
  beforeAll(() => {
    bookLines = provisionalLines(book, lines, { bankAccountID: ACCOUNT, through: "2026-02-28", taxData, results }).bookLines;
    result = importStatement(book, bookLines, { text: FEBRUARY }, { bankAccountID: ACCOUNT, dateOrder: "dmy", openingBalance: 10000 });
  });

  it("replaces the provisional line each of its lines matches, by amount or by name, within a week", () => {
    expect(result.accepted).toBe(true);
    expect(result.replacedProvisional.map(({ row, entryNumber }) => [row, entryNumber])).toEqual([
      [0, "TXN-0920"],
      [1, "TXN-0922"],
      [2, "TXN-0925"],
    ]);
    expect(result.replacedProvisional[1].reason).toBe(
      "The provisional TXN-0922 expected Various suppliers on 2026-02-05; the statement line names them on 2026-02-05.",
    );
    expect(result.replacedProvisional[2].reason).toBe(
      "The provisional TXN-0925 expected £10,917.50 out on 2026-02-07; the statement line is £10,917.50 out on 2026-02-09.",
    );
  });

  it("does not count a provisional line as a line the book already holds", () => {
    expect(result.overlap.alreadyInBook).toEqual([]);
  });

  it("keeps the provisional line's entry number and analysis on the statement line that replaces it", () => {
    const vat = result.bookLines.find((line) => line.entryNumber === "TXN-0925");
    expect(vat).toMatchObject({ "postingStatus": "proposed", "postingDate": "2026-02-09", "amount": 10917.5, "diya-gl:bankCode": "RV" });
    expect(vat["diya-gl:provisional"]).toBeUndefined();
    expect(result.bookLines.filter((line) => line.postingStatus === "provisional").map((line) => line.entryNumber)).toEqual([
      "TXN-0921",
      "TXN-0923",
      "TXN-0924",
    ]);
    expect(result.bookLines).toHaveLength(bookLines.length);
    expect(validateLines(result.bookLines, book).errors).toEqual([]);
  });
});
