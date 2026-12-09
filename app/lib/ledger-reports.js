// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// ledger-reports.js — the ledger a bookkeeper reads at a period end, as pure
// functions over a loaded book: an account's nominal ledger with a running
// balance, the day books (sales, purchases, cash book, journal), a customer's
// or a supplier's statement, the biggest customers and suppliers, and spend
// by category. The MCP `ledger` tool and any page call these same functions.
//
// Figures are pounds to the penny. A line that the totals leave out (a
// proposed or cancelled line, a VAT-straddling line whose return sits outside
// the year) is listed in `apart` with its reason and is not totalled, as the
// trial balance does. A counterparty is the line's detailComment, matched
// without regard to case or surrounding spaces.
//
// The nominal ledger posts each line to its accounts (posting-rules.js), so
// it covers Company books, and an account's closing balance is that account's
// trial balance figure. The day books, statements and rankings read the lines
// themselves and cover every product.

import { exactOf, poundsOf, toPenny, signedPence } from "./book-queries.js";
import { isOpeningBalanceLine, isStraddlingLine } from "./scenario-extractor.js";
import { isPosted } from "./posting-status.js";
import { isLtdBookOpeningBankLine } from "./ltd-layout.js";
import { postingAccountNames, postingsOf, reasonApart, yearEndPostings } from "./posting-rules.js";
import { dueDateOf, isInvoice } from "./diya-gl-owed.js";
import { settledPence, MATCH_FIELD } from "./diya-gl-match.js";

const DAY_BOOK_JOURNALS = ["sales", "purchases", "bank", "journal"];
const SIDES = {
  customer: { journal: "sales", bankCode: "DR", receiptSide: "D" },
  supplier: { journal: "purchases", bankCode: "CR", receiptSide: "C" },
};
const REPORTS = ["nominal", "dayBook", "statement", "statements", "top", "spend", "aged", "project"];
const PROJECT_FIELD = "diya-gl:projectID";
const AGE_BUCKETS = [
  { key: "current", label: "Not yet due", from: null, to: 0 },
  { key: "days1to30", label: "1 to 30 days overdue", from: 1, to: 30 },
  { key: "days31to60", label: "31 to 60 days overdue", from: 31, to: 60 },
  { key: "days61to90", label: "61 to 90 days overdue", from: 61, to: 90 },
  { key: "over90", label: "Over 90 days overdue", from: 91, to: null },
];
const REGISTER_OF = { customer: "debtors", supplier: "creditors" };
const OPENING_BALANCE_OF = { customer: "tradeDebtors", supplier: "tradeCreditors" };
export const UNITEMISED_OPENING = "Opening balance not itemised";
const DAY_MS = 86400000;

const day = (value) => (value instanceof Date ? value.toISOString() : String(value ?? "")).slice(0, 10);
const isCompany = (book) => book?.entityInformation?.["diya-gl:product"] === "Company";
const nameKey = (name) =>
  String(name ?? "")
    .trim()
    .toLowerCase();
const inRange = (date, from, to) => (!from || date >= from) && (!to || date <= to);
const pence = (amountInPence) => amountInPence / 100;

function assertSide(side) {
  if (!SIDES[side]) throw new Error(`side must be customer or supplier, got "${side}"`);
  return SIDES[side];
}

function assertTop(top) {
  if (top !== undefined && top !== null && (!Number.isInteger(top) || top < 1))
    throw new Error(`top must be a whole number above zero, got "${top}"`);
}

// Why a line is left out of every total, or undefined.
function reasonLeftOut(line) {
  if (!isPosted(line)) return `A ${line.postingStatus} line: only posted lines are totalled`;
  if (isStraddlingLine(line)) return "A VAT-straddling line: its return sits outside the year";
  return undefined;
}

function apartEntry(line, reason) {
  return { entryNumber: line.entryNumber, sourceJournalID: line.sourceJournalID, postingDate: day(line.postingDate), reason };
}

// The VAT a gross figure carries at the line's own rate, in hundredths of a penny.
function vatExact(line) {
  const rate = Number(line.taxRate) || 0;
  const gross = signedPence(line) * 100;
  return Math.round((gross * rate) / (1 + rate));
}

const byDateThenOrder = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.order - b.order);

/**
 * One account's nominal ledger of a Company book: every posting to it in
 * date order, each with the running balance (debits less credits), from the
 * opening balance the opening journal brings forward, plus any posting dated
 * before `from`. With no range the closing balance is the account's trial
 * balance figure, debit positive.
 * @param {Object} book - a Company book
 * @param {Array} lines
 * @param {string} account - an account id, or a posting account such as 0010-depreciation
 * @param {Object} [range]
 * @param {string} [range.from] - YYYY-MM-DD, inclusive
 * @param {string} [range.to] - YYYY-MM-DD, inclusive
 * @param {Array} [range.yearEndPostings] - yearEndPostings(book, lines, taxData)
 * @returns {Object}
 */
export function nominalLedger(book, lines, account, { from, to, yearEndPostings: yearEnd = [] } = {}) {
  if (!isCompany(book)) {
    throw new Error(`The nominal ledger needs a Company book; this book is "${book?.entityInformation?.["diya-gl:product"]}"`);
  }
  const id = String(account);
  const entries = [];
  const apart = [];
  let order = 0;
  for (const line of lines) {
    order += 1;
    const date = day(line.postingDate);
    const reason = reasonApart(book, line, lines);
    if (reason) {
      if (String(line.accountMainID) === id && inRange(date, from, to)) apart.push(apartEntry(line, reason));
      continue;
    }
    for (const posting of postingsOf(book, line, lines)) {
      if (posting.account !== id) continue;
      entries.push({
        date,
        order,
        opening: line.sourceJournalID === "journal" && isOpeningBalanceLine(line),
        source: `line ${line.entryNumber}`,
        entryNumber: line.entryNumber,
        journal: line.sourceJournalID,
        reference: line.documentReference ?? null,
        description: line.detailComment ?? line.lineItemComment ?? "",
        exact: exactOf(posting.debit) - exactOf(posting.credit),
        debit: exactOf(posting.debit),
        credit: exactOf(posting.credit),
      });
    }
  }
  for (const entry of yearEnd) {
    order += 1;
    for (const posting of entry.postings) {
      if (posting.account !== id) continue;
      entries.push({
        date: entry.date,
        order,
        opening: false,
        source: `${entry.register} register`,
        entryNumber: null,
        journal: null,
        reference: null,
        description: entry.description,
        exact: exactOf(posting.debit) - exactOf(posting.credit),
        debit: exactOf(posting.debit),
        credit: exactOf(posting.credit),
      });
    }
  }
  entries.sort(byDateThenOrder);

  let running = entries.filter((entry) => entry.opening || (from && entry.date < from)).reduce((sum, entry) => sum + entry.exact, 0);
  const openingBalance = toPenny(poundsOf(running));
  const rows = [];
  const exactTotals = { debit: 0, credit: 0 };
  for (const entry of entries) {
    if (entry.opening || (from && entry.date < from) || (to && entry.date > to)) continue;
    running += entry.exact;
    exactTotals.debit += entry.debit;
    exactTotals.credit += entry.credit;
    rows.push({
      postingDate: entry.date,
      source: entry.source,
      entryNumber: entry.entryNumber,
      journal: entry.journal,
      reference: entry.reference,
      description: entry.description,
      debit: toPenny(poundsOf(entry.debit)),
      credit: toPenny(poundsOf(entry.credit)),
      balance: toPenny(poundsOf(running)),
    });
  }
  return {
    account: id,
    name: postingAccountNames(book)[id] ?? null,
    from: from ?? null,
    to: to ?? null,
    openingBalance,
    rows,
    totals: { debit: toPenny(poundsOf(exactTotals.debit)), credit: toPenny(poundsOf(exactTotals.credit)) },
    closingBalance: toPenny(poundsOf(running)),
    apart,
  };
}

// A day book row for a sale or a purchase: gross, the VAT at the line's own
// rate, and net. A credit note is negative.
function tradeRow(line, names) {
  const gross = signedPence(line) * 100;
  const vat = vatExact(line);
  return {
    exact: { gross, vat },
    row: {
      postingDate: day(line.postingDate),
      entryNumber: line.entryNumber,
      reference: line.documentReference ?? null,
      counterparty: line.detailComment ?? "",
      accountMainID: String(line.accountMainID),
      accountName: names[String(line.accountMainID)] ?? null,
      documentType: line.documentType ?? null,
      description: line.lineItemComment ?? "",
      gross: toPenny(poundsOf(gross)),
      vat: toPenny(poundsOf(vat)),
      net: toPenny(poundsOf(gross - vat)),
    },
  };
}

const sumExact = (items, key) => items.reduce((total, item) => total + item[key], 0);
const tradeTotals = (items) => {
  const gross = sumExact(items, "gross");
  const vat = sumExact(items, "vat");
  return { gross: toPenny(poundsOf(gross)), vat: toPenny(poundsOf(vat)), net: toPenny(poundsOf(gross - vat)) };
};

// The signed pounds a bank or journal line moves its account by: D adds, C takes off.
const signedPounds = (line) => (line.debitCreditCode === "C" ? -1 : 1) * (Number(line.amount) || 0);

function cashBook(book, lines, { from, to, bankAccountID }) {
  const names = postingAccountNames(book);
  const wanted = bankAccountID === undefined || bankAccountID === null || bankAccountID === "" ? null : String(bankAccountID);
  const apart = [];
  const openings = new Map();
  const movements = [];
  const note = (id) => {
    if (!openings.has(id)) openings.set(id, 0);
  };
  let order = 0;
  for (const line of lines) {
    order += 1;
    const date = day(line.postingDate);
    if (line.sourceJournalID === "journal" && isOpeningBalanceLine(line) && isPosted(line)) {
      const id = String(line.accountMainID);
      if (Object.keys(book?.accounts?.bank || {}).includes(id) && (!wanted || id === wanted)) {
        note(id);
        openings.set(id, openings.get(id) + Math.round(signedPounds(line) * 100));
      }
      continue;
    }
    if (line.sourceJournalID !== "bank") continue;
    const id = String(line["diya-gl:bankAccountID"] ?? line.accountMainID);
    if (wanted && id !== wanted) continue;
    note(id);
    const reason =
      reasonLeftOut(line) ??
      (isCompany(book) && isLtdBookOpeningBankLine(book, line)
        ? "The bank account's opening balance: the opening journal carries it"
        : undefined);
    if (reason) {
      if (inRange(date, from, to)) apart.push(apartEntry(line, reason));
      continue;
    }
    movements.push({ line, id, date, order, pence: Math.round(signedPounds(line) * 100) });
  }
  if (wanted) note(wanted);
  movements.sort(byDateThenOrder);
  const running = new Map([...openings].map(([id, value]) => [id, value]));
  for (const move of movements) if (from && move.date < from) running.set(move.id, running.get(move.id) + move.pence);
  const accounts = new Map(
    [...running].map(([id, value]) => [id, { bankAccountID: id, name: names[id] ?? null, opening: value, receipts: 0, payments: 0 }]),
  );
  const rows = [];
  for (const move of movements) {
    if ((from && move.date < from) || (to && move.date > to)) continue;
    const account = accounts.get(move.id);
    running.set(move.id, running.get(move.id) + move.pence);
    if (move.pence >= 0) account.receipts += move.pence;
    else account.payments -= move.pence;
    rows.push({
      postingDate: move.date,
      entryNumber: move.line.entryNumber,
      reference: move.line.documentReference ?? null,
      bankAccountID: move.id,
      bankCode: move.line["diya-gl:bankCode"] ?? null,
      description: move.line.detailComment ?? "",
      receipt: move.pence >= 0 ? pence(move.pence) : 0,
      payment: move.pence < 0 ? pence(-move.pence) : 0,
      balance: pence(running.get(move.id)),
    });
  }
  const accountList = [...accounts.values()]
    .sort((a, b) => (a.bankAccountID < b.bankAccountID ? -1 : 1))
    .map((account) => ({
      bankAccountID: account.bankAccountID,
      name: account.name,
      openingBalance: pence(account.opening),
      receipts: pence(account.receipts),
      payments: pence(account.payments),
      closingBalance: pence(running.get(account.bankAccountID)),
    }));
  return {
    rows,
    accounts: accountList,
    totals: {
      receipts: pence(accountList.reduce((sum, a) => sum + Math.round(a.receipts * 100), 0)),
      payments: pence(accountList.reduce((sum, a) => sum + Math.round(a.payments * 100), 0)),
    },
    apart,
  };
}

/**
 * A day book: every posted line of one journal in date order. Sales and
 * purchases give gross, VAT at the line's own rate and net, a credit note
 * negative. The cash book (bank) gives receipts, payments and a running
 * balance for each bank account, from its opening balance. The journal gives
 * debits and credits.
 * @param {Object} book
 * @param {Array} lines
 * @param {string} journal - sales, purchases, bank or journal
 * @param {Object} [range]
 * @param {string} [range.from] - YYYY-MM-DD, inclusive
 * @param {string} [range.to] - YYYY-MM-DD, inclusive
 * @param {string} [range.bankAccountID] - bank only: one bank account
 * @returns {Object}
 */
export function dayBook(book, lines, journal, { from, to, bankAccountID } = {}) {
  if (!DAY_BOOK_JOURNALS.includes(journal)) {
    throw new Error(`The day books cover sales, purchases, bank or journal, got "${journal}"`);
  }
  const head = { journal, from: from ?? null, to: to ?? null };
  if (journal === "bank") return { ...head, ...cashBook(book, lines, { from, to, bankAccountID }) };

  const names = postingAccountNames(book);
  const apart = [];
  const included = [];
  let order = 0;
  for (const line of lines) {
    order += 1;
    if (line.sourceJournalID !== journal) continue;
    const date = day(line.postingDate);
    if (!inRange(date, from, to)) continue;
    const reason = reasonLeftOut(line);
    if (reason) apart.push(apartEntry(line, reason));
    else included.push({ line, date, order });
  }
  included.sort(byDateThenOrder);

  if (journal === "journal") {
    const rows = included.map(({ line, date }) => ({
      postingDate: date,
      entryNumber: line.entryNumber,
      lineNumber: line.lineNumber ?? null,
      reference: line.documentReference ?? null,
      accountMainID: String(line.accountMainID),
      accountName: names[String(line.accountMainID)] ?? null,
      description: line.detailComment ?? line.lineItemComment ?? "",
      debit: line.debitCreditCode === "D" ? Number(line.amount) : 0,
      credit: line.debitCreditCode === "C" ? Number(line.amount) : 0,
    }));
    const total = (key) => pence(rows.reduce((sum, row) => sum + Math.round(row[key] * 100), 0));
    return { ...head, rows, totals: { debit: total("debit"), credit: total("credit") }, apart };
  }

  const built = included.map(({ line }) => tradeRow(line, names));
  return { ...head, rows: built.map((item) => item.row), totals: tradeTotals(built.map((item) => item.exact)), apart };
}

// The items one counterparty's statement is built from, in pence: a charge
// (an invoice, or a credit note as a negative charge), a CIS deduction the
// counterparty withheld (which settles part of an invoice), and a payment
// through the bank (a refund is a negative payment).
function statementItems(lines, side) {
  const { journal, bankCode, receiptSide } = assertSide(side);
  const items = [];
  const apart = [];
  let order = 0;
  for (const line of lines) {
    order += 1;
    const isBook = line.sourceJournalID === journal;
    const isPayment = line.sourceJournalID === "bank" && line["diya-gl:bankCode"] === bankCode;
    if (!isBook && !isPayment) continue;
    const reason = reasonLeftOut(line);
    if (reason) {
      apart.push(apartEntry(line, reason));
      continue;
    }
    const base = {
      name: String(line.detailComment ?? "").trim(),
      key: nameKey(line.detailComment),
      date: day(line.postingDate),
      entryNumber: line.entryNumber,
      reference: line.documentReference ?? null,
      order,
    };
    if (isBook) {
      const charge = signedPence(line);
      items.push({
        ...base,
        kind: line.documentType === "credit-note" ? "credit-note" : "invoice",
        rank: 0,
        charge,
        payment: 0,
        description: line.lineItemComment ?? "",
      });
      const cis = Math.round((Number(line["diya-gl:cisDeduction"]) || 0) * 100);
      if (cis) items.push({ ...base, kind: "cis-deduction", rank: 0, charge: 0, payment: cis, description: "CIS deducted at source" });
    } else {
      const received = (line.debitCreditCode === receiptSide ? 1 : -1) * Math.round((Number(line.amount) || 0) * 100);
      items.push({
        ...base,
        kind: received >= 0 ? "payment" : "refund",
        rank: 1,
        charge: 0,
        payment: received,
        description: line.lineItemComment ?? "",
      });
    }
  }
  return { items, apart };
}

function statementOf(counterparty, items, { from, to }) {
  const sorted = items.slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.rank - b.rank || a.order - b.order));
  let running = sorted.filter((item) => from && item.date < from).reduce((sum, item) => sum + item.charge - item.payment, 0);
  const openingBalance = running;
  const rows = [];
  const totals = { charges: 0, payments: 0 };
  for (const item of sorted) {
    if ((from && item.date < from) || (to && item.date > to)) continue;
    running += item.charge - item.payment;
    totals.charges += item.charge;
    totals.payments += item.payment;
    rows.push({
      postingDate: item.date,
      entryNumber: item.entryNumber,
      kind: item.kind,
      reference: item.reference,
      description: item.description,
      charge: pence(item.charge),
      payment: pence(item.payment),
      balance: pence(running),
    });
  }
  return {
    counterparty,
    openingBalance: pence(openingBalance),
    rows,
    totals: { charges: pence(totals.charges), payments: pence(totals.payments) },
    closingBalance: pence(running),
  };
}

/**
 * One customer's or supplier's statement: the invoices and credit notes
 * the book holds for the name, the CIS the counterparty withheld, and the
 * bank receipts (customer, bank code DR) or payments (supplier, bank code
 * CR) lines carry under the same name, in date order with a running balance.
 * A balance is what is owed: by the customer, or to the supplier. With
 * `from`, earlier items collapse into the opening balance.
 * @param {Object} book
 * @param {Array} lines
 * @param {string} side - customer or supplier
 * @param {string} counterparty - the detailComment the lines carry
 * @param {Object} [range]
 * @returns {Object}
 */
export function statement(book, lines, side, counterparty, { from, to } = {}) {
  const { items, apart } = statementItems(lines, side);
  const key = nameKey(counterparty);
  const own = items.filter((item) => item.key === key);
  const shown = own.find((item) => item.name)?.name ?? String(counterparty).trim();
  return { side, from: from ?? null, to: to ?? null, ...statementOf(shown, own, { from, to }), apart };
}

/**
 * Every counterparty's statement for one side, largest balance first, and
 * the bank lines of the side's code whose name matches no invoiced
 * counterparty (`unattributed`: "Various customers", a payment run). With
 * `from`, the unattributed payments before it collapse into
 * `openingPayments`, as each statement's earlier items collapse into its
 * opening balance. The statements' closing balances, the opening balance the
 * opening journal carries, less the unattributed opening payments and
 * payments, are the control account's balance (trade debtors 1300, trade
 * creditors 2100).
 * @param {Object} book
 * @param {Array} lines
 * @param {string} side - customer or supplier
 * @param {Object} [range]
 * @returns {Object}
 */
export function statements(book, lines, side, { from, to } = {}) {
  const { journal } = assertSide(side);
  const { items, apart } = statementItems(lines, side);
  const invoiced = new Set(items.filter((item) => item.rank === 0).map((item) => item.key));
  const groups = new Map();
  const unattributed = [];
  for (const item of items) {
    if (item.rank === 1 && !invoiced.has(item.key)) {
      unattributed.push(item);
      continue;
    }
    if (!groups.has(item.key)) groups.set(item.key, []);
    groups.get(item.key).push(item);
  }
  const counterparties = [...groups.values()]
    .map((group) => statementOf(group.find((item) => item.name)?.name ?? "", group, { from, to }))
    .sort((a, b) => Math.abs(b.closingBalance) - Math.abs(a.closingBalance) || (a.counterparty < b.counterparty ? -1 : 1));
  const kept = unattributed.filter((item) => inRange(item.date, from, to));
  const paid = kept.reduce((sum, item) => sum + item.payment, 0);
  const paidBefore = unattributed.filter((item) => from && item.date < from).reduce((sum, item) => sum + item.payment, 0);
  const totalOf = (key) => pence(counterparties.reduce((sum, entry) => sum + Math.round(entry[key] * 100), 0));
  return {
    side,
    journal,
    from: from ?? null,
    to: to ?? null,
    counterparties,
    totals: {
      charges: pence(counterparties.reduce((sum, entry) => sum + Math.round(entry.totals.charges * 100), 0)),
      payments: pence(counterparties.reduce((sum, entry) => sum + Math.round(entry.totals.payments * 100), 0)),
      closingBalance: totalOf("closingBalance"),
    },
    unattributed: {
      openingPayments: pence(paidBefore),
      payments: pence(paid),
      rows: kept.map((item) => ({
        postingDate: item.date,
        entryNumber: item.entryNumber,
        counterparty: item.name,
        reference: item.reference,
        payment: pence(item.payment),
      })),
    },
    apart,
  };
}

// Sales or purchases lines in range and not left out, with their gross and VAT in exact units.
function tradeLines(lines, journal, { from, to }) {
  const picked = [];
  for (const line of lines) {
    if (line.sourceJournalID !== journal || reasonLeftOut(line)) continue;
    if (!inRange(day(line.postingDate), from, to)) continue;
    picked.push({ line, gross: signedPence(line) * 100, vat: vatExact(line) });
  }
  return picked;
}

function rankGroups(picked, keyOf, top) {
  const groups = new Map();
  for (const item of picked) {
    const key = keyOf(item.line);
    if (!groups.has(key)) groups.set(key, { key, count: 0, gross: 0, vat: 0, entryNumbers: [] });
    const group = groups.get(key);
    group.count += 1;
    group.gross += item.gross;
    group.vat += item.vat;
    group.entryNumbers.push(item.line.entryNumber);
  }
  const ordered = [...groups.values()].sort((a, b) => b.gross - b.vat - (a.gross - a.vat) || (a.key < b.key ? -1 : 1));
  return top ? ordered.slice(0, top) : ordered;
}

/**
 * The customers who were invoiced most, or the suppliers who were paid or
 * owed most, over a date range: gross, VAT and net for each, net of credit
 * notes, largest first, with each one's share of the whole.
 * @param {Object} book
 * @param {Array} lines
 * @param {string} side - customer or supplier
 * @param {Object} [options]
 * @param {number} [options.top] - at most this many rows
 * @param {string} [options.from] - YYYY-MM-DD, inclusive
 * @param {string} [options.to] - YYYY-MM-DD, inclusive
 * @returns {Object}
 */
export function topCounterparties(book, lines, side, { top, from, to } = {}) {
  const { journal } = assertSide(side);
  assertTop(top);
  const picked = tradeLines(lines, journal, { from, to });
  const total = tradeTotals(picked);
  const names = new Map();
  for (const { line } of picked)
    if (!names.has(nameKey(line.detailComment))) names.set(nameKey(line.detailComment), String(line.detailComment ?? "").trim());
  const rows = rankGroups(picked, (line) => nameKey(line.detailComment), top).map((group) => ({
    counterparty: names.get(group.key),
    count: group.count,
    gross: toPenny(poundsOf(group.gross)),
    vat: toPenny(poundsOf(group.vat)),
    net: toPenny(poundsOf(group.gross - group.vat)),
    share: total.gross ? Math.round((group.gross / (total.gross * 10000)) * 10000) / 10000 : 0,
    entryNumbers: group.entryNumbers,
  }));
  return { side, from: from ?? null, to: to ?? null, total, rows };
}

/**
 * Spend by category: the purchases journal grouped by account, gross, VAT
 * and net for each, net of credit notes, largest net first, with each one's
 * share of the net spend.
 * @param {Object} book
 * @param {Array} lines
 * @param {Object} [options]
 * @param {number} [options.top] - at most this many rows
 * @param {string} [options.from] - YYYY-MM-DD, inclusive
 * @param {string} [options.to] - YYYY-MM-DD, inclusive
 * @returns {Object}
 */
export function spendByCategory(book, lines, { top, from, to } = {}) {
  assertTop(top);
  const picked = tradeLines(lines, "purchases", { from, to });
  const total = tradeTotals(picked);
  const names = postingAccountNames(book);
  const rows = rankGroups(picked, (line) => String(line.accountMainID), top).map((group) => ({
    accountMainID: group.key,
    name: names[group.key] ?? null,
    count: group.count,
    gross: toPenny(poundsOf(group.gross)),
    vat: toPenny(poundsOf(group.vat)),
    net: toPenny(poundsOf(group.gross - group.vat)),
    share: total.net ? Math.round(((group.gross - group.vat) / (total.net * 10000)) * 10000) / 10000 : 0,
    entryNumbers: group.entryNumbers,
  }));
  return { from: from ?? null, to: to ?? null, total, rows };
}

const dayNumber = (iso) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
const bucketOfDays = (days) =>
  AGE_BUCKETS.find((bucket) => (bucket.from === null || days >= bucket.from) && (bucket.to === null || days <= bucket.to));

// What a bank line has left to settle by name: its amount on the side's
// receipt direction (a refund is negative), less what confirmed matches name.
function bankRemainder(line, receiptSide, settledByLine) {
  const signed = (line.debitCreditCode === receiptSide ? 1 : -1) * Math.round((Number(line.amount) || 0) * 100);
  return signed - (settledByLine.get(line.entryNumber) || 0);
}

// The pence each bank line has put into confirmed matches, keyed by the bank line.
function matchedByBankLine(bankLines) {
  const matched = new Map();
  for (const line of bankLines) {
    const match = line[MATCH_FIELD];
    if (!match || match.state !== "confirmed") continue;
    matched.set(
      line.entryNumber,
      match.entries.reduce((sum, entry) => sum + Math.round((Number(entry.amount) || 0) * 100), 0),
    );
  }
  return matched;
}

/**
 * Aged debtors (side customer) or aged creditors (side supplier): what is
 * still owed at a day, by how many days past its due date. An item is a sale
 * or purchase that is an invoice (diya-gl-owed.js), or a line of the book's
 * debtors or creditors register that opened the year (a Company book), at its
 * due date (dueDateOf, or the first day of the period for a register line). A
 * confirmed match on a posted bank line settles the entries it names; a
 * proposed line settles nothing until it is posted. Every other receipt
 * (customers) or payment (suppliers) of the side's bank code, and every credit
 * note, settles the oldest due items of the same name; what no item of that
 * name can take is `unallocated` and is taken off the total. Buckets count
 * days past due: not yet due, 1 to 30, 31 to 60, 61 to 90, over 90. The total
 * is the control account's closing balance (trade debtors 1300, trade
 * creditors 2100 as an amount owed).
 * @param {Object} book
 * @param {Array} lines
 * @param {string} side - customer or supplier
 * @param {{asOf?: string}} [options] - the day, the book's period end when absent
 * @returns {Object}
 */
export function agedBalances(book, lines, side, { asOf } = {}) {
  const { journal, bankCode, receiptSide } = assertSide(side);
  const asOfDay = asOf ? assertDay(asOf, "asOf") : day(book?.documentInfo?.periodCoveredEnd);
  if (!asOfDay) throw new Error("agedBalances needs a day: asOf, or the book's periodCoveredEnd");
  const apart = [];
  // Only a posted line settles anything by a match, as only a posted line moves 1300 and 2100.
  const dated = lines.filter((line) => line.postingDate && day(line.postingDate) <= asOfDay && isPosted(line));
  const settled = settledPence(dated);
  const matchedOut = matchedByBankLine(dated);
  const items = [];
  const credits = [];
  let order = 0;

  const periodStart = day(book?.documentInfo?.periodCoveredStart);
  if (isCompany(book) && periodStart && periodStart <= asOfDay) {
    const openingItem = (name, reference, amountInPence) => {
      order += 1;
      return {
        order,
        entryNumber: null,
        postingDate: periodStart,
        dueDate: periodStart,
        name,
        key: nameKey(name),
        reference,
        opening: true,
        pence: amountInPence,
      };
    };
    let itemised = 0;
    for (const entry of book[REGISTER_OF[side]] ?? []) {
      if (entry.timing !== "opening") continue;
      const amountInPence = Math.round((Number(entry.amount) || 0) * 100);
      itemised += amountInPence;
      items.push(openingItem(entry.counterparty, entry.invoice ?? null, amountInPence));
    }
    const control = book.openingBalances?.[OPENING_BALANCE_OF[side]];
    const rest = typeof control === "number" ? Math.round(control * 100) - itemised : 0;
    if (rest > 0) items.push(openingItem(UNITEMISED_OPENING, null, rest));
    else if (rest < 0) credits.push({ ...openingItem(UNITEMISED_OPENING, null, -rest), credit: true });
  }

  for (const line of lines) {
    const isBook = line.sourceJournalID === journal;
    const isPayment = line.sourceJournalID === "bank" && line["diya-gl:bankCode"] === bankCode;
    if (!isBook && !isPayment) continue;
    const reason = reasonLeftOut(line);
    if (reason) {
      apart.push(apartEntry(line, reason));
      continue;
    }
    if (!line.postingDate || day(line.postingDate) > asOfDay) continue;
    order += 1;
    const base = {
      order,
      entryNumber: line.entryNumber,
      postingDate: day(line.postingDate),
      name: String(line.detailComment ?? "").trim(),
      key: nameKey(line.detailComment),
      reference: line.documentReference ?? null,
    };
    if (isPayment) {
      const left = bankRemainder(line, receiptSide, matchedOut);
      if (left > 0) credits.push({ ...base, pence: left });
      else if (left < 0) items.push({ ...base, dueDate: base.postingDate, refund: true, pence: -left });
      continue;
    }
    if (!isInvoice(book, line)) continue;
    const cis = Math.round((Number(line["diya-gl:cisDeduction"]) || 0) * 100);
    const open = signedPence(line) - cis - (settled.get(line.entryNumber) || 0);
    if (open > 0) items.push({ ...base, dueDate: dueDateOf(book, line), pence: open });
    else if (open < 0) credits.push({ ...base, credit: true, pence: -open });
  }

  const byDue = (a, b) =>
    a.dueDate < b.dueDate
      ? -1
      : a.dueDate > b.dueDate
        ? 1
        : a.postingDate < b.postingDate
          ? -1
          : a.postingDate > b.postingDate
            ? 1
            : a.order - b.order;
  const unallocated = [];
  for (const credit of credits.sort((a, b) =>
    a.postingDate < b.postingDate ? -1 : a.postingDate > b.postingDate ? 1 : a.order - b.order,
  )) {
    let left = credit.pence;
    for (const item of items.filter((candidate) => candidate.key === credit.key && candidate.pence > 0).sort(byDue)) {
      if (left === 0) break;
      const taken = Math.min(left, item.pence);
      item.pence -= taken;
      left -= taken;
    }
    if (left > 0) unallocated.push({ ...credit, pence: left });
  }

  const openItems = items.filter((item) => item.pence > 0).sort(byDue);
  const shown = openItems.map((item) => {
    const daysOverdue = Math.max(0, Math.round((dayNumber(asOfDay) - dayNumber(item.dueDate)) / DAY_MS));
    return {
      entryNumber: item.entryNumber,
      postingDate: item.postingDate,
      dueDate: item.dueDate,
      name: item.name,
      reference: item.reference,
      ...(item.opening && { opening: true }),
      open: pence(item.pence),
      daysOverdue,
      bucket: bucketOfDays(daysOverdue).key,
    };
  });
  const buckets = AGE_BUCKETS.map(({ key, label, from, to }) => {
    const inBucket = shown.filter((item) => item.bucket === key);
    return {
      key,
      label,
      from,
      to,
      count: inBucket.length,
      total: pence(inBucket.reduce((sum, item) => sum + Math.round(item.open * 100), 0)),
    };
  });
  const groups = new Map();
  for (const item of openItems.map((entry, at) => ({ entry, shown: shown[at] }))) {
    if (!groups.has(item.entry.key))
      groups.set(item.entry.key, {
        counterparty: item.entry.name,
        pence: 0,
        buckets: Object.fromEntries(AGE_BUCKETS.map((b) => [b.key, 0])),
      });
    const group = groups.get(item.entry.key);
    group.pence += item.entry.pence;
    group.buckets[item.shown.bucket] += item.entry.pence;
  }
  const counterparties = [...groups.values()]
    .map((group) => ({
      counterparty: group.counterparty,
      total: pence(group.pence),
      buckets: Object.fromEntries(Object.entries(group.buckets).map(([key, value]) => [key, pence(value)])),
    }))
    .sort((a, b) => b.total - a.total || (a.counterparty < b.counterparty ? -1 : 1));
  const unallocatedPence = unallocated.reduce((sum, item) => sum + item.pence, 0);
  const itemPence = openItems.reduce((sum, item) => sum + item.pence, 0);
  return {
    side,
    journal,
    asOf: asOfDay,
    buckets,
    counterparties,
    items: shown,
    unallocated: {
      total: pence(unallocatedPence),
      rows: unallocated.map((item) => ({
        entryNumber: item.entryNumber,
        postingDate: item.postingDate,
        name: item.name,
        reference: item.reference,
        amount: pence(item.pence),
      })),
    },
    total: pence(itemPence - unallocatedPence),
    apart,
  };
}

function assertDay(value, name) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`)))
    throw new Error(`${name} must be a day as YYYY-MM-DD, got "${value}"`);
  return value;
}

const exactPounds = (exact) => toPenny(poundsOf(exact));

// A pay-run line as a staff cost, in pence: the gross pay it posts (its
// diya-gl:grossPay ahead of its amount, as posting-rules.js reads it) and the
// employer's National Insurance and pension contribution it carries.
function staffPence(line) {
  const inPence = (field) => Math.round((Number(field) || 0) * 100);
  return {
    gross: inPence(line["diya-gl:grossPay"] || line.amount),
    employerNI: inPence(line["diya-gl:employerNI"]),
    employerPension: inPence(line["diya-gl:pensionEmployer"]),
  };
}

function staffRows(payslips, book) {
  const employees = new Map((book?.employees ?? []).map((employee) => [employee.employeeID, employee.name]));
  const rows = new Map();
  for (const line of payslips) {
    const id = String(line["diya-gl:employeeID"] ?? line.detailComment ?? "");
    if (!rows.has(id))
      rows.set(id, {
        employeeID: id,
        name: employees.get(id) ?? String(line.detailComment ?? "").trim(),
        payslips: 0,
        gross: 0,
        employerNI: 0,
        employerPension: 0,
        entryNumbers: [],
      });
    const row = rows.get(id);
    const { gross, employerNI, employerPension } = staffPence(line);
    row.payslips += 1;
    row.gross += gross;
    row.employerNI += employerNI;
    row.employerPension += employerPension;
    row.entryNumbers.push(line.entryNumber);
  }
  const costOf = (row) => row.gross + row.employerNI + row.employerPension;
  return [...rows.values()]
    .sort((a, b) => costOf(b) - costOf(a) || (a.employeeID < b.employeeID ? -1 : 1))
    .map((row) => ({
      employeeID: row.employeeID,
      name: row.name,
      payslips: row.payslips,
      gross: pence(row.gross),
      employerNI: pence(row.employerNI),
      employerPension: pence(row.employerPension),
      total: pence(costOf(row)),
      entryNumbers: row.entryNumbers,
    }));
}

function staffTotal(payslips) {
  const sums = payslips.reduce(
    (total, line) => {
      const { gross, employerNI, employerPension } = staffPence(line);
      return {
        gross: total.gross + gross,
        employerNI: total.employerNI + employerNI,
        employerPension: total.employerPension + employerPension,
      };
    },
    { gross: 0, employerNI: 0, employerPension: 0 },
  );
  return {
    gross: pence(sums.gross),
    employerNI: pence(sums.employerNI),
    employerPension: pence(sums.employerPension),
    total: pence(sums.gross + sums.employerNI + sums.employerPension),
  };
}

const projectDay = (value) => (value ? day(value) : null);

/**
 * What each project in the book's register cost, for a grant or an R&D claim.
 * A line carrying diya-gl:projectID belongs to that project: its purchases
 * (gross, VAT at the line's own rate, net, grouped by account), its pay runs
 * as staff time (each employee's gross pay, employer's National
 * Insurance and employer's pension contribution), its sales as income, and any bank or journal line listed
 * without being added to the cost. The project's cost is its purchases' net
 * plus its staff total. A line dated outside the project's start and end days
 * is listed in `outsideDates`; purchases and pay runs carrying no project are
 * totalled in `untagged`. A line the totals leave out (see `apart`) is listed
 * with its reason, as is a tag the register does not hold.
 * @param {Object} book
 * @param {Array} lines
 * @param {Object} [options]
 * @param {string} [options.projectID] - one project; every project in the register when absent
 * @param {string} [options.from] - YYYY-MM-DD, inclusive
 * @param {string} [options.to] - YYYY-MM-DD, inclusive
 * @returns {Object}
 */
export function projectCosts(book, lines, { projectID, from, to } = {}) {
  const register = book?.projects ?? [];
  if (projectID !== undefined && !register.some((project) => project.projectID === projectID))
    throw new Error(`no project has projectID "${projectID}"`);
  const chosen = projectID === undefined ? register : register.filter((project) => project.projectID === projectID);
  const held = new Map(chosen.map((project) => [project.projectID, { purchases: [], payslips: [], sales: [], other: [], outside: [] }]));
  const untagged = { purchases: [], payslips: [] };
  const apart = [];
  const names = postingAccountNames(book);

  for (const line of lines) {
    const tag = line[PROJECT_FIELD];
    const journal = line.sourceJournalID;
    const costLine = journal === "purchases" || journal === "payroll";
    if (tag === undefined && !costLine) continue;
    if (tag !== undefined && projectID !== undefined && tag !== projectID) continue;
    const reason = reasonLeftOut(line);
    if (reason) {
      if (tag !== undefined) apart.push(apartEntry(line, reason));
      continue;
    }
    if (!inRange(day(line.postingDate), from, to)) continue;
    if (tag === undefined) {
      if (journal === "purchases") untagged.purchases.push({ line, gross: signedPence(line) * 100, vat: vatExact(line) });
      else untagged.payslips.push(line);
      continue;
    }
    const slot = held.get(tag);
    if (!slot) {
      apart.push(apartEntry(line, `Names project ${tag}, which the register does not hold`));
      continue;
    }
    if (journal === "purchases") slot.purchases.push({ line, gross: signedPence(line) * 100, vat: vatExact(line) });
    else if (journal === "payroll") slot.payslips.push(line);
    else if (journal === "sales") slot.sales.push({ line, gross: signedPence(line) * 100, vat: vatExact(line) });
    else
      slot.other.push({
        entryNumber: line.entryNumber,
        journal,
        postingDate: day(line.postingDate),
        accountMainID: String(line.accountMainID),
        debitCreditCode: line.debitCreditCode ?? null,
        amount: Number(line.amount) || 0,
        description: line.lineItemComment ?? "",
      });
    const project = chosen.find((candidate) => candidate.projectID === tag);
    const posted = day(line.postingDate);
    const start = projectDay(project.startDate);
    const end = projectDay(project.endDate);
    if ((start && posted < start) || (end && posted > end))
      slot.outside.push({
        entryNumber: line.entryNumber,
        journal,
        postingDate: posted,
        reason: `Dated outside the project's ${start ?? "open"} to ${end ?? "open"}`,
      });
  }

  const byDate = (a, b) =>
    a.postingDate < b.postingDate ? -1 : a.postingDate > b.postingDate ? 1 : a.entryNumber < b.entryNumber ? -1 : 1;
  const projects = chosen.map((project) => {
    const slot = held.get(project.projectID);
    const purchasesTotal = tradeTotals(slot.purchases);
    const staff = staffTotal(slot.payslips);
    return {
      projectID: project.projectID,
      name: project.name,
      kind: project.kind ?? null,
      funder: project.funder ?? null,
      reference: project.reference ?? null,
      startDate: projectDay(project.startDate),
      endDate: projectDay(project.endDate),
      purchases: {
        total: purchasesTotal,
        rows: rankGroups(slot.purchases, (line) => String(line.accountMainID)).map((group) => ({
          accountMainID: group.key,
          name: names[group.key] ?? null,
          count: group.count,
          gross: exactPounds(group.gross),
          vat: exactPounds(group.vat),
          net: exactPounds(group.gross - group.vat),
          entryNumbers: group.entryNumbers,
        })),
      },
      staff: { total: staff, rows: staffRows(slot.payslips, book) },
      income: { count: slot.sales.length, ...tradeTotals(slot.sales), entryNumbers: slot.sales.map((item) => item.line.entryNumber) },
      cost: pence(Math.round(purchasesTotal.net * 100) + Math.round(staff.total * 100)),
      otherLines: slot.other.sort(byDate),
      outsideDates: slot.outside.sort(byDate),
    };
  });
  const untaggedStaff = staffTotal(untagged.payslips);
  return {
    from: from ?? null,
    to: to ?? null,
    projects,
    untagged: {
      purchases: { count: untagged.purchases.length, ...tradeTotals(untagged.purchases) },
      staff: { count: untagged.payslips.length, ...untaggedStaff },
    },
    total: { cost: pence(projects.reduce((sum, project) => sum + Math.round(project.cost * 100), 0)) },
    apart,
  };
}

function need(params, name, report) {
  const value = params[name];
  if (value === undefined || value === null || value === "") throw new Error(`The ${report} report needs the ${name} argument`);
  return value;
}

/**
 * One call for every report here, as the MCP `ledger` tool takes it.
 * @param {Object} book
 * @param {Array} lines
 * @param {Object} taxData - the book's tax year data, for the nominal ledger's year-end postings
 * @param {Object} params - report (one of nominal, dayBook, statement, statements, top, spend, aged, project) and that report's arguments
 * @returns {Object}
 */
export function ledgerReport(book, lines, taxData, params = {}) {
  const { report, from, to, top } = params;
  switch (report) {
    case "nominal": {
      const account = need(params, "account", report);
      if (!isCompany(book)) return nominalLedger(book, lines, account);
      return nominalLedger(book, lines, account, { from, to, yearEndPostings: yearEndPostings(book, lines, taxData) });
    }
    case "dayBook":
      return dayBook(book, lines, need(params, "journal", report), { from, to, bankAccountID: params.bankAccountID });
    case "statement":
      return statement(book, lines, need(params, "side", report), need(params, "counterparty", report), { from, to });
    case "statements":
      return statements(book, lines, need(params, "side", report), { from, to });
    case "top":
      return topCounterparties(book, lines, need(params, "side", report), { top, from, to });
    case "spend":
      return spendByCategory(book, lines, { top, from, to });
    case "project":
      return projectCosts(book, lines, { projectID: params.projectID, from, to });
    case "aged":
      return agedBalances(book, lines, need(params, "side", report), { asOf: params.asOf });
    default:
      throw new Error(`report must be one of ${REPORTS.join(", ")}, got "${report}"`);
  }
}
