// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// vat-return.js — the nine VAT boxes for one obligation period of a Self
// Employed or Company book, with HMRC's field names, HMRC's rounding, and the
// journal lines that fed each box. The lines are first attributed the way the
// engine's journal rows take them (each line net of the VAT in its amount) and
// reconciled against the product's Vatinterface quarter
// columns. A quarter whose lines are all standard rated answers the
// interface's figures. Any other quarter answers each line's VAT from its own
// taxCode and taxRate, by HMRC's rules for the boxes (VAT Notice 700/12
// sections 3.2 to 3.10 and 4.6), and states any difference from the workbook.
// A Self Employed book's property lines go in the boxes the same way. The
// workbook has no place for them, so they are left out of the reconciliation.

import { accountOrderOf } from "../account-codes.js";
import { calculateFromDiyaGl } from "../diya-gl-calculator.js";
import { diyaGlToScenario } from "../diya-gl-loader.js";
import { loadTaxDataForBook, productOf } from "../product-workbook.js";
import {
  isStraddlingLine,
  flatRateOf,
  lineVatMarks,
  lineMileage,
  LTD_PURCHASE_CODE_MAP,
  LTD_SALES_CODE_MAP,
  SE_PURCHASE_CODE_MAP,
  signedAmount,
  straddlingPeriodLabel,
} from "../scenario-extractor.js";
import { flatRateSchemeOf, leavesSchemeUnsaid } from "../flat-rate-scheme.js";
import { leftOutLine, linesWithUnclearSide } from "../calculators/itsa-records.js";
import { dateFromExcelSerial } from "../calculators/shared.js";
import { VAT_RATE } from "../calculators/ltd.js";
import { splitVat, VATINTERFACE_FIRST_MONTH_ROW, VATINTERFACE_FIRST_ROW, VATINTERFACE_LAST_ROW } from "../tax/vat.js";
import { isLoanFeeLine } from "../loans.js";
import { postedLines } from "../posting-status.js";
import { takesOff } from "../line-direction.js";
import { linesOutsideYear, linesTheYearCounts } from "../year-lines.js";
import { isPropertySupply, propertyAccount } from "../property-accounts.js";
import { accountNameOf } from "../book-checks/account-names.js";

// The products whose package carries a VAT interface, with its sheet and the
// map that picks the purchase lines the journals take.
const VAT_PRODUCTS = {
  se: { name: "Self Employed", interfaceSheet: "Vat.xlsx!Vatinterface", purchaseCodeMap: SE_PURCHASE_CODE_MAP },
  ltd: { name: "Company", interfaceSheet: "Vatreturns.xlsx!Vatinterface", purchaseCodeMap: LTD_PURCHASE_CODE_MAP },
};
// Whether a VAT return is derived for the product's books.
export function derivesVatReturn(product) {
  return Object.hasOwn(VAT_PRODUCTS, product);
}
const PRODUCT_NAMES = { bst: "Basic Sole Trader", taxi: "Taxi Driver", se: "Self Employed", ltd: "Company" };
const MONTHS_IN_QUARTER = 3;
const MONTHS_IN_YEAR = 12;
const RATE_TOLERANCE = 1e-9;
const HALF_PENNY = 0.005;
const BOXES_THAT_CAN_DIFFER = ["box1", "box2", "box3", "box4", "box5", "box6", "box7", "box8", "box9"];

/**
 * The ISO day an Excel serial names.
 * @param {number} serial
 * @returns {string}
 */
export function isoFromSerial(serial) {
  return dateFromExcelSerial(serial).toISOString().slice(0, 10);
}

function isoDate(value) {
  if (value === undefined || value === null) return null;
  return new Date(value).toISOString().slice(0, 10);
}

function firstOfMonthsBefore(isoMonthEnd, monthsBefore) {
  const [year, month] = isoMonthEnd.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1 - monthsBefore, 1)).toISOString().slice(0, 10);
}

function monthKey(isoDay) {
  return isoDay.slice(0, 7);
}

function monthsFrom(startDay, endDay) {
  const [[startYear, startMonth], [endYear, endMonth]] = [startDay, endDay].map((day) => day.split("-").map(Number));
  return (endYear - startYear) * MONTHS_IN_YEAR + endMonth - startMonth + 1;
}

// Rounded with a half away from zero, so that a refund rounds as its sale does.
// Math.round takes a negative half up.
function roundHalfAway(value) {
  const size = Math.round(Math.abs(value));
  return value < 0 && size > 0 ? -size : size;
}

function pence(value) {
  return roundHalfAway(value * 100) / 100;
}

function pounds(value) {
  return roundHalfAway(value);
}

function splitGross(gross) {
  return splitVat(gross, VAT_RATE);
}

// The VAT product a book belongs to; any other product is refused, naming the
// business and the products a VAT return is derived for.
function vatProductOf(book, product) {
  const vatProduct = VAT_PRODUCTS[product];
  if (vatProduct) return vatProduct;
  const business = book?.entityInformation?.organizationIdentifier;
  throw new Error(
    `${business ? `${business} is` : "The book is"} a ${PRODUCT_NAMES[product] ?? product} book; ` +
      "a VAT return is derived only for a Self Employed or a Company book",
  );
}

/**
 * The interface rows the engine built for a book: one per period end, with
 * the month figures and, from the first accounting month on, the quarter sums
 * the return boxes read.
 * @param {Object} results - calculateFromDiyaGl() output for a Self Employed (se) or Company (ltd) book
 * @param {string} product - "se" or "ltd"
 * @returns {Array<{row: number, periodEnd: string, dueDate: string, month: Object, quarter: Object|null, flatRate: number}>}
 */
export function interfaceRows(results, product) {
  const sheetName = VAT_PRODUCTS[product]?.interfaceSheet;
  const sheet = sheetName ? results[sheetName] : undefined;
  if (!sheet) throw new Error(`The ${PRODUCT_NAMES[product] ?? product} results carry no VAT interface`);
  const rows = [];
  for (let row = VATINTERFACE_FIRST_ROW; row <= VATINTERFACE_LAST_ROW; row++) {
    const hasQuarter = row >= VATINTERFACE_FIRST_MONTH_ROW;
    rows.push({
      row,
      periodEnd: isoFromSerial(sheet[`B${row}`]),
      dueDate: isoFromSerial(sheet[`C${row}`]),
      month: {
        salesNet: sheet[`D${row}`] || 0,
        salesVat: sheet[`F${row}`] || 0,
        purchasesNet: sheet[`H${row}`] || 0,
        purchasesVat: sheet[`J${row}`] || 0,
        purchasesVatBearingNet: sheet[`N${row}`] || 0,
      },
      quarter: hasQuarter
        ? {
            salesNet: sheet[`E${row}`] || 0,
            salesVat: sheet[`G${row}`] || 0,
            purchasesNet: sheet[`I${row}`] || 0,
            purchasesVat: sheet[`K${row}`] || 0,
            purchasesVatBearingNet: sheet[`O${row}`] || 0,
          }
        : null,
      flatRate: sheet[`M${row}`] || 0,
    });
  }
  return rows;
}

function lineContribution(line, contributes) {
  return {
    entryNumber: line.entryNumber,
    lineNumber: line.lineNumber ?? null,
    date: line[POSTED_ON] ?? line.postingDate,
    ...(line[POSTED_ON] !== undefined && { taxPointDate: line.postingDate }),
    account: line.accountMainID,
    reference: line.documentReference ?? null,
    counterparty: line.detailComment ?? null,
    taxCode: taxCodeOf(line),
    gross: pence(signedAmount(line)),
    contributes: pence(contributes),
  };
}

function taxCodeOf(line) {
  if (isLoanFeeLine(line)) return "E";
  return line.taxCode ?? "S";
}

// A mileage claim is paid at HMRC's rate a mile. No supplier charged VAT on it,
// so it fills no box, unless the line states the VAT on its fuel.
function isMileageClaim(line) {
  return line.sourceJournalID === "purchases" && lineMileage(line) !== undefined && !statesVat(line);
}

function hasRate(line) {
  return typeof line.taxRate === "number";
}

/**
 * The VAT rates a book's tax data states.
 * @param {Object} taxData - the parsed tax data file for the book's year
 * @returns {{standard: number, reduced: number|undefined}}
 */
function ratesOf(taxData) {
  const vat = taxData?.vat ?? {};
  if (typeof vat.standard_rate !== "number") throw new Error("The book's tax data carries no standard rate of VAT (vat.standard_rate)");
  return { standard: vat.standard_rate, reduced: vat.reduced_rate };
}

function isStandardRated(line, rates) {
  if (taxCodeOf(line) !== "S" || line["diya-gl:vatTreatment"] !== undefined || isMileageClaim(line)) return false;
  if (hasRate(line) && Math.abs(line.taxRate - rates.standard) >= RATE_TOLERANCE) return false;
  return !statesVat(line) || Math.abs(line.taxAmount - splitVat(line.amount, rates.standard).vat) < HALF_PENNY;
}

// A line that states its VAT in taxAmount, as a summary line of an invoice
// total does, puts that VAT in the boxes instead of the VAT its rate implies.
function statesVat(line) {
  return typeof line.taxAmount === "number";
}

function statedVat(line) {
  return takesOff(line) ? -line.taxAmount : line.taxAmount;
}

// How a line moves goods or services across the UK border, where that sends
// its figures to boxes other than its tax code's: a Great Britain import of
// goods under postponed VAT accounting, and Northern Ireland's acquisitions
// of goods from and dispatches of goods to EU member states.
const VAT_TREATMENTS = { "postponed-import": "purchases", "eu-acquisition": "purchases", "eu-dispatch": "sales" };
const TREATMENT_TAX_CODES = { "postponed-import": "RC", "eu-acquisition": "RC", "eu-dispatch": "Z" };

function treatmentOf(line) {
  const treatment = line["diya-gl:vatTreatment"];
  if (treatment === undefined) return null;
  if (!(treatment in VAT_TREATMENTS)) {
    throw new Error(
      `Line ${line.entryNumber} carries diya-gl:vatTreatment ${treatment}, which is not one of ${Object.keys(VAT_TREATMENTS).join(", ")}`,
    );
  }
  if (VAT_TREATMENTS[treatment] !== line.sourceJournalID || TREATMENT_TAX_CODES[treatment] !== taxCodeOf(line)) {
    throw new Error(
      `Line ${line.entryNumber} carries diya-gl:vatTreatment ${treatment}, which is for ${VAT_TREATMENTS[treatment]} lines coded ${TREATMENT_TAX_CODES[treatment]}`,
    );
  }
  return treatment;
}

const SUBCONTRACTORS_CODE = "c";

// A purchase under the domestic reverse charge for building and construction
// services is on the sub-contractors account, or carries the CIS fields of a
// sub-contractor payment. One paid gross can have no CIS field, because
// nothing is deducted, so the account tells it.
function isConstructionReverseCharge(line) {
  const isOnSubcontractors = [SE_PURCHASE_CODE_MAP, LTD_PURCHASE_CODE_MAP].some((map) => map[line.accountMainID] === SUBCONTRACTORS_CODE);
  return isOnSubcontractors || line["diya-gl:cisRate"] !== undefined || line["diya-gl:cisDeduction"] !== undefined;
}

function rateFor(line, rates) {
  if (hasRate(line)) return line.taxRate;
  if (taxCodeOf(line) === "R") {
    if (typeof rates.reduced !== "number") {
      throw new Error(
        `Line ${line.entryNumber} is reduced rated, but the book's tax data carries no reduced rate of VAT (vat.reduced_rate)`,
      );
    }
    return rates.reduced;
  }
  return rates.standard;
}

/**
 * What one sales or purchases line puts in each box under its tax code.
 * Sales: S and R put their VAT in box 1 and their net in box 6; Z, E, OS and
 * RC put their whole amount in box 6 (VAT Notice 700/12 section 3.7 counts
 * zero-rated, exempt, outside the scope and reverse charge supplies); NA is
 * not a supply. Purchases: S and R put their VAT in box 4 and their net in
 * box 7; Z and E put their whole amount in box 7; OS and NA are left out of
 * box 7 (section 3.8 leaves out expenditure outside the scope of VAT because
 * it is not consideration for a supply, and wages, PAYE and rates); RC is the
 * customer's reverse charge of section 4.6: the VAT on the amount goes in
 * box 1 and box 4 and the amount in box 7, and in box 6 too unless it is a
 * construction service under the domestic reverse charge. A line that states
 * its VAT in taxAmount puts that VAT in box 1 or box 4 and the rest of its
 * amount in box 6 or box 7. A diya-gl:vatTreatment moves the figures: a
 * postponed-import purchase (RC) puts its VAT in boxes 1 and 4 and its amount
 * in box 7 only (VAT Notice 700/12 sections 3.2, 3.5 and 3.8); an
 * eu-acquisition purchase (RC) puts its VAT in boxes 2 and 4 and its amount in
 * boxes 7 and 9 (sections 3.3, 3.5, 3.8 and 3.10); an eu-dispatch sale (Z)
 * puts its amount in boxes 6 and 8 (sections 3.7 and 3.9).
 * @param {Object} line - a sales or purchases journal line
 * @param {{standard: number, reduced: number|undefined}} rates
 * @returns {{box1?: number, box2?: number, box4?: number, box6?: number, box7?: number, box8?: number, box9?: number}}
 */
function boxesOfLine(line, rates) {
  if (isMileageClaim(line)) return {};
  const sale = line.sourceJournalID === "sales";
  const gross = signedAmount(line);
  const code = taxCodeOf(line);
  const treatment = treatmentOf(line);
  switch (code) {
    case "S":
    case "R": {
      const vat = statesVat(line) ? statedVat(line) : splitVat(gross, rateFor(line, rates)).vat;
      const net = gross - vat;
      return sale ? { box1: vat, box6: net } : { box4: vat, box7: net };
    }
    case "Z":
    case "E":
      if (treatment === "eu-dispatch") return { box6: gross, box8: gross };
      return sale ? { box6: gross } : { box7: gross };
    case "OS":
      return sale ? { box6: gross } : {};
    case "NA":
      return {};
    case "RC": {
      if (sale) return { box6: gross };
      const vat = statesVat(line) ? statedVat(line) : gross * rateFor(line, rates);
      if (treatment === "postponed-import") return { box1: vat, box4: vat, box7: gross };
      if (treatment === "eu-acquisition") return { box2: vat, box4: vat, box7: gross, box9: gross };
      return isConstructionReverseCharge(line) ? { box1: vat, box4: vat, box7: gross } : { box1: vat, box4: vat, box6: gross, box7: gross };
    }
    default:
      throw new Error(`Line ${line.entryNumber} carries tax code ${code}, which is not one a VAT return knows`);
  }
}

// The Flat Rate Scheme a book declares, or null; a scheme with no percentage
// is refused, because its return is neither the scheme's nor the standard one,
// and so is a percentage with no word of the scheme, which can be either.
function flatRateSchemeToFile(book) {
  if (leavesSchemeUnsaid(book)) {
    throw new Error(
      `The records of ${book.entityInformation.organizationIdentifier ?? "the business"} give a flat rate percentage (tax.vat flatRatePercentage) and do not say whether the business is on the VAT Flat Rate Scheme (tax.vat flatRateScheme), so its VAT return cannot be worked out`,
    );
  }
  const scheme = flatRateSchemeOf(book);
  if (scheme && !scheme.stated) {
    throw new Error(
      `The book declares ${book.entityInformation.organizationIdentifier ?? "the business"} on the VAT Flat Rate Scheme but states no flat rate percentage (${scheme.percentField}), so its VAT return cannot be worked out`,
    );
  }
  return scheme;
}

// "12.5%", or "11.5% and then 12.5%" for a quarter whose percentage changes.
function percentsOf(lines, scheme) {
  const percents = lines
    .map((line) => ({ date: line.postingDate, percent: scheme.percentOn(line.postingDate) }))
    .sort((a, b) => (a.date < b.date ? -1 : 1))
    .map(({ percent }) => percent)
    .filter((percent, index, all) => percent > 0 && percent !== all[index - 1]);
  return percents.map((percent) => `${percent}%`).join(" and then ");
}

// Capital expenditure goods whose VAT a flat-rate business reclaims outside the
// scheme: a single purchase of £2,000 or more including VAT (VAT Notice 733
// paragraph 15.2), posted to the fixed asset purchases account.
const FLAT_RATE_CAPITAL_GOODS_THRESHOLD = 2000;

// A line's amount with its VAT. An acquisition's leaves out the VAT that the
// business accounts for itself.
function amountWithVat(line, rates) {
  const selfAccounted = treatmentOf(line) === "eu-acquisition" ? boxesOfLine(line, rates).box2 : 0;
  return Math.abs(line.amount) + Math.abs(selfAccounted);
}

/**
 * The lines of a quarter that are part of a single purchase of capital
 * expenditure goods of £2,000 or more. The purchase is the measure and not the
 * line: goods "from one supplier at one time ... count as one purchase of
 * capital expenditure goods" (VAT Notice 733 paragraph 15.3). Lines are one
 * purchase when they have the same supplier, day and invoice.
 * @param {Array} lines
 * @param {{standard: number, reduced: number|undefined}} rates
 * @param {Object} vatProduct
 * @returns {Set<Object>}
 */
function flatRateCapitalGoods(lines, rates, vatProduct) {
  const purchases = new Map();
  for (const line of lines) {
    if (line.sourceJournalID !== "purchases" || vatProduct.purchaseCodeMap[line.accountMainID] !== "fa") continue;
    const supplier = line.detailComment?.trim();
    // A line that names no supplier is with no other.
    const key = supplier ? JSON.stringify([supplier, isoDate(line.postingDate), line.documentReference ?? "", takesOff(line)]) : line;
    purchases.set(key, [...(purchases.get(key) ?? []), line]);
  }
  const isLargeEnough = (purchase) =>
    purchase.reduce((total, line) => total + amountWithVat(line, rates), 0) >= FLAT_RATE_CAPITAL_GOODS_THRESHOLD - HALF_PENNY;
  return new Set([...purchases.values()].filter(isLargeEnough).flat());
}

/**
 * What one line puts in each box under the Flat Rate Scheme (VAT Notice 733).
 * Sales coded S, R, Z or E are flat rate turnover, VAT inclusive: the flat
 * rate of their amount in box 1 and their amount in box 6 (paragraphs 6.2,
 * 7.4, 7.7); sales outside the scope (OS, NA) are left out (paragraph 6.3); a
 * reverse charge sale keeps box 6 alone. Purchases reclaim no VAT, so box 4
 * holds only capital expenditure goods (paragraph 15.2), and box 7 only their
 * value excluding VAT, the reverse charge purchases and box 9's amounts (VAT
 * Notice 700/12 section 4.1: "Usually there'll be no figure in this box"); an
 * ordinary purchase fills no box. A reverse charge purchase of services puts its
 * VAT in boxes 1 and 4 (paragraph 6.4), an import under postponed VAT
 * accounting its VAT in box 1 alone (paragraph 6.5). A Northern Ireland
 * acquisition puts its VAT in box 2 at the standard rate (paragraph 6.4) and
 * none in box 4, because "you cannot recover VAT on acquisitions from the EU"
 * (paragraph 2.4), unless they are capital expenditure goods; its value goes
 * in boxes 7 and 9.
 * @param {Object} line
 * @param {{standard: number, reduced: number|undefined}} rates
 * @param {number} flatPercent
 * @param {Set<Object>} capitalGoods - from flatRateCapitalGoods
 * @returns {Object} box -> contribution
 */
function flatRateBoxesOfLine(line, rates, flatPercent, capitalGoods) {
  const gross = signedAmount(line);
  const code = taxCodeOf(line);
  const standard = boxesOfLine(line, rates);
  if (line.sourceJournalID === "sales") {
    if (code === "OS" || code === "NA") return {};
    if (code === "RC") return { box6: gross };
    const boxes = { box1: (gross * flatPercent) / 100, box6: gross };
    if (standard.box8 !== undefined) boxes.box8 = standard.box8;
    return boxes;
  }
  if (code === "RC") {
    const treatment = treatmentOf(line);
    if (treatment === "eu-acquisition") {
      if (capitalGoods.has(line)) return standard;
      const { box4: _notRecovered, ...due } = standard;
      return due;
    }
    if (treatment === "postponed-import") return { box1: standard.box1, box7: standard.box7 };
    return { box1: standard.box1, box4: standard.box4, box7: standard.box7 };
  }
  if (!capitalGoods.has(line)) return {};
  const boxes = {};
  if (standard.box4 !== undefined) boxes.box4 = standard.box4;
  if (standard.box7 !== undefined) boxes.box7 = standard.box7;
  return boxes;
}

function percent(rate) {
  return `${Math.round(rate * 1000) / 10}%`;
}

function money(value) {
  return value.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: "negative" });
}

function wholePounds(value) {
  return value.toLocaleString("en-GB", { maximumFractionDigits: 0, signDisplay: "negative" });
}

function codeCounts(lines) {
  const counts = new Map();
  for (const line of lines) counts.set(taxCodeOf(line), (counts.get(taxCodeOf(line)) || 0) + 1);
  return [...counts.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([code, count]) => `${count} ${code}`)
    .join(", ");
}

// Each box that parts from the workbook's VAT return, as "box 1 £x (workbook £y)".
function boxDifferences(boxes, workbookBoxes) {
  const differing = BOXES_THAT_CAN_DIFFER.filter((box) => Math.abs(boxes[box] - workbookBoxes[box]) >= 0.005);
  const figure = (box, value) => (["box6", "box7", "box8", "box9"].includes(box) ? wholePounds(value) : money(value));
  return differing.map((box) => `box ${box.slice(3)} £${figure(box, boxes[box])} (workbook £${figure(box, workbookBoxes[box])})`);
}

function propertyLinesLeftOut(property) {
  return `The boxes take ${property.length} property ${property.length === 1 ? "line" : "lines"} that the workbook's VAT return leaves out`;
}

// The sentence that tells a reader how the boxes part from the workbook's
// VAT return, or null when no box does.
function workbookDifferenceOf(
  book,
  boxes,
  workbookBoxes,
  departing,
  { property, besideWorkbook, inWorkbookAlone, moved, mileageClaim, beforeStart },
) {
  const parts = boxDifferences(boxes, workbookBoxes);
  if (parts.length === 0) return null;
  if (property.length > 0 || besideWorkbook.length > 0 || inWorkbookAlone > 0 || moved > 0 || mileageClaim > 0 || beforeStart > 0) {
    const count = departing.length;
    const codes = count > 0 ? `, and ${count} ${count === 1 ? "line is" : "lines are"} not standard rated (${codeCounts(departing)})` : "";
    const taken = [
      property.length > 0 && propertyLinesLeftOut(property),
      besideWorkbook.length > 0 && noColumnWords(book, besideWorkbook),
      inWorkbookAlone > 0 && inWorkbookAloneWords(inWorkbookAlone),
      moved > 0 && taxPointWords(moved),
      beforeStart > 0 && beforeStartWords(beforeStart),
      mileageClaim > 0 && mileageClaimWords(mileageClaim),
    ].filter(Boolean);
    return `${taken.join(". ")}${codes}: ${parts.join(", ")}.`;
  }
  return (
    `${departing.length} sales and purchases ${departing.length === 1 ? "line is" : "lines are"} not standard rated (${codeCounts(departing)}), ` +
    `so the boxes follow each line's tax code and differ from the workbook's VAT return, which counts every sale in box 6 and every purchase in box 7 and charges no VAT on a reverse charge: ` +
    `${parts.join(", ")}.`
  );
}

// The month of the year whose tab holds a line: the month its date names, and,
// in a workbook that holds a line dated outside its year, that month of the
// year the workbook is for.
function tabMonthOf(book, outside) {
  const opens = monthKey(isoDate(book.documentInfo.periodCoveredStart));
  const strays = new Set(outside.map((line) => line.date));
  return (line) => {
    if (!strays.has(isoDate(line.postingDate))) return monthKey(line.postingDate);
    const month = isoDate(line.postingDate).slice(5, 7);
    const year = Number(opens.slice(0, 4)) + (month < opens.slice(5, 7) ? 1 : 0);
    return `${year}-${month}`;
  };
}

// The journal lines behind one quarter, bucketed the way the engine's month
// tabs and straddling sheets take them: a line without diya-gl:vatPeriodEnd
// lands on the month its postingDate names; a line with it lands on the
// interface row carrying that period end. A Self Employed mileage claim is
// priced by the sheet and carries no VAT, so it is left out.
//
// A Self Employed book's lines on property accounts come apart from the
// trade's, because the engine's journals take none of them.
//
// monthOf is the month whose tab holds a line (tabMonthOf).
function linesForQuarter(lines, quarterRows, vatProduct, monthOf) {
  const monthEnds = new Set(quarterRows.map((r) => r.periodEnd));
  const months = new Set(quarterRows.map((r) => monthKey(r.periodEnd)));
  const inQuarter = (line) => {
    if (isStraddlingLine(line)) return monthEnds.has(isoDate(line["diya-gl:vatPeriodEnd"]));
    return months.has(monthOf(line));
  };
  const sales = lines.filter((l) => l.sourceJournalID === "sales" && LTD_SALES_CODE_MAP[l.accountMainID] && inQuarter(l));
  const purchases = lines.filter(
    (l) =>
      l.sourceJournalID === "purchases" &&
      vatProduct.purchaseCodeMap[l.accountMainID] &&
      !(vatProduct === VAT_PRODUCTS.se && lineMileage(l) !== undefined) &&
      inQuarter(l),
  );
  const property = vatProduct === VAT_PRODUCTS.se ? lines.filter((l) => isPropertySupply(l) && inQuarter(l)) : [];
  return { sales, purchases, property };
}

// The day a line was posted on, kept on a copy that stands at its tax point.
const POSTED_ON = Symbol("postingDate");

/**
 * The lines, each at its tax point: a sale or purchase that states one other
 * than its date (taxPointDate) is a copy dated on it. VAT is due in the period
 * in which the tax point occurs, at the rate in force at that time (VAT Notice
 * 700 section 14.1). A line that names its VAT period (diya-gl:vatPeriodEnd)
 * stays in that one.
 * @param {Array} lines
 * @returns {Array} the same array when no line states another day
 */
function atTheirTaxPoints(lines) {
  const statesAnother = (line) =>
    (line.sourceJournalID === "sales" || line.sourceJournalID === "purchases") &&
    line.taxPointDate !== undefined &&
    !isStraddlingLine(line) &&
    isoDate(line.taxPointDate) !== isoDate(line.postingDate);
  if (!lines.some(statesAnother)) return lines;
  return lines.map((line) =>
    statesAnother(line) ? { ...line, postingDate: isoDate(line.taxPointDate), [POSTED_ON]: isoDate(line.postingDate) } : line,
  );
}

// The lines a return counts, each at its tax point: the year's own lines, and
// one dated outside the year whose tax point is inside it.
function countedByTaxPoint(book, everyPosted, posted) {
  const dated = atTheirTaxPoints(everyPosted);
  if (dated === everyPosted) return posted;
  const byDate = new Set(posted);
  const byTaxPoint = new Set(linesTheYearCounts(book, dated));
  return dated.filter((line, index) => byDate.has(everyPosted[index]) || byTaxPoint.has(line));
}

// The workbook's figures of a period: those of its months added together, which
// for three months are the interface's quarter columns.
function monthsAdded(periodRows) {
  const total = (field) => periodRows.reduce((sum, { month }) => sum + month[field], 0);
  return Object.fromEntries(
    ["salesNet", "salesVat", "purchasesNet", "purchasesVat", "purchasesVatBearingNet"].map((field) => [field, total(field)]),
  );
}

// The number of lines that the tax point takes into the quarter or out of it.
function movedByTaxPoint(quarterLines, byPostingDate, from, to) {
  const isInQuarter = (day) => day >= from && day <= to;
  const taken = quarterLines.filter((line) => line[POSTED_ON] !== undefined && !isInQuarter(line[POSTED_ON])).length;
  const given = byPostingDate.filter(
    (line) => line.taxPointDate !== undefined && !isStraddlingLine(line) && !isInQuarter(isoDate(line.taxPointDate)),
  ).length;
  return taken + given;
}

function taxPointWords(count) {
  return `${count} ${count === 1 ? "line counts" : "lines count"} by the tax point and not by the date, which the workbook's VAT return goes by`;
}

/**
 * The sales and purchases lines of a quarter on an account that the journals
 * have no column for. VAT follows the supply and not the account, so such a
 * line fills the boxes by its own tax code; one that is no supply, or that
 * says nothing of its VAT, fills none.
 * A Self Employed book's property accounts have their own rule, and a mileage
 * claim fills no box on any account.
 * @returns {Array}
 */
function linesWithNoColumn(lines, quarterRows, vatProduct, monthOf) {
  const monthEnds = new Set(quarterRows.map((r) => r.periodEnd));
  const months = new Set(quarterRows.map((r) => monthKey(r.periodEnd)));
  const columns = { sales: LTD_SALES_CODE_MAP, purchases: vatProduct.purchaseCodeMap };
  const isSelfEmployed = vatProduct === VAT_PRODUCTS.se;
  return lines.filter((line) => {
    const known = columns[line.sourceJournalID];
    if (!known || known[line.accountMainID]) return false;
    if (isMileageClaim(line) || (isSelfEmployed && propertyAccount(line.accountMainID))) return false;
    return isStraddlingLine(line) ? monthEnds.has(isoDate(line["diya-gl:vatPeriodEnd"])) : months.has(monthOf(line));
  });
}

// Whether a line puts a figure in any box, in or out of the Flat Rate Scheme.
function isSupply(line) {
  return line.sourceJournalID === "sales" ? taxCodeOf(line) !== "NA" : !["OS", "NA"].includes(taxCodeOf(line));
}

// A line on an account of the workbook's own takes the standard rate when it
// says nothing. An account that the book made can hold wages or a loan, so a
// line there has to say its VAT itself.
function saysItsVat(line) {
  return line.taxCode !== undefined || hasRate(line) || statesVat(line);
}

// Why the boxes are the workbook's own: each line that says its VAT is at the
// standard rate, and any other is taken at it.
function standardRatedWords(quarterLines, noCode, span) {
  const boxes = "so the boxes are the workbook's VAT return.";
  const rate = percent(VAT_RATE);
  if (noCode === 0) return `Every sales and purchases line in the ${span} is standard rated at ${rate}, ${boxes}`;
  if (noCode === quarterLines.length) return `Every sales and purchases line in the ${span} is taken at ${rate}, ${boxes}`;
  return `Every sales and purchases line in the ${span} that states a VAT code is standard rated, and the others are taken at ${rate}, ${boxes}`;
}

function sideUnclearNote(sideUnclear) {
  const entries = sideUnclear.map(({ entryNumber }) => entryNumber).join(", ");
  return (
    `A sale is entered as a debit, or a purchase as a credit: ${entries}. The boxes count each as a sale or a purchase. ` +
    "Make each one that is a refund a credit note, and take the side off each one that is not."
  );
}

function noCodeNote(noCode, standardRate) {
  const one = noCode.length === 1;
  return (
    `${noCode.length} ${one ? "line states" : "lines state"} no VAT code and ${one ? "is" : "are"} taken at the standard rate of ${percent(standardRate)}, ` +
    `as the workbook takes ${one ? "it" : "them"}. Give a VAT code to each line that is not standard rated, such as insurance (E), a zero-rated cost (Z) or wages (NA).`
  );
}

const NO_VAT_CODE = "it has no VAT code, and its account does not say one, so it is in no box. Add its VAT code, and the return counts it.";
const NO_SUPPLY = "it is no supply for VAT, by its tax code, so it is in no box.";

const VAT_OF_ANOTHER_JOURNAL = {
  bank: "it states VAT on a bank line, and the boxes read sales and purchases alone. Enter the cost as a purchase, or the income as a sale, with that VAT.",
  journal:
    "it states VAT on a journal line, and the boxes read sales and purchases alone. Enter it as a purchase when the VAT is to be claimed, or as a sale when it is owed.",
};

// The bank and journal lines of a VAT period that state VAT, which no box
// holds. The amount named is the VAT.
function vatOnOtherJournals(lines, from, to) {
  return lines
    .filter((line) => VAT_OF_ANOTHER_JOURNAL[line.sourceJournalID] && statesVat(line) && line.taxAmount !== 0)
    .filter((line) => isoDate(line.postingDate) >= from && isoDate(line.postingDate) <= to)
    .map((line) => leftOutLine(line, line.taxAmount, VAT_OF_ANOTHER_JOURNAL[line.sourceJournalID]));
}

function noColumnWords(book, noColumn) {
  const accounts = [...new Set(noColumn.map((line) => String(line.accountMainID)))].sort(accountOrderOf(book));
  return (
    `The boxes take ${noColumn.length} ${noColumn.length === 1 ? "line" : "lines"} on ${accounts.length === 1 ? "account" : "accounts"} ` +
    `${accounts.map((account) => accountNameOf(book, account)).join("; ")}, which the workbook's VAT return has no column for`
  );
}

const MONTH_TABS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// The mileage claim of a quarter that the Self Employed Purchases tabs work out
// from the miles (G2). It is in each tab's net total, which the VAT sheet reads
// for box 7, and no line of the quarter holds it.
function mileageClaimInWorkbook(results, quarterRows, vatProduct) {
  if (vatProduct !== VAT_PRODUCTS.se) return 0;
  return quarterRows
    .filter(({ row }) => row >= VATINTERFACE_FIRST_MONTH_ROW && row < VATINTERFACE_FIRST_MONTH_ROW + MONTHS_IN_YEAR)
    .reduce((total, { periodEnd }) => total + (results[`Purchases.xlsx!${MONTH_TABS[Number(periodEnd.slice(5, 7)) - 1]}`]?.G2 || 0), 0);
}

function mileageClaimWords(claim) {
  return `The workbook's VAT return has the mileage claim of £${money(claim)} in box 7, and a claim carries no VAT and fills no box`;
}

function inWorkbookAloneWords(count) {
  return `The workbook's VAT return takes ${count} ${count === 1 ? "line" : "lines"} that the boxes leave out, because ${count === 1 ? "it is" : "they are"} no supply or ${count === 1 ? "has" : "have"} no VAT code`;
}

function dayAfter(isoDay, days = 1) {
  const day = new Date(`${isoDay}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

/**
 * The days of a quarter that are outside the book's own year, and how many of
 * the quarter's lines the book holds for them: a line dated in them, or one
 * that names a period end in them (diya-gl:vatPeriodEnd). A quarter that
 * crosses the year end can be complete by such lines, or can lack what is in
 * another book, and only the person knows which.
 * @param {Object} book - parsed book.toml
 * @param {string} from - the quarter's first day
 * @param {string} to - its last day
 * @param {Array} quarterLines - the lines that the quarter's return counts
 * @returns {Array<{from: string, to: string, lines: number}>} empty for a quarter inside the year
 */
function daysNotCovered(book, from, to, quarterLines) {
  const starts = isoDate(book.documentInfo?.periodCoveredStart);
  const ends = isoDate(book.documentInfo?.periodCoveredEnd);
  const outside = [];
  if (starts && from < starts) outside.push({ from, to: to < starts ? to : dayAfter(starts, -1) });
  if (ends && to > ends) outside.push({ from: from > ends ? from : dayAfter(ends), to });
  return outside.map((days) => ({
    ...days,
    lines: quarterLines.filter((line) => {
      const day = isoDate(isStraddlingLine(line) ? line["diya-gl:vatPeriodEnd"] : line.postingDate);
      return day >= days.from && day <= days.to;
    }).length,
  }));
}

// The workbook's forms hold a quarter, so a longer period is held to its months.
function longPeriodNote(months) {
  return `This VAT period reaches over ${months} months. The workbook's VAT return form holds three, so the workbook's figures here are those of its ${months} months added together.`;
}

const COUNTS_BY_INVOICE_DATE =
  "The boxes count each invoice on its own date, or on its tax point when it states one, whether or not it is paid. " +
  "A business on the VAT Cash Accounting Scheme counts the payments instead (VAT Notice 700/12 section 4.2 and VAT Notice 731), so these boxes are not its return.";

function startsOnNote(start, isLater) {
  if (isLater)
    return `The boxes count from ${dayInWords(start)}, the day given as the start of this VAT period, and no line dated before it.`;
  return `The boxes count from ${dayInWords(start)}. A business in its first VAT period counts from the day it registered for VAT, so give that day as the start of the period.`;
}

function beforeStartWords(count) {
  return `The workbook's VAT return counts ${count} ${count === 1 ? "line" : "lines"} dated before this VAT period starts`;
}

function notCoveredNote({ from, to, lines }, span) {
  const held = lines === 0 ? "holds no line" : `holds ${lines} ${lines === 1 ? "line" : "lines"}`;
  return (
    `The ${span}'s days from ${dayInWords(from)} to ${dayInWords(to)} are outside the book's year, and the book ${held} for them. ` +
    "Sales and purchases of those days that are in another book are not in the boxes."
  );
}

// A trade line dated in a month that the workbook does not carry stops the
// return, because the lines no longer agree with the VAT interface. The
// interface takes no property line and no line on an account with no column, so
// they are held to the same months here: a line for a VAT period on either side
// of the year says so with diya-gl:vatPeriodEnd.
function refuseOutsideYear(book, entries, what, rows) {
  const firstMonth = VATINTERFACE_FIRST_MONTH_ROW - VATINTERFACE_FIRST_ROW;
  const months = new Set(rows.slice(firstMonth, firstMonth + MONTHS_IN_YEAR).map((row) => monthKey(row.periodEnd)));
  const outside = entries.filter((line) => !isStraddlingLine(line) && !months.has(monthKey(line.postingDate)));
  if (outside.length > 0) {
    throw new Error(
      `${what} are dated outside the accounting year: ${outside.map((line) => `${line.entryNumber} (${line.postingDate})`).join(", ")}; ` +
        "an entry of another year's book, or one with no diya-gl:vatPeriodEnd, cannot go in this return",
    );
  }
  const { periodCoveredStart, periodCoveredEnd } = book.documentInfo;
  for (const line of entries.filter(isStraddlingLine)) {
    straddlingPeriodLabel(line["diya-gl:vatPeriodEnd"], new Date(periodCoveredStart), new Date(periodCoveredEnd));
  }
}

// What the workbook's Purchases and Sales sheets take from each line: VAT at
// the standard rate, except a line whose code carries no VAT and a Company's
// loan fee, whose VAT cell the writer sets to nil, and a line that states its
// VAT or has a rate of its own, whose VAT cell the writer sets to that VAT. A book on the Flat Rate Scheme has the scheme's
// marks instead: a sale the marker prices takes the flat percentage of its
// gross, and a purchase the marker leaves at the nil rate takes none.
function sumContributions(lines, part, vatProduct, flatScheme) {
  return lines.reduce((total, line) => {
    const gross = signedAmount(line);
    const marks = lineVatMarks(
      line,
      flatRateOf(line, flatScheme, { purchaseCodeMap: vatProduct.purchaseCodeMap, straddling: isStraddlingLine(line) }),
    );
    let split;
    if (marks.vat_exempt || (vatProduct === VAT_PRODUCTS.ltd && isLoanFeeLine(line))) split = { vat: 0, net: gross };
    else if (marks.stated_vat !== undefined) split = { vat: marks.stated_vat, net: gross - marks.stated_vat };
    else if (marks.flat_rate_percent !== undefined) {
      const vat = (gross * marks.flat_rate_percent) / 100;
      split = { vat, net: gross - vat };
    } else if (marks.flat_rate_purchase) split = { vat: 0, net: gross };
    else split = splitGross(gross);
    if (part === "vatBearingNet") return total + (split.vat !== 0 ? split.net : 0);
    return total + split[part];
  }, 0);
}

function sumBox(treated, box) {
  return treated.reduce((total, { boxes }) => total + (boxes[box] ?? 0), 0);
}

function linesOfBox(treated, box) {
  return treated.filter(({ boxes }) => box in boxes).map(({ line, boxes }) => lineContribution(line, boxes[box]));
}

function reconcile(label, attributed, engine) {
  if (Math.abs(attributed - engine) > 0.005) {
    throw new Error(
      `The lines attributed to ${label} sum to ${pence(attributed)} but the book's VAT interface carries ${pence(engine)}; ` +
        "a line is dated outside the accounting year or posts to a month the interface does not carry, so this return cannot be derived",
    );
  }
}

/**
 * The nine VAT return boxes for the quarter ending on periodEnd, from a Self
 * Employed (se) or Company (ltd) book that declares itself VAT registered.
 * @param {Object} book - parsed book.toml
 * @param {Array} lines - parsed lines.jsonl entries
 * @param {{periodEnd: string, periodStart?: string, periodKey?: string}} params - periodEnd is the
 *   obligation's period end (YYYY-MM-DD); resources is the loader the tax data reads through (defaults to reading app/); periodStart is the period's first day, for one that is not the quarter: a first period opens on the day of registration, inside the quarter or in an earlier month of the book; periodKey is
 *   echoed back untouched
 * @returns {Promise<Object>} { vatRegistrationNumber, periodKey, periodStart, periodEnd, dueDate, scheme,
 *   months, boxes, hmrc, hmrcExact, followsTaxCodes, workbookBoxes, workbookDifference, lines, notes, notCovered, leftOut, sideUnclear, warnings? }:
 *   hmrcExact holds boxes 6 to 9 under HMRC's names before they are rounded to the pound, for a caller that adds the
 *   returns of several books and rounds the sum;
 *   notCovered holds the days of the quarter that are outside the book's year, as { from, to, lines },
 *   with the number of the quarter's lines that the book holds for them;
 *   leftOut names each line on an account that the workbook has no column for and that is no supply, or that has no
 *   VAT code, rate or amount to go by, and each line of the quarter's days that is dated outside the book's year;
 *   sideUnclear names each sale entered as a debit and each purchase entered as a credit, which the boxes
 *   count as a sale and a purchase;
 *   warnings, for a book read from a workbook, names the lines dated outside its year that the workbook counts here;
 *   workbookBoxes are the package's own VAT return, which counts every line net of the VAT in it; followsTaxCodes
 *   is true when a line in the quarter is not standard rated, is on a property account or is on an
 *   account that the workbook has no column for, or when a tax point moves a line into the quarter
 *   or out of it, and
 *   workbookDifference then names each box that differs from the package's (null when none does)
 */
export async function deriveVatReturn(book, lines, { periodEnd, periodStart, periodKey, resources } = {}) {
  if (!book || !lines) throw new Error("deriveVatReturn requires a book and its lines");
  if (!periodEnd) throw new Error("deriveVatReturn requires periodEnd (the obligation's period end, YYYY-MM-DD)");
  const product = productOf(book);
  vatProductOf(book, product);
  refuseUnregistered(book);
  const taxData = await loadTaxDataForBook(book, { resources });
  const results = calculateFromDiyaGl(book, lines, product, taxData, diyaGlToScenario(book, lines, product));
  return vatReturnFromResults(book, lines, taxData, results, { periodEnd, periodStart, periodKey });
}

function refuseUnregistered(book) {
  if (book.entityInformation?.["diya-gl:vatRegistered"] !== true) {
    const business = book.entityInformation?.organizationIdentifier;
    throw new Error(
      `The book does not declare ${business ?? "the business"} VAT registered (entityInformation diya-gl:vatRegistered), so it carries no VAT return`,
    );
  }
}

function dayInWords(iso) {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

/**
 * The quarter that ends on a month end.
 * @param {string} monthEnd - YYYY-MM-DD
 * @returns {{start: string, end: string}}
 */
export function vatQuarterEnding(monthEnd) {
  return { start: firstOfMonthsBefore(monthEnd, MONTHS_IN_QUARTER - 1), end: monthEnd };
}

const TAX_YEAR_LAST_DAY = "04-05";

// The first month that a book holds a VAT figure for: the first of its year, or
// of its month tabs when they open later. The Company's tabs are the twelve
// months to its year end, and the Self Employed ones the tax year from April.
function firstMonthOf(book) {
  const end = isoDate(book.documentInfo.periodCoveredEnd);
  const endYear = Number(end.slice(0, 4));
  const tabsOpen =
    productOf(book) === "se"
      ? `${end.slice(5) <= TAX_YEAR_LAST_DAY ? endYear - 1 : endYear}-04-01`
      : firstOfMonthsBefore(end, MONTHS_IN_YEAR - 1);
  const yearOpens = firstOfMonthsBefore(isoDate(book.documentInfo.periodCoveredStart), 0);
  return yearOpens > tabsOpen ? yearOpens : tabsOpen;
}

/**
 * Why no VAT return can be worked out for the days of a period, or null when
 * one can. A period ends on a month end. It opens inside the quarter that ends
 * that day, or, as a first one can, in an earlier month that the book holds.
 * @param {{start: string, end: string}} period - YYYY-MM-DD
 * @param {Object} [book] - parsed book.toml; without one, only what is true of every book is told
 * @returns {null|{id: "not-month-end"|"ends-before-start"|"before-book", message: string, quarters: Array<{start: string, end: string}>}}
 *   quarters are the ones next to the period that a return can be worked out for
 */
export function vatPeriodFault({ start, end }, book) {
  const [year, month] = end.split("-").map(Number);
  const monthEnd = (months) => new Date(Date.UTC(year, month - 1 + months, 0)).toISOString().slice(0, 10);
  if (end !== monthEnd(1)) {
    return {
      id: "not-month-end",
      message: `DIYA-GL works out VAT periods that end on the last day of a month, and ${dayInWords(end)} is not one. The month ends next to it are ${dayInWords(monthEnd(0))} and ${dayInWords(monthEnd(1))}.`,
      quarters: [monthEnd(0), monthEnd(1)].map(vatQuarterEnding),
    };
  }
  const quarter = vatQuarterEnding(end);
  const quarterWords = `The quarter that ends on ${dayInWords(end)} starts on ${dayInWords(quarter.start)}.`;
  if (start > end) {
    return {
      id: "ends-before-start",
      message: `A VAT period starts on or before the day it ends, and ${dayInWords(start)} to ${dayInWords(end)} is not one. ${quarterWords}`,
      quarters: [quarter],
    };
  }
  if (book && start < quarter.start && start < firstMonthOf(book)) {
    return {
      id: "before-book",
      message: `This DIYA-GL book's months start on ${dayInWords(firstMonthOf(book))}, so the VAT period from ${dayInWords(start)} to ${dayInWords(end)} is not one that it can answer. ${quarterWords}`,
      quarters: [quarter],
    };
  }
  return null;
}

// Why no row of the VAT interface ends on the month end asked for, in words for the person who asked.
function noPeriodMessage(wantedEnd, rows) {
  const quarters = rows.filter((r) => r.quarter);
  return `This DIYA-GL book has no VAT period that ends on ${dayInWords(wantedEnd)}. Its VAT periods end on a month end from ${dayInWords(quarters[0].periodEnd)} to ${dayInWords(quarters[quarters.length - 1].periodEnd)}.`;
}

/**
 * deriveVatReturn's answer from results the caller already holds: the
 * book's tax data and its calculated results.
 * @param {Object} book - parsed book.toml
 * @param {Array} lines - parsed lines.jsonl entries
 * @param {Object} taxData - the book's tax year data
 * @param {Object} results - calculateFromDiyaGl output for the book and lines
 * @param {{periodEnd: string, periodStart?: string, periodKey?: string}} params - as deriveVatReturn takes them
 * @returns {Object} what deriveVatReturn resolves to
 */
export function vatReturnFromResults(book, lines, taxData, results, { periodEnd, periodStart, periodKey } = {}) {
  if (!periodEnd) throw new Error("vatReturnFromResults requires periodEnd (the obligation's period end, YYYY-MM-DD)");
  const product = productOf(book);
  const vatProduct = vatProductOf(book, product);
  refuseUnregistered(book);
  const entity = book.entityInformation ?? {};
  const rows = interfaceRows(results, product);
  const wantedEnd = isoDate(periodEnd);
  const { start: expectedStart } = vatQuarterEnding(wantedEnd);
  // The first VAT period of a business opens on the day it registered.
  const start = periodStart ? isoDate(periodStart) : expectedStart;
  const fault = vatPeriodFault({ start, end: wantedEnd }, book);
  const index = rows.findIndex((r) => r.periodEnd === wantedEnd);
  if (index < 0) {
    throw new Error(fault?.id === "not-month-end" ? fault.message : noPeriodMessage(wantedEnd, rows));
  }
  const row = rows[index];
  if (!row.quarter) {
    throw new Error(
      `The period ending ${wantedEnd} is before the book's accounting year; the earliest quarter this book answers ends ${rows[VATINTERFACE_FIRST_MONTH_ROW - VATINTERFACE_FIRST_ROW].periodEnd}`,
    );
  }
  if (fault) throw new Error(fault.message);
  const isLong = start < expectedStart;
  const monthCount = isLong ? monthsFrom(start, wantedEnd) : MONTHS_IN_QUARTER;
  const span = isLong ? "period" : "quarter";
  const quarterRows = rows.slice(index - (monthCount - 1), index + 1);
  const inMonths = monthsAdded(quarterRows);
  const everyPosted = postedLines(lines);
  const posted = linesTheYearCounts(book, everyPosted);
  const { leftOut: datedOutside, warnings: strays } = linesOutsideYear(book, lines);
  const monthOf = tabMonthOf(book, strays);
  // The workbook goes by each line's date, so its figures are reconciled by it.
  const { sales, purchases, property: propertyByDate } = linesForQuarter(posted, quarterRows, vatProduct, monthOf);
  refuseOutsideYear(book, propertyByDate, "property entries", rows);
  const noColumnByDate = linesWithNoColumn(posted, quarterRows, vatProduct, monthOf);
  refuseOutsideYear(book, noColumnByDate, "entries on an account that the workbook has no column for", rows);
  // The workbook's entry sheets for the periods either side of the year take a line whatever its account.
  const onEntrySheets = new Set(noColumnByDate.filter((line) => isStraddlingLine(line) && !propertyAccount(line.accountMainID)));
  const inWorkbook = {
    sales: [...sales, ...[...onEntrySheets].filter((line) => line.sourceJournalID === "sales")],
    purchases: [...purchases, ...[...onEntrySheets].filter((line) => line.sourceJournalID === "purchases")],
  };
  const dated = countedByTaxPoint(book, everyPosted, posted);
  const counted =
    dated === posted ? { sales, purchases, property: propertyByDate } : linesForQuarter(dated, quarterRows, vatProduct, monthOf);
  const isInPeriod = (line) => isStraddlingLine(line) || isoDate(line.postingDate) >= start;
  const property = counted.property.filter(isInPeriod);
  const everyUnlisted = dated === posted ? noColumnByDate : linesWithNoColumn(dated, quarterRows, vatProduct, monthOf);
  const unlisted = everyUnlisted.filter(isInPeriod);
  const beforeStart = [...counted.sales, ...counted.purchases].filter((line) => !isInPeriod(line)).length;
  const noColumn = unlisted.filter((line) => saysItsVat(line) && isSupply(line));
  const leftOut = unlisted
    .filter((line) => !noColumn.includes(line))
    .map((line) => leftOutLine(line, signedAmount(line), saysItsVat(line) ? NO_SUPPLY : NO_VAT_CODE));
  const quarterLines = [...counted.sales.filter(isInPeriod), ...counted.purchases.filter(isInPeriod), ...property, ...noColumn];
  const isInQuarter = ({ entryNumber, date }) =>
    quarterLines.some((line) => (line.entryNumber ?? null) === entryNumber && isoDate(line[POSTED_ON] ?? line.postingDate) === date);
  leftOut.push(...datedOutside.filter((line) => line.date >= start && line.date <= wantedEnd && !isInQuarter(line)));
  leftOut.push(...vatOnOtherJournals(posted, start, wantedEnd));
  const warnings = strays.filter(isInQuarter);
  const besideWorkbook = noColumn.filter((line) => !onEntrySheets.has(line));
  const inWorkbookAlone = [...onEntrySheets].filter((line) => !noColumn.includes(line)).length;
  const moved =
    dated === posted
      ? 0
      : movedByTaxPoint(quarterLines, [...sales, ...purchases], firstOfMonthsBefore(wantedEnd, monthCount - 1), wantedEnd);
  const scheme = flatRateSchemeToFile(book);
  // A quarter in which the business is not on the scheme on any line's day is a standard one.
  const onScheme =
    quarterLines.length === 0 ? scheme?.percentOn(wantedEnd) > 0 : quarterLines.some((line) => scheme?.percentOn(line.postingDate) > 0);
  const flatScheme = onScheme ? scheme : null;
  const flatPercents = onScheme ? percentsOf(quarterLines.length > 0 ? quarterLines : [{ postingDate: wantedEnd }], scheme) : null;
  reconcile("box 1", sumContributions(inWorkbook.sales, "vat", vatProduct, scheme), inMonths.salesVat);
  reconcile("box 4", sumContributions(inWorkbook.purchases, "vat", vatProduct, scheme), inMonths.purchasesVat);
  reconcile("box 6", sumContributions(inWorkbook.sales, "net", vatProduct, scheme), inMonths.salesNet);
  const mileageClaim = mileageClaimInWorkbook(results, quarterRows, vatProduct);
  reconcile("box 7", sumContributions(inWorkbook.purchases, "net", vatProduct, scheme) + mileageClaim, inMonths.purchasesNet);
  reconcile(
    "box 7's purchases that carry VAT",
    sumContributions(inWorkbook.purchases, "vatBearingNet", vatProduct, scheme),
    inMonths.purchasesVatBearingNet,
  );

  const flatRate = row.flatRate > 0;
  const workbookBox1 = pence(inMonths.salesVat);
  const workbookBox4 = pence(inMonths.purchasesVat);
  // Boxes 6 to 9 before they are rounded to the pound.
  let wholePoundTotals = {
    box6: inMonths.salesNet + (flatRate ? inMonths.salesVat : 0),
    box7: flatRate ? inMonths.purchasesVatBearingNet : inMonths.purchasesNet,
    box8: 0,
    box9: 0,
  };
  const workbookBoxes = {
    box1: workbookBox1,
    box2: 0,
    box3: workbookBox1,
    box4: workbookBox4,
    box5: pence(workbookBox1 - workbookBox4),
    box6: pounds(wholePoundTotals.box6),
    box7: pounds(wholePoundTotals.box7),
    box8: 0,
    box9: 0,
  };

  const rates = ratesOf(taxData);
  const capitalGoods = flatScheme ? flatRateCapitalGoods(quarterLines, rates, vatProduct) : new Set();
  const treated = quarterLines.map((line) => {
    const flatPercent = flatScheme ? flatScheme.percentOn(line.postingDate) : 0;
    return { line, boxes: flatPercent > 0 ? flatRateBoxesOfLine(line, rates, flatPercent, capitalGoods) : boxesOfLine(line, rates) };
  });
  const departing = quarterLines.filter((line) => !isStandardRated(line, rates));
  const followsTaxCodes =
    departing.length > 0 ||
    property.length > 0 ||
    besideWorkbook.length > 0 ||
    beforeStart > 0 ||
    inWorkbookAlone > 0 ||
    moved > 0 ||
    mileageClaim > 0 ||
    flatScheme !== null;

  let boxes = workbookBoxes;
  if (followsTaxCodes) {
    wholePoundTotals = Object.fromEntries(Object.keys(wholePoundTotals).map((box) => [box, sumBox(treated, box)]));
    const box1 = pence(sumBox(treated, "box1"));
    const box2 = pence(sumBox(treated, "box2"));
    const box3 = pence(box1 + box2);
    const box4 = pence(sumBox(treated, "box4"));
    boxes = {
      box1,
      box2,
      box3,
      box4,
      box5: pence(box3 - box4),
      box6: pounds(wholePoundTotals.box6),
      box7: pounds(wholePoundTotals.box7),
      box8: pounds(wholePoundTotals.box8),
      box9: pounds(wholePoundTotals.box9),
    };
  }
  let workbookDifference = null;
  if (flatScheme) {
    const parts = boxDifferences(boxes, workbookBoxes);
    if (parts.length > 0) {
      workbookDifference = `The book uses the VAT Flat Rate Scheme at ${flatPercents}, and the workbook's VAT return${property.length > 0 ? ", which leaves out the book's property lines," : ""} differs from it: ${parts.join(", ")}.${besideWorkbook.length > 0 ? ` ${noColumnWords(book, besideWorkbook)}.` : ""}${moved > 0 ? ` ${taxPointWords(moved)}.` : ""}`;
    }
  } else if (followsTaxCodes) {
    workbookDifference = workbookDifferenceOf(book, boxes, workbookBoxes, departing, {
      property,
      besideWorkbook,
      inWorkbookAlone,
      moved,
      mileageClaim,
      beforeStart,
    });
  }
  const reverseCharged = quarterLines.filter(
    (line) => line.sourceJournalID === "purchases" && taxCodeOf(line) === "RC" && treatmentOf(line) === null,
  );
  // The scheme's percentage, and no rate of the line's, prices a line of a day on the Flat Rate Scheme.
  const noCode = quarterLines.filter(
    (line) => !saysItsVat(line) && !isMileageClaim(line) && taxCodeOf(line) === "S" && !(flatScheme?.percentOn(line.postingDate) > 0),
  );
  const treatments = new Set(quarterLines.map(treatmentOf).filter(Boolean));
  const statingVat = quarterLines.some(statesVat);

  const flatNotes = flatScheme
    ? [
        `The business uses the VAT Flat Rate Scheme at ${flatPercents}: box 1 is ${flatPercents} of the VAT-inclusive turnover, every sale coded S, R, Z or E, and box 6 is that turnover (VAT Notice 733 paragraphs 6.2, 6.3, 7.4 and 7.7).`,
        `Box 4 reclaims only the VAT on a single purchase of capital expenditure goods of £${FLAT_RATE_CAPITAL_GOODS_THRESHOLD.toLocaleString("en-GB")} or more including VAT, posted to fixed asset purchases (VAT Notice 733 paragraph 15.2).`,
        "Box 7 holds only those capital goods, excluding VAT, and the reverse charge purchases; other purchases fill no box (VAT Notice 700/12 section 4.1).",
        ...(reverseCharged.length > 0
          ? [
              "A reverse charge purchase of services is dealt with outside the scheme: its VAT goes in boxes 1 and 4 (VAT Notice 733 paragraph 6.4).",
            ]
          : []),
        ...(treatments.has("postponed-import")
          ? [
              "An import under postponed VAT accounting is dealt with outside the scheme: its VAT goes in box 1 (VAT Notice 733 paragraph 6.5).",
            ]
          : []),
        ...(treatments.has("eu-acquisition")
          ? [
              "A Northern Ireland acquisition of goods from the EU puts its VAT in box 2 and none in box 4, because a business on the scheme cannot recover it, capital expenditure goods of £2,000 or more including VAT apart (VAT Notice 733 paragraphs 2.4, 6.4 and 15.2).",
            ]
          : []),
        ...(workbookDifference ? [workbookDifference] : []),
      ]
    : null;
  const notes = flatNotes
    ? flatNotes
    : followsTaxCodes
      ? [
          `Each line's VAT follows its tax code: S at ${percent(rates.standard)} and R at ${typeof rates.reduced === "number" ? percent(rates.reduced) : "the reduced rate"}, unless the line states its own taxRate; Z, E, OS and NA carry no VAT.`,
          ...(workbookDifference ? [workbookDifference] : []),
          "Box 6 counts zero-rated, exempt, outside the scope and reverse charge sales, and leaves out sales coded NA (VAT Notice 700/12 section 3.7).",
          "Box 7 leaves out purchases coded OS or NA: expenditure outside the scope of VAT because it is not consideration for a supply, such as wages, PAYE and rates (VAT Notice 700/12 section 3.8).",
          ...(reverseCharged.length > 0
            ? [
                "A reverse charge purchase puts the VAT on its amount in boxes 1 and 4 and its amount in box 7, and in box 6 too unless it is on the sub-contractors account or carries CIS fields, and so is a construction service under the domestic reverse charge (VAT Notice 700/12 section 4.6).",
              ]
            : []),
          ...(statingVat
            ? ["A line that states its VAT (taxAmount) puts that VAT in box 1 or box 4, and the rest of its amount in box 6 or box 7."]
            : []),
          ...(treatments.has("postponed-import")
            ? [
                "An import of goods under postponed VAT accounting puts its import VAT in boxes 1 and 4 and its value in box 7 (VAT Notice 700/12 sections 3.2, 3.5 and 3.8).",
              ]
            : []),
          ...(treatments.has("eu-acquisition")
            ? [
                "A Northern Ireland acquisition of goods from the EU puts its VAT in boxes 2 and 4 and its value in boxes 7 and 9; box 3 is boxes 1 and 2 added together (VAT Notice 700/12 sections 3.3, 3.4, 3.5, 3.8 and 3.10).",
              ]
            : []),
          ...(treatments.has("eu-dispatch")
            ? ["A Northern Ireland dispatch of goods to the EU puts its value in boxes 6 and 8 (VAT Notice 700/12 sections 3.7 and 3.9)."]
            : []),
        ]
      : [standardRatedWords(quarterLines, noCode.length, span)];
  if (noCode.length > 0) notes.push(noCodeNote(noCode, rates.standard));
  if (!treatments.has("eu-acquisition") && !treatments.has("eu-dispatch")) {
    notes.push(
      `Boxes 2, 8 and 9 are nil: they carry goods moved between Northern Ireland and the EU (VAT Notice 700/12 sections 3.3, 3.9 and 3.10), and no line in the ${span} carries a diya-gl:vatTreatment of eu-acquisition or eu-dispatch.`,
    );
  }
  notes.push("Boxes 1 to 5 are to the penny and boxes 6 to 9 whole pounds; box 5 is the rounded box 3 less the rounded box 4.");

  notes.push(COUNTS_BY_INVOICE_DATE, startsOnNote(start, start !== expectedStart));
  const notCovered = daysNotCovered(book, start, wantedEnd, quarterLines);
  notes.push(...notCovered.map((days) => notCoveredNote(days, span)));
  if (isLong) notes.push(longPeriodNote(monthCount));
  const sideUnclear = linesWithUnclearSide(quarterLines);
  if (sideUnclear.length > 0) notes.push(sideUnclearNote(sideUnclear));

  const { box1, box2, box3, box4, box5, box6, box7, box8, box9 } = boxes;
  return {
    vatRegistrationNumber: entity["diya-gl:vatNumber"] ?? null,
    periodKey: periodKey ?? null,
    periodStart: start,
    countsByInvoiceDate: true,
    periodEnd: wantedEnd,
    notCovered,
    leftOut,
    sideUnclear,
    dueDate: row.dueDate,
    scheme: flatScheme ? "flat-rate" : "standard",
    months: quarterRows.map((r) => ({
      periodEnd: r.periodEnd,
      salesNet: pence(r.month.salesNet),
      salesVat: pence(r.month.salesVat),
      purchasesNet: pence(r.month.purchasesNet),
      purchasesVat: pence(r.month.purchasesVat),
    })),
    boxes,
    hmrc: {
      vatDueSales: box1,
      vatDueAcquisitions: box2,
      totalVatDue: box3,
      vatReclaimedCurrPeriod: box4,
      netVatDue: box5,
      totalValueSalesExVAT: box6,
      totalValuePurchasesExVAT: box7,
      totalValueGoodsSuppliedExVAT: box8,
      totalAcquisitionsExVAT: box9,
    },
    hmrcExact: {
      totalValueSalesExVAT: wholePoundTotals.box6,
      totalValuePurchasesExVAT: wholePoundTotals.box7,
      totalValueGoodsSuppliedExVAT: wholePoundTotals.box8,
      totalAcquisitionsExVAT: wholePoundTotals.box9,
    },
    followsTaxCodes,
    workbookBoxes,
    workbookDifference,
    lines: {
      box1: linesOfBox(treated, "box1"),
      box2: linesOfBox(treated, "box2"),
      box4: linesOfBox(treated, "box4"),
      box6: linesOfBox(treated, "box6"),
      box7: linesOfBox(treated, "box7"),
      box8: linesOfBox(treated, "box8"),
      box9: linesOfBox(treated, "box9"),
    },
    notes,
    ...(warnings.length > 0 && { warnings }),
  };
}
