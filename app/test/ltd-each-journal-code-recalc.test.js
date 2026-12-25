// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// ltd-each-journal-code-recalc.test.js — one journal on each journal code,
// each the only journal of its month, and one on loans due within one year
// beside a loan in the register. The accounts workbook, recalculated by
// LibreOffice, and the calculator give the same trial balance and the same
// published accounts, and the package reads back with the journals in it.
//
// Requires: LibreOffice installed (https://www.libreoffice.org/download/)

import { dirname, resolve } from "path";
import { fileURLToPath } from "url";
import { beforeAll, describe, expect, it } from "vitest";

import { checkAgainstBook } from "../bin/reconcile.js";
import { accountOfLongCode } from "../lib/account-codes.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { readBookSource } from "../lib/diya-gl-interchange.js";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { JOURNAL_CODES } from "../lib/journal-codes.js";
import { resolveInputs, saveWorkbookFiles } from "../lib/product-workbook.js";
import { PRODUCTS } from "../lib/products.js";
import { hasLibreOffice, runMultiFileSpreadsheet } from "../lib/spreadsheet-runner.js";
import { standardReads } from "../products/ltd.js";
import JSZip from "jszip";

const describeCalc = hasLibreOffice() ? describe : describe.skip;
const ACCRUALS_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "examples", "brickwork-pro-accruals", "ltd");
const HUB = "Financialaccounts.xlsx";
const idOf = (longCode) => accountOfLongCode("ltd", longCode);
// Each month's journal column of the trial balance and a day in the month. The
// example has journals of its own in March, the last month, so it is left out.
const MONTHS = [
  ["N", "2025-04-20"],
  ["Y", "2025-05-20"],
  ["AJ", "2025-06-20"],
  ["AU", "2025-07-20"],
  ["BF", "2025-08-20"],
  ["BQ", "2025-09-20"],
  ["CB", "2025-10-20"],
  ["CM", "2025-11-20"],
  ["CX", "2025-12-20"],
  ["DI", "2026-01-20"],
  ["DT", "2026-02-20"],
];

const example = loadDiyaGlData(ACCRUALS_DIR);
const ROW_OF_ACCOUNT = Object.fromEntries(JOURNAL_CODES.map(({ account, trialBalanceRow }) => [account, trialBalanceRow]));
const contraOf = (account) =>
  account === idOf("prepayments-and-accrued-income") ? idOf("accruals-and-deferred-income") : idOf("prepayments-and-accrued-income");

// Debits the account and credits prepayments, or accruals where prepayments is the account.
function journalOn({ account, amount, date }) {
  const line = (accountMainID, debitCreditCode) => ({
    entryNumber: `ONE-${account}-${debitCreditCode}`,
    sourceJournalID: "journal",
    postingDate: date,
    accountMainID,
    debitCreditCode,
    amount,
    documentType: "journal",
    documentReference: `JNL-ONE-${account}`,
    detailComment: "One journal",
    taxCode: "OS",
    taxRate: 0,
  });
  return [line(account, "D"), line(contraOf(account), "C")];
}

// A code to a month, eleven to a book, an amount to each. J is in a book of
// its own: a book in this format declares accounts by number, bank interest
// paid has none, and so its package does not read back.
const NOT_READ_BACK = "J";
const readable = JOURNAL_CODES.filter(({ code }) => code !== NOT_READ_BACK);
const elevens = Array.from({ length: Math.ceil(readable.length / MONTHS.length) }, (_, index) =>
  readable.slice(index * MONTHS.length, (index + 1) * MONTHS.length),
);
const GROUPS = [...elevens, JOURNAL_CODES.filter(({ code }) => code === NOT_READ_BACK)].map((codes, group) =>
  codes.map((entry, index) => ({ ...entry, group, column: MONTHS[index][0], date: MONTHS[index][1], amount: 640 + group * 100 + index })),
);
const POSTED = GROUPS.flat();

const LOAN = {
  loanID: "LN-ONE",
  lender: "High street bank",
  principal: 10000,
  arrangementFees: 0,
  startDate: "2025-04-01",
  termMonths: 24,
  annualRate: 0.06,
  repayment: "amortising",
  paymentFrequency: "monthly",
};
const LOAN_DRAWN = {
  "entryNumber": "LOAN-1",
  "sourceJournalID": "bank",
  "postingDate": "2025-04-01",
  "accountMainID": idOf("current-account"),
  "debitCreditCode": "D",
  "amount": LOAN.principal,
  "documentType": "bank-statement",
  "documentReference": "LOAN-1",
  "detailComment": LOAN.lender,
  "taxCode": "OS",
  "taxRate": 0,
  "diya-gl:bankCode": "LCR",
  "diya-gl:bankAccountID": idOf("current-account"),
  "diya-gl:loanID": LOAN.loanID,
};

// The accounts workbook alone holds every cell a journal moves, and the
// writer stores what its links to the other workbooks read.
async function bothOf(book, lines) {
  const inputs = await resolveInputs(book, lines);
  const engine = calculateFromDiyaGl(book, lines, "ltd", inputs.taxData, inputs.scenario);
  const { files } = await saveWorkbookFiles(book, lines);
  const hub = Buffer.from(files.find(({ name }) => name === HUB).bytes);
  const reads = standardReads();
  const journalCells = MONTHS.flatMap(([column]) => Object.values(ROW_OF_ACCOUNT).map((row) => `${column}${row}`));
  reads.TrialBalance = [...new Set([...reads.TrialBalance, ...journalCells])];
  const sheet = await runMultiFileSpreadsheet({ [HUB]: hub }, {}, reads, HUB);
  return { engine, sheet, files };
}

const inTheAccountsWorkbook = (cells) => Object.fromEntries(Object.entries(cells).filter(([sheet]) => !sheet.includes(".xlsx!")));
const apart = ({ engine, sheet }) =>
  checkAgainstBook(sheet, inTheAccountsWorkbook(engine))
    .filter((check) => !check.pass)
    .map((check) => `${check.name}: sheet ${check.actual}, calculator ${check.expected}`);

async function readBack(files) {
  const zip = new JSZip();
  for (const { name, bytes } of files) zip.file(name, bytes);
  return readBookSource(await zip.generateAsync({ type: "uint8array" }), "Company.zip", { products: PRODUCTS });
}

const journalsRead = ({ lines }) =>
  lines
    .filter((line) => String(line.documentReference).startsWith("JNL-ONE-"))
    .map((line) => [line.postingDate, line.accountMainID, line.debitCreditCode, line.amount]);

describeCalc(
  "one journal on each code, in the workbook recalculated by LibreOffice and in the calculator",
  () => {
    let outcomes;

    beforeAll(async () => {
      outcomes = await Promise.all(GROUPS.map((codes) => bothOf(example.book, [...example.lines, ...codes.flatMap(journalOn)])));
    }, 900000);

    it("covers all 49 codes", () => {
      expect(new Set(POSTED.map(({ code }) => code)).size).toBe(49);
    });

    it.each(POSTED)(
      "$code: posts to its row in its month, against its contra account",
      ({ account, trialBalanceRow, group, column, amount }) => {
        const { TrialBalance: cells } = outcomes[group].sheet;
        expect(cells[`${column}${trialBalanceRow}`]).toBeCloseTo(amount, 2);
        expect(cells[`${column}${ROW_OF_ACCOUNT[contraOf(account)]}`]).toBeCloseTo(-amount, 2);
      },
    );

    it.each(GROUPS.map((codes, group) => [codes.map(({ code }) => code).join(", "), group]))(
      "%s: the two agree on every cell, and balance",
      (_, group) => {
        const { sheet, engine } = outcomes[group];
        expect(apart(outcomes[group])).toEqual([]);
        for (const cells of [sheet, engine]) {
          expect(Math.abs(cells.TrialBalance.EJ91)).toBeLessThanOrEqual(0.01);
          expect(cells.PubBalSht.F33).toBeCloseTo(cells.PubBalSht.F39, 2);
        }
      },
    );

    it.each(elevens.map((codes, group) => [codes.map(({ code }) => code).join(", "), group]))(
      "%s: read back from the package",
      async (_, group) => {
        const expected = GROUPS[group]
          .flatMap(journalOn)
          .map((line) => [line.postingDate, line.accountMainID, line.debitCreditCode, line.amount]);
        expect(journalsRead(await readBack(outcomes[group].files)).sort()).toEqual(expected.sort());
      },
    );

    it("J: is the one code that does not read back", async () => {
      await expect(readBack(outcomes.at(-1).files)).rejects.toThrow("Account bank-interest-paid has no chart table");
    });
  },
  900000,
);

describeCalc(
  "loans due within one year, with a loan in the register",
  () => {
    const book = { ...example.book, loans: [LOAN] };
    const lines = [...example.lines, LOAN_DRAWN];
    const journal = { account: idOf("loans-due-within-one-year"), amount: 640, date: "2025-08-20" };
    let register;
    let both;

    beforeAll(async () => {
      [register, both] = await Promise.all([bothOf(book, lines), bothOf(book, [...lines, ...journalOn(journal)])]);
    }, 600000);

    it("agree with the loan alone, and with a journal beside it", () => {
      expect(register.sheet.TrialBalance.EJ41).toBeLessThan(0);
      expect(apart(register)).toEqual([]);
      expect(apart(both)).toEqual([]);
    });

    it("move row 41 and the published creditors by the journal", () => {
      for (const of of ["sheet", "engine"]) {
        expect(both[of].TrialBalance.EJ41 - register[of].TrialBalance.EJ41).toBeCloseTo(journal.amount, 2);
        expect(both[of].PubBalSht.E19 - register[of].PubBalSht.E19).toBeCloseTo(-journal.amount, 2);
      }
    });
  },
  600000,
);
