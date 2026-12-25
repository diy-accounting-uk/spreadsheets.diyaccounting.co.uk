// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-match.test.js — a bank line's stored match to the sales,
// purchases, refunds or tax it settles, the ranked suggestions with their reasons, and the
// saved rules such as "SHELL is fuel". Precision Code Ltd's book, as
// diya-gl/5, banks TechStart Ltd's £2,400.00 (TXN-0064) a week after
// invoice INV-1101 (TXN-0053).

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { migrateToV5 } from "../lib/diya-gl-v5.js";
import { validateBook, validateLines } from "../lib/diya-gl-schema.js";
import { setMatch, confirmMatch, clearMatch, setMatchRule, removeMatchRule } from "../lib/diya-gl-edits.js";
import { suggestMatches, openEntries, unmatchedBankLines, matchingRules, matchFaults } from "../lib/diya-gl-match.js";
import { COST_KINDS } from "../lib/diya-gl-cost-kinds.js";
import { rollForward } from "../lib/diya-gl-roll-forward.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const example = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd", "full"));
const { book, lines } = migrateToV5(example.book, example.lines);

const RECEIPT = "TXN-0064";
const INVOICE = "TXN-0053";
const byEntry = (forLines, entryNumber) => forLines.find((line) => line.entryNumber === entryNumber);
const confirmed = (forLines, entryNumber, entries) => setMatch(book, forLines, { entryNumber, entries, state: "confirmed" });

function bankLine(entryNumber, fields) {
  return {
    entryNumber,
    "sourceJournalID": "bank",
    "accountMainID": "current-account",
    "documentType": "bank-statement",
    "taxCode": "OS",
    "taxRate": 0,
    "diya-gl:bankAccountID": "current-account",
    ...fields,
  };
}

describe("the suggestions for a bank line", () => {
  it("rank first the invoice of the same amount and name, with the reasons", () => {
    const [best] = suggestMatches(book, lines, RECEIPT).suggestions;
    expect(best.entries).toEqual([{ entryNumber: INVOICE, amount: 2400 }]);
    expect(best.reasons).toEqual([
      "The amount, £2,400.00, is what the sale has open.",
      "The name TechStart Ltd is on the bank line.",
      "Paid 7 days after the sale.",
    ]);
  });

  it("offer two invoices of one name that add up to the payment", () => {
    const payment = bankLine("TXN-9901", {
      "postingDate": "2025-06-30",
      "debitCreditCode": "D",
      "amount": 4800,
      "detailComment": "TECHSTART LTD",
      "diya-gl:bankCode": "DR",
    });
    const { suggestions } = suggestMatches(book, [...lines, payment], "TXN-9901");
    const pair = suggestions.find((suggestion) => suggestion.entries.length === 2);
    expect(pair.entries.map((entry) => entry.entryNumber).sort()).toEqual(["TXN-0110", "TXN-0165"]);
    expect(pair.reasons[0]).toBe("The amount, £4,800.00, is what INV-1102 and INV-1103 have open together.");
  });

  it("leave out a sale a confirmed match has settled", () => {
    const matched = confirmed(lines, RECEIPT, [{ entryNumber: INVOICE, amount: 2400 }]);
    const again = bankLine("TXN-9902", {
      "postingDate": "2025-04-26",
      "debitCreditCode": "D",
      "amount": 2400,
      "detailComment": "TechStart Ltd",
      "diya-gl:bankCode": "DR",
    });
    const entries = suggestMatches(book, [...matched, again], "TXN-9902").suggestions.flatMap((suggestion) => suggestion.entries);
    expect(entries.map((entry) => entry.entryNumber)).not.toContain(INVOICE);
  });

  it("are refused for a line that is not a bank line", () => {
    expect(() => suggestMatches(book, lines, INVOICE)).toThrow(/not a bank line/);
  });
});

describe("a stored match", () => {
  it("settles the sale once confirmed, and only then", () => {
    const suggested = setMatch(book, lines, {
      entryNumber: RECEIPT,
      entries: [{ entryNumber: INVOICE, amount: 2400 }],
      state: "suggested",
    });
    const isOpen = (forLines) => openEntries(forLines).some((entry) => entry.line.entryNumber === INVOICE);
    expect(isOpen(suggested)).toBe(true);
    const agreed = confirmMatch(book, suggested, { entryNumber: RECEIPT });
    expect(byEntry(agreed, RECEIPT)["diya-gl:settlesEntry"].state).toBe("confirmed");
    expect(isOpen(agreed)).toBe(false);
    expect(unmatchedBankLines(agreed).some((line) => line.entryNumber === RECEIPT)).toBe(false);
    const cleared = clearMatch(book, agreed, { entryNumber: RECEIPT });
    expect(byEntry(cleared, RECEIPT)["diya-gl:settlesEntry"]).toBeUndefined();
    expect(isOpen(cleared)).toBe(true);
  });

  it("is valid against the diya-gl/5 schema and the book", () => {
    const matched = confirmed(lines, RECEIPT, [{ entryNumber: INVOICE, amount: 2400 }]);
    expect(validateLines(matched, book).errors).toEqual([]);
  });

  it("settles part of an invoice, leaving the rest open", () => {
    const part = bankLine("TXN-9903", {
      "postingDate": "2025-04-20",
      "debitCreditCode": "D",
      "amount": 1000,
      "detailComment": "TechStart Ltd",
      "diya-gl:bankCode": "DR",
    });
    const matched = confirmed([...lines, part], "TXN-9903", [{ entryNumber: INVOICE, amount: 1000 }]);
    expect(openEntries(matched).find((entry) => entry.line.entryNumber === INVOICE).openPence).toBe(140000);
  });

  it("is refused when money in settles a purchase", () => {
    const purchase = lines.find((line) => line.sourceJournalID === "purchases");
    expect(() => confirmed(lines, RECEIPT, [{ entryNumber: purchase.entryNumber, amount: 2400 }])).toThrow(
      new RegExp(`TXN-0064 is money in and settles ${purchase.entryNumber} \\(purchase\\): money in settles a sale`),
    );
  });

  it("is refused when its entries do not add up to the bank line", () => {
    expect(() => confirmed(lines, RECEIPT, [{ entryNumber: INVOICE, amount: 2000 }])).toThrow(
      /settles £2,000.00 but the bank line is £2,400.00/,
    );
  });

  it("is refused when it would settle a sale beyond its amount", () => {
    const matched = confirmed(lines, RECEIPT, [{ entryNumber: INVOICE, amount: 2400 }]);
    const second = bankLine("TXN-9904", {
      "postingDate": "2025-04-28",
      "debitCreditCode": "D",
      "amount": 2400,
      "detailComment": "TechStart Ltd",
      "diya-gl:bankCode": "DR",
    });
    expect(() => confirmed([...matched, second], "TXN-9904", [{ entryNumber: INVOICE, amount: 2400 }])).toThrow(
      /TXN-0053 is £2,400.00 but confirmed matches settle £4,800.00 of it/,
    );
  });

  it("is refused on a line that is not a bank line, by the edit and by the schema", () => {
    expect(() =>
      setMatch(book, lines, { entryNumber: INVOICE, entries: [{ entryNumber: INVOICE, amount: 2400 }], state: "confirmed" }),
    ).toThrow(/only a bank line settles/);
    const marked = lines.map((line) =>
      line.entryNumber === INVOICE
        ? { ...line, "diya-gl:settlesEntry": { state: "confirmed", entries: [{ entryNumber: INVOICE, amount: 2400 }] } }
        : line,
    );
    expect(validateLines(marked, book).valid).toBe(false);
  });

  it("is refused by the validator when it names a line the book does not carry", () => {
    const marked = lines.map((line) =>
      line.entryNumber === RECEIPT
        ? { ...line, "diya-gl:settlesEntry": { state: "suggested", entries: [{ entryNumber: "TXN-NONE", amount: 2400 }] } }
        : line,
    );
    expect(validateLines(marked, book).errors).toEqual(["diya-gl:settlesEntry: TXN-0064 settles TXN-NONE, which no line carries"]);
  });

  it("is refused when money in names a customer's credit note, which only a refund out settles", () => {
    const receipt = bankLine("TXN-9906", {
      "postingDate": "2026-03-31",
      "debitCreditCode": "D",
      "amount": 360,
      "detailComment": "Zeta Corp",
      "diya-gl:bankCode": "DR",
    });
    expect(() => confirmed([...lines, receipt], "TXN-9906", [{ entryNumber: "TXN-0705", amount: 360 }])).toThrow(
      /TXN-9906 is money in and settles TXN-0705 \(credit note\)/,
    );
  });
});

describe("a refund", () => {
  const CREDIT_NOTE = "TXN-0705";
  const refundOut = bankLine("TXN-9910", {
    "postingDate": "2026-03-31",
    "debitCreditCode": "C",
    "amount": 360,
    "detailComment": "Zeta Corp",
    "diya-gl:bankCode": "DR",
  });
  const isOpen = (forLines, entryNumber) => openEntries(forLines).some((entry) => entry.entryNumber === entryNumber);

  it("to a customer settles the customer's credit note, which is open until it does", () => {
    expect(isOpen(lines, CREDIT_NOTE)).toBe(true);
    const [best] = suggestMatches(book, [...lines, refundOut], "TXN-9910").suggestions;
    expect(best.entries).toEqual([{ entryNumber: CREDIT_NOTE, amount: 360 }]);
    expect(best.reasons[0]).toBe("The amount, £360.00, is what the credit note has open.");
    const matched = confirmed([...lines, refundOut], "TXN-9910", best.entries);
    expect(isOpen(matched, CREDIT_NOTE)).toBe(false);
    expect(validateLines(matched, book).errors).toEqual([]);
  });

  it("from a supplier settles the supplier's credit note, and a payment out does not", () => {
    const supplierCredit = {
      entryNumber: "TXN-9911",
      sourceJournalID: "purchases",
      postingDate: "2025-06-10",
      accountMainID: "stock-and-materials",
      amount: 120,
      documentType: "credit-note",
      documentReference: "TP-CN-01",
      detailComment: "TechParts Ltd",
      taxCode: "OS",
      taxRate: 0,
    };
    const refundIn = bankLine("TXN-9912", {
      "postingDate": "2025-06-20",
      "debitCreditCode": "D",
      "amount": 120,
      "detailComment": "TECHPARTS LTD TP-CN-01",
      "diya-gl:bankCode": "CR",
    });
    const withRefund = [...lines, supplierCredit, refundIn];
    expect(suggestMatches(book, withRefund, "TXN-9912").suggestions[0].entries).toEqual([{ entryNumber: "TXN-9911", amount: 120 }]);
    expect(isOpen(confirmed(withRefund, "TXN-9912", [{ entryNumber: "TXN-9911", amount: 120 }]), "TXN-9911")).toBe(false);
    const paidOut = { ...refundIn, debitCreditCode: "C" };
    expect(() => confirmed([...lines, supplierCredit, paidOut], "TXN-9912", [{ entryNumber: "TXN-9911", amount: 120 }])).toThrow(
      /TXN-9912 is money out and settles TXN-9911 \(credit note\)/,
    );
  });

  it("to a subcontractor settles the invoice by the cash paid, the invoice less the CIS deduction", () => {
    const paid = bankLine("TXN-9931", {
      postingDate: "2025-06-30",
      debitCreditCode: "C",
      amount: 4000,
      detailComment: "BuildTech Solutions",
    });
    const settled = confirmed([...lines, paid], "TXN-9931", [{ entryNumber: "TXN-0164", amount: 4000 }]);
    expect(openEntries(settled).some((entry) => entry.line.entryNumber === "TXN-0164")).toBe(false);
    const overpaid = { ...paid, amount: 4000.01 };
    expect(() => confirmed([...lines, overpaid], "TXN-9931", [{ entryNumber: "TXN-0164", amount: 4000.01 }])).toThrow(/TXN-0164/);
  });

  it("to a subcontractor whose invoice states no deduction settles the invoice less the deduction its rate gives on the labour", () => {
    const invoice = {
      ...byEntry(lines, "TXN-0164"),
      "entryNumber": "TXN-9932",
      "amount": 10800,
      "diya-gl:cisMaterials": 2500,
    };
    delete invoice["diya-gl:cisDeduction"];
    const paid = bankLine("TXN-9933", {
      postingDate: "2025-06-30",
      debitCreditCode: "C",
      amount: 9500,
      detailComment: "BuildTech Solutions",
    });
    const settled = confirmed([...lines, invoice, paid], "TXN-9933", [{ entryNumber: "TXN-9932", amount: 9500 }]);
    expect(openEntries(settled).some((entry) => entry.line.entryNumber === "TXN-9932")).toBe(false);
  });

  it("is refused when it would settle a credit note beyond its amount", () => {
    const matched = confirmed([...lines, refundOut], "TXN-9910", [{ entryNumber: CREDIT_NOTE, amount: 360 }]);
    const again = { ...refundOut, entryNumber: "TXN-9913" };
    expect(() => confirmed([...matched, again], "TXN-9913", [{ entryNumber: CREDIT_NOTE, amount: 360 }])).toThrow(
      /TXN-0705 is £360.00 but confirmed matches settle £720.00 of it/,
    );
  });
});

describe("a tax payment", () => {
  // April 2025's payroll owes HMRC, by payslip: Alice Johnson 530.00 + 200.00
  // + 382.50 = 1,112.50; Bob Williams 270.00 + 96.00 + 187.50 = 553.50; Carol
  // Smith 0 + 0 + 7.20 = 7.20. Together 1,673.20, which TXN-0112 pays HMRC on
  // 19 May 2025.
  const PAYE_PAYMENT = "TXN-0112";
  const APRIL_PAYSLIPS = [
    { entryNumber: "TXN-0074", amount: 1112.5 },
    { entryNumber: "TXN-0075", amount: 553.5 },
    { entryNumber: "TXN-0076", amount: 7.2 },
  ];

  it("to HMRC for PAYE and National Insurance settles the month's payslips, suggested from the payroll day", () => {
    const [best] = suggestMatches(book, lines, PAYE_PAYMENT).suggestions;
    expect(best.entries).toEqual(APRIL_PAYSLIPS);
    expect(best.reasons).toEqual([
      "The amount, £1,673.20, is the PAYE and National Insurance the 3 payslips of 2025-04-30 have open.",
      "The name HMRC is on the bank line.",
      "Paid 19 days after the payslip.",
    ]);
    const matched = confirmed(lines, PAYE_PAYMENT, APRIL_PAYSLIPS);
    const open = openEntries(matched).map((entry) => entry.entryNumber);
    for (const { entryNumber } of APRIL_PAYSLIPS) expect(open).not.toContain(entryNumber);
    expect(validateLines(matched, book).errors).toEqual([]);
  });

  it("is refused when it would settle a payslip beyond what it owes HMRC", () => {
    const over = bankLine("TXN-9920", {
      "postingDate": "2025-05-19",
      "debitCreditCode": "C",
      "amount": 1200,
      "detailComment": "HMRC",
      "diya-gl:bankCode": "RP",
    });
    expect(() => confirmed([...lines, over], "TXN-9920", [{ entryNumber: "TXN-0074", amount: 1200 }])).toThrow(
      /TXN-0074's PAYE and National Insurance is £1,112.50 but confirmed matches settle £1,200.00 of it/,
    );
  });

  it("to HMRC for Corporation Tax settles the Corporation Tax the journal says is owed", () => {
    const [best] = suggestMatches(book, lines, "TXN-0375").suggestions;
    expect(best.entries).toEqual([{ entryNumber: "TXN-0013", amount: 4500 }]);
    expect(best.reasons[0]).toBe("The amount, £4,500.00, is what the Corporation Tax owed has open.");
    expect(validateLines(confirmed(lines, "TXN-0375", best.entries), book).errors).toEqual([]);
  });

  it("is refused when it names a line that owes nothing a bank line settles", () => {
    expect(() => confirmed(lines, "TXN-0375", [{ entryNumber: "TXN-0010", amount: 4500 }])).toThrow(
      /TXN-0375 settles TXN-0010, a journal line that owes nothing a bank line settles/,
    );
  });
});

describe("a VAT payment", () => {
  // The return for April to June 2025 filed with box 5 at 13,808.17: box 3
  // 20,304.00 less box 4 6,495.83. TXN-0210 pays HMRC 13,808.17 on 7 August.
  const filed = (box5) => ({
    ...book,
    "diya-gl:filings": [
      {
        kind: "vat",
        periodStart: "2025-04-01",
        periodEnd: "2025-06-30",
        filedDate: "2025-08-05",
        figures: { box3: 20304, box4: Math.round((20304 - box5) * 100) / 100, box5 },
      },
    ],
  });
  const withReturn = filed(13808.17);
  const VAT_PAYMENT = "TXN-0210";
  const QUARTER = [{ vatReturn: "2025-06-30", amount: 13808.17 }];

  it("settles the filed VAT return whose box 5 it pays, suggested first with the reasons", () => {
    expect(withReturn["diya-gl:filings"][0].figures.box4).toBe(6495.83);
    const [best] = suggestMatches(withReturn, lines, VAT_PAYMENT).suggestions;
    expect(best.entries).toEqual(QUARTER);
    expect(best.reasons).toEqual([
      "The amount, £13,808.17, is what the VAT return has open.",
      "The name HMRC is on the bank line.",
      "Paid 38 days after the end of the VAT period.",
    ]);
    expect(openEntries(lines, { book: withReturn }).find((entry) => entry.vatReturn === "2025-06-30").openPence).toBe(1380817);
    const matched = setMatch(withReturn, lines, { entryNumber: VAT_PAYMENT, entries: QUARTER, state: "confirmed" });
    expect(openEntries(matched, { book: withReturn }).some((entry) => entry.vatReturn === "2025-06-30")).toBe(false);
    expect(validateLines(matched, withReturn).errors).toEqual([]);
  });

  it("is refused when it pays a VAT return beyond its box 5", () => {
    const matched = setMatch(withReturn, lines, { entryNumber: VAT_PAYMENT, entries: QUARTER, state: "confirmed" });
    const twice = bankLine("TXN-9930", {
      "postingDate": "2025-08-08",
      "debitCreditCode": "C",
      "amount": 13808.17,
      "detailComment": "HMRC",
      "diya-gl:bankCode": "RV",
    });
    expect(() => setMatch(withReturn, [...matched, twice], { entryNumber: "TXN-9930", entries: QUARTER, state: "confirmed" })).toThrow(
      /The VAT return to 2025-06-30 is £13,808.17 but confirmed matches settle £27,616.34 of it/,
    );
  });

  it("is refused when the book records no such VAT return", () => {
    expect(() => setMatch(book, lines, { entryNumber: VAT_PAYMENT, entries: QUARTER, state: "confirmed" })).toThrow(
      /settles the VAT return to 2025-06-30, which the book's filings do not record with a box 5/,
    );
  });

  it("in from HMRC settles a VAT return whose box 5 is a repayment, and money out does not", () => {
    const repayment = filed(-850.25);
    const repaid = bankLine("TXN-9931", {
      "postingDate": "2025-08-20",
      "debitCreditCode": "D",
      "amount": 850.25,
      "detailComment": "HMRC VAT",
      "diya-gl:bankCode": "RV",
    });
    const entries = [{ vatReturn: "2025-06-30", amount: 850.25 }];
    expect(suggestMatches(repayment, [...lines, repaid], "TXN-9931").suggestions[0].entries).toEqual(entries);
    const matched = setMatch(repayment, [...lines, repaid], { entryNumber: "TXN-9931", entries, state: "confirmed" });
    expect(matchFaults(matched, repayment)).toEqual([]);
    const paidOut = { ...repaid, debitCreditCode: "C" };
    expect(() => setMatch(repayment, [...lines, paidOut], { entryNumber: "TXN-9931", entries, state: "confirmed" })).toThrow(
      /TXN-9931 is money out and settles the VAT return to 2025-06-30/,
    );
  });

  it("is refused by the edit and the schema when an entry names both a line and a VAT return", () => {
    const both = [{ entryNumber: "TXN-0013", vatReturn: "2025-06-30", amount: 13808.17 }];
    const marked = lines.map((line) =>
      line.entryNumber === VAT_PAYMENT ? { ...line, "diya-gl:settlesEntry": { state: "confirmed", entries: both } } : line,
    );
    expect(validateLines(marked, withReturn).valid).toBe(false);
    expect(() => setMatch(withReturn, lines, { entryNumber: VAT_PAYMENT, entries: both, state: "confirmed" })).toThrow(
      /expects each entry as \{ entryNumber or vatReturn, amount above zero \}/,
    );
  });
});

describe("what ties a suggested match to its bank line", () => {
  const sale = (entryNumber, documentReference, detailComment) => ({
    ...lines.find((line) => line.entryNumber === INVOICE),
    entryNumber,
    documentReference,
    detailComment,
    amount: 777.77,
    postingDate: "2025-06-01",
  });
  const suggest = (sales, detailComment) => {
    const paid = bankLine("TXN-9950", {
      "postingDate": "2025-06-10",
      "debitCreditCode": "D",
      "amount": 777.77,
      detailComment,
      "diya-gl:bankCode": "DR",
    });
    return suggestMatches(book, [...lines, ...sales, paid], "TXN-9950").suggestions.map((one) => [
      one.entries[0].entryNumber,
      one.evidence,
      one.ready,
    ]);
  };
  const harbour = sale("S-1", "HF-901", "Harbour Fittings");
  const quayside = sale("S-2", "QS-114", "Quayside Marine");

  it("is the amount alone for a customer the bank does not name, which never stands ready", () => {
    expect(suggest([harbour], "NORTHGATE CONTRACTS")).toEqual([["S-1", "amount", false]]);
  });

  it("is part of a name no more than the amount alone", () => {
    expect(suggest([harbour], "HARBOUR TAXIS")).toEqual([["S-1", "amount", false]]);
  });

  it("stands ready for the customer or the invoice that the bank's text names", () => {
    expect(suggest([harbour, quayside], "QUAYSIDE MARINE")).toEqual([
      ["S-2", "name", true],
      ["S-1", "amount", false],
    ]);
    expect(suggest([harbour, quayside], "FPI HF-901")[0]).toEqual(["S-1", "reference", true]);
  });

  it("does not stand ready for a bill of the same amount from a supplier the bank does not name", () => {
    const bill = {
      ...lines.find((line) => line.sourceJournalID === "purchases"),
      entryNumber: "P-1",
      documentReference: "PS-25",
      detailComment: "Print Shop",
      amount: 777.77,
      postingDate: "2025-06-01",
      taxCode: "NA",
      taxRate: 0,
    };
    const paid = bankLine("TXN-9951", {
      "postingDate": "2025-06-10",
      "debitCreditCode": "C",
      "amount": 777.77,
      "detailComment": "Zoo Tickets",
      "diya-gl:bankCode": "CR",
    });
    const { suggestions } = suggestMatches(book, [...lines, bill, paid], "TXN-9951");
    expect(suggestions.map((one) => [one.evidence, one.ready])).toEqual([["amount", false]]);
  });

  it("does not offer an invoice that was paid in cash", () => {
    expect(suggest([{ ...harbour, paymentMethod: "cash" }], "HARBOUR FITTINGS")).toEqual([]);
  });

  it("asks when a bank line without a match may have paid the invoice already", () => {
    const earlier = bankLine("TXN-9949", {
      "postingDate": "2025-06-04",
      "debitCreditCode": "D",
      "amount": 777.77,
      "detailComment": "Harbour Fittings",
      "diya-gl:bankCode": "DR",
    });
    expect(suggest([harbour, earlier], "HARBOUR FITTINGS")).toEqual([["S-1", "name", false]]);
  });

  it("takes a reference as a whole word, not a part of a longer one", () => {
    expect(suggest([harbour], "FPI HF-9012")).toEqual([["S-1", "amount", false]]);
  });

  it("asks which of two invoices of one amount to one customer, until the text gives the number", () => {
    const second = sale("S-3", "HF-902", "Harbour Fittings");
    expect(suggest([harbour, second], "HARBOUR FITTINGS").map((one) => one[2])).toEqual([false, false]);
    expect(suggest([harbour, second], "HARBOUR FITTINGS HF-902")[0]).toEqual(["S-3", "reference", true]);
  });
});

describe("the saved match rules", () => {
  const FUEL = {
    ruleID: "R-1",
    contains: "shell",
    direction: "out",
    costKind: "Travel and fuel",
    accountMainID: "distribution-and-transport",
  };
  const withRule = setMatchRule(book, lines, { rule: FUEL });
  const shell = (debitCreditCode) =>
    bankLine("TXN-9905", {
      "postingDate": "2025-05-02",
      debitCreditCode,
      "amount": 62.4,
      "detailComment": "SHELL UK 1234",
      "diya-gl:bankCode": "CR",
    });

  it("suggest the rule's cost kind and account for a payment whose description has the rule's text", () => {
    expect(matchingRules(withRule, shell("C"))).toEqual([
      {
        ruleID: "R-1",
        costKind: "Travel and fuel",
        accountMainID: "distribution-and-transport",
        reason: 'The bank line says "shell", and your rule R-1 makes that Travel and fuel.',
      },
    ]);
    expect(suggestMatches(withRule, [...lines, shell("C")], "TXN-9905").rules.map((rule) => rule.ruleID)).toEqual(["R-1"]);
  });

  it("leave money going the other way alone", () => {
    expect(matchingRules(withRule, shell("D"))).toEqual([]);
  });

  it("read the bank line's description, not its statement reference", () => {
    const byReference = setMatchRule(book, lines, { rule: { ruleID: "R-2", contains: "cr", costKind: "Something else" } });
    const rent = byEntry(lines, "TXN-0026");
    expect(rent.documentReference).toBe("BNK-CR-001");
    expect(matchingRules(byReference, rent)).toEqual([]);
  });

  it("replace a rule of the same ruleID, and remove one", () => {
    const replaced = setMatchRule(withRule, lines, { rule: { ...FUEL, costKind: "Tools and equipment" } });
    expect(replaced["diya-gl:matchRules"]).toEqual([{ ...FUEL, costKind: "Tools and equipment" }]);
    expect(removeMatchRule(replaced, lines, { ruleID: "R-1" })["diya-gl:matchRules"]).toBeUndefined();
  });

  it("are refused when a rule posts to an account the chart does not declare, or repeats a ruleID", () => {
    expect(() => setMatchRule(book, lines, { rule: { ...FUEL, accountMainID: "9999" } })).toThrow(
      /^setMatchRule expects an account declared in the book's own chart, got "9999"\. .*The accounts table of the book lists the accounts it has\.$/,
    );
    expect(validateBook({ ...withRule, "diya-gl:matchRules": [FUEL, FUEL] }).errors).toContain(
      'book/diya-gl:matchRules: the ruleID "R-1" names more than one rule',
    );
    expect(() => setMatchRule(book, lines, { rule: { ...FUEL, costKind: "Fuel" } })).toThrow(/must be equal to one of the allowed values/);
  });

  it("name the cost kinds in the one list", () => {
    expect(COST_KINDS).toEqual([
      "Stock and materials",
      "Tools and equipment",
      "Travel and fuel",
      "Phone and internet",
      "Premises",
      "Professional fees",
      "Something else",
    ]);
  });

  it("go with the book into the next year", () => {
    const rateData = parseTOML(readFileSync(resolve(ROOT, "app", "data", "ltd-2027.toml"), "utf8"));
    const rolled = rollForward(withRule, lines, rateData);
    expect(rolled.book["diya-gl:matchRules"]).toEqual([FUEL]);
  });
});
