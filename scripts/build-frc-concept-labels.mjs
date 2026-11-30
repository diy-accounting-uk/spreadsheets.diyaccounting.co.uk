#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// build-frc-concept-labels.mjs — read the English and Welsh standard labels
// of every concept in the FRC taxonomy suite's business, core and directors'
// report modules, and write them to app/data/frc-concept-labels.json keyed by
// concept local name.
//
// Usage:
//   node scripts/build-frc-concept-labels.mjs              # fetches the suite zip
//   node scripts/build-frc-concept-labels.mjs <suite.zip>  # reads a zip already downloaded

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import JSZip from "jszip";
import { DOMParser } from "@xmldom/xmldom";
import * as prettier from "prettier";

export const SUITE = {
  date: "2026-01-01",
  zipUrl: "https://www.frc.org.uk/documents/8907/FRC-2026-Taxonomy-v1.0.0.zip",
  linkbases: {
    bus: "cd/2026-01-01/business/bus-2026-01-01-label.xml",
    core: "fr/2026-01-01/core/frc-core-2026-01-01-label.xml",
    direp: "reports/2026-01-01/direp/direp-2026-01-01-label.xml",
  },
};

export const LANGUAGES = ["en", "cy"];

const XLINK = "http://www.w3.org/1999/xlink";
const STANDARD_LABEL_ROLE = "http://www.xbrl.org/2003/role/label";
const CONCEPT_LABEL_ARCROLE = "http://www.xbrl.org/2003/arcrole/concept-label";

const DATA = join(dirname(fileURLToPath(import.meta.url)), "..", "app", "data");
const OUTPUT = join(DATA, "frc-concept-labels.json");
const SUITE_CONCEPTS = join(DATA, "frc-taxonomy", `${SUITE.date.slice(0, 4)}.json`);

function elementsByLocalName(document, localName) {
  return Array.from(document.getElementsByTagNameNS("*", localName));
}

/**
 * The standard label of each concept in one label linkbase, per language. A
 * linkbase can label concepts of other modules too; each is keyed by its
 * local name.
 * @param {string} linkbaseXml
 * @returns {Map<string, Object>} concept local name to { en, cy }
 */
export function conceptLabelsOfLinkbase(linkbaseXml) {
  const document = new DOMParser().parseFromString(linkbaseXml, "text/xml");
  const conceptOfLocator = new Map();
  for (const loc of elementsByLocalName(document, "loc")) {
    const fragment = loc.getAttributeNS(XLINK, "href").split("#")[1];
    const separator = fragment ? fragment.indexOf("_") : -1;
    if (separator < 1) throw new Error(`Locator ${fragment} names no prefixed concept id`);
    conceptOfLocator.set(loc.getAttributeNS(XLINK, "label"), fragment.slice(separator + 1));
  }
  const resourcesOfLabel = new Map();
  for (const label of elementsByLocalName(document, "label")) {
    if (label.getAttributeNS(XLINK, "role") !== STANDARD_LABEL_ROLE) continue;
    const key = label.getAttributeNS(XLINK, "label");
    if (!resourcesOfLabel.has(key)) resourcesOfLabel.set(key, []);
    resourcesOfLabel.get(key).push(label);
  }
  const labels = new Map();
  for (const arc of elementsByLocalName(document, "labelArc")) {
    if (arc.getAttributeNS(XLINK, "arcrole") !== CONCEPT_LABEL_ARCROLE) continue;
    const concept = conceptOfLocator.get(arc.getAttributeNS(XLINK, "from"));
    if (!concept) throw new Error(`Label arc from ${arc.getAttributeNS(XLINK, "from")} names no locator`);
    for (const resource of resourcesOfLabel.get(arc.getAttributeNS(XLINK, "to")) || []) {
      const language = resource.getAttribute("xml:lang");
      if (!LANGUAGES.includes(language)) continue;
      const entry = labels.get(concept) || {};
      const text = resource.textContent.replace(/\s+/g, " ").trim();
      if (entry[language] !== undefined && entry[language] !== text) {
        throw new Error(`Concept ${concept} has two ${language} standard labels: "${entry[language]}" and "${text}"`);
      }
      entry[language] = text;
      labels.set(concept, entry);
    }
  }
  return labels;
}

/**
 * The labels file: every concept of the suite's concept list that the
 * linkbases label, sorted by name, with the languages in a fixed order.
 * @param {string[]} linkbaseXmls
 * @param {Iterable<string>} suiteConcepts - the local names app/data/frc-taxonomy/<year>.json lists
 * @returns {Object}
 */
export function buildConceptLabels(linkbaseXmls, suiteConcepts) {
  const inSuite = new Set(suiteConcepts);
  const all = new Map();
  for (const xml of linkbaseXmls) {
    for (const [concept, entry] of conceptLabelsOfLinkbase(xml)) {
      if (!inSuite.has(concept)) continue;
      const merged = { ...all.get(concept) };
      for (const [language, text] of Object.entries(entry)) {
        if (merged[language] !== undefined && merged[language] !== text) {
          throw new Error(`Concept ${concept} has two ${language} standard labels: "${merged[language]}" and "${text}"`);
        }
        merged[language] = text;
      }
      all.set(concept, merged);
    }
  }
  const labels = {};
  for (const concept of [...all.keys()].sort()) {
    labels[concept] = Object.fromEntries(
      LANGUAGES.filter((language) => all.get(concept)[language] !== undefined).map((language) => [language, all.get(concept)[language]]),
    );
  }
  return { suite: SUITE.date, source: SUITE.zipUrl, languages: LANGUAGES, labels };
}

/**
 * The labels file as the repository's Prettier settings print it.
 * @param {Object} file
 * @returns {Promise<string>}
 */
export async function serialiseConceptLabels(file) {
  const options = (await prettier.resolveConfig(OUTPUT)) || {};
  return prettier.format(JSON.stringify(file), { ...options, filepath: OUTPUT });
}

async function readSuiteZip(zipPath) {
  if (zipPath) return readFileSync(zipPath);
  const response = await fetch(SUITE.zipUrl);
  if (!response.ok) throw new Error(`Fetching ${SUITE.zipUrl} failed with status ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

function escapeRegExp(path) {
  return path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function main() {
  const zip = await JSZip.loadAsync(await readSuiteZip(process.argv[2]));
  const linkbaseXmls = [];
  for (const path of Object.values(SUITE.linkbases)) {
    const entry = zip.file(new RegExp(`(^|/)${escapeRegExp(path)}$`))[0];
    if (!entry) throw new Error(`The suite zip has no ${path}`);
    linkbaseXmls.push(await entry.async("string"));
  }
  const file = buildConceptLabels(linkbaseXmls, JSON.parse(readFileSync(SUITE_CONCEPTS, "utf8")).concepts);
  writeFileSync(OUTPUT, await serialiseConceptLabels(file));
  console.log(`Wrote ${Object.keys(file.labels).length} concepts to ${OUTPUT}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
