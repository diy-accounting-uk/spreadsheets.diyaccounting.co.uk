// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// impairment.test.js — Precision Code Ltd impairs its laptop by 1,000.00
// (brought forward at 3,000.00 cost less 270.00 depreciation) and provides
// 500.00 against doubtful debts. The impairment comes off the carrying
// amount first, the year's depreciation is capped at what is left, and both
// post as depreciation (FRS 105 22.5, FRS 102 27.6); the provision is a
// journal from bad debts to the doubtful debts provision, netted against trade
// debtors on row 20. Both carry into the next year, and each check flips on
// one input.

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";
import { loadDiyaGlData, diyaGlToScenario, extractTaxDataFromBook } from "../lib/diya-gl-loader.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { calculateLtdTrialBalance, ltdScheduleRows } from "../lib/calculators/ltd.js";
import { trialBalance } from "../lib/book-queries.js";
import { yearEndPostings } from "../lib/posting-rules.js";
import { addJournalEntry } from "../lib/diya-gl-edits.js";
import { runBookChecks } from "../lib/book-checks.js";
import { rollForward } from "../lib/diya-gl-roll-forward.js";
import { validateBook } from "../lib/diya-gl-schema.js";
import { savePackageZip } from "../lib/product-workbook.js";
import { readBookSource } from "../lib/diya-gl-interchange.js";
import { PRODUCTS } from "../lib/products.js";
import { accountsFacts } from "../lib/accounts-facts.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const example = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd", "full"));
const rateData = parseTOML(readFileSync(resolve(ROOT, "app", "data", "ltd-2027.toml"), "utf8"));

const IMPAIRMENT = 1000;
const PROVISION = 500;

function bookWith({ impairment = IMPAIRMENT } = {}) {
  return {
    ...example.book,
    accounts: {
      ...example.book.accounts,
      assets: { ...example.book.accounts.assets, "doubtful-debts-provision": { accountMainDescription: "Doubtful debts provision" } },
    },
    fixedAssets: example.book.fixedAssets.map((asset) => (asset.assetID === "LTD-FA-2" ? { ...asset, impairment } : asset)),
  };
}

function linesWith(book, amount = PROVISION) {
  return addJournalEntry(book, example.lines, {
    documentReference: "JNL-DD-001",
    reason: "Provision against the overdue Globex invoices",
    entryType: "adjusting",
    lines: [
      { entryNumber: "TXN-DD-1", postingDate: "2026-03-31", accountMainID: "bad-debts-written-off", debitCreditCode: "D", amount },
      { entryNumber: "TXN-DD-2", postingDate: "2026-03-31", accountMainID: "doubtful-debts-provision", debitCreditCode: "C", amount },
    ],
  });
}

function figures(book, lines) {
  const taxData = extractTaxDataFromBook(book, "ltd");
  const scenario = diyaGlToScenario(book, lines, "ltd");
  const results = calculateFromDiyaGl(book, lines, "ltd", taxData, scenario);
  const { trialBalance: tb } = calculateLtdTrialBalance(book, lines, taxData, scenario);
  return { results, tb, taxData, scenario };
}
const checkOf = (book, lines, id, results) => runBookChecks({ book, lines, results }).results.find((result) => result.id === id);

describe("an impaired laptop and a doubtful debts provision", () => {
  const book = bookWith();
  const lines = linesWith(book);
  const base = figures(example.book, example.lines);
  const after = figures(book, lines);
  const laptop = ltdScheduleRows(book, after.taxData, after.scenario).find((row) => row.openingAsset?.description?.startsWith("Laptop"));
  const laptopBefore = ltdScheduleRows(example.book, base.taxData, base.scenario).find((row) =>
    row.openingAsset?.description?.startsWith("Laptop"),
  );

  it("validates", () => {
    expect(validateBook(book).errors).toEqual([]);
  });

  it("takes the impairment off the carrying amount first and caps the year's depreciation at what is left", () => {
    expect(laptop.impairment).toBe(IMPAIRMENT);
    expect(laptop.depreciationCharge).toBe(Math.min(laptopBefore.depreciationCharge, 3000 - 270 - IMPAIRMENT));
    expect(laptop.depreciationCarriedForward).toBeCloseTo(270 + laptop.depreciationCharge + IMPAIRMENT, 6);
    expect(laptop.netBookValueCarriedForward).toBeCloseTo(3000 - 270 - laptop.depreciationCharge - IMPAIRMENT, 6);
  });

  it("charges it as depreciation and takes it into the computers' accumulated depreciation and the note", () => {
    const charged = laptop.depreciationCharge - laptopBefore.depreciationCharge + IMPAIRMENT;
    expect(after.tb.EJ87 - base.tb.EJ87).toBeCloseTo(charged, 6);
    expect(after.tb.EJ14 - base.tb.EJ14).toBeCloseTo(-charged, 6);
    expect(after.results.PubNotes.E15 - base.results.PubNotes.E15).toBeCloseTo(charged, 6);
    expect(after.results["Fixedassets.xlsx!Schedule"].AB1).toBe(IMPAIRMENT);
  });

  it("nets the provision against trade debtors and charges it to bad and doubtful debts", () => {
    expect(after.tb.EJ20 - base.tb.EJ20).toBeCloseTo(-PROVISION, 6);
    expect(after.tb.EJ81 - base.tb.EJ81).toBeCloseTo(PROVISION, 6);
    expect(after.results.PubBalSht.E11 - base.results.PubBalSht.E11).toBeCloseTo(-PROVISION, 6);
  });

  it("files fixed assets net of the impairment and trade debtors net of the provision", () => {
    const [was, now] = [accountsFacts(base.results), accountsFacts(after.results)];
    const charged = laptop.depreciationCharge - laptopBefore.depreciationCharge + IMPAIRMENT;
    expect(now.frs105.fixedAssets.value - was.frs105.fixedAssets.value).toBeCloseTo(-charged, 6);
    expect(now.frs102.fixedAssets.value - was.frs102.fixedAssets.value).toBeCloseTo(-charged, 6);
    expect(now.frs102.tradeDebtors.value - was.frs102.tradeDebtors.value).toBeCloseTo(-PROVISION, 6);
    expect(now.frs102.debtors.value - was.frs102.debtors.value).toBeCloseTo(-PROVISION, 6);
    expect(now.frs105.currentAssets.value - was.frs105.currentAssets.value).toBeCloseTo(-PROVISION, 6);
  });

  it("keeps the accounts balanced", () => {
    expect(Math.abs(after.tb.EJ91)).toBeLessThan(0.005);
    expect(after.results.PubBalSht.F33).toBeCloseTo(after.results.PubBalSht.F39, 6);
    const { totals } = trialBalance(book, lines, { yearEndPostings: yearEndPostings(book, lines, after.taxData) });
    expect(Math.abs(totals.debit - totals.credit)).toBeLessThan(0.005);
  });

  it("carries both into the next year: the impairment inside accumulated depreciation, the provision on doubtful-debts-provision", () => {
    const rolled = rollForward(book, lines, rateData);
    const carried = rolled.book.fixedAssets.find((asset) => asset.assetID === "LTD-FA-2");
    expect(carried.impairment).toBeUndefined();
    expect(carried.accumulatedDepreciation).toBeCloseTo(laptop.depreciationCarriedForward, 2);
    expect(rolled.book.openingBalances.doubtfulDebtsProvision).toBe(PROVISION);
    const opening = rolled.lines.filter(
      (line) => String(line.documentReference).startsWith("OB-") && String(line.accountMainID) === "doubtful-debts-provision",
    );
    expect(opening.map((line) => [line.debitCreditCode, line.amount])).toEqual([["C", PROVISION]]);
    expect(rolled.book.openingBalances.tradeDebtors).toBeCloseTo(after.tb.EJ20 + PROVISION, 2);
    const next = figures(rolled.book, rolled.lines);
    expect(next.tb.D20).toBeCloseTo(after.tb.EJ20, 2);
  });

  it("writes the impairment to the package's Schedule and reads it back", async () => {
    const { zip, filename } = await savePackageZip(book, lines);
    const source = await readBookSource(zip, filename, { products: PRODUCTS });
    const laptopBack = source.book.fixedAssets.find((asset) => String(asset.description).startsWith("Laptop"));
    expect(laptopBack.impairment).toBe(IMPAIRMENT);
  }, 60000);
});

describe("book-ltd-impairment-within-carrying-amount", () => {
  it("passes 1,000.00 on a 2,730.00 carrying amount and warns on 3,000.00", () => {
    expect(checkOf(bookWith(), example.lines, "book-ltd-impairment-within-carrying-amount").result).toBe("pass");
    const check = checkOf(bookWith({ impairment: 3000 }), example.lines, "book-ltd-impairment-within-carrying-amount");
    expect(check.result).toBe("warn");
    expect(check.offenders).toEqual([
      { assetID: "LTD-FA-2", description: "Laptop (0.5 years old)", impairment: 3000, carryingAmount: 2730 },
    ]);
  });
});

describe("book-ltd-doubtful-debts-within-debtors", () => {
  it("passes a provision within the debtors and warns when it takes them below nil", () => {
    const book = bookWith();
    const lines = linesWith(book);
    expect(checkOf(book, lines, "book-ltd-doubtful-debts-within-debtors", figures(book, lines).results).result).toBe("pass");
    const huge = linesWith(book, 10_000_000);
    const check = checkOf(book, huge, "book-ltd-doubtful-debts-within-debtors", figures(book, huge).results);
    expect(check.result).toBe("warn");
    expect(check.offenders.map((offender) => offender.entryNumber)).toEqual(["TXN-DD-2"]);
  });
});
