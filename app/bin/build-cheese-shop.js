#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// build-cheese-shop.js — Write the cheese shop's ladder steps under
// examples/cheese-shop/: the sole trader steps L1 to L4, the company steps L5
// to L7 and the delivery driver's own year, L8. Each step is its book.toml,
// lines.jsonl and a README.md whose expected figures are the engine's own
// report of the step.
//
// Usage:
//   node app/bin/build-cheese-shop.js
//
// The books come from app/lib/cheese-shop.js, cheese-shop-company.js and
// cheese-shop-driver.js. Nothing under
// examples/cheese-shop/ is edited by hand: change the module, then run this.

import { readFileSync, writeFileSync, mkdirSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";
import { canonicalBookToml, canonicalLinesJsonl } from "../lib/diya-gl-canonical.js";
import { deriveVatReturn } from "../lib/derivations/vat-return.js";
import { buildFileReportDocument } from "./export.js";
import { productModule } from "../lib/products.js";
import { productOf, resolveInputs } from "../lib/product-workbook.js";
import {
  l1Book,
  l1Lines,
  l2,
  l3,
  l4,
  SHOP,
  COUNTERPARTIES,
  ASSISTANT,
  assistantPayslip,
  LADDER_RATES,
  L1_STOCK_ORDERS,
} from "../lib/cheese-shop.js";
import {
  l5,
  l6,
  l7,
  COMPANY,
  COMPANY_RATES,
  DIRECTOR,
  SECOND_DIRECTOR,
  BONUS,
  L7_ASSETS,
  OLD_VAN,
  CAR_LIST_PRICE,
  CAR_APPROPRIATE_PERCENTAGE,
  VAN_BENEFIT,
  DIRECTOR_DRAWINGS,
  COMPANY_ASSISTANT,
  directorPayslip,
  secondDirectorPayslips,
} from "../lib/cheese-shop-company.js";
import { l8, DRIVER, DELIVERY_FEE, VAN, DRIVER_YEAR_START, DRIVER_YEAR_END } from "../lib/cheese-shop-driver.js";
import { directorsLoanStatement } from "../lib/directors-loan.js";
import { accountOfLongCode } from "../lib/account-codes.js";
import { extractTaxDataFromBook } from "../lib/diya-gl-loader.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
// The same on the Self Employed chart and the Company's.
const CURRENT_ACCOUNT = accountOfLongCode("ltd", "current-account");
const CASH_ACCOUNT = accountOfLongCode("ltd", "cash-account");
export const LADDER_DIR = "examples/cheese-shop";

const TOML_HEADER = "# SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0\n# Copyright (C) 2006-2026 DIY Accounting Limited\n";
const MD_HEADER =
  "<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->\n<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->\n";

function readRates(name) {
  return parseTOML(readFileSync(resolve(ROOT, "app", "data", `${name}.toml`), "utf8"));
}

/**
 * The ladder's eight steps' books and lines, with the VAT steps' returns.
 * @returns {Promise<Object<string, {book: Object, lines: Array, returns?: Array}>>}
 */
export async function ladderSteps() {
  const rates = readRates(LADDER_RATES);
  const next = readRates("se-2027-2028");
  const payroll = readRates("payroll-2026-2027");
  const deps = {
    seRates: rates,
    seNextRates: next,
    ltdRates: readRates(COMPANY_RATES),
    ltdNextRates: readRates("ltd-2027"),
    deriveVatReturn,
    payrollData: payroll,
  };
  return {
    l1: { book: l1Book(rates), lines: l1Lines() },
    l2: l2(rates, next),
    l3: await l3(rates, next, deriveVatReturn),
    l4: await l4(rates, next, deriveVatReturn, payroll),
    l5: await l5(deps),
    l6: await l6(deps),
    l7: await l7(deps),
    l8: l8(deps),
  };
}

function figuresOf(book, lines) {
  const product = productOf(book);
  const document = buildFileReportDocument(book, lines, product, productModule(product));
  return new Map(
    document.values.filter((entry) => entry.key.startsWith("section/")).map((entry) => [entry.key.slice(8), Number(entry.value)]),
  );
}

const money = (value) => {
  const rounded = Math.round(value * 100) / 100;
  const [whole, pence] = Math.abs(rounded).toFixed(2).split(".");
  const text = `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}${pence === "00" ? "" : `.${pence}`}`;
  return rounded < 0 ? `-${text}` : text;
};

function table(rows) {
  return [
    "| Figure | Where | Amount |",
    "|---|---|---:|",
    ...rows.map(([label, where, value]) => `| ${label} | ${where} | ${money(value)} |`),
  ].join("\n");
}

// Payments on account: half the year's Income Tax and Class 4 NI each, due 31
// January and 31 July after the filing, when the bill is £1,000 or more
// (https://www.gov.uk/understand-self-assessment-bill/payments-on-account).
function paymentsOnAccount(totalTax) {
  return totalTax >= 1000 ? Math.round((totalTax / 2) * 100) / 100 : 0;
}

function soleTraderTaxRows(figure, prefix) {
  const totalTax = figure.get(`${prefix}total-tax-ni`);
  return [
    ["Income Tax", "Income Tax sheet", figure.get(`${prefix}total-income-tax`)],
    ["Class 4 NI", "Income Tax sheet", totalTax - figure.get(`${prefix}total-income-tax`)],
    ["Income Tax and Class 4 NI", "Income Tax sheet", totalTax],
    ["Each payment on account, 31 January 2028 and 31 July 2028", "half the bill above", paymentsOnAccount(totalTax)],
  ];
}

function commands(step, dirName) {
  return [
    "Write the workbook from this DIYA-GL book, then check every figure it computes against the engine:",
    "",
    "```bash",
    `node app/bin/write-workbook.js --data ${LADDER_DIR}/${step} --output-dir "target/cheese-shop/${step}/${dirName}"`,
    "```",
    "",
    "```bash",
    `node app/bin/reconcile.js --book ${LADDER_DIR}/${step} --packages-dir target/cheese-shop/${step}`,
    "```",
  ].join("\n");
}

const NAMES_LINE = `The business and every name in it are made up: ${SHOP.name}, ${SHOP.owner}, ${Object.values(COUNTERPARTIES).join(", ")}. A search of the Companies House register on 14 December 2026 found no company with any of the business names.`;

const YEAR_LINE =
  "The accounts run from 1 April 2026 to 31 March 2027. HMRC treats an accounting year that ends on 31 March as ending on 5 April, so this is the 2026-27 tax year (https://www.gov.uk/guidance/basis-period-reform).";

const LATER_STAGE_LINE =
  "Every step covers the same tax year, so every step uses this year's rules and the workbook a reader downloads today. A step after the first is the shop at a later stage, dated into this year: it opens on the closing figures of the step before, and an asset bought in an earlier step counts as bought a year before it.";

function readmeL1(step, figure, dirName, book, returns, lines) {
  const weeks = lines.filter((line) => line.sourceJournalID === "sales" && line.documentType === "receipt").length;
  return `${MD_HEADER}# ${SHOP.name}, step L1: Basic Sole Trader

${SHOP.owner} opens a cheese shop in ${SHOP.town} and keeps the first year's records on the Basic Sole Trader workbook. The year has a stock count at each end, money owed by and to the shop at the start, weekly takings over the counter, a credit sale to ${COUNTERPARTIES.cafe}, a credit purchase from ${COUNTERPARTIES.wholesaler}, the shop's rent, one business journey in ${SHOP.owner}'s own car, and a used van for deliveries on the Vans and Lorries rows.

${YEAR_LINE}

${NAMES_LINE}

## The opening position

| Figure | Where | Amount |
|---|---|---:|
| Stock at the start | PurchasesStock D5 | 4,000 |
| Owed by customers at the start (${COUNTERPARTIES.cafe}) | Debtors & Creditors C3 | 300 |
| Owed to suppliers at the start (${COUNTERPARTIES.wholesaler}) | Debtors & Creditors F3 | 1,800 |

## What the year holds

- ${weeks} weeks of takings, banked on Saturdays, alternately by card and in cash.
- The 300 owed by ${COUNTERPARTIES.cafe} and the 1,800 owed to ${COUNTERPARTIES.wholesaler} at the start are settled in April.
- ${COUNTERPARTIES.cafe}'s March order of 640, on 30 days' credit: no payment is recorded, so it shows on Debtors & Creditors as March sales not yet received.
- Twelve monthly orders from ${COUNTERPARTIES.wholesaler}. March's, ${L1_STOCK_ORDERS[11].toLocaleString("en-GB")}, is still to be paid at the year end.
- Rent of 850 a month to ${COUNTERPARTIES.landlord}, van fuel, the phone and card terminal, insurance and a bookkeeping review.
- 140 business miles in ${SHOP.owner}'s own car to a cheese fair, claimed at the year's mileage rate: 77.
- A used van for 7,500, stated as a van, so it goes on the Vans and Lorries rows and claims the Annual Investment Allowance.
- Stock at the year end: 5,200 (PurchasesStock D30).

## Expected figures

${table([
  ["Turnover", "Profit & Loss Acc C4", figure.get("profit-loss-account/sales-turnover")],
  ["Cost of sales", "Profit & Loss Acc C6", figure.get("profit-loss-account/cost-of-sales-stock-direct")],
  ["Gross profit", "Profit & Loss Acc C9", figure.get("profit-loss-account/gross-profit")],
  ["Expenses", "Profit & Loss Acc C22", figure.get("profit-loss-account/total-expenses")],
  ["Net profit", "Profit & Loss Acc C24", figure.get("profit-loss-account/net-profit")],
  ["Capital allowances (the van)", "Profit & Loss Acc C26", figure.get("profit-loss-account/capital-allowances")],
  ["Taxable profit, SE Short box 28", "SE Short D99", figure.get("self-assessment-sa103s/net-business-profit-box-28")],
  ["Amount owed by customers at the year end", "Debtors & Creditors C29", figure.get("debtors-creditors/amount-owed-by-customers")],
  ["Amount owed to suppliers at the year end", "Debtors & Creditors F29", figure.get("debtors-creditors/amount-owed-to-suppliers")],
  ...soleTraderTaxRows(figure, "income-tax-calculation/"),
])}

Debtors & Creditors C29 and F29 add the amounts owed at the start to the months still unpaid, so they still count the 300 and the 1,800 settled in April. Step L2 opens on the invoices unpaid at the year end alone: 640 owed by ${COUNTERPARTIES.cafe} and ${L1_STOCK_ORDERS[11].toLocaleString("en-GB")} owed to ${COUNTERPARTIES.wholesaler}.

Turnover is under the 90,000 VAT registration threshold, so the shop does not register this year.

The year's Self Assessment return is due by 31 January 2028, with the balance of the tax.

${commands(step, dirName)}
`;
}

function seFigureRows(figure) {
  return [
    ["Turnover", "Profit & Loss Account", figure.get("profit-loss-account/sales-turnover")],
    ["Cost of sales", "Profit & Loss Account", figure.get("profit-loss-account/cost-of-sales")],
    ["Gross profit", "Profit & Loss Account", figure.get("profit-loss-account/gross-profit")],
    ["Wages and salaries", "Profit & Loss Account", figure.get("profit-loss-account/wages-salaries")],
    ["Depreciation", "Profit & Loss Account", figure.get("profit-loss-account/depreciation")],
    ["Profit before tax", "Profit & Loss Account", figure.get("profit-loss-account/profit-before-tax")],
    ["Taxable profit", "Income Tax", figure.get("income-tax-calculation/profit-from-self-employment")],
    ...soleTraderTaxRows(figure, "income-tax-calculation/"),
  ];
}

function openingTable(book) {
  const ob = book.openingBalances;
  const rows = [
    ["Stock", "Financialaccounts.xlsx", ob.stock],
    ["Owed by customers", "debtors register", ob.tradeDebtors],
    ["Owed to suppliers", "creditors register", ob.tradeCreditors],
    ["Current account", "Bank.xlsx", ob.bankAccounts[CURRENT_ACCOUNT] || 0],
    ["Cash in the till", "Cash.xlsx", ob.bankAccounts[CASH_ACCOUNT] || 0],
  ];
  const assets = book.fixedAssets.filter((asset) => asset.acquiredDate < book.documentInfo.periodCoveredStart);
  const assetLines = assets.map(
    (asset) =>
      `- ${asset.description}: cost ${money(asset.cost)}, depreciation to date ${money(asset.accumulatedDepreciation || 0)}, tax written down value ${money(asset.taxWrittenDownValue || 0)}.`,
  );
  return `${table(rows)}\n\nFixed assets brought forward:\n\n${assetLines.join("\n")}`;
}

function vatTable(returns) {
  const header = ["| Quarter to | Due | Box 1 | Box 4 | Box 5 | Box 6 | Box 7 |", "|---|---|---:|---:|---:|---:|---:|"];
  const rows = returns.map(
    ({ periodEnd, dueDate, boxes }) =>
      `| ${periodEnd} | ${dueDate} | ${money(boxes.box1)} | ${money(boxes.box4)} | ${money(boxes.box5)} | ${money(boxes.box6)} | ${money(boxes.box7)} |`,
  );
  return [...header, ...rows].join("\n");
}

function readmeL2(step, figure, dirName, book) {
  return `${MD_HEADER}# ${SHOP.name}, step L2: Self Employed

The shop moves onto the Self Employed workbook: a current account and a till, monthly invoices to ${COUNTERPARTIES.cafe}, a till and a computer bought under the Annual Investment Allowance, and ${COUNTERPARTIES.driver}, a self-employed delivery driver who invoices the shop each Friday.

${YEAR_LINE}

${LATER_STAGE_LINE}

${NAMES_LINE}

## The opening position, from L1's closing figures

${openingTable(book)}

L1's Basic Sole Trader workbook keeps no bank account, so the current account and the till open on the balances ${SHOP.owner} counts on the first day.

## What the year holds

- Weekly takings by card into the current account and in cash into the till; the month's cash is paid into the bank at the month end, leaving a float.
- A monthly invoice to ${COUNTERPARTIES.cafe}; March's is unpaid at the year end.
- Monthly orders from ${COUNTERPARTIES.wholesaler}; March's is unpaid at the year end.
- ${COUNTERPARTIES.driver}'s weekly delivery invoice of 120, on Sub contractors.
- A till and card reader (1,200) and a computer (900) from ${COUNTERPARTIES.tillSupplier}.
- Drawings of 1,100 a month.

## Expected figures

${table(seFigureRows(figure))}

Turnover stays under the 90,000 VAT registration threshold.

${commands(step, dirName)}
`;
}

function readmeL3(step, figure, dirName, book, returns) {
  return `${MD_HEADER}# ${SHOP.name}, step L3: Self Employed with VAT

The shop adds wine and kitchenware, its turnover passes the 90,000 threshold, and it registers for VAT. Most of what it sells is cheese, which is zero-rated as food; wine and kitchenware are standard-rated (VAT Notice 701/14, https://www.gov.uk/guidance/food-products-and-vat-notice-70114). Its rent and insurance carry no VAT, and neither do ${COUNTERPARTIES.driver}'s invoices, because he is not registered.

In the DIYA-GL book each line carries its VAT code: Z for zero-rated, S for standard-rated at 20%, E for a line that carries no VAT. The workbook puts nil VAT on a Z or E line.

${YEAR_LINE}

${LATER_STAGE_LINE}

${NAMES_LINE}

## The opening position, from L2's closing figures

${openingTable(book)}

## VAT returns

The shop's VAT quarters end with June, September, December and March. Each return is due a month and seven days after the quarter ends, and the VAT is paid (or repaid) on that day. \`derive_vat_return\` answers each quarter from your records, and \`prepare_vat_return\` opens Submit's VAT return form with the nine boxes filled in.

${vatTable(returns)}

The March quarter falls due after the year end, so step L4 settles it.

## Expected figures

${table(seFigureRows(figure))}

${commands(step, dirName)}
`;
}

function readmeL4(step, figure, dirName, book, returns) {
  const slip = assistantPayslip();
  return `${MD_HEADER}# ${SHOP.name}, step L4: Self Employed with an employee

The shop takes on ${ASSISTANT.name} as a shop assistant from ${ASSISTANT.startDate}. ${SHOP.owner} registers as an employer, ${ASSISTANT.name} completes the starter checklist (statement ${ASSISTANT.starterDeclaration}) and is paid monthly on tax code ${ASSISTANT.taxCode} through the Payslips workbook. The Wages Interface carries each pay run into the accounts.

${YEAR_LINE}

${LATER_STAGE_LINE}

${NAMES_LINE}

## The opening position, from L3's closing figures

${openingTable(book)}

## Payroll

Each month's payslip, worked out from HMRC's rates and thresholds for employers 2026 to 2027 (https://www.gov.uk/guidance/rates-and-thresholds-for-employers-2026-to-2027):

| Gross pay | Income Tax | Employee NI | Employer NI | Net pay |
|---:|---:|---:|---:|---:|
| ${money(slip.gross)} | ${money(slip.incomeTax)} | ${money(slip.employeeNI)} | ${money(slip.employerNI)} | ${money(slip.netPay)} |

The shop claims the Employment Allowance on its first Employer Payment Summary (tax month 3), so it pays no employer NI to HMRC this year (https://www.gov.uk/claim-employment-allowance). Each month's PAYE, the Income Tax and the employee's NI, is paid on the 22nd of the next month. March's falls due after the year end.

## VAT returns

${vatTable(returns)}

## Expected figures

${table(seFigureRows(figure))}

${commands(step, dirName)}
`;
}

const COMPANY_NAMES_LINE = `The company and every name in it are made up: ${COMPANY.name}, ${SHOP.owner}, ${SECOND_DIRECTOR.name}, ${Object.values(COUNTERPARTIES).join(", ")}, Coldline Shopfitters, Wenning Vale Motors. Company number ${COMPANY.companyNumber} is one Companies House has not issued. A search of the Companies House register on 14 December 2026 found no company with any of the business names.`;

const COMPANY_YEAR_LINE =
  "The company's year runs from 1 April 2026 to 31 March 2027 on the newest Company package with a 31 March year end, so its month tabs run Apr to Mar. The whole year falls in the financial year 2026 for Corporation Tax.";

const COMPANY_LATER_STAGE_LINE =
  "Every step covers the same year, so every step uses this year's rules and the workbook a reader downloads today. A step after the first is the business at a later stage, dated into this year: it opens on the closing figures of the step before, and an asset bought in an earlier step counts as bought a year before it.";

function companyFigureRows(figure) {
  return [
    ["Turnover", "published profit and loss account", figure.get("published-p-l/sales-turnover")],
    ["Cost of sales", "published profit and loss account", figure.get("published-p-l/cost-of-sales")],
    ["Gross profit", "published profit and loss account", figure.get("published-p-l/gross-profit")],
    ["Administrative expenses", "published profit and loss account", figure.get("published-p-l/administrative-expenses")],
    ["Profit before tax", "published profit and loss account", figure.get("published-p-l/profit-before-tax")],
    ["Capital allowances", "Corporation Tax working sheet", figure.get("corporation-tax-working-sheet/less-capital-allowances")],
    ["Profit chargeable to Corporation Tax, CT600 box 335", "CT600", figure.get("ct600-as-filed/box-335-amount-of-profit")],
    ["Corporation Tax, CT600 box 440", "CT600", figure.get("ct600-as-filed/box-440-corporation-tax-net-of-marginal-rate-relief")],
    ["Profit after tax", "published profit and loss account", figure.get("published-p-l/profit-after-tax")],
    ["Dividends", "published profit and loss account", figure.get("published-p-l/dividends")],
    ["Fixed assets, net book value", "published balance sheet", figure.get("published-balance-sheet/fixed-assets-nbv")],
    ["Net assets", "published balance sheet", figure.get("published-balance-sheet/net-assets")],
  ];
}

function companyOpeningTable(book) {
  const ob = book.openingBalances;
  const rows = [
    ["Stock", "OpenAccounts", ob.stock],
    ["Owed by customers", "debtors register", ob.tradeDebtors || 0],
    ["Owed to suppliers", "creditors register", ob.tradeCreditors || 0],
    ["Current account", "Currentaccount.xlsx", ob.bankAccounts[CURRENT_ACCOUNT] || 0],
    ["Cash in the till", "Cashaccount.xlsx", ob.bankAccounts[CASH_ACCOUNT] || 0],
  ];
  if (ob.directorsLoan) rows.push(["Owed to the director, director's loan account", "OpenAccounts", ob.directorsLoan]);
  if (ob.vatDue) rows.push(["VAT owed to HMRC (repaid when negative)", "OpenAccounts", ob.vatDue]);
  if (ob.payeDue) rows.push(["PAYE owed to HMRC", "OpenAccounts", ob.payeDue]);
  if (ob.corporationTaxDue) rows.push(["Corporation Tax owed", "OpenAccounts", ob.corporationTaxDue]);
  rows.push(["Share capital", "OpenAccounts", ob.shareCapital]);
  if (ob.retainedEarnings) rows.push(["Retained profit", "OpenAccounts", ob.retainedEarnings]);
  const assets = book.fixedAssets.filter((asset) => asset.acquiredDate < book.documentInfo.periodCoveredStart);
  const assetLines = assets.map(
    (asset) =>
      `- ${asset.description}: cost ${money(asset.cost)}, depreciation to date ${money(asset.accumulatedDepreciation || 0)}, tax written down value ${money(asset.taxWrittenDownValue || 0)}.`,
  );
  return `${table(rows)}\n\nFixed assets brought forward:\n\n${assetLines.join("\n")}`;
}

function payslipTable(rows) {
  return [
    "| Pay day | Gross pay | Income Tax | Employee NI | Employer NI | Net pay |",
    "|---|---:|---:|---:|---:|---:|",
    ...rows.map(
      ([day, slip]) =>
        `| ${day} | ${money(slip.gross)} | ${money(slip.incomeTax)} | ${money(slip.employeeNI)} | ${money(slip.employerNI)} | ${money(slip.netPay)} |`,
    ),
  ].join("\n");
}

const SUBMIT_VAT_LINE =
  "Each return is filed through Submit (https://submit.diyaccounting.co.uk): drop the Company package written from this DIYA-GL book on the VAT return page, check the nine boxes it reads from the workbook, tick the declaration and file. From an AI assistant, `derive_vat_return` answers each quarter from your records and `prepare_vat_return` opens the same form with the boxes filled in.";

function readmeL5(step, figure, dirName, book) {
  const slip = directorPayslip();
  return `${MD_HEADER}# ${SHOP.name}, step L5: Company

${SHOP.owner} incorporates the shop as ${COMPANY.name}. The company issues 100 ordinary shares of 1 pound to her and takes over the sole trader's closing position from L4 on its first day. What the business is worth above the share capital is credited to her director's loan account. She is the company's director and its only employee, paid monthly through the Payslips workbook, and the company pays her a final dividend at the year end.

${COMPANY_YEAR_LINE}

${COMPANY_LATER_STAGE_LINE}

${COMPANY_NAMES_LINE}

## The opening position, from L4's closing figures

${companyOpeningTable(book)}

The fixed assets keep their cost, depreciation and tax written down value: the trade passes between connected persons, who can elect to transfer the plant at its tax written down value (CAA 2001 s.266, https://www.legislation.gov.uk/ukpga/2001/2/section/266). L4's VAT registration and the shop assistant's employment end with the sole trade; this step trades below the VAT threshold with the director as the only employee.

## What the year holds

- The shop's takings, the cafe's invoices and the stock orders, as in L4 but without VAT.
- ${SHOP.owner}'s salary of ${money(DIRECTOR.grossPay)} a month, at the primary threshold, on the alternative arrangements for director's NI. A company whose only employee is a director cannot claim the Employment Allowance (https://www.gov.uk/claim-employment-allowance), so the company pays employer's NI.
- The director's loan account repaid to her in twelve instalments, so it closes at nil.
- A final dividend of ${money(book.dividends[0].amount)} on ${book.dividends[0].declaredDate}, with its board minute and voucher.
- Stock at the year end: ${money(book.stock.closingValue)}.

## Payroll

${payslipTable([["Each month", slip]])}

## Expected figures

${table(companyFigureRows(figure))}

The accounts are due at Companies House nine months after the year end, by 31 December 2027, and the Corporation Tax nine months and a day after it, by 1 January 2028 (https://www.gov.uk/pay-corporation-tax).

${commands(step, dirName)}
`;
}

function readmeL6(step, figure, dirName, book, returns) {
  return `${MD_HEADER}# ${SHOP.name}, step L6: Company with VAT

${COMPANY.name} registers for VAT and sells wine and kitchenware beside the zero-rated cheese, as the sole trader did in L3. Cheese is zero-rated as food; wine and kitchenware are standard-rated (VAT Notice 701/14, https://www.gov.uk/guidance/food-products-and-vat-notice-70114). The rent, the insurance and ${COUNTERPARTIES.driver}'s delivery invoices carry no VAT.

${COMPANY_YEAR_LINE}

${COMPANY_LATER_STAGE_LINE}

${COMPANY_NAMES_LINE}

## The opening position, from L5's closing figures

${companyOpeningTable(book)}

L5's last month of PAYE is paid on 22 April and its Corporation Tax on 1 January 2027.

## VAT returns

The VAT quarters end with June, September, December and March. Each return is due a month and seven days after the quarter ends, and the VAT is paid, or repaid, on that day.

${vatTable(returns)}

${SUBMIT_VAT_LINE}

The March quarter falls due after the year end, so step L7 settles it.

## Expected figures

${table(companyFigureRows(figure))}

${commands(step, dirName)}
`;
}

function readmeL7(step, figure, dirName, book, returns, lines) {
  const payDays = lines
    .filter((line) => line.sourceJournalID === "payroll" && line["diya-gl:employeeID"] === SECOND_DIRECTOR.employeeID)
    .map((line) => String(line.postingDate).slice(0, 10));
  const owen = secondDirectorPayslips(payDays);
  const bonusSlip = owen.find((slip) => slip.bonus);
  const benefits = book.employees.flatMap((employee) => (employee.benefitsInKind || []).map((benefit) => [employee.name, benefit]));
  const loan = directorsLoanStatement(book, lines, extractTaxDataFromBook(book, "ltd"));
  const s455 = loan.s455.outstanding.reduce((total, advance) => total + advance.tax, 0);
  const [aprilStatement] = book["diya-gl:statementBalances"][CURRENT_ACCOUNT];
  const asset = (id) => L7_ASSETS.find((entry) => entry.asset.assetID === id).asset;
  const class1A = book.employees
    .flatMap((employee) => employee.benefitsInKind || [])
    .reduce((total, benefit) => total + benefit.cashEquivalent, 0);
  return `${MD_HEADER}# ${SHOP.name}, step L7: Company with VAT, employees, directors, plant, machinery and vehicles

${COMPANY.name} grows. ${SECOND_DIRECTOR.name}, a cheesemaker, joins as a second director. ${COUNTERPARTIES.assistant} works in the shop again, now for the company. The company fits out the shop, buys a used electric car for ${SHOP.owner} and a used van that ${SECOND_DIRECTOR.name} also drives privately, and sells the old delivery van.

${COMPANY_YEAR_LINE}

${COMPANY_LATER_STAGE_LINE}

${COMPANY_NAMES_LINE}

## The opening position, from L6's closing figures

${companyOpeningTable(book)}

L6's March VAT quarter is repaid on 7 May, its last month of PAYE paid on 22 April and its Corporation Tax on 1 January 2027.

## Payroll

Three people are paid on the 28th of each month through the Payslips workbook. The company employs someone who is not a director, so it claims the Employment Allowance on its first Employer Payment Summary (tax month 1) and pays no employer's NI to HMRC this year (https://www.gov.uk/claim-employment-allowance).

${SHOP.owner}, director, alternative arrangements for NI:

${payslipTable([["Each month", directorPayslip()]])}

${COUNTERPARTIES.assistant}, shop assistant, from ${COMPANY_ASSISTANT.startDate}:

${payslipTable([["Each month", assistantPayslip()]])}

${SECOND_DIRECTOR.name}, director, on the annual earnings period. His NI is worked on his earnings to date against the year's thresholds of 12,570 (employee) and 5,000 (employer), whatever the pay period (https://www.gov.uk/government/publications/ca44-national-insurance-for-company-directors). He is paid ${money(SECOND_DIRECTOR.grossPay)} a month and a bonus of ${money(BONUS.amount)} in March, so his employee's NI falls due only in March. The table shows the months his figures change; a month not shown repeats the row before it:

${payslipTable(owen.filter((slip, index) => index === 0 || slip.employerNI !== owen[index - 1].employerNI || slip.bonus).map((slip) => [slip.day, slip]))}

Over the year his pay is ${money(owen.reduce((total, slip) => total + slip.gross, 0))}, his Income Tax ${money(owen.reduce((total, slip) => total + slip.incomeTax, 0))}, his employee's NI ${money(owen.reduce((total, slip) => total + slip.employeeNI, 0))} and the employer's NI ${money(owen.reduce((total, slip) => total + slip.employerNI, 0))}. March's payslip carries the bonus: ${money(bonusSlip.gross)} gross.

## Fixed assets

| Asset | Bought | Cost | Allowance |
|---|---|---:|---|
| ${asset("CS-FRIDGE-1").description} | ${asset("CS-FRIDGE-1").acquiredDate} | ${money(asset("CS-FRIDGE-1").cost)} | Annual Investment Allowance |
| ${asset("CS-FIT-1").description} | ${asset("CS-FIT-1").acquiredDate} | ${money(asset("CS-FIT-1").cost)} | Annual Investment Allowance |
| ${asset("CS-VAN-2").description} | ${asset("CS-VAN-2").acquiredDate} | ${money(asset("CS-VAN-2").cost)} | Annual Investment Allowance |
| ${asset("CS-CAR-1").description} | ${asset("CS-CAR-1").acquiredDate} | ${money(asset("CS-CAR-1").cost)} | Main pool, 14% writing down allowance |

The car is bought from a dealer under the second-hand margin scheme, so its invoice shows no VAT to reclaim. A car never takes the Annual Investment Allowance, and a used one has no first-year allowance (https://www.gov.uk/capital-allowances/business-cars). The shop fitting and the van state their class's depreciation rate, which puts each on its own block of the Fixed Assets Schedule.

The old van is sold on ${OLD_VAN.disposedDate} for ${money(OLD_VAN.disposalProceeds)} plus VAT. It was fully depreciated and its tax written down value was nil, so the sale is a profit of ${money(OLD_VAN.disposalProceeds)} in the accounts and comes out of the profit for Corporation Tax. The proceeds come off the main pool instead, which the car is in, so the pool writes down on ${money(asset("CS-CAR-1").cost - OLD_VAN.disposalProceeds)}.

## Benefits in kind

The vehicles are available for private use, so each is a benefit on the director's P11D for 2026-27, reduced for the days before it was available. Benefits are reported on the P11D for the last time this year: from 6 April 2027 they go through payroll.

| Director | Benefit | Cash equivalent |
|---|---|---:|
${benefits.map(([name, benefit]) => `| ${name} | ${benefit.description} | ${money(benefit.cashEquivalent)} |`).join("\n")}

The car's figure is ${money(CAR_LIST_PRICE)} list price at ${CAR_APPROPRIATE_PERCENTAGE * 100}% for a zero-emission car (ITEPA 2003 s.139). The van's is the flat van benefit of ${money(VAN_BENEFIT)}; ${SECOND_DIRECTOR.name} buys his own fuel, so there is no van fuel benefit (https://www.gov.uk/expenses-and-benefits-company-vans/whats-included). The company owes Class 1A NI of 15% on ${money(class1A)}, due on 22 July 2027, and accrues it at the year end.

## The director's loan account

${SHOP.owner} draws ${money(DIRECTOR_DRAWINGS)} a month from the company on her loan account, which closes overdrawn by ${money(-loan.carriedForward)}. Unless she repays it by 1 January 2028, nine months and a day after the year end, the company pays tax of 35.75% on it, ${money(s455)}, under CTA 2010 s455 (https://www.gov.uk/directors-loans/if-you-owe-your-company-money). The loan stays under 10,000 pounds, so it is not a beneficial loan for her. The book's checks warn of both, and \`directors_loan\` gives the statement. The published balance sheet prints the overdrawn account as a negative creditor due after more than one year.

## Accruals and prepayments

Three journals at the year end, each reversed on 1 April 2027:

- The accounts and Company Tax Return fee of 1,500, invoiced after the year end: an accrual.
- The Class 1A NI on the benefits: an accrual.
- Six months of the van insurance paid on 1 October 2026 for a year, 540: a prepayment.

## The April bank statement

The current account's statement at 30 April 2026 shows ${money(aprilStatement.balance)}, the book's own balance that day. The book records it under \`diya-gl:statementBalances\` and marks each line it covers as cleared. The written Currentaccount.xlsx carries it in \`Apr!A3\`, the Statement Bank Balance, and \`Apr!A4\`, the closing balance less the statement, reads 0.00.

## VAT returns

${vatTable(returns)}

${SUBMIT_VAT_LINE}

## Expected figures

${table(companyFigureRows(figure))}

## Filing the accounts and the Company Tax Return

Submit files both from this DIYA-GL book. Drop it on the Company Tax Return page (https://submit.diyaccounting.co.uk/companies-house/fileCompanyTaxReturn.html), or ask an AI assistant: \`prepare_small_company_accounts\` opens the accounts form with the figures filled in, and \`prepare_company_tax_return\` opens the Company Tax Return. Nothing is filed until you check the figures and file them yourself.

${commands(step, dirName)}
`;
}

function readmeL8(step, figure, dirName, book, returns, lines) {
  const fees = lines.filter((line) => line.detailComment === COMPANY.name);
  const running = figure.get("purchase-analysis/vehicle-running-costs-for-the-year");
  const mileage = figure.get("purchase-analysis/mileage-claimed-for-the-year");
  return `${MD_HEADER}# ${SHOP.name}, step L8: the delivery driver on the Taxi Driver workbook

${DRIVER.name} is the self-employed driver who delivers ${COMPANY.name}'s orders. He trades as ${DRIVER.business}, owns the van, and keeps his records on the Taxi Driver workbook as it ships. Each Friday he invoices the company ${money(DELIVERY_FEE)} for the week's deliveries, and each Tuesday he drives a collection round for ${COUNTERPARTIES.dairy}.

His year is the tax year, ${DRIVER_YEAR_START} to ${DRIVER_YEAR_END}. The workbook's month tabs run from April to March, so his entries end on 31 March. It is his own business, so it opens on his own figures: the workbook carries no balance sheet, and he buys his van in April. The step is the shop at a later stage, dated into this year.

The business and every name in it are made up: ${DRIVER.business}, ${DRIVER.name}, ${COMPANY.name}, ${COUNTERPARTIES.dairy}, ${COUNTERPARTIES.accountant}, Kingsdale Van Insurance, Settle Garage, Wenning Vale Motors. A search of the Companies House register on 14 December 2026 found no company with any of the business names.

## What the year holds

- ${fees.length} weekly delivery invoices to ${COMPANY.name}, each ${money(DELIVERY_FEE)}, on the Fridays from ${String(fees[0].postingDate).slice(0, 10)} to ${String(fees[fees.length - 1].postingDate).slice(0, 10)}. They carry the company's own numbers (DO-002 onwards) and equal, line for line, the delivery lines in L7's purchases on the dates both books cover.
- A weekly round for ${COUNTERPARTIES.dairy}.
- The business miles of each round on its sales line: ${money(figure.get("purchase-analysis/business-miles-for-the-year"))} miles in the year.
- His van, a ${VAN.description.toLowerCase()} bought on ${VAN.acquiredDate} for ${money(VAN.cost)}, on the Fixed Assets sheet's commercial block.
- Fuel each week, the van's insurance and road tax in April, a service in October, parking while he loads the shop's orders, his phone, bank charges and his accountant.

## Mileage or actual costs

A van is a goods vehicle, so it takes the Annual Investment Allowance on the commercial block. The Taxi Driver workbook compares two ways of claiming the vehicle's costs: the approved mileage rates on the year's business miles (55p a mile for the first 10,000 in 2026-27, 25p after), or the running costs and the capital allowances.

| Route | Amount |
|---|---:|
| Mileage at the approved rates | ${money(mileage)} |
| Running costs: fuel, insurance and road tax, repairs | ${money(running)} |
| Annual Investment Allowance on the van | ${money(figure.get("fixed-assets/total-annual-investment-allowance"))} |

Measured on running costs alone, mileage would win. The rule that binds the choice: once a vehicle has claimed capital allowances, simplified expenses cannot be used for it, and once a vehicle uses them, it stays on them (https://www.gov.uk/simpler-income-tax-simplified-expenses/vehicles-). ${DRIVER.name} claims the allowance on the van, so the commercial block marks it with a T in column R, which keeps the Profit & Loss account on the actual costs for as long as he uses this van. Parking is allowed on either route, so it stays under other expenses.

## Expected figures

${table([
  ["Turnover", "Profit & Loss Acc B5", figure.get("profit-loss-account/turnover-total-fares")],
  ["Vehicle running costs", "PurchasesMar I2", running],
  ["Capital allowances", "Profit & Loss Acc B10", figure.get("profit-loss-account/capital-allowances")],
  ["Mileage allowance charged", "Profit & Loss Acc B11", figure.get("profit-loss-account/mileage-allowance")],
  ["General expenses", "Profit & Loss Acc B22", figure.get("profit-loss-account/total-general-expenses")],
  ["Net profit", "Profit & Loss Acc B23", figure.get("profit-loss-account/net-profit")],
  ["Net business profit, SA103S box 28", "SE Short", figure.get("self-assessment-sa103s/net-business-profit-box-28")],
  ["Income Tax and Class 4 NI", "Draft Tax calculation", figure.get("draft-tax-calculation/total-tax-ni")],
])}

His profit is within his personal allowance and under the Class 4 lower profits limit, so he owes no Income Tax or Class 4 NI for the year. It is also under the small profits threshold, so Class 2 NI is voluntary for him.

${commands(step, dirName)}
`;
}

const READMES = { l1: readmeL1, l2: readmeL2, l3: readmeL3, l4: readmeL4, l5: readmeL5, l6: readmeL6, l7: readmeL7, l8: readmeL8 };

/**
 * Every file of the ladder's sole trader steps, keyed by its path from the
 * repository root.
 * @returns {Promise<Object<string, string>>}
 */
export async function ladderFiles() {
  const steps = await ladderSteps();
  const files = {};
  for (const [step, { book, lines, returns }] of Object.entries(steps)) {
    const { dirName } = await resolveInputs(book, lines, {});
    const dir = `${LADDER_DIR}/${step}`;
    files[`${dir}/book.toml`] = TOML_HEADER + canonicalBookToml(book);
    files[`${dir}/lines.jsonl`] = canonicalLinesJsonl(lines, book);
    files[`${dir}/README.md`] = READMES[step](step, figuresOf(book, lines), dirName, book, returns, lines);
  }
  return files;
}

async function main() {
  const files = await ladderFiles();
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(resolve(ROOT, path)), { recursive: true });
    writeFileSync(resolve(ROOT, path), text);
    console.log(`  Written: ${path}`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
