// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// se-scenario-tax-year.test.js — the self employed example dates every sale,
// purchase and bank payment in its tax year, which starts on 6 April; only
// the opening balances carry the master book's 1 April start.

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";

const FIXTURES = resolve(dirname(fileURLToPath(import.meta.url)), "fixtures");
const day = (date) => (date instanceof Date ? date.toISOString().slice(0, 10) : String(date));

describe("the self employed advanced example", () => {
  const scenario = parseTOML(readFileSync(resolve(FIXTURES, "se-scenario-advanced.toml"), "utf8"));

  it.each(["sales", "purchases", "bank"])("dates no %s line before 6 April 2025 but an opening balance", (journal) => {
    const early = Object.values(scenario[journal])
      .flat()
      .filter((entry) => day(entry.date) < "2025-04-06")
      .filter((entry) => !(journal === "bank" && entry.source === "Opening balance"))
      .map((entry) => `${day(entry.date)} ${entry.reference}`);
    expect(early).toEqual([]);
  });

  it("keeps the April payments on 6 April", () => {
    const april = scenario.bank.apr.filter((entry) => ["BNK-CR-001", "BNK-DL-001", "BNK-CR-MISC-001"].includes(entry.reference));
    expect(april.map((entry) => day(entry.date))).toEqual(["2025-04-06", "2025-04-06", "2025-04-06"]);
  });
});
