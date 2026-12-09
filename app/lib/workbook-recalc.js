// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// workbook-recalc.js — a written workbook set against the same set after
// LibreOffice recalculates it. The values a workbook stores beside its
// formulas are what Excel shows before it recalculates, and what any reader
// that does not recalculate takes as the figures; each should equal what the
// formula gives.

import JSZip from "jszip";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { randomBytes } from "node:crypto";
import { resolve } from "node:path";

import { loadDiyaGlData } from "./diya-gl-loader.js";
import { saveWorkbookFiles } from "./product-workbook.js";
import { linkAddressedCells } from "./link-caches.js";
import {
  applyCellWrites,
  getLibreOffice,
  refreshExternalLinkCaches,
  runMultiFileSpreadsheet,
  runSpreadsheet,
  xslRoundtrip,
} from "./spreadsheet-runner.js";
import { buildSheetMap, decodeXmlEntities, loadSharedStrings } from "./xlsx-parts.js";

export const HUB_WORKBOOK = "Financialaccounts.xlsx";
const POST_HUB_WORKBOOKS = ["Vatreturns.xlsx", "Vat.xlsx"];
const NUMBER_TOLERANCE = 0.005;

/**
 * Write a DIYA-GL book's workbooks as the customer export does, into dir.
 * @param {string} bookDir - a folder holding book.toml and lines.jsonl
 * @param {string} dir - the folder the workbooks are written to
 * @returns {Promise<Record<string, Uint8Array>>} the .xlsx files by name
 */
export async function writeExport(bookDir, dir) {
  const { book, lines } = loadDiyaGlData(resolve(bookDir));
  const { files } = await saveWorkbookFiles(book, lines);
  mkdirSync(dir, { recursive: true });
  const workbooks = {};
  for (const { name, bytes } of files) {
    writeFileSync(resolve(dir, name), bytes);
    if (name.endsWith(".xlsx")) workbooks[name] = bytes;
  }
  return workbooks;
}

/**
 * Recalculate a workbook set with LibreOffice, its external links refreshed
 * from the recalculated siblings, and save the results into dir.
 * @param {Record<string, Uint8Array|Buffer>} files - the .xlsx files by name
 * @param {string} dir - the folder the recalculated workbooks are saved to
 * @returns {Promise<Record<string, Buffer>>} the recalculated files by name
 */
export async function recalculateSet(files, dir) {
  const buffers = Object.fromEntries(Object.entries(files).map(([name, bytes]) => [name, Buffer.from(bytes)]));
  mkdirSync(dir, { recursive: true });
  if (buffers[HUB_WORKBOOK]) {
    const postHubRecalc = POST_HUB_WORKBOOKS.filter((name) => buffers[name]);
    await runMultiFileSpreadsheet(buffers, {}, {}, HUB_WORKBOOK, { postHubRecalc, saveRecalculatedTo: dir });
  } else {
    for (const [name, bytes] of Object.entries(buffers)) {
      await runSpreadsheet(bytes, {}, {}, { saveRecalculatedTo: resolve(dir, name) });
    }
  }
  return Object.fromEntries(Object.keys(buffers).map((name) => [name, readFileSync(resolve(dir, name))]));
}

const CELL = /<c r="([A-Z]+\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;

function storedValue(attributes, inner, sharedStrings) {
  const type = (attributes.match(/\bt="([^"]*)"/) || [])[1] || "n";
  if (type === "inlineStr") {
    const text = inner.match(/<is>[\s\S]*?<t[^>]*>([\s\S]*?)<\/t>/);
    return text ? decodeXmlEntities(text[1]) : null;
  }
  const v = inner.match(/<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/);
  if (!v) return null;
  if (type === "s") return sharedStrings[Number(v[1])] ?? null;
  if (type === "str") return decodeXmlEntities(v[1]);
  if (type === "b") return v[1].trim() === "1";
  if (type === "e") return { error: decodeXmlEntities(v[1]).trim() };
  const number = Number(v[1]);
  return Number.isNaN(number) ? v[1] : number;
}

/**
 * Every cell's stored value and formula (null for a cell without one).
 * @param {Uint8Array|Buffer} bytes - an .xlsx
 * @returns {Promise<Map<string, {value: *, formula: string|null}>>} keyed <sheet>!<cell>
 */
export async function sheetCells(bytes) {
  const zip = await JSZip.loadAsync(bytes);
  const sharedStrings = await loadSharedStrings(zip);
  const values = new Map();
  for (const [sheet, path] of await buildSheetMap(zip)) {
    const file = zip.file(path);
    if (!file) continue;
    const xml = await file.async("string");
    for (const [, ref, attributes, inner] of xml.matchAll(CELL)) {
      if (!inner) continue;
      const f = inner.match(/<f([^>]*)(?:\/>|>([\s\S]*?)<\/f>)/);
      const formula = !f ? null : f[2] === undefined ? `(shared ${(f[1].match(/si="(\d+)"/) || [])[1] ?? "?"})` : decodeXmlEntities(f[2]);
      values.set(`${sheet}!${ref}`, { value: storedValue(attributes, inner, sharedStrings), formula });
    }
  }
  return values;
}

/**
 * Every formula cell's stored value, shared-formula children included.
 * @param {Uint8Array|Buffer} bytes - an .xlsx
 * @returns {Promise<Map<string, {value: *, formula: string}>>} keyed <sheet>!<cell>
 */
export async function formulaValues(bytes) {
  return new Map([...(await sheetCells(bytes))].filter(([, cell]) => cell.formula !== null));
}

const isBlank = (value) => value === null || value === undefined || (typeof value === "string" && value.trim() === "");
const isError = (value) => typeof value === "object" && value !== null && "error" in value;
const truth = (value) => (typeof value === "boolean" ? value : value === 1 ? true : value === 0 ? false : null);

/** Whether a stored value and its recalculated value are the same figure. */
export function sameValue(stored, recalculated) {
  if (isBlank(stored) || isBlank(recalculated)) return isBlank(stored) && isBlank(recalculated);
  if (isError(stored) || isError(recalculated)) return isError(stored) && isError(recalculated) && stored.error === recalculated.error;
  if (typeof stored === "boolean" || typeof recalculated === "boolean") {
    const a = truth(stored);
    return a !== null && a === truth(recalculated);
  }
  if (typeof stored === "number" && typeof recalculated === "number") return Math.abs(stored - recalculated) <= NUMBER_TOLERANCE;
  if (typeof stored === "string" && typeof recalculated === "string") return stored.trim() === recalculated.trim();
  return false;
}

/**
 * Each formula cell whose stored value differs from its recalculated value,
 * less the excluded ones.
 * @param {Record<string, Uint8Array|Buffer>} stored - the written set by name
 * @param {Record<string, Uint8Array|Buffer>} recalculated - the same set recalculated
 * @param {(key: string) => boolean} [excluded] - true for a <file>!<sheet>!<cell> to leave out
 * @returns {Promise<Array<{key: string, stored: *, recalculated: *, formula: string}>>}
 */
export async function compareStoredToRecalculated(stored, recalculated, excluded = () => false) {
  const differences = [];
  for (const name of Object.keys(stored).sort()) {
    if (!recalculated[name]) throw new Error(`${name} has no recalculated copy`);
    const before = await formulaValues(stored[name]);
    const after = await formulaValues(recalculated[name]);
    for (const [cell, { value, formula }] of before) {
      const key = `${name}!${cell}`;
      if (excluded(key)) continue;
      const recalculatedValue = after.get(cell)?.value ?? null;
      if (!sameValue(value, recalculatedValue)) differences.push({ key, stored: value, recalculated: recalculatedValue, formula });
    }
  }
  return differences;
}

/** The volatile formula cells, as <file>!<sheet>!<cell> keys. */
export function volatileCellKeys(volatileCells) {
  return new Set(volatileCells.cells.filter((cell) => cell.type === "volatile formula").map((cell) => cell.key.replace(/^cell\//, "")));
}

// ── The link graph ──────────────────────────────────────────────────────

/**
 * Every edge of a workbook set's external links: a cell of a linked workbook
 * to each cell of the reading workbook whose formula reads it.
 * @param {Record<string, Uint8Array|Buffer>} files - the .xlsx files by name
 * @returns {Promise<{edges: Array<{source: string, reader: string, readerFile: string}>, missing: string[]}>}
 *   source and reader are <file>!<sheet>!<cell>; missing names each link to a workbook outside the set
 */
export async function linkGraph(files) {
  const edges = [];
  const missing = [];
  for (const name of Object.keys(files).sort()) {
    for (const entry of await linkAddressedCells(await JSZip.loadAsync(files[name]))) {
      if (!entry.targetFile || !files[entry.targetFile]) {
        missing.push(`${name} links ${entry.targetFile ?? `[${entry.index}]`}, which the set does not hold`);
        continue;
      }
      for (const reader of entry.sources) {
        if (reader === "definedName") continue;
        edges.push({ source: `${entry.targetFile}!${entry.sheet}!${entry.cell}`, reader: `${name}!${reader}`, readerFile: name });
      }
    }
  }
  return { edges, missing: [...new Set(missing)] };
}

// A small seeded generator, so a run perturbs every source by the same amount.
function mulberry32(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const splitKey = (key) => {
  const first = key.indexOf("!");
  const last = key.lastIndexOf("!");
  return { file: key.slice(0, first), sheet: key.slice(first + 1, last), cell: key.slice(last + 1) };
};

/**
 * The source workbooks with every linked source cell moved: each source, in
 * key order, by 1000 plus a seeded amount under 1000 to two decimals, so two
 * sources of one formula cannot cancel. A number gains the amount, a blank,
 * boolean or error becomes it, and text gains "~" and its key.
 * @param {Record<string, Uint8Array|Buffer>} recalculated - the recalculated set by name
 * @param {string[]} sources - the source cells, <file>!<sheet>!<cell>
 * @returns {Promise<Record<string, Uint8Array|Buffer>>} the set with each source workbook perturbed
 */
export async function perturbSources(recalculated, sources) {
  const random = mulberry32(1);
  const writes = {};
  const cells = {};
  for (const key of [...new Set(sources)].sort()) {
    const delta = 1000 + Math.floor(random() * 100000) / 100;
    const { file, sheet, cell } = splitKey(key);
    cells[file] ??= await sheetCells(recalculated[file]);
    const value = cells[file].get(`${sheet}!${cell}`)?.value ?? null;
    const moved = typeof value === "number" ? value + delta : typeof value === "string" && value.trim() !== "" ? `${value}~${key}` : delta;
    ((writes[file] ??= {})[sheet] ??= {})[cell] = moved;
  }
  const perturbed = { ...recalculated };
  for (const [file, fileWrites] of Object.entries(writes)) {
    perturbed[file] = await applyCellWrites(recalculated[file], fileWrites, { refreshFormulaResults: false });
  }
  return perturbed;
}

/**
 * One reading workbook recalculated one hop from its siblings: its link
 * caches refreshed from them, then one LibreOffice round trip.
 * @param {Record<string, Uint8Array|Buffer>} siblings - the other workbooks by name
 * @param {string} name - the reading workbook's file name
 * @param {Uint8Array|Buffer} bytes - the reading workbook as written
 * @returns {Promise<Buffer>} the recalculated reading workbook
 */
export async function recalculateOneHop(siblings, name, bytes) {
  const dir = resolve(tmpdir(), `workbook-hop-${randomBytes(4).toString("hex")}`);
  mkdirSync(dir, { recursive: true });
  try {
    for (const [sibling, siblingBytes] of Object.entries(siblings)) {
      if (sibling !== name) writeFileSync(resolve(dir, sibling), siblingBytes);
    }
    writeFileSync(resolve(dir, name), bytes);
    await refreshExternalLinkCaches(dir, name);
    xslRoundtrip(getLibreOffice(), `file://${resolve(dir, "lo_profile")}`, dir, resolve(dir, name));
    return readFileSync(resolve(dir, name));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
