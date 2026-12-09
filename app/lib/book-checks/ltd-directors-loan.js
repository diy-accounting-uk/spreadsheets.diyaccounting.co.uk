// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// book-checks/ltd-directors-loan.js -- the warnings that read a Company
// book's directors' loan account and its dividends register: a loan to the
// directors still out at the year end (CTA 2010 s455), a repayment followed
// within 30 days by a new loan (s464C), a balance owed by the directors above
// £10,000 (a beneficial loan, ITEPA 2003 s175 and s180), and a dividend above
// the distributable reserves on the day it was declared (CA 2006 s830).
//
// Pure functions only, so the page, the CLI and the MCP server run the same
// rules. A warning never blocks a save.

import { directorsLoanStatement, dividendsAgainstReserves } from "../directors-loan.js";

function formatMoney(value) {
  const sign = value < 0 ? "-" : "";
  return sign + "£" + Math.abs(value).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatRate(rate) {
  return (Math.round(rate * 10000) / 100).toString() + "%";
}

function isCompanyBookWithPeriod(ctx) {
  return Boolean(ctx.book && ctx.book.documentInfo && ctx.book.documentInfo.periodCoveredStart && ctx.book.documentInfo.periodCoveredEnd);
}

function offendersOf(ctx, entryNumbers) {
  const wanted = new Set(entryNumbers.filter(Boolean));
  return ctx.lines
    .filter(function (line) {
      return wanted.has(line.entryNumber);
    })
    .sort(function (a, b) {
      return a.entryNumber < b.entryNumber ? -1 : a.entryNumber > b.entryNumber ? 1 : 0;
    })
    .map(function (line) {
      return {
        entryNumber: line.entryNumber,
        sourceJournalID: line.sourceJournalID,
        postingDate: String(line.postingDate instanceof Date ? line.postingDate.toISOString() : line.postingDate).slice(0, 10),
        amount: line.amount,
        detailComment: line.detailComment || "",
      };
    });
}

// A book the posting rules cannot post (a line with no side, a payslip with
// two statutory pay kinds, an allowance claimed with no allowance stated)
// fails the check that owns the fault; the warnings that read the ledger name
// it and stand down rather than stop every other check. Only the ledger read
// is caught: a fault in a warning's own logic still throws.
function unreadable(id, error) {
  return {
    id: id,
    tier: "warning",
    label: "Not worked while the book cannot be posted: " + error.message,
    result: "pass",
    actual: 0,
    consequence: null,
    offenders: [],
  };
}

function readLedger(read) {
  try {
    return { value: read() };
  } catch (error) {
    return { error: error };
  }
}

function statementOf(ctx) {
  return readLedger(function () {
    return isCompanyBookWithPeriod(ctx) ? directorsLoanStatement(ctx.book, ctx.lines) : null;
  });
}

function s455Warning(ctx) {
  const read = statementOf(ctx);
  if (read.error) return unreadable("book-ltd-directors-loan-s455", read.error);
  const statement = read.value;
  const s455 = statement && statement.s455;
  const warn = Boolean(s455 && s455.exposed);
  const rates = warn
    ? Array.from(
        new Set(
          s455.outstanding.map(function (row) {
            return formatRate(row.rate);
          }),
        ),
      ).join(" and ")
    : "";
  return {
    id: "book-ltd-directors-loan-s455",
    tier: "warning",
    label: warn
      ? "The directors owe the company " + formatMoney(s455.overdrawnAtYearEnd) + " on the directors' loan account at the year end"
      : "No loan made to the directors in the year is still owed at the year end",
    result: warn ? "warn" : "pass",
    actual: warn ? s455.tax : 0,
    consequence: warn
      ? formatMoney(s455.loansInYearOutstanding) +
        " lent to the directors in the year is still owed at the year end, so the Company Tax Return charges " +
        formatMoney(s455.tax) +
        " under CTA 2010 s455 at " +
        rates +
        " (form CT600A) unless it is repaid by " +
        s455.repayBy +
        "; the tax is due on " +
        s455.taxDue +
        " and is refunded once the loan is repaid (s458)."
      : null,
    offenders: warn
      ? offendersOf(
          ctx,
          s455.outstanding.map(function (row) {
            return row.entryNumber;
          }),
        )
      : [],
  };
}

function bedAndBreakfastWarning(ctx) {
  const read = statementOf(ctx);
  if (read.error) return unreadable("book-ltd-directors-loan-repaid-and-redrawn", read.error);
  const statement = read.value;
  const flagged = statement ? statement.bedAndBreakfast : [];
  const warn = flagged.length > 0;
  return {
    id: "book-ltd-directors-loan-repaid-and-redrawn",
    tier: "warning",
    label:
      "No repayments totalling £5,000 or more within 30 days to the directors' loan account are followed within 30 days by new loans of £5,000 or more",
    result: warn ? "warn" : "pass",
    actual: flagged.length,
    consequence: warn
      ? flagged
          .map(function (row) {
            return (
              "The repayment of " +
              formatMoney(row.repaid) +
              " on " +
              row.postingDate +
              " is followed within 30 days by new loans of " +
              formatMoney(row.borrowedWithin30Days) +
              "."
            );
          })
          .join(" ") +
        " CTA 2010 s464C matches such a repayment against the new loans, so it does not reduce the s455 charge unless it was paid by a dividend or salary taxed on the director."
      : null,
    offenders: warn
      ? offendersOf(
          ctx,
          flagged.flatMap(function (row) {
            return [row.entryNumber].concat(row.advances);
          }),
        )
      : [],
  };
}

function beneficialLoanWarning(ctx) {
  const read = statementOf(ctx);
  if (read.error) return unreadable("book-ltd-directors-loan-beneficial", read.error);
  const statement = read.value;
  const years = statement
    ? statement.beneficialLoan.filter(function (year) {
        return year.beneficial;
      })
    : [];
  const warn = years.length > 0;
  return {
    id: "book-ltd-directors-loan-beneficial",
    tier: "warning",
    label: "The balance the directors owe on the directors' loan account stays at £10,000 or less",
    result: warn ? "warn" : "pass",
    actual: warn
      ? Math.max.apply(
          null,
          years.map(function (year) {
            return year.largestOwedByDirectors;
          }),
        )
      : 0,
    consequence: warn
      ? years
          .map(function (year) {
            return (
              "In tax year " +
              year.taxYear +
              " the directors owed up to " +
              formatMoney(year.largestOwedByDirectors) +
              ", first above £10,000 on " +
              year.firstOverThreshold +
              ": at the official rate of " +
              formatRate(year.officialRate) +
              " the benefit on the days the book holds is about " +
              formatMoney(year.benefit) +
              " before any interest the directors paid, with Class 1A National Insurance of " +
              formatMoney(year.class1A) +
              "."
            );
          })
          .join(" ") +
        " A loan above £10,000 at any time in a tax year is a beneficial loan (ITEPA 2003 s175 and s180), reported on form P11D."
      : null,
    offenders: [],
  };
}

function dividendsOnDeclarationWarning(ctx, taxData) {
  const dividends = (ctx.book && ctx.book.dividends) || [];
  if (dividends.length === 0 || !taxData || !isCompanyBookWithPeriod(ctx)) {
    return {
      id: "book-ltd-dividend-within-reserves-on-declaration",
      tier: "warning",
      label:
        dividends.length === 0
          ? "No dividend is declared"
          : "The distributable reserves on the day each dividend was declared are not known without the book's tax data.",
      result: "pass",
      actual: 0,
      consequence: null,
      offenders: [],
    };
  }
  const read = readLedger(function () {
    return dividendsAgainstReserves(ctx.book, ctx.lines, taxData);
  });
  if (read.error) return unreadable("book-ltd-dividend-within-reserves-on-declaration", read.error);
  const rows = read.value;
  const over = rows.filter(function (row) {
    return !row.within;
  });
  const warn = over.length > 0;
  return {
    id: "book-ltd-dividend-within-reserves-on-declaration",
    tier: "warning",
    label: rows
      .map(function (row) {
        return (
          "The dividend of " +
          formatMoney(row.amount) +
          " declared on " +
          row.declaredDate +
          " is set against distributable reserves of " +
          formatMoney(row.reserves.available) +
          " on that day."
        );
      })
      .join(" "),
    result: warn ? "warn" : "pass",
    actual: over.reduce(function (total, row) {
      return total + row.shortfall;
    }, 0),
    consequence: warn
      ? over
          .map(function (row) {
            return (
              "The dividend declared on " +
              row.declaredDate +
              " is " +
              formatMoney(row.shortfall) +
              " more than the retained profit brought forward of " +
              formatMoney(row.reserves.retainedProfitBroughtForward) +
              " plus the profit to that day of " +
              formatMoney(row.reserves.profitBeforeTax) +
              " less tax of " +
              formatMoney(row.reserves.tax) +
              " and dividends already declared of " +
              formatMoney(row.reserves.dividendsAlreadyDeclared) +
              "."
            );
          })
          .join(" ") +
        " A dividend paid out of more than the distributable profits is unlawful (CA 2006 s830), and a member who knew it can be made to repay it (s847)."
      : null,
    offenders: [],
  };
}

export const LTD_DIRECTORS_LOAN_WARNINGS = [s455Warning, bedAndBreakfastWarning, beneficialLoanWarning, dividendsOnDeclarationWarning];
