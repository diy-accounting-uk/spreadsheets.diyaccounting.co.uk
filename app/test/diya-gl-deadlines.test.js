// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-deadlines.test.js — the dated deadline list of a business and the
// payments register it reads: a sole trader's Self Assessment and payments
// on account, a company's accounts, Company Tax Return, Corporation Tax and
// confirmation statement, each VAT quarter, and the statuses that keep
// filed, filed late and paid apart.

import { describe, it, expect } from "vitest";
import { buildNewBook } from "../lib/diya-gl-new-book.js";
import { recordFiling } from "../lib/diya-gl-filings.js";
import { canonicalBookToml } from "../lib/diya-gl-canonical.js";
import { parseDiyaGlData } from "../lib/diya-gl-loader.js";
import { validateBook } from "../lib/diya-gl-schema.js";
import {
  deadlinesOf,
  amountDueOn,
  recordPayment,
  paymentsOf,
  vatDueDate,
  taxYearOf,
  addMonths,
  STATUSES,
  VAT_FILED_LATE_NOTE,
} from "../lib/diya-gl-deadlines.js";
import * as engine from "../lib/diya-gl-engine.js";
import { EDIT_NAMES, runEdit } from "../lib/mcp/diya-gl-tools.js";

const priya = () => buildNewBook({ product: "se", businessName: "Priya Shah Photography", yearEnd: "2026-04-05" });
const marlow = () => {
  const book = buildNewBook({ product: "ltd", businessName: "Marlow Joinery Ltd", yearEnd: "2026-03-31", vatRegistered: true });
  return { ...book, documentInfo: { ...book.documentInfo, "diya-gl:vatStaggerGroup": 1 } };
};

const PRIYA_INCOME_TAX = { "2024-25": 2280, "2025-26": 4344.6 };
const find = (deadlines, kind, periodEnd) => deadlines.find((item) => item.kind === kind && item.periodEnd === periodEnd);
const VAT_BOXES = { box1: 1000, box2: 0, box3: 1000, box4: 400, box5: 600, box6: 5000, box7: 2000, box8: 0, box9: 0 };

describe("dates", () => {
  it("a VAT return is due one calendar month and seven days after its quarter", () => {
    expect(vatDueDate("2025-12-31")).toBe("2026-02-07");
    expect(vatDueDate("2026-03-31")).toBe("2026-05-07");
    expect(vatDueDate("2026-01-31")).toBe("2026-03-07");
  });

  it("a month's last day moves to the last day of the month it lands in", () => {
    expect(addMonths("2026-03-31", 9)).toBe("2026-12-31");
    expect(addMonths("2025-06-30", 9)).toBe("2026-03-31");
    expect(addMonths("2025-05-31", 9)).toBe("2026-02-28");
    expect(addMonths("2025-06-15", 9)).toBe("2026-03-15");
  });

  it("a period ending on 31 March counts in the tax year that ends on 5 April", () => {
    expect(taxYearOf("2026-03-31")).toEqual({ taxYear: "2025-26", start: "2025-04-06", end: "2026-04-05" });
    expect(taxYearOf("2026-04-05").taxYear).toBe("2025-26");
    expect(taxYearOf("2026-04-06").taxYear).toBe("2026-27");
  });
});

describe("a sole trader's Self Assessment", () => {
  const deadlines = deadlinesOf(priya(), { today: "2026-04-22", incomeTax: PRIYA_INCOME_TAX });

  it("the balancing payment takes off both payments on account, paid or not", () => {
    expect(find(deadlines, "paymentOnAccount1", "2026-04-05")).toMatchObject({ deadline: "2026-01-31", amount: 1140 });
    expect(find(deadlines, "paymentOnAccount2", "2026-04-05")).toMatchObject({ deadline: "2026-07-31", amount: 1140 });
    expect(find(deadlines, "selfAssessment", "2026-04-05")).toMatchObject({ deadline: "2027-01-31", amount: 2064.6 });
  });

  it("31 January 2027 is the balancing payment and the next year's first payment on account", () => {
    expect(find(deadlines, "paymentOnAccount1", "2027-04-05")).toMatchObject({ deadline: "2027-01-31", amount: 2172.3 });
    expect(amountDueOn(deadlines, "2027-01-31")).toBe(4236.9);
  });

  it("an unpaid payment on account is its own debt: overdue, with the days late and interest from the next day", () => {
    expect(find(deadlines, "paymentOnAccount1", "2026-04-05")).toMatchObject({
      status: "Overdue",
      daysLate: 81,
      interestFrom: "2026-02-01",
    });
    expect(find(deadlines, "paymentOnAccount2", "2026-04-05").status).toBe("Not due yet");
    expect(amountDueOn(deadlines, "2027-01-31")).toBe(4236.9);
  });

  it("the return of a tax year that has ended waits for the person until it is due soon", () => {
    expect(find(deadlines, "selfAssessmentReturn", "2026-04-05")).toMatchObject({ deadline: "2027-01-31", status: "Waiting for you" });
    expect(find(deadlines, "selfAssessmentReturn", "2027-04-05").status).toBe("Not due yet");
    const january = deadlinesOf(priya(), { today: "2027-01-10", incomeTax: PRIYA_INCOME_TAX });
    expect(find(january, "selfAssessmentReturn", "2026-04-05").status).toBe("Due soon");
  });

  it("payments on account are listed only once the year before's figure is known, and none below £1,000", () => {
    expect(find(deadlines, "paymentOnAccount1", "2025-04-05")).toBeUndefined();
    const small = deadlinesOf(priya(), { today: "2026-04-22", incomeTax: { "2024-25": 999.99, "2025-26": 4344.6 } });
    expect(find(small, "paymentOnAccount1", "2026-04-05")).toBeUndefined();
    expect(find(small, "selfAssessment", "2026-04-05").amount).toBe(4344.6);
  });

  it("covers the book's year and the year before and after, sorted by deadline", () => {
    const returns = deadlines.filter((item) => item.kind === "selfAssessmentReturn").map((item) => item.taxYear);
    expect(returns).toEqual(["2024-25", "2025-26", "2026-27"]);
    const days = deadlines.map((item) => item.deadline);
    expect(days).toEqual([...days].sort());
    expect(deadlinesOf(priya(), { today: "2026-04-22", years: [0] }).every((item) => item.taxYear === "2025-26")).toBe(true);
  });

  it("every status is one of the set", () => {
    for (const item of deadlines) expect(STATUSES).toContain(item.status);
  });
});

describe("the payments register", () => {
  it("a recorded payment reads as Paid, and a late one keeps its days late", () => {
    const book = recordPayment(priya(), [], { kind: "paymentOnAccount1", periodEnd: "2026-04-05", paidDate: "2026-04-24", amount: 1140 });
    const deadlines = deadlinesOf(book, { today: "2026-04-25", incomeTax: PRIYA_INCOME_TAX });
    expect(find(deadlines, "paymentOnAccount1", "2026-04-05")).toMatchObject({
      status: "Paid",
      paidDate: "2026-04-24",
      paid: 1140,
      daysLate: 83,
    });
    expect(amountDueOn(deadlines, "2026-01-31")).toBe(0);
  });

  it("part payments add up, and a part paid deadline stays open with what is left", () => {
    let book = recordPayment(priya(), [], { kind: "paymentOnAccount2", periodEnd: "2026-04-05", paidDate: "2026-06-01", amount: 500 });
    let item = find(deadlinesOf(book, { today: "2026-06-02", incomeTax: PRIYA_INCOME_TAX }), "paymentOnAccount2", "2026-04-05");
    expect(item).toMatchObject({ status: "Not due yet", paid: 500 });
    expect(amountDueOn([item], "2026-07-31")).toBe(640);
    book = recordPayment(book, [], { kind: "paymentOnAccount2", periodEnd: "2026-04-05", paidDate: "2026-07-20", amount: 640 });
    item = find(deadlinesOf(book, { today: "2026-07-21", incomeTax: PRIYA_INCOME_TAX }), "paymentOnAccount2", "2026-04-05");
    expect(item).toMatchObject({ status: "Paid", paidDate: "2026-07-20", paid: 1140 });
    expect(item.daysLate).toBeUndefined();
  });

  it("a payment whose amount is not known is Paid by any payment", () => {
    const book = recordPayment(priya(), [], { kind: "selfAssessment", periodEnd: "2025-04-05", paidDate: "2026-01-30", amount: 310 });
    expect(find(deadlinesOf(book, { today: "2026-04-22" }), "selfAssessment", "2025-04-05").status).toBe("Paid");
  });

  it("validates, survives book.toml and refuses what it cannot record", () => {
    const book = recordPayment(priya(), [], {
      kind: "vat",
      periodEnd: "2025-12-31",
      paidDate: "2026-02-05",
      amount: 600.004,
      reference: "123456789",
    });
    expect(validateBook(book).valid).toBe(true);
    expect(paymentsOf(book)).toEqual([
      { kind: "vat", periodEnd: "2025-12-31", paidDate: "2026-02-05", amount: 600, reference: "123456789" },
    ]);
    const { book: read } = parseDiyaGlData(canonicalBookToml(book), "");
    expect(paymentsOf(read)).toEqual(paymentsOf(book));
    expect(() => recordPayment(book, [], { kind: "dividend", periodEnd: "2026-03-31", paidDate: "2026-04-01", amount: 1 })).toThrow(/kind/);
    expect(() => recordPayment(book, [], { kind: "vat", periodEnd: "31/12/2025", paidDate: "2026-04-01", amount: 1 })).toThrow(/periodEnd/);
    expect(() => recordPayment(book, [], { kind: "vat", periodEnd: "2025-12-31", paidDate: "2026-04-01", amount: 0 })).toThrow(/amount/);
  });

  it("is an edit the engine exports and edit_lines runs, with an event in the history", () => {
    expect(engine.recordPayment).toBe(recordPayment);
    expect(engine.deadlinesOf).toBe(deadlinesOf);
    expect(EDIT_NAMES).toContain("recordPayment");
    const params = { kind: "paymentOnAccount1", periodEnd: "2026-04-05", paidDate: "2026-04-24", amount: 1140 };
    const { book } = runEdit("recordPayment", priya(), [], params, { by: "owner", via: "test" });
    expect(paymentsOf(book)).toHaveLength(1);
    expect(book["diya-gl:history"].at(-1)).toMatchObject({ op: "recordPayment" });
  });
});

describe("a company's deadlines", () => {
  it("an October to December 2025 VAT return due 7 February 2026 and filed 22 April 2026 is Filed late", () => {
    const book = recordFiling(marlow(), [], {
      kind: "vat",
      periodStart: "2025-10-01",
      periodEnd: "2025-12-31",
      filedDate: "2026-04-22",
      figures: VAT_BOXES,
    });
    const deadlines = deadlinesOf(book, { today: "2026-04-22" });
    expect(find(deadlines, "vatReturn", "2025-12-31")).toMatchObject({
      deadline: "2026-02-07",
      status: "Filed late",
      filedDate: "2026-04-22",
      daysLate: 74,
      note: VAT_FILED_LATE_NOTE,
    });
    expect(find(deadlines, "vat", "2025-12-31")).toMatchObject({ amount: 600, status: "Overdue", interestFrom: "2026-02-08" });
  });

  it("a return filed by its deadline is Filed, and its payment is Paid apart from it", () => {
    let book = recordFiling(marlow(), [], {
      kind: "vat",
      periodStart: "2025-07-01",
      periodEnd: "2025-09-30",
      filedDate: "2025-11-01",
      figures: VAT_BOXES,
    });
    book = recordPayment(book, [], { kind: "vat", periodEnd: "2025-09-30", paidDate: "2025-11-07", amount: 600 });
    const deadlines = deadlinesOf(book, { today: "2026-04-22" });
    expect(find(deadlines, "vatReturn", "2025-09-30")).toMatchObject({ deadline: "2025-11-07", status: "Filed", filedDate: "2025-11-01" });
    expect(find(deadlines, "vatReturn", "2025-09-30").note).toBeUndefined();
    expect(find(deadlines, "vat", "2025-09-30")).toMatchObject({ status: "Paid", paidDate: "2025-11-07" });
  });

  it("a filed repayment return lists no payment", () => {
    const book = recordFiling(marlow(), [], {
      kind: "vat",
      periodStart: "2025-07-01",
      periodEnd: "2025-09-30",
      filedDate: "2025-11-01",
      figures: { ...VAT_BOXES, box5: -250 },
    });
    expect(find(deadlinesOf(book, { today: "2026-04-22" }), "vat", "2025-09-30")).toBeUndefined();
  });

  it("follows the stagger group the book states", () => {
    const quarterEnds = (group) => {
      const book = marlow();
      const deadlines = deadlinesOf({ ...book, documentInfo: { ...book.documentInfo, "diya-gl:vatStaggerGroup": group } }, { years: [0] });
      return deadlines.filter((item) => item.kind === "vatReturn").map((item) => item.periodEnd);
    };
    expect(quarterEnds(1)).toEqual(["2025-06-30", "2025-09-30", "2025-12-31", "2026-03-31"]);
    expect(quarterEnds(2)).toEqual(["2025-04-30", "2025-07-31", "2025-10-31", "2026-01-31"]);
    expect(quarterEnds(3)).toEqual(["2025-05-31", "2025-08-31", "2025-11-30", "2026-02-28"]);
  });

  it("lists no VAT for a business not registered, or one whose quarters the book does not state", () => {
    const unregistered = buildNewBook({ product: "ltd", businessName: "Quiet Ltd", yearEnd: "2026-03-31" });
    expect(deadlinesOf(unregistered).some((item) => item.kind.startsWith("vat"))).toBe(false);
    const book = marlow();
    const { "diya-gl:vatStaggerGroup": _, ...documentInfo } = book.documentInfo;
    expect(deadlinesOf({ ...book, documentInfo }).some((item) => item.kind.startsWith("vat"))).toBe(false);
  });

  it("the accounts, the Company Tax Return and Corporation Tax from the period end", () => {
    const deadlines = deadlinesOf(marlow(), { today: "2026-04-22", corporationTax: { "2026-03-31": 5320.5 } });
    expect(find(deadlines, "accounts", "2026-03-31")).toMatchObject({ deadline: "2026-12-31", status: "Waiting for you", source: "book" });
    expect(find(deadlines, "ct600", "2026-03-31")).toMatchObject({ deadline: "2027-03-31", status: "Waiting for you" });
    expect(find(deadlines, "corporationTax", "2026-03-31")).toMatchObject({
      deadline: "2027-01-01",
      amount: 5320.5,
      status: "Waiting for you",
    });
    expect(find(deadlines, "accounts", "2027-03-31").status).toBe("Not due yet");
  });

  it("takes the accounts deadline and confirmation statement from Companies House, and its filed accounts", () => {
    const companiesHouse = {
      accountsNextDue: "2026-12-31",
      accountsNextPeriodEnd: "2026-03-31",
      accountsLastPeriodEnd: "2025-03-31",
      confirmationStatementNextDue: "2026-05-14",
    };
    const deadlines = deadlinesOf(marlow(), { today: "2026-04-22", companiesHouse });
    expect(find(deadlines, "accounts", "2026-03-31")).toMatchObject({ deadline: "2026-12-31", source: "companiesHouse" });
    expect(find(deadlines, "accounts", "2025-03-31")).toMatchObject({ status: "Filed", source: "companiesHouse" });
    expect(find(deadlines, "confirmationStatement", "2026-04-30")).toMatchObject({ deadline: "2026-05-14", status: "Due soon" });
    const filedEarly = recordFiling(marlow(), [], {
      kind: "confirmationStatement",
      periodStart: "2025-05-01",
      periodEnd: "2026-04-30",
      filedDate: "2026-05-02",
    });
    expect(find(deadlinesOf(filedEarly, { today: "2026-05-03", companiesHouse }), "confirmationStatement", "2026-04-30").status).toBe(
      "Filed",
    );
  });

  it("reads the filings and payments of the books of the years around it", () => {
    const lastYear = recordFiling(buildNewBook({ product: "ltd", businessName: "Marlow Joinery Ltd", yearEnd: "2025-03-31" }), [], {
      kind: "ct600",
      periodStart: "2024-04-01",
      periodEnd: "2025-03-31",
      filedDate: "2025-12-01",
    });
    expect(find(deadlinesOf(marlow(), { today: "2026-04-22" }), "ct600", "2025-03-31").status).toBe("Overdue");
    expect(find(deadlinesOf(marlow(), { today: "2026-04-22", otherBooks: [lastYear] }), "ct600", "2025-03-31").status).toBe("Filed");
  });
});

describe("a partnership", () => {
  it("files the partnership return on 31 January after the tax year, and the filings register records it", () => {
    const book = buildNewBook({ product: "se", businessName: "Shah and Patel", yearEnd: "2026-04-05", businessStructure: "partnership" });
    const deadlines = deadlinesOf(book, { today: "2026-04-22", years: [0] });
    expect(deadlines.map((item) => [item.kind, item.deadline, item.status])).toEqual([
      ["partnershipReturn", "2027-01-31", "Waiting for you"],
    ]);
    const filed = recordFiling(book, [], {
      kind: "partnershipReturn",
      periodStart: "2025-04-06",
      periodEnd: "2026-04-05",
      filedDate: "2027-02-03",
    });
    expect(deadlinesOf(filed, { today: "2027-02-04", years: [0] })[0]).toMatchObject({ status: "Filed late", daysLate: 3 });
  });
});
