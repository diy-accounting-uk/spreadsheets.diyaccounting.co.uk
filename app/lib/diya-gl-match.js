// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-match.js — Matches between a bank line and what its money settles:
// a sale or purchase, a credit note refunded, or tax owed to or by HMRC. A
// bank line stores its match in diya-gl:settlesEntry (suggested or
// confirmed); this module reads those matches, works out what each thing a
// bank line can settle still has open, ranks what a bank line can settle
// with the reasons for each, and finds the book's saved rules
// (diya-gl:matchRules) a bank line meets. The edits that store a match or a
// rule are in diya-gl-edits.js. Nothing here reads or writes a file.
//
// Money in settles a sale, a supplier's credit note (the supplier's refund)
// or tax HMRC repays; money out settles a purchase, a customer's credit note
// (the refund to the customer) or tax paid to HMRC. The book holds tax three
// ways: a payroll line owes HMRC its income tax, National Insurance and loan
// deductions; a journal line on a tax account credits what is owed to HMRC
// or debits what HMRC owes; and a filed VAT return (diya-gl:filings) owes its
// box 5, or is owed it when box 5 is below zero. A match entry names a line
// by its entryNumber, or a filed VAT return by its periodEnd in vatReturn.

import { accountOfLongCode } from "./account-codes.js";
import { filingsOf } from "./diya-gl-filings.js";
import { takesOff } from "./line-direction.js";
import { subcontractorPaymentFigures } from "./cis-report.js";
import { isPosted } from "./posting-status.js";

export const MATCH_FIELD = "diya-gl:settlesEntry";
export const MATCH_RULES_FIELD = "diya-gl:matchRules";

const DAY_MS = 86400000;
// The days before a bank line that an invoice it pays can fall, and after:
// a customer pays an invoice well after it, and now and then a few days
// before it is dated.
const DAYS_BEFORE_PAYMENT = 400;
const DAYS_AFTER_PAYMENT = 31;
const SUGGESTION_LIMIT = 5;

// The words a name shares with too many others to say anything about who it
// is: the company suffixes and the joining words.
const COMMON_NAME_WORDS = new Set(["ltd", "limited", "plc", "llp", "co", "company", "the", "and", "of", "uk", "group", "services", "inc"]);

// The accounts that hold tax owed to or by HMRC, with the tax each holds.
export const TAX_ACCOUNTS = {
  [accountOfLongCode("ltd", "vat-liability")]: "VAT",
  [accountOfLongCode("ltd", "corporation-tax-liability")]: "Corporation Tax",
  [accountOfLongCode("ltd", "paye-and-ni-liability")]: "PAYE and National Insurance",
  [accountOfLongCode("ltd", "cis-liability")]: "CIS deductions",
};
// What a payroll line owes HMRC: the figures it credits to PAYE.
const PAYROLL_TAX_FIELDS = ["incomeTax", "employeeNI", "employerNI", "class1ANI", "studentLoan", "postgraduateLoan"];
const TAX_PAYEE = "HMRC";
const DIRECTION_RULE =
  "money in settles a sale, a supplier's credit note or a repayment from HMRC; money out settles a purchase, a customer's credit note or tax paid to HMRC";

export const pence = (amount) => Math.round((Number(amount) || 0) * 100);
const pounds = (p) => `£${(p / 100).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * Which way a bank line's money goes: a receipt (D) is money in, a payment
 * (C) money out.
 * @param {Object} bankLine
 * @returns {"in"|"out"}
 */
export function directionOf(bankLine) {
  return bankLine.debitCreditCode === "D" ? "in" : "out";
}

const isCancelled = (line) => line.postingStatus === "cancelled";
// A credit note takes money off what a customer owes or what is owed to a
// supplier, and a refund going the other way settles it.
export const isCreditNote = takesOff;

/**
 * The key a match entry settles: a line's entryNumber, or "vatReturn:" and a
 * filed VAT return's period end.
 * @param {{entryNumber?: string, vatReturn?: string}} entry
 * @returns {string}
 */
export const entryKey = (entry) => (entry.vatReturn !== undefined ? `vatReturn:${entry.vatReturn}` : entry.entryNumber);

const payrollTaxPence = (line) => PAYROLL_TAX_FIELDS.reduce((sum, field) => sum + pence(line[`diya-gl:${field}`]), 0);

// The cash a purchase line is paid in: a subcontractor is paid the invoice
// less the CIS deduction the contractor keeps back for HMRC.
function purchaseCashPence(line) {
  const isSubcontractor = line["diya-gl:cisDeduction"] !== undefined || line["diya-gl:cisRate"] !== undefined;
  if (!isSubcontractor) return pence(line.amount);
  return pence(line.amount) - Math.abs(subcontractorPaymentFigures(line).deducted);
}

// What one line owes and which way the money settling it goes, or null when
// no bank line settles it.
function settleableLine(line) {
  if (line.sourceJournalID === "bank" || line.entryNumber === undefined) return null;
  const base = { key: line.entryNumber, entryNumber: line.entryNumber, line, postingDate: line.postingDate };
  if (line.sourceJournalID === "sales" || line.sourceJournalID === "purchases") {
    const sale = line.sourceJournalID === "sales";
    const name = line.detailComment || "";
    const owedPence = sale ? pence(line.amount) : purchaseCashPence(line);
    if (isCreditNote(line)) return { ...base, kind: "refund", direction: sale ? "out" : "in", owedPence, what: "credit note", name };
    return {
      ...base,
      kind: sale ? "sale" : "purchase",
      direction: sale ? "in" : "out",
      owedPence,
      what: sale ? "sale" : "purchase",
      name,
    };
  }
  if (line.sourceJournalID === "payroll") {
    const owed = payrollTaxPence(line);
    if (owed <= 0) return null;
    return { ...base, kind: "tax", direction: "out", owedPence: owed, what: "payslip", name: TAX_PAYEE };
  }
  const tax = TAX_ACCOUNTS[line.accountMainID];
  if (!tax || (line.debitCreditCode !== "C" && line.debitCreditCode !== "D")) return null;
  const owedToHmrc = line.debitCreditCode === "C";
  return {
    ...base,
    kind: "tax",
    direction: owedToHmrc ? "out" : "in",
    owedPence: pence(line.amount),
    what: owedToHmrc ? `${tax} owed` : `${tax} repayment`,
    name: TAX_PAYEE,
  };
}

// What a filed VAT return owes: its box 5 paid to HMRC, or repaid by HMRC
// when box 5 is below zero.
function settleableVatReturn(filing) {
  const box5 = pence(filing.figures.box5);
  return {
    key: entryKey({ vatReturn: filing.periodEnd }),
    vatReturn: filing.periodEnd,
    postingDate: filing.periodEnd,
    kind: "tax",
    direction: box5 < 0 ? "in" : "out",
    owedPence: Math.abs(box5),
    what: "VAT return",
    name: TAX_PAYEE,
  };
}

/**
 * Everything a bank line can settle, keyed as entryKey keys a match entry:
 * each with its kind (sale, purchase, refund or tax), which way the money
 * settling it goes, what it owes in pence, and its line or the period end of
 * its filed VAT return (vatReturn). A payroll line owes HMRC its income tax,
 * National Insurance and loan deductions.
 * @param {Array} lines
 * @param {Object} [book] - parsed book.toml, for its filed VAT returns
 * @returns {Map<string, {key: string, kind: string, direction: "in"|"out", owedPence: number, line?: Object, entryNumber?: string, vatReturn?: string}>}
 */
export function settleables(lines, book) {
  const all = new Map();
  for (const line of lines) {
    const one = settleableLine(line);
    if (one) all.set(one.key, one);
  }
  for (const filing of book ? filingsOf(book) : []) {
    if (filing.kind !== "vat" || typeof filing.figures?.box5 !== "number" || pence(filing.figures.box5) === 0) continue;
    const one = settleableVatReturn(filing);
    all.set(one.key, one);
  }
  return all;
}

/**
 * The bank lines that carry no match, suggested or confirmed.
 * @param {Array} lines
 * @returns {Array}
 */
export function unmatchedBankLines(lines) {
  return lines.filter((line) => line.sourceJournalID === "bank" && !isCancelled(line) && line[MATCH_FIELD] === undefined);
}

// Whether a bank line's match settles anything: a suggested one, or one on a cancelled line, does not.
const isConfirmed = (line) => line[MATCH_FIELD]?.state === "confirmed" && !isCancelled(line);

/**
 * The pence each thing a bank line settles has had settled by confirmed
 * matches, keyed as entryKey keys a match entry (a line's entryNumber). A
 * suggested match settles nothing.
 * @param {Array} lines
 * @param {{except?: string}} [options] - a bank line's entryNumber whose own match is left out
 * @returns {Map<string, number>}
 */
export function settledPence(lines, { except } = {}) {
  const settled = new Map();
  for (const line of lines) {
    const match = line[MATCH_FIELD];
    if (!isConfirmed(line) || line.entryNumber === except) continue;
    for (const entry of match.entries) settled.set(entryKey(entry), (settled.get(entryKey(entry)) || 0) + pence(entry.amount));
  }
  return settled;
}

/**
 * Everything a bank line can settle that is still open (see settleables):
 * what it owes less what confirmed matches have settled, in pence.
 * @param {Array} lines
 * @param {{except?: string, book?: Object}} [options] - except: see settledPence; book: for its filed VAT returns
 * @returns {Array<{key: string, kind: string, direction: "in"|"out", openPence: number, line?: Object, entryNumber?: string, vatReturn?: string}>}
 */
export function openEntries(lines, { except, book } = {}) {
  const settled = settledPence(lines, { except });
  return [...settleables(lines, book).values()]
    .filter((one) => !one.line || !isCancelled(one.line))
    .map((one) => ({ ...one, openPence: one.owedPence - (settled.get(one.key) || 0) }))
    .filter((entry) => entry.openPence > 0);
}

// How a reason or a fault names one thing a bank line settles.
const labelOf = (one) =>
  one.vatReturn !== undefined ? `the VAT return to ${one.vatReturn}` : one.line.documentReference || one.entryNumber;
const describe = (one) => (one.vatReturn !== undefined ? `the VAT return to ${one.vatReturn}` : `${one.entryNumber} (${one.what})`);
const entryOf = (one, amountPence) =>
  one.vatReturn !== undefined
    ? { vatReturn: one.vatReturn, amount: amountPence / 100 }
    : { entryNumber: one.entryNumber, amount: amountPence / 100 };

function nameWords(text) {
  return new Set(
    String(text || "")
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((word) => word.length > 1 && !COMMON_NAME_WORDS.has(word)),
  );
}

const bankText = (line) => `${line.detailComment || ""} ${line.lineItemComment || ""} ${line.documentReference || ""}`;
const bankDescription = (line) => `${line.detailComment || ""} ${line.lineItemComment || ""}`;
const dayOf = (iso) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));

// Whether a reference stands in the bank's text as a word of its own: INV-1
// is not in "INV-12", and a reference of one or two characters says nothing.
function namesReference(text, reference) {
  const wanted = String(reference || "").toLowerCase();
  if (wanted.length < 3) return false;
  for (let at = text.indexOf(wanted); at !== -1; at = text.indexOf(wanted, at + 1)) {
    const isFree = (character) => character === undefined || !/[a-z0-9]/.test(character);
    if (isFree(text[at - 1]) && isFree(text[at + wanted.length])) return true;
  }
  return false;
}

// How strongly one open thing fits a bank line, with the reasons, and what
// ties it to the line beside the amount: its reference, its whole name, or
// the amount alone.
function fit(bankLine, candidate, bankWords, bankLower) {
  const reasons = [];
  let score = 0;
  let evidence = "amount";

  const name = candidate.name;
  const words = nameWords(name);
  const shared = [...words].filter((word) => bankWords.has(word));
  if (words.size > 0 && shared.length === words.size) {
    score += 30;
    evidence = "name";
    reasons.push(`The name ${name} is on the bank line.`);
  } else if (shared.length > 0) {
    score += 15;
    reasons.push(`Part of the name ${name} is on the bank line.`);
  }

  const reference = candidate.line?.documentReference;
  if (namesReference(bankLower, reference)) {
    score += 40;
    evidence = "reference";
    reasons.push(`The reference ${reference} is on the bank line.`);
  }

  const days = Math.round((dayOf(bankLine.postingDate) - dayOf(candidate.postingDate)) / DAY_MS);
  const what = candidate.vatReturn !== undefined ? "end of the VAT period" : candidate.what;
  if (days >= 0) {
    score += Math.max(0, 20 - Math.floor(days / 7));
    reasons.push(days === 0 ? `Paid the day of the ${what}.` : `Paid ${days} day${days === 1 ? "" : "s"} after the ${what}.`);
  } else {
    reasons.push(`Paid ${-days} day${days === -1 ? "" : "s"} before the ${what}.`);
  }
  return { score, reasons, days, evidence };
}

const CASH_ACCOUNT = accountOfLongCode("ltd", "cash-account");
const EVIDENCE = ["amount", "name", "reference"];

// A bank line that names the same thing for the same amount and says nothing
// of what it settles: the person may have entered the payment without a match.
function unmatchedPayment(lines, bankLine, candidate, target) {
  const payment = lines.find(
    (line) =>
      line !== bankLine &&
      line.sourceJournalID === "bank" &&
      isPosted(line) &&
      line[MATCH_FIELD] === undefined &&
      directionOf(line) === candidate.direction &&
      pence(line.amount) === target &&
      line.postingDate >= candidate.postingDate &&
      fit(line, candidate, nameWords(bankText(line)), bankText(line).toLowerCase()).evidence !== "amount",
  );
  return payment?.entryNumber;
}

// The evidence several entries share: the weakest one's.
const weakerEvidence = (group) => EVIDENCE[Math.min(...group.map((one) => EVIDENCE.indexOf(one.evidence)))];

/**
 * Rank what a bank line can settle, best first: the open things its money
 * goes the right way for (see settleables). A suggestion is one whose open
 * amount is the bank line's amount; two with the same name whose open
 * amounts add up to it; or the payslips of one payroll day whose PAYE and
 * National Insurance add up to it. Each carries a score and the reasons, one
 * plain sentence each. `evidence` says what ties it to the line beside the amount:
 * the settled line's "reference" or the whole "name" in the bank's text, or
 * the "amount" alone. `paidBy` is a bank line without a match that may have
 * paid it already. `ready` is true for the one suggestion the text names:
 * a caller may offer that one as the answer. Any other is a question that
 * the person answers by itself, because many customers owe one amount.
 * @param {Object} book - parsed book.toml, for its filed VAT returns and its rules (read by matchingRules)
 * @param {Array} lines - the book's lines.jsonl entries
 * @param {string} entryNumber - the bank line's entryNumber
 * @param {{limit?: number}} [options]
 * @returns {{entryNumber: string, suggestions: Array<{entries: Array<{entryNumber?: string, vatReturn?: string, amount: number}>, score: number, evidence: "reference"|"name"|"amount", ready: boolean, paidBy?: string, reasons: string[]}>, rules: Array}}
 */
export function suggestMatches(book, lines, entryNumber, { limit = SUGGESTION_LIMIT } = {}) {
  const bankLine = lines.find((line) => line.entryNumber === entryNumber);
  if (!bankLine) throw new Error(`No line carries entryNumber ${entryNumber}`);
  if (bankLine.sourceJournalID !== "bank")
    throw new Error(`${entryNumber} is not a bank line: only a bank line settles a sale, purchase, refund or tax`);

  const target = pence(bankLine.amount);
  const direction = directionOf(bankLine);
  const bankDay = dayOf(bankLine.postingDate);
  const bankWords = nameWords(bankText(bankLine));
  const bankLower = bankText(bankLine).toLowerCase();
  const candidates = openEntries(lines, { except: entryNumber, book }).filter((one) => {
    if (one.direction !== direction || !one.postingDate) return false;
    // What was paid in cash is settled, unless the line is on the cash account.
    if (one.line?.paymentMethod === "cash" && bankLine["diya-gl:bankAccountID"] !== CASH_ACCOUNT) return false;
    const days = (bankDay - dayOf(one.postingDate)) / DAY_MS;
    return days <= DAYS_BEFORE_PAYMENT && days >= -DAYS_AFTER_PAYMENT;
  });
  const fitted = candidates.map((candidate) => ({ candidate, ...fit(bankLine, candidate, bankWords, bankLower) }));

  const suggestions = [];
  for (const one of fitted) {
    if (one.candidate.openPence !== target) continue;
    const paidBy = one.evidence === "amount" ? undefined : unmatchedPayment(lines, bankLine, one.candidate, target);
    suggestions.push({
      entries: [entryOf(one.candidate, target)],
      ...(paidBy && { paidBy }),
      score: 50 + one.score,
      evidence: one.evidence,
      reasons: [`The amount, ${pounds(target)}, is what the ${one.candidate.what} has open.`, ...one.reasons],
      days: Math.abs(one.days),
    });
  }
  const byName = new Map();
  for (const one of fitted) {
    const name = [...nameWords(one.candidate.name)].sort().join(" ");
    if (!name) continue;
    byName.set(name, [...(byName.get(name) || []), one]);
  }
  for (const group of byName.values()) {
    for (let i = 0; i < group.length; i++) {
      for (let j = i + 1; j < group.length; j++) {
        const [a, b] = [group[i], group[j]];
        if (a.candidate.openPence + b.candidate.openPence !== target) continue;
        suggestions.push({
          entries: [a, b].map((one) => entryOf(one.candidate, one.candidate.openPence)),
          score: 40 + Math.min(a.score, b.score),
          evidence: weakerEvidence([a, b]),
          reasons: [
            `The amount, ${pounds(target)}, is what ${labelOf(a.candidate)} and ${labelOf(b.candidate)} have open together.`,
            ...a.reasons.filter((reason) => !reason.startsWith("Paid")),
          ],
          days: Math.max(Math.abs(a.days), Math.abs(b.days)),
        });
      }
    }
  }
  const byPayrollDay = new Map();
  for (const one of fitted) {
    if (one.candidate.line?.sourceJournalID !== "payroll") continue;
    byPayrollDay.set(one.candidate.postingDate, [...(byPayrollDay.get(one.candidate.postingDate) || []), one]);
  }
  for (const [day, unordered] of byPayrollDay) {
    const group = unordered.sort((a, b) => a.candidate.key.localeCompare(b.candidate.key));
    if (group.length < 3 || group.reduce((sum, one) => sum + one.candidate.openPence, 0) !== target) continue;
    suggestions.push({
      entries: group.map((one) => entryOf(one.candidate, one.candidate.openPence)),
      score: 50 + Math.min(...group.map((one) => one.score)),
      evidence: weakerEvidence(group),
      reasons: [
        `The amount, ${pounds(target)}, is the PAYE and National Insurance the ${group.length} payslips of ${day} have open.`,
        ...group[0].reasons,
      ],
      days: Math.abs(group[0].days),
    });
  }
  suggestions.sort((x, y) => y.score - x.score || x.days - y.days || entryKey(x.entries[0]).localeCompare(entryKey(y.entries[0])));
  // One that the bank's text names stands ready, unless the text fits
  // another as well: two invoices of one amount to one customer.
  const named = suggestions.filter((one) => one.evidence === "name").length;
  const referenced = suggestions.filter((one) => one.evidence === "reference").length;
  for (const one of suggestions) {
    one.ready =
      !one.paidBy && (one.evidence === "reference" ? referenced === 1 : one.evidence === "name" && referenced === 0 && named === 1);
  }
  return {
    entryNumber,
    suggestions: suggestions.slice(0, limit).map(({ days, ...suggestion }) => suggestion),
    rules: matchingRules(book, bankLine),
  };
}

/**
 * The book's saved rules a bank line meets: its description contains the
 * rule's text (without regard to case), and the money goes the rule's way.
 * @param {Object} book - parsed book.toml
 * @param {Object} bankLine
 * @returns {Array<{ruleID: string, costKind: string, accountMainID?: string, detailComment?: string, reason: string}>}
 */
export function matchingRules(book, bankLine) {
  const text = bankDescription(bankLine).toLowerCase();
  const direction = directionOf(bankLine);
  return (book?.[MATCH_RULES_FIELD] || [])
    .filter((rule) => (rule.direction === undefined || rule.direction === direction) && text.includes(rule.contains.toLowerCase()))
    .map((rule) => ({
      ruleID: rule.ruleID,
      costKind: rule.costKind,
      ...(rule.accountMainID !== undefined && { accountMainID: rule.accountMainID }),
      ...(rule.detailComment !== undefined && { detailComment: rule.detailComment }),
      reason: `The bank line says "${rule.contains}", and your rule ${rule.ruleID} makes that ${rule.costKind}.`,
    }));
}

/**
 * The faults in the stored matches of a book's lines: an entry that names
 * nothing a bank line settles, money going the wrong way for what it
 * settles, entries that do not add up to the bank line's amount, and
 * anything settled by confirmed matches beyond what it owes. Each is one
 * plain sentence, with the bank lines whose matches are in it.
 * @param {Array} lines
 * @param {Object} [book] - parsed book.toml, for its filed VAT returns
 * @returns {Array<{fault: string, bankLines: Array}>}
 */
export function findMatchFaults(lines, book) {
  const byEntry = new Map(lines.filter((line) => line.entryNumber !== undefined).map((line) => [line.entryNumber, line]));
  const all = settleables(lines, book);
  const found = [];
  for (const line of lines) {
    const match = line[MATCH_FIELD];
    if (!match) continue;
    const add = (fault) => found.push({ fault, bankLines: [line] });
    const direction = directionOf(line);
    for (const entry of match.entries) {
      const settled = all.get(entryKey(entry));
      if (settled) {
        if (settled.direction !== direction)
          add(`${line.entryNumber} is money ${direction} and settles ${describe(settled)}: ${DIRECTION_RULE}`);
      } else if (entry.vatReturn !== undefined) {
        add(`${line.entryNumber} settles the VAT return to ${entry.vatReturn}, which the book's filings do not record with a box 5`);
      } else if (!byEntry.has(entry.entryNumber)) {
        add(`${line.entryNumber} settles ${entry.entryNumber}, which no line carries`);
      } else {
        add(
          `${line.entryNumber} settles ${entry.entryNumber}, a ${byEntry.get(entry.entryNumber).sourceJournalID} line that owes nothing a bank line settles: a bank line settles a sale, a purchase, a credit note or tax owed to or by HMRC`,
        );
      }
    }
    const total = match.entries.reduce((sum, entry) => sum + pence(entry.amount), 0);
    if (total !== pence(line.amount)) {
      add(`${line.entryNumber}'s match settles ${pounds(total)} but the bank line is ${pounds(pence(line.amount))}`);
    }
  }
  for (const [key, settledAmount] of settledPence(lines)) {
    const one = all.get(key);
    if (one && settledAmount > one.owedPence) {
      const label =
        one.vatReturn !== undefined
          ? `The VAT return to ${one.vatReturn}`
          : one.line.sourceJournalID === "payroll"
            ? `${one.entryNumber}'s PAYE and National Insurance`
            : one.entryNumber;
      found.push({
        fault: `${label} is ${pounds(one.owedPence)} but confirmed matches settle ${pounds(settledAmount)} of it`,
        bankLines: lines.filter((line) => isConfirmed(line) && line[MATCH_FIELD].entries.some((entry) => entryKey(entry) === key)),
      });
    }
  }
  return found;
}

const day = (iso) =>
  new Date(`${String(iso).slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

/**
 * What a person does before a change that the match of a bank line stands in
 * the way of: which payment it is, what it settles and how the match comes off.
 * @param {Object} bankLine - a bank line that carries a match
 * @returns {string} a sentence
 */
export function takeItsMatchOffFirst(bankLine) {
  const settles = bankLine[MATCH_FIELD].entries.map((entry) => entry.entryNumber ?? `the VAT return to ${entry.vatReturn}`).join(", ");
  return `${bankLine.entryNumber}, the payment of ${pounds(pence(bankLine.amount))} on ${day(bankLine.postingDate)}, settles ${settles}: take its match off first (clearMatch), then make this change and match the payment again.`;
}

/**
 * The faults of findMatchFaults as sentences alone.
 * @param {Array} lines
 * @param {Object} [book] - parsed book.toml, for its filed VAT returns
 * @returns {string[]}
 */
export function matchFaults(lines, book) {
  return findMatchFaults(lines, book).map(({ fault }) => fault);
}
