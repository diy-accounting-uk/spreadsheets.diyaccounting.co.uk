// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-course-definitions.js — the bookkeeping course as tutorials. Each
// lesson is one learning outcome of the four units AAT publishes for its
// Level 2 and Level 3 Certificates in Bookkeeping, mapped to a window of one
// of the cheese shop's ladder books. The lesson's entries are the ladder
// book's own lines in its window, so the sample book on the step's endsAsOf
// completes the step and the book on its startsAsOf does not. The material
// is DIY Accounting's own; AAT's assessments are taken through AAT.

import { LADDER_BOOKS } from "./diya-gl-sample-ladder.js";

const SITE = "https://spreadsheets.diyaccounting.co.uk";
const SUBMIT = "https://submit.diyaccounting.co.uk/";

export const COURSE = {
  id: "bookkeeping",
  title: "Bookkeeping, mapped to AAT learning outcomes",
  words:
    "Twenty-three lessons, one for each learning outcome of AAT's Level 2 and Level 3 Certificates in Bookkeeping. Each lesson works in a step of the cheese shop's DIYA-GL book and points to the manual sections it teaches from. The lessons are DIY Accounting's own material: AAT has not written or approved them, and AAT's assessments are taken through AAT.",
  source:
    "Units and learning outcomes from the AAT Level 2 and Level 3 Certificate in Bookkeeping (Q2022) qualification specifications: https://www.aat.org.uk/qualifications-and-courses/bookkeeping/level-2-certificate-bookkeeping and https://aat.org.uk/qualifications-and-courses/bookkeeping/level-3-certificate-bookkeeping",
};

export const COURSE_UNITS = [
  {
    id: "introduction-to-bookkeeping",
    title: "Introduction to Bookkeeping",
    code: "H/618/3583",
    qualification: "AAT Level 2 Certificate in Bookkeeping",
  },
  {
    id: "principles-of-bookkeeping-controls",
    title: "Principles of Bookkeeping Controls",
    code: "K/618/3584",
    qualification: "AAT Level 2 Certificate in Bookkeeping",
  },
  {
    id: "financial-accounting-preparing-financial-statements",
    title: "Financial Accounting: Preparing Financial Statements",
    code: "R/618/3580",
    qualification: "AAT Level 3 Certificate in Bookkeeping",
  },
  {
    id: "tax-processes-for-businesses",
    title: "Tax Processes for Businesses",
    code: "Y/618/3581",
    qualification: "AAT Level 3 Certificate in Bookkeeping",
  },
];

// A manual section's web address, from its product page and fixed anchor id.
export function manualAnchorUrl(anchor) {
  const page = anchor.startsWith("bst-start") ? "bst-getting-started" : anchor.split("-")[0];
  return `${SITE}/guides/${page}.html#${anchor}`;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function dayWords(day) {
  const [year, month, date] = day.split("-").map(Number);
  return `${date} ${MONTHS[month - 1]} ${year}`;
}

const money = (amount) =>
  `£${Number(amount).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: "negative" })}`;

function vatWords(line) {
  if (line.taxCode === "S") return `standard rated at ${Math.round(Number(line.taxRate) * 100)}%`;
  if (line.taxCode === "R") return `reduced rated at ${Math.round(Number(line.taxRate) * 100)}%`;
  if (line.taxCode === "Z") return "zero rated";
  if (line.taxCode === "E") return "exempt from VAT";
  return "no VAT";
}

function accountName(book, id) {
  for (const table of Object.values(book.accounts || {})) {
    if (table[id]?.accountMainDescription) return `${table[id].accountMainDescription} (${id})`;
  }
  return `account ${id}`;
}

// The words that ask for a line, from the line itself.
function entryWords(book, line) {
  const on = dayWords(line.postingDate);
  const account = accountName(book, line.accountMainID);
  const reference = line.documentReference ? ` ${line.documentReference}` : "";
  const item = line.lineItemComment ? `, ${line.lineItemComment.charAt(0).toLowerCase()}${line.lineItemComment.slice(1)}` : "";
  switch (line.sourceJournalID) {
    case "sales":
      return `Sale${reference} on ${on} to ${line.detailComment}${item}: ${money(line.amount)} to ${account}, ${vatWords(line)}.`;
    case "purchases":
      return `Purchase${reference} on ${on} from ${line.detailComment}${item}: ${money(line.amount)} to ${account}, ${vatWords(line)}.`;
    case "bank":
      return `Bank line on ${on}, ${line.detailComment}${item}: ${money(line.amount)} ${line.debitCreditCode === "D" ? "into" : "out of"} ${account}, bank code ${line["diya-gl:bankCode"]}.`;
    case "journal":
      return `Journal on ${on}, ${line.detailComment}${item}: ${money(line.amount)} ${line.debitCreditCode === "D" ? "debit" : "credit"} to ${account}.`;
    case "payroll":
      return `Payroll on ${on} for ${line.detailComment} (employee ${line["diya-gl:employeeID"]})${item}: gross pay ${money(line["diya-gl:grossPay"])}, ${money(line.amount)} to ${account}.`;
    default:
      throw new Error(`No words for a ${line.sourceJournalID} line`);
  }
}

// The fields of a ladder line that a learner's line is checked on, with the
// line's own reference and names so a line made for the learner reads as the
// book's.
const KEPT_FIELDS = [
  "sourceJournalID",
  "postingDate",
  "accountMainID",
  "amount",
  "debitCreditCode",
  "taxCode",
  "taxRate",
  "documentType",
  "documentReference",
  "detailComment",
  "lineItemComment",
  "paymentMethod",
  "diya-gl:bankCode",
  "diya-gl:bankAccountID",
  "diya-gl:partnerID",
  "diya-gl:employeeID",
  "diya-gl:grossPay",
  "diya-gl:incomeTax",
  "diya-gl:employeeNI",
  "diya-gl:employerNI",
  "diya-gl:netPay",
];

function ladderEntries(scenario, startsAsOf, endsAsOf) {
  const { book, lines } = LADDER_BOOKS[scenario];
  return lines
    .filter((line) => line.postingDate > startsAsOf && line.postingDate <= endsAsOf)
    .map((line) => ({
      id: line.entryNumber.toLowerCase(),
      words: entryWords(book, line),
      line: Object.fromEntries(KEPT_FIELDS.filter((field) => line[field] !== undefined).map((field) => [field, line[field]])),
    }));
}

// Each outcome: its unit and number, the ladder step and window, what the
// lesson teaches, the manual anchors, the diya-gl MCP tools and edit_lines
// edits it uses, the tools of DIY Accounting Submit's MCP it names and, where
// the outcome ends in a filing, the Submit page.
const OUTCOMES = [
  {
    unit: "introduction-to-bookkeeping",
    outcome: 1,
    title: "Set up bookkeeping systems",
    scenario: "cheese-shop-l1",
    startsAsOf: "2026-04-01",
    endsAsOf: "2026-04-06",
    words:
      "A bookkeeping system starts with the business's details, a chart of accounts and a code for each kind of sale and cost. The cheese shop's first week is a week of takings and the rent.",
    anchors: [
      "bst-start-business-details",
      "bst-business-details",
      "bst-sales-entry",
      "bst-purchases-entry",
      "bst-glossary-purchase-column-headings",
    ],
    tools: ["chart", "book"],
  },
  {
    unit: "introduction-to-bookkeeping",
    outcome: 2,
    title: "Process customer transactions",
    scenario: "cheese-shop-l2",
    startsAsOf: "2026-04-24",
    endsAsOf: "2026-04-25",
    words:
      "A customer transaction is a sale over the counter or an invoice that a customer pays later. The café's invoice stays owed until the customer pays it, so it is in the debtors at the month end.",
    anchors: ["se-sales-entry", "se-sales-code-letters", "se-debtors"],
    tools: ["lines"],
  },
  {
    unit: "introduction-to-bookkeeping",
    outcome: 3,
    title: "Process supplier transactions",
    scenario: "cheese-shop-l1",
    startsAsOf: "2026-04-06",
    endsAsOf: "2026-04-08",
    words:
      "A supplier invoice records what the business owes. Big Cheese Wholesale's invoice for the month's cheese is the shop's largest cost.",
    anchors: ["bst-purchases-entry", "bst-glossary-purchase-column-headings", "bst-opening-debtors-and-creditors"],
    tools: ["lines"],
  },
  {
    unit: "introduction-to-bookkeeping",
    outcome: 4,
    title: "Process receipts and payments",
    scenario: "cheese-shop-l2",
    startsAsOf: "2026-04-27",
    endsAsOf: "2026-04-28",
    words:
      "Receipts and payments are the money in and out of the bank and the till. At the month end the shop records the card takings, the supplier payments, the cash paid in from the till and the owner's drawings.",
    anchors: ["se-cash-and-bank", "se-bank-entry", "se-bank-code-letters", "se-cash"],
    tools: ["lines", "ledger"],
  },
  {
    unit: "introduction-to-bookkeeping",
    outcome: 5,
    title: "Process transactions into the ledger accounts",
    scenario: "cheese-shop-l5",
    startsAsOf: "2026-04-09",
    endsAsOf: "2026-04-10",
    words:
      "Each line posts to a ledger account. The company's payment to its supplier and two new costs each move two accounts: the nominal ledger shows them, and the trial balance adds them up.",
    anchors: ["ltd-purchases", "ltd-cash-and-bank", "ltd-trial-balance"],
    tools: ["ledger", "trial_balance"],
  },
  {
    unit: "principles-of-bookkeeping-controls",
    outcome: 1,
    title: "Use control accounts",
    scenario: "cheese-shop-l6",
    startsAsOf: "2026-06-27",
    endsAsOf: "2026-06-28",
    words:
      "A control account holds the total of a ledger: what customers owe, what suppliers are owed, the VAT owed to HMRC. The month end's sales, customer receipts and supplier payments move all three.",
    anchors: ["ltd-opening-debtors-creditors", "ltd-closing-debtors-creditors", "ltd-vat"],
    tools: ["ledger", "checks"],
  },
  {
    unit: "principles-of-bookkeeping-controls",
    outcome: 2,
    title: "Reconcile a bank statement with the cash book",
    scenario: "cheese-shop-l7",
    startsAsOf: "2026-04-27",
    endsAsOf: "2026-04-28",
    words:
      "A bank reconciliation agrees the cash book with the bank statement. Enter the month end's bank lines, then set the statement's closing balance and read the difference.",
    anchors: ["ltd-bank-reconciliation", "ltd-bank-codes", "se-bank-reconciliation"],
    tools: ["reconciliation"],
    edits: ["setStatementBalance"],
  },
  {
    unit: "principles-of-bookkeeping-controls",
    outcome: 3,
    title: "Use the journal",
    scenario: "cheese-shop-l7",
    startsAsOf: "2027-03-30",
    endsAsOf: "2027-03-31",
    words:
      "The journal records what no sale, purchase or bank line records: an accrual, a prepayment, a correction. Each journal entry has equal debits and credits.",
    anchors: ["ltd-journals", "ltd-year-end"],
    tools: ["trial_balance"],
    edits: ["addJournalEntry"],
  },
  {
    unit: "principles-of-bookkeeping-controls",
    outcome: 4,
    title: "Produce trial balances",
    scenario: "cheese-shop-l5",
    startsAsOf: "2026-04-27",
    endsAsOf: "2026-04-28",
    words:
      "A trial balance lists every ledger account's balance; the debits equal the credits. Enter the month end's bank and payroll lines, then read the trial balance at 30 April.",
    anchors: ["ltd-trial-balance", "ltd-payroll"],
    tools: ["trial_balance"],
  },
  {
    unit: "financial-accounting-preparing-financial-statements",
    outcome: 1,
    title: "Accounting principles",
    scenario: "cheese-shop-l5",
    startsAsOf: "2026-04-03",
    endsAsOf: "2026-04-04",
    words:
      "The accruals principle puts income and costs in the period they belong to, not the period the money moves; prudence keeps assets and income from being overstated. The company's first week of sales is income of April, whenever the cash is banked.",
    anchors: ["ltd-accounts-framework", "ltd-year-end"],
    tools: ["report"],
  },
  {
    unit: "financial-accounting-preparing-financial-statements",
    outcome: 2,
    title: "Advanced double-entry",
    scenario: "cheese-shop-l7",
    startsAsOf: "2026-04-25",
    endsAsOf: "2026-04-26",
    words:
      "Money a director draws from the company is not pay or a dividend: it is a loan, owed back to the company, and a loan still owed nine months after the year end costs the company tax.",
    anchors: ["ltd-directors-loan", "ltd-directors"],
    tools: ["ledger"],
  },
  {
    unit: "financial-accounting-preparing-financial-statements",
    outcome: 3,
    title: "Acquisition and disposal of non-current assets",
    scenario: "cheese-shop-l7",
    startsAsOf: "2026-09-30",
    endsAsOf: "2026-10-01",
    words:
      "A van bought is a non-current asset, not a cost of the year. The old van sold in part exchange leaves the fixed assets register, and its sale price against its value gives a profit or loss on disposal.",
    anchors: ["ltd-fixed-asset-additions", "ltd-fixed-asset-disposals", "ltd-capital-allowances"],
    tools: ["lines", "book"],
  },
  {
    unit: "financial-accounting-preparing-financial-statements",
    outcome: 4,
    title: "Depreciation",
    scenario: "cheese-shop-l7",
    startsAsOf: "2026-05-11",
    endsAsOf: "2026-05-12",
    words:
      "Depreciation spreads an asset's cost over the years it is used. The refrigerated counter is depreciated at the rate the Fixed Assets sheet states as the company's policy.",
    anchors: ["ltd-depreciation", "ltd-fixed-assets"],
    tools: ["report"],
  },
  {
    unit: "financial-accounting-preparing-financial-statements",
    outcome: 5,
    title: "Period end adjustments",
    scenario: "cheese-shop-l7",
    startsAsOf: "2027-03-30",
    endsAsOf: "2027-03-31",
    words:
      "At the year end, an accrual adds a cost owed but not yet invoiced, and a prepayment takes out a cost paid for the next year. The closing stock count is the other adjustment: the sole trader's book at step L1 shows it.",
    anchors: ["ltd-year-end", "ltd-stock", "bst-start-closing-stock"],
    tools: ["history"],
    edits: ["addJournalEntry"],
  },
  {
    unit: "financial-accounting-preparing-financial-statements",
    outcome: 6,
    title: "Produce and extend the trial balance",
    scenario: "cheese-shop-l7",
    startsAsOf: "2027-03-27",
    endsAsOf: "2027-03-28",
    words:
      "An extended trial balance takes each balance to the profit and loss account or the balance sheet. Enter the last month end's lines, then read the trial balance and the accounts it gives.",
    anchors: ["ltd-trial-balance", "ltd-financial-accounts"],
    tools: ["trial_balance", "report"],
  },
  {
    unit: "financial-accounting-preparing-financial-statements",
    outcome: 7,
    title: "Financial statements for sole traders and partnerships",
    scenario: "cheese-shop-l2-partnership",
    startsAsOf: "2026-04-27",
    endsAsOf: "2026-04-28",
    words:
      "A partnership's profit is shared between the partners. In this copy of the shop's step L2, two partners share the profit; each drawings line names the partner who drew it. Set the partners' profit shares with the setPartners edit, then read each partner's share in the report.",
    anchors: ["se-profit-and-loss", "se-financial-accounts", "se-self-assessment"],
    tools: ["report"],
    edits: ["setPartners"],
    submit: { words: "The Self Assessment figures go to HMRC through DIY Accounting Submit.", url: SUBMIT },
  },
  {
    unit: "financial-accounting-preparing-financial-statements",
    outcome: 8,
    title: "Profitability ratios",
    scenario: "cheese-shop-l6",
    startsAsOf: "2026-04-24",
    endsAsOf: "2026-04-25",
    words:
      "Gross margin is gross profit as a share of sales; net margin is net profit as a share of sales. Enter a week's sales, then read the key figures and work out both margins.",
    anchors: ["ltd-financial-accounts"],
    tools: ["ledger", "report"],
  },
  {
    unit: "financial-accounting-preparing-financial-statements",
    outcome: 9,
    title: "Incomplete records",
    scenario: "cheese-shop-l1",
    startsAsOf: "2026-04-08",
    endsAsOf: "2026-04-14",
    words:
      "With incomplete records the year is rebuilt from what there is: the bank statement and the stock count. DIY Accounting Submit's import_statement reads a bank statement into lines; the purchases and takings below come from it.",
    anchors: ["bst-bank-account-transactions", "bst-stock", "bst-start-closing-stock"],
    tools: ["lines"],
    submitTools: ["import_statement"],
  },
  {
    unit: "tax-processes-for-businesses",
    outcome: 1,
    title: "VAT legislation",
    scenario: "cheese-shop-l3",
    startsAsOf: "2026-04-03",
    endsAsOf: "2026-04-04",
    words:
      "A business must register for VAT when its taxable turnover goes over the threshold. Most cheese is zero rated as food; wine is standard rated. The shop's first VAT week has both.",
    anchors: ["se-value-added-tax", "se-vat-status", "se-vat-zero-rated"],
    tools: ["lines"],
  },
  {
    unit: "tax-processes-for-businesses",
    outcome: 2,
    title: "Calculate VAT",
    scenario: "cheese-shop-l3",
    startsAsOf: "2026-04-08",
    endsAsOf: "2026-04-12",
    words:
      "VAT is worked out from each line's net amount and rate. A zero-rated line has no VAT, an exempt line has none and is outside VAT, a standard-rated line has 20%. The flat rate scheme is a different method: a percentage of the gross turnover.",
    anchors: ["se-vat-zero-rated", "se-vat-flat-rate", "ltd-vat-flat-rate"],
    tools: ["lines"],
  },
  {
    unit: "tax-processes-for-businesses",
    outcome: 3,
    title: "Review and verify VAT returns",
    scenario: "cheese-shop-l6",
    startsAsOf: "2026-06-27",
    endsAsOf: "2026-06-30",
    words:
      "The VAT return's nine boxes come from the quarter's lines. Enter the quarter's last lines, then work out the return and check each box against the VAT sheet.",
    anchors: ["se-vat-return", "ltd-filing-vat", "ltd-vat"],
    tools: ["checks"],
    submitTools: ["derive_vat_return", "prepare_vat_return"],
    submit: { words: "DIY Accounting Submit files the VAT return with HMRC; you check the boxes and file it there.", url: SUBMIT },
  },
  {
    unit: "tax-processes-for-businesses",
    outcome: 4,
    title: "Principles of payroll",
    scenario: "cheese-shop-l4",
    startsAsOf: "2026-06-27",
    endsAsOf: "2026-06-28",
    words:
      "A pay run works out each employee's gross pay, Income Tax, National Insurance and net pay. The shop assistant's June pay run is a payroll line, and her net pay leaves the bank on the same day.",
    anchors: ["payslip-pay-run-monthly", "payslip-pay-hmrc", "se-payroll-run", "se-wages-interface"],
    tools: ["lines"],
  },
  {
    unit: "tax-processes-for-businesses",
    outcome: 5,
    title: "Report information within the organisation",
    scenario: "cheese-shop-l7",
    startsAsOf: "2027-02-27",
    endsAsOf: "2027-02-28",
    words:
      "Management reports tell the directors how the company is doing: the month's sales, the costs, the cash. Enter February's month end, then make the month's management pack.",
    anchors: ["ltd-financial-accounts", "ltd-filing-accounts", "ltd-filing-company-tax-return"],
    tools: ["ledger", "pack"],
    submit: { words: "DIY Accounting Submit files the company's accounts and Company Tax Return.", url: SUBMIT },
  },
];

function lessonPrompt(outcome, business) {
  return `Open the DIYA-GL sample book of ${business} as on ${dayWords(outcome.startsAsOf)} and teach me "${outcome.title}". Explain each entry from the manual sections, let me make the entries, then check them with the lesson's step.`;
}

/**
 * The course's lessons as tutorial definitions: one tutorial for each
 * learning outcome, with one step whose entries are the ladder book's lines
 * in the outcome's window, and a `course` field with the unit, the outcome,
 * the manual anchors, the tools and edits, the Submit page and the prompt for an
 * assistant.
 */
export const COURSE_LESSONS = OUTCOMES.map((outcome) => {
  const unit = COURSE_UNITS.find((candidate) => candidate.id === outcome.unit);
  const business = LADDER_BOOKS[outcome.scenario].book.entityInformation.organizationIdentifier;
  return {
    id: `${unit.id}-${outcome.outcome}`,
    title: outcome.title,
    scenario: outcome.scenario,
    words: `${unit.title}, learning outcome ${outcome.outcome}: ${outcome.title}. ${outcome.words}`,
    course: {
      unit: unit.id,
      unitTitle: unit.title,
      unitCode: unit.code,
      qualification: unit.qualification,
      outcome: outcome.outcome,
      outcomeTitle: outcome.title,
      ladderStep: LADDER_BOOKS[outcome.scenario].step,
      anchors: outcome.anchors,
      manual: outcome.anchors.map(manualAnchorUrl),
      tools: outcome.tools,
      edits: outcome.edits ?? [],
      submitTools: outcome.submitTools ?? [],
      submit: outcome.submit ?? null,
      prompt: lessonPrompt(outcome, business),
    },
    steps: [
      {
        id: "entries",
        title: `Make the entries of ${dayWords(outcome.endsAsOf)}`,
        startsAsOf: outcome.startsAsOf,
        endsAsOf: outcome.endsAsOf,
        words: `${business}'s book stands as on ${dayWords(outcome.startsAsOf)}. Make each entry below, dated after that day and up to ${dayWords(outcome.endsAsOf)}.`,
        entries: ladderEntries(outcome.scenario, outcome.startsAsOf, outcome.endsAsOf),
      },
    ],
  };
});
