// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// manual.test.js — a product manual built from one markdown source: its fixed
// heading ids against the committed list, the cells it names against the
// product's example workbook, its reference footnotes against the registry,
// the rate tables read from the tax data of every year its packages cover,
// the sidecar index of its web page, and the manifest of the docs folder that
// the download page reads.

import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync, readdirSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from "fs";
import { resolve, dirname, join } from "path";
import { tmpdir } from "os";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";

import {
  MANIFEST_FILE,
  isManual,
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
  expandManual,
  sidecarOf,
  docsManifest,
} from "../lib/manual.js";
import { manualSource } from "../lib/guide.js";
import { manualSources, manualFaults, exampleWorkbooks, pageOf, pageUrlOf } from "../bin/build-manuals.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const PUBLIC_DIR = resolve(ROOT, "web", "spreadsheets.diyaccounting.co.uk", "public");
const BST_GUIDE = resolve(ROOT, "app", "templates", "bst", "bst-guide.md");
const BST_ANCHORS = resolve(ROOT, "app", "templates", "bst", "bst-guide.anchors.toml");
const BST_GETTING_STARTED = resolve(ROOT, "app", "templates", "bst", "bst-getting-started.md");
const BST_GETTING_STARTED_ANCHORS = resolve(ROOT, "app", "templates", "bst", "bst-getting-started.anchors.toml");
const TEMPLATES_DIR = resolve(ROOT, "app", "templates");
const PAYSLIP_GUIDE = resolve(TEMPLATES_DIR, "payslip", "payslip-guide.md");
const PAYSLIP_ANCHORS = resolve(TEMPLATES_DIR, "payslip", "payslip-guide.anchors.toml");
const taxData = (stem) => parseTOML(readFileSync(resolve(ROOT, "app", "data", `${stem}.toml`), "utf8"));

// Every payslip guide under a templates folder, at any depth.
function payslipGuides(dir) {
  return readdirSync(dir, { recursive: true })
    .map(String)
    .filter((path) => /payslip[^/]*guide[^/]*\.md$/i.test(path))
    .sort();
}

const { meta, body } = parseManual(readFileSync(BST_GUIDE, "utf8"));
const headings = headingsOf(body);
const listed = readAnchorList(BST_ANCHORS);

describe("the manual sources", () => {
  it("are the templates whose front matter names a product: the Basic Sole Trader manual and walk-through, the Company and the Payslip manuals among them", () => {
    expect(manualSources().map((path) => path.slice(ROOT.length + 1))).toEqual(
      expect.arrayContaining([
        "app/templates/bst/bst-guide.md",
        "app/templates/bst/bst-getting-started.md",
        "app/templates/ltd/ltd-guide.md",
        "app/templates/payslip/payslip-guide.md",
      ]),
    );
    expect(isManual("---\ntitle: A guide with a title only\n---\n# A\n")).toBe(false);
  });

  it("read the front matter's title, product, tax data and document name", () => {
    expect(meta).toMatchObject({
      product: "bst",
      taxData: "se",
      docs: "Basic Sole Trader User Guide",
      videos: {},
      examples: ["bst-latest"],
    });
    expect(() => parseManual("---\ntitle: A\n---\n# A\n")).toThrow("has no product");
  });

  it("read the example folders a manual's cells are checked against, the product's own by default", () => {
    expect(parseManual(readFileSync(PAYSLIP_GUIDE, "utf8")).meta.examples).toEqual(["se-latest", "ltd-latest"]);
    expect(() => parseManual("---\ntitle: A\nproduct: a\ntaxData: se\ndocs: A\nexamples: se-latest\n---\n")).toThrow("examples list");
  });

  it("find no fault in any manual", async () => {
    for (const path of manualSources()) expect(await manualFaults(path)).toEqual([]);
  });
});

describe("the one payslip guide", () => {
  it("is app/templates/payslip/payslip-guide.md, and no second payslip guide exists under app/templates", () => {
    expect(payslipGuides(TEMPLATES_DIR)).toEqual(["payslip/payslip-guide.md"]);
  });

  it("is the guide both the Self Employed and the Company packages carry", () => {
    for (const product of ["se", "ltd"]) {
      const productMeta = parseTOML(readFileSync(resolve(TEMPLATES_DIR, product, "meta.toml"), "utf8"));
      expect(resolve(TEMPLATES_DIR, product, productMeta.template.payslip_guide)).toBe(PAYSLIP_GUIDE);
    }
  });

  it("finds a second copy beside a product's own files", () => {
    const dir = mkdtempSync(join(tmpdir(), "payslip-guides-"));
    try {
      for (const folder of ["payslip", "se"]) {
        mkdirSync(join(dir, folder));
        writeFileSync(join(dir, folder, "payslip-guide.md"), "# Payslip\n");
      }
      expect(payslipGuides(dir)).toEqual(["payslip/payslip-guide.md", "se/payslip-guide.md"]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("gives every heading a payslip- id that its list holds, once each", () => {
    const payslip = parseManual(readFileSync(PAYSLIP_GUIDE, "utf8"));
    const payslipHeadings = headingsOf(payslip.body);
    expect(payslip.meta).toMatchObject({ product: "payslip", taxData: "payroll", docs: "Payslip User Guide" });
    expect(anchorFaults(payslipHeadings, readAnchorList(PAYSLIP_ANCHORS), "payslip")).toEqual([]);
    expect(readAnchorList(PAYSLIP_ANCHORS)).toEqual(payslipHeadings.map((heading) => heading.id));
  });

  it("names cells of the Payslips and the accounts workbooks that the examples hold", async () => {
    const payslip = parseManual(readFileSync(PAYSLIP_GUIDE, "utf8"));
    const cells = cellsOf(payslip.body).map((cell) => `${cell.sheet}!${cell.cell}`);
    expect(cells).toEqual(expect.arrayContaining(["Employee!D57", "Jun!T61", "Payment!O6", "Wagesinterface!J4", "WagesInterface!P4"]));
    expect(await cellFaults(cellsOf(payslip.body), exampleWorkbooks(payslip.meta.examples))).toEqual([]);
  });
});

describe("the fixed heading ids", () => {
  it("give every heading of the Basic Sole Trader manual a bst- id that the list holds, once each", () => {
    expect(headings.length).toBe(51);
    expect(headings.every((heading) => heading.id?.startsWith("bst-"))).toBe(true);
    expect(anchorFaults(headings, listed, "bst")).toEqual([]);
    expect(listed).toEqual(headings.map((heading) => heading.id));
  });

  it("keep each published id on its section, whatever its title says now", () => {
    const idOf = (title) => headings.find((heading) => heading.title === title)?.id;
    expect(idOf("Fixed Assets")).toBe("bst-opening-fixed-assets");
    expect(idOf("Fixed Assets and Capital Allowances")).toBe("bst-fixed-assets");
    expect(idOf("Mileage Claim")).toBe("bst-purchases-mileage-allowances");
    expect(idOf("Mileage Allowances")).toBe("bst-mileage-allowances");
    expect(idOf("Entering a Sale")).toBe("bst-sales-entry");
    expect(idOf("Entering a Purchase")).toBe("bst-purchases-entry");
  });

  it("give no two headings of the manual one title", () => {
    const titles = headings.map((heading) => heading.title);
    expect(titles.filter((title, index) => titles.indexOf(title) !== index)).toEqual([]);
  });

  it("fail on a duplicate id", () => {
    const twice = headings.map((heading, index) => (index === 5 ? { ...heading, id: headings[4].id } : heading));
    expect(anchorFaults(twice, listed, "bst")).toContain(
      `line ${headings[5].line}: the id ${headings[4].id} is also on line ${headings[4].line}`,
    );
  });

  it("fail on a listed id that no heading carries any more", () => {
    const lost = headings.filter((heading) => heading.id !== "bst-stock");
    expect(anchorFaults(lost, listed, "bst")).toEqual(["the listed id bst-stock is on no heading"]);
  });

  it("fail on a heading whose id the list lacks, and on a heading with no id", () => {
    const added = [...headings, { line: 999, level: 2, title: "New", id: "bst-new" }, { line: 1000, level: 2, title: "Bare" }];
    expect(anchorFaults(added, listed, "bst")).toEqual([
      'line 1000: "Bare" has no fixed id',
      "line 999: the id bst-new is not in the list",
    ]);
  });
});

describe("the cells a manual names", () => {
  let workbooks;
  beforeAll(() => {
    workbooks = exampleWorkbooks(meta.examples);
  });

  it("include the opening, closing and check cells of every entry sheet, each inside the example workbook's used range", async () => {
    const named = cellsOf(body).map((cell) => `${cell.sheet}!${cell.cell}`);
    for (const cell of [
      "Admin!G21",
      "Admin!G22",
      "Admin!G4",
      "Admin!G5",
      "PurchasesStock!D5",
      "PurchasesStock!D30",
      "Debtors & Creditors!C3",
      "Debtors & Creditors!F3",
      "PurchasesApr!X2",
      "Fixed Assets!E110",
      "SE Short!D99",
      "Income Tax!E26",
    ]) {
      expect(named).toContain(cell);
    }
    expect(await cellFaults(cellsOf(body), workbooks)).toEqual([]);
  });

  it("fail on a sheet the workbook lacks and on a cell past the sheet's used range", async () => {
    const faults = await cellFaults(cellsOf("`Adimn!G21` and `Admin!ZZ9000` and `Admin!G5`"), workbooks);
    expect(faults).toHaveLength(2);
    expect(faults[0]).toBe('Adimn!G21: the workbook has no sheet "Adimn"');
    expect(faults[1]).toMatch(/^Admin!ZZ9000: outside the used range of sheet "Admin"/);
  });
});

describe("the reference footnotes", () => {
  const registry = loadReferences(PUBLIC_DIR);

  it("cite every rule from the registry: mileage, capital allowances, the tax return, payments on account and expenses", () => {
    expect(referencesOf(body)).toEqual(
      expect.arrayContaining(["REF199", "REF200", "REF010", "REF618", "REF660", "REF671", "REF672", "REF673", "REF674", "REF606"]),
    );
    expect(referenceFaults(referencesOf(body), registry)).toEqual([]);
  });

  it("fail on an id the registry lacks", () => {
    expect(referenceFaults(["REF010", "REF99999"], registry)).toEqual(["[^REF99999]: the reference registry has no REF99999"]);
    expect(() => expandManual("A rule.[^REF99999]", { taxData: [], registry })).toThrow("the reference registry has no REF99999");
  });

  it("print each source's title, address and access date in the expanded manual", () => {
    const { markdown } = manualSource(BST_GUIDE);
    const source = registry.get("REF010").source[0];
    expect(markdown).toContain(
      `[^REF010]: ${registry.get("REF010").claim}. ${source.title}, <${source.url}>, accessed ${String(source.accessed).slice(0, 10)}.`,
    );
  });
});

describe("the rate tables", () => {
  const folders = readdirSync(resolve(ROOT, "packages"));

  it("cover the tax years of the Basic Sole Trader packages: a year ending 5 April 2021 is 2020-21", () => {
    expect(
      packageTaxYears(
        ["GB Accounts Basic Sole Trader 2021-04-05 (Apr21) Excel 2007", "GB Accounts Taxi Driver 2022-04-05 (Apr22) Excel 2007"],
        "Basic Sole Trader",
        "se",
      ),
    ).toEqual(["se-2020-2021"]);
    expect(packageTaxYears(folders, "Basic Sole Trader", "se")).toEqual([
      "se-2020-2021",
      "se-2021-2022",
      "se-2022-2023",
      "se-2023-2024",
      "se-2024-2025",
      "se-2025-2026",
      "se-2026-2027",
    ]);
  });

  it("give 45p then 25p a mile to 2025-26 and 55p then 25p from 2026-27, as the data files carry", () => {
    const table = rateTable("mileage", [taxData("se-2025-2026"), taxData("se-2026-2027")]);
    expect(table.split("\n").slice(2, 4)).toEqual(["| 2025-26 | 45p | 25p |", "| 2026-27 | 55p | 25p |"]);
  });

  it("give the 18% main rate to 2025-26 and 14% from 2026-27, with 100% AIA and the 6% special rate", () => {
    const table = rateTable("capital-allowances", [taxData("se-2025-2026"), taxData("se-2026-2027")]);
    expect(table.split("\n").slice(2, 4)).toEqual(["| 2025-26 | 100% | 18% | 6% |", "| 2026-27 | 100% | 14% | 6% |"]);
  });

  it("cover the tax years of the Payslip 05 packages from the payroll data", () => {
    expect(packageTaxYears(folders, "Payslip 05", "payroll")).toEqual([
      "payroll-2020-2021",
      "payroll-2021-2022",
      "payroll-2022-2023",
      "payroll-2023-2024",
      "payroll-2024-2025",
      "payroll-2025-2026",
      "payroll-2026-2027",
    ]);
  });

  it("give sick pay from the fourth qualifying day to 2025-26 and from the first day from 2026-27, with the recovery rates of each year", () => {
    const table = rateTable("statutory-pay", [taxData("payroll-2024-2025"), taxData("payroll-2025-2026"), taxData("payroll-2026-2027")]);
    expect(table.split("\n").slice(2, 5)).toEqual([
      "| 2024-25 | £116.75 | Fourth qualifying day | £184.03 | 92% | 103% |",
      "| 2025-26 | £118.75 | Fourth qualifying day | £187.18 | 92% | 108.5% |",
      "| 2026-27 | £123.25 | First day of sickness | £194.32 | 92% | 109% |",
    ]);
  });

  it("give the Employment Allowance of each year and the 22nd as the PAYE due day", () => {
    const table = rateTable("employment-allowance", [taxData("payroll-2024-2025"), taxData("payroll-2025-2026")]);
    expect(table.split("\n").slice(2, 4)).toEqual([
      "| 2024-25 | £5,000 | 22nd of the next tax month |",
      "| 2025-26 | £10,500 | 22nd of the next tax month |",
    ]);
  });

  it("take the place of each marker in the expanded manual, and a marker inside a paragraph is refused", () => {
    const { markdown } = manualSource(BST_GUIDE);
    expect(markdown).not.toContain("{{rates");
    expect(markdown).toContain("| 2020-21 | 45p | 25p |");
    expect(markdown).toContain("| 2026-27 | 100% | 14% | 6% |");
    expect(() => expandManual("Text {{rates mileage}} more.", { taxData: [], registry: new Map() })).toThrow(
      "a table marker stands on a line of its own",
    );
    expect(() => rateTable("vat", [])).toThrow('No rate table is called "vat"');
    const payslip = manualSource(PAYSLIP_GUIDE).markdown;
    expect(payslip).not.toContain("{{rates");
    expect(payslip).toContain("| 2020-21 | £95.85 | Fourth qualifying day | £151.20 | 92% | 103% |");
    expect(payslip).toContain("| 2026-27 | £10,500 | 22nd of the next tax month |");
  });
});

describe("the web page's sidecar index", () => {
  const committed = JSON.parse(readFileSync(resolve(PUBLIC_DIR, "guides", "bst.index.json"), "utf8"));

  it("is the one the build writes from the manual as it stands", () => {
    expect(committed).toEqual(JSON.parse(JSON.stringify(sidecarOf(body, { meta, pageUrl: pageUrlOf("bst") }))));
  });

  it("of the Payslip manual is the one the build writes, with the cells and references of each section", () => {
    const payslip = parseManual(readFileSync(PAYSLIP_GUIDE, "utf8"));
    const sidecar = JSON.parse(readFileSync(resolve(PUBLIC_DIR, "guides", "payslip.index.json"), "utf8"));
    expect(sidecar).toEqual(JSON.parse(JSON.stringify(sidecarOf(payslip.body, { meta: payslip.meta, pageUrl: pageUrlOf("payslip") }))));
    expect(sidecar.sections.find((section) => section.anchor === "payslip-pay-hmrc")).toMatchObject({
      url: "https://spreadsheets.diyaccounting.co.uk/guides/payslip.html#payslip-pay-hmrc",
      sheets: ["Payment"],
      references: ["REF663", "REF788"],
    });
  });

  it("holds one record per section, with its anchor address, cells and references", () => {
    expect(committed.sections.map((section) => section.anchor)).toEqual(listed);
    const mileage = committed.sections.find((section) => section.anchor === "bst-purchases-mileage-allowances");
    expect(mileage).toMatchObject({
      url: "https://spreadsheets.diyaccounting.co.uk/guides/bst.html#bst-purchases-mileage-allowances",
      title: "Mileage Claim",
      sheets: ["Admin"],
      cells: ["Admin!G21", "Admin!G22"],
      references: ["REF199", "REF200", "REF400", "REF658"],
      videos: [],
    });
    expect(mileage.text).toContain("Row 4 of each purchase sheet holds the month's mileage claim");
  });

  it("keeps the underscores inside a word, as in a tool name or an address, and drops emphasis marks", () => {
    const sidecar = sidecarOf(
      "## Tools {#bst-tools}\n\nAsk for `derive_vat_return` at https://example.test/?hosted_button_id=X, _not_ by **hand**.\n",
      {
        meta: { ...meta, videos: {} },
        pageUrl: "https://example.test/",
      },
    );
    expect(sidecar.sections[0].text).toBe("Ask for derive_vat_return at https://example.test/?hosted_button_id=X, not by hand.");
  });

  it.each([
    ["a nested comment", "Before <!-- outer <!-- inner --> still outer --> after.", "Before still outer --> after."],
    ["a comment that a removal joins", "Before <!<!-- x -->-- hidden --> after.", "Before after."],
    ["an unterminated comment", "Before <!-- never closed, to the end", "Before"],
  ])("leaves no comment marker in a section's text after %s", (_, line, expected) => {
    const sidecar = sidecarOf(`## Notes {#bst-notes}\n\n${line}\n`, { meta: { ...meta, videos: {} }, pageUrl: "https://example.test/" });
    expect(sidecar.sections[0].text).toBe(expected);
    expect(sidecar.sections[0].text).not.toContain("<!--");
  });
});

describe("the web page", () => {
  const page = readFileSync(resolve(PUBLIC_DIR, "guides", "bst.html"), "utf8");

  it("of the Payslip manual carries every listed id as an anchor and links its two downloads", () => {
    const payslipPage = readFileSync(resolve(PUBLIC_DIR, "guides", "payslip.html"), "utf8");
    for (const id of readAnchorList(PAYSLIP_ANCHORS)) expect(payslipPage).toContain(`id="${id}"`);
    expect(payslipPage).toContain('href="../docs/Payslip%20User%20Guide.pdf"');
    expect(payslipPage).toContain('href="../docs/Payslip%20User%20Guide.docx"');
  });

  it("carries every listed id as an anchor and links the two downloads", () => {
    for (const id of listed) expect(page).toContain(`id="${id}"`);
    expect(page).toContain('href="../docs/Basic%20Sole%20Trader%20User%20Guide.pdf"');
    expect(page).toContain('href="../docs/Basic%20Sole%20Trader%20User%20Guide.docx"');
    expect(page).toContain('<link rel="canonical" href="https://spreadsheets.diyaccounting.co.uk/guides/bst.html" />');
  });
});

describe("the Self Employed manual", () => {
  const seGuide = resolve(ROOT, "app", "templates", "se", "se-guide.md");
  const se = parseManual(readFileSync(seGuide, "utf8"));
  const seHeadings = headingsOf(se.body);
  const seListed = readAnchorList(resolve(ROOT, "app", "templates", "se", "se-guide.anchors.toml"));
  const committedSidecar = JSON.parse(readFileSync(resolve(PUBLIC_DIR, "guides", "se.index.json"), "utf8"));
  const page = readFileSync(resolve(PUBLIC_DIR, "guides", "se.html"), "utf8");

  it("is a manual of the se product that builds the Self Employed User Guide", () => {
    expect(manualSources().map((path) => path.slice(ROOT.length + 1))).toContain("app/templates/se/se-guide.md");
    expect(se.meta).toMatchObject({ product: "se", taxData: "se", docs: "Self Employed User Guide" });
  });

  it("gives every heading an se- id that the list holds, in order", () => {
    expect(anchorFaults(seHeadings, seListed, "se")).toEqual([]);
    expect(seListed).toEqual(seHeadings.map((heading) => heading.id));
  });

  it("links only to its own headings", () => {
    const ids = new Set(seListed);
    const links = [...se.body.matchAll(/\]\(#([a-z0-9-]+)\)/g)].map((match) => match[1]);
    expect(links.length).toBeGreaterThan(20);
    expect(links.filter((id) => !ids.has(id))).toEqual([]);
  });

  it("names the VAT rate cell the workbook starts at 20, and never the 17.5% rate", () => {
    const vatStatus = committedSidecar.sections.find((section) => section.anchor === "se-vat-status");
    expect(vatStatus.cells).toContain("Apr!H2");
    expect(vatStatus.text).toContain("Apr!H2 holds 20");
    expect(se.body).not.toMatch(/17\.5/);
  });

  it("teaches the VAT return of the cheese shop's first VAT quarter through derive_vat_return and prepare_vat_return", () => {
    const filing = committedSidecar.sections.find((section) => section.anchor === "se-vat-filing");
    const assistant = committedSidecar.sections.find((section) => section.anchor === "se-vat-filing-assistant");
    expect(assistant.text).toContain("derive_vat_return");
    expect(assistant.text).toContain("prepare_vat_return");
    expect(filing.text).toContain("30/06/2026 | 07/08/2026 | 910.00 | 859.80 | 50.20 | 28,200 | 20,029");
  });

  it("expands its rate markers into tables for every tax year its packages cover", () => {
    const { markdown } = manualSource(seGuide);
    expect(markdown).not.toContain("{{rates");
    expect(markdown).toContain("| 2026-27 | 55p | 25p |");
    expect(markdown).toContain("| 2026-27 | £12,570 | £37,700 | 6% | £12,570 | 2% above £50,270 |");
    expect(markdown).toContain("| 2026-27 | £90,000 | 20% |");
  });

  it("has the sidecar and the web page the build writes", () => {
    expect(committedSidecar).toEqual(JSON.parse(JSON.stringify(sidecarOf(se.body, { meta: se.meta, pageUrl: pageUrlOf("se") }))));
    for (const id of seListed) expect(page).toContain(`id="${id}"`);
    expect(page).toContain('href="../docs/Self%20Employed%20User%20Guide.pdf"');
  });
});

describe("the manifest of the docs folder", () => {
  const docsDir = resolve(PUBLIC_DIR, "docs");
  const committed = JSON.parse(readFileSync(resolve(docsDir, MANIFEST_FILE), "utf8"));

  it("lists every file in the folder once, and nothing else", () => {
    const listedFiles = committed.documents
      .flatMap((document) => document.files.filter((file) => file.filename).map((file) => file.filename))
      .sort();
    expect(listedFiles).toEqual(
      readdirSync(docsDir)
        .filter((file) => file !== MANIFEST_FILE)
        .sort(),
    );
  });

  it("is the one the build writes, with each manual's document marked built", () => {
    const built = new Map(
      manualSources()
        .map((path) => parseManual(readFileSync(path, "utf8")).meta)
        .map((meta) => [meta.docs, `guides/${pageOf(meta)}.html`]),
    );
    expect([...built.keys()].sort()).toEqual([
      "Basic Sole Trader - Getting Started",
      "Basic Sole Trader User Guide",
      "Company Accounts User Guide",
      "Payslip User Guide",
      "Self Employed User Guide",
      "Taxi Driver User Guide",
    ]);
    expect(committed).toEqual(docsManifest(readdirSync(docsDir), built));
    expect(committed.documents.find((document) => document.title === "Basic Sole Trader - Getting Started")).toEqual({
      title: "Basic Sole Trader - Getting Started",
      built: true,
      files: [
        { format: "Web page", page: "guides/bst-getting-started.html" },
        { format: "PDF", filename: "Basic Sole Trader - Getting Started.pdf" },
        { format: "DOCX", filename: "Basic Sole Trader - Getting Started.docx" },
      ],
    });
    expect(committed.documents.map((document) => document.title)).not.toContain("Basic Sole Trader - Getting Started (Excel 2010)");
    expect(committed.documents.find((document) => document.title === "Basic Sole Trader User Guide")).toEqual({
      title: "Basic Sole Trader User Guide",
      built: true,
      files: [
        { format: "Web page", page: "guides/bst.html" },
        { format: "PDF", filename: "Basic Sole Trader User Guide.pdf" },
        { format: "DOCX", filename: "Basic Sole Trader User Guide.docx" },
      ],
    });
  });

  it("refuses a file it has no download format for", () => {
    expect(() => docsManifest(["notes.txt"], new Map())).toThrow("docs/notes.txt: no download format for .txt");
  });
});

describe("the Basic Sole Trader walk-through", () => {
  const walkThrough = parseManual(readFileSync(BST_GETTING_STARTED, "utf8"));
  const walkHeadings = headingsOf(walkThrough.body);
  const walkListed = readAnchorList(BST_GETTING_STARTED_ANCHORS);

  it("is its own page, its own document and its own list of ids, every one starting bst-", () => {
    expect(walkThrough.meta).toMatchObject({ product: "bst", page: "bst-getting-started", docs: "Basic Sole Trader - Getting Started" });
    expect(anchorFaults(walkHeadings, walkListed, "bst")).toEqual([]);
    expect(walkListed.filter((id) => listed.includes(id))).toEqual([]);
  });

  it("checks its figures in the cells the worked example's workbook computes", () => {
    for (const figure of [
      "`Profit & Loss Acc!C4` | Sales turnover | 63,000",
      "`Profit & Loss Acc!C24` | Net profit | 26,097",
      "`SE Short!D99` | 18,597",
      "`Income Tax!E18` | Income Tax and Class 4 National Insurance | 1,567.02",
      "`Income Tax!E26` | Payment on account due 31 January 2028 | 783.51",
    ]) {
      expect(walkThrough.body).toContain(figure);
    }
  });

  it("writes its web page and sidecar under its own name, beside the manual's", () => {
    const page = readFileSync(resolve(PUBLIC_DIR, "guides", "bst-getting-started.html"), "utf8");
    for (const id of walkListed) expect(page).toContain(`id="${id}"`);
    expect(page).toContain('href="../docs/Basic%20Sole%20Trader%20-%20Getting%20Started.pdf"');
    expect(page).toContain("from app/templates/bst/bst-getting-started.md: edit the markdown, then build.");
    const sidecar = JSON.parse(readFileSync(resolve(PUBLIC_DIR, "guides", "bst-getting-started.index.json"), "utf8"));
    expect(sidecar).toEqual(
      JSON.parse(JSON.stringify(sidecarOf(walkThrough.body, { meta: walkThrough.meta, pageUrl: pageUrlOf("bst-getting-started") }))),
    );
  });
});
