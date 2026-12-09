// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-match.js — Matches between a bank line and the sales or purchase
// lines it settles. A bank line stores its match in diya-gl:settlesEntry
// (suggested or confirmed); this module reads those matches, works out what
// each sale and purchase still has open, ranks the lines a bank line can
// settle with the reasons for each, and finds the book's saved rules
// (diya-gl:matchRules) a bank line meets. The edits that store a match or a
// rule are in diya-gl-edits.js. Nothing here reads or writes a file.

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

export const pence = (amount) => Math.round((Number(amount) || 0) * 100);
const pounds = (p) => `£${(p / 100).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * The journal a bank line's money settles: a receipt settles sales, a payment
 * settles purchases.
 * @param {Object} bankLine
 * @returns {"sales"|"purchases"}
 */
export function settledJournalOf(bankLine) {
  return bankLine.debitCreditCode === "D" ? "sales" : "purchases";
}

const isCancelled = (line) => line.postingStatus === "cancelled";
// A credit note takes money off what a customer owes or what is owed to a
// supplier: no bank line settles it the way a receipt settles a sale.
export const isCreditNote = (line) => line.documentType === "credit-note";

/**
 * The bank lines that carry no match, suggested or confirmed.
 * @param {Array} lines
 * @returns {Array}
 */
export function unmatchedBankLines(lines) {
  return lines.filter((line) => line.sourceJournalID === "bank" && !isCancelled(line) && line[MATCH_FIELD] === undefined);
}

/**
 * The pence each sales or purchase line has had settled by confirmed matches,
 * keyed by its entryNumber. A suggested match settles nothing.
 * @param {Array} lines
 * @param {{except?: string}} [options] - a bank line's entryNumber whose own match is left out
 * @returns {Map<string, number>}
 */
export function settledPence(lines, { except } = {}) {
  const settled = new Map();
  for (const line of lines) {
    const match = line[MATCH_FIELD];
    if (!match || match.state !== "confirmed" || line.entryNumber === except || isCancelled(line)) continue;
    for (const entry of match.entries) settled.set(entry.entryNumber, (settled.get(entry.entryNumber) || 0) + pence(entry.amount));
  }
  return settled;
}

/**
 * Every sales and purchase line still open: its amount less what confirmed
 * matches have settled, in pence, with the line itself.
 * @param {Array} lines
 * @param {{except?: string}} [options] - see settledPence
 * @returns {Array<{line: Object, openPence: number}>}
 */
export function openEntries(lines, options = {}) {
  const settled = settledPence(lines, options);
  return lines
    .filter(
      (line) => (line.sourceJournalID === "sales" || line.sourceJournalID === "purchases") && !isCancelled(line) && !isCreditNote(line),
    )
    .map((line) => ({ line, openPence: pence(line.amount) - (settled.get(line.entryNumber) || 0) }))
    .filter((entry) => entry.openPence > 0);
}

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

// How strongly one open line fits a bank line, with the reasons.
function fit(bankLine, candidate, bankWords, bankLower) {
  const reasons = [];
  let score = 0;
  const { line } = candidate;

  const name = line.detailComment || "";
  const words = nameWords(name);
  const shared = [...words].filter((word) => bankWords.has(word));
  if (words.size > 0 && shared.length === words.size) {
    score += 30;
    reasons.push(`The name ${name} is on the bank line.`);
  } else if (shared.length > 0) {
    score += 15;
    reasons.push(`Part of the name ${name} is on the bank line.`);
  }

  const reference = line.documentReference;
  if (reference && bankLower.includes(reference.toLowerCase())) {
    score += 40;
    reasons.push(`The reference ${reference} is on the bank line.`);
  }

  const days = Math.round((dayOf(bankLine.postingDate) - dayOf(line.postingDate)) / DAY_MS);
  const what = line.sourceJournalID === "sales" ? "sale" : "purchase";
  if (days >= 0) {
    score += Math.max(0, 20 - Math.floor(days / 7));
    reasons.push(days === 0 ? `Paid the day of the ${what}.` : `Paid ${days} day${days === 1 ? "" : "s"} after the ${what}.`);
  } else {
    reasons.push(`Paid ${-days} day${days === -1 ? "" : "s"} before the ${what}.`);
  }
  return { score, reasons, days };
}

/**
 * Rank the sales or purchase lines a bank line can settle, best first. A
 * suggestion is one line whose open amount is the bank line's amount, or two
 * lines with the same name whose open amounts add up to it. Each carries a
 * score and the reasons, one plain sentence each.
 * @param {Object} book - parsed book.toml (its rules are read by matchingRules)
 * @param {Array} lines - the book's lines.jsonl entries
 * @param {string} entryNumber - the bank line's entryNumber
 * @param {{limit?: number}} [options]
 * @returns {{entryNumber: string, suggestions: Array<{entries: Array<{entryNumber: string, amount: number}>, score: number, reasons: string[]}>, rules: Array}}
 */
export function suggestMatches(book, lines, entryNumber, { limit = SUGGESTION_LIMIT } = {}) {
  const bankLine = lines.find((line) => line.entryNumber === entryNumber);
  if (!bankLine) throw new Error(`No line carries entryNumber ${entryNumber}`);
  if (bankLine.sourceJournalID !== "bank")
    throw new Error(`${entryNumber} is not a bank line: only a bank line settles a sale or purchase`);

  const target = pence(bankLine.amount);
  const journal = settledJournalOf(bankLine);
  const bankDay = dayOf(bankLine.postingDate);
  const bankWords = nameWords(bankText(bankLine));
  const bankLower = bankText(bankLine).toLowerCase();
  const candidates = openEntries(lines, { except: entryNumber }).filter(({ line }) => {
    if (line.sourceJournalID !== journal || !line.postingDate) return false;
    const days = (bankDay - dayOf(line.postingDate)) / DAY_MS;
    return days <= DAYS_BEFORE_PAYMENT && days >= -DAYS_AFTER_PAYMENT;
  });
  const fitted = candidates.map((candidate) => ({ candidate, ...fit(bankLine, candidate, bankWords, bankLower) }));

  const suggestions = [];
  for (const one of fitted) {
    if (one.candidate.openPence !== target) continue;
    suggestions.push({
      entries: [{ entryNumber: one.candidate.line.entryNumber, amount: target / 100 }],
      score: 50 + one.score,
      reasons: [`The amount, ${pounds(target)}, is what the ${journal === "sales" ? "sale" : "purchase"} has open.`, ...one.reasons],
      days: Math.abs(one.days),
    });
  }
  const byName = new Map();
  for (const one of fitted) {
    const name = [...nameWords(one.candidate.line.detailComment)].sort().join(" ");
    if (!name) continue;
    byName.set(name, [...(byName.get(name) || []), one]);
  }
  for (const group of byName.values()) {
    for (let i = 0; i < group.length; i++) {
      for (let j = i + 1; j < group.length; j++) {
        const [a, b] = [group[i], group[j]];
        if (a.candidate.openPence + b.candidate.openPence !== target) continue;
        suggestions.push({
          entries: [a, b].map((one) => ({ entryNumber: one.candidate.line.entryNumber, amount: one.candidate.openPence / 100 })),
          score: 40 + Math.min(a.score, b.score),
          reasons: [
            `The amount, ${pounds(target)}, is what ${a.candidate.line.documentReference || a.candidate.line.entryNumber} and ${b.candidate.line.documentReference || b.candidate.line.entryNumber} have open together.`,
            ...a.reasons.filter((reason) => !reason.startsWith("Paid")),
          ],
          days: Math.max(Math.abs(a.days), Math.abs(b.days)),
        });
      }
    }
  }
  suggestions.sort((x, y) => y.score - x.score || x.days - y.days || x.entries[0].entryNumber.localeCompare(y.entries[0].entryNumber));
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
  const direction = bankLine.debitCreditCode === "D" ? "in" : "out";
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
 * The faults in the stored matches of a book's lines: an entry that names no
 * sales or purchase line, a receipt settling a purchase or a payment a sale,
 * entries that do not add up to the bank line's amount, and a line settled
 * by confirmed matches beyond its own amount. Each is one plain sentence.
 * @param {Array} lines
 * @returns {string[]}
 */
export function matchFaults(lines) {
  const byEntry = new Map(lines.filter((line) => line.entryNumber !== undefined).map((line) => [line.entryNumber, line]));
  const faults = [];
  for (const line of lines) {
    const match = line[MATCH_FIELD];
    if (!match) continue;
    const journal = settledJournalOf(line);
    for (const entry of match.entries) {
      const settled = byEntry.get(entry.entryNumber);
      if (!settled) faults.push(`${line.entryNumber} settles ${entry.entryNumber}, which no line carries`);
      else if (isCreditNote(settled))
        faults.push(`${line.entryNumber} settles ${entry.entryNumber}, a credit note: a credit note is not paid`);
      else if (settled.sourceJournalID !== journal) {
        faults.push(
          `${line.entryNumber} is money ${journal === "sales" ? "in" : "out"} and settles ${entry.entryNumber}, a ${settled.sourceJournalID} line: money in settles sales, money out settles purchases`,
        );
      }
    }
    const total = match.entries.reduce((sum, entry) => sum + pence(entry.amount), 0);
    if (total !== pence(line.amount)) {
      faults.push(`${line.entryNumber}'s match settles ${pounds(total)} but the bank line is ${pounds(pence(line.amount))}`);
    }
  }
  const settled = settledPence(lines);
  for (const [entryNumber, settledAmount] of settled) {
    const line = byEntry.get(entryNumber);
    if (line && settledAmount > pence(line.amount)) {
      faults.push(`${entryNumber} is ${pounds(pence(line.amount))} but confirmed matches settle ${pounds(settledAmount)} of it`);
    }
  }
  return faults;
}
