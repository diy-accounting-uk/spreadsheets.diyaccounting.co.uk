// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// journal-codes.test.js — each account that takes a journal has one short
// code, on the trial balance row the calculator posts it to; and a cell of
// the Journals sheet reads as a number or as a short code.

import { describe, expect, it } from "vitest";
import { JOURNAL_CODES, accountOfJournalCell } from "../lib/journal-codes.js";
import { accountClasses } from "../lib/account-classes.js";
import { ACCOUNT_CODES } from "../lib/account-codes.js";
import { journalTrialBalanceRow } from "../lib/calculators/ltd.js";
import { REGISTER_OWNED_ACCOUNTS } from "../lib/journal-accounts.js";
import { LOAN_JOURNAL_ACCOUNTS } from "../lib/loans.js";
import { BANK_CODE_ACCOUNTS } from "../lib/posting-rules.js";

describe("the journal codes", () => {
  it("name every account that takes a journal and no other, the loan register's own accounts among them", () => {
    const takesJournals = [...accountClasses("ltd").keys()].filter(
      (account) => journalTrialBalanceRow(account) !== undefined && REGISTER_OWNED_ACCOUNTS[account] === undefined,
    );
    const expected = new Set([...takesJournals, ...LOAN_JOURNAL_ACCOUNTS]);
    expect(JOURNAL_CODES.map(({ account }) => account).sort()).toEqual([...expected].sort());
    expect(JOURNAL_CODES).toHaveLength(49);
  });

  it("put each account on the trial balance row the calculator posts it to, in row order", () => {
    for (const { account, trialBalanceRow } of JOURNAL_CODES) expect(trialBalanceRow, account).toBe(journalTrialBalanceRow(account));
    const rows = JOURNAL_CODES.map(({ trialBalanceRow }) => trialBalanceRow);
    expect(rows).toEqual([...rows].sort((a, b) => a - b));
  });

  it("are each used once, and give each account the name its long code has", () => {
    expect(new Set(JOURNAL_CODES.map(({ code }) => code)).size).toBe(JOURNAL_CODES.length);
    const names = new Map(ACCOUNT_CODES.ltd.map(({ account, name }) => [account, name]));
    for (const { account, name } of JOURNAL_CODES) expect(name).toBe(names.get(account));
  });

  it("keep the bank workbooks' code for an account that has one, apart from net wages due", () => {
    const codeOf = new Map(JOURNAL_CODES.map(({ code, account }) => [account, code]));
    const bankCodes = Object.entries(BANK_CODE_ACCOUNTS).map(([code, { payment }]) => [code, payment]);
    const differ = bankCodes.filter(([code, account]) => codeOf.has(account) && codeOf.get(account) !== code);
    expect(differ).toEqual([["W", "2150"]]);
  });
});

describe("a cell of the Journals sheet", () => {
  it("reads a number as the account and a text as a short code", () => {
    for (const { code, account } of JOURNAL_CODES) {
      expect(accountOfJournalCell(code)).toBe(account);
      expect(accountOfJournalCell(account)).toBe(account);
      if (/^\d+$/.test(account)) expect(accountOfJournalCell(Number(account))).toBe(account);
    }
    expect(accountOfJournalCell(" lp ")).toBe("5800");
    expect(accountOfJournalCell("INT")).toBe("5803");
    expect(accountOfJournalCell("XYZ")).toBeUndefined();
  });
});
