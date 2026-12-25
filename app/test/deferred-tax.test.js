// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// deferred-tax.test.js — BrickWork Pro Ltd's van is written off for tax in
// the year it is bought and depreciated in the accounts over its life, so
// its net book value carried forward exceeds its pool carried forward. Under
// FRS 102 Section 1A that timing difference is a deferred tax liability at
// the year's average rate (FRS 102 29.6, 29.12, 29.13), provided on deferred tax and
// charged to tax on profit; under FRS 105 nothing is recognised (24.7).

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";
import { accountOfLongCode } from "../lib/account-codes.js";
import { loadDiyaGlData, diyaGlToScenario, extractTaxDataFromBook } from "../lib/diya-gl-loader.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { calculateLtdTrialBalance } from "../lib/calculators/ltd.js";
import { accountsFacts } from "../lib/accounts-facts.js";
import { trialBalance } from "../lib/book-queries.js";
import { yearEndPostings } from "../lib/posting-rules.js";
import { runBookChecks } from "../lib/book-checks.js";
import { rollForward, rollForwardChecks } from "../lib/diya-gl-roll-forward.js";
import { validateBook } from "../lib/diya-gl-schema.js";
import { buildNewBook } from "../lib/diya-gl-new-book.js";
import { savePackageZip } from "../lib/product-workbook.js";
import { readBookSource } from "../lib/diya-gl-interchange.js";
import { PRODUCTS } from "../lib/products.js";
import { createMethods } from "../lib/mcp/server.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const account = (longCode) => accountOfLongCode("ltd", longCode);
const example = loadDiyaGlData(resolve(ROOT, "examples", "brickwork-pro", "ltd-vat"));
const rateData = parseTOML(readFileSync(resolve(ROOT, "app", "data", "ltd-2027.toml"), "utf8"));
const ltd2021 = parseTOML(readFileSync(resolve(ROOT, "app", "data", "ltd-2021.toml"), "utf8"));

const frs102 = {
  ...example.book,
  entityInformation: { ...example.book.entityInformation, "diya-gl:accountsFramework": "frs102-section-1a" },
};

function figures(book, lines) {
  const taxData = extractTaxDataFromBook(book, "ltd");
  const scenario = diyaGlToScenario(book, lines, "ltd");
  const results = calculateFromDiyaGl(book, lines, "ltd", taxData, scenario);
  const { trialBalance: tb } = calculateLtdTrialBalance(book, lines, taxData, scenario);
  return { results, tb, taxData, facts: accountsFacts(results) };
}

async function report(book, lines) {
  const response = await createMethods()["tools/call"]({ name: "report", arguments: { book, lines } });
  return response.structuredContent.report;
}

const round2 = (value) => Math.round(value * 100) / 100;
const checkOf = (book, lines, id, results) => runBookChecks({ book, lines, results }).results.find((result) => result.id === id);

describe("deferred tax on BrickWork Pro's van", async () => {
  const micro = figures(example.book, example.lines);
  const small = figures(frs102, example.lines);
  const ct = small.results.CorporationTax;
  const schedule = small.results["Fixedassets.xlsx!Schedule"];

  it("works the timing difference off the asset schedule, and its rate off the year's tax", () => {
    expect(validateBook(frs102).errors).toEqual([]);
    expect(ct.K41).toBeCloseTo(schedule.K1 - schedule.AI1 - schedule.S1, 6);
    expect(ct.K41).toBeGreaterThan(0);
    expect(ct.K42).toBeCloseTo(ct.K35 / ct.K28, 9);
    expect(ct.K43).toBe(round2(ct.K41 * ct.K42));
  });

  it("recognises nothing under FRS 105, and leaves every other figure as it was", () => {
    expect(micro.results.CorporationTax.K43).toBe(0);
    expect(micro.tb.EJ45).toBe(0);
    expect(micro.results["PubP&L"].F50).toBe(micro.tb.EJ47);
    expect(small.results.CorporationTax.K35).toBe(micro.results.CorporationTax.K35);
    expect(small.results["PubP&L"].F49).toBe(micro.results["PubP&L"].F49);
  });

  it("provides it on the deferred tax account and charges it to tax on profit under FRS 102 Section 1A", () => {
    expect(small.tb.EJ45).toBe(-ct.K43);
    expect(small.tb.EJ50).toBe(ct.K43);
    expect(small.results["PubP&L"].F50).toBeCloseTo(ct.K35 + ct.K43, 6);
    expect(small.results.PubBalSht.F27).toBeCloseTo(ct.K43, 6);
    expect(small.results.PubBalSht.F33).toBeCloseTo(small.results.PubBalSht.F39, 6);
    expect(small.results.PubBalSht.F39).toBeCloseTo(micro.results.PubBalSht.F39 - ct.K43, 6);
    expect(small.results.PubNotes.D57).toBe(ct.K43);
    expect(Math.abs(small.tb.EJ91)).toBeLessThan(0.005);
    const { totals } = trialBalance(frs102, example.lines, { yearEndPostings: yearEndPostings(frs102, example.lines, small.taxData) });
    expect(Math.abs(totals.debit - totals.credit)).toBeLessThan(0.005);
  });

  it("files the provision as deferred tax inside provisions for liabilities, and the charge inside tax", () => {
    expect(small.facts.frs102.deferredTax).toMatchObject({ value: ct.K43, concept: "DeferredTaxLiabilities" });
    expect(small.facts.frs102.provisionsForLiabilities.value).toBeCloseTo(ct.K43, 6);
    expect(small.facts.frs102.tax.value).toBeCloseTo(ct.K35 + ct.K43, 6);
  });

  it("opens the next year with the provision and charges only the movement", async () => {
    const rolled = rollForward(frs102, example.lines, rateData);
    expect(rolled.book.entityInformation["diya-gl:accountsFramework"]).toBe("frs102-section-1a");
    expect(rolled.book.openingBalances.deferredTax).toBe(ct.K43);
    const opening = rolled.lines.filter(
      (line) => String(line.documentReference).startsWith("OB-") && String(line.accountMainID) === account("deferred-tax"),
    );
    expect(opening.map((line) => [line.debitCreditCode, line.amount])).toEqual([["C", ct.K43]]);
    const checks = rollForwardChecks({
      priorBook: frs102,
      priorLines: example.lines,
      priorReport: await report(frs102, example.lines),
      rolledBook: rolled.book,
      rolledReport: await report(rolled.book, rolled.lines),
      rolledLines: rolled.lines,
    });
    expect(checks.find((check) => check.key === "openingJournal.deferred-tax")).toEqual({
      key: "openingJournal.deferred-tax",
      expected: -ct.K43,
      actual: -ct.K43,
      result: "pass",
    });
    const next = figures(rolled.book, rolled.lines);
    expect(next.tb.D45).toBe(-ct.K43);
    expect(next.tb.EJ50).toBeCloseTo(next.results.CorporationTax.K43 - ct.K43, 6);
  });

  it("writes the framework to the package's Admin sheet and reads it back", async () => {
    const { zip, filename } = await savePackageZip(frs102, example.lines);
    const source = await readBookSource(zip, filename, { products: PRODUCTS });
    expect(source.book.entityInformation["diya-gl:accountsFramework"]).toBe("frs102-section-1a");
  }, 60000);
});

describe("book-ltd-deferred-tax-frs105", () => {
  it("warns on an FRS 105 book that opens with a deferred tax balance, and passes it under FRS 102", () => {
    const opening = {
      entryNumber: "OB-DT-1",
      sourceJournalID: "journal",
      postingDate: "2025-04-01",
      accountMainID: account("deferred-tax"),
      debitCreditCode: "C",
      amount: 500,
      documentType: "journal",
      documentReference: "OB-001",
      detailComment: "Opening balances",
    };
    const lines = [...example.lines, opening];
    expect(checkOf(example.book, example.lines, "book-ltd-deferred-tax-frs105").result).toBe("pass");
    const check = checkOf(example.book, lines, "book-ltd-deferred-tax-frs105");
    expect(check.result).toBe("warn");
    expect(check.offenders.map((offender) => offender.entryNumber)).toEqual(["OB-DT-1"]);
    expect(checkOf(frs102, lines, "book-ltd-deferred-tax-frs105").result).toBe("pass");
  });
});

describe("book-ltd-deferred-tax-asset-unrecognised", () => {
  it("names the assets when the pool carried forward exceeds their net book value under FRS 102", () => {
    const { results } = figures(frs102, example.lines);
    expect(checkOf(frs102, example.lines, "book-ltd-deferred-tax-asset-unrecognised", results).result).toBe("pass");
    const below = { ...results, CorporationTax: { ...results.CorporationTax, K41: -1000, K42: 0.19 } };
    const check = checkOf(frs102, example.lines, "book-ltd-deferred-tax-asset-unrecognised", below);
    expect(check.result).toBe("warn");
    expect(check.consequence).toContain("a deferred tax asset of £190.00");
    expect(check.offenders).toEqual(
      (frs102.fixedAssets || []).map((asset) => ({ assetID: asset.assetID, description: asset.description })),
    );
    expect(checkOf(example.book, example.lines, "book-ltd-deferred-tax-asset-unrecognised", below).result).toBe("pass");
  });
});

// Precision Code Ltd under FRS 102 Section 1A, worked by hand. Only an asset
// whose net book value and pool both run down through the tax computation
// makes a timing difference:
//
//   Office premises  200,000 cost, 40,000 depreciated, land at 0%: carried at
//                    160,000 and claims no allowances, so it never reverses
//                    and stays out (a permanent difference).
//   Laptop           3,000 less 270 brought forward and 990 for the year at
//                    33%: 1,740, against a pool of nil.            +1,740
//   New plant        52,500 bought, all claimed as annual investment
//                    allowance, 5,250 depreciated at 10%: 47,250,
//                    against a pool of nil.                       +47,250
//   Van              written down to 24,000 for tax, sold for 12,500 net of
//                    VAT: the proceeds come off the pool before any writing
//                    down allowance (CAA 2001 s.55, s.56), so the year claims
//                    no writing down allowance and a balancing allowance of
//                    11,500, and the pool ends.                        0
//   Licence          10,000 over ten years, 2,000 brought forward and 1,000
//                    for the year: relieved as it is amortised, so its
//                    carrying amount and its tax value move together.  0
//
// The timing difference is 48,990, at the year's average rate K35 / K28.
describe("deferred tax on a book with premises, a sold van and a licence", () => {
  const precision = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd", "full"));
  const licence = {
    assetID: "IA-LIC-1",
    description: "Software distribution licence",
    kind: "other",
    cost: 10000,
    accumulatedAmortisation: 2000,
    acquiredDate: "2023-04-01",
    usefulLifeYears: 10,
  };
  const book = {
    ...precision.book,
    intangibleAssets: [licence],
    entityInformation: { ...precision.book.entityInformation, "diya-gl:accountsFramework": "frs102-section-1a" },
  };
  const opening = (entryNumber, accountMainID, debitCreditCode, amount, lineItemComment) => ({
    entryNumber,
    sourceJournalID: "journal",
    postingDate: "2025-04-01",
    accountMainID,
    debitCreditCode,
    amount,
    documentType: "journal",
    documentReference: "OB-001",
    detailComment: "Opening balances",
    lineItemComment,
    taxCode: "OS",
    taxRate: 0,
  });
  const lines = [
    ...precision.lines,
    opening("TXN-IA-OB-1", account("intangible-assets"), "D", 10000, "Intangible assets cost"),
    opening("TXN-IA-OB-2", account("intangible-assets"), "C", 2000, "Intangible assets accumulated amortisation"),
    opening("TXN-IA-OB-3", account("retained-earnings"), "C", 8000, "Retained earnings"),
  ];
  const { results, tb } = figures(book, lines);
  const ct = results.CorporationTax;
  const schedule = results["Fixedassets.xlsx!Schedule"];

  it("leaves the premises out, and counts the laptop and the new plant", () => {
    expect(schedule.K1).toBeCloseTo(208990, 6);
    expect(schedule.AI1).toBeCloseTo(160000, 6);
    // What the van's sale leaves in the pool, 11,500, less its 18%.
    expect(schedule.S1).toBeCloseTo(9430, 6);
    expect(ct.K41).toBeCloseTo(39560, 6);
  });

  it("writes down what the sale leaves of the van's written-down value, with no balancing allowance", () => {
    expect(schedule.V1).toBeCloseTo(12500, 6);
    expect(schedule.R1).toBeCloseTo(2070, 6);
    expect(schedule.Y1).toBeCloseTo(11500, 6);
    expect(schedule.Z1).toBeCloseTo(0, 6);
    expect(ct.I17).toBeCloseTo(2070, 6);
    expect(ct.I18).toBeCloseTo(0, 6);
  });

  it("relieves the licence as it is amortised, so it adds nothing to the timing difference", () => {
    const intangibles = results["Fixedassets.xlsx!Intangibles"];
    expect(intangibles.N15).toBeCloseTo(1000, 6);
    expect(intangibles.T15).toBeCloseTo(1000, 6);
    expect(intangibles.R15).toBeCloseTo(7000, 6);
    expect(ct.K41).toBeCloseTo(schedule.K1 - schedule.AI1 - schedule.S1, 6);
  });

  it("provides 9,502.23 at the year's average rate and books it on the deferred tax account", () => {
    expect(ct.K35).toBeCloseTo(31513.16, 2);
    expect(ct.K42).toBeCloseTo(ct.K35 / ct.K28, 9);
    expect(ct.K43).toBe(9502.23);
    expect(tb.EJ45).toBe(-9502.23);
    expect(Math.abs(tb.EJ91)).toBeLessThan(0.005);
  });
});

// Each purchase is matched by its own credit note, so the year has no profit
// to average the tax over and the rate is the small profits rate, 19%. The
// four amounts sum to 2.3e-13 in floating point, which is no profit.
describe("the deferred tax rate of a year whose purchases are all credited", () => {
  const book = buildNewBook({ product: "ltd", businessName: "Nil Profit Ltd", yearEnd: "2022-03-31", vatRegistered: false }, ltd2021);
  const purchase = (entryNumber, documentType, amount) => ({
    entryNumber,
    sourceJournalID: "purchases",
    postingDate: "2021-06-01",
    accountMainID: account("business-entertainment"),
    amount,
    documentType,
    documentReference: entryNumber,
    detailComment: "Supplier A",
    taxCode: "OS",
    taxRate: 0,
  });
  const invoices = [purchase("TXN-0001", "invoice", 2089.95), purchase("TXN-0002", "invoice", 1824.95)];
  const credits = [purchase("TXN-0001-R1", "credit-note", 2089.95), purchase("TXN-0002-R1", "credit-note", 1824.95)];

  it("is the small profits rate when nothing is left of the profit but a floating point remainder", () => {
    const ct = figures(book, [...invoices, ...credits]).results.CorporationTax;
    expect(ct.K28).toBeGreaterThan(0);
    expect(ct.K28).toBeLessThan(0.005);
    expect(ct.K35).toBe(0);
    expect(ct.K42).toBe(0.19);
  });
});
