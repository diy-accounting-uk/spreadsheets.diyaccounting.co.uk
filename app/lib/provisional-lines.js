// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// provisional-lines.js — the bank lines a book expects between its last
// statement and a day after it, so the bank balance can be seen before the
// next statement arrives. Three kinds, each read from the book itself:
// payments its history shows going out on the same day each month, Stripe
// and PayPal payouts at the cadence and average of the ones before, and the
// VAT, PAYE, Corporation Tax and a sole trader's Self Assessment payments
// on account due in the window. Each is a provisional
// line (postingStatus "provisional"), which no figure takes; the statement
// importer replaces it with the statement line that matches it.

import { accountOfLongCode } from "./account-codes.js";
import { trialBalance } from "./book-queries.js";
import { yearEndPostings } from "./posting-rules.js";
import { payeByTaxMonth } from "./paye-report.js";
import { derivesVatReturn, vatReturnFromResults, interfaceRows } from "./derivations/vat-return.js";
import { isPosted } from "./posting-status.js";
import { productOf } from "./product-workbook.js";
import { accountNameOf } from "./book-checks/account-names.js";
import { UnknownAccountError } from "./unknown-account.js";

export const PROVISIONAL = "provisional";
export const PROVISIONAL_FIELD = "diya-gl:provisional";

const TAX_BANK_CODES = new Set(["RP", "RV", "RT", "RC"]);
const PAYOUT_PROVIDERS = [
  ["Stripe", /stripe/i],
  ["PayPal", /paypal/i],
];
const MATCH_DAYS = 7;
const COMPANY_PRODUCT = "Company";
const CORPORATION_TAX = accountOfLongCode("ltd", "corporation-tax-liability");
const SA_SHEET = "Income Tax";
const SA_TOTAL_CELL = "E18";
const SA_DEDUCTED_CELL = "E12";
const SA_AT_SOURCE_LIMIT = 0.8;
const SA_PAYMENTS_ON_ACCOUNT_THRESHOLD = 100000;
const DAY_MS = 86400000;

const day = (value) => (value instanceof Date ? value.toISOString().slice(0, 10) : String(value ?? "").slice(0, 10));
const pence = (amount) => Math.round(Number(amount) * 100);
const pounds = (p) => `£${(Math.abs(p) / 100).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dayNumber = (iso) => Date.parse(`${iso}T00:00:00Z`) / DAY_MS;
const isoOfNumber = (n) => new Date(n * DAY_MS).toISOString().slice(0, 10);
const addDays = (iso, days) => isoOfNumber(dayNumber(iso) + days);
const daysInMonth = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate();

// The day in the month `offset` months after iso's, on `dayOfMonth` or the
// month's last day when it is shorter.
function monthDay(iso, offset, dayOfMonth) {
  const [y, m] = iso.split("-").map(Number);
  const index = y * 12 + (m - 1) + offset;
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  const d = Math.min(dayOfMonth, daysInMonth(year, month));
  return `${year}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}
const isMonthEnd = (iso) => {
  const [y, m, d] = iso.split("-").map(Number);
  return d === daysInMonth(y, m);
};
const ordinal = (n) => `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`;

const isProvisional = (line) => line.postingStatus === PROVISIONAL;
const onAccount = (line, bankAccountID) => line.sourceJournalID === "bank" && line["diya-gl:bankAccountID"] === bankAccountID;

/**
 * The day of the account's last statement: the latest of its bank lines
 * (not provisional or cancelled), its recorded statement balances and the
 * last day of each statement the import log holds for it.
 * @param {Object} book
 * @param {Array} lines
 * @param {string} bankAccountID
 * @returns {string|null} YYYY-MM-DD
 */
export function lastStatementDay(book, lines, bankAccountID) {
  const days = [
    ...lines
      .filter((line) => onAccount(line, bankAccountID) && !isProvisional(line) && line.postingStatus !== "cancelled")
      .map((line) => day(line.postingDate)),
    ...(book?.["diya-gl:statementBalances"]?.[bankAccountID] || []).map((entry) => day(entry.date)),
    ...(book?.["diya-gl:importLog"] || []).filter((entry) => entry.bankAccountID === bankAccountID).map((entry) => day(entry.toDate)),
  ];
  return days.length ? days.sort().at(-1) : null;
}

// Payments out on the account, by payee, that fell on the same day of each
// of at least their last three months in a row.
function recurringPayments(history, after, through) {
  const byPayee = new Map();
  for (const line of history) {
    if (line.debitCreditCode !== "C" || TAX_BANK_CODES.has(line["diya-gl:bankCode"]) || payoutProvider(line)) continue;
    const key = `${line.detailComment ?? ""}|${line["diya-gl:bankCode"] ?? ""}`;
    if (!byPayee.has(key)) byPayee.set(key, []);
    byPayee.get(key).push(line);
  }
  const made = [];
  for (const group of byPayee.values()) {
    if (group.length < 3) continue;
    const last3 = group.slice(-3);
    const days = last3.map((line) => day(line.postingDate));
    const monthEnds = days.every(isMonthEnd);
    const dayOfMonth = monthEnds ? 31 : Math.max(...days.map((iso) => Number(iso.slice(8))));
    const monthly = days.every((iso, i) => {
      if (i === 0) return true;
      const expected = monthDay(days[i - 1], 1, dayOfMonth);
      return Math.abs(dayNumber(iso) - dayNumber(expected)) <= 3 && iso.slice(0, 7) === expected.slice(0, 7);
    });
    if (!monthly) continue;
    const template = group.at(-1);
    const when = monthEnds ? "the last day" : `the ${ordinal(dayOfMonth)}`;
    const basis = `${template.detailComment} is paid ${pounds(pence(template.amount))} on ${when} of each month: the last on ${day(template.postingDate)}.`;
    for (let offset = 1; ; offset++) {
      const date = monthDay(day(template.postingDate), offset, dayOfMonth);
      if (date > through) break;
      if (date <= after) continue;
      made.push({
        template,
        date,
        amount: pence(template.amount),
        record: { kind: "recurring", basis, fromEntries: last3.map((line) => line.entryNumber) },
      });
    }
  }
  return made;
}

function payoutProvider(line) {
  if (line.debitCreditCode !== "D") return null;
  const text = `${line.detailComment ?? ""} ${line.lineItemComment ?? ""}`;
  return PAYOUT_PROVIDERS.find(([, pattern]) => pattern.test(text))?.[0] ?? null;
}

// Payouts in from each provider, at the median gap between the last ones
// and the average of the last four.
function payouts(history, after, through) {
  const made = [];
  for (const [provider] of PAYOUT_PROVIDERS) {
    const group = history.filter((line) => payoutProvider(line) === provider);
    if (group.length < 2) continue;
    const recent = group.slice(-6).map((line) => dayNumber(day(line.postingDate)));
    const gaps = recent
      .slice(1)
      .map((n, i) => n - recent[i])
      .sort((a, b) => a - b);
    const cadence = gaps[Math.floor((gaps.length - 1) / 2)];
    if (!(cadence > 0)) continue;
    const averaged = group.slice(-4);
    const amount = Math.round(averaged.reduce((total, line) => total + pence(line.amount), 0) / averaged.length);
    const template = group.at(-1);
    const record = {
      kind: "payout",
      basis: `${provider} pays out every ${cadence} days, ${pounds(amount)} on average over the last ${averaged.length}: the last on ${day(template.postingDate)}.`,
      fromEntries: averaged.map((line) => line.entryNumber),
    };
    for (let n = dayNumber(day(template.postingDate)) + cadence; isoOfNumber(n) <= through; n += cadence) {
      if (isoOfNumber(n) > after) made.push({ template, date: isoOfNumber(n), amount, record });
    }
  }
  return made;
}

function taxLine(date, amount, bankCode, lineItemComment, basis) {
  return {
    template: { "detailComment": "HMRC", lineItemComment, "debitCreditCode": "C", "diya-gl:bankCode": bankCode },
    date,
    amount,
    record: { kind: "tax", basis },
  };
}

// The month of each VAT quarter's end, modulo 3: from the stagger group the
// book states, else from the quarter its last VAT payment settled (a return
// is paid a month and seven days after the quarter ends).
function vatQuarterEndMonth(book, posted) {
  const group = book.documentInfo?.["diya-gl:vatStaggerGroup"] ?? book.tax?.vat?.staggerGroup;
  if (group) return group - 1;
  const last = posted
    .filter((line) => line.sourceJournalID === "bank" && line["diya-gl:bankCode"] === "RV" && line.debitCreditCode === "C")
    .map((line) => day(line.postingDate))
    .sort()
    .at(-1);
  if (!last) return null;
  return (((Number(last.slice(5, 7)) - 2) % 3) + 3) % 3;
}

// VAT from each return the book answers whose due day is in the window;
// Corporation Tax from the trial balance's liability at the year end with
// the year-end postings; PAYE from each tax month still unpaid.
function taxPayments(book, lines, posted, after, through, { taxData, results }) {
  const made = [];
  const inWindow = (date) => date > after && date <= through;
  const paidAfter = (code, since) =>
    posted
      .filter((line) => line.sourceJournalID === "bank" && line["diya-gl:bankCode"] === code && line.debitCreditCode === "C")
      .filter((line) => day(line.postingDate) > since)
      .reduce((total, line) => total + pence(line.amount), 0);

  const quarterEndMonth = vatQuarterEndMonth(book, posted);
  const registered = taxData && results && book.entityInformation?.["diya-gl:vatRegistered"] === true && quarterEndMonth !== null;
  const product = registered ? productOf(book) : null;
  if (registered && derivesVatReturn(product)) {
    for (const row of interfaceRows(results, product)) {
      if (!row.quarter || !row.periodEnd || Number(row.periodEnd.slice(5, 7)) % 3 !== quarterEndMonth) continue;
      let vat;
      try {
        vat = vatReturnFromResults(book, lines, taxData, results, { periodEnd: row.periodEnd });
      } catch {
        continue;
      }
      const due = pence(vat.boxes.box5) - paidAfter("RV", vat.periodEnd);
      if (!inWindow(vat.dueDate) || due <= 0) continue;
      made.push(
        taxLine(
          vat.dueDate,
          due,
          "RV",
          `VAT for the quarter to ${vat.periodEnd}`,
          `The VAT return for the quarter to ${vat.periodEnd} is due on ${vat.dueDate}: ${pounds(due)}.`,
        ),
      );
    }
  }

  const periodEnd = day(book.documentInfo?.periodCoveredEnd);
  if (taxData && book.entityInformation?.["diya-gl:product"] === COMPANY_PRODUCT && periodEnd) {
    const ctDue = addDays(monthDay(periodEnd, 9, isMonthEnd(periodEnd) ? 31 : Number(periodEnd.slice(8))), 1);
    if (inWindow(ctDue)) {
      const balance = trialBalance(book, posted, { to: periodEnd, yearEndPostings: yearEndPostings(book, posted, taxData) });
      const row = balance.accounts.find((account) => account.account === CORPORATION_TAX);
      const due = (row ? pence(row.credit) - pence(row.debit) : 0) - paidAfter("RT", periodEnd);
      if (due > 0) {
        made.push(
          taxLine(
            ctDue,
            due,
            "RT",
            `Corporation Tax for the year to ${periodEnd}`,
            `The Corporation Tax for the year to ${periodEnd} is due on ${ctDue}: ${pounds(due)}.`,
          ),
        );
      }
    }
  }

  for (const month of payeByTaxMonth(book, posted).months) {
    const due = pence(month.due) - pence(month.paid);
    if (!inWindow(month.dueDay) || due <= 0) continue;
    const monthEnd = monthDay(`${month.taxMonth}-05`, 1, 5);
    made.push(
      taxLine(
        month.dueDay,
        due,
        "RP",
        `PAYE for the tax month to ${monthEnd}`,
        `The PAYE for the tax month to ${monthEnd} is due on ${month.dueDay}: ${pounds(due)}.`,
      ),
    );
  }

  made.push(...selfAssessmentPayments(book, results, inWindow));
  return made;
}

// The tax year a sole trader's book falls in, by the year its 5 April ends.
function taxYearEndYear(periodEnd) {
  const year = Number(periodEnd.slice(0, 4));
  return periodEnd.slice(5) <= "04-05" ? year : year + 1;
}
const taxYearName = (endYear) => `${endYear - 1}-${String(endYear).slice(2)}`;

// A sole trader's payments on account towards the next tax year, each half of
// what Self Assessment collects for the book's own year (Income Tax and
// Class 4, less the CIS deducted), due on 31 January and 31 July after that
// year ends; none when that is under £1,000, or when more than 80% of the
// year's tax was deducted at source. Paid from the business as drawings (DL).
function selfAssessmentPayments(book, results, inWindow) {
  const structure = book.entityInformation?.["diya-gl:businessStructure"];
  if (book.entityInformation?.["diya-gl:product"] === COMPANY_PRODUCT || structure === "partnership" || structure === "llp") return [];
  const liability = pence(results?.[SA_SHEET]?.[SA_TOTAL_CELL]);
  const periodEnd = day(book.documentInfo?.periodCoveredEnd);
  const deducted = -Math.min(0, pence(results?.[SA_SHEET]?.[SA_DEDUCTED_CELL] ?? 0));
  if (!(liability >= SA_PAYMENTS_ON_ACCOUNT_THRESHOLD) || !periodEnd) return [];
  if (deducted > SA_AT_SOURCE_LIMIT * (liability + deducted)) return [];
  const endYear = taxYearEndYear(periodEnd);
  const owed = taxYearName(endYear);
  const next = taxYearName(endYear + 1);
  const half = Math.round(liability / 2);
  return [
    [`${endYear + 1}-01-31`, "first"],
    [`${endYear + 1}-07-31`, "second"],
  ]
    .filter(([due]) => inWindow(due))
    .map(([due, which]) =>
      taxLine(
        due,
        half,
        "DL",
        `Self Assessment: ${which} payment on account for ${next}`,
        `The ${which} payment on account for ${next} is due on ${due}: ${pounds(half)}, half the ${pounds(liability)} Self Assessment collects for ${owed}. A balancing payment for ${owed} is not known to the book.`,
      ),
    );
}

function nextEntryNumber(lines) {
  let highest = 0;
  let width = 4;
  for (const line of lines) {
    const match = String(line.entryNumber ?? "").match(/^TXN-(\d+)$/);
    if (match) {
      highest = Math.max(highest, Number(match[1]));
      width = Math.max(width, match[1].length);
    }
  }
  return (offset) => `TXN-${String(highest + 1 + offset).padStart(width, "0")}`;
}

/**
 * The provisional lines for one bank account from the day after its last
 * statement through a later day: each monthly payment out, each Stripe and
 * PayPal payout, each tax month's PAYE still unpaid, and with the tax data
 * and the calculated results, each VAT return, the Corporation Tax due and a sole trader's Self Assessment payments on account. The account's earlier provisional lines are dropped from
 * `bookLines` and these take their place.
 * @param {Object} book
 * @param {Array} lines
 * @param {{bankAccountID: string, after?: string, through?: string, taxData?: Object, results?: Object}} options
 *   after defaults to lastStatementDay; through to a month after it
 * @returns {{bankAccountID: string, from: string, through: string, lines: Array, bookLines: Array}}
 */
export function provisionalLines(book, lines, options) {
  const { bankAccountID } = options || {};
  if (!Object.keys(book?.accounts?.bank || {}).includes(bankAccountID)) {
    throw new UnknownAccountError(book, [bankAccountID], {
      lead: `provisionalLines expects a bankAccountID declared in the book's own chart, got "${bankAccountID}".`,
    });
  }
  const after = options.after || lastStatementDay(book, lines, bankAccountID);
  if (!after) throw new Error(`Account ${accountNameOf(book, bankAccountID)} has no statement yet to expect lines after`);
  const through = options.through || monthDay(after, 1, isMonthEnd(after) ? 31 : Number(after.slice(8)));
  const kept = lines.filter((line) => !(isProvisional(line) && onAccount(line, bankAccountID)));
  const posted = kept.filter(isPosted);
  const history = posted
    .filter((line) => onAccount(line, bankAccountID) && day(line.postingDate) <= after)
    .sort((a, b) => (day(a.postingDate) < day(b.postingDate) ? -1 : day(a.postingDate) > day(b.postingDate) ? 1 : 0));
  const firstSeen = new Map();
  history.forEach((line, index) => {
    const key = line.detailComment ?? "";
    if (!firstSeen.has(key)) firstSeen.set(key, index);
  });
  const byDate = (a, b) =>
    a.date < b.date
      ? -1
      : a.date > b.date
        ? 1
        : (firstSeen.get(a.template.detailComment) ?? 0) - (firstSeen.get(b.template.detailComment) ?? 0);

  const expected = [
    ...recurringPayments(history, after, through).sort(byDate),
    ...payouts(history, after, through).sort(byDate),
    ...taxPayments(book, kept, posted, after, through, options).sort(byDate),
  ];
  const numberOf = nextEntryNumber(lines);
  const made = expected.map(({ template, date, amount, record }, index) => {
    const entryNumber = numberOf(index);
    const moneyIn = template.debitCreditCode === "D";
    return {
      entryNumber,
      "sourceJournalID": "bank",
      "postingDate": date,
      "accountMainID": bankAccountID,
      "debitCreditCode": moneyIn ? "D" : "C",
      "amount": amount / 100,
      "documentType": "other",
      "documentReference": `PRV-${date}-${entryNumber}`,
      ...(template.detailComment !== undefined && { detailComment: template.detailComment }),
      ...(template.lineItemComment !== undefined && { lineItemComment: template.lineItemComment }),
      "taxCode": "OS",
      "taxRate": 0,
      "postingStatus": PROVISIONAL,
      "diya-gl:bankCode": template["diya-gl:bankCode"] ?? (moneyIn ? "DR" : "CR"),
      "diya-gl:bankAccountID": bankAccountID,
      [PROVISIONAL_FIELD]: record,
    };
  });
  return { bankAccountID, from: addDays(after, 1), through, lines: made, bookLines: [...kept, ...made] };
}

/**
 * Which provisional line on the account each statement row stands for: the
 * same direction, within a week, and the same amount or the same name, the
 * same amount first and then the nearest day. Each provisional line answers
 * for one row.
 * @param {Array} rows - statement rows, amounts in pence signed by direction
 * @param {Array} lines
 * @param {string} bankAccountID
 * @returns {Array<{row: number, entryNumber: string, reason: string}>}
 */
export function matchProvisional(rows, lines, bankAccountID) {
  const open = lines.filter((line) => isProvisional(line) && onAccount(line, bankAccountID));
  const used = new Set();
  const matched = [];
  rows.forEach((row, index) => {
    const direction = row.amount >= 0 ? "D" : "C";
    const near = open.filter(
      (line) =>
        !used.has(line) &&
        line.debitCreditCode === direction &&
        Math.abs(dayNumber(day(line.postingDate)) - dayNumber(row.date)) <= MATCH_DAYS,
    );
    const distance = (line) => Math.abs(dayNumber(day(line.postingDate)) - dayNumber(row.date));
    const nearest = (some) => some.sort((a, b) => distance(a) - distance(b))[0];
    const byAmount = nearest(near.filter((line) => pence(line.amount) === Math.abs(row.amount)));
    const named = (line) => {
      const a = String(line.detailComment ?? "").toLowerCase();
      const b = String(row.description ?? "").toLowerCase();
      return a.length > 0 && b.length > 0 && (b.includes(a) || a.includes(b));
    };
    const byName = byAmount ? undefined : nearest(near.filter(named));
    const line = byAmount || byName;
    if (!line) return;
    used.add(line);
    const direction_ = direction === "D" ? "in" : "out";
    matched.push({
      row: index,
      entryNumber: line.entryNumber,
      reason: byAmount
        ? `The provisional ${line.entryNumber} expected ${pounds(pence(line.amount))} ${direction_} on ${day(line.postingDate)}; the statement line is ${pounds(Math.abs(row.amount))} ${direction_} on ${row.date}.`
        : `The provisional ${line.entryNumber} expected ${line.detailComment} on ${day(line.postingDate)}; the statement line names them on ${row.date}.`,
    });
  });
  return matched;
}
