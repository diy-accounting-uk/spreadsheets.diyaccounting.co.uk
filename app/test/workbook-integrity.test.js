// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// workbook-integrity.test.js — every template, every committed package
// workbook and every workbook written from a fixture book of each product
// holds none of the faults Excel repairs on open: a part without a content
// type, a relationship to a missing part, a calc chain entry without its
// formula, an index past its table, an absolute path, an external link whose
// sheet names differ from its target's, a defined name on a missing sheet,
// or a cell holding a second formula, value or inline string.
// Each rule is first shown to catch its fault in a template copy.
//
// The calc chain rule is left out of the template and package sweeps, which
// calc-chain-guard.test.js already makes over the same files.

import { describe, it, expect, beforeAll } from "vitest";
import JSZip from "jszip";
import { existsSync, readdirSync, readFileSync } from "fs";
import { dirname, join, resolve } from "path";
import { fileURLToPath } from "url";

import { INTEGRITY_RULES, sheetNamesOf, workbookProblems } from "../lib/workbook-integrity.js";
import { buildSheetMap } from "../lib/xlsx-parts.js";
import { productBook, writtenWorkbooks } from "./helpers/workbook-integrity-books.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const TEMPLATES_DIR = join(ROOT, "app", "templates");
const PACKAGES_DIR = join(ROOT, "packages");
const SWEEP_RULES = Object.keys(INTEGRITY_RULES).filter((rule) => rule !== "calcChain");

// A set is a list of [name, load] pairs, where load reads one workbook's
// bytes, so a sweep holds one workbook at a time.
const filesIn = (dir) =>
  readdirSync(dir)
    .filter((file) => file.endsWith(".xlsx"))
    .sort()
    .map((name) => [name, () => readFileSync(join(dir, name))]);

// Every workbook of a set passes every rule; for a Company set, the external
// link and absolute path rules also stand as cases of their own. The first
// pass records each workbook's sheet names for the external link rule; the
// second loads each workbook again, keeps only its problems and drops it.
function sweepSet(label, isCompany, loadSet, rules) {
  let problems;
  beforeAll(async () => {
    const set = await loadSet();
    const siblings = new Map();
    for (const [name, load] of set) siblings.set(name, await sheetNamesOf(await JSZip.loadAsync(await load())));
    problems = new Map();
    for (const [name, load] of set) problems.set(name, await workbookProblems(await JSZip.loadAsync(await load()), { siblings, rules }));
  }, 300000);

  it(`${label}: every workbook passes every rule`, () => {
    expect(problems.size).toBeGreaterThan(0);
    expect([...problems].flatMap(([name, found]) => found.map((problem) => `${name}: ${problem}`))).toEqual([]);
  });

  if (isCompany) {
    it(`${label}: every external link lists all of its target's sheets`, () => {
      const found = [...problems].flatMap(([name, list]) =>
        list.filter((p) => p.startsWith("externalLinkSheets: ")).map((p) => `${name}: ${p}`),
      );
      expect(found).toEqual([]);
    });
    it(`${label}: Financialaccounts names no absolute path`, () => {
      expect(problems.get("Financialaccounts.xlsx").filter((p) => p.startsWith("absolutePaths: "))).toEqual([]);
    });
  }
}

describe("the template workbooks", () => {
  for (const product of readdirSync(TEMPLATES_DIR, { withFileTypes: true }).filter(
    (entry) => entry.isDirectory() && readdirSync(join(TEMPLATES_DIR, entry.name)).some((file) => file.endsWith(".xlsx")),
  )) {
    const dir = join(TEMPLATES_DIR, product.name);
    describe(product.name, () => sweepSet(`templates/${product.name}`, product.name === "ltd", () => filesIn(dir), SWEEP_RULES));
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
    describe(name, () => sweepSet(name, /Company/.test(name), () => filesIn(dir), SWEEP_RULES));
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
          const written = await writtenWorkbooks(book, lines);
          return [...written.keys()].filter((name) => name.endsWith(".xlsx")).map((name) => [name, () => written.get(name)]);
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
    ["Financialaccounts.xlsx", await sheetNamesOf(await loadTemplate("Financialaccounts.xlsx"))],
    ["Fixedassets.xlsx", await sheetNamesOf(await loadTemplate("Fixedassets.xlsx"))],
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

  it("cellElements: a cell with a second value, a second formula and a second inline string", async () => {
    const { hub, siblings } = await cleanHub();
    const path = await sheetPath(hub, "Admin");
    let ref;
    await edit(hub, path, (xml) =>
      xml.replace(/<c r="([A-Z]+\d+)"([^>]*)>(<f>[^<]*<\/f>)(<v>[^<]*<\/v>)<\/c>/, (whole, cell, attrs, f, v) => {
        ref = cell;
        return `<c r="${cell}"${attrs}>${f}${f}${v}<v/><is><t>a</t></is><is><t>b</t></is></c>`;
      }),
    );
    expect(ref).toBeDefined();
    expect(await workbookProblems(hub, { siblings, rules: ["cellElements"] })).toEqual([
      `cellElements: ${path}!${ref}: 2 <f> elements, where a cell holds one`,
      `cellElements: ${path}!${ref}: 2 <v> elements, where a cell holds one`,
      `cellElements: ${path}!${ref}: 2 <is> elements, where a cell holds one`,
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

  it("definedNames: a defined name that states no formula", async () => {
    const { hub } = await cleanHub();
    await edit(hub, "xl/workbook.xml", (xml) =>
      xml.replace("</definedNames>", '<definedName name="_xlfn_SUMIFS"></definedName></definedNames>'),
    );
    expect(await workbookProblems(hub, { rules: ["definedNames"] })).toEqual([
      "definedNames: xl/workbook.xml: defined name _xlfn_SUMIFS states no formula",
    ]);
  });
});
