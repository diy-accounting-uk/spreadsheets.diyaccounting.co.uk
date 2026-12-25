// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// ladder-pages.js — the cheese shop ladder's walkthroughs, guides/ladder/l1.html
// to l8.html. A page is made from the step's picture manifest
// (guides/ladder/<step>/manifest.json), its README.md, its DIYA-GL book and the
// month totals of its written workbook, so every figure on it comes from one of
// those four.

import { existsSync, readFileSync } from "fs";
import { join } from "path";
import {
  DIYA_GL_URL,
  HELP_PAGE,
  diyaGlBookUrl,
  downloadUrl,
  exampleWorkbookUrl,
  guidesPage,
  manualVideo,
  walkthroughPage,
} from "./help-page.js";
import { watchUrl } from "./watch-address.js";
import { HELP_URL } from "./package-builder.js";
import { submitStepUrl } from "./submit-step.js";

export const MANIFEST = "manifest.json";

const escapeHtml = (text) => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const slug = (text) =>
  text
    .toLowerCase()
    .replace(/\.xlsx$/, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const ISO_DATE = /\b\d{4}-\d{2}-\d{2}\b/g;
const longDate = (iso) => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;

/** An amount as the step's README prints it: thousands separated, pence only where there are any. */
export function amount(value) {
  const pence = Math.abs(value % 1) > 0.004;
  return value.toLocaleString("en-GB", { minimumFractionDigits: pence ? 2 : 0, maximumFractionDigits: pence ? 2 : 0 });
}

// What each kind of picture shows, and the section of each product's manual that covers it.
const KINDS = {
  businessDetails: {
    title: "The business",
    sections: { bst: "bst-business-details", se: "se-business-details", taxi: "taxi-business-details" },
  },
  companyDetails: { title: "The company", sections: { ltd: "ltd-corporate-details" } },
  openingBalanceSheet: { title: "The opening balance sheet", sections: { ltd: "ltd-opening-balance-sheet" } },
  openingStock: { title: "Stock at the start", sections: { bst: "bst-stock", se: "se-stock-control" } },
  openingDebts: { title: "Money owed at the start", sections: { bst: "bst-opening-debtors-and-creditors" } },
  openingDebtors: { title: "Customers who owe at the start", sections: { se: "se-debtors", ltd: "ltd-opening-debtors-creditors" } },
  openingCreditors: { title: "Suppliers owed at the start", sections: { se: "se-creditors", ltd: "ltd-opening-debtors-creditors" } },
  openingAssets: { title: "Fixed assets at the start", sections: { se: "se-opening-balances", ltd: "ltd-opening-fixed-assets" } },
  openingBank: { title: "The bank balance at the start", sections: { se: "se-opening-balances", ltd: "ltd-opening-balance-sheet" } },
  openingCash: { title: "The cash at the start", sections: { se: "se-opening-balances", ltd: "ltd-opening-balance-sheet" } },
  vatRate: { title: "The VAT rate", sections: { se: "se-vat-status" } },
  vehicle: { title: "The van", sections: { taxi: "taxi-fixed-assets-entry" } },
  sales: {
    title: "Sales",
    sections: { bst: "bst-sales-entry", se: "se-sales-entry", ltd: "ltd-sales", taxi: "taxi-sales-entry" },
  },
  purchases: {
    title: "Purchases",
    sections: { bst: "bst-purchases-entry", se: "se-purchases-entry", ltd: "ltd-purchases", taxi: "taxi-purchases-entry" },
  },
  bankReceipts: { title: "Bank receipts", sections: { se: "se-bank-entry", ltd: "ltd-cash-and-bank" } },
  bankPayments: { title: "Bank payments", sections: { se: "se-bank-entry", ltd: "ltd-cash-and-bank" } },
  cashReceipts: { title: "Cash receipts", sections: { se: "se-cash", ltd: "ltd-cash-and-bank" } },
  cashPayments: { title: "Cash payments", sections: { se: "se-cash", ltd: "ltd-cash-and-bank" } },
  statementBalance: { title: "The bank statement's balance", sections: { ltd: "ltd-bank-reconciliation" } },
  payroll: { title: "Wages", sections: { se: "se-payroll-run", ltd: "ltd-payroll" } },
  wages: { title: "Wages in the accounts", sections: { se: "se-wages-interface" } },
  employmentAllowanceFirst: { title: "The Employment Allowance", sections: { ltd: "ltd-payroll" } },
  employmentAllowanceLast: { title: "The Employment Allowance", sections: { ltd: "ltd-payroll" } },
  dividend: { title: "The dividend", sections: { ltd: "ltd-dividends" } },
  journals: { title: "Accruals and prepayments", sections: { ltd: "ltd-journals" } },
  closingStock: { title: "Stock at the end", sections: { bst: "bst-stock", se: "se-year-end-stock", ltd: "ltd-stock" } },
  closingDebts: { title: "Money owed at the end", sections: { bst: "bst-debtors-and-creditors" } },
  closingDebtors: {
    title: "Customers who owe at the end",
    sections: { se: "se-year-end-unpaid-invoices", ltd: "ltd-closing-debtors-creditors" },
  },
  closingCreditors: {
    title: "Suppliers owed at the end",
    sections: { se: "se-year-end-unpaid-invoices", ltd: "ltd-closing-debtors-creditors" },
  },
  depreciation: { title: "Depreciation", sections: { se: "se-year-end-fixed-assets", ltd: "ltd-depreciation" } },
  capitalAllowances: { title: "Capital allowances", sections: { bst: "bst-fixed-assets", taxi: "taxi-fixed-assets" } },
  vatReturn: { title: "The last quarter's VAT return", sections: { se: "se-vat-return", ltd: "ltd-filing-vat" } },
  monthlyProfitAndLoss: { title: "Profit and loss, month by month", sections: { ltd: "ltd-financial-accounts" } },
  profitAndLoss: {
    title: "Profit and loss account",
    sections: { bst: "bst-profit-and-loss-account", se: "se-profit-and-loss", ltd: "ltd-financial-accounts", taxi: "taxi-profit-and-loss" },
  },
  balanceSheet: { title: "Balance sheet", sections: { ltd: "ltd-financial-accounts" } },
  corporationTax: { title: "Corporation Tax", sections: { ltd: "ltd-corporation-tax" } },
  incomeTax: {
    title: "Income Tax and National Insurance",
    sections: { bst: "bst-draft-tax-calculation", se: "se-income-tax", taxi: "taxi-draft-tax" },
  },
  taxReturnIncome: {
    title: "The tax return: income and expenses",
    sections: { bst: "bst-self-employment-tax-return-short", se: "se-year-end-tax-return", taxi: "taxi-se-short" },
  },
  taxReturnProfit: {
    title: "The tax return: allowances and profit",
    sections: { bst: "bst-self-employment-tax-return-short", se: "se-year-end-tax-return", taxi: "taxi-se-short" },
  },
  fullReturnExpenses: { title: "The full tax return: income and expenses", sections: { se: "se-year-end-tax-return" } },
  fullReturnProfit: { title: "The full tax return: allowances and profit", sections: { se: "se-year-end-tax-return" } },
};

function kindOf(name) {
  if (!KINDS[name]) throw new Error(`ladder-pages.js has no entry for the picture "${name}"`);
  return KINDS[name];
}

// The sheets with a tab for each month, in the month table's order.
const MONTHLY = ["sales", "purchases", "bankReceipts", "bankPayments", "cashReceipts", "cashPayments", "payroll"];

// Where the manifest joins a label to the one below it on the sheet, or the sheet carries its words on two rows, the label alone.
const RUN_ON_HEADINGS = {
  "Employees National Insurance Date Wages paid One Click to repeat previous month": "Employees National Insurance",
  "Employees National Insurance Date Wages paid One Click to repeat previous month Enter Y": "Employees National Insurance",
  "Employers National Insurance Month 1": "Employers National Insurance",
  "Mileage expenses Supplier Name": "Supplier Name",
  "First line of your business address - unless you work": "First line of your business address",
  "Net profit - if your business income is more than your": "Net profit",
};
// The heading over a pair of bank or cash columns, which the manifest puts before the column's own.
const OVER_HEADING = /^(CURRENT ACCOUNT STATEMENT|CASH) (RECEIPTS|PAYMENTS) (?=[A-Z][a-z])/;
/** A cell's label on the sheet. */
export const headingOf = (one) => (RUN_ON_HEADINGS[one.heading] ?? one.heading).replace(OVER_HEADING, "").replace(/^< /, "");

/** The step's manifest. A step without one fails the build. */
export function readManifest(guidesDir, step) {
  const path = join(guidesDir, "ladder", step, MANIFEST);
  if (!existsSync(path)) throw new Error(`guides/ladder/${step} has no ${MANIFEST}, so step ${step.toUpperCase()} has no walkthrough`);
  return JSON.parse(readFileSync(path, "utf8"));
}

/**
 * The workbook, sheet name without its month, and cell of each monthly total the step's pictures show.
 * @param {{pictures: object[]}} manifest
 * @returns {{name: string, title: string, workbook: string, prefix: string, cell: string, shown: Object<string, number>}[]} -
 *   shown is the total in the manifest for each month tab it pictures
 */
export function monthlyTotals(manifest) {
  return MONTHLY.flatMap((name) => {
    const pictured = manifest.pictures.filter((picture) => picture.name === name && picture.totals.length);
    if (!pictured.length) return [];
    const [first] = pictured[0].totals;
    const shown = {};
    for (const picture of pictured) {
      const total = picture.totals.find((one) => one.cell === first.cell && one.sheet === picture.sheet);
      shown[picture.sheet.slice(-3)] = total.value;
    }
    return [{ name, title: kindOf(name).title, workbook: pictured[0].workbook, prefix: first.sheet.slice(0, -3), cell: first.cell, shown }];
  });
}

/** The month tabs of a book's year, as the workbook names them, with the year of each. */
export function monthTabs(book) {
  const start = new Date(book.documentInfo.periodCoveredStart);
  return Array.from({ length: 12 }, (_, index) => {
    const month = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + index, 1));
    return { tab: MONTHS[month.getUTCMonth()].slice(0, 3), month: month.toISOString().slice(0, 7) };
  });
}

const monthName = (month) => `${MONTHS[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;

// The kind of an entry the month table names, and the manual section that covers it.
const UNUSUAL_SECTIONS = {
  assetBought: { bst: "bst-fixed-assets-purchases-entry", se: "se-fixed-asset-additions", ltd: "ltd-fixed-asset-additions" },
  assetSold: { se: "se-asset-sales", ltd: "ltd-fixed-asset-disposals" },
  vat: { se: "se-vat-filing", ltd: "ltd-filing-vat" },
  corporationTax: { ltd: "ltd-corporation-tax" },
  mileage: { bst: "bst-purchases-mileage-allowances", se: "se-mileage-line" },
  payroll: { se: "se-payroll-run", ltd: "ltd-payroll" },
  purchase: { bst: "bst-purchases-entry", se: "se-purchases-entry", ltd: "ltd-purchases", taxi: "taxi-purchases-entry" },
};

function unusualKind(line) {
  if (line.sourceJournalID === "payroll") return "payroll";
  if (line["diya-gl:assetID"]) return line.sourceJournalID === "sales" ? "assetSold" : "assetBought";
  if (line.measurableUnitOfMeasure === "miles") return "mileage";
  if (line.sourceJournalID === "bank" && line.lineItemComment.startsWith("VAT")) return "vat";
  if (line.sourceJournalID === "bank" && line.lineItemComment.startsWith("Corporation Tax")) return "corporationTax";
  if (line.sourceJournalID === "purchases") return "purchase";
  throw new Error(`${line.entryNumber} is outside the routine and ladder-pages.js names no manual section for it`);
}

const ROUTINE_MONTHS = 4;

/**
 * The entries of the months between the two focus months that are not part of
 * the routine: a line whose like falls in fewer than four months of the year,
 * and an employee's first pay when it is not the year's first month.
 * @param {object[]} lines - the book's lines
 * @param {string[]} between - the months, YYYY-MM
 * @returns {{line: object, kind: string}[]}
 */
export function unusualEntries(lines, between) {
  const likeOf = (line) =>
    [
      line.sourceJournalID,
      line.accountMainID,
      line.debitCreditCode,
      line["diya-gl:bankAccountID"],
      line.lineItemComment.replace(/\d{4}-\d{2}-\d{2}|\d{4}-\d{2}/g, ""),
    ].join("|");
  const monthsOf = new Map();
  const firstPay = new Map();
  for (const line of lines) {
    const like = likeOf(line);
    if (!monthsOf.has(like)) monthsOf.set(like, new Set());
    monthsOf.get(like).add(line.postingDate.slice(0, 7));
    const employee = line["diya-gl:employeeID"];
    if (line.sourceJournalID === "payroll" && !(firstPay.get(employee)?.postingDate <= line.postingDate)) firstPay.set(employee, line);
  }
  return lines
    .filter((line) => between.includes(line.postingDate.slice(0, 7)))
    .filter((line) =>
      line.sourceJournalID === "payroll"
        ? firstPay.get(line["diya-gl:employeeID"]) === line
        : monthsOf.get(likeOf(line)).size < ROUTINE_MONTHS,
    )
    .map((line) => ({ line, kind: unusualKind(line) }));
}

// The step's README.

const LINK = /https?:\/\/[^\s)]*[^\s).,]/g;

// A line of the README as HTML: its addresses as links and its dates in words.
function inline(text) {
  let html = "";
  let at = 0;
  const words = (part) => escapeHtml(part.replace(ISO_DATE, longDate).replace(/`/g, ""));
  for (const match of text.matchAll(LINK)) {
    const { hostname, pathname } = new URL(match[0]);
    const site = hostname === "www.gov.uk" ? "GOV.UK" : hostname.replace(/^www\./, "");
    const page = pathname.split("/").filter(Boolean).at(-1)?.replace(/-+/g, " ").trim();
    html += `${words(text.slice(at, match.index))}<a href="${escapeHtml(match[0])}">${escapeHtml(page && !/^\d+$/.test(page) ? `${site}, ${page}` : site)}</a>`;
    at = match.index + match[0].length;
  }
  return html + words(text.slice(at));
}

function markdownTable(rows, caption) {
  const cells = rows.map((row) =>
    row
      .slice(1, -1)
      .split("|")
      .map((cell) => cell.trim()),
  );
  const right = cells[1].map((rule) => rule.endsWith(":"));
  const cell = (tag, text, column) => `<${tag}${right[column] ? ' style="text-align: right"' : ""}>${inline(text)}</${tag}>`;
  const row = (tag, all) => `<tr>${all.map((text, column) => cell(tag, text, column)).join("")}</tr>`;
  const head = cells[0].map((text, column) => cell("th", text, column).replace("<th", '<th scope="col"')).join("");
  return `<div class="table-scroll" role="region" aria-label="${escapeHtml(caption)}" tabindex="0"><table>
<thead><tr>${head}</tr></thead>
<tbody>
${cells
  .slice(2)
  .map((all) => row("td", all))
  .join("\n")}
</tbody></table></div>`;
}

function blocksToHtml(blocks, caption) {
  return blocks
    .map((block) => {
      const rows = block.split("\n");
      if (block.startsWith("|")) return markdownTable(rows, caption);
      if (block.startsWith("- ")) return `<ul>${rows.map((row) => `<li>${inline(row.slice(2))}</li>`).join("")}</ul>`;
      return `<p>${inline(rows.join(" "))}</p>`;
    })
    .join("\n");
}

// A sentence for a person with the source repository or an AI assistant open.
const isForTools = (sentence) => /`|The book's checks/.test(sentence) && !/^\|/.test(sentence);
const forReaders = (block) =>
  /^(\||- )/.test(block)
    ? block
    : block
        .split(/(?<=\.) (?=[A-Z])/)
        .filter((sentence) => !isForTools(sentence))
        .join(" ");

/**
 * The step's README in parts: its story, what it says of the ladder's year, and each section's blocks.
 * @param {string} markdown
 */
export function readmeParts(markdown) {
  const [lead, ...rest] = markdown.split(/^## /m);
  const blocksOf = (text) =>
    text
      .split(/\n\s*\n/)
      .map((block) => block.trim())
      .filter((block) => block && !/^(<!--|# |```)/.test(block));
  const sections = new Map(
    rest.map((text) => {
      const [title] = text.split("\n", 1);
      const blocks = blocksOf(text.slice(title.length)).filter((block) => !/^(Write the workbook|Each return is filed)/.test(block));
      return [title, blocks.map(forReaders).filter(Boolean)];
    }),
  );
  const story = blocksOf(lead).map((block) => block.replace(/^(The (?:business|company) and every name in it are made up):.*$/s, "$1."));
  const isYearNote = (block) => block.startsWith("Every step covers the same");
  return { story: story.filter((block) => !isYearNote(block)), yearNote: story.find(isYearNote) ?? null, sections };
}

// The pictures.

const columnNumber = (letters) => [...letters].reduce((total, letter) => total * 26 + letter.charCodeAt(0) - 64, 0);
const isWithin = (ranges, value, numberOf) =>
  ranges.split(",").some((range) => {
    const [first, last = first] = range.split(":").map(numberOf);
    return value >= first && value <= last;
  });

const showsCell = (picture, sheet, cell) => {
  const [, column, row] = cell.match(/^([A-Z]+)(\d+)$/);
  return (
    sheet === picture.sheet &&
    isWithin(picture.cells.columns, columnNumber(column), columnNumber) &&
    isWithin(picture.cells.rows, Number(row), Number)
  );
};

/** What a picture shows, in words: its sheet, the cells typed and the totals in view. */
export function pictureText(picture) {
  const typed = picture.entries.map((entry) => `${entry.cell} ${headingOf(entry)}: ${entry.shown ?? entry.typed}`);
  const totals = picture.totals
    .filter((total) => showsCell(picture, total.sheet, total.cell))
    .map((total) => `${total.cell} ${headingOf(total)}: ${amount(total.shown ?? total.value)}`);
  const cells = [...typed, ...totals].join("; ");
  return `The ${picture.sheet} sheet of ${picture.workbook}${cells ? `. ${cells}` : ""}.`;
}

// The pictures are taken at twice the size of the sheet, so each is laid out at half its width.
function figure(step, picture, first) {
  const src = `${step}/${picture.file}`;
  return `<a class="ladder-picture" href="${src}"><img src="${src}" width="${picture.width}" height="${picture.height}" style="width: ${picture.width / 2}px" alt="${escapeHtml(pictureText(picture))}"${first ? "" : ' loading="lazy"'} /></a>`;
}

const totalText = (picture, total) => {
  const where = total.sheet === picture.sheet ? total.cell : `${total.sheet} ${total.cell}`;
  const shown = total.shown === undefined ? "" : `, which the sheet shows as ${amount(total.shown)}`;
  return `${escapeHtml(headingOf(total))} (<span class="nobr">${escapeHtml(where)}</span>), ${amount(total.value)}${shown}`;
};

function totalsTable(picture) {
  return `<div class="table-scroll" role="region" aria-label="Figures on ${escapeHtml(picture.sheet)}, ${escapeHtml(kindOf(picture.name).title)}" tabindex="0"><table>
<thead><tr><th scope="col">Figure</th><th scope="col">Cell</th><th scope="col" style="text-align: right">Amount</th></tr></thead>
<tbody>
${picture.totals
  .map((total) => {
    const shown = total.shown === undefined ? "" : ` (the sheet shows ${amount(total.shown)})`;
    const sheet = total.sheet === picture.sheet ? "" : `${escapeHtml(total.sheet)} `;
    return `<tr><td>${escapeHtml(headingOf(total))}</td><td>${sheet}${total.cell}</td><td style="text-align: right">${amount(total.value)}${shown}</td></tr>`;
  })
  .join("\n")}
</tbody></table></div>`;
}

const WHO = /Customer Name|Supplier|Source of Funds|Employee Name|Asset Description/;
const WHAT = /^(Sales|Purchase) Description|^Deposit|^Cheque|^Optional cash|^Reason/;
const REFERENCE = /Invoice|[Rr]eference/;

// What a step enters, in a line: who and what.
function stepTitle(picture) {
  const find = (pattern) => picture.entries.find((entry) => pattern.test(entry.heading))?.typed;
  const named = [find(WHO), find(WHAT) ?? find(REFERENCE)].filter(Boolean);
  return named.length ? named.join(": ") : kindOf(picture.name).title;
}

function stepItem(step, picture, number, alone, first) {
  const typed = picture.entries
    .map((entry) => `<div><dt><strong>${entry.cell}</strong> ${escapeHtml(headingOf(entry))}</dt><dd>${escapeHtml(entry.typed)}</dd></div>`)
    .join("");
  const totals = picture.totals.length ? `\n<p>Changes: ${picture.totals.map((total) => totalText(picture, total)).join("; ")}.</p>` : "";
  const title = alone ? "" : `<p><strong>${escapeHtml(stepTitle(picture))}</strong></p>\n`;
  return `<li id="step-${number}">${title}<dl class="ladder-typed">${typed}</dl>${totals}
${figure(step, picture, first)}</li>`;
}

/**
 * The pictures of one part of the page by sheet, and in each sheet by kind. A
 * sheet stands where the kind with the most pictures of it does, the later of equals, so the
 * opening balance typed on a month's bank sheet is under the month's bank entries.
 */
export function picturesBySheet(pictures) {
  const sheets = new Map();
  pictures.forEach((picture, at) => {
    const key = `${picture.workbook}!${picture.sheet}`;
    if (!sheets.has(key)) sheets.set(key, { workbook: picture.workbook, sheet: picture.sheet, kinds: new Map() });
    const { kinds } = sheets.get(key);
    if (!kinds.has(picture.name)) kinds.set(picture.name, { name: picture.name, at, pictures: [] });
    kinds.get(picture.name).pictures.push(picture);
  });
  const placeOf = ({ kinds }) =>
    [...kinds.values()].reduce((most, kind) => (kind.pictures.length >= most.pictures.length ? kind : most)).at;
  return [...sheets.values()].sort((a, b) => placeOf(a) - placeOf(b)).map((one) => ({ ...one, kinds: [...one.kinds.values()] }));
}

// One title for the kinds of picture on one sheet: the sales', the account's, or the words before the colon when they share them.
function sheetTitle(names) {
  if (names.includes("sales")) return kindOf("sales").title;
  if (names.length > 1 && names.includes("bankReceipts")) return "The bank account";
  if (names.length > 1 && names.includes("cashReceipts")) return "The cash in the till";
  const titles = names.map((name) => kindOf(name).title);
  const [first, ...rest] = [...new Set(titles)];
  const shared = first.split(": ")[0];
  if (rest.length && titles.every((title) => title.startsWith(`${shared}: `))) return shared;
  return [first, ...rest.map((title) => title.charAt(0).toLowerCase() + title.slice(1))].join(", ");
}

// A manual section's title, or its chapter's where the title alone does not say which section it is.
function sectionName(sections, section) {
  if (section.title !== "Data Entry") return section.title;
  return sections.slice(0, sections.indexOf(section)).findLast((one) => one.level < section.level).title;
}

/**
 * A step's walkthrough.
 * @param {object} step - one entry of help-page.js readLadder()
 * @param {object} inputs
 * @param {object[]} inputs.ladder - every step
 * @param {{pictures: object[], package: string}} inputs.manifest
 * @param {string} inputs.readme - the step's README.md
 * @param {object} inputs.book - its book.toml
 * @param {object[]} inputs.lines - its lines.jsonl
 * @param {Object<string, Object<string, number>>} inputs.months - each monthly kind's total on each month tab, from the written workbook
 * @param {{info: object, manual: object}[]} inputs.manuals
 * @param {object[]} inputs.videos
 * @returns {string}
 */
export function ladderPage(step, { ladder, manifest, readme, book, lines, months, manuals, videos }) {
  const id = step.step.toLowerCase();
  const { product } = step.info;
  const { manual } = manuals.find((entry) => entry.info.product === product);
  const isSingleFile = manifest.package.endsWith(".xlsx");
  const manualLink = (anchor) => {
    const section = manual.sections.find((one) => one.anchor === anchor);
    if (!section) throw new Error(`ladder-pages.js names ${anchor}, which is no section of ${product}.html`);
    return `<a href="../${product}.html#${anchor}">${escapeHtml(sectionName(manual.sections, section))}</a>`;
  };
  const sectionOf = (kind, sections) => {
    if (!sections[product]) throw new Error(`ladder-pages.js names no ${product} manual section for ${kind}`);
    return sections[product];
  };

  let number = 0;
  let pictured = 0;
  const contents = [];
  const sheetsOf = (period) => picturesBySheet(manifest.pictures.filter((picture) => picture.period === period));
  const sheetHeading = ({ sheet, workbook, kinds }) => ({
    title: sheetTitle(kinds.map((kind) => kind.name)),
    where: isSingleFile ? `the ${sheet} sheet` : `the ${sheet} sheet of ${workbook}`,
  });
  const part = (period) => {
    const links = [];
    const html = sheetsOf(period).map((one) => {
      const { title, where } = sheetHeading(one);
      const anchor = `${slug(period)}-${isSingleFile ? "" : `${slug(one.workbook)}-`}${slug(one.sheet)}`;
      links.push(`<li><a href="#${anchor}">${escapeHtml(title)}</a></li>`);
      const kinds = one.kinds.map((kind) => {
        const typed = kind.pictures.filter((picture) => picture.entries.length);
        const read = kind.pictures.filter((picture) => !picture.entries.length);
        const start = number + 1;
        const items = typed.map((picture) => stepItem(id, picture, ++number, kind.pictures.length === 1, ++pictured === 1));
        const heading = one.kinds.length > 1 ? `<h4>${escapeHtml(kindOf(kind.name).title)}</h4>\n` : "";
        const list = items.length ? `<ol class="ladder-steps" start="${start}">\n${items.join("\n")}\n</ol>` : "";
        const shown = read
          .map((picture) => {
            const image = figure(id, picture, ++pictured === 1);
            const folded = `<details class="ladder-sheet"><summary>Picture: ${escapeHtml(kindOf(kind.name).title)}</summary>\n${image}\n</details>`;
            return `${totalsTable(picture)}\n${period === "results" ? folded : image}`;
          })
          .join("\n");
        const worksOut = read.length ? "The sheet works these figures out. " : "";
        return `${heading}<p>${worksOut}In the manual: ${manualLink(sectionOf(kind.name, kindOf(kind.name).sections))}.</p>
${[list, shown].filter(Boolean).join("\n")}`;
      });
      const heading = `${escapeHtml(title)}: ${escapeHtml(where)}`;
      if (period === "results") return `<h3 id="${anchor}">${heading}</h3>\n${kinds.join("\n")}`;
      // The id is on what the summary folds, because a browser opens the details that hold the target of a link.
      return `<details class="ladder-sheet"><summary><h3>${heading}</h3></summary>
<div id="${anchor}" class="ladder-entries">
${kinds.join("\n")}
</div></details>`;
    });
    return { html: html.join("\n"), links };
  };
  const section = (anchor, title, html, links = []) => {
    contents.push(`<li><a href="#${anchor}">${escapeHtml(title)}</a>${links.length ? `<ul>${links.join("")}</ul>` : ""}</li>`);
    return `<section id="${anchor}" aria-labelledby="${anchor}-title">
<h2 id="${anchor}-title">${escapeHtml(title)}</h2>
${html}
</section>`;
  };

  const { story, yearNote, sections } = readmeParts(readme);
  const tabs = monthTabs(book);
  const [firstMonth, lastMonth] = [tabs[0].month, tabs.at(-1).month];
  const opening = [...sections].find(([title]) => title.startsWith("The opening position"));
  const before = ladder[ladder.indexOf(step) - 1];
  const openingHtml =
    opening &&
    `${opening[0].includes("closing figures") ? `<p>These are the closing figures of <a href="${before.step.toLowerCase()}.html">step ${before.step}</a>.</p>\n` : ""}${blocksToHtml(opening[1], "The opening position")}`;
  const factTitles = [
    "What the year holds",
    "Payroll",
    "Fixed assets",
    "Benefits in kind",
    "The director's loan account",
    "Accruals and prepayments",
    "Mileage or actual costs",
  ].filter((title) => sections.has(title));

  const parts = [];
  if (opening) parts.push(section("opening", "The opening position", openingHtml));
  if (factTitles.length)
    parts.push(
      section(
        "year",
        "The year in brief",
        factTitles.map((title) => `<h3>${escapeHtml(title)}</h3>\n${blocksToHtml(sections.get(title), title)}`).join("\n"),
      ),
    );
  const first = part("first");
  parts.push(section("first-month", `${monthName(firstMonth)}, entry by entry`, first.html, first.links));

  const totals = monthlyTotals(manifest);
  const unusual = unusualEntries(
    lines,
    tabs.slice(1, -1).map((one) => one.month),
  );
  const monthRows = tabs.map(({ tab, month }) => {
    const figures = totals.map((total) => `<td style="text-align: right">${amount(months[total.name][tab])}</td>`).join("");
    const focus = month === firstMonth ? "first-month" : month === lastMonth ? "year-end" : null;
    const name = focus ? `<a href="#${focus}">${monthName(month)}</a>` : monthName(month);
    return `<tr><th scope="row">${name}</th>${figures}</tr>`;
  });
  const differing = unusual.map(({ line, kind }) => {
    const words = `${longDate(line.postingDate)}: ${line.detailComment}, ${line.lineItemComment}, ${amount(line.amount)}`;
    return `<li>${escapeHtml(words.replace(ISO_DATE, longDate))}. In the manual: ${manualLink(sectionOf(kind, UNUSUAL_SECTIONS[kind]))}.</li>`;
  });
  const weekNote =
    product === "taxi"
      ? " A month tab of this workbook holds whole weeks, so a sale in a month's last days can be on the next month's tab."
      : "";
  parts.push(
    section(
      "months",
      "The year, month by month",
      `<p>The months between repeat the routine of ${monthName(firstMonth).split(" ")[0]}. The table gives the total of each month's sheets.${weekNote}</p>
<div class="table-scroll" role="region" aria-label="The year, month by month" tabindex="0"><table class="ladder-months">
<thead><tr><th scope="col">Month</th>${totals.map((total) => `<th scope="col" style="text-align: right">${escapeHtml(total.name === "payroll" ? "Gross wages" : total.title)}</th>`).join("")}</tr></thead>
<tbody>
${monthRows.join("\n")}
</tbody></table></div>
<h3 id="entries-that-differ">Entries that differ from the routine</h3>
<ul>
${differing.join("\n")}
</ul>`,
    ),
  );
  const yearEnd = part("yearEnd");
  parts.push(section("year-end", `${monthName(lastMonth)} and the year end`, yearEnd.html, yearEnd.links));

  const results = part("results");
  const returns = sections.get("VAT returns");
  parts.push(
    section(
      "result",
      "The result",
      `${blocksToHtml(sections.get("Expected figures"), "The step's figures")}
${returns ? `<h3 id="vat-returns">The VAT returns</h3>\n${blocksToHtml(returns, "The VAT returns")}\n` : ""}${results.html}`,
      [...(returns ? ['<li><a href="#vat-returns">The VAT returns</a></li>'] : []), ...results.links],
    ),
  );
  parts.push(section("filing", "How it is filed", filing({ step, returns, manualLink, videos })));

  const at = ladder.indexOf(step);
  const beside = [
    before && `<a href="${before.step.toLowerCase()}.html">Step ${before.step}: ${escapeHtml(capital(before.title))}</a>`,
    ladder[at + 1] &&
      `<a href="${ladder[at + 1].step.toLowerCase()}.html">Step ${ladder[at + 1].step}: ${escapeHtml(capital(ladder[at + 1].title))}</a>`,
  ].filter(Boolean);
  const year =
    yearNote ??
    `Every step of the ladder covers the same year.${before ? "" : ` Step ${ladder[1].step} opens on this step's closing figures.`}`;
  const title = `${step.business}, step ${step.step}: ${capital(step.title)}`;
  return guidesPage({
    title: `${title} - worked example - DIY Accounting Spreadsheets`,
    description: `A worked example, entry by entry, on the ${step.info.name} spreadsheet: ${step.adds}. Each entry has its cell, its value and a picture of the sheet.`,
    pageUrl: `${HELP_URL}${walkthroughPage(step)}`,
    trail: [
      { name: "Help", href: `../${HELP_PAGE}`, url: HELP_URL },
      { name: "The cheese shop ladder", href: `../${HELP_PAGE}#ladder`, url: `${HELP_URL}#ladder` },
      { name: `Step ${step.step}`, url: `${HELP_URL}${walkthroughPage(step)}` },
    ],
    up: "../../",
    source: "app/bin/build-ladder-pages.js through app/lib/ladder-pages.js: edit the step's README source, its pictures or its book",
    scripts: ["ladder-sheets.js"],
    main: `
      <article class="manual ladder-walkthrough">
<h1>${escapeHtml(title)}</h1>
<p class="manual-links"><a href="../${exampleWorkbookUrl(step.key)}">Download the filled workbook</a> &middot; <a href="${diyaGlBookUrl(step.page, step.key)}">Open the DIYA-GL book on diya-gl.co.uk</a> &middot; <a href="../${product}.html">The ${escapeHtml(step.info.name)} manual</a> &middot; <a href="../${downloadUrl(step.info.catalogueId)}">Blank ${escapeHtml(step.info.name)} package</a></p>
${blocksToHtml(story, title)}
<p>${inline(year)}</p>
<p>Follow the entries in the filled workbook, or type them into a blank package. The pictures are of the filled workbook, so each total counts every entry of the year. Amounts are in pounds. Open a sheet to see its entries, and select a picture to see it full size.</p>
<nav class="ladder-contents" aria-label="Contents of this page"><ul>
${contents.join("\n")}
</ul></nav>
${parts.join("\n")}
<nav class="chapter-links" aria-label="Other steps">${beside.join("")}</nav>
      </article>`,
  });
}

// How the step's returns are filed, with Submit's guide and the video for each one Submit files.
function filing({ step, returns, manualLink, videos }) {
  const { product, name } = step.info;
  const submit = (path, text) =>
    `<a href="${escapeHtml(submitStepUrl({ medium: "guide", campaign: `ladder-${step.step.toLowerCase()}`, path }))}">${text}</a>`;
  const video = (id) => {
    const found = videos.find((one) => one.id === id);
    if (!found) throw new Error(`help-videos.json has no video ${id}, which the ${step.step} walkthrough links`);
    return `<a href="${watchUrl(found.id)}">${escapeHtml(found.title)}</a>`;
  };
  const paragraphs = [];
  if (returns)
    paragraphs.push(
      `<h3>The VAT returns</h3>
<p>DIY Accounting Submit reads the nine boxes from the workbooks and files each return with HMRC. Submit's guide: ${submit("vat-return-from-a-spreadsheet.html", "File a VAT return from a spreadsheet")}. The video: ${video(product === "ltd" ? "vat-from-excel-company" : "vat-from-excel-self-employed")}. In the manual: ${manualLink(product === "ltd" ? "ltd-filing-vat" : "se-vat-filing")}.</p>`,
    );
  if (product === "ltd")
    paragraphs.push(
      `<h3>The accounts</h3>
<p>Submit files the accounts with Companies House. Submit's guide: ${submit("small-company-accounts.html", "File small company accounts")}. The video: ${video("accounts-and-tax-from-excel-company")}. In the manual: ${manualLink("ltd-filing-accounts")}.</p>
<h3>The Company Tax Return</h3>
<p>Submit files the CT600 with HMRC, with the accounts and the tax computation. Submit's guide: ${submit("hmrc-company-tax-return-service-closed.html", "File a Company Tax Return")}. The same video shows it. In the manual: ${manualLink("ltd-filing-company-tax-return")}.</p>`,
    );
  else {
    const taxReturn = { bst: "bst-self-employment-tax-return-short", se: "se-year-end-tax-return", taxi: "taxi-se-short" }[product];
    const quarterly = { bst: "bst-making-tax-digital", se: "se-making-tax-digital", taxi: "taxi-making-tax-digital" }[product];
    paragraphs.push(
      `<h3>The Self Assessment tax return</h3>
<p>The tax return sheets print each figure beside its box of the self-employment pages. Type them into the return on HMRC's Self Assessment service: neither the workbook nor Submit sends it. In the manual: ${manualLink(taxReturn)}, and for quarterly updates, ${manualLink(quarterly)}. The video: ${video(manualVideo(videos, product).id)}.</p>`,
    );
  }
  paragraphs.push(
    `<p>The filled workbook is marked as a sample, so Submit files nothing live from it. For your records, start with a <a href="../${downloadUrl(step.info.catalogueId)}">blank ${escapeHtml(name)} package</a>, or <a href="${DIYA_GL_URL}/${step.page}">a DIYA-GL book of your own</a>.</p>`,
  );
  return paragraphs.join("\n");
}

/**
 * The walkthroughs as entries of the search index.
 * @param {object[]} ladder - from help-page.js readLadder()
 * @param {(step: object) => string} readmeOf - a step's README.md
 */
export function walkthroughEntries(ladder, readmeOf) {
  return ladder.map((step) => {
    const { story, sections } = readmeParts(readmeOf(step));
    return {
      id: `ladder-${step.step.toLowerCase()}`,
      title: `Worked example ${step.step}: ${capital(step.title)}`,
      description: `${step.business}, entry by entry with pictures of the sheets: ${step.adds}.`,
      product: step.info.name,
      within: "The cheese shop ladder",
      url: `guides/${walkthroughPage(step)}`,
      text: [
        step.adds,
        ...story,
        ...[...sections.keys()].filter((title) => title !== "Filing the accounts and the Company Tax Return"),
      ].join(" "),
    };
  });
}
