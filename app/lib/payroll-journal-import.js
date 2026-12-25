// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// payroll-journal-import.js — A payroll provider's journal or summary CSV
// read into a book's payroll lines. One row of the file is one employee's
// pay for one period: gross pay, the deductions and net pay, as the payroll
// software worked them out. Nothing here works out tax or National
// Insurance, and nothing is filed.
//
// The columns are found by a preset per provider (the data file
// payroll-journal-presets.json, which anyone can add to), or else by the
// usual heading words. Every row passes the net pay check before any line
// is added: gross pay less every deduction the employee bears equals the
// net pay the file states, to the penny. The lines that pass are added
// proposed, so no total counts them until the person confirms them, and
// each carries the journal it came from. Nothing here reads or writes a
// file.

import presetData from "../data/payroll-journal-presets.json" with { type: "json" };
import { accountOfLongCode, chartOfBook, isOnChart } from "./account-codes.js";
import { csvRows, parseStatementAmount, parseStatementDate } from "./statement-import.js";
import { addPayrollLine } from "./diya-gl-edits.js";
import { refuseLockedLine } from "./diya-gl-filings.js";
import { taxMonthOf } from "./paye-report.js";
import { UnknownAccountError } from "./unknown-account.js";

export const PAYROLL_JOURNAL_FIELD = "diya-gl:payrollJournal";

/** The payroll provider presets, one per provider's journal or summary export. */
export const PAYROLL_JOURNAL_PRESETS = presetData.presets;

// The figures a row carries, each a payroll line field of the same name.
const DEDUCTIONS = ["incomeTax", "employeeNI", "studentLoan", "postgraduateLoan", "pensionEmployee", "otherDeductions"];
const FIGURES = ["grossPay", ...DEDUCTIONS, "employerNI", "pensionEmployer", "netPay"];
// The figures a payroll line carries only when the row holds them.
const OPTIONAL_FIGURES = ["studentLoan", "postgraduateLoan", "pensionEmployee", "pensionEmployer", "otherDeductions"];
const IDENTIFIERS = ["employeeID", "niNumber", "employee"];

// The usual heading words for a file no preset fits.
const HEADER_WORDS = {
  employeeID: ["employee id", "employee number", "employee no", "employee ref", "employee reference", "works number", "payroll id"],
  employee: ["employee", "employee name", "name"],
  niNumber: ["ni number", "nino", "national insurance number"],
  payDate: ["pay date", "payment date", "date paid", "date"],
  taxMonth: ["tax month", "tax period", "period"],
  grossPay: ["gross pay", "gross", "total gross pay", "gross earnings", "total earnings"],
  incomeTax: ["paye", "tax", "income tax", "paye tax", "tax deducted"],
  employeeNI: ["employee ni", "ee ni", "employee nic", "employee nics", "employees ni"],
  employerNI: ["employer ni", "er ni", "employer nic", "employer nics", "employers ni"],
  studentLoan: ["student loan", "student loan deduction", "student loan deductions"],
  postgraduateLoan: ["postgraduate loan", "pg loan", "postgraduate loan deductions"],
  pensionEmployee: ["employee pension", "pension (ee)", "ee pension", "pension employee"],
  pensionEmployer: ["employer pension", "pension (er)", "er pension", "pension employer"],
  otherDeductions: ["other deductions"],
  netPay: ["net pay", "nett pay", "take home pay", "total net pay"],
  taxCode: ["tax code"],
  niCategory: ["ni category", "ni letter", "ni category letter"],
};

const normal = (cell) =>
  String(cell ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
const pounds = (pence) => pence / 100;
const money = (pence) =>
  `${pence < 0 ? "-" : ""}£${(Math.abs(pence) / 100).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * A preset by its id.
 * @param {string} id
 * @returns {Object|undefined}
 */
export function payrollJournalPreset(id) {
  return PAYROLL_JOURNAL_PRESETS.find((preset) => preset.id === id);
}

function delimiterOf(text) {
  const firstLines = String(text).split(/\r?\n/).slice(0, 30).join("\n");
  return [",", ";", "\t"].map((d) => [d, firstLines.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
}

// Each role's column in a heading row, by the headings a role accepts; a
// column serves one role only.
function columnsOf(row, headingsByRole) {
  const cells = row.map(normal);
  const columns = {};
  const taken = new Set();
  for (const [role, headings] of Object.entries(headingsByRole)) {
    const accepted = headings.map(normal);
    const index = cells.findIndex((cell, i) => !taken.has(i) && accepted.includes(cell));
    if (index >= 0) {
      columns[role] = index;
      taken.add(index);
    }
  }
  return columns;
}

const readable = (columns) =>
  columns.grossPay !== undefined && columns.netPay !== undefined && IDENTIFIERS.some((role) => columns[role] !== undefined);

// The heading row and its columns: by the named preset, or by the preset
// that finds the most columns, or by the usual heading words. Presets that
// find the same columns cannot tell the provider apart, so the file is
// recorded as generic.
function headingOf(rows, presetID) {
  const candidates = presetID ? [payrollJournalPreset(presetID)] : PAYROLL_JOURNAL_PRESETS;
  if (presetID && !candidates[0]) {
    throw new Error(
      `"${presetID}" is not a payroll journal preset. The presets are: ${PAYROLL_JOURNAL_PRESETS.map((p) => p.id).join(", ")}`,
    );
  }
  let best;
  for (let index = 0; index < Math.min(rows.length, 20); index++) {
    for (const preset of candidates) {
      const columns = columnsOf(rows[index], preset.columns);
      if (!readable(columns)) continue;
      const found = Object.keys(columns).length;
      if (!best || found > Object.keys(best.columns).length) best = { index, columns, provider: preset.id };
      else if (found === Object.keys(best.columns).length && JSON.stringify(columns) === JSON.stringify(best.columns)) {
        best = { ...best, provider: "generic" };
      }
    }
    if (best) return best;
    if (!presetID) {
      const columns = columnsOf(rows[index], HEADER_WORDS);
      if (readable(columns)) return { index, columns, provider: "generic" };
    }
  }
  const named = presetID
    ? `the ${payrollJournalPreset(presetID).name} preset's headings`
    : "a preset's headings or the usual heading words";
  throw new Error(`No heading row in the file matches ${named}: a payroll journal needs an employee, gross pay and net pay`);
}

/**
 * A payroll journal or summary CSV read into rows: one employee's figures
 * for one period each, in pence. A row with no employee (a totals row) is
 * left out.
 * @param {string} text
 * @param {{preset?: string}} [options]
 * @returns {{provider: string, columns: Object, rows: Array<Object>}}
 */
export function parsePayrollJournal(text, { preset } = {}) {
  const rows = csvRows(text, delimiterOf(text));
  const heading = headingOf(rows, preset);
  const { columns } = heading;
  const cell = (row, role) => (columns[role] === undefined ? "" : String(row[columns[role]] ?? "").trim());
  const read = [];
  for (let index = heading.index + 1; index < rows.length; index++) {
    const row = rows[index];
    const identity = Object.fromEntries(IDENTIFIERS.map((role) => [role, cell(row, role)]));
    if (IDENTIFIERS.every((role) => identity[role] === "") || /^(grand )?totals?$/i.test(identity.employee || identity.employeeID))
      continue;
    const figures = {};
    const unreadable = [];
    for (const role of FIGURES) {
      const text = cell(row, role);
      if (text === "") continue;
      const pence = parseStatementAmount(text);
      if (pence === null) unreadable.push(`${role} "${text}"`);
      else figures[role] = pence;
    }
    const payDateText = cell(row, "payDate");
    read.push({
      row: index + 1,
      ...Object.fromEntries(Object.entries(identity).filter(([, value]) => value !== "")),
      ...(payDateText && { payDate: parseStatementDate(payDateText) ?? payDateText }),
      ...(cell(row, "taxMonth") && { taxMonth: Number(cell(row, "taxMonth")) }),
      ...(cell(row, "taxCode") && { taxCode: cell(row, "taxCode") }),
      ...(cell(row, "niCategory") && { niCategory: cell(row, "niCategory").toUpperCase() }),
      figures,
      ...(unreadable.length > 0 && { unreadable }),
    });
  }
  return { provider: heading.provider, columns, rows: read };
}

/**
 * The net pay check: for each row, gross pay less income tax, employee NI,
 * the student and postgraduate loans, the employee's pension and other
 * deductions equals the net pay the row states, to the penny.
 * @param {Array<Object>} rows - parsePayrollJournal's rows
 * @returns {{state: "agrees"|"differs", rows: Array<Object>, message: string}}
 */
export function payrollNetPayCheck(rows) {
  const checked = rows.map((row) => {
    const gross = row.figures.grossPay ?? 0;
    const deductions = DEDUCTIONS.reduce((total, role) => total + (row.figures[role] ?? 0), 0);
    const expected = gross - deductions;
    const stated = row.figures.netPay;
    const agrees = stated !== undefined && stated === expected && row.figures.grossPay !== undefined;
    return {
      row: row.row,
      employee: row.employee ?? row.employeeID ?? row.niNumber,
      ...(row.payDate && { payDate: row.payDate }),
      grossPay: pounds(gross),
      deductions: pounds(deductions),
      expectedNetPay: pounds(expected),
      ...(stated !== undefined && { netPay: pounds(stated) }),
      ...(stated !== undefined && { difference: pounds(stated - expected) }),
      agrees,
    };
  });
  const differing = checked.filter((one) => !one.agrees);
  return {
    state: differing.length === 0 ? "agrees" : "differs",
    rows: checked,
    message:
      differing.length === 0
        ? `Gross pay less deductions equals net pay on all ${checked.length} rows.`
        : differing
            .map((one) =>
              one.netPay === undefined
                ? `Row ${one.row} (${one.employee}) gives no net pay or no gross pay.`
                : `Row ${one.row} (${one.employee}): gross pay ${money(one.grossPay * 100)} less deductions ${money(one.deductions * 100)} is ${money(one.expectedNetPay * 100)}, but the file gives net pay of ${money(one.netPay * 100)}.`,
            )
            .join(" "),
  };
}

// The register entry a row names: by employee ID, then National Insurance
// number, then name.
function employeeOf(book, row) {
  const employees = book?.employees || [];
  const squash = (text) => normal(text).replace(/\s/g, "");
  return (
    (row.employeeID && employees.find((one) => normal(one.employeeID) === normal(row.employeeID))) ||
    (row.niNumber &&
      employees.find((one) => one.nationalInsuranceNumber && squash(one.nationalInsuranceNumber) === squash(row.niNumber))) ||
    (row.employee && employees.find((one) => normal(one.name) === normal(row.employee)))
  );
}

function declaredAccounts(book) {
  return new Set(Object.values(book?.accounts || {}).flatMap((group) => Object.keys(group || {})));
}

// Employees' wages on each chart.
const WAGES = { ltd: "casual-wages", se: "wages-and-salaries", bst: "employee-costs", taxi: "employee-costs" };
const DIRECTORS_WAGES = "directors-wages";

// The wage account a line goes to: directors' wages for a director and the
// chart's employees' wages for anyone else, or the one of the two the book
// declares. The Taxi Driver chart has no directors' wages.
function wageAccountOf(book, employee) {
  const chart = chartOfBook(book);
  if (chart === undefined) return undefined;
  const declared = declaredAccounts(book);
  const wages = accountOfLongCode(chart, WAGES[chart]);
  const directorsWages = isOnChart(chart, DIRECTORS_WAGES) ? [DIRECTORS_WAGES] : [];
  const order = employee.isDirector === true ? [...directorsWages, wages] : [wages, ...directorsWages];
  return order.find((code) => declared.has(code));
}

// The tax month number (1 for the month from 6 April) of a pay date.
function taxMonthNumber(payDate) {
  const month = Number(taxMonthOf(payDate).slice(5, 7));
  return ((month - 4 + 12) % 12) + 1;
}

function nextEntryNumbers(lines, count) {
  let highest = 0;
  let width = 4;
  for (const line of lines) {
    const match = String(line.entryNumber ?? "").match(/^TXN-(\d+)$/);
    if (match) {
      highest = Math.max(highest, Number(match[1]));
      width = Math.max(width, match[1].length);
    }
  }
  return Array.from({ length: count }, (_, i) => `TXN-${String(highest + 1 + i).padStart(width, "0")}`);
}

/**
 * Read a payroll journal or summary CSV into proposed payroll lines, after
 * the net pay check and the employee check. When every row passes both,
 * the lines are added proposed, each carrying diya-gl:payrollJournal; when
 * any row fails, nothing is added and the refusal names each row.
 *
 * @param {Object} book - parsed book.toml, for its employees register and chart
 * @param {Array} lines - the book's current lines.jsonl entries
 * @param {{text: string, fileName?: string}} input - the CSV's text
 * @param {{preset?: string, reference?: string, payDate?: string, accountMainID?: string}} [options]
 *   - reference: the journal's own reference (the pay run); the file's name
 *   when not given. payDate: the pay date for a file whose rows give none.
 *   accountMainID: the wage account for every line, in place of the
 *   director and employee defaults.
 * @returns {Object} provider, rows, netPayCheck, unmatched, accepted,
 *   proposedLines, and bookLines (the lines with the import added) or refusal
 */
export function importPayrollJournal(book, lines, input, options = {}) {
  const { preset, payDate, accountMainID } = options;
  const reference = options.reference ?? input.fileName;
  if (typeof reference !== "string" || reference.trim() === "") {
    throw new Error("importPayrollJournal expects the journal's reference, or the file's name");
  }
  if (accountMainID !== undefined && !declaredAccounts(book).has(String(accountMainID))) {
    throw new UnknownAccountError(book, [accountMainID], {
      lead: `importPayrollJournal expects an accountMainID declared in the book's own chart, got "${accountMainID}".`,
    });
  }
  if (payDate !== undefined && parseStatementDate(payDate, { dateOrder: "ymd" }) === null) {
    throw new Error(`importPayrollJournal expects payDate as a date, got "${payDate}"`);
  }
  const journal = parsePayrollJournal(input.text, { preset });
  if (journal.rows.length === 0) throw new Error("The payroll journal holds no employee rows");

  const netPayCheck = payrollNetPayCheck(journal.rows);
  const problems = [];
  const unmatched = [];
  const matched = journal.rows.map((row) => {
    const employee = employeeOf(book, row);
    const date = row.payDate ?? (payDate && parseStatementDate(payDate, { dateOrder: "ymd" }));
    if (!employee) {
      unmatched.push({ row: row.row, employee: row.employee ?? row.employeeID ?? row.niNumber });
      problems.push(`Row ${row.row} (${row.employee ?? row.employeeID ?? row.niNumber}) names no employee in the book's register.`);
    }
    if (row.unreadable) problems.push(`Row ${row.row} has figures that are not amounts: ${row.unreadable.join(", ")}.`);
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      problems.push(`Row ${row.row} has no pay date${row.payDate ? ` ("${row.payDate}" is not a date)` : ""}; give the import a payDate.`);
    }
    return { row, employee, date };
  });
  if (netPayCheck.state !== "agrees") problems.unshift(netPayCheck.message);

  const result = {
    provider: journal.provider,
    reference: reference.trim(),
    rows: journal.rows.map((row) => ({
      ...row,
      figures: Object.fromEntries(Object.entries(row.figures).map(([role, pence]) => [role, pounds(pence)])),
    })),
    netPayCheck,
    unmatched,
  };
  if (problems.length > 0) {
    return { ...result, accepted: false, proposedLines: [], refusal: `No lines were added. ${problems.join(" ")}` };
  }

  const numbers = nextEntryNumbers(lines, matched.length);
  let after = lines;
  const proposedLines = matched.map(({ row, employee, date }, index) => {
    const figure = (role) => pounds(row.figures[role] ?? 0);
    const account = accountMainID !== undefined ? String(accountMainID) : wageAccountOf(book, employee);
    if (account === undefined) {
      throw new Error("importPayrollJournal: the book's chart declares no wage account; name the wage account as accountMainID");
    }
    const line = {
      "entryNumber": numbers[index],
      "sourceJournalID": "payroll",
      "postingDate": date,
      "accountMainID": account,
      "amount": figure("grossPay"),
      "documentType": "payslip",
      "documentReference": `${reference.trim()}-${employee.employeeID}`,
      "detailComment": employee.name,
      "lineItemComment": `Payroll journal ${reference.trim()}`,
      "diya-gl:employeeID": employee.employeeID,
      "diya-gl:grossPay": figure("grossPay"),
      "diya-gl:incomeTax": figure("incomeTax"),
      "diya-gl:employeeNI": figure("employeeNI"),
      "diya-gl:employerNI": figure("employerNI"),
      ...Object.fromEntries(OPTIONAL_FIGURES.filter((role) => row.figures[role]).map((role) => [`diya-gl:${role}`, figure(role)])),
      "diya-gl:taxMonth": row.taxMonth >= 1 && row.taxMonth <= 12 ? row.taxMonth : taxMonthNumber(date),
      ...(row.taxCode && { "diya-gl:taxCode": row.taxCode }),
      ...(/^[A-Z]$/.test(row.niCategory ?? "") && { "diya-gl:niCategory": row.niCategory }),
      "postingStatus": "proposed",
      [PAYROLL_JOURNAL_FIELD]: { provider: journal.provider, reference: reference.trim(), row: row.row },
    };
    after = addPayrollLine(book, after, { line });
    return after[after.length - 1];
  });
  return { ...result, accepted: true, proposedLines, bookLines: after };
}

/**
 * Confirm payroll lines read from a payroll journal: the person agrees the
 * figures and the lines are posted, so they reach the totals. Names either
 * the journal's reference, which confirms every proposed line of that
 * journal, or the entryNumbers.
 * @param {Object} book - parsed book.toml, for its locks
 * @param {Array} lines - the book's current lines.jsonl entries
 * @param {{reference?: string, entryNumbers?: Array<string>}} params
 * @returns {Array} a new lines array with the lines posted
 */
export function confirmPayrollLines(book, lines, params) {
  const { reference, entryNumbers } = params || {};
  if ((reference === undefined) === (entryNumbers === undefined)) {
    throw new Error("confirmPayrollLines expects either the journal's reference or the entryNumbers, not both");
  }
  let chosen;
  if (entryNumbers !== undefined) {
    if (!Array.isArray(entryNumbers) || entryNumbers.length === 0) {
      throw new Error("confirmPayrollLines expects entryNumbers as a list of the lines to confirm");
    }
    chosen = entryNumbers.map((entryNumber) => {
      const line = lines.find((one) => one.entryNumber === entryNumber);
      if (!line) throw new Error(`No line carries entryNumber ${entryNumber}`);
      if (!line[PAYROLL_JOURNAL_FIELD])
        throw new Error(`confirmPayrollLines refuses ${entryNumber}: it was not read from a payroll journal`);
      if (line.postingStatus !== "proposed") {
        throw new Error(`confirmPayrollLines refuses ${entryNumber}: it is ${line.postingStatus ?? "posted"}, not waiting to be confirmed`);
      }
      return line;
    });
  } else {
    chosen = lines.filter((line) => line[PAYROLL_JOURNAL_FIELD]?.reference === reference && line.postingStatus === "proposed");
    if (chosen.length === 0) throw new Error(`No proposed payroll line was read from the journal "${reference}"`);
  }
  const confirmed = new Map(chosen.map((line) => [line, { ...line, postingStatus: "posted" }]));
  for (const line of confirmed.values()) refuseLockedLine(book, line, "confirmPayrollLines");
  return lines.map((line) => confirmed.get(line) ?? line);
}

export const PAYROLL_JOURNAL_EDITS = { confirmPayrollLines };
