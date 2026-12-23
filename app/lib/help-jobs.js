// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// help-jobs.js — the jobs a reader comes to the help pages for, each with the
// manual section that does it for each product, and the walk-through's step for
// the Basic Sole Trader. The product landing pages, the task index and the help
// page's first links are all made from this one list.

// main: on the help page itself. sections: product to its manual's heading id.
// walkThrough: the heading id in the Basic Sole Trader walk-through.
export const HELP_JOBS = [
  {
    id: "open-the-workbook",
    title: "Download and open the workbook",
    sections: {
      bst: "bst-download-and-install",
      se: "se-download-and-install",
      ltd: "ltd-dates",
      taxi: "taxi-download-and-install",
      payslip: "payslip-save",
    },
    walkThrough: "bst-start-download",
  },
  {
    id: "business-details",
    title: "Enter your business details",
    sections: {
      bst: "bst-business-details",
      se: "se-business-details",
      ltd: "ltd-corporate-details",
      taxi: "taxi-business-details",
      payslip: "payslip-business-details",
    },
    walkThrough: "bst-start-business-details",
  },
  {
    id: "opening-balances",
    title: "Enter what you start the year with",
    sections: {
      bst: "bst-opening-debtors-and-creditors",
      se: "se-opening-balances",
      ltd: "ltd-opening-balance-sheet",
      taxi: "taxi-existing-vehicles",
    },
    walkThrough: "bst-start-opening-position",
  },
  {
    id: "record-a-sale",
    title: "Record a sale",
    main: true,
    sections: { bst: "bst-sales-entry", se: "se-sales-entry", ltd: "ltd-sales", taxi: "taxi-sales-entry" },
    walkThrough: "bst-start-first-sales",
  },
  { id: "sales-invoice", title: "Make a sales invoice", sections: { se: "se-invoice-produce", ltd: "ltd-sales-invoice" } },
  {
    id: "record-a-purchase",
    title: "Record a purchase",
    sections: { bst: "bst-purchases-entry", se: "se-purchases-entry", ltd: "ltd-purchases", taxi: "taxi-purchases-entry" },
    walkThrough: "bst-start-first-purchases",
  },
  {
    id: "mileage",
    title: "Claim business mileage",
    sections: { bst: "bst-purchases-mileage-allowances", se: "se-mileage-line", taxi: "taxi-mileage-or-actual-costs" },
    walkThrough: "bst-start-mileage",
  },
  { id: "bank", title: "Reconcile the bank", sections: { se: "se-bank-reconciliation", ltd: "ltd-bank-reconciliation" } },
  {
    id: "fixed-assets",
    title: "Record fixed assets",
    sections: { bst: "bst-fixed-assets", se: "se-fixed-assets", ltd: "ltd-fixed-assets", taxi: "taxi-fixed-assets" },
    walkThrough: "bst-start-van",
  },
  { id: "add-an-employee", title: "Add an employee", sections: { payslip: "payslip-add-employee" } },
  { id: "payroll", title: "Run the payroll", sections: { se: "se-payroll-run", ltd: "ltd-payroll", payslip: "payslip-pay-run-monthly" } },
  { id: "print-a-payslip", title: "Print a payslip", sections: { payslip: "payslip-print" } },
  { id: "pay-hmrc", title: "Pay HMRC the PAYE and National Insurance", sections: { se: "se-payroll-paye", payslip: "payslip-pay-hmrc" } },
  { id: "dividends", title: "Pay a dividend", sections: { ltd: "ltd-dividends" } },
  { id: "directors-loan", title: "Keep the director's loan account", sections: { ltd: "ltd-directors-loan" } },
  {
    id: "month-end",
    title: "Do the month end",
    sections: { bst: "bst-month-end", se: "se-month-end", ltd: "ltd-month-end", taxi: "taxi-month-end" },
    walkThrough: "bst-start-months",
  },
  { id: "vat-return", title: "Do the VAT return", main: true, sections: { se: "se-vat-filing", ltd: "ltd-filing-vat" } },
  {
    id: "quarterly-updates",
    title: "Get ready for quarterly updates to HMRC",
    sections: { bst: "bst-making-tax-digital", se: "se-making-tax-digital", taxi: "taxi-making-tax-digital" },
  },
  {
    id: "year-end",
    title: "Close the year",
    main: true,
    sections: {
      bst: "bst-year-end",
      se: "se-year-end",
      ltd: "ltd-year-end",
      taxi: "taxi-year-end",
      payslip: "payslip-leavers-and-new-year",
    },
    walkThrough: "bst-start-closing-stock",
  },
  {
    id: "tax-return",
    title: "Fill in the tax return",
    sections: {
      bst: "bst-self-employment-tax-return-short",
      se: "se-year-end-tax-return",
      ltd: "ltd-filing-company-tax-return",
      taxi: "taxi-se-short",
    },
    walkThrough: "bst-start-se-short",
  },
  { id: "company-accounts", title: "File the accounts at Companies House", sections: { ltd: "ltd-filing-accounts" } },
  {
    id: "next-year",
    title: "Start next year's workbook",
    main: true,
    sections: { se: "se-next-year", ltd: "ltd-next-year", taxi: "taxi-next-year", payslip: "payslip-leavers-and-new-year" },
    walkThrough: "bst-start-next-year",
  },
];
