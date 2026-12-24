// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// derivations-itsa.test.js — deriveItsaQuarterlyUpdate and
// deriveItsaAnnualSubmission over the BrickWork Pro self-employed VAT book:
// the field slots follow the mapping's api.years, a cumulative year answers a
// running total, a field the template cannot source is omitted, an annual
// answer of nil figures comes from a book with nothing to claim, and the
// refusals name what is wrong.

import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { beforeEach, describe, expect, test } from "vitest";

import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { readBookSource } from "../lib/diya-gl-interchange.js";
import { savePackageZip } from "../lib/product-workbook.js";
import { PRODUCTS } from "../lib/products.js";
import {
  annualFieldSlotsForTaxYear,
  deriveItsaAnnualSubmission,
  deriveItsaQuarterlyUpdate,
  quarterlyFieldSlots,
} from "../lib/derivations/itsa.js";

const EXAMPLES_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "examples");
const SE_VAT = resolve(EXAMPLES_DIR, "brickwork-pro", "se-vat");
const SE_NONVAT = resolve(EXAMPLES_DIR, "brickwork-pro", "se-nonvat");
const SE_ADVANCED = resolve(EXAMPLES_DIR, "precision-code-ltd", "advanced");
const LTD = resolve(EXAMPLES_DIR, "precision-code-ltd", "full");

function readPath(target, path) {
  return path.split(".").reduce((node, part) => (node && typeof node === "object" ? node[part] : undefined), target);
}

describe("the field slots", () => {
  test("the quarterly slots carry both fields of a shared box and the one total of expenses", () => {
    const slots = quarterlyFieldSlots();
    expect(slots).toContain("periodIncome.turnover");
    expect(slots).toContain("periodExpenses.advertisingCosts");
    expect(slots).toContain("periodExpenses.businessEntertainmentCosts");
    expect(slots).toContain("periodExpenses.consolidatedExpenses");
    expect(slots).toContain("periodDisallowableExpenses.costOfGoodsDisallowable");
    expect(new Set(slots).size).toBe(slots.length);
  });

  test("the annual slots follow the mapping's api.years by tax year", () => {
    const y2324 = annualFieldSlotsForTaxYear("2023-24");
    const y2425 = annualFieldSlotsForTaxYear("2024-25");
    const y2526 = annualFieldSlotsForTaxYear("2025-26");
    const y2627 = annualFieldSlotsForTaxYear("2026-27");

    expect(y2324).not.toContain("adjustments.transitionProfitAmount");
    expect(y2425).toContain("adjustments.transitionProfitAmount");

    expect(y2425).toContain("allowances.zeroEmissionsGoodsVehicleAllowance");
    expect(y2425).toContain("allowances.electricChargePointAllowance");
    expect(y2526).not.toContain("allowances.zeroEmissionsGoodsVehicleAllowance");
    expect(y2526).not.toContain("allowances.electricChargePointAllowance");

    expect(y2526).toContain("adjustments.overlapReliefUsed");
    expect(y2627).not.toContain("adjustments.overlapReliefUsed");

    expect(y2627).not.toContain("adjustments.adjustmentToProfitsForClass4");
    expect(y2627).not.toContain("allowances.firstYearAllowanceOnPlantAndMachinery");
    expect(y2627).toContain("allowances.annualInvestmentAllowance");
  });

  test("an unknown tax year is refused", () => {
    expect(() => annualFieldSlotsForTaxYear("2019-20")).toThrow(/api.years carries no entry/);
  });
});

describe("deriveItsaQuarterlyUpdate", () => {
  let book;
  let lines;

  beforeEach(() => {
    ({ book, lines } = loadDiyaGlData(SE_VAT));
  });

  test("a cumulative year answers the running total through the period named", async () => {
    const answer = await deriveItsaQuarterlyUpdate(book, lines, { periodEndDate: "2025-10-05" });
    expect(answer.taxYear).toBe("2025-26");
    expect(answer.shape).toBe("cumulative-period-summary");
    expect(answer.quarterlyPeriodType).toBe("standard");
    expect(answer.periods).toHaveLength(1);
    const [period] = answer.periods;
    expect(period.periodDates).toEqual({ periodStartDate: "2025-04-06", periodEndDate: "2025-10-05" });
    expect(period.covers).toEqual(["2025-04-06 to 2025-07-05", "2025-07-06 to 2025-10-05"]);
    expect(period.periodIncome.turnover).toBe(28050 + 27900);
    expect(period.periodExpenses.paymentsToSubcontractors).toBe(9000 + 7500);
    expect(period.periodDisallowableExpenses.depreciationDisallowable).toBe(600);
  });

  test("with no period named every period is answered and the last covers the whole year", async () => {
    const answer = await deriveItsaQuarterlyUpdate(book, lines);
    expect(answer.periods).toHaveLength(4);
    const last = answer.periods[3];
    expect(last.covers).toHaveLength(4);
    expect(last.periodDates.periodStartDate).toBe("2025-04-06");
    expect(last.periodDates.periodEndDate).toBe("2026-04-05");
    const turnoverOfEach = [28050, 27900, 27750, 28800];
    expect(last.periodIncome.turnover).toBe(turnoverOfEach.reduce((a, b) => a + b, 0));
  });

  test("a slot the template cannot source is omitted, never sent as zero", async () => {
    const answer = await deriveItsaQuarterlyUpdate(book, lines, { periodEndDate: "2025-07-05" });
    const [period] = answer.periods;
    expect(period.omitted).toContain("periodDisallowableExpenses.costOfGoodsDisallowable");
    expect(period.omitted).toContain("periodExpenses.consolidatedExpenses");
    expect(period.omitted).toContain("periodExpenses.businessEntertainmentCosts");
    for (const slot of period.omitted) {
      expect(readPath(period, slot)).toBeUndefined();
    }
    for (const slot of answer.fieldSlots) {
      if (!period.omitted.includes(slot)) expect(typeof readPath(period, slot)).toBe("number");
    }
    expect(period.omitted.length + answer.fieldSlots.filter((slot) => readPath(period, slot) !== undefined).length).toBe(
      answer.fieldSlots.length,
    );
  });

  test("a book that asks for one total answers its running total, and omits each single expense", async () => {
    const small = loadDiyaGlData(SE_NONVAT);
    const asking = { ...small.book, tax: { ...small.book.tax, selfEmployment: { consolidatedExpenses: true } } };
    const each = (await deriveItsaQuarterlyUpdate(small.book, small.lines, { periodEndDate: "2025-10-05" })).periods[0];
    const [period] = (await deriveItsaQuarterlyUpdate(asking, small.lines, { periodEndDate: "2025-10-05" })).periods;
    const spent = Object.values(each.periodExpenses).reduce((a, b) => a + b, 0) - each.periodDisallowableExpenses.depreciationDisallowable;
    expect(period.periodExpenses).toEqual({ consolidatedExpenses: Math.round(spent * 100) / 100 });
    expect(period.periodDisallowableExpenses).toBeUndefined();
    expect(period.omitted).toContain("periodExpenses.adminCosts");
    expect(period.omitted).not.toContain("periodExpenses.consolidatedExpenses");
  });

  test("a book that asks for one total with turnover of £112,500 is refused", async () => {
    const asking = { ...book, tax: { ...book.tax, selfEmployment: { consolidatedExpenses: true } } };
    await expect(deriveItsaQuarterlyUpdate(asking, lines)).rejects.toThrow(
      "Your records have turnover of £112,500, and HMRC takes one total of expenses only when turnover is under £90,000.",
    );
  });

  test("a running total carries the part of an expense that is not allowable", async () => {
    const sharing = { ...book, tax: { ...book.tax, selfEmployment: { paymentsToSubcontractors: 0.1 } } };
    const [period] = (await deriveItsaQuarterlyUpdate(sharing, lines, { periodEndDate: "2025-10-05" })).periods;
    expect(period.periodDisallowableExpenses).toEqual({
      paymentsToSubcontractorsDisallowable: (9000 + 7500) / 10,
      depreciationDisallowable: 600,
    });
  });

  test("a dated year answers the period's own figures", async () => {
    const answer = await deriveItsaQuarterlyUpdate(book, lines, { taxYear: "2024-25", periodEndDate: "2025-04-05" });
    expect(answer.taxYear).toBe("2024-25");
    expect(answer.shape).toBe("period-summary");
    const [period] = answer.periods;
    expect(period.covers).toEqual(["2025-01-06 to 2025-04-05"]);
    expect(period.periodDates).toEqual({ periodStartDate: "2025-01-06", periodEndDate: "2025-04-05" });
    expect(typeof period.periodIncome.turnover).toBe("number");
  });

  test("a period end the year does not have is refused, naming the four it has", async () => {
    await expect(deriveItsaQuarterlyUpdate(book, lines, { periodEndDate: "2025-09-30" })).rejects.toThrow(
      /2025-07-05, 2025-10-05, 2026-01-05, 2026-04-05/,
    );
  });

  test("a calendar election moves the period ends", async () => {
    const answer = await deriveItsaQuarterlyUpdate(book, lines, { quarterlyPeriodType: "calendar", periodEndDate: "2025-09-30" });
    expect(answer.periods[0].periodDates.periodEndDate).toBe("2025-09-30");
  });

  test("an unknown period type is refused", async () => {
    await expect(deriveItsaQuarterlyUpdate(book, lines, { quarterlyPeriodType: "monthly" })).rejects.toThrow(
      /must be one of standard, calendar/,
    );
  });

  test("a malformed tax year is refused", async () => {
    await expect(deriveItsaQuarterlyUpdate(book, lines, { taxYear: "2025/26" })).rejects.toThrow(/must look like 2025-26/);
    await expect(deriveItsaQuarterlyUpdate(book, lines, { taxYear: "2025-27" })).rejects.toThrow(/consecutive/);
  });

  test("a company book is refused", async () => {
    const ltd = loadDiyaGlData(LTD);
    await expect(deriveItsaQuarterlyUpdate(ltd.book, ltd.lines)).rejects.toThrow(/"ltd" book/);
  });

  test("no book is refused", async () => {
    await expect(deriveItsaQuarterlyUpdate()).rejects.toThrow(/requires a book and its lines/);
  });
});

describe("deriveItsaAnnualSubmission", () => {
  let book;
  let lines;

  beforeEach(() => {
    ({ book, lines } = loadDiyaGlData(SE_VAT));
  });

  test("answers the year's allowances and adjustments from the book", async () => {
    const answer = await deriveItsaAnnualSubmission(book, lines);
    expect(answer.taxYear).toBe("2025-26");
    expect(answer.allowances.annualInvestmentAllowance).toBe(12000);
    expect(answer.fieldSlots).toEqual(annualFieldSlotsForTaxYear("2025-26"));
    expect(answer.omitted).toContain("adjustments.overlapReliefUsed");
    expect(answer.omitted).toContain("allowances.tradingIncomeAllowance");
    for (const slot of answer.omitted) expect(readPath(answer, slot)).toBeUndefined();
    expect(Array.isArray(answer.warnings)).toBe(true);
  });

  test("a field HMRC's schema no longer accepts for the year is dropped even when the book states it", async () => {
    book.tax = { selfEmployment: { allowances: { zeroEmissionsGoodsVehicleAllowance: 500, zeroEmissionsCarAllowance: 250 } } };
    const answer = await deriveItsaAnnualSubmission(book, lines);
    expect(answer.allowances.zeroEmissionsCarAllowance).toBe(250);
    expect(answer.allowances.zeroEmissionsGoodsVehicleAllowance).toBeUndefined();
    expect(answer.fieldSlots).not.toContain("allowances.zeroEmissionsGoodsVehicleAllowance");
    expect(answer.omitted).not.toContain("allowances.zeroEmissionsGoodsVehicleAllowance");
  });

  test("the same book in 2024-25 still files the zero-emission goods vehicle allowance", async () => {
    book.tax = { selfEmployment: { allowances: { zeroEmissionsGoodsVehicleAllowance: 500 } } };
    const answer = await deriveItsaAnnualSubmission(book, lines, { taxYear: "2024-25" });
    expect(answer.taxYear).toBe("2024-25");
    expect(answer.allowances.zeroEmissionsGoodsVehicleAllowance).toBe(500);
  });

  test("a company book is refused", async () => {
    const ltd = loadDiyaGlData(LTD);
    await expect(deriveItsaAnnualSubmission(ltd.book, ltd.lines)).rejects.toThrow(/"ltd" book/);
  });

  test("a book with no capital additions and no adjustments answers the eight computed fields at nil, which is right", async () => {
    book.fixedAssets = [];
    const withoutVan = lines.filter((line) => line["diya-gl:assetID"] !== "FA-VAN-001");
    expect(withoutVan.length).toBe(lines.length - 1);
    const answer = await deriveItsaAnnualSubmission(book, withoutVan);
    expect(answer.allowances).toEqual({
      allowanceOnSales: 0,
      annualInvestmentAllowance: 0,
      capitalAllowanceMainPool: 0,
      capitalAllowanceSpecialRatePool: 0,
      enhancedCapitalAllowance: 0,
    });
    expect(answer.adjustments).toEqual({ balancingChargeOther: 0, goodsAndServicesOwnUse: 0, outstandingBusinessIncome: 0 });
  });

  test("a filled package's capital allowances and adjustments reach the annual answer as the book's do", async () => {
    const advanced = loadDiyaGlData(SE_ADVANCED);
    const fromBook = await deriveItsaAnnualSubmission(advanced.book, advanced.lines);
    expect(fromBook.allowances.annualInvestmentAllowance).toBe(52500);
    expect(fromBook.allowances.capitalAllowanceMainPool).toBe(4320);
    expect(fromBook.adjustments.goodsAndServicesOwnUse).toBe(640);
    expect(fromBook.adjustments.outstandingBusinessIncome).toBe(2083.33);

    const { zip } = await savePackageZip(advanced.book, advanced.lines);
    const filled = await readBookSource(zip, "package.zip", { products: PRODUCTS });
    expect(filled.product).toBe("se");
    const fromPackage = await deriveItsaAnnualSubmission(filled.book, filled.lines);
    expect(fromPackage.allowances).toEqual(fromBook.allowances);
    expect(fromPackage.adjustments).toEqual(fromBook.adjustments);
  }, 60000);
});
