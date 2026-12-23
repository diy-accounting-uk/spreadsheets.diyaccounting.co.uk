// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// manual.js — The parts of a product manual's build that need no pandoc: the
// front matter, the fixed heading ids and their committed list, the cells and
// the reference footnotes a manual names, the rate tables read from the tax
// data, the markdown pandoc is given, the sidecar index of the web page, and
// the manifest of the documents the download page lists. app/bin/build-manuals.js
// and app/lib/guide.js put these through pandoc; the tests run them as they are.

import { readFileSync, readdirSync } from "fs";
import { resolve, extname, basename, dirname } from "path";
import { fileURLToPath } from "url";
import { load as loadYaml } from "js-yaml";
import { parse as parseTOML } from "smol-toml";
import JSZip from "jszip";
import { mergeReferences } from "./references.js";
import { buildSheetMap } from "./xlsx-parts.js";
import { shareTags } from "./share-tags.js";

export const SITE_URL = "https://spreadsheets.diyaccounting.co.uk";
export const MANIFEST_FILE = "manifest.json";

const FRONT_MATTER = /^---\n([\s\S]*?)\n---\n/;
const HEADING = /^(#{1,6}) (.*?)(?: \{#([a-z0-9-]+)\})?\s*$/;
const CELL = /`([^`!]+)!(\$?[A-Z]{1,3}\$?[0-9]+)`/g;
const FOOTNOTE = /\[\^(REF[0-9]+)\]/g;
const TABLE_MARKER = /^\{\{(rates|table) ([a-z0-9-]+)\}\}$/;
const DATA_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..", "data");

/**
 * A manual's front matter and its markdown after it.
 * @param {string} text - the manual source
 * @returns {{meta: Object, body: string}}
 */
export function parseManual(text) {
  const match = text.match(FRONT_MATTER);
  if (!match) throw new Error("A manual starts with a front matter block between two --- lines");
  const meta = loadYaml(match[1]);
  for (const field of ["title", "product", "taxData", "docs"]) {
    if (typeof meta?.[field] !== "string" || meta[field] === "") throw new Error(`The manual's front matter has no ${field}`);
  }
  if (meta.videos !== undefined && (typeof meta.videos !== "object" || Array.isArray(meta.videos))) {
    throw new Error("The manual's front matter videos map a heading id to a video id");
  }
  if (meta.examples !== undefined && (!Array.isArray(meta.examples) || meta.examples.some((folder) => typeof folder !== "string"))) {
    throw new Error("The manual's front matter examples list the examples folders that hold its workbooks");
  }
  return {
    meta: { ...meta, videos: meta.videos || {}, examples: meta.examples || [`${meta.product}-latest`] },
    body: text.slice(match[0].length),
  };
}

/**
 * True when a markdown file starts with a manual's front matter: a block that
 * names the product. A guide whose block gives only a title is built as it is.
 */
export function isManual(text) {
  const match = text.match(FRONT_MATTER);
  if (!match) return false;
  const meta = loadYaml(match[1]);
  return typeof meta?.product === "string";
}

/**
 * The headings of a manual body, in order, outside fenced code.
 * @returns {Array<{line: number, level: number, title: string, id: string|undefined}>}
 */
export function headingsOf(body) {
  const headings = [];
  let fenced = false;
  body.split("\n").forEach((line, index) => {
    if (/^(```|~~~)/.test(line)) fenced = !fenced;
    if (fenced) return;
    const match = line.match(HEADING);
    if (match) headings.push({ line: index + 1, level: match[1].length, title: match[2], id: match[3] });
  });
  return headings;
}

/**
 * The faults between a manual's headings and its committed list of ids: a
 * heading with no id, an id without the product's prefix, two headings with
 * one id, an id in the list that no heading carries, and a heading's id that
 * the list lacks.
 * @param {Array} headings - from headingsOf
 * @param {string[]} listed - the committed ids
 * @param {string} product - the id prefix
 * @returns {string[]}
 */
export function anchorFaults(headings, listed, product) {
  const faults = [];
  const seen = new Map();
  for (const heading of headings) {
    if (!heading.id) {
      faults.push(`line ${heading.line}: "${heading.title}" has no fixed id`);
      continue;
    }
    if (!heading.id.startsWith(`${product}-`)) faults.push(`line ${heading.line}: the id ${heading.id} does not start with ${product}-`);
    if (seen.has(heading.id)) faults.push(`line ${heading.line}: the id ${heading.id} is also on line ${seen.get(heading.id)}`);
    else seen.set(heading.id, heading.line);
  }
  const listedSet = new Set(listed);
  for (const id of listed) if (!seen.has(id)) faults.push(`the listed id ${id} is on no heading`);
  for (const [id, line] of seen) if (!listedSet.has(id)) faults.push(`line ${line}: the id ${id} is not in the list`);
  return faults;
}

/** The ids of a committed anchor list (`ids = [...]` in TOML). */
export function readAnchorList(path) {
  const ids = parseTOML(readFileSync(path, "utf8")).ids;
  if (!Array.isArray(ids)) throw new Error(`${path} holds no ids list`);
  return ids;
}

/** The `Sheet!Cell` names a manual body writes, each once, in order. */
export function cellsOf(body) {
  const cells = [];
  for (const match of body.matchAll(CELL)) {
    const cell = { sheet: match[1], cell: match[2].replace(/\$/g, "") };
    if (!cells.some((one) => one.sheet === cell.sheet && one.cell === cell.cell)) cells.push(cell);
  }
  return cells;
}

/** The reference ids a manual body cites as footnotes, each once, in order. */
export function referencesOf(body) {
  return [...new Set([...body.matchAll(FOOTNOTE)].map((match) => match[1]))];
}

function columnNumber(letters) {
  return [...letters].reduce((total, letter) => total * 26 + letter.charCodeAt(0) - 64, 0);
}

function splitCell(ref) {
  const [, letters, row] = ref.match(/^([A-Z]+)([0-9]+)$/);
  return { column: columnNumber(letters), row: Number(row) };
}

/**
 * The cells a manual names that its workbooks cannot show: a sheet no
 * workbook has, or a cell outside the used range (the dimension) of every
 * workbook's sheet of that name.
 * @param {Array<{sheet: string, cell: string}>} cells
 * @param {Array<Uint8Array|Buffer>} workbooks - the product's example workbooks
 * @returns {Promise<string[]>}
 */
export async function cellFaults(cells, workbooks) {
  const ranges = new Map();
  for (const bytes of workbooks) {
    const zip = await JSZip.loadAsync(bytes);
    for (const [sheet, path] of await buildSheetMap(zip)) {
      const xml = await zip.file(path).async("string");
      const dimension = xml.match(/<dimension ref="([A-Z]+[0-9]+)(?::([A-Z]+[0-9]+))?"/);
      if (!ranges.has(sheet)) ranges.set(sheet, []);
      if (dimension) ranges.get(sheet).push([dimension[1], dimension[2] || dimension[1]]);
    }
  }
  const faults = [];
  for (const { sheet, cell } of cells) {
    if (!ranges.has(sheet)) {
      faults.push(`${sheet}!${cell}: the workbook has no sheet "${sheet}"`);
      continue;
    }
    const at = splitCell(cell);
    const inside = ranges.get(sheet).some(([fromRef, toRef]) => {
      const from = splitCell(fromRef);
      const to = splitCell(toRef);
      return at.column >= from.column && at.column <= to.column && at.row >= from.row && at.row <= to.row;
    });
    if (!inside) {
      faults.push(
        `${sheet}!${cell}: outside the used range of sheet "${sheet}" (${ranges
          .get(sheet)
          .map((range) => range.join(":"))
          .join(", ")})`,
      );
    }
  }
  return faults;
}

/** The reference registry: references-core.toml and every ref-additions file, merged. */
export function loadReferences(publicDir) {
  const dataDir = resolve(publicDir, "data");
  const additions = resolve(dataDir, "ref-additions");
  const files = [
    { name: "data/references-core.toml", text: readFileSync(resolve(dataDir, "references-core.toml"), "utf8") },
    ...readdirSync(additions)
      .filter((file) => file.endsWith(".toml"))
      .sort()
      .map((file) => ({ name: `data/ref-additions/${file}`, text: readFileSync(resolve(additions, file), "utf8") })),
  ];
  return new Map(mergeReferences(files).map((record) => [record.id, record]));
}

/** The reference ids a manual cites that the registry lacks. */
export function referenceFaults(ids, registry) {
  return ids.filter((id) => !registry.has(id)).map((id) => `[^${id}]: the reference registry has no ${id}`);
}

function footnoteText(record) {
  const source = (record.source || [])[0];
  if (!source) return record.claim;
  return `${record.claim}. ${source.title}, <${source.url}>, accessed ${String(source.accessed).slice(0, 10)}.`;
}

/**
 * The tax years a product's packages cover, read from the package folder
 * names (`... 2026-04-05 (Apr26) ...`) and matched to the tax data files of
 * its regime: a year ending on 5 April YYYY is the file se-(YYYY-1)-YYYY, and
 * a company year ending in the financial year that starts on 1 April YYYY is
 * the file ltd-YYYY.
 * @param {string[]} packageFolders
 * @param {string} productName - as in the folder names, e.g. "Basic Sole Trader"
 * @returns {string[]} the tax data stems, oldest first
 */
export function packageTaxYears(packageFolders, productName, regime) {
  const years = new Set();
  for (const folder of packageFolders) {
    const match = folder.match(/ (\d{4})-(\d{2})-(\d{2}) \(/);
    if (!match || !folder.includes(` ${productName} `)) continue;
    const endYear = Number(match[1]);
    if (regime === "ltd") {
      years.add(`ltd-${Number(match[2]) < 4 ? endYear - 1 : endYear}`);
      continue;
    }
    const startsBefore = Number(match[2]) < 4 || (Number(match[2]) === 4 && Number(match[3]) <= 5);
    const first = startsBefore ? endYear - 1 : endYear;
    years.add(`${regime}-${first}-${first + 1}`);
  }
  return [...years].sort();
}

const pence = (rate) => `${Math.round(rate * 100)}p`;
const percent = (rate) => `${Math.round(rate * 10000) / 100}%`;
const ordinal = (day) => `${day}${[11, 12, 13].includes(day % 100) ? "th" : { 1: "st", 2: "nd", 3: "rd" }[day % 10] || "th"}`;
const pounds = (amount) =>
  `£${amount.toLocaleString("en-GB", { minimumFractionDigits: Number.isInteger(amount) ? 0 : 2, maximumFractionDigits: 2 })}`;
const financialYear = (data) => data.financial_year.label.replace(/^FY/, "");

// Each table: its columns, and for each tax year the row its tax data gives.
const RATE_TABLES = {
  "mileage": {
    caption: "Approved mileage rates for cars and vans, by tax year (`Admin!G21`, `Admin!G22`)",
    columns: ["Tax year", "First 10,000 business miles", "Each mile after that"],
    row: (data) => [data.tax_year.label, pence(data.mileage.higher_rate_pence), pence(data.mileage.lower_rate_pence)],
  },
  "capital-allowances": {
    caption: "Capital allowance rates, by tax year (`Admin!G4`, `Admin!G5`)",
    columns: ["Tax year", "Annual Investment Allowance", "Main rate", "Special rate"],
    row: (data) => [
      data.tax_year.label,
      percent(data.capital_allowances.annual_investment_allowance),
      percent(data.capital_allowances.writing_down_allowance),
      percent(data.capital_allowances.writing_down_allowance_special),
    ],
  },
  "income-tax": {
    caption: "Income Tax and Class 4 National Insurance, by tax year (`Admin!N4`, `Admin!M11`, `Admin!L20`, `Admin!N20`, `Admin!N23`)",
    columns: ["Tax year", "Personal Allowance", "Basic rate band", "Class 4 main rate", "Class 4 from", "Class 4 upper rate above"],
    row: (data) => [
      data.tax_year.label,
      pounds(data.income_tax.personal_allowance),
      pounds(data.income_tax.basic_band_end),
      percent(data.national_insurance.class4_lower_rate),
      pounds(data.national_insurance.class4_lower_limit),
      `${percent(data.national_insurance.class4_upper_rate)} above ${pounds(data.national_insurance.class4_upper_limit)}`,
    ],
  },
  "vat-registration": {
    caption: "VAT registration threshold and standard rate, by tax year (`Admin!F26`, `Admin!F27`)",
    columns: ["Tax year", "Registration threshold", "Standard rate"],
    row: (data) => [data.tax_year.label, pounds(data.vat.registration_threshold), percent(data.vat.standard_rate)],
  },
  "statutory-pay": {
    caption: "Statutory pay and its recovery, by tax year (`Apr!AE60`, `Apr!AE62`)",
    columns: [
      "Tax year",
      "Statutory Sick Pay a week",
      "Sick pay starts",
      "Other statutory pay a week",
      "Recovered",
      "Recovered with Small Employers' Relief",
    ],
    row: (data) => [
      data.tax_year.label,
      pounds(data.ssp.weekly_rate),
      data.ssp.paid_from_first_day ? "First day of sickness" : "Fourth qualifying day",
      pounds(data.statutory_pay.weekly_flat_rate),
      percent(data.statutory_pay.recovery_standard),
      percent(data.statutory_pay.recovery_small_employers),
    ],
  },
  "employment-allowance": {
    caption: "Employment Allowance, by tax year (`Payment!P3`)",
    columns: ["Tax year", "Employment Allowance", "PAYE due, paid electronically"],
    row: (data) => [data.tax_year.label, pounds(data.employment_allowance.amount), `${ordinal(data.paye.due_day)} of the next tax month`],
  },
  "ltd-corporation-tax": {
    caption:
      "Corporation Tax rates, by financial year (`Admin!P6`, `Admin!R6`, `Admin!S6`, `Admin!T6`, `Admin!U6`, and row 7 for the second financial year of a period)",
    columns: ["Financial year", "Small profits rate", "Main rate", "Lower limit", "Upper limit", "Marginal relief fraction"],
    row: (data) => {
      const tax = data.corporation_tax;
      const oneRate = !tax.small_profits_limit;
      return [
        financialYear(data),
        percent(tax.small_profits_rate),
        percent(tax.main_rate),
        oneRate ? "one rate" : pounds(tax.small_profits_limit),
        oneRate ? "one rate" : pounds(tax.main_rate_limit),
        oneRate ? "none" : String(tax.marginal_relief_fraction),
      ];
    },
  },
  "ltd-capital-allowances": {
    caption:
      "Capital allowance rates for a company, by financial year (`Admin!G5`, `Admin!G6`, and rows 7 and 8 for the second financial year of a period)",
    columns: ["Financial year", "Annual Investment Allowance", "Main rate", "Special rate"],
    row: (data) => [
      financialYear(data),
      percent(data.capital_allowances.annual_investment_allowance),
      percent(data.capital_allowances.writing_down_allowance_main),
      percent(data.capital_allowances.writing_down_allowance_special),
    ],
  },
  "ltd-mileage": {
    caption: "Approved mileage rates for cars and vans (`Admin!O16`, `Admin!O17`)",
    columns: ["From", "First 10,000 business miles", "Each mile after that"],
    row: (data) => [`6 April ${financialYear(data)}`, pence(data.mileage.higher_rate_pence), pence(data.mileage.lower_rate_pence)],
  },
};

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const LAST_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const lastDayOf = (month) => (month === 1 ? "28 February (29 in a leap year)" : `${LAST_DAYS[month]} ${MONTHS[month]}`);

// Each table the build writes from no tax data: its columns, rows and caption.
const GENERATED_TABLES = {
  // A company's year ends on the last day of a month. The month tabs start
  // with the month after it; the expenses form numbers the same months from
  // Month 01. Companies House takes the accounts by the last day of the ninth
  // month after the year end, HMRC the Corporation Tax on the first day of the
  // tenth, and the Company Tax Return by the year end's own last day a year on.
  "ltd-year-ends": () => ({
    caption: "The month tabs and the dates that follow from the year end",
    columns: [
      "Year ends on",
      "First month tab",
      "April is",
      "Accounts to Companies House by",
      "Corporation Tax paid by",
      "Company Tax Return by",
    ],
    rows: MONTHS.map((name, month) => {
      const first = (month + 1) % 12;
      return [
        lastDayOf(month),
        MONTHS[first].slice(0, 3),
        `Month ${String(((3 - first + 12) % 12) + 1).padStart(2, "0")}`,
        lastDayOf((month + 9) % 12),
        `1 ${MONTHS[(month + 10) % 12]}`,
        `${lastDayOf(month)}, a year later`,
      ];
    }),
  }),
  // The boxes of HMRC's Company Tax Return that the CT600 sheet fills, by the
  // box numbers of today's form, read from the form's box list.
  "ltd-ct600-boxes": () => {
    const form = parseTOML(readFileSync(resolve(DATA_DIR, "filing", "ct600-v3.toml"), "utf8"));
    return {
      caption: `The boxes of the ${form.version} that the CT600 sheet fills`,
      columns: ["Box", "What it holds", "Cell on the CT600 sheet"],
      widths: [6, 40, 14],
      rows: form.box
        .filter((box) => box.sheetCell)
        .map((box) => [String(box.number), box.label, `\`${box.sheetCell.split("!").slice(-2).join("!")}\``]),
    };
  },
};

// A long row makes pandoc size the columns by the dashes under each heading,
// so a table whose text runs long gives each column its share.
function markdownTable({ caption, columns, rows, widths }) {
  return [
    `| ${columns.join(" | ")} |`,
    `| ${columns.map((_, index) => "-".repeat(widths ? widths[index] : 3)).join(" | ")} |`,
    ...rows.map((row) => `| ${row.join(" | ")} |`),
    "",
    `: ${caption}`,
  ].join("\n");
}

/** A markdown pipe table the build writes from no tax data: the year-end dates, or the CT600 boxes. */
export function generatedTable(name) {
  const table = GENERATED_TABLES[name];
  if (!table) throw new Error(`No table is called "${name}"; give one of ${Object.keys(GENERATED_TABLES).join(", ")}`);
  return markdownTable(table());
}

/** A markdown pipe table of one rate table for the given tax data, one row a year. */
export function rateTable(name, taxData) {
  const table = RATE_TABLES[name];
  if (!table) throw new Error(`No rate table is called "${name}"; give one of ${Object.keys(RATE_TABLES).join(", ")}`);
  return markdownTable({ caption: table.caption, columns: table.columns, rows: taxData.map((data) => table.row(data)) });
}

/**
 * The markdown pandoc is given: the body with each rate marker
 * (`{{rates <table>}}`) and table marker (`{{table <table>}}`) replaced by its
 * table, and a footnote definition for each reference it cites.
 * @param {string} body
 * @param {{taxData: Object[], registry: Map}} context
 * @returns {string}
 */
export function expandManual(body, { taxData, registry }) {
  const expanded = body
    .split("\n")
    .map((line) => {
      const marker = line.trim().match(TABLE_MARKER);
      if (!marker) return line;
      return marker[1] === "rates" ? rateTable(marker[2], taxData) : generatedTable(marker[2]);
    })
    .join("\n");
  const stray = expanded.split("\n").findIndex((line) => /\{\{(rates|table)/.test(line));
  if (stray !== -1)
    throw new Error(`line ${stray + 1}: a table marker stands on a line of its own, as {{rates <table>}} or {{table <table>}}`);
  const faults = referenceFaults(referencesOf(expanded), registry);
  if (faults.length) throw new Error(faults.join("\n"));
  const notes = referencesOf(expanded).map((id) => `[^${id}]: ${footnoteText(registry.get(id))}`);
  return notes.length ? `${expanded.trimEnd()}\n\n${notes.join("\n")}\n` : expanded;
}

// Removes HTML comments until none is left, then drops an unterminated
// "<!--" and what follows it, so the text can hold no comment marker.
export function withoutComments(markdown) {
  let text = markdown;
  let previous;
  do {
    previous = text;
    text = text.replace(/<!--[\s\S]*?-->/g, "");
  } while (text !== previous);
  const open = text.indexOf("<!--");
  return open === -1 ? text : text.slice(0, open);
}

function plainText(markdown) {
  return withoutComments(markdown)
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\[\^REF[0-9]+\]/g, "")
    .replace(/^\{\{(?:rates|table) [a-z0-9-]+\}\}$/gm, "")
    .replace(/[*`]/g, "")
    .replace(/(?<!\w)_|_(?!\w)/g, "")
    .replace(/^\s*[-|:]+[-| :]*$/gm, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * The sidecar index of a manual's web page: one record per section, with its
 * anchor URL, title, text, the sheets and cells it names, the references it
 * cites and the video of its section.
 * @param {string} body
 * @param {{meta: Object, pageUrl: string}} context
 * @returns {{product: string, title: string, url: string, sections: Array}}
 */
export function sidecarOf(body, { meta, pageUrl }) {
  const lines = body.split("\n");
  const headings = headingsOf(body);
  const sections = headings.map((heading, index) => {
    const end = index + 1 < headings.length ? headings[index + 1].line - 1 : lines.length;
    const text = lines.slice(heading.line, end).join("\n");
    const cells = cellsOf(text);
    return {
      anchor: heading.id,
      url: `${pageUrl}#${heading.id}`,
      title: heading.title,
      level: heading.level,
      text: plainText(text),
      sheets: [...new Set(cells.map((cell) => cell.sheet))],
      cells: cells.map((cell) => `${cell.sheet}!${cell.cell}`),
      references: referencesOf(text),
      videos: meta.videos[heading.id] ? [meta.videos[heading.id]] : [],
    };
  });
  return { product: meta.product, title: meta.title, url: pageUrl, sections };
}

const FORMATS = { ".pdf": "PDF", ".docx": "DOCX", ".doc": "DOC", ".xlsx": "XLSX" };

/**
 * The manifest of a docs folder: each document by title, with its web page and
 * its files and their formats, and whether the manual build writes it.
 * @param {string[]} files - the folder's file names
 * @param {Map<string, string>} builtPages - the title of each document the manual build writes, and its page under public/
 * @returns {{documents: Array<{title: string, built: boolean, files: Array<{format: string, filename?: string, page?: string}>}>}}
 */
export function docsManifest(files, builtPages) {
  const byTitle = new Map();
  for (const filename of [...files].sort()) {
    if (filename === MANIFEST_FILE || filename.startsWith(".")) continue;
    const format = FORMATS[extname(filename).toLowerCase()];
    if (!format) throw new Error(`docs/${filename}: no download format for ${extname(filename) || "a file with no extension"}`);
    const title = basename(filename, extname(filename));
    if (!byTitle.has(title)) byTitle.set(title, []);
    byTitle.get(title).push({ format, filename });
  }
  const order = ["PDF", "DOCX", "DOC", "XLSX"];
  return {
    documents: [...byTitle]
      .sort(([first], [second]) => first.localeCompare(second))
      .map(([title, list]) => ({
        title,
        built: builtPages.has(title),
        files: [
          ...(builtPages.has(title) ? [{ format: "Web page", page: builtPages.get(title) }] : []),
          ...list.sort((a, b) => order.indexOf(a.format) - order.indexOf(b.format)),
        ],
      })),
  };
}

const escapeHtml = (text) => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * A comma between two footnote references that touch, so notes cited
 * together read "4,5" and a note after other text gets none.
 * @param {string} html - pandoc's HTML fragment
 * @returns {string}
 */
export function separateTouchingFootnotes(html) {
  return html.replace(
    /(<a href="#fn\d+" class="footnote-ref"[^>]*><sup>\d+<\/sup><\/a>)(?=<a href="#fn\d+" class="footnote-ref")/g,
    '$1<sup class="footnote-sep">,</sup>',
  );
}

const ENTITIES = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'" };
// The entities are decoded first, so a tag spelled with them is removed too, and the tags are
// removed until none is left, because one removal can join the halves of another tag.
const textOf = (html) => {
  let text = html.replace(/&(amp|lt|gt|quot|#39);/g, (entity) => ENTITIES[entity]);
  let previous;
  do {
    previous = text;
    text = text.replace(/<[^>]*>/g, "");
  } while (text !== previous);
  return text.replace(/\s+/g, " ").trim();
};

/**
 * In a table cell, each run of text that holds a digit, a hyphen, a slash or
 * other punctuation (a tax year, a reference, a figure, a path) is kept on one
 * line, so a narrow column never breaks it; the table's box scrolls instead.
 * @param {string} html
 * @returns {string}
 */
export function unbrokenCellWords(html) {
  return html.replace(/(<t[dh](?:\s[^>]*)?>)([\s\S]*?)(<\/t[dh]>)/g, (cell, open, inner, close) => {
    const kept = inner
      .split(/(<[^>]+>)/)
      .map((part) =>
        part.startsWith("<") ? part : part.replace(/[^\s]*[^\sA-Za-z][^\s]*/g, (word) => `<span class="nobr">${word}</span>`),
      )
      .join("");
    return open + kept + close;
  });
}

/**
 * Each table in a scroll box of its own, so a table wider than a narrow screen
 * scrolls inside the box and the page does not. The box is a named region a
 * keyboard can focus and scroll: the table's caption, or "Table".
 * @param {string} html
 * @returns {string}
 */
export function scrollableTables(html) {
  return html.replace(/<table(?=[\s>])[\s\S]*?<\/table>/g, (table) => {
    const caption = table.match(/<caption>([\s\S]*?)<\/caption>/);
    const label = caption ? textOf(caption[1]) : "Table";
    return `<div class="table-scroll" role="region" tabindex="0" aria-label="${escapeHtml(label)}">${table}</div>`;
  });
}

/**
 * A PNG's width and height in pixels, from its IHDR chunk.
 * @param {Buffer} bytes
 * @returns {{width: number, height: number}}
 */
export function pngSize(bytes) {
  const signature = "89504e470d0a1a0a";
  if (bytes.subarray(0, 8).toString("hex") !== signature || bytes.subarray(12, 16).toString("latin1") !== "IHDR") {
    throw new Error("not a PNG file");
  }
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

/**
 * Each picture with its width and height, so the page keeps its space before
 * it loads, and loaded lazily.
 * @param {string} html
 * @param {(src: string) => {width: number, height: number}} sizeOf
 * @returns {string}
 */
export function sizedImages(html, sizeOf) {
  return html.replace(/<img src="([^"]+)"([^>]*?) ?\/?>/g, (tag, src, rest) => {
    const { width, height } = sizeOf(src);
    return `<img src="${src}"${rest} width="${width}" height="${height}" loading="lazy" />`;
  });
}

// The width of a common phone's screen. A wider picture shrinks to fit it, and its small print with it.
const PHONE_WIDTH = 390;

/**
 * Each picture wider than a phone as a link to its own file, which the browser
 * opens at full size.
 * @param {string} html - with each picture's size, as sizedImages gives it
 * @returns {string}
 */
export function fullSizeLinks(html) {
  return html.replace(/<img src="([^"]+)"[^>]*? width="(\d+)"[^>]*>/g, (picture, src, width) =>
    Number(width) > PHONE_WIDTH
      ? `<a class="full-size" href="${src}">${picture}<span class="full-size-cue">Open this picture at full size</span></a>`
      : picture,
  );
}

/** The sections of a manual its contents tree lists: every heading but the title and the Contents list itself. */
const isListed = (section) => section.level > 1 && !(section.level === 2 && section.title === "Contents");

/**
 * A manual's sections as a tree by heading level, with the title and the
 * Contents list left out.
 * @param {Array<{anchor: string, title: string, level: number}>} sections - in the manual's order
 * @returns {Array<{anchor: string, title: string, level: number, children: Array}>}
 */
export function sectionTree(sections) {
  const root = { level: 1, children: [] };
  const open = [root];
  for (const { anchor, title, level } of sections.filter(isListed)) {
    while (open.length > 1 && open.at(-1).level >= level) open.pop();
    const node = { anchor, title, level, children: [] };
    open.at(-1).children.push(node);
    open.push(node);
  }
  return root.children;
}

/**
 * The contents tree as nested lists. A section that holds others is a twisty,
 * and its first link opens the section itself, because a link inside a summary
 * cannot be told apart from the twisty by a keyboard or a screen reader.
 * @param {Array} nodes - from sectionTree
 * @param {string} [page] - the manual's page, or nothing on the manual's own page
 * @returns {string}
 */
export function contentsTree(nodes, page = "") {
  const link = (node, text) => `<a href="${page}#${encodeURIComponent(node.anchor)}">${escapeHtml(text)}</a>`;
  const item = (node) =>
    node.children.length
      ? `<li><details><summary>${escapeHtml(node.title)}</summary><ul>
<li>${link(node, `Go to ${node.title}`)}</li>
${node.children.map(item).join("\n")}
</ul></details></li>`
      : `<li>${link(node, node.title)}</li>`;
  return `<ul class="contents-tree">
${nodes.map(item).join("\n")}
</ul>`;
}

/**
 * The page's text without the manual's own Contents list, which the contents
 * tree replaces on the web page, and the id that list's heading had.
 * @param {string} fragment - pandoc's HTML of the manual
 * @returns {{fragment: string, contentsId: string}}
 */
export function withoutContentsList(fragment) {
  const list = fragment.match(/<h3 id="([a-z0-9-]+)">Contents<\/h3>\s*<ul>(?:(?!<h[1-6][ >])[\s\S])*?<\/ul>\s*(?=<h3 )/);
  return list ? { fragment: fragment.replace(list[0], ""), contentsId: list[1] } : { fragment, contentsId: "contents" };
}

/**
 * At the end of each chapter, a link to the next chapter and a link to the
 * contents.
 * @param {string} fragment
 * @param {Array<{anchor: string, title: string}>} chapters - in the page's order
 * @param {string} contentsId
 * @returns {string}
 */
export function withChapterLinks(fragment, chapters, contentsId) {
  const startOf = (chapter) => {
    const at = fragment.indexOf(`<h3 id="${chapter.anchor}">`);
    if (at < 0) throw new Error(`The page has no chapter heading with the id ${chapter.anchor}`);
    return at;
  };
  const notes = fragment.indexOf('<aside id="footnotes"');
  let html = fragment.slice(0, chapters.length ? startOf(chapters[0]) : fragment.length);
  chapters.forEach((chapter, index) => {
    const next = chapters[index + 1];
    const end = next ? startOf(next) : notes < 0 ? fragment.length : notes;
    const onward = next ? `<a href="#${next.anchor}">Next: ${escapeHtml(next.title)}</a> ` : "";
    html += `${fragment.slice(startOf(chapter), end).trimEnd()}
<p class="chapter-links">${onward}<a href="#${contentsId}">Contents</a></p>
`;
  });
  return chapters.length && notes >= 0 ? html + fragment.slice(notes) : html;
}

/**
 * Each "Where:" line as a strip that shows a file, a tab and a cell as Excel
 * does: the cell's address in a name box beside its tab. The words of the line
 * and their order stay as the manual has them.
 * @param {string} fragment
 * @returns {string}
 */
export function cellStrips(fragment) {
  const file = (name) => `<span class="strip-file">${name}</span>`;
  return fragment.replace(/<p>Where: ([\s\S]*?)<\/p>/g, (_line, inner) => {
    const strip = inner
      .split(/(<code>[^<]*<\/code>|<[^>]+>)/)
      .map((part) => {
        const code = part.match(/^<code>([^<]*)<\/code>$/)?.[1];
        if (code === undefined) return part.startsWith("<") ? part : part.replace(/\b[A-Z][a-z]+\.xlsx\b/g, file);
        if (/\.(xlsx|docx)$/.test(code)) return file(code);
        const [tab, cell] = code.split("!");
        if (!cell) return `<code class="strip-tab">${tab}</code>`;
        return `<code class="strip-cell"><span class="strip-tab">${tab}</span><span class="strip-mark">!</span><span class="strip-name">${cell}</span></code>`;
      })
      .join("");
    return `<p class="cell-strip"><strong>Where:</strong> ${strip}</p>`;
  });
}

/**
 * A manual's web page: the site's head, navigation and footer around the HTML
 * pandoc made from the manual, with the contents tree beside it.
 * @param {string} fragment - pandoc's HTML of the manual
 * @param {{meta: Object, pageUrl: string, source: string, description: string,
 *   sections: Array<{anchor: string, title: string, level: number}>,
 *   trail: Array<{name: string, href?: string, url?: string}>, links: Array<{text: string, href: string}>}} context -
 *   trail is the breadcrumb after Help, whose last entry is the page itself; links go under the title
 * @returns {string}
 */
export function manualPage(fragment, { meta, pageUrl, source, description, sections, trail, links }) {
  const tree = sectionTree(sections);
  const { fragment: text, contentsId } = withoutContentsList(cellStrips(fragment));
  const linkLine = `<p class="manual-links">${links.map((one) => `<a href="${one.href}">${escapeHtml(one.text)}</a>`).join(" &middot; ")}</p>`;
  const article = withChapterLinks(text, tree, contentsId).replace(/(<h2 [^>]*>[\s\S]*?<\/h2>)/, (heading) => `${heading}\n${linkLine}`);
  const crumbs = trail
    .map((one) =>
      one.href ? `<li><a href="${one.href}">${escapeHtml(one.name)}</a></li>` : `<li aria-current="page">${escapeHtml(one.name)}</li>`,
    )
    .join("");
  const title = `${meta.title} - DIY Accounting Spreadsheets`;
  const breadcrumbs = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    "itemListElement": [
      { "@type": "ListItem", "position": 1, "name": "DIY Accounting Spreadsheets", "item": `${SITE_URL}/` },
      { "@type": "ListItem", "position": 2, "name": "Help", "item": `${SITE_URL}/guides/` },
      ...trail.slice(0, -1).map((one, index) => ({ "@type": "ListItem", "position": index + 3, "name": one.name, "item": one.url })),
      { "@type": "ListItem", "position": trail.length + 2, "name": meta.title, "item": pageUrl },
    ],
  });
  return `<!doctype html>
<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->
<!-- Written by app/bin/build-manuals.js from ${source}: edit the markdown, then build. -->
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>${escapeHtml(title)}</title>
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="description" content="${escapeHtml(description)}" />
    <link rel="icon" type="image/svg+xml" href="../favicon.svg" />
    <link rel="icon" type="image/x-icon" href="../favicon.ico" />
    <meta property="og:title" content="${escapeHtml(title)}" />
    <meta property="og:description" content="${escapeHtml(description)}" />
    <link rel="canonical" href="${pageUrl}" />
    <meta property="og:url" content="${pageUrl}" />
    <meta property="og:site_name" content="DIY Accounting" />
    <meta property="og:type" content="article" />
    <meta name="twitter:card" content="summary" />
${shareTags({ title, description })}
    <link rel="stylesheet" href="../spreadsheets.css" />
    <script type="application/ld+json">${breadcrumbs.replaceAll("<", "\\u003c")}</script>
    <script src="../lib/analytics.js"></script>
    <script src="../lib/consent-banner.js"></script>
    <script src="../lib/manual-contents.js" defer></script>
  </head>
  <body class="manual-page">
    <a href="#mainContent" class="skip-link">Skip to main content</a>
    <nav class="top-nav" aria-label="Main navigation">
      <a href="../index.html">Products</a>
      <a href="https://diya-gl.co.uk/">DIYA-GL</a>
      <a href="../download.html">Download</a>
      <a href="../knowledge-base.html">Knowledge Base</a>
      <a href="../community.html">Community</a>
      <a href="https://submit.diyaccounting.co.uk/?utm_source=spreadsheets&amp;utm_medium=nav">Submit VAT MTD</a>
      <a href="../donate.html">Donate</a>
      <a href="index.html" class="nav-current" aria-current="page">Help</a>
    </nav>
    <header>
      <h1>DIY Accounting Spreadsheets</h1>
      <p class="subtitle">Excel bookkeeping and accounting software for UK small businesses</p>
    </header>
    <main id="mainContent">
      <nav class="breadcrumb" aria-label="Breadcrumb">
        <ol><li><a href="index.html">Help</a></li>${crumbs}</ol>
      </nav>
      <details class="manual-contents" id="${contentsId}">
        <summary>Contents<span class="contents-now"></span></summary>
        <nav aria-label="Contents">
${contentsTree(tree)}
        </nav>
      </details>
      <article class="manual">
${article.trimEnd()}
      </article>
    </main>
    <footer>
      <div class="footer-content">
        <div class="footer-left">
          <a href="https://diyaccounting.co.uk">diyaccounting.co.uk</a>
          <a href="../knowledge-base.html">knowledge base</a>
          <a href="https://submit.diyaccounting.co.uk/privacy.html">privacy</a>
          <a href="https://submit.diyaccounting.co.uk/terms.html">terms</a>
          <a href="https://submit.diyaccounting.co.uk/accessibility.html">accessibility</a>
        </div>
        <div class="footer-center">
          <p>
            DIY Accounting Spreadsheets&trade; is free to use, source available under the
            <a href="https://github.com/diy-accounting-uk/spreadsheets.diyaccounting.co.uk/blob/main/LICENSE">PolyForm Internal Use License</a>.
            <a href="https://github.com/diy-accounting-uk/spreadsheets.diyaccounting.co.uk">Source on GitHub</a>.
          </p>
          <p>&copy; 2006-2026 DIY Accounting Limited</p>
        </div>
      </div>
    </footer>
  </body>
</html>
`;
}
