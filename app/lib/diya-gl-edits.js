// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-edits.js — Named, in-memory edits over a diya-gl book's own
// lines.jsonl. Each operation takes (book, lines, params) and returns a new
// lines array; nothing here reads or writes a file, so the MCP server and a
// browser page can call the same functions a Node CLI does.
//
// Recalculation never rewrites D: an edit's whole effect is read off R by
// running calculateFromDiyaGl (and checkCompliance) again on the returned
// lines, the same D-to-R loop report.js's diya-gl mode performs. There is no
// undo to design here -- the caller keeps whichever lines array it wants to
// go back to.
//
// A diya-gl line already carries its own bank movement (a sale or purchase
// line is the transaction as banked or invoiced, not one leg of a
// double-entry pair the way a full ledger journal would post it), so adding
// one line needs no separate counter-leg entry.

import { accountOfLongCode } from "./account-codes.js";
import { validateBook, validateLines } from "./diya-gl-schema.js";
import { hasUnclearSide } from "./line-direction.js";
import { isOpeningBalanceLine } from "./scenario-extractor.js";
import { isLtdBookOpeningBankLine } from "./ltd-layout.js";
import { accountClasses } from "./account-classes.js";
import { refuseLockedLine, refuseLockedAddition, revisedFilingOf, isoDay } from "./diya-gl-filings.js";
import { REGISTER_OWNED_ACCOUNTS } from "./journal-accounts.js";
import { MATCH_FIELD, MATCH_RULES_FIELD, matchFaults, takeItsMatchOffFirst } from "./diya-gl-match.js";
import { payslipLineOf } from "./product-sheets/payslips.js";
import { accountNameOf } from "./book-checks/account-names.js";
import { refuseUnlisted } from "./closed-lists.js";
import { UnknownAccountError, refuseUnknownAccounts } from "./unknown-account.js";

const COMPANY_PRODUCT = "Company";

const PRODUCT_ID_BY_SCHEMA_NAME = { BasicSoleTrader: "bst", TaxiDriver: "taxi", SelfEmployed: "se", Company: "ltd" };

// The opening lines: the opening journal (a journal line whose document
// reference starts "OB-") and, in a Company book, the bank account opening
// balance lines (coded BC on the first day of the year). The roll forward
// writes both. The engine reads an opening journal line only by its
// reference, and an opening bank line only by its code and its day, so an
// edit that changes either one, or that changes one leg of the opening
// journal alone, leaves the trial balance out by the line's amount.
function openingLineKind(book, line) {
  if (isOpeningBalanceLine(line)) return "opening journal line";
  if (book?.entityInformation?.["diya-gl:product"] === COMPANY_PRODUCT && isLtdBookOpeningBankLine(book, line)) {
    return "opening bank balance line";
  }
  return undefined;
}

function refuseOpeningLine(book, line, edit, why) {
  const kind = openingLineKind(book, line);
  if (kind) throw new Error(`${edit} refuses ${line.entryNumber}: it is an ${kind}, and ${why}`);
}

// A line on an account the book's own chart does not declare would silently
// reach no column on any sheet.
function refuseUndeclaredAccount(book, account, edit) {
  if (declaredAccountCodes(book).has(account)) return;
  throw new UnknownAccountError(book, [account], {
    lead: `${edit} expects an account declared in the book's own chart, got "${account}".`,
  });
}

/**
 * Append a sales line. Refuses a line posted to any other journal, so a
 * caller cannot silently add a purchase under this name, and a line on an
 * account the book does not declare.
 * @param {Object} book - parsed book.toml, for its declared chart of accounts
 * @param {Array} lines - the book's current lines.jsonl entries
 * @param {{line: Object}} params - the sales line to add
 * @returns {Array} a new lines array with the line appended
 */
export function addSaleLine(book, lines, params) {
  const { line } = params;
  if (line.sourceJournalID !== "sales") {
    throw new Error(`addSaleLine expects a line with sourceJournalID "sales", got "${line.sourceJournalID}"`);
  }
  refuseUndeclaredAccount(book, line.accountMainID, "addSaleLine");
  refuseLockedAddition(book, line, "addSaleLine");
  return [...lines, line];
}

/**
 * Append a purchases line. Refuses a line posted to any other journal, so a
 * caller cannot silently add a sale under this name, and a line on an
 * account the book does not declare.
 * @param {Object} book - parsed book.toml, for its declared chart of accounts
 * @param {Array} lines - the book's current lines.jsonl entries
 * @param {{line: Object}} params - the purchase line to add
 * @returns {Array} a new lines array with the line appended
 */
export function addPurchaseLine(book, lines, params) {
  const { line } = params;
  if (line.sourceJournalID !== "purchases") {
    throw new Error(`addPurchaseLine expects a line with sourceJournalID "purchases", got "${line.sourceJournalID}"`);
  }
  refuseUndeclaredAccount(book, line.accountMainID, "addPurchaseLine");
  refuseLockedAddition(book, line, "addPurchaseLine");
  return [...lines, line];
}

/**
 * Append a bank line. A bank entry reaches its month tab through four
 * fields at once -- the workbook it belongs to, the block it lands in, the
 * column it is analysed under and the amount -- so all four are checked
 * here rather than left to fail later inside the writer, where the message
 * names a cell instead of a field. The bank account has to be one the
 * book's own chart declares under [accounts.bank].
 * @param {Object} book - parsed book.toml, for its declared bank accounts
 * @param {Array} lines - the book's current lines.jsonl entries
 * @param {{line: Object}} params - the bank line to add
 * @returns {Array} a new lines array with the line appended
 */
export function addBankLine(book, lines, params) {
  const { line } = params;
  if (line.sourceJournalID !== "bank") {
    throw new Error(`addBankLine expects a line with sourceJournalID "bank", got "${line.sourceJournalID}"`);
  }
  if (line.debitCreditCode !== "D" && line.debitCreditCode !== "C") {
    throw new Error(`addBankLine expects debitCreditCode "D" or "C", got "${line.debitCreditCode}"`);
  }
  if (!Object.keys(book?.accounts?.bank || {}).includes(line["diya-gl:bankAccountID"])) {
    const account = line["diya-gl:bankAccountID"];
    const lead = `addBankLine expects a diya-gl:bankAccountID declared in the book's own chart, got "${account}".`;
    throw new UnknownAccountError(book, [account], { lead });
  }
  refuseUndeclaredAccount(book, line.accountMainID, "addBankLine");
  if (!line["diya-gl:bankCode"]) {
    throw new Error("addBankLine expects a diya-gl:bankCode naming the column the entry is analysed under");
  }
  if (typeof line.amount !== "number" || !Number.isFinite(line.amount)) {
    throw new Error(`addBankLine expects amount to be a number, got "${line.amount}"`);
  }
  refuseLockedAddition(book, line, "addBankLine");
  return [...lines, line];
}

// The deductions a payroll line may carry beyond income tax and employee NI,
// each taken off gross pay on the way to net pay.
const PAYROLL_FURTHER_DEDUCTIONS = [
  "diya-gl:studentLoan",
  "diya-gl:postgraduateLoan",
  "diya-gl:pensionEmployee",
  "diya-gl:otherDeductions",
];

/**
 * Recompute a payroll line's net pay and amount from its own gross pay and
 * employee deductions. Net is gross less income tax, employee NI, the student
 * and postgraduate loans, the employee's pension contribution and the other
 * deductions (each of the last four nil when the line does not carry it), and
 * amount is the gross -- every payroll line the exporter writes carries
 * amount === diya-gl:grossPay (xlsx-exporter.js), and diya-gl-loader.js reads
 * grossPay ahead of amount. Employer NI and the employer's pension play no
 * part in an employee's own net pay. Shared by addPayrollLine here and
 * changePayrollLine (diya-gl-edits-ltd.js), so the two edits derive these
 * figures the same way.
 * @param {Object} line - a payroll line carrying diya-gl:grossPay,
 *   diya-gl:incomeTax and diya-gl:employeeNI
 * @returns {Object} a new line with diya-gl:netPay and amount recomputed
 */
export function derivePayrollNetAndAmount(line) {
  const grossPay = line["diya-gl:grossPay"];
  const further = PAYROLL_FURTHER_DEDUCTIONS.reduce((total, field) => total + (line[field] || 0), 0);
  return {
    ...line,
    "diya-gl:netPay": grossPay - line["diya-gl:incomeTax"] - line["diya-gl:employeeNI"] - further,
    "amount": grossPay,
  };
}

/**
 * Append a payroll line. A payslip reaches its month tab through the
 * employee it is posted to and the wage account it lands under, so both are
 * checked here alongside a numeric gross, the figure everything else on the
 * line derives from. Net pay and amount are recomputed from the line's own
 * gross, income tax and employee NI rather than trusted from the caller.
 * @param {Object} book - parsed book.toml, for its employees register and
 *   declared chart of accounts
 * @param {Array} lines - the book's current lines.jsonl entries
 * @param {{line: Object}} params - the payroll line to add
 * @returns {Array} a new lines array with the line appended
 */
export function addPayrollLine(book, lines, params) {
  const { line } = params;
  if (line.sourceJournalID !== "payroll") {
    throw new Error(`addPayrollLine expects a line with sourceJournalID "payroll", got "${line.sourceJournalID}"`);
  }
  const employeeID = line["diya-gl:employeeID"];
  if (!(book?.employees || []).some((employee) => employee.employeeID === employeeID)) {
    throw new Error(`addPayrollLine expects a diya-gl:employeeID declared in the book's own employees, got "${employeeID}"`);
  }
  // A Company's payslip goes on its employee's line of the month tab, which
  // holds the first five employees only.
  if (book?.entityInformation?.["diya-gl:product"] === COMPANY_PRODUCT) {
    payslipLineOf(book.employees, { employeeID, name: line.detailComment, date: line.postingDate });
  }
  if (typeof line["diya-gl:grossPay"] !== "number" || !Number.isFinite(line["diya-gl:grossPay"])) {
    throw new Error(`addPayrollLine expects diya-gl:grossPay to be a number, got "${line["diya-gl:grossPay"]}"`);
  }
  if (!declaredAccountCodes(book).has(line.accountMainID)) {
    const lead = `addPayrollLine expects an accountMainID declared in the book's own chart, got "${line.accountMainID}".`;
    throw new UnknownAccountError(book, [line.accountMainID], { lead });
  }
  const derived = derivePayrollNetAndAmount(line);
  const { valid, errors } = validateLines([derived], book);
  if (!valid) throw new Error(`addPayrollLine would add an invalid line: ${errors.join("; ")}`);
  refuseLockedAddition(book, derived, "addPayrollLine");
  return [...lines, derived];
}

/**
 * Change one existing line's amount, identified by its entryNumber. Every
 * other field on the line is carried over unchanged, except a payroll
 * line's diya-gl:grossPay, which moves with amount: every payroll line the
 * exporter writes carries amount === diya-gl:grossPay (xlsx-exporter.js),
 * and diya-gl-loader.js reads grossPay ahead of amount, so leaving the old
 * grossPay in place would make this edit invisible to the payroll view.
 * A payroll line that carries a net pay has it derived again from the new
 * gross (derivePayrollNetAndAmount).
 * Refuses an opening journal line: one leg of the opening balances cannot
 * change alone.
 * @param {Object} book - parsed book.toml, for its product and period
 * @param {Array} lines - the book's current lines.jsonl entries
 * @param {{entryNumber: string, newAmount: number}} params
 * @returns {Array} a new lines array with the named line's amount changed
 */
export function changeLineAmount(book, lines, params) {
  const { entryNumber, newAmount } = params;
  let found = false;
  const changed = lines.map((line) => {
    if (line.entryNumber !== entryNumber) return line;
    found = true;
    refuseLockedLine(book, line, "changeLineAmount");
    refuseReversalPair(lines, line, "changeLineAmount");
    if (isOpeningBalanceLine(line)) {
      refuseOpeningLine(book, line, "changeLineAmount", "one leg of the opening balances cannot change alone");
    }
    const updated = { ...line, amount: newAmount };
    if (line.sourceJournalID === "payroll" && line["diya-gl:grossPay"] !== undefined) {
      updated["diya-gl:grossPay"] = newAmount;
      if (line["diya-gl:netPay"] !== undefined) return derivePayrollNetAndAmount(updated);
    }
    return updated;
  });
  if (!found) throw new Error(`No line carries entryNumber ${entryNumber}`);
  return changed;
}

/**
 * Settle a sale entered as a debit, or a purchase entered as a credit, by what
 * the person says it is: a refund becomes a credit note, and an ordinary sale
 * or purchase stays as it is. The side goes from both, because the document
 * then says which way the line points. Refuses a line whose side is not
 * unclear, a line that a filing or a period close locks, and a line of a
 * reversal pair.
 * @param {Object} book - parsed book.toml, for its product and period
 * @param {Array} lines - the book's current lines.jsonl entries
 * @param {{entryNumber: string, isRefund: boolean}} params
 * @returns {Array} a new lines array with the named line settled
 */
export function settleLineSide(book, lines, params) {
  const { entryNumber, isRefund } = params;
  if (typeof isRefund !== "boolean") throw new Error("settleLineSide expects isRefund as true or false");
  let found = false;
  const settled = lines.map((line) => {
    if (line.entryNumber !== entryNumber) return line;
    found = true;
    if (!hasUnclearSide(line))
      throw new Error(`settleLineSide refuses ${entryNumber}: it is no sale entered as a debit and no purchase entered as a credit`);
    refuseLockedLine(book, line, "settleLineSide");
    refuseReversalPair(lines, line, "settleLineSide");
    const { debitCreditCode: _side, ...rest } = line;
    return isRefund ? { ...rest, documentType: "credit-note" } : rest;
  });
  if (!found) throw new Error(`No line carries entryNumber ${entryNumber}`);
  return settled;
}

const INVOICE_JOURNALS = new Set(["sales", "purchases"]);
const VAT_CODES = new Set(["S", "R", "Z", "E", "OS"]);

/**
 * Change a sale or purchase line's VAT code, gross and VAT together, as an
 * invoice prints them. amount is the gross; taxAmount is the VAT the invoice
 * states, or null for the code's rate of the gross (the line then carries no
 * taxAmount). Refuses a line a filing or a period close locks, a line of a
 * reversal pair, a line of another journal, and a reverse charge line.
 * @param {Object} book - parsed book.toml, for its product and period
 * @param {Array} lines - the book's current lines.jsonl entries
 * @param {{entryNumber: string, taxCode: string, taxRate: number, amount: number, taxAmount: number|null}} params
 * @returns {Array} a new lines array with the named line's VAT changed
 */
export function changeLineVat(book, lines, params) {
  const { entryNumber, taxCode, taxRate, amount, taxAmount } = params;
  if (!VAT_CODES.has(taxCode))
    throw new Error(`changeLineVat: "${taxCode}" is not a VAT code. The codes are: ${[...VAT_CODES].join(", ")}`);
  if (typeof taxRate !== "number" || !(taxRate >= 0 && taxRate < 1))
    throw new Error("changeLineVat expects taxRate as a number from 0 to under 1");
  if (typeof amount !== "number" || !isFinite(amount)) throw new Error("changeLineVat expects amount, the gross, as a number");
  if (taxAmount !== null && (typeof taxAmount !== "number" || !isFinite(taxAmount))) {
    throw new Error("changeLineVat expects taxAmount as a number, or null for the code's rate");
  }
  let found = false;
  const changed = lines.map((line) => {
    if (line.entryNumber !== entryNumber) return line;
    found = true;
    if (!INVOICE_JOURNALS.has(line.sourceJournalID))
      throw new Error(`changeLineVat changes a sale or a purchase; ${entryNumber} is a ${line.sourceJournalID} line`);
    if (line.taxCode === "RC")
      throw new Error(`changeLineVat: ${entryNumber} is a reverse charge line, whose VAT is not part of its amount`);
    refuseLockedLine(book, line, "changeLineVat");
    refuseReversalPair(lines, line, "changeLineVat");
    const updated = { ...line, taxCode, taxRate, amount };
    if (taxAmount === null) delete updated.taxAmount;
    else updated.taxAmount = taxAmount;
    return updated;
  });
  if (!found) throw new Error(`No line carries entryNumber ${entryNumber}`);
  return changed;
}

/**
 * Remove one existing line, identified by its entryNumber, for a reason. A
 * posted line stays and is reversed (reverseEntry, with the reason), so the
 * record of it is kept; a proposed or cancelled line, or one with no
 * opposite form to reverse it by, is removed. Refuses a line a filing or a
 * period close locks, and an opening journal line: one leg of the opening
 * balances cannot go alone.
 * @param {Object} book - parsed book.toml, for its product and period
 * @param {Array} lines - the book's current lines.jsonl entries
 * @param {{entryNumber: string, reason: string}} params
 * @returns {Array} a new lines array with the line reversed or removed
 */
export function removeLine(book, lines, params) {
  const { entryNumber, reason } = params;
  if (typeof reason !== "string" || reason.trim() === "") throw new Error("removeLine needs a reason for removing the line");
  const line = lines.find((one) => one.entryNumber === entryNumber);
  if (!line) throw new Error(`No line carries entryNumber ${entryNumber}`);
  refuseLockedLine(book, line, "removeLine");
  if (isOpeningBalanceLine(line)) refuseOpeningLine(book, line, "removeLine", "one leg of the opening balances cannot go alone");
  const posted = line.postingStatus === undefined || line.postingStatus === "posted";
  if (posted && hasMirror(book, line)) return reverseEntry(book, lines, { entryNumber, reason });
  return lines.filter((one) => one.entryNumber !== entryNumber);
}

// A reversed line and its reversal net to nothing only while both stay as the
// reversal wrote them, so a change to either is refused.
function refuseReversalPair(lines, line, edit) {
  const reverses = line["diya-gl:reversesEntry"];
  if (reverses !== undefined) {
    throw new Error(`${edit} refuses ${line.entryNumber}: it is the reversal of ${reverses}, and the two net to nothing only as they are`);
  }
  const reversal = lines.find((one) => one["diya-gl:reversesEntry"] === line.entryNumber);
  if (reversal) {
    throw new Error(
      `${edit} refuses ${line.entryNumber}: it is reversed by ${reversal.entryNumber}, and the two net to nothing only as they are; enter the corrected line as a new one`,
    );
  }
}

function hasMirror(book, line) {
  try {
    mirrorOf(book, line);
    return true;
  } catch {
    return false;
  }
}

// YYYY-MM-DD, and a real calendar date under it -- "2025-02-30" matches the
// regex but is not a date, so it is walked back through Date.UTC and checked
// for round-tripping to the same year/month/day.
function isValidIsoDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

// Every section of the chart of accounts a line's accountMainID can name --
// mirrors diya-gl-schema.js's own declaredAccountCodes(), the referential
// check validateLines() already runs over every line's accountMainID.
const ACCOUNT_SECTIONS = ["sales", "purchases", "bank", "capital", "assets", "liabilities"];

function declaredAccountCodes(book) {
  const codes = new Set();
  for (const section of ACCOUNT_SECTIONS) {
    for (const code of Object.keys(book?.accounts?.[section] || {})) codes.add(code);
  }
  return codes;
}

/**
 * Change one existing line's posting date, identified by its entryNumber.
 * Every other field on the line, including its position in the array, is
 * carried over unchanged -- unlike removing and re-adding the line, which
 * moves it to the end, this keeps the in-memory order the page renders from.
 * Refuses an opening line (an opening journal line, or a Company book's
 * opening bank balance line): an opening balance stays on the first day of
 * the year.
 * @param {Object} book - parsed book.toml, for its product and period
 * @param {Array} lines - the book's current lines.jsonl entries
 * @param {{entryNumber: string, newPostingDate: string}} params
 * @returns {Array} a new lines array with the named line's posting date changed
 */
export function changeLinePostingDate(book, lines, params) {
  const { entryNumber, newPostingDate } = params;
  if (!isValidIsoDate(newPostingDate)) {
    throw new Error(`changeLinePostingDate expects a valid ISO 8601 date (YYYY-MM-DD), got "${newPostingDate}"`);
  }
  let found = false;
  const changed = lines.map((line) => {
    if (line.entryNumber !== entryNumber) return line;
    found = true;
    refuseLockedLine(book, line, "changeLinePostingDate");
    refuseReversalPair(lines, line, "changeLinePostingDate");
    refuseOpeningLine(book, line, "changeLinePostingDate", "an opening balance stays on the first day of the year");
    const moved = { ...line, postingDate: newPostingDate };
    refuseLockedAddition(book, moved, "changeLinePostingDate");
    return moved;
  });
  if (!found) throw new Error(`No line carries entryNumber ${entryNumber}`);
  return changed;
}

/**
 * Change one existing line's account, identified by its entryNumber. The new
 * account has to be one the book's own chart declares (book.toml's
 * [accounts.*] tables), or the line would silently reach
 * no column on any sheet. Every other field, including the line's position
 * in the array, is carried over unchanged.
 * @param {Object} book - parsed book.toml, for its declared chart of accounts
 * @param {Array} lines - the book's current lines.jsonl entries
 * @param {{entryNumber: string, newAccountMainID: string}} params
 * @returns {Array} a new lines array with the named line's account changed
 */
export function changeLineAccount(book, lines, params) {
  const { entryNumber, newAccountMainID } = params;
  refuseUndeclaredAccount(book, newAccountMainID, "changeLineAccount");
  let found = false;
  const changed = lines.map((line) => {
    if (line.entryNumber !== entryNumber) return line;
    found = true;
    refuseLockedLine(book, line, "changeLineAccount");
    refuseReversalPair(lines, line, "changeLineAccount");
    return { ...line, accountMainID: newAccountMainID };
  });
  if (!found) throw new Error(`No line carries entryNumber ${entryNumber}`);
  return changed;
}

/**
 * Move one existing bank entry to another of the book's own bank accounts,
 * identified by its entryNumber. A bank line names its account twice -- as
 * the line's own account and as the bank account the workbook is keyed by --
 * and both move together, or the entry would reach one workbook and be
 * totalled under another. The new account has to be one the book's chart
 * declares under [accounts.bank], and the named line has to be on the bank
 * journal. Every other field, including the line's position in the array,
 * is carried over unchanged.
 * @param {Object} book - parsed book.toml, for its declared bank accounts
 * @param {Array} lines - the book's current lines.jsonl entries
 * @param {{entryNumber: string, newBankAccountID: string}} params
 * @returns {Array} a new lines array with the named line's bank account changed
 */
export function changeLineBankAccount(book, lines, params) {
  const { entryNumber, newBankAccountID } = params;
  if (!Object.keys(book?.accounts?.bank || {}).includes(newBankAccountID)) {
    const lead = `changeLineBankAccount expects a bank account declared in the book's own chart, got "${newBankAccountID}".`;
    throw new UnknownAccountError(book, [newBankAccountID], { lead });
  }
  let found = false;
  const changed = lines.map((line) => {
    if (line.entryNumber !== entryNumber) return line;
    if (line.sourceJournalID !== "bank") {
      throw new Error(`changeLineBankAccount expects a line on the bank journal, got "${line.sourceJournalID}"`);
    }
    found = true;
    refuseLockedLine(book, line, "changeLineBankAccount");
    refuseReversalPair(lines, line, "changeLineBankAccount");
    return { ...line, "accountMainID": newBankAccountID, "diya-gl:bankAccountID": newBankAccountID };
  });
  if (!found) throw new Error(`No line carries entryNumber ${entryNumber}`);
  return changed;
}

/**
 * Change one existing bank entry's direction and code together, identified by
 * its entryNumber. The code names the column the entry is analysed under, and
 * a receipt and a payment have different columns, so neither moves alone.
 * Refuses an opening bank balance line: its code and its day are what make it
 * the opening balance.
 * @param {Object} book - parsed book.toml, for its product and period
 * @param {Array} lines - the book's current lines.jsonl entries
 * @param {{entryNumber: string, debitCreditCode: string, bankCode: string}} params
 * @returns {Array} a new lines array with the named line's direction and code changed
 */
export function changeLineBankCode(book, lines, params) {
  const { entryNumber, debitCreditCode, bankCode } = params;
  if (debitCreditCode !== "D" && debitCreditCode !== "C") {
    throw new Error(`changeLineBankCode expects debitCreditCode "D" or "C", got "${debitCreditCode}"`);
  }
  if (typeof bankCode !== "string" || bankCode.trim() === "") {
    throw new Error("changeLineBankCode expects a bankCode naming the column the entry is analysed under");
  }
  let found = false;
  const changed = lines.map((line) => {
    if (line.entryNumber !== entryNumber) return line;
    if (line.sourceJournalID !== "bank") {
      throw new Error(`changeLineBankCode expects a line on the bank journal, got "${line.sourceJournalID}"`);
    }
    found = true;
    refuseLockedLine(book, line, "changeLineBankCode");
    refuseReversalPair(lines, line, "changeLineBankCode");
    refuseOpeningLine(book, line, "changeLineBankCode", "its code is what makes it the opening balance");
    return { ...line, debitCreditCode, "diya-gl:bankCode": bankCode };
  });
  if (!found) throw new Error(`No line carries entryNumber ${entryNumber}`);
  return changed;
}

/**
 * Set how a sale or purchase was paid, or null for one not paid yet, which
 * leaves the line with no payment method. Every other field is carried over
 * unchanged.
 * @param {Object} book - parsed book.toml, for its filings
 * @param {Array} lines - the book's current lines.jsonl entries
 * @param {{entryNumber: string, paymentMethod: string|null}} params
 * @returns {Array} a new lines array with the named line's payment set
 */
export function setLinePayment(book, lines, params) {
  const { entryNumber, paymentMethod } = params;
  if (paymentMethod !== null && (typeof paymentMethod !== "string" || paymentMethod.trim() === "")) {
    throw new Error("setLinePayment expects paymentMethod as a string, or null for a line not paid yet");
  }
  let found = false;
  const changed = lines.map((line) => {
    if (line.entryNumber !== entryNumber) return line;
    found = true;
    if (!INVOICE_JOURNALS.has(line.sourceJournalID)) {
      throw new Error(`setLinePayment changes a sale or a purchase; ${entryNumber} is a ${line.sourceJournalID} line`);
    }
    refuseLockedLine(book, line, "setLinePayment");
    refuseReversalPair(lines, line, "setLinePayment");
    const { paymentMethod: _was, ...unpaid } = line;
    return paymentMethod === null ? unpaid : { ...unpaid, paymentMethod };
  });
  if (!found) throw new Error(`No line carries entryNumber ${entryNumber}`);
  return changed;
}

/**
 * Change one existing line's detail comment, identified by its entryNumber.
 * The detail is what the workbook prints beside the entry -- a fare's name
 * on the Taxi Sales sheet, a supplier on a Purchases sheet -- and it also
 * decides where a Taxi sales line lands: "Rental due" and "Any other
 * income" are the week's own caption rows, not a day's fare. Every other
 * field, including the line's position in the array, is carried over
 * unchanged.
 * @param {Object} book - parsed book.toml (unused; see addSaleLine)
 * @param {Array} lines - the book's current lines.jsonl entries
 * @param {{entryNumber: string, detailComment: string}} params
 * @returns {Array} a new lines array with the named line's detail changed
 */
export function changeLineDetail(book, lines, params) {
  const { entryNumber, detailComment } = params;
  let found = false;
  const changed = lines.map((line) => {
    if (line.entryNumber !== entryNumber) return line;
    found = true;
    refuseLockedLine(book, line, "changeLineDetail");
    return { ...line, detailComment };
  });
  if (!found) throw new Error(`No line carries entryNumber ${entryNumber}`);
  return changed;
}

/**
 * Set one existing line's document reference, identified by its entryNumber:
 * the invoice, receipt or statement number the entry is filed under. Every
 * other field, including the line's position in the array and its
 * entryNumber, is carried over unchanged. Refuses to take an opening journal
 * line's OB- reference away, or to give one to an in-year journal line.
 * @param {Object} book - parsed book.toml, for its product and period
 * @param {Array} lines - the book's current lines.jsonl entries
 * @param {{entryNumber: string, documentReference: string}} params
 * @returns {Array} a new lines array with the named line's reference set
 */
export function setLineReference(book, lines, params) {
  const { entryNumber, documentReference } = params;
  if (typeof documentReference !== "string") {
    throw new Error(`setLineReference expects documentReference to be a string, got "${documentReference}"`);
  }
  let found = false;
  const changed = lines.map((line) => {
    if (line.entryNumber !== entryNumber) return line;
    found = true;
    refuseLockedLine(book, line, "setLineReference");
    refuseReversalPair(lines, line, "setLineReference");
    if (isOpeningBalanceLine(line)) {
      refuseOpeningLine(book, line, "setLineReference", "its OB- reference is what makes it part of the opening balances");
    }
    if (line.sourceJournalID === "journal" && isOpeningBalanceLine({ ...line, documentReference })) {
      throw new Error(
        `setLineReference refuses ${line.entryNumber}: an OB- reference would make one leg of an in-year journal an opening balance`,
      );
    }
    return { ...line, documentReference };
  });
  if (!found) throw new Error(`No line carries entryNumber ${entryNumber}`);
  return changed;
}

// A measured quantity is three fields at once -- how many, of what, and
// what the measurement is of -- so they are written and removed together.
// Miles name themselves: a Taxi fare day's quantity is always the business
// miles that day drove, which is what the mileage claim is priced from.
const MILES_DESCRIPTION = "Business miles driven";

/**
 * Set or remove one existing line's measured quantity, identified by its
 * entryNumber. A quantity above zero writes all three measurable fields; a
 * quantity of zero or null removes all three, leaving a line that measures
 * nothing rather than one measuring none of something. Every other field,
 * including the line's position in the array, is carried over unchanged.
 * @param {Object} book - parsed book.toml (unused; see addSaleLine)
 * @param {Array} lines - the book's current lines.jsonl entries
 * @param {{entryNumber: string, quantity: number|null, unit: string, description: string}} params
 * @returns {Array} a new lines array with the named line's quantity changed
 */
export function changeLineQuantity(book, lines, params) {
  const { entryNumber, quantity, unit, description } = params;
  if (quantity !== null && quantity !== undefined && (typeof quantity !== "number" || !Number.isFinite(quantity) || quantity < 0)) {
    throw new Error(`changeLineQuantity expects a non-negative number or null, got "${quantity}"`);
  }
  if (quantity) refuseUnlisted(book, "measurableUnitOfMeasure", unit, "changeLineQuantity");
  let found = false;
  const changed = lines.map((line) => {
    if (line.entryNumber !== entryNumber) return line;
    found = true;
    refuseLockedLine(book, line, "changeLineQuantity");
    refuseReversalPair(lines, line, "changeLineQuantity");
    const next = { ...line };
    if (quantity) {
      next.measurableQuantity = quantity;
      next.measurableUnitOfMeasure = unit;
      next.measurableDescription = unit === "miles" ? MILES_DESCRIPTION : description;
    } else {
      delete next.measurableQuantity;
      delete next.measurableUnitOfMeasure;
      delete next.measurableDescription;
    }
    return next;
  });
  if (!found) throw new Error(`No line carries entryNumber ${entryNumber}`);
  return changed;
}

// ── Journal entries, reversal and the audit stamps ───────────────────────────

const ENTRY_TYPES = new Set(["standard", "adjusting", "recurring", "reclassifying", "other"]);

// The account classes whose opening balances a prior period adjustment can
// restate: the balance sheet's.
const BALANCE_SHEET_CLASSES = new Set(["asset", "liability", "equity"]);

// The bank codes a reversal can move to the opposite block: a payment coded
// DR refunds a customer and a receipt coded CR is a refund from a supplier
// (ltdBankPlacement, ltd-layout.js). Any other code lands unanalysed there.
const OPPOSITE_DOCUMENT_TYPE = { "invoice": "credit-note", "credit-note": "invoice" };
const REVERSIBLE_BANK_CODES = new Set(["DR", "CR"]);

// A sale written off as a bad debt is a credit note on this account, so its
// mirror, an invoice there, has no meaning to the sheets.
const BAD_DEBTS_WRITTEN_OFF = accountOfLongCode("ltd", "bad-debts-written-off");

const OPPOSITE_DEBIT_CREDIT = { D: "C", C: "D" };

function penceOf(amount) {
  return Math.round(amount * 100);
}

// diya-gl:revisesFiling as a line carries it: the filed date, and the
// reference where one is given.
function revisingFilingField(revisesFiling) {
  const filedDate = isoDay(revisesFiling?.filedDate);
  if (!isValidIsoDate(filedDate ?? "")) {
    throw new Error(`addJournalEntry expects revisesFiling.filedDate as YYYY-MM-DD, got "${revisesFiling?.filedDate}"`);
  }
  const field = { filedDate };
  if (revisesFiling.reference !== undefined && revisesFiling.reference !== "") field.reference = String(revisesFiling.reference);
  return field;
}

/**
 * Append one journal entry: two or more journal lines under one document
 * reference whose debits equal their credits to the penny, with the reason
 * the entry is made and its GL entry type. The reason is each line's
 * detailComment. An accrual or prepayment that is to reverse names the day
 * in reverseOn, after the entry's own date, and every line carries it as
 * diya-gl:reverseOn. A day inside the book's period writes the reversal
 * with the entry, through reverseEntry dated that day; a day after it is
 * written by the roll forward into the next year's lines. A Company book's entry may not post to an account a
 * register gives its figure (journal-accounts.js).
 *
 * Two kinds of correction of filed accounts (FRS 102 10.21, FRS 105 8.16):
 * - revisesFiling names a current accounts filing (its filed date, and its
 *   reference where it has one). Each line is dated in that filing's period
 *   and carries it as diya-gl:revisesFiling, which opens the period for
 *   revised accounts; recording the revision (recordFiling with revises)
 *   locks it again.
 * - priorPeriodAdjustment corrects an earlier period in this book's
 *   accounts: every line is dated the book's first day, posts to a balance
 *   sheet account of a Company book and carries
 *   diya-gl:priorPeriodAdjustment, and the engine restates the opening
 *   balances, the comparatives, with it.
 * @param {Object} book - parsed book.toml, for its declared accounts
 * @param {Array} lines - the book's current lines.jsonl entries
 * @param {{lines: Array<Object>, documentReference: string, reason: string, entryType: string, reverseOn?: string, revisesFiling?: {filedDate: string, reference?: string}, priorPeriodAdjustment?: boolean}} params
 * @returns {Array} a new lines array with the entry appended
 */
export function addJournalEntry(book, lines, params) {
  const { lines: entryLines, documentReference, reason, entryType, reverseOn, revisesFiling, priorPeriodAdjustment, workings } = params;
  if (typeof reason !== "string" || reason.trim() === "") throw new Error("addJournalEntry needs a reason for the entry");
  if (workings !== undefined && (typeof workings !== "string" || workings.trim() === "")) {
    throw new Error("addJournalEntry expects workings as the text of the calculation behind the entry");
  }
  if (!ENTRY_TYPES.has(entryType))
    throw new Error(`addJournalEntry expects entryType one of ${[...ENTRY_TYPES].join(", ")}, got "${entryType}"`);
  if (typeof documentReference !== "string" || documentReference.trim() === "")
    throw new Error("addJournalEntry needs a documentReference");
  if (documentReference.startsWith("OB-")) {
    throw new Error(`addJournalEntry refuses ${documentReference}: an OB- reference is the opening journal, which the roll forward writes`);
  }
  if (!Array.isArray(entryLines) || entryLines.length < 2) throw new Error("addJournalEntry needs two or more lines");
  const carrier = (lines || []).find((line) => line.sourceJournalID === "journal" && line.documentReference === documentReference);
  if (carrier) {
    throw new Error(
      `addJournalEntry refuses ${documentReference}: journal line ${carrier.entryNumber} already carries it, and the journal lines sharing a reference are one entry`,
    );
  }
  if (reverseOn !== undefined) {
    if (!isValidIsoDate(reverseOn))
      throw new Error(`addJournalEntry expects reverseOn as a valid ISO 8601 date (YYYY-MM-DD), got "${reverseOn}"`);
    for (const line of entryLines) {
      if (!(reverseOn > String(line.postingDate ?? "").slice(0, 10))) {
        throw new Error(
          `addJournalEntry refuses reverseOn ${reverseOn}: it has to fall after the entry's posting date ${line.postingDate}`,
        );
      }
    }
  }
  const declared = declaredAccountCodes(book);
  const isCompany = book?.entityInformation?.["diya-gl:product"] === "Company";
  if (revisesFiling !== undefined && priorPeriodAdjustment) {
    throw new Error(
      "addJournalEntry refuses an entry that both revises a filing and is a prior period adjustment: revised accounts correct the filed period itself",
    );
  }
  if (priorPeriodAdjustment !== undefined && priorPeriodAdjustment !== true && priorPeriodAdjustment !== false) {
    throw new Error(`addJournalEntry expects priorPeriodAdjustment true or false, got "${priorPeriodAdjustment}"`);
  }
  if (priorPeriodAdjustment) {
    if (!isCompany) throw new Error("addJournalEntry records a prior period adjustment in a Company book only");
    if (reverseOn !== undefined)
      throw new Error("addJournalEntry refuses reverseOn on a prior period adjustment, which restates the opening balances");
    const firstDay = isoDay(book.documentInfo?.periodCoveredStart);
    const classes = accountClasses("ltd");
    for (const line of entryLines) {
      if (isoDay(line.postingDate) !== firstDay) {
        throw new Error(`addJournalEntry dates a prior period adjustment on the book's first day, ${firstDay}, got "${line.postingDate}"`);
      }
      if (!BALANCE_SHEET_CLASSES.has(classes.get(String(line.accountMainID))?.accountClass)) {
        throw new Error(
          `addJournalEntry refuses a prior period adjustment on account ${accountNameOf(book, line.accountMainID)}: it restates opening balances, so it posts to balance sheet accounts, the earlier periods' profit through retained earnings`,
        );
      }
    }
  }
  let debit = 0;
  let credit = 0;
  for (const line of entryLines) {
    if (!declared.has(line.accountMainID)) {
      const lead = `addJournalEntry expects an accountMainID declared in the book's own chart, got "${line.accountMainID}".`;
      throw new UnknownAccountError(book, [line.accountMainID], { lead });
    }
    const register = isCompany ? REGISTER_OWNED_ACCOUNTS[String(line.accountMainID)] : undefined;
    if (register) {
      throw new Error(
        `addJournalEntry refuses a journal on account ${accountNameOf(book, line.accountMainID)}: ${register} gives that account its figure`,
      );
    }
    if (line.debitCreditCode === "D") debit += penceOf(line.amount);
    else if (line.debitCreditCode === "C") credit += penceOf(line.amount);
    else throw new Error(`addJournalEntry expects debitCreditCode "D" or "C", got "${line.debitCreditCode}"`);
  }
  if (debit !== credit) {
    throw new Error(`addJournalEntry refuses an entry that does not balance: debits ${debit / 100}, credits ${credit / 100}`);
  }
  const entry = entryLines.map((line) => ({
    ...line,
    sourceJournalID: "journal",
    documentType: "journal",
    documentReference,
    detailComment: reason.trim(),
    entryType,
    ...(reverseOn !== undefined ? { "diya-gl:reverseOn": reverseOn } : {}),
    ...(revisesFiling !== undefined ? { "diya-gl:revisesFiling": revisingFilingField(revisesFiling) } : {}),
    ...(priorPeriodAdjustment ? { "diya-gl:priorPeriodAdjustment": true } : {}),
    ...(workings !== undefined ? { "diya-gl:workings": workings } : {}),
  }));
  if (revisesFiling !== undefined) {
    for (const line of entry) {
      const { reason: refusal } = revisedFilingOf(book, line);
      if (refusal) throw new Error(`addJournalEntry refuses ${line.entryNumber} as a correction for revised accounts: ${refusal}`);
    }
  }
  const { valid, errors } = validateLines(entry, book);
  if (!valid) throw new Error(`addJournalEntry would add an invalid line: ${errors.join("; ")}`);
  for (const line of entry) refuseLockedAddition(book, line, "addJournalEntry");
  const added = [...lines, ...entry];
  const periodEnd = isoDay(book?.documentInfo?.periodCoveredEnd) ?? "";
  if (reverseOn === undefined || !(reverseOn <= periodEnd)) return added;
  return reverseEntry(book, added, {
    entryNumber: entry[0].entryNumber,
    reason: `Reversal of ${documentReference}: ${reason.trim()}`,
    postingDate: reverseOn,
  });
}

// A purchase the chart classes as an asset: the asset schedule reads the
// purchase into the fixed asset register and claims its allowance, which a
// credit note on the same account does not take back out.
function purchaseIsFixedAsset(book, line) {
  const product = PRODUCT_ID_BY_SCHEMA_NAME[book?.entityInformation?.["diya-gl:product"]];
  return product !== undefined && accountClasses(product).get(String(line.accountMainID))?.accountClass === "asset";
}

// The mirror of one line: the same line in its own journal with the opposite
// sign the engine reads, or the reason it has none.
function mirrorOf(book, line) {
  const refuse = (why) => {
    throw new Error(`reverseEntry refuses ${line.entryNumber}: ${why}`);
  };
  if (openingLineKind(book, line)) refuse(`it is an ${openingLineKind(book, line)}, which the roll forward writes`);
  switch (line.sourceJournalID) {
    case "sales":
    case "purchases": {
      if (line.sourceJournalID === "sales" && String(line.accountMainID) === BAD_DEBTS_WRITTEN_OFF) {
        refuse(
          `a sale on ${accountNameOf(book, BAD_DEBTS_WRITTEN_OFF)} is a debt written off, and the sheets read no other kind of line there`,
        );
      }
      if (line.sourceJournalID === "purchases" && purchaseIsFixedAsset(book, line)) {
        refuse(
          `a purchase on ${accountNameOf(book, line.accountMainID)} is a fixed asset the asset schedule capitalises, and a credit note there leaves the asset and its allowance in place`,
        );
      }
      const documentType = OPPOSITE_DOCUMENT_TYPE[line.documentType ?? "invoice"];
      if (!documentType) refuse(`a ${line.sourceJournalID} line of documentType "${line.documentType}" has no opposite form`);
      return { ...line, documentType };
    }
    case "bank":
      if (!REVERSIBLE_BANK_CODES.has(line["diya-gl:bankCode"])) {
        refuse(`bank code ${line["diya-gl:bankCode"]} is not analysed in the opposite block, only DR and CR are`);
      }
      return { ...line, debitCreditCode: OPPOSITE_DEBIT_CREDIT[line.debitCreditCode] };
    case "journal":
      return { ...line, debitCreditCode: OPPOSITE_DEBIT_CREDIT[line.debitCreditCode] };
    default:
      return refuse(`a ${line.sourceJournalID} line has no opposite form`);
  }
}

/**
 * Reverse one entry: for each line carrying the entryNumber (and, for a
 * journal line, each line of its journal entry), add its mirror
 * in the same journal with the opposite sign the engine reads, linked by
 * diya-gl:reversesEntry and carrying the reason. A sales or purchases line
 * reverses as a credit note (or a credit note as an invoice), a bank or
 * journal line with the other debit/credit code. The original line stays.
 * A mirror keeps the reversed line's date unless postingDate is given; a
 * line a filing locks is reversed on a day in a period still open.
 * @param {Object} book - parsed book.toml, for its product
 * @param {Array} lines - the book's current lines.jsonl entries
 * @param {{entryNumber: string, reason: string, postingDate?: string}} params
 * @returns {Array} a new lines array with the mirror lines appended
 */
export function reverseEntry(book, lines, params) {
  const { entryNumber, reason, postingDate } = params;
  if (typeof reason !== "string" || reason.trim() === "") throw new Error("reverseEntry needs a reason for the reversal");
  if (postingDate !== undefined && !isValidIsoDate(postingDate)) {
    throw new Error(`reverseEntry expects postingDate as a valid ISO 8601 date (YYYY-MM-DD), got "${postingDate}"`);
  }
  const named = lines.filter((line) => line.entryNumber === entryNumber);
  if (named.length === 0) throw new Error(`No line carries entryNumber ${entryNumber}`);
  // A journal line is one leg of its entry, the journal lines sharing its
  // document reference; reversing one leg alone leaves the entry unbalanced.
  const entryReferences = new Set(named.filter((line) => line.sourceJournalID === "journal").map((line) => line.documentReference));
  const reversed = lines.filter(
    (line) => line.entryNumber === entryNumber || (line.sourceJournalID === "journal" && entryReferences.has(line.documentReference)),
  );
  const reversedNumbers = new Set(reversed.map((line) => line.entryNumber));
  if (lines.some((line) => reversedNumbers.has(line["diya-gl:reversesEntry"]))) throw new Error(`${entryNumber} is already reversed`);
  if (reversed.some((line) => line["diya-gl:reversesEntry"] !== undefined)) {
    throw new Error(`reverseEntry refuses ${entryNumber}: it is itself a reversal`);
  }
  const matched = reversed.find((line) => line[MATCH_FIELD]);
  if (matched) throw new Error(`reverseEntry refuses ${entryNumber}. ${takeItsMatchOffFirst(matched)}`);
  const taken = new Set(lines.map((line) => line.entryNumber));
  const nextNumber = (reversedNumber) => {
    let suffix = 1;
    while (taken.has(`${reversedNumber}-R${suffix}`)) suffix += 1;
    const number = `${reversedNumber}-R${suffix}`;
    taken.add(number);
    return number;
  };
  const mirrors = reversed.map((line) => {
    const mirror = {
      ...mirrorOf(book, line),
      "entryNumber": nextNumber(line.entryNumber),
      "diya-gl:reversesEntry": line.entryNumber,
      "detailComment": reason.trim(),
    };
    if (postingDate !== undefined) mirror.postingDate = postingDate;
    delete mirror.lineNumber;
    delete mirror["diya-gl:reverseOn"];
    refuseLockedAddition(book, mirror, "reverseEntry");
    return mirror;
  });
  const { valid, errors } = validateLines(mirrors, book);
  if (!valid) throw new Error(`reverseEntry would add an invalid line: ${errors.join("; ")}`);
  return [...lines, ...mirrors];
}

// ── Due dates and payment terms ─────────────────────────────────────────

/**
 * Set or remove the day a sale or purchase is due to be paid, identified by
 * its entryNumber. A due date of null removes it, so the book's payment terms
 * set the day again. Refuses a day before the line's own postingDate.
 * @param {Object} book - parsed book.toml, for its filings
 * @param {Array} lines - the book's current lines.jsonl entries
 * @param {{entryNumber: string, dueDate: string|null}} params
 * @returns {Array} a new lines array with the line's due date set
 */
export function setLineDueDate(book, lines, params) {
  const { entryNumber, dueDate } = params;
  if (dueDate !== null && !isValidIsoDate(dueDate))
    throw new Error(`setLineDueDate expects dueDate as YYYY-MM-DD or null, got "${dueDate}"`);
  let found = false;
  const changed = lines.map((line) => {
    if (line.entryNumber !== entryNumber) return line;
    found = true;
    if (line.sourceJournalID !== "sales" && line.sourceJournalID !== "purchases") {
      throw new Error(`setLineDueDate refuses ${entryNumber}: only a sale or purchase is due to be paid`);
    }
    if (dueDate !== null && dueDate < line.postingDate) {
      throw new Error(`setLineDueDate refuses ${entryNumber}: ${dueDate} is before its postingDate ${line.postingDate}`);
    }
    const { "diya-gl:dueDate": _previous, ...rest } = line;
    return dueDate === null ? rest : { ...rest, "diya-gl:dueDate": dueDate };
  });
  if (!found) throw new Error(`No line carries entryNumber ${entryNumber}`);
  return changed;
}

/**
 * Set the days after an invoice that a sale or purchase with no due date of
 * its own is due. Either may be left out, and then it is 30 days.
 * @param {Object} book - parsed book.toml
 * @param {Array} lines - the book's current lines.jsonl entries (unchanged)
 * @param {{salesDays?: number, purchasesDays?: number}} params
 * @returns {Object} a new book carrying the terms
 */
export function setPaymentTerms(book, lines, params) {
  const terms = {};
  for (const key of ["salesDays", "purchasesDays"]) {
    if (params[key] === undefined) continue;
    if (!Number.isInteger(params[key]) || params[key] < 0)
      throw new Error(`setPaymentTerms expects ${key} as a whole number of days, got "${params[key]}"`);
    terms[key] = params[key];
  }
  const { "diya-gl:paymentTerms": _previous, ...rest } = book;
  const changed = Object.keys(terms).length > 0 ? { ...rest, "diya-gl:paymentTerms": terms } : rest;
  const { valid, errors } = validateBook(changed);
  if (!valid) throw new Error(`setPaymentTerms would leave the book invalid: ${errors.join("; ")}`);
  return changed;
}

// ── Projects ────────────────────────────────────────────────────────────

/**
 * Add a project to the register, or replace the one with its projectID.
 * @param {Object} book
 * @param {Array} lines - the book's current lines (unchanged)
 * @param {{project: {projectID: string, name: string, kind?: string, funder?: string, reference?: string, startDate?: string, endDate?: string}}} params
 * @returns {Object} the new book
 */
export function setProject(book, lines, { project }) {
  if (!project || typeof project.projectID !== "string") throw new Error("setProject expects a project with a projectID");
  const projects = book.projects || [];
  const at = projects.findIndex((existing) => existing.projectID === project.projectID);
  const changed = { ...book, projects: at < 0 ? [...projects, project] : projects.map((existing, i) => (i === at ? project : existing)) };
  const { valid, errors } = validateBook(changed);
  if (!valid) throw new Error(`setProject would leave the book invalid: ${errors.join("; ")}`);
  return changed;
}

/**
 * Remove a project from the register. Refused while a line names it.
 * @param {Object} book
 * @param {Array} lines
 * @param {{projectID: string}} params
 * @returns {Object} the new book
 */
export function removeProject(book, lines, { projectID }) {
  const projects = book.projects || [];
  if (!projects.some((project) => project.projectID === projectID))
    throw new Error(`removeProject: no project has projectID "${projectID}"`);
  const tagged = lines.filter((line) => line["diya-gl:projectID"] === projectID).map((line) => line.entryNumber);
  if (tagged.length > 0) throw new Error(`removeProject refuses ${projectID}: lines ${tagged.join(", ")} name it`);
  const kept = projects.filter((project) => project.projectID !== projectID);
  const { projects: _projects, ...rest } = book;
  return kept.length > 0 ? { ...rest, projects: kept } : rest;
}

/**
 * Tag a line with a project from the register, or untag it with null. Every
 * line of the entry is tagged, so an entry's legs stay together.
 * @param {Object} book
 * @param {Array} lines
 * @param {{entryNumber: string, projectID: string|null}} params
 * @returns {Array} the new lines
 */
export function setLineProject(book, lines, { entryNumber, projectID }) {
  if (projectID !== null && !(book.projects || []).some((project) => project.projectID === projectID))
    throw new Error(`setLineProject: no project has projectID "${projectID}"`);
  let found = false;
  const changed = lines.map((line) => {
    if (line.entryNumber !== entryNumber) return line;
    found = true;
    const { "diya-gl:projectID": _previous, ...rest } = line;
    return projectID === null ? rest : { ...rest, "diya-gl:projectID": projectID };
  });
  if (!found) throw new Error(`No line carries entryNumber ${entryNumber}`);
  return changed;
}

// ── Budget ──────────────────────────────────────────────────────────────

/**
 * Set the budget (or forecast) for one account in one month, replacing the
 * row for the same account, month and kind, or remove it with a null amount.
 * @param {Object} book
 * @param {Array} lines - the book's current lines (unchanged)
 * @param {{accountMainID: string, month: string, amount: number|null, kind?: "budget"|"forecast"}} params - amount is the figure as the profit and loss account shows it: income and expense both positive
 * @returns {Object} the new book
 */
export function setBudget(book, lines, { accountMainID, month, amount, kind }) {
  if (typeof accountMainID !== "string" || accountMainID === "") throw new Error("setBudget expects the accountMainID of the account");
  if (amount !== null && (typeof amount !== "number" || !Number.isFinite(amount)))
    throw new Error("setBudget expects amount as a number, or null to remove the row");
  const rows = book.budget || [];
  const same = (row) => row.accountMainID === accountMainID && row.month === month && (row.kind ?? "budget") === (kind ?? "budget");
  const { budget: _budget, ...rest } = book;
  if (amount === null) {
    if (!rows.some(same)) throw new Error(`setBudget: no budget row for ${accountMainID} in ${month}`);
    const kept = rows.filter((row) => !same(row));
    return kept.length > 0 ? { ...rest, budget: kept } : rest;
  }
  refuseUnknownAccounts(book, [], [accountMainID]);
  const row = { accountMainID, month, amount, ...(kind !== undefined && { kind }) };
  const at = rows.findIndex(same);
  const changed = { ...book, budget: at < 0 ? [...rows, row] : rows.map((existing, i) => (i === at ? row : existing)) };
  const { valid, errors } = validateBook(changed);
  if (!valid) throw new Error(`setBudget would leave the book invalid: ${errors.join("; ")}`);
  return changed;
}

// ── Retention ───────────────────────────────────────────────────────────

/**
 * Keep the book past the day the law asks for, with the reason (an HMRC
 * enquiry still open, a grant's conditions); null goes back to the law's day.
 * @param {Object} book
 * @param {Array} lines
 * @param {{keepUntil: {date: string, reason: string}|null}} params
 * @returns {Object} the new book
 */
export function setKeepUntil(book, lines, { keepUntil }) {
  const { "diya-gl:keepUntil": _previous, ...rest } = book;
  if (keepUntil === null) return rest;
  if (!isValidIsoDate(keepUntil?.date))
    throw new Error(`setKeepUntil expects keepUntil.date as an ISO 8601 date, got "${keepUntil?.date}"`);
  if (typeof keepUntil.reason !== "string" || keepUntil.reason.trim() === "")
    throw new Error("setKeepUntil needs the reason the book is kept that long");
  const changed = { ...rest, "diya-gl:keepUntil": { date: keepUntil.date, reason: keepUntil.reason } };
  const { valid, errors } = validateBook(changed);
  if (!valid) throw new Error(`setKeepUntil would leave the book invalid: ${errors.join("; ")}`);
  return changed;
}

// ── Bank matches and match rules ────────────────────────────────────────

const MATCH_STATES = ["suggested", "confirmed"];

function bankLineOf(lines, entryNumber, edit) {
  const line = lines.find((candidate) => candidate.entryNumber === entryNumber);
  if (!line) throw new Error(`No line carries entryNumber ${entryNumber}`);
  if (line.sourceJournalID !== "bank")
    throw new Error(`${edit} refuses ${entryNumber}: only a bank line settles a sale, purchase, refund or tax`);
  return line;
}

function withMatch(lines, entryNumber, match) {
  return lines.map((line) => {
    if (line.entryNumber !== entryNumber) return line;
    const { [MATCH_FIELD]: _previous, ...rest } = line;
    return match === undefined ? rest : { ...rest, [MATCH_FIELD]: match };
  });
}

/**
 * Store the match between a bank line and what its money settles, suggested
 * or confirmed, replacing any match the bank line carried. An entry names a
 * sale, purchase, credit note, payslip or tax journal line by its
 * entryNumber, or a filed VAT return by its periodEnd in vatReturn (see
 * settleables in diya-gl-match.js). The money goes the right way for each
 * entry; the entries' amounts add up to the bank line's amount; and nothing
 * is settled by confirmed matches beyond what it owes. A match moves no
 * figure, so a bank line in a filed period can carry one.
 * @param {Object} book - parsed book.toml, for its filed VAT returns
 * @param {Array} lines - the book's current lines.jsonl entries
 * @param {{entryNumber: string, entries: Array<{entryNumber?: string, vatReturn?: string, amount: number}>, state: "suggested"|"confirmed", reasons?: string[]}} params
 * @returns {Array} a new lines array with the bank line's match set
 */
export function setMatch(book, lines, params) {
  const { entryNumber, entries, state, reasons } = params;
  bankLineOf(lines, entryNumber, "setMatch");
  if (!MATCH_STATES.includes(state)) throw new Error(`setMatch expects state "suggested" or "confirmed", got "${state}"`);
  if (!Array.isArray(entries) || entries.length === 0) throw new Error("setMatch expects the entries the bank line settles");
  for (const entry of entries) {
    const names = typeof entry?.entryNumber === "string" ? !("vatReturn" in entry) : /^\d{4}-\d{2}-\d{2}$/.test(entry?.vatReturn);
    if (!names || typeof entry.amount !== "number" || !(entry.amount > 0)) {
      throw new Error(`setMatch expects each entry as { entryNumber or vatReturn, amount above zero }, got ${JSON.stringify(entry)}`);
    }
  }
  if (reasons !== undefined && (!Array.isArray(reasons) || reasons.some((reason) => typeof reason !== "string"))) {
    throw new Error("setMatch expects reasons as an array of sentences");
  }
  const match = {
    state,
    entries: entries.map(({ entryNumber: settled, vatReturn, amount }) =>
      vatReturn !== undefined ? { vatReturn, amount } : { entryNumber: settled, amount },
    ),
    ...(reasons !== undefined && { reasons }),
  };
  const changed = withMatch(lines, entryNumber, match);
  const before = matchFaults(lines, book);
  const faults = matchFaults(changed, book).filter((fault) => !before.includes(fault));
  if (faults.length > 0) throw new Error(`setMatch refuses ${entryNumber}: ${faults.join("; ")}`);
  return changed;
}

/**
 * Confirm the suggested match a bank line carries: the person agrees the
 * money settles the entries it names.
 * @param {Object} book - parsed book.toml, for its filed VAT returns
 * @param {Array} lines - the book's current lines.jsonl entries
 * @param {{entryNumber: string}} params - the bank line's entryNumber
 * @returns {Array} a new lines array with the match confirmed
 */
export function confirmMatch(book, lines, params) {
  const { entryNumber } = params;
  const line = bankLineOf(lines, entryNumber, "confirmMatch");
  const match = line[MATCH_FIELD];
  if (!match) throw new Error(`confirmMatch refuses ${entryNumber}: it carries no match to confirm`);
  if (match.state === "confirmed") throw new Error(`confirmMatch refuses ${entryNumber}: its match is already confirmed`);
  return setMatch(book, lines, { entryNumber, entries: match.entries, state: "confirmed", reasons: match.reasons });
}

/**
 * Take a bank line's match away, suggested or confirmed: the line is
 * unmatched again and what it settled is open again.
 * @param {Object} book - parsed book.toml (unused; see addSaleLine)
 * @param {Array} lines - the book's current lines.jsonl entries
 * @param {{entryNumber: string}} params - the bank line's entryNumber
 * @returns {Array} a new lines array with the match removed
 */
export function clearMatch(book, lines, params) {
  const { entryNumber } = params;
  const line = bankLineOf(lines, entryNumber, "clearMatch");
  if (!line[MATCH_FIELD]) throw new Error(`clearMatch refuses ${entryNumber}: it carries no match`);
  return withMatch(lines, entryNumber, undefined);
}

/**
 * Save a match rule, such as "SHELL is fuel", replacing the rule of the same
 * ruleID. Refuses a rule whose account the chart does not declare.
 * @param {Object} book - parsed book.toml
 * @param {Array} lines - the book's current lines.jsonl entries (unchanged)
 * @param {{rule: {ruleID: string, contains: string, costKind: string, direction?: "in"|"out", accountMainID?: string, detailComment?: string}}} params
 * @returns {Object} a new book carrying the rule
 */
export function setMatchRule(book, lines, params) {
  const { rule } = params;
  if (!rule || typeof rule.ruleID !== "string") throw new Error("setMatchRule expects a rule with a ruleID");
  if (rule.accountMainID !== undefined) refuseUndeclaredAccount(book, rule.accountMainID, "setMatchRule");
  const rules = book[MATCH_RULES_FIELD] || [];
  const at = rules.findIndex((existing) => existing.ruleID === rule.ruleID);
  const changed = { ...book, [MATCH_RULES_FIELD]: at < 0 ? [...rules, rule] : rules.map((existing, i) => (i === at ? rule : existing)) };
  const { valid, errors } = validateBook(changed);
  if (!valid) throw new Error(`setMatchRule would leave the book invalid: ${errors.join("; ")}`);
  return changed;
}

/**
 * Remove a saved match rule by its ruleID. The matches it suggested stay as
 * they are.
 * @param {Object} book - parsed book.toml
 * @param {Array} lines - the book's current lines.jsonl entries (unchanged)
 * @param {{ruleID: string}} params
 * @returns {Object} a new book without the rule
 */
export function removeMatchRule(book, lines, params) {
  const { ruleID } = params;
  const rules = book[MATCH_RULES_FIELD] || [];
  if (!rules.some((rule) => rule.ruleID === ruleID)) throw new Error(`removeMatchRule: no rule has ruleID "${ruleID}"`);
  const kept = rules.filter((rule) => rule.ruleID !== ruleID);
  const { [MATCH_RULES_FIELD]: _rules, ...rest } = book;
  return kept.length > 0 ? { ...rest, [MATCH_RULES_FIELD]: kept } : rest;
}

/**
 * Run one line edit and stamp each line it adds or changes with the day it
 * was entered and who entered it. A line the edit leaves as it was keeps its
 * own stamps.
 * @param {Function} edit - a line edit taking (book, lines, params)
 * @param {Object} book
 * @param {Array} lines
 * @param {Object} params - the edit's own params
 * @param {{author: string, today?: string}} entry - who makes the edit, and the day (YYYY-MM-DD, default today)
 * @returns {Array} the edited lines, stamped
 */
export function enteredEdit(edit, book, lines, params, { author, today = new Date().toISOString().slice(0, 10) }) {
  if (typeof author !== "string" || author.trim() === "") throw new Error("An edit needs the author who makes it");
  const before = new Set(lines);
  return edit(book, lines, params).map((line) => (before.has(line) ? line : { ...line, enteredDate: today, enteredBy: author.trim() }));
}

// The lines an approval or the workings of an entry apply to: a journal
// line's whole entry (the journal lines sharing its document reference),
// any other line alone.
function entryLinesOf(lines, line) {
  if (line.sourceJournalID !== "journal") return [line];
  return lines.filter((one) => one.sourceJournalID === "journal" && one.documentReference === line.documentReference);
}

/**
 * Approve a line, or every line of the journal entry it is one line of: a
 * line edit that marks diya-gl:approvedBy and diya-gl:approvedDate. It
 * changes no figure, so a filing or a period close does not refuse it.
 * Refuses a line already approved.
 * @param {Object} book
 * @param {Array} lines
 * @param {{entryNumber: string, approver: string, approvedDate?: string}} params
 *   - approvedDate defaults to today
 * @returns {Array}
 */
export function approveEntry(book, lines, params) {
  const { entryNumber, approver, approvedDate = new Date().toISOString().slice(0, 10) } = params;
  if (typeof approver !== "string" || approver.trim() === "") throw new Error("approveEntry needs the approver's name");
  if (!isValidIsoDate(approvedDate)) throw new Error(`approveEntry expects approvedDate as YYYY-MM-DD, got "${approvedDate}"`);
  const line = lines.find((one) => one.entryNumber === entryNumber);
  if (!line) throw new Error(`No line carries entryNumber ${entryNumber}`);
  const entry = new Set(entryLinesOf(lines, line));
  const approved = [...entry].find((one) => one["diya-gl:approvedBy"] !== undefined);
  if (approved) {
    throw new Error(
      `approveEntry refuses ${entryNumber}: ${approved.entryNumber} is already approved by ${approved["diya-gl:approvedBy"]}`,
    );
  }
  return lines.map((one) =>
    entry.has(one) ? { ...one, "diya-gl:approvedBy": approver.trim(), "diya-gl:approvedDate": approvedDate } : one,
  );
}

/**
 * Set the workings of a journal entry: the calculation behind it, written to
 * each of its lines as diya-gl:workings. It changes no figure, so a filing
 * or a period close does not refuse it.
 * @param {Object} book
 * @param {Array} lines
 * @param {{documentReference: string, workings: string}} params
 * @returns {Array}
 */
export function setEntryWorkings(book, lines, params) {
  const { documentReference, workings } = params;
  if (typeof workings !== "string" || workings.trim() === "") {
    throw new Error("setEntryWorkings expects workings as the text of the calculation behind the entry");
  }
  const carries = (line) => line.sourceJournalID === "journal" && line.documentReference === documentReference;
  if (!lines.some(carries)) throw new Error(`setEntryWorkings finds no journal entry with documentReference ${documentReference}`);
  return lines.map((line) => (carries(line) ? { ...line, "diya-gl:workings": workings } : line));
}
