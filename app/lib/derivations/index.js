// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// index.js — the diya-gl package's public module: the filing figures a book
// answers, imported as `@diy-accounting-uk/diya-gl`.

export { deriveVatReturn } from "./vat-return.js";
export { linesOutsideYear } from "../year-lines.js";
export { VAT_RETURN_BOXES, vatReturnBox, formatVatBox } from "./vat-boxes.js";
export { deriveCompanyTax, companyTaxFromResults } from "./company-tax.js";
export { deriveItsaQuarterlyUpdate, deriveItsaAnnualSubmission } from "./itsa.js";
export { deriveUkPropertyPeriod, deriveUkPropertyAnnual } from "./uk-property.js";
export { deriveForeignPropertyPeriod, deriveForeignPropertyAnnual } from "./foreign-property.js";
