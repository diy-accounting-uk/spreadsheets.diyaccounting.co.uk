// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// account-codes.test.js — each chart gives every account it has one long
// code, and each long code one account; a long code means one thing on every
// chart; and the charts hold exactly the accounts the engine knows.

import { describe, expect, it } from "vitest";
import { ACCOUNT_CODES, accountOfLongCode, accountOnChart, chartOfBook, isOnChart, longCodeOf } from "../lib/account-codes.js";
import { accountClasses } from "../lib/account-classes.js";
import { propertyAccount } from "../lib/property-accounts.js";
import {
  BST_PURCHASE_CODE_MAP,
  LTD_PURCHASE_CODE_MAP,
  LTD_SALES_CODE_MAP,
  SE_PURCHASE_CODE_MAP,
  TAXI_PURCHASE_CODE_MAP,
} from "../lib/scenario-extractor.js";

const CHARTS = Object.keys(ACCOUNT_CODES);
const LONG_CODE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

// A Basic Sole Trader book may be kept on the taxi chart, so its classes hold the accounts of both.
const PRODUCTS_OF_CHART = { ltd: ["ltd"], se: ["se"], bst: ["bst"], taxi: ["taxi", "bst"] };
const classOf = (chart, longCode) => PRODUCTS_OF_CHART[chart].map((product) => accountClasses(product).get(longCode)).find(Boolean);

// The accounts that a chart reads and no column of its product takes: suspense, which a Company clears to nil, and
// entertainment, which a sole trader's quarterly update reports and the single-file workbooks have no code for.
const WITHOUT_A_CLASS = { ltd: ["suspense-account"], se: [], bst: ["business-entertainment"], taxi: ["business-entertainment"] };

describe("the long codes", () => {
  it.each(CHARTS)("are one to one with the accounts of the %s chart, both ways", (chart) => {
    const entries = ACCOUNT_CODES[chart];
    expect(new Set(entries.map((entry) => entry.account)).size).toBe(entries.length);
    expect(new Set(entries.map((entry) => entry.longCode)).size).toBe(entries.length);
    for (const { account, longCode, name } of entries) {
      expect(longCodeOf(chart, account)).toBe(longCode);
      expect(accountOfLongCode(chart, longCode)).toBe(longCode);
      expect(longCode).toMatch(LONG_CODE);
      expect(name, longCode).toBeTruthy();
    }
  });

  it.each(CHARTS)("cover exactly the accounts of the %s chart, each in the table a book declares it in", (chart) => {
    for (const { longCode, chartTable } of ACCOUNT_CODES[chart]) {
      if (WITHOUT_A_CLASS[chart].includes(longCode)) expect(classOf(chart, longCode), longCode).toBeUndefined();
      else expect(classOf(chart, longCode)?.chartTable, longCode).toBe(chartTable);
    }
    const charts = chart === "bst" ? ["bst", "taxi"] : [chart];
    expect([...accountClasses(chart).keys()].filter((account) => !charts.some((name) => isOnChart(name, account)))).toEqual([]);
  });

  it("cover every account of the sales and purchase code maps", () => {
    const maps = [
      ["ltd", LTD_SALES_CODE_MAP],
      ["ltd", LTD_PURCHASE_CODE_MAP],
      ["se", SE_PURCHASE_CODE_MAP],
      ["taxi", TAXI_PURCHASE_CODE_MAP],
    ];
    for (const [chart, map] of maps) expect(Object.keys(map).filter((account) => !isOnChart(chart, account))).toEqual([]);
    const onNeither = (account) => !isOnChart("bst", account) && !isOnChart("taxi", account);
    expect(Object.keys(BST_PURCHASE_CODE_MAP).filter(onNeither)).toEqual([]);
    for (const { longCode, chartTable } of [...ACCOUNT_CODES.bst, ...ACCOUNT_CODES.taxi]) {
      if (chartTable !== "purchases" || propertyAccount(longCode) || longCode === "business-entertainment") continue;
      expect(BST_PURCHASE_CODE_MAP[longCode], longCode).toBeTruthy();
    }
  });

  it("mean one thing on every chart: one name, one class and one side", () => {
    const meanings = new Map();
    for (const chart of CHARTS) {
      for (const { account, longCode, name } of ACCOUNT_CODES[chart]) {
        if (WITHOUT_A_CLASS[chart].includes(longCode)) continue;
        const { accountClass, normalSide } = classOf(chart, longCode);
        const meaning = JSON.stringify({ name, accountClass, normalSide });
        expect(meanings.get(longCode) ?? meaning, `${chart} ${account} ${longCode}`).toBe(meaning);
        meanings.set(longCode, meaning);
      }
    }
    const names = [...meanings.values()].map((meaning) => JSON.parse(meaning).name);
    expect(new Set(names).size).toBe(names.length);
  });

  it("tell apart what one number means on two charts", () => {
    expect(CHARTS.map((chart) => longCodeOf(chart, "5100"))).toEqual(["directors-wages", "directors-wages", "directors-wages", "fuel"]);
    expect(CHARTS.map((chart) => longCodeOf(chart, "5801"))).toEqual([
      "charitable-donations",
      "other-expenses",
      "bad-debts-expense",
      undefined,
    ]);
    expect(longCodeOf("ltd", "0010-depreciation")).toBe("plant-and-machinery-depreciation");
  });

  it("name a property account with its location first, and no Company account so", () => {
    for (const chart of CHARTS) {
      for (const { longCode } of ACCOUNT_CODES[chart]) {
        const location = propertyAccount(longCode)?.location;
        expect(/^(uk|foreign)-property-/.exec(longCode)?.[1], longCode).toBe(location);
      }
    }
    expect(longCodeOf("se", "6501")).toBe("uk-property-repairs-and-maintenance");
    expect(longCodeOf("bst", "6551")).toBe("foreign-property-repairs-and-maintenance");
    expect(longCodeOf("ltd", "4100")).toBeUndefined();
  });
});

describe("an account that a chart does not have", () => {
  it("is refused by its long code, with the chart's name", () => {
    expect(() => accountOfLongCode("se", "trade-debtors")).toThrow('"trade-debtors" is not an account of the se chart');
    expect(() => accountOfLongCode("ltd", "1300")).toThrow('"1300" is not an account of the ltd chart');
  });

  it("has a counterpart where the other chart has the same number", () => {
    expect(accountOnChart("ltd", "se", "casual-wages")).toBe("wages-and-salaries");
    expect(accountOnChart("ltd", "bst", "subcontractors")).toBe("direct-costs");
    expect(accountOnChart("ltd", "se", "current-account")).toBe("current-account");
    expect(accountOnChart("ltd", "bst", "trade-debtors")).toBeUndefined();
  });
});

describe("chartOfBook", () => {
  const book = (product, purchases, sales = ["4000"]) => {
    const declare = (accounts) => Object.fromEntries(accounts.map((account) => [account, { accountMainDescription: "x" }]));
    return { entityInformation: { "diya-gl:product": product }, accounts: { sales: declare(sales), purchases: declare(purchases) } };
  };

  it("is the product's own chart, and the taxi chart for a Basic Sole Trader book kept on it", () => {
    expect(chartOfBook(book("Company", ["5000"]))).toBe("ltd");
    expect(chartOfBook(book("SelfEmployed", ["5000"]))).toBe("se");
    expect(chartOfBook(book("TaxiDriver", ["5100"]))).toBe("taxi");
    expect(chartOfBook(book("BasicSoleTrader", ["5000", "5801", "6501"]))).toBe("bst");
    expect(chartOfBook(book("BasicSoleTrader", ["5100", "7000", "6501"]))).toBe("taxi");
    expect(chartOfBook(book("BasicSoleTrader", ["fuel", "general-admin", "uk-property-travel-expenses"], ["fares"]))).toBe("taxi");
    expect(chartOfBook(book("BasicSoleTrader", ["general-admin"], ["sales-product-a"]))).toBe("bst");
    expect(chartOfBook(book("BasicSoleTrader", ["5100", "7000", "9999"]))).toBe("taxi");
    expect(chartOfBook({})).toBeUndefined();
  });
});
