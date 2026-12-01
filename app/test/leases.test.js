// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// leases.test.js — a finance lease is an asset and a liability. BrickWork
// Pro Ltd leases an excavator for three years from 1 July 2025 (36 monthly
// payments of £500 in arrears at 6% a year, £300 of arrangement costs): the
// liability is the payments' present value (FRS 105 15.10 and 15.11, FRS 102
// 20.49), each month's interest is the constant rate on it (15.12, 20.63),
// the asset is that plus the arrangement costs, depreciated over the lease
// term (15.13, 20.57), and the part of the liability due within one year
// stands apart from the rest. Two years: the year it commences, and the next
// year rolled forward from it.

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";
import { diyaGlToScenario, extractTaxDataFromBook } from "../lib/diya-gl-loader.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { calculateLtdTrialBalance } from "../lib/calculators/ltd.js";
import { accountsFacts } from "../lib/accounts-facts.js";
import { trialBalance } from "../lib/book-queries.js";
import { yearEndPostings } from "../lib/posting-rules.js";
import { runBookChecks } from "../lib/book-checks.js";
import { rollForward, rollForwardChecks } from "../lib/diya-gl-roll-forward.js";
import { validateBook, validateLines } from "../lib/diya-gl-schema.js";
import { savePackageZip } from "../lib/product-workbook.js";
import { readBookSource } from "../lib/diya-gl-interchange.js";
import { PRODUCTS } from "../lib/products.js";
import { createMethods } from "../lib/mcp/server.js";
import { checkCompliance } from "../products/ltd.js";
import { calculateExpectedTax } from "../lib/tax/income-tax.js";
import { leaseBook, rentalLine, LEASE } from "./fixtures/lease-book.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const rateData = parseTOML(readFileSync(resolve(ROOT, "app", "data", "ltd-2027.toml"), "utf8"));

function figures(book, lines) {
  const taxData = extractTaxDataFromBook(book, "ltd");
  const scenario = diyaGlToScenario(book, lines, "ltd");
  const results = calculateFromDiyaGl(book, lines, "ltd", taxData, scenario);
  const { trialBalance: tb } = calculateLtdTrialBalance(book, lines, taxData, scenario);
  return { results, tb, taxData, scenario };
}

async function report(book, lines) {
  const response = await createMethods()["tools/call"]({ name: "report", arguments: { book, lines } });
  return response.structuredContent.report;
}

const checkOf = (book, lines, id) => runBookChecks({ book, lines }).results.find((result) => result.id === id);
// The checks whose verdict differs between two books.
function flipped(before, after) {
  const verdicts = (run) => new Map(runBookChecks(run).results.map((result) => [result.id, result.result]));
  const a = verdicts(before);
  const b = verdicts(after);
  return [...a.keys()].filter((id) => a.get(id) !== b.get(id));
}
const withLease = (book, changes) => ({ ...book, leases: [{ ...book.leases[0], ...changes }] });

// The lease worked a month at a time, apart from the closed forms the engine
// and the sheet use: 0.5% a month on the balance, then the £500 payment.
const RATE = 0.06 / 12;
const LIABILITY = Array.from({ length: 36 }, (_, month) => 500 / Math.pow(1 + RATE, month + 1)).reduce((a, b) => a + b, 0);
function balanceAfter(months) {
  let balance = LIABILITY;
  let interest = 0;
  for (let month = 0; month < months; month++) {
    interest += balance * RATE;
    balance = balance * (1 + RATE) - 500;
  }
  return { balance, interest };
}
const COST = Math.round(LIABILITY * 100) / 100 + 300;

const { book, lines } = leaseBook();
const { leases: _leases, ...withoutLease } = book;
const base = figures(
  withoutLease,
  lines.filter((line) => line["diya-gl:leaseID"] === undefined),
);
const year1 = figures(book, lines);

describe("a finance lease in the year it commences", () => {
  const leases = year1.results["Fixedassets.xlsx!Leases"];
  const after9 = balanceAfter(9);
  const after21 = balanceAfter(21);

  it("is a valid book", () => {
    expect(validateBook(book).errors).toEqual([]);
    expect(validateLines(lines, book).errors).toEqual([]);
  });

  it("measures the liability at the present value of the payments, and the asset at that plus the arrangement costs", () => {
    expect(leases.S8).toBeCloseTo(LIABILITY, 2);
    expect(leases.T8).toBeCloseTo(COST, 2);
  });

  it("charges nine months' interest at the constant rate and carries the liability forward less the capital repaid", () => {
    expect(leases.AE19).toBeCloseTo(after9.interest, 1);
    expect(leases.AD19).toBeCloseTo(after9.balance, 1);
    expect(leases.AC19).toBe(4500);
    expect(leases.AG19).toBeCloseTo(after9.balance - after21.balance, 1);
  });

  it("puts the asset on the plant rows, depreciated over the three-year term, with no capital allowance", () => {
    const schedule = year1.results["Fixedassets.xlsx!Schedule"];
    expect(schedule.T1).toBeCloseTo(COST / 3, 2);
    expect(schedule.N1).toBeCloseTo(COST - COST / 3, 2);
    expect(year1.tb.EJ7 - base.tb.EJ7).toBeCloseTo(COST, 2);
    expect(year1.tb.EJ12 - base.tb.EJ12).toBeCloseTo(-COST / 3, 2);
    expect(year1.results.CorporationTax.I15).toBe(base.results.CorporationTax.I15);
    // The leased asset's depreciation is deducted as the accounts charge it.
    expect(year1.results.CorporationTax.I8 ?? 0).toBeCloseTo(base.results.CorporationTax.I8 ?? 0, 6);
    expect(year1.results.CorporationTax.K41).toBeCloseTo(base.results.CorporationTax.K41, 6);
  });

  it("moves the rentals off leasing charges into the liability and the interest, and the current part to 2610", () => {
    expect(year1.tb.EJ79).toBeCloseTo(0, 6);
    expect(year1.tb.EJ82 - base.tb.EJ82).toBeCloseTo(leases.AE19, 6);
    expect(year1.tb.EJ41).toBeCloseTo(-leases.AG19, 6);
    expect(year1.tb.EJ40).toBeCloseTo(-(leases.AD19 - leases.AG19), 6);
    expect(year1.tb.EJ16).toBe(base.tb.EJ16);
    expect(Math.abs(year1.tb.EJ91)).toBeLessThan(0.005);
    const sheet = year1.results.PubBalSht;
    expect(sheet.E19).toBeCloseTo(leases.AG19, 6);
    expect(sheet.E30).toBeCloseTo(leases.AD19 - leases.AG19, 6);
    expect(sheet.F33).toBeCloseTo(sheet.F39, 6);
  });

  it("posts the same figures to the accounts the trial balance builds from", () => {
    const { accounts, totals } = trialBalance(book, lines, { yearEndPostings: yearEndPostings(book, lines, year1.taxData) });
    const balance = (account) => {
      const row = accounts.find((entry) => entry.account === account);
      return row ? row.debit - row.credit : 0;
    };
    expect(balance("2620")).toBeCloseTo(-(leases.AD19 - leases.AG19), 6);
    expect(balance("2610")).toBeCloseTo(-leases.AG19, 6);
    expect(balance("5701")).toBeCloseTo(0, 6);
    expect(Math.abs(totals.debit - totals.credit)).toBeLessThan(0.005);
  });

  it("files the part after one year as finance leases inside the creditors due after more than one year", () => {
    const facts = accountsFacts(year1.results);
    expect(facts.frs102.financeLeasesAfterOneYear).toMatchObject({ concept: "FinanceLeases", member: "AfterOneYear" });
    expect(facts.frs102.financeLeasesAfterOneYear.value).toBeCloseTo(leases.AD19 - leases.AG19, 6);
    expect(facts.frs105.creditorsAfterOneYear.value).toBeCloseTo(leases.AD19 - leases.AG19, 6);
  });

  it("passes the statement ties and the finance lines of the compliance checks", () => {
    const failed = checkCompliance(
      structuredClone(year1.results),
      { ...year1.scenario, ...year1.scenario.expected },
      year1.taxData,
      calculateExpectedTax,
      null,
      { book, lines },
    ).filter((check) => !check.pass && /Statement ties|bank loans|creditors due after/.test(check.name));
    expect(failed.map((check) => check.name)).toEqual([]);
  });

  it("flips the finance line alone when the published figure it reads is corrupted", () => {
    const failures = (results) =>
      checkCompliance(results, { ...year1.scenario, ...year1.scenario.expected }, year1.taxData, calculateExpectedTax, null, {
        book,
        lines,
      })
        .filter((check) => !check.pass)
        .map((check) => check.name);
    const before = failures(structuredClone(year1.results));
    const corrupted = structuredClone(year1.results);
    corrupted.PubBalSht.E19 += 100;
    expect(failures(corrupted).filter((name) => !before.includes(name))).toEqual([
      "Published balance sheet: bank loans, overdrafts and finance leases = overdrawn Trial Balance statement accounts plus finance due within one year",
    ]);
  });

  it("stays an expense when it is an operating lease under FRS 105, or short-term under FRS 102", () => {
    for (const changed of [
      withLease(book, { classification: "operating" }),
      withLease(
        { ...book, entityInformation: { ...book.entityInformation, "diya-gl:accountsFramework": "frs102-section-1a" } },
        {
          exemption: "short-term",
        },
      ),
    ]) {
      const off = figures(changed, lines);
      expect(off.results["Fixedassets.xlsx!Leases"].AD19).toBe(0);
      expect(off.tb.EJ79).toBeCloseTo(4800, 6);
      expect(off.tb.EJ41).toBe(0);
      expect(off.tb.EJ7).toBe(base.tb.EJ7);
    }
  });

  it("goes onto the balance sheet under FRS 102 Section 1A whatever its classification", () => {
    const small = withLease(
      { ...book, entityInformation: { ...book.entityInformation, "diya-gl:accountsFramework": "frs102-section-1a" } },
      { classification: "operating" },
    );
    expect(figures(small, lines).results["Fixedassets.xlsx!Leases"].AD19).toBeCloseTo(leases.AD19, 6);
  });

  it("writes the lease to the package's Leases sheet and reads it back", async () => {
    const { zip, filename } = await savePackageZip(book, lines);
    const source = await readBookSource(zip, filename, { products: PRODUCTS });
    expect(source.book.leases).toEqual([LEASE]);
  }, 60000);
});

describe("the next year of the lease, rolled forward", async () => {
  const leases1 = year1.results["Fixedassets.xlsx!Leases"];
  const rolled = rollForward(book, lines, rateData);
  const monthEnds = Array.from({ length: 12 }, (_, month) => new Date(Date.UTC(2026, 4 + month, 0)).toISOString().slice(0, 10));
  const lines2 = [...rolled.lines, ...monthEnds.map((day, index) => rentalLine(`LSE-2-${index + 1}`, day))];
  const year2 = figures(rolled.book, lines2);
  const leases2 = year2.results["Fixedassets.xlsx!Leases"];
  const after21 = balanceAfter(21);

  it("carries the lease, its asset and its liability on 2620", () => {
    expect(rolled.book.leases).toEqual([LEASE]);
    const asset = rolled.book.fixedAssets.find((entry) => entry.leaseID === LEASE.leaseID);
    expect(asset).toMatchObject({ class: "plantMachinery", leaseID: "LSE-1", taxWrittenDownValue: 0 });
    expect(asset.cost).toBeCloseTo(COST, 2);
    expect(asset.accumulatedDepreciation).toBeCloseTo(COST / 3, 2);
    expect(rolled.book.openingBalances.financeLeaseLiabilities).toBeCloseTo(leases1.AD19, 2);
    expect(validateBook(rolled.book).errors).toEqual([]);
  });

  it("ties the opening figures to the year's closing ones", async () => {
    const checks = rollForwardChecks({
      priorBook: book,
      priorLines: lines,
      priorReport: await report(book, lines),
      rolledBook: rolled.book,
      rolledReport: await report(rolled.book, rolled.lines),
      rolledLines: rolled.lines,
    });
    expect(checks.filter((check) => check.result !== "pass")).toEqual([]);
    expect(checks.find((check) => check.key === "openingJournal.2620")).toMatchObject({ expected: -leases1.AD19, result: "pass" });
  });

  it("charges twelve months' interest on the liability brought forward and depreciates the asset another year", () => {
    expect(leases2.AA19).toBeCloseTo(leases1.AD19, 2);
    expect(leases2.AB19).toBe(0);
    expect(leases2.AC19).toBe(6000);
    expect(leases2.AE19).toBeCloseTo(after21.interest - balanceAfter(9).interest, 1);
    expect(leases2.AD19).toBeCloseTo(after21.balance, 1);
    expect(year2.results["Fixedassets.xlsx!Schedule"].T1).toBeCloseTo(COST / 3, 2);
    expect(year2.tb.EJ41).toBeCloseTo(-leases2.AG19, 6);
    expect(year2.tb.EJ40).toBeCloseTo(-(leases2.AD19 - leases2.AG19), 6);
    expect(Math.abs(year2.tb.EJ91)).toBeLessThan(0.005);
    expect(year2.results.PubBalSht.F33).toBeCloseTo(year2.results.PubBalSht.F39, 6);
  });
});

describe("book-ltd-lease-terms", () => {
  it("passes a lease with its terms, and names one with no payment, term or rate", () => {
    expect(checkOf(book, lines, "book-ltd-lease-terms").result).toBe("pass");
    for (const missing of [{ termMonths: undefined }, { discountRate: undefined }]) {
      const check = checkOf(withLease(book, missing), lines, "book-ltd-lease-terms");
      expect(check.result).toBe("warn");
      expect(check.offenders).toEqual([{ leaseID: "LSE-1", description: "Leased excavator" }]);
    }
    // A missing payment flips this check alone: the payments check skips a
    // lease it cannot measure.
    expect(flipped({ book, lines }, { book: withLease(book, { payment: 0 }), lines })).toEqual(["book-ltd-lease-terms"]);
  });
});

describe("book-ltd-lease-payments-named", () => {
  const unnamed = lines.map(({ "diya-gl:leaseID": leaseID, ...line }) => line);

  it("passes when the year's rentals name the lease, and names the lease when none does", () => {
    expect(checkOf(book, lines, "book-ltd-lease-payments-named").result).toBe("pass");
    const check = checkOf(book, unnamed, "book-ltd-lease-payments-named");
    expect(check.result).toBe("warn");
    expect(check.offenders).toEqual([{ leaseID: "LSE-1", description: "Leased excavator" }]);
    expect(flipped({ book, lines }, { book, lines: unnamed })).toEqual(["book-ltd-lease-payments-named"]);
  });

  it("passes an operating lease under FRS 105, which stays off the balance sheet", () => {
    expect(checkOf(withLease(book, { classification: "operating" }), unnamed, "book-ltd-lease-payments-named").result).toBe("pass");
  });
});
