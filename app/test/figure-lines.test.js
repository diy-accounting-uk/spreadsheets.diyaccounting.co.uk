// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// figure-lines.test.js — the lines behind a report figure, over every example
// the DIYA-GL pages offer: each profit and loss figure is the sum of its
// lines and of the parts no line makes, and so is each VAT box.

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { loadTaxDataForBook, productModule } from "../lib/diya-gl-engine.js";
import { figureLines, reportWithEntries } from "../lib/figure-lines.js";
import { deriveVatReturn } from "../lib/derivations/vat-return.js";
import { buildNewBook } from "../lib/diya-gl-new-book.js";
import { parse as parseTOML } from "smol-toml";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const EXAMPLES = Object.entries(JSON.parse(readFileSync(resolve(ROOT, "scripts", "example-books.json"), "utf8"))).flatMap(
  ([product, books]) => books.map((book) => ({ ...book, product, dir: resolve(ROOT, "examples", book.dir, book.product) })),
);

// A tax charge is worked out from bands, and what is left after it is too.
// The last two are Taxi Driver's running costs on a book that takes the
// mileage route, whose capital allowances the statement leaves at nil.
const WORKED_OUT = /\/(income-tax-less-cis-deducted|ni-class-4|net-income-after-tax|running-costs-plus-capital-allowances)$/;

async function optionsFor({ dir, product }) {
  const { book, lines } = loadDiyaGlData(dir);
  return { book, lines, product, productMod: productModule(product), taxData: await loadTaxDataForBook(book) };
}

const total = (rows) => rows.reduce((sum, row) => sum + row.amount, 0);
const example = (key) => EXAMPLES.find((one) => one.key === key);

describe.each(EXAMPLES)("$key", (one) => {
  it("adds up every profit and loss figure from its lines and the parts no line makes", async () => {
    const options = await optionsFor(one);
    const behind = figureLines(options);
    const figures = reportWithEntries(options).values.filter(
      (entry) => entry.key.startsWith("section/profit-loss-account/") && Number.isFinite(Number(entry.value)),
    );
    expect(figures.length).toBeGreaterThan(20);
    const notAdded = [];
    for (const { key, value } of figures) {
      const answer = behind(key);
      if (answer.how === "worked-out") {
        if (!WORKED_OUT.test(key)) notAdded.push(`${key} is worked out`);
        continue;
      }
      const made = total(answer.rows) + total(answer.parts) + answer.rounding;
      if (Number(value) !== 0 && Math.abs(made - Number(value)) > 0.005) notAdded.push(`${key}: ${made}, not ${value}`);
      if (Math.abs(answer.rounding) >= 1) notAdded.push(`${key} rounds by ${answer.rounding}`);
    }
    expect(notAdded).toEqual([]);
  });
});

describe("a VAT box's lines", () => {
  it.each(["ltd-scenario-full", "ltd-brickwork-pro-vat", "se-scenario-advanced"])("%s: are the return's own lines", async (key) => {
    const options = await optionsFor(example(key));
    const behind = figureLines(options);
    const file = options.product === "ltd" ? "Vatreturns.xlsx" : "Vat.xlsx";
    const box1 = behind(`cell/${file}!VATQtr1!G9`);
    const box4 = behind(`cell/${file}!VATQtr1!G15`);
    const box5 = behind(`cell/${file}!VATQtr1!G17`);
    expect(box1.rows.length).toBeGreaterThan(0);
    expect(total(box1.rows)).toBeCloseTo(box1.value, 6);
    expect(total(box4.rows)).toBeCloseTo(box4.value, 6);
    expect(total(box5.rows)).toBeCloseTo(box1.value - box4.value, 6);
    if (options.product !== "ltd") return;
    const vat = await deriveVatReturn(options.book, options.lines, { periodEnd: "2025-06-30" });
    expect(box1.rows.map((row) => row.entryNumber).sort()).toEqual(
      vat.lines.box1.filter((line) => line.contributes !== 0).map((line) => line.entryNumber).sort(), // prettier-ignore
    );
  });
});

describe.each([
  ["se", "se-2025-2026.toml", "Vat.xlsx"],
  ["ltd", "ltd-2025.toml", "Vatreturns.xlsx"],
])("a %s book on the VAT Flat Rate Scheme", (product, rates, vatFile) => {
  const taxData = parseTOML(readFileSync(resolve(ROOT, "app", "data", rates), "utf8"));
  const trade = (number, journal, postingDate, accountMainID, amount, taxCode) => ({
    entryNumber: `FLAT-${number}`,
    sourceJournalID: journal,
    postingDate,
    accountMainID,
    amount,
    documentType: "invoice",
    documentReference: `INV-${number}`,
    detailComment: "Trade",
    taxCode,
    taxRate: taxCode === "S" || taxCode === "RC" ? 0.2 : 0,
  });
  const lines = [
    trade(1, "sales", "2025-07-10", "sales-product-a", 1200, "S"),
    trade(2, "sales", "2025-08-12", "sales-product-a", 600, "Z"),
    trade(3, "purchases", "2025-07-20", "stock-and-materials", 240, "S"),
    trade(4, "purchases", "2025-08-05", "travel-and-hotels", 1000, "RC"),
    trade(5, "purchases", "2025-08-20", "fixed-asset-purchases", 2400, "S"),
  ];
  const behindOf = (scheme) => {
    const book = buildNewBook({ product, businessName: "Flat Rate Trading", yearEnd: "2026-03-31", vatRegistered: true }, taxData);
    Object.assign(book.entityInformation, { "diya-gl:vatFlatRateScheme": true, ...scheme });
    const options = { book, lines, product, productMod: productModule(product), taxData };
    return { behind: figureLines(options), report: reportWithEntries(options) };
  };
  const amounts = ({ rows }) => Object.fromEntries(rows.map((row) => [row.entryNumber, Math.round(row.amount * 100) / 100]));

  it.each([
    ["one percentage all year", { "diya-gl:vatFlatRatePercent": 12.5 }, 150],
    [
      "a first-year discount that ends in August",
      {
        "diya-gl:vatFlatRatePeriods": [
          { from: "2025-04-01", percent: 11.5 },
          { from: "2025-08-01", percent: 12.5 },
        ],
      },
      138,
    ],
  ])("takes the percentage of each line's own day off its sale: %s", (_, scheme, julyVat) => {
    const { behind, report } = behindOf(scheme);
    const turnover = behind("section/profit-loss-account/sales-turnover");
    expect(turnover.how).toBe("lines");
    expect(amounts(turnover)).toEqual({ "FLAT-1": 1200 - julyVat, "FLAT-2": 525 });

    const box = (cell) => behind(`cell/${vatFile}!VATQtr2!${cell}`);
    expect(amounts(box("G9"))).toEqual({ "FLAT-1": julyVat, "FLAT-2": 75 });
    expect(amounts(box("G15"))).toEqual({ "FLAT-5": 400 });
    expect(amounts(box("G21"))).toEqual({ "FLAT-1": 1200, "FLAT-2": 600 });
    expect(amounts(box("G23"))).toEqual({ "FLAT-5": 2000 });

    const figures = report.values.filter(
      (entry) => entry.key.startsWith("section/profit-loss-account/") && Number.isFinite(Number(entry.value)) && Number(entry.value) !== 0,
    );
    expect(figures.length).toBeGreaterThan(5);
    for (const { key, value } of figures) {
      const answer = behind(key);
      expect(answer.how, key).not.toBe("worked-out");
      expect(total(answer.rows) + total(answer.parts) + answer.rounding, key).toBeCloseTo(Number(value), 2);
    }
  });
});

describe("what a figure answers", () => {
  it("names a loss year's lines behind each box of the loss, and behind the loss carried forward", async () => {
    for (const [product, cells] of Object.entries({
      bst: ["SE Short!O71", "SE Short!O106"],
      taxi: ["SE Short!O71", "SE Short!O106"],
      se: ["SE Short!O71", "SE Short!O106", "SE Short!D124", "SE Full!O129", "SE Full!O179", "SE Full!D219", "SE Full!O224"],
    })) {
      const options = await optionsFor({ product, dir: resolve(ROOT, "app", "test", "fixtures", "loss-year", product) });
      const report = reportWithEntries(options);
      const behind = figureLines(options);
      for (const cell of cells) {
        const { key } = report.values.find((entry) => entry.key.startsWith("cell/") && entry.key.endsWith(cell));
        const answer = behind(key);
        expect(answer.how, `${product} ${cell}`).not.toBe("no-line");
        expect(answer.rows.length, `${product} ${cell}`).toBeGreaterThan(2);
      }
    }
  });

  it("names the stock, the fixed assets and the miles that no line makes", async () => {
    const ltd = figureLines(await optionsFor(example("ltd-scenario-full")));
    expect(ltd("section/profit-loss-account/depreciation")).toMatchObject({
      how: "no-line",
      rows: [],
      parts: [{ source: "fixed-assets", amount: 13740 }],
    });
    expect(
      ltd("section/profit-loss-account/operating-profit")
        .parts.map((part) => part.source)
        .sort(),
    ).toEqual(["fixed-assets", "fixed-assets", "stock"]);
    const cab = figureLines(await optionsFor(example("taxi-scenario-sp-sixty")));
    expect(cab("section/profit-loss-account/mileage-allowance").parts.map((part) => part.source)).toEqual(["mileage"]);
  });

  it("does not claim that a tax charge is the sum of its lines", async () => {
    const answer = figureLines(await optionsFor(example("bst-scenario-basic")))("section/income-tax-calculation/total-income-tax");
    expect(answer.how).toBe("worked-out");
    expect(answer.rows.length).toBeGreaterThan(100);
    expect(answer.rows.every((row) => row.amount === null)).toBe(true);
  });

  it("takes several keys as their sum, and a shown figure picks its own key", async () => {
    const behind = figureLines(await optionsFor(example("bst-scenario-basic")));
    const [employee, premises] = ["employee-costs", "premises-costs"].map((slug) => `section/profit-loss-account/${slug}`);
    const both = behind([employee, premises]).value;
    const sum = behind(employee).value + behind(premises).value;
    expect(both).toBe(behind(employee).value);
    expect(behind([employee, premises], sum)).toMatchObject({ value: sum, how: "lines" });
    expect(behind([employee, premises], behind(premises).value).value).toBe(behind(premises).value);
    expect(behind("section/profit-loss-account/no-such-row")).toBeNull();
  });
});
