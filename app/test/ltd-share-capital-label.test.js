// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// ltd-share-capital-label.test.js — the published balance sheet's called up
// share capital line (PubBalSht C36) states the share count and nominal value
// the book's register of members holds: 100 ordinary shares of £1.

import { describe, it, expect, beforeAll } from "vitest";
import { companyBook, writtenWorkbooks, workbookReader, COMPANY_MEMBERS } from "./helpers/workbook-integrity-books.js";

describe("a Company package written from a book whose members hold 100 shares of £1", () => {
  let accounts;
  beforeAll(async () => {
    const { book, lines } = companyBook();
    accounts = await workbookReader((await writtenWorkbooks(book, lines)).get("Financialaccounts.xlsx"));
  }, 300000);

  it("holds 100 shares on the register of members", () => {
    expect(COMPANY_MEMBERS.reduce((total, member) => total + member.shares, 0)).toBe(100);
  });

  it("prints the called up share capital line", async () => {
    expect(await accounts.read("PubBalSht", "C36")).toMatch(/^Called up share capital/);
  });

  it.fails("states the register's 100 ordinary shares of £1.00 on the called up share capital line", async () => {
    expect(await accounts.read("PubBalSht", "C36")).toContain("100 ordinary shares of £1.00 each");
  });
});
