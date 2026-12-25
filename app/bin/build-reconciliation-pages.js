#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// build-reconciliation-pages.js — Build the published reconciliation pages.
//
// Usage:
//   node app/bin/build-reconciliation-pages.js --product ltd
//   node app/bin/build-reconciliation-pages.js --product all --no-screenshots
//   node app/bin/build-reconciliation-pages.js --index-only
//   node app/bin/build-reconciliation-pages.js --record diya-gl-v1.0.0
//   node app/bin/build-reconciliation-pages.js --site-renders
//
// Reads:  reports/*.md
//         app/test/fixtures/<scenario>.toml
//         examples/<product>-latest/*.xlsx
//         app/data/releases.json
//         diya-gl/package.json (the version the pages are of)
// Writes: web/spreadsheets.diyaccounting.co.uk/public/reconciliation/<product>.html
//         web/spreadsheets.diyaccounting.co.uk/public/reconciliation/<product>.json
//         web/spreadsheets.diyaccounting.co.uk/public/reconciliation/screenshots/*.png
//         web/spreadsheets.diyaccounting.co.uk/public/reconciliation/index.html
//         web/spreadsheets.diyaccounting.co.uk/public/reconciliation/releases.html
//         web/spreadsheets.diyaccounting.co.uk/public/reconciliation/releases.json
//         app/data/releases.json (only with --record)
//         web/spreadsheets.diyaccounting.co.uk/public/images/spreadsheets/rendered/*.png
//           (only with --site-renders: each screenshot cropped to its statement,
//           at a width that reads on a phone, named <product>-<view>.png)

import { execFileSync } from "child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { basename, dirname, join, resolve } from "path";
import { fileURLToPath } from "url";
import JSZip from "jszip";
import { loadScenario, MONTH_SHEETS } from "../lib/scenario-loader.js";
import { getLibreOffice } from "../lib/spreadsheet-runner.js";
import { PROVENANCE_DATA } from "../lib/provenance-data.js";
import { submitPlacementHref } from "../lib/submit-step.js";
import { SPEC_URL } from "../lib/library-site.js";
import { shareTags } from "../lib/share-tags.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..", "..");
const REPORTS_DIR = resolve(ROOT, "reports");
const FIXTURES_DIR = resolve(ROOT, "app", "test", "fixtures");
const EXAMPLES_DIR = resolve(ROOT, "examples");
const OUT_DIR = resolve(ROOT, "web", "spreadsheets.diyaccounting.co.uk", "public", "reconciliation");
const { version: VERSION } = JSON.parse(readFileSync(resolve(ROOT, "diya-gl", "package.json"), "utf8"));
const RELEASES_FILE = resolve(ROOT, "app", "data", "releases.json");
const SITE_RENDERS_DIR = resolve(ROOT, "web", "spreadsheets.diyaccounting.co.uk", "public", "images", "spreadsheets", "rendered");

// ── Product configuration ───────────────────────────────────────────────────

const PRODUCTS = {
  taxi: {
    name: "Taxi Driver",
    reportPrefix: "GB_Accounts_Taxi_Driver",
    featuredScenario: "taxi-scenario-basic",
    examples: "taxi-latest",
    catalogue: "GB Accounts Taxi Driver",
    screenshots: [
      { file: "GB_Accounts_Taxi_Driver.xlsx", sheet: "Profit & Loss Acc", caption: "Profit and loss account", lightbox: true },
      { file: "GB_Accounts_Taxi_Driver.xlsx", sheet: "Draft Tax calculation", caption: "Draft tax calculation" },
      { file: "GB_Accounts_Taxi_Driver.xlsx", sheet: "SE Short", caption: "Self assessment short pages" },
    ],
  },
  bst: {
    name: "Basic Sole Trader",
    reportPrefix: "GB_Accounts_Basic_Sole_Trader",
    featuredScenario: "bst-scenario-basic",
    examples: "bst-latest",
    catalogue: "GB Accounts Basic Sole Trader",
    screenshots: [
      {
        file: "GB_Accounts_Basic_Sole_Trader.xlsx",
        sheet: "Profit & Loss Acc",
        caption: "Profit and loss account",
        lightbox: true,
        columns: "A:O",
      },
      { file: "GB_Accounts_Basic_Sole_Trader.xlsx", sheet: "Income Tax", caption: "Income tax calculation" },
      { file: "GB_Accounts_Basic_Sole_Trader.xlsx", sheet: "SE Short", caption: "Self assessment short pages" },
      { file: "GB_Accounts_Basic_Sole_Trader.xlsx", sheet: "Debtors & Creditors", caption: "Debtors and creditors" },
    ],
  },
  se: {
    name: "Self Employed",
    reportPrefix: "GB_Accounts_Self_Employed",
    featuredScenario: "se-scenario-advanced",
    examples: "se-latest",
    catalogue: "GB Accounts Self Employed",
    screenshots: [
      { file: "Financialaccounts.xlsx", sheet: "Profit & Loss Account", caption: "Profit and loss account", lightbox: true },
      { file: "Financialaccounts.xlsx", sheet: "Income Tax", caption: "Income tax calculation" },
      { file: "Financialaccounts.xlsx", sheet: "SE Short", caption: "Self assessment short pages" },
      { file: "Vat.xlsx", sheet: "VATQtr1", caption: "VAT return, quarter 1" },
      { file: "Fixedassets.xlsx", sheet: "Schedule", caption: "Fixed asset schedule", lightbox: true },
      { file: "Payslips.xlsx", sheet: "Payslips", caption: "Payslip" },
      { file: "Bank.xlsx", sheet: "Apr", caption: "Bank account, April", ledger: true },
      { file: "Cash.xlsx", sheet: "Apr", caption: "Cash account, April", ledger: true },
    ],
  },
  ltd: {
    name: "Limited Company",
    reportPrefix: "GB_Accounts_Company",
    featuredScenario: "ltd-scenario-full",
    examples: "ltd-latest",
    catalogue: "GB Accounts Company",
    screenshots: [
      { file: "Financialaccounts.xlsx", sheet: "TrialBalance", caption: "Trial balance" },
      { file: "Financialaccounts.xlsx", sheet: "MnthP&L", caption: "Monthly profit and loss", lightbox: true },
      { file: "Financialaccounts.xlsx", sheet: "PubP&L", caption: "Published profit and loss" },
      { file: "Financialaccounts.xlsx", sheet: "PubBalSht", caption: "Published balance sheet" },
      { file: "Financialaccounts.xlsx", sheet: "CorporationTax", caption: "Corporation tax computation" },
      { file: "Vatreturns.xlsx", sheet: "VATQtr1", caption: "VAT return, quarter 1" },
      { file: "Fixedassets.xlsx", sheet: "Schedule", caption: "Fixed asset schedule", lightbox: true },
      { file: "Currentaccount.xlsx", sheet: "Feb", caption: "Current account, first month", ledger: true },
      { file: "Cashaccount.xlsx", sheet: "Feb", caption: "Cash account, first month", ledger: true },
    ],
  },
};

const PRODUCT_ORDER = ["taxi", "bst", "se", "ltd"];

// The six page sections, in the order every product page follows.
const PAGE_SECTIONS = [
  { id: "summary", title: "Summary" },
  { id: "reconciliation-checks", title: "Reconciliation checks" },
  { id: "input-transactions", title: "Input transactions" },
  { id: "screenshots", title: "Screenshots" },
  { id: "accounting-statements", title: "Accounting statements" },
  { id: "tax-review", title: "Tax review" },
];

// Report sections that belong under Tax review rather than Accounting statements.
const TAX_SECTION_PATTERNS = [/corporation tax/i, /income tax/i, /draft tax/i, /self assessment/i];

// The feature ladder shown on the index matrix, in a fixed order for every product.
const FEATURES = [
  { key: "checks", label: "Reconciliation checks" },
  { key: "sales", label: "Sales journal" },
  { key: "purchases", label: "Purchase journal" },
  { key: "bank", label: "Bank and cash" },
  { key: "payroll", label: "Payroll" },
  { key: "openingBalances", label: "Opening balances" },
  { key: "fixedAssets", label: "Fixed assets" },
  { key: "profitAndLoss", label: "Profit and loss" },
  { key: "balanceSheet", label: "Balance sheet" },
  { key: "stock", label: "Stock" },
  { key: "debtorsCreditors", label: "Debtors and creditors" },
  { key: "vat", label: "VAT quarters" },
  { key: "trialBalance", label: "Trial balance check" },
  { key: "corporationTax", label: "Corporation tax" },
  { key: "incomeTax", label: "Income tax" },
  { key: "selfAssessment", label: "Self assessment" },
  { key: "screenshots", label: "Sheet screenshots" },
];

// ── Small helpers ───────────────────────────────────────────────────────────

function escapeHtml(text) {
  return String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// Report cells carry &nbsp; indents and **bold** markers. Everything else is literal text.
function inlineMarkdown(text) {
  return escapeHtml(text)
    .replace(/&amp;nbsp;/g, "&nbsp;")
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
}

function slug(text) {
  return String(text)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

const numberFormat = new Intl.NumberFormat("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function formatAmount(value) {
  return typeof value === "number" ? numberFormat.format(value) : String(value);
}

function formatCell(value) {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "number") return numberFormat.format(value);
  if (typeof value === "boolean") return value ? "yes" : "no";
  const text = String(value);
  return /^\d{4}-\d{2}-\d{2}/.test(text) ? text.slice(0, 10) : text;
}

function titleCase(key) {
  const words = String(key).replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

// ── Report markdown parsing ─────────────────────────────────────────────────

const REPORT_FILE_PATTERN = /^(.+?)_(\d{4})_(\d{2})_(\d{2})__([A-Za-z0-9]+)__Excel_2007_(.+)\.md$/;

function parseTableRow(line) {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split("|").map((cell) => cell.trim());
}

function isSeparatorRow(line) {
  return /^\|[\s:|-]+\|$/.test(line.trim());
}

function alignmentsFrom(separatorLine) {
  return parseTableRow(separatorLine).map((cell) => (cell.endsWith(":") ? "right" : "left"));
}

// Parses the committed report markdown by structure: the Status line, ## headings and pipe tables.
export function parseReport(path) {
  const lines = readFileSync(path, "utf8").split("\n");
  const report = { title: "", scenario: "", status: "", frontMatter: [], sections: [] };
  let section = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith("# ")) {
      report.title = line.slice(2).trim();
      continue;
    }
    if (line.startsWith("Scenario:")) {
      report.scenario = line.slice("Scenario:".length).trim();
      continue;
    }
    if (line.startsWith("Status:")) {
      report.status = line.slice("Status:".length).trim();
      continue;
    }
    if (line.startsWith("## ") || line.startsWith("### ")) {
      const level = line.startsWith("### ") ? 3 : 2;
      section = { name: line.replace(/^#+\s*/, "").trim(), level, blocks: [] };
      report.sections.push(section);
      continue;
    }
    if (line.trim().startsWith("|") && section) {
      const head = parseTableRow(line);
      const align = isSeparatorRow(lines[i + 1] ?? "") ? alignmentsFrom(lines[++i]) : head.map(() => "left");
      const rows = [];
      while (i + 1 < lines.length && lines[i + 1].trim().startsWith("|")) {
        rows.push(parseTableRow(lines[++i]));
      }
      section.blocks.push({ type: "table", head, align, rows });
      continue;
    }
    if (line.trim() && !line.startsWith("---") && !line.startsWith("<!--")) {
      if (section) section.blocks.push({ type: "text", text: line.trim() });
      else report.frontMatter.push(line.trim());
    }
  }
  return report;
}

function loadProductReports(reportsDir, product) {
  const config = PRODUCTS[product];
  const runs = [];
  for (const file of readdirSync(reportsDir).sort()) {
    if (!file.endsWith(".md") || !file.startsWith(`${config.reportPrefix}_`)) continue;
    const match = REPORT_FILE_PATTERN.exec(file);
    if (!match) continue;
    const [, , year, month, day, label, scenario] = match;
    const path = join(reportsDir, file);
    const status = (
      readFileSync(path, "utf8")
        .split("\n")
        .find((l) => l.startsWith("Status:")) ?? ""
    )
      .slice(7)
      .trim();
    runs.push({ file, path, yearEnd: `${year}-${month}-${day}`, label, scenario, status });
  }
  runs.sort((a, b) => b.yearEnd.localeCompare(a.yearEnd));
  return runs;
}

// ── Scenario fixture rendering ──────────────────────────────────────────────

const JOURNAL_COLUMN_ORDER = ["date", "customer", "supplier", "account", "source", "description", "invoice", "code", "amount", "vat"];

function journalColumns(rows) {
  const keys = new Set();
  for (const row of rows) for (const key of Object.keys(row)) keys.add(key);
  const ordered = JOURNAL_COLUMN_ORDER.filter((key) => keys.has(key));
  for (const key of keys) if (!ordered.includes(key)) ordered.push(key);
  return ordered;
}

function journalTotal(rows) {
  return rows.reduce((total, row) => total + (typeof row.amount === "number" ? row.amount : 0), 0);
}

function monthsOf(journal) {
  return Object.keys(MONTH_SHEETS).filter((month) => Array.isArray(journal?.[month]) && journal[month].length > 0);
}

function renderJournalTable(rows) {
  const columns = journalColumns(rows);
  const head = columns.map(titleCase);
  const align = columns.map((key) => (key === "amount" ? "right" : "left"));
  const body = rows.map((row) => columns.map((key) => formatCell(row[key])));
  return renderTable({ head, align, rows: body });
}

function renderJournal(journal, heading, id) {
  const months = monthsOf(journal);
  if (months.length === 0) return "";
  const total = months.reduce((sum, month) => sum + journalTotal(journal[month]), 0);
  const count = months.reduce((sum, month) => sum + journal[month].length, 0);
  const parts = [
    `<details class="recon-details" id="${id}">`,
    `<summary>${escapeHtml(heading)}: ${count} entries, ${escapeHtml(formatAmount(total))}</summary>`,
  ];
  for (const month of months) {
    parts.push(`<h5>${escapeHtml(MONTH_SHEETS[month])}</h5>`);
    parts.push(renderJournalTable(journal[month]));
  }
  parts.push("</details>");
  return parts.join("\n");
}

function isNestedTable(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value) && !(value instanceof Date);
}

export function renderKeyValueTable(object) {
  const rows = Object.entries(object).flatMap(([key, value]) =>
    isNestedTable(value)
      ? Object.entries(value).map(([nestedKey, nestedValue]) => [`${titleCase(key)}: ${titleCase(nestedKey)}`, formatCell(nestedValue)])
      : [[titleCase(key), formatCell(value)]],
  );
  return renderTable({ head: ["Item", "Value"], align: ["left", "right"], rows });
}

function renderRecordTable(records) {
  const columns = journalColumns(records);
  return renderTable({
    head: columns.map(titleCase),
    align: columns.map((key) => (key === "amount" || key === "cost" || key === "acc_dep" || key === "grossPay" ? "right" : "left")),
    rows: records.map((record) => columns.map((key) => formatCell(record[key]))),
  });
}

function renderMonthlySummary(scenario) {
  const journals = [
    ["Sales", scenario.sales],
    ["Purchases", scenario.purchases],
    ["Bank", scenario.bank],
  ].filter(([, journal]) => journal);
  if (journals.length === 0) return "";
  const head = ["Month", ...journals.flatMap(([name]) => [`${name} entries`, `${name} total`])];
  const align = head.map((_, index) => (index === 0 ? "left" : "right"));
  const rows = [];
  for (const month of Object.keys(MONTH_SHEETS)) {
    const cells = [MONTH_SHEETS[month]];
    let any = false;
    for (const [, journal] of journals) {
      const entries = journal[month] ?? [];
      if (entries.length) any = true;
      cells.push(String(entries.length), formatAmount(journalTotal(entries)));
    }
    if (any) rows.push(cells);
  }
  const totals = ["Year"];
  for (const [, journal] of journals) {
    const all = Object.keys(MONTH_SHEETS).flatMap((month) => journal[month] ?? []);
    totals.push(String(all.length), `**${formatAmount(journalTotal(all))}**`);
  }
  rows.push(totals);
  return renderTable({ head, align, rows });
}

function renderInputTransactions(scenario) {
  const parts = [];
  if (scenario.business) {
    parts.push("<h4>Business details</h4>");
    parts.push(renderKeyValueTable(scenario.business));
  }
  const summary = renderMonthlySummary(scenario);
  if (summary) {
    parts.push("<h4>Month by month</h4>");
    parts.push(summary);
  }
  const journals = [
    ["Sales journal", scenario.sales, "sales-journal"],
    ["Purchase journal", scenario.purchases, "purchase-journal"],
    ["Bank and cash entries", scenario.bank, "bank-journal"],
  ];
  const rendered = journals.map(([heading, journal, id]) => renderJournal(journal, heading, id)).filter(Boolean);
  if (rendered.length) {
    parts.push("<h4>Every entry</h4>");
    parts.push(...rendered);
  }
  if (Array.isArray(scenario.employees) && scenario.employees.length) {
    parts.push("<h4>Payroll</h4>");
    parts.push(renderRecordTable(scenario.employees));
  }
  const openings = [
    ["Opening debtors", scenario.opening_debtors],
    ["Closing debtors", scenario.closing_debtors],
    ["Opening creditors", scenario.opening_creditors],
    ["Closing creditors", scenario.closing_creditors],
    ["Opening fixed assets", scenario.opening_fixed_assets],
  ].filter(([, records]) => Array.isArray(records) && records.length);
  if (openings.length || scenario.opening_balance || scenario.stock) {
    parts.push("<h4>Opening and closing balances</h4>");
    if (scenario.opening_balance) {
      parts.push("<h5>Opening balance</h5>");
      parts.push(renderKeyValueTable(scenario.opening_balance));
    }
    if (scenario.stock) {
      parts.push("<h5>Stock</h5>");
      parts.push(renderKeyValueTable(scenario.stock));
    }
    for (const [heading, records] of openings) {
      parts.push(`<h5>${escapeHtml(heading)}</h5>`);
      parts.push(renderRecordTable(records));
    }
  }
  return parts.join("\n");
}

// ── Screenshots ─────────────────────────────────────────────────────────────

function decodeXmlAttribute(text) {
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

async function sheetPartPath(zip, relationshipId) {
  const relsFile = zip.file("xl/_rels/workbook.xml.rels");
  if (!relsFile) throw new Error("No xl/_rels/workbook.xml.rels");
  const rels = await relsFile.async("string");
  const pattern = new RegExp(`<Relationship[^>]*Id="${relationshipId}"[^>]*Target="([^"]*)"`);
  const match = pattern.exec(rels) ?? new RegExp(`<Relationship[^>]*Target="([^"]*)"[^>]*Id="${relationshipId}"`).exec(rels);
  if (!match) throw new Error(`No workbook relationship ${relationshipId}`);
  return `xl/${match[1].replace(/^\/?xl\//, "").replace(/^\//, "")}`;
}

// LibreOffice prints the file name, page number and today's date unless the sheet
// defines its own header and footer. Empty ones keep the image the same run to run.
function blankHeaderAndFooter(sheetXml) {
  const blank = "<headerFooter><oddHeader></oddHeader><oddFooter></oddFooter></headerFooter>";
  if (/<headerFooter[\s>]/.test(sheetXml)) {
    return sheetXml.replace(/<headerFooter\b[^>]*(?:\/>|>[\s\S]*?<\/headerFooter>)/, blank);
  }
  for (const anchor of [/<pageSetup\b[^>]*\/>/, /<\/pageSetup>/, /<pageMargins\b[^>]*\/>/]) {
    const match = anchor.exec(sheetXml);
    if (match) return sheetXml.replace(match[0], `${match[0]}${blank}`);
  }
  return sheetXml.replace("</worksheet>", `${blank}</worksheet>`);
}

// A date format written month first (m/d/yyyy) prints in US order whatever the
// locale, so the render copy writes it day first.
function ukDateFormats(stylesXml) {
  return stylesXml.replace(/(<numFmt\b[^>]*formatCode=")(m{1,2})\/(d{1,2})\/(y{2,4})(")/g, (_, open, m, d, y, close) => {
    return `${open}${d.length === 1 ? "dd" : d}/${m.length === 1 ? "mm" : m}/${y}${close}`;
  });
}

// LibreOffice sets the sheets' text a little wider than Excel does, so a line
// that fills its cell in Excel wraps a word early. The render copy widens every
// column by this much, which keeps each line where Excel breaks it.
const COLUMN_WIDTH_SCALE = 1.06;

function widenedColumns(sheetXml) {
  return sheetXml.replace(/(<col\b[^>]*\bwidth=")([0-9.]+)(")/g, (_, open, width, close) => {
    return `${open}${(Number(width) * COLUMN_WIDTH_SCALE).toFixed(2)}${close}`;
  });
}

// The widened columns can overrun the printed page, so the render copy prints
// the sheet one page wide, as many pages tall as it needs.
function fitToPageWidth(sheetXml) {
  let xml = sheetXml;
  if (/<pageSetUpPr\b/.test(xml)) {
    xml = xml.replace(
      /<pageSetUpPr\b([^>]*?)\/>/,
      (_, attrs) => `<pageSetUpPr${attrs.replace(/\s*fitToPage="[^"]*"/, "")} fitToPage="1"/>`,
    );
  } else if (/<sheetPr\b[^>]*\/>/.test(xml)) {
    xml = xml.replace(/<sheetPr\b([^>]*)\/>/, '<sheetPr$1><pageSetUpPr fitToPage="1"/></sheetPr>');
  } else if (/<sheetPr\b/.test(xml)) {
    xml = xml.replace(/<\/sheetPr>/, '<pageSetUpPr fitToPage="1"/></sheetPr>');
  } else {
    xml = xml.replace(/(<worksheet\b[^>]*>)/, '$1<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>');
  }
  if (/<pageSetup\b/.test(xml)) {
    xml = xml.replace(/<pageSetup\b([^>]*?)(\/?)>/, (_, attrs, close) => {
      const kept = attrs.replace(/\s*fitTo(?:Width|Height)="[^"]*"/g, "");
      return `<pageSetup${kept} fitToWidth="1" fitToHeight="0"${close}>`;
    });
  } else {
    xml = xml.replace(/(<pageMargins\b[^>]*\/>)/, '$1<pageSetup fitToWidth="1" fitToHeight="0"/>');
  }
  return xml;
}

function columnNumber(letters) {
  return [...letters].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
}

function columnLetters(number) {
  let letters = "";
  for (let n = number; n > 0; n = Math.floor((n - 1) / 26)) letters = String.fromCharCode(65 + ((n - 1) % 26)) + letters;
  return letters;
}

// A merged heading whose first column is hidden loses its text, so the render
// copy moves the heading to the first kept column of the merge.
function keepMergedHeadings(sheetXml, kept) {
  let xml = sheetXml;
  for (const [tag, start, startRow, end] of [...sheetXml.matchAll(/<mergeCell ref="([A-Z]+)(\d+):([A-Z]+)\d+"\/>/g)]) {
    const first = columnNumber(start);
    if (kept.has(first)) continue;
    const target = [...kept].sort((a, b) => a - b).find((col) => col > first && col <= columnNumber(end));
    if (!target) continue;
    const to = columnLetters(target);
    const rowMatch = new RegExp(`(<row\\b[^>]*\\br="${startRow}"[^>]*>)([\\s\\S]*?)(<\\/row>)`).exec(xml);
    if (!rowMatch) continue;
    const body = rowMatch[2]
      .replace(new RegExp(`<c\\b[^>]*\\br="${to}${startRow}"[^>]*?(?:\\/>|>[\\s\\S]*?<\\/c>)`), "")
      .replace(`r="${start}${startRow}"`, `r="${to}${startRow}"`);
    xml = xml
      .replace(rowMatch[0], `${rowMatch[1]}${body}${rowMatch[3]}`)
      .replace(tag, tag.replace(`${start}${startRow}:`, `${to}${startRow}:`));
  }
  return xml;
}

// A bank or cash book's month holds a receipts block and a payments block
// (from the column headed "Payment Date"), each with a dozen analysis columns
// of which a month uses few. The render copy keeps the block asked for, and in
// it the columns that hold text or a figure in the month's entries (the rows
// below the one headed "Date"); it hides the rest and widens each kept text
// column to its longest entry so no description is cut off.
function focusedLedger(sheetXml, sharedStrings, block) {
  const rows = [...sheetXml.matchAll(/<row\b[^>]*\br="(\d+)"[^>]*>([\s\S]*?)<\/row>/g)];
  const cellsOf = (body) =>
    [...body.matchAll(/<c\b[^>]*\br="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)].map(([, column, attrs, inner = ""]) => {
      const raw = /<v>([\s\S]*?)<\/v>/.exec(inner)?.[1];
      const inline = /<is>[\s\S]*?<t[^>]*>([\s\S]*?)<\/t>/.exec(inner)?.[1];
      let text = null;
      let figure = null;
      if (/\bt="s"/.test(attrs) && raw !== undefined) text = sharedStrings[Number(raw)] ?? "";
      else if (/\bt="(?:str|inlineStr)"/.test(attrs)) text = raw ?? inline ?? "";
      else if (raw !== undefined && raw !== "") figure = Number(raw);
      return { column, text: text?.trim() ?? null, figure };
    });
  const headerRow = rows.find(([, , body]) => cellsOf(body).some((cell) => cell.column === "A" && cell.text === "Date"));
  if (!headerRow) return sheetXml;
  const firstDataRow = Number(headerRow[1]) + 1;
  const paymentsHead = rows
    .filter(([, number]) => Number(number) < firstDataRow)
    .flatMap(([, , body]) => cellsOf(body))
    .find((cell) => /^payment date/i.test(cell.text ?? ""));
  const split = paymentsHead ? columnNumber(paymentsHead.column) : Infinity;
  const inBlock = (col) => (block === "payments" ? col >= split : col < split);

  const kept = new Set();
  const longest = new Map();
  for (const [, number, body] of rows) {
    if (Number(number) < firstDataRow) continue;
    for (const cell of cellsOf(body)) {
      const col = columnNumber(cell.column);
      if (!inBlock(col)) continue;
      if (cell.text) {
        kept.add(col);
        longest.set(col, Math.max(longest.get(col) ?? 0, cell.text.length));
      } else if (cell.figure) {
        kept.add(col);
      }
    }
  }
  if (kept.size === 0) return null;

  const widths = new Map();
  const colsBlock = /<cols>([\s\S]*?)<\/cols>/.exec(sheetXml);
  for (const [tag] of colsBlock ? colsBlock[1].matchAll(/<col\b[^>]*\/>/g) : []) {
    const min = Number(/\bmin="(\d+)"/.exec(tag)[1]);
    const max = Number(/\bmax="(\d+)"/.exec(tag)[1]);
    const width = Number(/\bwidth="([0-9.]+)"/.exec(tag)?.[1] ?? 9.15);
    for (let col = min; col <= Math.min(max, 1024); col++) widths.set(col, width);
  }
  const last = Math.max(...kept);
  const finalWidths = new Map();
  for (let col = 1; col <= last; col++) {
    finalWidths.set(col, Math.max(widths.get(col) ?? 9.15, longest.has(col) ? longest.get(col) * 1.1 + 2 : 0));
  }
  // A merged heading keeps its text whole: the kept columns under it widen
  // until the heading fits.
  const headingText = new Map();
  for (const [number, body] of rows.filter(([, number]) => Number(number) < firstDataRow).map(([, n, b]) => [n, b])) {
    for (const cell of cellsOf(body)) if (cell.text) headingText.set(`${cell.column}${number}`, cell.text);
  }
  for (const [, start, startRow, end] of sheetXml.matchAll(/<mergeCell ref="([A-Z]+)(\d+):([A-Z]+)\d+"\/>/g)) {
    if (start === end) continue;
    const text = headingText.get(`${start}${startRow}`);
    const under = [...kept].filter((col) => col >= columnNumber(start) && col <= columnNumber(end)).sort((a, b) => a - b);
    if (!text || under.length === 0) continue;
    const short = text.length * 1.1 + 2 - under.reduce((sum, col) => sum + finalWidths.get(col), 0);
    if (short > 0) finalWidths.set(under.at(-1), finalWidths.get(under.at(-1)) + short);
  }
  const cols = [];
  for (let col = 1; col <= last; col++) {
    const hidden = kept.has(col) ? "" : ' hidden="true"';
    cols.push(`<col min="${col}" max="${col}" width="${finalWidths.get(col).toFixed(2)}" customWidth="true"${hidden}/>`);
  }
  cols.push(`<col min="${last + 1}" max="1024" width="9.15" hidden="true"/>`);
  const colsXml = `<cols>${cols.join("")}</cols>`;
  const withCols = colsBlock ? sheetXml.replace(colsBlock[0], colsXml) : sheetXml.replace(/<sheetData\b/, `${colsXml}<sheetData`);
  return keepMergedHeadings(withCols, kept);
}

// A render that names a column range ("A:O") shows those columns alone: a
// statement that shares its sheet with a separate panel.
function onlyColumns(sheetXml, range) {
  const [first, last] = range.split(":").map(columnNumber);
  const widths = new Map();
  const colsBlock = /<cols>([\s\S]*?)<\/cols>/.exec(sheetXml);
  for (const [tag] of colsBlock ? colsBlock[1].matchAll(/<col\b[^>]*\/>/g) : []) {
    const min = Number(/\bmin="(\d+)"/.exec(tag)[1]);
    const max = Number(/\bmax="(\d+)"/.exec(tag)[1]);
    const width = Number(/\bwidth="([0-9.]+)"/.exec(tag)?.[1] ?? 9.15);
    for (let col = min; col <= Math.min(max, last); col++) widths.set(col, width);
  }
  const cols = [];
  for (let col = 1; col <= last; col++) {
    const hidden = col < first ? ' hidden="true"' : "";
    cols.push(`<col min="${col}" max="${col}" width="${(widths.get(col) ?? 9.15).toFixed(2)}" customWidth="true"${hidden}/>`);
  }
  cols.push(`<col min="${last + 1}" max="1024" width="9.15" hidden="true"/>`);
  const colsXml = `<cols>${cols.join("")}</cols>`;
  return colsBlock ? sheetXml.replace(colsBlock[0], colsXml) : sheetXml.replace(/<sheetData\b/, `${colsXml}<sheetData`);
}

async function sharedStringsOf(zip) {
  const file = zip.file("xl/sharedStrings.xml");
  if (!file) return [];
  const xml = await file.async("string");
  return [...xml.matchAll(/<si>([\s\S]*?)<\/si>/g)].map(([, si]) =>
    [...si.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(([, text]) => decodeXmlAttribute(text)).join(""),
  );
}

// A focused ledger's two blocks are stacked in one image, so both print at
// the same fixed scale, 100% on a landscape A3 page, rather than each fitted
// to its own page width, and with no manual page break to cut a block short.
function fixedScalePage(sheetXml) {
  let xml = sheetXml
    .replace(/<(colBreaks|rowBreaks)\b[^>]*(?:\/>|>[\s\S]*?<\/\1>)/g, "")
    .replace(/<pageSetUpPr\b([^>]*?)\/>/, (_, attrs) => `<pageSetUpPr${attrs.replace(/\s*fitToPage="[^"]*"/, "")}/>`);
  const setup = '<pageSetup paperSize="8" orientation="landscape" scale="100"/>';
  if (/<pageSetup\b/.test(xml)) xml = xml.replace(/<pageSetup\b[^>]*?(?:\/>|>[\s\S]*?<\/pageSetup>)/, setup);
  else xml = xml.replace(/(<pageMargins\b[^>]*\/>)/, `$1${setup}`);
  return xml;
}

// Hide every sheet but one, so LibreOffice's PDF export contains that sheet alone.
async function isolateSheet(xlsxPath, sheetName, { ledger = null, columns = null } = {}) {
  const zip = await JSZip.loadAsync(readFileSync(xlsxPath));
  const workbookFile = zip.file("xl/workbook.xml");
  if (!workbookFile) throw new Error(`No xl/workbook.xml in ${xlsxPath}`);
  let xml = await workbookFile.async("string");
  const tags = xml.match(/<sheet\b[^>]*?\/>/g) ?? [];
  let targetIndex = -1;
  let targetRelationship = null;

  tags.forEach((tag, index) => {
    const nameMatch = /name="([^"]*)"/.exec(tag);
    if (!nameMatch) return;
    const name = decodeXmlAttribute(nameMatch[1]);
    let updated;
    if (name === sheetName) {
      targetIndex = index;
      targetRelationship = /r:id="([^"]*)"/.exec(tag)?.[1] ?? null;
      updated = tag.replace(/\s+state="[^"]*"/, "");
    } else if (/\sstate="/.test(tag)) {
      updated = tag.replace(/state="[^"]*"/, 'state="hidden"');
    } else {
      updated = tag.replace(/\/>$/, ' state="hidden"/>');
    }
    xml = xml.replace(tag, () => updated);
  });

  if (targetIndex < 0) throw new Error(`Sheet "${sheetName}" not found in ${basename(xlsxPath)}`);
  // Excel leaves activeTab out when the first sheet is active, and LibreOffice
  // then prints that first sheet even when it is hidden.
  xml = /activeTab="\d+"/.test(xml)
    ? xml.replace(/activeTab="\d+"/, `activeTab="${targetIndex}"`)
    : xml.replace(/<workbookView\b/, `<workbookView activeTab="${targetIndex}"`);
  // LibreOffice prints a hidden sheet that has a print area of its own, so the
  // render copy keeps the print area of the target sheet alone.
  xml = xml.replace(/<definedName\b[^>]*>[^<]*<\/definedName>/g, (name) => {
    const sheet = /localSheetId="(\d+)"/.exec(name)?.[1];
    return /Print_Area/.test(name) && sheet !== undefined && Number(sheet) !== targetIndex ? "" : name;
  });
  // A focused ledger prints every column it keeps, so the month's print area,
  // which can stop short of the last analysis columns, gives way to the
  // columns themselves.
  if (ledger) {
    xml = xml.replace(new RegExp(`<definedName\\b[^>]*localSheetId="${targetIndex}"[^>]*Print_Area[^>]*>[^<]*<\\/definedName>`, "g"), "");
  }
  zip.file("xl/workbook.xml", xml);

  if (targetRelationship) {
    const path = await sheetPartPath(zip, targetRelationship);
    const sheetFile = zip.file(path);
    if (sheetFile) {
      // A cell comment shown on the sheet would print as a box over the
      // figures, so the render copy leaves the comments and their drawing out.
      const relsPath = path.replace(/([^/]+)$/, "_rels/$1.rels");
      const relsFile = zip.file(relsPath);
      if (relsFile) {
        const rels = await relsFile.async("string");
        zip.file(relsPath, rels.replace(/<Relationship\b[^>]*Type="[^"]*\/(?:comments|vmlDrawing)"[^>]*\/>/g, ""));
      }
      let sheetXml = blankHeaderAndFooter(await sheetFile.async("string")).replace(/<legacyDrawing\b[^>]*\/>/g, "");
      // A sheet laid out across several pages by manual column breaks (the
      // trial balance, a month to a page) prints its first page as laid out;
      // only a sheet that prints one page across is widened and fitted.
      const pagedAcross = /<colBreaks\b/.test(sheetXml);
      if (!pagedAcross || ledger) sheetXml = widenedColumns(sheetXml);
      if (columns) sheetXml = onlyColumns(sheetXml, columns);
      if (ledger) {
        const focused = focusedLedger(sheetXml, await sharedStringsOf(zip), ledger);
        if (focused === null) return null;
        zip.file(path, fixedScalePage(focused));
      } else {
        zip.file(path, pagedAcross ? sheetXml : fitToPageWidth(sheetXml));
      }
    }
  }
  const stylesFile = zip.file("xl/styles.xml");
  if (stylesFile) zip.file("xl/styles.xml", ukDateFormats(await stylesFile.async("string")));
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

// The sheets print their long dates in the system locale's own long date
// format ([$-F800]), so the render runs LibreOffice in the en-GB locale:
// "Monday 6 April 2026" rather than "Monday, April 6, 2026". The profile also
// replaces the Symbol font with Liberation Sans: a sheet that sets a plain
// "e)" in Symbol would otherwise print the Greek letter epsilon.
const EN_GB_PROFILE = `<?xml version="1.0" encoding="UTF-8"?>
<oor:items xmlns:oor="http://openoffice.org/2001/registry" xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
<item oor:path="/org.openoffice.Setup/L10N"><prop oor:name="ooSetupSystemLocale" oor:op="fuse"><value>en-GB</value></prop></item>
<item oor:path="/org.openoffice.Setup/L10N"><prop oor:name="ooLocale" oor:op="fuse"><value>en-GB</value></prop></item>
<item oor:path="/org.openoffice.Office.Common/Font/Substitution"><prop oor:name="Replacement" oor:op="fuse"><value>true</value></prop></item>
<item oor:path="/org.openoffice.Office.Common/Font/Substitution/FontPairs"><node oor:name="_0" oor:op="replace"><prop oor:name="Always" oor:op="fuse"><value>true</value></prop><prop oor:name="OnScreenOnly" oor:op="fuse"><value>false</value></prop><prop oor:name="ReplaceFont" oor:op="fuse"><value>Symbol</value></prop><prop oor:name="SubstituteFont" oor:op="fuse"><value>Liberation Sans</value></prop></node></item>
</oor:items>
`;

// The width a cropped site render is written at: twice a phone's CSS width,
// so the figures stay sharp on a high-density screen. A sheet uses few
// colours, so 128 keep it as it reads and a quarter of the bytes.
const SITE_RENDER_WIDTH = 800;
// A bank or cash book, and a statement with a column a month, is wide even
// when focused, so it is also written at a width for the site's lightbox.
const SITE_LIGHTBOX_WIDTH = 1200;

// One sheet of a workbook, isolated, through LibreOffice to the PNG of its
// first printed page; null for a ledger block with no entries.
async function renderFirstPage(xlsxPath, sheetName, workDir, tag, { ledger = null, columns = null, dpi = 100 } = {}) {
  const runDir = join(workDir, tag);
  const profileUser = join(runDir, "lo_profile", "user");
  mkdirSync(profileUser, { recursive: true });
  writeFileSync(join(profileUser, "registrymodifications.xcu"), EN_GB_PROFILE);
  const isolated = await isolateSheet(xlsxPath, sheetName, { ledger, columns });
  if (isolated === null) return null;
  // The workbook name reaches the PDF page footer, so keep the real one.
  const workbookName = basename(xlsxPath);
  const sheetFile = join(runDir, workbookName);
  writeFileSync(sheetFile, isolated);
  execFileSync(
    getLibreOffice(),
    [
      "--headless",
      "--norestore",
      "--calc",
      `-env:UserInstallation=file://${join(runDir, "lo_profile")}`,
      "--convert-to",
      "pdf",
      "--outdir",
      runDir,
      sheetFile,
    ],
    { stdio: "pipe", timeout: 180000 },
  );
  const pdfPath = join(runDir, workbookName.replace(/\.xlsx$/, ".pdf"));
  if (!existsSync(pdfPath)) throw new Error(`LibreOffice produced no PDF for ${basename(xlsxPath)} ${sheetName}`);
  execFileSync("pdftoppm", ["-png", "-r", String(dpi), "-f", "1", "-l", "1", "-singlefile", pdfPath, join(runDir, "shot")], {
    stdio: "pipe",
    timeout: 120000,
  });
  const pngPath = join(runDir, "shot.png");
  if (!existsSync(pngPath)) throw new Error(`pdftoppm produced no PNG for ${basename(xlsxPath)} ${sheetName}`);
  return pngPath;
}

/**
 * Render one sheet of a workbook to a PNG of its first printed page.
 * @param {string} xlsxPath
 * @param {string} sheetName
 * @param {string} outPath
 * @param {Object} [options]
 * @param {boolean} [options.crop] - trim the page to the statement (no empty
 *   margin) and scale it to each of `widths`
 * @param {boolean} [options.ledger] - a bank or cash book: render the receipts
 *   block and the payments block, each to the columns the month uses, one
 *   above the other
 * @param {string} [options.columns] - a column range ("A:O") to show alone
 * @param {number[]} [options.widths] - the first is written to outPath, any
 *   further one beside it as <name>-<width>.png
 */
export async function renderSheetScreenshot(
  xlsxPath,
  sheetName,
  outPath,
  { crop = false, ledger = false, columns = null, widths = [SITE_RENDER_WIDTH] } = {},
) {
  const workDir = mkdtempSync(join(tmpdir(), "recon-shot-"));
  try {
    mkdirSync(dirname(outPath), { recursive: true });
    if (!crop) {
      writeFileSync(outPath, readFileSync(await renderFirstPage(xlsxPath, sheetName, workDir, "page")));
      return;
    }
    const pages = ledger
      ? [
          await renderFirstPage(xlsxPath, sheetName, workDir, "receipts", { ledger: "receipts", dpi: 250 }),
          await renderFirstPage(xlsxPath, sheetName, workDir, "payments", { ledger: "payments", dpi: 250 }),
        ]
      : [await renderFirstPage(xlsxPath, sheetName, workDir, "page", { columns, dpi: 250 })];
    // A block with no entries this month (a cash book with no receipts) is
    // left out of the image.
    const trimmed = pages.filter(Boolean).map((page, index) => {
      const target = join(workDir, `trimmed-${index}.png`);
      execFileSync("convert", [page, "-trim", "+repage", target], { stdio: "pipe", timeout: 120000 });
      return target;
    });
    const statement = join(workDir, "statement.png");
    const gap = ["-size", "1x40", "xc:white"];
    const stack = trimmed.flatMap((page, index) => (index === 0 ? [page] : [...gap, page]));
    execFileSync("convert", ["-background", "white", ...stack, "-gravity", "northwest", "-append", statement], {
      stdio: "pipe",
      timeout: 120000,
    });
    widths.forEach((width, index) => {
      const target = index === 0 ? outPath : outPath.replace(/\.png$/, `-${width}.png`);
      execFileSync(
        "convert",
        [statement, "-bordercolor", "white", "-border", "8", "-resize", `${width}x`, "-colors", "128", "-strip", target],
        { stdio: "pipe", timeout: 120000 },
      );
    });
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
}

async function buildScreenshots(product, outDir) {
  const config = PRODUCTS[product];
  const sourceDir = join(EXAMPLES_DIR, config.examples);
  const shots = [];
  if (!existsSync(sourceDir)) {
    console.log(`  no ${config.examples} workbooks, skipping screenshots`);
    return shots;
  }
  for (const shot of config.screenshots) {
    const xlsxPath = join(sourceDir, shot.file);
    if (!existsSync(xlsxPath)) {
      console.log(`  no ${shot.file}, skipping ${shot.sheet}`);
      continue;
    }
    const name = `${product}-${slug(shot.file.replace(/\.xlsx$/, ""))}-${slug(shot.sheet)}.png`;
    const outPath = join(outDir, "screenshots", name);
    await renderSheetScreenshot(xlsxPath, shot.sheet, outPath);
    console.log(`  screenshot ${shot.file} ${shot.sheet} -> ${name}`);
    shots.push({ ...shot, image: `screenshots/${name}` });
  }
  return shots;
}

// Every configured screenshot, cropped to its statement for the site, named
// for the package and the view (ltd-trial-balance.png).
async function buildSiteRenders(products, outDir) {
  const written = [];
  for (const product of products) {
    const config = PRODUCTS[product];
    const sourceDir = join(EXAMPLES_DIR, config.examples);
    for (const shot of config.screenshots) {
      const xlsxPath = join(sourceDir, shot.file);
      if (!existsSync(xlsxPath)) {
        console.log(`  no ${config.examples}/${shot.file}, skipping ${shot.sheet}`);
        continue;
      }
      const name = `${product}-${slug(shot.caption)}.png`;
      const widths = shot.ledger || shot.lightbox ? [SITE_RENDER_WIDTH, SITE_LIGHTBOX_WIDTH] : [SITE_RENDER_WIDTH];
      await renderSheetScreenshot(xlsxPath, shot.sheet, join(outDir, name), {
        crop: true,
        ledger: shot.ledger,
        columns: shot.columns,
        widths,
      });
      console.log(`  site render ${config.examples}/${shot.file} ${shot.sheet} -> ${name}`);
      written.push(name);
    }
  }
  return written;
}

// ── HTML rendering ──────────────────────────────────────────────────────────

// Cells are plain text unless given as { html }, which is emitted as written.
function cellContent(cell) {
  return cell !== null && typeof cell === "object" && "html" in cell ? cell.html : inlineMarkdown(cell);
}

function renderTable({ head, align, rows, className = "recon-table" }) {
  const headCells = head.map((cell, index) => `<th${align[index] === "right" ? ' class="num"' : ""}>${cellContent(cell)}</th>`).join("");
  const bodyRows = rows
    .map((row) => {
      const cells = row.map((cell, index) => `<td${align[index] === "right" ? ' class="num"' : ""}>${cellContent(cell)}</td>`).join("");
      return `<tr>${cells}</tr>`;
    })
    .join("\n");
  return `<div class="recon-scroll"><table class="${className}">\n<thead><tr>${headCells}</tr></thead>\n<tbody>\n${bodyRows}\n</tbody>\n</table></div>`;
}

function renderBlocks(blocks) {
  return blocks.map((block) => (block.type === "table" ? renderTable(block) : `<p>${inlineMarkdown(block.text)}</p>`)).join("\n");
}

// The scenario description and trade line the report carries ahead of its first
// heading. Rendered as plain paragraphs above the table of contents.
export function renderFrontMatter(report) {
  return report.frontMatter.map((line) => `      <p>${inlineMarkdown(line)}</p>`).join("\n");
}

function renderReportSections(sections, headingLevel = 4) {
  return sections
    .map((section) => `<h${headingLevel}>${escapeHtml(section.name)}</h${headingLevel}>\n${renderBlocks(section.blocks)}`)
    .join("\n");
}

function breadcrumbScript(title, canonical) {
  const site = "https://spreadsheets.diyaccounting.co.uk";
  const reconciliationIndex = `${site}/reconciliation/index.html`;
  const trail = [["DIY Accounting Spreadsheets", `${site}/`]];
  if (canonical !== reconciliationIndex) trail.push(["Reconciliation reports", reconciliationIndex]);
  trail.push([title.replace(/ - DIY Accounting Spreadsheets$/, ""), canonical]);
  const data = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    "itemListElement": trail.map(([name, item], i) => ({ "@type": "ListItem", "position": i + 1, name, item })),
  };
  const json = JSON.stringify(data, null, 2)
    .split("\n")
    .map((l) => `      ${l}`)
    .join("\n");
  return `    <script type="application/ld+json">\n${json}\n    </script>\n`;
}

function pageShell({ title, description, canonical, body }) {
  return `<!doctype html>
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
    <meta property="og:url" content="${escapeHtml(canonical)}" />
    <meta property="og:site_name" content="DIY Accounting" />
    <meta property="og:type" content="website" />
    <meta name="twitter:card" content="summary" />
${shareTags({ title, description })}
    <link rel="canonical" href="${escapeHtml(canonical)}" />
    <link rel="stylesheet" href="../spreadsheets.css" />
    <style>
      .recon-scroll { overflow-x: auto; }
      .recon-table { border-collapse: collapse; width: 100%; margin: 0.8em 0; font-size: 0.9em; }
      .recon-table th, .recon-table td { border: 1px solid #ddd; padding: 0.35em 0.6em; text-align: left; vertical-align: top; }
      .recon-table th { background: #f5f5f5; font-weight: 600; }
      .recon-table th.num, .recon-table td.num { text-align: right; font-variant-numeric: tabular-nums; }
      .recon-details { margin: 0.8em 0; border: 1px solid #ddd; border-radius: 4px; padding: 0.4em 0.8em; }
      .recon-details > summary { cursor: pointer; font-weight: 600; padding: 0.3em 0; }
      .recon-shot { margin: 1.2em 0; }
      .recon-shot img { max-width: 100%; border: 1px solid #ddd; }
      .recon-shot figcaption { font-size: 0.9em; color: #555; margin-top: 0.4em; }
      .recon-toc { margin: 1em 0 2em; padding: 0.8em 1em; background: #f7f7f7; border-radius: 4px; }
      .recon-toc ol { margin: 0; padding-left: 1.4em; }
      .recon-section { margin-top: 2.5em; }
      .recon-facts { list-style: none; padding: 0; }
      .recon-facts li { margin-bottom: 0.3em; }
      .recon-verdict { margin: 1.2em 0; padding: 0.8em 1em; border: 1px solid #ddd; border-left-width: 5px; border-radius: 4px; background: #fafafa; }
      .recon-verdict-pass { border-left-color: #2e7d32; }
      .recon-verdict-fail { border-left-color: #c62828; }
      .recon-verdict h4 { margin-top: 0; }
      .recon-verdict-meta { font-size: 0.85em; color: #555; margin-bottom: 0; }
    </style>
    <script src="../lib/analytics.js"></script>
  </head>
  <body>
    <a href="#mainContent" class="skip-link">Skip to main content</a>

    <nav class="top-nav" aria-label="Main navigation">
      <a href="../index.html">Products</a>
      <a href="https://diya-gl.co.uk/">DIYA-GL</a>
      <a href="../download.html">Download</a>
      <a href="../knowledge-base.html">Knowledge Base</a>
      <a href="../community.html">Community</a>
      <a href="${submitPlacementHref({ site: "spreadsheets", medium: "nav" })}">Submit VAT MTD</a>
      <a href="../donate.html">Donate</a>
      <a href="../guides/index.html">Help</a>
    </nav>

    <header>
      <h1>DIY Accounting Spreadsheets</h1>
      <p class="subtitle">Excel bookkeeping and accounting software for UK small businesses</p>
    </header>

    <main id="mainContent">
${body}
    </main>

    <footer>
      <div class="footer-content">
        <div class="footer-left">
          <a href="https://diyaccounting.co.uk">diyaccounting.co.uk</a>
          <a href="../knowledge-base.html">knowledge base</a>
          <a href="index.html">reconciliation</a>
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
${breadcrumbScript(title, canonical)}  </body>
</html>
`;
}

// ── Judge verdict ───────────────────────────────────────────────────────────

// Written by app/bin/judge-reconciliation.js when the judge runs. Absent otherwise.
function loadVerdict(reportsDir, product) {
  const path = join(reportsDir, `judge-verdict-${product}.json`);
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    console.log(`  judge verdict unreadable: ${error.message}`);
    return null;
  }
}

function renderConcern(concern) {
  if (typeof concern === "string") return `<li>${escapeHtml(concern)}</li>`;
  const where = concern.where ? ` (${concern.where})` : "";
  const severity = concern.severity ? ` [${concern.severity}]` : "";
  return `<li><strong>${escapeHtml(concern.figure ?? "")}</strong>${escapeHtml(where)}: ${escapeHtml(concern.why ?? "")}${escapeHtml(severity)}</li>`;
}

function renderVerdict(verdict) {
  if (!verdict) return "";
  const state = verdict.verdict === "fail" ? "fail" : "pass";
  const parts = [
    `        <div class="recon-verdict recon-verdict-${state}">`,
    `          <h4>Plausibility review: ${escapeHtml(state)}</h4>`,
    `          <p>${escapeHtml(verdict.summary ?? "")}</p>`,
  ];
  if (Array.isArray(verdict.concerns) && verdict.concerns.length > 0) {
    parts.push("          <ul>");
    parts.push(...verdict.concerns.map((concern) => `            ${renderConcern(concern)}`));
    parts.push("          </ul>");
  }
  const stamp = [verdict.model, verdict.timestamp?.slice(0, 10)].filter(Boolean).join(", ");
  parts.push(
    `          <p class="recon-verdict-meta">Read back by ${escapeHtml(stamp)}. The arithmetic checks below run first and decide the status.</p>`,
  );
  parts.push("        </div>");
  return parts.join("\n");
}

function renderSection(section, content) {
  return [
    `      <section class="recon-section" id="${section.id}">`,
    `        <h3>${escapeHtml(section.title)}</h3>`,
    content,
    "      </section>",
  ]
    .filter((part) => part !== "")
    .join("\n");
}

// ── Product page ────────────────────────────────────────────────────────────

function detectFeatures(report, scenario, shots) {
  const names = report.sections.map((section) => section.name);
  const has = (pattern) => names.some((name) => pattern.test(name));
  const shotSheets = shots.map((shot) => shot.sheet).join(" ");
  return {
    checks: has(/compliance checks/i),
    sales: Boolean(scenario.sales),
    purchases: Boolean(scenario.purchases),
    bank: Boolean(scenario.bank),
    payroll: Array.isArray(scenario.employees) && scenario.employees.length > 0,
    openingBalances: Boolean(scenario.opening_balance || scenario.opening_debtors || scenario.opening_creditors),
    fixedAssets: Array.isArray(scenario.opening_fixed_assets) && scenario.opening_fixed_assets.length > 0,
    profitAndLoss: has(/profit & loss|profit and loss/i),
    balanceSheet: has(/balance sheet/i),
    stock: has(/^stock$/i) || Boolean(scenario.stock),
    debtorsCreditors: has(/debtors/i) || Boolean(scenario.opening_debtors || scenario.opening_creditors),
    vat: has(/vat/i) || /VATQtr/.test(shotSheets),
    trialBalance: has(/trial balance/i),
    corporationTax: has(/corporation tax/i),
    incomeTax: has(/income tax|draft tax/i),
    selfAssessment: has(/self assessment/i),
    screenshots: shots.length > 0,
  };
}

function buildProductPage(product, options) {
  const config = PRODUCTS[product];
  const runs = loadProductReports(options.reportsDir, product);
  if (runs.length === 0) throw new Error(`No reports for ${product} in ${options.reportsDir}`);

  const featured = runs.find((run) => run.scenario === config.featuredScenario) ?? runs[0];
  const report = parseReport(featured.path);
  const scenario = loadScenario(join(FIXTURES_DIR, `${featured.scenario}.toml`));

  const checksSection = report.sections.find((section) => /compliance checks/i.test(section.name));
  const appendixIndex = report.sections.findIndex((section) => /^appendix/i.test(section.name));
  const bodySections = report.sections.filter((section, index) => {
    if (section === checksSection) return false;
    if (appendixIndex >= 0 && index >= appendixIndex) return false;
    return section.level === 2;
  });
  const taxSections = bodySections.filter((section) => TAX_SECTION_PATTERNS.some((pattern) => pattern.test(section.name)));
  const statementSections = bodySections.filter((section) => !taxSections.includes(section));
  const appendixSections = appendixIndex >= 0 ? report.sections.slice(appendixIndex + 1).filter((section) => section.level === 3) : [];

  const verdict = loadVerdict(options.reportsDir, product);

  return { config, runs, featured, report, scenario, verdict, checksSection, statementSections, taxSections, appendixSections };
}

export function renderProductPage(product, built, shots, { updated, version }) {
  const { config, runs, featured, report, scenario, verdict, checksSection, statementSections, taxSections, appendixSections } = built;
  const checks = checksSection?.blocks.find((block) => block.type === "table");
  const passes = checks ? checks.rows.filter((row) => /PASS/.test(row[row.length - 1])).length : 0;
  const warnings = checks ? checks.rows.filter((row) => /WARNING/.test(row[row.length - 1])).length : 0;
  const failures = checks ? checks.rows.filter((row) => /FAIL/.test(row[row.length - 1])).length : 0;

  const summary = [
    `        <ul class="recon-facts">`,
    `          <li><strong>Status:</strong> ${escapeHtml(featured.status)}</li>`,
    `          <li><strong>Featured scenario:</strong> ${escapeHtml(featured.scenario)} (${escapeHtml(scenario.metadata?.name ?? "")})</li>`,
    `          <li><strong>Year end:</strong> ${escapeHtml(featured.yearEnd)}</li>`,
    `          <li><strong>Built:</strong> ${escapeHtml(updated)}</li>`,
    `          <li><strong>Version:</strong> diya-gl ${escapeHtml(version)}</li>`,
    `          <li><strong>Checks:</strong> ${passes} passed, ${warnings} warnings, ${failures} failed</li>`,
    `          <li><strong>Reconciliation runs published:</strong> ${runs.length}</li>`,
    `        </ul>`,
    renderVerdict(verdict),
    `        <h4>Every run</h4>`,
    renderTable({
      head: ["Year end", "Period", "Scenario", "Status"],
      align: ["left", "left", "left", "left"],
      rows: runs.map((run) => [run.yearEnd, run.label, run.scenario, run.status]),
    }),
  ]
    .filter(Boolean)
    .join("\n");

  const checksHtml = checksSection ? renderBlocks(checksSection.blocks) : "";

  const screenshotsHtml = shots
    .map(
      (shot) =>
        `        <figure class="recon-shot">\n          <img src="${escapeHtml(shot.image)}" alt="${escapeHtml(shot.caption)} sheet of the populated workbook" loading="lazy" />\n          <figcaption>${escapeHtml(shot.caption)} — ${escapeHtml(shot.file)}, sheet ${escapeHtml(shot.sheet)}</figcaption>\n        </figure>`,
    )
    .join("\n");

  const statementsHtml = [
    renderReportSections(statementSections),
    appendixSections.length
      ? [
          '<details class="recon-details">',
          "<summary>Cell values behind these statements</summary>",
          renderReportSections(appendixSections, 5),
          "</details>",
        ].join("\n")
      : "",
  ]
    .filter(Boolean)
    .join("\n");

  const sectionContent = {
    "summary": summary,
    "reconciliation-checks": checksHtml,
    "input-transactions": renderInputTransactions(scenario),
    "screenshots": screenshotsHtml,
    "accounting-statements": statementsHtml,
    "tax-review": renderReportSections(taxSections),
  };

  const toc = [
    '      <nav class="recon-toc" aria-label="On this page">',
    "        <ol>",
    ...PAGE_SECTIONS.map((section) => `          <li><a href="#${section.id}">${escapeHtml(section.title)}</a></li>`),
    "        </ol>",
    "      </nav>",
  ].join("\n");

  const frontMatterHtml = renderFrontMatter(report);

  const body = [
    '      <nav class="nav-back" aria-label="Breadcrumb"><a href="index.html">&larr; Reconciliation reports</a></nav>',
    `      <h2 class="kb-page-title">${escapeHtml(config.name)} reconciliation</h2>`,
    `      <p class="kb-page-description">${escapeHtml(report.title)}. Every figure below comes from a scenario driven through the shipped workbooks and read back out of the recalculated sheets.</p>`,
    frontMatterHtml,
    toc,
    ...PAGE_SECTIONS.map((section) => renderSection(section, sectionContent[section.id])),
  ]
    .filter(Boolean)
    .join("\n");

  return pageShell({
    title: `${config.name} reconciliation - DIY Accounting Spreadsheets`,
    description: `Reconciliation of the DIY Accounting ${config.name} spreadsheets: input transactions, sheet screenshots, accounting statements and the tax computation.`,
    canonical: `https://spreadsheets.diyaccounting.co.uk/reconciliation/${product}.html`,
    body,
  });
}

// ── Index page ──────────────────────────────────────────────────────────────

export function renderIndexPage(metadata) {
  const products = PRODUCT_ORDER.filter((product) => metadata[product]);
  const matrix = renderTable({
    head: ["Feature", ...products.map((product) => metadata[product].name)],
    align: ["left", ...products.map(() => "left")],
    rows: FEATURES.map((feature) => [feature.label, ...products.map((product) => (metadata[product].features[feature.key] ? "yes" : "—"))]),
  });

  const runsTable = renderTable({
    head: ["Product", "Featured scenario", "Year end", "Status", "Runs", "Updated", "Version"],
    align: ["left", "left", "left", "left", "right", "left", "left"],
    rows: products.map((product) => {
      const meta = metadata[product];
      return [
        { html: `<a href="${escapeHtml(meta.page)}">${escapeHtml(meta.name)}</a>` },
        meta.featuredScenario,
        meta.yearEnd,
        meta.status,
        String(meta.runs),
        meta.updated,
        `diya-gl ${meta.version}`,
      ];
    }),
  });

  const body = [
    '      <nav class="nav-back" aria-label="Breadcrumb"><a href="../index.html">&larr; Products</a></nav>',
    '      <h2 class="kb-page-title">Reconciliation reports</h2>',
    '      <p class="kb-page-description">Each product is driven with a full year of transactions, recalculated in the shipped workbooks, and read back sheet by sheet. These pages publish what went in, what the sheets produced, and how the two tie up.</p>',
    '      <p><a href="releases.html">Reconciled releases</a> lists every diya-gl release next to the scorecard it shipped with.</p>',
    renderSection({ id: "products", title: "Products" }, runsTable),
    renderSection(
      { id: "matrix", title: "What each product reconciles" },
      `        <p>The same features are checked from product to product. The larger packages fill more of them.</p>\n${matrix}`,
    ),
  ].join("\n");

  return pageShell({
    title: "Reconciliation reports - DIY Accounting Spreadsheets",
    description:
      "Published reconciliation of the DIY Accounting spreadsheets: input transactions, sheet screenshots, accounting statements and tax computations for every product.",
    canonical: "https://spreadsheets.diyaccounting.co.uk/reconciliation/index.html",
    body,
  });
}

function buildIndex(outDir) {
  const metadata = {};
  for (const product of PRODUCT_ORDER) {
    const path = join(outDir, `${product}.json`);
    if (existsSync(path)) metadata[product] = JSON.parse(readFileSync(path, "utf8"));
  }
  const products = Object.keys(metadata);
  if (products.length === 0) {
    console.log("No product metadata, index not written");
    return;
  }
  writeFileSync(join(outDir, "index.html"), renderIndexPage(metadata), "utf8");
  console.log(`Index: ${products.length} products (${products.join(", ")})`);
}

// ── Reconciled releases page ────────────────────────────────────────────────

// app/data/releases.json carries one entry per diya-gl-v* tag, in the shape
// LP-3's publish workflow appends with --record: a tag, the date it was cut,
// and PROVENANCE_DATA's own fields as they stood at that tag. No tags exist
// yet, so this file starts absent -- loadReleases() returns an empty list
// rather than treating that as an error.
export function loadReleases(path) {
  if (!existsSync(path)) return { releases: [] };
  return JSON.parse(readFileSync(path, "utf8"));
}

// Appends one release under `tag`, carrying whatever PROVENANCE_DATA holds
// at the moment this runs. Called by --record, once a generate workflow has
// a passing reconciliation run to tag.
export function recordRelease(path, tag, provenanceData, date = new Date().toISOString().slice(0, 10)) {
  const data = loadReleases(path);
  data.releases.push({ tag, date, ...provenanceData });
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(data, null, 2)}\n`, "utf8");
  return data;
}

// The rows the releases page renders: every recorded release, or -- before
// any tag exists -- the current working state under one "unreleased" row,
// so the page is never empty and never invents a past release.
function releaseRows() {
  const { releases } = loadReleases(RELEASES_FILE);
  if (releases.length > 0) return releases;
  return [{ tag: "unreleased", date: null, ...PROVENANCE_DATA }];
}

function renderReleasesTable(releases) {
  const head = [
    "Release",
    "Date",
    "Engine version",
    "Tax data hash",
    "Reconciled commit",
    ...PRODUCT_ORDER.flatMap((product) => [`${PRODUCTS[product].name} template`, `${PRODUCTS[product].name} scorecard`]),
  ];
  const align = head.map(() => "left");
  const rows = releases.map((release) => {
    const cells = [
      release.tag,
      release.date ?? "unreleased",
      release.engineVersion ?? "—",
      release.taxDataHash ?? "—",
      release.reconciledCommit || "—",
    ];
    for (const product of PRODUCT_ORDER) {
      const template = release.templates?.[product];
      cells.push(template?.hash ?? "—");
      cells.push(template ? { html: `<a href="${product}.html">${escapeHtml(template.scorecard)}</a>` } : "—");
    }
    return cells;
  });
  return renderTable({ head, align, rows });
}

function renderReleasesPage(releases) {
  const body = [
    '      <nav class="nav-back" aria-label="Breadcrumb"><a href="index.html">&larr; Reconciliation reports</a></nav>',
    '      <h2 class="kb-page-title">Reconciled releases</h2>',
    `      <p class="kb-page-description">Every diya-gl release carries five stamps: the format it is written to, the engine build that produced it, the tax data it applied, each product's template, and the commit its scorecard was proved against. <a href="${SPEC_URL}#versioning">The diya-gl format</a> explains what each one means.</p>`,
    renderSection({ id: "releases", title: "Releases" }, renderReleasesTable(releases)),
  ].join("\n");

  return pageShell({
    title: "Reconciled releases - DIY Accounting Spreadsheets",
    description:
      "Every diya-gl release and the five provenance stamps it carries: format version, engine build, tax data, template hash and reconciled commit.",
    canonical: "https://spreadsheets.diyaccounting.co.uk/reconciliation/releases.html",
    body,
  });
}

function buildReleasesPage(outDir) {
  const releases = releaseRows();
  writeFileSync(join(outDir, "releases.html"), renderReleasesPage(releases), "utf8");
  writeFileSync(
    join(outDir, "releases.json"),
    `${JSON.stringify({ releases: releases.length, license: "LicenseRef-PolyForm-Internal-Use-1.0.0" }, null, 2)}\n`,
    "utf8",
  );
  console.log(`Releases: ${releases.length} release(s) (${releases.map((r) => r.tag).join(", ")})`);
}

// ── Entry point ─────────────────────────────────────────────────────────────

function parseArgs(argv) {
  const args = {
    product: "all",
    reportsDir: REPORTS_DIR,
    outDir: OUT_DIR,
    screenshots: true,
    indexOnly: false,
    record: null,
    siteRenders: false,
    siteRendersDir: SITE_RENDERS_DIR,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--product") args.product = argv[++i];
    else if (arg === "--reports") args.reportsDir = resolve(argv[++i]);
    else if (arg === "--out") args.outDir = resolve(argv[++i]);
    else if (arg === "--no-screenshots") args.screenshots = false;
    else if (arg === "--index-only") args.indexOnly = true;
    else if (arg === "--record") args.record = argv[++i];
    else if (arg === "--site-renders") args.siteRenders = true;
    else if (arg === "--site-renders-out") args.siteRendersDir = resolve(argv[++i]);
    else throw new Error(`Unknown argument: ${arg}`);
  }
  if (args.product !== "all" && !PRODUCTS[args.product]) {
    throw new Error(`Unknown product: ${args.product}. Expected one of ${PRODUCT_ORDER.join(", ")} or all.`);
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  if (args.record) {
    recordRelease(RELEASES_FILE, args.record, PROVENANCE_DATA);
    console.log(`Recorded release ${args.record} in ${RELEASES_FILE.replace(ROOT + "/", "")}`);
    return;
  }

  if (args.siteRenders) {
    const products = args.product === "all" ? PRODUCT_ORDER : [args.product];
    const written = await buildSiteRenders(products, args.siteRendersDir);
    console.log(`Site renders: ${written.length} image(s) in ${args.siteRendersDir.replace(ROOT + "/", "")}`);
    return;
  }

  mkdirSync(args.outDir, { recursive: true });

  if (!args.indexOnly) {
    const products = args.product === "all" ? PRODUCT_ORDER : [args.product];
    for (const product of products) {
      console.log(`${PRODUCTS[product].name}:`);
      const built = buildProductPage(product, args);
      const shots = args.screenshots ? await buildScreenshots(product, args.outDir) : [];
      const metadata = {
        product,
        name: built.config.name,
        page: `${product}.html`,
        catalogue: built.config.catalogue,
        featuredScenario: built.featured.scenario,
        yearEnd: built.featured.yearEnd,
        status: built.featured.status,
        runs: built.runs.length,
        updated: new Date().toISOString().slice(0, 10),
        version: VERSION,
        features: detectFeatures(built.report, built.scenario, shots),
        license: "LicenseRef-PolyForm-Internal-Use-1.0.0",
      };
      writeFileSync(join(args.outDir, `${product}.html`), renderProductPage(product, built, shots, metadata), "utf8");
      writeFileSync(join(args.outDir, `${product}.json`), `${JSON.stringify(metadata, null, 2)}\n`, "utf8");
      console.log(`  page ${product}.html (${built.runs.length} runs, ${shots.length} screenshots)`);
    }
  }

  buildReleasesPage(args.outDir);
  buildIndex(args.outDir);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
