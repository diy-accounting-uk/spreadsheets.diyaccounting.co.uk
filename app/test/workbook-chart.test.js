// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// workbook-chart.test.js — a Basic Sole Trader workbook whose purchases hold
// account numbers says by the letters beside them which chart it is on.

import { describe, expect, test } from "vitest";
import { chartOfLetters } from "../lib/workbook-chart.js";

const rows = (...pairs) => pairs.map(([account, letter]) => ({ account, letter }));

describe("the chart of a workbook that holds account numbers", () => {
  test.each([
    ["road tax with the other expenses", rows(["5400", "o"]), "taxi"],
    ["bank charges with the bad debts", rows(["5100", "m"], ["6100", "b"]), "taxi"],
    ["repairs on the sole trader's own number", rows(["5400", "r"]), "bst"],
    ["a letter that neither chart has beside the number", rows(["5400", "e"]), undefined],
    ["no purchases", [], undefined],
  ])("is told by %s", (_, purchases, chart) => {
    expect(chartOfLetters(purchases)).toBe(chart);
  });
});
