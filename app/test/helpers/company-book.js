// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// company-book.js — a small Company book and the lines a tax test puts in it.

import { readFileSync } from "fs";
import { dirname, resolve } from "path";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";

import { buildNewBook } from "../../lib/diya-gl-new-book.js";
import { accountOfLongCode } from "../../lib/account-codes.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const account = (longCode) => accountOfLongCode("ltd", longCode);

let entry = 0;
export const line = (sourceJournalID, postingDate, accountMainID, amount, more) => ({
  entryNumber: `E-${++entry}`,
  sourceJournalID,
  postingDate,
  accountMainID: String(accountMainID),
  amount,
  documentType: "invoice",
  documentReference: `R-${entry}`,
  detailComment: "Example",
  taxCode: "OS",
  taxRate: 0,
  ...more,
});
export const sale = (day, amount) => line("sales", day, account("sales-product-a"), amount);
export const cost = (day, account, amount, more) => line("purchases", day, account, amount, more);
export const buy = (day, amount, assetID) => cost(day, account("fixed-asset-purchases"), amount, { "diya-gl:assetID": assetID });
export const sell = (day, amount, assetID) => line("sales", day, account("fixed-asset-sales"), amount, { "diya-gl:assetID": assetID });
export const interest = (day, amount) =>
  line("bank", day, account("current-account"), amount, {
    "debitCreditCode": "D",
    "documentType": "bank-statement",
    "diya-gl:bankCode": "K",
    "diya-gl:bankAccountID": account("current-account"),
  });

export function company({ start, yearEnd = "2026-03-31", assets, tax, framework } = {}) {
  const [year, month] = yearEnd.split("-").map(Number);
  const rates = parseTOML(readFileSync(resolve(ROOT, "app", "data", `ltd-${month < 4 ? year - 1 : year}.toml`), "utf8"));
  const book = buildNewBook({ product: "ltd", businessName: "Precision Code Ltd", yearEnd }, rates);
  if (start) book.documentInfo.periodCoveredStart = start;
  if (assets) book.fixedAssets = assets;
  if (tax) book.tax = { corporationTax: tax };
  if (framework) book.entityInformation["diya-gl:accountsFramework"] = framework;
  book.accounts.sales[account("fixed-asset-sales")] ??= { accountMainDescription: "Fixed asset disposals" };
  return book;
}
