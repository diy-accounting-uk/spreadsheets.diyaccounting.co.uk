// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// The labels, notes, links and column totals a generated Basic Sole Trader
// workbook and the generated Self Employed files print. Payments on account
// are not due when last year's bill was under £1,000 or more than 80% of it was
// taxed at source (https://www.gov.uk/understand-self-assessment-bill/payments-on-account),
// and the notes point at gov.uk pages rather than a retired helpline.

import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";
import JSZip from "jszip";
import { generateSpreadsheet } from "../lib/generator.js";
import { buildSheetMap, loadSharedStrings } from "../lib/spreadsheet-runner.js";

const APP_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const taxData = parseTOML(readFileSync(resolve(APP_DIR, "data", "se-2026-2027.toml"), "utf8"));
const MONTHS = ["Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar"];

async function generated(product, file) {
  const dir = resolve(APP_DIR, "templates", product);
  const meta = parseTOML(readFileSync(resolve(dir, "meta.toml"), "utf8"));
  const sheets = product === "bst" ? meta.sheets : meta.sheets?.[file.replace(".xlsx", "").toLowerCase()];
  const buffer = readFileSync(resolve(dir, file));
  const out = sheets && Object.keys(sheets).length > 0 ? await generateSpreadsheet(buffer, taxData, sheets) : buffer;
  const zip = await JSZip.loadAsync(out);
  const sheetMap = await buildSheetMap(zip);
  const strings = await loadSharedStrings(zip);
  const xmlOf = new Map();
  const sheetXml = async (name) => {
    if (!xmlOf.has(name)) xmlOf.set(name, await zip.file(sheetMap.get(name)).async("string"));
    return xmlOf.get(name);
  };
  return {
    async text(sheet, ref) {
      const cell = (await sheetXml(sheet)).match(new RegExp(`<c r="${ref}"([^>]*?)(?:/>|>([\\s\\S]*?)</c>)`));
      const value = cell?.[2]?.match(/<v>([^<]*)<\/v>/)?.[1];
      return /t="s"/.test(cell?.[1] || "") ? strings[Number(value)] : value;
    },
    async formula(sheet, ref) {
      const cell = (await sheetXml(sheet)).match(new RegExp(`<c r="${ref}"[^>]*?(?:/>|>([\\s\\S]*?)</c>)`));
      return cell?.[1]?.match(/<f>([^<]*)<\/f>/)?.[1];
    },
  };
}

const INCOME_TAX_NOTES = {
  B21: "PAYMENTS ON ACCOUNT (bill £1,000+)",
  B30: "Payments on Account",
  B31: "Not due if the bill is under £1,000 or 80% was taxed at source",
  B32: "www.gov.uk/understand-self-assessment-bill/payments-on-account",
  B33: "State Pension",
  B34: "The full new State Pension needs 35 qualifying years of NI",
  B35: "Check your NI record and forecast: www.gov.uk/check-state-pension",
};

for (const [product, file] of [
  ["bst", "bst-excel.xlsx"],
  ["se", "Financialaccounts.xlsx"],
]) {
  describe(`the ${product === "bst" ? "Basic Sole Trader" : "Self Employed"} Income Tax sheet`, () => {
    let workbook;
    beforeAll(async () => {
      workbook = await generated(product, file);
    });

    it("heads its payments on account with the £1,000 threshold", async () => {
      expect(await workbook.text("Income Tax", "B21")).toBe(INCOME_TAX_NOTES.B21);
    });

    it("notes the 80% rule and points at gov.uk in place of the helpline and Working Tax Credit", async () => {
      for (const [ref, text] of Object.entries(INCOME_TAX_NOTES)) expect(await workbook.text("Income Tax", ref), ref).toBe(text);
      for (let row = 21; row <= 35; row++) {
        const text = (await workbook.text("Income Tax", `B${row}`)) || "";
        expect(text).not.toMatch(/0845|Working Tax Credit|£500/);
      }
    });
  });
}

describe("the Basic Sole Trader Home sheet", () => {
  it("links to the PurchasesStock sheet", async () => {
    const workbook = await generated("bst", "bst-excel.xlsx");
    expect(await workbook.formula("Home", "B11")).toBe(`HYPERLINK("#'PurchasesStock'!D5","PurchasesStock")`);
    expect(await workbook.text("Home", "B11")).toBe("PurchasesStock");
  });
});

describe("the Self Employed Purchases months", () => {
  it("total the VAT, net and unpaid columns to row 300 as the gross column does", async () => {
    const workbook = await generated("se", "Purchases.xlsx");
    for (const month of MONTHS) {
      expect(await workbook.formula(month, "G1"), month).toBe("SUM(G2:G300)");
      expect(await workbook.formula(month, "H1"), month).toBe("SUM(H5:H300)");
      expect(await workbook.formula(month, "I1"), month).toBe("SUM(I2:I300)");
      expect(await workbook.formula(month, "M1"), month).toBe("SUM(M5:M300)");
    }
  });
});

describe("the Self Employed Sales months", () => {
  it("ask for an income code letter in column F", async () => {
    const workbook = await generated("se", "Sales.xlsx");
    for (const month of MONTHS) expect((await workbook.text(month, "F1")).trim(), month).toBe("Enter Income Code Letter");
  });
});
