// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// ixbrl-summary-book.test.js — the Company books an iXBRL file stands for:
// readBookSource on the files, the totals each year's book reproduces
// through the engine, the lines a reader traces back to the facts, and the
// postings the Company calculator has to take for that (bank interest as a K
// receipt, an asset's own depreciation rate).

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { detectBookSource, readBookSource, UnknownBookSourceError } from "../lib/diya-gl-interchange.js";
import { diyaGlToScenario } from "../lib/diya-gl-loader.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { loadTaxDataForBook } from "../lib/product-workbook.js";
import { validateBook, validateLines } from "../lib/diya-gl-schema.js";
import { IxbrlError } from "../lib/ixbrl-reader.js";
import { context, ixbrlDocument, money, words, xbrlInstance } from "./helpers/ixbrl-document.js";
import { accountsFacts } from "../lib/accounts-facts.js";

const FIXTURES = resolve(dirname(fileURLToPath(import.meta.url)), "fixtures", "ixbrl");
const fixture = (name) => readFileSync(resolve(FIXTURES, name));

// The engine's published statements for one book.
async function resultsOf(book, lines) {
  const taxData = await loadTaxDataForBook(book);
  return calculateFromDiyaGl(book, lines, "ltd", taxData, diyaGlToScenario(book, lines, "ltd"));
}

// The figures a file's totals are compared on, from the published statements.
const totals = (results) => ({
  turnover: results["PubP&L"].F9,
  profitBeforeTax: results["PubP&L"].F49,
  fixedAssets: results.PubBalSht.F6,
  currentAssets: results.PubBalSht.E13,
  creditorsWithinOneYear: results.PubBalSht.E20,
  creditorsAfterOneYear: results.PubBalSht.E30,
  netAssets: results.PubBalSht.F33,
  capitalAndReserves: results.PubBalSht.F39,
});

const closeTo = (actual, expected) => expect(Math.abs(actual - expected)).toBeLessThanOrEqual(1);

function expectTotals(actual, expected) {
  for (const [name, value] of Object.entries(expected)) {
    expect(Math.abs(actual[name] - value), `${name}: ${actual[name]} against ${value}`).toBeLessThanOrEqual(1);
  }
}

describe("readBookSource on DIY Accounting Limited's 2025 accounts", () => {
  it("sniffs the file as iXBRL whatever it is called, and reads it as a Company book", async () => {
    const bytes = fixture("diya-2025-accounts.xhtml");
    expect(await detectBookSource(bytes, "accounts.pdf")).toBe("ixbrl");
    const source = await readBookSource(bytes, "accounts.pdf");
    expect(source.kind).toBe("ixbrl");
    expect(source.product).toBe("ltd");
    expect(source.book.entityInformation["diya-gl:product"]).toBe("Company");
    expect(source.book.entityInformation["diya-gl:companyNumber"]).toBe("06846849");
    expect(source.book.entityInformation.organizationIdentifier).toBe("DIY ACCOUNTING LIMITED");
    expect(source.book.documentInfo).toMatchObject({ periodCoveredStart: "2024-04-01", periodCoveredEnd: "2025-03-31" });
    expect(source.comparative.book.documentInfo).toMatchObject({ periodCoveredStart: "2023-04-01", periodCoveredEnd: "2024-03-31" });
  });

  it("returns books that pass the published schemas", async () => {
    const source = await readBookSource(fixture("diya-2025-accounts.xhtml"), "x");
    for (const [book, lines] of [
      [source.book, source.lines],
      [source.comparative.book, source.comparative.lines],
    ]) {
      expect(validateBook(book).valid).toBe(true);
      expect(validateLines(lines, book).valid).toBe(true);
    }
  });

  it("gives the file's year the totals the document shows", async () => {
    const source = await readBookSource(fixture("diya-2025-accounts.xhtml"), "x");
    const results = await resultsOf(source.book, source.lines);
    // Turnover 7,639 and other operating income 22; expenses 2,482; net assets 134.
    expectTotals(totals(results), {
      turnover: 7661,
      profitBeforeTax: 5179,
      fixedAssets: 0,
      currentAssets: 3353,
      creditorsWithinOneYear: 3219,
      creditorsAfterOneYear: 0,
      netAssets: 134,
      capitalAndReserves: 134,
    });
  });

  it("gives the year before the totals its comparatives show", async () => {
    const source = await readBookSource(fixture("diya-2025-accounts.xhtml"), "x");
    const results = await resultsOf(source.comparative.book, source.comparative.lines);
    // Turnover 8,908 and other operating income 36; expenses 3,014; net assets 102.
    expectTotals(totals(results), {
      turnover: 8944,
      profitBeforeTax: 5930,
      fixedAssets: 0,
      currentAssets: 3409,
      creditorsWithinOneYear: 3307,
      creditorsAfterOneYear: 0,
      netAssets: 102,
      capitalAndReserves: 102,
    });
  });

  it("balances the trial balance at the start and the end of each year", async () => {
    const source = await readBookSource(fixture("diya-2025-accounts.xhtml"), "x");
    for (const [book, lines] of [
      [source.book, source.lines],
      [source.comparative.book, source.comparative.lines],
    ]) {
      const results = await resultsOf(book, lines);
      closeTo(results.TrialBalance.D91, 0);
      closeTo(results.TrialBalance.EJ91, 0);
    }
  });

  it("agrees with the file on the tax, so names no difference", async () => {
    const source = await readBookSource(fixture("diya-2025-accounts.xhtml"), "x");
    expect(source.differences).toEqual([]);
    const results = await resultsOf(source.book, source.lines);
    // The file's tax is 984; the engine works 19% of 5,179.
    closeTo(results["PubP&L"].F50, 984);
  });

  it("states the opening balance sheet as the prior-year balance sheet of the file", async () => {
    const { book, lines } = await readBookSource(fixture("diya-2025-accounts.xhtml"), "x");
    const opening = lines.filter((line) => line.documentReference === "OB-001");
    expect(opening.map((line) => [line.accountMainID, line.debitCreditCode, line.amount])).toEqual([
      ["current-account", "D", 3409],
      ["trade-creditors", "C", 3307],
      ["retained-earnings", "C", 102],
    ]);
    expect(book.openingBalances).toEqual({ bankAccounts: { "current-account": 3409 }, tradeCreditors: 3307, retainedEarnings: 102 });
  });

  it("works the year before's opening balance sheet back from its closing one", async () => {
    const { comparative } = await readBookSource(fixture("diya-2025-accounts.xhtml"), "x");
    const opening = comparative.lines.filter((line) => line.documentReference === "OB-001");
    // Retained earnings and the current account each less the year's profit: the reserves start below nil and the account overdrawn.
    expect(opening.find((line) => line.accountMainID === "retained-earnings")).toMatchObject({ debitCreditCode: "D" });
    expect(opening.find((line) => line.accountMainID === "current-account")).toMatchObject({ debitCreditCode: "C" });
    expect(comparative.book.documentInfo.entriesComment).toMatch(/worked back from the file's prior-year balance sheet/);
  });

  it("writes one line for each tagged line, each traced to its fact by its document reference", async () => {
    const { lines, comparative } = await readBookSource(fixture("diya-2025-accounts.xhtml"), "x");
    const posted = (year) =>
      year
        .filter((line) => line.documentReference.startsWith("IXBRL-"))
        .map((line) => [line.documentReference, line.sourceJournalID, line.accountMainID, line.amount]);
    expect(posted(lines)).toEqual([
      ["IXBRL-TurnoverRevenue", "sales", "sales-product-a", 7639],
      ["IXBRL-OtherOperatingIncomeFormat2", "sales", "other-income", 22],
      ["IXBRL-OtherOperatingExpensesFormat2", "purchases", "telephone-postage-and-stationery", 2482],
      ["IXBRL-Debtors", "bank", "current-account", 7661],
      ["IXBRL-Creditors", "bank", "current-account", 2570],
      ["IXBRL-CorporationTaxPayable", "bank", "current-account", 984.01],
      ["IXBRL-Equity", "bank", "current-account", 4162.99],
    ]);
    expect(posted(comparative.lines).slice(0, 3)).toEqual([
      ["IXBRL-TurnoverRevenue", "sales", "sales-product-a", 8908],
      ["IXBRL-OtherOperatingIncomeFormat2", "sales", "other-income", 36],
      ["IXBRL-OtherOperatingExpensesFormat2", "purchases", "telephone-postage-and-stationery", 3014],
    ]);
  });

  it("does not post the file's tax charge, which diya-gl works", async () => {
    const { lines } = await readBookSource(fixture("diya-2025-accounts.xhtml"), "x");
    expect(lines.some((line) => line.documentReference === "IXBRL-TaxTaxCreditOnProfitOrLossOnOrdinaryActivities")).toBe(false);
  });

  it("says the book is a summary from an iXBRL file", async () => {
    const { book } = await readBookSource(fixture("diya-2025-accounts.xhtml"), "x");
    expect(book.documentInfo.entriesComment).toMatch(/^Summary of the figures in an iXBRL accounts file/);
  });

  it("returns the accounts and the facts it did not map", async () => {
    const source = await readBookSource(fixture("diya-2025-accounts.xhtml"), "x");
    expect(source.accounts.regime).toBe("micro");
    expect(source.accounts.company.number).toBe("06846849");
    expect(source.unmapped.map((fact) => fact.concept)).toEqual([
      "GeneralDescriptionAnyOff-balanceSheetArrangementsIncludingNaturePurposeFinancialImpactOnEntity",
    ]);
  });

  it("passes what the page expects of the file to the checks and refuses a mismatch", async () => {
    const bytes = fixture("diya-2025-accounts.xhtml");
    await expect(readBookSource(bytes, "x", { expect: { companyNumber: "01234567" } })).rejects.toThrow(IxbrlError);
    const source = await readBookSource(bytes, "x", { expect: { companyNumber: "06846849", regime: "micro", periodEnd: "2025-03-31" } });
    expect(source.accounts.period.end).toBe("2025-03-31");
  });
});

describe("the builders' small company accounts, read back", () => {
  it("reproduces each year's totals, to the pound", async () => {
    const source = await readBookSource(fixture("builder-small-consistent.xhtml"), "x");
    expectTotals(totals(await resultsOf(source.book, source.lines)), {
      turnover: 50000,
      profitBeforeTax: 5100,
      fixedAssets: 10000,
      currentAssets: 13600,
      creditorsWithinOneYear: 2469,
      creditorsAfterOneYear: 2000,
      netAssets: 19131,
      capitalAndReserves: 19131,
    });
    expectTotals(totals(await resultsOf(source.comparative.book, source.comparative.lines)), {
      turnover: 40000,
      profitBeforeTax: 3000,
      fixedAssets: 9500,
      currentAssets: 9500,
      creditorsWithinOneYear: 2500,
      creditorsAfterOneYear: 1500,
      netAssets: 15000,
      capitalAndReserves: 15000,
    });
  });

  it("reproduces the creditor totals of a year with bank loans, taxation and social security and accruals", async () => {
    const source = await readBookSource(fixture("builder-small-bank-lines.xhtml"), "x");
    expectTotals(totals(await resultsOf(source.book, source.lines)), {
      currentAssets: 5000,
      creditorsWithinOneYear: 3700,
      creditorsAfterOneYear: 2000,
      netAssets: 9300,
      capitalAndReserves: 9300,
    });
  });

  it("names the Corporation Tax the book works against the file's, and keeps the file's figure for the accounts", async () => {
    const source = await readBookSource(fixture("builder-small-consistent.xhtml"), "x");
    // The annual investment allowance on the 1,000 addition lowers the engine's charge on 5,100 to 874; the file states 969.
    expect(source.differences).toEqual([
      "Current year: the book works 874 Corporation Tax; the file states 969. The accounts filed keep the file's figure.",
    ]);
    expect(source.accounts.profitAndLoss.currentYear.tax).toBe(969);
  });

  it("posts bank interest as a receipt coded K, as received, at the file's figure", async () => {
    const source = await readBookSource(fixture("builder-small-consistent.xhtml"), "x");
    const interest = source.lines.filter((line) => line.sourceJournalID === "bank" && line["diya-gl:bankCode"] === "K");
    expect(interest).toHaveLength(1);
    expect(interest[0]).toMatchObject({
      debitCreditCode: "D",
      accountMainID: "current-account",
      amount: 100,
      documentReference: "IXBRL-OtherInterestReceivableSimilarIncomeFinanceIncome",
    });
    const results = await resultsOf(source.book, source.lines);
    closeTo(results["PubP&L"].F49 - results["PubP&L"].F46, 100);
  });

  it("registers an asset for each class of the fixed asset note, and for each class's additions, with the rate that gives the tagged charge", async () => {
    const source = await readBookSource(fixture("builder-small-consistent.xhtml"), "x");
    // The note's charge of 500 on computers falls on the 5,000 held and the 1,000 bought at one rate.
    expect(source.book.fixedAssets).toEqual([
      {
        assetID: "FA-IXBRL-landBuildings",
        class: "landBuildings",
        description: "Land and buildings",
        cost: 6000,
        accumulatedDepreciation: 0,
        depreciationRate: 0,
      },
      {
        assetID: "FA-IXBRL-computerEquipment",
        class: "computerTechnology",
        description: "Computer equipment",
        cost: 5000,
        accumulatedDepreciation: 1500,
        depreciationRate: 0.083333,
      },
      {
        assetID: "FA-IXBRL-computerEquipment-additions",
        class: "computerTechnology",
        description: "Computer equipment, bought in the year",
        cost: 1000,
        accumulatedDepreciation: 0,
        depreciationRate: 0.083333,
        acquiredDate: "2025-12-31",
      },
    ]);
    const addition = source.lines.find((line) => line.documentReference === "IXBRL-PropertyPlantEquipmentAdditions");
    expect(addition).toMatchObject({
      "sourceJournalID": "purchases",
      "accountMainID": "fixed-asset-purchases",
      "amount": 1000,
      "diya-gl:assetID": "FA-IXBRL-computerEquipment-additions",
    });
    const notes = (await resultsOf(source.book, source.lines)).PubNotes;
    expect(notes.G15).toBeCloseTo(500, 2);
    expect(notes.E15).toBeCloseTo(500, 2);
    expect(notes.C15).toBeCloseTo(0, 2);
  });

  it("reads the register's own depreciationRate in the Company calculator, and the class rate where it states none", async () => {
    const source = await readBookSource(fixture("builder-small-consistent.xhtml"), "x");
    const withOwnRate = await resultsOf(source.book, source.lines);
    const withoutRate = structuredClone(source.book);
    for (const asset of withoutRate.fixedAssets) delete asset.depreciationRate;
    const classRate = await resultsOf(withoutRate, source.lines);
    // Computer equipment's class rate is 33% of 5,000 cost: 1,650 on the assets held, plus 100 on the addition.
    expect(withOwnRate.PubNotes.G15).toBeCloseTo(500, 2);
    expect(classRate.PubNotes.E15).toBeCloseTo(1650, 2);
    expect(classRate.PubNotes.G15).toBeCloseTo(1750, 2);
  });

  it("balances the trial balance", async () => {
    const source = await readBookSource(fixture("builder-small-consistent.xhtml"), "x");
    const results = await resultsOf(source.book, source.lines);
    closeTo(results.TrialBalance.D91, 0);
    closeTo(results.TrialBalance.EJ91, 0);
  });

  it("names the difference when the file's own year does not follow from its profit", async () => {
    const source = await readBookSource(fixture("builder-small.xhtml"), "x");
    // 14,900 of reserves a year earlier and a profit after tax of 4,100 do not make the 19,900 the file states.
    expect(source.differences.join(" ")).toMatch(/the book's profit and loss account is 19126 and the file's 19900/);
    expect(source.differences.join(" ")).toMatch(/the book works 874 Corporation Tax; the file states 1000/);
  });
});

describe("the builders' other accounts, read back", () => {
  it("states a filleted file's year from the movement in its net assets, with the tax the engine works put back", async () => {
    const source = await readBookSource(fixture("builder-small-filleted.xhtml"), "x");
    expect(source.accounts.filleted).toBe(true);
    expectTotals(totals(await resultsOf(source.book, source.lines)), {
      fixedAssets: 10000,
      currentAssets: 15000,
      creditorsWithinOneYear: 3000,
      creditorsAfterOneYear: 2000,
      netAssets: 20000,
      capitalAndReserves: 20000,
    });
    const profit = source.lines.find((line) => line.documentReference === "IXBRL-NetAssetsLiabilities");
    expect(profit).toMatchObject({ sourceJournalID: "sales", accountMainID: "sales-product-a" });
    expect(source.book.documentInfo.entriesComment).toMatch(/^Summary of the figures in an iXBRL accounts file/);
  });

  it("reads a micro-entity file with no profit and loss account", async () => {
    const source = await readBookSource(fixture("builder-micro.xhtml"), "x");
    expectTotals(totals(await resultsOf(source.book, source.lines)), {
      fixedAssets: 1000,
      currentAssets: 5000,
      creditorsWithinOneYear: 2000,
      netAssets: 4000,
      capitalAndReserves: 4000,
    });
    expectTotals(totals(await resultsOf(source.comparative.book, source.comparative.lines)), {
      fixedAssets: 900,
      currentAssets: 3500,
      creditorsWithinOneYear: 1500,
      netAssets: 2900,
    });
  });

  it("gives a micro-entity file's year its filed reserves to the penny, the tax worked until it settles", async () => {
    const source = await readBookSource(fixture("builder-micro.xhtml"), "x");
    const sheet = (await resultsOf(source.book, source.lines)).PubBalSht;
    expect(Math.abs(sheet.E13 - 5000)).toBeLessThan(0.01);
    expect(Math.abs(sheet.F39 - sheet.F36 - 3900)).toBeLessThan(0.01);
    expect(Math.abs(sheet.F39 - 4000)).toBeLessThan(0.01);
    expect(source.differences).toEqual([]);
  });

  it("reads the dormant accounts as a book with no postings beyond the opening balance sheet", async () => {
    const source = await readBookSource(fixture("builder-micro-dormant.xhtml"), "x");
    expect(source.lines.every((line) => line.documentReference === "OB-001" || line.documentReference.startsWith("IXBRL-"))).toBe(true);
    expectTotals(totals(await resultsOf(source.book, source.lines)), { currentAssets: 100, netAssets: 100, capitalAndReserves: 100 });
    expect(source.differences).toEqual([]);
  });
});

describe("another vendor's files", () => {
  it.each([
    ["adp-micro.xhtml", { currentAssets: 6005, creditorsWithinOneYear: 5791, netAssets: 214 }],
    ["adp-dormant.xhtml", { currentAssets: 100, netAssets: 100 }],
    ["adp-small-filleted.xhtml", { currentAssets: 100, netAssets: 100 }],
  ])("reproduces the totals of %s", async (name, expected) => {
    const source = await readBookSource(fixture(name), "x");
    expect(source.differences).toEqual([]);
    expectTotals(totals(await resultsOf(source.book, source.lines)), expected);
  });

  it("reads a small company's file with a note, and names the tax the file leaves out", async () => {
    const source = await readBookSource(fixture("adp-small-full.xhtml"), "x");
    const results = await resultsOf(source.book, source.lines);
    expectTotals(totals(results), { turnover: 46099, profitBeforeTax: 9064, fixedAssets: 14568, creditorsAfterOneYear: 0 });
    // The file states no Corporation Tax on 9,064 of profit. The engine works the tax on it, with no investment allowance on
    // the 4,815 of buildings bought in the year, which the book cannot pay out of reserves that only grew by the profit, so
    // its net assets are the file's less that tax.
    expect(Math.round(results["PubP&L"].F50)).toBe(2340);
    expect(source.differences).toEqual([
      "Current year: the book's profit and loss account is 84728.15 and the file's 87068.",
      "Current year: the book's net assets are 84729.15 and the file's 87069.",
    ]);
  });
});

describe("a Format 2 small company file", () => {
  it("reproduces each year's profit before tax and net assets", async () => {
    const source = await readBookSource(fixture("adp-small-format2.xhtml"), "x");
    expectTotals(totals(await resultsOf(source.book, source.lines)), {
      turnover: 32400,
      profitBeforeTax: 8968,
      fixedAssets: 900,
      currentAssets: 4200,
      netAssets: 5100,
    });
    expectTotals(totals(await resultsOf(source.comparative.book, source.comparative.lines)), {
      turnover: 29800,
      profitBeforeTax: 7962,
      fixedAssets: 750,
      currentAssets: 850,
      netAssets: 1600,
    });
  });

  it("posts each tagged line to the account the mapping names", async () => {
    const source = await readBookSource(fixture("adp-small-format2.xhtml"), "x");
    const posted = Object.fromEntries(
      source.lines
        .filter((line) => line.documentReference.startsWith("IXBRL-"))
        .map((line) => [line.documentReference, line.accountMainID]),
    );
    expect(posted).toMatchObject({
      "IXBRL-TurnoverRevenue": "sales-product-a",
      "IXBRL-RawMaterialsConsumablesUsed": "stock-and-materials",
      "IXBRL-StaffCostsEmployeeBenefitsExpense": "casual-wages",
    });
  });

  const nature = (extra) =>
    new TextEncoder().encode(
      ixbrlDocument({
        contexts: [
          context("CY", { start: "2024-04-01", end: "2025-03-31" }),
          context("PY", { start: "2023-04-01", end: "2024-03-31" }),
          context("CY_END", { instant: "2025-03-31" }),
          context("PY_END", { instant: "2024-03-31" }),
        ].join(""),
        hidden: "",
        body: [
          words("uk-bus:StartDateForPeriodCoveredByReport", "CY_END", "2024-04-01"),
          words("uk-bus:EndDateForPeriodCoveredByReport", "CY_END", "2025-03-31"),
          money("core:FixedAssets", "CY_END", "100"),
          money("core:FixedAssets", "PY_END", "100"),
          money("core:Equity", "CY_END", "150"),
          money("core:Equity", "PY_END", "120"),
          money("core:TurnoverRevenue", "CY", "1,000"),
          money("core:TurnoverRevenue", "PY", "900"),
          ...extra,
        ].join(""),
      }),
    );

  it("declares the interest payable account it posts, so the book passes the published schemas", async () => {
    const source = await readBookSource(
      nature([
        money("core:TotalInventories", "CY_END", "50"),
        money("core:TotalInventories", "PY_END", "20"),
        money("core:InterestPayableSimilarChargesFinanceCosts", "CY", "60"),
      ]),
      "x",
    );
    const interest = source.lines.find((line) => line.documentReference === "IXBRL-InterestPayableSimilarChargesFinanceCosts");
    expect(interest).toMatchObject({ sourceJournalID: "purchases", accountMainID: "interest-payable", amount: 60 });
    expect(source.book.accounts.purchases["interest-payable"]).toBeDefined();
    closeTo((await resultsOf(source.book, source.lines))["PubP&L"].F49, 940);
  });

  it("reproduces each year's profit before tax when the file states its change in stocks", async () => {
    const source = await readBookSource(
      nature([
        money("core:TotalInventories", "CY_END", "50"),
        money("core:TotalInventories", "PY_END", "20"),
        money("core:IncreaseDecreaseInStocksInventoriesFinishedGoodsWorkInProgress", "CY", "30"),
        money("core:IncreaseDecreaseInStocksInventoriesFinishedGoodsWorkInProgress", "PY", "10", 'sign="-"'),
        money("core:RawMaterialsConsumablesUsed", "CY", "300"),
        money("core:RawMaterialsConsumablesUsed", "PY", "200"),
      ]),
      "x",
    );
    // 1,000 turnover, 30 more stock and 300 of materials; 900 turnover, 10 less stock and 200 of materials.
    closeTo((await resultsOf(source.book, source.lines))["PubP&L"].F49, 730);
    closeTo((await resultsOf(source.comparative.book, source.comparative.lines))["PubP&L"].F49, 690);
    expect(source.differences.join(" ")).not.toMatch(/profit before tax/);
  });

  it("names the difference when the file's change in stocks is not the movement of its stock", async () => {
    const source = await readBookSource(
      nature([
        money("core:TotalInventories", "CY_END", "50"),
        money("core:TotalInventories", "PY_END", "20"),
        money("core:IncreaseDecreaseInStocksInventoriesFinishedGoodsWorkInProgress", "CY", "10"),
        money("core:RawMaterialsConsumablesUsed", "CY", "300"),
      ]),
      "x",
    ).catch((error) => error);
    expect(source.differences ?? [source.message]).toEqual(
      expect.arrayContaining([
        expect.stringContaining("the file states a change in stocks of 10 and its balance sheets a stock movement of 30"),
      ]),
    );
  });
});

describe("a Format 1 small company file with distribution costs and other operating income", () => {
  const document = () =>
    new TextEncoder().encode(
      ixbrlDocument({
        contexts: [
          context("CY", { start: "2024-04-01", end: "2025-03-31" }),
          context("PY", { start: "2023-04-01", end: "2024-03-31" }),
          context("CY_END", { instant: "2025-03-31" }),
          context("PY_END", { instant: "2024-03-31" }),
        ].join(""),
        hidden: "",
        body: [
          words("uk-bus:StartDateForPeriodCoveredByReport", "CY_END", "2024-04-01"),
          words("uk-bus:EndDateForPeriodCoveredByReport", "CY_END", "2025-03-31"),
          money("core:CashBankOnHand", "CY_END", "1,000"),
          money("core:CashBankOnHand", "PY_END", "600"),
          money("core:Equity", "CY_END", "1,000"),
          money("core:Equity", "PY_END", "600"),
          money("core:TurnoverRevenue", "CY", "10,000"),
          money("core:CostSales", "CY", "4,000"),
          money("core:GrossProfitLoss", "CY", "6,000"),
          money("core:DistributionCosts", "CY", "500"),
          money("core:AdministrativeExpenses", "CY", "3,000"),
          money("core:OtherOperatingIncomeFormat1", "CY", "200"),
          money("core:OperatingProfitLoss", "CY", "2,700"),
          money("core:InterestPayableSimilarChargesFinanceCosts", "CY", "100"),
          money("core:ProfitLossOnOrdinaryActivitiesBeforeTax", "CY", "2,600"),
          money("core:TurnoverRevenue", "PY", "8,000"),
          money("core:CostSales", "PY", "3,000"),
          money("core:GrossProfitLoss", "PY", "5,000"),
          money("core:AdministrativeExpenses", "PY", "3,000"),
          money("core:OperatingProfitLoss", "PY", "2,000"),
          money("core:ProfitLossOnOrdinaryActivitiesBeforeTax", "PY", "2,000"),
        ].join(""),
      }),
    );

  it("posts distribution costs and other operating income to the accounts the mapping names", async () => {
    const source = await readBookSource(document(), "x");
    const posted = Object.fromEntries(
      source.lines
        .filter((line) => line.documentReference.startsWith("IXBRL-"))
        .map((line) => [line.documentReference, [line.sourceJournalID, line.accountMainID, line.amount]]),
    );
    expect(posted).toMatchObject({
      "IXBRL-DistributionCosts": ["purchases", "telephone-postage-and-stationery", 500],
      "IXBRL-OtherOperatingIncomeFormat1": ["sales", "other-income", 200],
      "IXBRL-InterestPayableSimilarChargesFinanceCosts": ["purchases", "interest-payable", 100],
    });
  });

  it("reproduces each year's profit before tax", async () => {
    const source = await readBookSource(document(), "x");
    closeTo((await resultsOf(source.book, source.lines))["PubP&L"].F49, 2600);
    closeTo((await resultsOf(source.comparative.book, source.comparative.lines))["PubP&L"].F49, 2000);
    expect(source.differences.join(" ")).not.toMatch(/profit before tax/);
  });
});

describe("fixed asset disposals", () => {
  const PPE = "core:PropertyPlantEquipmentClassesDimension";
  const EQUITY = "core:EquityClassesDimension";
  const contexts =
    [
      context("CY", { start: "2024-04-01", end: "2025-03-31" }),
      context("PY", { start: "2023-04-01", end: "2024-03-31" }),
      context("CY_END", { instant: "2025-03-31" }),
      context("PY_END", { instant: "2024-03-31" }),
      context("PLANT_PY_END", { instant: "2024-03-31", members: [[PPE, "core:PlantMachinery"]] }),
      context("PLANT_CY", { start: "2024-04-01", end: "2025-03-31", members: [[PPE, "core:PlantMachinery"]] }),
      context("SHARE_PY_END", { instant: "2024-03-31", members: [[EQUITY, "core:ShareCapital"]] }),
      context("SHARE_CY_END", { instant: "2025-03-31", members: [[EQUITY, "core:ShareCapital"]] }),
      context("RETAINED_PY_END", { instant: "2024-03-31", members: [[EQUITY, "core:RetainedEarningsAccumulatedLosses"]] }),
      context("RETAINED_CY_END", { instant: "2025-03-31", members: [[EQUITY, "core:RetainedEarningsAccumulatedLosses"]] }),
    ].join("") + "";

  // A small company that sells all its plant (10,000 cost, 4,000 depreciation) in the year and says the
  // gain on the sale (a loss when negative) is netted into its administrative expenses.
  async function sourceWithGain(gain) {
    const administrativeExpenses = 5000 - gain;
    const profitBeforeTax = 12000 - administrativeExpenses;
    const cash = 4000 + 20000 - 13000 + (6000 + gain);
    const at = (name, context, value, attributes) => money(`core:${name}`, context, String(value), attributes);
    const sign = (value) => (value < 0 ? 'sign="-"' : "");
    const body = [
      words("uk-bus:StartDateForPeriodCoveredByReport", "CY_END", "2024-04-01"),
      words("uk-bus:EndDateForPeriodCoveredByReport", "CY_END", "2025-03-31"),
      at("PropertyPlantEquipmentGrossCost", "PLANT_PY_END", 10000),
      at("AccumulatedDepreciationImpairmentPropertyPlantEquipment", "PLANT_PY_END", 4000),
      at("DisposalsPropertyPlantEquipment", "PLANT_CY", 10000),
      at("DisposalsDecreaseInDepreciationImpairmentPropertyPlantEquipment", "PLANT_CY", 4000),
      at("FixedAssets", "PY_END", 6000),
      at("FixedAssets", "CY_END", 0),
      at("CashBankOnHand", "PY_END", 4000),
      at("CashBankOnHand", "CY_END", cash),
      at("CurrentAssets", "PY_END", 4000),
      at("CurrentAssets", "CY_END", cash),
      at("TradeCreditorsTradePayables", "PY_END", 1000),
      at("TradeCreditorsTradePayables", "CY_END", 1000),
      at("NetCurrentAssetsLiabilities", "PY_END", 3000),
      at("NetCurrentAssetsLiabilities", "CY_END", cash - 1000),
      at("TotalAssetsLessCurrentLiabilities", "PY_END", 9000),
      at("TotalAssetsLessCurrentLiabilities", "CY_END", cash - 1000),
      at("NetAssetsLiabilities", "PY_END", 9000),
      at("NetAssetsLiabilities", "CY_END", cash - 1000),
      at("Equity", "SHARE_PY_END", 100),
      at("Equity", "SHARE_CY_END", 100),
      at("Equity", "RETAINED_PY_END", 8900),
      at("Equity", "RETAINED_CY_END", 8900 + profitBeforeTax),
      at("Equity", "PY_END", 9000),
      at("Equity", "CY_END", cash - 1000),
      at("TurnoverRevenue", "PY", 10000),
      at("TurnoverRevenue", "CY", 20000),
      at("CostSales", "PY", 4000),
      at("CostSales", "CY", 8000),
      at("GrossProfitLoss", "PY", 6000),
      at("GrossProfitLoss", "CY", 12000),
      at("AdministrativeExpenses", "PY", 2000),
      at("AdministrativeExpenses", "CY", administrativeExpenses),
      at("OperatingProfitLoss", "PY", 4000),
      at("OperatingProfitLoss", "CY", profitBeforeTax),
      at("ProfitLossOnOrdinaryActivitiesBeforeTax", "PY", 4000),
      at("ProfitLossOnOrdinaryActivitiesBeforeTax", "CY", profitBeforeTax),
      at("TaxTaxCreditOnProfitOrLossOnOrdinaryActivities", "PY", 0),
      at("TaxTaxCreditOnProfitOrLossOnOrdinaryActivities", "CY", 0),
      at("ProfitLoss", "PY", 4000),
      at("ProfitLoss", "CY", profitBeforeTax),
      at("GainLossOnDisposalsPropertyPlantEquipment", "CY", Math.abs(gain), sign(gain)),
    ].join("");
    const bytes = ixbrlDocument({ contexts, body });
    return { source: await readBookSource(new TextEncoder().encode(bytes), "x"), profitBeforeTax };
  }

  const saleLines = (source) => source.lines.filter((line) => line.documentReference === "IXBRL-DisposalsPropertyPlantEquipment");
  const expenseLine = (source) => source.lines.find((line) => line.documentReference === "IXBRL-AdministrativeExpenses");

  it("posts a disposal with a gain as a sale at the net book value plus the gain, and takes the gain out of the expenses", async () => {
    const { source, profitBeforeTax } = await sourceWithGain(500);
    expect(saleLines(source)).toHaveLength(1);
    expect(saleLines(source)[0]).toMatchObject({ sourceJournalID: "sales", accountMainID: "fixed-asset-sales", amount: 6500 });
    expect(expenseLine(source)).toMatchObject({
      sourceJournalID: "purchases",
      accountMainID: "telephone-postage-and-stationery",
      amount: 5000,
    });
    expect(source.book.fixedAssets).toEqual([
      expect.objectContaining({
        class: "plantMachinery",
        cost: 10000,
        accumulatedDepreciation: 4000,
        depreciationRate: 0,
        taxWrittenDownValue: 6000,
      }),
    ]);
    const results = await resultsOf(source.book, source.lines);
    closeTo(results.PubBalSht.F6, 0);
    closeTo(results["PubP&L"].F49, profitBeforeTax);
    expect(source.differences.filter((text) => /dispos|fall by/.test(text))).toEqual([]);
  });

  it("posts a disposal with a loss as a sale at the net book value less the loss, and puts the loss back in the expenses", async () => {
    const { source, profitBeforeTax } = await sourceWithGain(-1000);
    expect(saleLines(source)).toHaveLength(1);
    expect(saleLines(source)[0]).toMatchObject({ sourceJournalID: "sales", accountMainID: "fixed-asset-sales", amount: 5000 });
    expect(expenseLine(source)).toMatchObject({
      sourceJournalID: "purchases",
      accountMainID: "telephone-postage-and-stationery",
      amount: 5000,
    });
    const results = await resultsOf(source.book, source.lines);
    closeTo(results.PubBalSht.F6, 0);
    closeTo(results["PubP&L"].F49, profitBeforeTax);
    expect(source.differences.filter((text) => /dispos|fall by/.test(text))).toEqual([]);
  });
});

describe("every filed balance sheet line, read back from the summary books", () => {
  // Each line of the published balance sheet the book reproduces, by the figure name the mapping reads.
  const BOOK_LINES = {
    fixedAssets: (sheet) => sheet.F6,
    stocks: (sheet) => sheet.E10,
    debtors: (sheet) => sheet.E11,
    cashAtBank: (sheet) => sheet.E12,
    currentAssets: (sheet) => sheet.E13,
    corporationTax: (sheet) => sheet.E17,
    creditorsWithinOneYear: (sheet) => sheet.E20,
    netCurrentAssets: (sheet) => sheet.F22,
    totalAssetsLessCurrentLiabilities: (sheet) => sheet.F26,
    creditorsAfterOneYear: (sheet) => sheet.F31,
    netAssets: (sheet) => sheet.F33,
    calledUpShareCapital: (sheet) => sheet.F36,
    profitAndLossAccount: (sheet) => sheet.F39 - sheet.F36,
    capitalAndReserves: (sheet) => sheet.F39,
  };
  // The mapping posts these to trade debtors, trade creditors or long term creditors, so the book states each only inside its debtors or creditors total.
  const IN_A_TOTAL = [
    "prepaymentsAccruedIncome",
    "calledUpShareCapitalNotPaid",
    "accrualsDeferredIncome",
    "tradeCreditors",
    "otherCreditors",
    "taxationSocialSecurity",
    "accruals",
    "bankLoansOverdrafts",
    "bankLoansAfterOneYear",
    "provisionsForLiabilities",
  ];

  function mismatches(filed, sheet) {
    const found = [];
    for (const [line, value] of Object.entries(filed)) {
      if (IN_A_TOTAL.includes(line)) continue;
      if (!BOOK_LINES[line]) found.push(`${line}: no line in the book`);
      else if (!(Math.abs(BOOK_LINES[line](sheet) - value) < 0.01)) found.push(`${line}: filed ${value}, book ${BOOK_LINES[line](sheet)}`);
    }
    return found;
  }

  async function expectFiledLines(bytes) {
    const source = await readBookSource(bytes, "x");
    for (const [label, filed, book, lines] of [
      ["current year", source.accounts.balanceSheet.currentYear, source.book, source.lines],
      ["prior year", source.accounts.balanceSheet.priorYear, source.comparative.book, source.comparative.lines],
    ]) {
      const sheet = (await resultsOf(book, lines)).PubBalSht;
      expect(mismatches(filed, sheet), label).toEqual([]);
    }
  }

  // builder-small.xhtml is left out because its reserves move by more than its profit, and
  // adp-small-full.xhtml because it states no Corporation Tax; their tests name those differences.
  it.each([
    "diya-2025-accounts.xhtml",
    "adp-micro.xhtml",
    "adp-dormant.xhtml",
    "adp-small-filleted.xhtml",
    "adp-small-format2.xhtml",
    "builder-micro.xhtml",
    "builder-micro-dormant.xhtml",
    "builder-small-consistent.xhtml",
    "builder-small-filleted.xhtml",
    "builder-small-bank-lines.xhtml",
  ])("%s", async (name) => {
    await expectFiledLines(fixture(name));
  });

  it("a Format 2 file with stock, a change in stocks and interest payable", async () => {
    const bytes = new TextEncoder().encode(
      ixbrlDocument({
        contexts: [
          context("CY", { start: "2024-04-01", end: "2025-03-31" }),
          context("PY", { start: "2023-04-01", end: "2024-03-31" }),
          context("CY_END", { instant: "2025-03-31" }),
          context("PY_END", { instant: "2024-03-31" }),
        ].join(""),
        hidden: "",
        body: [
          words("uk-bus:StartDateForPeriodCoveredByReport", "CY_END", "2024-04-01"),
          words("uk-bus:EndDateForPeriodCoveredByReport", "CY_END", "2025-03-31"),
          money("core:FixedAssets", "CY_END", "100"),
          money("core:FixedAssets", "PY_END", "100"),
          money("core:TotalInventories", "CY_END", "50"),
          money("core:TotalInventories", "PY_END", "20"),
          money("core:CashBankOnHand", "CY_END", "700"),
          money("core:CashBankOnHand", "PY_END", "300"),
          money("core:Equity", "CY_END", "850"),
          money("core:Equity", "PY_END", "420"),
          money("core:TurnoverRevenue", "CY", "1,000"),
          money("core:TurnoverRevenue", "PY", "900"),
          money("core:IncreaseDecreaseInStocksInventoriesFinishedGoodsWorkInProgress", "CY", "30"),
          money("core:RawMaterialsConsumablesUsed", "CY", "300"),
          money("core:RawMaterialsConsumablesUsed", "PY", "200"),
          money("core:InterestPayableSimilarChargesFinanceCosts", "CY", "60"),
        ].join(""),
      }),
    );
    await expectFiledLines(bytes);
  });
});

describe("a year's additions depreciated faster than the plant rate", () => {
  const PPE = "core:PropertyPlantEquipmentClassesDimension";
  // A filleted file whose company buys 1,200 of computers in its first year with fixed assets and
  // depreciates them by 400, so the balance sheet carries them at 800.
  const bytes = new TextEncoder().encode(
    ixbrlDocument({
      contexts: [
        context("CY", { start: "2024-04-01", end: "2025-03-31" }),
        context("PY", { start: "2023-04-01", end: "2024-03-31" }),
        context("CY_END", { instant: "2025-03-31" }),
        context("PY_END", { instant: "2024-03-31" }),
        context("COMP_CY", { start: "2024-04-01", end: "2025-03-31", members: [[PPE, "core:ComputerEquipment"]] }),
        context("COMP_CY_END", { instant: "2025-03-31", members: [[PPE, "core:ComputerEquipment"]] }),
      ].join(""),
      body: [
        words("uk-bus:StartDateForPeriodCoveredByReport", "CY_END", "2024-04-01"),
        words("uk-bus:EndDateForPeriodCoveredByReport", "CY_END", "2025-03-31"),
        money("core:PropertyPlantEquipmentGrossCost", "COMP_CY_END", "1,200"),
        money("core:AdditionsOtherThanThroughBusinessCombinationsPropertyPlantEquipment", "COMP_CY", "1,200"),
        money("core:IncreaseFromDepreciationChargeForYearPropertyPlantEquipment", "COMP_CY", "400"),
        money("core:AccumulatedDepreciationImpairmentPropertyPlantEquipment", "COMP_CY_END", "400"),
        money("core:FixedAssets", "CY_END", "800"),
        money("core:FixedAssets", "PY_END", "0"),
        money("core:CashBankOnHand", "CY_END", "1,500"),
        money("core:CashBankOnHand", "PY_END", "1,000"),
        money("core:CurrentAssets", "CY_END", "1,500"),
        money("core:CurrentAssets", "PY_END", "1,000"),
        money("core:Equity", "CY_END", "2,300"),
        money("core:Equity", "PY_END", "1,000"),
      ].join(""),
    }),
  );

  it("gives back the filed fixed assets and cash, the additions bought as computers at the note's rate", async () => {
    const source = await readBookSource(bytes, "x");
    const sheet = (await resultsOf(source.book, source.lines)).PubBalSht;
    expect(Math.abs(sheet.F6 - 800)).toBeLessThan(0.01);
    expect(Math.abs(sheet.E12 - 1500)).toBeLessThan(0.01);
    expect(Math.abs(sheet.F39 - 2300)).toBeLessThan(0.01);
    expect(source.differences).toEqual([]);
    expect(source.book.fixedAssets).toEqual([
      expect.objectContaining({ assetID: "FA-IXBRL-computerEquipment-additions", class: "computerTechnology", cost: 1200 }),
    ]);
  });

  it("depreciates a purchase at its register entry's own class and rate, and one whose entry states no rate on the plant rows at the plant rate", async () => {
    const source = await readBookSource(bytes, "x");
    const rated = (await resultsOf(source.book, source.lines)).PubNotes;
    expect(rated.E15).toBeCloseTo(400, 1);
    expect(rated.C15).toBeCloseTo(0, 2);
    const unrated = structuredClone(source.book);
    delete unrated.fixedAssets[0].depreciationRate;
    const plant = (await resultsOf(unrated, source.lines)).PubNotes;
    expect(plant.E15).toBeCloseTo(0, 2);
    expect(plant.C15).toBeCloseTo(120, 2);
  });
});

describe("a fixed asset note that opens above the prior-year balance sheet", () => {
  const PPE = "core:PropertyPlantEquipmentClassesDimension";
  // The note opens with plant at 2,000 cost and 700 depreciation, 1,300 net, and the prior-year
  // balance sheet states fixed assets of 1,000. The note's closing 1,170 is the balance sheet's.
  const bytes = new TextEncoder().encode(
    ixbrlDocument({
      contexts: [
        context("CY", { start: "2024-04-01", end: "2025-03-31" }),
        context("PY", { start: "2023-04-01", end: "2024-03-31" }),
        context("CY_END", { instant: "2025-03-31" }),
        context("PY_END", { instant: "2024-03-31" }),
        context("PLANT_CY", { start: "2024-04-01", end: "2025-03-31", members: [[PPE, "core:PlantMachinery"]] }),
        context("PLANT_CY_END", { instant: "2025-03-31", members: [[PPE, "core:PlantMachinery"]] }),
        context("PLANT_PY_END", { instant: "2024-03-31", members: [[PPE, "core:PlantMachinery"]] }),
      ].join(""),
      body: [
        words("uk-bus:StartDateForPeriodCoveredByReport", "CY_END", "2024-04-01"),
        words("uk-bus:EndDateForPeriodCoveredByReport", "CY_END", "2025-03-31"),
        money("core:PropertyPlantEquipmentGrossCost", "PLANT_PY_END", "2,000"),
        money("core:PropertyPlantEquipmentGrossCost", "PLANT_CY_END", "2,000"),
        money("core:AccumulatedDepreciationImpairmentPropertyPlantEquipment", "PLANT_PY_END", "700"),
        money("core:AccumulatedDepreciationImpairmentPropertyPlantEquipment", "PLANT_CY_END", "830"),
        money("core:IncreaseFromDepreciationChargeForYearPropertyPlantEquipment", "PLANT_CY", "130"),
        money("core:FixedAssets", "CY_END", "1,170"),
        money("core:FixedAssets", "PY_END", "1,000"),
        money("core:CashBankOnHand", "CY_END", "800"),
        money("core:CashBankOnHand", "PY_END", "500"),
        money("core:CurrentAssets", "CY_END", "800"),
        money("core:CurrentAssets", "PY_END", "500"),
        money("core:Equity", "CY_END", "1,970"),
        money("core:Equity", "PY_END", "1,500"),
      ].join(""),
    }),
  );

  it("keeps the note's figures and balances the opening journal with a line that states the gap and both figures", async () => {
    const source = await readBookSource(bytes, "x");
    const opening = source.lines.filter((line) => line.documentReference === "OB-001");
    const side = (code) => opening.filter((line) => line.debitCreditCode === code).reduce((total, line) => total + line.amount, 0);
    expect(Math.abs(side("D") - side("C"))).toBeLessThan(0.01);
    expect(opening).toContainEqual(
      expect.objectContaining({
        accountMainID: "retained-earnings",
        debitCreditCode: "C",
        amount: 300,
        lineItemComment: expect.stringMatching(/1300.*1000/),
      }),
    );
    expect(source.book.fixedAssets).toEqual([
      expect.objectContaining({ assetID: "FA-IXBRL-plantMachinery", cost: 2000, accumulatedDepreciation: 700 }),
    ]);
    expect(source.differences.join(" ")).toMatch(/net book value of 1300 .* fixed assets of 1000/);
    const sheet = (await resultsOf(source.book, source.lines)).PubBalSht;
    expect(Math.abs(sheet.F6 - 1170)).toBeLessThan(0.01);
    expect(Math.abs(sheet.E12 - 800)).toBeLessThan(0.01);
    expect(Math.abs(sheet.F39 - 1970)).toBeLessThan(0.01);
  });
});

describe("a micro-entity file with the headings outside the totals", () => {
  const MATURITY = "core:MaturitiesOrExpirationPeriodsDimension";
  // Called up share capital not paid 50 and 40, prepayments 200 and 120, accruals and deferred income
  // 150 and 90, beside fixed assets, current assets and creditors within one year.
  const bytes = new TextEncoder().encode(
    ixbrlDocument({
      contexts: [
        context("CY", { start: "2024-04-01", end: "2025-03-31" }),
        context("PY", { start: "2023-04-01", end: "2024-03-31" }),
        context("CY_END", { instant: "2025-03-31" }),
        context("PY_END", { instant: "2024-03-31" }),
        context("WITHIN_CY", { instant: "2025-03-31", members: [[MATURITY, "core:WithinOneYear"]] }),
        context("WITHIN_PY", { instant: "2024-03-31", members: [[MATURITY, "core:WithinOneYear"]] }),
        context("STANDARDS", {
          start: "2024-04-01",
          end: "2025-03-31",
          members: [["uk-bus:AccountingStandardsDimension", "uk-bus:Micro-entities"]],
        }),
      ].join(""),
      hidden: words("uk-bus:AccountingStandardsApplied", "STANDARDS", "", 'format="ixt2:nocontent"'),
      body: [
        words("uk-bus:StartDateForPeriodCoveredByReport", "CY_END", "2024-04-01"),
        words("uk-bus:EndDateForPeriodCoveredByReport", "CY_END", "2025-03-31"),
        money("core:CalledUpShareCapitalNotPaidNotExpressedAsCurrentAsset", "CY_END", "50"),
        money("core:CalledUpShareCapitalNotPaidNotExpressedAsCurrentAsset", "PY_END", "40"),
        money("core:FixedAssets", "CY_END", "800"),
        money("core:FixedAssets", "PY_END", "800"),
        money("core:CurrentAssets", "CY_END", "6,000"),
        money("core:CurrentAssets", "PY_END", "3,000"),
        money("core:PrepaymentsAccruedIncomeNotExpressedWithinCurrentAssetSubtotal", "CY_END", "200"),
        money("core:PrepaymentsAccruedIncomeNotExpressedWithinCurrentAssetSubtotal", "PY_END", "120"),
        money("core:Creditors", "WITHIN_CY", "1,968"),
        money("core:Creditors", "WITHIN_PY", "1,500"),
        money("core:NetCurrentAssetsLiabilities", "CY_END", "4,232"),
        money("core:NetCurrentAssetsLiabilities", "PY_END", "1,620"),
        money("core:TotalAssetsLessCurrentLiabilities", "CY_END", "5,082"),
        money("core:TotalAssetsLessCurrentLiabilities", "PY_END", "2,460"),
        money("core:AccruedLiabilitiesNotExpressedWithinCreditorsSubtotal", "CY_END", "150"),
        money("core:AccruedLiabilitiesNotExpressedWithinCreditorsSubtotal", "PY_END", "90"),
        money("core:NetAssetsLiabilities", "CY_END", "4,932"),
        money("core:NetAssetsLiabilities", "PY_END", "2,370"),
        money("core:Equity", "CY_END", "4,932"),
        money("core:Equity", "PY_END", "2,370"),
      ].join(""),
    }),
  );

  it("posts the headings as a debtor and a trade creditor, so each year's book has the file's net assets", async () => {
    const source = await readBookSource(bytes, "x");
    for (const [book, lines, netAssets] of [
      [source.book, source.lines, 4932],
      [source.comparative.book, source.comparative.lines, 2370],
    ]) {
      const sheet = (await resultsOf(book, lines)).PubBalSht;
      expect(Math.abs(sheet.F33 - netAssets)).toBeLessThan(0.01);
      expect(Math.abs(sheet.F39 - netAssets)).toBeLessThan(0.01);
    }
    const opening = source.lines.filter((line) => line.documentReference === "OB-001");
    expect(opening).toContainEqual(expect.objectContaining({ accountMainID: "trade-debtors", debitCreditCode: "D", amount: 160 }));
    expect(opening).toContainEqual(expect.objectContaining({ accountMainID: "current-account", debitCreditCode: "D", amount: 3000 }));
    expect(opening).toContainEqual(expect.objectContaining({ accountMainID: "trade-creditors", debitCreditCode: "C", amount: 1590 }));
    expect(source.differences.join(" ")).not.toMatch(/net assets/);
  });
});

describe("a file with provisions for liabilities", () => {
  const MATURITY = "core:MaturitiesOrExpirationPeriodsDimension";
  const bytes = new TextEncoder().encode(
    ixbrlDocument({
      contexts: [
        context("CY", { start: "2024-04-01", end: "2025-03-31" }),
        context("PY", { start: "2023-04-01", end: "2024-03-31" }),
        context("CY_END", { instant: "2025-03-31" }),
        context("PY_END", { instant: "2024-03-31" }),
        context("AFTER_CY", { instant: "2025-03-31", members: [[MATURITY, "core:AfterOneYear"]] }),
        context("AFTER_PY", { instant: "2024-03-31", members: [[MATURITY, "core:AfterOneYear"]] }),
      ].join(""),
      body: [
        words("uk-bus:StartDateForPeriodCoveredByReport", "CY_END", "2024-04-01"),
        words("uk-bus:EndDateForPeriodCoveredByReport", "CY_END", "2025-03-31"),
        money("core:CashBankOnHand", "CY_END", "5,000"),
        money("core:CashBankOnHand", "PY_END", "4,000"),
        money("core:CurrentAssets", "CY_END", "5,000"),
        money("core:CurrentAssets", "PY_END", "4,000"),
        money("core:Creditors", "AFTER_CY", "1,700"),
        money("core:Creditors", "AFTER_PY", "1,500"),
        money("core:ProvisionsForLiabilitiesBalanceSheetSubtotal", "CY_END", "300"),
        money("core:ProvisionsForLiabilitiesBalanceSheetSubtotal", "PY_END", "200"),
        money("core:NetAssetsLiabilities", "CY_END", "3,000"),
        money("core:NetAssetsLiabilities", "PY_END", "2,300"),
        money("core:Equity", "CY_END", "3,000"),
        money("core:Equity", "PY_END", "2,300"),
      ].join(""),
    }),
  );

  it("posts the provisions to the provisions and the creditors after one year apart, so each year's book has the file's net assets", async () => {
    const source = await readBookSource(bytes, "x");
    expect(source.accounts.balanceSheet.currentYear).toMatchObject({ creditorsAfterOneYear: 1700, provisionsForLiabilities: 300 });
    for (const [book, lines, afterOneYear, provisions, netAssets] of [
      [source.book, source.lines, 1700, 300, 3000],
      [source.comparative.book, source.comparative.lines, 1500, 200, 2300],
    ]) {
      const sheet = (await resultsOf(book, lines)).PubBalSht;
      expect(Math.abs(sheet.F31 - afterOneYear)).toBeLessThan(0.01);
      expect(Math.abs(sheet.F27 - provisions)).toBeLessThan(0.01);
      expect(Math.abs(sheet.F33 - netAssets)).toBeLessThan(0.01);
    }
    const opening = source.lines.filter((line) => line.documentReference === "OB-001");
    expect(opening).toContainEqual(
      expect.objectContaining({ accountMainID: "provisions-for-liabilities", debitCreditCode: "C", amount: 200 }),
    );
    expect(opening).toContainEqual(expect.objectContaining({ accountMainID: "long-term-creditors", debitCreditCode: "C", amount: 1500 }));
    const made = source.lines.filter((line) => line.documentReference === "IXBRL-ProvisionsForLiabilitiesBalanceSheetSubtotal");
    expect(made).toEqual([
      expect.objectContaining({ accountMainID: "trade-creditors", debitCreditCode: "D", amount: 100 }),
      expect.objectContaining({ accountMainID: "provisions-for-liabilities", debitCreditCode: "C", amount: 100 }),
    ]);
  });
});

describe("a micro-entity file with a provision and no creditors after one year", () => {
  const bytes = new TextEncoder().encode(
    ixbrlDocument({
      contexts: [
        context("CY", { start: "2024-04-01", end: "2025-03-31" }),
        context("PY", { start: "2023-04-01", end: "2024-03-31" }),
        context("CY_END", { instant: "2025-03-31" }),
        context("PY_END", { instant: "2024-03-31" }),
        context("STANDARDS", {
          start: "2024-04-01",
          end: "2025-03-31",
          members: [["uk-bus:AccountingStandardsDimension", "uk-bus:Micro-entities"]],
        }),
      ].join(""),
      hidden: words("uk-bus:AccountingStandardsApplied", "STANDARDS", "", 'format="ixt2:nocontent"'),
      body: [
        words("uk-bus:StartDateForPeriodCoveredByReport", "CY_END", "2024-04-01"),
        words("uk-bus:EndDateForPeriodCoveredByReport", "CY_END", "2025-03-31"),
        money("core:CurrentAssets", "CY_END", "4,000"),
        money("core:CurrentAssets", "PY_END", "3,000"),
        money("core:ProvisionsForLiabilitiesBalanceSheetSubtotal", "CY_END", "300"),
        money("core:ProvisionsForLiabilitiesBalanceSheetSubtotal", "PY_END", "300"),
        money("core:NetAssetsLiabilities", "CY_END", "3,700"),
        money("core:NetAssetsLiabilities", "PY_END", "2,700"),
        money("core:Equity", "CY_END", "3,700"),
        money("core:Equity", "PY_END", "2,700"),
      ].join(""),
    }),
  );

  it("derives provisions of 300 and no creditors after one year in each year's book", async () => {
    const source = await readBookSource(bytes, "x");
    for (const [book, lines, netAssets] of [
      [source.book, source.lines, 3700],
      [source.comparative.book, source.comparative.lines, 2700],
    ]) {
      const { frs105 } = accountsFacts(await resultsOf(book, lines));
      expect(frs105.provisionsForLiabilities.value).toBeCloseTo(300, 2);
      expect(frs105.creditorsAfterOneYear.value).toBeCloseTo(0, 2);
      expect(frs105.capitalAndReserves.value).toBeCloseTo(netAssets, 2);
    }
  });
});

describe("a plain XBRL instance", () => {
  const instance = xbrlInstance(
    `<uk-bus:UKCompaniesHouseRegisteredNumber contextRef="CY">12345678</uk-bus:UKCompaniesHouseRegisteredNumber>
<uk-bus:EntityCurrentLegalOrRegisteredName contextRef="CY">Instance Ltd</uk-bus:EntityCurrentLegalOrRegisteredName>
<uk-bus:StartDateForPeriodCoveredByReport contextRef="CY_END">2024-04-01</uk-bus:StartDateForPeriodCoveredByReport>
<uk-bus:EndDateForPeriodCoveredByReport contextRef="CY_END">2025-03-31</uk-bus:EndDateForPeriodCoveredByReport>
<core:FixedAssets contextRef="CY_END" unitRef="GBP" decimals="0">1000</core:FixedAssets>
<core:FixedAssets contextRef="PY_END" unitRef="GBP" decimals="0">900</core:FixedAssets>
<core:CurrentAssets contextRef="CY_END" unitRef="GBP" decimals="0">3000</core:CurrentAssets>
<core:CurrentAssets contextRef="PY_END" unitRef="GBP" decimals="0">2000</core:CurrentAssets>
<core:Equity contextRef="CY_END" unitRef="GBP" decimals="0">4000</core:Equity>
<core:Equity contextRef="PY_END" unitRef="GBP" decimals="0">2900</core:Equity>`,
  );

  it("is sniffed as xbrl and reads as a Company book", async () => {
    const bytes = new TextEncoder().encode(instance);
    expect(await detectBookSource(bytes, "accounts.xml")).toBe("xbrl");
    const source = await readBookSource(bytes, "accounts.xml");
    expect(source.kind).toBe("xbrl");
    expect(source.product).toBe("ltd");
    expect(source.accounts.company).toEqual({ number: "12345678", name: "Instance Ltd" });
    expectTotals(totals(await resultsOf(source.book, source.lines)), { fixedAssets: 1000, currentAssets: 3000, netAssets: 4000 });
  });
});

describe("the other kinds are unchanged", () => {
  it("still refuses a file that is none of the kinds", async () => {
    await expect(readBookSource(new TextEncoder().encode("not a book"), "notes.txt")).rejects.toThrow(UnknownBookSourceError);
    expect(await detectBookSource(new TextEncoder().encode("<html><body/></html>"), "page.html")).toBe("unknown");
  });

  it("names iXBRL accounts among the kinds it reads", async () => {
    await expect(readBookSource(new TextEncoder().encode("nothing"), "x")).rejects.toThrow(/iXBRL accounts file/);
  });

  it("refuses an iXBRL file it cannot read with a message a customer reads", async () => {
    await expect(readBookSource(fixture("doctored-unknown-format.xhtml"), "x")).rejects.toThrow(/ixt2:numfoo/);
    await expect(readBookSource(fixture("doctored-unbalanced.xhtml"), "x", { expect: { companyNumber: "06846849" } })).rejects.toThrow(
      /does not balance|net current assets/,
    );
  });
});

describe("a year diya-gl has no tax tables for", () => {
  it("refuses with a message that names the year", async () => {
    const contexts = [context("CY_END", { instant: "2041-03-31" }), context("PY_END", { instant: "2040-03-31" })].join("");
    const body = [
      words("uk-bus:StartDateForPeriodCoveredByReport", "CY_END", "2040-04-01"),
      words("uk-bus:EndDateForPeriodCoveredByReport", "CY_END", "2041-03-31"),
      money("core:FixedAssets", "CY_END", "100"),
      money("core:FixedAssets", "PY_END", "100"),
      money("core:Equity", "CY_END", "100"),
      money("core:Equity", "PY_END", "100"),
    ].join("");
    await expect(readBookSource(new TextEncoder().encode(ixbrlDocument({ contexts, body })), "x")).rejects.toThrow(
      /no tax tables for the year ending 2041-03-31/,
    );
  });
});

describe("readBookSource on the FRS 105 filing tool's accounts from the register", () => {
  it("keeps the net assets the document states, with the accruals and deferred income taken off once, in both years", async () => {
    const source = await readBookSource(fixture("register/register-micro-entity-filing-tool-both-years.xhtml"), "x");
    expectTotals(totals(await resultsOf(source.book, source.lines)), { fixedAssets: 29615, netAssets: 8606, capitalAndReserves: 8606 });
    expectTotals(totals(await resultsOf(source.comparative.book, source.comparative.lines)), {
      fixedAssets: 34841,
      netAssets: 13871,
      capitalAndReserves: 13871,
    });
  });
});

describe("readBookSource on register accounts whose creditors total is above the lines they tag", () => {
  // IRIS: the 2024 creditors of 313,304 hold trade creditors 104,422, corporation tax 676, other taxes
  // 1,314, other creditors 160 and accruals 3,325, and directors' current accounts of 203,407 that carry
  // no tag. Less the corporation tax, 312,628 is the opening trade creditor.
  it("posts IRIS's untagged directors' current accounts as a trade creditor, and keeps its net assets in both years", async () => {
    const source = await readBookSource(fixture("register/register-small-company-filleted-iris-both-years.xhtml"), "x");
    expectTotals(totals(await resultsOf(source.book, source.lines)), {
      fixedAssets: 4834,
      currentAssets: 304337,
      creditorsWithinOneYear: 188412,
      netAssets: 120759,
      capitalAndReserves: 120759,
    });
    expectTotals(totals(await resultsOf(source.comparative.book, source.comparative.lines)), {
      fixedAssets: 6445,
      currentAssets: 442560,
      creditorsWithinOneYear: 313304,
      netAssets: 135701,
      capitalAndReserves: 135701,
    });
    const opening = source.lines.filter((line) => line.documentReference === "OB-001");
    expect(opening).toContainEqual(expect.objectContaining({ accountMainID: "trade-creditors", debitCreditCode: "C", amount: 312628 }));
    expect(opening).toContainEqual(
      expect.objectContaining({ accountMainID: "corporation-tax-liability", debitCreditCode: "C", amount: 676 }),
    );
  });

  // Acorah: the 2025 creditors of 11,293 hold trade creditors 576, taxation and social security 0 and
  // other creditors of 10,717 that carry no tag, all of it the opening trade creditor.
  it("posts Acorah's untagged other creditors as a trade creditor, and keeps its net liabilities in both years", async () => {
    const source = await readBookSource(fixture("register/register-small-company-filleted-acorah-both-years.xhtml"), "x");
    expectTotals(totals(await resultsOf(source.book, source.lines)), {
      currentAssets: 4850,
      creditorsWithinOneYear: 13859,
      netAssets: -9009,
      capitalAndReserves: -9009,
    });
    expectTotals(totals(await resultsOf(source.comparative.book, source.comparative.lines)), {
      currentAssets: 7197,
      creditorsWithinOneYear: 11293,
      netAssets: -4096,
      capitalAndReserves: -4096,
    });
    const opening = source.lines.filter((line) => line.documentReference === "OB-001");
    expect(opening).toContainEqual(expect.objectContaining({ accountMainID: "trade-creditors", debitCreditCode: "C", amount: 11293 }));
  });
});

describe("readBookSource on Digita's first accounts from the register", () => {
  // 40,948 total assets less current liabilities, less creditors after one year of 17,087 and the
  // accruals and deferred income of 1,200, give the stated net assets of 22,661.
  it("keeps the net assets the document states, with the accruals it tags with a minus sign taken off", async () => {
    const source = await readBookSource(fixture("register/register-micro-entity-filleted-digita-current-year-only.xhtml"), "x", {
      expect: { companyNumber: "99000003", firstAccounts: true },
    });
    expectTotals(totals(await resultsOf(source.book, source.lines)), {
      fixedAssets: 28562,
      currentAssets: 38642,
      netAssets: 22661,
      capitalAndReserves: 22661,
    });
    expect(source.accounts.notes.join(" ")).toMatch(/accrualsDeferredIncome is tagged as -1200/);
  });
});

describe("readBookSource on accounts whose taxation and social security include the corporation tax", () => {
  it("states the corporation tax once, so the book keeps the creditors and net assets the document states", async () => {
    const text = fixture("builder-small-bank-lines.xhtml").toString("utf-8");
    const asTotal = text.replace(/(name="core:TaxationSocialSecurityPayable" contextRef="e2026-within-one-year"[^>]*>)200</, "$11,700<");
    expect(asTotal).not.toBe(text);
    const source = await readBookSource(new TextEncoder().encode(asTotal), "x");
    expectTotals(totals(await resultsOf(source.book, source.lines)), {
      currentAssets: 5000,
      creditorsWithinOneYear: 3700,
      creditorsAfterOneYear: 2000,
      netAssets: 9300,
      capitalAndReserves: 9300,
    });
  });
});
