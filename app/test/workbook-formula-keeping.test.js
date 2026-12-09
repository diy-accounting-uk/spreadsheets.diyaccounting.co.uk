// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// workbook-formula-keeping.test.js — a workbook written from a book keeps
// every formula its template carries, apart from the cells its template's
// allow-list declares: the code letters, pay runs, stock counts and taxi
// dates the writer fills in. Sheets are matched by position, so a renamed
// month tab still finds its template sheet. A Sales month's G2, the VAT rate
// read from Financialaccounts, is not on any list, so writing a value there
// is caught.

import { describe, it, expect, beforeAll } from "vitest";
import JSZip from "jszip";
import { readFileSync } from "fs";
import { dirname, join, resolve } from "path";
import { fileURLToPath } from "url";

import { formulasTurnedToValues, formulaKeepingProblems, isAllowedValue } from "../lib/workbook-integrity.js";
import { FORMULA_ALLOW_LISTS, templateOf } from "../lib/workbook-formula-allow-lists.js";
import { buildSheetMap } from "../lib/xlsx-parts.js";
import { productBook, writtenWorkbooks } from "./helpers/workbook-integrity-books.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const TEMPLATES_DIR = join(ROOT, "app", "templates");
const loadTemplate = (path) => JSZip.loadAsync(readFileSync(join(TEMPLATES_DIR, path)));

describe.each(["ltd", "se", "bst", "taxi"])("the workbooks written from the %s fixture book", (product) => {
  let written;
  beforeAll(async () => {
    const { book, lines } = productBook(product);
    written = [...(await writtenWorkbooks(book, lines))].filter(([name]) => name.endsWith(".xlsx"));
  }, 300000);

  it("each come from a template that declares an allow-list", () => {
    expect(written.length).toBeGreaterThan(0);
    for (const [name] of written) expect(FORMULA_ALLOW_LISTS[templateOf(product, name)], name).toBeDefined();
  });

  it("keep every template formula their allow-list does not declare", async () => {
    const problems = [];
    for (const [name, bytes] of written) {
      const template = templateOf(product, name);
      for (const problem of await formulaKeepingProblems(
        await loadTemplate(template),
        await JSZip.loadAsync(bytes),
        FORMULA_ALLOW_LISTS[template],
      )) {
        problems.push(`${name}: ${problem}`);
      }
    }
    expect(problems).toEqual([]);
  });
});

describe("formula keeping", () => {
  let sales;
  beforeAll(async () => {
    const { book, lines } = productBook("ltd");
    sales = (await writtenWorkbooks(book, lines)).get("Sales.xlsx");
  }, 300000);

  async function writtenSales() {
    return JSZip.loadAsync(sales);
  }

  it("catches a Sales month's VAT rate link written as a value", async () => {
    const zip = await writtenSales();
    const path = (await buildSheetMap(zip)).get("Apr");
    const xml = await zip.file(path).async("string");
    const g2 = xml.match(/<c r="G2"([^>]*)>([\s\S]*?)<\/c>/);
    expect(g2[2]).toMatch(/<f[\s>]/);
    zip.file(path, xml.replace(g2[0], `<c r="G2"${g2[1].replace(/\st="[^"]*"/, "")}><v>20</v></c>`));
    expect(await formulaKeepingProblems(await loadTemplate("ltd/Sales.xlsx"), zip, FORMULA_ALLOW_LISTS["ltd/Sales.xlsx"])).toEqual([
      "Apr!G2 holds a value where its template has a formula",
    ]);
  });

  it("matches a renamed month tab to its template sheet by position", async () => {
    const zip = await writtenSales();
    const before = await formulasTurnedToValues(await loadTemplate("ltd/Sales.xlsx"), zip);
    zip.file("xl/workbook.xml", (await zip.file("xl/workbook.xml").async("string")).replace('<sheet name="Apr"', '<sheet name="Aug"'));
    expect(await formulasTurnedToValues(await loadTemplate("ltd/Sales.xlsx"), zip)).toEqual(before);
    expect(before.length).toBeGreaterThan(0);
  });

  it("allows a cell only inside a declared range on a matching sheet", () => {
    const list = FORMULA_ALLOW_LISTS["ltd/Sales.xlsx"];
    expect(isAllowedValue(list, "Apr!E5")).toBe(true);
    expect(isAllowedValue(list, "Apr!E300")).toBe(true);
    expect(isAllowedValue(list, "Apr!E301")).toBe(false);
    expect(isAllowedValue(list, "Apr!F5")).toBe(false);
    expect(isAllowedValue(list, "OpeningDebtors!E5")).toBe(false);
    expect(isAllowedValue(list, "OpeningDebtors!H5")).toBe(true);
  });

  it("gives every allow-list entry a reason", () => {
    for (const [template, list] of Object.entries(FORMULA_ALLOW_LISTS)) {
      for (const entry of list) expect({ template, reason: typeof entry.reason }).toEqual({ template, reason: "string" });
    }
  });
});
