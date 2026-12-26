#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// build-diya-gl-spec.js — Build the library reference site: the diya-gl format
// specification page, the schemas it describes and the files it loads. First it
// writes the tables of accounts in the format document, diya-gl-docs.md.
//
// Usage:
//   node app/bin/build-diya-gl-spec.js
//
// Reads:  web/spreadsheets.diyaccounting.co.uk/public/schema/diya-gl-book-v5.schema.json
//         web/spreadsheets.diyaccounting.co.uk/public/schema/diya-gl-lines-v5.schema.json
//         app/lib/account-codes.js and app/lib/diya-gl-cost-kinds.js (the long codes)
//         app/data/hmrc/form-layouts/{bst,taxi,se}.json
//         app/data/hmrc/sa103-mtd-mapping.json
//         app/lib/diya-gl-interchange.js (the zip entries and the format version)
//         app/lib/book-checks.js, run over one example book per product
//         web/spreadsheets.diyaccounting.co.uk/public/reconciliation/*.json
//         web/spreadsheets.diyaccounting.co.uk/public/schema/ (copied beside the page)
//         web/diya-gl.co.uk/public/{diya-gl.css,css/,fonts/,theme.js,icon.svg} (copied beside the page)
// Writes: web/spreadsheets.diyaccounting.co.uk/public/schema/diya-gl-docs.md (between its table markers)
//         target/library/, the folder .github/workflows/publish-library.yml puts on GitHub Pages
//
// The site is served under a path prefix, so every address on the page is
// relative to the page or absolute with its host.
//
// Every table on the page is read from the artefact it describes, so the
// page cannot claim a field, a box or a check the code does not carry. The
// prose sits in this file; the numbers in it are counted from the tables.

import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync, statSync } from "fs";
import { resolve, dirname, join } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData, diyaGlToScenario, extractTaxDataFromBook } from "../lib/diya-gl-loader.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { runBookChecks } from "../lib/book-checks.js";
import { ACCOUNT_CODES, longCodeOf } from "../lib/account-codes.js";
import { COST_KIND_TABLE } from "../lib/diya-gl-cost-kinds.js";
import { PROPERTY_CHARTS } from "../lib/property-accounts.js";
import { submitPlacementHref } from "../lib/submit-step.js";
import { shareTags } from "../lib/share-tags.js";
import { LIBRARY_URL, SPEC_URL } from "../lib/library-site.js";
import { buildLibrarySitemapXml } from "../lib/sitemap-builder.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..", "..");
const PUBLIC_DIR = resolve(ROOT, "web", "spreadsheets.diyaccounting.co.uk", "public");
const DIYA_GL_DIR = resolve(ROOT, "web", "diya-gl.co.uk", "public");
const SCHEMA_DIR = resolve(PUBLIC_DIR, "schema");
const FORMAT_DOCUMENT = join(SCHEMA_DIR, "diya-gl-docs.md");
const RECONCILIATION_DIR = resolve(PUBLIC_DIR, "reconciliation");
const HMRC_DIR = resolve(ROOT, "app", "data", "hmrc");
const EXAMPLES_DIR = resolve(ROOT, "examples");
const OUT_DIR = resolve(ROOT, "target", "library");
// The files of the diya-gl.co.uk site that the page loads.
const PAGE_ASSETS = ["diya-gl.css", "css", "fonts", "theme.js", "icon.svg"];

const CANONICAL_URL = SPEC_URL;
const BREADCRUMBS_JSON_LD = JSON.stringify(
  {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    "itemListElement": [
      { "@type": "ListItem", "position": 1, "name": "DIYA-GL", "item": "https://diya-gl.co.uk/" },
      { "@type": "ListItem", "position": 2, "name": "The DIYA-GL format", "item": CANONICAL_URL },
    ],
  },
  null,
  2,
)
  .split("\n")
  .map((l) => `      ${l}`)
  .join("\n");
const PAGE_TITLE = "The DIYA-GL format - DIYA-GL";
const PAGE_DESCRIPTION =
  "The diya-gl accounting file format: the fields it declares and the XBRL GL 2015 element each one comes from, the SA103S box every computed figure lands in, the check catalogue, the zip layout and the reconciliation evidence.";

// The package name each declared product is calculated under.
const PACKAGE_OF_PRODUCT = { BasicSoleTrader: "bst", TaxiDriver: "taxi", SelfEmployed: "se", Company: "ltd" };
const PRODUCT_NAMES = { bst: "Basic Sole Trader", taxi: "Taxi Driver", se: "Self Employed", ltd: "Limited Company" };
const PRODUCT_ORDER = ["bst", "taxi", "se", "ltd"];

// ── Reading the schemas ─────────────────────────────────────────────────────

// The marker a schema description opens with: the GL element the field is
// taken from, or the diya-gl: extension label for a field the framework has
// no element for.
const ELEMENT_MARKER =
  /^(?:Adapted from\s+)?((?:gl-[a-z]{3}(?::[A-Za-z]+)?)(?:\s*\+\s*gl-[a-z]{3}(?::[A-Za-z]+)?)*|diya-gl: extension)\s*(?:—|--)\s*([\s\S]*)$/;
const ELEMENT_TOKEN = /gl-[a-z]{3}:[A-Za-z]+/;
const EXTENSION = "diya-gl: extension";

// The XBRL GL modules a schema description can name, in the order the page lists them.
const GL_MODULE_NAMES = {
  "gl-cor": "core",
  "gl-bus": "business",
  "gl-muc": "multicurrency",
  "gl-taf": "tax audit file",
  "gl-srcd": "summary reporting",
  "gl-usk": "UK/Saxonic",
};
const NUMBER_WORDS = ["no", "one", "two", "three", "four", "five", "six"];

function resolveRef(schema, node) {
  if (!node || !node.$ref) return node;
  const name = node.$ref.replace("#/$defs/", "");
  return schema.$defs[name];
}

// A field's element and its meaning, read from the description: the leading
// marker where there is one, otherwise the first GL element the description
// names, otherwise the extension label inherited from the table above it.
function elementOf(description, inherited) {
  const marked = ELEMENT_MARKER.exec(description);
  if (marked) return { element: marked[1], meaning: marked[2].trim() };
  const named = ELEMENT_TOKEN.exec(description);
  if (named) return { element: named[0], meaning: description.trim() };
  return { element: inherited || "", meaning: description.trim() };
}

function typeLabel(node) {
  if (node.type === "array") return "array of tables";
  if (node.type === "object") return "table";
  if (node.enum) return `${node.type}, one of ${node.enum.length}`;
  return node.type || "";
}

// Every field the schema declares, depth first, in declaration order.
function fieldsOf(schema, node, path, inherited, rows) {
  const resolved = resolveRef(schema, node);
  const required = resolved.required || [];
  for (const [key, rawChild] of Object.entries(resolved.properties || {})) {
    const child = resolveRef(schema, rawChild);
    const childPath = path ? `${path}.${key}` : key;
    const { element, meaning } = elementOf(child.description || "", inherited);
    rows.push({
      path: childPath,
      type: typeLabel(child),
      required: required.includes(key),
      element,
      meaning,
    });
    const passDown = element === EXTENSION ? EXTENSION : inherited;
    // A section keyed by account code holds one account definition per key;
    // that definition is a table of its own rather than 4,000 repeated rows.
    if (child.type === "object" && child.properties) fieldsOf(schema, child, childPath, passDown, rows);
    if (child.type === "array") {
      const items = resolveRef(schema, child.items);
      if (items && items.properties) fieldsOf(schema, items, `${childPath}[]`, passDown, rows);
    }
  }
  return rows;
}

function loadSchemas() {
  const book = JSON.parse(readFileSync(resolve(SCHEMA_DIR, "diya-gl-book-v5.schema.json"), "utf8"));
  const lines = JSON.parse(readFileSync(resolve(SCHEMA_DIR, "diya-gl-lines-v5.schema.json"), "utf8"));
  return { book, lines };
}

// The three groups the field tables are shown in: the book's document info,
// the book's chart of accounts and its registers, and the transaction lines.
function fieldGroups({ book, lines }) {
  const bookRows = fieldsOf(book, book, "", "", []);
  const documentInfo = bookRows.filter((row) => row.path.startsWith("documentInfo") || row.path.startsWith("entityInformation"));
  const registers = bookRows.filter((row) => !documentInfo.includes(row));
  const accountDefinition = fieldsOf(book, book.$defs.accountDefinition, "", "", []);
  const lineRows = fieldsOf(lines, lines, "", "", []);
  return [
    {
      id: "document-info",
      title: "Document info",
      tables: [
        {
          note: "The two tables at the head of book.toml: what period the file covers, and whose business it is.",
          rows: documentInfo,
        },
      ],
    },
    {
      id: "accounts",
      title: "Accounts and registers",
      tables: [
        {
          note:
            "The chart of accounts, the registers a year-end needs (assets, hire purchase, members, charges) and the tax rates the period " +
            "was calculated at. The rate tables hold HMRC's published figures for the year; the framework has no element for a rate table, " +
            "so those rows name none.",
          rows: registers,
        },
        {
          heading: "One account",
          note: "Each account in a section, keyed by its long code, holds one of these.",
          rows: accountDefinition,
        },
      ],
    },
    {
      id: "lines",
      title: "Transaction lines",
      tables: [
        {
          note:
            "One JSON object per line of lines.jsonl. Four fields are required on every line, and a journal line must also say which side " +
            "it posts.",
          rows: lineRows,
        },
      ],
    },
  ];
}

// ── The accounts ────────────────────────────────────────────────────────────

const CHART_COLUMNS = [
  { chart: "ltd", heading: "Company" },
  { chart: "se", heading: "Self Employed" },
  { chart: "bst", heading: "Basic Sole Trader" },
  { chart: "taxi", heading: "Taxi Driver" },
];
const PROPERTY_CODE = /^(uk|foreign)-property-/;
const NO_ACCOUNT = "—";

function numberedAccounts(isWanted) {
  const numbers = new Set();
  for (const { chart } of CHART_COLUMNS) {
    for (const { account, longCode } of ACCOUNT_CODES[chart]) if (account !== longCode && isWanted(longCode)) numbers.add(account);
  }
  return [...numbers].sort();
}

/**
 * Each old account number with the long code each product gives it. The
 * accounts for property mean the same in the three sole trader products, so
 * they are a table of their own with one long code a number.
 * @returns {{ trade: { headings: string[], rows: string[][] }, property: { headings: string[], rows: string[][] } }}
 */
export function accountCodeTables() {
  const trade = numberedAccounts((longCode) => !PROPERTY_CODE.test(longCode)).map((account) => [
    account,
    ...CHART_COLUMNS.map(({ chart }) => longCodeOf(chart, account) ?? NO_ACCOUNT),
  ]);
  const property = numberedAccounts((longCode) => PROPERTY_CODE.test(longCode)).map((account) => {
    const longCodes = new Set(["se", "bst", "taxi"].map((chart) => longCodeOf(chart, account)));
    if (longCodes.size !== 1) throw new Error(`Property account ${account} has more than one long code: ${[...longCodes].join(", ")}`);
    return [account, ...longCodes];
  });
  return {
    trade: { headings: ["Old number", ...CHART_COLUMNS.map(({ heading }) => heading)], rows: trade },
    property: { headings: ["Old number", "Self Employed, Basic Sole Trader and Taxi Driver"], rows: property },
  };
}

function costKindTable() {
  const columns = PRODUCT_ORDER.map((chart) => CHART_COLUMNS.find((column) => column.chart === chart));
  const cell = (chart, accounts) => accounts.map((account) => `\`${longCodeOf(chart, account) ?? account}\``).join(", ") || NO_ACCOUNT;
  return markdownTable(
    ["Cost kind", ...columns.map(({ heading }) => heading)],
    COST_KIND_TABLE.map(({ costKind, accounts }) => [costKind, ...columns.map(({ chart }) => cell(chart, accounts[chart]))]),
  );
}

function markdownTable(headings, rows) {
  return [headings, headings.map(() => "---"), ...rows].map((cells) => `| ${cells.join(" | ")} |`).join("\n");
}

function between(text, name, content) {
  const start = `<!-- ${name}: written by app/bin/build-diya-gl-spec.js -->`;
  const end = `<!-- end of ${name} -->`;
  const [from, to] = [text.indexOf(start), text.indexOf(end)];
  if (from === -1 || to < from) throw new Error(`The format document has no place for its ${name} table.`);
  return `${text.slice(0, from + start.length)}\n\n${content}\n\n${text.slice(to)}`;
}

/**
 * The format document with its tables of accounts written from the library.
 * @param {string} text - the document as it stands
 * @returns {string}
 */
export function withAccountTables(text) {
  const { trade, property } = accountCodeTables();
  const inCode = (rows) => rows.map((cells) => cells.map((cell) => (cell === NO_ACCOUNT ? cell : `\`${cell}\``)));
  const accounts = [
    markdownTable(trade.headings, inCode(trade.rows)),
    "The accounts for income from property:",
    markdownTable(property.headings, inCode(property.rows)),
  ].join("\n\n");
  return between(between(text, "account codes", accounts), "cost kinds", costKindTable());
}

// ── The SA103S boxes ────────────────────────────────────────────────────────

// What a product does with a box: read a workbook cell, work it out from the
// profit and loss account, or leave it blank.
function boxTreatment(box) {
  if (box.cell) return "figure";
  if (box.derived || box.rule) return "derived";
  return "blank";
}

function sa103sBoxes() {
  const layouts = {};
  for (const product of ["bst", "taxi", "se"]) {
    layouts[product] = JSON.parse(readFileSync(resolve(HMRC_DIR, "form-layouts", `${product}.json`), "utf8"));
  }
  const mapping = JSON.parse(readFileSync(resolve(HMRC_DIR, "sa103-mtd-mapping.json"), "utf8"));
  const apiField = new Map();
  for (const entry of mapping.boxes) if (entry.form === "SA103S" && entry.field) apiField.set(entry.box, entry.field);

  const rows = new Map();
  for (const [product, layout] of Object.entries(layouts)) {
    const form = layout.forms.sa103s;
    for (const section of form.sections) {
      for (const box of section.boxes) {
        if (!rows.has(box.box)) {
          rows.set(box.box, { box: box.box, heading: section.heading, label: box.label, products: {}, field: apiField.get(box.box) || "" });
        }
        rows.get(box.box).products[product] = boxTreatment(box);
      }
    }
  }
  const year = layouts.bst.forms.sa103s.year;
  return { rows: [...rows.values()], year, source: mapping.source };
}

// ── The check catalogue ─────────────────────────────────────────────────────

// What each check reads, in the page's own words. A check the code runs and
// this table has no line for stops the build, so the catalogue cannot fall
// behind the engine.
const CHECK_DESCRIPTIONS = {
  "book-sale-or-purchase-side":
    "No sale is entered as a debit and no purchase as a credit, unless it is a credit note. Such an entry counts as a sale or a purchase until a person says that it is a refund.",
  "book-dates-in-period": "Every entry is dated inside the accounting period the book declares.",
  "book-accounts-in-chart": "Every entry reaches an account the book's chart of accounts declares.",
  "book-amounts-whole-pence": "Every amount is a whole number of pence.",
  "book-bank-account-has-workbook": "Every bank entry is on an account the package keeps a workbook for.",
  "book-bank-code-analysed": "Every bank entry is coded to a column its workbook analyses.",
  "book-asset-without-purchase": "Every asset on the register that is dated in the year has its purchase in the book.",
  "book-car-vat-taken-back": "No VAT is taken back on a car, unless the business can show that it may.",
  "book-bought-asset-register": "The fixed asset register describes every asset bought, so a car claims as a car.",
  "book-bank-line-has-side": "Every bank entry says whether it is a receipt or a payment.",
  "book-payslip-names-employee": "Every payslip names someone the book employs.",
  "book-fixed-asset-rows-fit": "Every asset, disposal and hire purchase agreement has a row on the fixed asset schedule.",
  "book-ltd-bank-line-has-side": "Every bank entry says whether it is a receipt or a payment.",
  "book-ltd-bank-code-analysed":
    "Every bank entry is coded to a column its workbook analyses. A refund (DR paid out, CR received) lands in the opposite block as a negative entry under its own code.",
  "book-ltd-straddling-line-has-vat-period": "Every sale and purchase dated outside the period names the VAT return period it belongs to.",
  "book-ltd-payroll-line-names-employee": "Every payroll entry names someone on the payroll.",
  "book-ltd-fixed-asset-rows-fit-schedule": "Every asset, disposal and hire purchase agreement has a row on the fixed asset schedule.",
  "book-vat-threshold":
    "Turnover for the year against the VAT registration threshold for that year. A book that says it is VAT registered passes, its turnover stated net of VAT.",
  "book-duplicate-entries": "No two entries share the same journal, date, amount and detail without being each other's two sides.",
  "book-empty-detail": "Every entry names who or what it was with.",
  "book-missing-document-reference": "Every sale names its invoice or receipt.",
  "book-vat-flat-rate-percent": "A book on the VAT Flat Rate Scheme states its flat rate percentage (VAT Notice 733).",
  "book-summary-lines":
    "Every sale and purchase is its own line: a line marked diya-gl:summary is a total, such as a VAT quarter's UK sales entered as one figure, and HMRC asks for a record of each supply.",
  "book-negative-amount": "Every sale and purchase amount is zero or more.",
  "book-empty-month": "Every month between the first and last entry has at least one entry.",
  "book-cash-never-overdrawn": "The cash book closes every month at zero or more.",
  "book-bank-overdrawn": "The bank book closes every month at zero or more.",
  "book-employee-paid-every-month": "Every employee is paid in each month between their first and last payslip.",
  "book-partnership-drawings-name-partner": "Every drawings or capital line of a partnership or LLP names the partner it belongs to.",
  "book-partnership-two-partners": "A partnership or LLP has two or more partners on every day of the period.",
  "book-partnership-shares-total-100": "The profit shares of the partners present on each day total 100.",
  "book-llp-designated-members": "An LLP has two or more designated members (LLP Act 2000 s8).",
  "book-llp-accrual-basis": "An LLP keeps its books on the accruals basis (ITTOIA 2005 s25B).",
  "book-partner-has-utr": "Every partner of a partnership or LLP has a Unique Taxpayer Reference.",
  "book-sa800-tax-year-known": "The SA800 box map carries the tax year a partnership's period ends in.",
  "book-taxi-fare-miles": "Every fare day that carries miles elsewhere carries its own.",
  "book-taxi-vehicle-register": "Every vehicle bought is on the fixed asset register.",
  "book-taxi-miles-band": "Business miles stay inside the higher-rate mileage band.",
  "book-ltd-transfer-has-counter-leg": "Every transfer between the company's own accounts appears on both of them.",
  "book-ltd-dividend-within-distributable-profits": "Dividends declared against the retained profits available to pay them.",
  "book-ltd-cis-on-subcontractor-line": "Every CIS deduction sits on a sub-contractor purchase.",
  "book-journal-balances": "Every journal entry has debits equal to credits.",
  "book-journal-has-reason": "Every journal line gives a reason.",
  "book-journal-account-takes-journals":
    "Every in-year journal line posts to an account that takes journals, not one a register gives its figure.",
  "book-journal-reverse-date": "Every journal entry marked to reverse names one reversal date, after the entry's own date.",
  "book-journal-reversal-written": "Every journal entry marked to reverse on a day inside the book's period has its reversal.",
  "book-posting-status-counted": "Every entry is posted; a proposed or cancelled entry is left out of every total.",
  "book-currency-not-gbp": "Every entry is in pounds sterling; another currency is added into the totals as pounds.",
  "book-original-amount-translates": "Every amount in another currency is its original amount times its exchange rate, to the penny.",
  "book-exchange-rate-has-source": "Every exchange rate names the source it was taken from.",
  "book-stock-selling-price-without-count": "A closing stock selling price comes with the closing count or value it tests.",
  "book-paye-paid-as-due": "Each tax month's PAYE is paid to HMRC by the 22nd of the month the tax month ends in.",
  "book-revision-left-open":
    "No filed accounts period stays open for revision: correcting lines that name a filing are followed by the revised accounts recorded against it.",
  "book-history-sequence": "The book's history counts its events 1, 2, 3 with no gap or repeat, each made no earlier than the one before.",
  "book-property-tag-on-trade-code":
    "A book that keeps a landlord's rents: every account that feeds a property return is a property account, so no line is in the trade's profit as well.",
  "book-property-field-missing": "A book that keeps a landlord's rents: every property entry is on an account that names its HMRC field.",
  "book-property-on-other-side":
    "A book that keeps a landlord's rents: every property entry names a property where its account is, in the UK or abroad.",
  "book-property-ref-missing":
    "A book that keeps a landlord's rents: every foreign property entry names its property with diya-gl:propertyRef.",
  "book-one-total-of-expenses":
    "A book that sends its self-employment expenses to HMRC as one total has a turnover for the year under the VAT registration threshold.",
  "book-large-unapproved":
    "With an approval threshold set, every journal entry whose debits reach it, and every bank payment that reaches it, carries an approval.",
  "book-employee-identity-for-rti":
    "Every employee whose payroll entry names its tax month or tax week has a National Insurance number, date of birth, address and gender, which a Full Payment Submission reports.",
  "book-payroll-line-balances":
    "Every payroll entry's gross pay is its net pay plus income tax, employee NI, both loans, the employee's pension and other deductions, to the penny.",
  "book-payroll-statutory-within-gross": "Every payroll entry's statutory pay adds up to no more than its gross pay.",
  "book-payroll-tax-period":
    "Every payroll entry run through RTI names the tax month or tax week its payment date falls in, the one its employee's pay frequency uses.",
  "book-payroll-year-to-date-agrees":
    "Every year to date filed on a payroll entry is the register's tax year to date plus the employee's entries of the tax year up to that one.",
  "book-payroll-register-complete":
    "Every payroll entry's employee has the student loan plan, postgraduate loan, pension and director's NI method the entry needs, and no entry is dated after the leaving date.",
  "book-payroll-eps-matches":
    "Every Employer Payment Summary reclaims 92% of the statutory pay paid (100% and 9% under Small Employers' Relief), uses no more Employment Allowance than the allowance or the year's employer NI, and claims no more CIS suffered than the sales withheld.",
  "book-ltd-vat-code-not-applied":
    "The spreadsheet package's VAT return counts every sale and purchase of a VAT-registered company as the VAT return does: no sale is coded NA and no purchase OS, NA or RC.",
  "book-ltd-impairment-within-carrying-amount": "No fixed asset impairment exceeds the asset's carrying amount before it.",
  "book-ltd-doubtful-debts-within-debtors": "The doubtful debts provision is within the trade debtors it is made against.",
  "book-ltd-closing-debtors-listing":
    "The closing debtors the book lists add up to the trade debtors the ledger carries at the year end, in-year journals on trade debtors aside. Its helper lists the unpaid sales as the closing debtors, newest first.",
  "book-ltd-goodwill-expensed":
    "Every purchase on goodwill written off names an intangible asset on the register, so its cost is capitalised and amortised.",
  "book-ltd-intangible-register-matches":
    "Each intangible asset the register acquires in the year is paid for, to the penny, by the purchases on goodwill written off that name it, and no purchase names an asset the register lacks.",
  "book-ltd-goodwill-relief-may-apply":
    "No goodwill on the intangible asset register was acquired on or after 1 April 2019, when the 6.5% relief for goodwill bought with qualifying intellectual property may apply.",
  "book-ltd-lease-terms": "Every lease states a term and a payment, and every lease on the balance sheet a discount rate.",
  "book-ltd-lease-payments-named":
    "Every lease on the balance sheet that runs in the year is paid by purchase lines naming it with diya-gl:leaseID.",
  "book-ltd-lease-long-funding":
    "Every lease on the balance sheet that runs over seven years is marked longFunding; an unmarked one claims no capital allowances.",
  "book-ltd-loan-movements-named":
    "Every loan's bank lines naming it with diya-gl:loanID draw its principal and pay what its terms ask in the year.",
  "book-ltd-loan-fee-vat":
    "Every purchase line naming a loan with diya-gl:loanID is coded exempt (E): a loan arrangement fee carries no VAT.",
  "book-ltd-prior-year-period": "The previous year the book states (diya-gl:priorYear) ends the day before the book's period starts.",
  "book-ltd-deferred-tax-frs105": "An FRS 105 book carries no deferred tax balance (FRS 105 24.7).",
  "book-ltd-deferred-tax-asset-unrecognised":
    "No deferred tax asset is left out of FRS 102 accounts: a timing difference below nil is named.",
  "book-ltd-holiday-accrual-reverses":
    "Every holiday pay accrual (a journal that debits directors' or casual wages and credits accruals and deferred income) names the day it reverses.",
  "book-ltd-provision-debit-balance": "Provisions for liabilities close in credit or at nil.",
  "book-ltd-share-capital-not-paid": "The amounts unpaid on members' shares are no more than the called up share capital.",
  "book-ltd-long-term-debtor-credit":
    "Long-term debtors close in debit or at nil; the published balance sheet carries them on its debtors due after more than one year line.",
  "book-ltd-directors-loan-always-long-term":
    "The directors' loan account closes at nil; the published balance sheet shows it as due after more than one year.",
  "book-ltd-directors-loan-s455":
    "No loan made to the directors in the year is still owed at the year end; one that is carries tax under CTA 2010 s455, less the relief under s458 for the part the book shows repaid within nine months.",
  "book-ltd-directors-loan-repaid-and-redrawn":
    "No repayments totalling £5,000 or more within 30 days to the directors' loan account are followed within 30 days by new loans of £5,000 or more (CTA 2010 s464ZA).",
  "book-ltd-directors-loan-repaid-while-15000-owed":
    "No repayment of £5,000 or more made while the directors owe £15,000 or more is followed, at any time, by new loans of £5,000 or more; if arrangements for them were made when it was repaid, CTA 2010 s464ZA(3) matches the repayment against them.",
  "book-ltd-directors-loan-beneficial":
    "The balance each director owes stays at £10,000 or less; above it that director's loan is a taxable benefit (ITEPA 2003 s175 and s180).",
  "book-ltd-dividend-within-reserves-on-declaration":
    "Each dividend is within the distributable reserves on the day it was declared (CA 2006 s830).",
  "book-ltd-loan-interest-in-administrative-expenses":
    "No line is coded as interest payable, which is the account for loan interest; the published profit and loss shows it in administrative expenses.",
  "book-vat-filed-return-changed": "Each VAT return filed from the book still has the boxes the book derives for its period.",
  "book-vat-control-differs-from-filed":
    "The VAT control account equals the opening balance, plus box 5 of each filed return, less the payments to HMRC.",
  "book-bank-statement-differs": "Every bank statement balance agrees with the account's balance in the books at the end of that day.",
  "book-control-accounts-at-zero":
    "A Company's clearing accounts (net wages, wage deductions) and any suspense account stand at zero at the year end.",
};

// One example book per product, taken in path order so the same book is read
// on every run.
function exampleBooksByProduct() {
  const found = {};
  const walk = (dir) => {
    for (const entry of readdirSync(dir).sort()) {
      const path = join(dir, entry);
      if (!statSync(path).isDirectory()) continue;
      if (existsSync(join(path, "book.toml")) && existsSync(join(path, "lines.jsonl"))) {
        const book = readFileSync(join(path, "book.toml"), "utf8");
        const declared = /"diya-gl:product"\s*=\s*"([A-Za-z]+)"/.exec(book);
        const packageName = declared && PACKAGE_OF_PRODUCT[declared[1]];
        if (packageName && !found[packageName]) found[packageName] = path;
      }
      walk(path);
    }
  };
  walk(EXAMPLES_DIR);
  const missing = PRODUCT_ORDER.filter((product) => !found[product]);
  if (missing.length > 0) throw new Error(`No example book found for: ${missing.join(", ")}`);
  return found;
}

// An example book with what the checks on property accounts and on one total
// of expenses wait for: a book that holds neither runs none of them.
function withOptionalChecks(book) {
  const accounts = structuredClone(book.accounts);
  for (const chart of Object.values(PROPERTY_CHARTS)) {
    for (const [table, declared] of Object.entries(chart)) Object.assign(accounts[table], declared);
  }
  return {
    ...book,
    accounts,
    tax: { ...book.tax, selfEmployment: { ...book.tax?.selfEmployment, consolidatedExpenses: true } },
  };
}

function checkCatalogue() {
  const byProduct = exampleBooksByProduct();
  const catalogue = new Map();
  for (const packageName of PRODUCT_ORDER) {
    const example = loadDiyaGlData(byProduct[packageName]);
    const book = packageName === "ltd" ? example.book : withOptionalChecks(example.book);
    const { lines } = example;
    const taxData = extractTaxDataFromBook(book, packageName);
    const scenario = diyaGlToScenario(book, lines, packageName);
    const results = calculateFromDiyaGl(book, lines, packageName, taxData, scenario);
    for (const result of runBookChecks({ book, lines, taxData, results }).results) {
      if (!catalogue.has(result.id)) catalogue.set(result.id, { id: result.id, tier: result.tier, products: [] });
      catalogue.get(result.id).products.push(packageName);
    }
  }
  const rows = [...catalogue.values()];
  const undescribed = rows.filter((row) => !CHECK_DESCRIPTIONS[row.id]).map((row) => row.id);
  if (undescribed.length > 0) {
    throw new Error(`The check catalogue has no description for: ${undescribed.join(", ")}. Add one to CHECK_DESCRIPTIONS.`);
  }
  const stale = Object.keys(CHECK_DESCRIPTIONS).filter((id) => !catalogue.has(id));
  if (stale.length > 0) {
    throw new Error(`CHECK_DESCRIPTIONS describes checks the engine no longer runs: ${stale.join(", ")}. Remove them.`);
  }
  // Shared rules first, then each product's own, and alphabetically inside
  // each group so a new check lands in a stable place.
  const shared = rows.filter((row) => row.products.length === PRODUCT_ORDER.length);
  const own = rows.filter((row) => row.products.length < PRODUCT_ORDER.length);
  const byId = (a, b) => (a.id < b.id ? -1 : 1);
  const byTier = (a, b) => (a.tier === b.tier ? byId(a, b) : a.tier === "check" ? -1 : 1);
  return shared.sort(byTier).concat(own.sort(byTier));
}

// ── The zip layout and the format version ───────────────────────────────────

const ZIP_ENTRY_NOTES = {
  "book.toml": "The business, the period, the chart of accounts and the registers. Always written.",
  "lines.jsonl": "One transaction per line, in canonical order. Always written.",
  "report.json": "Every figure the engine computed from the two files above, keyed by its cell reference. Always written.",
  "bookchecks.json": "The result of every check and warning in the catalogue above, sorted by id. Written when the writer has run them.",
  "overtyped.json": "Any cell a person typed over in the workbook, so the next generation keeps it. Written when there is one.",
};

// The zip's entries, the format name and the format version, read out of the
// module that writes them.
function interchangeFacts() {
  const source = readFileSync(resolve(ROOT, "app", "lib", "diya-gl-interchange.js"), "utf8");
  const writer = source.slice(source.indexOf("export async function writeDiyaGlZip"));
  const entries = [...writer.matchAll(/zip\.file\("([^"]+)"/g)].map((match) => match[1]);
  if (entries.length === 0) throw new Error("No zip entries found in writeDiyaGlZip.");
  const undescribed = entries.filter((entry) => !ZIP_ENTRY_NOTES[entry]);
  if (undescribed.length > 0) throw new Error(`The zip layout has no note for: ${undescribed.join(", ")}. Add one to ZIP_ENTRY_NOTES.`);
  const format = /const JSON_FORMAT = "([^"]+)"/.exec(source);
  const version = /const JSON_VERSION = (\d+)/.exec(source);
  if (!format || !version) throw new Error("The format name and version are no longer literals in diya-gl-interchange.js.");
  return { entries, format: format[1], version: version[1] };
}

// ── The reconciliation evidence ─────────────────────────────────────────────

function reconciliationScorecards() {
  if (!existsSync(RECONCILIATION_DIR)) return [];
  return readdirSync(RECONCILIATION_DIR)
    .filter((file) => file.endsWith(".json"))
    .map((file) => JSON.parse(readFileSync(resolve(RECONCILIATION_DIR, file), "utf8")))
    .filter((card) => PRODUCT_ORDER.includes(card.product))
    .sort((a, b) => PRODUCT_ORDER.indexOf(a.product) - PRODUCT_ORDER.indexOf(b.product));
}

// ── Rendering ───────────────────────────────────────────────────────────────

function escapeHtml(value) {
  return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// A wide table scrolls inside its own box, so the page itself reflows at
// 320 pixels; the box is a named region a keyboard can reach and scroll.
function table(label, headings, rows, className = "spec-table") {
  const head = headings.map((heading) => `<th>${escapeHtml(heading)}</th>`).join("");
  const body = rows.map((cells) => `<tr>${cells.map((cell) => `<td>${cell}</td>`).join("")}</tr>`).join("\n            ");
  const name = `${label}, scrolls sideways`;
  return [
    `        <div class="spec-scroll" role="region" tabindex="0" aria-label="${escapeHtml(name)}">`,
    `          <table class="${className}">`,
    `            <caption>${escapeHtml(name)}</caption>`,
    `            <thead><tr>${head}</tr></thead>`,
    `            <tbody>`,
    `            ${body}`,
    "            </tbody>",
    "          </table>",
    "        </div>",
  ].join("\n");
}

function code(value) {
  return `<code>${escapeHtml(value)}</code>`;
}

function fieldRow(row) {
  return [
    code(row.path),
    escapeHtml(row.type),
    row.element === EXTENSION ? "<em>diya-gl extension</em>" : row.element ? code(row.element) : "&mdash;",
    escapeHtml(row.meaning) || "&mdash;",
    row.required ? "required" : "optional",
  ];
}

function buildPage() {
  const schemas = loadSchemas();
  const groups = fieldGroups(schemas);
  const boxes = sa103sBoxes();
  const checks = checkCatalogue();
  const zip = interchangeFacts();
  const scorecards = reconciliationScorecards();

  const allFields = groups.flatMap((group) => group.tables.flatMap((part) => part.rows));
  const glElements = new Set();
  for (const row of allFields) {
    for (const token of row.element.split("+")) {
      const trimmed = token.trim();
      if (trimmed && trimmed !== EXTENSION) glElements.add(trimmed);
    }
  }
  const glModules = [...new Set([...glElements].map((element) => element.split(":")[0]))];
  const unknownModules = glModules.filter((module) => !GL_MODULE_NAMES[module]);
  if (unknownModules.length > 0) throw new Error(`The schemas name GL modules this page has no name for: ${unknownModules.join(", ")}`);
  const glModuleList = Object.keys(GL_MODULE_NAMES)
    .filter((module) => glModules.includes(module))
    .map((module) => `<code>${module}</code> (${GL_MODULE_NAMES[module]})`);
  const glModuleText = `${glModuleList.slice(0, -1).join(", ")} and ${glModuleList.at(-1)}`;
  const extensionCount = allFields.filter((row) => row.element === EXTENSION).length;
  const checkCount = checks.filter((row) => row.tier === "check").length;
  const warningCount = checks.filter((row) => row.tier === "warning").length;
  const boxesWithField = boxes.rows.filter((row) => row.field).length;

  const sections = [];

  sections.push(`      <h2 id="what-it-is">What DIYA-GL&trade; is</h2>
      <p>
        DIYA-GL&trade; is the file format behind DIY Accounting's DIYA-GL pages, its command line tools and the spreadsheets it generates. A whole
        year of a small business's accounts is two text files in a zip. <code>book.toml</code> says who the business is, what period the
        book covers and what the chart of accounts holds. <code>lines.jsonl</code> holds one transaction per line. A sole trader's year
        runs to about 15 KB.
      </p>
      <p>
        It is for people who want to own their accounting data outright. You can read it in a text editor, keep it in git and see what
        changed, and recalculate it in a browser or on a command line without Excel and without a server. This page is the specification:
        the fields, the figures they compute, the checks they have to pass, the zip they travel in, and the evidence that the figures agree
        with the spreadsheets we have shipped for twenty years.
      </p>`);

  sections.push(`      <h2 id="declared-subset">The declared subset</h2>
      <p>
        Every field name in the two schemas is taken from the XBRL Global Ledger Taxonomy Framework 2015, the XBRL Standards Board's
        recommendation of 25 March 2015. The tables below name the element each field comes from.
      </p>
      <p>
        That is a lineage and a published mapping, and this page claims nothing past what the tables show. XBRL GL runs no conformance
        programme and issues no certificate for a data format. A diya-gl file is TOML and JSON Lines; it is not an XBRL instance document,
        and no XBRL processor reads it.
      </p>
      <p>
        The format names ${glElements.size} elements, from ${NUMBER_WORDS[glModules.length]} of the framework's modules: ${glModuleText}. No other element of
        the framework is named in either schema. The framework's nested tuples are flattened: an entry header and its detail are one line,
        and <code>gl-cor:account</code> becomes the pair <code>accountMainID</code> and <code>accountMainDescription</code>. Where a UK
        small business needs something the framework has no element for, the schema declares a diya-gl extension: a
        <code>diya-gl:</code> prefix on a field, or a whole table marked as one. There are ${extensionCount} extension fields, and the tables
        below mark every one.
      </p>
      <p>
        The schemas themselves are published beside this page:
        <a href="schema/diya-gl-book-v5.schema.json">diya-gl-book-v5.schema.json</a> and
        <a href="schema/diya-gl-lines-v5.schema.json">diya-gl-lines-v5.schema.json</a>, both JSON Schema draft 2020-12. A longer commentary
        on the mapping is in <a href="schema/diya-gl-docs.md">diya-gl-docs.md</a>.
      </p>
      <p>
        The schemas allow no field they do not name, so a reader refuses a book that holds a field added after it was published. The field
        <code>diya-gl:vatFlatRatePeriods</code> came after version 1.2.121 of the <code>diya-gl</code> package: that version and earlier ones
        refuse a book that holds it. Only a business whose VAT flat rate percentage changes during the period has it.
      </p>`);

  for (const group of groups) {
    const body = group.tables
      .map(
        (part) =>
          (part.heading ? `      <h4>${escapeHtml(part.heading)}</h4>\n` : "") +
          `      <p>${escapeHtml(part.note)}</p>\n` +
          table(
            part.heading ? `${group.title}: ${part.heading}` : `${group.title} fields`,
            ["Field", "Type", "XBRL GL 2015 element", "Meaning", "Required"],
            part.rows.map(fieldRow),
          ),
      )
      .join("\n");
    sections.push(`      <h3 id="${group.id}">${escapeHtml(group.title)}</h3>\n${body}`);
  }

  const { trade, property } = accountCodeTables();
  const accountRow = (cells) => cells.map((cell) => (cell === NO_ACCOUNT ? "&mdash;" : code(cell)));
  sections.push(`      <h3 id="account-codes">Long codes of the accounts</h3>
      <p>
        A book names each account by a long code, such as <code>trade-debtors</code>. A long code means one thing in every product. Up to
        <code>diya-gl/4</code> a book named its accounts by number, and a number could mean two things: 5100 was fuel for a taxi driver and
        the directors' wages of a company. Find the old number on the left and your product across the top.
      </p>
${table("Long codes by old number", trade.headings, trade.rows.map(accountRow))}
      <p>The accounts for income from property have the same long code in each product that has them.</p>
${table("Long codes of the property accounts", property.headings, property.rows.map(accountRow))}
      <p>
        An account that is in neither table keeps the number it has. Your own name for an account is its
        <code>accountMainDescription</code>.
      </p>`);

  const boxRow = (row) => [
    code(row.box),
    escapeHtml(row.label),
    ...["bst", "taxi", "se"].map((product) => escapeHtml(row.products[product] || "&mdash;")),
    row.field ? code(row.field) : "&mdash;",
  ];
  sections.push(`      <h2 id="sa103s">Computed figures and their SA103S boxes</h2>
      <p>
        The three sole trader products fill the short self-employment pages, SA103S. The table gives every box on the ${boxes.year} form.
        <em>figure</em> means the product computes the box. <em>derived</em> means the page works it out from the profit and loss account.
        <em>blank</em> means the format carries nothing for that box, so it prints empty. Box numbers follow the ${boxes.year} form; nothing
        here is the HMRC document itself.
      </p>
      <p>
        The last column is HMRC's own field name for the box in the Making Tax Digital Self Employment Business API, from HMRC's published
        SA103 mapping (<a href="${escapeHtml(boxes.source.url)}">${escapeHtml(boxes.source.csv)}</a>, read ${escapeHtml(boxes.source.read)}).
        ${boxesWithField} of the ${boxes.rows.length} boxes have one.
      </p>
      <p>
        A Self Employed DIYA-GL book fills the full pages, SA103F, as well, and both it and a Limited Company book fill a VAT return. A Limited Company
        book files a CT600 and micro-entity accounts rather than SA103S. Every one of those views is on the product's own DIYA-GL page, and
        the figures behind them are on its <a href="https://spreadsheets.diyaccounting.co.uk/reconciliation/index.html">reconciliation scorecard</a>.
      </p>
${table("SA103S boxes", ["Box", "Label", "Basic Sole Trader", "Taxi Driver", "Self Employed", "MTD API field"], boxes.rows.map(boxRow))}`);

  const checkRow = (row) => [
    code(row.id),
    escapeHtml(CHECK_DESCRIPTIONS[row.id]),
    row.tier === "check" ? "check" : "warning",
    row.products.length === PRODUCT_ORDER.length ? "all" : row.products.map((product) => PRODUCT_NAMES[product]).join(", "),
  ];
  sections.push(`      <h2 id="checks">The check catalogue</h2>
      <p>
        A book is read in three stages. The two JSON Schemas validate <code>book.toml</code> and every line of <code>lines.jsonl</code>. The
        validator then refuses a file whose lines reach an account the book does not declare, or name a hire purchase agreement, an asset or
        a member the registers do not hold. Last, the ${checks.length} book checks below run over the data itself.
      </p>
      <p>
        A <strong>check</strong> passes or fails, and a failure names the entries that caused it; ${checkCount} of the rules are checks. A
        <strong>warning</strong> passes or warns and never blocks a save; ${warningCount} of them are warnings. Which rules a book runs
        depends on the product it declares. Every result is written to <code>bookchecks.json</code> in the zip.
      </p>
      <p>
        Beside these, the engine runs its reconciliation checks: one for every figure the workbook and the engine both compute, compared to
        the penny. Those depend on the book in hand rather than on the format, and every one of them is published on the scorecards below.
      </p>
${table("Check catalogue", ["Id", "What it reads", "Severity", "Products"], checks.map(checkRow))}`);

  const zipRow = (entry) => [code(entry), escapeHtml(ZIP_ENTRY_NOTES[entry])];
  sections.push(`      <h2 id="zip">The zip layout</h2>
      <p>The zip has no directories. Its entries are:</p>
${table("Zip entries", ["Entry", "What it holds"], zip.entries.map(zipRow))}
      <p>
        Two writes of the same book produce the same bytes, on any machine and in any of the three surfaces (the browser page, the command
        line tool and the MCP server). The rules that make that hold:
      </p>
      <ul>
        <li>Lines sort by posting date, then source journal, account, entry number, line number, document reference and amount.</li>
        <li>Fields within a line follow the order the lines schema declares them in, and a field with no value is left out.</li>
        <li><code>book.toml</code> follows the book schema's table and key order, and every array of tables sorts by its own id field.</li>
        <li>Money carries exactly two decimal places and a rate exactly four, trailing zeroes included.</li>
        <li>Dates are ISO 8601, <code>YYYY-MM-DD</code>, with no time.</li>
        <li>Every zip entry is stamped 1 January 1980, so the timestamp never varies between two writes.</li>
      </ul>
      <p>
        The same book and lines also travel as one JSON file, with a
        <code>{ "format": "${escapeHtml(zip.format)}", "version": ${escapeHtml(zip.version)}, "product": ..., "book": ..., "lines": [...] }</code>
        envelope, and as that JSON zipped. The DIYA-GL pages read all three, plus a workbook and a package zip.
      </p>`);

  const stampRows = [
    [
      "format version",
      `<code>${escapeHtml(zip.format)}</code> ${escapeHtml(zip.version)}`,
      "Can this tool read this file",
      "written today",
    ],
    ["engine version", "the package version, and the commit it was built from", "Which code produced these figures", "written today"],
    ["tax-data version", "a hash over the year's rate files", "Which rates were applied", "written today"],
    ["template version", "a hash over the product's workbook templates", "Which workbook this reproduces", "written today"],
    [
      "reconciled commit",
      "the commit whose reconciliation run passed",
      "The proof this release rests on",
      "written by the reconciliation workflows' commit job, empty until the first one runs",
    ],
  ];
  sections.push(`      <h2 id="versioning">Versioning and provenance</h2>
      <p>
        The format is <code>${escapeHtml(zip.format)}</code> version ${escapeHtml(zip.version)}. A book states the version it
        is written in as <code>diya-gl:formatVersion</code>, <code>diya-gl/5</code> today, and is read against the schemas of that version.
        The schemas are published as v2 to v5, and the version is part of each schema's <code>$id</code> URL. A book in an older version
        opens with the same figures, and is written as <code>diya-gl/5</code> when it is saved.
      </p>
      <p>
        Five stamps sit in the book's document info and at the head of <code>report.json</code>. They answer the question a file raises
        years later. Recalculate a 2026 book in 2030 and it either reproduces its <code>report.json</code> byte for byte, or names the
        stamp that differs.
      </p>
${table(
  "Provenance stamps",
  ["Stamp", "Value", "What it answers", "Status"],
  stampRows.map((row) => [escapeHtml(row[0]), row[1], escapeHtml(row[2]), escapeHtml(row[3])]),
)}`);

  // A scorecard's status, run count and date move with every generate run, so
  // they stay on the scorecard; this table carries what does not move.
  const scorecardRow = (card) => [
    `<a href="https://spreadsheets.diyaccounting.co.uk/reconciliation/${escapeHtml(card.page)}">${escapeHtml(card.name)}</a>`,
    escapeHtml(card.featuredScenario),
  ];
  sections.push(`      <h2 id="evidence">Reconciliation evidence</h2>
      <p>
        Every figure this format computes is checked against the same figure in the spreadsheet. For each product, CI generates the
        package from a DIYA-GL book, recalculates the workbook in LibreOffice, computes the same figures from the diya-gl data alone, and
        compares the two to the penny. Each scorecard carries the whole run: its status, the checks, the input transactions, screenshots
        of the recalculated sheets, the accounting statements and the tax review.
      </p>
${table("Featured scenarios", ["Product", "Featured scenario"], scorecards.map(scorecardRow))}
      <p><a href="https://spreadsheets.diyaccounting.co.uk/reconciliation/index.html">All reconciliation reports</a></p>`);

  sections.push(`      <h2 id="tools">Getting the tools</h2>
      <p>
        The DIYA-GL pages read and write the format in your browser. Nothing you load leaves the machine.
      </p>
      <ul>
        <li><a href="https://diya-gl.co.uk/bst.html">Basic Sole Trader bookkeeping</a></li>
        <li><a href="https://diya-gl.co.uk/taxi.html">Taxi Driver bookkeeping</a></li>
        <li><a href="https://diya-gl.co.uk/se.html">Self Employed bookkeeping</a></li>
        <li><a href="https://diya-gl.co.uk/ltd.html">Limited Company bookkeeping</a></li>
      </ul>
      <p>
        The same engine runs on the command line and as an MCP server, published as the npm package
        <code>@diy-accounting-uk/diya-gl</code>. Install it one of three ways:
      </p>
      <pre><code>npm install -g @diy-accounting-uk/diya-gl
brew install diy-accounting-uk/diya-gl/diya-gl
docker run --rm ghcr.io/diy-accounting-uk/diya-gl:latest</code></pre>
      <p>
        A new business starts from an empty book: the product's starting chart of accounts, the twelve months to the year end and
        that tax year's rates. The MCP server's <code>new_book</code> tool builds the same book.
      </p>
      <pre><code>diya-gl new-book --product se --name "Lark Lane" --year-end 2027-04-05 --output-dir lark-lane</code></pre>
      <p>
        At the year end, the next year starts from the old one: the closing balances become the opening ones, the lines hold only the
        opening entries, and each opening figure is checked against the closing figure the old year printed. The MCP server's
        <code>roll_forward</code> tool rolls the same book.
      </p>
      <pre><code>diya-gl roll-forward --data my-book --output-dir next-year</code></pre>
      <p>
        A limited company's next period can start from what Companies House holds. The package's <code>buildBookFromRegister</code>
        function and the MCP server's <code>new_book_from_register</code> tool take the company profile, its officers, its
        statement of capital with the shareholdings and the result of reading its last filed accounts, and answer the book, its
        opening entries and a list of the places the register and the book part. The book takes no date of birth, nationality or
        address of a person.
      </p>
      <p>
        A company book's trial balance is built from its lines: each line posts to its accounts, the registers add their year-end
        postings, and the debit and credit columns total the same. The Trial balance view on the Company bookkeeping page and the MCP
        server's <code>trial_balance</code> tool read it over the year, one month, one VAT quarter or a date range, and name the
        lines behind any one account's balance.
      </p>
      <p>
        A contractor's book reports the CIS it deducted from its subcontractors: the MCP server's <code>cis_returns</code> tool gives each
        tax month's return figures, by subcontractor, and each subcontractor's payment and deduction statement, from the purchase lines
        that carry <code>diya-gl:cisDeduction</code> or <code>diya-gl:cisRate</code>. The deduction is the rate on the labour part of
        the payment, the payment less VAT and less <code>diya-gl:cisMaterials</code> (Finance Act 2004 s61; HMRC CIS340): a line
        that states no deduction has it worked out, and a stated deduction that differs is named in the tool's warnings. Each
        payment is reported for the tax month the bank line that settles it by a confirmed match is dated in (HMRC CIS340); a
        purchase not yet paid is listed apart and goes on no return. The <code>p11d</code> tool gives the P11D and P11D(b) figures for the benefits in
        kind the employees register holds; 2026-27 is the last tax year a P11D is filed for.
        The MCP server's <code>directors_loan</code> tool gives a company book's directors' loan account statement, with the
        balance after each posting. The loans made to the directors in the year and still owed at the year end carry tax under
        CTA 2010 s455 (form CT600A), less the relief under s458 for the part the book's lines show repaid within nine months; a
        repayment followed within 30 days by a new loan is matched under s464ZA(1) and relieves nothing, as is one made while
        £15,000 or more is owed when new loans to replace it were arranged, with no 30-day limit (s464ZA(3)); and a director's balance above £10,000 at any time in a tax year is a beneficial loan to that director (ITEPA 2003 s175 and s180),
        reported on form P11D. Its <code>dividend_reserves</code> tool sets each dividend against the distributable reserves on
        the day it was declared (CA 2006 s830). The book checks warn on each.
      </p>
      <p>
        A bank statement comes into a book through the package's <code>importStatement</code> function: a bank's CSV export (with a
        preset for each of the common UK banks, and header detection for the rest) or the same columns in an Excel workbook, OFX, QIF,
        camt.053 or MT940, or a PDF statement's text read with pdf.js, or a scanned page read with Tesseract.js. Lines are added only when the statement's opening balance and
        its lines come to its closing balance, and a line the book already holds from an overlapping statement is left out. What only the person can say comes back in
        <code>questions</code>, and nothing is added until each is answered: a line close to one of the book's
        (<code>possiblyInBook</code>), or a file whose dates read day first and month first alike (<code>dateOrder</code>). Each new
        line is a proposed bank line until the person answers it, with a suggested match to the sale or purchase it settles.
        Each import, accepted or refused, leaves an entry in the book's <code>diya-gl:importLog</code>: the file's SHA-256 digest,
        its rows, the dates it covers and the balance check, and the earlier import it repeats when the same file is read again.
        <code>provisionalLines</code> gives the bank lines a book expects after its last statement: payments its history shows going
        out each month, Stripe and PayPal payouts at their cadence, and the VAT, PAYE and Corporation Tax due. They reach no figure;
        the trial balance and the report give their total apart, and the statement line that matches one replaces it.
        <code>pullSource</code> reads a Stripe or PayPal balance the same way, as the statement of the bank account the book keeps
        for it, and supplier bills from the person's mailbox as files beside the book, with credentials the person holds.
        <code>matchLines</code> then pairs each payment with the invoice it settles, each payout with its arrival in the bank and
        the lines read twice, and <code>suggestLabels</code> labels the new lines from the book's saved rules and its own history.
        <code>monthEndStatus</code> says whether a month is ready to close: a statement missing, a reconciliation difference, or
        provisional lines to refresh.
      </p>
      <p>
        Every green deploy of diya-gl.co.uk publishes the next version to all three, and each release is listed on the
        <a href="https://spreadsheets.diyaccounting.co.uk/reconciliation/releases.html">reconciled releases</a> page with its five provenance stamps.
      </p>
      <p>
        The spreadsheets themselves stay free to download on a donation basis. <a href="https://spreadsheets.diyaccounting.co.uk/download.html">Download a package</a>, or
        <a href="https://spreadsheets.diyaccounting.co.uk/donate.html">chip in</a> if the tools earn it.
      </p>`);

  sections.push(`      <h2 id="licence">Licence</h2>
      <p>
        Three licences cover the format, by layer. This page's text and the two JSON schemas it describes are
        <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a> for the text and Apache-2.0 for the schemas: implement
        the DIYA-GL&trade; format in anything, with attribution.
      </p>
      <p>
        The DIYA-GL&trade; engine — the npm package, the CLI, the MCP server, the Docker image and the Homebrew tap — is Apache-2.0,
        so you can embed it anywhere without legal review.
      </p>
      <p>
        DIY Accounting Spreadsheets&trade; itself, the packages and this site are licensed under the
        <a href="https://github.com/diy-accounting-uk/spreadsheets.diyaccounting.co.uk/blob/main/LICENSE">PolyForm Internal Use License 1.0.0</a>,
        with an additional grant for accountants preparing clients' accounts: free to use, source available.
      </p>`);

  const toc = [
    ["what-it-is", "What DIYA-GL is"],
    ["declared-subset", "The declared subset"],
    ["sa103s", "Computed figures and their SA103S boxes"],
    ["checks", "The check catalogue"],
    ["zip", "The zip layout"],
    ["versioning", "Versioning and provenance"],
    ["evidence", "Reconciliation evidence"],
    ["tools", "Getting the tools"],
    ["licence", "Licence"],
  ];

  return `<!doctype html>
<!-- This page's text is licensed CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/): DIY Accounting Limited, adapted in part from the XBRL International GL Framework. -->
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>${escapeHtml(PAGE_TITLE)}</title>
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="description" content="${escapeHtml(PAGE_DESCRIPTION)}" />
    <link rel="icon" type="image/svg+xml" href="icon.svg" />
    <meta property="og:title" content="${escapeHtml(PAGE_TITLE)}" />
    <meta property="og:description" content="${escapeHtml(PAGE_DESCRIPTION)}" />
    <meta property="og:url" content="${CANONICAL_URL}" />
    <meta property="og:site_name" content="DIY Accounting" />
    <meta property="og:type" content="website" />
    <meta name="twitter:card" content="summary" />
${shareTags({ title: PAGE_TITLE, description: PAGE_DESCRIPTION })}
    <link rel="canonical" href="${CANONICAL_URL}" />
    <script src="theme.js"></script>
    <link rel="stylesheet" href="diya-gl.css" />
    <style>
      .spec-page { max-width: 64rem; margin: 0 auto; padding: 1rem; overflow-wrap: anywhere; }
      .spec-page h1 { font-size: 1.6rem; margin: 0.5rem 0; }
      .spec-page a { color: var(--rule-dark); }
      .spec-page pre { white-space: pre-wrap; padding: 0.6em 0.8em; background: var(--paper-raised); border: 1px solid var(--rule-faint); border-radius: var(--radius); }
      .spec-scroll { overflow-x: auto; margin: 0.8em 0; border: 1px solid var(--rule-faint); border-radius: var(--radius); background: var(--paper-raised); }
      .spec-scroll:focus-visible { outline: none; box-shadow: var(--focus-ring); }
      .spec-table { border-collapse: collapse; width: 100%; font-size: 0.9em; overflow-wrap: normal; }
      .spec-table caption { text-align: left; padding: 0.35em 0.6em; font-size: 0.85em; color: var(--ink-faint); }
      .spec-table th, .spec-table td { border-top: 1px solid var(--rule-faint); padding: 0.35em 0.6em; text-align: left; vertical-align: top; }
      .spec-table th { background: var(--tint); font-weight: 600; }
      .spec-table code { white-space: nowrap; }
      .spec-toc { margin: 1em 0 2em; padding: 0.8em 1em; background: var(--paper-raised); border: 1px solid var(--rule-faint); border-radius: var(--radius); }
      .spec-toc ol { margin: 0; padding-left: 1.4em; }
    </style>
  </head>
  <body class="diya-books">
    <a href="#mainContent" class="skip-link">Skip to main content</a>

    <header class="app-topbar">
      <a class="app-mark" href="https://diya-gl.co.uk/">DIYA<span>-GL</span></a>
      <p class="app-title">The file format</p>
      <button
        type="button"
        class="icon-btn theme-toggle"
        data-theme-mode="device"
        title="Colour scheme: device setting. Switch to light."
        aria-label="Colour scheme: device setting. Switch to light."
      >
        <svg class="theme-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18V4c4.41 0 8 3.59 8 8s-3.59 8-8 8z" /></svg>
      </button>
    </header>

    <main id="mainContent" class="spec-page">
      <h1>The DIYA-GL&trade; format</h1>
      <p>A year of accounts in two text files, and the mapping, the checks and the evidence behind them.</p>

      <nav class="spec-toc" aria-label="On this page">
        <ol>
${toc.map(([id, title]) => `          <li><a href="#${id}">${escapeHtml(title)}</a></li>`).join("\n")}
        </ol>
      </nav>

${sections.join("\n\n")}
    </main>

    <footer class="app-footer">
      <p>
        <a href="https://diya-gl.co.uk/">DIYA-GL</a> ·
        <a href="https://spreadsheets.diyaccounting.co.uk/">spreadsheets.diyaccounting.co.uk</a> ·
        <a href="${submitPlacementHref({ site: "diya-gl", medium: "footer" })}">Submit VAT MTD</a> ·
        <a href="https://spreadsheets.diyaccounting.co.uk/reconciliation/index.html">Reconciliation</a>
      </p>
      <p>
        DIY Accounting Spreadsheets&trade; is free to use, source available under the
        <a href="https://github.com/diy-accounting-uk/spreadsheets.diyaccounting.co.uk/blob/main/LICENSE">PolyForm Internal Use License</a>.
        <a href="https://github.com/diy-accounting-uk/spreadsheets.diyaccounting.co.uk">Source on GitHub</a>.
      </p>
      <p>&copy; 2006-2026 DIY Accounting Limited</p>
    </footer>
    <script type="application/ld+json">
${BREADCRUMBS_JSON_LD}
    </script>
  </body>
</html>
`;
}

/**
 * The diya-gl specification page, built from the schemas, the HMRC form
 * layouts, the check catalogue, the interchange writer and the published
 * reconciliation scorecards.
 * @returns {string} the whole HTML document
 */
export function buildDiyaGlSpecHtml() {
  return buildPage();
}

// The site's root address has no page of its own, so it opens the format page.
function indexHtml() {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>${escapeHtml(PAGE_TITLE)}</title>
    <meta http-equiv="refresh" content="0; url=spec.html" />
    <link rel="canonical" href="${CANONICAL_URL}" />
    <link rel="icon" type="image/svg+xml" href="icon.svg" />
  </head>
  <body>
    <p><a href="spec.html">The DIYA-GL&trade; format</a></p>
  </body>
</html>
`;
}

/**
 * Writes the library reference site into outDir, replacing what it holds: the
 * format page, the root page that opens it, the schemas, the page's own
 * stylesheet, script and icon, and the sitemap.
 * @param {string} outDir
 */
export function writeLibrarySite(outDir) {
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, "spec.html"), buildDiyaGlSpecHtml(), "utf8");
  writeFileSync(join(outDir, "index.html"), indexHtml(), "utf8");
  writeFileSync(join(outDir, "sitemap.xml"), buildLibrarySitemapXml(LIBRARY_URL, ["spec.html"]).xml, "utf8");
  cpSync(SCHEMA_DIR, join(outDir, "schema"), { recursive: true });
  for (const asset of PAGE_ASSETS) cpSync(resolve(DIYA_GL_DIR, asset), join(outDir, asset), { recursive: true });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  writeFileSync(FORMAT_DOCUMENT, withAccountTables(readFileSync(FORMAT_DOCUMENT, "utf8")), "utf8");
  writeLibrarySite(OUT_DIR);
  console.log(`Library reference site: ${OUT_DIR}`);
}
