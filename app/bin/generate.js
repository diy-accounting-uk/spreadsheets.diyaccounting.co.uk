#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// generate.js — CLI entry point for spreadsheet and guide generation.
// Dispatches to product modules in app/products/ which define their own metadata.
//
// Usage:
//   node app/bin/generate.js                                          # all packages, all years
//   node app/bin/generate.js --package bst                            # Basic Sole Trader only
//   node app/bin/generate.js --package taxi                           # Taxi Driver only
//   node app/bin/generate.js --years se-2024-2025 se-2025-2026        # specific years
//   node app/bin/generate.js --skip-guide                             # spreadsheets only, no PDF
//   node app/bin/generate.js --source-date-epoch 1711670400           # override PDF timestamp
//   node app/bin/generate.js --package se --list                      # print the folder names a run writes, write nothing

import { parse as parseTOML } from "smol-toml";
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { generateSpreadsheet, applyYearEndSequence, applyCoreProperties } from "../lib/generator.js";
import { generatePdf } from "../lib/guide.js";
import { runSpreadsheet, runMultiFileSpreadsheet } from "../lib/spreadsheet-runner.js";
import { loadDiyaGlData, diyaGlToScenario } from "../lib/diya-gl-loader.js";
import { saveWorkbook } from "../lib/product-workbook.js";
import { productModule } from "../lib/products.js";
import { PRODUCTS, packageInWindow, plannedProductRuns, listPackageFolders } from "../lib/package-plan.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const APP_DIR = resolve(__dirname, "..");
const ROOT = resolve(APP_DIR, "..");
const DATA_DIR = resolve(APP_DIR, "data");
const OUTPUT_DIR = resolve(ROOT, "packages");

async function generateProduct(productDir, tomlPath, sourceDateEpoch, skipGuide, outputDir, opts = {}) {
  const productMeta = parseTOML(readFileSync(resolve(productDir, "meta.toml"), "utf8"));
  const sharedMeta = parseTOML(readFileSync(resolve(APP_DIR, "templates", "meta.toml"), "utf8"));

  const taxData = opts.overrideTaxData || parseTOML(readFileSync(tomlPath, "utf8"));
  const yearEndMonth = opts.yearEndMonth || 0;
  const window = packageInWindow(productMeta, sharedMeta, taxData, new Date());
  const { ty, endDate, dirName, xlsxFilename } = window;

  if (!window.inWindow) {
    console.log(
      `\nSkipping ${productMeta.product.name} for ${ty.label} (year-end ${endDate.toISOString().slice(0, 10)} is beyond cutoff ${window.cutoff.toISOString().slice(0, 10)})`,
    );
    return null;
  }

  console.log(`\nGenerating ${productMeta.product.name} for ${ty.label}...`);

  const outDir = resolve(outputDir, dirName);
  mkdirSync(outDir, { recursive: true });

  if (productMeta.template.files) {
    for (const templateFile of productMeta.template.files) {
      let buffer = readFileSync(resolve(productDir, templateFile));
      const fileKey = templateFile.replace(".xlsx", "").replace(".docx", "").toLowerCase();
      const sheetsConfig = productMeta.sheets?.[fileKey];

      if (sheetsConfig && Object.keys(sheetsConfig).length > 0) {
        buffer = await generateSpreadsheet(buffer, taxData, sheetsConfig);
      } else {
        buffer = await applyCoreProperties(buffer);
      }

      buffer = await applyYearEndSequence(buffer, templateFile, sheetsConfig, yearEndMonth, endDate, ty);

      writeFileSync(resolve(outDir, templateFile), buffer);
    }
    console.log(`  Written: ${dirName}/`);
    console.log(`           ${productMeta.template.files.length} files`);
  } else {
    // Single-file product (BST, Taxi)
    const templatePath = resolve(productDir, productMeta.template.spreadsheet);
    const templateBuffer = readFileSync(templatePath);

    const xlsxBuffer = await generateSpreadsheet(templateBuffer, taxData, productMeta.sheets);

    writeFileSync(resolve(outDir, xlsxFilename), xlsxBuffer);
    console.log(`  Written: ${dirName}/`);
    console.log(`           ${xlsxFilename}`);
  }

  // Generate PDF guides
  if (!skipGuide) {
    const guides = [];
    if (productMeta.template.guide) {
      guides.push({ md: productMeta.template.guide, pdf: productMeta.output.guide_filename });
    }
    if (productMeta.template.payslip_guide) {
      guides.push({ md: productMeta.template.payslip_guide, pdf: productMeta.output.payslip_guide_filename });
    }
    for (const { md, pdf } of guides) {
      const guideMd = resolve(productDir, md);
      const guidePdf = resolve(outDir, pdf);
      await generatePdf(guideMd, guidePdf, sourceDateEpoch);
      console.log(`  Guide:   ${pdf}`);
    }
  }

  return { dirName, taxYear: ty.label, taxData };
}

function productMetaOf(product) {
  return parseTOML(readFileSync(resolve(APP_DIR, "templates", product.dir, "meta.toml"), "utf8"));
}

function parseArgs(argv) {
  const args = argv.slice(2);

  let packageFilter = "all";
  const pkgIdx = args.indexOf("--package");
  if (pkgIdx !== -1 && args[pkgIdx + 1]) {
    packageFilter = args[pkgIdx + 1];
  }

  let tomlFiles;
  let years = null;
  const yearsIdx = args.indexOf("--years");
  if (yearsIdx !== -1) {
    years = [];
    for (let i = yearsIdx + 1; i < args.length; i++) {
      if (args[i].startsWith("--")) break;
      years.push(args[i]);
    }
    tomlFiles = years.map((y) => resolve(DATA_DIR, `${y}.toml`));
  } else {
    tomlFiles = readdirSync(DATA_DIR)
      .filter((f) => f.endsWith(".toml"))
      .sort()
      .map((f) => resolve(DATA_DIR, f));
  }

  let sourceDateEpoch;
  const epochIdx = args.indexOf("--source-date-epoch");
  if (epochIdx !== -1 && args[epochIdx + 1]) {
    sourceDateEpoch = parseInt(args[epochIdx + 1], 10);
  }

  const skipGuide = args.includes("--skip-guide");
  const list = args.includes("--list");

  let yearEndFilter = null;
  const yeIdx = args.indexOf("--year-end");
  if (yeIdx !== -1) {
    yearEndFilter = [];
    for (let i = yeIdx + 1; i < args.length; i++) {
      if (args[i].startsWith("--")) break;
      yearEndFilter.push(args[i]);
    }
  }

  let dataDir = null;
  const dataIdx = args.indexOf("--data");
  if (dataIdx !== -1 && args[dataIdx + 1]) {
    dataDir = args[dataIdx + 1];
  }

  let outputDir = null;
  const outIdx = args.indexOf("--output-dir");
  if (outIdx !== -1) {
    const value = args[outIdx + 1];
    if (!value || value.startsWith("--")) {
      throw new Error("--output-dir requires a path argument");
    }
    outputDir = value;
  }

  let offset = null;
  const offIdx = args.indexOf("--offset");
  if (offIdx !== -1 && args[offIdx + 1]) {
    offset = args[offIdx + 1];
  }

  return { packageFilter, years, tomlFiles, sourceDateEpoch, skipGuide, yearEndFilter, dataDir, outputDir, offset, list };
}

export async function main() {
  const {
    packageFilter,
    years,
    tomlFiles,
    sourceDateEpoch,
    skipGuide,
    yearEndFilter,
    dataDir,
    outputDir: outputDirOverride,
    offset,
    list,
  } = parseArgs(process.argv);

  // Determine which products to generate
  const productsToGenerate = packageFilter === "all" ? Object.entries(PRODUCTS) : [[packageFilter, PRODUCTS[packageFilter]]];

  for (const [key, product] of productsToGenerate) {
    if (!product) {
      console.error(`Unknown package: ${key}. Available: ${Object.keys(PRODUCTS).join(", ")}`);
      process.exit(1);
    }
  }

  if (years) {
    const regimes = productsToGenerate.map(([, product]) => productMetaOf(product).product.tax_regime);
    const unused = years.filter((year) => !regimes.some((regime) => year.startsWith(`${regime}-`)));
    if (unused.length > 0) {
      console.error(`--years names tax data that no selected package uses: ${unused.join(", ")}`);
      process.exit(1);
    }
  }

  if (list) {
    for (const name of listPackageFolders(
      productsToGenerate.map(([key]) => key),
      tomlFiles,
      yearEndFilter,
      new Date(),
    )) {
      console.log(name);
    }
    return;
  }

  console.log("=== generate.js ===");

  const outputDir = outputDirOverride ? resolve(outputDirOverride) : OUTPUT_DIR;

  console.log("Package: ", packageFilter === "all" ? "all" : packageFilter);
  console.log(
    "Tax data:",
    tomlFiles.map((f) => f.split("/").pop()),
  );
  console.log("Output:  ", outputDir);

  mkdirSync(outputDir, { recursive: true });

  const results = [];
  for (const [, product] of productsToGenerate) {
    const productDir = resolve(APP_DIR, "templates", product.dir);
    const productMeta = productMetaOf(product);

    for (const { tomlFile, opts } of plannedProductRuns(productDir, productMeta, tomlFiles, yearEndFilter)) {
      const result = await generateProduct(productDir, tomlFile, sourceDateEpoch, skipGuide, outputDir, opts);
      if (result) results.push(result);
    }
  }

  console.log(`\n=== Generated ${results.length} packages ===`);
  for (const r of results) {
    console.log(`  ${r.taxYear}: ${r.dirName}/`);
  }

  // If --data provided, inject diya-gl data into the generated package and recalculate
  if (dataDir && results.length > 0) {
    if (!PRODUCTS[packageFilter]) {
      console.error(`--data requires --package (not 'all'). Got: ${packageFilter}`);
      process.exit(1);
    }
    const productMod = productModule(packageFilter);

    const { book, lines } = loadDiyaGlData(resolve(dataDir), offset);

    // Use the last generated package (most recent year-end)
    const lastResult = results[results.length - 1];
    const pkgDir = resolve(outputDir, lastResult.dirName);
    // export.js and CI read the populated package flat from --output-dir (no
    // dirName nesting), so an override still lands the recalculated files
    // there directly; without one, recalculation happens in place.
    const finalOutputDir = outputDirOverride ? resolve(outputDirOverride) : pkgDir;

    const reads = productMod.standardReads();

    console.log(`\n=== Injecting diya-gl data into ${lastResult.dirName} ===`);

    if (packageFilter === "bst") {
      // saveWorkbook takes the tax data this run selected rather than
      // deriving it from the book, so --years still decides the year.
      const { workbook, filename } = await saveWorkbook(book, lines, { taxData: lastResult.taxData });
      await runSpreadsheet(workbook, {}, reads, {
        saveRecalculatedTo: resolve(finalOutputDir, filename),
      });
    } else {
      const scenario = diyaGlToScenario(book, lines, packageFilter);

      // Extract year-end info from the directory name
      const yearEndMatch = lastResult.dirName.match(/(\d{4})-(\d{2})-(\d{2})/);
      const endYear = yearEndMatch ? parseInt(yearEndMatch[1], 10) : null;
      const endMonth = yearEndMatch ? parseInt(yearEndMatch[2], 10) : null;
      const startYear = endYear ? endYear - 1 : null;

      const writes = productMod.cellWrites(scenario, startYear, endMonth);

      if (productMod.MULTI_FILE) {
        const { readdirSync: readdirSyncFs } = await import("fs");
        const xlsxFiles = readdirSyncFs(pkgDir).filter((f) => f.endsWith(".xlsx"));
        const fileBuffers = {};
        for (const f of xlsxFiles) {
          fileBuffers[f] = readFileSync(resolve(pkgDir, f));
        }
        await runMultiFileSpreadsheet(fileBuffers, writes, reads, "Financialaccounts.xlsx", {
          saveRecalculatedTo: finalOutputDir,
        });
      } else {
        const xlsxFiles = readdirSync(pkgDir).filter((f) => f.endsWith(".xlsx"));
        if (xlsxFiles.length === 0) {
          console.error(`No xlsx found in ${pkgDir}`);
          process.exit(1);
        }
        const xlsxBuffer = readFileSync(resolve(pkgDir, xlsxFiles[0]));
        await runSpreadsheet(xlsxBuffer, writes, reads, {
          saveRecalculatedTo: resolve(finalOutputDir, xlsxFiles[0]),
        });
      }
    }

    console.log(`Populated package written to ${finalOutputDir}`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
