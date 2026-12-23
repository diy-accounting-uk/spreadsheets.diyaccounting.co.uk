// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// The Company month tabs hold what the bank settled of an invoice in column K,
// so M counts no days outstanding on a paid one. A bank line settles the
// entries its confirmed match names, or the invoice whose reference and name it
// quotes on or after the invoice's day.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

import { loadDiyaGlData, diyaGlToScenario } from "../lib/diya-gl-loader.js";
import { cellWrites } from "../products/ltd.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "cheese-shop", "l7"));

function rowOf(someLines, file, tab, reference) {
  const sheet = cellWrites(diyaGlToScenario(book, someLines, "ltd"), 2026)[file][tab];
  const [cell] = Object.entries(sheet).find(([ref, value]) => /^C\d+$/.test(ref) && value === reference);
  const row = cell.slice(1);
  return { amount: sheet[`F${row}`], settled: sheet[`K${row}`] };
}

const invoice = lines.find((line) => line.documentReference === "CCS-101");
const batch = lines.find((line) => line["diya-gl:settlesEntry"]?.entries.some((entry) => entry.entryNumber === invoice.entryNumber));
const replaced = (change) => lines.map((line) => (line === batch ? change(line) : line));
const unmatched = ({ "diya-gl:settlesEntry": _match, ...line }) => line;

describe("what the bank settled of a Company invoice", () => {
  it("a credit invoice paid inside the month's batched receipt states its whole amount", () => {
    expect(batch.documentReference).toBe("ST-202604-BI");
    expect(batch.detailComment).not.toBe(invoice.detailComment);
    expect(rowOf(lines, "Sales.xlsx", "Apr", "CCS-101")).toEqual({ amount: 720, settled: 720 });
  });

  it("a match that is only suggested, or no match, leaves the invoice outstanding", () => {
    const suggested = replaced((line) => ({ ...line, "diya-gl:settlesEntry": { ...line["diya-gl:settlesEntry"], state: "suggested" } }));
    expect(rowOf(suggested, "Sales.xlsx", "Apr", "CCS-101").settled).toBeUndefined();
    expect(rowOf(replaced(unmatched), "Sales.xlsx", "Apr", "CCS-101").settled).toBeUndefined();
  });

  it("a receipt that quotes the invoice's reference and name settles its own amount, and one dated before the invoice settles nothing", () => {
    const quoting = (postingDate) =>
      replaced((line) => ({
        ...unmatched(line),
        documentReference: invoice.documentReference,
        detailComment: invoice.detailComment,
        amount: 300,
        postingDate,
      }));
    expect(rowOf(quoting("2026-04-28"), "Sales.xlsx", "Apr", "CCS-101")).toEqual({ amount: 720, settled: 300 });
    expect(rowOf(quoting("2026-04-02"), "Sales.xlsx", "Apr", "CCS-101").settled).toBeUndefined();
  });

  it("the invoices unpaid at the year end stay outstanding, though the opening ones carry the same numbers", () => {
    expect(rowOf(lines, "Sales.xlsx", "Mar", "CCS-112")).toEqual({ amount: 780, settled: undefined });
    expect(rowOf(lines, "Purchases.xlsx", "Mar", "BCW-4212")).toEqual({ amount: 6290, settled: undefined });
  });
});
