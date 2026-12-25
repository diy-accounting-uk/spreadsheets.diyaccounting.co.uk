// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// lines-without-a-place.js — the posted lines of a book's year that its
// product's workbook has no column or sheet for, such as business
// entertainment in a Basic Sole Trader workbook. The book keeps them and the
// returns take them, so whoever writes the workbook names them.

import { leftOutLine } from "./calculators/itsa-records.js";
import { PRODUCT_FILTERS, PURCHASE_CODE_MAPS } from "./diya-gl-loader.js";
import { journalEntryRegister } from "./journal-accounts.js";
import { BANK_ACCOUNT_FILES } from "./ltd-layout.js";
import { postedLines } from "./posting-status.js";
import { payslipLines } from "./product-sheets/payslips.js";
import { SALES_CODE_MAP, isStraddlingLine, signedAmount } from "./scenario-extractor.js";
import { linesTheYearCounts } from "./year-lines.js";
import { propertyAccount } from "./property-accounts.js";

// The products whose workbooks hold a VAT return, with sheets for the lines
// of a VAT period either side of the year.
const HOLDS_VAT_RETURNS = new Set(["se", "ltd"]);

function hasColumn(product, line) {
  const account = String(line.accountMainID);
  if (line.sourceJournalID === "sales") return SALES_CODE_MAP[account] !== undefined;
  if (line.sourceJournalID === "purchases") return PURCHASE_CODE_MAPS[product][account] !== undefined;
  if (line.sourceJournalID === "bank" && product === "ltd")
    return BANK_ACCOUNT_FILES[line["diya-gl:bankAccountID"] ?? account] !== undefined;
  return true;
}

const REASONS = {
  sales: "the workbook has no column for its account.",
  purchases: "the workbook has no column for its account.",
  bank: "the workbook has no sheet for its bank account.",
  payroll: "the workbook has no payslips.",
  journal: "the workbook has no sheet for its journal entry.",
};

const hasPayslipRow = (employees, line) =>
  payslipLines(employees, [{ employeeID: line["diya-gl:employeeID"], name: line.detailComment }]).some(Boolean);

function reasonWithoutAPlace(book, product, line, lines) {
  if (isStraddlingLine(line)) {
    if (HOLDS_VAT_RETURNS.has(product) && !propertyAccount(line.accountMainID)) return null;
    return "the workbook has no sheet for its VAT period.";
  }
  if (PRODUCT_FILTERS[product]([line]).length === 0 || !hasColumn(product, line)) return REASONS[line.sourceJournalID];
  if (product === "ltd" && line.sourceJournalID === "payroll" && !hasPayslipRow(book.employees || [], line))
    return "the workbook has no payslip row for its employee.";
  const owned = product === "ltd" ? journalEntryRegister(line, lines) : undefined;
  return owned ? `its journal entry is on ${owned.account}, whose figure comes from ${owned.register}.` : null;
}

/**
 * The posted lines of the book's year that the workbook does not hold.
 * @param {Object} book
 * @param {Array} lines
 * @param {string} product - bst, taxi, se or ltd
 * @returns {Array<{entryNumber: string|null, date: string, account: string, counterparty: string|null, amount: number, reason: string}>}
 */
export function linesWithoutAPlace(book, lines, product) {
  const counted = postedLines(linesTheYearCounts(book, lines));
  return counted.flatMap((line) => {
    const reason = reasonWithoutAPlace(book, product, line, counted);
    return reason ? [leftOutLine(line, signedAmount(line), reason)] : [];
  });
}
