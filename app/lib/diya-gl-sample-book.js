// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-sample-book.js — sample books for tutorials, tests and demos. Each
// scenario is one business's whole year of lines; sampleBook keeps the lines
// up to a day in that year and marks the book with diya-gl:sample, so a page
// can show it as sample records and nothing is filed from it. The lines are
// written out in full here, so a scenario and a day always give the same book.
// The cheese shop's ladder books are whole DIYA-GL books with their own tax
// tables, read from diya-gl-sample-ladder.js.

import { accountOfLongCode } from "./account-codes.js";
import { buildNewBook } from "./diya-gl-new-book.js";
import { LADDER_BOOKS } from "./diya-gl-sample-ladder.js";

export const SAMPLE_FIELD = "diya-gl:sample";
const BANK_ACCOUNT_FIELD = "diya-gl:bankAccountID";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const round2 = (value) => Math.round(value * 100) / 100;

function addDays(day, days) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

// The months of a year from its first day, as YYYY-MM, with the day of each
// month a line falls on clamped to the month's last day.
function monthsFrom(start) {
  const [year, month] = start.split("-").map(Number);
  return Array.from({ length: 12 }, (_, index) => {
    const date = new Date(Date.UTC(year, month - 1 + index, 1));
    return date.toISOString().slice(0, 7);
  });
}

function dayOf(month, day) {
  const [year, monthNumber] = month.split("-").map(Number);
  const last = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  return `${month}-${String(Math.min(day, last)).padStart(2, "0")}`;
}

// A scenario's lines before entry numbers are given: each a sale, purchase or
// bank line, with its own VAT code and rate, and its account by its long code.
function sale({ day, account, amount, customer, item, reference, vatRate }) {
  return {
    sourceJournalID: "sales",
    postingDate: day,
    accountMainID: account,
    amount,
    documentType: "invoice",
    documentReference: reference,
    detailComment: customer,
    lineItemComment: item,
    taxCode: vatRate ? "S" : "NA",
    taxRate: vatRate || 0,
    paymentMethod: "bank-transfer",
  };
}

function purchase({ day, account, amount, supplier, item, reference, taxCode = "NA", vatRate = 0, paymentMethod = "bank-transfer" }) {
  const line = {
    sourceJournalID: "purchases",
    postingDate: day,
    accountMainID: account,
    amount,
    documentType: "invoice",
    detailComment: supplier,
    lineItemComment: item,
    taxCode,
    taxRate: vatRate,
    paymentMethod,
  };
  if (reference) line.documentReference = reference;
  return line;
}

function bank({ day, account, side, code, amount, who, item, reference }) {
  return {
    "sourceJournalID": "bank",
    "postingDate": day,
    "accountMainID": account,
    "debitCreditCode": side,
    amount,
    "documentType": "bank-statement",
    "documentReference": reference,
    "detailComment": who,
    "lineItemComment": item,
    "taxCode": "OS",
    "taxRate": 0,
    "diya-gl:bankCode": code,
    [BANK_ACCOUNT_FIELD]: account,
  };
}

const gross = (line) => round2(line.amount * (1 + (line.taxRate || 0)));

// The line with its chart's account for each long code.
function withAccountsOf(chart, line) {
  const accountMainID = accountOfLongCode(chart, line.accountMainID);
  return { ...line, accountMainID, ...(line[BANK_ACCOUNT_FIELD] ? { [BANK_ACCOUNT_FIELD]: accountMainID } : {}) };
}

// ── Marlow Joinery Ltd ────────────────────────────────────────────────────
// A joinery company registered for VAT, its year 1 April 2026 to 31 March
// 2027. Customers pay 21 days after the invoice; timber is paid 14 days after
// it is bought, the rest on the day. Every line is standard rated, as the
// Company package's VAT returns read them.

const MARLOW_JOBS = [
  ["Thames Valley Homes", "Staircase and balustrade", 4250.0],
  ["Cookham Kitchens", "Kitchen carcasses", 2980.0],
  ["Bourne End Lettings", "Sash window repairs", 1640.0],
  ["Thames Valley Homes", "Internal doors and frames", 3720.0],
  ["Cookham Kitchens", "Worktops and end panels", 2215.0],
  ["Bourne End Lettings", "Skirting and architrave", 1185.0],
];
const MARLOW_FURNITURE = [
  ["Henley Interiors", "Fitted wardrobes", 3150.0],
  ["Wycombe Developments", "Show home fit-out", 5400.0],
  ["Hambleden Estate", "Library shelving", 2760.0],
];
const MARLOW_TIMBER = [1180.0, 1325.5, 980.0, 1410.25, 1095.0, 1260.0, 875.4, 1340.0, 1150.0, 990.75, 1205.0, 1385.0];

function marlowLines(start, end) {
  const vatRate = 0.2;
  const lines = [
    bank({
      day: start,
      account: "current-account",
      side: "D",
      code: "BC",
      amount: 8000.0,
      who: "Balance brought forward",
      item: "Current account opening balance",
      reference: "MJ-BC-01",
    }),
  ];
  const settled = [];
  monthsFrom(start).forEach((month, index) => {
    const number = String(index + 1).padStart(2, "0");
    const [customer, item, amount] = MARLOW_JOBS[index % MARLOW_JOBS.length];
    const [furnitureCustomer, furnitureItem, furnitureAmount] = MARLOW_FURNITURE[index % MARLOW_FURNITURE.length];
    const job = sale({ day: dayOf(month, 6), account: "sales-product-a", amount, customer, item, reference: `MJ-${number}06`, vatRate });
    const fitted = sale({
      day: dayOf(month, 20),
      account: "sales-product-b",
      amount: furnitureAmount,
      customer: furnitureCustomer,
      item: furnitureItem,
      reference: `MJ-${number}20`,
      vatRate,
    });
    const rent = purchase({
      day: dayOf(month, 1),
      account: "rent-and-rates",
      amount: 950.0,
      supplier: "Riverside Workshops",
      item: "Workshop rent",
      reference: `RW-${month}`,
      taxCode: "S",
      vatRate,
      paymentMethod: "standing-order",
    });
    const timber = purchase({
      day: dayOf(month, 9),
      account: "stock-and-materials",
      amount: MARLOW_TIMBER[index],
      supplier: "Chiltern Timber",
      item: "Hardwood and sheet materials",
      reference: `CT-${4100 + index}`,
      taxCode: "S",
      vatRate,
    });
    const fuel = purchase({
      day: dayOf(month, 15),
      account: "travel-and-hotels",
      amount: 165.0,
      supplier: "Shell",
      item: "Van fuel",
      taxCode: "S",
      vatRate,
      paymentMethod: "debit-card",
    });
    lines.push(job, fitted, rent, timber, fuel);
    settled.push([job, 21, "DR"], [fitted, 21, "DR"], [rent, 0, "CR"], [timber, 14, "CR"], [fuel, 0, "CR"]);
    if (index === 0) {
      const service = purchase({
        day: dayOf(month, 3),
        account: "repairs-and-maintenance",
        amount: 285.0,
        supplier: "Wycombe Tool Services",
        item: "Saw and planer service",
        reference: "WTS-2604",
        taxCode: "S",
        vatRate,
        paymentMethod: "debit-card",
      });
      lines.push(service);
      settled.push([service, 0, "CR"]);
    }
  });
  settled.forEach(([line, days, code], index) => {
    const day = addDays(line.postingDate, days);
    if (day > end) return;
    lines.push(
      bank({
        day,
        account: "current-account",
        side: code === "DR" ? "D" : "C",
        code,
        amount: gross(line),
        who: line.detailComment,
        item: code === "DR" ? `Paid ${line.documentReference}` : line.lineItemComment,
        reference: `MJ-BNK-${String(index + 1).padStart(3, "0")}`,
      }),
    );
  });
  return lines;
}

// ── Priya Shah Photography ────────────────────────────────────────────────
// A sole trader photographer on the cash basis, not registered for VAT, her
// year 6 April 2026 to 5 April 2027. Weddings run May to September; portraits
// and prints the year round.

const PRIYA_WEDDINGS = {
  5: [["Hollis and Grant", 1650.0]],
  6: [
    ["Okafor and Bell", 1850.0],
    ["Turner and Mistry", 1450.0],
  ],
  7: [
    ["Dawson and Reyes", 1850.0],
    ["Kaur and Lennox", 1650.0],
  ],
  8: [["Price and Adeyemi", 1450.0]],
  9: [["Walsh and Chen", 1650.0]],
};
const PRIYA_PORTRAITS = [280.0, 340.0, 220.0, 260.0, 310.0, 395.0, 450.0, 480.0, 240.0, 225.0, 300.0, 365.0];

function priyaLines(start, end) {
  const lines = [
    bank({
      day: start,
      account: "current-account",
      side: "D",
      code: "BC",
      amount: 3250.0,
      who: "Balance brought forward",
      item: "Current account opening balance",
      reference: "PS-BC-01",
    }),
  ];
  const settled = [];
  monthsFrom(start).forEach((month, index) => {
    const number = String(index + 1).padStart(2, "0");
    const monthNumber = Number(month.slice(5, 7));
    (PRIYA_WEDDINGS[monthNumber] || []).forEach(([couple, amount], wedding) => {
      settled.push(
        sale({
          day: dayOf(month, 13 + wedding * 7),
          account: "sales-product-a",
          amount,
          customer: couple,
          item: "Wedding photography",
          reference: `PS-${number}W${wedding + 1}`,
        }),
      );
    });
    settled.push(
      sale({
        day: dayOf(month, 18),
        account: "sales-product-b",
        amount: PRIYA_PORTRAITS[index],
        customer: "Portrait sessions",
        item: "Family and headshot sessions",
        reference: `PS-${number}P`,
      }),
    );
    if (index % 2 === 1) {
      settled.push(
        sale({
          day: dayOf(month, 27),
          account: "sales-product-c",
          amount: 135.0,
          customer: "Print orders",
          item: "Prints and albums",
          reference: `PS-${number}A`,
        }),
      );
    }
    settled.push(
      purchase({
        day: dayOf(month, 8),
        account: "general-admin",
        amount: 19.97,
        supplier: "Adobe",
        item: "Photography software",
        paymentMethod: "debit-card",
      }),
      purchase({
        day: dayOf(month, 12),
        account: "motor-expenses",
        amount: 68.0,
        supplier: "BP",
        item: "Car fuel",
        paymentMethod: "debit-card",
      }),
      purchase({
        day: dayOf(month, 22),
        account: "advertising",
        amount: 40.0,
        supplier: "Meta",
        item: "Instagram adverts",
        paymentMethod: "debit-card",
      }),
    );
  });
  // The cash basis records a line on the day the money moves, so each sale or
  // purchase is matched by a bank line on its own day.
  settled.forEach((line, index) => {
    lines.push(line);
    if (line.postingDate > end) return;
    const receipt = line.sourceJournalID === "sales";
    lines.push(
      bank({
        day: line.postingDate,
        account: "current-account",
        side: receipt ? "D" : "C",
        code: receipt ? "DR" : "CR",
        amount: line.amount,
        who: line.detailComment,
        item: line.lineItemComment,
        reference: `PS-BNK-${String(index + 1).padStart(3, "0")}`,
      }),
    );
  });
  return lines;
}

// A ladder step names its business as the book does, with the step.
function ladderScenario(name, { step, book, lines }) {
  const partnership = name.endsWith("-partnership") ? " as a partnership" : "";
  return { business: `${book.entityInformation.organizationIdentifier}, ladder step ${step}${partnership}`, step, book, lines };
}

/**
 * The sample scenarios by name. A made-up business gives the new book it
 * starts from, the rate data file of its year (app/data/<rates>.toml), its
 * chart's own wording and its whole year of lines. A ladder step gives its
 * whole book and its year of lines.
 */
export const SAMPLE_SCENARIOS = {
  "marlow-joinery": {
    business: "Marlow Joinery Ltd",
    newBook: { product: "ltd", businessName: "Marlow Joinery Ltd", yearEnd: "2027-03-31", vatRegistered: true },
    rates: "ltd-2026",
    description: "Joinery, staircases and fitted furniture",
    accounts: { sales: { "sales-product-a": "Joinery work", "sales-product-b": "Fitted furniture" } },
    lines: marlowLines,
  },
  "priya-shah-photography": {
    business: "Priya Shah Photography",
    newBook: { product: "se", businessName: "Priya Shah Photography", yearEnd: "2027-04-05" },
    rates: "se-2026-2027",
    description: "Wedding and portrait photography",
    accounts: { sales: { "sales-product-a": "Weddings", "sales-product-b": "Portraits", "sales-product-c": "Prints and albums" } },
    lines: priyaLines,
  },
  ...Object.fromEntries(Object.entries(LADDER_BOOKS).map(([name, ladder]) => [name, ladderScenario(name, ladder)])),
};

/**
 * A sample book as it stands on a day of its scenario's year: the scenario's
 * lines up to and including asOf, numbered in date order, and the book
 * marked with diya-gl:sample. Called with two arguments, as a browser page
 * that reads no file calls it, the book carries no tax tables, as a new book
 * started there does; a caller that loads app/data/<rates>.toml for the
 * scenario's `rates` and passes it gets the year's tax tables. A ladder
 * step's book carries its own tax tables and keeps its lines' entry numbers.
 * @param {string} scenario - a name from SAMPLE_SCENARIOS
 * @param {string} asOf - YYYY-MM-DD, a day in the scenario's year
 * @param {Object} [rateData] - the parsed app/data/<rates>.toml of SAMPLE_SCENARIOS[scenario].rates, for the book's tax tables
 * @returns {{book: Object, lines: Array}}
 */
export function sampleBook(scenario, asOf, rateData) {
  const definition = SAMPLE_SCENARIOS[scenario];
  if (!definition)
    throw new Error(`Unknown sample scenario "${scenario}"; a sample book is one of ${Object.keys(SAMPLE_SCENARIOS).join(", ")}`);
  const book = definition.book ? structuredClone(definition.book) : buildNewBook(definition.newBook, rateData);
  const { periodCoveredStart: start, periodCoveredEnd: end } = book.documentInfo;
  if (typeof asOf !== "string" || !ISO_DATE.test(asOf) || Number.isNaN(Date.parse(`${asOf}T00:00:00Z`)) || addDays(asOf, 0) !== asOf) {
    throw new Error(`asOf "${asOf}" is not a YYYY-MM-DD date`);
  }
  if (asOf < start || asOf > end) {
    throw new Error(`asOf ${asOf} is outside ${definition.business}'s year, ${start} to ${end}`);
  }
  book.documentInfo.entriesComment = `Sample records for ${definition.business} as on ${asOf}`;
  book[SAMPLE_FIELD] = { scenario, asOf };
  if (definition.book) {
    return { book, lines: definition.lines.filter((line) => line.postingDate <= asOf).map((line) => ({ ...line })) };
  }
  book.entityInformation.organizationDescription = definition.description;
  const chart = definition.newBook.product;
  for (const [table, names] of Object.entries(definition.accounts)) {
    for (const [longCode, name] of Object.entries(names))
      book.accounts[table][accountOfLongCode(chart, longCode)].accountMainDescription = name;
  }
  const lines = definition
    .lines(start, end)
    .map((line) => withAccountsOf(chart, line))
    .filter((line) => line.postingDate <= asOf)
    .map((line, index) => ({ ...line, order: index }))
    .sort((a, b) => (a.postingDate === b.postingDate ? a.order - b.order : a.postingDate < b.postingDate ? -1 : 1))
    .map(({ order, ...line }, index) => ({ entryNumber: `TXN-${String(index + 1).padStart(4, "0")}`, ...line }));
  return { book, lines };
}
