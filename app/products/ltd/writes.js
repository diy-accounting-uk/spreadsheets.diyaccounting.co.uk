// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import {
  BANK_ACCOUNT_FILES,
  BANK_LAYOUTS,
  OPENING_FIXED_ASSET_COLUMNS,
  isLtdOpeningBankLine,
  ltdBankPlacement,
} from "../../lib/ltd-layout.js";
import {
  PAYROLL_WEEKS_PER_MONTH,
  PAYSLIP_PRINT_CELLS,
  PAYSLIP_PRINT_PERIOD,
  PAYSLIP_PRINT_SHEET,
  PAYSLIPS_DEDUCTION_COLUMNS,
  monthlyPayrollBlockRow,
  payrollRecordOpened,
  payrollYearStart,
} from "../../lib/payslips-layout.js";
import { periodShiftMonths, shiftMonths } from "../../lib/period-shift.js";
import { isDirectorsPayslip, payslipLines, writePayslipsEmployee } from "../../lib/product-sheets/payslips.js";
import { writeSalesinvoice } from "../../lib/product-sheets/salesinvoice.js";
import { writeStraddlingPeriod } from "../../lib/product-sheets/vat-chain.js";
import {
  REVERSE_CHARGE_VAT_COLUMNS,
  VAT_RATE,
  netOfVat,
  transactionVatRate,
  vatFlatRateMarkers,
  vatRateFor,
  writtenVatCell,
} from "../../lib/product-sheets/vat-rate.js";
import { parseDate, registerOfficers } from "../../lib/scenario-loader.js";
import { leaseAtCommencement } from "../../lib/leases.js";
import { pairDisposalsWithAssets } from "../../lib/asset-disposals.js";
import { toExcelSerial } from "../../lib/spreadsheet-runner.js";
import { ACCOUNT_ID_COLUMN } from "../../lib/xlsx-exporter.js";
import { WAGES_INTERFACE_DIRECTOR_FIRST_ROW, WAGES_INTERFACE_EMPLOYEE_FIRST_ROW } from "./reads.js";
import {
  BOARD_MINUTE_CELLS,
  CHARGE_REGISTER_COLUMNS,
  CHARGE_REGISTER_ROWS,
  DIRECTORS_INTERESTS_COLUMNS,
  DIRECTORS_INTERESTS_ROWS,
  DIRECTOR_SECRETARY_COLUMNS,
  DIRECTOR_SECRETARY_OFFICER_ROWS,
  FIXED_ASSET_BANDS,
  JOURNALS_COLUMNS,
  JOURNALS_FIRST_ROW,
  JOURNALS_LAST_ROW,
  JOURNALS_SHEET,
  OPENACCOUNTS_FRANKED_INVESTMENT_INCOME_CELL,
  OPENING_BALANCE_CELLS,
  OPENING_BANK_COLUMNS,
  OPENING_LOANS_WITHIN_ONE_YEAR_CELL,
  OPENING_TAX_COLUMNS,
  PAYROLL_FIRST_WEEK_DAYS,
  PAYSLIPS_CALENDAR_FIRST_ROW,
  REGISTER_MEMBER_COLUMNS,
  REGISTER_MEMBER_ROWS,
  SCHEDULE_ASSET_CLASSES,
  SCHEDULE_CAR_EXISTING_ROWS,
  SCHEDULE_NEW_CAR_ROWS,
  SHORT_MONTHS,
  STOCK_FINAL_COUNT_CELL,
  STOCK_MATERIALS_PERCENT_CELL,
  STRADDLING_COLUMNS,
  STRADDLING_PURCHASES_COLUMNS,
  ADMIN_VAT_RATE_CELLS,
  ADMIN_ACCOUNTS_FRAMEWORK_CELL,
  PUBBALSHT_SHARE_CAPITAL_LABEL_CELL,
  STOCK_SELLING_PRICE_CELL,
  SCHEDULE_IMPAIRMENT_COLUMN,
  INTANGIBLE_ASSET_ROWS,
  LEASE_ROWS,
  LOAN_ROWS,
  SCHEDULE_NEW_ASSET_CLASS,
  SCHEDULE_OWN_RATE_COLUMN,
} from "./layout.js";
import { PRIOR_YEAR_PROFIT_AND_LOSS_ROWS } from "../../lib/ltd-layout.js";

export function getMonthTabNames(yearEndMonth) {
  const tabs = [];
  for (let i = 0; i < 12; i++) {
    tabs.push(SHORT_MONTHS[(yearEndMonth + i) % 12]);
  }
  return tabs;
}

// The calendar year the payroll year opens in, from the accounting period's
// own year end alone -- the same fallback app/lib/calculators/ltd.js's
// payrollYearOf() uses when taxData carries no financial_year: the year
// before the year end's calendar year, unless the year end falls in January
// to March, when the payroll year already opened the April before that year.
export function payrollYearFromAccountingYearEnd(yearEndDate) {
  const targetStartYear = yearEndDate.getUTCFullYear() - 1;
  const yearEndMonth = yearEndDate.getUTCMonth() + 1;
  return yearEndMonth <= 3 ? targetStartYear : targetStartYear + 1;
}

// The row, tax week and day offset from B2 that each payroll month opens on.
export function payrollMonthStarts() {
  const starts = [];
  let weeksBefore = 0;
  for (let month = 1; month <= 12; month++) {
    const daysBefore = weeksBefore === 0 ? 0 : PAYROLL_FIRST_WEEK_DAYS + (weeksBefore - 1) * 7;
    starts.push({ month, row: PAYSLIPS_CALENDAR_FIRST_ROW + daysBefore, daysBefore, week: weeksBefore + 1 });
    weeksBefore += PAYROLL_WEEKS_PER_MONTH[month - 1];
  }
  return starts;
}

// spreadsheet-runner writes a cell by rewriting its XML in place, and when
// the target is an empty self-closing cell that rewrite also swallows every
// cell after it up to the next one that carries a value. On OpenAccounts the
// whole input grid is empty self-closing cells, so a write can drop the ones
// to its right. Ordering the writes left to right, top to bottom means every
// dropped cell is re-created by a later write.
export function inSheetOrder(cells) {
  const position = (ref) => {
    const [, column, row] = /^([A-Z]+)(\d+)$/.exec(ref);
    let columnNumber = 0;
    for (const letter of column) columnNumber = columnNumber * 26 + letter.charCodeAt(0) - 64;
    return [Number(row), columnNumber];
  };
  return Object.fromEntries(
    Object.entries(cells).sort(([a], [b]) => {
      const [rowA, columnA] = position(a);
      const [rowB, columnB] = position(b);
      return rowA - rowB || columnA - columnB;
    }),
  );
}

export function writeOpeningBalance(sheet, openingBalance) {
  for (const key of Object.keys(openingBalance)) {
    if (FIXED_ASSET_BANDS.includes(key)) continue;
    if (!OPENING_BALANCE_CELLS[key] && !OPENING_BANK_COLUMNS[key] && !OPENING_TAX_COLUMNS[key]) {
      throw new Error(`Opening balance "${key}" has no row on the opening balance sheet`);
    }
  }

  // Long-term creditors, finance lease liabilities and the loans due within
  // one year share E31, so a cell several keys name takes their sum. The
  // loans' part is entered again on its own beside it.
  for (const [key, cell] of Object.entries(OPENING_BALANCE_CELLS)) {
    if (openingBalance[key] !== undefined) sheet[cell] = (sheet[cell] || 0) + openingBalance[key];
  }
  if (openingBalance.loans_due_within_one_year !== undefined)
    sheet[OPENING_LOANS_WITHIN_ONE_YEAR_CELL] = openingBalance.loans_due_within_one_year;

  const cost = openingBalance.fixed_asset_cost || {};
  const depreciation = openingBalance.fixed_asset_depreciation || {};
  for (const assetClass of [...Object.keys(cost), ...Object.keys(depreciation)]) {
    if (!OPENING_FIXED_ASSET_COLUMNS[assetClass]) {
      throw new Error(`Opening fixed assets name asset class "${assetClass}", which the opening balance sheet has no column for`);
    }
  }
  let totalCost = 0;
  let totalDepreciation = 0;
  for (const [assetClass, columns] of Object.entries(OPENING_FIXED_ASSET_COLUMNS)) {
    if (cost[assetClass] !== undefined) {
      sheet[`${columns.cost}13`] = cost[assetClass];
      totalCost += cost[assetClass];
    }
    if (depreciation[assetClass] !== undefined) {
      sheet[`${columns.depreciation}13`] = depreciation[assetClass];
      totalDepreciation += depreciation[assetClass];
    }
  }
  if (totalCost !== 0 || totalDepreciation !== 0) sheet.E13 = totalCost - totalDepreciation;

  let bankTotal = 0;
  let bankPosted = false;
  for (const [key, column] of Object.entries(OPENING_BANK_COLUMNS)) {
    if (openingBalance[key] === undefined) continue;
    sheet[`${column}18`] = openingBalance[key];
    bankTotal += openingBalance[key];
    bankPosted = true;
  }
  if (bankPosted) sheet.E18 = bankTotal;

  let taxTotal = 0;
  let taxPosted = false;
  for (const [key, column] of Object.entries(OPENING_TAX_COLUMNS)) {
    if (openingBalance[key] === undefined) continue;
    sheet[`${column}26`] = openingBalance[key];
    taxTotal += openingBalance[key];
    taxPosted = true;
  }
  if (taxPosted) sheet.E26 = taxTotal;
}

const SECRETARY_ROLE = /secretary/i;

function calledUpShareCapitalLabel(members) {
  if (!members?.length) return null;
  const nominalValues = new Set(members.map((member) => member.nominal_value));
  if (nominalValues.size !== 1) return null;
  const [nominalValue] = nominalValues;
  if (typeof nominalValue !== "number") return null;
  const shares = members.reduce((total, member) => total + (member.shares || 0), 0);
  // Pence as £1.00 or £0.50; a nominal value below a penny keeps its digits.
  const nominal = Number.isInteger(Math.round(nominalValue * 1e6) / 1e4) ? nominalValue.toFixed(2) : String(nominalValue);
  return `Called up share capital ${shares} ordinary ${shares === 1 ? "share" : "shares"} of £${nominal} each`;
}

export function cellWrites(scenario, targetStartYear, yearEndMonth) {
  const salesWrites = {};
  const purchasesWrites = {};

  // Default to March year-end if not specified
  const yem = yearEndMonth || 3;

  // Dates belong to the accounting period their own scenario covers, and get
  // shifted onto the package's own period, so the twelve months land on the
  // twelve month tabs in order and in the years the package's accounts are
  // drawn up for. A scenario that does not name its period start is in the
  // April-March frame its apr..mar month keys describe.
  const rate = vatRateFor(scenario);

  const targetStartMonth = yem % 12; // month after year-end (0-indexed)
  const monthOffset = periodShiftMonths(scenario, targetStartYear, yem);

  const shiftDate = (d) => shiftMonths(d, monthOffset);

  // The payroll year the package's Payslips calendar opens on. A January to
  // March year end belongs to the financial year that opened the April
  // before it; every other year end belongs to the one that opened this
  // April, which is the same rule that picks the package's tax data.
  const payrollStart = targetStartYear ? payrollYearStart(yem <= 3 ? targetStartYear : targetStartYear + 1) : null;
  const payrollOpened = payrollRecordOpened(scenario.payroll, parseDate);

  // The twelve tabs are the twelve months, whatever the year end, so a shifted
  // date's month names its tab.
  const getTabForDate = (shifted) => SHORT_MONTHS[shifted.getUTCMonth()];

  // Column A holds the entry date and nothing else on the row starts with an
  // A, so the rows already written are the A-keys on the sheet. Matching the
  // whole reference rather than its first letter keeps a write further right
  // (AK, say) out of the count.
  const isDateColumnKey = (key) => /^A\d+$/.test(key);

  // Column K is the amount received (Sales) or paid (Purchases) against the
  // row; column M counts the days a row with F - K not nil stays unpaid.
  const RECEIVED_COLUMN = "K";

  function processJournal(entries, writes, nameField, codeDefault, writeExtraColumns) {
    for (const transactions of Object.values(entries)) {
      for (const tx of transactions) {
        const d = parseDate(tx.date);
        const shifted = shiftDate(d);
        const tabName = getTabForDate(shifted);

        if (!writes[tabName]) writes[tabName] = {};
        const sheet = writes[tabName];

        const nextRow = Object.keys(sheet).filter(isDateColumnKey).length + 5;
        sheet[`A${nextRow}`] = toExcelSerial(shifted.getUTCFullYear(), shifted.getUTCMonth() + 1, shifted.getUTCDate());
        if (tx[nameField]) sheet[`B${nextRow}`] = tx[nameField];
        if (tx.reference) sheet[`C${nextRow}`] = tx.reference;
        if (tx.description) sheet[`D${nextRow}`] = tx.description;
        // The column's drop-down lists the code letters in upper case (row 4),
        // so a letter written here reads as one a person picked from it. The
        // analysis formulas compare the letter in either case.
        sheet[`E${nextRow}`] = (tx.code || codeDefault).toUpperCase();
        sheet[`F${nextRow}`] = tx.amount;
        if (tx.received !== undefined) sheet[`${RECEIVED_COLUMN}${nextRow}`] = tx.received;
        if (tx.account) sheet[`${ACCOUNT_ID_COLUMN}${nextRow}`] = tx.account;
        if (writeExtraColumns) writeExtraColumns(sheet, nextRow, tx);
      }
    }
  }

  // A contractor customer withholds tax from this company's own invoice.
  // Column V is the sales journal's CIS column ("Sub contractors only / CIS
  // Tax Deducted", verified against the template: V1 = SUM(V5:V300)).
  // TrialBalance reads V1 twice: row 20 takes it off trade debtors
  // ([3]<Month>!$F$1-[3]<Month>!$V$1) and row 32 gives it back against the
  // CIS creditor ([3]<Month>!$V$1), so the deduction moves from the
  // customer's ledger to HMRC's without either side of the books moving.
  // G4 on the first Sales tab, the month after the year end, is the VAT Flat
  // Rate Scheme marker: every later tab quotes it, a sale's VAT becomes its
  // gross times the marker / 100, the Purchases rate cells read nil and the VAT
  // returns put the gross turnover in box 6. Nil leaves the sheet standard
  // rated, and a tab where the percentage changes takes its own.
  for (const [index, percent] of vatFlatRateMarkers(scenario)) {
    salesWrites[SHORT_MONTHS[(targetStartMonth + index) % 12]] = { G4: percent };
  }

  if (scenario.sales) {
    processJournal(scenario.sales, salesWrites, "customer", "a", (sheet, row, tx) => {
      // A zero-rated or exempt sale carries no output VAT, so its VAT cell is
      // nil and the row's net is its gross; a sale that states its VAT carries that.
      if (writtenVatCell(tx) !== undefined) sheet[`G${row}`] = writtenVatCell(tx);
      if (tx.cis_deduction) sheet[`V${row}`] = tx.cis_deduction;
    });
  }

  // A purchase from a CIS sub-contractor carries the tax the company withheld
  // from it and pays over to HMRC. Column AK is the journal's CIS
  // certificates column ("Tax Paid", verified against the template: AK1 =
  // SUM(AK5:AK300), the header row reading "Contractors / CIS Certificates").
  // TrialBalance reads AK1 twice: row 32 takes it as the CIS creditor
  // (-[2]<Month>!$AK$1) and row 28 gives it back off trade creditors
  // (-[2]<Month>!$F$1+[2]<Month>!$AK$1), so the withheld tax moves from the
  // sub-contractor's ledger to HMRC's without either side of the books
  // moving.
  if (scenario.purchases) {
    processJournal(scenario.purchases, purchasesWrites, "supplier", "g", (sheet, row, tx) => {
      // A zero-rated or exempt line, or a loan's arrangement fee, carries no
      // input VAT, so its VAT cell is nil and the row's net is its gross; a
      // purchase that states its VAT carries that.
      if (writtenVatCell(tx) !== undefined) sheet[`G${row}`] = writtenVatCell(tx);
      if (tx.cis_deduction) sheet[`AK${row}`] = tx.cis_deduction;
      // Under the Flat Rate Scheme the VAT return takes a reverse charge
      // purchase from this column: its VAT to boxes 1 and 4, its amount to 7.
      if (tx.reverse_charge_vat !== undefined) sheet[`${REVERSE_CHARGE_VAT_COLUMNS.ltd.journal}${row}`] = tx.reverse_charge_vat;
    });
  }

  // Business Details (in Financialaccounts.xlsx hub, OpenAccounts sheet).
  // Column E holds the company's own details, the registered office address
  // sits in J3:J6 with the postcode in N6, and the CT603 tax reference in O3.
  const hubWrites = {};
  if (scenario.business || scenario.metadata) {
    if (!hubWrites.OpenAccounts) hubWrites.OpenAccounts = {};
    const bd = hubWrites.OpenAccounts;
    const biz = scenario.business || {};
    bd.E2 = biz.name || scenario.metadata?.name || "";
    if (biz.company_number) bd.E3 = biz.company_number;
    if (biz.phone) bd.E4 = biz.phone;
    if (biz.description) bd.E8 = biz.description;
    if (biz.address) bd.J3 = biz.address;
    if (biz.town) bd.J4 = biz.town;
    if (biz.postcode) bd.N6 = biz.postcode;
    if (biz.utr) bd.O3 = biz.utr;
    // The exempt distributions received, which the corporation tax
    // computation adds to taxable profits before it tests the marginal relief
    // limits. Written even when it is none, for the same reason Admin P14 is.
    bd[OPENACCOUNTS_FRANKED_INVESTMENT_INCOME_CELL] = biz.franked_investment_income ?? 0;

    // The directors who sign the accounts, from the officers Companies House
    // knows about; a company secretary is an officer who signs nothing here,
    // and a director who has resigned is no longer there to sign.
    const directors = registerOfficers(scenario).filter(
      (officer) => !SECRETARY_ROLE.test(officer.role || "") && officer.resigned === undefined,
    );
    if (directors[0]?.name) bd.E5 = directors[0].name;
    if (directors[1]?.name) bd.E6 = directors[1].name;

    // The called up share capital line names the issued shares, which the
    // register of members holds. A register whose shares carry different
    // nominal values has no single line to state, so the template's stays.
    const shareCapitalLabel = calledUpShareCapitalLabel(scenario.members);
    if (shareCapitalLabel) {
      if (!hubWrites.PubBalSht) hubWrites.PubBalSht = {};
      hubWrites.PubBalSht[PUBBALSHT_SHARE_CAPITAL_LABEL_CELL] = shareCapitalLabel;
    }

    // The number of companies associated with this one, which divides both
    // marginal relief limits. Written even when it is none: a blank cell and a
    // stated zero mean the same to the sheet's arithmetic, but only the stated
    // zero comes back when the package is read, and the JS engine states it
    // either way. Leaving it blank makes the two halves of the roundtrip
    // disagree about a cell they agree on the value of.
    if (!hubWrites.Admin) hubWrites.Admin = {};
    hubWrites.Admin.P14 = biz.associated_companies ?? 0;
    // The framework the accounts follow, which the deferred tax provision
    // (CorporationTax K43) reads.
    hubWrites.Admin[ADMIN_ACCOUNTS_FRAMEWORK_CELL] = biz.accounts_framework === "frs102-section-1a" ? "FRS 102 Section 1A" : "FRS 105";
  }

  // A business that is not registered for VAT charges no VAT: the hub's Admin
  // rate cells hold 0, the first Sales month reads that rate through its link
  // and the rest of the book follows the Sales chain.
  if (rate !== VAT_RATE) {
    if (!hubWrites.Admin) hubWrites.Admin = {};
    for (const cell of ADMIN_VAT_RATE_CELLS) hubWrites.Admin[cell] = rate * 100;
  }

  // Opening balance sheet (OpenAccounts)
  if (scenario.opening_balance) {
    if (!hubWrites.OpenAccounts) hubWrites.OpenAccounts = {};
    writeOpeningBalance(hubWrites.OpenAccounts, scenario.opening_balance);
  }
  // The previous year's profit and loss account (OpenAccounts E43 to E84).
  if (scenario.prior_year_profit_and_loss) {
    if (!hubWrites.OpenAccounts) hubWrites.OpenAccounts = {};
    for (const [key, row] of Object.entries(PRIOR_YEAR_PROFIT_AND_LOSS_ROWS)) {
      const value = scenario.prior_year_profit_and_loss[key];
      if (value !== undefined) hubWrites.OpenAccounts[`E${row}`] = value;
    }
  }
  if (hubWrites.OpenAccounts) hubWrites.OpenAccounts = inSheetOrder(hubWrites.OpenAccounts);

  // In-year journal lines (Journals sheet), one row each, dated on the
  // package's own period like every other entry.
  if (scenario.journals?.length) {
    const capacity = JOURNALS_LAST_ROW - JOURNALS_FIRST_ROW + 1;
    if (scenario.journals.length > capacity) {
      throw new Error(`The book has ${scenario.journals.length} in-year journal lines; the Journals sheet takes ${capacity}`);
    }
    const sheet = {};
    const serialOf = (date) => {
      const shifted = shiftDate(parseDate(date));
      return toExcelSerial(shifted.getUTCFullYear(), shifted.getUTCMonth() + 1, shifted.getUTCDate());
    };
    scenario.journals.forEach((journal, index) => {
      const row = JOURNALS_FIRST_ROW + index;
      sheet[`${JOURNALS_COLUMNS.date}${row}`] = serialOf(journal.date);
      if (journal.reference) sheet[`${JOURNALS_COLUMNS.reference}${row}`] = journal.reference;
      const account = Number(journal.account);
      sheet[`${JOURNALS_COLUMNS.account}${row}`] = Number.isNaN(account) ? journal.account : account;
      if (journal.debit) sheet[`${JOURNALS_COLUMNS.debit}${row}`] = journal.debit;
      if (journal.credit) sheet[`${JOURNALS_COLUMNS.credit}${row}`] = journal.credit;
      if (journal.reason) sheet[`${JOURNALS_COLUMNS.reason}${row}`] = journal.reason;
      if (journal.reverse_on) sheet[`${JOURNALS_COLUMNS.reverseOn}${row}`] = serialOf(journal.reverse_on);
    });
    hubWrites[JOURNALS_SHEET] = sheet;
  }

  // Companysecretary.xlsx: the charges register, the share register and the
  // board minute. Each member row carries the nominal value
  // of a share the scenario states for it.
  const companysecretaryWrites = {};
  if (scenario.charges) {
    companysecretaryWrites["Charges&Debentures"] = {};
    const register = companysecretaryWrites["Charges&Debentures"];
    scenario.charges.forEach((charge, index) => {
      const row = CHARGE_REGISTER_ROWS[index];
      if (row === undefined) return;
      const date = parseDate(charge.date);
      register[`${CHARGE_REGISTER_COLUMNS.date}${row}`] = toExcelSerial(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
      register[`${CHARGE_REGISTER_COLUMNS.asset}${row}`] = charge.asset;
      register[`${CHARGE_REGISTER_COLUMNS.valuation}${row}`] = charge.valuation;
      register[`${CHARGE_REGISTER_COLUMNS.holder}${row}`] = charge.holder;
      register[`${CHARGE_REGISTER_COLUMNS.terms}${row}`] = charge.terms;
      const confirmed = parseDate(charge.board_meeting);
      register[`${CHARGE_REGISTER_COLUMNS.boardMeeting}${row}`] = toExcelSerial(
        confirmed.getUTCFullYear(),
        confirmed.getUTCMonth() + 1,
        confirmed.getUTCDate(),
      );
    });
  }
  if (scenario.members) {
    companysecretaryWrites.RegisterofMembers = {};
    const register = companysecretaryWrites.RegisterofMembers;
    scenario.members.forEach((member, index) => {
      const row = REGISTER_MEMBER_ROWS[index];
      if (row === undefined) return;
      register[`${REGISTER_MEMBER_COLUMNS.name}${row}`] = member.name;
      register[`${REGISTER_MEMBER_COLUMNS.nominalValue}${row}`] = member.nominal_value;
      register[`${REGISTER_MEMBER_COLUMNS.shares}${row}`] = member.shares;
      if (member.amount_unpaid !== undefined) register[`${REGISTER_MEMBER_COLUMNS.amountUnpaid}${row}`] = member.amount_unpaid;
      if (member.acquired) {
        const acquired = parseDate(member.acquired);
        register[`${REGISTER_MEMBER_COLUMNS.acquired}${row}`] = toExcelSerial(
          acquired.getUTCFullYear(),
          acquired.getUTCMonth() + 1,
          acquired.getUTCDate(),
        );
      }
    });
  }

  // Register of directors and secretary, and directors' interests: every
  // officer the book declares, in the order it declares them. A missing
  // entry here is a Companies House problem, not an arithmetic one, so this
  // only ever writes what the scenario actually names.
  const directors = registerOfficers(scenario);
  if (directors.length > 0) {
    const biz = scenario.business || {};
    const officerAddress = [biz.address, biz.town, biz.postcode].filter(Boolean).join(", ") || undefined;

    companysecretaryWrites["Directors&Secretary"] = {};
    const officers = companysecretaryWrites["Directors&Secretary"];
    directors.forEach((director, index) => {
      const row = DIRECTOR_SECRETARY_OFFICER_ROWS[index];
      if (row === undefined) return;
      officers[`${DIRECTOR_SECRETARY_COLUMNS.name}${row}`] = director.name;
      if (officerAddress) officers[`${DIRECTOR_SECRETARY_COLUMNS.address}${row}`] = officerAddress;
      if (director.appointed) {
        const appointed = parseDate(director.appointed);
        officers[`${DIRECTOR_SECRETARY_COLUMNS.appointed}${row}`] = toExcelSerial(
          appointed.getUTCFullYear(),
          appointed.getUTCMonth() + 1,
          appointed.getUTCDate(),
        );
      }
      // The capacity the officer was appointed in, over whichever
      // placeholder the row it lands on happens to carry.
      officers[`${DIRECTOR_SECRETARY_COLUMNS.capacity}${row}`] = director.role || "Director";
    });

    companysecretaryWrites.DirectorsInterests = {};
    const interests = companysecretaryWrites.DirectorsInterests;
    directors.forEach((director, index) => {
      const row = DIRECTORS_INTERESTS_ROWS[index];
      if (row === undefined) return;
      interests[`${DIRECTORS_INTERESTS_COLUMNS.name}${row}`] = director.name;
      if (officerAddress) interests[`${DIRECTORS_INTERESTS_COLUMNS.address}${row}`] = officerAddress;
      const holding = (scenario.members || []).find((member) => member.name === director.name);
      if (holding?.acquired) {
        const acquired = parseDate(holding.acquired);
        interests[`${DIRECTORS_INTERESTS_COLUMNS.registered}${row}`] = toExcelSerial(
          acquired.getUTCFullYear(),
          acquired.getUTCMonth() + 1,
          acquired.getUTCDate(),
        );
      }
    });
  }

  // The dividend the board declared, on the minute the directors' report and
  // the trial balance both read. The meeting sits inside the accounting
  // period, so its date shifts with the rest of the book.
  if (scenario.dividend) {
    const minuted = shiftDate(parseDate(scenario.dividend.board_meeting));
    companysecretaryWrites.Boardmeeting = {
      [BOARD_MINUTE_CELLS.date]: toExcelSerial(minuted.getUTCFullYear(), minuted.getUTCMonth() + 1, minuted.getUTCDate()),
      [BOARD_MINUTE_CELLS.dividendDeclared]: scenario.dividend.declared,
    };
  }

  // The opening and closing ledgers (Sales.xlsx and Purchases.xlsx). Each
  // sheet takes an entry a row from row 5: A the date, B the counterparty, C
  // the invoice and F the amount including VAT, which C1 ("Total in C1
  // should equal F1") checks against the balance sheet. G and H work out the
  // VAT and the net amount from F. The opening entries are dated the day
  // before the package's period opens, the closing entries its last day.
  const periodStartIndex = targetStartYear ? (targetStartYear + 1) * 12 + (yem - 1) - 11 : null;
  const ledgerDate = (timing) => {
    if (periodStartIndex === null) return undefined;
    const year = Math.floor(periodStartIndex / 12);
    const month = periodStartIndex % 12;
    const day = timing === "opening" ? new Date(Date.UTC(year, month, 0)) : new Date(Date.UTC(year, month + 12, 0));
    return toExcelSerial(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate());
  };
  // What the bank books as received or paid in the year against an invoice
  // brought forward. The sheet counts the days a row with F - K not nil stays
  // unpaid, so an opening invoice settled in the year states its settlement.
  const settledInYear = (entry, name, direction, code) => {
    if (!entry.invoice) return 0;
    const settled = Object.values(scenario.bank || {})
      .flat()
      .filter((tx) => tx.reference === entry.invoice && tx.source === name && tx.direction === direction && tx.code === code)
      .reduce((total, tx) => total + tx.amount, 0);
    return Math.min(Math.round(settled * 100) / 100, entry.amount);
  };
  const writeLedger = (writes, sheetName, entries, nameField, timing, settlement) => {
    if (!entries) return;
    if (!writes[sheetName]) writes[sheetName] = {};
    const sheet = writes[sheetName];
    const date = ledgerDate(timing);
    entries.forEach((entry, index) => {
      const row = 5 + index;
      if (date !== undefined) sheet[`A${row}`] = date;
      sheet[`B${row}`] = entry[nameField];
      if (entry.invoice) sheet[`C${row}`] = entry.invoice;
      sheet[`F${row}`] = entry.amount;
      const settled = settlement ? settledInYear(entry, entry[nameField], settlement.direction, settlement.code) : 0;
      if (settled > 0) sheet[`${RECEIVED_COLUMN}${row}`] = settled;
    });
  };
  writeLedger(salesWrites, "OpeningDebtors", scenario.opening_debtors, "customer", "opening", { direction: "in", code: "DR" });
  writeLedger(salesWrites, "ClosingDebtors", scenario.closing_debtors, "customer", "closing");
  writeLedger(purchasesWrites, "OpeningCreditors", scenario.opening_creditors, "supplier", "opening", {
    direction: "out",
    code: "CR",
  });
  writeLedger(purchasesWrites, "ClosingCreditors", scenario.closing_creditors, "supplier", "closing");

  // Stock (Financialaccounts.xlsx Stock sheet). The opening figure reaches the
  // sheet from the opening balance sheet (D6 and AB6 both read
  // OpenAccounts!E15), so the only entry a year needs is the physical stock
  // count. The sheet takes that in the ACTUAL STOCK VALUE column against the
  // month end it was counted at; the difference from the calculated value
  // becomes the stock loss adjustment in column Z, which is what the trial
  // balance reads as the year's stock movement. Column B holds the month-end
  // dates, so writing the count there moves no stock at all.
  //
  // The calculated side needs one more entry. Column F ("Direct Material
  // BOUGHT") reads the month's materials purchases only while at least one
  // of the stock percentages H4, N4 or T4 is set, and column L values the
  // materials sold as that percentage of the month's net sales. With all
  // three left at zero the sheet buys and sells nothing and the calculated
  // stock never leaves the opening figure.
  if (scenario.stock && scenario.stock.closing !== undefined) {
    if (!hubWrites.Stock) hubWrites.Stock = {};
    if (scenario.stock.materials_percent !== undefined) hubWrites.Stock[STOCK_MATERIALS_PERCENT_CELL] = scenario.stock.materials_percent;
    hubWrites.Stock[STOCK_FINAL_COUNT_CELL] = scenario.stock.closing;
    if (scenario.stock.closing_selling_price !== undefined)
      hubWrites.Stock[STOCK_SELLING_PRICE_CELL] = scenario.stock.closing_selling_price;
  }

  // Payslips.xlsx employee details (same layout as SE: 5 blocks at 26-row intervals)
  const payslipsWrites = {};
  if (scenario.employees) {
    payslipsWrites.Employee = writePayslipsEmployee(scenario, { payrollStart, payrollOpened, shiftDate });
  }

  // Payslips.xlsx monthly payroll data, on the month tab's own monthly block.
  if (scenario.payroll) {
    for (const entries of Object.values(scenario.payroll)) {
      if (entries.length === 0) continue;
      // The tab follows the pay date, the same rule the other journals use, so
      // the date the tab shows is always the date the tab was chosen from.
      const paidOn = shiftDate(parseDate(entries[0].date));
      const tabName = getTabForDate(paidOn);
      const blockRow = monthlyPayrollBlockRow((SHORT_MONTHS.indexOf(tabName) - targetStartMonth + 12) % 12);

      if (!payslipsWrites[tabName]) payslipsWrites[tabName] = {};
      const sheet = payslipsWrites[tabName];
      sheet[`M${blockRow + 1}`] = toExcelSerial(paidOn.getUTCFullYear(), paidOn.getUTCMonth() + 1, paidOn.getUTCDate());
      // Each line of the block reads its name and director flag from the
      // Employee sheet block at the same position, so a payslip goes on its
      // own employee's line, and two payslips of one employee share it.
      const lines = payslipLines(scenario.employees || [], entries);
      for (let i = 0; i < lines.length; i++) {
        if (!lines[i]) continue;
        const row = blockRow + 3 + i;
        const e = lines[i].entry;
        if (e.name) sheet[`F${row}`] = e.name;
        // Column D is the block's own "Tax Code" column, headed in D3 and
        // read by no formula, so the code the employee is taxed under
        // reaches the payslip it belongs on.
        if (e.taxCode) sheet[`D${row}`] = e.taxCode;
        sheet[`M${row}`] = e.grossPay;
        sheet[`N${row}`] = e.incomeTax;
        sheet[`O${row}`] = e.employeeNI;
        sheet[`R${row}`] = e.netPay;
        // Column P is the block's student loan column, which the month's row 1
        // totals and the PAYE schedule adds to what HMRC is paid.
        if (e.studentLoan) sheet[`${PAYSLIPS_DEDUCTION_COLUMNS.studentLoan}${row}`] = e.studentLoan;
        // Q is the block's other deductions column: the employee's pension and
        // any other deduction from net pay. H is the statutory pay inside the
        // gross, with its kind in G, which the tab's recovery cells read.
        if (e.otherDeductions) sheet[`${PAYSLIPS_DEDUCTION_COLUMNS.otherDeductions}${row}`] = e.otherDeductions;
        if (e.statutoryPayKind) {
          sheet[`${PAYSLIPS_DEDUCTION_COLUMNS.statutoryPayKind}${row}`] = e.statutoryPayKind;
          sheet[`${PAYSLIPS_DEDUCTION_COLUMNS.statutoryPay}${row}`] = e.statutoryPay;
        }
        // Column S is a blank spacer in the template (self-closing, no
        // formula, never summed) -- the payslip's own reference goes there,
        // since nothing else on the row reads it; column T is the real
        // employer-NI data entry cell -- the block's own total row sums it
        // into T1, which WagesInterface!H reads. Verified against the
        // template.
        if (e.reference) sheet[`S${row}`] = e.reference;
        sheet[`T${row}`] = e.employerNI;
        if (e.accountMainID) sheet[`${ACCOUNT_ID_COLUMN}${row}`] = e.accountMainID;
      }
    }
    // WagesInterface takes what the month tabs have no column for: the
    // employer's pension, split between the employees' and directors' blocks
    // as the tabs split the pay, and in the employees' row the Class 1A NI and
    // the Employment Allowance and CIS deductions set off against PAYE.
    const wages = {};
    const add = (cell, amount) => {
      if (amount) wages[cell] = (wages[cell] || 0) + amount;
    };
    const monthIndexOfTab = (tabName) => (SHORT_MONTHS.indexOf(tabName) - targetStartMonth + 12) % 12;
    for (const entries of Object.values(scenario.payroll)) {
      if (entries.length === 0) continue;
      const index = monthIndexOfTab(getTabForDate(shiftDate(parseDate(entries[0].date))));
      entries.forEach((e) => {
        const director = isDirectorsPayslip(scenario.employees || [], e);
        add(`N${(director ? WAGES_INTERFACE_DIRECTOR_FIRST_ROW : WAGES_INTERFACE_EMPLOYEE_FIRST_ROW) + index}`, e.pensionEmployer);
        add(`O${WAGES_INTERFACE_EMPLOYEE_FIRST_ROW + index}`, e.class1ANI);
      });
    }
    for (const [monthKey, setOffs] of Object.entries(scenario.payroll_set_offs || {})) {
      const bookMonth = SHORT_MONTHS.findIndex((month) => month.toLowerCase() === monthKey);
      const index = monthIndexOfTab(SHORT_MONTHS[(((bookMonth + monthOffset) % 12) + 12) % 12]);
      add(`P${WAGES_INTERFACE_EMPLOYEE_FIRST_ROW + index}`, setOffs.employmentAllowance);
      add(`Q${WAGES_INTERFACE_EMPLOYEE_FIRST_ROW + index}`, setOffs.cisSetOff);
    }
    if (Object.keys(wages).length > 0) hubWrites.WagesInterface = wages;

    payslipsWrites[PAYSLIP_PRINT_SHEET] = {
      [PAYSLIP_PRINT_CELLS.frequency]: "M",
      [PAYSLIP_PRINT_CELLS.period]: PAYSLIP_PRINT_PERIOD,
    };
  }

  // Fixedassets.xlsx Schedule — assets owned at the year start, assets
  // bought during the year, and disposals.
  const fixedAssetsWrites = {};
  const existingAssetRowsUsed = [];
  // What sits on each row the Schedule fills, in the same order as the rows:
  // the asset brought forward, the purchase or the lease.
  const existingAssetsSeated = [];

  if (scenario.opening_fixed_assets) {
    fixedAssetsWrites.Schedule = {};
    const fa = fixedAssetsWrites.Schedule;
    const nextIndex = {};
    for (const asset of scenario.opening_fixed_assets) {
      const layout = SCHEDULE_ASSET_CLASSES[asset.category];
      if (!layout) {
        throw new Error(`Opening fixed assets name asset class "${asset.category}", which the Schedule has no block for`);
      }
      const blockKey = asset.car ? "car" : asset.category;
      const blockRows = asset.car ? SCHEDULE_CAR_EXISTING_ROWS : layout.existingRows;
      const index = nextIndex[blockKey] || 0;
      const row = blockRows[index];
      if (row === undefined) {
        throw new Error(`More opening ${blockKey} assets than the Schedule's ${blockRows.length} rows for that class`);
      }
      nextIndex[blockKey] = index + 1;
      if (asset.description) fa[`C${row}`] = asset.description;
      fa[`E${row}`] = asset.cost;
      if (asset.acc_dep) fa[`F${row}`] = asset.acc_dep;
      // Column O is the written down TAX value brought forward, the figure
      // the capital allowance columns work from. The schedule computes a
      // disposal's balancing allowance as that value less the sale proceeds,
      // so an asset sold in the year without one leaves the whole capital
      // allowance block, and every figure downstream of it, in error.
      if (asset.tax_wdv) fa[`O${row}`] = asset.tax_wdv;
      if (asset.impairment) fa[`${SCHEDULE_IMPAIRMENT_COLUMN}${row}`] = asset.impairment;
      if (asset.depreciation_rate !== undefined) fa[`${SCHEDULE_OWN_RATE_COLUMN}${row}`] = asset.depreciation_rate;
      if (asset.lease_id) {
        fa[`D${row}`] = asset.lease_id;
        Object.assign(
          fa,
          leasedAssetMarkers(
            scenario.leases?.find((lease) => lease.id === asset.lease_id),
            row,
          ),
        );
      }
      existingAssetRowsUsed.push(row);
      existingAssetsSeated.push(asset);
    }
  }

  // Assets bought during the year are the "fa"-coded purchases. The same
  // amounts also reach the trial balance through Purchases.xlsx's own fa
  // analysis column, so the Schedule and the ledger have to agree — that is
  // what FAreconciliation compares.
  const assetPurchases = [];
  if (scenario.purchases) {
    for (const transactions of Object.values(scenario.purchases)) {
      for (const tx of transactions) if (tx.code === "fa") assetPurchases.push(tx);
    }
  }
  // A purchase goes to the new-asset rows of the class its fixed asset
  // names, where the loader has put one on it, and to the New Plant &
  // Machinery rows otherwise; a car goes to the new-car rows. A rate the
  // asset states for itself goes in column AH, which the row's H takes in
  // place of the class rate.
  const newAssetRowsUsed = [];
  const newAssetsSeated = [];
  const usedNewRowsByClass = {};
  if (assetPurchases.length > 0) {
    if (!fixedAssetsWrites.Schedule) fixedAssetsWrites.Schedule = {};
    const fa = fixedAssetsWrites.Schedule;
    let carIndex = 0;
    assetPurchases.forEach((tx) => {
      let row;
      if (tx.asset_class === "car") {
        row = SCHEDULE_NEW_CAR_ROWS[carIndex++];
        if (row === undefined)
          throw new Error(`${carIndex} car purchases exceed the ${SCHEDULE_NEW_CAR_ROWS.length} Schedule new-car rows`);
      } else {
        const assetClass = tx.asset_category ?? SCHEDULE_NEW_ASSET_CLASS;
        const layout = SCHEDULE_ASSET_CLASSES[assetClass];
        if (!layout) throw new Error(`An "fa" purchase names asset class "${assetClass}", which the Schedule has no block for`);
        const index = usedNewRowsByClass[assetClass] || 0;
        row = layout.newRows[index];
        if (row === undefined) {
          throw new Error(
            `${index + 1} "fa" ${assetClass} purchases exceed the Schedule's ${layout.newRows.length} new-asset rows for that class`,
          );
        }
        usedNewRowsByClass[assetClass] = index + 1;
      }
      const d = shiftDate(parseDate(tx.date));
      fa[`B${row}`] = toExcelSerial(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
      if (tx.supplier) fa[`C${row}`] = tx.supplier;
      // A zero-rated or exempt purchase carries no input VAT, so its cost is its gross.
      fa[`E${row}`] = tx.vat_exempt ? tx.amount : netOfVat(tx.amount, transactionVatRate(tx, rate));
      if (tx.depreciation_rate !== undefined) fa[`${SCHEDULE_OWN_RATE_COLUMN}${row}`] = tx.depreciation_rate;
      newAssetRowsUsed.push(row);
      newAssetsSeated.push(tx);
    });
  }

  // A lease on the balance sheet that starts in the year puts its asset on
  // a new-asset row of its class, after that class's purchases, at the
  // liability at commencement plus the initial direct costs. Unless the
  // lease is a long funding lease the lessee claims no capital allowance on
  // the asset; a long funding lease claims writing-down allowances only. The
  // row's annual investment allowance rate is nil either way. The rows
  // the purchases above took in each class come first.
  const leaseAssets = (scenario.leases || []).filter((lease) => lease.commences_in_year && leaseAtCommencement(lease).assetCost > 0);
  if (leaseAssets.length > 0) {
    if (!fixedAssetsWrites.Schedule) fixedAssetsWrites.Schedule = {};
    const fa = fixedAssetsWrites.Schedule;
    const usedByClass = { ...usedNewRowsByClass };
    for (const lease of leaseAssets) {
      const assetClass = SCHEDULE_ASSET_CLASSES[lease.asset_class] ? lease.asset_class : SCHEDULE_NEW_ASSET_CLASS;
      const index = usedByClass[assetClass] || 0;
      const row = SCHEDULE_ASSET_CLASSES[assetClass].newRows[index];
      if (row === undefined) throw new Error(`Lease ${lease.id} has no free ${assetClass} new-asset row on the Schedule`);
      usedByClass[assetClass] = index + 1;
      const d = shiftDate(parseDate(lease.commencement));
      fa[`B${row}`] = toExcelSerial(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
      if (lease.description) fa[`C${row}`] = lease.description;
      if (lease.id) fa[`D${row}`] = lease.id;
      fa[`E${row}`] = leaseAtCommencement(lease).assetCost;
      fa[`P${row}`] = 0;
      Object.assign(fa, leasedAssetMarkers(lease, row));
      newAssetRowsUsed.push(row);
      newAssetsSeated.push(lease);
    }
  }

  // The lease register (Fixedassets.xlsx Leases): one lease a row from row
  // 4, left to right; the sheet works out the rest.
  if (scenario.leases?.length > 0) {
    if (scenario.leases.length > LEASE_ROWS.length) {
      throw new Error(`cellWrites: ${scenario.leases.length} leases but only ${LEASE_ROWS.length} Leases rows`);
    }
    const sheet = {};
    scenario.leases.forEach((lease, index) => {
      const row = LEASE_ROWS[index];
      const d = shiftDate(parseDate(lease.commencement));
      if (lease.id) sheet[`B${row}`] = lease.id;
      if (lease.description) sheet[`C${row}`] = lease.description;
      if (lease.asset_class) sheet[`D${row}`] = lease.asset_class;
      sheet[`E${row}`] = toExcelSerial(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
      sheet[`F${row}`] = lease.term_months;
      sheet[`G${row}`] = lease.payment;
      sheet[`H${row}`] = lease.payments_a_year;
      sheet[`I${row}`] = lease.advance ? 1 : 0;
      sheet[`J${row}`] = lease.rate;
      if (lease.initial_direct_costs) sheet[`K${row}`] = lease.initial_direct_costs;
      sheet[`L${row}`] = lease.on_balance_sheet ? 1 : 0;
      sheet[`AF${row}`] = lease.long_funding ? 1 : 0;
      sheet[`AG${row}`] = lease.ownership_passes ? 1 : 0;
    });
    fixedAssetsWrites.Leases = sheet;
  }
  // The loan register (Fixedassets.xlsx Loans): one loan a row from row 4.
  if (scenario.loans?.length > 0) {
    if (scenario.loans.length > LOAN_ROWS.length) {
      throw new Error(`cellWrites: ${scenario.loans.length} loans but only ${LOAN_ROWS.length} Loans rows`);
    }
    const sheet = {};
    scenario.loans.forEach((loan, index) => {
      const row = LOAN_ROWS[index];
      const d = shiftDate(parseDate(loan.start));
      if (loan.id) sheet[`B${row}`] = loan.id;
      if (loan.lender) sheet[`C${row}`] = loan.lender;
      sheet[`D${row}`] = loan.principal;
      if (loan.arrangement_fees) sheet[`E${row}`] = loan.arrangement_fees;
      sheet[`F${row}`] = toExcelSerial(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
      sheet[`G${row}`] = loan.term_months;
      sheet[`H${row}`] = loan.annual_rate;
      if (loan.repayment) sheet[`I${row}`] = loan.repayment;
      if (loan.payments_a_year) sheet[`J${row}`] = loan.payments_a_year;
    });
    fixedAssetsWrites.Loans = sheet;
  }

  // Disposals are the "fs"-coded sales. Each pairs with an asset already on
  // the Schedule, so the sheet's disposal formulas resolve the right asset's
  // cost and accumulated depreciation: a sale that names its asset takes that
  // asset's row, and one that names none the next row free, in declaration
  // order (pairDisposalsWithAssets). Assets brought forward come first; a
  // scenario that lists none still has this year's purchases to dispose of.
  // The sale of an intangible asset is the Intangibles sheet's, and pairs with
  // no Schedule row.
  const assetDisposals = [];
  if (scenario.sales) {
    for (const transactions of Object.values(scenario.sales)) {
      for (const tx of transactions) if (tx.code === "fs" && !tx.intangible_disposal) assetDisposals.push(tx);
    }
  }
  if (assetDisposals.length > 0) {
    if (!fixedAssetsWrites.Schedule) fixedAssetsWrites.Schedule = {};
    const fa = fixedAssetsWrites.Schedule;
    const disposalRows = [...existingAssetRowsUsed, ...newAssetRowsUsed];
    const seated = [...existingAssetsSeated, ...newAssetsSeated];
    const { assetOf, unpaired } = pairDisposalsWithAssets(assetDisposals, seated);
    if (unpaired.length > 0) {
      const { disposal, reason } = unpaired[0];
      throw new Error(
        reason === "unknownAsset"
          ? `The "fs" sale on ${disposal.date} names asset ${disposal.asset_id}, which has no row on the Schedule`
          : `${assetDisposals.length} "fs" disposals but only ${disposalRows.length} Schedule asset rows to attach them to`,
      );
    }
    assetDisposals.forEach((tx) => {
      const row = disposalRows[seated.indexOf(assetOf.get(tx))];
      const d = shiftDate(parseDate(tx.date));
      fa[`U${row}`] = toExcelSerial(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
      fa[`V${row}`] = tx.vat_exempt ? tx.amount : netOfVat(tx.amount, transactionVatRate(tx, rate));
    });
  }

  // Hire purchase agreements (Fixedassets.xlsx HPfinance sheet). Only two
  // rows are available for scenario agreements before the sheet's own
  // layout runs out: row 8 (the "New" block's working master, whose
  // monthly-payment formula was never broken) and row 10 (the first row
  // the #REF! repair fixes). B=agreement date, C=finance company,
  // D=reference, E=amount financed, F=admin charges, G=total interest,
  // H=term in months, L=supplier. Written left to right per row, matching
  // the Schedule writer above.
  const HP_AGREEMENT_ROWS = [8, 10];
  const hpFinanceWrites = {};
  if (scenario.hp_agreements) {
    const hp = hpFinanceWrites;
    if (scenario.hp_agreements.length > HP_AGREEMENT_ROWS.length) {
      throw new Error(
        `cellWrites: ${scenario.hp_agreements.length} hp_agreements but only ${HP_AGREEMENT_ROWS.length} HPfinance rows available`,
      );
    }
    scenario.hp_agreements.forEach((agreement, i) => {
      const row = HP_AGREEMENT_ROWS[i];
      const d = shiftDate(parseDate(agreement.date));
      hp[`B${row}`] = toExcelSerial(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
      hp[`C${row}`] = agreement.finance_company;
      hp[`D${row}`] = agreement.reference;
      hp[`E${row}`] = agreement.amount_financed;
      hp[`F${row}`] = agreement.admin_charges;
      hp[`G${row}`] = agreement.total_interest;
      hp[`H${row}`] = agreement.months;
      hp[`L${row}`] = agreement.supplier;
    });
    if (Object.keys(hpFinanceWrites).length > 0) fixedAssetsWrites.HPfinance = hpFinanceWrites;
  }

  // The intangible asset register (Fixedassets.xlsx Intangibles): one asset
  // a row from row 4, left to right. A blank useful life is ten years on the
  // sheet, so the writer states the life only when the register does.
  if (scenario.intangible_assets?.length > 0) {
    if (scenario.intangible_assets.length > INTANGIBLE_ASSET_ROWS.length) {
      throw new Error(
        `cellWrites: ${scenario.intangible_assets.length} intangible assets but only ${INTANGIBLE_ASSET_ROWS.length} Intangibles rows`,
      );
    }
    const sheet = {};
    const serial = (iso) => {
      const d = shiftDate(parseDate(iso));
      return toExcelSerial(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
    };
    scenario.intangible_assets.forEach((asset, index) => {
      const row = INTANGIBLE_ASSET_ROWS[index];
      if (asset.id) sheet[`B${row}`] = asset.id;
      if (asset.description) sheet[`C${row}`] = asset.description;
      if (asset.kind) sheet[`D${row}`] = asset.kind;
      sheet[`E${row}`] = serial(asset.acquired);
      if (asset.life !== undefined) sheet[`F${row}`] = asset.life;
      sheet[`G${row}`] = asset.cost;
      if (asset.acc_amort) sheet[`H${row}`] = asset.acc_amort;
      if (asset.disposed) sheet[`I${row}`] = serial(asset.disposed);
      if (asset.proceeds) sheet[`J${row}`] = asset.proceeds;
    });
    fixedAssetsWrites.Intangibles = sheet;
  }

  // Bank entries — one workbook per bank account, receipts and payments on
  // opposite sides of each month tab.
  //
  // The period's first day, in the same shifted frame as every "d" below:
  // the earliest of the scenario's own bank dates, shifted the same way "d"
  // is. An opening balance is the one bank line dated it, and the workbook
  // takes that as the account's A1 figure rather than as a statement line;
  // read a day out, the opening reads as a transfer and every transfer as an
  // opening.
  const bankDates = Object.values(scenario.bank || {}).flatMap((transactions) => transactions.map((tx) => shiftDate(parseDate(tx.date))));
  const periodStart = bankDates.length > 0 ? bankDates.reduce((earliest, date) => (date < earliest ? date : earliest)) : null;
  const bankFileWrites = {};
  if (scenario.bank) {
    const receiptRows = {};
    const paymentRows = {};

    for (const transactions of Object.values(scenario.bank)) {
      for (const tx of transactions) {
        const d = shiftDate(parseDate(tx.date));
        const tabName = getTabForDate(d);
        const acct = tx.account || "1200";
        const fileName = BANK_ACCOUNT_FILES[acct];
        if (!fileName) throw new Error(`Bank entry dated ${tx.date} names unknown account ${acct}`);
        if (!bankFileWrites[fileName]) bankFileWrites[fileName] = {};
        if (!bankFileWrites[fileName][tabName]) bankFileWrites[fileName][tabName] = {};
        const sheet = bankFileWrites[fileName][tabName];

        // BC on a bank entry marks the account's opening balance, which the
        // workbook takes in A1 rather than as a statement line -- but only
        // on the period's first day; a "BC" line any other day is an
        // ordinary transfer to or from the Cash account, analysed like any
        // other code below.
        if (isLtdOpeningBankLine(tx.code, d, periodStart)) {
          sheet.A1 = tx.amount;
          continue;
        }

        if (tx.direction !== "in" && tx.direction !== "out") {
          throw new Error(`Bank entry dated ${tx.date} (${tx.code} ${tx.amount}) has no direction`);
        }
        const layout = BANK_LAYOUTS[fileName];
        const placement = ltdBankPlacement(fileName, tx.direction === "in", tx.code, tx.amount);
        if (!placement.analysed) {
          throw new Error(`${fileName} analyses no ${tx.direction === "in" ? "receipt" : "payment"} under code ${tx.code}`);
        }
        const isReceipt = placement.receipt;
        const block = isReceipt ? layout.receipt : layout.payment;

        const rowKey = `${fileName}:${tabName}`;
        const rows = isReceipt ? receiptRows : paymentRows;
        if (!rows[rowKey]) rows[rowKey] = 6;
        const row = rows[rowKey]++;
        sheet[`${block.date}${row}`] = toExcelSerial(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
        if (tx.source) sheet[`${block.source}${row}`] = tx.source;
        if (tx.reference) sheet[`${block.reference}${row}`] = tx.reference;
        if (tx.description) sheet[`${block.comment}${row}`] = tx.description;
        sheet[`${block.code}${row}`] = tx.code;
        sheet[`${block.amount}${row}`] = placement.amount;
      }
    }
  }

  // A3 of a month tab is the balance on the bank statement at the month's
  // end, and A4 = A2 - A3 checks it against the tab's closing balance. A
  // statement balance the book records on the last day of a month goes there;
  // one recorded on another day has no cell on the tab.
  for (const statement of scenario.statement_balances || []) {
    const d = shiftDate(parseDate(statement.date));
    const nextDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1));
    if (nextDay.getUTCMonth() === d.getUTCMonth()) continue;
    const fileName = BANK_ACCOUNT_FILES[statement.account];
    if (!fileName) throw new Error(`Statement balance dated ${statement.date} names unknown account ${statement.account}`);
    const tabName = getTabForDate(d);
    if (!bankFileWrites[fileName]) bankFileWrites[fileName] = {};
    if (!bankFileWrites[fileName][tabName]) bankFileWrites[fileName][tabName] = {};
    bankFileWrites[fileName][tabName].A3 = statement.balance;
  }

  // Straddling VAT periods (Vatreturns.xlsx). A business registered for VAT on
  // a cycle that does not line up with its accounting year still has to return
  // the periods either side of it, and the workbook keeps a sales and a
  // purchases entry sheet for each. Nothing on these sheets reaches
  // Financialaccounts -- Vatreturns links Sales, Purchases and the hub, never
  // the other way -- so an entry here moves the VAT return and leaves the
  // trial balance alone.
  //
  // The purchases sheets carry a completeness warning in B2 that compares the
  // net total against expense analysis columns O:AK. Those columns exist on
  // the twelve month tabs but not on these sheets, so the warning fires for
  // any entry at all. Nothing reads it, so it is left unasserted.
  const vatReturnWrites = {};
  const straddlingOptions = { workbook: "Vatreturns.xlsx", shiftDate };
  if (scenario.vat_straddling_sales)
    writeStraddlingPeriod(vatReturnWrites, scenario.vat_straddling_sales, "S", "customer", STRADDLING_COLUMNS, straddlingOptions);
  if (scenario.vat_straddling_purchases)
    writeStraddlingPeriod(
      vatReturnWrites,
      scenario.vat_straddling_purchases,
      "P",
      "supplier",
      STRADDLING_PURCHASES_COLUMNS,
      straddlingOptions,
    );

  const salesinvoiceWrites = writeSalesinvoice(scenario, rate);

  const result = {
    "Sales.xlsx": salesWrites,
    "Purchases.xlsx": purchasesWrites,
  };
  if (Object.keys(vatReturnWrites).length > 0) result["Vatreturns.xlsx"] = vatReturnWrites;
  for (const [fileName, writes] of Object.entries(bankFileWrites)) {
    if (Object.keys(writes).length > 0) result[fileName] = writes;
  }
  if (Object.keys(hubWrites).length > 0) result["Financialaccounts.xlsx"] = hubWrites;
  if (Object.keys(payslipsWrites).length > 0) result["Payslips.xlsx"] = payslipsWrites;
  if (Object.keys(fixedAssetsWrites).length > 0) result["Fixedassets.xlsx"] = fixedAssetsWrites;
  if (Object.keys(companysecretaryWrites).length > 0) result["Companysecretary.xlsx"] = companysecretaryWrites;
  if (Object.keys(salesinvoiceWrites).length > 0) result["Salesinvoice.xlsx"] = salesinvoiceWrites;
  return result;
}

// A leased asset's Schedule markers: AF=1 when the lessee claims no capital
// allowances (the lease is not a long funding lease), which keeps its pool at
// nil and its depreciation out of the Corporation Tax add-back; AG holds the
// lease term when ownership does not pass, so the row depreciates over the
// shorter of the term and its useful life.
function leasedAssetMarkers(lease, row) {
  const markers = {};
  if (!lease?.long_funding) markers[`AF${row}`] = 1;
  if (lease && !lease.ownership_passes && lease.term_months > 0) markers[`AG${row}`] = lease.term_months;
  return markers;
}
