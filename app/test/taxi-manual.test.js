// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// taxi-manual.test.js — the Taxi Driver manual built from its one markdown
// source: its fixed heading ids, the cells it names against the example
// workbook, its reference footnotes, the sidecar index and web page the build
// wrote, the built downloads in docs/, and the statements of the workbook it
// makes, each checked against the workbook's own cells.

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import JSZip from "jszip";

import {
  parseManual,
  headingsOf,
  anchorFaults,
  readAnchorList,
  cellsOf,
  cellFaults,
  referencesOf,
  sidecarOf,
  withoutComments,
} from "../lib/manual.js";
import { manualSource } from "../lib/guide.js";
import { manualSources, manualFaults, exampleWorkbooks, pageUrlOf } from "../bin/build-manuals.js";
import { buildSheetMap, loadSharedStrings, readCellValue } from "../lib/spreadsheet-runner.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const PUBLIC_DIR = resolve(ROOT, "web", "spreadsheets.diyaccounting.co.uk", "public");
const GUIDE = resolve(ROOT, "app", "templates", "taxi", "taxi-guide.md");
const ANCHORS = resolve(ROOT, "app", "templates", "taxi", "taxi-guide.anchors.toml");

const { meta, body } = parseManual(readFileSync(GUIDE, "utf8"));
const headings = headingsOf(body);
const listed = readAnchorList(ANCHORS);
const prose = withoutComments(body);

const workbook = await JSZip.loadAsync(exampleWorkbooks(["taxi-latest"])[0]);
const sheetMap = await buildSheetMap(workbook);
const sharedStrings = await loadSharedStrings(workbook);
async function valueOf(sheet, cell) {
  return readCellValue(await workbook.file(sheetMap.get(sheet)).async("string"), cell, sharedStrings);
}
// The section of the manual under one heading id, to the next heading.
function section(id) {
  const lines = body.split("\n");
  const at = headings.findIndex((heading) => heading.id === id);
  const end = at + 1 < headings.length ? headings[at + 1].line - 1 : lines.length;
  return lines.slice(headings[at].line, end).join("\n");
}

describe("the Taxi Driver manual source", () => {
  it("is a manual whose front matter names the taxi product and its document", () => {
    expect(manualSources().map((path) => path.slice(ROOT.length + 1))).toContain("app/templates/taxi/taxi-guide.md");
    expect(meta).toMatchObject({
      title: "DIY Accounting Taxi Driver User Guide",
      product: "taxi",
      taxData: "se",
      docs: "Taxi Driver User Guide",
    });
  });

  it("has no fault in its anchors, its cells or its references", async () => {
    expect(await manualFaults(GUIDE)).toEqual([]);
  });

  it("gives every heading a taxi- id that the committed list holds, in order, once each", () => {
    expect(anchorFaults(headings, listed, "taxi")).toEqual([]);
    expect(listed).toEqual(headings.map((heading) => heading.id));
    expect(listed).toContain("taxi-delivery-drivers");
  });

  it("names only cells inside the example workbook's used range", async () => {
    expect(cellsOf(body).length).toBeGreaterThan(60);
    expect(await cellFaults(cellsOf(body), exampleWorkbooks(["taxi-latest"]))).toEqual([]);
  });

  it("cites a registry source for the vehicle rules: the flat rate binds, a hackney carriage is excluded, a van is not a car", () => {
    const cited = referencesOf(body);
    for (const id of ["REF400", "REF658", "REF657", "REF636", "REF660", "REF662", "REF730", "REF737", "REF738", "REF606"]) {
      expect(cited).toContain(id);
    }
  });

  it("expands to a rate table for each tax year of the Taxi Driver packages", () => {
    const { markdown, manual } = manualSource(GUIDE);
    expect(manual.years).toEqual([
      "se-2020-2021",
      "se-2021-2022",
      "se-2022-2023",
      "se-2023-2024",
      "se-2024-2025",
      "se-2025-2026",
      "se-2026-2027",
    ]);
    expect(markdown).toContain("| 2025-26 | 45p | 25p |");
    expect(markdown).toContain("| 2026-27 | 55p | 25p |");
    expect(markdown).toContain("| 2026-27 | 100% | 14% | 6% |");
    expect(markdown).not.toContain("{{rates");
  });
});

describe("what the manual says, against the workbook", () => {
  it("names column Q for the balancing charge and column I for the Annual Investment Allowance", async () => {
    expect(await valueOf("Fixed Assets", "Q2")).toBe("Balancing Charge");
    expect(await valueOf("Fixed Assets", "I2")).toBe("Annual Investment Allowance");
    expect(section("taxi-fixed-assets-entry")).toMatch(/\| Q \| Balancing Charge \|/);
    expect(section("taxi-fixed-assets-entry")).toMatch(/\| I \| Annual Investment Allowance \|/);
    expect(prose).not.toMatch(/Column O\b/);
  });

  it("gives the purchase input columns as A to F and T, the last column of the sheet being U", async () => {
    expect(await valueOf("PurchasesApr", "U2")).toBe("Mileage Allowance");
    expect(section("taxi-purchases-entry")).toContain("columns A to F and T");
    expect(prose).not.toMatch(/T-V|T and V/);
  });

  it("says no sheet is protected, as the workbook has no sheet protection", async () => {
    for (const path of sheetMap.values()) expect(await workbook.file(path).async("string")).not.toContain("<sheetProtection");
    expect(section("taxi-formula-cells")).toContain("No sheet in the workbook is protected.");
    expect(prose).not.toMatch(/password/i);
  });

  it("describes the drawings rows of the Financial Health Check", async () => {
    expect(await valueOf("Profit & Loss Acc", "A28")).toBe("Drawings Week 1");
    expect(await valueOf("Profit & Loss Acc", "A33")).toBe("Financial Health Check");
    expect(section("taxi-profit-and-loss")).toContain("`Profit & Loss Acc!C28` to `Profit & Loss Acc!N31`");
    expect(prose).not.toMatch(/fully automated|payroll sheets/i);
  });

  it("gives the SA103S box of each SE Short cell as the sheet's formulas use them", async () => {
    const table = section("taxi-se-short");
    for (const [box, cell] of [
      [9, "D38"],
      [20, "O64"],
      [21, "D71"],
      [28, "D99"],
      [30, "O99"],
      [31, "D106"],
    ]) {
      expect(table).toContain(`| ${box} | \`SE Short!${cell}\` |`);
    }
    expect(await valueOf("SE Short", "N62")).toBe("Total allowable expenses - total of boxes 11 to 19");
  });

  it("lists the Business Details inputs by cell, with the return box the sheet labels them with", async () => {
    expect(await valueOf("Business Details", "A27")).toBe(29);
    expect(await valueOf("Business Details", "L27")).toBe(27);
    const table = section("taxi-business-details");
    expect(table).toContain("| `Business Details!D29` | Losses brought forward from earlier years | 29 |");
    expect(table).toContain("| `Business Details!O29` | Goods and services you took for your own use | 27 |");
    expect(table).toContain("| `Business Details!O5` | Your Unique Taxpayer Reference (UTR) | |");
  });

  it("names each VitalTax row by the Profit & Loss rows it takes", async () => {
    expect(await valueOf("VitalTax", "B7")).toBe("Mileage allowance");
    expect(await valueOf("VitalTax", "B26")).toBe("Capital allowances");
    expect(section("taxi-vitaltax")).toContain("| `VitalTax!B7` | Mileage allowance | Profit & Loss row 11 |");
    expect(prose).not.toMatch(/profit by quarter/i);
  });

  it("gives the purchase rows to 204 and the print area of the Purchases sheets only", () => {
    expect(section("taxi-rows-and-totals")).toContain("rows 5 to 204");
    expect(section("taxi-printing")).toContain("The Sales sheets have no print area set");
    expect(prose).not.toMatch(/row 999|all known self employed taxi drivers/);
  });

  it("states the messages the workbook shows", async () => {
    const table = section("taxi-messages");
    for (const message of ["Enter Letter", "Purchase analysis errors", "MILEAGE ALLOWANCE", "ENTER VEHICLE CHANGES"])
      expect(table).toContain(message);
    expect(await valueOf("Profit & Loss Acc", "I1")).toBe("VEHICLE EXPENSES");
  });

  it("drops the old text: the Inland Revenue, macros, fixed subsistence amounts and the hybrid rate paragraph", () => {
    expect(prose).not.toMatch(
      /Inland Revenue|Enable Content|lunch allowance|bed-roomed|5 rooms|hybrid rate|antonycc|Vehicles (under|over) £12,000/,
    );
  });
});

describe("the delivery and courier driver section", () => {
  const delivery = [
    "taxi-delivery-drivers",
    "taxi-delivery-van",
    "taxi-delivery-mileage",
    "taxi-employment-status",
    "taxi-one-customer",
    "taxi-okafor-courier",
  ]
    .map(section)
    .join("\n");

  it("maps the workbook's taxi labels for a delivery driver and keeps them", () => {
    expect(delivery).toContain("| Rental due |");
    expect(delivery).toContain("| Purpose-built taxi or van T (Fixed Assets column R) |");
    expect(delivery).toMatch(/goods in transit insurance/);
  });

  it("cites the van, double cab, parking and employment status rules", () => {
    for (const id of ["REF660", "REF662", "REF736", "REF161", "REF162", "REF142"]) expect(referencesOf(delivery)).toContain(id);
  });

  it("works the Okafor Courier example to the ladder book's figures", () => {
    const readme = readFileSync(resolve(ROOT, "examples", "cheese-shop", "l8", "README.md"), "utf8");
    for (const [label, amount] of [
      ["Turnover", "23,800"],
      ["Capital allowances", "11,400"],
      ["Net profit", "6,663"],
    ]) {
      expect(readme).toMatch(new RegExp(`\\| ${label} \\| [^|]+ \\| ${amount} \\|`));
      expect(delivery).toMatch(new RegExp(`\\| ${label} \\| [^|]+ \\| ${amount} \\|`));
    }
    expect(delivery).toContain("| Mileage claim, not used | `PurchasesMar!A2` | 5,395.50 |");
  });
});

describe("the built outputs", () => {
  it("are the sidecar the build writes from the manual as it stands", () => {
    const committed = JSON.parse(readFileSync(resolve(PUBLIC_DIR, "guides", "taxi.index.json"), "utf8"));
    expect(committed).toEqual(JSON.parse(JSON.stringify(sidecarOf(body, { meta, pageUrl: pageUrlOf("taxi") }))));
    expect(committed.sections.map((record) => record.anchor)).toEqual(listed);
  });

  it("are a web page with every listed id as an anchor and links to the two downloads", () => {
    const page = readFileSync(resolve(PUBLIC_DIR, "guides", "taxi.html"), "utf8");
    for (const id of listed) expect(page).toContain(`id="${id}"`);
    expect(page).toContain('href="../docs/Taxi%20Driver%20User%20Guide.pdf"');
    expect(page).toContain('href="../docs/Taxi%20Driver%20User%20Guide.docx"');
  });

  it("are the docs downloads built from the manual, with its title and no hand-made Word properties", async () => {
    const docx = await JSZip.loadAsync(readFileSync(resolve(PUBLIC_DIR, "docs", "Taxi Driver User Guide.docx")));
    const core = await docx.file("docProps/core.xml").async("string");
    expect(core).toContain("DIY Accounting Taxi Driver User Guide");
    expect(core).not.toMatch(/0607 SSPPV|Accounting User Guide<\/dc:title>/);
    expect(
      readFileSync(resolve(PUBLIC_DIR, "docs", "Taxi Driver User Guide.pdf"))
        .subarray(0, 5)
        .toString(),
    ).toBe("%PDF-");
  });
});
