// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// ltd-reconciliation-checks.test.js — Proves the Limited Company fixed asset,
// bank, monthly P&L, tax data and filed-document checks read live formula
// results rather than a fixture compared to itself. Each check is asserted to
// pass against a real recalculated package, then one cell's cached value is
// overwritten in a copy of that package via JSZip (the formula left in place)
// and the same check is asserted to fail, with the rest of the book untouched.
//
// Requires: LibreOffice installed (https://www.libreoffice.org/download/)

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { readFileSync, mkdtempSync, rmSync } from "fs";
import { resolve, dirname, join } from "path";
import { tmpdir } from "os";
import { fileURLToPath } from "url";
import JSZip from "jszip";
import { runMultiFileSpreadsheet, hasLibreOffice, buildSheetMap, readCellValue, loadSharedStrings } from "../lib/spreadsheet-runner.js";
import { generateSpreadsheet } from "../lib/generator.js";
import { loadScenario } from "../lib/scenario-loader.js";
import { calculateExpectedTax } from "../lib/tax/income-tax.js";
import { calculateCorporationTax } from "../lib/tax/corporation-tax.js";
import {
  cellWrites as ltdCellWrites,
  standardReads as ltdReads,
  multiFileOptions as ltdOptions,
  checkCompliance as ltdCheckCompliance,
  profitBridge as ltdProfitBridge,
  categoryNetting as ltdCategoryNetting,
} from "../products/ltd.js";
import { categoryNettingCheckName, PROFIT_BRIDGE_CHECK } from "../lib/report-generator.js";
import { parse as parseTOML } from "smol-toml";

const SKIP = !hasLibreOffice();
const describeCalc = SKIP ? describe.skip : describe;

const __dirname = dirname(fileURLToPath(import.meta.url));
const APP_DIR = resolve(__dirname, "..");
const LTD_DIR = resolve(APP_DIR, "templates", "ltd");
const DATA_DIR = resolve(APP_DIR, "data");
const FIXTURES_DIR = resolve(APP_DIR, "test", "fixtures");

const YEAR_END_MONTH = 3;

// Overwrites a cell's cached <v> content in place, leaving any <f> formula
// tag untouched — the way a stale or corrupted cached value would reach a
// reader that only ever sees the last-saved cell.
function corruptCellValue(xml, cellRef, newValue) {
  const pattern = new RegExp(`(<c r="${cellRef}"[^>]*>(?:(?!</c>).)*?<v>)([^<]*)(</v>)`, "s");
  if (!pattern.test(xml)) throw new Error(`corruptCellValue: cell ${cellRef} not found in sheet XML`);
  return xml.replace(pattern, (_match, pre, _old, post) => `${pre}${newValue}${post}`);
}

// Loads a recalculated package file via JSZip, overwrites one cell's cached
// value, round-trips the archive and reads the cell back — a real mutation of
// a copy of the workbook, not a string edit on the in-memory results.
async function readCorruptedCell(savedDir, fileName, sheetName, cellRef, newValue) {
  const zip = await JSZip.loadAsync(readFileSync(resolve(savedDir, fileName)));
  const sheetMap = await buildSheetMap(zip);
  const sheetPath = sheetMap.get(sheetName);
  if (!sheetPath) throw new Error(`readCorruptedCell: sheet ${sheetName} not found in ${fileName}`);
  const xml = await zip.file(sheetPath).async("string");
  zip.file(sheetPath, corruptCellValue(xml, cellRef, newValue));

  const corruptedBuffer = await zip.generateAsync({ type: "nodebuffer" });
  const reloadedZip = await JSZip.loadAsync(corruptedBuffer);
  const sharedStrings = await loadSharedStrings(reloadedZip);
  const reloadedXml = await reloadedZip.file(sheetPath).async("string");
  return readCellValue(reloadedXml, cellRef, sharedStrings);
}

// Puts a value into a cell the template leaves empty — the box carries no
// <v> to overwrite, so filling one is how a box that should be blank is made
// to read as filled.
function fillEmptyCell(xml, cellRef, newValue) {
  const pattern = new RegExp(`<c r="${cellRef}"([^>]*?)/>`, "s");
  if (!pattern.test(xml)) throw new Error(`fillEmptyCell: empty cell ${cellRef} not found in sheet XML`);
  return xml.replace(pattern, (_match, attrs) => `<c r="${cellRef}"${attrs}><v>${newValue}</v></c>`);
}

// The same round trip as readCorruptedCell, for a cell that starts out empty.
async function readFilledCell(savedDir, fileName, sheetName, cellRef, newValue) {
  const zip = await JSZip.loadAsync(readFileSync(resolve(savedDir, fileName)));
  const sheetMap = await buildSheetMap(zip);
  const sheetPath = sheetMap.get(sheetName);
  if (!sheetPath) throw new Error(`readFilledCell: sheet ${sheetName} not found in ${fileName}`);
  const xml = await zip.file(sheetPath).async("string");
  zip.file(sheetPath, fillEmptyCell(xml, cellRef, newValue));

  const corruptedBuffer = await zip.generateAsync({ type: "nodebuffer" });
  const reloadedZip = await JSZip.loadAsync(corruptedBuffer);
  const sharedStrings = await loadSharedStrings(reloadedZip);
  const reloadedXml = await reloadedZip.file(sheetPath).async("string");
  return readCellValue(reloadedXml, cellRef, sharedStrings);
}

function failureNames(checks) {
  return checks.filter((c) => !c.pass && c.severity !== "warning").map((c) => c.name);
}

describeCalc(
  "Limited Company: fixed assets, bank, monthly P&L and the filed documents",
  () => {
    let results;
    let checks;
    let taxData;
    let expected;
    let savedDir;
    let scenario;

    // Replays the compliance checks with one result cell replaced by the
    // value read back out of a corrupted copy of the package.
    function checksWithCorruptedCell(resultKey, cellRef, value) {
      const corrupted = { ...results, [resultKey]: { ...results[resultKey], [cellRef]: value } };
      return ltdCheckCompliance(corrupted, expected, taxData, calculateExpectedTax);
    }

    beforeAll(async () => {
      taxData = parseTOML(readFileSync(resolve(DATA_DIR, "ltd-2025.toml"), "utf8"));
      const productMeta = parseTOML(readFileSync(resolve(LTD_DIR, "meta.toml"), "utf8"));

      const fileBuffers = {};
      for (const templateFile of productMeta.template.files) {
        const templateBuffer = readFileSync(resolve(LTD_DIR, templateFile));
        const fileKey = templateFile.replace(".xlsx", "").replace(".docx", "").toLowerCase();
        const sheetsConfig = productMeta.sheets?.[fileKey];
        if (sheetsConfig && Object.keys(sheetsConfig).length > 0) {
          fileBuffers[templateFile] = await generateSpreadsheet(templateBuffer, taxData, sheetsConfig);
        } else {
          fileBuffers[templateFile] = templateBuffer;
        }
      }

      scenario = loadScenario(resolve(FIXTURES_DIR, "ltd-scenario-full.toml"));
      expected = { ...scenario, ...scenario.expected };

      savedDir = mkdtempSync(join(tmpdir(), "ltd-reconciliation-checks-"));
      results = await runMultiFileSpreadsheet(
        fileBuffers,
        ltdCellWrites(scenario, 2025, YEAR_END_MONTH),
        ltdReads(),
        "Financialaccounts.xlsx",
        { ...ltdOptions(YEAR_END_MONTH), saveRecalculatedTo: savedDir },
      );
      checks = ltdCheckCompliance(results, expected, taxData, calculateExpectedTax);
    }, 900000);

    afterAll(() => {
      if (savedDir) rmSync(savedDir, { recursive: true, force: true });
    });

    it("passes every check on the intact book", () => {
      expect(failureNames(checks)).toEqual([]);
    });

    it("leaves the whole-book audit check at zero", () => {
      expect(Math.abs(results.TrialBalance.EJ91)).toBeLessThanOrEqual(1);
    });

    it("puts the opening assets, the year's purchases and the disposal on the schedule", () => {
      const schedule = results["Fixedassets.xlsx!Schedule"];
      // Van and laptop brought forward, three purchases in the year.
      expect(schedule.E55).toBe(30000);
      expect(schedule.F55).toBe(9828);
      expect(schedule.E41).toBe(3000);
      expect(schedule.F41).toBe(270);
      expect(schedule.E110).toBe(52500);
      // The van sold: proceeds, original cost and depreciation to the date
      // of sale all come off the schedule.
      expect(schedule.V1).toBe(12500);
      expect(schedule.W1).toBe(30000);
      expect(schedule.X1).toBe(17328);
      expect(schedule.I1).toBeGreaterThan(0);
    });

    it("publishes those figures in the fixed asset note", () => {
      const notes = results.PubNotes;
      // Existing assets at the year start: the van (30,000) and the laptop
      // (3,000), plus the land & buildings opening asset (200,000).
      expect(notes.G8).toBe(233000);
      expect(notes.G9).toBe(52500);
      expect(notes.G10).toBe(30000);
      // Closing cost: existing (233,000) plus additions (52,500) less
      // disposals at cost (30,000) = 255,500.
      expect(notes.G11).toBe(255500);
      // Depreciation brought forward: the van (9,828) and the laptop (270),
      // plus the land & buildings opening asset's 40,000.
      expect(notes.G14).toBe(50098);
      expect(notes.G20).toBe(notes.G11 - notes.G17);
      expect(results.PubBalSht.F6).toBe(notes.G20);
    });

    it("reads a closing balance back from every bank workbook", () => {
      for (const fileName of ["Currentaccount.xlsx", "Savingaccount.xlsx", "Cashaccount.xlsx", "Creditcardaccount.xlsx"]) {
        const closing = results[`${fileName}!Mar`];
        expect(closing, fileName).toBeDefined();
        expect(typeof closing.A2, fileName).toBe("number");
      }
    });

    it("reads the register of members' nominal value, members and shares issued", () => {
      const register = results["Companysecretary.xlsx!RegisterofMembers"];
      expect(register).toBeDefined();
      expect(register.F1).toBe(1);
      expect(register.G1).toBe(100);
      expect([register.A3, register.A4, register.A5]).toEqual(["Carol Smith", "David Brown", "Emma Wilson"]);
      expect([register.G3, register.G4, register.G5]).toEqual([60, 25, 15]);
    });

    it("reads the injected rates back from the Admin sheet", () => {
      const admin = results.Admin;
      expect(admin.P6).toBe(19);
      expect(admin.M19).toBe(20);
      expect(admin.G18).toBe(0.33);
      expect(admin.F21).toBe(admin.B32);
      expect(results["PubP&L"].D3).toBe(admin.F21);
    });

    it("fails the note's charge for the year when PubNotes F15 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "PubNotes", "F15", 0);
      expect(value).toBe(0);
      const name = "Fixed asset note (motor): charge for the year = Schedule";
      const corrupted = checksWithCorruptedCell("PubNotes", "F15", value);
      expect(corrupted.find((c) => c.name === name).pass).toBe(false);
      // The class's own carried-forward identity is measured against the
      // charge, so zeroing it moves that row too.
      expect(failureNames(corrupted)).toEqual([name, "Fixed asset note (motor): depreciation carried forward"]);
    });

    it("fails the schedule tie when the Schedule's own depreciation total is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Fixedassets.xlsx", "Schedule", "I1", 0);
      expect(value).toBe(0);
      const name = "Fixed asset note: total charge for the year = Schedule";
      const corrupted = checksWithCorruptedCell("Fixedassets.xlsx!Schedule", "I1", value);
      expect(corrupted.find((c) => c.name === name).pass).toBe(false);
      expect(failureNames(corrupted)).toEqual([name]);
    });

    it("fails the Schedule's own closing NBV identity when Schedule!K1 is corrupted via JSZip", async () => {
      const real = results["Fixedassets.xlsx!Schedule"].K1;
      const value = await readCorruptedCell(savedDir, "Fixedassets.xlsx", "Schedule", "K1", real + 5000);
      const name = "Fixed assets: closing NBV = cost less disposals, less depreciation carried forward less depreciation on disposals";
      const corrupted = checksWithCorruptedCell("Fixedassets.xlsx!Schedule", "K1", value);
      expect(corrupted.find((c) => c.name === name).pass).toBe(false);
      // The deferred tax timing difference starts from the same closing NBV.
      expect(failureNames(corrupted)).toEqual([
        name,
        "CT: deferred tax timing difference = net book value less the assets claiming no allowances, less the pool",
      ]);
    });

    // The office premises claim no allowances: 200,000 less 40,000
    // depreciated, at a land rate of nil, leaves 160,000 out of the timing
    // difference. Corrupting AI1 back to nil, which counts the premises as a
    // timing difference, fails the land tie and the timing difference.
    it("fails the no-allowance tie and the timing difference when Schedule!AI1 is corrupted via JSZip", async () => {
      const name =
        "Schedule: net book value claiming no allowances = land and buildings carried forward plus leased assets without allowances";
      const intact = checks.find((c) => c.name === name);
      expect(intact.pass).toBe(true);
      expect(intact.expected).toBe(160000);
      const value = await readCorruptedCell(savedDir, "Fixedassets.xlsx", "Schedule", "AI1", 0);
      expect(value).toBe(0);
      const corrupted = checksWithCorruptedCell("Fixedassets.xlsx!Schedule", "AI1", value);
      expect(failureNames(corrupted)).toEqual([
        name,
        "CT: deferred tax timing difference = net book value less the assets claiming no allowances, less the pool",
      ]);
    });

    it("fails the closing NBV identity and the note/P&L disposal ties together when Schedule!W1 is corrupted via JSZip", async () => {
      const real = results["Fixedassets.xlsx!Schedule"].W1;
      const value = await readCorruptedCell(savedDir, "Fixedassets.xlsx", "Schedule", "W1", real + 5000);
      const name = "Fixed assets: closing NBV = cost less disposals, less depreciation carried forward less depreciation on disposals";
      const corrupted = checksWithCorruptedCell("Fixedassets.xlsx!Schedule", "W1", value);
      expect(corrupted.find((c) => c.name === name).pass).toBe(false);
      // W1 (the Schedule's own grand total for cost of the assets sold) also
      // feeds the fixed asset note's disposals-at-cost row and the P&L's
      // loss-on-disposal tie, so both move with it.
      expect(failureNames(corrupted)).toEqual(
        expect.arrayContaining([
          name,
          "Fixed asset note: total disposals at cost = Schedule",
          "P&L: loss on disposal = Schedule cost less depreciation less proceeds",
        ]),
      );
      expect(failureNames(corrupted)).toHaveLength(3);
    });

    it("reads both ledgers' fixed asset totals into the reconciliation and prints the reconcile verdict", () => {
      const fr = results["Fixedassets.xlsx!FAreconciliation"];
      // 63,000 of asset purchases and 15,000 of proceeds in the fixture, both
      // gross; the schedule and the ledgers carry them net of 20% VAT.
      expect(fr.E11).toBe(52500);
      expect(fr.E13).toBe(52500);
      expect(fr.E15).toBe(0);
      expect(fr.K11).toBe(12500);
      expect(fr.K13).toBe(12500);
      expect(fr.K15).toBe(0);
    });

    it("fails only the additions tie when the purchase ledger's total is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Fixedassets.xlsx", "FAreconciliation", "E13", 0);
      expect(value).toBe(0);
      const corrupted = checksWithCorruptedCell("Fixedassets.xlsx!FAreconciliation", "E13", value);
      expect(failureNames(corrupted)).toEqual(["Fixed assets: Schedule additions = Purchases.xlsx fixed asset total"]);
    });

    it("fails only the disposals tie when the sales ledger's total is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Fixedassets.xlsx", "FAreconciliation", "K13", 0);
      expect(value).toBe(0);
      const corrupted = checksWithCorruptedCell("Fixedassets.xlsx!FAreconciliation", "K13", value);
      expect(failureNames(corrupted)).toEqual(["Fixed assets: Schedule disposals = Sales.xlsx fixed asset sales total"]);
    });

    it("fails every check reading the schedule's own additions total when it is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Fixedassets.xlsx", "FAreconciliation", "E11", 0);
      expect(value).toBe(0);
      const corrupted = checksWithCorruptedCell("Fixedassets.xlsx!FAreconciliation", "E11", value);
      expect(failureNames(corrupted)).toEqual([
        "Fixed assets: Schedule additions = Purchases.xlsx fixed asset total",
        "Fixed assets: Schedule additions = fixed asset purchases net of VAT",
        "Category netting: Capitalised fixed asset spend (purchases fa) net reaches Fixedassets.xlsx!FAreconciliation!E11 with no residue",
      ]);
    });

    it("fails every check reading the schedule's own disposals total when it is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Fixedassets.xlsx", "FAreconciliation", "K11", 0);
      expect(value).toBe(0);
      const corrupted = checksWithCorruptedCell("Fixedassets.xlsx!FAreconciliation", "K11", value);
      expect(failureNames(corrupted)).toEqual([
        "Fixed assets: Schedule disposals = Sales.xlsx fixed asset sales total",
        "Fixed assets: Schedule disposal proceeds = fixed asset sales net of VAT",
        "Category netting: Fixed asset disposal proceeds (sales fs) net reaches Fixedassets.xlsx!FAreconciliation!K11 with no residue",
      ]);
    });

    it("fails the printed reconciliation when the difference cells are corrupted via JSZip", async () => {
      const purchasesDifference = await readCorruptedCell(savedDir, "Fixedassets.xlsx", "FAreconciliation", "E15", 5000);
      expect(purchasesDifference).toBe(5000);
      expect(failureNames(checksWithCorruptedCell("Fixedassets.xlsx!FAreconciliation", "E15", purchasesDifference))).toEqual([
        "Fixed assets: the purchases reconciliation reads nil",
      ]);

      const salesDifference = await readCorruptedCell(savedDir, "Fixedassets.xlsx", "FAreconciliation", "K15", 5000);
      expect(salesDifference).toBe(5000);
      expect(failureNames(checksWithCorruptedCell("Fixedassets.xlsx!FAreconciliation", "K15", salesDifference))).toEqual([
        "Fixed assets: the sales reconciliation reads nil",
      ]);
    });

    it("fails the balance sheet tie when PubBalSht F6 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "PubBalSht", "F6", 0);
      expect(value).toBe(0);
      const name = "Published balance sheet: fixed assets = fixed asset note net book value";
      const corrupted = checksWithCorruptedCell("PubBalSht", "F6", value);
      expect(corrupted.find((c) => c.name === name).pass).toBe(false);
      expect(failureNames(corrupted)).toEqual([name]);
    });

    it("publishes the year-end stock and only the debtors left uncollected", () => {
      expect(results.PubBalSht.E10).toBe(6000);
      expect(results.PubBalSht.E11).toBe(7540);
      expect(results.Stock.D6).toBe(10000);
      expect(results.Stock.AB30).toBe(6000);
      // 10,000 opening plus 5,450 of materials bought, less 3% of the 311,600
      // of net product A sales the stock sheet reckons those materials went
      // out inside, leaves 6,102 calculated against a count of 6,000.
      expect(results.Stock.D30).toBeCloseTo(6102, 6);
      expect(results.Stock.Z30).toBeCloseTo(-102, 6);
    });

    it("fails the published stock tie when PubBalSht E10 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "PubBalSht", "E10", 10000);
      expect(value).toBe(10000);
      const name = "Published balance sheet: stock = year-end stock";
      const corrupted = checksWithCorruptedCell("PubBalSht", "E10", value);
      expect(corrupted.find((c) => c.name === name).pass).toBe(false);
      expect(failureNames(corrupted)).toEqual([name]);
    });

    it("fails the published debtors tie when PubBalSht E11 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "PubBalSht", "E11", 237100);
      expect(value).toBe(237100);
      const name = "Published balance sheet: trade debtors = closing debtors";
      const corrupted = checksWithCorruptedCell("PubBalSht", "E11", value);
      expect(corrupted.find((c) => c.name === name).pass).toBe(false);
      // The listing and the ledger both name the same figure, so a corrupted
      // published line parts company with both of them.
      expect(failureNames(corrupted)).toEqual([
        name,
        "Published balance sheet: trade debtors = opening debtors plus invoices less customer receipts and the CIS suffered",
      ]);
    });

    it("fails the stock count and its loss adjustment when the Stock sheet's count is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "Stock", "AB30", 9000);
      expect(value).toBe(9000);
      const corrupted = checksWithCorruptedCell("Stock", "AB30", value);
      expect(failureNames(corrupted)).toEqual(["Stock: physical count at the year end", "Stock: loss adjustment = count - calculated"]);
    });

    it("fails the P&L depreciation tie when MnthP&L B40 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "MnthP&L", "B40", 0);
      expect(value).toBe(0);
      const name = "P&L: depreciation = fixed asset note charge for the year";
      const corrupted = checksWithCorruptedCell("MnthP&L", "B40", value);
      expect(corrupted.find((c) => c.name === name).pass).toBe(false);
      // Depreciation is one of the admin expense lines and the figure the
      // tax computation adds back, so both of those move with it.
      expect(failureNames(corrupted)).toEqual([
        "P&L: Admin lines sum = Total",
        name,
        "CT: depreciation add-back = P&L depreciation less that of leased assets without allowances",
      ]);
    });

    it("books Zeta Corp's 360 bad debt written off (TXN-0705) as a 300 expense on MnthP&L B34", () => {
      expect(expected.total_bad_debts_net).toBe(300);
      expect(results["MnthP&L"].B34).toBeCloseTo(300, 2);
      expect(checks.find((c) => c.name === "Bad Debts written off").pass).toBe(true);
    });

    it("fails the bad debts check when MnthP&L B34 carries the write-off as income via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "MnthP&L", "B34", -300);
      expect(value).toBe(-300);
      const corrupted = checksWithCorruptedCell("MnthP&L", "B34", value);
      // Bad debts is one of the admin expense lines, so their sum moves with
      // it, and the sales journal's "o" category nets to the same cell.
      expect(failureNames(corrupted)).toEqual([
        "P&L: Admin lines sum = Total",
        "Bad Debts written off",
        "Category netting: Bad Debts written off (sales o) net reaches MnthP&L!B34 negated with no residue",
      ]);
    });

    it("fails the bank tie when the current account closing balance is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Currentaccount.xlsx", "Mar", "A2", 0);
      expect(value).toBe(0);
      const name = "Currentaccount.xlsx: closing balance = opening + receipts - payments";
      const corrupted = checksWithCorruptedCell("Currentaccount.xlsx!Mar", "A2", value);
      expect(corrupted.find((c) => c.name === name).pass).toBe(false);
      expect(failureNames(corrupted)).toEqual([name]);
    });

    // ── Trial Balance bank echoes and the published cash-at-bank aggregate.
    // TrialBalance!EJ22-EJ25 echo each workbook's closing balance across the
    // cross-file link, and PubBalSht!E12 reproduces the sheet's own formula:
    // IF(SUM(EJ22:EJ24)>0, SUM(EJ22:EJ24), 0)+EJ25+EJ26 -- the credit card
    // balance (EJ24) summed straight in with the other two statement accounts.

    it("reads a non-zero Trial Balance echo for every bank workbook, and a non-zero published cash-at-bank total", () => {
      const tb = results.TrialBalance;
      expect(tb.EJ22).not.toBe(0); // Currentaccount.xlsx
      expect(tb.EJ23).not.toBe(0); // Savingaccount.xlsx
      expect(tb.EJ24).not.toBe(0); // Creditcardaccount.xlsx
      expect(tb.EJ25).not.toBe(0); // Cashaccount.xlsx
      expect(results.PubBalSht.E12).not.toBe(0);
    });

    it("fails the Trial Balance echo (and, downstream, the published cash-at-bank aggregate) when EJ22 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "TrialBalance", "EJ22", 0);
      expect(value).toBe(0);
      const echoName = "Trial Balance: Currentaccount.xlsx closing balance echo (EJ22)";
      const aggregateName = "Published balance sheet: cash at bank = Trial Balance bank account aggregate";
      const corrupted = checksWithCorruptedCell("TrialBalance", "EJ22", value);
      expect(corrupted.find((c) => c.name === echoName).pass).toBe(false);
      expect(corrupted.find((c) => c.name === aggregateName).pass).toBe(false);
      expect(failureNames(corrupted)).toEqual([echoName, aggregateName]);
    });

    it("fails only the published cash-at-bank aggregate when PubBalSht E12 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "PubBalSht", "E12", 0);
      expect(value).toBe(0);
      const name = "Published balance sheet: cash at bank = Trial Balance bank account aggregate";
      const corrupted = checksWithCorruptedCell("PubBalSht", "E12", value);
      expect(corrupted.find((c) => c.name === name).pass).toBe(false);
      expect(failureNames(corrupted)).toEqual([name]);
    });

    it("fails the register tie and the report's share line when RegisterofMembers G1 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Companysecretary.xlsx", "RegisterofMembers", "G1", 0);
      expect(value).toBe(0);
      const corrupted = checksWithCorruptedCell("Companysecretary.xlsx!RegisterofMembers", "G1", value);
      expect(failureNames(corrupted)).toEqual([
        "RegisterofMembers: nominal value x shares issued = PubBalSht share capital",
        "Directors' report: ordinary shares issued = register of members total",
      ]);
    });

    it("fails one month's tie when a single MnthP&L month cell is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "MnthP&L", "G21", 0);
      expect(value).toBe(0);
      const name = 'P&L Aug G21 = Purchases.xlsx "r" net';
      const corrupted = checksWithCorruptedCell("MnthP&L", "G21", value);
      expect(corrupted.find((c) => c.name === name).pass).toBe(false);
      // That month's expense columns are also totalled against the leaf
      // workbook's own row 1, so both ties over the cell move together.
      expect(failureNames(corrupted)).toEqual([
        name,
        "P&L Aug expense lines = Purchases.xlsx Aug net less materials, wages and asset purchases",
      ]);
    });

    it("fails the leaf month tie when a Sales month total is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Sales.xlsx", "Apr", "H1", 0);
      expect(value).toBe(0);
      const name = "P&L Apr turnover = Sales.xlsx Apr net less bad debts and asset sales";
      const corrupted = checksWithCorruptedCell("Sales.xlsx!Apr", "H1", value);
      expect(corrupted.find((c) => c.name === name).pass).toBe(false);
      // April's own row on the VAT interface is measured against the same
      // leaf total, so it moves with it.
      expect(failureNames(corrupted)).toEqual(["Vatinterface D6: Apr sales net = Sales.xlsx Apr", name]);
    });

    it("carries the tax year's mileage rate on every month of the expenses claim form", () => {
      for (let month = 1; month <= 12; month++) {
        const sheet = `Month ${String(month).padStart(2, "0")}`;
        expect(results[`expensesform.xlsx!${sheet}`], sheet).toBeDefined();
        expect(results[`expensesform.xlsx!${sheet}`].C30, sheet).toBeCloseTo(taxData.mileage.higher_rate_pence, 6);
      }
    });

    it("fails one month of the expenses claim form when its mileage rate is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "expensesform.xlsx", "Month 05", "C30", 0.4);
      expect(value).toBe(0.4);
      const corrupted = checksWithCorruptedCell("expensesform.xlsx!Month 05", "C30", value);
      expect(failureNames(corrupted)).toEqual(["Expenses form Month 05: mileage rate = tax data"]);
    });

    it("fails the tax data echo when the Admin VAT rate is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "Admin", "M19", 17.5);
      expect(value).toBe(17.5);
      const name = "Admin M19: standard VAT rate";
      const corrupted = checksWithCorruptedCell("Admin", "M19", value);
      expect(corrupted.find((c) => c.name === name).pass).toBe(false);
      expect(failureNames(corrupted)).toEqual([name]);
    });

    it("fails the CT600 turnover box when it is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "CT600", "AK66", 0);
      expect(value).toBe(0);
      const name = "CT600: turnover = published P&L turnover";
      const corrupted = checksWithCorruptedCell("CT600", "AK66", value);
      expect(corrupted.find((c) => c.name === name).pass).toBe(false);
      expect(failureNames(corrupted)).toEqual([name]);
    });

    it("fails the tax add-back when the corporation tax depreciation line is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "CorporationTax", "I8", 0);
      expect(value).toBe(0);
      const name = "CT: depreciation add-back = P&L depreciation less that of leased assets without allowances";
      const corrupted = checksWithCorruptedCell("CorporationTax", "I8", value);
      expect(corrupted.find((c) => c.name === name).pass).toBe(false);
      expect(failureNames(corrupted)).toEqual([name, "CT: add-backs = depreciation + goodwill + entertainment", PROFIT_BRIDGE_CHECK]);
    });

    it("fails the entertainment add-back when CorporationTax I9 is corrupted via JSZip", async () => {
      // The fixture's one client dinner: 350 gross, 291.67 net, coded "e".
      expect(results.CorporationTax.I9).toBeCloseTo(291.67, 2);
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "CorporationTax", "I9", 0);
      expect(value).toBe(0);
      const name = 'CT: entertainment add-back = Purchases.xlsx "e" net';
      const corrupted = checksWithCorruptedCell("CorporationTax", "I9", value);
      expect(corrupted.find((c) => c.name === name).pass).toBe(false);
      expect(failureNames(corrupted)).toEqual([name, "CT: add-backs = depreciation + goodwill + entertainment", PROFIT_BRIDGE_CHECK]);
    });

    it("fails the trial balance's entertainment row when TrialBalance EJ90 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "TrialBalance", "EJ90", 0);
      expect(value).toBe(0);
      const name = 'Trial balance: business entertainment = Purchases.xlsx "e" net';
      const corrupted = checksWithCorruptedCell("TrialBalance", "EJ90", value);
      expect(corrupted.find((c) => c.name === name).pass).toBe(false);
      expect(failureNames(corrupted)).toEqual([name]);
    });

    it("fails August's advertising and entertainment tie when MnthP&L G27 drops the dinner via JSZip", async () => {
      const real = results["MnthP&L"].G27;
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "MnthP&L", "G27", real - results.CorporationTax.I9);
      expect(value).toBeCloseTo(real - 291.67, 2);
      const name = 'P&L Aug G27 = Purchases.xlsx "a" and "e" net';
      const corrupted = checksWithCorruptedCell("MnthP&L", "G27", value);
      expect(corrupted.find((c) => c.name === name).pass).toBe(false);
      expect(failureNames(corrupted)).toEqual([
        name,
        "P&L Aug expense lines = Purchases.xlsx Aug net less materials, wages and asset purchases",
      ]);
    });

    it("carries the schedule's per-asset capital allowance rows into the tax computation", () => {
      const schedule = results["Fixedassets.xlsx!Schedule"];
      const corporationTax = results.CorporationTax;
      // The five purchases claim the annual investment allowance in full;
      // the van brought forward is sold in the year, so it claims no writing
      // down allowance and its pool of 24,000 less the 12,500 proceeds is a
      // balancing allowance of 11,500.
      expect(schedule.Q1).toBe(52500);
      expect(schedule.R1).toBe(0);
      expect(schedule.Y1).toBe(11500);
      expect(corporationTax.I15).toBe(52500);
      expect(corporationTax.I17).toBe(0);
      expect(corporationTax.I18).toBe(11500);
      expect(corporationTax.K20).toBe(64000);
    });

    it("fails the investment allowance tie when the Schedule total is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Fixedassets.xlsx", "Schedule", "Q1", 0);
      expect(value).toBe(0);
      const name = "CT: annual investment allowance = Schedule annual investment allowance";
      const corrupted = checksWithCorruptedCell("Fixedassets.xlsx!Schedule", "Q1", value);
      expect(corrupted.find((c) => c.name === name).pass).toBe(false);
      expect(failureNames(corrupted)).toEqual([name]);
    });

    // ── Payroll: WagesInterface, the PAYE/NI creditor, Payslips!Payment,
    // and the P&L wages route (item 4) ──

    it("WagesInterface Apr splits the payroll fixture's own totals between employees and directors", () => {
      const wi = results.WagesInterface;
      expect(wi.C4).toBe(5700); // Alice 3500 + Bob 2200
      expect(wi.H4).toBeCloseTo(570, 5); // 382.5 + 187.5
      expect(wi.C17).toBe(1048); // Carol, the director
      expect(wi.H17).toBeCloseTo(7.2, 5);
    });

    it("fails the gross pay tie when WagesInterface C4 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "WagesInterface", "C4", 0);
      expect(value).toBe(0);
      const name = "WagesInterface employees Apr C4 gross pay";
      const corrupted = checksWithCorruptedCell("WagesInterface", "C4", value);
      expect(corrupted.find((c) => c.name === name).pass).toBe(false);
      expect(failureNames(corrupted)).toEqual([name]);
    });

    it("fails the directors' gross pay tie when WagesInterface C17 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "WagesInterface", "C17", 0);
      expect(value).toBe(0);
      const name = "WagesInterface directors Apr C17 gross pay";
      const corrupted = checksWithCorruptedCell("WagesInterface", "C17", value);
      expect(corrupted.find((c) => c.name === name).pass).toBe(false);
      expect(failureNames(corrupted)).toEqual([name]);
    });

    // The van is sold in the year, so the schedule claims no writing down
    // allowance; 4,320 is what a claim in the year of sale would put there.
    it("fails the writing down allowance tie when the Schedule total is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Fixedassets.xlsx", "Schedule", "R1", 4320);
      expect(value).toBe(4320);
      const name = "CT: writing down allowances = Schedule writing down allowances";
      const corrupted = checksWithCorruptedCell("Fixedassets.xlsx!Schedule", "R1", value);
      expect(corrupted.find((c) => c.name === name).pass).toBe(false);
      expect(failureNames(corrupted)).toEqual([name]);
    });

    it("fails the employer NI tie when WagesInterface H4 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "WagesInterface", "H4", 0);
      expect(value).toBe(0);
      const name = "WagesInterface employees Apr H4 employer NI";
      const corrupted = checksWithCorruptedCell("WagesInterface", "H4", value);
      expect(corrupted.find((c) => c.name === name).pass).toBe(false);
      expect(failureNames(corrupted)).toEqual([name]);
    });

    it("fails the balancing allowance tie when the Schedule disposal total is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Fixedassets.xlsx", "Schedule", "Y1", 0);
      expect(value).toBe(0);
      const name = "CT: balancing allowance on disposals = Schedule balancing allowance less balancing charge";
      const corrupted = checksWithCorruptedCell("Fixedassets.xlsx!Schedule", "Y1", value);
      expect(corrupted.find((c) => c.name === name).pass).toBe(false);
      expect(failureNames(corrupted)).toEqual([name]);
    });

    it("fails the PAYE/NI creditor tie when TrialBalance L34 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "TrialBalance", "L34", 0);
      expect(value).toBe(0);
      const name = "Trial Balance: PAYE/NI creditor first-month movement (L34) = that month's payroll tax due";
      const corrupted = checksWithCorruptedCell("TrialBalance", "L34", value);
      expect(corrupted.find((c) => c.name === name).pass).toBe(false);
      expect(failureNames(corrupted)).toEqual([name]);
    });

    it("fails the capital allowance total and the profit below it when CorporationTax K20 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "CorporationTax", "K20", 0);
      expect(value).toBe(0);
      const corrupted = checksWithCorruptedCell("CorporationTax", "K20", value);
      expect(failureNames(corrupted)).toEqual([
        "CT: capital allowances = the allowance lines",
        "CT: profit after capital allowances",
        "CT: chargeable profit = operating profit + add-backs - capital allowances + interest - losses",
        PROFIT_BRIDGE_CHECK,
      ]);
    });

    it("fails the schedule's opening balance verdict when it is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Fixedassets.xlsx", "Schedule", "B55", "Check Opening Balance Sheet figures agree");
      expect(value).toBe("Check Opening Balance Sheet figures agree");
      const name = "Fixed asset schedule (motor): opening cost and depreciation agree with the opening balance sheet";
      const corrupted = checksWithCorruptedCell("Fixedassets.xlsx!Schedule", "B55", value);
      expect(corrupted.find((c) => c.name === name).pass).toBe(false);
      expect(failureNames(corrupted)).toEqual([name]);
    });

    // The van's opening tax value is 24,000 and it is sold in the year for
    // 12,500 net: the proceeds come off the pool before any WDA, so the year
    // claims no WDA, an 11,500 balancing allowance, and the pool ends.
    // Corrupting a cell back to the figure a WDA claimed in the year of sale
    // would give (4,320 WDA, a 19,680 pool, a 7,180 balancing allowance)
    // proves these checks catch that double claim. The pool and
    // balancing-allowance checks read S50/Y50 directly rather than deriving
    // them from R50, so each corruption flips only the checks on its own cell
    // and the WDA-plus-balancing identity.
    it("fails the motor vehicle WDA checks when Schedule!R50 is corrupted via JSZip", async () => {
      const intactWda = checks.find(
        (c) => c.name === "Schedule: motor vehicle WDA = opening tax value x the year's WDA rate, nil in the year of sale",
      );
      expect(intactWda.pass).toBe(true);
      expect(intactWda.expected).toBe(0);

      const value = await readCorruptedCell(savedDir, "Fixedassets.xlsx", "Schedule", "R50", 4320);
      expect(value).toBe(4320);
      const corrupted = checksWithCorruptedCell("Fixedassets.xlsx!Schedule", "R50", value);
      expect(failureNames(corrupted)).toEqual([
        "Schedule: motor vehicle WDA = opening tax value x the year's WDA rate, nil in the year of sale",
        "Schedule: motor vehicle WDA + balancing allowance = opening tax value less disposal proceeds",
      ]);
    });

    it("fails the motor vehicle pool and balancing allowance checks when Schedule!S50/Y50 are corrupted via JSZip", async () => {
      const intactPool = checks.find(
        (c) => c.name === "Schedule: motor vehicle pool carried forward = opening tax value less WDA, nil once sold",
      );
      const intactBalancing = checks.find(
        (c) => c.name === "Schedule: motor vehicle balancing allowance = opening tax value less disposal proceeds",
      );
      expect(intactPool.pass).toBe(true);
      expect(intactPool.expected).toBe(0);
      expect(intactBalancing.pass).toBe(true);
      expect(intactBalancing.expected).toBe(11500);

      const sValue = await readCorruptedCell(savedDir, "Fixedassets.xlsx", "Schedule", "S50", 19680);
      expect(sValue).toBe(19680);
      const corruptedS = checksWithCorruptedCell("Fixedassets.xlsx!Schedule", "S50", sValue);
      expect(failureNames(corruptedS)).toEqual([
        "Schedule: motor vehicle pool carried forward = opening tax value less WDA, nil once sold",
      ]);

      const yValue = await readCorruptedCell(savedDir, "Fixedassets.xlsx", "Schedule", "Y50", 7180);
      expect(yValue).toBe(7180);
      const corruptedY = checksWithCorruptedCell("Fixedassets.xlsx!Schedule", "Y50", yValue);
      expect(failureNames(corruptedY)).toEqual([
        "Schedule: motor vehicle balancing allowance = opening tax value less disposal proceeds",
        "Schedule: motor vehicle WDA + balancing allowance = opening tax value less disposal proceeds",
      ]);
    });

    it("fails the total-payable tie when Payslips!Payment I4 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Payslips.xlsx", "Payment", "I4", 0);
      expect(value).toBe(0);
      // The row's total is tied twice over: to the payroll the scenario
      // recorded for the month, and to the month tab the row reads it through.
      const names = ["Payslips!Payment Apr I4 total amount payable", "Payslips!Payment I4 total payable is the Apr tab's own"];
      const corrupted = checksWithCorruptedCell("Payslips.xlsx!Payment", "I4", value);
      for (const name of names) expect(corrupted.find((c) => c.name === name).pass, name).toBe(false);
      expect(failureNames(corrupted).sort()).toEqual([...names].sort());
    });

    it("fails the P&L PAYE-wages route when MnthP&L B18 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "MnthP&L", "B18", 0);
      expect(value).toBe(0);
      const name = "MnthP&L: PAYE Wages + Non-PAYE Employee (B18) = employees' gross pay + Purchases w-coded net";
      const corrupted = checksWithCorruptedCell("MnthP&L", "B18", value);
      expect(corrupted.find((c) => c.name === name).pass).toBe(false);
      // B18 also feeds the admin-lines-sum-to-total identity and the netting
      // row for casual-worker purchases, so both fail alongside the
      // payroll-route check being proven here.
      const corruptedResults = { ...results, "MnthP&L": { ...results["MnthP&L"], B18: value } };
      const wagesNetting = ltdCategoryNetting(corruptedResults, expected).rows.find((row) => row.code === "purchases w");
      expect(failureNames(corrupted)).toEqual(["P&L: Admin lines sum = Total", name, categoryNettingCheckName(wagesNetting)]);
    });

    it("fails the VAT rate read when a Sales month's rate cell is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Sales.xlsx", "Jul", "G2", 0);
      expect(value).toBe(0);
      const name = "Sales.xlsx Jul: VAT rate charged (G2)";
      const corrupted = checksWithCorruptedCell("Sales.xlsx!Jul", "G2", value);
      expect(corrupted.find((c) => c.name === name).pass).toBe(false);
      expect(failureNames(corrupted)).toEqual([name]);
    });

    it("fails the VAT rate read when a Purchases month's rate cell is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Purchases.xlsx", "Jul", "G2", 5);
      expect(value).toBe(5);
      const name = "Purchases.xlsx Jul: VAT rate charged (G2)";
      const corrupted = checksWithCorruptedCell("Purchases.xlsx!Jul", "G2", value);
      expect(corrupted.find((c) => c.name === name).pass).toBe(false);
      expect(failureNames(corrupted)).toEqual([name]);
    });

    it("fails the year's output VAT against the sales journal when a Sales month's VAT total is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Sales.xlsx", "Jul", "G1", 0);
      expect(value).toBe(0);
      const name = "VAT: annual output VAT = the sales journal at the book's rate";
      const corrupted = checksWithCorruptedCell("Sales.xlsx!Jul", "G1", value);
      expect(corrupted.find((c) => c.name === name).pass).toBe(false);
      // The same cell is the month's own interface tie and part of the
      // quarter sum, so both move with it.
      expect(failureNames(corrupted)).toEqual(["VAT: Q1-Q4 box 1 = Sales VAT", name, "Vatinterface F9: Jul output VAT = Sales.xlsx Jul"]);
    });

    it("fails the year's input VAT against the purchase journal when a Purchases month's VAT total is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Purchases.xlsx", "Jul", "G1", 0);
      expect(value).toBe(0);
      const name = "VAT: annual input VAT = the purchase journal at the book's rate";
      const corrupted = checksWithCorruptedCell("Purchases.xlsx!Jul", "G1", value);
      expect(corrupted.find((c) => c.name === name).pass).toBe(false);
      expect(failureNames(corrupted)).toEqual([
        "VAT: Q1-Q4 box 4 = Purchases VAT",
        name,
        "Vatinterface J9: Jul input VAT = Purchases.xlsx Jul",
      ]);
    });

    it("fails the CT600 trading profits box when it is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "CT600", "Z70", 1);
      expect(value).toBe(1);
      const name = "CT600: trading profits = CT profit after capital allowances";
      const corrupted = checksWithCorruptedCell("CT600", "Z70", value);
      expect(corrupted.find((c) => c.name === name).pass).toBe(false);
      // The box is also one side of the form's own net-trading-profits sum.
      expect(failureNames(corrupted)).toEqual([name, "CT600: net trading profits = trading profits - losses brought forward"]);
    });

    // ── The corporation tax charge and what the CT600 files of it ──

    it("charges the whole chargeable profit in the one financial year the period falls in", () => {
      const ct = results.CorporationTax;
      const admin = results.Admin;
      // A 31 March year end runs 1 April to 31 March, which is one UK
      // financial year, so row 33 takes the whole period and row 34 is empty.
      expect(ct.A33).toBe(365);
      expect(ct.A34).toBe(0);
      expect(ct.A35).toBe(365);
      expect(ct.A35).toBe(admin.F21 - admin.B9 + 1);
      expect(ct.F33).toBeCloseTo(ct.K28, 6);
      expect(ct.F34).toBe(0);
      expect(ct.I33 + ct.I34).toBeCloseTo(ct.K35, 2);
    });

    it("names the accounting period on the working sheet and on the return", () => {
      const admin = results.Admin;
      expect(results.CorporationTax.E5).toBe(admin.B9);
      expect(results.CorporationTax.H5).toBe(admin.F21);
      expect(results.CT600.B33).toBe(admin.B9);
      expect(results.CT600.M33).toBe(admin.F21);
    });

    it("charges the main rate less marginal relief on a profit inside the relief band", () => {
      const ct = results.CorporationTax;
      // The year file carries the rates; the franked investment income is a
      // fact about this company, so it comes from the scenario. Passing it
      // keeps the independent computation on the same footing as the sheet
      // instead of comparing a relief that saw the income with one that did
      // not.
      const statutory = calculateCorporationTax(ct.K28, {
        ...taxData.corporation_tax,
        franked_investment_income: scenario.business.franked_investment_income,
      }).corporationTax;
      // The profit sits between the £50,000 and £250,000 limits, so the
      // charge is the main rate on the whole profit less the relief that
      // tapers it back towards the small profits rate. The fixture also
      // receives franked investment income, so the relief is tested against
      // augmented profits: (U - A) x N/A x F, where A is the augmented
      // profits and N the taxable total profits. With no such income the
      // ratio is 1 and this is the plain (U - N) x F.
      const augmented = ct.K30;
      expect(augmented).toBeCloseTo(ct.K28 + ct.K29, 6);
      expect(ct.K29).toBeGreaterThan(0);
      expect(ct.K28).toBeGreaterThan(taxData.corporation_tax.small_profits_limit);
      expect(ct.K28).toBeLessThan(taxData.corporation_tax.main_rate_limit);
      expect(ct.G33).toBe(25);
      expect(ct.J33).toBeCloseTo(ct.K28 * 0.25, 6);
      expect(ct.L33).toBeCloseTo((250000 - augmented) * (ct.K28 / augmented) * 0.015, 6);
      expect(ct.K35).toBe(Math.round(statutory * 100) / 100);
      expect(statutory).toBeCloseTo(ct.K28 * 0.25 - (250000 - augmented) * (ct.K28 / augmented) * 0.015, 6);
      expect(ct.K35).toBe(29583.76);
    });

    it("files the gross tax in box 63, the relief in box 64 and the charge in box 65", () => {
      const ct = results.CorporationTax;
      const ct600 = results.CT600;
      expect(ct.I34).toBe(0);
      expect(ct600.AJ126).toBeCloseTo(ct.J33, 6);
      expect(ct600.AJ128).toBeCloseTo(0, 6);
      expect(ct600.AJ131).toBeCloseTo(30954.975416667, 4);
      expect(ct600.Y133).toBeCloseTo(1371.215928627, 4);
      expect(ct600.Y135).toBeCloseTo(ct.K35, 6);
      expect(ct600.AJ145).toBeCloseTo(ct.K35, 6);
      // The period lies in one financial year, so the second row is blank
      // rather than filed as a nil year.
      expect(ct600.C128).toBe("");
      expect(ct600.N128).toBe("");
    });

    it("fails the second tax row and the charge above it when CorporationTax I34 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "CorporationTax", "I34", 5000);
      expect(value).toBe(5000);
      const corrupted = checksWithCorruptedCell("CorporationTax", "I34", value);
      expect(failureNames(corrupted)).toEqual([
        "CT: second tax row tax = its gross tax less its marginal relief",
        "CT: charge for the year = the two tax rows",
      ]);
    });

    it("fails the first tax row and the box that files it when CorporationTax I33 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "CorporationTax", "I33", 0);
      expect(value).toBe(0);
      const corrupted = checksWithCorruptedCell("CorporationTax", "I33", value);
      expect(failureNames(corrupted)).toEqual([
        "CT: first tax row tax = its gross tax less its marginal relief",
        "CT: charge for the year = the two tax rows",
      ]);
    });

    it("fails the box that files the gross tax when CT600 AJ126 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "CT600", "AJ126", 0);
      expect(value).toBe(0);
      const corrupted = checksWithCorruptedCell("CT600", "AJ126", value);
      expect(failureNames(corrupted)).toEqual(["CT600: corporation tax = first tax row gross tax", "CT600: tax payable = tax chargeable"]);
    });

    it("fails the second financial year box when CT600 AJ128 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "CT600", "AJ128", 5000);
      expect(value).toBe(5000);
      const corrupted = checksWithCorruptedCell("CT600", "AJ128", value);
      expect(failureNames(corrupted)).toEqual([
        "CT600: second financial year tax = second tax row gross tax",
        "CT600: tax payable = tax chargeable",
      ]);
    });

    it("fails the relief box when CT600 Y133 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "CT600", "Y133", 0);
      expect(value).toBe(0);
      const corrupted = checksWithCorruptedCell("CT600", "Y133", value);
      expect(failureNames(corrupted)).toEqual(["CT600: marginal rate relief = the working sheet's relief"]);
    });

    it("fails the box the company pays from when CT600 Y135 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "CT600", "Y135", 0);
      expect(value).toBe(0);
      const corrupted = checksWithCorruptedCell("CT600", "Y135", value);
      expect(failureNames(corrupted)).toEqual([
        "CT600: tax net of marginal relief = the working sheet's charge",
        "CT600: corporation tax chargeable = tax net of marginal relief",
        "CT600: underlying rate of corporation tax = the tax it bears over the profits chargeable",
      ]);
    });

    it("fails the first row's share of the profit when CorporationTax F33 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "CorporationTax", "F33", 0);
      expect(value).toBe(0);
      const corrupted = checksWithCorruptedCell("CorporationTax", "F33", value);
      expect(failureNames(corrupted)).toEqual([
        "CT600: amount of profit = first tax row profit",
        "CT: first tax row profit = chargeable profit by its share of those days",
        "CT: first tax row gross tax = its profit at its rate",
        "CT: first tax row marginal relief = its share of the augmented profits against its share of the limits",
      ]);
    });

    it("fails the relief and the tax under it when CorporationTax L33 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "CorporationTax", "L33", 0);
      expect(value).toBe(0);
      const corrupted = checksWithCorruptedCell("CorporationTax", "L33", value);
      expect(failureNames(corrupted)).toEqual([
        "CT600: marginal rate relief = the working sheet's relief",
        "CT: first tax row tax = its gross tax less its marginal relief",
        "CT: first tax row marginal relief = its share of the augmented profits against its share of the limits",
      ]);
    });

    it("fails the gross tax and the tax under it when CorporationTax J33 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "CorporationTax", "J33", 0);
      expect(value).toBe(0);
      const corrupted = checksWithCorruptedCell("CorporationTax", "J33", value);
      expect(failureNames(corrupted)).toEqual([
        "CT600: corporation tax = first tax row gross tax",
        "CT: first tax row gross tax = its profit at its rate",
        "CT: first tax row tax = its gross tax less its marginal relief",
      ]);
    });

    it("fails the rate the profit is charged at when the first tax row's main rate is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "Admin", "R6", 19);
      expect(value).toBe(19);
      const corrupted = checksWithCorruptedCell("Admin", "R6", value);
      expect(failureNames(corrupted)).toEqual([
        "CT: first tax row rate = the rate its share of the augmented profits falls in",
        "CT: first tax row main rate = what its own financial year charged",
      ]);
    });

    it("fails the relief when the first tax row's relief fraction is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "Admin", "S6", 0.03);
      expect(value).toBe(0.03);
      const corrupted = checksWithCorruptedCell("Admin", "S6", value);
      expect(failureNames(corrupted)).toEqual([
        "CT: first tax row marginal relief = its share of the augmented profits against its share of the limits",
        "CT: first tax row marginal relief fraction = what its own financial year charged",
      ]);
    });

    it("fails the relief limits when the first tax row's upper limit is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "Admin", "U6", 300000);
      expect(value).toBe(300000);
      const corrupted = checksWithCorruptedCell("Admin", "U6", value);
      expect(failureNames(corrupted)).toEqual([
        "CT: first tax row marginal relief = its share of the augmented profits against its share of the limits",
        "CT: first tax row marginal relief upper limit = what its own financial year charged",
      ]);
    });

    it("fails the days the charge is spread over when CorporationTax A34 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "CorporationTax", "A34", 300);
      expect(value).toBe(300);
      const corrupted = checksWithCorruptedCell("CorporationTax", "A34", value);
      // A second row with days in it makes the form's own second financial
      // year row due, and the boxes the template leaves blank are then wrong.
      expect(failureNames(corrupted)).toEqual([
        "CT600: second financial year = second tax row financial year",
        "CT600: second financial year rate = second tax row rate",
        "CT: the two tax rows together span the days the charge is spread over",
        "CT: second tax row profit = chargeable profit by its share of those days",
        "CT: second tax row rate = the rate its share of the augmented profits falls in",
        "CT: charge for the year = the statutory computation with marginal relief",
      ]);
    });

    it("fails the period span when CorporationTax A35 is corrupted back to two years via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "CorporationTax", "A35", 730);
      expect(value).toBe(730);
      const corrupted = checksWithCorruptedCell("CorporationTax", "A35", value);
      expect(failureNames(corrupted)).toEqual([
        "CT: the two tax rows span the accounting period",
        "CT: the two tax rows together span the days the charge is spread over",
        "CT: first tax row profit = chargeable profit by its share of those days",
        "CT: charge for the year = the statutory computation with marginal relief",
      ]);
    });

    it("fails the working sheet heading when CorporationTax H5 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "CorporationTax", "H5", 46477);
      expect(value).toBe(46477);
      const corrupted = checksWithCorruptedCell("CorporationTax", "H5", value);
      expect(failureNames(corrupted)).toEqual(["CT: working sheet heading ends at the year end"]);
    });

    it("fails the return period when CT600 M33 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "CT600", "M33", 46477);
      expect(value).toBe(46477);
      const corrupted = checksWithCorruptedCell("CT600", "M33", value);
      expect(failureNames(corrupted)).toEqual(["CT600: return period ends at the year end"]);
    });

    it("fails the second financial year row when Admin N7 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "Admin", "N7", 46477);
      expect(value).toBe(46477);
      const corrupted = checksWithCorruptedCell("Admin", "N7", value);
      expect(failureNames(corrupted)).toEqual(["Admin: second financial year row ends at the year end"]);
    });

    it("walks the management profit before tax to the profit chargeable to corporation tax", () => {
      const bridge = ltdProfitBridge(results);

      // The accounts carry bank interest net of the tax deducted at source
      // and the computation charges it gross, so the two interest lines
      // differ by exactly that tax.
      const netInterest = -bridge.rows.find((row) => row.cell === "MnthP&L!B44").value;
      const grossInterest = bridge.rows.find((row) => row.cell === "CorporationTax!K24").value;
      expect(grossInterest - netInterest).toBeCloseTo(results.CorporationTax.K37, 6);

      expect(bridge.rows[0].value).toBe(results["MnthP&L"].B45);
      expect(bridge.computed).toBeCloseTo(results.CorporationTax.K28, 6);
      expect(bridge.residue).toBeCloseTo(0, 6);
    });

    it("breaks the bridge, by the interest it lost, when the management interest line is corrupted via JSZip", async () => {
      const netInterest = results["MnthP&L"].B44;
      expect(netInterest).toBeGreaterThan(0);

      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "MnthP&L", "B44", 0);
      expect(value).toBe(0);
      const corrupted = checksWithCorruptedCell("MnthP&L", "B44", value);

      // The profit-before-tax identity reads the same cell, so it goes too.
      expect(failureNames(corrupted)).toEqual(["P&L: PBT = Operating + Interest", PROFIT_BRIDGE_CHECK]);
      const corruptedResults = { ...results, "MnthP&L": { ...results["MnthP&L"], B44: value } };
      expect(ltdProfitBridge(corruptedResults).residue).toBeCloseTo(netInterest, 6);
    });

    it("nets every journal category the report shows to the statement figure it lands as", () => {
      const netting = ltdCategoryNetting(results, expected);

      expect(netting.rate).toBeGreaterThan(0);
      expect(netting.rows.length).toBeGreaterThan(0);
      for (const row of netting.rows) {
        expect(row.gross).not.toBe(0);
        expect(row.vat).toBeCloseTo(row.gross - row.net, 6);
        expect(row.residue).toBeCloseTo(0, 6);
      }

      const capitalised = netting.rows.find((row) => row.code === "purchases fa");
      expect(capitalised.cell).toBe("Fixedassets.xlsx!FAreconciliation!E11");
      expect(capitalised.net).toBeCloseTo(results["Fixedassets.xlsx!FAreconciliation"].E11, 6);

      const subcontractors = netting.rows.find((row) => row.code === "purchases c");
      expect(subcontractors.cell).toBe("MnthP&L!B12");
      expect(subcontractors.net).toBeCloseTo(results["MnthP&L"].B12, 6);
    });

    it("names the residue on the capitalised spend, and fails only the checks reading that cell, when the schedule additions drift via JSZip", async () => {
      const realValue = results["Fixedassets.xlsx!FAreconciliation"].E11;
      expect(realValue).toBeGreaterThan(0);
      const drift = 500;

      const value = await readCorruptedCell(savedDir, "Fixedassets.xlsx", "FAreconciliation", "E11", realValue + drift);
      expect(value).toBe(realValue + drift);
      const corrupted = checksWithCorruptedCell("Fixedassets.xlsx!FAreconciliation", "E11", value);

      const corruptedResults = {
        ...results,
        "Fixedassets.xlsx!FAreconciliation": { ...results["Fixedassets.xlsx!FAreconciliation"], E11: value },
      };
      const nettingRow = ltdCategoryNetting(corruptedResults, expected).rows.find((row) => row.code === "purchases fa");
      expect(nettingRow.residue).toBeCloseTo(-drift, 6);
      expect(failureNames(corrupted)).toEqual([
        "Fixed assets: Schedule additions = Purchases.xlsx fixed asset total",
        "Fixed assets: Schedule additions = fixed asset purchases net of VAT",
        categoryNettingCheckName(nettingRow),
      ]);
    });

    it("names the residue on the subcontractor spend when the management profit and loss line drifts via JSZip", async () => {
      const realValue = results["MnthP&L"].B12;
      expect(realValue).toBeGreaterThan(0);
      const drift = 250;

      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "MnthP&L", "B12", realValue + drift);
      expect(value).toBe(realValue + drift);
      const corrupted = checksWithCorruptedCell("MnthP&L", "B12", value);

      const corruptedResults = { ...results, "MnthP&L": { ...results["MnthP&L"], B12: value } };
      const nettingRow = ltdCategoryNetting(corruptedResults, expected).rows.find((row) => row.code === "purchases c");
      expect(nettingRow.residue).toBeCloseTo(-drift, 6);
      expect(failureNames(corrupted)).toEqual([categoryNettingCheckName(nettingRow)]);
    });

    it("quotes the published statements in the directors' report", () => {
      const report = results.Report;
      const publishedPL = results["PubP&L"];
      expect(report.E87).toBeCloseTo(publishedPL.F9, 6);
      expect(report.H87).toBe(publishedPL.B9);
      expect(report.D89).toBeCloseTo(publishedPL.F18 / publishedPL.F9, 9);
      expect(report.F22).toBe(results.PubBalSht.D2);
      expect(report.I95).toBe(results["Companysecretary.xlsx!RegisterofMembers"].G1);
      expect(report.F97).toBe(results["Companysecretary.xlsx!RegisterofMembers"].G3);
    });

    it("leaves the prior year column and last year's margin empty on a book with no comparatives", () => {
      expect(results["PubP&L"].B9).toBe(0);
      expect(results.OpenAccounts.E48).toBe(0);
      expect(results["PubP&L"].B14).toBe(0);
      expect(results["PubP&L"].B54).toBe(0);
      expect(String(results.Report.I89).trim()).toBe("");
    });

    it("names the shareholders the report prints holdings for", () => {
      expect(results.Report.A97).toBe("Carol Smith");
      expect(results.Report.A98).toBe("David Brown");
      expect(results.Report.F97).toBe(60);
      expect(results.Report.F98).toBe(25);
    });

    it("carries the declared dividend from the board minute to the balance sheet", () => {
      // The board declared 15,000 and the bank paid the same in four
      // instalments, so the creditor opens and closes at nil.
      expect(results["Companysecretary.xlsx!Boardmeeting"].E4).toBe(15000);
      expect(results["Companysecretary.xlsx!Boardmeeting"].F2).toBe(results.Admin.F21);
      expect(results.TrialBalance.EJ48).toBe(15000);
      expect(results["PubP&L"].F52).toBe(15000);
      expect(results.Report.D94).toBe(15000);
      expect(results.TrialBalance.EJ31).toBe(0);
      expect(results["PubP&L"].F54).toBeCloseTo(results["PubP&L"].F51 - 15000, 6);
    });

    it("fails the report's turnover when Report E87 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "Report", "E87", 0);
      expect(value).toBe(0);
      const corrupted = checksWithCorruptedCell("Report", "E87", value);
      expect(failureNames(corrupted)).toEqual(["Directors' report: sales turnover = published P&L turnover"]);
    });

    it("fails the report's prior year turnover when Report H87 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "Report", "H87", 99);
      expect(value).toBe(99);
      const corrupted = checksWithCorruptedCell("Report", "H87", value);
      expect(failureNames(corrupted)).toEqual(["Directors' report: last year's turnover = published P&L prior year column"]);
    });

    it("fails the report's trading margin when the published gross profit is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "PubP&L", "F18", 0);
      expect(value).toBe(0);
      const corrupted = checksWithCorruptedCell("PubP&L", "F18", value);
      expect(failureNames(corrupted)).toEqual(["Directors' report: trading margin = published gross profit over turnover"]);
    });

    it("fails the report's year end when Report F22 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "Report", "F22", 46000);
      expect(value).toBe(46000);
      const corrupted = checksWithCorruptedCell("Report", "F22", value);
      expect(failureNames(corrupted)).toEqual(["Directors' report: year end = published balance sheet date"]);
    });

    it("fails the report's dividend line when Report D94 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "Report", "D94", 5000);
      expect(value).toBe(5000);
      const corrupted = checksWithCorruptedCell("Report", "D94", value);
      expect(failureNames(corrupted)).toEqual(["Directors' report: dividend declared = the board minute"]);
    });

    it("fails the report's dividend and the minute itself when Boardmeeting E4 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Companysecretary.xlsx", "Boardmeeting", "E4", 0);
      expect(value).toBe(0);
      const corrupted = checksWithCorruptedCell("Companysecretary.xlsx!Boardmeeting", "E4", value);
      expect(failureNames(corrupted)).toEqual([
        "Directors' report: dividend declared = the board minute",
        "Board minute: dividend declared = the scenario's declaration",
      ]);
    });

    it("fails the minute's date when Boardmeeting F2 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Companysecretary.xlsx", "Boardmeeting", "F2", 40000);
      expect(value).toBe(40000);
      const corrupted = checksWithCorruptedCell("Companysecretary.xlsx!Boardmeeting", "F2", value);
      expect(failureNames(corrupted)).toEqual(["Board minute: meeting date = the scenario's board meeting"]);
    });

    it("fails the appropriation when the published dividend line is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "PubP&L", "F52", 0);
      expect(value).toBe(0);
      const corrupted = checksWithCorruptedCell("PubP&L", "F52", value);
      expect(failureNames(corrupted)).toEqual(["Published P&L: dividends appropriated = the dividend the board declared"]);
    });

    it("fails the dividends creditor when TrialBalance EJ31 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "TrialBalance", "EJ31", -15000);
      expect(value).toBe(-15000);
      const corrupted = checksWithCorruptedCell("TrialBalance", "EJ31", value);
      expect(failureNames(corrupted)).toEqual(["Trial Balance: dividends creditor = opening plus declared less paid"]);
    });

    it("fails the register row when RegisterofMembers A3 is corrupted via JSZip", async () => {
      // Shared string 0 is the board minute's own heading, so the register
      // reads back a name that is not the member the scenario carries.
      const value = await readCorruptedCell(savedDir, "Companysecretary.xlsx", "RegisterofMembers", "A3", 0);
      expect(value).not.toBe("Carol Smith");
      const corrupted = checksWithCorruptedCell("Companysecretary.xlsx!RegisterofMembers", "A3", value);
      expect(failureNames(corrupted)).toEqual(["Register of members: row 3 names Carol Smith"]);
    });

    it("fails a register row's holding when RegisterofMembers G5 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Companysecretary.xlsx", "RegisterofMembers", "G5", 0);
      expect(value).toBe(0);
      const corrupted = checksWithCorruptedCell("Companysecretary.xlsx!RegisterofMembers", "G5", value);
      expect(failureNames(corrupted)).toEqual(["Register of members: row 5 holds Emma Wilson's shares"]);
    });

    it("fails the report's shareholder line when Report A97 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "Report", "A97", "David Brown");
      expect(value).toBe("David Brown");
      const corrupted = checksWithCorruptedCell("Report", "A97", value);
      expect(failureNames(corrupted)).toEqual(["Directors' report: first shareholder named"]);
    });

    it("fails the prior year closing stock when OpenAccounts E48 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "OpenAccounts", "E48", 10000);
      expect(value).toBe(10000);
      const corrupted = checksWithCorruptedCell("OpenAccounts", "E48", value);
      expect(failureNames(corrupted)).toEqual(["Published P&L: prior year closing stock while no comparatives are entered"]);
    });

    it("fails the prior year stock movement when PubP&L B14 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "PubP&L", "B14", -10000);
      expect(value).toBe(-10000);
      const corrupted = checksWithCorruptedCell("PubP&L", "B14", value);
      expect(failureNames(corrupted)).toEqual(["Published P&L: prior year stock movement while no comparatives are entered"]);
    });

    it("fails the prior year retained profit when PubP&L B54 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "PubP&L", "B54", 10000);
      expect(value).toBe(10000);
      const corrupted = checksWithCorruptedCell("PubP&L", "B54", value);
      expect(failureNames(corrupted)).toEqual(["Published P&L: prior year retained profit while no comparatives are entered"]);
    });

    it("fails the published turnover tie when the management turnover is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "MnthP&L", "B9", 300000);
      expect(value).toBe(300000);
      const corrupted = checksWithCorruptedCell("MnthP&L", "B9", value);
      expect(failureNames(corrupted)).toEqual([
        "Total Sales",
        "P&L: Gross = Turnover - CoS",
        "Published P&L: turnover = management P&L turnover",
      ]);
    });

    it("dates the payroll calendar from 6 April and opens each payroll month on its own tax week", () => {
      const calendar = results["Payslips.xlsx!Admin"];
      // Month 6 opens tax week 22, twenty weeks and five days after 6 April.
      expect(calendar.B2).toBe(45753);
      expect(calendar.C147).toBe(22);
      expect(calendar.D147).toBe(6);
      expect(calendar.F147).toBe(1);
      expect(calendar.A147).toBe("Sep");
      expect(calendar.B147).toBe(calendar.B2 + 145);
    });

    it("fails the calendar's tax week when Payslips Admin C147 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Payslips.xlsx", "Admin", "C147", 21);
      expect(value).toBe(21);
      const corrupted = checksWithCorruptedCell("Payslips.xlsx!Admin", "C147", value);
      expect(failureNames(corrupted)).toEqual(["Payslips calendar: payroll month 6 opens tax week 22"]);
    });

    it("fails the calendar's opening date when Payslips Admin B147 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Payslips.xlsx", "Admin", "B147", 45000);
      expect(value).toBe(45000);
      const corrupted = checksWithCorruptedCell("Payslips.xlsx!Admin", "B147", value);
      expect(failureNames(corrupted)).toEqual(["Payslips calendar: payroll month 6 opens on the first day of tax week 22"]);
    });

    it("fails the calendar's month numbering when Payslips Admin D147 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Payslips.xlsx", "Admin", "D147", 7);
      expect(value).toBe(7);
      const corrupted = checksWithCorruptedCell("Payslips.xlsx!Admin", "D147", value);
      expect(failureNames(corrupted)).toEqual(["Payslips calendar: the payroll months are numbered one to twelve in order"]);
    });

    it("fails the calendar's week-in-month column when Payslips Admin F147 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Payslips.xlsx", "Admin", "F147", 2);
      expect(value).toBe(2);
      const corrupted = checksWithCorruptedCell("Payslips.xlsx!Admin", "F147", value);
      expect(failureNames(corrupted)).toEqual(["Payslips calendar: every payroll month opens on its own first week"]);
    });

    it("measures the year-end seed against the year end the package was generated for", () => {
      const onItsOwnYearEnd = ltdCheckCompliance(results, expected, taxData, calculateExpectedTax, "2026-03-31");
      expect(failureNames(onItsOwnYearEnd)).toEqual([]);

      const onAnotherYearEnd = ltdCheckCompliance(results, expected, taxData, calculateExpectedTax, "2026-04-30");
      expect(failureNames(onAnotherYearEnd)).toEqual(["Admin: year-end seed = the package's own year end"]);
    });

    it("registers the charge over the company's assets and carries the loan it secures, plus the hire purchase agreements", () => {
      const charges = results["Companysecretary.xlsx!Charges&Debentures"];
      expect(charges.C2).toBe(30000);
      // 25,000 secured bank loan plus the two hire purchase agreements'
      // amounts financed (13,000 + 7,000), which reach the same TrialBalance
      // row through HPfinance!E2, less the 11,350 of the agreements due
      // within one year (HPfinance M2), which stands in PubBalSht E19.
      expect(results.PubBalSht.E30).toBe(33650);
      expect(results.PubBalSht.E19).toBe(11350);
    });

    it("fails the charge coverage when the directors valuation is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Companysecretary.xlsx", "Charges&Debentures", "C2", 10000);
      expect(value).toBe(10000);
      const corrupted = checksWithCorruptedCell("Companysecretary.xlsx!Charges&Debentures", "C2", value);
      expect(failureNames(corrupted)).toEqual([
        "Charges register: the balance sheet carries a creditor falling due after more than one year",
      ]);
    });

    it("fails the secured loan and its coverage when PubBalSht E30 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "PubBalSht", "E30", 0);
      expect(value).toBe(0);
      const corrupted = checksWithCorruptedCell("PubBalSht", "E30", value);
      expect(failureNames(corrupted)).toEqual([
        "Published balance sheet: creditors due after more than one year = the secured loan, hire purchase and leases, less the parts due within one year",
        "Charges register: the balance sheet carries a creditor falling due after more than one year",
      ]);
    });

    it("fails the stock movement when the calculated closing stock is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "Stock", "D30", 10000);
      expect(value).toBe(10000);
      const corrupted = checksWithCorruptedCell("Stock", "D30", value);
      expect(failureNames(corrupted)).toEqual([
        "Stock: loss adjustment = count - calculated",
        "Stock: calculated stock = opening + materials bought - materials sold",
      ]);
    });

    it("fails the opening long-term creditor when TrialBalance D40 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "TrialBalance", "D40", 0);
      expect(value).toBe(0);
      const corrupted = checksWithCorruptedCell("TrialBalance", "D40", value);
      expect(failureNames(corrupted)).toEqual(["Trial Balance opening: creditors due after more than one year"]);
    });

    // ── The creditor rows the bank codes settle. Liabilities sit negative on
    // this trial balance, so a positive figure on one of these rows is the
    // account overdrawn.

    it("settles each creditor on the row its bank code names", () => {
      const tb = results.TrialBalance;
      // Trade creditors: 2,400 brought forward plus 135,342.25 invoiced, less
      // 104,960 paid under CR, the 1,600 of CIS the journal's certificates
      // withheld and the 20,000 the two hire purchase agreements finance,
      // which EH28 moves onto the long-term row.
      expect(tb.EJ28).toBeCloseTo(-11182.25, 2);
      // CIS: 1,600 withheld on the two sub-contractor invoices and all of it
      // remitted under RC by the year end.
      expect(tb.EJ32).toBeCloseTo(0, 2);
      // VAT: 1,500 brought forward, 70,696.67 of output VAT less 22,557.05 of
      // input, against 40,682.17 paid under RV. What is left is the fourth
      // quarter, still to pay.
      expect(tb.EJ33).toBeCloseTo(-8957.455, 2);
      // PAYE: 20,078.40 deducted by the payroll and the same paid over under
      // RP, month by month.
      expect(tb.EJ34).toBeCloseTo(0, 2);
      // Corporation tax: 4,500 brought forward and paid off under RT, leaving
      // this year's charge less the tax credit on interest received.
      expect(tb.EJ35).toBeCloseTo(-29519.25, 2);
    });

    it("writes each CIS certificate into the purchase journal's own column", () => {
      const purchases = ltdCellWrites(scenario, 2025, YEAR_END_MONTH)["Purchases.xlsx"];
      const cisCells = {};
      for (const [tab, cells] of Object.entries(purchases)) {
        for (const [ref, value] of Object.entries(cells)) if (/^AK\d+$/.test(ref)) cisCells[tab] = { ref, value };
      }
      expect(Object.keys(cisCells).sort()).toEqual(["Jun", "Nov"]);
      expect(cisCells.Jun.value).toBe(1000);
      expect(cisCells.Nov.value).toBe(600);
      // The certificate sits on the same row as the invoice it was withheld
      // from, so the gross in column F and the tax in AK are one entry.
      for (const [tab, { ref }] of Object.entries(cisCells)) {
        const row = ref.slice(2);
        expect(purchases[tab][`B${row}`]).toBe("BuildTech Solutions");
      }
    });

    it("fails only the trade creditor tie when TrialBalance EJ28 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "TrialBalance", "EJ28", 0);
      expect(value).toBe(0);
      const corrupted = checksWithCorruptedCell("TrialBalance", "EJ28", value);
      expect(failureNames(corrupted)).toEqual([
        "Trial Balance: trade creditors = opening plus purchases, less creditor payments, CIS withheld and the amounts financed",
      ]);
    });

    it("fails only the CIS creditor tie when TrialBalance EJ32 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "TrialBalance", "EJ32", 1600);
      expect(value).toBe(1600);
      const corrupted = checksWithCorruptedCell("TrialBalance", "EJ32", value);
      expect(failureNames(corrupted)).toEqual([
        "Trial Balance: CIS creditor = the tax withheld from sub-contractors less the CIS suffered and the remittances paid under RC",
      ]);
    });

    it("fails only the VAT creditor tie when TrialBalance EJ33 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "TrialBalance", "EJ33", 0);
      expect(value).toBe(0);
      const corrupted = checksWithCorruptedCell("TrialBalance", "EJ33", value);
      expect(failureNames(corrupted)).toEqual([
        "Trial Balance: VAT creditor = opening plus output VAT, less input VAT and the payments coded RV",
      ]);
    });

    it("fails only the PAYE creditor tie when TrialBalance EJ34 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "TrialBalance", "EJ34", 40682.17);
      expect(value).toBe(40682.17);
      const corrupted = checksWithCorruptedCell("TrialBalance", "EJ34", value);
      expect(failureNames(corrupted)).toEqual(["Trial Balance: PAYE creditor = the year's payroll deductions less the payments coded RP"]);
    });

    it("fails only the corporation tax creditor tie when TrialBalance EJ35 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Financialaccounts.xlsx", "TrialBalance", "EJ35", 0);
      expect(value).toBe(0);
      const corrupted = checksWithCorruptedCell("TrialBalance", "EJ35", value);
      expect(failureNames(corrupted)).toEqual([
        "Trial Balance: corporation tax creditor = opening plus the year's charge, less the interest tax credit and the payments coded RT",
      ]);
    });

    // ── Register of directors and secretary, and directors' interests ───────

    it("registers the director and their interest", () => {
      const officers = results["Companysecretary.xlsx!Directors&Secretary"];
      const interests = results["Companysecretary.xlsx!DirectorsInterests"];
      expect(officers.A2).toBe("Carol Smith");
      expect(interests.A2).toBe("Carol Smith");
      // Carol Smith's own row on RegisterofMembers carries "acquired" 2020-01-01.
      expect(interests.C2).toBe(43831);
    });

    it("fails the officer row when Directors&Secretary A2 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Companysecretary.xlsx", "Directors&Secretary", "A2", 0);
      expect(value).not.toBe("Carol Smith");
      const corrupted = checksWithCorruptedCell("Companysecretary.xlsx!Directors&Secretary", "A2", value);
      expect(failureNames(corrupted)).toEqual(["Directors&Secretary: row 2 names Carol Smith"]);
    });

    it("fails the interest row when DirectorsInterests A2 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Companysecretary.xlsx", "DirectorsInterests", "A2", 0);
      expect(value).not.toBe("Carol Smith");
      const corrupted = checksWithCorruptedCell("Companysecretary.xlsx!DirectorsInterests", "A2", value);
      expect(failureNames(corrupted)).toEqual(["DirectorsInterests: row 2 names Carol Smith"]);
    });

    it("fails the interest date when DirectorsInterests C2 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Companysecretary.xlsx", "DirectorsInterests", "C2", 40000);
      expect(value).toBe(40000);
      const corrupted = checksWithCorruptedCell("Companysecretary.xlsx!DirectorsInterests", "C2", value);
      expect(failureNames(corrupted)).toEqual([
        "DirectorsInterests: row 2 registers Carol Smith's shareholding on the date the register of members carries",
      ]);
    });

    // ── Customer-facing invoice: VAT rate and the sample line's arithmetic ──

    it("writes the tax year's standard rate into the sample product row and computes the line correctly", () => {
      const productDetails = results["Salesinvoice.xlsx!Product Details"];
      const invoice = results["Salesinvoice.xlsx!Invoice Template"];
      expect(productDetails.D2).toBe(20);
      // The scenario's first sale (Beta Systems, Apr, 1200) is the sample
      // invoice's one line, quantity 1, plus a sample carriage charge of
      // 37.5 taxed at the same standard rate: carriage VAT 7.5, VAT total
      // 240 + 7.5 = 247.5, gross 1200 + 37.5 + 247.5 = 1485.
      expect(invoice.P58).toBe(1200);
      expect(invoice.V38).toBeCloseTo(240, 6);
      expect(invoice.P60).toBeCloseTo(37.5, 6);
      expect(invoice.P62).toBeCloseTo(247.5, 6);
      expect(invoice.P64).toBeCloseTo(1485, 6);
    });

    it("fails the VAT rate check when Salesinvoice Product Details D2 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Salesinvoice.xlsx", "Product Details", "D2", 17.5);
      expect(value).toBe(17.5);
      const corrupted = checksWithCorruptedCell("Salesinvoice.xlsx!Product Details", "D2", value);
      expect(failureNames(corrupted)).toEqual(["Salesinvoice Product Details: VAT Rate = the tax year's standard rate"]);
    });

    it("fails only the line VAT check when Salesinvoice Invoice Template V38 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Salesinvoice.xlsx", "Invoice Template", "V38", 0);
      expect(value).toBe(0);
      const corrupted = checksWithCorruptedCell("Salesinvoice.xlsx!Invoice Template", "V38", value);
      expect(failureNames(corrupted)).toEqual(["Salesinvoice: line VAT = price x quantity x the tax year's standard rate"]);
    });

    it("fails only the net total check when Salesinvoice Invoice Template P58 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Salesinvoice.xlsx", "Invoice Template", "P58", 0);
      expect(value).toBe(0);
      const corrupted = checksWithCorruptedCell("Salesinvoice.xlsx!Invoice Template", "P58", value);
      expect(failureNames(corrupted)).toEqual(["Salesinvoice: net total = the invoice's one line"]);
    });

    it("fails only the carriage check when Salesinvoice Invoice Template P60 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Salesinvoice.xlsx", "Invoice Template", "P60", 0);
      expect(value).toBe(0);
      const corrupted = checksWithCorruptedCell("Salesinvoice.xlsx!Invoice Template", "P60", value);
      expect(failureNames(corrupted)).toEqual(["Salesinvoice: carriage charge lands on the invoice"]);
    });

    it("fails only the VAT total check when Salesinvoice Invoice Template P62 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Salesinvoice.xlsx", "Invoice Template", "P62", 0);
      expect(value).toBe(0);
      const corrupted = checksWithCorruptedCell("Salesinvoice.xlsx!Invoice Template", "P62", value);
      expect(failureNames(corrupted)).toEqual(["Salesinvoice: VAT total = line VAT plus carriage VAT at the tax year's standard rate"]);
    });

    it("fails only the amount payable check when Salesinvoice Invoice Template P64 is corrupted via JSZip", async () => {
      const value = await readCorruptedCell(savedDir, "Salesinvoice.xlsx", "Invoice Template", "P64", 0);
      expect(value).toBe(0);
      const corrupted = checksWithCorruptedCell("Salesinvoice.xlsx!Invoice Template", "P64", value);
      expect(failureNames(corrupted)).toEqual(["Salesinvoice: amount payable = net plus carriage plus VAT"]);
    });
  },
  900000,
);
