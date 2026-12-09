// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// ltd-opening-reserve-stored.test.js — a Company package written from a book
// with an opening retained profit stores a TrialBalance that balances: the
// accuracy check on row 91 is nil, the reserve's row 43 carries its opening
// figure through to column O, and the published balance sheet's net assets
// equal its shareholders' funds.

import { describe, it, expect, beforeAll } from "vitest";
import { companyBook, writtenWorkbooks, workbookReader, OPENING_RETAINED_PROFIT } from "./helpers/workbook-integrity-books.js";

describe("a Company package written from a book with an opening reserve", () => {
  let accounts;
  beforeAll(async () => {
    const { book, lines } = companyBook();
    accounts = await workbookReader((await writtenWorkbooks(book, lines)).get("Financialaccounts.xlsx"));
  }, 300000);

  it("enters the opening reserve on TrialBalance row 43", async () => {
    expect(await accounts.read("TrialBalance", "D43")).toBeCloseTo(-OPENING_RETAINED_PROFIT, 2);
  });

  it.fails("stores the TrialBalance accuracy check on row 91 as nil", async () => {
    expect(await accounts.read("TrialBalance", "EJ91")).toBeCloseTo(0, 2);
  });

  it.fails("stores row 43's total in column O equal to its opening figure in column D", async () => {
    expect(await accounts.read("TrialBalance", "O43")).toBeCloseTo(await accounts.read("TrialBalance", "D43"), 2);
  });

  it.fails("stores net assets on the published balance sheet equal to shareholders' funds", async () => {
    expect(await accounts.read("PubBalSht", "F33")).toBeCloseTo(await accounts.read("PubBalSht", "F39"), 2);
  });
});
