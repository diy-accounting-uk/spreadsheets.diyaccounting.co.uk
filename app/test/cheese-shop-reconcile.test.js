// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// cheese-shop-reconcile.test.js — each step of the cheese shop ladder,
// written to its package by the same writer write-workbook.js uses,
// recalculates in LibreOffice to every figure the engine computes from the
// book: reconcile.js --book passes.

import { describe, it, expect } from "vitest";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join, resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { saveWorkbookFiles } from "../lib/product-workbook.js";
import { hasLibreOffice } from "../lib/spreadsheet-runner.js";
import { reconcileBook } from "../bin/reconcile.js";
import { LADDER_DIR } from "../bin/build-cheese-shop.js";

const describeCalc = hasLibreOffice() ? describe : describe.skip;
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

describeCalc.each(["l1", "l2", "l3", "l4", "l5", "l6", "l7", "l8"])("cheese shop step %s", (step) => {
  it("reconciles its written workbook against the book", async () => {
    const bookDir = resolve(ROOT, LADDER_DIR, step);
    const packagesDir = mkdtempSync(join(tmpdir(), `cheese-shop-${step}-`));
    try {
      const { book, lines } = loadDiyaGlData(bookDir);
      const { dirName, files } = await saveWorkbookFiles(book, lines);
      mkdirSync(join(packagesDir, dirName), { recursive: true });
      for (const file of files) writeFileSync(join(packagesDir, dirName, file.name), file.bytes);

      const { checks, compliant } = await reconcileBook(bookDir, packagesDir);

      expect(checks.length).toBeGreaterThan(0);
      expect(checks.filter((check) => !check.pass)).toEqual([]);
      expect(compliant).toBe(true);
    } finally {
      rmSync(packagesDir, { recursive: true, force: true });
    }
  }, 600000);
});
