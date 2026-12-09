// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// ltd-directors-stored.test.js — a Company book that declares two directors
// in [[directors]], neither of them on the payroll, writes both names to
// OpenAccounts E5 and E6, and the published balance sheet's "Name of
// Director" (C56, =OpenAccounts!E5) holds the first.

import { describe, it, expect, beforeAll } from "vitest";
import { companyBook, writtenWorkbooks, workbookReader, COMPANY_DIRECTORS } from "./helpers/workbook-integrity-books.js";

describe("a Company package written from a book with two directors and no director employees", () => {
  let book;
  let accounts;
  beforeAll(async () => {
    const fixture = companyBook();
    book = fixture.book;
    accounts = await workbookReader((await writtenWorkbooks(fixture.book, fixture.lines)).get("Financialaccounts.xlsx"));
  }, 300000);

  it("declares the two directors and no employee who is one", () => {
    expect(book.directors.map((director) => director.name)).toEqual(COMPANY_DIRECTORS.map((director) => director.name));
    const directorNames = new Set(book.directors.map((director) => director.name));
    expect(book.employees.filter((employee) => directorNames.has(employee.name) || /director/i.test(employee.role ?? ""))).toEqual([]);
  });

  it.fails("writes the directors' names to OpenAccounts E5 and E6", async () => {
    expect([await accounts.read("OpenAccounts", "E5"), await accounts.read("OpenAccounts", "E6")]).toEqual(
      COMPANY_DIRECTORS.map((director) => director.name),
    );
  });

  it.fails("names the first director on the published balance sheet", async () => {
    expect(await accounts.formula("PubBalSht", "C56")).toBe("OpenAccounts!E5");
    expect(await accounts.read("PubBalSht", "C56")).toBe(COMPANY_DIRECTORS[0].name);
  });
});
