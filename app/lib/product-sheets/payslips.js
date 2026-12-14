// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { toExcelSerial } from "../spreadsheet-runner.js";
import { parseDate } from "../scenario-loader.js";
import {
  PAYE_SCHEDULE_FIRST_ROW,
  PAYE_SCHEDULE_MONTH_TABS,
  PAYSLIPS_EMPLOYEE_BASE_ROWS,
  PAYSLIPS_EMPLOYEE_LEAVING_DATE_OFFSET,
  PAYSLIPS_EMPLOYEE_START_DATE_OFFSET,
  PAYSLIPS_ENTRY_COLUMNS,
  PAYSLIPS_SMALL_EMPLOYERS_RELIEF_CELL,
  payeTaxMonthDates,
  payslipsMonthEntryRows,
  payslipsStartDate,
  payslipsWagesPaidCell,
} from "../payslips-layout.js";
import { payrollYear } from "../payroll-year.js";

// Payslips.xlsx Jul (sheet5.xml) and Aug (sheet6.xml) shipped with 35 dead
// #REF! cells: Jul!F11:F15 lost the weekly-block pay-date reference
// (Employee!F$24/F$26 compared against E$9), Jul!T41 carried a stray
// formula where every other month has a literal 0, and Aug!H11:M15 (K only
// on rows 12-15) lost the previous month's row-41 brought-forward
// reference. additionalReads never read either tab directly -- only the
// Payment/Admin aggregates -- so none of it ever surfaced. Every fixture's
// employees pay monthly, so the weekly-block gate (Employee!D$28 etc = "m")
// and the carry-forward gate (Aug!T$9 = "Y") are never true: both blocks
// always resolve to their blank/nil branch regardless of what the broken
// formula pointed at, which is exactly why the #REF!s shipped unnoticed.
export const PAYSLIPS_WEEKLY_ROWS = [11, 12, 13, 14, 15];
export const PAYSLIPS_JUL_DEAD_CELLS = [...PAYSLIPS_WEEKLY_ROWS.map((row) => `F${row}`), "T41"];
export const PAYSLIPS_AUG_BROUGHT_FORWARD_CELLS = PAYSLIPS_WEEKLY_ROWS.flatMap((row) => {
  const cells = ["H", "I", "J", "L", "M"].map((col) => `${col}${row}`);
  if (row >= 12) cells.push(`K${row}`);
  return cells;
});

// The cells Payslips.xlsx cellWrites populates for a month's payroll, one
// employee a row down the month's own monthly block, plus the wages-paid date
// the block is dated from.
export const payslipsMonthEntryCells = (monthIndex) => [
  payslipsWagesPaidCell(monthIndex),
  ...payslipsMonthEntryRows(monthIndex).flatMap((row) => Object.values(PAYSLIPS_ENTRY_COLUMNS).map((col) => `${col}${row}`)),
];

// The Employee sheet of Payslips.xlsx: the business details and up to five
// employee blocks. payrollStart is the payroll year the package's calendar runs
// on, payrollOpened the date the payroll record opened.
export function writePayslipsEmployee(scenario, { payrollStart, payrollOpened, shiftDate }) {
  // Employee blocks start at rows 13, 39, 65, 91, 117 (26-row intervals)
  const EMP_BASE_ROWS = PAYSLIPS_EMPLOYEE_BASE_ROWS;
  const emp = {};

  // Business details in Payslips Employee sheet
  const biz = scenario.business || {};
  if (biz.name) emp.D5 = biz.name;
  if (biz.address) emp.D6 = biz.address;
  if (biz.town) emp.D7 = biz.town;
  if (biz.postcode) emp.D9 = biz.postcode;
  // Small Employers' Relief, which sets the share of statutory pay each month
  // tab recovers (109% with it, 92% without).
  if (scenario.small_employers_relief !== undefined)
    emp[PAYSLIPS_SMALL_EMPLOYERS_RELIEF_CELL] = scenario.small_employers_relief ? "Y" : "N";

  for (let i = 0; i < Math.min(scenario.employees.length, 5); i++) {
    const e = scenario.employees[i];
    const base = EMP_BASE_ROWS[i];
    if (e.name) {
      const parts = e.name.split(" ");
      emp[`D${base + 2}`] = parts.slice(-1)[0]; // surname
      emp[`D${base + 3}`] = parts.slice(0, -1).join(" "); // forename(s)
    }
    if (e.niNumber) emp[`M${base + 2}`] = e.niNumber;
    // The date the employee joined, read against the payroll year this
    // package's calendar runs on. Without it the employee's line on every
    // month tab stays blank and the printed payslip prints no figures.
    if (e.startDate && payrollStart) {
      const joined = parseDate(e.startDate);
      const onSheet = payslipsStartDate(joined, payrollOpened, shiftDate(joined), payrollStart);
      emp[`D${base + PAYSLIPS_EMPLOYEE_START_DATE_OFFSET}`] = toExcelSerial(
        onSheet.getUTCFullYear(),
        onSheet.getUTCMonth() + 1,
        onSheet.getUTCDate(),
      );
    }
    // The last day of employment, in the package's frame. The month tabs end
    // the employee's run at the payroll month it falls in.
    if (e.leavingDate && payrollStart) {
      const left = shiftDate(parseDate(e.leavingDate));
      emp[`D${base + PAYSLIPS_EMPLOYEE_LEAVING_DATE_OFFSET}`] = toExcelSerial(
        left.getUTCFullYear(),
        left.getUTCMonth() + 1,
        left.getUTCDate(),
      );
    }
    emp[`D${base + 15}`] = e.payFrequency === "weekly" ? "W" : "M";
    // The payroll number, not the scenario's own employee id. The printed
    // payslip adds this cell to its block's start row to find the
    // employee's line on the month tab, so a name in it takes the whole
    // page's arithmetic with it.
    emp[`D${base + 16}`] = i + 1;
    emp[`D${base + 17}`] = e.isDirector ? "D" : e.niCategory || "A";
  }
  return emp;
}

const dayOfMonth = (day) =>
  day + (day % 10 === 1 && day !== 11 ? "st" : day % 10 === 2 && day !== 12 ? "nd" : day % 10 === 3 && day !== 13 ? "rd" : "th");

// The PAYE remittance schedule: one row per tax month, each with the month it
// ends and the day the payment falls due.
export function checkPayeSchedule({ check, num }, paymentSchedule, payrollYearOpens) {
  if (paymentSchedule && payrollYearOpens) {
    const asSerial = (day) => toExcelSerial(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate());
    const dueDay = payrollYear(payrollYearOpens.getUTCFullYear()).paye.due_day;
    PAYE_SCHEDULE_MONTH_TABS.forEach((tab, taxMonth) => {
      const row = PAYE_SCHEDULE_FIRST_ROW + taxMonth;
      const { ends, due } = payeTaxMonthDates(payrollYearOpens, taxMonth, dueDay);
      check(
        `Payslips!Payment B${row} tax month ${taxMonth + 1} ends on the last day of ${tab}`,
        num(paymentSchedule[`B${row}`]),
        asSerial(ends),
        0,
      );
      check(
        `Payslips!Payment C${row} tax month ${taxMonth + 1} is due on the ${dayOfMonth(dueDay)} after it`,
        num(paymentSchedule[`C${row}`]),
        asSerial(due),
        0,
      );
    });
  }
}

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

// A payslip's employee: the one its employeeID names, or on a book read back
// from a package, whose payroll lines carry no id, the one it names.
function employeePositionOf(employees, entry) {
  return entry.employeeID
    ? employees.findIndex((employee) => employee.employeeID === entry.employeeID)
    : employees.findIndex((employee) => employee.name === entry.name);
}

/**
 * Whether a payslip belongs to a director, from the payslip's own employee.
 * @param {Array} employees - the book's employees, in Employee sheet order
 * @param {Object} entry - a scenario payroll entry
 * @returns {boolean}
 */
export function isDirectorsPayslip(employees, entry) {
  return employees[employeePositionOf(employees, entry)]?.isDirector === true;
}

/**
 * The month tab line a payslip lands on: its employee's position on the
 * Employee sheet, whose block the line's formulas read the name and the
 * director flag from. Refuses a payslip whose employee has no line.
 * @param {Array} employees - the book's employees, in Employee sheet order
 * @param {Object} entry - a scenario payroll entry
 * @returns {number} 0 to 4
 */
export function payslipLineOf(employees, entry) {
  const position = employeePositionOf(employees, entry);
  const who = entry.name || entry.employeeID;
  const date = parseDate(entry.date);
  const month = `${MONTH_NAMES[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
  if (position < 0) throw new Error(`The payslip for ${who} in ${month} names no employee the book declares`);
  if (position >= PAYSLIPS_EMPLOYEE_BASE_ROWS.length) {
    throw new Error(
      `The Payslips workbook has no line for ${who} in ${month}: each month tab holds the first ${PAYSLIPS_EMPLOYEE_BASE_ROWS.length} employees`,
    );
  }
  return position;
}

const SUMMED_PAYSLIP_FIELDS = [
  "grossPay",
  "incomeTax",
  "employeeNI",
  "employerNI",
  "netPay",
  "studentLoan",
  "otherDeductions",
  "statutoryPay",
  "pensionEmployer",
  "class1ANI",
];

/**
 * A month's payslips on the month tab's employee lines, one slot per line:
 * each payslip on its own employee's line, and two payslips of one employee
 * summed onto that line. A payslip whose employee has no line stays off the
 * tab: the book check book-ltd-payroll-line-names-employee reports one that
 * names no declared employee, and addPayrollLine refuses one past the fifth.
 * @param {Array} employees - the book's employees, in Employee sheet order
 * @param {Array} entries - a month's scenario payroll entries
 * @returns {Array<{entry: Object, entries: Array}|undefined>} the line's
 *   payslip, and the payslips it sums
 */
export function payslipLines(employees, entries) {
  const lines = new Array(PAYSLIPS_EMPLOYEE_BASE_ROWS.length).fill(undefined);
  for (const entry of entries) {
    const position = employeePositionOf(employees, entry);
    if (position < 0 || position >= lines.length) continue;
    const held = lines[position];
    if (!held) {
      lines[position] = { entry, entries: [entry] };
      continue;
    }
    const summed = { ...held.entry };
    for (const field of SUMMED_PAYSLIP_FIELDS) {
      if (entry[field] !== undefined) summed[field] = (summed[field] || 0) + entry[field];
    }
    summed.statutoryPayKind = held.entry.statutoryPayKind || entry.statutoryPayKind;
    summed.reference = [...new Set([held.entry.reference, entry.reference].filter(Boolean))].join(", ") || undefined;
    lines[position] = { entry: summed, entries: [...held.entries, entry] };
  }
  return lines;
}

/**
 * The student and postgraduate loans a month's payslips deduct, which the
 * PAYE schedule adds to what HMRC is paid.
 * @param {Array} entries - a month's scenario payroll entries
 * @returns {number}
 */
export function loansOf(entries) {
  return entries.reduce((total, entry) => total + (entry.studentLoan || 0), 0);
}

/**
 * The statutory pay a month's payslips recover from HMRC: every kind but SSP,
 * at the payroll year's rate (statutoryPayRecoveryRate in payroll-year.js).
 * The rate is asked for only when the month paid some, so a month without
 * statutory pay needs no payroll year.
 * @param {Array} entries - a month's scenario payroll entries
 * @param {(entries: Array) => number} rateOf - gives the share recovered
 * @returns {number}
 */
export function statutoryPayRecoveredOf(entries, rateOf) {
  const recoverable = entries.reduce(
    (total, entry) => total + (entry.statutoryPayKind && entry.statutoryPayKind !== "SSP" ? entry.statutoryPay : 0),
    0,
  );
  return recoverable === 0 ? 0 : recoverable * rateOf(entries);
}
