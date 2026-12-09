// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// workbook-integrity.test.js — every template, every committed package
// workbook and every workbook written from a fixture book of each product
// holds none of the faults Excel repairs on open: a part without a content
// type, a relationship to a missing part, a calc chain entry without its
// formula, an index past its table, an absolute path, an external link whose
// sheet names differ from its target's, or a defined name on a missing sheet.
// Each rule is first shown to catch its fault in a template copy.
//
// The Company workbooks carry two faults the rules find today, each landing
// as an expected failure until the templates are fixed: the links to
// Financialaccounts list 12 of its 13 sheets (no Journals) and its link to
// Fixedassets 5 of 6 (no Loans); and Financialaccounts' data connection to
// expensesform names the folder the template was saved in.
//
// The calc chain rule is left out of the template and package sweeps, which
// calc-chain-guard.test.js already makes over the same files.

import { describe, it, expect, beforeAll } from "vitest";
import JSZip from "jszip";
import { existsSync, readdirSync, readFileSync } from "fs";
import { dirname, join, resolve } from "path";
import { fileURLToPath } from "url";

import { INTEGRITY_RULES, workbookProblems } from "../lib/workbook-integrity.js";
import { buildSheetMap } from "../lib/xlsx-parts.js";
import { productBook, writtenWorkbooks } from "./helpers/workbook-integrity-books.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const TEMPLATES_DIR = join(ROOT, "app", "templates");
const PACKAGES_DIR = join(ROOT, "packages");
const SWEEP_RULES = Object.keys(INTEGRITY_RULES).filter((rule) => rule !== "calcChain");

// The faults the rules find in a Company workbook today.
const COMPANY_LINKS_TO_HUB = [
  "Sales.xlsx",
  "Purchases.xlsx",
  "Currentaccount.xlsx",
  "Savingaccount.xlsx",
  "Cashaccount.xlsx",
  "Creditcardaccount.xlsx",
  "Vatreturns.xlsx",
  "Fixedassets.xlsx",
];
function knownFaultsOf(isCompany, fileName) {
  if (!isCompany) return [];
  const faults = [];
  if (COMPANY_LINKS_TO_HUB.includes(fileName)) {
    faults.push({ rule: "externalLinkSheets", says: "the link to Financialaccounts.xlsx leaves out its sheet Journals" });
  }
  if (fileName === "Financialaccounts.xlsx") {
    faults.push({ rule: "externalLinkSheets", says: "the link to Fixedassets.xlsx leaves out its sheet Loans" });
    faults.push({ rule: "absolutePaths", says: "xl/connections.xml: absolute path" });
  }
  return faults;
}
const isKnown = (faults, problem) => faults.some((fault) => problem.startsWith(`${fault.rule}: `) && problem.endsWith(fault.says));

async function loadSet(dir, names) {
  const zips = new Map();
  for (const name of names) zips.set(name, await JSZip.loadAsync(readFileSync(join(dir, name))));
  return zips;
}

const xlsxIn = (dir) =>
  readdirSync(dir)
    .filter((file) => file.endsWith(".xlsx"))
    .sort();

// Each workbook of a set: one case that it passes every rule but its known
// faults, and one expected failure per known fault.
function sweepSet(label, isCompany, loadZips, rules) {
  let zips;
  let problems;
  beforeAll(async () => {
    zips = await loadZips();
    problems = new Map();
    for (const [name, zip] of zips) problems.set(name, await workbookProblems(zip, { siblings: zips, rules }));
  }, 300000);

  it(`${label}: every workbook passes every rule but its known faults`, () => {
    expect(zips.size).toBeGreaterThan(0);
    const unexpected = [];
    for (const [name, found] of problems) {
      for (const problem of found) if (!isKnown(knownFaultsOf(isCompany, name), problem)) unexpected.push(`${name}: ${problem}`);
    }
    expect(unexpected).toEqual([]);
  });

  if (isCompany) {
    it.fails(`${label}: every external link lists all of its target's sheets`, () => {
      const found = [...problems].flatMap(([name, list]) =>
        list.filter((p) => p.startsWith("externalLinkSheets: ")).map((p) => `${name}: ${p}`),
      );
      expect(found).toEqual([]);
    });
    it.fails(`${label}: Financialaccounts names no absolute path`, () => {
      expect(problems.get("Financialaccounts.xlsx").filter((p) => p.startsWith("absolutePaths: "))).toEqual([]);
    });
  }
}

describe("the template workbooks", () => {
  for (const product of readdirSync(TEMPLATES_DIR, { withFileTypes: true }).filter((entry) => entry.isDirectory())) {
    const dir = join(TEMPLATES_DIR, product.name);
    describe(product.name, () =>
      sweepSet(`templates/${product.name}`, product.name === "ltd", () => loadSet(dir, xlsxIn(dir)), SWEEP_RULES),
    );
  }
});

describe("every committed package", () => {
  const packages = existsSync(PACKAGES_DIR)
    ? readdirSync(PACKAGES_DIR, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && !existsSync(join(PACKAGES_DIR, entry.name, "DO NOT USE - WORK IN PROGRESS.txt")))
        .map((entry) => entry.name)
        .sort()
    : [];

  it("are found", () => {
    expect(packages.length).toBeGreaterThan(0);
  });

  for (const name of packages) {
    const dir = join(PACKAGES_DIR, name);
    describe(name, () => sweepSet(name, /Company/.test(name), () => loadSet(dir, xlsxIn(dir)), SWEEP_RULES));
  }
});

describe("the workbooks written from a fixture book", () => {
  for (const product of ["ltd", "se", "bst", "taxi"]) {
    describe(product, () =>
      sweepSet(
        `written ${product}`,
        product === "ltd",
        async () => {
          const { book, lines } = productBook(product);
          const zips = new Map();
          for (const [name, bytes] of await writtenWorkbooks(book, lines)) {
            if (name.endsWith(".xlsx")) zips.set(name, await JSZip.loadAsync(bytes));
          }
          return zips;
        },
        Object.keys(INTEGRITY_RULES),
      ),
    );
  }
});

// ── Each rule catches its fault ─────────────────────────────────────────

const SE = join(TEMPLATES_DIR, "se");
const loadTemplate = async (name) => JSZip.loadAsync(readFileSync(join(SE, name)));

async function sheetPath(zip, sheet) {
  return (await buildSheetMap(zip)).get(sheet);
}

async function edit(zip, path, change) {
  zip.file(path, change(await zip.file(path).async("string")));
}

// A copy of the Self Employed Financialaccounts, which the rules pass, with
// its sibling Fixedassets for the external link rule.
async function cleanHub() {
  const hub = await loadTemplate("Financialaccounts.xlsx");
  const siblings = new Map([
    ["Financialaccounts.xlsx", hub],
    ["Fixedassets.xlsx", await loadTemplate("Fixedassets.xlsx")],
  ]);
  return { hub, siblings };
}

describe("each rule catches the fault it is written for", () => {
  it("passes the untouched Self Employed Financialaccounts on every rule", async () => {
    const { hub, siblings } = await cleanHub();
    expect(await workbookProblems(hub, { siblings })).toEqual([]);
  });

  it("contentTypes: a part with no content type, and an override naming a missing part", async () => {
    const { hub } = await cleanHub();
    hub.file("xl/media/stray.emf", "x");
    await edit(hub, "[Content_Types].xml", (xml) =>
      xml.replace("</Types>", '<Override PartName="/xl/missing.xml" ContentType="application/xml"/></Types>'),
    );
    expect(await workbookProblems(hub, { rules: ["contentTypes"] })).toEqual([
      "contentTypes: [Content_Types].xml names /xl/missing.xml, which the file does not hold",
      "contentTypes: xl/media/stray.emf has no content type",
    ]);
  });

  it("relationships: a sheet relationship to a part the file does not hold", async () => {
    const { hub } = await cleanHub();
    await edit(hub, "xl/worksheets/_rels/sheet1.xml.rels", (xml) =>
      xml.replace("../printerSettings/printerSettings1.bin", "../printerSettings/printerSettings99.bin"),
    );
    expect(await workbookProblems(hub, { rules: ["relationships"] })).toEqual([
      "relationships: xl/worksheets/_rels/sheet1.xml.rels: relationship rId1 targets xl/printerSettings/printerSettings99.bin, which the file does not hold",
    ]);
  });

  it("calcChain: chained cells whose formulas are gone", async () => {
    const { hub } = await cleanHub();
    await edit(hub, await sheetPath(hub, "Admin"), (xml) => xml.replace(/<f>[^<]*<\/f>|<f\s[^>]*\/>|<f\s[^>]*>[^<]*<\/f>/g, ""));
    const problems = await workbookProblems(hub, { rules: ["calcChain"] });
    expect(problems.length).toBeGreaterThan(0);
    expect(problems.every((problem) => problem.startsWith("calcChain: ") && problem.endsWith("names a cell with no formula"))).toBe(true);
  });

  it("indexes: a style past the cell styles, a shared string past the table, a number format styles.xml does not define", async () => {
    const { hub } = await cleanHub();
    const path = await sheetPath(hub, "Admin");
    await edit(hub, path, (xml) => xml.replace(/<c r="([A-Z]+\d+)" s="\d+"/, '<c r="$1" s="99999"'));
    await edit(hub, path, (xml) => xml.replace(/(<c r="[A-Z]+\d+"[^>]*t="s"[^>]*><v>)\d+(<\/v>)/, "$1999999$2"));
    await edit(hub, "xl/styles.xml", (xml) => xml.replace(/(<cellXfs[^>]*>\s*<xf\s[^>]*?)numFmtId="\d+"/, '$1numFmtId="999"'));
    const problems = await workbookProblems(hub, { rules: ["indexes"] });
    expect(problems.map((problem) => problem.replace(/![A-Z]+\d+/, "!cell"))).toEqual([
      "indexes: xl/styles.xml: cell style 0 uses number format 999, which styles.xml does not define",
      expect.stringMatching(new RegExp(`^indexes: ${path}!cell: style 99999 is past the \\d+ cell styles$`)),
      expect.stringMatching(new RegExp(`^indexes: ${path}!cell: shared string 999999 is past the \\d+ shared strings$`)),
    ]);
  });

  it("absolutePaths: an alternate URL, a file:/// URL and a Windows folder", async () => {
    const { hub } = await cleanHub();
    await edit(hub, "xl/externalLinks/externalLink1.xml", (xml) =>
      xml.replace("</externalLink>", '<xxl21:alternateUrls xmlns:xxl21="x"/></externalLink>'),
    );
    await edit(hub, "xl/externalLinks/externalLink2.xml", (xml) =>
      xml.replace("</externalLink>", "<x>file:///Users/author/Sales.xlsx</x></externalLink>"),
    );
    await edit(hub, "xl/workbook.xml", (xml) => xml.replace("</workbook>", '<x a="C:\\Users\\author\\Accounts"/></workbook>'));
    expect(await workbookProblems(hub, { rules: ["absolutePaths"] })).toEqual([
      "absolutePaths: xl/externalLinks/externalLink1.xml: alternateUrls",
      "absolutePaths: xl/externalLinks/externalLink2.xml: file:/// URL",
      "absolutePaths: xl/workbook.xml: absolute path",
    ]);
  });

  it("externalLinkSheets: a link to Fixedassets that leaves out one of its sheets", async () => {
    const { hub, siblings } = await cleanHub();
    await edit(hub, "xl/externalLinks/externalLink1.xml", (xml) => xml.replace('<sheetName val="HPfinance"/>', ""));
    expect(await workbookProblems(hub, { siblings, rules: ["externalLinkSheets"] })).toEqual([
      "externalLinkSheets: xl/externalLinks/externalLink1.xml: the link to Fixedassets.xlsx leaves out its sheet HPfinance",
    ]);
  });

  it("externalLinkSheets: a link that names a sheet its target does not have, in any order", async () => {
    const { hub, siblings } = await cleanHub();
    await edit(hub, "xl/externalLinks/externalLink1.xml", (xml) =>
      xml
        .replace('<sheetName val="Schedule"/>', "")
        .replace('<sheetName val="HPfinance"/>', '<sheetName val="HPfinance"/><sheetName val="Schedule"/><sheetName val="Ghost"/>'),
    );
    expect(await workbookProblems(hub, { siblings, rules: ["externalLinkSheets"] })).toEqual([
      "externalLinkSheets: xl/externalLinks/externalLink1.xml: the link to Fixedassets.xlsx names Ghost, which Fixedassets.xlsx does not have",
    ]);
  });

  it("definedNames: a defined name on a sheet the workbook does not have", async () => {
    const { hub } = await cleanHub();
    await edit(hub, "xl/workbook.xml", (xml) =>
      xml.replace("</definedNames>", "<definedName name=\"Stray\">'No Such Sheet'!$A$1</definedName></definedNames>"),
    );
    expect(await workbookProblems(hub, { rules: ["definedNames"] })).toEqual([
      'definedNames: xl/workbook.xml: defined name Stray refers to sheet "No Such Sheet", which the workbook does not have',
    ]);
  });
});
