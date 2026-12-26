// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// derivations-company-tax.test.js — deriveCompanyTax over small company books
// with an answer worked by hand, and over the example company books: an asset
// sold, one in the special rate pool, a pool of three assets, periods of six,
// nine and fifteen months, losses and donations, the tax the accounts take,
// and each figure that parts from the workbook with its reason.

import { execFileSync } from "child_process";
import { dirname, resolve } from "path";
import { fileURLToPath } from "url";
import { describe, expect, it } from "vitest";

import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { diyaGlToScenario, loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { loadTaxDataForBook, productOf } from "../lib/product-workbook.js";
import { postedLines } from "../lib/posting-status.js";
import { linesTheYearCounts } from "../lib/year-lines.js";
import { ltdDonations } from "../lib/calculators/ltd.js";
import { deriveCompanyTax } from "../lib/derivations/index.js";
import { companyTaxFromResults } from "../lib/derivations/company-tax.js";
import { buy, company, cost, interest, line, sale, sell } from "./helpers/company-book.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const pence = (value) => Math.round(value * 100) / 100;

const VAN = { assetID: "A-1", class: "motorVehicles", description: "Van" };
// Bought for £5,000, £1,000 written off in the accounts, £3,000 left for tax.
const HELD_VAN = { ...VAN, cost: 5000, accumulatedDepreciation: 1000, taxWrittenDownValue: 3000 };
const TURNOVER = sale("2025-05-01", 100000);

// The names of the figures that hold a nil below nil, at any depth.
const negativeNils = (value, path = "") =>
  Object.is(value, -0)
    ? [path]
    : value && typeof value === "object"
      ? Object.entries(value).flatMap(([key, inner]) => negativeNils(inner, `${path}/${key}`))
      : [];

const only = (answer) => {
  expect(answer.accountingPeriods).toHaveLength(1);
  return answer.accountingPeriods[0];
};
const boxesOf = async (book, lines, params) => only(await deriveCompanyTax(book, lines, params)).boxes;
const figures = (answer) => answer.workbookDifferences.map((one) => one.figure);

describe("an asset sold in the year", () => {
  const soldFor = (proceeds) => deriveCompanyTax(company({ assets: [HELD_VAN] }), [TURNOVER, sell("2025-09-01", proceeds, "A-1")]);

  it("adds the loss back, and writes the rest of the pool down while the trade goes on", async () => {
    // Pool £3,000 - £1,000 = £2,000 at 18% = £360. Trading profit £100,000 - £360.
    const answer = await soldFor(1000);
    const period = only(answer);
    // The van stands at £5,000 - £1,000 - £1,250 = £2,750, so the accounts lose £1,750.
    expect(period.adjustments.lossOnAssetsSold).toBe(1750);
    expect(period.adjustments.depreciation).toBe(1250);
    expect(period.boxes).toMatchObject({ 155: 99640, 705: 360, 440: 22654.6 });
    expect(period.boxes[710]).toBeUndefined();
    expect(answer.poolsCarriedForward).toEqual({ mainPool: 1640, specialRatePool: 0 });
    expect(answer.workbookDifferences).toEqual([]);
  });

  it("takes the gain out, and charges what the sale brings above the pool", async () => {
    // Pool £3,000 - £3,500 = a charge of £500. Trading profit £100,000 + £500.
    const period = only(await soldFor(3500));
    expect(period.adjustments.lossOnAssetsSold).toBe(-750);
    expect(period.boxes).toMatchObject({ 155: 100500, 710: 500 });
    expect(period.boxes[705]).toBeUndefined();
  });

  it("brings in no more than the asset cost, and names the sale for a chargeable gain", async () => {
    // Pool £3,000 less the cost of £5,000, not the £6,000 it sold for.
    const answer = await soldFor(6000);
    expect(only(answer).boxes[710]).toBe(2000);
    expect(answer.soldAboveCost).toEqual([{ description: "Van", cost: 5000, proceeds: 6000 }]);
    expect((await soldFor(5000)).soldAboveCost).toEqual([]);
  });

  it("gives what is left in the pool in full when the trade ends", async () => {
    const answer = await deriveCompanyTax(
      company({ assets: [HELD_VAN, { ...VAN, assetID: "A-2", class: "plantMachinery", cost: 1000, acquiredDate: "2025-06-01" }] }),
      [TURNOVER, sell("2025-09-01", 1000, "A-1"), buy("2025-06-01", 1000, "A-2")],
      { tradeCeased: true, marketValues: { "A-2": 0 } },
    );
    const { capitalAllowances, boxes } = only(answer);
    // No annual investment allowance in the last period, so the £1,000 bought is in the pool.
    expect(capitalAllowances.annualInvestmentAllowance).toBe(0);
    expect(capitalAllowances.mainPool).toMatchObject({
      additions: 1000,
      balancingAllowance: 3000,
      writingDownAllowance: 0,
      carriedForward: 0,
    });
    expect(boxes[705]).toBe(3000);
  });

  it("waits for what each asset still owned was worth when the trade ended, before a balancing allowance", async () => {
    const press = {
      ...HELD_VAN,
      class: "plantMachinery",
      description: "Press",
      cost: 30000,
      accumulatedDepreciation: 5000,
      taxWrittenDownValue: 20000,
    };
    const book = company({ assets: [press] });
    const asked = await deriveCompanyTax(book, [TURNOVER], { tradeCeased: true });
    expect(asked.assetsToValue).toEqual([{ assetID: "A-1", description: "Press", cost: 30000 }]);
    expect(only(asked).boxes[705]).toBeUndefined();
    expect(only(asked).boxes[155]).toBe(100000);
    expect(asked.poolsCarriedForward.mainPool).toBe(20000);
    expect(asked.workbookDifferences.find((one) => one.figure === "mainPoolAllowance").reason).toContain("worth");

    const settled = await deriveCompanyTax(book, [TURNOVER], { tradeCeased: true, marketValues: { "A-1": 15000 } });
    expect(settled.assetsToValue).toEqual([]);
    expect(only(settled).boxes).toMatchObject({ 155: 95000, 705: 5000 });
    expect(settled.poolsCarriedForward.mainPool).toBe(0);

    // Worth more than its pool, up to what it cost.
    const above = await deriveCompanyTax(book, [TURNOVER], { tradeCeased: true, marketValues: { "A-1": 40000 } });
    expect(only(above).boxes).toMatchObject({ 155: 110000, 710: 10000 });
  });

  it("settles one pool while the other waits, and refuses a value for an asset that is not owned", async () => {
    const special = {
      ...VAN,
      assetID: "A-2",
      cost: 9000,
      accumulatedDepreciation: 0,
      taxWrittenDownValue: 8000,
      capitalAllowancePool: "special",
    };
    const book = company({ assets: [HELD_VAN, special] });
    const lines = [TURNOVER, sell("2025-09-01", 1000, "A-1")];
    const answer = await deriveCompanyTax(book, lines, { tradeCeased: true });
    expect(answer.assetsToValue.map((asset) => asset.assetID)).toEqual(["A-2"]);
    expect(only(answer).boxes).toMatchObject({ 705: 2000 });
    expect(only(answer).boxes[695]).toBeUndefined();
    await expect(deriveCompanyTax(book, lines, { tradeCeased: true, marketValues: { "A-1": 5 } })).rejects.toThrow("does not own");
    await expect(deriveCompanyTax(book, lines, { marketValues: { "A-2": 5 } })).rejects.toThrow("tradeCeased");
    await expect(deriveCompanyTax(book, lines, { tradeCeased: true, marketValues: { "A-2": -1 } })).rejects.toThrow("nil or more");
  });

  it("takes land out of the profit and leaves it out of the pools", async () => {
    const land = { assetID: "L-1", class: "landBuildings", description: "Yard", cost: 20000, accumulatedDepreciation: 0 };
    const answer = await deriveCompanyTax(company({ assets: [land] }), [TURNOVER, sell("2025-09-01", 26000, "L-1")]);
    expect(only(answer).boxes).toMatchObject({ 155: 100000 });
    expect(answer.soldAboveCost).toEqual([{ description: "Yard", cost: 20000, proceeds: 26000 }]);
  });
});

describe("a pool of three assets, one sold, one held and one new", () => {
  // Main pool: van £3,000 and press £4,000 brought forward, a new car of £10,000, the van sold for £1,200.
  // 3,000 + 4,000 + 10,000 - 1,200 = 15,800 at 18% = 2,844, and 12,956 goes on.
  const press = {
    assetID: "A-2",
    class: "plantMachinery",
    description: "Press",
    cost: 9000,
    accumulatedDepreciation: 2000,
    taxWrittenDownValue: 4000,
  };
  const car = { ...VAN, assetID: "A-3", description: "Car", cost: 10000, car: true, acquiredDate: "2025-07-01" };
  const lines = [TURNOVER, sell("2025-09-01", 1200, "A-1"), buy("2025-07-01", 10000, "A-3")];

  it("writes one pool down", async () => {
    const { capitalAllowances, boxes } = only(await deriveCompanyTax(company({ assets: [HELD_VAN, press, car] }), lines));
    expect(capitalAllowances.mainPool).toEqual({
      annualInvestmentAllowance: 0,
      broughtForward: 7000,
      additions: 10000,
      disposalReceipts: 1200,
      writingDownPercent: 18,
      writingDownAllowance: 2844,
      balancingAllowance: 0,
      balancingCharge: 0,
      carriedForward: 12956,
    });
    expect(boxes).toMatchObject({ 155: 97156, 705: 2844 });
  });

  it("keeps the two pools apart when the car goes in the special rate pool", async () => {
    const special = { ...car, capitalAllowancePool: "special" };
    const { boxes } = only(await deriveCompanyTax(company({ assets: [HELD_VAN, press, special] }), lines));
    // Main 5,800 at 18% = 1,044; special 10,000 at 6% = 600.
    expect(boxes).toMatchObject({ 155: 98356, 695: 600, 705: 1044 });
  });
});

describe("the special rate pool", () => {
  const bought = (asset) => boxesOf(company({ assets: [{ ...VAN, cost: 20000, acquiredDate: "2025-06-01", ...asset }] }), [TURNOVER, buy("2025-06-01", 20000, "A-1")]); // prettier-ignore

  it("gives a car in it 6%, in box 695, and a car in the main pool 18%", async () => {
    const special = await bought({ car: true, capitalAllowancePool: "special" });
    expect([special[695], special[705], special[155]]).toEqual([1200, undefined, 98800]);
    const main = await bought({ car: true });
    expect([main[695], main[705], main[155]]).toEqual([undefined, 3600, 96400]);
  });

  it("gives an asset held from last year 6%", async () => {
    const boxes = await boxesOf(company({ assets: [{ ...HELD_VAN, capitalAllowancePool: "special" }] }), [TURNOVER]);
    expect([boxes[695], boxes[705], boxes[155]]).toEqual([180, undefined, 99820]);
  });

  it("charges a sale above that pool in box 700", async () => {
    const boxes = await boxesOf(company({ assets: [{ ...HELD_VAN, capitalAllowancePool: "special" }] }), [
      TURNOVER,
      sell("2025-09-01", 3500, "A-1"),
    ]);
    expect([boxes[700], boxes[710], boxes[155]]).toEqual([500, undefined, 100500]);
  });

  it("takes the annual investment allowance first where it is not a car", async () => {
    const boxes = await bought({ class: "plantMachinery", capitalAllowancePool: "special" });
    expect([boxes[690], boxes[695], boxes[705], boxes[155]]).toEqual([20000, 20000, undefined, 80000]);
  });
});

describe("the annual investment allowance", () => {
  it("is in the box of its pool as well as in its own, and comes off the profit once", async () => {
    const press = { assetID: "A-1", class: "plantMachinery", description: "Press", cost: 20000, acquiredDate: "2025-06-01" };
    const lift = { ...press, assetID: "A-2", description: "Lift", cost: 5000, capitalAllowancePool: "special" };
    const alone = only(await deriveCompanyTax(company({ assets: [press] }), [TURNOVER, buy("2025-06-01", 20000, "A-1")]));
    expect(alone.boxes).toMatchObject({ 155: 80000, 690: 20000, 705: 20000 });

    const both = only(
      await deriveCompanyTax(company({ assets: [press, lift, { ...HELD_VAN, assetID: "A-3" }] }), [
        TURNOVER,
        buy("2025-06-01", 20000, "A-1"),
        buy("2025-06-01", 5000, "A-2"),
      ]),
    );
    // The van's £3,000 writes down by £540 beside the press.
    expect(both.boxes).toMatchObject({ 155: 74460, 690: 25000, 695: 5000, 705: 20540 });
    expect(both.capitalAllowances.mainPool.annualInvestmentAllowance).toBe(20000);
    expect(both.capitalAllowances.specialRatePool.annualInvestmentAllowance).toBe(5000);
    expect(both.capitalAllowances.net).toBe(25540);
  });

  const plant = { assetID: "A-1", class: "plantMachinery", description: "Line", cost: 1200000, acquiredDate: "2025-06-01" };

  it("stops at £1,000,000, and the rest writes down", async () => {
    const answer = await deriveCompanyTax(company({ assets: [plant] }), [sale("2025-05-01", 2000000), buy("2025-06-01", 1200000, "A-1")]);
    expect(only(answer).boxes).toMatchObject({ 155: 964000, 690: 1000000, 705: 1036000 });
    expect(figures(answer)).toContain("annualInvestmentAllowance");
  });
});

describe("the reasons a person reads", () => {
  const reasonOf = (answer, figure) => answer.workbookDifferences.find((one) => one.figure === figure).reason;

  it("say that new plant above the limit, and a new car with no emissions, can take more", async () => {
    const plant = { assetID: "A-1", class: "plantMachinery", description: "Line", cost: 1200000, acquiredDate: "2025-06-01" };
    const above = await deriveCompanyTax(company({ assets: [plant] }), [sale("2025-05-01", 2000000), buy("2025-06-01", 1200000, "A-1")]);
    for (const figure of ["annualInvestmentAllowance", "mainPoolAllowance"]) expect(reasonOf(above, figure)).toContain("full expensing");
    expect(above.couldClaimMore).toHaveLength(1);
    expect(above.couldClaimMore[0]).toMatch(/100% of new plant, and 50%.*neither is claimed/);

    const car = { ...VAN, cost: 20000, car: true, acquiredDate: "2025-06-01" };
    const bought = await deriveCompanyTax(company({ assets: [car] }), [TURNOVER, buy("2025-06-01", 20000, "A-1")]);
    expect(bought.workbookDifferences).toEqual([]);
    expect(bought.couldClaimMore).toEqual([expect.stringMatching(/no emissions.*100%/)]);

    const van = await deriveCompanyTax(company({ assets: [{ ...car, car: undefined }] }), [TURNOVER, buy("2025-06-01", 20000, "A-1")]);
    expect(van.couldClaimMore).toEqual([]);
  });

  it("name the lease, and its amount, for the allowance on a long funding lease", async () => {
    const book = company();
    book.leases = [
      {
        leaseID: "L-1",
        description: "Lathe",
        assetClass: "plantMachinery",
        commencementDate: "2025-04-01",
        termMonths: 60,
        payment: 2500,
        paymentFrequency: "annually",
        paymentTiming: "advance",
        discountRate: 0.05,
        classification: "finance",
        longFunding: true,
      },
    ];
    const answer = await deriveCompanyTax(book, [TURNOVER, cost("2025-04-01", "leasing-charges", 2500, { "diya-gl:leaseID": "L-1" })]);
    // Five payments of £2,500 at 5%, the first at the start.
    expect(only(answer).boxes[690]).toBe(11364.88);
    expect(reasonOf(answer, "annualInvestmentAllowance")).toMatch(/long funding lease.*£11,364\.88/);
    expect(reasonOf(answer, "annualInvestmentAllowance")).not.toContain("stops at");
  });

  it("say nothing of going on with a trade that has ended", async () => {
    const press = { ...VAN, assetID: "A-2", class: "plantMachinery", description: "Press", cost: 1000, acquiredDate: "2025-06-01" };
    const answer = await deriveCompanyTax(
      company({ assets: [HELD_VAN, press] }),
      [TURNOVER, sell("2025-09-01", 1000, "A-1"), buy("2025-06-01", 1000, "A-2")],
      { tradeCeased: true, marketValues: { "A-2": 0 } },
    );
    const reasons = answer.workbookDifferences.map((one) => one.reason).join(" ");
    expect(reasons).toContain("the trade has ended");
    expect(reasons).not.toContain("go on trading");
  });

  it("name the days, and their amount, beside a sale in a short period", async () => {
    const assets = [HELD_VAN, { ...HELD_VAN, assetID: "A-2" }];
    const answer = await deriveCompanyTax(company({ start: "2025-07-01", assets }), [
      sale("2025-09-01", 100000),
      sell("2025-09-01", 1200, "A-1"),
    ]);
    // £4,800 at 18% is £864 for a year, and £648.59 for 274 days.
    const { workbook, amount, reason } = answer.workbookDifferences.find((one) => one.figure === "mainPoolAllowance");
    expect([workbook, amount]).toEqual([864, 648.59]);
    expect(reason).toMatch(/a full year's allowance, but .*274 days/);
  });
});

describe("the charge for a period that is not twelve months", () => {
  it.each([
    // £40,000 in 182 days: 25% less 3/200 of £250,000 x 182 / 365 less £40,000.
    ["six months", "2025-10-01", [sale("2025-11-01", 40000)], [["2025-10-01", 182, 8730.14]]],
    ["nine months from the day it was formed", "2025-06-17", [sale("2025-07-01", 45000)], [["2025-06-17", 288, 8966.1]]],
    [
      "fifteen months, as two periods",
      "2025-01-01",
      [sale("2025-02-01", 15000), sale("2025-11-01", 60000), sale("2026-03-01", 15000)],
      [
        ["2025-01-01", 365, 15382.42],
        ["2026-01-01", 90, 3792.92],
      ],
    ],
  ])("%s", async (_, start, lines, expected) => {
    const answer = await deriveCompanyTax(company({ start }), lines);
    expect(answer.accountingPeriods.map((period) => [period.start, period.days, period.charge.tax])).toEqual(expected);
    expect(answer.tax).toBe(pence(expected.reduce((total, [, , tax]) => total + tax, 0)));
    expect(answer.accounts.corporationTaxCharge.amount).toBe(answer.tax);
    for (const { boxes } of answer.accountingPeriods) {
      expect(boxes[430]).toBe(pence(boxes[345] + (boxes[395] ?? 0)));
      expect(boxes[440]).toBe(pence(boxes[430] - (boxes[435] ?? 0)));
    }
  });

  it("answers £19,175.34 for the fifteen months together", async () => {
    const lines = [sale("2025-02-01", 15000), sale("2025-11-01", 60000), sale("2026-03-01", 15000)];
    expect((await deriveCompanyTax(company({ start: "2025-01-01" }), lines)).tax).toBe(19175.34);
  });

  it("reduces the allowances of a short period by its days", async () => {
    // Pool £3,000 at 18% for 182 days of 365.
    const period = only(await deriveCompanyTax(company({ start: "2025-10-01", assets: [HELD_VAN] }), [sale("2025-11-01", 40000)]));
    expect(period.capitalAllowances.mainPool.writingDownAllowance).toBeCloseTo((3000 * 0.18 * 182) / 365, 8);
  });

  it("gives an asset its allowance in the period that bought it, and the pool runs on to the next", async () => {
    const car = { ...VAN, cost: 10000, car: true, acquiredDate: "2026-02-01" };
    const answer = await deriveCompanyTax(company({ start: "2025-01-01", assets: [{ ...HELD_VAN, assetID: "A-2" }, car] }), [
      sale("2025-02-01", 90000),
      buy("2026-02-01", 10000, "A-1"),
    ]);
    const [first, second] = answer.accountingPeriods.map((period) => period.capitalAllowances.mainPool);
    expect(first).toMatchObject({ broughtForward: 3000, additions: 0, writingDownAllowance: 540, carriedForward: 2460 });
    expect(second).toMatchObject({ broughtForward: 2460, additions: 10000 });
    expect(second.writingDownAllowance).toBeCloseTo((12460 * 0.18 * 90) / 365, 8);
  });

  it("takes each period's rates from its own financial year", async () => {
    // To 30 June 2026 from 1 January 2025: the first period ends before 1 April 2026, so it writes down at 18%.
    const answer = await deriveCompanyTax(company({ start: "2025-01-01", yearEnd: "2026-06-30", assets: [HELD_VAN] }), [
      sale("2025-02-01", 90000),
    ]);
    const percents = answer.accountingPeriods.map((period) => period.capitalAllowances.mainPool.writingDownPercent);
    // 90 of 181 days at 18% and 91 at 14%, rounded up.
    expect(percents).toEqual([18, 15.99]);
  });
});

describe("a year across 1 April", () => {
  it("shows no marginal relief where none is due, and its tax lines add up to the tax", async () => {
    for (let pounds = 10000; pounds < 10060; pounds++) {
      const { boxes, charge } = only(await deriveCompanyTax(company({ yearEnd: "2025-12-31" }), [sale("2025-05-01", pounds + 0.37)]));
      expect(boxes[435]).toBeUndefined();
      expect(pence(boxes[345] + boxes[395])).toBe(boxes[430]);
      expect(charge.tax).toBe(boxes[430]);
    }
  });

  it("writes the pool down at the rate that joins both years: 274 days at 18% and 91 at 14%", async () => {
    const boxes = await boxesOf(company({ yearEnd: "2026-06-30", assets: [HELD_VAN] }), [sale("2025-07-01", 100000)]);
    expect(boxes[705]).toBe(510.3);
  });
});

describe("the limits for marginal relief where they change inside a period, on 1 April 2023", () => {
  const taxed = (period, profit, params) => deriveCompanyTax(company(period), [sale("2023-05-01", profit)], params);

  it("take the days of a financial year of 366, in a year of 365", async () => {
    // £60,000 x 90/365 at 19% = £2,810.96, and £45,205.48 at 25% = £11,301.37 less 3/200 of
    // £250,000 x 275/366 - £45,205.48 = £2,139.54.
    const answer = await taxed({ yearEnd: "2023-12-31" }, 60000);
    expect(only(answer).boxes).toMatchObject({ 345: 2810.96, 395: 11301.37, 435: 2139.54, 440: 11972.79 });
    expect(answer.accounts.corporationTaxCharge).toEqual({ workbook: 11965.07, amount: 11972.79, difference: 7.72 });
    expect(figures(answer)).toEqual(["marginalRelief", "corporationTax"]);
    for (const { reason } of answer.workbookDifferences) expect(reason).toMatch(/^The limits for the lower rate began on 1 April 2023/);
  });

  it("answer HMRC's example of £175,000 with two associated companies, CTM03955, at the main rate", async () => {
    const answer = await taxed({ yearEnd: "2023-12-31", tax: { associatedCompanies: 2 } }, 175000);
    // HMRC rounds each part's profit to the pound first, and has £41,160.94.
    expect(only(answer).boxes).toMatchObject({ 345: 8198.63, 395: 32962.33, 440: 41160.96 });
    expect(answer.workbookDifferences).toEqual([]);
  });

  it("take the same part of them in a period under twelve months: its days after the change over 366", async () => {
    // 273 days: £45,000 x 183/273 = £30,164.84, against £250,000 x 183/366 = £125,000.
    const answer = await taxed({ start: "2023-01-01", yearEnd: "2023-09-30" }, 45000);
    expect(only(answer).charge.marginalRelief).toBe(pence((125000 - (45000 * 183) / 273) * 0.015));
    expect(answer.workbookDifferences.at(-1).reason).toMatch(/273 days.*The limits for the lower rate began on 1 April 2023/);
  });

  it("take them in the first period alone of a longer year", async () => {
    // From 1 October 2022: 183 days after the change, then 183 days of the second period, all in one financial year.
    const answer = await taxed({ start: "2022-10-01", yearEnd: "2024-03-31" }, 90000);
    const relief = pence((125000 - (90000 * 183) / 548) * 0.015);
    expect(answer.accountingPeriods.map((period) => period.charge.marginalRelief)).toEqual([relief, relief]);
  });

  it.each([
    ["the financial year of 366 days itself", "2024-03-31", "2023-05-01"],
    ["a year of 366 days across two financial years of the same limits", "2024-12-31", "2024-05-01"],
    ["a year of 365 days that opens in the financial year of 366", "2025-02-28", "2024-05-01"],
    ["a year of 365 days in later financial years", "2025-12-31", "2025-05-01"],
  ])("are whole for %s", async (_, yearEnd, day) => {
    // £15,000 less 3/200 of £190,000, as HMRC keeps the limits of a year whole in its example CTM03957.
    const answer = await deriveCompanyTax(company({ yearEnd }), [sale(day, 60000)]);
    expect(answer.tax).toBe(12150);
    expect(answer.workbookDifferences).toEqual([]);
  });
});

describe("a donation in a period of account over twelve months", () => {
  // 1 January 2025 to 30 June 2026 is 546 days, 365 of them in the first period.
  const longYear = { start: "2025-01-01", yearEnd: "2026-06-30" };
  const donationsOf = (answer) => answer.accountingPeriods.map((period) => period.profits.qualifyingDonations);

  it("comes off the period it was made in, and the trade's profit is shared by days without it", async () => {
    const answer = await deriveCompanyTax(company(longYear), [sale("2025-05-01", 54600), cost("2025-03-01", "charitable-donations", 1200)]);
    expect(donationsOf(answer)).toEqual([1200, 0]);
    const [first, second] = answer.accountingPeriods;
    expect([first.boxes[155], first.boxes[305], first.boxes[315]]).toEqual([36500, 1200, 35300]);
    expect([second.boxes[155], second.boxes[305], second.boxes[315]]).toEqual([18100, undefined, 18100]);
  });

  it("counts the days on each side of the first period's end", async () => {
    const lines = [
      sale("2025-05-01", 54600),
      cost("2025-12-31", "charitable-donations", 300),
      cost("2026-01-01", "charitable-donations", 50),
    ];
    expect(donationsOf(await deriveCompanyTax(company(longYear), lines))).toEqual([300, 50]);
  });

  it("takes in one that a journal enters, and one net of the VAT that the sheet takes off", async () => {
    const journal = (account, side, amount) =>
      line("journal", "2026-02-01", account, amount, { debitCreditCode: side, documentType: "journal", documentReference: "J-1" });
    const book = company(longYear);
    book.entityInformation["diya-gl:vatRegistered"] = true;
    const lines = [
      sale("2025-05-01", 54600),
      cost("2025-03-01", "charitable-donations", 120, { taxCode: "S", taxRate: 0.2 }),
      journal("charitable-donations", "D", 80),
      journal("legal-and-professional", "C", 80),
    ];
    const answer = await deriveCompanyTax(book, lines);
    expect(donationsOf(answer).map(pence)).toEqual([100, 80]);
  });

  it("is lost above the profits of its own period, and takes nothing off the next", async () => {
    const answer = await deriveCompanyTax(company(longYear), [sale("2025-05-01", 546), cost("2025-03-01", "charitable-donations", 1200)]);
    expect(donationsOf(answer).map(pence)).toEqual([365, 0]);
    expect(answer.accountingPeriods[1].boxes[315]).toBe(181);
  });
});

describe("associated companies", () => {
  it("are answered at nil too, and by financial year where the limits changed inside the period", async () => {
    expect(await boxesOf(company(), [sale("2025-05-01", 40000)])).toMatchObject({ 326: 0 });
    // The limits began on 1 April 2023.
    const across = await boxesOf(company({ yearEnd: "2023-12-31", tax: { associatedCompanies: 2 } }), [sale("2023-05-01", 40000)]);
    expect([across[326], across[327], across[328]]).toEqual([undefined, 2, 2]);
    const later = await boxesOf(company({ yearEnd: "2025-12-31" }), [sale("2025-05-01", 40000)]);
    expect([later[326], later[327], later[328]]).toEqual([0, undefined, undefined]);
  });

  it("share the limits: £40,000 with one of them", async () => {
    // Limits of £25,000 and £125,000: £10,000 less 3/200 of £85,000.
    const own = await deriveCompanyTax(company({ tax: { associatedCompanies: 1 } }), [sale("2025-05-01", 40000)]);
    expect(only(own).boxes).toMatchObject({ 326: 1, 440: 8725 });
    expect(own.workbookDifferences).toEqual([]);
    const given = await deriveCompanyTax(company(), [sale("2025-05-01", 40000)], { associatedCompanies: [1] });
    expect(given.tax).toBe(8725);
    expect(given.workbookDifferences.at(-1).reason).toContain("associated companies");
  });
});

describe("a year of eighteen months, whose two accounting periods answer apart", () => {
  // 1 January 2025 to 30 June 2026 is 546 days: 365 in the first period and 181 in the second.
  const eighteenMonths = { start: "2025-01-01", yearEnd: "2026-06-30" };
  const answersOf = (answer, value) => answer.accountingPeriods.map(value);

  it("shares each period's limits with its own number of associated companies", async () => {
    const lines = [sale("2025-05-01", 109200)];
    const answer = await deriveCompanyTax(company(eighteenMonths), lines, { associatedCompanies: [2, 1] });
    // £73,000 at 25% less 3/200 of £250,000 / 3 - £73,000. £36,200 at 25% less 3/200 of £250,000 x 181/365 / 2 - £36,200.
    expect(answersOf(answer, ({ boxes }) => [boxes[326], boxes[440]])).toEqual([
      [2, 18095],
      [1, 8663.21],
    ]);
    expect(answer.tax).toBe(26758.21);
    expect(answer.accounts.corporationTaxCharge.amount).toBe(26758.21);
    expect(answer.workbookDifferences.at(-1).reason).toMatch(/more than twelve months.*associated companies/);

    const turned = await deriveCompanyTax(company(eighteenMonths), lines, { associatedCompanies: [1, 2] });
    expect(turned.tax).not.toBe(answer.tax);
    const own = await deriveCompanyTax(company({ ...eighteenMonths, tax: { associatedCompanies: 2 } }), lines);
    expect(answersOf(own, (period) => period.associatedCompanies)).toEqual([2, 2]);
  });

  // £20 of loss and £10 of interest a day: £7,300 and £3,650 in the first period, £3,620 and £1,810 in the second.
  const lossLines = [cost("2025-05-02", "legal-and-professional", 10920), interest("2025-05-01", 5460)];
  const claimed = (...amounts) => deriveCompanyTax(company(eighteenMonths), lossLines, { claimLossAgainstTotalProfits: amounts });

  it("sets the part of a loss that is claimed in one period, and carries the rest forward", async () => {
    const answer = await claimed(2000, 0);
    expect(answersOf(answer, ({ boxes }) => [boxes[275], pence(boxes[315]), boxes[440], boxes[780]])).toEqual([
      [2000, 1650, 313.5, 7300],
      [undefined, 1810, 343.9, 3620],
    ]);
    expect(answer.lossesCarriedForward).toBe(8920);
    expect(answer.accounts.corporationTaxCharge.amount).toBe(657.4);
    expect(answer.workbookDifferences.find((one) => one.figure === "lossSetAgainstTotalProfits")).toEqual({
      figure: "lossSetAgainstTotalProfits",
      workbook: 5460,
      amount: 2000,
      reason: "You claim a part of your trading loss against your other profits, and the workbook sets as much of it as they can take.",
    });
  });

  it("takes a claim in whole pounds for a claim of the whole loss", async () => {
    const lines = [cost("2025-05-02", "legal-and-professional", 1000.4), interest("2025-05-01", 3000)];
    const differencesOf = async (amount) => {
      const { workbookDifferences } = await deriveCompanyTax(company(), lines, { claimLossAgainstTotalProfits: [amount] });
      return workbookDifferences.filter(({ figure }) => figure === "lossSetAgainstTotalProfits").map(({ reason }) => reason);
    };
    expect(await differencesOf(1000)).toEqual([]);
    expect(await differencesOf(999)).toEqual([expect.stringMatching(/^You claim a part of your trading loss/)]);
  });

  it("sets no more than the other profits of the claim's own period", async () => {
    const answer = await claimed(7300, 3620);
    expect(answersOf(answer, (period) => pence(period.losses.setAgainstTotalProfits))).toEqual([3650, 1810]);
    expect(answer.tax).toBe(0);
    expect(answer.lossesCarriedForward).toBe(5460);
  });
});

describe("a figure of nil", () => {
  it.each([
    ["a book with nothing in it", company(), [], {}],
    ["a trade with no reliefs", company(), [TURNOVER], {}],
    [
      "a loss with a claim",
      company(),
      [cost("2025-05-02", "legal-and-professional", 2000), interest("2025-05-01", 300)],
      { claimLossAgainstTotalProfits: [1000] },
    ],
    ["a van sold for what it stands at", company({ assets: [HELD_VAN] }), [TURNOVER, sell("2025-09-01", 2750, "A-1")], {}],
    ["fifteen months under FRS 102", company({ start: "2025-01-01", framework: "frs102-section-1a" }), [sale("2025-02-01", 100)], {}],
  ])("is never below nil: %s", async (_, book, lines, params) => {
    expect(negativeNils(await deriveCompanyTax(book, lines, params))).toEqual([]);
  });
});

describe("losses and other reliefs", () => {
  const lossYear = () => [sale("2025-05-01", 1000), cost("2025-05-02", "legal-and-professional", 2000), interest("2025-05-01", 300)];

  it("sets a trading loss against interest only on a claim", async () => {
    const unclaimed = await deriveCompanyTax(company(), lossYear());
    expect(only(unclaimed).boxes).toMatchObject({ 155: 0, 170: 300, 315: 300, 440: 57, 780: 1000 });
    expect(only(unclaimed).boxes[275]).toBeUndefined();
    expect(unclaimed.lossesCarriedForward).toBe(1000);
    expect(figures(unclaimed)).toEqual(["lossSetAgainstTotalProfits", "taxableTotalProfits", "corporationTax"]);

    const claimed = await deriveCompanyTax(company(), lossYear(), { claimLossAgainstTotalProfits: [1000] });
    expect(only(claimed).boxes).toMatchObject({ 275: 300, 315: 0, 440: 0, 780: 1000 });
    expect(claimed.lossesCarriedForward).toBe(700);
    expect(claimed.workbookDifferences).toEqual([]);
  });

  it("sets the losses of earlier years against the trading profit alone", async () => {
    const lines = [sale("2025-05-01", 10000), interest("2025-05-01", 300)];
    const some = await deriveCompanyTax(company(), lines, { lossesBroughtForward: 4000 });
    expect(only(some).boxes).toMatchObject({ 155: 10000, 160: 4000, 165: 6000, 235: 6300, 440: 1197 });
    const more = await deriveCompanyTax(company(), lines, { lossesBroughtForward: 14000 });
    expect(only(more).boxes).toMatchObject({ 160: 10000, 165: 0, 235: 300, 440: 57 });
    expect(more.lossesCarriedForward).toBe(4000);
  });

  it("carries no loss forward from the period in which the trade ends", async () => {
    const lines = [sale("2025-05-01", 1000), cost("2025-06-01", "legal-and-professional", 9000)];
    const ended = await deriveCompanyTax(company(), lines, { tradeCeased: true, lossesBroughtForward: 500 });
    expect(ended.lossesCarriedForward).toBe(0);
    expect(only(ended).losses).toMatchObject({ lossOfThePeriod: 8000, carriedForward: 0, endedWithTheTrade: 8500 });
    expect(only(ended).boxes[780]).toBe(8000);
    const goesOn = await deriveCompanyTax(company(), lines, { lossesBroughtForward: 500 });
    expect(goesOn.lossesCarriedForward).toBe(8500);
    expect(only(goesOn).losses.endedWithTheTrade).toBe(0);
  });

  it("takes a donation off total profits, in box 305, and never under nil", async () => {
    const donate = (amount) => cost("2025-05-02", "charitable-donations", amount);
    const answer = await deriveCompanyTax(company(), [sale("2025-05-01", 10000), donate(500)]);
    expect(only(answer).boxes).toMatchObject({ 155: 10000, 300: 10000, 305: 500, 315: 9500, 440: 1805 });
    expect(figures(answer)).toEqual(["qualifyingDonations", "tradingProfit"]);
    const above = only(await deriveCompanyTax(company(), [sale("2025-05-01", 100), donate(500)]));
    expect(above.boxes).toMatchObject({ 305: 100, 315: 0 });
    expect(above.boxes[780]).toBeUndefined();
  });

  it("refuses losses and a count that are no such thing, and a book of another product", async () => {
    await expect(deriveCompanyTax(company(), [TURNOVER], { lossesBroughtForward: -1 })).rejects.toThrow("nil or more");
    for (const [params, words] of [
      [{ associatedCompanies: [0.5] }, "associatedCompanies gives for each accounting period a count of companies"],
      [{ associatedCompanies: 1 }, "associatedCompanies is a list with one entry for each accounting period"],
      [{ associatedCompanies: [1, 2] }, "the book's year has 1: to 2026-03-31"],
      [{ claimLossAgainstTotalProfits: true }, "claimLossAgainstTotalProfits is a list with one entry for each accounting period"],
      [{ claimLossAgainstTotalProfits: [-1] }, "the amount of its trading loss that is claimed, nil or more"],
    ]) {
      await expect(deriveCompanyTax(company(), [TURNOVER], params)).rejects.toThrow(words);
    }
    await expect(deriveCompanyTax(company({ start: "2025-01-01" }), [TURNOVER], { associatedCompanies: [1] })).rejects.toThrow(
      "the book's year has 2: to 2025-12-31 and 2026-03-31",
    );
    const { book, lines } = loadDiyaGlData(resolve(ROOT, "app", "test", "fixtures", "loss-year", "se"));
    await expect(deriveCompanyTax(book, lines)).rejects.toThrow("Only a Company book");
  });
});

describe("the tax in the accounts", () => {
  it("moves the charge, the creditor and the reserves by the same amount", async () => {
    const { accounts, tax } = await deriveCompanyTax(company(), [sale("2025-05-01", 10000)], { lossesBroughtForward: 4000 });
    expect(tax).toBe(1140);
    expect(accounts.corporationTaxCharge).toEqual({ workbook: 1900, amount: 1140, difference: -760 });
    expect(accounts.corporationTaxCreditor).toEqual({ workbook: 1900, amount: 1140, difference: -760 });
    expect(accounts.reserves).toEqual({ workbook: 8100, amount: 8860, difference: 760 });
    expect(accounts.netAssets.amount).toBe(accounts.shareholdersFunds.amount);
    expect(accounts.deferredTaxProvision.difference).toBe(0);
  });

  it("works deferred tax from the special rate pool under FRS 102 Section 1A", async () => {
    // A press of £9,000, all allowed for tax, stands at £8,100: at 19% that is £1,539.
    const press = { assetID: "A-2", class: "plantMachinery", description: "Press", cost: 9000, acquiredDate: "2025-06-01" };
    const lines = [sale("2025-05-01", 40000), buy("2025-06-01", 9000, "A-2")];
    const plain = await deriveCompanyTax(company({ assets: [press], framework: "frs102-section-1a" }), lines);
    expect(plain.accounts.deferredTaxProvision).toEqual({ workbook: 1539, amount: 1539, difference: 0 });

    // With a van of £3,000 left for tax in the special rate pool, £180 is written off at 6%, and £2,820 is left.
    const held = { ...HELD_VAN, capitalAllowancePool: "special" };
    const { accounts, tax } = await deriveCompanyTax(company({ assets: [press, held], framework: "frs102-section-1a" }), lines);
    // Timing difference 8,100 + 2,750 - 2,820 = 8,030 at 19%.
    expect(accounts.deferredTaxProvision.amount).toBe(1525.7);
    expect(accounts.taxOnProfit.amount).toBe(pence(tax + 1525.7));
    for (const [name, { difference }] of Object.entries(accounts)) expect(difference, name).toBe(0);
  });
});

describe("the example company books", () => {
  const directories = execFileSync("git", ["ls-files", "examples/**/book.toml", "app/test/fixtures/loss-year/ltd/book.toml"], { cwd: ROOT })
    .toString()
    .trim()
    .split("\n")
    .map((file) => dirname(file));
  const companies = directories
    .map((dir) => ({ dir, ...loadDiyaGlData(resolve(ROOT, dir)) }))
    .filter(({ book }) => productOf(book) === "ltd");

  it.each(companies.map((one) => [one.dir, one]))("%s", async (_, { book, lines }) => {
    const taxData = await loadTaxDataForBook(book);
    const results = calculateFromDiyaGl(book, lines, "ltd", taxData, diyaGlToScenario(book, lines, "ltd"));
    const before = structuredClone(results);
    const answer = await companyTaxFromResults(book, lines, taxData, results);
    expect(results).toEqual(before);
    expect(answer).toEqual(await deriveCompanyTax(book, lines));
    expect(negativeNils(answer)).toEqual([]);

    const donations = ltdDonations(postedLines(linesTheYearCounts(book, lines)), diyaGlToScenario(book, lines, "ltd"));
    expect(pence(donations.reduce((total, { amount }) => total + amount, 0))).toBe(pence(results["MnthP&L"].B37));

    const { CorporationTax: sheet, CT600: form } = results;
    if (results["MnthP&L"].B37 !== 0) {
      expect(answer.workbookDifferences.length).toBeGreaterThan(0);
      for (const { figure, workbook, amount, reason } of answer.workbookDifferences) {
        expect(workbook, figure).not.toBe(amount);
        expect(reason, figure).toMatch(/^[A-Z].*\.$/);
      }
      return;
    }
    expect(answer.workbookDifferences).toEqual([]);
    const { boxes, profits, capitalAllowances } = only(answer);
    expect(pence(profits.tradingProfit)).toBe(pence(sheet.K22));
    expect(pence(capitalAllowances.net)).toBe(pence(sheet.K20));
    expect(boxes[315]).toBe(pence(Math.max(sheet.K28, 0)));
    expect(boxes[430]).toBe(pence(form.AJ131));
    expect(boxes[435] ?? 0).toBe(pence(form.Y133));
    expect(answer.tax).toBe(sheet.K35);
    for (const [name, { difference }] of Object.entries(answer.accounts)) expect(difference, name).toBe(0);
  });

  it("covers books that equal the workbook and books that part from it", () => {
    expect(companies.length).toBeGreaterThanOrEqual(10);
  });
});
