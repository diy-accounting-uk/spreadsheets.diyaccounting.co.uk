// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// bundle-resources.js — the resource loader the DIYA-GL page hands the engine.
//
// Same interface as nodeResourceLoader in app/lib/app-resources.js, backed by
// fetch. The engine names its files under two roots and this maps each one to
// a URL:
//
//   schema/<file>    -> /schema/<file>       the site already publishes these
//   templates/<file> -> /assets/2/templates/<file>
//   <anything else>  -> /assets/<path>       copied there by the bundle build
//
// The layout under assets mirrors app/, with the templates one level down:
//
//   assets/data/se-2025-2026.toml            app/data/
//   assets/2/templates/meta.toml             app/templates/
//   assets/2/templates/bst/bst-excel.xlsx    app/templates/bst/
//   assets/examples/<name>/bst/book.toml     examples/<name>/bst/
//   assets/examples/<name>/bst/lines.jsonl
//
// /assets/templates/ serves the templates that an engine already published to npm reads, and
// no page asks for it.
//
// Under Submit's /accounting/ both roots follow the prefix mode.js gives.
//
// The build's list of the site's files (build-stamp.js, which sw.js caches from) says which
// tax years the assets hold, so coveredYearsOf reads it there.

const SCHEMA_PREFIX = "schema/";
const TEMPLATE_PREFIX = "templates/";
const SITE_ROOT = globalThis.DiyaGlMode ? globalThis.DiyaGlMode.prefix : "";

const YEAR_FILE = /^data\/(se|ltd|payroll)-(\d{4})(?:-\d{4})?\.toml$/;

/**
 * The calendar years in which the first and the last tax or financial year the site holds data for
 * start.
 * @param {"se"|"ltd"|"payroll"} regime
 * @returns {Promise<{first: number, last: number}>}
 */
export async function coveredYearsOf(regime) {
  const url = `${SITE_ROOT}/build-stamp.js`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`The site's list of tax years could not be loaded: ${url} returned ${response.status}.`);
  const files = (await response.text()).matchAll(/assets\/(data\/[^"/]+\.toml)/g);
  const years = [...files]
    .map((file) => YEAR_FILE.exec(file[1]))
    .filter((file) => file && file[1] === regime)
    .map((file) => Number(file[2]));
  if (years.length === 0) throw new Error(`${url} lists no ${regime} tax year`);
  return { first: Math.min(...years), last: Math.max(...years) };
}

// A company's financial year is named by the 1 April it starts on, any other year as a tax year.
function yearInWords(regime, year) {
  return regime === "ltd" ? `the financial year that starts on 1 April ${year}` : `the ${year} to ${year + 1} tax year`;
}

/**
 * What the site says of a year it holds no rates for, and the years it holds.
 * @param {"se"|"ltd"|"payroll"} regime
 * @param {number} year - the calendar year in which the year asked for starts
 * @param {{first: number, last: number}} covered - as coveredYearsOf gives them
 * @returns {string}
 */
export function noRatesMessage(regime, year, covered) {
  const held = `It has the rates from ${yearInWords(regime, covered.first)} to ${yearInWords(regime, covered.last)}.`;
  return `This site does not have the rates for ${yearInWords(regime, year)}${year > covered.last ? " yet" : ""}. ${held}`;
}

async function loadFailure(path, url, status) {
  const file = YEAR_FILE.exec(path);
  if (file) {
    const [, regime, start] = file;
    const covered = await coveredYearsOf(regime).catch(() => null);
    const year = Number(start);
    if (covered && (year < covered.first || year > covered.last)) {
      const next = year > covered.last ? "come back when the site has them" : "keep the spreadsheet that holds these records";
      return `${noRatesMessage(regime, year, covered)} Use an accounting year that ends in one of those years, or ${next}.`;
    }
  }
  return `This page could not load a file that it needs (${url} returned ${status}). Reload the page to try again.`;
}

/**
 * @param {Object} [options]
 * @param {string} [options.assetRoot] - where the copied app/ files are served from
 * @param {string} [options.schemaRoot] - where the published JSON Schemas are served from
 */
export function browserResourceLoader(options = {}) {
  const assetRoot = (options.assetRoot ?? `${SITE_ROOT}/assets`).replace(/\/$/, "");
  const schemaRoot = (options.schemaRoot ?? `${SITE_ROOT}/schema`).replace(/\/$/, "");

  function urlFor(path) {
    if (path.startsWith(SCHEMA_PREFIX)) return `${schemaRoot}/${path.slice(SCHEMA_PREFIX.length)}`;
    return path.startsWith(TEMPLATE_PREFIX) ? `${assetRoot}/2/${path}` : `${assetRoot}/${path}`;
  }

  async function get(path) {
    const url = urlFor(path);
    const response = await fetch(url);
    if (!response.ok) throw new Error(await loadFailure(path, url, response.status));
    return response;
  }

  return {
    readText: async (path) => (await get(path)).text(),
    readBinary: async (path) => new Uint8Array(await (await get(path)).arrayBuffer()),
  };
}
