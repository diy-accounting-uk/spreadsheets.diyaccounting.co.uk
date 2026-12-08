// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// journal-shared-reference.test.js — a journal entry that shares its document
// reference with an entry on an account a register owns. The engine takes the
// journal lines sharing a reference as one entry, so the register's line pulls
// the other entry apart. The book check names every line left out that way,
// addJournalEntry refuses a reference a journal line already carries, and the
// package reader gives the year's stock movement a reference no Journals sheet
// row uses.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData, diyaGlToScenario, extractTaxDataFromBook } from "../lib/diya-gl-loader.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { trialBalance } from "../lib/book-queries.js";
import { runBookChecks } from "../lib/book-checks.js";
import { addJournalEntry } from "../lib/diya-gl-edits.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const EXAMPLE_DIR = resolve(ROOT, "examples", "brickwork-pro-accruals", "ltd");
const SHARED = "JNL-001";

const { book, lines } = loadDiyaGlData(EXAMPLE_DIR);
const accrual = lines.filter((line) => line.documentReference === "JNL-ACC-001");
const stockMovement = [
  { entryNumber: "TXN-9201", accountMainID: "1100", debitCreditCode: "C" },
  { entryNumber: "TXN-9202", accountMainID: "5000", debitCreditCode: "D" },
].map((line, index) => ({
  ...line,
  lineNumber: index + 1,
  sourceJournalID: "journal",
  postingDate: "2026-03-31",
  amount: 400,
  documentType: "journal",
  documentReference: SHARED,
  detailComment: "Stock adjustment",
}));
const sharing = [
  ...lines.map((line) => (line.documentReference === "JNL-ACC-001" ? { ...line, documentReference: SHARED } : line)),
  ...stockMovement,
];

function takesJournalsCheck(checkedLines) {
  const taxData = extractTaxDataFromBook(book, "ltd");
  const scenario = diyaGlToScenario(book, checkedLines, "ltd");
  const results = calculateFromDiyaGl(book, checkedLines, "ltd", taxData, scenario);
  return runBookChecks({ book, lines: checkedLines, taxData, results }).results.find(
    (result) => result.id === "book-journal-account-takes-journals",
  );
}

describe("an accrual journal under the stock movement's reference", () => {
  it("is the two-line accrual the example book posts", () => {
    expect(accrual.map((line) => line.accountMainID).sort()).toEqual(["2350", "5800"]);
  });

  it("is left out of the trial balance with the reason naming the stock count", () => {
    const { apart } = trialBalance(book, sharing);
    const accrualNumbers = accrual.map((line) => line.entryNumber);
    const listed = apart.filter((entry) => accrualNumbers.includes(entry.entryNumber));
    expect(listed.map((entry) => entry.entryNumber).sort()).toEqual([...accrualNumbers].sort());
    for (const entry of listed) expect(entry.reason).toContain("the stock count");
  });

  it("is named by the journal check, line by line, with the register line that pulls it apart", () => {
    const check = takesJournalsCheck(sharing);
    expect(check.result).toBe("warn");
    const named = check.offenders.map((offender) => offender.entryNumber).sort();
    expect(named).toEqual([...accrual.map((line) => line.entryNumber), "TXN-9201", "TXN-9202"].sort());
    for (const line of accrual) expect(check.consequence).toContain(line.entryNumber);
    expect(check.consequence).toContain(`${SHARED} (TXN-9201 on account 1100)`);
  });

  it("is named by nothing once the accrual has its own reference", () => {
    const check = takesJournalsCheck([...lines, ...stockMovement]);
    expect(check.offenders.map((offender) => offender.entryNumber).sort()).toEqual(["TXN-9201", "TXN-9202"]);
    expect(check.consequence).not.toContain("JNL-ACC-001");
  });
});

describe("addJournalEntry and a reference already in the book", () => {
  const entry = accrual.map(({ entryNumber, postingDate, accountMainID, debitCreditCode, amount }) => ({
    entryNumber: `${entryNumber}-NEW`,
    postingDate,
    accountMainID,
    debitCreditCode,
    amount,
  }));
  const params = { reason: "Accountancy fee", entryType: "adjusting", lines: entry };

  it("refuses the reference, naming the journal line that carries it", () => {
    const withStock = [...lines, ...stockMovement];
    expect(() => addJournalEntry(book, withStock, { ...params, documentReference: SHARED })).toThrow(
      `addJournalEntry refuses ${SHARED}: journal line TXN-9201 already carries it`,
    );
  });

  it("writes the entry under a reference no journal line carries", () => {
    expect(addJournalEntry(book, lines, { ...params, documentReference: "JNL-ACC-002" })).toHaveLength(lines.length + 2);
  });
});
