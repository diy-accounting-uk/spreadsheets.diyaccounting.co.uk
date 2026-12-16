// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// package-plan.js — the packages a generate run writes, worked out from the
// tax data files and the run date alone: app/bin/generate.js builds them, and
// a manual reads its tax years from them (app/lib/guide.js), so a manual is
// the same whatever packages/ holds when it is built.

import { parse as parseTOML } from "smol-toml";
import { readFileSync, readdirSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { packageNaming, monthEnd } from "./generator.js";
import { PRODUCT as BST } from "../products/bst.js";
import { PRODUCT as TAXI } from "../products/taxi.js";
import { PRODUCT as SE } from "../products/se.js";
import { PRODUCT as LTD } from "../products/ltd.js";

const APP_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DATA_DIR = resolve(APP_DIR, "data");

export const PRODUCTS = {
  bst: BST,
  taxi: TAXI,
  se: SE,
  ltd: LTD,
};

// Last year-end date a run on runDate builds. Up to the 15th of a month the
// window ends on the last day of the month 13 months ahead; from the 16th it
// ends one month further on. This makes the next tax year's packages available
// from early March (covers the budget-in-March scenario where SE Apr 2027 is
// needed by 6 Mar 2026). The website download default uses a tighter 13-month
// window for the pre-selected year. Date.UTC with day 0 starts from a fixed
// day, so a run on the 31st does not skip a month.
export function yearEndCutoff(runDate) {
  const monthsAhead = runDate.getUTCDate() >= 16 ? 15 : 14;
  return new Date(Date.UTC(runDate.getUTCFullYear(), runDate.getUTCMonth() + monthsAhead, 0));
}

// The year end a tax data file describes, the folder it is written to, and
// whether a run on runDate builds it (see yearEndCutoff). A run and --list both
// decide through this.
export function packageInWindow(productMeta, sharedMeta, taxData, runDate) {
  const ty = taxData.tax_year || taxData.financial_year;
  const endDate = new Date(ty.end);
  const cutoff = yearEndCutoff(runDate);
  const { dirName, xlsxFilename } = packageNaming(productMeta, sharedMeta, endDate);
  return { ty, endDate, cutoff, dirName, xlsxFilename, inWindow: endDate <= cutoff };
}

// Every generateProduct call a run of one product makes, in order: the tax
// data file, plus an override and year-end month for each month-end of an Ltd
// financial year. Reads tax data files but writes nothing.
export function* plannedProductRuns(productDir, productMeta, tomlFiles, yearEndFilter) {
  for (const tomlFile of tomlFiles) {
    const tomlName = tomlFile.split("/").pop();
    if (!tomlName.startsWith(productMeta.product.tax_regime + "-")) continue;

    if (productMeta.product.tax_regime === "ltd") {
      const taxData = parseTOML(readFileSync(tomlFile, "utf8"));
      const fyStart = new Date(taxData.financial_year.start);
      const fyEnd = new Date(taxData.financial_year.end);

      for (let m = 0; m < 12; m++) {
        const meYear = fyStart.getUTCFullYear() + Math.floor((fyStart.getUTCMonth() + m) / 12);
        const meMonth = (fyStart.getUTCMonth() + m) % 12;
        const yearEndDate = monthEnd(meYear, meMonth + 1);

        if (yearEndDate > fyEnd) break;

        const yeStr = yearEndDate.toISOString().slice(0, 10);
        if (yearEndFilter && !yearEndFilter.includes(yeStr)) continue;

        const overrideTaxData = JSON.parse(JSON.stringify(taxData));
        overrideTaxData.financial_year.end = yearEndDate.toISOString().slice(0, 10);

        yield { tomlFile, opts: { overrideTaxData, yearEndMonth: yearEndDate.getUTCMonth() + 1 } };
      }
    } else {
      if (yearEndFilter) {
        const td = parseTOML(readFileSync(tomlFile, "utf8"));
        const tyEnd = (td.tax_year || td.financial_year).end;
        const tyEndStr = typeof tyEnd === "string" ? tyEnd : new Date(tyEnd).toISOString().slice(0, 10);
        if (!yearEndFilter.includes(tyEndStr)) continue;
      }
      yield { tomlFile, opts: {} };
    }
  }
}

// The Self Employed package folder name carries the Payslip 05 folder name too:
// generate-se.yml copies each Self Employed folder's payslip files into it.
export function payslipFolderName(selfEmployedDirName) {
  return selfEmployedDirName.replace("Self Employed", "Payslip 05");
}

// The package folder names a run of these products writes for runDate, with no
// file written.
export function listPackageFolders(productKeys, tomlFiles, yearEndFilter, runDate) {
  const sharedMeta = parseTOML(readFileSync(resolve(APP_DIR, "templates", "meta.toml"), "utf8"));
  const names = [];
  for (const key of productKeys) {
    const productDir = resolve(APP_DIR, "templates", PRODUCTS[key].dir);
    const productMeta = parseTOML(readFileSync(resolve(productDir, "meta.toml"), "utf8"));
    for (const { tomlFile, opts } of plannedProductRuns(productDir, productMeta, tomlFiles, yearEndFilter)) {
      const taxData = opts.overrideTaxData || parseTOML(readFileSync(tomlFile, "utf8"));
      const window = packageInWindow(productMeta, sharedMeta, taxData, runDate);
      if (!window.inWindow) continue;
      names.push(window.dirName);
      if (key === "se") names.push(payslipFolderName(window.dirName));
    }
  }
  return [...new Set(names)];
}

// Every package folder a full generate run on runDate writes: every product,
// every tax data file.
export function plannedPackageFolders(runDate) {
  const tomlFiles = readdirSync(DATA_DIR)
    .filter((file) => file.endsWith(".toml"))
    .sort()
    .map((file) => resolve(DATA_DIR, file));
  return listPackageFolders(Object.keys(PRODUCTS), tomlFiles, null, runDate);
}
