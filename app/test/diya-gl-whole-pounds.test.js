// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/test/diya-gl-whole-pounds.test.js
//
// The profit and loss cells the DIYA-GL page prints with no pence, held to
// the workbook template's own formulas, and the months the engine leaves
// unrounded because the template does.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import JSZip from "jszip";
import { beforeAll, describe, expect, it } from "vitest";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import * as engine from "../lib/diya-gl-engine.js";
import { diyaGlToScenario, extractTaxDataFromBook, loadDiyaGlData } from "../lib/diya-gl-loader.js";
import * as bst from "../products/bst.js";
import * as taxi from "../products/taxi.js";

const ROOT = process.cwd();
const SHEET = "Profit & Loss Acc";
const PRODUCTS = {
  bst: { productMod: bst, template: "app/templates/bst/bst-excel.xlsx", example: "precision-code-ltd/bst", yearColumn: "C" },
  taxi: { productMod: taxi, template: "app/templates/taxi/taxi-excel.xlsx", example: "basic-taxi-driver/taxi", yearColumn: "B" },
};

await import(resolve(ROOT, "web/diya-gl.co.uk/public/words.js"));
await import(resolve(ROOT, "web/diya-gl.co.uk/public/entry-forms.js"));
await import(resolve(ROOT, "web/diya-gl.co.uk/public/products/bst.js"));
await import(resolve(ROOT, "web/diya-gl.co.uk/public/products/taxi.js"));
const manifestOf = (id) => globalThis.DiyaGlProducts[id];

// Every formula on the template's P&L sheet, by cell.
async function formulasOf(template) {
  const zip = await JSZip.loadAsync(readFileSync(resolve(ROOT, template)));
  const workbook = await zip.file("xl/workbook.xml").async("string");
  const rels = await zip.file("xl/_rels/workbook.xml.rels").async("string");
  const sheet = [...workbook.matchAll(/<sheet [^>]*>/g)].map(([tag]) => tag).find((tag) => tag.includes('name="Profit &amp; Loss Acc"'));
  const id = /r:id="([^"]+)"/.exec(sheet)[1];
  const rel = [...rels.matchAll(/<Relationship [^>]*>/g)].map(([tag]) => tag).find((tag) => tag.includes(`Id="${id}"`));
  const path = `xl/${/Target="\/?(?:xl\/)?([^"]+)"/.exec(rel)[1]}`;
  const xml = await zip.file(path).async("string");
  const formulas = {};
  const filled = {};
  for (const [, ref, body] of xml.matchAll(/<c r="([A-Z]+\d+)"[^>]*?>(.*?)<\/c>/gs)) {
    const formula = /<f([^>]*?)(?:\/>|>([^<]*)<\/f>)/.exec(body);
    if (!formula) continue;
    // A formula filled down a column is written once and shared by its index.
    const shared = /si="(\d+)"/.exec(formula[1])?.[1];
    if (shared && formula[2]) filled[shared] = formula[2];
    formulas[ref] = formula[2] || filled[shared];
  }
  return formulas;
}

function resultsOf(product, book, lines) {
  const taxData = extractTaxDataFromBook(book, product);
  return { taxData, results: calculateFromDiyaGl(book, lines, product, taxData, diyaGlToScenario(book, lines, product), {}) };
}

const roundsToPounds = (formula) => /^ROUND(UP|DOWN)?\(.*,0\)$/.test(formula);

for (const [id, product] of Object.entries(PRODUCTS)) {
  describe(`${id}: the profit and loss cells in whole pounds`, () => {
    let formulas;
    beforeAll(async () => {
      formulas = await formulasOf(product.template);
    });

    it("are the cells the page prints that the template rounds, and the sum of them", () => {
      const named = product.productMod.CELL_MAP.filter(
        (row) => row[0] === SHEET && new RegExp(`^(${product.yearColumn}|J1$)`).test(row[1]),
      );
      const rounded = named.map((row) => row[1]).filter((cell) => roundsToPounds(formulas[cell] ?? ""));
      const whole = manifestOf(id).wholePounds.cells;
      expect(rounded.length).toBeGreaterThan(10);
      expect(rounded.filter((cell) => !whole.includes(cell))).toEqual([]);
      const added = whole.filter((cell) => !roundsToPounds(formulas[cell] ?? ""));
      expect(added.map((cell) => [cell, formulas[cell]])).toEqual(id === "bst" ? [["C22", "SUM(C11:C21)"]] : []);
    });

    it("leave the months unrounded, in the template and in the engine", () => {
      const monthCells = product.productMod.CELL_MAP.filter((row) => row[0] === SHEET && /^[C-O]\d+$/.test(row[1]))
        .map((row) => row[1])
        .filter((cell) => !cell.startsWith(product.yearColumn));
      expect(monthCells.length).toBeGreaterThanOrEqual(12);
      expect(monthCells.filter((cell) => cell !== "J1" && roundsToPounds(formulas[cell] ?? ""))).toEqual([]);

      const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", product.example));
      const sale = lines.find((line) => line.sourceJournalID === "sales" && line.postingDate.slice(5, 7) === "05");
      sale.amount += 0.5;
      const { results } = resultsOf(id, book, lines);
      const months = monthCells.map((cell) => results[SHEET][cell]);
      expect(months.filter((value) => typeof value === "number" && !Number.isInteger(value)).length).toBeGreaterThan(0);
      for (const cell of manifestOf(id).wholePounds.cells) expect(Number.isInteger(results[SHEET][cell] ?? 0), cell).toBe(true);
    });
  });
}

describe("taxi: a month and its weeks", () => {
  it("agree to the penny when the fares carry pence", () => {
    const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", PRODUCTS.taxi.example));
    lines.filter((line) => line.sourceJournalID === "sales").forEach((line, index) => (line.amount += [0.5, 0.25, 0.99][index % 3]));
    const manifest = manifestOf("taxi");
    const { taxData, results } = resultsOf("taxi", book, lines);
    const ctx = { engine, productMod: taxi, manifest, taxData, taxYearName: "", book, lines, results };
    ctx.months = manifest.months.build(book);
    const { takings } = manifest.snapshot(ctx);
    let withPence = 0;
    for (const month of ctx.months) {
      const row = Object.fromEntries(manifest.months.categories(taxi).map((category) => [category.key, 0]));
      manifest.months.derive(row, month.key, ctx);
      const weeks = takings.months[month.key].weeks.reduce((sum, week) => sum + week.takings + week.rental, 0);
      expect(row.sales, month.key).toBeCloseTo(weeks, 2);
      if (!Number.isInteger(row.sales)) withPence += 1;
    }
    expect(withPence).toBeGreaterThan(6);
  });
});
