// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// generator.js — Core spreadsheet generation via zip-level XML surgery.
// Modifies only specific cell values in the Admin sheet XML, preserving all
// formatting, charts, conditional formatting, and XML packaging.

import JSZip from "jszip";
import { buildSheetMap, loadSharedStrings } from "./spreadsheet-runner.js";
import {
  PAYE_DUE_DATE_ROWS,
  PAYE_MONTH_END_ROWS,
  PAYE_SCHEDULE_FIRST_ROW,
  PAYROLL_WEEKS_PER_MONTH,
  PAYSLIP_PRINT_CELLS,
  PAYSLIP_PRINT_SHEET,
  payeTaxMonthDates,
  payslipsMonthPeriod,
  payslipsPeriodStartCell,
  payslipsWagesPaidCell,
  payrollYearStart,
} from "./payslips-layout.js";
import { rollPayslipsCachedDateChain } from "./payslips-date-chain.js";
import { payrollYear } from "./payroll-year.js";
import { financialYearRatesFor, financialYearNumber } from "./tax/corporation-tax.js";
import { mainWritingDownPercentForYearEnd } from "./tax/capital-allowances.js";
import { refreshCachedValues, refreshZipCachedValues } from "./cached-values.js";
import { removeCalcChain } from "./calc-chain.js";

// ── Deterministic zip output ───────────────────────────────────────────────
//
// When JSZip creates parent directory entries (e.g. "xl/") via zip.file(), it
// sets their date to new Date(). This makes output non-deterministic between
// process runs. stabilizeDirDates() normalises all auto-created directory
// entry timestamps to the DOS epoch (1980-01-01) before generateAsync().

const DOS_EPOCH = new Date("1980-01-01T00:00:00Z");

function stabilizeDirDates(zip) {
  for (const entry of Object.values(zip.files)) {
    if (entry.dir) {
      entry.date = DOS_EPOCH;
    }
  }
}

// ── Package identity ───────────────────────────────────────────────────────
//
// Every workbook and every document the pipeline hands out says who wrote it
// and on what terms, in the core properties a spreadsheet app shows under
// File > Properties. The terms go in the description, which the OPC core
// properties allow and Excel shows as Comments; dc:rights is not one of the
// elements that part may carry.

export const PACKAGE_AUTHOR = "DIY Accounting Limited";
export const PACKAGE_COPYRIGHT = "Copyright (C) 2006-2026 DIY Accounting Limited";
export const PACKAGE_LICENCE = "PolyForm Internal Use License 1.0.0 with an additional grant for accountants";
export const PACKAGE_RIGHTS = `${PACKAGE_COPYRIGHT}. Licensed under the ${PACKAGE_LICENCE}.`;

const CORE_PROPERTIES_PART = "docProps/core.xml";
const CORE_PROPERTIES_CONTENT_TYPE = "application/vnd.openxmlformats-package.core-properties+xml";
const CORE_PROPERTIES_RELATIONSHIP = "http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties";

const CORE_PROPERTIES_SKELETON =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n' +
  '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties"' +
  ' xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/"' +
  ' xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
  "</cp:coreProperties>";

// Replaces the element's text where the part already carries it, keeping the
// element's own attributes, and appends the element where it does not. Every
// other property the template holds, its title and its dates, stays as it is.
function setCoreProperty(xml, tag, value) {
  const text = escapeXml(value);
  const filled = new RegExp(`<${tag}(\\s[^>]*)?>[\\s\\S]*?</${tag}>`);
  if (filled.test(xml)) return xml.replace(filled, (whole, attrs) => `<${tag}${attrs ?? ""}>${text}</${tag}>`);
  const selfClosing = new RegExp(`<${tag}(\\s[^>]*)?/>`);
  if (selfClosing.test(xml)) return xml.replace(selfClosing, (whole, attrs) => `<${tag}${attrs ?? ""}>${text}</${tag}>`);
  return xml.replace("</cp:coreProperties>", `<${tag}>${text}</${tag}></cp:coreProperties>`);
}

// A package built without core properties needs the part declared in the
// content types and related from the package root before a reader looks for
// it.
async function declareCorePropertiesPart(zip) {
  const typesFile = zip.file("[Content_Types].xml");
  if (!typesFile) throw new Error("The package has no [Content_Types].xml to declare the core properties in");
  const types = await typesFile.async("string");
  if (!types.includes(`PartName="/${CORE_PROPERTIES_PART}"`)) {
    const override = `<Override PartName="/${CORE_PROPERTIES_PART}" ContentType="${CORE_PROPERTIES_CONTENT_TYPE}"/>`;
    zip.file("[Content_Types].xml", types.replace("</Types>", `${override}</Types>`), { date: typesFile.date, createFolders: false });
  }

  const relsFile = zip.file("_rels/.rels");
  if (!relsFile) throw new Error("The package has no _rels/.rels to relate the core properties from");
  const rels = await relsFile.async("string");
  const related = [...rels.matchAll(/<Relationship\b[^>]*\bType="([^"]*)"/g)].some((match) => match[1] === CORE_PROPERTIES_RELATIONSHIP);
  if (related) return;
  const taken = [...rels.matchAll(/Id="rId(\d+)"/g)].map((match) => parseInt(match[1], 10));
  const id = `rId${taken.length ? Math.max(...taken) + 1 : 1}`;
  const relationship = `<Relationship Id="${id}" Type="${CORE_PROPERTIES_RELATIONSHIP}" Target="${CORE_PROPERTIES_PART}"/>`;
  zip.file("_rels/.rels", rels.replace("</Relationships>", `${relationship}</Relationships>`), {
    date: relsFile.date,
    createFolders: false,
  });
}

async function writeCoreProperties(zip) {
  const existing = zip.file(CORE_PROPERTIES_PART);
  const xml = existing ? await existing.async("string") : CORE_PROPERTIES_SKELETON;
  let updated = setCoreProperty(xml, "dc:creator", PACKAGE_AUTHOR);
  updated = setCoreProperty(updated, "cp:lastModifiedBy", PACKAGE_AUTHOR);
  updated = setCoreProperty(updated, "dc:description", PACKAGE_RIGHTS);
  zip.file(CORE_PROPERTIES_PART, updated, { date: existing ? existing.date : DOS_EPOCH, createFolders: false });
  if (!existing) await declareCorePropertiesPart(zip);
}

/**
 * The company and the terms in an already-composed package: the workbooks the
 * generator has no cells to edit, and the Company package's dividend voucher.
 * A workbook also has every formula's cached value recalculated.
 *
 * @param {Uint8Array|Buffer} packageBuffer - an xlsx or docx
 * @returns {Promise<Uint8Array>}
 */
export async function applyCoreProperties(packageBuffer) {
  const zip = await JSZip.loadAsync(packageBuffer);
  await writeCoreProperties(zip);
  if (zip.file("xl/workbook.xml")) await refreshZipCachedValues(zip);
  stabilizeDirDates(zip);
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE", compressionOptions: { level: 6 } });
}

// ── VAT return cycle ────────────────────────────────────────────────────────

// Months from the book's first month to each of the five return forms' default
// period ends. Every form steps a quarter on from the one before it, so Q1-Q4
// cover the twelve accounting months once each and Q5 is the quarter that
// follows them, ending three months past the year end. The fifth form is the
// one a business files when its VAT stagger runs behind its accounting year,
// and it lands on the last of the twenty periods the Vatinterface carries.
export const VAT_RETURN_END_MONTHS = [3, 6, 9, 12, 15];

// Salesinvoice.xlsx Product Details: one row a product, column D the VAT
// Rate the row's invoice lines charge (verified against the XML: dimension
// A1:H99, row 1 the header, D2:D99 every product row).
const SALESINVOICE_PRODUCT_DETAILS_VAT_RATE_COLUMN = "D";
const SALESINVOICE_PRODUCT_DETAILS_FIRST_ROW = 2;
const SALESINVOICE_PRODUCT_DETAILS_LAST_ROW = 99;

// ── Date helpers ────────────────────────────────────────────────────────────

export function lastDayOfMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function monthEnd(year, month) {
  return new Date(Date.UTC(year, month - 1, lastDayOfMonth(year, month)));
}

export function utcDate(year, month, day) {
  return new Date(Date.UTC(year, month - 1, day));
}

// Excel serial number: days since 1899-12-30 (Excel epoch, includes the
// intentional 1900 leap year bug).
export function toExcelSerial(date) {
  const epoch = Date.UTC(1899, 11, 30);
  return Math.round((date.getTime() - epoch) / (24 * 60 * 60 * 1000));
}

export function fromExcelSerial(serial) {
  const epoch = Date.UTC(1899, 11, 30);
  return new Date(epoch + serial * 24 * 60 * 60 * 1000);
}

// The day a VAT return is due: one calendar month and seven days after the
// period ends, which is the month end after the period's month end, plus seven.
export function vatDueDateSerial(periodEndSerial) {
  const periodEnd = fromExcelSerial(periodEndSerial);
  return toExcelSerial(monthEnd(periodEnd.getUTCFullYear(), periodEnd.getUTCMonth() + 2)) + 7;
}

// ── Admin date generation ───────────────────────────────────────────────────

export function generateAdminDates(startYear) {
  return {
    B2: monthEnd(startYear, 2),
    B3: monthEnd(startYear, 3),
    B4: utcDate(startYear, 4, 6),
    B5: monthEnd(startYear, 4),
    B6: monthEnd(startYear, 5),
    B7: monthEnd(startYear, 6),
    B8: monthEnd(startYear, 7),
    B9: monthEnd(startYear, 8),
    B10: monthEnd(startYear, 9),
    B11: monthEnd(startYear, 10),
    B12: monthEnd(startYear, 11),
    B13: monthEnd(startYear, 12),
    B14: monthEnd(startYear + 1, 1),
    B15: monthEnd(startYear + 1, 2),
    B16: monthEnd(startYear + 1, 3),
    B17: utcDate(startYear + 1, 4, 5),
    B18: monthEnd(startYear + 1, 4),
    B19: monthEnd(startYear + 1, 5),
    B20: monthEnd(startYear + 1, 6),
    B21: utcDate(startYear + 2, 1, 31),
    B22: utcDate(startYear + 2, 7, 31),
  };
}

// The Self Employed Vatinterface's last period ends three months past the tax
// year and its payment falls due a month after that, which is later than any
// date the Admin list above carries. Vat.xlsx reads it from Admin B25 across
// the external link. The BST and Taxi Admin sheets share the list above but
// have no VAT workbook, so the extra date is written only on the SE hub.
export function seVatPaymentDueDate(startYear) {
  return { B25: monthEnd(startYear + 1, 7) };
}

// ── XML cell editing ────────────────────────────────────────────────────────

export function setCellValue(xml, cellRef, value) {
  const match = matchCell(xml, cellRef);
  if (!match) throw new Error(`Cell ${cellRef} not found in XML`);

  const openTag = match.openTag.replace(/\s+t="[^"]*"/, "");
  return xml.replace(match.fullMatch, `${openTag}><v>${value}</v></c>`);
}

// Replace only a formula cell's cached <v> value, preserving the <f> element.
// Writing a value equal to the existing one leaves the XML byte-identical.
export function setCellCachedValue(xml, cellRef, value) {
  const match = matchCell(xml, cellRef);
  if (!match) throw new Error(`Cell ${cellRef} not found in XML`);

  const vMatch = match.fullMatch.match(/<v>[^<]*<\/v>/);
  if (!vMatch) throw new Error(`Cell ${cellRef} has no cached <v> value`);

  const newCell = match.fullMatch.replace(vMatch[0], `<v>${value}</v>`);
  return xml.replace(match.fullMatch, newCell);
}

// Replace a formula cell's formula and the cached value it carries together.
// The cell has to be holding both already: a cell that has stopped being a
// formula is a template change the caller needs to see rather than overwrite.
export function setCellFormula(xml, cellRef, formula, value) {
  const match = matchCell(xml, cellRef);
  if (!match) throw new Error(`Cell ${cellRef} not found in XML`);
  if (!/<f[^>]*>[^<]*<\/f>/.test(match.fullMatch)) throw new Error(`Cell ${cellRef} holds no formula to replace`);

  const openTag = match.openTag.replace(/\s+t="[^"]*"/, "");
  return xml.replace(match.fullMatch, `${openTag}><f>${escapeXml(formula)}</f><v>${value}</v></c>`);
}

export function setCellString(xml, cellRef, str) {
  const match = matchCell(xml, cellRef);
  if (!match) throw new Error(`Cell ${cellRef} not found in XML`);

  let openTag = match.openTag.replace(/\s+t="[^"]*"/, "");
  openTag += ` t="inlineStr"`;
  return xml.replace(match.fullMatch, `${openTag}><is><t>${escapeXml(str)}</t></is></c>`);
}

// Match a cell element — handles both self-closing (<c .../>) and open/close (<c ...>...</c>).
function matchCell(xml, cellRef) {
  // Try self-closing first: <c r="X" .../>
  const selfClosing = new RegExp(`<c\\s+r="${cellRef}"\\s[^>]*?/>`, "s");
  let m = xml.match(selfClosing);
  if (m) {
    const openTag = m[0].replace(/\s*\/>$/, "");
    return { fullMatch: m[0], openTag };
  }
  // Try open/close: <c r="X" ...>...</c>
  const withContent = new RegExp(`<c\\s+r="${cellRef}"\\s[^>]*?>[\\s\\S]*?</c>`, "s");
  m = xml.match(withContent);
  if (m) {
    const openTag = m[0].replace(/>[\s\S]*$/, "");
    return { fullMatch: m[0], openTag };
  }
  return null;
}

function escapeXml(str) {
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// ── Tax data → cell edits (BST/Taxi Admin) ─────────────────────────────────

export function buildCellEdits(taxData, startYear) {
  const dates = generateAdminDates(startYear);
  const ty = taxData.tax_year;
  const it = taxData.income_tax;
  const ni = taxData.national_insurance;
  const ca = taxData.capital_allowances;
  const dep = taxData.depreciation;
  const mil = taxData.mileage;

  const numericEdits = {};

  for (const [cell, date] of Object.entries(dates)) {
    numericEdits[cell] = toExcelSerial(date);
  }

  numericEdits.N4 = it.personal_allowance;
  numericEdits.N5 = it.personal_allowance_taper_threshold;
  numericEdits.N6 = it.starting_rate;
  numericEdits.N7 = it.basic_rate;
  numericEdits.N8 = it.higher_rate;
  numericEdits.N9 = it.additional_rate;
  numericEdits.N11 = it.starter_band_end;
  numericEdits.M12 = it.basic_band_end;
  numericEdits.N12 = 0;
  numericEdits.L13 = it.higher_band_start;
  numericEdits.N13 = it.higher_band_start;
  // K12 and K13 are a shared-formula group (=N7, =N8); writing a value into
  // K12 would orphan its follower. K14 sits outside the group.
  numericEdits.K14 = it.additional_rate;
  numericEdits.L14 = it.higher_band_end + 1;
  numericEdits.N14 = it.higher_band_end;

  numericEdits.L17 = ni.class2_rate;
  numericEdits.N17 = ni.class2_small_profits_threshold; // SE Short box 36 caption reads this
  numericEdits.L20 = ni.class4_lower_rate;
  numericEdits.N20 = ni.class4_lower_limit;
  numericEdits.L23 = ni.class4_upper_rate;
  numericEdits.N23 = ni.class4_upper_limit;

  numericEdits.G4 = ca.annual_investment_allowance;
  numericEdits.G5 = ca.writing_down_allowance;

  numericEdits.G13 = dep.land_and_property;
  numericEdits.G14 = dep.plant_and_machinery;
  numericEdits.G15 = dep.fixtures_and_fittings;
  numericEdits.G16 = dep.computer_equipment;
  numericEdits.G17 = dep.motor_vehicles;

  numericEdits.F21 = mil.higher_rate_limit;
  numericEdits.G21 = mil.higher_rate_pence;
  numericEdits.F22 = mil.lower_rate_start;
  numericEdits.G22 = mil.lower_rate_pence;

  numericEdits.F26 = taxData.vat.registration_threshold;

  const stringEdits = {
    B23: ty.label,
    B24: ty.next_label,
  };

  return { numericEdits, stringEdits };
}

// ── Tax data → cell edits (Taxi Admin) ─────────────────────────────────────
//
// The Taxi Admin income tax block opens on the basic rate, where BST opens on
// the starting rate. Every band row therefore sits one row higher than its BST
// counterpart, and NI Class 2 is on L16 rather than L17. The Taxi workbook
// reads Admin N4, N5, N6, N7, N8, N11, M11 and N13 for tax: writing the BST
// positions here leaves N6 holding the starting rate and M11 holding zero,
// which charges every pound above the personal allowance at the basic rate and
// never reaches the higher band.

export function buildTaxiCellEdits(taxData, startYear) {
  const dates = generateAdminDates(startYear);
  const ty = taxData.tax_year;
  const it = taxData.income_tax;
  const ni = taxData.national_insurance;
  const ca = taxData.capital_allowances;
  const dep = taxData.depreciation;
  const mil = taxData.mileage;

  const numericEdits = {};

  // Dates — same positions as BST
  for (const [cell, date] of Object.entries(dates)) {
    numericEdits[cell] = toExcelSerial(date);
  }

  // Income tax — one row above the BST positions
  numericEdits.N4 = it.personal_allowance;
  numericEdits.N5 = it.personal_allowance_taper_threshold;
  numericEdits.N6 = it.basic_rate; // BST: starting_rate at N6
  numericEdits.N7 = it.higher_rate; // BST: basic_rate at N7
  numericEdits.N8 = it.additional_rate; // BST: higher_rate at N8
  numericEdits.K11 = it.basic_rate; // Display-only copy of the basic rate
  numericEdits.N11 = it.starter_band_end;
  numericEdits.M11 = it.basic_band_end; // BST: M12
  numericEdits.K12 = it.higher_rate; // Display-only copy of the higher rate
  numericEdits.L12 = it.higher_band_start; // BST: L13
  numericEdits.N12 = it.higher_band_start; // BST: N13
  numericEdits.K13 = it.additional_rate; // Display-only copy of the additional rate
  numericEdits.L13 = it.higher_band_end + 1; // BST: L14
  numericEdits.N13 = it.higher_band_end; // BST: N14

  // NI — L16 not L17 for Class 2
  numericEdits.L16 = ni.class2_weekly_rate; // BST: class2_rate at L17
  numericEdits.N16 = ni.class2_small_profits_threshold; // SE Short box 36 caption reads this
  numericEdits.L20 = ni.class4_lower_rate;
  numericEdits.N20 = ni.class4_lower_limit;
  numericEdits.L23 = ni.class4_upper_rate;
  numericEdits.N23 = ni.class4_upper_limit;

  // Capital allowances — as BST, with the special rate a car marked S in
  // Fixed Assets column R claims
  numericEdits.G4 = ca.annual_investment_allowance;
  numericEdits.G5 = ca.writing_down_allowance;
  numericEdits.G6 = ca.writing_down_allowance_special;

  // Depreciation — same as BST
  numericEdits.G13 = dep.land_and_property;
  numericEdits.G14 = dep.plant_and_machinery;
  numericEdits.G15 = dep.fixtures_and_fittings;
  numericEdits.G16 = dep.computer_equipment;
  numericEdits.G17 = dep.motor_vehicles;

  // Mileage — same as BST
  numericEdits.F21 = mil.higher_rate_limit;
  numericEdits.G21 = mil.higher_rate_pence;
  numericEdits.F22 = mil.lower_rate_start;
  numericEdits.G22 = mil.lower_rate_pence;

  numericEdits.F26 = taxData.vat.registration_threshold;

  const stringEdits = {
    B23: ty.label,
    B24: ty.next_label,
  };

  return { numericEdits, stringEdits };
}

// ── Tax data → cell edits (SE Financialaccounts Admin) ──────────────────────
//
// The SE Admin sheet has different cell positions from BST for income tax bands,
// NI Class 2, and VAT rate. Dates and other rates use the same positions.

export function buildSeCellEdits(taxData, startYear) {
  const dates = { ...generateAdminDates(startYear), ...seVatPaymentDueDate(startYear) };
  const ty = taxData.tax_year;
  const it = taxData.income_tax;
  const ni = taxData.national_insurance;
  const ca = taxData.capital_allowances;
  const dep = taxData.depreciation;
  const mil = taxData.mileage;

  const numericEdits = {};

  // Dates — same positions as BST
  for (const [cell, date] of Object.entries(dates)) {
    numericEdits[cell] = toExcelSerial(date);
  }

  // Income tax — DIFFERENT cell positions from BST
  numericEdits.N4 = it.personal_allowance;
  numericEdits.N5 = it.personal_allowance_taper_threshold;
  numericEdits.N6 = it.basic_rate; // BST: starting_rate at N6
  numericEdits.N7 = it.higher_rate; // BST: basic_rate at N7
  numericEdits.N8 = it.additional_rate; // BST: higher_rate at N8
  numericEdits.K11 = it.basic_rate; // Display-only copy of basic rate
  numericEdits.N11 = it.starter_band_end;
  numericEdits.M11 = it.basic_band_end; // BST: M12
  numericEdits.K12 = it.higher_rate; // Display-only copy of the higher rate
  numericEdits.L12 = it.higher_band_start; // BST: L13
  numericEdits.N12 = it.higher_band_start; // BST: N13
  numericEdits.K13 = it.additional_rate; // Display-only copy of the additional rate
  numericEdits.L13 = it.higher_band_end + 1; // BST: L14
  numericEdits.N13 = it.higher_band_end; // BST: N14

  // NI — L16 not L17 for Class 2
  numericEdits.L16 = ni.class2_weekly_rate; // BST: class2_rate at L17
  numericEdits.N16 = ni.class2_small_profits_threshold; // SE Short box 36 caption reads this
  numericEdits.L20 = ni.class4_lower_rate;
  numericEdits.N20 = ni.class4_lower_limit;
  numericEdits.L23 = ni.class4_upper_rate;
  numericEdits.N23 = ni.class4_upper_limit;

  // Capital allowances — G4 and G5 as BST; G6 is the special rate pool's
  // writing down rate, which only the Self Employed schedule keeps
  // (Fixedassets.xlsx Schedule!AC4 reads it). G9 and G10 are the Structures
  // and Buildings Allowance rates, which Fixedassets.xlsx Schedule's SBA
  // block reads across the link ($G$9 and $G$10).
  numericEdits.G4 = ca.annual_investment_allowance;
  numericEdits.G5 = ca.writing_down_allowance;
  numericEdits.G6 = ca.writing_down_allowance_special;
  numericEdits.G9 = ca.structures_and_buildings_allowance;
  numericEdits.G10 = ca.structures_and_buildings_allowance_enhanced;

  // Depreciation — same as BST
  numericEdits.G13 = dep.land_and_property;
  numericEdits.G14 = dep.plant_and_machinery;
  numericEdits.G15 = dep.fixtures_and_fittings;
  numericEdits.G16 = dep.computer_equipment;
  numericEdits.G17 = dep.motor_vehicles;

  // Mileage — same as BST
  numericEdits.F21 = mil.higher_rate_limit;
  numericEdits.G21 = mil.higher_rate_pence;
  numericEdits.F22 = mil.lower_rate_start;
  numericEdits.G22 = mil.lower_rate_pence;

  // VAT — threshold same, standard rate is SE-only
  numericEdits.F26 = taxData.vat.registration_threshold;
  numericEdits.F27 = taxData.vat.standard_rate;

  const stringEdits = {
    B23: ty.label,
    B24: ty.next_label,
  };

  return { numericEdits, stringEdits };
}

// ── Tax data → cell edits (Ltd Company Financialaccounts Admin) ─────────────
//
// The Ltd Admin is much simpler than BST/SE: F21 (year-end date) is the ONLY
// date cell to set — all other dates cascade via formulas. Tax rate cells use
// whole-number percentages (19 = 19%, 20 = 20%), not fractions.

export function buildLtdCellEdits(taxData, yearEndSerial) {
  const ca = taxData.capital_allowances;
  const dep = taxData.depreciation;
  const mil = taxData.mileage;

  const numericEdits = {};

  // Year-end date — the ONE date cell. All others are formula-driven from F21.
  numericEdits.F21 = yearEndSerial;

  // Corporation Tax rates. Rows 6 and 7 are the two tax rows' own financial
  // years, and each carries every figure its year charges by: the small
  // profits rate and the main rate as whole-number percentages, the marginal
  // relief fraction, and the two limits the relief tapers between. The rows
  // differ whenever the period reaches back over 1 April into a year that
  // charged differently.
  const financialYearRows = ltdAdminFinancialYearRows(yearEndSerial);
  const fileFinancialYear = financialYearNumber(fromExcelSerial(yearEndSerial));
  const rowRates = [
    financialYearRatesFor(taxData, financialYearRows.K6, fileFinancialYear, financialYearRows.N6 - financialYearRows.L6 + 1),
    financialYearRatesFor(taxData, financialYearRows.K7, fileFinancialYear, financialYearRows.N7 - financialYearRows.L7 + 1),
  ];
  for (const [index, row] of [6, 7].entries()) {
    numericEdits[`P${row}`] = rowRates[index].smallProfitsRatePercent;
    numericEdits[`R${row}`] = rowRates[index].mainRatePercent;
    numericEdits[`S${row}`] = rowRates[index].marginalReliefFraction;
    numericEdits[`T${row}`] = rowRates[index].lowerLimit;
    numericEdits[`U${row}`] = rowRates[index].upperLimit;
  }

  // Capital allowances (stored as percentages; the main rate has decimals when
  // the period holds 1 April and the rate changed on it)
  numericEdits.G5 = Math.round(ca.annual_investment_allowance * 100);
  numericEdits.G7 = Math.round(ca.annual_investment_allowance * 100);
  const mainRatePercent = mainWritingDownPercentForYearEnd(taxData, fromExcelSerial(yearEndSerial));
  numericEdits.G6 = mainRatePercent;
  numericEdits.G8 = mainRatePercent;

  // Depreciation (stored as fractions — same as BST/SE)
  numericEdits.G15 = dep.land_and_property;
  numericEdits.G16 = dep.plant_and_machinery;
  numericEdits.G17 = dep.fixtures_and_fittings;
  numericEdits.G18 = dep.computer_equipment;
  numericEdits.G19 = dep.motor_vehicles;

  // Mileage
  numericEdits.N16 = mil.higher_rate_limit;
  numericEdits.O16 = mil.higher_rate_pence;
  numericEdits.N17 = mil.lower_rate_start;
  numericEdits.O17 = mil.lower_rate_pence;

  // VAT rate (stored as whole-number percentage)
  numericEdits.M19 = Math.round(taxData.vat.standard_rate * 100);
  numericEdits.M21 = Math.round(taxData.vat.standard_rate * 100);

  return { numericEdits, stringEdits: {} };
}

// ── Ltd Admin cached B-column date roll ─────────────────────────────────────
//
// The Ltd Admin B-column is a chain of formula cells anchored at B32 = F21:
// even rows cache monthEnd(yearEnd + (r-32)/2 months), odd rows cache the
// following day (the first of the next month). Spreadsheet apps updating
// links against a closed Financialaccounts.xlsx read these STORED cached
// values — they never recalculate — so the cached serials must agree with
// the F21 year-end literal, not the template's snapshot. Rolls every B-cell
// whose cached value matches the template's year-end-relative rule value;
// non-matching cached cells (labels, non-date content) are left untouched.

export function ltdAdminBColumnSerial(yearEndSerial, row) {
  const monthsOffset = (row - (row % 2 === 0 ? 32 : 33)) / 2;
  const anchor = fromExcelSerial(yearEndSerial);
  const monthIndex = anchor.getUTCFullYear() * 12 + anchor.getUTCMonth() + monthsOffset;
  const serial = toExcelSerial(monthEnd(Math.floor(monthIndex / 12), (monthIndex % 12) + 1));
  // Odd rows hold the first day of the month after the preceding even row.
  return row % 2 === 0 ? serial : serial + 1;
}

export function rollLtdAdminCachedDates(adminXml, templateYearEndSerial, yearEndSerial) {
  const ruleValue = ltdAdminBColumnSerial;

  const rows = new Set();
  for (const [, rowStr] of adminXml.matchAll(/<c r="B(\d+)"/g)) {
    rows.add(parseInt(rowStr, 10));
  }

  for (const row of rows) {
    const match = matchCell(adminXml, `B${row}`);
    const vMatch = match.fullMatch.match(/<v>([^<]*)<\/v>/);
    if (!vMatch) continue;
    if (parseFloat(vMatch[1]) !== ruleValue(templateYearEndSerial, row)) continue;
    adminXml = setCellCachedValue(adminXml, `B${row}`, ruleValue(yearEndSerial, row));
  }

  const b32 = matchCell(adminXml, "B32");
  const b32Value = b32 && b32.fullMatch.match(/<v>([^<]*)<\/v>/);
  if (!b32Value || parseFloat(b32Value[1]) !== yearEndSerial) {
    throw new Error(
      `Admin B32 cached value ${b32Value ? b32Value[1] : "(missing)"} does not equal the F21 year-end serial ${yearEndSerial}`,
    );
  }

  return adminXml;
}

// ── Ltd Admin corporation tax rate rows ─────────────────────────────────────
//
// The Admin rate table sets out the accounting period as the one or two UK
// financial years it falls in. Row 6 runs from the period start to the 31
// March inside the period (or to the year end, whichever comes first) and row
// 7 runs from the day after that to the year end, so a period wholly inside
// one financial year leaves row 7 empty. K6 and K7 name each row's financial
// year, which is the calendar year the 1 April before it started in.
//
// Fixedassets.xlsx reads Admin!N7 across the external link, and a spreadsheet
// app updating that link against a closed Financialaccounts.xlsx reads the
// STORED cached value rather than recalculating, so these six formula cells
// need their cached values rolled to the package's own year end.

export function ltdAdminFinancialYearRows(yearEndSerial) {
  const yearEnd = fromExcelSerial(yearEndSerial);
  const periodStart = fromExcelSerial(toExcelSerial(monthEnd(yearEnd.getUTCFullYear() - 1, yearEnd.getUTCMonth() + 1)) + 1);

  let firstYearEnd = utcDate(periodStart.getUTCFullYear(), 3, 31);
  if (firstYearEnd < periodStart) firstYearEnd = utcDate(periodStart.getUTCFullYear() + 1, 3, 31);
  if (firstYearEnd > yearEnd) firstYearEnd = yearEnd;

  const secondYearStart = fromExcelSerial(toExcelSerial(firstYearEnd) + 1);
  const financialYearOf = (date) => date.getUTCFullYear() - (date.getUTCMonth() + 1 < 4 ? 1 : 0);

  return {
    K6: financialYearOf(periodStart),
    L6: toExcelSerial(periodStart),
    N6: toExcelSerial(firstYearEnd),
    K7: financialYearOf(secondYearStart),
    L7: toExcelSerial(secondYearStart),
    N7: yearEndSerial,
  };
}

export function rollLtdAdminCachedRateRows(adminXml, yearEndSerial) {
  for (const [cellRef, value] of Object.entries(ltdAdminFinancialYearRows(yearEndSerial))) {
    adminXml = setCellCachedValue(adminXml, cellRef, value);
  }
  return adminXml;
}

// Every Ltd Admin cell another workbook can cache across an external link,
// resolved to the value this package's Admin sheet holds: the rates and
// thresholds the generator writes, the two financial year rows, the B-column
// date chain, and the date cells that echo it.

export function ltdAdminCachedValues(taxData, yearEndSerial) {
  const { numericEdits } = buildLtdCellEdits(taxData, yearEndSerial);
  const values = { ...numericEdits, ...ltdAdminFinancialYearRows(yearEndSerial) };
  for (let row = 2; row <= 56; row++) values[`B${row}`] = ltdAdminBColumnSerial(yearEndSerial, row);
  values.F5 = values.B8;
  values.F6 = values.B8;
  values.F7 = values.B32;
  values.F8 = values.B32;
  values.L10 = values.B8;
  values.N10 = values.B8;
  values.L11 = values.B32;
  values.N11 = values.B32;
  return values;
}

// ── Ltd Financialaccounts cross-sheet cached values ─────────────────────────
//
// Several report sheets in the same Financialaccounts.xlsx workbook cache a
// formula result that reads the local Admin sheet directly (not across an
// external link): CorporationTax, CT600, PubP&L, PubBalSht, PubNotes and
// Report all echo the accounting period Admin!F21 and the two financial-year
// rows Admin!K6/L6/N6/K7/L7/N7 compute. Grouped by sheet name for
// rollDependentSheetCaches().

export function ltdFinancialaccountsDependentCaches(yearEndSerial) {
  const rows = ltdAdminFinancialYearRows(yearEndSerial);
  return {
    "CorporationTax": {
      E5: rows.L6, // =Admin!L6
      H5: rows.N7, // =Admin!N7
      E33: rows.K6, // =Admin!K6
      E34: rows.K7, // =Admin!K7
      A33: rows.N6 - rows.L6 + 1, // =D33-C33+1, D33=Admin!N6, C33=Admin!L6
      A34: Math.max(0, rows.N7 - rows.L7 + 1), // =MAX(0,D34-C34+1), D34=Admin!N7, C34=Admin!L7
    },
    "CT600": {
      B33: rows.L6, // =Admin!L6
      M33: rows.N7, // =Admin!N7
      C126: rows.K6, // =CorporationTax!E33
    },
    "PubP&L": {
      D3: yearEndSerial, // =Admin!B32 (=F21)
      E5: yearEndSerial, // =D3
    },
    "PubBalSht": { D2: yearEndSerial }, // ='PubP&L'!D3
    "PubNotes": { A11: yearEndSerial }, // ='PubP&L'!D3
    "Report": { F22: yearEndSerial }, // =PubBalSht!D2
  };
}

// ── SE Financialaccounts cross-sheet cached values ──────────────────────────
//
// SE Full!G1 and SE Short!G1 are "...by 31st January "&TEXT(Admin!B21,"yyyy")
// — B21 is always 31 January of the second calendar year after the tax year's
// start, so only the year needs rolling. G141, Q2 and V2 echo the local Admin sheet's
// writing-down allowance rate and tax-year start/end dates; SE Short!Q2
// echoes the same Admin!B4 date and S17 echoes SE Short!Q2 in turn.
// Profit Forecast!C40 is
// IF(C39<=0,0,MAX(0,Admin!N$4-MAX(0,C39-Admin!N$5)/2)); the generator never
// writes to Profit Forecast, 'Profit & Loss Account' or the Fixedassets
// external link C39's own formula reads, so C39 keeps the template's shipped
// 0 and C40 always resolves to the IF's first branch. SE Short!A33 is
// IF(D38>67000,"...exceeds...","...below £"&Admin!F26&" VAT threshold"): D38
// (turnover) is 'Profit & Loss Account'!B9, untouched by the generator and so
// always the template's shipped 0, which keeps A33 on the "below" branch;
// only the VAT threshold Admin!F26 echoes needs rolling. SE Short!C8 reads
// 'Business Details'!C5, which the generator never writes either, so it
// keeps the template's shipped blank and needs no roll. SE Short!N111 is
// "If your total profits for "&Admin!G2&" are less than £"&TEXT(Admin!N16,
// "#,##0")&" and you" (box 36, the voluntary Class 2 tick): the tax year
// rolls with Admin!G2 and the threshold with the new Admin!N16 cell.

function seShortClass2Caption(numericEdits) {
  const startYear = fromExcelSerial(numericEdits.B4).getUTCFullYear();
  const yearLabel = `${startYear}-${String((startYear + 1) % 100).padStart(2, "0")}`;
  const threshold = numericEdits.N16.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `If your total profits for ${yearLabel} are less than £${threshold} and you`;
}

function seFilingDeadlineBanner(numericEdits) {
  return `COPY DETAILS TO HMRC FORM          Submit HMRC RETURN ONLINE                   by 31st January ${fromExcelSerial(numericEdits.B21).getUTCFullYear()}`;
}

export function seFinancialaccountsDependentCaches(numericEdits) {
  return {
    "SE Full": {
      G1: seFilingDeadlineBanner(numericEdits),
      G141: numericEdits.G5, // =Admin!G5
      Q2: numericEdits.B4, // =Admin!B4
      V2: numericEdits.B17, // =Admin!B17
    },
    "SE Short": {
      G1: seFilingDeadlineBanner(numericEdits),
      Q2: numericEdits.B4, // =Admin!B4
      S17: numericEdits.B4, // =Q2 (=Admin!B4)
      A33: `Business income - if your annual turnover was below £${numericEdits.F26} VAT threshold`,
      N111: seShortClass2Caption(numericEdits),
    },
    "Profit Forecast": {
      C40: 0,
    },
  };
}

// Write a { SheetName: { cellRef: value } } map of cached formula results
// into their sheets within an already-loaded workbook zip.
// ── Taxi workbook cross-sheet cached values ─────────────────────────────────
//
// SE Short!G1 is "...by 31st January "&TEXT(Admin!B21,"yyyy"), the online
// filing deadline, with B21 31 January of the second calendar year after the
// tax year's start.

export function taxiDependentCaches(numericEdits) {
  return {
    "SE Short": {
      G1: `COPY DETAILS TO HMRC FORM          Submit HMRC ONLINE by               31st January ${fromExcelSerial(numericEdits.B21).getUTCFullYear()}`,
    },
  };
}

async function rollDependentSheetCaches(zip, sheetMap, editsBySheet) {
  for (const [sheetName, cellEdits] of Object.entries(editsBySheet)) {
    const sheetPath = sheetMap.get(sheetName);
    if (!sheetPath) throw new Error(`Sheet ${sheetName} not found while rolling dependent caches`);
    let sheetXml = await zip.file(sheetPath).async("string");
    for (const [cellRef, value] of Object.entries(cellEdits)) {
      sheetXml = setCellCachedValue(sheetXml, cellRef, value);
    }
    const originalDate = zip.file(sheetPath).date;
    zip.file(sheetPath, sheetXml, { date: originalDate });
  }
}

// ── Payslips Admin calendar generation ──────────────────────────────────────
//
// Generates the C (week), D (month), F (week-in-month) columns for the
// Payslips Admin sheet. These are hardcoded values — no formulas.
//
// Algorithm (verified against all 9 existing packages with zero mismatches):
//   Week 1 = always 5 days (Apr 6–10)
//   Weeks 2–52 = 7 days each (starting Apr 11)
//   Week 53 = remainder (18 days, extending ~15 days past tax year end)
//   Month pattern = fixed [4,4,5, 4,4,5, 4,4,5, 4,4,6] totalling 53 weeks

export function generatePayslipsCalendar(startYear) {
  const WEEKS_PER_MONTH = [4, 4, 5, 4, 4, 5, 4, 4, 5, 4, 4, 6];
  const TOTAL_ROWS = 380; // Apr 6 through ~Apr 20 next year

  const edits = {};
  let week = 1;
  let month = 1;
  let weekInMonth = 1;
  let dayInWeek = 1;
  let weeksInCurrentMonth = WEEKS_PER_MONTH[0];

  for (let i = 0; i < TOTAL_ROWS; i++) {
    const row = i + 2; // rows start at 2
    edits[`C${row}`] = week;
    edits[`D${row}`] = month;
    edits[`F${row}`] = weekInMonth;

    dayInWeek++;

    // Week 1 = 5 days, all other weeks = 7 days (week 53 = 18 days)
    const weekLength = week === 1 ? 5 : week < 53 ? 7 : 18;
    if (dayInWeek > weekLength) {
      dayInWeek = 1;
      week++;

      // Check if we've completed enough weeks for this month
      if (weekInMonth >= weeksInCurrentMonth && month < 12) {
        month++;
        weekInMonth = 1;
        weeksInCurrentMonth = WEEKS_PER_MONTH[month - 1];
      } else {
        weekInMonth++;
      }
    }
  }

  return edits;
}

// ── Payslips Admin cached date chain ────────────────────────────────────────
//
// The Payslips Admin sheet anchors a daily date chain at B2 (the tax year
// start, a generator-written literal): B3 = B2+1, B4 = B3+1, and so on down
// to B381, plus I1 = the day before the following year's B2 (the tax year
// end) and N1 = the "YYYY-YY" label built from I1's year. All of these are
// formula cells whose cached values still carry the template's own year
// until rolled to the package's own tax year.

export function rollPayslipsAdminCachedDates(payslipsXml, startYear) {
  const startSerial = toExcelSerial(utcDate(startYear, 4, 6));

  const rows = new Set();
  for (const [, rowStr] of payslipsXml.matchAll(/<c r="B(\d+)"/g)) {
    const row = parseInt(rowStr, 10);
    if (row >= 3) rows.add(row);
  }
  for (const row of rows) {
    const match = matchCell(payslipsXml, `B${row}`);
    if (!match || !match.fullMatch.includes("<v>")) continue;
    payslipsXml = setCellCachedValue(payslipsXml, `B${row}`, startSerial + (row - 2));
  }

  const endSerial = toExcelSerial(utcDate(startYear + 1, 4, 5));
  payslipsXml = setCellCachedValue(payslipsXml, "I1", endSerial);
  payslipsXml = setCellCachedValue(payslipsXml, "N1", `${startYear}-${startYear + 1 - 2000}`);

  return payslipsXml;
}

// The daily chain's first and last rows. Rolling stops at the last because a
// reference past it reads a cell the chain never reaches.
const PAYSLIPS_ADMIN_FIRST_CALENDAR_ROW = 2;
const PAYSLIPS_ADMIN_CHAIN_LAST_ROW = 381;

// Every sheet in the Payslips workbook reads dates back off the Admin chain
// -- the month tabs their wages-paid and period dates, the Payment schedule
// its due dates, the Employee sheet its calendar column. Each of those cells
// keeps its own cached copy, which rolling the Admin sheet alone does not
// reach, so they would still print the template's year until the workbook was
// recalculated.
export function rollPayslipsAdminDateReads(sheetXml, startYear) {
  const startSerial = toExcelSerial(utcDate(startYear, 4, 6));
  let xml = sheetXml;
  for (const [, cellRef, rowStr] of [...xml.matchAll(/<c\s+r="([A-Z]+\d+)"[^>]*><f>Admin!\$?B\$?(\d+)<\/f><v>[^<]*<\/v><\/c>/g)]) {
    const row = parseInt(rowStr, 10);
    if (row < 2 || row > PAYSLIPS_ADMIN_CHAIN_LAST_ROW) continue;
    xml = setCellCachedValue(xml, cellRef, startSerial + (row - 2));
  }
  return xml;
}

// ── Sales date generation (Taxi Driver) ────────────────────────────────────

// Generate all weeks of the tax year as arrays of Date objects.
// First week: April 6 to first Sunday. Full weeks: Mon-Sun.
// Last week: last Monday to April 5 (may be partial).
export function generateTaxYearWeeks(startYear) {
  const taxYearStart = utcDate(startYear, 4, 6);
  const taxYearEnd = utcDate(startYear + 1, 4, 5);

  const weeks = [];
  const current = new Date(taxYearStart);

  // First week: April 6 to first Sunday (inclusive)
  const firstWeek = [];
  do {
    firstWeek.push(new Date(current));
    if (current.getUTCDay() === 0) break; // Sunday
    current.setUTCDate(current.getUTCDate() + 1);
  } while (current <= taxYearEnd);
  weeks.push(firstWeek);
  current.setUTCDate(current.getUTCDate() + 1);

  // Full Monday-Sunday weeks (last week may be partial ending Apr 5)
  while (current <= taxYearEnd) {
    const week = [];
    for (let d = 0; d < 7 && current <= taxYearEnd; d++) {
      week.push(new Date(current));
      current.setUTCDate(current.getUTCDate() + 1);
    }
    weeks.push(week);
  }

  return weeks;
}

// Group weeks into monthly Sales sheets.
// Rule: a week belongs to the month containing its Sunday (last day if full).
// SalesMar collects all remaining weeks after February.
export function groupWeeksIntoMonths(weeks) {
  const monthKeys = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  const result = {};
  for (const k of monthKeys) result[k] = [];

  // Process Apr(3) through Feb(1) in tax-year order
  const monthOrder = [3, 4, 5, 6, 7, 8, 9, 10, 11, 0, 1];
  let weekIdx = 0;

  for (const monthIndex of monthOrder) {
    while (weekIdx < weeks.length) {
      const week = weeks[weekIdx];
      const lastDay = week[week.length - 1];
      if (lastDay.getUTCDay() !== 0) break; // no Sunday — partial last week
      if (lastDay.getUTCMonth() !== monthIndex) break;
      result[monthKeys[monthIndex]].push(week);
      weekIdx++;
    }
  }

  // All remaining weeks go to March (SalesMar)
  while (weekIdx < weeks.length) {
    result.mar.push(weeks[weekIdx]);
    weekIdx++;
  }

  return result;
}

// Build the <sheetData> XML for one monthly Sales sheet.
// Returns { xml, lastRow } where xml is the inner content of <sheetData>.
export function buildSalesSheetXml(monthWeeks) {
  const rows = [];
  const weekCount = monthWeeks.length;

  // Calculate total last row for column total formulas
  let lastRow = 4; // start after header rows
  for (let w = 0; w < weekCount; w++) {
    const days = monthWeeks[w].length;
    lastRow += days + 3; // days + rental + other income + subtotal
    if (w < weekCount - 1) lastRow += 1; // blank separator (not after last week)
  }

  // Row 1: Column totals
  rows.push(
    `<row r="1" spans="1:6" s="302" customFormat="1" ht="12.75" customHeight="1" x14ac:dyDescent="0.15">` +
      `<c r="A1" s="486" t="s"><v>241</v></c>` +
      `<c r="B1" s="484" t="s"><v>240</v></c>` +
      `<c r="C1" s="303" t="s"><v>239</v></c>` +
      `<c r="D1" s="304"><f>SUM(D4:D${lastRow})</f><v>0</v></c>` +
      `<c r="E1" s="303"><f>SUM(E4:E${lastRow})/2</f><v>0</v></c>` +
      `<c r="F1" s="303"><f>SUM(F4:F${lastRow})/2</f><v>0</v></c>` +
      `</row>`,
  );

  // Row 2: Column headers
  rows.push(
    `<row r="2" spans="1:6" s="302" customFormat="1" ht="12.75" customHeight="1" x14ac:dyDescent="0.15">` +
      `<c r="A2" s="487"/><c r="B2" s="485"/>` +
      `<c r="C2" s="482" t="s"><v>238</v></c>` +
      `<c r="D2" s="488" t="s"><v>237</v></c>` +
      `<c r="E2" s="482" t="s"><v>236</v></c>` +
      `<c r="F2" s="482" t="s"><v>235</v></c>` +
      `</row>`,
  );

  // Row 3: Column headers continued (merged)
  rows.push(
    `<row r="3" spans="1:6" s="301" customFormat="1" ht="24" customHeight="1" x14ac:dyDescent="0.15">` +
      `<c r="A3" s="487"/><c r="B3" s="485"/>` +
      `<c r="C3" s="490"/><c r="D3" s="489"/>` +
      `<c r="E3" s="483"/><c r="F3" s="483"/>` +
      `</row>`,
  );

  // Row 4: Blank separator
  rows.push(`<row r="4" spans="1:6" ht="14" thickBot="1" x14ac:dyDescent="0.2"/>`);

  let currentRow = 5;

  for (let w = 0; w < weekCount; w++) {
    const days = monthWeeks[w];
    const firstDayRow = currentRow;

    // Day rows
    for (let d = 0; d < days.length; d++) {
      const serial = toExcelSerial(days[d]);
      const r = currentRow;
      if (d === 0) {
        // First day of week — special styles with empty editable cells
        rows.push(
          `<row r="${r}" spans="1:6" x14ac:dyDescent="0.15">` +
            `<c r="A${r}" s="298"><v>${serial}</v></c>` +
            `<c r="B${r}" s="297"><v>${serial}</v></c>` +
            `<c r="C${r}" s="296"/><c r="D${r}" s="295"/>` +
            `<c r="E${r}" s="294"/><c r="F${r}" s="293"/>` +
            `</row>`,
        );
      } else {
        rows.push(
          `<row r="${r}" spans="1:6" x14ac:dyDescent="0.15">` +
            `<c r="A${r}" s="292"><v>${serial}</v></c>` +
            `<c r="B${r}" s="285"><v>${serial}</v></c>` +
            `<c r="F${r}" s="291"/>` +
            `</row>`,
        );
      }
      currentRow++;
    }

    // Rental due row — date = last day of the week
    const lastDaySerial = toExcelSerial(days[days.length - 1]);
    rows.push(
      `<row r="${currentRow}" spans="1:6" x14ac:dyDescent="0.15">` +
        `<c r="A${currentRow}" s="292"><v>${lastDaySerial}</v></c>` +
        `<c r="B${currentRow}" s="285" t="s"><v>234</v></c>` +
        `<c r="F${currentRow}" s="291"/>` +
        `</row>`,
    );
    currentRow++;

    // Any other income row
    rows.push(
      `<row r="${currentRow}" spans="1:6" x14ac:dyDescent="0.15">` +
        `<c r="A${currentRow}" s="292"><v>${lastDaySerial}</v></c>` +
        `<c r="B${currentRow}" s="285" t="s"><v>233</v></c>` +
        `<c r="F${currentRow}" s="291"/>` +
        `</row>`,
    );
    const lastDataRow = currentRow;
    currentRow++;

    // Subtotal row
    rows.push(
      `<row r="${currentRow}" spans="1:6" ht="14" thickBot="1" x14ac:dyDescent="0.2">` +
        `<c r="A${currentRow}" s="290"/><c r="B${currentRow}" s="289"/>` +
        `<c r="C${currentRow}" s="287"/><c r="D${currentRow}" s="288"/>` +
        `<c r="E${currentRow}" s="300"><f>SUM(E${firstDayRow}:E${lastDataRow})</f><v>0</v></c>` +
        `<c r="F${currentRow}" s="299"><f>SUM(F${firstDayRow}:F${lastDataRow})</f><v>0</v></c>` +
        `</row>`,
    );
    currentRow++;

    // Blank separator (not after last week)
    if (w < weekCount - 1) {
      rows.push(`<row r="${currentRow}" spans="1:6" ht="14" thickBot="1" x14ac:dyDescent="0.2"/>`);
      currentRow++;
    }
  }

  return { xml: rows.join(""), lastRow: currentRow - 1 };
}

// Replace the <sheetData> and <dimension> in a Sales sheet XML.
function replaceSalesSheetData(sheetXml, monthWeeks) {
  const { xml: newData, lastRow } = buildSalesSheetXml(monthWeeks);

  // Update dimension
  sheetXml = sheetXml.replace(/<dimension ref="[^"]*"\/>/, `<dimension ref="A1:F${lastRow}"/>`);

  // Replace sheetData content
  sheetXml = sheetXml.replace(/<sheetData>[\s\S]*<\/sheetData>/, `<sheetData>${newData}</sheetData>`);

  return sheetXml;
}

// ── Generate one spreadsheet ────────────────────────────────────────────────

// A workbook.xml that asks the spreadsheet application to recalculate every
// formula when the file is opened, so cached values written by the template
// or by a cell write are replaced with the figures the book implies.
function withFullCalcOnLoad(wbXml) {
  if (wbXml.includes('fullCalcOnLoad="1"')) return wbXml;
  const set = wbXml.replace(/(<calcPr[^/]*)\/?>/, '$1 fullCalcOnLoad="1"/>');
  if (set === wbXml) throw new Error("workbook.xml has no calcPr element to set fullCalcOnLoad on");
  return set;
}

// The same setting, applied to a finished workbook. A workbook that already
// carries it comes back as the same bytes, so a caller can ask for it on
// every file of a package whether or not generateSpreadsheet touched that one.
export async function setFullCalcOnLoad(xlsxBuffer) {
  const zip = await JSZip.loadAsync(xlsxBuffer);
  const wbXml = await zip.file("xl/workbook.xml").async("string");
  const set = withFullCalcOnLoad(wbXml);
  if (set === wbXml) return xlsxBuffer;

  zip.file("xl/workbook.xml", set, { date: zip.file("xl/workbook.xml").date });
  stabilizeDirDates(zip);
  return zip.generateAsync({
    type: "uint8array",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });
}

// ── Expenses claim form: a rate change inside the period ───────────────────

const MILEAGE_NOTE_ROW = 31;
// Two lines at 9pt. The form fills its printed page, so a taller row pushes the
// office-use box onto a second page.
const MILEAGE_NOTE_ROW_HEIGHT = 26;
// The wrapped, vertically centred 9pt style the form already uses.
const MILEAGE_NOTE_STYLE = 40;

function ratePence(rate) {
  return `${Math.round(rate * 100)}p`;
}

// The note a Ltd expenses claim form carries when the rate changed inside the
// accounting period: the workbook holds one rate for every month, so the
// months before the change need the earlier rate typed in by hand. Months run
// from the one after the year-end month, a year back. A month counts as
// before the change when it ends before the change date. Returns null for a
// period with no month before the change, or a year with no change.
export function mileageRateChangeNote(mileage, endDate) {
  if (mileage.previous_higher_rate_pence === undefined) return null;
  const changeDate = new Date(mileage.higher_rate_from);
  const endYear = endDate.getUTCFullYear();
  const endMonthIndex = endDate.getUTCMonth();
  let monthsBefore = 0;
  for (let month = 0; month < 12; month++) {
    const monthEndDate = new Date(Date.UTC(endYear, endMonthIndex - 11 + month + 1, 0));
    if (monthEndDate < changeDate) monthsBefore++;
  }
  if (monthsBefore === 0) return null;
  const sheetName = (position) => `Month ${String(position).padStart(2, "0")}`;
  const changeLabel = changeDate.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const changeMonthLabel = changeDate.toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
  return (
    `Mileage: ${ratePence(mileage.higher_rate_pence)} a mile in every month. ` +
    `It was ${ratePence(mileage.previous_higher_rate_pence)} before ${changeLabel}. ` +
    `For months before ${changeMonthLabel} type ${mileage.previous_higher_rate_pence} in C30 on ${sheetName(1)}, ` +
    `then ${mileage.higher_rate_pence} in C30 on ${sheetName(monthsBefore + 1)}.`
  );
}

// Put the note in the free cells A31:E31 of a month's sheet, beside the rate
// in C30 and inside the form's print area, and make the row tall enough for it.
function addMileageNote(sheetXml, note) {
  const rowStart = new RegExp(`(<row r="${MILEAGE_NOTE_ROW}"[^>]*?) ht="15"`);
  if (!rowStart.test(sheetXml)) throw new Error(`Row ${MILEAGE_NOTE_ROW} has no height to change`);
  const firstTaken = `<c r="F${MILEAGE_NOTE_ROW}"`;
  if (!sheetXml.includes(firstTaken)) throw new Error(`Cell F${MILEAGE_NOTE_ROW} not found in XML`);
  const mergedColumns = ["B", "C", "D", "E"];
  const cells =
    `<c r="A${MILEAGE_NOTE_ROW}" s="${MILEAGE_NOTE_STYLE}" t="inlineStr"><is><t>${escapeXml(note)}</t></is></c>` +
    mergedColumns.map((column) => `<c r="${column}${MILEAGE_NOTE_ROW}" s="${MILEAGE_NOTE_STYLE}"/>`).join("");
  let out = sheetXml.replace(rowStart, `$1 ht="${MILEAGE_NOTE_ROW_HEIGHT}"`).replace(firstTaken, `${cells}${firstTaken}`);
  const merges = out.match(/<mergeCells count="(\d+)">/);
  if (!merges) throw new Error("Sheet has no mergeCells to extend");
  out = out
    .replace(merges[0], `<mergeCells count="${Number(merges[1]) + 1}">`)
    .replace("</mergeCells>", `<mergeCell ref="A${MILEAGE_NOTE_ROW}:E${MILEAGE_NOTE_ROW}"/></mergeCells>`);
  return out;
}

export async function generateSpreadsheet(templateBuffer, taxData, sheetsConfig) {
  // SE/BST use tax_year, Ltd uses financial_year
  const yearInfo = taxData.tax_year || taxData.financial_year;
  const startDate = new Date(yearInfo.start);
  const startYear = startDate.getUTCFullYear();
  const endDate = new Date(yearInfo.end);

  const zip = await JSZip.loadAsync(templateBuffer);

  // Admin sheet edits — dispatch to product-specific cell edit function
  if (sheetsConfig.admin) {
    let adminXml = await zip.file(sheetsConfig.admin).async("string");

    let numericEdits, stringEdits;
    let templateYearEndSerial;
    if (sheetsConfig.cellEditFn === "ltd") {
      const yearEndSerial = toExcelSerial(endDate);
      ({ numericEdits, stringEdits } = buildLtdCellEdits(taxData, yearEndSerial));
      // Capture the template's own year-end before the F21 edit overwrites it —
      // it anchors the cached B-column roll below.
      const templateF21 = matchCell(adminXml, "F21");
      const templateF21Value = templateF21 && templateF21.fullMatch.match(/<v>([^<]*)<\/v>/);
      if (!templateF21Value) throw new Error("Admin F21 has no year-end value in the template");
      templateYearEndSerial = parseFloat(templateF21Value[1]);
    } else {
      const buildFn = { se: buildSeCellEdits, taxi: buildTaxiCellEdits }[sheetsConfig.cellEditFn] ?? buildCellEdits;
      ({ numericEdits, stringEdits } = buildFn(taxData, startYear));
    }

    for (const [cellRef, value] of Object.entries(numericEdits)) {
      adminXml = setCellValue(adminXml, cellRef, value);
    }
    for (const [cellRef, str] of Object.entries(stringEdits)) {
      adminXml = setCellString(adminXml, cellRef, str);
    }

    if (sheetsConfig.cellEditFn === "ltd") {
      adminXml = rollLtdAdminCachedDates(adminXml, templateYearEndSerial, toExcelSerial(endDate));
      adminXml = rollLtdAdminCachedRateRows(adminXml, toExcelSerial(endDate));
    }

    const originalDate = zip.file(sheetsConfig.admin).date;
    zip.file(sheetsConfig.admin, adminXml, { date: originalDate });

    // Other report sheets in this same workbook cache a formula result that
    // reads the local Admin sheet directly; roll those to match.
    const dependentCaches = {
      ltd: () => ltdFinancialaccountsDependentCaches(toExcelSerial(endDate)),
      se: () => seFinancialaccountsDependentCaches(numericEdits),
      taxi: () => taxiDependentCaches(numericEdits),
    }[sheetsConfig.cellEditFn];
    if (dependentCaches) await rollDependentSheetCaches(zip, await buildSheetMap(zip), dependentCaches());
  }

  // Fixedassets reads the Admin sheet's allowance rates and the accounting
  // period across its external link. A spreadsheet app updating that link
  // against a closed Financialaccounts.xlsx reads this cache until the user
  // refreshes it, so it has to carry this package's values, not the
  // template's snapshot.
  if (sheetsConfig.adminExternalLink) {
    const linkPath = sheetsConfig.adminExternalLink;
    const relsPath = linkPath.replace(/externalLinks\/(externalLink\d+)\.xml$/, "externalLinks/_rels/$1.xml.rels");
    const relsXml = await zip.file(relsPath).async("string");
    if (!relsXml.includes('Target="Financialaccounts.xlsx"')) {
      throw new Error(`${linkPath} does not target Financialaccounts.xlsx`);
    }

    const adminValues = ltdAdminCachedValues(taxData, toExcelSerial(endDate));
    const linkXmlOriginal = await zip.file(linkPath).async("string");
    const sheetNames = [...linkXmlOriginal.matchAll(/<sheetName val="([^"]*)"/g)].map((m) => m[1].replace(/&amp;/g, "&"));
    const adminSheetId = sheetNames.indexOf("Admin");
    if (adminSheetId < 0) throw new Error(`${linkPath} lists no Admin sheet`);

    const block = linkXmlOriginal.match(new RegExp(`<sheetData sheetId="${adminSheetId}">[\\s\\S]*?</sheetData>`));
    if (!block) throw new Error(`${linkPath} caches no Admin cells`);
    const rolledBlock = block[0].replace(/<cell r="([A-Z]+\d+)"([^>]*)><v>[^<]*<\/v><\/cell>/g, (_match, cellRef, attrs) => {
      if (adminValues[cellRef] === undefined) {
        throw new Error(`${linkPath} caches Admin!${cellRef}, which has no generated value`);
      }
      return `<cell r="${cellRef}"${attrs}><v>${adminValues[cellRef]}</v></cell>`;
    });

    const linkXml = linkXmlOriginal.replace(block[0], rolledBlock);
    if (linkXml !== linkXmlOriginal) {
      zip.file(linkPath, linkXml, { date: zip.file(linkPath).date, createFolders: false });
    }
  }

  // Sales sheet generation (Taxi only — when sheetsConfig.sales is present)
  if (sheetsConfig.sales) {
    const weeks = generateTaxYearWeeks(startYear);
    const monthlyData = groupWeeksIntoMonths(weeks);
    const monthKeys = ["apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec", "jan", "feb", "mar"];

    for (const monthKey of monthKeys) {
      const sheetPath = sheetsConfig.sales[monthKey];
      if (!sheetPath || !monthlyData[monthKey].length) continue;

      let sheetXml = await zip.file(sheetPath).async("string");
      sheetXml = replaceSalesSheetData(sheetXml, monthlyData[monthKey]);

      const origDate = zip.file(sheetPath).date;
      zip.file(sheetPath, sheetXml, { date: origDate });
    }

    // The generated Sales sheets have different formulas than the template,
    // so the template's calc chain is stale. fullCalcOnLoad="1" makes Excel
    // build a new one on first open.
    await removeCalcChain(zip);
  }

  // Fix Home sheet HYPERLINKs: replace filename-based links (HYPERLINK(B3&"'Sheet'!Cell"))
  // with intra-workbook # links (HYPERLINK("#'Sheet'!Cell")) so they work regardless of filename.
  if (sheetsConfig.home) {
    let homeXml = await zip.file(sheetsConfig.home).async("string");
    if (homeXml.includes('B3&amp;"')) {
      homeXml = homeXml.replace(/HYPERLINK\(B3&amp;"'/g, `HYPERLINK("#'`);
      const homeDate = zip.file(sheetsConfig.home).date;
      zip.file(sheetsConfig.home, homeXml, { date: homeDate });
    }
  }

  // Payslips Admin calendar generation (when sheetsConfig.payslipsAdmin is present)
  if (sheetsConfig.payslipsAdmin) {
    let payslipsXml = await zip.file(sheetsConfig.payslipsAdmin).async("string");

    // Set B2 = tax year start date (all other dates cascade via shared formulas)
    const taxYearStartSerial = toExcelSerial(utcDate(startYear, 4, 6));
    payslipsXml = setCellValue(payslipsXml, "B2", taxYearStartSerial);

    // Regenerate C (week), D (month), F (week-in-month) — hardcoded values
    const calendarEdits = generatePayslipsCalendar(startYear);
    for (const [cellRef, value] of Object.entries(calendarEdits)) {
      payslipsXml = setCellValue(payslipsXml, cellRef, value);
    }

    // Roll the B3:B381 daily date chain and its I1/N1 dependents to this
    // package's tax year.
    payslipsXml = rollPayslipsAdminCachedDates(payslipsXml, startYear);

    const payslipsDate = zip.file(sheetsConfig.payslipsAdmin).date;
    zip.file(sheetsConfig.payslipsAdmin, payslipsXml, { date: payslipsDate });

    // Roll the cached copies the workbook's other sheets keep of the same
    // chain, so a package that is never recalculated still shows its own
    // year's dates on the month tabs and the PAYE payment schedule.
    for (const file of zip.file(/^xl\/worksheets\/sheet\d+\.xml$/)) {
      if (file.name === sheetsConfig.payslipsAdmin) continue;
      const rolled = rollPayslipsAdminDateReads(await file.async("string"), startYear);
      zip.file(file.name, rolled, { date: file.date });
    }

    // Only the seeds of the weekly payroll chain read the Admin calendar. The
    // blocks below and after them count days off each other, across tabs, so
    // the roll above leaves them on the template's year. Recompute those from
    // their own formulas over the calendar just written.
    const payslipsSheetPaths = await buildSheetMap(zip);
    const payslipsSheetXmls = new Map();
    for (const [name, path] of payslipsSheetPaths) payslipsSheetXmls.set(name, await zip.file(path).async("string"));
    const chained = rollPayslipsCachedDateChain(payslipsSheetXmls, startYear, await loadSharedStrings(zip), setCellCachedValue);
    for (const [name, xml] of chained) {
      if (xml === payslipsSheetXmls.get(name)) continue;
      const path = payslipsSheetPaths.get(name);
      zip.file(path, xml, { date: zip.file(path).date });
    }

    // The month boundaries the workbook states: the days each tab's monthly
    // payroll block covers, and the two dates on each row of the PAYE
    // schedule. The template reaches all of them by counting a fixed number of
    // days down the calendar, and no count is right for both a leap payroll
    // year and a common one, so they are written as the dates they are. A tab
    // renamed for another year end moves its block on to the accounting
    // period's months afterwards.
    const payrollYearOpens = utcDate(startYear, 4, 6);
    const payroll = payrollYear(startYear);
    await datePayslipsMonthTabPeriods(zip, payslipsSheetPaths, payrollYearOpens);
    await datePayslipsPaymentSchedule(zip, payslipsSheetPaths, payrollYearOpens, payroll.paye.due_day);
    await applyPayrollYearToPayslips(zip, payslipsSheetPaths, startYear, payroll);
  }

  // Expenses claim form (Ltd only — when sheetsConfig.mileageMonths is
  // present). The mileage rate is a literal on the first month's sheet and
  // every other month chains from the month before it, so one write moves the
  // caption, the rate and the claim on all twelve.
  if (sheetsConfig.mileageMonths) {
    const [firstMonth] = sheetsConfig.mileageMonths;
    let monthXml = await zip.file(firstMonth).async("string");
    monthXml = setCellValue(monthXml, "C30", taxData.mileage.higher_rate_pence);
    zip.file(firstMonth, monthXml, { date: zip.file(firstMonth).date });

    const note = mileageRateChangeNote(taxData.mileage, endDate);
    if (note) {
      for (const path of sheetsConfig.mileageMonths) {
        const noteXml = addMileageNote(await zip.file(path).async("string"), note);
        zip.file(path, noteXml, { date: zip.file(path).date });
      }
    }
  }

  // Sales invoice VAT rate (Salesinvoice.xlsx Product Details, SE and Ltd
  // only, when sheetsConfig.productDetails is present). The template hard-
  // codes every product row's "VAT Rate" column at a literal 20, with no tie
  // to the tax year the invoice is raised in (discovered from the XML:
  // Product Details!D2:D99, header D1 the shared string "VAT Rate"). This
  // workbook has no external link into the rest of the book, so the wrong
  // figure never reached the accounts -- it reached the customer's customer.
  if (sheetsConfig.productDetails) {
    let productDetailsXml = await zip.file(sheetsConfig.productDetails).async("string");
    const vatRatePercent = Math.round(taxData.vat.standard_rate * 100);
    for (let row = SALESINVOICE_PRODUCT_DETAILS_FIRST_ROW; row <= SALESINVOICE_PRODUCT_DETAILS_LAST_ROW; row++) {
      productDetailsXml = setCellValue(productDetailsXml, `${SALESINVOICE_PRODUCT_DETAILS_VAT_RATE_COLUMN}${row}`, vatRatePercent);
    }
    const productDetailsDate = zip.file(sheetsConfig.productDetails).date;
    zip.file(sheetsConfig.productDetails, productDetailsXml, { date: productDetailsDate });
  }

  // VAT quarter dates (when sheetsConfig has vatQtr1..vatQtr5): write each
  // return form's default G5 from VAT_RETURN_END_MONTHS, then roll the whole
  // cached date chain — the externalLink1 Admin cache, the Vatinterface cached
  // values, and each form's K2:K16 dropdown list — to this package's year.
  if (sheetsConfig.vatQtr1) {
    if (!sheetsConfig.vatinterface) {
      throw new Error("sheetsConfig has vatQtr sheets but no vatinterface path");
    }

    // The first of the book's twelve month tabs, which is also the first
    // accounting-year period the Vatinterface carries. A year that ends on a
    // month end starts the month after, so year-end Mar 2026 gives Apr 2025.
    // A Self Employed year ends on 5 April, mid-month, and its tabs still run
    // April to March, so it takes the month its own start date falls in.
    const yearEndMonth = endDate.getUTCMonth() + 1; // 1-indexed
    const yearEndYear = endDate.getUTCFullYear();
    const yearEndsOnMonthEnd = endDate.getUTCDate() === lastDayOfMonth(yearEndYear, yearEndMonth);
    const vatStartMonth = yearEndsOnMonthEnd ? (yearEndMonth % 12) + 1 : startDate.getUTCMonth() + 1;
    const vatStartYear = yearEndsOnMonthEnd ? (vatStartMonth > yearEndMonth ? yearEndYear - 1 : yearEndYear) : startYear;

    // Admin B-column serials this package's Financialaccounts will hold.
    const adminB = {};
    if (taxData.financial_year) {
      // Ltd: the generated Admin B-column is year-end-relative around the
      // B32 = F21 anchor — B{r} = month end of (yearEnd + (r-32)/2 months).
      for (let r = 6; r <= 40; r += 2) {
        const monthIndex = yearEndYear * 12 + (yearEndMonth - 1) + (r - 32) / 2;
        adminB[r] = toExcelSerial(monthEnd(Math.floor(monthIndex / 12), (monthIndex % 12) + 1));
      }
    } else {
      // SE: the same B-column dates buildSeCellEdits writes into the
      // Financialaccounts Admin sheet.
      for (const [cell, date] of Object.entries({ ...generateAdminDates(startYear), ...seVatPaymentDueDate(startYear) })) {
        adminB[parseInt(cell.slice(1), 10)] = toExcelSerial(date);
      }
    }

    // Roll the externalLink1.xml Admin cache (the [1]Financialaccounts link).
    const extLinkPath = "xl/externalLinks/externalLink1.xml";
    const extRelsXml = await zip.file("xl/externalLinks/_rels/externalLink1.xml.rels").async("string");
    if (!extRelsXml.includes('Target="Financialaccounts.xlsx"')) {
      throw new Error("externalLink1.xml.rels does not target Financialaccounts.xlsx");
    }
    const extXmlOriginal = await zip.file(extLinkPath).async("string");
    const extXml = extXmlOriginal.replace(/<cell r="B(\d+)"([^>]*)><v>[^<]*<\/v><\/cell>/g, (m, rowStr, attrs) => {
      const row = parseInt(rowStr, 10);
      if (adminB[row] === undefined) {
        throw new Error(`externalLink1.xml caches Admin!B${row}, which has no generated value`);
      }
      return `<cell r="B${rowStr}"${attrs}><v>${adminB[row]}</v></cell>`;
    });
    // Rewrite only on change: an untouched entry keeps its original compressed
    // bytes, which keeps template-year output byte-identical.
    if (extXml !== extXmlOriginal) {
      zip.file(extLinkPath, extXml, { date: zip.file(extLinkPath).date, createFolders: false });
    }

    // Roll the Vatinterface cached values by resolving each cell's own formula.
    const viPath = sheetsConfig.vatinterface;
    const viXmlOriginal = await zip.file(viPath).async("string");
    let viXml = viXmlOriginal;
    const viValues = {}; // Vatinterface cell ref → serial just written
    for (const [, cellRef, rowStr] of viXml.matchAll(/<c r="([A-Z]+\d+)"[^>]*><f>\[1\]Admin!\$B\$(\d+)<\/f>/g)) {
      const row = parseInt(rowStr, 10);
      if (adminB[row] === undefined) {
        throw new Error(`Vatinterface ${cellRef} references [1]Admin!$B$${row}, which has no generated value`);
      }
      viXml = setCellCachedValue(viXml, cellRef, adminB[row]);
      viValues[cellRef] = adminB[row];
    }
    for (const [, rowStr] of viXml.matchAll(/\[1\]Admin!\$B\$(\d+)/g)) {
      if (adminB[parseInt(rowStr, 10)] === undefined) {
        throw new Error(`Vatinterface has an unresolved [1]Admin!$B$${rowStr} reference`);
      }
    }

    // Roll the Vatinterface C4:C20 column. Each cell is EOMONTH(B,1)+7: the
    // return is due one calendar month and seven days after the period ends.
    for (let r = 4; r <= 20; r++) {
      const periodEnd = viValues[`B${r}`];
      if (periodEnd === undefined) {
        throw new Error(`Vatinterface C${r} resolves to B${r}, which has no generated value`);
      }
      const dueDate = vatDueDateSerial(periodEnd);
      viXml = setCellCachedValue(viXml, `C${r}`, dueDate);
      viValues[`C${r}`] = dueDate;
    }

    if (viXml !== viXmlOriginal) {
      zip.file(viPath, viXml, { date: zip.file(viPath).date, createFolders: false });
    }

    // Vatinterface B4:B20/C4:C20 as (b, c) pairs, ascending by date, for
    // simulating each quarter's G7 = LOOKUP(G$5, Vatinterface!B:B, C:C).
    const lookupRows = [];
    for (let r = 4; r <= 20; r++) {
      const b = viValues[`B${r}`];
      const c = viValues[`C${r}`];
      if (b !== undefined && c !== undefined) lookupRows.push({ b, c });
    }
    lookupRows.sort((a, b) => a.b - b.b);

    for (let q = 1; q <= 5; q++) {
      const sheetPath = sheetsConfig[`vatQtr${q}`];
      if (!sheetPath) continue;

      const monthsFromStart = VAT_RETURN_END_MONTHS[q - 1];
      const totalMonth = vatStartMonth + monthsFromStart - 1;
      const qMonth = ((totalMonth - 1) % 12) + 1;
      const qYear = vatStartYear + Math.floor((totalMonth - 1) / 12);
      const quarterEnd = monthEnd(qYear, qMonth);
      const serial = toExcelSerial(quarterEnd);

      let sheetXml = await zip.file(sheetPath).async("string");
      sheetXml = setCellValue(sheetXml, "G5", serial);

      // Roll G7 = LOOKUP(G$5, Vatinterface!B:B, Vatinterface!C:C): the C
      // value paired with the largest B at or before this quarter's G5.
      let g7Value;
      for (const { b, c } of lookupRows) {
        if (b <= serial) g7Value = c;
      }
      if (g7Value === undefined) {
        throw new Error(`VATQtr${q} G5 serial ${serial} is before every Vatinterface row`);
      }
      sheetXml = setCellCachedValue(sheetXml, "G7", g7Value);

      // Roll the K2:K16 dropdown source list (cached formula values).
      const kValues = [];
      for (let k = 2; k <= 16; k++) {
        const cellRef = `K${k}`;
        const match = matchCell(sheetXml, cellRef);
        if (!match) throw new Error(`Cell ${cellRef} not found in ${sheetPath}`);
        const fMatch = match.fullMatch.match(/<f[^>]*>([\s\S]*?)<\/f>/);
        if (!fMatch) throw new Error(`Cell ${cellRef} in ${sheetPath} has no formula`);
        const formula = fMatch[1];

        let value;
        const viRef = formula.match(/^Vatinterface!B(\d+)$/);
        const adminRef = formula.match(/^\[1\]Admin!\$B\$(\d+)$/);
        if (viRef) value = viValues[`B${viRef[1]}`];
        else if (adminRef) value = adminB[parseInt(adminRef[1], 10)];
        if (value === undefined) {
          throw new Error(`Cell ${cellRef} in ${sheetPath} has unresolvable formula ${formula}`);
        }
        sheetXml = setCellCachedValue(sheetXml, cellRef, value);
        kValues.push(value);
      }

      if (!kValues.includes(serial)) {
        throw new Error(`VATQtr${q} default G5 serial ${serial} is not in the K2:K16 list [${kValues.join(", ")}]`);
      }

      const origDate = zip.file(sheetPath).date;
      zip.file(sheetPath, sheetXml, { date: origDate });
    }
  }

  // An application that shows cached values instead of recalculating reads
  // every formula as the template left it, including those the template
  // itself caches stale, so every result is recalculated here and written
  // beside its formula.
  await refreshZipCachedValues(zip);

  // Force full recalculation on open so cached formula values (e.g. G2=B23) update
  const wbXml = await zip.file("xl/workbook.xml").async("string");
  const wbDate = zip.file("xl/workbook.xml").date;
  zip.file("xl/workbook.xml", withFullCalcOnLoad(wbXml), { date: wbDate });

  await writeCoreProperties(zip);

  stabilizeDirDates(zip);
  return zip.generateAsync({
    type: "uint8array",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });
}

// ── Month tab renaming (Ltd Company all year-end months) ────────────────────

const MONTH_NAMES_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function getMonthTabSequence(yearEndMonth) {
  const tabs = [];
  for (let i = 0; i < 12; i++) {
    tabs.push(MONTH_NAMES_SHORT[(yearEndMonth + i) % 12]);
  }
  return tabs;
}

export async function renameMonthTabs(xlsxBuffer, yearEndMonth) {
  const zip = await JSZip.loadAsync(xlsxBuffer);
  let wbXml = await zip.file("xl/workbook.xml").async("string");

  const templateTabs = getMonthTabSequence(3);
  const targetTabs = getMonthTabSequence(yearEndMonth);

  if (templateTabs.join(",") === targetTabs.join(",")) {
    return xlsxBuffer;
  }

  const placeholders = templateTabs.map((_, i) => `__MONTH_${i}__`);
  for (let i = 0; i < 12; i++) {
    wbXml = wbXml.replace(new RegExp(`name="${templateTabs[i]}"`, "g"), `name="${placeholders[i]}"`);
  }
  for (let i = 0; i < 12; i++) {
    wbXml = wbXml.replace(new RegExp(placeholders[i], "g"), targetTabs[i]);
  }

  const origDate = zip.file("xl/workbook.xml").date;
  zip.file("xl/workbook.xml", wbXml, { date: origDate });

  stabilizeDirDates(zip);
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE", compressionOptions: { level: 6 } });
}

// ── Payslips Admin month-sheet column (Ltd Company all year-end months) ─────
//
// Payslips Admin column A is headed "Month Sheet": for each day of the tax
// calendar it names the month tab that day's payroll belongs on, and the
// printed payslip joins through it -- H3 is LOOKUP(F4, Admin!D, Admin!A),
// month number to tab name. The column builds the name from the calendar's
// own 6 April anchor, so it names Apr, May, Jun ..., which is the tab order
// only the March template ships. Rename the tabs for another year end and the
// column still hands month 1 to "Apr", so the page reads whichever tab now
// carries that name -- a different month of the year, printed under its own
// period number, with nothing else on the sheet disagreeing.
//
// The tabs themselves are the frame everything else follows: each carries its
// place in the package's own year in E, its block starts on the row that place
// gives it, and the writers fill it by that place. So the name column is what
// moves.
export async function reorientPayslipsAdminMonthSheets(xlsxBuffer, yearEndMonth, adminSheetPath) {
  const templateTabs = getMonthTabSequence(3);
  const targetTabs = getMonthTabSequence(yearEndMonth);

  if (templateTabs.join(",") === targetTabs.join(",")) {
    return xlsxBuffer;
  }

  const zip = await JSZip.loadAsync(xlsxBuffer);
  let adminXml = await zip.file(adminSheetPath).async("string");

  // The column's month name is the calendar anchor's month plus the payroll
  // month's distance from it, so the whole column moves by the distance from
  // the template's first tab to this package's.
  const monthShift = (yearEndMonth - 3 + 12) % 12;
  const monthSheetFormula = /TEXT\(DATE\(YEAR\(B\$2\),MONTH\(B\$2\)\+\(D(\d+)-1\),1\),"Mmm"\)/g;
  let formulasMoved = 0;
  adminXml = adminXml.replace(monthSheetFormula, (_, row) => {
    formulasMoved++;
    return `TEXT(DATE(YEAR(B$2),MONTH(B$2)+(D${row}-1)+${monthShift},1),"Mmm")`;
  });
  if (formulasMoved === 0) {
    throw new Error(`No Payslips Admin month-sheet formulas found in ${adminSheetPath}`);
  }

  // The cached names each of those cells carries, so a package that is never
  // recalculated still joins to the right tab.
  for (let row = PAYSLIPS_ADMIN_FIRST_CALENDAR_ROW; row <= PAYSLIPS_ADMIN_CHAIN_LAST_ROW; row++) {
    const monthCell = matchCell(adminXml, `D${row}`);
    if (!monthCell) throw new Error(`Payslips Admin D${row} not found in ${adminSheetPath}`);
    const monthNumber = parseInt((monthCell.fullMatch.match(/<v>([^<]*)<\/v>/) || [])[1], 10);
    if (!(monthNumber >= 1 && monthNumber <= 12)) {
      throw new Error(`Payslips Admin D${row} holds ${monthNumber}, not a payroll month number`);
    }
    adminXml = setCellCachedValue(adminXml, `A${row}`, targetTabs[monthNumber - 1]);
  }

  const origDate = zip.file(adminSheetPath).date;
  zip.file(adminSheetPath, adminXml, { date: origDate });

  // The printed page keeps its own cached copy of the name the lookup returns,
  // and a package is read before it is ever recalculated. The sheet ships
  // asking for period 1, which both the weekly and the monthly lookup column
  // answer with the calendar's first row, so that row's new name is the answer
  // whichever frequency the page ships set to.
  const printSheetPath = (await buildSheetMap(zip)).get(PAYSLIP_PRINT_SHEET);
  if (!printSheetPath) throw new Error(`No ${PAYSLIP_PRINT_SHEET} sheet in the Payslips workbook`);
  let printXml = await zip.file(printSheetPath).async("string");
  const periodCell = matchCell(printXml, PAYSLIP_PRINT_CELLS.period);
  if (!periodCell) throw new Error(`Payslips ${PAYSLIP_PRINT_CELLS.period} not found in ${printSheetPath}`);
  const shippedPeriod = parseInt((periodCell.fullMatch.match(/<v>([^<]*)<\/v>/) || [])[1], 10);
  if (shippedPeriod !== 1) {
    throw new Error(`Payslips ${PAYSLIP_PRINT_CELLS.period} ships asking for period ${shippedPeriod}, not the calendar's first row`);
  }
  printXml = setCellCachedValue(printXml, PAYSLIP_PRINT_CELLS.tab, targetTabs[0]);
  zip.file(printSheetPath, printXml, { date: zip.file(printSheetPath).date });

  stabilizeDirDates(zip);
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE", compressionOptions: { level: 6 } });
}

// ── Payslips month-tab payroll periods (non-March year ends) ────────────────
//
// Every month tab opens its monthly payroll block with the days it covers: K
// the first, M the last, and generateSpreadsheet dates both over the payroll
// year's own twelve months. The March template's tabs run those same twelve
// months, so on that one year end the block on the tab named May reads 1 to
// 31 May and there is nothing to move.
//
// Rename the tabs for another year end and the two frames come apart. A June
// year end names its second tab Aug and the block on it still reads 1 to
// 31 May: the dates a customer sees are the payroll year's second month, under
// the accounting period's second month's name. The tab name is the frame the
// rest of the package follows, so it is the month the block covers.
//
// M is also where the writer puts the date the month's wages were paid, which
// is why the block's period is what the printed payslip reads back as its
// period end. K is written by nobody and is the tab's calendar on a blank
// package and a populated one alike.
export async function reorientPayslipsMonthTabPeriods(xlsxBuffer, yearEndDate, payrollYearStart) {
  const yearEndMonth = yearEndDate.getUTCMonth() + 1;
  const targetTabs = getMonthTabSequence(yearEndMonth);

  if (getMonthTabSequence(3).join(",") === targetTabs.join(",")) {
    return xlsxBuffer;
  }

  const zip = await JSZip.loadAsync(xlsxBuffer);
  const sheetMap = await buildSheetMap(zip);

  // The period opens on the first day of the month after the year-end month,
  // twelve months back from the year end itself.
  const periodStartMonths = yearEndDate.getUTCFullYear() * 12 + yearEndDate.getUTCMonth() - 11;
  const periodStart = new Date(Date.UTC(Math.floor(periodStartMonths / 12), periodStartMonths % 12, 1));

  for (let monthIndex = 0; monthIndex < 12; monthIndex++) {
    const tab = targetTabs[monthIndex];
    const sheetPath = sheetMap.get(tab);
    if (!sheetPath) throw new Error(`No ${tab} tab in the Payslips workbook`);

    const { first, last } = payslipsMonthPeriod(periodStart, monthIndex, payrollYearStart);
    let sheetXml = await zip.file(sheetPath).async("string");
    sheetXml = setPayrollPeriodCell(sheetXml, tab, payslipsPeriodStartCell(monthIndex), first);
    sheetXml = setPayrollPeriodCell(sheetXml, tab, payslipsWagesPaidCell(monthIndex), last);
    zip.file(sheetPath, sheetXml, { date: zip.file(sheetPath).date });
  }

  stabilizeDirDates(zip);
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE", compressionOptions: { level: 6 } });
}

// ── Payslips PAYE remittance schedule (Ltd Company non-March year ends) ─────
//
// The Payment sheet is what the company pays HMRC each month. Rows 4 to 15 are
// the twelve tax months: B the month end, C the day the payment is due on the
// 19th after it, and D to H the figures from the payroll paid in that month.
// B and C read the Admin calendar, which runs the tax year from 6 April, so
// row 4 is April whatever the package's year end.
//
// The columns beside them name a month tab, and the rename pass moves every
// tab name in the workbook by position. On a June year end it turned row 4's
// Apr into Jul: the row headed 30 April went on to sum the tab holding July's
// payroll. A PAYE month runs the 6th to the 5th and the schedule's dates are
// right, so it is the totals that move back: each row takes the tab named for
// the calendar month that tax month ends in, which is the tab the writers put
// that month's payroll on.
//
// The row a tab's director figures sit on follows the weeks that tab's month
// holds, so it moves when the tab does -- which is why this is generated per
// year end rather than fixed in the template.
// The columns each row reads its month tab through: row 1 aggregates for the
// employees' figures, the director block's own rows for the statutory pay the
// company recovers.
const PAYMENT_ROW_ONE_COLUMNS = { D: ["T", "O"], E: ["N"], H: ["P"] };
const PAYMENT_DIRECTOR_BLOCK_COLUMNS = { F: ["AE", "AF", "AG", "AH", "AI", "AJ"], G: ["AE", "AF", "AG", "AH", "AI", "AJ"] };
// The director block opens twelve rows below the monthly payroll block, and
// the NIC compensation the schedule reads sits two rows below that.
const PAYMENT_DIRECTOR_ROW_OFFSET = 12;
const PAYMENT_NIC_COMPENSATION_ROW_OFFSET = 2;

export async function realignPayslipsPaymentSchedule(xlsxBuffer, yearEndMonth, paymentSheetName = "Payment") {
  const templateTabs = getMonthTabSequence(3);
  const targetTabs = getMonthTabSequence(yearEndMonth);

  if (templateTabs.join(",") === targetTabs.join(",")) {
    return xlsxBuffer;
  }

  const zip = await JSZip.loadAsync(xlsxBuffer);
  const sheetMap = await buildSheetMap(zip);
  const paymentPath = sheetMap.get(paymentSheetName);
  if (!paymentPath) throw new Error(`No ${paymentSheetName} sheet in the Payslips workbook`);
  let paymentXml = await zip.file(paymentPath).async("string");

  for (let taxMonth = 0; taxMonth < 12; taxMonth++) {
    const row = PAYE_SCHEDULE_FIRST_ROW + taxMonth;
    // The tab the rename pass left this row reading, and the one the tax
    // month's own calendar month names.
    const readTab = targetTabs[taxMonth];
    const paidTab = templateTabs[taxMonth];
    const readBlockRow = payslipsDirectorBlockRow(taxMonth);
    const paidBlockRow = payslipsDirectorBlockRow(targetTabs.indexOf(paidTab));

    for (const [column, sources] of Object.entries(PAYMENT_ROW_ONE_COLUMNS)) {
      paymentXml = repointPaymentCell(
        paymentXml,
        `${column}${row}`,
        sources.map((source) => `${readTab}!${source}1`).join("+"),
        sources.map((source) => `${paidTab}!${source}1`).join("+"),
      );
    }
    for (const [column, sources] of Object.entries(PAYMENT_DIRECTOR_BLOCK_COLUMNS)) {
      const offset = column === "G" ? PAYMENT_NIC_COMPENSATION_ROW_OFFSET : 0;
      paymentXml = repointPaymentCell(
        paymentXml,
        `${column}${row}`,
        sources.map((source) => `${readTab}!${source}${readBlockRow + offset}`).join("+"),
        sources.map((source) => `${paidTab}!${source}${paidBlockRow + offset}`).join("+"),
      );
    }
  }

  zip.file(paymentPath, paymentXml, { date: zip.file(paymentPath).date });
  stabilizeDirDates(zip);
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE", compressionOptions: { level: 6 } });
}

// The row a month tab's director block opens on, by the tab's place in the
// package's own year -- the same weeks-per-month rule the monthly payroll
// block follows.
const payslipsDirectorBlockRow = (monthIndex) => 8 + 10 * PAYROLL_WEEKS_PER_MONTH[monthIndex] + PAYMENT_DIRECTOR_ROW_OFFSET;

// One schedule cell repointed from the tab the rename left it on to the tab
// whose payroll the tax month covers. The cell has to be holding the formula
// the template ships, addressed to the tab the rename produced: anything else
// is a template change to see rather than a formula to overwrite. The cached
// value is left where it is -- both tabs are empty on a blank package, and a
// populated one is recalculated.
function repointPaymentCell(paymentXml, cellRef, expected, replacement) {
  const cell = matchCell(paymentXml, cellRef);
  if (!cell) throw new Error(`Payslips Payment ${cellRef} not found`);
  const formula = (cell.fullMatch.match(/<f[^>]*>([^<]*)<\/f>/) || [])[1];
  if (formula !== expected) {
    throw new Error(`Payslips Payment ${cellRef} reads ${formula ?? "no formula"}, not ${expected}`);
  }
  const value = (cell.fullMatch.match(/<v>([^<]*)<\/v>/) || [])[1];
  if (value === undefined) throw new Error(`Payslips Payment ${cellRef} has no cached value`);
  return setCellFormula(paymentXml, cellRef, replacement, value);
}

// One end of a month tab's payroll period. The cell has to be holding either
// the Admin calendar read the template ships or the day an earlier pass wrote
// over it: a block that has moved row, or a template that has stopped dating
// the period here, is a change to see rather than a cell to overwrite.
function setPayrollPeriodCell(sheetXml, tab, cellRef, day) {
  const cell = matchCell(sheetXml, cellRef);
  if (!cell) throw new Error(`Payslips ${tab} ${cellRef} not found`);
  const formula = (cell.fullMatch.match(/<f[^>]*>([^<]*)<\/f>/) || [])[1];
  if (!/^(Admin!\$?B\$?\d+|DATE\(\d+,\d+,\d+\))$/.test(formula || "")) {
    throw new Error(`Payslips ${tab} ${cellRef} reads ${formula ?? "no formula"}, neither the Admin calendar nor a date`);
  }
  return setCellFormula(sheetXml, cellRef, excelDateFormula(day), toExcelSerial(day));
}

const excelDateFormula = (day) => `DATE(${day.getUTCFullYear()},${day.getUTCMonth() + 1},${day.getUTCDate()})`;

// ── Payslips month boundaries ───────────────────────────────────────────────
//
// The template reaches every month boundary in the workbook by counting a
// fixed number of days down the Admin calendar: the days a tab's monthly
// payroll block covers, the end of the calendar month a tax month runs to, and
// the 19th of the month after that the payment falls due on. No single count
// is right for both a leap payroll year and a common one. The month ends land
// a day early on everything after a leap February -- the block on Mar opened
// on 29 February and closed on the 30th -- and the last two due dates land on
// the 20th in a year without one. Every package ships one of the two wrong, so
// all of them are written as the dates they are.

const PAYSLIPS_PAYMENT_SHEET = "Payment";

// Each tab's monthly payroll block, over the payroll year's own twelve months.
// A tab renamed for another year end moves its block on to the accounting
// period's months afterwards.
async function datePayslipsMonthTabPeriods(zip, sheetPaths, payrollYearOpens) {
  const tabs = [...sheetPaths.keys()].filter((name) => MONTH_NAMES_SHORT.includes(name));
  if (tabs.length !== 12) throw new Error(`The Payslips workbook has ${tabs.length} month tabs, not 12`);
  const periodStart = utcDate(payrollYearOpens.getUTCFullYear(), 4, 1);

  for (let monthIndex = 0; monthIndex < 12; monthIndex++) {
    const tab = tabs[monthIndex];
    const path = sheetPaths.get(tab);
    const { first, last } = payslipsMonthPeriod(periodStart, monthIndex, payrollYearOpens);
    let sheetXml = await zip.file(path).async("string");
    sheetXml = setPayrollPeriodCell(sheetXml, tab, payslipsPeriodStartCell(monthIndex), first);
    sheetXml = setPayrollPeriodCell(sheetXml, tab, payslipsWagesPaidCell(monthIndex), last);
    zip.file(path, sheetXml, { date: zip.file(path).date });
  }
}

// The PAYE schedule's own two dates a row.
async function datePayslipsPaymentSchedule(zip, sheetPaths, payrollYearOpens, dueDay) {
  const paymentPath = sheetPaths.get(PAYSLIPS_PAYMENT_SHEET);
  if (!paymentPath) throw new Error(`No ${PAYSLIPS_PAYMENT_SHEET} sheet in the Payslips workbook`);
  let paymentXml = await zip.file(paymentPath).async("string");

  for (let taxMonth = 0; taxMonth < PAYE_MONTH_END_ROWS.length; taxMonth++) {
    const row = PAYE_SCHEDULE_FIRST_ROW + taxMonth;
    const { ends, due } = payeTaxMonthDates(payrollYearOpens, taxMonth, dueDay);
    paymentXml = setPaymentScheduleDate(paymentXml, `B${row}`, PAYE_MONTH_END_ROWS[taxMonth], ends);
    paymentXml = setPaymentScheduleDate(paymentXml, `C${row}`, PAYE_DUE_DATE_ROWS[taxMonth], due);
  }

  zip.file(paymentPath, paymentXml, { date: zip.file(paymentPath).date });
}

// ── Payslips: the payroll year's own rules ──────────────────────────────────
//
// What the template carries for one year that is in fact the payroll year's
// own: the share of statutory pay recovered, the dates the Employee sheet's
// validations accept and name, and the headings and inputs the PAYE schedule
// needs. Each edit checks the template still holds what it replaces, so a
// template that has moved is a change to see rather than a cell overwritten.

const PAYSLIPS_EMPLOYEE_SHEET = "Employee";
// The Employee sheet's instruction, which names the month tabs.
const PAYSLIPS_EMPLOYEE_INSTRUCTION_CELL = "H5";
const PAYSLIPS_EMPLOYEE_INSTRUCTION =
  "Complete Employee details below and add calculated tax and wages to the monthly sheets (Apr, May, etc.), then switch to the Payslips sheet to generate payslips by selecting W or M (weekly/monthly) and the week or month number.";
// One row under each employee block's "Enter D for Director" row: the
// method a director's National Insurance is worked out by, AN (annual
// earnings period) or AL (the alternative arrangement).
const PAYSLIPS_DIRECTOR_NI_METHOD_ROWS = [31, 57, 83, 109, 135];
const PAYSLIPS_DIRECTOR_NI_METHOD_LABEL = "Director's NI method (AN or AL)";
// The youngest an employee can be: 16 by the end of the payroll year.
const PAYSLIPS_YOUNGEST_STARTER_AGE = 16;
// The template's own year in the Employee sheet's date messages.
const PAYSLIPS_TEMPLATE_YEAR_RANGE = "06/04/09 TO 05/04/10";
const PAYSLIPS_TEMPLATE_EXISTING_DATE = "enter 06/04/09";
const PAYSLIPS_TEMPLATE_BIRTH_LIMIT = "<formula2>40273</formula2>";
// The PAYE schedule's due-date and payment reference headings, and the two
// columns the Employment Allowance takes: O the allowance used each month
// (typed in, as the Employer Payment Summary claims it) and P what is left,
// from the year's allowance in P3. The total payable (I) gives back what O
// sets off.
const PAYE_DUE_HEADING_CELL = "C2";
const PAYE_REFERENCE_HEADING_CELL = "M2";
const PAYE_REFERENCE_HEADING = "Payment reference suffix";
const PAYE_TOTAL_PAYABLE_FORMULA = "D4+E4-F4-G4+H4";
const EMPLOYMENT_ALLOWANCE_USED_COLUMN = "O";
const EMPLOYMENT_ALLOWANCE_LEFT_COLUMN = "P";
const EMPLOYMENT_ALLOWANCE_YEAR_CELL = "P3";
const PAYE_SCHEDULE_LAST_ROW = 15;
const PAYE_SCHEDULE_TOTAL_ROW = 16;

const ddmmyy = (day) =>
  `${String(day.getUTCDate()).padStart(2, "0")}/${String(day.getUTCMonth() + 1).padStart(2, "0")}/${String(day.getUTCFullYear() % 100).padStart(2, "0")}`;
const ddmmyyyy = (day) =>
  `${String(day.getUTCDate()).padStart(2, "0")}/${String(day.getUTCMonth() + 1).padStart(2, "0")}/${day.getUTCFullYear()}`;

function replaceCounted(xml, from, to, expected, where) {
  const found = xml.split(from).length - 1;
  if (found !== expected) throw new Error(`${where}: expected ${expected} of "${from}", found ${found}`);
  return xml.split(from).join(to);
}

// A cell's whole element, written into its row in column order whether the
// row already holds the cell or not.
function putCell(sheetXml, cellRef, cellXml) {
  if (matchCell(sheetXml, cellRef)) return sheetXml.replace(matchCell(sheetXml, cellRef).fullMatch, cellXml);
  const row = cellRef.match(/\d+$/)[0];
  const rowMatch = sheetXml.match(new RegExp(`<row r="${row}"[^>]*?(?:/>|>[\\s\\S]*?</row>)`));
  if (!rowMatch) throw new Error(`Row ${row} not found for ${cellRef}`);
  const columnNumber = (ref) =>
    ref
      .replace(/\d+$/, "")
      .split("")
      .reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
  const target = columnNumber(cellRef);
  let rowXml = rowMatch[0];
  if (rowXml.endsWith("/>")) rowXml = rowXml.replace(/\s*\/>$/, "></row>");
  const cells = [...rowXml.matchAll(/<c r="([A-Z]+\d+)"[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g)];
  const after = cells.find((cell) => columnNumber(cell[1]) > target);
  const updated = after ? rowXml.replace(after[0], cellXml + after[0]) : rowXml.replace(/<\/row>$/, `${cellXml}</row>`);
  return sheetXml.replace(rowMatch[0], updated);
}

function styleOf(sheetXml, cellRef) {
  const match = matchCell(sheetXml, cellRef);
  if (!match) throw new Error(`Cell ${cellRef} not found to copy its style`);
  const style = match.openTag.match(/\ss="(\d+)"/);
  return style ? ` s="${style[1]}"` : "";
}

/**
 * The payroll year's rules on a Payslips workbook: the Small Employers'
 * Relief compensation on every month tab, the Employee sheet's date
 * validations and messages, its instruction and a director's NI method, and
 * the PAYE schedule's headings and Employment Allowance columns.
 * @param {JSZip} zip
 * @param {Map<string, string>} sheetPaths
 * @param {number} startYear
 * @param {Object} payroll - payrollYear(startYear)
 */
async function applyPayrollYearToPayslips(zip, sheetPaths, startYear, payroll) {
  const { recovery_standard: standard, recovery_small_employers: smallEmployers } = payroll.statutory_pay;
  const compensation = Number((smallEmployers - 1).toFixed(4));

  // Each month tab: the 92% recovered without relief, and the compensation
  // above the whole payment under it.
  for (const tab of MONTH_NAMES_SHORT) {
    const path = sheetPaths.get(tab);
    if (!path) throw new Error(`The Payslips workbook has no ${tab} tab`);
    let xml = await zip.file(path).async("string");
    xml = replaceCounted(xml, "*0.09,0)", `*${compensation},0)`, 6, `Payslips ${tab} Small Employers' Relief compensation`);
    xml = replaceCounted(xml, "*0.92)", `*${standard})`, 6, `Payslips ${tab} standard recovery`);
    zip.file(path, xml, { date: zip.file(path).date });
  }

  // The Employee sheet.
  const employeePath = sheetPaths.get(PAYSLIPS_EMPLOYEE_SHEET);
  if (!employeePath) throw new Error("The Payslips workbook has no Employee sheet");
  let employee = await zip.file(employeePath).async("string");
  const opens = utcDate(startYear, 4, 6);
  const closes = utcDate(startYear + 1, 4, 5);
  const youngestBirth = utcDate(startYear + 1 - PAYSLIPS_YOUNGEST_STARTER_AGE, 4, 5);
  employee = replaceCounted(
    employee,
    PAYSLIPS_TEMPLATE_YEAR_RANGE,
    `${ddmmyy(opens)} TO ${ddmmyy(closes)}`,
    3,
    "Payslips Employee date messages",
  );
  employee = replaceCounted(employee, PAYSLIPS_TEMPLATE_EXISTING_DATE, `enter ${ddmmyy(opens)}`, 1, "Payslips Employee start date message");
  employee = replaceCounted(
    employee,
    PAYSLIPS_TEMPLATE_BIRTH_LIMIT,
    `<formula2>${toExcelSerial(youngestBirth)}</formula2>`,
    1,
    "Payslips Employee date of birth limit",
  );
  employee = replaceCounted(
    employee,
    'errorTitle="DATE OF BIRTH ERROR" error="Correct format is DD/MM/YYYY"',
    `errorTitle="DATE OF BIRTH ERROR" error="Correct format is DD/MM/YYYY. An employee must be ${PAYSLIPS_YOUNGEST_STARTER_AGE} or over by ${ddmmyyyy(closes)}: born on or before ${ddmmyyyy(youngestBirth)}."`,
    1,
    "Payslips Employee date of birth message",
  );
  employee = setCellString(employee, PAYSLIPS_EMPLOYEE_INSTRUCTION_CELL, PAYSLIPS_EMPLOYEE_INSTRUCTION);
  for (const row of PAYSLIPS_DIRECTOR_NI_METHOD_ROWS) {
    employee = setCellString(employee, `B${row}`, PAYSLIPS_DIRECTOR_NI_METHOD_LABEL);
    employee = putCell(employee, `D${row}`, `<c r="D${row}"${styleOf(employee, `D${row - 1}`)}/>`);
  }
  const directorMethod =
    `<dataValidation type="list" allowBlank="1" showInputMessage="1" showErrorMessage="1" promptTitle="DIRECTOR'S NI METHOD" ` +
    `prompt="AN: National Insurance on the director's earnings for the whole year (the standard annual earnings period)._x000a_AL: the alternative arrangement, worked out each pay period and settled at the year end." ` +
    `errorTitle="DIRECTOR'S NI METHOD" error="Enter AN or AL." sqref="${PAYSLIPS_DIRECTOR_NI_METHOD_ROWS.map((row) => `D${row}`).join(" ")}">` +
    `<formula1>"AN,AL"</formula1></dataValidation>`;
  const validations = employee.match(/<dataValidations([^>]*)count="(\d+)"([^>]*)>/);
  if (!validations) throw new Error("The Payslips Employee sheet carries no data validations");
  employee = employee
    .replace(validations[0], `<dataValidations${validations[1]}count="${Number(validations[2]) + 1}"${validations[3]}>`)
    .replace("</dataValidations>", `${directorMethod}</dataValidations>`);
  zip.file(employeePath, employee, { date: zip.file(employeePath).date });

  // The PAYE schedule.
  const paymentPath = sheetPaths.get(PAYSLIPS_PAYMENT_SHEET);
  let payment = await zip.file(paymentPath).async("string");
  payment = setCellString(
    payment,
    PAYE_DUE_HEADING_CELL,
    `HMRC payment due (electronic; a cheque must arrive by the ${payroll.paye.cheque_due_day}th)`,
  );
  payment = setCellString(payment, PAYE_REFERENCE_HEADING_CELL, PAYE_REFERENCE_HEADING);
  const headingStyle = styleOf(payment, PAYE_REFERENCE_HEADING_CELL);
  const runningStyle = styleOf(payment, "N4");
  payment = putCell(
    payment,
    `${EMPLOYMENT_ALLOWANCE_USED_COLUMN}2`,
    `<c r="${EMPLOYMENT_ALLOWANCE_USED_COLUMN}2"${headingStyle} t="inlineStr"><is><t>Employment Allowance used</t></is></c>`,
  );
  payment = putCell(
    payment,
    `${EMPLOYMENT_ALLOWANCE_LEFT_COLUMN}2`,
    `<c r="${EMPLOYMENT_ALLOWANCE_LEFT_COLUMN}2"${headingStyle} t="inlineStr"><is><t>Employment Allowance left (year in P3)</t></is></c>`,
  );
  const allowance = payroll.employment_allowance.amount;
  payment = putCell(
    payment,
    EMPLOYMENT_ALLOWANCE_YEAR_CELL,
    `<c r="${EMPLOYMENT_ALLOWANCE_YEAR_CELL}"${runningStyle}><v>${allowance}</v></c>`,
  );
  for (let row = PAYE_SCHEDULE_FIRST_ROW; row <= PAYE_SCHEDULE_LAST_ROW; row++) {
    const used = EMPLOYMENT_ALLOWANCE_USED_COLUMN;
    payment = putCell(payment, `${used}${row}`, `<c r="${used}${row}"${runningStyle}/>`);
    payment = putCell(
      payment,
      `${EMPLOYMENT_ALLOWANCE_LEFT_COLUMN}${row}`,
      `<c r="${EMPLOYMENT_ALLOWANCE_LEFT_COLUMN}${row}"${runningStyle}><f>$P$3-SUM($${used}$${PAYE_SCHEDULE_FIRST_ROW}:${used}${row})</f><v>${allowance}</v></c>`,
    );
  }
  payment = putCell(
    payment,
    `${EMPLOYMENT_ALLOWANCE_USED_COLUMN}${PAYE_SCHEDULE_TOTAL_ROW}`,
    `<c r="${EMPLOYMENT_ALLOWANCE_USED_COLUMN}${PAYE_SCHEDULE_TOTAL_ROW}"${styleOf(payment, `L${PAYE_SCHEDULE_TOTAL_ROW}`)}><f>SUM(${EMPLOYMENT_ALLOWANCE_USED_COLUMN}${PAYE_SCHEDULE_FIRST_ROW}:${EMPLOYMENT_ALLOWANCE_USED_COLUMN}${PAYE_SCHEDULE_LAST_ROW})</f><v>0</v></c>`,
  );
  payment = replaceCounted(
    payment,
    `>${PAYE_TOTAL_PAYABLE_FORMULA}</f>`,
    `>${PAYE_TOTAL_PAYABLE_FORMULA}-${EMPLOYMENT_ALLOWANCE_USED_COLUMN}4</f>`,
    1,
    "Payslips Payment total payable",
  );
  payment = payment
    .replace(/<dimension ref="A1:O(\d+)"\/>/, '<dimension ref="A1:P$1"/>')
    .replace(/(<col min="15" max="15" )width="[\d.]+"/, '$1width="11.6640625"')
    .replace("</cols>", '<col min="16" max="16" width="11.6640625" style="212" customWidth="1"/></cols>');
  zip.file(paymentPath, payment, { date: zip.file(paymentPath).date });
}

// One schedule date. The cell has to be reading the Admin calendar row the
// template ships for it: a schedule that has moved row is a change to see
// rather than a cell to overwrite.
function setPaymentScheduleDate(paymentXml, cellRef, adminRow, day) {
  const cell = matchCell(paymentXml, cellRef);
  if (!cell) throw new Error(`Payslips Payment ${cellRef} not found`);
  const formula = (cell.fullMatch.match(/<f[^>]*>([^<]*)<\/f>/) || [])[1];
  if (formula !== `Admin!$B$${adminRow}`) {
    throw new Error(`Payslips Payment ${cellRef} reads ${formula ?? "no formula"}, not Admin!$B$${adminRow}`);
  }
  return setCellFormula(paymentXml, cellRef, excelDateFormula(day), toExcelSerial(day));
}

// ── Vatinterface formula rewriting (Ltd Company all year-end months) ────────

// Renames the [2]Purchases/[3]Sales month-tab references in the Vatinterface
// D and M column formulas for non-March year-ends. The [1]Admin!$B$ references
// are left at the template rows: the generated Financialaccounts Admin keeps
// the template's year-end-relative B-column (anchored at B32 = F21), so the
// template rows are correct for every year-end.
export async function rewriteVatinterfaceFormulas(xlsxBuffer, yearEndMonth, vatinterfacePath) {
  const templateTabs = getMonthTabSequence(3);
  const targetTabs = getMonthTabSequence(yearEndMonth);

  if (templateTabs.join(",") === targetTabs.join(",")) {
    return xlsxBuffer;
  }

  const zip = await JSZip.loadAsync(xlsxBuffer);
  let viXml = await zip.file(vatinterfacePath).async("string");

  // Two passes via placeholders: a direct in-place rename cascades (Apr→May,
  // then May→Jun re-hits the cells just renamed, collapsing every month onto
  // the final target).
  const placeholders = templateTabs.map((_, i) => `__VI_MONTH_${i}__`);
  for (let i = 0; i < 12; i++) {
    viXml = viXml.replace(new RegExp(`\\[2\\]${templateTabs[i]}!`, "g"), `[2]${placeholders[i]}!`);
    viXml = viXml.replace(new RegExp(`\\[3\\]${templateTabs[i]}!`, "g"), `[3]${placeholders[i]}!`);
  }
  for (let i = 0; i < 12; i++) {
    viXml = viXml.replace(new RegExp(placeholders[i], "g"), targetTabs[i]);
  }

  const origDate = zip.file(vatinterfacePath).date;
  zip.file(vatinterfacePath, viXml, { date: origDate });

  stabilizeDirDates(zip);
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE", compressionOptions: { level: 6 } });
}

// ── External link sheet name renaming (Ltd Company) ─────────────────────────

export async function renameExternalLinkSheetNames(xlsxBuffer, yearEndMonth) {
  const zip = await JSZip.loadAsync(xlsxBuffer);
  const templateTabs = getMonthTabSequence(3);
  const targetTabs = getMonthTabSequence(yearEndMonth);

  if (templateTabs.join(",") === targetTabs.join(",")) return xlsxBuffer;

  const placeholders = templateTabs.map((_, i) => `__EL_${i}__`);

  function renameTabs(xml) {
    for (let i = 0; i < 12; i++) {
      xml = xml.replace(new RegExp(`${templateTabs[i]}!`, "g"), `${placeholders[i]}!`);
      xml = xml.replace(new RegExp(`sheetName val="${templateTabs[i]}"`, "g"), `sheetName val="${placeholders[i]}"`);
    }
    for (let i = 0; i < 12; i++) {
      xml = xml.replace(new RegExp(`${placeholders[i]}!`, "g"), `${targetTabs[i]}!`);
      xml = xml.replace(new RegExp(`sheetName val="${placeholders[i]}"`, "g"), `sheetName val="${targetTabs[i]}"`);
    }
    return xml;
  }

  // Rename in external link XML files (cached sheet names)
  const linkFiles = Object.keys(zip.files).filter((f) => /xl\/externalLinks\/externalLink\d+\.xml$/.test(f));
  for (const path of linkFiles) {
    let xml = await zip.file(path).async("string");
    xml = renameTabs(xml);
    zip.file(path, xml, { date: zip.file(path).date });
  }

  // Rename in ALL worksheet XMLs (TrialBalance, MnthP&L, etc. reference [2]Apr! [3]Apr!)
  const sheetFiles = Object.keys(zip.files).filter((f) => /xl\/worksheets\/sheet\d+\.xml$/.test(f));
  for (const path of sheetFiles) {
    let xml = await zip.file(path).async("string");
    const orig = xml;
    xml = renameTabs(xml);
    if (xml !== orig) {
      zip.file(path, xml, { date: zip.file(path).date });
    }
  }

  stabilizeDirDates(zip);
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE", compressionOptions: { level: 6 } });
}

// ── Output naming ───────────────────────────────────────────────────────────

// The ledger workbooks whose month tabs are named for the accounting months
// they hold, so a year end other than March renames them.
const TAB_RENAME_FILES = new Set([
  "Sales.xlsx",
  "Purchases.xlsx",
  "Currentaccount.xlsx",
  "Savingaccount.xlsx",
  "Cashaccount.xlsx",
  "Creditcardaccount.xlsx",
  "Payslips.xlsx",
]);

// Workbooks with no month tabs of their own that still address the
// ledgers' month tabs by name across a link: the hub reads every month's
// totals, and the asset workbook's reconciliation reads the two ledgers'
// annual fixed asset rows off their final month tab.
const LINK_RENAME_FILES = new Set(["Financialaccounts.xlsx", "Fixedassets.xlsx"]);

// Everything a year end other than the template's own March asks of one file
// of a package: the month tabs renamed, the links that address them by name
// followed, the payroll calendar reoriented and the VAT interface's formulas
// rewritten. A March year end leaves every file as it is. The CLI and the
// book writer both compose a package through this, so there is one sequence.
export async function applyYearEndSequence(xlsxBuffer, templateFile, sheetsConfig, yearEndMonth, endDate, yearInfo) {
  if (!yearEndMonth) return xlsxBuffer;
  let buffer = xlsxBuffer;

  if (templateFile.endsWith(".xlsx") && TAB_RENAME_FILES.has(templateFile)) {
    buffer = await renameMonthTabs(buffer, yearEndMonth);
    buffer = await renameExternalLinkSheetNames(buffer, yearEndMonth);
  }

  // The Payslips Admin sheet names the month tab each payroll month belongs
  // on, which the printed payslip joins through, so it moves with the tabs.
  if (sheetsConfig?.payslipsAdmin) {
    buffer = await reorientPayslipsAdminMonthSheets(buffer, yearEndMonth, sheetsConfig.payslipsAdmin);
    // Each month tab's monthly payroll block already covers a month of the
    // payroll year. The tab's name is the accounting period's month, so on
    // another year end that is the month the block moves to.
    buffer = await reorientPayslipsMonthTabPeriods(buffer, endDate, payrollYearStart(new Date(yearInfo.start).getUTCFullYear()));
    // Each PAYE schedule row then takes the tab holding the payroll paid
    // in its tax month rather than the tab the rename left it pointing at.
    buffer = await realignPayslipsPaymentSchedule(buffer, yearEndMonth);
  }

  if (templateFile === "Vatreturns.xlsx" && sheetsConfig) {
    buffer = await rewriteVatinterfaceFormulas(buffer, yearEndMonth, "xl/worksheets/sheet6.xml");
  }

  if (LINK_RENAME_FILES.has(templateFile)) {
    buffer = await renameExternalLinkSheetNames(buffer, yearEndMonth);
  }

  if (buffer === xlsxBuffer || !templateFile.endsWith(".xlsx")) return buffer;
  return refreshCachedValues(null, buffer);
}

export function formatDateDDMMYY(date) {
  const d = date.getUTCDate().toString().padStart(2, "0");
  const m = (date.getUTCMonth() + 1).toString().padStart(2, "0");
  const y = (date.getUTCFullYear() % 100).toString().padStart(2, "0");
  return `${d}${m}${y}`;
}

export function formatDateYYYYMMDD(date) {
  const y = date.getUTCFullYear();
  const m = (date.getUTCMonth() + 1).toString().padStart(2, "0");
  const d = date.getUTCDate().toString().padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function shortLabel(date) {
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${months[date.getUTCMonth()]}${(date.getUTCFullYear() % 100).toString().padStart(2, "0")}`;
}

// The package directory and spreadsheet names a product's meta.toml patterns
// produce for one year end. A multi-file product ships its workbooks under
// their template names and declares no spreadsheet pattern, so it gets a
// directory name and nothing else.
export function packageNaming(productMeta, sharedMeta, endDate) {
  const dirName = productMeta.output.dir_pattern
    .replace("{prefix}", sharedMeta.package.prefix)
    .replace("{name}", productMeta.product.name)
    .replace("{year_end_date}", formatDateYYYYMMDD(endDate))
    .replace("{short_label}", shortLabel(endDate))
    .replace("{format}", sharedMeta.package.format);

  const pattern = productMeta.output.spreadsheet_pattern;
  const xlsxFilename = pattern ? pattern.replace("{year_end_ddmmyy}", formatDateDDMMYY(endDate)) : null;

  return { dirName, xlsxFilename };
}
