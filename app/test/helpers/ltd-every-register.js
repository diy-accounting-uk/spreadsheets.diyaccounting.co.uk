// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// ltd-every-register.js — the Company registers added to an example book one
// at a time or all together: closing stock with a selling price below cost,
// an impaired laptop, a goodwill purchase and a trademark carried forward, a
// printer on a finance lease and a two-year bank loan with an exempt fee.

export const CLOSING_SELLING_PRICE = 4000;
export const IMPAIRMENT = 1000;
export const GOODWILL = { assetID: "IA-GW-1", description: "Goodwill", kind: "goodwill", cost: 2500, acquiredDate: "2025-07-01" };
export const TRADEMARK = {
  assetID: "IA-TM-1",
  description: "Trademark",
  kind: "other",
  cost: 2400,
  accumulatedAmortisation: 300,
  acquiredDate: "2024-04-01",
  usefulLifeYears: 8,
};
export const PRINTER = {
  leaseID: "LS-PRINTER",
  description: "Office printer",
  assetClass: "computerTechnology",
  commencementDate: "2025-04-10",
  termMonths: 36,
  payment: 150,
  paymentFrequency: "quarterly",
  paymentTiming: "advance",
  discountRate: 0.08,
  classification: "finance",
};
export const LOAN = {
  loanID: "LN-BANK",
  lender: "High street bank",
  principal: 10000,
  arrangementFees: 300,
  startDate: "2025-04-01",
  termMonths: 24,
  annualRate: 0.06,
  repayment: "amortising",
  paymentFrequency: "monthly",
};
export const INSTALMENT = 443.21;

// The goodwill's cost is the 3,000.00 purchase net of its 20% VAT. 2,500 from July over ten years is 187.50,
// added back for tax; the trademark 2,400 over eight years is 300.00,
// relieved as debited.
export const GOODWILL_AMORTISATION = 187.5;
export const TRADEMARK_AMORTISATION = 300;
export const YEAR_AMORTISATION = GOODWILL_AMORTISATION + TRADEMARK_AMORTISATION;
export const INTANGIBLES_CARRIED = GOODWILL.cost + TRADEMARK.cost - TRADEMARK.accumulatedAmortisation - YEAR_AMORTISATION;

function journalLine(entryNumber, account, side, amount, comment) {
  return {
    entryNumber,
    sourceJournalID: "journal",
    postingDate: "2025-04-01",
    accountMainID: account,
    debitCreditCode: side,
    amount,
    documentType: "journal",
    documentReference: "OB-001",
    detailComment: "Opening balances",
    lineItemComment: comment,
    taxCode: "OS",
    taxRate: 0,
  };
}

function loanBankLine(entryNumber, postingDate, side, amount) {
  return {
    entryNumber,
    "sourceJournalID": "bank",
    postingDate,
    "accountMainID": "current-account",
    "debitCreditCode": side,
    amount,
    "documentType": "bank-statement",
    "documentReference": entryNumber,
    "detailComment": LOAN.lender,
    "taxCode": "OS",
    "taxRate": 0,
    "diya-gl:bankCode": "LCR",
    "diya-gl:bankAccountID": "current-account",
    "diya-gl:loanID": LOAN.loanID,
  };
}

export const REGISTERS = {
  stock: ({ book, lines }) => ({ book: { ...book, stock: { ...book.stock, closingSellingPrice: CLOSING_SELLING_PRICE } }, lines }),
  impairment: ({ book, lines }) => ({
    book: {
      ...book,
      fixedAssets: book.fixedAssets.map((asset) => (asset.assetID === "LTD-FA-2" ? { ...asset, impairment: IMPAIRMENT } : asset)),
    },
    lines,
  }),
  intangibles: ({ book, lines }) => ({
    book: { ...book, intangibleAssets: [GOODWILL, TRADEMARK] },
    lines: [
      ...lines.map((line) =>
        line.entryNumber === "TXN-0197" ? { ...line, "taxCode": "S", "taxRate": 0.2, "diya-gl:assetID": GOODWILL.assetID } : line,
      ),
      journalLine("TXN-IA-OB-1", "intangible-assets", "D", TRADEMARK.cost, "Intangible assets cost"),
      journalLine("TXN-IA-OB-2", "intangible-assets", "C", TRADEMARK.accumulatedAmortisation, "Intangible assets accumulated amortisation"),
      journalLine("TXN-IA-OB-3", "retained-earnings", "C", TRADEMARK.cost - TRADEMARK.accumulatedAmortisation, "Retained earnings"),
    ],
  }),
  lease: ({ book, lines }) => ({
    book: { ...book, leases: [PRINTER] },
    lines: lines.map((line) => (String(line.accountMainID) === "leasing-charges" ? { ...line, "diya-gl:leaseID": PRINTER.leaseID } : line)),
  }),
  loan: ({ book, lines }) => ({ book: { ...book, loans: [LOAN] }, lines: [...lines, ...loanLines()] }),
};

function loanLines() {
  const lines = [
    loanBankLine("TXN-9100", "2025-04-01", "D", LOAN.principal),
    {
      "entryNumber": "TXN-9101",
      "sourceJournalID": "purchases",
      "postingDate": "2025-04-01",
      "accountMainID": "interest-payable",
      "amount": LOAN.arrangementFees,
      "documentType": "invoice",
      "documentReference": "PUR-LOAN-FEE",
      "detailComment": LOAN.lender,
      "lineItemComment": "Loan arrangement fee",
      "taxCode": "E",
      "taxRate": 0,
      "diya-gl:loanID": LOAN.loanID,
    },
  ];
  for (let month = 1; month <= 11; month++) {
    const day = new Date(Date.UTC(2025, 3 + month, 1)).toISOString().slice(0, 10);
    lines.push(loanBankLine(`TXN-91${String(month + 10)}`, day, "C", INSTALMENT));
  }
  return lines;
}

export function withRegisters(example, names = Object.keys(REGISTERS)) {
  return names.reduce((data, name) => REGISTERS[name](data), { book: example.book, lines: example.lines });
}
