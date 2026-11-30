#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// build-xbrl-gl-element-names.mjs — read the element names of each module of
// the XBRL GL 2015 Recommendation and write them to
// app/test/fixtures/xbrl-gl-2015-elements.json, keyed by the module prefix the
// diya-gl schema descriptions use (gl-cor, gl-bus, gl-muc, ...).
//
// Usage:
//   node scripts/build-xbrl-gl-element-names.mjs             # fetches the Recommendation zip
//   node scripts/build-xbrl-gl-element-names.mjs <gl.zip>    # reads a zip already downloaded

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import JSZip from "jszip";
import * as prettier from "prettier";
import { extractElementNames } from "./generate-frc-taxonomy-concepts.mjs";

export const GL = {
  date: "2015-03-25",
  zipUrl: "https://www.xbrl.org/int/gl/2015-03-25/XBRL-GL-REC-2015-03-25.zip",
  modules: ["bus", "cor", "muc", "srcd", "taf", "usk"],
};

const OUTPUT = join(dirname(fileURLToPath(import.meta.url)), "..", "app", "test", "fixtures", "xbrl-gl-2015-elements.json");

/**
 * The element names of each GL module schema, sorted, keyed by gl-<module>.
 * @param {Object<string, string>} schemaXmlByModule
 * @returns {Object}
 */
export function buildGlElementNames(schemaXmlByModule) {
  const modules = {};
  for (const module of Object.keys(schemaXmlByModule).sort()) {
    modules[`gl-${module}`] = [...new Set(extractElementNames(schemaXmlByModule[module]))].sort();
  }
  return { recommendation: GL.date, source: GL.zipUrl, modules };
}

async function readGlZip(zipPath) {
  if (zipPath) return readFileSync(zipPath);
  const response = await fetch(GL.zipUrl);
  if (!response.ok) throw new Error(`Fetching ${GL.zipUrl} failed with status ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

function escapeRegExp(path) {
  return path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function main() {
  const zip = await JSZip.loadAsync(await readGlZip(process.argv[2]));
  const schemaXmlByModule = {};
  for (const module of GL.modules) {
    const path = `gl/${module}/gl-${module}-${GL.date}.xsd`;
    const entry = zip.file(new RegExp(`(^|/)${escapeRegExp(path)}$`))[0];
    if (!entry) throw new Error(`The Recommendation zip has no ${path}`);
    schemaXmlByModule[module] = await entry.async("string");
  }
  const file = buildGlElementNames(schemaXmlByModule);
  const options = (await prettier.resolveConfig(OUTPUT)) || {};
  writeFileSync(OUTPUT, await prettier.format(JSON.stringify(file), { ...options, filepath: OUTPUT }));
  console.log(`Wrote ${Object.values(file.modules).flat().length} element names to ${OUTPUT}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
