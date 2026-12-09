// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-match.test.js — a bank line's stored match to the sales or
// purchases it settles, the ranked suggestions with their reasons, and the
// saved rules such as "SHELL is fuel". Precision Code Ltd's book, as
// diya-gl/4, banks TechStart Ltd's £2,400.00 (TXN-0064) a week after
// invoice INV-1101 (TXN-0053).

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { migrateToV4 } from "../lib/diya-gl-v4.js";
import { validateBook, validateLines } from "../lib/diya-gl-schema.js";
import { setMatch, confirmMatch, clearMatch, setMatchRule, removeMatchRule } from "../lib/diya-gl-edits.js";
import { suggestMatches, openEntries, unmatchedBankLines, matchingRules } from "../lib/diya-gl-match.js";
import { COST_KINDS } from "../lib/diya-gl-cost-kinds.js";
import { rollForward } from "../lib/diya-gl-roll-forward.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const example = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd", "full"));
const { book, lines } = migrateToV4(example.book, example.lines);

const RECEIPT = "TXN-0064";
const INVOICE = "TXN-0053";
const byEntry = (forLines, entryNumber) => forLines.find((line) => line.entryNumber === entryNumber);
const confirmed = (forLines, entryNumber, entries) => setMatch(book, forLines, { entryNumber, entries, state: "confirmed" });

function bankLine(entryNumber, fields) {
  return {
    entryNumber,
    "sourceJournalID": "bank",
    "accountMainID": "1200",
    "documentType": "bank-statement",
    "taxCode": "OS",
    "taxRate": 0,
    "diya-gl:bankAccountID": "1200",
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

  it("is valid against the diya-gl/4 schema and the book", () => {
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
      /money in settles sales, money out settles purchases/,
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

  it("is refused when it names a credit note, which no receipt pays", () => {
    const receipt = bankLine("TXN-9906", {
      "postingDate": "2026-03-31",
      "debitCreditCode": "D",
      "amount": 360,
      "detailComment": "Zeta Corp",
      "diya-gl:bankCode": "DR",
    });
    expect(() => confirmed([...lines, receipt], "TXN-9906", [{ entryNumber: "TXN-0705", amount: 360 }])).toThrow(
      /TXN-0705, a credit note: a credit note is not paid/,
    );
    expect(openEntries(lines).some((entry) => entry.line.entryNumber === "TXN-0705")).toBe(false);
  });
});

describe("the saved match rules", () => {
  const FUEL = { ruleID: "R-1", contains: "shell", direction: "out", costKind: "Travel and fuel", accountMainID: "5300" };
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
        accountMainID: "5300",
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
      /account "9999", which book.toml accounts does not declare/,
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
