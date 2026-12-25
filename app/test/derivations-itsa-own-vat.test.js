// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// derivations-itsa-own-vat.test.js — a line of a VAT-registered business that
// states no VAT amount goes to the Income Tax update net of the VAT of its own
// tax code and rate.

import { expect, test } from "vitest";
import { buildNewBook } from "../lib/diya-gl-new-book.js";
import { deriveItsaQuarterlyUpdate } from "../lib/derivations/itsa.js";

test.each([
  ["rent outside the scope of VAT", "purchases", "rent-and-rates", 600, { taxCode: "OS", taxRate: 0 }, "premisesRunningCosts", 600],
  ["power at the reduced rate", "purchases", "premises-costs", 105, { taxCode: "R", taxRate: 0.05 }, "premisesRunningCosts", 100],
  ["a sale outside the scope of VAT", "sales", "sales-product-a", 600, { taxCode: "OS", taxRate: 0 }, "turnover", 600],
  ["a standard-rated cost", "purchases", "rent-and-rates", 120, { taxCode: "S", taxRate: 0.2 }, "premisesRunningCosts", 100],
  ["a zero-rated cost", "purchases", "rent-and-rates", 50, { taxCode: "Z", taxRate: 0 }, "premisesRunningCosts", 50],
])("%s", async (_, sourceJournalID, accountMainID, amount, vat, field, net) => {
  const book = buildNewBook({ product: "se", businessName: "Alder Trading", yearEnd: "2026-04-05", vatRegistered: true });
  const line = { entryNumber: "T-1", sourceJournalID, postingDate: "2025-05-01", accountMainID, amount, documentType: "invoice", ...vat };
  const { periods } = await deriveItsaQuarterlyUpdate(book, [line], { periodEndDate: "2025-07-05" });
  expect({ ...periods[0].periodIncome, ...periods[0].periodExpenses }[field]).toBe(net);
});
