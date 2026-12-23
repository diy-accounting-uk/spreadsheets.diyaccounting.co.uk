// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// The opening and closing ledger sheets of a package's Sales and Purchases
// workbooks: an entry a row from row 5, with the date, the counterparty and the
// invoice in A to C, and the amount and what was settled of it in columns that
// differ by product. The sheet counts the days an entry stays unpaid from its
// date, so an entry with no date counts them from 1900.
const FIRST_LEDGER_ROW = 5;

const LEDGERS = [
  {
    sheet: "OpeningDebtors",
    entries: "opening_debtors",
    nameField: "customer",
    journal: "sales",
    timing: "opening",
    bank: { direction: "in", code: "DR" },
  },
  { sheet: "ClosingDebtors", entries: "closing_debtors", nameField: "customer", journal: "sales", timing: "closing" },
  {
    sheet: "OpeningCreditors",
    entries: "opening_creditors",
    nameField: "supplier",
    journal: "purchases",
    timing: "opening",
    bank: { direction: "out", code: "CR" },
  },
  { sheet: "ClosingCreditors", entries: "closing_creditors", nameField: "supplier", journal: "purchases", timing: "closing" },
];

// What the bank books as received or paid in the year against an invoice
// brought forward.
function settledInYear(scenario, entry, name, { direction, code }) {
  if (!entry.invoice) return 0;
  const settled = Object.values(scenario.bank || {})
    .flat()
    .filter((tx) => tx.reference === entry.invoice && tx.source === name && tx.direction === direction && tx.code === code)
    .reduce((total, tx) => total + tx.amount, 0);
  return Math.min(Math.round(settled * 100) / 100, entry.amount);
}

/**
 * @param {Object} scenario
 * @param {{sales: Object, purchases: Object}} writes - each workbook's sheet writes, added to
 * @param {{amount: string, settled: string}} columns
 * @param {{opening?: number, closing?: number}} dates - Excel serials: the day before the year opens, and its last day
 */
export function writeLedgerSheets(scenario, writes, columns, dates) {
  for (const ledger of LEDGERS) {
    const entries = scenario[ledger.entries];
    if (!entries) continue;
    const workbook = writes[ledger.journal];
    if (!workbook[ledger.sheet]) workbook[ledger.sheet] = {};
    const sheet = workbook[ledger.sheet];
    entries.forEach((entry, index) => {
      const row = FIRST_LEDGER_ROW + index;
      const name = entry[ledger.nameField];
      if (dates[ledger.timing] !== undefined) sheet[`A${row}`] = dates[ledger.timing];
      sheet[`B${row}`] = name;
      if (entry.invoice) sheet[`C${row}`] = entry.invoice;
      sheet[`${columns.amount}${row}`] = entry.amount;
      const settled = ledger.bank ? settledInYear(scenario, entry, name, ledger.bank) : 0;
      if (settled > 0) sheet[`${columns.settled}${row}`] = settled;
    });
  }
}
