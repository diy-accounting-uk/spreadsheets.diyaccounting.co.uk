// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// index.js — the diya-gl package's public module: the filing figures a book
// answers, imported as `@diy-accounting-uk/diya-gl`. Each takes a book in any
// format the package reads, and brings it to diya-gl/5 first.

import { migrateToV5 } from "../diya-gl-v5.js";
import * as yearLines from "../year-lines.js";
import * as companyTax from "./company-tax.js";
import * as foreignProperty from "./foreign-property.js";
import * as itsa from "./itsa.js";
import * as ukProperty from "./uk-property.js";
import * as vatReturn from "./vat-return.js";

export { VAT_RETURN_BOXES, vatReturnBox, formatVatBox } from "./vat-boxes.js";

const ofCurrentBook =
  (answer) =>
  (book, lines, ...rest) => {
    const current = migrateToV5(book, lines);
    return answer(current.book, current.lines, ...rest);
  };
const promisedOfCurrentBook = (answer) => {
  const answerOf = ofCurrentBook(answer);
  return async (...args) => answerOf(...args);
};

export const linesOutsideYear = ofCurrentBook(yearLines.linesOutsideYear);
export const deriveVatReturn = promisedOfCurrentBook(vatReturn.deriveVatReturn);
export const deriveCompanyTax = promisedOfCurrentBook(companyTax.deriveCompanyTax);
export const companyTaxFromResults = promisedOfCurrentBook(companyTax.companyTaxFromResults);
export const deriveItsaQuarterlyUpdate = promisedOfCurrentBook(itsa.deriveItsaQuarterlyUpdate);
export const deriveItsaAnnualSubmission = promisedOfCurrentBook(itsa.deriveItsaAnnualSubmission);
export const deriveUkPropertyPeriod = ofCurrentBook(ukProperty.deriveUkPropertyPeriod);
export const deriveUkPropertyAnnual = ofCurrentBook(ukProperty.deriveUkPropertyAnnual);
export const deriveForeignPropertyPeriod = ofCurrentBook(foreignProperty.deriveForeignPropertyPeriod);
export const deriveForeignPropertyAnnual = ofCurrentBook(foreignProperty.deriveForeignPropertyAnnual);
