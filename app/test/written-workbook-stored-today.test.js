// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// written-workbook-stored-today.test.js — the Sales and Purchases sheets'
// M1 (=TODAY()) is stored as the day the workbook was written, and each
// column M cell stores what its formula gives from the stored A, F, K and M1:
// the days a line has been outstanding, or a space when it is paid.

import { describe, it, expect, beforeAll } from "vitest";
import { companyBook, writtenWorkbooks, workbookReader } from "./helpers/workbook-integrity-books.js";

const EXCEL_EPOCH_DAY = 25569;
const todaySerial = () => Math.floor(Date.now() / 86_400_000) + EXCEL_EPOCH_DAY;
const LAST_ROW = 300;
// The write can start on one day and end on the next.
const dayOfTheStart = todaySerial();

describe.each(["Sales.xlsx", "Purchases.xlsx"])("%s written from a Company book", (name) => {
  let reader;
  let daysOfTheWrite;
  beforeAll(async () => {
    const { book, lines } = companyBook();
    const workbooks = await writtenWorkbooks(book, lines);
    daysOfTheWrite = [dayOfTheStart, todaySerial()];
    reader = await workbookReader(workbooks.get(name));
  }, 300000);

  it("keeps the formulas that M1 and column M carry", async () => {
    expect(await reader.formula("Apr", "M1")).toBe("TODAY()");
    expect(await reader.formula("Apr", "M5")).toContain("M$1-A5");
  });

  it("stores M1 as the day the workbook was written", async () => {
    expect(daysOfTheWrite).toContain(Number(await reader.read("Apr", "M1")));
  });

  it("stores each column M formula's result from the stored A, F, K and M1", async () => {
    const today = Number(await reader.read("Apr", "M1"));
    for (let row = 5; row <= LAST_ROW; row++) {
      if (!(await reader.formula("Apr", `M${row}`))) continue;
      const date = await reader.read("Apr", `A${row}`);
      if (date === null || date === undefined || date === "") continue;
      const outstanding = Number((await reader.read("Apr", `F${row}`)) ?? 0) - Number((await reader.read("Apr", `K${row}`)) ?? 0);
      const expected = outstanding !== 0 ? today - Number(date) : "";
      expect({ row, M: await reader.read("Apr", `M${row}`) }).toEqual({ row, M: expected });
    }
  });
});
