// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// cis-report.test.js — the CIS a contractor's book deducts from its
// subcontractors, by tax month: the monthly return's figures and each
// subcontractor's payment and deduction statement, from the BrickWork Pro
// Company book's four subcontractor invoices.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { cisReport, cisDeductedByTaxMonth, cisReturnDueDay, taxMonthEndDay } from "../lib/cis-report.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "brickwork-pro", "ltd-vat"));

describe("the CIS calendar", () => {
  it("ends a tax month on the 5th and makes its return due on the 19th of the month it ends in", () => {
    expect(taxMonthEndDay("2025-05")).toBe("2025-06-05");
    expect(cisReturnDueDay("2025-05")).toBe("2025-06-19");
    expect(cisReturnDueDay("2025-12")).toBe("2026-01-19");
  });
});

describe("the CIS deducted by the BrickWork Pro Company book", () => {
  const report = cisReport(book, lines);

  it("reports a month for each tax month a subcontractor was paid in", () => {
    expect(report.months.map((month) => month.taxMonth)).toEqual(["2025-05", "2025-08", "2025-11", "2026-02"]);
  });

  it("gives each month's payment excluding VAT and the tax deducted, by subcontractor", () => {
    expect(report.months.map((month) => month.subcontractors.map(({ name, payment, deducted }) => [name, payment, deducted]))).toEqual([
      [["JB Plastering", 9000, 1800]],
      [["JB Plastering", 7500, 1500]],
      [["Smith Bricklaying", 7500, 1500]],
      [["Smith Bricklaying", 6000, 1200]],
    ]);
    expect(report.total).toEqual({ payment: 30000, materials: 0, deducted: 6000 });
  });

  it("dates each return and payment", () => {
    expect(report.months[0]).toMatchObject({ taxMonthEnd: "2025-06-05", returnDueDay: "2025-06-19", paymentDueDay: "2025-06-22" });
    expect(report.months.every((month) => month.dueInPeriod)).toBe(true);
  });

  it("gives each subcontractor a statement naming the contractor", () => {
    expect(report.statements).toHaveLength(4);
    expect(report.statements[0]).toEqual({
      contractor: { name: "BrickWork Pro Ltd", utr: "9876543210" },
      taxMonthEnd: "2025-06-05",
      dueBy: "2025-06-19",
      subcontractor: "JB Plastering",
      grossPayment: 9000,
      materials: 0,
      deducted: 1800,
      verificationNumberNeeded: false,
    });
  });

  it("names what the book does not hold", () => {
    expect(report.gaps).toEqual([
      "cost of materials (taken as nil)",
      "subcontractor UTR",
      "employer reference (accounts office reference)",
    ]);
  });

  it("leaves out the CIS a customer deducted from the book's own sales", () => {
    const suffered = lines.filter((line) => line.sourceJournalID === "sales" && line["diya-gl:cisDeduction"] !== undefined);
    expect(suffered.length).toBeGreaterThan(0);
    const entryNumbers = report.months.flatMap((month) => month.subcontractors.flatMap((row) => row.entryNumbers));
    for (const line of suffered) expect(entryNumbers).not.toContain(line.entryNumber);
  });
});

describe("a deduction at the higher rate and a credit note", () => {
  const base = lines.find((line) => line.entryNumber === "TXN-0028");

  it("asks for the verification number on a statement at 30%", () => {
    const higher = { ...base, "entryNumber": "TXN-9300", "diya-gl:cisRate": 0.3, "diya-gl:cisDeduction": 2700 };
    const { statements, gaps } = cisDeductedByTaxMonth(book, [higher]);
    expect(statements[0].verificationNumberNeeded).toBe(true);
    expect(gaps).toContain("verification number");
  });

  it("takes a credit note off the month's payment and deduction", () => {
    const credit = { ...base, "entryNumber": "TXN-9301", "documentType": "credit-note", "amount": 1200, "diya-gl:cisDeduction": 200 };
    const { months } = cisDeductedByTaxMonth(book, [base, credit]);
    expect(months[0].subcontractors[0]).toMatchObject({ payment: 8000, deducted: 1600 });
  });

  it("takes a domestic reverse charge payment as it stands", () => {
    const reverse = { ...base, entryNumber: "TXN-9302", taxCode: "RC", amount: 9000 };
    expect(cisDeductedByTaxMonth(book, [reverse]).months[0].payment).toBe(9000);
  });

  it("reports nothing and names no gap for a book that paid no subcontractor", () => {
    expect(cisDeductedByTaxMonth(book, [])).toEqual({
      months: [],
      statements: [],
      total: { payment: 0, materials: 0, deducted: 0 },
      gaps: [],
    });
  });
});
