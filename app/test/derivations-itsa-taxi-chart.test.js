// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// derivations-itsa-taxi-chart.test.js — a Basic Sole Trader book kept on the
// Taxi Driver chart: its takings are on "fares", an account the Basic Sole
// Trader chart does not have, and they are its turnover in the quarterly
// update.

import { describe, expect, it } from "vitest";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { deriveItsaQuarterlyUpdate } from "../lib/derivations/itsa.js";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

describe("the quarterly update of a Basic Sole Trader book on the taxi chart", () => {
  it.each([
    ["the driver's year", "examples/sp-sixty-driving/bst", 38000],
    ["a book that named its accounts by number", "app/test/fixtures/number-form/basic-sole-trader-taxi-chart", 900],
  ])("counts the fares of %s as turnover", async (_, dir, turnover) => {
    const { book, lines } = loadDiyaGlData(resolve(ROOT, dir));
    const { periods, leftOut } = await deriveItsaQuarterlyUpdate(book, lines);

    expect(periods.at(-1).periodIncome.turnover).toBe(turnover);
    const sales = new Set(lines.filter((line) => line.sourceJournalID === "sales").map((line) => line.entryNumber));
    expect((leftOut || []).filter((line) => sales.has(line.entryNumber ?? line.entry))).toEqual([]);
  });
});
