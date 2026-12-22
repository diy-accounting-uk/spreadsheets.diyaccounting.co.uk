// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// bundle-resources.js — the resource loader the DIYA-GL page hands the engine.
//
// Same interface as nodeResourceLoader in app/lib/app-resources.js, backed by
// fetch. The engine names its files under two roots and this maps each one to
// a URL:
//
//   schema/<file>   -> /schema/<file>       the site already publishes these
//   <anything else> -> /assets/<path>       copied there by the bundle build
//
// The layout under assets mirrors app/ one for one:
//
//   assets/data/se-2025-2026.toml            app/data/
//   assets/templates/meta.toml               app/templates/
//   assets/templates/bst/bst-excel.xlsx      app/templates/bst/
//   assets/examples/<name>/bst/book.toml     examples/<name>/bst/
//   assets/examples/<name>/bst/lines.jsonl
//
// Under Submit's /accounting/ both roots follow the prefix mode.js gives.

const SCHEMA_PREFIX = "schema/";
const SITE_ROOT = globalThis.DiyaGlMode ? globalThis.DiyaGlMode.prefix : "";

/**
 * @param {Object} [options]
 * @param {string} [options.assetRoot] - where the copied app/ files are served from
 * @param {string} [options.schemaRoot] - where the published JSON Schemas are served from
 */
export function browserResourceLoader(options = {}) {
  const assetRoot = (options.assetRoot ?? `${SITE_ROOT}/assets`).replace(/\/$/, "");
  const schemaRoot = (options.schemaRoot ?? `${SITE_ROOT}/schema`).replace(/\/$/, "");

  function urlFor(path) {
    return path.startsWith(SCHEMA_PREFIX) ? `${schemaRoot}/${path.slice(SCHEMA_PREFIX.length)}` : `${assetRoot}/${path}`;
  }

  async function get(path) {
    const url = urlFor(path);
    const response = await fetch(url);
    if (!response.ok) throw new Error(`cannot read resource "${path}": ${url} returned ${response.status}`);
    return response;
  }

  return {
    readText: async (path) => (await get(path)).text(),
    readBinary: async (path) => new Uint8Array(await (await get(path)).arrayBuffer()),
  };
}
