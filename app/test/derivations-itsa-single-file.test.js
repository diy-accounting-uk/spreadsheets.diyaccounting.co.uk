// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// derivations-itsa-single-file.test.js — deriveItsaQuarterlyUpdate and
// deriveItsaAnnualSubmission over a Basic Sole Trader and a Taxi Driver book.
// A sale and a cost added on a known date move turnover and the expense field
// the mapping names by exactly their amount, from that quarter on and never
// before it; the year's last running total is the Profit & Loss Acc figure the
// workbook prints; the annual answer reads the SE Short cells.

import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { describe, expect, test } from "vitest";

import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import {
  deriveItsaAnnualSubmission,
  deriveItsaQuarterlyUpdate,
  annualFieldSlotsForTaxYear,
  quarterlyFieldSlots,
} from "../lib/derivations/itsa.js";
import { singleFileMappingOf, SINGLE_FILE_PRODUCTS } from "../lib/calculators/single-file-derivations.js";
import { BST_PURCHASE_CODE_MAP, TAXI_PURCHASE_CODE_MAP } from "../lib/scenario-extractor.js";

const EXAMPLES_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "examples");
const BST = resolve(EXAMPLES_DIR, "precision-code-ltd", "bst");
const TAXI_ACTUAL_COSTS = resolve(EXAMPLES_DIR, "kestrel-executive-cars", "taxi");
const TAXI_MILEAGE = resolve(EXAMPLES_DIR, "sp-sixty-driving", "taxi");

// One line on its own entry, dated and valued as the test says.
function withLines(lines, added) {
  return [
    ...lines,
    ...added.map((line, index) => ({
      entryNumber: `TXN-TEST-${index}`,
      documentType: "invoice",
      taxCode: "OS",
      taxRate: 0,
      paymentMethod: "bank-transfer",
      ...line,
    })),
  ];
}

function readPath(target, path) {
  return path.split(".").reduce((node, part) => (node && typeof node === "object" ? node[part] : undefined), target);
}

async function runningTotals(book, lines, fields) {
  const answer = await deriveItsaQuarterlyUpdate(book, lines);
  return fields.map((field) => answer.periods.map((period) => readPath(period, field)));
}

function differences(after, before) {
  return after.map((row, i) => row.map((value, q) => Math.round((value - before[i][q]) * 100) / 100));
}

describe("a book that asks for one total of expenses", () => {
  const asking = (book) => ({ ...book, tax: { ...book.tax, selfEmployment: { ...book.tax?.selfEmployment, consolidatedExpenses: true } } });
  const sum = (figures) => Object.values(figures).reduce((a, b) => a + b, 0);

  test.each([
    ["Basic Sole Trader", resolve(EXAMPLES_DIR, "sp-sixty-driving", "bst")],
    ["Taxi Driver", TAXI_MILEAGE],
  ])("a %s book answers the total of its expenses and no single one", async (_, dir) => {
    const { book, lines } = loadDiyaGlData(dir);
    const each = await deriveItsaQuarterlyUpdate(book, lines);
    const one = await deriveItsaQuarterlyUpdate(asking(book), lines);
    one.periods.forEach((period, index) => {
      expect(period.periodExpenses).toEqual({ consolidatedExpenses: Math.round(sum(each.periods[index].periodExpenses) * 100) / 100 });
      expect(period.periodIncome).toEqual(each.periods[index].periodIncome);
    });
    expect(one.periods[3].periodExpenses.consolidatedExpenses).toBeGreaterThan(0);
  });

  test.each([
    ["Basic Sole Trader", BST, "£409,180"],
    ["Taxi Driver", TAXI_ACTUAL_COSTS, "£269,500"],
  ])("a %s book over the VAT threshold is refused in words that say what to do", async (_, dir, turnover) => {
    const { book, lines } = loadDiyaGlData(dir);
    await expect(deriveItsaQuarterlyUpdate(asking(book), lines)).rejects.toThrow(
      `Your records have turnover of ${turnover}, and HMRC takes one total of expenses only when turnover is under £90,000. ` +
        "Set tax.selfEmployment.consolidatedExpenses to false in your DIYA-GL book, and the update gives each expense by itself.",
    );
  });

  test.each([
    ["Self Employed", resolve(EXAMPLES_DIR, "brickwork-pro", "se-nonvat"), "sales-product-a"],
    ["Basic Sole Trader", resolve(EXAMPLES_DIR, "brickwork-pro", "bst-nonvat"), "sales-product-a"],
    ["Taxi Driver", TAXI_MILEAGE, "fares"],
  ])("a %s book is answered with turnover of £89,999.99, and refused at £90,000 and £90,000.01", async (_, dir, accountMainID) => {
    const { book, lines } = loadDiyaGlData(dir);
    const before = (await deriveItsaQuarterlyUpdate(book, lines)).periods[3].periodIncome.turnover;
    const withTurnover = (pence) => {
      const amount = (pence - Math.round(before * 100)) / 100;
      return deriveItsaQuarterlyUpdate(
        asking(book),
        withLines(lines, [{ sourceJournalID: "sales", postingDate: "2025-08-12", accountMainID, amount }]),
      );
    };
    const under = await withTurnover(8999999);
    expect(under.periods[3].periodIncome.turnover).toBe(89999.99);
    expect(under.periods[3].periodExpenses.consolidatedExpenses).toBeGreaterThan(0);
    await expect(withTurnover(9000000)).rejects.toThrow("only when turnover is under £90,000");
    await expect(withTurnover(9000001)).rejects.toThrow("only when turnover is under £90,000");
  });

  test("a share moves the part that is not allowable, and no expense", async () => {
    const { book, lines } = loadDiyaGlData(TAXI_MILEAGE);
    const sharing = { ...book, tax: { ...book.tax, selfEmployment: { adminCosts: 0.5 } } };
    const shared = (await deriveItsaQuarterlyUpdate(sharing, lines)).periods;
    (await deriveItsaQuarterlyUpdate(book, lines)).periods.forEach((period, index) => {
      expect(shared[index].periodExpenses).toEqual(period.periodExpenses);
      expect(period).not.toHaveProperty("periodDisallowableExpenses");
      const { adminCostsDisallowable, ...others } = shared[index].periodDisallowableExpenses;
      expect(adminCostsDisallowable).toBeCloseTo(period.periodExpenses.adminCosts / 2, 1);
      expect(others).toEqual({});
    });
  });
});

describe("the single-file mapping", () => {
  test("every field it names is a slot HMRC's schema carries", () => {
    const quarterly = quarterlyFieldSlots();
    const annual = annualFieldSlotsForTaxYear("2025-26");
    for (const product of SINGLE_FILE_PRODUCTS) {
      const mapping = singleFileMappingOf(product);
      for (const entry of mapping.quarterly) expect(quarterly, `${product} ${entry.field}`).toContain(entry.field);
      for (const entry of mapping.annual) expect(annual, `${product} ${entry.field}`).toContain(entry.field);
    }
  });

  test("every purchase code it names is a code of the product's chart", () => {
    const charts = { bst: new Set(Object.values(BST_PURCHASE_CODE_MAP)), taxi: new Set(Object.values(TAXI_PURCHASE_CODE_MAP)) };
    for (const product of SINGLE_FILE_PRODUCTS) {
      for (const entry of singleFileMappingOf(product).quarterly) {
        for (const code of entry.codes || []) expect(charts[product], `${product} ${entry.field}`).toContain(code);
      }
    }
  });
});

describe("a Basic Sole Trader book", () => {
  const { book, lines } = loadDiyaGlData(BST);
  const fields = ["periodIncome.turnover", "periodExpenses.wagesAndStaffCosts", "periodExpenses.premisesRunningCosts"];

  test("is answered, the year's last running total being the Profit & Loss Acc's figures before it rounds them", async () => {
    const answer = await deriveItsaQuarterlyUpdate(book, lines);
    expect(answer.taxYear).toBe("2025-26");
    expect(answer.shape).toBe("cumulative-period-summary");
    const year = answer.periods[3];
    expect(year.periodDates).toEqual({ periodStartDate: "2025-04-06", periodEndDate: "2026-04-05" });
    expect(year.periodIncome.turnover).toBe(409180);
    expect(year.periodExpenses.costOfGoods).toBe(10540 + 8000);
    expect(year.periodExpenses.wagesAndStaffCosts).toBe(69200);
    // Printed as 7,598 and 1,860.
    expect(year.periodExpenses.carVanTravelExpenses).toBe(9458.25);
    expect(year.periodExpenses.otherExpenses).toBe(17882);
    expect(year.omitted).toContain("periodExpenses.depreciation");
    expect(year.omitted).toContain("periodIncome.other");
  });

  test("a calendar first quarter's turnover is the April, May and June columns of the Profit & Loss Acc", async () => {
    const answer = await deriveItsaQuarterlyUpdate(book, lines, { quarterlyPeriodType: "calendar", periodEndDate: "2025-06-30" });
    expect(answer.periods[0].periodIncome.turnover).toBe(33400 + 32920 + 35200);
  });

  test("a sale and two costs dated in the second quarter reach turnover and the expense fields from that quarter on", async () => {
    const before = await runningTotals(book, lines, fields);
    const changed = withLines(lines, [
      { sourceJournalID: "sales", postingDate: "2025-08-12", accountMainID: "sales-product-a", amount: 2500 },
      { sourceJournalID: "purchases", postingDate: "2025-08-14", accountMainID: "employee-costs", amount: 1000 },
      { sourceJournalID: "purchases", postingDate: "2025-09-20", accountMainID: "premises-costs", amount: 300 },
    ]);
    const after = await runningTotals(book, changed, fields);
    expect(differences(after, before)).toEqual([
      [0, 2500, 2500, 2500],
      [0, 1000, 1000, 1000],
      [0, 300, 300, 300],
    ]);
  });

  test("a dated year answers each period's own figures", async () => {
    const changed = withLines(lines, [
      { sourceJournalID: "purchases", postingDate: "2025-11-02", accountMainID: "repairs-and-maintenance", amount: 450 },
    ]);
    const field = "periodExpenses.maintenanceCosts";
    const own = async (rows) =>
      (await deriveItsaQuarterlyUpdate(book, rows, { taxYear: "2024-25" })).periods.map((p) => readPath(p, field));
    const before = await own(lines);
    const after = await own(changed);
    expect(after.map((value, q) => value - before[q])).toEqual([0, 0, 450, 0]);
  });

  test("the annual answer reads the SE Short capital allowances", async () => {
    const answer = await deriveItsaAnnualSubmission(book, lines);
    expect(answer.taxYear).toBe("2025-26");
    expect(answer.allowances.annualInvestmentAllowance).toBe(39000);
    expect(answer.allowances.capitalAllowanceMainPool).toBe(0);
    expect(answer.adjustments.balancingChargeOther).toBe(0);
    expect(answer.omitted).toContain("adjustments.goodsAndServicesOwnUse");
    for (const slot of answer.omitted) expect(readPath(answer, slot)).toBeUndefined();
  });
});

describe("a Taxi Driver book", () => {
  const fields = ["periodIncome.turnover", "periodExpenses.carVanTravelExpenses", "periodExpenses.financeCharges"];

  test("on the actual costs route, a fare and the costs reach turnover and the expense fields from their quarter on", async () => {
    const { book, lines } = loadDiyaGlData(TAXI_ACTUAL_COSTS);
    const answer = await deriveItsaQuarterlyUpdate(book, lines);
    const year = answer.periods[3];
    expect(year.periodIncome.turnover).toBe(269500);
    expect(year.periodExpenses.carVanTravelExpenses).toBe(31400 + 0 + 8300 + 12600);
    expect(year.periodExpenses.wagesAndStaffCosts).toBe(55200);
    expect(year.periodExpenses.financeCharges).toBe(540);
    expect(year.omitted).toContain("periodExpenses.costOfGoods");

    const before = await runningTotals(book, lines, fields);
    const changed = withLines(lines, [
      { sourceJournalID: "sales", postingDate: "2025-12-01", accountMainID: "fares", amount: 640 },
      { sourceJournalID: "purchases", postingDate: "2025-12-03", accountMainID: "fuel", amount: 120 },
      { sourceJournalID: "purchases", postingDate: "2025-04-20", accountMainID: "bank-charges", amount: 15 },
    ]);
    const after = await runningTotals(book, changed, fields);
    expect(differences(after, before)).toEqual([
      [0, 0, 640, 640],
      [0, 0, 120, 120],
      [15, 15, 15, 15],
    ]);
  });

  test("on the mileage route, the mileage allowance is the car, van and travel expense and fuel is not", async () => {
    const { book, lines } = loadDiyaGlData(TAXI_MILEAGE);
    const answer = await deriveItsaQuarterlyUpdate(book, lines);
    expect(answer.periods[3].periodExpenses.carVanTravelExpenses).toBe(7420);
    expect(answer.warnings.some((warning) => warning.reason.includes("mileage allowance (B11)"))).toBe(true);

    const before = await runningTotals(book, lines, fields);
    const changed = withLines(lines, [{ sourceJournalID: "purchases", postingDate: "2025-06-01", accountMainID: "fuel", amount: 200 }]);
    const after = await runningTotals(book, changed, fields);
    expect(differences(after, before)).toEqual([
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ]);
  });

  test("the annual answer files the other business income the SE Short carries at box 30", async () => {
    const { book, lines } = loadDiyaGlData(TAXI_ACTUAL_COSTS);
    const answer = await deriveItsaAnnualSubmission(book, lines);
    expect(answer.adjustments.outstandingBusinessIncome).toBe(80);
    expect(answer.allowances.capitalAllowanceMainPool).toBe(162);
    expect(answer.allowances.capitalAllowanceSpecialRatePool).toBe(0);
  });
});
