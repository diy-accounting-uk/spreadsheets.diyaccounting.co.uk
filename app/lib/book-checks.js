// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// book-checks.js — the book checks and warnings, run over a book's own
// declared data: is every entry dated inside the accounting period, does
// every entry reach an account the book's own chart declares, is every
// amount a whole number of pence, plus the warnings that flag a book worth
// a second look. A check can pass or fail; a warning can only pass
// or warn -- neither kind ever blocks a save.
//
// Pure functions only, no Node built-ins and no DOM, so the browser page,
// the CLI and the MCP server run exactly the same rules over (book, lines,
// taxData). Fix-it helpers live beside the checks they belong to, built over
// the named edits in diya-gl-edits.js, so a caller applies a whole plan as
// one step without reimplementing an edit. A book naming a product with
// rules of its own runs those after the shared ones -- see book-checks/.

import {
  changeLinePostingDate,
  changeLineAccount,
  changeLineAmount,
  addSaleLine,
  addPurchaseLine,
  addBankLine,
  settleLineSide,
} from "./diya-gl-edits.js";
import { accountOfLongCode, accountOrderOf } from "./account-codes.js";
import { accountNameOf } from "./book-checks/account-names.js";
import { BOUGHT_ASSET_WARNINGS, CAR_VAT_WARNINGS, REGISTER_BOOK_HELPERS, REGISTER_WARNINGS } from "./book-checks/bought-assets.js";
import { LTD_PRODUCT_RULES } from "./book-checks/ltd.js";
import { hasUnclearSide, takesOff } from "./line-direction.js";
import { TAXI_PRODUCT_RULES } from "./book-checks/taxi.js";
import { SE_PRODUCT_RULES } from "./book-checks/se.js";
import { isOpeningBalanceLine, isStraddlingLine, signedAmount } from "./scenario-extractor.js";
import { isReadFromWorkbook } from "./year-lines.js";
import { flatRateSchemeOf, leavesSchemeUnsaid } from "./flat-rate-scheme.js";
import { isPosted } from "./posting-status.js";
import { payeByTaxMonth } from "./paye-report.js";
import { describeFiling, openRevisionsOf } from "./diya-gl-filings.js";
import { payrollWarnings } from "./book-checks/payroll.js";
import { namesNoField, netAmountIn, propertyOnOtherSide } from "./derivations/property-lines.js";
import { REGISTER_OWNED_ACCOUNTS, isInYearJournalLine, journalEntryRegister } from "./journal-accounts.js";
import { markAnswers, withCheckAnswer } from "./check-answers.js";
import {
  FOREIGN_PROPERTY_ACCOUNT_FIELD,
  PROPERTIES_FIELD,
  PROPERTY_REF_FIELD,
  UK_PROPERTY_ACCOUNT_FIELD,
  isPropertySupply,
  propertyAccount,
} from "./property-accounts.js";

const REVERSE_ON_FIELD = "diya-gl:reverseOn";

// ============================== shared helpers ==============================

function isoDate(value) {
  if (!value) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

function periodOf(book) {
  const info = (book && book.documentInfo) || {};
  return { start: isoDate(info.periodCoveredStart), end: isoDate(info.periodCoveredEnd) };
}

// Half up away from zero at the penny, guarded against binary-float noise.
function round2(value) {
  const scaled = value * 100;
  const guarded = scaled + (scaled >= 0 ? 1 : -1) * Math.max(Math.abs(scaled), 1) * 1e-9;
  const sign = guarded < 0 ? -1 : 1;
  return (sign * Math.round(Math.abs(guarded))) / 100;
}

function isWholePence(amount) {
  return typeof amount === "number" && isFinite(amount) && Math.abs(amount * 100 - Math.round(amount * 100)) < 1e-6;
}

function formatMoney(value) {
  return value.toLocaleString("en-GB", { style: "currency", currency: "GBP", signDisplay: "negative" });
}

// The book's own chart of accounts, one list per journal -- book.toml's
// [accounts.sales.*] and [accounts.purchases.*] tables, the accounts the
// book itself declares rather than any one product's fixed money-column
// map. A book on a different chart (the Taxi Driver masters read onto the
// Basic Sole Trader package's columns, for one) still gets a true reading:
// its entries reach the accounts it actually declares.
function chartOf(book) {
  const accounts = (book && book.accounts) || {};
  function listOf(side) {
    const section = accounts[side] || {};
    return Object.keys(section)
      .sort(accountOrderOf(book))
      .map((code) => ({ code, description: section[code].accountMainDescription || "Account " + code }));
  }
  return { sales: listOf("sales"), purchases: listOf("purchases") };
}

function declaredCodes(chart, journal) {
  const side = journal === "sales" ? chart.sales : journal === "purchases" ? chart.purchases : [];
  const codes = new Set();
  for (const account of side) codes.add(account.code);
  return codes;
}

function reachesAnAccount(chart, line) {
  return declaredCodes(chart, line.sourceJournalID).has(String(line.accountMainID));
}

// The account an offending line is reposted to: the book's own chart for
// that journal, preferring the code each product's sheet files
// miscellaneous spend under, falling back to whichever account the chart
// declares first. A book whose chart declares nothing on that side, or
// whose product has no entry here, gets no preferred code and falls back.
const REPOST_PREFERRED = {
  BasicSoleTrader: { sales: accountOfLongCode("bst", "sales-product-a"), purchases: accountOfLongCode("bst", "other-expenses") },
  TaxiDriver: { sales: accountOfLongCode("taxi", "fares"), purchases: accountOfLongCode("taxi", "other-expenses") },
  SelfEmployed: { sales: accountOfLongCode("se", "sales-product-a"), purchases: accountOfLongCode("se", "other-direct-costs") },
};

function repostAccount(ctx, journal) {
  const product = (ctx.book && ctx.book.entityInformation && ctx.book.entityInformation["diya-gl:product"]) || "";
  const preferred = (REPOST_PREFERRED[product] || {})[journal];
  const list = (journal === "sales" ? ctx.chart.sales : ctx.chart.purchases) || [];
  return list.find((account) => account.code === preferred) || list[0] || null;
}

function clampIntoPeriod(date, period) {
  if (date < period.start) return period.start;
  if (date > period.end) return period.end;
  return date;
}

function monthKeyOf(dateStr) {
  return dateStr.slice(0, 7);
}

function nextMonthKey(key) {
  const parts = key.split("-").map(Number);
  const year = parts[0];
  const month = parts[1];
  return month === 12 ? year + 1 + "-01" : year + "-" + String(month + 1).padStart(2, "0");
}

function offenderOf(line) {
  return {
    entryNumber: line.entryNumber,
    postingDate: line.postingDate,
    accountMainID: line.accountMainID,
    detail: line.detailComment || "",
    amount: line.amount,
  };
}

function byEntryNumber(a, b) {
  const ka = a.entryNumber || "";
  const kb = b.entryNumber || "";
  return ka < kb ? -1 : ka > kb ? 1 : 0;
}

// ============================== the three checks ==============================
// Each spec answers: which lines offend, why it matters, and (where a
// mechanical fix exists) how to build and apply the fix-it plan. `ctx` is
// { book, lines, period, chart }.

function sidesInWords(offenders) {
  const debits = offenders.filter((line) => line.sourceJournalID === "sales").length;
  const credits = offenders.length - debits;
  return [
    debits > 0 && debits + (debits === 1 ? " sale is" : " sales are") + " entered as a debit, and a sale is a credit",
    credits > 0 && credits + (credits === 1 ? " purchase is" : " purchases are") + " entered as a credit, and a purchase is a debit",
  ]
    .filter(Boolean)
    .join(". ");
}

function settleSides(isRefund) {
  return function (ctx, offenders) {
    return offenders.reduce(function (lines, offender) {
      return settleLineSide(ctx.book, lines, { entryNumber: offender.entryNumber, isRefund: isRefund });
    }, ctx.lines);
  };
}

function settleSidesPlan(title, becomes) {
  return function (ctx, offenders) {
    return {
      title: title,
      changes: offenders.map(function (line) {
        return {
          entryNumber: line.entryNumber,
          was: line.sourceJournalID === "sales" ? "a debit" : "a credit",
          becomes: becomes(line),
          what: line.detailComment || "",
        };
      }),
    };
  };
}

const CHECK_SPECS = [
  {
    id: "book-sale-or-purchase-side",
    label: "No sale is entered as a debit, and no purchase as a credit",
    offenders: function (ctx) {
      return ctx.lines.filter(hasUnclearSide);
    },
    consequence: function (ctx, offenders) {
      return (
        sidesInWords(offenders) +
        ". The figures count each one as a sale or a purchase. If it is a refund, make it a credit note; if it is a sale or a purchase, take the side off."
      );
    },
    // Two answers, and only the person knows which one each entry needs.
    helpers: {
      refund: {
        buildHelper: settleSidesPlan("Make refunds into credit notes", function () {
          return "a credit note";
        }),
        apply: settleSides(true),
      },
      sale: {
        buildHelper: settleSidesPlan("Take the side off sales and purchases", function (line) {
          return line.sourceJournalID === "sales" ? "a sale" : "a purchase";
        }),
        apply: settleSides(false),
      },
    },
  },
  {
    id: "book-dates-in-period",
    label: "Every entry is dated inside the accounting period",
    offenders: function (ctx) {
      return ctx.lines.filter(function (line) {
        return line.postingDate < ctx.period.start || line.postingDate > ctx.period.end;
      });
    },
    consequence: function (ctx) {
      return (
        "An entry dated outside " +
        ctx.period.start +
        " to " +
        ctx.period.end +
        " is in no month of the year, so no month lists it. " +
        (isReadFromWorkbook(ctx.book)
          ? "The workbook counts it in the month of its tab, and the figures read from the workbook do too."
          : "The figures of the year leave it out.")
      );
    },
    buildHelper: function (ctx, offenders) {
      return {
        title: "Move these entries into the period",
        actionLabel: "Move " + offenders.length + (offenders.length === 1 ? " entry" : " entries") + " into the period",
        changes: offenders.map(function (line) {
          return {
            entryNumber: line.entryNumber,
            was: line.postingDate,
            becomes: clampIntoPeriod(line.postingDate, ctx.period),
            amount: line.amount,
            what: "date",
          };
        }),
      };
    },
    apply: function (ctx, offenders) {
      return offenders.reduce(function (currentLines, line) {
        return changeLinePostingDate(ctx.book, currentLines, {
          entryNumber: line.entryNumber,
          newPostingDate: clampIntoPeriod(line.postingDate, ctx.period),
        });
      }, ctx.lines);
    },
  },
  {
    id: "book-accounts-in-chart",
    label: "Every entry reaches an account in the book's chart",
    offenders: function (ctx) {
      return ctx.lines.filter(function (line) {
        return !reachesAnAccount(ctx.chart, line);
      });
    },
    consequence: function () {
      return "An entry posted to an account outside the chart is filtered out before any sheet totals it, so its amount reaches no column at all.";
    },
    buildHelper: function (ctx, offenders) {
      const changes = [];
      for (const line of offenders) {
        const account = repostAccount(ctx, line.sourceJournalID);
        if (!account) return null;
        changes.push({
          entryNumber: line.entryNumber,
          was: accountNameOf(ctx.book, line.accountMainID),
          becomes: account.description,
          amount: line.amount,
          what: "account",
        });
      }
      return {
        title: "Repost these entries to the chart",
        actionLabel: "Repost " + offenders.length + (offenders.length === 1 ? " entry" : " entries"),
        changes: changes,
      };
    },
    apply: function (ctx, offenders) {
      return offenders.reduce(function (currentLines, line) {
        const account = repostAccount(ctx, line.sourceJournalID);
        if (!account) throw new Error("No account in the book's chart to repost this entry to.");
        return changeLineAccount(ctx.book, currentLines, { entryNumber: line.entryNumber, newAccountMainID: account.code });
      }, ctx.lines);
    },
  },
  {
    id: "book-amounts-whole-pence",
    label: "Every amount is a whole number of pence",
    offenders: function (ctx) {
      return ctx.lines.filter(function (line) {
        return !isWholePence(line.amount);
      });
    },
    consequence: function () {
      return "An amount finer than a penny is carried in full through the totals but shown rounded, so the sheet's own figures stop adding up to what is printed.";
    },
    buildHelper: function (ctx, offenders) {
      return {
        title: "Round these amounts to the penny",
        actionLabel: "Round " + offenders.length + (offenders.length === 1 ? " amount" : " amounts"),
        changes: offenders.map(function (line) {
          return {
            entryNumber: line.entryNumber,
            was: String(line.amount),
            becomes: round2(line.amount).toFixed(2),
            amount: line.amount,
            what: "amount",
          };
        }),
      };
    },
    apply: function (ctx, offenders) {
      return offenders.reduce(function (currentLines, line) {
        return changeLineAmount(ctx.book, currentLines, { entryNumber: line.entryNumber, newAmount: round2(line.amount) });
      }, ctx.lines);
    },
  },
];

// ============================== the per-product rules ==============================
// A product's own checks and warnings, and the shared checks whose
// offenders that product reads differently, keyed by the product name the
// book states in entityInformation["diya-gl:product"]. A book naming a
// product with no entry here runs the shared rules alone.

const SHARED_RULES_ONLY = { checks: [], warnings: [], sharedOffenders: {} };
const withRegister = (rules, warnings = []) => ({
  ...rules,
  warnings: [...rules.warnings, ...warnings, ...REGISTER_WARNINGS],
  bookHelpers: { ...rules.bookHelpers, ...REGISTER_BOOK_HELPERS },
});
const PRODUCT_RULES = {
  Company: withRegister(LTD_PRODUCT_RULES, [...BOUGHT_ASSET_WARNINGS, ...CAR_VAT_WARNINGS]),
  TaxiDriver: withRegister(TAXI_PRODUCT_RULES),
  SelfEmployed: withRegister(SE_PRODUCT_RULES, [...BOUGHT_ASSET_WARNINGS, ...CAR_VAT_WARNINGS]),
  BasicSoleTrader: withRegister(SHARED_RULES_ONLY, BOUGHT_ASSET_WARNINGS),
};

function productRulesFor(book) {
  const entity = (book && book.entityInformation) || {};
  return PRODUCT_RULES[entity["diya-gl:product"]] || SHARED_RULES_ONLY;
}

function specsFor(ctx) {
  return CHECK_SPECS.concat(ctx.productRules.checks);
}

function offendersFor(spec, ctx) {
  const narrow = ctx.productRules.sharedOffenders[spec.id];
  const offenders = spec.offenders(ctx);
  return (narrow ? narrow(ctx, offenders) : offenders).slice().sort(byEntryNumber);
}

function checkSpecById(ctx, checkId) {
  return specsFor(ctx).find(function (spec) {
    return spec.id === checkId;
  });
}

function contextOf(book, lines) {
  return { book: book, lines: lines, period: periodOf(book), chart: chartOf(book), productRules: productRulesFor(book) };
}

function runChecks(ctx) {
  return specsFor(ctx).map(function (spec) {
    const offenders = offendersFor(spec, ctx);
    const pass = offenders.length === 0;
    const result = {
      id: spec.id,
      tier: "check",
      label: spec.label,
      result: pass ? "pass" : "fail",
      actual: offenders.length,
      consequence: pass ? null : spec.consequence(ctx, offenders),
      offenders: offenders.map(offenderOf),
    };
    if (!pass) {
      // A check whose fix changes the book rather than its lines names its
      // helper in the product's bookHelpers registry, and is applied
      // through applyBookHelper rather than applyHelper.
      const bookHelper = (ctx.productRules.bookHelpers || {})[spec.id];
      if (bookHelper) {
        const plan = bookHelper.buildHelper(ctx, bookHelper.offenders(ctx));
        if (plan) result.helper = { id: spec.id, label: plan.title, kind: "book" };
      } else if (spec.buildHelper) {
        const plan = spec.buildHelper(ctx, offenders);
        if (plan) result.helper = { id: spec.id, label: plan.title };
      } else if (spec.helpers) {
        result.helpers = Object.keys(spec.helpers).map(function (name) {
          return { id: spec.id + "/" + name, label: spec.helpers[name].buildHelper(ctx, offenders).title };
        });
      }
    }
    return result;
  });
}

// ============================== the five warnings ==============================
// Advisory only: a warning can pass or warn, never fail, and never blocks
// a save. Each rule looks at the same ctx the checks use, plus taxData for
// the year's VAT registration threshold.

// Turnover for the year the book covers. A straddling line is returned on a
// VAT period either side of that year, so its sale belongs to a different
// year's turnover and not to this one.
function salesTotal(lines) {
  let total = 0;
  for (const line of lines) if (line.sourceJournalID === "sales" && !isStraddlingLine(line)) total += signedAmount(line);
  return total;
}

function isVatRegistered(book) {
  return ((book && book.entityInformation) || {})["diya-gl:vatRegistered"] === true;
}

// The codes of a sale that taxable turnover leaves out: exempt, outside the
// scope of VAT, and no supply at all. gov.uk, Register for VAT: "Taxable
// turnover is the total value of everything you sell that is not VAT exempt or
// 'out of scope'." Most residential rent is exempt; a holiday let is not.
const CODES_OUTSIDE_TAXABLE_TURNOVER = new Set(["E", "OS", "NA"]);

// The year's sales as the registration threshold counts them. A trade line
// counts whatever its code. A property line counts by its code, and one with no
// code counts, as it does on the VAT return.
function taxableTurnoverOf(ctx, vat) {
  const trade = salesTotal(
    ctx.lines.filter(function (line) {
      return !propertyAccount(line.accountMainID);
    }),
  );
  const property = ctx.lines.filter(function (line) {
    return line.sourceJournalID === "sales" && isPropertySupply(line) && isPosted(line) && !isStraddlingLine(line);
  });
  const registered = isVatRegistered(ctx.book);
  const netAmount = netAmountIn(ctx.book || {});
  const net = function (total, line) {
    return total + netAmount(line);
  };
  const isTaxable = function (line) {
    return !CODES_OUTSIDE_TAXABLE_TURNOVER.has(line.taxCode);
  };
  const counted = property.filter(isTaxable);
  const leftOut = property.filter(function (line) {
    return !isTaxable(line);
  });
  const tradeNet = registered ? round2(trade / (1 + (typeof vat.standard_rate === "number" ? vat.standard_rate : 0))) : trade;
  return {
    turnover: counted.length > 0 ? round2(tradeNet + counted.reduce(net, 0)) : tradeNet,
    leftOut: round2(leftOut.reduce(net, 0)),
    uncoded: counted.filter(function (line) {
      return line.taxCode === undefined;
    }).length,
  };
}

function leavingOut(amount) {
  return amount === 0 ? "" : ", without " + formatMoney(amount) + " of property income that is not taxable for VAT";
}

// A registered book charges VAT on top of its prices, so its sales journal
// carries gross figures and the turnover is the net of them. A book that says
// it is registered has already done what the warning asks, so it passes.
function registeredVatResult(ctx, vat, threshold) {
  const { turnover, leftOut } = taxableTurnoverOf(ctx, vat);
  const label =
    threshold === null
      ? "Turnover for the year is " +
        formatMoney(turnover) +
        " net of VAT" +
        leavingOut(leftOut) +
        "; the book says the business is registered."
      : "Turnover for the year is " +
        formatMoney(turnover) +
        " net of VAT" +
        leavingOut(leftOut) +
        ", against a " +
        formatMoney(threshold) +
        " VAT registration threshold; the book says the business is registered.";
  return {
    id: "book-vat-threshold",
    tier: "warning",
    label: label,
    result: "pass",
    actual: turnover,
    consequence: null,
    offenders: [],
  };
}

// An unregistered business charges no VAT, so its sales count as they stand.
function vatWarning(ctx, taxData) {
  const vat = (taxData && taxData.vat) || {};
  const threshold = typeof vat.registration_threshold === "number" ? vat.registration_threshold : null;
  if (isVatRegistered(ctx.book)) return registeredVatResult(ctx, vat, threshold);
  const { turnover, leftOut, uncoded } = taxableTurnoverOf(ctx, vat);
  const warn = threshold !== null && turnover >= threshold;
  const label =
    threshold === null
      ? "Turnover for the year is " +
        formatMoney(turnover) +
        leavingOut(leftOut) +
        "; no VAT registration threshold is available for this year."
      : "Turnover for the year is " +
        formatMoney(turnover) +
        leavingOut(leftOut) +
        ", against a " +
        formatMoney(threshold) +
        " VAT registration threshold.";
  return {
    id: "book-vat-threshold",
    tier: "warning",
    label: label,
    result: warn ? "warn" : "pass",
    actual: turnover,
    consequence: warn
      ? "Once a business's turnover passes the VAT registration threshold, it must register for VAT with HMRC within 30 days." +
        (uncoded === 0
          ? ""
          : " The turnover counts " +
            uncoded +
            (uncoded === 1 ? " property entry that states" : " property entries that state") +
            " no VAT code. Most residential rent is exempt from VAT, and an exempt rent takes the code E.")
      : null,
    offenders: [],
  };
}

function duplicateKey(line) {
  return [line.sourceJournalID, line.postingDate, line.amount, line.detailComment || ""].join("|");
}

// Two lines that share a journal, date, amount and detail are each other's
// own two legs, not a duplicate, when one debits and the other credits a
// different account: a balanced double-entry pair nets to nil, which no
// accidental re-entry of the same one-sided posting ever does. Sales and
// purchases lines carry no debitCreditCode at all, so this never exempts a
// pair of those -- only bank and journal lines can ever match it. The
// opening journal is the one place a pair on the same account is right: a
// fixed asset account carries its cost as a debit and its accumulated
// depreciation as a credit, equal once the asset is written down to nil.
function isBalancedPair(group) {
  if (group.length !== 2) return false;
  const [first, second] = group;
  if (first.accountMainID === second.accountMainID && !(isOpeningJournalLine(first) && isOpeningJournalLine(second))) return false;
  const codes = [first.debitCreditCode, second.debitCreditCode].sort();
  return codes[0] === "C" && codes[1] === "D";
}

function isOpeningJournalLine(line) {
  return line.sourceJournalID === "journal" && String(line.documentReference || "").startsWith("OB-");
}

function duplicateEntriesWarning(ctx) {
  const groups = new Map();
  for (const line of ctx.lines) {
    const key = duplicateKey(line);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(line);
  }
  let offenders = [];
  for (const group of groups.values()) if (group.length > 1 && !isBalancedPair(group)) offenders = offenders.concat(group);
  offenders = offenders.sort(byEntryNumber);
  const warn = offenders.length > 0;
  return {
    id: "book-duplicate-entries",
    tier: "warning",
    label: "No two entries share the same journal, date, amount and detail",
    result: warn ? "warn" : "pass",
    actual: offenders.length,
    consequence: warn ? "A duplicate entry counts the same transaction twice in every total until one copy is removed or corrected." : null,
    offenders: offenders.map(offenderOf),
  };
}

function emptyDetailWarning(ctx) {
  const offenders = ctx.lines
    .filter(function (line) {
      return !line.detailComment || !String(line.detailComment).trim();
    })
    .sort(byEntryNumber);
  const warn = offenders.length > 0;
  return {
    id: "book-empty-detail",
    tier: "warning",
    label: "Every entry names who or what it was with",
    result: warn ? "warn" : "pass",
    actual: offenders.length,
    consequence: warn ? "A blank detail leaves no way to tell what the amount was for when the records are reviewed later." : null,
    offenders: offenders.map(offenderOf),
  };
}

function missingDocumentReferenceWarning(ctx) {
  const offenders = ctx.lines
    .filter(function (line) {
      return line.sourceJournalID === "sales" && (!line.documentReference || !String(line.documentReference).trim());
    })
    .sort(byEntryNumber);
  const warn = offenders.length > 0;
  return {
    id: "book-missing-document-reference",
    tier: "warning",
    label: "Every sale names its invoice or receipt",
    result: warn ? "warn" : "pass",
    actual: offenders.length,
    consequence: warn
      ? "A sale with no invoice or receipt reference cannot be matched to its document when the records are reviewed later."
      : null,
    offenders: offenders.map(offenderOf),
  };
}

// A book on the VAT Flat Rate Scheme pays its flat rate percentage of its
// turnover, so a book that declares the scheme states the percentage. A book
// that gives a percentage says whether the business is on the scheme.
function flatRatePercentWarning(ctx) {
  const scheme = flatRateSchemeOf(ctx.book);
  const isUnsaid = leavesSchemeUnsaid(ctx.book);
  const warn = isUnsaid || (scheme !== null && !scheme.stated);
  return {
    id: "book-vat-flat-rate-percent",
    tier: "warning",
    label: "A book on the VAT Flat Rate Scheme states its flat rate percentage",
    result: warn ? "warn" : "pass",
    actual: scheme ? scheme.percentOn(ctx.book.documentInfo?.periodCoveredEnd) : 0,
    consequence: warn ? (isUnsaid ? SCHEME_UNSAID : PERCENTAGE_UNSTATED) : null,
    offenders: [],
  };
}
const PERCENTAGE_UNSTATED =
  "The book says the business uses the VAT Flat Rate Scheme but gives no flat rate percentage, so no VAT return can be worked out. Enter the percentage HMRC gave the business, such as 12.5.";
const SCHEME_UNSAID =
  "The book gives a flat rate percentage and does not say whether the business uses the VAT Flat Rate Scheme, so no VAT return can be worked out. Say whether it does in Business details.";

// A line marked diya-gl:summary holds a total of many sales or purchases, as
// the VAT quick entry writes them.
function summaryLinesWarning(ctx) {
  const offenders = ctx.lines.filter(function (line) {
    return line["diya-gl:summary"] === true;
  });
  return warningResult(
    "book-summary-lines",
    "Every sale and purchase is its own line",
    offenders,
    "These lines are totals, not single sales and purchases: " +
      offenders
        .slice()
        .sort(byEntryNumber)
        .map(function (line) {
          return line.entryNumber + " (" + (line.detailComment || line.accountMainID) + ")";
        })
        .join(", ") +
      ". HMRC asks for a record of each one. Add the invoices as lines when you can.",
  );
}

function negativeAmountWarning(ctx) {
  const offenders = ctx.lines
    .filter(function (line) {
      return (line.sourceJournalID === "sales" || line.sourceJournalID === "purchases") && line.amount < 0;
    })
    .sort(byEntryNumber);
  const warn = offenders.length > 0;
  return {
    id: "book-negative-amount",
    tier: "warning",
    label: "Every sale and purchase amount is zero or more",
    result: warn ? "warn" : "pass",
    actual: offenders.length,
    consequence: warn ? "A negative amount on a sale or purchase usually belongs as a positive entry on the other journal instead." : null,
    offenders: offenders.map(offenderOf),
  };
}

function emptyMonthWarning(ctx) {
  // A date outside the year is the period check's to name. Counted here, one
  // wrong year would report every month up to it as empty. The months are the
  // trade's: a rent before the trade starts is no gap in it.
  const dated = ctx.lines
    .filter(function (line) {
      return !propertyAccount(line.accountMainID);
    })
    .map(function (line) {
      return line.postingDate;
    })
    .filter(function (date) {
      return date >= ctx.period.start && date <= ctx.period.end;
    });
  if (dated.length === 0) {
    return {
      id: "book-empty-month",
      tier: "warning",
      label: "Every month between the first and last entry has at least one entry",
      result: "pass",
      actual: 0,
      consequence: null,
      offenders: [],
    };
  }
  const sortedDates = dated.slice().sort();
  const firstMonth = monthKeyOf(sortedDates[0]);
  const lastMonth = monthKeyOf(sortedDates[sortedDates.length - 1]);
  const present = new Set(dated.map(monthKeyOf));
  const emptyMonths = [];
  let key = nextMonthKey(firstMonth);
  while (key < lastMonth) {
    if (!present.has(key)) emptyMonths.push(key);
    key = nextMonthKey(key);
  }
  const warn = emptyMonths.length > 0;
  return {
    id: "book-empty-month",
    tier: "warning",
    label: "Every month between the first and last entry has at least one entry",
    result: warn ? "warn" : "pass",
    actual: emptyMonths.length,
    consequence: warn ? "No entries are dated in " + emptyMonths.join(", ") + ", leaving a gap between the months around it." : null,
    offenders: emptyMonths.map(function (month) {
      return { month: month };
    }),
  };
}

const PENNY = 0.005;

function isCompanyBook(ctx) {
  const entity = (ctx.book && ctx.book.entityInformation) || {};
  return entity["diya-gl:product"] === "Company";
}

function journalLinesOf(ctx) {
  return ctx.lines.filter(function (line) {
    return line.sourceJournalID === "journal";
  });
}

function warningResult(id, label, offenders, consequence, actual) {
  const warn = offenders.length > 0;
  return {
    id: id,
    tier: "warning",
    label: label,
    result: warn ? "warn" : "pass",
    actual: actual === undefined ? offenders.length : actual,
    consequence: warn ? consequence : null,
    offenders: offenders.slice().sort(byEntryNumber).map(offenderOf),
  };
}

// A journal entry is the journal lines that share a documentReference; a
// line with no reference falls in the entry whose reference is blank.
function journalBalancesWarning(ctx) {
  const entries = new Map();
  for (const line of journalLinesOf(ctx)) {
    const key = String(line.documentReference || "");
    if (!entries.has(key)) entries.set(key, []);
    entries.get(key).push(line);
  }
  let offenders = [];
  for (const group of entries.values()) {
    let net = 0;
    for (const line of group) net += line.debitCreditCode === "C" ? -line.amount : line.amount;
    if (Math.abs(net) >= PENNY) offenders = offenders.concat(group);
  }
  return warningResult(
    "book-journal-balances",
    "Every journal entry has debits equal to credits",
    offenders,
    "A journal entry whose debits and credits differ is half a double entry, so any ledger built from the journal lines is out by the difference.",
  );
}

function journalHasReasonWarning(ctx) {
  const offenders = journalLinesOf(ctx).filter(function (line) {
    return !String(line.detailComment || "").trim() && !String(line.lineItemComment || "").trim();
  });
  return warningResult(
    "book-journal-has-reason",
    "Every journal line gives a reason",
    offenders,
    "A journal line with no reason leaves a reviewer unable to tell why the records were adjusted, which auditors query on every manual journal.",
  );
}

// An in-year journal line on an account a register gives its figure (the
// asset schedule, the stock count, a bank workbook, the tax computation, the
// share register): its entry is left out of the trial balance. The entry is
// every journal line sharing its document reference, so a line on any other
// account under that reference is left out with it, and is named too.
function journalAccountTakesJournalsWarning(ctx) {
  const offenders = journalLinesOf(ctx).filter(function (line) {
    return journalEntryRegister(line, ctx.lines) !== undefined;
  });
  const registers = Array.from(
    new Set(
      offenders.map(function (line) {
        const owned = journalEntryRegister(line, ctx.lines);
        return "account " + accountNameOf(ctx.book, owned.account) + " (" + owned.register + ")";
      }),
    ),
  ).sort();
  const pulledApart = new Map();
  for (const line of offenders) {
    if (REGISTER_OWNED_ACCOUNTS[String(line.accountMainID)] !== undefined) continue;
    const reference = String(line.documentReference);
    if (!pulledApart.has(reference)) pulledApart.set(reference, []);
    pulledApart.get(reference).push(line.entryNumber);
  }
  const named = Array.from(pulledApart.keys())
    .sort()
    .map(function (reference) {
      const registerLine = offenders.find(function (line) {
        return String(line.documentReference) === reference && REGISTER_OWNED_ACCOUNTS[String(line.accountMainID)] !== undefined;
      });
      return (
        " Under " +
        reference +
        " (" +
        registerLine.entryNumber +
        " on account " +
        accountNameOf(ctx.book, registerLine.accountMainID) +
        "), " +
        (pulledApart.get(reference).length === 1 ? "the line " : "the lines ") +
        pulledApart.get(reference).sort().join(", ") +
        (pulledApart.get(reference).length === 1 ? " is" : " are") +
        " left out with it."
      );
    })
    .join("");
  return warningResult(
    "book-journal-account-takes-journals",
    "Every in-year journal line posts to an account that takes journals",
    offenders,
    "A register gives " +
      registers.join("; ") +
      " its figure for the year, so a journal there would be counted twice; the whole journal entry, every journal line sharing its reference, is left out of the accounts." +
      named,
  );
}

// The journal entries (the journal lines sharing a document reference) that
// carry diya-gl:reverseOn, whose lines name different dates, or a date that
// is not after the entry's own posting date.
function journalReverseDateWarning(ctx) {
  const entries = new Map();
  for (const line of journalLinesOf(ctx)) {
    // A reversal shares its entry's reference and is not itself marked.
    if (line["diya-gl:reversesEntry"] !== undefined) continue;
    const key = String(line.documentReference || "");
    if (!entries.has(key)) entries.set(key, []);
    entries.get(key).push(line);
  }
  let offenders = [];
  for (const group of entries.values()) {
    const dates = new Set(
      group.map(function (line) {
        return line[REVERSE_ON_FIELD] === undefined ? "" : isoDate(line[REVERSE_ON_FIELD]);
      }),
    );
    if (dates.size === 1 && dates.has("")) continue;
    const notAfter = group.some(function (line) {
      return line[REVERSE_ON_FIELD] !== undefined && isoDate(line[REVERSE_ON_FIELD]) <= isoDate(line.postingDate);
    });
    if (dates.size > 1 || notAfter) offenders = offenders.concat(group);
  }
  return warningResult(
    "book-journal-reverse-date",
    "Every journal entry marked to reverse names one reversal date, after its own date",
    offenders,
    "A journal entry whose lines name different reversal dates, or a reversal date on or before the entry's own date, cannot be reversed as one entry on one day.",
  );
}

// Each in-year journal line marked to reverse on a day inside the book's
// period that no line of the book reverses: the reversal is written with the
// entry, so a missing one means the entry was entered without it.
function journalReversalWrittenWarning(ctx) {
  const periodEnd = isoDate(ctx.book && ctx.book.documentInfo && ctx.book.documentInfo.periodCoveredEnd);
  const reversed = new Set(
    ctx.lines.map(function (line) {
      return line["diya-gl:reversesEntry"];
    }),
  );
  const offenders = journalLinesOf(ctx).filter(function (line) {
    const reverseOn = isoDate(line[REVERSE_ON_FIELD]);
    return isInYearJournalLine(line) && reverseOn !== "" && reverseOn <= periodEnd && !reversed.has(line.entryNumber);
  });
  return warningResult(
    "book-journal-reversal-written",
    "Every journal entry marked to reverse inside the year has its reversal",
    offenders,
    "These journal lines are marked to reverse on a day inside the book's period and no line reverses them, so the accrual or prepayment is counted in the months after the day it should have reversed.",
  );
}

function postingStatusCountedWarning(ctx) {
  const offenders = ctx.lines.filter(function (line) {
    return !isPosted(line);
  });
  return warningResult(
    "book-posting-status-counted",
    "Every entry is posted",
    offenders,
    "These entries are proposed or cancelled, so every total leaves them out until they are posted.",
  );
}

function currencyNotGbpWarning(ctx) {
  const offenders = ctx.lines.filter(function (line) {
    const currency = line.amountCurrency;
    return currency !== undefined && currency !== null && currency !== "" && String(currency).toUpperCase() !== "GBP";
  });
  return warningResult(
    "book-currency-not-gbp",
    "Every entry is in pounds sterling",
    offenders,
    "An amount in another currency is added into the totals as pounds, so each such entry is wrong by the exchange rate.",
  );
}

// A line in another currency: its amount in pounds is the original amount
// times the rate, rounded to the penny.
function originalAmountTranslatesWarning(ctx) {
  const offenders = ctx.lines.filter(function (line) {
    if (typeof line.amountOriginalAmount !== "number" || typeof line.amountOriginalExchangeRate !== "number") return false;
    const translated = Math.round(line.amountOriginalAmount * line.amountOriginalExchangeRate * 100);
    return translated !== Math.round(line.amount * 100);
  });
  return warningResult(
    "book-original-amount-translates",
    "Every amount in another currency translates to its amount in pounds at its rate",
    offenders,
    "The amount in pounds is not the original amount times the exchange rate, to the penny, so the rate or one of the amounts is wrong.",
  );
}

function exchangeRateHasSourceWarning(ctx) {
  const offenders = ctx.lines.filter(function (line) {
    return line.amountOriginalExchangeRate !== undefined && !String(line.amountOriginalExchangeRateSource ?? "").trim();
  });
  return warningResult(
    "book-exchange-rate-has-source",
    "Every exchange rate names its source",
    offenders,
    "An exchange rate with no source cannot be checked against the rate it was taken from.",
  );
}

// Each tax month whose PAYE the payments coded to HMRC PAYE do not cover by
// its due day, or overpay.
function payePaidAsDueWarning(ctx) {
  const offenders = payeByTaxMonth(ctx.book, ctx.lines)
    .months.filter(function (month) {
      return month.judged && Math.abs(month.differenceAtDueDay) >= 0.005;
    })
    .map(function (month) {
      return {
        taxMonth: month.taxMonth,
        dueDay: month.dueDay,
        due: month.due,
        paidByDueDay: month.paidByDueDay,
        difference: month.differenceAtDueDay,
      };
    });
  const warn = offenders.length > 0;
  return {
    id: "book-paye-paid-as-due",
    tier: "warning",
    label: "Each tax month's PAYE is paid to HMRC by its due day",
    result: warn ? "warn" : "pass",
    actual: offenders.length,
    consequence: warn
      ? offenders
          .map(function (o) {
            return (
              "Tax month " +
              o.taxMonth +
              " owed " +
              o.due.toFixed(2) +
              " by " +
              o.dueDay +
              " and " +
              o.paidByDueDay.toFixed(2) +
              " was paid by then."
            );
          })
          .join(" ") + " HMRC can charge interest and penalties on PAYE paid late."
      : null,
    offenders: offenders,
  };
}

// Each accounts filing open for revision: correcting journal lines name it in
// diya-gl:revisesFiling and no revised accounts are recorded against it.
function revisionLeftOpenWarning(ctx) {
  const open = openRevisionsOf(ctx.book, ctx.lines);
  const warn = open.length > 0;
  return {
    id: "book-revision-left-open",
    tier: "warning",
    label: "No filed accounts period is left open for revision",
    result: warn ? "warn" : "pass",
    actual: open.length,
    consequence: warn
      ? open
          .map(function (o) {
            return (
              o.entryNumbers.length +
              " correcting line" +
              (o.entryNumbers.length === 1 ? "" : "s") +
              " revise " +
              describeFiling(o.filing) +
              ", and no revised accounts are recorded."
            );
          })
          .join(" ") +
        " The book's figures for the period no longer match what was filed until the revised accounts are filed and recorded."
      : null,
    offenders: open.map(function (o) {
      return { filing: describeFiling(o.filing), entryNumbers: o.entryNumbers };
    }),
  };
}

// The history counts its events 1, 2, 3 with no gap, in the order they were
// made: a gap, a repeat or a time earlier than the event before means an
// event was taken out, added out of turn or edited by hand.
// An event's time as milliseconds: book.toml quotes it, but a hand-written
// TOML datetime without quotes reads back as a Date.
function eventTime(at) {
  return at instanceof Date ? at.getTime() : Date.parse(String(at));
}
function madeBefore(at, previousAt) {
  const time = eventTime(at);
  const previousTime = eventTime(previousAt);
  if (Number.isNaN(time) || Number.isNaN(previousTime)) return String(at) < String(previousAt);
  return time < previousTime;
}

function historySequenceCheck(ctx) {
  const events = (ctx.book && ctx.book["diya-gl:history"]) || [];
  const offenders = [];
  events.forEach(function (event, index) {
    const expected = index + 1;
    const previous = events[index - 1];
    if (event.seq !== expected) {
      offenders.push({ seq: event.seq, at: event.at, op: event.op, problem: "seq " + event.seq + " where " + expected + " is next" });
    } else if (previous && madeBefore(event.at, previous.at)) {
      offenders.push({
        seq: event.seq,
        at: event.at,
        op: event.op,
        problem: "made at " + event.at + ", before event " + previous.seq + " at " + previous.at,
      });
    }
  });
  const fail = offenders.length > 0;
  return {
    id: "book-history-sequence",
    tier: "check",
    label: "The book's history counts its events in order, each made no earlier than the one before",
    result: fail ? "fail" : "pass",
    actual: offenders.length,
    consequence: fail
      ? offenders
          .map(function (o) {
            return "Event " + o.seq + " (" + o.op + "): " + o.problem + ".";
          })
          .join(" ") +
        " An event was taken out, added out of turn or changed by hand, so the history no longer shows every change in the order it was made."
      : null,
    offenders: offenders,
  };
}

// ============================== a landlord's property accounts ==============================
// Run only for a book that holds property accounts, so a trader's results
// name nothing about property.

function taggedAccounts(book) {
  const accounts = (book && book.accounts) || {};
  return ["sales", "purchases"].flatMap(function (table) {
    return Object.entries(accounts[table] || {}).filter(function ([, account]) {
      return account[UK_PROPERTY_ACCOUNT_FIELD] !== undefined || account[FOREIGN_PROPERTY_ACCOUNT_FIELD] !== undefined;
    });
  });
}

function propertyTagOnTradeCodeCheck(tagged) {
  const offenders = tagged
    .filter(function ([code]) {
      return !propertyAccount(code);
    })
    .map(function ([code, account]) {
      return { entryNumber: "", postingDate: "", accountMainID: code, detail: account.accountMainDescription, amount: 0 };
    });
  const fail = offenders.length > 0;
  return {
    id: "book-property-tag-on-trade-code",
    tier: "check",
    label: "Every account that feeds a property return is a property account",
    result: fail ? "fail" : "pass",
    actual: offenders.length,
    consequence: fail
      ? "A trade account that names a property field puts the same lines in the trade's profit and in the property return. " +
        "Post the rents and the property costs to the property accounts."
      : null,
    offenders: offenders,
  };
}

function propertyRefMissingCheck(ctx) {
  const offenders = ctx.lines
    .filter(function (line) {
      if (line.sourceJournalID !== "sales" && line.sourceJournalID !== "purchases") return false;
      const account = propertyAccount(line.accountMainID);
      return account !== undefined && account.location === "foreign" && !line[PROPERTY_REF_FIELD];
    })
    .sort(byEntryNumber);
  const fail = offenders.length > 0;
  return {
    id: "book-property-ref-missing",
    tier: "check",
    label: "Every foreign property entry names its property",
    result: fail ? "fail" : "pass",
    actual: offenders.length,
    consequence: fail
      ? "HMRC takes foreign property by country or by property, so an entry that names no property reaches no part of the return. " +
        "Name one of the properties the book lists (" +
        PROPERTIES_FIELD +
        ")."
      : null,
    offenders: offenders.map(offenderOf),
  };
}

function propertyLines(ctx) {
  return ctx.lines.filter(function (line) {
    return (line.sourceJournalID === "sales" || line.sourceJournalID === "purchases") && propertyAccount(line.accountMainID) !== undefined;
  });
}

// A line on an account outside the chart is the accounts-in-chart check's.
function propertyFieldMissingCheck(ctx) {
  const offenders = propertyLines(ctx)
    .filter(function (line) {
      const table = ((ctx.book.accounts || {})[propertyAccount(line.accountMainID).table] || {})[line.accountMainID];
      return table !== undefined && namesNoField(ctx.book, line.accountMainID);
    })
    .sort(byEntryNumber);
  const total = offenders.reduce(function (sum, line) {
    return sum + signedAmount(line);
  }, 0);
  const accounts = [
    ...new Set(
      offenders.map(function (line) {
        return String(line.accountMainID);
      }),
    ),
  ].sort(accountOrderOf(ctx.book));
  const fail = offenders.length > 0;
  return {
    id: "book-property-field-missing",
    tier: "check",
    label: "Every property entry is on an account that names its HMRC field",
    result: fail ? "fail" : "pass",
    actual: offenders.length,
    consequence: fail
      ? formatMoney(round2(total)) +
        " on account " +
        accounts
          .map(function (account) {
            return accountNameOf(ctx.book, account);
          })
          .join("; ") +
        " reaches no property return, because the account names no HMRC field. " +
        "Give the account its field (" +
        UK_PROPERTY_ACCOUNT_FIELD +
        " for UK property, " +
        FOREIGN_PROPERTY_ACCOUNT_FIELD +
        " for property abroad)."
      : null,
    offenders: offenders.map(offenderOf),
  };
}

function propertyOnOtherSideCheck(ctx) {
  const offenders = propertyLines(ctx)
    .filter(function (line) {
      return propertyOnOtherSide(ctx.book, line) !== undefined;
    })
    .sort(byEntryNumber);
  const fail = offenders.length > 0;
  return {
    id: "book-property-on-other-side",
    tier: "check",
    label: "Every property entry names a property where its account is: in the UK, or abroad",
    result: fail ? "fail" : "pass",
    actual: offenders.length,
    consequence: fail
      ? "HMRC takes UK property and foreign property in two returns, and no return is worked out while an entry names a property of the other one. " +
        "Post the entry to the accounts of its property, or name the property it belongs to."
      : null,
    offenders: offenders.map(offenderOf),
  };
}

function propertyChecks(ctx) {
  const tagged = taggedAccounts(ctx.book);
  if (tagged.length === 0 && propertyLines(ctx).length === 0) return [];
  return [propertyTagOnTradeCodeCheck(tagged), propertyRefMissingCheck(ctx), propertyFieldMissingCheck(ctx), propertyOnOtherSideCheck(ctx)];
}

// ============================== one total of expenses ==============================
// HMRC takes a trade's expenses as one total only from a business whose
// turnover for the year is under the VAT registration threshold. Rent is not
// the trade's turnover. Run only for a book that asks for the one total.

function oneTotalOfExpensesChecks(ctx, taxData) {
  const selfEmployment = (ctx.book && ctx.book.tax && ctx.book.tax.selfEmployment) || {};
  if (selfEmployment.consolidatedExpenses !== true) return [];
  const vat = (taxData && taxData.vat) || {};
  const threshold = typeof vat.registration_threshold === "number" ? vat.registration_threshold : null;
  const tradeLines = ctx.lines.filter(function (line) {
    return !propertyAccount(line.accountMainID);
  });
  const rate = isVatRegistered(ctx.book) && typeof vat.standard_rate === "number" ? vat.standard_rate : 0;
  const turnover = round2(salesTotal(tradeLines) / (1 + rate));
  const fail = threshold !== null && turnover >= threshold;
  return [
    {
      id: "book-one-total-of-expenses",
      tier: "check",
      label:
        threshold === null
          ? "The book sends its expenses to HMRC as one total; no turnover limit is available for this year."
          : "The book sends its expenses to HMRC as one total, which needs a turnover under " + formatMoney(threshold) + ".",
      result: fail ? "fail" : "pass",
      actual: turnover,
      consequence: fail
        ? "Turnover for the year is " +
          formatMoney(turnover) +
          ". HMRC takes one total of expenses only under " +
          formatMoney(threshold) +
          ", so send each kind of expense on its own."
        : null,
      offenders: [],
    },
  ];
}

// With an approval threshold set, each journal entry whose debits reach it
// and each bank payment that reaches it carries an approval mark. The opening
// journal (an OB- reference) is the roll forward's, not an entry anyone made.
function largeUnapprovedWarning(ctx) {
  const controls = (ctx.book && ctx.book["diya-gl:controls"]) || {};
  const threshold = controls.approvalThreshold;
  if (typeof threshold !== "number") return warningResult("book-large-unapproved", LARGE_UNAPPROVED_LABEL, [], null);
  const thresholdPence = Math.round(threshold * 100);
  const unapproved = function (line) {
    return line["diya-gl:approvedBy"] === undefined;
  };
  const posted = ctx.lines.filter(isPosted);
  const entries = new Map();
  for (const line of posted) {
    if (line.sourceJournalID !== "journal") continue;
    const key = String(line.documentReference || "");
    if (key.startsWith("OB-")) continue;
    if (!entries.has(key)) entries.set(key, []);
    entries.get(key).push(line);
  }
  let offenders = [];
  for (const entry of entries.values()) {
    const debits = entry.reduce(function (sum, line) {
      return line.debitCreditCode === "D" ? sum + Math.round(Number(line.amount) * 100) : sum;
    }, 0);
    if (debits >= thresholdPence && entry.some(unapproved)) offenders = offenders.concat(entry);
  }
  for (const line of posted) {
    if (
      line.sourceJournalID === "bank" &&
      line.debitCreditCode === "C" &&
      Math.round(Number(line.amount) * 100) >= thresholdPence &&
      unapproved(line)
    ) {
      offenders.push(line);
    }
  }
  return warningResult(
    "book-large-unapproved",
    LARGE_UNAPPROVED_LABEL,
    offenders,
    offenders.length +
      (offenders.length === 1 ? " line of a journal entry or payment" : " lines of journal entries or payments") +
      " at or above the approval threshold of " +
      threshold.toFixed(2) +
      " carry no approval. Approve each with approveEntry once someone other than its author has checked it.",
  );
}
const LARGE_UNAPPROVED_LABEL = "Every journal entry and payment at or above the approval threshold is approved";

// What a Full Payment Submission reports of each employee's identity, by the
// employees register field that holds it.
const RTI_IDENTITY_FIELDS = [
  ["National Insurance number", "nationalInsuranceNumber"],
  ["date of birth", "dateOfBirth"],
  ["address", "address"],
  ["gender", "gender"],
];

// An employee paid through RTI is one a posted payroll line names (by
// employeeID, or by name) that carries the tax month or tax week a Full
// Payment Submission reports the payment in. A payslip kept without its tax
// period is a record of pay, not a payment reported in real time, so the
// check leaves it alone. A Company and a Self Employed book are read alike.
function isReportedThroughRti(line) {
  return line["diya-gl:taxMonth"] !== undefined || line["diya-gl:taxWeek"] !== undefined;
}

function employeeIdentityForRtiWarning(ctx) {
  const employees = (ctx.book && ctx.book.employees) || [];
  const paid = new Map();
  for (const line of ctx.lines) {
    if (line.sourceJournalID !== "payroll" || !isPosted(line) || !isReportedThroughRti(line)) continue;
    const employee =
      employees.find(function (entry) {
        return entry.employeeID !== undefined && entry.employeeID === line["diya-gl:employeeID"];
      }) ||
      employees.find(function (entry) {
        return entry.name === line.detailComment;
      });
    if (!employee) continue;
    const first = paid.get(employee);
    if (!first || byEntryNumber(line, first) < 0) paid.set(employee, line);
  }
  const offenders = [];
  for (const [employee, firstLine] of paid) {
    const missing = RTI_IDENTITY_FIELDS.filter(function ([, field]) {
      return employee[field] === undefined;
    }).map(function ([label]) {
      return label;
    });
    if (missing.length > 0) {
      offenders.push({ employeeID: employee.employeeID, name: employee.name, entryNumber: firstLine.entryNumber, missing: missing });
    }
  }
  offenders.sort(function (a, b) {
    return a.employeeID < b.employeeID ? -1 : a.employeeID > b.employeeID ? 1 : 0;
  });
  const warn = offenders.length > 0;
  return {
    id: "book-employee-identity-for-rti",
    tier: "warning",
    label: "Every employee paid through RTI has the identity a Full Payment Submission reports",
    result: warn ? "warn" : "pass",
    actual: offenders.length,
    consequence: warn
      ? offenders
          .map(function (o) {
            return o.name + " has no " + o.missing.join(", ") + ".";
          })
          .join(" ") +
        " HMRC's Full Payment Submission reports each employee's National Insurance number, date of birth, address and gender."
      : null,
    offenders: offenders,
  };
}

// A closing stock selling price tests the closing stock as counted; a book
// that states the price and no closing count or value has nothing for it to
// test, and the stock stands at whatever the sheet works out.
function stockSellingPriceWithoutCountWarning(ctx) {
  const stock = (ctx.book && ctx.book.stock) || {};
  const warn = stock.closingSellingPrice !== undefined && stock.closingCount === undefined && stock.closingValue === undefined;
  return {
    id: "book-stock-selling-price-without-count",
    tier: "warning",
    label: "A closing stock selling price has a closing count to test",
    result: warn ? "warn" : "pass",
    actual: warn ? stock.closingSellingPrice : 0,
    consequence: warn
      ? "The book states a closing stock selling price of " +
        stock.closingSellingPrice.toFixed(2) +
        " and no closing count or value, so the lower of cost and selling price has no cost to compare."
      : null,
    offenders: [],
  };
}

function runWarnings(ctx, taxData, results) {
  const shared = [
    vatWarning(ctx, taxData),
    duplicateEntriesWarning(ctx),
    emptyDetailWarning(ctx),
    missingDocumentReferenceWarning(ctx),
    summaryLinesWarning(ctx),
    flatRatePercentWarning(ctx),
    negativeAmountWarning(ctx),
    emptyMonthWarning(ctx),
    postingStatusCountedWarning(ctx),
    originalAmountTranslatesWarning(ctx),
    exchangeRateHasSourceWarning(ctx),
    payePaidAsDueWarning(ctx),
    revisionLeftOpenWarning(ctx),
    largeUnapprovedWarning(ctx),
    employeeIdentityForRtiWarning(ctx),
    ...payrollWarnings(ctx),
    currencyNotGbpWarning(ctx),
    stockSellingPriceWithoutCountWarning(ctx),
  ]
    .concat(
      isCompanyBook(ctx)
        ? [
            journalBalancesWarning(ctx),
            journalHasReasonWarning(ctx),
            journalAccountTakesJournalsWarning(ctx),
            journalReverseDateWarning(ctx),
            journalReversalWrittenWarning(ctx),
          ]
        : [],
    )
    .filter(function (warning) {
      // A product whose sales carry no document leaves that shared warning out.
      return !(ctx.productRules.omittedSharedWarnings || []).includes(warning.id);
    })
    .map(function (warning) {
      // A product whose sheets measure a shared warning differently replaces
      // the whole result, keeping its id; every other product keeps this one.
      const readDifferently = (ctx.productRules.sharedWarnings || {})[warning.id];
      return readDifferently ? readDifferently(ctx, taxData, warning) : warning;
    });
  return shared.concat(
    ctx.productRules.warnings.map(function (warning) {
      return warning(ctx, taxData, results);
    }),
  );
}

// ============================== public API ==============================

/**
 * Every book check and warning, run over one book. Deterministic: the same
 * (book, lines, taxData) always produces the same results in the same
 * order, whatever order the lines array carries its entries in.
 * @param {{book: Object, lines: Array, taxData: Object, results: Object}} args - results is the calculated accounts, which a product warning may read
 * @returns {{results: Array, summary: {pass: number, warn: number, fail: number}}}
 */
export function runBookChecks({ book, lines, taxData, results }) {
  const ctx = contextOf(book, lines);
  const checkResults = runChecks(ctx).concat(
    [historySequenceCheck(ctx)],
    propertyChecks(ctx),
    oneTotalOfExpensesChecks(ctx, taxData),
    runWarnings(ctx, taxData, results),
  );
  markAnswers(book, lines, checkResults);
  const summary = { pass: 0, warn: 0, fail: 0 };
  for (const result of checkResults) summary[result.result]++;
  return { results: checkResults, summary: summary };
}

/**
 * Store the owner's answer to a check that does not pass: "I have checked
 * this", with the day and an optional note. The answer holds until the lines
 * behind the check change.
 * @param {{book: Object, lines: Array, taxData?: Object, results?: Object}} args - as runBookChecks takes them
 * @param {string} checkId - the id of a check the book runs
 * @param {{answeredOn: string, note?: string}} answer
 * @returns {Object} a new book with the answer stored; the input book is unchanged
 */
export function answerCheck(args, checkId, answer) {
  const result = runBookChecks(args).results.find(function (entry) {
    return entry.id === checkId;
  });
  if (!result) throw new Error('This book runs no check called "' + checkId + '"');
  if (result.result === "pass") throw new Error('The check "' + checkId + '" passes, so it has nothing to answer');
  return withCheckAnswer(args.book, args.lines, result, answer);
}

/**
 * The canonical bytes of bookchecks.json: results sorted by id, 2-space
 * indent, newline-terminated, stable across runs and across whatever order
 * the offenders behind them arrived in.
 * @param {Array} results - the `results` array runBookChecks returns
 * @returns {string}
 */
export function bookChecksJson(results) {
  const sorted = results.slice().sort(function (a, b) {
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
  return JSON.stringify(sorted, null, 2) + "\n";
}

// A check with one helper names it by its own id. One with a choice of helpers
// names each as "<check id>/<helper>", and takes the entries it is for.
function helperOf(ctx, helperId) {
  const [checkId, name] = helperId.split("/");
  const spec = checkSpecById(ctx, checkId);
  const helper = spec && (name === undefined ? spec : spec.helpers && spec.helpers[name]);
  return helper && helper.buildHelper ? { spec: spec, helper: helper } : null;
}

function helperOffenders(ctx, spec, entryNumbers) {
  const offenders = offendersFor(spec, ctx);
  if (!entryNumbers) return offenders;
  return offenders.filter(function (line) {
    return entryNumbers.includes(line.entryNumber);
  });
}

/**
 * The preview a helper shows before it is applied: exactly which lines
 * change, and how. Returns null when the check passes or has no fix-it.
 * @param {{book: Object, lines: Array}} args
 * @param {string} checkId - the helper's id in the check's result
 * @returns {?{title: string, summary: string, changes: Array}}
 */
export function previewHelper({ book, lines }, checkId) {
  const ctx = contextOf(book, lines);
  const found = helperOf(ctx, checkId);
  if (!found) return null;
  const offenders = offendersFor(found.spec, ctx);
  if (offenders.length === 0) return null;
  const plan = found.helper.buildHelper(ctx, offenders);
  if (!plan) return null;
  return {
    title: plan.title,
    summary:
      "This will change " + plan.changes.length + (plan.changes.length === 1 ? " line" : " lines") + ". Nothing else in the book moves.",
    changes: plan.changes,
  };
}

/**
 * Apply a helper's whole plan through the named edits in diya-gl-edits.js,
 * as one step.
 * @param {{book: Object, lines: Array}} args
 * @param {string} checkId - the helper's id in the check's result
 * @param {{entryNumbers?: string[]}} [chosen] - the entries to change, for a helper that is right for some of them; every one by default
 * @returns {Array} a new lines array with the plan applied
 */
export function applyHelper({ book, lines }, checkId, { entryNumbers } = {}) {
  const ctx = contextOf(book, lines);
  const found = helperOf(ctx, checkId);
  if (!found || !found.helper.apply) throw new Error('No helper called "' + checkId + '"');
  const offenders = helperOffenders(ctx, found.spec, entryNumbers);
  if (offenders.length === 0) throw new Error("Nothing left for this helper to fix.");
  return found.helper.apply(ctx, offenders);
}

/**
 * The preview for a helper that changes the book rather than the lines --
 * a product's own registry, keyed by check id, of { offenders, buildHelper,
 * apply } specs over the same ctx the checks use. Returns null when the
 * check passes or names no such helper.
 * @param {{book: Object, lines: Array}} args
 * @param {string} checkId - the id of a warning the book runs
 * @returns {?{title: string, summary: string, changes: Array}}
 */
export function previewBookHelper({ book, lines }, checkId) {
  const ctx = contextOf(book, lines);
  const spec = (ctx.productRules.bookHelpers || {})[checkId];
  if (!spec) return null;
  const offenders = spec.offenders(ctx);
  if (offenders.length === 0) return null;
  const plan = spec.buildHelper(ctx, offenders);
  if (!plan) return null;
  return {
    title: plan.title,
    summary:
      plan.summary ||
      "This will add " + plan.changes.length + (plan.changes.length === 1 ? " entry" : " entries") + " to the book. Nothing else moves.",
    changes: plan.changes,
  };
}

/**
 * Apply a book-changing helper's whole plan as one step, the same way
 * applyHelper does for a lines-changing one.
 * @param {{book: Object, lines: Array}} args
 * @param {string} checkId - the id of a warning the book runs
 * @returns {Object} a new book with the plan applied; the input book is unchanged
 */
export function applyBookHelper({ book, lines }, checkId) {
  const ctx = contextOf(book, lines);
  const spec = (ctx.productRules.bookHelpers || {})[checkId];
  if (!spec || !spec.apply) throw new Error('No helper called "' + checkId + '"');
  const offenders = spec.offenders(ctx);
  if (offenders.length === 0) throw new Error("Nothing left for this helper to fix.");
  return spec.apply(ctx, offenders);
}

// ============================== the settlement helpers ==============================
// Money through the bank pays invoices, and the two seldom come one for one:
// a customer pays two invoices together, pays one in parts, or pays what it
// owed before the year began, and a bookkeeper banks a month's receipts as
// one line. These suggestions set the money against what was owed on its
// date, and name what is left over: the part of a receipt no sale accounts
// for becomes a sale, the part of a payment no purchase accounts for becomes
// a purchase, and the part of an invoice still unpaid at the end gets the
// bank entry that pays it. Each is filled through a named edit.
//
// Nothing here reads a product's sheets. DR and CR are the codes every
// package's bank book analyses money in from a debtor and money out to a
// creditor under, and every account comes from the book's own chart, so the
// same suggestions run over a sole trader's book and a company's.

const RECEIPT_BANK_CODE = "DR";
const PAYMENT_BANK_CODE = "CR";
// The Company and Self Employed charts give the current account the same number.
const CURRENT_ACCOUNT = accountOfLongCode("ltd", "current-account");
const SETTLEMENT_ENTRY_PREFIX = "SET-";

const toPence = (amount) => Math.round((Number(amount) || 0) * 100);

function nameKeyOf(name) {
  return String(name || "")
    .trim()
    .toLowerCase();
}

function counterpartyOf(line) {
  return nameKeyOf(line.detailComment);
}

// An invoice and a bank line pair off when they name the same counterparty
// and come to the same amount to the penny.
function settlementKey(line) {
  return counterpartyOf(line) + "|" + round2(line.amount).toFixed(2);
}

function byPostingDate(a, b) {
  const dateA = isoDate(a.postingDate);
  const dateB = isoDate(b.postingDate);
  return dateA < dateB ? -1 : dateA > dateB ? 1 : byEntryNumber(a, b);
}

// Pair bank lines with invoices, one to one, and return what is left of
// each. Two receipts of the same amount from one customer need two sales.
// Of several equal invoices a payment takes the latest dated on or before
// it, so the money for March's bill pays March's, and failing that the first
// one after it.
function pairOff(payments, invoices) {
  const open = new Map();
  for (const invoice of invoices.slice().sort(byPostingDate)) {
    const key = settlementKey(invoice);
    if (!open.has(key)) open.set(key, []);
    open.get(key).push(invoice);
  }
  const loosePayments = new Set(payments);
  const looseInvoices = new Set(invoices);
  for (const payment of payments.slice().sort(byPostingDate)) {
    const equal = open.get(settlementKey(payment)) || [];
    if (equal.length === 0) continue;
    const before = equal.filter((invoice) => isoDate(invoice.postingDate) <= isoDate(payment.postingDate)).length;
    const [invoice] = equal.splice(Math.max(0, before - 1), 1);
    loosePayments.delete(payment);
    looseInvoices.delete(invoice);
  }
  return { loosePayments: loosePayments, looseInvoices: looseInvoices };
}

// The two sides money settles: what customers owe the business, and what the
// business owes its suppliers. moneySide is the bank side that pays an
// invoice; the other side is a refund.
const CUSTOMERS = {
  journal: "sales",
  bankCode: RECEIPT_BANK_CODE,
  moneySide: "D",
  register: "debtors",
  openingAccount: accountOfLongCode("ltd", "trade-debtors"),
  openingKey: "tradeDebtors",
  openingSide: "D",
};
const SUPPLIERS = {
  journal: "purchases",
  bankCode: PAYMENT_BANK_CODE,
  moneySide: "C",
  register: "creditors",
  openingAccount: accountOfLongCode("ltd", "trade-creditors"),
  openingKey: "tradeCreditors",
  openingSide: "C",
};

function bankEntries(lines, side) {
  return lines.filter(function (line) {
    return line.sourceJournalID === "bank" && line["diya-gl:bankCode"] === side.bankCode && isPosted(line);
  });
}

// The invoices and credit notes a journal holds for the year the bank
// journal covers. A straddling invoice is returned on a VAT period outside
// that year and is banked in a book this one does not hold, so it neither
// needs a settlement of its own nor takes up a bank line another invoice is
// waiting for.
function tradeEntries(lines, side) {
  return lines.filter(function (line) {
    return line.sourceJournalID === side.journal && isPosted(line) && !isStraddlingLine(line);
  });
}

// What was owed when the year began, in pence: by name where the book's
// debtors or creditors list it, and the rest of the opening balance sheet's
// figure as "unlisted", owed by nobody the book names.
function openingOwed(ctx, side) {
  const byName = new Map();
  let listed = 0;
  for (const entry of (ctx.book && ctx.book[side.register]) || []) {
    if (entry.timing !== "opening") continue;
    const key = nameKeyOf(entry.counterparty);
    byName.set(key, (byName.get(key) || 0) + toPence(entry.amount));
    listed += toPence(entry.amount);
  }
  const journal = ctx.lines.filter(function (line) {
    return isOpeningBalanceLine(line) && isPosted(line) && String(line.accountMainID) === side.openingAccount;
  });
  const balances = (ctx.book && ctx.book.openingBalances) || {};
  const onBalanceSheet = journal.length
    ? journal.reduce(function (total, line) {
        return total + (line.debitCreditCode === side.openingSide ? 1 : -1) * toPence(line.amount);
      }, 0)
    : toPence(balances[side.openingKey]);
  return { byName: byName, unlisted: Math.max(0, onBalanceSheet - listed) };
}

// The invoices left unpaid at the end, newest first: money settles the
// oldest invoice first, so what is still owed is made up from the newest
// back, the oldest of them in part. No customer is left owing more than its
// own payments leave.
function unpaidInvoices(invoices, owedByName, owedInAll) {
  const left = new Map(owedByName);
  const unpaid = new Map();
  let leftInAll = owedInAll;
  for (const line of invoices.slice().reverse()) {
    const key = counterpartyOf(line);
    const amount = Math.min(owedOn(line), left.get(key) || 0, leftInAll);
    if (amount <= 0) continue;
    unpaid.set(line, amount);
    left.set(key, left.get(key) - amount);
    leftInAll -= amount;
  }
  return unpaid;
}

// What an invoice asks the bank for, in pence: its amount less the tax a
// contractor deducts from it before paying.
function owedOn(line) {
  return toPence(line.amount) - toPence(line["diya-gl:cisDeduction"]);
}

// Set one side's money against what it was owed, in date order.
//
// Bank lines and invoices that name the same counterparty and amount pair
// off first, whatever their dates, so a deposit banked before its invoice
// finds it. Each bank line left is then measured against what was owed on
// its date: by that counterparty when the book's invoices or opening list
// name it, and by everybody when they do not, because a line such as
// "Various customers" pays invoices it does not name. A sale this helper
// made copies its name from the bank line, so it is no evidence that the
// name is a customer's.
//
// Money over on its date can be paid ahead of the invoice. A customer's own
// later invoices take up its deposit. A name that banks line after line and
// is on no invoice is a batch of customers, and a month's batch banked on the
// 28th holds the sales of the 29th, so whatever is still owed at the end
// takes that up. A single line from a name the book does not know gets no
// such allowance: other customers' later invoices do not explain it.
//
// Returns two maps in pence: the bank lines carrying more than was owed,
// with the part that is over, and the invoices still unpaid, with the part
// that is unpaid.
function settleSide(ctx, side) {
  const trades = tradeEntries(ctx.lines, side);
  const isInvoice = (line) => !takesOff(line) && toPence(line.amount) > 0;
  const bank = bankEntries(ctx.lines, side);
  const isPayment = (line) => line.debitCreditCode === side.moneySide;

  const { loosePayments, looseInvoices } = pairOff(bank.filter(isPayment), trades.filter(isInvoice));

  const opening = openingOwed(ctx, side);
  const owedByName = new Map(opening.byName);
  let unlisted = opening.unlisted;
  let owedInAll = unlisted;
  for (const amount of opening.byName.values()) owedInAll += amount;

  const named = new Set(opening.byName.keys());
  for (const line of trades) {
    if (!String(line.entryNumber || "").startsWith(SETTLEMENT_ENTRY_PREFIX)) named.add(counterpartyOf(line));
  }

  const linesByPayer = new Map();
  for (const line of bank.filter(isPayment)) linesByPayer.set(counterpartyOf(line), (linesByPayer.get(counterpartyOf(line)) || 0) + 1);

  const events = trades
    .filter((line) => !isInvoice(line) || looseInvoices.has(line))
    .map((line) => ({ line: line, rank: 0 }))
    .concat(bank.filter((line) => !isPayment(line) || loosePayments.has(line)).map((line) => ({ line: line, rank: 1 })))
    .sort(function (a, b) {
      const dateA = isoDate(a.line.postingDate);
      const dateB = isoDate(b.line.postingDate);
      return dateA < dateB ? -1 : dateA > dateB ? 1 : a.rank - b.rank;
    });

  const over = new Map();
  const invoices = [];
  for (const { line, rank } of events) {
    const key = counterpartyOf(line);
    if (rank === 0 || !isPayment(line)) {
      // An invoice or a refund raises what is owed, a credit note lowers it.
      const change = rank === 1 ? toPence(line.amount) : isInvoice(line) ? owedOn(line) : toPence(signedAmount(line));
      owedByName.set(key, (owedByName.get(key) || 0) + change);
      owedInAll += change;
      if (rank === 0 && isInvoice(line)) invoices.push(line);
      continue;
    }
    const amount = toPence(line.amount);
    if (!named.has(key)) {
      const paid = Math.min(amount, Math.max(0, owedInAll));
      owedInAll -= paid;
      if (amount > paid) over.set(line, amount - paid);
      continue;
    }
    const own = Math.max(0, owedByName.get(key) || 0);
    const paid = Math.min(amount, own + unlisted, Math.max(0, owedInAll));
    const fromOwn = Math.min(paid, own);
    owedByName.set(key, (owedByName.get(key) || 0) - fromOwn);
    unlisted -= paid - fromOwn;
    owedInAll -= paid;
    if (amount > paid) over.set(line, amount - paid);
  }

  const paidAhead = Array.from(over.keys());
  for (const line of paidAhead.filter((line) => named.has(counterpartyOf(line)))) {
    const key = counterpartyOf(line);
    const own = Math.max(0, owedByName.get(key) || 0);
    const taken = Math.min(over.get(line), own, Math.max(0, owedInAll));
    owedByName.set(key, (owedByName.get(key) || 0) - taken);
    owedInAll -= taken;
    over.set(line, over.get(line) - taken);
  }
  for (const line of paidAhead.filter((line) => !named.has(counterpartyOf(line)) && linesByPayer.get(counterpartyOf(line)) > 1)) {
    const taken = Math.min(over.get(line), Math.max(0, owedInAll));
    owedInAll -= taken;
    over.set(line, over.get(line) - taken);
  }
  for (const line of paidAhead) if (over.get(line) === 0) over.delete(line);
  return { over: over, unpaid: unpaidInvoices(invoices, owedByName, owedInAll) };
}

// The bank account a settlement's new entry is banked through: the current
// account where the book's chart declares one, otherwise the first bank
// account it does declare. A book that declares none -- a Basic Sole Trader
// book, which keeps no bank journal at all -- has nowhere to bank, so the
// two suggestions that add a bank entry are not offered on it.
function settlementBankAccount(ctx) {
  const declared = (ctx.book && ctx.book.accounts && ctx.book.accounts.bank) || {};
  const codes = Object.keys(declared).sort(accountOrderOf(ctx.book));
  const code = codes.indexOf(CURRENT_ACCOUNT) === -1 ? codes[0] : CURRENT_ACCOUNT;
  if (!code) return null;
  return { code: code, description: declared[code].accountMainDescription || "Account " + code };
}

// A settlement's new sale or purchase is coded the way that journal is
// already coded in this book, so a registered book's new line carries that
// book's VAT rate and an unregistered book's carries none.
function taxTreatmentOf(lines, journal) {
  const existing = lines.find(function (line) {
    return line.sourceJournalID === journal;
  });
  return { taxCode: existing ? existing.taxCode : "OS", taxRate: existing ? existing.taxRate : 0 };
}

// One past the highest settlement number the book already carries, so
// applying two suggestions in a row does not hand out the same number
// twice.
function nextSettlementEntryNumber(lines) {
  let highest = 0;
  for (const line of lines) {
    const numbered = String(line.entryNumber || "").match(/^SET-(\d+)$/);
    if (numbered) highest = Math.max(highest, Number(numbered[1]));
  }
  return SETTLEMENT_ENTRY_PREFIX + String(highest + 1).padStart(4, "0");
}

function tradeLine(ctx, journal, source, amount, account, entryNumber) {
  const treatment = taxTreatmentOf(ctx.lines, journal);
  return {
    entryNumber: entryNumber,
    sourceJournalID: journal,
    postingDate: source.postingDate,
    accountMainID: account.code,
    amount: amount,
    documentType: "invoice",
    documentReference: entryNumber,
    detailComment: source.detailComment || "",
    lineItemComment: journal === "sales" ? "Sale behind the banked receipt" : "Purchase behind the bank payment",
    taxCode: treatment.taxCode,
    taxRate: treatment.taxRate,
  };
}

function bankLineFor(journal, source, amount, account, entryNumber) {
  const receipt = journal === "sales";
  return {
    "entryNumber": entryNumber,
    "sourceJournalID": "bank",
    "postingDate": source.postingDate,
    "accountMainID": account.code,
    "amount": amount,
    "debitCreditCode": receipt ? "D" : "C",
    "documentType": "bank-statement",
    "documentReference": entryNumber,
    "detailComment": source.detailComment || "",
    "lineItemComment": receipt ? "Receipt banking the sale" : "Payment settling the purchase",
    "taxCode": "OS",
    "taxRate": 0,
    "diya-gl:bankCode": receipt ? RECEIPT_BANK_CODE : PAYMENT_BANK_CODE,
    "diya-gl:bankAccountID": account.code,
  };
}

const SETTLEMENT_KINDS = [
  {
    kind: "sale-from-receipt",
    title: "Create a sale",
    actionLabel: "Add the sale",
    what: "sale",
    side: CUSTOMERS,
    amounts: "over",
    account: function (ctx) {
      return ctx.chart.sales[0] || null;
    },
    build: function (ctx, source, amount, account, entryNumber) {
      return tradeLine(ctx, "sales", source, amount, account, entryNumber);
    },
    edit: addSaleLine,
  },
  {
    kind: "purchase-from-payment",
    title: "Create a purchase",
    actionLabel: "Add the purchase",
    what: "purchase",
    side: SUPPLIERS,
    amounts: "over",
    account: function (ctx) {
      return repostAccount(ctx, "purchases");
    },
    build: function (ctx, source, amount, account, entryNumber) {
      return tradeLine(ctx, "purchases", source, amount, account, entryNumber);
    },
    edit: addPurchaseLine,
  },
  {
    kind: "receipt-for-sale",
    title: "Record the receipt for this sale",
    actionLabel: "Add the receipt",
    what: "receipt",
    side: CUSTOMERS,
    amounts: "unpaid",
    account: settlementBankAccount,
    build: function (ctx, source, amount, account, entryNumber) {
      return bankLineFor("sales", source, amount, account, entryNumber);
    },
    edit: addBankLine,
  },
  {
    kind: "payment-for-purchase",
    title: "Record the payment for this purchase",
    actionLabel: "Add the payment",
    what: "payment",
    side: SUPPLIERS,
    amounts: "unpaid",
    account: settlementBankAccount,
    build: function (ctx, source, amount, account, entryNumber) {
      return bankLineFor("purchases", source, amount, account, entryNumber);
    },
    edit: addBankLine,
  },
];

function settlementIdOf(kind, source) {
  return kind + ":" + source.entryNumber;
}

function suggestionOf({ spec, source, amount, account }) {
  return {
    id: settlementIdOf(spec.kind, source),
    kind: spec.kind,
    entryNumber: source.entryNumber,
    title: spec.title,
    actionLabel: spec.actionLabel,
    changes: [
      {
        what: spec.what,
        becomes: account.description,
        amount: amount,
        of: round2(source.amount),
        postingDate: source.postingDate,
        counterparty: source.detailComment || "",
      },
    ],
  };
}

// Every bank line with money over and every invoice with money still owed,
// with the account its new entry would post to. A suggestion names the line
// it is built from, so a line the book left unnumbered is not one this can
// offer: there would be no way to ask for it back by id. A book that keeps
// no bank journal banks nothing, so its invoices are not called unpaid.
function settlementsOf(ctx) {
  const settled = new Map([CUSTOMERS, SUPPLIERS].map((side) => [side, settleSide(ctx, side)]));
  const found = [];
  for (const spec of SETTLEMENT_KINDS) {
    const account = spec.account(ctx);
    if (!account) continue;
    const amounts = settled.get(spec.side)[spec.amounts];
    for (const source of Array.from(amounts.keys()).sort(byPostingDate)) {
      if (!source.entryNumber) continue;
      found.push({ spec: spec, source: source, amount: amounts.get(source) / 100, account: account });
    }
  }
  return found;
}

/**
 * The settlements a book is missing: one suggestion for every bank receipt or
 * payment that carries more than was owed on its date, and one for every
 * invoice still unpaid at the end, each naming what applying it would add. A
 * change's amount is what the new entry carries; its "of" is the whole amount
 * of the bank line or invoice behind it.
 * @param {{book: Object, lines: Array}} args
 * @returns {Array<{id: string, kind: string, entryNumber: string, title: string, actionLabel: string, changes: Array}>}
 */
export function settlementSuggestions({ book, lines }) {
  const ctx = contextOf(book, lines);
  return settlementsOf(ctx).map(function (settlement) {
    return suggestionOf(settlement);
  });
}

/**
 * Apply one settlement suggestion, by the id settlementSuggestions gave it,
 * through the named edit that adds the entry it names.
 * @param {{book: Object, lines: Array}} args
 * @param {string} id - a suggestion's own id, "<kind>:<entryNumber>"
 * @returns {Array} a new lines array with the entry added
 */
export function applySettlement({ book, lines }, id) {
  const ctx = contextOf(book, lines);
  const settlement = settlementsOf(ctx).find(function (candidate) {
    return settlementIdOf(candidate.spec.kind, candidate.source) === id;
  });
  if (!settlement) throw new Error('No settlement called "' + id + '"');
  const entryNumber = nextSettlementEntryNumber(lines);
  const line = settlement.spec.build(ctx, settlement.source, settlement.amount, settlement.account, entryNumber);
  return settlement.spec.edit(book, lines, { line: line });
}
