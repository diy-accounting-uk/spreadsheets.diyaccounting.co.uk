// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// account-codes.test.js — each chart gives every account it has one long
// code, and each long code one account; a long code means one thing on every
// chart; and the charts hold exactly the accounts the engine knows.

import { describe, expect, it } from "vitest";
import { ACCOUNT_CODES, accountOfLongCode, chartOfBook, longCodeOf } from "../lib/account-codes.js";
import { accountClasses } from "../lib/account-classes.js";
import { propertyAccount } from "../lib/property-accounts.js";
import {
  BST_PURCHASE_CODE_MAP,
  LTD_PURCHASE_CODE_MAP,
  LTD_SALES_CODE_MAP,
  SE_PURCHASE_CODE_MAP,
  TAXI_BST_PURCHASE_CODE_MAP,
  TAXI_PURCHASE_CODE_MAP,
} from "../lib/scenario-extractor.js";

const CHARTS = Object.keys(ACCOUNT_CODES);
const LONG_CODE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

// Every class of account each chart is read with: a Basic Sole Trader book on the taxi chart takes the taxi codes.
const CLASSES_OF_CHART = {
  ltd: [accountClasses("ltd")],
  se: [accountClasses("se")],
  bst: [accountClasses("bst")],
  taxi: [accountClasses("taxi"), accountClasses("bst", { purchaseCodeMap: TAXI_BST_PURCHASE_CODE_MAP })],
};
const classOf = (chart, account) => CLASSES_OF_CHART[chart].map((classes) => classes.get(account)).find(Boolean);

describe("the long codes", () => {
  it.each(CHARTS)("are one to one with the accounts of the %s chart, both ways", (chart) => {
    const entries = ACCOUNT_CODES[chart];
    expect(new Set(entries.map((entry) => entry.account)).size).toBe(entries.length);
    expect(new Set(entries.map((entry) => entry.longCode)).size).toBe(entries.length);
    for (const { account, longCode, name } of entries) {
      expect(longCodeOf(chart, account)).toBe(longCode);
      expect(accountOfLongCode(chart, longCode)).toBe(account);
      expect(longCode).toMatch(LONG_CODE);
      expect(name, longCode).toBeTruthy();
    }
  });

  it.each(CHARTS)("cover exactly the accounts of the %s chart, each in the table a book declares it in", (chart) => {
    const known = new Map(
      CLASSES_OF_CHART[chart].flatMap((classes) => [...classes].map(([account, entry]) => [account, entry.chartTable])),
    );
    expect(Object.fromEntries(ACCOUNT_CODES[chart].map((entry) => [entry.account, entry.chartTable]))).toEqual(Object.fromEntries(known));
  });

  it("cover every number of the sales and purchase code maps", () => {
    const maps = [
      ["ltd", LTD_SALES_CODE_MAP],
      ["ltd", LTD_PURCHASE_CODE_MAP],
      ["se", SE_PURCHASE_CODE_MAP],
      ["bst", BST_PURCHASE_CODE_MAP],
      ["taxi", TAXI_PURCHASE_CODE_MAP],
      ["taxi", TAXI_BST_PURCHASE_CODE_MAP],
    ];
    for (const [chart, map] of maps) expect(Object.keys(map).filter((account) => !longCodeOf(chart, account))).toEqual([]);
  });

  it("mean one thing on every chart: one name, one class and one side", () => {
    const meanings = new Map();
    for (const chart of CHARTS) {
      for (const { account, longCode, name } of ACCOUNT_CODES[chart]) {
        const { accountClass, normalSide } = classOf(chart, account);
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
      for (const { account, longCode } of ACCOUNT_CODES[chart]) {
        const location = propertyAccount(account)?.location;
        expect(/^(uk|foreign)-property-/.exec(longCode)?.[1], longCode).toBe(location);
      }
    }
    expect(longCodeOf("se", "6501")).toBe("uk-property-repairs-and-maintenance");
    expect(longCodeOf("bst", "6551")).toBe("foreign-property-repairs-and-maintenance");
    expect(longCodeOf("ltd", "4100")).toBeUndefined();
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
    expect(chartOfBook({})).toBeUndefined();
  });
});
