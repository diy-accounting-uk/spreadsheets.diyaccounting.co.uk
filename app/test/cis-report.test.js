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
import { cisReport, cisDeductedByTaxMonth, cisReturnDueDay, taxMonthEndDay, subcontractorPaymentFigures } from "../lib/cis-report.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "brickwork-pro", "ltd-vat"));

let bankNumber = 0;
const bankPayment = (paidOn, entries, state = "confirmed") => ({
  "entryNumber": `BNK-TEST-${++bankNumber}`,
  "sourceJournalID": "bank",
  "postingDate": paidOn,
  "accountMainID": "current-account",
  "debitCreditCode": "C",
  "amount": entries.reduce((sum, entry) => sum + entry.amount, 0),
  "documentType": "bank-statement",
  "taxCode": "OS",
  "taxRate": 0,
  "diya-gl:bankCode": "CR",
  "diya-gl:bankAccountID": "current-account",
  "diya-gl:settlesEntry": { state, entries },
});
// The cash a subcontractor is due on an invoice: its amount less the deduction.
const cashDue = (line) => (Math.round(line.amount * 100) - subcontractorPaymentFigures(line).deducted) / 100;
const paidInFull = (line, paidOn = line.postingDate) => [
  line,
  bankPayment(paidOn, [{ entryNumber: line.entryNumber, amount: cashDue(line) }]),
];
const isSubcontractorInvoice = (line) => line.sourceJournalID === "purchases" && line["diya-gl:cisDeduction"] !== undefined;
const paidLines = lines.flatMap((line) => (isSubcontractorInvoice(line) ? paidInFull(line) : [line]));

describe("the CIS calendar", () => {
  it("ends a tax month on the 5th and makes its return due on the 19th of the month it ends in", () => {
    expect(taxMonthEndDay("2025-05")).toBe("2025-06-05");
    expect(cisReturnDueDay("2025-05")).toBe("2025-06-19");
    expect(cisReturnDueDay("2025-12")).toBe("2026-01-19");
  });
});

describe("the CIS deducted by the BrickWork Pro Company book, each invoice paid the day it is dated", () => {
  const report = cisReport(book, paidLines);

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
      "cost of materials (taken as nil where a line states none)",
      "subcontractor UTR",
      "employer reference (accounts office reference)",
    ]);
  });

  it("finds each stated deduction equal to 20% of the payment excluding VAT", () => {
    expect(report.warnings).toEqual([]);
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
    const { statements, gaps } = cisDeductedByTaxMonth(book, paidInFull(higher));
    expect(statements[0].verificationNumberNeeded).toBe(true);
    expect(gaps).toContain("verification number");
  });

  it("takes a credit note off the month's payment and deduction", () => {
    const credit = { ...base, "entryNumber": "TXN-9301", "documentType": "credit-note", "amount": 1200, "diya-gl:cisDeduction": 200 };
    const { months } = cisDeductedByTaxMonth(book, [...paidInFull(base), credit]);
    expect(months[0].subcontractors[0]).toMatchObject({ payment: 8000, deducted: 1600 });
  });

  it("takes a domestic reverse charge payment as it stands", () => {
    const reverse = { ...base, entryNumber: "TXN-9302", taxCode: "RC", amount: 9000 };
    expect(cisDeductedByTaxMonth(book, paidInFull(reverse)).months[0].payment).toBe(9000);
  });

  it("reports nothing and names no gap for a book that paid no subcontractor", () => {
    expect(cisDeductedByTaxMonth(book, [])).toEqual({
      months: [],
      statements: [],
      total: { payment: 0, materials: 0, deducted: 0 },
      gaps: [],
      warnings: [],
      unpaid: [],
    });
  });
});

describe("the deduction worked out from the labour part", () => {
  const base = lines.find((line) => line.entryNumber === "TXN-0028");
  const { "diya-gl:cisDeduction": stated, ...unstated } = base;
  const invoice = (fields) => ({ ...unstated, entryNumber: "TXN-9400", ...fields });

  it("takes the rate on the payment less VAT and materials when the line states no deduction", () => {
    // £10,800 including 20% VAT is £9,000; less £2,500 materials leaves £6,500 of labour.
    const line = invoice({ "diya-gl:cisMaterials": 2500 });
    expect(subcontractorPaymentFigures(line)).toMatchObject({ payment: 900000, materials: 250000, deducted: 130000, warnings: [] });
    const { months, gaps } = cisDeductedByTaxMonth(book, paidInFull(line));
    expect(months[0].subcontractors[0]).toMatchObject({ payment: 9000, materials: 2500, liableToDeduction: 6500, deducted: 1300 });
    expect(gaps).not.toContain("cost of materials (taken as nil where a line states none)");
  });

  it("deducts 30% from an unregistered subcontractor and nothing from one paid gross", () => {
    expect(subcontractorPaymentFigures(invoice({ "diya-gl:cisRate": 0.3, "diya-gl:cisMaterials": 2500 })).deducted).toBe(195000);
    const gross = cisDeductedByTaxMonth(book, paidInFull(invoice({ "diya-gl:cisRate": 0 })));
    expect(gross.months[0].subcontractors[0]).toMatchObject({ payment: 9000, deducted: 0 });
  });

  it("warns when a stated deduction was taken on the materials too", () => {
    const line = invoice({ "diya-gl:cisMaterials": 2500, "diya-gl:cisDeduction": stated });
    expect(cisDeductedByTaxMonth(book, [line]).warnings).toEqual([
      "TXN-9400 (JB Plastering): the deduction, £1,800.00, is 20% of the whole payment excluding VAT, £9,000.00, materials included; 20% of the labour part, £6,500.00, is £1,300.00",
    ]);
  });

  it("warns when a stated deduction was taken on the VAT", () => {
    const line = invoice({ "diya-gl:cisDeduction": 2160 });
    expect(cisDeductedByTaxMonth(book, [line]).warnings).toEqual([
      "TXN-9400 (JB Plastering): the deduction, £2,160.00, is not 20% of the labour part, £9,000.00 (the payment excluding VAT, £9,000.00, less materials, £0.00); it is £1,800.00",
    ]);
  });

  it("works a credit note's deduction out as a negative", () => {
    const credit = invoice({ "documentType": "credit-note", "amount": 1200, "diya-gl:cisMaterials": 400 });
    expect(subcontractorPaymentFigures(credit)).toMatchObject({ payment: -100000, materials: -40000, deducted: -12000 });
  });

  it("warns on a rate that is not a CIS rate and on a deduction with no rate", () => {
    expect(subcontractorPaymentFigures(invoice({ "diya-gl:cisRate": 0.25 })).warnings).toEqual([
      "TXN-9400 (JB Plastering): 25% is not a CIS rate; the rates are 20% registered, 30% unregistered or unverified, nil for gross payment",
    ]);
    const noRate = { ...base };
    delete noRate["diya-gl:cisRate"];
    expect(subcontractorPaymentFigures(noRate).warnings).toEqual([
      "TXN-0028 (JB Plastering): the line states no diya-gl:cisRate, so its deduction is not checked",
    ]);
  });
});

describe("the tax month of the payment", () => {
  const base = lines.find((line) => line.entryNumber === "TXN-0028");
  const taxMonthsOf = (report) => report.months.map((month) => [month.taxMonth, month.payment, month.deducted]);

  it("puts no invoice on a return until a bank line settles it", () => {
    const report = cisReport(book, lines);
    expect(report.months).toEqual([]);
    expect(report.statements).toEqual([]);
    expect(report.unpaid.map(({ entryNumber }) => entryNumber)).toEqual(["TXN-0028", "TXN-0068", "TXN-0107", "TXN-0147"]);
    expect(report.unpaid[0]).toEqual({
      entryNumber: "TXN-0028",
      name: "JB Plastering",
      invoiceDate: "2025-05-15",
      due: 9000,
      paid: 0,
      open: 9000,
      deductionToMake: 1800,
    });
  });

  it("reports a payment in the tax month the bank line is dated in, not the invoice's", () => {
    expect(taxMonthsOf(cisDeductedByTaxMonth(book, paidInFull(base, "2025-06-05")))).toEqual([["2025-05", 9000, 1800]]);
    const paidLater = cisDeductedByTaxMonth(book, paidInFull(base, "2025-06-06"));
    expect(taxMonthsOf(paidLater)).toEqual([["2025-06", 9000, 1800]]);
    expect(paidLater.months[0].subcontractors[0]).toMatchObject({
      entryNumbers: ["TXN-0028"],
      paidBy: [expect.stringMatching(/^BNK-TEST-/)],
    });
    expect(paidLater.statements[0]).toMatchObject({ taxMonthEnd: "2025-07-05", dueBy: "2025-07-19" });
    expect(paidLater.unpaid).toEqual([]);
  });

  it("splits a part payment's share of the figures into the month it is paid in, and leaves the rest unpaid", () => {
    const first = bankPayment("2025-05-20", [{ entryNumber: base.entryNumber, amount: 3000 }]);
    const partly = cisDeductedByTaxMonth(book, [base, first]);
    expect(taxMonthsOf(partly)).toEqual([["2025-05", 3000, 600]]);
    expect(partly.unpaid).toEqual([
      {
        entryNumber: "TXN-0028",
        name: "JB Plastering",
        invoiceDate: "2025-05-15",
        due: 9000,
        paid: 3000,
        open: 6000,
        deductionToMake: 1200,
      },
    ]);
    const second = bankPayment("2025-06-10", [{ entryNumber: base.entryNumber, amount: 6000 }]);
    const fully = cisDeductedByTaxMonth(book, [base, second, first]);
    expect(taxMonthsOf(fully)).toEqual([
      ["2025-05", 3000, 600],
      ["2025-06", 6000, 1200],
    ]);
    expect(fully.unpaid).toEqual([]);
  });

  it("gives the payment that completes an invoice what the shares before it left", () => {
    const third = (paidOn) => bankPayment(paidOn, [{ entryNumber: base.entryNumber, amount: 3000 }]);
    const report = cisDeductedByTaxMonth(book, [base, third("2025-05-20"), third("2025-06-20"), third("2025-07-20")]);
    expect(taxMonthsOf(report)).toEqual([
      ["2025-05", 3000, 600],
      ["2025-06", 3000, 600],
      ["2025-07", 3000, 600],
    ]);
    expect(report.total).toEqual({ payment: 9000, materials: 0, deducted: 1800 });
  });

  it("pays nothing on a suggested match", () => {
    const suggested = bankPayment("2025-05-20", [{ entryNumber: base.entryNumber, amount: 9000 }], "suggested");
    const report = cisDeductedByTaxMonth(book, [base, suggested]);
    expect(report.months).toEqual([]);
    expect(report.unpaid).toHaveLength(1);
  });
});
