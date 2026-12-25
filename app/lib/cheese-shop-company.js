// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// cheese-shop-company.js -- the worked example ladder's company steps: the
// cheese shop incorporated as a company with a 31 March year end (L5),
// registered for VAT (L6), and with two directors, the shop assistant, new
// plant and vehicles (L7). Every step covers the year to 31 March 2027, the
// newest Company package with that year end, and opens on the closing
// figures of the step before it: L5 on the sole trader's L4.

import { accountOfLongCode } from "./account-codes.js";
import { buildNewBook } from "./diya-gl-new-book.js";
import { CLEARED_FIELD, bankLedgerBalance, bankReconciliation } from "./diya-gl-reconcile.js";
import {
  SHOP,
  COUNTERPARTIES,
  START,
  addDays,
  monthDays,
  matchedSettlements,
  numbered,
  bankLine,
  closingOf,
  seYearLines,
  openingBankLines,
  settlementLines,
  unpaidAtYearEnd,
  SE_SALES_ACCOUNTS,
  VAT_QUARTER_ENDS,
  yearEarlier,
  l4,
  ASSISTANT,
  assistantPayslip,
  PAYE_2026_27,
} from "./cheese-shop.js";

export const COMPANY_YEAR_END = "2027-03-31";
export const COMPANY_RATES = "ltd-2026";

export const COMPANY = {
  name: "Curdwell Cheese Ltd",
  // A number Companies House has not issued.
  companyNumber: "29999999",
  utr: "2345678901",
};

export const DIRECTOR = {
  employeeID: "CS-DIR-1",
  name: SHOP.owner,
  role: "Director",
  grossPay: 1048,
  payFrequency: "monthly",
  taxCode: "1257L",
  niCategory: "A",
  startDate: "2026-04-01",
  isDirector: true,
  directorNIMethod: "AL",
  directorAppointed: "2026-04-01",
  nationalInsuranceNumber: SHOP.nino,
};

// A transfer from the till to the current account carries the other book's
// code: BB (the current account) on Cashaccount, BC (the cash account) on
// Currentaccount.
const COMPANY_TRANSFER_CODES = { cashOut: "BB", bankIn: "BC" };

const CURRENT_ACCOUNT = accountOfLongCode("ltd", "current-account");
const CASH_ACCOUNT = accountOfLongCode("ltd", "cash-account");

// The purchase accounts the Company chart posts the shop's rent, insurance and telephone to.
const COMPANY_ACCOUNTS = {
  rent: accountOfLongCode("ltd", "rent-and-rates"),
  insurance: accountOfLongCode("ltd", "insurance"),
  telephone: accountOfLongCode("ltd", "telephone-postage-and-stationery"),
};

// The accounts the shop's lines and its opening position post to that the
// Company starting chart does not carry.
const EXTRA_ACCOUNTS = {
  purchases: {
    [accountOfLongCode("ltd", "subcontractors")]: { accountMainDescription: "Delivery" },
    [accountOfLongCode("ltd", "casual-wages")]: { accountMainDescription: "Wages and salaries" },
    [accountOfLongCode("ltd", "telephone-postage-and-stationery")]: { accountMainDescription: "Telephone and card terminal" },
    [accountOfLongCode("ltd", "motor-expenses")]: { accountMainDescription: "Motor expenses" },
  },
  assets: {
    [accountOfLongCode("ltd", "plant-and-machinery")]: { accountMainDescription: "Plant and machinery" },
    [accountOfLongCode("ltd", "fixtures-and-fittings")]: { accountMainDescription: "Fixtures and fittings" },
    [accountOfLongCode("ltd", "computer-equipment")]: { accountMainDescription: "Computer equipment" },
    [accountOfLongCode("ltd", "motor-vehicles")]: { accountMainDescription: "Motor vehicles" },
    [accountOfLongCode("ltd", "stock")]: { accountMainDescription: "Stock" },
    [accountOfLongCode("ltd", "trade-debtors")]: { accountMainDescription: "Trade debtors" },
    [accountOfLongCode("ltd", "prepayments-and-accrued-income")]: { accountMainDescription: "Prepayments" },
  },
  liabilities: {
    [accountOfLongCode("ltd", "trade-creditors")]: { accountMainDescription: "Trade creditors" },
    [accountOfLongCode("ltd", "accruals-and-deferred-income")]: { accountMainDescription: "Accruals" },
    [accountOfLongCode("ltd", "vat-liability")]: { accountMainDescription: "VAT liability" },
    [accountOfLongCode("ltd", "corporation-tax-liability")]: { accountMainDescription: "Corporation Tax liability" },
    [accountOfLongCode("ltd", "paye-and-ni-liability")]: { accountMainDescription: "PAYE/NI liability" },
    [accountOfLongCode("ltd", "directors-loan-account")]: { accountMainDescription: "Directors loan account" },
  },
  capital: {
    [accountOfLongCode("ltd", "share-capital")]: { accountMainDescription: "Share capital" },
    [accountOfLongCode("ltd", "retained-earnings")]: { accountMainDescription: "Retained earnings" },
    [accountOfLongCode("ltd", "dividends")]: { accountMainDescription: "Dividends" },
  },
};

const ASSET_ACCOUNT_OF_CLASS = {
  plantMachinery: accountOfLongCode("ltd", "plant-and-machinery"),
  fixturesFittings: accountOfLongCode("ltd", "fixtures-and-fittings"),
  computerTechnology: accountOfLongCode("ltd", "computer-equipment"),
  motorVehicles: accountOfLongCode("ltd", "motor-vehicles"),
};

const pence = (value) => Math.round(value * 100) / 100;

// The sole trader's closing position, transferred to the company on its
// first day for 100 shares of 1 pound and a credit to the director's loan
// account for the rest. The fixed assets keep their cost, depreciation and
// tax written down value: the trade passes between connected persons, who
// can elect to transfer the plant at its tax written down value (CAA 2001
// s.266, https://www.legislation.gov.uk/ukpga/2001/2/section/266).
function incorporation(carried) {
  const bank = carried.openingBalances.bankAccounts;
  const fixedAssetCost = {};
  const fixedAssetDepreciation = {};
  for (const asset of carried.fixedAssets) {
    fixedAssetCost[asset.class] = pence((fixedAssetCost[asset.class] || 0) + asset.cost);
    fixedAssetDepreciation[asset.class] = pence((fixedAssetDepreciation[asset.class] || 0) + (asset.accumulatedDepreciation || 0));
  }
  const debtors = (carried.debtors || []).filter((entry) => entry.timing === "opening");
  const creditors = (carried.creditors || []).filter((entry) => entry.timing === "opening");
  const sum = (entries) => pence(entries.reduce((total, entry) => total + entry.amount, 0));
  const netAssets =
    Object.values(fixedAssetCost).reduce((a, b) => a + b, 0) -
    Object.values(fixedAssetDepreciation).reduce((a, b) => a + b, 0) +
    carried.stock.openingValue +
    sum(debtors) -
    sum(creditors) +
    Object.values(bank).reduce((a, b) => a + b, 0);
  const shareCapital = 100;
  return {
    openingBalances: {
      stock: carried.stock.openingValue,
      tradeDebtors: sum(debtors),
      tradeCreditors: sum(creditors),
      directorsLoan: pence(netAssets - shareCapital),
      shareCapital,
      fixedAssetCost,
      fixedAssetDepreciation,
      bankAccounts: bank,
    },
    debtors,
    creditors,
    fixedAssets: carried.fixedAssets,
  };
}

// The opening journal the company's records start from, one line an account,
// and the bank books' balances brought forward.
function openingJournal(openingBalances, step) {
  const lines = [];
  const entry = (accountMainID, debitCreditCode, amount, lineItemComment, detailComment = "Opening balances") => {
    if (!amount) return;
    lines.push({
      lineNumber: lines.length + 1,
      sourceJournalID: "journal",
      postingDate: START,
      accountMainID,
      debitCreditCode,
      amount: pence(amount),
      documentType: "journal",
      documentReference: "OB-001",
      detailComment,
      lineItemComment,
      taxCode: "OS",
      taxRate: 0,
    });
  };
  for (const [assetClass, cost] of Object.entries(openingBalances.fixedAssetCost)) {
    entry(ASSET_ACCOUNT_OF_CLASS[assetClass], "D", cost, "Fixed assets at cost");
    entry(
      ASSET_ACCOUNT_OF_CLASS[assetClass],
      "C",
      openingBalances.fixedAssetDepreciation[assetClass],
      "Accumulated depreciation",
      "Opening depreciation",
    );
  }
  entry(accountOfLongCode("ltd", "stock"), "D", openingBalances.stock, "Stock on hand at the year start");
  for (const [account, amount] of Object.entries(openingBalances.bankAccounts)) {
    entry(account, "D", amount, account === CASH_ACCOUNT ? "Cash in the till" : "Current account opening balance");
  }
  entry(accountOfLongCode("ltd", "trade-debtors"), "D", openingBalances.tradeDebtors, "Invoices outstanding at the year start");
  entry(accountOfLongCode("ltd", "trade-creditors"), "C", openingBalances.tradeCreditors, "Invoices unpaid at the year start");
  entry(accountOfLongCode("ltd", "directors-loan-account"), "C", openingBalances.directorsLoan, "The business transferred by the director");
  entry(accountOfLongCode("ltd", "share-capital"), "C", openingBalances.shareCapital, "100 ordinary shares of 1 pound");
  return lines;
}

function companyEntity(vatRegistered) {
  return {
    "organizationDescription": SHOP.description,
    "organizationAddressLine": SHOP.addressLine,
    "organizationTown": SHOP.town,
    "organizationPostcode": SHOP.postcode,
    "organizationTelephone": SHOP.telephone,
    "taxRegistrationNumber": COMPANY.utr,
    "taxAuthorityIdentifier": "HMRC",
    "diya-gl:companyNumber": COMPANY.companyNumber,
    ...(vatRegistered ? { "diya-gl:vatNumber": SHOP.vatNumber } : {}),
  };
}

function companyBook({ rateData, vatRegistered, comment, opening, closingStock, lines }) {
  const book = buildNewBook({ product: "ltd", businessName: COMPANY.name, yearEnd: COMPANY_YEAR_END, vatRegistered }, rateData);
  book.documentInfo.entriesComment = comment;
  Object.assign(book.entityInformation, companyEntity(vatRegistered));
  for (const [id, account] of Object.entries(SE_SALES_ACCOUNTS)) if (book.accounts.sales[id]) book.accounts.sales[id] = account;
  for (const [table, accounts] of Object.entries(EXTRA_ACCOUNTS)) {
    book.accounts[table] = { ...(book.accounts[table] || {}), ...accounts };
  }
  book.openingBalances = opening.openingBalances;
  book.stock = { openingValue: opening.openingBalances.stock, closingValue: closingStock };
  book.debtors = [...opening.debtors, ...unpaidAtYearEnd(lines, "sales")];
  book.creditors = [...opening.creditors, ...unpaidAtYearEnd(lines, "purchases")];
  book.fixedAssets = opening.fixedAssets;
  book.directors = [{ name: SHOP.owner, role: "Director", shares: 100, appointed: "2026-04-01" }];
  book.members = [{ memberID: "MEM-1", name: SHOP.owner, shares: 100, nominalValue: 1, acquiredDate: "2026-04-01" }];
  return book;
}

// The director's salary at the primary threshold, so no Income Tax or
// employee's NI is due; the company pays employer's NI above the secondary
// threshold. A company whose only employee is a director cannot claim the
// Employment Allowance (https://www.gov.uk/claim-employment-allowance).
export function directorPayslip() {
  const gross = DIRECTOR.grossPay;
  return { gross, incomeTax: 0, employeeNI: 0, employerNI: pence((gross - 417) * 0.15), netPay: gross };
}

// The payroll and net wages lines of an employee's pay runs, one payslip a
// pay day.
function payrollLines(employee, payslips) {
  const lines = [];
  for (const { day, ...slip } of payslips) {
    const month = day.slice(0, 7);
    lines.push({
      "sourceJournalID": "payroll",
      "postingDate": day,
      "accountMainID": employee.isDirector ? accountOfLongCode("ltd", "directors-wages") : accountOfLongCode("ltd", "casual-wages"),
      "amount": slip.gross,
      "documentType": "payslip",
      "documentReference": `PAY-${employee.employeeID}-${month}`,
      "detailComment": employee.name,
      "lineItemComment": slip.bonus ? `${month} salary and bonus` : `${month} salary`,
      "diya-gl:employeeID": employee.employeeID,
      "diya-gl:grossPay": slip.gross,
      "diya-gl:incomeTax": slip.incomeTax,
      "diya-gl:employeeNI": slip.employeeNI,
      "diya-gl:employerNI": slip.employerNI,
      "diya-gl:netPay": slip.netPay,
    });
    lines.push(
      bankLine({
        "postingDate": day,
        "accountMainID": CURRENT_ACCOUNT,
        "debitCreditCode": "C",
        "amount": slip.netPay,
        "documentReference": `W-${employee.employeeID}-${month}`,
        "detailComment": employee.name,
        "lineItemComment": "Net wages",
        "diya-gl:bankCode": "W",
        "diya-gl:bankAccountID": CURRENT_ACCOUNT,
      }),
    );
  }
  return lines;
}

// Each month's PAYE paid to HMRC on the 22nd of the next month, while that
// day falls in the year.
function payeLines(slipsByMonth) {
  const lines = [];
  for (const [month, due] of Object.entries(slipsByMonth)) {
    const day = `${addDays(`${month}-28`, 7).slice(0, 7)}-22`;
    if (day > COMPANY_YEAR_END || !due) continue;
    lines.push(
      bankLine({
        "postingDate": day,
        "accountMainID": CURRENT_ACCOUNT,
        "debitCreditCode": "C",
        "amount": pence(due),
        "documentReference": `PAYE-${month}`,
        "detailComment": "HMRC",
        "lineItemComment": `PAYE and NI for ${month}`,
        "diya-gl:bankCode": "RP",
        "diya-gl:bankAccountID": CURRENT_ACCOUNT,
      }),
    );
  }
  return lines;
}

// The director's loan account repaid to the director in twelve monthly
// instalments, the last taking the pence, so it closes the year at nil: the
// published balance sheet would show a credit balance as due after more than
// one year, whatever its terms.
function directorLoanRepayments(total, step) {
  const monthly = Math.floor(total / 12);
  return monthDays(26).map((day, index) =>
    bankLine({
      "postingDate": day,
      "accountMainID": CURRENT_ACCOUNT,
      "debitCreditCode": "C",
      "amount": index === 11 ? pence(total - monthly * 11) : monthly,
      "documentReference": `${step}-DL-${String(index + 1).padStart(2, "0")}`,
      "detailComment": SHOP.owner,
      "lineItemComment": "Director's loan account repaid to the director",
      "diya-gl:bankCode": "DL",
      "diya-gl:bankAccountID": CURRENT_ACCOUNT,
    }),
  );
}

function dividend(declaredDate, amount, step) {
  return {
    register: { declaredDate, boardMeetingDate: declaredDate, amount },
    line: bankLine({
      "postingDate": declaredDate,
      "accountMainID": CURRENT_ACCOUNT,
      "debitCreditCode": "C",
      amount,
      "documentReference": `${step}-DIV-1`,
      "detailComment": SHOP.owner,
      "lineItemComment": `Final dividend, ${amount / 100} pounds a share`,
      "diya-gl:bankCode": "DV",
      "diya-gl:bankAccountID": CURRENT_ACCOUNT,
      "diya-gl:memberID": "MEM-1",
    }),
  };
}

/** L5: the shop incorporates and trades as a company. */
export async function l5({ seRates, seNextRates, ltdRates, deriveVatReturn, payrollData }) {
  const previous = await l4(seRates, seNextRates, deriveVatReturn, payrollData);
  const carried = closingOf(previous.book, previous.lines, seNextRates).book;
  const opening = incorporation(carried);
  const { lines } = seYearLines({ vat: false, growth: 0.9, accounts: COMPANY_ACCOUNTS });
  const book = companyBook({
    rateData: ltdRates,
    vatRegistered: false,
    comment: "The cheese shop incorporated: share capital, the sole trader's closing position as the opening, a director, a dividend",
    opening,
    closingStock: 6200,
    lines,
  });
  book.employees = [DIRECTOR];
  const slip = directorPayslip();
  const payDays = monthDays(28);
  const { register, line } = dividend("2027-03-15", 4000, "L5");
  book.dividends = [register];
  lines.push(
    ...openingJournal(book.openingBalances, "L5"),
    ...openingBankLines(book.openingBalances.bankAccounts, book.debtors, book.creditors, "L5"),
    ...settlementLines(lines, book.openingBalances.bankAccounts[CASH_ACCOUNT] || 0, COMPANY_TRANSFER_CODES),
    ...payrollLines(
      DIRECTOR,
      payDays.map((day) => ({ day, ...slip })),
    ),
    ...payeLines(Object.fromEntries(payDays.map((day) => [day.slice(0, 7), slip.incomeTax + slip.employeeNI + slip.employerNI]))),
    ...directorLoanRepayments(book.openingBalances.directorsLoan, "L5"),
    line,
  );
  return { book, lines: matchedSettlements(numbered(lines)) };
}

// A quarter's VAT paid to HMRC, or repaid by it, a month and seven days after
// the quarter ends; the Company bank books code both RV.
function companyVatLines(returns) {
  const out = [];
  for (const { periodEnd, dueDate, boxes } of returns) {
    if (dueDate > COMPANY_YEAR_END || boxes.box5 === 0) continue;
    const repayment = boxes.box5 < 0;
    out.push(
      bankLine({
        "postingDate": dueDate,
        "accountMainID": CURRENT_ACCOUNT,
        "debitCreditCode": repayment ? "D" : "C",
        "amount": Math.abs(boxes.box5),
        "documentReference": `VAT-${periodEnd}`,
        "detailComment": "HMRC",
        "lineItemComment": repayment ? `VAT repaid for the quarter to ${periodEnd}` : `VAT for the quarter to ${periodEnd}`,
        "diya-gl:bankCode": "RV",
        "diya-gl:bankAccountID": CURRENT_ACCOUNT,
      }),
    );
  }
  return out;
}

// What the year before left owing, settled in this year: its last month's
// PAYE on 22 April, its last VAT quarter's return on 7 May, and its
// Corporation Tax nine months and a day after its year end
// (https://www.gov.uk/pay-corporation-tax).
function settledFromLastYear(openingBalances) {
  const out = [];
  if (openingBalances.payeDue) {
    out.push(
      bankLine({
        "postingDate": "2026-04-22",
        "accountMainID": CURRENT_ACCOUNT,
        "debitCreditCode": "C",
        "amount": openingBalances.payeDue,
        "documentReference": "PAYE-BF",
        "detailComment": "HMRC",
        "lineItemComment": "PAYE and NI for the last month of the year before",
        "diya-gl:bankCode": "RP",
        "diya-gl:bankAccountID": CURRENT_ACCOUNT,
      }),
    );
  }
  if (openingBalances.vatDue) {
    const repayment = openingBalances.vatDue < 0;
    out.push(
      bankLine({
        "postingDate": "2026-05-07",
        "accountMainID": CURRENT_ACCOUNT,
        "debitCreditCode": repayment ? "D" : "C",
        "amount": Math.abs(openingBalances.vatDue),
        "documentReference": "VAT-BF",
        "detailComment": "HMRC",
        "lineItemComment": repayment ? "VAT repaid for the last quarter of the year before" : "VAT for the last quarter of the year before",
        "diya-gl:bankCode": "RV",
        "diya-gl:bankAccountID": CURRENT_ACCOUNT,
      }),
    );
  }
  if (openingBalances.corporationTaxDue) {
    out.push(
      bankLine({
        "postingDate": "2027-01-01",
        "accountMainID": CURRENT_ACCOUNT,
        "debitCreditCode": "C",
        "amount": openingBalances.corporationTaxDue,
        "documentReference": "CT-BF",
        "detailComment": "HMRC",
        "lineItemComment": "Corporation Tax on the year before's profit",
        "diya-gl:bankCode": "RT",
        "diya-gl:bankAccountID": CURRENT_ACCOUNT,
      }),
    );
  }
  return out;
}

/** L6: the company registers for VAT and sells wine and kitchenware. */
export async function l6(deps) {
  const previous = await l5(deps);
  const carried = closingOf(previous.book, previous.lines, deps.ltdNextRates);
  const { lines } = seYearLines({ vat: true, growth: 1, accounts: COMPANY_ACCOUNTS });
  const book = {
    ...carried.book,
    documentInfo: {
      ...carried.book.documentInfo,
      periodCoveredStart: START,
      periodCoveredEnd: COMPANY_YEAR_END,
      entriesComment: "The company registered for VAT: zero-rated cheese, standard-rated wine and kitchenware, filed through Submit",
    },
    entityInformation: { ...carried.book.entityInformation, "diya-gl:vatRegistered": true, "diya-gl:vatNumber": SHOP.vatNumber },
    tax: buildNewBook({ product: "ltd", businessName: COMPANY.name, yearEnd: COMPANY_YEAR_END, vatRegistered: true }, deps.ltdRates).tax,
    stock: { ...carried.book.stock, closingValue: 7800 },
  };
  book.debtors = [...(carried.book.debtors || []), ...unpaidAtYearEnd(lines, "sales")];
  book.creditors = [...(carried.book.creditors || []), ...unpaidAtYearEnd(lines, "purchases")];
  const slip = directorPayslip();
  const payDays = monthDays(28);
  const { register, line } = dividend("2027-03-15", 8000, "L6");
  book.dividends = [register];
  lines.push(
    ...carried.lines,
    ...openingBankLines({}, book.debtors, book.creditors, "L6"),
    ...settlementLines(lines, book.openingBalances.bankAccounts[CASH_ACCOUNT] || 0, COMPANY_TRANSFER_CODES),
    ...payrollLines(
      DIRECTOR,
      payDays.map((day) => ({ day, ...slip })),
    ),
    ...payeLines(Object.fromEntries(payDays.map((day) => [day.slice(0, 7), slip.incomeTax + slip.employeeNI + slip.employerNI]))),
    ...settledFromLastYear(book.openingBalances),
    line,
  );
  const beforeVatPayments = numbered(lines);
  const returns = [];
  for (const periodEnd of VAT_QUARTER_ENDS) returns.push(await deps.deriveVatReturn(book, beforeVatPayments, { periodEnd }));
  return { book, lines: matchedSettlements(numbered([...lines, ...companyVatLines(returns)])), returns };
}

// The second director, a cheesemaker paid monthly with a bonus in March, on
// the annual earnings period for National Insurance: a director's NI is
// worked on the earnings to date against the annual thresholds, whatever the
// pay period (https://www.gov.uk/government/publications/ca44-national-insurance-for-company-directors).
export const SECOND_DIRECTOR = {
  employeeID: "CS-DIR-2",
  name: "Owen Garsdale",
  role: "Director and cheesemaker",
  grossPay: 1048,
  payFrequency: "monthly",
  taxCode: "1257L",
  niCategory: "A",
  startDate: "2026-04-01",
  isDirector: true,
  directorNIMethod: "AN",
  directorAppointed: "2026-04-01",
  nationalInsuranceNumber: "AB234567C",
};

export const BONUS = { month: "2027-03", amount: 3000 };

// The annual thresholds the annual earnings period works on, for 2026-27
// (https://www.gov.uk/guidance/rates-and-thresholds-for-employers-2026-to-2027).
const ANNUAL_PRIMARY_THRESHOLD = 12570;
const ANNUAL_SECONDARY_THRESHOLD = 5000;

// The second director's payslips for the year: tax on code 1257L worked
// cumulatively, taxable pay to date rounded down to whole pounds, and NI on
// earnings to date against the annual thresholds, less what the earlier
// payslips took.
export function secondDirectorPayslips(payDays) {
  const freePayMonthly = (1257 * 10 + 9) / 12;
  let pay = 0;
  let tax = 0;
  let employeeNI = 0;
  let employerNI = 0;
  return payDays.map((day, index) => {
    const bonus = day.slice(0, 7) === BONUS.month ? BONUS.amount : 0;
    const gross = SECOND_DIRECTOR.grossPay + bonus;
    pay += gross;
    const taxToDate = pence(Math.max(0, Math.floor(pay - freePayMonthly * (index + 1))) * PAYE_2026_27.basicRate);
    const employeeToDate = pence(Math.max(0, pay - ANNUAL_PRIMARY_THRESHOLD) * PAYE_2026_27.employeeMainRate);
    const employerToDate = pence(Math.max(0, pay - ANNUAL_SECONDARY_THRESHOLD) * PAYE_2026_27.employerRate);
    const slip = {
      day,
      gross,
      bonus,
      incomeTax: pence(taxToDate - tax),
      employeeNI: pence(employeeToDate - employeeNI),
      employerNI: pence(employerToDate - employerNI),
    };
    slip.netPay = pence(gross - slip.incomeTax - slip.employeeNI);
    tax = taxToDate;
    employeeNI = employeeToDate;
    employerNI = employerToDate;
    return slip;
  });
}

// The shop assistant, employed by the company from its first day on the same
// pay as under the sole trader.
export const COMPANY_ASSISTANT = { ...ASSISTANT, startDate: "2026-04-01" };

// The assets the company buys in L7, at cost net of the VAT it reclaims, and
// the old van it sells. The shop fitting and the van state their class's
// depreciation rate, which puts each on its own class block of the Company
// Schedule; an asset bought with no rate of its own goes on the plant rows. The used electric car is bought from a dealer under
// the second-hand margin scheme, so its invoice shows no VAT to reclaim; a car
// is never in the annual investment allowance, and a used one has no
// first-year allowance, so it joins the main pool, written down at 14% a year
// from 1 April 2026 (https://www.gov.uk/capital-allowances/business-cars).
export const L7_ASSETS = [
  {
    asset: {
      assetID: "CS-FRIDGE-1",
      class: "plantMachinery",
      description: "Refrigerated cheese counter and cold room",
      cost: 4200,
      acquiredDate: "2026-05-12",
    },
    supplier: "Coldline Shopfitters",
    reference: "CLS-2210",
    taxCode: "S",
  },
  {
    asset: {
      assetID: "CS-FIT-1",
      class: "fixturesFittings",
      description: "Shop shelving and serving counter",
      cost: 3000,
      acquiredDate: "2026-06-15",
      depreciationRate: 0.2,
    },
    supplier: "Coldline Shopfitters",
    reference: "CLS-2254",
    taxCode: "S",
  },
  {
    asset: {
      assetID: "CS-CAR-1",
      class: "motorVehicles",
      car: true,
      description: "Used electric car for the director",
      cost: 9500,
      acquiredDate: "2027-02-01",
    },
    supplier: "Wenning Vale Motors",
    reference: "RVM-7781",
    taxCode: "E",
  },
  {
    asset: {
      assetID: "CS-VAN-2",
      class: "motorVehicles",
      van: true,
      description: "Used diesel van for collecting from the dairies",
      cost: 7500,
      acquiredDate: "2026-10-01",
      depreciationRate: 0.25,
    },
    supplier: "Wenning Vale Motors",
    reference: "RVM-7790",
    taxCode: "S",
  },
];

export const OLD_VAN = { assetID: "CS-VAN-1", disposedDate: "2026-10-01", disposalProceeds: 1500 };

function assetPurchaseLine({ asset, supplier, reference, taxCode }) {
  const gross = taxCode === "S" ? pence(asset.cost * 1.2) : asset.cost;
  return {
    "sourceJournalID": "purchases",
    "postingDate": asset.acquiredDate,
    "accountMainID": accountOfLongCode("ltd", "fixed-asset-purchases"),
    "amount": gross,
    "documentType": "invoice",
    "documentReference": reference,
    "detailComment": supplier,
    "lineItemComment": asset.description,
    "taxCode": taxCode,
    "taxRate": taxCode === "S" ? 0.2 : 0,
    "paymentMethod": "bank-transfer",
    "diya-gl:assetID": asset.assetID,
  };
}

// The old van sold to the dealer the new one came from, with VAT on the price.
function oldVanSaleLine() {
  return {
    "sourceJournalID": "sales",
    "postingDate": OLD_VAN.disposedDate,
    "accountMainID": accountOfLongCode("ltd", "fixed-asset-sales"),
    "amount": pence(OLD_VAN.disposalProceeds * 1.2),
    "documentType": "invoice",
    "documentReference": "CS-VAN-1-SALE",
    "detailComment": "Wenning Vale Motors",
    "lineItemComment": "Old delivery van sold in part exchange",
    "taxCode": "S",
    "taxRate": 0.2,
    "paymentMethod": "bank-transfer",
    "diya-gl:assetID": OLD_VAN.assetID,
  };
}

// The benefits the two directors have from the company's vehicles in 2026-27,
// each the year's figure reduced for the days before it was available: the
// electric car on 4% of its list price when new (ITEPA 2003 s.139,
// https://www.legislation.gov.uk/ukpga/2003/1/section/139), the van with
// private use on the flat van benefit of 4,170 pounds, the director buying
// his own fuel (https://www.gov.uk/expenses-and-benefits-company-vans/whats-included).
// The P11D reports whole pounds, rounded down.
export const CAR_LIST_PRICE = 32000;
export const CAR_APPROPRIATE_PERCENTAGE = 0.04;
export const VAN_BENEFIT = 4170;
const TAX_YEAR_LAST_DAY = "2027-04-05";
const TAX_YEAR_DAYS = 365;

function daysAvailable(from) {
  return Math.round((Date.parse(`${TAX_YEAR_LAST_DAY}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000) + 1;
}

const acquiredDateOf = (assetID) => L7_ASSETS.find(({ asset }) => asset.assetID === assetID).asset.acquiredDate;
export const CAR_AVAILABLE_FROM = acquiredDateOf("CS-CAR-1");
export const VAN_AVAILABLE_FROM = acquiredDateOf("CS-VAN-2");

const longDate = (iso) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export function vehicleBenefits() {
  const car = Math.floor((CAR_LIST_PRICE * CAR_APPROPRIATE_PERCENTAGE * daysAvailable(CAR_AVAILABLE_FROM)) / TAX_YEAR_DAYS);
  const van = Math.floor((VAN_BENEFIT * daysAvailable(VAN_AVAILABLE_FROM)) / TAX_YEAR_DAYS);
  return { car, van, class1A: pence((car + van) * PAYE_2026_27.employerRate) };
}

// The year-end journals: the accounts fee owed for the year, the Class 1A NI
// on the directors' benefits, due on 22 July after the tax year, and the van
// insurance paid ahead. Each reverses on the next year's first day.
function yearEndJournals(class1A) {
  const lines = [];
  const journal = (documentReference, detailComment, debit, credit, amount) => {
    for (const [accountMainID, debitCreditCode, lineItemComment] of [debit, credit]) {
      lines.push({
        "sourceJournalID": "journal",
        "entryType": "adjusting",
        "postingDate": COMPANY_YEAR_END,
        accountMainID,
        debitCreditCode,
        amount,
        "documentType": "journal",
        documentReference,
        detailComment,
        lineItemComment,
        "diya-gl:reverseOn": "2027-04-01",
      });
    }
  };
  journal(
    "JNL-ACC-001",
    "Accounts and Company Tax Return for the year, invoiced after the year end",
    [accountOfLongCode("ltd", "legal-and-professional"), "D", "Accountancy fee accrued"],
    [accountOfLongCode("ltd", "accruals-and-deferred-income"), "C", "Accountancy fee owed at the year end"],
    1500,
  );
  journal(
    "JNL-ACC-002",
    "Class 1A NI on the directors' car and van benefits",
    [accountOfLongCode("ltd", "directors-wages"), "D", "Class 1A NI accrued"],
    [accountOfLongCode("ltd", "accruals-and-deferred-income"), "C", "Class 1A NI owed at the year end"],
    class1A,
  );
  journal(
    "JNL-PRE-001",
    "Van insurance paid for October 2026 to September 2027",
    [accountOfLongCode("ltd", "prepayments-and-accrued-income"), "D", "Six months of the van insurance paid ahead"],
    [accountOfLongCode("ltd", "insurance"), "C", "Van insurance for the next year taken out of this year's cost"],
    540,
  );
  return lines;
}

function vanInsuranceLine() {
  return {
    sourceJournalID: "purchases",
    postingDate: "2026-10-01",
    accountMainID: accountOfLongCode("ltd", "insurance"),
    amount: 1080,
    documentType: "invoice",
    documentReference: "MTM-26-1001",
    detailComment: COUNTERPARTIES.insurer,
    lineItemComment: "Van insurance for a year",
    taxCode: "E",
    taxRate: 0,
    paymentMethod: "bank-transfer",
  };
}

// The director's drawings from the company in the year, booked to her loan
// account: 300 pounds a month, which leaves the account overdrawn at the year
// end. Unless she repays it by 1 January 2028, nine months and a day after the
// year end, the company pays tax of 35.75% on it, the dividend upper rate
// (CTA 2010 s455,
// https://www.gov.uk/directors-loans/if-you-owe-your-company-money).
export const DIRECTOR_DRAWINGS = 300;

function directorDrawings() {
  return monthDays(26).map((day, index) =>
    bankLine({
      "postingDate": day,
      "accountMainID": CURRENT_ACCOUNT,
      "debitCreditCode": "C",
      "amount": DIRECTOR_DRAWINGS,
      "documentReference": `L7-DL-${String(index + 1).padStart(2, "0")}`,
      "detailComment": SHOP.owner,
      "lineItemComment": "Drawn by the director on her loan account",
      "diya-gl:bankCode": "DL",
      "diya-gl:bankAccountID": CURRENT_ACCOUNT,
    }),
  );
}

/** L7: two directors, the shop assistant, new plant and vehicles, an old van sold. */
export async function l7(deps) {
  const previous = await l6(deps);
  const carried = closingOf(previous.book, previous.lines, deps.ltdNextRates);
  const { lines } = seYearLines({ vat: true, growth: 1.7, accounts: COMPANY_ACCOUNTS });
  lines.push(...L7_ASSETS.map(assetPurchaseLine), oldVanSaleLine(), vanInsuranceLine());
  const benefits = vehicleBenefits();
  const book = {
    ...carried.book,
    documentInfo: {
      ...carried.book.documentInfo,
      periodCoveredStart: START,
      periodCoveredEnd: COMPANY_YEAR_END,
      entriesComment:
        "Two directors, one on the annual earnings period with a March bonus, the shop assistant, new refrigeration and shop fitting, a director's electric car, a van with private use, the old van sold, an overdrawn director's loan, accruals and prepayments",
    },
    stock: { ...carried.book.stock, closingValue: 9400 },
    fixedAssets: [
      ...carried.book.fixedAssets.map((asset) => (asset.assetID === OLD_VAN.assetID ? { ...asset, ...OLD_VAN } : asset)),
      ...L7_ASSETS.map(({ asset }) => asset),
    ],
    directors: [...carried.book.directors, { name: SECOND_DIRECTOR.name, role: "Director", shares: 0, appointed: "2026-04-01" }],
    employees: [
      {
        ...DIRECTOR,
        benefitsInKind: [
          {
            taxYear: "2026-27",
            section: "F",
            description: `Electric car, available from ${longDate(CAR_AVAILABLE_FROM)}`,
            cashEquivalent: benefits.car,
          },
        ],
      },
      {
        ...SECOND_DIRECTOR,
        benefitsInKind: [
          {
            taxYear: "2026-27",
            section: "G",
            description: `Van with private use, available from ${longDate(VAN_AVAILABLE_FROM)}`,
            cashEquivalent: benefits.van,
          },
        ],
      },
      COMPANY_ASSISTANT,
    ],
    // The company employs the shop assistant, so it can claim the Employment
    // Allowance, on its first Employer Payment Summary of the tax year.
    employerPaymentSummaries: [{ taxYear: "2026-27", taxMonth: 1, employmentAllowance: true }],
  };
  book.accounts = {
    ...book.accounts,
    sales: { ...book.accounts.sales, [accountOfLongCode("ltd", "fixed-asset-sales")]: { accountMainDescription: "Fixed asset sales" } },
  };
  const tax = buildNewBook(
    { product: "ltd", businessName: COMPANY.name, yearEnd: COMPANY_YEAR_END, vatRegistered: true },
    deps.ltdRates,
  ).tax;
  book.tax = { ...tax, nationalInsurance: { ...tax.nationalInsurance, employmentAllowance: deps.payrollData.employment_allowance.amount } };
  book.debtors = [...(carried.book.debtors || []), ...unpaidAtYearEnd(lines, "sales")];
  book.creditors = [...(carried.book.creditors || []), ...unpaidAtYearEnd(lines, "purchases")];
  const payDays = monthDays(28);
  const rosa = payDays.map((day) => ({ day, ...directorPayslip() }));
  const owen = secondDirectorPayslips(payDays);
  const megan = payDays.map((day) => ({ day, ...assistantPayslip() }));
  // The Employment Allowance takes the employer's NI until it is used up, so
  // each month's PAYE payment is the tax and the employees' NI.
  const allowanceLeft = { amount: deps.payrollData.employment_allowance.amount };
  const payeByMonth = Object.fromEntries(
    payDays.map((day, index) => {
      const slips = [rosa[index], owen[index], megan[index]];
      const employerNI = slips.reduce((total, slip) => total + slip.employerNI, 0);
      const allowance = Math.min(allowanceLeft.amount, employerNI);
      allowanceLeft.amount -= allowance;
      return [day.slice(0, 7), slips.reduce((total, slip) => total + slip.incomeTax + slip.employeeNI, 0) + employerNI - allowance];
    }),
  );
  const { register, line } = dividend("2027-03-15", 3000, "L7");
  book.dividends = [register];
  lines.push(
    ...carried.lines,
    ...openingBankLines({}, book.debtors, book.creditors, "L7"),
    ...settlementLines(lines, book.openingBalances.bankAccounts[CASH_ACCOUNT] || 0, COMPANY_TRANSFER_CODES),
    ...payrollLines(DIRECTOR, rosa),
    ...payrollLines(SECOND_DIRECTOR, owen),
    ...payrollLines(COMPANY_ASSISTANT, megan),
    ...payeLines(payeByMonth),
    ...settledFromLastYear(book.openingBalances),
    ...directorDrawings(),
    ...yearEndJournals(benefits.class1A),
    line,
  );
  const beforeVatPayments = numbered(lines);
  const returns = [];
  for (const periodEnd of VAT_QUARTER_ENDS) returns.push(await deps.deriveVatReturn(book, beforeVatPayments, { periodEnd }));
  const yearLines = matchedSettlements(numbered([...lines, ...companyVatLines(returns)]));
  return { book: withAprilStatement(book, yearLines), lines: clearedToAprilStatement(book, yearLines), returns, benefits };
}

// The current account's bank statement at the end of April: its balance
// agrees with the book's, and every line it covers is marked cleared on the
// day it was posted, so April reconciles in the workbook (A3 and A4 of the
// Apr tab) and in the book's own month end.
export const APRIL_STATEMENT_DAY = "2026-04-30";

function withAprilStatement(book, lines) {
  const balance = bankLedgerBalance(book, lines, CURRENT_ACCOUNT, APRIL_STATEMENT_DAY);
  return { ...book, "diya-gl:statementBalances": { [CURRENT_ACCOUNT]: [{ date: APRIL_STATEMENT_DAY, balance }] } };
}

function clearedToAprilStatement(book, lines) {
  const { openItems } = bankReconciliation(book, lines, { account: CURRENT_ACCOUNT, date: APRIL_STATEMENT_DAY });
  const cleared = new Set(openItems.map((item) => item.entryNumber));
  return lines.map((line) => (cleared.has(line.entryNumber) ? { ...line, [CLEARED_FIELD]: line.postingDate.slice(0, 10) } : line));
}
