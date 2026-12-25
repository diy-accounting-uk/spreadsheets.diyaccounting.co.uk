// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import vm from "node:vm";

// Classic browser scripts, each run in a sandbox that stands in for the page.
let words;
let forms;

function globalOf(file, name) {
  const sandbox = { window: {}, document: { addEventListener: () => {} } };
  vm.createContext(sandbox);
  vm.runInContext(readFileSync(resolve(process.cwd(), "web/diya-gl.co.uk/public", file), "utf8"), sandbox);
  return sandbox.window[name];
}

beforeAll(() => {
  words = globalOf("words.js", "DiyaGlWords");
  forms = globalOf("entry-forms.js", "DiyaGlEntryForms");
});

describe("sentenceCase", () => {
  it.each([
    ["Net Profit", "Net profit"],
    ["Repairs & Maintenance (code m)", "Repairs & maintenance (code m)"],
    ["First Director's Name", "First director's name"],
    ["Company Name (including Limited)", "Company name (including Limited)"],
    ["Opening: Creditor HMRC Vat", "Opening: creditor HMRC VAT"],
    ["Total Tax + NI", "Total tax + NI"],
    ["Total Admin Expenses", "Total admin expenses"],
    ["UTR", "Unique Taxpayer Reference (UTR)"],
    ["P&L", "P&L"],
  ])("prints the workbook's %s as %s", (label, printed) => {
    expect(words.sentenceCase(label)).toBe(printed);
  });

  it("keeps the capitals of a tax, an allowance and a scheme", () => {
    expect(words.sentenceCase("Less: Personal Allowance")).toBe("Less: Personal Allowance");
    expect(words.sentenceCase("Profit Chargeable to Corporation Tax")).toBe("Profit chargeable to Corporation Tax");
    expect(words.sentenceCase("Freeport and Investment Zones Structures and Buildings Allowance (box 53.1)")).toBe(
      "Freeport and Investment Zones Structures and Buildings Allowance (box 53.1)",
    );
  });

  it("names the reference on HMRC's notice as the taxpayer reference it is", () => {
    expect(words.sentenceCase("Tax Reference per CT603 Notice")).toBe("Unique Taxpayer Reference (UTR)");
  });
});

describe("accountNames", () => {
  const named = (tables) => JSON.parse(JSON.stringify(words.accountNames(tables)));

  it("gives each account the name that the book does, across its tables", () => {
    const tables = {
      sales: { "sales-product-a": { accountMainDescription: "Cheese" } },
      bank: { "current-account": { accountMainDescription: "Bank" } },
    };
    expect(named(tables)).toEqual({ "sales-product-a": "Cheese", "current-account": "Bank" });
  });

  it("puts the code in brackets for two accounts with one name, and for no other", () => {
    const tables = {
      sales: {
        "sales-product-a": { accountMainDescription: "Cheese" },
        "sales-product-b": { accountMainDescription: " Cheese " },
        "other-income": { accountMainDescription: "Other income" },
      },
    };
    expect(named(tables)).toEqual({
      "sales-product-a": "Cheese (sales-product-a)",
      "sales-product-b": "Cheese (sales-product-b)",
      "other-income": "Other income",
    });
  });

  it("does not call one account that two tables hold two accounts", () => {
    const declared = { "current-account": { accountMainDescription: "Bank" } };
    expect(named({ bank: declared, assets: declared })).toEqual({ "current-account": "Bank" });
  });

  it("gives an account with no name its code, also when several have none", () => {
    expect(named({ sales: { 4000: {}, 4001: { accountMainDescription: "" } } })).toEqual({ 4000: "4000", 4001: "4001" });
    expect(named(undefined)).toEqual({});
  });
});

describe("the accounting period after one date changes", () => {
  const shown = (iso) => iso;
  const taxYear = { start: "2025-04-06", end: "2026-04-05" };
  const companyYear = { start: "2025-04-01", end: "2026-03-31" };

  it("moves the start with a later year end, and keeps it for a shorter year", () => {
    expect(forms.accountingPeriod(taxYear, "end", "2027-04-05", shown)).toEqual({ start: "2026-04-06", end: "2027-04-05" });
    expect(forms.accountingPeriod(taxYear, "end", "2026-03-31", shown)).toEqual({ start: "2025-04-06", end: "2026-03-31" });
    expect(forms.wholeMonthPeriod(companyYear, "end", "2027-03-31", shown)).toEqual({ start: "2026-04-01", end: "2027-03-31" });
  });

  it("moves the year end with an earlier start", () => {
    expect(forms.accountingPeriod(taxYear, "start", "2024-04-06", shown)).toEqual({ start: "2024-04-06", end: "2025-04-05" });
    expect(forms.wholeMonthPeriod(companyYear, "start", "2024-04-01", shown)).toEqual({ start: "2024-04-01", end: "2025-03-31" });
  });

  it.each(["accountingPeriod", "wholeMonthPeriod"])("%s refuses a year end before the start, and a start after the end", (name) => {
    expect(forms[name](companyYear, "end", "2025-03-31", shown).problem).toContain("ends before it starts, on 2025-04-01");
    expect(forms[name](companyYear, "start", "2026-04-01", shown).problem).toContain("starts after it ends, on 2026-03-31");
  });
});
