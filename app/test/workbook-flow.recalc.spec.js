// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// workbook-flow.recalc.spec.js — figures flow between the workbooks a fixture
// book writes. The link graph: every external link names a workbook of the
// set, and every cell that reads a linked cell moves when that cell moves,
// each reading workbook recalculated one hop from its perturbed siblings.
// The named flows: an entry made where a customer makes it reaches the
// figures the accounts and returns print.

import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { toExcelSerial } from "../lib/generator.js";
import { runMultiFileSpreadsheet, runSpreadsheet } from "../lib/spreadsheet-runner.js";
import {
  HUB_WORKBOOK,
  linkGraph,
  perturbSources,
  recalculateOneHop,
  recalculateSet,
  sameValue,
  sheetCells,
  writeExport,
} from "../lib/workbook-recalc.js";
import { FIXTURE_BOOKS, RUN_PRODUCTS } from "./helpers/workbook-recalc-books.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const OUT = join(ROOT, "target", "workbook-recalc");
const MASKED = JSON.parse(readFileSync(join(ROOT, "app", "test", "fixtures", "workbook-flow-masked.json"), "utf8"));
const TOLERANCE = 0.005;
const MONTHS = ["Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar"];
const DAY_MS = 24 * 60 * 60 * 1000;

const isBlank = (value) => value === null || value === undefined || (typeof value === "string" && value.trim() === "");
const asNumber = (value) => (isBlank(value) ? 0 : value);
const show = (value) => JSON.stringify(value);

// ── Expectations ────────────────────────────────────────────────────────

const rises = (amount) => ({
  describe: `${amount >= 0 ? "+" : ""}${Number(amount.toFixed(4))}`,
  test: (base, after) => typeof asNumber(after) === "number" && Math.abs(asNumber(after) - asNumber(base) - amount) <= TOLERANCE,
});
const risesBetween = (low, high) => ({
  describe: `rises by ${low} to ${high}`,
  test: (base, after) => {
    const rise = asNumber(after) - asNumber(base);
    return rise >= low - TOLERANCE && rise <= high + TOLERANCE;
  },
});
const equals = (expected) => ({ describe: `= ${show(expected)}`, test: (base, after) => sameValue(after, expected) });
const unchanged = { describe: "unchanged", test: (base, after) => sameValue(after, base) };
const blank = { describe: 'blank (" ")', test: (base, after) => isBlank(after) };

// ── The stored export a flow writes into ────────────────────────────────

function context(product, stored, storedCells, book) {
  const workbook = Object.keys(stored).find((name) => name !== "expensesform.xlsx") ?? null;
  const file = (name) => name ?? workbook;
  const value = (name, sheet, cell) => {
    const cells = storedCells[file(name)];
    if (!cells) throw new Error(`The ${product} export holds no ${file(name)}`);
    return cells.get(`${sheet}!${cell}`)?.value ?? null;
  };
  const start = new Date(book.documentInfo.periodCoveredStart);
  const date = toExcelSerial(new Date(start.getTime() + 14 * DAY_MS));
  if (!Number.isFinite(date)) throw new Error(`The ${product} book has no usable period start`);
  return {
    product,
    workbook,
    date,
    value,
    // The first row from `from` on whose given columns are all blank.
    row: (name, sheet, from, columns) => {
      for (let row = from; row < from + 1000; row++) {
        if (columns.every((column) => isBlank(value(name, sheet, `${column}${row}`)))) return row;
      }
      throw new Error(`${file(name)}!${sheet} has no blank row from ${from}`);
    },
    net: (gross, rate) => (gross * 100) / (100 + rate),
    // The VAT return tab whose quarter ends on or after the flow's date.
    vatQuarter: (name) => {
      const tabs = ["VATQtr1", "VATQtr2", "VATQtr3", "VATQtr4", "VATQtr5"];
      const tab = tabs.find((candidate) => typeof value(name, candidate, "G5") === "number" && value(name, candidate, "G5") >= date);
      if (!tab) throw new Error(`${name} has no VAT quarter ending on or after ${date}`);
      return tab;
    },
  };
}

const otherRate = (rate) => (rate === 17.5 ? 20 : 17.5);

// Each flow: writes (file -> sheet -> cell -> value; file null for the
// single-workbook products) and targets ([file, sheet, cell, expectation]).
const FLOWS = {
  ltd: [
    {
      name: "the VAT rate on Admin reaches every Sales and Purchases month",
      build: (c) => {
        const rate = otherRate(c.value(HUB_WORKBOOK, "Admin", "M19"));
        return {
          writes: { [HUB_WORKBOOK]: { Admin: { M19: rate } } },
          targets: ["Sales.xlsx", "Purchases.xlsx"].flatMap((file) => MONTHS.map((month) => [file, month, "G2", equals(rate)])),
        };
      },
    },
    {
      name: "a sale reaches the trial balance and the VAT return",
      build: (c) => {
        const row = c.row("Sales.xlsx", "Apr", 5, ["A", "F"]);
        const net = c.net(1200, c.value("Sales.xlsx", "Apr", "G2"));
        const quarter = c.vatQuarter("Vatreturns.xlsx");
        return {
          writes: { "Sales.xlsx": { Apr: { [`A${row}`]: c.date, [`B${row}`]: "Flow test", [`E${row}`]: "a", [`F${row}`]: 1200 } } },
          targets: [
            [HUB_WORKBOOK, "TrialBalance", "F53", rises(-net)],
            [HUB_WORKBOOK, "TrialBalance", "F33", rises(-(1200 - net))],
            ["Vatreturns.xlsx", quarter, "G21", rises(net)],
            ["Vatreturns.xlsx", quarter, "G9", rises(1200 - net)],
          ],
        };
      },
    },
    {
      name: "a purchase reaches the trial balance and the VAT return",
      build: (c) => {
        const row = c.row("Purchases.xlsx", "Apr", 5, ["A", "F"]);
        const net = c.net(600, c.value("Purchases.xlsx", "Apr", "G2"));
        return {
          writes: { "Purchases.xlsx": { Apr: { [`A${row}`]: c.date, [`B${row}`]: "Flow test", [`E${row}`]: "a", [`F${row}`]: 600 } } },
          targets: [
            [HUB_WORKBOOK, "TrialBalance", "G74", rises(net)],
            [HUB_WORKBOOK, "TrialBalance", "G33", rises(600 - net)],
            ["Vatreturns.xlsx", c.vatQuarter("Vatreturns.xlsx"), "G23", rises(net)],
          ],
        };
      },
    },
    {
      name: "a director's loan receipt in the current account reaches the trial balance",
      build: (c) => {
        const row = c.row("Currentaccount.xlsx", "Apr", 6, ["A", "F"]);
        return {
          writes: {
            "Currentaccount.xlsx": { Apr: { [`A${row}`]: c.date, [`B${row}`]: "Flow test", [`E${row}`]: "DR", [`F${row}`]: 500 } },
          },
          targets: [
            [HUB_WORKBOOK, "TrialBalance", "H22", rises(500)],
            [HUB_WORKBOOK, "TrialBalance", "H20", rises(-500)],
            ["Currentaccount.xlsx", "Apr", "A2", rises(500)],
            ["Currentaccount.xlsx", "Apr", "E1", unchanged],
            ["Currentaccount.xlsx", "Apr", "S2", blank],
          ],
        };
      },
    },
    {
      name: "the opening retained profit reaches the trial balance and the balance sheet",
      build: (c) => ({
        writes: { [HUB_WORKBOOK]: { OpenAccounts: { E34: asNumber(c.value(HUB_WORKBOOK, "OpenAccounts", "E34")) + 1000 } } },
        targets: [
          [HUB_WORKBOOK, "TrialBalance", "D43", rises(-1000)],
          [HUB_WORKBOOK, "TrialBalance", "O43", rises(-1000)],
          [HUB_WORKBOOK, "PubBalSht", "B37", rises(1000)],
          [HUB_WORKBOOK, "PubBalSht", "F37", rises(1000)],
        ],
      }),
    },
  ],
  se: [
    {
      name: "the VAT rate on Sales reaches every Sales and Purchases month",
      build: (c) => {
        const rate = otherRate(c.value("Sales.xlsx", "Apr", "H2"));
        return {
          writes: { "Sales.xlsx": { Apr: { H2: rate } } },
          targets: [
            ...MONTHS.slice(1).map((month) => ["Sales.xlsx", month, "H2", equals(rate)]),
            ...MONTHS.map((month) => ["Purchases.xlsx", month, "H2", equals(rate)]),
          ],
        };
      },
    },
    {
      name: "a sale reaches the profit and loss account and the VAT return",
      build: (c) => {
        const row = c.row("Sales.xlsx", "Apr", 5, ["A", "G"]);
        const net = c.net(1200, c.value("Sales.xlsx", "Apr", "H2"));
        return {
          writes: { "Sales.xlsx": { Apr: { [`A${row}`]: c.date, [`F${row}`]: "a", [`G${row}`]: 1200 } } },
          targets: [
            [HUB_WORKBOOK, "Profit & Loss Account", "C5", rises(net)],
            [HUB_WORKBOOK, "Profit & Loss Account", "B9", rises(net)],
            ["Vat.xlsx", c.vatQuarter("Vat.xlsx"), "G21", rises(net)],
          ],
        };
      },
    },
    {
      name: "a purchase reaches the profit and loss account and the VAT return",
      build: (c) => {
        const row = c.row("Purchases.xlsx", "Apr", 5, ["A", "G"]);
        const net = c.net(600, c.value("Purchases.xlsx", "Apr", "H2"));
        return {
          writes: { "Purchases.xlsx": { Apr: { [`A${row}`]: c.date, [`F${row}`]: "a", [`G${row}`]: 600 } } },
          targets: [
            [HUB_WORKBOOK, "Profit & Loss Account", "C27", rises(net)],
            ["Vat.xlsx", c.vatQuarter("Vat.xlsx"), "G23", rises(net)],
          ],
        };
      },
    },
    {
      name: "a bank payment coded K reaches the profit and loss account",
      build: (c) => {
        const row = c.row("Bank.xlsx", "Apr", 6, ["A", "F"]);
        return {
          writes: { "Bank.xlsx": { Apr: { [`A${row}`]: c.date, [`E${row}`]: "K", [`F${row}`]: 50 } } },
          targets: [
            [HUB_WORKBOOK, "Profit & Loss Account", "C38", rises(50)],
            ["Bank.xlsx", "Apr", "A2", rises(50)],
            ["Bank.xlsx", "Apr", "O2", blank],
          ],
        };
      },
    },
    {
      name: "a bank receipt coded DL reaches capital introduced",
      build: (c) => {
        const row = c.row("Bank.xlsx", "Apr", 6, ["A", "F"]);
        return {
          writes: { "Bank.xlsx": { Apr: { [`A${row}`]: c.date, [`E${row}`]: "DL", [`F${row}`]: 2000 } } },
          targets: [
            [HUB_WORKBOOK, "Profit & Loss Account", "C46", rises(2000)],
            [HUB_WORKBOOK, "Profit & Loss Account", "B46", rises(2000)],
          ],
        };
      },
    },
  ],
  bst: [
    {
      name: "business miles reach the mileage allowance",
      build: (c) => {
        const row = c.row(null, "SalesApr", 4, ["A", "D", "E", "F", "G"]);
        return {
          writes: { SalesApr: { [`A${row}`]: c.date, [`E${row}`]: 100 } },
          targets: [
            [null, "PurchasesApr", "C1", rises(100)],
            [null, "PurchasesApr", "G4", risesBetween(25, 45)],
          ],
        };
      },
    },
    {
      name: "a sale paid into the bank reaches the profit and loss account and the tax return",
      build: (c) => {
        const row = c.row(null, "SalesApr", 4, ["A", "D", "E", "F", "G"]);
        return {
          writes: { SalesApr: { [`A${row}`]: c.date, [`D${row}`]: "bank", [`F${row}`]: 1000 } },
          targets: [
            [null, "Profit & Loss Acc", "D4", rises(1000)],
            [null, "Profit & Loss Acc", "C4", rises(1000)],
            [null, "SE Short", "D38", rises(1000)],
          ],
        };
      },
    },
    {
      name: "a purchase coded p reaches the profit and loss account",
      build: (c) => {
        const row = c.row(null, "PurchasesApr", 5, ["A", "D", "E", "G"]);
        return {
          writes: { PurchasesApr: { [`A${row}`]: c.date, [`D${row}`]: "bank", [`E${row}`]: "p", [`G${row}`]: 300 } },
          targets: [
            [null, "Profit & Loss Acc", "D12", rises(300)],
            [null, "Profit & Loss Acc", "C22", rises(300)],
            [null, "Profit & Loss Acc", "C24", rises(-300)],
          ],
        };
      },
    },
    {
      name: "an unpaid sale reaches debtors",
      build: (c) => {
        const row = c.row(null, "SalesApr", 4, ["A", "D", "E", "F", "G"]);
        return {
          writes: { SalesApr: { [`A${row}`]: c.date, [`F${row}`]: 1000 } },
          targets: [
            [null, "SalesApr", "H1", rises(1000)],
            [null, "Debtors & Creditors", "C5", rises(1000)],
          ],
        };
      },
    },
    {
      name: "other business income reaches the tax return",
      build: (c) => {
        const row = c.row(null, "SalesApr", 4, ["A", "D", "E", "F", "G"]);
        return {
          writes: { SalesApr: { [`A${row}`]: c.date, [`D${row}`]: "bank", [`G${row}`]: 400 } },
          targets: [
            [null, "Profit & Loss Acc", "D30", rises(400)],
            [null, "SE Short", "O99", rises(400)],
          ],
        };
      },
    },
  ],
  taxi: [
    {
      name: "a day's miles reach the mileage allowance",
      build: (c) => ({
        writes: { SalesApr: { D5: asNumber(c.value(null, "SalesApr", "D5")) + 100 } },
        targets: [
          [null, "PurchasesApr", "A1", rises(100)],
          [null, "Profit & Loss Acc", "B1", risesBetween(25, 45)],
        ],
      }),
    },
    {
      name: "a day's takings reach the profit and loss account and the tax return",
      build: (c) => ({
        writes: { SalesApr: { E5: asNumber(c.value(null, "SalesApr", "E5")) + 100 } },
        targets: [
          [null, "Profit & Loss Acc", "C5", rises(100)],
          [null, "SE Short", "D38", rises(100)],
          [null, "VitalTax", "C5", rises(100)],
        ],
      }),
    },
    {
      name: "a purchase coded a reaches the profit and loss account and the tax return",
      build: (c) => {
        const row = c.row(null, "PurchasesApr", 5, ["A", "D", "F"]);
        return {
          writes: { PurchasesApr: { [`A${row}`]: c.date, [`D${row}`]: "a", [`F${row}`]: 60 } },
          targets: [
            [null, "Profit & Loss Acc", "C17", rises(60)],
            [null, "Profit & Loss Acc", "C22", rises(60)],
            [null, "SE Short", "O64", rises(60)],
          ],
        };
      },
    },
    {
      name: "a day's other income reaches the tax return",
      build: (c) => ({
        writes: { SalesApr: { F5: asNumber(c.value(null, "SalesApr", "F5")) + 400 } },
        targets: [
          [null, "Profit & Loss Acc", "C24", rises(400)],
          [null, "SE Short", "O99", rises(400)],
        ],
      }),
    },
    {
      name: "fuel coded d reaches the motor expenses unless the mileage allowance is claimed",
      build: (c) => {
        const row = c.row(null, "PurchasesApr", 5, ["A", "D", "F"]);
        return {
          writes: { PurchasesApr: { [`A${row}`]: c.date, [`D${row}`]: "d", [`F${row}`]: 60 } },
          targets: [
            [null, "PurchasesApr", "G1", rises(60)],
            [
              null,
              "Profit & Loss Acc",
              "C6",
              {
                describe: "0 under the mileage allowance, else PurchasesApr G1",
                test: (base, after, read) =>
                  String(read(null, "Profit & Loss Acc", "C1") ?? "")
                    .trim()
                    .toLowerCase() === "mileage allowance"
                    ? sameValue(asNumber(after), 0)
                    : sameValue(after, read(null, "PurchasesApr", "G1")),
              },
            ],
          ],
        };
      },
    },
  ],
};

// The flows that fail on the written workbooks today, by name, each one an
// expected failure until its fault is fixed.
const FAILING_FLOWS = new Set([]);

const recalculatedReader = (cellsByFile, workbook) => (file, sheet, cell) =>
  cellsByFile[file ?? workbook]?.get(`${sheet}!${cell}`)?.value ?? null;

describe.each(RUN_PRODUCTS)("the %s workbooks written from a fixture book", (product) => {
  let stored;
  let recalculated;
  let baselineCells;
  let storedCells;
  let ctx;

  beforeAll(async () => {
    if (!FIXTURE_BOOKS[product]) throw new Error(`No fixture book for product ${product}`);
    const dir = join(OUT, product, "t4");
    rmSync(dir, { recursive: true, force: true });
    stored = await writeExport(join(ROOT, FIXTURE_BOOKS[product]), join(dir, "stored"));
    recalculated = await recalculateSet(stored, join(dir, "recalculated"));
    storedCells = {};
    baselineCells = {};
    for (const name of Object.keys(stored)) {
      storedCells[name] = await sheetCells(stored[name]);
      baselineCells[name] = await sheetCells(recalculated[name]);
    }
    const { book } = loadDiyaGlData(join(ROOT, FIXTURE_BOOKS[product]));
    ctx = context(product, stored, storedCells, book);
  }, 900000);

  if (product === "ltd" || product === "se") {
    describe("the link graph", () => {
      let graph;
      beforeAll(async () => {
        graph = await linkGraph(stored);
      }, 900000);

      it("names only workbooks of the set and has edges", () => {
        expect(graph.missing).toEqual([]);
        expect(graph.edges.length).toBeGreaterThan(0);
      });

      it("moves every reading cell when every linked cell moves", async () => {
        const masked = MASKED.filter((entry) => entry.product === product);
        const perturbed = await perturbSources(
          recalculated,
          graph.edges.map((edge) => edge.source),
        );
        const stuck = [];
        const stuckReaders = new Set();
        const formulaChanged = [];
        for (const readerFile of [...new Set(graph.edges.map((edge) => edge.readerFile))].sort()) {
          const control = await sheetCells(await recalculateOneHop(recalculated, readerFile, stored[readerFile]));
          const moved = await sheetCells(await recalculateOneHop(perturbed, readerFile, stored[readerFile]));
          for (const edge of graph.edges.filter((candidate) => candidate.readerFile === readerFile)) {
            const cell = edge.reader.slice(readerFile.length + 1);
            const before = control.get(cell)?.value ?? null;
            const after = moved.get(cell)?.value ?? null;
            if (!sameValue(before, after)) continue;
            stuckReaders.add(edge.reader);
            const mask = masked.find((entry) => entry.target === edge.reader);
            if (mask) {
              const formula = storedCells[readerFile].get(cell)?.formula ?? null;
              if (formula !== mask.formula) formulaChanged.push(`${edge.reader}: masked for =${mask.formula}, now =${formula}`);
              continue;
            }
            stuck.push(`edge ${edge.source} -> ${edge.reader} moved nothing (control ${show(before)}, perturbed ${show(after)})`);
          }
        }
        const fixed = masked.filter((entry) => !stuckReaders.has(entry.target)).map((entry) => `${entry.target} moves now`);
        if (stuck.length > 0) console.log(`${stuck.length} stuck edge(s):\n${stuck.slice(0, 60).join("\n")}`);
        expect({ stuck, formulaChanged, fixed }).toEqual({ stuck: [], formulaChanged: [], fixed: [] });
      });
    });
  }

  for (const flow of FLOWS[product] ?? []) {
    const test = FAILING_FLOWS.has(`${product}: ${flow.name}`) ? it.fails : it;
    test(flow.name, async () => {
      const { writes, targets } = flow.build(ctx);
      const flowDir = join(OUT, product, "t4", "flows", flow.name.replace(/[^a-z0-9]+/gi, "-"));
      let after;
      if (stored[HUB_WORKBOOK]) {
        const postHubRecalc = ["Vatreturns.xlsx", "Vat.xlsx"].filter((name) => stored[name]);
        const buffers = Object.fromEntries(Object.entries(stored).map(([name, bytes]) => [name, Buffer.from(bytes)]));
        await runMultiFileSpreadsheet(buffers, writes, {}, HUB_WORKBOOK, { postHubRecalc, saveRecalculatedTo: flowDir });
        after = {};
        for (const name of Object.keys(stored)) after[name] = await sheetCells(readFileSync(join(flowDir, name)));
      } else {
        const target = join(flowDir, ctx.workbook);
        await runSpreadsheet(Buffer.from(stored[ctx.workbook]), writes, {}, { saveRecalculatedTo: target });
        after = { [ctx.workbook]: await sheetCells(readFileSync(target)) };
      }
      const base = recalculatedReader(baselineCells, ctx.workbook);
      const read = recalculatedReader(after, ctx.workbook);
      const wrong = targets
        .filter(([file, sheet, cell, expectation]) => !expectation.test(base(file, sheet, cell), read(file, sheet, cell), read))
        .map(
          ([file, sheet, cell, expectation]) =>
            `${file ?? ctx.workbook}!${sheet}!${cell}: baseline ${show(base(file, sheet, cell))}, after ${show(read(file, sheet, cell))}, expected ${expectation.describe}`,
        );
      expect(wrong).toEqual([]);
    });
  }
});
