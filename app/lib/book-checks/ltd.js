// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// book-checks/ltd.js -- the Company book's own checks and warnings, the
// things a customer can get wrong on a thirteen-workbook package that the
// sheet still totals: a bank line the workbook has no analysis column for,
// a transfer with only one leg, a straddling invoice with no VAT period, a
// payslip naming nobody on the payroll, dividends above the profits there
// are to distribute, a CIS deduction off the sub-contractor account, and
// more asset rows than the Fixed Assets Schedule has room for.
//
// Pure functions only, no Node built-ins and no DOM, so the page, the CLI
// and the MCP server run the same rules. book-checks.js picks this module
// up from the book's own entityInformation["diya-gl:product"].

import { accountOfLongCode, accountOrderOf } from "../account-codes.js";
import { accountNameOf } from "./account-names.js";
import { changeLinePostingDate } from "../diya-gl-edits.js";
import {
  LTD_PURCHASE_CODE_MAP,
  LTD_SALES_CODE_MAP,
  isOpeningBalanceLine,
  isStraddlingLine,
  lineVatRate,
  signedAmount,
} from "../scenario-extractor.js";
import { isPosted } from "../posting-status.js";
import { isReadFromWorkbook } from "../year-lines.js";
import { longTermDebtorsClosing } from "../diya-gl-roll-forward.js";
import { BANK_ACCOUNT_FILES, BANK_TRANSFER_CODES, ltdBankPlacement } from "../ltd-layout.js";
import { LTD_FILING_WARNINGS } from "./ltd-filings.js";
import { LTD_DIRECTORS_LOAN_WARNINGS } from "./ltd-directors-loan.js";
import { trialBalance } from "../book-queries.js";
import { isoDay } from "../diya-gl-filings.js";
import { controlAccounts } from "../diya-gl-reconcile.js";
import { isInYearJournalLine, postsAsInYearJournal } from "../journal-accounts.js";
import { leaseOnBalanceSheet, leaseAtCommencement } from "../leases.js";
import {
  SCHEDULE_ASSET_CLASSES,
  SCHEDULE_CAR_EXISTING_ROWS,
  SCHEDULE_NEW_CAR_ROWS,
  SCHEDULE_NEW_ASSET_CLASS,
} from "../../products/ltd/layout.js";
import { isLoanFeeLine, loanYears } from "../loans.js";
import { sheetNetOfVat } from "../product-sheets/vat-rate.js";

// The bank account each transfer letter names: Currentaccount is BB, so a
// BB-coded line on any other workbook is a transfer to or from the current
// account.
const TRANSFER_SIBLING_ACCOUNTS = Object.fromEntries(
  Object.entries(BANK_ACCOUNT_FILES).map(function (entry) {
    return [BANK_TRANSFER_CODES[entry[1]], String(entry[0])];
  }),
);

// The Fixed Assets Schedule's rows, one block per class for assets brought
// forward and one for assets bought in the year (app/products/ltd/layout.js),
// keyed by the class a book declares through the loader's class-to-category
// map. Cars have blocks of their own in both halves.
const SCHEDULE_CATEGORY_OF_CLASS = {
  landBuildings: "land",
  plantMachinery: "plant",
  fixturesFittings: "fixtures",
  computerTechnology: "computer",
  motorVehicles: "motor",
};
const SCHEDULE_CAR_BLOCK = "car";

// HPfinance takes two agreements: row 8, the New block's working master,
// and row 10, the first row the sheet's #REF! repair fixes.
const HP_AGREEMENT_ROWS = [8, 10];

// The sub-contractor account. A CIS deduction belongs to a payment for
// construction work, which the Company chart files here and nowhere else.
const SUBCONTRACTOR_ACCOUNT = accountOfLongCode("ltd", "subcontractors");

const DIRECTORS_LOAN_ACCOUNT = accountOfLongCode("ltd", "directors-loan-account");
const INTEREST_PAYABLE_ACCOUNT = accountOfLongCode("ltd", "interest-payable");

const ASSET_PURCHASE_CODE = "fa";
const ASSET_SALE_CODE = "fs";

function formatMoney(value) {
  return value.toLocaleString("en-GB", { style: "currency", currency: "GBP", signDisplay: "negative" });
}

function byEntryNumber(a, b) {
  const ka = a.entryNumber || "";
  const kb = b.entryNumber || "";
  return ka < kb ? -1 : ka > kb ? 1 : 0;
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

function isBankLine(line) {
  return line.sourceJournalID === "bank";
}

function bankFileOf(line) {
  return BANK_ACCOUNT_FILES[line["diya-gl:bankAccountID"]];
}

// A "BC"-coded bank line dated the first day of the period is the
// account's opening balance, which the workbook takes in A1 rather than as
// a statement line -- the shape extractBankTransactions writes it back in.
// A BC line dated any other day is a real transfer from the cash account.
function isOpeningBankBalance(line, period) {
  return line["diya-gl:bankCode"] === "BC" && line.postingDate === period.start;
}

function clampIntoPeriod(date, period) {
  if (date < period.start) return period.start;
  if (date > period.end) return period.end;
  return date;
}

function purchaseCodeOf(line) {
  return LTD_PURCHASE_CODE_MAP[line.accountMainID];
}

function salesCodeOf(line) {
  return LTD_SALES_CODE_MAP[line.accountMainID];
}

function linesCoded(lines, journal, codeOf, code) {
  return lines.filter(function (line) {
    return line.sourceJournalID === journal && codeOf(line) === code;
  });
}

function employeeIDs(book) {
  return new Set(
    ((book && book.employees) || []).map(function (employee) {
      return employee.employeeID;
    }),
  );
}

function employeeNames(book) {
  return new Set(
    ((book && book.employees) || []).map(function (employee) {
      return String(employee.name || "").trim();
    }),
  );
}

// A row of the Schedule, the HPfinance sheet or a ledger that has no room
// left, in the offender shape runChecks reports lines in.
function scheduleOffender(entryNumber, postingDate, detailComment, amount) {
  return { entryNumber: entryNumber, postingDate: postingDate, accountMainID: "", detailComment: detailComment, amount: amount };
}

// ============================== the checks ==============================
// The CHECK_SPECS shape book-checks.js runs: which lines offend, why it
// matters, and where a mechanical fix exists, how to build and apply it.
// ctx is { book, lines, period, chart }.

export const LTD_CHECK_SPECS = [
  {
    id: "book-ltd-bank-line-has-side",
    label: "Every bank entry is a receipt or a payment",
    offenders: function (ctx) {
      return ctx.lines.filter(function (line) {
        return isBankLine(line) && line.debitCreditCode !== "D" && line.debitCreditCode !== "C";
      });
    },
    consequence: function () {
      return "A bank entry that is neither a receipt nor a payment reaches neither block of its month tab, so its amount leaves the bank workbook and the trial balance altogether.";
    },
    buildHelper: null,
    apply: null,
  },
  {
    id: "book-ltd-bank-code-analysed",
    label: "Every bank entry is coded to a column its workbook analyses",
    offenders: function (ctx) {
      return ctx.lines.filter(function (line) {
        if (!isBankLine(line)) return false;
        if (isOpeningBankBalance(line, ctx.period)) return false;
        const fileName = bankFileOf(line);
        if (!fileName) return true;
        if (line.debitCreditCode !== "D" && line.debitCreditCode !== "C") return false;
        return !ltdBankPlacement(fileName, line.debitCreditCode === "D", line["diya-gl:bankCode"], line.amount).analysed;
      });
    },
    consequence: function () {
      return "Each bank workbook analyses its own list of codes, and the four workbooks do not share one list -- the cash book has no receipt column for RV, RC or X. A refund coded DR on a payment or CR on a receipt lands in the opposite block as a negative entry under its own code. Any other entry coded outside its workbook's list has no column to land in, and the package cannot be written at all.";
    },
    buildHelper: null,
    apply: null,
  },
  {
    id: "book-ltd-straddling-line-has-vat-period",
    label: "Every sale and purchase outside the period names the VAT period it belongs to",
    offenders: function (ctx) {
      return ctx.lines.filter(function (line) {
        if (line.sourceJournalID !== "sales" && line.sourceJournalID !== "purchases") return false;
        if (line.postingDate >= ctx.period.start && line.postingDate <= ctx.period.end) return false;
        return !line["diya-gl:vatPeriodEnd"];
      });
    },
    consequence: function (ctx) {
      return (
        "An entry dated outside " +
        ctx.period.start +
        " to " +
        ctx.period.end +
        " belongs to this book only as part of a VAT quarter that straddles the year end. Without a VAT period end it is not a straddling entry: no month lists it, and " +
        (isReadFromWorkbook(ctx.book) ? "the workbook counts it in the month of its tab." : "the figures of the year leave it out.")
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
    id: "book-ltd-payroll-line-names-employee",
    label: "Every payroll entry names someone on the payroll",
    offenders: function (ctx) {
      const ids = employeeIDs(ctx.book);
      const names = employeeNames(ctx.book);
      return ctx.lines.filter(function (line) {
        if (line.sourceJournalID !== "payroll") return false;
        if (ids.has(line["diya-gl:employeeID"])) return false;
        return !names.has(String(line.detailComment || "").trim());
      });
    },
    consequence: function () {
      return "The payroll workbook keeps one month tab row per employee and WagesInterface reads those rows by employee. An entry naming nobody the book employs reaches no row, so its pay, tax and National Insurance leave the payroll and the wages a Company reports.";
    },
    buildHelper: null,
    apply: null,
  },
  {
    id: "book-ltd-fixed-asset-rows-fit-schedule",
    label: "Every asset, disposal and hire purchase agreement has a row on the Fixed Assets Schedule",
    offenders: function (ctx) {
      const assets = (ctx.book && ctx.book.fixedAssets) || [];
      const agreements = (ctx.book && ctx.book.hpAgreements) || [];
      const assetPurchases = linesCoded(ctx.lines, "purchases", purchaseCodeOf, ASSET_PURCHASE_CODE);
      // The sale of an intangible register asset is the Intangibles sheet's.
      const intangible = new Set(
        intangibleAssetsOf(ctx).map(function (asset) {
          return asset.assetID;
        }),
      );
      const assetSales = linesCoded(ctx.lines, "sales", salesCodeOf, ASSET_SALE_CODE).filter(function (line) {
        return !intangible.has(line["diya-gl:assetID"]);
      });
      const offenders = [];
      const assetsByID = new Map(
        assets.map(function (asset) {
          return [asset.assetID, asset];
        }),
      );
      const purchased = new Set(
        assetPurchases
          .map(function (line) {
            return line["diya-gl:assetID"];
          })
          .filter(Boolean),
      );

      // Assets brought forward, on their class's block or the cars' block. An
      // asset a purchase line claims was bought in the year instead.
      const existingUsed = {};
      let existingPlaced = 0;
      for (const asset of assets) {
        if (purchased.has(asset.assetID)) continue;
        const category = SCHEDULE_CATEGORY_OF_CLASS[asset.class];
        const block = asset.car ? SCHEDULE_CAR_BLOCK : category;
        const rows = asset.car ? SCHEDULE_CAR_EXISTING_ROWS : category ? SCHEDULE_ASSET_CLASSES[category].existingRows : [];
        const index = existingUsed[block] || 0;
        existingUsed[block] = index + 1;
        if (index >= rows.length) {
          offenders.push(scheduleOffender(asset.assetID, "", asset.description || String(asset.class), asset.cost));
        } else {
          existingPlaced++;
        }
      }

      // Assets bought in the year, as the writer places them: a car on the
      // new-car rows, land and an asset stating a rate of its own on its class's
      // new-asset rows, any other on the New Plant & Machinery rows.
      const newUsed = {};
      let newPlaced = 0;
      for (const line of assetPurchases) {
        const asset = assetsByID.get(line["diya-gl:assetID"]);
        let block = SCHEDULE_NEW_ASSET_CLASS;
        if (asset && asset.car) block = SCHEDULE_CAR_BLOCK;
        else if (
          asset &&
          (asset.depreciationRate !== undefined || asset.class === "landBuildings") &&
          SCHEDULE_CATEGORY_OF_CLASS[asset.class]
        ) {
          block = SCHEDULE_CATEGORY_OF_CLASS[asset.class];
        }
        const rows = block === SCHEDULE_CAR_BLOCK ? SCHEDULE_NEW_CAR_ROWS : SCHEDULE_ASSET_CLASSES[block].newRows;
        const index = newUsed[block] || 0;
        newUsed[block] = index + 1;
        if (index >= rows.length) offenders.push(line);
        else newPlaced++;
      }

      // A lease on the balance sheet that starts in the year takes the next
      // new-asset row of its class, after that class's purchases.
      for (const lease of leasesCommencingOnBalanceSheet(ctx)) {
        const category = SCHEDULE_ASSET_CLASSES[SCHEDULE_CATEGORY_OF_CLASS[lease.assetClass]]
          ? SCHEDULE_CATEGORY_OF_CLASS[lease.assetClass]
          : SCHEDULE_NEW_ASSET_CLASS;
        const index = newUsed[category] || 0;
        newUsed[category] = index + 1;
        if (index >= SCHEDULE_ASSET_CLASSES[category].newRows.length) {
          offenders.push(scheduleOffender(lease.leaseID, lease.commencementDate, lease.description || "", lease.payment));
        } else {
          newPlaced++;
        }
      }

      // A disposal attaches to an asset already on the Schedule: the ones
      // brought forward, then the ones bought or leased in the year.
      for (const line of assetSales.slice(existingPlaced + newPlaced)) offenders.push(line);

      for (const agreement of agreements.slice(HP_AGREEMENT_ROWS.length)) {
        offenders.push(
          scheduleOffender(agreement.agreementID, agreement.startDate, agreement.financeCompany || "", agreement.amountFinanced),
        );
      }
      return offenders;
    },
    consequence: function () {
      return (
        "The Schedule has a fixed block of rows per class, and one for cars, for assets brought forward and again for assets bought in the year. " +
        "An asset bought in the year takes the New Plant & Machinery rows unless it is a car or states a depreciation rate of its own, and a lease " +
        "starting in the year takes the next row of its class. Each asset row takes one disposal, and HPfinance has " +
        HP_AGREEMENT_ROWS.length +
        " hire purchase rows. Anything past the end of a block has nowhere to go, and the package cannot be written at all."
      );
    },
    buildHelper: null,
    apply: null,
  },
];

// ============================== the warnings ==============================
// Advisory only: a warning passes or warns, never fails, and never blocks
// a save. Each takes (ctx, taxData, results) and returns its own result.

function transferCounterLegWarning(ctx) {
  const offenders = ctx.lines
    .filter(function (line) {
      if (!isBankLine(line)) return false;
      const sibling = TRANSFER_SIBLING_ACCOUNTS[line["diya-gl:bankCode"]];
      if (!sibling) return false;
      if (isOpeningBankBalance(line, ctx.period)) return false;
      return !ctx.lines.some(function (other) {
        if (other === line) return false;
        const onSibling = other["diya-gl:bankAccountID"] === sibling || String(other.accountMainID) === sibling;
        return onSibling && other.postingDate === line.postingDate && other.amount === line.amount;
      });
    })
    .sort(byEntryNumber);
  const warn = offenders.length > 0;
  return {
    id: "book-ltd-transfer-has-counter-leg",
    tier: "warning",
    label: "Every transfer between the company's own accounts appears on both of them",
    result: warn ? "warn" : "pass",
    actual: offenders.length,
    consequence: warn
      ? "A transfer entered on one account only moves money the other account never loses, so one of the two closing balances is wrong by the amount transferred and the trial balance nets it away under intra-account transfers."
      : null,
    offenders: offenders.map(offenderOf),
  };
}

function dividendsWarning(ctx, taxData, results) {
  const dividends = (ctx.book && ctx.book.dividends) || [];
  let declared = 0;
  for (const dividend of dividends) declared += dividend.amount || 0;

  const openAccounts = (results && results.OpenAccounts) || null;
  const publishedPl = (results && results["PubP&L"]) || null;
  if (!openAccounts || !publishedPl) {
    return {
      id: "book-ltd-dividend-within-distributable-profits",
      tier: "warning",
      label:
        "Dividends declared are " +
        formatMoney(declared) +
        "; the profits available to distribute are not known without the calculated accounts.",
      result: "pass",
      actual: declared,
      consequence: null,
      offenders: [],
    };
  }

  const available = (openAccounts.E34 || 0) + (publishedPl.F51 || 0);
  // A book that declares no dividend has nothing to set against its reserves,
  // however far below nil they are.
  const warn = declared > 0 && declared > available;
  return {
    id: "book-ltd-dividend-within-distributable-profits",
    tier: "warning",
    label:
      "Dividends declared are " +
      formatMoney(declared) +
      ", against " +
      formatMoney(available) +
      " of retained profit brought forward plus profit after tax for the year.",
    result: warn ? "warn" : "pass",
    actual: declared,
    consequence: warn
      ? "A dividend above the profits a company has to distribute is unlawful, and the directors who declared it can be asked to repay it."
      : null,
    offenders: [],
  };
}

function cisAccountWarning(ctx) {
  const offenders = ctx.lines
    .filter(function (line) {
      return (
        line.sourceJournalID === "purchases" &&
        line["diya-gl:cisDeduction"] !== undefined &&
        String(line.accountMainID) !== SUBCONTRACTOR_ACCOUNT
      );
    })
    .sort(byEntryNumber);
  const warn = offenders.length > 0;
  return {
    id: "book-ltd-cis-on-subcontractor-line",
    tier: "warning",
    label: "Every CIS deduction sits on a sub-contractor purchase",
    result: warn ? "warn" : "pass",
    actual: offenders.length,
    consequence: warn
      ? "A CIS deduction is what a contractor withholds from a sub-contractor's labour, so it belongs on the account " +
        accountNameOf(ctx.book, SUBCONTRACTOR_ACCOUNT) +
        ". On any other account the deduction is still totalled into what is owed to HMRC while the spend it came from is analysed somewhere the CIS return never looks."
      : null,
    offenders: offenders.map(offenderOf),
  };
}

const PENNY = 0.005;
const STANDARD_VAT_RATE = 0.2;

function openingBalanceOf(lines, account) {
  let balance = 0;
  for (const line of lines) {
    if (isOpeningBalanceLine(line) && String(line.accountMainID) === account)
      balance += line.debitCreditCode === "D" ? line.amount : -line.amount;
  }
  return balance;
}

// The codes the workbook's VAT return takes otherwise than the return sent to
// HMRC does: it counts every sale in box 6 and every purchase in box 7, and it
// charges no VAT on a purchase under the reverse charge.
const RETURNED_APART = { sales: new Set(["NA"]), purchases: new Set(["OS", "NA", "RC"]) };

function vatCodeNotAppliedWarning(ctx) {
  const registered = ctx.book && ctx.book.entityInformation && ctx.book.entityInformation["diya-gl:vatRegistered"] === true;
  const offenders = registered
    ? ctx.lines
        .filter(function (line) {
          if (line.sourceJournalID !== "sales" && line.sourceJournalID !== "purchases") return false;
          // The package takes a loan's fee as exempt, whatever its code.
          if (isLoanFeeLine(line)) return false;
          return RETURNED_APART[line.sourceJournalID].has(line.taxCode);
        })
        .sort(byEntryNumber)
    : [];
  const warn = offenders.length > 0;
  return {
    id: "book-ltd-vat-code-not-applied",
    tier: "warning",
    label: "The spreadsheet package's VAT return counts every sale and purchase as the VAT return does",
    result: warn ? "warn" : "pass",
    actual: offenders.length,
    consequence: warn
      ? "The accounts take each line net of the VAT its own code and rate put in it. The spreadsheet package's VAT return counts every sale in box 6 and every purchase in box 7, and charges no VAT on a purchase under the reverse charge. The VAT return sent to Submit follows each line's tax code, so its boxes differ from the package's by these lines."
      : null,
    offenders: offenders.map(offenderOf),
  };
}

const LONG_TERM_DEBTORS_ACCOUNT = accountOfLongCode("ltd", "long-term-debtors");

// Long-term debtors close on the opening figure, the money lent and repaid
// under LDR and the in-year journals on their account. A debtor that closes
// in credit is money owed by the company, which the published balance sheet
// would show as an asset below nil (PubBalSht F24).
function longTermDebtorCreditWarning(ctx) {
  const journals = ctx.lines
    .filter(function (line) {
      return String(line.accountMainID) === LONG_TERM_DEBTORS_ACCOUNT && postsAsInYearJournal(line, ctx.lines);
    })
    .reduce(function (total, line) {
      return total + (line.debitCreditCode === "D" ? line.amount : -line.amount);
    }, 0);
  const closing =
    longTermDebtorsClosing(ctx.lines, ctx.period.start, { long_term_debtors: openingBalanceOf(ctx.lines, LONG_TERM_DEBTORS_ACCOUNT) }) +
    journals;
  const warn = closing <= -PENNY;
  const offenders = warn
    ? ctx.lines
        .filter(function (line) {
          return (
            (isOpeningBalanceLine(line) && String(line.accountMainID) === LONG_TERM_DEBTORS_ACCOUNT) ||
            (isBankLine(line) && line["diya-gl:bankCode"] === "LDR") ||
            (String(line.accountMainID) === LONG_TERM_DEBTORS_ACCOUNT && postsAsInYearJournal(line, ctx.lines))
          );
        })
        .sort(byEntryNumber)
    : [];
  return {
    id: "book-ltd-long-term-debtor-credit",
    tier: "warning",
    label: "Long-term debtors close in debit or at nil",
    result: warn ? "warn" : "pass",
    actual: Math.round(closing * 100) / 100,
    consequence: warn
      ? "Long-term debtors close at " +
        formatMoney(closing) +
        ", a credit: more came back under LDR than was lent, so the published balance sheet shows debtors due after more than one year below nil."
      : null,
    offenders: offenders.map(offenderOf),
  };
}

const PROVISIONS_ACCOUNT = accountOfLongCode("ltd", "provisions-for-liabilities");

// Provisions for liabilities close on the opening figure and the
// in-year journals that make and release them. A provision that closes in
// debit was released past what was made, and the published balance sheet
// would show provisions below nil (PubBalSht F27).
function provisionDebitBalanceWarning(ctx) {
  const lines = ctx.lines.filter(function (line) {
    return String(line.accountMainID) === PROVISIONS_ACCOUNT && (isOpeningBalanceLine(line) || postsAsInYearJournal(line, ctx.lines));
  });
  const closing = lines.reduce(function (total, line) {
    return total + (line.debitCreditCode === "D" ? line.amount : -line.amount);
  }, 0);
  const warn = closing >= PENNY;
  return {
    id: "book-ltd-provision-debit-balance",
    tier: "warning",
    label: "Provisions for liabilities close in credit or at nil",
    result: warn ? "warn" : "pass",
    actual: Math.round(closing * 100) / 100,
    consequence: warn
      ? "Provisions for liabilities close at " +
        formatMoney(closing) +
        " in debit: more was released than was provided, so the published balance sheet shows provisions below nil."
      : null,
    offenders: warn ? lines.slice().sort(byEntryNumber).map(offenderOf) : [],
  };
}

// The amounts still to be paid on the members' shares against the called up
// share capital the register states (shares times nominal value): no member
// can owe more on their shares than the shares are worth.
function shareCapitalNotPaidWarning(ctx) {
  const members = (ctx.book && ctx.book.members) || [];
  const unpaid = members.reduce(function (total, member) {
    return total + (member.amountUnpaid || 0);
  }, 0);
  const calledUp = members.reduce(function (total, member) {
    return total + (member.shares || 0) * (member.nominalValue === undefined ? 1 : member.nominalValue);
  }, 0);
  const offenders = members.filter(function (member) {
    return (member.amountUnpaid || 0) - (member.shares || 0) * (member.nominalValue === undefined ? 1 : member.nominalValue) >= PENNY;
  });
  const warn = unpaid - calledUp >= PENNY;
  return {
    id: "book-ltd-share-capital-not-paid",
    tier: "warning",
    label: "The amounts unpaid on members' shares are within the called up share capital",
    result: warn ? "warn" : "pass",
    actual: Math.round(unpaid * 100) / 100,
    consequence: warn
      ? "The register states " +
        formatMoney(unpaid) +
        " unpaid on shares whose called up value is " +
        formatMoney(calledUp) +
        ", so called up share capital not paid exceeds the share capital itself."
      : null,
    offenders: warn
      ? offenders.map(function (member) {
          return { memberID: member.memberID, name: member.name, amountUnpaid: member.amountUnpaid };
        })
      : [],
  };
}

// A holiday pay accrual is an in-year journal entry that debits wages or
// directors' wages and credits accruals and deferred income. It measures the
// entitlement unused at the year end (FRS 105 23.5, FRS 102 28.6) and
// reverses on the first day of the next year, so each of its lines names
// that day in diya-gl:reverseOn.
const HOLIDAY_PAY_ACCOUNTS = new Set([accountOfLongCode("ltd", "directors-wages"), accountOfLongCode("ltd", "casual-wages")]);
const ACCRUALS_ACCOUNT = accountOfLongCode("ltd", "accruals-and-deferred-income");

function holidayAccrualReversesWarning(ctx) {
  const entries = new Map();
  for (const line of ctx.lines) {
    if (!isInYearJournalLine(line) || line["diya-gl:reversesEntry"] !== undefined) continue;
    const key = String(line.documentReference || "");
    if (!entries.has(key)) entries.set(key, []);
    entries.get(key).push(line);
  }
  let offenders = [];
  for (const group of entries.values()) {
    const accrues = group.some(function (line) {
      return String(line.accountMainID) === ACCRUALS_ACCOUNT && line.debitCreditCode === "C";
    });
    const chargesWages = group.some(function (line) {
      return HOLIDAY_PAY_ACCOUNTS.has(String(line.accountMainID)) && line.debitCreditCode === "D";
    });
    const unmarked = group.some(function (line) {
      return line["diya-gl:reverseOn"] === undefined;
    });
    if (accrues && chargesWages && unmarked) offenders = offenders.concat(group);
  }
  const warn = offenders.length > 0;
  return {
    id: "book-ltd-holiday-accrual-reverses",
    tier: "warning",
    label: "Every holiday pay accrual is marked to reverse",
    result: warn ? "warn" : "pass",
    actual: offenders.length,
    consequence: warn
      ? "A journal that accrues wages at the year end and names no reversal day stays in accruals, so the next year's pay is charged twice: once by the accrual and again when it is paid."
      : null,
    offenders: offenders.slice().sort(byEntryNumber).map(offenderOf),
  };
}

const DEFERRED_TAX_ACCOUNT = accountOfLongCode("ltd", "deferred-tax");

// Deferred tax is recognised under FRS 102 Section 1A only: a micro-entity
// does not recognise it (FRS 105 24.7), so an FRS 105 book that opens with a
// deferred tax balance carries a figure its accounts must not show.
function deferredTaxFrs105Warning(ctx) {
  const framework = ctx.book && ctx.book.entityInformation && ctx.book.entityInformation["diya-gl:accountsFramework"];
  const offenders =
    framework === "frs102-section-1a"
      ? []
      : ctx.lines.filter(function (line) {
          return isOpeningBalanceLine(line) && String(line.accountMainID) === DEFERRED_TAX_ACCOUNT && Math.abs(line.amount) >= PENNY;
        });
  const warn = offenders.length > 0;
  return {
    id: "book-ltd-deferred-tax-frs105",
    tier: "warning",
    label: "An FRS 105 book carries no deferred tax",
    result: warn ? "warn" : "pass",
    actual: offenders.length,
    consequence: warn
      ? "The book follows FRS 105, which does not recognise deferred tax, yet opens with a deferred tax balance: the year's charge releases it."
      : null,
    offenders: offenders.slice().sort(byEntryNumber).map(offenderOf),
  };
}

// The timing difference (CorporationTax K41, the net book value of the assets
// that claim allowances less their pool) below nil is a deferred tax asset, which FRS 102 29.7
// recognises only to the extent it is probable it will be recovered; the
// provision is floored at nil and the asset is left out.
function deferredTaxAssetUnrecognisedWarning(ctx, taxData, results) {
  const framework = ctx.book && ctx.book.entityInformation && ctx.book.entityInformation["diya-gl:accountsFramework"];
  const timing = results && results.CorporationTax && typeof results.CorporationTax.K41 === "number" ? results.CorporationTax.K41 : 0;
  const rate = results && results.CorporationTax && typeof results.CorporationTax.K42 === "number" ? results.CorporationTax.K42 : 0;
  const warn = framework === "frs102-section-1a" && timing <= -PENNY;
  const assets = warn ? (ctx.book && ctx.book.fixedAssets) || [] : [];
  return {
    id: "book-ltd-deferred-tax-asset-unrecognised",
    tier: "warning",
    label: "No deferred tax asset is left out of the accounts",
    result: warn ? "warn" : "pass",
    actual: Math.round(timing * 100) / 100,
    consequence: warn
      ? "The asset schedule's pool carried forward exceeds its net book value by " +
        formatMoney(-timing) +
        ", a deferred tax asset of " +
        formatMoney(-timing * rate) +
        " that the accounts leave out: it is recognised only when its recovery is probable (FRS 102 29.7)."
      : null,
    offenders: assets.map(function (asset) {
      return { assetID: asset.assetID, description: asset.description };
    }),
  };
}

// An impairment can take an asset's carrying amount down to nil and no
// further (FRS 105 22.5, FRS 102 27.6): one larger than the cost less the
// depreciation brought forward leaves a negative net book value.
function impairmentWithinCarryingAmountWarning(ctx) {
  const assets = (ctx.book && ctx.book.fixedAssets) || [];
  const offenders = assets
    .filter(function (asset) {
      const carrying = (asset.cost || 0) - (asset.accumulatedDepreciation || 0);
      return (asset.impairment || 0) - carrying >= PENNY;
    })
    .map(function (asset) {
      return {
        assetID: asset.assetID,
        description: asset.description,
        impairment: asset.impairment,
        carryingAmount: Math.round(((asset.cost || 0) - (asset.accumulatedDepreciation || 0)) * 100) / 100,
      };
    });
  const warn = offenders.length > 0;
  return {
    id: "book-ltd-impairment-within-carrying-amount",
    tier: "warning",
    label: "No impairment exceeds the asset's carrying amount before it",
    result: warn ? "warn" : "pass",
    actual: offenders.length,
    consequence: warn
      ? offenders
          .map(function (o) {
            return (
              o.assetID +
              " is impaired by " +
              formatMoney(o.impairment) +
              " against a carrying amount of " +
              formatMoney(o.carryingAmount) +
              "."
            );
          })
          .join(" ") + " The schedule's net book value goes below nil."
      : null,
    offenders: offenders,
  };
}

// Goodwill written off. A purchase line on it that names an entry of
// the intangible asset register with diya-gl:assetID is capitalised; the
// register's cost reaches the balance sheet and is amortised. One naming no
// register asset stays an expense in the year it is bought.
const GOODWILL_WRITTEN_OFF = accountOfLongCode("ltd", "goodwill-written-off");

function goodwillPurchaseLines(ctx) {
  return ctx.lines.filter(function (line) {
    return line.sourceJournalID === "purchases" && String(line.accountMainID) === GOODWILL_WRITTEN_OFF;
  });
}

// A TOML date parses to a Date, a JSON one stays a string.
function isoDayOf(value) {
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value || "").slice(0, 10);
}

// The book's leases the writer puts an asset on the Schedule for: on the
// balance sheet, starting in the year, with an asset cost at commencement.
const LEASE_PAYMENTS_A_YEAR = { monthly: 12, quarterly: 4, annually: 1 };
function leasesCommencingOnBalanceSheet(ctx) {
  const book = ctx.book || {};
  return (book.leases || []).filter(function (lease) {
    const commencement = String(lease.commencementDate || "").slice(0, 10);
    if (!(commencement >= ctx.period.start && commencement <= ctx.period.end)) return false;
    const atCommencement = leaseAtCommencement({
      payments_a_year: LEASE_PAYMENTS_A_YEAR[lease.paymentFrequency] || 0,
      payment: lease.payment,
      rate: lease.discountRate || 0,
      term_months: lease.termMonths,
      advance: lease.paymentTiming === "advance",
      on_balance_sheet: leaseOnBalanceSheet(book, lease),
      initial_direct_costs: lease.initialDirectCosts || 0,
    });
    return atCommencement.assetCost > 0;
  });
}

function intangibleAssetsOf(ctx) {
  return (ctx.book && ctx.book.intangibleAssets) || [];
}

function goodwillExpensedWarning(ctx) {
  const registered = new Set(
    intangibleAssetsOf(ctx).map(function (asset) {
      return asset.assetID;
    }),
  );
  const offenders = goodwillPurchaseLines(ctx).filter(function (line) {
    return !registered.has(line["diya-gl:assetID"]);
  });
  const warn = offenders.length > 0;
  return {
    id: "book-ltd-goodwill-expensed",
    tier: "warning",
    label: "Every goodwill purchase is on the intangible asset register",
    result: warn ? "warn" : "pass",
    actual: offenders.length,
    consequence: warn
      ? "A purchase on the account " +
        accountNameOf(ctx.book, GOODWILL_WRITTEN_OFF) +
        " names no intangible asset on the register, so its cost is written off in the year it is bought. " +
        "Goodwill and other intangible assets are capitalised and amortised over their useful life, ten years when it cannot be estimated reliably (FRS 105 13.15, FRS 102 18.20)."
      : null,
    offenders: offenders.slice().sort(byEntryNumber).map(offenderOf),
  };
}

// Goodwill bought on or after 1 April 2019 with qualifying intellectual
// property can be relieved at 6.5% a year (CTA 2009 sections 879I onwards).
// The package adds back all of goodwill's amortisation and models no such
// relief. An entry whose kind is not marked is taken as goodwill.
const GOODWILL_RELIEF_FROM = "2019-04-01";

function goodwillReliefMayApplyWarning(ctx) {
  const offenders = intangibleAssetsOf(ctx)
    .filter(function (asset) {
      return asset.kind !== "other" && isoDayOf(asset.acquiredDate) >= GOODWILL_RELIEF_FROM;
    })
    .map(function (asset) {
      return { assetID: asset.assetID, description: asset.description, acquiredDate: isoDayOf(asset.acquiredDate) };
    });
  const warn = offenders.length > 0;
  return {
    id: "book-ltd-goodwill-relief-may-apply",
    tier: "warning",
    label: "No goodwill on the register was acquired on or after 1 April 2019",
    result: warn ? "warn" : "pass",
    actual: offenders.length,
    consequence: warn
      ? offenders
          .map(function (o) {
            return o.assetID + " is goodwill acquired on " + o.acquiredDate + ".";
          })
          .join(" ") +
        " Goodwill acquired on or after 1 April 2019 with qualifying intellectual property can get relief at 6.5% a year (CTA 2009 sections 879I onwards). " +
        "The Corporation Tax computation adds back all of goodwill's amortisation and claims no such relief, so take advice on whether it applies."
      : null,
    offenders: offenders,
  };
}

// Each intangible asset the register acquires in the year is paid for by
// goodwill purchase lines naming it, to the penny; a line naming an asset
// the register lacks finds nothing to capitalise. The Purchases sheet holds
// a VAT-registered company's purchase net of the VAT in it, so the register's
// cost is compared with that net figure.
function intangibleRegisterMatchesWarning(ctx) {
  const start = ctx.book && ctx.book.documentInfo ? isoDayOf(ctx.book.documentInfo.periodCoveredStart) : "";
  const vatRegistered = ctx.book && ctx.book.entityInformation && ctx.book.entityInformation["diya-gl:vatRegistered"] === true;
  const rate = vatRegistered ? STANDARD_VAT_RATE : 0;
  const purchased = {};
  for (const line of goodwillPurchaseLines(ctx)) {
    const assetID = line["diya-gl:assetID"];
    if (!assetID) continue;
    const net = sheetNetOfVat(signedAmount(line), isLoanFeeLine(line) ? 0 : lineVatRate(line, rate));
    purchased[assetID] = (purchased[assetID] || 0) + net;
  }
  const offenders = [];
  const registered = new Set();
  for (const asset of intangibleAssetsOf(ctx)) {
    registered.add(asset.assetID);
    const acquiredInYear = isoDayOf(asset.acquiredDate) >= start;
    const paid = purchased[asset.assetID] || 0;
    if (acquiredInYear && Math.abs((asset.cost || 0) - paid) >= PENNY) {
      offenders.push({ assetID: asset.assetID, description: asset.description, cost: asset.cost, purchased: Math.round(paid * 100) / 100 });
    }
  }
  for (const assetID of Object.keys(purchased).sort()) {
    if (!registered.has(assetID)) offenders.push({ assetID: assetID, cost: 0, purchased: Math.round(purchased[assetID] * 100) / 100 });
  }
  const warn = offenders.length > 0;
  return {
    id: "book-ltd-intangible-register-matches",
    tier: "warning",
    label: "The intangible asset register agrees with the goodwill purchases",
    result: warn ? "warn" : "pass",
    actual: offenders.length,
    consequence: warn
      ? offenders
          .map(function (o) {
            return (
              o.assetID +
              " costs " +
              formatMoney(o.cost) +
              " on the register and " +
              formatMoney(o.purchased) +
              (vatRegistered ? " net of VAT" : "") +
              " in purchases on " +
              GOODWILL_WRITTEN_OFF +
              "."
            );
          })
          .join(" ") + " The capitalised cost and the expense in the year move apart by the difference."
      : null,
    offenders: offenders,
  };
}

function leasesOf(ctx) {
  return (ctx.book && ctx.book.leases) || [];
}

// A lease the Leases sheet cannot work out: no term or payment leaves it at
// nil, and a lease on the balance sheet with no discount rate is discounted
// at nil, so its liability is the sum of its payments and it bears no
// interest (FRS 102 20.49, FRS 105 15.11).
function leaseTermsWarning(ctx) {
  const offenders = [];
  for (const lease of leasesOf(ctx)) {
    const missing = [];
    if (!(lease.termMonths > 0)) missing.push("term");
    if (!(lease.payment > 0)) missing.push("payment");
    if (leaseOnBalanceSheet(ctx.book, lease) && lease.discountRate === undefined) missing.push("discount rate");
    if (missing.length > 0) offenders.push({ leaseID: lease.leaseID, description: lease.description, missing: missing });
  }
  const warn = offenders.length > 0;
  return {
    id: "book-ltd-lease-terms",
    tier: "warning",
    label: "Every lease states its term, payment and discount rate",
    result: warn ? "warn" : "pass",
    actual: offenders.length,
    consequence: warn
      ? offenders
          .map(function (o) {
            return o.leaseID + " states no " + o.missing.join(", no ") + ".";
          })
          .join(" ") + " The Leases sheet works out a nil or undiscounted liability for it."
      : null,
    offenders: offenders,
  };
}

// A lease on the balance sheet that runs in the year is paid by purchase
// lines naming it with diya-gl:leaseID. Payments that name no lease stay on
// leasing charges, beside the interest and capital the Leases sheet takes
// off them, so the expense is counted twice.
function leasePaymentsNamedWarning(ctx) {
  const info = (ctx.book && ctx.book.documentInfo) || {};
  const start = isoDayOf(info.periodCoveredStart);
  const end = isoDayOf(info.periodCoveredEnd);
  const named = new Set(
    ctx.lines
      .filter(function (line) {
        return line.sourceJournalID === "purchases" && line["diya-gl:leaseID"] !== undefined;
      })
      .map(function (line) {
        return line["diya-gl:leaseID"];
      }),
  );
  const offenders = [];
  for (const lease of leasesOf(ctx)) {
    if (!leaseOnBalanceSheet(ctx.book, lease) || !(lease.termMonths > 0)) continue;
    const commencement = isoDayOf(lease.commencementDate);
    const [year, month, day] = commencement.split("-").map(Number);
    const ends = new Date(Date.UTC(year, month - 1 + lease.termMonths, day)).toISOString().slice(0, 10);
    const runsInYear = commencement <= end && ends > start;
    if (runsInYear && !named.has(lease.leaseID)) offenders.push({ leaseID: lease.leaseID, description: lease.description });
  }
  const warn = offenders.length > 0;
  return {
    id: "book-ltd-lease-payments-named",
    tier: "warning",
    label: "Every lease on the balance sheet has its payments named",
    result: warn ? "warn" : "pass",
    actual: offenders.length,
    consequence: warn
      ? offenders
          .map(function (o) {
            return o.leaseID;
          })
          .join(", ") +
        " runs in the year and no purchase line names it with diya-gl:leaseID. " +
        "The year end still takes its payments off leasing charges as interest and capital, so a payment entered without the name is counted twice."
      : null,
    offenders: offenders,
  };
}

// A finance lease over seven years is most likely a long funding lease
// (CAA 2001 s.70G, s.70I; BLM20000), where the lessee claims the capital
// allowances and the depreciation is added back. A lease that is not marked
// takes no allowances and keeps its depreciation allowable (SP3/91), so an
// unmarked long lease may state the wrong relief.
const LONG_FUNDING_TERM_MONTHS = 84;
function leaseLongFundingWarning(ctx) {
  const offenders = leasesOf(ctx)
    .filter(function (lease) {
      return leaseOnBalanceSheet(ctx.book, lease) && lease.termMonths > LONG_FUNDING_TERM_MONTHS && lease.longFunding !== true;
    })
    .map(function (lease) {
      return { leaseID: lease.leaseID, description: lease.description, termMonths: lease.termMonths };
    });
  const warn = offenders.length > 0;
  return {
    id: "book-ltd-lease-long-funding",
    tier: "warning",
    label: "Every lease over seven years states whether it is a long funding lease",
    result: warn ? "warn" : "pass",
    actual: offenders.length,
    consequence: warn
      ? offenders
          .map(function (o) {
            return o.leaseID + " runs " + o.termMonths + " months";
          })
          .join(", ") +
        " and is not marked longFunding. A lease over seven years is usually a long funding lease, where the company claims the capital allowances and adds the depreciation back; unmarked, the computation claims none and allows the depreciation."
      : null,
    offenders: offenders,
  };
}

// A loan's arrangement fee is exempt from VAT (VATA 1994 Sch 9 Group 5,
// VATFIN3000). The Purchases sheet and the VAT return take a purchase line
// naming a loan as exempt whatever its code, so a line coded with VAT states
// an input VAT the company cannot reclaim, and its amount is the gross fee.
function loanFeeVatWarning(ctx) {
  const offenders = ctx.lines
    .filter(function (line) {
      if (line.sourceJournalID !== "purchases" || line["diya-gl:loanID"] === undefined) return false;
      const code = line.taxCode === undefined ? "S" : line.taxCode;
      return code === "S" || code === "R" || (typeof line.taxRate === "number" && line.taxRate > 0);
    })
    .map(function (line) {
      return { entryNumber: line.entryNumber, loanID: line["diya-gl:loanID"], taxCode: line.taxCode === undefined ? "S" : line.taxCode };
    });
  const warn = offenders.length > 0;
  return {
    id: "book-ltd-loan-fee-vat",
    tier: "warning",
    label: "Every loan's arrangement fee is posted exempt from VAT",
    result: warn ? "warn" : "pass",
    actual: offenders.length,
    consequence: warn
      ? offenders
          .map(function (o) {
            return o.entryNumber + " (" + o.loanID + ", coded " + o.taxCode + ")";
          })
          .join(", ") +
        " posts a loan fee with VAT. A loan arrangement fee is exempt, so no input VAT is reclaimed: the workbook and the VAT return take the line's whole amount as the fee."
      : null,
    offenders: offenders,
  };
}

// A loan at amortised cost takes its interest from its terms, so the bank
// lines naming it must carry what the terms say: the principal drawn in the
// year as a long-term creditor receipt (LCR), and the contractual payments
// due in the year as LCR or interest (J) payments, and the purchase lines
// naming it the arrangement fees its terms charge in the year it is drawn.
// The year end moves those lines onto the loan's carrying amount, which
// takes its fees from the terms. A loan whose carrying amount falls below
// nil has paid more than its terms ask.
function loanMovementsNamedWarning(ctx) {
  const offenders = [];
  const differs = function (a, b) {
    return Math.abs(a - b) >= 0.5;
  };
  for (const year of loanYears(ctx.book, ctx.lines)) {
    const reasons = [];
    if (differs(year.linesDrawn, year.principalDrawn)) {
      reasons.push("drawn " + year.linesDrawn.toFixed(2) + " on LCR lines where its terms draw " + year.principalDrawn.toFixed(2));
    }
    if (differs(year.linesRepaid, year.due)) {
      reasons.push("paid " + year.linesRepaid.toFixed(2) + " on LCR and J lines where its terms ask " + year.due.toFixed(2));
    }
    if (differs(year.feesOnLines, year.fees)) {
      reasons.push("charged " + year.feesOnLines.toFixed(2) + " in fees on purchase lines where its terms charge " + year.fees.toFixed(2));
    }
    if (year.closing < -0.5) reasons.push("ends the year at a carrying amount of " + year.closing.toFixed(2));
    if (reasons.length > 0) offenders.push({ loanID: year.loan.loanID, lender: year.loan.lender, reasons: reasons });
  }
  const warn = offenders.length > 0;
  return {
    id: "book-ltd-loan-movements-named",
    tier: "warning",
    label: "Every loan's bank lines match its terms",
    result: warn ? "warn" : "pass",
    actual: offenders.length,
    consequence: warn
      ? offenders
          .map(function (o) {
            return o.loanID + " " + o.reasons.join("; ") + ".";
          })
          .join(" ") + " The year end charges interest from the terms, so the difference stays on long-term creditors."
      : null,
    offenders: offenders,
  };
}

// The previous year a book states ends the day before the book's period
// starts, so the comparatives the accounts print beside the year are the
// year just gone.
function priorYearPeriodWarning(ctx) {
  const priorYear = ctx.book && ctx.book["diya-gl:priorYear"];
  const start = ctx.book && ctx.book.documentInfo ? isoDayOf(ctx.book.documentInfo.periodCoveredStart) : "";
  let expectedEnd = "";
  if (start) {
    const day = new Date(start + "T00:00:00Z");
    day.setUTCDate(day.getUTCDate() - 1);
    expectedEnd = day.toISOString().slice(0, 10);
  }
  const periodEnd = priorYear ? isoDayOf(priorYear.periodEnd) : "";
  const warn = Boolean(priorYear) && Boolean(expectedEnd) && periodEnd !== expectedEnd;
  return {
    id: "book-ltd-prior-year-period",
    tier: "warning",
    label: "The previous year ends the day before the book's period starts",
    result: warn ? "warn" : "pass",
    actual: periodEnd || null,
    consequence: warn
      ? "The previous year ends " +
        periodEnd +
        ", and the book's period starts " +
        start +
        ", so the previous year should end " +
        expectedEnd +
        ". The accounts print the previous year's figures beside this year's as the comparatives."
      : null,
    offenders: [],
  };
}

const DOUBTFUL_DEBTS_ACCOUNT = accountOfLongCode("ltd", "doubtful-debts-provision");

// The doubtful debts provision nets against trade debtors on row 20;
// a provision larger than the debtors it is made against leaves trade
// debtors below nil on the balance sheet.
function doubtfulDebtsWithinDebtorsWarning(ctx, taxData, results) {
  const provisionLines = ctx.lines.filter(function (line) {
    return String(line.accountMainID) === DOUBTFUL_DEBTS_ACCOUNT && (isOpeningBalanceLine(line) || postsAsInYearJournal(line, ctx.lines));
  });
  const provision = -provisionLines.reduce(function (total, line) {
    return total + (line.debitCreditCode === "D" ? line.amount : -line.amount);
  }, 0);
  const netDebtors =
    results && results.TrialBalance && typeof results.TrialBalance.EJ20 === "number" ? results.TrialBalance.EJ20 : undefined;
  const warn = provision >= PENNY && netDebtors !== undefined && netDebtors <= -PENNY;
  return {
    id: "book-ltd-doubtful-debts-within-debtors",
    tier: "warning",
    label: "The doubtful debts provision is within trade debtors",
    result: warn ? "warn" : "pass",
    actual: Math.round(provision * 100) / 100,
    consequence: warn
      ? "The doubtful debts provision of " +
        formatMoney(provision) +
        " exceeds the trade debtors it is made against, leaving trade debtors at " +
        formatMoney(netDebtors) +
        "."
      : null,
    offenders: warn ? provisionLines.slice().sort(byEntryNumber).map(offenderOf) : [],
  };
}

function directorsLoanAlwaysLongTermWarning(ctx, taxData, results) {
  const trialBalance = results && results.TrialBalance;
  if (!trialBalance || typeof trialBalance.EJ39 !== "number") {
    return {
      id: "book-ltd-directors-loan-always-long-term",
      tier: "warning",
      label: "The closing directors' loan account is not known without the calculated accounts.",
      result: "pass",
      actual: 0,
      consequence: null,
      offenders: [],
    };
  }
  const closing = 0 - trialBalance.EJ39;
  const warn = Math.abs(closing) >= PENNY;
  const offenders = warn
    ? ctx.lines
        .filter(function (line) {
          return (
            (isOpeningBalanceLine(line) && String(line.accountMainID) === DIRECTORS_LOAN_ACCOUNT) ||
            (isBankLine(line) && line["diya-gl:bankCode"] === "DL")
          );
        })
        .sort(byEntryNumber)
    : [];
  return {
    id: "book-ltd-directors-loan-always-long-term",
    tier: "warning",
    label:
      closing < 0
        ? "The directors' loan account closes overdrawn, " + formatMoney(-closing) + " owed by the directors"
        : "The directors' loan account closes at " + formatMoney(closing) + " owed to the directors",
    result: warn ? "warn" : "pass",
    actual: closing,
    consequence: warn
      ? closing < 0
        ? "The workbook's balance sheet takes the " +
          formatMoney(-closing) +
          " off creditors due after more than one year. The accounts to file show it as owed by the directors, in current assets or debtors."
        : "The workbook's balance sheet shows the " +
          formatMoney(closing) +
          " in creditors due after more than one year. The accounts to file show it in creditors due within one year, because your records give the loan no repayment date, so it is repayable on demand."
      : null,
    offenders: offenders.map(offenderOf),
  };
}

// A purchase line naming a loan of the register is that loan's arrangement
// fee, which the year end moves off its expense account onto the loan.
function loanInterestInAdministrativeExpensesWarning(ctx) {
  const registered = new Set(
    (ctx.book?.loans || []).map(function (loan) {
      return loan.loanID;
    }),
  );
  const offenders = ctx.lines
    .filter(function (line) {
      if (line.sourceJournalID === "purchases" && registered.has(line["diya-gl:loanID"])) return false;
      return String(line.accountMainID) === INTEREST_PAYABLE_ACCOUNT;
    })
    .sort(byEntryNumber);
  let total = 0;
  for (const line of offenders) total += line.amount;
  const warn = offenders.length > 0;
  return {
    id: "book-ltd-loan-interest-in-administrative-expenses",
    tier: "warning",
    label: "No line is coded as loan interest",
    result: warn ? "warn" : "pass",
    actual: total,
    consequence: warn
      ? "The published profit and loss shows loan interest of " +
        formatMoney(total) +
        " in administrative expenses and not in interest payable, so interest payable is understated by that amount."
      : null,
    offenders: offenders.map(offenderOf),
  };
}

// The bank account's balance at the end of a statement's day, from the
// trial balance the lines build, against the balance the statement shows.
function bankStatementDiffersWarning(ctx) {
  const statements = (ctx.book && ctx.book["diya-gl:statementBalances"]) || {};
  const offenders = [];
  for (const account of Object.keys(statements).sort(accountOrderOf(ctx.book))) {
    for (const statement of statements[account]) {
      // A book read from TOML holds the day as a date, not a string.
      const day = isoDay(statement.date);
      const row = trialBalance(ctx.book, ctx.lines, { to: day }).accounts.find(function (entry) {
        return entry.account === account;
      });
      const books = row ? Math.round((row.debit - row.credit) * 100) / 100 : 0;
      const difference = Math.round((statement.balance - books) * 100) / 100;
      if (Math.abs(difference) >= PENNY) {
        offenders.push({ account: account, date: day, statement: statement.balance, books: books, difference: difference });
      }
    }
  }
  const warn = offenders.length > 0;
  return {
    id: "book-bank-statement-differs",
    tier: "warning",
    label: "Every bank statement balance agrees with the books",
    result: warn ? "warn" : "pass",
    actual: offenders.length,
    consequence: warn
      ? offenders
          .map(function (o) {
            return (
              "On " +
              o.date +
              " the statement of " +
              accountNameOf(ctx.book, o.account) +
              " shows " +
              formatMoney(o.statement) +
              " and the books " +
              formatMoney(o.books) +
              "."
            );
          })
          .join(" ") + " A payment or receipt is missing, entered twice or dated on the wrong side of the statement."
      : null,
    offenders: offenders,
  };
}

// The clearing accounts (net wages, wage deductions) and any suspense
// account stand at zero at the year end: a balance left there is a payment
// or a posting not yet made, or one coded to the wrong account.
// A book whose lines cannot be posted is not worked; the check that names
// the bad line reports it.
function controlAccountsAtZeroWarning(ctx) {
  const id = "book-control-accounts-at-zero";
  let offenders;
  try {
    offenders = controlAccounts(ctx.book, ctx.lines).atZero;
  } catch (error) {
    return {
      id,
      tier: "warning",
      label: "Not worked while the book cannot be posted: " + error.message,
      result: "pass",
      actual: 0,
      consequence: null,
      offenders: [],
    };
  }
  const warn = offenders.length > 0;
  return {
    id,
    tier: "warning",
    label: "The clearing accounts and suspense stand at zero at the year end",
    result: warn ? "warn" : "pass",
    actual: offenders.length,
    consequence: warn
      ? offenders.map((o) => `${accountNameOf(ctx.book, o.account)} (${o.role}) holds ${formatMoney(o.balance)}.`).join(" ") +
        " A payment or posting is missing, or a line is coded to the wrong account."
      : null,
    offenders,
  };
}

// ============================== book-ltd-closing-debtors-listing ==============================
// The closing debtors the book lists are a register no line edit writes to,
// so a sale added or a receipt removed leaves the listing behind the trade
// debtors the ledger carries. The in-year journals on trade debtors are left
// out of the ledger side, because the balance sheet adds them to the listing
// itself.

const TRADE_DEBTORS_ACCOUNT = accountOfLongCode("ltd", "trade-debtors");
const CLOSING_DEBTORS_ID = "book-ltd-closing-debtors-listing";
const CLOSING_DEBTORS_HELPER = "List the unpaid sales as the closing debtors";

const toPennies = (value) => Math.round(value * 100) / 100;

function ledgerTradeDebtors(ctx) {
  const lines = ctx.lines.filter(function (line) {
    return !postsAsInYearJournal(line, ctx.lines);
  });
  const row = trialBalance(ctx.book, lines).accounts.find(function (entry) {
    return entry.account === TRADE_DEBTORS_ACCOUNT;
  });
  return row ? toPennies(row.debit - row.credit) : 0;
}

function closingDebtorsListed(book) {
  return book.debtors
    .filter(function (entry) {
      return entry.timing === "closing";
    })
    .reduce(function (total, entry) {
      return total + (Number(entry.amount) || 0);
    }, 0);
}

function closingDebtorsOffenders(ctx) {
  if (!ctx.book || !Array.isArray(ctx.book.debtors)) return [];
  const listing = toPennies(closingDebtorsListed(ctx.book));
  const ledger = ledgerTradeDebtors(ctx);
  const difference = toPennies(ledger - listing);
  return Math.abs(difference) >= PENNY ? [{ listing: listing, ledger: ledger, difference: difference }] : [];
}

// The sales still unpaid at the year end, taken as the latest invoices: a
// receipt is taken to settle the oldest invoice first, so what the ledger
// still holds is made up from the newest back, the oldest of them in part.
function unpaidSalesListing(ctx, ledger) {
  const sales = ctx.lines
    .filter(function (line) {
      return (
        line.sourceJournalID === "sales" &&
        isPosted(line) &&
        !isStraddlingLine(line) &&
        line.amount > 0 &&
        line.postingDate >= ctx.period.start &&
        line.postingDate <= ctx.period.end
      );
    })
    .sort(function (a, b) {
      return a.postingDate < b.postingDate ? 1 : a.postingDate > b.postingDate ? -1 : byEntryNumber(b, a);
    });
  const listing = [];
  let left = ledger;
  for (const line of sales) {
    if (left < PENNY) break;
    const amount = toPennies(Math.min(line.amount, left));
    listing.push({
      counterparty: line.detailComment || line.lineItemComment || "",
      invoice: line.documentReference || line.entryNumber,
      amount: amount,
      timing: "closing",
    });
    left = toPennies(left - amount);
  }
  if (left >= PENNY) listing.push({ counterparty: "Opening balance not itemised", invoice: "", amount: left, timing: "closing" });
  if (left <= -PENNY) listing.push({ counterparty: "Paid ahead of invoicing", invoice: "", amount: left, timing: "closing" });
  return listing.reverse();
}

function closingDebtorsWarning(ctx) {
  let offenders;
  try {
    offenders = closingDebtorsOffenders(ctx);
  } catch (error) {
    return {
      id: CLOSING_DEBTORS_ID,
      tier: "warning",
      label: "Not worked while the book cannot be posted: " + error.message,
      result: "pass",
      actual: 0,
      consequence: null,
      offenders: [],
    };
  }
  const warn = offenders.length > 0;
  const result = {
    id: CLOSING_DEBTORS_ID,
    tier: "warning",
    label: "The closing debtors listed agree with the trade debtors the ledger carries",
    result: warn ? "warn" : "pass",
    actual: warn ? offenders[0].difference : 0,
    consequence: warn
      ? "The closing debtors list " +
        formatMoney(offenders[0].listing) +
        " but the ledger carries " +
        formatMoney(offenders[0].ledger) +
        " of trade debtors at the year end, so the published balance sheet's trade debtors disagree with the listing."
      : null,
    offenders: offenders,
  };
  if (warn) result.helper = { id: CLOSING_DEBTORS_ID, label: CLOSING_DEBTORS_HELPER, kind: "book" };
  return result;
}

function closingDebtorsPlan(ctx, offenders) {
  const listing = unpaidSalesListing(ctx, offenders[0].ledger);
  return {
    title: CLOSING_DEBTORS_HELPER,
    summary:
      "This will replace the closing debtors with " +
      listing.length +
      (listing.length === 1 ? " entry" : " entries") +
      " totalling " +
      formatMoney(offenders[0].ledger) +
      ". The opening debtors and the lines do not move.",
    changes: closingDebtorsChanges(ctx.book.debtors, listing),
  };
}

function debtorText(entry) {
  return (entry.counterparty ? entry.counterparty + " " : "") + formatMoney(entry.amount);
}

// What the new listing does to the old one, invoice by invoice: an invoice
// listed before shows what it was, a new one is named an addition with no
// previous value, and an invoice the new listing drops is named a removal.
function closingDebtorsChanges(debtors, listing) {
  const before = debtors.filter(function (entry) {
    return entry.timing === "closing";
  });
  const listedBefore = new Map(
    before.map(function (entry) {
      return [entry.invoice, entry];
    }),
  );
  const listedAfter = new Set(
    listing.map(function (entry) {
      return entry.invoice;
    }),
  );
  const kept = listing.map(function (entry) {
    const previous = listedBefore.get(entry.invoice);
    return previous
      ? { entryNumber: entry.invoice, what: "closing debtor", was: debtorText(previous), becomes: debtorText(entry) }
      : { entryNumber: entry.invoice, what: "closing debtor added", was: "", becomes: debtorText(entry) };
  });
  const removed = before
    .filter(function (entry) {
      return !listedAfter.has(entry.invoice);
    })
    .map(function (entry) {
      return { entryNumber: entry.invoice, what: "closing debtor removed", was: debtorText(entry), becomes: "" };
    });
  return removed.concat(kept);
}

function closingDebtorsApply(ctx, offenders) {
  const kept = ctx.book.debtors.filter(function (entry) {
    return entry.timing !== "closing";
  });
  return { ...ctx.book, debtors: kept.concat(unpaidSalesListing(ctx, offenders[0].ledger)) };
}

export const LTD_BOOK_HELPERS = {
  [CLOSING_DEBTORS_ID]: {
    offenders: closingDebtorsOffenders,
    buildHelper: closingDebtorsPlan,
    apply: closingDebtorsApply,
  },
};

export const LTD_WARNINGS = [
  transferCounterLegWarning,
  dividendsWarning,
  cisAccountWarning,
  vatCodeNotAppliedWarning,
  longTermDebtorCreditWarning,
  provisionDebitBalanceWarning,
  shareCapitalNotPaidWarning,
  holidayAccrualReversesWarning,
  deferredTaxFrs105Warning,
  deferredTaxAssetUnrecognisedWarning,
  impairmentWithinCarryingAmountWarning,
  goodwillExpensedWarning,
  intangibleRegisterMatchesWarning,
  goodwillReliefMayApplyWarning,
  leaseTermsWarning,
  leasePaymentsNamedWarning,
  leaseLongFundingWarning,
  loanMovementsNamedWarning,
  loanFeeVatWarning,
  priorYearPeriodWarning,
  doubtfulDebtsWithinDebtorsWarning,
  directorsLoanAlwaysLongTermWarning,
  ...LTD_DIRECTORS_LOAN_WARNINGS,
  loanInterestInAdministrativeExpensesWarning,
  ...LTD_FILING_WARNINGS,
  bankStatementDiffersWarning,
  controlAccountsAtZeroWarning,
  closingDebtorsWarning,
];

// ============================== the shared checks Ltd reads differently ==============================
// A Company book reaches four more journals than a sole trader's, and its
// sales and purchases straddle the year end for VAT. Each entry narrows
// one shared check's offenders; the shared consequence and helper stand.

export const LTD_SHARED_OFFENDERS = {
  // Bank, payroll and journal lines post to the bank, wage and balance
  // sheet accounts the chart lists under its other sections, not to the
  // sales and purchases tables the check reads.
  "book-accounts-in-chart": function (ctx, offenders) {
    return offenders.filter(function (line) {
      return line.sourceJournalID === "sales" || line.sourceJournalID === "purchases";
    });
  },
  // A line carrying a VAT period end is a straddling entry, dated outside
  // the year on purpose. book-ltd-straddling-line-has-vat-period is the rule
  // that judges it.
  "book-dates-in-period": function (ctx, offenders) {
    return offenders.filter(function (line) {
      return !line["diya-gl:vatPeriodEnd"];
    });
  },
};

export const LTD_PRODUCT_RULES = {
  checks: LTD_CHECK_SPECS,
  warnings: LTD_WARNINGS,
  sharedOffenders: LTD_SHARED_OFFENDERS,
  bookHelpers: LTD_BOOK_HELPERS,
};
