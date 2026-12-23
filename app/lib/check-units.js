// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// check-units.js — what an engine check's expected and actual values count.
// Most checks compare money. The rest compare a date (an Excel serial), a
// length of time, a rate or a plain number, and a reader shown "£365.00" for
// a number of days cannot tell what failed.

// The first pattern a check's name matches gives its unit.
//   date    an Excel date serial
//   rate    a fraction, 0.2 for 20%
//   percent a number of per cent, 20 for 20%
//   pence   pounds a mile, 0.45 for 45p
//   weekly  pounds a week
//   number  an identifier, a year or a count
const UNIT_PATTERNS = [
  ["days", /accounting period is twelve months|two tax rows (together )?span/],
  ["months", /months of actual trade|^VAT: Q\d+ ends a quarter after|cover every month of the accounting year/],
  ["miles", /business miles (carried|pooled)|mileage (higher rate limit|lower rate start)/i],
  ["pence", /mileage (higher|lower) rate pence|^Expenses form .*mileage rate/i],
  ["weekly", /NI Class 2 (Weekly )?Rate/],

  ["date", /^Admin: (year-end seed|first financial year row|second financial year row)/],
  ["date", /^CT: working sheet heading (starts|ends)|^CT600: return period (starts|ends)/],
  ["date", /^(Published P&L|Fixed asset note|Directors' report): year end = /],
  ["date", /^Published balance sheet: date = |^Board minute: meeting date/],
  ["date", / dates .+'s appointment$|'s shareholding on the date /],
  ["date", /^Payslips print: the (payment date|period ends)|: wages paid date$|wages paid date$/],
  ["date", /payroll month \d+ opens on the first day|the monthly payroll opens in|^Payslips!Payment [BC]\d+ tax month/],
  ["date", /^Payslips calendar( row \d+)?: the (date runs on|payroll year starts on|year the calendar runs to)/],
  ["date", /payment due date .* = Vatinterface|^SA103F: the period the return covers (starts|ends)/],

  ["percent", /^Admin [GM]\d+: (annual investment allowance|writing down allowance|standard VAT rate)/],
  ["percent", /tax row (main rate|small profits rate|rate) = |^CT600: (tax rate|underlying rate)/],
  ["percent", /VAT rate charged|^Salesinvoice Product Details: VAT Rate/],
  ["rate", /marginal relief fraction|depreciation rate, |trading margin = |private use share/],
  ["rate", /^Admin: .*(rate|special rate wda) = tax data$|^Tax: sheet applies the /i],
  ["rate", /Schedule special rate \(|writing down allowance rate the return prints/],

  ["number", /number of associated companies|: associated companies, |^CT600: financial year = /],
  ["number", /ordinary shares issued = |member's holding = | holds .+'s shares$/],
  ["number", /^Journals: every in-year journal line|mutually exclusive$/],
  ["number", /payroll month \d+ opens tax week|payroll month opens on its own first week|payroll months are numbered/],
  ["number", /carries their payroll number|the period printed is payroll month/],
  ["number", /quarter end date is one of|falls after the quarter end|ends on the last period/],
  ["number", /periods more than one of the five|end on five different periods/],
];

/**
 * The unit an engine check's expected and actual values are in.
 * @param {string} name - the check's name, as checkCompliance() gives it
 * @returns {"money"|"date"|"days"|"months"|"miles"|"rate"|"percent"|"pence"|"weekly"|"number"}
 */
export function unitOfCheck(name) {
  const match = UNIT_PATTERNS.find(([, pattern]) => pattern.test(name));
  return match ? match[0] : "money";
}
