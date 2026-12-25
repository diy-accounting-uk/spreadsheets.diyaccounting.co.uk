// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// posting-rules.js — the balanced postings each line of a Company book stands
// for, and the year-end postings the calculator takes from the book's
// registers rather than from its lines.
//
// A daybook line (sales, purchases, bank, payroll) is one-sided: its contra
// legs live in the Limited Company workbook's formulas, which the calculator
// (calculators/ltd.js, buildTrialBalance) reproduces. This module states
// those legs as postings to accounts, read off the same formulas:
//
// - a sale debits trade debtors with the gross less any CIS the customer
//   withheld, debits the CIS creditor with that CIS, and credits its income
//   account with the net and VAT with the VAT the row takes off its own gross
//   (Sales column G = F * rate / (100 + rate); TrialBalance F20, F32, F33 and
//   F53 to F57, F81, F17);
// - a purchase is the mirror of a sale on trade creditors (G28, G32, G33 and
//   the expense rows G60 to G90, G16);
// - a bank line debits or credits its bank account (H22 to K25) and posts
//   the contra to the account its bank code names (the H to K columns of
//   rows 20 to 40 and 58 to 89); a transfer's contra is the transfer
//   clearing account (row 26), which nets to nil when both legs are in the
//   book;
// - a payroll line debits gross pay, the employer's National Insurance and
//   Class 1A, and the employer's pension; credits PAYE with the income tax,
//   both National Insurance figures, Class 1A and the student and
//   postgraduate loans, pension contributions due with both pension
//   contributions, deductions from wages due with the other deductions, and
//   net wages with the rest (L29, L34, L64, L66, L67 off WagesInterface,
//   whose G column is C - D - E - F);
// - an opening journal line (documentReference "OB-") posts itself; a credit
//   on a fixed asset account is that class's accumulated depreciation (D11
//   to D15 read the depreciation half of OpenAccounts row 13);
// - an in-year journal line posts its own debit or credit to its own account,
//   on the trial balance row that account already takes, in the month of its
//   posting date.
//
// Exchange differences (exchangeDifferenceEntries) are pounds journals to
// exchange-differences: a sale or purchase in another currency is a monetary item, recorded
// at the spot rate of its date (FRS 102 30.7, FRS 105 25.3). Its settlement
// realises the difference between the pounds it was recorded at and the
// pounds banked, and what is still open at the year end retranslates at the
// closing rate (FRS 102 30.9(a), FRS 105 25.5(a)); each difference goes to
// profit or loss in the period it arises (FRS 102 30.10, FRS 105 25.6).
//
// An in-year journal line on an account a register owns (journal-accounts.js)
// reaches no calculator row, and neither does a VAT-straddling line (its
// return sits outside the year) or a bank line coded BC on the period's first
// day (the account's opening balance, which the opening journal already
// carries). Those are listed apart and not totalled. Any other line the table
// does not know throws.

import { accountOfLongCode } from "./account-codes.js";
import { BANK_ACCOUNT_FILES, isLtdBookOpeningBankLine, ltdBankPlacement } from "./ltd-layout.js";
import {
  LTD_PURCHASE_CODE_MAP,
  LTD_SALES_CODE_MAP,
  OPENING_BALANCE_LINES,
  OPENING_FIXED_ASSET_CLASSES,
  OPENING_INTANGIBLE_ACCOUNT,
  CIS_DEDUCTION_FIELD,
  isStraddlingLine,
  lineVatRate,
  signedAmount,
} from "./scenario-extractor.js";
import { linesTheYearCounts } from "./year-lines.js";
import { calculateLtdTrialBalance, VAT_RATE } from "./calculators/ltd.js";
import { diyaGlToScenario } from "./diya-gl-loader.js";
import { isPosted } from "./posting-status.js";
import { taxMonthDays, taxPeriodOf } from "./tax-calendar.js";
import { isInYearJournalLine, journalEntryRegister } from "./journal-accounts.js";
import { LOAN_JOURNAL_REFERENCE_PREFIX, loanYearEndLines } from "./loans.js";
import { accountNameOf } from "./book-checks/account-names.js";

const COMPANY_PRODUCT = "Company";
const company = (longCode) => accountOfLongCode("ltd", longCode);

// The words for the Company chart's accounts, for a book whose own chart
// leaves an account out: a new book declares only the accounts it starts
// with, and the opening entries and the posting rules post to the others.
export const COMPANY_ACCOUNT_NAMES = {
  [company("land-and-buildings")]: "Land and buildings",
  [company("plant-and-machinery")]: "Plant and machinery",
  [company("fixtures-and-fittings")]: "Fixtures and fittings",
  [company("computer-equipment")]: "Computer equipment",
  [company("motor-vehicles")]: "Motor vehicles",
  [company("intangible-assets")]: "Intangible assets",
  [company("stock")]: "Stock",
  [company("current-account")]: "Current account",
  [company("savings-account")]: "Savings account",
  [company("cash-account")]: "Cash account",
  [company("credit-card-account")]: "Credit card account",
  [company("trade-debtors")]: "Trade debtors",
  [company("prepayments-and-accrued-income")]: "Prepayments and accrued income",
  [company("doubtful-debts-provision")]: "Doubtful debts provision",
  [company("long-term-debtors")]: "Long term debtors",
  [company("share-capital-not-paid")]: "Called up share capital not paid",
  [company("trade-creditors")]: "Trade creditors",
  [company("net-wages-due")]: "Net wages due",
  [company("wage-deductions-due")]: "Deductions from wages due",
  [company("pension-contributions-due")]: "Pension contributions due",
  [company("vat-liability")]: "VAT liability",
  [company("corporation-tax-liability")]: "Corporation Tax liability",
  [company("accruals-and-deferred-income")]: "Accruals and deferred income",
  [company("paye-and-ni-liability")]: "PAYE/NI liability",
  [company("cis-liability")]: "CIS liability",
  [company("directors-loan-account")]: "Directors loan account",
  [company("long-term-creditors")]: "Long term creditors",
  [company("loans-due-within-one-year")]: "Loans and finance leases due within one year",
  [company("finance-lease-liabilities")]: "Finance lease liabilities",
  [company("provisions-for-liabilities")]: "Provisions for liabilities",
  [company("deferred-tax")]: "Deferred tax",
  [company("share-capital")]: "Share capital",
  [company("retained-earnings")]: "Retained earnings",
  [company("dividends")]: "Dividends",
  [company("capital-reserves")]: "Capital reserves",
  [company("fixed-asset-sales")]: "Fixed asset sale proceeds",
  [company("exchange-differences")]: "Exchange differences",
  [company("leasing-charges")]: "Leasing charges",
  [company("goodwill-written-off")]: "Goodwill amortisation",
  [company("fixed-asset-purchases")]: "Fixed asset purchases",
};

// The accounts a posting can reach that the Company chart does not declare.
// Each stands for one trial balance row the workbook keeps with no account of
// its own in the book.
export const POSTING_ACCOUNTS = {
  [company("land-and-buildings-depreciation")]: "Accumulated depreciation, land and property",
  [company("plant-and-machinery-depreciation")]: "Accumulated depreciation, plant and machinery",
  [company("fixtures-and-fittings-depreciation")]: "Accumulated depreciation, fixtures and fittings",
  [company("computer-equipment-depreciation")]: "Accumulated depreciation, computers",
  [company("motor-vehicles-depreciation")]: "Accumulated depreciation, motor vehicles",
  [company("intangible-assets-amortisation")]: "Accumulated amortisation, intangible assets",
  "bank-transfers": "Transfers between the bank accounts",
  "interest-received": "Interest received",
  "bank-interest-paid": "Bank interest paid",
  "bank-charges": "Bank charges",
  "bank-contra-received": "Bank contra items received",
  "bank-contra-paid": "Bank contra items paid",
  "paye-wages": "Employees' wages through PAYE",
  "directors-paye-wages": "Directors' wages through PAYE",
  "employers-ni": "Employer's National Insurance",
  "employers-pension": "Employer's pension contributions for employees",
  "directors-employers-pension": "Employer's pension contributions for directors",
  "statutory-pay-recovered": "Statutory pay recovered",
  "stock-movement": "Stock movement",
  "depreciation": "Depreciation",
  "amortisation": "Amortisation of intangible assets",
  "loss-on-disposal": "Loss on disposal of fixed assets",
  "corporation-tax-charge": "Corporation tax charge",
  "deferred-tax-charge": "Deferred tax charge",
  "dividends-declared": "Dividends declared",
};

const TRADE_DEBTORS = company("trade-debtors");
const TRADE_CREDITORS = company("trade-creditors");
const VAT = company("vat-liability");
const CIS = company("cis-liability");
const PAYE = company("paye-and-ni-liability");
const NET_WAGES = company("net-wages-due");
const WAGE_DEDUCTIONS = company("wage-deductions-due");
const PENSION_CONTRIBUTIONS = company("pension-contributions-due");
const CORPORATION_TAX = company("corporation-tax-liability");
const DIVIDENDS_CREDITOR = company("dividends");
const STOCK = company("stock");
const DIRECTORS_LOAN = company("directors-loan-account");
const LONG_TERM_DEBTORS = company("long-term-debtors");
const LONG_TERM_CREDITORS = company("long-term-creditors");
const LOANS_WITHIN_ONE_YEAR = company("loans-due-within-one-year");
const FINANCE_LEASE_LIABILITIES = company("finance-lease-liabilities");
const LEASING_CHARGES = company("leasing-charges");
const FIXED_ASSET_PURCHASES = company("fixed-asset-purchases");
const FIXED_ASSET_SALES = company("fixed-asset-sales");
const INTANGIBLE_ASSETS = company("intangible-assets");
const GOODWILL_WRITTEN_OFF = company("goodwill-written-off");
const EXCHANGE_DIFFERENCES = company("exchange-differences");
const POUNDS_STERLING = "GBP";

// The account each bank code's contra posts to, by the block the line lands
// in. Read off the bank columns of TrialBalance rows 20 to 40 and 58 to 89.
// X is analysed on both blocks and the two land on two rows (88 received, 89
// paid); every other code reaches one account whichever block it lands in.
// PN pays the pension scheme what pension contributions due holds,
// once a bank workbook has a column for it.
export const BANK_CODE_ACCOUNTS = {
  DR: { receipt: TRADE_DEBTORS, payment: TRADE_DEBTORS },
  CR: { receipt: TRADE_CREDITORS, payment: TRADE_CREDITORS },
  K: { receipt: "interest-received", payment: "interest-received" },
  W: { receipt: NET_WAGES, payment: NET_WAGES },
  B: { receipt: "bank-charges", payment: "bank-charges" },
  J: { receipt: "bank-interest-paid", payment: "bank-interest-paid" },
  LDR: { receipt: LONG_TERM_DEBTORS, payment: LONG_TERM_DEBTORS },
  LCR: { receipt: LONG_TERM_CREDITORS, payment: LONG_TERM_CREDITORS },
  RP: { receipt: PAYE, payment: PAYE },
  PN: { receipt: PENSION_CONTRIBUTIONS, payment: PENSION_CONTRIBUTIONS },
  RV: { receipt: VAT, payment: VAT },
  RC: { receipt: CIS, payment: CIS },
  RT: { receipt: CORPORATION_TAX, payment: CORPORATION_TAX },
  DV: { receipt: DIVIDENDS_CREDITOR, payment: DIVIDENDS_CREDITOR },
  DL: { receipt: DIRECTORS_LOAN, payment: DIRECTORS_LOAN },
  X: { receipt: "bank-contra-received", payment: "bank-contra-paid" },
  BB: { receipt: "bank-transfers", payment: "bank-transfers" },
  BS: { receipt: "bank-transfers", payment: "bank-transfers" },
  BD: { receipt: "bank-transfers", payment: "bank-transfers" },
  BC: { receipt: "bank-transfers", payment: "bank-transfers" },
};

// The Schedule's asset classes against the fixed asset account each posts to.
const SCHEDULE_CLASS_ACCOUNTS = {
  land: company("land-and-buildings"),
  plant: company("plant-and-machinery"),
  fixtures: company("fixtures-and-fittings"),
  computer: company("computer-equipment"),
  motor: company("motor-vehicles"),
};

/**
 * The rules, line kind by line kind: what each debits and credits, and where
 * the workbook states it. A reader's summary of what postingsOf does.
 */
export const POSTING_RULES = [
  {
    kind: "sale",
    debit: [`${TRADE_DEBTORS} trade debtors: gross less CIS withheld`, `${CIS} CIS: CIS withheld`],
    credit: ["the line's income account: net", `${VAT} VAT: VAT`],
    source: "TrialBalance F17, F20, F32, F33, F53:F57, F81; Sales row 1",
  },
  {
    kind: "purchase",
    debit: ["the line's expense account: net", `${VAT} VAT: VAT`],
    credit: [`${TRADE_CREDITORS} trade creditors: gross less CIS withheld`, `${CIS} CIS: CIS withheld`],
    source: "TrialBalance G16, G28, G32, G33, G60:G90; Purchases row 1",
  },
  {
    kind: "bank",
    debit: ["money in: the bank account", "money out: the account the bank code names"],
    credit: ["money in: the account the bank code names", "money out: the bank account"],
    source: "TrialBalance H:K of rows 20 to 40 and 58 to 89; calculators/ltd.js buildTrialBalance, intraTransfers",
  },
  {
    kind: "payroll",
    debit: [
      "paye-wages or directors-paye-wages: gross pay",
      "employers-ni: employer's NI and Class 1A",
      "employers-pension or directors-employers-pension: employer's pension contribution",
    ],
    credit: [
      `${PAYE} PAYE: income tax, both NI figures, Class 1A, student and postgraduate loans`,
      `${PENSION_CONTRIBUTIONS} pension contributions due: employee's and employer's pension contributions`,
      `${WAGE_DEDUCTIONS} deductions from wages due: other deductions`,
      `${NET_WAGES} net wages: net pay`,
    ],
    source: "TrialBalance L29, L34, L64, L66, L67; WagesInterface C:H",
  },
  {
    kind: "employer payment summary",
    debit: [`${PAYE} PAYE: statutory pay recovered, Employment Allowance used, CIS deductions suffered`],
    credit: ["statutory-pay-recovered", "employers-ni: Employment Allowance used", `${CIS} CIS: CIS deductions suffered`],
    source: "the employerPaymentSummaries register, the increase over the previous summary of the tax year",
  },
  {
    kind: "opening journal",
    debit: ["its own account (a debit on a fixed asset account is cost)"],
    credit: ["its own account (a credit on a fixed asset account is accumulated depreciation)"],
    source: "TrialBalance D6:D44; OpenAccounts",
  },
  {
    kind: "in-year journal",
    debit: ["its own account, when no register owns it"],
    credit: ["its own account, when no register owns it"],
    source: "TrialBalance, the row the account already takes, in the month of the posting date; calculators/ltd.js buildTrialBalance",
  },
  {
    kind: "exchange difference",
    debit: [
      `a loss: ${EXCHANGE_DIFFERENCES} exchange gains and losses`,
      `a gain: ${TRADE_DEBTORS} trade debtors or ${TRADE_CREDITORS} trade creditors`,
    ],
    credit: [
      `a gain: ${EXCHANGE_DIFFERENCES} exchange gains and losses`,
      `a loss: ${TRADE_DEBTORS} trade debtors or ${TRADE_CREDITORS} trade creditors`,
    ],
    source: "an in-year journal from exchangeDifferenceEntries; TrialBalance row 63, MnthP&L B36",
  },
];

function isoDay(value) {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value ?? "").slice(0, 10);
}

function lineName(line) {
  return `Line ${line.entryNumber ?? "(no entryNumber)"}`;
}

function assertCompany(book) {
  const product = book?.entityInformation?.["diya-gl:product"];
  if (product !== COMPANY_PRODUCT) throw new Error(`Posting rules cover Company DIYA-GL books; this book is "${product}"`);
}

function vatRateOf(book) {
  return book.entityInformation?.["diya-gl:vatRegistered"] === true ? VAT_RATE : 0;
}

// A signed figure, debit positive, as a posting. A nil figure posts nothing.
function post(postings, account, signed) {
  if (!signed) return;
  postings.push(signed > 0 ? { account, debit: signed, credit: 0 } : { account, debit: 0, credit: -signed });
}

function salePostings(book, line) {
  if (LTD_SALES_CODE_MAP[line.accountMainID] === undefined) {
    throw new Error(`${lineName(line)} is a sale on account ${line.accountMainID}, which no Sales analysis column takes`);
  }
  const rate = lineVatRate(line, vatRateOf(book));
  const gross = signedAmount(line);
  const vat = (gross * rate) / (1 + rate);
  const cis = line[CIS_DEDUCTION_FIELD] || 0;
  const postings = [];
  post(postings, TRADE_DEBTORS, gross - cis);
  post(postings, CIS, cis);
  post(postings, String(line.accountMainID), -(gross - vat));
  post(postings, VAT, -vat);
  return postings;
}

function purchasePostings(book, line) {
  if (LTD_PURCHASE_CODE_MAP[line.accountMainID] === undefined) {
    throw new Error(`${lineName(line)} is a purchase on account ${line.accountMainID}, which no Purchases analysis column takes`);
  }
  // A loan's arrangement fee is exempt from VAT whatever its code.
  const rate = line["diya-gl:loanID"] !== undefined ? 0 : lineVatRate(line, vatRateOf(book));
  const gross = signedAmount(line);
  const vat = (gross * rate) / (1 + rate);
  const cis = line[CIS_DEDUCTION_FIELD] || 0;
  const postings = [];
  post(postings, String(line.accountMainID), gross - vat);
  post(postings, VAT, vat);
  post(postings, TRADE_CREDITORS, -(gross - cis));
  post(postings, CIS, -cis);
  return postings;
}

function bankPostings(line) {
  const bankAccount = line["diya-gl:bankAccountID"];
  const fileName = BANK_ACCOUNT_FILES[bankAccount];
  if (!fileName) throw new Error(`${lineName(line)} is a bank line on bank account ${bankAccount}, which no bank workbook keeps`);
  const side = line.debitCreditCode;
  if (side !== "D" && side !== "C") throw new Error(`${lineName(line)} is a bank line with neither D nor C`);
  const code = line["diya-gl:bankCode"];
  const placement = ltdBankPlacement(fileName, side === "D", code, line.amount);
  if (!placement.analysed || !BANK_CODE_ACCOUNTS[code]) {
    throw new Error(`${lineName(line)} is coded ${code} in ${fileName}, which has no column for it on the side it lands`);
  }
  const contra = BANK_CODE_ACCOUNTS[code][placement.receipt ? "receipt" : "payment"];
  const signed = side === "D" ? line.amount : -line.amount;
  const postings = [];
  post(postings, String(bankAccount), signed);
  post(postings, contra, -signed);
  return postings;
}

function isDirector(book, line) {
  const employees = book.employees || [];
  const named =
    employees.find((employee) => employee.employeeID !== undefined && employee.employeeID === line["diya-gl:employeeID"]) ||
    employees.find((employee) => employee.name === line.detailComment);
  return Boolean(named?.isDirector);
}

// A payroll line's figure, nil where the line does not carry it.
function payrollFigure(line, field) {
  return line[`diya-gl:${field}`] || 0;
}

// Net wages are what is left of gross pay after every deduction, so the
// entry balances whatever the line's own netPay says.
function payrollPostings(book, line) {
  const gross = line["diya-gl:grossPay"] || line.amount;
  const figure = (field) => payrollFigure(line, field);
  const employersNI = figure("employerNI") + figure("class1ANI");
  const payeDeductions = figure("incomeTax") + figure("employeeNI") + figure("studentLoan") + figure("postgraduateLoan");
  const pension = figure("pensionEmployee") + figure("pensionEmployer");
  const director = isDirector(book, line);
  const postings = [];
  post(postings, director ? "directors-paye-wages" : "paye-wages", gross);
  post(postings, "employers-ni", employersNI);
  post(postings, director ? "directors-employers-pension" : "employers-pension", figure("pensionEmployer"));
  post(postings, PAYE, -(payeDeductions + employersNI));
  post(postings, PENSION_CONTRIBUTIONS, -pension);
  post(postings, WAGE_DEDUCTIONS, -figure("otherDeductions"));
  post(postings, NET_WAGES, -(gross - payeDeductions - figure("pensionEmployee") - figure("otherDeductions")));
  return postings;
}

function openingPostings(line) {
  const account = String(line.accountMainID);
  const side = line.debitCreditCode;
  if (side !== "D" && side !== "C") throw new Error(`${lineName(line)} is an opening journal line with neither D nor C`);
  if (OPENING_FIXED_ASSET_CLASSES[account]) {
    return side === "D"
      ? [{ account, debit: line.amount, credit: 0 }]
      : [{ account: `${account}-depreciation`, debit: 0, credit: line.amount }];
  }
  if (account === OPENING_INTANGIBLE_ACCOUNT) {
    return side === "D"
      ? [{ account, debit: line.amount, credit: 0 }]
      : [{ account: `${account}-amortisation`, debit: 0, credit: line.amount }];
  }
  if (!OPENING_BALANCE_LINES[account]) {
    throw new Error(`${lineName(line)} is an opening journal line on account ${account}, which has no opening balance sheet row`);
  }
  return [side === "D" ? { account, debit: line.amount, credit: 0 } : { account, debit: 0, credit: line.amount }];
}

function journalPostings(line) {
  const side = line.debitCreditCode;
  if (side !== "D" && side !== "C") throw new Error(`${lineName(line)} is a journal line with neither D nor C`);
  const account = String(line.accountMainID);
  return [side === "D" ? { account, debit: line.amount, credit: 0 } : { account, debit: 0, credit: line.amount }];
}

/**
 * Why a line posts nothing to the trial balance, or undefined when it posts.
 * @param {Object} book
 * @param {Object} line
 * @param {Array} lines - every line of the book, for a journal line's entry
 * @returns {string|undefined}
 */
export function reasonApart(book, line, lines) {
  if (!isPosted(line)) return `A ${line.postingStatus} line: only posted lines are totalled`;
  if (isStraddlingLine(line)) return "A VAT-straddling line: its return sits outside the year";
  const owned = journalEntryRegister(line, lines);
  if (owned) {
    return String(line.accountMainID) === owned.account
      ? `An in-year journal line on account ${accountNameOf(book, owned.account)}: ${owned.register} gives that account its figure`
      : `An in-year journal line whose entry posts to account ${accountNameOf(book, owned.account)}: ${owned.register} gives that account its figure`;
  }
  if (isLtdBookOpeningBankLine(book, line)) return "The bank account's opening balance: the opening journal carries it";
  return undefined;
}

/**
 * The balanced postings one line stands for. A line listed apart (see
 * reasonApart) posts nothing.
 * @param {Object} book - a Company book
 * @param {Object} line
 * @param {Array} lines - every line of the book, for a journal line's entry
 * @returns {Array<{account: string, debit: number, credit: number}>}
 */
export function postingsOf(book, line, lines) {
  assertCompany(book);
  if (reasonApart(book, line, lines)) return [];
  switch (line.sourceJournalID) {
    case "sales":
      return salePostings(book, line);
    case "purchases":
      return purchasePostings(book, line);
    case "bank":
      return bankPostings(line);
    case "payroll":
      return payrollPostings(book, line);
    case "journal":
      return isInYearJournalLine(line) ? journalPostings(line) : openingPostings(line);
    default:
      throw new Error(`${lineName(line)} is on journal "${line.sourceJournalID}", which the posting rules do not know`);
  }
}

/**
 * The postings the calculator takes from the book's registers at the year
 * end, each naming its register: fixed asset additions, depreciation and
 * disposals from the asset schedule, the stock movement from the stock
 * count, hire purchase finance from the agreements, the dividend the board
 * declared, the corporation tax charge and the gross-up of interest received
 * from the tax computation, and after them the Employer Payment Summaries'
 * set-offs against PAYE (employerPaymentSummaryPostings), each dated in its
 * own tax month. The close (TrialBalance rows 43 and 49) is not among them:
 * the trial balance stands before it.
 * @param {Object} book - a Company book
 * @param {Array} lines
 * @param {Object} taxData - extractTaxDataFromBook(book, "ltd") or the equivalent
 * @returns {Array<{register: string, description: string, date: string, postings: Array}>}
 */
export function yearEndPostings(book, everyLine, taxData) {
  assertCompany(book);
  const lines = linesTheYearCounts(book, everyLine);
  const scenario = diyaGlToScenario(book, lines, "ltd");
  const { trialBalance, workings } = calculateLtdTrialBalance(book, lines, taxData, scenario);
  const { blocks, intangibles, stock, hp, leases, dividendDeclared, corporationTaxCharge } = workings;
  const date = isoDay(book.documentInfo?.periodCoveredEnd);
  const entries = [];
  const entry = (register, description, signedByAccount) => {
    const postings = [];
    for (const [account, signed] of signedByAccount) post(postings, account, signed);
    if (postings.length > 0) entries.push({ register, description, date, postings });
  };

  const classes = Object.entries(SCHEDULE_CLASS_ACCOUNTS);
  const leaseCostOfClass = (className) =>
    leases.rows.filter((row) => row.AD > 0 && row.assetClass === className).reduce((total, row) => total + row.AD, 0);
  // TrialBalance EH6:EH10 and EH16: the cost of the assets bought in the year
  // moves from the purchases account to each class's cost.
  // The leased assets among them came from no purchase; their cost is the
  // Leases sheet's, below.
  entry("fixedAssets", "Fixed assets bought in the year, to cost", [
    ...classes.map(([className, account]) => [account, blocks[className].newAssets.E - leaseCostOfClass(className)]),
    [FIXED_ASSET_PURCHASES, -(blocks.allNew.E - leases.totals.AD)],
  ]);
  // M87 and EH11:EH15 (the year's charge on Schedule column I).
  // The year's impairment (Schedule AB) posts with the depreciation.
  entry("fixedAssets", "Depreciation and impairment for the year", [
    ["depreciation", blocks.whole.I + blocks.whole.AB],
    ...classes.map(([className, account]) => [
      `${account}-depreciation`,
      -(blocks[className].existing.I + blocks[className].newAssets.I + blocks[className].existing.AB),
    ]),
  ]);
  // EH6:EH17 and M86: a disposal takes out its cost (W) and its accumulated
  // depreciation (X) and sets the proceeds (V) against the sale account;
  // what is left is the loss on disposal.
  entry("fixedAssets", "Fixed assets disposed of", [
    [FIXED_ASSET_SALES, blocks.whole.V],
    ...classes.map(([className, account]) => [`${account}-depreciation`, blocks[className].existing.X + blocks[className].newAssets.X]),
    ["loss-on-disposal", blocks.whole.W - blocks.whole.X - blocks.whole.V],
    ...classes.map(([className, account]) => [account, -(blocks[className].existing.W + blocks[className].newAssets.W)]),
  ]);
  // EH4 and M85: the intangible register's additions move from goodwill
  // written off, where the purchases that bought them landed, to cost.
  entry("intangibleAssets", "Intangible assets bought in the year, to cost", [
    [INTANGIBLE_ASSETS, intangibles.L],
    [GOODWILL_WRITTEN_OFF, -intangibles.L],
  ]);
  // M85 and EH5: the year's amortisation (Intangibles N15).
  entry("intangibleAssets", "Amortisation of intangible assets for the year", [
    ["amortisation", intangibles.N],
    [`${INTANGIBLE_ASSETS}-amortisation`, -intangibles.N],
  ]);
  // EH4, EH5, EH17 and M86: a disposal takes out its cost and amortisation and
  // sets the proceeds against the sale account; the rest is the loss.
  entry("intangibleAssets", "Intangible assets disposed of", [
    [FIXED_ASSET_SALES, intangibles.J],
    [`${INTANGIBLE_ASSETS}-amortisation`, intangibles.P],
    ["loss-on-disposal", intangibles.S],
    [INTANGIBLE_ASSETS, -intangibles.O],
  ]);
  // M19 and M60: the stock sheet's movement for the year, count included.
  const stockMovement = stock.movements.reduce((total, value) => total + value, 0);
  entry("stock", "Stock movement for the year", [
    [STOCK, stockMovement],
    ["stock-movement", -stockMovement],
  ]);
  // EH28 and EH40: the amount financed moves from trade creditors to long-term finance.
  entry("hpAgreements", "Hire purchase finance", [
    [TRADE_CREDITORS, hp.longTermCreditor],
    [LONG_TERM_CREDITORS, -hp.longTermCreditor],
  ]);
  // EH16 and EH40: a lease on the balance sheet that starts in the year puts
  // its asset at cost, the liability at commencement (Leases Y) plus the
  // initial direct costs (AE), which leave leasing charges, where their
  // purchase line landed.
  entry("leases", "Leased assets recognised in the year", [
    ...classes.map(([className, account]) => [account, leaseCostOfClass(className)]),
    [FINANCE_LEASE_LIABILITIES, -leases.totals.Y],
    [LEASING_CHARGES, -leases.totals.AE],
  ]);
  // Rows 79, 82 and 40: the year's lease payments (Z) leave leasing charges,
  // as the finance charge (AA) and the capital repaid (AB).
  entry("leases", "Lease payments as finance charge and capital", [
    [LEASING_CHARGES, -leases.totals.Z],
    ["bank-interest-paid", leases.totals.AA],
    [FINANCE_LEASE_LIABILITIES, leases.totals.AB],
  ]);
  // EH40 and EH41: the hire purchase and lease liabilities due within one
  // year move to creditors within one year.
  entry("leases", "Loans and finance leases due within one year", [
    [LONG_TERM_CREDITORS, hp.currentPortion],
    [FINANCE_LEASE_LIABILITIES, leases.totals.AC],
    [LOANS_WITHIN_ONE_YEAR, -(hp.currentPortion + leases.totals.AC)],
  ]);
  // Rows 40, 41 and 82: each loan at amortised cost, its arrangement fee on
  // the carrying amount, the interest charge less the interest paid, and the
  // part due within one year (the loan register's year-end journals).
  if (!lines.some((line) => String(line.documentReference ?? "").startsWith(LOAN_JOURNAL_REFERENCE_PREFIX))) {
    const byAccount = new Map();
    for (const line of loanYearEndLines(book, lines)) {
      const signed = line.debitCreditCode === "D" ? line.amount : -line.amount;
      byAccount.set(line.accountMainID, (byAccount.get(line.accountMainID) || 0) + signed);
    }
    entry("loans", "Loans at amortised cost", [...byAccount]);
  }
  // EH31 and EH48: the dividend the board minuted.
  entry("dividends", "Dividends declared", [
    ["dividends-declared", dividendDeclared],
    [DIVIDENDS_CREDITOR, -dividendDeclared],
  ]);
  // EH58 and EH35: interest received that arrived net of tax deducted at
  // source; the computation charges the gross and gives the tax back against
  // the charge. Interest paid gross leaves both nil.
  entry("tax.corporationTax", "Tax deducted from interest received", [
    ["interest-received", trialBalance.EH58],
    [CORPORATION_TAX, trialBalance.EH35],
  ]);
  // EH36 and EH25: the register's called up share capital not paid moves by
  // its increase, which the cash a share issue brings falls by.
  entry("members", "Called up share capital not paid", [
    [company("share-capital-not-paid"), trialBalance.EH36],
    [company("cash-account"), -trialBalance.EH36],
  ]);
  // EJ50 and EJ45: the deferred tax charge, the provision (CorporationTax
  // K43) less the opening balance.
  entry("tax.corporationTax", "Deferred tax charge", [
    ["deferred-tax-charge", trialBalance.EJ50],
    [company("deferred-tax"), -trialBalance.EJ50],
  ]);
  // EJ47 and EJ35: the corporation tax charge for the year.
  entry("tax.corporationTax", "Corporation tax charge", [
    ["corporation-tax-charge", corporationTaxCharge],
    [CORPORATION_TAX, -corporationTaxCharge],
  ]);
  return [...entries, ...employerPaymentSummaryPostings(book, lines)];
}

const EMPLOYER_PAYMENT_SUMMARIES = "employerPaymentSummaries";
const STATUTORY_PAY_KINDS = ["smp", "spp", "shpp", "sap", "spbp", "sncp"];

function statutoryPayReclaimed(summary) {
  const recovered = summary?.statutoryPayRecovered || {};
  return STATUTORY_PAY_KINDS.reduce((total, kind) => total + (recovered[kind]?.reclaimed || 0) + (recovered[kind]?.compensation || 0), 0);
}

/**
 * The set-offs the Employer Payment Summaries make against PAYE, one entry
 * per set-off and tax month. A summary's figures are year to date, so each
 * posts its increase over the summary before it in the same tax year; a
 * summary whose tax month starts outside the book's period posts nothing and
 * serves only as that baseline. The Employment Allowance, once a summary
 * claims it, sets the employer NI of the book's payroll lines in each tax
 * month from the claim on against PAYE, until the year's allowance (tax.nationalInsurance.employmentAllowance,
 * less what was used before the book opened) is spent. Each entry is dated
 * the last day of its tax month, or the book's last day if that comes first.
 * @param {Object} book - a Company book
 * @param {Array} lines
 * @returns {Array<{register: string, description: string, date: string, postings: Array}>}
 */
export function employerPaymentSummaryPostings(book, lines) {
  assertCompany(book);
  const summaries = book[EMPLOYER_PAYMENT_SUMMARIES] || [];
  if (summaries.length === 0) return [];
  const periodStart = isoDay(book.documentInfo?.periodCoveredStart);
  const periodEnd = isoDay(book.documentInfo?.periodCoveredEnd);
  const inPeriod = (taxYear, taxMonth) => {
    const { first } = taxMonthDays(taxYear, taxMonth);
    return first >= periodStart && first <= periodEnd;
  };
  const dateOf = (taxYear, taxMonth) => {
    const { last } = taxMonthDays(taxYear, taxMonth);
    return last < periodEnd ? last : periodEnd;
  };
  const entries = [];
  const entry = (description, taxYear, taxMonth, signedByAccount) => {
    const postings = [];
    for (const [account, signed] of signedByAccount) post(postings, account, signed);
    if (postings.length > 0) {
      entries.push({ register: EMPLOYER_PAYMENT_SUMMARIES, description, date: dateOf(taxYear, taxMonth), postings });
    }
  };

  const byTaxYear = new Map();
  for (const summary of summaries) byTaxYear.set(summary.taxYear, [...(byTaxYear.get(summary.taxYear) || []), summary]);
  for (const [taxYear, yearSummaries] of byTaxYear) {
    const ordered = [...yearSummaries].sort((a, b) => a.taxMonth - b.taxMonth);
    ordered.forEach((summary, index) => {
      if (!inPeriod(taxYear, summary.taxMonth)) return;
      const previous = ordered[index - 1];
      const recovered = statutoryPayReclaimed(summary) - statutoryPayReclaimed(previous);
      entry(`Statutory pay recovered, tax month ${summary.taxMonth} of ${taxYear}`, taxYear, summary.taxMonth, [
        [PAYE, recovered],
        ["statutory-pay-recovered", -recovered],
      ]);
      const cis = (summary.cisDeductionsSuffered || 0) - (previous?.cisDeductionsSuffered || 0);
      entry(`CIS deductions suffered, tax month ${summary.taxMonth} of ${taxYear}`, taxYear, summary.taxMonth, [
        [PAYE, cis],
        [CIS, -cis],
      ]);
    });

    const claim = ordered.find((summary) => summary.employmentAllowance === true);
    if (!claim) continue;
    const allowance = book.tax?.nationalInsurance?.employmentAllowance;
    if (typeof allowance !== "number") {
      throw new Error(
        `The Employer Payment Summary for tax month ${claim.taxMonth} of ${taxYear} claims the Employment Allowance, and the book states no tax.nationalInsurance.employmentAllowance`,
      );
    }
    let remaining = allowance - (ordered[0].employmentAllowanceUsedBroughtForward || 0);
    const employerNIByTaxMonth = new Map();
    for (const line of lines) {
      if (line.sourceJournalID !== "payroll" || !isPosted(line)) continue;
      const period = taxPeriodOf(line.postingDate);
      if (period.taxYear !== taxYear) continue;
      employerNIByTaxMonth.set(period.taxMonth, (employerNIByTaxMonth.get(period.taxMonth) || 0) + payrollFigure(line, "employerNI"));
    }
    for (let taxMonth = claim.taxMonth; taxMonth <= 12 && remaining > 0; taxMonth++) {
      const used = Math.min(employerNIByTaxMonth.get(taxMonth) || 0, remaining);
      remaining -= used;
      entry(`Employment Allowance, tax month ${taxMonth} of ${taxYear}`, taxYear, taxMonth, [
        [PAYE, used],
        ["employers-ni", -used],
      ]);
    }
  }
  return entries;
}

const MONTH_KEYS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/**
 * What a Company book's Employer Payment Summaries set off against PAYE in
 * each calendar month the tax month opens in: the Employment Allowance used
 * and the CIS deductions suffered, keyed like a scenario's payroll months.
 * A tax month runs from the 6th, and its entry is dated on its last day or on
 * the book's last day, so a date on or before the 5th belongs to the month
 * before.
 * @param {Object} book - a Company book
 * @param {Array} lines
 * @returns {Object<string, {employmentAllowance: number, cisSetOff: number}>}
 */
export function payrollSetOffsByMonth(book, lines) {
  const byMonth = {};
  for (const entry of employerPaymentSummaryPostings(book, lines)) {
    const accounts = entry.postings.map((posting) => posting.account);
    const kind = accounts.includes("employers-ni") ? "employmentAllowance" : accounts.includes(CIS) ? "cisSetOff" : undefined;
    if (!kind) continue;
    const paye = entry.postings.find((posting) => posting.account === PAYE);
    const date = new Date(`${entry.date}T00:00:00Z`);
    const monthIndex = date.getUTCDate() <= 5 ? (date.getUTCMonth() + 11) % 12 : date.getUTCMonth();
    const month = MONTH_KEYS[monthIndex];
    byMonth[month] ??= { employmentAllowance: 0, cisSetOff: 0 };
    byMonth[month][kind] += paye.debit - paye.credit;
  }
  return byMonth;
}

/**
 * The account names a trial balance prints: the book's chart, then the
 * accounts the posting rules add, then the Company chart's own words.
 */
export function postingAccountNames(book) {
  const names = { ...COMPANY_ACCOUNT_NAMES, ...POSTING_ACCOUNTS };
  for (const accounts of Object.values(book?.accounts || {})) {
    for (const [id, account] of Object.entries(accounts || {})) names[id] = account?.accountMainDescription ?? names[id];
  }
  return names;
}

// ── Exchange differences ─────────────────────────────────────────────────────

// The control account a foreign sale or purchase is owed on, and the bank
// code of the bank line that settles it.
const FOREIGN_ITEM_JOURNALS = {
  sales: { control: TRADE_DEBTORS, settlingBankCode: "DR" },
  purchases: { control: TRADE_CREDITORS, settlingBankCode: "CR" },
};
const ORIGINAL_AMOUNT_FIELDS = [
  "amountOriginalAmount",
  "amountOriginalCurrency",
  "amountOriginalExchangeRate",
  "amountOriginalExchangeRateDate",
];
const EXCHANGE_REFERENCE_PREFIX = "FX-";

const penceOf = (pounds) => Math.round(pounds * 100);
const isForeign = (line) =>
  ORIGINAL_AMOUNT_FIELDS.every((field) => line[field] !== undefined) && line.amountOriginalCurrency !== POUNDS_STERLING;

// Debit less credit, in pence, that a line posts to one account.
function signedPenceOn(book, line, lines, account) {
  return postingsOf(book, line, lines)
    .filter((posting) => posting.account === account)
    .reduce((total, posting) => total + penceOf(posting.debit) - penceOf(posting.credit), 0);
}

function originalText(currency, amount) {
  return `${currency} ${amount.toFixed(2)}`;
}

/**
 * The exchange differences a Company book's foreign sales and purchases
 * give rise to, as pounds journal entries to exchange-differences against trade debtors or
 * trade creditors, in the shape addJournalEntry takes.
 *
 * A sale or purchase is foreign when it states all four original-amount
 * fields in a currency other than pounds. A bank line settles it when it is
 * coded DR (a sale) or CR (a purchase), carries the same documentReference
 * and states its own original amount in the same currency. Each settlement
 * realises the difference between the pounds banked and the pounds the
 * settled share was recorded at, dated the day it was banked. The share
 * still open at the year end retranslates at the closing rate, dated the
 * last day of the period. A currency with no closing rate, a reference two
 * foreign items share, and a settlement larger than its item are listed
 * apart with the reason, and nothing posts for them.
 * @param {Object} book - a Company book
 * @param {Array} lines
 * @param {{closingRates?: Object<string, {rate: number, date: string, source: string}>}} [options] -
 *   each currency's closing rate in pounds for one unit, with the day and the source it was taken from
 * @returns {{entries: Array<{documentReference: string, reason: string, entryType: string, lines: Array}>, apart: Array<{entryNumber: string, reason: string}>}}
 */
export function exchangeDifferenceEntries(book, lines, { closingRates = {} } = {}) {
  assertCompany(book);
  const periodEnd = isoDay(book.documentInfo?.periodCoveredEnd);
  const entries = [];
  const apart = [];
  let next = 1;
  for (const line of lines) {
    const numbered = String(line.documentReference ?? "").match(/^FX-(\d+)$/);
    if (numbered) next = Math.max(next, Number(numbered[1]) + 1);
  }
  const addEntry = (date, control, signedOnControl, reason) => {
    if (signedOnControl === 0) return;
    const documentReference = EXCHANGE_REFERENCE_PREFIX + String(next++).padStart(3, "0");
    const leg = (suffix, accountMainID, signed) => ({
      entryNumber: `${documentReference}-${suffix}`,
      postingDate: date,
      accountMainID,
      debitCreditCode: signed > 0 ? "D" : "C",
      amount: Math.abs(signed) / 100,
    });
    entries.push({
      documentReference,
      reason,
      entryType: "adjusting",
      lines: [leg(1, control, signedOnControl), leg(2, EXCHANGE_DIFFERENCES, -signedOnControl)],
    });
  };

  const items = lines.filter(
    (line) => FOREIGN_ITEM_JOURNALS[line.sourceJournalID] && isForeign(line) && reasonApart(book, line, lines) === undefined,
  );
  const settlements = lines.filter(
    (line) => line.sourceJournalID === "bank" && isForeign(line) && reasonApart(book, line, lines) === undefined,
  );
  for (const item of items) {
    const { control, settlingBankCode } = FOREIGN_ITEM_JOURNALS[item.sourceJournalID];
    const currency = item.amountOriginalCurrency;
    const reference = item.documentReference;
    const sharing = reference
      ? items.filter((other) => other.documentReference === reference && other.amountOriginalCurrency === currency)
      : [item];
    if (sharing.length > 1) {
      apart.push({
        entryNumber: item.entryNumber,
        reason: `${sharing.length} foreign items carry the reference ${reference}, so no settlement can be told apart`,
      });
      continue;
    }
    const carried = signedPenceOn(book, item, lines, control);
    const sign = Math.sign(carried);
    const original = item.amountOriginalAmount;
    const settling = settlements
      .filter(
        (bank) =>
          reference &&
          bank.documentReference === reference &&
          bank.amountOriginalCurrency === currency &&
          bank["diya-gl:bankCode"] === settlingBankCode,
      )
      .sort((a, b) => (isoDay(a.postingDate) < isoDay(b.postingDate) ? -1 : 1));
    const settledOriginal = settling.reduce((total, bank) => total + bank.amountOriginalAmount, 0);
    if (sign === 0 || original <= 0 || penceOf(settledOriginal) > penceOf(original)) {
      apart.push({
        entryNumber: item.entryNumber,
        reason: `${originalText(currency, settledOriginal)} settles an item of ${originalText(currency, original)}`,
      });
      continue;
    }

    let share = 0;
    let allocated = 0;
    for (const bank of settling) {
      share += bank.amountOriginalAmount / original;
      const recordedShare = Math.round(carried * share) - allocated;
      allocated += recordedShare;
      const residual = recordedShare + signedPenceOn(book, bank, lines, control);
      addEntry(
        isoDay(bank.postingDate),
        control,
        -residual,
        `Exchange difference realised on ${reference}: ${originalText(currency, bank.amountOriginalAmount)} recorded at ${item.amountOriginalExchangeRate}, settled by ${bank.entryNumber} at ${bank.amountOriginalExchangeRate}`,
      );
    }

    const open = Math.round((original - settledOriginal) * 100) / 100;
    if (open === 0) continue;
    const closing = closingRates[currency];
    if (!closing || !(closing.rate > 0)) {
      apart.push({
        entryNumber: item.entryNumber,
        reason: `${originalText(currency, open)} is open at the year end and no closing rate for ${currency} is given`,
      });
      continue;
    }
    const retranslated = sign * Math.round(open * closing.rate * 100);
    addEntry(
      periodEnd,
      control,
      retranslated - (carried - allocated),
      `Retranslation of ${reference}: ${originalText(currency, open)} open at the year end, at the closing rate ${closing.rate} (${closing.source}, ${closing.date})`,
    );
  }
  return { entries, apart };
}
