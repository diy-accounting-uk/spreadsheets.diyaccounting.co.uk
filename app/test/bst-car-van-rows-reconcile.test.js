// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// bst-car-van-rows-reconcile.test.js -- a Basic Sole Trader book that buys a
// car and two vans. The engine publishes the car's cost, writing down
// allowance and written down value on the Cars rows and each van's cost on
// the Vans & Lorries rows; the cell map lists every one of those cells, so a
// package saveWorkbookFiles writes from the book reads back equal to the
// engine, cell by cell, once LibreOffice recalculates it.

import { describe, it, expect } from "vitest";
import { mkdtempSync, mkdirSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { saveWorkbookFiles } from "../lib/product-workbook.js";
import { hasLibreOffice } from "../lib/spreadsheet-runner.js";
import { reconcileBook, checkAgainstBook } from "../bin/reconcile.js";
import { standardReads } from "../products/bst.js";

const describeCalc = hasLibreOffice() ? describe : describe.skip;

const __dirname = dirname(fileURLToPath(import.meta.url));
const BOOK_DIR = resolve(__dirname, "fixtures", "bst-car-two-vans");

const CAR_ROWS = [97, 98, 99, 100, 101];
const VAN_ROWS = [103, 104, 105, 106, 107];
const BOOK_CELLS = ["E97", "L97", "M97", "E103", "E104"];

describe("the Basic Sole Trader cell map's car and van rows", () => {
  it("reads every car row's cost, allowance and written down value and every van row's cost", () => {
    const fixedAssetReads = standardReads()["Fixed Assets"];
    for (const row of CAR_ROWS) for (const column of ["E", "L", "M"]) expect(fixedAssetReads).toContain(`${column}${row}`);
    for (const row of VAN_ROWS) expect(fixedAssetReads).toContain(`E${row}`);
  });

  it("fails the book check on a car cell the workbook read leaves out", () => {
    const expected = { "Fixed Assets": { E97: 18000, L97: 3240, M97: 14760, E104: 9000 } };
    const results = { "Fixed Assets": { L97: 3240, M97: 14760, E104: 9000 } };
    expect(
      checkAgainstBook(results, expected)
        .filter((check) => !check.pass)
        .map((check) => check.name),
    ).toEqual(["Fixed Assets!E97"]);
  });
});

describeCalc("a Basic Sole Trader book with a car and two vans, written and recalculated", () => {
  it("reconciles every cell the engine publishes, the car and van rows among them", async () => {
    const { book, lines } = loadDiyaGlData(BOOK_DIR);
    const packagesDir = mkdtempSync(resolve(tmpdir(), "bst-car-van-rows-"));
    const { dirName, files } = await saveWorkbookFiles(book, lines);
    mkdirSync(resolve(packagesDir, dirName), { recursive: true });
    for (const file of files) writeFileSync(resolve(packagesDir, dirName, file.name), file.bytes);

    const { checks, compliant } = await reconcileBook(BOOK_DIR, packagesDir);

    expect(checks.filter((check) => !check.pass)).toEqual([]);
    const byName = new Map(checks.map((check) => [check.name, check]));
    for (const cell of BOOK_CELLS) expect(byName.get(`Fixed Assets!${cell}`)?.pass, cell).toBe(true);
    expect(byName.get("Fixed Assets!E97").actual).toBe(18000);
    expect(byName.get("Fixed Assets!E104").actual).toBe(9000);
    expect(compliant).toBe(true);
  }, 300000);
});
