// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// derivations-vat-return.test.js — deriveVatReturn over the two example
// company books, over generated books and over small books with a stated
// answer: the workbook's figures equal the engine's own VATQtr form for each
// period end, a quarter of standard rated lines answers those figures, a
// quarter with other tax codes answers each line's VAT by its code, the
// attributed lines add up to the boxes, and the refusals name what is wrong.

import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { readFileSync } from "fs";
import * as fc from "fast-check";
import { parse as parseTOML } from "smol-toml";
import { beforeAll, describe, expect, it } from "vitest";

import { calculatedResultsFor } from "../bin/export.js";
import { diyaGlToScenario, loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { loadTaxDataForBook } from "../lib/product-workbook.js";
import { buildNewBook } from "../lib/diya-gl-new-book.js";
import { validateBook } from "../lib/diya-gl-schema.js";
import { addPurchaseLine, addSaleLine } from "../lib/diya-gl-edits.js";
import { LTD_PURCHASE_CODE_MAP, LTD_SALES_CODE_MAP } from "../lib/scenario-extractor.js";
import { deriveVatReturn, interfaceRows, isoFromSerial, vatReturnFromResults } from "../lib/derivations/vat-return.js";
import { buildBooksFromPlan, companyBookPlans } from "./support/book-generators.js";
import { cellWrites as seCellWrites } from "../products/se/writes.js";
import { cellWrites as ltdCellWrites } from "../products/ltd/writes.js";

const EXAMPLES_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "examples");
const BRICKWORK_LTD_VAT = resolve(EXAMPLES_DIR, "brickwork-pro", "ltd-vat");

const EXAMPLES = [
  { name: "BrickWork Pro Ltd", dir: BRICKWORK_LTD_VAT, vrn: "376543219", straddling: 0, allStandardRated: true },
  {
    name: "Precision Code Ltd",
    dir: resolve(EXAMPLES_DIR, "precision-code-ltd", "full"),
    vrn: "123456789",
    straddling: 10,
    allStandardRated: false,
  },
];

const pence = (value) => Math.round(value * 100) / 100;

function expectWorkbookForm(boxes, form) {
  expect(boxes.box1).toBe(pence(form.G9));
  expect(boxes.box2).toBe(0);
  expect(boxes.box3).toBe(pence(form.G13));
  expect(boxes.box4).toBe(pence(form.G15));
  expect(Math.abs(boxes.box5 - form.G17)).toBeLessThan(0.011);
  expect(boxes.box6).toBe(Math.round(form.G21));
  expect(boxes.box7).toBe(Math.round(form.G23));
  expect(boxes.box8).toBe(0);
  expect(boxes.box9).toBe(0);
}

// The sales or purchases lines of a quarter the engine reads, with no
// straddling period end, that are not standard rated at 20%.
function departingLines(lines, journal, start, end) {
  const map = journal === "sales" ? LTD_SALES_CODE_MAP : LTD_PURCHASE_CODE_MAP;
  return lines.filter(
    (l) =>
      l.sourceJournalID === journal &&
      map[l.accountMainID] &&
      l["diya-gl:vatPeriodEnd"] === undefined &&
      l.postingDate >= start &&
      l.postingDate <= end &&
      (l.taxCode !== "S" || l.taxRate !== 0.2),
  );
}

const grossOf = (lines) => lines.reduce((sum, l) => sum + (l.documentType === "credit-note" ? -l.amount : l.amount), 0);

// The four quarters the package's VATQtr1 to VATQtr4 forms are filled for,
// and the fifth that reaches past the year end into the straddling rows.
function quarterForms(results) {
  const forms = [];
  for (let q = 1; q <= 5; q++) {
    const form = results[`Vatreturns.xlsx!VATQtr${q}`];
    forms.push({ q, periodEnd: isoFromSerial(form.G5), dueDate: isoFromSerial(form.G7), form });
  }
  return forms;
}

describe("deriveVatReturn", () => {
  for (const example of EXAMPLES) {
    describe(example.name, () => {
      let book;
      let lines;
      let results;
      beforeAll(async () => {
        ({ book, lines } = loadDiyaGlData(example.dir));
        results = calculatedResultsFor(book, lines, await loadTaxDataForBook(book));
      });

      it("states the workbook's figures for the five quarters the package's return forms are filled for, box by box", async () => {
        for (const { periodEnd, dueDate, form } of quarterForms(results)) {
          const answer = await deriveVatReturn(book, lines, { periodEnd });
          expect(answer.periodEnd).toBe(periodEnd);
          expect(answer.dueDate).toBe(dueDate);
          expectWorkbookForm(answer.workbookBoxes, form);
          if (example.allStandardRated) {
            expect(answer.followsTaxCodes).toBe(false);
            expect(answer.boxes).toEqual(answer.workbookBoxes);
            expect(answer.workbookDifference).toBeNull();
          }
        }
      });

      it("states the workbook's figures for every in-year month end, equal to the interface row's quarter columns", async () => {
        const rows = interfaceRows(results, "ltd").filter((r) => r.quarter);
        expect(rows).toHaveLength(15);
        for (const row of rows) {
          const answer = await deriveVatReturn(book, lines, { periodEnd: row.periodEnd });
          expect(answer.workbookBoxes.box1).toBe(pence(row.quarter.salesVat));
          expect(answer.workbookBoxes.box4).toBe(pence(row.quarter.purchasesVat));
          expect(answer.workbookBoxes.box6).toBe(Math.round(row.quarter.salesNet));
          expect(answer.workbookBoxes.box7).toBe(Math.round(row.quarter.purchasesNet));
          if (example.allStandardRated) expect(answer.boxes).toEqual(answer.workbookBoxes);
          expect(answer.months).toHaveLength(3);
          expect(answer.months[2].periodEnd).toBe(row.periodEnd);
        }
      });

      it("attributes lines whose contributions add up to the boxes, and box 5 to HMRC's own check", async () => {
        const answer = await deriveVatReturn(book, lines, { periodEnd: "2025-09-30", periodStart: "2025-07-01", periodKey: "25A2" });
        expect(answer.periodKey).toBe("25A2");
        expect(answer.periodStart).toBe("2025-07-01");
        expect(answer.vatRegistrationNumber).toBe(example.vrn);
        expect(answer.scheme).toBe("standard");
        const total = (entries) => pence(entries.reduce((sum, entry) => sum + entry.contributes, 0));
        expect(Math.abs(total(answer.lines.box1) - answer.boxes.box1)).toBeLessThan(0.02);
        expect(Math.abs(total(answer.lines.box4) - answer.boxes.box4)).toBeLessThan(0.02);
        expect(Math.abs(total(answer.lines.box6) - answer.boxes.box6)).toBeLessThan(0.51);
        expect(Math.abs(total(answer.lines.box7) - answer.boxes.box7)).toBeLessThan(0.51);
        expect(answer.lines.box1.length).toBeGreaterThan(0);
        expect(answer.lines.box4.length).toBeGreaterThan(0);
        expect(answer.hmrc.netVatDue).toBe(pence(answer.hmrc.totalVatDue - answer.hmrc.vatReclaimedCurrPeriod));
        expect(answer.hmrc.totalVatDue).toBe(pence(answer.hmrc.vatDueSales + answer.hmrc.vatDueAcquisitions));
        for (const entry of [...answer.lines.box1, ...answer.lines.box6]) {
          expect(entry.date >= "2025-07-01" && entry.date <= "2025-09-30").toBe(true);
        }
      });

      it("takes the straddling lines by their own period end", async () => {
        const straddling = lines.filter((l) => l["diya-gl:vatPeriodEnd"] !== undefined);
        expect(straddling).toHaveLength(example.straddling);
        // The quarter ending three months after the year end reads rows 18 to
        // 20, which only the straddling lines feed.
        const answer = await deriveVatReturn(book, lines, { periodEnd: "2026-06-30" });
        const afterYear = straddling.filter((l) => l.sourceJournalID === "sales" && l["diya-gl:vatPeriodEnd"] > "2026-03-31");
        expect(answer.lines.box1.map((l) => l.entryNumber).sort()).toEqual(afterYear.map((l) => l.entryNumber).sort());
      });

      it.each([
        ["2025-06-01", "2025-09-30", 4],
        ["2025-04-01", "2025-08-31", 5],
        ["2025-04-01", "2026-03-31", 12],
      ])("answers a period from %s to %s with the workbook's own months, %d of them", async (periodStart, periodEnd, count) => {
        const answer = await deriveVatReturn(book, lines, { periodStart, periodEnd });
        const months = interfaceRows(results, "ltd").filter((row) => row.periodEnd > periodStart && row.periodEnd <= periodEnd);
        const total = (field) => months.reduce((sum, { month }) => sum + month[field], 0);
        expect(answer.months.map((month) => month.periodEnd)).toEqual(months.map((month) => month.periodEnd));
        expect(answer.months).toHaveLength(count);
        expect(answer).toMatchObject({ periodStart, periodEnd });
        expect(answer.workbookBoxes.box1).toBe(pence(total("salesVat")));
        expect(answer.workbookBoxes.box4).toBe(pence(total("purchasesVat")));
        expect(answer.workbookBoxes.box6).toBe(Math.round(total("salesNet")));
        expect(answer.workbookBoxes.box7).toBe(Math.round(total("purchasesNet")));
        if (example.allStandardRated) expect(answer.boxes).toEqual(answer.workbookBoxes);
        const contributed = answer.lines.box1.reduce((sum, { contributes }) => sum + contributes, 0);
        expect(Math.abs(contributed - answer.boxes.box1)).toBeLessThan(0.005 * answer.lines.box1.length + 0.01);
      });

      it("refuses a period end the book does not carry, and a start before the book's months", async () => {
        await expect(deriveVatReturn(book, lines, { periodEnd: "2025-09-15" })).rejects.toThrow(
          "DIYA-GL works out VAT periods that end on the last day of a month, and 15 September 2025 is not one. The month ends next to it are 31 August 2025 and 30 September 2025.",
        );
        await expect(deriveVatReturn(book, lines, { periodEnd: "2030-06-30" })).rejects.toThrow(
          /^This DIYA-GL book has no VAT period that ends on 30 June 2030\. Its VAT periods end on a month end from 30 April 2025 to \d+ \w+ 2026\.$/,
        );
        await expect(deriveVatReturn(book, lines, { periodEnd: "2025-09-30", periodStart: "2025-03-31" })).rejects.toThrow(
          "This DIYA-GL book's months start on 1 April 2025, so the VAT period from 31 March 2025 to 30 September 2025 is not one that it can answer. The quarter that ends on 30 September 2025 starts on 1 July 2025.",
        );
        await expect(deriveVatReturn(book, lines, { periodEnd: "2025-03-31" })).rejects.toThrow(
          /earliest quarter this book answers ends 2025-04-30/,
        );
        await expect(deriveVatReturn(book, lines, {})).rejects.toThrow(/requires periodEnd/);
      });
    });
  }

  it("takes the VAT of Precision Code Ltd's outside the scope and non-supply lines out of the workbook's boxes, and agrees with it on the exempt lines, quarter by quarter", async () => {
    const { book, lines } = loadDiyaGlData(resolve(EXAMPLES_DIR, "precision-code-ltd", "full"));
    const notSupplies = [];
    for (const [start, end] of [
      ["2025-04-01", "2025-06-30"],
      ["2025-07-01", "2025-09-30"],
      ["2025-10-01", "2025-12-31"],
      ["2026-01-01", "2026-03-31"],
    ]) {
      const answer = await deriveVatReturn(book, lines, { periodEnd: end });
      const sales = departingLines(lines, "sales", start, end);
      const purchases = departingLines(lines, "purchases", start, end);
      expect(sales.every((l) => l.taxCode === "OS" || l.taxCode === "NA")).toBe(true);
      expect(purchases.every((l) => l.taxCode === "OS" || l.taxCode === "E")).toBe(true);
      expect(purchases.length).toBeGreaterThan(0);
      const workbook = answer.workbookBoxes;
      // The workbook takes no VAT off a line whose code carries none, and
      // counts it whole in box 6 or box 7. The return counts an outside the
      // scope sale and an exempt purchase whole too; a sale that is not a
      // supply and an outside the scope purchase are in none of its boxes.
      const notSupply = sales.filter((l) => l.taxCode === "NA");
      notSupplies.push(...notSupply);
      const outsideScopePurchases = purchases.filter((l) => l.taxCode === "OS");
      expect(Math.abs(answer.boxes.box1 - workbook.box1)).toBeLessThan(0.011);
      expect(Math.abs(answer.boxes.box4 - workbook.box4)).toBeLessThan(0.011);
      expect(answer.boxes.box3).toBe(answer.boxes.box1);
      expect(answer.boxes.box5).toBe(pence(answer.boxes.box3 - answer.boxes.box4));
      expect(Math.abs(answer.boxes.box6 - (workbook.box6 - grossOf(notSupply)))).toBeLessThanOrEqual(1);
      expect(answer.lines.box6.some((l) => l.taxCode === "NA")).toBe(false);
      expect(Math.abs(answer.boxes.box7 - (workbook.box7 - grossOf(outsideScopePurchases)))).toBeLessThanOrEqual(1);
      expect(answer.followsTaxCodes).toBe(true);
      expect(answer.workbookDifference).toMatch(/so the boxes follow each line's tax code and differ from the workbook's VAT return/);
      expect(answer.workbookDifference).toContain(`box 7 £${answer.boxes.box7.toLocaleString("en-GB")}`);
      expect(answer.notes).toContain(answer.workbookDifference);
      const total = (entries) => pence(entries.reduce((sum, entry) => sum + entry.contributes, 0));
      expect(Math.abs(total(answer.lines.box4) - answer.boxes.box4)).toBeLessThan(0.011);
      expect(Math.abs(total(answer.lines.box7) - answer.boxes.box7)).toBeLessThanOrEqual(0.5);
      expect(answer.lines.box7.some((l) => l.taxCode === "OS")).toBe(false);
    }
    expect(notSupplies.map((l) => [l.postingDate, l.accountMainID, l.detailComment, l.amount])).toEqual([
      ["2025-08-01", "investment-grants-received", "Innovate UK", 2500],
    ]);
  });

  describe("a book whose lines carry other tax codes", () => {
    const rateData = parseTOML(readFileSync(resolve(EXAMPLES_DIR, "..", "app", "data", "ltd-2025.toml"), "utf8"));
    let sequence = 0;
    const trade = (journal, day, account, amount, taxCode, extra = {}) => ({
      entryNumber: `T-${String(++sequence).padStart(3, "0")}`,
      sourceJournalID: journal,
      postingDate: day,
      accountMainID: account,
      amount,
      documentType: "invoice",
      documentReference: `REF-${sequence}`,
      detailComment: "Counterparty",
      taxCode,
      ...extra,
    });
    const bookWith = (entries) => {
      const book = buildNewBook({ product: "ltd", businessName: "Tax Codes Ltd", yearEnd: "2026-03-31", vatRegistered: true }, rateData);
      let lines = [];
      for (const line of entries) {
        lines = line.sourceJournalID === "sales" ? addSaleLine(book, lines, { line }) : addPurchaseLine(book, lines, { line });
      }
      return { book, lines };
    };

    it("one zero-rated sale and one exempt purchase beside standard rated lines give the boxes worked by hand, which the workbook's VAT return equals", async () => {
      const { book, lines } = bookWith([
        trade("sales", "2025-07-10", "sales-product-a", 1200, "S", { taxRate: 0.2 }),
        trade("sales", "2025-08-12", "sales-product-b", 500, "Z", { taxRate: 0 }),
        trade("purchases", "2025-07-20", "stock-and-materials", 240, "S", { taxRate: 0.2 }),
        trade("purchases", "2025-09-01", "insurance", 300, "E", { taxRate: 0 }),
      ]);
      const answer = await deriveVatReturn(book, lines, { periodEnd: "2025-09-30" });
      // Box 1: 1200 / 6 = 200. Box 4: 240 / 6 = 40. Box 6: 1000 + 500. Box 7: 200 + 300.
      const byHand = { box1: 200, box2: 0, box3: 200, box4: 40, box5: 160, box6: 1500, box7: 500, box8: 0, box9: 0 };
      expect(answer.boxes).toEqual(byHand);
      expect(answer.workbookBoxes).toEqual(byHand);
      expect(answer.followsTaxCodes).toBe(true);
      expect(answer.workbookDifference).toBeNull();
      expect(answer.lines.box1.map((l) => l.taxCode)).toEqual(["S"]);
      expect(answer.lines.box6.map((l) => [l.taxCode, l.contributes])).toEqual([
        ["S", 1000],
        ["Z", 500],
      ]);
      expect(answer.lines.box7.map((l) => [l.taxCode, l.contributes])).toEqual([
        ["S", 200],
        ["E", 300],
      ]);
    });

    it("every tax code puts its line in the boxes HMRC names for it", async () => {
      const { book, lines } = bookWith([
        trade("sales", "2025-10-03", "sales-product-a", 1200, "S"),
        trade("sales", "2025-10-04", "sales-product-a", 120, "S", { documentType: "credit-note" }),
        trade("sales", "2025-10-05", "sales-product-b", 105, "R"),
        trade("sales", "2025-10-06", "sales-product-c", 400, "E"),
        trade("sales", "2025-10-07", "sales-product-c", 300, "OS"),
        trade("sales", "2025-10-08", "other-income", 900, "RC"),
        trade("sales", "2025-11-09", "investment-grants-received", 2500, "NA"),
        trade("purchases", "2025-10-10", "stock-and-materials", 600, "S", { taxRate: 0.2 }),
        trade("purchases", "2025-10-11", "rent-and-rates", 210, "R", { taxRate: 0.05 }),
        trade("purchases", "2025-10-12", "repairs-and-maintenance", 80, "Z"),
        trade("purchases", "2025-10-13", "travel-and-hotels", 45, "OS"),
        trade("purchases", "2025-10-14", "directors-wages", 1000, "NA"),
        trade("purchases", "2025-11-15", "legal-and-professional", 1000, "RC"),
        trade("purchases", "2025-12-16", "stock-and-materials", 2000, "RC", { "diya-gl:cisRate": 0.2 }),
      ]);
      const answer = await deriveVatReturn(book, lines, { periodEnd: "2025-12-31" });
      // Box 1: 200 - 20 (S less its credit note) + 5 (R) + 200 + 400 (the two reverse charge purchases).
      // Box 4: 100 (S) + 10 (R) + 200 + 400 (reverse charge).
      // Box 6: 1000 - 100 + 100 + 400 + 300 + 900, and 1000 for the reverse charge purchase of a service from abroad.
      // Box 7: 500 + 200 + 80, and 1000 + 2000 for both reverse charge purchases; the OS and NA purchases are left out.
      expect(answer.boxes).toEqual({ box1: 785, box2: 0, box3: 785, box4: 710, box5: 75, box6: 3600, box7: 3780, box8: 0, box9: 0 });
      expect(answer.notes.some((note) => note.includes("domestic reverse charge"))).toBe(true);
      const accounts = (box) => answer.lines[box].map((l) => `${l.account}:${l.taxCode}`);
      expect(accounts("box1")).toEqual([
        "sales-product-a:S",
        "sales-product-a:S",
        "sales-product-b:R",
        "legal-and-professional:RC",
        "stock-and-materials:RC",
      ]);
      expect(accounts("box6")).toEqual([
        "sales-product-a:S",
        "sales-product-a:S",
        "sales-product-b:R",
        "sales-product-c:E",
        "sales-product-c:OS",
        "other-income:RC",
        "legal-and-professional:RC",
      ]);
      expect(accounts("box7")).toEqual([
        "stock-and-materials:S",
        "rent-and-rates:R",
        "repairs-and-maintenance:Z",
        "legal-and-professional:RC",
        "stock-and-materials:RC",
      ]);
    });

    // Quarter totals: UK sales 19,892.00 net and 3,978.40 VAT, EU sales 1,200.00, UK costs 5,495.40 net and
    // 1,023.08 VAT, EU costs 1,200.00 net and 240.00 VAT.
    const quarterTotals = (euSale, euCost) => [
      trade("sales", "2025-09-30", "sales-product-a", 23870.4, "S", { taxAmount: 3978.4 }),
      trade("sales", "2025-09-30", "sales-product-b", 1200, "Z", euSale),
      trade("purchases", "2025-09-30", "stock-and-materials", 6518.48, "S", { taxAmount: 1023.08 }),
      trade("purchases", "2025-09-30", "stock-and-materials", 1200, "RC", { taxAmount: 240, ...euCost }),
    ];

    it("a line that states its VAT puts that VAT in box 1 or box 4, whatever its rate implies", async () => {
      const { book, lines } = bookWith(quarterTotals({}, {}));
      const answer = await deriveVatReturn(book, lines, { periodEnd: "2025-09-30" });
      // Box 1: 3978.40 + 240 (the reverse charge). Box 4: 1023.08 + 240. Box 6: 19892 + 1200 + 1200 (the service). Box 7: 5495.40 + 1200.
      expect(answer.boxes).toEqual({
        box1: 4218.4,
        box2: 0,
        box3: 4218.4,
        box4: 1263.08,
        box5: 2955.32,
        box6: 22292,
        box7: 6695,
        box8: 0,
        box9: 0,
      });
      expect(answer.followsTaxCodes).toBe(true);
      expect(answer.notes.some((note) => note.includes("states its VAT"))).toBe(true);
    });

    it("an import of goods under postponed VAT accounting puts its VAT in boxes 1 and 4 and its value in box 7 alone", async () => {
      const { book, lines } = bookWith(quarterTotals({}, { "diya-gl:vatTreatment": "postponed-import" }));
      const answer = await deriveVatReturn(book, lines, { periodEnd: "2025-09-30" });
      expect(answer.boxes).toEqual({
        box1: 4218.4,
        box2: 0,
        box3: 4218.4,
        box4: 1263.08,
        box5: 2955.32,
        box6: 21092,
        box7: 6695,
        box8: 0,
        box9: 0,
      });
      expect(answer.notes.some((note) => note.includes("postponed VAT accounting"))).toBe(true);
    });

    it("Northern Ireland goods to and from the EU fill boxes 2, 8 and 9, and box 3 adds box 2 to box 1", async () => {
      const { book, lines } = bookWith(
        quarterTotals({ "diya-gl:vatTreatment": "eu-dispatch" }, { "diya-gl:vatTreatment": "eu-acquisition" }),
      );
      const answer = await deriveVatReturn(book, lines, { periodEnd: "2025-09-30" });
      expect(answer.boxes).toEqual({
        box1: 3978.4,
        box2: 240,
        box3: 4218.4,
        box4: 1263.08,
        box5: 2955.32,
        box6: 21092,
        box7: 6695,
        box8: 1200,
        box9: 1200,
      });
      expect(answer.hmrc.vatDueAcquisitions).toBe(240);
      expect(answer.hmrc.totalValueGoodsSuppliedExVAT).toBe(1200);
      expect(answer.hmrc.totalAcquisitionsExVAT).toBe(1200);
      expect(answer.lines.box2.map((l) => l.contributes)).toEqual([240]);
      expect(answer.lines.box8.map((l) => l.contributes)).toEqual([1200]);
      expect(answer.notes.some((note) => note.startsWith("Boxes 2, 8 and 9 are nil"))).toBe(false);
    });

    it("a line that states its VAT keeps its stated net in the workbook, and a reverse charge line its whole amount", async () => {
      const { book, lines } = bookWith(quarterTotals({}, { "diya-gl:vatTreatment": "postponed-import" }));
      const answer = await deriveVatReturn(book, lines, { periodEnd: "2025-09-30" });
      // The workbook takes 3,978.40 and 1,023.08 as stated, not 20% of the gross, and no VAT off the reverse charge line.
      expect(answer.workbookBoxes).toEqual({
        box1: 3978.4,
        box2: 0,
        box3: 3978.4,
        box4: 1023.08,
        box5: 2955.32,
        box6: 21092,
        box7: 6695,
        box8: 0,
        box9: 0,
      });
      const results = calculatedResultsFor(book, lines, await loadTaxDataForBook(book));
      expect(results["Purchases.xlsx!Sep"].H1).toBeCloseTo(5495.4 + 1200, 6);
      expect(results["Purchases.xlsx!Sep"].G1).toBeCloseTo(1023.08, 6);
      expect(results["Sales.xlsx!Sep"].H1).toBeCloseTo(19892 + 1200, 6);
    });

    describe("a book on the VAT Flat Rate Scheme", () => {
      const flatBook = (percent) => {
        const built = bookWith([
          ...quarterTotals({}, { "diya-gl:vatTreatment": "postponed-import" }),
          trade("purchases", "2025-09-30", "fixed-asset-purchases", 2400, "S"),
          trade("purchases", "2025-09-30", "fixed-asset-purchases", 1200, "S"),
        ]);
        built.book.entityInformation["diya-gl:vatFlatRateScheme"] = true;
        if (percent !== undefined) built.book.entityInformation["diya-gl:vatFlatRatePercent"] = percent;
        return built;
      };

      it("pays the flat rate of the VAT-inclusive turnover in box 1, reclaims only capital goods of £2,000 or more in box 4, and puts only those and the reverse charge in box 7", async () => {
        const { book, lines } = flatBook(12);
        const answer = await deriveVatReturn(book, lines, { periodEnd: "2025-09-30" });
        // Turnover 23,870.40 + 1,200 = 25,070.40; 12% = 3,008.45, and the postponed import VAT 240 outside the scheme.
        // Box 4: the 2,400 fixed asset's VAT, 400; the 1,200 one is under £2,000. Box 7: the postponed import's 1,200 and
        // the 2,400 asset's 2,000 net; the other purchases fill no box (VAT Notice 700/12 section 4.1).
        expect(answer.boxes).toEqual({
          box1: 3248.45,
          box2: 0,
          box3: 3248.45,
          box4: 400,
          box5: 2848.45,
          box6: 25070,
          box7: 3200,
          box8: 0,
          box9: 0,
        });
        expect(answer.scheme).toBe("flat-rate");
        expect(answer.notes[0]).toContain("VAT Flat Rate Scheme at 12%");
        expect(answer.workbookDifference).toMatch(/^The book uses the VAT Flat Rate Scheme at 12%/);
      });

      it("refuses a book that declares the scheme and states no percentage", async () => {
        const { book, lines } = flatBook();
        await expect(deriveVatReturn(book, lines, { periodEnd: "2025-09-30" })).rejects.toThrow(
          /states no flat rate percentage \(entityInformation diya-gl:vatFlatRatePercent\)/,
        );
      });

      describe("declared in the book's VAT table", () => {
        const declaredInTable = (vat) => {
          const built = flatBook();
          delete built.book.entityInformation["diya-gl:vatFlatRateScheme"];
          Object.assign(built.book.tax.vat, vat);
          return built;
        };
        const answerOf = ({ book, lines }) => deriveVatReturn(book, lines, { periodEnd: "2025-09-30" });

        it("gives the return of the same scheme and percentage declared in entityInformation", async () => {
          const inTable = declaredInTable({ flatRateScheme: true, flatRatePercentage: 0.12 });
          expect(validateBook(inTable.book).errors).toEqual([]);
          const answer = await answerOf(inTable);
          const declaredByEntity = await answerOf(flatBook(12));
          for (const part of ["scheme", "boxes", "workbookBoxes", "notes"]) expect(answer[part], part).toEqual(declaredByEntity[part]);
          expect(answer.boxes.box1).toBe(3248.45);
        });

        it("is refused with no percentage, naming the field that holds it", async () => {
          for (const vat of [{ flatRateScheme: true }, { flatRateScheme: true, flatRatePercentage: 0 }]) {
            await expect(answerOf(declaredInTable(vat))).rejects.toThrow(
              /states no flat rate percentage \(tax\.vat flatRatePercentage\), so its VAT return cannot be worked out/,
            );
          }
        });

        it("gives way to entityInformation, which a person who leaves the scheme changes", async () => {
          const left = declaredInTable({ flatRateScheme: true, flatRatePercentage: 0.12 });
          left.book.entityInformation["diya-gl:vatFlatRateScheme"] = false;
          expect((await answerOf(left)).scheme).toBe("standard");
        });

        it("is no scheme when the table says false, with a percentage or none", async () => {
          for (const vat of [{ flatRateScheme: false, flatRatePercentage: 0.12 }, { flatRateScheme: false }]) {
            expect((await answerOf(declaredInTable(vat))).scheme).toBe("standard");
          }
        });

        it("is refused when the table gives a percentage and nothing says whether the business is on the scheme", async () => {
          await expect(answerOf(declaredInTable({ flatRatePercentage: 0.12 }))).rejects.toThrow(
            /give a flat rate percentage \(tax\.vat flatRatePercentage\) and do not say whether the business is on the VAT Flat Rate Scheme \(tax\.vat flatRateScheme\), so its VAT return cannot be worked out/,
          );
        });

        it("takes the word of entityInformation beside a percentage alone in the table", async () => {
          const saying = (scheme, percent) => {
            const built = declaredInTable({ flatRatePercentage: 0.12 });
            Object.assign(built.book.entityInformation, { "diya-gl:vatFlatRateScheme": scheme, "diya-gl:vatFlatRatePercent": percent });
            return built;
          };
          expect((await answerOf(saying(false))).scheme).toBe("standard");
          expect((await answerOf(saying(true, 9))).notes[0]).toContain("at 9%");
        });
      });
    });

    it("refuses a treatment on a line whose journal or tax code it does not fit", async () => {
      const { book, lines } = bookWith([
        trade("sales", "2025-07-10", "sales-product-a", 1200, "S", { "diya-gl:vatTreatment": "eu-acquisition" }),
      ]);
      await expect(deriveVatReturn(book, lines, { periodEnd: "2025-09-30" })).rejects.toThrow(
        /T-\d+ carries diya-gl:vatTreatment eu-acquisition, which is for purchases lines coded RC/,
      );
    });

    it("refuses a line whose tax code no VAT return knows", async () => {
      const { book, lines } = bookWith([
        trade("sales", "2025-07-10", "sales-product-a", 1200, "S"),
        trade("sales", "2025-07-11", "sales-product-a", 60, "X"),
      ]);
      await expect(deriveVatReturn(book, lines, { periodEnd: "2025-09-30" })).rejects.toThrow(/T-\d+ carries tax code X/);
    });
  });

  it("a book of standard rated lines gives the workbook's VAT return forms exactly, for any book the engine writes", async () => {
    const standardRatedPlans = companyBookPlans
      .filter((plan) => plan.kind === "statements")
      .map((plan) => ({
        ...plan,
        vatRegistered: true,
        stages: plan.stages.map((stage) => ({
          ...stage,
          actions: stage.actions.map((action) => ("taxed" in action ? { ...action, taxed: true } : action)),
        })),
      }));
    await fc.assert(
      fc.asyncProperty(standardRatedPlans, async (plan) => {
        const books = await buildBooksFromPlan(plan);
        const { book, lines } = books[books.length - 1];
        const results = calculatedResultsFor(book, lines, await loadTaxDataForBook(book));
        for (const { periodEnd, form } of quarterForms(results).slice(0, 4)) {
          const answer = await deriveVatReturn(book, lines, { periodEnd });
          expect(answer.followsTaxCodes).toBe(false);
          expectWorkbookForm(answer.boxes, form);
        }
      }),
      { numRuns: 25 },
    );
  });

  it("refuses without a book and its lines", async () => {
    await expect(deriveVatReturn(undefined, undefined, { periodEnd: "2025-06-30" })).rejects.toThrow(/requires a book and its lines/);
  });

  it("refuses a book that is not VAT registered instead of answering nil boxes", async () => {
    const { book, lines } = loadDiyaGlData(BRICKWORK_LTD_VAT);
    const unregistered = { ...book, entityInformation: { ...book.entityInformation, "diya-gl:vatRegistered": false } };
    await expect(deriveVatReturn(unregistered, lines, { periodEnd: "2025-06-30" })).rejects.toThrow(
      /does not declare BrickWork Pro Ltd VAT registered/,
    );
  });

  it("leaves out a sale moved a year back, and refuses results that hold it", async () => {
    const { book, lines } = loadDiyaGlData(BRICKWORK_LTD_VAT);
    const sale = lines.find((l) => l.sourceJournalID === "sales" && l.postingDate.startsWith("2025-08"));
    const moved = lines.map((l) => (l === sale ? { ...l, postingDate: "2024-08-15" } : l));
    const without = lines.filter((l) => l !== sale);
    const answer = await deriveVatReturn(book, moved, { periodEnd: "2025-09-30" });
    expect(answer.boxes).toEqual((await deriveVatReturn(book, without, { periodEnd: "2025-09-30" })).boxes);
    // Results worked out from other lines than the return's disagree with them.
    const taxData = await loadTaxDataForBook(book);
    const results = calculatedResultsFor(book, lines, taxData);
    expect(() => vatReturnFromResults(book, moved, taxData, results, { periodEnd: "2025-09-30" })).toThrow(/cannot be derived/);
  });
});

describe("a zero-rated sale and an exempt purchase in a Self Employed and a Company book", () => {
  const rateFile = (name) => parseTOML(readFileSync(resolve(EXAMPLES_DIR, "..", "app", "data", name), "utf8"));
  const PRODUCTS = [
    {
      product: "se",
      rates: "se-2025-2026.toml",
      businessName: "Tax Codes Trading",
      vatColumn: "H",
      write: (scenario) => seCellWrites(scenario, 2025),
    },
    {
      product: "ltd",
      rates: "ltd-2025.toml",
      businessName: "Tax Codes Ltd",
      vatColumn: "G",
      write: (scenario) => ltdCellWrites(scenario, 2025, 3),
    },
  ];
  let sequence = 0;
  const trade = (journal, day, account, amount, taxCode) => ({
    entryNumber: `Z-${String(++sequence).padStart(3, "0")}`,
    sourceJournalID: journal,
    postingDate: day,
    accountMainID: account,
    amount,
    documentType: "invoice",
    documentReference: `ZREF-${sequence}`,
    detailComment: "Counterparty",
    taxCode,
    taxRate: taxCode === "S" ? 0.2 : 0,
  });
  const bookOf = ({ product, rates, businessName }) => {
    const book = buildNewBook({ product, businessName, yearEnd: "2026-03-31", vatRegistered: true }, rateFile(rates));
    let lines = [];
    for (const line of [
      trade("sales", "2025-07-10", "sales-product-a", 1200, "S"),
      trade("sales", "2025-07-12", "sales-product-a", 500, "Z"),
      trade("purchases", "2025-07-20", "stock-and-materials", 240, "S"),
      trade("purchases", "2025-07-21", "stock-and-materials", 300, "E"),
    ]) {
      lines = line.sourceJournalID === "sales" ? addSaleLine(book, lines, { line }) : addPurchaseLine(book, lines, { line });
    }
    return { book, lines };
  };

  for (const entry of PRODUCTS) {
    it(`a ${entry.product} workbook holds nil VAT on the zero-rated sale and the exempt purchase, and the standard rated rows keep the sheet's VAT`, () => {
      const { book, lines } = bookOf(entry);
      const writes = entry.write(diyaGlToScenario(book, lines, entry.product));
      // A standard rated row leaves the VAT cell to its own formula; a
      // zero-rated or exempt row has the cell overwritten with nil.
      const sales = writes["Sales.xlsx"].Jul;
      const purchases = writes["Purchases.xlsx"].Jul;
      const grossColumn = entry.product === "se" ? "G" : "F";
      const rowOf = (sheet, amount) => [5, 6].find((row) => sheet[`${grossColumn}${row}`] === amount);
      expect(sheetCell(sales, entry.vatColumn, rowOf(sales, 500))).toBe(0);
      expect(sheetCell(purchases, entry.vatColumn, rowOf(purchases, 300))).toBe(0);
      expect(sheetCell(sales, entry.vatColumn, rowOf(sales, 1200))).toBeUndefined();
      expect(sheetCell(purchases, entry.vatColumn, rowOf(purchases, 240))).toBeUndefined();
    });

    it(`derive_vat_return on the ${entry.product} book answers the nine boxes with no workbook difference`, async () => {
      const { book, lines } = bookOf(entry);
      const answer = await deriveVatReturn(book, lines, { periodEnd: "2025-09-30" });
      // Box 1: 1200 / 6 = 200. Box 4: 240 / 6 = 40. Box 6: 1000 + 500. Box 7: 200 + 300.
      const byHand = { box1: 200, box2: 0, box3: 200, box4: 40, box5: 160, box6: 1500, box7: 500, box8: 0, box9: 0 };
      expect(answer.boxes).toEqual(byHand);
      expect(answer.workbookBoxes).toEqual(byHand);
      expect(answer.workbookDifference).toBeNull();
    });
  }

  it("refuses a Basic Sole Trader book, naming the products a VAT return is derived for", async () => {
    const book = buildNewBook({ product: "bst", businessName: "Plain Trading", yearEnd: "2026-04-05" }, rateFile("se-2025-2026.toml"));
    await expect(deriveVatReturn(book, [], { periodEnd: "2025-06-30" })).rejects.toThrow(
      "Plain Trading is a Basic Sole Trader book; a VAT return is derived only for a Self Employed or a Company book",
    );
  });
});

describe("a zero-rated sale and an exempt purchase in a VAT period before the accounting year", () => {
  const rateFile = (name) => parseTOML(readFileSync(resolve(EXAMPLES_DIR, "..", "app", "data", name), "utf8"));
  const PRODUCTS = [
    {
      product: "se",
      rates: "se-2025-2026.toml",
      workbook: "Vat.xlsx",
      salesVatColumn: "F",
      purchasesVatColumn: "H",
      write: (scenario) => seCellWrites(scenario, 2025),
    },
    {
      product: "ltd",
      rates: "ltd-2025.toml",
      workbook: "Vatreturns.xlsx",
      salesVatColumn: "G",
      purchasesVatColumn: "G",
      write: (scenario) => ltdCellWrites(scenario, 2025, 3),
    },
  ];
  let sequence = 0;
  const straddling = (journal, account, amount, taxCode) => ({
    "entryNumber": `ST-${String(++sequence).padStart(3, "0")}`,
    "sourceJournalID": journal,
    "postingDate": "2025-03-10",
    "accountMainID": account,
    amount,
    "documentType": "invoice",
    "documentReference": `STREF-${sequence}`,
    "detailComment": "Counterparty",
    taxCode,
    "taxRate": taxCode === "S" ? 0.2 : 0,
    "diya-gl:vatPeriodEnd": "2025-03-31",
  });
  const bookOf = ({ product, rates }) => {
    const rateData = rateFile(rates);
    const book = buildNewBook({ product, businessName: "Straddling Trading", yearEnd: "2026-03-31", vatRegistered: true }, rateData);
    let lines = [];
    for (const line of [
      straddling("sales", "sales-product-a", 1200, "S"),
      straddling("sales", "sales-product-a", 600, "Z"),
      straddling("purchases", "stock-and-materials", 240, "S"),
      straddling("purchases", "stock-and-materials", 300, "E"),
    ]) {
      lines = line.sourceJournalID === "sales" ? addSaleLine(book, lines, { line }) : addPurchaseLine(book, lines, { line });
    }
    return { book, lines };
  };

  for (const entry of PRODUCTS) {
    it(`a ${entry.product} book writes nil VAT over the zero-rated and exempt straddling rows and leaves the standard rated rows to the sheet`, () => {
      const { book, lines } = bookOf(entry);
      const scenario = diyaGlToScenario(book, lines, entry.product);
      expect(scenario.vat_straddling_sales.map((e) => [e.amount, e.vat_exempt === true])).toEqual([
        [1200, false],
        [600, true],
      ]);
      const writes = entry.write(scenario)[entry.workbook];
      expect([writes.S03Y1[`${entry.salesVatColumn}5`], writes.S03Y1[`${entry.salesVatColumn}6`]]).toEqual([undefined, 0]);
      expect([writes.P03Y1[`${entry.purchasesVatColumn}5`], writes.P03Y1[`${entry.purchasesVatColumn}6`]]).toEqual([undefined, 0]);
    });

    it(`a ${entry.product} book's VAT interface takes the zero-rated and exempt straddling lines whole as net and VAT off the standard ones`, async () => {
      const { book, lines } = bookOf(entry);
      const taxData = await loadTaxDataForBook(book);
      const results = calculateFromDiyaGl(book, lines, entry.product, taxData, diyaGlToScenario(book, lines, entry.product));
      const row = interfaceRows(results, entry.product).find((r) => r.periodEnd === "2025-03-31");
      // Sales: 1,200 standard rated is 1,000 net and 200 VAT; 600 zero rated is 600 net.
      // Purchases: 240 standard rated is 200 net and 40 VAT; 300 exempt is 300 net.
      expect(row.month.salesNet).toBeCloseTo(1600, 6);
      expect(row.month.salesVat).toBeCloseTo(200, 6);
      expect(row.month.purchasesNet).toBeCloseTo(500, 6);
      expect(row.month.purchasesVat).toBeCloseTo(40, 6);
    });
  }
});

const sheetCell = (sheet, column, row) => (row === undefined ? Symbol("no row") : sheet[`${column}${row}`]);
