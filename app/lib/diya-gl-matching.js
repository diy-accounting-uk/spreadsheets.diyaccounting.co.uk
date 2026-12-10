// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-matching.js — Matching over a whole book, and a suggested label for
// each bank line nobody has labelled yet. matchLines pairs each unmatched bank
// line with the sale or purchase it pays (diya-gl-match.js ranks them), pairs
// a payout or transfer leaving one of the book's bank accounts with the same
// money arriving in another, and finds lines entered twice. suggestLabels
// gives an imported bank line its bank code, name, account and cost kind:
// from the book's saved rules (diya-gl:matchRules) first, then from the bank
// lines the book already holds. learnRules turns what the book's confirmed
// matches agree on into saved rules, so the next run on this computer or on
// the server reads them. Every answer is worked out from the book alone, in
// a fixed order, so two runs over one book give the same answer.

import { MATCH_FIELD, MATCH_RULES_FIELD, pence, suggestMatches, matchingRules } from "./diya-gl-match.js";
import { COST_KINDS } from "./diya-gl-cost-kinds.js";
import { setMatch, setMatchRule } from "./diya-gl-edits.js";
import { BANK_ACCOUNT_FILES, BANK_TRANSFER_CODES } from "./ltd-layout.js";

const DAY_MS = 86400000;
// The days a transfer can take to arrive in the other account: a Stripe or
// PayPal payout reaches the bank in two to five working days.
const TRANSFER_DAYS = 7;
// The days apart two copies of one line can be dated: a statement read
// twice can give one payment its transaction day and its cleared day.
const DUPLICATE_DAYS = 3;
// The lowest confidence a suggestion is stored at.
export const STORE_CONFIDENCE = 0.7;
// How many confirmed payments to one supplier have to agree before their
// shared word becomes a saved rule.
const RULE_EVIDENCE = 2;
// The codes an imported bank line carries until someone labels it.
const UNLABELLED_CODES = new Set(["DR", "CR"]);
const TRANSFER_CODES = new Set(Object.values(BANK_TRANSFER_CODES));
const CONTRA_CODE = "X";
const COMMON_WORDS = new Set([
  "ltd",
  "limited",
  "plc",
  "llp",
  "co",
  "company",
  "the",
  "and",
  "of",
  "uk",
  "gb",
  "group",
  "services",
  "inc",
  "payment",
  "payments",
  "card",
  "ref",
  "dd",
  "so",
  "bgc",
  "fpi",
  "fpo",
  "tfr",
]);

// A provisional line stands for money the book expects, so nothing matches it.
const isCancelled = (line) => line.postingStatus === "cancelled" || line.postingStatus === "provisional";
const isProposed = (line) => line.postingStatus === "proposed";
const isBank = (line) => line.sourceJournalID === "bank" && !isCancelled(line);
const day = (value) => (value instanceof Date ? value.toISOString() : String(value ?? "")).slice(0, 10);
const dayNumber = (value) => Date.parse(`${day(value)}T00:00:00Z`) / DAY_MS;
const accountOf = (line) => line["diya-gl:bankAccountID"] || line.accountMainID;
const codeOf = (line) => line["diya-gl:bankCode"];
const round2 = (value) => Math.round(value * 100) / 100;
const pounds = (p) => `£${(p / 100).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const text = (line) => `${line.detailComment || ""} ${line.lineItemComment || ""}`;

function words(value) {
  return [
    ...new Set(
      String(value || "")
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((word) => word.length > 1 && !/^\d+$/.test(word) && !COMMON_WORDS.has(word)),
    ),
  ].sort();
}

// The share of two word lists they have in common: 1 for the same words.
function likeness(a, b) {
  if (a.length === 0 || b.length === 0) return a.length === b.length ? 1 : 0;
  const shared = a.filter((word) => b.includes(word)).length;
  return shared / new Set([...a, ...b]).size;
}

const byDateThenEntry = (a, b) =>
  day(a.postingDate).localeCompare(day(b.postingDate)) || String(a.entryNumber).localeCompare(String(b.entryNumber));

/**
 * The bank code a transfer to or from a bank account carries on the other
 * side: the letter of that account's workbook, or X for an account the
 * workbooks have no column for (a Stripe or PayPal balance).
 * @param {string} accountID
 * @returns {string}
 */
export function transferCodeOf(accountID) {
  return BANK_TRANSFER_CODES[BANK_ACCOUNT_FILES[accountID]] || CONTRA_CODE;
}

function selected(lines, entryNumbers) {
  if (entryNumbers === undefined) return null;
  if (!Array.isArray(entryNumbers) || entryNumbers.some((one) => typeof one !== "string")) {
    throw new Error("entryNumbers is a list of entry numbers");
  }
  const known = new Set(lines.map((line) => line.entryNumber));
  const missing = entryNumbers.filter((one) => !known.has(one));
  if (missing.length > 0) throw new Error(`No line carries entryNumber ${missing.join(", ")}`);
  return new Set(entryNumbers);
}

// ── Payments to the sales and purchases they settle ─────────────────────

// A line that is one side of a transfer pays no sale or purchase, so it never
// takes one from a line that does.
function paymentMatches(book, lines, chosen, inTransfer) {
  const candidates = lines
    .filter((line) => isBank(line) && line[MATCH_FIELD] === undefined && UNLABELLED_CODES.has(codeOf(line)))
    .filter((line) => !inTransfer.has(line.entryNumber))
    .filter((line) => !chosen || chosen.has(line.entryNumber))
    .sort(byDateThenEntry);
  const ranked = [];
  for (const line of candidates) {
    const { suggestions } = suggestMatches(book, lines, line.entryNumber, { limit: 2 });
    const [best, next] = suggestions;
    if (!best) continue;
    const clear = !next || next.score < best.score;
    const confidence = round2(Math.min(1, best.score / 120) * (clear ? 1 : 0.6));
    ranked.push({
      entryNumber: line.entryNumber,
      entries: best.entries,
      score: best.score,
      confidence,
      reasons: clear ? best.reasons : [...best.reasons, "Another line fits as well, so check which one this pays."],
    });
  }
  // One sale or purchase is given to the bank line it fits best.
  ranked.sort((a, b) => b.score - a.score || String(a.entryNumber).localeCompare(String(b.entryNumber)));
  const taken = new Set();
  const payments = [];
  for (const match of ranked) {
    if (match.entries.some((entry) => taken.has(entry.entryNumber))) continue;
    for (const entry of match.entries) taken.add(entry.entryNumber);
    payments.push(match);
  }
  return payments.sort((a, b) => String(a.entryNumber).localeCompare(String(b.entryNumber)));
}

// ── Transfers and payouts between the book's own accounts ───────────────

function transferMatches(lines, chosen) {
  const open = lines.filter((line) => isBank(line) && line[MATCH_FIELD] === undefined && UNLABELLED_CODES.has(codeOf(line)));
  const outs = open.filter((line) => line.debitCreditCode === "C").sort(byDateThenEntry);
  const ins = open.filter((line) => line.debitCreditCode === "D");
  const pairs = [];
  for (const out of outs) {
    for (const arrival of ins) {
      if (accountOf(arrival) === accountOf(out) || pence(arrival.amount) !== pence(out.amount)) continue;
      // A pair the book already held is labelled already; one side comes from an import.
      if (!isProposed(out) && !isProposed(arrival)) continue;
      if (chosen && !chosen.has(out.entryNumber) && !chosen.has(arrival.entryNumber)) continue;
      const days = dayNumber(arrival.postingDate) - dayNumber(out.postingDate);
      if (days < 0 || days > TRANSFER_DAYS) continue;
      pairs.push({ out, arrival, days });
    }
  }
  pairs.sort((a, b) => a.days - b.days || byDateThenEntry(a.out, b.out) || byDateThenEntry(a.arrival, b.arrival));
  const used = new Set();
  const transfers = [];
  for (const { out, arrival, days } of pairs) {
    if (used.has(out.entryNumber) || used.has(arrival.entryNumber)) continue;
    used.add(out.entryNumber);
    used.add(arrival.entryNumber);
    const named = /payout|transfer|tfr|stripe|paypal/i.test(`${text(out)} ${text(arrival)}`);
    const confidence = round2(Math.max(0.5, (named ? 0.95 : 0.8) - 0.05 * days));
    transfers.push({
      out: out.entryNumber,
      in: arrival.entryNumber,
      amount: pence(out.amount) / 100,
      days,
      confidence,
      bankCodes: { out: transferCodeOf(accountOf(arrival)), in: transferCodeOf(accountOf(out)) },
      reasons: [
        `${pounds(pence(out.amount))} leaves account ${accountOf(out)} on ${day(out.postingDate)} and arrives in account ${accountOf(arrival)} ${days === 0 ? "the same day" : `${days} day${days === 1 ? "" : "s"} later`}.`,
        ...(named ? ["The bank lines call it a payout or a transfer."] : []),
      ],
    });
  }
  return transfers.sort((a, b) => String(a.out).localeCompare(String(b.out)));
}

// ── Lines entered twice ─────────────────────────────────────────────────

function duplicateLines(lines, chosen) {
  const live = lines.filter((line) => !isCancelled(line) && line.entryNumber !== undefined);
  const firstOf = new Map();
  for (const line of live) if (!firstOf.has(line.entryNumber)) firstOf.set(line.entryNumber, line);
  const entries = [...firstOf.values()].sort(byDateThenEntry);
  const found = [];
  for (let i = 0; i < entries.length; i++) {
    const a = entries[i];
    for (let j = i + 1; j < entries.length; j++) {
      const b = entries[j];
      const days = dayNumber(b.postingDate) - dayNumber(a.postingDate);
      if (days > DUPLICATE_DAYS) break;
      if (chosen && !chosen.has(a.entryNumber) && !chosen.has(b.entryNumber)) continue;
      if (a.sourceJournalID !== b.sourceJournalID || accountOf(a) !== accountOf(b)) continue;
      if (pence(a.amount) !== pence(b.amount) || a.debitCreditCode !== b.debitCreditCode) continue;
      const alike = likeness(words(text(a)), words(text(b)));
      if (alike < 0.5) continue;
      const confidence = round2(Math.max(0.5, 0.95 - 0.1 * days - 0.3 * (1 - alike)));
      found.push({
        entryNumbers: [a.entryNumber, b.entryNumber],
        confidence,
        reasons: [
          `Both are ${pounds(pence(a.amount))} in the ${a.sourceJournalID} journal on account ${accountOf(a)}, ${days === 0 ? "on the same day" : `${days} day${days === 1 ? "" : "s"} apart`}.`,
          alike === 1 ? "They name the same thing." : "They name nearly the same thing.",
          ...(isProposed(b) && !isProposed(a)
            ? [`${b.entryNumber} came from an import and ${a.entryNumber} was already in the book.`]
            : []),
        ],
      });
    }
  }
  return found;
}

/**
 * Match the book's lines: each unmatched bank line with the sale or purchase
 * it pays, each payout or transfer that leaves one of the book's bank
 * accounts with the same money arriving in another, and the lines that look
 * entered twice. Each match carries a confidence from 0 to 1 and its reasons,
 * one plain sentence each. With store, the payments and transfers at or above
 * STORE_CONFIDENCE are written into the lines: a payment as a suggested match
 * (diya-gl:settlesEntry) for the person to confirm, a transfer as the bank
 * code of the account on the other side. Duplicates are only reported.
 *
 * @param {Object} book - parsed book.toml
 * @param {Array} lines - the book's lines.jsonl entries
 * @param {{entryNumbers?: string[], store?: boolean}} [options] - entryNumbers keeps the
 *   matches that involve those lines
 * @returns {{payments: Array, transfers: Array, duplicates: Array, stored: number, lines?: Array}}
 */
export function matchLines(book, lines, { entryNumbers, store = false } = {}) {
  const chosen = selected(lines, entryNumbers);
  const transfers = transferMatches(lines, chosen);
  const inTransfer = new Set(transfers.flatMap((one) => [one.out, one.in]));
  const payments = paymentMatches(book, lines, chosen, inTransfer);
  const duplicates = duplicateLines(lines, chosen);
  const result = { payments, transfers, duplicates, stored: 0 };
  if (!store) return result;

  let next = lines;
  for (const payment of payments) {
    if (payment.confidence < STORE_CONFIDENCE) continue;
    next = setMatch(book, next, {
      entryNumber: payment.entryNumber,
      entries: payment.entries,
      state: "suggested",
      reasons: payment.reasons,
    });
    result.stored += 1;
  }
  const codes = new Map();
  for (const transfer of transfers) {
    if (transfer.confidence < STORE_CONFIDENCE) continue;
    codes.set(transfer.out, transfer.bankCodes.out);
    codes.set(transfer.in, transfer.bankCodes.in);
    result.stored += 1;
  }
  next = next.map((line) =>
    codes.has(line.entryNumber) && isBank(line) ? { ...line, "diya-gl:bankCode": codes.get(line.entryNumber) } : line,
  );
  return { ...result, lines: next };
}

// ── Labels ──────────────────────────────────────────────────────────────

// What a bank line the book already holds says about a line like it: its
// bank code, its name, and the account and cost kind of what it settled.
function labelOf(book, line, byEntry) {
  const settled =
    line[MATCH_FIELD]?.state === "confirmed"
      ? line[MATCH_FIELD].entries.map((entry) => byEntry.get(entry.entryNumber)).filter(Boolean)
      : [];
  const accounts = [...new Set(settled.map((one) => one.accountMainID))];
  const accountMainID = accounts.length === 1 ? accounts[0] : undefined;
  const kinds = (book?.[MATCH_RULES_FIELD] || []).filter((rule) => accountMainID !== undefined && rule.accountMainID === accountMainID);
  return {
    bankCode: codeOf(line),
    ...(line.detailComment && { detailComment: line.detailComment }),
    ...(accountMainID !== undefined && { accountMainID }),
    ...(kinds.length > 0 && { costKind: kinds[0].costKind }),
  };
}

const labelKey = (label) => JSON.stringify([label.bankCode, label.detailComment ?? "", label.accountMainID ?? "", label.costKind ?? ""]);

function historyLabel(book, line, history, byEntry) {
  const own = words(text(line));
  if (own.length === 0) return null;
  const direction = line.debitCreditCode;
  const near = history
    .filter((one) => one.debitCreditCode === direction)
    .map((one) => ({ one, alike: likeness(own, words(text(one))) }))
    .filter(({ alike }) => alike >= 0.5);
  if (near.length === 0) return null;
  const votes = new Map();
  for (const { one, alike } of near) {
    const label = labelOf(book, one, byEntry);
    const key = labelKey(label);
    const vote = votes.get(key) || { label, weight: 0, count: 0, examples: [] };
    vote.weight += alike;
    vote.count += 1;
    vote.examples.push(one.entryNumber);
    votes.set(key, vote);
  }
  const total = near.reduce((sum, { alike }) => sum + alike, 0);
  const [best] = [...votes.values()].sort((a, b) => b.weight - a.weight || labelKey(a.label).localeCompare(labelKey(b.label)));
  const agreement = best.weight / total;
  const evidence = Math.min(1, best.count / 3);
  return {
    label: best.label,
    confidence: round2(agreement * (0.6 + 0.4 * evidence) * (best.weight / best.count)),
    from: "history",
    reasons: [
      `${best.count} bank line${best.count === 1 ? "" : "s"} like this one ${best.count === 1 ? "is" : "are"} labelled this way (${best.examples.slice(0, 3).join(", ")}).`,
      ...(votes.size > 1
        ? [
            `${near.length - best.count} other line${near.length - best.count === 1 ? "" : "s"} like it ${near.length - best.count === 1 ? "is" : "are"} labelled differently.`,
          ]
        : []),
    ],
  };
}

function ruleLabel(book, line) {
  const [rule, ...others] = matchingRules(book, line);
  if (!rule) return null;
  return {
    label: {
      bankCode: codeOf(line),
      ...(rule.detailComment !== undefined && { detailComment: rule.detailComment }),
      ...(rule.accountMainID !== undefined && { accountMainID: rule.accountMainID }),
      costKind: rule.costKind,
    },
    confidence: others.length === 0 ? 1 : 0.8,
    from: "rule",
    ruleID: rule.ruleID,
    reasons: [rule.reason, ...(others.length > 0 ? [`Your rules ${others.map((one) => one.ruleID).join(", ")} also apply to it.`] : [])],
  };
}

/**
 * A suggested label for each bank line nobody has labelled: one an import
 * proposed that carries no match and still has the code an import gives
 * (DR or CR). A label is the line's bank code, the customer or supplier
 * name, and where it can tell, the account and the cost kind. A saved rule
 * the line meets gives the label first; otherwise the bank lines the book
 * already holds that read like this one vote, and the confidence is how far
 * they agree and how many there are. A line nothing in the book reads like
 * gets no label.
 *
 * @param {Object} book - parsed book.toml
 * @param {Array} lines - the book's lines.jsonl entries
 * @param {{entryNumbers?: string[]}} [options] - entryNumbers names the bank lines to label
 * @returns {{labels: Array<{entryNumber: string, label: Object, confidence: number, from: string, reasons: string[]}>, unlabelled: string[]}}
 */
export function suggestLabels(book, lines, { entryNumbers } = {}) {
  const chosen = selected(lines, entryNumbers);
  const targets = lines
    .filter((line) => isBank(line))
    .filter((line) =>
      chosen ? chosen.has(line.entryNumber) : isProposed(line) && line[MATCH_FIELD] === undefined && UNLABELLED_CODES.has(codeOf(line)),
    )
    .sort(byDateThenEntry);
  const targetSet = new Set(targets.map((line) => line.entryNumber));
  const history = lines.filter(
    (line) => isBank(line) && !isProposed(line) && !targetSet.has(line.entryNumber) && codeOf(line) !== undefined,
  );
  const byEntry = new Map(lines.map((line) => [line.entryNumber, line]));
  const labels = [];
  const unlabelled = [];
  for (const line of targets) {
    const found = ruleLabel(book, line) || historyLabel(book, line, history, byEntry);
    if (found) labels.push({ entryNumber: line.entryNumber, ...found });
    else unlabelled.push(line.entryNumber);
  }
  return { labels, unlabelled };
}

// ── Rules learned from confirmed matches ────────────────────────────────

/**
 * The rules the book's confirmed payments agree on: where at least two bank
 * lines paying one supplier share a word that no other supplier's payments
 * carry, and everything they settled posts to one account, that word becomes
 * a rule giving the supplier's name and account. A rule's cost kind is the
 * one a saved rule on that account already names, else "Something else". A
 * word a saved rule already looks for is left alone. With save, the rules go
 * into the book's saved rules (diya-gl:matchRules).
 *
 * @param {Object} book - parsed book.toml
 * @param {Array} lines - the book's lines.jsonl entries
 * @param {{save?: boolean}} [options]
 * @returns {{rules: Array, book?: Object}}
 */
export function learnRules(book, lines, { save = false } = {}) {
  const byEntry = new Map(lines.map((line) => [line.entryNumber, line]));
  const saved = book?.[MATCH_RULES_FIELD] || [];
  const known = new Set(saved.map((rule) => rule.contains.toLowerCase()));
  const groups = new Map();
  for (const line of lines.filter((one) => isBank(one) && one[MATCH_FIELD]?.state === "confirmed").sort(byDateThenEntry)) {
    const settled = line[MATCH_FIELD].entries.map((entry) => byEntry.get(entry.entryNumber)).filter(Boolean);
    const names = [...new Set(settled.map((one) => one.detailComment).filter(Boolean))];
    const accounts = [...new Set(settled.map((one) => one.accountMainID))];
    if (names.length !== 1) continue;
    const key = `${line.debitCreditCode}|${names[0]}`;
    const group = groups.get(key) || {
      name: names[0],
      direction: line.debitCreditCode === "D" ? "in" : "out",
      accounts: new Set(),
      lines: [],
    };
    for (const account of accounts) group.accounts.add(account);
    group.lines.push(line);
    groups.set(key, group);
  }
  const wordOwners = new Map();
  for (const [key, group] of groups) {
    for (const word of new Set(group.lines.flatMap((line) => words(text(line))))) {
      wordOwners.set(word, new Set([...(wordOwners.get(word) || []), key]));
    }
  }
  const rules = [];
  for (const [, group] of [...groups].sort(([a], [b]) => a.localeCompare(b))) {
    if (group.lines.length < RULE_EVIDENCE || group.accounts.size !== 1) continue;
    // The supplier's own name words first, in the order the name gives them.
    const nameOrder = String(group.name)
      .toLowerCase()
      .split(/[^a-z0-9]+/);
    const rank = (one) => (nameOrder.includes(one) ? nameOrder.indexOf(one) : nameOrder.length);
    const shared = words(text(group.lines[0]))
      .filter((one) => group.lines.every((line) => words(text(line)).includes(one)))
      .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
    const word = shared.find((one) => wordOwners.get(one)?.size === 1 && !known.has(one));
    if (!word) continue;
    const [accountMainID] = group.accounts;
    const kind = saved.find((rule) => rule.accountMainID === accountMainID)?.costKind;
    rules.push({
      ruleID: `learned-${word}`,
      contains: word.toUpperCase(),
      direction: group.direction,
      costKind: COST_KINDS.includes(kind) ? kind : "Something else",
      accountMainID,
      detailComment: group.name,
      evidence: group.lines.map((line) => line.entryNumber),
    });
    known.add(word);
  }
  if (!save) return { rules };
  let next = book;
  for (const { evidence: _evidence, ...rule } of rules) next = setMatchRule(next, lines, { rule });
  return { rules, book: next };
}
