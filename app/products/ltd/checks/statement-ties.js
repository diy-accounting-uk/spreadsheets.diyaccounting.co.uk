// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// statement-ties.js — the filed accounts tied back to the book's lines. Each
// balance sheet line of accountsFacts against the trial balance built from
// the lines (book-queries.js trialBalance), summed over the accounts whose
// FRS 105 line it is; the profit for the year against income less expense
// from the same trial balance; and the closing profit and loss reserve
// against the opening reserve, the profit and the dividends the board
// declared. The trial balance stands before the year-end close, so the
// reserve has a check of its own and is not among the balance sheet lines.
//
// The sheet's presentation decides where an account whose balance changes
// side lands: an overdrawn set of statement accounts is a creditor due
// within one year, and an overdrawn directors' loan account is a current
// asset (accountsFacts), so the creditors due after more than one year keep
// only what is owed.

import { accountOfLongCode } from "../../../lib/account-codes.js";
import { accountsFacts } from "../../../lib/accounts-facts.js";
import { accountClasses } from "../../../lib/account-classes.js";
import { trialBalance } from "../../../lib/book-queries.js";
import { yearEndPostings } from "../../../lib/posting-rules.js";
import { buildOpeningBalance, isOpeningBalanceLine } from "../../../lib/scenario-extractor.js";

const PENNY = 0.01;

const TRIAL_BALANCE_BUILDS = "Statement ties: the trial balance builds from the lines";

// The statement accounts TrialBalance rows 22 to 24 total: current, savings
// and credit card. The published sheet moves them to creditors when their
// sum is overdrawn (PubBalSht E12 and E19); cash stays in current assets.
const STATEMENT_ACCOUNTS = new Set(
  ["current-account", "savings-account", "credit-card-account"].map((longCode) => accountOfLongCode("ltd", longCode)),
);

const DIRECTORS_LOAN_CONCEPT = "AmountsOwedToDirectors";

// The FRS 105 balance sheet lines the trial balance ties, with the side each
// is published on: an asset line is the accounts' debit balance, a
// liability or share capital line their credit balance.
const TIED_LINES = [
  ["fixedAssets", "fixed assets", 1],
  ["currentAssets", "current assets", 1],
  ["prepaymentsAccruedIncome", "prepayments and accrued income", 1],
  ["creditorsWithinOneYear", "creditors due within one year", -1],
  ["creditorsAfterOneYear", "creditors due after more than one year", -1],
  ["accrualsDeferredIncome", "accruals and deferred income", -1],
  ["calledUpShareCapital", "called up share capital", -1],
];

const PROFIT_AND_LOSS_CLASSES = new Set(["income", "expense"]);

/**
 * The trial balance's closing balance of each account, debit positive, with
 * the year-end postings the calculator takes from the registers.
 */
function closingBalances(book, lines, taxData) {
  const { accounts } = trialBalance(book, lines, { yearEndPostings: yearEndPostings(book, lines, taxData) });
  return accounts.map((row) => ({ account: row.account, balance: row.debit - row.credit }));
}

/**
 * Each tied balance sheet line's figure from the trial balance, and the
 * profit for the year as income less expense.
 * @returns {{lines: Object<string, number>, profit: number}}
 */
export function statementFiguresFromTrialBalance(book, lines, taxData) {
  const classes = accountClasses("ltd");
  const byLine = Object.fromEntries(TIED_LINES.map(([line]) => [line, 0]));
  let statementAccounts = 0;
  let profit = 0;
  for (const { account, balance } of closingBalances(book, lines, taxData)) {
    const entry = classes.get(account);
    if (!entry) throw new Error(`The trial balance names account ${account}, which the Company chart does not declare`);
    if (PROFIT_AND_LOSS_CLASSES.has(entry.accountClass)) {
      profit -= balance;
      continue;
    }
    if (STATEMENT_ACCOUNTS.has(account)) {
      statementAccounts += balance;
      continue;
    }
    if (entry.frs102?.concept === DIRECTORS_LOAN_CONCEPT && balance > 0) {
      byLine.currentAssets += balance;
      continue;
    }
    const line = entry.frs105?.line;
    if (line in byLine) byLine[line] += balance;
  }
  if (statementAccounts < 0) byLine.creditorsWithinOneYear += statementAccounts;
  else byLine.currentAssets += statementAccounts;
  const published = Object.fromEntries(TIED_LINES.map(([line, , side]) => [line, side * byLine[line] + 0]));
  return { lines: published, profit };
}

/**
 * The statement ties of a Company book, as checks.
 * @param {Object} ctx
 * @param {Function} ctx.check - check(name, actual, expected, tolerance)
 * @param {Function} ctx.checkText - checkText(name, actual, accepts, expectedDescription)
 * @param {Object} ctx.results - the calculated results
 * @param {Object} ctx.book
 * @param {Array} ctx.lines
 * @param {Object} ctx.taxData
 */
export function checkStatementTies({ check, checkText, results, book, lines, taxData }) {
  const facts = accountsFacts(results).frs105;
  // A line the posting rules cannot expand (a bank line with no side, a
  // code its workbook has no column for) leaves no trial balance to tie
  // to; the check fails naming the line, and the ties do not run.
  let fromLines;
  try {
    fromLines = statementFiguresFromTrialBalance(book, lines, taxData);
  } catch (error) {
    checkText(TRIAL_BALANCE_BUILDS, error.message, () => false, "every line posts under the posting rules");
    return;
  }
  checkText(TRIAL_BALANCE_BUILDS, "every line posts", () => true, "every line posts under the posting rules");
  for (const [line, label] of TIED_LINES) {
    check(`Statement ties: ${label} = the trial balance of the accounts that feed it`, facts[line].value, fromLines.lines[line], PENNY);
  }
  check("Statement ties: profit for the year = income less expense in the trial balance", facts.profit.value, fromLines.profit, PENNY);

  const opening = buildOpeningBalance(lines.filter(isOpeningBalanceLine));
  const dividendsDeclared = (book.dividends || []).reduce((total, dividend) => total + (dividend.amount || 0), 0);
  check(
    "Statement ties: closing profit and loss reserve = opening reserve + profit for the year - dividends declared",
    facts.profitAndLossAccount.value - (opening.capital_reserves || 0),
    (opening.retained_earnings || 0) + fromLines.profit - dividendsDeclared,
    PENNY,
  );
}
