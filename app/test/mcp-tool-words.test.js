// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// The words an assistant reads about each tool name an account by its long
// code: an edit refuses the number that older books used.

import { describe, expect, it } from "vitest";

import { ACCOUNT_CODES } from "../lib/account-codes.js";
import { TOOLS } from "../lib/mcp/diya-gl-tools.js";

const NUMBERS = new Set(
  Object.values(ACCOUNT_CODES).flatMap((entries) => entries.map(({ account }) => account).filter((account) => /^\d{4}$/.test(account))),
);

const textsOf = (value) =>
  typeof value === "string" ? [value] : value !== null && typeof value === "object" ? Object.values(value).flatMap(textsOf) : [];
const accountNumbersIn = (text) => (text.match(/(?<![\d-])\d{4}(?![\d-])/g) ?? []).filter((number) => NUMBERS.has(number));

describe("the description and the parameters of each tool", () => {
  it("are read for the numbers of every chart", () => {
    expect(accountNumbersIn("debits wages (5101) and credits accruals (2350), invoice INV-0012, 2027-04-05")).toEqual(["5101", "2350"]);
  });

  it.each(Object.values(TOOLS).map((tool) => [tool.name, tool]))("%s names no account by number", (_, { description, inputSchema }) => {
    expect(textsOf([description, inputSchema]).flatMap(accountNumbersIn)).toEqual([]);
  });
});
