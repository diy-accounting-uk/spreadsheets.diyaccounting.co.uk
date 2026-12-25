// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-tutorial-definitions.js — the tutorials as data. A tutorial works
// in one sample book (diya-gl-sample-book.js). Each step opens that book as
// it stands on startsAsOf and asks for the entries dated after it, up to and
// including endsAsOf. Each entry is the line the learner makes, with the
// words that ask for it. The entries are the scenario's own lines, so the
// sample book on endsAsOf is a book that completes the step.

const sale = (fields) => ({
  sourceJournalID: "sales",
  documentType: "invoice",
  paymentMethod: "bank-transfer",
  ...fields,
});

const purchase = (fields) => ({
  sourceJournalID: "purchases",
  documentType: "invoice",
  ...fields,
});

const bank = (fields) => ({
  "sourceJournalID": "bank",
  "accountMainID": "current-account",
  "documentType": "bank-statement",
  "taxCode": "OS",
  "taxRate": 0,
  "diya-gl:bankAccountID": "current-account",
  ...fields,
});

export const TUTORIAL_DEFINITIONS = [
  {
    id: "marlow-joinery-april",
    title: "A company's first month with VAT",
    scenario: "marlow-joinery",
    words:
      "Marlow Joinery Ltd is registered for VAT. Its year starts on 1 April 2026. Record its April sales, supplier invoices and bank lines in the DIYA-GL book, one step at a time.",
    steps: [
      {
        id: "first-sale",
        title: "Record a sales invoice",
        startsAsOf: "2026-04-05",
        endsAsOf: "2026-04-06",
        words:
          "A sales invoice records what a customer owes. Enter the net amount and the VAT code; the VAT is worked out from them. The customer pays later, so no bank line is made yet.",
        entries: [
          {
            id: "staircase-invoice",
            words:
              "Sales invoice MJ-0106 on 6 April 2026 to Thames Valley Homes for a staircase and balustrade: £4,250.00 net to Joinery work (4000), standard rated at 20%.",
            line: sale({
              postingDate: "2026-04-06",
              accountMainID: "sales-product-a",
              amount: 4250,
              taxCode: "S",
              taxRate: 0.2,
              documentReference: "MJ-0106",
              detailComment: "Thames Valley Homes",
              lineItemComment: "Staircase and balustrade",
            }),
          },
        ],
      },
      {
        id: "supplier-invoices",
        title: "Record supplier invoices",
        startsAsOf: "2026-04-06",
        endsAsOf: "2026-04-15",
        words:
          "A supplier invoice records what the company owes. Timber is paid 14 days later, so it has no bank line yet. Fuel is paid by card on the day, so it has a bank line on the same day for the amount with VAT.",
        entries: [
          {
            id: "timber-invoice",
            words:
              "Supplier invoice CT-4100 on 9 April 2026 from Chiltern Timber for hardwood and sheet materials: £1,180.00 net to account 5000, standard rated at 20%, paid by bank transfer.",
            line: purchase({
              postingDate: "2026-04-09",
              accountMainID: "stock-and-materials",
              amount: 1180,
              taxCode: "S",
              taxRate: 0.2,
              documentReference: "CT-4100",
              detailComment: "Chiltern Timber",
              lineItemComment: "Hardwood and sheet materials",
              paymentMethod: "bank-transfer",
            }),
          },
          {
            id: "fuel-receipt",
            words: "Van fuel on 15 April 2026 from Shell: £165.00 net to account 5600, standard rated at 20%, paid by debit card.",
            line: purchase({
              postingDate: "2026-04-15",
              accountMainID: "travel-and-hotels",
              amount: 165,
              taxCode: "S",
              taxRate: 0.2,
              detailComment: "Shell",
              lineItemComment: "Van fuel",
              paymentMethod: "debit-card",
            }),
          },
          {
            id: "fuel-payment",
            words: "The card payment for the fuel on 15 April 2026: £198.00 out of the current account (1200), bank code CR.",
            line: bank({
              "postingDate": "2026-04-15",
              "debitCreditCode": "C",
              "diya-gl:bankCode": "CR",
              "amount": 198,
              "documentReference": "MJ-BNK-005",
              "detailComment": "Shell",
              "lineItemComment": "Van fuel",
            }),
          },
        ],
      },
      {
        id: "second-sale",
        title: "Record a sale to a second income account",
        startsAsOf: "2026-04-15",
        endsAsOf: "2026-04-20",
        words:
          "The company sells fitted furniture as well as joinery. Its sales go to their own income account, so the accounts show each kind of work.",
        entries: [
          {
            id: "wardrobes-invoice",
            words:
              "Sales invoice MJ-0120 on 20 April 2026 to Henley Interiors for fitted wardrobes: £3,150.00 net to Fitted furniture (4001), standard rated at 20%.",
            line: sale({
              postingDate: "2026-04-20",
              accountMainID: "sales-product-b",
              amount: 3150,
              taxCode: "S",
              taxRate: 0.2,
              documentReference: "MJ-0120",
              detailComment: "Henley Interiors",
              lineItemComment: "Fitted wardrobes",
            }),
          },
        ],
      },
      {
        id: "april-bank",
        title: "Record a payment and a receipt from the bank statement",
        startsAsOf: "2026-04-20",
        endsAsOf: "2026-04-30",
        words:
          "The bank statement shows money that moved for invoices entered earlier. Each bank line is the amount with VAT, because that is what was paid or received.",
        entries: [
          {
            id: "timber-payment",
            words:
              "The payment to Chiltern Timber on 23 April 2026 for invoice CT-4100: £1,416.00 out of the current account (1200), bank code CR.",
            line: bank({
              "postingDate": "2026-04-23",
              "debitCreditCode": "C",
              "diya-gl:bankCode": "CR",
              "amount": 1416,
              "documentReference": "MJ-BNK-004",
              "detailComment": "Chiltern Timber",
              "lineItemComment": "Hardwood and sheet materials",
            }),
          },
          {
            id: "staircase-receipt",
            words:
              "The receipt from Thames Valley Homes on 27 April 2026 for invoice MJ-0106: £5,100.00 into the current account (1200), bank code DR.",
            line: bank({
              "postingDate": "2026-04-27",
              "debitCreditCode": "D",
              "diya-gl:bankCode": "DR",
              "amount": 5100,
              "documentReference": "MJ-BNK-001",
              "detailComment": "Thames Valley Homes",
              "lineItemComment": "Paid MJ-0106",
            }),
          },
        ],
      },
    ],
  },
  {
    id: "priya-shah-photography-may",
    title: "A sole trader's month on the cash basis",
    scenario: "priya-shah-photography",
    words:
      "Priya Shah Photography is a sole trader on the cash basis and is not registered for VAT. A line is recorded on the day the money moves, with a bank line for the same amount on the same day. Record May 2026 in the DIYA-GL book, one step at a time.",
    steps: [
      {
        id: "may-costs",
        title: "Record costs paid by card",
        startsAsOf: "2026-04-30",
        endsAsOf: "2026-05-12",
        words: "Each cost paid by card is a purchase line and a bank line out of the current account on the same day, for the same amount.",
        entries: [
          {
            id: "software",
            words: "Photography software from Adobe on 8 May 2026: £19.97 to account 5501, no VAT, paid by debit card.",
            line: purchase({
              postingDate: "2026-05-08",
              accountMainID: "general-admin",
              amount: 19.97,
              taxCode: "NA",
              taxRate: 0,
              detailComment: "Adobe",
              lineItemComment: "Photography software",
              paymentMethod: "debit-card",
            }),
          },
          {
            id: "software-payment",
            words: "The card payment to Adobe on 8 May 2026: £19.97 out of the current account (1200), bank code CR.",
            line: bank({
              "postingDate": "2026-05-08",
              "debitCreditCode": "C",
              "diya-gl:bankCode": "CR",
              "amount": 19.97,
              "documentReference": "PS-BNK-008",
              "detailComment": "Adobe",
              "lineItemComment": "Photography software",
            }),
          },
          {
            id: "fuel",
            words: "Car fuel from BP on 12 May 2026: £68.00 to account 5601, no VAT, paid by debit card.",
            line: purchase({
              postingDate: "2026-05-12",
              accountMainID: "motor-expenses",
              amount: 68,
              taxCode: "NA",
              taxRate: 0,
              detailComment: "BP",
              lineItemComment: "Car fuel",
              paymentMethod: "debit-card",
            }),
          },
          {
            id: "fuel-payment",
            words: "The card payment to BP on 12 May 2026: £68.00 out of the current account (1200), bank code CR.",
            line: bank({
              "postingDate": "2026-05-12",
              "debitCreditCode": "C",
              "diya-gl:bankCode": "CR",
              "amount": 68,
              "documentReference": "PS-BNK-009",
              "detailComment": "BP",
              "lineItemComment": "Car fuel",
            }),
          },
        ],
      },
      {
        id: "first-wedding",
        title: "Record the first wedding of the season",
        startsAsOf: "2026-05-12",
        endsAsOf: "2026-05-13",
        words: "On the cash basis a sale is recorded on the day the customer pays, with the receipt into the bank on the same day.",
        entries: [
          {
            id: "wedding-sale",
            words:
              "Wedding photography for Hollis and Grant, paid on 13 May 2026: £1,650.00 to Weddings (4000), no VAT, reference PS-02W1.",
            line: sale({
              postingDate: "2026-05-13",
              accountMainID: "sales-product-a",
              amount: 1650,
              taxCode: "NA",
              taxRate: 0,
              documentReference: "PS-02W1",
              detailComment: "Hollis and Grant",
              lineItemComment: "Wedding photography",
            }),
          },
          {
            id: "wedding-receipt",
            words: "The receipt from Hollis and Grant on 13 May 2026: £1,650.00 into the current account (1200), bank code DR.",
            line: bank({
              "postingDate": "2026-05-13",
              "debitCreditCode": "D",
              "diya-gl:bankCode": "DR",
              "amount": 1650,
              "documentReference": "PS-BNK-005",
              "detailComment": "Hollis and Grant",
              "lineItemComment": "Wedding photography",
            }),
          },
        ],
      },
      {
        id: "rest-of-may",
        title: "Record the rest of the month",
        startsAsOf: "2026-05-13",
        endsAsOf: "2026-05-31",
        words: "Record each sale and cost of the rest of May with its bank line, as in the steps before.",
        entries: [
          {
            id: "portraits",
            words: "Portrait sessions paid on 18 May 2026: £340.00 to Portraits (4001), no VAT, reference PS-02P.",
            line: sale({
              postingDate: "2026-05-18",
              accountMainID: "sales-product-b",
              amount: 340,
              taxCode: "NA",
              taxRate: 0,
              documentReference: "PS-02P",
              detailComment: "Portrait sessions",
              lineItemComment: "Family and headshot sessions",
            }),
          },
          {
            id: "portraits-receipt",
            words: "The receipt for the portrait sessions on 18 May 2026: £340.00 into the current account (1200), bank code DR.",
            line: bank({
              "postingDate": "2026-05-18",
              "debitCreditCode": "D",
              "diya-gl:bankCode": "DR",
              "amount": 340,
              "documentReference": "PS-BNK-006",
              "detailComment": "Portrait sessions",
              "lineItemComment": "Family and headshot sessions",
            }),
          },
          {
            id: "adverts",
            words: "Instagram adverts from Meta on 22 May 2026: £40.00 to account 5500, no VAT, paid by debit card.",
            line: purchase({
              postingDate: "2026-05-22",
              accountMainID: "advertising",
              amount: 40,
              taxCode: "NA",
              taxRate: 0,
              detailComment: "Meta",
              lineItemComment: "Instagram adverts",
              paymentMethod: "debit-card",
            }),
          },
          {
            id: "adverts-payment",
            words: "The card payment to Meta on 22 May 2026: £40.00 out of the current account (1200), bank code CR.",
            line: bank({
              "postingDate": "2026-05-22",
              "debitCreditCode": "C",
              "diya-gl:bankCode": "CR",
              "amount": 40,
              "documentReference": "PS-BNK-010",
              "detailComment": "Meta",
              "lineItemComment": "Instagram adverts",
            }),
          },
          {
            id: "prints",
            words: "Print orders paid on 27 May 2026: £135.00 to Prints and albums (4002), no VAT, reference PS-02A.",
            line: sale({
              postingDate: "2026-05-27",
              accountMainID: "sales-product-c",
              amount: 135,
              taxCode: "NA",
              taxRate: 0,
              documentReference: "PS-02A",
              detailComment: "Print orders",
              lineItemComment: "Prints and albums",
            }),
          },
          {
            id: "prints-receipt",
            words: "The receipt for the print orders on 27 May 2026: £135.00 into the current account (1200), bank code DR.",
            line: bank({
              "postingDate": "2026-05-27",
              "debitCreditCode": "D",
              "diya-gl:bankCode": "DR",
              "amount": 135,
              "documentReference": "PS-BNK-007",
              "detailComment": "Print orders",
              "lineItemComment": "Prints and albums",
            }),
          },
        ],
      },
    ],
  },
];
