// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// figure-lines.js — the lines behind one figure of a book's report, and what
// each adds to it. The calculators say which lines reach a cell
// (entry-attribution.js); this module says how much of the cell each line is,
// and names the part of the figure that no line makes: stock counted, a
// figure from the fixed asset register, a rounding.

import { diyaGlToScenario, PURCHASE_CODE_MAPS } from "./diya-gl-loader.js";
import { calculateFromDiyaGl } from "./diya-gl-calculator.js";
import { buildReportDocument } from "./report-serializer.js";
import { flatRateOf, isStraddlingLine, lineMileage, lineVatMarks, resolveBstPurchaseCodeMap, signedAmount } from "./scenario-extractor.js";
import { flatRateSchemeOf } from "./flat-rate-scheme.js";
import { transactionVatRate, VAT_RATE } from "./product-sheets/vat-rate.js";

const ASSET_PURCHASE_CODES = { bst: "f", taxi: "f", se: "fa", ltd: "fa" };
const ASSET_SALE_ACCOUNT = "4006";
const HALF_PENNY = 0.005;
const FLOAT_NOISE = 1e-6;

/**
 * A book's report with the entry numbers behind each figure.
 * @param {Object} options
 * @param {Object} options.book
 * @param {Array} options.lines
 * @param {string} options.product - bst, taxi, se or ltd
 * @param {Object} options.productMod - the product module
 * @param {Object} options.taxData
 * @returns {Object} R, as buildReportDocument writes it, without its checks
 */
export function reportWithEntries({ book, lines, product, productMod, taxData }) {
  const scenario = diyaGlToScenario(book, lines, product);
  const expected = { ...scenario, ...scenario.expected };
  const attribution = {};
  const results = calculateFromDiyaGl(book, lines, product, taxData, expected, { attribution });
  return buildReportDocument({ packageName: product, engine: "js", results, productMod, scenario: expected, taxData, attribution });
}

// A mileage log's miles, not its amount, make its claim on the two single-file
// products; the claim itself is a part of the figure (PART_KINDS).
const CLAIMS_BY_THE_MILE = new Set(["bst", "taxi"]);
const isMileageLog = (line) => line.sourceJournalID === "purchases" && lineMileage(line) !== undefined;

// The running costs a taxi's mileage allowance stands in place of.
const TAXI_RUNNING_COSTS = new Set(["5100", "5200", "5300", "5400"]);

function onceForEachLine(answer) {
  const answers = new Map();
  return (line) => {
    if (!answers.has(line)) answers.set(line, answer(line));
    return answers.get(line);
  };
}

// The VAT the sheet takes in a line, and the VAT it adds for a reverse charge
// purchase: the marks the writers follow (lineVatMarks), which take the Flat
// Rate Scheme's percentage on the line's own day for a business on it.
function vatOf(book, product) {
  const none = { vat: 0, reverseCharge: 0 };
  // The two single-file products enter every sale and purchase with its VAT in it.
  if (product === "bst" || product === "taxi" || book.entityInformation?.["diya-gl:vatRegistered"] !== true) return () => none;
  const scheme = flatRateSchemeOf(book);
  const purchaseCodeMap = PURCHASE_CODE_MAPS[product];
  return (line) => {
    if (line.sourceJournalID !== "sales" && line.sourceJournalID !== "purchases") return none;
    // The Company's Purchases sheet takes VAT off a mileage claim; Self Employed's does not.
    if (isMileageLog(line) && product !== "ltd") return none;
    const marks = lineVatMarks(line, flatRateOf(line, scheme, { purchaseCodeMap, straddling: isStraddlingLine(line) }));
    const reverseCharge = marks.reverse_charge_vat ?? 0;
    if (line["diya-gl:loanID"] !== undefined) return { vat: 0, reverseCharge };
    const rate = transactionVatRate({ ...marks, amount: signedAmount(line) }, VAT_RATE);
    return { vat: (signedAmount(line) * rate) / (1 + rate), reverseCharge };
  };
}

const payroll = (field) => (line) => (line.sourceJournalID === "payroll" ? line[`diya-gl:${field}`] || 0 : 0);
const grossPay = (line) => (line.sourceJournalID === "payroll" ? line["diya-gl:grossPay"] || line.amount : 0);
const employerCost = (line) => payroll("employerNI")(line) + payroll("class1ANI")(line);
const employerPension = payroll("pensionEmployer");

// What a line adds to the profit: a sale net of VAT, less a cost. An asset
// bought or sold adds nothing itself: the fixed asset register spreads it.
function profitOf(book, product, vatIn) {
  const codes = product === "bst" ? resolveBstPurchaseCodeMap(book) : PURCHASE_CODE_MAPS[product];
  return (line) => {
    const account = String(line.accountMainID);
    if (line.sourceJournalID === "purchases" && codes[account] === ASSET_PURCHASE_CODES[product]) return 0;
    if (line.sourceJournalID === "sales" && account === ASSET_SALE_ACCOUNT) return 0;
    if (isMileageLog(line) && CLAIMS_BY_THE_MILE.has(product)) return 0;
    if (line.sourceJournalID === "sales") return signedAmount(line) - vatIn(line);
    if (line.sourceJournalID === "purchases") return vatIn(line) - signedAmount(line);
    if (line.sourceJournalID === "payroll") return -(grossPay(line) + employerCost(line) + employerPension(line));
    if (isTransfer(line)) return 0;
    return line.debitCreditCode === "C" ? (line.sourceJournalID === "journal" ? line.amount : -line.amount) : bankOrJournalDebit(line);
  };
}

// Money moved between the business's own accounts.
const isTransfer = (line) => line.sourceJournalID === "bank" && String(line["diya-gl:bankCode"] || "").startsWith("X");

function bankOrJournalDebit(line) {
  return line.sourceJournalID === "journal" ? -line.amount : line.amount;
}

// The ways a figure can be made of its lines, the plainest first.
function measuresFor(book, product) {
  const vat = onceForEachLine(vatOf(book, product));
  const vatIn = (line) => vat(line).vat;
  const reverseCharge = (line) => vat(line).reverseCharge;
  const profit = profitOf(book, product, vatIn);
  const journal = (id, amount) => (line) => (line.sourceJournalID === id ? amount(line) : 0);
  return [
    profit,
    (line) => (TAXI_RUNNING_COSTS.has(String(line.accountMainID)) && product === "taxi" ? 0 : profit(line)),
    (line) => signedAmount(line) - vatIn(line),
    grossPay,
    employerCost,
    employerPension,
    (line) => (line.sourceJournalID === "payroll" ? -grossPay(line) : profit(line)),
    (line) => (line.sourceJournalID === "purchases" ? -vatIn(line) : vatIn(line)),
    (line) => vatIn(line),
    journal("sales", profit),
    (line) => (line.sourceJournalID === "sales" ? 0 : profit(line)),
    // Boxes 1, 4 and 7 of a business on the Flat Rate Scheme.
    (line) => (line.sourceJournalID === "sales" ? vatIn(line) : reverseCharge(line)),
    (line) => (line.sourceJournalID === "purchases" ? vatIn(line) + reverseCharge(line) : 0),
    (line) => (vatIn(line) !== 0 || reverseCharge(line) !== 0 ? signedAmount(line) - vatIn(line) : 0),
    (line) => signedAmount(line),
    () => 0,
  ];
}

function contributions(lines, measure, sign) {
  return lines.map((line) => ({ line, amount: sign * measure(line) })).filter((one) => Math.abs(one.amount) > FLOAT_NOISE);
}

const totalOf = (rows) => rows.reduce((sum, row) => sum + row.amount, 0);

// A figure the sheet holds in whole pounds can part from its lines by under a pound.
const roundsTo = (value, total) => Math.abs(value - total) < HALF_PENNY || (Number.isInteger(value) && Math.abs(value - total) < 1);

// Every way the parts can enter a figure: added, taken off or left out.
function* partSets(parts) {
  if (parts.length === 0) {
    yield [];
    return;
  }
  const [first, ...rest] = parts;
  for (const set of partSets(rest)) {
    yield set;
    yield [{ ...first }, ...set];
    yield [{ ...first, amount: -first.amount }, ...set];
  }
}

function fit(value, own, measures, parts) {
  const sets = [...partSets(parts)].sort((a, b) => a.length - b.length);
  for (const set of sets) {
    for (const measure of measures) {
      for (const sign of [1, -1]) {
        const rows = contributions(own, measure, sign);
        if (own.length > 0 && rows.length === 0 && set.length === 0 && Math.abs(value) >= HALF_PENNY) continue;
        const total = totalOf(rows) + totalOf(set);
        if (roundsTo(value, total)) return { rows, parts: set, rounding: value - total };
      }
    }
  }
  return null;
}

const isoOf = (value) => (value instanceof Date ? value.toISOString() : String(value ?? "")).slice(0, 10);

const numberOf = (value) => (typeof value === "string" && /^-?\d+(\.\d+)?(e-?\d+)?$/i.test(value) ? Number(value) : value);

/**
 * The parts of the profit and loss account that no line makes: a figure the
 * sheet takes from a register, or a stock figure less what its lines come to.
 */
function partsNoLineMakes(report, linesOf, profit) {
  const parts = [];
  for (const entry of report.values) {
    const kind = PART_KINDS.find((one) => one.key.test(entry.key));
    const value = numberOf(entry.value);
    if (!kind || typeof value !== "number") continue;
    // A line of sales can value the stock left at the year end; it buys none.
    const bought = kind.source === "stock" ? linesOf(entry).filter((line) => line.sourceJournalID !== "sales") : [];
    const amount = value + totalOf(contributions(bought, profit, 1));
    if (Math.abs(amount) >= HALF_PENNY) parts.push({ key: entry.key, label: entry.label, source: kind.source, amount });
  }
  return parts;
}

// Where the figures that no line makes come from.
const PART_KINDS = [
  { key: /^section\/profit-loss-account\/(materials-stock|cost-of-sales-stock-direct)/, source: "stock" },
  { key: /^section\/profit-loss-account\/(depreciation|loss-(profit-)?on-disposal.*|capital-allowances)$/, source: "fixed-assets" },
  { key: /^section\/profit-loss-account\/mileage-allowance$/, source: "mileage" },
  { key: /^cell\/PurchasesMar!A1$/, source: "mileage" },
];

/**
 * @typedef {Object} FigureAnswer
 * @property {number} value - the figure as the report holds it
 * @property {"lines"|"worked-out"|"no-line"} how - "lines" when the rows, the
 *   parts and the rounding add up to the figure; "worked-out" when lines reach
 *   the figure and it is no sum of them (a tax charge); "no-line" when no line
 *   adds to it
 * @property {Array<{entryNumber: string, postingDate: *, account: string, journal: string, description: string, reference: string, amount: number|null}>} rows
 * @property {Array<{key: string, label: string, source: "stock"|"fixed-assets"|"mileage", amount: number}>} parts
 * @property {number} rounding
 */

/**
 * The lines behind the figures of one book's report. The report with its
 * entries is built once.
 * @param {Object} options - as reportWithEntries takes them
 * @returns {(keys: string|string[], shown?: number) => FigureAnswer|null}
 *   takes the report keys a figure on a screen carries and the figure it
 *   shows. Keys of different figures stand for their sum. null when the
 *   report has no number for any of them.
 */
export function figureLines(options) {
  const { book, lines, product } = options;
  const report = reportWithEntries(options);
  const byKey = new Map(report.values.map((entry) => [entry.key, entry]));
  const byEntry = new Map();
  for (const line of lines) {
    if (!byEntry.has(line.entryNumber)) byEntry.set(line.entryNumber, []);
    byEntry.get(line.entryNumber).push(line);
  }
  const linesOf = (entry) => (entry.entryNumbers || []).flatMap((number) => byEntry.get(number) || []);
  const measures = measuresFor(book, product);
  const parts = partsNoLineMakes(report, linesOf, measures[0]);
  const rowOf = ({ line, amount }) => ({
    entryNumber: line.entryNumber,
    postingDate: line.postingDate,
    account: String(line.accountMainID),
    journal: line.sourceJournalID,
    description: line.detailComment || line.lineItemComment || "",
    reference: line.documentReference || "",
    amount,
  });
  const byDate = (rows) =>
    rows.sort((a, b) => (isoOf(a.postingDate) < isoOf(b.postingDate) ? -1 : isoOf(a.postingDate) > isoOf(b.postingDate) ? 1 : 0));

  const answerFor = (key) => {
    const entry = byKey.get(key);
    const value = entry && numberOf(entry.value);
    if (typeof value !== "number") return null;
    const own = linesOf(entry);
    const fitted = fit(value, own, measures, parts);
    if (fitted && (own.length > 0 || fitted.parts.length > 0)) {
      const rows = byDate(fitted.rows.map(rowOf));
      return { value, how: rows.length > 0 ? "lines" : "no-line", rows, parts: fitted.parts, rounding: fitted.rounding };
    }
    const rows = byDate(own.map((line) => rowOf({ line, amount: null })));
    return { value, how: rows.length > 0 ? "worked-out" : "no-line", rows, parts: [], rounding: 0 };
  };

  return (keys, shown) => {
    const answers = [].concat(keys).map(answerFor).filter(Boolean);
    if (answers.length === 0) return null;
    const near = (value) => shown === undefined || Math.abs(value - shown) < 1;
    const one = answers.find((answer) => near(answer.value));
    if (one) return one;
    const value = answers.reduce((sum, answer) => sum + answer.value, 0);
    if (near(value) && answers.every((answer) => answer.how !== "worked-out")) {
      return {
        value,
        how: answers.some((answer) => answer.how === "lines") ? "lines" : "no-line",
        rows: byDate(answers.flatMap((answer) => answer.rows)),
        parts: answers.flatMap((answer) => answer.parts),
        rounding: answers.reduce((sum, answer) => sum + answer.rounding, 0),
      };
    }
    const reached = new Map(answers.flatMap((answer) => answer.rows).map((row) => [row.entryNumber, { ...row, amount: null }]));
    return { value: shown, how: reached.size > 0 ? "worked-out" : "no-line", rows: byDate([...reached.values()]), parts: [], rounding: 0 };
  };
}
