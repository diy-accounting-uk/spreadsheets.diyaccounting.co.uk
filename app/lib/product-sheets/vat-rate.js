// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// Matches [vat].standard_rate in the product tax data files. The analysis
// columns of the Sales, Purchases and Fixedassets workbooks all hold figures
// net of VAT, so a scenario's gross amount is converted with this rate.
export const VAT_RATE = 0.2;

// The column a Purchases tab, and a VAT workbook's purchase entry sheet for a
// period outside the year, takes a reverse charge purchase's VAT in. The VAT
// return reads it under the Flat Rate Scheme.
export const REVERSE_CHARGE_VAT_COLUMNS = {
  se: { journal: "AF", straddling: "K" },
  ltd: { journal: "AM", straddling: "J" },
};

// A scenario says whether the business is registered in its own metadata.
// Anything that does not say is registered, which is what every fixture
// written before the flag existed means.
export function vatRateFor(scenario) {
  return scenario?.metadata?.vat_registered === false ? 0 : VAT_RATE;
}

export function netOfVat(gross, rate = VAT_RATE) {
  return Math.round((gross / (1 + rate)) * 100) / 100;
}

// A journal row takes its own VAT off its own gross and rounds nothing
// (template: H = G * rate / (100 + rate), I = G - H), and the analysis
// columns the statements read sum those row figures. Netting an annual
// total instead leaves pennies behind, so the netting table sums per entry
// the same way the sheet does.
export function sheetNetOfVat(gross, rate) {
  return gross - (gross * rate) / (1 + rate);
}

// The VAT Flat Rate Scheme percentage of each month tab, in period order; 0
// for a month off the scheme.
export function vatFlatRates(scenario) {
  return scenario?.metadata?.vat_flat_rate_by_month ?? Array(12).fill(0);
}

// The marker the first Sales tab holds, which every row of the Vatinterface
// reads; 0 for a business that is not on the scheme in its first month.
export function vatFlatRateFor(scenario) {
  return vatFlatRates(scenario)[0];
}

// The markers a writer sets, as [month index, percent]: the first month's when
// it is on the scheme, and each later month's that parts from the month before
// it, whose marker the template's own formula quotes.
export function vatFlatRateMarkers(scenario) {
  const rates = vatFlatRates(scenario);
  return [...rates.entries()].filter(([index, percent]) => percent !== (index === 0 ? 0 : rates[index - 1]));
}

// A journal transaction's rate on the sheet: nil for a line that carries no
// VAT (zero rated, exempt, or a loan's arrangement fee), whose VAT cell the
// writer sets to nil; the rate its stated VAT makes of its amount, for a line
// whose VAT cell the writer sets to that VAT; under the Flat Rate Scheme, the
// rate that takes the flat percentage of a sale's gross (the sheet's
// G * marker / 100) and nil on a purchase (the Purchases rate cell reads nil
// once the marker is set); the book's rate otherwise.
export function transactionVatRate(tx, rate) {
  if (tx.vat_exempt) return 0;
  if (tx.stated_vat !== undefined) return tx.stated_vat / (tx.amount - tx.stated_vat);
  if (tx.flat_rate_percent !== undefined) return tx.flat_rate_percent / (100 - tx.flat_rate_percent);
  if (tx.flat_rate_purchase) return 0;
  return rate;
}

// The VAT cell a writer sets on a transaction's row, or undefined where the
// sheet's own formula takes the book's rate off the gross.
export function writtenVatCell(tx) {
  if (tx.vat_exempt) return 0;
  return tx.stated_vat;
}
