// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/test/diya-gl-line-vat.test.js
// A sale or purchase line's net, VAT and gross: the books page's any-two rule (line-vat.js) and
// the engine edit that saves a line's code, gross and VAT together (changeLineVat).

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { createContext, runInContext } from "vm";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { changeLineVat, approveEntry, addSaleLine } from "../lib/diya-gl-edits.js";
import { recordedEdit } from "../lib/diya-gl-history.js";
import { closePeriod } from "../lib/diya-gl-filings.js";
import * as engine from "../lib/diya-gl-engine.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const context = createContext({});
runInContext(readFileSync(resolve(ROOT, "web/diya-gl.co.uk/public/line-vat.js"), "utf8"), context);
const { figuresOf, complete, changed } = context.DiyaGlLineVat;
const plain = (value) => JSON.parse(JSON.stringify(value));

const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "brickwork-pro", "ltd-vat"));
const who = { by: "Sam Ledger", via: "test", at: "2026-05-01T09:30:00Z" };
const lineOf = (all, entryNumber) => all.find((line) => line.entryNumber === entryNumber);

describe("the any-two rule", () => {
  it("takes the net from a gross and a VAT typed as the invoice prints them", () => {
    expect(plain(complete({ gross: 1111, vat: 344 }, "S"))).toEqual({ net: 767, vat: 344, gross: 1111, stated: true });
  });

  it("takes the gross from a net and a VAT", () => {
    expect(plain(complete({ net: 100, vat: 19.99 }, "S"))).toEqual({ net: 100, vat: 19.99, gross: 119.99, stated: true });
  });

  it("takes the VAT from a net and a gross", () => {
    expect(plain(complete({ net: 100, gross: 120.01 }, "S"))).toEqual({ net: 100, vat: 20.01, gross: 120.01, stated: true });
  });

  it("keeps all three when they add up, and refuses three that do not", () => {
    expect(plain(complete({ net: 767, vat: 344, gross: 1111 }, "S"))).toEqual({ net: 767, vat: 344, gross: 1111, stated: true });
    expect(plain(complete({ net: 767, vat: 344, gross: 1112 }, "S"))).toEqual({
      problem: "The net and the VAT do not add up to the gross.",
    });
  });

  it("takes the code's rate for the VAT when only the gross is typed, rounded to the penny", () => {
    expect(plain(complete({ gross: 100 }, "S"))).toEqual({ net: 83.33, vat: 16.67, gross: 100, stated: false });
    expect(plain(complete({ gross: 10.5 }, "R"))).toEqual({ net: 10, vat: 0.5, gross: 10.5, stated: false });
  });

  it("takes the code's rate for the VAT when only the net is typed, rounded to the penny", () => {
    expect(plain(complete({ net: 33.33 }, "S"))).toEqual({ net: 33.33, vat: 6.67, gross: 40, stated: false });
    expect(plain(complete({ net: 0.05 }, "S"))).toEqual({ net: 0.05, vat: 0.01, gross: 0.06, stated: false });
  });

  it("gives a zero-rated, exempt or outside-the-scope line no VAT, and refuses a typed one", () => {
    expect(plain(complete({ gross: 50 }, "Z"))).toEqual({ net: 50, vat: 0, gross: 50, stated: false });
    expect(plain(complete({ net: 50, vat: 0 }, "E"))).toEqual({ net: 50, vat: 0, gross: 50, stated: true });
    expect(complete({ gross: 50, vat: 10 }, "OS").problem).toBe("A OS line carries no VAT. Leave the VAT at 0.00.");
  });

  it("refuses a VAT alone and no figure at all", () => {
    expect(complete({ vat: 20 }, "S").problem).toBe("Give the net or the gross with the VAT.");
    expect(complete({}, "S").problem).toBe("Give the net or the gross.");
  });
});

describe("a saved line's figures", () => {
  it("reads a stated VAT as stated, and the rest of the gross as the net", () => {
    expect(plain(figuresOf({ amount: 1111, taxCode: "S", taxAmount: 344 }))).toMatchObject({
      net: 767,
      vat: 344,
      gross: 1111,
      stated: true,
    });
  });

  it("reads a line with no stated VAT at its code's rate, a line with no code as standard rated", () => {
    expect(plain(figuresOf({ amount: 8190, taxCode: "S", taxRate: 0.2 }))).toMatchObject({
      net: 6825,
      vat: 1365,
      gross: 8190,
      stated: false,
    });
    expect(plain(figuresOf({ amount: 120 }))).toMatchObject({ code: "S", net: 100, vat: 20, gross: 120 });
    expect(plain(figuresOf({ amount: 120, taxCode: "Z" }))).toMatchObject({ net: 120, vat: 0, gross: 120 });
  });

  it("reads a reverse charge line's amount as its net and gross, with its VAT beside it", () => {
    expect(plain(figuresOf({ amount: 500, taxCode: "RC", taxAmount: 100 }))).toMatchObject({
      net: 500,
      vat: 100,
      gross: 500,
      reverseCharge: true,
    });
  });
});

describe("one box changed where it stands", () => {
  const stated = { amount: 1111, taxCode: "S", taxRate: 0.2, taxAmount: 344 };
  const rated = { amount: 120, taxCode: "S", taxRate: 0.2 };

  it("a new VAT keeps the gross and moves the net", () => {
    expect(plain(changed(stated, "vat", 185.17))).toEqual({ taxCode: "S", taxRate: 0.2, amount: 1111, taxAmount: 185.17 });
    expect(plain(changed(rated, "vat", 19.5))).toEqual({ taxCode: "S", taxRate: 0.2, amount: 120, taxAmount: 19.5 });
  });

  it("a new gross or net keeps a stated VAT", () => {
    expect(plain(changed(stated, "gross", 1200))).toEqual({ taxCode: "S", taxRate: 0.2, amount: 1200, taxAmount: 344 });
    expect(plain(changed(stated, "net", 800))).toEqual({ taxCode: "S", taxRate: 0.2, amount: 1144, taxAmount: 344 });
  });

  it("a new gross or net on a line with no stated VAT keeps the rate", () => {
    expect(plain(changed(rated, "gross", 240))).toEqual({ taxCode: "S", taxRate: 0.2, amount: 240, taxAmount: null });
    expect(plain(changed(rated, "net", 50))).toEqual({ taxCode: "S", taxRate: 0.2, amount: 60, taxAmount: null });
  });

  it("a new code keeps the gross and takes the new code's rate", () => {
    expect(plain(changed(stated, "code", "Z", 0))).toEqual({ taxCode: "Z", taxRate: 0, amount: 1111, taxAmount: null });
    expect(plain(changed(rated, "code", "R", 0.05))).toEqual({ taxCode: "R", taxRate: 0.05, amount: 120, taxAmount: null });
  });
});

describe("changeLineVat", () => {
  it("saves the code, the gross and the stated VAT together", () => {
    const after = changeLineVat(book, lines, { entryNumber: "TXN-0014", taxCode: "S", taxRate: 0.2, amount: 1111, taxAmount: 344 });
    expect(lineOf(after, "TXN-0014")).toMatchObject({ taxCode: "S", taxRate: 0.2, amount: 1111, taxAmount: 344 });
    expect(lineOf(after, "TXN-0018")).toBe(lineOf(lines, "TXN-0018"));
  });

  it("drops a stated VAT when the VAT goes back to the code's rate", () => {
    const stated = changeLineVat(book, lines, { entryNumber: "TXN-0014", taxCode: "S", taxRate: 0.2, amount: 1111, taxAmount: 344 });
    const rated = changeLineVat(book, stated, { entryNumber: "TXN-0014", taxCode: "Z", taxRate: 0, amount: 1111, taxAmount: null });
    expect(lineOf(rated, "TXN-0014")).toMatchObject({ taxCode: "Z", taxRate: 0, amount: 1111 });
    expect("taxAmount" in lineOf(rated, "TXN-0014")).toBe(false);
  });

  it("refuses a bank line, an unknown code and a line it cannot find", () => {
    expect(() => changeLineVat(book, lines, { entryNumber: "TXN-0001", taxCode: "S", taxRate: 0.2, amount: 1, taxAmount: null })).toThrow(
      /changes a sale or a purchase; TXN-0001 is a bank line/,
    );
    expect(() => changeLineVat(book, lines, { entryNumber: "TXN-0014", taxCode: "X", taxRate: 0, amount: 1, taxAmount: null })).toThrow(
      /"X" is not a VAT code/,
    );
    expect(() => changeLineVat(book, lines, { entryNumber: "TXN-9999", taxCode: "S", taxRate: 0.2, amount: 1, taxAmount: null })).toThrow(
      /No line carries entryNumber TXN-9999/,
    );
  });

  it("refuses a reverse charge line", () => {
    const rc = addSaleLine(book, lines, {
      line: {
        entryNumber: "TXN-9002",
        sourceJournalID: "sales",
        postingDate: "2025-05-02",
        accountMainID: "sales-product-a",
        amount: 500,
        taxCode: "RC",
        taxAmount: 100,
        documentType: "invoice",
        detailComment: "EU services",
      },
    });
    expect(() => changeLineVat(book, rc, { entryNumber: "TXN-9002", taxCode: "S", taxRate: 0.2, amount: 600, taxAmount: 100 })).toThrow(
      /reverse charge line/,
    );
  });

  it("refuses a line in a closed period", () => {
    const closed = closePeriod(book, lines, {
      periodStart: "2025-04-01",
      periodEnd: "2025-04-30",
      closedDate: "2025-05-15",
      reason: "April's books are final",
    });
    expect(() =>
      changeLineVat(closed, lines, { entryNumber: "TXN-0014", taxCode: "S", taxRate: 0.2, amount: 1111, taxAmount: 344 }),
    ).toThrow(/changeLineVat/);
  });

  it("takes the approval mark off a line whose stated VAT changes", () => {
    const approved = recordedEdit(
      approveEntry,
      book,
      lines,
      { entryNumber: "TXN-0014", approver: "Jo Director", approvedDate: "2025-04-11" },
      who,
    );
    const stated = recordedEdit(
      changeLineVat,
      approved.book,
      approved.lines.map((line) => (line.entryNumber === "TXN-0014" ? { ...line, taxAmount: 1365 } : line)),
      { entryNumber: "TXN-0014", taxCode: "S", taxRate: 0.2, amount: 8190, taxAmount: 1300 },
      who,
    );
    expect(lineOf(stated.lines, "TXN-0014")["diya-gl:approvedBy"]).toBeUndefined();
  });

  it("is in the engine the books page loads", () => {
    expect(engine.changeLineVat).toBe(changeLineVat);
  });
});
