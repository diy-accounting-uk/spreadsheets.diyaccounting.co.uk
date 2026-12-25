// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// account-names-in-messages.test.js — a message that a person reads names an
// account by its name: the month-end alerts, the reasons a line is left out
// of the trial balance, and the refusals of an edit.

import { describe, expect, it } from "vitest";
import { runBookChecks } from "../lib/book-checks.js";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { amountsWithNoField } from "../lib/derivations/property-lines.js";
import { addJournalEntry } from "../lib/diya-gl-edits.js";
import { signOffBankReconciliation } from "../lib/diya-gl-reconcile.js";
import { monthEndStatus } from "../lib/month-end-checks.js";
import { reasonApart } from "../lib/posting-rules.js";
import { provisionalLines } from "../lib/provisional-lines.js";

const { book, lines } = loadDiyaGlData("examples/precision-code-ltd/full");
const withBank = (bank) => ({ ...book, accounts: { ...book.accounts, bank } });
const monthEndMessages = (bank) =>
  monthEndStatus(withBank(bank), [], { month: "2026-02", today: "2026-03-10" }).items.map(({ account, message }) => [account, message]);

describe("the month-end messages", () => {
  it("give the account's name alone, and keep its code in the item's own field", () => {
    expect(monthEndMessages({ "current-account": { accountMainDescription: "Current account" } })).toEqual([
      ["current-account", "No statement of Current account is recorded: import one, or record its balance at 2026-02-28."],
    ]);
  });

  it("add the code where two accounts have one name", () => {
    const bank = { "current-account": { accountMainDescription: "Main" }, "savings-account": { accountMainDescription: "Main" } };
    expect(monthEndMessages(bank).map(([, message]) => message.slice(0, message.indexOf(" is recorded")))).toEqual([
      "No statement of Main (current-account)",
      "No statement of Main (savings-account)",
    ]);
  });

  it("give the code of an account that has no name", () => {
    expect(monthEndMessages({ 1299: {} })[0][1]).toMatch(/^No statement of 1299 is recorded/);
  });
});

describe("the trial balance's reasons", () => {
  it("name the account that a register gives its figure", () => {
    const entry = [
      { entryNumber: "J1", sourceJournalID: "journal", accountMainID: "stock", debitCreditCode: "D", amount: 10 },
      { entryNumber: "J2", sourceJournalID: "journal", accountMainID: "general-admin", debitCreditCode: "C", amount: 10 },
    ].map((line) => ({ ...line, documentReference: "JNL-9", postingDate: "2025-06-30", postingStatus: "posted" }));
    expect(reasonApart(book, entry[0], entry)).toMatch(/^An in-year journal line on account Stock: /);
    expect(reasonApart(book, entry[1], entry)).toMatch(/whose entry posts to account Stock: /);
  });
});

describe("the refusals of an edit", () => {
  it("name the account that takes no journal", () => {
    const entry = { postingDate: "2025-06-30", documentReference: "JNL-9", reason: "Stock count", entryType: "standard" };
    expect(() =>
      addJournalEntry(book, lines, {
        ...entry,
        lines: [
          { accountMainID: "stock", debitCreditCode: "D", amount: 10 },
          { accountMainID: "trade-creditors", debitCreditCode: "C", amount: 10 },
        ],
      }),
    ).toThrow("refuses a journal on account Stock: ");
  });

  it("name the bank account that has no statement", () => {
    const { "diya-gl:statementBalances": _balances, ...bare } = book;
    expect(() =>
      signOffBankReconciliation(bare, lines, {
        account: "current-account",
        month: "2025-06",
        signedOffBy: "Ada",
        signedOffDate: "2025-07-02",
      }),
    ).toThrow("refuses Current account at 2025-06-30: no statement balance is recorded");
    expect(() => provisionalLines(bare, [], { bankAccountID: "current-account" })).toThrow("Account Current account has no statement yet");
  });
});

describe("a property amount that is in no figure", () => {
  it("names its account", () => {
    const rent = {
      entryNumber: "P1",
      sourceJournalID: "purchases",
      accountMainID: "uk-property-costs-of-services",
      amount: 40,
      postingDate: "2025-06-30",
      postingStatus: "posted",
    };
    const landlord = {
      entityInformation: { "diya-gl:product": "Sole Trader" },
      accounts: { purchases: { "uk-property-costs-of-services": { accountMainDescription: "Cleaning" } } },
    };
    const days = { start: "2025-04-06", end: "2025-07-05", annual: false };
    expect(amountsWithNoField(landlord, [rent], "uk", days)).toEqual([
      "£40.00 on account Cleaning is in no figure, because the account names no HMRC field: P1",
    ]);
  });
});

describe("a check that lists several accounts", () => {
  const consequenceOf = (of, its, check) =>
    runBookChecks({ book: of, lines: its, taxData: null, results: null }).results.find(({ id }) => id === check).consequence;
  const line = (entryNumber, sourceJournalID, accountMainID, more = {}) => ({
    entryNumber,
    sourceJournalID,
    accountMainID,
    amount: 10,
    postingDate: "2025-06-30",
    documentReference: "R-1",
    detailComment: "Somebody",
    ...more,
  });

  it("keeps apart two whose names hold a comma", () => {
    const rent = "Rent, UK property";
    const cleaning = "Cleaning, gardens and repairs";
    const landlord = {
      documentInfo: { periodCoveredStart: "2025-04-06", periodCoveredEnd: "2026-04-05" },
      entityInformation: { "diya-gl:product": "SelfEmployed" },
      accounts: {
        sales: { "uk-property-total-rent": { accountMainDescription: rent } },
        purchases: { "uk-property-costs-of-services": { accountMainDescription: cleaning } },
      },
    };
    const property = [line("P-1", "sales", "uk-property-total-rent"), line("P-2", "purchases", "uk-property-costs-of-services")];
    expect(consequenceOf(landlord, property, "book-property-field-missing")).toContain(`on account ${rent}; ${cleaning} reaches no`);
  });

  it("keeps apart two that registers give their figures", () => {
    const journal = [
      line("J-1", "journal", "stock", { debitCreditCode: "D" }),
      line("J-2", "journal", "share-capital", { debitCreditCode: "C" }),
    ];
    expect(consequenceOf(book, [...lines, ...journal], "book-journal-account-takes-journals")).toMatch(
      /^A register gives account [^;]+ \(the share register\); account Stock \(the stock count\) its figure/,
    );
  });
});
