#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// build-cheese-shop.js — Write the cheese shop's sole trader ladder steps,
// L1 to L4, under examples/cheese-shop/: each step's book.toml, lines.jsonl
// and a README.md whose expected figures are the engine's own report of the
// step.
//
// Usage:
//   node app/bin/build-cheese-shop.js
//
// The books come from app/lib/cheese-shop.js. Nothing under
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
import { l1Book, l1Lines, l2, l3, l4, SHOP, COUNTERPARTIES, ASSISTANT, assistantPayslip, LADDER_RATES } from "../lib/cheese-shop.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const LADDER_DIR = "examples/cheese-shop";

const TOML_HEADER = "# SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0\n# Copyright (C) 2006-2026 DIY Accounting Limited\n";
const MD_HEADER =
  "<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->\n<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->\n";

function readRates(name) {
  return parseTOML(readFileSync(resolve(ROOT, "app", "data", `${name}.toml`), "utf8"));
}

/**
 * The four sole trader steps' books and lines, with L3's and L4's VAT returns.
 * @returns {Promise<Object<string, {book: Object, lines: Array, returns?: Array}>>}
 */
export async function ladderSteps() {
  const rates = readRates(LADDER_RATES);
  const next = readRates("se-2027-2028");
  const payroll = readRates("payroll-2026-2027");
  return {
    l1: { book: l1Book(rates), lines: l1Lines() },
    l2: l2(rates, next),
    l3: await l3(rates, next, deriveVatReturn),
    l4: await l4(rates, next, deriveVatReturn, payroll),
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
- Twelve monthly orders from ${COUNTERPARTIES.wholesaler}. March's, 3,700, is still to be paid at the year end.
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

Debtors & Creditors C29 and F29 add the amounts owed at the start to the months still unpaid, so they still count the 300 and the 1,800 settled in April. Step L2 opens on the invoices unpaid at the year end alone: 640 owed by ${COUNTERPARTIES.cafe} and 3,700 owed to ${COUNTERPARTIES.wholesaler}.

Turnover is just under the 90,000 VAT registration threshold, so the shop does not register this year.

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
    ["Current account", "Bank.xlsx", ob.bankAccounts[1200] || 0],
    ["Cash in the till", "Cash.xlsx", ob.bankAccounts[1220] || 0],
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

const READMES = { l1: readmeL1, l2: readmeL2, l3: readmeL3, l4: readmeL4 };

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
