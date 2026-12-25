// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-package.test.js — the publishable @diy-accounting-uk/diya-gl
// package's bin map and prepack output resolve to real files. Runs
// prepack.mjs itself (no npm install needed: it only touches fs/path/url),
// then checks every bin target and the files list's roots exist — so a
// file moved out from under the package fails here, not at publish.
//
// The second suite packs the tarball and reads its listing, which is what
// proves the templates and the build scripts stay out of the published
// package and the licence and notice go into it. The third packs it for real,
// unpacks it into a node_modules directory and imports the package by name,
// the way an installed caller does.

import { describe, it, expect, beforeAll } from "vitest";
import { execFileSync, spawnSync } from "child_process";
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "fs";
import { readFile } from "fs/promises";
import { basename, resolve, dirname } from "path";
import { fileURLToPath } from "url";

import JSZip from "jszip";

import { engineClosure } from "../../diya-gl/scripts/engine-closure.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..", "..");
const DIYA_GL_DIR = resolve(ROOT, "diya-gl");

const pence = (value) => Math.round(value * 100) / 100;

async function readJson(path) {
  return JSON.parse(await readFile(path, "utf8"));
}

describe("diya-gl package", () => {
  let pkg;

  beforeAll(async () => {
    execFileSync(process.execPath, [resolve(DIYA_GL_DIR, "scripts", "prepack.mjs")], { stdio: "pipe" });
    pkg = await readJson(resolve(DIYA_GL_DIR, "package.json"));
  }, 30000);

  it("carries the same version as the repository root", async () => {
    const rootPkg = await readJson(resolve(ROOT, "package.json"));
    expect(pkg.version).toBe(rootPkg.version);
  });

  it("every bin target resolves to a file that exists after prepack", () => {
    expect(Object.keys(pkg.bin).length).toBeGreaterThan(0);
    for (const [name, relativePath] of Object.entries(pkg.bin)) {
      const target = resolve(DIYA_GL_DIR, relativePath);
      expect(existsSync(target), `bin "${name}" -> ${relativePath}`).toBe(true);
    }
  });

  it("names every documented command plus the dispatcher", () => {
    expect(Object.keys(pkg.bin).sort()).toEqual(
      [
        "diya-gl",
        "diya-gl-edit",
        "diya-gl-attach",
        "diya-gl-history",
        "diya-gl-link",
        "diya-gl-mcp",
        "diya-gl-new-book",
        "diya-gl-read-workbook",
        "diya-gl-recalc",
        "diya-gl-roll-forward",
        "diya-gl-view",
        "diya-gl-write-workbook",
      ].sort(),
    );
  });

  it("every dist target the dispatcher and the direct bins spawn exists", () => {
    const spawned = [
      "app/bin/report.js",
      "app/bin/export.js",
      "app/bin/write-workbook.js",
      "app/bin/link.js",
      "app/bin/new-book.js",
      "app/bin/roll-forward.js",
      "app/bin/edit.js",
      "app/bin/view.js",
      "app/bin/diya-gl-mcp.js",
    ];
    for (const relativePath of spawned) {
      const target = resolve(DIYA_GL_DIR, "dist", relativePath);
      expect(existsSync(target), relativePath).toBe(true);
    }
  });

  it("every command prints its usage for --help and -h and exits 0, through the dispatcher and its own bin", () => {
    const dispatcher = resolve(DIYA_GL_DIR, pkg.bin["diya-gl"]);
    const invocations = [];
    for (const flag of ["--help", "-h"]) {
      invocations.push({ label: `diya-gl ${flag}`, script: dispatcher, args: [flag], usage: "Usage: diya-gl" });
      for (const [name, relativePath] of Object.entries(pkg.bin)) {
        if (name === "diya-gl") continue;
        const subcommand = name.slice("diya-gl-".length);
        const usage = `Usage: diya-gl ${subcommand}`;
        invocations.push({ label: `diya-gl ${subcommand} ${flag}`, script: dispatcher, args: [subcommand, flag], usage });
        invocations.push({ label: `${name} ${flag}`, script: resolve(DIYA_GL_DIR, relativePath), args: [flag], usage });
      }
    }
    expect(invocations).toHaveLength(46);
    const failures = [];
    for (const { label, script, args, usage } of invocations) {
      const run = spawnSync(process.execPath, [script, ...args], { input: "", encoding: "utf8", timeout: 20000 });
      const output = `${run.stdout}${run.stderr}`;
      const problems = [];
      if (run.status !== 0) problems.push(`exit ${run.status}`);
      if (!run.stdout.split("\n").some((line) => line.startsWith(usage))) problems.push(`no line starting "${usage}"`);
      if (output.includes("node app/")) problems.push('prints "node app/"');
      if (problems.length) failures.push(`${label}: ${problems.join(", ")}\n${output.trim().split("\n").slice(0, 2).join("\n")}`);
    }
    expect(failures, failures.join("\n\n")).toEqual([]);
  }, 120000);

  describe("on the free blank Basic Sole Trader workbook", () => {
    const blankPackageDir = resolve(
      ROOT,
      "packages",
      readdirSync(resolve(ROOT, "packages"))
        .filter((name) => name.startsWith("GB Accounts Basic Sole Trader "))
        .sort()
        .at(-1),
    );
    const blankWorkbook = resolve(
      blankPackageDir,
      readdirSync(blankPackageDir).find((name) => name.endsWith(".xlsx")),
    );
    const scratch = resolve(ROOT, "target", "diya-gl-blank-workbook");
    const blankZip = resolve(scratch, "blank-download.zip");
    const runBin = (name, args) =>
      spawnSync(process.execPath, [resolve(DIYA_GL_DIR, pkg.bin[name]), ...args], { input: "", encoding: "utf8", timeout: 60000 });
    const stackFrame = /^\s+at /m;
    const noEntries = /^The workbook has no entries yet\. Enter a sale or a purchase in it, or point at a workbook that has entries\.$/m;

    beforeAll(async () => {
      rmSync(scratch, { recursive: true, force: true });
      mkdirSync(scratch, { recursive: true });
      const zip = new JSZip();
      zip.file(basename(blankWorkbook), await readFile(blankWorkbook));
      writeFileSync(blankZip, await zip.generateAsync({ type: "nodebuffer" }));
    });

    it.each([
      ["the .xlsx", () => blankWorkbook],
      ["the .zip", () => blankZip],
    ])("read-workbook --file on %s prints one plain line and exits 3", (_, source) => {
      const run = runBin("diya-gl-read-workbook", ["--file", source(), "--output-dir", resolve(scratch, "read")]);
      expect(run.stderr).toMatch(noEntries);
      expect(run.stderr).not.toMatch(stackFrame);
      expect(run.status).toBe(3);
    });

    it("view prints the same plain line and exits 3", () => {
      const run = runBin("diya-gl-view", [blankWorkbook, "--no-open"]);
      expect(run.stderr).toMatch(noEntries);
      expect(run.stderr).not.toMatch(stackFrame);
      expect(run.status).toBe(3);
    });

    it("recalc reports the blank workbook's saved figures and exits 0", () => {
      const run = runBin("diya-gl-recalc", [
        "--package",
        "bst",
        "--source-dir",
        blankPackageDir,
        "--output-dir",
        resolve(scratch, "recalc"),
      ]);
      expect(`${run.stdout}${run.stderr}`).not.toMatch(stackFrame);
      expect(run.status).toBe(0);
      expect(existsSync(resolve(scratch, "recalc", "report.json"))).toBe(true);
    });

    it("documents exit 3 in the usage of read-workbook and view", () => {
      for (const name of ["diya-gl-read-workbook", "diya-gl-view"]) {
        expect(runBin(name, ["--help"]).stdout, name).toMatch(/^Exit 3: the workbook has no entries yet\.$/m);
      }
    });
  });

  it("the published files list's directory roots exist after prepack", () => {
    for (const entry of pkg.files) {
      const target = resolve(DIYA_GL_DIR, entry.replace(/\/$/, ""));
      expect(existsSync(target), entry).toBe(true);
    }
  });

  it("carries the published v2, v3 and v4 schemas at the path app-resources.js expects", () => {
    const schemaDir = resolve(DIYA_GL_DIR, "dist", "web", "spreadsheets.diyaccounting.co.uk", "public", "schema");
    for (const name of [
      "diya-gl-book-v2.schema.json",
      "diya-gl-lines-v2.schema.json",
      "diya-gl-book-v3.schema.json",
      "diya-gl-lines-v3.schema.json",
      "diya-gl-book-v4.schema.json",
      "diya-gl-lines-v4.schema.json",
    ]) {
      expect(existsSync(resolve(schemaDir, name)), name).toBe(true);
    }
  });

  it("carries no workbook template", () => {
    expect(existsSync(resolve(DIYA_GL_DIR, "dist", "app", "templates"))).toBe(false);
  });

  it("carries no diya-gl page file", () => {
    expect(existsSync(resolve(DIYA_GL_DIR, "dist", "web", "diya-gl.co.uk"))).toBe(false);
  });

  it("carries the browser engine, its validators, the data it reads and the schemas under dist/browser", () => {
    const browser = resolve(DIYA_GL_DIR, "dist", "browser");
    for (const file of [
      "diya-gl-engine.js",
      "diya-gl-validators.js",
      "assets/data/hmrc/form-layouts",
      "assets/data/filing",
      "schema/diya-gl-book-v4.schema.json",
      "schema/diya-gl-lines-v4.schema.json",
    ]) {
      expect(existsSync(resolve(browser, file)), file).toBe(true);
    }
    expect(
      readdirSync(resolve(browser, "assets", "data")).filter((name) => /^(se-\d{4}-\d{4}|ltd-\d{4})\.toml$/.test(name)).length,
    ).toBeGreaterThan(0);
    expect(existsSync(resolve(browser, "assets", "templates"))).toBe(false);
  });

  it("carries every module the entry points import", () => {
    for (const file of engineClosure(ROOT)) {
      expect(existsSync(resolve(DIYA_GL_DIR, "dist", file)), file).toBe(true);
    }
  });

  it("declares only the npm packages the copied runtime code actually imports", () => {
    expect(Object.keys(pkg.dependencies).sort()).toEqual(["@xmldom/xmldom", "ajv", "ajv-formats", "jszip", "smol-toml"]);
  });
});

// The twelve app/bin scripts that build the site, the packages and the
// reconciliation evidence. None of them is reachable from a package bin, and
// each is the company's own work under different terms from the engine.
const BUILD_SCRIPTS = [
  "build-diya-gl-spec.js",
  "build-packages.js",
  "build-reconciliation-pages.js",
  "build-sitemaps.js",
  "compliance-report.js",
  "cross-package-reconciliation.js",
  "extract-scenarios.js",
  "generate.js",
  "judge-reconciliation.js",
  "reconcile.js",
  "verify-roundtrip.js",
  "verify-stability.js",
];

describe("the packed diya-gl tarball", () => {
  let packedPaths;

  beforeAll(() => {
    const output = execFileSync("npm", ["pack", "--dry-run", "--json"], { cwd: DIYA_GL_DIR, encoding: "utf8" });
    packedPaths = JSON.parse(output)[0].files.map((file) => file.path);
  }, 180000);

  it("ships the licence and the notice", () => {
    expect(packedPaths).toContain("LICENSE");
    expect(packedPaths).toContain("NOTICE");
  });

  it("ships no workbook template", () => {
    expect(packedPaths.filter((path) => path.includes("templates/"))).toEqual([]);
  });

  it("ships no diya-gl page file", () => {
    expect(packedPaths.filter((path) => path.startsWith("dist/web/diya-gl.co.uk/"))).toEqual([]);
  });

  it("ships none of the repository's build scripts", () => {
    expect(BUILD_SCRIPTS.filter((name) => packedPaths.includes(`dist/app/bin/${name}`))).toEqual([]);
  });

  it("ships the browser engine and its validators under dist/browser/", () => {
    expect(packedPaths).toContain("dist/browser/diya-gl-engine.js");
    expect(packedPaths).toContain("dist/browser/diya-gl-validators.js");
    expect(packedPaths).toContain("dist/browser/schema/diya-gl-book-v4.schema.json");
    expect(packedPaths.filter((path) => path.startsWith("dist/browser/assets/data/")).length).toBeGreaterThan(0);
  });

  it("ships the entry points and the two schemas", () => {
    for (const name of [
      "export.js",
      "report.js",
      "write-workbook.js",
      "link.js",
      "new-book.js",
      "roll-forward.js",
      "view.js",
      "diya-gl-mcp.js",
    ]) {
      expect(packedPaths, name).toContain(`dist/app/bin/${name}`);
    }
    expect(packedPaths).toContain("dist/app/lib/derivations/index.js");
    for (const name of [
      "diya-gl-book-v2.schema.json",
      "diya-gl-lines-v2.schema.json",
      "diya-gl-book-v3.schema.json",
      "diya-gl-lines-v3.schema.json",
      "diya-gl-book-v4.schema.json",
      "diya-gl-lines-v4.schema.json",
    ]) {
      expect(packedPaths, name).toContain(`dist/web/spreadsheets.diyaccounting.co.uk/public/schema/${name}`);
    }
  });
});

// Unpacked under target/ so the package's own dependencies resolve from the
// repository's node_modules, as they would from an installing project's.
const IMPORT_DIR = resolve(ROOT, "target", "diya-gl-package-import");

function importByName(script) {
  const output = execFileSync(process.execPath, ["--input-type=module", "-e", script], { cwd: IMPORT_DIR, encoding: "utf8" });
  return JSON.parse(output);
}

describe("the packed diya-gl package imported by name", () => {
  beforeAll(() => {
    rmSync(IMPORT_DIR, { recursive: true, force: true });
    const installed = resolve(IMPORT_DIR, "node_modules", "@diy-accounting-uk", "diya-gl");
    mkdirSync(installed, { recursive: true });
    const output = execFileSync("npm", ["pack", "--json", "--pack-destination", IMPORT_DIR], { cwd: DIYA_GL_DIR, encoding: "utf8" });
    const tarball = resolve(IMPORT_DIR, JSON.parse(output)[0].filename);
    execFileSync("tar", ["-xzf", tarball, "-C", installed, "--strip-components=1"]);
  }, 180000);

  it("exports the filing derivations and the VAT box list from the package root", () => {
    const names = importByName('const m = await import("@diy-accounting-uk/diya-gl"); console.log(JSON.stringify(Object.keys(m).sort()));');
    expect(names).toEqual([
      "VAT_RETURN_BOXES",
      "companyTaxFromResults",
      "deriveCompanyTax",
      "deriveForeignPropertyAnnual",
      "deriveForeignPropertyPeriod",
      "deriveItsaAnnualSubmission",
      "deriveItsaQuarterlyUpdate",
      "deriveUkPropertyAnnual",
      "deriveUkPropertyPeriod",
      "deriveVatReturn",
      "formatVatBox",
      "linesOutsideYear",
      "vatReturnBox",
    ]);
  });

  it("derives a VAT return and both ITSA answers from an example book", () => {
    const examples = resolve(ROOT, "examples", "brickwork-pro");
    const answer = importByName(`
      import { readFileSync } from "node:fs";
      import { parse } from "smol-toml";
      import { deriveVatReturn, deriveItsaQuarterlyUpdate, deriveItsaAnnualSubmission } from "@diy-accounting-uk/diya-gl";
      const load = (dir) => ({
        book: parse(readFileSync(dir + "/book.toml", "utf8")),
        lines: readFileSync(dir + "/lines.jsonl", "utf8").split("\\n").filter(Boolean).map((line) => JSON.parse(line)),
      });
      const ltd = load(${JSON.stringify(resolve(examples, "ltd-vat"))});
      const se = load(${JSON.stringify(resolve(examples, "se-vat"))});
      const vat = await deriveVatReturn(ltd.book, ltd.lines, { periodStart: "2025-07-01", periodEnd: "2025-09-30" });
      const quarter = await deriveItsaQuarterlyUpdate(se.book, se.lines, { periodEndDate: "2025-10-05" });
      const annual = await deriveItsaAnnualSubmission(se.book, se.lines);
      console.log(JSON.stringify({ vat: vat.hmrc, quarter: quarter.periods[0], annual: annual.allowances }));
    `);
    expect(answer.vat.netVatDue).toBe(pence(answer.vat.totalVatDue - answer.vat.vatReclaimedCurrPeriod));
    expect(answer.vat.vatDueSales).toBeGreaterThan(0);
    expect(answer.quarter.periodIncome.turnover).toBe(28050 + 27900);
    expect(answer.annual.annualInvestmentAllowance).toBe(12000);
  });

  it("runs an example book through the installed browser engine and its validators", () => {
    const browser = resolve(IMPORT_DIR, "node_modules", "@diy-accounting-uk", "diya-gl", "dist", "browser");
    const output = execFileSync(
      process.execPath,
      [resolve(DIYA_GL_DIR, "scripts", "browser-engine-smoke.mjs"), browser, resolve(ROOT, "examples", "precision-code-ltd", "bst")],
      { encoding: "utf8" },
    );
    expect(JSON.parse(output)).toEqual({
      bookValid: true,
      lines: 528,
      resultKeys: 9,
      validators: [
        "validateBookV2",
        "validateBookV3",
        "validateBookV4",
        "validateBookV5",
        "validateLinesV2",
        "validateLinesV3",
        "validateLinesV4",
        "validateLinesV5",
      ],
      linesValid: true,
    });
  });

  it("answers UK and foreign property from the installed browser engine", () => {
    const answers = importByName(`
      const engine = await import("@diy-accounting-uk/diya-gl/dist/browser/diya-gl-engine.js");
      const rate = { taxRate: 0, taxCode: "OS" };
      const entry = (entryNumber, sourceJournalID, accountMainID, amount, extra) =>
        ({ entryNumber, sourceJournalID, postingDate: "2025-05-01", accountMainID, amount, ...rate, ...extra });
      const abroad = { "diya-gl:propertyRef": "gite" };
      const book = {
        ...engine.buildNewBook({ product: "se", businessName: "Holt Lettings", yearEnd: "2026-04-05", property: ["uk", "foreign"] }),
        "diya-gl:properties": [{ propertyRef: "gite", name: "Gite", location: "foreign", countryCode: "FRA" }],
      };
      const lines = [
        entry("E-1", "sales", "uk-property-total-rent", 900),
        entry("E-2", "purchases", "uk-property-replacing-domestic-items", 80),
        entry("E-3", "sales", "foreign-property-rents-and-other-receipts", 700, abroad),
        entry("E-4", "purchases", "foreign-property-replacing-domestic-items", 60, abroad),
      ];
      const quarter = { periodStartDate: "2025-04-06", periodEndDate: "2025-07-05" };
      console.log(JSON.stringify({
        ukPeriod: engine.deriveUkPropertyPeriod(book, lines, quarter).income,
        ukAnnual: engine.deriveUkPropertyAnnual(book, lines).allowances,
        foreignPeriod: engine.deriveForeignPropertyPeriod(book, lines, quarter).entries,
        foreignAnnual: engine.deriveForeignPropertyAnnual(book, lines).entries,
      }));
    `);
    expect(answers).toEqual({
      ukPeriod: { periodAmount: 900 },
      ukAnnual: { costOfReplacingDomesticItems: 80 },
      foreignPeriod: [{ countryCode: "FRA", income: { rentIncome: { rentAmount: 700 } } }],
      foreignAnnual: [{ countryCode: "FRA", allowances: { costOfReplacingDomesticItems: 60 } }],
    });
  });

  it("still serves the dist modules by their own paths", () => {
    const names = importByName(
      'const m = await import("@diy-accounting-uk/diya-gl/dist/app/bin/export.js"); console.log(JSON.stringify(typeof m.calculatedResultsFor));',
    );
    expect(names).toBe("function");
  });
});
