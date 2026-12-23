// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// workbook-integrity.js — the parts of an xlsx that Excel repairs, or refuses
// to follow, when it opens the file. Each rule returns one line per fault:
//
// - a part [Content_Types].xml names is missing, or a part has no content type;
// - a relationship's internal target does not exist;
// - xl/calcChain.xml names a cell with no formula or a sheet past the last;
// - a shared string, style or number format index is out of range;
// - a part holds alternateUrls, absPath, a file:/// URL or an absolute path;
// - an external link part's sheet names differ from its target workbook's;
// - a defined name refers to a sheet the workbook does not have.
//
// Pure functions over a loaded JSZip, so a test, the CLI and the writer can
// all run them. The external link rule needs the target workbook, which only
// the caller can find: it passes the sheet names of the set's workbooks as
// `siblings`, so it need not hold every workbook at once.

import { calcChainProblems } from "./calc-chain.js";
import { decodeXmlEntities } from "./xlsx-parts.js";

const CONTENT_TYPES = "[Content_Types].xml";
const WORKBOOK = "xl/workbook.xml";
// ECMA-376 Part 1 18.8.30: number formats 0 to 163 are built in.
const FIRST_CUSTOM_NUMBER_FORMAT = 164;

const attr = (tag, name) => {
  const match = tag.match(new RegExp(`\\s${name}="([^"]*)"`));
  return match ? decodeXmlEntities(match[1]) : null;
};

// Several rules read the same parts; each part is decompressed once per zip.
const texts = new WeakMap();
async function text(zip, path) {
  if (!texts.has(zip)) texts.set(zip, new Map());
  const cache = texts.get(zip);
  if (!cache.has(path)) {
    const file = zip.file(path);
    cache.set(path, file ? file.async("string") : Promise.resolve(null));
  }
  return cache.get(path);
}

const partPaths = (zip) =>
  Object.keys(zip.files)
    .filter((path) => !zip.files[path].dir)
    .sort();

/** The workbook's sheet names, in order. */
export async function sheetNamesOf(zip) {
  const xml = await text(zip, WORKBOOK);
  if (!xml) return [];
  return [...xml.matchAll(/<sheet\s[^>]*\/?>/g)].map((match) => attr(match[0], "name"));
}

/** Every part has a content type, and every part an Override names exists. */
export async function contentTypeProblems(zip) {
  const xml = await text(zip, CONTENT_TYPES);
  if (!xml) return [`${CONTENT_TYPES} is missing`];
  const defaults = new Set([...xml.matchAll(/<Default\s[^>]*\/?>/g)].map((match) => (attr(match[0], "Extension") || "").toLowerCase()));
  const overrides = new Set([...xml.matchAll(/<Override\s[^>]*\/?>/g)].map((match) => attr(match[0], "PartName")));
  const problems = [];
  for (const partName of [...overrides].sort()) {
    if (!zip.file(partName.replace(/^\//, ""))) problems.push(`${CONTENT_TYPES} names ${partName}, which the file does not hold`);
  }
  for (const path of partPaths(zip)) {
    if (path === CONTENT_TYPES) continue;
    const extension = path.includes(".") ? path.slice(path.lastIndexOf(".") + 1).toLowerCase() : "";
    if (!overrides.has(`/${path}`) && !defaults.has(extension)) problems.push(`${path} has no content type`);
  }
  return problems;
}

// The part a relationship's target names: absolute from the package root when
// it starts "/", otherwise relative to the folder that holds the _rels folder.
function resolveTarget(relsPath, target) {
  const decoded = decodeURIComponent(target);
  if (decoded.startsWith("/")) return decoded.slice(1);
  const base = relsPath.replace(/_rels\/[^/]*\.rels$/, "");
  const parts = (base + decoded).split("/");
  const resolved = [];
  for (const part of parts) {
    if (part === "..") resolved.pop();
    else if (part !== "." && part !== "") resolved.push(part);
  }
  return resolved.join("/");
}

/** Every internal relationship's target exists. */
export async function relationshipProblems(zip) {
  const problems = [];
  for (const path of partPaths(zip).filter((p) => /(^|\/)_rels\/[^/]*\.rels$/.test(p))) {
    const xml = await text(zip, path);
    for (const [tag] of xml.matchAll(/<Relationship\s[^>]*\/?>/g)) {
      if (attr(tag, "TargetMode") === "External") continue;
      const target = attr(tag, "Target");
      if (target === null) continue;
      const part = resolveTarget(path, target);
      if (!zip.file(part)) problems.push(`${path}: relationship ${attr(tag, "Id")} targets ${part}, which the file does not hold`);
    }
  }
  return problems;
}

/** Each cell's shared string and style index, and each style's number format, is in range. */
export async function indexProblems(zip) {
  const problems = [];
  const sharedStrings = await text(zip, "xl/sharedStrings.xml");
  const stringCount = sharedStrings ? (sharedStrings.match(/<si[\s>]/g) || []).length : 0;
  const styles = await text(zip, "xl/styles.xml");
  const cellXfsXml = styles ? (styles.match(/<cellXfs[\s\S]*?<\/cellXfs>/) || [""])[0] : "";
  const xfs = [...cellXfsXml.matchAll(/<xf\s[^>]*?\/?>/g)].map((match) => match[0]);
  const customFormats = new Set([...(styles || "").matchAll(/<numFmt\s[^>]*\/?>/g)].map((match) => Number(attr(match[0], "numFmtId"))));
  xfs.forEach((xf, index) => {
    const numFmtId = Number(attr(xf, "numFmtId") ?? 0);
    if (numFmtId >= FIRST_CUSTOM_NUMBER_FORMAT && !customFormats.has(numFmtId)) {
      problems.push(`xl/styles.xml: cell style ${index} uses number format ${numFmtId}, which styles.xml does not define`);
    }
  });
  for (const path of partPaths(zip).filter((p) => /^xl\/worksheets\/[^/]*\.xml$/.test(p))) {
    const xml = await text(zip, path);
    for (const match of xml.matchAll(/<c\s([^>]*?)(\/>|>([\s\S]*?)<\/c>)/g)) {
      const attributes = match[1];
      const ref = (attributes.match(/\br="([^"]*)"/) || [])[1];
      const style = attributes.match(/\bs="(\d+)"/);
      if (style && Number(style[1]) >= xfs.length) {
        problems.push(`${path}!${ref}: style ${style[1]} is past the ${xfs.length} cell styles`);
      }
      if (/\bt="s"/.test(attributes) && match[3]) {
        const value = match[3].match(/<v>(\d+)<\/v>/);
        if (value && Number(value[1]) >= stringCount) {
          problems.push(`${path}!${ref}: shared string ${value[1]} is past the ${stringCount} shared strings`);
        }
      }
    }
  }
  return problems;
}

// The elements SpreadsheetML allows a cell at most one of.
const ONE_PER_CELL = ["f", "v", "is"];

/** No cell holds a second formula, value or inline string. */
export async function cellElementProblems(zip) {
  const problems = [];
  for (const path of partPaths(zip).filter((p) => /^xl\/worksheets\/[^/]*\.xml$/.test(p))) {
    const xml = await text(zip, path);
    for (const match of xml.matchAll(/<c\s([^>]*?)(\/>|>([\s\S]*?)<\/c>)/g)) {
      if (!match[3]) continue;
      for (const element of ONE_PER_CELL) {
        const count = (match[3].match(new RegExp(`<${element}(?=[\\s>/])`, "g")) || []).length;
        if (count > 1) {
          const ref = (match[1].match(/\br="([^"]*)"/) || [])[1];
          problems.push(`${path}!${ref}: ${count} <${element}> elements, where a cell holds one`);
        }
      }
    }
  }
  return problems;
}

const ABSOLUTE_PATH = /(?:^|["'>\s])(?:file:\/\/\/|[A-Za-z]:\\|\\\\[^\\\s"]+\\|\/Users\/|\/home\/)/;

/** No part names the folder a workbook was last saved in. */
export async function absolutePathProblems(zip) {
  const problems = [];
  for (const path of partPaths(zip).filter((p) => /\.(xml|rels)$/.test(p))) {
    const xml = await text(zip, path);
    if (xml.includes("alternateUrls")) problems.push(`${path}: alternateUrls`);
    if (xml.includes("absPath")) problems.push(`${path}: absPath`);
    if (xml.includes("file:///")) problems.push(`${path}: file:/// URL`);
    for (const [tag] of xml.matchAll(/<Relationship\s[^>]*\/?>/g)) {
      const target = attr(tag, "Target") || "";
      if (/^(?:\/|[A-Za-z]:|\\\\)/.test(target) && attr(tag, "TargetMode") === "External") problems.push(`${path}: ${target}`);
    }
    const stripped = xml.replace(/<Relationship\s[^>]*\/?>/g, "");
    if (!xml.includes("file:///") && ABSOLUTE_PATH.test(stripped)) problems.push(`${path}: absolute path`);
  }
  return problems;
}

/**
 * Each external link part's sheet names as a set equal the target workbook's.
 * Order is not compared: Excel finds a linked sheet by name.
 * @param {JSZip} zip
 * @param {Map<string, string[]>} siblings - the sheet names of the set's workbooks by file name
 */
export async function externalLinkSheetProblems(zip, siblings = new Map()) {
  const problems = [];
  for (const path of partPaths(zip).filter((p) => /^xl\/externalLinks\/externalLink\d+\.xml$/.test(p))) {
    const rels = await text(zip, path.replace(/externalLink(\d+)\.xml$/, "_rels/externalLink$1.xml.rels"));
    const relTag = rels ? (rels.match(/<Relationship\s[^>]*\/?>/) || [null])[0] : null;
    const target = relTag ? decodeURIComponent(attr(relTag, "Target") || "") : "";
    const fileName = target.split(/[\\/]/).pop();
    const targetSheets = siblings.get(fileName);
    if (!targetSheets) continue;
    const xml = await text(zip, path);
    const linked = new Set([...xml.matchAll(/<sheetName\s[^>]*\/?>/g)].map((match) => attr(match[0], "val")));
    const actual = new Set(targetSheets);
    const missing = [...actual].filter((name) => !linked.has(name)).sort();
    const extra = [...linked].filter((name) => !actual.has(name)).sort();
    if (missing.length > 0)
      problems.push(`${path}: the link to ${fileName} leaves out its sheet${missing.length > 1 ? "s" : ""} ${missing.join(", ")}`);
    if (extra.length > 0) problems.push(`${path}: the link to ${fileName} names ${extra.join(", ")}, which ${fileName} does not have`);
  }
  return problems;
}

/**
 * Each defined name states a formula, and its sheet references name a sheet of
 * the workbook. Excel does not open a workbook that holds a name with none.
 */
export async function definedNameProblems(zip) {
  const xml = await text(zip, WORKBOOK);
  if (!xml) return [];
  const sheets = new Set(await sheetNamesOf(zip));
  const problems = [];
  for (const match of xml.matchAll(/<definedName\s([^>]*)>([\s\S]*?)<\/definedName>/g)) {
    const name = attr(`<x ${match[1]}>`, "name");
    const formula = decodeXmlEntities(match[2]);
    if (formula.trim() === "") problems.push(`${WORKBOOK}: defined name ${name} states no formula`);
    for (const reference of formula.matchAll(/(?:'((?:[^']|'')+)'|(\[\d+\])?([A-Za-z_][\w.]*))!/g)) {
      if (reference[2]) continue;
      const sheet = reference[1] !== undefined ? reference[1].replace(/''/g, "'") : reference[3];
      if (/^\[\d+\]/.test(sheet)) continue;
      if (!sheets.has(sheet))
        problems.push(`${WORKBOOK}: defined name ${name} refers to sheet "${sheet}", which the workbook does not have`);
    }
  }
  return problems;
}

/** The rules by name, each taking (zip, siblings). */
export const INTEGRITY_RULES = {
  contentTypes: (zip) => contentTypeProblems(zip),
  relationships: (zip) => relationshipProblems(zip),
  calcChain: (zip) => calcChainProblems(zip),
  indexes: (zip) => indexProblems(zip),
  cellElements: (zip) => cellElementProblems(zip),
  absolutePaths: (zip) => absolutePathProblems(zip),
  externalLinkSheets: (zip, siblings) => externalLinkSheetProblems(zip, siblings),
  definedNames: (zip) => definedNameProblems(zip),
};

/**
 * Every fault the rules find in one workbook, each prefixed with its rule.
 * @param {JSZip} zip
 * @param {Object} [options]
 * @param {Map<string, string[]>} [options.siblings] - the sheet names of the set's workbooks by file name
 * @param {string[]} [options.rules] - the rules to run, by name; all by default
 * @returns {Promise<string[]>}
 */
export async function workbookProblems(zip, { siblings = new Map(), rules = Object.keys(INTEGRITY_RULES) } = {}) {
  const problems = [];
  for (const rule of rules) {
    for (const problem of await INTEGRITY_RULES[rule](zip, siblings)) problems.push(`${rule}: ${problem}`);
  }
  return problems;
}

// ── Formula keeping ─────────────────────────────────────────────────────

const columnNumber = (letters) => [...letters].reduce((total, letter) => total * 26 + letter.charCodeAt(0) - 64, 0);
const splitRef = (ref) => {
  const [, letters, digits] = ref.match(/^([A-Z]+)(\d+)$/);
  return { column: columnNumber(letters), row: Number(digits) };
};

// The cells of a worksheet that carry a formula.
function formulaCellsOf(xml) {
  const cells = new Set();
  for (const match of xml.matchAll(/<c\s[^>]*?\br="([A-Z]+\d+)"[^>]*?(?:\/>|>([\s\S]*?)<\/c>)/g)) {
    if (match[2] && /<f[\s>/]/.test(match[2])) cells.add(match[1]);
  }
  return cells;
}

/**
 * The template formula cells a written workbook holds as values. Sheets are
 * matched by position, because a Company package with a year end other than
 * March renames the month tabs; each cell is named by the template's sheet.
 * @param {JSZip} templateZip
 * @param {JSZip} writtenZip
 * @returns {Promise<string[]>} "Sheet!A1" refs, in sheet then row then column order
 */
export async function formulasTurnedToValues(templateZip, writtenZip) {
  const templateSheets = await sheetNamesOf(templateZip);
  const writtenSheets = await sheetNamesOf(writtenZip);
  const templatePaths = await sheetPathsOf(templateZip);
  const writtenPaths = await sheetPathsOf(writtenZip);
  const lost = [];
  for (const [index, sheet] of templateSheets.entries()) {
    const kept = formulaCellsOf((await text(writtenZip, writtenPaths.get(writtenSheets[index]))) || "");
    const cells = [...formulaCellsOf(await text(templateZip, templatePaths.get(sheet)))].filter((ref) => !kept.has(ref));
    cells.sort((a, b) => splitRef(a).row - splitRef(b).row || splitRef(a).column - splitRef(b).column);
    for (const ref of cells) lost.push(`${sheet}!${ref}`);
  }
  return lost;
}

async function sheetPathsOf(zip) {
  const workbook = await text(zip, WORKBOOK);
  const rels = await text(zip, "xl/_rels/workbook.xml.rels");
  const targets = new Map(
    [...(rels || "").matchAll(/<Relationship\s[^>]*\/?>/g)].map((match) => [
      attr(match[0], "Id"),
      resolveTarget("xl/_rels/workbook.xml.rels", attr(match[0], "Target")),
    ]),
  );
  return new Map(
    [...(workbook || "").matchAll(/<sheet\s[^>]*\/?>/g)].map((match) => [attr(match[0], "name"), targets.get(attr(match[0], "r:id"))]),
  );
}

/** Whether "Sheet!A1" falls in one of an allow-list's entries: { sheets: RegExp, range: "E5:E300", reason }. */
export function isAllowedValue(allowList, sheetRef) {
  const bang = sheetRef.lastIndexOf("!");
  const sheet = sheetRef.slice(0, bang);
  const { column, row } = splitRef(sheetRef.slice(bang + 1));
  return allowList.some((entry) => {
    if (!entry.sheets.test(sheet)) return false;
    const [from, to] = entry.range.split(":").map(splitRef);
    return column >= from.column && column <= to.column && row >= from.row && row <= to.row;
  });
}

/**
 * The template formula cells a written workbook holds as values that its
 * template's allow-list does not declare.
 * @param {JSZip} templateZip
 * @param {JSZip} writtenZip
 * @param {Array<{sheets: RegExp, range: string, reason: string}>} allowList
 * @returns {Promise<string[]>}
 */
export async function formulaKeepingProblems(templateZip, writtenZip, allowList) {
  return (await formulasTurnedToValues(templateZip, writtenZip))
    .filter((ref) => !isAllowedValue(allowList, ref))
    .map((ref) => `${ref} holds a value where its template has a formula`);
}
