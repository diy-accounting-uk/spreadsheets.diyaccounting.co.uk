// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// provisions-share-capital.test.js — BrickWork Pro Ltd with a provision of
// 1,200.00 for a warranty claim (by journal) and 40.00 still
// unpaid on Mike Brown's 100 shares of £1. The trial balance balances, the
// published balance sheet carries called up share capital not paid on row 5
// and provisions for liabilities on row 27, the filed accounts carry both
// lines, the roll forward opens both, and each check flips on one input.

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";
import { loadDiyaGlData, diyaGlToScenario, extractTaxDataFromBook } from "../lib/diya-gl-loader.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { calculateLtdTrialBalance } from "../lib/calculators/ltd.js";
import { accountsFacts } from "../lib/accounts-facts.js";
import { trialBalance } from "../lib/book-queries.js";
import { yearEndPostings } from "../lib/posting-rules.js";
import { addJournalEntry } from "../lib/diya-gl-edits.js";
import { runBookChecks } from "../lib/book-checks.js";
import { rollForward, rollForwardChecks } from "../lib/diya-gl-roll-forward.js";
import { validateBook } from "../lib/diya-gl-schema.js";
import { createMethods } from "../lib/mcp/server.js";
import { savePackageZip } from "../lib/product-workbook.js";
import { readBookSource } from "../lib/diya-gl-interchange.js";
import { PRODUCTS } from "../lib/products.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const example = loadDiyaGlData(resolve(ROOT, "examples", "brickwork-pro", "ltd-vat"));
const rateData = parseTOML(readFileSync(resolve(ROOT, "app", "data", "ltd-2027.toml"), "utf8"));

const PROVISION = 1200;
const UNPAID = 40;

function bookWith({ unpaid = UNPAID } = {}) {
  return {
    ...example.book,
    accounts: {
      ...example.book.accounts,
      liabilities: {
        ...example.book.accounts.liabilities,
        "provisions-for-liabilities": { accountMainDescription: "Provisions for liabilities" },
      },
    },
    members: example.book.members.map((member) => ({ ...member, amountUnpaid: unpaid })),
  };
}

function linesWith(book, amount = PROVISION) {
  return addJournalEntry(book, example.lines, {
    documentReference: "JNL-PROV-001",
    reason: "Warranty claim on the Elm Street job, expected to settle next year",
    entryType: "adjusting",
    lines: [
      { entryNumber: "TXN-PROV-1", postingDate: "2026-03-31", accountMainID: "legal-and-professional", debitCreditCode: "D", amount },
      { entryNumber: "TXN-PROV-2", postingDate: "2026-03-31", accountMainID: "provisions-for-liabilities", debitCreditCode: "C", amount },
    ],
  });
}

function figures(book, lines) {
  const taxData = extractTaxDataFromBook(book, "ltd");
  const scenario = diyaGlToScenario(book, lines, "ltd");
  const results = calculateFromDiyaGl(book, lines, "ltd", taxData, scenario);
  const { trialBalance: tb } = calculateLtdTrialBalance(book, lines, taxData, scenario);
  return { results, tb, facts: accountsFacts(results), taxData };
}

async function report(book, lines) {
  const response = await createMethods()["tools/call"]({ name: "report", arguments: { book, lines } });
  return response.structuredContent.report;
}

const checkOf = (book, lines, id) => runBookChecks({ book, lines }).results.find((result) => result.id === id);

describe("a Company book with a provision and share capital not fully paid", async () => {
  const book = bookWith();
  const lines = linesWith(book);
  const base = figures(example.book, example.lines);
  const after = figures(book, lines);

  it("validates", () => {
    expect(validateBook(book).errors).toEqual([]);
  });

  it("closes trial balance rows 36 and 38 on the register and the journal, the cash falling by the unpaid amount", () => {
    expect(after.tb.EJ36).toBe(UNPAID);
    expect(after.tb.EJ38).toBe(-PROVISION);
    expect(after.tb.EJ25).toBeCloseTo(base.tb.EJ25 - UNPAID, 6);
    expect(Math.abs(after.tb.EJ91)).toBeLessThan(0.005);
    const { totals } = trialBalance(book, lines, { yearEndPostings: yearEndPostings(book, lines, after.taxData) });
    expect(Math.abs(totals.debit - totals.credit)).toBeLessThan(0.005);
  });

  it("publishes both: F5 and F27, and net assets still equal shareholders' funds", () => {
    const sheet = after.results.PubBalSht;
    expect(sheet.F5).toBe(UNPAID);
    expect(sheet.F27).toBe(PROVISION);
    expect(sheet.F26).toBeCloseTo(sheet.F5 + sheet.F6 + sheet.F22 + sheet.F24, 6);
    expect(sheet.F33).toBeCloseTo(sheet.F39, 6);
  });

  it("files both lines under both standards", () => {
    for (const regime of ["frs105", "frs102"]) {
      expect(after.facts[regime].calledUpShareCapitalNotPaid).toMatchObject({
        value: UNPAID,
        concept: "CalledUpShareCapitalNotPaidNotExpressedAsCurrentAsset",
      });
      expect(after.facts[regime].provisionsForLiabilities).toMatchObject({
        value: PROVISION,
        concept: "ProvisionsForLiabilitiesBalanceSheetSubtotal",
      });
    }
  });

  it("opens both in the next year, and the roll forward's own check ties them", async () => {
    const rolled = rollForward(book, lines, rateData);
    const opening = (account) =>
      rolled.lines
        .filter((line) => String(line.documentReference).startsWith("OB-") && String(line.accountMainID) === account)
        .map((line) => [line.debitCreditCode, line.amount]);
    expect(opening("share-capital-not-paid")).toEqual([["D", UNPAID]]);
    expect(opening("provisions-for-liabilities")).toEqual([["C", PROVISION]]);
    expect(rolled.book.openingBalances).toMatchObject({ shareCapitalNotPaid: UNPAID, provisionsForLiabilities: PROVISION });
    expect(validateBook(rolled.book).errors).toEqual([]);
    const checks = rollForwardChecks({
      priorBook: book,
      priorLines: lines,
      priorReport: await report(book, lines),
      rolledBook: rolled.book,
      rolledReport: await report(rolled.book, rolled.lines),
      rolledLines: rolled.lines,
    });
    expect(
      checks.filter(
        (check) =>
          check.key.startsWith("openingJournal.share-capital-not-paid") ||
          check.key.startsWith("openingJournal.provisions-for-liabilities"),
      ),
    ).toEqual([
      { key: "openingJournal.share-capital-not-paid", expected: UNPAID, actual: UNPAID, result: "pass" },
      { key: "openingJournal.provisions-for-liabilities", expected: -PROVISION, actual: -PROVISION, result: "pass" },
    ]);
  });
});

describe("a package of the book", () => {
  it("carries each member's unpaid amount on the register and the provision on the Journals sheet, and reads both back", async () => {
    const book = bookWith();
    const lines = linesWith(book);
    const { zip, filename } = await savePackageZip(book, lines);
    const source = await readBookSource(zip, filename, { products: PRODUCTS });
    expect(source.book.members.map((member) => member.amountUnpaid)).toEqual([UNPAID]);
    const provision = source.lines.filter(
      (line) => line.sourceJournalID === "journal" && String(line.accountMainID) === "provisions-for-liabilities",
    );
    expect(provision.map((line) => [line.debitCreditCode, line.amount])).toEqual([["C", PROVISION]]);
  }, 60000);
});

describe("book-ltd-provision-debit-balance", () => {
  it("passes a provision and warns when a release takes provisions-for-liabilities past nil", () => {
    const book = bookWith();
    expect(checkOf(book, linesWith(book), "book-ltd-provision-debit-balance").result).toBe("pass");
    const overReleased = addJournalEntry(book, linesWith(book), {
      documentReference: "JNL-PROV-002",
      reason: "Warranty claim settled for less",
      entryType: "adjusting",
      lines: [
        {
          entryNumber: "TXN-PROV-3",
          postingDate: "2026-03-31",
          accountMainID: "provisions-for-liabilities",
          debitCreditCode: "D",
          amount: 1500,
        },
        {
          entryNumber: "TXN-PROV-4",
          postingDate: "2026-03-31",
          accountMainID: "legal-and-professional",
          debitCreditCode: "C",
          amount: 1500,
        },
      ],
    });
    const check = checkOf(book, overReleased, "book-ltd-provision-debit-balance");
    expect(check.result).toBe("warn");
    expect(check.actual).toBe(300);
    expect(check.offenders.map((offender) => offender.entryNumber)).toEqual(["TXN-PROV-2", "TXN-PROV-3"]);
  });
});

describe("book-ltd-share-capital-not-paid", () => {
  it("passes 40.00 unpaid on 100.00 of shares and warns on 150.00", () => {
    const within = bookWith();
    expect(checkOf(within, example.lines, "book-ltd-share-capital-not-paid").result).toBe("pass");
    const beyond = bookWith({ unpaid: 150 });
    const check = checkOf(beyond, example.lines, "book-ltd-share-capital-not-paid");
    expect(check.result).toBe("warn");
    expect(check.offenders).toEqual([{ memberID: "MEM-1", name: "Mike Brown", amountUnpaid: 150 }]);
  });
});

describe("account share-capital-not-paid", () => {
  it("is the share register's: a journal on it is refused", () => {
    const book = {
      ...bookWith(),
      accounts: {
        ...bookWith().accounts,
        assets: {
          ...example.book.accounts.assets,
          "share-capital-not-paid": { accountMainDescription: "Called up share capital not paid" },
        },
      },
    };
    expect(() =>
      addJournalEntry(book, example.lines, {
        documentReference: "JNL-SH-001",
        reason: "Call on shares",
        entryType: "adjusting",
        lines: [
          { entryNumber: "TXN-SH-1", postingDate: "2026-03-31", accountMainID: "share-capital-not-paid", debitCreditCode: "D", amount: 10 },
          {
            entryNumber: "TXN-SH-2",
            postingDate: "2026-03-31",
            accountMainID: "provisions-for-liabilities",
            debitCreditCode: "C",
            amount: 10,
          },
        ],
      }),
    ).toThrow("the share register gives that account its figure");
  });
});
