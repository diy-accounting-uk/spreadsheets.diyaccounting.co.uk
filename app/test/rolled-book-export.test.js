// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// rolled-book-export.test.js — a book just rolled forward holds its opening
// journal and nothing else, so its package has no sales or purchases to take
// an accounting period from. The package reader takes the period the
// package's own sheet states instead (Admin!F21, the year end), so the
// rolled book writes and reads back at once.

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { rollForward } from "../lib/diya-gl-roll-forward.js";
import { savePackageZip } from "../lib/product-workbook.js";
import { readBookSource } from "../lib/diya-gl-interchange.js";
import { PRODUCTS } from "../lib/products.js";
import { periodCovered } from "../lib/xlsx-exporter.js";
import { NoEntriesError } from "../lib/no-entries-error.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "brickwork-pro-accruals", "ltd"));
const rateData = parseTOML(readFileSync(resolve(ROOT, "app", "data", "ltd-2027.toml"), "utf8"));
const rolled = rollForward(book, lines, rateData);

const shape = (someLines) =>
  someLines
    .map((line) => [line.sourceJournalID, String(line.accountMainID), line.debitCreditCode, line.amount])
    .sort((a, b) => a.join("|").localeCompare(b.join("|")));

describe("a book just rolled forward, through its package", async () => {
  const { zip, filename } = await savePackageZip(rolled.book, rolled.lines);
  const source = await readBookSource(zip, filename, { products: PRODUCTS });

  it("holds no sales or purchases", () => {
    expect(rolled.lines.filter((line) => line.sourceJournalID === "sales" || line.sourceJournalID === "purchases")).toEqual([]);
  });

  it("reads back on the rolled year, taken from the package's own year end", () => {
    expect(rolled.book.documentInfo.periodCoveredStart).toBe("2026-04-01");
    expect(source.book.documentInfo.periodCoveredStart).toBe("2026-04-01");
    expect(source.book.documentInfo.periodCoveredEnd).toBe("2027-03-31");
  });

  it("reads back the opening journal and the opening bank balances it was written with", () => {
    expect(shape(source.lines)).toEqual(shape(rolled.lines));
  });
});

describe("periodCovered", () => {
  it("still refuses a package with no postings and no stated period", () => {
    expect(() => periodCovered(3, [])).toThrow(NoEntriesError);
  });
});
