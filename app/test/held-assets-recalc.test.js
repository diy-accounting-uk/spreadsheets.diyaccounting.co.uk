// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// held-assets-recalc.test.js — a Basic Sole Trader or Taxi Driver book that
// begins its year holding assets claims the same allowances on the page as
// its workbook does. Every example book of the two products is rolled into
// its next year, given one sale, and recalculated by LibreOffice; so is a
// book of each product that holds one asset of every kind the sheet treats
// differently. The value a roll carries is the one after the year's claim.
//
// Requires: LibreOffice installed (https://www.libreoffice.org/download/)

import { describe, it, expect, beforeAll } from "vitest";
import { existsSync, mkdtempSync, readdirSync, readFileSync, statSync } from "fs";
import { tmpdir } from "os";
import { dirname, join, relative, resolve } from "path";
import { fileURLToPath } from "url";
import JSZip from "jszip";
import { parse as parseTOML } from "smol-toml";
import { runSpreadsheet, hasLibreOffice, buildSheetMap, readCellValue, loadSharedStrings } from "../lib/spreadsheet-runner.js";
import { generateSpreadsheet } from "../lib/generator.js";
import { loadDiyaGlData, diyaGlToScenario, extractTaxDataFromBook } from "../lib/diya-gl-loader.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { rollForward, rolledYearEnd } from "../lib/diya-gl-roll-forward.js";
import { calculateExpectedTax } from "../lib/tax/income-tax.js";
import { PRODUCTS, productModule } from "../lib/products.js";
import { readBookSource } from "../lib/diya-gl-interchange.js";
import { createMethods } from "../lib/mcp/server.js";

const describeCalc = hasLibreOffice() ? describe : describe.skip;

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const EXAMPLES = resolve(ROOT, "examples");
const PRODUCT_OF = { BasicSoleTrader: "bst", TaxiDriver: "taxi" };
const SALES_ACCOUNT = { bst: undefined, taxi: "fares" };

const dataFile = (startYear) => resolve(ROOT, "app", "data", `se-${startYear}-${startYear + 1}.toml`);
const ratesOf = (startYear) => parseTOML(readFileSync(dataFile(startYear), "utf8"));
const startYearOf = (book) => Number(String(book.documentInfo.periodCoveredStart).slice(0, 4));

function bookDirs(dir) {
  const names = readdirSync(dir);
  const below = names.map((name) => resolve(dir, name)).filter((path) => statSync(path).isDirectory());
  return (names.includes("book.toml") ? [dir] : []).concat(below.flatMap(bookDirs));
}

const examples = bookDirs(EXAMPLES)
  .map((dir) => ({ name: relative(EXAMPLES, dir), ...loadDiyaGlData(dir) }))
  .map((example) => ({ ...example, product: PRODUCT_OF[example.book.entityInformation["diya-gl:product"]] }))
  .filter((example) => example.product);
const example = (name) => examples.find((one) => one.name === name);

const roll = ({ book, lines }) => rollForward(book, lines, ratesOf(Number(rolledYearEnd(book).slice(0, 4)) - 1));

// One sale of £20,000 in the book's June, made from a sale of the example.
function withOneSale(rolled, { lines, product }) {
  const sale = lines.find(
    (line) =>
      line.sourceJournalID === "sales" &&
      line.documentType !== "credit-note" &&
      (!SALES_ACCOUNT[product] || String(line.accountMainID) === SALES_ACCOUNT[product]),
  );
  const { measurableQuantity, measurableUnitOfMeasure, ...entry } = sale;
  const next = { ...entry, entryNumber: "NEXT-YEAR-1", postingDate: `${startYearOf(rolled.book)}-06-15`, amount: 20000 };
  return { book: rolled.book, lines: [...rolled.lines, next] };
}

function engineOf({ book, lines }, product) {
  const taxData = extractTaxDataFromBook(book, product);
  const scenario = diyaGlToScenario(book, lines, product);
  return { taxData, scenario, cells: calculateFromDiyaGl(book, lines, product, taxData, scenario) };
}

async function recalculate({ book, lines }, product) {
  const dir = resolve(ROOT, "app", "templates", product);
  const { sheets } = parseTOML(readFileSync(resolve(dir, "meta.toml"), "utf8"));
  const startYear = startYearOf(book);
  const template = await generateSpreadsheet(readFileSync(resolve(dir, `${product}-excel.xlsx`)), ratesOf(startYear), sheets);
  const { cellWrites, standardReads } = productModule(product);
  const saved = join(mkdtempSync(join(tmpdir(), "held-assets-")), "populated.xlsx");
  const reads = standardReads();
  const scenario = diyaGlToScenario(book, lines, product);
  const cells = await runSpreadsheet(template, cellWrites(scenario, startYear), reads, { saveRecalculatedTo: saved });
  return { cells, saved };
}

const SHEETS = ["Fixed Assets", "Profit & Loss Acc", "SE Short"];
const TAX_SHEET = { bst: "Income Tax", taxi: "Draft Tax calculation" };

// Each figure of the sheets the allowance reaches that the two do not agree on.
function differences(engine, workbook, product) {
  const found = [];
  for (const sheet of [...SHEETS, TAX_SHEET[product]]) {
    const cells = new Set([...Object.keys(engine[sheet] || {}), ...Object.keys(workbook[sheet] || {})]);
    for (const cell of cells) {
      const [page, sheetValue] = [engine[sheet]?.[cell], workbook[sheet]?.[cell]];
      if (typeof page !== "number" && typeof sheetValue !== "number") continue;
      if (sheet !== "Fixed Assets" && page === undefined) continue;
      if (Math.abs((Number(page) || 0) - (Number(sheetValue) || 0)) > 0.011)
        found.push(`${sheet}!${cell}: page ${page}, workbook ${sheetValue}`);
    }
  }
  return found;
}

const failing = (checks) => checks.filter((check) => !check.pass).map((check) => check.name);
const checksOf = (cells, { scenario, taxData }, product) =>
  productModule(product).checkCompliance(cells, { ...scenario, ...scenario.expected }, taxData, calculateExpectedTax);

async function bothOf(source, product) {
  const engine = engineOf(source, product);
  return { product, engine, workbook: await recalculate(source, product) };
}

function expectAgreement({ product, engine, workbook }) {
  expect(differences(engine.cells, workbook.cells, product)).toEqual([]);
  expect(failing(checksOf(workbook.cells, engine, product))).toEqual([]);
  expect(failing(checksOf(engine.cells, engine, product))).toEqual([]);
}

// The saved workbook's reads with one cell's cached value replaced.
async function readsWithCorruption(saved, product, sheet, cell, value) {
  const zip = await JSZip.loadAsync(readFileSync(saved));
  const sheetMap = await buildSheetMap(zip);
  const sharedStrings = await loadSharedStrings(zip);
  const results = {};
  for (const [name, cells] of Object.entries(productModule(product).standardReads())) {
    let xml = await zip.file(sheetMap.get(name)).async("string");
    if (name === sheet) {
      const match = xml.match(new RegExp(`<c r="${cell}"[^>]*?(?:/>|>[\\s\\S]*?</c>)`));
      xml = xml.replace(match[0], `<c r="${cell}"><v>${value}</v></c>`);
    }
    results[name] = Object.fromEntries(cells.map((one) => [one, readCellValue(xml, one, sharedStrings)]));
  }
  return results;
}

const held = (assetID, taxWrittenDownValue, facts) => ({
  assetID,
  description: assetID,
  class: "motorVehicles",
  acquiredDate: "2022-06-01",
  cost: 20000,
  taxWrittenDownValue,
  ...facts,
});

// A rolled example that holds the given assets and no other.
function holding(name, fixedAssets) {
  const source = example(name);
  const { book, lines } = withOneSale(roll(source), source);
  return { book: { ...book, fixedAssets }, lines };
}

const BST_ASSETS = [
  held("car", 6000, { car: true }),
  held("car part private", 8000, { car: true, privateUseProportion: 0.25 }),
  held("van", 3000, { van: true }),
  held("van part private", 2000, { van: true, privateUseProportion: 0.2 }),
  held("plant", 1500, { class: "plantMachinery" }),
  held("fixtures", 900, { class: "fixturesFittings" }),
  held("computer", 700, { class: "computerTechnology" }),
  held("workshop", 50000, { class: "landBuildings" }),
  held("written off", 0, { class: "plantMachinery" }),
];
const TAXI_ASSETS = [
  held("car", 6000, { car: true }),
  held("car part private", 8000, { car: true, privateUseProportion: 0.25 }),
  held("special pool car", 5000, { car: true, capitalAllowancePool: "special", privateUseProportion: 0.1 }),
  held("written off", 0, { car: true }),
];
const COMMERCIAL_ASSETS = [
  held("van", 4000, { van: true, privateUseProportion: 0.2 }),
  held("hackney carriage", 9000, { purposeBuiltTaxi: true }),
  held("car", 6000, { car: true }),
];

const valuesOf = (book) => Object.fromEntries(book.fixedAssets.map((asset) => [asset.assetID, asset.taxWrittenDownValue]));
const rateOf = (book) => ratesOf(startYearOf(book)).capital_allowances;

describeCalc("a rolled example's page and workbook, recalculated by LibreOffice", () => {
  it.each(examples.map((one) => [one.name, one]))(
    "%s",
    async (_name, one) => {
      expectAgreement(await bothOf(withOneSale(roll(one), one), one.product));
    },
    300_000,
  );
});

describeCalc("one asset of each kind the sheet treats differently", () => {
  let bst;
  let taxi;
  let commercial;
  let smallBst;
  let smallTaxi;
  let mileage;

  beforeAll(async () => {
    bst = await bothOf(holding("brickwork-pro/bst-nonvat", BST_ASSETS), "bst");
    taxi = await bothOf(holding("basic-taxi-driver/taxi", TAXI_ASSETS), "taxi");
    commercial = await bothOf(holding("basic-taxi-driver/taxi", COMMERCIAL_ASSETS), "taxi");
    smallBst = await bothOf(holding("brickwork-pro/bst-nonvat", [held("van", 900, { van: true })]), "bst");
    smallTaxi = await bothOf(holding("basic-taxi-driver/taxi", [held("car", 900, { car: true })]), "taxi");
    const { book, lines } = holding("basic-taxi-driver/taxi", TAXI_ASSETS);
    const driven = lines.map((line) => ({ ...line, measurableQuantity: 9000, measurableUnitOfMeasure: "miles" }));
    mileage = await bothOf({ book, lines: driven }, "taxi");
  }, 600_000);

  it("Basic Sole Trader: every kind agrees, and land claims nothing", () => {
    expectAgreement(bst);
    const rate = rateOf(holding("brickwork-pro/bst-nonvat", BST_ASSETS).book).writing_down_allowance;
    expect(bst.workbook.cells["Fixed Assets"].L1).toBeCloseTo((6000 + 8000 * 0.75 + 3000 + 2000 * 0.8 + 1500 + 900 + 700) * rate, 6);
    expect(bst.workbook.cells["Fixed Assets"].E1).toBe(20000 * BST_ASSETS.length);
  });

  it("Taxi Driver: cars at the main and the special rate agree, on their business share", () => {
    expectAgreement(taxi);
    const rates = rateOf(holding("basic-taxi-driver/taxi", TAXI_ASSETS).book);
    const claimed = (6000 + 8000 * 0.75) * rates.writing_down_allowance + 5000 * 0.9 * rates.writing_down_allowance_special;
    expect(taxi.workbook.cells["Fixed Assets"].J1).toBeCloseTo(claimed, 6);
  });

  it("Taxi Driver: commercial vehicles agree, and the comparison leaves their claim out", () => {
    expectAgreement(commercial);
    const rate = rateOf(holding("basic-taxi-driver/taxi", COMMERCIAL_ASSETS).book).writing_down_allowance;
    expect(commercial.workbook.cells["Fixed Assets"].J15).toBeCloseTo((4000 * 0.8 + 9000) * rate, 6);
    expect(commercial.workbook.cells["Profit & Loss Acc"].J1).toBe(Math.round(6000 * rate));
  });

  it("Taxi Driver: both take the mileage route when the claim beats the held cars' allowance", () => {
    expectAgreement(mileage);
    const pl = mileage.workbook.cells["Profit & Loss Acc"];
    expect([mileage.engine.cells["Profit & Loss Acc"].C1, pl.C1]).toEqual(["MILEAGE ALLOWANCE", "MILEAGE ALLOWANCE"]);
    expect(pl.B10).toBe(0);
    expect(pl.B11).toBeGreaterThan(pl.J1);
  });

  it("a balance under £1,000 is claimed whole on both", () => {
    expectAgreement(smallBst);
    expectAgreement(smallTaxi);
    for (const { workbook } of [smallBst, smallTaxi]) {
      expect(workbook.cells["SE Short"].O80 + workbook.cells["SE Short"].D85).toBeCloseTo(900, 6);
    }
  });

  it("a balance under £1,000 leaves out an asset in part private use, on both", async () => {
    const assets = (facts) => [held("small", 500, facts), held("part private", 400, { ...facts, privateUseProportion: 0.5 })];
    for (const [name, product, facts] of [
      ["brickwork-pro/bst-nonvat", "bst", { van: true }],
      ["basic-taxi-driver/taxi", "taxi", { car: true }],
    ]) {
      const source = holding(name, assets(facts));
      const both = await bothOf(source, product);
      expectAgreement(both);
      expect(both.workbook.cells["SE Short"].D85).toBeCloseTo(500 * (1 - rateOf(source.book).writing_down_allowance), 6);
    }
  }, 300_000);

  it("fails the checks on a wrong claim, cost or value, and no other", async () => {
    const broken = async ({ product, engine, workbook }, cell, value) =>
      failing(checksOf(await readsWithCorruption(workbook.saved, product, "Fixed Assets", cell, value), engine, product));
    expect(await broken(bst, "E1", 1)).toEqual([
      "Fixed Assets: schedule total cost = asset additions plus the assets held when the year began",
    ]);
    expect(await broken(bst, "M1", 50000)).toEqual([
      "Fixed Assets: written down value = cost and value brought forward less the allowances",
    ]);
    expect(await broken(bst, "L1", 5000)).toEqual([
      "Fixed Assets: writing down allowance claimed = (car cost + value brought forward) x Admin main rate x business share",
      "Fixed Assets: Schedule capital allowance total = P&L Capital Allowances",
    ]);
    expect(await broken(taxi, "K1", 5000)).toEqual(["Fixed Assets: written-down value = cost less the allowance"]);
    expect(await broken(taxi, "J1", 5000)).toEqual([
      "P&L: the comparison figure = running costs plus the schedule's allowances less the commercial blocks'",
      "Fixed Assets: WDA claimed = (cost + value brought forward) x Admin WDA rate",
      "Fixed Assets: Schedule capital allowance total = P&L Capital Allowances",
    ]);
  });
});

// A rolled example with one asset bought in the year, by a purchase that names it.
function buying(name, account, asset) {
  const source = example(name);
  const { book, lines } = withOneSale(roll(source), source);
  const purchase = source.lines.find((line) => line.sourceJournalID === "purchases" && line.measurableQuantity === undefined);
  const postingDate = `${startYearOf(book)}-07-10`;
  const line = {
    ...purchase,
    "entryNumber": "NEXT-YEAR-2",
    postingDate,
    "accountMainID": account,
    "amount": asset.cost,
    "lineItemComment": asset.description,
    "diya-gl:assetID": asset.assetID,
  };
  return { book: { ...book, fixedAssets: [{ ...asset, acquiredDate: postingDate }] }, lines: [...lines, line] };
}
const LAND = { assetID: "land", description: "Lock-up garage", class: "landBuildings", cost: 30000 };

describeCalc("land bought in the year", () => {
  it("Basic Sole Trader: goes on a land row, and claims nothing on the page and in the workbook", async () => {
    const source = buying("brickwork-pro/bst-nonvat", "fixed-asset-purchases", LAND);
    const land = await bothOf(source, "bst");
    expectAgreement(land);
    expect(land.workbook.cells["Fixed Assets"]).toMatchObject({ E1: 30000, K1: 0, L1: 0 });
    expect(land.workbook.cells["Profit & Loss Acc"].C26).toBe(0);
    const { cellWrites } = productModule("bst");
    expect(cellWrites(land.engine.scenario, startYearOf(source.book))["Fixed Assets"]).toMatchObject({ C61: "Lock-up garage", E61: 30000 });
    const read = await readBookSource(readFileSync(land.workbook.saved), "land.xlsx", { products: PRODUCTS });
    expect(read.book.fixedAssets).toMatchObject([{ class: "landBuildings", cost: 30000 }]);
    expect(engineOf(read, "bst").cells["Profit & Loss Acc"].C26).toBe(0);
  }, 300_000);
});

describe("land on a Taxi Driver book", () => {
  const bought = buying("basic-taxi-driver/taxi", "fixed-asset-purchases", LAND);
  const kept = holding("basic-taxi-driver/taxi", [held("yard", 25000, { class: "landBuildings" }), held("car", 6000, { car: true })]);

  it("claims nothing on the page", () => {
    expect(engineOf(bought, "taxi").cells["Profit & Loss Acc"].B10).toBe(0);
    expect(engineOf(kept, "taxi").cells["Profit & Loss Acc"].B10).toBeCloseTo(6000 * 0.14, 6);
    for (const source of [bought, kept]) {
      const engine = engineOf(source, "taxi");
      expect(failing(checksOf(engine.cells, engine, "taxi"))).toEqual([]);
    }
  });

  it("is refused by the workbook, which says which workbooks hold it", () => {
    const { cellWrites } = productModule("taxi");
    for (const [source, name] of [
      [bought, "Lock-up garage"],
      [kept, "yard"],
    ]) {
      expect(() => cellWrites(engineOf(source, "taxi").scenario)).toThrow(
        `The Taxi Driver workbook has no row for land and property, which claims no capital allowance: ${name}. The Basic Sole Trader and the Self Employed workbooks have one.`,
      );
    }
  });
});

describe("the value a roll carries", () => {
  const rollTool = async (source) => {
    const reply = await createMethods()["tools/call"]({ name: "roll_forward", arguments: { book: source.book, lines: source.lines } });
    return JSON.parse(reply.content[0].text);
  };

  it.each(examples.map((one) => [one.name, one]))("%s: passes the roll's checks on each roll the tax tables reach", async (_name, one) => {
    const rolls = [await rollTool(one)];
    if (existsSync(dataFile(startYearOf(rolls[0].book) + 1))) rolls.push(await rollTool(rolls[0]));
    for (const { rollChecks } of rolls) {
      expect(rollChecks.map((check) => check.key)).toContain("fixedAssets.taxWrittenDownValue");
      expect(rollChecks.filter((check) => check.result !== "pass")).toEqual([]);
    }
  });

  it("is the one after the year's allowance, claimed once in each year", () => {
    const first = roll(example("basic-taxi-driver/taxi"));
    const second = roll(first);
    expect(Object.values(valuesOf(first.book))).toEqual([6560]);
    expect(rateOf(first.book).writing_down_allowance).toBe(0.14);
    expect(Object.values(valuesOf(second.book))).toEqual([5641.6]);
  });

  it("Basic Sole Trader: takes each kind's own claim off, and leaves land and an asset at nothing alone", async () => {
    const { book, rollChecks } = await rollTool(holding("brickwork-pro/bst-nonvat", BST_ASSETS));
    expect(valuesOf(book)).toEqual({
      "car": 5160,
      "car part private": 6880,
      "van": 2580,
      "van part private": 1720,
      "plant": 1290,
      "fixtures": 774,
      "computer": 602,
      "workshop": 50000,
      "written off": 0,
    });
    expect(rollChecks.filter((check) => check.result !== "pass")).toEqual([]);
  });

  it("Taxi Driver: every vehicle drops by the whole allowance, whatever its private use", async () => {
    const cars = await rollTool(holding("basic-taxi-driver/taxi", TAXI_ASSETS));
    expect(valuesOf(cars.book)).toEqual({ "car": 5160, "car part private": 6880, "special pool car": 4700, "written off": 0 });
    const commercial = await rollTool(holding("basic-taxi-driver/taxi", COMMERCIAL_ASSETS));
    expect(valuesOf(commercial.book)).toEqual({ "van": 3440, "hackney carriage": 7740, "car": 5160 });
    for (const { rollChecks } of [cars, commercial]) expect(rollChecks.filter((check) => check.result !== "pass")).toEqual([]);
  });

  it("is the cost of land bought in the year, and the value that held land came with", async () => {
    const bst = await rollTool(buying("brickwork-pro/bst-nonvat", "fixed-asset-purchases", LAND));
    expect(valuesOf(bst.book)).toEqual({ land: 30000 });
    const taxi = await rollTool(buying("basic-taxi-driver/taxi", "fixed-asset-purchases", LAND));
    expect(valuesOf(taxi.book)).toEqual({ land: 30000 });
    const yard = await rollTool(holding("basic-taxi-driver/taxi", [held("yard", 25000, { class: "landBuildings" })]));
    expect(valuesOf(yard.book)).toEqual({ yard: 25000 });
    for (const { rollChecks } of [bst, taxi, yard]) expect(rollChecks.filter((check) => check.result !== "pass")).toEqual([]);
  });

  it("is nothing once the year claimed the small balance whole", async () => {
    for (const [name, facts] of [
      ["brickwork-pro/bst-nonvat", { van: true }],
      ["basic-taxi-driver/taxi", { car: true }],
    ]) {
      const { book, rollChecks } = await rollTool(holding(name, [held("small", 900, facts)]));
      expect(valuesOf(book), name).toEqual({ small: 0 });
      expect(rollChecks.filter((check) => check.result !== "pass")).toEqual([]);
    }
  });

  it("stays with an asset in part private use, which the small balance claim leaves out", async () => {
    for (const [name, facts] of [
      ["brickwork-pro/bst-nonvat", { van: true }],
      ["basic-taxi-driver/taxi", { car: true }],
    ]) {
      const assets = [held("small", 500, facts), held("part private", 400, { ...facts, privateUseProportion: 0.5 })];
      const { book, rollChecks } = await rollTool(holding(name, assets));
      expect(valuesOf(book), name).toEqual({ "small": 0, "part private": 344 });
      expect(rollChecks.filter((check) => check.result !== "pass")).toEqual([]);
    }
  });

  it("leaves out an asset disposed of in the year, and keeps a value the register does not state unstated", async () => {
    const assets = [
      held("sold", 4000, { car: true, disposedDate: "2026-09-01" }),
      held("kept", 6000, { car: true }),
      held("unstated", undefined, { car: true }),
    ];
    const { book, rollChecks } = await rollTool(holding("basic-taxi-driver/taxi", assets));
    expect(book.fixedAssets.map((asset) => [asset.assetID, asset.taxWrittenDownValue])).toEqual([
      ["kept", 5160],
      ["unstated", undefined],
    ]);
    expect(rollChecks.filter((check) => check.result !== "pass")).toEqual([]);
  });
});
