// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// cheese-shop.js -- the worked example ladder's sole trader steps: one
// fictional cheese shop kept on the Basic Sole Trader workbook (L1), then the
// Self Employed workbook (L2), registered for VAT (L3) and with a shop
// assistant on the payroll (L4). Every step covers the tax year of the newest
// Basic Sole Trader and Self Employed packages, as a year ending 31 March, which
// HMRC treats as the tax year, and each step after the first
// opens on the closing figures of the step before it: its stock, the money
// its customers and suppliers still owed, and the van at its tax written
// down value.

import { accountOfLongCode } from "./account-codes.js";
import { buildNewBook } from "./diya-gl-new-book.js";
import { rollForward } from "./diya-gl-roll-forward.js";
import { MATCH_FIELD } from "./diya-gl-match.js";

export const LADDER_YEAR_END = "2027-03-31";
export const LADDER_RATES = "se-2026-2027";

export const SHOP = {
  name: "Curdwell Cheese Shop",
  owner: "Rosa Curdwell",
  description: "Cheese, wine and kitchenware: a shop and deliveries to cafes",
  addressLine: "4 Tanners Yard, Market Place",
  town: "Settle",
  postcode: "BD24 9ZZ",
  telephone: "01729 555 014",
  utr: "1234567890",
  nino: "AB123456C",
  vatNumber: "123456782",
};

// The people and businesses the shop trades with. None is a company on the
// Companies House register.
export const COUNTERPARTIES = {
  wholesaler: "Big Cheese Wholesale",
  landlord: "Ostler Row Estates",
  cafe: "Lantern Tea Room",
  wineMerchant: "Brackwater Wines",
  kitchenware: "Hearth and Ladle",
  tillSupplier: "Tillcraft Systems",
  accountant: "Penfold and Ash",
  insurer: "Market Traders Mutual",
  dairy: "Dalesway Dairy",
  driver: "Dan Okafor",
  assistant: "Megan Lowther",
};

export const START = "2026-04-01";

export function isoDay(date) {
  return date.toISOString().slice(0, 10);
}

export function addDays(iso, days) {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return isoDay(date);
}

const LAST_ENTRY_DAY = LADDER_YEAR_END;

// The Saturdays of the year: the shop banks a week's takings on each.
export function saturdays() {
  const days = [];
  let day = START;
  while (new Date(`${day}T00:00:00Z`).getUTCDay() !== 6) day = addDays(day, 1);
  for (; day <= LAST_ENTRY_DAY; day = addDays(day, 7)) days.push(day);
  return days;
}

// A stated day of each month of the tax year, April to March.
export function monthDays(dayOfMonth) {
  const days = [];
  for (let m = 0; m < 12; m += 1) {
    const year = 2026 + Math.floor((3 + m) / 12);
    const month = ((3 + m) % 12) + 1;
    days.push(`${year}-${String(month).padStart(2, "0")}-${String(dayOfMonth).padStart(2, "0")}`);
  }
  return days;
}

// A week's takings: a steady trade with a summer lift and a Christmas peak.
const WEEKLY_TAKINGS = [1480, 1520, 1610, 1550, 1690, 1720, 1640, 1580, 1750, 1810, 1690, 1620, 1700];
function takingsFor(day, index) {
  const base = WEEKLY_TAKINGS[index % WEEKLY_TAKINGS.length];
  return day >= "2026-12-05" && day <= "2026-12-26" ? base + 900 : base;
}

// The monthly stock order from the wholesaler.
export const STOCK_ORDERS = [3600, 3700, 3900, 3800, 3750, 3650, 3900, 4200, 5100, 3300, 3400, 3700];

// The shop's first year: takings at seven tenths of the later years', about
// 1,200 a week and a year's turnover well under the VAT registration
// threshold, and smaller stock orders, so the year still ends with a tax bill
// large enough to bring payments on account.
const scaledToTens = (scale) => (amount) => Math.round((amount * scale) / 10) * 10;
const l1Takings = scaledToTens(0.7);
export const L1_STOCK_ORDERS = STOCK_ORDERS.map(scaledToTens(0.55));

/** The lines of L1: the shop's first year, kept on the Basic Sole Trader workbook. */
export function l1Lines() {
  const lines = [];
  const push = (line) => lines.push(line);
  saturdays().forEach((day, index) =>
    push({
      sourceJournalID: "sales",
      postingDate: day,
      accountMainID: accountOfLongCode("bst", "sales-product-a"),
      amount: l1Takings(takingsFor(day, index)),
      documentType: "receipt",
      documentReference: `TILL-${String(index + 1).padStart(2, "0")}`,
      detailComment: "Shop takings",
      lineItemComment: "Week's cheese sales over the counter",
      paymentMethod: index % 2 === 0 ? "debit-card" : "cash",
    }),
  );
  // A credit sale: the cafe's March order, still owed at the year end.
  push({
    sourceJournalID: "sales",
    postingDate: "2027-03-19",
    accountMainID: accountOfLongCode("bst", "sales-product-a"),
    amount: 640,
    documentType: "invoice",
    documentReference: "CCS-012",
    detailComment: COUNTERPARTIES.cafe,
    lineItemComment: "Cheeseboard selection for the cafe, on 30 days' credit",
  });
  monthDays(8).forEach((day, index) => {
    const unpaid = index === 11;
    push({
      sourceJournalID: "purchases",
      postingDate: day,
      accountMainID: accountOfLongCode("bst", "stock-and-materials"),
      amount: L1_STOCK_ORDERS[index],
      documentType: "invoice",
      documentReference: `BCW-${String(4101 + index)}`,
      detailComment: COUNTERPARTIES.wholesaler,
      lineItemComment: unpaid ? "Cheese for resale, on credit until April" : "Cheese for resale",
      ...(unpaid ? {} : { paymentMethod: "bank-transfer" }),
    });
  });
  monthDays(6).forEach((day, index) =>
    push({
      sourceJournalID: "purchases",
      postingDate: day,
      accountMainID: accountOfLongCode("bst", "premises-costs"),
      amount: 850,
      documentType: "invoice",
      documentReference: `OR-RENT-${String(index + 1).padStart(2, "0")}`,
      detailComment: COUNTERPARTIES.landlord,
      lineItemComment: "Shop rent",
      paymentMethod: "bank-transfer",
    }),
  );
  monthDays(14).forEach((day, index) =>
    push({
      sourceJournalID: "purchases",
      postingDate: day,
      accountMainID: accountOfLongCode("bst", "motor-expenses"),
      amount: 95,
      documentType: "receipt",
      documentReference: `FUEL-${String(index + 1).padStart(2, "0")}`,
      detailComment: "Diesel",
      lineItemComment: "Van fuel",
      paymentMethod: "debit-card",
    }),
  );
  monthDays(20).forEach((day, index) =>
    push({
      sourceJournalID: "purchases",
      postingDate: day,
      accountMainID: accountOfLongCode("bst", "general-admin"),
      amount: 38,
      documentType: "invoice",
      documentReference: `PHONE-${String(index + 1).padStart(2, "0")}`,
      detailComment: "Shop phone and card machine",
      lineItemComment: "Telephone and card terminal rental",
      paymentMethod: "bank-transfer",
    }),
  );
  push({
    sourceJournalID: "purchases",
    postingDate: "2026-04-10",
    accountMainID: accountOfLongCode("bst", "other-expenses"),
    amount: 420,
    documentType: "invoice",
    documentReference: "MTM-26-0410",
    detailComment: COUNTERPARTIES.insurer,
    lineItemComment: "Shop contents and public liability insurance",
    paymentMethod: "bank-transfer",
  });
  push({
    "sourceJournalID": "purchases",
    "postingDate": "2026-05-12",
    "accountMainID": accountOfLongCode("bst", "fixed-asset-purchases"),
    "amount": 7500,
    "documentType": "invoice",
    "documentReference": "VAN-2605",
    "detailComment": "Settle Motor Sales",
    "lineItemComment": "Used van for deliveries",
    "paymentMethod": "bank-transfer",
    "diya-gl:assetID": "CS-VAN-1",
  });
  push({
    sourceJournalID: "purchases",
    postingDate: "2026-09-26",
    accountMainID: accountOfLongCode("bst", "motor-expenses"),
    amount: 77,
    documentType: "mileage-log",
    detailComment: "Mileage claim",
    lineItemComment: "Own car to the Great Yorkshire cheese fair and back",
    paymentMethod: "cash",
    measurableQuantity: 140,
    measurableUnitOfMeasure: "miles",
    measurableDescription: "Settle to Harrogate and back",
  });
  push({
    sourceJournalID: "purchases",
    postingDate: "2027-02-15",
    accountMainID: accountOfLongCode("bst", "legal-and-professional"),
    amount: 480,
    documentType: "invoice",
    documentReference: "PA-2702",
    detailComment: COUNTERPARTIES.accountant,
    lineItemComment: "Bookkeeping review",
    paymentMethod: "bank-transfer",
  });
  return numbered(lines);
}

export function numbered(lines) {
  return lines
    .map((line, order) => ({ ...line, order }))
    .sort((a, b) => (a.postingDate === b.postingDate ? a.order - b.order : a.postingDate < b.postingDate ? -1 : 1))
    .map(({ order, ...line }, index) => ({ entryNumber: `TXN-${String(index + 1).padStart(4, "0")}`, ...line }));
}

/** The book of L1. */
export function l1Book(rateData) {
  const book = buildNewBook({ product: "bst", businessName: SHOP.name, yearEnd: LADDER_YEAR_END }, rateData);
  book.documentInfo.entriesComment = "The cheese shop's first year, on the Basic Sole Trader workbook";
  Object.assign(book.entityInformation, {
    "organizationDescription": SHOP.description,
    "organizationAddressLine": SHOP.addressLine,
    "organizationTown": SHOP.town,
    "organizationPostcode": SHOP.postcode,
    "organizationTelephone": SHOP.telephone,
    "taxRegistrationNumber": SHOP.utr,
    "taxAuthorityIdentifier": "HMRC",
    "diya-gl:nino": SHOP.nino,
  });
  book.openingBalances = { tradeDebtors: 300, tradeCreditors: 1800 };
  book.stock = { openingValue: 4000, closingValue: 5200 };
  book.debtors = [
    { counterparty: COUNTERPARTIES.cafe, invoice: "CCS-001", amount: 300, timing: "opening" },
    { counterparty: COUNTERPARTIES.cafe, invoice: "CCS-012", amount: 640, timing: "closing" },
  ];
  book.creditors = [
    { counterparty: COUNTERPARTIES.wholesaler, invoice: "BCW-4100", amount: 1800, timing: "opening" },
    { counterparty: COUNTERPARTIES.wholesaler, invoice: "BCW-4112", amount: L1_STOCK_ORDERS[11], timing: "closing" },
  ];
  book.fixedAssets = [
    { assetID: "CS-VAN-1", class: "motorVehicles", description: "Used delivery van", cost: 7500, acquiredDate: "2026-05-12", van: true },
  ];
  return book;
}

// ── Carrying a step's closing figures into the next step ─────────────────

export function yearEarlier(iso) {
  const [year, month, day] = iso.split("-").map(Number);
  return isoDay(new Date(Date.UTC(year - 1, month - 1, day)));
}

// The previous step rolled into the year after, then dated back into the
// ladder's year: every step covers the same tax year, so what the step before
// closed on opens this one, and an asset it bought counts as bought a year
// earlier.
export function closingOf(previousBook, previousLines, nextYearRates) {
  const { book, lines } = rollForward(previousBook, previousLines, nextYearRates);
  return {
    book: {
      ...book,
      fixedAssets: (book.fixedAssets || []).map((asset) => ({ ...asset, acquiredDate: yearEarlier(isoDay(new Date(asset.acquiredDate))) })),
      ...(book["diya-gl:priorYear"]
        ? {
            "diya-gl:priorYear": {
              ...book["diya-gl:priorYear"],
              periodStart: yearEarlier(isoDay(new Date(book["diya-gl:priorYear"].periodStart))),
              periodEnd: yearEarlier(isoDay(new Date(book["diya-gl:priorYear"].periodEnd))),
            },
          }
        : {}),
    },
    lines: lines.map((line) => ({ ...line, postingDate: yearEarlier(line.postingDate) })),
  };
}

export function bankLine(fields) {
  return { sourceJournalID: "bank", documentType: "bank-statement", taxCode: "OS", taxRate: 0, ...fields };
}

function seEntity(vatRegistered) {
  return {
    "organizationDescription": SHOP.description,
    "organizationAddressLine": SHOP.addressLine,
    "organizationTown": SHOP.town,
    "organizationPostcode": SHOP.postcode,
    "organizationTelephone": SHOP.telephone,
    "taxRegistrationNumber": SHOP.utr,
    "taxAuthorityIdentifier": "HMRC",
    "diya-gl:nino": SHOP.nino,
    ...(vatRegistered ? { "diya-gl:vatNumber": SHOP.vatNumber } : {}),
  };
}

const CURRENT_ACCOUNT = accountOfLongCode("se", "current-account");
const CASH_ACCOUNT = accountOfLongCode("se", "cash-account");

export const SE_SALES_ACCOUNTS = {
  [accountOfLongCode("se", "sales-product-a")]: { accountMainDescription: "Cheese" },
  [accountOfLongCode("se", "sales-product-b")]: { accountMainDescription: "Wine" },
  [accountOfLongCode("se", "sales-product-c")]: { accountMainDescription: "Kitchenware" },
  [accountOfLongCode("se", "other-income")]: { accountMainDescription: "Other Income" },
  [accountOfLongCode("se", "investment-grants-received")]: { accountMainDescription: "Investment Grants received" },
  [accountOfLongCode("se", "bad-debts-written-off")]: { accountMainDescription: "Bad Debts written off" },
};

// Fridays: the driver invoices the week's deliveries on each.
export function fridays() {
  return saturdays()
    .map((day) => addDays(day, -1))
    .filter((day) => day >= START);
}

export const CAFE_ORDERS = [720, 760, 810, 840, 880, 790, 760, 820, 1150, 700, 740, 780];

// The purchase accounts a year of the shop posts its rent, insurance and telephone to:
// the Self Employed chart's, unless a Company step passes its own.
export const SE_ACCOUNTS = {
  rent: accountOfLongCode("se", "premises-costs"),
  insurance: accountOfLongCode("se", "other-expenses"),
  telephone: accountOfLongCode("se", "general-admin"),
};

// One Self Employed year of the shop. vat: registered for VAT, selling wine
// and kitchenware beside the zero-rated cheese. growth: the counter takings
// and the cheese bought for them, against L1's year.
export function seYearLines({ vat, growth, accounts = SE_ACCOUNTS }) {
  const lines = [];
  const push = (line) => lines.push(line);
  // A line the shop's VAT return treats: cheese zero-rated, wine, kitchenware
  // and most costs standard-rated, rent, insurance and an unregistered
  // supplier's invoice carrying no VAT.
  const coded = (line, code) => (vat ? { ...line, taxCode: code, taxRate: code === "S" ? 0.2 : 0 } : line);

  saturdays().forEach((day, index) => {
    const amount = Math.round((takingsFor(day, index) * growth) / 10) * 10;
    push(
      coded(
        {
          sourceJournalID: "sales",
          postingDate: day,
          accountMainID: accountOfLongCode("se", "sales-product-a"),
          amount,
          documentType: "receipt",
          documentReference: `TILL-${String(index + 1).padStart(2, "0")}`,
          detailComment: "Shop takings",
          lineItemComment: "Week's cheese sales over the counter",
          paymentMethod: index % 2 === 0 ? "debit-card" : "cash",
        },
        "Z",
      ),
    );
    if (vat) {
      push(
        coded(
          {
            sourceJournalID: "sales",
            postingDate: day,
            accountMainID: accountOfLongCode("se", "sales-product-b"),
            amount: 240 + (index % 4) * 30,
            documentType: "receipt",
            documentReference: `TILL-W${String(index + 1).padStart(2, "0")}`,
            detailComment: "Shop takings",
            lineItemComment: "Week's wine sales over the counter",
            paymentMethod: "debit-card",
          },
          "S",
        ),
      );
    }
  });
  monthDays(25).forEach((day, index) => {
    const unpaid = index === 11;
    push(
      coded(
        {
          sourceJournalID: "sales",
          postingDate: day,
          accountMainID: accountOfLongCode("se", "sales-product-a"),
          amount: CAFE_ORDERS[index],
          documentType: "invoice",
          documentReference: `CCS-${String(101 + index)}`,
          detailComment: COUNTERPARTIES.cafe,
          lineItemComment: unpaid ? "Month's cheese for the cafe, on 30 days' credit" : "Month's cheese for the cafe",
          ...(unpaid ? {} : { paymentMethod: "bank-transfer" }),
        },
        "Z",
      ),
    );
    if (vat) {
      push(
        coded(
          {
            sourceJournalID: "sales",
            postingDate: addDays(day, -10),
            accountMainID: accountOfLongCode("se", "sales-product-c"),
            amount: 540 + (index % 3) * 60,
            documentType: "receipt",
            documentReference: `TILL-K${String(index + 1).padStart(2, "0")}`,
            detailComment: "Shop takings",
            lineItemComment: "Month's kitchenware sales",
            paymentMethod: "debit-card",
          },
          "S",
        ),
      );
    }
  });
  monthDays(8).forEach((day, index) => {
    const unpaid = index === 11;
    push(
      coded(
        {
          sourceJournalID: "purchases",
          postingDate: day,
          accountMainID: accountOfLongCode("se", "stock-and-materials"),
          amount: Math.round((STOCK_ORDERS[index] * growth) / 10) * 10,
          documentType: "invoice",
          documentReference: `BCW-${String(4201 + index)}`,
          detailComment: COUNTERPARTIES.wholesaler,
          lineItemComment: unpaid ? "Cheese for resale, on credit until April" : "Cheese for resale",
          ...(unpaid ? {} : { paymentMethod: "bank-transfer" }),
        },
        "Z",
      ),
    );
    if (vat) {
      push(
        coded(
          {
            sourceJournalID: "purchases",
            postingDate: addDays(day, 2),
            accountMainID: accountOfLongCode("se", "stock-and-materials"),
            amount: 1080,
            documentType: "invoice",
            documentReference: `BW-${String(301 + index)}`,
            detailComment: COUNTERPARTIES.wineMerchant,
            lineItemComment: "Wine for resale",
            paymentMethod: "bank-transfer",
          },
          "S",
        ),
      );
      if (index % 3 === 0) {
        push(
          coded(
            {
              sourceJournalID: "purchases",
              postingDate: addDays(day, 4),
              accountMainID: accountOfLongCode("se", "stock-and-materials"),
              amount: 1440,
              documentType: "invoice",
              documentReference: `HL-${String(51 + index)}`,
              detailComment: COUNTERPARTIES.kitchenware,
              lineItemComment: "Kitchenware for resale",
              paymentMethod: "bank-transfer",
            },
            "S",
          ),
        );
      }
    }
  });
  monthDays(6).forEach((day, index) =>
    push(
      coded(
        {
          sourceJournalID: "purchases",
          postingDate: day,
          accountMainID: accounts.rent,
          amount: 850,
          documentType: "invoice",
          documentReference: `OR-RENT-${String(13 + index)}`,
          detailComment: COUNTERPARTIES.landlord,
          lineItemComment: "Shop rent",
          paymentMethod: "bank-transfer",
        },
        "E",
      ),
    ),
  );
  monthDays(14).forEach((day, index) =>
    push(
      coded(
        {
          sourceJournalID: "purchases",
          postingDate: day,
          accountMainID: accountOfLongCode("se", "motor-expenses"),
          amount: vat ? 114 : 95,
          documentType: "receipt",
          documentReference: `FUEL-${String(13 + index)}`,
          detailComment: "Diesel",
          lineItemComment: "Van fuel",
          paymentMethod: "debit-card",
        },
        "S",
      ),
    ),
  );
  monthDays(20).forEach((day, index) =>
    push(
      coded(
        {
          sourceJournalID: "purchases",
          postingDate: day,
          accountMainID: accounts.telephone,
          amount: vat ? 45.6 : 38,
          documentType: "invoice",
          documentReference: `PHONE-${String(13 + index)}`,
          detailComment: "Shop phone and card machine",
          lineItemComment: "Telephone and card terminal rental",
          paymentMethod: "bank-transfer",
        },
        "S",
      ),
    ),
  );
  fridays().forEach((day, index) =>
    push(
      coded(
        {
          sourceJournalID: "purchases",
          postingDate: day,
          accountMainID: accountOfLongCode("se", "subcontractors"),
          amount: 120,
          documentType: "invoice",
          documentReference: `DO-${String(index + 1).padStart(3, "0")}`,
          detailComment: COUNTERPARTIES.driver,
          lineItemComment: "Week's deliveries to cafes and customers",
          paymentMethod: "bank-transfer",
        },
        "E",
      ),
    ),
  );
  push(
    coded(
      {
        sourceJournalID: "purchases",
        postingDate: "2026-04-10",
        accountMainID: accounts.insurance,
        amount: 420,
        documentType: "invoice",
        documentReference: "MTM-26-0410",
        detailComment: COUNTERPARTIES.insurer,
        lineItemComment: "Shop contents and public liability insurance",
        paymentMethod: "bank-transfer",
      },
      "E",
    ),
  );
  push(
    coded(
      {
        sourceJournalID: "purchases",
        postingDate: "2027-02-15",
        accountMainID: accountOfLongCode("se", "legal-and-professional"),
        amount: vat ? 576 : 480,
        documentType: "invoice",
        documentReference: "PA-2702",
        detailComment: COUNTERPARTIES.accountant,
        lineItemComment: "Bookkeeping review",
        paymentMethod: "bank-transfer",
      },
      "S",
    ),
  );
  return { lines, push, coded };
}

// The bank lines every Self Employed step opens with: the balances brought
// forward and the opening debtors and creditors settled in April.
export function openingBankLines(openingBank, debtors, creditors, step) {
  const lines = [];
  for (const [account, amount] of Object.entries(openingBank)) {
    if (!amount) continue;
    lines.push(
      bankLine({
        "postingDate": START,
        "accountMainID": account,
        "debitCreditCode": amount >= 0 ? "D" : "C",
        "amount": Math.abs(amount),
        "documentReference": `${step}-BF-${account}`,
        "detailComment": "Balance brought forward",
        "lineItemComment": account === CASH_ACCOUNT ? "Cash in the till at the start of the year" : "Bank balance at the start of the year",
        "diya-gl:bankCode": "BC",
        "diya-gl:bankAccountID": account,
      }),
    );
  }
  for (const debtor of debtors.filter((entry) => entry.timing === "opening")) {
    lines.push(
      bankLine({
        "postingDate": "2026-04-20",
        "accountMainID": CURRENT_ACCOUNT,
        "debitCreditCode": "D",
        "amount": debtor.amount,
        "documentReference": debtor.invoice,
        "detailComment": debtor.counterparty,
        "lineItemComment": "Invoice outstanding at the start of the year, received",
        "diya-gl:bankCode": "DR",
        "diya-gl:bankAccountID": CURRENT_ACCOUNT,
      }),
    );
  }
  for (const creditor of creditors.filter((entry) => entry.timing === "opening")) {
    lines.push(
      bankLine({
        "postingDate": "2026-04-10",
        "accountMainID": CURRENT_ACCOUNT,
        "debitCreditCode": "C",
        "amount": creditor.amount,
        "documentReference": creditor.invoice,
        "detailComment": creditor.counterparty,
        "lineItemComment": "Invoice unpaid at the start of the year, paid",
        "diya-gl:bankCode": "CR",
        "diya-gl:bankAccountID": CURRENT_ACCOUNT,
      }),
    );
  }
  return lines;
}

export function drawingsLines(monthly, step) {
  return monthDays(28).map((day, index) =>
    bankLine({
      "postingDate": day,
      "accountMainID": CURRENT_ACCOUNT,
      "debitCreditCode": "C",
      "amount": monthly,
      "documentReference": `${step}-DL-${String(index + 1).padStart(2, "0")}`,
      "detailComment": SHOP.owner,
      "lineItemComment": "Drawings",
      "diya-gl:bankCode": "DL",
      "diya-gl:bankAccountID": CURRENT_ACCOUNT,
    }),
  );
}

// The month's settlements on the bank and cash books: the takings and
// customer payments received, the suppliers paid, and the cash takings
// banked at the month end, leaving the till's float. Each month is one
// receipt and one payment line a book, as a bank statement summarises them.
// The codes a transfer from the till to the current account carries on each
// book: the Self Employed Bank workbook's X and Cash workbook's BB.
export const SE_TRANSFER_CODES = { cashOut: "BB", bankIn: "X" };

export function settlementLines(lines, float, transferCodes = SE_TRANSFER_CODES) {
  const months = new Map();
  const monthOf = (line) => line.postingDate.slice(0, 7);
  for (const line of lines) {
    if (!line.paymentMethod || (line.sourceJournalID !== "sales" && line.sourceJournalID !== "purchases")) continue;
    if (line.documentType === "mileage-log") continue;
    const key = monthOf(line);
    if (!months.has(key)) months.set(key, { bankIn: 0, bankOut: 0, cashIn: 0, cashOut: 0 });
    const month = months.get(key);
    const cash = line.paymentMethod === "cash";
    if (line.sourceJournalID === "sales") month[cash ? "cashIn" : "bankIn"] += line.amount;
    else month[cash ? "cashOut" : "bankOut"] += line.amount;
  }
  const out = [];
  const pence = (value) => Math.round(value * 100) / 100;
  let till = float;
  for (const day of monthDays(28)) {
    const month = months.get(day.slice(0, 7));
    if (!month) continue;
    const ref = day.slice(0, 7).replace("-", "");
    const entry = (account, debitCreditCode, amount, code, detailComment, lineItemComment, suffix) =>
      bankLine({
        "postingDate": day,
        "accountMainID": account,
        debitCreditCode,
        "amount": pence(amount),
        "documentReference": `ST-${ref}-${suffix}`,
        detailComment,
        lineItemComment,
        "diya-gl:bankCode": code,
        "diya-gl:bankAccountID": account,
      });
    if (month.bankIn)
      out.push(entry(CURRENT_ACCOUNT, "D", month.bankIn, "DR", "Customers", "Card takings and customer payments for the month", "BI"));
    if (month.bankOut) out.push(entry(CURRENT_ACCOUNT, "C", month.bankOut, "CR", "Suppliers", "Supplier payments for the month", "BO"));
    if (month.cashIn) out.push(entry(CASH_ACCOUNT, "D", month.cashIn, "DR", "Customers", "Cash takings for the month", "CI"));
    if (month.cashOut) out.push(entry(CASH_ACCOUNT, "C", month.cashOut, "CR", "Suppliers", "Cash payments for the month", "CO"));
    till += month.cashIn - month.cashOut;
    const banked = pence(till - float);
    if (banked > 0) {
      out.push(entry(CASH_ACCOUNT, "C", banked, transferCodes.cashOut, "Bank", "Cash takings paid into the bank", "CB"));
      out.push(entry(CURRENT_ACCOUNT, "D", banked, transferCodes.bankIn, "Cash", "Cash takings paid in from the till", "XB"));
      till = float;
    }
  }
  return out;
}

// The month's receipt and payment lines, each matched to the sales and
// purchases it settles, so the ledgers and the month tabs show each invoice
// paid. settlementLines() makes the lines and gives them these references.
const SETTLEMENT_SIDES = {
  BI: { journalID: "sales", cash: false },
  BO: { journalID: "purchases", cash: false },
  CI: { journalID: "sales", cash: true },
  CO: { journalID: "purchases", cash: true },
};

export function matchedSettlements(lines) {
  return lines.map((line) => {
    const [, month, side] = (line.sourceJournalID === "bank" && line.documentReference?.match(/^ST-(\d{6})-(BI|BO|CI|CO)$/)) || [];
    if (!month) return line;
    const { journalID, cash } = SETTLEMENT_SIDES[side];
    const entries = lines
      .filter(
        (one) =>
          one.sourceJournalID === journalID &&
          one.paymentMethod !== undefined &&
          (one.paymentMethod === "cash") === cash &&
          one.documentType !== "mileage-log" &&
          one.postingDate.slice(0, 7).replace("-", "") === month,
      )
      .map((one) => ({ entryNumber: one.entryNumber, amount: one.amount }));
    return { ...line, [MATCH_FIELD]: { state: "confirmed", entries } };
  });
}

// The invoices a journal's lines leave unpaid at the year end: a sale or a
// purchase with no payment recorded.
export function unpaidAtYearEnd(lines, journal) {
  return lines
    .filter((line) => line.sourceJournalID === journal && !line.paymentMethod)
    .map((line) => ({ counterparty: line.detailComment, invoice: line.documentReference, amount: line.amount, timing: "closing" }));
}

function seBook({ rateData, vatRegistered, comment, carried, closingStock, lines, fixedAssets, openingBank }) {
  const book = buildNewBook({ product: "se", businessName: SHOP.name, yearEnd: LADDER_YEAR_END, vatRegistered }, rateData);
  book.documentInfo.entriesComment = comment;
  Object.assign(book.entityInformation, seEntity(vatRegistered));
  for (const [id, account] of Object.entries(SE_SALES_ACCOUNTS)) book.accounts.sales[id] = account;
  const openingDebtors = (carried.debtors || []).filter((entry) => entry.timing === "opening");
  const openingCreditors = (carried.creditors || []).filter((entry) => entry.timing === "opening");
  const sum = (entries) => Math.round(entries.reduce((total, entry) => total + entry.amount, 0) * 100) / 100;
  book.openingBalances = {
    stock: carried.stock.openingValue,
    tradeDebtors: sum(openingDebtors),
    tradeCreditors: sum(openingCreditors),
    bankAccounts: openingBank,
  };
  book.stock = { openingValue: carried.stock.openingValue, closingValue: closingStock };
  book.debtors = [...openingDebtors, ...unpaidAtYearEnd(lines, "sales")];
  book.creditors = [...openingCreditors, ...unpaidAtYearEnd(lines, "purchases")];
  book.fixedAssets = fixedAssets;
  return book;
}

// L1's van, carried into the Self Employed workbook: a year's accounts
// depreciation at the motor vehicle rate, and the tax written down value L1
// left it at after the Annual Investment Allowance.
function vanIntoSelfEmployed(asset, rateData) {
  const depreciation = Math.round(asset.cost * rateData.depreciation.motor_vehicles * 100) / 100;
  return { ...asset, accumulatedDepreciation: depreciation };
}

/** L2: the shop moves onto the Self Employed workbook. */
export function l2(rateData, nextYearRates) {
  const l1 = { book: l1Book(rateData), lines: l1Lines() };
  const carried = closingOf(l1.book, l1.lines, nextYearRates).book;
  const openingBank = { [CURRENT_ACCOUNT]: 7500, [CASH_ACCOUNT]: 150 };
  const fixedAssets = [
    ...carried.fixedAssets.map((asset) => vanIntoSelfEmployed(asset, rateData)),
    { assetID: "CS-TILL-1", class: "plantMachinery", description: "Shop till and card reader", cost: 1200, acquiredDate: "2026-06-02" },
    { assetID: "CS-PC-1", class: "computerTechnology", description: "Shop computer", cost: 900, acquiredDate: "2026-06-02" },
  ];
  const { lines, push } = seYearLines({ vat: false, growth: 0.9 });
  for (const asset of fixedAssets.filter((entry) => entry.acquiredDate >= START)) {
    push({
      "sourceJournalID": "purchases",
      "postingDate": asset.acquiredDate,
      "accountMainID": accountOfLongCode("se", "fixed-asset-purchases"),
      "amount": asset.cost,
      "documentType": "invoice",
      "documentReference": `TS-${asset.assetID}`,
      "detailComment": COUNTERPARTIES.tillSupplier,
      "lineItemComment": asset.description,
      "paymentMethod": "bank-transfer",
      "diya-gl:assetID": asset.assetID,
    });
  }
  const book = seBook({
    rateData,
    vatRegistered: false,
    comment: "The cheese shop on the Self Employed workbook: bank and cash, a cafe's invoices, a till and a computer, a delivery driver",
    carried,
    closingStock: 5600,
    lines,
    fixedAssets,
    openingBank,
  });
  lines.push(
    ...openingBankLines(openingBank, book.debtors, book.creditors, "L2"),
    ...settlementLines(lines, openingBank[CASH_ACCOUNT]),
    ...drawingsLines(1100, "L2"),
  );
  return { book, lines: matchedSettlements(numbered(lines)) };
}

// The bank lines of an earlier step's balances carried into this one.
export function carriedOpening(carried) {
  return { ...(carried.openingBalances?.bankAccounts || {}) };
}

// A quarter's VAT paid to HMRC, or repaid by it, a month and seven days after
// the quarter ends. The quarter ending with the year falls due after it, so
// the next step settles it.
export function vatPaymentLines(returns) {
  const out = [];
  for (const { periodEnd, dueDate, boxes } of returns) {
    if (dueDate > LAST_ENTRY_DAY || boxes.box5 === 0) continue;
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
        "diya-gl:bankCode": repayment ? "RV" : "RP",
        "diya-gl:bankAccountID": CURRENT_ACCOUNT,
      }),
    );
  }
  return out;
}

export const VAT_QUARTER_ENDS = ["2026-06-30", "2026-09-30", "2026-12-31", "2027-03-31"];

/** L3: the shop registers for VAT and adds wine and kitchenware. */
export async function l3(rateData, nextYearRates, deriveVatReturn) {
  const previous = l2(rateData, nextYearRates);
  const carried = closingOf(previous.book, previous.lines, nextYearRates).book;
  const openingBank = carriedOpening(carried);
  const { lines } = seYearLines({ vat: true, growth: 1 });
  const book = seBook({
    rateData,
    vatRegistered: true,
    comment: "The cheese shop registered for VAT: zero-rated cheese, standard-rated wine and kitchenware, quarterly returns",
    carried,
    closingStock: 7400,
    lines,
    fixedAssets: carried.fixedAssets,
    openingBank,
  });
  lines.push(
    ...openingBankLines(openingBank, book.debtors, book.creditors, "L3"),
    ...settlementLines(lines, openingBank[CASH_ACCOUNT] || 0),
  );
  lines.push(...drawingsLines(1400, "L3"));
  const beforeVatPayments = numbered(lines);
  const returns = [];
  for (const periodEnd of VAT_QUARTER_ENDS) returns.push(await deriveVatReturn(book, beforeVatPayments, { periodEnd }));
  return { book, lines: matchedSettlements(numbered([...lines, ...vatPaymentLines(returns)])), returns };
}

export const ASSISTANT = {
  employeeID: "CS-EMP-1",
  name: COUNTERPARTIES.assistant,
  role: "Shop assistant",
  grossPay: 1450,
  payFrequency: "monthly",
  taxCode: "1257L",
  niCategory: "A",
  startDate: "2026-06-08",
  isDirector: false,
  starterDeclaration: "A",
  nationalInsuranceNumber: "AB654321D",
};

// The year's PAYE rates for a monthly payslip, from HMRC's "Rates and
// thresholds for employers 2026 to 2027"
// (https://www.gov.uk/guidance/rates-and-thresholds-for-employers-2026-to-2027).
export const PAYE_2026_27 = Object.freeze({
  basicRate: 0.2,
  primaryThresholdMonthly: 1048,
  employeeMainRate: 0.08,
  secondaryThresholdMonthly: 417,
  employerRate: 0.15,
});

// One month's payslip for the shop assistant on tax code 1257L, worked out
// with HMRC's monthly tables: the code's free pay, tax at the basic rate on
// taxable pay rounded down to whole pounds, employee NI above the primary
// threshold and employer NI above the secondary threshold.
export function assistantPayslip() {
  const gross = ASSISTANT.grossPay;
  const pence = (value) => Math.round(value * 100) / 100;
  const freePay = pence((1257 * 10 + 9) / 12);
  const incomeTax = pence(Math.floor(gross - freePay) * PAYE_2026_27.basicRate);
  const employeeNI = pence((gross - PAYE_2026_27.primaryThresholdMonthly) * PAYE_2026_27.employeeMainRate);
  const employerNI = pence((gross - PAYE_2026_27.secondaryThresholdMonthly) * PAYE_2026_27.employerRate);
  return { gross, incomeTax, employeeNI, employerNI, netPay: pence(gross - incomeTax - employeeNI) };
}

/** L4: the shop takes on a shop assistant, paid monthly through Payslips. */
export async function l4(rateData, nextYearRates, deriveVatReturn, payrollData) {
  const previous = await l3(rateData, nextYearRates, deriveVatReturn);
  const carried = closingOf(previous.book, previous.lines, nextYearRates).book;
  const openingBank = carriedOpening(carried);
  const { lines } = seYearLines({ vat: true, growth: 1.15 });
  const book = seBook({
    rateData,
    vatRegistered: true,
    comment: "The cheese shop with a shop assistant on the payroll: monthly pay runs, Employment Allowance, PAYE paid on the 22nd",
    carried,
    closingStock: 7900,
    lines,
    fixedAssets: carried.fixedAssets,
    openingBank,
  });
  book.employees = [ASSISTANT];
  // The shop claims the Employment Allowance on its first Employer Payment
  // Summary, for tax month 3 (6 June to 5 July), the month of the first pay run.
  book.tax.nationalInsurance.employmentAllowance = payrollData.employment_allowance.amount;
  book.employerPaymentSummaries = [{ taxYear: "2026-27", taxMonth: 3, employmentAllowance: true }];
  const slip = assistantPayslip();
  const payDays = monthDays(28).filter((day) => day >= ASSISTANT.startDate);
  payDays.forEach((day) => {
    const month = day.slice(0, 7);
    lines.push({
      "sourceJournalID": "payroll",
      "postingDate": day,
      "accountMainID": accountOfLongCode("se", "wages-and-salaries"),
      "amount": slip.gross,
      "documentType": "payslip",
      "documentReference": `PAY-${ASSISTANT.employeeID}-${month}`,
      "detailComment": ASSISTANT.name,
      "lineItemComment": `${new Date(`${day}T00:00:00Z`).toLocaleString("en-GB", { month: "short", timeZone: "UTC" })} salary`,
      "diya-gl:employeeID": ASSISTANT.employeeID,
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
        "documentReference": `W-${month}`,
        "detailComment": ASSISTANT.name,
        "lineItemComment": "Net wages",
        "diya-gl:bankCode": "W",
        "diya-gl:bankAccountID": CURRENT_ACCOUNT,
      }),
    );
    // The PAYE for the month is paid on the 22nd of the next. Employment
    // Allowance takes the employer's NI, so the payment is the tax and the
    // employee's NI.
    const due = `${addDays(`${month}-28`, 7).slice(0, 7)}-22`;
    if (due <= LAST_ENTRY_DAY) {
      lines.push(
        bankLine({
          "postingDate": due,
          "accountMainID": CURRENT_ACCOUNT,
          "debitCreditCode": "C",
          "amount": Math.round((slip.incomeTax + slip.employeeNI) * 100) / 100,
          "documentReference": `PAYE-${month}`,
          "detailComment": "HMRC",
          "lineItemComment": `PAYE and NI for ${month}`,
          "diya-gl:bankCode": "RP",
          "diya-gl:bankAccountID": CURRENT_ACCOUNT,
        }),
      );
    }
  });
  // L3's last VAT return falls due after its year end, so this step settles it.
  const lastReturn = previous.returns[previous.returns.length - 1];
  if (lastReturn.boxes.box5 !== 0) {
    const repayment = lastReturn.boxes.box5 < 0;
    lines.push(
      bankLine({
        "postingDate": yearEarlier(lastReturn.dueDate),
        "accountMainID": CURRENT_ACCOUNT,
        "debitCreditCode": repayment ? "D" : "C",
        "amount": Math.abs(lastReturn.boxes.box5),
        "documentReference": `VAT-${yearEarlier(lastReturn.periodEnd)}`,
        "detailComment": "HMRC",
        "lineItemComment": repayment ? "VAT repaid for the last quarter of the year before" : "VAT for the last quarter of the year before",
        "diya-gl:bankCode": repayment ? "RV" : "RP",
        "diya-gl:bankAccountID": CURRENT_ACCOUNT,
      }),
    );
  }
  lines.push(
    ...openingBankLines(openingBank, book.debtors, book.creditors, "L4"),
    ...settlementLines(lines, openingBank[CASH_ACCOUNT] || 0),
  );
  lines.push(...drawingsLines(800, "L4"));
  const beforeVatPayments = numbered(lines);
  const returns = [];
  for (const periodEnd of VAT_QUARTER_ENDS) returns.push(await deriveVatReturn(book, beforeVatPayments, { periodEnd }));
  return { book, lines: matchedSettlements(numbered([...lines, ...vatPaymentLines(returns)])), returns };
}
