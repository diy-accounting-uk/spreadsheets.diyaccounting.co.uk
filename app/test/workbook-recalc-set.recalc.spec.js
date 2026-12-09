// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// workbook-recalc-set.recalc.spec.js — every formula cell of a workbook set
// written from a fixture book stores the value LibreOffice gives it when the
// set is recalculated with its links. A difference is a fault unless the
// known-faults file names it; a known fault that no longer differs is a fixed
// fault whose entry has to go.

import { describe, it, expect, beforeAll } from "vitest";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { compareStoredToRecalculated, recalculateSet, volatileCellKeys, writeExport } from "../lib/workbook-recalc.js";
import { FIXTURE_BOOKS, RUN_PRODUCTS } from "./helpers/workbook-recalc-books.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const OUT = join(ROOT, "target", "workbook-recalc");
const VOLATILE = volatileCellKeys(JSON.parse(readFileSync(join(ROOT, "app", "data", "volatile-cells.json"), "utf8")));
const KNOWN_FAULTS = JSON.parse(readFileSync(join(ROOT, "app", "test", "fixtures", "workbook-recalc-known-faults.json"), "utf8"));
const SHOWN = 40;

const show = ({ key, stored, recalculated, formula }) =>
  `${key}: stored ${JSON.stringify(stored)}, recalculated ${JSON.stringify(recalculated)}, =${formula}`;

describe.each(RUN_PRODUCTS)("the %s workbooks written from a fixture book, against the same set recalculated", (product) => {
  const faults = KNOWN_FAULTS.filter((fault) => fault.product === product).map((fault) => ({ ...fault, regex: new RegExp(fault.pattern) }));
  let differences;

  beforeAll(async () => {
    if (!FIXTURE_BOOKS[product]) throw new Error(`No fixture book for product ${product}`);
    const dir = join(OUT, product, "t3");
    rmSync(dir, { recursive: true, force: true });
    const stored = await writeExport(join(ROOT, FIXTURE_BOOKS[product]), join(dir, "stored"));
    const recalculated = await recalculateSet(stored, join(dir, "recalculated"));
    differences = await compareStoredToRecalculated(stored, recalculated, (key) => VOLATILE.has(key));
  }, 900000);

  it("stores every formula cell's recalculated value, but for its known faults", () => {
    const unexplained = differences.filter(({ key }) => !faults.some((fault) => fault.regex.test(key)));
    if (unexplained.length > 0) {
      mkdirSync(join(OUT, product), { recursive: true });
      writeFileSync(join(OUT, product, "differences.json"), JSON.stringify(unexplained, null, 2));
      console.log(`${unexplained.length} unexplained difference(s):\n${unexplained.slice(0, SHOWN).map(show).join("\n")}`);
    }
    expect(unexplained.map(show)).toEqual([]);
  });

  it("finds each known fault still there", () => {
    const fixed = faults.filter((fault) => !differences.some(({ key }) => fault.regex.test(key)));
    expect(fixed.map((fault) => `${fault.finding}: ${fault.pattern}`)).toEqual([]);
  });
});
