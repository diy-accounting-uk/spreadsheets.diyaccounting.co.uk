// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// A Company's payslips split between directors and employees by each
// payslip's own employee. The Payslips month tab gives each employee one line,
// whose name and director flag come from the Employee sheet block at the same
// position, so a second payslip for an employee in a month joins that
// employee's line and moves nobody else's pay.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData, diyaGlToScenario, extractTaxDataFromBook } from "../lib/diya-gl-loader.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { addPayrollLine } from "../lib/diya-gl-edits.js";
import { changePayrollLine } from "../lib/diya-gl-edits-ltd.js";
import { cellWrites } from "../products/ltd/writes.js";
import { WAGES_INTERFACE_DIRECTOR_FIRST_ROW, WAGES_INTERFACE_EMPLOYEE_FIRST_ROW } from "../products/ltd/reads.js";
import { monthlyPayrollBlockRow } from "../lib/payslips-layout.js";
import { payslipLineOf, payslipLines } from "../lib/product-sheets/payslips.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "brickwork-pro-payroll", "ltd"));

const run = (bookLines, theBook = book) =>
  calculateFromDiyaGl(theBook, bookLines, "ltd", extractTaxDataFromBook(theBook, "ltd"), diyaGlToScenario(theBook, bookLines, "ltd"));

const aprilPayslip = lines.find(
  (line) => line.sourceJournalID === "payroll" && line["diya-gl:employeeID"] === "EMP002" && line.postingDate.startsWith("2025-04"),
);
const secondAprilPayslip = {
  ...aprilPayslip,
  // Sorts ahead of the director's April payslip, so the month lists it first.
  "entryNumber": "TXN-0019Z",
  "documentReference": "PAY-EMP002-2025-04-B",
  "amount": 500,
  "diya-gl:grossPay": 500,
  "diya-gl:incomeTax": 0,
  "diya-gl:employeeNI": 0,
  "diya-gl:employerNI": 0,
};
for (const field of ["diya-gl:netPay", "diya-gl:studentLoan", "diya-gl:pensionEmployee", "diya-gl:pensionEmployer"]) {
  delete secondAprilPayslip[field];
}

const withSecond = addPayrollLine(book, lines, { line: secondAprilPayslip });
const before = run(lines);
const after = run(withSecond);
const reversed = run([...withSecond].reverse());

const directorRows = (results) =>
  Object.fromEntries(
    Object.entries(results.WagesInterface).filter(([cell]) => {
      const row = Number(cell.replace(/^[A-Z]+/, ""));
      return row >= WAGES_INTERFACE_DIRECTOR_FIRST_ROW && row < WAGES_INTERFACE_DIRECTOR_FIRST_ROW + 12;
    }),
  );

describe("a second payslip for one employee in a month", () => {
  it("adds its gross to the employees' wages and leaves the directors' as they were", () => {
    expect(after["MnthP&L"].B18).toBeCloseTo(before["MnthP&L"].B18 + 500, 2);
    expect(after["MnthP&L"].B19).toBe(12576);
    expect(before["MnthP&L"].B19).toBe(12576);
  });

  it("leaves the WagesInterface director rows and the directors' emoluments unchanged", () => {
    expect(directorRows(after)).toEqual(directorRows(before));
    expect(after.PubNotes.D35).toBe(before.PubNotes.D35);
  });

  it("puts April's employees' gross at £3,100.00 and directors' at £1,048.00", () => {
    expect(after.WagesInterface[`C${WAGES_INTERFACE_EMPLOYEE_FIRST_ROW}`]).toBeCloseTo(3100, 2);
    expect(after.WagesInterface[`C${WAGES_INTERFACE_DIRECTOR_FIRST_ROW}`]).toBeCloseTo(1048, 2);
  });

  it("gives the same figures with the book's lines in reverse order", () => {
    expect(reversed["MnthP&L"].B18).toBeCloseTo(after["MnthP&L"].B18, 2);
    expect(reversed["MnthP&L"].B19).toBe(after["MnthP&L"].B19);
    expect(directorRows(reversed)).toEqual(directorRows(after));
    expect(reversed.PubNotes.D35).toBe(after.PubNotes.D35);
  });

  it("writes both payslips onto the employee's own line of the April tab", () => {
    for (const bookLines of [withSecond, [...withSecond].reverse()]) {
      const scenario = diyaGlToScenario(book, bookLines, "ltd");
      const apr = cellWrites(scenario, 2025, 3)["Payslips.xlsx"].Apr;
      const blockRow = monthlyPayrollBlockRow(0);
      expect(apr[`F${blockRow + 3}`]).toBe("Mike Brown");
      expect(apr[`M${blockRow + 3}`]).toBe(1048);
      expect(apr[`F${blockRow + 4}`]).toBe("Tom Davies");
      expect(apr[`M${blockRow + 4}`]).toBeCloseTo(3100, 2);
      expect(apr[`F${blockRow + 5}`]).toBeUndefined();
    }
  });
});

describe("the month tab's employee lines", () => {
  const employees = [
    { employeeID: "E1", name: "Ann Director", isDirector: true },
    { employeeID: "E2", name: "Bob Staff", isDirector: false },
  ];

  it("place a payslip by its employee, whatever order the month lists them in", () => {
    const placed = payslipLines(employees, [
      { employeeID: "E2", name: "Bob Staff", date: "2025-04-28", grossPay: 100 },
      { employeeID: "E1", name: "Ann Director", date: "2025-04-28", grossPay: 200 },
    ]);
    expect(placed[0].entry.grossPay).toBe(200);
    expect(placed[1].entry.grossPay).toBe(100);
  });

  it("find a payslip with no id by its employee's name, as a book read from a package carries it", () => {
    const placed = payslipLines(employees, [{ employeeID: "", name: "Bob Staff", date: "2025-04-28", grossPay: 100 }]);
    expect(placed[1].entry.grossPay).toBe(100);
    expect(placed[0]).toBeUndefined();
  });

  it("leave off the tab a payslip that names no employee of the book, which an add refuses", () => {
    const nobody = { employeeID: "E9", name: "Cy Nobody", date: "2025-04-28", grossPay: 1 };
    expect(payslipLines(employees, [nobody]).every((line) => line === undefined)).toBe(true);
    expect(() => payslipLineOf(employees, nobody)).toThrow("The payslip for Cy Nobody in April 2025 names no employee the book declares");
  });
});

describe("a payslip for an employee the month tab has no line for", () => {
  const sixEmployees = {
    ...book,
    employees: [
      ...book.employees,
      ...[3, 4, 5, 6].map((n) => ({ ...book.employees[1], employeeID: `EMP00${n}`, name: `Extra Person${n}`, niNumber: undefined })),
    ],
  };
  const sixth = { ...secondAprilPayslip, "entryNumber": "TXN-9002", "detailComment": "Extra Person6", "diya-gl:employeeID": "EMP006" };

  it("is refused on the add, naming the employee and the month", () => {
    expect(() => addPayrollLine(sixEmployees, lines, { line: sixth })).toThrow(
      "The Payslips workbook has no line for Extra Person6 in April 2025: each month tab holds the first 5 employees",
    );
  });

  it("is refused when a payslip moves to that employee", () => {
    expect(() => changePayrollLine(sixEmployees, lines, { entryNumber: aprilPayslip.entryNumber, employeeID: "EMP006" })).toThrow(
      "The Payslips workbook has no line for Extra Person6 in April 2025",
    );
  });

  it("is accepted for the fifth employee", () => {
    const fifth = { ...sixth, "entryNumber": "TXN-9003", "detailComment": "Extra Person5", "diya-gl:employeeID": "EMP005" };
    expect(addPayrollLine(sixEmployees, lines, { line: fifth })).toHaveLength(lines.length + 1);
  });
});
