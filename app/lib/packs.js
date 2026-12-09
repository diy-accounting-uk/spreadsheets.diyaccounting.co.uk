// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// packs.js — The packs a business hands to others. Each is a view over what
// the book already answers: the report's figures (each with the entries
// behind it), the VAT returns, the ledger, who owes and is owed, the
// directors' loan account, the history and the documents attached to the
// entries. Nothing here computes a figure of its own beyond adding up what
// it traces.
//
// - compliance: each VAT return box and each CT600 figure traced to its
//   accounts, entries and documents (Schedule 36 FA 2008 lets HMRC ask for
//   the records behind a return);
// - accountant: the year-end handover, by business structure;
// - lender: accounts, management accounts, who owes the business, cash flow,
//   tax overviews;
// - insurer: turnover, wage roll, asset values;
// - dueDiligence: for a buyer or investor.

import { buildFileReportDocument, calculatedResultsFor } from "../bin/export.js";
import { loadTaxDataForBook, productOf } from "./product-workbook.js";
import { productModule } from "./products.js";
import { vatReturnFromResults, isoFromSerial } from "./derivations/vat-return.js";
import { DOCUMENTS_FIELD } from "./diya-gl-documents.js";
import { whoOwesYou, whatYouOwe } from "./diya-gl-owed.js";
import { directorsLoanStatement, dividendsAgainstReserves } from "./directors-loan.js";
import { filingsOf, periodClosesOf, isoDay, VAT_BOXES } from "./diya-gl-filings.js";
import { HISTORY_FIELD, yearEndAdjustments } from "./diya-gl-history.js";
import { IMPORT_LOG_FIELD } from "./diya-gl-import-log.js";
import { isPosted } from "./posting-status.js";

export const PACKS = ["accountant", "compliance", "lender", "insurer", "dueDiligence"];
const VAT_FORMS = 5;
const TRACED_BOXES = ["box1", "box4", "box6", "box7"];
const INVOICE_JOURNALS = new Set(["sales", "purchases"]);
const toPenny = (value) => Math.round(value * 100) / 100;

/**
 * What every pack reads: the book's tax data, its calculated results, and
 * its report with the entries behind each figure.
 * @param {Object} book
 * @param {Array} lines
 * @returns {Promise<{taxData: Object, results: Object, report: Object}>}
 */
export async function packContext(book, lines) {
  const product = productOf(book);
  const taxData = await loadTaxDataForBook(book);
  const results = calculatedResultsFor(book, lines, taxData);
  const report = buildFileReportDocument(book, lines, product, productModule(product), { attribute: true });
  return { taxData, results, report };
}

function periodOf(book) {
  const info = book.documentInfo ?? {};
  return { start: isoDay(info.periodCoveredStart), end: isoDay(info.periodCoveredEnd) };
}

function heading(book, pack, title) {
  return {
    pack,
    title,
    business: book.entityInformation?.organizationIdentifier ?? null,
    product: productOf(book),
    period: periodOf(book),
  };
}

const documentsOf = (lines) => {
  const byEntry = new Map();
  for (const line of lines) {
    for (const document of line[DOCUMENTS_FIELD] || []) {
      byEntry.set(line.entryNumber, [...new Set([...(byEntry.get(line.entryNumber) || []), document.file])]);
    }
  }
  return byEntry;
};

function accountNames(book) {
  const names = new Map();
  for (const accounts of Object.values(book.accounts || {})) {
    for (const [id, account] of Object.entries(accounts || {})) names.set(id, account?.accountMainDescription ?? null);
  }
  return names;
}

// --- Report sections -----------------------------------------------------------

/**
 * The rows of the report's sections, in the order asked, each section the
 * report carries; the ones it does not carry are left out.
 * @param {Object} report - buildFileReportDocument output
 * @param {string[]} ids - section ids, such as published-balance-sheet
 * @returns {Array<{section: string, rows: Array<{key: string, label: string, value: *}>}>}
 */
export function reportSections(report, ids) {
  return ids
    .map((id) => ({
      section: id,
      rows: report.values
        .filter((value) => value.key.startsWith(`section/${id}/`))
        .map(({ key, label, value }) => ({ key, label, value: figureOf(value) })),
    }))
    .filter((section) => section.rows.length > 0);
}

const reportValue = (report, key) => report.values.find((value) => value.key === key);

// A report value as the report prints it: a number where it is one.
const figureOf = (value) => (typeof value === "string" && /^-?\d+(\.\d+)?$/.test(value) ? Number(value) : value);

// --- Tracing -------------------------------------------------------------------

function vatOf(book, line, taxData) {
  if (book.entityInformation?.["diya-gl:vatRegistered"] !== true || !INVOICE_JOURNALS.has(line.sourceJournalID)) return 0;
  if (typeof line.taxAmount === "number") return line.taxAmount;
  const code = line.taxCode ?? "S";
  if (code !== "S" && code !== "R") return 0;
  const rate = typeof line.taxRate === "number" ? line.taxRate : code === "R" ? taxData?.vat?.reduced_rate : taxData?.vat?.standard_rate;
  return typeof rate === "number" ? (line.amount * rate) / (1 + rate) : 0;
}

/**
 * A report figure traced to the accounts its entries post to and to the
 * documents attached to them: each account with its lines, their total and
 * their total net of VAT by each line's tax code (as the VAT return takes
 * it), the figure less that total, and the entries that have no document.
 * A figure that is not a sum of its entries (a profit, a tax charge) differs
 * by its nature; a sum (the turnover) agrees unless the report nets its
 * lines another way.
 * @param {Object} book
 * @param {Array} lines
 * @param {{key: string, label: string, value: number, entryNumbers?: string[]}} figure - a report value
 * @param {Object} taxData
 * @returns {{key: string, label: string, figure: number, entries: number, accounts: Array, accountsNet: number, agrees: boolean,
 *   documents: Array<{entryNumber: string, files: string[]}>, withoutDocuments: number}}
 */
export function traceFigure(book, lines, figure, taxData) {
  const entries = new Set(figure.entryNumbers || []);
  const names = accountNames(book);
  const accounts = new Map();
  for (const line of lines) {
    if (!entries.has(line.entryNumber)) continue;
    const id = String(line.accountMainID);
    const account = accounts.get(id) ?? { account: id, name: names.get(id) ?? null, lines: 0, gross: 0, net: 0 };
    account.lines += 1;
    account.gross += line.amount;
    account.net += line.amount - vatOf(book, line, taxData);
    accounts.set(id, account);
  }
  const traced = [...accounts.values()].map((account) => ({ ...account, gross: toPenny(account.gross), net: toPenny(account.net) }));
  const accountsNet = [...accounts.values()].reduce((total, account) => total + account.net, 0);
  const value = figureOf(figure.value);
  const byEntry = documentsOf(lines);
  const documents = [...entries]
    .filter((entry) => byEntry.has(entry))
    .map((entryNumber) => ({ entryNumber, files: byEntry.get(entryNumber) }));
  return {
    key: figure.key,
    label: figure.label,
    figure: value,
    entries: entries.size,
    accounts: traced,
    accountsNet: toPenny(accountsNet),
    difference: toPenny(value - accountsNet),
    agrees: Math.abs(accountsNet - value) < 0.005,
    documents,
    withoutDocuments: entries.size - documents.length,
  };
}

// --- Compliance ----------------------------------------------------------------

function vatPeriodEnds(book, results) {
  const fromForms = [];
  for (let form = 1; form <= VAT_FORMS; form++) {
    const sheet = Object.entries(results).find(([key]) => key.endsWith(`!VATQtr${form}`))?.[1];
    if (sheet && typeof sheet.G5 === "number" && sheet.G5 > 0) fromForms.push(isoFromSerial(sheet.G5));
  }
  const filed = filingsOf(book)
    .filter((filing) => filing.kind === "vat")
    .map((filing) => filing.periodEnd);
  return [...new Set([...fromForms, ...filed])].sort();
}

// Each entry's figure is to the penny and a box is rounded once from their
// exact sum, so the entries can differ from the box by half a penny each;
// a box in whole pounds adds half a pound more.
const PER_LINE_ROUNDING = 0.005;
const WHOLE_POUND_ROUNDING = 0.5;

function tracedBox(vat, box, byEntry) {
  const entries = vat.lines[box].map((entry) => ({ ...entry, documents: byEntry.get(entry.entryNumber) ?? [] }));
  const accounts = new Map();
  for (const entry of entries) {
    const account = accounts.get(entry.account) ?? { account: entry.account, entries: 0, contributes: 0 };
    account.entries += 1;
    account.contributes += entry.contributes;
    accounts.set(entry.account, account);
  }
  const total = entries.reduce((sum, entry) => sum + entry.contributes, 0);
  const wholePounds = box === "box6" || box === "box7";
  const rounding = vat.boxes[box] - total;
  const allowed = PER_LINE_ROUNDING * entries.length + (wholePounds ? WHOLE_POUND_ROUNDING : 0);
  return {
    figure: vat.boxes[box],
    entries,
    accounts: [...accounts.values()].map((account) => ({ ...account, contributes: toPenny(account.contributes) })),
    total: toPenny(total),
    rounding: toPenny(rounding),
    agrees: Math.abs(rounding) <= allowed + 1e-9,
    withoutDocuments: entries.filter((entry) => entry.documents.length === 0).length,
  };
}

function vatCompliance(book, lines, { taxData, results }) {
  if (book.entityInformation?.["diya-gl:vatRegistered"] !== true)
    return { returns: [], notAnswered: [], note: "The book is not VAT registered." };
  const byEntry = documentsOf(lines);
  const filings = filingsOf(book).filter((filing) => filing.kind === "vat");
  const returns = [];
  const notAnswered = [];
  for (const periodEnd of vatPeriodEnds(book, results)) {
    let vat;
    try {
      vat = vatReturnFromResults(book, lines, taxData, results, { periodEnd });
    } catch (error) {
      notAnswered.push({ periodEnd, reason: error.message });
      continue;
    }
    const boxes = Object.fromEntries(TRACED_BOXES.map((box) => [box, tracedBox(vat, box, byEntry)]));
    boxes.box2 = { figure: vat.boxes.box2, from: "nil: the book records no goods moved between Northern Ireland and the EU" };
    boxes.box3 = { figure: vat.boxes.box3, from: "box1 + box2" };
    boxes.box5 = { figure: vat.boxes.box5, from: "box3 - box4" };
    const filing = filings.find((one) => one.periodEnd === periodEnd);
    returns.push({
      periodStart: vat.periodStart,
      periodEnd,
      dueDate: vat.dueDate,
      scheme: vat.scheme,
      boxes,
      workbookBoxes: vat.workbookBoxes,
      workbookDifference: vat.workbookDifference,
      filed: filing
        ? {
            filedDate: filing.filedDate,
            reference: filing.reference ?? null,
            differs: VAT_BOXES.filter(
              (box) => filing.figures?.[box] !== undefined && toPenny(filing.figures[box]) !== toPenny(vat.boxes[box]),
            ),
          }
        : null,
      notes: vat.notes,
    });
  }
  return { returns, notAnswered };
}

const CT600_SECTION = "ct600-as-filed";
const CT_WORKING_SECTION = "corporation-tax-working-sheet";
const TURNOVER_KEYS = ["section/published-p-l/total-sales-turnover", "section/profit-loss-account/sales-turnover"];

function ct600Compliance(book, lines, { taxData, report }) {
  const boxes = report.values.filter((value) => value.key.startsWith(`section/${CT600_SECTION}/`));
  if (boxes.length === 0) return null;
  const turnover = TURNOVER_KEYS.map((key) => reportValue(report, key)).find(Boolean);
  return {
    boxes: boxes.map((box) => traceFigure(book, lines, box, taxData)),
    bridge: report.values
      .filter((value) => value.key.startsWith(`section/${CT_WORKING_SECTION}/`))
      .map((value) => ({ key: value.key, label: value.label, figure: figureOf(value.value), entries: (value.entryNumbers || []).length })),
    turnover: turnover ? traceFigure(book, lines, turnover, taxData) : null,
  };
}

/**
 * The compliance check pack: each VAT return the book's forms are filled in
 * for (and each one its filings register records), box by box, traced to the
 * entries and accounts whose VAT or value makes it up and to their
 * documents, set against the boxes as filed; and each CT600 box, the
 * working sheet that builds the profit chargeable, and the turnover traced
 * to its accounts.
 * @param {Object} book
 * @param {Array} lines
 * @param {{taxData: Object, results: Object, report: Object}} context - packContext
 * @returns {Object}
 */
export function compliancePack(book, lines, context) {
  return {
    ...heading(book, "compliance", "Compliance check pack"),
    vat: vatCompliance(book, lines, context),
    ct600: ct600Compliance(book, lines, context),
  };
}

// --- Accountant ----------------------------------------------------------------

function structureOf(book) {
  if (productOf(book) === "ltd") return "limitedCompany";
  return book.entityInformation?.["diya-gl:businessStructure"] ?? "soleTrader";
}

const inBook = (item, from, detail) => ({ item, status: "inBook", from, ...(detail !== undefined && { detail }) });
const notInBook = (item, why) => ({ item, status: "notInBook", why });
const foundOrNot = (item, from, detail, found, why) => (found ? inBook(item, from, detail) : notInBook(item, why));

function rowsMatching(report, pattern) {
  return report.values
    .filter((value) => value.key.startsWith("section/") && pattern.test(value.key))
    .map(({ key, label, value }) => ({ key, label, value: figureOf(value) }));
}

function bankLinesWithCode(lines, codes) {
  return lines.filter((line) => line.sourceJournalID === "bank" && codes.includes(line["diya-gl:bankCode"]) && isPosted(line));
}

// How many statement balances the book records, over all its bank accounts.
function statementBalanceCount(book) {
  return Object.values(book["diya-gl:statementBalances"] || {}).reduce((count, recorded) => count + recorded.length, 0);
}

function everyStructureItems(book, lines, context) {
  const { report } = context;
  const { end } = periodOf(book);
  const imports = book[IMPORT_LOG_FIELD] || [];
  const balances = statementBalanceCount(book);
  const invoices = lines.filter((line) => INVOICE_JOURNALS.has(line.sourceJournalID) && isPosted(line));
  const byEntry = documentsOf(lines);
  const owedToYou = whoOwesYou(book, lines, { asOf: end }).open;
  const youOwe = whatYouOwe(book, lines, { asOf: end }).open;
  const stock = rowsMatching(report, /\/stock(\/|$)/);
  const assets = rowsMatching(report, /^section\/fixed-asset-(note|schedule)\//);
  const loans = rowsMatching(report, /loan|hire-purchase|creditors-due-after/);
  const vat = productOf(book) === "ltd" ? vatCompliance(book, lines, context).returns : [];
  const payroll = lines.filter((line) => line.sourceJournalID === "payroll" && isPosted(line));
  const earlier = filingsOf(book).filter((filing) => filing.kind !== "vat" && filing.periodEnd < periodOf(book).start);
  const adjustments = yearEndAdjustments(book, lines);
  return [
    foundOrNot(
      "Every statement for the period",
      "the import log and the recorded statement balances",
      { imports: imports.length, statementBalances: balances },
      imports.length + balances > 0,
      "the book records no statement imported and no statement balance",
    ),
    foundOrNot(
      "Sales and purchase records",
      "the sales and purchase lines and their documents",
      { lines: invoices.length, withDocuments: invoices.filter((line) => byEntry.has(line.entryNumber)).length },
      invoices.length > 0,
      "the book holds no sales or purchase lines",
    ),
    inBook("Who owes the business and whom it owes at the year end", "the open sales and purchases", { asOf: end, owedToYou, youOwe }),
    foundOrNot("Stock", "the report's stock figures", stock, stock.length > 0, "the report carries no stock figure"),
    foundOrNot("Assets bought and sold", "the fixed asset note", assets, assets.length > 0, "the report carries no fixed asset note"),
    foundOrNot(
      "Loans and hire purchase",
      "the report's loan and creditor figures",
      loans,
      loans.length > 0,
      "the report carries no loan figure",
    ),
    productOf(book) === "ltd"
      ? foundOrNot(
          "VAT returns",
          "the VAT returns the book answers",
          vat.map((one) => ({ periodEnd: one.periodEnd, box5: one.boxes.box5.figure })),
          vat.length > 0,
          "the book answers no VAT return",
        )
      : foundOrNot(
          "VAT returns",
          "the report's VAT returns",
          rowsMatching(report, /^section\/vat-returns\//),
          rowsMatching(report, /^section\/vat-returns\//).length > 0,
          "the report carries no VAT return",
        ),
    foundOrNot(
      "Payroll year-end records",
      "the payroll lines",
      { lines: payroll.length, people: new Set(payroll.map((line) => line.detailComment)).size },
      payroll.length > 0,
      "the book holds no payroll lines",
    ),
    foundOrNot(
      "Last year's accounts and returns",
      "the filings register",
      earlier,
      earlier.length > 0,
      "the filings register holds no earlier period",
    ),
    notInBook("HMRC letters", "letters are kept outside the book unless attached to an entry as a document"),
    foundOrNot(
      "Unusual items",
      "the year-end adjustments and their workings",
      adjustments,
      adjustments.length > 0,
      "the book records no year-end adjustment",
    ),
    notInBook("The engagement letter", "the accountant's engagement letter is not part of the book"),
    notInBook("ID checks under the Money Laundering Regulations 2017", "the accountant's checks are not part of the book"),
    notInBook("The signed letter of representation", "the letter is signed outside the book"),
  ];
}

function companyItems(book, lines, { taxData, report }) {
  const statement = directorsLoanStatement(book, lines, taxData);
  const dividends = dividendsAgainstReserves(book, lines, taxData);
  const registers = ["directors", "shareholders", "secretaries", "pscs"].filter(
    (name) => Array.isArray(book[name]) && book[name].length > 0,
  );
  const ctPaid = bankLinesWithCode(lines, ["RT"]);
  const emoluments = rowsMatching(report, /directors-emoluments|directors-wages/);
  const shares = rowsMatching(report, /share-capital|shares-issued/);
  const reference = reportValue(report, "section/business-details/tax-reference-per-ct603-notice");
  return [
    foundOrNot(
      "The registers",
      "the book's registers",
      Object.fromEntries(registers.map((name) => [name, book[name].length])),
      registers.length > 0,
      "the book holds no register",
    ),
    foundOrNot(
      "Minutes and dividend vouchers",
      "the dividends register, each set against the distributable reserves on its day",
      dividends,
      dividends.length > 0,
      "the book records no dividend",
    ),
    foundOrNot(
      "Director's loan movements",
      "the directors' loan account statement",
      {
        broughtForward: statement.broughtForward,
        movements: statement.rows.length,
        carriedForward: statement.carriedForward,
        s455: statement.s455,
      },
      statement.rows.length > 0 || statement.broughtForward !== 0,
      "the directors' loan account has no balance and no movement in the year",
    ),
    foundOrNot("Directors' pay", "the report's directors' pay", emoluments, emoluments.length > 0, "the report carries no directors' pay"),
    foundOrNot("Share issues", "the report's share capital", shares, shares.length > 0, "the report carries no share capital"),
    foundOrNot(
      "Corporation Tax paid",
      "the bank lines coded RT",
      ctPaid.map((line) => ({ entryNumber: line.entryNumber, date: line.postingDate, amount: line.amount })),
      ctPaid.length > 0,
      "the book records no Corporation Tax payment",
    ),
    notInBook("Related parties", "the book does not mark a related party"),
    notInBook("Events after the year end", "the book records none"),
    notInBook("The going concern view", "the directors' view is not part of the book"),
    foundOrNot("The UTR", "the business details", reference?.value, reference !== undefined, "the book states no UTR"),
    notInBook("The authentication code", "the Companies House code is not kept in the book"),
  ];
}

function soleTraderItems(book, lines, { report }) {
  const entity = book.entityInformation ?? {};
  const drawings = bankLinesWithCode(lines, ["DL"]).filter((line) => line.debitCreditCode === "C");
  const capital = bankLinesWithCode(lines, ["DL"]).filter((line) => line.debitCreditCode === "D");
  const privateUse = rowsMatching(report, /private/);
  const total = (list) => toPenny(list.reduce((sum, line) => sum + line.amount, 0));
  return [
    foundOrNot(
      "The NI number",
      "the business details",
      entity["diya-gl:nino"],
      Boolean(entity["diya-gl:nino"]),
      "the book states no NI number",
    ),
    notInBook("The UTR", "the book states no UTR for a sole trader"),
    foundOrNot(
      "Drawings",
      "the bank lines coded DL paid out",
      { lines: drawings.length, total: total(drawings) },
      drawings.length > 0,
      "the book records no drawings",
    ),
    foundOrNot(
      "Capital introduced",
      "the bank lines coded DL paid in",
      { lines: capital.length, total: total(capital) },
      capital.length > 0,
      "the book records no capital introduced",
    ),
    foundOrNot(
      "Private use",
      "the report's private use adjustments",
      privateUse,
      privateUse.length > 0,
      "the report carries no private use adjustment",
    ),
    notInBook("Other income", "income outside the business is not part of the book"),
    notInBook("Payments on account", "the Self Assessment account is kept by HMRC"),
    notInBook("The 2023-24 transition profit", "the transition profit is worked outside the book"),
  ];
}

function partnershipItems(book, lines, structure) {
  const partners = book.partners || [];
  const byPartner = partners.map((partner) => {
    const own = bankLinesWithCode(lines, ["DL"]).filter((line) => line["diya-gl:partnerID"] === partner.partnerID);
    const total = (side) => toPenny(own.filter((line) => line.debitCreditCode === side).reduce((sum, line) => sum + line.amount, 0));
    return {
      partnerID: partner.partnerID,
      name: partner.name,
      profitShare: partner.profitShare,
      drawings: total("C"),
      capitalIntroduced: total("D"),
    };
  });
  const found = partners.length > 0;
  const items = [
    foundOrNot(
      structure === "llp" ? "The members' agreement and profit shares" : "The agreement and profit shares",
      "the partners register",
      byPartner,
      found,
      "the book holds no partners register",
    ),
    foundOrNot(
      "Each partner's capital, current account and drawings",
      "the bank lines coded DL by partner",
      byPartner,
      found,
      "the book holds no partners register",
    ),
    notInBook("The partnership UTR", "the book states no partnership UTR"),
  ];
  if (structure === "llp") {
    items.push(notInBook("Designated members and Companies House details", "the book does not mark designated members"));
  }
  return items;
}

/**
 * The accountant's year-end handover: each item every structure hands over,
 * then the structure's own (a company's registers, minutes, directors' loan
 * and Corporation Tax; a sole trader's drawings and capital; a partnership's
 * or LLP's partners), each found in the book with what the book gives for
 * it, or named as not in the book and why.
 * @param {Object} book
 * @param {Array} lines
 * @param {{taxData: Object, results: Object, report: Object}} context
 * @returns {Object}
 */
export function accountantPack(book, lines, context) {
  const structure = structureOf(book);
  const own =
    structure === "limitedCompany"
      ? companyItems(book, lines, context)
      : structure === "partnership" || structure === "llp"
        ? partnershipItems(book, lines, structure)
        : soleTraderItems(book, lines, context);
  return {
    ...heading(book, "accountant", "Year-end handover for the accountant"),
    structure,
    items: [...everyStructureItems(book, lines, context), ...own],
  };
}

// --- Lender, insurer, due diligence -------------------------------------------

const ACCOUNTS_SECTIONS = [
  "published-p-l",
  "published-balance-sheet",
  "fixed-asset-note",
  "self-assessment-sa103f",
  "self-assessment-sa103s",
  "fixed-asset-schedule",
];
const MANAGEMENT_SECTIONS = ["profit-loss-account", "quarterly-summary"];
const TAX_SECTIONS = ["corporation-tax-working-sheet", "ct600-as-filed", "income-tax-calculation"];

/**
 * The lender pack: the accounts, the management profit and loss, who owes
 * the business (each open sale with its days overdue), the cash flow, and
 * the tax overviews (each VAT return's boxes and the tax computations).
 * @param {Object} book
 * @param {Array} lines
 * @param {{taxData: Object, results: Object, report: Object}} context
 * @returns {Object}
 */
export function lenderPack(book, lines, context) {
  const { report } = context;
  const debtors = whoOwesYou(book, lines, { asOf: periodOf(book).end });
  const vat = productOf(book) === "ltd" ? vatCompliance(book, lines, context).returns : [];
  return {
    ...heading(book, "lender", "Lender pack"),
    parts: [
      { id: "accounts", title: "Accounts", sections: reportSections(report, ACCOUNTS_SECTIONS) },
      { id: "managementAccounts", title: "Management accounts", sections: reportSections(report, MANAGEMENT_SECTIONS) },
      {
        id: "debtors",
        title: "Who owes the business",
        asOf: debtors.asOf,
        open: debtors.open,
        overdue: debtors.overdue,
        items: debtors.items,
      },
      { id: "cashFlow", title: "Cash flow", status: "notInBook", why: "the book has no cash flow report yet" },
      {
        id: "taxOverview",
        title: "Tax overviews",
        vat: vat.map((one) => ({
          periodEnd: one.periodEnd,
          dueDate: one.dueDate,
          boxes: Object.fromEntries(Object.entries(one.boxes).map(([box, traced]) => [box, traced.figure])),
        })),
        sections: reportSections(report, TAX_SECTIONS),
      },
    ],
  };
}

/**
 * The insurer pack: the turnover, the wage roll (the payroll lines' gross
 * pay and the people paid), and the asset values (the fixed assets, stock
 * and cash the balance sheet carries).
 * @param {Object} book
 * @param {Array} lines
 * @param {{report: Object}} context
 * @returns {Object}
 */
export function insurerPack(book, lines, { report }) {
  const payroll = lines.filter((line) => line.sourceJournalID === "payroll" && isPosted(line));
  const turnover = [...TURNOVER_KEYS, "section/profit-loss-account/turnover"].map((key) => reportValue(report, key)).find(Boolean);
  return {
    ...heading(book, "insurer", "Insurer pack"),
    turnover: turnover?.value ?? null,
    wageRoll: {
      gross: toPenny(payroll.reduce((sum, line) => sum + line.amount, 0)),
      people: new Set(payroll.map((line) => line.detailComment)).size,
      lines: payroll.length,
    },
    assets: rowsMatching(report, /^section\/published-balance-sheet\/(fixed-assets|intangible-assets|stock|cash-at-bank)/),
  };
}

/**
 * The due diligence pack for a buyer or investor: the accounts, the filings
 * register and period closes, the history (events by edit, approvals, the
 * year-end adjustments), the book checks, the documents behind the sales and
 * purchase entries, who owes and is owed, and for a company the directors'
 * loan account and the dividends against reserves.
 * @param {Object} book
 * @param {Array} lines
 * @param {{taxData: Object, results: Object, report: Object}} context
 * @returns {Object}
 */
export function dueDiligencePack(book, lines, context) {
  const { report, taxData } = context;
  const { end } = periodOf(book);
  const events = book[HISTORY_FIELD] || [];
  const checks = report.values.filter((value) => value.key.startsWith("check/"));
  const invoiceEntries = new Set(lines.filter((line) => INVOICE_JOURNALS.has(line.sourceJournalID)).map((line) => line.entryNumber));
  const byEntry = documentsOf(lines);
  const company = productOf(book) === "ltd";
  const statement = company ? directorsLoanStatement(book, lines, taxData) : null;
  return {
    ...heading(book, "dueDiligence", "Due diligence pack"),
    accounts: reportSections(report, ACCOUNTS_SECTIONS),
    filings: filingsOf(book).filter((filing) => filing.kind !== "close"),
    periodCloses: periodClosesOf(book),
    history: {
      events: events.length,
      byOp: events.reduce((counts, event) => ({ ...counts, [event.op]: (counts[event.op] ?? 0) + 1 }), {}),
      approvals: lines.filter((line) => line["diya-gl:approvedBy"] !== undefined).length,
      yearEndAdjustments: yearEndAdjustments(book, lines),
    },
    checks: {
      total: checks.length,
      pass: checks.filter((value) => value.value === "pass").length,
      failing: checks
        .filter((value) => value.value !== "pass")
        .map((value) => ({ check: value.key.slice("check/".length), value: value.value })),
    },
    documents: { entries: invoiceEntries.size, withDocuments: [...invoiceEntries].filter((entry) => byEntry.has(entry)).length },
    owed: { owedToYou: whoOwesYou(book, lines, { asOf: end }).open, youOwe: whatYouOwe(book, lines, { asOf: end }).open },
    ...(company && {
      directorsLoan: { broughtForward: statement.broughtForward, carriedForward: statement.carriedForward, s455: statement.s455 },
      dividends: dividendsAgainstReserves(book, lines, taxData),
    }),
  };
}

const BUILDERS = {
  accountant: accountantPack,
  compliance: compliancePack,
  lender: lenderPack,
  insurer: insurerPack,
  dueDiligence: dueDiligencePack,
};

/**
 * A pack by its name.
 * @param {string} name - one of PACKS
 * @param {Object} book
 * @param {Array} lines
 * @param {{taxData: Object, results: Object, report: Object}} context - packContext
 * @returns {Object}
 */
export function buildPack(name, book, lines, context) {
  const builder = BUILDERS[name];
  if (!builder) throw new Error(`"${name}" is not a pack. The packs are: ${PACKS.join(", ")}`);
  return builder(book, lines, context);
}
