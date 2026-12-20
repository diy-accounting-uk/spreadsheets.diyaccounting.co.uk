// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// vat-payment-details.test.js — the VAT return tabs tell the reader to pay
// HMRC's account as GOV.UK gives it (sort code 08 32 00, account 11963155,
// account name "HMRC VAT", the 9-digit VAT registration number as the
// reference), name HMRC in the box 5 label, and say that DIY Accounting
// Submit files the boxes from the workbook because HMRC does not permit typing
// them in. Every template workbook with VAT return tabs is read, so a package
// generated from them carries the same.

import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync, readdirSync } from "fs";
import { resolve, dirname, relative } from "path";
import { fileURLToPath } from "url";
import JSZip from "jszip";
import { buildSheetMap, loadSharedStrings, readCellValue } from "../lib/xlsx-parts.js";

const TEMPLATES = resolve(dirname(fileURLToPath(import.meta.url)), "..", "templates");
const QUARTERS = ["VATQtr1", "VATQtr2", "VATQtr3", "VATQtr4", "VATQtr5"];

function templateWorkbooks(dir = TEMPLATES) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = resolve(dir, entry.name);
    if (entry.isDirectory()) return templateWorkbooks(path);
    return entry.name.endsWith(".xlsx") ? [path] : [];
  });
}

async function openWorkbook(path) {
  const zip = await JSZip.loadAsync(readFileSync(path));
  const sheetMap = await buildSheetMap(zip);
  const sharedStrings = await loadSharedStrings(zip);
  const parts = await Promise.all(
    Object.keys(zip.files)
      .filter((name) => name.endsWith(".xml"))
      .map(async (name) => [name, await zip.file(name).async("string")]),
  );
  return { name: relative(TEMPLATES, path), sheetMap, sharedStrings, xml: Object.fromEntries(parts) };
}

describe("the VAT return tabs of every template", () => {
  let workbooks;

  beforeAll(async () => {
    const opened = await Promise.all(templateWorkbooks().map(openWorkbook));
    workbooks = opened.filter((workbook) => workbook.sheetMap.has("VATQtr1"));
  });

  it("are found in the Self Employed and the Limited Company VAT workbooks", () => {
    expect(workbooks.map((workbook) => workbook.name).sort()).toEqual(["ltd/Vatreturns.xlsx", "se/Vat.xlsx"]);
  });

  it("give HMRC's account, sort code, account name and the payment reference in every quarter", () => {
    for (const workbook of workbooks) {
      for (const quarter of QUARTERS) {
        const sheet = workbook.xml[workbook.sheetMap.get(quarter)];
        const text = ["A28", "A29", "A30", "A31"].map((ref) => readCellValue(sheet, ref, workbook.sharedStrings)).join("\n");
        const where = `${workbook.name} ${quarter}`;
        expect(text, where).toContain("11963155");
        expect(text, where).toContain("08 32 00");
        expect(text, where).toContain("HMRC VAT");
        expect(text, where).toContain("VAT registration number");
      }
    }
  });

  it("label box 3 as the total VAT due and box 5 as paid to or reclaimed from HMRC", () => {
    for (const workbook of workbooks) {
      for (const quarter of QUARTERS) {
        const sheet = workbook.xml[workbook.sheetMap.get(quarter)];
        const where = `${workbook.name} ${quarter}`;
        expect(readCellValue(sheet, "B13", workbook.sharedStrings), where).toBe("Total VAT due");
        expect(sheet.match(/<c r="B17"[^>]*><f>([^<]*)<\/f>/)?.[1], where).toBe(
          'IF(G17&gt;0,"Net VAT to be PAID to HMRC","Net VAT to be RECLAIMED from HMRC")',
        );
        const due = Number(readCellValue(sheet, "G17"));
        expect(readCellValue(sheet, "B17"), where).toBe(due > 0 ? "Net VAT to be PAID to HMRC" : "Net VAT to be RECLAIMED from HMRC");
      }
    }
  });

  it("say that Submit files the boxes from the workbook and that HMRC does not permit typing them in", () => {
    for (const workbook of workbooks) {
      for (const quarter of QUARTERS) {
        const sheet = workbook.xml[workbook.sheetMap.get(quarter)];
        const where = `${workbook.name} ${quarter}`;
        expect(readCellValue(sheet, "E3", workbook.sharedStrings), where).toBe("DIY Accounting Submit files these boxes");
        expect(readCellValue(sheet, "B25", workbook.sharedStrings), where).toBe(
          "HMRC does not permit typing these boxes in (VAT Notice 700/22): Submit files them from this workbook.",
        );
      }
      for (const [part, xml] of Object.entries(workbook.xml)) {
        expect(xml, `${workbook.name} ${part}`).not.toMatch(/Copy values in boxes|inserted manually/);
      }
    }
  });

  it("carry no old account, no Customs and no misspelt label anywhere in the workbook", () => {
    for (const workbook of workbooks) {
      for (const [part, xml] of Object.entries(workbook.xml)) {
        const where = `${workbook.name} ${part}`;
        expect(xml, where).not.toContain("52055000");
        expect(xml, where).not.toContain("Customs");
        expect(xml, where).not.toContain("RECLIAMED");
      }
    }
  });
});
