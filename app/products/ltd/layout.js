// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { mainWritingDownPercentForYearEnd } from "../../lib/tax/capital-allowances.js";

// ── Scenario cell writes ───────────────────────────────────────────────────
// Ltd Sales: E=code letter, F=gross amount
// Ltd Purchases: E=code letter, F=gross amount

// Month tab names for a given year-end month (1=Jan, 12=Dec)
// e.g. yearEndMonth=3 (Mar): ["Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec","Jan","Feb","Mar"]
// e.g. yearEndMonth=6 (Jun): ["Jul","Aug","Sep","Oct","Nov","Dec","Jan","Feb","Mar","Apr","May","Jun"]
export const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// TrialBalance's own closing-balance echo of each bank workbook (verified
// against the template: EJ22 = Current, EJ23 = Savings, EJ24 = Credit Card,
// EJ25 = Cash). PubBalSht!E12 "Cash at bank and in hand" reads these four
// cells plus EJ26 ("Intra Cash & Bank Transfers"), not the bank workbooks
// directly.
export const TRIAL_BALANCE_BANK_ECHO_CELLS = {
  "Currentaccount.xlsx": "EJ22",
  "Savingaccount.xlsx": "EJ23",
  "Creditcardaccount.xlsx": "EJ24",
  "Cashaccount.xlsx": "EJ25",
};

// ── Payslips.xlsx Admin: the payroll calendar ──────────────────────────────
// B2 carries the tax year's first day and every date under it is the row
// above plus one, so the whole calendar hangs off that one cell. Column C is
// the tax week, D the payroll month, F the week within that month, and A
// names the month by rotating B2's own month (A = TEXT(DATE(YEAR(B$2),
// MONTH(B$2)+(D-1), 1), "Mmm")).
//
// The calendar the columns follow is the tax calendar: week 1 is the five
// days from 6 April, every week after it is seven days, and the payroll
// months take four, four and five weeks a quarter with a sixth week on the
// last. That fixes the row each month opens on, and the week and date it
// opens with, from B2 alone.
export const PAYROLL_FIRST_WEEK_DAYS = 5;

export const PAYSLIPS_CALENDAR_FIRST_ROW = 2;

export const PAYSLIPS_CALENDAR_ANCHOR_CELL = "B2";

// ── Charges & Debentures register (Companysecretary.xlsx) ──────────────────
// Row 1 is the header, one charge per row after it: A the date of the
// transaction, B the assets charged, C the directors' valuation of those
// assets at the date of charging, D the holder, E the terms and F the date
// of the board meeting that confirmed it. The sheet carries no formulas at
// all, so every cell is an entry.
export const CHARGE_REGISTER_ROWS = [2, 3, 4, 5, 6];

export const CHARGE_REGISTER_COLUMNS = { date: "A", asset: "B", valuation: "C", holder: "D", terms: "E", boardMeeting: "F" };

// ── Register of members and the board minute (Companysecretary.xlsx) ───────
// The register runs one member a row from row 3: A the full name, C the date
// the shares were acquired, F the nominal value of each share and G the
// number held. F1 echoes F3, G1 sums G3:G19, and the directors' report quotes
// A3/G3 and A4/G4 a line each across the cross-file link.
//
// The board minute is a single resolution: F2 the date the meeting was held
// and E4 the dividend it declared. The trial balance reads E4 twice -- into
// the dividends creditor (EH31, negated) and into the profit distribution
// (EH48) -- so one declaration both charges the year's profit and raises the
// creditor the bank's DV payments settle.
export const REGISTER_MEMBER_ROWS = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19];

export const REGISTER_MEMBER_COLUMNS = { name: "A", acquired: "C", nominalValue: "F", shares: "G", amountUnpaid: "H" };

// The register's total of the amounts still to be paid on members' shares
// (=SUM(H3:H19)), which the trial balance reads as called up share capital
// not paid.
export const REGISTER_UNPAID_TOTAL = "H1";

export const BOARD_MINUTE_CELLS = { date: "F2", dividendDeclared: "E4" };

// ── Register of directors and directors' interests (Companysecretary.xlsx) ─
// Directors&Secretary carries one officer a row from row 2: A the full name,
// B the address, C the date of appointment, D the capacity, E the board
// meeting that confirmed it, F the date of resignation (verified against the
// XML row 1 headings). Rows 2 and 3 ship the template's own "Director" and
// "Company Secretary" placeholders in D, with "Incorporation registration"
// already in E2/E3; an officer writes its own capacity over whichever row it
// lands on, so the register reads in the order the book declares its
// officers rather than in the order the placeholders suggest.
//
// DirectorsInterests runs one row an officer from row 2, the template's own
// single placeholder row (D2/E2 pre-filled "None"). Column C is the date the
// officer's own shareholding was registered -- the same "acquired" date
// their row carries on RegisterofMembers, when they hold shares at all.
export const DIRECTOR_SECRETARY_COLUMNS = { name: "A", address: "B", appointed: "C", capacity: "D" };

export const DIRECTOR_SECRETARY_OFFICER_ROWS = [2, 3, 4, 5, 6, 7, 8];

export const DIRECTORS_INTERESTS_ROWS = [2, 3, 4, 5, 6];

export const DIRECTORS_INTERESTS_COLUMNS = { name: "A", address: "B", registered: "C" };

// ── Stock sheet layout ─────────────────────────────────────────────────────
// The Stock sheet runs a row per month end from row 8 to row 30 in steps of
// two, under an opening row 6 fed from the opening balance sheet. Column D
// carries the calculated value, column AB the physical count, and column Z
// the difference between them, which the trial balance reads as the month's
// stock movement. Row 30 is the last month of the year.

export const STOCK_FINAL_CALCULATED_CELL = "D30";

export const STOCK_FINAL_COUNT_CELL = "AB30";

// The estimated selling price less costs to complete and sell of the stock
// counted (AB32), and the write-down to it when it is below the count (Z32).
export const STOCK_SELLING_PRICE_CELL = "AB32";
export const STOCK_WRITE_DOWN_CELL = "Z32";

export const STOCK_FINAL_ADJUSTMENT_CELL = "Z30";

// The share of a product's net sales value that is direct materials. The
// sheet repeats H4 down its own product A column and reads the same cell for
// every month, and the materials-bought column stays switched off while H4,
// N4 and T4 are all zero.
export const STOCK_MATERIALS_PERCENT_CELL = "H4";

// The number of companies associated with this one, entered beside the
// corporation tax rates it divides. The only Admin cell cellWrites() fills;
// the rates beside it come from the tax data, not the book.
export const ADMIN_ASSOCIATED_COMPANIES_CELL = "P14";

// The accounts framework the writer enters, which the deferred tax
// provision (CorporationTax K43) reads.
export const ADMIN_ACCOUNTS_FRAMEWORK_CELL = "F23";
// The published balance sheet's called up share capital line, which names
// the issued shares from the register of members.
export const PUBBALSHT_SHARE_CAPITAL_LABEL_CELL = "C36";

// ── OpenAccounts layout ────────────────────────────────────────────────────
// Row 13 takes fixed assets as original cost (G:K) and accumulated
// depreciation (M:Q), one column per asset class, with net book value in E13.
// Row 18 splits the bank balances across G:J and totals them in E18, and
// row 26 splits the tax and social security creditors across G:I into E26.
// Everything else is a single figure in column E. The sheet's own audit
// checks (B13, B18, B26) compare each total against its parts, and E37
// checks the whole opening balance sheet balances.
//
// Column Q beside the directors' names carries the two corporation tax
// figures the journals cannot produce: Q5 the loss brought forward from the
// previous year, and Q6 the exempt distributions the company received, which
// the computation adds to taxable profits to reach augmented profits.

export const OPENACCOUNTS_FRANKED_INVESTMENT_INCOME_CELL = "Q6";

export const OPENING_BANK_COLUMNS = {
  current_account: "G",
  savings_account: "H",
  credit_card: "I",
  cash: "J",
};

export const OPENING_TAX_COLUMNS = {
  paye_due: "G",
  vat_due: "H",
  cis_due: "I",
};

// The part of E31 that the loans' registers say falls due within one year.
// TrialBalance D41 opens with it beside the hire purchase and lease parts,
// and D40 with the rest of E31, so the previous year's column splits as the
// year before closed.
export const OPENING_LOANS_WITHIN_ONE_YEAR_CELL = "G31";

export const OPENING_BALANCE_CELLS = {
  stock: "E15",
  trade_debtors: "E16",
  trade_creditors: "E20",
  net_wages_due: "E21",
  wage_deductions_due: "E22",
  dividends_due: "E23",
  corporation_tax: "E24",
  long_term_debtors: "E28",
  directors_loan: "E30",
  long_term_creditors: "E31",
  finance_lease_liabilities: "E31",
  loans_due_within_one_year: "E31",
  share_capital: "E33",
  retained_earnings: "E34",
  capital_reserves: "E35",
  pension_contributions_due: "E25",
  prepayments_accrued_income: "E17",
  accruals_deferred_income: "E27",
  doubtful_debts_provision: "E40",
  intangible_cost: "L13",
  intangible_amortisation: "R13",
  provisions_for_liabilities: "E36",
  deferred_tax: "E38",
  share_capital_not_paid: "E39",
};

// ── Financialaccounts.xlsx Journals sheet ──────────────────────────────────
// One row per in-year journal line from row 19 to row 318, naming its account
// by journal code. Columns I to K are the sheet's own formulas: the month,
// debit less credit, and whether the row's date falls outside the year. From
// column L each journal code has a column of its own, which takes the row's
// debit less credit under that code. Rows 3 to 14 total each column by month,
// for the trial balance, row 15 totals the year and row 16 is nil when the
// column agrees with its months and with the trial balance.
export const JOURNALS_SHEET = "Journals";
export const JOURNALS_FIRST_ROW = 19;
export const JOURNALS_LAST_ROW = 318;
export const JOURNALS_COLUMNS = { date: "A", reference: "B", account: "C", debit: "D", credit: "E", reason: "F", reverseOn: "G" };
export const JOURNALS_DEBIT_LESS_CREDIT_COLUMN = "J";
// Column K marks a row dated outside the year ("Outside the year").
export const JOURNALS_YEAR_COLUMN = "K";
export const JOURNALS_FIRST_CODE_COLUMN = "L";
export const JOURNALS_FIRST_MONTH_ROW = 3;
export const JOURNALS_YEAR_TOTAL_ROW = 15;
export const JOURNALS_CHECK_ROW = 16;
export const JOURNALS_CODE_ROW = 18;

export const FIXED_ASSET_BANDS = ["fixed_asset_cost", "fixed_asset_depreciation"];

// ── Fixedassets.xlsx Schedule layout ───────────────────────────────────────
// Two blocks per asset class: assets already owned at the year start, and
// assets bought during the year. Each block ends in a totals row, and the
// published note (PubNotes) reads those totals class by class. Verified
// against the template.
//
// Row layout: C = asset description, D = purchase reference, E = original
// cost, F = accumulated depreciation brought forward. A new asset also takes
// B = date purchased. A disposal is recorded on the row of the asset it
// disposes of: U = date sold, V = sale value net of VAT, and the sheet's own
// W/X formulas then pull that asset's cost and accumulated depreciation out.
//
// Motor vehicles have two sub-blocks, cars then vans and lorries; both roll
// into the same class total. A scenario motor asset goes to the vans rows,
// which is what the fixture's van is, and which is the sub-block carrying
// the van capital-allowance formulas. An asset the book marks as a car goes to
// the cars rows below instead.
export const SCHEDULE_ASSET_CLASSES = {
  land: { existingRows: [8, 9, 10], existingTotalRow: 11, newRows: [61, 62, 63], newTotalRow: 64, noteColumn: "B", rateCell: "H7" },
  plant: {
    existingRows: [14, 15, 16, 17, 18, 19, 20, 21],
    existingTotalRow: 22,
    newRows: [67, 68, 69, 70, 71, 72, 73, 74],
    newTotalRow: 75,
    noteColumn: "C",
    rateCell: "H13",
  },
  fixtures: {
    existingRows: [25, 26, 27, 28, 29],
    existingTotalRow: 30,
    newRows: [78, 79, 80, 81, 82],
    newTotalRow: 83,
    noteColumn: "D",
    rateCell: "H24",
  },
  computer: {
    existingRows: [33, 34, 35, 36, 37, 38, 39, 40],
    existingTotalRow: 41,
    newRows: [86, 87, 88, 89, 90, 91, 92, 93],
    newTotalRow: 94,
    noteColumn: "E",
    rateCell: "H32",
  },
  motor: {
    existingRows: [50, 51, 52, 53, 54],
    existingTotalRow: 55,
    newRows: [103, 104, 105, 106, 107],
    newTotalRow: 108,
    noteColumn: "F",
    rateCell: "H43",
  },
};

// The Schedule's writing-down allowance rate (R4, applied to every asset
// class's tax written-down value) reads Admin!G6, which the generator sets
// from this same figure. There is no separate rate or cap for motor
// vehicles -- the pre-2009 expensive-car restriction that used to route
// motor assets through Admin!E11/G11 has been removed from the template.
export const SCHEDULE_EXISTING_WRITING_DOWN_PERCENT = (taxData, yearEnd) => mainWritingDownPercentForYearEnd(taxData, yearEnd) / 100;

// Schedule column AH, "Own depreciation rate": a rate an asset states for
// itself. Every asset row's H takes it in place of the class block's rate,
// and a lease term's rate still wins over it when that is the larger.
export const SCHEDULE_OWN_RATE_COLUMN = "AH";

// Schedule column AJ: "S" puts the asset in the special rate pool, whose
// writing down allowance is at the rate in AJ4.
export const SPECIAL_RATE_POOL_MARKER_COLUMN = "AJ";
export const SPECIAL_RATE_POOL_MARKER = "S";

// The impairment loss in the year on an asset brought forward (Schedule
// column AB, past the sheet's own columns to AA).
export const SCHEDULE_IMPAIRMENT_COLUMN = "AB";

// The lease register's rows on Fixedassets.xlsx Leases.
export const LEASE_ROWS = [4, 5, 6, 7, 8, 9, 10, 11, 12, 13];

// The loan register's rows on Fixedassets.xlsx Loans.
export const LOAN_ROWS = [4, 5, 6, 7, 8, 9, 10, 11, 12, 13];

// The intangible asset register's rows on Fixedassets.xlsx Intangibles.
export const INTANGIBLE_ASSET_ROWS = [4, 5, 6, 7, 8, 9, 10, 11, 12, 13];

// The Motor Vehicles - Cars rows, which claim writing down allowance at the
// main rate and never the annual investment allowance: cars owned before the
// year, and cars bought in it.
export const SCHEDULE_CAR_EXISTING_ROWS = [44, 45, 46, 47, 48];

export const SCHEDULE_NEW_CAR_ROWS = [97, 98, 99, 100, 101];

// An asset bought in the year lands on the New Plant & Machinery rows unless
// its fixed asset names a class with a rate of its own, which puts it on that
// class's new-asset rows; a car goes to the new-car rows.
export const SCHEDULE_NEW_ASSET_CLASS = "plant";

// Cell G2 of a Sales.xlsx month tab holds the rate the whole book charges.
// The first month reads Financialaccounts Admin!M19 through its link, each
// later month reads the month before it, and every Purchases month reads its
// own Sales month.
export const VAT_RATE_CELL = "G2";

// The standard VAT rate in Financialaccounts Admin, for the year and for a
// second rate period. A business that is not registered for VAT holds 0 in
// both, which the Sales chain carries through the book.
export const ADMIN_VAT_RATE_CELLS = ["M19", "M21"];

// Column each straddling entry sheet takes its data in. The sheets compute
// VAT and net from the gross figure in the amount column; the vat column's
// formula is replaced with nil for a zero-rated or exempt entry.
export const STRADDLING_COLUMNS = { date: "A", name: "B", invoice: "C", description: "D", amount: "F", vat: "G" };
