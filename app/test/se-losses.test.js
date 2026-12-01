// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// se-losses.test.js — trading losses in the Self Employed book: a year that
// makes a loss carries it forward (Business Details!O55, SA103F box 80), the
// roll forward writes it as the next year's lossesBroughtForward, and a
// profitable year with losses brought forward sets them off in box 74
// (SE Full!O199) and carries forward what is left.

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";
import { loadDiyaGlData, diyaGlToScenario, extractTaxDataFromBook } from "../lib/diya-gl-loader.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { rollForward } from "../lib/diya-gl-roll-forward.js";
import { validateBook } from "../lib/diya-gl-schema.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const ADVANCED_DIR = resolve(ROOT, "examples", "precision-code-ltd", "advanced");
const rateData = (name) => parseTOML(readFileSync(resolve(ROOT, "app", "data", `${name}.toml`), "utf8"));

function results(book, lines) {
  const taxData = extractTaxDataFromBook(book, "se");
  return calculateFromDiyaGl(book, lines, "se", taxData, diyaGlToScenario(book, lines, "se"));
}

// The advanced book without its box 62 figure: the sheet's box 74
// (=IF(D179>0,0,...)) sets off no loss at all while box 62 holds anything.
function advancedBook() {
  const { book, lines } = loadDiyaGlData(ADVANCED_DIR);
  delete book.tax.selfEmployment.adjustments.includedNonTaxableProfits;
  return { book, lines };
}

// The advanced book with one purchase in the year large enough to turn the
// year's profit into a loss.
function lossYear() {
  const { book, lines } = advancedBook();
  const purchase = lines.find(
    (line) => line.sourceJournalID === "purchases" && line.accountMainID === "5000" && line["diya-gl:vatPeriodEnd"] === undefined,
  );
  const large = { ...purchase, entryNumber: "LOSS-0001", documentReference: "LOSS-0001", amount: 500000 };
  return { book, lines: [...lines, large] };
}

describe("a Self Employed year that makes a loss", () => {
  const { book, lines } = lossYear();
  const computed = results(book, lines);

  it("carries the year's loss forward: box 80 is the short return's loss, with nothing brought forward", () => {
    const loss = computed["SE Short"].O106;
    expect(loss).toBeGreaterThan(0);
    expect(computed["Business Details"]).toMatchObject({ D50: 0, D55: 0 });
    expect(computed["Business Details"].O55).toBeCloseTo(loss, 2);
    expect(computed["SE Short"].D124).toBeCloseTo(loss, 2);
  });

  it("rolls the loss forward as the next year's lossesBroughtForward", () => {
    const rolled = rollForward(book, lines, rateData("se-2026-2027"));
    expect(rolled.book.tax.selfEmployment.lossesBroughtForward).toBeCloseTo(computed["Business Details"].O55, 2);
    expect(validateBook(rolled.book).errors).toEqual([]);
  });
});

describe("a profitable Self Employed year with losses brought forward", () => {
  const { book, lines } = advancedBook();
  const plain = results(book, lines);
  const profit = plain["SE Full"].O194 + plain["SE Full"].O204;

  it.each([
    ["smaller than the profit", 10000],
    ["larger than the profit", 1000000],
  ])("sets off losses %s in box 74 and carries forward what is left", (_what, brought) => {
    const withLosses = structuredClone(book);
    withLosses.tax.selfEmployment.lossesBroughtForward = brought;
    expect(validateBook(withLosses).errors).toEqual([]);
    const computed = results(withLosses, lines);
    const used = Math.min(profit, brought);
    expect(computed["SE Full"].O199).toBeCloseTo(used, 2);
    expect(computed["SE Full"].O210).toBeCloseTo(computed["SE Full"].O194 - used + computed["SE Full"].O204, 2);
    expect(computed["Business Details"].D50).toBe(brought);
    expect(computed["Business Details"].D55).toBeCloseTo(computed["SE Short"].O94, 2);
    expect(computed["Business Details"].O55).toBeCloseTo(brought - computed["SE Short"].O94 + computed["SE Short"].O106, 2);
    expect(computed["SE Full"].O210).toBeLessThan(plain["SE Full"].O210);
  });

  it("sets off nothing in box 74 while box 62 holds a figure, as the sheet does", () => {
    const { book: withBox62 } = loadDiyaGlData(ADVANCED_DIR);
    withBox62.tax.selfEmployment.lossesBroughtForward = 10000;
    const computed = results(withBox62, lines);
    expect(computed["SE Full"].D179).toBeGreaterThan(0);
    expect(computed["SE Full"].O199).toBe(0);
  });

  it("leaves a year with no losses as it was", () => {
    expect(plain["SE Full"].O199).toBe(0);
    expect(plain["Business Details"]).toMatchObject({ D50: 0, D55: 0, O55: 0 });
  });
});
