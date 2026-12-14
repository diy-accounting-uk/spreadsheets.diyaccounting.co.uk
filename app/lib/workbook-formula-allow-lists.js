// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// workbook-formula-allow-lists.js — for each template, the formula cells the
// writer may turn into a value when it writes a book into the workbook, each
// with the reason. Any other template formula cell a written workbook holds
// as a value is a fault (formulaKeepingProblems in workbook-integrity.js).
// Sheets are named as the template names them; the writer's month tabs are
// matched to them by position.

const MONTHS = "(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)";
const MONTH_SHEET = new RegExp(`^${MONTHS}$`);

const CODE_LETTER = "the code letter or code the writer enters in place of the prompt the formula shows";
const OUTSTANDING = "the outstanding amount the writer enters for each opening or closing debtor or creditor";
const PAY_RUN = "the pay date, employee and pay figures the writer enters for each pay run";
const STOCK_COUNT = "the closing stock count the book records";
const NIL_VAT = "the nil VAT the writer enters for a zero-rated or exempt line in place of the row's VAT formula";
const STRADDLING_SHEET = /^[SP]0[2-6]Y[12]$/;

const PAYSLIPS = [
  { sheets: MONTH_SHEET, range: "F49:F76", reason: PAY_RUN },
  { sheets: MONTH_SHEET, range: "M49:M76", reason: PAY_RUN },
  { sheets: MONTH_SHEET, range: "R49:R76", reason: PAY_RUN },
];

/** The allow-list of each template, keyed by its path under app/templates. */
export const FORMULA_ALLOW_LISTS = {
  "ltd/Financialaccounts.xlsx": [{ sheets: /^Stock$/, range: "AB30:AB30", reason: STOCK_COUNT }],
  "ltd/Sales.xlsx": [
    { sheets: MONTH_SHEET, range: "E5:E300", reason: CODE_LETTER },
    { sheets: MONTH_SHEET, range: "G5:G300", reason: NIL_VAT },
    { sheets: /^(?:Opening|Closing)Debtors$/, range: "H5:H300", reason: OUTSTANDING },
  ],
  "ltd/Purchases.xlsx": [
    { sheets: MONTH_SHEET, range: "E5:E300", reason: CODE_LETTER },
    { sheets: MONTH_SHEET, range: "G5:G300", reason: NIL_VAT },
    { sheets: /^(?:Opening|Closing)Creditors$/, range: "H5:H200", reason: OUTSTANDING },
  ],
  "ltd/Currentaccount.xlsx": [
    { sheets: MONTH_SHEET, range: "E6:E200", reason: CODE_LETTER },
    { sheets: MONTH_SHEET, range: "W6:W200", reason: CODE_LETTER },
  ],
  "ltd/Savingaccount.xlsx": [
    { sheets: MONTH_SHEET, range: "E6:E200", reason: CODE_LETTER },
    { sheets: MONTH_SHEET, range: "W6:W200", reason: CODE_LETTER },
  ],
  "ltd/Cashaccount.xlsx": [
    { sheets: MONTH_SHEET, range: "E6:E200", reason: CODE_LETTER },
    { sheets: MONTH_SHEET, range: "T6:T200", reason: CODE_LETTER },
  ],
  "ltd/Creditcardaccount.xlsx": [
    { sheets: MONTH_SHEET, range: "E6:E200", reason: CODE_LETTER },
    { sheets: MONTH_SHEET, range: "W6:W200", reason: CODE_LETTER },
  ],
  "ltd/Vatreturns.xlsx": [{ sheets: STRADDLING_SHEET, range: "G5:G300", reason: NIL_VAT }],
  "ltd/Payslips.xlsx": PAYSLIPS,
  "ltd/Fixedassets.xlsx": [],
  "ltd/Companysecretary.xlsx": [],
  "ltd/Salesinvoice.xlsx": [],
  "ltd/expensesform.xlsx": [],
  "se/Financialaccounts.xlsx": [{ sheets: /^StockControl$/, range: "AB30:AB30", reason: STOCK_COUNT }],
  "se/Sales.xlsx": [
    { sheets: MONTH_SHEET, range: "F5:F300", reason: CODE_LETTER },
    { sheets: MONTH_SHEET, range: "H5:H300", reason: NIL_VAT },
  ],
  "se/Purchases.xlsx": [
    { sheets: MONTH_SHEET, range: "F5:F300", reason: CODE_LETTER },
    { sheets: MONTH_SHEET, range: "H5:H300", reason: NIL_VAT },
  ],
  "se/Bank.xlsx": [
    { sheets: MONTH_SHEET, range: "E6:E200", reason: CODE_LETTER },
    { sheets: MONTH_SHEET, range: "S6:S200", reason: CODE_LETTER },
  ],
  "se/Cash.xlsx": [
    { sheets: MONTH_SHEET, range: "E6:E200", reason: CODE_LETTER },
    { sheets: MONTH_SHEET, range: "P6:P200", reason: CODE_LETTER },
  ],
  "se/Vat.xlsx": [
    { sheets: /^S0[2-6]Y[12]$/, range: "F5:F300", reason: NIL_VAT },
    { sheets: /^P0[2-6]Y[12]$/, range: "H5:H300", reason: NIL_VAT },
  ],
  "se/Payslips.xlsx": PAYSLIPS,
  "se/Fixedassets.xlsx": [],
  "se/Salesinvoice.xlsx": [],
  "bst/bst-excel.xlsx": [
    { sheets: new RegExp(`^Purchases${MONTHS}$`), range: "E5:E300", reason: CODE_LETTER },
    { sheets: /^PurchasesStock$/, range: "D30:D30", reason: STOCK_COUNT },
  ],
  "taxi/taxi-excel.xlsx": [
    { sheets: new RegExp(`^Sales${MONTHS}$`), range: "A5:B120", reason: "the dates the writer fills in for each day of the month" },
    {
      sheets: new RegExp(`^Sales${MONTHS}$`),
      range: "E5:F120",
      reason: "the week totals, which the writer moves to each week's own last row when it fills in the month's dates",
    },
    { sheets: new RegExp(`^Purchases${MONTHS}$`), range: "D5:D300", reason: CODE_LETTER },
  ],
};

/** The template path under app/templates that a written workbook of a product comes from. */
export function templateOf(product, fileName) {
  if (product === "bst") return "bst/bst-excel.xlsx";
  if (product === "taxi") return "taxi/taxi-excel.xlsx";
  return `${product}/${fileName}`;
}
