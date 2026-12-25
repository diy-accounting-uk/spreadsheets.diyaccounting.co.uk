// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-edits-ltd.js — The named edits only a Company book carries: a
// payroll line's own figures, and the three registers book.toml holds rather
// than lines.jsonl (the board's dividend, the members and the charges).
// Everything the four products share lives in diya-gl-edits.js.
//
// Two shapes, both taking (book, lines, params) so a caller can dispatch
// either from one map. A line edit returns a new lines array and leaves the
// book alone; a book edit returns a new book and leaves the lines array
// alone. Neither mutates its input, and a line keeps its position in the
// array -- the page renders in that order, so rewriting in place rather
// than removing and re-adding is what keeps the rows still.

import { validateBook, validateLines } from "./diya-gl-schema.js";
import { derivePayrollNetAndAmount } from "./diya-gl-edits.js";
import { memberNominalValue } from "./share-nominal.js";
import { describeFiling, isoDay, locksOf, refuseLockedLine } from "./diya-gl-filings.js";
import { reconcilableAccounts } from "./diya-gl-reconcile.js";
import { payslipLineOf } from "./product-sheets/payslips.js";
import { UnknownAccountError } from "./unknown-account.js";

const PAYROLL_FIGURE_FIELDS = {
  grossPay: "diya-gl:grossPay",
  incomeTax: "diya-gl:incomeTax",
  employeeNI: "diya-gl:employeeNI",
  employerNI: "diya-gl:employerNI",
};

// The pay-run fields a payroll line may carry beside its four figures: each
// replaces the line's own when named, and null takes it off the line. The
// schema holds each to its type, range and pattern.
const PAY_RUN_FIELDS = [
  "taxMonth",
  "taxWeek",
  "earningsPeriods",
  "taxCode",
  "taxCodeBasis",
  "niCategory",
  "studentLoan",
  "postgraduateLoan",
  "pensionEmployee",
  "pensionEmployer",
  "salarySacrifice",
  "statutorySickPay",
  "statutoryMaternityPay",
  "statutoryPaternityPay",
  "statutorySharedParentalPay",
  "statutoryAdoptionPay",
  "statutoryParentalBereavementPay",
  "statutoryNeonatalCarePay",
  "payrolledBenefits",
  "class1ANI",
  "otherDeductions",
  "yearToDate",
];

function refuseInvalidBook(edit, book) {
  const { valid, errors } = validateBook(book);
  if (!valid) throw new Error(`${edit} would leave the book invalid: ${errors.join("; ")}`);
}

/**
 * Change one payroll line's figures, identified by its entryNumber. Every
 * named figure or pay-run field replaces the line's own, a pay-run field
 * named as null comes off the line, and the ones left out keep what the line
 * already carries. Net pay is never taken from the caller -- it is gross less
 * income tax, employee NI and the further deductions
 * (derivePayrollNetAndAmount), recomputed from whatever the line ends up
 * with -- and the line's amount is its gross, which is how the fixtures' own
 * payroll lines read.
 *
 * Naming an employeeID moves the line to that employee: the id has to name
 * one of book.employees, and the line's detailComment becomes their name,
 * because the Payslips sheets key a row by the name rather than the id.
 * @param {Object} book - parsed book.toml, for its employees register
 * @param {Array} lines - the book's current lines.jsonl entries
 * @param {{entryNumber: string, grossPay?: number, incomeTax?: number, employeeNI?: number, employerNI?: number, employeeID?: string}} params -
 *   and any of the pay-run fields (PAY_RUN_FIELDS), named without the diya-gl: prefix
 * @returns {Array} a new lines array with the named line's payroll figures changed
 */
export function changePayrollLine(book, lines, params) {
  const { entryNumber, employeeID } = params;
  const line = lines.find((entry) => entry.entryNumber === entryNumber);
  if (!line) throw new Error(`No line carries entryNumber ${entryNumber}`);
  if (line.sourceJournalID !== "payroll") {
    throw new Error(`changePayrollLine expects a line with sourceJournalID "payroll", got "${line.sourceJournalID}"`);
  }
  refuseLockedLine(book, line, "changePayrollLine");

  const changed = { ...line };
  for (const [name, field] of Object.entries(PAYROLL_FIGURE_FIELDS)) {
    if (params[name] === undefined) continue;
    if (typeof params[name] !== "number" || !Number.isFinite(params[name])) {
      throw new Error(`changePayrollLine expects ${name} to be a number, got "${params[name]}"`);
    }
    if (params[name] < 0) throw new Error(`changePayrollLine expects ${name} to be nil or above, got ${params[name]}`);
    changed[field] = params[name];
  }
  for (const name of PAY_RUN_FIELDS) {
    if (params[name] === undefined) continue;
    if (params[name] === null) delete changed[`diya-gl:${name}`];
    else changed[`diya-gl:${name}`] = params[name];
  }

  if (employeeID !== undefined) {
    const employee = (book.employees || []).find((entry) => entry.employeeID === employeeID);
    if (!employee) throw new Error(`changePayrollLine expects an employee the book declares, got "${employeeID}"`);
    payslipLineOf(book.employees, { employeeID, name: employee.name, date: line.postingDate });
    changed["diya-gl:employeeID"] = employeeID;
    changed.detailComment = employee.name;
  }

  const derived = derivePayrollNetAndAmount(changed);

  const { valid, errors } = validateLines([derived], book);
  if (!valid) throw new Error(`changePayrollLine would leave line ${entryNumber} invalid: ${errors.join("; ")}`);

  return lines.map((entry) => (entry.entryNumber === entryNumber ? derived : entry));
}

/**
 * Set the dividend the board declared. The register holds one declaration,
 * which the minute, the trial balance and the published profit and loss
 * account all read; an amount of nil takes it off the book, for a company
 * that declared none. A declaredDate later than the board meeting is the day
 * the members approved a final dividend; the distributable reserves are
 * worked on that day, or on the board meeting's day when none is named.
 * Refuses a book that is not a company's, and a dividend, new or replaced,
 * dated in a period a close or an accounts filing locks.
 * @param {Object} book - parsed book.toml
 * @param {Array} lines - the book's current lines.jsonl entries (unchanged)
 * @param {{boardMeetingDate: string, amount: number, declaredDate?: string}} params
 * @returns {Object} a new book carrying the declaration
 */
export function setDividend(book, lines, params) {
  const { boardMeetingDate, amount, declaredDate } = params;
  const product = book?.entityInformation?.["diya-gl:product"];
  if (product !== "Company")
    throw new Error(`setDividend refuses a ${product ?? "book with no product"} book: only a company declares a dividend`);
  if (typeof amount !== "number" || !Number.isFinite(amount)) {
    throw new Error(`setDividend expects an amount as a number, got "${amount}"`);
  }
  if (amount < 0) throw new Error(`setDividend expects an amount of nil or above, got ${amount}`);

  const changed = { ...book };
  if (amount === 0) {
    delete changed.dividends;
  } else {
    if (declaredDate !== undefined && declaredDate < boardMeetingDate) {
      throw new Error(`setDividend expects a declaredDate on or after the board meeting, got ${declaredDate} before ${boardMeetingDate}`);
    }
    changed.dividends = [declaredDate === undefined ? { boardMeetingDate, amount } : { declaredDate, boardMeetingDate, amount }];
  }
  refuseInvalidBook("setDividend", changed);
  for (const dividend of [...(book.dividends || []), ...(changed.dividends || [])]) refuseLockedDividend(book, dividend);
  return changed;
}

// A dividend is dated on its declaration, or on the board meeting when none
// is named. A period close or an accounts filing over that day locks it, as
// it locks a line dated there, whether the edit adds, changes or removes it.
function refuseLockedDividend(book, dividend) {
  const day = isoDay(dividend.declaredDate ?? dividend.boardMeetingDate);
  const lock = locksOf(book).find(
    (filing) => (filing.kind === "close" || filing.kind === "accounts") && filing.periodStart <= day && day <= filing.periodEnd,
  );
  if (lock) throw new Error(`setDividend refuses the dividend dated ${day}: it is in a period locked by ${describeFiling(lock)}`);
}

/**
 * Replace the register of members. A member a line names by
 * diya-gl:memberID has to stay on the register, so the lines are checked
 * against the new book as well as the book itself.
 * @param {Object} book - parsed book.toml
 * @param {Array} lines - the book's current lines.jsonl entries (unchanged)
 * @param {{members: Array<{memberID: string, name: string, shares: number, nominalValue: number, acquiredDate?: string}>}} params
 * @returns {Object} a new book carrying the register
 */
export function setMembers(book, lines, params) {
  const { members } = params;
  if (!Array.isArray(members)) throw new Error(`setMembers expects members as an array, got "${members}"`);

  const changed = { ...book, members };
  for (const member of members) memberNominalValue(member, changed);
  refuseInvalidBook("setMembers", changed);
  const { valid, errors } = validateLines(lines, changed);
  if (!valid) throw new Error(`setMembers would leave the lines invalid: ${errors.join("; ")}`);
  return changed;
}

/**
 * Replace the register of charges and debentures.
 * @param {Object} book - parsed book.toml
 * @param {Array} lines - the book's current lines.jsonl entries (unchanged)
 * @param {{charges: Array<{chargeDate?: string, description?: string, valuation: number, holder?: string, terms?: string, boardMeetingDate?: string}>}} params
 * @returns {Object} a new book carrying the register
 */
export function setCharges(book, lines, params) {
  const { charges } = params;
  if (!Array.isArray(charges)) throw new Error(`setCharges expects charges as an array, got "${charges}"`);

  const changed = { ...book, charges };
  refuseInvalidBook("setCharges", changed);
  return changed;
}

/**
 * Record the balance one bank statement shows for a bank account at the end
 * of a day, replacing any balance already recorded for that account and day.
 * The account has to be one the book's chart declares under accounts.bank,
 * or "bank" in a book that declares none and so keeps no bank journal.
 * @param {Object} book - parsed book.toml
 * @param {Array} lines - the book's current lines.jsonl entries (unchanged)
 * @param {{account: string, date: string, balance: number}} params
 * @returns {Object} a new book carrying the balance in diya-gl:statementBalances
 */
export function setStatementBalance(book, lines, params) {
  const { account, date, balance } = params;
  if (!reconcilableAccounts(book).includes(account)) {
    const lead = `setStatementBalance expects a bank account declared in the book's own chart, or "bank" in a book with none, got "${account}".`;
    throw new UnknownAccountError(book, [account], { lead });
  }
  if (typeof balance !== "number" || !Number.isFinite(balance))
    throw new Error(`setStatementBalance expects balance to be a number, got "${balance}"`);
  const recorded = book["diya-gl:statementBalances"] ?? {};
  const entries = [...(recorded[account] ?? []).filter((entry) => entry.date !== date), { date, balance }].sort((a, b) =>
    a.date < b.date ? -1 : a.date > b.date ? 1 : 0,
  );
  const changed = { ...book, "diya-gl:statementBalances": { ...recorded, [account]: entries } };
  refuseInvalidBook("setStatementBalance", changed);
  return changed;
}

export const LTD_LINE_EDITS = { changePayrollLine };
export const LTD_BOOK_EDITS = { setDividend, setMembers, setCharges, setStatementBalance };
