// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// ltd-closing-debtors-helper.test.js -- a sale added to a Company book leaves
// the closing-debtors listing behind the ledger; the book warning names the
// gap and its helper rewrites the listing from the unpaid sales, after which
// the balance sheet's trade debtors agree with the listing again.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData, diyaGlToScenario, extractTaxDataFromBook } from "../lib/diya-gl-loader.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { runBookChecks, previewBookHelper, applyBookHelper } from "../lib/book-checks.js";
import { addSaleLine } from "../lib/diya-gl-edits.js";
import { calculateExpectedTax } from "../lib/tax/income-tax.js";
import * as ltd from "../products/ltd.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, "..", "..");
const ID = "book-ltd-closing-debtors-listing";
const ENGINE_CHECK = "Published balance sheet: trade debtors = closing debtors";

const { book, lines } = loadDiyaGlData(resolve(REPO_ROOT, "examples", "brickwork-pro", "ltd-vat"));
const taxData = extractTaxDataFromBook(book, "ltd");

const SALE = {
  entryNumber: "NEW-0001",
  sourceJournalID: "sales",
  postingDate: "2026-03-25",
  accountMainID: "sales-product-a",
  amount: 1200,
  documentType: "invoice",
  documentReference: "INV-NEW",
  detailComment: "Northgate Contracts",
  taxCode: "S",
  taxRate: 0.2,
};

function failingEngineChecks(someBook, someLines) {
  const scenario = diyaGlToScenario(someBook, someLines, "ltd");
  const results = calculateFromDiyaGl(someBook, someLines, "ltd", taxData, scenario);
  const yearEnd = new Date(someBook.documentInfo.periodCoveredEnd).toISOString().slice(0, 10);
  return ltd
    .checkCompliance({ ...results }, { ...scenario, ...scenario.expected }, taxData, calculateExpectedTax, yearEnd)
    .filter((check) => !check.pass)
    .map((check) => check.name);
}

function warningOf(someBook, someLines) {
  return runBookChecks({ book: someBook, lines: someLines, taxData }).results.find((result) => result.id === ID);
}

describe("the closing debtors listed against the trade debtors the ledger carries", () => {
  it("agree on the example book, which carries no helper", () => {
    const warning = warningOf(book, lines);
    expect(warning.result).toBe("pass");
    expect(warning.helper).toBeUndefined();
    expect(failingEngineChecks(book, lines)).toEqual([]);
  });

  it("part when an unpaid sale is added, and the warning names both figures", () => {
    const added = addSaleLine(book, lines, { line: SALE });
    const warning = warningOf(book, added);

    expect(warning.result).toBe("warn");
    expect(warning.actual).toBe(1200);
    expect(warning.offenders).toEqual([{ listing: 12060, ledger: 13260, difference: 1200 }]);
    expect(warning.consequence).toBe(
      "The closing debtors list £12,060.00 but the ledger carries £13,260.00 of trade debtors at the year end, so the published balance sheet's trade debtors disagree with the listing.",
    );
    expect(warning.helper).toEqual({ id: ID, label: "List the unpaid sales as the closing debtors", kind: "book" });
    expect(failingEngineChecks(book, added)).toEqual([ENGINE_CHECK]);
  });

  it("the helper previews the unpaid sales, newest last, totalling the ledger's figure", () => {
    const added = addSaleLine(book, lines, { line: SALE });
    const preview = previewBookHelper({ book, lines: added }, ID);

    expect(preview.title).toBe("List the unpaid sales as the closing debtors");
    expect(preview.summary).toBe(
      "This will replace the closing debtors with 3 entries totalling £13,260.00. The opening debtors and the lines do not move.",
    );
    // The example lists its closing debtors under invoice numbers the sales
    // lines do not carry, so each of them is removed and each unpaid sale added.
    expect(preview.changes).toEqual([
      { entryNumber: "INV-1510", what: "closing debtor removed", was: "Acme Developments £8,442.00", becomes: "" },
      { entryNumber: "INV-1520", what: "closing debtor removed", was: "HomeStyle Renovations £3,618.00", becomes: "" },
      { entryNumber: "INV-111", what: "closing debtor added", was: "", becomes: "Acme Developments £8,442.00" },
      { entryNumber: "INV-211", what: "closing debtor added", was: "", becomes: "HomeStyle Renovations £3,618.00" },
      { entryNumber: "INV-NEW", what: "closing debtor added", was: "", becomes: "Northgate Contracts £1,200.00" },
    ]);
  });

  it("the preview shows what an invoice already listed was, and names only the new sale an addition", () => {
    const listedBySale = {
      ...book,
      debtors: book.debtors
        .filter((entry) => entry.timing === "opening")
        .concat([
          { counterparty: "Acme Developments", invoice: "INV-111", amount: 8000, timing: "closing" },
          { counterparty: "HomeStyle Renovations", invoice: "INV-211", amount: 3618, timing: "closing" },
        ]),
    };
    const added = addSaleLine(listedBySale, lines, { line: SALE });
    const { changes } = previewBookHelper({ book: listedBySale, lines: added }, ID);

    expect(changes).toEqual([
      { entryNumber: "INV-111", what: "closing debtor", was: "Acme Developments £8,000.00", becomes: "Acme Developments £8,442.00" },
      {
        entryNumber: "INV-211",
        what: "closing debtor",
        was: "HomeStyle Renovations £3,618.00",
        becomes: "HomeStyle Renovations £3,618.00",
      },
      { entryNumber: "INV-NEW", what: "closing debtor added", was: "", becomes: "Northgate Contracts £1,200.00" },
    ]);
    for (const change of changes) {
      expect(change.was, change.entryNumber).not.toBeUndefined();
      expect(change.becomes, change.entryNumber).not.toBeUndefined();
    }
  });

  it("after Apply the listing and the ledger agree, and every engine check passes", () => {
    const added = addSaleLine(book, lines, { line: SALE });
    const applied = applyBookHelper({ book, lines: added }, ID);

    expect(applied.debtors.filter((entry) => entry.timing === "opening")).toEqual(
      book.debtors.filter((entry) => entry.timing === "opening"),
    );
    expect(applied.debtors.filter((entry) => entry.timing === "closing").reduce((total, entry) => total + entry.amount, 0)).toBe(13260);
    expect(warningOf(applied, added).result).toBe("pass");
    expect(failingEngineChecks(applied, added)).toEqual([]);
    expect(book.debtors.filter((entry) => entry.timing === "closing").map((entry) => entry.amount)).toEqual([8442, 3618]);
  });

  it("a receipt taken off the bank leaves more owed, and the oldest unpaid invoice is listed in part", () => {
    const receipt = lines.find(
      (line) => line.sourceJournalID === "bank" && line["diya-gl:bankCode"] === "DR" && line.postingDate >= "2026-03-01",
    );
    const without = lines.filter((line) => line !== receipt);
    const warning = warningOf(book, without);
    expect(warning.result).toBe("warn");
    expect(warning.actual).toBe(receipt.amount);

    const applied = applyBookHelper({ book, lines: without }, ID);
    const closing = applied.debtors.filter((entry) => entry.timing === "closing");
    expect(closing.reduce((total, entry) => Math.round((total + entry.amount) * 100) / 100, 0)).toBe(12060 + receipt.amount);
    expect(failingEngineChecks(applied, without)).toEqual([]);
  });
});
