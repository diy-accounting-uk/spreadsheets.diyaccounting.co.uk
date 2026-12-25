// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// cheese-shop-company.test.js — the worked example ladder's company steps
// and the delivery driver's year under examples/cheese-shop/: each book
// validates and opens in the diya-gl MCP server, each company step opens on
// the closing figures of the step before, the VAT steps' quarters answer
// through deriveVatReturn, L7 holds the directors, the payroll, the assets
// and the year-end journals its README describes, and the driver's weekly
// fees in L8 equal L7's delivery lines on the dates both books cover.

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { writeFileSync, mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join, resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { LADDER_DIR } from "../bin/build-cheese-shop.js";
import { loadDiyaGlData, extractTaxDataFromBook } from "../lib/diya-gl-loader.js";
import { validateBook, validateLines } from "../lib/diya-gl-schema.js";
import { savePackageZip } from "../lib/product-workbook.js";
import { writeDiyaGlZip } from "../lib/diya-gl-interchange.js";
import { createSession, TOOLS } from "../lib/mcp/diya-gl-tools.js";
import { deriveVatReturn } from "../lib/derivations/vat-return.js";
import { directorsLoanStatement } from "../lib/directors-loan.js";
import { p11dReport } from "../lib/p11d-report.js";
import { buildFileReportDocument } from "../bin/export.js";
import { productModule } from "../lib/products.js";
import { productOf } from "../lib/product-workbook.js";
import { VAT_QUARTER_ENDS } from "../lib/cheese-shop.js";
import { bankBalancesByMonth } from "../lib/book-checks/se.js";
import { BONUS, COMPANY, SECOND_DIRECTOR, secondDirectorPayslips } from "../lib/cheese-shop-company.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const stepOf = (step) => loadDiyaGlData(resolve(ROOT, LADDER_DIR, step));
const isoDay = (value) => (value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10));
const value = (report, key) => report.values.find((entry) => entry.key === key)?.value;
const figure = (report, key) => Number(value(report, key));
const reportOf = ({ book, lines }) => {
  const product = productOf(book);
  return buildFileReportDocument(book, lines, product, productModule(product));
};

// The book checks each step is expected to warn on: L7's director's loan
// account closes overdrawn, which owes tax under s455 and which the published
// balance sheet prints among the creditors due after more than one year.
const EXPECTED_WARNINGS = {
  l5: [],
  l6: [],
  l7: ["book-ltd-directors-loan-always-long-term", "book-ltd-directors-loan-s455"],
  l8: [],
};
const STEPS = Object.keys(EXPECTED_WARNINGS);

const TURNOVER = { ltd: "section/published-p-l/sales-turnover", taxi: "section/profit-loss-account/turnover-total-fares" };
const PROFIT = { ltd: "section/published-p-l/gross-profit", taxi: "section/profit-loss-account/net-profit" };

let scratch;
beforeAll(() => {
  scratch = mkdtempSync(join(tmpdir(), "cheese-shop-company-"));
});
afterAll(() => {
  rmSync(scratch, { recursive: true, force: true });
});

describe.each(STEPS)("cheese shop step %s", (step) => {
  it("validates against the book and lines schemas", () => {
    const { book, lines } = stepOf(step);
    expect(validateBook(book).errors).toEqual([]);
    expect(validateLines(lines, book).errors).toEqual([]);
  });

  it("opens in the MCP server from its DIYA-GL file with every report check passing and only the warnings its README explains", async () => {
    const { book, lines } = stepOf(step);
    const path = join(scratch, `${step}-diya-gl.zip`);
    writeFileSync(path, await writeDiyaGlZip({ book, lines }));
    const opened = await TOOLS.extract_book.handler(createSession(), { path });
    expect(opened.lines).toHaveLength(lines.length);
    expect(opened.bookChecks.summary.fail).toBe(0);
    const warnings = opened.bookChecks.results.filter((check) => check.result === "warn").map((check) => check.id);
    expect(warnings.sort()).toEqual(EXPECTED_WARNINGS[step]);
    const failing = opened.report.values.filter((entry) => entry.key.startsWith("check/") && entry.value !== "pass");
    expect(failing).toEqual([]);
  }, 120000);

  it("opens in the MCP server from the workbook written from it, with the same turnover and profit and no failing book check", async () => {
    const { book, lines } = stepOf(step);
    const product = productOf(book);
    const { zip, filename } = await savePackageZip(book, lines);
    const path = join(scratch, `${step}-${filename}`);
    writeFileSync(path, zip);
    const direct = await TOOLS.extract_book.handler(createSession(), { path: join(scratch, `${step}-diya-gl.zip`) });
    const fromWorkbook = await TOOLS.extract_book.handler(createSession(), { path });
    expect(fromWorkbook.bookChecks.summary.fail).toBe(0);
    expect(fromWorkbook.lines).toHaveLength(lines.length);
    for (const key of [TURNOVER[product], PROFIT[product]]) {
      expect(figure(fromWorkbook.report, key), key).toBe(figure(direct.report, key));
    }
  }, 120000);
});

describe("each company step opens on the closing figures of the step before", () => {
  const pairs = [
    ["l4", "l5"],
    ["l5", "l6"],
    ["l6", "l7"],
  ];

  it.each(pairs)("%s closes on the stock, debtors and creditors %s opens on", (before, after) => {
    const previous = stepOf(before).book;
    const next = stepOf(after).book;
    expect(next.stock.openingValue).toBe(previous.stock.closingValue);
    const invoices = (register, timing) =>
      (register || [])
        .filter((entry) => entry.timing === timing)
        .map(({ counterparty, invoice, amount }) => ({ counterparty, invoice, amount }));
    expect(invoices(next.debtors, "opening")).toEqual(invoices(previous.debtors, "closing"));
    expect(invoices(next.creditors, "opening")).toEqual(invoices(previous.creditors, "closing"));
  });

  it.each(pairs)("every fixed asset %s holds is brought into %s at its cost and tax written down value", (before, after) => {
    const previous = stepOf(before).book;
    const next = stepOf(after).book;
    const start = isoDay(next.documentInfo.periodCoveredStart);
    for (const asset of previous.fixedAssets.filter((entry) => !entry.disposedDate)) {
      const carried = next.fixedAssets.find((entry) => entry.assetID === asset.assetID);
      expect(carried, asset.assetID).toBeDefined();
      expect(carried.cost).toBe(asset.cost);
      expect(isoDay(carried.acquiredDate) < start).toBe(true);
    }
  });

  it.each(pairs)("%s closes its current account and till on the balances %s opens on", (before, after) => {
    const previous = stepOf(before);
    const next = stepOf(after).book;
    const period = {
      start: isoDay(previous.book.documentInfo.periodCoveredStart),
      end: isoDay(previous.book.documentInfo.periodCoveredEnd),
    };
    for (const account of ["current-account", "cash-account"]) {
      const closing =
        productOf(previous.book) === "ltd"
          ? figure(reportOf(previous), `section/trial-balance/final-${account === "current-account" ? "bank-current" : "cash"}-account`)
          : bankBalancesByMonth(previous.lines, account, period).at(-1).closing;
      expect(next.openingBalances.bankAccounts[account], account).toBeCloseTo(closing, 2);
    }
  });

  it.each([
    ["l5", "l6"],
    ["l6", "l7"],
  ])("%s closes on the retained profit %s opens on", (before, after) => {
    const previous = reportOf(stepOf(before));
    const next = stepOf(after).book;
    const opening = figure(previous, "section/opening-balance-sheet/retained-profit-and-loss-account") || 0;
    const retained = figure(previous, "section/published-p-l/retained-profit-for-the-year");
    expect(next.openingBalances.retainedEarnings).toBeCloseTo(opening + retained, 2);
  });
});

describe.each(["l6", "l7"])("cheese shop step %s, registered for VAT", (step) => {
  it("answers each VAT quarter through deriveVatReturn, the boxes agreeing with the workbook's", async () => {
    const { book, lines } = stepOf(step);
    const report = reportOf({ book, lines });
    for (const [index, periodEnd] of VAT_QUARTER_ENDS.entries()) {
      const answer = await deriveVatReturn(book, lines, { periodEnd });
      expect(answer.periodEnd).toBe(periodEnd);
      expect(answer.followsTaxCodes).toBe(true);
      const prefix = report.values
        .find((entry) => entry.key.startsWith(`section/vat-returns/q${index + 1}-period-ending-`))
        ?.key.split("-box-")[0];
      expect(figure(report, `${prefix}-box-1-vat-due-on-sales`)).toBeCloseTo(answer.boxes.box1, 2);
      expect(figure(report, `${prefix}-box-4-vat-reclaimed-on-purchases`)).toBeCloseTo(answer.boxes.box4, 2);
      expect(figure(report, `${prefix}-box-5-net-vat-due`)).toBeCloseTo(answer.boxes.box5, 2);
    }
  }, 120000);
});

describe("cheese shop step l7, directors, employees, plant and vehicles", () => {
  const { book, lines } = stepOf("l7");
  const report = reportOf({ book, lines });

  it("has two directors, one on the annual earnings period whose employee's NI falls in the bonus month", () => {
    const directors = book.employees.filter((employee) => employee.isDirector);
    expect(directors.map((employee) => employee.directorNIMethod).sort()).toEqual(["AL", "AN"]);
    const payDays = lines
      .filter((line) => line.sourceJournalID === "payroll" && line["diya-gl:employeeID"] === SECOND_DIRECTOR.employeeID)
      .map((line) => isoDay(line.postingDate));
    const slips = secondDirectorPayslips(payDays);
    const recorded = lines.filter(
      (line) => line.sourceJournalID === "payroll" && line["diya-gl:employeeID"] === SECOND_DIRECTOR.employeeID,
    );
    expect(recorded.map((line) => line["diya-gl:employeeNI"])).toEqual(slips.map((slip) => slip.employeeNI));
    const niMonths = recorded.filter((line) => line["diya-gl:employeeNI"] > 0).map((line) => isoDay(line.postingDate).slice(0, 7));
    expect(niMonths).toEqual([BONUS.month]);
    // Annual earnings period: 8% on the year's pay above 12,570, 15% on pay above 5,000.
    const pay = recorded.reduce((total, line) => total + line["diya-gl:grossPay"], 0);
    expect(recorded.reduce((total, line) => total + line["diya-gl:employeeNI"], 0)).toBeCloseTo((pay - 12570) * 0.08, 2);
    expect(recorded.reduce((total, line) => total + line["diya-gl:employerNI"], 0)).toBeCloseTo((pay - 5000) * 0.15, 2);
  });

  it("employs the shop assistant and claims the Employment Allowance on its first Employer Payment Summary", () => {
    expect(book.employees.filter((employee) => !employee.isDirector)).toHaveLength(1);
    expect(book.employerPaymentSummaries).toEqual([{ taxYear: "2026-27", taxMonth: 1, employmentAllowance: true }]);
  });

  it("claims the annual investment allowance on the plant, the shop fitting and the van, and the main rate on the pool the car is in", () => {
    expect(figure(report, "section/fixed-asset-note/additions")).toBe(4200 + 3000 + 7500 + 9500);
    // The old van's tax value was nil, so its 1,500 comes off the car's cost in the main pool.
    const poolAllowance = (9500 - 1500) * book.tax.capitalAllowances.mainRateWDA;
    expect(figure(report, "section/corporation-tax-working-sheet/less-capital-allowances")).toBeCloseTo(
      4200 + 3000 + 7500 + poolAllowance,
      2,
    );
  });

  it("sells the old van, not another asset, for a profit", () => {
    expect(book.fixedAssets.filter((asset) => asset.disposedDate).map((asset) => asset.assetID)).toEqual(["CS-VAN-1"]);
    expect(figure(report, "section/fixed-asset-note/disposals")).toBe(7500);
    expect(figure(report, "section/profit-loss-account/loss-on-disposal-of-assets")).toBe(-1500);
  });

  it("writes the van's sale on the van's own Schedule row, so the workbook reads back the van as the asset sold", async () => {
    const { zip, filename } = await savePackageZip(book, lines);
    const path = join(scratch, `l7-sold-${filename}`);
    writeFileSync(path, zip);
    const fromWorkbook = await TOOLS.extract_book.handler(createSession(), { path });
    const sold = fromWorkbook.book.fixedAssets.filter((asset) => asset.disposedDate);
    expect(sold.map(({ description, disposalProceeds }) => ({ description, disposalProceeds }))).toEqual([
      { description: "Used delivery van", disposalProceeds: 1500 },
    ]);
  }, 120000);

  it("reads each employee back from the written workbook under the employee ID the book gives", async () => {
    const { zip, filename } = await savePackageZip(book, lines);
    const path = join(scratch, `l7-employees-${filename}`);
    writeFileSync(path, zip);
    const fromWorkbook = await TOOLS.extract_book.handler(createSession(), { path });
    const ids = (employees) => employees.map(({ employeeID, name }) => ({ employeeID, name }));
    expect(ids(fromWorkbook.book.employees)).toEqual(ids(book.employees));
  }, 120000);

  it("reports the directors' car and van benefits on the P11D with Class 1A accrued at the year end", () => {
    const p11d = p11dReport(book, { taxYear: "2026-27" });
    expect(
      p11d.employees
        .map((employee) => employee.sections.map((section) => section.section))
        .flat()
        .sort(),
    ).toEqual(["F", "G"]);
    const class1A = lines.find((line) => line.documentReference === "JNL-ACC-002" && line.debitCreditCode === "C");
    expect(class1A.amount).toBeCloseTo(p11d.p11db.class1ADue, 2);
  });

  it("closes the director's loan account overdrawn, under 10,000 pounds, with the s455 charge on it", () => {
    const statement = directorsLoanStatement(book, lines, extractTaxDataFromBook(book, "ltd"));
    expect(statement.owedBy).toBe("directors");
    expect(statement.carriedForward).toBe(-3600);
    expect(statement.beneficialLoan.every((year) => !year.beneficial)).toBe(true);
    const tax = statement.s455.outstanding.reduce((total, advance) => total + advance.tax, 0);
    expect(tax).toBeCloseTo(3600 * 0.3575, 2);
  });

  it("accrues and prepays at the year end, each journal reversing on the next year's first day", () => {
    const journals = lines.filter((line) => line["diya-gl:reverseOn"]);
    expect(new Set(journals.map((line) => line.documentReference))).toEqual(new Set(["JNL-ACC-001", "JNL-ACC-002", "JNL-PRE-001"]));
    expect(journals.every((line) => isoDay(line["diya-gl:reverseOn"]) === "2027-04-01")).toBe(true);
    expect(figure(report, "section/published-balance-sheet/prepayments-and-accrued-income")).toBe(540);
  });

  it("names the overdrawn director's loan as owed by the directors", async () => {
    const opened = await TOOLS.extract_book.handler(createSession(), { path: join(scratch, "l7-diya-gl.zip") });
    const warning = opened.bookChecks.results.find((check) => check.id === "book-ltd-directors-loan-always-long-term");
    expect(warning.label).toContain("owed by the directors");
  }, 120000);
});

describe("cheese shop step l8, the delivery driver", () => {
  const driver = stepOf("l8");
  const company = stepOf("l7");
  const report = reportOf(driver);

  it("puts his van on the commercial block, which keeps the actual costs although the mileage claim beats the running costs", () => {
    expect(figure(report, "section/fixed-assets/new-asset-cost-commercial-block")).toBe(11400);
    expect(figure(report, "section/fixed-assets/total-annual-investment-allowance")).toBe(11400);
    expect(figure(report, "section/purchase-analysis/mileage-claimed-for-the-year")).toBeGreaterThan(
      figure(report, "section/purchase-analysis/vehicle-running-costs-for-the-year"),
    );
    expect(figure(report, "section/profit-loss-account/mileage-allowance")).toBe(0);
    expect(figure(report, "section/profit-loss-account/capital-allowances")).toBe(11400);
  });

  it("invoices the company weekly fees that equal L7's delivery lines, line for line, on the dates both books cover", () => {
    const from = [driver.book, company.book]
      .map((book) => isoDay(book.documentInfo.periodCoveredStart))
      .sort()
      .at(-1);
    const to = [driver.book, company.book].map((book) => isoDay(book.documentInfo.periodCoveredEnd)).sort()[0];
    const within = (line) => isoDay(line.postingDate) >= from && isoDay(line.postingDate) <= to;
    const shape = (line) => ({ postingDate: isoDay(line.postingDate), documentReference: line.documentReference, amount: line.amount });
    const fees = driver.lines.filter((line) => line.sourceJournalID === "sales" && line.detailComment === COMPANY.name);
    const deliveries = company.lines.filter((line) => line.sourceJournalID === "purchases" && line.accountMainID === "subcontractors");
    const feesShared = fees.filter(within).map(shape);
    expect(feesShared.length).toBeGreaterThan(50);
    expect(feesShared).toEqual(deliveries.filter(within).map(shape));
  });
});
