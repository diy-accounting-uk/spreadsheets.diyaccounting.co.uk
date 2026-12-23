// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// scenario-loader.js — Shared utilities for loading TOML scenario fixtures.
// Product-specific cell writes, reads, and compliance checks live in app/products/.

import { parse as parseTOML } from "smol-toml";
import { readFileSync } from "fs";
import { tagEntry, entryOf } from "./entry-attribution.js";

export const MONTH_SHEETS = {
  apr: "Apr",
  may: "May",
  jun: "Jun",
  jul: "Jul",
  aug: "Aug",
  sep: "Sep",
  oct: "Oct",
  nov: "Nov",
  dec: "Dec",
  jan: "Jan",
  feb: "Feb",
  mar: "Mar",
};

// A date is a Date, or YYYY-MM-DD with an optional time suffix: a book
// carried through JSON states its dates as "2021-02-01T00:00:00.000Z".
const DATE_TEXT = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;

export function parseDate(d) {
  if (d instanceof Date) return d;
  const match = DATE_TEXT.exec(String(d));
  if (!match) throw new Error(`not a date (expected YYYY-MM-DD): ${JSON.stringify(d)}`);
  const [, y, m, day] = match.map(Number);
  return new Date(Date.UTC(y, m - 1, day));
}

// Extract tax year start year from scenario dates.
// Tax year runs April 6 to April 5: month >= 4 means this year, else last year.
export function extractTaxYearStart(scenario) {
  for (const section of [scenario.sales, scenario.purchases]) {
    if (!section) continue;
    for (const transactions of Object.values(section)) {
      for (const tx of transactions) {
        const d = parseDate(tx.date);
        const month = d.getUTCMonth() + 1;
        return month >= 4 ? d.getUTCFullYear() : d.getUTCFullYear() - 1;
      }
    }
  }
  return null;
}

// The scenario as one package's tax year sees it. A scenario that carries
// basis_period_changes states the basis period record from each
// firstTaxYearEnd on, in place of basis_period: the last entry the tax year
// has reached applies.
export function scenarioForTaxYear(scenario, taxYearEnd) {
  const reached = (scenario.basis_period_changes || []).filter((change) => taxYearEnd >= change.firstTaxYearEnd);
  if (reached.length === 0) return scenario;
  const { firstTaxYearEnd, ...basisPeriod } = reached.reduce((latest, change) =>
    change.firstTaxYearEnd > latest.firstTaxYearEnd ? change : latest,
  );
  return { ...scenario, basis_period: basisPeriod };
}

// The assets a year bought, for the products whose asset schedule is a
// separate sheet from the purchase journal. A purchase coded as capital
// reaches the journal's own fixed asset analysis column and stops there, so a
// scenario that lists no additions of its own would leave that spend
// capitalised in one book and absent from the other, earning no capital
// allowance at all. A scenario that does list them is taken at its word --
// that is where an asset's description, reference and its own cost live.
// A Taxi Driver addition that goes on the Fixed Assets sheet's commercial
// block, which claims the annual investment allowance and carries a T in
// column R: a purpose-built taxi, which simplified expenses exclude, or a van,
// which once it claims capital allowances cannot use them either
// (https://www.gov.uk/simpler-income-tax-simplified-expenses/vehicles-). The
// T keeps the Profit & Loss account on the actual costs.
export function onCommercialBlock(asset) {
  return asset.purpose_built_taxi === true || asset.van === true;
}

// Land and property, which claims no capital allowance on any workbook.
export function isLand(asset) {
  return asset.category === "land";
}

export function fixedAssetAdditions(scenario, capitalCode) {
  if (scenario.fixed_asset_additions) return scenario.fixed_asset_additions;
  const additions = [];
  for (const transactions of Object.values(scenario.purchases || {})) {
    for (const tx of transactions) {
      if (tx.code !== capitalCode) continue;
      additions.push(tagEntry({ date: tx.date, description: tx.supplier, reference: tx.supplier, cost: tx.amount }, entryOf(tx)));
    }
  }
  return additions;
}

/**
 * The officers the company registers carry: the book's own directors table
 * where it declares one, and otherwise the employees the payroll marks as
 * directors. A company officer is not always on the payroll -- a company
 * secretary or a non-executive director draws no salary -- so a register
 * built from the payroll alone leaves those officers off the record.
 * @param {Object} scenario
 * @returns {Array<{name: string, role: string, appointed?: string, resigned?: string}>}
 */
export function registerOfficers(scenario) {
  if (scenario?.directors?.length > 0) return scenario.directors;
  return (scenario?.employees || [])
    .filter((employee) => employee.isDirector)
    .map((employee) => ({ name: employee.name, role: "Director" }));
}

// A scenario file written before members carried a nominal value priced every
// share at £1.
const PRE_NOMINAL_VALUE_SHARE_PRICE = 1;

export function loadScenario(path) {
  const scenario = parseTOML(readFileSync(path, "utf8"));
  for (const member of scenario.members || []) {
    if (member.nominal_value === undefined) member.nominal_value = PRE_NOMINAL_VALUE_SHARE_PRICE;
  }
  return scenario;
}
