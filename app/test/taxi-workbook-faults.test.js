// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// taxi-workbook-faults.test.js — the Taxi Driver workbook's own cells, and
// the engine, writer and checks that follow them: a car in the special pool
// claims the special rate from Admin, the private use share reduces the
// commercial block's allowances, a purpose-built taxi on the schedule keeps
// the accounts off the mileage route, the purchase totals reach row 204, the
// vehicle prompt reads the additions total, and the labels name what their
// rows hold.

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import JSZip from "jszip";
import { buildSheetMap, loadSharedStrings, readCellValue } from "../lib/spreadsheet-runner.js";
import { loadDiyaGlData, diyaGlToScenario, extractTaxDataFromBook } from "../lib/diya-gl-loader.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { cellWrites, checkCompliance } from "../products/taxi.js";
import { calculateExpectedTax } from "../lib/tax/income-tax.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const TEMPLATE = resolve(ROOT, "app", "templates", "taxi", "taxi-excel.xlsx");
const MONTHS = ["Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar"];

const zip = await JSZip.loadAsync(readFileSync(TEMPLATE));
const sheetMap = await buildSheetMap(zip);
const sharedStrings = await loadSharedStrings(zip);
const sheetXml = {};
async function xmlOf(sheet) {
  sheetXml[sheet] ??= await zip.file(sheetMap.get(sheet)).async("string");
  return sheetXml[sheet];
}
const unescape = (text) =>
  text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&");
async function formulaOf(sheet, cell) {
  const match = (await xmlOf(sheet)).match(new RegExp(`<c r="${cell}"[^>]*>\\s*<f[^>]*>([^<]*)</f>`));
  return match ? unescape(match[1]) : undefined;
}
async function valueOf(sheet, cell) {
  return readCellValue(await xmlOf(sheet), cell, sharedStrings);
}

describe("the Taxi Driver template", () => {
  it("claims the special rate from Admin on a car row marked S, and the main rate otherwise", async () => {
    expect(await valueOf("Admin", "D6")).toBe("Special rate writing down allowance");
    expect(await valueOf("Admin", "G6")).toBe(0.06);
    expect(await formulaOf("Fixed Assets", "R4")).toBe("Admin!G$6");
    expect(await valueOf("Fixed Assets", "R2")).toBe("Special rate car S, purpose-built taxi or van T");
    for (const row of [18, 22, 26, 30]) {
      expect(await formulaOf("Fixed Assets", `J${row}`)).toBe(`IF(H${row}>0,H${row}*IF(R${row}="S",R$4,J$4)*(1-F${row})," ")`);
    }
    for (const row of [47, 51, 55, 59]) {
      expect(await formulaOf("Fixed Assets", `J${row}`)).toBe(`IF(D${row}>0,D${row}*IF(R${row}="S",R$4,J$4)*(1-F${row})," ")`);
    }
  });

  it("reduces the commercial block's allowances by the private use share in column F", async () => {
    expect(await formulaOf("Fixed Assets", "J7")).toBe('IF((H7>0),H7*J$4*(1-F7)," ")');
    expect(await formulaOf("Fixed Assets", "J8")).toBe('IF((H8>0),H8*J$4*(1-F8)," ")');
    expect(await formulaOf("Fixed Assets", "I36")).toBe('IF((D36>0),D36*I$4*(1-F36)," ")');
    expect(await formulaOf("Fixed Assets", "I37")).toBe('IF((D37>0),D37*I$4*(1-F37)," ")');
    expect(await formulaOf("Fixed Assets", "P37")).toBe('IF((M37+N37)>0,IF(N37<N(K37),(N(K37)-N37)*(1-F37)," ")," ")');
    expect(await formulaOf("Fixed Assets", "Q8")).toBe('IF((M8+N8)>0,IF(N8>N(K8),(N8-N(K8))*(1-F8)," ")," ")');
    const style = async (cell) => (await xmlOf("Fixed Assets")).match(new RegExp(`<c r="${cell}" s="(\\d+)"`))[1];
    expect(await style("F36")).toBe(await style("F47"));
    expect(await style("F7")).toBe(await style("F18"));
  });

  it("offers the mileage route only when no commercial row holds a purpose-built taxi", async () => {
    expect(await formulaOf("Profit & Loss Acc", "C1")).toBe(
      `IF(AND(B1>J1,COUNTIF('Fixed Assets'!R7:R14,"T")+COUNTIF('Fixed Assets'!R36:R43,"T")=0),"MILEAGE ALLOWANCE"," ")`,
    );
    expect(await formulaOf("Profit & Loss Acc", "I1")).toBe('IF(C1<>"MILEAGE ALLOWANCE","VEHICLE EXPENSES"," ")');
    expect(await formulaOf("Profit & Loss Acc", "D1")).toMatch(
      /^IF\(C1<>"MILEAGE ALLOWANCE","CABSMART +MOST TAX EFFICIENT OPTION IS {2}> > > >",/,
    );
  });

  it("names the car blocks by when the car was bought", async () => {
    expect(await valueOf("Fixed Assets", "A17")).toBe("Cars bought before");
    expect(await valueOf("Fixed Assets", "A25")).toBe("Cars bought before, more rows");
    expect(await valueOf("Fixed Assets", "A46")).toBe("Cars bought in the year");
    expect(await valueOf("Fixed Assets", "A54")).toBe("Cars bought in the year, more rows");
    expect(await valueOf("Fixed Assets", "A60")).toBe("Sub total cars bought in the year, more rows");
  });

  it("totals every purchase row to 204 and reads the vehicle additions total on each month's tab", async () => {
    for (const month of MONTHS) {
      const sheet = `Purchases${month}`;
      expect(await formulaOf(sheet, "E1"), sheet).toBe("SUM(E5:E204)");
      expect(await formulaOf(sheet, "U1"), sheet).toBe("SUM(U4:U204)");
      expect(await formulaOf(sheet, "T2"), sheet).toMatch(/^IF\(T1>'Fixed Assets'!\$D\$62,/);
    }
    expect(await formulaOf("Fixed Assets", "D62")).toBe("D44+D52+D60");
  });

  it("labels the payments on account, the notes, the SA103S boxes and the VitalTax rows by what they hold", async () => {
    expect(await valueOf("Draft Tax calculation", "B20")).toBe("PAYMENTS ON ACCOUNT (none when last year's bill was under £1,000)");
    expect(await valueOf("Draft Tax calculation", "B32")).toBe(
      "The full new State Pension needs 35 qualifying years of National Insurance",
    );
    const notes = [];
    for (const row of [29, 30, 31, 32, 33, 34]) notes.push(await valueOf("Draft Tax calculation", `B${row}`));
    expect(notes.join(" ")).not.toMatch(/Working Tax Credit|44 years|0845/);
    expect(await valueOf("Business Details", "A27")).toBe(29);
    expect(await valueOf("Business Details", "L27")).toBe(27);
    // VitalTax C7 sums P&L row 11, C14 rows 8-9, C17 rows 6-7, C26 row 10.
    expect(await formulaOf("VitalTax", "C7")).toBe("SUM('Profit & Loss Acc'!C11:E11)");
    expect(await valueOf("VitalTax", "B7")).toBe("Mileage allowance");
    expect(await formulaOf("VitalTax", "C14")).toBe("SUM('Profit & Loss Acc'!C8:E9)");
    expect(await valueOf("VitalTax", "B14")).toBe("Repairs, servicing, road tax and insurance");
    expect(await formulaOf("VitalTax", "C17")).toBe("SUM('Profit & Loss Acc'!C6:E7)");
    expect(await valueOf("VitalTax", "B17")).toBe("Fuel, car hire and vehicle leasing");
    expect(await formulaOf("VitalTax", "C26")).toBe("SUM('Profit & Loss Acc'!C10:E10)");
    expect(await valueOf("VitalTax", "B26")).toBe("Capital allowances");
  });
});

// The two examples' books, with their one fixed asset restated.
function bookWith(example, assetChanges) {
  const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", example));
  const changed = { ...book, fixedAssets: book.fixedAssets.map((asset) => ({ ...asset, ...assetChanges })) };
  const taxData = extractTaxDataFromBook(changed, "taxi");
  const scenario = diyaGlToScenario(changed, lines, "taxi");
  const results = calculateFromDiyaGl(changed, lines, "taxi", taxData, scenario);
  const checks = checkCompliance(results, { ...scenario, ...scenario.expected }, taxData, calculateExpectedTax);
  return { scenario, results, checks, taxData };
}
const failing = (checks) => checks.filter((check) => !check.pass).map((check) => `${check.name}: ${check.expected} != ${check.actual}`);

describe("a car in the special pool", () => {
  it("claims 6% of its cost, where the main rate claims 18%", () => {
    const main = bookWith("basic-taxi-driver", {});
    expect(main.results["Fixed Assets"].J1).toBe(1440);

    const special = bookWith("basic-taxi-driver", { car: true, capitalAllowancePool: "special" });
    expect(special.taxData.capital_allowances.writing_down_allowance_special).toBe(0.06);
    expect(special.results.Admin.G6).toBe(0.06);
    expect(special.results["Fixed Assets"]).toMatchObject({ D47: 8000, J1: 480, K1: 7520, R47: "S" });
    expect(special.results["Profit & Loss Acc"].B10).toBe(480);
    expect(cellWrites(special.scenario)["Fixed Assets"]).toMatchObject({ D47: 8000, R47: "S" });
    expect(failing(special.checks)).toEqual([]);
  });

  it("claims the business share only when the car has private use", () => {
    const shared = bookWith("basic-taxi-driver", { car: true, capitalAllowancePool: "special", privateUseProportion: 0.25 });
    expect(shared.results["Fixed Assets"]).toMatchObject({ J1: 360, K1: 7640 });
    expect(cellWrites(shared.scenario)["Fixed Assets"]).toMatchObject({ F47: 0.25, R47: "S" });
    expect(failing(shared.checks)).toEqual([]);
  });
});

describe("a purpose-built taxi on the schedule", () => {
  it("keeps a year whose mileage claim beats the running costs on the actual costs", () => {
    const cab = bookWith("sp-sixty-driving", {});
    expect(cab.results["Profit & Loss Acc"]).toMatchObject({ C1: "MILEAGE ALLOWANCE", B11: 7420, B10: 0 });

    const hackney = bookWith("sp-sixty-driving", { description: "Hackney carriage", purposeBuiltTaxi: true });
    const pl = hackney.results["Profit & Loss Acc"];
    expect(pl.C1).toBeUndefined();
    expect(pl.B11).toBe(0);
    expect(pl.B10).toBe(200);
    expect(hackney.results.PurchasesMar.A2).toBe(7420);
    // The comparison leaves the commercial block's allowance out: running costs alone.
    expect(pl.J1).toBe(cab.results["Profit & Loss Acc"].J1 - 36);
    expect(hackney.results["Fixed Assets"]).toMatchObject({ D36: 200, I1: 200, I44: 200, R36: "T" });
    expect(cellWrites(hackney.scenario)["Fixed Assets"]).toMatchObject({ D36: 200, R36: "T" });
    expect(failing(hackney.checks)).toEqual([]);
  });

  it("claims the business share of its investment allowance when it has private use", () => {
    const hackney = bookWith("sp-sixty-driving", { description: "Hackney carriage", purposeBuiltTaxi: true, privateUseProportion: 0.1 });
    expect(hackney.results["Fixed Assets"]).toMatchObject({ I1: 180, K1: 0 });
    expect(cellWrites(hackney.scenario)["Fixed Assets"]).toMatchObject({ F36: 0.1, R36: "T" });
    expect(failing(hackney.checks)).toEqual([]);
  });

  it("fails the route check when the sheet's taxi marker is lost", () => {
    const hackney = bookWith("sp-sixty-driving", { description: "Hackney carriage", purposeBuiltTaxi: true });
    const { R36: _marker, ...unmarked } = hackney.results["Fixed Assets"];
    const checks = checkCompliance(
      { ...hackney.results, "Fixed Assets": unmarked },
      { ...hackney.scenario, ...hackney.scenario.expected },
      hackney.taxData,
      calculateExpectedTax,
    );
    expect(failing(checks).map((line) => line.split(":")[0] + ":" + line.split(":")[1])).toEqual(["P&L: the route follows the comparison"]);
  });
});
