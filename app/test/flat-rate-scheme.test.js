// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// The VAT Flat Rate Scheme a book declares, in entityInformation or in its VAT
// table, whose rate is a part of one and not a percentage.

import { describe, expect, it } from "vitest";

import { flatRateSchemeOf, leavesSchemeUnsaid } from "../lib/flat-rate-scheme.js";

const inTable = (vat) => flatRateSchemeOf({ entityInformation: {}, tax: { vat } });

describe("flatRateSchemeOf a book whose VAT table declares the scheme", () => {
  it.each([
    [0.12, 12],
    [0.125, 12.5],
    [0.145, 14.5],
    [0.165, 16.5],
    [0.035, 3.5],
  ])("reads the rate %d as %d%%, on every day", (flatRatePercentage, percent) => {
    const scheme = inTable({ flatRateScheme: true, flatRatePercentage });
    expect(scheme.stated).toBe(true);
    expect(["2025-04-01", "2026-03-31"].map(scheme.percentOn)).toEqual([percent, percent]);
  });

  it("states no percentage when the table gives none", () => {
    const scheme = inTable({ flatRateScheme: true });
    expect([scheme.stated, scheme.percentOn("2025-04-01")]).toEqual([false, 0]);
  });

  it("is null for a table that does not declare it, and for a book with no table", () => {
    expect(inTable({ flatRatePercentage: 0.12 })).toBeNull();
    expect(inTable({ flatRateScheme: false, flatRatePercentage: 0.12 })).toBeNull();
    expect(flatRateSchemeOf({ entityInformation: {} })).toBeNull();
    expect(flatRateSchemeOf(undefined)).toBeNull();
  });
});

describe("a book whose VAT table gives a percentage and does not name the scheme", () => {
  const unsaid = (vat, entityInformation = {}) => leavesSchemeUnsaid({ entityInformation, tax: { vat } });

  it("leaves the scheme unsaid", () => {
    expect(unsaid({ flatRatePercentage: 0.12 })).toBe(true);
  });

  it.each([
    ["the table says yes", { flatRatePercentage: 0.12, flatRateScheme: true }, {}],
    ["the table says no", { flatRatePercentage: 0.12, flatRateScheme: false }, {}],
    ["the business details say it", { flatRatePercentage: 0.12 }, { "diya-gl:vatFlatRateScheme": false }],
    ["the percentage is 0", { flatRatePercentage: 0 }, {}],
    ["there is no percentage", {}, {}],
  ])("does not when %s", (_, vat, entityInformation) => {
    expect(unsaid(vat, entityInformation)).toBe(false);
  });
});
