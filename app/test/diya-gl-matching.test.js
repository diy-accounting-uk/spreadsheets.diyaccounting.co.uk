// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-matching.test.js — matching over a whole book and the labels
// suggested for imported bank lines. Precision Code Ltd's year to 31 March
// 2026 with a Stripe balance (account 1250) added, and a handful of February
// 2026 lines: a hosting bill and the imported payment of it, a Stripe payout
// and its arrival in the current account, a transfer to savings, a payment
// read twice, and energy bills the book has labelled before.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { migrateToV5 } from "../lib/diya-gl-v5.js";
import { MATCH_FIELD, MATCH_RULES_FIELD, matchFaults } from "../lib/diya-gl-match.js";
import { validateBook } from "../lib/diya-gl-schema.js";
import { matchLines, suggestLabels, learnRules, transferCodeOf, STORE_CONFIDENCE } from "../lib/diya-gl-matching.js";
import { TOOLS, createSession, loadIntoSession } from "../lib/mcp/diya-gl-tools.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const example = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd", "full"));
const migrated = migrateToV5(example.book, example.lines);
const book = {
  ...migrated.book,
  accounts: {
    ...migrated.book.accounts,
    bank: {
      ...migrated.book.accounts.bank,
      1250: {
        "accountMainDescription": "Stripe balance",
        "accountType": "bank",
        "diya-gl:accountClass": "asset",
        "diya-gl:summaryConcept": "CashBankOnHand",
      },
    },
  },
};

const bank = (entryNumber, postingDate, account, code, amount, detailComment, extra = {}) => ({
  entryNumber,
  "sourceJournalID": "bank",
  postingDate,
  "accountMainID": account,
  "debitCreditCode": code,
  amount,
  "documentType": "bank-statement",
  "documentReference": `REF-${entryNumber}`,
  detailComment,
  "taxCode": "OS",
  "taxRate": 0,
  "diya-gl:bankCode": code === "D" ? "DR" : "CR",
  "diya-gl:bankAccountID": account,
  ...extra,
});
const proposed = (...args) => bank(...args.slice(0, 6), { postingStatus: "proposed", ...(args[6] || {}) });
const purchase = (entryNumber, postingDate, amount, detailComment, documentReference, accountMainID = "other-direct-costs") => ({
  entryNumber,
  sourceJournalID: "purchases",
  postingDate,
  accountMainID,
  amount,
  documentType: "invoice",
  documentReference,
  detailComment,
  lineItemComment: "Hosting",
  taxCode: "Z",
  taxRate: 0,
});

const ADDED = [
  purchase("M-P1", "2026-02-01", 123.45, "Zephyr Hosting", "ZH-0201"),
  proposed("M-B1", "2026-02-10", "current-account", "C", 123.45, "ZEPHYR HOSTING ZH-0201"),
  proposed("M-S1", "2026-02-12", "1250", "C", 777.77, "STRIPE PAYOUT"),
  proposed("M-S2", "2026-02-14", "current-account", "D", 777.77, "STRIPE PAYMENTS UK"),
  proposed("M-T1", "2026-02-15", "current-account", "C", 2500, "TO SAVINGS"),
  proposed("M-T2", "2026-02-15", "savings-account", "D", 2500, "FROM CURRENT"),
  bank("M-D1", "2026-02-16", "current-account", "C", 64.2, "WIDGET SUPPLIES"),
  proposed("M-D2", "2026-02-17", "current-account", "C", 64.2, "WIDGET SUPPLIES"),
  bank("M-E1", "2025-11-03", "current-account", "C", 81.1, "Octopus Energy", { lineItemComment: "Direct debit" }),
  bank("M-E2", "2025-12-03", "current-account", "C", 82.4, "Octopus Energy", { lineItemComment: "Direct debit" }),
  bank("M-E3", "2026-01-03", "current-account", "C", 79.95, "Octopus Energy", { lineItemComment: "Direct debit" }),
  proposed("M-E4", "2026-02-03", "current-account", "C", 80.5, "OCTOPUS ENERGY"),
  proposed("M-N1", "2026-02-20", "current-account", "C", 9.99, "QQXV NOWHERE"),
];
const lines = [...migrated.lines, ...ADDED];
const signedPence = (line) => Math.round(line.amount * 100) * (line.debitCreditCode === "C" ? -1 : 1);

describe("matchLines", () => {
  const result = matchLines(book, lines);

  it("matches the imported payment to the hosting bill it names", () => {
    const payment = result.payments.find((one) => one.entryNumber === "M-B1");
    expect(payment.entries).toEqual([{ entryNumber: "M-P1", amount: 123.45 }]);
    expect(payment.confidence).toBeGreaterThanOrEqual(STORE_CONFIDENCE);
    expect(payment.reasons).toContain("The reference ZH-0201 is on the bank line.");
  });

  it("pairs a Stripe payout with its arrival and a transfer with its other side, each coded for the account across", () => {
    expect(result.transfers.map(({ out, in: arrival, days, bankCodes }) => ({ out, arrival, days, bankCodes }))).toEqual([
      { out: "M-S1", arrival: "M-S2", days: 2, bankCodes: { out: "BB", in: "X" } },
      { out: "M-T1", arrival: "M-T2", days: 0, bankCodes: { out: "BS", in: "BB" } },
    ]);
    expect(result.transfers[0].confidence).toBe(0.85);
    expect(result.transfers[1].confidence).toBe(0.8);
    expect(result.payments.map((one) => one.entryNumber)).not.toContain("M-S2");
  });

  it("finds the payment read twice, a day apart", () => {
    expect(result.duplicates).toEqual([
      {
        entryNumbers: ["M-D1", "M-D2"],
        confidence: 0.85,
        reasons: [
          "Both are £64.20 in the bank journal on account current-account, 1 day apart.",
          "They name the same thing.",
          "M-D2 came from an import and M-D1 was already in the book.",
        ],
      },
    ]);
  });

  it("gives one bill to the payment that fits it best when two payments could settle it", () => {
    const second = proposed("M-B2", "2026-03-20", "current-account", "C", 123.45, "HOSTING");
    const both = matchLines(book, [...lines, second]);
    const settling = both.payments.filter((one) => one.entries.some((entry) => entry.entryNumber === "M-P1"));
    expect(settling.map((one) => one.entryNumber)).toEqual(["M-B1"]);
  });

  it("leaves a bill to the payment of it when a transfer out of the account reads like the bill too", () => {
    const bill = purchase("M-P9", "2026-03-02", 300, "Acme Transfer", "AT-0302");
    const out = proposed("M-X1", "2026-03-03", "current-account", "C", 300, "ACME TRANSFER AT-0302");
    const arrival = proposed("M-X2", "2026-03-04", "savings-account", "D", 300, "FROM CURRENT");
    const payment = proposed("M-X3", "2026-03-09", "current-account", "C", 300, "BACS 0309");
    const found = matchLines(book, [...lines, bill, out, arrival, payment]);
    expect(found.transfers.map((one) => [one.out, one.in])).toContainEqual(["M-X1", "M-X2"]);
    const settling = found.payments.filter((one) => one.entries.some((entry) => entry.entryNumber === "M-P9"));
    expect(settling.map((one) => [one.entryNumber, one.entries])).toEqual([["M-X3", [{ entryNumber: "M-P9", amount: 300 }]]]);
  });

  it("matches nothing to a provisional line", () => {
    const expected = { ...ADDED.find((line) => line.entryNumber === "M-D1"), entryNumber: "M-PRV", postingStatus: "provisional" };
    const withExpected = matchLines(book, [...lines, expected]);
    expect(withExpected.duplicates.flatMap((one) => one.entryNumbers)).not.toContain("M-PRV");
    expect(withExpected.transfers.flatMap((one) => [one.out, one.in])).not.toContain("M-PRV");
  });

  it("gives the same answer on a second run", () => {
    expect(matchLines(book, lines)).toEqual(result);
  });

  it("keeps the matches that involve the lines named", () => {
    const named = matchLines(book, lines, { entryNumbers: ["M-T2"] });
    expect(named.transfers.map((one) => one.out)).toEqual(["M-T1"]);
    expect(named.payments).toEqual([]);
    expect(named.duplicates).toEqual([]);
    expect(() => matchLines(book, lines, { entryNumbers: ["NOPE"] })).toThrow("No line carries entryNumber NOPE");
  });

  it("stores the payment as a suggested match and the transfers as bank codes, moving no figure", () => {
    const stored = matchLines(book, lines, { store: true });
    const byEntry = new Map(stored.lines.map((line) => [line.entryNumber, line]));
    expect(byEntry.get("M-B1")[MATCH_FIELD]).toMatchObject({ state: "suggested", entries: [{ entryNumber: "M-P1", amount: 123.45 }] });
    expect(["M-S1", "M-S2", "M-T1", "M-T2"].map((one) => byEntry.get(one)["diya-gl:bankCode"])).toEqual(["BB", "X", "BS", "BB"]);
    expect(byEntry.get("M-D2")["diya-gl:bankCode"]).toBe("CR");
    expect(stored.stored).toBe(stored.payments.filter((one) => one.confidence >= STORE_CONFIDENCE).length + 2);
    expect(matchFaults(stored.lines)).toEqual(matchFaults(lines));
    expect(stored.lines.reduce((sum, line) => sum + signedPence(line), 0)).toBe(lines.reduce((sum, line) => sum + signedPence(line), 0));
  });
});

describe("transferCodeOf", () => {
  it("gives each workbook's letter, and X for an account no workbook has a column for", () => {
    expect(["current-account", "savings-account", "cash-account", "credit-card-account", "1250"].map(transferCodeOf)).toEqual([
      "BB",
      "BS",
      "BC",
      "BD",
      "X",
    ]);
  });
});

describe("suggestLabels", () => {
  it("labels the energy bill from the three before it, and leaves a line nothing reads like unlabelled", () => {
    const { labels, unlabelled } = suggestLabels(book, lines);
    const energy = labels.find((one) => one.entryNumber === "M-E4");
    expect(energy).toEqual({
      entryNumber: "M-E4",
      label: { bankCode: "CR", detailComment: "Octopus Energy" },
      confidence: 0.5,
      from: "history",
      reasons: ["3 bank lines like this one are labelled this way (M-E1, M-E2, M-E3)."],
    });
    expect(unlabelled).toContain("M-N1");
    expect(labels.map((one) => one.entryNumber)).not.toContain("M-D1");
  });

  it("takes a saved rule before the history", () => {
    const ruled = {
      ...book,
      [MATCH_RULES_FIELD]: [
        {
          ruleID: "R1",
          contains: "octopus",
          direction: "out",
          costKind: "Premises",
          accountMainID: "other-direct-costs",
          detailComment: "Octopus Energy Ltd",
        },
      ],
    };
    const [energy] = suggestLabels(ruled, lines, { entryNumbers: ["M-E4"] }).labels;
    expect(energy).toMatchObject({
      label: { bankCode: "CR", detailComment: "Octopus Energy Ltd", accountMainID: "other-direct-costs", costKind: "Premises" },
      confidence: 1,
      from: "rule",
      ruleID: "R1",
    });
  });

  it("weighs a history that disagrees", () => {
    const relabelled = lines.map((line) => (line.entryNumber === "M-E3" ? { ...line, "diya-gl:bankCode": "X" } : line));
    const [energy] = suggestLabels(book, relabelled, { entryNumbers: ["M-E4"] }).labels;
    expect(energy.label.bankCode).toBe("CR");
    expect(energy.confidence).toBe(0.29);
    expect(energy.reasons[1]).toBe("1 other line like it is labelled differently.");
  });
});

describe("learnRules", () => {
  // Two confirmed payments to Zephyr Hosting, both settling bills on one account.
  const confirmed = [
    purchase("L-P1", "2025-10-01", 40, "Zephyr Hosting", "ZH-1001"),
    purchase("L-P2", "2025-11-01", 41, "Zephyr Hosting", "ZH-1101"),
    bank("L-B1", "2025-10-05", "current-account", "C", 40, "ZEPHYR HOSTING ZH-1001", {
      [MATCH_FIELD]: { state: "confirmed", entries: [{ entryNumber: "L-P1", amount: 40 }] },
    }),
    bank("L-B2", "2025-11-05", "current-account", "C", 41, "ZEPHYR HOSTING ZH-1101", {
      [MATCH_FIELD]: { state: "confirmed", entries: [{ entryNumber: "L-P2", amount: 41 }] },
    }),
  ];
  const withHistory = [...lines, ...confirmed];

  it("turns two agreeing confirmed payments into a rule on the supplier's first name word", () => {
    const { rules } = learnRules(book, withHistory);
    expect(rules).toEqual([
      {
        ruleID: "learned-zephyr",
        contains: "ZEPHYR",
        direction: "out",
        costKind: "Something else",
        accountMainID: "other-direct-costs",
        detailComment: "Zephyr Hosting",
        evidence: ["L-B1", "L-B2"],
      },
    ]);
  });

  it("saves the rule into the book, which the next label run reads", () => {
    const { book: saved } = learnRules(book, withHistory, { save: true });
    expect(validateBook(saved).valid).toBe(true);
    expect(saved[MATCH_RULES_FIELD].map((rule) => rule.ruleID)).toEqual(["learned-zephyr"]);
    const next = [...withHistory, proposed("L-B3", "2026-03-05", "current-account", "C", 42, "ZEPHYR HOSTING ZH-0301")];
    const [label] = suggestLabels(saved, next, { entryNumbers: ["L-B3"] }).labels;
    expect(label).toMatchObject({
      from: "rule",
      ruleID: "learned-zephyr",
      label: { accountMainID: "other-direct-costs", detailComment: "Zephyr Hosting" },
    });
  });

  it("learns nothing from one payment, from a word a rule already looks for, or where the bills post to two accounts", () => {
    expect(learnRules(book, [...lines, ...confirmed.filter((line) => line.entryNumber !== "L-B2")]).rules).toEqual([]);
    const ruled = { ...book, [MATCH_RULES_FIELD]: [{ ruleID: "R1", contains: "Zephyr", costKind: "Premises" }] };
    expect(learnRules(ruled, withHistory).rules.map((rule) => rule.contains)).toEqual(["HOSTING"]);
    const split = withHistory.map((line) => (line.entryNumber === "L-P2" ? { ...line, accountMainID: "subcontractors" } : line));
    expect(learnRules(book, split).rules).toEqual([]);
  });
});

describe("the match_lines and suggest_labels tools", () => {
  it("store the matches in the session's book, and label from it", async () => {
    const session = createSession();
    loadIntoSession(session, book, lines);
    const matched = await TOOLS.match_lines.handler(session, { store: true });
    expect(matched.stored).toBeGreaterThan(0);
    expect(matched.lines).toBeUndefined();
    expect(session.lines.find((line) => line.entryNumber === "M-B1")[MATCH_FIELD].state).toBe("suggested");
    const labelled = await TOOLS.suggest_labels.handler(session, {});
    expect(labelled.labels.map((one) => one.entryNumber)).toContain("M-E4");
  });

  it("save the learned rules into the session's book when asked", async () => {
    const session = createSession();
    loadIntoSession(session, book, [
      ...lines,
      purchase("L-P1", "2025-10-01", 40, "Zephyr Hosting", "ZH-1001"),
      purchase("L-P2", "2025-11-01", 41, "Zephyr Hosting", "ZH-1101"),
      bank("L-B1", "2025-10-05", "current-account", "C", 40, "ZEPHYR HOSTING", {
        [MATCH_FIELD]: { state: "confirmed", entries: [{ entryNumber: "L-P1", amount: 40 }] },
      }),
      bank("L-B2", "2025-11-05", "current-account", "C", 41, "ZEPHYR HOSTING", {
        [MATCH_FIELD]: { state: "confirmed", entries: [{ entryNumber: "L-P2", amount: 41 }] },
      }),
    ]);
    const result = await TOOLS.suggest_labels.handler(session, { learn: true });
    expect(result.rules.map((rule) => rule.ruleID)).toEqual(["learned-zephyr"]);
    expect(session.book[MATCH_RULES_FIELD].map((rule) => rule.ruleID)).toEqual(["learned-zephyr"]);
  });
});
