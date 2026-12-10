// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// written-workbook-trace.test.js — every line of each product's fixture book
// is on its month sheet of the written workbooks: a row on that sheet holds
// the line's date, its amount and its code letter, and no two lines claim the
// same amount cell. A payslip row carries no date, so a payroll line is found
// by its payslip reference instead. The lines that no row stands for are
// named: the opening journal, which the opening balances sheet sums (the
// Company TrialBalance test compares it), and an in-year journal on an
// account a register owns (and its other legs), which the register carries.

import { describe, it, expect, beforeAll } from "vitest";
import JSZip from "jszip";
import { productBook, writtenWorkbooks } from "./helpers/workbook-integrity-books.js";
import { buildSheetMap, loadSharedStrings, decodeXmlEntities } from "../lib/xlsx-parts.js";
import { isOpeningBalanceLine, isStraddlingLine, LTD_SALES_CODE_MAP, resolveBstPurchaseCodeMap } from "../lib/scenario-extractor.js";
import { PURCHASE_CODE_MAPS } from "../lib/diya-gl-loader.js";
import { REGISTER_OWNED_ACCOUNTS } from "../lib/journal-accounts.js";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAY_MS = 86400000;
const EXCEL_EPOCH = Date.UTC(1899, 11, 30);

const isoOf = (date) => (date instanceof Date ? date.toISOString() : String(date)).slice(0, 10);
const utcOf = (iso) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
const serialOf = (iso) => (utcOf(iso) - EXCEL_EPOCH) / DAY_MS;
const samePounds = (a, b) => Math.abs(Math.abs(a) - Math.abs(b)) < 0.005;

/** Every row of every sheet of the written workbooks, with the values written into it (formula cells left out). */
async function writtenRows(workbooks) {
  const rows = [];
  for (const [file, bytes] of workbooks) {
    if (!file.endsWith(".xlsx")) continue;
    const zip = await JSZip.loadAsync(bytes);
    const sharedStrings = await loadSharedStrings(zip);
    for (const [sheet, part] of await buildSheetMap(zip)) {
      const xml = await zip.file(part).async("string");
      for (const [, rowNumber, inner] of xml.matchAll(/<row r="(\d+)"[^>]*>(.*?)<\/row>/gs)) {
        const cells = {};
        for (const [, column, attributes, body] of inner.matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>(.*?)<\/c>)/gs)) {
          if (!body || /<f[\s>]/.test(body)) continue;
          const type = attributes.match(/\bt="([^"]*)"/)?.[1];
          if (type === "inlineStr") {
            cells[column] = decodeXmlEntities(body.match(/<t[^>]*>(.*?)<\/t>/s)?.[1] ?? "");
            continue;
          }
          const raw = body.match(/<v>(.*?)<\/v>/s)?.[1];
          if (raw === undefined) continue;
          cells[column] = type === "s" ? sharedStrings[Number(raw)] : type === "str" ? decodeXmlEntities(raw) : Number(raw);
        }
        rows.push({ file, sheet, row: Number(rowNumber), cells });
      }
    }
  }
  return rows;
}

// The taxi Sales sheets hold whole weeks, Monday to Sunday, and a week sits
// on the sheet of the month its Sunday falls in. The first week starts on
// 6 April, and every week after February's last Sunday is on SalesMar.
function taxiSalesMonth(iso) {
  const time = utcOf(iso);
  const year = Number(iso.slice(0, 4));
  const taxYearStart = time >= Date.UTC(year, 3, 6) ? year : year - 1;
  const sunday = new Date(time + ((7 - new Date(time).getUTCDay()) % 7) * DAY_MS);
  const firstWeek = sunday.getUTCFullYear() === taxYearStart && sunday.getUTCMonth() === 3;
  if (firstWeek) return "Apr";
  const month = sunday.getUTCFullYear() === taxYearStart + 1 && sunday.getUTCMonth() >= 2 ? "Mar" : MONTHS[sunday.getUTCMonth()];
  return month;
}

/** What the trace looks for, for one line: the sheets it may sit on, the date or reference, the amount and the code letter. */
function expectation(product, book, line) {
  const source = line.sourceJournalID;
  const iso = isoOf(line.postingDate);
  const purchaseCodes = product === "bst" ? resolveBstPurchaseCodeMap(book) : PURCHASE_CODE_MAPS[product];
  const ledger = source === "sales" ? "Sales" : "Purchases";
  if (isStraddlingLine(line)) {
    const pattern = new RegExp(`^${ledger[0]}\\d\\dY\\d$`);
    return { sheet: (name) => pattern.test(name), sheetLabel: `a ${ledger} straddling sheet`, key: serialOf(iso), amount: line.amount };
  }
  const month = product === "taxi" && source === "sales" ? taxiSalesMonth(iso) : MONTHS[Number(iso.slice(5, 7)) - 1];
  const onMonth = { sheet: (name) => name === month || name === `${ledger}${month}`, sheetLabel: month };
  switch (source) {
    case "sales":
      return {
        ...onMonth,
        key: serialOf(iso),
        amount: line.amount,
        code: product === "ltd" ? LTD_SALES_CODE_MAP[line.accountMainID] : undefined,
      };
    case "purchases":
      return { ...onMonth, key: serialOf(iso), amount: line.amount, code: purchaseCodes[line.accountMainID] };
    case "bank":
      if (line["diya-gl:bankCode"] === "BC" && iso === isoOf(book.documentInfo.periodCoveredStart)) {
        return { ...onMonth, openingCell: true, amount: line.amount };
      }
      return { ...onMonth, key: serialOf(iso), amount: line.amount, code: line["diya-gl:bankCode"] };
    case "payroll":
      return { ...onMonth, key: line.documentReference, amount: line["diya-gl:grossPay"] };
    case "journal":
      return { ...onMonth, key: serialOf(iso), amount: line.amount, code: line.accountMainID };
    default:
      throw new Error(`${line.entryNumber} is on journal "${source}", which the trace does not know`);
  }
}

/** Why no row stands for a line, or null when one should. */
function notTraced(line, lines) {
  if (isOpeningBalanceLine(line)) return "opening journal";
  if (line.sourceJournalID !== "journal") return null;
  const entry = lines.filter((other) => other.sourceJournalID === "journal" && other.documentReference === line.documentReference);
  return entry.some((other) => REGISTER_OWNED_ACCOUNTS[other.accountMainID] !== undefined) ? "register-owned journal" : null;
}

/** Each traced line against the written rows: the lines found nowhere, and where each one found sits. */
function trace(product, book, lines, rows) {
  const claimed = new Set();
  const missing = [];
  const found = new Map();
  for (const line of lines) {
    if (notTraced(line, lines)) continue;
    const want = expectation(product, book, line);
    let hit = null;
    for (const candidate of rows) {
      if (!want.sheet(candidate.sheet)) continue;
      const { cells } = candidate;
      let column;
      if (want.openingCell) {
        column = candidate.row === 1 && typeof cells.A === "number" && samePounds(cells.A, want.amount) ? "A" : undefined;
      } else {
        const values = Object.values(cells);
        if (!values.includes(want.key)) continue;
        if (want.code !== undefined && !values.some((value) => String(value).toLowerCase() === String(want.code).toLowerCase())) continue;
        column = Object.keys(cells).find(
          (c) =>
            typeof cells[c] === "number" &&
            samePounds(cells[c], want.amount) &&
            !claimed.has(`${candidate.file}!${candidate.sheet}!${c}${candidate.row}`),
        );
      }
      if (!column || claimed.has(`${candidate.file}!${candidate.sheet}!${column}${candidate.row}`)) continue;
      claimed.add(`${candidate.file}!${candidate.sheet}!${column}${candidate.row}`);
      hit = { ...candidate, column };
      break;
    }
    if (hit) found.set(line.entryNumber, `${hit.file}!${hit.sheet}!${hit.column}${hit.row}`);
    else
      missing.push(
        `${line.entryNumber} (${line.sourceJournalID}, ${isoOf(line.postingDate)}, ${want.amount}, ${want.code ?? want.key}) on ${want.sheetLabel}`,
      );
  }
  return { missing, found };
}

const PRODUCTS = ["ltd", "se", "bst", "taxi"];

describe("every line of a fixture book is on its month sheet of the written workbooks", () => {
  const written = {};

  beforeAll(async () => {
    for (const product of PRODUCTS) {
      const { book, lines } = productBook(product);
      written[product] = { book, lines, rows: await writtenRows(await writtenWorkbooks(book, lines)) };
    }
  }, 120000);

  for (const product of PRODUCTS) {
    it(`finds each ${product} line by its date, amount and code letter`, () => {
      const { book, lines, rows } = written[product];
      const { missing, found } = trace(product, book, lines, rows);
      expect(missing).toEqual([]);
      expect(found.size).toBe(lines.filter((line) => !notTraced(line, lines)).length);
      expect(found.size).toBeGreaterThan(90);
    });
  }

  it("leaves out only the Company opening journal and its register-owned stock journal", () => {
    const { lines } = written.ltd;
    const reasons = {};
    for (const line of lines) {
      const reason = notTraced(line, lines);
      if (reason) reasons[reason] = (reasons[reason] ?? 0) + 1;
    }
    expect(reasons).toEqual({ "opening journal": 18, "register-owned journal": 2 });
  });

  it("puts a Company bank line on the workbook of its own account and a straddling sale on a Vatreturns sheet", () => {
    const { book, lines, rows } = written.ltd;
    const { found } = trace("ltd", book, lines, rows);
    const cashLine = lines.find(
      (line) => line.sourceJournalID === "bank" && line["diya-gl:bankAccountID"] === "1220" && line["diya-gl:bankCode"] !== "BC",
    );
    const straddlingSale = lines.find((line) => line.sourceJournalID === "sales" && isStraddlingLine(line));
    expect(found.get(cashLine.entryNumber)).toMatch(/^Cashaccount\.xlsx!/);
    expect(found.get(straddlingSale.entryNumber)).toMatch(/^Vatreturns\.xlsx!S\d\dY\d!F\d+$/);
  });

  it("names a line whose amount the written workbook lost, and no other", () => {
    const { book, lines, rows } = written.ltd;
    const { found } = trace("ltd", book, lines, rows);
    const purchase = lines.find(
      (line) => line.sourceJournalID === "purchases" && !isStraddlingLine(line) && line.documentType !== "receipt",
    );
    const [file, sheet, cell] = found.get(purchase.entryNumber).split("!");
    const row = Number(cell.match(/\d+$/)[0]);
    const column = cell.replace(/\d+$/, "");
    const broken = rows.map((candidate) =>
      candidate.file === file && candidate.sheet === sheet && candidate.row === row
        ? { ...candidate, cells: { ...candidate.cells, [column]: candidate.cells[column] + 1 } }
        : candidate,
    );
    const { missing } = trace("ltd", book, lines, broken);
    expect(missing).toHaveLength(1);
    expect(missing[0]).toMatch(new RegExp(`^${purchase.entryNumber} `));
  });

  it("names a line on the wrong month's sheet", () => {
    const { book, lines, rows } = written.se;
    const { found } = trace("se", book, lines, rows);
    const sale = lines.find((line) => line.sourceJournalID === "sales");
    const [file, sheet] = found.get(sale.entryNumber).split("!");
    const elsewhere = MONTHS[(MONTHS.indexOf(sheet) + 1) % 12];
    const moved = rows.map((candidate) =>
      candidate.file === file && candidate.sheet === sheet ? { ...candidate, sheet: elsewhere } : candidate,
    );
    const { missing } = trace("se", book, lines, moved);
    expect(missing.some((entry) => entry.startsWith(`${sale.entryNumber} `))).toBe(true);
  });
});
