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

const DAY_BOOK_JOURNALS = ["sales", "purchases", "bank", "journal"];
const SIDES = {
  customer: { journal: "sales", bankCode: "DR", receiptSide: "D" },
  supplier: { journal: "purchases", bankCode: "CR", receiptSide: "C" },
};
const REPORTS = ["nominal", "dayBook", "statement", "statements", "top", "spend"];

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
 * counterparty (`unattributed`: "Various customers", a payment run). The
 * statements' closing balances, the opening balance the opening journal
 * carries, and less the unattributed payments, are the control account's
 * balance (trade debtors 1300, trade creditors 2100).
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
 * @param {Object} params - report (one of nominal, dayBook, statement, statements, top, spend) and that report's arguments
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
    default:
      throw new Error(`report must be one of ${REPORTS.join(", ")}, got "${report}"`);
  }
}
