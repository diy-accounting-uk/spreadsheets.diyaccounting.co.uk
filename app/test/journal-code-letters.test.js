// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// The Sales and Purchases month tabs of the Company and Self Employed
// packages offer the code letters in a drop-down whose list is row 4 of the
// sheet, in upper case. A row the writer fills holds its letter in that case,
// so it reads as a letter a person picked from the list. The analysis
// formulas compare the letter in either case, so the figures do not move.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

import { loadDiyaGlData, diyaGlToScenario } from "../lib/diya-gl-loader.js";
import { cellWrites as ltdCellWrites } from "../products/ltd.js";
import { cellWrites as seCellWrites } from "../products/se.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

function scenarioOf(example, product) {
  const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", ...example));
  return diyaGlToScenario(book, lines, product);
}

// Every code letter the writes put in a journal's code column, row 5 down.
function codeLetters(writes, file, column) {
  const letters = [];
  for (const cells of Object.values(writes[file] ?? {})) {
    for (const [cell, value] of Object.entries(cells)) {
      const match = /^([A-Z]+)(\d+)$/.exec(cell);
      if (match && match[1] === column && Number(match[2]) >= 5) letters.push(value);
    }
  }
  return letters;
}

describe("the code letter on a written Sales or Purchases row", () => {
  it("is upper case on every Company row", () => {
    const writes = ltdCellWrites(scenarioOf(["brickwork-pro", "ltd-vat"], "ltd"), 2026, 3);
    for (const file of ["Sales.xlsx", "Purchases.xlsx"]) {
      const letters = codeLetters(writes, file, "E");
      expect(letters.length).toBeGreaterThan(0);
      expect(letters.filter((letter) => letter !== String(letter).toUpperCase())).toEqual([]);
    }
  });

  it("is upper case on every Self Employed row", () => {
    const writes = seCellWrites(scenarioOf(["brickwork-pro", "se-vat"], "se"), 2026);
    for (const file of ["Sales.xlsx", "Purchases.xlsx"]) {
      const letters = codeLetters(writes, file, "F");
      expect(letters.length).toBeGreaterThan(0);
      expect(letters.filter((letter) => letter !== String(letter).toUpperCase())).toEqual([]);
    }
  });
});
