// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// An asset brought forward with no written down tax value left, sold in the
// year: the whole of its sale value is a balancing charge, less any private
// use share. The written down value cell shows a space for such an asset, and
// the sale formulas read it as nil. Recalculated in LibreOffice on the three
// sole trader templates.
//
// Requires: LibreOffice installed (brew install --cask libreoffice).

import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

import { hasLibreOffice, runSpreadsheet, toExcelSerial } from "../lib/spreadsheet-runner.js";

const TEMPLATES = resolve(dirname(fileURLToPath(import.meta.url)), "..", "templates");
const describeCalc = hasLibreOffice() ? describe : describe.skip;
const SOLD = toExcelSerial(2025, 9, 1);

// Each template's columns, and three rows that take an asset owned before the
// year: a plain one, one with a private use share, and one with value left.
const SCHEDULES = {
  "Basic Sole Trader": {
    file: "bst/bst-excel.xlsx",
    sheet: "Fixed Assets",
    columns: { cost: "E", taxValue: "I", privateUse: "G", soldOn: "O", soldFor: "P", allowance: "Q", charge: "R" },
    rows: { plain: 14, privateUse: 45, withValue: 15 },
  },
  "Taxi Driver": {
    file: "taxi/taxi-excel.xlsx",
    sheet: "Fixed Assets",
    columns: { cost: "D", taxValue: "H", privateUse: "F", soldOn: "M", soldFor: "N", allowance: "P", charge: "Q" },
    rows: { plain: 7, privateUse: 8, withValue: 9 },
  },
  "Self Employed": {
    file: "se/Fixedassets.xlsx",
    sheet: "Schedule",
    columns: { cost: "E", taxValue: "O", privateUse: "M", soldOn: "U", soldFor: "V", allowance: "Y", charge: "Z" },
    rows: { plain: 26, privateUse: 39, withValue: 30 },
  },
};

describeCalc.each(Object.entries(SCHEDULES))(
  "the %s fixed asset sheet, recalculated by LibreOffice",
  (_name, { file, sheet, columns, rows }) => {
    let read;

    beforeAll(async () => {
      const writes = {};
      for (const [kind, row] of Object.entries(rows)) {
        writes[`${columns.cost}${row}`] = 2000;
        writes[`${columns.taxValue}${row}`] = kind === "withValue" ? 1000 : 0;
        if (kind === "privateUse") writes[`${columns.privateUse}${row}`] = 0.2;
        writes[`${columns.soldOn}${row}`] = SOLD;
        writes[`${columns.soldFor}${row}`] = 500;
      }
      const cells = Object.values(rows).flatMap((row) => [`${columns.allowance}${row}`, `${columns.charge}${row}`]);
      const template = readFileSync(resolve(TEMPLATES, file));
      const results = await runSpreadsheet(
        template,
        { [sheet]: writes },
        { [sheet]: [...cells, `${columns.allowance}1`, `${columns.charge}1`] },
      );
      read = (column, row) => results[sheet][`${columns[column]}${row}`];
    }, 300000);

    it("charges the whole sale value of an asset with a tax value of 0", () => {
      expect(read("charge", rows.plain)).toBe(500);
      expect(String(read("allowance", rows.plain) ?? "").trim()).toBe("");
    });

    it("charges the business share when the asset has private use", () => {
      expect(read("charge", rows.privateUse)).toBeCloseTo(400, 6);
    });

    it("gives an asset with value left an allowance for what the sale does not recover, and the sheet's totals add up", () => {
      const allowance = read("allowance", rows.withValue);
      expect(allowance).toBeCloseTo(1000 - 180 - 500, 6);
      expect(read("allowance", 1)).toBeCloseTo(allowance, 6);
      expect(read("charge", 1)).toBeCloseTo(900, 6);
    });
  },
);
