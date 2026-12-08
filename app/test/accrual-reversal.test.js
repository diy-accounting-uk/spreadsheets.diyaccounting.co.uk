// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// accrual-reversal.test.js — an accrual or prepayment marked with
// diya-gl:reverseOn reverses on that day with no second entry by hand. A day
// inside the year writes the reversal with the entry; the first day of the
// next year is written by the roll forward, which also carries the two
// accounts' balances in the opening journal. The example book's year-end
// accrual (1,500.00 on 5800 to 2350), holiday pay accrual (600.00 on 5101 to
// 2350) and prepayment (900.00 on 1350 from
// 5700) reverse on 2026-04-01, so the next year's accountancy invoice nets
// to the fee less what the year before accrued.

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";
import { createMethods } from "../lib/mcp/server.js";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { rollForward, rollForwardChecks } from "../lib/diya-gl-roll-forward.js";
import { trialBalance } from "../lib/book-queries.js";
import { addJournalEntry, addPurchaseLine } from "../lib/diya-gl-edits.js";
import { runBookChecks } from "../lib/book-checks.js";
import { validateBook, validateLines } from "../lib/diya-gl-schema.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "brickwork-pro-accruals", "ltd"));
const rateData = parseTOML(readFileSync(resolve(ROOT, "app", "data", "ltd-2027.toml"), "utf8"));

async function report(someBook, someLines) {
  const response = await createMethods()["tools/call"]({ name: "report", arguments: { book: someBook, lines: someLines } });
  return response.structuredContent.report;
}

const balanceOf = (someBook, someLines, account) => {
  const row = trialBalance(someBook, someLines).accounts.find((entry) => entry.account === account);
  return row ? Math.round((row.debit - row.credit) * 100) / 100 : 0;
};
const legsOf = (someLines, reference) => someLines.filter((line) => line.documentReference === reference);
const checkOf = (someBook, someLines, id) => runBookChecks({ book: someBook, lines: someLines }).results.find((result) => result.id === id);

describe("an accrual marked to reverse inside the year", () => {
  const entry = {
    documentReference: "JNL-ACC-JUN",
    reason: "June's electricity, billed in July",
    entryType: "adjusting",
    reverseOn: "2025-07-01",
    lines: [
      { entryNumber: "TXN-8001", postingDate: "2025-06-30", accountMainID: "5200", debitCreditCode: "D", amount: 240 },
      { entryNumber: "TXN-8002", postingDate: "2025-06-30", accountMainID: "2350", debitCreditCode: "C", amount: 240 },
    ],
  };
  const withEntry = addJournalEntry(book, lines, entry);
  const added = withEntry.slice(lines.length);

  it("writes its reversal with it, dated the reversal day, each mirror naming its leg and carrying no date of its own", () => {
    expect(added.map((line) => [line.entryNumber, line.postingDate, line.accountMainID, line.debitCreditCode, line.amount])).toEqual([
      ["TXN-8001", "2025-06-30", "5200", "D", 240],
      ["TXN-8002", "2025-06-30", "2350", "C", 240],
      ["TXN-8001-R1", "2025-07-01", "5200", "C", 240],
      ["TXN-8002-R1", "2025-07-01", "2350", "D", 240],
    ]);
    expect(added.slice(2).map((line) => line["diya-gl:reversesEntry"])).toEqual(["TXN-8001", "TXN-8002"]);
    expect(added.slice(2).every((line) => line["diya-gl:reverseOn"] === undefined)).toBe(true);
    expect(validateLines(added, book)).toEqual({ valid: true, errors: [] });
  });

  it("leaves 2350 where it stood, and the reversal checks pass", () => {
    expect(balanceOf(book, withEntry, "2350")).toBe(balanceOf(book, lines, "2350"));
    expect(checkOf(book, withEntry, "book-journal-reversal-written").result).toBe("pass");
    expect(checkOf(book, withEntry, "book-journal-reverse-date").result).toBe("pass");
  });

  it("warns when the reversal is taken out", () => {
    const withoutReversal = withEntry.filter((line) => line["diya-gl:reversesEntry"] === undefined);
    const check = checkOf(book, withoutReversal, "book-journal-reversal-written");
    expect(check.result).toBe("warn");
    expect(check.offenders.map((offender) => offender.entryNumber)).toEqual(["TXN-8001", "TXN-8002"]);
  });

  it("writes nothing more for a day after the year end", () => {
    const later = addJournalEntry(book, lines, { ...entry, reverseOn: "2026-04-01" });
    expect(later).toHaveLength(lines.length + 2);
  });
});

describe("the roll forward of a year-end accrual and prepayment", async () => {
  const rolled = rollForward(book, lines, rateData);
  const accrual = legsOf(lines, "JNL-ACC-001");
  const prepayment = legsOf(lines, "JNL-PRE-001");
  const holiday = legsOf(lines, "JNL-HOL-001");
  const accrued = accrual.find((line) => line.accountMainID === "2350").amount;
  const accruedInAll = accrued + holiday.find((line) => line.accountMainID === "2350").amount;
  const prepaid = prepayment.find((line) => line.accountMainID === "1350").amount;
  const reversals = rolled.lines.filter((line) => line["diya-gl:reversesEntry"] !== undefined);

  it("opens the next year with both balances, in the opening journal and the opening balances", () => {
    expect(rolled.book.documentInfo.periodCoveredStart).toBe("2026-04-01");
    expect(balanceOf(book, lines, "2350")).toBe(-accruedInAll);
    expect(balanceOf(book, lines, "1350")).toBe(prepaid);
    const opening = rolled.lines.filter((line) => String(line.documentReference).startsWith("OB-"));
    expect(opening.find((line) => line.accountMainID === "2350")).toMatchObject({ debitCreditCode: "C", amount: accruedInAll });
    expect(opening.find((line) => line.accountMainID === "1350")).toMatchObject({ debitCreditCode: "D", amount: prepaid });
    expect(rolled.book.openingBalances).toMatchObject({ accrualsDeferredIncome: accruedInAll, prepaymentsAccruedIncome: prepaid });
    expect(validateBook(rolled.book).errors).toEqual([]);
    expect(validateLines(rolled.lines, rolled.book).errors).toEqual([]);
  });

  it("writes each reversal on the next year's first day, naming the prior year's entry", () => {
    expect(reversals.map((line) => [line["diya-gl:reversesEntry"], line.postingDate, line.debitCreditCode]).sort()).toEqual(
      [...accrual, ...holiday, ...prepayment]
        .map((line) => [line.entryNumber, "2026-04-01", line.debitCreditCode === "D" ? "C" : "D"])
        .sort(),
    );
  });

  it("nets both accounts to nil on the first day, and the next year's invoice to the fee less the accrual", () => {
    expect(balanceOf(rolled.book, rolled.lines, "2350")).toBe(0);
    expect(balanceOf(rolled.book, rolled.lines, "1350")).toBe(0);
    const invoice = {
      entryNumber: "TXN-NY-0001",
      sourceJournalID: "purchases",
      postingDate: "2026-05-15",
      accountMainID: "5800",
      amount: 1920,
      documentType: "invoice",
      documentReference: "PUR-ACC-2026",
      detailComment: "Accountant",
      taxCode: "S",
      taxRate: 0.2,
    };
    const withInvoice = addPurchaseLine(rolled.book, rolled.lines, { line: invoice });
    // 1,920.00 gross is 1,600.00 net of VAT at the book's 20%.
    expect(balanceOf(rolled.book, withInvoice, "5800")).toBe(1600 - accrued);
  });

  it("ties the opening balances of 1350 and 2350 to the year's closing ones in the roll forward's own check", async () => {
    const checks = rollForwardChecks({
      priorBook: book,
      priorLines: lines,
      priorReport: await report(book, lines),
      rolledBook: rolled.book,
      rolledReport: await report(rolled.book, rolled.lines),
      rolledLines: rolled.lines,
    });
    expect(checks.filter((check) => check.key === "openingJournal.1350" || check.key === "openingJournal.2350")).toEqual([
      { key: "openingJournal.1350", expected: prepaid, actual: prepaid, result: "pass" },
      { key: "openingJournal.2350", expected: -accruedInAll, actual: -accruedInAll, result: "pass" },
    ]);
    const moved = rolled.lines.map((line) =>
      String(line.documentReference).startsWith("OB-") && line.accountMainID === "2350" ? { ...line, amount: line.amount + 10 } : line,
    );
    const broken = rollForwardChecks({
      priorBook: book,
      priorLines: lines,
      priorReport: await report(book, lines),
      rolledBook: rolled.book,
      rolledReport: await report(rolled.book, rolled.lines),
      rolledLines: moved,
    });
    expect(broken.find((check) => check.key === "openingJournal.2350").result).toBe("fail");
  });

  it("opens on a balanced opening balance sheet, with the prepayment and the accruals on their own rows and the reversals in the year", async () => {
    const accuracyCheck = async (someLines) =>
      Number(
        (await report(rolled.book, someLines)).values.find((entry) => entry.key === "section/opening-balance-sheet/accuracy-check").value,
      );
    const opening = (await report(rolled.book, rolled.lines)).values;
    expect(await accuracyCheck(rolled.lines)).toBe(0);
    expect(Number(opening.find((entry) => entry.key === "cell/Financialaccounts.xlsx!TrialBalance!EJ91").value)).toBe(0);
    // The reversals' profit and loss legs (5101 C600, 5700 D900, 5800
    // C1,500) stay in the new year's trading: a 1,200.00 credit, the
    // accruals less the prepayment.
    const legs = reversals.filter((line) => ["5101", "5700", "5800"].includes(line.accountMainID));
    expect(legs.reduce((total, line) => total + (line.debitCreditCode === "C" ? line.amount : -line.amount), 0)).toBe(
      accruedInAll - prepaid,
    );

    const checks = rollForwardChecks({
      priorBook: book,
      priorLines: lines,
      priorReport: await report(book, lines),
      rolledBook: rolled.book,
      rolledReport: await report(rolled.book, rolled.lines),
      rolledLines: rolled.lines,
    });
    expect(checks.filter((check) => check.result === "fail")).toEqual([]);

    // Without the accruals' opening line the sheet is out by exactly them.
    const withoutAccruals = rolled.lines.filter(
      (line) => !(String(line.documentReference).startsWith("OB-") && line.accountMainID === "2350"),
    );
    expect(await accuracyCheck(withoutAccruals)).toBe(accruedInAll);
  });
});
