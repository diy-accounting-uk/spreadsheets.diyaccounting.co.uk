// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// employee-identity.test.js — the employee identity fields of the employees
// register (National Insurance number, date of birth, address, gender) and
// the warning that an employee paid through RTI has them, proved on the
// Company example book with test values only.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData, extractTaxDataFromBook } from "../lib/diya-gl-loader.js";
import { validateBook } from "../lib/diya-gl-schema.js";
import { runBookChecks } from "../lib/book-checks.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd"));
const taxData = extractTaxDataFromBook(book, "ltd");

const IDENTITY = {
  nationalInsuranceNumber: "AB123456C",
  dateOfBirth: "1990-01-01",
  address: { lines: ["1 Test Street", "Testtown"], postcode: "SW1A 1AA" },
  gender: "F",
};

const identified = { ...book, employees: book.employees.map((employee) => ({ ...employee, ...IDENTITY })) };
const withFirst = (fields) => ({ ...identified, employees: [{ ...identified.employees[0], ...fields }, ...identified.employees.slice(1)] });

describe("the employee identity fields", () => {
  it("validate on every employee of the register", () => {
    expect(validateBook(identified)).toEqual({ valid: true, errors: [] });
  });

  it("leave a register without them valid", () => {
    expect(validateBook(book)).toEqual({ valid: true, errors: [] });
  });

  it("refuse a malformed National Insurance number", () => {
    for (const nino of [
      "AB 12 34 56 C",
      "ab123456c",
      "AB123456E",
      "AB12345C",
      "QQ123456C",
      "DA123456A",
      "AO123456A",
      "GB123456A",
      "ZZ123456A",
      "NT123456A",
    ]) {
      expect(validateBook(withFirst({ nationalInsuranceNumber: nino })).valid, nino).toBe(false);
    }
  });

  it("refuse a malformed date of birth, address or gender", () => {
    expect(validateBook(withFirst({ dateOfBirth: "01/01/1990" })).valid).toBe(false);
    expect(validateBook(withFirst({ address: { lines: [] } })).valid).toBe(false);
    expect(validateBook(withFirst({ address: { lines: ["1 Test Street", "a", "b", "c", "d"] } })).valid).toBe(false);
    expect(validateBook(withFirst({ address: { lines: ["1 Test Street"], postcode: "sw1a1aa" } })).valid).toBe(false);
    expect(validateBook(withFirst({ gender: "X" })).valid).toBe(false);
  });
});

describe("the warning that an employee paid through RTI has the identity an FPS reports", () => {
  const warningOf = (someBook, someLines) => runBookChecks({ book: someBook, lines: someLines, taxData }).results;
  const result = (results) => results.find((entry) => entry.id === "book-employee-identity-for-rti");
  // Alice Johnson's (EMP001) April payslip, reported through RTI in tax month 1.
  const reported = lines.map((line) => (line.entryNumber === "TXN-0074" ? { ...line, "diya-gl:taxMonth": 1 } : line));

  it("passes on payslips kept without a tax period, which were not reported through RTI", () => {
    expect(result(warningOf(book, lines)).result).toBe("pass");
  });

  it("passes when the employee paid through RTI has every identity field", () => {
    expect(result(warningOf(identified, reported)).result).toBe("pass");
  });

  it("warns, naming the employee and what is missing, when one field is taken away, and nothing else changes", () => {
    const { nationalInsuranceNumber, ...withoutNino } = identified.employees[0];
    expect(nationalInsuranceNumber).toBe("AB123456C");
    const corrupted = { ...identified, employees: [withoutNino, ...identified.employees.slice(1)] };
    const before = warningOf(identified, reported);
    const after = warningOf(corrupted, reported);
    const flipped = after.filter((entry) => entry.result !== before.find((other) => other.id === entry.id).result).map((entry) => entry.id);
    expect(flipped).toEqual(["book-employee-identity-for-rti"]);
    expect(result(after).offenders).toEqual([
      { employeeID: "EMP001", name: "Alice Johnson", entryNumber: "TXN-0074", missing: ["National Insurance number"] },
    ]);
    expect(result(after).consequence).toMatch(/^Alice Johnson has no National Insurance number\./);
  });

  it("names every missing field of an employee paid through RTI with no identity", () => {
    expect(result(warningOf(book, reported)).offenders).toEqual([
      {
        employeeID: "EMP001",
        name: "Alice Johnson",
        entryNumber: "TXN-0074",
        missing: ["National Insurance number", "date of birth", "address", "gender"],
      },
    ]);
  });
});
