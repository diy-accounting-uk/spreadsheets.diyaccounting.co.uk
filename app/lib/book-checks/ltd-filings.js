// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// book-checks/ltd-filings.js -- the two warnings that read a Company book's
// filed VAT returns (diya-gl:filings): a filed return whose boxes the book
// no longer derives, and a VAT control account that no longer equals what
// the filed returns and the payments to HMRC leave owing.
//
// Pure functions only, so the page, the CLI and the MCP server run the same
// rules. A warning never blocks a save.

import { accountOfLongCode } from "../account-codes.js";
import { filingsOf, describeFiling, isoDay, VAT_BOXES } from "../diya-gl-filings.js";
import { vatReturnFromResults } from "../derivations/vat-return.js";
import { trialBalance } from "../book-queries.js";
import { isOpeningBalanceLine } from "../scenario-extractor.js";

const HALF_PENNY = 0.005;
const VAT_CONTROL_ACCOUNT = accountOfLongCode("ltd", "vat-liability");
const VAT_BANK_CODE = "RV";

function formatMoney(value) {
  return value.toLocaleString("en-GB", { style: "currency", currency: "GBP", signDisplay: "negative" });
}

function offenderOf(line) {
  return {
    entryNumber: line.entryNumber,
    sourceJournalID: line.sourceJournalID,
    postingDate: isoDay(line.postingDate),
    amount: line.amount,
    detailComment: line.detailComment || "",
  };
}

function dayAfter(isoDate) {
  const date = new Date(isoDate + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

// The VAT filings that carry the nine boxes, earliest first.
function filedReturns(book) {
  return filingsOf(book)
    .filter(function (filing) {
      return filing.kind === "vat" && filing.figures && typeof filing.figures.box5 === "number";
    })
    .sort(function (a, b) {
      return a.periodStart < b.periodStart ? -1 : a.periodStart > b.periodStart ? 1 : 0;
    });
}

// Each box of a filed return the book now derives differently, or the
// reason the book cannot derive the return at all.
function differencesOf(ctx, taxData, results, filing) {
  let derived;
  try {
    derived = vatReturnFromResults(ctx.book, ctx.lines, taxData, results, { periodEnd: filing.periodEnd });
  } catch (error) {
    return [error.message];
  }
  return VAT_BOXES.filter(function (box) {
    return typeof filing.figures[box] === "number" && Math.abs(derived.boxes[box] - filing.figures[box]) >= HALF_PENNY;
  }).map(function (box) {
    return box + " filed " + formatMoney(filing.figures[box]) + ", now " + formatMoney(derived.boxes[box]);
  });
}

function filedReturnChangedWarning(ctx, taxData, results) {
  const id = "book-vat-filed-return-changed";
  const returns = filedReturns(ctx.book);
  if (returns.length === 0 || !results || !taxData) {
    return {
      id: id,
      tier: "warning",
      label:
        returns.length === 0
          ? "No VAT return filed from this book records its boxes."
          : "The filed VAT returns are not re-derived without the calculated accounts.",
      result: "pass",
      actual: 0,
      consequence: null,
      offenders: [],
    };
  }
  const changed = returns
    .map(function (filing) {
      return { filing: filing, differences: differencesOf(ctx, taxData, results, filing) };
    })
    .filter(function (entry) {
      return entry.differences.length > 0;
    });
  const warn = changed.length > 0;
  return {
    id: id,
    tier: "warning",
    label: warn
      ? changed.length + " of " + returns.length + " filed VAT returns no longer match the book"
      : "Each of the " + returns.length + " filed VAT returns matches the book",
    result: warn ? "warn" : "pass",
    actual: changed.length,
    consequence: warn
      ? changed
          .map(function (entry) {
            return "The book no longer derives " + describeFiling(entry.filing) + ": " + entry.differences.join("; ") + ".";
          })
          .join(" ")
      : null,
    offenders: [],
  };
}

// The VAT control account owed to HMRC at the end of a day, from the trial
// balance built from the lines: a credit balance is owed.
function vatControlOwed(ctx, toDay) {
  const row = trialBalance(ctx.book, ctx.lines, { to: toDay }).accounts.find(function (account) {
    return account.account === VAT_CONTROL_ACCOUNT;
  });
  return row ? row.credit - row.debit : 0;
}

function openingVatOwed(lines) {
  return lines
    .filter(function (line) {
      return isOpeningBalanceLine(line) && String(line.accountMainID) === VAT_CONTROL_ACCOUNT;
    })
    .reduce(function (total, line) {
      return total + (line.debitCreditCode === "D" ? -line.amount : line.amount);
    }, 0);
}

// The returns cover every quarter from the book's first day, one after the
// other, when each starts the day after the one before it ends.
function coverFromStart(returns, periodStart) {
  if (returns.length === 0 || returns[0].periodStart !== periodStart) return false;
  for (let i = 1; i < returns.length; i++) {
    if (returns[i].periodStart !== dayAfter(returns[i - 1].periodEnd)) return false;
  }
  return true;
}

function vatControlDiffersFromFiledWarning(ctx) {
  const id = "book-vat-control-differs-from-filed";
  const returns = filedReturns(ctx.book);
  const periodStart = isoDay(ctx.book.documentInfo && ctx.book.documentInfo.periodCoveredStart);
  if (!coverFromStart(returns, periodStart)) {
    return {
      id: id,
      tier: "warning",
      label: "The VAT control account is tied to the filed returns once they cover every quarter from the book's first day.",
      result: "pass",
      actual: 0,
      consequence: null,
      offenders: [],
    };
  }
  const lastDay = returns[returns.length - 1].periodEnd;
  const payments = ctx.lines.filter(function (line) {
    return line.sourceJournalID === "bank" && line["diya-gl:bankCode"] === VAT_BANK_CODE && isoDay(line.postingDate) <= lastDay;
  });
  const paid = payments.reduce(function (total, line) {
    return total + (line.debitCreditCode === "C" ? line.amount : -line.amount);
  }, 0);
  const filed = returns.reduce(function (total, filing) {
    return total + filing.figures.box5;
  }, 0);
  const owed = vatControlOwed(ctx, lastDay);
  const expected = openingVatOwed(ctx.lines) + filed - paid;
  const difference = Math.round((owed - expected) * 100) / 100;
  // One penny per filed return: each return's boxes 3 and 4 round to the penny.
  const warn = Math.round(Math.abs(owed - expected) * 100) > returns.length;
  return {
    id: id,
    tier: "warning",
    label:
      "The VAT control account on " +
      lastDay +
      " is " +
      formatMoney(owed) +
      " against " +
      formatMoney(expected) +
      " from the filed returns",
    result: warn ? "warn" : "pass",
    actual: difference,
    consequence: warn
      ? "The VAT control account parts from the opening balance, the box 5 of each of the " +
        returns.length +
        " filed returns and the payments to HMRC by " +
        formatMoney(difference) +
        ", so a filed return or a payment to HMRC is not what the book holds."
      : null,
    offenders: warn ? payments.map(offenderOf) : [],
  };
}

export const LTD_FILING_WARNINGS = [filedReturnChangedWarning, vatControlDiffersFromFiledWarning];
