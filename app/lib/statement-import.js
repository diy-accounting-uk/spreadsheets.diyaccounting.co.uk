// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// statement-import.js — A bank statement read into a book's bank lines. The
// statement arrives as a bank's export (CSV, Excel, OFX, QIF, CAMT.053,
// MT940) or as a PDF's text: pdf.js's text items for a PDF with a text layer, Tesseract.js's
// words for a scanned page or a screenshot. The caller loads pdf.js or
// Tesseract.js (the browser from the publisher's CDN) and hands this module
// the library or its result, so the engine itself carries neither.
//
// Every route ends in the same two checks before a line is added: the
// statement's opening balance plus its lines must come to its closing
// balance (the balance check), and a line the book already holds from an
// overlapping statement is left out (the overlap check). The lines that pass
// are proposed bank lines, which every total leaves out until the person
// answers them; each can carry a suggested match to the sale or purchase it
// settles (diya-gl-match.js). Each import, accepted or refused, leaves an
// entry in the book's import log (diya-gl-import-log.js) naming the file by
// its SHA-256 digest. Nothing here reads or writes a file.

import presetData from "../data/bank-statement-presets.json" with { type: "json" };
import JSZip from "jszip";
import { buildSheetMap, loadSharedStrings, readCellValue } from "./xlsx-parts.js";
import { addBankLine } from "./diya-gl-edits.js";
import { MATCH_FIELD, suggestMatches, entryKey } from "./diya-gl-match.js";
import { IMPORT_LOG_FIELD, sha256Hex } from "./diya-gl-import-log.js";
import { matchProvisional } from "./provisional-lines.js";
import { UnknownAccountError } from "./unknown-account.js";

export const STATEMENT_FORMATS = ["csv", "xlsx", "ofx", "qif", "camt053", "mt940", "pdf", "image"];
// Records a source connector reads (source-connectors.js), handed over as a
// statement already read: each row's date, amount in pence and description.
export const SOURCE_STATEMENT_FORMATS = ["stripe", "paypal"];

/** The bank presets, one per bank's export and statement layout. */
export const BANK_STATEMENT_PRESETS = presetData.presets;

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const DAY_MS = 86400000;

const pounds = (p) =>
  `${p < 0 ? "-" : ""}£${(Math.abs(p) / 100).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const isoOf = (y, m, d) => `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const dayBefore = (iso) => new Date(Date.parse(`${iso}T00:00:00Z`) - DAY_MS).toISOString().slice(0, 10);
const validDay = (y, m, d) => {
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
};
const fullYear = (y) => (y < 100 ? (y < 70 ? 2000 + y : 1900 + y) : y);

/**
 * A preset by its id.
 * @param {string} id
 * @returns {Object|undefined}
 */
export function bankStatementPreset(id) {
  return BANK_STATEMENT_PRESETS.find((preset) => preset.id === id);
}

// Three numbers with the year last, whose first two are a day and a month in
// an order that the date alone does not always say.
const NUMERIC_DATE = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?$/;

/**
 * A statement whose dates read both ways, day first and month first, with
 * nothing in the file to say which. `question` is what the person is asked:
 * one of the file's own dates and what it is in each order. The answer is
 * the import's dateOrder.
 */
export class StatementDateOrderError extends Error {
  constructor(question) {
    const [dayFirst, monthFirst] = question.choices;
    super(
      `The statement's dates can be read day first or month first: ${question.example} is ${dayFirst.date} or ${monthFirst.date}. Say which it is.`,
    );
    this.name = "StatementDateOrderError";
    this.question = question;
  }
}

/**
 * The one order that a file writes its numeric dates in. A date that is real
 * in one order alone decides it for the whole file. Failing one, the order is
 * the one given, or the bank's own when its preset names it. With none of
 * these, and a date that is another day each way, the person is asked.
 * @param {Array<{text: string, line: number}>} dates - the file's dates with their lines
 * @param {{given?: "dmy"|"mdy"|"ymd", known?: "dmy"|"mdy"|"ymd"}} [options] - given by the person or
 *   the caller; known from the bank's preset
 * @returns {"dmy"|"mdy"}
 * @throws {StatementDateOrderError} when only the person can say
 */
export function statementDateOrder(dates, { given, known } = {}) {
  const deciding = {};
  let undecided;
  for (const { text, line } of dates) {
    const value = String(text ?? "").trim();
    if (!NUMERIC_DATE.test(value)) continue;
    const dmy = parseStatementDate(value, { dateOrder: "dmy", strict: true });
    const mdy = parseStatementDate(value, { dateOrder: "mdy", strict: true });
    if (dmy && mdy && dmy !== mdy) undecided ??= { example: value, line, dmy, mdy };
    if (Boolean(dmy) !== Boolean(mdy)) deciding[dmy ? "dmy" : "mdy"] ??= { value, line };
  }
  const isOrder = (order) => order === "dmy" || order === "mdy";
  const words = { dmy: "day first", mdy: "month first" };
  if (deciding.dmy && deciding.mdy) {
    const [first, second] = ["dmy", "mdy"].sort((a, b) => deciding[a].line - deciding[b].line);
    throw new Error(
      `The file holds dates in two orders: line ${deciding[first].line} (${deciding[first].value}) is ${words[first]} and line ${deciding[second].line} (${deciding[second].value}) is ${words[second]}. Correct line ${deciding[second].line} in the file, or download the statement again`,
    );
  }
  const decided = deciding.dmy ? "dmy" : deciding.mdy ? "mdy" : undefined;
  if (isOrder(given)) {
    if (decided && decided !== given) {
      const { line, value } = deciding[decided];
      throw new Error(`Line ${line} (${value}) is no date with the ${given === "dmy" ? "day" : "month"} first`);
    }
    return given;
  }
  if (decided) return decided;
  if (isOrder(known)) return known;
  if (!undecided) return "dmy";
  throw new StatementDateOrderError({
    name: "dateOrder",
    example: undecided.example,
    line: undecided.line,
    choices: [
      { dateOrder: "dmy", date: undecided.dmy },
      { dateOrder: "mdy", date: undecided.mdy },
    ],
  });
}

/**
 * A statement's date as ISO 8601. Reads 2025-04-30, 20250430 (OFX, with any
 * time after it), 30/04/2025, 30-04-25, 30.04.2025, 30 Apr 2025, 30-Apr-25,
 * 30Apr2025 and 30 April 2025. A numeric date with the day first is read
 * day first unless the order says month first (mdy); a day above 12 settles
 * it either way, unless strict holds the date to the order given: a file's
 * dates have one order, which statementDateOrder settles before any is read.
 * A date without a year ("30 Apr") takes defaultYear.
 * @param {string} text
 * @param {{dateOrder?: "dmy"|"mdy"|"ymd", defaultYear?: number, strict?: boolean}} [options]
 * @returns {string|null}
 */
export function parseStatementDate(text, { dateOrder = "dmy", defaultYear, strict = false } = {}) {
  const value = String(text ?? "").trim();
  if (!value) return null;
  let match = value.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ]\d{1,2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/);
  if (match) return checked(+match[1], +match[2], +match[3]);
  match = value.match(/^(\d{4})(\d{2})(\d{2})(?:\d{0,6}(?:\.\d+)?)?(?:\[.*\])?$/);
  if (match) return checked(+match[1], +match[2], +match[3]);
  match = value.match(NUMERIC_DATE);
  if (match) {
    let [first, second] = [+match[1], +match[2]];
    const year = fullYear(+match[3]);
    const monthFirst = strict ? dateOrder === "mdy" : dateOrder === "mdy" ? first <= 12 || second > 12 : first <= 12 && second > 12;
    if (monthFirst) [first, second] = [second, first];
    return checked(year, second, first);
  }
  match = value.match(/^(\d{1,2})(?:st|nd|rd|th)?[\s-]?([A-Za-z]{3,9})\.?(?:[\s-]?(\d{2}|\d{4}))?$/);
  if (match) {
    const month = MONTHS.indexOf(match[2].slice(0, 3).toLowerCase()) + 1;
    if (month === 0) return null;
    const year = match[3] ? fullYear(+match[3]) : defaultYear;
    if (year === undefined) return null;
    return checked(year, month, +match[1]);
  }
  return null;

  function checked(y, m, d) {
    return validDay(y, m, d) ? isoOf(y, m, d) : null;
  }
}

/**
 * A statement's amount in pence. Reads £1,234.56, -12.00, (12.00), 12.00-,
 * 12.00 CR, 12.00 DR and 1.234,56 (an MT940 or camt comma decimal when
 * commaDecimal is set). CR is money in or a balance in credit; DR is money
 * out or an overdrawn balance.
 * @param {string|number} text
 * @param {{commaDecimal?: boolean}} [options]
 * @returns {number|null}
 */
export function parseStatementAmount(text, { commaDecimal = false } = {}) {
  if (typeof text === "number") return Number.isFinite(text) ? Math.round(text * 100) : null;
  let value = String(text ?? "")
    .trim()
    .replace(/\u2212/g, "-");
  if (!value) return null;
  let sign = 1;
  const suffix = value.match(/\s*(CR|DR|C|D)$/i);
  if (suffix && /\d/.test(value.slice(0, suffix.index))) {
    if (/^D/i.test(suffix[1])) sign = -1;
    value = value.slice(0, suffix.index);
  }
  if (/^\(.*\)$/.test(value)) {
    sign = -sign;
    value = value.slice(1, -1);
  }
  value = value.replace(/£|GBP|\s/gi, "");
  if (value.endsWith("-")) {
    sign = -sign;
    value = value.slice(0, -1);
  }
  if (value.startsWith("-")) {
    sign = -sign;
    value = value.slice(1);
  } else if (value.startsWith("+")) value = value.slice(1);
  value = commaDecimal ? value.replace(/\./g, "").replace(",", ".") : value.replace(/,/g, "");
  // SWIFT writes whole pounds with the comma and nothing after it: 50,
  if (commaDecimal) value = value.replace(/\.$/, "");
  if (!/^\d+(\.\d{1,2})?$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  return sign * (Number(whole) * 100 + Number(fraction.padEnd(2, "0")));
}

/**
 * The format a statement's text is in, from its content and then its name.
 * @param {string} text
 * @param {{fileName?: string}} [options]
 * @returns {"csv"|"xlsx"|"ofx"|"qif"|"camt053"|"mt940"|null}
 */
export function detectStatementFormat(text, { fileName = "" } = {}) {
  const head = String(text ?? "")
    .replace(/^\uFEFF/, "")
    .slice(0, 4000);
  if (/<BkToCstmrStmt\b|camt\.053/i.test(head)) return "camt053";
  if (/OFXHEADER|<OFX>/i.test(head)) return "ofx";
  if (/^\s*!Type:/im.test(head)) return "qif";
  if (/^:20:/m.test(head) && /^:60[FM]:/m.test(head)) return "mt940";
  const extension = fileName.toLowerCase().split(".").pop();
  if (extension === "ofx" || extension === "qfx") return "ofx";
  if (extension === "qif") return "qif";
  if (extension === "sta" || extension === "mt940") return "mt940";
  if (extension === "xml") return "camt053";
  if (extension === "xlsx") return "xlsx";
  if (/[,;\t]/.test(head)) return "csv";
  return null;
}

// --- CSV and Excel -----------------------------------------------------------

const cellColumn = (letters) => [...letters].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;

/**
 * The rows of an Excel statement's sheet: the first sheet, or the one named.
 * Text comes back as strings, numbers (amounts, and dates as Excel serial
 * days) as numbers, and an empty cell as null.
 * @param {Uint8Array|ArrayBuffer} data - the .xlsx file's bytes
 * @param {{sheet?: string}} [options]
 * @returns {Promise<Array<Array<string|number|null>>>}
 */
export async function xlsxStatementRows(data, { sheet } = {}) {
  const zip = await JSZip.loadAsync(data);
  const sheets = await buildSheetMap(zip);
  const names = [...sheets.keys()];
  const name = sheet ?? names[0];
  if (!sheets.has(name)) throw new Error(`The workbook has no sheet "${name}"; it has ${names.join(", ")}`);
  const [sheetXml, strings] = await Promise.all([zip.file(sheets.get(name)).async("string"), loadSharedStrings(zip)]);
  const rows = [];
  for (const [rowXml] of sheetXml.matchAll(/<row\b[^>]*>.*?<\/row>/gs)) {
    const row = [];
    for (const [, letters, number] of rowXml.matchAll(/<c\s+r="([A-Z]+)(\d+)"/g)) {
      const value = readCellValue(rowXml, `${letters}${number}`, strings);
      const index = cellColumn(letters);
      while (row.length < index) row.push(null);
      row[index] = value === "" ? null : value;
    }
    const line = Number(rowXml.match(/^<row\b[^>]*\sr="(\d+)"/)?.[1] ?? rows.length + 1);
    if (row.some((value) => value !== null)) rows.push(onLine(row, line));
  }
  return rows;
}

// A row with the line of the file it starts on, for a message to name. It is
// kept off the row's own cells.
const LINE = Symbol("line");
function onLine(row, line) {
  Object.defineProperty(row, LINE, { value: line });
  return row;
}

/**
 * The rows of a delimited text, with quoted fields, doubled quotes and line
 * breaks inside quotes.
 * @param {string} text
 * @param {string} delimiter
 * @returns {string[][]}
 */
export function csvRows(text, delimiter = ",") {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  const source = String(text).replace(/^\uFEFF/, "");
  let line = 1;
  let startedOn = 1;
  const endRow = () => {
    row.push(field);
    rows.push(onLine(row, startedOn));
    row = [];
    field = "";
  };
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (ch === "\n" || (ch === "\r" && source[i + 1] !== "\n")) line++;
    if (quoted) {
      if (ch === '"' && source[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delimiter) {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && source[i + 1] === "\n") {
        i++;
        line++;
      }
      endRow();
      startedOn = line;
    } else field += ch;
  }
  if (field !== "" || row.length > 0) endRow();
  return rows.filter((r) => r.some((cell) => cell.trim() !== ""));
}

const HEADER_WORDS = {
  date: ["date", "transaction date", "posting date", "booking date", "completed date", "value date"],
  description: ["description", "transaction description", "details", "narrative", "name", "payee", "counter party", "merchant"],
  memo: ["memo", "reference", "payment reference", "notes"],
  amount: ["amount", "value", "amount (gbp)", "transaction amount", "amount gbp"],
  paidIn: ["paid in", "money in", "credit", "credit amount", "credits", "in", "receipts"],
  paidOut: ["paid out", "money out", "debit", "debit amount", "debits", "out", "payments", "withdrawals"],
  balance: ["balance", "running balance", "balance (gbp)", "balance gbp"],
  type: ["type", "transaction type"],
  reference: ["transaction id", "fitid", "id"],
};

const normal = (cell) =>
  String(cell ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");

function delimiterOf(text) {
  const firstLines = String(text).split(/\r?\n/).slice(0, 30).join("\n");
  const counts = [",", ";", "\t"].map((d) => [d, firstLines.split(d).length]);
  return counts.sort((a, b) => b[1] - a[1])[0][0];
}

// A preset's columns found in a row: each named header present, by index.
function presetColumns(preset, row) {
  const cells = row.map(normal);
  const columns = {};
  for (const [role, header] of Object.entries(preset.csv.columns)) {
    const index = cells.indexOf(normal(header));
    if (index < 0) return null;
    columns[role] = index;
  }
  return columns;
}

// Columns found by their usual words, for a bank with no preset.
function genericColumns(row) {
  const cells = row.map(normal);
  const columns = {};
  for (const [role, words] of Object.entries(HEADER_WORDS)) {
    const index = cells.findIndex((cell, i) => words.includes(cell) && !Object.values(columns).includes(i));
    if (index >= 0) columns[role] = index;
  }
  const hasMoney = columns.amount !== undefined || (columns.paidIn !== undefined && columns.paidOut !== undefined);
  return columns.date !== undefined && hasMoney ? columns : null;
}

/**
 * A CSV export read into a statement. The header row is found among the
 * first rows (some banks put account details above it) by a preset's
 * headers, or else by the usual header words.
 * @param {string} text
 * @param {{preset?: string, dateOrder?: "dmy"|"mdy"|"ymd"}} [options]
 * @returns {Object} a statement
 */
export function parseCsvStatement(text, { preset: presetID, dateOrder } = {}) {
  return statementFromRows(csvRows(text, delimiterOf(text)), { preset: presetID, dateOrder, format: "csv" });
}

/**
 * An Excel statement's rows (from xlsxStatementRows) read into a statement,
 * by the same presets and header words as a CSV export. A date cell holding
 * a number is an Excel serial day.
 * @param {Array<Array>} rows
 * @param {{preset?: string, dateOrder?: "dmy"|"mdy"|"ymd"}} [options]
 * @returns {Object} a statement
 */
export function parseXlsxStatement(rows, { preset: presetID, dateOrder } = {}) {
  return statementFromRows(rows, { preset: presetID, dateOrder, format: "xlsx" });
}

const EXCEL_EPOCH_SERIAL = 25569;
const MONEY_ROLES = ["amount", "paidIn", "paidOut", "balance"];
const excelSerialDay = (serial) => new Date(Math.round((serial - EXCEL_EPOCH_SERIAL) * DAY_MS)).toISOString().slice(0, 10);

const isPounds = (currency) => /^(GBP|£)$/i.test(currency);

function statementFromRows(rows, { preset: presetID, dateOrder, format }) {
  const what = format === "csv" ? "CSV" : "sheet";
  const candidates = presetID ? [bankStatementPreset(presetID)] : BANK_STATEMENT_PRESETS.filter((preset) => preset.csv);
  if (presetID && !candidates[0]) throw new Error(`No bank preset has the id "${presetID}"`);
  let header;
  for (let i = 0; i < Math.min(rows.length, 25) && !header; i++) {
    for (const preset of candidates) {
      const columns = presetColumns(preset, rows[i]);
      if (columns) {
        header = { index: i, columns, preset };
        break;
      }
    }
    if (!header && !presetID) {
      const columns = genericColumns(rows[i]);
      if (columns) header = { index: i, columns };
    }
  }
  if (!header) {
    throw new Error(
      presetID
        ? `The ${what} has no header row with the ${bankStatementPreset(presetID).name} columns`
        : `The ${what} has no header row naming a date and an amount (or paid in and paid out)`,
    );
  }
  const { columns } = header;
  const currencyColumn = rows[header.index].map(normal).findIndex((cell) => cell === "currency" || cell === "currency code");
  const body = rows.slice(header.index + 1);
  const order = statementDateOrder(
    body.map((row, index) => ({ text: row[columns.date], line: row[LINE] ?? header.index + index + 2 })),
    { given: dateOrder, known: header.preset?.csv.dateOrder },
  );
  const raw = (row, role) => (columns[role] === undefined ? undefined : row[columns[role]]);
  const cell = (row, role) => {
    const value = raw(row, role);
    if (typeof value === "number") return MONEY_ROLES.includes(role) ? value.toFixed(2) : String(value);
    return String(value ?? "").trim();
  };
  const statementRows = [];
  const unreadRows = [];
  const moneyCells = ["amount", "paidIn", "paidOut"].filter((role) => columns[role] !== undefined);
  for (const [index, row] of body.entries()) {
    const dateCell = raw(row, "date");
    const date =
      typeof dateCell === "number"
        ? excelSerialDay(dateCell)
        : parseStatementDate(String(dateCell ?? "").trim(), { dateOrder: order, strict: true });
    const line = row[LINE] ?? header.index + index + 2;
    const written = moneyCells.map((role) => cell(row, role)).filter(Boolean);
    const badAmount = written.find((text) => parseStatementAmount(text) === null);
    if (written.length > 0 && !date) unreadRows.push({ line, text: cell(row, "date"), what: "date" });
    else if (badAmount) unreadRows.push({ line, text: badAmount, what: "amount" });
    if (!date) continue;
    let amount;
    if (columns.amount !== undefined) amount = parseStatementAmount(cell(row, "amount"));
    else {
      const paidIn = parseStatementAmount(cell(row, "paidIn")) || 0;
      const paidOut = parseStatementAmount(cell(row, "paidOut")) || 0;
      amount = Math.abs(paidIn) - Math.abs(paidOut);
    }
    // A row that moves no money (a balance brought forward) is no line.
    if (!amount) continue;
    const balance = columns.balance === undefined ? undefined : parseStatementAmount(cell(row, "balance"));
    const description = cell(row, "description") || cell(row, "memo") || cell(row, "type");
    // A fee the bank takes beside the amount (Revolut) is its own line, and
    // the balance printed after both sits on it.
    const fee = Math.abs(parseStatementAmount(cell(row, "fee")) || 0);
    const printed = [
      rowOf({
        date,
        amount,
        description,
        memo: cell(row, "description") ? cell(row, "memo") : "",
        type: cell(row, "type"),
        reference: cell(row, "reference"),
        balance: fee ? undefined : (balance ?? undefined),
      }),
    ];
    if (fee) {
      printed.push(
        rowOf({
          date,
          amount: -fee,
          description: `Fee: ${description}`,
          type: "Fee",
          reference: cell(row, "reference") && `${cell(row, "reference")}-FEE`,
          balance: balance ?? undefined,
        }),
      );
    }
    statementRows.push(printed);
  }
  const currencies = currencyColumn < 0 ? [] : body.map((row) => String(row[currencyColumn] ?? "").trim()).filter(Boolean);
  const currency = currencies.find((one) => !isPounds(one)) ?? currencies[0];
  return withRunningBalances({
    format,
    preset: header.preset?.id,
    ...(currency && { currency }),
    unreadRows,
    rows: chronological(statementRows).flat(),
  });
}

function rowOf({ date, amount, description, memo, type, reference, balance }) {
  return {
    date,
    amount,
    description: String(description || "").trim() || (amount >= 0 ? "Money in" : "Money out"),
    ...(memo && { memo: String(memo).trim() }),
    ...(type && { type: String(type).trim() }),
    ...(reference && { reference: String(reference).trim() }),
    ...(balance !== undefined && balance !== null && { balance }),
  };
}

// Statement rows oldest first. An export newest first is turned round whole,
// so rows on one day keep the order the bank printed them in. A CSV hands in
// each printed row's lines as one group, so a row and its fee stay in order.
// One whose first and last rows share a day says its order by its running
// balance alone.
function chronological(rows) {
  if (rows.length < 2) return rows;
  const [first, last] = [rows[0], rows[rows.length - 1]].map((row) => (Array.isArray(row) ? row[0].date : row.date));
  const turned = [...rows].reverse();
  if (first > last) return turned;
  return first === last && !balancesRun(rows.flat()) && balancesRun(turned.flat()) ? turned : rows;
}

const balancesRun = (rows) =>
  rows.every((row, index) => {
    const before = rows[index - 1]?.balance;
    return before === undefined || row.balance === undefined || before + row.amount === row.balance;
  });

// A statement whose rows carry a running balance has its opening and closing
// balance from them: the first row's balance less its amount, and the last
// row's balance. The balance check then rests on every row's running
// balance agreeing with the one before it plus its amount.
function withRunningBalances(statement) {
  const { rows } = statement;
  if (statement.openingBalance === undefined && rows.length > 0 && rows[0].balance !== undefined) {
    statement.openingBalance = rows[0].balance - rows[0].amount;
    statement.openingSource = "runningBalance";
  }
  const last = rows[rows.length - 1];
  if (statement.closingBalance === undefined && last?.balance !== undefined) statement.closingBalance = last.balance;
  return statement;
}

// --- OFX -------------------------------------------------------------------

const ofxField = (block, tag) => {
  const match = block.match(new RegExp(`<${tag}>([^<\\r\\n]*)`, "i"));
  return match ? withoutEntities(match[1]).trim() : undefined;
};

/**
 * An OFX or QFX download (SGML or XML) read into a statement. OFX states
 * only a ledger balance; the opening balance comes from the book or the
 * person, so the balance check has a figure the download itself did not
 * produce.
 * @param {string} text
 * @returns {Object} a statement
 */
export function parseOfxStatement(text) {
  const source = String(text);
  const blocks = source.match(/<STMTTRN>[\s\S]*?(?=<\/STMTTRN>|<STMTTRN>|<\/BANKTRANLIST>)/gi) || [];
  const rows = blocks.map((block) =>
    rowOf({
      date: parseStatementDate(ofxField(block, "DTPOSTED")),
      amount: parseStatementAmount(ofxField(block, "TRNAMT")),
      description: ofxField(block, "NAME") || ofxField(block, "MEMO"),
      memo: ofxField(block, "NAME") ? ofxField(block, "MEMO") : "",
      type: ofxField(block, "TRNTYPE"),
      reference: ofxField(block, "FITID"),
    }),
  );
  const ledger = source.match(/<LEDGERBAL>[\s\S]*?(?=<\/LEDGERBAL>|<AVAILBAL>|<\/STMTRS>)/i)?.[0];
  const statement = {
    format: "ofx",
    rows: chronological(rows.filter((row) => row.date && row.amount !== null)),
    accountIdentifier: ofxField(source, "ACCTID"),
    currency: ofxField(source, "CURDEF"),
    startDate: parseStatementDate(ofxField(source, "DTSTART")) || undefined,
    endDate: parseStatementDate(ofxField(source, "DTEND")) || undefined,
  };
  if (ledger) {
    statement.closingBalance = parseStatementAmount(ofxField(ledger, "BALAMT"));
    statement.closingDate = parseStatementDate(ofxField(ledger, "DTASOF")) || undefined;
  }
  return statement;
}

// --- QIF -------------------------------------------------------------------

/**
 * A QIF file read into a statement. QIF states no balances.
 * @param {string} text
 * @param {{dateOrder?: "dmy"|"mdy"}} [options]
 * @returns {Object} a statement
 */
export function parseQifStatement(text, { dateOrder } = {}) {
  const records = [];
  let record = {};
  String(text)
    .split(/\r?\n/)
    .forEach((raw, index) => {
      const line = raw.trim();
      if (!line || line.startsWith("!")) return;
      if (line === "^") {
        if (record.D && (record.T || record.U)) records.push(record);
        record = {};
        return;
      }
      record[line[0]] = line.slice(1).trim();
      if (line[0] === "D") Object.assign(record, { D: record.D.replace(/'/g, "/"), line: index + 1 });
    });
  const order = statementDateOrder(
    records.map((one) => ({ text: one.D, line: one.line })),
    { given: dateOrder },
  );
  const unreadRows = [];
  const rows = records.map((one) => {
    const date = parseStatementDate(one.D, { dateOrder: order, strict: true });
    const amount = parseStatementAmount(one.T || one.U);
    if (!date) unreadRows.push({ line: one.line, text: one.D, what: "date" });
    else if (amount === null) unreadRows.push({ line: one.line, text: one.T || one.U, what: "amount" });
    return rowOf({
      date,
      amount,
      description: one.P || one.M,
      memo: one.P ? one.M : "",
      reference: one.N,
    });
  });
  return { format: "qif", unreadRows, rows: chronological(rows.filter((row) => row.date && row.amount !== null)) };
}

/**
 * Text with its markup taken out, for reading a statement or a document,
 * never for writing HTML. Tags are removed until the text stops changing,
 * so one split by another (<scr<b>ipt>) cannot close up into a tag, and
 * any '<' or '>' still left goes too.
 * @param {string} text
 * @param {string} [replacement] - what stands in for each tag; "" by default
 * @returns {string}
 */
export function textWithoutTags(text, replacement = "") {
  let current = String(text);
  let previous;
  do {
    previous = current;
    current = current.replace(/<[^<>]*>/g, replacement);
  } while (current !== previous);
  return current.replace(/[<>]/g, "");
}

// --- CAMT.053 --------------------------------------------------------------

const xmlElements = (xml, name) => {
  const pattern = new RegExp(`<(?:\\w+:)?${name}\\b[^>]*>([\\s\\S]*?)</(?:\\w+:)?${name}>`, "g");
  return [...String(xml).matchAll(pattern)].map((m) => m[1]);
};
const XML_NAMES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const withoutEntities = (text) =>
  text.replace(/&(?:#(\d+)|#x([0-9a-f]+)|(amp|lt|gt|quot|apos));/gi, (written, decimal, hex, name) => {
    if (name) return XML_NAMES[name.toLowerCase()];
    const code = decimal ? Number(decimal) : parseInt(hex, 16);
    return code <= 0x10ffff ? String.fromCodePoint(code) : written;
  });
const xmlText = (xml, ...path) => {
  let scope = [xml];
  for (const name of path) scope = scope.flatMap((part) => xmlElements(part, name));
  return scope[0] === undefined ? undefined : withoutEntities(textWithoutTags(scope[0])).trim();
};

/**
 * An ISO 20022 camt.053 bank-to-customer statement read into a statement:
 * the opening (OPBD, or PRCD) and closing (CLBD) booked balances and every
 * booked entry. A bank can put one Stmt a day in a file: they are joined in
 * the order of their days when each opens on the balance the one before it
 * closes on, and the file is refused when they do not join.
 * @param {string} text
 * @returns {Object} a statement
 */
export function parseCamt053Statement(text) {
  const statements = xmlElements(text, "Stmt").map(camt053Stmt);
  if (statements.length === 0) throw new Error("The camt.053 file holds no Stmt element");
  const dayOf = (one) => one.openingDate || one.closingDate || one.rows[0]?.date || "";
  const ordered = statements.sort((a, b) => dayOf(a).localeCompare(dayOf(b)) || (a.closingDate || "").localeCompare(b.closingDate || ""));
  return ordered.reduce((joined, next) => {
    const refusal = `The file holds ${ordered.length} statements that do not join`;
    if (next.accountIdentifier !== joined.accountIdentifier) {
      throw new Error(
        `${refusal}: one is of account ${joined.accountIdentifier} and one of ${next.accountIdentifier}. Import a file for each account`,
      );
    }
    if (joined.closingBalance === undefined || next.openingBalance === undefined) {
      throw new Error(`${refusal}: one of them does not give its balance`);
    }
    if (joined.closingBalance !== next.openingBalance) {
      throw new Error(
        `${refusal}: the one to ${joined.closingDate} closes at ${pounds(joined.closingBalance)} and the next, from ${next.openingDate}, opens at ${pounds(next.openingBalance)}. A day may be missing from the file`,
      );
    }
    const { closingBalance, closingDate, ...rest } = joined;
    return {
      ...rest,
      rows: [...joined.rows, ...next.rows],
      ...(next.closingBalance !== undefined && { closingBalance: next.closingBalance, closingDate: next.closingDate }),
    };
  });
}

function camt053Stmt(stmt) {
  const balances = xmlElements(stmt, "Bal").map((bal) => {
    const sign = xmlText(bal, "CdtDbtInd") === "DBIT" ? -1 : 1;
    return {
      code: xmlText(bal, "Tp", "CdOrPrtry", "Cd"),
      amount: sign * parseStatementAmount(xmlText(bal, "Amt")),
      // <Dt><Dt>…</Dt></Dt> nests one name in itself, so the outer Dt's text is the day.
      date: parseStatementDate(xmlText(bal, "Dt")),
    };
  });
  const opening = balances.find((b) => b.code === "OPBD") || balances.find((b) => b.code === "PRCD");
  const closing = balances.find((b) => b.code === "CLBD");
  const rows = xmlElements(stmt, "Ntry")
    .filter((entry) => (xmlText(entry, "Sts", "Cd") || xmlText(entry, "Sts") || "BOOK") === "BOOK")
    .map((entry) => {
      const sign = xmlText(entry, "CdtDbtInd") === "DBIT" ? -1 : 1;
      const party = sign > 0 ? xmlText(entry, "RltdPties", "Dbtr", "Nm") : xmlText(entry, "RltdPties", "Cdtr", "Nm");
      return rowOf({
        date: parseStatementDate(xmlText(entry, "BookgDt", "Dt") || xmlText(entry, "BookgDt", "DtTm")),
        amount: sign * parseStatementAmount(xmlText(entry, "Amt")),
        description: party || xmlText(entry, "AddtlNtryInf") || xmlText(entry, "RmtInf", "Ustrd"),
        memo: party ? xmlText(entry, "RmtInf", "Ustrd") || xmlText(entry, "AddtlNtryInf") : "",
        reference: xmlText(entry, "AcctSvcrRef") || xmlText(entry, "NtryRef"),
      });
    });
  return {
    format: "camt053",
    rows: chronological(rows.filter((row) => row.date && row.amount !== null)),
    accountIdentifier: xmlText(stmt, "Acct", "Id", "IBAN") || xmlText(stmt, "Acct", "Id", "Othr", "Id"),
    currency: stmt.match(/<(?:\w+:)?Amt\b[^>]*Ccy="([A-Z]{3})"/)?.[1],
    ...(opening && { openingBalance: opening.amount, openingDate: opening.date, openingSource: "statement" }),
    ...(closing && { closingBalance: closing.amount, closingDate: closing.date }),
  };
}

// --- MT940 -----------------------------------------------------------------

function mt940Balance(value) {
  const match = String(value).match(/^([CD])(\d{6})([A-Z]{3})([\d,]+)/);
  if (!match) return undefined;
  const sign = match[1] === "D" ? -1 : 1;
  const yymmdd = match[2];
  return {
    amount: sign * parseStatementAmount(match[4], { commaDecimal: true }),
    date: parseStatementDate(`20${yymmdd}`),
    currency: match[3],
  };
}

/**
 * A SWIFT MT940 statement read into a statement: :60F:/:60M: opening, :61:
 * entries with their :86: narrative, :62F:/:62M: closing.
 * @param {string} text
 * @returns {Object} a statement
 */
export function parseMt940Statement(text) {
  const fields = [];
  for (const raw of String(text).split(/\r?\n/)) {
    const tag = raw.match(/^:(\d{2}[A-Z]?):(.*)$/);
    if (tag) fields.push({ tag: tag[1], value: tag[2] });
    else if (fields.length > 0 && raw.trim() && raw.trim() !== "-") fields[fields.length - 1].value += `\n${raw}`;
  }
  const statement = { format: "mt940", rows: [] };
  let current;
  for (const { tag, value } of fields) {
    if (tag === "25") statement.accountIdentifier = value.trim();
    else if ((tag === "60F" || tag === "60M") && statement.openingBalance === undefined) {
      const balance = mt940Balance(value);
      if (balance) {
        Object.assign(statement, {
          openingBalance: balance.amount,
          openingDate: balance.date,
          currency: balance.currency,
          openingSource: "statement",
        });
      }
    } else if (tag === "62F" || tag === "62M") {
      const balance = mt940Balance(value);
      if (balance) Object.assign(statement, { closingBalance: balance.amount, closingDate: balance.date });
    } else if (tag === "61") {
      const match = value.match(/^(\d{6})(\d{4})?(R?[CD])([A-Z])?([\d,]+)N?([A-Z0-9]{3})?([^\n/]*)(?:\/\/([^\n]*))?/);
      if (!match) continue;
      const amount = parseStatementAmount(match[5], { commaDecimal: true });
      const sign = match[3] === "C" || match[3] === "RD" ? 1 : -1;
      const reference = [match[8], match[7]].map((part) => (part || "").trim()).find((part) => part && part !== "NONREF");
      current = {
        date: parseStatementDate(`20${match[1]}`),
        amount: sign * amount,
        reference: reference || "",
        description: "",
      };
      statement.rows.push(current);
    } else if (tag === "86" && current) {
      current.description = value
        .replace(/\n/g, " ")
        .replace(/\?\d{2}/g, " ")
        .replace(/\s+/g, " ")
        .trim();
    }
  }
  statement.rows = statement.rows.filter((row) => row.date && row.amount !== null).map((row) => rowOf(row));
  return statement;
}

// --- PDF and scanned pages (S4) ---------------------------------------------

/**
 * The text items of a PDF statement, read with pdf.js. pdf.js is passed in
 * (the browser loads it from the publisher's CDN). Each item's y is measured
 * from the top of its page, so rows read top to bottom.
 * @param {{getDocument: Function}} pdfjs - the pdf.js library
 * @param {Uint8Array|ArrayBuffer} data - the PDF's bytes
 * @returns {Promise<Array<Array<{str: string, x: number, y: number, width: number}>>>} items per page
 */
export async function pdfTextItems(pdfjs, data) {
  const document = await pdfjs.getDocument({ data }).promise;
  const pages = [];
  for (let number = 1; number <= document.numPages; number++) {
    const page = await document.getPage(number);
    const { height } = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    pages.push(
      content.items
        .filter((item) => typeof item.str === "string" && item.str.trim() !== "")
        .map((item) => ({ str: item.str, x: item.transform[4], y: height - item.transform[5], width: item.width || 0 })),
    );
  }
  return pages;
}

/**
 * The words Tesseract.js read from a scanned statement page or a screenshot,
 * as text items. Takes a recognize() result with its words, either flat
 * (data.words) or nested in blocks, paragraphs and lines.
 * @param {Object} result - Tesseract.js recognize() result, or its data
 * @returns {Array<{str: string, x: number, y: number, width: number}>} one page of items
 */
export function ocrTextItems(result) {
  const data = result?.data ?? result;
  let words = data?.words;
  if (!words) {
    words = (data?.blocks || []).flatMap((block) =>
      (block.paragraphs || []).flatMap((paragraph) => (paragraph.lines || []).flatMap((line) => line.words || [])),
    );
  }
  return words
    .filter((word) => String(word.text ?? "").trim() !== "")
    .map((word) => ({ str: word.text, x: word.bbox.x0, y: word.bbox.y1, width: word.bbox.x1 - word.bbox.x0 }));
}

const PDF_COLUMN_WORDS = {
  paidOut: ["paid out", "money out", "payments", "withdrawals", "debit", "debits", "out"],
  paidIn: ["paid in", "money in", "receipts", "deposits", "credit", "credits", "in"],
  balance: ["balance"],
};
const OPENING_LABELS = ["brought forward", "opening balance", "start balance", "previous balance", "balance from previous"];
const CLOSING_LABELS = ["carried forward", "closing balance", "end balance", "balance at end", "new balance"];

// Items grouped into rows: those whose y lie within the tolerance of a row's
// first item share it, read left to right.
function textRows(items) {
  const sorted = [...items].sort((a, b) => a.y - b.y || a.x - b.x);
  const rows = [];
  for (const item of sorted) {
    const row = rows[rows.length - 1];
    if (row && Math.abs(item.y - row.y) <= 3) row.items.push(item);
    else rows.push({ y: item.y, items: [item] });
  }
  for (const row of rows) row.items.sort((a, b) => a.x - b.x);
  return rows;
}

// Split items into words so "30 Apr 25 Tesco" in one item reads as tokens,
// each with its own x estimated along the item's width.
function tokensOf(row) {
  const tokens = [];
  for (const item of row.items) {
    const parts = item.str.split(/(\s+)/);
    const charWidth = item.width && item.str.length ? item.width / item.str.length : 5;
    let offset = 0;
    for (const part of parts) {
      if (part.trim()) tokens.push({ text: part, x: item.x + offset * charWidth, right: item.x + (offset + part.length) * charWidth });
      offset += part.length;
    }
  }
  return tokens;
}

function headerColumns(tokens) {
  const text = tokens.map((t) => t.text.toLowerCase());
  const found = {};
  for (const [role, words] of Object.entries(PDF_COLUMN_WORDS)) {
    for (const phrase of words) {
      const parts = phrase.split(" ");
      for (let i = 0; i + parts.length <= text.length; i++) {
        if (parts.every((part, k) => text[i + k] === part)) {
          const used = Object.values(found).some((col) => col.start <= i + parts.length - 1 && col.end >= i);
          if (used) continue;
          found[role] = {
            start: i,
            end: i + parts.length - 1,
            right: tokens[i + parts.length - 1].right,
            centre: (tokens[i].x + tokens[i + parts.length - 1].right) / 2,
          };
          break;
        }
      }
      if (found[role]) break;
    }
  }
  return found.balance && (found.paidIn || found.paidOut) ? found : null;
}

// The column an amount sits in: the header whose right edge is nearest the
// amount's right edge (statements right-align their figures).
function columnOf(token, columns) {
  let best;
  for (const [role, column] of Object.entries(columns)) {
    const distance = Math.abs(column.right - token.right);
    if (!best || distance < best.distance) best = { role, distance };
  }
  return best.role;
}

function leadingDate(tokens, options) {
  for (let take = 3; take >= 1; take--) {
    if (tokens.length < take) continue;
    const date = parseStatementDate(
      tokens
        .slice(0, take)
        .map((t) => t.text)
        .join(" "),
      options,
    );
    if (date) return { date, take };
  }
  return null;
}

/**
 * A statement read from page text items (pdf.js or Tesseract.js). The header
 * row naming paid out, paid in and balance places the money columns; a row
 * starting with a date starts a transaction, a row with an amount and no date
 * takes the last date, and a row with neither continues the transaction
 * before it. The brought forward and carried forward rows give the opening
 * and closing balances. A date printed without its year takes the year of
 * the latest full date on the statement, a year earlier for a later month.
 * @param {Array<Array<{str: string, x: number, y: number, width?: number}>>} pages
 * @param {{preset?: string, dateOrder?: "dmy"|"mdy", format?: "pdf"|"image"}} [options]
 * @returns {Object} a statement
 */
export function parseStatementText(pages, { preset: presetID, dateOrder: given, format = "pdf" } = {}) {
  const preset = presetID ? bankStatementPreset(presetID) : undefined;
  if (presetID && !preset) throw new Error(`No bank preset has the id "${presetID}"`);
  const openingLabels = [...(preset?.pdf?.openingLabels || []), ...OPENING_LABELS];
  const closingLabels = [...(preset?.pdf?.closingLabels || []), ...CLOSING_LABELS];
  const pageRows = pages.map((items) => textRows(items).map((row) => tokensOf(row)));
  const dateOrder = statementDateOrder(
    pageRows.flat().flatMap((tokens, index) => tokens.map((token) => ({ text: token.text, line: index + 1 }))),
    { given, known: preset?.csv?.dateOrder },
  );

  // A date that parses with no default year printed its own year.
  let latest;
  for (const tokens of pageRows.flat()) {
    for (let i = 0; i < tokens.length; i++) {
      const found = leadingDate(tokens.slice(i), { dateOrder, strict: true });
      if (found && (!latest || found.date > latest)) latest = found.date;
    }
  }
  const latestYear = latest ? Number(latest.slice(0, 4)) : undefined;
  const latestMonth = latest ? Number(latest.slice(5, 7)) : undefined;
  const dateIn = (tokens) => {
    const printed = leadingDate(tokens, { dateOrder, strict: true });
    if (printed || latestYear === undefined) return printed;
    const found = leadingDate(tokens, { dateOrder, strict: true, defaultYear: latestYear });
    if (found && Number(found.date.slice(5, 7)) > latestMonth) found.date = `${latestYear - 1}${found.date.slice(4)}`;
    return found;
  };

  const statement = { format, ...(preset && { preset: preset.id }), rows: [] };
  let columns;
  let lastDate;
  let current;
  for (const rowsOfPage of pageRows) {
    for (const tokens of rowsOfPage) {
      const header = headerColumns(tokens);
      if (header) {
        columns = header;
        current = undefined;
        continue;
      }
      if (!columns) continue;
      const text = tokens
        .map((t) => t.text)
        .join(" ")
        .toLowerCase();
      const amounts = tokens
        .map((token, index) => ({ token, index, pence: parseStatementAmount(token.text) }))
        .filter(({ token, pence }) => pence !== null && /[.,]\d{2}(?:\s*(?:CR|DR))?$/i.test(token.text));
      const moneyRight = Math.min(...Object.values(columns).map((c) => c.centre)) - 40;
      const money = amounts.filter(({ token }) => token.x >= moneyRight);
      const byColumn = {};
      for (const one of money) byColumn[columnOf(one.token, columns)] = one.pence;

      const label = (labels) => labels.some((l) => text.includes(l));
      if (label(openingLabels) && byColumn.balance !== undefined) {
        if (statement.openingBalance === undefined) {
          statement.openingBalance = byColumn.balance;
          statement.openingSource = "statement";
        }
        const dated = dateIn(tokens);
        if (dated) lastDate = dated.date;
        current = undefined;
        continue;
      }
      if (label(closingLabels) && byColumn.balance !== undefined) {
        statement.closingBalance = byColumn.balance;
        current = undefined;
        continue;
      }

      const dated = dateIn(tokens);
      if (dated) lastDate = dated.date;
      const firstMoney = money.length ? money[0].index : tokens.length;
      const descriptionTokens = tokens.slice(dated ? dated.take : 0, firstMoney).map((t) => t.text);
      const amount =
        byColumn.paidIn !== undefined
          ? Math.abs(byColumn.paidIn)
          : byColumn.paidOut !== undefined
            ? -Math.abs(byColumn.paidOut)
            : undefined;
      if (amount !== undefined && lastDate) {
        current = {
          date: lastDate,
          amount,
          description: descriptionTokens.join(" "),
          ...(byColumn.balance !== undefined && { balance: byColumn.balance }),
        };
        statement.rows.push(current);
      } else if (amount === undefined && current && descriptionTokens.length && !dated) {
        current.description = `${current.description} ${descriptionTokens.join(" ")}`.trim();
      } else if (amount === undefined) {
        current = undefined;
      }
    }
  }
  statement.rows = statement.rows.map((row) => rowOf(row));
  if (statement.rows.length === 0) throw new Error("No statement lines were found under a header naming paid out, paid in and balance");
  return statement;
}

// --- The checks ---------------------------------------------------------

/**
 * The balance check: the statement's opening balance plus its lines against
 * its closing balance, and each row's running balance against the one before
 * it plus its amount.
 * @param {Object} statement
 * @returns {{state: "agrees"|"differs"|"unknown", openingBalance?: number, closingBalance?: number,
 *   linesTotal: number, difference?: number, runningBreaks: Array, openingSource?: string, message: string}}
 *   amounts in pounds
 */
export function statementBalanceCheck(statement) {
  const total = statement.rows.reduce((sum, row) => sum + row.amount, 0);
  const runningBreaks = [];
  let previous = statement.openingBalance;
  statement.rows.forEach((row, index) => {
    if (row.balance === undefined) {
      previous = previous === undefined ? undefined : previous + row.amount;
      return;
    }
    if (previous !== undefined && previous + row.amount !== row.balance) {
      runningBreaks.push({ row: index, date: row.date, expected: (previous + row.amount) / 100, shown: row.balance / 100 });
    }
    previous = row.balance;
  });
  const base = { linesTotal: total / 100, runningBreaks, ...(statement.openingSource && { openingSource: statement.openingSource }) };
  if (statement.openingBalance === undefined || statement.closingBalance === undefined) {
    const missing = [statement.openingBalance === undefined && "opening", statement.closingBalance === undefined && "closing"]
      .filter(Boolean)
      .join(" and ");
    return {
      state: "unknown",
      ...base,
      ...(statement.openingBalance !== undefined && { openingBalance: statement.openingBalance / 100 }),
      ...(statement.closingBalance !== undefined && { closingBalance: statement.closingBalance / 100 }),
      message: `The statement does not give its ${missing} balance. Enter it from the statement to check the lines before they are added.`,
    };
  }
  const reached = statement.openingBalance + total;
  const difference = statement.closingBalance - reached;
  const amounts = {
    openingBalance: statement.openingBalance / 100,
    closingBalance: statement.closingBalance / 100,
    difference: difference / 100,
  };
  if (difference !== 0) {
    return {
      state: "differs",
      ...base,
      ...amounts,
      message: `The opening balance ${pounds(statement.openingBalance)} and the lines (${pounds(total)}) come to ${pounds(reached)}, but the closing balance is ${pounds(statement.closingBalance)}: ${pounds(Math.abs(difference))} apart.`,
    };
  }
  if (runningBreaks.length > 0) {
    const first = runningBreaks[0];
    return {
      state: "differs",
      ...base,
      ...amounts,
      message: `The running balance on ${first.date} shows ${pounds(Math.round(first.shown * 100))}, but the balance before it and the line come to ${pounds(Math.round(first.expected * 100))}.`,
    };
  }
  return { state: "agrees", ...base, ...amounts, message: `They agree: ${pounds(statement.closingBalance)}.` };
}

const signedPence = (line) => Math.round(Number(line.amount) * 100) * (line.debitCreditCode === "D" ? 1 : -1);

// The days apart one payment can be dated by two statements: its transaction
// day on one and its cleared day on the other.
const CLEARING_DAYS = 3;

const plainText = (text) =>
  String(text ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const daysApart = (a, b) => Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / DAY_MS;

/**
 * The overlap check: the statement rows the book already holds, from a
 * statement that overlaps this one, on the same bank account. A row is held
 * when an uncancelled bank line on the account, other than a provisional
 * one, has its date, amount, direction and description. A bank gives every
 * payment of a standing order one reference, so a reference alone holds
 * nothing. Each book line answers for one row only, so a second identical
 * payment on a day is still new.
 *
 * A row that is close to a book line and not certain is in neither list: the
 * person says whether it is that line or a new one (possiblyInBook). It is
 * close when it has the line's direction and
 * - its amount and the bank's reference, within three days;
 * - its amount, and its date or its description within three days;
 * - its reference or its description, when an earlier import of the same file
 *   gave the book that line: the person has changed it since;
 * - its amount within three days, when no import gave the book that line: the
 *   person typed it before the statement came.
 * The surer claims are settled first over all the rows, so that one payment
 * does not take the line of another.
 * @param {Array} rows - statement rows
 * @param {Array} lines - the book's lines
 * @param {string} bankAccountID
 * @param {{imported?: Set<string>, sameFile?: Set<string>}} [options] - the entry numbers that any
 *   import gave the book, and those that an earlier import of this file gave it
 * @returns {{alreadyInBook: Array<{row: number, entryNumber: string, reason: string}>,
 *   possiblyInBook: Array<{row: number, entryNumber: string, reason: string}>, newRows: number[]}}
 */
export function statementOverlap(rows, lines, bankAccountID, { imported, sameFile = new Set() } = {}) {
  const bankLines = lines.filter(
    (line) =>
      line.sourceJournalID === "bank" &&
      line["diya-gl:bankAccountID"] === bankAccountID &&
      line.postingStatus !== "cancelled" &&
      line.postingStatus !== "provisional",
  );
  const sameWay = (line, row) => signedPence(line) >= 0 === row.amount >= 0;
  const sameAmount = (line, row) => signedPence(line) === row.amount;
  const sameText = (line, row) => plainText(line.detailComment) === plainText(row.description);
  const sameReference = (line, row) => row.reference !== undefined && line.documentReference === row.reference;
  const isNear = (line, row) => daysApart(line.postingDate, row.date) <= CLEARING_DAYS;
  const isCertain = (line, row) => sameAmount(line, row) && line.postingDate === row.date && sameText(line, row);
  const CLOSE = [
    (line, row) => sameAmount(line, row) && sameReference(line, row) && isNear(line, row),
    (line, row) => sameAmount(line, row) && (line.postingDate === row.date || (sameText(line, row) && isNear(line, row))),
    (line, row) => sameFile.has(line.entryNumber) && (sameReference(line, row) || sameText(line, row)),
    (line, row) => imported !== undefined && !imported.has(line.entryNumber) && sameAmount(line, row) && isNear(line, row),
  ];

  const used = new Set();
  const newRows = new Set(rows.map((_, index) => index));
  const claimAll = (isHeld) => {
    const claims = [];
    for (const index of [...newRows]) {
      const row = rows[index];
      const line = bankLines.find((one) => !used.has(one) && sameWay(one, row) && isHeld(one, row));
      if (!line) continue;
      used.add(line);
      newRows.delete(index);
      const held = `The book's ${line.entryNumber}, ${line.detailComment}, is ${pounds(Math.abs(signedPence(line)))} ${row.amount >= 0 ? "in" : "out"} on ${line.postingDate}`;
      const other = `, and the statement's line is ${row.description}, ${pounds(Math.abs(row.amount))} on ${row.date}`;
      claims.push({ row: index, entryNumber: line.entryNumber, reason: `${held}${isHeld === isCertain ? "" : other}.` });
    }
    return claims;
  };
  const alreadyInBook = claimAll(isCertain);
  const possiblyInBook = CLOSE.flatMap(claimAll).sort((a, b) => a.row - b.row);
  return { alreadyInBook, possiblyInBook, newRows: [...newRows] };
}

// The lines that the account's earlier imports gave the book, and which of
// them came from this same file.
function importedLines(book, input, bankAccountID) {
  const hash = sourceDigest(input);
  const entries = (book?.[IMPORT_LOG_FIELD] || []).filter((entry) => entry.bankAccountID === bankAccountID);
  const numbersOf = (some) => new Set(some.flatMap((entry) => entry.entryNumbers || []));
  return { imported: numbersOf(entries), sameFile: numbersOf(entries.filter((entry) => entry.hash === hash)) };
}

// The overlap once the person has answered for its close rows: a row they
// call new joins the new ones, and one they call held joins the held ones.
function answeredOverlap(overlap, answers) {
  const open = [];
  const alreadyInBook = [...overlap.alreadyInBook];
  const newRows = [...overlap.newRows];
  for (const one of overlap.possiblyInBook) {
    const answer = answers[one.row];
    if (answer === "new") newRows.push(one.row);
    else if (answer === "held") alreadyInBook.push(one);
    else if (answer === undefined) open.push(one);
    else throw new Error(`possiblyInBook answers "new" or "held" for row ${one.row}, got "${answer}"`);
  }
  const byRow = (a, b) => a.row - b.row;
  return { alreadyInBook: alreadyInBook.sort(byRow), possiblyInBook: open, newRows: newRows.sort((a, b) => a - b) };
}

// The book's own record of the statement balance the statement starts from:
// the latest recorded balance dated before the statement's first day.
function bookOpeningBalance(book, bankAccountID, firstDay) {
  const recorded = book?.["diya-gl:statementBalances"]?.[bankAccountID] || [];
  const before = recorded.filter((entry) => entry.date < firstDay).sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  return before ? { pence: Math.round(before.balance * 100), date: before.date } : undefined;
}

function nextEntryNumbers(lines, count) {
  let highest = 0;
  let width = 4;
  for (const line of lines) {
    const match = String(line.entryNumber ?? "").match(/^TXN-(\d+)$/);
    if (match) {
      highest = Math.max(highest, Number(match[1]));
      width = Math.max(width, match[1].length);
    }
  }
  return Array.from({ length: count }, (_, i) => `TXN-${String(highest + 1 + i).padStart(width, "0")}`);
}

/**
 * Read a statement in pounds and turn its new rows into proposed bank lines on one of
 * the book's bank accounts, after the balance check and the overlap check.
 *
 * The input is the statement's text (CSV, OFX, QIF, CAMT.053, MT940), an
 * Excel statement's rows (from xlsxStatementRows), or the
 * text items of its pages (from pdfTextItems or ocrTextItems). The opening
 * balance is, in order: openingBalance given here; the statement's own; the
 * book's recorded statement balance dated before the statement's first day.
 * The closing balance is closingBalance given here, else the statement's own.
 *
 * Lines are returned to add only when the balance check agrees; otherwise
 * `lines` is empty, `refusal` says why, and `proposedLines` holds what would
 * have been added. Each new line is proposed (every total leaves it out until
 * the person answers it), analysed DR for money in and CR for money out until
 * then, and carries a suggested match where one open sale or purchase (or a
 * pair from one customer or supplier) is exactly its amount.
 *
 * Every import, accepted or refused, is logged: `importLogEntry` is the new
 * entry and `book` the book with it at the end of its import log. The file
 * is named by the SHA-256 digest of `input.bytes` when the caller passes the
 * file's bytes, else of the text, else of the sheet's rows or the pages'
 * text items as JSON. A
 * file whose digest an earlier entry on the same account carries is logged
 * with `repeatOf`, and `repeat` says so; the overlap check has already left
 * out the lines it holds.
 *
 * A new row that stands for one of the account's provisional lines (the
 * same direction within a week, by amount or by name) replaces it: the
 * statement line takes the provisional line's entry number and bank code,
 * `replacedProvisional` says which and why, and `bookLines` holds the book's
 * lines with the import in place.
 *
 * @param {Object} book
 * @param {Array} lines - the book's lines
 * @param {{text?: string, rows?: Array, pages?: Array, bytes?: Uint8Array|ArrayBuffer, fileName?: string, format?: string}} input
 * `matchSuggestions` says for each suggested match whether the bank's text
 * names it (`ready`, see suggestMatches). A match on the amount alone is the
 * person's to confirm by itself: adding the line does not confirm it.
 *
 * `unreadRows` names each row of a CSV, Excel or QIF file with money on it
 * that could not be read: its line, and the text that is no date or amount.
 *
 * What only the person can say comes back in `questions`, each with its name,
 * and no line is added until every one is answered. "possiblyInBook" is a row
 * close to a line of the book (see statementOverlap): answer it with "new" or
 * "held" under its row in options.possiblyInBook. "dateOrder" is a file whose
 * dates read day first and month first alike: it carries one of them with
 * what it is each way, and the answer is options.dateOrder. It comes alone,
 * with no statement, balance check or log entry, because no row can be read
 * before it is answered.
 *
 * @param {{bankAccountID: string, preset?: string, dateOrder?: string,
 *   openingBalance?: number, closingBalance?: number, suggest?: boolean, importedAt?: string,
 *   possiblyInBook?: Object<number, "new"|"held">}} options
 * @returns {Object} the import: format, statement, balanceCheck, overlap, questions,
 *   lines, proposedLines, accepted, refusal, ruleSuggestions, matchSuggestions, unreadRows, statementBalance,
 *   importLogEntry, book, repeat
 */
export function importStatement(book, lines, input, options) {
  const { bankAccountID, preset, dateOrder, suggest = true } = options || {};
  if (!Object.keys(book?.accounts?.bank || {}).includes(bankAccountID)) {
    throw new UnknownAccountError(book, [bankAccountID], {
      lead: `importStatement expects a bankAccountID declared in the book's own chart, got "${bankAccountID}".`,
    });
  }
  const format =
    input.format || (input.rows ? "xlsx" : input.pages ? "pdf" : detectStatementFormat(input.text, { fileName: input.fileName }));
  if (input.statement !== undefined && !SOURCE_STATEMENT_FORMATS.includes(format)) {
    throw new Error(`A statement already read comes from a source: give one of ${SOURCE_STATEMENT_FORMATS.join(", ")}`);
  }
  if (!STATEMENT_FORMATS.includes(format) && !SOURCE_STATEMENT_FORMATS.includes(format)) {
    throw new Error(`The statement's format was not recognised; give one of ${STATEMENT_FORMATS.join(", ")}`);
  }
  let statement;
  try {
    statement = readStatement(format, input, { preset, dateOrder });
  } catch (error) {
    if (!(error instanceof StatementDateOrderError)) throw error;
    // No row has a date yet, so there is nothing to check and nothing to log.
    return {
      format,
      questions: [error.question],
      accepted: false,
      lines: [],
      proposedLines: [],
      refusal: `No lines were added. ${error.message}`,
      book,
    };
  }
  if (statement.currency && !isPounds(statement.currency)) {
    throw new Error(
      `The statement is in ${statement.currency}, and a DIYA-GL book is kept in pounds. Its lines are not added, because their amounts are not pounds`,
    );
  }
  const unreadRows = statement.unreadRows || [];
  const unreadWords = unreadRows.map(
    ({ line, text, what }) => ` Line ${line} was not read: "${text}" is not ${what === "date" ? "a date" : "an amount"}.`,
  );
  if (statement.rows.length === 0) throw new Error(`The statement holds no lines.${unreadWords.join("")}`);

  if (options.openingBalance !== undefined) {
    statement.openingBalance = Math.round(options.openingBalance * 100);
    statement.openingSource = "given";
  } else if (statement.openingBalance === undefined) {
    const firstDay = statement.startDate || statement.rows[0].date;
    const recorded = bookOpeningBalance(book, bankAccountID, firstDay);
    if (recorded) {
      statement.openingBalance = recorded.pence;
      statement.openingSource = `book statement balance of ${recorded.date}`;
    }
  }
  if (options.closingBalance !== undefined) statement.closingBalance = Math.round(options.closingBalance * 100);

  const balanceCheck = statementBalanceCheck(statement);
  const overlap = answeredOverlap(
    statementOverlap(statement.rows, lines, bankAccountID, importedLines(book, input, bankAccountID)),
    options.possiblyInBook || {},
  );
  const replacedProvisional = matchProvisional(
    overlap.newRows.map((index) => statement.rows[index]),
    lines,
    bankAccountID,
  ).map((match) => ({ ...match, row: overlap.newRows[match.row] }));
  const replacing = new Map(replacedProvisional.map((match) => [match.row, lines.find((line) => line.entryNumber === match.entryNumber)]));
  const numbers = nextEntryNumbers(lines, overlap.newRows.length - replacing.size);
  let numbered = 0;
  const proposedLines = overlap.newRows.map((index) => {
    const provisional = replacing.get(index);
    const line = bankLineOf(statement, statement.rows[index], provisional ? provisional.entryNumber : numbers[numbered++], bankAccountID);
    return provisional ? { ...line, "diya-gl:bankCode": provisional["diya-gl:bankCode"] } : line;
  });
  const replacedNumbers = new Set(replacedProvisional.map((match) => match.entryNumber));
  const base = lines.filter((line) => !replacedNumbers.has(line.entryNumber));

  const ruleSuggestions = [];
  const matchSuggestions = [];
  if (suggest) {
    const taken = new Set();
    let working = [...base, ...proposedLines];
    for (const line of proposedLines) {
      const { suggestions, rules } = suggestMatches(book, working, line.entryNumber, { limit: 10 });
      const top = suggestions.find((one) => one.entries.every((entry) => !taken.has(entryKey(entry))));
      if (top) {
        for (const entry of top.entries) taken.add(entryKey(entry));
        line[MATCH_FIELD] = { state: "suggested", entries: top.entries, reasons: top.reasons };
        matchSuggestions.push({
          entryNumber: line.entryNumber,
          entries: top.entries,
          evidence: top.evidence,
          ready: top.ready,
          ...(top.paidBy && { paidBy: top.paidBy }),
        });
        working = working.map((one) => (one.entryNumber === line.entryNumber ? line : one));
      }
      if (rules.length > 0) ruleSuggestions.push({ entryNumber: line.entryNumber, rules });
    }
  }

  const questions = overlap.possiblyInBook.map((one) => ({ name: "possiblyInBook", ...one }));
  const accepted = balanceCheck.state === "agrees" && questions.length === 0;
  let added = [];
  if (accepted) {
    // addBankLine checks each line and refuses one dated in a period a filing has locked.
    let after = base;
    for (const line of proposedLines) after = addBankLine(book, after, { line });
    added = after.slice(base.length);
  }
  const last = statement.rows[statement.rows.length - 1];
  const from = statement.startDate || statement.rows[0].date;
  const to = statement.endDate || statement.closingDate || last.date;
  const log = book[IMPORT_LOG_FIELD] || [];
  const entry = importLogEntryOf({
    log,
    input,
    format,
    statement,
    balanceCheck,
    overlap,
    added,
    accepted,
    from,
    to,
    bankAccountID,
    importedAt: options.importedAt || new Date().toISOString(),
  });
  const repeated = entry.repeatOf && log.find((one) => one.importID === entry.repeatOf);
  return {
    format,
    ...(statement.preset && { preset: statement.preset }),
    statement: {
      rows: statement.rows.map((row) => ({
        ...row,
        amount: row.amount / 100,
        ...(row.balance !== undefined && { balance: row.balance / 100 }),
      })),
      ...(statement.accountIdentifier && { accountIdentifier: statement.accountIdentifier }),
      ...(statement.currency && { currency: statement.currency }),
      from,
      to,
    },
    balanceCheck,
    overlap,
    accepted,
    lines: added,
    proposedLines,
    ruleSuggestions,
    matchSuggestions,
    unreadRows,
    questions,
    ...(!accepted && {
      refusal: `No lines were added. ${
        balanceCheck.state === "agrees"
          ? `${questions.length === 1 ? "1 line" : `${questions.length} lines`} of the statement may be in the book already. Say for each whether it is new or held.`
          : balanceCheck.message
      }${unreadWords.join("")}`,
    }),
    ...(accepted && balanceInYear(book, statement)),
    replacedProvisional,
    ...(accepted && { bookLines: bookLinesAfter(lines, added) }),
    importLogEntry: entry,
    book: { ...book, [IMPORT_LOG_FIELD]: [...log, entry] },
    ...(repeated && {
      repeat: `This file was read before, on ${String(repeated.importedAt).slice(0, 10)} (${repeated.importID}). The ${overlap.alreadyInBook.length} lines it holds are already in the book.`,
    }),
  };
}

// The statement's closing balance for the book to keep. A statement that runs
// past the book's year keeps the balance at the year end, because the lines
// after it are in the next book.
function balanceInYear(book, statement) {
  const closingDate = statement.closingDate || statement.rows[statement.rows.length - 1].date;
  const end = book?.documentInfo?.periodCoveredEnd;
  const yearEnd = end instanceof Date ? end.toISOString().slice(0, 10) : String(end ?? "").slice(0, 10);
  if (!yearEnd || closingDate <= yearEnd) return { statementBalance: { date: closingDate, balance: statement.closingBalance / 100 } };
  if ((statement.startDate || statement.openingDate || statement.rows[0].date) > yearEnd) return {};
  const after = statement.rows.filter((row) => row.date > yearEnd).reduce((sum, row) => sum + row.amount, 0);
  return { statementBalance: { date: yearEnd, balance: (statement.closingBalance - after) / 100 } };
}

// The book's lines once the import is added: each provisional line a
// statement line replaces gives up its place to it, and the rest follow.
function bookLinesAfter(lines, added) {
  const byNumber = new Map(added.map((line) => [line.entryNumber, line]));
  const replaced = lines.map((line) =>
    line.postingStatus === "provisional" && byNumber.has(line.entryNumber) ? byNumber.get(line.entryNumber) : line,
  );
  const placed = new Set(replaced.map((line) => line.entryNumber));
  return [...replaced, ...added.filter((line) => !placed.has(line.entryNumber))];
}

// The bytes a statement is named by: the file's own when the caller has
// them, else what the importer read.
function sourceDigest(input) {
  if (input.bytes !== undefined) return sha256Hex(input.bytes);
  if (input.text !== undefined) return sha256Hex(String(input.text));
  if (input.rows !== undefined) return sha256Hex(JSON.stringify(input.rows));
  return sha256Hex(JSON.stringify(input.pages));
}

function nextImportID(log) {
  const highest = log.reduce((max, entry) => Math.max(max, Number(String(entry.importID).match(/^IMP-(\d+)$/)?.[1] ?? 0)), 0);
  return `IMP-${String(highest + 1).padStart(4, "0")}`;
}

function importLogEntryOf({ log, input, format, statement, balanceCheck, overlap, added, accepted, from, to, bankAccountID, importedAt }) {
  const hash = sourceDigest(input);
  const earlier = log.find((entry) => entry.hash === hash && entry.bankAccountID === bankAccountID);
  return {
    importID: nextImportID(log),
    importedAt,
    bankAccountID,
    ...(input.fileName && { fileName: input.fileName }),
    format,
    ...(statement.preset && { preset: statement.preset }),
    hash,
    rowCount: statement.rows.length,
    newRowCount: overlap.newRows.length,
    alreadyInBookCount: overlap.alreadyInBook.length,
    fromDate: from,
    toDate: to,
    balanceCheck: balanceCheck.state,
    ...(balanceCheck.openingBalance !== undefined && { openingBalance: balanceCheck.openingBalance }),
    ...(balanceCheck.closingBalance !== undefined && { closingBalance: balanceCheck.closingBalance }),
    ...(balanceCheck.state === "differs" && { difference: balanceCheck.difference }),
    ...(statement.openingBalance !== undefined && { openingSource: statement.openingSource || "statement" }),
    accepted,
    ...(accepted && { entryNumbers: added.map((line) => line.entryNumber) }),
    ...(earlier && { repeatOf: earlier.importID }),
  };
}

function readStatement(format, input, { preset, dateOrder }) {
  if (SOURCE_STATEMENT_FORMATS.includes(format)) {
    if (!Array.isArray(input.statement?.rows)) throw new Error(`A ${format} pull is read from its statement's rows`);
    const { rows, ...rest } = input.statement;
    return { ...rest, format, rows: chronological(rows.map(rowOf).filter((row) => row.date && Number.isInteger(row.amount))) };
  }
  if (format === "pdf" || format === "image") {
    if (!Array.isArray(input.pages)) throw new Error(`A ${format} statement is read from its pages' text items`);
    return parseStatementText(input.pages, { preset, dateOrder, format });
  }
  if (format === "xlsx") {
    if (!Array.isArray(input.rows)) throw new Error("An Excel statement is read from its sheet's rows (xlsxStatementRows)");
    return parseXlsxStatement(input.rows, { preset, dateOrder });
  }
  const text = String(input.text ?? "");
  if (format === "csv") return parseCsvStatement(text, { preset, dateOrder });
  if (format === "ofx") return parseOfxStatement(text);
  if (format === "qif") return parseQifStatement(text, { dateOrder });
  if (format === "camt053") return parseCamt053Statement(text);
  return parseMt940Statement(text);
}

function bankLineOf(statement, row, entryNumber, bankAccountID) {
  const moneyIn = row.amount >= 0;
  return {
    entryNumber,
    "sourceJournalID": "bank",
    "postingDate": row.date,
    "accountMainID": bankAccountID,
    "debitCreditCode": moneyIn ? "D" : "C",
    "amount": Math.abs(row.amount) / 100,
    "documentType": "bank-statement",
    "documentReference": row.reference || `${statement.format.toUpperCase()}-${row.date}`,
    "detailComment": row.description,
    ...((row.memo || row.type) && { lineItemComment: [row.memo, row.type].filter(Boolean).join(" ") }),
    "taxCode": "OS",
    "taxRate": 0,
    "postingStatus": "proposed",
    "diya-gl:bankCode": moneyIn ? "DR" : "CR",
    "diya-gl:bankAccountID": bankAccountID,
  };
}
