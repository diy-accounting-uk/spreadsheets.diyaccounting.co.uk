// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// workbook-recalc-books.js — the fixture book each product's recalculation
// specs write, and the products a run covers (WORKBOOK_PRODUCT, comma
// separated; all four by default).

export const FIXTURE_BOOKS = {
  ltd: "examples/precision-code-ltd/full",
  se: "examples/precision-code-ltd/advanced",
  bst: "examples/precision-code-ltd/bst",
  taxi: "examples/sp-sixty-driving/taxi",
};

export const RUN_PRODUCTS = (process.env.WORKBOOK_PRODUCT || Object.keys(FIXTURE_BOOKS).join(","))
  .split(",")
  .map((product) => product.trim())
  .filter(Boolean);
