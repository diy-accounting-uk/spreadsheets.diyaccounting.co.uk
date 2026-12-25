// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// The writer on the Self Employed package: nine workbooks composed from the
// templates the way the CLI composes a generated package, the entries none of
// those workbooks has a cell for, and the two things a saved package has to
// survive — being read back as the book it came from, and agreeing with the
// engine on every cell the writer filled. None of this needs LibreOffice: the
// workbooks are read as they are written, with no recalculation. The
// roundtrip-se CI job covers recalculating the saved package in a real
// spreadsheet app and scoring it against the roundtrip budget.

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { execFileSync } from "child_process";
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join, resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";
import JSZip from "jszip";

import { saveWorkbookFiles, savePackageZip, taxYearFileName } from "../lib/product-workbook.js";
import { generateSpreadsheet, applyYearEndSequence, setFullCalcOnLoad, applyCoreProperties } from "../lib/generator.js";
import { applyCellWrites } from "../lib/spreadsheet-runner.js";
import { withoutStaleCalcChainEntries } from "../lib/calc-chain.js";
import { LINK_ORDER, refreshWorkbookLinkCaches, resultsReader, withoutAbsolutePaths } from "../lib/link-caches.js";
import { calculateLinkCells } from "../lib/diya-gl-calculator.js";
import { loadDiyaGlData, diyaGlToScenario } from "../lib/diya-gl-loader.js";
import { extractBookFromFile } from "../bin/export.js";
import { cellWrites, writerSkips } from "../products/se.js";
import { unrepresentableScope, lineScopeBlock } from "../bin/verify-roundtrip.js";

const APP_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ROOT = resolve(APP_DIR, "..");

// The day both paths store TODAY() as, so the comparison does not depend on
// the clock between the two writes.
const WRITE_DAY = 46000;
const NODE = process.execPath;

const ADVANCED = "examples/precision-code-ltd/advanced";
const BRICKWORK = "examples/brickwork-pro/se-nonvat";
const DIR_NAME = "GB Accounts Self Employed 2026-04-05 (Apr26) Excel 2007";

const scratchDirs = [];
function scratchDir(prefix) {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  scratchDirs.push(dir);
  return dir;
}

afterAll(() => {
  while (scratchDirs.length > 0) rmSync(scratchDirs.pop(), { recursive: true, force: true });
});

function bookAt(dir) {
  return loadDiyaGlData(resolve(ROOT, dir));
}

function workbookNamed(files, name) {
  const file = files.find((entry) => entry.name === name);
  if (!file) throw new Error(`the writer produced no ${name}`);
  return Buffer.from(file.bytes);
}

const LINK_CACHE_PART = /^xl\/externalLinks\/externalLink\d+\.xml$/;
const WORKSHEET_PART = /^xl\/worksheets\/sheet\d+\.xml$/;

// A worksheet's formula cells without the results they cache.
function withoutFormulaResults(xml) {
  return xml.replace(/<c ([^>]*?)(?<!\/)>((?:(?!<\/c>).)*?<f[\s>/](?:(?!<\/c>).)*)<\/c>/gs, (whole, attrs, inner) => {
    return `<c ${attrs.replace(/\st="[^"]*"/, "")}>${inner.replace(/<v(?:\s[^>]*)?>[^<]*<\/v>/, "")}</c>`;
  });
}

async function partsExcludingLinkCaches(bytes) {
  const zip = await JSZip.loadAsync(bytes);
  const parts = new Map();
  for (const [name, entry] of Object.entries(zip.files)) {
    if (entry.dir || LINK_CACHE_PART.test(name)) continue;
    const content = WORKSHEET_PART.test(name)
      ? Buffer.from(withoutFormulaResults(await entry.async("string")))
      : await entry.async("nodebuffer");
    parts.set(name, content);
  }
  return parts;
}

// Two composed workbooks agree on everything but their external link caches
// and the formula results computed from them. A cache is refreshed from the
// calculator's own figures, which move whenever anything upstream of the
// link moves, whether or not this file's own cells changed -- so a file
// whose cellWrites are untouched can still gain a different cache, and the
// formulas reading it different results. Nothing else may move: the
// template, the year-end sequence and every cell the writer itself filled
// stay put.
async function sameExceptLinkCaches(bytesA, bytesB) {
  const partsA = await partsExcludingLinkCaches(bytesA);
  const partsB = await partsExcludingLinkCaches(bytesB);
  if (partsA.size !== partsB.size) return false;
  for (const [name, contentA] of partsA) {
    const contentB = partsB.get(name);
    if (!contentB || Buffer.compare(contentA, contentB) !== 0) return false;
  }
  return true;
}

// The year the writes are dated into is the year the book's own period opens
// in, which for a self-employment year is the year the tax file declares.
function targetStartYearOf(book) {
  return new Date(book.documentInfo.periodCoveredStart).getUTCFullYear();
}

// The steps the CLI runs over one generated package (app/bin/generate.js):
// the year's rates into the sheets that carry them, the year-end sequence,
// the scenario's cells (dropping the calc chain entries of the cells they
// turned into values), and the recalculate-on-open flag every workbook gets.
// A difference here means the writer and the CLI have drifted apart.
//
// The writer (product-workbook.js's composeFiles) also refreshes every
// link-bearing file's external link caches from the calculator once every
// file is composed, so the two paths are mirrored here to the same point:
// generate.js does not refresh (CI recalculates through LibreOffice instead),
// so composing "the generate path" and then applying that same refresh is
// what makes the two comparable byte for byte.
async function packageTheGeneratePathComposes(book, lines, targetStartYear) {
  const productMeta = parseTOML(readFileSync(resolve(APP_DIR, "templates/se/meta.toml"), "utf8"));
  const taxYearName = taxYearFileName(new Date(book.documentInfo.periodCoveredEnd));
  const taxData = parseTOML(readFileSync(resolve(APP_DIR, `data/${taxYearName}.toml`), "utf8"));
  const endDate = new Date(taxData.tax_year.end);
  const scenario = diyaGlToScenario(book, lines, "se");
  const writes = cellWrites(scenario, targetStartYear);

  const files = [];
  for (const templateFile of productMeta.template.files) {
    const fileKey = templateFile.replace(".xlsx", "").toLowerCase();
    const sheetsConfig = productMeta.sheets[fileKey];

    let buffer = readFileSync(resolve(APP_DIR, "templates/se", templateFile));
    if (sheetsConfig) buffer = await generateSpreadsheet(buffer, taxData, sheetsConfig);
    else buffer = await applyCoreProperties(buffer);
    buffer = await applyYearEndSequence(buffer, templateFile, sheetsConfig, 0, endDate, taxData.tax_year);
    if (writes[templateFile])
      buffer = await withoutStaleCalcChainEntries(await applyCellWrites(buffer, writes[templateFile], { today: WRITE_DAY }));
    files.push({ name: templateFile, bytes: await withoutAbsolutePaths(await setFullCalcOnLoad(buffer)) });
  }

  const reader = resultsReader(calculateLinkCells(book, lines, "se", taxData, scenario));
  for (const name of LINK_ORDER.se) {
    const file = files.find((entry) => entry.name === name);
    file.bytes = (await refreshWorkbookLinkCaches(file.bytes, reader)).bytes;
  }
  return files;
}

describe("the nine workbooks a Self Employed book is written into", () => {
  for (const [name, dir] of [
    ["precision-code-ltd", ADVANCED],
    ["brickwork-pro", BRICKWORK],
  ]) {
    it(`writes ${name} to the same bytes the generate path composes`, async () => {
      const { book, lines } = bookAt(dir);
      const saved = await saveWorkbookFiles(book, lines, { today: WRITE_DAY });
      const composed = await packageTheGeneratePathComposes(book, lines, targetStartYearOf(book));

      expect(saved.dirName).toBe(DIR_NAME);
      expect(saved.files.map((file) => file.name)).toEqual(composed.map((file) => file.name));
      for (const [index, file] of saved.files.entries()) {
        const difference = Buffer.compare(Buffer.from(file.bytes), Buffer.from(composed[index].bytes));
        expect(difference, `${file.name} differs from the file the generate path composes`).toBe(0);
      }
    }, 600000);
  }

  it("dates the writes into the year the book's own period opens in", async () => {
    const { book, lines } = bookAt(ADVANCED);
    const taxYearName = taxYearFileName(new Date(book.documentInfo.periodCoveredEnd));
    const taxData = parseTOML(readFileSync(resolve(APP_DIR, `data/${taxYearName}.toml`), "utf8"));

    // A self-employment year opens on 6 April, so the year the tax file
    // declares and the year the book's period opens in are the same year.
    expect(new Date(taxData.tax_year.start).getUTCFullYear()).toBe(targetStartYearOf(book));
    expect(targetStartYearOf(book)).toBe(2025);

    // And the year reaches the payroll calendar: composed a year out, the
    // employee start dates land on different days.
    const saved = await saveWorkbookFiles(book, lines);
    const yearEarly = await packageTheGeneratePathComposes(book, lines, 2024);
    const payslips = "Payslips.xlsx";
    expect(Buffer.compare(workbookNamed(saved.files, payslips), workbookNamed(yearEarly, payslips))).not.toBe(0);
  }, 600000);
});

describe("an entry none of the nine workbooks has a cell for", () => {
  // Each of these leaves one entry out of the package and writes everything
  // else. A file the entry never reached carries the same content as it
  // does without it -- except its external link cache, which a file
  // downstream of the change still gets refreshed with, since the
  // calculator's figures move even where the writer's own cells do not. So
  // a skip is a hole of exactly one entry's cellWrites, not a save that
  // quietly stopped.
  async function savedWith(dir, change) {
    const original = bookAt(dir);
    const changed = change({ book: structuredClone(original.book), lines: structuredClone(original.lines) });
    const before = await saveWorkbookFiles(original.book, original.lines);
    const after = await saveWorkbookFiles(changed.book, changed.lines);
    const skips = writerSkips(diyaGlToScenario(changed.book, changed.lines, "se"));
    const unmoved = [];
    for (const [index, file] of before.files.entries()) {
      if (await sameExceptLinkCaches(Buffer.from(file.bytes), Buffer.from(after.files[index].bytes))) unmoved.push(file.name);
    }
    return { skips, unmoved };
  }

  function bankLine(overrides) {
    return {
      "entryNumber": "TXN-9001",
      "sourceJournalID": "bank",
      "postingDate": "2025-04-15",
      "accountMainID": "current-account",
      "debitCreditCode": "C",
      "amount": 250,
      "documentType": "bank-statement",
      "documentReference": "BNK-9001",
      "detailComment": "Somewhere else",
      "lineItemComment": "A payment with no home",
      "taxCode": "OS",
      "taxRate": 0,
      "diya-gl:bankCode": "CR",
      "diya-gl:bankAccountID": "current-account",
      ...overrides,
    };
  }

  it("leaves out a bank line under a code the workbook analyses no column for", async () => {
    const line = bankLine({ "diya-gl:bankCode": "Q" });
    const { skips, unmoved } = await savedWith(ADVANCED, ({ book, lines }) => ({ book, lines: [...lines, line] }));

    expect(skips).toHaveLength(1);
    expect(skips[0]).toMatchObject({ kind: "bank", code: "Q", amount: 250 });
    expect(skips[0].why).toContain("Bank.xlsx analyses no payment");
    expect(unmoved).toHaveLength(9);
  }, 600000);

  it("leaves out a fixed asset purchase past the Schedule's new-asset rows", async () => {
    // The book already fills all five rows, so a sixth purchase reaches the
    // Purchases journal and stops there.
    const line = {
      entryNumber: "TXN-9002",
      sourceJournalID: "purchases",
      postingDate: "2025-11-20",
      accountMainID: "fixed-asset-purchases",
      amount: 4200,
      documentType: "invoice",
      documentReference: "PUR-FA-009",
      detailComment: "One Rig Too Many Ltd",
      lineItemComment: "A sixth asset bought in the year",
      taxCode: "S",
      taxRate: 0.2,
    };
    const { skips, unmoved } = await savedWith(ADVANCED, ({ book, lines }) => ({ book, lines: [...lines, line] }));

    expect(skips).toHaveLength(1);
    expect(skips[0]).toMatchObject({ kind: "assetPurchase", date: "2025-11-20", code: "fa", amount: 4200 });
    expect(unmoved).toContain("Fixedassets.xlsx");
    expect(unmoved).not.toContain("Purchases.xlsx");
  }, 600000);

  it("leaves out a disposal with no asset row to sit on", async () => {
    // Two assets are brought forward and one is already sold, so the third
    // disposal has no row of its own to be written onto.
    const disposal = (entryNumber, reference) => ({
      entryNumber,
      sourceJournalID: "sales",
      postingDate: "2025-12-01",
      accountMainID: "fixed-asset-sales",
      amount: 900,
      documentType: "invoice",
      documentReference: reference,
      detailComment: "Private buyer",
      lineItemComment: "Disposal with nowhere to go",
      taxCode: "S",
      taxRate: 0.2,
    });
    const { book, lines } = bookAt(ADVANCED);
    // The book brings four assets forward (the van, the estate car, the
    // hatchback and the laptop) and its own lines already dispose of the
    // van, so three more disposals seat and a fourth has no row.
    const seated = [...lines, disposal("TXN-9003", "INV-9903"), disposal("TXN-9005", "INV-9905"), disposal("TXN-9006", "INV-9906")];
    const oneTooMany = [...seated, disposal("TXN-9004", "INV-9904")];

    const skips = writerSkips(diyaGlToScenario(book, oneTooMany, "se"));
    expect(skips).toHaveLength(1);
    expect(skips[0]).toMatchObject({ kind: "assetDisposal", date: "2025-12-01", code: "fs", amount: 900 });

    // The second to fourth of the five land on the two car rows and the
    // computer row, the fifth on nothing: the Schedule's own content is the
    // same with it and without it, though its cache of Sales's running
    // disposal total (which the fifth disposal does move) is refreshed
    // regardless.
    const withThree = await saveWorkbookFiles(book, seated);
    const withFour = await saveWorkbookFiles(book, oneTooMany);
    const schedule = "Fixedassets.xlsx";
    const scheduleSame = await sameExceptLinkCaches(workbookNamed(withThree.files, schedule), workbookNamed(withFour.files, schedule));
    expect(scheduleSame, `${schedule} differs outside its link caches`).toBe(true);
    expect(Buffer.compare(workbookNamed(withThree.files, "Sales.xlsx"), workbookNamed(withFour.files, "Sales.xlsx"))).not.toBe(0);
  }, 600000);

  it("seats an asset brought forward of every class on that class's own block of the Schedule", () => {
    const { book, lines } = bookAt(ADVANCED);
    const added = [
      { assetID: "SE-FA-L", class: "landBuildings", description: "Yard", cost: 40000, accumulatedDepreciation: 0 },
      {
        assetID: "SE-FA-P",
        class: "plantMachinery",
        description: "Lathe",
        cost: 5000,
        accumulatedDepreciation: 400,
        taxWrittenDownValue: 3000,
      },
      { assetID: "SE-FA-F", class: "fixturesFittings", description: "Shelving", cost: 1200, accumulatedDepreciation: 240 },
    ];
    const scenario = diyaGlToScenario({ ...book, fixedAssets: [...book.fixedAssets, ...added] }, lines, "se");

    expect(writerSkips(scenario)).toEqual([]);
    const schedule = cellWrites(scenario)["Fixedassets.xlsx"].Schedule;
    expect([schedule.C8, schedule.E8, schedule.F8, schedule.O8]).toEqual(["Yard", 40000, undefined, undefined]);
    expect([schedule.C14, schedule.E14, schedule.F14, schedule.O14]).toEqual(["Lathe", 5000, 400, 3000]);
    expect([schedule.C22, schedule.E22, schedule.F22]).toEqual(["Shelving", 1200, 240]);
  });

  it("refuses a tax written-down value on land, which claims no capital allowance", () => {
    const { book, lines } = bookAt(ADVANCED);
    const land = { assetID: "SE-FA-L", class: "landBuildings", description: "Yard", cost: 40000, taxWrittenDownValue: 40000 };
    expect(() => diyaGlToScenario({ ...book, fixedAssets: [...book.fixedAssets, land] }, lines, "se")).toThrow(
      /claims no capital allowance/,
    );
  });

  it("leaves out an asset brought forward past its own block", async () => {
    const spare = (index) => ({
      assetID: `SE-FA-M${index}`,
      class: "motorVehicles",
      description: `Spare van ${index}`,
      cost: 1000 + index,
      accumulatedDepreciation: 0,
    });
    const extra = [1, 2, 3].map(spare);
    const { skips, unmoved } = await savedWith(ADVANCED, ({ book, lines }) => ({
      book: { ...book, fixedAssets: [...book.fixedAssets, ...extra] },
      lines,
    }));

    // The motor block holds five: the van, the estate car and the hatchback
    // already brought forward and the first two spares, leaving the third
    // with no row.
    expect(skips).toHaveLength(1);
    expect(skips[0]).toMatchObject({ kind: "openingFixedAsset", code: "motor", amount: 1003 });
    expect(skips[0].why).toContain("motor block");
    expect(unmoved).not.toContain("Fixedassets.xlsx");
  }, 600000);

  it("leaves out a hire purchase agreement past the HPfinance rows", async () => {
    const agreement = {
      agreementID: "HP-2025-03",
      financeCompany: "Close Brothers Asset Finance",
      supplier: "Precision Tooling Supplies",
      amountFinanced: 4000,
      adminCharges: 50,
      totalInterest: 500,
      termMonths: 12,
      startDate: "2025-12-01",
    };
    const { skips, unmoved } = await savedWith(ADVANCED, ({ book, lines }) => ({
      book: { ...book, hpAgreements: [...book.hpAgreements, agreement] },
      lines,
    }));

    expect(skips).toHaveLength(1);
    expect(skips[0]).toMatchObject({ kind: "hpAgreement", date: "2025-12-01", code: "HP-2025-03", amount: 4000 });
    expect(unmoved).toHaveLength(9);
  }, 600000);

  // Two of the conditions never reach the writer from a book: the loader
  // refuses a bank line with no side of its own, and its Self Employed filter
  // drops a line on any account but the two the package keeps a workbook for.
  // Both still reach it from a scenario, which is what the generate path
  // hands the writer, so both are proved there.
  function scenarioWithBankEntry(entry) {
    const { book, lines } = bookAt(ADVANCED);
    const scenario = diyaGlToScenario(book, lines, "se");
    scenario.bank.apr = [...scenario.bank.apr, entry];
    return { scenario, untouched: diyaGlToScenario(book, lines, "se") };
  }

  it("leaves out a bank entry that is neither a receipt nor a payment", () => {
    const entry = { date: "2025-04-20", source: "Neither one thing", code: "CR", amount: 75, account: "current-account" };
    const { scenario, untouched } = scenarioWithBankEntry(entry);

    const skips = writerSkips(scenario);
    expect(skips).toHaveLength(1);
    expect(skips[0]).toMatchObject({ kind: "bank", date: "2025-04-20", code: "CR", amount: 75 });
    expect(cellWrites(scenario, 2025)["Bank.xlsx"]).toEqual(cellWrites(untouched, 2025)["Bank.xlsx"]);
  });

  it("leaves out a bank entry on an account with no workbook", () => {
    const entry = { date: "2025-04-21", source: "Somewhere else", code: "CR", direction: "out", amount: 250, account: "savings-account" };
    const { scenario, untouched } = scenarioWithBankEntry(entry);

    const skips = writerSkips(scenario);
    expect(skips).toHaveLength(1);
    expect(skips[0]).toMatchObject({ kind: "bank", date: "2025-04-21", code: "CR", amount: 250 });
    expect(skips[0].why).toContain("savings-account");
    const writes = cellWrites(scenario, 2025);
    const withoutIt = cellWrites(untouched, 2025);
    expect(writes["Bank.xlsx"]).toEqual(withoutIt["Bank.xlsx"]);
    expect(writes["Cash.xlsx"]).toEqual(withoutIt["Cash.xlsx"]);
  });

  it("names nothing on a book every workbook has room for", () => {
    const { book, lines } = bookAt(ADVANCED);
    expect(writerSkips(diyaGlToScenario(book, lines, "se"))).toEqual([]);
  });
});

describe("the package the writer saves", () => {
  let packageDir;
  let saved;

  beforeAll(async () => {
    const { book, lines } = bookAt(ADVANCED);
    saved = await savePackageZip(book, lines);
    packageDir = resolve(scratchDir("se-saved-package-"), DIR_NAME);
    mkdirSync(packageDir, { recursive: true });
    const files = await saveWorkbookFiles(book, lines);
    for (const file of files.files) writeFileSync(resolve(packageDir, file.name), Buffer.from(file.bytes));
  }, 600000);

  it("reads back as the book it was written from", async () => {
    const { book, lines } = bookAt(ADVANCED);
    const zipPath = resolve(scratchDir("se-saved-zip-"), saved.filename);
    writeFileSync(zipPath, Buffer.from(saved.zip));

    const reimported = await extractBookFromFile(zipPath, { product: "se" });

    expect(reimported.product).toBe("se");

    // The master data's VAT-straddling lines (diya-gl:vatPeriodEnd) go onto
    // Vat.xlsx's out-of-year entry sheets, which the exporter never reads
    // back -- roundtrip-unrepresentable.json's "lines" section declares that
    // block unrepresentable for se, the same declaration scoreDataHalves
    // reads. Every other line survives the round trip.
    const inventory = JSON.parse(readFileSync(resolve(ROOT, "app", "data", "roundtrip-unrepresentable.json"), "utf8"));
    const scope = unrepresentableScope("se", inventory);
    const representableLines = lines.filter((line) => !scope.lineBlocks.has(lineScopeBlock(line)));
    expect(reimported.lines.length, "no transaction line is dropped or duplicated, apart from the lines declared unrepresentable").toBe(
      representableLines.length,
    );

    const asPosted = (entries) => entries.map((line) => [line.sourceJournalID, line.postingDate, line.amount].join("|")).sort();
    expect(asPosted(reimported.lines)).toEqual(asPosted(representableLines));
    const asDay = (value) => new Date(value).toISOString().slice(0, 10);
    expect(asDay(reimported.book.documentInfo.periodCoveredEnd)).toBe(asDay(book.documentInfo.periodCoveredEnd));

    // The annual SA103F figures the book states by hand come back off the
    // SE Full and Business Details cells the writer put them on. TOML parses
    // an unquoted date as a Date instance; the exporter reads a cell's date
    // back as an ISO string -- both name the same day, so the SBA claims'
    // dates compare as days rather than by instance type.
    function dayNormalized(value) {
      if (value instanceof Date) return asDay(value);
      if (Array.isArray(value)) return value.map(dayNormalized);
      if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, dayNormalized(v)]));
      return value;
    }
    expect(dayNormalized(reimported.book.tax.selfEmployment.allowances)).toEqual(dayNormalized(book.tax.selfEmployment.allowances));
    expect(reimported.book.tax.selfEmployment.adjustments).toEqual(book.tax.selfEmployment.adjustments);
  }, 600000);

  it("puts each stated SA103F figure on the box the return prints for it", () => {
    const { book, lines } = bookAt(ADVANCED);
    const scenario = diyaGlToScenario(book, lines, "se");
    expect(scenario.disallowable.allowances).toBeUndefined();
    const hub = cellWrites(scenario, targetStartYearOf(book))["Financialaccounts.xlsx"];
    // Box 53 (structuredBuildingAllowance) leaves ANNUAL_ALLOWANCE_CELLS: the
    // Schedule's SBA block computes it now, so no stated cell carries it.
    expect(hub["SE Full"]).toEqual({ D152: 2500, D179: 350, D210: 90 });
    expect(hub["Business Details"].O50).toBe(640);

    const unstated = cellWrites({ ...scenario, annual_allowances: undefined, annual_adjustments: undefined }, targetStartYearOf(book));
    expect(unstated["Financialaccounts.xlsx"]["SE Full"]).toBeUndefined();
    expect(unstated["Financialaccounts.xlsx"]["Business Details"].O50).toBeUndefined();
  });

  it("agrees with the engine on every cell the writer filled", async () => {
    const { book, lines } = bookAt(ADVANCED);

    const reportBin = resolve(ROOT, "app/bin/report.js");
    const fromPackage = scratchDir("se-report-saved-");
    const fromBook = scratchDir("se-report-data-");
    execFileSync(NODE, [reportBin, "--package", "se", "--source-dir", packageDir, "--mode", "saved", "--output-dir", fromPackage], {
      cwd: ROOT,
      encoding: "utf8",
    });
    execFileSync(NODE, [reportBin, "--package", "se", "--data", ADVANCED, "--years", "se-2025-2026", "--output-dir", fromBook], {
      cwd: ROOT,
      encoding: "utf8",
    });

    // The cells the writer itself fills. Every other cell of a saved package
    // is a formula the spreadsheet app has yet to recalculate, so the two
    // reports are only comparable on the writer's own inputs.
    const writes = cellWrites(diyaGlToScenario(book, lines, "se"), targetStartYearOf(book));
    const writerInputs = new Set();
    for (const [file, sheets] of Object.entries(writes)) {
      for (const [sheet, cells] of Object.entries(sheets)) {
        for (const cell of Object.keys(cells)) writerInputs.add(`cell/${file}!${sheet}!${cell}`);
      }
    }

    const valuesIn = (dir) => JSON.parse(readFileSync(resolve(dir, "report.json"), "utf8")).values;
    const fromPackageValues = valuesIn(fromPackage).filter((value) => writerInputs.has(value.key));
    const byKey = new Map(valuesIn(fromBook).map((value) => [value.key, value.value]));

    expect(fromPackageValues.length).toBeGreaterThan(0);
    for (const value of fromPackageValues) {
      expect(byKey.has(value.key), `${value.key} is in the package's report and not the book's`).toBe(true);
      expect(value.value, `${value.key} differs between the saved package and the book`).toEqual(byKey.get(value.key));
    }
  }, 600000);
});
