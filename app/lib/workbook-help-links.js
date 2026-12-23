// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// workbook-help-links.js — Links from a package's workbooks to its web manual:
// a "Help" link on the first sheet a person opens, and the manual's address in
// place of the company's old home page. It edits the sheet's XML, so it works
// on any version of a workbook and leaves every other cell as it was.

import JSZip from "jszip";

import { manualUrl } from "./package-help.js";

const OLD_ADDRESS = "http://www.diyaccounting.co.uk/";
const HELP_WORDS = "Help: the web manual";
const HYPERLINK_TYPE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink";
const LINK_COLOUR = "FF0000FF";
const MONTHS = ["Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar"];

const newLink = (product, file, sheet, cell) => ({
  product,
  file,
  sheet,
  cell,
  url: manualUrl(product),
  words: HELP_WORDS,
  replaces: null,
});
const movedLink = (product, file, sheet, cell, page, words) => ({
  product,
  file,
  sheet,
  cell,
  url: manualUrl(page),
  words,
  replaces: OLD_ADDRESS,
});

// An employee keeps the printed payslip, so its five cells keep the company's address as their words.
const payslipLinks = (product) => [
  movedLink(product, "Payslips.xlsx", "Employee", "Q3", "payslip", HELP_WORDS),
  ...MONTHS.map((month) => movedLink(product, "Payslips.xlsx", month, "B1", "payslip", HELP_WORDS)),
  ...["B19", "B33", "B48", "B62", "B77"].map((cell) => movedLink(product, "Payslips.xlsx", "Payslips", cell, "payslip", null)),
];

/**
 * Every link: the product's template folder, the template's file, the sheet
 * and cell, the address, the words (null keeps the cell's own) and the address
 * that the link replaces (null for a new link in an empty cell).
 */
export const HELP_LINKS = [
  newLink("bst", "bst-excel.xlsx", "Home", "E12"),
  newLink("taxi", "taxi-excel.xlsx", "Home", "E12"),
  newLink("se", "Financialaccounts.xlsx", "Business Details", "N7"),
  ...payslipLinks("se"),
  newLink("ltd", "Financialaccounts.xlsx", "OpenAccounts", "C7"),
  movedLink("ltd", "Financialaccounts.xlsx", "TrialBalance", "B1", "ltd", HELP_WORDS),
  ...payslipLinks("ltd"),
];

const escapeXml = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const attribute = (tag, name) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];

async function editor(bytes) {
  const zip = await JSZip.loadAsync(bytes);
  const parts = new Map();
  const read = async (path) => {
    if (!parts.has(path)) {
      const file = zip.file(path);
      if (!file) throw new Error(`The workbook has no ${path}`);
      parts.set(path, await file.async("string"));
    }
    return parts.get(path);
  };
  const write = (path, xml) => {
    parts.set(path, xml);
    zip.file(path, xml, { date: zip.file(path).date, createFolders: false });
  };
  return { zip, read, write };
}

async function sheetPaths({ read }) {
  const workbook = await read("xl/workbook.xml");
  const targets = new Map(
    [...(await read("xl/_rels/workbook.xml.rels")).matchAll(/<Relationship\b[^>]*>/g)].map(([tag]) => [
      attribute(tag, "Id"),
      attribute(tag, "Target").replace(/^\/?(xl\/)?/, "xl/"),
    ]),
  );
  return new Map([...workbook.matchAll(/<sheet\b[^>]*>/g)].map(([tag]) => [attribute(tag, "name"), targets.get(attribute(tag, "r:id"))]));
}

const relsPathOf = (sheetPath) => sheetPath.replace(/([^/]+)$/, "_rels/$1.rels");

async function addSharedString({ read, write }, text) {
  const path = "xl/sharedStrings.xml";
  const xml = await read(path);
  const index = [...xml.matchAll(/<si>|<si\/>/g)].length;
  const next = xml
    .replace(/(<sst\b[^>]*\bcount=")(\d+)"/, (_, head, count) => `${head}${Number(count) + 1}"`)
    .replace(/(<sst\b[^>]*\buniqueCount=")(\d+)"/, (_, head, count) => `${head}${Number(count) + 1}"`)
    .replace("</sst>", `<si><t>${escapeXml(text)}</t></si></sst>`);
  write(path, next);
  return index;
}

function appended(xml, list, item) {
  const block = xml.match(new RegExp(`<${list}\\b[^>]*>[\\s\\S]*?</${list}>`))[0];
  const count = Number(attribute(block.match(/^<[^>]*>/)[0], "count"));
  const grown = block.replace(/count="\d+"/, `count="${count + 1}"`).replace(`</${list}>`, `${item}</${list}>`);
  return { xml: xml.replace(block, () => grown), index: count };
}

const itemsOf = (xml, list, tag) =>
  [
    ...xml
      .match(new RegExp(`<${list}\\b[^>]*>([\\s\\S]*?)</${list}>`))[1]
      .matchAll(new RegExp(`<${tag}\\b[^>]*/>|<${tag}\\b[^>]*>[\\s\\S]*?</${tag}>`, "g")),
  ].map(([item]) => item);

// The cell's own style with a blue underlined font, so the link keeps the sheet's fill and borders.
async function linkStyle({ read, write }, styleIndex) {
  const path = "xl/styles.xml";
  let xml = await read(path);
  const format = itemsOf(xml, "cellXfs", "xf")[styleIndex];
  const font = itemsOf(xml, "fonts", "font")[Number(attribute(format, "fontId"))];
  const inner = font.replace(/^<font\b[^>]*>|<\/font>$/g, "").replace(/<u\b[^>]*\/>|<color\b[^>]*\/>/g, "");
  // CT_Font's order: bold, italic and strike come before the colour, then the size, the underline and the name.
  const before = inner.match(/^(?:<(?:b|i|strike|condense|extend|outline|shadow)\b[^>]*\/>)*/)[0];
  const size = inner.match(/<sz\b[^>]*\/>/)?.[0] ?? "";
  const rest = inner.slice(before.length).replace(size, "");
  const added = appended(xml, "fonts", `<font>${before}<u/>${size}<color rgb="${LINK_COLOUR}"/>${rest}</font>`);
  const linked = format.replace(/fontId="\d+"/, `fontId="${added.index}"`).replace(/ applyFont="[^"]*"/, "");
  const styled = appended(added.xml, "cellXfs", linked.replace(/^<xf\b/, '<xf applyFont="1"'));
  write(path, styled.xml);
  return styled.index;
}

// CT_Worksheet's elements that follow the hyperlinks.
const AFTER_HYPERLINKS =
  /<(?:printOptions|pageMargins|pageSetup|headerFooter|rowBreaks|colBreaks|customProperties|cellWatches|ignoredErrors|smartTags|drawing|legacyDrawing|legacyDrawingHF|picture|oleObjects|controls|webPublishItems|tableParts|extLst)\b/;

async function addHyperlink(edit, sheetPath, cell, url) {
  const relsPath = relsPathOf(sheetPath);
  const rels = await edit.read(relsPath);
  const taken = [...rels.matchAll(/Id="rId(\d+)"/g)].map(([, id]) => Number(id));
  const id = `rId${Math.max(0, ...taken) + 1}`;
  edit.write(
    relsPath,
    rels.replace(
      "</Relationships>",
      `<Relationship Id="${id}" Type="${HYPERLINK_TYPE}" Target="${escapeXml(url)}" TargetMode="External"/></Relationships>`,
    ),
  );
  const xml = await edit.read(sheetPath);
  const element = `<hyperlink ref="${cell}" r:id="${id}"/>`;
  if (xml.includes("</hyperlinks>")) return edit.write(sheetPath, xml.replace("</hyperlinks>", `${element}</hyperlinks>`));
  const tail = xml.indexOf("</sheetData>");
  const at = xml.slice(tail).search(AFTER_HYPERLINKS);
  const position = at < 0 ? xml.indexOf("</worksheet>") : tail + at;
  return edit.write(sheetPath, `${xml.slice(0, position)}<hyperlinks>${element}</hyperlinks>${xml.slice(position)}`);
}

const cellPattern = (cell) => new RegExp(`<c r="${cell}"[^>]*/>|<c r="${cell}"[^>]*>[\\s\\S]*?</c>`);

async function linkOf(edit, sheetPath, cell) {
  const xml = await edit.read(sheetPath);
  const tag = [...xml.matchAll(/<hyperlink\b[^>]*>/g)].map(([one]) => one).find((one) => attribute(one, "ref") === cell);
  if (!tag) return null;
  const rels = await edit.read(relsPathOf(sheetPath));
  const relationship = [...rels.matchAll(/<Relationship\b[^>]*>/g)]
    .map(([one]) => one)
    .find((one) => attribute(one, "Id") === attribute(tag, "r:id"));
  return { relationship, url: attribute(relationship, "Target") };
}

async function writeWords(edit, sheetPath, link, styleOf) {
  const xml = await edit.read(sheetPath);
  const found = xml.match(cellPattern(link.cell));
  if (!found) throw new Error(`${link.file} ${link.sheet}!${link.cell}: the sheet holds no such cell`);
  const style = await styleOf(Number(attribute(found[0].match(/^<c[^>]*>/)[0], "s") ?? 0));
  const index = await addSharedString(edit, link.words);
  edit.write(
    sheetPath,
    xml.replace(found[0], () => `<c r="${link.cell}" s="${style}" t="s"><v>${index}</v></c>`),
  );
}

/**
 * A workbook with its help links. A link that is already there is left alone,
 * so a second run changes nothing.
 * @param {Uint8Array} bytes - an .xlsx
 * @param {typeof HELP_LINKS} links - the links of this one file
 * @returns {Promise<{bytes: Uint8Array, written: typeof HELP_LINKS}>}
 */
export async function withHelpLinks(bytes, links) {
  const edit = await editor(bytes);
  const paths = await sheetPaths(edit);
  const written = [];
  for (const link of links) {
    const where = `${link.file} ${link.sheet}!${link.cell}`;
    const sheetPath = paths.get(link.sheet);
    if (!sheetPath) throw new Error(`${where}: the workbook has no such sheet`);
    const present = await linkOf(edit, sheetPath, link.cell);
    if (present?.url === link.url) continue;
    if (link.replaces) {
      if (present?.url !== link.replaces) throw new Error(`${where}: expected a link to ${link.replaces}, found ${present?.url ?? "none"}`);
      const relsPath = relsPathOf(sheetPath);
      const moved = present.relationship.replace(link.replaces, () => escapeXml(link.url));
      edit.write(
        relsPath,
        (await edit.read(relsPath)).replace(present.relationship, () => moved),
      );
      if (link.words) await writeWords(edit, sheetPath, link, async (style) => style);
    } else {
      const cell = (await edit.read(sheetPath)).match(cellPattern(link.cell))?.[0] ?? "";
      if (present || /<(?:v|f|is)\b/.test(cell)) throw new Error(`${where}: the cell is not empty, so the Help link needs another`);
      await writeWords(edit, sheetPath, link, (style) => linkStyle(edit, style));
      await addHyperlink(edit, sheetPath, link.cell, link.url);
    }
    written.push(link);
  }
  if (written.length === 0) return { bytes, written };
  return { bytes: await edit.zip.generateAsync({ type: "uint8array", compression: "DEFLATE", compressionOptions: { level: 6 } }), written };
}
