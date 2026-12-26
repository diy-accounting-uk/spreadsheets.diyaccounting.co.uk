// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/diya-gl-vat-gaps.test.js
//
// vat-gaps.js is a classic browser script; it runs here in a bare context the way the page runs it.
// The boxes of two books together are worked out by hand.

import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createContext, runInContext } from "node:vm";
import * as engine from "../../app/lib/diya-gl-engine.js";

let gaps;
beforeAll(() => {
  const context = createContext({ TextEncoder, btoa, URLSearchParams });
  context.window = context;
  ["submit-handoff.js", "vat-gaps.js"].forEach((name) => {
    const file = resolve(process.cwd(), "web/diya-gl.co.uk/public", name);
    runInContext(readFileSync(file, "utf8"), context, { filename: file });
  });
  gaps = context.DiyaGlVatGaps;
});

const bookOf = (yearEnd) => engine.buildNewBook({ product: "ltd", businessName: "Alder", yearEnd, vatRegistered: true });
const line = (entryNumber, sourceJournalID, postingDate, amount, more) => ({
  entryNumber,
  sourceJournalID,
  postingDate,
  accountMainID: sourceJournalID === "sales" ? "sales-product-a" : "stock-and-materials",
  amount,
  documentType: "invoice",
  detailComment: "Somebody",
  taxCode: "S",
  taxRate: 0.2,
  ...more,
});
const vatOf = ({ book, lines }, periodEnd) => engine.deriveVatReturn(book, lines, { periodEnd });

describe("the days that a book does not cover, in words", () => {
  const vat = { periodStart: "2026-02-01", periodEnd: "2026-04-30" };
  it.each([
    [{ from: "2026-04-01", to: "2026-04-30", lines: 0 }, "ends on 31 March 2026. It holds nothing for 1 to 30 April 2026."],
    [{ from: "2026-04-30", to: "2026-04-30", lines: 1 }, "ends on 29 April 2026. It holds 1 line for 30 April 2026."],
    [{ from: "2026-02-01", to: "2026-03-31", lines: 0 }, "starts on 1 April 2026. It holds nothing for 1 February to 31 March 2026."],
  ])("%o", (gap, words) => {
    expect(gaps.statement({ ...vat, notCovered: [gap] })).toContain(words);
  });

  it("says nothing of a return inside the year", () => {
    expect(gaps.statement({ ...vat, notCovered: [] })).toBe("");
  });
});

describe("the lines of another book", () => {
  const own = { lines: [line("A-1", "sales", "2026-03-10", 1200)] };
  const next = {
    lines: [line("B-1", "sales", "2026-04-10", 1200), line("B-2", "purchases", "2026-04-11", 60), line("B-3", "sales", "2026-05-10", 6000)],
  };
  beforeAll(() => {
    own.book = bookOf("2026-03-31");
    next.book = bookOf("2027-03-31");
  });
  const both = async (first) => gaps.withOtherBook({ engine }, first, await vatOf(first, "2026-04-30"), next);

  it("adds the lines of those days alone, and the boxes hold both books", async () => {
    const { vat, added } = await both(own);
    expect(added).toBe(2);
    expect(Object.values({ ...vat.boxes }).sort()).toEqual([400, 0, 400, 10, 390, 2000, 50, 0, 0].sort());
    expect(vat.hmrc).toMatchObject({ vatDueSales: 400, vatReclaimedCurrPeriod: 10, netVatDue: 390, totalValueSalesExVAT: 2000 });
    expect(vat.lines.box1.map((one) => one.entryNumber)).toEqual(["A-1", "B-1"]);
  });

  it("counts a sale that both books have once", async () => {
    const copied = line("A-2", "sales", "2026-04-10", 1200, { "diya-gl:vatPeriodEnd": "2026-04-30" });
    const { vat, added } = await both({ ...own, lines: [...own.lines, copied] });
    expect(added).toBe(1);
    expect(vat.boxes).toMatchObject({ box1: 400, box4: 10, box6: 2000 });
  });

  it("gives the whole-pound totals of both before they are rounded, for a caller that adds more", async () => {
    const inYear = { ...own, lines: [line("A-1", "sales", "2026-03-10", 120.48)] };
    const after = { ...next, lines: [line("B-1", "sales", "2026-04-10", 60.48)] };
    const { vat } = await gaps.withOtherBook({ engine }, inYear, await vatOf(inYear, "2026-04-30"), after);
    expect(vat.hmrcExact.totalValueSalesExVAT).toBeCloseTo(100.4 + 50.4, 6);
    expect(vat.hmrc.totalValueSalesExVAT).toBe(151);
  });

  it("names a sale of the other book that is entered as a debit", async () => {
    const debit = line("B-4", "sales", "2026-04-12", 240, { debitCreditCode: "D" });
    const { vat } = await gaps.withOtherBook({ engine }, own, await vatOf(own, "2026-04-30"), { ...next, lines: [...next.lines, debit] });
    expect(vat.sideUnclear.map((one) => one.entryNumber)).toEqual(["B-4"]);
  });
});

describe("the lines in no box", () => {
  const format = { date: (day) => day, money: (amount) => `£${amount}` };
  it("names each with its amount and the reason, as text", () => {
    const leftOut = [
      { entryNumber: "T-9", date: "2026-02-03", counterparty: "<b>HMRC</b>", amount: 120, reason: "It is outside the scope of VAT." },
    ];
    const html = gaps.leftOutHtml({ leftOut }, format);
    expect(html).toContain("2026-02-03, &lt;b&gt;HMRC&lt;/b&gt;");
    expect(html).toContain("£120");
    expect(html).toContain("It is outside the scope of VAT.");
  });

  it("is nothing when every line is in a box", () => {
    expect(gaps.leftOutHtml({ leftOut: [] }, format)).toBe("");
  });
});
