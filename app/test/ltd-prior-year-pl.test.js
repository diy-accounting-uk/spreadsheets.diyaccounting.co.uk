// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// ltd-prior-year-pl.test.js — a rolled-forward Company book carries the year
// before as diya-gl:priorYear, and its written package fills OpenAccounts
// rows 43 to 84 with that year's profit and loss, which the published profit
// and loss account prints as its comparative column.

import { describe, it, expect, beforeAll } from "vitest";
import { rolledCompanyBook, writtenWorkbooks, workbookReader } from "./helpers/workbook-integrity-books.js";

const PRIOR_YEAR_ROWS = {
  E43: "salesTurnover",
  E46: "openingStock",
  E47: "purchases",
  E54: "wagesAndSalaries",
  E55: "directorsWages",
  E76: "depreciation",
  E80: "otherIncome",
  E82: "corporationTax",
  E84: "dividends",
};

describe("a rolled-forward Company book's package", () => {
  let priorYear;
  let accounts;
  beforeAll(async () => {
    const { book, lines } = rolledCompanyBook();
    priorYear = book["diya-gl:priorYear"].profitAndLoss;
    accounts = await workbookReader((await writtenWorkbooks(book, lines)).get("Financialaccounts.xlsx"));
  }, 300000);

  it("fills OpenAccounts rows 43 to 84 with the prior year's profit and loss", async () => {
    for (const [cell, field] of Object.entries(PRIOR_YEAR_ROWS)) {
      expect({ cell, value: Number(await accounts.read("OpenAccounts", cell)) }).toEqual({ cell, value: priorYear[field] });
    }
  });

  it("prints the prior year's turnover and dividends as the published profit and loss account's comparatives", async () => {
    expect(Number(await accounts.read("PubP&L", "B7"))).toBe(priorYear.salesTurnover);
    expect(Number(await accounts.read("PubP&L", "B52"))).toBe(priorYear.dividends);
  });
});
