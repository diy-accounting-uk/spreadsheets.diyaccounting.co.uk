// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// p11d-report.test.js — the P11D figures and the P11D(b) Class 1A figures
// from the benefits in kind the employees register holds: the BrickWork Pro
// Company book with a car, medical insurance and a payment on the director's
// behalf in 2026-27, and medical insurance for the labourer.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { validateBook } from "../lib/diya-gl-schema.js";
import { stampV4 } from "../lib/diya-gl-v4.js";
import { p11dReport, taxYearOf, P11D_SECTIONS } from "../lib/p11d-report.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const loaded = loadDiyaGlData(resolve(ROOT, "examples", "brickwork-pro", "ltd-vat"));

const DIRECTOR_BENEFITS = [
  { taxYear: "2026-27", section: "F", description: "Company car", cost: 30000, cashEquivalent: 4800 },
  { taxYear: "2026-27", section: "I", description: "Private medical insurance", cost: 1200 },
  { taxYear: "2026-27", section: "B", description: "Home telephone bill", cost: 400, amountMadeGood: 100 },
  { taxYear: "2025-26", section: "I", description: "Private medical insurance", cost: 1100 },
];
const LABOURER_BENEFITS = [{ taxYear: "2026-27", section: "I", description: "Private medical insurance", cost: 600, amountMadeGood: 600 }];

const book = {
  ...loaded.book,
  employees: loaded.book.employees.map((employee) => ({
    ...employee,
    benefitsInKind: employee.employeeID === "EMP001" ? DIRECTOR_BENEFITS : LABOURER_BENEFITS,
  })),
};

describe("the tax year a day falls in", () => {
  it("starts on 6 April", () => {
    expect(["2026-04-05", "2026-04-06", "2027-04-05"].map(taxYearOf)).toEqual(["2025-26", "2026-27", "2026-27"]);
  });
});

describe("the book schema", () => {
  it("takes benefits in kind on an employee", () => {
    expect(validateBook(stampV4(book)).errors).toEqual([]);
  });

  it("refuses a benefit with neither a cost nor a cash equivalent, or in no P11D section", () => {
    const withBenefit = (benefit) => ({ ...book, employees: [{ ...book.employees[0], benefitsInKind: [benefit] }] });
    expect(validateBook(stampV4(withBenefit({ taxYear: "2026-27", section: "I", description: "x" }))).valid).toBe(false);
    expect(validateBook(stampV4(withBenefit({ taxYear: "2026-27", section: "Z", description: "x", cost: 1 }))).valid).toBe(false);
  });
});

describe("the P11D figures for 2026-27", () => {
  const report = p11dReport(book, { taxYear: "2026-27" });

  it("gives each employee's benefits by section, with the cash equivalent of each", () => {
    const director = report.employees.find((employee) => employee.employeeID === "EMP001");
    expect(director.sections.map(({ section, cashEquivalent }) => [section, cashEquivalent])).toEqual([
      ["B", 300],
      ["F", 4800],
      ["I", 1200],
    ]);
    expect(director).toMatchObject({ cashEquivalent: 6300, liableToClass1A: 6000, isDirector: true });
  });

  it("takes the year's benefits only", () => {
    const director = report.employees.find((employee) => employee.employeeID === "EMP001");
    expect(director.sections.find((section) => section.section === "I").items.map((item) => item.cashEquivalent)).toEqual([1200]);
  });

  it("counts a benefit made good in full as nil", () => {
    const labourer = report.employees.find((employee) => employee.employeeID === "EMP002");
    expect(labourer).toMatchObject({ cashEquivalent: 0, liableToClass1A: 0 });
  });

  it("charges Class 1A at the secondary Class 1 rate on the benefits liable to it", () => {
    expect(report.p11db).toEqual({
      liableToClass1A: 6000,
      class1ARate: 0.15,
      class1ADue: 900,
      formsDueDay: "2027-07-06",
      class1APaymentDueDay: "2027-07-22",
    });
  });

  it("follows a benefit's own Class 1A statement over its section's", () => {
    const stated = { ...book, employees: [{ ...book.employees[0], benefitsInKind: [{ ...DIRECTOR_BENEFITS[2], class1A: true }] }] };
    expect(p11dReport(stated, { taxYear: "2026-27" }).p11db.liableToClass1A).toBe(300);
  });

  it("names what the book does not hold", () => {
    expect(report.gaps).toEqual(["employer PAYE reference", "National Insurance number of Mike Brown, Tom Davies"]);
  });

  it("has a title for every section the schema allows", () => {
    expect(Object.keys(P11D_SECTIONS)).toEqual(["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M", "N"]);
  });
});

describe("the tax years either side", () => {
  it("defaults to the tax year the book's period ends in", () => {
    expect(p11dReport(book).taxYear).toBe("2025-26");
    expect(p11dReport(book).employees[0].cashEquivalent).toBe(1100);
  });

  it("reports 2027-28 benefits through payroll, with no P11D", () => {
    expect(p11dReport(book, { taxYear: "2027-28" })).toMatchObject({ reportedThroughPayroll: true, employees: [], p11db: null });
  });
});
