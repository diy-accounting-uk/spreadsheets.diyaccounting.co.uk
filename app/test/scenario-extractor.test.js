// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, it, expect } from "vitest";
import { parse as parseTOML } from "smol-toml";
import {
  getMonthKey,
  buildOpeningBalance,
  escapeTomlString,
  computeNetSales,
  computeSpreadsheetNetSales,
  computeGrossSales,
  filterBst,
  filterAdvanced,
  filterFull,
  buildGrouped,
  formatScenarioToml,
  countGrouped,
  LTD_SALES_CODE_MAP,
  BST_PURCHASE_CODE_MAP,
  SE_PURCHASE_CODE_MAP,
  LTD_PURCHASE_CODE_MAP,
  MONTH_ORDER,
  bstAccountFilter,
  seAccountFilter,
  fullAccountFilter,
  TAXI_PURCHASE_CODE_MAP,
  assertPurchaseCodesCoverChart,
  withoutDirectorPayroll,
  monthlySalesTotals,
  takingsOnlySales,
  fixedAssetAdditions,
  totalsByCode,
  bstExpectedFigures,
  taxiExpectedFigures,
  buildSubsetBook,
  isStraddlingLine,
  splitStraddlingLines,
  straddlingPeriodLabel,
  deriveStraddlingEntries,
  signedAmount,
} from "../lib/scenario-extractor.js";

// ── getMonthKey ────────────────────────────────────────────────────────────

describe("getMonthKey", () => {
  it("maps April dates to apr", () => {
    expect(getMonthKey("2025-04-15")).toBe("apr");
  });

  it("maps January dates to jan", () => {
    expect(getMonthKey("2026-01-10")).toBe("jan");
  });

  it("maps March dates to mar", () => {
    expect(getMonthKey("2026-03-31")).toBe("mar");
  });

  it("maps December dates to dec", () => {
    expect(getMonthKey("2025-12-25")).toBe("dec");
  });
});

// ── escapeTomlString ───────────────────────────────────────────────────────

describe("escapeTomlString", () => {
  it("escapes backslashes", () => {
    expect(escapeTomlString("a\\b")).toBe("a\\\\b");
  });

  it("escapes double quotes", () => {
    expect(escapeTomlString('say "hello"')).toBe('say \\"hello\\"');
  });

  it("leaves clean strings unchanged", () => {
    expect(escapeTomlString("hello world")).toBe("hello world");
  });
});

// ── signedAmount ───────────────────────────────────────────────────────────

describe("signedAmount", () => {
  it("returns an ordinary line's amount unchanged", () => {
    expect(signedAmount({ amount: 100 })).toBe(100);
  });

  it("negates a credit note against a sale", () => {
    expect(signedAmount({ sourceJournalID: "sales", accountMainID: "sales-product-a", amount: 20, documentType: "credit-note" })).toBe(-20);
  });

  it("negates a credit note against a purchase", () => {
    expect(
      signedAmount({ sourceJournalID: "purchases", accountMainID: "equipment-hire", amount: 160.22, documentType: "credit-note" }),
    ).toBe(-160.22);
  });

  it("negates a bad debt written off (bad-debts-written-off), which the templates book as a negative sale", () => {
    expect(
      signedAmount({ sourceJournalID: "sales", accountMainID: "bad-debts-written-off", amount: 360, documentType: "credit-note" }),
    ).toBe(-360);
  });

  it("negates a credit note against a fixed-asset disposal (fixed-asset-sales)", () => {
    expect(signedAmount({ sourceJournalID: "sales", accountMainID: "fixed-asset-sales", amount: 500, documentType: "credit-note" })).toBe(
      -500,
    );
  });
});

// ── computeGrossSales ──────────────────────────────────────────────────────

describe("computeGrossSales", () => {
  it("sums amounts directly", () => {
    const lines = [{ amount: 100 }, { amount: 200 }, { amount: 300 }];
    expect(computeGrossSales(lines)).toBe(600);
  });

  it("returns 0 for empty array", () => {
    expect(computeGrossSales([])).toBe(0);
  });

  it("nets a credit note against the sale it refunds", () => {
    const lines = [
      { sourceJournalID: "sales", accountMainID: "sales-product-a", amount: 20 },
      { sourceJournalID: "sales", accountMainID: "sales-product-a", amount: 20, documentType: "credit-note" },
    ];
    expect(computeGrossSales(lines)).toBe(0);
  });
});

// ── computeSpreadsheetNetSales ─────────────────────────────────────────────

describe("computeSpreadsheetNetSales", () => {
  it("divides all amounts by 1.2", () => {
    const lines = [{ amount: 1200 }, { amount: 2400 }];
    // 1200/1.2 + 2400/1.2 = 1000 + 2000 = 3000
    expect(computeSpreadsheetNetSales(lines)).toBe(3000);
  });
});

// ── computeNetSales ────────────────────────────────────────────────────────

describe("computeNetSales", () => {
  it("uses per-line taxRate", () => {
    const lines = [
      { amount: 120, taxRate: 0.2 },
      { amount: 100, taxRate: 0 },
    ];
    // 120/1.2 + 100/1.0 = 100 + 100 = 200
    expect(computeNetSales(lines)).toBe(200);
  });

  it("defaults to 0 taxRate when missing", () => {
    const lines = [{ amount: 500 }];
    expect(computeNetSales(lines)).toBe(500);
  });
});

// ── filterBst ──────────────────────────────────────────────────────────────

describe("filterBst", () => {
  it("includes BST sales accounts", () => {
    const lines = [
      { sourceJournalID: "sales", accountMainID: "sales-product-a" },
      { sourceJournalID: "sales", accountMainID: "fixed-asset-sales" }, // FA sales, excluded
    ];
    expect(filterBst(lines)).toHaveLength(1);
  });

  it("includes BST purchase accounts", () => {
    const lines = [
      { sourceJournalID: "purchases", accountMainID: "stock-and-materials" },
      { sourceJournalID: "purchases", accountMainID: "9999" }, // unknown
    ];
    expect(filterBst(lines)).toHaveLength(1);
  });

  it("excludes bank and payroll", () => {
    const lines = [
      { sourceJournalID: "bank", accountMainID: "current-account" },
      { sourceJournalID: "payroll", accountMainID: "vat-liability" },
    ];
    expect(filterBst(lines)).toHaveLength(0);
  });
});

// ── filterAdvanced ─────────────────────────────────────────────────────────

describe("filterAdvanced", () => {
  it("includes sales with LTD sales code map", () => {
    const lines = [{ sourceJournalID: "sales", accountMainID: "sales-product-a" }];
    expect(filterAdvanced(lines)).toHaveLength(1);
  });

  it("includes bank for current and cash accounts only", () => {
    const lines = [
      { "sourceJournalID": "bank", "diya-gl:bankAccountID": "current-account" }, // current
      { "sourceJournalID": "bank", "diya-gl:bankAccountID": "savings-account" }, // savings, excluded
    ];
    expect(filterAdvanced(lines)).toHaveLength(1);
  });

  it("includes payroll", () => {
    const lines = [{ sourceJournalID: "payroll" }];
    expect(filterAdvanced(lines)).toHaveLength(1);
  });
});

// ── filterFull ─────────────────────────────────────────────────────────────

describe("filterFull", () => {
  it("returns all lines", () => {
    const lines = [{ a: 1 }, { b: 2 }];
    const result = filterFull(lines);
    expect(result).toHaveLength(2);
    expect(result).not.toBe(lines); // returns a copy
  });
});

// ── buildGrouped ───────────────────────────────────────────────────────────

describe("buildGrouped", () => {
  it("groups sales by month with code from LTD_SALES_CODE_MAP", () => {
    const lines = [
      { sourceJournalID: "sales", accountMainID: "sales-product-a", postingDate: "2025-04-15", detailComment: "Client A", amount: 1000 },
    ];
    const { sales } = buildGrouped(lines, BST_PURCHASE_CODE_MAP);
    expect(sales.apr).toHaveLength(1);
    expect(sales.apr[0].code).toBe("a");
    expect(sales.apr[0].customer).toBe("Client A");
  });

  it("groups purchases by month with code from provided map", () => {
    const lines = [
      {
        sourceJournalID: "purchases",
        accountMainID: "stock-and-materials",
        postingDate: "2025-05-10",
        detailComment: "Supplier X",
        amount: 500,
      },
    ];
    const { purchases } = buildGrouped(lines, BST_PURCHASE_CODE_MAP);
    expect(purchases.may).toHaveLength(1);
    expect(purchases.may[0].code).toBe("s");
  });

  it("leaves account, reference and description off a sale or purchase when carriesSourceFields is off", () => {
    const lines = [
      {
        sourceJournalID: "sales",
        accountMainID: "sales-product-a",
        postingDate: "2025-04-15",
        detailComment: "Client A",
        documentReference: "INV-1",
        lineItemComment: "Widgets",
        amount: 1000,
      },
    ];
    const { sales } = buildGrouped(lines, BST_PURCHASE_CODE_MAP);
    expect(sales.apr[0].account).toBeUndefined();
    expect(sales.apr[0].reference).toBeUndefined();
    expect(sales.apr[0].description).toBeUndefined();
  });

  it("carries account, reference and description onto a sale and a purchase when carriesSourceFields is on", () => {
    const lines = [
      {
        sourceJournalID: "sales",
        accountMainID: "sales-product-a",
        postingDate: "2025-04-15",
        detailComment: "Client A",
        documentReference: "INV-1",
        lineItemComment: "Widgets",
        amount: 1000,
      },
      {
        sourceJournalID: "purchases",
        accountMainID: "stock-and-materials",
        postingDate: "2025-05-10",
        detailComment: "Supplier X",
        documentReference: "PO-2",
        lineItemComment: "Materials",
        amount: 500,
      },
    ];
    const { sales, purchases } = buildGrouped(lines, BST_PURCHASE_CODE_MAP, { carriesSourceFields: true });
    expect(sales.apr[0].account).toBe("sales-product-a");
    expect(sales.apr[0].reference).toBe("INV-1");
    expect(sales.apr[0].description).toBe("Widgets");
    expect(purchases.may[0].account).toBe("stock-and-materials");
    expect(purchases.may[0].reference).toBe("PO-2");
    expect(purchases.may[0].description).toBe("Materials");
  });

  it("groups bank transactions by account and month", () => {
    const lines = [
      {
        "sourceJournalID": "bank",
        "diya-gl:bankAccountID": "current-account",
        "diya-gl:bankCode": "si",
        "debitCreditCode": "C",
        "postingDate": "2025-06-01",
        "detailComment": "Payment",
        "amount": 200,
        "lineItemComment": "Invoice 123",
      },
    ];
    const { bank } = buildGrouped(lines, BST_PURCHASE_CODE_MAP);
    expect(bank["current-account"].jun).toHaveLength(1);
    expect(bank["current-account"].jun[0].code).toBe("si");
    expect(bank["current-account"].jun[0].direction).toBe("out");
  });

  it("writes a credit note's amount negative -- the mechanism the Sales sheet reads: app/products/bst.js writes sheet[`F${row}`] = tx.amount directly, with no separate refund column, so a negative amount here is what nets the sheet's own SUM", () => {
    const lines = [
      { sourceJournalID: "sales", accountMainID: "sales-product-a", postingDate: "2025-04-15", detailComment: "Client A", amount: 1000 },
      {
        sourceJournalID: "sales",
        accountMainID: "sales-product-a",
        postingDate: "2025-05-20",
        detailComment: "Client A refund",
        amount: 1000,
        documentType: "credit-note",
      },
    ];
    const { sales } = buildGrouped(lines, BST_PURCHASE_CODE_MAP);
    expect(sales.apr[0].amount).toBe(1000);
    expect(sales.may[0].amount).toBe(-1000);
  });

  it("writes a bad debt written off as a negative sale under code 'o'", () => {
    const lines = [
      {
        sourceJournalID: "sales",
        accountMainID: "bad-debts-written-off",
        postingDate: "2025-04-15",
        detailComment: "Bad debt",
        amount: 360,
        documentType: "credit-note",
      },
    ];
    const { sales } = buildGrouped(lines, BST_PURCHASE_CODE_MAP);
    expect(sales.apr[0].amount).toBe(-360);
    expect(sales.apr[0].code).toBe("o");
  });

  it("nets a supplier's credit note in the grouped purchases journal the same way", () => {
    const lines = [
      {
        sourceJournalID: "purchases",
        accountMainID: "stock-and-materials",
        postingDate: "2025-05-10",
        detailComment: "Supplier X",
        amount: 500,
      },
      {
        sourceJournalID: "purchases",
        accountMainID: "stock-and-materials",
        postingDate: "2025-06-01",
        detailComment: "Supplier X credit",
        amount: 500,
        documentType: "credit-note",
      },
    ];
    const { purchases } = buildGrouped(lines, BST_PURCHASE_CODE_MAP);
    expect(purchases.may[0].amount).toBe(500);
    expect(purchases.jun[0].amount).toBe(-500);
  });

  it("the workbook's own grouped total agrees with the book check's total -- the same sale-and-refund pair nets to the same figure either way", () => {
    const lines = [
      { sourceJournalID: "sales", accountMainID: "sales-product-a", postingDate: "2025-04-15", detailComment: "Client A", amount: 2000 },
      {
        sourceJournalID: "sales",
        accountMainID: "sales-product-a",
        postingDate: "2025-04-20",
        detailComment: "Client A refund",
        amount: 2000,
        documentType: "credit-note",
      },
    ];
    const { sales } = buildGrouped(lines, BST_PURCHASE_CODE_MAP);
    const workbookTotal = sales.apr.reduce((sum, tx) => sum + tx.amount, 0);
    expect(workbookTotal).toBe(computeGrossSales(lines));
    expect(workbookTotal).toBe(0);
  });

  it("leaves a bank line with no debit/credit code out of the grouped bank book, without throwing", () => {
    const lines = [
      {
        "sourceJournalID": "bank",
        "diya-gl:bankAccountID": "current-account",
        "diya-gl:bankCode": "si",
        "postingDate": "2025-06-01",
        "detailComment": "Payment",
        "amount": 200,
      },
    ];
    const { bank } = buildGrouped(lines, BST_PURCHASE_CODE_MAP);
    expect(bank["current-account"]).toBeUndefined();
  });
});

// ── formatScenarioToml ─────────────────────────────────────────────────────

describe("formatScenarioToml", () => {
  const minimalMetadata = {
    name: "Test scenario",
    description: "A test",
    product: "bst",
    tax_regime: "se",
  };
  const emptyGrouped = { sales: {}, purchases: {}, bank: {} };
  const minimalExpected = { total_sales: 1000 };

  it("includes metadata section", () => {
    const toml = formatScenarioToml(minimalMetadata, emptyGrouped, minimalExpected);
    expect(toml).toContain("[metadata]");
    expect(toml).toContain('name = "Test scenario"');
    expect(toml).toContain('product = "bst"');
  });

  it("includes expected section", () => {
    const toml = formatScenarioToml(minimalMetadata, emptyGrouped, minimalExpected);
    expect(toml).toContain("[expected]");
    expect(toml).toContain("total_sales = 1000");
  });

  it("includes business details when provided", () => {
    const meta = { ...minimalMetadata, business: { name: "Acme", postcode: "SW1A 1AA" } };
    const toml = formatScenarioToml(meta, emptyGrouped, minimalExpected);
    expect(toml).toContain("[business]");
    expect(toml).toContain('name = "Acme"');
  });

  it("includes sales transactions by month", () => {
    const grouped = {
      sales: { apr: [{ date: "2025-04-15", customer: "Client", code: "a", amount: 500 }] },
      purchases: {},
      bank: {},
    };
    const toml = formatScenarioToml(minimalMetadata, grouped, minimalExpected);
    expect(toml).toContain("[[sales.apr]]");
    expect(toml).toContain("date = 2025-04-15");
    expect(toml).toContain('customer = "Client"');
  });

  it("writes a sale's reference, description and account when the transaction carries them", () => {
    const grouped = {
      sales: {
        apr: [
          {
            date: "2025-04-15",
            customer: "Client",
            reference: "INV-1",
            description: "Widgets",
            code: "a",
            amount: 500,
            account: "sales-product-a",
          },
        ],
      },
      purchases: {},
      bank: {},
    };
    const toml = formatScenarioToml(minimalMetadata, grouped, minimalExpected);
    expect(toml).toContain('reference = "INV-1"');
    expect(toml).toContain('description = "Widgets"');
    expect(toml).toContain('account = "sales-product-a"');
  });

  it("writes a purchase's reference, description and account when the transaction carries them", () => {
    const grouped = {
      sales: {},
      purchases: {
        may: [
          {
            date: "2025-05-10",
            supplier: "Supplier X",
            reference: "PO-2",
            description: "Materials",
            code: "s",
            amount: 500,
            account: "stock-and-materials",
          },
        ],
      },
      bank: {},
    };
    const toml = formatScenarioToml(minimalMetadata, grouped, minimalExpected);
    expect(toml).toContain('reference = "PO-2"');
    expect(toml).toContain('description = "Materials"');
    expect(toml).toContain('account = "stock-and-materials"');
  });

  it("includes stock section when opening_stock is set", () => {
    const expected = { ...minimalExpected, opening_stock: 10000, closing_stock: 6000 };
    const toml = formatScenarioToml(minimalMetadata, emptyGrouped, expected);
    expect(toml).toContain("[stock]");
    expect(toml).toContain("opening = 10000");
    expect(toml).toContain("closing = 6000");
  });

  it("includes opening balance for Ltd", () => {
    const expected = { ...minimalExpected, opening_balance: { share_capital: 100 } };
    const toml = formatScenarioToml(minimalMetadata, emptyGrouped, expected);
    expect(toml).toContain("[opening_balance]");
    expect(toml).toContain("share_capital = 100");
  });

  it("writes fixed asset cost and depreciation as separate opening balance sub-tables", () => {
    const expected = {
      ...minimalExpected,
      opening_balance: {
        share_capital: 100,
        fixed_asset_cost: { motor_vehicles: 30000 },
        fixed_asset_depreciation: { motor_vehicles: 9828 },
      },
    };
    const toml = formatScenarioToml(minimalMetadata, emptyGrouped, expected);
    const parsed = parseTOML(toml).opening_balance;
    expect(parsed.share_capital).toBe(100);
    expect(parsed.fixed_asset_cost.motor_vehicles).toBe(30000);
    expect(parsed.fixed_asset_depreciation.motor_vehicles).toBe(9828);
  });

  it("escapes special characters in strings", () => {
    const meta = { ...minimalMetadata, business: { name: 'Smith & "Co"' } };
    const toml = formatScenarioToml(meta, emptyGrouped, minimalExpected);
    expect(toml).toContain('name = "Smith & \\"Co\\""');
  });
});

// ── buildOpeningBalance ────────────────────────────────────────────────────

describe("buildOpeningBalance", () => {
  const openingLine = (accountMainID, amount, debitCreditCode) => ({
    sourceJournalID: "journal",
    documentReference: "OB-001",
    entryNumber: "TXN-0001",
    postingDate: "2025-04-01",
    accountMainID,
    amount,
    debitCreditCode,
  });

  it("splits fixed assets into cost and accumulated depreciation per asset class", () => {
    const ob = buildOpeningBalance([
      openingLine("motor-vehicles", 30000, "D"),
      openingLine("motor-vehicles", 9828, "C"),
      openingLine("computer-equipment", 3000, "D"),
      openingLine("computer-equipment", 270, "C"),
    ]);
    expect(ob.fixed_asset_cost).toEqual({ motor_vehicles: 30000, computer_technology: 3000 });
    expect(ob.fixed_asset_depreciation).toEqual({ motor_vehicles: 9828, computer_technology: 270 });
  });

  it("reports liabilities and capital as positive figures", () => {
    const ob = buildOpeningBalance([
      openingLine("directors-loan-account", 20000, "C"),
      openingLine("share-capital", 100, "C"),
      openingLine("retained-earnings", 45702, "C"),
    ]);
    expect(ob.directors_loan).toBe(20000);
    expect(ob.share_capital).toBe(100);
    expect(ob.retained_earnings).toBe(45702);
  });

  it("ignores in-year journals that are not opening balances", () => {
    const stockAdjustment = {
      sourceJournalID: "journal",
      documentReference: "JNL-001",
      entryNumber: "TXN-0703",
      postingDate: "2026-03-31",
      accountMainID: "stock",
      amount: 4000,
      debitCreditCode: "C",
    };
    const ob = buildOpeningBalance([openingLine("stock", 10000, "D"), stockAdjustment]);
    expect(ob.stock).toBe(10000);
  });

  it("throws when an opening line posts to an account with no balance sheet row", () => {
    expect(() => buildOpeningBalance([openingLine("stock-and-materials", 1000, "D")])).toThrow(/stock-and-materials/);
  });

  it("returns an empty object for a book with no opening journal", () => {
    expect(buildOpeningBalance([{ sourceJournalID: "sales", accountMainID: "sales-product-a", amount: 100 }])).toEqual({});
  });
});

// ── countGrouped ───────────────────────────────────────────────────────────

describe("countGrouped", () => {
  it("counts sales, purchases, and bank transactions", () => {
    const grouped = {
      sales: { apr: [1, 2], may: [3] },
      purchases: { apr: [1] },
      bank: { "current-account": { apr: [1, 2, 3] } },
    };
    const counts = countGrouped(grouped);
    expect(counts.s).toBe(3);
    expect(counts.p).toBe(1);
    expect(counts.b).toBe(3);
  });

  it("returns zeros for empty grouped data", () => {
    const counts = countGrouped({ sales: {}, purchases: {}, bank: {} });
    expect(counts).toEqual({ s: 0, p: 0, b: 0 });
  });
});

// ── Code map coverage ──────────────────────────────────────────────────────

describe("code maps", () => {
  it("LTD_SALES_CODE_MAP covers the seven sales accounts", () => {
    expect(Object.keys(LTD_SALES_CODE_MAP)).toHaveLength(7);
    expect(LTD_SALES_CODE_MAP["sales-product-a"]).toBe("a");
    expect(LTD_SALES_CODE_MAP["fixed-asset-sales"]).toBe("fs");
  });

  it("BST_PURCHASE_CODE_MAP maps fixed-asset-purchases to f (fixed assets)", () => {
    expect(BST_PURCHASE_CODE_MAP["fixed-asset-purchases"]).toBe("f");
  });

  it("SE_PURCHASE_CODE_MAP maps directors-wages to w (directors wages -> employee)", () => {
    expect(SE_PURCHASE_CODE_MAP["directors-wages"]).toBe("w");
  });

  it("LTD_PURCHASE_CODE_MAP maps interest-payable to l (loan interest -> legal)", () => {
    expect(LTD_PURCHASE_CODE_MAP["interest-payable"]).toBe("l");
  });
});

// ── Account filters ────────────────────────────────────────────────────────

describe("bstAccountFilter", () => {
  it("filters to BST sales and purchase accounts", () => {
    const accounts = {
      sales: { "sales-product-a": { accountMainDescription: "Sales A" }, "fixed-asset-sales": { accountMainDescription: "FA Sales" } },
      purchases: { "stock-and-materials": { accountMainDescription: "Stock" }, "9999": { accountMainDescription: "Unknown" } },
    };
    const filtered = bstAccountFilter(accounts);
    expect(Object.keys(filtered.sales)).toEqual(["sales-product-a"]);
    expect(Object.keys(filtered.purchases)).toEqual(["stock-and-materials"]);
  });
});

describe("seAccountFilter", () => {
  it("includes all sales but filters purchases and bank", () => {
    const accounts = {
      sales: { "sales-product-a": {}, "fixed-asset-sales": {} },
      purchases: { "stock-and-materials": {}, "9999": {} },
      bank: { "current-account": {}, "savings-account": {} },
    };
    const filtered = seAccountFilter(accounts);
    expect(Object.keys(filtered.sales)).toHaveLength(2); // all sales
    expect(Object.keys(filtered.purchases)).toEqual(["stock-and-materials"]);
    expect(Object.keys(filtered.bank)).toEqual(["current-account"]);
  });
});

// ── MONTH_ORDER ────────────────────────────────────────────────────────────

describe("MONTH_ORDER", () => {
  it("starts with apr and ends with mar", () => {
    expect(MONTH_ORDER[0]).toBe("apr");
    expect(MONTH_ORDER[11]).toBe("mar");
    expect(MONTH_ORDER).toHaveLength(12);
  });
});

// ── Per-chart purchase code maps ───────────────────────────────────────────

describe("taxi purchase code maps", () => {
  it("reads fuel as the taxi's own column and as a Basic Sole Trader's motor expenses", () => {
    expect(TAXI_PURCHASE_CODE_MAP["fuel"]).toBe("d");
    expect(BST_PURCHASE_CODE_MAP["fuel"]).toBe("m");
  });

  it("puts fixed asset purchases on f, and the taxi's legal fees on l", () => {
    expect(TAXI_PURCHASE_CODE_MAP["fixed-asset-purchases"]).toBe("f");
    expect(BST_PURCHASE_CODE_MAP["fixed-asset-purchases"]).toBe("f");
    expect(TAXI_PURCHASE_CODE_MAP["legal-and-professional"]).toBe("l");
  });
});

describe("assertPurchaseCodesCoverChart", () => {
  const book = { accounts: { purchases: { "stock-and-materials": {}, "direct-costs": {} } } };

  it("passes when every purchase account has a code", () => {
    expect(() => assertPurchaseCodesCoverChart(book, BST_PURCHASE_CODE_MAP, "BST_PURCHASE_CODE_MAP")).not.toThrow();
  });

  it("names the accounts the map has no code for", () => {
    expect(() =>
      assertPurchaseCodesCoverChart({ accounts: { purchases: { "stock-and-materials": {}, "8888": {} } } }, BST_PURCHASE_CODE_MAP, "map"),
    ).toThrow(/map has no code letter for purchase account 8888/);
  });
});

// ── Sole trader adaptation ─────────────────────────────────────────────────

describe("withoutDirectorPayroll", () => {
  const book = {
    employees: [
      { employeeID: "EMP001", isDirector: true },
      { employeeID: "EMP002", isDirector: false },
    ],
  };
  const lines = [
    { "sourceJournalID": "payroll", "diya-gl:employeeID": "EMP001", "amount": 1048 },
    { "sourceJournalID": "payroll", "diya-gl:employeeID": "EMP002", "amount": 1500 },
    { sourceJournalID: "purchases", amount: 60 },
  ];

  it("drops the director's payslips and keeps the staff's", () => {
    const kept = withoutDirectorPayroll(lines, book);
    expect(kept.map((line) => line.amount)).toEqual([1500, 60]);
  });
});

// ── Takings ────────────────────────────────────────────────────────────────

describe("monthlySalesTotals", () => {
  const salesLines = [
    { postingDate: "2025-04-07", amount: 174 },
    { postingDate: "2025-04-25", amount: 226 },
    { postingDate: "2025-05-06", amount: 100 },
  ];

  it("totals each month and dates it on the month's last taking", () => {
    expect(monthlySalesTotals(salesLines)).toEqual([
      { date: "2025-04-25", amount: 400 },
      { date: "2025-05-06", amount: 100 },
    ]);
  });
});

describe("takingsOnlySales", () => {
  it("leaves a sales row carrying nothing but its date and amount", () => {
    const grouped = { sales: { apr: [{ date: "2025-04-07", customer: "Daily fares", code: "a", amount: 174 }] } };
    expect(takingsOnlySales(grouped).sales.apr).toEqual([{ date: "2025-04-07", amount: 174 }]);
  });
});

// ── Fixed asset additions ──────────────────────────────────────────────────

describe("fixedAssetAdditions", () => {
  const lines = [
    {
      sourceJournalID: "purchases",
      accountMainID: "fixed-asset-purchases",
      postingDate: "2025-05-10",
      lineItemComment: "Dashcam",
      documentReference: "AMZ-1",
      amount: 200,
    },
    {
      sourceJournalID: "purchases",
      accountMainID: "fuel",
      postingDate: "2025-05-11",
      lineItemComment: "Fuel",
      documentReference: "SH-1",
      amount: 52,
    },
  ];

  it("registers only the purchases coded to the capital column", () => {
    expect(fixedAssetAdditions(lines, TAXI_PURCHASE_CODE_MAP, "f")).toEqual([
      { date: "2025-05-10", description: "Dashcam", reference: "AMZ-1", cost: 200 },
    ]);
  });
});

// ── Expected figures ───────────────────────────────────────────────────────

describe("totalsByCode", () => {
  it("adds a code's purchases and ignores every other journal", () => {
    const lines = [
      { sourceJournalID: "purchases", accountMainID: "stock-and-materials", amount: 800 },
      { sourceJournalID: "purchases", accountMainID: "stock-and-materials", amount: 450 },
      { sourceJournalID: "sales", accountMainID: "sales-product-a", amount: 4550 },
    ];
    expect(totalsByCode(lines, BST_PURCHASE_CODE_MAP)).toEqual({ s: 1250 });
  });

  it("nets a supplier's credit note against the code it was posted to", () => {
    // The AWS-refund case: a hosting purchase, then a credit note against
    // the same code, netting to what the business actually spent.
    const lines = [
      { sourceJournalID: "purchases", accountMainID: "equipment-hire", amount: 500 },
      { sourceJournalID: "purchases", accountMainID: "equipment-hire", amount: 160.22, documentType: "credit-note" },
    ];
    expect(totalsByCode(lines, { "equipment-hire": "o" })).toEqual({ o: 339.78 });
  });
});

describe("bstExpectedFigures", () => {
  const lines = [
    { sourceJournalID: "sales", accountMainID: "sales-product-a", amount: 75000 },
    { sourceJournalID: "purchases", accountMainID: "stock-and-materials", amount: 15000 },
    { sourceJournalID: "purchases", accountMainID: "direct-costs", amount: 20000 },
    { sourceJournalID: "purchases", accountMainID: "general-admin", amount: 720 },
    { sourceJournalID: "purchases", accountMainID: "fixed-asset-purchases", amount: 12000 },
  ];

  it("takes the stock movement into cost of sales and capitalises the code f spend", () => {
    const figures = bstExpectedFigures(lines, { openingValue: 3000, closingValue: 2500 });
    expect(figures.gross_profit).toBe(39500);
    expect(figures.net_profit).toBe(38780);
    expect(figures.opening_stock).toBe(3000);
  });

  it("expects nothing of a column the trade never used", () => {
    const figures = bstExpectedFigures(lines, undefined);
    expect(figures.total_gen_admin).toBe(720);
    expect(figures.total_premises).toBeUndefined();
    expect(figures.opening_stock).toBeUndefined();
  });
});

describe("taxiExpectedFigures", () => {
  const lines = [
    { sourceJournalID: "sales", accountMainID: "fares", amount: 36000 },
    { sourceJournalID: "purchases", accountMainID: "fixed-asset-purchases", amount: 8000 },
  ];

  it("states the takings and leaves the profit to the year's own allowance", () => {
    expect(taxiExpectedFigures(lines)).toEqual({ total_sales: 36000 });
  });
});

// ── Subset books ───────────────────────────────────────────────────────────

describe("buildSubsetBook", () => {
  const book = {
    documentInfo: { entriesComment: "Everything", periodCoveredStart: "2025-04-01" },
    entityInformation: { organizationIdentifier: "BrickWork Pro Ltd" },
    accounts: { sales: { "sales-product-a": {} }, purchases: { "stock-and-materials": {}, "9999": {} } },
    tax: { incomeTax: { basicRate: 0.2 }, corporationTax: { mainRate: 0.25 } },
    employees: [{ employeeID: "EMP001" }],
    stock: { openingValue: 3000 },
  };

  it("narrows the chart and the tax tables to what the product carries", () => {
    const subset = buildSubsetBook(book, {
      subsetName: "bst-nonvat",
      entity: { organizationIdentifier: "BrickWork Pro Trading" },
      taxSections: ["incomeTax"],
      accountFilter: bstAccountFilter,
      tables: { stock: book.stock },
    });
    expect(Object.keys(subset.tax)).toEqual(["incomeTax"]);
    expect(Object.keys(subset.accounts.purchases)).toEqual(["stock-and-materials"]);
    expect(subset.entityInformation.organizationIdentifier).toBe("BrickWork Pro Trading");
    expect(subset.documentInfo.entriesComment).toBe("Subset: bst-nonvat — extracted from BrickWork Pro Ltd master data");
    expect(subset.stock).toEqual({ openingValue: 3000 });
    expect(subset.employees).toBeUndefined();
  });

  it("keeps the period the master book declares", () => {
    const subset = buildSubsetBook(book, {
      subsetName: "full",
      entity: book.entityInformation,
      taxSections: ["incomeTax", "corporationTax"],
      accountFilter: fullAccountFilter,
      employees: book.employees,
    });
    expect(subset.documentInfo.periodCoveredStart).toBe("2025-04-01");
    expect(subset.employees).toHaveLength(1);
  });
});

// ── VAT-straddling entries ─────────────────────────────────────────────────

describe("isStraddlingLine / splitStraddlingLines", () => {
  it("sets aside only the lines carrying diya-gl:vatPeriodEnd", () => {
    const inYear = { sourceJournalID: "sales", postingDate: "2025-04-01", amount: 100 };
    const straddling = { "sourceJournalID": "sales", "postingDate": "2025-02-14", "amount": 200, "diya-gl:vatPeriodEnd": "2025-02-28" };
    expect(isStraddlingLine(inYear)).toBe(false);
    expect(isStraddlingLine(straddling)).toBe(true);
    expect(splitStraddlingLines([inYear, straddling])).toEqual({ yearLines: [inYear], straddlingLines: [straddling] });
  });
});

describe("straddlingPeriodLabel", () => {
  const periodCoveredStart = new Date("2025-04-01");
  const periodCoveredEnd = new Date("2026-03-31");

  it("names a period before the accounting year Y1", () => {
    expect(straddlingPeriodLabel("2025-02-28", periodCoveredStart, periodCoveredEnd)).toBe("02Y1");
    expect(straddlingPeriodLabel("2025-03-31", periodCoveredStart, periodCoveredEnd)).toBe("03Y1");
  });

  it("names a period after the accounting year Y2", () => {
    expect(straddlingPeriodLabel("2026-04-30", periodCoveredStart, periodCoveredEnd)).toBe("04Y2");
    expect(straddlingPeriodLabel("2026-06-30", periodCoveredStart, periodCoveredEnd)).toBe("06Y2");
  });

  it("refuses a period the accounting year itself already covers", () => {
    expect(() => straddlingPeriodLabel("2025-06-30", periodCoveredStart, periodCoveredEnd)).toThrow(/falls inside the accounting period/);
  });
});

describe("deriveStraddlingEntries", () => {
  const periodCoveredStart = new Date("2025-04-01");
  const periodCoveredEnd = new Date("2026-03-31");
  const straddlingLines = [
    {
      "sourceJournalID": "sales",
      "postingDate": "2025-02-14",
      "detailComment": "Acme Corp",
      "documentReference": "INV-0801",
      "amount": 4800,
      "diya-gl:vatPeriodEnd": "2025-02-28",
    },
    {
      "sourceJournalID": "purchases",
      "postingDate": "2025-02-20",
      "detailComment": "TechParts Ltd",
      "documentReference": "TP-2402",
      "amount": 720,
      "diya-gl:vatPeriodEnd": "2025-02-28",
    },
  ];

  it("derives one scenario entry per straddling line, filtered by journal", () => {
    expect(deriveStraddlingEntries(straddlingLines, "sales", "customer", periodCoveredStart, periodCoveredEnd)).toEqual([
      { period: "02Y1", date: "2025-02-14", customer: "Acme Corp", invoice: "INV-0801", amount: 4800 },
    ]);
    expect(deriveStraddlingEntries(straddlingLines, "purchases", "supplier", periodCoveredStart, periodCoveredEnd)).toEqual([
      { period: "02Y1", date: "2025-02-20", supplier: "TechParts Ltd", invoice: "TP-2402", amount: 720 },
    ]);
  });

  // Proves the derivation actually reads the master line rather than
  // reproducing a hardcoded figure: perturbing one out-of-period leg has to
  // move the one entry it derives, and leave every other entry untouched.
  it("moves the derived entry when the master line it comes from changes, and nothing else", () => {
    const perturbed = straddlingLines.map((line) => (line.documentReference === "INV-0801" ? { ...line, amount: 6000 } : line));
    const before = deriveStraddlingEntries(straddlingLines, "sales", "customer", periodCoveredStart, periodCoveredEnd);
    const after = deriveStraddlingEntries(perturbed, "sales", "customer", periodCoveredStart, periodCoveredEnd);
    expect(after[0].amount).toBe(6000);
    expect(before[0].amount).toBe(4800);
    const beforePurchases = deriveStraddlingEntries(straddlingLines, "purchases", "supplier", periodCoveredStart, periodCoveredEnd);
    const afterPurchases = deriveStraddlingEntries(perturbed, "purchases", "supplier", periodCoveredStart, periodCoveredEnd);
    expect(afterPurchases).toEqual(beforePurchases);
  });
});
