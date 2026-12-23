// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// template-shape.js — what a workbook template holds, without its contents:
// its sheets, the cells of each as row ranges by column, the columns it sets a
// width for, and its defined names.

import JSZip from "jszip";

import { buildSheetMap } from "../../lib/spreadsheet-runner.js";

const rowsOf = (ranges) =>
  ranges.split(",").flatMap((range) => {
    const [first, last = first] = range.split("-").map(Number);
    return Array.from({ length: last - first + 1 }, (_, index) => first + index);
  });

function rangesOf(rows) {
  const ranges = [];
  for (const row of [...rows].sort((a, b) => a - b)) {
    const current = ranges.at(-1);
    if (current && current[1] === row - 1) current[1] = row;
    else ranges.push([row, row]);
  }
  return ranges.map(([first, last]) => (first === last ? `${first}` : `${first}-${last}`)).join(",");
}

/**
 * @param {Uint8Array} bytes - an .xlsx
 * @returns {Promise<{names: string[], sheets: Object<string, {columns: string[], cells: Object<string, string>}>}>}
 */
export async function shapeOf(bytes) {
  const zip = await JSZip.loadAsync(bytes);
  const workbook = await zip.file("xl/workbook.xml").async("string");
  const sheets = {};
  for (const [name, path] of await buildSheetMap(zip)) {
    const xml = await zip.file(path).async("string");
    const rows = {};
    for (const [, column, row] of xml.matchAll(/<c r="([A-Z]+)(\d+)"/g)) (rows[column] ??= []).push(Number(row));
    sheets[name] = {
      columns: [...xml.matchAll(/<col\b[^>]*\bmin="(\d+)" max="(\d+)"/g)].map(([, min, max]) => `${min}-${max}`),
      cells: Object.fromEntries(Object.entries(rows).map(([column, list]) => [column, rangesOf(list)])),
    };
  }
  return { names: [...workbook.matchAll(/<definedName\b[^>]*\bname="([^"]+)"/g)].map(([, name]) => name), sheets };
}

/** Everything in a shape that an earlier one does not hold. */
export function additionsTo(before, after) {
  const found = after.names.filter((name) => !before.names.includes(name)).map((name) => `defined name ${name}`);
  for (const [sheet, { columns, cells }] of Object.entries(after.sheets)) {
    const old = before.sheets[sheet];
    if (!old) {
      found.push(`sheet ${sheet}`);
      continue;
    }
    found.push(...columns.filter((column) => !old.columns.includes(column)).map((column) => `${sheet} column ${column}`));
    for (const [column, ranges] of Object.entries(cells)) {
      const known = new Set(old.cells[column] ? rowsOf(old.cells[column]) : []);
      found.push(
        ...rowsOf(ranges)
          .filter((row) => !known.has(row))
          .map((row) => `${sheet}!${column}${row}`),
      );
    }
  }
  return found;
}
