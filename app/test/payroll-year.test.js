// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// payroll-year.test.js — each tax year's payroll rules as app/data holds
// them, and the Payslips workbook the generator writes from them: the PAYE
// due day, the Small Employers' Relief compensation on every month tab, the
// Employee sheet's date of birth limit and date messages, a director's NI
// method, and the PAYE schedule's Employment Allowance.

import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync, readdirSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import JSZip from "jszip";
import { parse as parseTOML } from "smol-toml";
import { generateSpreadsheet, toExcelSerial } from "../lib/generator.js";
import { payrollYear, payrollYearFileName, statutoryPayRecoveryRate, payrollStartYearOf } from "../lib/payroll-year.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const DATA_DIR = resolve(ROOT, "app", "data");

// The recovery rate under Small Employers' Relief, the PAYE due day and the
// Employment Allowance gov.uk gives for each tax year (Rates and thresholds
// for employers, and Pay employers' PAYE). 2027-28 is carried forward from
// 2026-27 until it is published.
const GOV_UK = {
  2020: { smallEmployers: 1.03, dueDay: 22, allowance: 4000 },
  2021: { smallEmployers: 1.03, dueDay: 22, allowance: 4000 },
  2022: { smallEmployers: 1.03, dueDay: 22, allowance: 5000 },
  2023: { smallEmployers: 1.03, dueDay: 22, allowance: 5000 },
  2024: { smallEmployers: 1.03, dueDay: 22, allowance: 5000 },
  2025: { smallEmployers: 1.085, dueDay: 22, allowance: 10500 },
  2026: { smallEmployers: 1.09, dueDay: 22, allowance: 10500 },
  2027: { smallEmployers: 1.09, dueDay: 22, allowance: 10500 },
};

describe("each tax year's payroll rules", () => {
  it("are held for every tax year from 2020-21, one file each", () => {
    const files = readdirSync(DATA_DIR).filter((name) => /^payroll-\d{4}-\d{4}\.toml$/.test(name));
    expect(files.sort()).toEqual(Object.keys(GOV_UK).map((year) => `${payrollYearFileName(Number(year))}.toml`));
  });

  it.each(Object.entries(GOV_UK))("%s: recovery rate, due day and Employment Allowance", (year, expected) => {
    const payroll = payrollYear(Number(year));
    expect(payroll.statutory_pay.recovery_standard).toBe(0.92);
    expect(payroll.statutory_pay.recovery_small_employers).toBe(expected.smallEmployers);
    expect(statutoryPayRecoveryRate(Number(year), true)).toBe(expected.smallEmployers);
    expect(statutoryPayRecoveryRate(Number(year), false)).toBe(0.92);
    expect(payroll.paye.due_day).toBe(expected.dueDay);
    expect(payroll.paye.cheque_due_day).toBe(19);
    expect(payroll.employment_allowance.amount).toBe(expected.allowance);
  });

  it("agree with the Company tax data on the Employment Allowance of each year", () => {
    for (const year of Object.keys(GOV_UK)) {
      const ltd = parseTOML(readFileSync(resolve(DATA_DIR, `ltd-${year}.toml`), "utf8"));
      expect(payrollYear(Number(year)).employment_allowance.amount, `ltd-${year}`).toBe(ltd.employer_ni.employment_allowance);
    }
  });

  it("pays Statutory Sick Pay from the first day of sickness from 2026-27, at £123.25 a week or 80% of earnings", () => {
    expect(payrollYear(2025).ssp).toEqual({ weekly_rate: 118.75, paid_from_first_day: false });
    expect(payrollYear(2026).ssp).toEqual({ weekly_rate: 123.25, paid_from_first_day: true, earnings_fraction_cap: 0.8 });
  });

  it("refuses a year it holds no rules for", () => {
    expect(() => payrollYear(2019)).toThrow("No payroll rules are held for 2019-2020");
  });

  it("names the payroll year a Self Employed or Company tax data file opens", () => {
    expect(payrollStartYearOf(parseTOML(readFileSync(resolve(DATA_DIR, "se-2026-2027.toml"), "utf8")))).toBe(2026);
    expect(payrollStartYearOf(parseTOML(readFileSync(resolve(DATA_DIR, "ltd-2026.toml"), "utf8")))).toBe(2026);
  });
});

// ── The Payslips workbook the generator writes ──────────────────────────────

async function sheets(buffer) {
  const zip = await JSZip.loadAsync(buffer);
  const workbook = await zip.file("xl/workbook.xml").async("string");
  const rels = await zip.file("xl/_rels/workbook.xml.rels").async("string");
  const byName = {};
  for (const [, name, id] of workbook.matchAll(/<sheet [^>]*?name="([^"]+)"[^>]*?r:id="(rId\d+)"/g)) {
    const target = rels.match(new RegExp(`<Relationship[^>]*Id="${id}"[^>]*>`))[0].match(/Target="([^"]+)"/)[1];
    byName[name] = await zip.file(`xl/${target.replace(/^\/?xl\//, "")}`).async("string");
  }
  return byName;
}

const cellOf = (xml, ref) => (xml.match(new RegExp(`<c r="${ref}"[^>]*?(?:/>|>[\\s\\S]*?</c>)`)) || [])[0];
const formulaOf = (xml, ref) => (cellOf(xml, ref)?.match(/<f[^>]*>([^<]*)<\/f>/) || [])[1];
const textOf = (xml, ref) => (cellOf(xml, ref)?.match(/<t>([^<]*)<\/t>/) || [])[1];
const valueOf = (xml, ref) => Number((cellOf(xml, ref)?.match(/<v>([^<]*)<\/v>/) || [])[1]);
const validation = (xml, title) =>
  xml.match(new RegExp(`<dataValidation [^>]*errorTitle="${title}"[^>]*>[\\s\\S]*?</dataValidation>`))?.[0];
const utc = (year, month, day) => new Date(Date.UTC(year, month - 1, day));

async function generatedPayslips(product, dataFile) {
  const meta = parseTOML(readFileSync(resolve(ROOT, "app", "templates", product, "meta.toml"), "utf8"));
  const taxData = parseTOML(readFileSync(resolve(DATA_DIR, `${dataFile}.toml`), "utf8"));
  const template = readFileSync(resolve(ROOT, "app", "templates", product, "Payslips.xlsx"));
  return sheets(await generateSpreadsheet(template, taxData, meta.sheets.payslips));
}

describe("the Payslips workbook for 2026-27", () => {
  let book;
  beforeAll(async () => {
    book = await generatedPayslips("se", "se-2026-2027");
  });

  it("accepts a 16-year-old starter: born on 1 September 2010, they are 16 before the year ends", () => {
    const birth = validation(book.Employee, "DATE OF BIRTH ERROR");
    const limit = Number(birth.match(/<formula2>(\d+)<\/formula2>/)[1]);
    expect(limit).toBe(toExcelSerial(utc(2011, 4, 5)));
    expect(toExcelSerial(utc(2010, 9, 1))).toBeLessThanOrEqual(limit);
    expect(toExcelSerial(utc(2011, 4, 6))).toBeGreaterThan(limit);
    expect(birth).toContain("An employee must be 16 or over by 05/04/2027: born on or before 05/04/2011.");
  });

  it("dates the Employee sheet's messages from the payroll year", () => {
    for (const title of ["START DATE ERROR", "LEAVING DATE ERROR", "DATE APPLIED ERROR"]) {
      expect(validation(book.Employee, title), title).toContain("VALID DATES ARE_x000a_06/04/26 TO 05/04/27");
    }
    expect(validation(book.Employee, "START DATE ERROR")).toContain("enter 06/04/26");
    expect(book.Employee).not.toContain("06/04/09");
  });

  it("names the month tabs as the workbook does", () => {
    expect(textOf(book.Employee, "H5")).toContain("to the monthly sheets (Apr, May, etc.)");
  });

  it("asks each employee block for a director's NI method, AN or AL", () => {
    const method = validation(book.Employee, "DIRECTOR'S NI METHOD");
    expect(method).toContain('sqref="D31 D57 D83 D109 D135"');
    expect(method).toContain('<formula1>"AN,AL"</formula1>');
    for (const row of [31, 57, 83, 109, 135]) expect(textOf(book.Employee, `B${row}`)).toBe("Director's NI method (AN or AL)");
  });

  it("dues each PAYE payment on the 22nd and says a cheque must arrive by the 19th", () => {
    expect(textOf(book.Payment, "C2")).toBe("HMRC payment due (electronic; a cheque must arrive by the 19th)");
    expect(valueOf(book.Payment, "C4")).toBe(toExcelSerial(utc(2026, 5, 22)));
    expect(valueOf(book.Payment, "C15")).toBe(toExcelSerial(utc(2027, 4, 22)));
  });

  it("heads column M as the payment reference suffix", () => {
    expect(textOf(book.Payment, "M2")).toBe("Payment reference suffix");
  });

  it("sets the Employment Allowance off against the total payable and keeps what is left", () => {
    expect(textOf(book.Payment, "O2")).toBe("Employment Allowance used");
    expect(valueOf(book.Payment, "P3")).toBe(10500);
    expect(formulaOf(book.Payment, "I4")).toBe("D4+E4-F4-G4+H4-O4");
    expect(formulaOf(book.Payment, "P4")).toBe("$P$3-SUM($O$4:O4)");
    expect(formulaOf(book.Payment, "P15")).toBe("$P$3-SUM($O$4:O15)");
    expect(formulaOf(book.Payment, "O16")).toBe("SUM(O4:O15)");
  });
});

describe("the Small Employers' Relief compensation on every month tab", () => {
  it.each([
    ["se", "se-2024-2025", "0.03"],
    ["se", "se-2025-2026", "0.085"],
    ["se", "se-2026-2027", "0.09"],
    ["ltd", "ltd-2024", "0.03"],
    ["ltd", "ltd-2026", "0.09"],
  ])("%s %s: %s above the whole payment", async (product, dataFile, compensation) => {
    const book = await generatedPayslips(product, dataFile);
    for (const tab of ["Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar"]) {
      const formulas = [...book[tab].matchAll(/<f[^>]*>(IF\(Employee!\$M\$11="Y",[^<]*)<\/f>/g)].map((match) => match[1]);
      expect(
        formulas.filter((formula) => formula.endsWith(`*${compensation},0)`)),
        tab,
      ).toHaveLength(6);
      expect(
        formulas.filter((formula) => formula.endsWith("*0.92)")),
        tab,
      ).toHaveLength(6);
    }
  });
});
