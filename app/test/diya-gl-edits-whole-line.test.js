// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-edits-whole-line.test.js — the edits of a line's payment and of a
// bank line's direction and code: what each changes, and the lines each refuses.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { changeLineBankCode, setLinePayment, removeLine } from "../lib/diya-gl-edits.js";
import * as engine from "../lib/diya-gl-engine.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd", "full"));
const lineOf = (all, entryNumber) => all.find((line) => line.entryNumber === entryNumber);
const opening = lines.find((line) => line.sourceJournalID === "bank" && line["diya-gl:bankCode"] === "BC");
const receipt = lines.find((line) => line.sourceJournalID === "bank" && line["diya-gl:bankCode"] === "DR");
const sale = lines.find((line) => line.sourceJournalID === "sales" && line.postingDate >= "2025-04-01");
const filed = engine.recordFiling(book, lines, {
  kind: "accounts",
  periodStart: "2025-04-01",
  periodEnd: "2026-03-31",
  filedDate: "2026-06-01",
});

describe("changeLineBankCode", () => {
  const params = { entryNumber: receipt.entryNumber, debitCreditCode: "C", bankCode: "CR" };

  it("moves the direction and the code together and leaves every other line and field", () => {
    const after = changeLineBankCode(book, lines, params);
    expect(lineOf(after, receipt.entryNumber)).toEqual({ ...receipt, "debitCreditCode": "C", "diya-gl:bankCode": "CR" });
    expect(after.filter((line, index) => line !== lines[index])).toHaveLength(1);
  });

  it("refuses a direction or a code that names nothing, a line of another journal, and a number no line has", () => {
    expect(() => changeLineBankCode(book, lines, { ...params, debitCreditCode: "X" })).toThrow(
      /expects debitCreditCode "D" or "C", got "X"/,
    );
    expect(() => changeLineBankCode(book, lines, { ...params, bankCode: " " })).toThrow(/expects a bankCode/);
    expect(() => changeLineBankCode(book, lines, { ...params, entryNumber: sale.entryNumber })).toThrow(/bank journal, got "sales"/);
    expect(() => changeLineBankCode(book, lines, { ...params, entryNumber: "TXN-NONE" })).toThrow("No line carries entryNumber TXN-NONE");
  });

  it("refuses the opening bank balance, a reversed line and a filed line", () => {
    expect(() => changeLineBankCode(book, lines, { ...params, entryNumber: opening.entryNumber })).toThrow(
      /it is an opening bank balance line/,
    );
    const reversed = removeLine(book, lines, { entryNumber: receipt.entryNumber, reason: "Entered twice" });
    expect(() => changeLineBankCode(book, reversed, params)).toThrow(/is reversed by/);
    expect(() => changeLineBankCode(filed, lines, params)).toThrow(engine.LockedPeriodError);
  });
});

describe("setLinePayment", () => {
  const params = { entryNumber: sale.entryNumber, paymentMethod: "cash" };

  it("sets how a sale was paid, and takes it off again for one not paid yet", () => {
    const paid = setLinePayment(book, lines, params);
    expect(lineOf(paid, sale.entryNumber)).toEqual({ ...sale, paymentMethod: "cash" });
    const unpaid = setLinePayment(book, paid, { ...params, paymentMethod: null });
    expect("paymentMethod" in lineOf(unpaid, sale.entryNumber)).toBe(false);
  });

  it("refuses an empty method, a bank line, a number no line has, a reversed line and a filed line", () => {
    expect(() => setLinePayment(book, lines, { ...params, paymentMethod: "" })).toThrow(/or null for a line not paid yet/);
    expect(() => setLinePayment(book, lines, { ...params, entryNumber: receipt.entryNumber })).toThrow(/is a bank line/);
    expect(() => setLinePayment(book, lines, { ...params, entryNumber: "TXN-NONE" })).toThrow("No line carries entryNumber TXN-NONE");
    const reversed = removeLine(book, lines, { entryNumber: sale.entryNumber, reason: "Entered twice" });
    expect(() => setLinePayment(book, reversed, params)).toThrow(/is reversed by/);
    expect(() => setLinePayment(filed, lines, params)).toThrow(engine.LockedPeriodError);
  });
});

describe("the engine the books page loads", () => {
  it("has both edits", () => {
    expect(engine.changeLineBankCode).toBe(changeLineBankCode);
    expect(engine.setLinePayment).toBe(setLinePayment);
  });
});
