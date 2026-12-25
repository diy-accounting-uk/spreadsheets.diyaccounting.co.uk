// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// ledger-aged.test.js — aged debtors and aged creditors. A small book whose
// every bucket is worked out by hand from the line dates and due dates, and
// the two Company examples, whose aged totals are held against the closing
// balance of trade debtors and trade creditors.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { migrateToV5 } from "../lib/diya-gl-v5.js";
import { setMatch, setLineDueDate } from "../lib/diya-gl-edits.js";
import { nominalLedger, agedBalances, ledgerReport } from "../lib/ledger-reports.js";
import { TOOLS, createSession, loadIntoSession } from "../lib/mcp/diya-gl-tools.js";
import { createMethods } from "../lib/mcp/server.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const near = (a, b) => Math.abs(a - b) < 0.0051;
const addDays = (iso, days) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
const bucketTotals = (aged) => Object.fromEntries(aged.buckets.map((bucket) => [bucket.key, bucket.total]));

const BOOK = {
  documentInfo: { periodCoveredStart: "2025-04-01", periodCoveredEnd: "2026-03-31" },
  entityInformation: { "diya-gl:product": "Company" },
  debtors: [
    { counterparty: "Old Co", invoice: "INV-0001", amount: 500, timing: "opening" },
    { counterparty: "Acme", invoice: "INV-9999", amount: 9000, timing: "closing" },
  ],
  creditors: [{ counterparty: "Timber Ltd", invoice: "TL-0001", amount: 90, timing: "opening" }],
};

const sale = (entryNumber, postingDate, detailComment, amount, extra = {}) => ({
  entryNumber,
  sourceJournalID: "sales",
  postingDate,
  accountMainID: "sales-product-a",
  amount,
  documentType: "invoice",
  detailComment,
  ...extra,
});
const purchase = (entryNumber, postingDate, detailComment, amount, extra = {}) => ({
  ...sale(entryNumber, postingDate, detailComment, amount, extra),
  sourceJournalID: "purchases",
  accountMainID: "stock-and-materials",
});
const receipt = (entryNumber, postingDate, detailComment, amount, code = "D", extra = {}) => ({
  entryNumber,
  "sourceJournalID": "bank",
  postingDate,
  "accountMainID": "current-account",
  "debitCreditCode": code,
  amount,
  detailComment,
  "diya-gl:bankCode": code === "D" ? "DR" : "CR",
  ...extra,
});

const LINES = [
  sale("S1", "2025-12-01", "Acme", 1000),
  sale("S2", "2026-01-15", "Acme", 2000),
  sale("S3", "2026-02-20", "Acme", 600),
  sale("S4", "2026-03-20", "Acme", 300),
  sale("S5", "2025-10-01", "Beta", 800),
  sale("S6", "2026-01-10", "Beta", 100, { documentType: "credit-note" }),
  sale("S7", "2026-04-02", "Acme", 700),
  receipt("B1", "2026-02-01", "Acme", 400),
  receipt("B2", "2026-03-01", "Various customers", 250),
  receipt("B3", "2026-04-05", "Acme", 5000),
  purchase("P1", "2026-01-05", "Timber Ltd", 400),
  purchase("P2", "2026-03-10", "Timber Ltd", 200),
  receipt("B4", "2026-02-10", "Timber Ltd", 450, "C"),
];

describe("aged debtors worked by hand", () => {
  const aged = agedBalances(BOOK, LINES, "customer");

  it("draws the report up at the period end when no day is given", () => {
    expect(aged.asOf).toBe("2026-03-31");
    expect(aged.side).toBe("customer");
  });

  it("puts each invoice in the bucket its days past the due date give", () => {
    const bucketOf = (reference) => aged.items.find((item) => item.entryNumber === reference)?.bucket;
    expect(bucketOf("S4")).toBe("current");
    expect(bucketOf("S3")).toBe("days1to30");
    expect(bucketOf("S2")).toBe("days31to60");
    expect(bucketOf("S1")).toBe("days61to90");
    expect(bucketOf("S5")).toBe("over90");
    expect(aged.items.find((item) => item.name === "Old Co")).toMatchObject({ opening: true, dueDate: "2025-04-01", bucket: "over90" });
  });

  it("settles receipts and credit notes against the oldest invoice of the same name", () => {
    const open = (reference) => aged.items.find((item) => item.entryNumber === reference)?.open;
    expect(open("S1")).toBe(600);
    expect(open("S2")).toBe(2000);
    expect(open("S5")).toBe(700);
  });

  it("totals each bucket, leaves unnamed receipts unallocated and nets them off the total", () => {
    expect(bucketTotals(aged)).toEqual({ current: 300, days1to30: 600, days31to60: 2000, days61to90: 600, over90: 1200 });
    expect(aged.unallocated.total).toBe(250);
    expect(aged.unallocated.rows.map((row) => row.entryNumber)).toEqual(["B2"]);
    expect(aged.total).toBe(4450);
  });

  it("leaves out an invoice and a receipt dated after the day, and the closing register", () => {
    expect(aged.items.map((item) => item.entryNumber)).not.toContain("S7");
    expect(aged.items.reduce((sum, item) => sum + item.open, 0)).toBe(4700);
    const later = agedBalances(BOOK, LINES, "customer", { asOf: "2026-04-10" });
    expect(later.items.map((item) => item.entryNumber)).not.toContain("S7");
    expect(later.unallocated.rows.map((row) => [row.entryNumber, row.amount])).toEqual([
      ["B2", 250],
      ["B3", 800],
    ]);
    expect(later.total).toBe(150);
  });

  it("groups by counterparty with that name's buckets, largest first", () => {
    expect(aged.counterparties.map((row) => [row.counterparty, row.total])).toEqual([
      ["Acme", 3500],
      ["Beta", 700],
      ["Old Co", 500],
    ]);
    expect(aged.counterparties[0].buckets).toEqual({ current: 300, days1to30: 600, days31to60: 2000, days61to90: 600, over90: 0 });
  });

  it("answers every figure to at most two places", () => {
    const figures = [aged.total, aged.unallocated.total, ...aged.buckets.map((b) => b.total), ...aged.items.map((i) => i.open)];
    expect(figures.filter((value) => Math.round(value * 100) / 100 !== value)).toEqual([]);
  });
});

describe("the bucket edges", () => {
  const book = { ...BOOK, debtors: [] };
  const lines = [sale("E1", "2026-01-01", "Edge", 100, { "diya-gl:dueDate": "2026-01-31" })];
  const bucketAt = (days) => agedBalances(book, lines, "customer", { asOf: addDays("2026-01-31", days) }).items[0].bucket;

  it.each([
    [0, "current"],
    [1, "days1to30"],
    [30, "days1to30"],
    [31, "days31to60"],
    [60, "days31to60"],
    [61, "days61to90"],
    [90, "days61to90"],
    [91, "over90"],
  ])("puts an invoice %i days past due in %s", (days, bucket) => {
    expect(bucketAt(days)).toBe(bucket);
  });

  it("puts an invoice not yet due in current", () => {
    expect(bucketAt(-5)).toBe("current");
  });

  it("follows a due date moved by an edit, and the book's payment terms", () => {
    const moved = lines.map((line) => ({ ...line, "diya-gl:dueDate": "2026-03-01" }));
    expect(agedBalances(book, moved, "customer", { asOf: "2026-03-31" }).items[0]).toMatchObject({ daysOverdue: 30, bucket: "days1to30" });
    const terms = { ...book, "diya-gl:paymentTerms": { salesDays: 60 } };
    const plain = [sale("E2", "2026-01-01", "Edge", 100)];
    expect(agedBalances(terms, plain, "customer", { asOf: "2026-03-31" }).items[0]).toMatchObject({
      dueDate: "2026-03-02",
      daysOverdue: 29,
    });
  });
});

describe("a confirmed match", () => {
  const book = { ...BOOK, debtors: [] };
  const base = [sale("M1", "2026-01-01", "Acme", 1000), sale("M2", "2026-01-10", "Acme", 2000)];
  const matched = (state) => [
    ...base,
    receipt("MB", "2026-02-01", "Acme", 2000, "D", { "diya-gl:settlesEntry": { state, entries: [{ entryNumber: "M2", amount: 2000 }] } }),
  ];
  const open = (lines) =>
    Object.fromEntries(agedBalances(book, lines, "customer", { asOf: "2026-03-31" }).items.map((i) => [i.entryNumber, i.open]));

  it("settles the invoice it names, not the oldest", () => {
    expect(open(matched("confirmed"))).toEqual({ M1: 1000 });
  });

  it("is only a suggestion until confirmed, so the receipt settles the oldest by name", () => {
    expect(open(matched("suggested"))).toEqual({ M2: 1000 });
  });

  it("of a refund to a customer settles the credit note it names, leaving neither open", () => {
    const refunded = [
      sale("M1", "2026-01-01", "Acme", 1000),
      sale("C1", "2026-01-05", "Acme", 300, { documentType: "credit-note" }),
      receipt("MR", "2026-01-20", "Acme refund", 300, "C", {
        "diya-gl:bankCode": "DR",
        "diya-gl:settlesEntry": { state: "confirmed", entries: [{ entryNumber: "C1", amount: 300 }] },
      }),
    ];
    expect(open(refunded)).toEqual({ M1: 1000 });
  });

  it("does not settle anything on a day before the bank line", () => {
    expect(
      Object.fromEntries(
        agedBalances(book, matched("confirmed"), "customer", { asOf: "2026-01-20" }).items.map((i) => [i.entryNumber, i.open]),
      ),
    ).toEqual({
      M1: 1000,
      M2: 2000,
    });
  });
});

describe("aged creditors worked by hand", () => {
  const aged = agedBalances(BOOK, LINES, "supplier");

  it("settles a payment against the oldest purchase of the name and counts what is left", () => {
    const open = Object.fromEntries(aged.items.map((item) => [item.entryNumber ?? item.reference, item.open]));
    expect(open).toEqual({ P1: 40, P2: 200 });
    expect(aged.total).toBe(240);
  });

  it("buckets the purchases from their payment-term due dates", () => {
    expect(aged.items.map((item) => [item.entryNumber, item.dueDate, item.bucket])).toEqual([
      ["P1", "2026-02-04", "days31to60"],
      ["P2", "2026-04-09", "current"],
    ]);
  });
});

describe("the opening balance", () => {
  it("shows what the register does not itemise as its own item, due on the first day of the period", () => {
    const book = { ...BOOK, openingBalances: { tradeDebtors: 700 }, debtors: [BOOK.debtors[0]] };
    const aged = agedBalances(book, [], "customer", { asOf: "2025-04-30" });
    expect(aged.items.map((item) => [item.name, item.open, item.bucket])).toEqual([
      ["Old Co", 500, "days1to30"],
      ["Opening balance not itemised", 200, "days1to30"],
    ]);
    expect(aged.total).toBe(700);
  });

  it("is not aged at a day before the period begins", () => {
    expect(agedBalances(BOOK, [], "customer", { asOf: "2025-03-31" }).items).toEqual([]);
  });
});

describe("a sole trader's book", () => {
  it("ages only the sales that carry a due date", () => {
    const { book, lines } = migrateToV5(...Object.values(loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd", "bst"))));
    expect(agedBalances(book, lines, "customer").items).toEqual([]);
    const target = lines.find((line) => line.sourceJournalID === "sales");
    const edited = setLineDueDate(book, lines, { entryNumber: target.entryNumber, dueDate: target.postingDate });
    const aged = agedBalances(book, edited, "customer");
    expect(aged.items.map((item) => item.entryNumber)).toEqual([target.entryNumber]);
  });
});

describe.each(["precision-code-ltd/full", "brickwork-pro/ltd-vat"])("aged balances of %s against the trade control accounts", (example) => {
  const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", example));
  // The ledger of the lines alone: a year-end register posting (hire purchase into trade creditors) is no trade creditor.
  const closing = (account) => nominalLedger(book, lines, account).closingBalance;

  it("totals to the closing balance of trade debtors", () => {
    const aged = agedBalances(book, lines, "customer");
    expect(near(aged.total, closing("trade-debtors"))).toBe(true);
    expect(aged.total).not.toBe(0);
  });

  it("totals to the closing balance of trade creditors, owed as a positive figure", () => {
    const aged = agedBalances(book, lines, "supplier");
    expect(near(aged.total, -closing("trade-creditors"))).toBe(true);
    expect(aged.total).not.toBe(0);
  });

  it("holds buckets that add up to the items less the unallocated receipts", () => {
    for (const side of ["customer", "supplier"]) {
      const aged = agedBalances(book, lines, side);
      const sum = aged.buckets.reduce((total, bucket) => total + bucket.total, 0);
      expect(near(sum - aged.unallocated.total, aged.total)).toBe(true);
      expect(
        near(
          aged.counterparties.reduce((total, row) => total + row.total, 0),
          sum,
        ),
      ).toBe(true);
    }
  });

  it("buckets every item from its own due date and the day", () => {
    const aged = agedBalances(book, lines, "customer");
    const edges = { current: [-Infinity, 0], days1to30: [1, 30], days31to60: [31, 60], days61to90: [61, 90], over90: [91, Infinity] };
    for (const item of aged.items) {
      const days = Math.round((Date.parse(`${aged.asOf}T00:00:00Z`) - Date.parse(`${item.dueDate}T00:00:00Z`)) / 86400000);
      const [low, high] = edges[item.bucket];
      expect({ entry: item.entryNumber, ok: days >= low && days <= high }).toEqual({ entry: item.entryNumber, ok: true });
      expect(item.daysOverdue).toBe(Math.max(0, days));
    }
  });

  const newSale = {
    entryNumber: "TXN-AGED",
    sourceJournalID: "sales",
    postingDate: "2026-03-01",
    accountMainID: "sales-product-a",
    amount: 120,
    documentType: "invoice",
    documentReference: "INV-AGED",
    detailComment: "Zed Ltd",
    taxCode: "S",
    taxRate: 0.2,
  };
  const strangerPays = {
    "entryNumber": "TXN-AGEDB",
    "sourceJournalID": "bank",
    "postingDate": "2026-03-05",
    "accountMainID": "current-account",
    "debitCreditCode": "D",
    "amount": 120,
    "documentType": "bank-statement",
    "documentReference": "BNK-AGED",
    "detailComment": "Somebody Else",
    "diya-gl:bankCode": "DR",
    "diya-gl:bankAccountID": "current-account",
  };

  it("moves with a posted sale: the total and the trade-debtors balance rise by its gross", () => {
    const before = agedBalances(book, lines, "customer");
    const after = agedBalances(book, [...lines, newSale], "customer");
    expect(near(after.total - before.total, 120)).toBe(true);
    expect(near(nominalLedger(book, [...lines, newSale], "trade-debtors").closingBalance - closing("trade-debtors"), 120)).toBe(true);
    expect(after.counterparties.find((row) => row.counterparty === "Zed Ltd")).toMatchObject({ total: 120, buckets: { current: 120 } });
  });

  it("moves with a receipt under no invoiced name: unallocated, and the trade-debtors balance falls", () => {
    const more = [...lines, strangerPays];
    const before = agedBalances(book, lines, "customer");
    const after = agedBalances(book, more, "customer");
    expect(near(before.total - after.total, 120)).toBe(true);
    expect(near(after.unallocated.total - before.unallocated.total, 120)).toBe(true);
    expect(near(closing("trade-debtors") - nominalLedger(book, more, "trade-debtors").closingBalance, 120)).toBe(true);
  });

  it("settles the invoice a confirmed match names, whatever name the receipt carries", () => {
    const v5 = migrateToV5(book, [...lines, newSale, strangerPays]);
    const unmatched = agedBalances(v5.book, v5.lines, "customer");
    expect(unmatched.items.find((item) => item.entryNumber === "TXN-AGED").open).toBe(120);
    expect(unmatched.unallocated.rows.map((row) => row.entryNumber)).toContain("TXN-AGEDB");
    const matched = setMatch(v5.book, v5.lines, {
      entryNumber: "TXN-AGEDB",
      entries: [{ entryNumber: "TXN-AGED", amount: 120 }],
      state: "confirmed",
    });
    const after = agedBalances(v5.book, matched, "customer");
    expect(after.items.map((item) => item.entryNumber)).not.toContain("TXN-AGED");
    expect(after.unallocated.rows.map((row) => row.entryNumber)).not.toContain("TXN-AGEDB");
    expect(near(after.total, unmatched.total)).toBe(true);
  });

  it("leaves the invoice open while the receipt matched to it is still proposed, as the trade-debtors balance does", () => {
    const proposed = { ...strangerPays, postingStatus: "proposed" };
    const v5 = migrateToV5(book, [...lines, newSale, proposed]);
    const matched = setMatch(v5.book, v5.lines, {
      entryNumber: "TXN-AGEDB",
      entries: [{ entryNumber: "TXN-AGED", amount: 120 }],
      state: "confirmed",
    });
    const aged = agedBalances(v5.book, matched, "customer");
    expect(aged.items.find((item) => item.entryNumber === "TXN-AGED")?.open).toBe(120);
    expect(aged.apart.map((entry) => entry.entryNumber)).toContain("TXN-AGEDB");
    expect(near(aged.total, nominalLedger(v5.book, matched, "trade-debtors").closingBalance)).toBe(true);
  });
});

describe("the aged report through the ledger tool", () => {
  const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "brickwork-pro", "ltd-vat"));
  const call = async (args) => {
    const session = createSession();
    loadIntoSession(session, book, lines);
    return (await createMethods(session)["tools/call"]({ name: "ledger", arguments: args })).structuredContent;
  };
  const same = (value) => JSON.parse(JSON.stringify(value));

  it("is a view of the ledger tool with side and asOf arguments", () => {
    expect(TOOLS.ledger.inputSchema.properties.report.enum).toContain("aged");
    expect(TOOLS.ledger.inputSchema.properties.asOf.type).toBe("string");
  });

  it("answers with the engine function's own figures", async () => {
    expect(await call({ report: "aged", side: "customer" })).toEqual(same(agedBalances(book, lines, "customer")));
    expect(await call({ report: "aged", side: "supplier", asOf: "2025-12-31" })).toEqual(
      same(ledgerReport(book, lines, null, { report: "aged", side: "supplier", asOf: "2025-12-31" })),
    );
  });

  it("names the side it is missing and refuses a day that is not a date", async () => {
    await expect(call({ report: "aged" })).rejects.toThrow("side");
    await expect(call({ report: "aged", side: "customer", asOf: "yesterday" })).rejects.toThrow("asOf");
  });
});
