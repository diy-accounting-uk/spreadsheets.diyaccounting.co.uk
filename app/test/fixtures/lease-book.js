// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// lease-book.js — BrickWork Pro Ltd with an excavator on a three-year lease
// from 1 July 2025: 36 monthly payments of £500 net in arrears, discounted at
// 6% a year, with £300 of arrangement costs paid at commencement. The book
// classifies it as a finance lease (FRS 105 15.6), and FRS 102 Section 1A
// takes it onto the balance sheet as it has no exemption (20.45). The
// purchase lines paying it name it in diya-gl:leaseID.

import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData } from "../../lib/diya-gl-loader.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

export const LEASE = {
  leaseID: "LSE-1",
  description: "Leased excavator",
  assetClass: "plantMachinery",
  commencementDate: "2025-07-01",
  termMonths: 36,
  payment: 500,
  paymentFrequency: "monthly",
  paymentTiming: "arrears",
  discountRate: 0.06,
  initialDirectCosts: 300,
  classification: "finance",
};

const MONTH_ENDS = [
  "2025-07-31",
  "2025-08-31",
  "2025-09-30",
  "2025-10-31",
  "2025-11-30",
  "2025-12-31",
  "2026-01-31",
  "2026-02-28",
  "2026-03-31",
];

/** One lease rental, £500 net and its VAT, naming the lease. */
export function rentalLine(entryNumber, postingDate) {
  return {
    entryNumber,
    "sourceJournalID": "purchases",
    postingDate,
    "accountMainID": "5701",
    "amount": 600,
    "documentType": "invoice",
    "documentReference": entryNumber,
    "detailComment": "Plant Leasing Ltd",
    "lineItemComment": "Excavator lease rental",
    "taxCode": "S",
    "taxRate": 0.2,
    "paymentMethod": "bank-transfer",
    "diya-gl:leaseID": LEASE.leaseID,
  };
}

/** The book with its lease, the nine rentals of the year and the arrangement fee. */
export function leaseBook() {
  const example = loadDiyaGlData(resolve(ROOT, "examples", "brickwork-pro", "ltd-vat"));
  const book = structuredClone(example.book);
  book.leases = [{ ...LEASE }];
  book.accounts.purchases["5701"] = { "accountMainDescription": "Leasing charges", "diya-gl:column": "AE" };
  const lines = [
    ...example.lines,
    ...MONTH_ENDS.map((day, index) => rentalLine(`LSE-${index + 1}`, day)),
    { ...rentalLine("LSE-IDC", "2025-07-01"), amount: 360, lineItemComment: "Excavator lease arrangement fee" },
  ];
  return { book, lines };
}
