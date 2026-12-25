// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// check-account-names.test.js — a check names an account to a person by its
// name, and by its code only where a name does not tell it apart.

import { describe, expect, it } from "vitest";
import { ACCOUNT_CODES, accountOfLongCode } from "../lib/account-codes.js";
import { accountNameOf } from "../lib/book-checks/account-names.js";
import { runBookChecks } from "../lib/book-checks.js";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";

const CURRENT = accountOfLongCode("ltd", "current-account");
const SAVINGS = accountOfLongCode("ltd", "savings-account");
const company = (bank) => ({ entityInformation: { "diya-gl:product": "Company" }, accounts: { bank } });

describe("accountNameOf", () => {
  it("takes the book's own name before the chart's", () => {
    expect(accountNameOf(company({ [CURRENT]: { accountMainDescription: "High street bank" } }), CURRENT)).toBe("High street bank");
    expect(accountNameOf(company({}), CURRENT)).toBe("Current account");
  });

  it("names each account of a chart by its number and by its long code", () => {
    for (const { account, longCode, name } of ACCOUNT_CODES.ltd) {
      expect(accountNameOf(company({}), account)).toBe(name);
      expect(accountNameOf(company({}), longCode)).toBe(name);
    }
  });

  it("adds the code only where another account has the same name", () => {
    const book = company({ [CURRENT]: { accountMainDescription: "Bank" }, [SAVINGS]: { accountMainDescription: "Bank" } });
    expect(accountNameOf(book, CURRENT)).toBe(`Bank (${CURRENT})`);
    expect(accountNameOf(book, SAVINGS)).toBe(`Bank (${SAVINGS})`);
  });

  it("names an account that only another product's chart has", () => {
    expect(accountNameOf(company({}), "fares")).toBe("Fares");
  });

  it("gives an account that has no name its code", () => {
    expect(accountNameOf(company({}), "8123")).toBe("8123");
  });
});

describe("the words of the Company checks", () => {
  const { book, lines } = loadDiyaGlData("examples/precision-code-ltd/full");

  it("print no account's number or long code", () => {
    const statement = { ...book, "diya-gl:statementBalances": { [CURRENT]: [{ date: "2026-03-31", balance: 1 }] } };
    const checks = runBookChecks({ book: statement, lines }).results;
    const words = checks.flatMap((check) => [check.label, check.consequence]).filter(Boolean);
    expect(words.join(" ")).toContain("the statement of Current account shows");
    const codes = ACCOUNT_CODES.ltd.flatMap(({ account, longCode }) => [account, longCode]).filter((code) => /^\d{4}$|-/.test(code));
    const printed = codes.filter((code) => words.some((text) => new RegExp(`(^|[ (])${code}([ ).,:']|$)`).test(text)));
    expect(printed).toEqual([]);
  });
});
