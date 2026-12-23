// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// manual-next-year.test.js — the manuals' month end, year end, quarterly
// update, filing and next year sections, against the cheese shop ladder. Each
// row of a carry-forward table names this year's closing cell, next year's
// opening cell and the figure carried: the workbooks written from one step and
// the step after it hold that figure in those two cells.

import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import JSZip from "jszip";
import { parse as parseTOML } from "smol-toml";

import { parseManual, headingsOf } from "../lib/manual.js";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { saveWorkbookFiles } from "../lib/product-workbook.js";
import { rollForward } from "../lib/diya-gl-roll-forward.js";
import { buildSheetMap, loadSharedStrings, readCellValue } from "../lib/spreadsheet-runner.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const TEMPLATES = resolve(ROOT, "app", "templates");
const PUBLIC_DIR = resolve(ROOT, "web", "spreadsheets.diyaccounting.co.uk", "public");
const HUB = "Financialaccounts.xlsx";

const manualOf = (path) => parseManual(readFileSync(resolve(TEMPLATES, path), "utf8"));
const se = manualOf("se/se-guide.md");
const ltd = manualOf("ltd/ltd-guide.md");
const taxi = manualOf("taxi/taxi-guide.md");
const bst = manualOf("bst/bst-guide.md");
const walkThrough = manualOf("bst/bst-getting-started.md");

// A section's text under its heading id, to the next heading of any level.
function sectionOf({ body }, id) {
  const headings = headingsOf(body);
  const at = headings.findIndex((heading) => heading.id === id);
  if (at < 0) throw new Error(`No heading carries the id ${id}`);
  const lines = body.split("\n");
  return lines.slice(headings[at].line, at + 1 < headings.length ? headings[at + 1].line - 1 : lines.length).join("\n");
}

const cellsOfRow = (line) =>
  line
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((cell) => cell.trim());

// The rows of the table whose header row starts with these headings.
function tableOf(text, ...headings) {
  const lines = text.split("\n");
  const at = lines.findIndex((line) => line.startsWith("|") && headings.every((heading, index) => cellsOfRow(line)[index] === heading));
  if (at < 0) throw new Error(`No table starts with ${headings.join(", ")}`);
  const rows = [];
  for (let i = at + 2; lines[i]?.startsWith("|"); i++) rows.push(cellsOfRow(lines[i]));
  return rows;
}

const columnNumber = (letters) => [...letters].reduce((total, letter) => total * 26 + letter.charCodeAt(0) - 64, 0);
function columnLetters(number) {
  let letters = "";
  for (let n = number; n > 0; n = Math.floor((n - 1) / 26)) letters = String.fromCharCode(65 + ((n - 1) % 26)) + letters;
  return letters;
}

// The cells one table entry names, each with its workbook: `Sheet!A1`, or
// `Sheet!A1` to `Sheet!A5`, after the file's name when it is not the hub.
function cellsNamed(entry) {
  const workbook = entry.match(/`?([A-Z][a-z]+\.xlsx)`?/)?.[1] || HUB;
  const named = [...entry.matchAll(/`([^`!]+)!([A-Z]+)([0-9]+)`/g)].map(([, sheet, column, row]) => ({ sheet, column, row: Number(row) }));
  if (named.length === 1) return [{ workbook, sheet: named[0].sheet, cell: `${named[0].column}${named[0].row}` }];
  const [from, to] = named;
  const cells = [];
  for (let column = columnNumber(from.column); column <= columnNumber(to.column); column++) {
    for (let row = from.row; row <= to.row; row++) cells.push({ workbook, sheet: from.sheet, cell: `${columnLetters(column)}${row}` });
  }
  return cells;
}

const amount = (text) => Number(text.replace(/,/g, ""));
const isAmount = (text) => /^-?[\d,]+(\.\d+)?$/.test(text);

// A step's workbooks as the package writer saves them, read by cell.
async function workbooksOf(step) {
  const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "cheese-shop", step));
  const { files } = await saveWorkbookFiles(book, lines);
  const open = new Map();
  for (const file of files.filter((one) => one.name.endsWith(".xlsx"))) {
    const zip = await JSZip.loadAsync(file.bytes);
    open.set(file.name, { zip, sheets: await buildSheetMap(zip), strings: await loadSharedStrings(zip) });
  }
  const only = open.size === 1 ? [...open.keys()][0] : null;
  return async ({ workbook = HUB, sheet, cell }) => {
    const { zip, sheets, strings } = open.get(only || workbook);
    const value = readCellValue(await zip.file(sheets.get(sheet)).async("string"), cell, strings);
    return value === null || value === undefined || String(value).trim() === "" ? 0 : value;
  };
}

const steps = {};
beforeAll(async () => {
  for (const step of ["l1", "l2", "l3", "l5", "l6", "l8"]) steps[step] = await workbooksOf(step);
}, 300000);

// The figure of each row in this year's closing cells and next year's opening
// cells. A creditor's or a reserve's closing balance has the opposite sign.
async function carried([, closing, opening, example], thisYear, nextYear) {
  const from = cellsNamed(closing);
  const to = cellsNamed(opening);
  expect(to.length, opening).toBe(from.length);
  const closed = [];
  const opened = [];
  for (let i = 0; i < from.length; i++) {
    closed.push(Math.abs(Number(await steps[thisYear](from[i]))));
    opened.push(Number(await steps[nextYear](to[i])));
  }
  const expected = example.endsWith(" in all") ? null : example.split(";").map((part) => amount(part.trim()));
  return { closed, opened, expected };
}

describe("the Self Employed manual's next year table", () => {
  const rows = tableOf(sectionOf(se, "se-next-year"), "Figure", "This year's cell", "Next year's cell", "L2 to L3");

  it("carries the bank, the till, the stock, both lists of unpaid invoices, three fixed assets and the losses of each return", () => {
    expect(rows).toHaveLength(16);
  });

  it("takes the losses of the full return from box 80, and those of the short return from the short return's own total", async () => {
    const losses = rows.filter(([figure]) => figure.startsWith("Losses still to use"));
    expect(losses.map(([figure, closing]) => [/full|short/.exec(figure)[0], cellsNamed(closing)[0]])).toEqual([
      ["full", { workbook: HUB, sheet: "SE Full", cell: "O224" }],
      ["short", { workbook: HUB, sheet: "Business Details", cell: "O55" }],
    ]);
    expect(String(await steps.l2({ sheet: "SE Full", cell: "N221" }))).toContain("Total loss to carry forward");
    expect(String(await steps.l2({ sheet: "Business Details", cell: "N52" }))).toContain("Total loss carried forward to future years");
  });

  it.each(rows.map((row) => [row[0], row]))("%s: L2's closing cell and L3's opening cell hold the figure printed", async (_name, row) => {
    const { closed, opened, expected } = await carried(row, "l2", "l3");
    closed.forEach((figure, i) => expect(figure).toBeCloseTo(expected[i], 2));
    opened.forEach((figure, i) => expect(figure).toBeCloseTo(expected[i], 2));
  });

  it("names check cells that agree in L3", async () => {
    const text = sectionOf(se, "se-next-year");
    expect(text).toContain("Check: `FAreconciliation!E15` reads 0.");
    const at = (step, sheet, cell) => steps[step]({ workbook: "Fixedassets.xlsx", sheet, cell });
    expect(await at("l3", "FAreconciliation", "E15")).toBe(0);
    expect(await at("l3", "Schedule", "E57")).toBe(await at("l2", "Schedule", "E1"));
    expect(await at("l3", "Schedule", "F57")).toBe(await at("l2", "Schedule", "J1"));
    expect(text).toContain("Example: 9,600 and 3,960.");
    expect([await at("l3", "Schedule", "E57"), await at("l3", "Schedule", "F57")]).toEqual([9600, 3960]);
  });

  it("gives the rows of each kind of asset in the existing section of the Schedule", async () => {
    const zip = await JSZip.loadAsync(readFileSync(resolve(TEMPLATES, "se", "Fixedassets.xlsx")));
    const xml = await zip.file((await buildSheetMap(zip)).get("Schedule")).async("string");
    const totals = [...xml.matchAll(/<c r="E(11|19|27|35|55)"[^>]*><f>SUM\(E(\d+):E(\d+)\)<\/f>/g)].map((match) => [match[2], match[3]]);
    const named = tableOf(sectionOf(se, "se-next-year"), "Kind of asset").map(([, range]) => range.match(/\d+/g));
    expect(named.slice(0, 4)).toEqual(totals.slice(0, 4));
    expect([named[4][0], named[5][1]]).toEqual(totals[4]);
  });
});

describe("the Company manual's next year table", () => {
  const text = sectionOf(ltd, "ltd-next-year");
  const rows = tableOf(text, "Figure", "This year's cell", "Next year's cell", "L5 to L6");

  it.each(rows.map((row) => [row[0], row]))("%s: L5's closing cell and L6's opening cell hold the figure printed", async (_name, row) => {
    const { closed, opened, expected } = await carried(row, "l5", "l6");
    opened.forEach((figure, i) => expect(figure, `${row[2]} [${i}]`).toBeCloseTo(closed[i], 2));
    if (expected) opened.forEach((figure, i) => expect(figure).toBeCloseTo(expected[i], 2));
    else expect(opened.reduce((sum, figure) => sum + figure, 0)).toBeCloseTo(amount(row[3].replace(" in all", "")), 2);
  });

  it("covers every opening balance L6 holds", async () => {
    const named = new Set(rows.flatMap((row) => cellsNamed(row[2])).map(({ workbook, sheet, cell }) => `${workbook}!${sheet}!${cell}`));
    const inputs = [..."GHIJKLMNOPQR"].map((column) => `${column}13`);
    inputs.push("E13", "E15", "E16", "E17", "G18", "H18", "I18", "J18", "E18", "G26", "H26", "I26");
    for (let row = 20; row <= 40; row++) if (row !== 37) inputs.push(`E${row}`);
    for (const cell of inputs) {
      if (Number(await steps.l6({ sheet: "OpenAccounts", cell })) !== 0) expect(named, cell).toContain(`${HUB}!OpenAccounts!${cell}`);
    }
  });

  it("lists as nil in the example only balances that L5 closes at nil", async () => {
    const nil = tableOf(text.slice(text.indexOf("These lines are nil")), "Figure", "This year's cell", "Next year's cell");
    expect(nil).toHaveLength(13);
    for (const [name, closing] of nil) {
      for (const [, sheet, cell] of closing.matchAll(/`([^`!]+)!([A-Z]+[0-9]+)`/g)) {
        expect(Number(await steps.l5({ sheet, cell })), name).toBeCloseTo(0, 2);
      }
    }
  });

  it("says which closing balances carry a minus sign, as the trial balance shows them", async () => {
    const balance = async (row) => Number(await steps.l5({ sheet: "TrialBalance", cell: `EJ${row}` }));
    for (const row of [12, 14, 15, 28, 34, 35, 42, 43]) expect(await balance(row), `EJ${row}`).toBeLessThan(0);
    for (const row of [7, 9, 10, 19, 20, 22, 25]) expect(await balance(row), `EJ${row}`).toBeGreaterThan(0);
  });

  it("names check cells that read 0, and a retained profit that agrees, in L6", async () => {
    for (const cell of ["E37", "B13", "B18", "B26"]) {
      expect(text).toContain(`\`OpenAccounts!${cell}\``);
      expect(Number(await steps.l6({ sheet: "OpenAccounts", cell }))).toBeCloseTo(0, 2);
    }
    expect(Number(await steps.l6({ sheet: "OpenAccounts", cell: "G85" }))).toBeCloseTo(
      Number(await steps.l5({ sheet: "PubP&L", cell: "F54" })),
      2,
    );
    for (const [workbook, sheet] of [
      ["Sales.xlsx", "OpeningDebtors"],
      ["Purchases.xlsx", "OpeningCreditors"],
    ]) {
      expect(await steps.l6({ workbook, sheet, cell: "F1" })).toBe(await steps.l6({ workbook, sheet, cell: "C1" }));
    }
  });
});

describe("the Taxi Driver manual's next year table", () => {
  const text = sectionOf(taxi, "taxi-next-year");
  const rows = tableOf(text, "Figure", "This year's cell", "Next year's cell", "Example (L8)");

  it.each(rows.map((row) => [row[0], row]))("%s: L8's closing cell holds the figure printed", async (_name, [, closing, , example]) => {
    const [cell] = cellsNamed(closing);
    const value = await steps.l8(cell);
    if (isAmount(example)) expect(Number(value)).toBeCloseTo(amount(example), 2);
    else expect(value).toBe(example);
  });

  it("opens the van on its cost, its mark and the tax value the engine rolls forward", () => {
    const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "cheese-shop", "l8"));
    const rates = parseTOML(readFileSync(resolve(ROOT, "app", "data", "se-2026-2027.toml"), "utf8"));
    const [van] = rollForward(book, lines, rates).book.fixedAssets;
    const figure = (name) => rows.find((row) => row[0] === name)[3];
    expect(van.cost).toBe(amount(figure("The van's cost")));
    expect(van.taxWrittenDownValue).toBe(amount(figure("The van's written down value")));
    expect(van.description).toBe(figure("The van's description"));
  });

  it("types into input cells of the workbook, never over a formula", async () => {
    const zip = await JSZip.loadAsync(readFileSync(resolve(TEMPLATES, "taxi", "taxi-excel.xlsx")));
    const sheets = await buildSheetMap(zip);
    for (const { sheet, cell } of rows.flatMap((row) => cellsNamed(row[2]))) {
      const xml = await zip.file(sheets.get(sheet)).async("string");
      const found = xml.match(new RegExp(`<c r="${cell}"(?:[^>]*/>|[^>]*>(.*?)</c>)`));
      expect(found?.[1] || "", `${sheet}!${cell}`).not.toContain("<f");
    }
  });
});

describe("the walk-through's next year step", () => {
  const rows = tableOf(sectionOf(walkThrough, "bst-start-next-year"), "Next year's cell", "Type");
  const typed = Object.fromEntries(rows.map(([cell, value]) => [cell.replaceAll("`", ""), amount(value)]));

  it("carries L1's closing stock and unpaid March invoices, the figures L2 opens on", async () => {
    expect(typed).toEqual({ "PurchasesStock!D5": 5200, "Debtors & Creditors!C3": 640, "Debtors & Creditors!F3": 2040 });
    expect(await steps.l1({ sheet: "PurchasesStock", cell: "D30" })).toBe(typed["PurchasesStock!D5"]);
    expect(await steps.l1({ sheet: "SalesMar", cell: "H6" })).toBe(typed["Debtors & Creditors!C3"]);
    expect(await steps.l1({ sheet: "PurchasesMar", cell: "H6" })).toBe(typed["Debtors & Creditors!F3"]);
    expect(await steps.l2({ sheet: "StockControl", cell: "AB6" })).toBe(typed["PurchasesStock!D5"]);
    expect(await steps.l2({ workbook: "Sales.xlsx", sheet: "OpeningDebtors", cell: "G1" })).toBe(typed["Debtors & Creditors!C3"]);
    expect(await steps.l2({ workbook: "Purchases.xlsx", sheet: "OpeningCreditors", cell: "G1" })).toBe(typed["Debtors & Creditors!F3"]);
  });
});

describe("the Self Employed year end", () => {
  it("prints each tax return box's figure as L2's workbook holds it in the short and the full pages", async () => {
    const rows = tableOf(sectionOf(se, "se-year-end-tax-return"), "Figure", "Short pages: box and cell");
    for (const [name, short, full, example] of rows) {
      const shown = [short, full].map((entry) => cellsNamed(entry)[0]);
      const figures = example.match(/[\d,]+/g).map(amount);
      expect(Number(await steps.l2(shown[0])), `${name}, short`).toBe(figures[0]);
      expect(Number(await steps.l2(shown[1])), `${name}, full`).toBe(figures.at(-1));
    }
  });

  it("names the box of each cell as the sheets number them", async () => {
    // The number of the box a figure cell belongs to stands above it, in column A or column L.
    const boxAbove = async (sheet, cell) => {
      const [, column, row] = cell.match(/^([A-Z]+)(\d+)$/);
      for (let r = Number(row); r > Number(row) - 10; r--) {
        const box = await steps.l2({ sheet, cell: `${column === "D" ? "A" : "L"}${r}` });
        if (Number(box) > 0) return Number(box);
      }
      return null;
    };
    for (const [, short, full] of tableOf(sectionOf(se, "se-year-end-tax-return"), "Figure", "Short pages: box and cell")) {
      for (const entry of [short, full]) {
        const [{ sheet, cell }] = cellsNamed(entry);
        expect(await boxAbove(sheet, cell), `${sheet}!${cell}`).toBe(Number(entry.match(/^\d+/)[0]));
      }
    }
  });

  it("prints the stock, the cost of sales, the unpaid invoices and the allowances of L2", async () => {
    expect(sectionOf(se, "se-year-end-stock")).toContain("Example: 5,600.");
    expect(await steps.l2({ sheet: "StockControl", cell: "AB30" })).toBe(5600);
    expect(await steps.l2({ sheet: "Profit & Loss Account", cell: "B17" })).toBe(47250);
    const invoices = sectionOf(se, "se-year-end-unpaid-invoices");
    expect(invoices).toContain("Lantern Tea Room, CCS-112, 780.");
    expect(invoices).toContain("Big Cheese Wholesale, BCW-4212, 3,330.");
    expect(await steps.l2({ workbook: "Sales.xlsx", sheet: "ClosingDebtors", cell: "M1" })).toBe(780);
    expect(await steps.l2({ workbook: "Purchases.xlsx", sheet: "ClosingCreditors", cell: "M1" })).toBe(3330);
    expect(sectionOf(se, "se-year-end-fixed-assets")).toContain("`Schedule!Q1` (2,100)");
    expect(await steps.l2({ workbook: "Fixedassets.xlsx", sheet: "Schedule", cell: "Q1" })).toBe(2100);
  });

  it("dates the return and its payments for the 2026-27 tax year, with L2's bill", async () => {
    const dates = sectionOf(se, "se-year-end-dates");
    for (const date of ["5 April 2027", "31 October 2027", "31 January 2028", "31 July 2028"]) expect(dates).toContain(`| ${date} |`);
    expect(await steps.l2({ sheet: "Income Tax", cell: "E18" })).toBeCloseTo(3986.84, 2);
    expect(await steps.l2({ sheet: "Income Tax", cell: "E26" })).toBeCloseTo(1993.42, 2);
    expect(dates).toContain("3,986.84 and 1,993.42");
  });
});

describe("quarterly updates in the Self Employed manual", () => {
  it("adds VitalTax's quarters up to each update, as L2's workbook holds them", async () => {
    const rows = tableOf(sectionOf(se, "se-mtd-vitaltax"), "Update", "Period", "Columns to add");
    const quarters = [];
    for (const column of "CDEF") quarters.push(Number(await steps.l2({ sheet: "VitalTax", cell: `${column}5` })));
    const toDate = quarters.map((_, i) => quarters.slice(0, i + 1).reduce((sum, figure) => sum + figure, 0));
    expect(rows.map((row) => amount(row[3]))).toEqual(toDate);
    expect(await steps.l2({ sheet: "VitalTax", cell: "G5" })).toBe(toDate[3]);
    expect(rows.map((row) => row[4])).toEqual(["7 August", "7 November", "7 February", "7 May"]);
  });

  it("takes depreciation out of the total expenses, which leaves box 20 of the short pages", async () => {
    const text = sectionOf(se, "se-mtd-vitaltax");
    const total = Number(await steps.l2({ sheet: "VitalTax", cell: "G29" }));
    const depreciation = Number(await steps.l2({ sheet: "VitalTax", cell: "G26" }));
    expect(await steps.l2({ sheet: "SE Short", cell: "O64" })).toBe(total - depreciation);
    for (const figure of [total, depreciation, total - depreciation]) expect(text).toContain(figure.toLocaleString("en-GB"));
  });

  it("says who must send them and from which year, each limit with its source", () => {
    const text = sectionOf(se, "se-mtd-who");
    expect(tableOf(text, "Tax return for")).toEqual([
      ["2024-25", "£50,000", "6 April 2026"],
      ["2025-26", "£30,000", "6 April 2027"],
      ["2026-27", "£20,000", "6 April 2028"],
    ]);
    for (const id of ["REF606", "REF812", "REF813"]) expect(text).toContain(`[^${id}]`);
  });
});

describe("a month end list", () => {
  it.each([
    ["Basic Sole Trader", bst, "bst-month-end"],
    ["Self Employed", se, "se-month-end"],
    ["Company", ltd, "ltd-month-end"],
    ["Taxi Driver", taxi, "taxi-month-end"],
  ])("is in the %s manual, as numbered steps", (_name, manual, id) => {
    const steps = sectionOf(manual, id)
      .split("\n")
      .filter((line) => /^\d+\. /.test(line));
    expect(steps.length).toBeGreaterThanOrEqual(5);
  });
});

describe("filing from a spreadsheet", () => {
  const FORM = "https://submit.diyaccounting.co.uk/hmrc/vat/submitVat.html";
  const videos = JSON.parse(readFileSync(resolve(PUBLIC_DIR, "guides", "help-videos.json"), "utf8"));

  it.each([
    ["Self Employed VAT return", se, "se-vat-filing", "vat-from-excel-self-employed"],
    ["Company VAT return", ltd, "ltd-filing-vat", "vat-from-excel-company"],
    ["Company accounts", ltd, "ltd-filing-accounts", "accounts-and-tax-from-excel-company"],
  ])("links the %s video from its section, its sidecar record and the help page", (_name, manual, id, video) => {
    expect(sectionOf(manual, id)).toContain(`https://submit.diyaccounting.co.uk/watch/${video}`);
    expect(manual.meta.videos[id]).toBe(video);
    expect(videos.filter((one) => one.id === video).map((one) => one.product)).toEqual([manual.meta.product]);
  });

  it.each([
    ["Self Employed", se, "se-vat-filing"],
    ["Company", ltd, "ltd-filing-vat"],
  ])("sends the %s package's zip file to Submit's VAT return form", (_name, manual, id) => {
    const text = sectionOf(manual, id);
    expect(text).toContain(`<${FORM}>`);
    expect(text).toContain("Drop the zip file");
    expect(manual.body).not.toContain("vat-return-from-a-spreadsheet.html");
  });

  it("puts the workbook route before the assistant's in the Self Employed manual", () => {
    expect(se.body.indexOf(FORM)).toBeLessThan(se.body.indexOf("`derive_vat_return`"));
  });
});

describe("the Company's opening balance sheet", () => {
  it("names the download page's controls as the page labels them", () => {
    const page = readFileSync(resolve(PUBLIC_DIR, "download.html"), "utf8");
    const script = readFileSync(resolve(PUBLIC_DIR, "lib", "generate-package.js"), "utf8");
    const text = sectionOf(ltd, "ltd-opening-balance-sheet");
    for (const label of ["Find your company to see its year ends", "Find company", "Generate"]) {
      expect(text).toContain(`"${label}"`);
      expect(page).toContain(`>${label}<`);
    }
    expect(text).toContain('"Download without donating"');
    expect(script).toContain('"Download without donating"');
  });
});
