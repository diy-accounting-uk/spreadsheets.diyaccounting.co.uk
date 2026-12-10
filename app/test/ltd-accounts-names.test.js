// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// ltd-accounts-names.test.js — what the Company accounts name from the book's
// registers: the directors OpenAccounts E5 and E6 name, who sign the
// accounts, are the directors still in office; the called up share capital
// line (PubBalSht C36) words the register of members' shares as they stand.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData, diyaGlToScenario } from "../lib/diya-gl-loader.js";
import { cellWrites } from "../products/ltd.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

function accountsWrites(registers) {
  const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples/precision-code-ltd/full"));
  const scenario = diyaGlToScenario({ ...book, ...registers }, lines, "ltd");
  const endYear = new Date(book.documentInfo.periodCoveredEnd).getUTCFullYear();
  return cellWrites(scenario, endYear - 1, 3)["Financialaccounts.xlsx"];
}

describe("the directors named on a Company's accounts", () => {
  it("leaves out a director who has resigned and the company secretary", () => {
    const { OpenAccounts } = accountsWrites({
      directors: [
        { name: "Gina Hart", role: "Director", appointed: "2019-02-01", resigned: "2021-05-31" },
        { name: "Emma Wilson", role: "Company Secretary", appointed: "2022-03-01" },
        { name: "Carol Smith", role: "Managing Director", appointed: "2020-01-01" },
        { name: "David Brown", role: "Non-Executive Director", appointed: "2021-06-15" },
      ],
    });
    expect([OpenAccounts.E5, OpenAccounts.E6]).toEqual(["Carol Smith", "David Brown"]);
  });
});

describe("the called up share capital line on a Company's accounts", () => {
  const label = (members) => accountsWrites({ members }).PubBalSht.C36;

  it("words a single share in the singular", () => {
    expect(label([{ memberID: "MEM-1", name: "Carol Smith", shares: 1, nominalValue: 1, acquiredDate: "2020-01-01" }])).toBe(
      "Called up share capital 1 ordinary share of £1.00 each",
    );
  });

  it("keeps the digits of a nominal value below a penny", () => {
    expect(label([{ memberID: "MEM-1", name: "Carol Smith", shares: 1000, nominalValue: 0.001, acquiredDate: "2020-01-01" }])).toBe(
      "Called up share capital 1000 ordinary shares of £0.001 each",
    );
  });
});
