// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// manual-company.test.js — the Company manual: its heading ids, cells and
// references, the financial years and rate tables its packages cover, the
// year-end and CT600 tables the build writes, the bank code letters against
// the shipped workbooks, the worked example's figures against the cheese shop
// ladder, and its web page, sidecar and downloads.

import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync, readdirSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";
import JSZip from "jszip";

import {
  MANIFEST_FILE,
  parseManual,
  headingsOf,
  anchorFaults,
  readAnchorList,
  cellsOf,
  cellFaults,
  referencesOf,
  referenceFaults,
  loadReferences,
  packageTaxYears,
  rateTable,
  generatedTable,
  sidecarOf,
} from "../lib/manual.js";
import { manualSource } from "../lib/guide.js";
import { exampleWorkbooks, pageUrlOf } from "../bin/build-manuals.js";
import { buildSheetMap } from "../lib/xlsx-parts.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const PUBLIC_DIR = resolve(ROOT, "web", "spreadsheets.diyaccounting.co.uk", "public");
const LTD_DIR = resolve(ROOT, "app", "templates", "ltd");
const LTD_GUIDE = resolve(LTD_DIR, "ltd-guide.md");
const taxData = (stem) => parseTOML(readFileSync(resolve(ROOT, "app", "data", `${stem}.toml`), "utf8"));

const { meta, body } = parseManual(readFileSync(LTD_GUIDE, "utf8"));
const headings = headingsOf(body);
const listed = readAnchorList(resolve(LTD_DIR, "ltd-guide.anchors.toml"));
const rowsOf = (table) => table.split("\n").filter((line) => line.startsWith("| ") && !line.startsWith("| -"));

describe("the Company manual's source", () => {
  it("names the product, its tax data and its download", () => {
    expect(meta).toMatchObject({ product: "ltd", taxData: "ltd", docs: "Company Accounts User Guide", videos: {} });
  });

  it("gives every heading an ltd- id that the list holds, once each", () => {
    expect(headings.every((heading) => heading.id?.startsWith("ltd-"))).toBe(true);
    expect(anchorFaults(headings, listed, "ltd")).toEqual([]);
  });

  it("names only cells inside the used range of the example Company workbooks", async () => {
    const cells = cellsOf(body).map((cell) => `${cell.sheet}!${cell.cell}`);
    expect(cells).toEqual(expect.arrayContaining(["OpenAccounts!P8", "Admin!P14", "Admin!F23", "CorporationTax!K35", "TrialBalance!EJ91"]));
    expect(await cellFaults(cellsOf(body), exampleWorkbooks(["ltd-latest"]))).toEqual([]);
  });

  it("cites only references the registry holds", () => {
    expect(referencesOf(body)).toEqual(expect.arrayContaining(["REF139", "REF795", "REF796", "REF798"]));
    expect(referenceFaults(referencesOf(body), loadReferences(PUBLIC_DIR))).toEqual([]);
  });
});

describe("the Company packages' financial years", () => {
  it("take each package's tax data from the financial year its period ends in", () => {
    expect(
      packageTaxYears(
        [
          "GB Accounts Company 2026-03-31 (Mar26) Excel 2007",
          "GB Accounts Company 2026-04-30 (Apr26) Excel 2007",
          "GB Accounts Basic Sole Trader 2021-04-05 (Apr21) Excel 2007",
        ],
        "Company",
        "ltd",
      ),
    ).toEqual(["ltd-2025", "ltd-2026"]);
  });

  it("cover every financial year the packages reach, each with a tax data file", () => {
    const years = packageTaxYears(readdirSync(resolve(ROOT, "packages")), "Company", "ltd");
    expect(years[0]).toBe("ltd-2020");
    for (const stem of years) expect(taxData(stem).financial_year.label).toBe(`FY${stem.slice(4)}`);
  });
});

describe("the Company rate tables", () => {
  it("print one rate for 2022 and the small profits rate, limits and marginal relief from 2023", () => {
    const rows = rowsOf(rateTable("ltd-corporation-tax", [taxData("ltd-2022"), taxData("ltd-2026")]));
    expect(rows.slice(1)).toEqual([
      "| 2022 | 19% | 19% | one rate | one rate | none |",
      "| 2026 | 19% | 25% | £50,000 | £250,000 | 0.015 |",
    ]);
  });

  it("print the 18% main rate to 2025 and 14% from 2026", () => {
    const rows = rowsOf(rateTable("ltd-capital-allowances", [taxData("ltd-2025"), taxData("ltd-2026")]));
    expect(rows.slice(1)).toEqual(["| 2025 | 100% | 18% | 6% |", "| 2026 | 100% | 14% | 6% |"]);
  });

  it("print 45p before 6 April 2026 and 55p from it", () => {
    const rows = rowsOf(rateTable("ltd-mileage", [taxData("ltd-2025"), taxData("ltd-2026")]));
    expect(rows.slice(1)).toEqual(["| 6 April 2025 | 45p | 25p |", "| 6 April 2026 | 55p | 25p |"]);
  });

  it("take the place of every marker in the expanded manual", () => {
    const { markdown } = manualSource(LTD_GUIDE);
    expect(markdown).not.toMatch(/\{\{(rates|table)/);
    expect(markdown).toContain("| 2026 | 19% | 25% | £50,000 | £250,000 | 0.015 |");
    expect(markdown).toContain("| 31 March | Apr | Month 01 | 31 December | 1 January | 31 March, a year later |");
    expect(markdown).toContain("| 440 | Corporation Tax chargeable - box 430 minus box 435 | `CT600!Y135` |");
  });
});

describe("the year-end table", () => {
  const rows = rowsOf(generatedTable("ltd-year-ends")).slice(1);

  it("has a row for each month a company's year can end in", () => {
    expect(rows).toHaveLength(12);
  });

  it("starts the month tabs on the month after the year end and finds April among the expenses forms", () => {
    expect(rows[2]).toBe("| 31 March | Apr | Month 01 | 31 December | 1 January | 31 March, a year later |");
    expect(rows[5]).toBe("| 30 June | Jul | Month 10 | 31 March | 1 April | 30 June, a year later |");
    expect(rows[11]).toBe("| 31 December | Jan | Month 04 | 30 September | 1 October | 31 December, a year later |");
  });

  it("dates a February year end's accounts and return by the last day of the month", () => {
    expect(rows[1]).toBe(
      "| 28 February (29 in a leap year) | Mar | Month 02 | 30 November | 1 December | 28 February (29 in a leap year), a year later |",
    );
  });

  it("is refused under a name it does not have", () => {
    expect(() => generatedTable("ltd-year-starts")).toThrow('No table is called "ltd-year-starts"');
  });
});

describe("the CT600 box table", () => {
  const form = parseTOML(readFileSync(resolve(ROOT, "app", "data", "filing", "ct600-v3.toml"), "utf8"));
  const table = generatedTable("ltd-ct600-boxes");

  it("lists every box of today's form that the CT600 sheet fills, by its current number", () => {
    expect(rowsOf(table).slice(1)).toHaveLength(form.box.filter((box) => box.sheetCell).length);
    expect(table).toContain("| 145 | Total turnover from trade | `CT600!AK66` |");
    expect(table).toContain("| 315 | Profits chargeable to Corporation Tax - box 300 minus boxes 305, 310 and 312 | `CT600!AJ110` |");
  });

  it("names only cells inside the used range of the example CT600 sheet", async () => {
    expect(await cellFaults(cellsOf(table), exampleWorkbooks(["ltd-latest"]))).toEqual([]);
  });
});

describe("the bank code letters in the manual", () => {
  const section = body.slice(body.indexOf("{#ltd-bank-codes}"));
  const manualCodes = (workbook) => {
    const row = section.split("\n").find((line) => line.startsWith(`| ${workbook} |`));
    const [, receipts, payments] = row
      .split("|")
      .map((cell) => cell.trim())
      .filter(Boolean);
    return { receipts: receipts.split(" "), payments: payments.split(" ") };
  };

  // The drop-downs of the first month tab read the code letters from row 5:
  // the receipts from column G, the payments from the column after the
  // payment amount.
  async function shippedCodes(workbook) {
    const zip = await JSZip.loadAsync(readFileSync(resolve(LTD_DIR, `${workbook}.xlsx`)));
    const sheets = await buildSheetMap(zip);
    const xml = await zip.file(sheets.get("Apr")).async("string");
    const strings = (await zip.file("xl/sharedStrings.xml").async("string"))
      .split("<si>")
      .slice(1)
      .map((item) => [...item.matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((match) => match[1]).join(""));
    const listOf = (sqref) => {
      const formula = [
        ...xml.matchAll(/<dataValidation [^>]*sqref="([^"]+)"[^>]*>\s*<formula1>\$([A-Z]+)\$5:\$([A-Z]+)\$5<\/formula1>/g),
      ].find((match) => match[1] === sqref);
      const columnNumber = (letters) => [...letters].reduce((total, letter) => total * 26 + letter.charCodeAt(0) - 64, 0);
      const [from, to] = [columnNumber(formula[2]), columnNumber(formula[3])];
      const cells = [...xml.matchAll(/<c r="([A-Z]+)5"[^>]*t="s"[^>]*><v>(\d+)<\/v><\/c>/g)];
      return cells
        .filter((cell) => columnNumber(cell[1]) >= from && columnNumber(cell[1]) <= to)
        .map((cell) => strings[Number(cell[2])].trim());
    };
    return workbook === "Cashaccount"
      ? { receipts: listOf("E6:E200"), payments: listOf("T6:T200") }
      : { receipts: listOf("E6:E200"), payments: listOf("W6:W200") };
  }

  it.each(["Currentaccount", "Savingaccount", "Creditcardaccount", "Cashaccount"])("are the drop-down lists of %s", async (workbook) => {
    expect(manualCodes(workbook)).toEqual(await shippedCodes(workbook));
  });
});

describe("the worked example's figures", () => {
  // The amount a README's expected figures table gives for a figure.
  const expected = (step, figure) => {
    const readme = readFileSync(resolve(ROOT, "examples", "cheese-shop", step, "README.md"), "utf8");
    const row = readme.split("\n").find((line) => line.startsWith(`| ${figure} |`));
    return row
      .split("|")
      .map((cell) => cell.trim())
      .filter(Boolean)
      .at(-1);
  };

  it.each(["l5", "l6", "l7"])("give %s's turnover, profit before tax and Corporation Tax as its DIYA-GL book's README does", (step) => {
    const line = body.split("\n").find((text) => text.startsWith(`| ${step.toUpperCase()} |`));
    const cells = line
      .split("|")
      .map((cell) => cell.trim())
      .filter(Boolean);
    expect(cells.slice(-3)).toEqual([
      expected(step, "Turnover"),
      expected(step, "Profit before tax"),
      expected(step, "Corporation Tax, CT600 box 440"),
    ]);
  });

  it("give L6's first VAT quarter as its README does", () => {
    const readme = readFileSync(resolve(ROOT, "examples", "cheese-shop", "l6", "README.md"), "utf8");
    const [, , box1, box4, box5, box6, box7] = readme
      .split("\n")
      .find((line) => line.startsWith("| 2026-06-30 |"))
      .split("|")
      .map((cell) => cell.trim())
      .filter(Boolean);
    const boxes = Object.fromEntries(
      body
        .split("\n")
        .filter((line) => /^\| [1-9] [A-Z]/.test(line))
        .map((line) => {
          const cells = line
            .split("|")
            .map((cell) => cell.trim())
            .filter(Boolean);
          return [cells[0].split(" ")[0], cells.at(-1)];
        }),
    );
    expect([boxes["1"], boxes["4"], boxes["5"], boxes["6"], boxes["7"]]).toEqual([box1, box4, box5, box6, box7]);
  });

  it("give L7's published figures as its README does", () => {
    const line = body.split("\n").find((text) => text.startsWith("Check, for L7:"));
    for (const figure of ["Turnover", "Gross profit", "Profit before tax", "Profit after tax", "Net assets"]) {
      expect(line).toContain(expected("l7", figure));
    }
  });
});

describe("the Company manual's web page and downloads", () => {
  let committed;
  let page;
  beforeAll(() => {
    committed = JSON.parse(readFileSync(resolve(PUBLIC_DIR, "guides", "ltd.index.json"), "utf8"));
    page = readFileSync(resolve(PUBLIC_DIR, "guides", "ltd.html"), "utf8");
  });

  it("has the sidecar the build writes from the manual as it stands", () => {
    expect(committed).toEqual(JSON.parse(JSON.stringify(sidecarOf(body, { meta, pageUrl: pageUrlOf("ltd") }))));
    expect(committed.sections.map((section) => section.anchor)).toEqual(listed);
  });

  it("answers where the director's loan tax goes with its anchor, cells and source", () => {
    const section = committed.sections.find((record) => record.anchor === "ltd-directors-loan");
    expect(section).toMatchObject({
      url: "https://spreadsheets.diyaccounting.co.uk/guides/ltd.html#ltd-directors-loan",
      cells: ["OpenAccounts!E30", "CT600!AJ149"],
      references: ["REF796", "REF212"],
    });
  });

  it("carries every listed id as an anchor and links the two downloads", () => {
    for (const id of listed) expect(page).toContain(`id="${id}"`);
    expect(page).toContain('href="../docs/Company%20Accounts%20User%20Guide.pdf"');
    expect(page).toContain('href="../docs/Company%20Accounts%20User%20Guide.docx"');
  });

  it("lists the Company guide as built, and no CT600 or Double Entry guide", () => {
    const manifest = JSON.parse(readFileSync(resolve(PUBLIC_DIR, "docs", MANIFEST_FILE), "utf8"));
    const titles = manifest.documents.map((document) => document.title);
    expect(manifest.documents.find((document) => document.title === "Company Accounts User Guide").built).toBe(true);
    expect(titles).not.toContain("CT600 User Guide");
    expect(titles).not.toContain("Double Entry Accounts Guide");
    expect(readdirSync(resolve(PUBLIC_DIR, "docs")).filter((file) => /^(CT600|Double Entry)/.test(file))).toEqual([]);
  });
});
