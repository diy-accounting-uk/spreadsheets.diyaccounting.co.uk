// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// property-books.js — small sole trader books that hold a trade, UK property
// and foreign property, and the lines to post in them.

import { readFileSync } from "fs";
import { parse as parseTOML } from "smol-toml";
import { buildNewBook } from "../../lib/diya-gl-new-book.js";

export const FRANCE = { propertyRef: "gite", name: "Gite", location: "foreign", countryCode: "FRA", hmrcPropertyId: "ID-GITE" };
export const CHALET = { propertyRef: "chalet", name: "Chalet", location: "foreign", countryCode: "FRA", hmrcPropertyId: "ID-CHALET" };
export const SPAIN = { propertyRef: "flat", name: "Flat", location: "foreign", countryCode: "ESP", hmrcPropertyId: "ID-FLAT" };
export const LEEDS = { propertyRef: "leeds", name: "Leeds", location: "uk" };

export function bookFor(yearStart, { product = "se", vatRegistered = false, properties = [FRANCE, CHALET, SPAIN, LEEDS] } = {}) {
  const rates = parseTOML(readFileSync(new URL(`../../data/se-${yearStart}-${yearStart + 1}.toml`, import.meta.url), "utf8"));
  const book = buildNewBook({ product, businessName: "Holt", yearEnd: `${yearStart + 1}-04-05`, property: ["uk", "foreign"] }, rates);
  book.entityInformation["diya-gl:vatRegistered"] = vatRegistered;
  book["diya-gl:properties"] = structuredClone(properties);
  return book;
}

/** The same book with its accounting year from 1 April to 31 March. */
export function bookToEndOfMarch(yearStart, options) {
  const book = bookFor(yearStart, options);
  Object.assign(book.documentInfo, { periodCoveredStart: `${yearStart}-04-01`, periodCoveredEnd: `${yearStart + 1}-03-31` });
  return book;
}

let entry = 0;
export function line(journal, date, account, amount, propertyRef, extra = {}) {
  entry += 1;
  return {
    entryNumber: `E-${entry}`,
    sourceJournalID: journal,
    postingDate: date,
    accountMainID: account,
    amount,
    documentType: "invoice",
    documentReference: `D-${entry}`,
    detailComment: "Someone",
    taxCode: "OS",
    taxRate: 0,
    ...(propertyRef ? { "diya-gl:propertyRef": propertyRef } : {}),
    ...extra,
  };
}
export const sale = (...rest) => line("sales", ...rest);
export const purchase = (...rest) => line("purchases", ...rest);
